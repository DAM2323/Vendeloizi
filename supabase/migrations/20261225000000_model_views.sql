-- "See it on someone like me": extra model views per garment.
-- The code already deployed keeps working: the main preview stays kind 'on_model', one per garment.

-- ---------- Tables ----------
alter table public.ai_jobs drop constraint ai_jobs_step_check;
alter table public.ai_jobs add constraint ai_jobs_step_check
  check (step in ('cutout','suggest','on_model','model_view'));
alter table public.ai_jobs add constraint ai_jobs_model_view_model
  check (step <> 'model_view' or coalesce(input->>'modelId', 'none') <> 'none');

-- Attempts and the single active job are counted per step, and per model for extra views.
alter table public.ai_jobs drop constraint ai_jobs_product_id_step_attempt_key;
drop index public.ai_jobs_one_active_idx;
create index ai_jobs_product_idx on public.ai_jobs (product_id, step, attempt);
create unique index ai_jobs_attempt_idx on public.ai_jobs (product_id, step, attempt)
  where step <> 'model_view';
create unique index ai_jobs_view_attempt_idx on public.ai_jobs (product_id, (input->>'modelId'), attempt)
  where step = 'model_view';
create unique index ai_jobs_one_active_idx on public.ai_jobs (product_id, step)
  where step <> 'model_view' and status in ('queued','running','waiting');
create unique index ai_jobs_one_active_view_idx on public.ai_jobs (product_id, (input->>'modelId'))
  where step = 'model_view' and status in ('queued','running','waiting');

alter table public.product_images add column model_id text;
update public.product_images i set model_id = j.input->>'modelId'
  from public.ai_jobs j
  where j.id = i.job_id and i.kind = 'on_model' and j.input->>'modelId' <> 'none';

alter table public.product_images drop constraint product_images_kind_check;
alter table public.product_images add constraint product_images_kind_check
  check (kind in ('original','cutout','on_model','model_view'));
alter table public.product_images add constraint product_images_model_id_check check (
  case when kind = 'model_view' then model_id is not null
    else model_id is null or kind = 'on_model' end);
alter table public.product_images drop constraint product_images_product_id_kind_key;
create index product_images_product_idx on public.product_images (product_id, kind);
create unique index product_images_kind_idx on public.product_images (product_id, kind)
  where kind <> 'model_view';
create unique index product_images_view_idx on public.product_images (product_id, model_id)
  where kind = 'model_view';

-- ---------- Extra views (service_role only; the server checks ownership first) ----------
-- Charges at most once per garment and model: an existing job, in any state, is returned as is.
-- The product row lock makes parallel requests for one garment take turns.
create function public.request_model_view(
  p_product_id uuid, p_model_id text, p_limits jsonb, p_draft_only boolean default false
) returns uuid language plpgsql set search_path = '' as $$
declare v_store uuid; v_status text; v_main text; v_job uuid;
begin
  select store_id, status into v_store, v_status from public.products
    where id = p_product_id for no key update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_draft_only and v_status <> 'draft' then raise exception 'DEMO_LOCKED'; end if;
  select coalesce(input->>'modelId', 'womenswear') into v_main from public.ai_jobs
    where product_id = p_product_id and step = 'on_model' order by attempt desc limit 1;
  if p_model_id is null or p_model_id = 'none' or p_model_id is not distinct from v_main then
    raise exception 'VALIDATION';
  end if;
  select id into v_job from public.ai_jobs
    where product_id = p_product_id and step = 'model_view' and input->>'modelId' = p_model_id
    order by attempt desc limit 1;
  if found then return v_job; end if;
  if not public.consume_ai_quota(v_store, 'on_model', p_limits) then
    raise exception 'AI_LIMIT_REACHED';
  end if;
  insert into public.ai_jobs (product_id, step, input)
    values (p_product_id, 'model_view', jsonb_build_object('modelId', p_model_id))
    returning id into v_job;
  return v_job;
end $$;

-- What consume_ai_quota would still allow today, without consuming anything.
create function public.ai_quota_left(p_store_id uuid, p_step text, p_limits jsonb)
returns integer language sql stable set search_path = '' as $$
  select greatest(0, least(
    coalesce((p_limits->'store'->>p_step)::integer, 0) - coalesce(sum(used) filter (where scope <> 'global'), 0),
    coalesce((p_limits->'global'->>p_step)::integer, 0) - coalesce(sum(used) filter (where scope = 'global'), 0)
  ))::integer
  from public.ai_usage
  where step = p_step and day = (now() at time zone 'America/Lima')::date
    and scope in ('global', p_store_id::text)
$$;

