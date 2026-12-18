# 에이바이오 머티리얼즈 경영 대시보드

원메디코 경영 대시보드와 같은 구조로 만든 정적 대시보드입니다. 매출 원장(.xlsx)과 재고현황(.xlsx)을 Supabase에 올려 두고, GitHub Pages로 서비스합니다. 데이터베이스는 **원메디코와 별도의 Supabase 프로젝트**를 사용합니다.

## 구성

- `index.html`, `css/`, `js/` — 프론트엔드 전체 (빌드 과정 없는 순수 HTML/CSS/JS)
- `js/config.js` — **회사별 설정 파일** (회사명, Supabase 연결, 재고 형식·품목 분류, 마케팅 자료 폴더)
- `auth-redirect.html` — Microsoft 로그인 팝업이 돌아오는 빈 페이지 (지우지 마세요)
- `supabase/schema.sql` — 테이블·권한(RLS) 초기 설정 SQL
- `supabase/functions/admin-users/` — 계정 관리용 Edge Function

## 처음 설정하기

### 1. Supabase 새 프로젝트 만들기
1. https://supabase.com 에서 새 프로젝트 생성 (예: `abio-materials-dashboard`, 리전은 Seoul 권장)
2. 왼쪽 메뉴 **SQL Editor** → `supabase/schema.sql` 내용을 붙여 넣고 **Run**

### 2. 계정 관리 함수 배포
Supabase CLI가 설치된 PC에서 이 폴더를 열고:
```bash
supabase login
supabase link --project-ref <새 프로젝트 ref>
supabase functions deploy admin-users
```
(CLI 없이 하려면 Supabase 대시보드 **Edge Functions → Deploy a new function**에서 이름을 `admin-users`로 하고 `index.ts` 내용을 붙여 넣으면 됩니다.)

### 3. 첫 관리자 계정
1. **Authentication → Users → Add user**로 본인 계정 생성 (Auto Confirm 체크)
2. SQL Editor에서 실행:
   ```sql
   update public.profiles set is_admin = true where email = '본인이메일';
   ```
이후 계정은 대시보드의 "계정 관리" 메뉴에서 만들면 됩니다.

### 4. `js/config.js` 채우기
- `supabaseUrl`, `supabaseKey` — **Project Settings → API**의 Project URL과 publishable(anon) key
- `inventoryFormat` — 재고 엑셀 형식. 에이바이오 ERP 재고수불부는 `"erp"`(기본값)
- `inventoryIncludeCodePattern` — 대시보드에 넣을 품번 조건. 기본값 `"PA"`(엑셀 필터 `*PA*`와 같음, 자사 완제품 세트만). 비우면 원료·부자재까지 전부 들어감
- `codeLineRules` — 품번 앞 3자리로 라인(브랜드: 셀엑소좀·루미도르·세렉소 등)을 나누는 규칙
- `warehouses` — 창고 구분이 있는 형식일 때만 입력 (ERP 수불부는 비워 둠)
- `deviceUnitNames` / `deviceLineExtraNames` — "고객사 · 장비" 화면과 종합 화면의 제품(장비) 매출 구분에 쓰는 품명 목록. 비워 두면 전부 소모품으로 집계됩니다.
- `productLabel` — 화면에서 '장비' 대신 쓸 단어
- `lineRules` — 재고 품목을 라인(카테고리)으로 자동 분류하는 규칙

설정 전에는 로그인 화면에 "데이터베이스가 연결되지 않았습니다" 안내가 표시됩니다.

### 5. GitHub Pages 배포
1. GitHub에 새 저장소 생성 (예: `abio-materials-dashboard`) 후 이 폴더 내용을 업로드
2. 저장소 **Settings → Pages** → Branch `main` / `/ (root)` 저장
3. 몇 분 뒤 `https://<계정>.github.io/abio-materials-dashboard/` 로 접속

## 마케팅 자료 연결 (OneDrive 폴더)

사이드바의 **마케팅 자료** 메뉴는 OneDrive 공유 폴더 `11본부(마케팅팀)/001. 마케팅 머트리얼(ABio marketing share)`을 실시간으로 보여줍니다. 파일은 OneDrive에 그대로 있고 대시보드에 복사하지 않으니, OneDrive에서 파일을 추가하거나 고치면 화면의 **새로고침**만 누르면 바로 반영됩니다.

- 폴더 탐색 (하위 폴더 이동, 이름·날짜·크기 정렬), 목록 / 갤러리(이미지 썸네일) 보기
- **최근 업데이트**: 전체 하위 폴더에서 최근 수정된 파일 100개 (7일 이내는 NEW 표시)
- **검색**: 전체 하위 폴더에서 파일·폴더 이름으로 검색
- 파일별 열기(Office 온라인/미리보기), 받기, 링크 복사
- 각 사용자는 **본인 회사 Microsoft 계정**으로 로그인하고, OneDrive에서 그 폴더 권한이 있는 사람만 파일이 보입니다

