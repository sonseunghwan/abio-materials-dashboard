function renderUpload(container) {
  if (!Store.profile?.is_admin) {
    container.innerHTML = '<div class="empty-note">관리자만 접근할 수 있는 페이지입니다.</div>';
    return;
  }
  container.innerHTML = `
    <div class="grid grid-2">
      <div class="card card-pad">
        <div class="chart-card-title">매출 원장 업로드</div>
        <div class="text-faint" style="font-size:12px;margin:6px 0 14px">${APP_CONFIG.salesFormat === "erp"
          ? "ERP에서 내려받은 매출마감현황(.xlsx)을 그대로 업로드하세요. 파일에 들어 있는 기간(첫 마감일~마지막 마감일)의 기존 매출은 이 파일 내용으로 교체되므로, 수정·취소된 마감도 정확히 반영됩니다."
          : "회계 프로그램에서 내려받은 판매현황내역(.xlsx)을 업로드하세요. 전체 파일이든, 새로 추가된 부분만이든 상관없습니다 &mdash; 이미 등록된 거래는 자동으로 건너뜁니다."}</div>
        <div class="dropzone" id="salesDropzone">
          <div><strong>클릭</strong>하거나 파일을 끌어다 놓으세요</div>
          <div class="text-faint" style="margin-top:4px">${APP_CONFIG.salesFormat === "erp" ? ".xlsx · 마감일자/고객/품번/품명/마감수량/공급가... 형식" : ".xlsx · 일자/담당자명/품명 및 규격/수량/단가... 형식"}</div>
        </div>
        <input type="file" id="salesFileInput" accept=".xlsx,.xls" class="hidden">
        <div class="upload-log hidden" id="salesLog"></div>
      </div>
      <div class="card card-pad">
        <div class="chart-card-title">재고현황 업로드</div>
        <div class="text-faint" style="font-size:12px;margin:6px 0 14px">${APP_CONFIG.inventoryFormat === "erp"
          ? "ERP에서 내려받은 재고수불부(.xlsx)를 그대로 업로드하세요. 시트 이름이나 파일 이름의 날짜(예: 12.17)를 기준일로 쓰고, 가장 최근 날짜 파일이 현재 재고로 반영됩니다."
          : "'재고수량 YY.MM.DD' 시트로 구성된 재고현황.xlsx를 그대로 업로드하세요. 이미 반영된 날짜의 시트는 건너뛰고, 새 날짜만 처리합니다. 가장 최근 날짜 시트가 현재 재고로 반영됩니다."}</div>
        <div class="dropzone" id="invDropzone">
          <div><strong>클릭</strong>하거나 파일을 끌어다 놓으세요</div>
          <div class="text-faint" style="margin-top:4px">${APP_CONFIG.inventoryFormat === "erp" ? ".xlsx · 품번/품명/기초재고/입고/출고/기말재고 형식" : ".xlsx · '재고수량 YY.MM.DD' 시트 포함"}</div>
        </div>
        <input type="file" id="invFileInput" accept=".xlsx,.xls" class="hidden">
        <div class="upload-log hidden" id="invLog"></div>
      </div>
    </div>
  `;

  setupDropzone("salesDropzone", "salesFileInput", "salesLog", handleSalesUpload);
  setupDropzone("invDropzone", "invFileInput", "invLog", handleInventoryUpload);
}

function setupDropzone(zoneId, inputId, logId, handler) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  zone.addEventListener("click", () => input.click());
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dragover"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault(); zone.classList.remove("dragover");
    if (e.dataTransfer.files[0]) handler(e.dataTransfer.files[0], logId);
  });
  input.addEventListener("change", () => { if (input.files[0]) handler(input.files[0], logId); input.value = ""; });
}

function logTo(logId, msg) {
  const el = document.getElementById(logId);
  el.classList.remove("hidden");
  el.textContent += msg + "\n";
  el.scrollTop = el.scrollHeight;
}

