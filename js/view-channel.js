// ==================== 채널 판매현황 (5본부 · 에스테틱샵) ====================
// 전체 매출(Store.salesAll)에서 거래처 기준으로 골라 판매현황 · 분석을 보여줍니다.

const CHANNEL_TYPE_ORDER = ["해외", "병원·의원", "에스테틱샵", "온라인몰", "국내 유통·기업", "개인·현장판매"];
const CHANNEL_TYPE_COLOR = {
  "해외": "#2f6fed", "병원·의원": "#0891b2", "에스테틱샵": "#a855f7", "온라인몰": "#d97706",
  "국내 유통·기업": "#64748b", "개인·현장판매": "#16a34a"
};

const CHANNELS = {
  division5: {
    eyebrow: "DIVISION 5",
    title: () => `🌐 ${APP_CONFIG.division5Prefix || "5본부"} 판매현황`,
    sub: APP_CONFIG.division5AllCustomers ? "매출처별 매출현황 전체 거래처 · 국내 / 해외 구분, 국내는 병원 / 에스테틱샵 / 온라인 / 국내 유통으로 세분" : "5본부 전체 거래처 · 해외 / 병원 / 에스테틱샵 / 온라인 / 국내 유통으로 구분",
    rows: () => APP_CONFIG.division5AllCustomers ? Store.salesAll : Store.salesAll.filter(r => r.division === (APP_CONFIG.division5Prefix || "5본부")),
    facet: "type",
    regionToggle: true
  },
  shops: {
    eyebrow: "AESTHETIC SHOPS",
    title: () => "💆 에스테틱샵 판매현황",
    sub: "이름으로 에스테틱·뷰티샵으로 보이는 국내 거래처 (본부 무관) · 재구매 주기와 휴면 거래처 관리",
    rows: () => Store.salesAll.filter(r => r.customer_type === "에스테틱샵"),
    facet: "division"
  }
};

const ChannelState = {};

function channelState(key, rows) {
  if (!ChannelState[key]) {
    const months = [...new Set(rows.map(r => r.sale_date.slice(0, 7)))].sort();
    const last = months[months.length - 1] || fmtDate(new Date()).slice(0, 7);
    ChannelState[key] = { from: `${last.slice(0, 4)}-01`, to: last, facet: "", scope: "all", search: "", sortKey: "revenue", sortDir: "desc" };
  }
  return ChannelState[key];
}

function renderChannelDivision5(container) { renderChannel(container, "division5"); }
function renderChannelShops(container) { renderChannel(container, "shops"); }

function monthEnd(ym) { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; }
function addMonths(ym, n) { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }

