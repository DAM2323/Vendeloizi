-- ---------- Tables ----------
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  slug text not null unique
    check (char_length(slug) between 3 and 40 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  whatsapp text not null check (whatsapp ~ '^[1-9][0-9]{7,14}$'),
  currency text not null default 'PEN'
    check (currency in ('PEN','USD','MXN','COP','CLP','ARS','BRL','BOB','EUR')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key,                      -- client-generated: retrying an upload never duplicates
  store_id uuid not null references public.stores(id) on delete cascade,
  name text check (char_length(btrim(name)) between 1 and 80),
  category text check (category in ('t-shirt','shirt','blouse','sweater','hoodie','jacket',
    'dress','skirt','pants','jeans','shorts','activewear','accessory','other')),
  color text check (char_length(btrim(color)) between 1 and 30),
  price numeric(10,2) check (price > 0),
  status text not null default 'draft' check (status in ('draft','published','hidden')),
  show_cutout boolean not null default false,
  show_on_model boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_complete_unless_draft check (
    status = 'draft' or (name is not null and category is not null and price is not null))
);
create index products_store_created_idx on public.products (store_id, created_at desc);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size text not null check (size ~ '^[A-Z0-9][A-Z0-9 ./-]{0,11}$'),
  quantity integer not null default 0 check (quantity between 0 and 9999),
  unique (product_id, size)
);

create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  step text not null check (step in ('cutout','suggest','on_model')),
  attempt integer not null default 1 check (attempt > 0),
  status text not null default 'queued'
    check (status in ('queued','running','waiting','succeeded','failed')),
  input jsonb not null default '{}',        -- on_model: { "modelId": "..." }
  result jsonb,                             -- suggest: ProductSuggestion
  provider text,
  is_mock boolean not null default false,
  provider_job_id text,
  error_code text,
  tries integer not null default 0,         -- runs of this row
  resumes integer not null default 0,       -- manual retries reusing this row
  next_run_at timestamptz not null default now(),
  lock_token uuid,
  locked_until timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (product_id, step, attempt),
  check ((status = 'failed') = (error_code is not null)),
  check (status <> 'waiting' or provider_job_id is not null)
);
create unique index ai_jobs_one_active_idx on public.ai_jobs (product_id, step)
  where status in ('queued','running','waiting');

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('original','cutout','on_model')),
  storage_path text not null unique,        -- {store_id}/{product_id}/{original|job_id}.{ext}
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  is_mock boolean not null default false,
  job_id uuid references public.ai_jobs(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (product_id, kind)
);

create table public.ai_usage (
  scope text not null,                      -- 'global' or stores.id
  step text not null check (step in ('cutout','suggest','on_model')),
  day date not null,                        -- Lima calendar day
  used integer not null default 0 check (used >= 0),
  primary key (scope, step, day)
);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- ---------- Grants and RLS ----------
revoke all on all tables in schema public from anon, authenticated;
grant select, insert on public.stores to authenticated;
-- Slug and currency stay fixed so shared links and prices do not break.
grant update (name, whatsapp) on public.stores to authenticated;
grant select, delete on public.products to authenticated;
grant update (name, category, color, price, status, show_cutout, show_on_model)
  on public.products to authenticated;
grant select, insert, delete on public.product_variants to authenticated;
grant update (quantity) on public.product_variants to authenticated;
grant select on public.product_images, public.ai_jobs to authenticated;
grant all on all tables in schema public to service_role;

alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.ai_jobs enable row level security;
alter table public.ai_usage enable row level security;   -- no policies: service_role only

create policy stores_select on public.stores for select to authenticated
  using (owner_id = (select auth.uid()));
create policy stores_insert on public.stores for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy stores_update on public.stores for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- Subqueries go through the parent table RLS, so "exists" means "is mine".
create policy products_own on public.products for all to authenticated
  using (exists (select 1 from public.stores s where s.id = store_id))
  with check (exists (select 1 from public.stores s where s.id = store_id));
create policy variants_own on public.product_variants for all to authenticated
  using (exists (select 1 from public.products p where p.id = product_id))
  with check (exists (select 1 from public.products p where p.id = product_id));
create policy images_select on public.product_images for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id));
create policy jobs_select on public.ai_jobs for select to authenticated
  using (exists (select 1 from public.products p where p.id = product_id));

