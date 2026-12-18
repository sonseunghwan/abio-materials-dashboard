function renderOverview(container) {
  const sales = Store.sales;
  if (!sales.length) {
    container.innerHTML = `${featuredProductsStripHtml()}<div class="empty-note">매출 데이터가 없습니다. 관리자에게 데이터 업로드를 요청해주세요.</div>`;
    wireFeaturedStrip(container);
    return;
  }
  const today = fmtDate(new Date());
  const range = AppState.overviewRange || defaultYearRange();
  AppState.overviewRange = range;

  const recent = computeRecentMonthDetail(sales);

  container.innerHTML = `
    <div class="page-lede">
      <div>
        <div class="page-lede-eyebrow">A-BIO MATERIALS SALES</div>
        <div class="page-lede-title">📊 매출 종합 현황</div>
        <div class="page-lede-sub">기간별 매출 추이 · 브랜드/거래처 구성 · 제품 랭킹${Store.coreFilterLabel ? ` · <b>${escapeHtml(Store.coreFilterLabel)}</b> (공급가)` : ""}</div>
      </div>
      <div class="page-lede-meta">기준일 ${latestDataDate().toISOString().slice(0, 10)}<br>업로드 시 자동 갱신됩니다</div>
    </div>

    ${featuredProductsStripHtml()}

    <div class="card card-pad exec-insight-card">
      <div class="chart-card-title" style="margin-bottom:2px">🧭 경영 인사이트 요약 <span class="text-faint" style="font-weight:400;font-size:11px">선택 기간 기준 자동 분석</span></div>
      <div id="ovExecInsights" class="insight-list"></div>
    </div>

    <div class="filter-bar" id="ovFilterBar">
      <span class="text-mute" style="font-size:12.5px;font-weight:600">📅 조회 기간</span>
      ${buildYearMonthPicker("ovStart", range.start)}
      <span class="text-faint">~</span>
      ${buildYearMonthPicker("ovEnd", range.end)}
      <div class="pill-group">
        <button class="chip-btn" data-preset="thisYear">올해</button>
        <button class="chip-btn" data-preset="lastYear">작년</button>
        <button class="chip-btn" data-preset="last12m">최근 12개월</button>
        <button class="chip-btn" data-preset="all">전체 기간</button>
      </div>
    </div>

    <div class="kpi-band" id="ovKpiGrid"></div>

    <div class="section-title">당월 · 전월 · 누계 스냅샷 <span class="text-faint" style="font-weight:400;font-size:12px">전년 동기 대비</span></div>
    <div class="snapshot-grid" id="ovSnapshotGrid"></div>

    ${DEVICE_UNIT_NAMES.size ? `<div class="section-title">소모품 · 제품 종합 매출현황 <span class="text-faint" style="font-weight:400;font-size:12px">분기별 · 작년/올해 비교 · 제품은 ${APP_CONFIG.productLabel} 판매대수 포함</span></div>
    <div class="card"><div class="table-wrap" id="ovProductConsumableWrap"></div></div>` : ""}

    <div class="section-title">월별 매출 추이 <span class="text-faint" style="font-weight:400;font-size:12px">막대=선택연도 · 점선=전년 동기 (범례 클릭으로 표시/숨김)</span></div>
    <div class="card chart-card">
      <div class="chart-box"><canvas id="ovMonthlyChart"></canvas></div>
    </div>

    <div class="two-col" style="margin-top:14px">
      <div class="card chart-card">
        <div class="chart-card-head">
          <div class="chart-card-title">브랜드/라인별 매출 비중</div>
        </div>
        <div class="chart-box"><canvas id="ovBrandDonut"></canvas></div>
      </div>
      <div class="card card-pad">
        <div class="chart-card-title" style="margin-bottom:12px">고객 집중도 &amp; 신규/재구매</div>
        <div id="ovCustomerConc"></div>
      </div>
    </div>

    <div class="section-title">최근월 &amp; 누계 실적</div>
    <div class="two-col two-col-narrow-first">
      <div class="card card-pad">
        <div class="chart-card-title">최근월 <span class="text-faint" style="font-weight:400">${recent.monthLabel}</span></div>
        <div id="ovRecentMonth" style="margin-top:10px"></div>
      </div>
      <div class="card">
        <div class="card-pad" style="padding-bottom:0">
          <div class="chart-card-title">기간 내 제품 랭킹 &amp; 급성장 / 급감 품목</div>
        </div>
        <div class="table-wrap" id="ovRankTableWrap"></div>
      </div>
    </div>
  `;

  wireRangeControls(container, range, (r) => { AppState.overviewRange = r; renderOverview(container); });
  renderRecentMonthCard(document.getElementById("ovRecentMonth"), recent, sales);
  renderSnapshotGrid(document.getElementById("ovSnapshotGrid"), sales);
  wireFeaturedStrip(container);
  renderExecInsights(document.getElementById("ovExecInsights"), computeExecInsights(sales, Store.inventory, range));
  if (DEVICE_UNIT_NAMES.size) renderProductConsumableTable(document.getElementById("ovProductConsumableWrap"), sales, parseInt(range.end.slice(0, 4), 10));

  const kpi = computeOverviewKPIs(sales, range);
  renderKpiGrid(document.getElementById("ovKpiGrid"), kpi, range, sales);

  const spanYear = parseInt(range.end.slice(0, 4), 10);
  renderMonthlyBarLine("ovMonthlyChart", computeMonthlySeries(sales, spanYear), spanYear);

  const brand = computeBrandBreakdown(sales, range);
  renderDonut("ovBrandDonut", brand, { limit: 6 });

  const cust = computeCustomerAnalysis(sales, range);
  renderCustomerConcentration(document.getElementById("ovCustomerConc"), cust);

  const prevRange = shiftRangeOneYearBack(range.start, range.end);
  const ranking = computeProductRanking(sales, range, prevRange);
  renderRankingTable(document.getElementById("ovRankTableWrap"), ranking, sales, range);
}

