const SUPABASE_URL = APP_CONFIG.supabaseUrl || "https://not-configured.supabase.co";
const SUPABASE_ANON_KEY = APP_CONFIG.supabaseKey || "not-configured";
const ADMIN_FN_URL = SUPABASE_URL + "/functions/v1/admin-users";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

const Store = {
  session: null,
  profile: null,
  sales: [],
  inventory: [],
  inventoryHistory: [],
  inventoryTransactions: [],
  itemSettings: [],
  dataLoadedAt: null
};

function fmtWon(n, opts = {}) {
  if (n === null || n === undefined || isNaN(n)) return "-";
  const eok = 100000000;
  const man = 10000;
  if (opts.unit === "eok") {
    return (n / eok).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억원";
  }
  if (Math.abs(n) >= eok) {
    return (n / eok).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억원";
  }
  if (Math.abs(n) >= man) {
    return (n / man).toLocaleString("ko-KR", { maximumFractionDigits: 0 }) + "만원";
  }
  return Math.round(n).toLocaleString("ko-KR") + "원";
}

// 소수(KG 원료 등)는 최대 3자리까지, 정수는 그대로
function fmtQty(n) {
  if (n === null || n === undefined || n === "" || isNaN(n)) return "-";
  const v = Number(n);
  return v.toLocaleString("ko-KR", { maximumFractionDigits: Number.isInteger(v) ? 0 : 3 });
}

function fmtNum(n) {
  if (n === null || n === undefined || isNaN(n)) return "-";
  return Math.round(n).toLocaleString("ko-KR");
}

function fmtPct(n, opts = {}) {
  if (n === null || n === undefined || isNaN(n) || !isFinite(n)) return "-";
  const sign = n > 0 ? "+" : "";
  return sign + n.toFixed(opts.digits ?? 1) + "%";
}

function fmtDate(d) {
  if (!d) return "-";
  const dt = (d instanceof Date) ? d : new Date(d);
  if (isNaN(dt.getTime())) return "-";
  return dt.toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  const MS = 24 * 3600 * 1000;
  return Math.round((b.getTime() - a.getTime()) / MS);
}