-- ---------- Seller RPCs (security invoker: RLS applies) ----------
-- Errors: raise exception '<ErrorCode>'; the server maps error.message to ErrorCode.
create function public.save_product(
  p_product_id uuid, p_name text, p_category text, p_color text, p_price numeric,
  p_show_cutout boolean, p_show_on_model boolean, p_variants jsonb, p_publish boolean
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_old text; v_new text;
begin
  select status into v_old from public.products where id = p_product_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  v_new := case when p_publish then 'published' else v_old end;
  if v_new <> 'draft' and (p_name is null or p_category is null or p_price is null
      or jsonb_array_length(p_variants) = 0) then
    raise exception 'PRODUCT_INCOMPLETE';
  end if;
  update public.products set name = p_name, category = p_category, color = p_color,
    price = p_price, show_cutout = p_show_cutout, show_on_model = p_show_on_model,
    status = v_new where id = p_product_id;
  delete from public.product_variants v where v.product_id = p_product_id
    and not exists (select 1 from jsonb_array_elements(p_variants) e where e->>'size' = v.size);
  -- Quantities are absolute for drafts. Later, an existing size only changes through adjust_stock.
  insert into public.product_variants as v (product_id, size, quantity)
    select p_product_id, e->>'size', (e->>'quantity')::integer
    from jsonb_array_elements(p_variants) e
  on conflict (product_id, size) do update
    set quantity = case when v_old = 'draft' then excluded.quantity else v.quantity end;
end $$;

create function public.set_product_status(p_product_id uuid, p_status text)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_old text;
begin
  if p_status is null or p_status not in ('published','hidden') then
    raise exception 'VALIDATION';
  end if;
  select status into v_old from public.products where id = p_product_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_old = 'draft' then raise exception 'PRODUCT_INCOMPLETE'; end if;
  update public.products set status = p_status where id = p_product_id;
end $$;

create function public.adjust_stock(p_variant_id uuid, p_delta integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_quantity integer;
begin
  if p_delta is null or p_delta = 0 or p_delta not between -999 and 999 then
    raise exception 'VALIDATION';
  end if;
  update public.product_variants set quantity = quantity + p_delta
    where id = p_variant_id and quantity + p_delta between 0 and 9999
    returning quantity into v_quantity;
  if found then return v_quantity; end if;
  if not exists (select 1 from public.product_variants where id = p_variant_id) then
    raise exception 'NOT_FOUND';
  end if;
  if p_delta < 0 then raise exception 'OUT_OF_STOCK'; end if;
  raise exception 'VALIDATION';
end $$;

-- ---------- Public catalogue (security definer: returns only what is allowed) ----------
create function public.get_public_catalog(p_slug text)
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
              'id', i.id, 'kind', i.kind, 'isMock', i.is_mock,
              'width', i.width, 'height', i.height))
            from public.product_images i where i.product_id = pr.id
              and (i.kind = 'original' or (i.kind = 'cutout' and pr.show_cutout)
                or (i.kind = 'on_model' and pr.show_on_model))), '[]'::jsonb)
        ) as doc
        from public.products pr
        where pr.store_id = s.id and pr.status = 'published'
        order by pr.created_at desc limit 200
      ) p), '[]'::jsonb))
  from public.stores s where s.slug = p_slug
$$;

create function public.get_public_image(p_image_id uuid)
returns table (storage_path text, mime_type text, kind text)
language sql stable security definer set search_path = '' as $$
  select i.storage_path, i.mime_type, i.kind
  from public.product_images i join public.products p on p.id = i.product_id
  where i.id = p_image_id and p.status = 'published'
    and (i.kind = 'original' or (i.kind = 'cutout' and p.show_cutout)
      or (i.kind = 'on_model' and p.show_on_model))
$$;

