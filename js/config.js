// =====================================================================
//  에이바이오 머티리얼즈 경영 대시보드 — 회사별 설정
//  이 파일만 고치면 회사명·Supabase 연결·창고명·품목 분류를 바꿀 수 있습니다.
// =====================================================================
const APP_CONFIG = {
  // ---- 회사 표시 ----
  companyName: "에이바이오 머티리얼즈",
  logoMark: "AB",
  // 사업자등록번호 (사이드바 로고 아래 표시)
  bizNo: "839-81-01726",

  // ---- Supabase 연결 (새 프로젝트를 만든 뒤 채워 넣으세요) ----
  // Supabase 대시보드 > Project Settings > API 에서 확인
  //   supabaseUrl : https://xxxxxxxx.supabase.co
  //   supabaseKey : sb_publishable_... (publishable / anon key — 공개돼도 되는 키)
  // ※ 원메디코 프로젝트의 값을 그대로 쓰면 두 회사 데이터가 섞이니 반드시 새 프로젝트를 쓰세요.
  supabaseUrl: "https://turriqmxdaefokrekoyg.supabase.co",
  supabaseKey: "sb_publishable_w2YpQHczA7KUJVboZ-PQEA_P8P_NZd3",

  // ---- 브라우저 캐시 키 (원메디코 대시보드와 겹치지 않게) ----
  cacheKey: "abm_data_cache_v1",

  // ---- 재고현황 엑셀 형식 ----
  //   "erp"       : ERP 재고수불부 (No/품번/품명/규격/재고단위/기초재고/입고/출고/기말재고/안전재고...) — 에이바이오
  //   "wonmedico" : '재고수량 YY.MM.DD' 시트 여러 개 (원메디코 형식)
  inventoryFormat: "erp",
  // 재고 관리 대상 품목 (2026-12-31 관리품목 34개). 비워 두면 전체 품목 표시
  // 관리 품목 그룹 (재고 화면의 라인/카테고리)
  inventoryWatchGroups: {"117PA0022": "장비 소모품", "123PA0008": "루미도르", "123PA0013": "루미도르", "123PA0014": "루미도르", "123PA0015": "루미도르", "123PA0018": "루미도르", "124PA0019": "엑소테라피", "124PA0024": "엑소테라피", "124PA0025": "엑소테라피", "124PA0026": "엑소테라피", "124PA0027": "엑소테라피", "124PA0028": "엑소테라피", "124PA0029": "엑소테라피", "124PA0030": "엑소테라피", "124PA0032": "엑소테라피", "124PA0033": "엑소테라피", "124PA0035": "홈케어", "124PA0037": "홈케어", "124PA0039": "홈케어", "124PA0041": "스킨부스터", "124PA0045": "홈케어", "124PA0046": "홈케어", "124PA0047": "홈케어", "124PA0064": "엑소테라피", "124PA0065": "스킨부스터", "124PA0069": "스킨부스터", "124PA0070": "스킨부스터", "124PA0071": "스킨부스터", "124PA0072": "스킨부스터", "124PA0073": "홈케어", "124PA0076": "홈케어", "124PA0077": "홈케어", "PU010009": "이너뷰티", "PU010011": "이너뷰티"},
  inventoryWatchCodes: ["117PA0022", "123PA0008", "123PA0013", "123PA0014", "123PA0015", "123PA0018", "124PA0019", "124PA0024", "124PA0025", "124PA0026", "124PA0027", "124PA0028", "124PA0029", "124PA0030", "124PA0032", "124PA0033", "124PA0035", "124PA0037", "124PA0039", "124PA0041", "124PA0045", "124PA0046", "124PA0047", "124PA0064", "124PA0065", "124PA0069", "124PA0070", "124PA0071", "124PA0072", "124PA0073", "124PA0076", "124PA0077", "PU010009", "PU010011"],

  // ---- 창고 이름 ----
  // 비워 두면([]) 창고 구분 없이 '기말재고' 하나로 표시합니다. (ERP 수불부는 창고 구분이 없음)
  // 원메디코 형식처럼 창고가 3곳이면 예: ["본사", "제2창고", "제3창고"]
  warehouses: [],

  // 유통기한 / 입고일 / 생산수량 열 표시 여부 (ERP 수불부에는 없는 정보)
  showExpiry: false,

  // ---- ERP 수불부 업로드 규칙 ----
  // 대시보드에 넣을 품목: 품번에 이 글자가 들어간 것만 (엑셀 필터 '*PA*'와 같음 = 자사 완제품 세트)
  // 원료·부자재까지 모두 넣으려면 "" 로 비우세요.
  inventoryIncludeCodePattern: "PA",
  // 이 품번 패턴은 재고가 아닌 항목(기타매출·개발비·운반비, 테스트, 합계행)이라 건너뜁니다.
  inventorySkipCodePattern: "^(A\\d|TEST|합계)",
  // 기초·입고·출고·기말이 모두 0인(움직임 없는) 품목은 건너뜁니다.
  inventorySkipDormant: true,
  // 품번 → 라인(브랜드) 분류. 위에서부터 처음 맞는 규칙을 씁니다. 안 맞으면 "기타".
  codeLineRules: [
    { pattern: "^102", line: "셀엑소좀" },
    { pattern: "^117", line: "HIFU·플라젯" },
    { pattern: "^121", line: "퓨렉소" },
    { pattern: "^123", line: "루미도르" },
    { pattern: "^124", line: "세렉소" }
  ],

  // ---- 매출 데이터 ----
  // "erp" : ERP 매출마감현황(BLG0070: No/마감일자/고객/.../품번/품명/공급가...) — 에이바이오
  salesFormat: "erp",
  // 종합·매출 분석 화면은 '재고 관리'에 있는 품목(품번 기준)만 집계합니다.
  // 재고가 아직 없으면 품번에 이 글자가 들어간 품목으로 대신 거릅니다.
  coreSalesCodePattern: "PA",
  // false: 업로드한 매출 파일(영업팀 매출처별 매출현황) 전체를 종합 · 매출 분석에 그대로 씁니다.
  // true : 위 규칙대로 '재고 관리' 품목만 집계합니다.
  coreSalesOnly: false,

  // ---- 채널 메뉴 (5본부 · 에스테틱샵) ----
  division5Prefix: "5본부",
  // true: '5본부 판매현황'에 업로드한 매출 파일의 모든 거래처를 보여줍니다 (매출처별 매출현황 기준).
  division5AllCustomers: true,
  // 고객명으로 거래처 유형을 나누는 규칙 (위에서부터 먼저 맞는 것). 해외는 거래구분 T/T 또는 원화 외 통화로 판단.
  customerTypeRules: [
    { type: "온라인몰", pattern: "온라인" },
    { type: "병원·의원", pattern: "의원|병원|피부과|성형외과|치과|clinic|클리닉|hospital" },
    { type: "에스테틱샵", pattern: "뷰티|에스테틱|스킨케어|aesthetic|esthetic|헤어|두피|속눈썹|살롱|샵|아카데미|beauty" }
  ],
  // 이름만으로는 안 보이지만 에스테틱샵(센터점)으로 볼 거래처 / 에스테틱샵에서 뺄 거래처
  shopCustomerInclude: ["셀랑스", "도나", "원봉컴퍼니", "가연코스메틱", "모앤영 당산점", "미인본가"],
  shopCustomerExclude: [],

  // ---- 핵심 제품 배너 (사이드바 미니 배너 + 종합 화면 제품 카드) ----
  // 이미지는 img/products/ 폴더. 순서를 바꾸거나 빼면 화면에도 그대로 반영됩니다.
  featuredProducts: [
    { name: "Celexo Refine Exo-Cica", tagline: "Trouble Care · Cica Exosome Booster", benefits: ["Skin Soothing", "Barrier Repair", "Blemish Care"], color: "#284445", mini: "img/products/celexo-1-mini.jpg", full: "img/products/celexo-1.jpg" },
    { name: "Celexo Refine RCM", tagline: "ECM Remodeling · Dual Collagen Booster", benefits: ["Skin Firmness", "Elasticity", "Deep Hydration"], color: "#754261", mini: "img/products/celexo-2-mini.jpg", full: "img/products/celexo-2.jpg" },
    { name: "Celexo Refine Black Label Plus", tagline: "High-end Tone Up Booster", benefits: ["Brightening", "Tone Evenness", "Dark Spot Care"], color: "#4A382C", mini: "img/products/celexo-3-mini.jpg", full: "img/products/celexo-3.jpg" },
    { name: "Celexo Refine Black Label", tagline: "Anti-aging · Advanced Exosome Booster", benefits: ["Wrinkle Care", "Rejuvenation", "Hydration"], color: "#3D3F4B", mini: "img/products/celexo-4-mini.jpg", full: "img/products/celexo-4.jpg" },
    { name: "Celexo Refine AAPE", tagline: "Hair & Scalp Booster", benefits: ["Less Hair Shedding", "Scalp Barrier", "DPC Proliferation"], color: "#442E5C", mini: "img/products/celexo-5-mini.jpg", full: "img/products/celexo-5.jpg" }
  ],

  // ---- 마케팅 자료 (OneDrive / SharePoint 폴더 연결) ----
  // 회사 Microsoft 365 계정으로 로그인해서 폴더를 실시간으로 보여줍니다. (README '마케팅 자료 연결' 참고)
  marketingDrive: {
    enabled: true,
    menuLabel: "마케팅 자료",
    // Azure Portal > 앱 등록 에서 만든 앱의 '애플리케이션(클라이언트) ID'와 '디렉터리(테넌트) ID'
    msClientId: "47ea2c4a-50b7-4e58-a791-72cd29496ac1",
    msTenantId: "a3bf8929-c156-4dc3-8735-103c781373ea",
    // OneDrive에서 폴더 우클릭 > 공유 > '링크 복사'로 받은 링크 (가장 확실한 방법, 있으면 이걸 먼저 씀)
    sharingLink: "",
    // 브라우저 주소창의 폴더 주소 (sharingLink가 없을 때 사용)
    folderUrl: "https://abioadmin-my.sharepoint.com/shared?id=%2Fpersonal%2Fbjchoi%5Fa%2Dbio%5Fco%5Fkr%2FDocuments%2F11%EB%B3%B8%EB%B6%80%28%EB%A7%88%EC%BC%80%ED%8C%85%ED%8C%80%29%2F001%2E%20%EB%A7%88%EC%BC%80%ED%8C%85%20%EB%A8%B8%ED%8A%B8%EB%A6%AC%EC%96%BC%28ABio%20marketing%20share%29&listurl=%2Fpersonal%2Fbjchoi%5Fa%2Dbio%5Fco%5Fkr%2FDocuments&share=cgqpZKpQ0F3eT7GIOPEy7AhCEgUDxh5hZuYwWKZoOCGl1asmWw"
  },

  // ---- 매출 분류: 제품(장비) vs 소모품 ----
  // productLabel: 화면에서 '장비' 대신 쓸 말 (예: "장비", "제품", "원료")
  productLabel: "장비",
  // 판매 '대수'로 셀 본체 품명 (매출 원장의 품명과 정확히 일치)
  deviceUnitNames: [],
  // 대수로 세지는 않지만 제품(장비) 매출로 묶을 품명 (카트리지·부속 등)
  deviceLineExtraNames: [],
  // 매출 집계에서 제외할 품명
  nonProductNames: ["배송비"],

  // ---- 재고 라인(카테고리) 자동 분류 ----
  // 위에서부터 차례로 품목명에 정규식을 대 보고 처음 맞는 라인으로 분류합니다.
  // 아무것도 안 맞으면 엑셀 G열(라인) 값을 그대로 쓰고, 그것도 없으면 "기타".
  // 예: { pattern: "박스|쇼핑백|케이스", line: "부자재" }
  lineRules: [
    { pattern: "박스|쇼핑백|케이스|아웃박스|슬리브|카톤|라벨", line: "부자재" }
  ]
};

function isAppConfigured() {
  return !!(APP_CONFIG.supabaseUrl && APP_CONFIG.supabaseKey);
}
