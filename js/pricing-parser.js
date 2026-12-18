// ==================== 가격 구조 엑셀 파서 ====================
// '(대외비)가격' 시트에서 국내가격 · 원가 · 국내 마진율만 읽습니다. (해외·법인가는 읽지 않음)

const PRICE_COLUMNS = [
  // key, 화면 이름, 엑셀 헤더(공백 제거 후 앞부분 일치), 그룹
  { key: "hospital_retail", label: "병원 소비자가", hdr: "병원소비자가", group: "병원" },
  { key: "hospital_supply", label: "병원 공급가", hdr: "병원공급가", group: "병원" },
  { key: "medical_mall", label: "Medical mall professional", hdr: "medicalmallprofessional", group: "병원" },
  { key: "expert", label: "Expert", hdr: "expert", group: "병원" },
  { key: "online_retail", label: "온라인 소비자가", hdr: "온라인소비자가", group: "에스테틱" },
  { key: "offline_retail", label: "오프라인 소비자가", hdr: "오프라인소비자가", group: "에스테틱" },
  { key: "center_price", label: "센터점가", hdr: "센터점가", group: "에스테틱" },
  { key: "specialty_price", label: "전문점가(정회원)", hdr: "전문점가", group: "에스테틱" },
  { key: "shop_price", label: "샵가(일반점·실버)", hdr: "샵가", group: "에스테틱" },
  { key: "price_800", label: "800 (센터가×150%)", hdr: "800", group: "에스테틱" },
  { key: "price_400a", label: "400A (센터가×120%)", hdr: "400a", group: "에스테틱" },
  { key: "gold_price", label: "골드가", hdr: "골드가", group: "에스테틱" },
  { key: "employee_price", label: "임직원가", hdr: "임직원가", group: "에스테틱" },
  { key: "cost_vat", label: "원가 (VAT 포함)", hdr: "원가(vat포함)", group: "원가" },
  { key: "cost_novat", label: "원가 (VAT 미포함)", hdr: "원가(vat미포함", group: "원가" }
];
const MARGIN_COLUMNS = [
  { key: "margin_hospital", label: "병원 공급", hdr: "본사의병원공급마진율", base: "hospital_supply" },
  { key: "margin_center", label: "센터 공급", hdr: "본사의센터공급마진율", base: "center_price" },
  { key: "margin_shop", label: "샵가", hdr: "본사의샵가마진율", base: "shop_price" },
  { key: "margin_gold", label: "골드가", hdr: "본사의골드가마진율", base: "gold_price" },
  { key: "margin_online", label: "온라인", hdr: "본사의온라인마진율", base: "online_retail" },
  { key: "margin_center_retail", label: "센터점→소비자", hdr: "센터점오프라인소비자판매마진율", base: "offline_retail" },
  { key: "margin_center_specialty", label: "센터점→전문점", hdr: "센터점전문점공급마진율", base: "specialty_price" }
];

function _normHdr(v) { return String(v ?? "").replace(/\s+/g, "").toLowerCase(); }
function _cellVal(ws, r, c) {
  const cell = ws[XLSX.utils.encode_cell({ r, c })];
  if (!cell || cell.t === "e") return null;
  return cell.v;
}
function _num(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/[,\s]/g, ""));
  return isNaN(n) ? null : n;
}

function parsePricingWorkbook(wb) {
  const sheetName = wb.SheetNames.find(n => /대외비/.test(n) && /가격/.test(n) && !/클리닉|수출/.test(n))
    || wb.SheetNames.find(n => /가격/.test(n));
  if (!sheetName) throw new Error("'(대외비)가격' 시트를 찾지 못했습니다.");
  const ws = wb.Sheets[sheetName];
  const range = XLSX.utils.decode_range(ws["!ref"]);

  // 헤더 행: '제품'과 '원가(VAT포함)'가 같이 있는 행
  let hRow = -1, col = {};
  for (let r = range.s.r; r <= Math.min(range.e.r, 20); r++) {
    const hdrs = {};
    for (let c = range.s.c; c <= range.e.c; c++) hdrs[c] = _normHdr(_cellVal(ws, r, c));
    const vals = Object.values(hdrs);
    if (vals.includes("제품") && vals.some(h => h.startsWith("원가(vat포함)"))) {
      hRow = r;
      const find = (prefix) => { for (const [c, h] of Object.entries(hdrs)) if (h && h.startsWith(prefix)) return Number(c); return null; };
      col.no = find("no."); col.cat = find("구분"); col.code = find("품번"); col.name = find("제품"); col.spec = find("용량");
      for (const p of [...PRICE_COLUMNS, ...MARGIN_COLUMNS]) col[p.key] = find(p.hdr);
      break;
    }
  }
  if (hRow < 0) throw new Error("가격표 헤더(제품 / 원가)를 찾지 못했습니다.");

  const rows = [];
  let category = null, order = 0;
  for (let r = hRow + 1; r <= range.e.r; r++) {
    const name = String(_cellVal(ws, r, col.name) ?? "").replace(/\s+/g, " ").trim();
    if (!name || name === "품명") break;
    const cat = col.cat !== null ? String(_cellVal(ws, r, col.cat) ?? "").replace(/\s+/g, " ").trim() : "";
    if (cat) category = cat;
    const rec = {
      category: category || "기타",
      product_name: name,
      spec: String(_cellVal(ws, r, col.spec) ?? "").trim() || null,
      item_code: col.code !== null ? (String(_cellVal(ws, r, col.code) ?? "").trim() || null) : null,
      sort_order: ++order
    };
    for (const p of PRICE_COLUMNS) {
      let v = col[p.key] !== null ? _num(_cellVal(ws, r, col[p.key])) : null;
      if (v !== null && v <= 0) v = null;                       // 0 = 미정
      if (v !== null) v = p.group === "원가" ? Math.round(v * 10) / 10 : Math.round(v);
      rec[p.key] = v;
    }
    const hasCost = rec.cost_vat !== null || rec.cost_novat !== null;
    for (const m of MARGIN_COLUMNS) {
      let v = col[m.key] !== null ? _num(_cellVal(ws, r, col[m.key])) : null;
      const baseMissing = m.base && rec[m.base] === null;
      if (!hasCost && !m.key.startsWith("margin_center_")) v = null;   // 원가 없으면 본사 마진율은 의미 없음
      if (baseMissing) v = null;
      rec[m.key] = v === null ? null : Math.round(v * 10000) / 10000;
    }
    rows.push(rec);
  }
  return { sheetName, rows };
}