function renderChannel(container, key) {
  const cfg = CHANNELS[key];
  const baseAll = cfg.rows();
  let base = baseAll;
  if (!base.length) {
    container.innerHTML = `<div class="page-lede"><div><div class="page-lede-eyebrow">${cfg.eyebrow}</div><div class="page-lede-title">${cfg.title()}</div></div></div>
      <div class="empty-note">해당 거래처의 매출 데이터가 없습니다. 관리자가 '데이터 업로드'에서 매출마감현황을 올리면 표시됩니다.</div>`;
    return;
  }
  const st = channelState(key, base);
  if (cfg.regionToggle) {
    st.region = st.region || "all";
    base = filterByRegion(baseAll, st.region);
    if (!base.length) { st.region = "all"; base = baseAll; }
  }
  const allMonths = [...new Set(base.map(r => r.sale_date.slice(0, 7)))].sort();
  const coreCodes = new Set((Store.coreSales || Store.sales).map(r => r.item_code).filter(Boolean));

  // 기간 · 범위 필터 (facet 필터 전)
  let scoped = base.filter(r => r.sale_date >= `${st.from}-01` && r.sale_date <= monthEnd(st.to));
  if (st.scope === "core") scoped = scoped.filter(r => coreCodes.has(r.item_code));
  const facetOf = (r) => cfg.facet === "type" ? r.customer_type : (r.division || "본부 미지정");
  const facetCounts = new Map();
  for (const r of scoped) facetCounts.set(facetOf(r), (facetCounts.get(facetOf(r)) || 0) + (Number(r.total_amount) || 0));
  const facets = cfg.facet === "type"
    ? CHANNEL_TYPE_ORDER.filter(t => facetCounts.has(t)).concat([...facetCounts.keys()].filter(t => !CHANNEL_TYPE_ORDER.includes(t)))
    : [...facetCounts.keys()].sort();
  if (st.facet && !facetCounts.has(st.facet)) st.facet = "";
  const rows = st.facet ? scoped.filter(r => facetOf(r) === st.facet) : scoped;

  // 비교용 직전 동일 기간
  const span = allMonthsBetween(st.from, st.to).length;
  const prevFrom = addMonths(st.from, -span), prevTo = addMonths(st.to, -span);
  let prevRows = base.filter(r => r.sale_date >= `${prevFrom}-01` && r.sale_date <= monthEnd(prevTo));
  if (st.scope === "core") prevRows = prevRows.filter(r => coreCodes.has(r.item_code));
  if (st.facet) prevRows = prevRows.filter(r => facetOf(r) === st.facet);

  const revenue = sumAmount(rows), prevRevenue = sumAmount(prevRows);
  const customers = groupBy(rows, r => r.customer);
  const orders = new Set(rows.map(r => r.closing_no || r.row_key)).size;
  const lastMonth = st.to, prevMonth = addMonths(st.to, -1);
  const asOf = base.map(r => r.sale_date).sort().pop();
  // 마지막 달이 진행 중이면 전월 같은 날짜까지와 비교
  const partial = asOf.startsWith(lastMonth) && asOf < monthEnd(lastMonth);
  const cutDay = partial ? asOf.slice(8) : "31";
  const lmRev = sumAmount(rows.filter(r => r.sale_date.startsWith(lastMonth) && r.sale_date.slice(8) <= cutDay));
  const pmRev = sumAmount(rows.filter(r => r.sale_date.startsWith(prevMonth) && r.sale_date.slice(8) <= cutDay));

  container.innerHTML = `
    <div class="page-lede">
      <div>
        <div class="page-lede-eyebrow">${cfg.eyebrow}</div>
        <div class="page-lede-title">${cfg.title()}</div>
        <div class="page-lede-sub">${cfg.sub} · 매출은 공급가(부가세 제외)</div>
      </div>
      <div class="page-lede-meta">마감 기준일 ${asOf}<br>${st.scope === "core" ? "재고관리 품목만" : "전체 품목"}</div>
    </div>

    <div class="filter-bar">
      <span class="text-mute" style="font-size:12.5px;font-weight:600">📅 기간</span>
      <select id="chFrom">${allMonths.map(m => `<option value="${m}" ${m === st.from ? "selected" : ""}>${m.replace("-", "년 ")}월</option>`).join("")}</select>
      <span class="text-faint">~</span>
      <select id="chTo">${allMonths.map(m => `<option value="${m}" ${m === st.to ? "selected" : ""}>${m.replace("-", "년 ")}월</option>`).join("")}</select>
      <div class="pill-group">
        <button class="chip-btn" data-preset="ytd">올해</button>
        <button class="chip-btn" data-preset="q">최근 3개월</button>
        <button class="chip-btn" data-preset="m">당월</button>
      </div>
      <div class="filter-spacer"></div>
      <div class="pill-group" id="chScope">
        <button class="chip-btn ${st.scope === "all" ? "active" : ""}" data-scope="all">전체 품목</button>
        <button class="chip-btn ${st.scope === "core" ? "active" : ""}" data-scope="core">재고관리 품목만</button>
      </div>
    </div>

    ${cfg.regionToggle ? (() => {
      const inPeriod = baseAll.filter(r => r.sale_date >= `${st.from}-01` && r.sale_date <= monthEnd(st.to) && (st.scope !== "core" || coreCodes.has(r.item_code)));
      const amt = (reg) => sumAmount(reg === "all" ? inPeriod : inPeriod.filter(r => r.region === reg));
      const btn = (reg, label, color) => `<button class="chip-btn ${st.region === reg ? "active" : ""}" data-region="${reg}">${color ? `<i class="ch-dot" style="background:${color}"></i>` : ""}${label} <span class="ch-facet-amt">${fmtWon(amt(reg))}</span></button>`;
      return `<div class="region-bar" id="chRegion" style="margin-top:4px">
        <span class="text-mute" style="font-size:12.5px;font-weight:600">🌏 구분</span>
        <div class="pill-group">${btn("all", "전체")}${btn("국내", "국내", "#2f6fed")}${btn("해외", "해외", "#0d9488")}</div>
        <span class="text-faint" style="font-size:11.5px">해외 = 수출 거래처 · 국내 = 병·의원 + 국내 거래처</span>
      </div>`;
    })() : ""}

    <div class="pill-group ch-facets" id="chFacets">
      <button class="chip-btn ${!st.facet ? "active" : ""}" data-facet="">전체 <span class="ch-facet-amt">${fmtWon(sumAmount(scoped))}</span></button>
      ${facets.map(f => `<button class="chip-btn ${st.facet === f ? "active" : ""}" data-facet="${escapeHtml(f)}"><i class="ch-dot" style="background:${CHANNEL_TYPE_COLOR[f] || "#94a3b8"}"></i>${escapeHtml(f)} <span class="ch-facet-amt">${fmtWon(facetCounts.get(f))}</span></button>`).join("")}
    </div>

    <div class="kpi-band" style="margin-top:14px">
      <div class="kpi-band-item">
        <div class="kpi-label">기간 매출</div>
        <div class="kpi-value kpi-value-hero">${fmtWon(revenue)}</div>
        <div class="kpi-sub">${prevRows.length ? `직전 ${span}개월 ${fmtWon(prevRevenue)} ${deltaTag(prevRevenue > 0 ? (revenue - prevRevenue) / Math.abs(prevRevenue) * 100 : null)}` : `월평균 ${fmtWon(revenue / span)}`}</div>
      </div>
      <div class="kpi-band-item">
        <div class="kpi-label">거래처</div>
        <div class="kpi-value">${fmtNum(customers.size)}곳</div>
        <div class="kpi-sub">거래처당 평균 ${fmtWon(customers.size ? revenue / customers.size : 0)}</div>
      </div>
      <div class="kpi-band-item">
        <div class="kpi-label">주문(마감) 건수</div>
        <div class="kpi-value">${fmtNum(orders)}건</div>
        <div class="kpi-sub">건당 평균 ${fmtWon(orders ? revenue / orders : 0)}</div>
      </div>
      <div class="kpi-band-item">
        <div class="kpi-label">${Number(lastMonth.slice(5))}월 매출${partial ? ` <span class="text-faint" style="font-weight:400">(1~${Number(cutDay)}일)</span>` : ""}</div>
        <div class="kpi-value">${fmtWon(lmRev)}</div>
        <div class="kpi-sub">전월${partial ? " 같은 기간" : ""} ${fmtWon(pmRev)} ${deltaTag(pmRev > 0 ? (lmRev - pmRev) / Math.abs(pmRev) * 100 : null)}</div>
      </div>
    </div>

    <div class="two-col" style="margin-top:14px">
      <div class="card chart-card">
        <div class="chart-card-head"><div class="chart-card-title">월별 매출 추이</div><div class="chart-card-note">${cfg.facet === "type" ? "거래처 유형별 누적" : "브랜드별 누적"}</div></div>
        <div class="chart-box"><canvas id="chMonthly"></canvas></div>
      </div>
      <div class="card chart-card">
        <div class="chart-card-head"><div class="chart-card-title">${cfg.facet === "type" && !st.facet ? "거래처 유형별 비중" : "브랜드별 비중"}</div></div>
        <div class="chart-box"><canvas id="chDonut"></canvas></div>
      </div>
    </div>

    <div class="ch-insights" id="chInsights"></div>

    <div class="section-title" style="display:flex;align-items:center;justify-content:space-between">
      <span>거래처 현황 <span class="text-faint" style="font-weight:400;font-size:12px">행을 누르면 거래 내역을 볼 수 있어요</span></span>
      <span style="display:flex;gap:8px"><input type="text" id="chSearch" class="search-input" style="width:200px" placeholder="거래처 검색..." value="${escapeHtml(st.search)}"><button class="btn btn-ghost btn-sm" id="chExport">⇩ CSV</button></span>
    </div>
    <div class="card"><div class="table-wrap" id="chCustTable" style="max-height:520px;overflow:auto"></div></div>

    <div class="two-col" style="margin-top:14px">
      <div class="card">
        <div class="card-pad" style="padding-bottom:0"><div class="chart-card-title">제품 TOP 15</div></div>
        <div class="table-wrap" id="chProdTable"></div>
      </div>
      <div class="card">
        <div class="card-pad" style="padding-bottom:0"><div class="chart-card-title">담당자별 실적</div></div>
        <div class="table-wrap" id="chMgrTable"></div>
      </div>
    </div>
  `;

  // ---- 이벤트
  const rerender = () => renderChannel(container, key);
  container.querySelector("#chFrom").addEventListener("change", e => { st.from = e.target.value; if (st.from > st.to) st.to = st.from; rerender(); });
  container.querySelector("#chTo").addEventListener("change", e => { st.to = e.target.value; if (st.to < st.from) st.from = st.to; rerender(); });
  container.querySelectorAll("[data-preset]").forEach(b => b.addEventListener("click", () => {
    const last = allMonths[allMonths.length - 1];
    if (b.dataset.preset === "ytd") { st.from = `${last.slice(0, 4)}-01`; st.to = last; }
    if (b.dataset.preset === "q") { st.to = last; st.from = addMonths(last, -2); }
    if (b.dataset.preset === "m") { st.from = st.to = last; }
    if (!allMonths.includes(st.from)) st.from = allMonths[0];
    rerender();
  }));
  container.querySelectorAll("#chScope [data-scope]").forEach(b => b.addEventListener("click", () => { st.scope = b.dataset.scope; rerender(); }));
  container.querySelectorAll("#chRegion [data-region]").forEach(b => b.addEventListener("click", () => { st.region = b.dataset.region; st.facet = ""; rerender(); }));
  container.querySelectorAll("#chFacets [data-facet]").forEach(b => b.addEventListener("click", () => { st.facet = b.dataset.facet; rerender(); }));

  // ---- 차트
  const months = allMonthsBetween(st.from, st.to);
  const stackKey = cfg.facet === "type" ? (r => r.customer_type) : (r => r.brand || "기타");
  const stackTotals = groupSumBy(rows, stackKey);
  const stackKeys = [...stackTotals.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const topStack = stackKeys.slice(0, 6);
  const color = (k, i) => cfg.facet === "type" ? (CHANNEL_TYPE_COLOR[k] || PALETTE[i % PALETTE.length]) : PALETTE[i % PALETTE.length];
  destroyChart("chMonthly");
  _chartRegistry.chMonthly = new Chart(document.getElementById("chMonthly"), {
    type: "bar",
    data: {
      labels: months.map(m => `${Number(m.slice(5))}월`),
      datasets: [...topStack, ...(stackKeys.length > 6 ? ["기타"] : [])].map((k, i) => ({
        label: k,
        data: months.map(m => sumAmount(rows.filter(r => r.sale_date.startsWith(m) && (k === "기타" && !topStack.includes("기타") ? !topStack.includes(stackKey(r)) : stackKey(r) === k)))),
        backgroundColor: k === "기타" && !topStack.includes("기타") ? "#cbd5e1" : color(k, i),
        borderRadius: 3, maxBarThickness: 34
      }))
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { size: 11 } } },
        tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${fmtWon(it.parsed.y)}`, footer: (items) => "합계 " + fmtWon(items.reduce((a, it) => a + it.parsed.y, 0)) } } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, grid: { color: CHART_COLORS.grid }, ticks: { callback: (v) => fmtWon(v) } } }
    }
  });
  const donutKey = cfg.facet === "type" && !st.facet ? (r => r.customer_type) : (r => r.brand || "기타");
  const donutGroups = [...groupSumBy(rows, donutKey).entries()].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, revenue: v }));
  renderDonut("chDonut", donutGroups, { limit: 7 });
  if (cfg.facet === "type" && !st.facet && _chartRegistry.chDonut) {
    _chartRegistry.chDonut.data.datasets[0].backgroundColor = _chartRegistry.chDonut.data.labels.map((l, i) => CHANNEL_TYPE_COLOR[l] || PALETTE[i]);
    _chartRegistry.chDonut.update();
  }

  // ---- 거래처 분석
  const asOfDate = new Date(asOf);
  const allBaseByCust = groupBy(st.scope === "core" ? base.filter(r => coreCodes.has(r.item_code)) : base, r => r.customer);
  const custStats = [...customers.entries()].map(([name, list]) => {
    const hist = allBaseByCust.get(name) || list;
    const dates = [...new Set(hist.map(r => r.sale_date))].sort();
    const orderDates = [...new Set(hist.filter(r => (Number(r.total_amount) || 0) > 0).map(r => r.sale_date))].sort();
    const gaps = []; for (let i = 1; i < orderDates.length; i++) gaps.push(daysBetween(new Date(orderDates[i - 1]), new Date(orderDates[i])));
    const items = groupSumBy(list, r => r.item_name);
    const topItem = [...items.entries()].sort((a, b) => b[1] - a[1])[0];
    const monthly = months.map(m => sumAmount(list.filter(r => r.sale_date.startsWith(m))));
    const last = dates[dates.length - 1];
    return {
      name, type: list[0].customer_type, division: list[0].division || "-",
      revenue: sumAmount(list), share: revenue ? sumAmount(list) / revenue * 100 : 0,
      orders: new Set(list.map(r => r.closing_no || r.row_key)).size,
      first: dates[0], last, idle: daysBetween(new Date(last), asOfDate),
      cycle: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
      topItem: topItem ? topItem[0] : "-", monthly, rows: list
    };
  });
  renderChannelInsights(document.getElementById("chInsights"), custStats, rows, st, key);

  const renderCust = () => {
    let list = custStats;
    if (st.search) list = list.filter(c => c.name.toLowerCase().includes(st.search.toLowerCase()));
    const dir = st.sortDir === "asc" ? 1 : -1;
    list = list.slice().sort((a, b) => {
      const av = a[st.sortKey], bv = b[st.sortKey];
      if (typeof av === "string" || typeof bv === "string") return String(av || "").localeCompare(String(bv || "")) * dir;
      return ((av ?? -1) - (bv ?? -1)) * dir;
    });
    const th = (label, k, cls = "") => `<th data-k="${k}" class="${cls}" style="cursor:pointer">${label}${st.sortKey === k ? (st.sortDir === "asc" ? " ▲" : " ▼") : ""}</th>`;
    const maxM = Math.max(1, ...custStats.flatMap(c => c.monthly));
    document.getElementById("chCustTable").innerHTML = `
      <table class="data-table ch-table">
        <thead><tr>
          ${th("거래처", "name")}${cfg.facet === "type" ? th("유형", "type") : th("본부", "division")}
          ${th("매출", "revenue", "num")}${th("비중", "share", "num")}${th("주문", "orders", "num")}
          <th>월별 추이</th>${th("최근 거래", "last")}${th("경과", "idle", "num")}${th("재구매 주기", "cycle", "num")}<th>주력 품목</th>
        </tr></thead>
        <tbody>${list.map(c => `
          <tr class="clickable-row" data-c="${escapeHtml(c.name)}">
            <td style="font-weight:600;white-space:normal;min-width:180px">${escapeHtml(c.name)}</td>
            <td>${cfg.facet === "type" ? `<span class="ch-type" style="--c:${CHANNEL_TYPE_COLOR[c.type] || "#94a3b8"}">${escapeHtml(c.type)}</span>` : escapeHtml(c.division)}</td>
            <td class="num" style="font-weight:700">${fmtWon(c.revenue)}</td>
            <td class="num"><div class="ch-share"><span style="width:${Math.min(100, Math.max(0, c.share))}%"></span></div>${c.share.toFixed(1)}%</td>
            <td class="num">${fmtNum(c.orders)}</td>
            <td>${sparkBars(c.monthly, maxM)}</td>
            <td style="white-space:nowrap">${c.last}</td>
            <td class="num">${c.idle >= 90 ? `<span class="tag tag-red">${c.idle}일</span>` : c.idle >= 60 ? `<span class="tag tag-amber">${c.idle}일</span>` : `${c.idle}일`}</td>
            <td class="num">${c.cycle ? c.cycle + "일" : "-"}</td>
            <td class="text-mute" style="font-size:12px;white-space:normal;min-width:160px">${escapeHtml(c.topItem)}</td>
          </tr>`).join("") || `<tr><td colspan="10"><div class="empty-note">검색 결과가 없습니다</div></td></tr>`}
        </tbody>
      </table>`;
    document.querySelectorAll("#chCustTable th[data-k]").forEach(h => h.addEventListener("click", () => {
      const k = h.dataset.k;
      if (st.sortKey === k) st.sortDir = st.sortDir === "asc" ? "desc" : "asc"; else { st.sortKey = k; st.sortDir = ["name", "type", "division"].includes(k) ? "asc" : "desc"; }
      renderCust();
    }));
    document.querySelectorAll("#chCustTable tr[data-c]").forEach(tr => tr.addEventListener("click", () => {
      const c = custStats.find(x => x.name === tr.dataset.c);
      if (c) openSalesDetailModal(c.name, c.rows, { subtitle: `${st.from} ~ ${st.to}` });
    }));
  };
  renderCust();
  container.querySelector("#chSearch").addEventListener("input", e => { st.search = e.target.value; renderCust(); });
  container.querySelector("#chExport").addEventListener("click", () => {
    exportCsv(`${cfg.title().replace(/[^\w가-힣]/g, "")}_거래처_${st.from}_${st.to}.csv`,
      ["거래처", cfg.facet === "type" ? "유형" : "본부", "매출(공급가)", "비중(%)", "주문건수", "첫 거래", "최근 거래", "경과일", "평균 재구매 주기(일)", "주력 품목", ...months],
      custStats.sort((a, b) => b.revenue - a.revenue).map(c => [c.name, cfg.facet === "type" ? c.type : c.division, Math.round(c.revenue), c.share.toFixed(1), c.orders, c.first, c.last, c.idle, c.cycle ?? "", c.topItem, ...c.monthly.map(Math.round)]));
  });

  // ---- 제품 / 담당자
  const prod = [...groupBy(rows, r => r.item_name).entries()].map(([name, list]) => ({
    name, brand: list[0].brand, revenue: sumAmount(list), qty: sumQty(list), custs: new Set(list.map(r => r.customer)).size, rows: list
  })).sort((a, b) => b.revenue - a.revenue).slice(0, 15);
  document.getElementById("chProdTable").innerHTML = `
    <table class="data-table">
      <thead><tr><th>#</th><th>제품</th><th class="num">매출</th><th class="num">수량</th><th class="num">거래처</th></tr></thead>
      <tbody>${prod.map((p, i) => `<tr class="clickable-row" data-p="${i}">
        <td class="text-faint">${i + 1}</td>
        <td style="white-space:normal;min-width:200px">${escapeHtml(p.name)}<div class="text-faint" style="font-size:11px">${escapeHtml(p.brand || "")}</div></td>
        <td class="num" style="font-weight:600">${fmtWon(p.revenue)}</td><td class="num">${fmtNum(p.qty)}</td><td class="num">${p.custs}</td></tr>`).join("")}</tbody>
    </table>`;
  document.querySelectorAll("#chProdTable tr[data-p]").forEach(tr => tr.addEventListener("click", () => { const p = prod[Number(tr.dataset.p)]; openSalesDetailModal(p.name, p.rows, { subtitle: cfg.title().replace(/^\S+\s/, "") }); }));

  const mgr = [...groupBy(rows, r => r.manager || "(미지정)").entries()].map(([name, list]) => ({
    name, revenue: sumAmount(list), custs: new Set(list.map(r => r.customer)).size, orders: new Set(list.map(r => r.closing_no || r.row_key)).size
  })).sort((a, b) => b.revenue - a.revenue);
  const maxMgr = Math.max(1, ...mgr.map(m => m.revenue));
  document.getElementById("chMgrTable").innerHTML = `
    <table class="data-table">
      <thead><tr><th>담당자</th><th>매출</th><th class="num">거래처</th><th class="num">주문</th></tr></thead>
      <tbody>${mgr.map(m => `<tr>
        <td style="font-weight:600">${escapeHtml(m.name)}</td>
        <td style="min-width:200px"><div class="ch-bar"><span style="width:${Math.max(0, m.revenue / maxMgr * 100)}%"></span><b>${fmtWon(m.revenue)}</b></div></td>
        <td class="num">${m.custs}</td><td class="num">${fmtNum(m.orders)}</td></tr>`).join("")}</tbody>
    </table>`;
}

