-- 매출처별 매출현황의 '구분'(수출 · 병·의원 · 국내)을 저장하는 열 (2026-12-31 적용 완료)
alter table public.sales add column if not exists sales_group text;