function exportCsv(filename, headers, rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [headers.map(esc).join(",")];
  for (const row of rows) lines.push(row.map(esc).join(","));
  const csv = "﻿" + lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const DETAIL_MODAL_COLS = [
  { key: "sale_date", label: "날짜" },
  { key: "item_name", label: "품명" },
  { key: "customer", label: "거래처" },
  { key: "manager", label: "담당자" },
  { key: "qty", label: "수량", num: true },
  { key: "unit_price", label: "단가", num: true },
  { key: "total_amount", label: "금액", num: true },
  { key: "note", label: "적요" }
];

function openSalesDetailModal(title, rows, opts = {}) {
  const isAdmin = !!Store.profile?.is_admin;
  const state = { search: "", sortKey: "sale_date", sortDir: "desc" };
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card detail-modal-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div>
          <div class="modal-title" style="margin-bottom:4px">🔍 ${escapeHtml(title)}</div>
          <div class="text-faint" style="font-size:12px" id="detailModalSummary"></div>
        </div>
        <div style="display:flex;gap:8px;flex:0 0 auto;align-items:center">
          <input type="text" id="detailModalSearch" class="search-input" style="width:200px" placeholder="품명·거래처·담당자·적요 검색...">
          ${isAdmin ? '<button class="btn btn-ghost btn-sm" id="detailModalAdd">+ 수기 등록</button>' : ""}
          <button class="btn btn-ghost btn-sm" id="detailModalExport">⇩ CSV</button>
          <button class="btn btn-ghost btn-sm" id="detailModalCloseX">✕</button>
        </div>
      </div>
      <div class="table-wrap detail-modal-table-wrap" id="detailModalTableWrap"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="detailModalCloseBtn">닫기</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.getElementById("detailModalCloseBtn").addEventListener("click", () => overlay.remove());
  document.getElementById("detailModalCloseX").addEventListener("click", () => overlay.remove());
  document.getElementById("detailModalSearch").addEventListener("input", (e) => { state.search = e.target.value; renderTable(); });

  function getFiltered() {
    let out = rows;
    if (state.search.trim()) {
      const t = state.search.trim().toLowerCase();
      out = out.filter(r => [r.item_name, r.customer, r.manager, r.note].some(v => (v || "").toLowerCase().includes(t)));
    }
    return out.slice().sort((a, b) => {
      let av, bv;
      if (state.sortKey === "sale_date") { av = a.sale_date + String(a.seq || 0); bv = b.sale_date + String(b.seq || 0); }
      else { av = a[state.sortKey]; bv = b[state.sortKey]; }
      if (DETAIL_MODAL_COLS.find(c => c.key === state.sortKey)?.num) {
        const an = Number(av) || 0, bn = Number(bv) || 0;
        return state.sortDir === "asc" ? an - bn : bn - an;
      }
      av = av || ""; bv = bv || "";
      return state.sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
  }

  function renderTable() {
    const filtered = getFiltered();
    const totalRevenue = filtered.reduce((a, r) => a + (Number(r.total_amount) || 0), 0);
    const totalQty = filtered.reduce((a, r) => a + (Number(r.qty) || 0), 0);
    const avgPrice = totalQty > 0 ? totalRevenue / totalQty : 0;
    document.getElementById("detailModalSummary").textContent =
      `${opts.subtitle ? opts.subtitle + " · " : ""}거래 ${fmtNum(filtered.length)}건 · 매출 ${fmtWon(totalRevenue)} · 수량 ${fmtNum(totalQty)}개 · 평균단가 ${fmtWon(avgPrice)}` +
      (state.search.trim() ? ` (전체 ${fmtNum(rows.length)}건 중 검색결과)` : "");

    const wrap = document.getElementById("detailModalTableWrap");
    wrap.innerHTML = `
      <table class="data-table">
        <thead><tr>${DETAIL_MODAL_COLS.map(c => `<th data-key="${c.key}"${c.num ? ' class="num"' : ""}>${c.label}${state.sortKey === c.key ? (state.sortDir === "asc" ? " ▲" : " ▼") : ""}</th>`).join("")}${isAdmin ? "<th></th>" : ""}</tr></thead>
        <tbody>${filtered.length ? filtered.map(r => `
          <tr>
            <td>${r.sale_date}</td>
            <td style="white-space:nowrap">${escapeHtml(r.item_name)}</td>
            <td style="white-space:nowrap">${escapeHtml(r.customer || "-")}</td>
            <td style="white-space:nowrap">${escapeHtml(r.manager || "-")}</td>
            <td class="num">${fmtNum(r.qty)}</td>
            <td class="num">${fmtWon(r.unit_price)}</td>
            <td class="num">${fmtWon(r.total_amount)}</td>
            <td class="text-faint" style="white-space:nowrap">${escapeHtml(r.note || "-")}</td>
            ${isAdmin ? `<td style="white-space:nowrap"><button class="btn btn-ghost btn-sm sale-edit-btn" data-key="${escapeHtml(r.row_key)}">수정</button><button class="btn btn-ghost btn-sm sale-del-btn" data-key="${escapeHtml(r.row_key)}">삭제</button></td>` : ""}
          </tr>`).join("") : `<tr><td colspan="${isAdmin ? 9 : 8}"><div class="empty-note">해당 조건의 거래 내역이 없습니다</div></td></tr>`}
        </tbody>
      </table>
    `;
    wrap.querySelectorAll("th[data-key]").forEach(th => {
      th.addEventListener("click", () => {
        const key = th.dataset.key;
        if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        else { state.sortKey = key; state.sortDir = key === "sale_date" ? "desc" : "desc"; }
        renderTable();
      });
    });
    document.getElementById("detailModalExport").onclick = () => {
      exportCsv(`${title}_상세내역.csv`, ["날짜", "품명", "거래처", "담당자", "수량", "단가", "금액", "적요"],
        filtered.map(r => [r.sale_date, r.item_name, r.customer, r.manager, r.qty, r.unit_price, r.total_amount, r.note]));
    };
    if (isAdmin) {
      document.getElementById("detailModalAdd").onclick = () => openManualSaleModal();
      wrap.querySelectorAll(".sale-edit-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          const row = rows.find(r => r.row_key === btn.dataset.key);
          if (row) openManualSaleModal(row);
        });
      });
      wrap.querySelectorAll(".sale-del-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
          if (!confirm("이 매출 기록을 삭제할까요? 되돌릴 수 없습니다.")) return;
          const { error } = await sb.from("sales").delete().eq("row_key", btn.dataset.key);
          if (error) { toast(error.message, "error"); return; }
          toast("매출 기록이 삭제되었습니다.", "success");
          overlay.remove();
          await loadAllData(true);
          renderView(AppState.view);
        });
      });
    }
  }
  renderTable();
}