function latestDataDate() {
  if (!Store.sales.length) return new Date();
  let max = Store.sales[0].sale_date;
  for (const r of Store.sales) if (r.sale_date > max) max = r.sale_date;
  return new Date(max);
}

function defaultYearRange() {
  const latest = latestDataDate();
  const y = latest.getFullYear();
  return { start: `${y}-01-01`, end: fmtDate(latest) };
}

function getAvailableYears() {
  const set = new Set(Store.sales.map(r => r.sale_date.slice(0, 4)));
  set.add(String(latestDataDate().getFullYear()));
  return [...set].map(Number).sort((a, b) => a - b);
}

function lastDayOfMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

function buildYearMonthPicker(idPrefix, dateStr) {
  const [y, m] = dateStr.split("-");
  const years = getAvailableYears();
  const yearOpts = years.map(yr => `<option value="${yr}" ${String(yr) === y ? "selected" : ""}>${yr}년</option>`).join("");
  const monthOpts = Array.from({ length: 12 }, (_, i) => i + 1)
    .map(mo => { const mm = String(mo).padStart(2, "0"); return `<option value="${mm}" ${mm === m ? "selected" : ""}>${mo}월</option>`; })
    .join("");
  return `<select id="${idPrefix}Year">${yearOpts}</select><select id="${idPrefix}Month">${monthOpts}</select>`;
}

function wireRangeControls(container, range, onChange, prefix) {
  prefix = prefix || "ov";
  const bar = container.querySelector(".filter-bar");
  bar.querySelectorAll(".chip-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const now = latestDataDate();
      const y = now.getFullYear();
      let r;
      if (btn.dataset.preset === "thisYear") r = { start: `${y}-01-01`, end: fmtDate(now) };
      else if (btn.dataset.preset === "lastYear") r = { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
      else if (btn.dataset.preset === "last12m") { const d = new Date(now); d.setMonth(d.getMonth() - 11); d.setDate(1); r = { start: fmtDate(d), end: fmtDate(now) }; }
      else r = { start: "2000-01-01", end: fmtDate(now) };
      onChange(r);
    });
  });
  const applyManual = () => {
    const sy = container.querySelector(`#${prefix}StartYear`)?.value;
    const sm = container.querySelector(`#${prefix}StartMonth`)?.value;
    const ey = container.querySelector(`#${prefix}EndYear`)?.value;
    const em = container.querySelector(`#${prefix}EndMonth`)?.value;
    if (!sy || !sm || !ey || !em) return;
    const start = `${sy}-${sm}-01`;
    const end = `${ey}-${em}-${String(lastDayOfMonth(Number(ey), Number(em))).padStart(2, "0")}`;
    onChange({ start, end });
  };
  [`#${prefix}StartYear`, `#${prefix}StartMonth`, `#${prefix}EndYear`, `#${prefix}EndMonth`].forEach(sel => {
    container.querySelector(sel)?.addEventListener("change", applyManual);
  });
}

