/* Liquid Glass: the moving parts for glass-theme.css.
   - the light on each glass panel follows the finger / mouse
   - the chosen tab sits on a pill that glides to the next one with a spring (and follows hover on a computer)
   - small number cards tilt toward the mouse
   - true refraction at the edges of the bars and round buttons (Chromium only; Safari keeps the frosted look)
   No dependencies. Safe to load on any of the three sites. */
(() => {
  if (window.__lgFx) return; window.__lgFx = true;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const GLASS = ".page, .stat, .group, .slip, .fpanel, .reqbox, .fix, .filter-box, .modal, .card, .smx-card";

  /* ── 1. light that follows the pointer ── */
  let lastGlass = null, raf = 0, px = 0, py = 0;
  const sheen = () => {
    raf = 0;
    const el = document.elementFromPoint(px, py);
    const g = el && el.closest(GLASS);
    if (lastGlass && lastGlass !== g) { lastGlass.style.removeProperty("--mx"); lastGlass.style.removeProperty("--my"); resetTilt(lastGlass); }
    lastGlass = g;
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty("--mx", (px - r.left) + "px");
    g.style.setProperty("--my", (py - r.top) + "px");
    if (finePointer && !reduceMotion && g.classList.contains("stat")) {
      const nx = (px - r.left) / r.width - .5, ny = (py - r.top) / r.height - .5;
      g.style.setProperty("--ry", (nx * 14).toFixed(2) + "deg");
      g.style.setProperty("--rx", (-ny * 14).toFixed(2) + "deg");
    }
  };
  const resetTilt = (g) => { g.style.removeProperty("--rx"); g.style.removeProperty("--ry"); };
  addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(sheen); }, { passive: true });
  addEventListener("pointerdown", (e) => { px = e.clientX; py = e.clientY; sheen(); }, { passive: true });

  /* ── 2. the gliding pill under the chosen tab ── */
  const lastPos = new Map();                       // where each kind of tab bar's pill was, so a re-render glides from there
  const keyOf = (bar) => [...bar.classList].filter(c => !c.startsWith("lg-")).sort().join(".") + ":" + bar.querySelectorAll(":scope > .tab").length;
  const place = (bar, tab, instant) => {
    const g = bar.__lgGlide; if (!g || !tab) return;
    const b = bar.getBoundingClientRect(), t = tab.getBoundingClientRect();
    if (!t.width) return;
    const x = t.left - b.left - bar.clientLeft, y = t.top - b.top - bar.clientTop;
    if (instant) g.style.transition = "none";
    g.style.width = t.width + "px"; g.style.height = t.height + "px";
    g.style.transform = `translate(${x}px, ${y}px)`;
    g.style.opacity = "1";
    if (instant) { g.offsetWidth; g.style.transition = ""; }
    if (tab.classList.contains("on") || tab.classList.contains("active")) lastPos.set(keyOf(bar), { x, y, w: t.width, h: t.height });
  };
  const setupBar = (bar) => {
    if (bar.__lgGlide && bar.contains(bar.__lgGlide)) return;
    if (getComputedStyle(bar).display === "none") return;
    const g = document.createElement("span"); g.className = "lg-glide"; g.setAttribute("aria-hidden", "true");
    bar.prepend(g); bar.__lgGlide = g; bar.classList.add("lg-glide-on");
    const prev = lastPos.get(keyOf(bar));
    if (prev && !reduceMotion) {   // start where the pill was before the screen was redrawn, then glide
      g.style.transition = "none"; g.style.width = prev.w + "px"; g.style.height = prev.h + "px";
      g.style.transform = `translate(${prev.x}px, ${prev.y}px)`; g.style.opacity = "1"; g.offsetWidth; g.style.transition = "";
      requestAnimationFrame(() => place(bar, bar.querySelector(":scope > :is(.tab.on, .tab.active)")));
    } else place(bar, bar.querySelector(":scope > :is(.tab.on, .tab.active)"), true);
    // press: the pill jumps to the tab and swells. In the main bar it can be dragged along with the finger,
    // and letting go over a tab opens it (like the lens tab bar of liqui.design).
    let drag = null;
    bar.addEventListener("pointerdown", (e) => {
      const t = e.target.closest(".tab"); if (!t || !bar.contains(t)) return;
      place(bar, t); g.classList.add("lg-press");
      if (bar.classList.contains("main")) drag = { x0: e.clientX, moved: false, id: e.pointerId };
    });
    bar.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x0) < 8) return;
      drag.moved = true; g.classList.add("lg-drag");
      const b = bar.getBoundingClientRect(), w = g.offsetWidth;
      const x = Math.max(4, Math.min(b.width - w - 4, e.clientX - b.left - w / 2));
      g.style.transform = `translate(${x}px, ${g.style.transform.match(/,\s*([-\d.]+)px/)?.[1] || 0}px)`;
    }, { passive: true });
    const release = (e) => {
      g.classList.remove("lg-press", "lg-drag");
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      const under = document.elementFromPoint(e.clientX, bar.getBoundingClientRect().top + bar.offsetHeight / 2);
      const t = under && under.closest(".tab");
      if (t && bar.contains(t) && !t.classList.contains("on") && !t.classList.contains("active")) { place(bar, t); t.click(); }
      else place(bar, bar.querySelector(":scope > :is(.tab.on, .tab.active)"));
    };
    addEventListener("pointerup", release, { passive: true });
    addEventListener("pointercancel", release, { passive: true });
    bar.addEventListener("pointermove", (e) => {
      const r = g.getBoundingClientRect(); g.style.setProperty("--gx", (e.clientX - r.left) + "px");
    }, { passive: true });
    if (finePointer) {
      bar.addEventListener("pointerover", (e) => { const t = e.target.closest(".tab"); if (t && bar.contains(t)) place(bar, t); });
      bar.addEventListener("pointerleave", () => place(bar, bar.querySelector(":scope > :is(.tab.on, .tab.active)")));
    }
  };
  const syncBars = () => {
    document.querySelectorAll(".tabs").forEach((bar) => {
      setupBar(bar);
      if (bar.__lgGlide && !bar.matches(":hover")) place(bar, bar.querySelector(":scope > :is(.tab.on, .tab.active)"));
    });
  };

  /* ── 3. refraction: a lens map per size, used as a backdrop filter ── */
  const isChromium = !!(navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand)));
  const LENS = ".tabs.main, .tabs:not(.main), .mail, .top .icon-btn, .top, .stat";
  const NS = "http://www.w3.org/2000/svg";
  let defs = null; const maps = new Map(); let seq = 0;
  const lensMap = (w, h, r, bezel) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"), img = ctx.createImageData(w, h), d = img.data;
    const cx = w / 2, cy = h / 2, hx = w / 2 - r, hy = h / 2 - r;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ax = Math.abs(x + .5 - cx), ay = Math.abs(y + .5 - cy);
      const qx = ax - hx, qy = ay - hy;
      let dist, nx, ny;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; dist = r - l; nx = qx / l; ny = qy / l; }
      else if (qx > qy) { dist = r - qx; nx = 1; ny = 0; } else { dist = r - qy; nx = 0; ny = 1; }
      nx *= Math.sign(x + .5 - cx) || 1; ny *= Math.sign(y + .5 - cy) || 1;
      let m = 0; if (dist < bezel) { const t = 1 - Math.max(dist, 0) / bezel; m = t * t * (3 - 2 * t); }
      const i = (y * w + x) * 4;
      d[i] = 128 + nx * m * 127; d[i + 1] = 128 + ny * m * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); return c.toDataURL();
  };
  const filterFor = (w, h, r) => {
    const key = `${w}x${h}r${r}`; if (maps.has(key)) return maps.get(key);
    if (!defs) {
      const svg = document.createElementNS(NS, "svg"); svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
      defs = document.createElementNS(NS, "defs"); svg.append(defs); document.body.append(svg);
    }
    const id = "lg-lens-" + (++seq), bezel = Math.min(r, 22), s = -Math.min(42, Math.max(18, h * .45));
    const f = document.createElementNS(NS, "filter");
    Object.entries({ id, x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" })
      .forEach(([k, v]) => f.setAttribute(k, v));
    f.innerHTML = `<feImage href="${lensMap(w, h, r, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${s * 1.17}" xChannelSelector="R" yChannelSelector="G" result="dr"/>
      <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${s}" xChannelSelector="R" yChannelSelector="G" result="dg"/>
      <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g"/>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${s * .83}" xChannelSelector="R" yChannelSelector="G" result="db"/>
      <feColorMatrix in="db" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="b"/>
      <feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/>`;
    defs.append(f); maps.set(key, id); return id;
  };
  const lens = (el) => {
    // inside another glass surface the backdrop is that surface, not the page: a lens there only greys it
    if (el.classList.contains("top") && el.querySelector(".tabs.main")) return;   // פארית: its header holds the bottom bar
    if (el.parentElement && el.parentElement.closest(".top, .tabs.main, .modal")) { if (el.__lgLens) { el.style.backdropFilter = ""; el.__lgLens = null; } return; }
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h || w * h > 260000) return;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2);
    const sig = w + "x" + h + "r" + Math.round(r); if (el.__lgLens === sig) return; el.__lgLens = sig;
    const id = filterFor(w, h, Math.round(r));
    const blur = el.classList.contains("stat") || el.classList.contains("top") ? 14 : 3;
    const v = `blur(${blur}px) url(#${id}) saturate(210%) brightness(1.06)`;
    el.style.backdropFilter = v;
  };
  const syncLens = () => { if (isChromium && !matchMedia("(prefers-reduced-transparency: reduce)").matches) document.querySelectorAll(LENS).forEach(lens); };

  /* ── keep up with the app redrawing its screens ── */
  let pending = 0;
  const tick = () => { pending = 0; syncBars(); syncLens(); };
  const schedule = () => { if (!pending) pending = requestAnimationFrame(tick); };
  const start = () => {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    // a change of look (light/dark, glass variant) moves sizes and corners: re-measure after it settles
    new MutationObserver(() => { schedule(); setTimeout(schedule, 650); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lg", "data-theme"] });
    addEventListener("resize", () => { document.querySelectorAll(".tabs").forEach(b => b.__lgGlide && place(b, b.querySelector(":scope > :is(.tab.on, .tab.active)"), true)); schedule(); });
    schedule();
  };
  if (document.body) start(); else addEventListener("DOMContentLoaded", start);
})();