function openManualSaleModal(existing = null) {
  const isEdit = !!existing;
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card" style="max-width:460px">
      <div class="modal-title">${isEdit ? "매출 기록 수정" : "매출 수기 등록"}</div>
      <div class="text-faint" style="font-size:12px;margin:-6px 0 12px">파일 재업로드 없이 낱건을 직접 추가/보정할 때 사용하세요. 금액은 수량 × 단가로 자동 계산되며 직접 고칠 수도 있습니다.</div>
      <form id="msForm" class="admin-form" style="grid-template-columns:1fr 1fr">
        <label>날짜 *<input type="date" id="msDate" required value="${existing?.sale_date || fmtDate(new Date())}"></label>
        <label>담당자<input type="text" id="msManager" value="${escapeHtml(existing?.manager || "")}"></label>
        <label style="grid-column:1/-1">품명 *<input type="text" id="msItem" required value="${escapeHtml(existing?.item_name || "")}"></label>
        <label>거래처<input type="text" id="msCustomer" value="${escapeHtml(existing?.customer || "")}"></label>
        <label>수량 *<input type="number" id="msQty" required step="any" value="${existing?.qty ?? ""}"></label>
        <label>단가<input type="number" id="msPrice" step="any" value="${existing?.unit_price ?? ""}"></label>
        <label>금액 *<input type="number" id="msAmount" required step="any" value="${existing?.total_amount ?? ""}"></label>
        <label style="grid-column:1/-1">적요<input type="text" id="msNote" value="${escapeHtml(existing?.note || "")}"></label>
      </form>
      <div class="modal-error" id="msError"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="msCancelBtn">취소</button>
        <button type="submit" form="msForm" class="btn btn-primary">${isEdit ? "저장" : "등록"}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  document.getElementById("msCancelBtn").addEventListener("click", () => overlay.remove());
  const qtyEl = document.getElementById("msQty"), priceEl = document.getElementById("msPrice"), amtEl = document.getElementById("msAmount");
  const recalc = () => {
    const q = Number(qtyEl.value), p = Number(priceEl.value);
    if (q && p) amtEl.value = q * p;
  };
  qtyEl.addEventListener("input", recalc);
  priceEl.addEventListener("input", recalc);
  document.getElementById("msForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("msError");
    const sale_date = document.getElementById("msDate").value;
    const item_name = document.getElementById("msItem").value.trim();
    const qty = Number(qtyEl.value);
    const total_amount = Number(amtEl.value);
    if (!sale_date || !item_name || !qty || isNaN(total_amount)) { errEl.textContent = "날짜, 품명, 수량, 금액을 확인해주세요."; return; }
    const rec = {
      sale_date, item_name, qty,
      manager: document.getElementById("msManager").value.trim() || null,
      customer: document.getElementById("msCustomer").value.trim() || null,
      unit_price: priceEl.value ? Number(priceEl.value) : (qty ? total_amount / qty : null),
      total_amount,
      note: (document.getElementById("msNote").value.trim() || "수기입력")
    };
    if (isEdit) {
      const { error } = await sb.from("sales").update(rec).eq("row_key", existing.row_key);
      if (error) { errEl.textContent = error.message; return; }
    } else {
      rec.seq = 0;
      rec.row_key = `MANUAL#${sale_date}#${item_name}#${Date.now()}#${Math.floor(Math.random() * 100000)}`;
      const { error } = await sb.from("sales").insert([rec]);
      if (error) { errEl.textContent = error.message; return; }
    }
    overlay.remove();
    toast(isEdit ? "매출 기록이 수정되었습니다." : "매출이 수기 등록되었습니다.", "success");
    await loadAllData(true);
    renderView(AppState.view);
  });
}

