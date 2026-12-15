/* פארית: weekly schedule, lesson diary, absences and substitutes.
   Talks to the bot's own server (/api/...). No framework. */
(() => {
  "use strict";

  const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData
    ? window.Telegram.WebApp : null;

  const $ = (sel, root = document) => root.querySelector(sel);
  const state = { weekOf: todayISO(), week: null, selDay: null, absDate: todayISO(), meta: null };

  // ── helpers ──────────────────────────────────────────────────────────
  function todayISO() { return iso(new Date()); }
  function iso(d) {
    const z = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }
  function parseISO(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
  function dm(s) { const d = parseISO(s); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; }
  function dayName(s) { return DAYS[parseISO(s).getDay()]; }

  /** h("div.cls", {attrs}, ...children) */
  function h(tag, attrs, ...kids) {
    const [name, ...cls] = tag.split(".");
    const el = document.createElement(name || "div");
    if (cls.length) el.className = cls.join(" ");
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "class") el.className += " " + v;
      else if (k === "value") el.value = v;
      else if (k === "checked" || k === "disabled" || k === "selected") el[k] = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  // ── icons (drawn, not emoji) ────────────────────────────────────────
  const ICONS = {
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    sheet: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M4 14h16M10 3.5v17"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    auto: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    prev: '<path d="M9 5l7 7-7 7"/>',
    next: '<path d="M15 5l-7 7 7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chat: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
    pencil: '<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/><path d="m14.5 6.5 3 3"/>',
    trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12h8l1-12M10.5 11v5M13.5 11v5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>',
    more: '<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>',
    note: '<path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M14.5 3.5V7.5H18.5M9 12h6.5M9 15.5h6.5"/>',
  };
  function icon(name) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    el.setAttribute("viewBox", "0 0 24 24"); el.setAttribute("aria-hidden", "true");
    el.innerHTML = ICONS[name];
    return el;
  }

  // ── subject inks: every subject keeps its own muted color ───────────
  const INKS = ["#2f5d8a", "#8a5a2b", "#4c7a46", "#9b3d55", "#6a5596", "#2c7d76", "#a8741f", "#56606b", "#7b4a7a", "#3d6f9e"];
  function inkOf(subject) {
    let h = 0;
    for (const ch of subject || "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return INKS[h % INKS.length];
  }

  // ── motion (apple-design) ────────────────────────────────────────────
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /** A spring that starts from the current value and velocity, so it can be
      grabbed and re-targeted at any moment. response = seconds, damping 1 =
      no overshoot. Velocity in px/s. */
  function spring(from, to, { response = 0.35, damping = 1, velocity = 0 } = {}, onUpdate, onDone) {
    const k = Math.pow(2 * Math.PI / response, 2), c = 4 * Math.PI * damping / response;
    let x = from, v = velocity, last = performance.now(), raf = 0, stopped = false;
    let frames = 0;
    const step = now => {
      if (stopped) return;
      frames++;
      // Dropped frames (a background tab) jump ahead; small sub-steps keep it stable.
      const dt = Math.min(0.5, (now - last) / 1000); last = now;
      const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;  // ≤ 4 ms per step
      for (let i = 0; i < n; i++) { const a = -k * (x - to) - c * v; v += a * h; x += v * h; }
      if (Math.abs(v) < 4 && Math.abs(x - to) < 0.4) {
        stopped = true; clearInterval(watchdog); onUpdate(to); if (onDone) onDone(); return;
      }
      onUpdate(x);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // No frames at all (hidden tab, app in background): settle at once.
    let ticks = -1;
    const watchdog = setInterval(() => {
      if (stopped) { clearInterval(watchdog); return; }
      if (ticks === frames) { stopped = true; cancelAnimationFrame(raf); clearInterval(watchdog); onUpdate(to); if (onDone) onDone(); }
      ticks = frames;
    }, 150);
    return { stop() { stopped = true; cancelAnimationFrame(raf); clearInterval(watchdog); }, get velocity() { return v; } };
  }
  /** Where a flick would come to rest (Apple's projection, d ≈ 0.998). */
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);
  /** Soft resistance past an edge. */
  const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));
  /** A short haptic tick in Telegram, only on meaningful moments. */
  function haptic(kind) {
    try {
      if (!tg || !tg.HapticFeedback) return;
      if (kind === "success" || kind === "error" || kind === "warning") tg.HapticFeedback.notificationOccurred(kind);
      else tg.HapticFeedback.impactOccurred(kind || "light");
    } catch (e) { /* older Telegram */ }
  }
  // iOS Safari shows :active only when a touch listener exists.
  document.addEventListener("touchstart", () => {}, { passive: true });
  // Translucent header: the edge appears only once content scrolls under it.
  window.addEventListener("scroll", () => { const t = $(".top"); if (t) t.classList.toggle("scrolled", window.scrollY > 2); }, { passive: true });

  const absCache = new Map();          // "from|to" -> { t, days }: the absences just read (30 seconds)
  // ── principal mode: read-only data from the bot's line, with the principal's own entry card ──
  window.NO_COVER_RANK = true;      // no ranking of substitutes for the principal
  const PR = { pt: "" };
  const prCfg = () => window.PORTAL_CONFIG || {};
  async function prCard() {
    const tok = sessionStorage.getItem("tp_token");
    if (!tok) throw new Error("צריך להתחבר מחדש בדף");
    const r = await fetch(prCfg().scriptUrl, { method: "POST", body: JSON.stringify({ action: "principalCard", token: tok }) });
    const q = await r.json();
    if (!q.ok) throw new Error(q.message || "אין הרשאה");
    PR.pt = q.pt;
  }
  async function prCall(op, p = {}, again = true) {
    const base = prCfg().botUrl;
    if (!base) throw new Error("הבוט לא מחובר");
    if (!PR.pt) await prCard();
    let res;
    try { res = await fetch(base + "/office", { method: "POST", body: JSON.stringify({ pt: PR.pt, op, ...p }) }); }
    catch (e) { throw new Error("הנתונים לא זמינים כרגע. נסה שוב בעוד רגע"); }
    if (res.status === 401 && again) { PR.pt = ""; return prCall(op, p, false); }
    const q = await res.json().catch(() => ({}));
    if (!res.ok || !q.ok) throw new Error(/[א-ת]/.test(q.error || "") ? q.error : "הנתונים לא זמינים כרגע. נסה שוב בעוד רגע");
    return q;
  }
  async function api(path, opts = {}) {
    const u = new URL(path, location.href), q = u.searchParams, post = (opts.method || "GET") !== "GET";
    if (u.pathname === "/api/auth") return { ok: true };
    if (u.pathname === "/api/dashboard") return prCall("dashboard", { from: q.get("from"), to: q.get("to") });
    if (u.pathname === "/api/summary/options") return prCall("sumOptions");
    if (u.pathname === "/api/summary" && post) return prCall("sum", { objects: opts.body.objects, division: opts.body.division, dates: opts.body.dates, what: opts.body.what });
    if (u.pathname === "/api/reports") return prCall(q.get("what"), { from: q.get("from"), to: q.get("to") });
    if (u.pathname === "/api/calendar") return prCall("calendar");
    if (u.pathname === "/api/remind") return prCall("remind", opts.body);
    if (u.pathname === "/api/morning") return prCall("morning");
    if (u.pathname === "/api/mine") return post ? prCall("mineSet", opts.body) : prCall("mine");
    if (u.pathname === "/api/prefs") return post ? prCall("prefsSet", { prefs: opts.body.prefs }) : prCall("prefsGet");
    throw new Error("זה לא זמין כאן");
  }
  async function apiUpload() { throw new Error("זה לא זמין כאן"); }
  let toastTimer;
  function toast(msg, bad = false) {
    haptic(bad ? "error" : (msg.startsWith("✓") ? "success" : null));
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast" + (bad ? " bad" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), bad ? 6000 : 3200);
  }
  /** Put children in an element; empty ones (null / false) are skipped, never shown as "null". */
  function put(el, ...kids) { el.replaceChildren(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return el; }

  // ── the look: light or dark. The first visit follows the phone; the button switches between the two ──
  const THEME_LABEL = { light: "מצב בהיר (לחיצה: כהה)", dark: "מצב כהה (לחיצה: בהיר)" };
  const THEME_PATH = { light: '<circle class="f" cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>', dark: '<path class="f" d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/><path d="M17 3.4v2.8M15.6 4.8h2.8"/>' };
  const sysDark = () => !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  function themeMode() { try { const t = localStorage.getItem("diaryTheme"); return t === "light" || t === "dark" ? t : "auto"; } catch (e) { return "auto"; } }
  const shownTheme = mode => mode === "light" || mode === "dark" ? mode : ((tg && tg.colorScheme ? tg.colorScheme === "dark" : sysDark()) ? "dark" : "light");
  function themeIcon(btn, shown) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.innerHTML = THEME_PATH[shown];
    btn.replaceChildren(svg); btn.setAttribute("aria-label", THEME_LABEL[shown]); btn.title = THEME_LABEL[shown];
  }
  function applyTheme(mode) {
    const root = document.documentElement;
    if (mode === "light" || mode === "dark") root.dataset.theme = mode;
    else if (tg && tg.colorScheme) root.dataset.theme = tg.colorScheme === "dark" ? "dark" : "light";
    else delete root.dataset.theme;
    const btn = $("#themeBtn");
    if (btn) themeIcon(btn, shownTheme(mode));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(document.body).backgroundColor);
  }
  // sound of new alerts while the page is open (on / off, remembered on this device)
  (function () {
    const b = $("#soundBtn"); if (!b || !window.DutyUI) return;
    const paint = () => { const on = DutyUI.sound.isOn(); b.textContent = on ? "🔊" : "🔇"; const t = on ? "צליל התראות: פועל (לחיצה לכיבוי)" : "צליל התראות: כבוי (לחיצה להפעלה)"; b.title = t; b.setAttribute("aria-label", t); };
    b.addEventListener("click", () => { DutyUI.sound.set(!DutyUI.sound.isOn()); paint(); DutyUI.sound.unlock(); DutyUI.sound.chime(); });
    paint();
  })();
  $("#themeBtn").addEventListener("click", () => {
    const next = shownTheme(themeMode()) === "dark" ? "light" : "dark";
    try { localStorage.setItem("diaryTheme", next); } catch (e) { /* private mode */ }
    applyTheme(next);
  });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(themeMode()));
  window.addEventListener("storage", e => { if (e.key === "diaryTheme") applyTheme(themeMode()); });                     // changed in another tab or the page around
  window.addEventListener("message", e => { if (e.origin === location.origin && e.data && e.data.theme) applyTheme(e.data.theme); });
  function loading(text = "טוען…") { return h("div.loading", null, h("div.spinner"), text); }

  // ── calendar picker ─────────────────────────────────────────────────
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
  const heb = (() => { try { return new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return null; } })();
  const hebMonth = (() => { try { return new Intl.DateTimeFormat("he-u-ca-hebrew", { month: "long", year: "numeric" }); } catch (e) { return null; } })();
  const hebDay = (() => { try { return new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric" }); } catch (e) { return null; } })();
  /** Hebrew numerals: 24 -> כ״ד, 5787 -> תשפ״ז. */
  function gematria(n) {
    if (n >= 1000) n %= 1000;
    const H = [[400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"], [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"],
      [40, "מ"], [30, "ל"], [20, "כ"], [10, "י"], [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"], [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"]];
    let out = "";
    for (const [v, c] of H) while (n >= v) { out += c; n -= v; }
    out = out.replace("יה", "טו").replace("יו", "טז");
    return out.length > 1 ? out.slice(0, -1) + "״" + out.slice(-1) : out + "׳";
  }
  // ── the school's own calendar (school-calendar.json): short days, days off, parents' evenings ──
  // Smart School does not know them; the diary shows them as notes. פארית reads /static/…, the teachers' copy ../…
  const SCHOOL_CAL = { days: {}, ranges: [] };
  // The bot holds the live calendar (edited in the management screen); the file next to the page is only a fallback.
  const calApi = () => ({ admin: () => api("/api/admin"), save: (op, p) => api("/api/admin", { method: "POST", body: { op, ...p } }) });
  const showCalAdmin = () => { const b = $("#calAdminBtn"), t = $("#ttAdminTab"); if (b) b.classList.toggle("hidden", !SCHOOL_CAL.canEdit); if (t) t.classList.toggle("hidden", !SCHOOL_CAL.canEdit); };
  async function loadSchoolCal() {
    try { const r = await api("/api/calendar"); if (r && r.days) { SCHOOL_CAL.days = r.days; SCHOOL_CAL.ranges = r.ranges || []; SCHOOL_CAL.canEdit = !!r.canEdit; showCalAdmin(); if (state && state.week) renderWeek(); return; } } catch (e) { /* use the file */ }
    for (const u of ["/static/school-calendar.json", "../school-calendar.json"]) {
      try { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) continue; Object.assign(SCHOOL_CAL, await r.json()); if (state && state.week) renderWeek(); return; } catch (e) { /* try the next */ }
    }
  }
  const calOf = iso => { const c = SCHOOL_CAL.days[iso] || (SCHOOL_CAL.ranges || []).find(r => r.from <= iso && iso <= r.to && !r.cancelled) || null; return c && !c.cancelled ? c : null; };
  const calLine = c => c.kind === "short" ? `יום מקוצר · סיום ${c.end} · ${c.title}` : c.kind === "off" ? `חופש · ${c.title}` : c.title;
  /** A day chip: "שלישי כ״א" with the civil date small beside it. */
  const dayChipLabel = iso => { const x = hebParts(parseISO(iso)); return x ? [`${dayName(iso)} ${x.day} `, h("small.dc-civil", null, dm(iso))] : [`${dayName(iso)} ${dm(iso)}`]; };
  const hebParts = d => {
    try {
      const p = new Intl.DateTimeFormat("he-u-ca-hebrew-nu-latn", { day: "numeric", month: "long", year: "numeric" }).formatToParts(d);
      const get = t => (p.find(x => x.type === t) || {}).value;
      return { day: gematria(+get("day")), month: get("month"), year: gematria(+get("year")) };
    } catch (e) { return null; }
  };
  let openPop = null;
  function closePop() { if (openPop) { openPop.remove(); openPop = null; } }
  document.addEventListener("mousedown", e => { if (openPop && !openPop.contains(e.target) && !e.target.closest(".dp-btn")) closePop(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });

  /** A button showing a date; a click opens a month calendar. */
  function datePicker({ value, onPick, allowSat = false, label = "" }) {
    let cur = value;
    const text = h("span");
    const btn = h("button.dp-btn", { type: "button", "aria-haspopup": "dialog" }, icon("cal"), text);
    if (label) btn.classList.add("has-label");
    const paint = () => {
      const x = hebParts(parseISO(cur));
      // the Hebrew date leads. A "from / to" button is narrow: the Hebrew day and month on the first line, the weekday and civil date small under it
      text.replaceChildren(...[label ? h("span.dpb-l", null, label + " ") : null,
        h("span.dpb-h", null, x ? `${label ? "" : dayName(cur) + " "}${x.day} ${x.month}` : `${dayName(cur)} ${dm(cur)}`),
        x ? h("small.dpb-c", null, label ? ` ${dayName(cur)} · ${dm(cur)}` : ` · ${dm(cur)}`) : null].filter(Boolean));
    };
    paint();
    btn.addEventListener("click", () => {
      if (openPop && openPop.owner === btn) { closePop(); return; }
      closePop();
      let view = parseISO(cur); view.setDate(1);
      const pop = h("div.dp-pop", { role: "dialog", "aria-label": "בחירת תאריך" });
      pop.owner = btn;
      const draw = () => {
        const y = view.getFullYear(), m = view.getMonth();
        const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
        const cells = [];
        for (let i = 0; i < first.getDay(); i++) cells.push(h("span.dp-blank"));
        for (let dd = 1; dd <= days; dd++) {
          const d = new Date(y, m, dd), id = iso(d), sat = d.getDay() === 6;
          cells.push(h("button.dp-day", {
            type: "button", disabled: sat && !allowSat,
            class: (id === cur ? "sel" : "") + (id === todayISO() ? " today" : "") + (sat ? " sat" : ""),
            title: (() => { const x = hebParts(d); return x ? `${x.day} ${x.month} ${x.year}` : ""; })(),
            on: { click: () => { cur = id; paint(); closePop(); onPick(id); } },
          }, ...(() => { const x = hebParts(d); return x ? [h("b", null, x.day), h("small", null, dd)] : [h("b", null, dd)]; })()));   // the Hebrew day leads
        }
        pop.replaceChildren(
          h("div.dp-head", null,
            h("button.dp-nav", { type: "button", "aria-label": "חודש קודם", on: { click: () => { view.setMonth(view.getMonth() - 1); draw(); } } }, "→"),
            (() => {   // the Hebrew months lead; the civil month small below
              const a = hebParts(new Date(y, m, 1)), b = hebParts(new Date(y, m, days));
              if (!a) return h("div.dp-title", null, `${MONTHS[m]} ${y}`);
              return h("div.dp-title", null, a.month === b.month ? `${a.month} ${a.year}` : `${a.month}–${b.month} ${b.year}`, h("small", null, `${MONTHS[m]} ${y}`));
            })(),
            h("button.dp-nav", { type: "button", "aria-label": "חודש הבא", on: { click: () => { view.setMonth(view.getMonth() + 1); draw(); } } }, "←")),
          h("div.dp-week", null, ["א", "ב", "ג", "ד", "ה", "ו", "ש"].map(x => h("span", null, x))),
          h("div.dp-grid", null, cells),
          h("div.dp-foot", null, h("button.btn.ghost", { type: "button", on: { click: () => {
            const t = todayISO(); cur = t; paint(); closePop(); onPick(t);
          } } }, "היום")));
      };
      draw();
      document.body.append(pop);
      const r = btn.getBoundingClientRect(), w = Math.min(300, window.innerWidth - 16);
      pop.style.width = w + "px";
      const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
      pop.style.left = left + "px";
      pop.style.setProperty("--origin", `${Math.max(0, Math.min(w, r.left + r.width / 2 - left))}px top`);
      pop.style.top = Math.min(r.bottom + 6, window.innerHeight - 380) + "px";
      openPop = pop;
    });
    btn.setValue = v => { cur = v; paint(); };
    btn.getValue = () => cur;
    return btn;
  }

  /** "from – to": picking a date changes nothing until "הצגה" is pressed. */
  function dateRange({ from, to, onApply, cls = "fills-dates", labels = ["מתאריך", "עד"] }) {
    let a = from, b = to;
    const go = h("button.btn.primary.dr-go", { type: "button", on: { click: () => (a <= b ? onApply(a, b) : onApply(b, a)) } }, "הצגה");
    return h("div." + cls, null,
      datePicker({ value: a, allowSat: true, label: labels[0], onPick: d => { a = d; go.classList.add("wait"); } }),
      datePicker({ value: b, allowSat: true, label: labels[1], onPick: d => { b = d; go.classList.add("wait"); } }), go);
  }
  /** A list with its own visible sort buttons. keys: [[title, get(item)]]; start: [index, direction] or null (as given). */
  const SORTS = {};
  const sortCmp = (a, b) => (typeof a === "number" ? a - b : String(a).localeCompare(String(b), "he", { numeric: true }));
  function sortable(id, items, keys, render, start = null) {
    const box = h("div");
    const paint = () => {
      const s = SORTS[id] || start;
      const list = s ? items.slice().sort((x, y) => sortCmp(keys[s[0]][1](x), keys[s[0]][1](y)) * s[1]) : items;
      box.replaceChildren(h("div.sort-ctl", null, h("span", null, "מיון:"), keys.map(([t, get], i) => {
        const on = s && s[0] === i;
        return h("button", { type: "button", class: on ? "on" : "", "aria-pressed": String(!!on), on: { click: () => {
          SORTS[id] = [i, on ? -s[1] : typeof get(items[0]) === "number" ? -1 : 1]; paint(); } } }, t, h("i", { "aria-hidden": "true" }, on ? (s[1] > 0 ? " ▲" : " ▼") : " ↕"));
      })), render(list));
    };
    if (items.length > 1) paint(); else box.append(render(items));
    return box;
  }
  /** "א' 1 (מילוי מקום)", "ה' 1 (שיעור ידני)": the same class. */
  const plainCls = c => String(c || "").replace(/\s*\([^()]*\)/g, "").trim();

  // ── login ────────────────────────────────────────────────────────────
  function showLogin() {
    $("#app").classList.add("hidden");
    $("#login").classList.remove("hidden");
    $("#password").focus();
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#loginError").textContent = "";
    try {
      await api("/api/login", { method: "POST", body: { password: $("#password").value } });
      $("#login").classList.add("hidden");
      start();
    } catch (err) { $("#loginError").textContent = err.message; }
  });

  // ── tabs ─────────────────────────────────────────────────────────────
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));

  // ── summary (ריכוז): events per student, class, subject; from report 161, read only ──
  const sm = { form: null, picked: new Set(), sort: null, div: "", from: "", to: "", custom: false, data: null, notes: null,
    off: new Set(), f: { c: "", m: "", u: "" }, onlyUnj: false, onlyFlag: false, pct: 10, open: null };
  try { const p = Number(localStorage.getItem("sumPct")); if (p >= 1 && p <= 100) sm.pct = p; } catch (e) { /* no storage */ }
  // Liquid Glass palette: blues and violets for the ordinary, orange/rose only for what needs attention
  const T_COLOR = { "חיסור": "#ef3d4f", "איחור": "#ff8a1c", "הפרעה": "#8b7cf6", "חיזוק חיובי": "#14b8a6", "אחר": "#94a3b8",
    "אי הבאת ציוד": "#f5b10b", "אי הכנת ש.ב": "#3b82f6", "יציאה לפעילות בית-ספרית": "#22b8ee" };
  const T_FALLBACK = ["#f0609e", "#4f46e5", "#0ea5e9", "#a78bfa"];
  const T_GOOD = new Set(["חיזוק חיובי", "יציאה לפעילות בית-ספרית"]);   // events that are not a problem
  const tColor = t => T_COLOR[t] || T_FALLBACK[[...t].reduce((a, c) => a + c.charCodeAt(0), 0) % T_FALLBACK.length];
  const SVGNS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    for (const k of kids.flat()) if (k) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return el;
  }
  const dmy = s => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  const fromDmy = s => `${s.slice(6)}-${s.slice(3, 5)}-${s.slice(0, 2)}`;

  function showView(v) {
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.view === v));
    for (const n of ["week", "absences", "tt", "fills", "sum", "dash", "duty", "exams", "today", "limits", "fill", "att", "taught", "follow", "sent"]) { const e = $("#view-" + n); if (e) e.classList.toggle("hidden", v !== n); }
    if (v === "fills") loadFills();
    if (v === "absences") loadAbsences();
    if (v === "tt") loadTT();
    if (v === "sum") loadSummary();
    if (v === "dash") loadDash();
    if (v === "duty") loadDuty();
    if (v === "today") loadToday();
    if (v === "limits") loadLimits();
    if (v === "fill") loadFill();
    if (v === "att") loadAtt();
    if (v === "taught") loadTaught();
    if (v === "follow") loadFollow();
    if (v === "sent") loadSent();
    if (v === "exams") loadExams();
  }

  /** "מי תורן חצר": the whole table, by day, by hour or by week. */
  async function loadDuty() {
    const out = $("#dutyOut");
    out.replaceChildren(loading("טוען את לוח התורנות…"));
    try { const r = await api("/api/duty"); $("#view-duty h1").textContent = r.mine ? "התורנויות שלי בחצר" : "מי תורן חצר"; if (r.mine) DutyUI.mine(out, r); else DutyUI.view(out, r, { admin: () => api("/api/admin"), save: (op, p) => api("/api/admin", { method: "POST", body: { op, ...p } }) }); }
    catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); }
  }

  // ── מבחנים: tests and grades, written to סמארט סקול (see exams.py in the bot) ─────
  //    A test is created without showing it to parents and students; every save is read back.
  const ex = { opt: null, group: localStorage.getItem("exGroup") || "", lists: {} };
  const exApi = (what, p = {}) => what === "options" || what === "list" || what === "get"
    ? api(`/api/exams?${new URLSearchParams({ what, ...p })}`)
    : api("/api/exams", { method: "POST", body: { what, ...p } });
  function exDate(s) {
    if (!s) return "";
    const x = hebParts(parseISO(s));
    return x ? `${dayName(s)} ${x.day} ${x.month} · ${dm(s)}` : `${dayName(s)} ${dm(s)}`;
  }

  async function loadExams() {
    const bar = $("#examsBar"), out = $("#examsOut");
    if (!ex.opt) {
      out.replaceChildren(loading("טוען את הקבוצות שלך…"));
      try { ex.opt = await exApi("options"); }
      catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); return; }
    }
    const groups = ex.opt.groups || [];
    if (!groups.length) { bar.replaceChildren(); out.replaceChildren(h("div.empty-state", null, "לא נמצאו קבוצות לימוד שלך בסמארט סקול.")); return; }
    if (!groups.some(g => g.id === ex.group)) ex.group = groups[0].id;
    const sel = h("select.ex-group", { "aria-label": "קבוצה", on: { change: () => { ex.group = sel.value; localStorage.setItem("exGroup", ex.group); loadExams(); } } },
      groups.map(g => h("option", { value: g.id, selected: g.id === ex.group }, g.name)));
    bar.replaceChildren(sel, h("button.btn.primary", { type: "button", on: { click: () => openNewExam() } }, icon("plus"), " מבחן חדש"));
    const cached = ex.lists[ex.group];
    out.replaceChildren(cached ? examList(cached) : loading("טוען את המבחנים…"));
    try { ex.lists[ex.group] = (await exApi("list", { group: ex.group })).tests || []; }
    catch (err) { if (!cached) out.replaceChildren(h("div.empty-state", null, err.message)); return; }
    out.replaceChildren(examList(ex.lists[ex.group]));
  }

  function examList(list) {
    if (!list.length) return h("div.empty-state", null, "עוד אין מבחנים בקבוצה הזאת. ", h("button.btn.link", { type: "button", on: { click: () => openNewExam() } }, "מבחן חדש"));
    return h("div.ex-list", null, list.map(t => h("button.ex-card", { type: "button", on: { click: () => openExam(t.id, ex.group) } },
      h("div.ex-t", null, t.title || "מבחן"),
      h("div.ex-m", null, exDate(t.date)),
      t.topic && t.topic !== t.title ? h("div.ex-topic", null, t.topic) : null)));
  }

  function openNewExam() {
    const o = ex.opt || { groups: [], types: [], weight: "1" };
    let day = todayISO();
    const title = h("input", { type: "text", maxlength: 80, placeholder: "למשל: מבחן בשברים" });
    const group = h("select", null, o.groups.map(g => h("option", { value: g.id, selected: g.id === ex.group }, g.name)));
    const type = h("select", null, o.types.map(t => h("option", { value: t.id, selected: t.id === "5" }, t.name)));
    const topic = h("input", { type: "text", maxlength: 80, placeholder: "לא חובה" });
    const err = h("p.error");
    const go = h("button.btn.primary", { type: "button", on: { click: async () => {
      err.textContent = "";
      if (!title.value.trim()) { err.textContent = "חובה לכתוב שם למבחן"; title.focus(); return; }
      go.disabled = true; go.textContent = "שומר בסמארט סקול…";
      try {
        const r = await exApi("create", { draft: { title: title.value.trim(), group: group.value, date: day, type: type.value, topic: topic.value.trim() } });
        ex.group = group.value; localStorage.setItem("exGroup", ex.group); delete ex.lists[ex.group];
        toast("✓ המבחן נשמר בסמארט סקול. אפשר להזין ציונים");
        sheetGuard = null;
        openExam(r.id, group.value, r.test);
        loadExams();
      } catch (e) { err.textContent = e.message; go.disabled = false; go.textContent = "שמירה והזנת ציונים"; }
    } } }, "שמירה והזנת ציונים");
    openSheet("מבחן חדש", "יישמר בסמארט סקול, בלי חשיפה להורים ולתלמידים", h("div", null,
      h("div.field", null, h("label", null, "שם המבחן"), title),
      h("div.field", null, h("label", null, "קבוצה"), group),
      h("div.field", null, h("div.label", null, "תאריך"), datePicker({ value: day, onPick: v => { day = v; } })),
      h("div.field", null, h("label", null, "סוג"), type),
      h("div.field", null, h("label", null, "נושא"), topic),
      err), [go]);
    sheetGuard = () => !title.value.trim() || confirm("המבחן עוד לא נשמר. לסגור?");
    setTimeout(() => title.focus(), 250);
  }

  async function openExam(id, groupId, preload) {
    openSheet("ציונים", "", loading("פותח את המבחן…"));
    let T = preload;
    if (!T) {
      try { T = (await exApi("get", { id })).test; }
      catch (err) { openSheet("ציונים", "", h("div.empty-state", null, err.message)); return; }
    }
    const rows = new Map();     // key -> {grade, comment, start}
    const list = h("div.ex-students");
    const info = h("span.muted");
    const dirty = () => [...rows.values()].some(r => r.grade.value.trim() !== r.g0 || r.comment.value.trim() !== r.c0);
    const paintInfo = () => {
      const filled = [...rows.values()].filter(r => r.grade.value.trim() !== "").length;
      info.textContent = `${filled} מתוך ${rows.size} עם ציון` + (dirty() ? " · יש שינויים" : "");
    };
    for (const s of T.students) {
      const grade = h("input.ex-grade", { type: "text", inputmode: "numeric", pattern: "[0-9]*", maxlength: 3, autocomplete: "off", value: s.grade, "aria-label": `ציון ל${s.name}`,
        on: { beforeinput: e => { if (e.data && /\D/.test(e.data)) e.preventDefault(); },        // digits only, also when pasting
              input: e => { const v = e.target.value.replace(/\D/g, ""); if (v !== e.target.value) e.target.value = v; paintInfo(); },
              focus: e => e.target.select() } });
      const comment = h("input.ex-com", { type: "text", maxlength: 600, value: s.comment, placeholder: "הערה (לא חובה)", "aria-label": `הערה ל${s.name}`, on: { input: paintInfo } });
      grade.addEventListener("keydown", e => {   // Enter jumps to the next student's grade
        if (e.key !== "Enter") return; e.preventDefault();
        const all = [...list.querySelectorAll(".ex-grade")], i = all.indexOf(grade);
        if (all[i + 1]) all[i + 1].focus(); else saveBtn.focus();
      });
      rows.set(s.k, { grade, comment, g0: s.grade || "", c0: (s.comment || "").trim() });
      list.append(h("div.ex-st", null, h("div.ex-name", null, s.name, s.cls ? h("small", null, s.cls) : null), grade, comment));
    }
    const saveBtn = h("button.btn.primary", { type: "button", on: { click: async () => {
      const send = {};
      for (const [k, r] of rows) {
        const g = r.grade.value.trim(), c = r.comment.value.trim();
        if (g === r.g0 && c === r.c0) continue;
        if (g !== "" && (!/^\d{1,3}$/.test(g) || +g < T.min || +g > T.max)) { toast(`ציון ${g} לא בטווח ${T.min}–${T.max}`, true); r.grade.focus(); return; }
        send[k] = { grade: g, comment: c };
      }
      if (!Object.keys(send).length) { toast("אין שינויים לשמור"); return; }
      saveBtn.disabled = true; saveBtn.textContent = "שומר בסמארט סקול…";
      try {
        const res = await exApi("grades", { id, grades: send });
        if (res.missed && res.missed.length) toast("לא נשמר אצל: " + res.missed.join(", ") + ". בדוק בסמארט סקול", true);
        else toast("✓ הציונים נשמרו בסמארט סקול");
        sheetGuard = null; closeSheet();
      } catch (e) { toast(e.refused ? "לא נשמר: " + e.message : e.message, true); saveBtn.disabled = false; saveBtn.textContent = "שמירה"; }
    } } }, "שמירה");
    const delBtn = h("button.btn.ghost.danger", { type: "button", on: { click: async () => {
      if (!confirm(`למחוק את "${T.title}" ואת כל הציונים שלו מסמארט סקול?\nאי אפשר לשחזר.`)) return;
      delBtn.disabled = true; delBtn.textContent = "מוחק…";
      try {
        await exApi("delete", { id, group: groupId });
        toast("✓ המבחן נמחק מסמארט סקול");
        delete ex.lists[groupId]; sheetGuard = null; closeSheet(); loadExams();
      } catch (e) { toast(e.message, true); delBtn.disabled = false; delBtn.textContent = "מחיקה"; }
    } } }, icon("trash"), " מחיקה");
    const sub = [exDate(T.date), T.typeName, T.topic && T.topic !== T.title ? T.topic : ""].filter(Boolean).join(" · ");
    openSheet(T.title || "מבחן", sub, h("div", null,
      h("div.students-head", null, h("h3", null, "תלמידים"), h("span.muted", null, `ציון ${T.min}–${T.max} · Enter עובר לתלמיד הבא`)),
      T.students.length ? list : h("div.empty-state", null, "לא נמצאו תלמידים בקבוצה")), [delBtn, info, saveBtn]);
    sheetGuard = () => !dirty() || confirm("יש ציונים שלא נשמרו. לסגור בלי לשמור?");
    paintInfo();
  }

  async function loadSummary() {
    if (window.PX_LOAD) await window.PX_LOAD();      // the principal: thresholds are kept on the bot
    const bar = $("#sumBar"), out = $("#sumOut");
    if (!sm.form) {
      out.replaceChildren(loading("טוען את הכיתות שלך…"));
      try { sm.form = await api("/api/summary/options"); }
      catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); return; }
      const t = todayISO(), ds = sm.form.divisions;
      const span = d => parseISO(fromDmy(d.to)) - parseISO(fromDmy(d.from));
      const cur = ds.filter(d => fromDmy(d.from) <= t && t <= fromDmy(d.to)).sort((x, y) => span(x) - span(y))[0] || ds[0];
      sm.div = cur.id; sm.from = fromDmy(cur.from); sm.to = fromDmy(cur.to);
      if (sm.form.objects.length <= 6) sm.form.objects.forEach(o => sm.picked.add(o.id));
    }
    paintSumBar();
    if (sm.data) paintSum();
    else if (sm.picked.size) smRefresh(true);
    else out.replaceChildren(h("div.empty-state", null, "בחרו כיתות או קבוצות כדי לראות תמונת מצב"));
  }
  let smSeq = 0, smTimer = 0;
  /** The selection or the period changed: read again (soon), and keep what is on screen until the new numbers arrive. */
  function smRefresh(now) {
    clearTimeout(smTimer);
    if (!sm.picked.size) { smSeq++; sm.data = null; sm.busy = ""; $("#sumOut").classList.remove("smx-busy"); paintStatus();
      $("#sumOut").replaceChildren(h("div.empty-state", null, "בחרו כיתות או קבוצות כדי לראות תמונת מצב")); return; }
    sm.busy = "מעדכן…"; paintStatus();
    if (sm.data) $("#sumOut").classList.add("smx-busy");
    smTimer = setTimeout(fetchSummary, now ? 0 : 900);
  }
  function paintStatus() { const el = $("#sumStatus"); if (el) { el.textContent = sm.busy || ""; el.hidden = !sm.busy; } }

  function paintSumBar() {
    const bar = $("#sumBar"), f = sm.form;
    const picked = f.objects.filter(o => sm.picked.has(o.id));
    const pick = h("button.btn.ghost", { type: "button", on: { click: openPicker } }, icon("plus"), picked.length ? "שינוי בחירה" : "בחירת כיתות וקבוצות");
    const sel = h("div.smx-sel-chips", null, picked.slice(0, 6).map(o => { const i = objInfo(o);
      return h("span.smx-pc", { title: o.label }, h("span", null, o.group ? `${i.subject}${i.cls ? " · " + i.cls : ""}${i.teacher ? " · " + i.teacher : ""}` : o.label),
        h("button", { type: "button", "aria-label": `הסרת ${o.label}`, on: { click: () => { sm.picked.delete(o.id); paintSumBar(); smRefresh(); } } }, icon("close"))); }),
      picked.length > 6 ? h("span.smx-pc.more", null, `+${picked.length - 6}`) : null,
      picked.length > 1 ? h("button.smx-clear", { type: "button", on: { click: () => { sm.picked.clear(); paintSumBar(); smRefresh(true); } } }, "ניקוי") : null);
    const now = todayISO();
    const quick = window.NO_COVER_RANK ? [["week", "השבוע", weekKey(now)], ["cal", "החודש", now.slice(0, 8) + "01"], ["d30", "30 יום", addDays(now, -29)], ["year", "מתחילת השנה", schoolYearStart()]]
      .map(([k, t, a]) => h("button.chip", { type: "button", class: sm.quick === k ? "on" : "", on: { click: () => { sm.quick = k; sm.custom = true; sm.from = a; sm.to = now; paintSumBar(); smRefresh(); } } }, t)) : [];
    const chips = f.divisions.map(d => h("button.chip", { type: "button", class: !sm.custom && sm.div === d.id ? "on" : "", on: { click: () => {
      sm.quick = ""; sm.custom = false; sm.div = d.id; sm.from = fromDmy(d.from); sm.to = fromDmy(d.to); paintSumBar(); smRefresh(); } } }, d.label));
    chips.push(h("button.chip", { type: "button", class: sm.custom && !sm.quick ? "on" : "", on: { click: () => { sm.quick = ""; sm.custom = true; paintSumBar(); } } }, "תאריכים"));
    chips.unshift(...quick);
    const dates = sm.custom && !sm.quick ? dateRange({ from: sm.from, to: sm.to, onApply: (a, b) => { sm.from = a; sm.to = b; paintSumBar(); smRefresh(); } }) : null;
    const go = h("span.smx-status", { id: "sumStatus", role: "status", hidden: !sm.busy }, sm.busy);
    bar.replaceChildren(...[h("div.smx-pick", null, pick, go), picked.length ? sel : null, h("div.chips", null, chips), dates].filter(Boolean));
  }

  // Smart School names: a class ("ח' 1"), or a group: "teacher, subject, class", or "subject, class" when it has no teacher
  const CLS_RE = /^(?:[א-ת]'\s*\d+\s*)+$/;
  function objInfo(o) {
    if (o.info) return o.info;
    const parts = o.label.split(",").map(x => x.trim()).filter(Boolean);
    let info;
    if (!o.group) info = { title: o.label, sub: "כיתה", teacher: "", subject: "", cls: o.label };
    else if (parts.length >= 3) info = { title: parts.slice(1, -1).join(", "), teacher: parts[0], subject: parts.slice(1, -1).join(", "), cls: parts[parts.length - 1] };
    else if (parts.length === 2 && CLS_RE.test(parts[1])) info = { title: parts[0], teacher: "", subject: parts[0], cls: parts[1] };
    else if (parts.length === 2) info = { title: parts[1], teacher: parts[0], subject: parts[1], cls: "" };
    else info = { title: o.label, teacher: "", subject: "", cls: "" };
    if (o.group) info.sub = `${info.teacher || "ללא מורה"}${info.cls ? " · " + info.cls : ""}`;
    info.grades = [...new Set((info.cls.match(/[א-ת]'/g) || []))];
    return (o.info = info);
  }
  const MAX_PICK = 24;

  function openPicker() {
    const f = sm.form, all = f.objects;
    const flt = { q: "", kind: "", teacher: "", subject: "", grade: "" };
    const uniq = k => [...new Set(all.flatMap(o => [].concat(objInfo(o)[k])).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
    const opts = { teacher: uniq("teacher"), subject: uniq("subject"), grade: uniq("grades") };
    const veil = h("div.smx-veil", { role: "dialog", "aria-modal": "true", "aria-label": "בחירת כיתות וקבוצות" });
    const before = [...sm.picked].sort().join();
    const close = () => { document.removeEventListener("keydown", onKey); veil.remove(); paintSumBar(); if ([...sm.picked].sort().join() !== before) smRefresh(true); };
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    veil.addEventListener("mousedown", e => { if (e.target === veil) close(); });

    const q = h("input", { type: "search", placeholder: "חיפוש לפי כיתה, מקצוע או מורה", "aria-label": "חיפוש", autocomplete: "off",
      on: { input: e => { flt.q = e.target.value.trim(); draw(); } } });
    const search = h("label.smx-search", null, icon("search"), q);
    const seg = h("div.seg.smx-seg", { role: "tablist" }, [["", "הכול"], ["c", "כיתות"], ["g", "קבוצות"]].map(([k, t]) =>
      h("button", { type: "button", role: "tab", "data-k": k, on: { click: () => { flt.kind = k; draw(); } } }, t)));
    const sel = (key, label) => opts[key].length > 1 ? h("select.smx-sel", { "aria-label": label, on: { change: e => { flt[key] = e.target.value; e.target.classList.toggle("set", !!e.target.value); draw(); } } },
      h("option", { value: "" }, label), opts[key].map(v => h("option", { value: v }, v))) : null;
    const selects = ["grade", "teacher", "subject"].map(k => sel(k, { grade: "כל השכבות", teacher: "כל המורים", subject: "כל המקצועות" }[k])).filter(Boolean);
    const resetF = h("button.smx-clear", { type: "button", on: { click: () => { Object.assign(flt, { q: "", kind: "", teacher: "", subject: "", grade: "" }); q.value = ""; veil.querySelectorAll(".smx-sel").forEach(x => { x.value = ""; x.classList.remove("set"); }); draw(); } } }, "ניקוי סינון");
    const list = h("div.smx-list"), count = h("b"), allBtn = h("button.btn.ghost", { type: "button" }), clr = h("button.btn.ghost", { type: "button", on: { click: () => { sm.picked.clear(); draw(); } } }, "ניקוי בחירה");

    const shown = () => all.filter(o => {
      const i = objInfo(o);
      if (flt.kind === "c" && o.group) return false;
      if (flt.kind === "g" && !o.group) return false;
      if (flt.teacher && i.teacher !== flt.teacher) return false;
      if (flt.subject && i.subject !== flt.subject) return false;
      if (flt.grade && !i.grades.includes(flt.grade)) return false;
      return !flt.q || o.label.includes(flt.q);
    });
    function toggle(o, on) {
      if (on) { if (sm.picked.size >= MAX_PICK && !sm.picked.has(o.id)) { toast(`אפשר לבחור עד ${MAX_PICK}`, true); return false; } sm.picked.add(o.id); }
      else sm.picked.delete(o.id);
      return true;
    }
    function draw() {
      seg.querySelectorAll("button").forEach(b => { b.classList.toggle("on", b.dataset.k === flt.kind); b.setAttribute("aria-selected", b.dataset.k === flt.kind); });
      const rows = shown();
      const card = o => {
        const i = objInfo(o), on = sm.picked.has(o.id);
        const cb = h("input", { type: "checkbox", checked: on, "aria-label": o.label });
        const el = h("label.smx-card", { class: on ? "on" : "" }, cb,
          h("span.smx-tx", null, h("b", null, i.title), h("small", null, i.sub)));
        cb.addEventListener("change", () => { if (!toggle(o, cb.checked)) cb.checked = false; el.classList.toggle("on", cb.checked); status(); });
        return el;
      };
      const part = (title, arr) => arr.length ? [h("div.smx-h", null, h("span", null, title), h("em", null, arr.length)), h("div.smx-grid", null, arr.map(card))] : [];
      put(list, part("כיתות", rows.filter(o => !o.group)), part("קבוצות לימוד", rows.filter(o => o.group)),
        rows.length ? null : h("div.smx-none", null, "לא נמצאה כיתה או קבוצה שמתאימות לסינון"));
      status();
    }
    function status() {
      const rows = shown(), every = rows.length && rows.every(o => sm.picked.has(o.id));
      count.textContent = sm.picked.size;
      allBtn.textContent = every ? "ביטול סימון המוצגים" : `סימון כל המוצגים (${rows.length})`;
      allBtn.disabled = !rows.length;
      resetF.hidden = !(flt.q || flt.kind || flt.teacher || flt.subject || flt.grade);
      clr.disabled = !sm.picked.size;
    }
    allBtn.onclick = () => {
      const rows = shown(), every = rows.every(o => sm.picked.has(o.id));
      for (const o of rows) { if (!toggle(o, !every)) break; }
      draw();
    };
    const done = h("button.btn.primary", { type: "button", on: { click: close } }, "סיום");
    veil.append(h("div.smx-box", null,
      h("div.smx-top", null, h("div", null, h("h2", null, "בחירת כיתות וקבוצות"), h("p", null, "אפשר לסנן ולסמן כמה שרוצים. כיתה והקבוצות שלה לא נספרות פעמיים.")),
        h("button.icon-btn", { type: "button", "aria-label": "סגירה", on: { click: close } }, icon("close"))),
      h("div.smx-tools", null, search, h("div.smx-filters", null, seg, selects), h("div.smx-quick", null, allBtn, resetF)),
      list,
      h("div.smx-foot", null, h("span", null, "נבחרו ", count, ` מתוך ${MAX_PICK} לכל היותר`), h("div.smx-acts", null, clr, done))));
    document.body.append(veil);
    draw();
    if (window.matchMedia("(hover: hover)").matches) q.focus();
  }

  async function fetchSummary() {
    const my = ++smSeq, out = $("#sumOut"), ids = [...sm.picked], dates = sm.custom ? [dmy(sm.from), dmy(sm.to)] : null;
    const all = { students: [], events: [] }, seen = new Set(), seenS = new Set();
    const picked = sm.form.objects.filter(o => sm.picked.has(o.id));
    if (!sm.data) out.replaceChildren(loading("קורא מסמארט סקול…"));
    sm.busy = "מעדכן…"; paintStatus();
    try {
      for (let i = 0; i < ids.length; i += 4) {
        if (ids.length > 4) { sm.busy = `מעדכן… (${Math.min(i + 4, ids.length)} מתוך ${ids.length})`; paintStatus(); }
        const r = await api("/api/summary", { method: "POST", body: { objects: ids.slice(i, i + 4), division: sm.div, dates } });
        if (my !== smSeq) return;                       // the selection changed meanwhile
        for (const s of r.students) { const k = s.s + "|" + s.c; if (!seenS.has(k)) { seenS.add(k); all.students.push(s); } }
        for (const e of r.events) { const k = [e.s, e.c, e.t, e.d, e.h].join("|"); if (!seen.has(k)) { seen.add(k); all.events.push(e); } }
      }
    } catch (err) {
      if (my !== smSeq) return;
      sm.busy = ""; paintStatus(); out.classList.remove("smx-busy"); sm.data = null;
      out.replaceChildren(h("div.empty-state", null, err.message)); return;
    }
    const div = sm.form.divisions.find(d => d.id === sm.div);
    sm.scope = { names: picked.map(o => { const i = objInfo(o); return o.group ? `${i.subject}${i.cls ? " " + i.cls : ""}` : o.label; }),
      period: sm.custom ? "תאריכים" : (div ? div.label : ""), from: sm.from, to: sm.to };
    sm.data = all; sm.notes = null; sm.open = null; sm.f = { c: "", m: "", u: "" }; sm.busy = ""; paintStatus();
    out.classList.remove("smx-busy");
    paintSum();
    api("/api/summary", { method: "POST", body: { what: "notes", objects: ids.slice(0, 12) } })
      .then(r => { if (my === smSeq) { sm.notes = r.notes; paintSum(); } }).catch(() => {});
  }

  function weekKey(iso_) { return addDays(iso_, -parseISO(iso_).getDay()); }
  function bars(rows, total) {
    return h("div.sm-bars", null, rows.map(([label, n]) => h("div.sm-bar", null,
      h("span.sb-l", null, label),
      h("span.sb-t", null, h("i", { style: `width:${total ? Math.max(2, n / total * 100) : 0}%` })),
      h("b", null, n))));
  }

  function paintSum() {
    const out = $("#sumOut"), D = sm.data;
    if (!D) return;
    const F = sm.f, partial = !!(F.m || F.u);
    const base = D.events.filter(e => (!F.c || e.c === F.c) && (!F.m || e.m === F.m) && (!F.u || e.u === F.u));
    const types = [...new Set(base.map(e => e.t))].sort((a, b) => base.filter(e => e.t === b).length - base.filter(e => e.t === a).length);
    const on = types.filter(t => !sm.off.has(t));
    const ev = base.filter(e => on.includes(e.t) && (!sm.onlyUnj || !e.j));
    if (!D.events.length && !D.students.length) { out.replaceChildren(h("div.empty-state", null, "אין נתונים בבחירה הזו")); return; }
    const typeChips = h("div.chips.sm-types", null, types.map(t => h("button.chip", { type: "button", class: sm.off.has(t) ? "" : "on", style: sm.off.has(t) ? "" : `background:${tColor(t)};border-color:${tColor(t)}`,
      on: { click: () => { sm.off.has(t) ? sm.off.delete(t) : sm.off.add(t); paintSum(); } } }, `${t} ${base.filter(e => e.t === t).length}`)),
      h("button.chip", { type: "button", class: sm.onlyUnj ? "on" : "", on: { click: () => { sm.onlyUnj = !sm.onlyUnj; paintSum(); } } }, "ללא מוצדקים"));

    const dist = (get) => [...new Set(get.filter(Boolean))].sort((x, y) => x.localeCompare(y, "he"));
    const fsel = (key, label, vals) => vals.length > 1 ? h("select.smx-sel", { "aria-label": label, class: F[key] ? "set" : "", on: { change: e => { F[key] = e.target.value; sm.open = null; paintSum(); } } },
      h("option", { value: "" }, label), vals.map(v => h("option", { value: v, selected: F[key] === v }, v))) : null;
    const fRow = [fsel("c", "כל הכיתות", dist([...D.students.map(s => s.c), ...D.events.map(e => e.c)])), fsel("m", "כל המקצועות", dist(D.events.map(e => e.m))),
      fsel("u", "כל המורים", dist(D.events.map(e => e.u)))].filter(Boolean);
    const filters = fRow.length ? h("div.smx-fbar", null, h("span.muted", null, "סינון התוצאות:"), fRow,
      (F.c || F.m || F.u) ? h("button.smx-clear", { type: "button", on: { click: () => { sm.f = { c: "", m: "", u: "" }; sm.open = null; paintSum(); } } }, "ניקוי סינון") : null) : null;

    // numbers
    const by = new Map();
    for (const t of on) by.set(t, ev.filter(e => e.t === t).length);
    const stud = new Set(ev.filter(e => !T_GOOD.has(e.t)).map(e => e.s + "|" + e.c));
    const stats = h("div.sm-stats", null,
      ...[...by].slice(0, 4).map(([t, n]) => h("div.stat", null, h("b", { style: `color:${tColor(t)}` }, n), h("span", null, t))),
      h("div.stat", null, h("b", null, stud.size), h("span", null, "תלמידים עם אירוע")),
      sm.notes ? h("div.stat", null, h("b", null, Object.values(sm.notes).reduce((a, n) => a + n, 0)), h("span", null, "הערות מעקב (כל השנה)")) : null);

    // donut, its legend under it
    const tot = ev.length, R = 52, C = 2 * Math.PI * R, parts = [...by].filter(([, n]) => n), gap = parts.length > 1 ? 2.5 : 0;
    let acc = 0;
    const donut = sv("svg", { viewBox: "0 0 140 140", class: "sm-donut", role: "img", "aria-label": "התפלגות אירועים לפי סוג" },
      ...parts.map(([t, n]) => { const len = n / tot * C, seen = Math.max(1.5, len - gap), c = sv("circle", { cx: 70, cy: 70, r: R, fill: "none", stroke: tColor(t), "stroke-width": 22,
        "stroke-dasharray": `${seen} ${C - seen}`, "stroke-dashoffset": -acc, transform: "rotate(-90 70 70)" }, sv("title", null, `${t}: ${n}`)); acc += len; return c; }),
      sv("text", { x: 70, y: 72, "text-anchor": "middle", class: "sm-donut-n" }, tot), sv("text", { x: 70, y: 88, "text-anchor": "middle", class: "sm-donut-l" }, "אירועים"));
    const legend = sortable("sm-type", [...by], [["סוג", x => x[0]], ["אירועים", x => x[1]]], list => h("div.db-legend", null, list.map(([t, n]) => h("div", null, h("i", { style: `background:${tColor(t)}` }), h("span", null, t),
      h("b", null, n), h("small", null, tot ? `${Math.round(n / tot * 100)}%` : "")))), [1, -1]);
    const pie = h("section.sm-card", null, h("h3", null, "לפי סוג אירוע"), h("div.db-pie", null, donut, legend));

    // weeks
    const wk = new Map();
    for (const e of ev) { const k = weekKey(e.d); const m = wk.get(k) || wk.set(k, new Map()).get(k); m.set(e.t, (m.get(e.t) || 0) + 1); }
    const weeks = [...wk.keys()].sort(), total = m => [...m.values()].reduce((a, b) => a + b, 0), max = Math.max(1, ...[...wk.values()].map(total)), every = Math.ceil(weeks.length / 10);
    const tip = h("div.db-tip", { role: "status" });
    const trend = h("section.sm-card.wide.db-time", null, h("h3", null, "לפי שבוע"), weeks.length ? [h("div.db-cols", null, weeks.map((k, i) => {
      const m = wk.get(k), p = hebParts(parseISO(k)), text = `שבוע ${p ? p.day + " " + p.month : dm(k)}: ${total(m)} (${[...m].map(([t, n]) => `${t} ${n}`).join(", ")})`;
      const show = () => { tip.textContent = text; };
      return h("button.db-col", { type: "button", title: text, "aria-label": text, on: { click: show, mouseenter: show, focus: show } },
        h("span.db-stack", null, h("b", null, total(m)), on.filter(t => m.get(t)).map(t => h("i", { style: `height:${m.get(t) / max * 82}%;background:${tColor(t)}` }))),
        h("small", null, i % every === 0 ? dm(k) : "\u00a0"));
    })), tip] : h("div.muted", null, "אין אירועים"));

    // weekday x hour
    const grid = new Map(); let gmax = 0;
    for (const e of ev) if (e.h) { const k = parseISO(e.d).getDay() + "-" + e.h; grid.set(k, (grid.get(k) || 0) + 1); gmax = Math.max(gmax, grid.get(k)); }
    const hrs = [...new Set(ev.filter(e => e.h).map(e => e.h))].sort((a, b) => a - b), days = [0, 1, 2, 3, 4, 5];
    const heat = h("section.sm-card", null, h("h3", null, "מתי זה קורה"),
      hrs.length ? h("div.sm-heat", { style: `--cols:${days.length}` }, h("span"), days.map(d => h("span.hh", null, "יום " + "אבגדהוש"[d] + "׳")),
        hrs.flatMap(hr => [h("span.hh", null, `שעה ${hr}`), ...days.map(d => { const n = grid.get(d + "-" + hr) || 0;
          return h("span.hc", { title: `${DAYS[d]} שעה ${hr}: ${n}`, style: n ? `background:color-mix(in srgb, var(--danger) ${Math.round(18 + n / gmax * 72)}%, transparent)` : "" }, n || ""); })]))
        : h("div.muted", null, "אין נתוני שעה"));

    // classes / subjects
    const cnt = (key) => { const m = new Map(); for (const e of ev) { const k = e[key] || "—"; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => a[0].localeCompare(b[0], "he")); };
    const classes = cnt("c"), subjects = cnt("m");
    const nameNum = name => [[name, x => x[0]], ["אירועים", x => x[1]]];
    const classCard = classes.length > 1 ? h("section.sm-card", null, h("h3", null, "לפי כיתה"), sortable("sm-cls", classes, nameNum("כיתה"), list => bars(list, Math.max(...classes.map(x => x[1]))), [0, 1])) : null;
    const subjCard = subjects.length > 1 ? h("section.sm-card", null, h("h3", null, "לפי מקצוע"), sortable("sm-subj", subjects, nameNum("מקצוע"), list => bars(list, Math.max(...subjects.map(x => x[1]))), [0, 1])) : null;

    // students: alphabetical, never ordered by severity; a flag over the threshold
    const flagOf = r => !partial && r.bad && (r.l ? r.bad / r.l * 100 >= sm.pct : r.bad >= (window.PX_N || 5));
    const rows = D.students.filter(s => !F.c || s.c === F.c).map(s => {
      const mine = ev.filter(e => e.s === s.s && e.c === s.c);
      const bad = mine.filter(e => !T_GOOD.has(e.t)).length;
      return { ...s, mine, bad, byT: on.map(t => mine.filter(e => e.t === t).length), n: sm.notes ? (sm.notes[s.s] || 0) : null };
    }).sort((a, b) => a.c.localeCompare(b.c, "he") || a.s.localeCompare(b.s, "he"));
    const shown = rows.filter(r => (!partial || r.mine.length) && (!sm.onlyFlag || flagOf(r)));
    const heads = [["s", "תלמיד", r => r.s], ["c", "כיתה", r => r.c], ["l", "שיעורים", r => r.l || 0], ...on.map((t, i) => ["t:" + t, t, r => r.byT[i]]),
      ...(sm.notes ? [["n", "הערות", r => r.n || 0]] : []), ["p", "אחוז", r => (r.l ? r.bad / r.l : 0)]];
    const by_ = sm.sort && heads.find(x => x[0] === sm.sort.k);
    if (by_) shown.sort((a, b) => sortCmp(by_[2](a), by_[2](b)) * sm.sort.dir);
    const setSort = (k) => { const same = sm.sort && sm.sort.k === k; sm.sort = { k, dir: same ? -sm.sort.dir : k === "s" || k === "c" ? 1 : -1 }; paintSum(); };
    const arrow = k => (sm.sort && sm.sort.k === k ? (sm.sort.dir > 0 ? " ▲" : " ▼") : " ↕");
    // the threshold acts at once (each step of the arrows, each digit); with a subject/teacher filter the percent means nothing, so it says so
    let pctT;
    const pctIn = h("input.input.sm-pct", { type: "number", inputmode: "numeric", min: 1, max: 100, value: sm.pct, "aria-label": "אחוז סף", disabled: partial, on: { input: e => {
      const v = Math.round(Number(e.target.value)); if (!(v >= 1 && v <= 100)) return;
      sm.pct = v; try { localStorage.setItem("sumPct", v); } catch (x) { /* no storage */ }
      if (window.PX_SAVE_PCT) window.PX_SAVE_PCT(v);
      clearTimeout(pctT); pctT = setTimeout(() => { paintSum(); const n = document.querySelector(".sm-pct"); if (n) { n.focus(); n.select?.(); } }, 350); } } });
    const haveLessons = rows.some(r => r.l > 0), nFlag = rows.filter(flagOf).length;
    const pctOn = haveLessons && !partial;
    const flagBar = h("div.sm-flagbar", null,
      h("div.sm-flagrow", null,
        h("span", null, haveLessons ? "🚩 דגל לתלמיד שהאירועים השליליים שלו הם לפחות" : "🚩 דגל לתלמיד עם לפחות 5 אירועים שליליים (בדוח אין מספר שיעורים, אז לא מחשבים אחוז)"),
        haveLessons ? pctIn : null, haveLessons ? h("span", null, "% מהשיעורים שלו") : null),
      h("div.sm-flagrow", null,
        partial ? h("span.muted", null, "הדגלים כבויים כשמסננים לפי מקצוע או מורה, כי מספר השיעורים הוא של כל התלמיד.")
          : [h("b.sm-flagn", null, `${nFlag} מתוך ${rows.length}`), h("span", null, "תלמידים מסומנים בדגל"),
             h("button.chip", { type: "button", class: sm.onlyFlag ? "on" : "", on: { click: () => { sm.onlyFlag = !sm.onlyFlag; paintSum(); } } }, sm.onlyFlag ? "מציג רק מסומנים ✓" : "להציג רק מסומנים")]),
      haveLessons && !partial ? h("div.muted.sm-flaghow", null, "איך מחשבים: אירועים שליליים ÷ שיעורים של התלמיד. למשל 2 אירועים ב-20 שיעורים = 10%. מעלים את המספר ← פחות תלמידים מסומנים.") : null);
    const evList = r => h("div.sm-evs", null, r.mine.slice().sort((a, b) => b.d.localeCompare(a.d) || a.h - b.h).map(e =>
      h("div", null, h("i", { style: `background:${tColor(e.t)}` }), h("b", null, e.t), h("span", null, `${dayName(e.d)} ${dm(e.d)}${e.h ? ` · שעה ${e.h}` : ""}`),
        h("span.muted", null, [e.m, e.u].filter(Boolean).join(" · ")), e.j ? h("span.tag", null, "מוצדק") : null)));
    const pctOf = r => !partial && r.l && r.bad ? `${(r.bad / r.l * 100).toFixed(1).replace(/\.0$/, "")}%` : "";
    const cardSort = h("div.sort-ctl", null, h("span", null, "מיון:"), heads.map(([k, t]) => h("button", { type: "button", class: sm.sort && sm.sort.k === k ? "on" : "", on: { click: () => setSort(k) } }, t, arrow(k))));
    const cardsList = h("div.sm-cards", null, cardSort, shown.map(r => {
      const open = sm.open === r.s + "|" + r.c, fl = flagOf(r), toggle = () => { sm.open = open ? null : r.s + "|" + r.c; paintSum(); };
      return h("div.sm-stu", { class: (fl ? "flag " : "") + (open ? "open" : ""), tabindex: r.mine.length ? 0 : null, on: r.mine.length ? { click: toggle } : {} },
        h("div.sm-stu-top", null, h("b.sm-stu-name", null, r.s), fl ? h("span.sm-flag", null, "🚩 דגל") : null, pctOf(r) ? h("span.sm-stu-pct", null, pctOf(r)) : null),
        h("div.sm-stu-tags", null, on.map((t, i) => r.byT[i] ? h("span.sm-stu-tag", { style: `background:${tColor(t)}` }, `${t} ${r.byT[i]}`) : null),
          r.n ? h("span.sm-stu-note", null, `📄 ${r.n}`) : null, r.l ? h("span.muted", null, `${r.l} שיעורים`) : null,
          !r.mine.length ? h("span.muted", null, "אין אירועים") : null),
        open ? evList(r) : null);
    }));
    const tbl = h("table.sm-table", null,
      h("thead", null, h("tr", null, heads.map(([k, t]) => h("th.sm-th-sort", { "aria-sort": sm.sort && sm.sort.k === k ? (sm.sort.dir > 0 ? "ascending" : "descending") : null },
        h("button", { type: "button", style: k.startsWith("t:") ? `color:${tColor(t)}` : "", on: { click: () => setSort(k) } }, t, arrow(k)))), h("th"))),
      h("tbody", null, shown.flatMap(r => {
        const open = sm.open === r.s + "|" + r.c, fl = flagOf(r);
        const tr = h("tr", { class: (fl ? "flag " : "") + (open ? "open" : ""), tabindex: r.mine.length ? 0 : null, on: r.mine.length ? { click: () => { sm.open = open ? null : r.s + "|" + r.c; paintSum(); },
          keydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sm.open = open ? null : r.s + "|" + r.c; paintSum(); } } } : {} },
          h("td", null, r.s), h("td", null, r.c), h("td", null, r.l || "—"), r.byT.map(n => h("td", { class: n ? "" : "zero" }, n)),
          sm.notes ? h("td", { class: r.n ? "" : "zero" }, r.n) : null,
          h("td", null, pctOf(r) || "—"),
          h("td", null, fl ? h("span.sm-flag", { title: "מעל הסף שהגדרתם" }, "דגל") : null));
        if (!open) return [tr];
        const det = h("tr.sm-det", null, h("td", { colspan: 5 + on.length + (sm.notes ? 1 : 0) }, evList(r)));
        return [tr, det];
      })));
    const dl = h("button.btn.dl", { type: "button", on: { click: () => csvOut(shown, on) } }, icon("download"), "אקסל");
    const tableCard = h("section.sm-card.wide", null, h("div.sm-th", null, h("h3", null, `לפי תלמיד (${shown.length})`), dl), flagBar,
      shown.length ? [h("div.sm-scroll", null, tbl), cardsList] : h("div.muted", null, "אין תלמידים לתצוגה"),
      h("p.muted.sm-foot", null, partial ? "בסינון לפי מקצוע או מורה אין אחוזים ודגלים, כי מספר השיעורים הוא של כל התלמיד." : "לחיצה על כותרת ממיינת. אחוז = אירועים מכלל השיעורים של התלמיד בתקופה."));

    const sc = sm.scope, scope = sc ? h("div.smx-scope", null, h("b", null, sc.names.slice(0, 4).join(" · ") + (sc.names.length > 4 ? ` ועוד ${sc.names.length - 4}` : "")),
      h("span", null, `${sc.period} · ${dm(sc.from)}–${dm(sc.to)}`)) : null;
    for (const [card, t] of [[trend, `${weeks.length} שבועות`], [pie, `${tot} אירועים`], [heat, `${tot} אירועים`], [classCard, `${classes.length} כיתות`], [subjCard, `${subjects.length} מקצועות`], [tableCard, `${shown.length} תלמידים`]]) if (card) card.dataset.nav = t;
    out.replaceChildren(...[scope, filters, typeChips, stats, trend, h("div.sm-grid", null, pie, heat, classCard, subjCard), tableCard].filter(Boolean));
  }

  function csvOut(rows, types) {
    const q = v => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["תלמיד", "כיתה", "שיעורים", ...types, "הערות מעקב"].map(q).join(",")];
    for (const r of rows) lines.push([r.s, r.c, r.l, ...r.byT, r.n === null ? "" : r.n].map(q).join(","));
    const a = h("a", { href: URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })), download: `תמונת-מצב-${sm.from}-${sm.to}.csv` });
    document.body.append(a); a.click(); a.remove(); toast("✓ הקובץ ירד");
  }
  $("#sumBack").onclick = () => showView("week");
  $("#sumOpen").onclick = () => showView("sum");

  // ── covered lessons: everyone, summed per teacher ─────────────────────
  const fills = { from: null, to: null, group: "who", teacher: "", data: null, ready: false };
  function schoolYearStart() { const t = new Date(); return `${t.getMonth() >= 8 ? t.getFullYear() : t.getFullYear() - 1}-09-01`; }
  function monthRange(offset) {
    const t = new Date(); const a = new Date(t.getFullYear(), t.getMonth() + offset, 1), b = new Date(t.getFullYear(), t.getMonth() + offset + 1, 0);
    return [iso(a), iso(b)];
  }
  function hebShortISO(s) { const p = hebParts(parseISO(s)); return p ? `${p.day} ב${p.month}` : ""; }

  async function loadFills() {
    const bar = $("#fillsBar"), out = $("#fillsOut");
    if (!fills.ready) {
      [fills.from, fills.to] = monthRange(0);
      fills.ready = true;
    }
    async function fetchRows() {
      out.replaceChildren(loading("קורא את מילויי המקום משוטף…"));
      try { fills.data = await api(`/api/fills?from=${fills.from}&to=${fills.to}`); }
      catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); return; }
      paintOut();
    }
    function setRange(a, b) { fills.from = a; fills.to = b; paintBar(); fetchRows(); }
    function paintBar() {
      const m0 = monthRange(0), m1 = monthRange(-1);
      const is = (a, b) => fills.from === a && fills.to === b;
      const chip = (t, a, b) => h("button.chip", { type: "button", class: is(a, b) ? "on" : "", on: { click: () => setRange(a, b) } }, t);
      const seg = h("div.seg-scroll", null, h("div.seg", { role: "tablist", "aria-label": "סיכום לפי" }, [["who", "מורה"], ["month", "חודש"], ["day", "יום"], ["cls", "כיתה"], ["inst", "במקום מי"]].map(([k, t]) =>
        h("button", { type: "button", role: "tab", class: fills.group === k ? "on" : "", on: { click: () => { fills.group = k; paintBar(); paintOut(); } } }, t))));
      const dl = h("button.btn.dl", { type: "button", on: { click: async () => {
        dl.disabled = true; const keep = [...dl.childNodes]; put(dl, "מכין…");
        try {
          const q = `from=${fills.from}&to=${fills.to}`;
          if (tg) { await api(`/api/fills?${q}&format=telegram`); toast("✓ הדוח נשלח אליך בטלגרם"); }
          else {
            const res = await fetch(`/api/fills?${q}&format=xlsx`, { credentials: "same-origin" });
            if (!res.ok) throw new Error(`שגיאה (${res.status})`);
            const a = h("a", { href: URL.createObjectURL(await res.blob()), download: `מילויי-מקום-${fills.from}-${fills.to}.xlsx` });
            document.body.append(a); a.click(); a.remove(); toast("✓ הקובץ ירד");
          }
        } catch (err) { toast(err.message, true); }
        dl.disabled = false; put(dl, ...keep);
      } } }, icon("download"), tg ? "בטלגרם" : "אקסל");
      fills.dl = dl;
      bar.replaceChildren(
        h("div.chips", null, chip("החודש", ...m0), chip("חודש קודם", ...m1), chip("כל השנה", schoolYearStart(), iso(new Date()))),
        dateRange({ from: fills.from, to: fills.to, onApply: setRange }),
        seg);
    }
    function paintOut() {
      const rows0 = (fills.data && fills.data.rows) || [];
      const teachers = [...new Set(rows0.map(r => r.sub).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
      const rows = rows0.filter(r => !fills.teacher || r.sub === fills.teacher);
      const today = (fills.data && fills.data.today) || todayISO();
      const sel = h("select.input", { "aria-label": "מורה", on: { change: e => { fills.teacher = e.target.value; paintOut(); } } },
        h("option", { value: "" }, "כל המורים"), teachers.map(t => h("option", { value: t, selected: fills.teacher === t }, t)));
      const stats = h("div.stats", null,
        h("div.stat", null, h("b", null, rows.length), h("span", null, "שעות")),
        h("div.stat", null, h("b", null, new Set(rows.map(r => r.sub)).size), h("span", null, "מורים")),
        h("div.stat", null, h("b", null, rows.filter(r => r.type === "שעה נוספת").length), h("span", null, "שעות נוספות")));
      const keyOf = r => {
        switch (fills.group) {
          case "who": return [r.sub || "—", r.sub || "ללא שם", 1];
          case "month": { const d = parseISO(r.iso); return [r.iso.slice(0, 7), `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, 0]; }
          case "day": return [r.iso, `${dayName(r.iso)} ${dm(r.iso)} · ${hebShortISO(r.iso)}`, 0];
          case "cls": return [r.classes || "—", r.classes || "ללא כיתה", 1];
          default: return [r.instead || "—", r.instead ? `במקום ${r.instead}` : "ללא מורה נעדר", 1];
        }
      };
      const groups = new Map();
      rows.forEach(r => { const [k, label, mode] = keyOf(r); (groups.get(k) || groups.set(k, { k, label, mode, rows: [] }).get(k)).rows.push(r); });
      const arr = [...groups.values()].sort((a, b) => a.mode === 0 ? b.k.localeCompare(a.k) : b.rows.length - a.rows.length || a.label.localeCompare(b.label, "he"));
      const rowEl = r => h("div.fl-row", { class: r.iso > today ? "future" : "" },
        h("b", null, `${dayName(r.iso)} ${dm(r.iso)}`), h("span.muted", null, hebShortISO(r.iso)),
        h("span", null, `שעה ${r.hour}`),
        fills.group === "who" ? null : h("span", null, r.sub),
        h("span", null, [r.classes, r.subject].filter(Boolean).join(" · ")),
        r.instead && fills.group !== "inst" ? h("span.muted", null, `במקום ${r.instead}`) : null,
        r.type === "שעה נוספת" ? h("span.tag", null, "שעה נוספת") : null,
        r.iso > today ? h("span.tag", null, "בקרוב") : null);
      out.replaceChildren(h("div.fills-top", null, sel, fills.dl), stats,
        ...(arr.length ? arr.map(g => h("details.fl-group", null,
          h("summary", null, h("span", null, g.label), h("span.count", null, `${g.rows.length} ${g.rows.length === 1 ? "שעה" : "שעות"}`)),
          h("div.fl-list", null, g.rows.slice().sort((a, b) => b.iso.localeCompare(a.iso) || a.hour - b.hour).map(rowEl))))
          : [h("div.empty-state", null, "אין מילויי מקום בטווח הזה")]));
    }
    paintBar();
    if (!fills.data) fetchRows(); else paintOut();
  }

  // ── מבט על: a dashboard of absences and covered lessons (the whole school) ─────────────────
  const db = { range: "year", from: "", to: "", data: null, seq: 0, f: { t: "", r: "", c: "", m: "", w: "" }, all: false, sort: { k: "days", dir: -1 } };
  const R_COLOR = { "מחלה": "#2a78d6", "מחלת ילד": "#eb6834", "הצהרה": "#1baf7a", "אחר": "#7c828d", "הרצאה": "#6b4fc4", "חופשה": "#eda100" };
  const R_FALL = ["#e34948", "#d9559b", "#8a5a2b", "#008300"];
  const rColor = r => R_COLOR[r] || R_FALL[[...r].reduce((a, c) => a + c.charCodeAt(0), 0) % R_FALL.length];

  function dashRange(k) {
    const t = todayISO();
    if (k === "week") return [weekKey(t), t];
    if (k === "month") return monthRange(0);
    if (k === "d30") return [addDays(t, -29), t];
    if (k === "prev") return monthRange(-1);
    if (k === "year") return [schoolYearStart(), t];
    if (k === "all") return [schoolYearStart(), `${Number(schoolYearStart().slice(0, 4)) + 1}-06-30`];
    return [db.from, db.to];
  }
  db.leave = () => { if (!db.focus) return; db.focus = null; db.range = db.def || "year"; db.from = db.to = ""; db.data = null; db.f = { t: "", r: "", c: "", m: "", w: "" }; };
  function loadDash() {
    if (!db.from) [db.from, db.to] = dashRange(db.range);
    paintDashBar();
    if (!db.data) fetchDash(); else paintDash();
  }
  function paintDashBar() {
    const bar = $("#dashBar");
    const chip = (k, t) => h("button.chip", { type: "button", class: db.range === k ? "on" : "", on: { click: () => {
      db.range = k; db.focus = null; if (k !== "custom") [db.from, db.to] = dashRange(k); db.data = null; paintDashBar(); if (k !== "custom") fetchDash(); } } }, t);
    const dates = db.range === "custom" ? dateRange({ from: db.from, to: db.to, onApply: (a, b) => { db.from = a; db.to = b; db.data = null; paintDashBar(); fetchDash(); } }) : null;
    put(bar, h("div.chips", null, db.def ? chip("week", "השבוע") : null, chip("month", "החודש"), db.def ? chip("d30", "30 יום") : null, chip("prev", "חודש קודם"), chip("year", "מתחילת השנה"), chip("all", "כל השנה"), chip("custom", "תאריכים")), dates,
      db.busy ? h("span.smx-status", { role: "status" }, "מעדכן…") : null);
  }
  async function fetchDash() {
    const my = ++db.seq, out = $("#dashOut");
    db.busy = true; paintDashBar();
    if (!db.data) out.replaceChildren(loading("קורא את ההיעדרויות והמילויים משוטף… זה יכול לקחת כמה שניות"));
    else out.classList.add("smx-busy");
    try {
      const r = await api(`/api/dashboard?from=${db.from}&to=${db.to}`);
      if (my !== db.seq) return;
      db.data = r; db.f = { t: "", r: "", c: "", m: "", w: "", ...(db.focus && db.focus.f) };
    } catch (err) {
      if (my !== db.seq) return;
      db.busy = false; db.data = null; out.classList.remove("smx-busy"); paintDashBar();
      out.replaceChildren(h("div.empty-state", null, err.message)); return;
    }
    db.busy = false; out.classList.remove("smx-busy"); paintDashBar(); paintDash();
  }

  function paintDash() {
    const out = $("#dashOut"), D = db.data;
    if (!D) return;
    const F = db.f;
    const wd = iso_ => parseISO(iso_).getDay();
    const lessonInfo = l => objInfo({ label: l, group: true });
    // every row once, with its class and subject
    const lessons = D.lessons.map(x => { const i = lessonInfo(x.l); return { ...x, c: plainCls(i.cls) || "—", m: i.subject || "—", w: wd(x.d) }; });
    const fills = D.fills.map(x => ({ ...x, w: wd(x.d) }));
    const days = D.days.map(x => ({ ...x, w: wd(x.d) }));
    const uniq = (arr, k) => [...new Set(arr.map(x => x[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "he"));
    const okDay = x => (!F.t || x.t === F.t) && (!F.r || x.r === F.r) && (F.w === "" || String(x.w) === F.w);
    const okLes = x => okDay(x) && (!F.c || x.c === F.c) && (!F.m || x.m === F.m);
    const okFill = x => (!F.c || x.c === F.c) && (!F.m || x.m === F.m) && (F.w === "" || String(x.w) === F.w) && (!F.t || x.i === F.t) ;
    const ll = lessons.filter(okLes), ff = fills.filter(okFill);
    let dd = days.filter(okDay);
    if (db.focus && F.c) { const hit = new Set(ll.map(x => x.t + "|" + x.d)); dd = dd.filter(x => hit.has(x.t + "|" + x.d)); }   // one class: only the days that touched it
    if (!days.length && !fills.length) { out.replaceChildren(h("div.empty-state", null, "אין היעדרויות או מילויי מקום בתקופה הזו")); return; }

    const sel = (key, label, vals, fmt = v => v) => vals.length > 1 ? h("select.smx-sel", { "aria-label": label, class: F[key] ? "set" : "",
      on: { change: e => { F[key] = e.target.value; paintDash(); } } }, h("option", { value: "" }, label), vals.map(v => h("option", { value: String(v), selected: F[key] === String(v) }, fmt(v)))) : null;
    const filters = h("div.smx-fbar", null, h("span.muted", null, "סינון:"),
      sel("t", "כל המורים", uniq(days, "t")), sel("r", "כל הסיבות", uniq(days, "r")), sel("c", "כל הכיתות", uniq(lessons, "c")),
      sel("m", "כל המקצועות", uniq(lessons, "m")), sel("w", "כל הימים", [0, 1, 2, 3, 4, 5], v => DAYS[v]),
      Object.values(F).some(Boolean) ? h("button.smx-clear", { type: "button", on: { click: () => { db.f = { t: "", r: "", c: "", m: "", w: "" }; paintDash(); } } }, "ניקוי סינון") : null);

    // numbers
    const nLes = ll.length, nFil = ll.filter(x => x.f).length, pct = nLes ? Math.round(nFil / nLes * 100) : 0;
    const miss = dd.filter(x => x.k === false).length;
    const stat = (n, t, c) => h("div.stat", null, h("b", { style: c ? `color:${c}` : "" }, n), h("span", null, t));
    const stats = h("div.sm-stats", null, stat(dd.length, "ימי היעדרות"), stat(new Set(dd.map(x => x.t)).size, "מורים נעדרו"),
      stat(nLes, "שיעורים בלי המורה"), stat(`${pct}%`, `כיסוי (${nFil} מולאו)`, pct >= 90 ? "#14b8a6" : pct >= 70 ? "#ff8a1c" : "#ef3d4f"),
      window.NO_COVER_RANK ? null : stat(ff.length, "שעות מילוי מקום"), miss ? stat(miss, "בלי אישור מחלה", "#ef3d4f") : null);

    // reasons: donut, its legend under it
    const rs = new Map(); dd.forEach(x => rs.set(x.r, (rs.get(x.r) || 0) + 1));
    const rArr = [...rs].sort((a, b) => b[1] - a[1]), rTot = dd.length, R = 52, C = 2 * Math.PI * R, gap = rArr.length > 1 ? 2.5 : 0;
    let acc = 0;
    const donut = sv("svg", { viewBox: "0 0 140 140", class: "sm-donut", role: "img", "aria-label": "ימי היעדרות לפי סיבה" },
      ...rArr.map(([r, n]) => { const len = n / rTot * C, seen = Math.max(1.5, len - gap), c = sv("circle", { cx: 70, cy: 70, r: R, fill: "none", stroke: rColor(r), "stroke-width": 22,
        "stroke-dasharray": `${seen} ${C - seen}`, "stroke-dashoffset": -acc, transform: "rotate(-90 70 70)" }, sv("title", null, `${r}: ${n}`)); acc += len; return c; }),
      sv("text", { x: 70, y: 72, "text-anchor": "middle", class: "sm-donut-n" }, rTot),
      sv("text", { x: 70, y: 88, "text-anchor": "middle", class: "sm-donut-l" }, "ימים"));
    const reasonCard = h("section.sm-card", null, h("h3", null, "לפי סיבה"), h("div.db-pie", null, donut,
      sortable("db-reason", rArr, [["סיבה", x => x[0]], ["ימים", x => x[1]]], list => h("div.db-legend", null, list.map(([r, n]) => h("div", null, h("i", { style: `background:${rColor(r)}` }), h("span", null, r), h("b", null, n), h("small", null, `${Math.round(n / rTot * 100)}%`)))), [1, -1])));

    // over time, stacked by reason: by day up to a week, by week up to two months, by month beyond that
    const today = todayISO(), lastD = dd.reduce((a, x) => (x.d > a ? x.d : a), today);
    const end = db.to < lastD ? db.to : lastD;
    const span = (parseISO(db.to) - parseISO(db.from)) / 864e5, daily = span < 7, weekly = !daily && span <= 62;
    const bucket = d => (daily ? d : weekly ? weekKey(d) : d.slice(0, 7));
    const mo = new Map();
    for (let d = db.from; d <= end; d = addDays(d, 1)) if (!mo.has(bucket(d))) mo.set(bucket(d), new Map());
    dd.forEach(x => { const m = mo.get(bucket(x.d)); if (m) m.set(x.r, (m.get(x.r) || 0) + 1); });
    const total = m => [...m.values()].reduce((a, b) => a + b, 0);
    const mMax = Math.max(1, ...[...mo.values()].map(total));
    const label = k => { if (daily) return [DAYS[parseISO(k).getDay()], dm(k)]; if (!weekly) return [MONTHS[Number(k.slice(5)) - 1], k.slice(0, 4)];
      const p = hebParts(parseISO(k)); return p ? [`${p.day} ${p.month}`, dm(k)] : [dm(k), ""]; };
    const tip = h("div.db-tip", { role: "status" });
    const monthCard = h("section.sm-card.wide.db-time", null,
      h("div.sm-th", null, h("h3", null, "ימי היעדרות לאורך זמן"), h("small.muted", null, daily ? "לפי יום" : weekly ? "לפי שבוע" : "לפי חודש")),
      h("div.db-keys", null, rArr.map(([r]) => h("span", null, h("i", { style: `background:${rColor(r)}` }), r))),
      h("div.db-cols", null, [...mo].map(([k, m]) => {
        const [a1, a2] = label(k), n = total(m), parts = rArr.filter(([r]) => m.get(r));
        const text = `${weekly ? "שבוע " : ""}${a1}: ${n}` + (n ? ` (${parts.map(([r]) => `${r} ${m.get(r)}`).join(", ")})` : "");
        const show = () => { tip.textContent = text; };
        return h("button.db-col", { type: "button", title: text, "aria-label": text, on: { click: show, mouseenter: show, focus: show } },
          h("span.db-stack", null, h("b", null, n), parts.map(([r]) => h("i", { style: `height:${m.get(r) / mMax * 82}%;background:${rColor(r)}` }))),
          h("span.db-x", null, a1), h("small", null, a2));
      })), tip);

    // weekdays
    const wdc = [0, 1, 2, 3, 4, 5].map(d => [DAYS[d], dd.filter(x => x.w === d).length, d]);
    const wdCard = h("section.sm-card", null, h("h3", null, "לפי יום בשבוע"), sortable("db-wd", wdc, [["יום", x => x[2]], ["ימי היעדרות", x => x[1]]], list => bars(list, Math.max(1, ...wdc.map(x => x[1]))), [0, 1]));

    // who is absent most
    const byT = new Map();
    dd.forEach(x => { const o = byT.get(x.t) || byT.set(x.t, { t: x.t, days: 0, les: 0, fil: 0, r: new Map() }).get(x.t); o.days++; o.r.set(x.r, (o.r.get(x.r) || 0) + 1); });
    ll.forEach(x => { const o = byT.get(x.t); if (o) { o.les++; o.fil += x.f; } });
    const byCount = x => [...x.r].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "he"));   // the chips and the sort use one order
    const topR = x => byCount(x)[0];
    const COLS = [["t", "מורה", x => x.t], ["days", "ימי היעדרות", x => x.days], ["les", "שיעורים", x => x.les], ["un", "לא מולאו", x => x.les - x.fil], ["r", "סיבות", x => topR(x)[0]]];
    const S = db.sort, get = COLS.find(c => c[0] === S.k)[2];
    const cmp = (a, b) => { const x = get(a), y = get(b); return (typeof x === "number" ? x - y : x.localeCompare(y, "he") || (S.k === "r" ? topR(a)[1] - topR(b)[1] : 0)) * S.dir; };
    const tArr = [...byT.values()].sort((a, b) => cmp(a, b) || b.days - a.days || b.les - a.les || a.t.localeCompare(b.t, "he"));
    const tMax = Math.max(1, ...tArr.map(x => x.days)), shown = db.all ? tArr : tArr.slice(0, 12);
    const th = ([k, t]) => h("th", { class: k === "t" || k === "r" ? "" : "num", "aria-sort": S.k === k ? (S.dir > 0 ? "ascending" : "descending") : null },
      h("button", { type: "button", on: { click: () => { db.sort = { k, dir: S.k === k ? -S.dir : k === "t" || k === "r" ? 1 : -1 }; paintDash(); } } },
        t, h("span.db-arrow", { "aria-hidden": "true" }, S.k === k ? (S.dir > 0 ? "▲" : "▼") : "↕")));
    const whoCard = h("section.sm-card.wide", null, h("div.sm-th", null, h("h3", null, `מי נעדר הכי הרבה (${tArr.length} מורים)`),
        tArr.length > 12 ? h("button.chip", { type: "button", on: { click: () => { db.all = !db.all; paintDash(); } } }, db.all ? "הצגת 12 הראשונים" : `הצגת כל ${tArr.length}`) : null),
      h("div.db-scroll", null, h("table.db-table", null,
        h("thead", null, h("tr", null, COLS.map(th))),
        h("tbody", null, shown.map(x => h("tr", null, h("td", null, x.t),
          h("td.num", null, h("span.db-meter", null, h("b", null, x.days), h("span", null, h("i", { style: `width:${x.days / tMax * 100}%` })))),
          h("td.num", null, x.les), h("td", { class: x.les - x.fil ? "num" : "num zero" }, x.les - x.fil),
          h("td", null, byCount(x).map(([r, n]) => h("span.dchip", { style: `--c:${rColor(r)}` }, `${r} ${n}`)))))))),
      h("p.muted.sm-foot", null, "הנתונים לפי שוטף, בתקופה ובסינון שנבחרו. ימי היעדרות כוללים כל סיבה."));

    // when lessons stay without a substitute: day x hour
    const un = ll.filter(x => !x.f), grid = new Map(); let gmax = 0;
    un.forEach(x => { const k = x.w + "-" + x.h; grid.set(k, (grid.get(k) || 0) + 1); gmax = Math.max(gmax, grid.get(k)); });
    const hrs = [...new Set(un.map(x => x.h))].sort((a, b) => a - b), dDays = [0, 1, 2, 3, 4, 5];
    const heat = h("section.sm-card", null, h("h3", null, `מתי נשארו שיעורים בלי ממלא מקום (${un.length})`),
      hrs.length ? h("div.sm-heat", { style: `--cols:${dDays.length}` }, h("span"), dDays.map(d => h("span.hh", null, "יום " + "אבגדהוש"[d] + "׳")),
        hrs.flatMap(hr => [h("span.hh", null, `שעה ${hr}`), ...dDays.map(d => { const n = grid.get(d + "-" + hr) || 0;
          return h("span.hc", { title: `${DAYS[d]} שעה ${hr}: ${n}`, style: n ? `background:color-mix(in srgb, var(--danger) ${Math.round(18 + n / gmax * 72)}%, transparent)` : "" }, n || ""); })]))
        : h("div.muted", null, "כל השיעורים כוסו"));

    // classes and subjects hit by absences
    const cnt = (arr, key) => { const m = new Map(); arr.forEach(x => { const o = m.get(x[key]) || m.set(x[key], { n: 0, u: 0 }).get(x[key]); o.n++; o.u += x.f ? 0 : 1; }); return [...m].sort((a, b) => b[1].n - a[1].n); };
    const pair = (id, name, arr) => { const mx = Math.max(1, ...arr.map(x => x[1].n)); return sortable(id, arr, [[name, x => x[0]], ["שיעורים", x => x[1].n], ["בלי ממלא", x => x[1].u]],
      list => h("div.sm-bars", null, list.map(([k, o]) => h("div.sm-bar", null,
        h("span.sb-l", { title: k }, k), h("span.sb-t", null, h("i", { style: `width:${Math.max(2, o.n / mx * 100)}%` })), h("b", null, o.u ? `${o.n} · ${o.u} בלי` : o.n)))), [1, -1]); };
    const clsCard = h("section.sm-card", null, h("h3", null, "כיתות שנפגעו (שיעורים בלי המורה)"), pair("db-cls", "כיתה", cnt(ll, "c")));
    const subjCard = h("section.sm-card", null, h("h3", null, "מקצועות שנפגעו"), pair("db-subj", "מקצוע", cnt(ll, "m")));

    // who covered the most
    const fc = new Map(); ff.forEach(x => fc.set(x.u, (fc.get(x.u) || 0) + 1));
    const fArr = [...fc].sort((a, b) => b[1] - a[1]), fMax = Math.max(1, ...fArr.map(x => x[1]));
    const coverCard = h("section.sm-card", null, h("h3", null, `מי מילא הכי הרבה מקום (${ff.length} שעות)`), fArr.length ? sortable("db-cover", fArr, [["מורה", x => x[0]], ["שעות", x => x[1]]], list => bars(list, fMax), [1, -1]) : h("div.muted", null, "אין מילויים"));

    for (const [card, t] of [[monthCard, `${dd.length} ימים`], [reasonCard, `${rArr.length} סיבות`], [wdCard, `${dd.length} ימים`], [heat, `${un.length} שיעורים`],
      [clsCard, `${cnt(ll, "c").length} כיתות`], [subjCard, `${cnt(ll, "m").length} מקצועות`], [whoCard, `${tArr.length} מורים`]]) card.dataset.nav = t;
    const focus = db.focus ? h("div.db-focus", null, h("div", null, h("b", null, db.focus.title), h("small", null, `${dm(db.from)}–${dm(db.to)}`)),
      h("button.btn.primary", { type: "button", on: { click: () => { db.leave(); showView("today"); } } }, "חזרה להיום")) : "";
    const detail = [monthCard, h("div.sm-grid", null, reasonCard, wdCard, heat, clsCard, subjCard, ...(window.NO_COVER_RANK ? [] : [coverCard]))];   // the principal's page has no ranking of substitutes
    let more = null;
    if (window.NO_COVER_RANK) {   // ניהולית: the list of teachers first, every other split folded under one heading
      more = h("details.px-detail", { open: !!db.focus }, h("summary", null, "ניתוח מפורט"), ...detail);
      $("#dashOut").replaceChildren(focus, filters, stats, whoCard, more);
    } else $("#dashOut").replaceChildren(focus, filters, stats, ...detail, whoCard);
    if (db.focus && db.focus.go === "heat") { db.focus.go = ""; if (more) more.open = true; setTimeout(() => heat.scrollIntoView({ block: "center" }), 150); }
  }

  // ── week ─────────────────────────────────────────────────────────────
  $("#prevWeek").onclick = () => { state.weekOf = addDays(state.weekOf, -7); loadWeek(); };
  $("#nextWeek").onclick = () => { state.weekOf = addDays(state.weekOf, 7); loadWeek(); };
  $("#thisWeek").onclick = () => { state.weekOf = todayISO(); state.selDay = null; weekPicker.setValue(todayISO()); loadWeek(); };
  const weekPicker = datePicker({ value: todayISO(), label: matchMedia("(max-width: 760px)").matches ? "" : "מעבר ל:", onPick: d => {   // a phone: no label, so it fits beside "היום"
    state.weekOf = d; state.selDay = d; loadWeek(); } });
  $("#thisWeek").after(weekPicker);

  function kindOf(item) {
    const s = item.status || "", t = item.text || "";
    if (item.kind === "lesson") return "lesson";
    if (s.includes("פרטני") || t.startsWith("פרטני")) return "k-private";
    if (s.includes("שהייה") || t.startsWith("שהייה")) return "k-stay";
    if (s.includes("אישי")) return "k-event";
    return "k-other";
  }
  function lessonState(item) {
    const s = item.status || "";
    if (s === "הוזן דוח") return "done";
    if (s === "טרם הוזן דוח") return "todo";
    if (s === "שיעור שבוטל") return "cancel";
    return "future";
  }
  function weekTeacher(w) {
    if (w.teacher) return w.teacher;
    const count = {};
    for (const d of w.days) for (const x of d.hours) for (const it of x.items)
      if (it.kind === "lesson" && it.lines && it.lines[0]) count[it.lines[0]] = (count[it.lines[0]] || 0) + 1;
    return Object.entries(count).sort((a, b) => b[1] - a[1]).map(e => e[0])[0] || "";
  }
  function lessonParts(item, teacher) {
    const all = (item.lines || []).filter(l => !/^\d+$/.test(l));
    // A substitution starts with "מילוי מקום ע"י <who>". When <who> is me, I am
    // covering for the teacher on the next line (swap). Otherwise someone else
    // covered my own lesson while I was away (covered).
    const subLine = all.find(l => l.startsWith("מילוי מקום"));
    if (subLine) {
      const by = subLine.replace(/^מילוי מקום\s*(ע["״]י)?\s*/, "").trim();
      const rest = all.filter(l => l !== subLine);
      if (!by || by === teacher) {
        const r = rest.filter(l => l !== teacher);
        if (r.length >= 3) return { subject: r[1], cls: r[2], sub: `במקום ${r[0]}`, swap: true, absent: r[0] };
        return { subject: r[0] || "מילוי מקום", cls: r.slice(1).join(" · "), sub: "מילוי מקום", swap: true };
      }
      const r = rest.filter(l => l !== teacher);
      return { subject: r[0] || "שיעור", cls: r.slice(1).join(" · "), sub: `ממלא מקום: ${by}`, covered: true };
    }
    const lines = all.filter(l => l !== teacher);
    return { subject: lines[0] || "שיעור", cls: lines.slice(1).join(" · "), sub: "" };
  }
  const swapIcon = () => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "swap-ic"); svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M20 8a8 8 0 0 0-14.3-3M4 4v4h4M4 16a8 8 0 0 0 14.3 3M20 20v-4h-4");
    svg.append(path); return svg;
  };

  async function loadWeek() {
    const grid = $("#grid");
    grid.replaceChildren(loading());
    $("#weekLabel").textContent = "טוען…";
    try {
      const w = await api(`/api/week?date=${state.weekOf}`);
      w.teacher = weekTeacher(w);
      state.week = w;
      $("#who").textContent = w.teacher || "";
      renderWeek();
    } catch (err) {
      grid.replaceChildren(h("div.empty-state", null, err.message));
    }
  }

  function renderWeek() {
    const w = state.week, grid = $("#grid");
    const days = w.days;
    if (!days.length) { grid.replaceChildren(h("div.empty-state", null, "אין מערכת בשבוע הזה")); return; }
    $("#weekLabel").textContent = `${dm(days[0].date)} עד ${dm(days[days.length - 1].date)}`;
    {
      const a = parseISO(days[0].date), b = parseISO(days[days.length - 1].date);
      const month = a.getMonth() === b.getMonth() ? MONTHS[a.getMonth()] : `${MONTHS[a.getMonth()]}–${MONTHS[b.getMonth()]}`;
      const ha = hebParts(a), hb = hebParts(b);
      // the Hebrew date leads; the civil one sits beside it, small
      const civil = `${month} ${a.getDate()}–${b.getDate()}`;
      $("#weekTitle").replaceChildren(...(ha && hb
        ? [h("span.wt-main", null, ha.month === hb.month
              ? [h("span.wt-days", null, `${ha.day}–${hb.day}`), ` ב${ha.month}`]
              : [h("span.wt-days", null, ha.day), ` ב${ha.month} – `, h("span.wt-days", null, hb.day), ` ב${hb.month}`]),
           h("span.wt-heb", null, `${hb.year} · `, h("bdi", { dir: "rtl" }, civil))]
        : [h("span.wt-main", null, `${month} `, h("bdi.wt-days", { dir: "ltr" }, `${a.getDate()}–${b.getDate()}`))]));
    }
    const today = todayISO();
    if (!state.selDay || !days.some(d => d.date === state.selDay)) {
      state.selDay = (days.find(d => d.date === today) || days.find(d => d.date > today) || days[0]).date;
    }
    // phone: one day at a time
    $("#dayChips").replaceChildren(...days.map(d => h("button.day-chip", {
      class: (d.date === state.selDay ? "active" : "") + (d.date === today ? " today" : ""),
      on: { click: () => { state.selDay = d.date; renderWeek(); } },
    }, ...dayChipLabel(d.date))));

    requestAnimationFrame(() => { const a = $("#dayChips .active"); if (a) a.scrollIntoView({ inline: "center", block: "nearest" }); });
    const hours = [...new Set(days.flatMap(d => d.hours.filter(x => x.items.length).map(x => x.hour)))].sort((a, b) => a - b);
    grid.style.setProperty("--days", days.length);
    const kids = [h("div")];
    for (const d of days) {
      const hp = hebParts(parseISO(d.date));
      kids.push(h("div.g-head", { class: (d.date === today ? "today" : "") + (d.date === state.selDay ? " sel" : "") },
        h("span.gh-day", null, dayName(d.date)),
        h("span.gh-num", null, hp ? hp.day : parseISO(d.date).getDate()),
        h("span.gh-heb", null, hp ? `${hp.month} · ${dm(d.date)}` : dm(d.date)),
        (c => c ? h("span.gh-cal", { class: "k-" + c.kind }, calLine(c)) : null)(calOf(d.date))));
    }
    if (!hours.length) {
      grid.replaceChildren(...kids, h("div.empty-state", null, "אין שיעורים בשבוע הזה"));
      return;
    }
    for (const hr of hours) {
      kids.push(h("div.g-hour", null, hr));
      for (const d of days) {
        const c = calOf(d.date), gone = c && (c.kind === "off" || (c.kind === "short" && hr > c.last));
        const cell = h("div.g-cell", { class: (d.date === today ? "today" : "") + (d.date === state.selDay ? " sel" : "") + (gone ? " cal-gone" : "") });
        const slot = d.hours.find(x => x.hour === hr);
        const items = slot ? slot.items : [];
        if (!items.length) cell.append(h("div.empty-slot"));
        for (const it of items) {
          const el = renderSlot(it, d.date, hr, w.teacher);
          if (c && c.kind === "short" && hr === c.last) el.append(h("span.cal-tag.last", null, "שיעור אחרון להיום"));
          if (gone) el.append(h("span.cal-tag.gone", null, c.kind === "off" ? `אין לימודים · ${c.title}` : `אין לימודים · יום מקוצר (סיום ${c.end})`));
          cell.append(el);
        }
        kids.push(cell);
      }
    }
    grid.replaceChildren(...kids);
  }

  function renderSlot(it, date, hour, teacher) {
    const k = kindOf(it);
    if (k !== "lesson") {
      const [title, ...rest] = (it.text || "").split(" - ");
      const parts = [...new Set(rest.join(" - ").split(/[,(]/).map(x => x.replace(/\)/g, "").trim())
        .filter(x => x && x !== title.trim()))];
      const kids2 = [h("div.s-title", null, title), parts.length ? h("div.s-sub", null, parts.slice(0, 2).join(" · ")) : null];
      if (!it.eventUrl) return h("div.slot", { class: k, title: it.text }, ...kids2);
      return h("button.slot", { class: k, title: it.text, on: { click: () => openEvent(it, date, hour, title) } }, ...kids2);
    }
    const p = lessonParts(it, teacher), st = lessonState(it);
    const label = { done: "הוזן דוח", todo: "טרם הוזן דוח", future: "טרם התקיים", cancel: "בוטל" }[st];
    return h("button.slot.lesson", {
      class: st + (p.swap ? " swap" : "") + (p.covered ? " covered" : ""),
      style: `--subj:${inkOf(p.subject)}`, on: { click: () => openLesson(it, date, hour, p) },
      "aria-label": `${p.swap ? "מילוי מקום: " : ""}${p.subject} ${p.cls}, שעה ${hour}, ${label}`,
      title: p.swap ? `מילוי מקום ${p.sub} · ${label}` : label,
    },
      h("div.s-title", null, p.swap ? swapIcon() : null, p.subject, h("i.mark-st", { class: st, "aria-hidden": "true" })),
      h("div.s-sub", null, [p.cls, p.sub].filter(Boolean).join(" · ") || label));
  }

  // ── sheet (side panel) ──────────────────────────────────────────────
  // Enters and leaves along the same path (from the start edge). It rides a
  // spring that starts from where it is now, so a close can be grabbed back.
  // On the header it follows the finger 1:1 and a flick closes it.
  let sheetGuard = null;
  const sheetEl = $("#sheet"), backdrop = $("#sheetBackdrop");
  const sheetState = { x: 0, anim: null, open: false, closing: false };
  const sheetW = () => sheetEl.offsetWidth || window.innerWidth;
  // RTL: the panel sits on the right, so "away" is +x.
  const awaySign = () => (getComputedStyle(document.documentElement).direction === "rtl" ? 1 : -1);
  function sheetSet(x) {
    sheetState.x = x;
    sheetEl.style.transform = `translate3d(${x * awaySign()}px,0,0)`;
    backdrop.style.opacity = String(Math.max(0, Math.min(1, 1 - x / sheetW())));
  }
  function sheetTo(target, opts, done) {
    if (sheetState.anim) sheetState.anim.stop();
    if (reduceMotion.matches) {  // gentle cross-fade instead of a slide
      sheetEl.style.transition = backdrop.style.transition = "opacity .2s ease";
      sheetEl.style.transform = "none";
      requestAnimationFrame(() => {
        sheetEl.style.opacity = backdrop.style.opacity = target === 0 ? "1" : "0";
      });
      sheetState.x = target;
      setTimeout(() => { sheetEl.style.transition = backdrop.style.transition = ""; if (done) done(); }, 220);
      return;
    }
    sheetState.anim = spring(sheetState.x, target, opts, sheetSet, () => { sheetState.anim = null; if (done) done(); });
  }
  function openSheet(title, sub, body, foot) {
    document.querySelectorAll(".pk-scrim, .pk").forEach(e => e.remove());
    const head = h("div.sh-head", null,
      h("div", null, h("h2", null, title), sub ? h("div.sub", null, sub) : null),
      h("button.icon-btn.close", { "aria-label": "סגירה", on: { click: closeSheet } }, icon("close")));
    attachSheetDrag(head);
    sheetEl.replaceChildren(...[head, h("div.sh-body", null, body),
      foot ? h("div.sh-foot", null, foot) : null].filter(Boolean));
    if (!sheetState.open || sheetState.closing) {
      // A close still in flight is re-targeted from where it is now.
      const fresh = !sheetState.open;
      sheetState.open = true; sheetState.closing = false;
      sheetEl.classList.remove("hidden"); backdrop.classList.remove("hidden");
      if (fresh) { sheetEl.style.opacity = reduceMotion.matches ? "0" : "1"; sheetSet(sheetW()); }
      const v = sheetState.anim ? sheetState.anim.velocity : 0;
      sheetTo(0, { response: 0.35, damping: 1, velocity: v });
      if (tg) tg.BackButton.show();
    }
  }
  function finishClose() {
    document.querySelectorAll(".pk-scrim, .pk").forEach(e => e.remove());
    sheetState.open = false; sheetState.closing = false;
    sheetEl.classList.add("hidden"); backdrop.classList.add("hidden");
    if (tg) tg.BackButton.hide();
  }
  function closeSheet(velocity = 0) {
    if (!sheetState.open) return;
    if (sheetGuard && !sheetGuard()) { sheetTo(0, { response: 0.3, damping: 0.8 }); return; }
    sheetGuard = null;
    sheetState.closing = true;
    sheetTo(sheetW(), { response: 0.32, damping: 1, velocity: typeof velocity === "number" ? velocity : 0 }, finishClose);
  }
  function attachSheetDrag(head) {
    let id = null, startX = 0, grab = 0, moved = false, hist = [];
    head.addEventListener("pointerdown", e => {
      if (e.target.closest("button, a, input, select, textarea")) return;
      id = e.pointerId; head.setPointerCapture(id);
      if (sheetState.anim) { sheetState.anim.stop(); sheetState.anim = null; }  // grab it mid-flight
      startX = e.clientX; grab = sheetState.x; moved = false; hist = [{ t: e.timeStamp, x: sheetState.x }];
    });
    head.addEventListener("pointermove", e => {
      if (e.pointerId !== id) return;
      const dx = (e.clientX - startX) * awaySign();
      if (!moved && Math.abs(dx) < 10) return;  // small threshold before committing
      moved = true;
      let x = grab + dx;
      if (x < 0) x = rubberband(x, sheetW());   // soft edge when pulled further in
      sheetSet(x);
      hist.push({ t: e.timeStamp, x }); if (hist.length > 6) hist.shift();
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null;
      if (!moved) return;
      const a = hist[0], b = hist[hist.length - 1];
      const v = b.t > a.t ? (b.x - a.x) / ((b.t - a.t) / 1000) : 0;
      const w = sheetW(), rest = sheetState.x + project(v);
      const close = Math.abs(v) > 400 ? v > 0 : rest > w * 0.45;  // velocity sign decides a flick
      if (close) closeSheet(v);
      else sheetTo(0, { response: 0.3, damping: 0.8, velocity: v });
    };
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
  }
  backdrop.addEventListener("click", () => closeSheet());
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !openPop) closeSheet(); });
  if (tg) tg.BackButton.onClick(() => closeSheet());

  // ── lesson diary ────────────────────────────────────────────────────
  const NEG = new Set(["חיסור", "איחור", "הפרעה", "אי הבאת ציוד", "אי הכנת ש.ב"]);
  const WARN = new Set(["יציאה לפעילות בית-ספרית"]);
  const JUSTIFIABLE = new Set(["איחור", "חיסור"]);      // events that can be justified in the same save

  async function openLesson(it, date, hour, p) {
    const title = `${p.subject}${p.cls ? " · " + p.cls : ""}`;
    const sub = `${p.swap ? "⇄ מילוי מקום " + p.sub + " · " : ""}שעה ${hour} · יום ${dayName(date)} ${dm(date)}`;
    openSheet(title, sub, loading("פותח את דוח השיעור…"));
    let L;
    try { L = await api(`/api/lesson?url=${encodeURIComponent(it.url)}&key=${encodeURIComponent(title)}`); }
    catch (err) { openSheet(title, sub, h("div.empty-state", null, err.message)); return; }
    renderLesson(it.url, L, title, sub);
  }

  function renderLesson(url, L, title, sub) {
    const draft = { status: null, topicId: null, topicText: null, events: {}, remarks: {}, justify: {} };
    const eff = k => draft[k] !== null ? draft[k] : L[k];
    const evOf = (s, tid) => (draft.events[s.sid] && tid in draft.events[s.sid]) ? draft.events[s.sid][tid] : !!s.events[tid];
    const remOf = s => (s.sid in draft.remarks) ? draft.remarks[s.sid] : s.remark;
    const dirty = () => ["status", "topicId", "topicText"].some(k => draft[k] !== null)
      || Object.keys(draft.events).length || Object.keys(draft.remarks).length || Object.keys(draft.justify).length;
    const freeOpt = L.topicOptions.find(o => o.free);

    const statusSeg = h("div.seg");
    const topicSel = h("select", { "aria-label": "נושא השיעור" },
      h("option", { value: "" }, "— בחר נושא —"),
      L.topicOptions.map(o => h("option", { value: o.id, selected: o.id === L.topicId }, o.label)));
    // The free topic ("נושא לימוד אחר") is the default and its list is hidden:
    // only the "what was learned" box shows. A topic saved earlier from the
    // list is shown as text, so nothing changes unless the teacher edits it.
    const listTopic = L.topicOptions.find(o => o.id === L.topicId && !o.free);
    const topicText = h("textarea", { placeholder: "מה נלמד בשיעור", value: L.topicText || (listTopic ? listTopic.label : "") });
    const topicStart = topicText.value;
    const recent = (L.recentTopics || []).filter(t => t !== topicStart).slice(0, 4);
    const topicSuggest = freeOpt && recent.length ? h("div.chips.topic-suggest", null,
      h("span.muted", null, "מהשיעורים הקודמים:"),
      recent.map(t => h("button.chip", { type: "button", title: t, on: { click: () => {
        topicText.value = t; topicText.dispatchEvent(new Event("input")); haptic("light");
      } } }, t.length > 34 ? t.slice(0, 33) + "…" : t))) : null;
    const topicTextField = h("div.field", null,
      h("label", null, freeOpt ? "מה נלמד בשיעור" : "נושא לימוד אחר: מה נלמד"), topicText, topicSuggest);
    const footInfo = h("div.grow");
    const saveBtn = h("button.btn.primary", { on: { click: save } }, "שמירה");
    const resetBtn = h("button.btn.ghost", { on: { click: () => renderLesson(url, L, title, sub) } }, "ביטול שינויים");

    function syncTopic() {
      if (freeOpt) return;  // list hidden, the text box always shows
      const opt = L.topicOptions.find(o => o.id === eff("topicId"));
      topicTextField.classList.toggle("hidden", !(opt && opt.free));
    }
    function syncStatus() {
      statusSeg.replaceChildren(
        h("button", { class: eff("status") === "1" ? "on" : "", on: { click: () => setStatus("1") } }, "התקיים כרגיל"),
        h("button", { class: eff("status") === "0" ? "on" : "", on: { click: () => setStatus("0") } }, "בוטל"));
    }
    function setStatus(v) { draft.status = v === L.status ? null : v; syncStatus(); syncFoot(); }
    function syncFoot() {
      const n = Object.values(draft.events).reduce((a, x) => a + Object.keys(x).length, 0)
        + Object.keys(draft.remarks).length + Object.keys(draft.justify).length + ["status", "topicId", "topicText"].filter(k => draft[k] !== null).length;
      footInfo.textContent = !n ? "אין שינויים" : n === 1 ? "שינוי אחד שעוד לא נשמר" : `${n} שינויים שעוד לא נשמרו`;
      saveBtn.disabled = !n; resetBtn.disabled = !n;
    }
    topicSel.addEventListener("change", () => {
      draft.topicId = topicSel.value === L.topicId ? null : topicSel.value;
      const opt = L.topicOptions.find(o => o.id === topicSel.value);
      if (opt && opt.free) { topicText.focus(); } else { draft.topicText = null; }
      syncTopic(); syncFoot();
    });
    topicText.addEventListener("input", () => {
      if (topicText.value === topicStart) {
        draft.topicText = null; draft.topicId = null;
      } else {
        draft.topicText = topicText.value;
        if (freeOpt && L.topicId !== freeOpt.id) { draft.topicId = freeOpt.id; topicSel.value = freeOpt.id; }
      }
      syncFoot();
    });

    // students
    const list = h("div");

    // Tracking notes (הערות מעקב) of this class: read in the background; every change is shown at once
    // and sent behind the scenes (undone, with a message, only if סמארט סקול refuses).
    const trk = { data: null, err: false, q: Promise.resolve() };
    const paints = [];
    const pupilOf = s => trk.data && trk.data.pupils.find(p => p.id === s.sid);
    const noteCount = s => { const p = pupilOf(s); return p ? p.notes.length : 0; };
    const repaintAll = () => paints.forEach(f => f());
    api(`/api/notes?url=${encodeURIComponent(url)}`).then(r => { trk.data = r; repaintAll(); })
      .catch(() => { trk.err = true; repaintAll(); });
    const heDate = iso => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
    function noteCall(body) { return api("/api/notes", { method: "POST", body: { url, ...body } }); }
    function noteChange(apply, call, okMsg) {
      const snap = JSON.stringify(trk.data);
      apply(); repaintAll();
      trk.q = trk.q.then(() => call()).then(r => { trk.data = r; repaintAll(); if (okMsg) toast(okMsg); })
        .catch(err => { trk.data = JSON.parse(snap); repaintAll(); toast("לא נשמר: " + err.message, true); });
    }

    function openNotes(s) {
      const pu0 = pupilOf(s);
      if (!pu0) { toast(trk.err ? "לא הצלחתי לקרוא את הערות המעקב" : "הערות המעקב עוד נטענות", true); return; }
      const O = trk.data.options;
      const veil = h("div.nt-veil"), box = h("div.nt-box", { role: "dialog", "aria-label": "הערות מעקב" });
      veil.append(box); document.body.append(veil);
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
      function close() { veil.remove(); document.removeEventListener("keydown", onKey, true); const i = paints.indexOf(paintNotes); if (i >= 0) paints.splice(i, 1); }
      document.addEventListener("keydown", onKey, true);
      veil.addEventListener("pointerdown", e => { if (e.target === veil) close(); });

      const list2 = h("div.nt-list");
      const pOf = () => pupilOf(s) || { notes: [], publishable: false };
      const MAX_FILE = 5 * 1024 * 1024, fopen = new Set(), fdata = new Map();
      const OK_EXT = new Set("pdf doc docx xls xlsx ppt pptx odt ods txt rtf csv jpg jpeg png gif heic webp".split(" "));
      const sizeOk = f => { if (!OK_EXT.has((f.name.split(".").pop() || "").toLowerCase())) { toast("סוג הקובץ לא נתמך. אפשר pdf, מסמכי אופיס, תמונות וטקסט", true); return false; } if (f.size > MAX_FILE) { toast("הקובץ גדול מדי. עד 5MB", true); return false; } if (!f.size) { toast("הקובץ ריק", true); return false; } return true; };
      // the files of one note: a small panel under the card (read when opened)
      function filesPanel(n) {
        const st = fdata.get(n.id) || (fdata.set(n.id, { files: null, busy: "", err: "" }).get(n.id));
        const box2 = h("div.nt-files");
        const pick = h("input", { type: "file", hidden: true, accept: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.csv,.jpg,.jpeg,.png,.gif,.heic,.webp" });
        function draw() {
          const rows = (st.files || []).map(f => h("div.nt-file", null,
            f.view ? h("a", { href: f.view, target: "_blank", rel: "noopener noreferrer" }, f.name || "קובץ") : h("span", null, f.name || "קובץ"),
            h("span.muted", null, [f.by, f.date].filter(Boolean).join(" · ")),
            f.download ? h("a.nt-dl", { href: f.download, target: "_blank", rel: "noopener noreferrer", title: "הורדה" }, icon("download")) : null,
            h("button.btn.small.danger", { type: "button", disabled: !!st.busy, on: { click: () => del(f) } }, "מחיקה")));
          put(box2,
            st.files === null && !st.err ? h("div.muted", null, "טוען קבצים…") : null,
            st.err ? h("div.nt-ferr", null, st.err) : null,
            st.files && !st.files.length ? h("div.muted", null, "אין קבצים מצורפים") : null, rows,
            h("div.nt-fadd", null,
              h("button.btn.small", { type: "button", disabled: !!st.busy, on: { click: () => pick.click() } }, st.busy || "צירוף קובץ"), pick,
              h("span.muted", null, "עד 5MB. pdf, אופיס, תמונות")));
        }
        // every change repaints the whole list (the panels are rebuilt from `st`), so `busy` is cleared first
        function sync() { st.busy = ""; n.files = st.files ? st.files.length : n.files; repaintAll(); }
        async function load() {
          st.err = ""; draw();
          try { st.files = (await api(`/api/notes/files?url=${encodeURIComponent(url)}&id=${n.id}`)).files; }
          catch (e) { st.err = e.message; st.files = st.files || []; }
          draw();
        }
        async function del(f) {
          if (!confirm(`למחוק את הקובץ "${f.name}"? אי אפשר לשחזר.`)) return;
          st.busy = "מוחק…"; draw();
          try { st.files = (await noteCall({ op: "fileDel", id: n.id, box: f.box, name: f.name })).files; st.err = ""; toast("✓ הקובץ נמחק"); }
          catch (e) { st.err = e.message; }
          sync();
        }
        pick.addEventListener("change", async () => {
          const f = pick.files[0]; pick.value = "";
          if (!f || !sizeOk(f)) return;
          st.busy = "מעלה…"; draw();
          try { st.files = (await apiUpload(url, n.id, f)).files; st.err = ""; toast("✓ הקובץ צורף"); }
          catch (e) { st.err = e.message; }
          sync();
        });
        draw(); if (st.files === null) load();
        return box2;
      }
      function noteCard(n) {
        const pr = (O.priorities.find(p => String(p.id) === String(n.priority)) || {}).label || "";
        const acts = h("div.nt-acts");
        if (!n.pending && n.canEdit) acts.append(h("button.btn.small", { type: "button", on: { click: () =>
          noteChange(() => { n.taken = !n.taken; }, () => noteCall({ op: "set", id: n.id, changes: { taken: !n.taken } }), n.taken ? null : "✓ סומנה כטופלה") } },
          n.taken ? "בטל סימון טופל" : "סמן כטופל"));
        if (!n.pending && n.publishable && !n.private) acts.append(h("button.btn.small", { type: "button", on: { click: () =>
          noteChange(() => { n.public = !n.public; }, () => noteCall({ op: "set", id: n.id, changes: { public: !n.public } })) } },
          n.public ? "הסר חשיפה להורים" : "חשוף להורים"));
        if (!n.pending && n.canDelete) acts.append(h("button.btn.small.danger", { type: "button", on: { click: () => {
          if (!confirm("למחוק את ההערה? אי אפשר לשחזר.")) return;
          noteChange(() => { const p = pOf(); p.notes = p.notes.filter(x => x.id !== n.id); }, () => noteCall({ op: "delete", id: n.id }), "✓ נמחקה");
        } } }, "מחיקה"));
        return h("div.nt-card", { class: n.pending ? "pending" : "" },
          h("div.nt-text", null, n.text),
          h("div.nt-meta", null,
            n.taken ? h("span.nt-tag.done", null, "טופל") : h("span.nt-tag", null, "לא טופל"),
            pr ? h("span.nt-tag", { class: n.priority >= 2 ? "hi" : "" }, "עדיפות " + pr) : null,
            n.treatment ? h("span.nt-tag", null, n.treatment) : null,
            n.public ? h("span.nt-tag.hi", null, "חשוף להורים") : null,
            n.private ? h("span.nt-tag", null, "פרטית") : null,
            n.files ? h("span.nt-tag", null, `${n.files} ${n.files === 1 ? "קובץ" : "קבצים"}`) : null),
          h("div.nt-sub", null, [n.teacher, n.updated].filter(Boolean).join(" · ")),
          n.pending ? null : h("button.btn.small.nt-fbtn", { type: "button", "aria-expanded": fopen.has(n.id) ? "true" : "false", on: { click: () => {
            fopen.has(n.id) ? fopen.delete(n.id) : fopen.add(n.id); paintNotes(); } } }, icon("download"), n.files ? `קבצים (${n.files})` : "קבצים"),
          !n.pending && fopen.has(n.id) ? filesPanel(n) : null,
          acts.children.length ? acts : null);
      }
      function paintNotes() {
        const ns = pOf().notes;
        put(list2, ns.length ? ns.map(noteCard) : h("div.nt-empty", null, "אין עדיין הערות מעקב לתלמיד"));
      }
      paints.push(paintNotes);

      // new note
      const text = h("textarea", { placeholder: "מה קרה, ומה נעשה", maxlength: "1500", rows: "3" });
      const treat = h("select", null, h("option", { value: "0" }, "ללא סוג טיפול"), O.treatments.map(t => h("option", { value: t.id }, t.label)));
      const prio = h("select", null, O.priorities.map(p => h("option", { value: p.id }, p.label)));
      const day = h("input", { type: "date", value: todayISO() });
      const priv = h("input", { type: "checkbox" }), pub = h("input", { type: "checkbox" });
      let newFile = null;
      const filePick = h("input", { type: "file", hidden: true, accept: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.csv,.jpg,.jpeg,.png,.gif,.heic,.webp" });
      const fileName = h("span.muted", null, "");
      const fileBtn = h("button.btn.small", { type: "button", on: { click: () => filePick.click() } }, icon("download"), "צירוף קובץ");
      filePick.addEventListener("change", () => {
        const f = filePick.files[0]; filePick.value = "";
        if (!f || !sizeOk(f)) return;
        newFile = f; fileName.textContent = f.name;
      });
      const share = [];
      const shareChips = h("div.chips");
      const shareSel = h("select", null, h("option", { value: "" }, "שיתוף עם מורה…"), O.teachers.map(t => h("option", { value: t.id }, t.name)));
      function paintShare() {
        put(shareChips, share.map(id => h("button.chip.on", { type: "button", title: "הסרה", on: { click: () => { share.splice(share.indexOf(id), 1); paintShare(); } } },
          (O.teachers.find(t => t.id === id) || {}).name || id)));
      }
      shareSel.addEventListener("change", () => { if (shareSel.value && !share.includes(shareSel.value)) { share.push(shareSel.value); paintShare(); } shareSel.value = ""; });
      priv.addEventListener("change", () => { if (priv.checked) pub.checked = false; pub.disabled = priv.checked; });
      const saveBtn = h("button.btn.primary", { type: "button", on: { click: () => {
        const t = text.value.trim();
        if (!t) { toast("כתוב את תוכן ההערה", true); text.focus(); return; }
        if (!day.value) { toast("בחר תאריך", true); return; }
        const draft = { text: t, date: heDate(day.value), hour: 0, minute: 0, treatmentId: treat.value, priority: Number(prio.value),
          private: priv.checked, public: pub.checked && !priv.checked, teacherIds: share.slice() };
        const tr = O.treatments.find(x => x.id === treat.value);
        noteChange(() => { pOf().notes.push({ id: "tmp" + Date.now(), text: t, teacher: "", updated: "נשמרת…", treatment: tr ? tr.label : "",
          priority: draft.priority, taken: false, files: 0, private: draft.private, public: draft.public, pending: true }); },
          async () => {
            const att = newFile;
            let r = await noteCall({ op: "add", pupil: s.sid, draft });
            if (att && r.newId) {
              try { await apiUpload(url, r.newId, att); r = await api(`/api/notes?url=${encodeURIComponent(url)}`); }
              catch (e) { toast("ההערה נשמרה, אבל הקובץ לא צורף: " + e.message, true); }
            }
            return r;
          }, "✓ ההערה נשמרה בסמארט סקול");
        toast("ההערה נשמרת…");
        close();
      } } }, "שמירת הערה");
      box.append(
        h("div.nt-head", null, h("h3", null, "הערות מעקב"), h("span.muted", null, s.name),
          h("button.icon-btn.close", { type: "button", "aria-label": "סגירה", on: { click: close } }, icon("close"))),
        h("div.nt-body", null,
          list2,
          h("div.nt-new", null,
            h("h4", null, "הערה חדשה"),
            h("div.field", null, text),
            h("div.nt-row", null,
              h("div.field", null, h("label", null, "סוג טיפול"), treat),
              h("div.field", null, h("label", null, "עדיפות"), prio),
              h("div.field", null, h("label", null, "תאריך יעד"), day)),
            h("div.field", null, shareSel, shareChips),
            h("div.nt-fadd", null, fileBtn, filePick, fileName),
            h("div.nt-checks", null,
              h("label.check", null, priv, " הערה פרטית"),
              pOf().publishable ? h("label.check", null, pub, " חשיפה להורים ולתלמיד") : null),
            h("div.nt-foot", null, saveBtn))));
      paintNotes();
      setTimeout(() => text.focus(), 50);
    }

    // One line per student; a tap opens a small picker (a sheet from below on a phone, a window beside the row on a
    // computer). Choosing an event marks it and closes the picker. The event's own remark, the justification and the
    // tracking notes live in the same picker.
    function toggleEv(s, t) {
      const want = !evOf(s, t.id);
      const ev = draft.events[s.sid] = draft.events[s.sid] || {};
      if (want === !!s.events[t.id]) delete ev[t.id]; else ev[t.id] = want;
      if (!Object.keys(ev).length) delete draft.events[s.sid];
      if (!want) delete draft.justify[`${s.sid}:${t.id}`];
      haptic("light"); syncFoot();
    }
    // the three events teachers use all the time sit on the student's line as buttons; the rest are behind ⋯
    const QUICK = [{ label: "איחור", ic: "⏰" }, { label: "חיסור", ic: "✕" }, { label: "הפרעה", ic: "⚡" }];
    const typeBy = label => L.types.find(t => t.label === label);
    const isQuick = t => QUICK.some(q => q.label === t.label);
    function quickTap(s, label) {
      const t = typeBy(label); if (!t) return;
      if (!evOf(s, t.id)) {                       // late and absent exclude each other; a disturbance can go with either
        const other = typeBy(label === "איחור" ? "חיסור" : label === "חיסור" ? "איחור" : "");
        if (other && evOf(s, other.id)) toggleEv(s, other);
      }
      toggleEv(s, t);
    }
    function closePicker() {
      document.querySelectorAll(".pk-scrim, .pk").forEach(e => e.remove());
      document.querySelectorAll(".stu.open").forEach(r => r.classList.remove("open"));
    }
    function openPicker(s, row, repaintRow) {
      closePicker();
      row.classList.add("open");
      const scrim = h("div.pk-scrim", { on: { click: closePicker } });
      const pk = h("div.pk", { role: "dialog", "aria-label": `אירועים: ${s.name}` });
      const paintPk = () => {
        const anyEv = L.types.some(t => evOf(s, t.id));
        const evs = h("div.pk-evs", null, L.types.map(t => {
          const on = evOf(s, t.id);
          return h("button.pk-ev", { type: "button", class: on ? "on" : "", "aria-pressed": on ? "true" : "false",
            style: on ? `background:${tColor(t.label)}` : "",
            on: { click: () => { toggleEv(s, t); repaintRow(); closePicker(); } } },
            h("span.pk-dot", { style: `background:${on ? "#fff" : tColor(t.label)}` }), t.label);
        }));
        // justification (late / absent), in the same save
        const asked = L.types.filter(t => JUSTIFIABLE.has(t.label) && evOf(s, t.id));
        const just = asked.length ? h("div.pk-just", null, asked.map(t => {
          const k = `${s.sid}:${t.id}`;
          if (s.justified && s.justified[t.id] === true && !(s.sid in draft.events && t.id in draft.events[s.sid])) return h("span.just-done", null, icon("check"), `${t.label} מוצדק`);
          const on = k in draft.justify;
          return h("div.just-item", null,
            h("button.chip.just", { type: "button", class: on ? "on" : "", "aria-pressed": on ? "true" : "false", on: { click: () => {
              if (on) delete draft.justify[k]; else draft.justify[k] = "";
              haptic("light"); syncFoot(); repaintRow(); paintPk();
            } } }, `הצדקה ל${t.label}`),
            on ? h("label.just-note", null, h("span", null, "הערה להצדקה (לא חובה)"),
              h("input", { type: "text", maxlength: "250", value: draft.justify[k], on: { input: e => { draft.justify[k] = e.target.value; } } })) : null);
        })) : null;
        // the event's remark: only with an event (Smart School keeps it only then)
        const rem = remOf(s) || "";
        const remBox = anyEv ? h("div.pk-rem", null, h("label", null, "הערה לאירוע (לא חובה)"),
          h("input", { type: "text", maxlength: "600", value: rem, placeholder: "מה קרה? נשמר עם האירוע בדיווח", on: {
            input: e => { if (e.target.value === s.remark) delete draft.remarks[s.sid]; else draft.remarks[s.sid] = e.target.value; syncFoot(); repaintRow(); },
            keydown: e => { if (e.key === "Enter") closePicker(); } } })) : null;
        const nn = noteCount(s);
        const track = trk.err ? null : h("button.pk-track", { type: "button", disabled: !trk.data, on: { click: () => { closePicker(); openNotes(s); } } },
          icon("note"), nn ? `הערות מעקב (${nn})` : "הערת מעקב");
        pk.replaceChildren(h("div.pk-grab"), h("div.pk-head", null, h("b", null, s.name), h("span", null, title)), evs,
          ...[track ? h("div.pk-more", null, track) : null].filter(Boolean));   // justification and the remark sit on the student's line
      };
      paintPk();
      document.body.append(scrim, pk);
      if (matchMedia("(min-width: 761px)").matches) {        // a computer: beside the row, inside the window
        const r = row.getBoundingClientRect(), hh = pk.offsetHeight, w = pk.offsetWidth;
        pk.style.top = Math.max(10, Math.min(innerHeight - hh - 10, r.top)) + "px";
        pk.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left - w - 10)) + "px";
      }
    }

    function studentRow(s, i) {
      const row = h("div.stu.stu-line");
      let remOpen = false;
      function paint() {
        const changed = (s.sid in draft.events) || (s.sid in draft.remarks);
        row.classList.toggle("changed", changed);
        const on = L.types.filter(t => evOf(s, t.id));
        // under the name: each chosen event, with its justification right beside it (late / absent)
        const tags = h("div.stu-tags", null, on.map(t => {
          const k = `${s.sid}:${t.id}`;
          const done = s.justified && s.justified[t.id] === true && !(s.sid in draft.events && t.id in draft.events[s.sid]);
          const just = !JUSTIFIABLE.has(t.label) ? null
            : done ? h("span.stu-just.done", null, "✓ מוצדק")
            : h("button.stu-just", { type: "button", class: k in draft.justify ? "on" : "", "aria-pressed": k in draft.justify ? "true" : "false",
                on: { click: e => { e.stopPropagation(); if (k in draft.justify) delete draft.justify[k]; else draft.justify[k] = ""; haptic("light"); syncFoot(); paint(); } } },
                k in draft.justify ? "✓ הצדקה" : "הצדקה");
          return h("span.stu-ev", null,
            isQuick(t) ? null : h("span.stu-tag", { style: `background:${tColor(t.label)}` }, t.label,
              h("button.stu-tag-x", { type: "button", "aria-label": `ביטול ${t.label}`, on: { click: e => { e.stopPropagation(); toggleEv(s, t); paint(); } } }, "✕")),
            just);
        }),
          on.length && remOf(s) ? h("span.stu-remtxt", null, "📝 " + remOf(s)) : null);
        // the event's remark, typed right here
        const remBox = on.length && remOpen ? h("div.stu-rem-in", { on: { click: e => e.stopPropagation() } },
          h("input", { type: "text", maxlength: "600", enterkeyhint: "done", value: remOf(s) || "", placeholder: "מה קרה? נשמר עם האירוע בדיווח", on: {
            input: e => { if (e.target.value === s.remark) delete draft.remarks[s.sid]; else draft.remarks[s.sid] = e.target.value; row.classList.toggle("changed", true); syncFoot(); },
            keydown: e => { if (e.key === "Enter") { remOpen = false; paint(); } } } })) : null;
        // a justification's own remark
        const justNotes = !remOpen ? [] : on.filter(t => `${s.sid}:${t.id}` in draft.justify).map(t => { const k = `${s.sid}:${t.id}`;
          return h("label.just-note", { on: { click: e => e.stopPropagation() } }, h("span", null, `הערה להצדקת ה${t.label} (לא חובה)`),
            h("input", { type: "text", maxlength: "250", enterkeyhint: "done", value: draft.justify[k], on: { input: e => { draft.justify[k] = e.target.value; },
              keydown: e => { if (e.key === "Enter") { remOpen = false; paint(); } } } })); });
        const qbtn = q => { const t = typeBy(q.label); if (!t) return null; const act = evOf(s, t.id);
          return h("button.stu-q", { type: "button", class: act ? "on" : "", "aria-pressed": act ? "true" : "false", "aria-label": q.label, title: q.label,
            style: act ? `--qc:${tColor(q.label)}` : "",
            on: { click: e => { e.stopPropagation(); quickTap(s, q.label); paint(); } } }, q.ic); };
        const pen = h("button.stu-q.stu-pen", { type: "button", class: remOf(s) ? "has" : "", disabled: !on.length, "aria-label": "הערה לאירוע", title: on.length ? "הערה לאירוע" : "סמן קודם אירוע",
          on: { click: e => { e.stopPropagation(); remOpen = !remOpen; paint(); if (remOpen) setTimeout(() => row.querySelector(".stu-rem-in input")?.focus(), 30); } } }, "✏️");
        const more = h("button.stu-more", { type: "button", "aria-haspopup": "dialog", "aria-label": "עוד אירועים", title: "עוד אירועים",
          class: on.some(t => !isQuick(t)) ? "on" : "", on: { click: e => { e.stopPropagation(); openPicker(s, row, paint); } } }, "⋯");
        // the icons sit right after the name (a fixed-width name column keeps them one under the other); the remark fields go on their own line below
        const below = [remBox, ...justNotes].filter(Boolean);
        row.replaceChildren(h("div.stu-top", null,
          h("span.stu-num", null, i + 1), h("div.stu-mid", null, h("span.stu-name", null, s.name), tags),
          h("div.stu-acts", null, ...QUICK.map(qbtn), pen, more)),
          ...(below.length ? [h("div.stu-below", null, ...below)] : []));
      }
      paints.push(paint);
      paint();
      return row;
    }
    list.append(...L.students.map(studentRow));
    // key to the icons: one line; on a phone it is dropped unless it fits on a single line
    const legend = h("div.stu-legend", { "aria-hidden": "true" }, ...[["⏰", "איחור"], ["✕", "חיסור"], ["⚡", "הפרעה"], ["✏️", "הערה"], ["⋯", "עוד"]]
      .map(([i, t]) => h("span", null, h("b", null, i), " " + t)));
    list.prepend(legend);
    requestAnimationFrame(() => { if (legend.scrollWidth > legend.clientWidth + 1) legend.remove(); });

    async function save() {
      saveBtn.disabled = true; saveBtn.textContent = "שומר…";
      try {
        const res = await api("/api/lesson", { method: "POST", body: { url, draft, key: title } });
        sheetGuard = null;
        const jm = res.justified && res.justified.missed ? res.justified.missed.length : 0;
        if (res.missed && res.missed.length) {
          toast("נשמר, אבל לא נקלטו: " + res.missed.join(", "), true);
          renderLesson(url, res.lesson, title, sub);  // stay open to show what is missing
        } else if (jm) {
          toast(`נשמר, אבל ${jm} הצדקות לא נרשמו. כדאי לבדוק בסמארט סקול`, true);
          renderLesson(url, res.lesson, title, sub);
        } else {
          toast(res.justified && res.justified.done ? `✓ נשמר, ${res.justified.done} הצדקות נרשמו` : "✓ נשמר");
          closeSheet();
        }
        loadWeek();
      } catch (err) {
        toast(err.refused ? "לא נשמר: " + err.message : err.message, true);
        saveBtn.disabled = false; saveBtn.textContent = "שמירה";
      }
    }

    const body = h("div", null,
      freeOpt ? null : h("div.field", null, h("label", null, "נושא השיעור"), topicSel),
      topicTextField,
      h("div.students-head", null, h("h3", null, "תלמידים"), h("span.muted", null, `${L.students.length} בכיתה · לחיצה על תלמיד פותחת את האירועים`)),
      list);
    openSheet(title, sub, body, [footInfo, resetBtn, saveBtn]);
    sheetGuard = () => !dirty() || confirm("יש שינויים שלא נשמרו. לסגור בלי לשמור?");
    syncTopic(); syncFoot();
  }

  // ── non-frontal hour (פרטני, שהייה, תפקיד…) ─────────────────────────
  async function openEvent(it, date, hour, title) {
    const sub = `שעה ${hour} · יום ${dayName(date)} ${dm(date)}`;
    openSheet(title, sub, loading("פותח את השעה…"));
    let E;
    try { E = await api(`/api/event?url=${encodeURIComponent(it.eventUrl)}`); }
    catch (err) { openSheet(title, sub, h("div.empty-state", null, err.message)); return; }
    let status = E.status;
    const seg = h("div.seg");
    const paintSeg = () => seg.replaceChildren(
      h("button", { class: status === "1" ? "on" : "", on: { click: () => { status = "1"; paintSeg(); } } }, "התקיים"),
      h("button", { class: status === "0" ? "on" : "", on: { click: () => { status = "0"; paintSeg(); } } }, "בוטל"));
    paintSeg();
    const desc = h("textarea", { value: E.description || "", placeholder: "מה נעשה בשעה" });
    const subj = h("select", null, h("option", { value: "" }, "— בחר מקצוע —"),
      E.subjects.map(o => h("option", { value: o.id, selected: o.id === E.subjectId }, o.label)));
    const saveBtn = h("button.btn.primary", { on: { click: async () => {
      saveBtn.disabled = true; saveBtn.textContent = "שומר…";
      try {
        await api("/api/event", { method: "POST", body: { url: E.url || it.eventUrl, draft: {
          status: status === E.status ? null : status,
          description: desc.value === E.description ? null : desc.value,
          subjectId: subj.value === E.subjectId ? null : subj.value } } });
        toast("✓ נשמר"); closeSheet(); loadWeek();
      } catch (err) { toast(err.refused ? "לא נשמר: " + err.message : err.message, true); saveBtn.disabled = false; saveBtn.textContent = "שמירה"; }
    } } }, "שמירה");
    openSheet(title, sub, h("div", null,
      E.typeLabel ? h("div.field", null, h("span.badge", null, E.typeLabel)) : null,
      h("div.field", null, h("div.label", null, "סטטוס"), seg),
      h("div.field", null, h("label", null, "נושא / תיאור"), desc),
      E.subjects.length ? h("div.field", null, h("label", null, "מקצוע"), subj) : null),
      [h("div.grow"), saveBtn]);
  }


  // ── full timetable (שוטף): by teacher or by class ───────────────────
  const tt = { weekOf: todayISO(), cache: {}, data: null, mode: "teacher", teacher: "", cls: "", day: null };
  try {
    const saved = JSON.parse(localStorage.getItem("tt") || "{}");
    if (saved.mode && saved.mode !== "admin") tt.mode = saved.mode;
    if (saved.teacher) tt.teacher = saved.teacher;
    if (saved.cls) tt.cls = saved.cls;
  } catch (e) { /* private window: start fresh */ }
  function ttSave() {
    if (tt.mode === "admin") return;
    try { localStorage.setItem("tt", JSON.stringify({ mode: tt.mode, teacher: tt.teacher, cls: tt.cls })); } catch (e) { /* ignore */ }
  }
  $("#ttPrevWeek").onclick = () => { tt.weekOf = addDays(tt.weekOf, -7); tt.day = null; loadTT(); };
  $("#ttNextWeek").onclick = () => { tt.weekOf = addDays(tt.weekOf, 7); tt.day = null; loadTT(); };
  $("#ttThisWeek").onclick = () => { tt.weekOf = todayISO(); tt.day = null; ttPicker.setValue(todayISO()); loadTT(); };
  const ttPicker = datePicker({ value: todayISO(), label: "מעבר ל:", onPick: d => { tt.weekOf = d; tt.day = d; loadTT(); } });
  $("#ttThisWeek").after(ttPicker);
  document.querySelectorAll("#ttMode button").forEach(b => b.addEventListener("click", () => {
    tt.mode = b.dataset.mode; ttSave(); renderTT();
  }));
  $("#ttAdminTab").addEventListener("click", () => { if (!tt.data) loadTT(); });

  async function loadTT() {
    const grid = $("#ttGrid");
    const key = weekStart(tt.weekOf);
    if (!tt.cache[key]) {
      grid.replaceChildren(loading("קורא את המערכת משוטף…"));
      $("#ttWho").replaceChildren();
      try { tt.cache[key] = await api(`/api/timetable?date=${tt.weekOf}`); }
      catch (err) { grid.replaceChildren(h("div.empty-state", null, err.message)); return; }
    }
    tt.data = tt.cache[key];
    renderTT();
  }
  function weekStart(s) { return addDays(s, -parseISO(s).getDay()); }

  const PRIV_CLASS = { "פרטני": "private", "שהייה": "stay", "גמול": "private" };
  function ttSlotsAt(date, hour) {
    const D = tt.data;
    if (tt.mode === "teacher") {
      return D.slots.filter(x => x.t === tt.teacher && x.date === date && x.hour === hour);
    }
    const mine = D.slots.filter(x => x.date === date && x.hour === hour && x.kind !== "blocked"
      && (x.classes || []).includes(tt.cls));
    // A substitute's row is already shown on the absent teacher's lesson.
    return mine.filter(x => x.kind !== "fill" || !mine.some(y => y.kind === "lesson" && y.absent && y.gid === x.gid));
  }
  const tName = id => ((tt.data.teachers.find(t => t.id === id) || {}).name || "");

  function ttSlot(x, date, hour) {
    const teacherMode = tt.mode === "teacher";
    let cls = "", title = x.title || "", sub = "";
    if (x.kind === "blocked") {
      return h("div.slot.tt-blocked", { title: "לא זמין בשעה זו", "aria-label": `שעה ${hour}: לא זמין` });
    }
    if (x.kind === "lesson") { cls = "lesson"; sub = teacherMode ? (x.classes || []).join(", ") : tName(x.t); }
    if (x.kind === "private") { cls = "k-" + (PRIV_CLASS[x.tag] || "other"); title = x.tag; sub = x.title !== x.tag ? x.title : ""; if (!teacherMode) sub = tName(x.t); }
    if (x.kind === "fill") { cls = "lesson swap"; sub = teacherMode ? `${(x.classes || []).join(", ")} · במקום ${x.instead}` : `${tName(x.t)} · במקום ${x.instead}`; }
    let status = null;
    if (x.absent) {
      cls += " tt-absent";
      status = x.cancel ? h("span.tt-st.bad", null, "בוטל")
        : x.sub ? h("span.tt-st", null, "ממלא: ", x.sub)
        : x.kind === "lesson" ? h("span.tt-st.bad", null, "נעדר · לא שובץ") : h("span.tt-st", null, "נעדר");
    }
    const label = [x.kind === "fill" ? "מילוי מקום" : "", title, sub, x.absent ? "נעדר" : "", x.exam ? "מבחן" : ""].filter(Boolean).join(", ");
    return h("button.slot", {
      class: cls, style: x.kind === "lesson" || x.kind === "fill" ? `--subj:${inkOf(title)}` : null,
      "aria-label": `שעה ${hour}: ${label}`, on: { click: () => ttDetails(x, date, hour) },
    },
      h("div.s-title", null, x.kind === "fill" ? swapIcon() : null, title, x.exam ? h("span.tt-exam", null, "מבחן") : null),
      sub ? h("div.s-sub", null, sub) : null,
      status);
  }

  function ttDetails(x, date, hour) {
    const rows = [];
    const row = (k, v) => v ? rows.push(h("div.tt-row", null, h("span", null, k), h("b", null, v))) : null;
    row("מורה", tName(x.t));
    row("כיתה", (x.classes || []).join(", "));
    if (x.kind === "private") row("סוג", x.tag);
    if (x.pupils) row("תלמידים", String(x.pupils));
    if (x.kind === "fill") row("מילוי מקום במקום", x.instead);
    if (x.absent) row("מצב", x.cancel ? "השיעור בוטל" : x.sub ? `המורה נעדר, ממלא מקום: ${x.sub}` : "המורה נעדר, עוד לא שובץ ממלא מקום");
    row("מבחן", x.exam);
    const jumps = [];
    if (tt.mode === "class" || x.kind === "fill") {
      jumps.push(h("button.btn", { on: { click: () => { tt.mode = "teacher"; tt.teacher = x.t; tt.day = date; ttSave(); closeSheet(); renderTT(); } } },
        `המערכת של ${tName(x.t)}`));
    }
    if (x.absent && x.sub) {
      const sid = (tt.data.teachers.find(t => t.name === x.sub) || {}).id;
      if (sid) jumps.push(h("button.btn", { on: { click: () => { tt.mode = "teacher"; tt.teacher = sid; tt.day = date; ttSave(); closeSheet(); renderTT(); } } },
        `המערכת של ${x.sub}`));
    }
    for (const c of x.classes || []) {
      if (tt.mode === "class" && c === tt.cls) continue;
      jumps.push(h("button.btn", { on: { click: () => { tt.mode = "class"; tt.cls = c; tt.day = date; ttSave(); closeSheet(); renderTT(); } } },
        `המערכת של כיתה ${c}`));
    }
    const title = x.kind === "private" ? x.tag : (x.title || "שיעור");
    openSheet(title, `${dayName(date)} ${dm(date)} · שעה ${hour}`,
      h("div", null, h("div.tt-rows", null, rows), jumps.length ? h("div.tt-jumps", null, jumps) : null));
  }

  /** A search box + every teacher; inline (nothing chosen yet) or in the sheet. */
  function ttTeacherList(inSheet) {
    const D = tt.data;
    const input = h("input.tt-search", { type: "search", placeholder: "חיפוש מורה…", "aria-label": "חיפוש מורה", autocomplete: "off" });
    const list = h("div.t-list.tt-tlist");
    const counts = {};
    D.slots.forEach(x => { if (x.kind === "lesson" || x.kind === "fill") counts[x.t] = (counts[x.t] || 0) + 1; });
    const draw = () => {
      const q = input.value.trim();
      const found = D.teachers.filter(t => !q || q.split(/\s+/).every(w => t.name.includes(w)));
      list.replaceChildren(...found.map(t => h("button.t-btn", {
        class: t.id === tt.teacher ? "on" : "",
        on: { click: () => { tt.teacher = t.id; tt.mode = "teacher"; ttSave(); if (inSheet) closeSheet(); renderTT(); } },
      }, h("span", null, t.name), counts[t.id] ? h("span.tag", null, `${counts[t.id]} ש׳`) : null)));
      if (!found.length) list.append(h("div.empty-state", null, "לא נמצא מורה בשם הזה"));
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", e => { if (e.key === "Enter") { const b = list.querySelector("button"); if (b) b.click(); } });
    draw();
    return { el: h("div.tt-tpick", null, input, list), input };
  }
  function ttTeacherPicker() {
    const p = ttTeacherList(true);
    openSheet("בחירת מורה", "הקלד חלק מהשם, או בחר מהרשימה", p.el);
    setTimeout(() => p.input.focus(), 250);
  }


  // ── who is free at a given hour (for finding a substitute) ──────────
  function nowHour(date) {
    const D = tt.data, times = D.times || {};
    if (date !== todayISO() || !Object.keys(times).length) return null;
    const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    const starts = D.hours.map(hr => [hr, times[hr]]).filter(x => x[1])
      .map(([hr, t]) => [hr, +t.slice(0, 2) * 60 + +t.slice(3)]);
    const cur = starts.filter(([, m]) => m <= mins).pop();   // the lesson going on now
    return cur ? cur[0] : (starts[0] || [null])[0];
  }
  function freeState(t, date, hour) {
    const D = tt.data;
    const day = D.slots.filter(x => x.t === t.id && x.date === date && x.kind !== "blocked");
    const at = D.slots.filter(x => x.t === t.id && x.date === date && x.hour === hour);
    if (at.some(x => x.absent)) return { g: "absent", label: "נעדר" };
    const teach = at.find(x => x.kind === "lesson" || x.kind === "fill");
    if (teach) return { g: "busy", label: `${teach.kind === "fill" ? "מילוי מקום · " : ""}${teach.title} ${(teach.classes || []).join(", ")}`.trim() };
    const priv = at.find(x => x.kind === "private");
    if (priv) return { g: "private", label: priv.tag };
    if (at.some(x => x.kind === "blocked") || !day.length) return { g: "off", label: "לא בבית הספר" };
    const hrs = day.map(x => x.hour);
    if (hour > Math.min(...hrs) && hour < Math.max(...hrs)) return { g: "free", label: "פנוי (חלון)" };
    return { g: "edge", label: hour < Math.min(...hrs) ? `מתחיל בשעה ${Math.min(...hrs)}` : `סיים בשעה ${Math.max(...hrs)}` };
  }
  function renderFree() {
    const D = tt.data, days = D.days, today = todayISO(), grid = $("#ttGrid");
    if (!tt.day || !days.some(d => d.date === tt.day)) {
      tt.day = (days.find(d => d.date === today) || days.find(d => d.date > today) || days[0] || {}).date;
    }
    const dayObj = days.find(d => d.date === tt.day) || {};
    if (!tt.freeHour || tt.freeDay !== tt.day) { tt.freeHour = nowHour(tt.day) || D.hours[0]; tt.freeDay = tt.day; }
    const times = D.times || {};
    $("#ttWho").replaceChildren(h("div.tt-hours", { role: "tablist", "aria-label": "שעה" }, D.hours.map(hr => h("button.chip", {
      class: hr === tt.freeHour ? "on" : "", role: "tab", "aria-selected": hr === tt.freeHour ? "true" : "false",
      on: { click: () => { tt.freeHour = hr; renderFree(); } },
    }, `שעה ${hr}`, times[hr] ? h("small", null, " ", times[hr]) : null))));
    $("#ttDayChips").replaceChildren(...days.map(d => h("button.day-chip", {
      class: (d.date === tt.day ? "active" : "") + (d.date === today ? " today" : ""),
      on: { click: () => { tt.day = d.date; renderFree(); } },
    }, ...dayChipLabel(d.date))));
    $("#ttDayChips").style.display = "flex";
    if (dayObj.vacation) { grid.replaceChildren(h("div.tt-inline", null, h("div.empty-state", null, `${dayObj.vacation}: אין לימודים`))); return; }
    const groups = { free: [], private: [], edge: [], busy: [], absent: [], off: [] };
    for (const t of D.teachers) { const st = freeState(t, tt.day, tt.freeHour); groups[st.g].push({ t, st }); }
    const TITLES = {
      free: ["פנויים", "יש להם שיעורים לפני ואחרי השעה הזאת"],
      private: ["בפרטני, שהייה או תפקיד", "אפשר לבקש מהם למלא מקום"],
      edge: ["פנויים, מחוץ לשעות שלהם היום", "לפני תחילת או אחרי סוף היום שלהם"],
      busy: ["מלמדים", ""], absent: ["נעדרים", ""], off: ["לא בבית הספר בשעה הזאת", ""],
    };
    const order = ["free", "private", "edge", "busy", "absent", "off"];
    const body = order.filter(g => groups[g].length).map(g => {
      const list = groups[g].sort((a, b) => (b.t.available - a.t.available) || a.t.name.localeCompare(b.t.name, "he"));
      const open = ["free", "private", "edge"].includes(g);
      return h("details.tt-free", { open: open ? "" : null, class: "g-" + g },
        h("summary", null, h("b", null, TITLES[g][0]), h("span.tt-count", null, list.length), TITLES[g][1] ? h("span.muted", null, TITLES[g][1]) : null),
        h("div.t-list", null, list.map(({ t, st }) => h("button.t-btn", {
          title: "למערכת של המורה",
          on: { click: () => { tt.mode = "teacher"; tt.teacher = t.id; ttSave(); renderTT(); } },
        }, h("span", null, t.name, !t.available && open ? h("small.muted", null, " · לא מסומן למילוי") : null),
          h("span.tag", { class: { free: "free", private: "private", edge: "free", absent: "absent" }[g] || "" }, st.label)))));
    });
    grid.replaceChildren(h("div.tt-inline.tt-freewrap", null,
      h("div.tt-freehead", null, `${dayName(tt.day)} ${dm(tt.day)} · שעה ${tt.freeHour}${times[tt.freeHour] ? " · " + times[tt.freeHour] : ""}`),
      body));
  }

  function renderTT() {
    const adm = tt.mode === "admin", box = $("#ttAdmin");
    $("#view-tt").classList.toggle("adm", adm);
    box.classList.toggle("hidden", !adm);
    document.querySelectorAll("#ttMode button").forEach(b => b.classList.toggle("on", b.dataset.mode === tt.mode));
    if (adm) {                                           // management of the school calendar, right in the timetable
      if (!box.dataset.on) { box.dataset.on = "1"; DutyUI.calendar(box, calApi(), loadSchoolCal); }
      return;
    }
    box.dataset.on = "";
    const D = tt.data;
    if (!D) return;
    const days = D.days, today = todayISO(), grid = $("#ttGrid");
    $("#ttWeekLabel").textContent = days.length ? `${dm(days[0].date)} עד ${dm(days[days.length - 1].date)}` : "";
    $("#ttLegend").classList.toggle("hidden", tt.mode === "free");
    if (tt.mode === "free") { renderFree(); return; }
    $("#ttDayChips").style.display = "";
    if (tt.mode === "teacher" && !D.teachers.some(t => t.id === tt.teacher)) tt.teacher = "";
    if (tt.mode === "class" && !D.classes.some(c => c.label === tt.cls)) tt.cls = D.classes.length ? D.classes[0].label : "";

    // who: the teacher (with prev/next) or the class chips
    const who = $("#ttWho");
    if (tt.mode === "teacher") {
      const i = D.teachers.findIndex(t => t.id === tt.teacher);
      const step = n => { const t = D.teachers[(i + n + D.teachers.length) % D.teachers.length]; tt.teacher = t.id; ttSave(); renderTT(); };
      if (i < 0) {
        who.replaceChildren(h("h2.tt-ask", null, "של איזה מורה להציג את המערכת?"));
        const p = ttTeacherList(false);
        grid.replaceChildren(h("div.tt-inline", null, p.el));
        $("#ttDayChips").replaceChildren();
        return;
      }
      const mine = D.slots.filter(x => x.t === tt.teacher);
      const n = k => mine.filter(x => x.kind === k).length;
      const absent = new Set(mine.filter(x => x.absent).map(x => x.date)).size;
      who.replaceChildren(
        h("button.icon-btn", { "aria-label": "המורה הקודם", title: "המורה הקודם", on: { click: () => step(-1) } }, h("span", { "aria-hidden": "true" }, "›")),
        h("button.tt-name", { on: { click: ttTeacherPicker }, "aria-label": "החלפת מורה" },
          h("span", null, D.teachers[i].name), h("span.tt-chev", { "aria-hidden": "true" }, "▾")),
        h("button.icon-btn", { "aria-label": "המורה הבא", title: "המורה הבא", on: { click: () => step(1) } }, h("span", { "aria-hidden": "true" }, "‹")),
        h("div.tt-stats", null,
          h("span", null, h("b", null, n("lesson")), " שיעורים"),
          n("private") ? h("span", null, h("b", null, n("private")), " פרטני ושהייה") : null,
          n("fill") ? h("span", null, h("b", null, n("fill")), " מילוי מקום") : null,
          absent ? h("span.bad", null, h("b", null, absent), absent === 1 ? " יום היעדרות" : " ימי היעדרות") : null));
    } else {
      const layers = [];
      D.classes.forEach(c => { if (!layers.includes(c.layer)) layers.push(c.layer); });
      who.replaceChildren(h("div.tt-classes", { role: "tablist", "aria-label": "כיתה" }, D.classes.map(c => h("button.chip", {
        class: c.label === tt.cls ? "on" : "", role: "tab", "aria-selected": c.label === tt.cls ? "true" : "false",
        on: { click: () => { tt.cls = c.label; ttSave(); renderTT(); } },
      }, c.label))));
    }

    if (!tt.day || !days.some(d => d.date === tt.day)) {
      tt.day = (days.find(d => d.date === today) || days.find(d => d.date > today) || days[0] || {}).date;
    }
    $("#ttDayChips").replaceChildren(...days.map(d => h("button.day-chip", {
      class: (d.date === tt.day ? "active" : "") + (d.date === today ? " today" : ""),
      on: { click: () => { tt.day = d.date; renderTT(); } },
    }, ...dayChipLabel(d.date))));
    requestAnimationFrame(() => {  // center the chosen day without scrolling the page
      const c = $("#ttDayChips"), a = $("#ttDayChips .active");
      if (a) c.scrollLeft = a.offsetLeft - c.clientWidth / 2 + a.offsetWidth / 2;
    });

    // rows: from the first to the last hour that has anything this week
    const used = D.hours.filter(hr => days.some(d => ttSlotsAt(d.date, hr).some(x => x.kind !== "blocked")));
    const hours = used.length ? D.hours.filter(hr => hr >= used[0] && hr <= used[used.length - 1]) : [];
    grid.style.setProperty("--days", days.length);
    const kids = [h("div")];
    for (const d of days) {
      const hp = hebParts(parseISO(d.date));
      kids.push(h("div.g-head", { class: (d.date === today ? "today" : "") + (d.date === tt.day ? " sel" : "") },
        h("span.gh-day", null, dayName(d.date)),
        h("span.gh-num", null, hp ? hp.day : parseISO(d.date).getDate()),
        h("span.gh-heb", null, hp ? `${hp.month} · ${dm(d.date)}` : dm(d.date))));
    }
    if (!hours.length) {
      grid.replaceChildren(...kids, h("div.empty-state", null, tt.mode === "teacher" ? "אין שיעורים למורה הזה בשבוע הזה" : "אין שיעורים לכיתה הזאת בשבוע הזה"));
      return;
    }
    hours.forEach((hr, ri) => {
      kids.push(h("div.g-hour", null, hr));
      for (const d of days) {
        const cell = h("div.g-cell", { class: (d.date === today ? "today" : "") + (d.date === tt.day ? " sel" : "") });
        if (d.vacation) {
          cell.append(ri === 0 ? h("div.slot.tt-vac", null, h("div.s-title", null, d.vacation), h("div.s-sub", null, "אין לימודים")) : h("div.tt-vac-fill"));
        } else {
          const items = ttSlotsAt(d.date, hr);
          if (!items.length) cell.append(h("div.empty-slot"));
          for (const x of items) cell.append(ttSlot(x, d.date, hr));
        }
        kids.push(cell);
      }
    });
    grid.replaceChildren(...kids);
  }

  // ── absences ────────────────────────────────────────────────────────
  async function meta() {
    if (!state.meta) state.meta = await api("/api/teachers");
    return state.meta;
  }
  function schoolDays(n) {
    const out = []; let d = todayISO();
    while (out.length < n) { if (parseISO(d).getDay() !== 6) out.push(d); d = addDays(d, 1); }
    return out;
  }
  function hoursLabel(a) {
    if (a.fromHour === 1 && a.toHour === 10) return "יום מלא";
    return a.fromHour === a.toHour ? `שעה ${a.fromHour}` : `שעות ${a.fromHour}–${a.toHour}`;
  }
  // ── the absences: yesterday / today / tomorrow / week / month / from–to, with the filters of a vice principal ──
  const ab = { mode: "day", from: todayISO(), to: todayISO(), teacher: "", reason: "", noNote: false, noSub: false, group: "day", rows: [], more: false };
  const startOfWeek = d => addDays(d, -parseISO(d).getDay());                       // Sunday
  const monthEdges = d => { const x = parseISO(d); return [iso(new Date(x.getFullYear(), x.getMonth(), 1)), iso(new Date(x.getFullYear(), x.getMonth() + 1, 0))]; };
  function absGo(mode, anchor) {
    const d = anchor || todayISO();
    ab.mode = mode;
    if (mode === "week") { ab.from = startOfWeek(d); ab.to = addDays(ab.from, 5); }
    else if (mode === "month") [ab.from, ab.to] = monthEdges(d);
    else ab.from = ab.to = d;
    state.absDate = ab.from;
    loadAbsences();
  }
  function absStep(dir) {
    if (ab.mode === "week") absGo("week", addDays(ab.from, 7 * dir));
    else if (ab.mode === "month") { const x = parseISO(ab.from); absGo("month", iso(new Date(x.getFullYear(), x.getMonth() + dir, 1))); }
    else if (ab.mode === "range") {
      const span = Math.round((parseISO(ab.to) - parseISO(ab.from)) / 86400e3) + 1;
      ab.from = addDays(ab.from, span * dir); ab.to = addDays(ab.to, span * dir); loadAbsences();
    } else { let d = addDays(ab.from, dir); if (parseISO(d).getDay() === 6) d = addDays(d, dir); absGo("day", d); }
  }
  const fromPick = datePicker({ value: ab.from, label: "מ־", allowSat: true, onPick: () => absGoBtn.classList.add("wait") });
  const toPick = datePicker({ value: ab.to, label: "עד ", allowSat: true, onPick: () => absGoBtn.classList.add("wait") });
  const absGoBtn = h("button.btn.primary.dr-go", { type: "button", on: { click: () => {
    const [a, b] = [fromPick.getValue(), toPick.getValue()].sort(); ab.mode = "range"; ab.from = a; ab.to = b; state.absDate = a; absGoBtn.classList.remove("wait"); loadAbsences(); } } }, "הצגה");
  $("#newAbsence").onclick = () => openNewAbsence();
  $("#absMore").onclick = () => { ab.more = !ab.more; paintMore(); };
  /** The panel behind "עוד": the free date range, teacher, reason, order and the reports. */
  function paintMore() {
    $("#absPanel").classList.toggle("open", ab.more);
    const b = $("#absMore"), n = [ab.teacher, ab.reason, ab.group !== "day", ab.mode === "range"].filter(Boolean).length;
    b.setAttribute("aria-expanded", String(ab.more)); b.classList.toggle("open", ab.more);
    put(b, h("span", null, ab.more ? "פחות" : "עוד"), n && !ab.more ? h("span.count", null, n) : null, icon("down"));
  }

  function absTitle() {
    const d = parseISO(ab.from), hp = hebParts(d);
    if (ab.mode === "day") {
      return hp
        ? [h("span.wt-main", null, `${dayName(ab.from)}, `, h("span.wt-days", null, hp.day), ` ב${hp.month}`),
           h("span.wt-heb", null, `${d.getDate()} ב${MONTHS[d.getMonth()]} ${d.getFullYear()}`)]
        : [h("span.wt-main", null, `${dayName(ab.from)}, `, h("span.wt-days", null, `${d.getDate()} ב${MONTHS[d.getMonth()]}`))];
    }
    if (ab.mode === "month") return [h("span.wt-main", null, `${MONTHS[d.getMonth()]} `, h("span.wt-days", null, d.getFullYear()))];
    return [h("span.wt-main", null, ab.mode === "week" ? "שבוע " : "", h("span.wt-days", null, `${dm(ab.from)} – ${dm(ab.to)}`))];
  }

  async function loadAbsences() {
    const t = todayISO();
    fromPick.setValue(ab.from); toPick.setValue(ab.to);
    put($("#absTitle"), absTitle());
    const chip = (label, on, fn) => h("button.day-chip", { type: "button", class: on ? "active" : "", on: { click: fn } }, label);
    put($("#absDates"),
      chip("אתמול", ab.mode === "day" && ab.from === addDays(t, -1), () => absGo("day", addDays(t, -1))),
      chip("היום", ab.mode === "day" && ab.from === t, () => absGo("day", t)),
      chip("מחר", ab.mode === "day" && ab.from === addDays(t, 1), () => absGo("day", addDays(t, 1))),
      chip("השבוע", ab.mode === "week" && ab.from === startOfWeek(t), () => absGo("week", t)),
      chip("החודש", ab.mode === "month" && ab.from.slice(0, 7) === t.slice(0, 7), () => absGo("month", t)));
    put($("#absRange"),
      h("button.icon-btn", { type: "button", "aria-label": "הקודם", title: "הקודם", on: { click: () => absStep(-1) } }, icon("prev")),
      fromPick, toPick, absGoBtn,
      h("button.icon-btn", { type: "button", "aria-label": "הבא", title: "הבא", on: { click: () => absStep(1) } }, icon("next")));
    paintMore();
    const list = $("#absList"), key = `${ab.from}|${ab.to}`;
    const hit = absCache.get(key);
    if (hit && Date.now() - hit.t < 30000) { ab.rows = hit.days; paintAbsences(); return; }
    put(list, loading(ab.mode === "month" || ab.mode === "range" ? "קורא משוטף… טווח ארוך לוקח כמה שניות" : "קורא משוטף…"));
    put($("#absStats")); put($("#absQuick"));
    try {
      const r = await api(`/api/absences/range?from=${ab.from}&to=${ab.to}`);
      if (key !== `${ab.from}|${ab.to}`) return;               // the dates changed meanwhile
      absCache.set(key, { t: Date.now(), days: r.days });
      ab.rows = r.days; paintAbsences();
    } catch (err) { put(list, h("div.empty-state", null, err.message)); }
  }

  /** One absence on one day: who, what, how much is covered, and what can be done. */
  /** "You were assigned": one message for all the hours this teacher covers for the same absence and class. */
  async function sendAssignedMessage(a, date, name, hour) {
    toast("⏳ מכין את ההודעה…");
    try {
      const { hours } = await api(`/api/absences/${a.id}/hours?date=${date}`);
      const mine = hours.find(z => String(z.hour) === String(hour)), cls = ContactUI.cls(mine && mine.lesson);
      const same = hours.filter(z => z.substitute === name && ContactUI.cls(z.lesson) === cls).map(z => z.hour);
      await ContactUI.send("after", name, { date, hours: same.length ? same : [hour], cls, absent: a.teacher });
    } catch (err) { toast(err.message, true); }
  }
  /** One assigned hour on the card: replace the substitute or cancel the assignment, right from the card. */
  async function editHour(btn, a, date, hh) {
    openAbsMenu(btn, [
      ["החלפת מחליף", "pencil", async () => {
        toast("⏳ בודק מי פנוי…");
        try { const { hours } = await api(`/api/absences/${a.id}/hours?date=${date}`); const hr = hours.find(z => String(z.hour) === String(hh.hour));
          if (hr) openReplace(a, date, hr); else toast("השעה לא נמצאה", true); } catch (err) { toast(err.message, true); }
      }],
      ...(window.ContactUI && ContactUI.channel(hh.sub) ? [["הודעת שיבוץ למחליף", "chat", () => sendAssignedMessage(a, date, hh.sub, hh.hour)]] : []),
      ["ביטול השיבוץ", "trash", () => removeSub(a, date, { hour: hh.hour, substitute: hh.sub }, btn), true],
    ]);
  }
  /** The less common actions of an absence (edit, delete) in a small menu, away from the main buttons. */
  function openAbsMenu(btn, items) {
    document.querySelectorAll(".abs-menu").forEach(m => m.remove());
    const menu = h("div.abs-menu", { role: "menu" }, items.map(([label, ic, fn, danger]) =>
      h("button", { type: "button", role: "menuitem", class: danger ? "danger" : "", on: { click: () => { close(); fn(); } } }, icon(ic), label)));
    const close = () => { menu.remove(); document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc, true); };
    const away = e => { if (!menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); };
    const esc = e => { if (e.key === "Escape") close(); };
    document.body.append(menu);
    const r = btn.getBoundingClientRect();
    menu.style.top = `${Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8)}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", esc, true);
    menu.querySelector("button").focus();
  }
  function absRow(x, showDate) {
    const a = { id: x.id, teacher: x.teacher, fromHour: x.fromHour, toHour: x.toHour, reason: x.reason, note: x.note };
    const total = x.lessons || 0, filled = x.filled || 0, left = total - filled, hp = hebParts(parseISO(x.date));
    return h("article.card.slip.abs", null,
      showDate ? h("div.abs-date", null, `${dayName(x.date)} ${dm(x.date)}${hp ? ` · ${hp.day} ב${hp.month}` : ""}`) : null,
      h("div.abs-head", null, h("h3", null, x.teacher), noteBadge(x),
        h("button.icon-btn.more", { type: "button", "aria-label": "עוד פעולות", "aria-haspopup": "menu", title: "עוד פעולות",
          on: { click: e => openAbsMenu(e.currentTarget, [["עריכה", "pencil", () => openEdit(a, x.date)], ["מחיקה", "trash", () => removeAbsence(a, x.date), true]]) } }, icon("more"))),
      h("div.meta", null, h("span", null, hoursLabel(a)), h("span", null, x.reason)),
      x.note ? h("div.abs-note", null, x.note) : null,
      total ? h("div.subs", null,
        h("div.subs-bar", { role: "img", "aria-label": `${filled} מתוך ${total} שיעורים משובצים` }, h("span", { style: `width:${Math.round(100 * filled / total)}%` })),
        h("div.subs-text", { class: left ? "miss" : "ok" }, left ? `חסרים ${left} מחליפים` : [icon("check"), "כל השיעורים משובצים"], h("small", null, `${filled}/${total}`)))
        : h("div.subs-text.muted", null, "אין שיעורים עם כיתה"),
      (x.hours && x.hours.length) ? h("div.subs-list", null, x.hours.map(hh => h("button.sub-row", { type: "button", class: hh.sub ? "" : "none",
        "aria-label": hh.sub ? `שעה ${hh.hour}: ${hh.sub}. עריכה` : `שעה ${hh.hour}: ללא מחליף. שיבוץ`,
        on: { click: e => hh.sub ? editHour(e.currentTarget, a, x.date, hh) : openSubs(a, x.date) } },
        h("span.sr-h", null, `שעה ${hh.hour}`), h("span.sr-n", null, hh.sub || "ללא מחליף"),
        h("span.sr-e", null, icon(hh.sub ? "pencil" : "plus"), hh.sub ? "עריכה" : "שיבוץ")))) : null,
      h("div.actions.abs-actions", null,
        left ? h("button.btn.primary.grow", { type: "button", on: { click: () => openSubs(a, x.date) } }, "שיבוץ מחליפים") : null,
        h("button.btn", { type: "button", class: left ? "" : "grow", on: { click: () => openSummary(a, x.date) } }, left ? "סיכום" : "עריכת שיבוצים"),
        x.sickNote === undefined ? null : h("button.btn", { type: "button", on: { click: () => attachSickNote(x) } }, x.sickNote ? "קובץ נוסף" : "צירוף אישור"),
        null));
  }

  function paintAbsences() {
    const all = ab.rows || [];
    const teachers = [...new Set(all.map(x => x.teacher))].sort((p, q) => p.localeCompare(q, "he"));
    const reasons = [...new Set(all.map(x => x.reason).filter(Boolean))];
    if (ab.teacher && !teachers.includes(ab.teacher)) ab.teacher = "";
    if (ab.reason && !reasons.includes(ab.reason)) ab.reason = "";
    const rows = all.filter(x => (!ab.teacher || x.teacher === ab.teacher) && (!ab.reason || x.reason === ab.reason)
      && (!ab.noNote || x.sickNote === false) && (!ab.noSub || (x.lessons || 0) > (x.filled || 0)));
    const missNote = all.filter(x => x.sickNote === false).length, missSub = all.filter(x => (x.lessons || 0) > (x.filled || 0)).length;
    const again = () => paintAbsences();
    const toggle = (label, n, key) => h("button.chip", { type: "button", "aria-pressed": String(!!ab[key]), class: (ab[key] ? "on " : "") + (n ? "warnc" : ""),
      on: { click: () => { ab[key] = !ab[key]; again(); } } }, label, h("b", null, n));
    const sel = (label, key, opts) => h("label.fsel", null, h("span", null, label),
      h("select", { on: { change: e => { ab[key] = e.target.value; paintMore(); again(); } } }, opts.map(([v, t]) => h("option", { value: v, selected: ab[key] === v }, t))));
    put($("#absQuick"), toggle("חסר אישור מחלה", missNote, "noNote"), toggle("חסרים מחליפים", missSub, "noSub"));
    put($("#absFields"),
      sel("מורה", "teacher", [["", "כל המורים"], ...teachers.map(t => [t, t])]),
      reasons.length > 1 ? sel("סיבה", "reason", [["", "כל הסיבות"], ...reasons.map(t => [t, t])]) : null,
      sel("מיון", "group", [["day", "לפי יום"], ["teacher", "לפי מורה"]]));
    paintMore();
    const lessons = rows.reduce((n, x) => n + (x.lessons || 0), 0), filled = rows.reduce((n, x) => n + (x.filled || 0), 0);
    put($("#absStats"), rows.length ? h("div.muted", null,
      `${rows.length} ${rows.length === 1 ? "היעדרות" : "היעדרויות"} · ${lessons} שיעורים · ${lessons - filled} בלי מחליף`) : null);
    const list = $("#absList");
    if (!rows.length) {
      put(list, h("div.empty-state", null, all.length ? "אין היעדרויות שמתאימות לסינון" : "אין היעדרויות בטווח הזה"));
      return;
    }
    const groups = new Map();
    const sorted = rows.slice().sort((p, q) => p.date.localeCompare(q.date) || p.teacher.localeCompare(q.teacher, "he"));
    const byTeacher = ab.group === "teacher";
    sorted.forEach(x => { const k = byTeacher ? x.teacher : x.date; (groups.get(k) || groups.set(k, []).get(k)).push(x); });
    const order = [...groups.keys()];
    if (byTeacher) order.sort((p, q) => groups.get(q).length - groups.get(p).length || p.localeCompare(q, "he"));
    const single = ab.mode === "day";
    put(list, order.flatMap(k => {
      const g = groups.get(k);
      const head = single && !byTeacher ? null : h("h2.abs-group", null,
        byTeacher ? k : `${dayName(k)} ${dm(k)}`,
        h("span.count", null, byTeacher
          ? `${g.length} ${g.length === 1 ? "יום" : "ימים"} · ${g.reduce((n, x) => n + ((x.lessons || 0) - (x.filled || 0)), 0)} בלי מחליף`
          : `${g.length}`));
      return [head, ...g.map(x => absRow(x, byTeacher))];
    }));
  }

  // Sick absences: was a sick note attached in the teachers' page?
  function noteBadge(a) {
    if (a.sickNote === true) return h("span.note-badge.ok", null, "✓ אישור מחלה");
    if (a.sickNote === false) return h("span.note-badge.miss", null, "חסר אישור");
    return null;
  }

  /** The office attaches a sick note to a teacher's absence: the file goes to the teachers' folder in Drive, through the bot. */
  function attachSickNote(x) {
    const inp = h("input", { type: "file", accept: "image/*,application/pdf", hidden: true });
    document.body.append(inp);
    inp.addEventListener("change", async () => {
      const f = inp.files[0]; inp.remove();
      if (!f) return;
      const mime = f.type || (/\.pdf$/i.test(f.name) ? "application/pdf" : "");
      if (!["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"].includes(mime)) { toast("אפשר לצרף תמונה או קובץ PDF", true); return; }
      if (f.size > 7 * 1024 * 1024) { toast("הקובץ גדול מדי (עד 7MB)", true); return; }
      toast("מעלה את האישור…");
      try {
        const headers = { "Content-Type": "application/octet-stream", "X-Teacher": encodeURIComponent(x.teacher), "X-Absence": String(x.id), "X-Mime": mime };
        if (tg) headers["X-Tg-Init-Data"] = tg.initData;
        const res = await fetch("/api/sicknote", { method: "POST", headers, credentials: "same-origin", body: f });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) { showLogin(); throw new Error("צריך להתחבר"); }
        if (!res.ok) throw new Error(data.error || `שגיאה (${res.status})`);
        absCache.clear(); toast("✓ האישור צורף"); loadAbsences();
      } catch (err) { toast(err.message, true); }
    });
    inp.click();
  }

  function hourSelect(v) { return h("select", null, Array.from({ length: 10 }, (_, i) => h("option", { value: i + 1, selected: i + 1 === v }, i + 1))); }
  function reasonSelect(m, selectedId, selectedName) {
    const seen = new Set();
    return h("select", null, Object.entries(m.reasons).filter(([, n]) => !seen.has(n) && seen.add(n))
      .map(([id, n]) => h("option", { value: id, selected: selectedId ? String(selectedId) === id : n === selectedName }, n)));
  }

  async function openNewAbsence() {
    openSheet("היעדרות חדשה", "תישמר בשוטף", loading());
    let m;
    try { m = await meta(); } catch (err) { openSheet("היעדרות חדשה", "", h("div.empty-state", null, err.message)); return; }
    const teacher = h("select", null, h("option", { value: "" }, "— בחר מורה —"), m.teachers.map(t => h("option", { value: t.id }, t.name)));
    let fromV = state.absDate, toV = state.absDate;
    const to = datePicker({ value: toV, onPick: d => { toV = d; } });
    const from = datePicker({ value: fromV, onPick: d => { fromV = d; if (toV < d) { toV = d; to.setValue(d); } } });
    let full = true;
    const fh = hourSelect(1), th = hourSelect(10);
    const hoursRow = h("div.row2.hidden", null, h("div.field", null, h("label", null, "משעה"), fh), h("div.field", null, h("label", null, "עד שעה"), th));
    const scope = h("div.seg");
    const paintScope = () => {
      scope.replaceChildren(
        h("button", { class: full ? "on" : "", on: { click: () => { full = true; paintScope(); } } }, "יום מלא"),
        h("button", { class: full ? "" : "on", on: { click: () => { full = false; paintScope(); } } }, "חלק מהיום"));
      hoursRow.classList.toggle("hidden", full);
    };
    paintScope();
    const reason = reasonSelect(m, null, "מחלה");
    const note = h("input", { type: "text", placeholder: "לא חובה" });
    const saveBtn = h("button.btn.primary", { on: { click: async () => {
      if (!teacher.value) { toast("בחר מורה", true); return; }
      if (toV < fromV) { toast("\"עד תאריך\" מוקדם מ\"מתאריך\"", true); return; }
      const body = {
        teacherId: teacher.value, from: fromV, to: toV,
        fromHour: full ? 1 : +fh.value, toHour: full ? 10 : +th.value,
        reasonId: reason.value, note: note.value, approve: false,
      };
      saveBtn.disabled = true; saveBtn.textContent = "שומר…";
      try {
        const res = await api("/api/absences", { method: "POST", body });
        toast(res.saved.length ? "✓ ההיעדרות נשמרה" : "נשלח לשוטף, כדאי לבדוק שם", !res.saved.length);
        closeSheet(); absGo("day", body.from);
        if (res.saved.length) openSubs(res.saved[0], body.from);
      } catch (err) { toast(err.message, true); saveBtn.disabled = false; saveBtn.textContent = "שמירה"; }
    } } }, "שמירה");
    openSheet("היעדרות חדשה", "תישמר בשוטף", h("div", null,
      h("div.field", null, h("label", null, "מורה"), teacher),
      h("div.row2", null, h("div.field", null, h("div.label", null, "מתאריך"), from), h("div.field", null, h("div.label", null, "עד תאריך"), to)),
      h("div.field", null, h("div.label", null, "היקף"), scope),
      hoursRow,
      h("div.field", null, h("label", null, "סיבה"), reason),
      h("div.field", null, h("label", null, "הערה"), note)),
      [h("div.grow"), saveBtn]);
  }

  async function openEdit(a, date = state.absDate) {
    openSheet(`עריכה · ${a.teacher}`, `${dayName(date)} ${dm(date)}`, loading());
    let full, m;
    try { [full, m] = await Promise.all([api(`/api/absences/${a.id}?date=${date}`), meta()]); }
    catch (err) { openSheet("עריכה", "", h("div.empty-state", null, err.message)); return; }
    if (full.multiDay) {
      openSheet(`עריכה · ${a.teacher}`, "היעדרות של כמה ימים", h("p", null,
        "היעדרות של כמה ימים אפשר רק למחוק כאן. לשינוי שעות או תאריכים, ערוך בשוטף עצמו."),
        [h("div.grow"), h("button.btn.danger.solid", { on: { click: () => removeAbsence(a, date) } }, "מחיקה")]);
      return;
    }
    const fh = hourSelect(full.fromHour), th = hourSelect(full.toHour);
    const reason = reasonSelect(m, full.reasonID);
    const note = h("input", { type: "text", value: full.note || "" });
    const saveBtn = h("button.btn.primary", { on: { click: async () => {
      const body = { fromHour: +fh.value, toHour: +th.value, reasonID: +reason.value, note: note.value };
      if (body.fromHour > body.toHour) { toast("\"משעה\" גדולה מ\"עד שעה\"", true); return; }
      saveBtn.disabled = true;
      try { await api(`/api/absences/${a.id}?date=${date}`, { method: "POST", body }); toast("✓ עודכן"); closeSheet(); loadAbsences(); }
      catch (err) { toast(err.message, true); saveBtn.disabled = false; }
    } } }, "שמירה");
    openSheet(`עריכה · ${a.teacher}`, `${dayName(date)} ${dm(date)}`, h("div", null,
      h("div.row2", null, h("div.field", null, h("label", null, "משעה"), fh), h("div.field", null, h("label", null, "עד שעה"), th)),
      h("div.field", null, h("label", null, "סיבה"), reason),
      h("div.field", null, h("label", null, "הערה"), note)),
      [h("div.grow"), h("button.btn.danger", { on: { click: () => removeAbsence(a, date) } }, "מחיקה"), saveBtn]);
  }

  function removeAbsence(a, date = state.absDate) {
    const never = h("input", { type: "checkbox", id: "absNever" });
    const go = h("button.btn.danger.solid", null, "מחיקה");
    go.addEventListener("click", async () => {
      go.disabled = true; go.textContent = "מוחק…";
      try {
        const res = await api(`/api/absences/${a.id}?date=${date}`, { method: "DELETE" });
        if (!res.gone) { toast("נשלחה מחיקה, אבל היא עדיין מופיעה. כדאי לבדוק בשוטף", true); }
        else if (never.checked) {
          try { await api("/api/reports/hide", { method: "POST", body: { absenceId: a.id } }); toast("✓ ההיעדרות נמחקה, וגם הוסרה מהדף של המורה"); }
          catch (err) { toast("ההיעדרות נמחקה, אבל ההסרה מהדף של המורה נכשלה: " + err.message, true); }
        } else { toast("✓ ההיעדרות נמחקה"); }
        closeSheet(); loadAbsences();
      } catch (err) { toast(err.message, true); go.disabled = false; go.textContent = "מחיקה"; }
    });
    openSheet(`מחיקת ההיעדרות של ${a.teacher}`, `${hoursLabel(a)} · ${a.reason || ""}`,
      h("div", null,
        h("p", null, "בשוטף המחיקה חלה על כל התאריכים של ההיעדרות, ושיבוצי המחליפים שלה יימחקו."),
        h("label.check.never-check", { for: "absNever" }, never,
          h("span", null, h("b", null, "ההיעדרות לא התקיימה בכלל"),
            h("div.muted", null, "להסיר אותה גם מהדף של המורה. בלי הסימון, המורה יראה אותה כ\"בוטלה\"")))),
      [h("div.grow"), h("button.btn", { on: { click: closeSheet } }, "ביטול"), go]);
  }

  /** Teacher-page reports that were canceled or deleted: remove them from the teacher's page. */
  async function openCanceled() {
    const title = "דיווחים שבוטלו", sub = "מה שהמורים רואים בדף שלהם כ\"בוטל\"";
    openSheet(title, sub, loading("קורא מהגיליון…"));
    let reports;
    try { ({ reports } = await api("/api/reports/canceled")); }
    catch (err) { openSheet(title, sub, h("div.empty-state", null, err.message)); return; }
    if (!reports.length) { openSheet(title, sub, h("div.empty-state", null, "אין דיווחים שבוטלו")); return; }
    const range = r => r.to && r.to !== r.from ? `${dm(r.from)}–${dm(r.to)}` : `${dayName(r.from)} ${dm(r.from)}`;
    const list = h("div.cards.canceled-list", null, reports.sort((x, y) => (y.from > x.from ? 1 : -1)).map(r => {
      const btn = h("button.btn.small.danger", null, "הסרה מהדף");
      const card = h("div.card", null,
        h("h3", null, r.teacher),
        h("div.meta", null, h("span", null, range(r)), h("span", null, hoursLabel(r)), h("span", null, r.reason || ""),
          h("span.badge", null, r.status)),
        h("div.actions", null, btn));
      btn.addEventListener("click", async () => {
        if (!confirm(`להסיר מהדף של ${r.teacher} את הדיווח מ-${range(r)}?\nהמורה לא יראה אותו יותר, גם לא כמבוטל.`)) return;
        btn.disabled = true;
        try { await api("/api/reports/hide", { method: "POST", body: { row: r.row } }); card.remove(); toast("✓ הוסר מהדף של המורה"); }
        catch (err) { toast(err.message, true); btn.disabled = false; }
      });
      return card;
    }));
    openSheet(title, sub, h("div", null, h("p.muted", null, "הסרה מתאימה להיעדרות שלא התקיימה בכלל, למשל דיווח ניסיון. היא לא משנה כלום בשוטף."), list));
  }

  // ── substitutes ─────────────────────────────────────────────────────
  const TAG = { "פנוי": "free", "פרטני": "private", "שהייה": "stay", "תפוס": "busy", "משובץ": "sub", "נעדר": "absent" };
  const shortLesson = l => (l || "").split(",").slice(1).map(x => x.trim()).filter(Boolean).join(" · ") || l || "";

  /** Only the hours still without a substitute. A teacher click assigns at
      once; the hour leaves the list; when none are left the panel closes. */
  let subsPending = 0;       // assignments sent in the background and not answered yet
  async function openSubs(a, date = state.absDate) {
    const title = `שיבוץ מחליפים · ${a.teacher}`, sub = `${dayName(date)} ${dm(date)}`;
    openSheet(title, sub, loading("בודק שיעורים ומורים…"));
    let hours;
    try { ({ hours } = await api(`/api/absences/${a.id}/hours?date=${date}`)); }
    catch (err) { openSheet(title, sub, h("div.empty-state", null, err.message)); return; }
    if (!hours.length) { openSheet(title, sub, h("div.empty-state", null, "אין למורה שיעורים עם כיתה בשעות האלה")); return; }
    const open = hours.filter(x => !x.substitute);
    if (!open.length) {
      openSheet(title, sub, h("div.empty-state", null, "✓ כל השעות כבר שובצו"),
        [h("div.grow"), h("button.btn", { on: { click: () => openSummary(a, date) } }, "סיכום שיבוצים")]);
      return;
    }
    const wrap = h("div");
    const counter = h("div.grow");
    const paintCounter = () => { counter.textContent = `נשארו ${wrap.children.length} שעות לשיבוץ`; };
    for (const hr of open) {
      let filter = "all";
      const listEl = h("div.t-list");
      const filt = h("div.t-filter");
      const block = h("div.hour-block");
      const paint = () => {
        filt.replaceChildren(
          h("button.chip", { class: filter === "all" ? "on" : "", on: { click: () => { filter = "all"; paint(); } } }, "כל המורים"),
          h("button.chip", { class: filter === "free" ? "on" : "", on: { click: () => { filter = "free"; paint(); } } }, "פנויים, פרטני ושהייה"));
        const ts = hr.teachers.filter(t => filter === "all" || ["פנוי", "פרטני", "שהייה"].includes(t.tag));
        listEl.replaceChildren(...ts.map(t => h("div.t-row", null, h("button.t-btn", {
          disabled: t.tag === "נעדר",
          on: { click: e => doAssign(a, date, hr, t, block, e.currentTarget, done) },
        }, h("span", null, t.name), h("span.tag", { class: TAG[t.tag] || "" }, t.tag)),
          !window.ContactUI ? null : (t.tag === "נעדר" ? null : ContactUI.button("before", t.name, () => ({ date, hours: [hr.hour], cls: ContactUI.cls(hr.lesson), absent: a.teacher }), m => toast(m, true))) || ContactUI.spacer())));
      };
      paint();
      block.append(
        h("div.hour-head", null, h("b", null, `שעה ${hr.hour}`), h("span.grow", null, shortLesson(hr.lesson)),
          h("span.badge.warn", null, "ללא מחליף")),
        filt, listEl);
      wrap.append(block);
    }
    function done() {
      paintCounter();
      if (!wrap.children.length && !subsPending) { toast("✓ כל השעות שובצו"); closeSheet(); loadAbsences(); }
    }
    openSheet(title, sub, wrap,
      [counter, h("button.btn", { on: { click: () => openSummary(a, date) } }, "סיכום שיבוצים")]);
    paintCounter();
  }

  /** The click sends the wish in the background and the screen moves on at once: the hour leaves the list
      and the next one can be assigned. If שוטף does not take it, the hour comes back with the reason.
      `again`: call done() once more when the answer arrives (the list case; the summary reloads itself). */
  function doAssign(a, date, hr, t, block, btn, done, again = true) {
    const parent = block.parentNode, next = block.nextSibling;
    const warn = t.tag === "פנוי" ? "" : ` (שים לב: ${t.tag === "תפוס" ? "תפוס" : t.tag === "משובץ" ? "כבר היה משובץ" : "ב" + t.tag} בשעה הזאת)`;
    const back = reason => {
      toast(`שעה ${hr.hour} של ${a.teacher} לא שובצה: ${reason}`, true);
      if (parent && parent.isConnected) parent.insertBefore(block, next && next.parentNode === parent ? next : null);
      done();
    };
    block.remove(); subsPending++; done();
    toast(`⏳ משבץ את ${t.name} לשעה ${hr.hour}…`);
    api(`/api/absences/${a.id}/assign?date=${date}`, { method: "POST", body: { hour: hr.hour, teacherId: t.id } }).then(res => {
      subsPending--;
      if (!res.ok) return back("נשלח לשוטף, אבל השיבוץ לא מופיע. כדאי לבדוק בטיפולים");
      toast(`✓ ${res.teacher} שובץ לשעה ${hr.hour}${warn}`, !!warn);
      if (again) done();
    }).catch(err => { subsPending--; back(err.message); });
  }

  /** One hour: choose a (different) substitute. Replaces the current one. */
  function openReplace(a, date, hr) {
    const title = `שעה ${hr.hour} · ${shortLesson(hr.lesson)}`;
    const sub = hr.substitute ? `במקום ${hr.substitute} · ${a.teacher} נעדר` : `${a.teacher} נעדר`;
    let filter = "all";
    const listEl = h("div.t-list"), filt = h("div.t-filter"), block = h("div.hour-block");
    const others = hr.teachers.filter(t => t.name !== hr.substitute);
    const paint = () => {
      filt.replaceChildren(
        h("button.chip", { class: filter === "all" ? "on" : "", on: { click: () => { filter = "all"; paint(); } } }, "כל המורים"),
        h("button.chip", { class: filter === "free" ? "on" : "", on: { click: () => { filter = "free"; paint(); } } }, "פנויים, פרטני ושהייה"));
      const ts = others.filter(t => filter === "all" || ["פנוי", "פרטני", "שהייה"].includes(t.tag));
      listEl.replaceChildren(...ts.map(t => h("div.t-row", null, h("button.t-btn", {
        disabled: t.tag === "נעדר",
        on: { click: e => doAssign(a, date, hr, t, block, e.currentTarget, () => { openSummary(a, date); loadAbsences(); }, false) },
      }, h("span", null, t.name), h("span.tag", { class: TAG[t.tag] || "" }, t.tag)),
        !window.ContactUI ? null : (t.tag === "נעדר" ? null : ContactUI.button("before", t.name, () => ({ date, hours: [hr.hour], cls: ContactUI.cls(hr.lesson), absent: a.teacher }), m => toast(m, true))) || ContactUI.spacer())));
    };
    paint();
    block.append(filt, listEl);
    openSheet(title, sub, block, [h("div.grow"), h("button.btn", { on: { click: () => openSummary(a, date) } }, "חזרה לסיכום")]);
  }

  /** Remove the substitute of one hour (it goes back to "not assigned"). Sent in the background:
      the row shows "מבטל…" and the summary reloads when שוטף has answered. */
  function removeSub(a, date, hr, el) {
    if (!confirm(`לבטל את השיבוץ של ${hr.substitute} בשעה ${hr.hour}?\nהשעה תחזור להיות לא משובצת בשוטף.`)) return;
    const row = el && el.closest("tr");
    if (row) {
      row.querySelectorAll("button").forEach(b => { b.disabled = true; });
      const cell = row.children[2]; if (cell) cell.textContent = "⏳ מבטל…";
    }
    api(`/api/absences/${a.id}/assign?date=${date}&hour=${hr.hour}`, { method: "DELETE" }).then(res => {
      if (!res.ok) toast("נשלח לשוטף, אבל השיבוץ עדיין מופיע. כדאי לבדוק בטיפולים", true);
      else toast(`✓ השיבוץ של ${res.teacher || hr.substitute} בשעה ${hr.hour} בוטל`);
    }).catch(err => toast(`השיבוץ בשעה ${hr.hour} של ${a.teacher} לא בוטל: ${err.message}`, true))
      .finally(() => { if (row && row.isConnected) openSummary(a, date); loadAbsences(); });
  }

  /** Everything assigned for this absence on this day, and what is missing. */
  async function openSummary(a, date = state.absDate) {
    const title = `סיכום שיבוצים · ${a.teacher}`, sub = `${dayName(date)} ${dm(date)} · ${hoursLabel(a)} · ${a.reason || ""}`;
    openSheet(title, sub, loading());
    let hours;
    try { ({ hours } = await api(`/api/absences/${a.id}/hours?date=${date}`)); }
    catch (err) { openSheet(title, sub, h("div.empty-state", null, err.message)); return; }
    const filled = hours.filter(x => x.substitute).length;
    const pct = hours.length ? Math.round(100 * filled / hours.length) : 100;
    const body = h("div", null,
      h("div.sum-top", null,
        h("div.sum-big", null, `${filled}/${hours.length}`),
        h("div", null, h("b", null, filled === hours.length ? "כל השעות שובצו" : `${hours.length - filled} שעות עוד לא שובצו`),
          h("div.sum-bar", null, h("span", { style: `width:${pct}%` })))),
      hours.length ? h("table.sum-table", null,
        h("thead", null, h("tr", null, h("th", null, "שעה"), h("th", null, "שיעור"), h("th", null, "ממלא מקום"), h("th", null, ""))),
        h("tbody", null, hours.map(x => h("tr", { class: x.substitute ? "" : "missing" },
          h("td", null, x.hour), h("td", null, shortLesson(x.lesson)),
          h("td", null, x.substitute ? x.substitute : h("span.tag.busy", null, "לא שובץ")),
          h("td.sum-act", null,
            x.substitute && window.ContactUI && ContactUI.channel(x.substitute) ? h("button.btn.small", { type: "button", title: "הודעת שיבוץ", "aria-label": `הודעת שיבוץ ל${x.substitute}`, on: { click: () => sendAssignedMessage(a, date, x.substitute, x.hour) } }, "✉") : null,
            h("button.btn.small", { on: { click: () => openReplace(a, date, x) } }, x.substitute ? "החלפה" : "שיבוץ"),
            x.substitute ? h("button.btn.small.danger", { on: { click: e => removeSub(a, date, x, e.currentTarget) } }, "ביטול") : null)))))
        : h("div.empty-state", null, "אין למורה שיעורים עם כיתה בשעות האלה"));
    openSheet(title, sub, body, filled < hours.length
      ? [h("div.grow"), h("button.btn.primary", { on: { click: () => openSubs(a, date) } }, "לשיבוץ השעות החסרות")] : null);
  }

  // ── one teacher (or everyone) between two dates ─────────────────────
  $("#absTools").append(h("button.btn", { id: "absSearch", on: { click: openSearch } }, icon("search"), "חיפוש ודוח"),
    h("button.btn", { id: "absCanceled", on: { click: openCanceled } }, icon("close"), "דיווחים שבוטלו"));
  async function openSearch() {
    openSheet("חיפוש היעדרויות", "מורה וטווח תאריכים", loading());
    let m;
    try { m = await meta(); } catch (err) { openSheet("חיפוש היעדרויות", "", h("div.empty-state", null, err.message)); return; }
    const now = new Date();
    const yearStart = `${now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1}-09-01`;  // school year
    let fromV = yearStart, toV = todayISO();
    const teacher = h("select", null, h("option", { value: "" }, "כל המורים"),
      m.teachers.map(t => h("option", { value: t.id, selected: t.id === state.searchTeacher }, t.name)));
    const to = datePicker({ value: toV, onPick: d => { toV = d; } });
    const from = datePicker({ value: fromV, onPick: d => { fromV = d; if (toV < d) { toV = d; to.setValue(d); } } });
    const quick = h("div.chips", null, [
      ["מתחילת השנה", () => [yearStart, todayISO()]],
      ["החודש", () => [todayISO().slice(0, 8) + "01", todayISO()]],
      ["30 הימים האחרונים", () => [addDays(todayISO(), -30), todayISO()]],
    ].map(([label, fn]) => h("button.chip", { type: "button", on: { click: () => {
      [fromV, toV] = fn(); from.setValue(fromV); to.setValue(toV); run();
    } } }, label)));
    const out = h("div.search-out");
    const q = () => `from=${fromV}&to=${toV}&teacher=${encodeURIComponent(teacher.value)}`;
    let last = null;
    async function run() {
      state.searchTeacher = teacher.value;
      out.replaceChildren(loading("קורא משוטף… טווח ארוך לוקח כמה שניות"));
      try {
        const r = last = await api(`/api/absences/range?${q()}`);
        if (!r.days.length) { out.replaceChildren(h("div.empty-state", null, "לא נמצאו היעדרויות בטווח הזה")); return; }
        const days = new Set(r.days.map(x => x.date + "|" + x.teacher)).size;
        const hours = r.days.reduce((a, x) => a + (x.dayHours || 0), 0);
        const reasons = {};
        r.days.forEach(x => { reasons[x.reason || "ללא סיבה"] = (reasons[x.reason || "ללא סיבה"] || 0) + 1; });
        const all = !teacher.value;
        out.replaceChildren(
          h("div.stat-row", null,
            h("div.stat", null, h("b", null, days), h("span", null, "ימי היעדרות")),
            h("div.stat", null, h("b", null, hours), h("span", null, "שעות")),
            h("div.stat", null, h("b", null, `${r.filled}/${r.lessons}`), h("span", null, "שיעורים שובצו"))),
          h("div.reason-row", null, Object.entries(reasons).map(([k, n]) => h("span.tag", null, `${k}: ${n}`))),
          h("table.sum-table", null,
            h("thead", null, h("tr", null, h("th", null, "תאריך"), all ? h("th", null, "מורה") : null,
              h("th", null, "סיבה"), h("th", null, "שעות"), h("th", null, "שובצו"))),
            h("tbody", null, r.days.slice().reverse().map(x => h("tr", { class: x.lessons && x.filled < x.lessons ? "missing" : "" },
              h("td", null, `${dayName(x.date)} ${dm(x.date)}`), all ? h("td", null, x.teacher) : null,
              h("td", null, x.reason || "", noteBadge(x), x.note ? h("div.muted", null, x.note) : null),
              h("td", null, x.fromHour && x.toHour ? (x.fromHour === 1 && x.toHour === 10 ? "יום מלא" : h("bdi", { dir: "ltr" }, `${x.fromHour}–${x.toHour}`)) : (x.dayHours ?? "")),
              h("td", null, x.lessons ? `${x.filled}/${x.lessons}` : "—"))))));
        dl.disabled = false;
      } catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); }
    }
    const dl = h("button.btn", { disabled: true, on: { click: async () => {
      dl.disabled = true; const t0 = dl.textContent; dl.textContent = "מכין…";
      try {
        if (tg) {
          await api(`/api/absences/range?${q()}&format=telegram`);
          toast("✓ הדוח נשלח אליך בטלגרם");
        } else {
          const res = await fetch(`/api/absences/range?${q()}&format=xlsx`, { credentials: "same-origin" });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `שגיאה (${res.status})`);
          const name = decodeURIComponent((res.headers.get("Content-Disposition") || "").split("UTF-8''")[1] || "absences.xlsx");
          const a = h("a", { href: URL.createObjectURL(await res.blob()), download: name });
          document.body.append(a); a.click(); a.remove();
          toast("✓ הקובץ ירד");
        }
      } catch (err) { toast(err.message, true); }
      dl.disabled = false; dl.textContent = t0;
    } } }, tg ? "שליחה בטלגרם" : "הורדת אקסל");
    openSheet("חיפוש היעדרויות", "מורה וטווח תאריכים", h("div", null,
      h("div.field", null, h("label", null, "מורה"), teacher),
      h("div.row2", null, h("div.field", null, h("div.label", null, "מתאריך"), from),
        h("div.field", null, h("div.label", null, "עד תאריך"), to)),
      h("div.field", null, quick),
      out),
      [dl, h("div.grow"), h("button.btn.primary", { on: { click: run } }, "חיפוש")]);
  }

  // ── monthly report ──────────────────────────────────────────────────
  $("#absTools").prepend(h("button.btn", { id: "monthReport", on: { click: openReport } }, icon("sheet"), "דוח חודשי"));
  function openReport() {
    const now = new Date();
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - i, 1));
    let pick = months[0];
    const list = h("div.month-list", null, months.map((d, i) => h("button.chip", {
      class: i === 0 ? "on" : "",
      on: { click: e => { pick = d; list.querySelectorAll(".chip").forEach(c => c.classList.remove("on")); e.currentTarget.classList.add("on"); } },
    }, `${MONTHS[d.getMonth()]} ${d.getFullYear()}`)));
    const ym = () => `${pick.getFullYear()}-${String(pick.getMonth() + 1).padStart(2, "0")}`;
    const dl = h("button.btn.primary", { on: { click: async () => {
      dl.disabled = true; dl.textContent = "מכין…";
      try {
        if (tg) {
          await api(`/api/report/send?month=${ym()}`, { method: "POST" });
          toast("✓ הדוח נשלח אליך בטלגרם"); closeSheet();
        } else {
          const headers = {};
          const res = await fetch(`/api/report?month=${ym()}`, { headers, credentials: "same-origin" });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `שגיאה (${res.status})`);
          const blob = await res.blob();
          const a = h("a", { href: URL.createObjectURL(blob), download: `שיבוצים-${MONTHS[pick.getMonth()]}-${pick.getFullYear()}.xlsx` });
          document.body.append(a); a.click(); a.remove();
          toast("✓ הקובץ ירד"); closeSheet();
        }
      } catch (err) { toast(err.message, true); }
      dl.disabled = false; dl.textContent = tg ? "שליחה בטלגרם" : "הורדת אקסל";
    } } }, tg ? "שליחה בטלגרם" : "הורדת אקסל");
    openSheet("דוח שיבוצים חודשי", "קובץ אקסל: מורה נעדר, סיבה, תאריך, שעה, שיעור, שעות, ממלא מקום", h("div", null,
      h("div.field", null, h("div.label", null, "חודש"), list),
      h("p.muted", null, "השיעורים נלקחים ממערכת השעות הנוכחית בשוטף. הדוח נשלח אליך גם בטלגרם אוטומטית בערב האחרון של כל חודש.")),
      [h("div.grow"), dl]);
  }

  // ── notices: today's yard duty, and lessons whose teacher is absent with no substitute ──
  const NT = { data: null };
  const ntStore = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const ntPaint = () => DutyUI.notices(NT.data);
  async function ntCheck() {
    try {
      const r = await api("/api/notices");
      if (r && (r.duty || r.gaps)) { NT.data = r; ntPaint(); }
    } catch (e) { /* not connected yet, or offline: the page works without it */ }
  }
  function startNotices() {
    if (window.ContactUI) ContactUI.init({ info: () => api("/api/contacts"), one: n => api(`/api/contact?name=${encodeURIComponent(n)}`) });
    ntCheck();
    setInterval(() => { if (!document.hidden) ntCheck(); }, 120000);
    document.addEventListener("visibilitychange", () => {   // opened again from the home screen: remind again
      if (document.hidden) return;
      const t = Date.now(), last = +ntStore.get("ntLast") || 0;
      if (t - last > 180000) { DutyUI.notices.resetDuty(); ntCheck(); }
      ntStore.set("ntLast", String(t));
    });
    ntStore.set("ntLast", String(Date.now()));
  }

  // ── start ───────────────────────────────────────────────────────────
  async function start() {
    loadSchoolCal();
    $("#app").classList.remove("hidden");
    pxStart();
  }
  // ── ניהולית: the live "today" board, alerts and the thresholds the principal sets himself ──
  const PX = { prefs: null, limits: null };
  const PX_FIELDS = [      // key, title, unit, what it changes
    ["teacherDays", "ימי היעדרות של מורה", "ימים ומעלה", "מורה עם מספר ימים כזה מופיע בחריגות"],
    ["classLoss", "שיעורים של כיתה בלי המורה", "שיעורים ומעלה", "כיתה עם מספר כזה מופיעה בחריגות"],
    ["uncovered", "שיעורים בלי מילוי מקום", "אחוז ומעלה", "מתוך כל השיעורים שהמורה נעדר מהם"],
    ["studentPct", "סימון תלמיד לפי אחוז", "% מהשיעורים", "אירועים שליליים מתוך שיעורי התלמיד, במסך תלמידים"],
    ["studentEvents", "סימון תלמיד לפי מספר", "אירועים ומעלה", "כשאין נתון על מספר השיעורים"],
    ["fillGood", "ירוק מ־", "%", "אחוז המילוי שממנו הצבע ירוק"],
    ["fillWarn", "כתום מ־", "%", "אחוז המילוי שממנו הצבע כתום"],
  ];
  /** The period the alerts of "היום" are checked on. Kept with the display choices (ui.d: short strings only). */
  const pxAlertSpan = d => ({ per: d["al.per"] || "month", from: d["al.from"] || null, to: d["al.to"] || null });
  async function pxPrefs() {
    if (!PX.prefs) { const r = await api("/api/prefs"); PX.prefs = r.prefs; PX.limits = r.limits; }
    return PX.prefs;
  }
  function pxTabs() {
    const bar = document.querySelector(".tab[data-view]").parentElement;
    const mk = (v, t, d) => { const b = h("button.tab", { type: "button", role: "tab", "data-view": v, on: { click: () => showView(v) } });
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg><span class="t-full">${t}</span><span class="t-short">${t}</span>`; return b; };
    bar.prepend(mk("today", "היום", '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.1 2"/>'));
    bar.append(mk("limits", "הגדרות", '<path d="M4 8h10M18 8h2M4 16h2M10 16h10"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>'));
    const limits = bar.lastElementChild;
    bar.insertBefore(mk("follow", "מעקב", '<path d="M6 21V4h11l-2 4 2 4H6"/>'), limits);
    bar.insertBefore(mk("fill", "יומנים", '<path d="M5 4h11l3 3v13H5zM8.5 13l2.5 2.5 4.5-5"/>'), limits);
    bar.insertBefore(mk("att", "נוכחות", '<circle cx="9" cy="8" r="3.4"/><path d="M3 20c.7-3.6 3-5.4 6-5.4s5.3 1.8 6 5.4M15.5 11.5l2 2 3.5-4"/>'), limits);
    bar.insertBefore(mk("taught", "שיעורים", '<path d="M4 5.5c3-1.3 5.5-.8 8 1 2.5-1.8 5-2.3 8-1V19c-3-1.3-5.5-.8-8 1-2.5-1.8-5-2.3-8-1zM12 6.5V20"/>'), limits);
    bar.insertBefore(mk("sent", "הודעות", '<path d="M4 6h16v12H4zM4 7l8 6 8-6"/>'), limits);
    const main = $("#view-dash").parentElement;
    for (const [v, t] of [["today", "היום"], ["sent", "הודעות שנשלחו"], ["fill", "מילוי יומנים"], ["att", "היעדרויות ואיחורים"], ["taught", "מה נלמד"], ["follow", "תלמידים למעקב"], ["limits", "הגדרות"]]) {
      main.append(h("section.view.hidden", { id: "view-" + v }, h("h1.week-title", null, t), h("div", { id: v + "Out" })));
    }
    exTabs();
  }
  const pxIso = d => { const z = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  function pxAlerts(D, P) {
    const out = [];
    const perT = {};
    for (const x of D.days) (perT[x.t] = perT[x.t] || new Set()).add(x.d);
    for (const [t, s] of Object.entries(perT)) if (s.size >= P.teacherDays) out.push({ lvl: 2, k: "t|" + t, n: s.size, t: `${t}: ${s.size} ימי היעדרות`, tab: "dash", f: { t } });
    const perC = {};
    for (const x of D.lessons) { const c = plainCls(objInfo({ label: x.l, group: true }).cls); if (c) perC[c] = (perC[c] || 0) + 1; }
    for (const [c, n] of Object.entries(perC)) if (n >= P.classLoss) out.push({ lvl: 1, k: "c|" + c, n, t: `כיתה ${c}: ${n} שיעורים בלי המורה`, tab: "dash", f: { c } });
    const n = D.lessons.length, un = D.lessons.filter(x => !x.f).length, pc = n ? Math.round(un / n * 100) : 0;
    if (n && pc >= P.uncovered) out.push({ lvl: 2, k: "u", n: un, t: `${pc}% מהשיעורים שנפגעו בלי ממלא מקום (${un} מתוך ${n})`, tab: "dash", go: "heat" });
    return out.sort((a, b) => b.lvl - a.lvl);
  }
  /** An alert opens the overview on its own period, filtered to what it is about. */
  function pxOpenAlert(a, from, to) {
    Object.assign(db, { range: "custom", from, to, data: null, all: false, focus: { title: a.t, f: a.f || {}, go: a.go || "" } });
    showView("dash");
  }
  async function loadToday() {
    const out = $("#todayOut");
    out.replaceChildren(loading("קורא את מצב היום…"));
    try {
      const P = await pxPrefs(), now = new Date(), t0 = pxIso(now);
      const span = pxAlertSpan(pxUi().d), [from, to] = rdRange(span);
      const [T, W] = await Promise.all([api(`/api/dashboard?from=${t0}&to=${t0}`), api(`/api/dashboard?from=${from}&to=${to}`)]);
      const people = T.days.slice().sort((a, b) => a.t.localeCompare(b.t, "he")).map(d => {
        const ls = T.lessons.filter(x => x.t === d.t).sort((a, b) => (+a.h || 0) - (+b.h || 0));
        return { t: d.t, r: d.r || "ללא סיבה", ls, un: ls.filter(x => !x.f).length };
      });
      const person = p => h("div.px-person", null, h("div.px-who", null, h("button.fw-name", { type: "button", title: "לפני שיחה עם מורה", on: { click: () => fwTeacher(p.t) } }, p.t), h("span.dchip", { style: `--c:${rColor(p.r)}` }, p.r)),
        h("div.px-hours", null, p.ls.length ? p.ls.map(x => h("span" + (x.f ? ".ok" : ".no"), null, h("b", null, `שעה ${x.h}`), h("small", null, `${plainCls(objInfo({ label: x.l, group: true }).cls) || x.l} · ${x.f ? "יש ממלא מקום" : "אין ממלא מקום"}`)))
          : h("small.muted", null, "ללא שיעורים")));
      const al = pxAlerts(W, P);
      const seen = () => (PX.prefs.seen = PX.prefs.seen || {});
      const hidden = a => seen()[a.k] >= a.n;
      let showSeen = false, shut = true;
      try { shut = localStorage.getItem("px_al_open") !== "1"; } catch (e) {}
      const mark = (a, on) => { if (on) seen()[a.k] = a.n; else delete seen()[a.k]; paintAl();
        api("/api/prefs", { method: "POST", body: { prefs: PX.prefs } }).then(r => { if (r.prefs && r.prefs.seen) PX.prefs.seen = r.prefs.seen; }).catch(e => toast(e.message, true)); };
      const spanName = span.per === "custom" ? rdSpanName(span) : RD_SPAN.find(x => x[0] === span.per)[1];
      const alBody = h("div.px-al-body"), alCount = h("small"), alToggle = h("button.btn.ghost.small.px-al-toggle", { type: "button", "aria-expanded": String(!shut) });
      const alCard = h("section.rd-card.px-al" + (shut ? ".shut" : ""), null, h("header", null, h("h3", null, "חריגות"), alCount, alToggle), alBody);
      alToggle.addEventListener("click", () => { shut = !shut; alCard.classList.toggle("shut", shut); alToggle.setAttribute("aria-expanded", String(!shut)); alToggle.textContent = shut ? "הרחבה" : "הקטנה";
        try { localStorage.setItem("px_al_open", shut ? "0" : "1"); } catch (e) {} });
      alToggle.textContent = shut ? "הרחבה" : "הקטנה";
      function paintAl() {
        const live = al.filter(a => !hidden(a)), gone = al.filter(hidden);
        alCount.textContent = `${live.length} · ${spanName}`;
        const row = (a, isHidden) => h("div.px-al-row" + (isHidden ? ".seen" : ""), null,
          h("button" + (a.lvl > 1 ? ".hi" : ""), { type: "button", on: { click: () => pxOpenAlert(a, from, to) } }, h("i"), h("span", null, a.t), h("em", null, "‹")),
          h("button.px-seen", { type: "button", "aria-label": (isHidden ? "החזרה: " : "ראיתי: ") + a.t, on: { click: () => mark(a, !isHidden) } }, isHidden ? "החזרה" : "ראיתי"));
        alBody.replaceChildren(...[
          live.length ? h("div.px-alerts", null, live.map(a => row(a, false))) : h("div.muted", null, al.length ? "אין חריגות פתוחות" : "אין חריגות לפי הספים שהוגדרו"),
          gone.length ? h("button.btn.ghost.small.px-showseen", { type: "button", on: { click: () => { showSeen = !showSeen; paintAl(); } } }, showSeen ? "הסתרת מה שנראה" : `הצגת מה שנראה (${gone.length})`) : null,
          gone.length && showSeen ? h("div.px-alerts", null, gone.map(a => row(a, true))) : null].filter(Boolean));
      }
      paintAl();
      const whoNow = rdCard("מי נעדר היום", `${people.length}`, people.length
        ? sortable("today-who", people, [["מורה", p => p.t], ["שעות", p => p.ls.length], ["בלי ממלא מקום", p => p.un]], list => h("div", null, list.map(person)), [0, 1])
        : h("div.muted", null, "אף מורה לא נעדר היום"));
      const M = fwMorning(T);
      out.replaceChildren(M.hero, whoNow, M.tools, alCard);
    } catch (err) { out.replaceChildren(h("div.empty-state", null, err.message)); }
  }
  const PX_GROUPS = [
    ["חריגות במסך ״היום״", ["teacherDays", "classLoss", "uncovered"]],
    ["תלמידים", ["studentPct", "studentEvents"]],
    ["צבעי אחוז המילוי ביומנים", ["fillGood", "fillWarn"]],
  ];
  async function loadLimits() {
    const out = $("#limitsOut");
    out.replaceChildren(loading());
    try {
      PX.prefs = null;
      const P = await pxPrefs();
      const cur = { ...P }, status = h("span.rd-saved", { role: "status" });
      let timer;
      const save = extra => { Object.assign(cur, extra || {}); status.textContent = "שומר…"; clearTimeout(timer); timer = setTimeout(async () => {
        try { const r = await api("/api/prefs", { method: "POST", body: { prefs: cur } }); PX.prefs = r.prefs; status.textContent = "נשמר ✔"; }
        catch (e) { status.textContent = e.message; } }, 500); };
      const legend = h("div.rd-scheme");
      const paintLegend = () => legend.replaceChildren(...(cur.fillGood === undefined ? [] : [["good", `ירוק: ${cur.fillGood}% ומעלה`],
        ["warn", cur.fillWarn < cur.fillGood ? `כתום: ${cur.fillWarn}% עד ${cur.fillGood - 1}%` : "כתום: לא בשימוש"], ["bad", `אדום: מתחת ל־${Math.min(cur.fillWarn, cur.fillGood)}%`]].map(([c, t]) => h("span", null, h("i." + c), t))));
      const row = k => {
        const [, title, unit, hint] = PX_FIELDS.find(f => f[0] === k), [lo, hi] = PX.limits[k];
        const set = v => { cur[k] = Math.min(hi, Math.max(lo, Math.round(v) || lo)); num.value = cur[k]; range.value = cur[k]; paintLegend(); save(); };
        const num = h("input.rd-num", { type: "number", inputmode: "numeric", min: lo, max: hi, value: cur[k], "aria-label": title, on: { change: e => set(+e.target.value) } });
        const range = h("input.rd-range", { type: "range", min: lo, max: hi, value: cur[k], "aria-label": title, on: { input: e => set(+e.target.value) } });
        const step = (d, t) => h("button.rd-step", { type: "button", "aria-label": `${t} ${title}`, on: { click: () => set(cur[k] + d) } }, d > 0 ? "+" : "−");
        return h("div.rd-set", null, h("div.rd-set-t", null, h("b", null, title), h("small", null, hint)),
          h("div.rd-set-c", null, h("div.rd-stepper", null, step(-1, "הפחתה"), num, step(1, "הוספה")), h("span.rd-unit", null, unit)), range);
      };
      const controls = pxControls(save);
      const period = h("div.rd-set.rd-set-per");
      const paintPeriod = () => {
        const d = PX.prefs.ui?.d || {}, S = pxAlertSpan(d);
        period.replaceChildren(h("div.rd-set-t", null, h("b", null, "תקופת הבדיקה"), h("small", null, "התקופה שעליה נבדקות החריגות")),
          rdPeriod(S, () => controls.setDefaults({ "al.per": S.per, "al.from": S.per === "custom" ? S.from : "", "al.to": S.per === "custom" ? S.to : "" }, paintPeriod)));
      };
      paintPeriod();
      paintLegend();
      out.replaceChildren(h("div.rd-set-top", null, h("span.muted", null, "כל שינוי נשמר מיד"), status),
        ...PX_GROUPS.map(([title, keys]) => { const have = keys.filter(k => PX.limits[k]);
          return have.length ? h("section.rd-card", null, h("header", null, h("h3", null, title)), have.includes("fillGood") ? legend : null, have.includes("teacherDays") ? period : null, have.map(row)) : null; }).filter(Boolean),
        ...controls);
    } catch (err) { console.error(err); out.replaceChildren(h("div.empty-state", null, err.message, h("small", { dir: "ltr" }, " " + String(err.stack || "").split("\n").slice(1, 3).map(x => x.trim().replace(/^at /, "").slice(0, 120)).join(" | ")))); }
  }
  // ── the three school dashboards (read-only): diary reporting, lesson events, what was taught ──
  const RD = {
    fill: { per: "month", from: null, to: null, f: {}, by: "t", q: "", sort: null },
    att: { per: "month", from: null, to: null, f: {}, by: "s", q: "", sort: null },
    taught: { per: "week", from: null, to: null, f: {}, by: "d", q: "" },
    sent: { per: "month", from: null, to: null, f: {}, by: "d", q: "" },
  };
  const RD_SHARED = { T: "", c: "", m: "" };
  const rdVal = (S, k) => (k in RD_SHARED ? RD_SHARED[k] : S.f[k]) || "";
  const rdSet = (S, k, v) => { (k in RD_SHARED ? RD_SHARED : S.f)[k] = v; };
  const rdFiltered = S => !!S.q || [...Object.values(S.f), ...Object.values(RD_SHARED)].some(Boolean);
  let rdPrinting = false;
  const rdData = {};        // key -> { at, promise }
  const RD_HOME = { fill: "#fillOut", att: "#attOut", taught: "#taughtOut", sent: "#sentOut" };
  const rdYearStart = () => { const t = new Date(); return `${t.getMonth() >= 8 ? t.getFullYear() : t.getFullYear() - 1}-09-01`; };
  function rdGet(what, from, to) {
    const k = what + from + to, hit = rdData[k];
    if (hit && Date.now() - hit.at < 240000) return hit.promise;
    const one = (a, b) => api(`/api/reports?what=${what}&from=${a}&to=${b}`);
    // "what was taught" is read day by day and answers up to 45 days at a time: a longer period is asked in pieces
    const promise = what !== "taught" ? one(from, to) : (async () => {
      let lessons = [];
      for (let a = from; a <= to; a = addDays(a, 45)) { const end = addDays(a, 44); lessons = lessons.concat((await one(a, end < to ? end : to)).lessons); }
      return { lessons };
    })();
    rdData[k] = { at: Date.now(), promise };
    promise.catch(() => delete rdData[k]);
    return promise;
  }
  function rdRange(S) {
    const t = new Date(), a = new Date(t);
    if (S.per === "custom") return S.from <= S.to ? [S.from, S.to] : [S.to, S.from];
    if (S.per === "week") a.setDate(t.getDate() - t.getDay());
    if (S.per === "month") a.setDate(t.getDate() - 29);
    if (S.per === "cal") a.setDate(1);
    if (S.per === "year") return [rdYearStart(), pxIso(t)];
    return [pxIso(a), pxIso(t)];
  }
  const rdShort = iso => { const x = hebParts(parseISO(iso)); return x ? `${x.day} ${x.month}` : dm(iso); };
  const rdLong = iso => `${dayName(iso)} · ${rdShort(iso)} · ${dm(iso)}`;
  const rdPct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const rdHe = (a, b) => String(a).localeCompare(String(b), "he", { numeric: true });
  const rdUniq = (list, k) => [...new Set(list.map(x => x[k]).filter(Boolean))].sort(rdHe);
  const rdGroup = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m]; };

  /** Period buttons, the filters, free search and the export: one bar above everything it filters. */
  function rdBar(what, periods, filters, rows, redraw, reload, exportRows) {
    const S = RD[what];
    const [a, b] = rdRange(S);
    const seg = h("div.seg-scroll", null, h("div.seg", { role: "group", "aria-label": "תקופה" }, periods.map(([k, t]) =>
      h("button" + (S.per === k ? ".on" : ""), { type: "button", "aria-pressed": String(S.per === k), on: { click: () => { if (k === "custom" && S.per !== "custom") { S.from = a; S.to = b; } S.per = k; reload(); } } }, t))));
    const dates = S.per === "custom" ? dateRange({ from: S.from, to: S.to, cls: "rd-dates", labels: ["מ־", "עד"], onApply: (x, y) => { S.from = x; S.to = y; reload(); } }) : h("span.rd-span", null, a === b ? rdLong(a) : `${rdShort(a)} – ${rdShort(b)} · ${dm(a)}–${dm(b)}`);
    const sels = filters.map(([k, title]) => {
      const opts = rdUniq(rows, k);
      const v = rdVal(S, k);
      if (v && !opts.includes(v)) opts.unshift(v);
      return h("select.smx-sel.rd-sel" + (v ? ".set" : ""), { "aria-label": title, on: { change: e => { rdSet(S, k, e.target.value); redraw(); } } },
        h("option", { value: "" }, title), opts.map(o => h("option", { value: o, selected: v === o }, o)));
    });
    const search = h("input.rd-search", { type: "search", placeholder: "חיפוש חופשי…", value: S.q, "aria-label": "חיפוש", on: { input: e => { S.q = e.target.value; redraw(true); } } });
    const clear = rdFiltered(S) ? h("button.btn.ghost.small", { type: "button", on: { click: () => { S.f = {}; Object.keys(RD_SHARED).forEach(k => { RD_SHARED[k] = ""; }); S.q = ""; redraw(); } } }, "ניקוי סינון") : null;
    const exp = h("button.btn.ghost.small.rd-exp", { type: "button", on: { click: () => rdExport(what, exportRows()) } }, "ייצוא לאקסל");
    const print = h("button.btn.ghost.small", { type: "button", on: { click: () => rdPrint(redraw) } }, "הדפסה / PDF");
    const prev = rdPrev(S);
    const stamp = h("p.rd-stamp", null, [`${a === b ? rdLong(a) : `${rdShort(a)} – ${rdShort(b)} (${dm(a)}–${dm(b)})`}`,
      ...filters.map(([k, t]) => rdVal(S, k) && rdVal(S, k)), S.q && `חיפוש: ${S.q}`].filter(Boolean).join(" · "));
    return h("div.rd-bar", null, h("div.rd-line", null, seg, dates), h("div.rd-line", null, sels, search, clear, exp, print), stamp,
      prev ? h("span.rd-span", null, `השוואה לתקופה הקודמת: ${prev[0] === prev[1] ? rdLong(prev[0]) : `${rdShort(prev[0])} – ${rdShort(prev[1])} (${dm(prev[0])}–${dm(prev[1])})`}`) : null);
  }
  /** The period right before this one, of the same length. None for "since the beginning of the year". */
  function rdPrev(S) {
    if (S === RD.sent || S.per === "year" || !uiOn("compare")) return null;
    const [a, b] = rdRange(S), back = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() - n); return pxIso(d); };
    const len = Math.round((parseISO(b) - parseISO(a)) / 864e5) + 1;
    const n = S.per === "week" ? 7 : S.per === "today" ? (parseISO(a).getDay() === 0 ? 2 : 1) : len;
    return back(b, n) < rdYearStart() ? null : [back(a, n), back(b, n)];
  }
  function rdPrint(redraw) {
    rdPrinting = true; redraw();
    document.querySelectorAll(".view:not(.hidden) details").forEach(d => { d.open = true; d.dispatchEvent(new Event("toggle")); });
    const done = () => { window.removeEventListener("afterprint", done); rdPrinting = false; redraw(); };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 150);
  }
  const rdMatch = (S, x) => [...Object.entries(S.f), ...Object.entries(RD_SHARED)].every(([k, v]) => !v || String(x[k]) === v)
    && (!S.q.trim() || S.q.trim().split(/\s+/).every(w => Object.values(x).some(v => String(v).includes(w))));
  const rdWas = (prev, value) => prev ? `בתקופה הקודמת: ${value}` : null;
  function rdExport(name, rows) {
    if (!rows.length) return toast("אין נתונים לייצוא");
    const cell = v => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const csv = "﻿" + [Object.keys(rows[0]), ...rows.map(r => Object.values(r))].map(r => r.map(cell).join(",")).join("\r\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), download: `${{ fill: "מילוי-יומנים", att: "אירועי-שיעור", taught: "מה-נלמד", sent: "הודעות-שנשלחו" }[name]}.csv` });
    document.body.append(a); a.click(); a.remove();
  }

  // ── pieces ──
  const rdKpi = (value, title, sub, tone) => h("div.rd-kpi" + (tone ? "." + tone : ""), null, h("span", null, title), h("b", null, value), sub ? h("small", null, sub) : null);
  const rdNav = (card, t) => { card.dataset.nav = t; return card; };
  const rdCard = (title, note, ...kids) => h("section.rd-card", null, h("header", null, h("h3", null, title), note ? (note instanceof Node ? note : h("small", null, note)) : null), ...kids);
  const rdTone = p => p >= (PX.prefs?.fillGood ?? 90) ? "good" : p >= (PX.prefs?.fillWarn ?? 70) ? "warn" : "bad";
  const rdChips = (items, cur, pick) => h("div.seg", { role: "group" }, items.map(([k, t]) => h("button" + (cur === k ? ".on" : ""), { type: "button", "aria-pressed": String(cur === k), on: { click: () => pick(k) } }, t)));
  /** Columns over time. series: [{name, cls}], points: [{label, tip, values: []}]. */
  function rdColumns(series, points, { max, unit = "" } = {}) {
    if (!points.length) return h("div.muted", null, "אין נתונים בתקופה הזו");
    const top = max || Math.max(1, ...points.map(p => p.values.reduce((s, v) => s + v, 0)));
    const every = Math.ceil(points.length / 8);
    const tip = h("div.rd-tip", { role: "status" }, "נוגעים בעמודה כדי לראות את המספרים");
    return h("div", null,
      series.length > 1 ? h("div.rd-legend", null, series.map(s => h("span", null, h("i." + s.cls), s.name))) : null,
      h("div.rd-cols", null, points.map((p, i) => {
        const show = () => { tip.textContent = p.tip; };
        return h("button.rd-col", { type: "button", title: p.tip, "aria-label": p.tip, on: { mouseenter: show, focus: show, click: show } },
          h("span.rd-stack", null, p.values.map((v, j) => v ? h("i." + series[j].cls, { style: `height:${v / top * 100}%` }) : null)),
          h("small", null, i % every === 0 ? p.label : ""));
      })),
      h("div.rd-scale", null, `הגובה המרבי: ${top}${unit}`), tip);
  }
  function rdBars(items, { onPick, cur, max, id, name = "שם", num = "מספר", start = null, keys } = {}) {     // [{label, value, text}]
    if (!items.length) return h("div.muted", null, "אין נתונים");
    const top = max || Math.max(1, ...items.map(x => x.value));
    const draw = list => h("div.rd-bars", null, list.map(x => h("button.rd-bar-row" + (cur === x.label ? ".on" : ""), { type: "button", on: { click: () => onPick && onPick(cur === x.label ? "" : x.label) } },
      h("span.rd-l", { title: x.label }, x.label), h("span.rd-track", null, h("i" + (x.tone ? "." + x.tone : ""), { style: `width:${x.value / top * 100}%` })), h("span.rd-v", null, x.text ?? x.value))));
    return id ? sortable(id, items, keys || [[name, x => x.label], [num, x => x.value]], draw, start) : draw(items);
  }
  /** A sortable table. cols: [{t, get(row), show?(row), num}] ; a click on a row opens detail(row). */
  function rdTable(S, cols, rows, detail, redraw, onRow) {
    if (!rows.length) return h("div.muted", null, "אין שורות שמתאימות לסינון");
    const sort = S.sort && S.sort.i < cols.length ? S.sort : null;
    if (sort) { const g = cols[sort.i].get; rows = rows.slice().sort((a, b) => (cols[sort.i].num ? g(a) - g(b) : rdHe(g(a), g(b))) * sort.dir); }
    const body = h("tbody");
    let shown = 0;
    const more = h("button.btn.ghost.small", { type: "button", on: { click: () => add(100) } }, "הצגת עוד");
    const add = n => {
      for (const r of rows.slice(shown, shown + n)) {
        let open = null;
        const toggle = () => { if (onRow) return onRow(r); if (open) { open.remove(); open = null; } else { open = h("tr.rd-detail", null, h("td", { colspan: cols.length }, detail(r))); tr.after(open); } tr.classList.toggle("open", !!open); };
        const tr = h("tr", { tabindex: "0", "aria-expanded": "false", on: { click: toggle, keydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } } },
          cols.map(c => h("td" + (c.num ? ".num" : ""), null, c.show ? c.show(r) : String(c.get(r)))));
        body.append(tr);
      }
      shown += n; more.classList.toggle("hidden", shown >= rows.length);
    };
    add(rdPrinting ? rows.length : 50);
    return h("div", null, h("div.rd-scroll", null, h("table.rd-table", null, h("thead", null, h("tr", null, cols.map((c, i) => h("th" + (c.num ? ".num" : ""), { "aria-sort": sort && sort.i === i ? (sort.dir > 0 ? "ascending" : "descending") : null },
      h("button", { type: "button", on: { click: () => { S.sort = { i, dir: sort && sort.i === i ? -sort.dir : c.num ? -1 : 1 }; redraw(); } } }, c.t, sort && sort.i === i ? (sort.dir > 0 ? " ▲" : " ▼") : " ↕"))))), body)), more);
  }
  const rdList = lines => h("div.rd-list", null, lines.map(l => h("div", null, l)));

  /** The frame of a dashboard: read the data, then every filter change redraws from memory. */
  function rdScreen(what, text, load, draw) {
    const box = $(RD_HOME[what]);
    const reload = () => rdScreen(what, text, load, draw);
    const mine = (RD[what].seq = (RD[what].seq || 0) + 1);
    box.replaceChildren(loading(text));
    load(rdRange(RD[what])).then(D => {
      if (mine !== RD[what].seq) return;
      const redraw = typing => {
        const had = typing && document.activeElement?.classList.contains("rd-search") && document.activeElement, pos = had && had.selectionStart;
        box.replaceChildren(...draw(D, redraw, reload).filter(Boolean));
        if (had) { const el = box.querySelector(".rd-search"); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* search inputs */ } } }
      };
      redraw();
    }).catch(err => {
      if (mine !== RD[what].seq) return;
      box.replaceChildren(h("div.empty-state", null, err.message, h("div", null, h("button.btn", { type: "button", on: { click: reload } }, "ניסיון נוסף"))));
    });
  }
  const RD_SPAN = [["week", "השבוע"], ["cal", "החודש"], ["month", "30 יום"], ["year", "מתחילת השנה"], ["custom", "תאריכים"]];
  const RD_PERIODS = [["today", "היום"], ...RD_SPAN];
  const rdSpanName = S => { const [a, b] = rdRange(S); return `${rdShort(a)} – ${rdShort(b)} · ${dm(a)}–${dm(b)}`; };
  /** The period choice of a card or a screen that has no filter bar. S = { per, from, to }. */
  function rdPeriod(S, changed) {
    const pick = k => { if (k === "custom") [S.from, S.to] = rdRange(S); S.per = k; changed(); };
    return h("div.rd-line.rd-period", null, h("div.seg-scroll", null, rdChips(RD_SPAN, S.per, pick)),
      S.per === "custom" ? dateRange({ from: S.from, to: S.to, cls: "rd-dates", labels: ["מ־", "עד"], onApply: (x, y) => { S.from = x; S.to = y; changed(); } }) : h("span.rd-span", null, rdSpanName(S)));
  }

  // ── reminders: one teacher or many, from a template the manager can edit and keep ──
  const RM_BUILTIN = [
    { id: "b1", name: "תזכורת רגילה", subject: "תזכורת: דוחות שיעור שלא מולאו", text: "שלום {שם},\n\nאלה דוחות השיעור שעדיין לא מולאו:\n{רשימה}\n\nתודה" },
    { id: "b2", name: "תזכורת שנייה", subject: "תזכורת שנייה: דוחות שיעור שלא מולאו", text: "שלום {שם},\n\nזו תזכורת נוספת. דוחות השיעור הבאים עדיין לא מולאו:\n{רשימה}\n\nאודה להשלמתם בהקדם." },
    { id: "b3", name: "בקשה לשיחה", subject: "בקשה לשיחה בנושא דוחות שיעור", text: "שלום {שם},\n\nאשמח לשוחח איתך בנוגע לדוחות שיעור שלא מולאו:\n{רשימה}\n\nנא ליצור איתי קשר." },
  ];
  const rmLines = missing => missing.slice().sort((x, y) => x.d.localeCompare(y.d) || x.h - y.h).map(x => `• ${rdLong(x.d)} · שעה ${x.h} · ${[x.c, x.m].filter(Boolean).join(" · ")}`).join("\n");
  const rmFill = (text, teacher, missing) => text.split("{שם}").join(teacher).split("{רשימה}").join(rmLines(missing));
  const rmDays = iso => Math.round((new Date(pxIso(new Date())) - parseISO(iso)) / 864e5);
  /** teacher -> the last reminder that really went out (lines from before the fix hold no text and did not). */
  const rmLast = M => { const m = {}; for (const x of (M && M.sent) || []) if (x.text && x.status !== "unclear" && (!m[x.t] || (x.d + (x.at || "")) >= (m[x.t].d + (m[x.t].at || "")))) m[x.t] = x; return m; };
  const rmSeen = x => x ? `תזכורת אחרונה: ${rdShort(x.d)} · ${dm(x.d)}` : "";
  /** Who is addressed: [{ teacher, missing }]. One entry = the old single reminder; several = everyone who is missing a report. */
  function rmDialog(targets) {
    const many = targets.length > 1;
    let sign = ""; try { sign = (localStorage.getItem("px_sign") || "").replace(/טסטר/g, "ניר צוקרמן, מנהל"); } catch (e) { /* private mode */ }
    let M = FW.mine || { sent: [], templates: [] };
    const last = rmLast(M);
    const recent = t => last[t.teacher] && rmDays(last[t.teacher].d) <= 7;
    const chosen = new Set(targets.filter(t => !recent(t)).map(t => t.teacher));
    if (!many) chosen.add(targets[0].teacher);
    const tpls = () => [...RM_BUILTIN, ...(M.templates || [])];
    const subject = h("input", { type: "text", maxlength: 120 });
    const text = h("textarea", { rows: many ? 8 : 10 });
    const signature = h("textarea", { rows: 3 }); signature.value = sign || "בברכה,\nניר צוקרמן, מנהל";
    const pickTpl = h("select.smx-sel", { "aria-label": "תבנית", on: { change: () => useTpl() } });
    let tplId = "b1";
    const paintTpl = () => { pickTpl.replaceChildren(...tpls().map(t => h("option", { value: t.id, selected: t.id === tplId }, t.name))); };
    const useTpl = () => {
      tplId = pickTpl.value; const t = tpls().find(x => x.id === tplId) || RM_BUILTIN[0];
      subject.value = t.subject; text.value = many ? t.text : rmFill(t.text, targets[0].teacher, targets[0].missing);
      del.classList.toggle("hidden", !(M.templates || []).some(x => x.id === tplId));
    };
    const del = h("button.btn.ghost.small.hidden", { type: "button", on: { click: () => pxConfirm("למחוק את התבנית?", async () => {
      try { M = await fwSet({ act: "tplDel", id: tplId }); tplId = "b1"; paintTpl(); useTpl(); toast("✓ התבנית נמחקה"); } catch (e) { toast(e.message, true); } }, "מחיקה") } }, "מחיקת תבנית");
    const tplName = h("input", { type: "text", maxlength: 40, placeholder: "שם התבנית" });
    const saveRow = h("div.rm-tplsave.hidden", null, tplName, h("button.btn.small", { type: "button", on: { click: async () => {
      let body = text.value;       // a message written for one teacher is kept as a template again
      if (!many) { body = body.split(targets[0].teacher).join("{שם}"); const l = rmLines(targets[0].missing); if (l) body = body.split(l).join("{רשימה}"); }
      try { M = await fwSet({ act: "tplSave", name: tplName.value, subject: subject.value, text: body }); tplId = M.templates[M.templates.length - 1].id; paintTpl(); useTpl(); saveRow.classList.add("hidden"); toast("✓ התבנית נשמרה"); } catch (e) { toast(e.message, true); } } } }, "שמירה"));
    let busy = false, closed = false;
    const veil = h("div.smx-veil", { role: "dialog", "aria-modal": "true", "aria-label": many ? "תזכורות למורים" : "תזכורת למורה" });
    const close = () => { closed = true; document.removeEventListener("keydown", onKey); veil.remove(); };
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    const status = new Map();
    const list = h("div.rm-people");
    const send = h("button.btn", { type: "button" });
    const paintPeople = () => {
      list.replaceChildren(...targets.map(t => {
        const st = status.get(t.teacher), when = last[t.teacher];
        const box = h("input", { type: "checkbox", checked: chosen.has(t.teacher), disabled: !many || !!st, "aria-label": t.teacher, on: { change: e => { e.target.checked ? chosen.add(t.teacher) : chosen.delete(t.teacher); paintPeople(); } } });
        return h("label.rm-person" + (recent(t) ? ".warn" : ""), null, many ? box : null, h("b", null, t.teacher), h("small", null, `${t.missing.length} דוחות`),
          st ? h("span." + (st.ok ? "ok" : "bad"), null, st.ok ? "✓ נשלחה" : st.msg) : when ? h("small.rm-seen", null, (recent(t) ? "⚠ " : "") + rmSeen(when)) : null);
      }));
      send.textContent = many ? `שליחה ל־${chosen.size} מורים` : "שליחה"; send.disabled = !chosen.size;
    };
    busy = false;
    const go = async () => {
      if (!subject.value.trim() || !text.value.trim()) return toast("צריך למלא נושא ותוכן", true);
      busy = true; send.disabled = true;
      try { localStorage.setItem("px_sign", signature.value); } catch (e) { /* private mode */ }
      const todo = targets.filter(x => chosen.has(x.teacher)), subj = subject.value.trim(), tail = signature.value.trim();
      const draft = text.value;
      const chipText = h("span");
      const chip = h("div.rm-chip", { role: "status", "aria-live": "polite" }, h("i.rm-spin"), chipText);
      document.body.append(chip);
      shut.textContent = "סגירה · השליחה ממשיכה ברקע";
      let okN = 0, n = 0;
      for (const t of todo) {
        n++;
        const line = `שולח ${n} מתוך ${todo.length}…`; chipText.textContent = `${line} ${t.teacher}`; send.replaceChildren(h("i.rm-spin"), line);
        try {
          const body = many ? rmFill(draft, t.teacher, t.missing) : draft;
          await api("/api/remind", { method: "POST", body: { teacher: t.teacher, subject: subj, text: `${body.trim()}\n\n${tail}` } });
          status.set(t.teacher, { ok: true }); okN++;
        } catch (err) { status.set(t.teacher, { ok: false, msg: err.message }); }
        if (!closed) paintPeople();
      }
      busy = false; chip.remove(); FW.mine = null; fwMine().catch(() => {});
      toast(okN === todo.length ? (todo.length === 1 ? "✓ התזכורת נשלחה" : `✓ נשלחו ${okN} הודעות`) : `נשלחו ${okN} מתוך ${todo.length}. ${todo.length === 1 ? [...status.values()][0].msg : "הסיבה מופיעה ליד כל מורה"}`, okN !== todo.length);
      if (closed) return;
      if (!many && okN) close(); else { send.replaceChildren("הסתיים"); send.disabled = true; shut.textContent = "סגירה"; }
    };
    send.addEventListener("click", () => {
      if (!many) return go();
      pxConfirm(`לשלוח ${chosen.size} הודעות, כל אחת למורה אחר?`, go, "שליחה");
    });
    const shut = h("button.btn.ghost", { type: "button", on: { click: close } }, "ביטול");
    const field = (label, el) => h("label.rm-field", null, h("span", null, label), el);
    paintTpl(); useTpl(); paintPeople();
    veil.append(h("div.smx-box.rm-box", null,
      h("div.smx-top", null, h("div", null, h("h2", null, many ? "תזכורת לכל מי שחסרים לו דוחות" : "תזכורת למורה"), h("p", null, many ? `${targets.length} מורים · במייל · בשם ״מנהל״` : `אל: ${targets[0].teacher} · במייל · בשם ״מנהל״`))),
      h("div.rm-body", null, h("div.rm-tpl", null, h("span", null, "תבנית"), pickTpl, del, h("button.btn.ghost.small", { type: "button", on: { click: () => saveRow.classList.toggle("hidden") } }, "שמירה כתבנית")), saveRow,
        many ? h("p.muted", null, "המורים שקיבלו תזכורת בשבוע האחרון לא מסומנים. {שם} ו־{רשימה} יוחלפו בנתוני כל מורה.") : null,
        list, field("נושא", subject), field("תוכן", text), field("חתימה", signature)),
      h("div.rm-foot", null, send, shut)));
    document.body.append(veil);
    fwMine().then(m => { if (!busy && !closed) { M = m; paintTpl(); useTpl(); } }).catch(() => {});
  }
  const rdRemind = (teacher, missing) => rmDialog([{ teacher, missing }]);

  // ── diary reporting ──
  function loadFill() {
    const load = ([a, b]) => { const p = rdPrev(RD.fill);
      return Promise.all([rdGet("fill", a, b), p ? rdGet("fill", p[0], p[1]).catch(() => null) : null, pxPrefs().catch(() => null), fwMine().catch(() => null)])
        .then(([D, P, , M]) => ({ last: rmLast(M),  lessons: D.lessons.map(x => ({ ...x, c: plainCls(x.c), T: x.t })), skipped: D.skipped, canRemind: !!D.canRemind, prev: P && P.lessons.map(x => ({ ...x, c: plainCls(x.c), T: x.t })) })); };
    rdScreen("fill", "קורא את דוחות השיעור…", load, (D, redraw, reload) => {
      const S = RD.fill;
      const rows = D.lessons.filter(x => rdMatch(S, x));
      const ok = list => list.reduce((s, x) => s + x.ok, 0);
      const done = ok(rows), miss = rows.length - done, p = rdPct(done, rows.length);
      const teachers = rdGroup(rows, x => x.t);
      const byKey = { t: "מורה", c: "כיתה", m: "מקצוע" };
      const was = D.prev && D.prev.filter(x => rdMatch(S, x)), wd = was && ok(was);
      const table = rdGroup(rows, x => x[S.by] || "ללא שיוך").map(([name, l]) => ({ name, l, all: l.length, done: ok(l), miss: l.length - ok(l), p: rdPct(ok(l), l.length) }))
        .sort((x, y) => rdHe(x.name, y.name));
      const long = new Set(rows.map(x => x.d)).size > 31;
      const wk = iso => { const d = parseISO(iso); d.setDate(d.getDate() - d.getDay()); return pxIso(d); };
      const days = rdGroup(rows, x => long ? wk(x.d) : x.d).sort((x, y) => x[0].localeCompare(y[0]));
      const need = teachers.map(([t, l]) => ({ teacher: t, missing: l.filter(x => !x.ok) })).filter(x => x.missing.length && x.teacher).sort((x, y) => rdHe(x.teacher, y.teacher));
      return [
        rdBar("fill", RD_PERIODS, [["T", "כל המורים"], ["c", "כל הכיתות"], ["m", "כל המקצועות"]], D.lessons, redraw, reload,
          () => rows.map(x => ({ "תאריך": x.d, "שעה": x.h, "מורה": x.t, "כיתה": x.c, "מקצוע": x.m, "דוח מולא": x.ok ? "כן" : "לא" }))),
        D.canRemind && need.length ? h("div.rd-line", null, h("button.btn.small", { type: "button", on: { click: () => rmDialog(need) } }, `תזכורת לכל החסרים (${need.length})`)) : null,
        h("div.rd-kpis", null,
          rdKpi(rows.length ? p + "%" : "–", "אחוז מילוי", rows.length ? rdWas(was, was && was.length ? rdPct(wd, was.length) + "%" : "–") : "אין שיעורים", rows.length ? rdTone(p) : ""),
          rdKpi(rows.length, "שיעורים במערכת", rdWas(was, was?.length)),
          rdKpi(done, "דוחות שמולאו", rdWas(was, wd)),
          rdKpi(miss, "דוחות שלא מולאו", [`אצל ${teachers.filter(([, l]) => ok(l) < l.length).length} מתוך ${teachers.length} מורים`, rdWas(was, was && was.length - wd)].filter(Boolean).join(" · "), miss ? "bad" : "")),
        h("div.rd-grid", null,
          rdNav(rdCard("אחוז מילוי לאורך זמן", long ? "לפי שבוע" : "לפי יום", rdColumns([{ name: "אחוז מילוי", cls: "s1" }], days.map(([d, l]) => ({ label: dm(d), tip: `${long ? "שבוע " : ""}${rdLong(d)}: ${rdPct(ok(l), l.length)}% (${ok(l)} מתוך ${l.length})`, values: [rdPct(ok(l), l.length)] })), { max: 100, unit: "%" })), `${days.length} ${long ? "שבועות" : "ימים"}`),
          rdNav(rdCard("דוחות שלא מולאו לפי כיתה", "לחיצה מסננת", rdBars(rdGroup(rows.filter(x => !x.ok), x => x.c || "ללא כיתה").map(([label, l]) => ({ label, value: l.length })).sort((x, y) => rdHe(x.label, y.label)),
            { id: "fill-cls", name: "כיתה", num: "לא מולאו", start: [0, 1], cur: RD_SHARED.c, onPick: v => { RD_SHARED.c = v === "ללא כיתה" ? "" : v; redraw(); } })), `${miss} דוחות`)),
        rdCard("פירוט", rdChips(Object.entries(byKey), S.by, k => { S.by = k; S.sort = null; redraw(); }),
          rdTable(S, [
            { t: byKey[S.by], get: r => r.name },
            { t: "אחוז מילוי", num: true, get: r => r.p, show: r => h("span.rd-meter", null, h("span.rd-track", null, h("i." + rdTone(r.p), { style: `width:${r.p}%` })), h("b", null, r.p + "%")) },
            { t: "לא מולאו", num: true, get: r => r.miss },
            { t: "מולאו", num: true, get: r => r.done },
            { t: "סה״כ שיעורים", num: true, get: r => r.all },
          ].filter(c => uiOn("fill.col|" + c.t)).concat(D.canRemind && S.by === "t" ? [{ t: "תזכורת", num: true, get: r => r.miss,
            show: r => r.miss ? h("span.rm-cell", null, h("button.btn.ghost.small.rm-open", { type: "button", on: { click: e => { e.stopPropagation(); rdRemind(r.name, r.l.filter(x => !x.ok)); }, keydown: e => e.stopPropagation() } }, "שליחת תזכורת"), D.last[r.name] ? h("small.rm-seen", null, `נשלחה ${rdShort(D.last[r.name].d)}`) : null) : "" }] : []), table, r => r.miss ? h("div", null, h("b", null, "הדוחות שלא מולאו:"), rdList(r.l.filter(x => !x.ok).sort((x, y) => y.d.localeCompare(x.d) || x.h - y.h)
            .map(x => `${rdLong(x.d)} · שעה ${x.h} · ${[x.t, x.c, x.m].filter(v => v && v !== r.name).join(" · ")}`)), fwOpenBtn(S.by, r.name)) : h("div", null, h("div.muted", null, "כל הדוחות מולאו"), fwOpenBtn(S.by, r.name)), redraw),
          D.skipped.length ? h("p.rd-foot", null, `${D.skipped.length} ימים לא נספרו (אין לימודים, או שאף מורה לא מילא): ${D.skipped.slice(-8).map(rdShort).join(", ")}${D.skipped.length > 8 ? "…" : ""}`) : null),
      ];
    });
  }

  // ── lesson events ──
  const rdEventLine = (e, who) => [rdLong(e.d), `שעה ${e.h}`, e.t + (e.j ? " (מוצדק)" : ""), who ? e.s : null, e.m, e.u, e.note].filter(Boolean).join(" · ");
  /** The student card: everything about one student, in the chosen period. */
  function rdStudent(whole, S = { per: "year" }) {
    const [a, b] = rdRange(S), list = whole.filter(e => e.d >= a && e.d <= b), who = whole[0];
    const n = t => list.filter(e => e.t === t).length;
    const week = iso => { const d = parseISO(iso); d.setDate(d.getDate() - d.getDay()); return pxIso(d); };
    const weeks = rdGroup(list.filter(e => e.t === "חיסור" || e.t === "איחור"), e => week(e.d)).sort((x, y) => x[0].localeCompare(y[0]));
    const back = document.activeElement;
    const close = () => { modal.remove(); document.removeEventListener("keydown", key); document.body.classList.remove("rd-card-open"); back && back.focus && back.focus(); };
    const key = e => { if (e.key === "Escape") close(); };
    const shut = h("button.btn.ghost.small", { type: "button", on: { click: close } }, "סגירה");
    const modal = h("div.rd-modal", { on: { click: e => { if (e.target === modal) close(); } } },
      h("div.rd-sheet", { role: "dialog", "aria-modal": "true", "aria-label": who.s },
        h("header", null, h("div", null, h("h2", null, who.s), h("small", null, who.c)),
          h("div.rd-line", null, h("button.btn.ghost.small", { type: "button", on: { click: () => window.print() } }, "הדפסה / PDF"), shut)),
        rdPeriod(S, () => { close(); rdStudent(whole, S); }),
        h("div.rd-kpis", null, rdKpi(n("חיסור"), "חיסורים"), rdKpi(n("איחור"), "איחורים"), rdKpi(n("הפרעה"), "הפרעות"), rdKpi(n("חיזוק חיובי"), "חיזוקים")),
        rdCard("חיסורים ואיחורים לפי שבוע", null, rdColumns([{ name: "חיסורים", cls: "s1" }, { name: "איחורים", cls: "s2" }],
          weeks.map(([d, l]) => ({ label: dm(d), tip: `שבוע ${rdShort(d)}: ${l.filter(e => e.t === "חיסור").length} חיסורים, ${l.filter(e => e.t === "איחור").length} איחורים`, values: [l.filter(e => e.t === "חיסור").length, l.filter(e => e.t === "איחור").length] })))),
        h("div.rd-grid", null,
          rdCard("לפי מקצוע", "כל האירועים", rdBars(rdGroup(list, e => e.m || "ללא מקצוע").map(([label, l]) => ({ label, value: l.length })), { id: "stu-subj", name: "מקצוע", num: "אירועים", start: [1, -1] })),
          rdCard("לפי שעה ביום", "כל האירועים", rdColumns([{ name: "אירועים", cls: "s1" }], rdGroup(list, e => e.h).sort((x, y) => x[0] - y[0]).map(([hr, l]) => ({ label: String(hr), tip: `שעה ${hr}: ${l.length} אירועים`, values: [l.length] }))))),
        rdCard("כל האירועים", `${list.length}`, rdList(list.slice().sort((x, y) => y.d.localeCompare(x.d) || y.h - x.h).map(e => rdEventLine(e))))));
    document.addEventListener("keydown", key);
    document.body.classList.add("rd-card-open");
    document.body.append(modal);
    shut.focus();
  }

  function loadAtt() {
    // one read covers the whole year; a longer-ago custom range reads its own
    const load = ([a, b]) => rdGet("events", a < rdYearStart() ? a : rdYearStart(), pxIso(new Date())).then(D => {
      const all = D.events.map(e => ({ ...e, c: plainCls(e.c), T: e.u, J: e.j ? "מוצדק" : "לא מוצדק" })), p = rdPrev(RD.att);
      return { all, events: all.filter(e => e.d >= a && e.d <= b), prev: p && all.filter(e => e.d >= p[0] && e.d <= p[1]) };
    });
    rdScreen("att", "קורא את אירועי השיעור…", load, (D, redraw, reload) => {
      const S = RD.att;
      const rows = D.events.filter(x => rdMatch(S, x));
      const n = (list, t) => list.reduce((s, e) => s + (e.t === t), 0);
      const students = rdGroup(rows, x => x.s + "|" + x.c);
      const long = new Set(rows.map(e => e.d)).size > 31;
      const week = iso => { const d = parseISO(iso); d.setDate(d.getDate() - d.getDay()); return pxIso(d); };
      const time = rdGroup(rows.filter(e => e.t === "חיסור" || e.t === "איחור"), e => long ? week(e.d) : e.d).sort((x, y) => x[0].localeCompare(y[0]));
      const was = D.prev && D.prev.filter(x => rdMatch(S, x));
      const kpi = (t, title) => rdKpi(n(rows, t), title, [`${n(rows.filter(e => e.j), t)} מוצדקים`, rdWas(was, was && n(was, t))].filter(Boolean).join(" · "));
      const byKey = { s: "תלמיד", c: "כיתה", u: "מורה", m: "מקצוע" };
      const table = rdGroup(rows, x => S.by === "s" ? x.s + "|" + x.c : x[S.by] || "ללא שיוך").map(([k, l]) => ({ name: S.by === "s" ? l[0].s : k, cls: l[0].c, l,
        a: n(l, "חיסור"), i: n(l, "איחור"), d: n(l, "הפרעה"), g: n(l, "חיזוק חיובי"), o: l.length - n(l, "חיסור") - n(l, "איחור") - n(l, "הפרעה") - n(l, "חיזוק חיובי") }));
      table.sort((x, y) => y.a - x.a || y.i - x.i || rdHe(x.name, y.name));
      const num = (t, k) => ({ t, num: true, get: r => r[k] });
      return [
        rdBar("att", RD_PERIODS, [["c", "כל הכיתות"], ["t", "כל סוגי האירועים"], ["T", "כל המורים"], ["m", "כל המקצועות"], ["J", "מוצדק ולא מוצדק"]], D.events, redraw, reload,
          () => rows.map(e => ({ "תאריך": e.d, "שעה": e.h, "תלמיד": e.s, "כיתה": e.c, "אירוע": e.t, "הצדקה": e.J, "מקצוע": e.m, "מורה": e.u, "הערה": e.note }))),
        h("div.rd-kpis", null, kpi("חיסור", "חיסורים"), kpi("איחור", "איחורים"), kpi("הפרעה", "הפרעות"),
          rdKpi(n(rows, "חיזוק חיובי"), "חיזוקים חיוביים", rdWas(was, was && n(was, "חיזוק חיובי"))), rdKpi(students.length, "תלמידים עם אירוע", rdWas(was, was && rdGroup(was, x => x.s + "|" + x.c).length))),
        h("div.rd-grid", null,
          rdCard("חיסורים ואיחורים לאורך זמן", long ? "לפי שבוע" : "לפי יום", rdColumns([{ name: "חיסורים", cls: "s1" }, { name: "איחורים", cls: "s2" }],
            time.map(([d, l]) => ({ label: dm(d), tip: `${long ? "שבוע " : ""}${rdLong(d)}: ${n(l, "חיסור")} חיסורים, ${n(l, "איחור")} איחורים`, values: [n(l, "חיסור"), n(l, "איחור")] })))),
          rdCard("אירועים לפי כיתה", "לחיצה מסננת", rdBars(rdGroup(rows, e => e.c).map(([label, l]) => ({ label, value: l.length })).sort((x, y) => rdHe(x.label, y.label)), { id: "att-cls", name: "כיתה", num: "אירועים", start: [0, 1], cur: RD_SHARED.c, onPick: v => { RD_SHARED.c = v; redraw(); } })),
          rdCard("לפי שעה ביום", "כל האירועים בסינון", rdColumns([{ name: "אירועים", cls: "s1" }], rdGroup(rows, e => e.h).sort((x, y) => x[0] - y[0]).map(([hr, l]) => ({ label: String(hr), tip: `שעה ${hr}: ${l.length} אירועים`, values: [l.length] })))),
          rdCard("לפי סוג אירוע", "לחיצה מסננת", rdBars(rdGroup(rows, e => e.t).map(([label, l]) => ({ label, value: l.length })), { id: "att-type", name: "סוג", num: "אירועים", start: [1, -1], cur: S.f.t, onPick: v => { S.f.t = v; redraw(); } }))),
        rdCard("פירוט", rdChips(Object.entries(byKey), S.by, k => { S.by = k; S.sort = null; redraw(); }),
          rdTable(S, [{ t: byKey[S.by], get: r => r.name }, ...(S.by === "s" ? [{ t: "כיתה", get: r => r.cls }] : []),
            num("חיסורים", "a"), num("איחורים", "i"), num("הפרעות", "d"), num("אחר", "o"), num("חיזוקים", "g")].filter(c => uiOn("att.col|" + c.t)), table,
            r => rdList(r.l.slice().sort((x, y) => y.d.localeCompare(x.d) || y.h - x.h).slice(0, 200).map(e => rdEventLine(e, true))), redraw,
            S.by === "s" ? r => rdStudent(D.all.filter(e => e.s === r.name && e.c === r.cls)) : null)),
      ];
    });
  }

  // ── what was taught: a timetable ──
  const TT_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#6b4fc4", "#d9559b", "#b87700", "#0e8fa8", "#e34948", "#5b8c00", "#8a5a2b"];
  const TT_SEEN = [];      // each subject takes the next colour, so neighbours differ (ten colours, then they repeat)
  const ttColor = m => { if (!TT_SEEN.includes(m)) TT_SEEN.push(m); return TT_COLORS[TT_SEEN.indexOf(m) % TT_COLORS.length]; };
  const ttWeek = iso => { const d = parseISO(iso); d.setDate(d.getDate() - d.getDay()); return pxIso(d); };
  const ttOff = x => x.held && x.held !== "כן";
  /** Everything about one lesson, in a sheet over the screen. */
  function ttOpen(x) {
    const back = document.activeElement;
    const close = () => { modal.remove(); document.removeEventListener("keydown", key); back && back.focus && back.focus(); };
    const key = e => { if (e.key === "Escape") close(); };
    const shut = h("button.btn.ghost.small", { type: "button", on: { click: close } }, "סגירה");
    const row = (t, v) => (v ? [h("dt", null, t), h("dd", null, v)] : []);
    const modal = h("div.rd-modal", { on: { click: e => { if (e.target === modal) close(); } } },
      h("div.rd-sheet.rd-help.tt-sheet", { role: "dialog", "aria-modal": "true", "aria-label": x.m, style: `--c:${ttColor(x.m)}` },
        h("header", null, h("div", null, h("h2", null, x.m || "ללא מקצוע"), h("small", null, `${rdLong(x.d)} · שעה ${x.h}`)), shut),
        h("dl", null, row("כיתה", x.c), row("מורה", x.t), x.miss ? row("דוח שיעור", "לא מולא") : [row("נושא", x.topic || "לא נכתב"), row("שיעורי בית", x.hw), row("התקיים", x.held)])));
    document.addEventListener("keydown", key);
    document.body.append(modal);
    shut.focus();
  }
  /** One lesson in a cell. hide: what the row or column already says. */
  const ttCard = (x, hide) => h("button.tt-les" + (x.miss ? ".miss" : "") + (ttOff(x) ? ".off" : ""), { type: "button", style: `--c:${ttColor(x.m)}`, on: { click: () => ttOpen(x) } },
    h("b", null, x.m || "ללא מקצוע"),
    h("span", null, x.miss ? "לא דווח" : ttOff(x) ? "לא התקיים" : x.topic || "לא נכתב נושא"),
    h("small", null, [hide === "c" ? null : x.c, hide === "t" ? null : x.t].filter(Boolean).join(" · ")));
  /** rows × cols, and each cell holds the lessons of both. */
  function ttGrid(corner, cols, rows, cell, hide) {
    return h("div.tt-wrap", null, h("div.tt", { style: `--n:${cols.length}` }, h("div.tt-h.tt-corner", null, corner), cols.map(c => h("div.tt-h", null, c.label)),
      rows.flatMap(r => [h("div.tt-r", null, r.label), ...cols.map(c => h("div.tt-c", null, cell(r.k, c.k).map(x => ttCard(x, hide))))])));
  }
  /** A phone: the hours of one day, one under the other. */
  const ttLine = (hours, at, hide) => h("div.tt-line", null, hours.map(hr => h("div.tt-slot", null, h("div.tt-hr", null, h("small", null, "שעה"), h("b", null, hr)),
    h("div.tt-stack", null, at(hr).length ? at(hr).map(x => ttCard(x, hide)) : h("span.muted", null, "—")))));
  const ttPick = (items, cur, pick, label) => h("div.tt-pick", { role: "group", "aria-label": label }, items.map(([k, t]) =>
    h("button", { type: "button", class: k === cur ? "on" : "", "aria-pressed": String(k === cur), on: { click: () => pick(k) } }, t)));
  /** Arrows over the days (or weeks) that have lessons in the chosen period. */
  function ttSteps(list, cur, text, pick) {
    const i = list.indexOf(cur);
    const arrow = (d, t, label) => h("button.tt-arrow", { type: "button", "aria-label": label, disabled: !list[i + d], on: { click: () => pick(list[i + d]) } }, t);
    return h("div.tt-steps", null, arrow(-1, "→", "אחורה"), h("b", null, text), arrow(1, "←", "קדימה"));
  }

  function loadTaught() {
    const load = ([a, b]) => (parseISO(b) - parseISO(a)) / 864e5 > 45 ? Promise.reject(new Error("אפשר להציג עד 45 ימים בכל פעם"))
      : Promise.all([rdGet("taught", a, b), rdGet("fill", a, b).catch(() => null)]).then(([D, F]) => {
        const tidy = x => ({ ...x, c: plainCls(x.c), h: +x.h, T: x.t });
        const lessons = D.lessons.map(tidy), have = new Set(lessons.map(x => `${x.d}|${x.h}|${x.c}|${x.t}`));
        const missing = F ? F.lessons.filter(x => !x.ok).map(tidy).filter(x => !have.has(`${x.d}|${x.h}|${x.c}|${x.t}`)).map(x => ({ ...x, miss: true })) : [];
        [...new Set([...lessons, ...missing].map(x => x.m))].sort(rdHe).forEach(ttColor);
        return { lessons, missing };
      });
    rdScreen("taught", "קורא את נושאי השיעורים… טווח ארוך לוקח כמה שניות", load, (D, redraw, reload) => {
      const p = rdPrev(RD.taught);
      const seq = RD.taught.seq; D.shown = () => seq === RD.taught.seq;
      const box = $(RD_HOME.taught);
      if (p && !D.asked) { D.asked = true; rdGet("taught", p[0], p[1]).then(P => { D.prev = P.lessons.map(x => ({ ...x, c: plainCls(x.c), T: x.t })); if (box.isConnected && D.shown()) redraw(true); }).catch(() => {}); }
      const S = RD.taught, by = S.by === "c" || S.by === "t" ? S.by : "d";
      const rows = D.lessons.filter(x => rdMatch(S, x));
      const all = S.q.trim() ? rows : [...rows, ...D.missing.filter(x => rdMatch(S, x))];
      const was = D.prev && D.prev.filter(x => rdMatch(S, x));
      const count = l => [l.length, new Set(l.map(x => x.t)).size, new Set(l.map(x => x.c)).size, l.filter(x => x.hw).length, l.filter(ttOff).length];
      const now = count(rows), old = was && count(was);
      const top = [
        rdBar("taught", RD_PERIODS, [["c", "כל הכיתות"], ["m", "כל המקצועות"], ["T", "כל המורים"]], D.lessons, redraw, reload,
          () => rows.map(x => ({ "תאריך": x.d, "שעה": x.h, "מורה": x.t, "כיתה": x.c, "מקצוע": x.m, "נושא": x.topic, "שיעורי בית": x.hw, "התקיים": x.held }))),
        h("div.rd-kpis.tt-mini", null, ["שיעורים שדווחו", "מורים", "כיתות", "עם שיעורי בית", "לא התקיימו"].map((t, i) => rdKpi(now[i], t, rdWas(old, old && old[i])))),
      ];
      if (!all.length) return [...top, h("div.empty-state", null, "לא דווחו שיעורים בתקופה ובסינון שנבחרו")];
      const hoursOf = l => [...new Set(l.map(x => x.h))].sort((a, b) => a - b);   // only the hours that day (or week) had
      if (S.q.trim()) {      // a search: a plain list of what was found
        return [...top, ...rdGroup(rows, x => x.d).sort((x, y) => y[0].localeCompare(x[0])).map(([d, l]) =>
          h("section.rd-card", null, h("header", null, h("h3", null, rdLong(d)), h("small", null, `${l.length} שיעורים`)), h("div.tt-found", null, l.slice().sort((x, y) => x.h - y.h).map(x => h("div", null, h("small", null, `שעה ${x.h}`), ttCard(x))))))];
      }
      const views = ttPick([["d", "יום"], ["c", "כיתה"], ["t", "מורה"]], by, k => { S.by = k; redraw(); }, "תצוגה");
      const name = v => v || "ללא שיוך";
      if (by === "d") {
        const days = [...new Set(all.map(x => x.d))].sort();
        const day = days.includes(S.day) ? S.day : days[days.length - 1];
        const mine = all.filter(x => x.d === day);
        const classes = [...new Set(mine.map(x => x.c))].sort(rdHe);
        const cls = classes.includes(S.pickC) ? S.pickC : classes[0];
        const at = (c, hr) => mine.filter(x => x.c === c && x.h === hr);
        const hours = hoursOf(mine);
        return [...top, h("div.tt-top", null, views, ttSteps(days, day, rdLong(day), d => { S.day = d; redraw(); })),
          h("div.tt-desk", null, ttGrid("כיתה", hours.map(hr => ({ k: hr, label: `שעה ${hr}` })), classes.map(c => ({ k: c, label: c || "ללא כיתה" })), at, "c")),
          h("div.tt-phone", null, ttPick(classes.map(c => [c, c || "ללא כיתה"]), cls, c => { S.pickC = c; redraw(); }, "כיתה"), ttLine(hours, hr => at(cls, hr), "c"))];
      }
      const names = [...new Set(all.map(x => x[by]))].sort(rdHe);
      const saved = by === "c" ? S.pickC : S.pickT;
      const who = names.includes(saved) ? saved : names[0];
      const mine = all.filter(x => x[by] === who);
      const weeks = [...new Set(all.map(x => ttWeek(x.d)))].sort();
      const week = weeks.includes(S.week) ? S.week : weeks[weeks.length - 1];
      const days = [0, 1, 2, 3, 4, 5].map(i => { const d = parseISO(week); d.setDate(d.getDate() + i); return pxIso(d); });
      const at = (hr, d) => mine.filter(x => x.d === d && x.h === hr);
      const hours = hoursOf(mine.filter(x => days.includes(x.d)));
      const filled = days.filter(d => mine.some(x => x.d === d));
      const one = filled.includes(S.day) ? S.day : filled[filled.length - 1];
      return [...top,
        h("div.tt-top", null, views, ttSteps(weeks, week, `שבוע ${rdShort(days[0])} – ${rdShort(days[5])}`, w => { S.week = w; redraw(); })),
        ttPick(names.map(n => [n, name(n)]), who, n => { S[by === "c" ? "pickC" : "pickT"] = n; redraw(); }, by === "c" ? "כיתה" : "מורה"),
        h("div.tt-desk", null, ttGrid("שעה", days.map(d => ({ k: d, label: `${dayName(d)} · ${rdShort(d)}` })), hours.map(hr => ({ k: hr, label: String(hr) })), at, by)),
        h("div.tt-phone", null, one ? [ttPick(filled.map(d => [d, dayName(d)]), one, d => { S.day = d; redraw(); }, "יום"), ttLine(hoursOf(mine.filter(x => x.d === one)), hr => at(hr, one), by)] : h("div.muted", null, "אין שיעורים בשבוע הזה"))];
    });
  }

  // ── the messages the principal sent from here ──
  const snMark = x => x.status === "unclear" ? h("span.sn-badge", null, "לא ברור אם נשלחה") : null;
  const snWhen = x => `${rdLong(x.d)}${x.at ? " · " + x.at : ""}`;
  /** One message. pick = { has(id), set(id, on) } adds the tick box of a list that can be cleaned up. */
  function snRow(x, pick) {
    const box = pick && x.id ? h("input", { type: "checkbox", "aria-label": "בחירת ההודעה", checked: pick.has(x.id), on: { click: e => e.stopPropagation(), change: e => pick.set(x.id, e.target.checked) } }) : null;
    return h("details.sn-row", null,
      h("summary", null, box, h("span.sn-when", null, snWhen(x)), h("b", null, x.T), h("span.sn-subj", null, x.subject), snMark(x)),
      h("div.sn-body", null, x.text ? x.text : h("span.muted", null, "התוכן לא נשמר (הודעה שנשלחה לפני שהמעקב התחיל)")));
  }
  const snWeek = d => { const x = parseISO(d); x.setDate(x.getDate() - x.getDay()); return pxIso(x); };
  const snGroupKey = (x, by) => by === "week" ? snWeek(x.d) : x.d.slice(0, 7);
  const snGroupTitle = (k, by) => { if (by === "week") return `שבוע של ${rdLong(k)}`; return `${parseISO(k + "-15").toLocaleDateString("he-IL", { month: "long", year: "numeric" })}`; };
  function loadSent() {
    const load = ([a, b]) => fwMine().then(M => ({ rows: (M.sent || []).filter(x => x.d >= a && x.d <= b).map(x => ({ ...x, T: x.t })) }));
    rdScreen("sent", "קורא את ההודעות שנשלחו…", load, (D, redraw, reload) => {
      const S = RD.sent, grp = S.grp || "none";
      const rows = D.rows.filter(x => rdMatch(S, x));
      const top = [rdBar("sent", RD_PERIODS.filter(p => p[0] !== "today"), [["T", "כל המורים"]], D.rows, redraw, reload,
        () => rows.map(x => ({ "תאריך": x.d, "שעה": x.at || "", "מורה": x.t, "נושא": x.subject, "תוכן": x.text || "", "מצב": x.status === "unclear" ? "לא ברור אם נשלחה" : "נשלחה" })))];
      if (!rows.length) return [...top, h("div.empty-state", null, "לא נשלחו הודעות בתקופה ובסינון שנבחרו")];
      const unclear = rows.filter(x => x.status === "unclear").length;
      const chosen = (S.pick = S.pick || new Set());
      const ids = rows.map(x => x.id).filter(Boolean);
      for (const id of [...chosen]) if (!ids.includes(id)) chosen.delete(id);
      const pick = { has: id => chosen.has(id), set: (id, on) => { on ? chosen.add(id) : chosen.delete(id); redraw(true); } };
      const list = l => h("div.sn-list", null, l.map(x => snRow(x, pick)));
      const all = h("input", { type: "checkbox", "aria-label": "בחירת כל ההודעות", checked: ids.length && chosen.size === ids.length,
        on: { change: e => { chosen.clear(); if (e.target.checked) ids.forEach(i => chosen.add(i)); redraw(); } } });
      const erase = h("button.btn.ghost.small", { type: "button", disabled: !chosen.size, on: { click: () => pxConfirm(`למחוק ${chosen.size === 1 ? "הודעה אחת" : chosen.size + " הודעות"} מהרשימה? הן יישארו בסמארט סקול`, async () => {
        try { await fwSet({ act: "delsent", ids: [...chosen] }); chosen.clear(); toast("✓ נמחקו מהרשימה"); reload(); } catch (e) { toast(e.message, true); }
      }, "מחיקה") } }, "מחיקת הנבחרות");
      const sw = h("div.rd-line", null, h("span.rd-span", null, "קיבוץ:"), rdChips([["none", "ללא"], ["week", "לפי שבוע"], ["month", "לפי חודש"]], grp, k => { S.grp = k; redraw(); }));
      const old = rows.filter(x => x.id && !x.text);     // written before the list kept the text: they went out through the broken form
      const pickOld = old.length ? h("button.btn.ghost.small", { type: "button", on: { click: () => { chosen.clear(); old.forEach(x => chosen.add(x.id)); redraw(); } } }, `בחירת הודעות ישנות ללא תוכן (${old.length})`) : null;
      const bulk = h("div.sn-bulk", null, h("label", null, all, " בחירת הכול"), h("span.muted", null, chosen.size ? `נבחרו ${chosen.size}` : ""), pickOld, erase);
      const body = grp === "none"
        ? rdCard("ההודעות", String(rows.length), sortable("sent-list", rows, [["תאריך", x => x.d + (x.at || "")], ["מורה", x => x.t], ["נושא", x => x.subject]], list, [0, -1]))
        : rdGroup(rows.slice().sort((x, y) => (y.d + (y.at || "")).localeCompare(x.d + (x.at || ""))), x => snGroupKey(x, grp)).map(([k, l]) => rdCard(snGroupTitle(k, grp), String(l.length), list(l)));
      return [...top, sw, bulk,
        h("div.rd-kpis.tt-mini", null, rdKpi(rows.length, "הודעות"), rdKpi(new Set(rows.map(x => x.t)).size, "מורים"), unclear ? rdKpi(unclear, "לא ברור אם נשלחו", null, "warn") : null),
        ...(Array.isArray(body) ? body : [body])];
    });
  }
  // ── what the principal chose to see (saved on the bot, with the other settings) ──
  const pxUi = () => (PX.prefs && PX.prefs.ui) || { off: [], d: {} };
  const UI_OLD = { "fill|אחוז מילוי לאורך זמן": "fill|אחוז הגשה לפי יום", "fill|דוחות שלא מולאו לפי כיתה": "fill|דוחות חסרים לפי כיתה",
    "fill.col|לא מולאו": "fill.col|חסרים", "fill.col|מולאו": "fill.col|הוגשו" };
  const uiOn = id => !(pxUi().off || []).some(x => x === id || x === UI_OLD[id]);
  const PX_TABS = [["dash", "צוות"], ["sum", "תלמידים"], ["follow", "מעקב"], ["fill", "יומנים"], ["att", "נוכחות"], ["taught", "שיעורים"], ["sent", "הודעות"]];
  const PX_PARTS = {     // screen -> the blocks that can be hidden, by their own titles
    today: ["מורים נעדרים", "שיעורים בלי ממלא מקום", "תלמידים למעקב", "פתקים להיום", "מי נעדר היום", "לפני שיחה עם מורה", "כניסה לכיתה", "חריגות"],
    follow: [],
    dash: ["מספרים", "ניתוח מפורט", "לפי סיבה", "ימי היעדרות לאורך זמן", "לפי יום בשבוע", "מי נעדר הכי הרבה", "מתי נשארו שיעורים בלי ממלא מקום", "כיתות שנפגעו", "מקצועות שנפגעו"],
    sum: ["לפי סוג אירוע", "לפי שבוע", "מתי זה קורה", "לפי כיתה", "לפי מקצוע", "לפי תלמיד"],
    fill: ["מספרים", "אחוז מילוי לאורך זמן", "דוחות שלא מולאו לפי כיתה", "פירוט"],
    att: ["מספרים", "חיסורים ואיחורים לאורך זמן", "אירועים לפי כיתה", "לפי שעה ביום", "לפי סוג אירוע", "פירוט"],
    taught: ["מספרים"],
    sent: [],
  };
  const PX_COLS = { fill: ["לא מולאו", "מולאו", "סה״כ שיעורים"], att: ["איחורים", "הפרעות", "אחר", "חיזוקים"] };
  const PX_SCREENS = [["today", "היום"], ...PX_TABS];
  const PER_OPTS = [["today", "היום"], ["week", "השבוע"], ["cal", "החודש"], ["month", "30 יום"], ["year", "מתחילת השנה"]];
  const PX_DEFAULTS = [   // key, title, options, built-in value
    ["start", "המסך שנפתח בכניסה", [["today", "היום"], ...PX_TABS], "today"],
    ["per.fill", "יומנים: תקופה", PER_OPTS, "month"], ["by.fill", "יומנים: פירוט לפי", [["t", "מורה"], ["c", "כיתה"], ["m", "מקצוע"]], "t"],
    ["per.att", "נוכחות: תקופה", PER_OPTS, "month"], ["by.att", "נוכחות: פירוט לפי", [["s", "תלמיד"], ["c", "כיתה"], ["u", "מורה"], ["m", "מקצוע"]], "s"],
    ["per.taught", "שיעורים: תקופה", PER_OPTS, "week"], ["by.taught", "שיעורים: תצוגה", [["d", "יום"], ["c", "כיתה"], ["t", "מורה"]], "d"],
  ];
  function pxApplyDefaults() {
    for (const [key, , , base] of PX_DEFAULTS) {
      const [kind, view] = key.split(".");
      if (view) RD[view][kind] = pxUi().d[key] || base;
    }
    for (const [v] of PX_TABS) { const t = document.querySelector(`.tab[data-view="${v}"]`); if (t) t.style.display = uiOn("tab|" + v) ? "" : "none"; }
    if (typeof fwFabApply === "function") fwFabApply();
  }
  /** Hide what was switched off, also in the older screens, which draw themselves. */
  function pxHideParts() {
    for (const [v] of PX_SCREENS) {
      const view = $("#view-" + v);
      if (!view) continue;
      view.querySelectorAll(".sm-card, .rd-card:not(details), .fw-tool, .fw-tile, .px-detail").forEach(c => {
        const t = (c.querySelector("h3, summary") || c.querySelector(":scope > span"))?.textContent.trim() || "";
        const part = PX_PARTS[v].find(p => t.startsWith(p));
        if (part) c.classList.toggle("hidden", !uiOn(v + "|" + part));
      });
      view.querySelectorAll(".sm-stats, .rd-kpis").forEach(c => c.classList.toggle("hidden", !uiOn(v + "|מספרים")));
    }
  }
  async function pxStart() {
    try { await pxPrefs(); } catch (e) { /* the screens show their own error */ }
    pxApplyDefaults();
    new MutationObserver(pxHideParts).observe($("#view-dash").parentElement, { childList: true, subtree: true });
    pxHelpButtons();
    pxNavStart();
    pxSheetsStart();
    fwFab();
    const start = pxUi().d.start;
    showView(start && uiOn("tab|" + start) ? start : "today");
  }
  function pxControls(save) {
    const ui = { off: [...(pxUi().off || [])], d: { ...(pxUi().d || {}) } };
    const push = () => { PX.prefs.ui = ui; pxApplyDefaults(); pxHideParts(); save({ ui }); };
    const sw = (id, title) => h("label.rd-switch", null, h("span", null, title),
      h("input", { type: "checkbox", role: "switch", checked: !ui.off.includes(id), on: { change: e => { ui.off = ui.off.filter(x => x !== id); if (!e.target.checked) ui.off.push(id); push(); } } }), h("i"));
    const fold = (title, ...kids) => h("details.rd-fold", null, h("summary", null, title), ...kids);
    const out = [
      h("section.rd-card", null, h("header", null, h("h3", null, "אילו מסכים מוצגים")), PX_TABS.map(([v, t]) => sw("tab|" + v, t))),
      h("section.rd-card", null, h("header", null, h("h3", null, "כפתורים צפים")), sw("fab|notes", "״הפתקים שלי״ (נגררים לכל מקום)")),
      h("section.rd-card", null, h("header", null, h("h3", null, "מה מוצג בכל מסך")),
        PX_SCREENS.map(([v, t]) => fold(t, PX_PARTS[v].map(p => sw(v + "|" + p, p)),
          ...(PX_COLS[v] ? [h("p.muted", null, "עמודות בטבלת הפירוט"), ...PX_COLS[v].map(c => sw(v + ".col|" + c, c))] : []))),
        sw("compare", "מספרי התקופה הקודמת (ביומנים, נוכחות ושיעורים)")),
      h("section.rd-card", null, h("header", null, h("h3", null, "ברירות מחדל")),
        PX_DEFAULTS.map(([key, title, opts, base]) => h("label.rd-default", null, h("span", null, title),
          h("select.smx-sel", { on: { change: e => { ui.d[key] = e.target.value; push(); } } }, opts.map(([k, t]) => h("option", { value: k, selected: (ui.d[key] || base) === k }, t)))))),
      h("button.btn.ghost", { type: "button", on: { click: () => { ui.off = []; ui.d = {}; push(); loadLimits(); } } }, "החזרת התצוגה למצב ההתחלתי"),
    ];
    // the same copy of the choices serves the settings drawn outside this list, so one save never undoes another
    out.setDefaults = (patch, then) => { Object.assign(ui.d, patch); push(); then(); };
    return out;
  }

  // ── help: what each thing is, in plain words ──
  const PX_HELP = {
    all: ["בכל המסכים", [
      ["תקופה", "הכפתורים למעלה קובעים אילו תאריכים מוצגים. ״טווח״ פותח בחירה של תאריך התחלה ותאריך סיום."],
      ["סינון", "תיבות הבחירה מציגות רק את מה שבחרת. מורה, כיתה ומקצוע נשארים גם כשעוברים בין יומנים, נוכחות ושיעורים."],
      ["חיפוש חופשי", "כותבים מילה, והמסך מציג רק שורות שהיא מופיעה בהן."],
      ["ניקוי סינון", "מבטל את כל הבחירות ואת החיפוש."],
      ["ייצוא לאקסל", "שומר קובץ עם השורות שמוצגות עכשיו."],
      ["הדפסה / PDF", "מדפיס את המסך כמו שהוא. בחלון ההדפסה אפשר לבחור ״שמירה כ־PDF״."],
      ["בתקופה הקודמת", "אותו המספר בתקופה באותו אורך שקדמה לזו. התאריכים שלה כתובים מעל המספרים."],
    ]],
    today: ["היום", [
      ["סקירת בוקר, כלים ופתקים", "ההסבר שלהם מופיע בהמשך, וגם בכפתור ״עזרה״ שליד כל אחד."],
      ["חריגות", "מה שעבר את הספים שנקבעו בהגדרות."],
      ["מי נעדר היום", "רשימת המורים שנעדרים היום."],
    ]],
    morning: ["סקירת בוקר", [
      ["מה זה", "מה שיש לדעת על היום, מוכן עם הכניסה."],
      ["מורים נעדרים", "מי נעדר היום. לחיצה על שם פותחת את ״לפני שיחה עם מורה״."],
      ["שיעורים בלי ממלא מקום", "שיעורים של מורים נעדרים שאין להם ממלא מקום."],
      ["תלמידים למעקב", "כמה תלמידים עברו את הכללים. לחיצה פותחת את מסך ״מעקב״."],
      ["פתקים להיום", "הפתקים שלך שהגיע זמנם. לחיצה פותחת את כולם."],
      ["שורות נוספות", "יום מקוצר או חופש, ותורנות חצר בלי תורן, כשיש כאלה."],
    ]],
    teacherCard: ["לפני שיחה עם מורה", [
      ["מתי משתמשים", "רגע לפני שמורה נכנס אליך."],
      ["מה יש בו", "ימי היעדרות, מילוי יומנים, אירועים בשיעורים וההערות עליהם, מבחנים, מה לימד ותזכורות שנשלחו."],
      ["תקופה", "השבוע, החודש, 30 יום, מתחילת השנה, או תאריכים לבחירה."],
    ]],
    classCard: ["כניסה לכיתה", [
      ["מתי משתמשים", "לפני ביקור בכיתה."],
      ["השיעורים היום", "לפי הדוח של סמארט סקול: שעה, מקצוע ומורה."],
      ["חיסורים ואיחורים", "מה שהמורים דיווחו היום עד עכשיו."],
      ["מה נלמד", "שורה לכל מקצוע עם הנושא האחרון. לחיצה פותחת את כל השיעורים בתקופה שנבחרה."],
    ]],
    notes: ["הפתקים שלי", [
      ["איפה", "הכפתור הצהוב ״הפתקים שלי״, בכל מסך."],
      ["פתק חדש", "כותבים, בוחרים מתי להזכיר ולוחצים ״הוספה״."],
      ["תזכורת", "ביום שנבחר הפתק מופיע בסקירת הבוקר ובמספר שעל הכפתור."],
      ["טופל", "העיגול שליד הפתק. ה־× מוחק."],
      ["יומן גוגל", "״הוספה ליומן גוגל״ פותח אירוע מוכן ביום של הפתק, והשמירה נעשית שם. טקסט הפתק עובר לגוגל."],
    ]],
    dash: ["צוות", [
      ["מה יש כאן", "היעדרויות מורים בתקופה שבוחרים: ימים, סיבות, חודשים וימים בשבוע."],
      ["שיעורים בלי המורה", "שיעורים שהמורה שלהם נעדר."],
      ["כיסוי", "כמה אחוזים מהשיעורים האלה קיבלו ממלא מקום."],
    ]],
    sum: ["תלמידים", [
      ["מה יש כאן", "אירועי שיעור של תלמידים, לפי כיתות או קבוצות שבוחרים."],
      ["סימון תלמיד", "תלמיד מסומן כשהוא עובר את הסף שנקבע בהגדרות."],
    ]],
    fill: ["יומנים", [
      ["שיעורים במערכת", "כמה שיעורים היו בתקופה."],
      ["דוחות שמולאו", "על כמה מהשיעורים המורה מילא דוח שיעור בסמארט סקול."],
      ["דוחות שלא מולאו", "על כמה לא מולא דוח."],
      ["אחוז מילוי", "הדוחות שמולאו מתוך כל השיעורים. הצבע נקבע בהגדרות."],
      ["פירוט", "טבלה לפי מורה, כיתה או מקצוע. לחיצה על כותרת עמודה ממיינת. לחיצה על שורה מציגה את הדוחות שלא מולאו."],
      ["ימים שלא נספרו", "ימי חופש בלוח בית הספר, וימים שאף מורה לא מילא בהם דוח."],
    ]],
    att: ["נוכחות", [
      ["חיסורים, איחורים, הפרעות, חיזוקים", "מה שהמורים סימנו בדוחות השיעור."],
      ["מוצדקים", "כמה מהם סומנו כמוצדקים."],
      ["תלמידים עם אירוע", "כמה תלמידים שונים יש להם לפחות אירוע אחד."],
      ["גרפים", "לחיצה על עמודה מציגה את המספרים. לחיצה על כיתה או סוג אירוע מסננת."],
      ["כרטיס תלמיד", "בפירוט לפי תלמיד, לחיצה על שם פותחת את כל מה שנרשם לו מתחילת השנה."],
    ]],
    taught: ["שיעורים", [
      ["מה יש כאן", "מה המורים כתבו בדוחות השיעור: נושא ושיעורי בית."],
      ["תצוגה", "יום: כל הכיתות מול שעות היום. כיתה או מורה: ימות השבוע מול השעות. החצים עוברים בין ימים או שבועות בתקופה שנבחרה."],
      ["לחיצה על שיעור", "פותחת את הנושא המלא ואת שיעורי הבית."],
      ["לא דווח", "שיעור שהיה במערכת ולא מולא עליו דוח."],
      ["לא התקיימו", "שיעורים שהמורה סימן שלא התקיימו."],
      ["תקופה ארוכה", "הטעינה נמשכת זמן רב יותר."],
      ["מבחנים", "המתג שבראש המסך. מוצגים מבחנים שכבר היו ויש בהם ציון."],
      ["לפי מבחן / לפי תלמיד", "לחיצה על שורה פותחת את הציונים בשמות. לחיצה על כותרת עמודה ממיינת."],
      ["מתחת ל־55", "כמה ציונים נמוכים מ־55."],
      ["טעינה", "קריאת הציונים מסמארט סקול נמשכת זמן מה, כי יש דוח לכל כיתה."],
    ]],
    follow: ["מעקב", [
      ["מה יש כאן", "תלמידים שעברו לפחות אחד מהכללים, בתקופה שנבחרה."],
      ["יום היעדרות", "יום שבו התלמיד סומן חסר בכל השיעורים של הכיתה שמולא עליהם דוח, ויש לפחות כמספר שנקבע (בהתחלה: 2)."],
      ["ימי היעדרות בתקופה", "כל ימי ההיעדרות בתקופה שנבחרה, גם כשאינם ברצף."],
      ["ברצף", "ימי לימודים עוקבים. יום לימודים הוא יום שנרשם בו אירוע כלשהו בבית הספר."],
      ["כללים", "כל מספר ניתן לשינוי, וכל כלל אפשר לכבות. השינוי נשמר."],
      ["רישום טיפול", "כותבים מה נעשה ושומרים. נרשם עם התאריך בניהולית בלבד, לא בסמארט סקול."],
    ]],
    limits: ["הגדרות", [
      ["שמירה", "כל שינוי נשמר מיד."],
      ["ספים", "המספרים שמהם משהו מופיע בחריגות, מסומן אצל תלמיד או מקבל צבע."],
      ["אילו מסכים מוצגים", "מסתיר או מציג לשוניות."],
      ["מה מוצג בכל מסך", "מסתיר או מציג חלקים ועמודות."],
      ["ברירות מחדל", "מה ייבחר כשנכנסים: המסך הראשון, התקופה והפירוט."],
    ]],
  };
  function pxHelp(keys) {
    const back = document.activeElement;
    const close = () => { modal.remove(); document.removeEventListener("keydown", key); back && back.focus && back.focus(); };
    const key = e => { if (e.key === "Escape") close(); };
    const shut = h("button.btn.ghost.small", { type: "button", on: { click: close } }, "סגירה");
    const modal = h("div.rd-modal", { on: { click: e => { if (e.target === modal) close(); } } },
      h("div.rd-sheet.rd-help", { role: "dialog", "aria-modal": "true", "aria-label": "עזרה" },
        h("header", null, h("h2", null, "עזרה"), shut),
        keys.map(k => rdCard(PX_HELP[k][0], null, h("dl", null, PX_HELP[k][1].flatMap(([t, d]) => [h("dt", null, t), h("dd", null, d)]))))));
    document.addEventListener("keydown", key);
    document.body.append(modal);
    shut.focus();
  }
  function pxHelpButtons() {
    for (const k of Object.keys(PX_HELP)) {
      const view = $("#view-" + k), title = view && view.querySelector("h1");
      if (!title || view.querySelector(".rd-q")) continue;
      const keys = k === "limits" ? Object.keys(PX_HELP) : ["fill", "att", "taught"].includes(k) ? [k, "all"] : k === "today" ? ["today", "morning", "teacherCard", "classCard", "notes"] : [k];
      const b = h("button.btn.ghost.small.rd-q", { type: "button", on: { click: () => pxHelp(keys) } }, k === "limits" ? "מדריך מלא" : "עזרה");
      title.after(b);
    }
  }
  // ── students to follow, the teacher and class cards, the morning note and the principal's own notes ──
  const FW = { mine: null, events: null, gone: new Set() };
  const fwToday = () => pxIso(new Date());
  const fwBack = days => { const d = new Date(); d.setDate(d.getDate() - days); return pxIso(d); };
  async function fwMine() { if (!FW.mine) FW.mine = await api("/api/mine"); return FW.mine; }
  async function fwSet(body) { FW.mine = await api("/api/mine", { method: "POST", body }); return FW.mine; }
  const fwEvents = () => rdGet("events", rdYearStart(), fwToday()).then(D => D.events.map(e => ({ ...e, c: plainCls(e.c) })));

  /** A full-screen sheet, the same one the student card uses. */
  function fwSheet(title, sub, buttons, body, tone = "", help = "") {
    const back = document.activeElement;
    const close = () => { modal.remove(); document.removeEventListener("keydown", key); document.body.classList.remove("rd-card-open"); back && back.focus && back.focus(); };
    const key = e => { if (e.key === "Escape" && !document.querySelector(".smx-veil")) close(); };
    const shut = h("button.btn.ghost.small", { type: "button", on: { click: close } }, "סגירה");
    const modal = h("div.rd-modal", { on: { click: e => { if (e.target === modal) close(); } } },
      h("div.rd-sheet" + (tone ? ".fw-sheet." + tone : ""), { role: "dialog", "aria-modal": "true", "aria-label": title },
        h("header", null, h("div", null, h("h2", null, title), sub ? h("small", null, sub) : null),
          h("div.rd-line", null, buttons, help ? fwHelpBtn(help) : null, tone === "notes" ? null : h("button.btn.ghost.small", { type: "button", on: { click: () => window.print() } }, "הדפסה / PDF"), shut)),
        body));
    document.addEventListener("keydown", key);
    document.body.classList.add("rd-card-open");
    document.body.append(modal);
    shut.focus();
    return close;
  }

  const fwHelpBtn = key => h("button.btn.ghost.small.fw-help", { type: "button", on: { click: () => pxHelp([key]) } }, "עזרה");

  // ── my notes ──
  /** Google Calendar's own "new event" page, filled in: no connection to set up, and nothing is saved until he saves it there. */
  function fwGcal(n) {
    const day = n.date && n.date >= fwToday() ? n.date : fwToday(), flat = s => s.replaceAll("-", "");
    return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: (n.about ? n.about + ": " : "") + n.text, dates: `${flat(day)}/${flat(addDays(day, 1))}` });
  }
  /** When to remind: quick choices, and the site's own Hebrew calendar for any other day. */
  function fwWhen() {
    let value = "";
    const plus = n => addDays(fwToday(), n);
    const chips = [["", "בלי תאריך"], [plus(0), "היום"], [plus(1), "מחר"], [plus(7), "בעוד שבוע"]]
      .map(([v, t]) => h("button.fw-chip", { type: "button", "data-v": v, on: { click: () => set(v) } }, t));
    const cal = datePicker({ value: plus(1), onPick: v => set(v) });
    const set = v => { value = v; for (const c of chips) c.classList.toggle("on", c.dataset.v === v); cal.classList.toggle("on", !!v && !chips.some(c => c.dataset.v === v)); if (v) cal.setValue(v); };
    set("");
    return { el: h("div.fw-when", null, h("span", null, "להזכיר:"), chips, cal), get: () => value };
  }
  /** The list and the add form. about = null shows every note; otherwise only the notes about that name. */
  function fwNotes(about, changed) {
    const box = h("div.fw-notes");
    const paint = () => {
      const all = FW.mine.notes.filter(n => !FW.gone.has(n.id)), today = fwToday();
      const mine = all.filter(n => about === null ? !n.done && (!n.date || n.date <= today) : n.about === about);
      const later = about === null ? all.filter(n => !n.done && n.date > today).sort((a, b) => a.date.localeCompare(b.date)) : [];
      const act = body => fwSet(body).then(() => { paint(); fwBadge(); changed && changed(); }).catch(e => toast(e.message, true));
      const line = n => h("div.fw-note" + (n.done ? ".done" : ""), null,
        h("button.fw-check", { type: "button", "aria-label": n.done ? "ביטול טופל" : "טופל", "aria-pressed": String(!!n.done), on: { click: () => act({ act: "done", id: n.id }) } }, n.done ? "✓" : ""),
        h("div", null, h("span", null, n.text), h("small", null, [n.about, n.date ? rdShort(n.date) : ""].filter(Boolean).join(" · ")),
          n.done ? null : h("a.fw-gcal", { href: fwGcal(n), target: "_blank", rel: "noopener noreferrer" }, "הוספה ליומן גוגל")),
        h("button.fw-x", { type: "button", "aria-label": "מחיקת הפתק", on: { click: () => pxConfirm("למחוק את הפתק?", () => { FW.gone.add(n.id); paint(); fwBadge(); fwSet({ act: "del", id: n.id }).then(() => { FW.gone.delete(n.id); paint(); fwBadge(); changed && changed(); }).catch(e => { FW.gone.delete(n.id); paint(); fwBadge(); toast(e.message, true); }); }) } }, "×"));
      const text = h("input", { type: "text", maxlength: 400, placeholder: "פתק חדש…", "aria-label": "פתק חדש" });
      const when = fwWhen();
      const add = h("form.fw-add", { on: { submit: e => { e.preventDefault(); if (text.value.trim()) act({ act: "note", text: text.value, about: about || "", date: when.get() }); } } },
        h("div.fw-addline", null, text, h("button.btn.small.fw-addbtn", { type: "submit" }, "הוספה")), when.el);
      const done = about === null ? all.filter(n => n.done).slice(-20).reverse() : [];
      put(box, add, mine.length ? mine.map(line) : h("div.muted", null, about === null ? "אין פתקים להיום" : "אין פתקים"),
        later.length ? h("details.rd-fold", null, h("summary", null, `להמשך (${later.length})`), later.map(line)) : null,
        done.length ? h("details.rd-fold", null, h("summary", null, `טופלו (${done.length})`), done.map(line)) : null);
    };
    box.append(loading());
    fwMine().then(paint).catch(e => put(box, h("div.muted", null, e.message)));
    return box;
  }

  /** My notes are one tap away from every screen. */
  const fwDue = () => (FW.mine ? FW.mine.notes.filter(n => !FW.gone.has(n.id) && !n.done && (!n.date || n.date <= fwToday())) : []);
  function fwBadge() {
    const b = document.querySelector(".fw-fab b");
    if (b) { const n = fwDue().length; b.textContent = n || ""; b.classList.toggle("hidden", !n); }
  }
  function fwOpenNotes(changed) { fwSheet("הפתקים שלי", null, null, fwNotes(null, changed), "notes", "notes"); }
  function fwFab() {
    if (document.querySelector(".fw-fab")) return;
    const fab = h("button.fw-fab", { type: "button", "aria-label": "הפתקים שלי", title: "הפתקים שלי", on: { click: () => fwOpenNotes(() => { if (!$("#view-today").classList.contains("hidden")) loadToday(); }) } },
      fwIcon("note"), h("span", null, "הפתקים שלי"), h("b.hidden"));
    document.body.append(fab);
    fwFabDrag(fab);
    fwFabApply();
    fwMine().then(fwBadge).catch(() => {});
  }
  const FAB_KEY = "px_fab";
  function fwFabApply() {
    const fab = document.querySelector(".fw-fab");
    if (!fab) return;
    fab.classList.toggle("hidden", !uiOn("fab|notes"));
    fwFabPlace(fab);
  }
  /** Where the button was left: the side and the height, kept on this device only. */
  function fwFabPlace(fab) {
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(FAB_KEY) || "null"); } catch (e) { /* private mode */ }
    if (!pos || !fab.offsetWidth) { if (!pos) fab.style.top = fab.style.bottom = fab.style.left = fab.style.right = ""; return; }
    const vh = innerHeight, low = innerWidth <= 760 ? 74 : 12, nav = document.querySelector(".nav-fab:not(.hidden)");
    let top = Math.min(Math.max(8, pos.y * vh), vh - fab.offsetHeight - low);
    if (nav && nav.offsetWidth) {          // never on top of "תוכן המסך"
      const a = nav.getBoundingClientRect();
      if ((pos.side === "l") === (a.left < innerWidth / 2) && top < a.bottom && top + fab.offsetHeight > a.top) top = Math.max(8, a.top - fab.offsetHeight - 10);
    }
    fab.style.top = top + "px"; fab.style.bottom = "auto";
    fab.style.left = pos.side === "l" ? "12px" : "auto"; fab.style.right = pos.side === "l" ? "auto" : "12px";
  }
  function fwFabDrag(fab) {
    let st = null, moved = false;
    fab.addEventListener("pointerdown", e => { st = { x: e.clientX, y: e.clientY, r: fab.getBoundingClientRect(), on: false }; try { fab.setPointerCapture(e.pointerId); } catch (err) { /* the move is still followed */ } });
    fab.addEventListener("pointermove", e => {
      if (!st) return;
      if (!st.on && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 7) return;
      st.on = moved = true;
      fab.style.left = Math.min(Math.max(0, st.r.left + e.clientX - st.x), innerWidth - st.r.width) + "px"; fab.style.right = "auto";
      fab.style.top = Math.min(Math.max(0, st.r.top + e.clientY - st.y), innerHeight - st.r.height) + "px"; fab.style.bottom = "auto";
    });
    const up = () => {
      if (!st) return;
      const was = st.on; st = null;
      if (!was) return;
      const r = fab.getBoundingClientRect();
      try { localStorage.setItem(FAB_KEY, JSON.stringify({ side: r.left + r.width / 2 < innerWidth / 2 ? "l" : "r", y: r.top / innerHeight })); } catch (e) { /* private mode */ }
      fwFabPlace(fab);
    };
    fab.addEventListener("pointerup", up); fab.addEventListener("pointercancel", up);
    fab.addEventListener("click", e => { if (moved) { e.stopImmediatePropagation(); e.preventDefault(); moved = false; } }, true);
    window.addEventListener("resize", () => fwFabPlace(fab));
  }
  const FW_ICONS = {
    note: '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 12.5h4"/>',
    teacher: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.4-5.8 7-5.8s6.2 2 7 5.8"/>',
    cls: '<path d="M6 20V4h9v16M4 20h16M12 12.5v.01"/>',
  };
  function fwIcon(name) {
    const el = h("span.fw-ico");
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${FW_ICONS[name]}</svg>`;
    return el;
  }

  // ── students to follow ──
  const FW_RULES = [   // key, title, unit
    ["run", "ימי היעדרות ברצף", "ימים ומעלה"], ["tot", "ימי היעדרות בתקופה", "ימים ומעלה"], ["late", "איחורים", "ומעלה"], ["beh", "אירועי התנהגות", "ומעלה"], ["wd", "היעדרות באותו יום בשבוע", "פעמים ומעלה"],
  ];
  /** Who crossed a rule. events = the whole year; only the days inside the chosen period count (30 days unless chosen). */
  function fwFlag(events, lessons, R, [from, to] = [fwBack(29), fwToday()]) {
    // the hours of each class and day that have a report: a filled lesson, or any event written in it
    const reported = new Map();
    const note = (c, d, hr) => { const k = c + "|" + d; (reported.get(k) || reported.set(k, new Set()).get(k)).add(Number(hr)); };
    for (const l of lessons) if (l.ok) for (const c of plainCls(l.c).match(/[א-ת]'\s*\d+/g) || []) note(c, l.d, l.h);
    for (const e of events) note(e.c, e.d, e.h);
    const inside = events.filter(e => e.d >= from && e.d <= to), inWin = inside.filter(e => !(R.noJust && e.j && (e.t === "חיסור" || e.t === "איחור")));
    const schoolDays = [...new Set(inside.map(e => e.d))].sort();
    const out = [];
    for (const [, list] of rdGroup(inWin, e => e.s + "|" + e.c)) {
      const hours = new Map();
      for (const e of list) if (e.t === "חיסור") (hours.get(e.d) || hours.set(e.d, new Set()).get(e.d)).add(Number(e.h));
      const absent = new Set([...hours].filter(([d, s]) => {
        const all = reported.get(list[0].c + "|" + d);
        return all.size >= (R.dayMin || 2) && [...all].every(hr => s.has(hr));
      }).map(([d]) => d));
      const hits = [];
      let run = [], best = [];
      for (const d of schoolDays) { run = absent.has(d) ? [...run, d] : []; if (run.length >= best.length) best = run.length ? run : best; }
      if (best.length >= R.run) hits.push({ k: "run", n: best.length, text: `${best.length} ימים ברצף`, days: best });
      if (absent.size >= R.tot) hits.push({ k: "tot", n: absent.size, text: absent.size === 1 ? "יום היעדרות אחד" : `${absent.size} ימי היעדרות`, days: [...absent].sort() });
      const late = list.filter(e => e.t === "איחור");
      if (late.length >= R.late) hits.push({ k: "late", n: late.length, text: `${late.length} איחורים`, days: late.map(e => e.d) });
      const beh = list.filter(e => R.types.includes(e.t));
      if (beh.length >= R.beh) hits.push({ k: "beh", n: beh.length, text: `${beh.length} אירועי התנהגות`, days: beh.map(e => e.d) });
      const wd = rdGroup([...absent], d => dayName(d)).sort((a, b) => b[1].length - a[1].length)[0];
      if (wd && wd[1].length >= R.wd) hits.push({ k: "wd", n: wd[1].length, text: `${wd[1].length} פעמים ביום ${wd[0]}`, days: wd[1] });
      const on = hits.filter(x => !R.off.includes(x.k));
      if (on.length) out.push({ s: list[0].s, c: list[0].c, hits: on, last: on.flatMap(x => x.days).sort().pop() });
    }
    return out;
  }
  const fwState = { cls: "", kind: "", per: "month", from: null, to: null };
  async function loadFollow() {
    const out = $("#followOut");
    out.replaceChildren(loading("מרכז את אירועי התלמידים…"));
    try {
      const [mine, events] = await Promise.all([fwMine(), fwEvents()]);
      let lessons = [], asked = "";
      const read = async () => { const [a, b] = rdRange(fwState); lessons = (await rdGet("fill", a, b)).lessons; asked = a + b; };
      await read();
      const paint = () => {
        if (asked !== rdRange(fwState).join("")) { out.replaceChildren(loading("קורא את דוחות השיעור…")); read().then(paint).catch(e => toast(e.message, true)); return; }
        const R = FW.mine.rules, all = fwFlag(events, lessons, R, rdRange(fwState));
        const rows = all.filter(x => (!fwState.cls || x.c === fwState.cls) && (!fwState.kind || x.hits.some(h_ => h_.k === fwState.kind)));
        const save = patch => fwSet({ act: "rules", rules: { ...FW.mine.rules, ...patch } }).then(paint).catch(e => toast(e.message, true));
        const stepper = (k, title, lo, hi) => h("div.rd-stepper", null,
          h("button.rd-step", { type: "button", "aria-label": "הפחתה: " + title, on: { click: () => save({ [k]: Math.max(lo, R[k] - 1) }) } }, "−"),
          h("input.rd-num", { type: "number", inputmode: "numeric", min: lo, max: hi, value: R[k], "aria-label": title, on: { change: e => save({ [k]: +e.target.value || R[k] }) } }),
          h("button.rd-step", { type: "button", "aria-label": "הוספה: " + title, on: { click: () => save({ [k]: Math.min(hi, R[k] + 1) }) } }, "+"));
        const types = rdUniq(events, "t").filter(t => !["חיסור", "איחור", "חיזוק חיובי"].includes(t));
        const rules = h("details.rd-card.fw-rules", { open: FW.open || null, on: { toggle: e => { FW.open = e.target.open; } } },
          h("summary", null, h("h3", null, "כללים"), h("small", null, FW_RULES.filter(([k]) => !R.off.includes(k)).map(([k, t]) => `${t}: ${R[k]}`).join(" · "))),
          h("div.fw-rulegrid", null, FW_RULES.map(([k, title, unit]) => h("div.fw-rule" + "." + k + (R.off.includes(k) ? ".is-off" : ""), null,
            h("label.rd-switch", null, h("span", null, title), h("input", { type: "checkbox", role: "switch", checked: !R.off.includes(k), on: { change: e => save({ off: e.target.checked ? R.off.filter(x => x !== k) : [...R.off, k] }) } }), h("i")),
            h("div.fw-set", null, stepper(k, title, 1, k === "wd" ? 20 : k === "run" ? 30 : k === "tot" ? 100 : 50), h("span.rd-unit", null, unit))))),
          h("div.fw-rulegrid", null, h("div.fw-rule", null, h("span", null, "מה נחשב אירוע התנהגות"), h("div.fw-types", null, types.length ? types.map(t => h("button.chip" + (R.types.includes(t) ? ".on" : ""), { type: "button", "aria-pressed": String(R.types.includes(t)),
            on: { click: () => save({ types: R.types.includes(t) ? R.types.filter(x => x !== t) : [...R.types, t] }) } }, t)) : h("span.muted", null, "אין סוגים נוספים בנתונים"))),
          h("div.fw-rule", null, h("span", null, "יום היעדרות: חיסור בכל השיעורים שמולא עליהם דוח, ולפחות"), h("div.fw-set", null, stepper("dayMin", "מספר שיעורים שמולאו", 2, 10), h("span.rd-unit", null, "שיעורים"))),
          h("label.rd-switch.fw-rule", null, h("span", null, "לא לספור חיסורים ואיחורים מוצדקים"), h("input", { type: "checkbox", role: "switch", checked: R.noJust, on: { change: e => save({ noJust: e.target.checked }) } }), h("i"))));
        const select = (key, title, opts) => h("select.smx-sel.rd-sel" + (fwState[key] ? ".set" : ""), { "aria-label": title, on: { change: e => { fwState[key] = e.target.value; paint(); } } },
          h("option", { value: "" }, title), opts.map(([v, t]) => h("option", { value: v, selected: fwState[key] === v }, t)));
        const card = x => {
          const talks = FW.mine.talks.filter(t => t.s === x.s && t.c === x.c);
          const line = h("input", { type: "text", maxlength: 300, placeholder: "מה נעשה", required: true, "aria-label": "מה נעשה" });
          const talk = h("form.fw-add.hidden", { on: { submit: e => { e.preventDefault(); fwSet({ act: "talk", s: x.s, c: x.c, text: line.value }).then(paint).catch(er => toast(er.message, true)); } } },
            line, h("button.btn.small", { type: "submit" }, "שמירה"));
          return h("article.fw-pupil." + x.hits[0].k, null,
            h("header", null, h("button.fw-name", { type: "button", on: { click: () => rdStudent(events.filter(e => e.s === x.s && e.c === x.c)) } }, x.s), h("span.fw-cls", null, x.c)),
            h("div.fw-hits", null, x.hits.map(hit => h("span." + hit.k, { title: hit.days.map(dm).join(", ") }, hit.text))),
            h("small.muted", null, "אחרון: " + rdLong(x.last)),
            talks.length ? h("div.fw-talks", null, talks.slice(-3).reverse().map(t => h("div", null, `טיפול · ${rdShort(t.d)}${t.text ? " · " + t.text : ""}`))) : null,
            h("button.btn.ghost.small", { type: "button", on: { click: () => { talk.classList.toggle("hidden"); line.focus(); } } }, "רישום טיפול"), talk);
        };
        rows.sort((a, b) => b.hits.length - a.hits.length || rdHe(a.c, b.c) || rdHe(a.s, b.s));
        put(out, rdPeriod(fwState, paint), rules,
          h("div.rd-line", null, select("cls", "כל הכיתות", rdUniq(all, "c").map(c => [c, c])), select("kind", "כל הכללים", FW_RULES.map(([k, t]) => [k, t])), h("span.rd-span", null, `${rows.length} תלמידים`)),
          rows.length ? sortable("follow", rows, [["כללים", x => x.hits.length], ["כיתה", x => x.c], ["שם", x => x.s], ["אחרון", x => x.last]], list => h("div.fw-grid", null, list.map(card)), [0, -1])
            : h("div.empty-state", null, "אין תלמידים לפי הכללים שנקבעו"));
      };
      paint();
    } catch (err) { out.replaceChildren(h("div.empty-state", null, err.message, h("div", null, h("button.btn", { type: "button", on: { click: loadFollow } }, "ניסיון נוסף")))); }
  }

  // ── before a talk with a teacher ──
  /** A piece of a sheet that fills in when its own data arrives, so a slow report holds up only its own card.
      A failed read reaches draw() as { error }. */
  function fwLater(wait, draw, holder) {
    Promise.all(wait.map(p => p.catch(e => ({ error: e.message })))).then(got => { const node = draw(...got); if (node) holder.replaceWith(node); else holder.remove(); });
    return holder;
  }
  const fwCardWait = title => rdCard(title, null, loading());

  function fwTeacher(name, S = { per: "month" }) {
    const body = h("div");
    const [from, to] = rdRange(S);
    const whole = h("div", null, rdPeriod(S, () => { close(); fwTeacher(name, S); }), body);
    const close = fwSheet(name, "לפני שיחה", pxExportBtn(() => whole, name + " · לפני שיחה"), whole, "teacher", "teacherCard");
    const err = x => h("div.muted", null, x.error);
    // asked in this order on purpose: the bot reads Smart School one request at a time, so the quick reports go first
    const D = api(`/api/dashboard?from=${from}&to=${to}`), F = rdGet("fill", from, to), E = fwEvents().then(events => ({ events })), M = fwMine();
    const days = d => (d.days || []).filter(x => x.t === name).sort((a, b) => b.d.localeCompare(a.d));
    const les = f => (f.lessons || []).filter(x => x.t === name);
    const ev = e => (e.events || []).filter(x => x.u === name && x.d >= from && x.d <= to).sort((a, b) => b.d.localeCompare(a.d) || b.h - a.h);
    const kpi = (wait, title, value) => fwLater([wait], x => rdKpi(x.error ? "–" : value(x), title), rdKpi("…", title));
    const exams = exRecent("u", name, [from, to]);
    const T = rdGet("taught", from, to);
    put(body,
      h("div.rd-kpis", null, kpi(D, "ימי היעדרות", d => days(d).length),
        kpi(F, "מילוי יומנים", f => les(f).length ? rdPct(les(f).filter(x => x.ok).length, les(f).length) + "%" : "–"),
        kpi(F, "דוחות שלא מולאו", f => les(f).filter(x => !x.ok).length)),
      h("div.rd-grid", null,
        fwLater([D], d => rdCard("היעדרויות", String(days(d).length), d.error ? err(d) : days(d).length ? rdList(days(d).map(x => [rdLong(x.d), x.r || "ללא סיבה", x.k ? "יש אישור" : ""].filter(Boolean).join(" · "))) : h("div.muted", null, "אין")), fwCardWait("היעדרויות")),
        fwLater([F], f => { const miss = les(f).filter(x => !x.ok);
          return rdCard("דוחות שלא מולאו", String(miss.length), f.error ? err(f) : miss.length ? rdList(miss.slice().sort((a, b) => b.d.localeCompare(a.d) || a.h - b.h).map(x => `${rdLong(x.d)} · שעה ${x.h} · ${[plainCls(x.c), x.m].filter(Boolean).join(" · ")}`)) : h("div.muted", null, "אין"),
            f.canRemind && miss.length ? h("button.btn.ghost.small", { type: "button", on: { click: () => rdRemind(name, miss) } }, "שליחת תזכורת") : null); }, fwCardWait("דוחות שלא מולאו"))),
      fwLater([E], e => { const kinds = rdGroup(ev(e), x => x.t).sort((a, b) => b[1].length - a[1].length);
        return rdCard("אירועים בשיעורים", e.error ? null : String(ev(e).length), e.error ? err(e) : kinds.length ? rdList(kinds.map(([t, l]) => `${t}: ${l.length}`)) : h("div.muted", null, "לא נרשמו")); }, fwCardWait("אירועים בשיעורים")),
      fwLater([E], e => { const noted = ev(e).filter(x => x.note);
        return rdCard("הערות שנכתבו על אירועים", e.error ? null : String(noted.length), e.error ? err(e) : noted.length ? h("div.fw-scroll", null, rdList(noted.map(x => `${rdLong(x.d)} · ${x.s} · ${x.c} · ${x.t} · ${x.note}`))) : h("div.muted", null, "אין")); }, fwCardWait("הערות שנכתבו על אירועים")),
      exams,
      fwLater([T], t => { const taught = (t.lessons || []).filter(x => x.t === name).sort((a, b) => b.d.localeCompare(a.d) || b.h - a.h).slice(0, 10);
        return rdCard("מה לימד לאחרונה", null, t.error ? err(t) : taught.length ? rdList(taught.map(x => `${rdLong(x.d)} · ${[plainCls(x.c), x.m, x.topic].filter(Boolean).join(" · ")}`)) : h("div.muted", null, "אין דיווחים")); }, fwCardWait("מה לימד לאחרונה")),
      fwLater([M], m => { const sent = (m.sent || []).filter(x => x.t === name && x.d >= from && x.d <= to).reverse();
        return sent.length ? rdCard("תזכורות שנשלחו", String(sent.length), h("div.sn-list", null, sent.map(x => snRow({ ...x, T: x.t })))) : null; }, h("div")),
      null);
  }

  // ── a visit to a class ──
  function fwClass(cls, S = { per: "month" }) {
    const body = h("div");
    const [from, to] = rdRange(S);
    const close = fwSheet(cls, "כניסה לכיתה · לפני ביקור", pxExportBtn(() => body, "כיתה " + cls + " · כניסה לכיתה"), body, "cls", "classCard");
    const today = fwToday();
    const mine = x => plainCls(x.c) === cls;
    const err = x => h("div.muted", null, x.error);
    const F = rdGet("fill", today, today), E = fwEvents().then(events => ({ events }));
    const exams = exRecent("c", cls, [from, to]);
    const T = rdGet("taught", from, to);
    put(body,
      h("div.rd-grid", null,
        fwLater([F], f => { const now = (f.lessons || []).filter(mine).sort((a, b) => a.h - b.h);
          return rdCard("השיעורים היום", null, f.error ? err(f) : now.length ? rdList(now.map(x => `שעה ${x.h} · ${x.m} · ${x.t}${x.ok ? "" : " · לא דווח"}`)) : h("div.muted", null, "אין שיעורים בדוח של היום")); }, fwCardWait("השיעורים היום")),
        fwLater([E], e => { const away = rdGroup((e.events || []).filter(x => x.c === cls && x.d === today && (x.t === "חיסור" || x.t === "איחור")), x => x.s).sort((a, b) => rdHe(a[0], b[0]));
          return rdCard("חיסורים ואיחורים היום", "כפי שדווח עד עכשיו", e.error ? err(e) : away.length ? rdList(away.map(([s, l]) => `${s} · ${l.sort((a, b) => a.h - b.h).map(x => `${x.t} שעה ${x.h}`).join(", ")}`)) : h("div.muted", null, "לא דווחו")); }, fwCardWait("חיסורים ואיחורים היום"))),
      rdPeriod(S, () => { close(); fwClass(cls, S); }),
      exams,
      fwLater([T], t => { const subjects = rdGroup((t.lessons || []).filter(mine), x => x.m || "ללא מקצוע").sort((a, b) => rdHe(a[0], b[0]));
        return t.error ? err(t) : rdCard("מה נלמד", null, subjects.length ? subjects.map(([m, l]) => {
          l.sort((a, b) => b.d.localeCompare(a.d) || b.h - a.h);
          return h("details.rd-fold.fw-subj", null,
            h("summary", null, h("b", null, m), h("span", null, l[0].topic || "ללא נושא"), h("small", null, `${rdShort(l[0].d)} · ${l.length} שיעורים`)),
            h("div", null, l.map(x => h("div.fw-lesson", null,
              h("div.fw-date", null, h("b", null, rdShort(x.d)), h("small", null, `${dayName(x.d)} · ${dm(x.d)}`)),
              h("div", null, h("b", null, x.topic || "ללא נושא"), x.hw ? h("span.fw-hw", null, "שיעורי בית: " + x.hw) : null, h("small", null, [x.t, x.h ? `שעה ${x.h}` : ""].filter(Boolean).join(" · "))))))); }) : h("div.muted", null, "אין דיווחים")); }, fwCardWait("מה נלמד")),
      null);
  }
  const fwOpenBtn = (by, name) => by === "t" || by === "c" ? h("button.btn.ghost.small.fw-open", { type: "button", on: { click: e => { e.stopPropagation(); (by === "t" ? fwTeacher : fwClass)(name); } } }, by === "t" ? "לפני שיחה עם המורה" : "כניסה לכיתה") : null;

  // ── the morning note and the two tools, at the top of "היום" ──
  function fwMorning(T) {
    const names = [...new Set(T.days.map(x => x.t))].sort(rdHe), un = T.lessons.filter(x => !x.f).length, n = T.lessons.length;
    const tile = (cls, title, value, extra, open) => h((open ? "button" : "div") + ".fw-tile." + cls, open ? { type: "button", on: { click: open } } : null, h("span", null, title), h("b", null, value), extra);
    const banners = h("div.fw-banners");
    const banner = (cls, title, text) => banners.append(h("div.fw-banner." + cls, null, h("b", null, title), h("div", null, text)));
    api("/api/morning").then(r => {
      const c = r.school;
      if (c) banner("school", c.kind === "off" ? "חופש" : c.kind === "short" ? "יום מקוצר" : "בלוח היום", [c.title, c.kind === "short" && c.end ? `סיום ${c.end}` : ""].filter(Boolean).join(" · "));
      if (r.duty && r.duty.length) banner("duty", "תורנות חצר בלי תורן", r.duty.map(g => h("div", null, `${g.from} · ${g.missing.map(m => m.name + (m.place ? ` (${m.place})` : "")).join(", ")}`)));
    }).catch(() => {});
    const follow = tile("follow", "תלמידים למעקב", "…", null, () => showView("follow"));
    const notes = tile("notes", "פתקים להיום", "…", h("ul"), () => fwOpenNotes(paintNotes));
    function paintNotes() {
      const due = fwDue();
      notes.querySelector("b").textContent = due.length;
      put(notes.querySelector("ul"), due.slice(0, 3).map(x => h("li", null, x.text)));
    }
    fwMine().then(m => { paintNotes(); return Promise.all([fwEvents(), rdGet("fill", fwBack(29), fwToday())]).then(([events, F]) => { follow.querySelector("b").textContent = fwFlag(events, F.lessons, m.rules).length; }); })
      .catch(() => { follow.querySelector("b").textContent = "–"; });
    const tool = (cls, icon_, title, what, pickText, open, key) => {
      const pick = h("select.smx-sel.rd-sel", { "aria-label": title, disabled: true, on: { change: e => { const v = e.target.value; e.target.value = ""; if (v) open(v); } } }, h("option", { value: "" }, pickText));
      return { pick, el: h("section.fw-tool." + cls, null, h("header", null, fwIcon(icon_), h("div", null, h("h3", null, title), h("small", null, what)), fwHelpBtn(key)), pick) };
    };
    const tt = tool("teacher", "teacher", "לפני שיחה עם מורה", "היעדרויות, יומנים ומה לימד, בעמוד אחד", "בחירת מורה…", fwTeacher, "teacherCard");
    const tc = tool("cls", "cls", "כניסה לכיתה", "השיעורים היום, מי חסר ומה נלמד לאחרונה", "בחירת כיתה…", fwClass, "classCard");
    rdGet("fill", fwBack(29), fwToday()).then(F => {
      for (const [el, list] of [[tt.pick, rdUniq(F.lessons, "t")], [tc.pick, rdUniq(F.lessons.map(x => ({ c: plainCls(x.c) })), "c")]]) { el.append(...list.map(v => h("option", { value: v }, v))); el.disabled = false; }
    }).catch(() => {});
    return { tools: h("div.fw-tools", null, tt.el, tc.el), hero:
      h("section.fw-hero", null,
        h("header", null, h("div", null, h("h3", null, "סקירת בוקר"), h("small", null, rdLong(fwToday()))), fwHelpBtn("morning")),
        banners,
        h("div.fw-tiles", null,
          tile("away" + (names.length ? " has" : ""), "מורים נעדרים", names.length),
          tile("open" + (un ? " has" : ""), "שיעורים בלי ממלא מקום", un, h("small", null, `מתוך ${n} בלי המורה`)),
          follow, notes)) };
  }
  // ── tests that already happened, inside "שיעורים" ──
  RD.exams = { per: "year", from: null, to: null, f: {}, by: "x", q: "", sort: null };
  RD_HOME.exams = "#gradesOut";
  const EX_LOW = 55;
  let exOn = false;
  const exAll = () => rdGet("tests", rdYearStart(), pxIso(new Date())).then(D => D.grades.map(x => ({ ...x, c: plainCls(x.c), T: x.u, t: x.s })));
  const exNums = list => list.map(x => Number(x.g)).filter(n => !Number.isNaN(n));
  const exAvg = list => { const n = exNums(list); return n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null; };
  const exLow = list => exNums(list).filter(n => n < EX_LOW).length;
  const exKey = x => [x.c, x.m, x.u, x.n, x.d].join("|");
  const exTests = list => rdGroup(list, exKey).map(([, l]) => ({ ...l[0], l, count: l.length, avg: exAvg(l), low: exLow(l) }));
  const exGrade = g => h("b.ex-g" + (Number(g) < EX_LOW ? ".low" : ""), null, g);

  /** The switch at the head of "שיעורים": what was taught, or the tests. */
  function exTabs() {
    const view = $("#view-taught"), out = $("#taughtOut");
    const gradesOut = h("div.hidden", { id: "gradesOut" });
    const seg = h("div.seg.ex-switch", { role: "group", "aria-label": "מה להציג" });
    const paint = () => {
      put(seg, [[false, "מה נלמד"], [true, "מבחנים"]].map(([v, t]) => h("button" + (exOn === v ? ".on" : ""), { type: "button", "aria-pressed": String(exOn === v), on: { click: () => { exOn = v; paint(); if (v) loadGrades(); } } }, t)));
      out.classList.toggle("hidden", exOn); gradesOut.classList.toggle("hidden", !exOn);
    };
    paint();
    view.insertBefore(seg, out);
    view.append(gradesOut);
  }

  /** One test: every pupil and the grade. */
  function exOpen(t) {
    fwSheet(t.n || t.k, `${rdLong(t.d)} · ${t.c} · ${t.m} · ${t.u} · ${t.k}${t.w ? ` ${t.w}%` : ""}`, null, h("div", null,
      h("div.rd-kpis", null, rdKpi(t.count, "ציונים"), rdKpi(t.avg ?? "–", "ממוצע"), rdKpi(t.low, `מתחת ל־${EX_LOW}`, null, t.low ? "bad" : "")),
      rdCard("ציונים", null, sortable("ex-one", t.l, [["שם", x => x.s], ["ציון", x => Number(x.g) || 0]], list => h("div.ex-rows", null, list.map(x => h("div", null, h("span", null, x.s), exGrade(x.g)))), [0, 1]))), "exam");
  }
  /** One pupil: every test of the rows on screen. */
  function exPupil(p) {
    fwSheet(p.s, `${p.c} · ${p.count} מבחנים`, null, h("div", null,
      h("div.rd-kpis", null, rdKpi(p.count, "מבחנים"), rdKpi(p.avg ?? "–", "ממוצע"), rdKpi(p.low, `מתחת ל־${EX_LOW}`, null, p.low ? "bad" : "")),
      rdCard("המבחנים", null, sortable("ex-pupil", p.l, [["תאריך", x => x.d], ["מקצוע", x => x.m], ["ציון", x => Number(x.g) || 0]],
        list => h("div.ex-rows", null, list.map(x => h("div", null, h("span", null, `${rdShort(x.d)} · ${x.m} · ${x.n || x.k}`), exGrade(x.g)))), [0, -1]))), "exam");
  }
  /** The last tests of one teacher or one class, for the two cards. */
  function exRecent(field, name, [a, b]) {
    const box = h("div", null, loading("קורא ציונים…"));
    exAll().then(all => {
      const list = exTests(all.filter(x => x[field] === name && x.d >= a && x.d <= b)).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 8);
      put(box, list.length ? h("div.ex-rows", null, list.map(t => h("button", { type: "button", on: { click: () => exOpen(t) } },
        h("span", null, `${rdShort(t.d)} · ${field === "u" ? t.c : t.u} · ${t.m} · ${t.n || t.k}`), h("small", null, `ממוצע ${t.avg ?? "–"}`)))) : h("div.muted", null, "אין מבחנים"));
    }).catch(e => put(box, h("div.muted", null, e.message)));
    return rdCard("מבחנים", null, box);
  }

  function loadGrades() {
    const load = ([a, b]) => exAll().then(all => ({ grades: all.filter(x => x.d >= a && x.d <= b) }));
    rdScreen("exams", "קורא ציונים מסמארט סקול, כיתה אחר כיתה…", load, (D, redraw, reload) => {
      const S = RD.exams;
      const rows = D.grades.filter(x => rdMatch(S, x));
      const tests = exTests(rows).sort((x, y) => y.d.localeCompare(x.d) || rdHe(x.c, y.c));
      const pupils = rdGroup(rows, x => x.s + "|" + x.c).map(([, l]) => ({ s: l[0].s, c: l[0].c, l, count: l.length, avg: exAvg(l), low: exLow(l) })).sort((x, y) => rdHe(x.c, y.c) || rdHe(x.s, y.s));
      const count = (key, id, name) => rdBars(rdGroup(tests, x => x[key] || "ללא שיוך").map(([label, l]) => ({ label, value: l.length })), { id, name, num: "מבחנים", start: [1, -1],
        cur: rdVal(S, key === "u" ? "T" : key), onPick: v => { rdSet(S, key === "u" ? "T" : key, v); redraw(); } });
      const num = (t, get) => ({ t, num: true, get: r => get(r) ?? -1, show: r => String(get(r) ?? "–") });
      const byTest = [{ t: "תאריך", get: r => r.d, show: r => `${rdShort(r.d)} · ${dm(r.d)}` }, { t: "כיתה", get: r => r.c }, { t: "מקצוע", get: r => r.m }, { t: "מורה", get: r => r.u },
        { t: "שם המבחן", get: r => r.n || r.k }, num("ציונים", r => r.count), num("ממוצע", r => r.avg), num(`מתחת ל־${EX_LOW}`, r => r.low)];
      const byPupil = [{ t: "תלמיד", get: r => r.s }, { t: "כיתה", get: r => r.c }, num("מבחנים", r => r.count), num("ממוצע", r => r.avg), num(`מתחת ל־${EX_LOW}`, r => r.low)];
      return [
        rdBar("exams", RD_SPAN, [["c", "כל הכיתות"], ["T", "כל המורים"], ["m", "כל המקצועות"], ["k", "כל הסוגים"]], D.grades, redraw, reload,
          () => rows.map(x => ({ "תאריך": x.d, "כיתה": x.c, "תלמיד": x.s, "מקצוע": x.m, "מורה": x.u, "סוג": x.k, "שם המבחן": x.n, "ציון": x.g }))),
        h("div.rd-kpis", null, rdKpi(tests.length, "מבחנים"), rdKpi(pupils.length, "תלמידים"), rdKpi(exAvg(rows) ?? "–", "ממוצע"), rdKpi(exLow(rows), `ציונים מתחת ל־${EX_LOW}`)),
        h("div.rd-grid", null, rdCard("מבחנים לפי כיתה", "לחיצה מסננת", count("c", "ex-cls", "כיתה")), rdCard("מבחנים לפי מורה", "לחיצה מסננת", count("u", "ex-tea", "מורה"))),
        rdCard("פירוט", rdChips([["x", "לפי מבחן"], ["s", "לפי תלמיד"]], S.by, k => { S.by = k; S.sort = null; redraw(); }),
          S.by === "x" ? rdTable(S, byTest, tests, null, redraw, exOpen) : rdTable(S, byPupil, pupils, null, redraw, exPupil)),
      ];
    });
  }
  // ── moving inside a long screen: a fixed row of buttons on a computer, a drawer of tiles on a phone ──
  const NAV_VIEWS = ["dash", "sum", "fill", "att"];
  const NAV_ICONS = {
    num: '<path d="M10 4L8 20M16 4l-2 16M4.5 9h16M3.5 15h16"/>',
    time: '<path d="M5 20v-7M10 20V6M15 20v-10M20 20V9"/>',
    pie: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12l6 6"/>',
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    people: '<circle cx="9" cy="8" r="3.4"/><path d="M3 20c.7-3.6 3-5.4 6-5.4s5.3 1.8 6 5.4M16 5.5a3 3 0 0 1 0 5.5M18 15c1.7.8 2.7 2.4 3 5"/>',
  };
  const navIcon = t => /מספרים/.test(t) ? "num" : /זמן|שבוע|יום/.test(t) && !/סוג/.test(t) ? "time" : /סיבה|סוג/.test(t) ? "pie" : /מתי|שעה/.test(t) ? "grid" : /מי |תלמיד/.test(t) ? "people" : "list";
  const navSvg = t => { const s = h("span.nav-ico"); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICONS[navIcon(t)]}</svg>`; return s; };
  /** The parts of one screen that are on show now: [{t, num, el}]. */
  function navParts(view) {
    return [...view.querySelectorAll(".sm-stats, .rd-kpis, .sm-card, .rd-card")].filter(el => !el.classList.contains("hidden")).map(el => {
      if (el.matches(".sm-stats, .rd-kpis")) {
        const first = el.firstElementChild;
        return { t: "מספרים", num: first ? `${first.querySelector("b")?.textContent || ""} ${first.querySelector("span")?.textContent || ""}` : "", el };
      }
      const t = (el.querySelector("h3")?.textContent || "").replace(/\s*\(.*\)\s*$/, "").trim();
      const rows = el.querySelectorAll(".rd-bar-row, .rd-table tbody tr:not(.rd-detail)").length;
      return { t, num: el.dataset.nav || (rows ? `${rows} שורות` : ""), el };
    }).filter(p => p.t);
  }
  const navGo = (view, title) => { const p = navParts(view).find(x => x.t === title); if (p) { const d = p.el.closest("details:not([open])"); if (d) d.open = true; p.el.scrollIntoView({ behavior: "smooth", block: "start" }); } };
  let navSheet = null;
  const navClose = () => { if (navSheet) { navSheet.remove(); navSheet = null; } };
  function navOpen(view) {
    navClose();
    const shut = h("button.btn.ghost.small", { type: "button", on: { click: navClose } }, "סגירה");
    navSheet = h("div.nav-veil", { on: { click: e => { if (e.target === navSheet) navClose(); } } },
      h("div.nav-sheet", { role: "dialog", "aria-modal": "true", "aria-label": "תוכן המסך" },
        h("header", null, h("h2", null, "תוכן המסך"), shut),
        h("div.nav-tiles", null, navParts(view).map((p, i) => h("button.nav-tile.c" + (i % 6), { type: "button", on: { click: () => { navClose(); navGo(view, p.t); } } },
          navSvg(p.t), h("b", null, p.t), p.num ? h("small", null, p.num) : null)))));
    document.body.append(navSheet);
    shut.focus();
  }
  const navFab = h("button.nav-fab.hidden", { type: "button", on: { click: () => { const v = navView(); if (v) navOpen(v); } } });
  navFab.setAttribute("aria-label", "תוכן המסך");
  navFab.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICONS.grid}</svg><span>תוכן המסך</span>`;
  const navView = () => NAV_VIEWS.map(v => $("#view-" + v)).find(v => v && !v.classList.contains("hidden"));
  function navMark() {
    const view = navView(), row = view && view.querySelector(".nav-row");
    if (!row) return;
    const parts = navParts(view);
    let at = parts[0]?.t;
    for (const p of parts) if (p.el.getBoundingClientRect().top < 190) at = p.t;
    row.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.t === at));
  }
  function pxNav() {
    const view = navView(), parts = view ? navParts(view) : [];
    navFab.classList.toggle("hidden", parts.length < 3);
    if (!view) return;
    const sig = parts.map(p => p.t).join("|");
    let row = view.querySelector(".nav-row");
    if (row && row.dataset.sig === sig) return;
    if (!row) { row = h("nav.nav-row", { "aria-label": "תוכן המסך" }); const out = view.querySelector("[id$='Out']"); if (!out) return; out.before(row); }
    row.dataset.sig = sig;
    row.classList.toggle("hidden", parts.length < 3);
    row.replaceChildren(...parts.map(p => h("button", { type: "button", "data-t": p.t, on: { click: () => navGo(view, p.t) } }, navSvg(p.t), p.t)));
    navMark();
  }
  function pxNavStart() {
    document.body.append(navFab);
    const main = $("#view-dash").parentElement;
    let wait;
    const later = () => { clearTimeout(wait); wait = setTimeout(pxNav, 60); };
    new MutationObserver(later).observe(main, { childList: true, subtree: true });
    const tabs = new MutationObserver(() => { navClose(); later(); });
    main.querySelectorAll(":scope > .view").forEach(v => tabs.observe(v, { attributes: true, attributeFilter: ["class"] }));
    window.addEventListener("scroll", navMark, { passive: true });
    let lastY = scrollY, calm = 0;       // the button shrinks while the screen is scrolled down, and comes back when it stops
    window.addEventListener("scroll", () => { if (scrollY > lastY + 4) navFab.classList.add("away"); lastY = scrollY; clearTimeout(calm); calm = setTimeout(() => navFab.classList.remove("away"), 700); }, { passive: true });
    document.addEventListener("keydown", e => { if (e.key === "Escape") navClose(); });
  }
  // ── windows on a phone: pull down or scroll the background to close, an "×" in every title ──
  const PX_OVERLAYS = ".rd-modal, .nav-veil, .smx-veil";
  const pxPhone = () => window.matchMedia("(max-width: 760px)").matches;
  const pxShutOf = ov => [...ov.querySelectorAll("button")].find(b => /^(סגירה|סגור)$/.test(b.textContent.trim()));
  function pxCloseOverlay(ov) { const b = pxShutOf(ov); if (b) b.click(); else ov.remove(); }
  function pxMarkOverlay(ov) {
    if (!pxPhone() || ov.dataset.pxX) return;
    const head = ov.querySelector("header");
    if (!head) return;
    ov.dataset.pxX = "1";
    const shut = pxShutOf(ov);
    if (shut) shut.classList.add("px-shut");
    head.prepend(h("button.px-x", { type: "button", "aria-label": "סגירה", on: { click: () => pxCloseOverlay(ov) } }, "×"));
  }
  /** Which element scrolls under the finger, from the touched one up to the window itself. */
  function pxScrolled(el, ov) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.scrollTop > 0) return true;
      if (n === ov) break;
    }
    return false;
  }
  function pxSheetsStart() {
    let g = null;
    const reset = sheet => { if (sheet) { sheet.style.transition = "transform .18s"; sheet.style.transform = ""; } };
    document.addEventListener("touchstart", e => {
      g = null;
      if (!pxPhone() || e.touches.length !== 1) return;
      const ov = e.target.closest && e.target.closest(PX_OVERLAYS);
      if (!ov || e.target.closest("input, textarea, select, .dp-pop")) return;
      const sheet = ov.firstElementChild, t = e.touches[0];
      g = { ov, sheet, y: t.clientY, x: t.clientX, inSheet: !!sheet && sheet.contains(e.target), top: !pxScrolled(e.target, ov), drag: false, dy: 0, t: Date.now() };
    }, { passive: true });
    document.addEventListener("touchmove", e => {
      if (!g) return;
      const t = e.touches[0], dy = t.clientY - g.y, dx = t.clientX - g.x;
      if (!g.inSheet) { if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { const ov = g.ov; g = null; pxCloseOverlay(ov); } return; }
      if (!g.drag && g.top && dy > 10 && dy > Math.abs(dx) * 1.4) g.drag = true;
      if (!g.drag) { if (dy < -4) g = null; return; }
      e.preventDefault();
      g.dy = Math.max(0, dy);
      g.sheet.style.transition = "none";
      g.sheet.style.transform = `translateY(${g.dy}px)`;
    }, { passive: false });
    const end = () => {
      if (!g) return;
      const { ov, sheet, dy, drag, t } = g; g = null;
      if (drag && (dy > 110 || (dy > 50 && Date.now() - t < 220))) {
        sheet.style.transition = "transform .16s"; sheet.style.transform = "translateY(100%)";
        setTimeout(() => pxCloseOverlay(ov), 140);
      } else if (drag) reset(sheet);
    };
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
    new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches && n.matches(PX_OVERLAYS)) pxMarkOverlay(n); }).observe(document.body, { childList: true });
  }

  // ── a deletion that can be taken back for a few seconds, instead of the browser's own question ──
  function pxUndo(text, commit, restore) {
    let box = document.querySelector(".px-undos");
    if (!box) { box = h("div.px-undos"); document.body.append(box); }
    let done = false, timer = 0;
    const bar = h("div.px-undo", { role: "status" }, h("span", null, text), h("button", { type: "button", on: { click: () => { if (done) return; finish(); restore(); } } }, "ביטול"));
    const finish = () => { done = true; clearTimeout(timer); window.removeEventListener("pagehide", now); bar.remove(); };
    const now = () => { if (done) return; finish(); commit(); };
    timer = setTimeout(now, 6000);
    window.addEventListener("pagehide", now);
    box.append(bar);
  }

  /** A yes/no question before something is deleted. */
  function pxConfirm(text, yes, label) {
    const prev = document.activeElement;
    const close = () => { box.remove(); document.removeEventListener("keydown", key, true); if (prev && prev.focus) prev.focus(); };
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    const no = h("button.btn.ghost.small", { type: "button", on: { click: close } }, "לא");
    const ok = h("button.btn.small.px-danger", { type: "button", on: { click: () => { close(); yes(); } } }, label || "כן, למחוק");
    const box = h("div.px-ask", { role: "alertdialog", "aria-modal": "true", "aria-label": text, on: { click: e => { if (e.target === box) close(); } } },
      h("div.px-ask-card", null, h("p", null, text), h("div.px-ask-btns", null, ok, no)));
    document.body.append(box);
    document.addEventListener("keydown", key, true);
    no.focus();
  }

  // ── export of a card sheet: Excel or Word ──
  const pxText = el => el.textContent.replace(/\s+/g, " ").trim();
  /** What the sheet shows, as plain tables: {title, sub, kpis: [[name, value]], cards: [{title, note, rows: [[cell]]}]}. */
  function pxCollect(root, title) {
    const cards = [];
    for (const card of root.querySelectorAll(".rd-card")) {
      const t = pxText(card.querySelector("h3") || card), note = card.querySelector("header small");
      const rows = [];
      for (const el of card.querySelectorAll(".rd-list > div, .ex-rows button, details.rd-fold, :scope > .muted, :scope > div > .muted")) {
        if (el.matches("details")) {
          rows.push([...el.querySelector("summary").children].map(pxText).filter(Boolean));
          for (const l of el.querySelectorAll(".fw-lesson")) rows.push([pxText(l.querySelector(".fw-date")), ...[...l.lastElementChild.children].map(pxText)].filter(Boolean));
        } else if (el.matches(".ex-rows button")) rows.push([...pxText(el.querySelector("span")).split(" · "), pxText(el.querySelector("small"))].filter(Boolean));
        else rows.push(pxText(el).split(" · ").filter(Boolean));
      }
      cards.push({ title: t, note: note ? pxText(note) : "", rows: rows.filter(r => r.length) });
    }
    const kpis = [...root.querySelectorAll(".rd-kpi")].map(k => [pxText(k.querySelector("span")), pxText(k.querySelector("b"))]);
    const span = root.querySelector(".rd-period .rd-span");
    return { title, sub: span ? pxText(span) : "", kpis, cards };
  }

  /** A zip with nothing compressed: enough for the two office formats. */
  const PX_CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function pxCrc(bytes) { let c = 0xffffffff; for (const b of bytes) c = PX_CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function pxZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let at = 0;
    const u16 = v => [v & 255, (v >> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const [name, text] of Object.entries(files)) {
      const nm = enc.encode(name), data = enc.encode(text), crc = pxCrc(data);
      const head = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0)];
      parts.push(new Uint8Array(head), nm, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at)]), nm);
      at += head.length + nm.length + data.length;
    }
    const size = central.reduce((s, p) => s + p.length, 0), n = Object.keys(files).length;
    parts.push(...central, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(n), ...u16(n), ...u32(size), ...u32(at), ...u16(0)]));
    return new Blob(parts);
  }
  const pxXml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const pxCol = i => { let s = ""; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

  function pxXlsx(D) {
    const used = new Set();
    const sheetName = (t, i) => { let n = (t || "גיליון " + i).replace(/[\[\]:*?\/\\]/g, " ").trim().slice(0, 28) || "גיליון " + i; while (used.has(n)) n = n.slice(0, 26) + " " + (used.size + 1); used.add(n); return n; };
    const sheets = [{ name: sheetName("סיכום", 1), rows: [[{ t: D.title, b: 1 }], D.sub ? [D.sub] : [], [], ...D.kpis.map(([a, b]) => [a, b])] },
      ...D.cards.map((c, i) => ({ name: sheetName(c.title, i + 2), rows: [[{ t: c.title, b: 1 }, c.note], [], ...(c.rows.length ? c.rows : [["אין"]])] }))];
    const sheetXml = rows => {
      const width = [];
      rows.forEach(r => r.forEach((c, i) => { const len = String(c && c.t !== undefined ? c.t : c).length; width[i] = Math.min(60, Math.max(width[i] || 8, len + 2)); }));
      const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c, ci) => {
        const v = c && c.t !== undefined ? c.t : c, ref = pxCol(ci) + (ri + 1), bold = c && c.b ? ' s="1"' : "";
        if (v === "" || v === null || v === undefined) return "";
        return /^\d{1,9}$/.test(String(v)) ? `<c r="${ref}"${bold}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${bold}><is><t xml:space="preserve">${pxXml(v)}</t></is></c>`;
      }).join("") + "</row>").join("");
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${body}</sheetData></worksheet>`;
    };
    const files = {
      "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${pxXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    };
    sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s.rows); });
    return pxZip(files);
  }

  function pxDocx(D) {
    const run = (t, o = "") => `<w:r><w:rPr><w:rtl/>${o}</w:rPr><w:t xml:space="preserve">${pxXml(t)}</w:t></w:r>`;
    const para = (t, style, extra = "") => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}<w:bidi/>${extra}</w:pPr>${t ? run(t) : ""}</w:p>`;
    const table = rows => {
      const cols = Math.max(1, ...rows.map(r => r.length)), w = Math.floor(9600 / cols);
      const cell = (t, shade) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2FB"/>' : ""}</w:tcPr><w:p><w:pPr><w:bidi/></w:pPr>${t ? run(t, shade ? "<w:b/><w:bCs/>" : "") : ""}</w:p></w:tc>`;
      const border = ["top", "left", "bottom", "right", "insideH", "insideV"].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFC7D9"/>`).join("");
      return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:bidiVisual/><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows.map((r, ri) => `<w:tr>${Array.from({ length: cols }, (_, i) => cell(r[i] || "", false)).join("")}</w:tr>`).join("")}</w:tbl>${para("")}`;
    };
    let body = para(D.title, "Title") + (D.sub ? para(D.sub, "Subtitle") : "");
    if (D.kpis.length) body += table(D.kpis);
    for (const c of D.cards) { body += para(c.title + (c.note ? " · " + c.note : ""), "Heading2"); body += c.rows.length ? table(c.rows) : para("אין"); }
    const style = (id, name, size, color, bold) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr>${bold ? "<w:b/><w:bCs/>" : ""}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
    const files = {
      "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
      "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      "word/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="he-IL" w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="80"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style("Title", "Title", 40, "1F3B8F", 1)}${style("Subtitle", "Subtitle", 24, "5B6684", 0)}${style("Heading2", "heading 2", 28, "1F3B8F", 1)}</w:styles>`,
      "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`,
    };
    return pxZip(files);
  }

  const pxHtml = D => {
    const t = rows => `<table border="1" cellpadding="5" style="border-collapse:collapse;border-color:#bfc7d9;direction:rtl">${rows.map(r => `<tr>${r.map(c => `<td>${pxXml(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    return `<div dir="rtl"><h1>${pxXml(D.title)}</h1>${D.sub ? `<p>${pxXml(D.sub)}</p>` : ""}${D.kpis.length ? t(D.kpis) : ""}${D.cards.map(c => `<h2>${pxXml(c.title)}${c.note ? " · " + pxXml(c.note) : ""}</h2>${c.rows.length ? t(c.rows) : "<p>אין</p>"}`).join("")}</div>`;
  };
  const pxPlain = D => [D.title, D.sub, "", ...D.kpis.map(k => k.join(": ")), ...D.cards.flatMap(c => ["", c.title + (c.note ? " · " + c.note : ""), ...c.rows.map(r => r.join("\t"))])].join("\n");

  function pxSave(blob, name) {
    const a = h("a", { href: URL.createObjectURL(blob), download: name.replace(/[\\/:*?"<>|]/g, " ").trim() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /** The "ייצוא" button of a card sheet. root() = the element holding what the sheet shows. */
  function pxExportBtn(root, title) {
    const menu = h("div.px-menu.hidden", { role: "menu" });
    const wrap = h("span.px-exp");
    const shut = e => { if (!wrap.contains(e.target)) { menu.classList.add("hidden"); document.removeEventListener("click", shut, true); } };
    const open = () => {
      if (root().querySelector(".loading")) { toast("הנתונים עוד נטענים. אפשר לנסות שוב בעוד רגע", true); return; }
      menu.classList.toggle("hidden");
      if (!menu.classList.contains("hidden")) document.addEventListener("click", shut, true);
    };
    const item = (text, fn) => h("button", { type: "button", role: "menuitem", on: { click: async () => { try { await fn(pxCollect(root(), title)); } catch (e) { toast("הייצוא לא הצליח", true); } } } }, text);
    const name = D => `${D.title}${D.sub ? " · " + D.sub : ""}`.replace(/[\/\\:*?"<>|]/g, " ");
    menu.append(
      item("אקסל", D => { pxSave(pxXlsx(D), name(D) + ".xlsx"); menu.classList.add("hidden"); }),
      item("וורד", D => { pxSave(pxDocx(D), name(D) + ".docx"); menu.classList.add("hidden"); }));
    wrap.append(h("button.btn.ghost.small", { type: "button", "aria-haspopup": "menu", on: { click: open } }, "ייצוא"), menu);
    return wrap;
  }

  window.PX_LOAD = async () => { const P = await pxPrefs(); sm.pct = P.studentPct; window.PX_N = P.studentEvents; };
  let pxT;
  window.PX_SAVE_PCT = v => { clearTimeout(pxT); pxT = setTimeout(() => { if (PX.prefs) { PX.prefs.studentPct = v; api("/api/prefs", { method: "POST", body: { prefs: PX.prefs } }).catch(() => {}); } }, 600); };
  pxTabs();
  db.range = db.def = "week";       // ניהולית opens the overview on the current week (פארית keeps the whole year)
  document.querySelector('.tab[data-view="dash"]').addEventListener("click", () => { if (db.focus) { db.leave(); loadDash(); } });
  (async () => {
    if (tg) { tg.ready(); tg.expand(); }
    applyTheme(themeMode());
    try {
      const a = await api("/api/auth");
      if (a.ok) start(); else showLogin();
    } catch (e) { showLogin(); }
  })();
})();
