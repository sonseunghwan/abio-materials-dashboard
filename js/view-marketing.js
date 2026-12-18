// ==================== 마케팅 자료 (OneDrive / SharePoint 폴더) ====================
// 회사 Microsoft 365 계정으로 로그인 → Microsoft Graph로 지정 폴더를 실시간 조회합니다.
// 파일은 OneDrive에 그대로 있고, 대시보드는 목록·검색·미리보기·열기만 합니다.

const MKT = {
  cfg: APP_CONFIG.marketingDrive || {},
  msal: null,
  account: null,
  root: null,          // { driveId, id, name, webUrl }
  stack: [],           // 탐색 중인 폴더 경로 [{id, name}]
  cache: new Map(),    // folderId -> children
  index: null,         // 전체 하위 파일 목록 (검색·최근 업데이트용)
  indexing: null,
  view: "list",        // list | gallery
  tab: "browse",       // browse | recent | search
  query: "",
  sortKey: "name",
  sortDir: "asc"
};
const GRAPH = "https://graph.microsoft.com/v1.0";
const MKT_SCOPES = ["Files.Read.All", "Sites.Read.All"];

function mktConfigured() { return !!MKT.cfg.msClientId; }

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("스크립트를 불러오지 못했습니다: " + src));
    document.head.appendChild(s);
  });
}

async function mktInitMsal() {
  if (MKT.msal) return MKT.msal;
  if (!window.msal) await loadScriptOnce("https://cdn.jsdelivr.net/npm/@azure/msal-browser@3.30.0/lib/msal-browser.min.js");
  const base = location.origin + location.pathname.replace(/[^/]*$/, "");
  const pca = new msal.PublicClientApplication({
    auth: {
      clientId: MKT.cfg.msClientId,
      authority: "https://login.microsoftonline.com/" + (MKT.cfg.msTenantId || "organizations"),
      redirectUri: base + "auth-redirect.html"
    },
    cache: { cacheLocation: "localStorage" }
  });
  await pca.initialize();
  MKT.msal = pca;
  MKT.account = pca.getAllAccounts()[0] || null;
  return pca;
}

async function mktLogin() {
  const pca = await mktInitMsal();
  const res = await pca.loginPopup({ scopes: MKT_SCOPES, prompt: "select_account" });
  MKT.account = res.account;
}

async function mktLogout() {
  const pca = await mktInitMsal();
  const acc = MKT.account;
  MKT.account = null; MKT.root = null; MKT.stack = []; MKT.cache.clear(); MKT.index = null;
  if (acc) await pca.logoutPopup({ account: acc }).catch(() => {});
}

async function mktToken() {
  const pca = await mktInitMsal();
  if (!MKT.account) throw new Error("LOGIN_REQUIRED");
  try {
    const r = await pca.acquireTokenSilent({ scopes: MKT_SCOPES, account: MKT.account });
    return r.accessToken;
  } catch (e) {
    const r = await pca.acquireTokenPopup({ scopes: MKT_SCOPES, account: MKT.account });
    return r.accessToken;
  }
}

async function gget(pathOrUrl) {
  const token = await mktToken();
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : GRAPH + pathOrUrl;
  const res = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || ("Graph 요청 실패 (" + res.status + ")"));
    err.status = res.status;
    throw err;
  }
  return json;
}

async function ggetAll(path) {
  let out = [], url = path;
  while (url) {
    const j = await gget(url);
    out = out.concat(j.value || []);
    url = j["@odata.nextLink"] || null;
  }
  return out;
}

function encodeShareUrl(url) {
  const b64 = btoa(unescape(encodeURIComponent(url))).replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
  return "u!" + b64;
}