function toast(msg, type = "") {
  const el = document.createElement("div");
  el.className = "toast" + (type ? " " + type : "");
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function fetchAllRows(table, columns = "*", pageSize = 1000) {
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb.from(table).select(columns).range(from, from + pageSize - 1);
    if (error) throw error;
    all = all.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

async function loadAllData(force = false) {
  const cacheKey = APP_CONFIG.cacheKey + "_v4";
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        Store._rawSales = cached.sales;
        Store.inventory = cached.inventory;
        Store.inventoryHistory = cached.inventoryHistory;
        Store.inventoryTransactions = cached.inventoryTransactions || [];
        Store.itemSettings = cached.itemSettings || [];
        Store.dataLoadedAt = new Date(cached.ts);
        applyInventoryWatch();
        prepareSalesData();
        return;
      }
    } catch (e) {}
  }
  const [sales, inventory, inventoryHistory, inventoryTransactions, itemSettings] = await Promise.all([
    fetchAllRows("sales"),
    fetchAllRows("inventory_current"),
    fetchAllRows("inventory_history"),
    fetchAllRows("inventory_transactions"),
    fetchAllRows("item_settings")
  ]);
  Store._rawSales = sales;
  Store.inventory = inventory;
  Store.inventoryHistory = inventoryHistory;
  Store.inventoryTransactions = inventoryTransactions;
  Store.itemSettings = itemSettings;
  Store.dataLoadedAt = new Date();
  applyInventoryWatch();
  prepareSalesData();
  try {
    localStorage.setItem(cacheKey, JSON.stringify({
      ts: Store.dataLoadedAt.getTime(), sales, inventory, inventoryHistory, inventoryTransactions, itemSettings
    }));
  } catch (e) {}
}

// ---------- 재고 관리 대상 품목만 남기기 ----------
function applyInventoryWatch() {
  const codes = APP_CONFIG.inventoryWatchCodes || [];
  if (!codes.length) return;
  const set = new Set(codes);
  Store.inventory = (Store.inventory || []).filter(r => set.has(r.item_code));
  const names = new Set(Store.inventory.map(r => r.item_name));
  Store.inventoryHistory = (Store.inventoryHistory || []).filter(r => names.has(r.item_name));
  Store.inventoryTransactions = (Store.inventoryTransactions || []).filter(r => !r.item_name || names.has(r.item_name));
}

// ---------- 매출 데이터 가공 ----------
// Store.salesAll : 전체 매출 (타부서 포함) — 5본부 · 에스테틱샵 메뉴에서 사용
// Store.sales    : '재고 관리' 품목만 — 종합 · 매출 분석 · 재고 화면에서 사용
const _CODE_LINE_RULES_SALES = (APP_CONFIG.codeLineRules || []).map(r => ({ re: new RegExp(r.pattern), line: r.line }));
const _CUST_RULES = (APP_CONFIG.customerTypeRules || []).map(r => ({ type: r.type, re: new RegExp(r.pattern, "i") }));
const _SHOP_INCLUDE = APP_CONFIG.shopCustomerInclude || [];
const _SHOP_EXCLUDE = APP_CONFIG.shopCustomerExclude || [];

