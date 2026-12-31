function renderEquipment(container) {
  const eqRegion = AppState.equipRegion || "all";
  const sales = filterByRegion(Store.sales, eqRegion);
  if (!Store.sales.length) {
    container.innerHTML = '<div class="empty-note">매출 데이터가 없습니다.</div>';
    return;
  }
  const range = AppState.equipRange || defaultYearRange();
  AppState.equipRange = range;

  container.innerHTML = `
    <div class="page-lede">
      <div>
        <div class="page-lede-eyebrow">A-BIO MATERIALS SALES</div>
        <div class="page-lede-title">🖥 고객사 · ${APP_CONFIG.productLabel} 영업분석</div>
        <div class="page-lede-sub">거래처별 ${APP_CONFIG.productLabel} 판매 현황 · ${APP_CONFIG.productLabel} 모델별 판매 현황</div>
      </div>
      <div class="page-lede-meta">기준일 ${latestDataDate().toISOString().slice(0, 10)}</div>
    </div>

    <div class="filter-bar" id="eqFilterBar">
      <span class="text-mute" style="font-size:12.5px;font-weight:600">📅 조회 기간</span>
      ${buildYearMonthPicker("eqStart", range.start)}
      <span class="text-faint">~</span>
      ${buildYearMonthPicker("eqEnd", range.end)}
      <div class="pill-group">
        <button class="chip-btn" data-preset="thisYear">올해</button>
        <button class="chip-btn" data-preset="lastYear">작년</button>
        <button class="chip-btn" data-preset="last12m">최근 12개월</button>
        <button class="chip-btn" data-preset="all">전체 기간</button>
      </div>
    </div>

    <div class="region-bar" id="eqRegionBar">
      <span class="text-mute" style="font-size:12.5px;font-weight:600">🌏 구분</span>
      <div class="pill-group">
        <button class="chip-btn" data-region="all">전체</button>
        <button class="chip-btn" data-region="국내">국내</button>
        <button class="chip-btn" data-region="해외">해외</button>
      </div>
    </div>

    <div class="kpi-band" id="eqKpiGrid"></div>

    <div class="section-title">거래처별 ${APP_CONFIG.productLabel} 판매 현황 <span class="text-faint" style="font-weight:400;font-size:12px">행을 클릭하면 상세 거래내역을 볼 수 있어요</span></div>
    <div class="card"><div class="table-wrap" id="eqCustomerWrap"></div></div>

    <div class="section-title">${APP_CONFIG.productLabel} 모델별 판매 현황</div>
    <div class="card"><div class="table-wrap" id="eqModelWrap"></div></div>
  `;

  wireRangeControls(container, range, (r) => { AppState.equipRange = r; renderEquipment(container); }, "eq");
  container.querySelectorAll("#eqRegionBar .chip-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.region === eqRegion);
    b.addEventListener("click", () => { AppState.equipRegion = b.dataset.region; renderEquipment(container); });
  });

  const byCustomer = computeEquipmentSalesByCustomer(sales, range);
  const byModel = computeEquipmentModelBreakdown(sales, range);
  const totalUnits = byModel.reduce((a, m) => a + m.units, 0);
  const totalRevenue = byModel.reduce((a, m) => a + m.revenue, 0);
  const activeCustomers = byCustomer.length;

  document.getElementById("eqKpiGrid").innerHTML = `
    <div class="kpi-band-item">
      <div class="kpi-label">기간 내 총 ${APP_CONFIG.productLabel} 판매대수</div>
      <div class="kpi-value kpi-value-hero">${fmtNum(totalUnits)}대</div>
      <div class="kpi-sub">${byModel.length}개 모델</div>
    </div>
    <div class="kpi-band-item">
      <div class="kpi-label">기간 내 총 ${APP_CONFIG.productLabel} 매출</div>
      <div class="kpi-value">${fmtWon(totalRevenue)}</div>
      <div class="kpi-sub">대당 평균 ${fmtWon(totalUnits > 0 ? totalRevenue / totalUnits : 0)}</div>
    </div>
    <div class="kpi-band-item">
      <div class="kpi-label">${APP_CONFIG.productLabel} 구매 거래처 수</div>
      <div class="kpi-value">${fmtNum(activeCustomers)}곳</div>
      <div class="kpi-sub">거래처당 평균 ${activeCustomers > 0 ? (totalUnits / activeCustomers).toFixed(1) : 0}대</div>
    </div>
    <div class="kpi-band-item">
      <div class="kpi-label">최다 판매 모델</div>
      <div class="kpi-value" style="font-size:18px">${byModel[0] ? escapeHtml(byModel[0].model) : "-"}</div>
      <div class="kpi-sub">${byModel[0] ? fmtNum(byModel[0].units) + "대 · " + fmtWon(byModel[0].revenue) : ""}</div>
    </div>
  `;

  const custWrap = document.getElementById("eqCustomerWrap");
  if (!byCustomer.length) {
    custWrap.innerHTML = `<div class="empty-note">해당 기간에 ${APP_CONFIG.productLabel} 판매 내역이 없습니다.</div>`;
  } else {
    custWrap.innerHTML = `
      <table class="data-table">
        <thead><tr><th>거래처</th><th class="num">판매대수</th><th class="num">매출</th><th>모델 내역</th><th>최초구매</th><th>최근구매</th></tr></thead>
        <tbody>${byCustomer.map(c => `
          <tr class="clickable-row" data-customer="${escapeHtml(c.customer)}" title="클릭하면 상세 거래내역을 볼 수 있어요">
            <td>${escapeHtml(c.customer)}</td>
            <td class="num" style="font-weight:700">${fmtNum(c.units)}대</td>
            <td class="num">${fmtWon(c.revenue)}</td>
            <td class="text-faint" style="white-space:normal;min-width:220px">${escapeHtml(c.modelList)}</td>
            <td>${c.firstDate}</td>
            <td>${c.lastDate}</td>
          </tr>
        `).join("")}</tbody>
      </table>
    `;
    custWrap.querySelectorAll(".clickable-row").forEach(tr => {
      tr.addEventListener("click", () => {
        const customer = tr.dataset.customer;
        const cur = filterByRange(sales, range.start, range.end);
        const detail = cur.filter(r => (r.customer || "(미지정)") === customer && isDeviceUnitItem(r.item_name));
        openSalesDetailModal(customer, detail, { subtitle: `${APP_CONFIG.productLabel}(대수) 판매 내역만 표시` });
      });
    });
  }

  const modelWrap = document.getElementById("eqModelWrap");
  if (!byModel.length) {
    modelWrap.innerHTML = `<div class="empty-note">해당 기간에 ${APP_CONFIG.productLabel} 판매 내역이 없습니다.</div>`;
  } else {
    modelWrap.innerHTML = `
      <table class="data-table">
        <thead><tr><th>모델</th><th class="num">판매대수</th><th class="num">매출</th><th class="num">대당 평균가</th><th class="num">거래처 수</th><th>최근 판매일</th></tr></thead>
        <tbody>${byModel.map(mo => `
          <tr class="clickable-row" data-model="${escapeHtml(mo.model)}" title="클릭하면 상세 거래내역을 볼 수 있어요">
            <td>${escapeHtml(mo.model)}</td>
            <td class="num" style="font-weight:700">${fmtNum(mo.units)}대</td>
            <td class="num">${fmtWon(mo.revenue)}</td>
            <td class="num">${fmtWon(mo.avgPrice)}</td>
            <td class="num">${fmtNum(mo.customerCount)}곳</td>
            <td>${mo.lastDate}</td>
          </tr>
        `).join("")}</tbody>
      </table>
    `;
    modelWrap.querySelectorAll(".clickable-row").forEach(tr => {
      tr.addEventListener("click", () => {
        const model = tr.dataset.model;
        const cur = filterByRange(sales, range.start, range.end);
        const detail = cur.filter(r => r.item_name === model);
        openSalesDetailModal(model, detail, { subtitle: "해당 모델 판매 내역" });
      });
    });
  }
}
