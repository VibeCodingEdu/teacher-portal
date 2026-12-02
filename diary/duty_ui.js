/* Yard duty (תורנות חצר) and the alert for lessons without a substitute. One file, used by פארית, מעקבית/צורית and the diary.
   window.DutyUI.notices(data)  -> the small glass cards (duty today / lessons without a substitute)
   window.DutyUI.view(root, data) -> the "מי תורן חצר" screen: by day, by hour, by week */
(function () {
  const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"];
  const h = (tag, attrs, ...kids) => {
    const [name, ...cls] = tag.split(".");
    const el = document.createElement(name || "div");
    if (cls.length) el.className = cls.join(" ");
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "class") el.className = (el.className + " " + v).trim();     // add to the classes of the tag, never replace them
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  };
  const ltr = t => h("bdi", { dir: "ltr" }, t);
  const at = p => p === "דשא" ? "בדשא" : p === "מגרשים" ? "במגרשים" : p;      // "where am I standing"

  const css = document.createElement("style");
  css.textContent = `
  .ad{display:grid;gap:.7rem}.ad-bar{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap;margin:.2rem 0 .7rem}.ad-chk{font-size:.9rem;color:var(--ink-2);display:flex;align-items:center;gap:.35rem}
  .ad-list{display:grid;gap:.5rem}.ad-row{display:flex;gap:.7rem;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:.7rem .8rem;border-radius:14px;background:color-mix(in srgb,var(--ink) 5%,transparent)}
  .ad-row.edit{display:block}.ad-row.cancelled .ad-main{opacity:.5;text-decoration:line-through}.ad-row.cancelled .ad-canc{text-decoration:none}
  .ad-main{flex:1;min-width:12rem}.ad-date{font-weight:700}.ad-date small,.ad-title small{font-weight:400;color:var(--ink-2)}.ad-title{margin-top:.15rem}
  .ad-kind{display:inline-block;font-size:.72rem;font-weight:700;padding:.05rem .5rem;border-radius:999px;color:#fff;background:#8b7cf6}.ad-kind.off{background:#ef3d4f}.ad-kind.short{background:#ff8a1c}
  .ad-canc{display:inline-block;margin-inline-start:.5rem;font-size:.75rem;color:#ef3d4f;font-weight:700}
  .ad-acts{display:flex;gap:.5rem;flex-wrap:wrap}.ad-btn{border:0;border-radius:999px;padding:.5rem 1rem;font:inherit;font-size:.9rem;font-weight:700;cursor:pointer;color:var(--accent,#2563eb);background:color-mix(in srgb,var(--accent,#2563eb) 12%,transparent)}
  .ad-btn.primary{color:#fff;background:var(--accent,#2563eb)}.ad-btn:disabled{opacity:.4;cursor:default}
  .ad-form{display:grid;gap:.6rem}.ad-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.6rem}.ad-f{display:grid;gap:.2rem;font-size:.8rem;color:var(--ink-2)}.ad-f.ad-hide{display:none}
  .ad input[type=text]{font:inherit;font-size:.95rem;min-height:40px;border:0;border-radius:12px;padding:0 .7rem;color:var(--ink);background:color-mix(in srgb,var(--ink) 8%,transparent);width:100%;box-sizing:border-box}
  .ad-times{display:flex;align-items:center;gap:.4rem;width:100%}.ad-times .xp-time{min-width:6.2rem}.ad-times small{color:var(--ink-2)}.ad-x{margin-inline-start:auto;border:0;background:transparent;color:#ef3d4f;font-size:1.05rem;cursor:pointer;padding:.3rem .5rem}
  .ad-row.slot{display:grid}.ad-names{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:.5rem;margin-top:.5rem}
  .ad-btn.danger{color:#ef3d4f;background:color-mix(in srgb,#ef3d4f 12%,transparent)}.ad-q{font-size:.9rem;font-weight:700;align-self:center}.ad-inl{display:flex;gap:.4rem}
  .xp-btn{display:inline-flex;align-items:center;gap:.5rem;min-height:40px;padding:0 .8rem;border:0;border-radius:12px;font:inherit;font-size:.95rem;color:var(--ink);background:color-mix(in srgb,var(--ink) 8%,transparent);cursor:pointer;text-align:start;width:100%;box-sizing:border-box}
  .xp-btn small{color:var(--ink-2)}.xp-btn.empty{color:var(--ink-2)}.xp-ic{font-size:.95rem}.xp-time{width:auto}.xp-name{justify-content:space-between}
  .xp-scrim{position:fixed;inset:0;z-index:129;background:rgba(10,20,50,.25);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
  .xp-pop{position:fixed;z-index:130;inset-inline:8px;bottom:8px;max-height:78vh;overflow-y:auto;border-radius:26px;padding:10px 14px calc(14px + env(safe-area-inset-bottom));color:var(--ink);
    background:linear-gradient(165deg,rgba(255,255,255,.98),rgba(240,245,255,.97));box-shadow:inset 0 1px 0 #fff,0 -20px 60px -20px rgba(20,40,100,.5);direction:rtl}
  @media(min-width:761px){.xp-pop{inset-inline:auto;bottom:auto;width:21rem;border-radius:22px;box-shadow:inset 0 1px 0 #fff,0 18px 50px -12px rgba(20,40,100,.45)}}
  @media(prefers-color-scheme:dark){:root:not([data-theme="light"]) .xp-pop{background:linear-gradient(165deg,#252b3d,#1d2232)}}:root[data-theme="dark"] .xp-pop{background:linear-gradient(165deg,#252b3d,#1d2232)}
  .xp-grab{width:40px;height:5px;border-radius:9px;background:color-mix(in srgb,var(--ink) 18%,transparent);margin:0 auto 10px}
  .xp-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:.4rem}.xp-title{text-align:center;display:grid}.xp-title small{color:var(--ink-2)}
  .xp-nav{width:38px;height:38px;border:0;border-radius:50%;font-size:1.3rem;line-height:1;color:var(--accent,#2563eb);background:color-mix(in srgb,var(--accent,#2563eb) 12%,transparent);cursor:pointer}
  .xp-wk,.xp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center}.xp-wk span{font-size:.75rem;color:var(--ink-2);padding:.2rem 0}
  .xp-day{border:0;border-radius:12px;padding:.35rem 0;display:grid;line-height:1.15;color:var(--ink);background:transparent;cursor:pointer;font:inherit}.xp-day b{font-size:1rem}.xp-day small{font-size:.68rem;color:var(--ink-2)}
  .xp-day:hover{background:color-mix(in srgb,var(--accent,#2563eb) 12%,transparent)}.xp-day.sat{opacity:.55}.xp-day.today{box-shadow:inset 0 0 0 1.5px var(--accent,#2563eb)}
  .xp-day.sel{background:var(--accent,#2563eb);color:#fff}.xp-day.sel small{color:#fff}
  .xp-lab{font-size:.8rem;color:var(--ink-2);margin:.5rem 0 .3rem}.xp-chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(3.2rem,1fr));gap:6px}
  .xp-chip{border:0;border-radius:12px;min-height:38px;font:inherit;font-weight:700;color:var(--ink);background:color-mix(in srgb,var(--ink) 7%,transparent);cursor:pointer}.xp-chip.sel{color:#fff;background:var(--accent,#2563eb)}
  .xp-pop input[type=text]{width:100%;box-sizing:border-box;min-height:42px;border:0;border-radius:12px;padding:0 .8rem;font:inherit;color:var(--ink);background:color-mix(in srgb,var(--ink) 8%,transparent);margin-bottom:.5rem}
  .xp-list{display:grid;gap:4px;max-height:50vh;overflow-y:auto}.xp-item{border:0;border-radius:12px;min-height:42px;padding:0 .8rem;text-align:start;font:inherit;color:var(--ink);background:transparent;cursor:pointer}
  .xp-item:hover{background:color-mix(in srgb,var(--accent,#2563eb) 10%,transparent)}.xp-item.sel{color:#fff;background:var(--accent,#2563eb)}.xp-item.none{color:#ef3d4f}.xp-item.add{color:var(--accent,#2563eb);font-weight:700}
  .xp-seg{display:flex;gap:4px;padding:3px;border-radius:14px;background:color-mix(in srgb,var(--ink) 7%,transparent)}.xp-seg button{flex:1;border:0;border-radius:11px;min-height:38px;font:inherit;font-weight:700;color:var(--ink-2);background:transparent;cursor:pointer}
  .xp-seg button[aria-pressed=true]{color:var(--ink);background:var(--card,#fff);box-shadow:0 1px 4px rgba(0,0,0,.12)}
  .ad-status{min-height:1.3em;font-size:.9rem;color:var(--ink-2)}.ad-status.bad{color:#ef3d4f;font-weight:700}.ad-stamp,.ad-hint{font-size:.8rem;color:var(--ink-2);margin:.5rem 0 0}
  .nt-host{position:fixed;inset-inline:0;top:max(.6rem,env(safe-area-inset-top,0px));z-index:60;display:grid;gap:.5rem;justify-items:center;padding-inline:.75rem;pointer-events:none}
  .nt-card{pointer-events:auto;width:min(26rem,100%);display:flex;gap:.7rem;align-items:flex-start;padding:.8rem .9rem;border-radius:16px;color:var(--ink);
    background:color-mix(in srgb,var(--surface,var(--sheet,#fff)) 72%,transparent);-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);
    border:1px solid color-mix(in srgb,var(--accent) 35%,transparent);box-shadow:0 8px 28px rgba(16,24,40,.18);animation:ntIn .28s ease-out}
  .nt-card.gap{border-color:color-mix(in srgb,var(--danger,var(--bad,#c23b3b)) 45%,transparent)}
  .nt-ico{font-size:1.35rem;line-height:1.2}.nt-body{flex:1;min-width:0}.nt-body b{display:block;font-size:1rem;margin-bottom:.15rem}
  .nt-body p{margin:.1rem 0 0;font-size:.92rem;color:var(--ink-2)}
  .nt-x{flex:none;align-self:center;border:0;border-radius:999px;padding:.45rem .8rem;min-height:2.25rem;font:inherit;font-weight:600;cursor:pointer;background:var(--accent);color:var(--on-accent,#fff)}
  @keyframes ntIn{from{opacity:0;transform:translateY(-10px) scale(.98)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){.nt-card{animation:none}}
  .dv{display:grid;gap:.9rem}
  .dv-seg{display:inline-flex;gap:4px;padding:3px;border-radius:12px;background:var(--line,#ddd);justify-self:start}
  .dv-seg button{border:0;background:transparent;font:inherit;font-weight:600;color:var(--ink-2);padding:.45rem 1rem;min-height:2.25rem;border-radius:9px;cursor:pointer}
  .dv-seg button[aria-pressed="true"]{background:var(--surface,var(--sheet,#fff));color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.15)}
  .dv-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}.dv-chips::-webkit-scrollbar{display:none}
  .dv-chip{flex:none;border:1px solid var(--line);background:var(--surface,var(--sheet,#fff));color:var(--ink);font:inherit;border-radius:999px;padding:.35rem .9rem;min-height:2.25rem;cursor:pointer}
  .dv-chip[aria-pressed="true"]{background:var(--ink);color:var(--surface,var(--sheet,#fff));border-color:var(--ink)}
  .dv-chip.today{outline:2px solid color-mix(in srgb,var(--accent) 55%,transparent);outline-offset:1px}
  .dv-chip.today::after{content:" · היום";font-size:.8em;opacity:.75}
  .dv-list{display:grid;gap:.6rem}
  .dv-row{display:grid;gap:.35rem;padding:.8rem .95rem;border-radius:14px;background:var(--surface,var(--sheet,#fff));border:1px solid var(--line)}
  .dv-row.now{border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 25%,transparent)}
  .dv-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem .7rem}.dv-top b{font-size:1.05rem}
  .dv-place{color:var(--ink-2);font-size:.9rem}.dv-now{font-size:.78rem;font-weight:700;color:var(--accent)}
  .dv-names{display:flex;flex-wrap:wrap;gap:.35rem}
  .dv-name{padding:.2rem .65rem;border-radius:999px;background:color-mix(in srgb,var(--accent) 12%,transparent);font-size:.95rem}
  .dv-pl{color:var(--ink-2);font-weight:600}
  .dv-none{color:var(--muted);font-size:.9rem}
  .dv-wrap{overflow-x:auto;border-radius:14px;border:1px solid var(--line);background:var(--surface,var(--sheet,#fff))}
  .dv-table{border-collapse:collapse;width:100%;min-width:44rem;font-size:.92rem}
  .dv-table th,.dv-table td{padding:.55rem .65rem;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}
  .dv-table thead th{position:sticky;top:0;background:var(--surface,var(--sheet,#fff));font-size:.85rem;color:var(--ink-2)}
  .dv-table th.today,.dv-table td.today{background:color-mix(in srgb,var(--accent) 9%,transparent)}
  .dv-table td div{padding:.1rem 0}
  `;
  document.head.append(css);

  // ── a pleasant chime (made in the browser, no file) for new alerts while the page is open ──
  // Closed page / locked phone: the system plays its own notification sound, a page cannot choose it.
  const Sound = {
    ctx: null,
    isOn() { try { return localStorage.getItem("sound") !== "off"; } catch (e) { return true; } },
    set(v) { try { localStorage.setItem("sound", v ? "on" : "off"); } catch (e) { /* private mode */ } },
    unlock() {                                                    // browsers allow sound only after a touch or click on the page
      try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = this.ctx || new C(); if (this.ctx.state === "suspended") this.ctx.resume(); } catch (e) { /* no sound */ }
    },
    chime(urgent) {
      if (!this.isOn()) return;
      try {
        this.unlock(); const c = this.ctx; if (!c || c.state !== "running") return;
        const notes = urgent ? [659.25, 783.99, 987.77] : [783.99, 1046.5], t0 = c.currentTime + 0.02;
        notes.forEach((f, i) => {
          const o = c.createOscillator(), g = c.createGain(), t = t0 + i * 0.16;
          o.type = "sine"; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
          o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.75);
        });
      } catch (e) { /* no sound */ }
    },
  };
  ["pointerdown", "keydown", "touchstart"].forEach(ev => document.addEventListener(ev, () => Sound.unlock(), { passive: true }));

  // ── notices ──────────────────────────────────────────────────────────
  // Yard duty is told three times a day, not all day: once on the first opening in the morning, once from an hour
  // before the duty starts, and once when it starts. What was shown is remembered per day on this phone, so a
  // reload or a reopening does not bring it back. (The same happens as a push on the phone: bot's duty_push_job.)
  const NT = { host: null, dismissed: new Set(), live: new Map() };
  const seenStore = {
    day: () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; },
    load() { try { const o = JSON.parse(localStorage.getItem("dutySeen") || "{}"); return o.d === this.day() ? new Set(o.k || []) : new Set(); } catch (e) { return new Set(); } },
    save(set) { try { localStorage.setItem("dutySeen", JSON.stringify({ d: this.day(), k: [...set] })); } catch (e) { /* private mode: it only means it may show again */ } },
  };
  const mins = hm => { const [h, m] = String(hm || "0:0").split(":").map(Number); return h * 60 + m; };
  function dutyDue(r) {
    const seen = seenStore.load(), now = mins(r.now), left = (r.duty || []).filter(x => x.to > r.now), due = [];
    const cardFor = (key, title, items) => ({ key, title, items });
    const hourKey = x => `h:${x.from}`, startKey = x => `s:${x.from}`;
    const started = left.filter(x => x.from <= r.now), soon = left.filter(x => x.from > r.now && mins(x.from) - now <= 60);
    if (left.length && !seen.has("m")) {                    // the morning card: all of today's duties, once
      due.push(cardFor("m", "היום אתה תורן חצר", left));
      seen.add("m"); [...started.map(startKey), ...soon.map(hourKey), ...started.map(hourKey)].forEach(k => seen.add(k));
    } else {
      const s = started.filter(x => !seen.has(startKey(x)));
      if (s.length) { due.push(cardFor("s:" + s.map(x => x.from).join(","), "התורנות שלך התחילה", s)); s.forEach(x => { seen.add(startKey(x)); seen.add(hourKey(x)); }); }
      const hh = soon.filter(x => !seen.has(hourKey(x)));
      if (hh.length) { due.push(cardFor("h:" + hh.map(x => x.from).join(","), "התורנות שלך מתחילה בקרוב", hh)); hh.forEach(x => seen.add(hourKey(x))); }
    }
    if (due.length) seenStore.save(seen);
    return due;
  }
  function notices(r) {
    if (!r) return;
    if (!NT.host) { NT.host = h("div.nt-host", { role: "region", "aria-label": "הודעות להיום" }); document.body.append(NT.host); }
    const cards = [], paint = () => notices(r);
    for (const c of dutyDue(r)) {                             // new cards join; shown ones stay until closed
      if (c.key.startsWith("s:")) for (const k of [...NT.live.keys()]) if (k.startsWith("h:") && c.items.some(x => k.includes(x.from))) NT.live.delete(k);   // "starts soon" gives way to "started"
      NT.live.set(c.key, c);
    }
    for (const [k, c] of NT.live) {
      if (NT.dismissed.has(k)) continue;
      cards.push(h("div.nt-card.duty", { role: "status" }, h("div.nt-ico", { "aria-hidden": "true" }, "🔔"),
        h("div.nt-body", null, h("b", null, c.title),
          c.items.map(x => h("p", null, ltr(`${x.from}–${x.to}`), x.place ? ` · ${at(x.place)}` : "", x.with && x.with.length ? ` · עם ${x.with.join(" ו")}` : "", x.from <= r.now ? " · עכשיו" : ""))),
        h("button.nt-x", { type: "button", "aria-label": "סגירה", on: { click: () => { NT.dismissed.add(k); NT.live.delete(k); paint(); } } }, "הבנתי")));
    }
    const gaps = r.gaps || [], gk = gaps.map(g => `${g.teacher}:${g.hour}`).join("|");
    if (gaps.length && !NT.dismissed.has("gaps:" + gk)) {
      cards.push(h("div.nt-card.gap", { role: "alert" }, h("div.nt-ico", { "aria-hidden": "true" }, "⚠️"),
        h("div.nt-body", null, h("b", null, gaps.length === 1 ? "שעה אחת בלי מחליף" : `${gaps.length} שעות בלי מחליף`),
          gaps.map(g => h("p", null, `${g.teacher} נעדר · שעה ${g.hour}`, g.at ? [" (", ltr(g.at), ")"] : "", g.lesson ? ` · ${g.lesson}` : ""))),
        h("button.nt-x", { type: "button", "aria-label": "סגירה", on: { click: () => { NT.dismissed.add("gaps:" + gk); paint(); } } }, "הבנתי")));
    }
    // a break whose yard-duty teacher is absent: from 5 minutes before it until it ends
    const dg = r.dutyGaps || [], dk = dg.map(g => g.from + ":" + g.missing.map(m => m.name).join(",")).join("|");
    if (dg.length && !NT.dismissed.has("dg:" + dk)) {
      cards.unshift(h("div.nt-card.gap.dutygap", { role: "alert" }, h("div.nt-ico", { "aria-hidden": "true" }, "🚨"),
        h("div.nt-body", null, h("b", null, "אין תורן חצר"),
          dg.map(g => h("p", null, ltr(`${g.from}–${g.to}`), g.from > r.now ? " · מתחילה בקרוב" : " · עכשיו", ": ",
            g.missing.map(m => `${m.name}${m.place ? " (" + at(m.place) + ")" : ""}`).join(", "), " נעדר",
            g.present && g.present.length ? ` · בתורנות: ${g.present.join(", ")}` : " · אין אף תורן"))),
        h("button.nt-x", { type: "button", "aria-label": "סגירה", on: { click: () => { NT.dismissed.add("dg:" + dk); paint(); } } }, "הבנתי")));
    }
    NT.host.replaceChildren(...cards);
    const keys = [...[...NT.live.keys()].filter(k => !NT.dismissed.has(k)), ...(gaps.length && !NT.dismissed.has("gaps:" + gk) ? ["gaps:" + gk] : []), ...(dg.length && !NT.dismissed.has("dg:" + dk) ? ["dg:" + dk] : [])];
    NT.sounded = NT.sounded || new Set();
    const fresh = keys.filter(k => !NT.sounded.has(k));
    if (fresh.length) { fresh.forEach(k => NT.sounded.add(k)); Sound.chime(fresh.some(k => k.startsWith("gaps:") || k.startsWith("dg:"))); }
  }
  notices.resetDuty = () => {};      // kept for the pages that still call it: reopening no longer brings the duty card back

  // ── "מי תורן חצר" ────────────────────────────────────────────────────
  function view(root, data, api) {
    const slots = data.slots || [], now = data.now || "", todayIdx = data.day;   // 0 = Sunday
    const st = { mode: "day", day: todayIdx >= 0 && todayIdx <= 5 ? todayIdx : 0, slot: 0 };
    const cur = slots.findIndex(s => s.to > now);                                 // the slot on now, or the next one
    st.slot = cur >= 0 ? cur : 0;
    const FRI_END = "12:00";                        // no lessons on Friday from this hour: nothing to show
    const off = (s, d) => d === 5 && s.from >= FRI_END;
    const names = (s, d) => (s.days[String(d)] || []);
    const placeOf = (s, list, i) => (s.places && s.places.length === list.length && list.length === 2) ? s.places[i] : "";
    const nameChips = (s, list) => list.length ? h("div.dv-names", null, list.map((n, i) => h("span.dv-name", null, n, placeOf(s, list, i) ? h("small.dv-pl", null, ` · ${placeOf(s, list, i)}`) : null))) : h("div.dv-none", null, "אין תורנים");
    const isNow = (s, d) => d === todayIdx && s.from <= now && now < s.to;
    function paint() {
      const body = h("div");
      if (st.mode === "day") {
        body.append(h("div.dv-chips", { role: "group", "aria-label": "יום" }, DAYS.map((n, d) => h("button.dv-chip", { type: "button", class: d === todayIdx ? "today" : "", "aria-pressed": String(d === st.day), on: { click: () => { st.day = d; paint(); } } }, n))),
          h("div.dv-list", { style: "margin-top:.7rem" }, slots.filter(s => !off(s, st.day)).map(s => h("div.dv-row", { class: isNow(s, st.day) ? "now" : "" },
            h("div.dv-top", null, h("b", null, ltr(`${s.from}–${s.to}`)), !(s.places && s.places.length) && s.place ? h("span.dv-place", null, s.place) : null, isNow(s, st.day) ? h("span.dv-now", null, "עכשיו") : null),
            nameChips(s, names(s, st.day))))));
      } else if (st.mode === "hour") {
        const s = slots[st.slot] || slots[0];
        body.append(h("div.dv-chips", { role: "group", "aria-label": "שעה" }, slots.map((x, i) => h("button.dv-chip", { type: "button", "aria-pressed": String(i === st.slot), on: { click: () => { st.slot = i; paint(); } } }, ltr(`${x.from}–${x.to}`)))),
          s ? h("div.dv-list", { style: "margin-top:.7rem" }, DAYS.map((n, d) => off(s, d) ? null : h("div.dv-row", { class: isNow(s, d) ? "now" : "" },
            h("div.dv-top", null, h("b", null, n), d === todayIdx ? h("span.dv-now", null, isNow(s, d) ? "היום · עכשיו" : "היום") : null), nameChips(s, names(s, d))))) : null);
      } else {
        body.append(h("div.dv-wrap", null, h("table.dv-table", null,
          h("thead", null, h("tr", null, h("th", null, "שעה"), DAYS.map((n, d) => h("th", { class: d === todayIdx ? "today" : "" }, n)))),
          h("tbody", null, slots.map(s => h("tr", null,
            h("th", null, ltr(`${s.from}–${s.to}`)),
            DAYS.map((n, d) => h("td", { class: d === todayIdx ? "today" : "" }, off(s, d) ? "" : names(s, d).length ? names(s, d).map((x, i) => h("div", null, x, placeOf(s, names(s, d), i) ? h("small.dv-pl", null, ` (${placeOf(s, names(s, d), i)})`) : null)) : h("span.dv-none", null, "—")))))))));
      }
      const modes = [["day", "יום"], ["hour", "שעה"], ["week", "שבוע"]];
      if (data.canEdit && api) modes.push(["admin", "ניהול"]);
      if (st.mode === "admin") { body.replaceChildren(); admin(body, api, { only: "duty" }); }
      root.replaceChildren(h("div.dv", null,
        h("div.dv-seg", { role: "group", "aria-label": "תצוגה" }, modes.map(([k, t]) =>
          h("button", { type: "button", "aria-pressed": String(st.mode === k), on: { click: () => { st.mode = k; paint(); } } }, t))), body));
    }
    paint();
  }

  // ── management: the school calendar and the yard-duty table (Mendy and Avi) ──────────────────────
  const DAYS_FULL = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  const KINDS = { off: "חופש", short: "יום מקוצר", event: "אירוע" };
  const pad = n => String(n).padStart(2, "0");
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayIso = () => isoOf(new Date());
  const parse = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const civil = iso => iso ? iso.split("-").reverse().slice(0, 2).join("/") : "";
  const civilY = iso => iso ? iso.split("-").reverse().join("/") : "";
  const wday = iso => DAYS_FULL[parse(iso).getDay()] || "";
  const gemDay = n => {                                   // 1..30 -> א׳ ... כ״ב ... ל׳
    const O = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], T = ["", "י", "כ", "ל"];
    let t = n === 15 ? "טו" : n === 16 ? "טז" : T[Math.floor(n / 10)] + O[n % 10];
    return t.length > 1 ? t.slice(0, -1) + "״" + t.slice(-1) : t + "׳";
  };
  const hebParts = iso => { try {
    const p = new Intl.DateTimeFormat("he-u-ca-hebrew-nu-latn", { day: "numeric", month: "long" }).formatToParts(parse(iso));
    return { day: gemDay(+p.find(x => x.type === "day").value), month: p.find(x => x.type === "month").value };
  } catch (e) { return null; } };
  const hebDate = iso => { const x = hebParts(iso); return x ? `${x.day} ${x.month}` : ""; };       // "כ״ב כסלו"

  // styled pickers: they open a small sheet (from below on a phone, beside the button on a computer) in place of the browser's own lists
  let xpOpen = null;
  function xpClose() { if (xpOpen) { xpOpen.scrim.remove(); xpOpen.pop.remove(); xpOpen = null; } }
  document.addEventListener("keydown", e => { if (e.key === "Escape") xpClose(); });
  function xpPop(anchor, build) {
    xpClose();
    const scrim = h("div.xp-scrim", { on: { click: xpClose } }), pop = h("div.xp-pop", { role: "dialog" });
    document.body.append(scrim, pop);
    xpOpen = { scrim, pop };
    build(pop);
    if (matchMedia("(min-width: 761px)").matches) {
      const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, hh = pop.offsetHeight;
      pop.style.top = Math.max(10, Math.min(innerHeight - hh - 10, r.bottom + 6)) + "px";
      pop.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.right - w)) + "px";
    }
  }
  function datePick(value, onPick, { placeholder = "בחירת תאריך" } = {}) {
    let cur = value;
    const txt = h("span");
    const btn = h("button.xp-btn", { type: "button", "aria-haspopup": "dialog" }, h("span.xp-ic", null, "📅"), txt);
    const paint = () => txt.replaceChildren(...(cur ? [`${wday(cur)} ${hebDate(cur)}`, h("small", null, ` · ${civilY(cur)}`)] : [placeholder]));
    paint();
    btn.addEventListener("click", () => xpPop(btn, pop => {
      let view = parse(cur || todayIso()); view.setDate(1);
      const draw = () => {
        const y = view.getFullYear(), m = view.getMonth(), first = new Date(y, m, 1, 12), n = new Date(y, m + 1, 0).getDate(), cells = [];
        for (let i = 0; i < first.getDay(); i++) cells.push(h("span.xp-blank"));
        for (let dd = 1; dd <= n; dd++) {
          const id = isoOf(new Date(y, m, dd, 12)), hp = hebParts(id);
          cells.push(h("button.xp-day", { type: "button", class: (id === cur ? "sel " : "") + (id === todayIso() ? "today " : "") + (new Date(y, m, dd).getDay() === 6 ? "sat" : ""),
            on: { click: () => { cur = id; paint(); xpClose(); onPick(id); } } }, h("b", null, hp ? hp.day : dd), h("small", null, dd)));
        }
        const hs = hebDate(isoOf(new Date(y, m, 1, 12))), he = hebDate(isoOf(new Date(y, m, n, 12)));
        pop.replaceChildren(h("div.xp-grab"),
          h("div.xp-head", null,
            h("button.xp-nav", { type: "button", "aria-label": "החודש הקודם", on: { click: () => { view = new Date(y, m - 1, 1, 12); draw(); } } }, "›"),
            h("div.xp-title", null, h("b", null, hs.split(" ").slice(1).join(" ") === he.split(" ").slice(1).join(" ") ? he.split(" ").slice(1).join(" ") : `${hs.split(" ").slice(1).join(" ")} · ${he.split(" ").slice(1).join(" ")}`),
              h("small", null, new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" }).format(first))),
            h("button.xp-nav", { type: "button", "aria-label": "החודש הבא", on: { click: () => { view = new Date(y, m + 1, 1, 12); draw(); } } }, "‹")),
          h("div.xp-wk", null, ["א", "ב", "ג", "ד", "ה", "ו", "ש"].map(x => h("span", null, x))), h("div.xp-grid", null, cells));
      };
      draw();
    }));
    return btn;
  }
  function timePick(value, onPick) {
    let cur = value || "08:00";
    const btn = h("button.xp-btn.xp-time", { type: "button", "aria-haspopup": "dialog" }, h("span.xp-ic", null, "🕒"), h("span", { dir: "ltr" }, cur));
    const paint = () => btn.lastChild.textContent = cur;
    btn.addEventListener("click", () => xpPop(btn, pop => {
      let [hh, mm] = cur.split(":");
      const draw = () => pop.replaceChildren(h("div.xp-grab"),
        h("div.xp-lab", null, "שעה"), h("div.xp-chips", null, Array.from({ length: 13 }, (_, i) => pad(i + 6)).map(x => h("button.xp-chip", { type: "button", class: x === hh ? "sel" : "", on: { click: () => { hh = x; cur = `${hh}:${mm}`; paint(); onPick(cur); draw(); } } }, x))),
        h("div.xp-lab", null, "דקות"), h("div.xp-chips", null, Array.from({ length: 12 }, (_, i) => pad(i * 5)).map(x => h("button.xp-chip", { type: "button", class: x === mm ? "sel" : "", on: { click: () => { mm = x; cur = `${hh}:${mm}`; paint(); onPick(cur); xpClose(); } } }, x))));
      draw();
    }));
    return btn;
  }
  function namePick(value, names, onPick, placeholder) {
    let cur = value || "";
    const txt = h("span");
    const btn = h("button.xp-btn.xp-name", { type: "button", "aria-haspopup": "dialog" }, txt);
    const paint = () => { txt.textContent = cur || placeholder; btn.classList.toggle("empty", !cur); };
    paint();
    btn.addEventListener("click", () => xpPop(btn, pop => {
      const q = h("input", { type: "text", placeholder: "חיפוש שם או כתיבת שם חדש", enterkeyhint: "done" });
      const list = h("div.xp-list");
      const pick = v => { cur = v; paint(); xpClose(); onPick(v); };
      const draw = () => {
        const t = q.value.trim(), hits = names.filter(n => !t || n.includes(t));
        list.replaceChildren(
          cur ? h("button.xp-item.none", { type: "button", on: { click: () => pick("") } }, "ללא תורן") : null,
          ...hits.map(n => h("button.xp-item", { type: "button", class: n === cur ? "sel" : "", on: { click: () => pick(n) } }, n)),
          t && !names.includes(t) ? h("button.xp-item.add", { type: "button", on: { click: () => pick(t) } }, `השימוש בשם "${t}"`) : null,
          !hits.length && !t ? h("div.dv-none", null, "אין שמות") : null);
      };
      q.addEventListener("input", draw);
      q.addEventListener("keydown", e => { if (e.key === "Enter" && q.value.trim()) pick(q.value.trim()); });
      pop.replaceChildren(h("div.xp-grab"), q, list);
      draw();
      if (matchMedia("(min-width: 761px)").matches) setTimeout(() => q.focus(), 30);
    }));
    return btn;
  }
  const kindPick = (value, onPick) => {
    const wrap = h("div.xp-seg", { role: "group", "aria-label": "סוג" });
    const draw = () => wrap.replaceChildren(...Object.entries(KINDS).map(([k, t]) => h("button", { type: "button", "aria-pressed": String(k === value), on: { click: () => { value = k; onPick(k); draw(); } } }, t)));
    draw();
    return wrap;
  };

  // opts.only = "cal": just the calendar (inside the diary / the timetable); opts.onChange runs after every save
  function admin(root, api, opts = {}) {
    const st = { tab: opts.only === "duty" ? "duty" : "cal", d: null, day: 0, past: false, edit: null, slots: null, dirty: false, ask: null };
    const status = h("div.ad-status", { role: "status" });
    const say = (t, err) => { status.textContent = t; status.classList.toggle("bad", !!err); };
    const stamp = u => u ? h("div.ad-stamp", null, `עודכן לאחרונה על ידי ${u.by}, ${u.at}`) : null;
    const clone = x => JSON.parse(JSON.stringify(x || []));
    async function load() {
      root.replaceChildren(h("div.dv-none", null, "טוען…"));
      try { st.d = await api.admin(); st.slots = clone(st.d.slots); st.dirty = false; paint(); }
      catch (e) { root.replaceChildren(h("div.dv-none", null, e.message || "לא הצלחתי לטעון")); }
    }
    async function save(op, payload) {
      say("שומר…");
      try { st.d = await api.save(op, payload); st.slots = clone(st.d.slots); st.dirty = false; st.edit = null; st.ask = null; paint(); say("✓ נשמר. המורים יראו את השינוי כשיפתחו או ירעננו את היומן"); if (opts.onChange) opts.onChange(); }
      catch (e) { say(e.message || "השמירה נכשלה", true); }
    }

    // ── calendar ──
    function entryForm(e, isNew) {
      const f = { from: e.from || todayIso(), to: e.to && e.to !== e.from ? e.to : "", kind: e.kind || "short", title: e.title || "", end: e.end || "12:00" };
      const endField = h("div.ad-f", null, h("span", null, "שעת סיום"), timePick(f.end, v => { f.end = v; }));
      const sync = () => endField.classList.toggle("ad-hide", f.kind !== "short");
      sync();
      const ttl = h("input", { type: "text", maxlength: "80", placeholder: "למשל: אסיפת הורים", value: f.title, on: { input: x => { f.title = x.target.value; } } });
      return h("div.ad-form", null,
        h("div.ad-grid", null, h("div.ad-f", null, h("span", null, "מתאריך"), datePick(f.from, v => { f.from = v; })),
          h("div.ad-f", null, h("span", null, "עד תאריך (לא חובה)"), datePick(f.to, v => { f.to = v; }, { placeholder: "יום אחד" }))),
        h("div.ad-f", null, h("span", null, "סוג"), kindPick(f.kind, k => { f.kind = k; sync(); })), endField,
        h("label.ad-f", null, h("span", null, "כותרת"), ttl),
        h("div.ad-acts", null,
          h("button.ad-btn.primary", { type: "button", on: { click: () => {
            const entries = st.d.calendar.filter(x => x !== e).map(x => ({ ...x }));
            entries.push({ from: f.from, to: f.to || f.from, kind: f.kind, title: f.title, end: f.kind === "short" ? f.end : undefined, cancelled: e.cancelled });
            save("calSave", { entries });
          } } }, isNew ? "הוספה" : "שמירה"),
          h("button.ad-btn", { type: "button", on: { click: () => { st.edit = null; paint(); } } }, "ביטול")));
    }
    function calView() {
      const list = st.d.calendar.filter(e => st.past || (e.to || e.from) >= todayIso());
      const rows = list.map(e => {
        if (st.edit === e) return h("div.ad-row.edit", null, entryForm(e, false));
        const range = e.to && e.to !== e.from;
        const asking = st.ask === e;
        return h("div.ad-row", { class: e.cancelled ? "cancelled" : "" },
          h("div.ad-main", null,
            h("div.ad-date", null, range ? `${wday(e.from)} ${hebDate(e.from)} עד ${wday(e.to)} ${hebDate(e.to)}` : `${wday(e.from)} ${hebDate(e.from)}`, h("small", null, range ? ` · ${civil(e.from)}–${civil(e.to)}` : ` · ${civil(e.from)}`)),
            h("div.ad-title", null, h("span.ad-kind." + e.kind, null, KINDS[e.kind]), " ", e.title, e.kind === "short" ? h("small", null, ` · סיום ${e.end}`) : null,
              e.cancelled ? h("span.ad-canc", null, "מבוטל") : null)),
          asking ? h("div.ad-acts", null, h("span.ad-q", null, "למחוק לתמיד?"),
              h("button.ad-btn.danger", { type: "button", on: { click: () => save("calSave", { entries: st.d.calendar.filter(x => x !== e).map(x => ({ ...x })) }) } }, "כן, למחוק"),
              h("button.ad-btn", { type: "button", on: { click: () => { st.ask = null; paint(); } } }, "לא"))
            : h("div.ad-acts", null,
              h("button.ad-btn", { type: "button", on: { click: () => { st.edit = e; paint(); } } }, "עריכה"),
              h("button.ad-btn", { type: "button", on: { click: () => save("calSave", { entries: st.d.calendar.map(x => ({ ...x, cancelled: x === e ? !x.cancelled : x.cancelled })) }) } }, e.cancelled ? "החזרה" : "ביטול"),
              h("button.ad-btn.danger", { type: "button", on: { click: () => { st.ask = e; paint(); } } }, "מחיקה")));
      });
      const adding = st.edit && st.edit.isNew;
      return h("div", null,
        h("div.ad-bar", null,
          h("button.ad-btn.primary", { type: "button", on: { click: () => { st.edit = { isNew: true }; paint(); } } }, "＋ הוספת תאריך"),
          h("label.ad-chk", null, h("input", { type: "checkbox", checked: st.past, on: { change: x => { st.past = x.target.checked; paint(); } } }), " הצג גם תאריכים שעברו")),
        adding ? h("div.ad-row.edit", null, entryForm({ isNew: true }, true)) : null,
        rows.length ? h("div.ad-list", null, rows) : h("div.dv-none", null, "אין תאריכים עתידיים."),
        stamp(st.d.calUpdated));
    }

    // ── duty table ──
    function dutyView() {
      const dayChips = h("div.dv-chips", { role: "group", "aria-label": "יום" }, DAYS.map((n, d) => h("button.dv-chip", { type: "button", "aria-pressed": String(d === st.day), on: { click: () => { st.day = d; paint(); } } }, n)));
      const names = st.d.teachers && st.d.teachers.length ? st.d.teachers : (st.d.names || []);
      const mark = () => { st.dirty = true; saveBtn.disabled = false; say(""); };
      const rows = st.slots.map((s, i) => {
        const ns = (s.days[String(st.day)] = s.days[String(st.day)] || []);
        return h("div.ad-row.slot", null,
          h("div.ad-times", null,
            timePick(s.from, v => { s.from = v; mark(); }), "–", timePick(s.to, v => { s.to = v; mark(); }),
            s.place ? h("small", null, ` ${s.place}`) : null,
            h("button.ad-x", { type: "button", "aria-label": "מחיקת ההפסקה", title: "מחיקת ההפסקה", on: { click: () => { st.slots.splice(i, 1); mark(); paint(); } } }, "✕")),
          h("div.ad-names", null, namePick(ns[0], names, v => { ns[0] = v; if (!v) ns.splice(0, 1); mark(); paint(); }, "שם התורן"),
            ns.length ? namePick(ns[1], names, v => { ns[1] = v; mark(); if (!v) { ns.splice(1, 1); paint(); } }, "תורן שני (לא חובה)") : null));
      });
      const saveBtn = h("button.ad-btn.primary", { type: "button", disabled: !st.dirty, on: { click: () => {
        const slots = st.slots.map(s => ({ ...s, days: Object.fromEntries(Object.entries(s.days).map(([k, v]) => [k, v.map(x => (x || "").trim()).filter(Boolean)])) }));
        save("dutySave", { slots });
      } } }, "שמירת הטבלה");
      return h("div", null, dayChips, h("div.ad-list", { style: "margin-top:.7rem" }, rows),
        h("div.ad-bar", null,
          h("button.ad-btn", { type: "button", on: { click: () => { st.slots.push({ from: "10:10", to: "10:30", place: "", days: {} }); mark(); paint(); } } }, "＋ הוספת הפסקה"), saveBtn),
        h("p.ad-hint", null, "העריכה היא ליום שנבחר. אפשר לעבור בין הימים ולשמור פעם אחת בסוף. הסדר של שני התורנים בתא קובע את המקום, כמו שהיה."),
        stamp(st.d.dutyUpdated));
    }
    function paint() {
      const only = opts.only === "cal" || opts.only === "duty";
      const body = st.tab === "cal" ? calView() : dutyView();
      root.replaceChildren(h("div.ad", null,
        only ? null : h("div.dv-seg", { role: "group", "aria-label": "מה לנהל" }, [["cal", "לוח שנה"], ["duty", "תורנות חצר"]].map(([k, t]) =>
          h("button", { type: "button", "aria-pressed": String(st.tab === k), on: { click: () => { if (st.tab === "duty" && st.dirty && !confirm("יש שינויים בטבלה שלא נשמרו. לעבור בלי לשמור?")) return; st.tab = k; st.slots = clone(st.d.slots); st.dirty = false; paint(); } } }, t))),
        body, status));
    }
    load();
  }

  // ── a teacher's own duties: today / this week ────────────────────────
  function mine(root, data) {
    const days = data.mine || [], now = data.now || "", today = data.day;
    const st = { mode: "today" };
    const card = (x, d) => h("div.dv-row", { class: d === today && x.from <= now && now < x.to ? "now" : "" },
      h("div.dv-top", null, h("b", null, ltr(`${x.from}–${x.to}`)), x.place ? h("span.dv-name", { style: "font-weight:700" }, at(x.place)) : null,
        d === today && x.from <= now && now < x.to ? h("span.dv-now", null, "עכשיו") : null),
      x.with && x.with.length ? h("div.dv-names", null, h("span.dv-none", null, "יחד עם"), x.with.map(n => h("span.dv-name", null, n))) : h("div.dv-none", null, "לבד"));
    function paint() {
      const body = h("div.dv-list");
      if (st.mode === "today") {
        const t = days.find(x => x.day === today);
        if (t) t.items.forEach(x => body.append(card(x, today)));
        else body.append(h("div.dv-row", null, h("div.dv-none", null, today > 5 ? "היום שבת, אין תורנות." : "אין לך תורנות היום.")));
      } else if (!days.length) body.append(h("div.dv-row", null, h("div.dv-none", null, "אין לך תורנויות בלוח.")));
      else days.forEach(d => body.append(h("div", null, h("h3", { style: "margin:.4rem 0 .35rem;font-size:1rem" }, DAYS[d.day] + (d.day === today ? " · היום" : "")),
        h("div.dv-list", null, d.items.map(x => card(x, d.day))))));
      root.replaceChildren(h("div.dv", null,
        h("div.dv-seg", { role: "group", "aria-label": "תצוגה" }, [["today", "היום"], ["week", "השבוע"]].map(([k, t]) =>
          h("button", { type: "button", "aria-pressed": String(st.mode === k), on: { click: () => { st.mode = k; paint(); } } }, t))), body));
    }
    paint();
  }

  window.DutyUI = { notices, view, mine, sound: Sound, calendar: (root, api, onChange) => admin(root, api, { only: "cal", onChange }),
    duty: (root, api, onChange) => admin(root, api, { only: "duty", onChange }) };

  // ── message to a teacher (WhatsApp / SMS): a button next to a teacher in the assignment lists ──────────────
  // The sheet (tab "מורים", columns G, H) holds the numbers; the bot keeps them. A page learns only WHO can be reached
  // (no numbers), and gets one number when a button is pressed. Nothing is sent by the system: WhatsApp / the messages
  // app opens with the text ready, and the person presses "send".
  const CT = { channels: {}, me: "", times: {}, api: null };
  const gem = n => {
    if (n === 15) return "ט״ו"; if (n === 16) return "ט״ז";
    const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], tens = ["", "י", "כ", "ל"];
    const t = (tens[Math.floor(n / 10)] || "") + ones[n % 10];
    return t.length > 1 ? t.slice(0, -1) + "״" + t.slice(-1) : t + "׳";
  };
  const DAYS7 = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  /** "היום (יום רביעי כ״ב כסלו)", "מחר (יום חמישי כ״ג כסלו)", "ביום שני כ״ז כסלו": the Hebrew date only. */
  function ctDate(iso) {
    const [y, m, d] = iso.split("-").map(Number), dt = new Date(y, m - 1, d);
    let heb = "";
    try {
      const p = new Intl.DateTimeFormat("he-u-ca-hebrew-nu-latn", { day: "numeric", month: "long" }).formatToParts(dt);
      heb = `${gem(+p.find(x => x.type === "day").value)} ${p.find(x => x.type === "month").value}`;
    } catch (e) { heb = ""; }
    const inner = `יום ${DAYS7[dt.getDay()]} ${heb}`.trim(), now = new Date();
    const diff = Math.round((dt - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    return diff === 0 ? `היום (${inner})` : diff === 1 ? `מחר (${inner})` : `ב${inner}`;
  }
  function ctHours(hours, times) {
    const hs = [...new Set(hours.map(Number))].sort((a, b) => a - b), t = times[hs[0]];
    if (hs.length === 1) return `בשעה ${hs[0]}${t ? ` (${t})` : ""}`;
    const list = hs.length === 2 ? `${hs[0]} ו-${hs[1]}` : `${hs.slice(0, -1).join(", ")} ו-${hs[hs.length - 1]}`;
    return `בשעות ${list}${t ? ` (מ-${t})` : ""}`;
  }
  /** kind: "before" (asking) or "after" (assigned). c: { first, date, hours: [n], cls, absent } */
  function ctText(kind, c) {
    const when = ctDate(c.date), hrs = ctHours(c.hours, CT.times), cls = c.cls ? `, בכיתה ${c.cls}` : "", me = CT.me || "";
    return kind === "before"
      ? `שלום ${c.first}, אפשר שתמלא מקום ${when} ${hrs}${cls}, במקום הרב ${c.absent}?\nתודה${me ? ", " + me : ""}`
      : `שלום ${c.first}, שובצת למלא מקום ${when} ${hrs}${cls}, במקום הרב ${c.absent}.\nתודה רבה${me ? ", " + me : ""}`;
  }
  function ctOpen(channel, phone, text) {
    const url = channel === "sms" ? `sms:+${phone}?&body=${encodeURIComponent(text)}` : `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    const w = window.open(url, "_blank", "noopener");
    if (!w) location.assign(url);
  }
  const clsOf = lesson => { const p = String(lesson || "").split(","); return p.length > 1 ? p[p.length - 1].trim() : ""; };
  /** Do it: kind, teacher's name (as in שוטף), and the lesson facts. Resolves when the message app was opened. */
  async function ctSend(kind, name, c) {
    if (!CT.api) throw new Error("ההודעות עוד לא מוכנות");
    const one = await CT.api.one(name);
    if (!one || !one.phone) throw new Error("אין מספר למורה הזה בגיליון");
    ctOpen(one.channel, one.phone, ctText(kind, { ...c, first: one.first || name.split(" ")[0] }));
  }
  /** A small button next to a teacher, only when he can be reached. getCtx() -> { date, hours, cls, absent } (may be async). */
  function ctButton(kind, name, getCtx, onError) {
    const ch = CT.channels[name];
    if (!ch) return null;
    const label = kind === "before" ? (ch === "sms" ? "בקשה בסמס" : "בקשה בוואטסאפ") : (ch === "sms" ? "הודעת שיבוץ בסמס" : "הודעת שיבוץ בוואטסאפ");
    const b = h("button", { type: "button", class: "msg-btn", title: label, "aria-label": `${label}: ${name}`, on: { click: async e => {
      e.stopPropagation(); b.disabled = true;
      try { await ctSend(kind, name, await getCtx()); } catch (err) { (onError || alert)(err.message); }
      b.disabled = false;
    } } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="m4.5 8.5 7.5 5.2 7.5-5.2"/></svg>';   // just an envelope: WhatsApp or SMS is decided by the sheet
    return b;
  }
  async function ctRefresh() {
    if (!CT.api) return;
    try { const r = await CT.api.info(); CT.channels = r.channels || {}; CT.me = r.me || ""; CT.times = r.times || {}; } catch (e) { /* the buttons just do not show */ }
  }
  window.ContactUI = {
    init(api) { CT.api = api; return ctRefresh(); }, refresh: ctRefresh, button: ctButton, send: ctSend, text: ctText,
    channel: name => CT.channels[name] || "", cls: clsOf,
    spacer: () => Object.keys(CT.channels).length ? h("span", { class: "msg-gap", "aria-hidden": "true" }) : null,   // keeps the names aligned when some teachers have no button
  };
  const msgCss = document.createElement("style");
  msgCss.textContent = `
    .msg-btn{flex:none;width:38px;height:38px;border:0;border-radius:50%;padding:0;display:inline-grid;place-items:center;cursor:pointer;color:var(--accent,#2563eb);
      background:rgba(255,255,255,.9);box-shadow:inset 0 1px 0 #fff,0 0 0 1px var(--line,rgba(15,27,51,.12))}
    .msg-btn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .msg-btn:disabled{opacity:.5}
    .msg-gap{flex:none;width:38px;height:1px}
    .t-row{display:flex;gap:6px;align-items:center}.t-row>.t-btn{flex:1;min-width:0}
    .pick-row{display:flex;gap:6px;align-items:center}.pick-row>.pick-item{flex:1;min-width:0}
    @media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .msg-btn{background:rgba(255,255,255,.08)}}
    :root[data-theme="dark"] .msg-btn{background:rgba(255,255,255,.08)}`;
  document.head.append(msgCss);
})();
