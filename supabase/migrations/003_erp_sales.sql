-- ERP 매출마감현황 형식용 열 추가
alter table public.sales add column if not exists closing_no      text;
alter table public.sales add column if not exists division        text;   -- 5본부 등
alter table public.sales add column if not exists customer_raw    text;   -- '5본부_거래처명' 원본
alter table public.sales add column if not exists item_code       text;
alter table public.sales add column if not exists spec            text;
alter table public.sales add column if not exists unit            text;
alter table public.sales add column if not exists amount_with_vat numeric;
alter table public.sales add column if not exists trade_type      text;   -- DOMESTIC / T/T
alter table public.sales add column if not exists account_type    text;   -- 제품 / 상품 / 수익 ...
create index if not exists sales_item_code_idx on public.sales (item_code);
create index if not exists sales_division_idx on public.sales (division);
