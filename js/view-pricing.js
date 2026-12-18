// ==================== 가격 · 원가 · 마진 (대외비, 관리자 전용) ====================
// 데이터는 Supabase 'product_prices' 테이블(관리자만 조회 가능)에 있고, 코드·저장소에는 가격이 들어가지 않습니다.

const PRICING = { rows: null, loadedAt: null, cat: "", search: "", mode: "core", sortKey: null, sortDir: "desc" };

const PRICING_CORE = ["hospital_supply", "center_price", "shop_price", "online_retail", "cost_vat"];
const PRICING_CORE_MARGIN = ["margin_hospital", "margin_center", "margin_shop", "margin_online"];

async function loadPricing(force = false) {
  if (PRICING.rows && !force) return PRICING.rows;
  const { data, error } = await sb.from("product_prices").select("*").order("sort_order", { ascending: true });
  if (error) throw error;
  PRICING.rows = data || [];
  PRICING.loadedAt = new Date();
  return PRICING.rows;
}

function fmtPriceWon(v) { return v === null || v === undefined ? '<span class="text-faint">-</span>' : Math.round(v).toLocaleString("ko-KR"); }
function marginCell(v) {
  if (v === null || v === undefined) return '<td class="num"><span class="text-faint">-</span></td>';
  const pct = v * 100;
  const cls = pct < 0 ? "mg-neg" : pct < 30 ? "mg-low" : pct < 50 ? "mg-mid" : pct < 70 ? "mg-ok" : "mg-high";
  return `<td class="num"><span class="mg ${cls}">${pct.toFixed(1)}%</span></td>`;
}

function renderPricing(container) {
  if (!Store.profile?.is_admin) {
    container.innerHTML = '<div class="empty-note">관리자만 접근할 수 있는 페이지입니다.</div>';
    return;
  }
  container.innerHTML = `
    <div class="page-lede">
      <div>
        <div class="page-lede-eyebrow">A-BIO MATERIALS · CONFIDENTIAL</div>
        <div class="page-lede-title">💰 가격 · 원가 · 마진</div>
        <div class="page-lede-sub">국내 판매가 · 원가 · 본사 마진율 (해외·법인가 제외) · <b style="color:var(--red)">대외비 · 관리자만 볼 수 있습니다</b></div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="text-faint" style="font-size:12px" id="pricingMeta"></span>
        <button class="btn btn-ghost btn-sm" id="pricingUploadBtn">⇪ 가격표 엑셀 업로드</button>
        <input type="file" id="pricingFile" accept=".xlsx,.xls" class="hidden">
      </div>
    </div>
    <div id="pricingBody"><div class="loading-block">불러오는 중...</div></div>
  `;
  document.getElementById("pricingUploadBtn").addEventListener("click", () => document.getElementById("pricingFile").click());
  document.getElementById("pricingFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (f) await handlePricingUpload(f);
  });
  (async () => {
    try {
      await loadPricing();
      renderPricingBody();
    } catch (e) {
      document.getElementById("pricingBody").innerHTML = `<div class="empty-note">불러오기 실패: ${escapeHtml(e.message)}<br><span class="text-faint">supabase/migrations/002_product_prices.sql을 실행했는지 확인해주세요.</span></div>`;
    }
  })();
}

async function handlePricingUpload(file) {
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const { sheetName, rows } = parsePricingWorkbook(wb);
    if (!rows.length) { toast("가격표에서 제품을 찾지 못했습니다.", "error"); return; }
    const cats = [...new Set(rows.map(r => r.category))];
    if (!confirm(`'${sheetName}' 시트에서 ${cats.length}개 구분 · ${rows.length}개 제품을 읽었습니다.\n기존 가격표를 이 내용으로 교체할까요?\n(해외·법인가는 저장하지 않습니다)`)) return;
    const stamp = new Date().toISOString();
    const recs = rows.map(r => ({ ...r, source_file: file.name, uploaded_at: stamp, uploaded_by: Store.session.user.id }));
    const { error: delErr } = await sb.from("product_prices").delete().neq("id", 0);
    if (delErr) throw delErr;
    const { error } = await sb.from("product_prices").insert(recs);
    if (error) throw error;
    toast(`가격표 반영 완료 · ${rows.length}개 제품`, "success");
    await loadPricing(true);
    renderPricingBody();
  } catch (e) {
    toast("가격표 업로드 실패: " + e.message, "error");
  }
}

