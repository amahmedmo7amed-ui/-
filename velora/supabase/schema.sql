-- Velora: قاعدة بيانات فاضية. شغّل الملف ده مرة واحدة في Supabase > SQL Editor
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, phone text, address text,
  is_admin boolean not null default false
);
create table public.categories (
  id bigint generated always as identity primary key,
  name text not null unique check (length(trim(name)) > 0)
);
create table public.products (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  description text,
  category_id bigint references public.categories(id) on delete set null,
  price numeric(10,2) not null check (price > 0),
  old_price numeric(10,2) check (old_price is null or old_price > price),
  stock int not null default 0 check (stock >= 0),
  color text,
  size text check (size in ('mini','medium','large')),
  offer_ends_at timestamptz,
  images text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  status text not null default 'new' check (status in ('new','preparing','shipped','delivered','cancelled')),
  delivery_method text not null check (delivery_method in ('delivery','pickup')),
  customer_name text not null, phone text not null, address text, notes text,
  shipping_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);
create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint references public.products(id) on delete set null,
  name text not null, price numeric(10,2) not null, qty int not null check (qty > 0)
);
create table public.reviews (
  id bigint generated always as identity primary key,
  order_id bigint not null unique references public.orders(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text, created_at timestamptz not null default now()
);
create table public.settings (
  id int primary key default 1 check (id = 1),
  hero_image text, whatsapp text,
  shipping_fee numeric(10,2) not null default 0 check (shipping_fee >= 0)
);

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, full_name) values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
-- لو فيه حسابات اتعملت قبل تشغيل الملف
insert into public.profiles(id, full_name) select id, raw_user_meta_data->>'full_name' from auth.users;

-- الأسعار والمخزون بيتحسبوا هنا على السيرفر، مش من المتصفح
create function public.place_order(p_items jsonb, p_method text, p_name text, p_phone text, p_address text default null, p_notes text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_order bigint; v_fee numeric := 0; v_total numeric := 0; r record; p public.products%rowtype;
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
    if p.offer_ends_at is not null and p.offer_ends_at <= now() then raise exception 'العرض على "%" انتهى', p.name; end if;
    if p.stock < r.qty then raise exception 'الكمية المتاحة من "%" هي % بس', p.name, p.stock; end if;
    update public.products set stock = stock - r.qty where id = p.id;
    insert into public.order_items(order_id, product_id, name, price, qty) values (v_order, p.id, p.name, p.price, r.qty);
    v_total := v_total + p.price * r.qty;
  end loop;
  update public.orders set total = v_total + v_fee where id = v_order;
  return v_order;
end $$;

-- الزبونة تلغي الطلب وهو "جديد" بس. الإدارة تغيّر أي حالة، والإلغاء بيرجّع المخزون
create function public.set_order_status(p_order bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v_admin boolean := public.is_admin();
begin
  select * into o from public.orders where id = p_order for update;
  if not found or auth.uid() is null or (not v_admin and o.user_id <> auth.uid()) then raise exception 'الطلب مش موجود'; end if;
  if not v_admin and not (p_status = 'cancelled' and o.status = 'new') then raise exception 'مينفعش تلغي الطلب بعد بدء التجهيز'; end if;
  if o.status = 'cancelled' then raise exception 'الطلب ملغي بالفعل'; end if;
  update public.orders set status = p_status where id = p_order;
  if p_status = 'cancelled' then
    update public.products p set stock = p.stock + i.qty from public.order_items i where i.order_id = p_order and p.id = i.product_id;
  end if;
end $$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.reviews enable row level security;
alter table public.settings enable row level security;

create policy profile_read on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profile_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy cat_read on public.categories for select using (true);
create policy cat_admin on public.categories for all using (public.is_admin()) with check (public.is_admin());
create policy prod_read on public.products for select using (is_active or public.is_admin());
create policy prod_admin on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy order_read on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy item_read on public.order_items for select using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
create policy review_read on public.reviews for select using (true);
create policy review_add on public.reviews for insert with check (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid() and o.status = 'delivered'));
create policy set_read on public.settings for select using (true);
create policy set_admin on public.settings for all using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to anon, authenticated;
revoke all on public.profiles, public.categories, public.products, public.orders, public.order_items, public.reviews, public.settings from anon, authenticated;
grant select on public.categories, public.products, public.reviews, public.settings to anon, authenticated;
grant select on public.profiles, public.orders, public.order_items to authenticated;
grant update (full_name, phone, address) on public.profiles to authenticated;
grant insert, update, delete on public.categories, public.products, public.settings to authenticated;
grant insert on public.reviews to authenticated;
revoke execute on function public.place_order(jsonb,text,text,text,text,text), public.set_order_status(bigint,text) from public, anon;
grant execute on function public.place_order(jsonb,text,text,text,text,text), public.set_order_status(bigint,text) to authenticated;

-- مخزن صور المنتجات: الكل يشوف، والإدارة بس ترفع وتمسح
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images','product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy velora_img_read on storage.objects for select using (bucket_id = 'product-images' and public.is_admin());
create policy velora_img_add on storage.objects for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
create policy velora_img_del on storage.objects for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());
commit;
