-- 가격 · 원가 · 마진 (대외비) — 관리자만 조회/수정 가능
create table if not exists public.product_prices (
  id               bigserial primary key,
  category         text,
  product_name     text not null,
  spec             text,
  item_code        text,
  sort_order       integer,
  -- 국내 판매가 (원)
  hospital_retail  numeric, hospital_supply numeric, medical_mall numeric, expert numeric,
  online_retail    numeric, offline_retail  numeric, center_price numeric, specialty_price numeric,
  shop_price       numeric, price_800 numeric, price_400a numeric, gold_price numeric, employee_price numeric,
  -- 원가
  cost_vat         numeric, cost_novat numeric,
  -- 마진율 (0~1)
  margin_hospital numeric, margin_center numeric, margin_shop numeric, margin_gold numeric, margin_online numeric,
  margin_center_retail numeric, margin_center_specialty numeric,
  source_file      text,
  uploaded_at      timestamptz default now(),
  uploaded_by      uuid references auth.users(id) on delete set null
);

alter table public.product_prices enable row level security;
drop policy if exists product_prices_admin on public.product_prices;
create policy product_prices_admin on public.product_prices for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
