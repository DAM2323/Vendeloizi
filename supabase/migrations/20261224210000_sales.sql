-- Store dashboard and sales. Additive only: the code already deployed keeps working.

-- ---------- Table ----------
-- One row is one unit. Name, size and price are copied, so editing or deleting a garment keeps history.
create table public.sales (
  id uuid primary key,                      -- client-generated: retrying never sells twice
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  name text not null,
  size text not null,
  price numeric(10,2) not null check (price > 0),
  sold_at timestamptz not null default now()
);
create index sales_store_sold_idx on public.sales (store_id, sold_at desc);
-- For "on delete set null".
create index sales_product_idx on public.sales (product_id);
create index sales_variant_idx on public.sales (variant_id);

-- Sellers read their own rows. Only the functions below write.
revoke all on public.sales from anon, authenticated;
grant select on public.sales to authenticated;
grant all on public.sales to service_role;
alter table public.sales enable row level security;
create policy sales_select on public.sales for select to authenticated
  using (exists (select 1 from public.stores s where s.id = store_id));

-- ---------- Writes (security definer: ownership is checked by hand) ----------
-- Lock order, as in save_product and product deletion: product, then variant, then sale.
create function public.sell_unit(p_sale_id uuid, p_variant_id uuid)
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

  update public.product_variants set quantity = quantity - 1 where id = p_variant_id;
  insert into public.sales (id, store_id, product_id, variant_id, name, size, price)
    values (p_sale_id, v_store, v_product, p_variant_id, v_name, v_size, v_price)
    on conflict (id) do nothing;
  -- The id was taken in the meantime; raising also rolls the stock back.
  if not found then raise exception 'NOT_FOUND'; end if;
  return v_quantity - 1;
end $$;

-- Returns the stock of the size, or null when it no longer exists. Stock never passes 9999.
create function public.undo_sale(p_sale_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_product uuid; v_variant uuid; v_quantity integer;
begin
  select x.product_id, x.variant_id into v_product, v_variant
    from public.sales x join public.stores s on s.id = x.store_id
    where x.id = p_sale_id and s.owner_id = (select auth.uid());
  if not found then raise exception 'NOT_FOUND'; end if;

  perform 1 from public.products where id = v_product for share;
  perform 1 from public.product_variants where id = v_variant for no key update;
  delete from public.sales where id = p_sale_id;
  -- Undone by a parallel request while this one waited: nothing is added back.
  if not found then raise exception 'NOT_FOUND'; end if;

  update public.product_variants set quantity = least(quantity + 1, 9999)
    where id = v_variant returning quantity into v_quantity;
  return v_quantity;
end $$;

-- ---------- Reads (security invoker: RLS applies). Null when the caller has no store. ----------
-- Days are calendar days in Lima; "7d" and "30d" include today.
create function public.list_sales(p_period text)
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
          'price', m.price, 'soldAt', m.sold_at, 'imageId', i.id) order by m.sold_at desc, m.id)
      from (select * from matching order by sold_at desc, id limit 200) m
      left join public.product_images i on i.product_id = m.product_id and i.kind = 'original'
    ), '[]'::jsonb))
  from store
$$;

create function public.get_dashboard()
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
            select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'is_mock', i.is_mock,
              'width', i.width, 'height', i.height))
            from public.product_images i where i.product_id = p.id), '[]'::jsonb),
          'ai_jobs', coalesce((
            select jsonb_agg(jsonb_build_object('status', j.status))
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

revoke execute on function
  public.sell_unit(uuid,uuid), public.undo_sale(uuid),
  public.list_sales(text), public.get_dashboard()
  from public, anon, authenticated, service_role;
grant execute on function
  public.sell_unit(uuid,uuid), public.undo_sale(uuid),
  public.list_sales(text), public.get_dashboard()
  to authenticated;
