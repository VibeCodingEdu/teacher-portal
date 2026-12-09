/* דיווח היעדרות: the teachers' personal page.
   Talks only to the absence sheet's Apps Script (config.js). The teacher's
   ID number is checked there and never stored here. ?demo=1 shows sample data. */
(() => {
  "use strict";
  const CFG = window.PORTAL_CONFIG || {};
  const DEMO = new URLSearchParams(location.search).has("demo");
  const $ = s => document.querySelector(s);
  const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
  const REASONS = ["מחלה", "מחלת ילד", "אחר"];

  // ── small helpers ────────────────────────────────────────────────────
  function h(tag, attrs, ...kids) {
    const [name, ...cls] = tag.split(".");
    const el = document.createElement(name || "div");
    if (cls.length) el.className = cls.join(" ");
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "class") el.className += " " + v;
      else if (k === "value") el.value = v;
      else if (k === "disabled") el.disabled = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  /** Like el.replaceChildren, but empty items (null/false) are skipped, not shown as "null". */
  function put(el, ...kids) {
    el.replaceChildren(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
    return el;
  }
  const z = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => iso(new Date());
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayName = s => DAYS[parseISO(s).getDay()];
  const dm = s => { const d = parseISO(s); return `${d.getDate()}.${d.getMonth() + 1}`; };
  function nextSchoolDay(s) { let d = s; while (parseISO(d).getDay() === 6) d = addDays(d, 1); return d; }
  function hoursText(a, b) { return a === 1 && b === 10 ? "יום מלא" : a === b ? `שעה ${a}` : `שעות ${a}–${b}`; }

  function gematria(n) {
    if (n >= 1000) n %= 1000;
    const H = [[400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"], [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"],
      [40, "מ"], [30, "ל"], [20, "כ"], [10, "י"], [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"], [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"]];
    let o = ""; for (const [v, c] of H) while (n >= v) { o += c; n -= v; }
    o = o.replace("יה", "טו").replace("יו", "טז");
    return o.length > 1 ? o.slice(0, -1) + "״" + o.slice(-1) : o + "׳";
  }
  /** A slip's date: the Hebrew date leads ("ראשון, כ״א בחשוון – שני כ״ב"); the civil date goes small in the line below. */
  function slipDate(x, d1, hp, range) {
    if (!hp) return [`${dayName(x.from)}, `, h("span.num", null, d1.getDate()), ` ב${MONTHS[d1.getMonth()]}`, range ? ` – ${dayName(x.to)} ${dm(x.to)}` : ""];
    const h2 = range ? heb(parseISO(x.to)) : null;
    return [`${dayName(x.from)}, `, h("span.num", null, hp.day), ` ב${hp.month}`, range ? ` – ${dayName(x.to)} ${h2 ? h2.day : dm(x.to)}` : ""];
  }
  function heb(d) {
    try {
      const p = new Intl.DateTimeFormat("he-u-ca-hebrew-nu-latn", { day: "numeric", month: "long", year: "numeric" }).formatToParts(d);
      const g = t => (p.find(x => x.type === t) || {}).value;
      return { day: gematria(+g("day")), month: g("month"), year: gematria(+g("year")) };
    } catch (e) { return null; }
  }

  let toastT;
  function toast(msg, bad = false) {
    const t = $("#toast"); t.textContent = msg; t.className = "toast" + (bad ? " bad" : "");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), bad ? 6000 : 3200);
  }
  // ── the look: light or dark. The first visit follows the phone; the button switches between the two ──
  const THEME_LABEL = { light: "מצב בהיר (לחיצה: כהה)", dark: "מצב כהה (לחיצה: בהיר)" };
  const THEME_PATH = { light: '<circle class="f" cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>', dark: '<path class="f" d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/><path d="M17 3.4v2.8M15.6 4.8h2.8"/>' };
  const sysDark = () => !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  function themeMode() { try { const t = localStorage.getItem("diaryTheme"); return t === "light" || t === "dark" ? t : "auto"; } catch (e) { return "auto"; } }
  const shownTheme = mode => mode === "light" || mode === "dark" ? mode : (sysDark() ? "dark" : "light");
  function themeIcon(btn, shown) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.innerHTML = THEME_PATH[shown];
    btn.replaceChildren(svg); btn.setAttribute("aria-label", THEME_LABEL[shown]); btn.title = THEME_LABEL[shown];
  }
  function applyTheme(mode) {
    const root = document.documentElement;
    if (mode === "light" || mode === "dark") root.dataset.theme = mode; else delete root.dataset.theme;
    const btn = $("#themeBtn");
    if (btn) themeIcon(btn, shownTheme(mode));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(document.body).backgroundColor);
    const fr = document.querySelector("iframe.dy-frame");       // the embedded diary follows at once
    if (fr && fr.contentWindow) { try { fr.contentWindow.postMessage({ theme: mode }, location.origin); } catch (e) { /* not ready */ } }
  }
  $("#themeBtn").addEventListener("click", () => {
    const next = shownTheme(themeMode()) === "dark" ? "light" : "dark";
    try { localStorage.setItem("diaryTheme", next); } catch (e) { /* private mode */ }
    applyTheme(next);
  });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(themeMode()));
  applyTheme(themeMode());
  const loading = (txt = "טוען…") => h("div.loading", null, h("div.spinner"), txt);
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* private mode */ } },
  };

  /** Choices that should survive closing the page (filters). Device only, nothing sensitive. */
  const pref = {
    get(k) { try { return JSON.parse(localStorage.getItem("tp_" + k) || "null"); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem("tp_" + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem("tp_" + k); } catch (e) { /* private mode */ } },
  };

  /** Israeli ID check digit (same check as the server). */
  function idValid(s) {
    const d = String(s || "").replace(/\D/g, "").padStart(9, "0");
    if (d.length !== 9) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) { let x = +d[i] * (i % 2 + 1); if (x > 9) x -= 9; sum += x; }
    return sum % 10 === 0;
  }

  // ── talking to the sheet ─────────────────────────────────────────────
  let token = store.get("tp_token"), teacher = store.get("tp_teacher");
  let office = store.get("tp_office") === "1";   // the secretary's account: also sees the whole staff
  let diaryOn = store.get("tp_diary") === "1";   // the personal diary is switched on for this teacher (in the sheet)
  let principal = store.get("tp_principal") === "1";   // the principal's account (ניהולית): a read-only dashboard
  let officeBt = store.get("tp_bt") || "";      // its entry card for the bot's public line (refreshed with every staff load)
  async function call(action, body = {}) {
    let data;
    if (DEMO) data = await demo(action, body);
    else {
      if (!CFG.scriptUrl) throw new Error("הדף עוד לא מחובר לגיליון");
      // text/plain keeps this a "simple" request, so Apps Script answers without CORS trouble.
      const payload = JSON.stringify({ action, token, ...body });
      // keepalive: the browser finishes a small request even if the page is closed meanwhile
      const res = await fetch(CFG.scriptUrl, { method: "POST", body: payload, keepalive: payload.length < 60000 });
      data = await res.json();
    }
    if (!data.ok && data.error === "expired") { logout(); throw new Error("צריך להזדהות שוב"); }
    if (!data.ok) { const e = new Error(data.message || "משהו השתבש"); e.code = data.error; throw e; }
    return data;
  }

  // ── calendar ─────────────────────────────────────────────────────────
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  document.addEventListener("mousedown", e => { if (pop && !pop.contains(e.target) && !e.target.closest(".dp-btn")) closePop(); });
  function datePicker(value, onPick, min) {
    let cur = value;
    const txt = h("span");
    const paint = () => { const hp = heb(parseISO(cur)); txt.textContent = hp ? `יום ${dayName(cur)}, ${hp.day} ב${hp.month} · ${parseISO(cur).getDate()} ב${MONTHS[parseISO(cur).getMonth()]}` : `יום ${dayName(cur)}, ${parseISO(cur).getDate()} ב${MONTHS[parseISO(cur).getMonth()]}`; };
    paint();
    const ico = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/></svg>';
    const btn = h("button.dp-btn", { type: "button" }); btn.innerHTML = ico; btn.append(txt);
    btn.addEventListener("click", () => {
      if (pop) { closePop(); return; }
      const view = parseISO(cur); view.setDate(1);
      pop = h("div.dp-pop", { role: "dialog", "aria-label": "בחירת תאריך" });
      const draw = () => {
        const y = view.getFullYear(), m = view.getMonth(), n = new Date(y, m + 1, 0).getDate();
        const cells = [];
        for (let i = 0; i < new Date(y, m, 1).getDay(); i++) cells.push(h("span"));
        for (let d = 1; d <= n; d++) {
          const date = new Date(y, m, d), id = iso(date), hp = heb(date);
          cells.push(h("button.dp-day", {
            type: "button", disabled: date.getDay() === 6 || id < (min || todayISO()),
            class: (id === cur ? "sel" : "") + (id === todayISO() ? " today" : ""),
            on: { click: () => { cur = id; paint(); closePop(); onPick(id); } },
          }, ...(hp ? [h("b", null, hp.day), h("small", null, d)] : [h("b", null, d)])));   // the Hebrew day leads
        }
        const a = heb(new Date(y, m, 1)), b = heb(new Date(y, m, n));
        put(pop, 
          h("div.dp-head", null,
            h("button.dp-nav", { type: "button", "aria-label": "חודש קודם", on: { click: () => { view.setMonth(m - 1); draw(); } } }, "→"),
            a ? h("div.dp-title", null, a.month === b.month ? `${a.month} ${a.year}` : `${a.month}–${b.month} ${b.year}`, h("small", null, `${MONTHS[m]} ${y}`))
              : h("div.dp-title", null, `${MONTHS[m]} ${y}`),
            h("button.dp-nav", { type: "button", "aria-label": "חודש הבא", on: { click: () => { view.setMonth(m + 1); draw(); } } }, "←")),
          h("div.dp-week", null, ["א", "ב", "ג", "ד", "ה", "ו", "ש"].map(x => h("span", null, x))),
          h("div.dp-grid", null, cells));
      };
      draw();
      document.body.append(pop);
      const r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
      pop.style.width = w + "px";
      pop.style.left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8) + "px";
      pop.style.top = Math.min(r.bottom + 6, innerHeight - 400) + "px";
    });
    btn.setValue = v => { cur = v; paint(); };
    return btn;
  }

  // ── modal ────────────────────────────────────────────────────────────
  function modal(title, text, buttons) {
    const back = h("div.modal-back", { role: "presentation" });
    const close = () => {
      back.classList.add("out"); back.style.pointerEvents = "none";
      back.addEventListener("transitionend", () => back.remove(), { once: true });
      setTimeout(() => back.remove(), 250);
      document.removeEventListener("keydown", esc);
    };
    const esc = e => { if (e.key === "Escape") close(); };
    const box = h("div.modal", { role: "alertdialog", "aria-modal": "true", "aria-label": title },
      h("h3", null, title), h("p", null, text),
      h("div.modal-actions", null, (buttons || [["הבנתי", null, "primary"]]).map(([label, fn, kind]) =>
        h("button.btn", { type: "button", class: kind || "", on: { click: () => { close(); if (fn) fn(); } } }, label))));
    back.append(box);
    back.addEventListener("click", e => { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    document.body.append(back);
    box.querySelector("button").focus();
  }
  const LOCKED = "את ההיעדרות הזאת כבר אי אפשר לשנות או לבטל מכאן. יש לפנות למזכירות או לרכז ההיעדרויות.";
  const LOCK_WHY = { past: "התאריך שלה כבר עבר.", subs: "כבר שובץ לה ממלא מקום.", office: "היא נרשמה במשרד." };
  const oneDay = x => !x.to || x.to === x.from;
  function lockedModal(x) {
    const reasonOk = x.kind === "report" && x.lock === "subs" && oneDay(x);
    modal("יש לפנות למזכירות", `${LOCK_WHY[x.lock] || ""} ${LOCKED}${reasonOk ? " אפשר לשנות כאן רק את הסיבה." : ""}`.trim(),
      [["הבנתי", null, "primary"], ...(reasonOk ? [["שינוי סיבה", () => showReasonChange(x), ""]] : []), ["כתיבת בקשה למשרד", () => showFix(x), ""]]);
  }
  /** Only the reason (and note) of an absence that already has substitutes: the date and the hours never change here. */
  function showReasonChange(x) {
    const back = h("div.modal-back", { role: "presentation" });
    const close = () => { back.remove(); document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape") close(); };
    const sel = h("select.input", { "aria-label": "סיבה" }, ["מחלה", "מחלת ילד", "אחר"].map(r => h("option", { value: r, selected: r === x.reason }, r)));
    const note = h("input.input", { value: x.note || "", maxlength: "300", placeholder: "הערה (לא חובה)", "aria-label": "הערה" });
    const when = `${dayName(x.from)} ${dm(x.from)}, ${hoursText(x.fromHour, x.toHour)}`;
    const box = h("div.modal", { role: "dialog", "aria-modal": "true", "aria-label": "שינוי סיבה" },
      h("h3", null, "שינוי סיבה"),
      h("p", null, `${when}. אפשר לשנות רק את הסיבה. התאריך והשעות לא ישתנו, והמחליפים שכבר שובצו יישארו.`),
      h("div.field", null, h("label.label", null, "סיבה"), sel),
      h("div.field", null, h("label.label", null, "הערה"), note),
      h("div.modal-actions", null,
        h("button.btn.primary", { type: "button", on: { click: () => {
          const reason = sel.value, text = note.value.trim();
          if (reason === x.reason && text === (x.note || "")) { close(); return; }
          close();
          sendInBackground({ kind: "change", row: x.row, absenceId: x.absenceId, label: "⏳ מעדכן סיבה…", item: { reason, note: text } },
            { act: "reason", payload: { row: x.row, reason, note: text } }, () => call("reason", { row: x.row, reason, note: text }),
            { label: "מעדכן את הסיבה", okText: "✓ הסיבה עודכנה", back: showHome });
        } } }, "שמירה"),
        h("button.btn", { type: "button", on: { click: close } }, "ביטול")));
    back.append(box);
    back.addEventListener("click", e => { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    document.body.append(back);
    sel.focus();
  }

  // ── saving in the background ─────────────────────────────────────────
  // The sheet takes a few seconds. The teacher moves on at once; the save runs
  // here, a small pill says "saving, do not close", and closing the page while
  // something is still saving asks first.
  let busy = 0, onHome = false, onStaff = false, saverT;
  const saver = h("div.saver.hidden", { role: "status", "aria-live": "polite" });
  document.body.append(saver);
  function pill(kind, text, ms) {
    clearTimeout(saverT);
    saver.className = "saver " + kind; saver.textContent = text;
    if (ms) saverT = setTimeout(() => saver.classList.add("hidden"), ms);
  }
  window.addEventListener("beforeunload", e => { if (busy) { e.preventDefault(); e.returnValue = ""; } });
  /** A status line on the next screen: wait / ok / bad (+ retry). */
  function statusLine() {
    const el = h("div.status-line");
    el.set = (kind, text, retry) => {
      el.className = "status-line " + kind;
      put(el, ...[h("span", null, text), retry ? h("button.btn.small", { type: "button", on: { click: retry } }, "לנסות שוב") : null].filter(Boolean));
    };
    return el;
  }
  /** Run work() in the background. ok/fail texts go to the line and the pill. */
  async function background(label, work, { line, okText = "✓ נשמר. אפשר לסגור את הדף", onFail } = {}) {
    busy++;
    pill("wait", `⏳ ${label}… לא לסגור את הדף`);
    if (line) line.set("wait", `${label}…`);
    try {
      const res = await work(line);
      busy--;
      if (line) line.set("ok", okText);
      if (busy) pill("wait", "⏳ שומר… לא לסגור את הדף"); else pill("ok", okText, 4000);
      if (onHome) (onStaff ? showStaff : showHome)();
      return res;
    } catch (ex) {
      busy--;
      const msg = ex.message || "משהו השתבש";
      if (line) line.set("bad", `לא נשמר: ${msg}`, () => background(label, work, { line, okText, onFail }));
      pill("bad", `לא נשמר: ${msg}`, 8000);
      if (onFail) onFail(ex);
      if (onHome) (onStaff ? showStaff : showHome)();
    }
  }

  // ── actions in the background ───────────────────────────────────────
  // The window closes at once. The item shows "⏳" in its list until the sheet confirms, and the
  // list refreshes by itself. If the page is closed before the save finished, the browser asks
  // first; and what was not confirmed waits in the "outbox" and is offered again on the next visit.
  const pendingOps = [];
  let flash = null;      // a one-time note on the next home screen
  const outbox = {
    all() { return (pref.get("outbox") || []).filter(x => Date.now() - x.at < 2 * 86400e3); },
    add(x) { pref.set("outbox", [...this.all(), x]); },
    del(id) { pref.set("outbox", this.all().filter(y => y.id !== id)); },
  };
  const sameItem = (x, p) => (p.row && x.kind === "report" && Number(x.row) === Number(p.row)) || (p.absenceId && String(x.absenceId) === String(p.absenceId));
  /** Show what is on its way: new items on top, changed or canceled ones marked. */
  function applyPending(items) {
    const list = items.map(x => ({ ...x }));     // copies: what the server sent is never changed
    for (const p of pendingOps) {
      if (p.kind === "new") list.unshift({ ...p.item, pending: p.label });
      else { const x = list.find(y => sameItem(y, p)); if (x) Object.assign(x, p.item || {}, { pending: p.label }); }
    }
    return list;
  }
  function pendingCard(x) {
    const d1 = parseISO(x.from), range = x.to && x.to !== x.from, hp = heb(d1);
    return h("div.slip.pending", null,
      x.display ? h("div.slip-who", null, x.display) : null,
      h("div.slip-top", null,
        h("div.slip-date", null, ...slipDate(x, d1, hp, range)),
        h("span.tag.wait", null, x.pending)),
      h("div.slip-meta", null, h("span", null, hoursText(x.fromHour, x.toHour)), h("span", null, x.reason)));
  }
  /** op: what to show meanwhile. ob: what to keep in the outbox. work: the saving itself. */
  function sendInBackground(op, ob, work, { label, okText, back, locked }) {
    const id = "o" + Date.now() + Math.random().toString(36).slice(2, 6);
    pendingOps.push(op);
    if (ob) outbox.add({ id, teacher, act: ob.act, payload: ob.payload, label, at: Date.now() });
    (back || showHome)();                        // the window closes now
    background(label, async () => {
      try { const r = await work(); if (ob) outbox.del(id); return r; }
      catch (ex) {
        if (ob) outbox.del(id);
        if (ob && /כבר רשומה/.test(ex.message)) return null;      // it had arrived the first time
        throw ex;
      } finally { const i = pendingOps.indexOf(op); if (i >= 0) pendingOps.splice(i, 1); }
    }, { okText, onFail: ex => {
      if (/לפנות למזכירות/.test(ex.message) && locked) { lockedModal({ ...locked, lock: "" }); return; }
      modal("לא נשמר", ex.message, [["לנסות שוב", () => sendInBackground(op, ob, work, { label, okText, back, locked }), "primary"], ["סגירה", null, ""]]);
    } });
  }
  /** After a page that was closed in the middle of saving: offer to finish. */
  function resumeOutbox() {
    const mineLeft = outbox.all().filter(x => x.teacher === teacher);
    if (!mineLeft.length || DEMO) return;
    modal("פעולה שלא הושלמה", `בפעם הקודמת הדף נסגר לפני שהשמירה הסתיימה: ${mineLeft.map(x => x.label).join(", ")}. לשלוח עכשיו?`, [
      ["כן, לשלוח", () => mineLeft.forEach(x => background(x.label, async () => {
        try { await call(x.act, x.payload); } catch (ex) { if (!/כבר רשומה/.test(ex.message)) throw ex; }
        outbox.del(x.id);
      }, { okText: "✓ נשמר" })), "primary"],
      ["לא, להסיר", () => mineLeft.forEach(x => outbox.del(x.id)), ""]]);
  }

  // ── screens ──────────────────────────────────────────────────────────
  /** The page is "מעקבית"; for Avi Tzuri it is "צורית" (the name in the header and in the browser tab). */
  const brandOf = () => principal ? "ניהולית" : /^\s*(אבי צורי|צורי אבי)\s*$/.test(teacher || "") ? "צורית" : "מעקבית";
  // ── notifications on the phone (yard duty, no duty teacher, lessons without a substitute) ──
  // The bot sends them through the phone's push service, even when this page is closed.
  const BELL = '<path class="f" d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>';
  const BELL_OFF = '<path d="M6 16.5V11a6 6 0 0 1 9.5-4.9M18 10.5v6l1.5 2H8"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0M4 4l16 16"/>';
  const pushCan = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  async function botCall(op, extra = {}) {
    if (!CFG.botUrl || DEMO) throw new Error("הבוט לא זמין כרגע");
    let res;
    if (office) res = await fetch(CFG.botUrl + "/office", { method: "POST", body: JSON.stringify({ bt: officeBt, op, ...extra }) });
    else {
      const c = await fetch(CFG.scriptUrl, { method: "POST", body: JSON.stringify({ action: "diaryCard", token }) }).then(r => r.json());
      if (!c.ok) throw new Error(c.message || "ההתראות זמינות רק למי שהיומן האישי פעיל אצלו");
      res = await fetch(CFG.botUrl + "/diary", { method: "POST", body: JSON.stringify({ dt: c.dt, op, ...extra }) });
    }
    const q = await res.json().catch(() => ({}));
    if (!res.ok || q.ok === false) throw new Error(/[א-ת]/.test(q.error || "") ? q.error : "הבוט לא ענה. נסו שוב בעוד רגע");
    return q;
  }
  const b64u = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  async function pushReg() { return navigator.serviceWorker.register("sw.js"); }
  async function pushState() {
    if (!pushCan() || Notification.permission !== "granted") return false;
    const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription();
    return !!sub;
  }
  async function pushOn() {
    if (!pushCan()) {
      modal("התראות לטלפון", isIOS && !standalone()
        ? "באייפון ההתראות עובדות רק כשמעקבית מותקנת במסך הבית: לחצו על כפתור השיתוף (הריבוע עם החץ) ← \"הוספה למסך הבית\", פתחו את מעקבית מהאייקון החדש, ולחצו שוב על הפעמון."
        : "הדפדפן הזה לא תומך בהתראות. נסו בכרום או בספארי מעודכנים.");
      return false;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { modal("ההתראות חסומות", "כדי לקבל התראות צריך לאשר אותן. אפשר לשנות זאת בהגדרות האתר בדפדפן."); return false; }
    try {
      const { key } = await botCall("pushKey");
      if (!key) throw new Error("ההתראות עוד לא הופעלו בבוט");
      const reg = await pushReg(); await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
      const r = await botCall("pushSub", { sub: sub.toJSON() });
      if (!r.on) throw new Error("הבוט לא שמר את המכשיר");
      toast("🔔 ההתראות הופעלו בטלפון הזה");
      paintBell(); return true;
    } catch (e) { toast(e.message, true); }
    paintBell(); return false;
  }
  async function pushOff() {
    try {
      const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
      if (sub) { await botCall("pushOff", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
      toast("ההתראות כובו בטלפון הזה");
    } catch (e) { toast(e.message, true); }
    paintBell();
  }
  async function paintBell() {
    const b = $("#pushBtn"); if (!b) return;
    const can = teacher && CFG.botUrl && !DEMO && (office || diaryOn);
    b.classList.toggle("hidden", !can);
    if (!can) return;
    const on = await pushState().catch(() => false);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.innerHTML = on ? BELL : BELL_OFF;
    b.replaceChildren(svg); b.classList.toggle("on", on);
    const label = on ? "התראות לטלפון: פועלות (לחיצה לכיבוי)" : "התראות לטלפון: כבויות (לחיצה להפעלה)";
    b.setAttribute("aria-label", label); b.title = label;
    // the office has no yard duty, so no duty reminders to choose: the bell is a plain on / off for its alerts
    b.onclick = () => !office ? dutyPrefs(on) : on
      ? modal("לכבות התראות?", "לא יגיעו יותר לטלפון הזה התראות על מורה נעדר בלי תורן חצר ועל שיעורים בלי מחליף.", [["לכבות", pushOff, "danger-fill"], ["השאר", null, ""]])
      : modal("התראות לטלפון", "הטלפון יקבל התראה כשמורה נעדר ואין תורן חצר (5 דקות לפני ההפסקה ו-5 דקות אחרי), וכשיש שיעור שעוד לא שובץ לו מחליף.",
          [["להפעיל", pushOn, "primary"], ["לא עכשיו", null, ""]]);
  }
  // The bell opens the choice of yard-duty reminders. Nothing is sent unless the teacher ticks something here.
  async function dutyPrefs(on) {
    let cur = { morning: false, hour: false, start: false };
    try { const r = await botCall("pushPrefs"); if (r.prefs) cur = r.prefs; } catch (e) { toast(e.message, true); return; }
    const opts = [["morning", "תזכורת אחת ב־09:00, ביום שיש לי תורנות"], ["hour", "שעה לפני התורנות"], ["start", "כשההפסקה שבה אני תורן מתחילה"]];
    const sel = { ...cur };
    const note = h("p.pf-note", null, "");
    const sync = () => { note.textContent = Object.values(sel).some(Boolean) ? "" : "לא סימנת תזכורת, לכן לא תקבל התראות תורנות."; };
    const rows = opts.map(([k, label]) => {
      const cb = h("input", { type: "checkbox", checked: !!sel[k], on: { change: () => { sel[k] = cb.checked; sync(); } } });
      return h("label.pf-row", null, cb, h("span", null, label));
    });
    sync();
    const body = h("div.pf", null, h("p", null, "באילו תזכורות לתורנות חצר תרצה לקבל לטלפון הזה? אם לא תסמן כלום, לא תקבל."), ...rows, note,
      office ? h("p.pf-note", null, "התראות על מורה נעדר בלי תורן חצר ועל שיעורים בלי מחליף ממשיכות להגיע, בנפרד מהבחירה הזאת.") : null);
    const save = async () => {
      const any = Object.values(sel).some(Boolean);
      let ok = true;
      if (any && !on) ok = await pushOn();            // first call in the click, so the browser's permission question still works
      if (!ok) return;
      try {
        await botCall("pushPrefs", { prefs: sel });
        toast(any ? "🔔 נשמר. תקבל את התזכורות שסימנת" : "נשמר. לא תקבל תזכורות תורנות");
      } catch (e) { toast(e.message, true); }
    };
    modal("🔔 תזכורות לתורנות חצר", body,
      [["שמירה", save, "primary"], on ? ["כיבוי ההתראות בטלפון הזה", pushOff, "danger-fill"] : null, ["ביטול", null, ""]].filter(Boolean));
  }

  // Management of the school calendar and the duty table (Mendy and Avi). On a phone it is reached from the user's name.
  let canAdmin = null;
  async function checkAdmin() {
    if (canAdmin !== null || !teacher || DEMO || !CFG.botUrl || !(office || diaryOn)) return;
    canAdmin = false;
    try { canAdmin = !!(await botCall("calendar")).canEdit; } catch (e) { canAdmin = null; return; }
    if (canAdmin) setWho();
  }
  function adminSheet(title, kind) {
    const body = h("div.adm-body");
    const back = h("div.modal-back", { role: "presentation" });
    const close = () => { back.remove(); document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape") close(); };
    back.append(h("div.modal.picker.adm-sheet", { role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div.adm-head", null, h("h3", null, title), h("button.btn", { type: "button", on: { click: close } }, "סגירה")), body));
    back.addEventListener("click", e => { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    document.body.append(back);
    const api = { admin: () => botCall("admin"), save: (op, p) => botCall(op, p) };
    DutyUI[kind](body, api);
  }
  function adminMenu() {
    const back = h("div.modal-back", { role: "presentation" });
    const close = () => back.remove();
    const item = (t, fn) => h("button.btn.wide", { type: "button", on: { click: () => { close(); fn(); } } }, t);
    const snd = h("button.btn.wide", { type: "button" });
    const sndPaint = () => { snd.textContent = window.DutyUI && DutyUI.sound.isOn() ? "🔊 צליל התראות: פועל" : "🔇 צליל התראות: כבוי"; };
    snd.addEventListener("click", () => { if (!window.DutyUI) return; DutyUI.sound.set(!DutyUI.sound.isOn()); sndPaint(); DutyUI.sound.unlock(); DutyUI.sound.chime(); });
    sndPaint();
    back.append(h("div.modal", { role: "dialog", "aria-modal": "true", "aria-label": teacher },
      h("h3", null, teacher),
      h("div.adm-menu", null, snd,
        ...(canAdmin ? [item("ניהול לוח שנה", () => adminSheet("ניהול לוח שנה", "calendar")), item("ניהול תורנויות", () => adminSheet("ניהול תורנויות חצר", "duty"))] : []),
        h("button.btn.ghost.wide", { type: "button", on: { click: close } }, "סגירה"))));
    back.addEventListener("click", e => { if (e.target === back) close(); });
    document.body.append(back);
  }
  // a page of ours that is open plays the chime when a push arrives (a closed page: the system's own sound)
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.type === "push" && window.DutyUI) DutyUI.sound.chime(); });
  function setWho() {
    paintBell();
    checkAdmin();
    put($("#who"), ...(teacher ? [h("button.who-name", { type: "button", "aria-haspopup": "dialog", on: { click: adminMenu } }, teacher, " ▾"),
      h("button", { on: { click: logout } }, "יציאה")] : []));
    const b = brandOf(), el = document.querySelector(".brand span");
    if (el) el.textContent = b;
    document.title = b;
    const tz = b === "צורית";   // צורית has its own icon (teal) in the tab and on the home screen
    document.querySelector('link[rel="icon"]')?.setAttribute("href", tz ? "icon-tzurit.svg" : "icon.svg");
    document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute("href", tz ? "apple-touch-icon-tzurit.png" : "apple-touch-icon.png");
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", b);
  }
  function logout() { $("#topTabs").replaceChildren(); canAdmin = null; token = teacher = null; principal = false; store.del("tp_principal"); office = false; officeBt = ""; diaryOn = false; store.del("tp_bt"); store.del("tp_diary"); store.del("tp_token"); store.del("tp_teacher"); store.del("tp_office"); pref.del("fl"); pref.del("filt"); pref.del("sf"); setWho(); showLogin(); }

  function showLogin(msg = "") {
    onHome = false;
    setWho();
    const name = h("input.input", { autocomplete: "name", placeholder: "שם פרטי ושם משפחה, למשל: יוסף כהן" });
    const id = h("input.input", { inputmode: "numeric", autocomplete: "off", placeholder: "9 ספרות", maxlength: "10" });
    // A text field shown as dots: a real "password" field makes the browser offer saved passwords and change what is typed.
    const code = h("input.input.code", { type: "text", name: "office-code", autocomplete: "off", autocapitalize: "off", autocorrect: "off",
      spellcheck: "false", dir: "ltr", placeholder: "הקוד שקיבלת" });
    const codeField = h("div.field.hidden", null, h("label.label", null, "קוד"), code);
    const err = h("p.error", null, msg);
    const go = h("button.btn.primary.wide", { type: "submit" }, "כניסה");
    const form = h("form.page", { on: { submit: async e => {
      e.preventDefault(); err.textContent = "";
      if (name.value.trim().split(/\s+/).length < 2) { err.textContent = "כתוב שם פרטי ושם משפחה"; return; }
      if (!idValid(id.value)) { err.textContent = "מספר הזהות לא תקין. בדוק את הספרות"; return; }
      go.disabled = true; go.textContent = "בודק…";
      try {
        const r = await call("login", { name: name.value, id: id.value, code: code.value });
        token = r.token; teacher = r.teacher; store.set("tp_token", token); store.set("tp_teacher", teacher);
        principal = r.role === "principal"; store.set("tp_principal", principal ? "1" : "");
        office = r.role === "office"; store.set("tp_office", office ? "1" : "");
        officeBt = office ? r.bt || "" : ""; store.set("tp_bt", officeBt);
        diaryOn = !!r.diary && !office; store.set("tp_diary", diaryOn ? "1" : "");
        landing();
      } catch (ex) {
        if (ex.code === "needCode") { codeField.classList.remove("hidden"); code.focus(); err.textContent = "לחשבון הזה יש קוד נוסף. הקלד אותו"; }
        else err.textContent = ex.message;
        go.disabled = false; go.textContent = "כניסה";
      }
    } } },
      h("div.field", null, h("label.label", null, "שם פרטי ושם משפחה"), name),
      h("div.field", null, h("label.label", null, "מספר זהות"), id, h("div.hint", null, "משמש רק לזיהוי. לא נשמר בדף.")),
      codeField, go, err);
    put($("#main"), 
      h("h1", null, "שלום ", h("span.accent", null, "מורה")),
      h("p.lead", null, "כל הכלים הפדגוגיים בקליק אחד"),
      h("div.login-tools", { "aria-label": "מה יש כאן" }, ["יומן כיתה", "היעדרויות", "אישורי מחלה", "מילוי מקום", "תורנות חצר"].map(t => h("span.login-chip", null, t))),
      form);
    name.focus();
  }

  const STATUS = {
    "חדש": ["התקבל", "wait"], "שינוי": ["השינוי התקבל", "wait"], "ביטול": ["הביטול התקבל", "wait"],
    "הוזן בשוטף": ["נרשם במערכת", "ok"], "עודכן בשוטף": ["עודכן במערכת", "ok"], "כבר היה במערכת": ["נרשם במערכת", "ok"],
    "ממתין לאישור המשרד": ["ממתין לאישור המשרד", "wait"],
    "בוטל": ["בוטל", "muted"], "בוטל בשוטף": ["בוטל", "muted"], "בוטל במערכת": ["בוטל במערכת", "muted"],
    "השינוי לא אושר": ["השינוי לא אושר", "bad"], "הביטול לא אושר": ["הביטול לא אושר", "bad"],
  };
  const statusOf = s => STATUS[s] || (String(s).startsWith("לבדיקה") ? ["בבדיקה במשרד", "wait"] : [s || "", "muted"]);
  const isClosed = x => x.lock === "canceled" || ["בוטל", "בוטל בשוטף", "בוטל במערכת", "ביטול"].includes(x.status);
  const SICK = ["מחלה", "מחלת ילד"];
  // Sick notes are collected month by month: on the 8th the previous month is
  // closed, so its missing notes are no longer shown or asked for.
  function noteCutoff() {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth();
    return d.getDate() >= 8 ? iso(new Date(y, m, 1)) : iso(new Date(y, m - 1, 1));
  }
  const canAttach = x => x.sick && !x.hasNote && !isClosed(x) && x.from >= noteCutoff();
  const needsNote = x => canAttach(x) && x.from <= todayISO();

  /** School days (Sunday–Friday) of an absence. */
  function daysOf(x) { let n = 0, d = x.from; while (d <= (x.to || x.from)) { if (parseISO(d).getDay() !== 6) n++; d = addDays(d, 1); } return n; }

  let mine = [];  // the last list from the sheet, also used to warn about overlaps
  let fixes = []; // the teacher's requests to the office, with their status
  const filt = Object.assign({ month: "", reason: "", source: "", missing: false }, pref.get("filt") || {}, { missing: false });

  /** A labelled dropdown: opts = [[value, text], ...]. Phones get a native picker. */
  function fsel(label, obj, key, opts, repaint) {
    return h("label.fsel", null, h("span.flabel", null, label),
      h("select.input.sel", { on: { change: e => { obj[key] = e.target.value; repaint(); } } },
        opts.map(([v, t]) => h("option", { value: v, selected: obj[key] === v }, t))));
  }
  /** Filters folded away: one line with a count of what is active, tap to open. */
  function filterBox(active, ...fields) {
    const f = fields.flat().filter(Boolean);
    if (!f.length) return null;
    return h("details.filter-box", { open: active > 0 }, h("summary", null, "סינון", active ? h("span.count", null, `${active} פעילים`) : null),
      h("div.fgrid", null, f));
  }

  /** The first screen after entering: the class diary for teachers who have one, else the absences. */
  function landing() { if (principal) showPrincipal(); else if (diaryOn && !office) showDiary(); else showHome(); }
  /** ניהולית: the principal's read-only dashboard (a frame with the dashboard screens; its own entry card is fetched inside). */
  function showPrincipal() {
    onHome = false; onStaff = false;
    setWho();
    $("#topTabs").replaceChildren();
    $("#main").classList.add("wide");
    put($("#main"), DEMO ? h("div.empty", null, "הדשבורד לא זמין במצב הדגמה.")
      : h("iframe.dy-frame.px", { src: "principal/index.html?t=" + Math.floor(Date.now() / 600000), title: "ניהולית", loading: "eager", allow: "clipboard-write" }));
  }
  async function showHome() {
    if (office) { showStaff(); return; }      // the office has no absences of its own: it opens on the staff
    onHome = true; onStaff = false;
    setWho();
    const body = h("div", null, loading("טוען את ההיעדרויות שלך…"));
    const flashEl = flash ? h("div.flash", null, h("span", null, flash),
      h("button.linkbtn", { type: "button", on: { click: e => e.currentTarget.parentNode.remove() } }, "✕")) : null;
    flash = null;
    // the mail icon beside the name: the requests to the office, with the number still open
    const reqBox = h("section.reqbox.hidden", { id: "reqBox" });
    const mail = h("button.mail.hidden", { type: "button", "aria-label": "הבקשות שלי למשרד", title: "הבקשות שלי למשרד", "aria-expanded": "false", "aria-controls": "reqBox", on: { click: () => {
      const open = reqBox.classList.toggle("hidden") === false;
      mail.setAttribute("aria-expanded", open ? "true" : "false"); mail.classList.toggle("on", open);
      if (open) reqBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } } });
    put($("#main"),
      h("div.hello", null, h("h1", null, "שלום, ", h("span.accent", null, teacher || "")), mail),
      h("p.lead", null, "ההיעדרויות שלך מתחילת שנת הלימודים"),
      reqBox,
      tabsBar("abs"),
      flashEl,
      h("button.btn.primary.wide", { on: { click: () => showForm() } }, "+ דיווח היעדרות"),
      body);
    let r;
    try { r = await call("mine"); } catch (ex) { put(body, h("div.empty", null, ex.message)); return; }
    if (r.teacher && r.teacher !== teacher) { teacher = r.teacher; store.set("tp_teacher", teacher); setWho(); $("#main h1 .accent").textContent = teacher; }
    mine = applyPending(r.items || []);
    fixes = r.fixes || [];
    office = !!r.office; store.set("tp_office", office ? "1" : "");
    diaryOn = !!r.diary && !office; store.set("tp_diary", diaryOn ? "1" : "");
    const today = r.today || todayISO();
    const live = mine.filter(x => !isClosed(x));
    const upcoming = live.filter(x => (x.to || x.from) >= today).sort((a, b) => a.from.localeCompare(b.from) || a.fromHour - b.fromHour);
    const past = mine.filter(x => (x.to || x.from) < today || isClosed(x));
    const noNote = live.filter(needsNote).sort((a, b) => a.from.localeCompare(b.from));
    const openFixes = fixes.filter(f => f.status !== "טופל").length;

    // year summary
    const done = live.filter(x => x.from <= today);
    const sumDays = done.reduce((a, x) => a + daysOf({ from: x.from, to: (x.to || x.from) < today ? x.to : today }), 0);
    const full = done.filter(x => x.fromHour === 1 && x.toHour === 10).length;
    const stats = h("div.stats", null,
      h("div.stat", null, h("b", null, sumDays), h("span", null, "ימי היעדרות השנה")),
      h("div.stat", null, h("b", null, done.length - full), h("span", null, "מהם חלקי יום")),
      h("button.stat", { type: "button", class: noNote.length ? "warn" : "", on: { click: () => { setView("up"); } } },
        h("b", null, noNote.length), h("span", null, "בלי אישור מחלה")));

    // the mail icon
    put(reqBox, h("h2.sec", null, "הבקשות שלי למשרד"),
      fixes.length ? h("div.fixes", null, fixes.slice(0, 20).map(fixCard)) : h("div.empty", null, "עוד לא שלחת בקשות למשרד."));
    if (fixes.length) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 6 7.5-6"/>';
      put(mail, svg, openFixes ? h("span.mail-n", null, openFixes) : null);
      mail.classList.remove("hidden");
    }

    // history filters (the "since the start of the year" view)
    const months = [...new Set(past.map(x => x.from.slice(0, 7)))].sort().reverse();
    const reasons = [...new Set(mine.map(x => x.reason).filter(Boolean))];
    const hist = h("div.slips");
    const bar = h("div.filters");
    function paintHistory() {
      if (filt.month && !months.includes(filt.month)) filt.month = "";      // a month that no longer exists
      if (filt.reason && !reasons.includes(filt.reason)) filt.reason = "";
      pref.set("filt", { month: filt.month, reason: filt.reason, source: filt.source });
      filt.missing = false;
      const act = [filt.month, filt.reason, filt.source].filter(Boolean).length;
      put(bar, filterBox(act,
        fsel("חודש", filt, "month", [["", "כל החודשים"], ...months.map(m => { const d = parseISO(m + "-01"); return [m, `${MONTHS[d.getMonth()]} ${d.getFullYear()}`]; })], paintHistory),
        reasons.length > 1 ? fsel("סיבה", filt, "reason", [["", "הכל"], ...reasons.map(x => [x, x])], paintHistory) : null,
        fsel("עדכן", filt, "source", [["", "הכל"], ["המורה", "אני"], ["המשרד", "המשרד"]], paintHistory)));
      const rows = past.filter(x => (!filt.month || x.from.startsWith(filt.month)) && (!filt.reason || x.reason === filt.reason)
        && (!filt.source || x.source === filt.source));
      put(hist, ...(rows.length ? rows.map(slip) : [h("div.empty", null, past.length ? "אין היעדרויות שמתאימות לסינון" : "אין עדיין היעדרויות קודמות השנה")]));
    }
    paintHistory();

    // the two views: what is coming (what needs care first) | since the start of the year
    let view = "up";
    const seg = h("div.tabs.sub", { role: "tablist", "aria-label": "תצוגה" });
    const panel = h("div");
    const VIEWS = [["up", "קרובות"], ["year", "מתחילת שנה"]];
    function setView(v) { view = v; paintSeg(); paintPanel(); }
    function paintSeg() {
      put(seg, VIEWS.map(([k, t]) => h("button.tab", { type: "button", role: "tab", "aria-selected": view === k ? "true" : "false", class: view === k ? "on" : "",
        on: { click: () => setView(k) } }, t, k === "up" && noNote.length ? h("span.cnt.bad", { title: "בלי אישור מחלה" }, noNote.length) : null)));
    }
    function paintPanel() {
      if (view === "year") { put(panel, bar, hist); return; }
      const todo = noNote, rest = upcoming.filter(x => !todo.includes(x));
      put(panel,
        todo.length ? h("section.todo", null, h("h2.sec.bad", null, "לטיפול", h("span.cnt.bad", null, todo.length)),
          h("p.muted", null, "חסר אישור מחלה. אפשר לצרף אחד לכמה ימים."), h("div.slips", null, todo.map(slip))) : null,
        rest.length ? h("div.slips.rest", null, rest.map(slip)) : null);
    }
    paintSeg(); paintPanel();
    put(body,
      stats,
      seg,
      panel,
      r.synced ? h("div.synced", null, `המצב במערכת עודכן לאחרונה: ${r.synced}`) : null,
      matchMedia("(display-mode: standalone)").matches ? null
        : h("div.synced", null, "טיפ: אפשר להוסיף את הדף למסך הבית בטלפון (שיתוף ← הוספה למסך הבית), ולפתוח אותו כמו אפליקציה."));
  }

  // Where the absence stands, in plain words: sent -> in the system.
  const ENTERED = ["הוזן בשוטף", "עודכן בשוטף", "כבר היה במערכת"];
  function steps(x) {
    const inSys = x.kind === "office" || ENTERED.includes(x.status);
    const st = [["נשלח", "done"], [inSys ? "נרשם במערכת" : "ממתין לרישום במערכת", inSys ? "done" : "now"]];
    if (x.kind === "office") st.shift();
    return h("ol.steps", { "aria-label": "מצב ההיעדרות" }, st.map(([t, c]) => h("li", { class: c }, t)));
  }
  const FIX_ST = { "חדש": ["נשלחה", "wait"], "נשלח למנדי": ["בטיפול", "wait"], "טופל": ["טופלה", "ok"] };
  const fixStatus = f => FIX_ST[f.status] || [f.status || "נשלחה", "wait"];
  function fixCard(f) {
    const [label, tone] = fixStatus(f);
    return h("div.fix", null,
      h("div.fix-top", null, h("span.tag", { class: tone }, label),
        f.date ? h("span", null, `${(f.text || "").startsWith("[מילוי מקום") ? "מילוי מקום" : "היעדרות"} ב${dayName(f.date)} ${dm(f.date)}`) : null,
        h("span.muted", null, f.at)),
      h("div.fix-text", null, f.text),
      f.answer ? h("div.fix-answer", null, h("b", null, "תשובת המשרד: "), f.answer) : null);
  }

  function slip(x) {
    if (x.pending) return pendingCard(x);
    const range = x.to && x.to !== x.from;
    const d1 = parseISO(x.from), hp = heb(d1);
    const [label, tone] = x.kind === "office" ? ["נרשם במערכת", "ok"] : statusOf(x.status);
    const closed = isClosed(x);
    const actions = [];
    if (!closed) {
      if (x.kind === "report") {
        actions.push(h("button.btn", { on: { click: () => x.lock ? lockedModal(x) : showForm(x) } }, "שינוי"));
        actions.push(h("button.btn.danger", { on: { click: () => x.lock ? lockedModal(x) : cancel(x) } }, "ביטול"));
        if (x.lock === "subs" && oneDay(x)) actions.push(h("button.btn", { on: { click: () => showReasonChange(x) } }, "שינוי סיבה"));
      } else {
        actions.push(h("button.btn", { on: { click: () => showFix(x) } }, "בקשת תיקון"));
      }
      if (canAttach(x)) actions.push(h("button.btn.attach", { on: { click: () => showAttach(x) } }, "צירוף אישור מחלה"));
    }
    // the note: download any time; replace if it was the wrong file
    const notes = x.notes || [];
    const noteRow = x.hasNote ? h("div.slip-badges", null, h("span.badge.ok", null, "✓ אישור מחלה צורף"),
      notes.map((n, i) => h("button.linkbtn", { on: { click: () => downloadNote(n) } }, notes.length > 1 ? `הורדה ${i + 1}` : "הורדה")),
      closed ? null : h("button.linkbtn", { on: { click: () => replaceNote(x) } }, "החלפת הקובץ"),
      closed ? null : h("button.linkbtn", { on: { click: () => pickNote(x) } }, "צירוף קובץ נוסף"))
      : needsNote(x) ? h("div.slip-badges", null, h("span.badge.bad", null, "חסר אישור מחלה")) : null;
    const myFix = fixes.find(f => f.date === x.from && f.status !== "טופל");
    return h("div.slip", { class: closed ? "closed" : "" },
      h("div.slip-top", null,
        h("div.slip-date", null, ...slipDate(x, d1, hp, range)),
        h("span.tag", { class: tone }, label),
        h("span.src", null, x.source === "המשרד" || x.kind === "office" ? "עודכן במשרד" : "עדכנת")),
      h("div.slip-meta", null, hp ? h("span.civil", null, `${d1.getDate()} ב${MONTHS[d1.getMonth()]}${range ? ` – ${dm(x.to)}` : ""}`) : null,
        h("span", null, hoursText(x.fromHour, x.toHour)), h("span", null, x.reason)),
      x.note ? h("div.slip-note", null, x.note) : null,
      closed ? null : steps(x),
      noteRow,
      myFix ? h("div.slip-badges", null, h("span.badge.bad", null, `בקשה פתוחה למשרד · ${fixStatus(myFix)[0]}`)) : null,
      actions.length ? h("div.slip-actions", null, actions) : null);
  }

  // ── sick note: a photo or a PDF ──────────────────────────────────────
  const MAX_MB = 8;
  async function shrink(file) {
    // Photos from a phone are large: send a 1800px JPEG. PDFs (and images the
    // browser cannot draw, e.g. HEIC outside Safari) go as they are.
    if (!/^image\//.test(file.type)) return file;
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.82));
      return blob && blob.size < file.size ? new File([blob], "note.jpg", { type: "image/jpeg" }) : file;
    } catch (e) { return file; }
  }
  const b64 = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = bad; r.readAsDataURL(f); });
  async function uploadNote(x, file, opts = {}) {
    const f = await shrink(file);
    if (f.size > MAX_MB * 1024 * 1024) throw new Error(`הקובץ גדול מדי (עד ${MAX_MB}MB)`);
    const mime = f.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "image/jpeg");
    const ref = y => ({ row: y.kind === "report" ? y.row : "", absenceId: y.absenceId || "" });
    const items = (opts.items && opts.items.length ? opts.items : [x]).map(ref);
    await call(opts.office ? "oNote" : "note", { ...ref(x), teacher: x.teacher, items, replace: !!opts.replace, mime, data: await b64(f) });
  }
  function noteInput(onFile) {
    const inp = h("input", { type: "file", accept: "image/*,application/pdf", class: "hidden" });
    inp.addEventListener("change", () => { if (inp.files[0]) onFile(inp.files[0]); inp.value = ""; });
    return inp;
  }
  function chooseFile(onFile) {
    const inp = noteInput(onFile);
    document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
  }
  /** One more page for an absence that already has a note. */
  function pickNote(x) {
    chooseFile(file => background("מעלה את הקובץ", () => uploadNote(x, file), { okText: "✓ הקובץ צורף. אפשר לסגור את הדף" }));
  }
  /** The wrong file was sent: the new one takes its place (the old goes to the office's trash). */
  function replaceNote(x) {
    modal("החלפת אישור המחלה", "הקובץ החדש יחליף את הקובץ שצורף להיעדרות הזאת. להמשיך?", [
      ["בחירת קובץ חדש", () => chooseFile(file => background("מחליף את הקובץ",
        () => uploadNote(x, file, { replace: true }), { okText: "✓ האישור הוחלף. אפשר לסגור את הדף" })), "primary"],
      ["ביטול", null, ""]]);
  }
  /** The note comes through the sheet's script; the teacher never gets a Drive link. */
  async function downloadNote(n, asOffice) {
    toast("מוריד…");
    try {
      const r = await call(asOffice ? "oNoteFile" : "noteFile", { n: n.n });
      const bin = atob(r.data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: r.mime || "application/octet-stream" }));
      const a = h("a", { href: url, download: r.name || "אישור מחלה" });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast("✓ הקובץ ירד");
    } catch (ex) { toast(ex.message, true); }
  }
  /** Attach a sick note: to this absence, and to any other sick absences it covers. */
  function showAttach(x) {
    onHome = false;
    const today = todayISO();
    const others = mine.filter(y => y !== x && canAttach(y) && y.from <= addDays(today, 7))
      .sort((a, b) => a.from.localeCompare(b.from));
    const picked = new Set([x]);
    const row = y => {
      const cb = h("input", { type: "checkbox", checked: picked.has(y) ? "" : null });
      cb.checked = picked.has(y);
      cb.addEventListener("change", () => { cb.checked ? picked.add(y) : picked.delete(y); });
      return h("label.check.pick", null, cb, h("span", null, h("b", null, `${dayName(y.from)} ${dm(y.from)}`),
        y.to && y.to !== y.from ? ` עד ${dm(y.to)}` : "", ` · ${hoursText(y.fromHour, y.toHour)} · ${y.reason}`));
    };
    const fileName = h("span.file-name", null, "צילום ברור או PDF");
    let file = null;
    const fileInp = noteInput(f => { file = f; fileName.textContent = "📎 " + (f.name || "אישור"); });
    const err = h("p.error");
    const send = h("button.btn.primary.wide", { type: "button", on: { click: async () => {
      err.textContent = "";
      if (!file) { err.textContent = "בחר קובץ"; return; }
      if (!picked.size) { err.textContent = "סמן לאיזו היעדרות האישור שייך"; return; }
      const items = [...picked], f = file;
      showHome();
      background("מעלה את אישור המחלה", () => uploadNote(x, f, { items }), { okText: "✓ האישור צורף. אפשר לסגור את הדף" });
    } } }, "שליחת האישור");
    put($("#main"), 
      h("h1", null, "אישור ", h("span.accent", null, "מחלה")),
      h("p.lead", null, others.length ? "אם האישור מכסה כמה היעדרויות, סמן את כולן. הקובץ יעלה פעם אחת." : "צרף צילום או PDF של האישור."),
      h("div.page", null,
        h("div.field", null, h("span.label", null, "לאיזו היעדרות?"), row(x), others.map(row)),
        h("div.field", null, h("span.label", null, "הקובץ"),
          h("div.row", null, h("button.btn", { type: "button", on: { click: () => fileInp.click() } }, "בחירת קובץ"), fileName), fileInp),
        send, err,
        h("div.row", { style: "justify-content:center;margin-top:8px" }, h("button.btn.link", { type: "button", on: { click: showHome } }, "חזרה"))));
  }

  // ── report / change ──────────────────────────────────────────────────
  const overlaps = (a, b) => a.from <= (b.to || b.from) && b.from <= (a.to || a.from) && !(a.toHour < b.fromHour || a.fromHour > b.toHour);

  function showForm(edit = null, ofc = null) {
    onHome = false;
    let from = edit ? edit.from : nextSchoolDay(todayISO()), to = edit ? edit.to : from;
    let fh = edit ? edit.fromHour : 1, th = edit ? edit.toHour : 10, full = fh === 1 && th === 10;
    let reason = edit && REASONS.includes(edit.reason) ? edit.reason : edit ? "אחר" : "מחלה";
    let anchor = null;  // first tap of a range, waiting for the second
    let file = null;
    let tname = ofc ? (edit ? edit.teacher : ofc.teacher || "") : "";   // office: whose absence
    const warn = h("div.warn-box.hidden");
    const checkOverlap = () => {
      const want = { from, to, fromHour: full ? 1 : fh, toHour: full ? 10 : th };
      const pool = ofc ? ofc.items.filter(x => x.teacher === tname) : mine;
      const hit = pool.find(x => !isClosed(x) && !(edit && ((x.kind === "report" && x.row === edit.row) || (edit.absenceId && x.absenceId === edit.absenceId))) && overlaps(want, x));
      warn.classList.toggle("hidden", !hit);
      if (hit) warn.textContent = `שים לב: כבר רשומה ${ofc ? "למורה" : "לך"} היעדרות ביום ${dayName(hit.from)} ${dm(hit.from)} (${hoursText(hit.fromHour, hit.toHour)}). אין צורך לדווח שוב.`;
    };
    const toPick = datePicker(to, d => { to = d; checkOverlap(); }, from);
    const fromPick = datePicker(from, d => { from = d; if (to < d) { to = d; toPick.setValue(d); } checkOverlap(); }, ofc ? "2020-01-01" : undefined);
    const hours = h("div.chips.hours");
    const paintHours = () => { put(hours, ...Array.from({ length: 10 }, (_, i) => {
      const n = i + 1, inRange = n >= fh && n <= th;
      return h("button.chip", { type: "button", class: (n === fh || n === th) ? "on" : inRange ? "in" : "",
        "aria-pressed": inRange ? "true" : "false",
        on: { click: () => {
          // First tap sets the start; the second sets the end (either order).
          if (anchor === null) { fh = th = n; anchor = n; }
          else { fh = Math.min(anchor, n); th = Math.max(anchor, n); anchor = null; }
          paintHours();
        } } }, n);
    })); checkOverlap(); };
    const hoursField = h("div.field", null, h("span.label", null, "אילו שעות? לחץ על השעה הראשונה ואז על האחרונה"), hours);
    const scope = h("div.chips");
    const paintScope = () => {
      put(scope, 
        h("button.chip", { type: "button", class: full ? "on" : "", on: { click: () => { full = true; fh = 1; th = 10; paintScope(); } } }, "יום מלא"),
        h("button.chip", { type: "button", class: full ? "" : "on", on: { click: () => { full = false; anchor = null; if (fh === 1 && th === 10) { fh = th = 1; } paintScope(); } } }, "חלק מהיום"));
      hoursField.classList.toggle("hidden", full); paintHours();
    };
    const reasons = h("div.chips");
    const paintReasons = () => {
      put(reasons, ...REASONS.map(r => h("button.chip", { type: "button", class: r === reason ? "on" : "",
        on: { click: () => { reason = r; paintReasons(); } } }, r)));
      noteField.classList.toggle("hidden", !SICK.includes(reason));
    };
    const details = h("textarea.input", { placeholder: "לא חובה. בלי פרטים רפואיים.", maxlength: "300", value: edit ? edit.note || "" : "" });
    const fileName = h("span.file-name", null, "לא חובה. אפשר לצרף גם אחר כך");
    const fileInp = noteInput(f => { file = f; fileName.textContent = "📎 " + (f.name || "אישור"); });
    const noteField = h("div.field", null, h("span.label", null, "אישור מחלה"),
      h("div.row", null, h("button.btn", { type: "button", on: { click: () => fileInp.click() } }, "צירוף צילום או PDF"), fileName), fileInp);
    const mgr = h("input", { type: "checkbox", id: "mgr" });
    const mgrField = h("label.check", { for: "mgr" }, mgr, h("span", null, h("b", null, "באישור המנהל: "), "דיברתי עם המנהל והוא אישר את ההיעדרות"));
    paintScope(); paintReasons();
    const tdisp = () => (ofc && (ofc.teachers.find(t => t.name === tname) || {}).display) || tname;
    const tsel = ofc && !edit ? h("select.input.sel", { on: { change: e => { tname = e.target.value; checkOverlap(); } } },
      h("option", { value: "" }, "בחר מורה…"),
      ...ofc.teachers.slice().sort((a, b) => a.display.localeCompare(b.display, "he")).map(t => h("option", { value: t.name, selected: t.name === tname }, t.display))) : null;
    const teacherField = ofc ? h("div.field", null, h("span.label", null, "מורה"), edit ? h("b", null, tdisp()) : tsel) : null;
    const err = h("p.error");
    const sendLabel = edit ? "שליחת השינוי" : "שליחת הדיווח";
    const send = h("button.btn.primary.wide", { type: "button", on: { click: () => {
      err.textContent = "";
      if (to < from) { err.textContent = "\"עד תאריך\" מוקדם מ\"מתאריך\""; return; }
      if (ofc && !tname) { err.textContent = "בחר מורה"; return; }
      if (!ofc && !mgr.checked) { err.textContent = "לפני השליחה צריך לדבר עם המנהל ולסמן ✓"; mgrField.classList.add("shake"); setTimeout(() => mgrField.classList.remove("shake"), 500); return; }
      const body = { from, to, fromHour: full ? 1 : fh, toHour: full ? 10 : th, reason, note: details.value, managerOk: true };
      const withFile = !!(file && SICK.includes(reason)), f = file;
      const act = ofc ? (edit ? "oChange" : "oReport") : (edit ? "change" : "report");
      const payload = ofc ? { ...body, teacher: tname, ...(edit ? { row: edit.row, absenceId: edit.absenceId } : {}) }
        : (edit ? { ...body, row: edit.row } : body);
      const item = { kind: "report", row: edit ? edit.row : null, teacher: tname || teacher, display: ofc ? tdisp() : "", from, to,
        fromHour: body.fromHour, toHour: body.toHour, reason, note: body.note, status: "חדש", absenceId: edit ? edit.absenceId : "",
        source: ofc ? "המשרד" : "המורה", subs: "", notes: [], hasNote: false, sick: SICK.includes(reason), lock: "" };
      if (!ofc) flash = "הדיווח נשלח. לא לשכוח: לעדכן את המנהל, ואת רכז ההיעדרויות והמזכירות.";
      // In stages, so "try again" never sends the report twice.
      let row = edit ? edit.row : null, sent = false;
      sendInBackground({ kind: edit ? "change" : "new", row: edit ? edit.row : null, absenceId: edit ? edit.absenceId : "", item, label: edit ? "⏳ שומר את השינוי…" : "⏳ נשלח…" },
        withFile ? null : { act, payload },     // a file is not kept for later: only the small request is
        async () => {
          if (!sent) { const res = await call(act, payload); sent = true; if (!edit) row = res.row; }
          if (withFile) await uploadNote({ kind: "report", row, absenceId: edit ? edit.absenceId : "", teacher: tname }, f, { office: !!ofc });
        }, { label: edit ? "שומר את השינוי" : "שולח את הדיווח", okText: edit ? "✓ השינוי נשמר" : "✓ הדיווח נשמר",
             back: ofc ? showStaff : showHome, locked: edit });
    } } }, sendLabel);
    put($("#main"), 
      h("h1", null, edit ? "שינוי " : "דיווח ", h("span.accent", null, "היעדרות")),
      h("p.lead", null, ofc ? "הדיווח יירשם בשוטף תוך כמה דקות, ויגיע אליך גם בטלגרם." : edit ? "עדכן את הפרטים ושלח. המשרד יקבל הודעה." : "הדיווח מגיע למשרד מיד, ונרשם במערכת תוך כמה דקות."),
      h("div.page", null,
        teacherField,
        h("div.row2", null, h("div.field", null, h("span.label", null, "מתאריך"), fromPick), h("div.field", null, h("span.label", null, "עד תאריך"), toPick)),
        h("div.field", null, h("span.label", null, "היקף"), scope),
        hoursField, warn,
        h("div.field", null, h("span.label", null, "סיבה"), reasons),
        h("div.field", null, h("label.label", null, "פרטים"), details),
        noteField,
        ofc ? null : mgrField,
        send, err,
        h("div.row", { style: "justify-content:center;margin-top:8px" }, h("button.btn.link", { type: "button", on: { click: ofc ? showStaff : showHome } }, "חזרה"))));
  }

  /** What was sent, and what happens next. */
  function showSent(r, line) {
    onHome = false;
    const when = r.to && r.to !== r.from ? `${dayName(r.from)} ${dm(r.from)} עד ${dayName(r.to)} ${dm(r.to)}` : `${dayName(r.from)} ${dm(r.from)}`;
    put($("#main"), 
      h("div.sent-mark", { "aria-hidden": "true" }, "✓"),
      h("h1", null, r.edit ? "השינוי " : "הדיווח ", h("span.accent", null, "נשלח")),
      h("div.page", null,
        r.who ? h("div.sum-row", null, h("span", null, "מורה"), h("b", null, r.who)) : null,
        h("div.sum-row", null, h("span", null, "מתי"), h("b", null, when)),
        h("div.sum-row", null, h("span", null, "שעות"), h("b", null, hoursText(r.fromHour, r.toHour))),
        h("div.sum-row", null, h("span", null, "סיבה"), h("b", null, r.reason)),
        r.note ? h("div.sum-row", null, h("span", null, "פרטים"), h("b", null, r.note)) : null,
        SICK.includes(r.reason) ? h("div.sum-row", null, h("span", null, "אישור מחלה"), h("b", null, r.file ? "צורף ✓" : "אפשר לצרף אחר כך")) : null,
        line || null,
        h("p.next", null, "הדיווח מגיע למשרד מיד, ונרשם במערכת תוך כמה דקות. את המצב שלו תראה בדף שלך."),
        r.ofc ? null : h("div.remind", null, h("b", null, "לא לשכוח: "), "לעדכן את המנהל, ואת רכז ההיעדרויות והמזכירות."),
        h("button.btn.primary.wide", { type: "button", on: { click: r.back || showHome } }, r.ofc ? "לרשימת הצוות" : "לדף שלי")));
    window.scrollTo(0, 0);
  }

  function cancel(x) {
    const when = `${dayName(x.from)} ${dm(x.from)}`;
    modal("ביטול הדיווח", `לבטל את הדיווח על ${when}?`, [
      ["כן, לבטל", () => sendInBackground({ kind: "cancel", row: x.row, absenceId: x.absenceId, label: "⏳ מבטל…" },
        { act: "cancel", payload: { row: x.row } }, () => call("cancel", { row: x.row }),
        { label: "מבטל את הדיווח", okText: "✓ הדיווח בוטל", back: showHome, locked: x }), "primary danger-fill"],
      ["לא", null, ""]]);
  }

  function showFix(x, ctx) {
    onHome = false;
    const back = ctx ? showFills : showHome;
    const text = h("textarea.input", { placeholder: "למשל: הייתי רק עד שעה 4, או: לא נעדרתי ביום הזה", maxlength: "500" });
    const err = h("p.error");
    const send = h("button.btn.primary.wide", { type: "button", on: { click: async () => {
      if (!text.value.trim()) { err.textContent = "כתוב מה צריך לתקן"; return; }
      const draft = { at: "", date: ctx ? ctx.date : x.from, text: (ctx ? ctx.prefix : "") + text.value.trim(), status: "", answer: "" };
      const card = h("div", null, fixCard({ ...draft, status: "שולח…" }));
      const line = statusLine();
      onHome = false;
      put($("#main"), 
        h("div.sent-mark", { "aria-hidden": "true" }, "✓"),
        h("h1", null, "הבקשה ", h("span.accent", null, "נשלחה")),
        h("div.page", null, card, line,
          h("p.next", null, "הבקשה מגיעה לרכז ההיעדרויות. כשיטפלו בה, הסטטוס כאן יתעדכן ל\"טופלה\", ואם תהיה תשובה, תראה אותה כאן."),
          h("button.btn.primary.wide", { type: "button", on: { click: back } }, "לדף שלי")));
      let sent = false;
      background("שולח את הבקשה", async () => {
        if (sent) return;
        const r = await call("fix", { absenceId: ctx ? "" : x.absenceId, date: draft.date, text: draft.text });
        sent = true;
        put(card, fixCard(r.fix || { ...draft, status: "חדש" }));
      }, { line, okText: "✓ הבקשה נשלחה ונמצאת בטיפול. אפשר לסגור את הדף" });
    } } }, "שליחת הבקשה");
    put($("#main"), 
      h("h1", null, "בקשה ", h("span.accent", null, "למשרד")),
      h("p.lead", null, ctx ? ctx.lead : `היעדרות ביום ${dayName(x.from)} ${dm(x.from)}, ${hoursText(x.fromHour, x.toHour)}. הבקשה תגיע למזכירות ולרכז ההיעדרויות.`),
      h("div.page", null, h("div.field", null, h("label.label", null, "מה צריך לשנות?"), text), send, err,
        h("div.row", { style: "justify-content:center;margin-top:8px" }, h("button.btn.link", { type: "button", on: { click: back } }, "חזרה"))));
  }

  // ── covered lessons ("מילוי מקום") ────────────────────────────────────
  const savedFl = pref.get("fl");
  const fl = Object.assign({ group: "month", type: "", when: "", cls: "", who: "" }, savedFl || {});
  let flInit = !!savedFl;   // false until this device has chosen something
  let fillsCache = null;   // last answer of myFills, so the tab opens at once
  const sundayOf = s => addDays(s, -parseISO(s).getDay());
  const GROUPS = [["month", "חודש"], ["week", "שבוע"], ["day", "יום"], ["cls", "כיתה"], ["who", "במקום מי"], ["hour", "שעה"]];

  // icons of the main tabs (on a phone they sit in a bar at the bottom, like in פארית)
  const TAB_ICON = {   // Liquid Glass set (source: teacher-bot/ui/glass-icons.js); ".f" fills softly when chosen
    diary: "<path class=\"f\" d=\"M6.5 3H19v14.5H6.5A1.5 1.5 0 0 0 5 19V4.5A1.5 1.5 0 0 1 6.5 3z\"/><path d=\"M5 19V4.5A1.5 1.5 0 0 1 6.5 3H19v14.5H6.5A1.5 1.5 0 0 0 5 19a1.5 1.5 0 0 0 1.5 1.5H19\"/><path d=\"M9 7.5h6M9 11h3.5\"/><path d=\"M15.5 17.5v4l1.25-1 1.25 1v-4\"/>",
    abs: "<circle class=\"f\" cx=\"10\" cy=\"8\" r=\"3.6\"/><circle cx=\"10\" cy=\"8\" r=\"3.6\"/><path d=\"M3.5 20c.6-3.5 3.2-5.4 6.5-5.4 1.1 0 2.1.2 3 .6\"/><circle cx=\"17.6\" cy=\"17.2\" r=\"3.9\"/><path d=\"M17.6 15.3v2l1.3.9\"/>",
    fills: "<circle class=\"f\" cx=\"12\" cy=\"12\" r=\"4.2\"/><path d=\"M4.6 9.2A7.8 7.8 0 0 1 18.3 7\"/><path d=\"M19.2 3.6v4h-4\"/><path d=\"M19.4 14.8A7.8 7.8 0 0 1 5.7 17\"/><path d=\"M4.8 20.4v-4h4\"/>",
    duty: "<circle class=\"f\" cx=\"9\" cy=\"14.5\" r=\"5\"/><path d=\"M14 14.5a5 5 0 1 1-5-5h11.5a.5.5 0 0 1 .5.5v2.3a.5.5 0 0 1-.4.5L14 13.6\"/><circle cx=\"9\" cy=\"14.5\" r=\"1.4\"/><path d=\"M8.5 6.5V4M5.6 7.2 4.4 5.4M11.4 7.2l1.2-1.8\"/>",
    sum: "<rect class=\"f\" x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"4.5\"/><rect x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"4.5\"/><path d=\"M8 16.5v-3M12 16.5v-9M16 16.5v-5.5\"/>",
    out: "<path d=\"M12 3.5v7.5\"/><path d=\"M7.2 6.4a7.6 7.6 0 1 0 9.6 0\"/>",
    tt: "<circle class=\"f\" cx=\"12\" cy=\"12\" r=\"8.6\"/><circle cx=\"12\" cy=\"12\" r=\"8.6\"/><path d=\"M12 7.4V12l3.1 2\"/>",
    exams: "<path class=\"f\" d=\"M6 3.5h9l3.5 3.5v13.5H6z\"/><path d=\"M6 3.5h9l3.5 3.5v13.5H6z\"/><path d=\"M15 3.5V7h3.5\"/><path d=\"m9 13 2 2 4-4.5\"/>",
    staff: "<circle class=\"f\" cx=\"9\" cy=\"8\" r=\"3.3\"/><circle cx=\"9\" cy=\"8\" r=\"3.3\"/><path d=\"M2.8 19.6c.5-3.3 2.8-5.1 6.2-5.1s5.7 1.8 6.2 5.1\"/><path d=\"M15.6 4.9a3.3 3.3 0 0 1 0 6.2M17.6 14.7c2 .5 3.2 2.1 3.6 4.9\"/>",
  };

  const tabIcon = k => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = TAB_ICON[k] || ""; return s; };
  function tabsBar(active) {
    $("#main").classList.toggle("wide", active === "diary" || active === "sum" || active === "exams" || active === "duty" && diaryOn || active === "tt");
    const nav = h("nav.tabs.main", { role: "tablist" }, (office ? [["staff", "היעדרויות", showStaff], ["tt", "מערכת שעות", showTT], ["fills", "מילוי מקום", showFills], ["duty", "תורני חצר", showDuty]]
      : [...(diaryOn ? [["diary", "יומן כיתה", () => showDiary()]] : []), ["abs", "היעדרויות", showHome], ["fills", "מילוי מקום", showFills],
         ...(diaryOn ? [["exams", "מבחנים", () => showDiary("exams")]] : []),
         ...(diaryOn ? [["duty", "חצר", () => showDiary("duty")]] : []),
         ...(diaryOn ? [["sum", "תמונת מצב", () => showDiary("sum")]] : []),
         ...(diaryOn && matchMedia("(max-width: 760px)").matches ? [["out", "ניתוק", () => showDiary("out")]] : [])]).map(([k, t, fn]) =>
      h("button.tab", { type: "button", role: "tab", "aria-selected": active === k ? "true" : "false", class: active === k ? "on" : "",
        on: { click: () => { if (active !== k || k === "out") fn(); } } }, tabIcon(k), h("span.tab-t", null, t))))
    // on a computer the tabs sit in the top bar beside the name, like in פארית; on a phone they are the bar at the bottom
    const top = $("#topTabs");
    if (matchMedia("(min-width: 761px)").matches) { top.replaceChildren(nav); return null; }
    top.replaceChildren();
    return nav;
  }

  function fillRow(x, today) {
    const future = x.date > today;
    const what = [x.classes, x.subject].filter(Boolean).join(" · ") || "שיעור";
    const ctx = { date: x.date, lead: `מילוי מקום ביום ${dayName(x.date)} ${dm(x.date)}, שעה ${x.hour}. הבקשה תגיע למזכירות ולרכז ההיעדרויות.`,
      prefix: `[מילוי מקום ${dm(x.date)} שעה ${x.hour}${x.classes ? ", " + x.classes : ""}] ` };
    const hp = heb(parseISO(x.date));
    return h("div.frow2", { class: future ? "future" : "" },
      h("div.fr-top", null, h("b", null, `${dayName(x.date)} ${dm(x.date)}`), hp ? h("span.fr-heb", null, `${hp.day} ב${hp.month}`) : null,
        h("span", null, `שעה ${x.hour}`),
        x.type === "שעה נוספת" ? h("span.tag", null, "שעה נוספת") : null,
        future ? h("span.tag.soon", null, "בקרוב") : null),
      h("div.fr-what", null, what),
      x.instead ? h("div.fr-inst", null, "במקום ", x.instead) : null,
      h("button.btn.link.fr-fix", { type: "button", on: { click: () => showFix(null, ctx) } }, "יש טעות?"));
  }

  async function showFills() {
    onHome = true; onStaff = false;
    setWho();
    const body = h("div", null, loading("טוען את המילויים שלך…"));
    put($("#main"),
      h("h1", null, "שלום, ", h("span.accent", null, teacher || "")),
      h("p.lead", null, "השעות שמילאת מקום מתחילת שנת הלימודים"),
      tabsBar("fills"), body);
    let r = fillsCache;
    if (r) put(body, h("div.empty", null, "מעדכן…"));
    try { r = fillsCache = await call("myFills"); } catch (ex) { if (!r) { put(body, h("div.empty", null, ex.message)); return; } }
    const all = (r.rows || []).slice().sort((a, b) => b.date.localeCompare(a.date) || b.hour - a.hour);
    const today = r.today || todayISO();
    if (!all.length) {
      put(body, h("div.empty", null, "עוד לא רשומות לך שעות מילוי מקום השנה."),
        r.synced ? h("div.synced", null, `המצב במערכת עודכן לאחרונה: ${r.synced}`) : null);
      return;
    }
    const done = all.filter(x => x.date <= today);
    const month = today.slice(0, 7);
    // first time on this device: open on what is coming, if anything is
    if (!flInit && all.some(x => x.date > today)) { fl.when = "soon"; fl.group = "day"; }
    flInit = true;
    const stats = h("div.fstats", null,
      h("div", null, h("b", null, done.length), h("span", null, "שעות השנה")),
      h("div", null, h("b", null, done.filter(x => x.date.startsWith(month)).length), h("span", null, "החודש")),
      h("div", null, h("b", null, all.length - done.length), h("span", null, "קרובות")));
    const uniq = k => [...new Set(all.map(x => x[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
    const classes = uniq("classes"), whos = uniq("instead");
    const types = [...new Set(all.map(x => x.type))];
    const bar = h("div.fpanel-bar"), list = h("div.groups");

    function groupOf(x) {
      switch (fl.group) {
        case "month": { const d = parseISO(x.date); return [x.date.slice(0, 7), `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, 0]; }
        case "week": { const sun = sundayOf(x.date); return [sun, `שבוע ${dm(sun)}–${dm(addDays(sun, 5))}`, 0]; }
        case "day": { const hp = heb(parseISO(x.date)); return [x.date, `${dayName(x.date)} ${dm(x.date)}${hp ? ` · ${hp.day} ב${hp.month}` : ""}`, 0]; }
        case "cls": return [x.classes || "—", x.classes || "ללא כיתה", 1];
        case "who": return [x.instead || "—", x.instead ? `במקום ${x.instead}` : "ללא מורה נעדר", 1];
        default: return [String(x.hour), `שעה ${x.hour}`, 2];
      }
    }
    function paint() {
      if (fl.cls && !classes.includes(fl.cls)) fl.cls = "";                // gone from the data
      if (fl.who && !whos.includes(fl.who)) fl.who = "";
      if (fl.type && !types.includes(fl.type)) fl.type = "";
      pref.set("fl", { group: fl.group, when: fl.when, type: fl.type, cls: fl.cls, who: fl.who });
      const opt = (key, label, values) => values.length < 2 ? null : fsel(label, fl, key, [["", "הכל"], ...values.map(v => [v, v])], paint);
      const act = [fl.when, fl.type, fl.cls, fl.who].filter(Boolean).length;
      put(bar, h("div.fgrid", null,
        fsel("סיכום לפי", fl, "group", GROUPS, paint),
        fsel("מתי", fl, "when", [["", "הכל"], ["past", "שהיו"], ["soon", "קרובות"]], paint),
        opt("type", "סוג", types), opt("cls", "כיתה", classes), opt("who", "במקום מי", whos)),
        act ? h("button.linkbtn", { type: "button", on: { click: () => { fl.when = fl.type = fl.cls = fl.who = ""; paint(); } } }, "ניקוי הסינון") : null);
      const rows = all.filter(x => (!fl.type || x.type === fl.type) && (!fl.cls || x.classes === fl.cls) && (!fl.who || x.instead === fl.who)
        && (!fl.when || (fl.when === "past" ? x.date <= today : x.date > today)));
      const groups = new Map();
      rows.forEach(x => { const [k, label, mode] = groupOf(x); (groups.get(k) || groups.set(k, { k, label, mode, rows: [] }).get(k)).rows.push(x); });
      const arr = [...groups.values()];
      arr.sort((a, b) => a.mode === 0 ? b.k.localeCompare(a.k) : a.mode === 2 ? Number(a.k) - Number(b.k) : b.rows.length - a.rows.length || a.label.localeCompare(b.label, "he"));
      put(list,
        h("div.glead", null, h("b", null, rows.length), " שעות במסנן הנוכחי"),
        ...(arr.length ? arr.map(g => h("details.group", null,
          h("summary", null, h("span", null, g.label), h("span.count", null, `${g.rows.length} ${g.rows.length === 1 ? "שעה" : "שעות"}`)),
          h("div.glist", null, g.rows.map(x => fillRow(x, today))))) : [h("div.empty", null, "אין שעות שמתאימות לסינון")]));
    }
    paint();
    put(body, h("section.fpanel", null, stats, bar), list,
      h("p.synced", null, "הנתונים לקוחים ממערכת שוטף. אם משהו לא נראה נכון, לחץ על \"יש טעות?\" ליד השורה."),
      r.synced ? h("div.synced", null, `המצב במערכת עודכן לאחרונה: ${r.synced}`) : null);
  }

  // ── the office (המזכירות): the whole staff ───────────────────────────────
  let staff = { items: [], teachers: [], today: "", yearStart: "" };
  const sf = Object.assign({ mode: "day", date: "", who: "", reason: "" }, { mode: (pref.get("sf") || {}).mode });   // a teacher or reason filter never carries over to the next visit (it hid today's absences)
  const subsN = x => Number(String(x.subs || "").split("/")[0]) || 0;
  /** The office does not chase sick notes of absences before this date (and not of months already closed). */
  const OFFICE_NOTES_FROM = "2026-11-01";
  const officeNeedsNote = (x, today) => x.sick && !x.hasNote && !isClosed(x) && x.from <= today
    && x.from >= OFFICE_NOTES_FROM && x.from >= noteCutoff();
  /** "2/5": two of five lessons have a substitute. Needs one when some are missing. */
  const needsSubs = (x, today) => { if (isClosed(x) || (x.to || x.from) < today) return false;
    const [a, b] = String(x.subs || "").split("/").map(Number); return b > 0 && a < b; };
  const ofcCtx = () => ({ items: staff.items, teachers: staff.teachers, yearStart: staff.yearStart, teacher: "" });

  async function showStaff() {
    onHome = true; onStaff = true;
    setWho();
    const body = h("div", null, loading("טוען את כל ההיעדרויות…"));
    put($("#main"),
      h("h1", null, "שלום, ", h("span.accent", null, teacher || "")),
      h("p.lead", null, "כל ההיעדרויות של הצוות. אפשר לדווח, לשנות ולבטל במקום מורה."),
      tabsBar("staff"),
      h("button.btn.primary.wide", { on: { click: () => showForm(null, ofcCtx()) } }, "+ דיווח היעדרות למורה"),
      body);
    let r;
    try { r = await call("staff"); } catch (ex) { put(body, h("div.empty", null, ex.message)); return; }
    staff = r;
    r.items = applyPending(r.items);
    if (r.bt) { officeBt = r.bt; store.set("tp_bt", officeBt); }
    officeNotices();
    if (window.ContactUI && !DEMO) ContactUI.init({ info: () => botCall("contacts"),
      one: async n => { try { return await botCall("contact", { name: n }); } catch (e) { throw new Error("אין מספר למורה הזה בגיליון"); } } });   // WhatsApp / SMS buttons
    const today = r.today || todayISO();
    if (!["day", "week", "month"].includes(sf.mode)) sf.mode = "day";
    sf.date = today;                                  // every visit starts on today
    const reasons = [...new Set(r.items.map(x => x.reason).filter(Boolean))];
    const nav = h("div.date-nav"), bar = h("div.filters"), list = h("div.slips"), sum = h("div.stats"), note = h("div");
    let limit = 40;
    // ── the dates: yesterday / today / tomorrow / this week / this month / any day ──
    const startOfWeek = d => addDays(d, -parseISO(d).getDay());                 // Sunday
    const monthEdges = d => { const x = parseISO(d); return [iso(new Date(x.getFullYear(), x.getMonth(), 1)), iso(new Date(x.getFullYear(), x.getMonth() + 1, 0))]; };
    const rangeOf = () => sf.mode === "week" ? [startOfWeek(sf.date), addDays(startOfWeek(sf.date), 5)]
      : sf.mode === "month" ? monthEdges(sf.date) : [sf.date, sf.date];
    const step = dir => {
      if (sf.mode === "week") sf.date = addDays(sf.date, 7 * dir);
      else if (sf.mode === "month") { const x = parseISO(sf.date); sf.date = iso(new Date(x.getFullYear(), x.getMonth() + dir, 1)); }
      else { let d = addDays(sf.date, dir); if (parseISO(d).getDay() === 6) d = addDays(d, dir); sf.date = d; }
    };
    const go = (mode, date) => { sf.mode = mode; sf.date = date; limit = 40; paint(); };
    const picker = datePicker(sf.date, d => go("day", d), "2020-01-01");
    const chip = (label, on, fn) => h("button.chip", { type: "button", class: on ? "on" : "", on: { click: fn } }, label);
    const inRange = x => { const last = x.to || x.from, [lo, hi] = rangeOf(); return x.from <= hi && last >= lo && !isClosed(x); };
    function paintNav() {
      const [lo, hi] = rangeOf(), md = parseISO(sf.date);
      picker.setValue(sf.date);
      put(nav,
        h("div.chips", null,
          chip("אתמול", sf.mode === "day" && sf.date === addDays(today, -1), () => go("day", addDays(today, -1))),
          chip("היום", sf.mode === "day" && sf.date === today, () => go("day", today)),
          chip("מחר", sf.mode === "day" && sf.date === addDays(today, 1), () => go("day", addDays(today, 1))),
          chip("השבוע", sf.mode === "week" && startOfWeek(sf.date) === startOfWeek(today), () => go("week", today)),
          chip("החודש", sf.mode === "month" && sf.date.slice(0, 7) === today.slice(0, 7), () => go("month", today))),
        h("div.date-row", null,
          h("button.btn.small", { type: "button", "aria-label": "הקודם", on: { click: () => { step(-1); limit = 40; paint(); } } }, "→"),
          picker,
          h("button.btn.small", { type: "button", "aria-label": "הבא", on: { click: () => { step(1); limit = 40; paint(); } } }, "←")),
        sf.mode === "day" ? null : h("div.range-title", null,
          sf.mode === "week" ? `שבוע ${dm(lo)}–${dm(hi)}` : `${MONTHS[md.getMonth()]} ${md.getFullYear()}`));
    }
    function paint() {
      if (sf.who && !r.teachers.some(t => t.name === sf.who)) sf.who = "";
      if (sf.reason && !reasons.includes(sf.reason)) sf.reason = "";
      pref.set("sf", { mode: sf.mode });
      const missingOnly = !!sf.missing, needOnly = !!sf.need;
      const act = [sf.who, sf.reason, missingOnly, needOnly].filter(Boolean).length;
      paintNav();
      put(bar, filterBox(act,
        fsel("מורה", sf, "who", [["", "כל הצוות"], ...r.teachers.slice().sort((a, b) => a.display.localeCompare(b.display, "he")).map(t => [t.name, t.display])], () => { limit = 40; paint(); }),
        reasons.length > 1 ? fsel("סיבה", sf, "reason", [["", "הכל"], ...reasons.map(x => [x, x])], () => { limit = 40; paint(); }) : null,
        h("label.fsel", null, h("span.flabel", null, "שיבוץ"),
          h("select.input.sel", { on: { change: e => { sf.need = e.target.value === "need"; if (sf.need) sf.missing = false; limit = 40; paint(); } } },
            h("option", { value: "" }, "הכל"), h("option", { value: "need", selected: needOnly }, "רק שדורשות שיבוץ"))),
        h("label.fsel", null, h("span.flabel", null, "אישור מחלה"),
          h("select.input.sel", { on: { change: e => { sf.missing = e.target.value === "missing"; if (sf.missing) sf.need = false; limit = 40; paint(); } } },
            h("option", { value: "" }, "הכל"), h("option", { value: "missing", selected: missingOnly }, "רק בלי אישור")))));
      // "needs substitutes" and "no sick note" look at every date; the day buttons look at one period
      const special = needOnly || missingOnly;
      let rows = r.items.filter(x => (special ? !isClosed(x) && (x.to || x.from) >= (needOnly ? today : "0000") : inRange(x))
        && (!sf.who || x.teacher === sf.who) && (!sf.reason || x.reason === sf.reason)
        && (!needOnly || needsSubs(x, today)) && (!missingOnly || officeNeedsNote(x, today)));
      rows = rows.slice().sort((a, b) => a.from.localeCompare(b.from) || a.fromHour - b.fromHour);
      const who = sf.who ? (r.teachers.find(t => t.name === sf.who) || {}).display || sf.who : "";
      if (!special && (sf.who || sf.reason)) {
        put(note, h("div.flash.filt", null, h("span", null, "מסונן: ", [who && `מורה: ${who}`, sf.reason && `סיבה: ${sf.reason}`].filter(Boolean).join(" · ")),
          h("button.linkbtn", { type: "button", on: { click: () => { sf.who = sf.reason = ""; limit = 40; paint(); } } }, "הצגת כל הצוות")));
      }
      else put(note, special ? h("div.flash", null, h("span", null, needOnly ? "מוצגות כל ההיעדרויות שחסרים להן מחליפים, בכל התאריכים." : "מוצגות כל ההיעדרויות בלי אישור מחלה, בכל התאריכים."),
        h("button.linkbtn", { type: "button", on: { click: () => { sf.need = sf.missing = false; limit = 40; paint(); } } }, "חזרה לתאריכים")) : null);
      put(list, ...(rows.length ? rows.slice(0, limit).map(staffSlip) : [h("div.empty", null, special ? "אין היעדרויות שמתאימות" : sf.mode === "day" ? "אין היעדרויות ביום הזה" : "אין היעדרויות בתקופה הזאת")]),
        rows.length > limit ? h("button.btn.wide", { type: "button", on: { click: () => { limit += 40; paint(); } } }, `הצגת עוד (${rows.length - limit})`) : null);
      const away = r.items.filter(x => !isClosed(x) && x.from <= today && (x.to || x.from) >= today);
      const nNeed = r.items.filter(x => needsSubs(x, today)).length;
      const nNote = r.items.filter(x => officeNeedsNote(x, today)).length;
      put(sum,
        h("div.stat", null, h("b", null, new Set(away.map(x => x.teacher)).size), h("span", null, "נעדרים היום")),
        h("button.stat", { type: "button", class: nNeed ? "warn" : "", on: { click: () => { sf.need = !sf.need; if (sf.need) sf.missing = false; limit = 40; paint(); } } },
          h("b", null, nNeed), h("span", null, sf.need ? "דורשות שיבוץ ✓" : "דורשות שיבוץ")),
        h("button.stat", { type: "button", class: nNote ? "warn" : "", on: { click: () => { sf.missing = !sf.missing; if (sf.missing) sf.need = false; limit = 40; paint(); } } },
          h("b", null, nNote), h("span", null, sf.missing ? "בלי אישור ✓" : "בלי אישור מחלה")));
    }
    sf.missing = false; sf.need = false;
    paint();
    const syncBtn = h("button.linkbtn", { type: "button", on: { click: async () => {
      syncBtn.disabled = true; syncBtn.textContent = "מרענן מול שוטף…";
      try { await botCall("refresh"); await sleep(7000); } catch (e) { toast("לא הצלחתי לרענן עכשיו. אפשר לנסות שוב בעוד רגע", true); }
      showStaff();
    } } }, "רענון עכשיו");
    put(body, nav, sum, note, bar, list, r.synced ? h("div.synced", null, `המצב במערכת עודכן לאחרונה: ${r.synced} · מתעדכן אוטומטית כל 15 דקות · `, syncBtn) : null);
  }

  function staffSlip(x) {
    if (x.pending) return pendingCard(x);
    const range = x.to && x.to !== x.from;
    const d1 = parseISO(x.from), hp = heb(d1);
    const closed = isClosed(x);
    const [label, tone] = x.kind === "office" ? ["נרשם במערכת", "ok"] : statusOf(x.status);
    const n = subsN(x), notes = x.notes || [];
    const actions = [];
    if (!closed) {
      // also for absences that already happened: the office can fix who covered which hour afterwards (as in פארית)
      const need = needsSubs(x, staff.today || todayISO());
      actions.push(h("button.btn", { class: need ? "primary" : "", on: { click: () => x.absenceId ? showAssign(x)
        : modal("עוד לא נרשמה בשוטף", "אפשר לשבץ אחרי שההיעדרות תירשם בשוטף. זה לוקח כמה דקות. נסה שוב בעוד רגע.") } }, need ? "שיבוץ מחליפים" : "עריכת שיבוצים"));
      actions.push(h("button.btn", { on: { click: () => showForm(x, ofcCtx()) } }, "שינוי"));
      actions.push(h("button.btn.danger", { on: { click: () => staffCancel(x) } }, "ביטול"));
      if (x.sick) actions.push(h("button.btn.attach", { on: { click: () => chooseFile(file =>
        background("מעלה את אישור המחלה", () => uploadNote(x, file, { office: true }), { okText: "✓ האישור צורף" })) } }, x.hasNote ? "צירוף קובץ נוסף" : "צירוף אישור מחלה"));
    }
    const noteRow = x.hasNote ? h("div.slip-badges", null, h("span.badge.ok", null, "✓ אישור מחלה צורף"),
      notes.map((m, i) => h("button.linkbtn", { on: { click: () => downloadNote(m, true) } }, notes.length > 1 ? `הורדה ${i + 1}` : "הורדה")),
      closed ? null : h("button.linkbtn", { on: { click: () => staffReplaceNote(x) } }, "החלפת הקובץ"))
      : officeNeedsNote(x, staff.today || todayISO()) ? h("div.slip-badges", null, h("span.badge.bad", null, "חסר אישור מחלה")) : null;
    return h("div.slip", { class: closed ? "closed" : "" },
      h("div.slip-who", null, x.display || x.teacher),
      h("div.slip-top", null,
        h("div.slip-date", null, ...slipDate(x, d1, hp, range)),
        h("span.tag", { class: tone }, label),
        h("span.src", null, x.source === "המשרד" || x.kind === "office" ? "עודכן במשרד" : "דווח על ידי המורה")),
      h("div.slip-meta", null, hp ? h("span.civil", null, `${d1.getDate()} ב${MONTHS[d1.getMonth()]}${range ? ` – ${dm(x.to)}` : ""}`) : null,
        h("span", null, hoursText(x.fromHour, x.toHour)), h("span", null, x.reason)),
      x.note ? h("div.slip-note", null, x.note) : null,
      x.subs ? h("div.slip-badges", null, needsSubs(x, staff.today || todayISO())
        ? h("span.badge.bad", null, `חסרים מחליפים (${x.subs})`) : h("span.badge.ok", null, `מחליפים: ${x.subs}`)) : null,
      noteRow,
      actions.length ? h("div.slip-actions", null, actions) : null);
  }

  // ── yard duty (the office): who is on duty, and the alert for lessons without a substitute ──
  /** A read-only question to the bot's direct line (the card made by the sheet). */
  async function officeRead(op, extra = {}) {
    if (DEMO) {
      const slots = [{ from: "07:45", to: "08:15", place: "", days: { 0: ["מנחם אפרתי"], 1: ["ערן פלדמן"], 2: ["שניאור חביב"], 3: ["ערן פלדמן"], 4: ["מנחם אפרתי"], 5: ["ערן פלדמן"] } },
        { from: "10:10", to: "10:30", place: "מגרשים דשא", days: { 0: ["נחום שטרסברג", "יעקב אוריאל ברוך"], 1: ["מנדי גרינפלד", "ברוך לינשה"], 2: ["שמואל קרישר", "שניאור חביב"], 3: ["שניאור חביב", "אברהם בוכריס"], 4: ["ברוך לינשה", "מנדי גרינפלד"], 5: ["יעקב אוריאל ברוך", "ניר צוקרמן"] } }];
      return op === "duty" ? { ok: true, now: "09:00", day: new Date().getDay(), slots }
        : { ok: true, now: "09:00", duty: [], gaps: [{ teacher: "סגל ארי", hour: 3, at: "10:30", lesson: "גמרא" }] };
    }
    if (!CFG.botUrl || !officeBt) throw new Error("הבוט לא זמין כרגע");
    let res;
    try { res = await fetch(CFG.botUrl + "/office", { method: "POST", body: JSON.stringify({ bt: officeBt, op, ...extra }) }); }
    catch (e) { throw new Error("הבוט לא זמין כרגע"); }
    const q = await res.json().catch(() => ({}));
    if (!res.ok || !q.ok) throw new Error(q.error === "expired" ? "צריך להיכנס מחדש" : /[א-ת]/.test(q.error || "") ? q.error : "לא הצלחתי לקרוא את הנתונים");
    return q;
  }
  /** The school's timetable and "who is free": פארית's own screen, in a frame, speaking to the bot with the office's card. */
  function showTT() {
    onHome = false; onStaff = false;
    setWho();
    $("#main").classList.add("wide");
    put($("#main"), tabsBar("tt"), DEMO ? h("div.empty", null, "מערכת השעות לא זמינה במצב הדגמה.")
      : h("iframe.dy-frame", { src: "office/index.html#bt=" + encodeURIComponent(officeBt), title: "מערכת שעות", loading: "eager" }));
  }
  async function showDuty() {
    onHome = false; onStaff = false;
    setWho();
    const out = h("div", null, loading("טוען את לוח התורנות…"));
    put($("#main"), h("h1", null, "מי תורן חצר"), tabsBar("duty"), out);
    try { DutyUI.view(out, await officeRead("duty"), { admin: () => officeRead("admin"), save: (op, p) => officeRead(op, p) }); } catch (ex) { put(out, h("div.empty", null, ex.message)); }
  }
  let ntTimer = null;
  async function officeNotices() {
    try { const r = await officeRead("notices"); DutyUI.notices(r); } catch (e) { /* the page works without it */ }
    if (!ntTimer) ntTimer = setInterval(() => { if (office && !document.hidden) officeNotices(); }, 120000);
  }

  // ── substitutes (the office) ─────────────────────────────────────────────
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  /** The page cannot reach שוטף. The request goes through the sheet to the bot, which answers within seconds. */
  async function assignReq(op, p) {
    // First the direct line to the bot (fast). If it is unreachable or the card is not accepted,
    // the same request goes the long way, through the sheet.
    if (CFG.botUrl && officeBt && !DEMO) {
      try {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
        const res = await fetch(CFG.botUrl + "/office", { method: "POST", body: JSON.stringify({ bt: officeBt, op, ...p }), signal: ctl.signal });
        clearTimeout(t);
        if (res.ok) {
          const q = await res.json();
          if (!q.ok) throw Object.assign(new Error(q.error || "הפעולה נכשלה"), { final: true });
          return q;
        }
      } catch (ex) { if (ex.final) throw ex; /* no answer: take the long way */ }
    }
    return assignViaSheet(op, p);
  }
  async function assignViaSheet(op, p) {
    const r = await call("oAssign", { op, ...p });
    const t0 = Date.now(); let fails = 0;
    for (;;) {
      await sleep(600);
      let q;
      try { q = await call("oAssignPoll", { req: r.req }); }
      catch (ex) { if (++fails > 3 || /להזדהות/.test(ex.message)) throw ex; continue; }
      if (q.status === "done") { if (!q.result.ok) throw new Error(q.result.error || "הפעולה נכשלה"); return q.result; }
      if (Date.now() - t0 > 60000) throw new Error("הבוט לא ענה. נסה שוב בעוד רגע");
    }
  }
  const FREE_TAGS = ["פנוי", "פרטני", "שהייה", "ישיבת צוות", "תפקיד", "גמול"];

  function picker(title, groups, onPick, extra) {
    const back = h("div.modal-back", { role: "presentation" });
    const close = () => { back.remove(); document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape") close(); };
    const box = h("div.modal.picker", { role: "dialog", "aria-modal": "true", "aria-label": title },
      h("h3", null, title),
      h("div.pick-list", null, groups.filter(g => g.items.length).map(g => h("div.pick-group", null, h("div.pick-head", null, g.label),
        g.items.map(t => h("div.pick-row", null, h("button.pick-item", { type: "button", disabled: t.g === "נעדר", on: { click: () => { close(); onPick(t); } } },
          h("span", null, t.n), h("span.tag", { class: t.g === "פנוי" ? "ok" : "" }, t.g)),
          (extra && t.g !== "נעדר" ? extra(t) : null) || (window.ContactUI ? ContactUI.spacer() : null)))))),
      h("div.modal-actions", null, h("button.btn", { type: "button", on: { click: close } }, "ביטול")));
    back.append(box);
    back.addEventListener("click", e => { if (e.target === back) close(); });
    document.addEventListener("keydown", esc);
    document.body.append(back);
  }

  function showAssign(x) {
    onHome = false; onStaff = false;
    const today = staff.today || todayISO(), last = x.to || x.from;
    const days = [];
    for (let d = x.from; d <= last && days.length < 31; d = addDays(d, 1)) if (parseISO(d).getDay() !== 6) days.push(d);
    let day = days.find(d => d >= today) || days[days.length - 1], hours = [], seq = 0;
    const byDay = {};      // the hours already loaded, so going back to a day is instant
    const dayBar = h("div.chips"), body = h("div.slips");
    const paintDays = () => put(dayBar, ...days.map(d => h("button.chip", { type: "button", class: d === day ? "on" : "",
      on: { click: () => { day = d; paintDays(); load(); } } }, `${dayName(d)} ${dm(d)}`)));
    async function load() {
      const my = ++seq, d = day;
      if (byDay[d]) { hours = byDay[d]; paint(); } else put(body, loading("טוען את השעות משוטף…"));
      try {
        const r = await assignReq("hours", { absenceId: x.absenceId, date: d });
        if (my !== seq) return;
        hours = byDay[d] = r.hours || []; paint();
      } catch (ex) {
        if (my !== seq || byDay[d]) return;      // a failed refresh keeps showing what was loaded
        put(body, h("div.empty", null, ex.message), h("button.btn.wide", { type: "button", on: { click: load } }, "לנסות שוב"));
      }
    }
    let inflight = 0;
    /** The wish is sent in the background and the screen is free at once: the next hour can be assigned
     *  while this one is still on its way. Each hour shows its own waiting state. */
    async function run(hr, pending, label, work, okText, apply) {
      if (hr.pending) { toast("הפעולה על השעה הזאת עוד בדרך"); return; }
      inflight++; seq++;        // seq: an older refresh that is still on its way must not overwrite this
      delete hr.err; hr.pending = pending; paint();
      const res = await background(label, async () => {
        try { return await work(); } catch (ex) { hr.err = ex.message; throw ex; }
      }, { okText });
      inflight--; delete hr.pending;
      if (res && apply) apply(res);
      paint();
      if (!res && !inflight) load();        // something failed and nothing else is waiting: show what שוטף says now
    }
    function pick(hr) {
      const t = hr.t || [];
      picker(`שעה ${hr.hour}: מי ימלא מקום?`, [
        { label: "פנוי", items: t.filter(y => y.g === "פנוי") },
        { label: "מורים זמינים אחרים", items: t.filter(y => FREE_TAGS.includes(y.g) && y.g !== "פנוי") },
        { label: "תפוסים", items: t.filter(y => !FREE_TAGS.includes(y.g)) }], y => {
        const go = () => run(hr, `⏳ משבץ את ${y.n}…`, `משבץ את ${y.n}`, () => assignReq("assign", { absenceId: x.absenceId, date: day, hour: hr.hour, teacherId: y.i }),
          `✓ ${y.n} שובץ בשעה ${hr.hour}`, res => { hr.sub = res.teacher || y.n; (hr.t || []).forEach(z => { if (z.i === y.i) z.g = "משובץ"; }); });
        if (y.g !== "פנוי") modal("לאשר את השיבוץ?", `${y.n} מסומן "${y.g}" בשעה ${hr.hour}. לשבץ בכל זאת?`, [["כן, לשבץ", go, "primary"], ["לא", null, ""]]);
        else go();
      }, y => window.ContactUI ? ContactUI.button("before", y.n, () => ({ date: day, hours: [hr.hour], cls: ContactUI.cls(hr.lesson), absent: x.teacher }), m => toast(m, true)) : null);
    }
    function card(hr) {
      return h("div.slip", null,
        h("div.slip-top", null, h("div.slip-date", null, `שעה ${hr.hour}`), hr.lesson ? h("span.muted", null, hr.lesson) : null),
        h("div.slip-badges", null, hr.pending ? h("span.badge", null, hr.pending)
          : hr.sub ? h("span.badge.ok", null, `משובץ: ${hr.sub}`) : h("span.badge.bad", null, "לא משובץ"),
          hr.err && !hr.pending ? h("span.badge.bad", null, `לא בוצע: ${hr.err}`) : null),
        hr.pending ? null : h("div.slip-actions", null,
          h("button.btn", { type: "button", class: hr.sub ? "" : "primary", on: { click: () => pick(hr) } }, hr.sub ? "החלפה" : "שיבוץ"),
          hr.sub && window.ContactUI ? ContactUI.button("after", hr.sub, () => {
            const cls = ContactUI.cls(hr.lesson), same = hours.filter(z => z.sub === hr.sub && ContactUI.cls(z.lesson) === cls).map(z => z.hour);
            return { date: day, hours: same.length ? same : [hr.hour], cls, absent: x.teacher };
          }, m => toast(m, true)) : null,
          hr.sub ? h("button.btn.danger", { type: "button", on: { click: () => modal("ביטול השיבוץ", `לבטל את השיבוץ של ${hr.sub} בשעה ${hr.hour}?`, [
            ["כן, לבטל", () => run(hr, `⏳ מבטל את השיבוץ של ${hr.sub}…`, "מבטל את השיבוץ", () => assignReq("unassign", { absenceId: x.absenceId, date: day, hour: hr.hour }),
              `✓ השיבוץ בשעה ${hr.hour} בוטל`, () => { hr.sub = ""; }), "primary danger-fill"], ["לא", null, ""]]) } }, "ביטול שיבוץ") : null));
    }
    function paint() {
      put(body, ...(hours.length ? hours.map(card) : [h("div.empty", null, "אין ביום הזה שיעורים עם כיתה, ולכן אין מה לשבץ.")]),
        h("p.synced", null, "השינויים נרשמים בשוטף מיד. המונה ברשימת ההיעדרויות מתעדכן תוך כמה דקות."));
    }
    put($("#main"),
      h("h1", null, "שיבוץ ", h("span.accent", null, "מחליפים")),
      h("p.lead", null, `${x.display || x.teacher} · ${hoursText(x.fromHour, x.toHour)}`),
      h("div.page", null, days.length > 1 ? h("div.field", null, h("span.label", null, "איזה יום?"), dayBar) : null, body,
        h("div.row", { style: "justify-content:center;margin-top:8px" }, h("button.btn.link", { type: "button", on: { click: showStaff } }, "חזרה לרשימה"))));
    paintDays(); load();
  }

  function staffCancel(x) {
    const n = subsN(x);
    const ref = { row: x.row || "", absenceId: x.absenceId || "" };
    modal("ביטול היעדרות", `לבטל את ההיעדרות של ${x.display || x.teacher} ב${dayName(x.from)} ${dm(x.from)}?` +
      (n ? ` שים לב: כבר שובצו מחליפים (${x.subs}), והשיבוצים יימחקו בשוטף.` : ""), [
      ["כן, לבטל", () => sendInBackground({ kind: "cancel", ...ref, label: "⏳ מבטל…" }, { act: "oCancel", payload: ref },
        () => call("oCancel", ref), { label: "מבטל את ההיעדרות", okText: "✓ הביטול נשלח. יירשם בשוטף תוך כמה דקות", back: showStaff }), "primary danger-fill"],
      ["לא", null, ""]]);
  }
  function staffReplaceNote(x) {
    modal("החלפת אישור המחלה", "הקובץ החדש יחליף את הקובץ שצורף להיעדרות הזאת. להמשיך?", [
      ["בחירת קובץ חדש", () => chooseFile(file => background("מחליף את הקובץ",
        () => uploadNote(x, file, { office: true, replace: true }), { okText: "✓ האישור הוחלף" })), "primary"],
      ["ביטול", null, ""]]);
  }

  // ── my diary: the SAME screens and code as יומן מורה (built by tools/build_teacher_diary.py in the bot's folder),
  //    shown inside this page. It speaks to the bot's /diary line with the teacher's own סמארט סקול login. ──────
  function showDiary(go = "") {
    onHome = false; onStaff = false;
    setWho();
    $("#main").classList.add("wide");
    const dev = new URLSearchParams(location.search);            // local testing: a card and a bot address given in the address
    const src = "diary/index.html" + (dev.get("dt") ? "?" + new URLSearchParams({ bot: dev.get("bot") || "", dt: dev.get("dt") }) : "") + (go ? "#" + go : "");
    put($("#main"), tabsBar(go === "sum" || go === "duty" || go === "exams" ? go : "diary"),
      DEMO && !dev.get("dt") ? h("div.empty", null, "היומן האישי לא זמין במצב הדגמה.")
        : h("iframe.dy-frame", { src, title: "יומן כיתה", loading: "eager" }));
  }

  // ── demo data (?demo=1) ──────────────────────────────────────────────
  const T = todayISO();
  const demoItems = [
    { kind: "report", row: 7, from: nextSchoolDay(addDays(T, 1)), to: nextSchoolDay(addDays(T, 1)), fromHour: 1, toHour: 10, reason: "מחלה", note: "", status: "הוזן בשוטף", absenceId: "1", source: "המורה", sick: true, hasNote: false, subs: "2/5", lock: "" },
    { kind: "report", row: 9, from: nextSchoolDay(addDays(T, 6)), to: nextSchoolDay(addDays(T, 7)), fromHour: 3, toHour: 10, reason: "אחר", note: "השתלמות", status: "חדש", absenceId: "", source: "המורה", sick: false, hasNote: false, lock: "" },
    { kind: "office", from: nextSchoolDay(addDays(T, 3)), to: nextSchoolDay(addDays(T, 3)), fromHour: 5, toHour: 6, reason: "אחר", absenceId: "3", source: "המשרד", sick: false, hasNote: false, lock: "office" },
    { kind: "report", row: 4, from: addDays(T, -12), to: addDays(T, -12), fromHour: 1, toHour: 10, reason: "מחלה", status: "הוזן בשוטף", absenceId: "5", source: "המורה", sick: true, hasNote: true, notes: [{ n: 2, name: "ישראלי 3.11.png" }], subs: "5/5", lock: "past" },
    { kind: "report", row: 3, from: addDays(T, -30), to: addDays(T, -29), fromHour: 1, toHour: 10, reason: "מחלת ילד", status: "הוזן בשוטף", absenceId: "6", source: "המורה", sick: true, hasNote: false, lock: "past" },
    { kind: "office", from: addDays(T, -45), to: addDays(T, -45), fromHour: 4, toHour: 8, reason: "מחלה", absenceId: "7", source: "המשרד", sick: true, hasNote: false, lock: "office" },
  ];
  let demoOffice = false, demoReq = 0; const demoQ = {}, demoSub = {};
  async function demo(action, body) {
    await new Promise(r => setTimeout(r, ["report", "change", "fix", "note", "cancel", "oReport", "oChange", "oCancel", "oNote"].includes(action) ? 2500 : 350));
    if (action === "login") {
      demoOffice = /אבי/.test(body.name || "");
      return { ok: true, token: "demo", teacher: demoOffice ? "אבי צורי" : "ישראל ישראלי", role: demoOffice ? "office" : "", diary: !demoOffice };
    }
    if (action === "staff") return { ok: true, today: T, yearStart: addDays(T, -80), synced: "15/11/2026 19:40",
      teachers: [{ name: "ישראלי ישראל", display: "ישראל ישראלי" }, { name: "כהן לוי", display: "לוי כהן" }, { name: "ברק דוד", display: "דוד ברק" }],
      items: demoItems.map(x => ({ ...x, teacher: "ישראלי ישראל", display: "ישראל ישראלי" })).concat([
        { kind: "report", row: 12, teacher: "כהן לוי", display: "לוי כהן", from: T, to: T, fromHour: 1, toHour: 10, reason: "מחלת ילד", note: "", status: "הוזן בשוטף", absenceId: "9", source: "המורה", sick: true, hasNote: false, subs: "3/6", lock: "subs" },
        { kind: "office", teacher: "ברק דוד", display: "דוד ברק", absenceId: "11", from: addDays(T, 2), to: addDays(T, 2), fromHour: 2, toHour: 4, reason: "אחר", source: "המשרד", sick: false, hasNote: false, lock: "office" }]) };
    if (action === "oReport") return { ok: true, row: 98 };
    if (action === "oAssign") { const id = "d" + (++demoReq); demoQ[id] = body; return { ok: true, req: id }; }
    if (action === "oAssignPoll") {
      const q = demoQ[body.req] || {}, T2 = [{ i: "1", n: "אריאל אמסילי", g: "פנוי" }, { i: "2", n: "מנחם אפרתי", g: "פרטני" },
        { i: "3", n: "יוסף חורושוכין", g: "תפוס" }, { i: "4", n: "דוד ברק", g: "נעדר" }];
      if (q.op === "assign") demoSub[q.hour] = T2.find(t => t.i === q.teacherId).n;
      if (q.op === "unassign") delete demoSub[q.hour];
      return { ok: true, status: "done", result: { ok: true, hours: [2, 3, 4].map(n => ({ hour: n, lesson: "ד1 חומש", sub: demoSub[n] || "", t: T2 })) } };
    }
    if (action === "mine") return { ok: true, office: demoOffice, diary: !demoOffice, teacher: demoOffice ? "אבי צורי" : "ישראל ישראלי", items: demoItems, synced: "15/11/2026 19:40", today: T,
      fixes: [{ at: "10/11/2026 08:12", date: addDays(T, -45), text: "הייתי רק עד שעה 6", status: "טופל", answer: "תוקן, השעות עודכנו" },
              { at: "15/11/2026 18:30", date: nextSchoolDay(addDays(T, 3)), text: "לא נעדרתי בשעה 6", status: "נשלח למנדי", answer: "" }] };
    if (action === "myFills") return { ok: true, today: T, synced: "15/11/2026 19:40", rows: [
      { id: "1", date: addDays(T, -2), hour: 3, classes: "ד1", subject: "חומש", instead: "כהן לוי", type: "מילוי מקום" },
      { id: "2", date: addDays(T, -2), hour: 4, classes: "ד1", subject: "חשבון", instead: "כהן לוי", type: "מילוי מקום" },
      { id: "3", date: addDays(T, -9), hour: 2, classes: "ה2", subject: "אנגלית", instead: "ברק דוד", type: "מילוי מקום" },
      { id: "4", date: addDays(T, -20), hour: 6, classes: "ו1", subject: "גמרא", instead: "", type: "שעה נוספת" },
      { id: "5", date: addDays(T, -45), hour: 1, classes: "ד1", subject: "חומש", instead: "כהן לוי", type: "מילוי מקום" },
      { id: "6", date: addDays(T, 2), hour: 5, classes: "ה2", subject: "הלכה", instead: "ברק דוד", type: "מילוי מקום" }] };
    if (action === "noteFile") return { ok: true, name: "ישראלי 3.11.png", mime: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" };
    if (action === "reason") return { ok: true };
    if (action === "fix") return { ok: true, fix: { at: "15/11/2026 19:45", date: body.date, text: body.text, status: "חדש", answer: "" } };
    if (action === "report") return { ok: true, row: 99 };
    if (action === "oNoteFile") return demo("noteFile", body);
    return { ok: true };
  }

  // ── start ────────────────────────────────────────────────────────────
  if (token && teacher) { landing(); setTimeout(resumeOutbox, 1500); } else showLogin(CFG.scriptUrl || DEMO ? "" : "הדף עוד לא מחובר לגיליון.");
})();