function excelDateToIso(v) {
  if (v === null || v === undefined || v === "" || v === "-") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : fmtDate(v);
  if (typeof v === "number") {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return isNaN(d.getTime()) ? null : fmtDate(d);
  }
  const s = String(v).trim();
  const m = s.match(/(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return null;
}

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  const n = parseFloat(String(v).replace(/,/g, ""));
  return isNaN(n) ? null : n;
}

const _rowKeyCounts = {};
function salesRowKey(saleDateIso, seq, itemName, customer, totalAmount) {
  const base = `${saleDateIso}#${seq || 0}#${itemName || ""}|${customer || ""}|${totalAmount || 0}`;
  const occ = _rowKeyCounts[base] || 0;
  _rowKeyCounts[base] = occ + 1;
  return `${base}#${occ}`;
}

async function handleSalesUpload(file, logId) {
  if (APP_CONFIG.salesFormat === "erp") return handleErpSalesUpload(file, logId);
  document.getElementById(logId).textContent = "";
  for (const k in _rowKeyCounts) delete _rowKeyCounts[k];
  logTo(logId, `파일 읽는 중: ${file.name}`);
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const sheetName = wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const arr = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });

    let headerIdx = -1;
    for (let i = 0; i < Math.min(arr.length, 10); i++) {
      if (arr[i] && arr[i][0] === "일자") { headerIdx = i; break; }
    }
    if (headerIdx === -1) { logTo(logId, "오류: '일자' 헤더 행을 찾을 수 없습니다. 파일 형식을 확인해주세요."); return; }
    logTo(logId, `헤더 행 발견 (${headerIdx + 1}행). 데이터 파싱 중...`);

    const rows = [];
    for (let i = headerIdx + 1; i < arr.length; i++) {
      const r = arr[i];
      if (!r || !r[2]) continue; // no item name
      const dateCell = String(r[0] || "");
      const dm = dateCell.match(/(\d{4})\/(\d{2})\/(\d{2})\s*-?(\d+)?/);
      if (!dm) continue;
      const saleDate = `${dm[1]}-${dm[2]}-${dm[3]}`;
      const seq = dm[4] ? parseInt(dm[4], 10) : 0;
      const item = String(r[2]).trim();
      const customer = r[8] ? String(r[8]).trim() : null;
      const totalAmount = toNum(r[7]);
      rows.push({
        sale_date: saleDate, seq, manager: r[1] || null, item_name: item,
        qty: toNum(r[3]), unit_price: toNum(r[4]), supply_amount: toNum(r[5]),
        vat: toNum(r[6]), total_amount: totalAmount, customer,
        fx_currency: r[9] || null, fx_amount: toNum(r[10]), note: r[11] || null,
        row_key: salesRowKey(saleDate, seq, item, customer, totalAmount)
      });
    }
    logTo(logId, `총 ${rows.length}건 파싱 완료. 업로드 중...`);
    if (!rows.length) { logTo(logId, "업로드할 신규 행이 없습니다."); return; }

    const chunkSize = 500;
    let uploaded = 0;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await sb.from("sales").upsert(chunk, { onConflict: "row_key", ignoreDuplicates: true });
      if (error) { logTo(logId, `오류 발생 (${i}건째): ${error.message}`); return; }
      uploaded += chunk.length;
      logTo(logId, `진행: ${uploaded} / ${rows.length}`);
    }
    logTo(logId, `완료. 중복 거래는 자동으로 무시되었습니다.`);
    toast("매출 데이터 업로드 완료", "success");
    await loadAllData(true);
  } catch (e) {
    logTo(logId, "오류: " + e.message);
  }
}

