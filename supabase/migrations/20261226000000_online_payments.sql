-- Online payment in test mode, and one fix for extra model views.
-- The code already deployed keeps working: every change is additive or behaves the same without orders.

-- ---------- Tables ----------
alter table public.sales add column channel text not null default 'manual'
  check (channel in ('manual','online'));

-- One row is one unit. Name, size, price and currency are copied. No buyer or card data, ever.
create table public.orders (
  id uuid primary key,                      -- client-generated: retrying never reserves twice
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  name text not null,
  size text not null,
  price numeric(10,2) not null check (price > 0),
  currency text not null,
  status text not null default 'pending'
    check (status in ('pending','paid','rejected','expired','refunded')),
  provider text not null check (provider in ('mock','mercadopago')),
  provider_payment_id text,                 -- the payment that paid, or the one to give back
  refund_due boolean not null default false,
  checkout_url text,
  sale_id uuid references public.sales(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (provider, provider_payment_id),
  check (not refund_due or (provider_payment_id is not null and status = 'expired'))
);
create index orders_store_created_idx on public.orders (store_id, created_at desc);
create index orders_reserved_idx on public.orders (variant_id, expires_at) where status = 'pending';
create index orders_product_idx on public.orders (product_id);
create index orders_sale_idx on public.orders (sale_id);

-- Sellers read their own rows. Only the server writes.
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy orders_select on public.orders for select to authenticated
  using (exists (select 1 from public.stores s where s.id = store_id));

-- ---------- Reservations ----------
-- Units held by pending orders that have not expired. No scheduled task: time alone frees them.
-- clock_timestamp(): callers ask after taking the size lock, which may have been a long wait.
create function public.reserved_units(p_variant_id uuid, p_except uuid default null)
returns integer language sql volatile set search_path = '' as $$
  select count(*)::integer from public.orders o
  where o.variant_id = p_variant_id and o.status = 'pending' and o.expires_at > clock_timestamp()
    and o.id is distinct from p_except
$$;

-- ---------- Order writes (service_role only; the server allows the demo store only) ----------
-- Lock order everywhere: store (advisory, creation only), product, size, order.
create function public.create_order(
  p_order_id uuid, p_slug text, p_product_id uuid, p_size text, p_provider text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_store public.stores; v_name text; v_price numeric; v_variant uuid; v_quantity integer;
  v_order public.orders;
begin
  select * into v_store from public.stores where slug = p_slug;
  if not found then raise exception 'NOT_FOUND'; end if;
  -- Orders of one store take turns, so the limits below hold.
  perform pg_advisory_xact_lock(hashtextextended('orders:' || v_store.id::text, 0));

  select * into v_order from public.orders where id = p_order_id;
  if found then
    if v_order.store_id = v_store.id and v_order.product_id = p_product_id
        and v_order.size = p_size and v_order.provider = p_provider then
      return jsonb_build_object('order', to_jsonb(v_order), 'created', false);
    end if;
    raise exception 'NOT_FOUND';
  end if;

  select name, price into v_name, v_price from public.products
    where id = p_product_id and store_id = v_store.id and status = 'published' for share;
  if not found then raise exception 'NOT_FOUND'; end if;
  select id, quantity into v_variant, v_quantity from public.product_variants
    where product_id = p_product_id and size = p_size for no key update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_quantity < 1 then raise exception 'OUT_OF_STOCK'; end if;
  if v_quantity <= public.reserved_units(v_variant) then raise exception 'UNIT_RESERVED'; end if;

  -- Abuse limits that need no personal data: open orders per size and per store, and new ones per hour.
  if public.reserved_units(v_variant) >= 3
    or (select count(*) from public.orders o where o.store_id = v_store.id
          and o.status = 'pending' and o.expires_at > clock_timestamp()) >= 10
    or (select count(*) from public.orders o where o.store_id = v_store.id
          and o.created_at > clock_timestamp() - interval '1 hour') >= 60 then
    raise exception 'ORDERS_BUSY';
  end if;

  insert into public.orders
      (id, store_id, product_id, variant_id, name, size, price, currency, provider, expires_at)
    values (p_order_id, v_store.id, p_product_id, v_variant, v_name, p_size, v_price,
      v_store.currency, p_provider, clock_timestamp() + interval '15 minutes')
    on conflict (id) do nothing returning * into v_order;
  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('order', to_jsonb(v_order), 'created', true);
end $$;

-- Call only with a payment the provider's API reports as approved, after checking amount and currency.
-- 'paid': this payment bought the unit. 'refund': give this payment back. 'refunded': already given back.
create function public.confirm_order(p_order_id uuid, p_provider text, p_payment_id text)
returns text language plpgsql set search_path = '' as $$
declare
  v_order public.orders; v_product uuid; v_variant uuid; v_quantity integer; v_others integer;
  v_active boolean; v_sale uuid;
begin
  if p_payment_id is null or p_payment_id = '' then raise exception 'VALIDATION'; end if;
  select product_id, variant_id into v_product, v_variant from public.orders
    where id = p_order_id and provider = p_provider;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform 1 from public.products where id = v_product for share;
  select quantity into v_quantity from public.product_variants where id = v_variant for no key update;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if v_order.status in ('paid','refunded') or v_order.refund_due then
    -- A second approved payment for the same order is money to give back.
    if v_order.provider_payment_id is distinct from p_payment_id then return 'refund'; end if;
    return case v_order.status when 'paid' then 'paid' when 'refunded' then 'refunded' else 'refund' end;
  end if;

  -- An order still holding its reservation only needs the unit to exist;
  -- a late one must not take a unit that another buyer is holding.
  v_active := v_order.status = 'pending' and v_order.expires_at > clock_timestamp();
  v_others := case when v_active then 0 else public.reserved_units(v_order.variant_id, v_order.id) end;
  -- The size may have been removed or recreated while this waited for the order row.
  if v_order.variant_id is null or v_quantity is null or v_quantity - v_others < 1 then
    update public.orders set status = 'expired', refund_due = true, provider_payment_id = p_payment_id
      where id = p_order_id;
    return 'refund';
  end if;

  update public.product_variants set quantity = quantity - 1 where id = v_order.variant_id;
  insert into public.sales (id, store_id, product_id, variant_id, name, size, price, channel)
    values (gen_random_uuid(), v_order.store_id, v_order.product_id, v_order.variant_id,
      v_order.name, v_order.size, v_order.price, 'online')
    returning id into v_sale;
  update public.orders set status = 'paid', provider_payment_id = p_payment_id, sale_id = v_sale,
    paid_at = clock_timestamp() where id = p_order_id;
  return 'paid';
end $$;

-- A declined attempt frees the unit. A later approved attempt is still honoured by confirm_order.
create function public.reject_order(p_order_id uuid, p_provider text)
returns void language sql set search_path = '' as $$
  update public.orders set status = 'rejected'
  where id = p_order_id and provider = p_provider and status = 'pending' and not refund_due
$$;

-- Call only once the provider has accepted the refund.
create function public.mark_order_refunded(p_order_id uuid, p_payment_id text)
returns void language sql set search_path = '' as $$
  update public.orders set status = 'refunded', refund_due = false
  where id = p_order_id and provider_payment_id = p_payment_id and refund_due
$$;

revoke execute on function
  public.reserved_units(uuid,uuid), public.create_order(uuid,text,uuid,text,text),
  public.confirm_order(uuid,text,text), public.reject_order(uuid,text),
  public.mark_order_refunded(uuid,text)
  from public, anon, authenticated;
grant execute on function
  public.reserved_units(uuid,uuid), public.create_order(uuid,text,uuid,text,text),
  public.confirm_order(uuid,text,text), public.reject_order(uuid,text),
  public.mark_order_refunded(uuid,text)
  to service_role;

-- ---------- Extra views ----------
-- The main model can be asked for as an extra view when its preview failed and left no image.
-- A failure with unknown outcome resumes the main job instead: same key, no second charge.
create or replace function public.request_model_view(
  p_product_id uuid, p_model_id text, p_limits jsonb, p_draft_only boolean default false
) returns uuid language plpgsql set search_path = '' as $$
declare v_store uuid; v_status text; v_main public.ai_jobs; v_job uuid;
begin
  select store_id, status into v_store, v_status from public.products
    where id = p_product_id for no key update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_draft_only and v_status <> 'draft' then raise exception 'DEMO_LOCKED'; end if;
  if p_model_id is null or p_model_id = 'none' then raise exception 'VALIDATION'; end if;
  select id into v_job from public.ai_jobs
    where product_id = p_product_id and step = 'model_view' and input->>'modelId' = p_model_id
    order by attempt desc limit 1;
  if found then return v_job; end if;

  select * into v_main from public.ai_jobs
    where product_id = p_product_id and step = 'on_model' order by attempt desc limit 1 for update;
  if found and p_model_id = coalesce(v_main.input->>'modelId', 'womenswear') then
    if v_main.status <> 'failed' or exists (select 1 from public.product_images
        where product_id = p_product_id and kind = 'on_model') then
      raise exception 'VALIDATION';
    end if;
    if v_main.error_code in ('AI_TIMEOUT','AI_UNAVAILABLE','AI_STORE_FAILED') and v_main.resumes < 2 then
      return public.retry_ai_job(v_main.id, p_limits);
    end if;
  end if;

  if not public.consume_ai_quota(v_store, 'on_model', p_limits) then
    raise exception 'AI_LIMIT_REACHED';
  end if;
  insert into public.ai_jobs (product_id, step, input)
    values (p_product_id, 'model_view', jsonb_build_object('modelId', p_model_id))
    returning id into v_job;
  return v_job;
end $$;

-- Same as before, plus: once a model has its extra view, the main preview of that model is not retried,
-- so the catalogue never gets the same model twice. Product before job, as in request_model_view.
create or replace function public.retry_ai_job(p_job_id uuid, p_limits jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare v_job public.ai_jobs; v_store uuid; v_new uuid; v_product uuid;
begin
  select product_id into v_product from public.ai_jobs where id = p_job_id;
  select store_id into v_store from public.products where id = v_product for no key update;
  select * into v_job from public.ai_jobs where id = p_job_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_job.status <> 'failed' or coalesce(v_job.input->>'modelId', '') = 'none'
      or exists (select 1 from public.ai_jobs
        where product_id = v_job.product_id and step = v_job.step and attempt > v_job.attempt
          and (v_job.step <> 'model_view' or input->>'modelId' = v_job.input->>'modelId'))
      or (v_job.step = 'on_model' and exists (select 1 from public.ai_jobs
        where product_id = v_job.product_id and step = 'model_view'
          and input->>'modelId' = coalesce(v_job.input->>'modelId', 'womenswear'))) then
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
  -- Extra views are paid from the same counter as the main preview.
  if not public.consume_ai_quota(v_store,
      case when v_job.step = 'model_view' then 'on_model' else v_job.step end, p_limits) then
    raise exception 'AI_LIMIT_REACHED';
  end if;
  insert into public.ai_jobs (product_id, step, attempt, input)
    values (v_job.product_id, v_job.step, v_job.attempt + 1, v_job.input) returning id into v_new;
  return v_new;
end $$;

-- ---------- Replaced functions (grants are kept by "create or replace") ----------
-- A unit held by an online buyer cannot be sold by hand.
create or replace function public.sell_unit(p_sale_id uuid, p_variant_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_store uuid; v_product uuid; v_status text; v_name text; v_price numeric;
  v_size text; v_quantity integer; v_sale public.sales;
begin
  if p_sale_id is null or p_variant_id is null then raise exception 'VALIDATION'; end if;
  -- "for share": sales of one garment do not queue, edits and deletion wait.
  select p.id, p.store_id, p.status, p.name, p.price
    into v_product, v_store, v_status, v_name, v_price
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.stores s on s.id = p.store_id
    where v.id = p_variant_id and s.owner_id = (select auth.uid())
    for share of p;
  if not found then raise exception 'NOT_FOUND'; end if;
  select size, quantity into v_size, v_quantity
    from public.product_variants where id = p_variant_id for no key update;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Looked up after the variant lock, so a parallel retry sees the first sale.
  select * into v_sale from public.sales where id = p_sale_id;
  if found then
    if v_sale.store_id = v_store and v_sale.variant_id = p_variant_id then return v_quantity; end if;
    raise exception 'NOT_FOUND';
  end if;
  if v_status = 'draft' then raise exception 'PRODUCT_INCOMPLETE'; end if;
  if v_quantity < 1 then raise exception 'OUT_OF_STOCK'; end if;
  if v_quantity <= public.reserved_units(p_variant_id) then raise exception 'UNIT_RESERVED'; end if;

  update public.product_variants set quantity = quantity - 1 where id = p_variant_id;
  insert into public.sales (id, store_id, product_id, variant_id, name, size, price)
    values (p_sale_id, v_store, v_product, p_variant_id, v_name, v_size, v_price)
    on conflict (id) do nothing;
  -- The id was taken in the meantime; raising also rolls the stock back.
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_quantity - 1;
end $$;

create or replace function public.undo_sale(p_sale_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_product uuid; v_variant uuid; v_quantity integer; v_channel text;
begin
  select x.product_id, x.variant_id, x.channel into v_product, v_variant, v_channel
    from public.sales x join public.stores s on s.id = x.store_id
    where x.id = p_sale_id and s.owner_id = (select auth.uid());
  if not found then raise exception 'NOT_FOUND'; end if;
  -- The money went through the provider: only a refund there can reverse it.
  if v_channel = 'online' then raise exception 'ONLINE_SALE'; end if;

  perform 1 from public.products where id = v_product for share;
  perform 1 from public.product_variants where id = v_variant for no key update;
  delete from public.sales where id = p_sale_id;
  -- Undone by a parallel request while this one waited: nothing is added back.
  if not found then raise exception 'NOT_FOUND'; end if;

  update public.product_variants set quantity = least(quantity + 1, 9999)
    where id = v_variant returning quantity into v_quantity;
  return v_quantity;
end $$;

create or replace function public.list_sales(p_period text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with store as (
    select id from public.stores where owner_id = (select auth.uid())
  ), period as (
    select (((now() at time zone 'America/Lima')::date
        - case p_period when 'today' then 0 when '30d' then 29 else 6 end)::timestamp
      at time zone 'America/Lima') as since
  ), matching as (
    select x.* from public.sales x, store, period
    where x.store_id = store.id and x.sold_at >= period.since
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object('units', count(*), 'amount', coalesce(sum(price), 0)) from matching),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'productId', m.product_id, 'name', m.name, 'size', m.size,
          'price', m.price, 'soldAt', m.sold_at, 'imageId', i.id, 'channel', m.channel) order by m.sold_at desc, m.id)
      from (select * from matching order by sold_at desc, id limit 200) m
      left join public.product_images i on i.product_id = m.product_id and i.kind = 'original'
    ), '[]'::jsonb))
  from store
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
          'price', r.price, 'soldAt', r.sold_at, 'imageId', i.id, 'channel', r.channel)
          order by r.sold_at desc, r.id)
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
              'size', v.size, 'available', v.quantity > public.reserved_units(v.id)))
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
