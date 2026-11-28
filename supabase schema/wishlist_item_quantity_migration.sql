-- Wishlist item quantity (units)
-- Run once in the Supabase SQL editor.
alter table public.wishlist_items
  add column if not exists quantity integer not null default 1;

alter table public.wishlist_items
  drop constraint if exists wishlist_items_quantity_check;

alter table public.wishlist_items
  add constraint wishlist_items_quantity_check check (quantity >= 1 and quantity <= 999);