async function handleInventoryUpload(file, logId) {
  if (APP_CONFIG.inventoryFormat === "erp") return handleErpInventoryUpload(file, logId);
  document.getElementById(logId).textContent = "";
  logTo(logId, `파일 읽는 중: ${file.name}`);
  try {
    const buf = await file.arrayBuffer();
    const peek = XLSX.read(buf, { type: "array", bookSheets: true });
    const dateRe = /재고수량\s*(\d{2})\.(\d{2})\.(\d{2})/;
    const sheetDates = peek.SheetNames
      .map(name => { const m = name.match(dateRe); return m ? { name, date: `20${m[1]}-${m[2]}-${m[3]}` } : null; })
      .filter(Boolean);
    if (!sheetDates.length) { logTo(logId, "오류: '재고수량 YY.MM.DD' 형식의 시트를 찾을 수 없습니다."); return; }
    sheetDates.sort((a, b) => a.date < b.date ? 1 : -1);
    const latest = sheetDates[0];
    logTo(logId, `총 ${sheetDates.length}개 날짜 시트 발견. 최신: ${latest.date}`);

    const { data: histMax } = await sb.from("inventory_history").select("snapshot_date").order("snapshot_date", { ascending: false }).limit(1);
    const lastKnown = histMax && histMax[0] ? histMax[0].snapshot_date : null;
    const toProcess = lastKnown ? sheetDates.filter(s => s.date > lastKnown) : sheetDates;
    logTo(logId, lastKnown ? `기존 이력 최신일: ${lastKnown}. 새 날짜 ${toProcess.length}개만 처리합니다.` : `기존 이력이 없어 전체를 처리합니다.`);

    const namesToRead = [...new Set([latest.name, ...toProcess.map(s => s.name)])];
    const wb = XLSX.read(buf, { type: "array", cellDates: true, sheets: namesToRead });

    const historyRows = [];
    let currentRows = null;
    for (const sd of (toProcess.some(s => s.name === latest.name) ? toProcess : [...toProcess, latest])) {
      const parsed = parseInventorySheet(wb.Sheets[sd.name], sd.date);
      if (sd.date === latest.date) currentRows = parsed;
      if (toProcess.some(s => s.name === sd.name)) historyRows.push(...parsed);
      logTo(logId, `시트 파싱: ${sd.name} (${parsed.length}개 품목)`);
    }
    if (!currentRows) currentRows = parseInventorySheet(wb.Sheets[latest.name], latest.date);

    if (historyRows.length) {
      logTo(logId, `이력 테이블 업로드 중... (${historyRows.length}행)`);
      for (let i = 0; i < historyRows.length; i += 500) {
        const chunk = historyRows.slice(i, i + 500).map(r => ({
          snapshot_date: r.snapshot_date, item_name: r.item_name, line_category: r.line_category,
          total_qty: r.total_qty, hq_qty: r.hq_qty, saeseoul_qty: r.saeseoul_qty, daejeon_qty: r.daejeon_qty
        }));
        const { error } = await sb.from("inventory_history").upsert(chunk, { onConflict: "snapshot_date,item_name" });
        if (error) { logTo(logId, "이력 업로드 오류: " + error.message); return; }
      }
    }

    const { data: existingCurrent } = await sb.from("inventory_current").select("snapshot_date").limit(1);
    const existingDate = existingCurrent && existingCurrent[0] ? existingCurrent[0].snapshot_date : null;
    if (existingDate && latest.date < existingDate) {
      logTo(logId, `건너뜀: 업로드된 파일의 최신 시트(${latest.date})가 현재 반영된 재고 기준일(${existingDate})보다 오래되었습니다. 현재고는 변경하지 않았습니다.`);
    } else {
      logTo(logId, `현재 재고(${latest.date}) 반영 중... (${currentRows.length}개 품목)`);
      const { error: delErr } = await sb.from("inventory_current").delete().neq("id", 0);
      if (delErr) { logTo(logId, "초기화 오류: " + delErr.message); return; }
      for (let i = 0; i < currentRows.length; i += 500) {
        const chunk = currentRows.slice(i, i + 500);
        const { error } = await sb.from("inventory_current").upsert(chunk, { onConflict: "item_name" });
        if (error) { logTo(logId, "현재고 업로드 오류: " + error.message); return; }
      }
    }
    logTo(logId, "완료.");
    toast("재고 데이터 업로드 완료", "success");
    await loadAllData(true);
  } catch (e) {
    logTo(logId, "오류: " + e.message);
  }
}