### 설정 (관리자 1회, 약 10분)
1. https://portal.azure.com → **Microsoft Entra ID → 앱 등록 → 새 등록**
   - 이름: `에이바이오 경영 대시보드`
   - 지원되는 계정 유형: **이 조직 디렉터리의 계정만**
   - 리디렉션 URI: 플랫폼 **단일 페이지 애플리케이션(SPA)**, 주소 `https://<계정>.github.io/abio-materials-dashboard/auth-redirect.html`
2. 만든 앱의 **API 사용 권한 → 권한 추가 → Microsoft Graph → 위임된 권한**에서 `Files.Read.All`, `Sites.Read.All` 추가 → **관리자 동의 허용** 클릭
3. 앱 **개요**의 `애플리케이션(클라이언트) ID`, `디렉터리(테넌트) ID`를 `js/config.js`의 `marketingDrive.msClientId`, `msTenantId`에 입력
4. (권장) OneDrive에서 해당 폴더 → **공유 → 링크 복사**로 받은 주소를 `marketingDrive.sharingLink`에 입력
   (비워 두면 `folderUrl`의 폴더 주소로 찾아가며, 대부분 이것만으로도 동작합니다)

설정 전에는 메뉴를 누르면 안내와 함께 **OneDrive에서 열기** 버튼만 표시됩니다. 메뉴를 숨기려면 `marketingDrive.enabled: false`.

## 데이터 갱신

관리자 계정으로 로그인 후 "데이터 업로드" 메뉴에서 엑셀 파일을 그대로 올리면 됩니다. 업로드 형식은 원메디코와 같습니다.
- **매출 원장**: 첫 열 헤더가 `일자`인 판매현황 엑셀 (일자 / 담당자명 / 품명 / 수량 / 단가 / 공급가액 / 부가세 / 합계 / 거래처 / 외화 / 외화금액 / 적요)
- **재고현황 (ERP 재고수불부)**: `No / 품번 / 품명 / 규격 / 재고단위 / 기초재고 / 입고 / 출고 / 기말재고 / 안전재고 …` 헤더가 있는 시트. 기준일은 시트 이름이나 파일 이름의 날짜(예: `12.17 재고`, `12.17_재고.xlsx`)에서 읽습니다.
  - 품번이 A로 시작하는 비재고 항목(기타매출·개발비·운반비), TEST 품목, 합계행은 제외
  - 같은 품명이 여러 품번에 있으면 `품명 (품번)`으로 구분
  - 엑셀의 안전재고 값은 "품목 설정"에 자동으로 채워짐 (이미 설정한 품목은 유지)
  - 원메디코 형식(`재고수량 YY.MM.DD` 시트)은 `inventoryFormat: "wonmedico"`로 바꾸면 계속 쓸 수 있음

이미 등록된 거래는 자동으로 건너뛰고, 재고는 더 최근 날짜 파일이 올라오면 현재고가 교체됩니다 (이전 날짜는 이력으로 보관).

> 이미 schema.sql을 실행한 프로젝트라면, 재고 테이블에 ERP 항목 열을 추가하는 `supabase/migrations/001_erp_inventory.sql`을 한 번 실행하세요.

## 매출 데이터 (ERP 매출마감현황)

- **업로드**: "데이터 업로드 → 매출 원장"에 ERP 매출마감현황(BLG0070) 엑셀을 그대로 올립니다. 파일에 들어 있는 기간의 기존 매출은 파일 내용으로 교체되므로, 올해 전체 파일을 매번 올려도 중복되지 않고 수정·취소분도 반영됩니다.
- **매출 기준**: 공급가(부가세 제외).
- **종합 · 매출 분석 · 재고**: '재고 관리'에 있는 품목(품번 일치)만 집계합니다. 타부서 ODM·원료 매출은 여기서 빠집니다.
- **5본부 판매현황**: 고객명이 `5본부_`로 시작하는 모든 거래 (전체 품목 / 재고관리 품목만 전환 가능). 거래처를 해외 · 병원·의원 · 에스테틱샵 · 온라인몰 · 국내 유통·기업으로 자동 분류합니다.
- **에스테틱샵 판매현황**: 본부와 관계없이 이름이 에스테틱·뷰티샵으로 보이는 국내 거래처. 분류 규칙과 예외 거래처는 `js/config.js`의 `customerTypeRules`, `shopCustomerInclude`, `shopCustomerExclude`에서 고칩니다.
- 이미 schema.sql을 실행한 프로젝트라면 `supabase/migrations/003_erp_sales.sql`을 한 번 실행하세요.