function deltaTag(pct) {
  if (pct === null || pct === undefined) return '<span class="tag tag-gray">비교불가</span>';
  if (pct > 0.05) return `<span class="tag tag-green">▲ ${fmtPct(pct)}</span>`;
  if (pct < -0.05) return `<span class="tag tag-red">▼ ${fmtPct(pct)}</span>`;
  return `<span class="tag tag-gray">- ${fmtPct(pct)}</span>`;
}

function renderKpiGrid(el, kpi, range, sales) {
  el.innerHTML = `
    <div class="kpi-band-item">
      <div class="kpi-label">누계 매출 (전년 동기 대비)</div>
      <div class="kpi-value kpi-value-hero">${fmtWon(kpi.curRevenue)}</div>
      <div class="kpi-sub">${deltaTag(kpi.yoy)} · 전년 ${fmtWon(kpi.prevRevenue)}</div>
    </div>
    <div class="kpi-band-item">
      <div class="kpi-label">월 평균 매출</div>
      <div class="kpi-value">${fmtWon(kpi.monthlyAvg)}</div>
      <div class="kpi-sub">거래 ${fmtNum(kpi.dealCount)}건 · 건당 평균 ${fmtWon(kpi.avgDeal)}</div>
    </div>
    <div class="kpi-band-item">
      <div class="kpi-label">총 판매 수량 (전년 동기 대비)</div>
      <div class="kpi-value">${fmtNum(kpi.totalQty)}개</div>
      <div class="kpi-sub">${deltaTag(kpi.qtyYoy)}</div>
    </div>
    <div class="kpi-band-item ${kpi.topProduct ? "clickable-row" : ""}" id="ovTopProductCard" title="${kpi.topProduct ? "클릭하면 상세 거래내역을 볼 수 있어요" : ""}">
      <div class="kpi-label">1위 제품 ${kpi.topProduct ? '<span class="text-faint" style="font-weight:400">🔍 상세</span>' : ""}</div>
      <div class="kpi-value" style="font-size:16px">${kpi.topProduct ? escapeHtml(kpi.topProduct.key) : "-"}</div>
      <div class="kpi-sub">${kpi.topProduct ? fmtWon(kpi.topProduct.revenue) + " · 취급 " + kpi.productCount + "종" : ""}</div>
    </div>
  `;
  if (kpi.topProduct) {
    document.getElementById("ovTopProductCard").addEventListener("click", () => {
      const rows = filterByRange(sales, range.start, range.end).filter(r => r.item_name === kpi.topProduct.key);
      openSalesDetailModal(kpi.topProduct.key, rows, { subtitle: `${range.start} ~ ${range.end}` });
    });
  }
}

