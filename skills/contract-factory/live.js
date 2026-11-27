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
    es.addEventListener("hello", () => { dot.className = "live on"; });
    es.onerror = () => { dot.className = "live off"; };
  }
  if (window.CF_LIVE) { dot.hidden = false; $("#feedbtn").hidden = false; band(); decorate(); connect(); }
  window.__live = { apply };
})();