function parseInventorySheet(ws, snapshotDate) {
  if (!ws) return [];
  const arr = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  let headerIdx = -1;
  for (let i = 0; i < Math.min(arr.length, 8); i++) {
    if (arr[i] && arr[i][7] === "품목") { headerIdx = i; break; }
  }
  if (headerIdx === -1) return [];
  const rows = [];
  let lastLine = null;
  for (let i = headerIdx + 1; i < arr.length; i++) {
    const r = arr[i];
    if (!r) continue;
    const line = r[6] ? String(r[6]).trim() : null;
    if (line) lastLine = line;
    const item = r[7] ? String(r[7]).trim() : null;
    if (!item || item === "품목") continue;
    rows.push({
      snapshot_date: snapshotDate,
      line_category: classifyLineCategory(item, lastLine),
      item_name: item,
      total_qty: toNum(r[8]),
      hq_qty: toNum(r[9]),
      saeseoul_qty: toNum(r[10]),
      shipped_qty: toNum(r[11]),
      daejeon_qty: toNum(r[12]),
      received_date: excelDateToIso(r[13]),
      expiry_date: excelDateToIso(r[14]),
      production_qty: toNum(r[15])
    });
  }
  const seen = new Map();
  for (const r of rows) seen.set(r.item_name, r);
  return [...seen.values()];
}


// ==================== ERP 재고수불부 형식 (에이바이오) ====================
// 한 시트에 No/품번/품명/규격/재고단위/기초재고/입고/출고/기말재고/안전재고/가용재고... 가 있는 형식.
// 시트 이름(예: "12.17 재고")이나 파일 이름(예: "12.17_재고.xlsx")에서 기준일을 읽습니다.

const _LINE_CODE_RULES = (APP_CONFIG.codeLineRules || []).map(r => ({ re: new RegExp(r.pattern), line: r.line }));
function classifyLineByCode(code, itemName) {
  const g = (APP_CONFIG.inventoryWatchGroups || {})[code];
  if (g) return g;
  for (const r of _LINE_CODE_RULES) if (r.re.test(code || "")) return r.line;
  const byName = classifyLineCategory(itemName, null);
  return byName || "기타";
}

function cleanText(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/[\u00a0\u3000]/g, " ").replace(/\s+/g, " ").trim();
}