// "https://xxx-my.sharepoint.com/shared?id=/personal/<user>/Documents/<path>" 같은 주소를 해석
function parseSharePointFolderUrl(raw) {
  try {
    const u = new URL(raw);
    let id = u.searchParams.get("id");
    if (!id) {
      const m = decodeURIComponent(u.pathname).match(/(\/personal\/[^/]+\/Documents\/.+)$/);
      if (m) id = m[1];
    }
    if (!id) return null;
    const m = id.match(/^\/(personal|sites)\/([^/]+)\/([^/]+)(\/.*)?$/);
    if (!m) return null;
    return { host: u.host, sitePath: `/${m[1]}/${m[2]}`, library: m[3], path: m[4] || "/", owner: m[2] };
  } catch (e) { return null; }
}

function encodeDrivePath(p) {
  return p.split("/").map(seg => encodeURIComponent(seg)).join("/");
}

async function mktResolveRoot() {
  if (MKT.root) return MKT.root;
  const tries = [];
  if (MKT.cfg.sharingLink) tries.push(["공유 링크", () => gget(`/shares/${encodeShareUrl(MKT.cfg.sharingLink)}/driveItem`)]);
  const parsed = MKT.cfg.folderUrl ? parseSharePointFolderUrl(MKT.cfg.folderUrl) : null;
  if (parsed) {
    tries.push(["사이트 경로", async () => {
      const drive = await gget(`/sites/${parsed.host}:${parsed.sitePath}:/drive`);
      return gget(`/drives/${drive.id}/root:${encodeDrivePath(parsed.path)}`);
    }]);
  }
  if (MKT.cfg.folderUrl) tries.push(["폴더 주소", () => gget(`/shares/${encodeShareUrl(MKT.cfg.folderUrl)}/driveItem`)]);
  const errors = [];
  for (const [label, fn] of tries) {
    try {
      const item = await fn();
      MKT.root = { driveId: item.parentReference?.driveId, id: item.id, name: item.name, webUrl: item.webUrl };
      MKT.stack = [{ id: item.id, name: item.name }];
      return MKT.root;
    } catch (e) {
      errors.push(`${label}: ${e.message}`);
    }
  }
  const err = new Error("폴더에 접근하지 못했습니다.\n" + errors.join("\n"));
  err.detail = errors;
  throw err;
}

async function mktChildren(folderId, force = false) {
  if (!force && MKT.cache.has(folderId)) return MKT.cache.get(folderId);
  const items = await ggetAll(`/drives/${MKT.root.driveId}/items/${folderId}/children?$top=200&$expand=thumbnails`);
  MKT.cache.set(folderId, items);
  return items;
}

// 전체 하위 폴더를 훑어서 파일 목록을 만든다 (검색 · 최근 업데이트용)
async function mktBuildIndex(onProgress) {
  if (MKT.index) return MKT.index;
  if (MKT.indexing) return MKT.indexing;
  MKT.indexing = (async () => {
    const files = [];
    const queue = [{ id: MKT.root.id, path: [] }];
    let scanned = 0;
    const MAX_FOLDERS = 400;
    while (queue.length && scanned < MAX_FOLDERS) {
      const batch = queue.splice(0, 4);
      const results = await Promise.all(batch.map(f => mktChildren(f.id).then(items => ({ f, items }))));
      for (const { f, items } of results) {
        scanned++;
        for (const it of items) {
          if (it.folder) queue.push({ id: it.id, path: [...f.path, { id: it.id, name: it.name }] });
          else files.push({ ...it, _path: f.path });
        }
      }
      onProgress && onProgress(scanned, files.length);
    }
    MKT.index = { files, scanned, truncated: queue.length > 0, builtAt: new Date() };
    MKT.indexing = null;
    return MKT.index;
  })();
  return MKT.indexing;
}