revoke execute on function
  public.request_model_view(uuid,text,jsonb,boolean), public.ai_quota_left(uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function
  public.request_model_view(uuid,text,jsonb,boolean), public.ai_quota_left(uuid,text,jsonb)
  to service_role;

-- ---------- Replaced functions (grants are kept by "create or replace") ----------
create or replace function public.claim_ai_job(p_job_id uuid, p_lease_seconds integer default 50)
returns setof public.ai_jobs language sql set search_path = '' as $$
  update public.ai_jobs j set
    lock_token = gen_random_uuid(),
    locked_until = now() + make_interval(secs => p_lease_seconds),
    tries = j.tries + case when j.status = 'waiting' then 0 else 1 end,
    status = case when j.status = 'queued' then 'running' else j.status end,
    started_at = coalesce(j.started_at, now())
  where j.id = p_job_id and j.status in ('queued','running','waiting')
    and (j.locked_until is null or j.locked_until < now()) and j.next_run_at <= now()
    and not (j.step in ('on_model','model_view') and exists (
      select 1 from public.ai_jobs c where c.product_id = j.product_id
        and c.step = 'cutout' and c.status in ('queued','running','waiting')))
  returning j.*
$$;

create or replace function public.complete_ai_job(
  p_job_id uuid, p_lock_token uuid, p_provider text, p_is_mock boolean,
  p_result jsonb, p_image jsonb
) returns boolean language plpgsql set search_path = '' as $$
declare v_job public.ai_jobs;
begin
  update public.ai_jobs set status = 'succeeded', provider = p_provider, is_mock = p_is_mock,
    result = p_result, finished_at = now(), lock_token = null, locked_until = null
    where id = p_job_id and lock_token = p_lock_token and status in ('running','waiting')
    returning * into v_job;
  if not found then return false; end if;
  if p_image is not null then
    insert into public.product_images
      (product_id, kind, model_id, storage_path, mime_type, width, height, is_mock, job_id)
    values (v_job.product_id, v_job.step,
      case when v_job.step = 'on_model' then coalesce(v_job.input->>'modelId', 'womenswear')
        when v_job.step = 'model_view' then v_job.input->>'modelId' end,
      p_image->>'storagePath', p_image->>'mimeType',
      (p_image->>'width')::integer, (p_image->>'height')::integer, p_is_mock, v_job.id);
  end if;
  return true;
end $$;

create or replace function public.retry_ai_job(p_job_id uuid, p_limits jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare v_job public.ai_jobs; v_store uuid; v_new uuid;
begin
  select * into v_job from public.ai_jobs where id = p_job_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_job.status <> 'failed' or coalesce(v_job.input->>'modelId', '') = 'none'
      or exists (select 1 from public.ai_jobs
        where product_id = v_job.product_id and step = v_job.step and attempt > v_job.attempt
          and (v_job.step <> 'model_view' or input->>'modelId' = v_job.input->>'modelId')) then
    raise exception 'JOB_NOT_RETRYABLE';
  end if;
  -- Unknown outcome: same row, same idempotency key, no second charge.
  if v_job.error_code in ('AI_TIMEOUT','AI_UNAVAILABLE','AI_STORE_FAILED') and v_job.resumes < 2 then
    update public.ai_jobs set
      status = case when provider_job_id is null then 'queued' else 'waiting' end,
      error_code = null, tries = 0, resumes = resumes + 1, next_run_at = now(),
      started_at = null, finished_at = null, lock_token = null, locked_until = null
      where id = p_job_id;
    return p_job_id;
  end if;
  select store_id into v_store from public.products where id = v_job.product_id;
  -- Extra views are paid from the same counter as the main preview.
  if not public.consume_ai_quota(v_store,
      case when v_job.step = 'model_view' then 'on_model' else v_job.step end, p_limits) then
    raise exception 'AI_LIMIT_REACHED';
  end if;
  insert into public.ai_jobs (product_id, step, attempt, input)
    values (v_job.product_id, v_job.step, v_job.attempt + 1, v_job.input) returning id into v_new;
  return v_new;
end $$;

create or replace function public.get_public_catalog(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'store', jsonb_build_object('name', s.name, 'slug', s.slug,
      'whatsapp', s.whatsapp, 'currency', s.currency),
    'products', coalesce((
      select jsonb_agg(p.doc order by p.created_at desc) from (
        select pr.created_at, jsonb_build_object(
          'id', pr.id, 'name', pr.name, 'category', pr.category,
          'color', pr.color, 'price', pr.price,
          'sizes', coalesce((select jsonb_agg(jsonb_build_object(
              'size', v.size, 'available', v.quantity > 0))
            from public.product_variants v where v.product_id = pr.id), '[]'::jsonb),
          'images', coalesce((select jsonb_agg(jsonb_build_object(
              'id', i.id, 'kind', i.kind, 'modelId', i.model_id, 'isMock', i.is_mock,
              'width', i.width, 'height', i.height))
            from public.product_images i where i.product_id = pr.id
              and (i.kind = 'original' or (i.kind = 'cutout' and pr.show_cutout)
                or (i.kind in ('on_model','model_view') and pr.show_on_model))), '[]'::jsonb)
        ) as doc
        from public.products pr
        where pr.store_id = s.id and pr.status = 'published'
        order by pr.created_at desc limit 200
      ) p), '[]'::jsonb))
  from public.stores s where s.slug = p_slug
$$;

create or replace function public.get_public_image(p_image_id uuid)
returns table (storage_path text, mime_type text, kind text)
language sql stable security definer set search_path = '' as $$
  select i.storage_path, i.mime_type, i.kind
  from public.product_images i join public.products p on p.id = i.product_id
  where i.id = p_image_id and p.status = 'published'
    and (i.kind = 'original' or (i.kind = 'cutout' and p.show_cutout)
      or (i.kind in ('on_model','model_view') and p.show_on_model))
$$;

create or replace function public.get_dashboard()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with store as (
    select id from public.stores where owner_id = (select auth.uid())
  ), days as (
    select d.day, count(x.id) as units, coalesce(sum(x.price), 0) as amount
    from store
    cross join (
      select (now() at time zone 'America/Lima')::date - back as day from generate_series(0, 6) back
    ) d
    left join public.sales x on x.store_id = store.id
      and x.sold_at >= d.day::timestamp at time zone 'America/Lima'
      and x.sold_at < (d.day + 1)::timestamp at time zone 'America/Lima'
    group by d.day
  ), low as (
    select p.id as product_id, v.id as variant_id, p.name, v.size, v.quantity, p.created_at
    from store
    join public.products p on p.store_id = store.id and p.status = 'published'
    join public.product_variants v on v.product_id = p.id and v.quantity = 1
  )
  select jsonb_build_object(
    'today', (select jsonb_build_object('units', units, 'amount', amount)
      from days order by day desc limit 1),
    'week', (select jsonb_build_object('units', sum(units), 'amount', sum(amount)) from days),
    'days', (select jsonb_agg(jsonb_build_object('date', day, 'units', units, 'amount', amount)
      order by day) from days),
    'stock', (select jsonb_build_object(
        'units', coalesce(sum(v.quantity), 0), 'garments', count(distinct p.id))
      from public.products p
      left join public.product_variants v on v.product_id = p.id
      where p.store_id = store.id and p.status <> 'draft'),
    'low', jsonb_build_object(
      'count', (select count(*) from low),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
            'productId', l.product_id, 'variantId', l.variant_id, 'name', l.name, 'size', l.size,
            'quantity', l.quantity, 'imageId', i.id) order by l.created_at desc, l.product_id, l.size)
        from (select * from low order by created_at desc, product_id, size limit 5) l
        left join public.product_images i on i.product_id = l.product_id and i.kind = 'original'
      ), '[]'::jsonb)),
    'recentSales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', r.id, 'productId', r.product_id, 'name', r.name, 'size', r.size,
          'price', r.price, 'soldAt', r.sold_at, 'imageId', i.id) order by r.sold_at desc, r.id)
      from (select * from public.sales x where x.store_id = store.id
        order by x.sold_at desc, x.id limit 5) r
      left join public.product_images i on i.product_id = r.product_id and i.kind = 'original'
    ), '[]'::jsonb),
    -- Same shape as a products row with its relations, so the server maps both alike.
    'recentProducts', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.name, 'category', p.category, 'color', p.color, 'price', p.price,
          'status', p.status, 'show_cutout', p.show_cutout, 'show_on_model', p.show_on_model,
          'created_at', p.created_at, 'updated_at', p.updated_at,
          'product_variants', coalesce((
            select jsonb_agg(jsonb_build_object('id', v.id, 'size', v.size, 'quantity', v.quantity))
            from public.product_variants v where v.product_id = p.id), '[]'::jsonb),
          'product_images', coalesce((
            select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'model_id', i.model_id,
              'is_mock', i.is_mock, 'width', i.width, 'height', i.height))
            from public.product_images i where i.product_id = p.id), '[]'::jsonb),
          'ai_jobs', coalesce((
            select jsonb_agg(jsonb_build_object('step', j.step, 'status', j.status))
            from public.ai_jobs j where j.product_id = p.id), '[]'::jsonb)
        ) order by p.created_at desc, p.id)
      from (select * from public.products x where x.store_id = store.id
        order by x.created_at desc, x.id limit 6) p
    ), '[]'::jsonb),
    'steps', jsonb_build_object(
      'hasGarment', exists (select 1 from public.products p where p.store_id = store.id),
      'hasPublished', exists (select 1 from public.products p
        where p.store_id = store.id and p.status <> 'draft')))
  from store
$$;