function inferSnapshotDate(...names) {
  const today = new Date();
  for (const raw of names) {
    const n = String(raw || "");
    let m = n.match(/(20\d{2})[.\-_\/](\d{1,2})[.\-_\/](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = n.match(/(?:^|[^\d])(\d{2})\.(\d{1,2})\.(\d{1,2})(?!\d)/);
    if (m) return `20${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = n.match(/(?:^|[^\d])(\d{1,2})[.\-_\/](\d{1,2})(?!\d)/);
    if (m) {
      const mo = parseInt(m[1], 10), d = parseInt(m[2], 10);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        let y = today.getFullYear();
        const cand = new Date(y, mo - 1, d);
        if (cand.getTime() - today.getTime() > 7 * 864e5) y -= 1; // 미래 날짜면 작년으로
        return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }
  return null;
}

function parseErpInventoryWorkbook(wb, fileName) {
  const skipRe = APP_CONFIG.inventorySkipCodePattern ? new RegExp(APP_CONFIG.inventorySkipCodePattern) : null;
  const includeRe = APP_CONFIG.inventoryIncludeCodePattern ? new RegExp(APP_CONFIG.inventoryIncludeCodePattern) : null;
  const watchSet = new Set(APP_CONFIG.inventoryWatchCodes || []);
  for (const sheetName of wb.SheetNames) {
    const arr = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null });
    let hIdx = -1, col = {};
    for (let i = 0; i < Math.min(arr.length, 15); i++) {
      const hdr = (arr[i] || []).map(cleanText);
      if (hdr.includes("품번") && hdr.includes("품명") && (hdr.includes("기말재고") || hdr.includes("합계"))) {
        hIdx = i;
        hdr.forEach((h, j) => { if (h && col[h] === undefined) col[h] = j; });
        break;
      }
    }
    if (hIdx === -1) continue;
    const snapshotDate = inferSnapshotDate(sheetName, fileName) || fmtDate(new Date());
    const get = (r, name) => col[name] === undefined ? null : r[col[name]];
    const raw = [];
    let skipped = 0, dormant = 0, excluded = 0;
    for (let i = hIdx + 1; i < arr.length; i++) {
      const r = arr[i];
      if (!r) continue;
      const code = cleanText(get(r, "품번"));
      const name = cleanText(get(r, "품명"));
      if (!code || !name) { skipped++; continue; }
      if (skipRe && skipRe.test(code)) { skipped++; continue; }
      if (watchSet.size) { if (!watchSet.has(code)) { excluded++; continue; } }
      else if (includeRe && !includeRe.test(code)) { excluded++; continue; }
      const opening = toNum(get(r, "기초재고")) || 0;
      const inQ = toNum(get(r, "입고")) || 0;
      const outQ = toNum(get(r, "출고")) || 0;
      // 기말재고 열이 없는 창고별 재고현황(합계 열) 형식도 지원
      const closing = toNum(get(r, col["기말재고"] !== undefined ? "기말재고" : "합계")) || 0;
      if (!watchSet.size && APP_CONFIG.inventorySkipDormant && !opening && !inQ && !outQ && !closing) { dormant++; continue; }
      raw.push({
        code, name, spec: cleanText(get(r, "규격")) || null, unit: cleanText(get(r, "재고단위")).toUpperCase() || null,
        opening, inQ, outQ, closing, safety: toNum(get(r, "안전재고"))
      });
    }
    // 같은 품명이 여러 품번에 있으면 "품명 (품번)"으로 구분
    const nameCount = new Map();
    for (const x of raw) nameCount.set(x.name, (nameCount.get(x.name) || 0) + 1);
    const rows = raw.map(x => {
      const itemName = nameCount.get(x.name) > 1 ? `${x.name} (${x.code})` : x.name;
      return {
        snapshot_date: snapshotDate,
        line_category: classifyLineByCode(x.code, x.name),
        item_name: itemName,
        item_code: x.code, spec: x.spec, unit: x.unit,
        opening_qty: x.opening, in_qty: x.inQ, out_qty: x.outQ,
        total_qty: x.closing, hq_qty: x.closing, saeseoul_qty: null, daejeon_qty: null,
        shipped_qty: null, received_date: null, expiry_date: null, production_qty: null,
        _safety: x.safety
      };
    });
    return { sheetName, snapshotDate, rows, skipped, dormant, excluded, dupNames: [...nameCount.values()].filter(c => c > 1).length };
  }
  return null;
}

async function handleErpInventoryUpload(file, logId) {
  document.getElementById(logId).textContent = "";
  logTo(logId, `파일 읽는 중: ${file.name}`);
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const parsed = parseErpInventoryWorkbook(wb, file.name);
    if (!parsed) { logTo(logId, "오류: '품번 / 품명 / 기말재고(또는 합계)' 헤더가 있는 시트를 찾을 수 없습니다."); return; }
    const { sheetName, snapshotDate, rows } = parsed;
    logTo(logId, `시트 '${sheetName}' · 기준일 ${snapshotDate}`);
    logTo(logId, `품목 ${rows.length}개 반영 (${parsed.excluded ? `대상 외 품번 ${parsed.excluded}개, ` : ""}비재고·합계행 ${parsed.skipped}개, 움직임 없는 품목 ${parsed.dormant}개 제외${parsed.dupNames ? `, 품명 중복 ${parsed.dupNames}건은 품번을 붙여 구분` : ""})`);
    if (!rows.length) { logTo(logId, "반영할 품목이 없습니다."); return; }

    const clean = rows.map(({ _safety, ...r }) => r);

    logTo(logId, "재고 이력 저장 중...");
    for (let i = 0; i < clean.length; i += 500) {
      const chunk = clean.slice(i, i + 500).map(r => ({
        snapshot_date: r.snapshot_date, item_name: r.item_name, line_category: r.line_category,
        total_qty: r.total_qty, hq_qty: r.hq_qty, saeseoul_qty: null, daejeon_qty: null
      }));
      const { error } = await sb.from("inventory_history").upsert(chunk, { onConflict: "snapshot_date,item_name" });
      if (error) { logTo(logId, "이력 업로드 오류: " + error.message); return; }
    }

    const { data: existingCurrent } = await sb.from("inventory_current").select("snapshot_date").limit(1);
    const existingDate = existingCurrent && existingCurrent[0] ? existingCurrent[0].snapshot_date : null;
    if (existingDate && snapshotDate < existingDate) {
      logTo(logId, `현재고는 그대로 둡니다: 파일 기준일(${snapshotDate})이 지금 반영된 기준일(${existingDate})보다 이전입니다. (이력에는 저장됨)`);
    } else {
      logTo(logId, `현재 재고(${snapshotDate}) 반영 중...`);
      const { error: delErr } = await sb.from("inventory_current").delete().neq("id", 0);
      if (delErr) { logTo(logId, "초기화 오류: " + delErr.message); return; }
      for (let i = 0; i < clean.length; i += 500) {
        const { error } = await sb.from("inventory_current").upsert(clean.slice(i, i + 500), { onConflict: "item_name" });
        if (error) { logTo(logId, "현재고 업로드 오류: " + error.message); return; }
      }
    }

    // 엑셀에 안전재고가 있으면 품목 설정에 채워 넣음 (이미 설정한 품목은 건드리지 않음)
    const safety = rows.filter(r => Number(r._safety) > 0).map(r => ({ item_name: r.item_name, safety_stock: Number(r._safety) }));
    if (safety.length) {
      const { error } = await sb.from("item_settings").upsert(safety, { onConflict: "item_name", ignoreDuplicates: true });
      if (!error) logTo(logId, `안전재고 ${safety.length}개 품목을 품목 설정에 반영했습니다. (기존 설정 유지)`);
    }
    logTo(logId, "완료.");
    toast("재고 데이터 업로드 완료", "success");
    await loadAllData(true);
  } catch (e) {
    logTo(logId, "오류: " + e.message);
  }
}


// ==================== ERP 매출마감현황 형식 (에이바이오) ====================
// '매출처별 매출현황' 시트(본부 / 매출처 / 구분 열)가 있으면 거래처별 구분(수출 · 병·의원 · 국내)을 읽어 둡니다.
function readSalesGroupMap(wb) {
  const map = new Map();
  for (const sheetName of wb.SheetNames) {
    const arr = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
    for (let i = 0; i < Math.min(arr.length, 10); i++) {
      const hdr = (arr[i] || []).map(cleanText);
      const cCust = hdr.indexOf("매출처"), cGrp = hdr.indexOf("구분"), cDiv = hdr.indexOf("본부");
      if (cCust === -1 || cGrp === -1) continue;
      for (let j = i + 1; j < arr.length; j++) {
        const r = arr[j] || [];
        const name = cleanText(r[cCust]), grp = cleanText(r[cGrp]);
        if (!name || !grp) continue;
        const div = cDiv === -1 ? "" : cleanText(r[cDiv]);
        map.set(`${/^\d+본부$/.test(div) ? div : "-"}|${name}`, grp);
        if (!map.has(`*|${name}`)) map.set(`*|${name}`, grp);
      }
      break;
    }
  }
  return map;
}

function parseErpSalesWorkbook(wb) {
  const groupMap = readSalesGroupMap(wb);
  for (const sheetName of wb.SheetNames) {
    const arr = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true });
    let hIdx = -1, col = {};
    for (let i = 0; i < Math.min(arr.length, 10); i++) {
      const hdr = (arr[i] || []).map(cleanText);
      if (hdr.includes("마감일자") && hdr.includes("고객") && hdr.includes("공급가")) {
        hIdx = i; hdr.forEach((h, j) => { if (h && col[h] === undefined) col[h] = j; }); break;
      }
    }
    if (hIdx === -1) continue;
    const get = (r, n) => col[n] === undefined ? null : r[col[n]];
    const rows = [];
    let skipped = 0;
    for (let i = hIdx + 1; i < arr.length; i++) {
      const r = arr[i];
      if (!r) continue;
      const date = excelDateToIso(get(r, "마감일자"));
      const itemName = cleanText(get(r, "품명"));
      if (!date || !itemName) { skipped++; continue; }
      const custRaw = cleanText(get(r, "고객"));
      const m = custRaw.match(/^(\d+본부)_\s*(.*)$/);
      const closingNo = cleanText(get(r, "마감번호"));
      const seq = toNum(get(r, "순번")) || 0;
      const supply = toNum(get(r, "공급가")) || 0;
      const notes = [cleanText(get(r, "비고(건)")), cleanText(get(r, "비고(내역)"))].filter(Boolean).join(" / ");
      rows.push({
        sale_date: date, seq,
        closing_no: closingNo || null,
        row_key: closingNo ? `${closingNo}#${seq}` : `ERP#${date}#${itemName}#${i}`,
        division: m ? m[1] : null,
        customer: (m ? m[2] : custRaw) || "(미지정)",
        customer_raw: custRaw || null,
        manager: cleanText(get(r, "담당자")) || null,
        item_code: cleanText(get(r, "품번")) || null,
        item_name: itemName,
        spec: cleanText(get(r, "규격")) || null,
        unit: cleanText(get(r, "관리단위")) || null,
        qty: toNum(get(r, "마감수량")),
        unit_price: toNum(get(r, "단가")),
        supply_amount: supply,
        vat: toNum(get(r, "부가세")) || 0,
        amount_with_vat: toNum(get(r, "합계")),
        total_amount: supply,                 // 매출 분석은 공급가(부가세 제외) 기준
        fx_currency: cleanText(get(r, "환종")) || null,
        fx_amount: toNum(get(r, "외화금액")),
        trade_type: cleanText(get(r, "거래구분")) || null,
        account_type: cleanText(get(r, "계정구분")) || null,
        note: notes || null,
        sales_group: groupMap.get(`${m ? m[1] : "-"}|${(m ? m[2] : custRaw)}`) || groupMap.get(`*|${(m ? m[2] : custRaw)}`) || null
      });
    }
    return { sheetName, rows, skipped, grouped: rows.filter(r => r.sales_group).length };
  }
  return null;
}

