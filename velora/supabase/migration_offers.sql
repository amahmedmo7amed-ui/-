-- العروض المؤقتة: شغّل الملف ده مرة واحدة في Supabase > SQL Editor (بعد schema.sql)
begin;

create table if not exists public.offers (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  old_price numeric(10,2) not null check (old_price > 0),
  offer_price numeric(10,2) not null check (offer_price > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (offer_price < old_price),
  check (ends_at > starts_at)
);
create index if not exists offers_product_idx on public.offers(product_id);

alter table public.offers enable row level security;
drop policy if exists offers_read on public.offers;
drop policy if exists offers_admin on public.offers;
create policy offers_read on public.offers for select using (is_active or public.is_admin());
create policy offers_admin on public.offers for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.offers from anon, authenticated;
grant select on public.offers to anon, authenticated;
grant insert, update, delete on public.offers to authenticated;

-- الطلب بيتحسب بسعر العرض الجاري وقت الطلب، من السيرفر مش من المتصفح
create or replace function public.place_order(p_items jsonb, p_method text, p_name text, p_phone text, p_address text default null, p_notes text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_order bigint; v_fee numeric := 0; v_total numeric := 0; v_price numeric; r record; p public.products%rowtype;
begin
  if auth.uid() is null then raise exception 'سجّل دخولك الأول'; end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_phone),'') = '' then raise exception 'الاسم ورقم الموبايل مطلوبين'; end if;
  if p_method is null or p_method not in ('delivery','pickup') then raise exception 'طريقة استلام غير صحيحة'; end if;
  if p_method = 'delivery' and coalesce(trim(p_address),'') = '' then raise exception 'اكتب عنوان التوصيل'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'السلة فاضية'; end if;
  if p_method = 'delivery' then select coalesce(max(shipping_fee),0) into v_fee from public.settings; end if;
  insert into public.orders(user_id, delivery_method, customer_name, phone, address, notes, shipping_fee)
  values (auth.uid(), p_method, p_name, p_phone, p_address, p_notes, v_fee) returning id into v_order;
  for r in select (x->>'id')::bigint as id, sum((x->>'qty')::int) as qty, min((x->>'qty')::int) as low
           from jsonb_array_elements(p_items) x group by 1 order by 1 loop
    if r.qty is null or r.low <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select * into p from public.products where id = r.id and is_active for update;
    if not found then raise exception 'فيه منتج في السلة مبقاش متاح'; end if;
    if p.stock < r.qty then raise exception 'الكمية المتاحة من "%" هي % بس', p.name, p.stock; end if;
    select min(o.offer_price) into v_price from public.offers o
      where o.product_id = p.id and o.is_active and o.starts_at <= now() and o.ends_at > now();
    v_price := coalesce(v_price, p.price);
    update public.products set stock = stock - r.qty where id = p.id;
    insert into public.order_items(order_id, product_id, name, price, qty) values (v_order, p.id, p.name, v_price, r.qty);
    v_total := v_total + v_price * r.qty;
  end loop;
  update public.orders set total = v_total + v_fee where id = v_order;
  return v_order;
end $$;

commit;