function brandOfSale(r) {
  for (const x of _CODE_LINE_RULES_SALES) if (x.re.test(r.item_code || "")) return x.line;
  const first = String(r.item_name || "").replace(/[\u00a0]/g, " ").trim().split(/\s+/)[0];
  return first || "기타";
}

// 국내 / 해외 구분: 매출처별 매출현황의 '구분'(수출 · 병·의원 · 국내)이 있으면 그것을 따르고,
// 없으면 거래구분 T/T 또는 원화 외 통화를 해외로 봅니다.
function regionOf(r) {
  if (r.sales_group) return r.sales_group === "수출" ? "해외" : "국내";
  return (r.trade_type === "T/T" || (r.fx_currency && r.fx_currency !== "KRW")) ? "해외" : "국내";
}

function customerTypeOf(r) {
  if (r.sales_group === "수출") return "해외";
  if (r.sales_group === "병·의원") return "병원·의원";
  const name = r.customer || "";
  const excluded = _SHOP_EXCLUDE.some(n => name.includes(n));
  if (!excluded && _SHOP_INCLUDE.some(n => name.includes(n))) return "에스테틱샵";
  for (const rule of _CUST_RULES) {
    if (rule.type === "에스테틱샵") continue;
    if (rule.type === "온라인몰" && rule.re.test(name)) return rule.type;
  }
  if (!r.sales_group && regionOf(r) === "해외") return "해외";
  for (const rule of _CUST_RULES) {
    if (rule.type === "온라인몰") continue;
    if (rule.type === "에스테틱샵" && excluded) continue;
    if (rule.re.test(name)) return rule.type;
  }
  if (/개인매출|임직원|현장판매/.test(name)) return "개인·현장판매";
  return "국내 유통·기업";
}

function prepareSalesData() {
  const raw = Store._rawSales || [];
  const enriched = raw.map(r => ({ ...r, brand: brandOfSale(r), customer_type: customerTypeOf(r), region: regionOf(r) }));
  Store.salesAll = enriched;
  const codes = new Set((Store.inventory || []).map(i => i.item_code).filter(Boolean));
  const pattern = APP_CONFIG.coreSalesCodePattern ? new RegExp(APP_CONFIG.coreSalesCodePattern) : null;
  const hasCodes = enriched.some(r => r.item_code);
  const isCore = (r) => codes.size ? codes.has(r.item_code) : (pattern ? pattern.test(r.item_code || "") : true);
  Store.coreSales = !hasCodes ? enriched : enriched.filter(isCore);
  // coreSalesOnly 가 false 이면 업로드한 매출 파일 전체(모든 품목)를 종합 · 매출 분석에 씁니다.
  if (APP_CONFIG.coreSalesOnly === false) {
    Store.sales = enriched;
    Store.coreFilterLabel = "";
  } else {
    Store.sales = Store.coreSales;
    Store.coreFilterLabel = !hasCodes ? "" : codes.size ? `재고 관리 품목 ${codes.size}종 기준` : (pattern ? `품번 '${APP_CONFIG.coreSalesCodePattern}' 품목 기준` : "");
  }
  if (typeof _matchCache !== "undefined") _matchCache = null;
}

// 국내 / 해외 필터 (region: "all" | "국내" | "해외")
function filterByRegion(rows, region) {
  return (!region || region === "all") ? rows : rows.filter(r => r.region === region);
}

async function loadProfile(userId) {
  const { data, error } = await sb.from("profiles").select("*").eq("id", userId).single();
  if (error) { Store.profile = null; return null; }
  Store.profile = data;
  return data;
}

async function callAdminFn(payload) {
  const token = Store.session?.access_token;
  const res = await fetch(ADMIN_FN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + token
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || ("요청 실패 (" + res.status + ")"));
  return json;
}
