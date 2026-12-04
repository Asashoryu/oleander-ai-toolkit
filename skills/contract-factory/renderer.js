// contract-factory renderer: contracts as nested boxes (chinese boxes), read in full, from `contract-tools export`.
// Sections: index, markdown, box, body, reveal, search, init.
(function () {
  let D;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ------------------------------------------------------------------ index
  let C, K, up, tByKey, tByC, citedBy;
  function load(data) {
  D = data; C = {}; K = {}; up = {}; tByKey = {}; tByC = {}; citedBy = {};
  D.contracts.forEach(c => { C[c.id] = c; c.children = []; });
  D.contracts.forEach(c => c.implements.forEach(p => C[p] && C[p].children.push(c.id)));
  D.contracts.forEach(c => c.clauses.forEach(k => { k.key = c.id + "#" + k.name; k.contract = c.id; K[k.key] = k; }));
  D.contracts.forEach(c => c.clauses.forEach(k => k.covered_by.forEach(r => (up[r] = up[r] || []).push(k.key))));
  D.contracts.forEach(c => c.cites.filter(x => x.mark === "parent").forEach(x => (citedBy[x.contract + "#" + x.clause] = citedBy[x.contract + "#" + x.clause] || []).push(c.id)));
  D.tickets.forEach(t => { (tByKey[t.contract + "#" + t.clause] = tByKey[t.contract + "#" + t.clause] || []).push(t); (tByC[t.contract] = tByC[t.contract] || []).push(t); });
  }
  const isOpen = t => t.status === "open" || t.status === "rerouted";
  const desc = id => { const s = new Set(), q = [id]; while (q.length) C[q.pop()].children.forEach(x => { if (!s.has(x)) { s.add(x); q.push(x); } }); return s; };
  const openIn = id => [...desc(id), id].reduce((n, x) => n + (tByC[x] || []).filter(isOpen).length, 0);
  const kind = c => c.root ? ["root", "radice"] : c.leaf ? ["leaf", "foglia"] : ["mid", "intermedio"];

  // ------------------------------------------------------------------ markdown
  const contractOf = href => { const m = /([a-z0-9_]+)\.md(?:#|$)/.exec(href || ""); return m && C[m[1]] ? m[1] : null; };
  // 🟢 parent#clause (a clause of the parent enforced here) and 🟡 this#clause (its own): the mark becomes a colour and the
  // text keeps only the clause name, the full name being the hover. The markdown of the contract is not changed
  const CITE = /(🟢|🟡)\s*(?:\[`([a-z0-9_]+)#([a-z0-9_]+)`\]\([^)]*\)|`([a-z0-9_]+)#([a-z0-9_]+)`)/g;
  const cites = text => text.split(/(```[\s\S]*?```)/).map(part => part.startsWith("```")
    ? part.replace(CITE, (_, m, c1, k1, c2, k2) => k1 || k2)  // inside a diagram: no colour possible, the name alone
    : part.replace(CITE, (_, m, c1, k1, c2, k2) => { const c = c1 || c2, k = k1 || k2;
        return `<a class="cite ${m === "🟢" ? "g" : "y"}" href="${c}.md#clauses" data-cite="${c}#${k}" aria-label="${c}#${k}">${k}</a>`; })).join("");
  function md(text) {
    const src = cites(String(text || "").replace(/<a id="[^"]*"><\/a>/g, ""));
    if (!window.marked) return `<pre>${esc(src)}</pre>`;
    const r = new marked.Renderer();
    r.code = (code, lang) => {
      const body = typeof code === "object" ? code.text : code, l = typeof code === "object" ? code.lang : lang;
      return l === "mermaid" ? `<div class="diagram"><pre class="mmd">${esc(body)}</pre></div>` : `<pre><code>${esc(body)}</code></pre>`;
    };
    return marked.parse(src, { renderer: r, mangle: false, headerIds: false });
  }
  let mmdReady = false;
  function diagrams(root) {
    if (!window.mermaid) return;
    if (!mmdReady) {
      mermaid.initialize({ startOnLoad: false, theme: "base", securityLevel: "strict", fontFamily: "Space Grotesk, sans-serif",
        themeVariables: { primaryColor: "#FFFCF4", primaryBorderColor: "#141414", primaryTextColor: "#141414", lineColor: "#141414",
          secondaryColor: "#FFE59A", tertiaryColor: "#F7E7C6", actorBkg: "#FFFCF4", actorBorder: "#141414", noteBkgColor: "#FFE59A", fontSize: "14px" } });
      mmdReady = true;
    }
    const nodes = [...root.querySelectorAll("pre.mmd")];
    nodes.forEach(n => { n.className = "mermaid"; n.textContent = n.textContent; });
    if (nodes.length) mermaid.run({ nodes }).catch(() => {});
  }

  // ------------------------------------------------------------------ box
  function boxHTML(id, path, viaParent) {
    const c = C[id], [kc, kl] = kind(c), open = openIn(id);
    const others = c.implements.filter(p => p !== viaParent);
    return `<div class="box" data-id="${esc(id)}" data-path="${esc(path)}">
      <div class="bh"><span class="tw">›</span><span class="kind ${kc}">${kl}</span><span class="nm">${esc(c.name)}</span><span class="id">${esc(id)}</span>
        <span class="meta">${c.children.length ? `<span class="pill">${c.children.length} figli</span>` : ""}<span class="pill">${c.clauses.length} clausole</span>
        ${viaParent && others.length ? `<span class="pill also" title="implementa anche ${esc(others.join(", "))}">+${others.length} padri</span>` : ""}
        ${open ? `<span class="pill bad">${open} ticket aperti</span>` : ""}<span class="pill gr" data-graph="${esc(id)}" title="mostra nel grafo">grafo ◎</span></span>
        <span class="pp">${esc(plain(c.purpose))}</span></div></div>`;
  }
  const plain = s => String(s || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();
  // plain text, but its links stay links (the closed box shows it without: a click there opens the box)
  const linked = s => String(s || "").split(/(\[[^\]]*\]\([^)\s]*\))/).map((part, i) => {
    const m = i % 2 && /^\[([^\]]*)\]\(([^)]*)\)$/.exec(part);
    return m ? `<a href="${esc(m[2])}">${esc(plain(m[1]))}</a>` : esc(String(part).replace(/[`*_]/g, "").replace(/\s+/g, " "));
  }).join("").trim();
  const chip = (cls, key, label, title) => `<span class="chip ${cls}" data-go="${esc(key)}" title="${esc(title || "")}">${esc(label)}</span>`;

  // ------------------------------------------------------------------ body
  function bodyHTML(id, path) {
    const c = C[id];
    let h = `<div class="bb" data-body="${esc(id)}"><p class="purpose">${linked(c.purpose)}</p>`;
    if (c.implements.length) h += `<p class="links">implementa ${c.implements.map(p => chip("up", p, p, C[p] ? C[p].name : "")).join("")}</p>`;
    if (c.folder != null) { const dir = c.folder ? c.folder + "/" : "./";
      h += `<h3>${c.folder ? "Cartella coperta" : "Repository coperto"}</h3><div class="files">${window.CF_LIVE ? `<button class="file" data-file="./${esc(c.folder)}" title="apri l'anteprima">${esc(dir)}</button>` : `<span>${esc(dir)}</span>`}</div>`; }
    if (c.files.length) h += `<h3>File che governa</h3><div class="files">${c.files.map(f => window.CF_LIVE ? `<button class="file" data-file="${esc(f.startsWith(".") || f.startsWith("/") ? f : "./" + f)}" title="apri l'anteprima">${esc(f)}</button>` : `<span>${esc(f)}</span>`).join("")}</div>`;
    h += `<h3>Come funziona</h3><div class="md">${md(c.view)}</div>`;
    h += `<h3>Clausole · ${c.clauses.length}</h3><div class="clauses">${c.clauses.map(k => clauseHTML(k)).join("")}</div>`;
    if (c.notes) h += `<h3>Note</h3><div class="md notes">${md(c.notes)}</div>`;
    const ts = tByC[id] || [];
    if (ts.length) h += `<h3>Ticket · ${ts.filter(isOpen).length} aperti su ${ts.length}</h3><div class="tkts">${ts.sort((a, b) => isOpen(b) - isOpen(a)).map(ticketHTML).join("")}</div>`;
    if (c.children.length) h += `<h3>Contratti figli · ${c.children.length}</h3><div class="kids">${c.children.map(ch => boxHTML(ch, path + "/" + ch, id)).join("")}</div>`;
    return h + `</div>`;
  }
  function clauseHTML(k) {
    const dn = k.covered_by.map(r => chip("dn", r, r, K[r] ? K[r].text : ""));
    const upc = (up[k.key] || []).map(r => chip("up", r, r, K[r] ? K[r].text : ""));
    const on = k.on.map(x => chip("on", x, x, C[x] ? C[x].name : ""));
    const cited = (citedBy[k.key] || []).map(x => chip("on", x, "🟢 " + x, "la View di " + x + " la cita"));
    const tk = (tByKey[k.key] || []).filter(isOpen).map(t => `<span class="chip tk" data-tk="${esc(t.id)}">${esc(t.id)}</span>`);
    const row = (label, xs) => xs.length ? `<span>${label}</span>${xs.join("")}` : "";
    const links = [row("coperta da", dn), row("copre", upc), row("enforced on", on), row("citata in", cited), row("ticket", tk)].filter(Boolean);
    return `<div class="cl" data-k="${esc(k.key)}"><span class="cn">${esc(k.name)}</span><span class="ct">${esc(k.text)}</span>
      <span class="cv"><span class="vt ${esc(k.type)}">${esc(k.type)}</span>${k.file ? `<span class="vf">${esc(k.file)}</span>` : ""}</span>
      ${links.length ? `<div class="links">${links.join(" · ")}</div>` : ""}</div>`;
  }
  const ticketHTML = t => `<div class="tkt ${esc(t.status)}" data-t="${esc(t.id)}"><b>${esc(t.title)}</b>
    <small>${esc(t.id)} · ${esc(t.status)} · ${esc(t.direction)} · ${esc(t.clause)}</small>
    <details><summary>problema e log</summary><div class="md">${md(t.problem)}</div>
    <p class="vf">${t.log.map(e => `${esc(e.time.replace("T", " "))} · ${esc(e.actor)} · ${esc(e.event)} · ${esc(e.detail)}`).join("<br>")}</p></details></div>`;

  function toggle(box, force) {
    const open = force ?? !box.classList.contains("open");
    let bb = box.querySelector(":scope > .bb");
    if (open && !bb) {
      box.insertAdjacentHTML("beforeend", bodyHTML(box.dataset.id, box.dataset.path));
      bb = box.querySelector(":scope > .bb"); diagrams(bb);
    }
    box.classList.toggle("open", open);
    if (bb) bb.hidden = !open;
    rendered();
  }
  const rendered = () => document.dispatchEvent(new CustomEvent("cf:rendered"));

  // ------------------------------------------------------------------ reveal
  function pathDown(from, to) {  // shortest chain of children from -> to, without `from`
    const prev = { [from]: null }, q = [from];
    while (q.length) { const x = q.shift(); if (x === to) break; C[x].children.forEach(y => { if (!(y in prev)) { prev[y] = x; q.push(y); } }); }
    if (!(to in prev)) return null;
    const out = []; for (let x = to; x !== from; x = prev[x]) out.unshift(x); return out;
  }
  function openChain(box, chain) {
    for (const id of chain) {
      toggle(box, true);
      const next = [...box.querySelectorAll(":scope > .bb > .kids > .box")].find(b => b.dataset.id === id);
      if (!next) return box; box = next;
    }
    return box;
  }
  function flash(el) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); el.scrollIntoView({ behavior: "smooth", block: "center" }); }
  function go(target, fromEl) {
    const [cid, clause] = target.split("#");
    if (!C[cid]) return;
    let box = null;
    // 1. an enclosing box already shows it (going up), 2. it is below the box we clicked in, 3. from its top-level root
    for (let b = fromEl && fromEl.closest(".box"); b; b = b.parentElement.closest(".box")) if (b.dataset.id === cid) { box = b; break; }
    if (!box && fromEl) {
      for (let b = fromEl.closest(".box"); b && !box; b = b.parentElement.closest(".box")) {
        const ch = pathDown(b.dataset.id, cid); if (ch) box = openChain(b, ch);
      }
    }
    if (!box) {
      const top = [...document.querySelectorAll("#tree > .box")].find(b => b.dataset.id === cid || pathDown(b.dataset.id, cid));
      if (!top) return;
      box = top.dataset.id === cid ? top : openChain(top, pathDown(top.dataset.id, cid));
    }
    toggle(box, true);
    const row = clause && box.querySelector(`:scope > .bb .cl[data-k="${CSS.escape(target)}"]`);
    flash(row || box);
  }

  // a link in the text: a web address opens in a new tab; "#clauses" and "#notes" lead inside the contract (to the clause
  // or the term the link names); "other.md" to that contract; a path to another file goes nowhere
  const LINKS = ".md a, .purpose a", WEB = /^(https?:\/\/|mailto:)/i;
  const label = el => el.textContent.replace(/[`*]/g, "").trim();
  function follow(e, a) {
    const href = a.getAttribute("href") || "";
    if (WEB.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; return; }  // the browser opens it
    e.preventDefault();
    const body = a.closest("[data-body]"), here = body && body.dataset.body, reader = a.closest("#gpanel");
    if (href === "#notes") {
      const notes = body && body.querySelector(":scope > .md.notes"); if (!notes) return;
      const term = label(a).toLowerCase(), row = [...notes.querySelectorAll("tr")].find(r => r.cells[0] && label(r.cells[0]).toLowerCase() === term);
      return flash(row || notes);
    }
    const cid = href.startsWith("#") ? here : contractOf(href); if (!cid || !C[cid]) return;
    const named = a.dataset.cite || (/([a-z0-9_]+#[a-z0-9_]+)/.exec(a.textContent) || [])[1];
    const target = K[named] ? named : K[cid + "#" + label(a)] ? cid + "#" + label(a) : cid;
    const row = K[target] && K[target].contract === here && body.querySelector(`:scope > .clauses > .cl[data-k="${CSS.escape(target)}"]`);
    if (row) return flash(row);  // already on the page: no need to draw the contract again
    if (target === here) {  // this same contract: its clauses if the link asks for them, else its beginning
      const list = body.querySelector(":scope > .clauses");
      return flash(/#clauses$/.test(href) && list ? list.previousElementSibling : body.querySelector(":scope > .purpose"));
    }
    if (reader) window.__graph.read(target); else go(target, a);
  }

  // the full name of a cited clause, at once (the browser's own tooltip waits about a second)
  const tip = document.body.appendChild(Object.assign(document.createElement("div"), { id: "cite-tip", hidden: true }));
  document.addEventListener("mouseover", e => {
    const a = e.target.closest && e.target.closest("a[data-cite]");
    if (!a) return;
    tip.textContent = a.dataset.cite; tip.hidden = false;
    const r = a.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = (r.top - h - 6 < 4 ? r.bottom + 6 : r.top - h - 6) + "px";
  });
  document.addEventListener("mouseout", e => { if (e.target.closest && e.target.closest("a[data-cite]")) tip.hidden = true; });
  addEventListener("scroll", () => { tip.hidden = true; }, true);

  document.addEventListener("click", e => {
    const file = e.target.closest("[data-file]");  // a file or folder a contract governs: the live page previews it
    if (file && window.__live) return window.__live.preview(file.dataset.file);
    if (e.target.closest("#gpanel")) {  // the graph's reader: links change the contract being read
      const gr = e.target.closest("[data-graph]"); if (gr) return window.__graph.focus(gr.dataset.graph);
      const a = e.target.closest(LINKS); if (a) return follow(e, a);
      const g = e.target.closest("[data-go]"); if (g) return window.__graph.read(g.dataset.go);
      const child = e.target.closest(".bh"); if (child) return window.__graph.read(child.parentElement.dataset.id);
    }
    const a = e.target.closest(LINKS); if (a) return follow(e, a);
    const gr = e.target.closest("[data-graph]"); if (gr) return show("graph", gr.dataset.graph);
    const g = e.target.closest("[data-go]"); if (g) return go(g.dataset.go, g);
    const tk = e.target.closest("[data-tk]");
    if (tk) { const el = (tk.closest(".box") || tk.closest("#gpanel")).querySelector(`.tkt[data-t="${CSS.escape(tk.dataset.tk)}"]`); if (el) { el.querySelector("details").open = true; flash(el); } return; }
    const bh = e.target.closest(".bh"); if (bh) toggle(bh.parentElement);
  });

  // ------------------------------------------------------------------ search
  const q = $("#q"), hits = $("#hits"); let res = [];
  q.addEventListener("input", () => {
    const s = q.value.trim().toLowerCase();
    if (s.length < 2) { hits.style.display = "none"; return; }
    res = [];
    D.contracts.forEach(c => (c.id + " " + c.name + " " + c.purpose).toLowerCase().includes(s) && res.push({ go: c.id, t: c.name, sub: c.id }));
    Object.values(K).forEach(k => (k.key + " " + k.text).toLowerCase().includes(s) && res.push({ go: k.key, t: k.key, sub: k.text }));
    hits.innerHTML = res.slice(0, 50).map((r, i) => `<div data-i="${i}"><b>${esc(r.t)}</b><small>${esc(r.sub)}</small></div>`).join("") || `<div><small>nessun risultato</small></div>`;
    hits.style.display = "block";
  });
  hits.addEventListener("click", e => { const d = e.target.closest("[data-i]"); if (d) { hits.style.display = "none"; jump(res[+d.dataset.i].go); } });
  q.addEventListener("keydown", e => { if (e.key === "Enter" && res[0]) { hits.style.display = "none"; jump(res[0].go); } if (e.key === "Escape") hits.style.display = "none"; });
  $("#collapse").onclick = () => document.querySelectorAll(".box.open").forEach(b => toggle(b, false));

  // ------------------------------------------------------------------ views: boxes and graph
  let mode = "boxes";
  function show(m, target) {
    mode = m;
    document.body.dataset.mode = m;
    $("#tree").hidden = $("#stats").hidden = m !== "boxes"; $("#gwrap").hidden = m !== "graph";
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    if (m === "graph") { window.__graph.show(); if (target) window.__graph.focus(target); }
    else if (target) go(target);
  }
  const jump = target => mode === "graph" ? window.__graph.focus(target) : go(target);
  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => show(b.dataset.mode));
  $("#gfit").onclick = () => window.__graph.fit();
  $("#gall").onchange = e => window.__graph.all(e.target.checked);

  // ------------------------------------------------------------------ draw (again after live data, keeping open boxes and scroll)
  function drawTree() {
    const openPaths = [...document.querySelectorAll(".box.open")].map(b => b.dataset.path).sort((a, b) => a.split("/").length - b.split("/").length);
    const y = window.scrollY;
    // a root that owns its children (they have no other parent) comes first; a cross-cutting one (security, simplicity) last
    const own = id => C[id].children.filter(x => C[x].implements.length === 1).length;
    const tops = D.contracts.filter(c => !c.implements.some(p => C[p])).map(c => c.id).sort((a, b) => own(b) - own(a) || a.localeCompare(b));
    $("#tree").innerHTML = tops.map(id => boxHTML(id, id, null)).join("");
    openPaths.forEach(p => { const b = document.querySelector(`.box[data-path="${CSS.escape(p)}"]`); if (b) toggle(b, true); });
    window.scrollTo(0, y);
    const nO = D.tickets.filter(isOpen).length, nL = D.contracts.reduce((n, c) => n + c.clauses.reduce((m, k) => m + k.covered_by.length, 0), 0);
    const stat = (v, l, w) => `<div class="stat${w ? " warn" : ""}"><b>${v}</b><span>${l}</span></div>`;
    $("#stats").innerHTML = stat(D.contracts.length, "contratti") + stat(Object.keys(K).length, "clausole") + stat(nL, "legami covered-by")
      + stat(nO, "ticket aperti", nO) + stat(D.lint_problems, "problemi di lint", D.lint_problems) + stat(D.generated.replace("T", " "), "generato");
    $("#title").textContent = D.project;
    document.title = D.project + " · contratti";
    rendered();
  }
  load(window.CONTRACT_DATA); drawTree();
  window.__cf = { go, toggle, show, body: id => bodyHTML(id, id), diagrams, reload(data) { load(data); drawTree(); } };
})();