// ---------- 표시 도우미 ----------
function fmtBytes(n) {
  if (n === null || n === undefined) return "-";
  if (n < 1024) return n + " B";
  if (n < 1024 ** 2) return (n / 1024).toFixed(0) + " KB";
  if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(1) + " MB";
  return (n / 1024 ** 3).toFixed(2) + " GB";
}
function fmtDateTime(s) {
  if (!s) return "-";
  const d = new Date(s);
  return d.toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
}
function fileIcon(it) {
  if (it.folder) return "📁";
  const ext = (it.name.split(".").pop() || "").toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "heic", "bmp", "svg"].includes(ext)) return "🖼";
  if (["mp4", "mov", "avi", "mkv", "webm"].includes(ext)) return "🎬";
  if (["pdf"].includes(ext)) return "📕";
  if (["ppt", "pptx"].includes(ext)) return "📙";
  if (["xls", "xlsx", "csv"].includes(ext)) return "📗";
  if (["doc", "docx", "hwp", "hwpx", "txt"].includes(ext)) return "📘";
  if (["ai", "psd", "indd", "eps"].includes(ext)) return "🎨";
  if (["zip", "7z", "rar"].includes(ext)) return "🗜";
  return "📄";
}
function thumbUrl(it) {
  const t = it.thumbnails && it.thumbnails[0];
  return t ? (t.large?.url || t.medium?.url || t.small?.url) : null;
}
function isRecent(s, days = 7) { return s && (Date.now() - new Date(s).getTime()) < days * 864e5; }

