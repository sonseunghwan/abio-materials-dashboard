-- =====================================================================
--  에이바이오 머티리얼즈 경영 대시보드 — Supabase 초기 스키마
--  새 Supabase 프로젝트의 SQL Editor에 통째로 붙여 넣고 Run 하세요. (한 번만)
--  권한 정책은 원메디코 대시보드 화면 동작에 맞춰 구성했습니다:
--    · 조회: 로그인한 모든 사용자
--    · 매출 업로드/수정, 재고 이력 업로드, 계정 관리: 관리자만
--    · 재고 품목·입출고 기록·품목 설정: 로그인한 모든 사용자
--      (입출고 기록 삭제는 본인이 쓴 것 또는 관리자)
-- =====================================================================

-- ---------- 사용자 프로필 ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  is_admin    boolean not null default false,
  department  text,
  position    text,
  created_at  timestamptz not null default now()
);

-- 관리자 여부 확인 함수 (RLS 안에서 재귀 없이 쓰기 위해 security definer)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- 회원 생성 시 프로필 자동 생성
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 매출 원장 ----------
create table if not exists public.sales (
  id             bigserial primary key,
  row_key        text not null unique,
  sale_date      date not null,
  seq            integer default 0,
  manager        text,
  item_name      text not null,
  qty            numeric,
  unit_price     numeric,
  supply_amount  numeric,
  vat            numeric,
  total_amount   numeric,
  customer       text,
  fx_currency    text,
  fx_amount      numeric,
  note           text,
  -- ERP 매출마감현황 형식
  closing_no      text,
  division        text,
  customer_raw    text,
  item_code       text,
  spec            text,
  unit            text,
  amount_with_vat numeric,
  trade_type      text,
  account_type    text,
  created_at     timestamptz not null default now()
);
create index if not exists sales_item_code_idx on public.sales (item_code);
create index if not exists sales_division_idx on public.sales (division);
create index if not exists sales_sale_date_idx on public.sales (sale_date);
create index if not exists sales_item_idx on public.sales (item_name);

-- ---------- 현재 재고 (최신 스냅샷) ----------
create table if not exists public.inventory_current (
  id              bigserial primary key,
  snapshot_date   date,
  line_category   text,
  item_name       text not null unique,
  total_qty       numeric,
  hq_qty          numeric,   -- 창고 1 (config.js warehouses[0])
  saeseoul_qty    numeric,   -- 창고 2 (config.js warehouses[1])
  shipped_qty     numeric,
  daejeon_qty     numeric,   -- 창고 3 (config.js warehouses[2])
  received_date   date,
  expiry_date     date,
  production_qty  numeric,
  -- ERP 재고수불부 형식에서 쓰는 항목
  item_code       text,
  spec            text,
  unit            text,
  opening_qty     numeric,
  in_qty          numeric,
  out_qty         numeric
);
create index if not exists inv_cur_code_idx on public.inventory_current (item_code);

-- ---------- 재고 스냅샷 이력 ----------
create table if not exists public.inventory_history (
  id             bigserial primary key,
  snapshot_date  date not null,
  item_name      text not null,
  line_category  text,
  total_qty      numeric,
  hq_qty         numeric,
  saeseoul_qty   numeric,
  daejeon_qty    numeric,
  unique (snapshot_date, item_name)
);

-- ---------- 입출고 기록 ----------
create table if not exists public.inventory_transactions (
  id                bigserial primary key,
  item_name         text not null,
  tx_type           text not null check (tx_type in ('입고','반품입고','조정(증가)','출고','폐기','조정(감소)')),
  qty               numeric not null check (qty > 0),
  warehouse         text,
  tx_date           date not null default current_date,
  note              text,
  created_by        uuid references auth.users(id) on delete set null default auth.uid(),
  created_by_email  text,
  created_at        timestamptz not null default now()
);
create index if not exists inv_tx_item_idx on public.inventory_transactions (item_name);

-- ---------- 품목별 재고 설정 ----------
create table if not exists public.item_settings (
  item_name       text primary key,
  safety_stock    numeric,
  reorder_point   numeric,
  target_stock    numeric,
  unit_cost       numeric,
  supplier        text,
  lead_time_days  numeric,
  updated_at      timestamptz default now(),
  updated_by      uuid references auth.users(id) on delete set null
);

-- =====================================================================
--  Row Level Security
-- =====================================================================
alter table public.profiles               enable row level security;
alter table public.sales                  enable row level security;
alter table public.inventory_current      enable row level security;
alter table public.inventory_history      enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.item_settings          enable row level security;

-- profiles: 본인 또는 관리자 조회, 부서/직급 수정은 관리자
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- is_admin 컬럼은 Edge Function(service role)만 바꿀 수 있게 막음
revoke update (is_admin) on public.profiles from authenticated;

-- sales: 조회는 로그인 사용자, 쓰기는 관리자
drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales for select to authenticated using (true);
drop policy if exists sales_admin_write on public.sales;
create policy sales_admin_write on public.sales for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- inventory_history: 조회는 로그인 사용자, 쓰기는 관리자(업로드)
drop policy if exists inv_hist_select on public.inventory_history;
create policy inv_hist_select on public.inventory_history for select to authenticated using (true);
drop policy if exists inv_hist_admin_write on public.inventory_history;
create policy inv_hist_admin_write on public.inventory_history for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- inventory_current / item_settings: 로그인 사용자 모두 조회·수정
drop policy if exists inv_cur_all on public.inventory_current;
create policy inv_cur_all on public.inventory_current for all to authenticated using (true) with check (true);
drop policy if exists item_settings_all on public.item_settings;
create policy item_settings_all on public.item_settings for all to authenticated using (true) with check (true);

-- inventory_transactions: 조회·추가는 로그인 사용자, 삭제는 본인 기록 또는 관리자
drop policy if exists inv_tx_select on public.inventory_transactions;
create policy inv_tx_select on public.inventory_transactions for select to authenticated using (true);
drop policy if exists inv_tx_insert on public.inventory_transactions;
create policy inv_tx_insert on public.inventory_transactions for insert to authenticated
  with check (created_by = auth.uid());
drop policy if exists inv_tx_delete on public.inventory_transactions;
create policy inv_tx_delete on public.inventory_transactions for delete to authenticated
  using (created_by = auth.uid() or public.is_admin());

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

-- =====================================================================
--  첫 관리자 지정 (Authentication > Users 에서 계정을 만든 뒤 이메일을 바꿔 실행)
-- =====================================================================
-- update public.profiles set is_admin = true where email = 'admin@example.com';

-- 대시보드(로그인 사용자)가 테이블에 접근할 수 있도록 권한 부여 (실제 허용 범위는 위 RLS 정책이 결정)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
