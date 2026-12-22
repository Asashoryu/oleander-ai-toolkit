// contract-factory live mode: follows the workspace through the local server (`build.py start`) and shows what changes.
// Sections: state, diff, decorate, stages, connection.
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const RECENT = 45000;  // how long a changed contract or ticket stays marked

  // ------------------------------------------------------------------ state
  let prev = window.CONTRACT_DATA;
  const recent = {};  // "c:<id>" | "k:<key>" | "t:<id>" -> time of the change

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
    set(".box, .gcard, .tr", "agent", el => !!prev.flow && el.dataset.id === agentC);
    set(".cl, .gcl", "agent", el => !!prev.flow && el.dataset.k === agentK);
    set(".tkt", "agent", el => !!prev.flow && el.dataset.t === f.ticket);
    set(".box, .gcard, .tr", "changed", el => fresh("c:" + el.dataset.id));
    set(".cl, .gcl", "changed", el => fresh("k:" + el.dataset.k));
    set(".tkt", "changed", el => fresh("t:" + el.dataset.t));
    document.querySelectorAll(".agent-tag").forEach(n => n.remove());
    if (prev.flow) document.querySelectorAll(".box.agent > .bh .meta, .gcard.agent > .gch").forEach(m =>
      m.insertAdjacentHTML("afterbegin", `<span class="agent-tag"><i></i>${esc(f.flow || "agente")}</span>`));
  }
  document.addEventListener("cf:rendered", decorate);
  setInterval(decorate, 5000);  // let the "changed" marks expire

  // ------------------------------------------------------------------ the stages of the work, and the old handoffs (a tab of the side dock)
  const when = t => String(t || "").replace("T", " ");
  const stageRow = s => {
    const b = document.createElement("button"); b.className = "stg"; b.dataset.file = s.path; b.title = s.path;  // opens as any file (middle click or Ctrl+click: a tab of its own)
    const name = Object.assign(document.createElement("span"), { className: "sn", textContent: s.name });
    const st = Object.assign(document.createElement("span"), { className: "pill " + (s.status || ""), textContent: s.status || "" });
    if (!s.status) st.hidden = true;
    b.append(name, st);
    const bits = [s.started ? `${when(s.started)} → ${s.ended ? when(s.ended) : "in corso"}` : s.created ? `scritto ${when(s.created)}` : "", s.goals ? `${s.goals} obiettivi` : "", s.total ? `${s.total} passi` : "",
                  s.locks && s.locks.length ? "lock: " + s.locks.join(", ") : "", s.related && s.related.length ? "legato a " + s.related.join(", ") : ""].filter(Boolean).join(" · ");
    if (bits) b.append(Object.assign(document.createElement("small"), { textContent: bits }));
    if (s.goal) b.append(Object.assign(document.createElement("span"), { className: "sg", textContent: s.goal }));
    return b;
  };
  function drawStages(d) {
    $("#stagen").textContent = d.stages.filter(x => ["planned", "building", "incomplete"].includes(x.status)).length;  // the ones still to be worked
    const out = [];
    const rank = { building: 0, planned: 1, incomplete: 2, complete: 3, abandoned: 4 };  // the ones to work first; within a state the newest first
    const sorted = d.stages.slice().sort((a, b) => (rank[a.status] ?? 5) - (rank[b.status] ?? 5) || (b.created || "").localeCompare(a.created || ""));
    if (sorted.length) out.push(...sorted.map(stageRow));
    else out.push(Object.assign(document.createElement("p"), { className: "empty", textContent: "Nessuno stage ancora." }));
    if (d.handoffs.length) {
      out.push(Object.assign(document.createElement("h4"), { textContent: "Handoff precedenti" }));
      out.push(...d.handoffs.map(h => stageRow({ path: h.path, name: h.when, status: "" })));
    }
    $("#stagelist").replaceChildren(...out);
  }
  const loadStages = () => fetch("stages").then(r => r.ok ? r.json() : null).then(d => d && drawStages(d)).catch(() => {});
  if (window.CF_LIVE) {
    $("#stagesbtn").hidden = false; 
    $("#stagesbtn").addEventListener("click", () => setTimeout(loadStages, 0));
    loadStages();
    let tick = 0;  // open: every 2 seconds; closed: every 10, only to keep the number right
    setInterval(() => { tick++; if (!document.hidden && ($("#stagepanel").classList.contains("open") || tick % 5 === 0)) loadStages(); }, 2000);
  }

  // ------------------------------------------------------------------ connection
  function apply(next) {
    const ev = diff(prev, next), now = Date.now();
    ev.forEach(e => { if (e.c) recent["c:" + e.c] = now; if (e.k) recent["k:" + e.k] = now; if (e.t) recent["t:" + e.t] = now; });
    prev = next;
    window.__cf.reload(next);
    window.__graph.reload(next);
    decorate();
    // a pulse climbs from what the agent touched: red when a ticket opens, green when it is resolved, yellow otherwise
    ev.forEach(e => { const key = e.k || e.c; if (key) window.__graph.pulse(key, e.bad ? "bad" : e.kind === "ok" ? "ok" : "flow"); });
  }
  const dot = $("#live");
  let stream = null, at = "", asleep = false;
  function connect(resume) {
    const es = stream = new EventSource(resume ? "events?at=" + encodeURIComponent(at || "stale") : "events");
    const on = (name, work) => es.addEventListener(name, m => { if (m.lastEventId) at = m.lastEventId; work(m); });
    on("data", m => { dot.className = "live on"; apply(JSON.parse(m.data)); });
    on("hello", m => {
      // the server restarted (maybe with new code): reload the page instead of running the old one
      const boot = JSON.parse(m.data || "{}").boot;
      if (boot && window.CF_BOOT && boot !== window.CF_BOOT) return location.reload();
      window.CF_BOOT = window.CF_BOOT || boot;
      dot.className = "live on";
    });
    on("agent", m => agentSay(JSON.parse(m.data)));
    es.onerror = () => {
      dot.className = "live off";
      fetch("session").then(r => { if (r.status === 401) location.reload(); }).catch(() => {});  // restarted: the password again
      // an error answer (a linked computer that went away) ends the stream for good: ask again later
      if (es.readyState === EventSource.CLOSED) setTimeout(() => { if (stream === es && !asleep) connect(true); }, 5000);
    };
  }
  // the factory of the computer keeps pages out of sight: they stop listening, and pick up where they were when shown
  function sleep() { if (!stream || asleep) return; asleep = true; stream.close(); window.dispatchEvent(new Event("cf-sleep")); }
  function wake() { if (!asleep) return; asleep = false; connect(true); window.dispatchEvent(new Event("cf-wake")); }
  // ------------------------------------------------------------------ the files of the project: a list on the right, the content in the card against it
  // a folder opens inside the list (kept in a history: root, up, back, forward); a file opens in the card; the button closes the list
  const openFolder = dir => { window.__cf.openPanel("filespanel", true); goFiles(dir === "" ? "." : dir); };
  const files = { hist: ["."], at: 0, dir: ".", parent: null, open: "", sig: "" };
  function drawFiles(d) {
    files.dir = d.path || "."; files.parent = d.parent || null;
    const ul = document.createElement("ul"); ul.className = "rp-dir";  // the list of the folder as the card has always drawn it
    d.entries.forEach(e => {
      const li = ul.appendChild(document.createElement("li")), a = Object.assign(document.createElement("a"), { href: "#file", className: "fl" + (!e.dir && e.path === files.open ? " on" : ""), title: e.path, textContent: e.dir ? e.name + "/" : e.name });
      a.dataset.fpath = e.path; a.dataset.fdir = e.dir ? "1" : "";
      li.append((e.dir ? "📁" : "📄") + " ", a);
    });
    if (!d.entries.length) ul.append(Object.assign(document.createElement("li"), { textContent: "(vuota)" }));
    $("#fileslist").replaceChildren(ul);
    $("#filespath").textContent = files.dir === "." ? "/" : "/" + files.dir;
    const nav = k => document.querySelector(`#filesnav [data-f=${k}]`);
    nav("root").disabled = files.dir === "."; nav("up").disabled = !files.parent && files.dir === ".";
    nav("back").disabled = files.at <= 0; nav("fwd").disabled = files.at >= files.hist.length - 1;
  }
  function loadFiles(quiet) {
    fetch("ref?p=" + encodeURIComponent(files.dir === "." ? "." : "./" + files.dir)).then(r => r.ok ? r.json() : null).then(d => {
      if (!d || d.kind !== "folder") return;
      const sig = JSON.stringify([d.path, d.entries, files.open]);
      if (quiet && sig === files.sig) return;
      files.sig = sig; const top = $("#filespanel").scrollTop; drawFiles(d); $("#filespanel").scrollTop = quiet ? top : 0;
    }).catch(() => {});
  }
  function goFiles(dir, how) {
    if (how === "back") files.at = Math.max(0, files.at - 1);
    else if (how === "fwd") files.at = Math.min(files.hist.length - 1, files.at + 1);
    else { files.hist = files.hist.slice(0, files.at + 1); if (files.hist[files.at] !== dir) files.hist.push(dir); files.at = files.hist.length - 1; }
    files.dir = how === "back" || how === "fwd" ? files.hist[files.at] : dir; files.sig = ""; loadFiles();
  }
  document.addEventListener("click", ev => {
    if (ev.ctrlKey || ev.metaKey) return;
    const n = ev.target.closest("#filesnav [data-f]");
    if (n && !n.disabled) {
      const k = n.dataset.f;
      if (k === "root") goFiles(".");
      else if (k === "up") goFiles(files.parent || ".");
      else goFiles("", k);
      return;
    }
    const r = ev.target.closest("#fileslist .fl");
    if (!r) return;
    ev.preventDefault();
    if (r.dataset.fdir) goFiles(r.dataset.fpath);
    else { files.open = r.dataset.fpath; files.sig = ""; window.__live.preview("./" + r.dataset.fpath); loadFiles(true); }
  });
  if (window.CF_LIVE) {
    const fb = $("#filesbtn"); fb.hidden = false;
    fb.addEventListener("click", () => setTimeout(() => { if ($("#filespanel").classList.contains("open")) loadFiles(); }, 0));
    setInterval(() => { if ($("#filespanel").classList.contains("open") && !document.hidden) loadFiles(true); }, 3000);
  }
  if (window.CF_LIVE) { dot.hidden = false; decorate(); connect(); }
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
    const url = f => "char/" + encodeURIComponent(f);  // relative: the page may be under the gateway
    const img = () => Object.assign(document.createElement("img"), { alt: pack.name });
    pic = img(); dock.querySelector(".ch-fig > svg").replaceWith(pic);
    const icon = img(); icon.src = url(pack.icon); $("#aibtn svg").replaceWith(icon);
    Object.values(pack.states).forEach(f => { new Image().src = url(f); });
    pic.show = m => { const src = url(pack.states[m] || pack.states.idle); if (pic.getAttribute("src") !== src) pic.src = src; };
  }
  const btext = dock.querySelector(".btext"), bmeta = dock.querySelector(".bmeta"), blog = dock.querySelector(".blog");
  const VERB = { Read: "read", Grep: "read", Glob: "read", Edit: "edit", Write: "edit", MultiEdit: "edit", NotebookEdit: "edit",
    read: "read", grep: "read", glob: "read", find: "read", ls: "read", edit: "edit", write: "edit", multiedit: "edit" };  // the second line: opencode and Pi
  const bubble = dock.querySelector(".bubble");
  const history = {};
  // ---- markdown of what the agent writes. The text is not trusted (it can quote files and web pages): raw HTML is
  // shown as text, and the result is rebuilt keeping only the elements below and links to web or mail addresses
  const PROSE = new Set(["say", "think", "ask"]);  // the other kinds are commands and outputs: shown as they are
  const TAGS = new Set("P BR HR H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE PRE CODE STRONG EM DEL A TABLE THEAD TBODY TR TH TD".split(" "));
  function linkTo(node, href, base) {
    if (/^(https?:\/\/|mailto:)/i.test(href)) {
      const a = Object.assign(document.createElement("a"), { href, target: "_blank", rel: "noopener noreferrer", title: href });
      return node.appendChild(a);
    }
    if (!href || /^(?!file:)[a-z][a-z0-9+.-]*:/i.test(href)) return node.appendChild(Object.assign(document.createElement("span"), { title: href }));
    let ref = href;
    if (base && window.__cf) ref = window.__cf.resolvePath(base, href);  // written in a file: it leads from that file
    else if (!/^file:/i.test(href)) try { ref = decodeURIComponent(href); } catch { /* keep it as written */ }
    return node.appendChild(refLink(ref));
  }
  // ---- references: a contract, `contract#clause` or a file of the project, written as a link, in backticks or bare.
  // Each opens as a preview; the server says which names exist, so ordinary words are not turned into links
  const known = new Map();  // name -> true | false | "asking"
  const ID = () => prev.contracts.map(c => c.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  const EXT = "py|js|mjs|ts|tsx|jsx|md|json|css|html|yml|yaml|toml|sh|txt|rs|go|java|sql|rb|php|c|h|cpp|cs|kt|swift|ini|cfg|lock|csv|xml|vue|svelte";
  const TAIL = "(?:[:#]L?\\d+(?:-L?\\d+)?|#[\\w-]+)?";
  function refLink(ref, label) {
    const a = Object.assign(document.createElement("a"), { href: "#ref", className: "md-ref", title: "anteprima: " + ref });
    a.dataset.ref = ref;
    if (label !== undefined) a.textContent = label;
    return a;
  }
  function candidates(text) {
    const ids = ID(), out = [];
    const re = new RegExp("(?<![\\w/.:@-])(?:" + (ids.length ? "(?:" + ids.join("|") + ")(?:\\.md)?(?:#[\\w-]+)?|" : "") +
      "(?:\\.{0,2}/)?[\\w.-]+(?:/[\\w.-]+)+\\.\\w{1,8}" + TAIL + "|[\\w-]+\\.(?:" + EXT + ")" + TAIL + ")(?![\\w/-])", "g");
    for (let m; (m = re.exec(text));) out.push({ at: m.index, text: m[0].replace(/[.:]+$/, "") });
    return out;
  }
  function weak(t) { return /^[a-z][a-z0-9]*$/.test(t); }  // a lone lower-case word is a contract only when written as a reference
  function linkRefs(root) {
    const wanted = new Set();
    const walk = node => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 1) {
          if (n.tagName === "A" || n.tagName === "PRE" || n.classList.contains("md-ref")) continue;
          if (n.tagName === "CODE") { const t = n.textContent.trim(), c = candidates(t)[0]; if (c && c.text === t && known.get(t) !== false) swap(n, t, true); continue; }
          walk(n);
        } else if (n.nodeType === 3 && n.textContent.length > 2) {
          const t = n.textContent, found = candidates(t).filter(c => !weak(c.text));
          if (!found.length) continue;
          const frag = document.createDocumentFragment();
          let at = 0;
          for (const c of found) {
            if (known.get(c.text) !== true) { if (!known.has(c.text)) wanted.add(c.text); continue; }
            frag.append(t.slice(at, c.at), refLink(c.text, c.text)); at = c.at + c.text.length;
          }
          if (at) { frag.append(t.slice(at)); n.replaceWith(frag); }
        }
      }
    };
    function swap(code, t) {
      if (known.get(t) === true) { const a = refLink(t); code.replaceWith(a); a.append(code); } else if (!known.has(t)) wanted.add(t);
    }
    walk(root);
    if (wanted.size) ask([...wanted], root);
  }
  function ask(names, root) {
    names.forEach(n => known.set(n, "asking"));
    fetch("refs?" + names.slice(0, 60).map(n => "n=" + encodeURIComponent(n)).join("&")).then(r => r.ok ? r.json() : {}).then(found => {
      names.forEach(n => known.set(n, found[n] === true));
      if (root.isConnected && names.some(n => found[n] === true)) linkRefs(root);
    }).catch(() => names.forEach(n => known.delete(n)));
  }
  // the preview: a card beside the chat; a link inside it opens the next one, "←" goes back
  const card = Object.assign(document.createElement("aside"), { id: "refprev", hidden: true });
  card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "anteprima");
  document.body.appendChild(card);
  const trail = [];
  // the card keeps the size the user gave it (drag the left edge, the top edge or the corner), or fills the page
  const VIEW = window.CF_LIVE ? new URLSearchParams(location.search).get("view") : null;  // ?view=<ref>: this tab is only the viewer
  const viewUrl = ref => location.pathname + "?view=" + encodeURIComponent(ref);
  let size = {}, maxed = !!VIEW;
  try { size = JSON.parse(localStorage.getItem("cf.card") || "{}") || {}; } catch (e) { size = {}; }
  // with a list open (Stage, Off contract, Tickets) the card is docked against its left edge, as tall as the list; otherwise it sits beside the agent
  const listOpen = () => ["filespanel", "offpanel", "tktpanel", "stagepanel"].map(id => document.getElementById(id)).find(p => p && p.classList.contains("open"));
  function placeCard() {
    const list = listOpen(), docked = !!list && !maxed && innerWidth > 760;
    card.classList.toggle("docked", docked);
    if (docked) {
      const w = list.offsetWidth;
      card.classList.remove("sheet", "max");
      return Object.assign(card.style, { top: "67px", left: "auto", right: w + "px", width: Math.max(280, Math.min(size.w || 560, innerWidth - w - 8)) + "px", height: "" });
    }
    const r = dock.getBoundingClientRect(), shown = r.width > 0 && !dock.hidden, room = shown ? r.left - 24 : innerWidth - 32;
    const sheet = room < 340, right = sheet ? 8 : (shown ? innerWidth - r.left + 10 : 16);
    card.classList.toggle("sheet", sheet && !maxed); card.classList.toggle("max", maxed);
    if (maxed) return Object.assign(card.style, { left: "8px", right: "8px", top: "8px", width: "auto", height: "auto" });
    card.style.top = "";
    card.style.left = sheet ? "8px" : "auto";
    card.style.right = right + "px";
    card.style.width = sheet ? "auto" : Math.max(280, Math.min(size.w || 560, innerWidth - right - 8)) + "px";
    card.style.height = size.h ? Math.max(160, Math.min(size.h, innerHeight - 16)) + "px" : "";
  }
  // long lines wrap by default; the button of the head turns that off (the choice is kept)
  let wrap = true;
  try { wrap = localStorage.getItem("cf.wrap") !== "0"; } catch (e) { wrap = true; }
  const wrapBtn = () => {
    const b = Object.assign(document.createElement("button"), { textContent: "↩ a capo", title: wrap ? "a capo attivo: clicca per scorrere le righe in orizzontale" : "righe lunghe in orizzontale: clicca per andare a capo" });
    b.dataset.rp = "wrap"; b.setAttribute("aria-pressed", wrap); b.classList.toggle("on", wrap); return b;
  };
  const grips = ["l", "t", "lt"].map(k => Object.assign(document.createElement("div"), { className: "rp-grip rp-" + k, title: "trascina per ridimensionare" }));
  grips.forEach(g => g.addEventListener("pointerdown", ev => {
    if (maxed || ev.button) return;
    ev.preventDefault(); card.classList.add("sizing");
    const k = g.className.split(" ").pop().slice(3), r0 = card.getBoundingClientRect(), x0 = ev.clientX, y0 = ev.clientY;
    const move = e => {
      if (k.includes("l") && !card.classList.contains("sheet")) size.w = Math.round(r0.width + x0 - e.clientX);
      if (k.includes("t")) size.h = Math.round(r0.height + y0 - e.clientY);
      placeCard();
    };
    const done = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", done); removeEventListener("pointercancel", done);
      card.classList.remove("sizing");
      try { localStorage.setItem("cf.card", JSON.stringify(size)); } catch (e) { /* private window: the size lasts for the page */ }
    };
    addEventListener("pointermove", move); addEventListener("pointerup", done); addEventListener("pointercancel", done);
  }));
  grips.forEach(g => g.addEventListener("dblclick", () => { size = {}; try { localStorage.removeItem("cf.card"); } catch (e) { /* as above */ } placeCard(); }));
  // Word files are turned into text in the page, with the library loaded the first time one is opened
  let mammoth = null;
  const loadMammoth = () => mammoth || (mammoth = new Promise((ok, no) => {
    if (window.mammoth) return ok(window.mammoth);
    const s = Object.assign(document.createElement("script"), { src: "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js" });
    s.onload = () => ok(window.mammoth); s.onerror = () => { mammoth = null; no(new Error("libreria non raggiungibile")); };
    document.head.appendChild(s);
  }));
  function docx(d, body) {
    body.classList.add("md"); body.textContent = "Apro il documento…";
    Promise.all([loadMammoth(), fetch(d.raw).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error("errore " + r.status)))])
      .then(([m, arrayBuffer]) => m.convertToHtml({ arrayBuffer }))
      .then(res => {
        const out = document.createDocumentFragment();
        copy(new DOMParser().parseFromString(res.value, "text/html").body, out, d.path);  // only the elements of the list below survive
        body.replaceChildren(out); linkRefs(body);
      })
      .catch(e => { body.classList.remove("md"); body.textContent = "Non riesco ad aprire il documento: " + e.message; });
  }
  // a text file: coloured when its kind is known, with a number on each line; a csv also as a table
  function codeView(d) {
    const name = d.path || d.title, coloured = window.cfHighlight ? window.cfHighlight(d.text, name) : null;
    const pre = document.createElement("pre");
    (coloured || d.text.split("\n").map(l => [["", l]])).forEach((line, i) => {
      const row = document.createElement("span"); row.className = "ln"; row.dataset.n = i + 1;
      line.forEach(([c, t]) => { if (!c) return row.append(t); const k = document.createElement("span"); k.className = "tk-" + c; k.textContent = t; row.append(k); });
      row.append("\n"); pre.append(row);
    });
    if (d.site) {  // a page of the project: drawn as the browser would, sandboxed, with the source one click away
      const frame = Object.assign(document.createElement("iframe"), { src: d.site, title: d.title, className: "rp-page" });
      frame.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups allow-downloads");
      const bar = document.createElement("div"); bar.className = "rp-tools";
      const pg = Object.assign(document.createElement("button"), { textContent: "pagina" }), src = Object.assign(document.createElement("button"), { textContent: "sorgente" });
      const show = asPage => { frame.hidden = !asPage; pre.hidden = asPage; pg.classList.toggle("on", asPage); src.classList.toggle("on", !asPage); };
      pg.onclick = () => show(true); src.onclick = () => show(false); show(!d.line);  // a link to a line of the source shows the source
      bar.append(pg, src);
      return [bar, frame, pre];
    }
    const rows = window.cfTable ? window.cfTable(d.text, name) : null;
    if (!rows) return [pre];
    const table = document.createElement("table"); table.className = "rp-csv";
    rows.forEach((cells, i) => {
      const tr = table.appendChild(document.createElement("tr"));
      cells.forEach(c => tr.appendChild(document.createElement(i ? "td" : "th")).textContent = c);
    });
    const bar = document.createElement("div"); bar.className = "rp-tools";
    const tab = Object.assign(document.createElement("button"), { textContent: "tabella" }), raw = Object.assign(document.createElement("button"), { textContent: "testo" });
    const show = asTable => { table.hidden = !asTable; pre.hidden = asTable; tab.classList.toggle("on", asTable); raw.classList.toggle("on", !asTable); };
    tab.onclick = () => show(true); raw.onclick = () => show(false); show(true);
    bar.append(tab, raw);
    return [bar, table, pre];
  }
  // stages, register entries and tickets share one grammar: front matter (state, dates, relations) and a Log of `time · actor · event · detail`.
  // The card draws the first as a row of chips under the title and the second as a timeline.
  const isRecord = path => /(^|\/)(stages\/[^/]+|off_contract\/O-[^/]+|tickets\/T-[^/]+)\.md$/.test(path || "");
  function recordView(body, text, path) {
    const fm = {}; ((/^---\n([\s\S]*?)\n---/.exec(text) || [])[1] || "").split("\n").forEach(l => { const m = /^([A-Za-z_]+):\s*(.*)$/.exec(l); if (m && m[2].trim()) fm[m[1]] = m[2].trim(); });
    const chips = document.createElement("div"); chips.className = "rec-chips";
    const chip = (label, value, cls) => { if (!value) return; const c = document.createElement("span"); c.className = "rec-chip " + (cls || ""); c.innerHTML = (label ? `<i>${esc(label)}</i>` : "") + esc(value); chips.append(c); };
    chip("", fm.status, "st-" + (fm.status || "").replace(/[^a-z]/g, "")); chip("", fm.resolution); chip("", fm.type || fm.direction);
    chip("creata", (fm.created || "").replace("T", " ")); chip("inizio", (fm.started || "").replace("T", " ")); chip("fine", (fm.ended || "").replace("T", " "));
    chip("contratto", fm.contract && fm.clause ? fm.contract + "#" + fm.clause : fm.contract);
    chip("related", (fm.related || "").replace(/[\[\]]/g, "").trim()); chip("motivo", fm.reason);
    const h1 = body.querySelector("h1"); if (h1 && chips.childNodes.length) h1.after(chips);
    const log = [...body.querySelectorAll("h2")].find(h => /^Log$/i.test(h.textContent)), ul = log && log.nextElementSibling;
    if (ul && ul.tagName === "UL") {
      ul.classList.add("rec-log");
      // the entries are read from the raw text: a line `- time · actor · event · detail` and the lines indented under it (the body, told in words)
      const raw = ((/^## Log\s*\n([\s\S]*)$/m.exec(text) || [])[1] || "").split("\n"), entries = [];
      raw.forEach(l => {
        const m = /^- (\d{4}-\d\d-\d\d[^·]*?) · ([^·]+?) · ([a-z_]+)(?: · (.*))?$/.exec(l);
        if (m) entries.push({ t: m[1], who: m[2], ev: m[3], dt: m[4] || "", body: [] });
        else if (entries.length && (/^ {2}/.test(l) || !l.trim())) entries[entries.length - 1].body.push(l.slice(2));
      });
      let session = 0, open = false;
      entries.forEach(e => {
        if (e.ev === "session_began") { session++; open = true; }
        e.s = open ? session : 0; e.body = e.body.join("\n").trim();
        if (e.ev === "session_ended") open = false;
      });
      const items = [...ul.querySelectorAll(":scope > li")];
      if (items.length === entries.length) items.forEach((li, i) => {
        const e = entries[i], isStep = e.ev === "step";
        const op = /^- \*\*Problem:\*\* (.+)\n- \*\*Action:\*\* (.+)\n- \*\*Result:\*\* (.+?)(?:\n+([\s\S]*))?$/.exec(e.body);  // an operation: problem -> action -> result, then the whole description
        const head = `<time>${esc(e.t.replace("T", " "))}</time><b class="ev ev-${esc(e.ev)}">${esc(e.ev.replace(/_/g, " "))}</b>` +
          (e.s ? `<span class="ses">s${e.s}</span>` : "") + `<span class="who">${esc(e.who)}</span>` +
          (op ? "" : `<span class="dt">${esc(e.dt)}</span>`);
        const par = op ? `<div class="op"><p><i>problema</i>${esc(op[1])}</p><p><i>azione</i>${esc(op[2])}</p><p><i>risultato</i>${esc(op[3])}</p></div>` : "";
        const more = op ? (op[4] || "").trim() : e.body;
        if (more) {
          li.innerHTML = `<details><summary>${head}${par}</summary></details>`;
          const det = li.firstChild, inner = document.createElement("div"); inner.className = "rec-body md";
          inner.append(markdown(more, path)); det.append(inner);
        } else li.innerHTML = head + par + (isStep && !op ? '<span class="nodet">senza dettaglio</span>' : "");
        li.classList.toggle("has-body", !!more);
      });
    }
    body.querySelectorAll("table").forEach(t => t.classList.add("rec-table"));
  }
  let stamp = null;  // of the file the card shows: when it changes the card is drawn again
  // writing: a text file turns into a field to write in. The draft survives closing the field, a refresh of the card and a reload of the page;
  // it is kept with the hash of the file it was written on, so a save finds out whether the file moved meanwhile
  let editing = "", current = null, pendingNote = "", diskChanged = false;
  const drafts = (() => { try { return JSON.parse(localStorage.getItem("cf.drafts") || "{}") || {}; } catch (e) { return {}; } })();
  const keepDrafts = () => { try { localStorage.setItem("cf.drafts", JSON.stringify(drafts)); } catch (e) { /* lasts for the page */ } };
  const noteEl = (text, cls) => Object.assign(document.createElement("div"), { className: cls || "rp-note", textContent: text });
  function editorView(d, body, ref) {
    const draft = drafts[d.path];
    let baseSha = draft ? draft.sha : d.sha, latest = "";  // the hash the text started from; the one the disk has now, once known
    const bar = Object.assign(document.createElement("div"), { className: "rp-bar" });
    const save = Object.assign(document.createElement("button"), { textContent: "salva", title: "salva il file (Ctrl+S)" });
    const drop = Object.assign(document.createElement("button"), { textContent: "scarta", title: "butta via le modifiche e torna al file com'è" });
    const msg = Object.assign(document.createElement("span"), { className: "rp-msg" });
    bar.append(save, drop, msg);
    const warn = noteEl("", "rp-changed");
    warn.hidden = !(diskChanged || (draft && draft.sha !== d.sha));
    const keep = Object.assign(document.createElement("button"), { textContent: "tieni la mia", title: "il prossimo salvataggio sovrascrive la versione nuova" });
    const take = Object.assign(document.createElement("button"), { textContent: "prendi la nuova", title: "butta la mia bozza e riparti dal file com'è ora" });
    warn.append("Il file è cambiato sul disco mentre scrivevi. ", keep, " ", take);
    const ta = Object.assign(document.createElement("textarea"), { className: "rp-edit", spellcheck: false, value: draft ? draft.text : d.text });
    ta.setAttribute("aria-label", "contenuto di " + d.path);
    const dirty = () => ta.value !== d.text;
    const mark = () => { msg.textContent = dirty() ? "modificato, non salvato" : ""; };
    mark();
    ta.addEventListener("input", () => {
      if (!dirty() && baseSha === d.sha) delete drafts[d.path]; else drafts[d.path] = { sha: baseSha, text: ta.value };
      keepDrafts(); mark();
    });
    const fresh = () => latest ? Promise.resolve(latest) : fetch("ref?p=" + encodeURIComponent(ref)).then(r => r.json()).then(j => j.sha);
    keep.onclick = () => fresh().then(s => { baseSha = s; latest = ""; drafts[d.path] = { sha: s, text: ta.value }; keepDrafts(); diskChanged = false; warn.hidden = true; msg.textContent = "ora il salvataggio sovrascrive"; });
    take.onclick = () => { delete drafts[d.path]; keepDrafts(); diskChanged = false; preview(ref, true); };
    drop.onclick = () => {
      if (dirty() && !confirm("Butto via le modifiche non salvate?")) return;
      delete drafts[d.path]; keepDrafts(); editing = ""; diskChanged = false; preview(ref, true);
    };
    const send = () => {
      msg.textContent = "salvo…"; save.disabled = true;
      fetch("write", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: d.path, text: ta.value, sha: baseSha }) })
        .then(r => r.json().then(j => [r.ok, j])).then(([ok, j]) => {
          save.disabled = false;
          if (ok) { delete drafts[d.path]; keepDrafts(); editing = ""; diskChanged = false; pendingNote = j.note || "Salvato."; return preview(ref, true); }
          if (j.error === "conflict") { latest = j.sha; warn.hidden = false; msg.textContent = "non salvato"; return; }
          msg.textContent = j.message || "non riesco a salvare";
        }).catch(() => { save.disabled = false; msg.textContent = "non riesco a salvare: la connessione non risponde"; });
    };
    save.onclick = send;
    ta.addEventListener("keydown", ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") { ev.preventDefault(); send(); } });
    body.classList.add("rp-editing");
    body.append(bar, warn, ta);
  }
  function showCard(d, ref) {
    stamp = d ? d.stamp : "0";  // d: a contract or file ({text}), a folder ({entries}) or null when it is not there
    current = { d, ref };
    card.hidden = false; placeCard();
    const body = document.createElement("div"); body.className = "rp-body";
    if (d && d.editable && editing === d.path) editorView(d, body, ref);
    else if (!d) body.textContent = "Non l'ho trovato nel progetto: " + ref;
    else if (d.kind === "folder") {
      const ul = document.createElement("ul"); ul.className = "rp-dir";
      const row = (icon, label, ref) => { const li = ul.appendChild(document.createElement("li")); li.append(icon + " ", refLink(ref, label)); };
      if (d.parent) row("↑", "..", "./" + d.parent);
      d.entries.forEach(e => row(e.dir ? "📁" : "📄", e.dir ? e.name + "/" : e.name, "./" + e.path));
      if (!d.entries.length) ul.append(Object.assign(document.createElement("li"), { textContent: "(vuota)" }));
      body.append(ul);
    }
    else if (d.kind === "pdf") {
      body.classList.add("rp-pdf");
      body.append(Object.assign(document.createElement("iframe"), { src: d.raw, title: d.title }));
    }
    else if (d.kind === "image") {
      body.classList.add("rp-img");
      body.append(Object.assign(document.createElement("img"), { src: d.raw, alt: d.title, title: d.title }));
    }
    else if (d.kind === "docx") docx(d, body);
    else if (d.kind === "binary" || d.kind === "toolarge") body.textContent = d.kind === "binary" ? "File binario: nessuna anteprima." : "File troppo grande per l'anteprima.";
    else if (d.markdown && window.marked) {
      body.classList.add("md"); body.replaceChildren(markdown(d.text.replace(/^---\n[\s\S]*?\n---\n?/, "").replace(/<!--[\s\S]*?-->/g, ""), d.path));
      if (isRecord(d.path)) recordView(body, d.text, d.path);
    }
    else body.append(...codeView(d));
    if (d && d.cut) body.append(Object.assign(document.createElement("p"), { className: "rp-cut", textContent: "… file più lungo: mostrata solo la prima parte." }));
    if (d && d.editable && editing !== d.path && drafts[d.path]) body.prepend(noteEl("Hai una bozza non salvata di questo file: clicca «✎ modifica» per riprenderla."));
    if (pendingNote) { body.prepend(noteEl(pendingNote)); pendingNote = ""; }
    const head = document.createElement("div"); head.className = "rp-head";
    const back = Object.assign(document.createElement("button"), { textContent: "←", title: "indietro", disabled: trail.length < 2 });
    back.dataset.rp = "back";
    const title = Object.assign(document.createElement("b"), { textContent: d ? d.title : ref, title: d ? d.path : ref });
    head.append(back, title);
    if (d && d.path && d.title !== d.path) head.append(Object.assign(document.createElement("small"), { textContent: d.path }));
    if (d && d.contract) { const g = Object.assign(document.createElement("button"), { textContent: "grafo ◎", title: "mostra nel grafo" }); g.dataset.rp = "graph"; g.dataset.id = d.contract + (d.clause ? "#" + d.clause : ""); head.append(g); }
    if (d && d.site) { const o = Object.assign(document.createElement("button"), { textContent: "apri ↗", title: "apri la pagina con i suoi css e script in una scheda a parte" }); o.dataset.rp = "site"; o.dataset.url = d.site; head.append(o); }
    if (d && d.editable && window.CF_LIVE) {
      const w = Object.assign(document.createElement("button"), { textContent: editing === d.path ? "✎ chiudi" : "✎ modifica" + (drafts[d.path] ? " ●" : ""),
        title: editing === d.path ? "torna alla vista (la bozza resta)" : "scrivi il file direttamente da qui" });
      w.dataset.rp = "edit"; w.dataset.path = d.path; head.append(w);
    }
    card.classList.toggle("nowrap", !wrap);
    if (body.querySelector(":scope > pre, :scope > table.rp-csv")) head.append(wrapBtn());
    if (VIEW) { const h = Object.assign(document.createElement("button"), { textContent: "progetto", title: "la cartella del progetto" }); h.dataset.rp = "home"; head.append(h); }
    const dt = Object.assign(document.createElement("button"), { textContent: "⧉", title: "apri in una nuova scheda (anche: clic centrale o Ctrl+clic su un file o una cartella)" }); dt.dataset.rp = "detach"; dt.dataset.ref = ref;
    head.append(dt);
    if (!VIEW) {
      const mx = Object.assign(document.createElement("button"), { textContent: maxed ? "❐" : "⤢", title: maxed ? "riduci" : "a tutta pagina" }); mx.dataset.rp = "max";
      const x = Object.assign(document.createElement("button"), { textContent: "×", title: "chiudi (Esc)" }); x.dataset.rp = "close";
      head.append(mx, x);
    }
    if (VIEW) document.title = (d ? d.title : ref) + " · contract factory";
    card.replaceChildren(head, body, ...grips);
    if (d && d.clause && d.markdown) {
      const t = d.clause.toLowerCase(), h = [...body.querySelectorAll("h1,h2,h3,h4,td:first-child,strong")].find(e => e.textContent.trim().toLowerCase() === t);
      if (h) { h.scrollIntoView({ block: "start" }); h.classList.add("rp-hit"); }
    } else if (d && d.line) {
      const l = body.querySelector(`.ln[data-n="${d.line}"]`);
      if (l) { l.classList.add("rp-hit"); body.scrollTop = Math.max(0, l.offsetTop - 60); }
    }
    linkRefs(body);
    if (window.__cf) window.__cf.diagrams(body);  // after the card is attached: Mermaid measures the visible diagram
  }
  function preview(ref, back) {
    if (!back) trail.push(ref);
    if (VIEW && !back && !(window.history.state && window.history.state.ref === ref)) window.history.pushState({ ref }, "", viewUrl(ref));
    // a folder is not a file: it opens in the list of files on the right (a pattern such as `src/*.py` is a list of files and stays in the card)
    const folder = d => d && d.kind === "folder" && !VIEW && !/[*?]/.test(d.path || "") ? d : null;
    fetch("ref?p=" + encodeURIComponent(ref)).then(r => r.ok ? r.json() : null).then(d => {
      if (folder(d)) { if (!back) trail.pop(); return openFolder(d.path); }
      card.hidden = false; placeCard(); showCard(d, ref);
    }).catch(() => { card.hidden = false; placeCard(); showCard(null, ref); });
  }
  setInterval(() => {
    const ref = trail[trail.length - 1];
    if (card.hidden || document.hidden || !ref || stamp === null) return;
    fetch("ref?p=" + encodeURIComponent(ref) + "&stamp=1").then(r => r.ok ? r.json() : null).then(j => {
      if (!j || j.stamp === stamp || ref !== trail[trail.length - 1]) return;
      if (editing && current && current.d && editing === current.d.path) {  // being written: the card is not redrawn under the writer, who is told
        stamp = j.stamp; diskChanged = true;
        const warn = card.querySelector(".rp-changed"); if (warn) warn.hidden = false;
        return;
      }
      const body = card.querySelector(".rp-body"), top = body ? body.scrollTop : 0, left = body ? body.scrollLeft : 0;
      fetch("ref?p=" + encodeURIComponent(ref)).then(r => r.ok ? r.json() : null).then(d => {
        if (ref !== trail[trail.length - 1]) return;
        showCard(d, ref);
        const now = card.querySelector(".rp-body"); if (now) { now.scrollTop = top; now.scrollLeft = left; }
      });
    }).catch(() => {});
  }, 2000);
  card.addEventListener("click", ev => {
    const a = ev.target.closest(".md-ref"), b = ev.target.closest("[data-rp]");
    if (a) { ev.preventDefault(); return preview(a.dataset.ref); }
    if (!b) return;
    if (b.dataset.rp === "close") { card.hidden = true; trail.length = 0; }
    else if (b.dataset.rp === "back") { if (VIEW) return window.history.back(); trail.pop(); preview(trail[trail.length - 1], true); }
    else if (b.dataset.rp === "edit") { editing = editing === b.dataset.path ? "" : b.dataset.path; diskChanged = false; if (current) showCard(current.d, current.ref); }
    else if (b.dataset.rp === "detach") window.open(viewUrl(b.dataset.ref), "_blank", "noopener");
    else if (b.dataset.rp === "home") preview(".");
    else if (b.dataset.rp === "wrap") {
      wrap = !wrap; card.classList.toggle("nowrap", !wrap); b.classList.toggle("on", wrap); b.setAttribute("aria-pressed", wrap);
      b.title = wrap ? "a capo attivo: clicca per scorrere le righe in orizzontale" : "righe lunghe in orizzontale: clicca per andare a capo";
      try { localStorage.setItem("cf.wrap", wrap ? "1" : "0"); } catch (e) { /* lasts for the page */ }
    }
    else if (b.dataset.rp === "site") window.open(b.dataset.url, "_blank", "noopener");
    else if (b.dataset.rp === "max") { maxed = !maxed; b.textContent = maxed ? "❐" : "⤢"; b.title = maxed ? "riduci" : "a tutta pagina"; placeCard(); }
    else if (b.dataset.rp === "graph") window.__cf.show(document.body.dataset.mode || "graph", b.dataset.id);
  });
  addEventListener("keydown", ev => { if (ev.key === "Escape" && !card.hidden && !VIEW && !editing) { card.hidden = true; trail.length = 0; } });
  addEventListener("resize", () => { if (!card.hidden) placeCard(); });
  window.addEventListener("cf-panel", () => { if (!card.hidden) placeCard(); });
  function copy(from, to, base) {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (tag === "IMG") { copy({ childNodes: [] }, linkTo(to, n.getAttribute("src") || "", base)); to.lastChild.textContent = n.getAttribute("alt") || "immagine"; }
      else if (tag === "INPUT") to.append(n.hasAttribute("checked") ? "☑ " : "☐ ");
      else if (tag === "A") copy(n, linkTo(to, n.getAttribute("href") || "", base), base);
      else if (tag === "DIV" && n.classList.contains("diagram")) {  // the safe wrapper emitted for a Mermaid fence
        const el = to.appendChild(document.createElement("div")); el.className = "diagram";
        copy(n, el, base);
      }
      else if (!TAGS.has(tag)) copy(n, to, base);
      else {
        const el = to.appendChild(document.createElement(tag));
        if (tag === "PRE" && n.classList.contains("mmd")) el.className = "mmd";  // diagrams() turns only these into Mermaid
        if (tag === "OL" && /^\d+$/.test(n.getAttribute("start") || "")) el.start = +n.getAttribute("start");
        copy(n, el, base);
      }
    }
  }
  function markdown(src, base) {
    const r = new marked.Renderer();
    r.code = (code, lang) => {
      const body = typeof code === "object" ? code.text : code, l = typeof code === "object" ? code.lang : lang;
      const mermaid = String(l || "").trim().toLowerCase().split(/\s+/, 1)[0] === "mermaid";
      return mermaid ? `<div class="diagram"><pre class="mmd">${esc(body)}</pre></div>` : `<pre><code>${esc(body)}</code></pre>`;
    };
    r.html = h => esc(typeof h === "object" ? h.text : h);
    const html = marked.parse(src, { renderer: r, gfm: true, breaks: true, mangle: false, headerIds: false });
    const out = document.createDocumentFragment();
    copy(new DOMParser().parseFromString(html, "text/html").body, out, base);  // a parsed document runs and loads nothing
    return out;
  }
  function plainInto(el, text) { el.classList.remove("md"); el.textContent = text; }
  function fullInto(el, kind, text) {  // the whole message: prose as markdown, when the library is there
    if (!PROSE.has(kind) || !window.marked) return plainInto(el, text);
    el.classList.add("md"); el.replaceChildren(markdown(text)); linkRefs(el);
    if (window.__cf) window.__cf.diagrams(el);
  }
  // the short line of the bubble: the same words without the marks
  const unmark = t => String(t).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(\*\*|__|`+)/g, "").replace(/(^|\s)#{1,6}\s+/g, "$1");
  // chat (with the control bar): the bubble stays open on the whole message, with the composer under it
  let chatting = false;
  // the latest real message of each conversation and of all, brought back when the character fell asleep
  const lastBy = {};
  let lastAny = null;
  // the agent chosen in the chat: {key, chat, name}; chat is its conversation, null when it cannot be read.
  // Without one (null) the character follows every session
  let focus = null;
  const latest = () => focus ? lastBy[focus.chat] : lastAny;
  const ours = id => !focus || id === focus.chat;
  const entry = (kind, session, full, text) => ({ cur: { text: unmark(text), full, of: { kind, session, text } }, meta: "", bad: false });
  function expand() {
    bubble.classList.add("wide");
    cur ? fullInto(btext, cur.of.kind, cur.full) : plainInto(btext, !focus ? "Zzz.. scrivimi pure qui sotto."
      : focus.chat ? "Ancora nessun messaggio da questo agente. Scrivimi pure qui sotto."
        : "La conversazione di questo agente non è disponibile: premi >_ per vedere il suo terminale.");
    btext.scrollTop = 0;
  }
  function chat(on) {
    if (on === chatting) return;
    chatting = on; dock.toggleAttribute("data-chat", on); clearInterval(typing);
    if (on) {
      const l = latest();
      if (!cur && l) { cur = l.cur; bmeta.innerHTML = l.meta; bubble.classList.toggle("bad", l.bad); }
      const woke = dock.dataset.sym === "sleep";
      if (dock.dataset.sym === "talk" || woke) mood("idle");
      expand();
      if (woke) rest();  // awake: back to what its session is doing (thinking, working, a question)
      return;
    }
    blog.hidden = true; bubble.classList.remove("wide");
    if (dock.dataset.sym === "sleep") { cur = null; bubble.classList.remove("bad"); bmeta.innerHTML = ""; }
    plainInto(btext, dock.dataset.sym === "sleep" ? "Zzz.." : cur ? cur.text : "");
    // the chat is closed: when it is not thinking or working it goes back to sleep, after a moment
    if (dock.dataset.sym !== "sleep" && !busy(sessions[curKey])) {
      clearTimeout(sleepTimer);
      sleepTimer = setTimeout(() => { if (!chatting && !busy(sessions[curKey])) mood("sleep"); }, CHAT_SLEEP);
    }
  }
  function ownerOf(file) {
    if (!file || !prev) return null;
    const c = prev.contracts.find(c => c.path === file || (c.files || []).some(f => f === file || file.startsWith(f.replace(/\/?\*.*$/, "") + "/")));
    return c ? c.id : null;
  }
  // the drawn character has no pose of its own for these two: it borrows one, the symbol above tells them apart
  const POSE = { confused: "think", ask: "idle" }, PACK_POSE = { confused: "think", ask: "talk" };
  // how long a message or an outcome stays before the character goes back to what the session is doing
  const HOLD = { talk: 6000, fail: 4000, pass: 4000, confused: 8000 };
  const SLEEP_AFTER = 25000, CHAT_SLEEP = 4000, GIVE_UP = 600000, GIVE_UP_ASK = 1800000;  // silence: turn over, session stuck, question unanswered
  const sessions = {};  // what each session is doing: turn open, tools without a result, pending question
  let typing = 0, holdTimer = 0, sleepTimer = 0, held = 0, cur = null, curKey = "", curSession = "";
  function mood(m) {
    if (m === "sleep" && chatting) m = "idle";  // it sleeps only when it is not thinking and the chat is closed: with the chat open it stays awake
    const was = dock.dataset.sym;
    dock.className = "m-" + (POSE[m] || m);
    dock.dataset.sym = m;
    if (pic) pic.show(pack.states[m] ? m : PACK_POSE[m] || m);
    if (m === "sleep" && was !== "sleep" && !chatting) { clearInterval(typing); cur = null; bubble.classList.remove("wide", "bad"); bmeta.innerHTML = ""; plainInto(btext, "Zzz.."); }
  }
  function type(text) {  // the message appears letter by letter while the mouth moves
    clearInterval(typing); plainInto(btext, ""); let i = 0;
    typing = setInterval(() => { btext.textContent = text.slice(0, i += 2); if (i >= text.length) { clearInterval(typing); btext.textContent = text; if (dock.dataset.sym === "talk") mood("idle"); } }, 28);
  }
  // a session is named by its agent and its title, else by its number when there is more than one; its id stays in
  // the tooltip
  const seen = [], names = {};  // id -> {agent, title}
  function labelOf(id) {
    const n = names[id] || {}, agent = n.agent || "claude";
    return n.title ? `${agent} · ${n.title}` : agent + (id ? sessionName(id) : "");
  }
  function sessionName(id) {
    if (!seen.includes(id)) seen.push(id);
    return seen.length > 1 ? " " + (seen.indexOf(id) + 1) : "";
  }
  // fill the bubble with an event of a session
  function say(e, text, typed) {
    const c = ownerOf(e.file);
    sessionName(e.session);  // numbers follow the order of arrival; the history shows them, the bubble does not
    bmeta.innerHTML = c ? `<button data-go="${esc(c)}">${esc(c)}</button>` : "";
    bubble.classList.remove("wide");
    bubble.classList.toggle("bad", e.kind === "error" || e.kind === "confused");
    const whole = e.full || text;
    if (PROSE.has(e.kind)) text = unmark(text);
    cur = { text, full: whole, of: e };
    if (e.text) lastBy[e.session] = lastAny = { cur, meta: bmeta.innerHTML, bad: bubble.classList.contains("bad") };
    if (chatting) { clearInterval(typing); return expand(); }
    typed ? type(text) : (clearInterval(typing), plainInto(btext, text));
  }
  const busy = s => s && Date.now() - s.at < (s.ask ? GIVE_UP_ASK : GIVE_UP) && (s.ask || s.open || s.pending.size);
  // what to show when nothing new is being told: the question, the running tool, thinking, or nothing to do
  function rest() {
    if (Date.now() < held) return;
    let s = sessions[curKey];
    if (s && !ours(s.session)) s = undefined;
    if (!busy(s)) {
      const other = Object.entries(sessions).filter(x => ours(x[1].session) && busy(x[1])).sort((a, b) => b[1].at - a[1].at)[0];
      if (other) { [curKey, s] = other; }
    }
    clearTimeout(sleepTimer);
    const keep = !chatting && bubble.classList.contains("wide");  // the user is reading the whole message; a chat follows
    const show = (m, e, text) => { mood(m); if (!keep && (!cur || cur.of !== e)) say(e, text); };
    if (s && s.ask) show("ask", s.ask, s.ask.text);
    else if (s && s.pending.size) { const p = [...s.pending.values()].pop(); show(p.mood, p.e, p.e.text); }
    else if (s && s.open) {
      mood("think");
      if (!keep && !(cur && cur.of.kind === "think" && cur.of.session === s.session)) {
        // thinking with nothing to say: the bubble keeps the last message of the session, marked as what it is reasoning on
        const last = lastBy[s.session] || (!focus ? lastAny : null);
        say({ kind: "think", session: s.session, full: last ? last.cur.full : "" }, last ? last.cur.text : "Uhm..");
        bmeta.innerHTML = (last ? last.meta : "") + `<span class="btag">sta ragionando…</span>`;
      }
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
  // the AI button shows or hides the agent (its chat follows, control.js); the choice is remembered in this browser
  const aibtn = $("#aibtn");
  let aiOn = true;
  try { aiOn = localStorage.getItem("cf-ai") !== "off"; } catch {}
  function setAi(on, user) {
    aiOn = on; aibtn.setAttribute("aria-pressed", on); aibtn.classList.toggle("on", on);
    dock.hidden = !on || !window.CF_AGENTS;  // with the control alone there is only the chat
    try { localStorage.setItem("cf-ai", on ? "on" : "off"); } catch {}
    document.dispatchEvent(new CustomEvent("cf:ai", { detail: { on, user: !!user } }));
  }
  if (window.CF_LIVE && (window.CF_AGENTS || window.CF_CONTROL)) {
    aibtn.hidden = false; setAi(aiOn);
    if (window.CF_AGENTS) mood("sleep");
  }
  aibtn.addEventListener("click", () => setAi(!aiOn, true));
  function agentSay(e) {
    if (!aiOn) return;
    const key = e.session + (e.side ? "/sub" : "");
    const s = sessions[key] = sessions[key] || { session: e.session, title: e.title, open: false, ask: null, pending: new Map(), at: 0 };
    const mine = ours(e.session), settle = () => { if (mine) rest(); };
    s.at = Date.now();
    if (mine) { curKey = key; curSession = e.session; }
    if (e.title) s.title = e.title;
    names[e.session] = { agent: e.agent, title: e.title };
    const done = () => { if (e.id) { s.pending.delete(e.id); if (s.ask && s.ask.id === e.id) s.ask = null; } };
    if (e.kind === "end") { s.open = false; s.ask = null; s.pending.clear(); if (e.side) delete sessions[key]; return settle(); }
    if (e.kind === "result") { done(); return settle(); }
    s.open = true;
    if (e.kind === "prompt") { s.ask = null; s.pending.clear(); if (mine) release(); return settle(); }
    if (e.kind === "think" && !e.text) return settle();
    const c = ownerOf(e.file);
    let m;
    const toolMood = () => e.test ? "test" : VERB[e.tool] || "work";
    if (!mine) {  // kept for when its agent is chosen
      if (e.kind === "tool") s.pending.set(e.id || e.text, { mood: toolMood(), e });
      else if (e.kind === "ask") s.ask = e;
      else if (e.kind !== "think") done();
      if (e.kind === "say" || e.kind === "ask") lastBy[e.session] = entry(e.kind, e.session, e.full || e.text, e.text);
    } else if (e.kind === "tool") {
      m = toolMood();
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
    if (mine && (m === "ask" || m === "think" || HOLD[m] === undefined)) { clearTimeout(sleepTimer); sleepTimer = setTimeout(() => { s.open = false; s.ask = null; s.pending.clear(); mood("sleep"); }, m === "ask" ? GIVE_UP_ASK : GIVE_UP); }
    const h = history[e.session] = history[e.session] || [];
    h.push({ time: e.time || "", kind: e.kind, text: e.text, full: e.full || e.text });
    if (h.length > 300) h.shift();
    if (!blog.hidden) refreshLog(e.session);
    if (c) {
      document.querySelectorAll(`.gcard[data-id="${c}"]`).forEach(x => { x.classList.remove("touch"); void x.offsetWidth; x.classList.add("touch"); });
      if (m === "edit") window.__graph.pulse(c, "flow");
    }
  }
  dock.addEventListener("click", ev => {
    const ref = ev.target.closest(".md-ref");
    if (ref) { ev.preventDefault(); return preview(ref.dataset.ref); }
    if (ev.target.closest("a[href]")) return;  // a link opens, without folding the bubble or the history line
    const g = ev.target.closest("[data-go]");
    if (g) return window.__cf.show(document.body.dataset.mode || "graph", g.dataset.go);
    const move = ev.target.closest("[data-log]");
    if (move) return turnLog(move.dataset.log);
    if (ev.target.closest(".hst")) return;
    const item = ev.target.closest(".hi[data-at]");
    if (item) {
      const at = +item.dataset.at, open = item.classList.toggle("open");
      return open ? log.open.add(at) : log.open.delete(at);
    }
    if (ev.target.closest(".ch-fig")) return window.__live.onFigure ? window.__live.onFigure() : toggleLog();
    // the bubble: the whole message, then back to the short one
    if (ev.target.closest(".bubble") && cur && !chatting) {
      clearInterval(typing);
      const wide = bubble.classList.toggle("wide");
      wide ? fullInto(btext, cur.of.kind, cur.full) : plainInto(btext, cur.text);
    }
  });
  // ---- history: the whole session in groups of 5, read by the server from the transcript
  const GROUP = 5;
  // until: the position after the last message shown, null to follow the latest; open: the lines unfolded
  const log = { session: "", until: null, open: new Set(), total: 0, start: 0, shown: "", asked: 0, timer: 0 };
  function toggleLog() {
    blog.hidden = !blog.hidden;
    if (blog.hidden) return;
    resetLog();
  }
  function resetLog() {
    Object.assign(log, { session: focus ? focus.chat || "" : curSession, until: null, open: new Set(), shown: "", total: 0, start: 0 });
    blog.replaceChildren();
    drawLog();
  }
  function turnLog(to) {
    // first: the oldest of the groups ‹ walks through, counted from the latest
    const end = log.until === null ? log.total : log.until;
    const next = { first: log.total % GROUP || GROUP, older: log.start, newer: end + GROUP, last: log.total }[to];
    log.until = next >= log.total ? null : next;
    drawLog();
  }
  // a new message: only the group that follows the latest and the count change
  function refreshLog(session) {
    if (!ours(session) || log.session && session !== log.session) return;
    clearTimeout(log.timer);
    log.timer = setTimeout(drawLog, 300);
  }
  async function readLog() {
    // an agent without a conversation: never show another one in its place
    if (focus && !focus.chat) return { session: "", total: 0, start: 0, items: [], missing: true };
    const query = new URLSearchParams({ session: log.session, n: GROUP });
    if (log.until !== null) query.set("until", log.until);
    try {
      const r = await fetch("history?" + query);
      if (r.ok) return await r.json();
    } catch {}
    // no transcript to read: what the page has received since it was opened
    const session = log.session || curSession, h = (history[session] || []).filter(m => m.kind === "say" || m.kind === "ask").map(m => ({ ...m, steps: [] }));
    const end = log.until === null ? h.length : Math.min(log.until, h.length), start = Math.max(0, end - GROUP);
    return { session, total: h.length, start, items: h.slice(start, end), partial: true };
  }
  // what the agent did to reach an answer, in order: each kind has its own look (thinking, tool, message, question, error)
  const STEP = { think: "pensiero", tool: "strumento", say: "messaggio", ask: "domanda", error: "errore", pass: "test ok", work: "lavoro" };
  const stepsHTML = (steps, today) => steps.length ? `<div class="hst"><b>${steps.length} messaggi per arrivare qui</b>${steps.map(s =>
    `<div class="st ${esc(s.kind)}${s.side ? " side" : ""}"><span class="ht">${s.day && s.day !== today ? esc(s.day) + " " : ""}${esc(s.time)}</span><span class="sk">${esc(STEP[s.kind] || s.kind)}${s.side ? " · sub" : ""}</span><span class="ss" title="${esc(s.full || s.text)}">${esc(PROSE.has(s.kind) ? unmark(s.text) : s.text)}</span></div>`).join("")}</div>` : "";
  async function drawLog() {
    const turn = ++log.asked, d = await readLog();
    if (turn !== log.asked || blog.hidden) return;  // a newer request took over
    log.session = d.session; log.total = d.total; log.start = d.start;
    const end = d.start + d.items.length, latest = log.until === null;
    if (d.agent) names[d.session] = { agent: d.agent, title: d.title };
    const name = focus && (d.missing || d.session === focus.chat) ? focus.name : labelOf(d.session);
    const sig = JSON.stringify([d.session, d.start, d.total, end, d.partial, name, d.items.map(x => (x.steps || []).length)]);
    if (sig === log.shown) return;
    const samePlace = log.shown && JSON.parse(log.shown)[1] === d.start;
    const scroll = blog.scrollTop;
    log.shown = sig;
    const nav = (to, text, title, off) => `<button type="button" data-log="${to}" title="${title}" aria-label="${title}"${off ? " disabled" : ""}>${text}</button>`;
    const today = new Date().toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
    blog.innerHTML = `<div class="lhead"><span title="${esc(name)} · sessione ${esc(d.session || "-")}">${esc(name)}${d.partial ? " · solo da quando la pagina è aperta" : ""}</span>
      <span class="lnav">${nav("first", "«", "le prime risposte", d.start === 0)}${nav("older", "‹", "5 risposte precedenti", d.start === 0)}<b>${d.total ? `${d.start + 1}–${end} di ${d.total}` : "0"}</b>${nav("newer", "›", "5 risposte successive", latest)}${nav("last", "»", "le ultime risposte", latest)}</span></div>`
      + (d.items.length ? d.items.map((x, i) =>
        `<div class="hi ${esc(x.kind)}${log.open.has(d.start + i) ? " open" : ""}" data-at="${d.start + i}"><span class="ht">${x.day && x.day !== today ? esc(x.day) + " " : ""}${esc(x.time)}</span><span class="hs">${esc(PROSE.has(x.kind) ? unmark(x.text) : x.text)}</span>${(x.steps || []).length ? `<span class="hn" title="messaggi di ragionamento">${x.steps.length}</span>` : ""}<div class="hf"></div>${stepsHTML(x.steps || [], today)}</div>`).join("")
        : `<div class="hi">${d.missing ? "cronologia non disponibile per questo agente" : "nessuna risposta"}</div>`);
    blog.querySelectorAll(".hf").forEach((el, i) => fullInto(el, d.items[i].kind, d.items[i].full));
    blog.scrollTop = samePlace ? scroll : latest ? blog.scrollHeight : 0;
  }
  // the latest answer of a conversation read from its transcript, when the page has not received it: after a load,
  // a restart of the server, or the choice of another agent. Without a name: the transcript written last.
  // The character stays as it is: nothing new is happening
  async function recall(session) {
    const had = session ? lastBy[session] : null;
    let d;
    try {
      const r = await fetch("history?" + new URLSearchParams({ session, n: 50 }));
      if (!r.ok) return;
      d = await r.json();
    } catch { return; }
    const x = d.items.filter(m => m.kind === "say" || m.kind === "ask").pop();
    if (!x || (session ? lastBy[session] !== had : lastAny || focus)) return;  // what arrived meanwhile is newer
    const item = lastBy[d.session] = entry(x.kind, d.session, x.full, x.text);
    if (d.agent) names[d.session] = { agent: d.agent, title: d.title };
    if (!session) { lastAny = item; curSession = curSession || d.session; sessionName(d.session); }
    if (!ours(d.session) || (cur && !(had && cur === had.cur))) return;  // something else is on screen
    cur = item.cur;
    if (chatting) expand();
    else if (dock.dataset.sym !== "sleep") plainInto(btext, cur.text);
  }
  // the choice of an agent in the chat: bubble, mood and history become its own
  function select(next) {
    const same = focus && next ? focus.key === next.key && focus.chat === next.chat : focus === next;
    const renamed = same && next && focus.name !== next.name;
    focus = next;
    if (same) { if (renamed && !blog.hidden) drawLog(); return; }
    release(); clearInterval(typing); clearTimeout(sleepTimer);
    cur = null; bmeta.innerHTML = ""; bubble.classList.remove("bad");
    if (!chatting) bubble.classList.remove("wide");
    curSession = focus ? focus.chat || "" : lastAny ? lastAny.cur.of.session : "";
    curKey = curSession;
    const working = Object.values(sessions).some(s => ours(s.session) && busy(s));
    if (working) rest();
    else {
      mood("sleep");
      const l = latest();
      if (chatting) { if (l) { cur = l.cur; bubble.classList.toggle("bad", l.bad); } expand(); }
      else plainInto(btext, "Zzz..");
    }
    if (!blog.hidden) resetLog();
    // while it works, what it is doing stays on screen: the transcript is read only for an agent at rest
    if (window.CF_AGENTS && !working && (!focus || focus.chat)) recall(focus ? focus.chat : "");
  }
  if (window.CF_LIVE && window.CF_AGENTS) recall("");
  // a file, a folder or a contract opens in a tab of its own with the middle click or Ctrl+click: two or more can be read side by side
  const refOf = el => {
    const f = el.closest("[data-file], [data-fpath]"); if (f) return f.dataset.file || f.dataset.fpath;
    const m = el.closest(".md-ref"); if (m) return m.dataset.ref;
    const a = el.closest(".md a, .purpose a"), h = a && a.getAttribute("href");
    return h && !/^(https?:|mailto:|#)/i.test(h) && /\.md(?:#|$)/.test(h) ? h.replace(/^\.\//, "") : null;
  };
  if (window.CF_LIVE) {
    document.addEventListener("mousedown", ev => { if (ev.button === 1 && refOf(ev.target)) ev.preventDefault(); }, true);  // no auto-scroll
    document.addEventListener("auxclick", ev => { const r = ev.button === 1 && refOf(ev.target); if (r) { ev.preventDefault(); window.open(viewUrl(r), "_blank", "noopener"); } }, true);
    document.addEventListener("click", ev => {
      const r = (ev.ctrlKey || ev.metaKey) && refOf(ev.target);
      if (r) { ev.preventDefault(); ev.stopPropagation(); window.open(viewUrl(r), "_blank", "noopener"); }
    }, true);
  }
  if (VIEW) {
    document.body.classList.add("viewer");
    window.history.replaceState({ ref: VIEW }, "");
    addEventListener("popstate", ev => {
      const r = (ev.state && ev.state.ref) || VIEW;
      if (trail[trail.length - 2] === r) trail.pop(); else trail.push(r);
      preview(r, true);
    });
    preview(VIEW);
  }
  window.__live = { sleep, wake, render: (el, text) => fullInto(el, "say", text), preview, apply, agentSay, dock, chat, select, toggleLog, onFigure: null, aiOn: () => aiOn, setAi: on => setAi(on, true) };
})();
