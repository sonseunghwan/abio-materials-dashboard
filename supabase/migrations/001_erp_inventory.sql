-- ERP 재고수불부 형식용 열 추가 (schema.sql을 이 업데이트 전에 실행한 경우에만 필요)
alter table public.inventory_current add column if not exists item_code   text;
alter table public.inventory_current add column if not exists spec        text;
alter table public.inventory_current add column if not exists unit        text;
alter table public.inventory_current add column if not exists opening_qty numeric;
alter table public.inventory_current add column if not exists in_qty      numeric;
alter table public.inventory_current add column if not exists out_qty     numeric;
create index if not exists inv_cur_code_idx on public.inventory_current (item_code);