async function handleErpSalesUpload(file, logId) {
  document.getElementById(logId).textContent = "";
  logTo(logId, `파일 읽는 중: ${file.name}`);
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const parsed = parseErpSalesWorkbook(wb);
    if (!parsed) { logTo(logId, "오류: '마감일자 / 고객 / 공급가' 헤더를 찾을 수 없습니다."); return; }
    const { rows } = parsed;
    if (!rows.length) { logTo(logId, "반영할 매출이 없습니다."); return; }
    const dates = rows.map(r => r.sale_date).sort();
    const start = dates[0], end = dates[dates.length - 1];
    const total = rows.reduce((a, r) => a + (r.supply_amount || 0), 0);
    logTo(logId, `${fmtNum(rows.length)}건 · ${start} ~ ${end} · 공급가 합계 ${fmtWon(total)} (합계행 등 ${parsed.skipped}행 제외)`);
    if (parsed.grouped) logTo(logId, `매출처별 구분(수출 · 병·의원 · 국내) 적용: ${fmtNum(parsed.grouped)}건 — 해외 = 수출, 국내 = 병·의원 + 국내`);
    logTo(logId, `기존 ${start} ~ ${end} 매출을 이 파일로 교체합니다...`);
    const { error: delErr } = await sb.from("sales").delete().gte("sale_date", start).lte("sale_date", end);
    if (delErr) { logTo(logId, "기존 데이터 정리 오류: " + delErr.message); return; }
    let done = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { error } = await sb.from("sales").upsert(chunk, { onConflict: "row_key" });
      if (error) { logTo(logId, `업로드 오류 (${i}건째): ${error.message}`); return; }
      done += chunk.length;
      logTo(logId, `진행: ${fmtNum(done)} / ${fmtNum(rows.length)}`);
    }
    logTo(logId, "완료.");
    toast("매출 데이터 업로드 완료", "success");
    await loadAllData(true);
  } catch (e) {
    logTo(logId, "오류: " + e.message);
  }
}