// ---------- 렌더링 ----------
function renderMarketing(container) {
  const label = MKT.cfg.menuLabel || "마케팅 자료";
  const openLink = MKT.root?.webUrl || MKT.cfg.sharingLink || MKT.cfg.folderUrl;
  container.innerHTML = `
    <div class="page-lede">
      <div>
        <div class="page-lede-eyebrow">A-BIO MATERIALS MARKETING</div>
        <div class="page-lede-title">🗂 ${escapeHtml(label)}</div>
        <div class="page-lede-sub">OneDrive 마케팅 공유 폴더 · 원본은 OneDrive에 있고 여기서는 실시간으로 조회합니다</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap" id="mktHeaderActions">
        ${openLink ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(openLink)}" target="_blank" rel="noopener">↗ OneDrive에서 열기</a>` : ""}
      </div>
    </div>
    <div id="mktBody"><div class="loading-block">불러오는 중...</div></div>
  `;
  const body = document.getElementById("mktBody");

  if (!mktConfigured()) {
    body.innerHTML = `
      <div class="card card-pad">
        <div class="chart-card-title">Microsoft 365 연결이 아직 설정되지 않았습니다</div>
        <div class="text-mute" style="font-size:13px;line-height:1.7;margin-top:8px">
          관리자가 Azure에 앱을 한 번 등록하고 <code>js/config.js</code>의 <code>marketingDrive.msClientId</code>를 채우면,
          이 화면에서 회사 계정으로 로그인해 폴더와 파일을 바로 보고 검색할 수 있습니다. (README의 '마케팅 자료 연결' 참고)<br>
          그 전까지는 위의 <b>OneDrive에서 열기</b> 버튼으로 폴더를 열 수 있습니다.
        </div>
      </div>`;
    return;
  }

  (async () => {
    try {
      await mktInitMsal();
      if (!MKT.account) return renderMktLogin(body);
      renderMktAccountChip();
      await mktResolveRoot();
      const a = container.querySelector('#mktHeaderActions a');
      if (a && MKT.root.webUrl) a.href = MKT.root.webUrl;
      renderMktMain(body);
    } catch (e) {
      if (e.message === "LOGIN_REQUIRED") return renderMktLogin(body);
      renderMktError(body, e);
    }
  })();
}

function renderMktAccountChip() {
  const box = document.getElementById("mktHeaderActions");
  if (!box || box.querySelector(".mkt-acc")) return;
  const span = document.createElement("span");
  span.className = "mkt-acc text-faint";
  span.style.fontSize = "12px";
  span.innerHTML = `${escapeHtml(MKT.account?.username || "")} · <a href="#" id="mktLogoutLink" class="text-mute" style="text-decoration:underline">로그아웃</a>`;
  box.prepend(span);
  span.querySelector("#mktLogoutLink").addEventListener("click", async (e) => {
    e.preventDefault();
    await mktLogout();
    renderMarketing(document.getElementById("viewContainer"));
  });
}

function renderMktLogin(body) {
  body.innerHTML = `
    <div class="card card-pad" style="text-align:center;padding:40px 20px">
      <div style="font-size:34px">🔐</div>
      <div class="chart-card-title" style="margin-top:8px">회사 Microsoft 계정으로 로그인해주세요</div>
      <div class="text-mute" style="font-size:12.5px;margin:6px 0 18px">OneDrive 폴더 권한이 있는 계정만 파일을 볼 수 있습니다. 대시보드 로그인과는 별도입니다.</div>
      <button class="btn btn-primary" id="mktLoginBtn">Microsoft 계정으로 로그인</button>
      <div class="modal-error" id="mktLoginErr" style="margin-top:10px"></div>
    </div>`;
  document.getElementById("mktLoginBtn").addEventListener("click", async () => {
    const btn = document.getElementById("mktLoginBtn");
    btn.disabled = true; btn.textContent = "로그인 중...";
    try {
      await mktLogin();
      renderMarketing(document.getElementById("viewContainer"));
    } catch (e) {
      document.getElementById("mktLoginErr").textContent = e.errorCode === "user_cancelled" ? "로그인이 취소되었습니다." : (e.message || "로그인 실패");
      btn.disabled = false; btn.textContent = "Microsoft 계정으로 로그인";
    }
  });
}

function renderMktError(body, e) {
  body.innerHTML = `
    <div class="card card-pad">
      <div class="chart-card-title" style="color:var(--red)">폴더를 불러오지 못했습니다</div>
      <div class="text-mute" style="font-size:12.5px;line-height:1.7;margin-top:8px;white-space:pre-wrap">${escapeHtml(e.message || String(e))}</div>
      <div class="text-faint" style="font-size:12px;margin-top:10px">로그인한 계정에 이 폴더 권한이 있는지 확인해주세요. 계속 안 되면 OneDrive에서 폴더 '링크 복사'로 받은 주소를 config.js의 sharingLink에 넣어주세요.</div>
      <div style="margin-top:14px;display:flex;gap:8px">
        <button class="btn btn-ghost btn-sm" id="mktRetry">다시 시도</button>
        <button class="btn btn-ghost btn-sm" id="mktSwitch">다른 계정으로 로그인</button>
      </div>
    </div>`;
  document.getElementById("mktRetry").addEventListener("click", () => { MKT.root = null; renderMarketing(document.getElementById("viewContainer")); });
  document.getElementById("mktSwitch").addEventListener("click", async () => {
    await mktLogout();
    renderMarketing(document.getElementById("viewContainer"));
  });
}

function renderMktMain(body) {
  body.innerHTML = `
    <div class="kpi-band" id="mktKpis"></div>
    <div class="filter-bar" style="margin-top:14px">
      <div class="pill-group" id="mktTabs">
        <button class="chip-btn" data-tab="browse">📁 폴더 탐색</button>
        <button class="chip-btn" data-tab="recent">🕘 최근 업데이트</button>
      </div>
      <div class="filter-spacer"></div>
      <input type="text" id="mktSearch" class="search-input" style="width:240px" placeholder="전체 폴더에서 파일명 검색..." value="${escapeHtml(MKT.query)}">
      <div class="pill-group" id="mktViewToggle">
        <button class="chip-btn" data-view="list" title="목록">☰ 목록</button>
        <button class="chip-btn" data-view="gallery" title="갤러리">▦ 갤러리</button>
      </div>
      <button class="btn btn-ghost btn-sm" id="mktRefresh">↻ 새로고침</button>
    </div>
    <div id="mktCrumbs" class="mkt-crumbs"></div>
    <div id="mktContent"><div class="loading-block">불러오는 중...</div></div>
  `;
  const syncChips = () => {
    body.querySelectorAll("#mktTabs .chip-btn").forEach(b => b.classList.toggle("active", MKT.tab === b.dataset.tab));
    body.querySelectorAll("#mktViewToggle .chip-btn").forEach(b => b.classList.toggle("active", MKT.view === b.dataset.view));
  };
  body.querySelectorAll("#mktTabs .chip-btn").forEach(b => b.addEventListener("click", () => {
    MKT.tab = b.dataset.tab; MKT.query = ""; document.getElementById("mktSearch").value = "";
    syncChips(); mktRenderContent();
  }));
  body.querySelectorAll("#mktViewToggle .chip-btn").forEach(b => b.addEventListener("click", () => {
    MKT.view = b.dataset.view; syncChips(); mktRenderContent();
  }));
  let t = null;
  document.getElementById("mktSearch").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      MKT.query = e.target.value.trim();
      MKT.tab = MKT.query ? "search" : (MKT.tab === "search" ? "browse" : MKT.tab);
      syncChips(); mktRenderContent();
    }, 250);
  });
  document.getElementById("mktRefresh").addEventListener("click", () => {
    MKT.cache.clear(); MKT.index = null;
    mktRenderContent();
  });
  syncChips();
  mktRenderContent();
}

async function mktRenderContent() {
  const content = document.getElementById("mktContent");
  const crumbs = document.getElementById("mktCrumbs");
  if (!content) return;
  content.innerHTML = '<div class="loading-block">불러오는 중...</div>';
  try {
    if (MKT.tab === "browse") {
      const cur = MKT.stack[MKT.stack.length - 1];
      crumbs.innerHTML = MKT.stack.map((s, i) => i === MKT.stack.length - 1
        ? `<span class="mkt-crumb-cur">${escapeHtml(s.name)}</span>`
        : `<a href="#" class="mkt-crumb" data-i="${i}">${escapeHtml(s.name)}</a>`).join('<span class="mkt-crumb-sep">›</span>');
      crumbs.querySelectorAll(".mkt-crumb").forEach(a => a.addEventListener("click", (e) => {
        e.preventDefault(); MKT.stack = MKT.stack.slice(0, Number(a.dataset.i) + 1); mktRenderContent();
      }));
      const items = await mktChildren(cur.id);
      mktRenderKpis(items, "현재 폴더");
      mktRenderItems(content, items, { showPath: false });
    } else {
      crumbs.innerHTML = "";
      const idx = await mktBuildIndex((folders, files) => {
        content.innerHTML = `<div class="loading-block">전체 폴더 훑는 중... 폴더 ${fmtNum(folders)}개 · 파일 ${fmtNum(files)}개</div>`;
      });
      let files = idx.files;
      let note = `전체 하위 폴더 ${fmtNum(idx.scanned)}개 · 파일 ${fmtNum(files.length)}개 기준${idx.truncated ? " (폴더가 많아 일부만 조회됨)" : ""}`;
      if (MKT.tab === "search") {
        const q = MKT.query.toLowerCase();
        files = files.filter(f => f.name.toLowerCase().includes(q) || f._path.some(p => p.name.toLowerCase().includes(q)));
        crumbs.innerHTML = `<span class="text-mute">'${escapeHtml(MKT.query)}' 검색 결과 ${fmtNum(files.length)}개</span> <span class="text-faint">· ${note}</span>`;
        files = files.slice().sort((a, b) => (b.lastModifiedDateTime || "").localeCompare(a.lastModifiedDateTime || "")).slice(0, 300);
      } else {
        crumbs.innerHTML = `<span class="text-mute">최근 수정된 파일 순</span> <span class="text-faint">· ${note}</span>`;
        files = files.slice().sort((a, b) => (b.lastModifiedDateTime || "").localeCompare(a.lastModifiedDateTime || "")).slice(0, 100);
      }
      mktRenderKpis(idx.files, "전체");
      mktRenderItems(content, files, { showPath: true, presorted: true });
    }
  } catch (e) {
    if (e.message === "LOGIN_REQUIRED") return renderMarketing(document.getElementById("viewContainer"));
    content.innerHTML = `<div class="empty-note">불러오기 실패: ${escapeHtml(e.message)}</div>`;
  }
}

function mktRenderKpis(items, scopeLabel) {
  const el = document.getElementById("mktKpis");
  if (!el) return;
  const folders = items.filter(i => i.folder).length;
  const files = items.filter(i => !i.folder);
  const recent = files.filter(f => isRecent(f.lastModifiedDateTime, 7)).length;
  const size = files.reduce((a, f) => a + (f.size || 0), 0);
  const latest = files.map(f => f.lastModifiedDateTime).filter(Boolean).sort().pop();
  el.innerHTML = `
    <div class="kpi-band-item"><div class="kpi-label">${scopeLabel} 파일</div><div class="kpi-value kpi-value-hero">${fmtNum(files.length)}개</div><div class="kpi-sub">${folders ? `하위 폴더 ${fmtNum(folders)}개` : "&nbsp;"}</div></div>
    <div class="kpi-band-item"><div class="kpi-label">최근 7일 변경</div><div class="kpi-value" style="${recent ? "color:var(--brand)" : ""}">${fmtNum(recent)}개</div><div class="kpi-sub">${scopeLabel} 기준</div></div>
    <div class="kpi-band-item"><div class="kpi-label">마지막 업데이트</div><div class="kpi-value" style="font-size:20px">${latest ? fmtDateTime(latest).slice(0, 12) : "-"}</div><div class="kpi-sub">${latest ? fmtDateTime(latest).slice(13) : "&nbsp;"}</div></div>
    <div class="kpi-band-item"><div class="kpi-label">용량</div><div class="kpi-value">${fmtBytes(size)}</div><div class="kpi-sub">${scopeLabel} 파일 합계</div></div>
  `;
}

function mktSortItems(items) {
  const dir = MKT.sortDir === "asc" ? 1 : -1;
  return items.slice().sort((a, b) => {
    if (!!a.folder !== !!b.folder) return a.folder ? -1 : 1;
    let av, bv;
    if (MKT.sortKey === "modified") { av = a.lastModifiedDateTime || ""; bv = b.lastModifiedDateTime || ""; return av.localeCompare(bv) * dir; }
    if (MKT.sortKey === "size") { return ((a.size || 0) - (b.size || 0)) * dir; }
    return a.name.localeCompare(b.name, "ko", { numeric: true }) * dir;
  });
}

function mktOpenFolder(it, path) {
  MKT.tab = "browse"; MKT.query = "";
  const s = document.getElementById("mktSearch"); if (s) s.value = "";
  document.querySelectorAll("#mktTabs .chip-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === "browse"));
  if (path) MKT.stack = [MKT.stack[0], ...path];
  else MKT.stack.push({ id: it.id, name: it.name });
  mktRenderContent();
}

function mktRenderItems(content, items, opts) {
  if (!items.length) { content.innerHTML = '<div class="card"><div class="empty-note">파일이 없습니다</div></div>'; return; }
  const rows = opts.presorted ? items : mktSortItems(items);
  const pathText = (it) => it._path ? (it._path.length ? it._path.map(p => p.name).join(" / ") : "(최상위 폴더)") : "";

  if (MKT.view === "gallery") {
    content.innerHTML = `<div class="mkt-gallery">${rows.map((it, i) => {
      const th = thumbUrl(it);
      return `<div class="mkt-tile" data-i="${i}" title="${escapeHtml(it.name)}">
        <div class="mkt-tile-thumb">${th ? `<img src="${escapeHtml(th)}" loading="lazy" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${fileIcon(it)}'}))">` : `<span>${fileIcon(it)}</span>`}</div>
        <div class="mkt-tile-name">${escapeHtml(it.name)}</div>
        <div class="mkt-tile-meta">${it.folder ? `항목 ${fmtNum(it.folder.childCount)}개` : fmtDateTime(it.lastModifiedDateTime).slice(0, 12)}${isRecent(it.lastModifiedDateTime) ? ' <span class="tag tag-green" style="padding:1px 6px;font-size:10px">NEW</span>' : ""}</div>
      </div>`;
    }).join("")}</div>`;
    content.querySelectorAll(".mkt-tile").forEach(el => el.addEventListener("click", () => mktActivate(rows[Number(el.dataset.i)])));
    return;
  }

  const th = (label, key, cls = "") => `<th data-key="${key}"${cls ? ` class="${cls}"` : ""}>${label}${!opts.presorted && MKT.sortKey === key ? (MKT.sortDir === "asc" ? " ▲" : " ▼") : ""}</th>`;
  content.innerHTML = `
    <div class="card"><div class="table-wrap">
      <table class="data-table">
        <thead><tr>${th("이름", "name")}${opts.showPath ? "<th>위치</th>" : ""}${th("수정한 날짜", "modified")}<th>수정한 사람</th>${th("크기", "size", "num")}<th></th></tr></thead>
        <tbody>${rows.map((it, i) => `
          <tr>
            <td style="min-width:260px;white-space:normal"><a href="#" class="mkt-name" data-i="${i}">${fileIcon(it)} ${escapeHtml(it.name)}</a>${isRecent(it.lastModifiedDateTime) ? ' <span class="tag tag-green" style="padding:1px 6px;font-size:10px">NEW</span>' : ""}</td>
            ${opts.showPath ? `<td class="text-faint" style="font-size:12px;white-space:normal;min-width:180px"><a href="#" class="mkt-path" data-i="${i}" style="color:inherit">${escapeHtml(pathText(it))}</a></td>` : ""}
            <td style="white-space:nowrap">${fmtDateTime(it.lastModifiedDateTime)}</td>
            <td class="text-mute" style="white-space:nowrap">${escapeHtml(it.lastModifiedBy?.user?.displayName || "-")}</td>
            <td class="num">${it.folder ? `${fmtNum(it.folder.childCount)}개 항목` : fmtBytes(it.size)}</td>
            <td style="white-space:nowrap">${it.folder ? "" : `
              <a class="btn btn-ghost btn-sm" href="${escapeHtml(it.webUrl)}" target="_blank" rel="noopener">열기</a>
              ${it["@microsoft.graph.downloadUrl"] ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(it["@microsoft.graph.downloadUrl"])}">받기</a>` : ""}
              <button class="btn btn-ghost btn-sm mkt-copy" data-i="${i}">링크 복사</button>`}
            </td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div></div>`;
  content.querySelectorAll("th[data-key]").forEach(h => h.addEventListener("click", () => {
    if (opts.presorted) return;
    const k = h.dataset.key;
    if (MKT.sortKey === k) MKT.sortDir = MKT.sortDir === "asc" ? "desc" : "asc";
    else { MKT.sortKey = k; MKT.sortDir = k === "name" ? "asc" : "desc"; }
    mktRenderItems(content, items, opts);
  }));
  content.querySelectorAll(".mkt-name").forEach(a => a.addEventListener("click", (e) => { e.preventDefault(); mktActivate(rows[Number(a.dataset.i)]); }));
  content.querySelectorAll(".mkt-path").forEach(a => a.addEventListener("click", (e) => {
    e.preventDefault(); const it = rows[Number(a.dataset.i)];
    if (!it._path.length) { MKT.stack = [MKT.stack[0]]; mktOpenFolder(null, []); }
    else mktOpenFolder(null, it._path);
  }));
  content.querySelectorAll(".mkt-copy").forEach(b => b.addEventListener("click", async () => {
    const it = rows[Number(b.dataset.i)];
    try { await navigator.clipboard.writeText(it.webUrl); toast("링크를 복사했습니다", "success"); }
    catch (e) { prompt("아래 링크를 복사하세요", it.webUrl); }
  }));
}

function mktActivate(it) {
  if (it.folder) {
    if (it._path) mktOpenFolder(null, [...it._path, { id: it.id, name: it.name }]);
    else mktOpenFolder(it);
  } else {
    window.open(it.webUrl, "_blank", "noopener");
  }
}