function renderChannelInsights(el, custStats, rows, st, key) {
  const active = custStats.filter(c => c.revenue > 0);
  const idle = active.filter(c => c.idle >= 60).sort((a, b) => b.revenue - a.revenue);
  const recentFrom = addMonths(st.to, -2);
  const fresh = custStats.filter(c => c.first >= `${recentFrom}-01`).sort((a, b) => b.revenue - a.revenue);
  const sorted = active.slice().sort((a, b) => b.revenue - a.revenue);
  const total = sorted.reduce((a, c) => a + c.revenue, 0);
  const top5 = sorted.slice(0, 5).reduce((a, c) => a + c.revenue, 0);
  const returns = rows.filter(r => (Number(r.total_amount) || 0) < 0);
  const cycles = active.map(c => c.cycle).filter(Boolean);
  const avgCycle = cycles.length ? Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length) : null;
  const card = (icon, title, value, sub, list) => `
    <div class="ch-insight">
      <div class="ch-insight-head"><span>${icon} ${title}</span><b>${value}</b></div>
      <div class="ch-insight-sub">${sub}</div>
      ${list ? `<div class="ch-insight-list">${list}</div>` : ""}
    </div>`;
  el.innerHTML = `
    ${card("😴", "휴면 위험 거래처", `${idle.length}곳`, "마지막 거래 후 60일 이상 · 매출 큰 순",
      idle.slice(0, 4).map(c => `<div><span>${escapeHtml(c.name)}</span><em>${c.idle}일 · ${fmtWon(c.revenue)}</em></div>`).join("") || '<div class="text-faint">없음</div>')}
    ${card("🌱", "신규 거래처", `${fresh.length}곳`, `${recentFrom.slice(0, 4)}년 ${Number(recentFrom.slice(5))}월 이후 첫 거래`,
      fresh.slice(0, 4).map(c => `<div><span>${escapeHtml(c.name)}</span><em>${c.first} · ${fmtWon(c.revenue)}</em></div>`).join("") || '<div class="text-faint">없음</div>')}
    ${card("🎯", "상위 5곳 집중도", total > 0 ? `${(top5 / total * 100).toFixed(0)}%` : "-", "기간 매출 중 상위 5개 거래처 비중",
      sorted.slice(0, 4).map(c => `<div><span>${escapeHtml(c.name)}</span><em>${(c.revenue / total * 100).toFixed(1)}%</em></div>`).join(""))}
    ${card("🔁", "평균 재구매 주기", avgCycle ? `${avgCycle}일` : "-", `반품·정정 ${returns.length}건 ${returns.length ? `(${fmtWon(sumAmount(returns))})` : ""}`, "")}
  `;
}

function allMonthsBetween(from, to) { const out = []; let m = from; while (m <= to && out.length < 120) { out.push(m); m = addMonths(m, 1); } return out; }
function groupBy(rows, fn) { const m = new Map(); for (const r of rows) { const k = fn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; }
function groupSumBy(rows, fn) { const m = new Map(); for (const r of rows) { const k = fn(r); m.set(k, (m.get(k) || 0) + (Number(r.total_amount) || 0)); } return m; }
function sparkBars(values, max) {
  const w = 6, gap = 2, h = 22;
  return `<svg class="ch-spark" width="${values.length * (w + gap)}" height="${h}" viewBox="0 0 ${values.length * (w + gap)} ${h}">${values.map((v, i) => {
    const bh = v > 0 ? Math.max(2, v / max * h) : (v < 0 ? 2 : 1);
    return `<rect x="${i * (w + gap)}" y="${h - bh}" width="${w}" height="${bh}" rx="1.5" fill="${v > 0 ? "var(--brand)" : v < 0 ? "var(--red)" : "#e5e7eb"}"><title>${fmtWon(v)}</title></rect>`;
  }).join("")}</svg>`;
}
