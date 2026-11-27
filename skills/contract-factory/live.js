// contract-factory live mode: follows the workspace through the local server (`build.py serve`) and shows what changes.
// Sections: state, diff, decorate, feed and toasts, flow band, connection.
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const hhmm = () => new Date().toTimeString().slice(0, 8);
  const RECENT = 45000;  // how long a changed contract or ticket stays marked

  // ------------------------------------------------------------------ state
  let prev = window.CONTRACT_DATA;
  const recent = {};  // "c:<id>" | "k:<key>" | "t:<id>" -> time of the change
  const feed = [];

  // ------------------------------------------------------------------ diff
  const sig = c => JSON.stringify([c.name, c.purpose, c.view, c.notes, c.implements, c.enforces, c.files]);
  function diff(a, b) {
    const ev = [], ca = Object.fromEntries(a.contracts.map(c => [c.id, c])), cb = Object.fromEntries(b.contracts.map(c => [c.id, c]));
    for (const id in cb) {
      if (!ca[id]) { ev.push({ kind: "new", text: `nuovo contratto ${id}`, c: id }); continue; }
      const ka = Object.fromEntries(ca[id].clauses.map(k => [k.name, k])), kb = Object.fromEntries(cb[id].clauses.map(k => [k.name, k]));
      const added = Object.keys(kb).filter(n => !ka[n]), gone = Object.keys(ka).filter(n => !kb[n]);
      const ks = k => JSON.stringify([k.text, k.on, k.type, k.proves, k.file, k.covered_by]);  // only exported fields: the renderers add their own
      const edited = Object.keys(kb).filter(n => ka[n] && ks(ka[n]) !== ks(kb[n]));
      added.forEach(n => ev.push({ kind: "clause", text: `clausola aggiunta ${id}#${n}`, c: id, k: id + "#" + n }));
      gone.forEach(n => ev.push({ kind: "gone", text: `clausola rimossa ${id}#${n}`, c: id }));
      edited.forEach(n => ev.push({ kind: "clause", text: `clausola modificata ${id}#${n}`, c: id, k: id + "#" + n }));
      if (sig(ca[id]) !== sig(cb[id])) ev.push({ kind: "edit", text: `contratto modificato ${id}`, c: id });
    }
    for (const id in ca) if (!cb[id]) ev.push({ kind: "gone", text: `contratto rimosso ${id}` });
    const ta = Object.fromEntries(a.tickets.map(t => [t.id, t]));
    b.tickets.forEach(t => {
      const o = ta[t.id];
      if (!o) { ev.push({ kind: "ticket", text: `ticket aperto ${t.id} · ${t.title}`, t: t.id, c: t.contract, k: t.contract + "#" + t.clause, bad: true }); return; }
      t.log.slice(o.log.length).forEach(e => ev.push({ kind: e.event === "status_changed" && /-> resolved/.test(e.detail) ? "ok" : "ticket",
        text: `${e.actor} · ${t.id} · ${e.event.replace("_", " ")}: ${e.detail}`, t: t.id, c: t.contract, k: t.contract + "#" + t.clause }));
    });
    const fa = a.flow || {}, fb = b.flow || {};
    if (!a.flow && b.flow) ev.push({ kind: "flow", text: `flow avviato: ${fb.flow}` });
    else if (a.flow && !b.flow) ev.push({ kind: "flow", text: `flow fermato: ${fa.flow}` });
    if (b.flow) {
      if (a.flow && fa.flow !== fb.flow) ev.push({ kind: "flow", text: `al lavoro: ${fb.flow}` });
      if (fa.step !== fb.step) ev.push({ kind: "flow", text: `passo ${fb.step}${fb.of ? "/" + fb.of : ""} · ${fb.title}` });
      if (fa.contract !== fb.contract && fb.contract) ev.push({ kind: "flow", text: `${fb.flow} su ${fb.contract}`, c: fb.contract.split("#")[0], k: fb.contract });
      if (fa.ticket !== fb.ticket && fb.ticket) ev.push({ kind: "flow", text: `${fb.flow} sul ticket ${fb.ticket}`, t: fb.ticket });
    }
    if (a.lint_problems !== b.lint_problems) ev.push({ kind: b.lint_problems > a.lint_problems ? "gone" : "ok", text: `lint: ${a.lint_problems} → ${b.lint_problems} problemi` });
    return ev;
  }

  // ------------------------------------------------------------------ decorate: the agent at work and the recent changes
  function decorate() {
    const now = Date.now(), f = prev.flow || {}, ticket = (prev.tickets.find(t => t.id === f.ticket) || {});
    const agentK = f.contract || (ticket.contract ? ticket.contract + "#" + ticket.clause : "");
    const agentC = agentK.split("#")[0];
    const set = (sel, cls, on) => document.querySelectorAll(sel).forEach(el => el.classList.toggle(cls, !!on(el)));
    const fresh = key => recent[key] && now - recent[key] < RECENT;
    set(".box, .gcard", "agent", el => !!prev.flow && el.dataset.id === agentC);
    set(".cl, .gcl", "agent", el => !!prev.flow && el.dataset.k === agentK);
    set(".tkt", "agent", el => !!prev.flow && el.dataset.t === f.ticket);
    set(".box, .gcard", "changed", el => fresh("c:" + el.dataset.id));
    set(".cl, .gcl", "changed", el => fresh("k:" + el.dataset.k));
    set(".tkt", "changed", el => fresh("t:" + el.dataset.t));
    document.querySelectorAll(".agent-tag").forEach(n => n.remove());
    if (prev.flow) document.querySelectorAll(".box.agent > .bh .meta, .gcard.agent > .gch").forEach(m =>
      m.insertAdjacentHTML("afterbegin", `<span class="agent-tag"><i></i>${esc(f.flow || "agente")}</span>`));
  }
  document.addEventListener("cf:rendered", decorate);
  setInterval(decorate, 5000);  // let the "changed" marks expire

  // ------------------------------------------------------------------ feed and toasts
  const icon = { new: "＋", clause: "✎", edit: "✎", gone: "−", ticket: "!", ok: "✓", flow: "⚙" };
  function push(e) {
    feed.unshift({ ...e, time: hhmm() });
    feed.length = Math.min(feed.length, 200);
    $("#feedn").textContent = feed.length;
    $("#feedlist").innerHTML = feed.map(x => `<div class="fe ${x.kind}" ${x.k || x.c ? `data-go="${esc(x.k || x.c)}"` : ""}><span class="fi">${icon[x.kind] || "·"}</span><span>${esc(x.text)}</span><small>${x.time}</small></div>`).join("");
    const t = document.createElement("div");
    t.className = "toast " + e.kind; t.innerHTML = `<span class="fi">${icon[e.kind] || "·"}</span>${esc(e.text)}`;
    if (e.k || e.c) { t.dataset.go = e.k || e.c; t.style.cursor = "pointer"; }
    $("#toasts").prepend(t);
    while ($("#toasts").children.length > 4) $("#toasts").lastChild.remove();
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 400); }, 6000);
  }
  document.addEventListener("click", e => {
    const g = e.target.closest("#feedlist [data-go], #toasts [data-go]");
    if (g) { const m = document.body.dataset.mode || "boxes"; window.__cf.show(m, g.dataset.go); }
    if (e.target.closest("#feedbtn")) $("#feed").classList.toggle("open");
  });

  // ------------------------------------------------------------------ flow band
  function band() {
    const f = prev.flow, el = $("#flowband");
    el.hidden = !f;
    if (!f) return;
    const pct = f.of ? Math.round(100 * f.step / f.of) : 0;
    el.innerHTML = `<span class="spin"></span><b>${esc(f.flow)}</b>
      ${f.step ? `<span>passo ${f.step}${f.of ? "/" + f.of : ""} · ${esc(f.title)}</span>` : ""}
      ${f.contract ? `<span class="chip" data-go="${esc(f.contract)}">${esc(f.contract)}</span>` : ""}
      ${f.ticket ? `<span class="chip tk">${esc(f.ticket)}</span>` : ""}
      ${f.of ? `<span class="prog"><i style="width:${pct}%"></i></span>` : ""}`;
  }
  $("#flowband").addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) window.__cf.show(document.body.dataset.mode || "boxes", g.dataset.go); });

  // ------------------------------------------------------------------ connection
  function apply(next) {
    const ev = diff(prev, next), now = Date.now();
    ev.forEach(e => { if (e.c) recent["c:" + e.c] = now; if (e.k) recent["k:" + e.k] = now; if (e.t) recent["t:" + e.t] = now; });
    prev = next;
    window.__cf.reload(next);
    window.__graph.reload(next);
    band(); decorate();
    ev.forEach(push);
    // a pulse climbs from what the agent touched: red when a ticket opens, green when it is resolved, yellow otherwise
    ev.forEach(e => { const key = e.k || e.c; if (key) window.__graph.pulse(key, e.bad ? "bad" : e.kind === "ok" ? "ok" : "flow"); });
  }
  const dot = $("#live");
  function connect() {
    const es = new EventSource("events");
    es.addEventListener("data", m => { dot.className = "live on"; apply(JSON.parse(m.data)); });
    es.addEventListener("hello", m => {
      // the server restarted (maybe with new code): reload the page instead of running the old one
      const boot = JSON.parse(m.data || "{}").boot;
      if (boot && window.CF_BOOT && boot !== window.CF_BOOT) return location.reload();
      window.CF_BOOT = window.CF_BOOT || boot;
      dot.className = "live on";
    });
    es.addEventListener("agent", m => agentSay(JSON.parse(m.data)));
    es.onerror = () => { dot.className = "live off"; };
  }
  if (window.CF_LIVE) { dot.hidden = false; $("#feedbtn").hidden = false; band(); decorate(); connect(); }
  // ---- agent (experimental): one chibi for every Claude Code session, with a speech bubble
  const CHIBI = `<svg viewBox="0 0 120 150" aria-hidden="true">
    <g class="ch-bar"><rect class="bo" x="24" y="2" width="72" height="7" rx="3.5"/><rect class="bf" x="25.5" y="3.5" width="69" height="4" rx="2"/></g>
    <g class="ch-body">
      <path class="ch-jacket" d="M30 150 L32 116 Q36 104 60 102 Q84 104 88 116 L90 150 Z"/>
      <path class="ch-shirt" d="M50 104 L60 124 L70 104 Z"/>
      <path class="ch-lapel" d="M50 104 L56 122 L46 114 Z M70 104 L64 122 L74 114 Z"/>
      <g class="ch-arm-l"><path d="M34 116 Q26 128 30 142 L38 142 Q36 130 40 120 Z"/></g>
      <g class="ch-arm-r"><path d="M86 116 Q94 128 90 142 L82 142 Q84 130 80 120 Z"/><circle class="ch-hand" cx="86" cy="143" r="4.5"/>
        <g class="ch-pencil"><rect x="86" y="120" width="5" height="22" rx="1" transform="rotate(25 88 131)"/></g></g>
      <g class="ch-arm-up"><path d="M80 112 Q98 100 98 72 L90 70 Q90 94 76 104 Z"/><ellipse class="ch-hand" cx="93" cy="64" rx="6" ry="7"/></g>
      <g class="ch-arm-up-l"><path d="M40 112 Q22 100 22 72 L30 70 Q30 94 44 104 Z"/><ellipse class="ch-hand" cx="27" cy="64" rx="6" ry="7"/></g>
      <g class="ch-head">
        <path class="ch-face" d="M30 58 Q28 92 52 100 Q60 103 68 100 Q92 92 90 58 Q88 34 60 34 Q32 34 30 58 Z"/>
        <path class="ch-shade" d="M34 66 Q36 90 52 97 Q42 86 40 66 Z"/>
        <path class="ch-sideburn" d="M31 62 L30 86 Q34 92 37 90 L36 66 Z M89 62 L90 86 Q86 92 83 90 L84 66 Z"/>
        <path class="ch-hair" d="M26 64 Q22 36 40 26 Q52 18 66 22 Q84 22 94 40 Q98 52 94 64 L88 56 L84 44 Q78 50 66 46 L70 40 Q60 46 46 44 L50 38 Q40 44 34 46 L32 58 Z"/>
        <path class="ch-hair-hi" d="M40 32 Q52 25 66 27"/>
        <path class="ch-ear" d="M30 66 Q22 68 26 78 Q28 80 31 78"/><path class="ch-ear" d="M90 66 Q98 68 94 78 Q92 80 89 78"/>
        <g class="ch-brows"><path class="ch-brow-l" d="M37 58 Q45 52 53 56"/><path class="ch-brow-r" d="M67 56 Q75 52 83 58"/></g>
        <g class="ch-eyes">
          <g class="ch-eye"><ellipse cx="46" cy="66" rx="4.6" ry="6"/><circle class="ch-shine" cx="47.6" cy="63.6" r="1.6"/></g>
          <g class="ch-eye ch-eye-r"><ellipse cx="74" cy="66" rx="4.6" ry="6"/><circle class="ch-shine" cx="75.6" cy="63.6" r="1.6"/></g>
        </g>
        <g class="ch-round"><circle class="w" cx="46" cy="66" r="7.5"/><circle class="p" cx="46" cy="66" r="1.8"/><circle class="w" cx="74" cy="66" r="7.5"/><circle class="p" cx="74" cy="66" r="1.8"/></g>
        <g class="ch-wink"><path d="M68 67 Q74 62 80 67"/></g>
        <g class="ch-closed"><path d="M39 66 Q46 71 53 66"/><path d="M67 66 Q74 71 81 66"/></g>
        <g class="ch-glasses"><circle cx="46" cy="66" r="9"/><circle cx="74" cy="66" r="9"/><path d="M55 66 H65"/></g>
        <path class="ch-nose" d="M60 70 Q63 76 59 78"/>
        <path class="ch-mouth" d="M49 84 Q60 89 71 83"/>
        <path class="ch-mouth-o" d="M46 82 Q60 98 74 81 Q60 86 46 82 Z"/>
        <g class="ch-grin"><path class="m" d="M44 81 Q60 100 76 80 Q60 85 44 81 Z"/><path class="t" d="M46 82 Q60 86 74 81 L73 85 Q60 89 47 85 Z"/></g>
        <path class="ch-smirk" d="M51 86 Q62 87 71 80"/>
        <g class="ch-grit"><rect x="49" y="82" width="22" height="7" rx="3"/><path d="M53.5 82 V89 M58 82 V89 M62.5 82 V89 M67 82 V89"/></g>
        <path class="ch-sweat" d="M92 40 Q96 48 92 51 Q88 48 92 40 Z"/>
        <g class="ch-blush"><path d="M36 76 l4 -3 M40 77 l4 -3 M44 78 l4 -3"/><path d="M72 78 l4 -3 M76 77 l4 -3 M80 76 l4 -3"/></g>
        <g class="ch-gloom"><path d="M40 40 V52 M48 38 V50 M56 37 V48 M64 37 V48 M72 38 V50 M80 40 V52"/></g>
        <path class="ch-o" d="M57 84 a3 3.5 0 1 0 6 0 a3 3.5 0 1 0 -6 0"/>
        <path class="ch-snot" d="M58 80 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0"/>
        <g class="ch-fire"><path d="M36 56 l3 -5 M42 53 l1 -6 M48 53 l3 -5"/></g>
      </g>
      <g class="ch-paper"><rect class="pg" x="38" y="110" width="44" height="32" rx="2"/><path class="ln" d="M43 117 H77 M43 122 H74 M43 127 H77 M43 132 H70 M43 137 H66"/>
        <rect class="ch-page pg" x="60" y="110" width="22" height="32" rx="2"/><circle class="ch-hand" cx="38" cy="128" r="4.5"/><circle class="ch-hand" cx="82" cy="128" r="4.5"/></g>
      <g class="ch-laptop"><rect class="lid" x="38" y="112" width="44" height="26" rx="3"/><circle class="logo" cx="60" cy="125" r="3.5"/><rect class="base" x="32" y="137" width="56" height="5" rx="2"/>
        <circle class="ch-hand ch-tap-l" cx="44" cy="136" r="4.5"/><circle class="ch-hand ch-tap-r" cx="76" cy="136" r="4.5"/></g>
      <g class="ch-smoke"><circle cx="86" cy="30" r="5"/><circle cx="94" cy="22" r="4"/><circle cx="100" cy="14" r="3"/></g>
      <g class="ch-q"><text x="96" y="40">?</text><text x="106" y="26">?</text></g>
      <g class="ch-lines"><path d="M8 60 H22 M4 72 H20 M10 84 H22"/><path d="M98 60 H112 M100 72 H116 M98 84 H110"/></g>
      <g class="ch-z"><text x="92" y="30">z</text><text x="102" y="18">Z</text></g>
      <g class="ch-spark"><path d="M14 40 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z"/><path d="M104 88 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/></g>
    </g></svg>`;
  const dock = document.createElement("div"); dock.id = "chibi"; dock.hidden = true;
  dock.innerHTML = `<div class="bubble"><div class="bmeta"></div><div class="btext"></div></div><div class="blog" hidden></div><div class="ch-fig" title="clic: messaggi della sessione">${CHIBI}</div>`;
  document.body.appendChild(dock);
  dock.querySelector(".ch-fig").insertAdjacentHTML("beforeend", `<div class="ch-sym" aria-hidden="true"><i></i><i></i><i></i></div>`);
  // a character made of images replaces the drawn one: one image per state
  const pack = window.CF_CHAR;
  let pic = null;
  if (pack) {
    const url = f => "/char/" + encodeURIComponent(f);
    const img = () => Object.assign(document.createElement("img"), { alt: pack.name });
    pic = img(); dock.querySelector(".ch-fig > svg").replaceWith(pic);
    const icon = img(); icon.src = url(pack.icon); $("#aibtn svg").replaceWith(icon);
    Object.values(pack.states).forEach(f => { new Image().src = url(f); });
    pic.show = m => { const src = url(pack.states[m] || pack.states.idle); if (pic.getAttribute("src") !== src) pic.src = src; };
  }
  const btext = dock.querySelector(".btext"), bmeta = dock.querySelector(".bmeta"), blog = dock.querySelector(".blog");
  const VERB = { Read: "read", Grep: "read", Glob: "read", Edit: "edit", Write: "edit", MultiEdit: "edit", NotebookEdit: "edit" };
  const bubble = dock.querySelector(".bubble");
  const history = {};
  function ownerOf(file) {
    if (!file || !prev) return null;
    const c = prev.contracts.find(c => c.path === file || (c.files || []).some(f => f === file || file.startsWith(f.replace(/\/?\*.*$/, "") + "/")));
    return c ? c.id : null;
  }
  // the drawn character has no pose of its own for these two: it borrows one, the symbol above tells them apart
  const POSE = { confused: "think", ask: "idle" }, PACK_POSE = { confused: "think", ask: "talk" };
  // how long a message or an outcome stays before the character goes back to what the session is doing
  const HOLD = { talk: 6000, fail: 4000, pass: 4000, confused: 8000 };
  const SLEEP_AFTER = 25000, GIVE_UP = 600000, GIVE_UP_ASK = 1800000;  // silence: turn over, session stuck, question unanswered
  const sessions = {};  // what each session is doing: turn open, tools without a result, pending question
  let typing = 0, holdTimer = 0, sleepTimer = 0, held = 0, cur = null, curKey = "", curSession = "";
  function mood(m) {
    const was = dock.dataset.sym;
    dock.className = "m-" + (POSE[m] || m);
    dock.dataset.sym = m;
    if (pic) pic.show(pack.states[m] ? m : PACK_POSE[m] || m);
    if (m === "sleep" && was !== "sleep") { clearInterval(typing); cur = null; bubble.classList.remove("wide", "bad"); bmeta.innerHTML = ""; btext.textContent = "Zzz.."; }
  }
  function type(text) {  // the message appears letter by letter while the mouth moves
    clearInterval(typing); btext.textContent = ""; let i = 0;
    typing = setInterval(() => { btext.textContent = text.slice(0, i += 2); if (i >= text.length) { clearInterval(typing); btext.textContent = text; if (dock.dataset.sym === "talk") mood("idle"); } }, 28);
  }
  // fill the bubble with an event of a session
  function say(e, text, typed) {
    const c = ownerOf(e.file);
    bmeta.innerHTML = e.kind === "think" && !e.text ? "" : `<span>${e.side ? "subagente" : esc(e.agent || "claude")} ${esc(e.title || e.session)}</span>${c ? `<button data-go="${esc(c)}">${esc(c)}</button>` : ""}`;
    bubble.classList.remove("wide");
    bubble.classList.toggle("bad", e.kind === "error" || e.kind === "confused");
    cur = { text, full: e.full || text, of: e };
    typed ? type(text) : (clearInterval(typing), btext.textContent = text);
  }
  const busy = s => s && (s.ask || s.open || s.pending.size);
  // what to show when nothing new is being told: the question, the running tool, thinking, or nothing to do
  function rest() {
    if (Date.now() < held) return;
    let s = sessions[curKey];
    if (!busy(s)) {
      const other = Object.entries(sessions).filter(x => busy(x[1])).sort((a, b) => b[1].at - a[1].at)[0];
      if (other) { [curKey, s] = other; }
    }
    clearTimeout(sleepTimer);
    const keep = bubble.classList.contains("wide");  // the user is reading the whole message
    const show = (m, e, text) => { mood(m); if (!keep && (!cur || cur.of !== e)) say(e, text); };
    if (s && s.ask) show("ask", s.ask, s.ask.text);
    else if (s && s.pending.size) { const p = [...s.pending.values()].pop(); show(p.mood, p.e, p.e.text); }
    else if (s && s.open) {
      mood("think");
      if (!keep && !(cur && cur.of.kind === "think" && cur.of.session === s.session)) say({ kind: "think", session: s.session }, "Uhm..");
    } else {
      if (cur && cur.of.kind === "think" && !cur.of.text) mood("sleep");  // interrupted while thinking: nothing to keep in the bubble
      if (dock.dataset.sym !== "sleep") { mood("idle"); sleepTimer = setTimeout(() => mood("sleep"), SLEEP_AFTER); }
      return;
    }
    // a session that says nothing for very long was most likely closed or killed
    sleepTimer = setTimeout(() => { s.open = false; s.ask = null; s.pending.clear(); mood("sleep"); }, s.ask ? GIVE_UP_ASK : GIVE_UP);
  }
  function hold(m) {
    held = Date.now() + HOLD[m];
    clearTimeout(holdTimer); clearTimeout(sleepTimer);
    holdTimer = setTimeout(() => { held = 0; rest(); }, HOLD[m] + 20);
  }
  function release() { held = 0; clearTimeout(holdTimer); }
  // the AI button shows or hides the agent; the choice is remembered in this browser
  const aibtn = $("#aibtn");
  let aiOn = true;
  try { aiOn = localStorage.getItem("cf-ai") !== "off"; } catch {}
  function setAi(on) {
    aiOn = on; aibtn.setAttribute("aria-pressed", on); aibtn.classList.toggle("on", on);
    dock.hidden = !on;
    try { localStorage.setItem("cf-ai", on ? "on" : "off"); } catch {}
  }
  if (window.CF_LIVE && window.CF_AGENTS) {
    aibtn.hidden = false; setAi(aiOn);
    mood("sleep");
  }
  aibtn.addEventListener("click", () => setAi(!aiOn));
  function agentSay(e) {
    if (!aiOn) return;
    const key = e.session + (e.side ? "/sub" : "");
    const s = sessions[key] = sessions[key] || { session: e.session, title: e.title, open: false, ask: null, pending: new Map(), at: 0 };
    s.at = Date.now(); curKey = key; curSession = e.session;
    if (e.title) s.title = e.title;
    const done = () => { if (e.id) { s.pending.delete(e.id); if (s.ask && s.ask.id === e.id) s.ask = null; } };
    if (e.kind === "end") { s.open = false; s.ask = null; s.pending.clear(); if (e.side) delete sessions[key]; return rest(); }
    if (e.kind === "result") { done(); return rest(); }
    s.open = true;
    if (e.kind === "prompt") { s.ask = null; s.pending.clear(); release(); return rest(); }
    if (e.kind === "think" && !e.text) return rest();
    const c = ownerOf(e.file);
    let m;
    if (e.kind === "tool") {
      m = e.test ? "test" : VERB[e.tool] || "work";
      s.pending.set(e.id || e.text, { mood: m, e });
      release(); mood(m); say(e, e.text);
    } else if (e.kind === "ask") {
      m = "ask"; s.ask = e; release(); mood(m); say(e, e.text);
    } else if (e.kind === "think") {
      if (Date.now() < held) return;
      m = "think"; mood(m); say(e, e.text);
    } else {  // say, error, confused, pass: told, then back to what the session is doing
      m = { say: "talk", error: "fail" }[e.kind] || e.kind;
      done(); release(); mood(m); say(e, e.kind === "confused" ? "Eh..? " + e.text : e.text, m === "talk"); hold(m);
    }
    if (m === "ask" || m === "think" || HOLD[m] === undefined) { clearTimeout(sleepTimer); sleepTimer = setTimeout(() => { s.open = false; s.ask = null; s.pending.clear(); mood("sleep"); }, m === "ask" ? GIVE_UP_ASK : GIVE_UP); }
    const h = history[e.session] = history[e.session] || [];
    h.push({ time: e.time || "", kind: e.kind, text: e.text, full: e.full || e.text });
    if (h.length > 300) h.shift();
    if (!blog.hidden) drawLog();
    if (c) {
      document.querySelectorAll(`.gcard[data-id="${c}"]`).forEach(x => { x.classList.remove("touch"); void x.offsetWidth; x.classList.add("touch"); });
      if (m === "edit") window.__graph.pulse(c, "flow");
    }
  }
  dock.addEventListener("click", ev => {
    const g = ev.target.closest("[data-go]");
    if (g) return window.__cf.show(document.body.dataset.mode || "graph", g.dataset.go);
    const item = ev.target.closest(".hi");
    if (item) return item.classList.toggle("open");
    if (ev.target.closest(".ch-fig")) { blog.hidden = !blog.hidden; if (!blog.hidden) drawLog(); return; }
    // the bubble: the whole message, then back to the short one
    if (ev.target.closest(".bubble") && cur) {
      clearInterval(typing);
      const wide = bubble.classList.toggle("wide");
      btext.textContent = wide ? cur.full : cur.text;
    }
  });
  function drawLog() {  // every message of the session, short; a click opens one in full
    const h = history[curSession] || [];
    const title = (sessions[curKey] && sessions[curKey].title) || curSession || "-";
    blog.innerHTML = `<div class="bh">sessione ${esc(title)} · ${h.length} messaggi</div>` + (h.length ? h.map(x =>
      `<div class="hi ${x.kind}"><span class="ht">${esc(x.time)}</span><span class="hs">${esc(x.text)}</span><span class="hf">${esc(x.full)}</span></div>`).join("") : "<div class=hi>nessun messaggio</div>");
    blog.scrollTop = blog.scrollHeight;
  }
  window.__live = { apply, agentSay };
})();