function renderCustomerConcentration(el, cust) {
  const newShare = cust.totalRevenue > 0 ? (cust.newRevenue / cust.totalRevenue) * 100 : 0;
  el.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px">
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px">
          <span class="text-mute">상위 5개 거래처 매출 비중</span><span style="font-weight:700">${fmtPct(cust.top5Share, { digits: 0 })}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(cust.top5Share, 100)}%;${cust.top5Share > 60 ? "background:var(--red)" : ""}"></div></div>
        ${cust.top5Share > 60 ? '<div class="text-faint" style="font-size:11.5px;margin-top:4px">⚠ 소수 거래처 매출 의존도가 높습니다</div>' : ""}
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px">
          <span class="text-mute">신규 거래처 매출 비중 (기간 내 첫 거래)</span><span style="font-weight:700">${fmtPct(newShare, { digits: 0 })}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(newShare, 100)}%"></div></div>
      </div>
      <div style="display:flex;gap:18px;font-size:12.5px;padding-top:4px;border-top:1px solid var(--border)">
        <div><div class="text-faint">거래처 수</div><div style="font-weight:700;font-size:15px">${fmtNum(cust.customerCount)}</div></div>
        <div><div class="text-faint">상위 10개 비중</div><div style="font-weight:700;font-size:15px">${fmtPct(cust.top10Share, { digits: 0 })}</div></div>
      </div>
    </div>
  `;
}

function renderRecentMonthCard(el, recent, sales) {
  if (!recent.dealCount) { el.innerHTML = '<div class="empty-note">해당 월 데이터가 없습니다</div>'; return; }
  el.innerHTML = `
    <div class="kpi-value" style="font-size:22px">${fmtWon(recent.curRevenue)}</div>
    <div class="kpi-sub" style="margin-bottom:14px">${deltaTag(recent.momGrowth)} 전월 대비 · ${deltaTag(recent.yoyGrowth)} 전년동월 대비</div>
    <div style="font-size:12px;color:var(--text-mute);font-weight:600;margin-bottom:6px">품목별 매출 (상위 5) <span class="text-faint" style="font-weight:400">클릭 시 상세</span></div>
    ${recent.products.map(p => `
      <div class="clickable-row recent-product-row" data-item="${escapeHtml(p.key)}" style="display:flex;justify-content:space-between;align-items:center;padding:6px 4px;border-bottom:1px solid #f0f1f4;font-size:12.5px;border-radius:6px">
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px">${escapeHtml(p.key)}</span>
        <span style="display:flex;gap:8px;align-items:center">
          <span class="text-faint">${fmtPct(p.share, { digits: 0 })}</span>
          <span style="font-weight:700">${fmtWon(p.revenue)}</span>
        </span>
      </div>
    `).join("")}
    <div class="text-faint" style="font-size:11.5px;margin-top:10px">거래 ${fmtNum(recent.dealCount)}건</div>
  `;
  el.querySelectorAll(".recent-product-row").forEach(row => {
    row.addEventListener("click", () => {
      const item = row.dataset.item;
      const rows = sales.filter(r => monthKey(r.sale_date) === recent.mKey && r.item_name === item);
      openSalesDetailModal(item, rows, { subtitle: recent.monthLabel });
    });
  });
}

const INSIGHT_TONE_ICON = { good: "▲", bad: "▼", warn: "⚠", neutral: "•" };
function renderExecInsights(el, insights) {
  if (!insights.length) { el.innerHTML = '<div class="empty-note">표시할 인사이트가 없습니다.</div>'; return; }
  el.innerHTML = insights.map(ins => `
    <div class="insight-item insight-${ins.tone}">
      <span class="insight-icon">${INSIGHT_TONE_ICON[ins.tone] || "•"}</span>
      <span>${escapeHtml(ins.text)}</span>
    </div>
  `).join("");
}

function renderProductConsumableTable(el, sales, year) {
  const quarters = computeProductConsumableQuarterly(sales, year);
  const sum = (key) => quarters.reduce((a, q) => a + q[key], 0);
  el.innerHTML = `
    <table class="data-table quarterly-table">
      <thead>
        <tr>
          <th rowspan="2">분기</th>
          <th style="text-align:center;border-left:1px solid var(--border)">소모품</th>
          <th colspan="2" style="text-align:center;border-left:1px solid var(--border)">제품(${APP_CONFIG.productLabel}) · 대수</th>
          <th colspan="2" style="text-align:center;border-left:1px solid var(--border)">합계</th>
          <th rowspan="2" class="num" style="border-left:1px solid var(--border)">증감</th>
        </tr>
        <tr>
          <th class="num" style="border-left:1px solid var(--border)">올해 (전년)</th>
          <th class="num" style="border-left:1px solid var(--border)">올해 (전년)</th><th class="num">대수(전년)</th>
          <th class="num" style="border-left:1px solid var(--border)">올해</th><th class="num">전년</th>
        </tr>
      </thead>
      <tbody>
        ${quarters.map(q => `
          <tr>
            <td>${q.label}</td>
            <td class="num" style="border-left:1px solid var(--border)">${fmtWon(q.consumableCur)} <span class="text-faint" style="font-size:11px">(${fmtWon(q.consumablePrev)})</span></td>
            <td class="num" style="border-left:1px solid var(--border)">${fmtWon(q.productCur)} <span class="text-faint" style="font-size:11px">(${fmtWon(q.productPrev)})</span></td>
            <td class="num">${fmtNum(q.unitsCur)}대 <span class="text-faint" style="font-size:11px">(${fmtNum(q.unitsPrev)}대)</span></td>
            <td class="num" style="font-weight:700;border-left:1px solid var(--border)">${fmtWon(q.totalCur)}</td>
            <td class="num text-faint">${fmtWon(q.totalPrev)}</td>
            <td class="num" style="border-left:1px solid var(--border)">${deltaTag(q.growth)}</td>
          </tr>
        `).join("")}
        <tr style="background:#fafbfd">
          <td style="font-weight:700">합계</td>
          <td class="num" style="border-left:1px solid var(--border)">${fmtWon(sum("consumableCur"))} <span class="text-faint" style="font-size:11px">(${fmtWon(sum("consumablePrev"))})</span></td>
          <td class="num" style="border-left:1px solid var(--border)">${fmtWon(sum("productCur"))} <span class="text-faint" style="font-size:11px">(${fmtWon(sum("productPrev"))})</span></td>
          <td class="num">${fmtNum(sum("unitsCur"))}대 <span class="text-faint" style="font-size:11px">(${fmtNum(sum("unitsPrev"))}대)</span></td>
          <td class="num" style="font-weight:800;border-left:1px solid var(--border)">${fmtWon(sum("totalCur"))}</td>
          <td class="num text-faint">${fmtWon(sum("totalPrev"))}</td>
          <td class="num" style="border-left:1px solid var(--border)">${deltaTag(sum("totalPrev") > 0 ? ((sum("totalCur") - sum("totalPrev")) / sum("totalPrev")) * 100 : null)}</td>
        </tr>
      </tbody>
    </table>
    <div class="lost-products-note" style="margin:10px 14px 14px">※ 회계상 미반영(가결산) 매출은 별도 일일 마감 데이터가 연동되어 있지 않아 이 표에는 포함되어 있지 않습니다. 위 수치는 업로드된 매출 원장 기준입니다.</div>
  `;
}

function renderSnapshotGrid(el, sales) {
  const latest = latestDataDate();
  let y = latest.getFullYear(), m = latest.getMonth() + 1;
  let py = y, pm = m - 1;
  if (pm === 0) { pm = 12; py = y - 1; }

  const thisMonth = computeMonthSnapshot(sales, y, m);
  const lastMonth = computeMonthSnapshot(sales, py, pm);
  const ytdEnd = fmtDate(latest);
  const ytdCur = filterByRange(sales, `${y}-01-01`, ytdEnd);
  const ytdPrevRange = shiftRangeOneYearBack(`${y}-01-01`, ytdEnd);
  const ytdPrev = filterByRange(sales, ytdPrevRange.start, ytdPrevRange.end);
  const ytdCurRevenue = sumAmount(ytdCur), ytdPrevRevenue = sumAmount(ytdPrev);
  const lastMonthEnd = lastMonth.end;
  const ytdLastEnd = filterByRange(sales, `${y}-01-01`, lastMonthEnd);
  const ytdLastEndPrevRange = shiftRangeOneYearBack(`${y}-01-01`, lastMonthEnd);
  const ytdLastEndPrev = filterByRange(sales, ytdLastEndPrevRange.start, ytdLastEndPrevRange.end);

  const cards = [
    { label: `당월 · ${m}월`, rev: thisMonth.revenue, prevRev: thisMonth.prevRevenue, growth: thisMonth.growth, split: computeProductConsumableSplit(filterByRange(sales, thisMonth.start, thisMonth.end)) },
    { label: `전월 · ${pm}월`, rev: lastMonth.revenue, prevRev: lastMonth.prevRevenue, growth: lastMonth.growth, split: computeProductConsumableSplit(filterByRange(sales, lastMonth.start, lastMonth.end)) },
    { label: `당월 누계 · 1~${m}월`, rev: ytdCurRevenue, prevRev: ytdPrevRevenue, growth: ytdPrevRevenue > 0 ? ((ytdCurRevenue - ytdPrevRevenue) / ytdPrevRevenue) * 100 : null, split: computeProductConsumableSplit(ytdCur) },
    { label: `전월 누계 · 1~${pm}월`, rev: sumAmount(ytdLastEnd), prevRev: sumAmount(ytdLastEndPrev), growth: null, split: computeProductConsumableSplit(ytdLastEnd) }
  ];
  const brandTop = (rows) => { const m = new Map(); for (const r of rows) m.set(r.brand || "기타", (m.get(r.brand || "기타") || 0) + (Number(r.total_amount) || 0)); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key, revenue]) => ({ key, revenue })); };
  cards[0].brands = brandTop(filterByRange(sales, thisMonth.start, thisMonth.end));
  cards[1].brands = brandTop(filterByRange(sales, lastMonth.start, lastMonth.end));
  cards[2].brands = brandTop(ytdCur);
  cards[3].brands = brandTop(ytdLastEnd);
  cards[3].growth = cards[3].prevRev > 0 ? ((cards[3].rev - cards[3].prevRev) / cards[3].prevRev) * 100 : null;

  el.innerHTML = cards.map(c => `
    <div class="snapshot-card">
      <div class="snapshot-card-label">${c.label}</div>
      <div class="snapshot-card-value">${fmtWon(c.rev)}</div>
      <div class="snapshot-card-sub">전년 ${fmtWon(c.prevRev)} ${deltaTag(c.growth)}</div>
      ${DEVICE_UNIT_NAMES.size
        ? `<div class="snapshot-card-split"><span>제품 ${fmtWon(c.split.productRevenue)} · ${fmtNum(c.split.productUnits)}대</span><span>소모품 ${fmtWon(c.split.consumableRevenue)}</span></div>`
        : `<div class="snapshot-card-split">${c.brands.map(b => `<span>${escapeHtml(b.key)} ${fmtWon(b.revenue)}</span>`).join("")}</div>`}
    </div>
  `).join("");
}

const ABC_CLASS_TAG = { A: "tag-green", B: "tag-amber", C: "tag-gray" };

function renderRankingTable(el, ranking, sales, range) {
  if (!ranking.length) { el.innerHTML = '<div class="empty-note">데이터가 없습니다</div>'; return; }
  const rows = ranking.slice(0, 15).map(r => {
    const cls = computeABCClass(r.cumShare);
    return `
    <tr class="clickable-row" data-item="${escapeHtml(r.key)}" title="클릭하면 상세 거래내역을 볼 수 있어요">
      <td><span class="rank-badge ${r.rank <= 3 ? "top3" : ""}">${r.rank}</span></td>
      <td>${escapeHtml(r.key)}</td>
      <td><span class="tag ${ABC_CLASS_TAG[cls]}">${cls}</span></td>
      <td class="num">${fmtWon(r.revenue)}<div class="text-faint" style="font-size:11px">전년 ${fmtWon(r.prevRevenue)}</div></td>
      <td class="num">${deltaTag(r.growth)}</td>
      <td class="num">${fmtPct(r.share, { digits: 1 })}<div class="row-bar-track"><div class="row-bar-fill" style="width:${Math.min(r.share, 100)}%"></div></div></td>
      <td class="num">${fmtNum(r.qty)}개<div class="text-faint" style="font-size:11px">전년 ${fmtNum(r.prevQty)}개</div></td>
      <td class="num">${deltaTag(r.qtyGrowth)}</td>
    </tr>
  `;
  }).join("");
  el.innerHTML = `
    <table class="data-table">
      <thead><tr>
        <th>순위</th><th>품목</th><th title="누적매출 80%=A, 95%=B, 나머지=C">등급</th>
        <th class="num">매출 (전년)</th><th class="num">매출 증감</th><th class="num">비중</th>
        <th class="num">수량 (전년)</th><th class="num">수량 증감</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div id="ovLostProducts"></div>
  `;
  if (sales && range) {
    el.querySelectorAll("tr.clickable-row").forEach(tr => {
      tr.addEventListener("click", () => {
        const item = tr.dataset.item;
        const rows = filterByRange(sales, range.start, range.end).filter(r => r.item_name === item);
        openSalesDetailModal(item, rows, { subtitle: `${range.start} ~ ${range.end}` });
      });
    });
    const prevRange = shiftRangeOneYearBack(range.start, range.end);
    const lost = computeLostProducts(sales, range, prevRange);
    if (lost.length) {
      document.getElementById("ovLostProducts").innerHTML = `
        <div class="lost-products-note">
          ⚠ <b>전년 동기엔 있었으나 이번 기간엔 실적이 없는 품목 (${lost.length}개)</b> —
          ${lost.slice(0, 8).map(l => `${escapeHtml(l.key)} 전년 ${fmtWon(l.revenue)}`).join(" · ")}${lost.length > 8 ? ` 외 ${lost.length - 8}개` : ""}
        </div>
      `;
    }
  }
}

function escapeHtml(s) {
  if (s === null || s === undefined) return "";
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