function renderPricingBody() {
  const body = document.getElementById("pricingBody");
  if (!body) return;
  const rows = PRICING.rows || [];
  const meta = document.getElementById("pricingMeta");
  if (meta && rows[0]?.uploaded_at) meta.textContent = `기준: ${rows[0].source_file || ""} · ${fmtDate(rows[0].uploaded_at)} 업로드`;
  if (!rows.length) {
    body.innerHTML = `<div class="card card-pad" style="text-align:center;padding:40px">
      <div style="font-size:30px">💰</div>
      <div class="chart-card-title" style="margin-top:6px">아직 가격표가 없습니다</div>
      <div class="text-mute" style="font-size:12.5px;margin-top:6px">오른쪽 위 <b>가격표 엑셀 업로드</b>로 '대외비_메디컬본부가격구조' 파일을 올리면 '(대외비)가격' 시트의 국내가·원가·마진율이 반영됩니다.</div>
    </div>`;
    return;
  }
  const cats = [...new Set(rows.map(r => r.category))];
  const withCost = rows.filter(r => r.cost_vat !== null);
  const avg = (k) => { const v = rows.map(r => r[k]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const lowMargin = rows.filter(r => PRICING_CORE_MARGIN.some(k => r[k] !== null && r[k] < 0.5));
  const noCost = rows.filter(r => r.cost_vat === null);

  body.innerHTML = `
    <div class="kpi-band">
      <div class="kpi-band-item"><div class="kpi-label">등록 제품</div><div class="kpi-value kpi-value-hero">${rows.length}종</div><div class="kpi-sub">${cats.length}개 구분 · 원가 등록 ${withCost.length}종</div></div>
      <div class="kpi-band-item"><div class="kpi-label">평균 병원 공급 마진율</div><div class="kpi-value">${avg("margin_hospital") !== null ? (avg("margin_hospital") * 100).toFixed(1) + "%" : "-"}</div><div class="kpi-sub">병원 공급가 기준</div></div>
      <div class="kpi-band-item"><div class="kpi-label">평균 센터 공급 마진율</div><div class="kpi-value">${avg("margin_center") !== null ? (avg("margin_center") * 100).toFixed(1) + "%" : "-"}</div><div class="kpi-sub">센터점가 기준</div></div>
      <div class="kpi-band-item"><div class="kpi-label">확인 필요</div><div class="kpi-value" style="${lowMargin.length ? "color:var(--amber)" : ""}">${lowMargin.length}종</div><div class="kpi-sub">본사 마진율 50% 미만${noCost.length ? ` · 원가 미등록 ${noCost.length}종` : ""}</div></div>
    </div>

    <div class="filter-bar" style="margin-top:14px">
      <div class="pill-group" id="pricingCats">
        <button class="chip-btn" data-cat="">전체 <span class="text-faint">${rows.length}</span></button>
        ${cats.map(c => `<button class="chip-btn" data-cat="${escapeHtml(c)}">${escapeHtml(c)} <span class="text-faint">${rows.filter(r => r.category === c).length}</span></button>`).join("")}
      </div>
      <div class="filter-spacer"></div>
      <input type="text" id="pricingSearch" class="search-input" placeholder="제품명 검색..." value="${escapeHtml(PRICING.search)}">
      <div class="pill-group" id="pricingMode">
        <button class="chip-btn" data-mode="core">핵심 가격</button>
        <button class="chip-btn" data-mode="all">전체 가격</button>
      </div>
      <button class="btn btn-ghost btn-sm" id="pricingExport">⇩ CSV</button>
    </div>
    <div class="card"><div class="table-wrap pricing-wrap" id="pricingTableWrap"></div></div>
    <div class="text-faint" style="font-size:11.5px;margin-top:8px;line-height:1.6">
      마진율은 엑셀 계산값 그대로입니다 · 본사 마진율 = (판매가 − 원가) ÷ 판매가 · 센터점 마진율 = 센터점이 가져가는 몫 ·
      <span class="mg mg-high">70%↑</span> <span class="mg mg-ok">50~70%</span> <span class="mg mg-mid">30~50%</span> <span class="mg mg-low">30%↓</span>
    </div>
  `;
  const sync = () => {
    body.querySelectorAll("#pricingCats .chip-btn").forEach(b => b.classList.toggle("active", b.dataset.cat === PRICING.cat));
    body.querySelectorAll("#pricingMode .chip-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === PRICING.mode));
  };
  body.querySelectorAll("#pricingCats .chip-btn").forEach(b => b.addEventListener("click", () => { PRICING.cat = b.dataset.cat; sync(); renderPricingTable(); }));
  body.querySelectorAll("#pricingMode .chip-btn").forEach(b => b.addEventListener("click", () => { PRICING.mode = b.dataset.mode; sync(); renderPricingTable(); }));
  document.getElementById("pricingSearch").addEventListener("input", (e) => { PRICING.search = e.target.value.trim().toLowerCase(); renderPricingTable(); });
  document.getElementById("pricingExport").addEventListener("click", () => {
    const cols = [...PRICE_COLUMNS, ...MARGIN_COLUMNS];
    exportCsv("가격구조_국내_대외비.csv", ["구분", "제품", "용량/구성", ...cols.map(c => c.label + (c.key.startsWith("margin_") ? " 마진율" : ""))],
      pricingFiltered().map(r => [r.category, r.product_name, r.spec || "", ...cols.map(c => r[c.key] === null ? "" : (c.key.startsWith("margin_") ? (r[c.key] * 100).toFixed(1) + "%" : r[c.key]))]));
  });
  sync();
  renderPricingTable();
}

function pricingFiltered() {
  let rows = PRICING.rows || [];
  if (PRICING.cat) rows = rows.filter(r => r.category === PRICING.cat);
  if (PRICING.search) rows = rows.filter(r => (r.product_name + " " + (r.spec || "")).toLowerCase().includes(PRICING.search));
  return rows;
}

function renderPricingTable() {
  const wrap = document.getElementById("pricingTableWrap");
  if (!wrap) return;
  const rows = pricingFiltered();
  if (!rows.length) { wrap.innerHTML = '<div class="empty-note">조건에 맞는 제품이 없습니다</div>'; return; }
  const core = PRICING.mode === "core";
  const priceCols = PRICE_COLUMNS.filter(c => core ? PRICING_CORE.includes(c.key) : true);
  const marginCols = MARGIN_COLUMNS.filter(c => core ? PRICING_CORE_MARGIN.includes(c.key) : true);

  // 그룹 헤더 (병원 / 에스테틱 / 원가 / 마진율)
  const groups = [];
  for (const c of priceCols) {
    const last = groups[groups.length - 1];
    if (last && last.name === c.group) last.span++; else groups.push({ name: c.group, span: 1 });
  }
  const totalCols = 2 + priceCols.length + marginCols.length;
  const byCat = new Map();
  for (const r of rows) { if (!byCat.has(r.category)) byCat.set(r.category, []); byCat.get(r.category).push(r); }

  wrap.innerHTML = `
    <table class="data-table pricing-table">
      <thead>
        <tr class="pricing-group-row">
          <th rowspan="2" class="pricing-sticky">제품</th><th rowspan="2">용량 / 구성</th>
          ${groups.map(g => `<th colspan="${g.span}" class="pg-${g.name === "병원" ? "h" : g.name === "원가" ? "c" : "a"}">${g.name}</th>`).join("")}
          <th colspan="${marginCols.length}" class="pg-m">본사 마진율${core ? "" : " / 센터점 마진율"}</th>
        </tr>
        <tr>
          ${priceCols.map(c => `<th class="num">${escapeHtml(c.label)}</th>`).join("")}
          ${marginCols.map(c => `<th class="num">${escapeHtml(c.label)}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${[...byCat.entries()].map(([cat, list]) => `
          <tr class="pricing-cat-row"><td colspan="${totalCols}"><span class="pricing-cat">${escapeHtml(cat)}</span> <span class="text-faint">${list.length}종</span></td></tr>
          ${list.map(r => `<tr>
            <td class="pricing-sticky" style="white-space:normal;min-width:220px;font-weight:600">${escapeHtml(r.product_name)}</td>
            <td class="text-mute" style="white-space:nowrap;font-size:12px">${escapeHtml(r.spec || "-")}</td>
            ${priceCols.map(c => `<td class="num${c.group === "원가" ? " pricing-cost" : ""}">${fmtPriceWon(r[c.key])}</td>`).join("")}
            ${marginCols.map(c => marginCell(r[c.key])).join("")}
          </tr>`).join("")}
        `).join("")}
      </tbody>
    </table>`;
}