-- ---------- AI (service_role only; the server checks ownership first) ----------
-- p_limits: { "store": {"cutout":n,"suggest":n,"on_model":n}, "global": {...} }
create function public.consume_ai_quota(p_store_id uuid, p_step text, p_limits jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_day date := (now() at time zone 'America/Lima')::date;
  v_global integer; v_store integer;
begin
  insert into public.ai_usage (scope, step, day)
    values ('global', p_step, v_day), (p_store_id::text, p_step, v_day)
    on conflict do nothing;
  -- Fixed lock order: global, then store.
  select used into v_global from public.ai_usage
    where scope = 'global' and step = p_step and day = v_day for update;
  select used into v_store from public.ai_usage
    where scope = p_store_id::text and step = p_step and day = v_day for update;
  if v_global >= coalesce((p_limits->'global'->>p_step)::integer, 0)
    or v_store >= coalesce((p_limits->'store'->>p_step)::integer, 0) then
    return false;
  end if;
  update public.ai_usage set used = used + 1
    where step = p_step and day = v_day and scope in ('global', p_store_id::text);
  return true;
end $$;

-- Creates draft, original image and the 3 jobs. Returns false if the id already existed in this store.
create function public.create_product_draft(
  p_product_id uuid, p_store_id uuid, p_storage_path text, p_mime_type text,
  p_width integer, p_height integer, p_model_id text, p_limits jsonb
) returns boolean language plpgsql set search_path = '' as $$
declare v_step text; v_error text;
begin
  insert into public.products (id, store_id) values (p_product_id, p_store_id)
    on conflict (id) do nothing;
  if not found then
    if exists (select 1 from public.products where id = p_product_id and store_id = p_store_id) then
      return false;
    end if;
    raise exception 'NOT_FOUND';
  end if;
  insert into public.product_images (product_id, kind, storage_path, mime_type, width, height)
    values (p_product_id, 'original', p_storage_path, p_mime_type, p_width, p_height);
  foreach v_step in array array['cutout','on_model','suggest'] loop
    -- "none": the seller opted out, so nothing is charged and nothing is ever sent.
    v_error := case
      when v_step = 'on_model' and p_model_id = 'none' then 'AI_NOT_CONFIGURED'
      when not public.consume_ai_quota(p_store_id, v_step, p_limits) then 'AI_LIMIT_REACHED'
    end;
    insert into public.ai_jobs (product_id, step, input, status, error_code, finished_at)
      values (p_product_id, v_step,
        case when v_step = 'on_model' then jsonb_build_object('modelId', p_model_id)
          else '{}'::jsonb end,
        case when v_error is null then 'queued' else 'failed' end,
        v_error,
        case when v_error is null then null else now() end);
  end loop;
  return true;
end $$;

-- Leases the job. No rows: busy, not due yet, finished, or waiting for the cutout.
create function public.claim_ai_job(p_job_id uuid, p_lease_seconds integer default 50)
returns setof public.ai_jobs language sql set search_path = '' as $$
  update public.ai_jobs j set
    lock_token = gen_random_uuid(),
    locked_until = now() + make_interval(secs => p_lease_seconds),
    tries = j.tries + case when j.status = 'waiting' then 0 else 1 end,
    status = case when j.status = 'queued' then 'running' else j.status end,
    started_at = coalesce(j.started_at, now())
  where j.id = p_job_id and j.status in ('queued','running','waiting')
    and (j.locked_until is null or j.locked_until < now()) and j.next_run_at <= now()
    and not (j.step = 'on_model' and exists (
      select 1 from public.ai_jobs c where c.product_id = j.product_id
        and c.step = 'cutout' and c.status in ('queued','running','waiting')))
  returning j.*
$$;

-- Completes the job and records its image in one transaction. false: the lease was lost.
-- p_image: null or { "storagePath", "mimeType", "width", "height" }
create function public.complete_ai_job(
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
      (product_id, kind, storage_path, mime_type, width, height, is_mock, job_id)
    values (v_job.product_id, v_job.step, p_image->>'storagePath', p_image->>'mimeType',
      (p_image->>'width')::integer, (p_image->>'height')::integer, p_is_mock, v_job.id);
  end if;
  return true;
end $$;

-- Seller-requested retry. Returns the job id to follow (same row or a new one).
create function public.retry_ai_job(p_job_id uuid, p_limits jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare v_job public.ai_jobs; v_store uuid; v_new uuid;
begin
  select * into v_job from public.ai_jobs where id = p_job_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_job.status <> 'failed' or coalesce(v_job.input->>'modelId', '') = 'none'
      or exists (select 1 from public.ai_jobs
        where product_id = v_job.product_id and step = v_job.step and attempt > v_job.attempt) then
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
  if not public.consume_ai_quota(v_store, v_job.step, p_limits) then
    raise exception 'AI_LIMIT_REACHED';
  end if;
  insert into public.ai_jobs (product_id, step, attempt, input)
    values (v_job.product_id, v_job.step, v_job.attempt + 1, v_job.input) returning id into v_new;
  return v_new;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.save_product(uuid,text,text,text,numeric,boolean,boolean,jsonb,boolean),
  public.set_product_status(uuid,text),
  public.adjust_stock(uuid,integer) to authenticated;
grant execute on function public.get_public_catalog(text) to anon, authenticated;
grant execute on all functions in schema public to service_role;

-- ---------- Storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', false, 10485760,
  array['image/jpeg','image/png','image/webp']);
-- No policies on storage.objects: no client reads or writes. service_role only.
