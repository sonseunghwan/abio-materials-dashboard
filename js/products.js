// ==================== 핵심 제품 미니 배너 ====================
// 사이드바 하단 자동 전환 미니 배너 + 종합 화면 상단 제품 카드. 클릭하면 원본 배너를 크게 보여줍니다.

const FEATURED = APP_CONFIG.featuredProducts || [];

function openProductBanner(idx) {
  const p = FEATURED[idx];
  if (!p) return;
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay banner-overlay";
  overlay.innerHTML = `
    <div class="banner-viewer">
      <button class="banner-nav banner-prev" title="이전">‹</button>
      <img src="${escapeHtml(p.full)}" alt="${escapeHtml(p.name)}">
      <button class="banner-nav banner-next" title="다음">›</button>
      <button class="banner-close" title="닫기">✕</button>
    </div>`;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); };
  const go = (d) => { close(); openProductBanner((idx + d + FEATURED.length) % FEATURED.length); };
  const onKey = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
  document.addEventListener("keydown", onKey);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  overlay.querySelector(".banner-close").addEventListener("click", close);
  overlay.querySelector(".banner-prev").addEventListener("click", () => go(-1));
  overlay.querySelector(".banner-next").addEventListener("click", () => go(1));
}

let _sideBannerTimer = null;
function initSidebarBanner() {
  const box = document.getElementById("sideBanner");
  if (!box || !FEATURED.length) { box && box.classList.add("hidden"); return; }
  box.innerHTML = `
    <div class="side-banner-label">핵심 제품</div>
    <div class="side-banner-frame">
      ${FEATURED.map((p, i) => `<img src="${escapeHtml(p.mini)}" alt="${escapeHtml(p.name)}" class="side-banner-img${i === 0 ? " active" : ""}" data-i="${i}" loading="lazy">`).join("")}
    </div>
    <div class="side-banner-dots">${FEATURED.map((p, i) => `<button class="side-banner-dot${i === 0 ? " active" : ""}" data-i="${i}" style="--c:${p.color}" title="${escapeHtml(p.name)}"></button>`).join("")}</div>`;
  let cur = 0;
  const show = (i) => {
    cur = i;
    box.querySelectorAll(".side-banner-img").forEach(el => el.classList.toggle("active", Number(el.dataset.i) === i));
    box.querySelectorAll(".side-banner-dot").forEach(el => el.classList.toggle("active", Number(el.dataset.i) === i));
  };
  const start = () => { clearInterval(_sideBannerTimer); _sideBannerTimer = setInterval(() => show((cur + 1) % FEATURED.length), 5000); };
  box.querySelector(".side-banner-frame").addEventListener("click", () => openProductBanner(cur));
  box.querySelectorAll(".side-banner-dot").forEach(d => d.addEventListener("click", () => { show(Number(d.dataset.i)); start(); }));
  box.addEventListener("mouseenter", () => clearInterval(_sideBannerTimer));
  box.addEventListener("mouseleave", start);
  start();
}

function featuredProductsStripHtml() {
  if (!FEATURED.length) return "";
  return `
    <div class="product-strip-head">
      <div class="section-title" style="margin:0">핵심 제품 <span class="text-faint" style="font-weight:400;font-size:12px">Celexo Refine · 카드를 누르면 배너 전체를 볼 수 있어요</span></div>
    </div>
    <div class="product-strip">
      ${FEATURED.map((p, i) => `
        <button class="product-card" data-i="${i}" style="--c:${p.color}">
          <div class="product-card-img"><img src="${escapeHtml(p.mini)}" alt="${escapeHtml(p.name)}" loading="lazy"></div>
          <div class="product-card-body">
            <div class="product-card-name">${escapeHtml(p.name.replace(/^Celexo Refine\s*/, ""))}</div>
            <div class="product-card-tag">${escapeHtml(p.tagline)}</div>
            <div class="product-card-benefits">${p.benefits.map(b => `<span>${escapeHtml(b)}</span>`).join("")}</div>
          </div>
        </button>`).join("")}
    </div>`;
}

function wireFeaturedStrip(root) {
  root.querySelectorAll(".product-card").forEach(c => c.addEventListener("click", () => openProductBanner(Number(c.dataset.i))));
}
