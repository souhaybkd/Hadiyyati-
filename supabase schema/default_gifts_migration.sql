-- Default (suggested) gifts
-- Admins manage this list from Admin → Default Gifts. Users can pick one when
-- adding a wishlist item; the item is then copied to their wishlist and they
-- can edit every field. Editing a default gift never changes items users
-- already added.
-- Run once in the Supabase SQL editor (safe to re-run).

create table if not exists public.default_gifts (
  id              uuid primary key default gen_random_uuid(),
  name_en         text not null,
  name_ar         text,
  description_en  text,
  description_ar  text,
  price           numeric(10, 2) not null check (price > 0),
  quantity        integer not null default 1 check (quantity >= 1 and quantity <= 999),
  image_url       text,
  product_url     text,
  sort_order      integer not null default 0,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists default_gifts_active_sort_idx
  on public.default_gifts (is_active, sort_order);

alter table public.default_gifts enable row level security;

-- Everyone (including signed-out visitors) can read active gifts; admins read all.
drop policy if exists "default_gifts_select" on public.default_gifts;
create policy "default_gifts_select" on public.default_gifts
  for select
  using (
    is_active
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );

-- Only admins can add / edit / delete.
drop policy if exists "default_gifts_admin_insert" on public.default_gifts;
create policy "default_gifts_admin_insert" on public.default_gifts
  for insert
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists "default_gifts_admin_update" on public.default_gifts;
create policy "default_gifts_admin_update" on public.default_gifts
  for update
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists "default_gifts_admin_delete" on public.default_gifts;
create policy "default_gifts_admin_delete" on public.default_gifts
  for delete
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- Starter list (only inserted when the table is empty).
insert into public.default_gifts
  (name_en, name_ar, description_en, description_ar, price, image_url, sort_order)
select * from (values
  ('Rose', 'وردة', null, null, 30.00, '/assets/img/default-gifts/rose.jpg', 1),
  ('Snacks for Bisi (cat treats)', 'وجبات خفيفة لبيسي (حلوى القطط)', null, null, 30.00, '/assets/img/default-gifts/cat-treats.jpg', 2),
  ('Nutrition Consultation', 'استشارة تغذية', 'From @Garden.Your.Mind', 'من @Garden.Your.Mind', 40.00, null, 3),
  ('Box of Chocolates', 'علبة شوكولاتة', null, null, 50.00, null, 4),
  ('Japanese Tea Collection', 'مجموعة الشاي الياباني', 'From @Garden.Your.Mind', 'من @Garden.Your.Mind', 60.00, null, 5),
  ('Perfume', 'عطر', null, null, 100.00, null, 6),
  ('Kimono', 'كيمونو', 'From @Kimonos_Lebanon', 'من @Kimonos_Lebanon', 200.00, null, 7),
  ('Spa Day', 'يوم سبا', null, null, 250.00, '/assets/img/default-gifts/spa-day.jpg', 8),
  ('Ring', 'خاتم', null, null, 300.00, '/assets/img/default-gifts/ring.jpg', 9),
  ('Bracelet', 'سوار', null, null, 400.00, null, 10),
  ('Necklace', 'عقد', null, null, 500.00, '/assets/img/default-gifts/necklace.jpg', 11),
  ('Vacation', 'عطلة', null, null, 1000.00, null, 12)
) as v(name_en, name_ar, description_en, description_ar, price, image_url, sort_order)
where not exists (select 1 from public.default_gifts);
