// contract-factory renderer: the contracts as a file tree; the one picked opens as a box, read in full, with its children
// nested inside (chinese boxes), from `contract-tools export`. Sections: index, markdown, box, body, tree, reveal, search, init.
(function () {
  let D;
  // the factory's settings turn motion off for every page (same origin, so they share the storage); the system's own setting is not asked
  const stillOn = () => { try { return localStorage.getItem("cf-motion") === "off"; } catch { return false; } };
  document.documentElement.classList.toggle("still", stillOn());
  addEventListener("storage", e => { if (e.key === "cf-motion") document.documentElement.classList.toggle("still", stillOn()); });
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
  // structural: covers exactly one file or folder (and is named after it); conceptual: anything else
  const isDir = c => !!c.covers && c.covers.endsWith("/");
  // one glyph says both: its shape the structure (folder or file: one path it covers; diamond: conceptual), its fill the role
  const icon = c => { const [, word, form] = shape(c), [kc, kl] = kind(c);
    return `<span class="ico ${form} ${kc}" title="${esc(kl + ", " + word + (c.kind === "structural" ? ": copre " + c.covers : ": copre più file o cartelle, o nessuno"))}"></span>`; };
  window.__icon = c => icon(c);
  const shape = c => c.kind !== "structural" ? ["c", "concettuale", "cpt"] : isDir(c) ? ["s", "strutturale", "dir"] : ["s", "strutturale", "doc"];

  // ------------------------------------------------------------------ markdown
  // where a link leads from the file it is written in: "../a/b.pdf" written in "x/y/z.md" is "x/a/b.pdf". A link that
  // climbs out of the project, or a path from the root ("/…"), stays as written
  const resolvePath = (base, href) => {
    let h = String(href || ""), tail = "";
    const cut = /[?#].*$/.exec(h);
    if (cut) { tail = cut[0][0] === "#" ? cut[0] : ""; h = h.slice(0, cut.index); }
    try { h = decodeURIComponent(h); } catch (e) { /* as written */ }
    if (!h) return base + tail;
    if (h[0] === "/" || /^file:/i.test(h)) return h + tail;
    const out = String(base || "").split("/").slice(0, -1);
    for (const part of h.split("/")) {
      if (part === "" || part === ".") continue;
      if (part !== "..") { out.push(part); continue; }
      if (!out.length) return href;
      out.pop();
    }
    return out.join("/") + tail;
  };
  // the contract a link names: "other.md" (a name), or a path that really is that contract's file
  const contractOf = (href, base) => {
    const m = /([a-z0-9_]+)\.md(?:#|$)/.exec(href || "");
    if (!m || !C[m[1]]) return null;
    const bare = String(href).split("#")[0];
    if (!bare.includes("/")) return m[1];
    const mine = C[m[1]].path;
    return mine === resolvePath(base, href).split("#")[0] || mine === bare.replace(/^\.\//, "") ? m[1] : null;
  };
  // 🟣 parent#clause (a clause of the parent enforced here) and 🟡 this#clause (its own): the mark becomes a colour and the
  // text keeps only the clause name, the full name being the hover. The markdown of the contract is not changed
  const CITE = /(🟣|🟢|🟡)\s*(?:\[`([a-z0-9_]+)#([a-z0-9_]+)`\]\([^)]*\)|`([a-z0-9_]+)#([a-z0-9_]+)`)/g;
  const cites = text => text.split(/(```[\s\S]*?```)/).map(part => part.startsWith("```")
    ? part.replace(CITE, (_, m, c1, k1, c2, k2) => k1 || k2)  // inside a diagram: no colour possible, the name alone
    : part.replace(CITE, (_, m, c1, k1, c2, k2) => { const c = c1 || c2, k = k1 || k2;
        return `<a class="cite ${m === "🟡" ? "y" : "g"}" href="${c}.md#clauses" data-cite="${c}#${k}" aria-label="${c}#${k}">${k}</a>`; })).join("");
  function md(text) {
    const src = cites(String(text || "").replace(/<a id="[^"]*"><\/a>/g, ""));
    if (!window.marked) return `<pre>${esc(src)}</pre>`;
    const r = new marked.Renderer();
    r.code = (code, lang) => {
      const body = typeof code === "object" ? code.text : code, l = typeof code === "object" ? code.lang : lang;
      const mermaid = String(l || "").trim().toLowerCase().split(/\s+/, 1)[0] === "mermaid";
      return mermaid ? `<div class="diagram"><pre class="mmd">${esc(body)}</pre></div>` : `<pre><code>${esc(body)}</code></pre>`;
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
    return `<div class="box" data-id="${esc(id)}" data-path="${esc(path)}" >
      <div class="bh"><span class="tw">›</span>${icon(c)}<span class="nm">${esc(c.name)}</span><span class="id">${esc(id)}</span>
        <span class="meta">${c.children.length ? `<span class="pill">${c.children.length} figli</span>` : ""}<span class="pill">${c.clauses.length} clausole</span>
        ${viaParent && others.length ? `<span class="pill also" title="implementa anche ${esc(others.join(", "))}">+${others.length} padri</span>` : ""}
        ${open ? `<span class="pill bad">${open} ticket aperti</span>` : ""}${(D.to_check || []).includes(id) ? `<span class="pill bad" title="modificato a mano: il parity check non è ancora passato">da controllare</span>` : ""}<span class="pill gr" data-graph="${esc(id)}" title="mostra nel grafo">grafo ◎</span></span>
        <span class="pp">${esc(plain(c.purpose))}</span></div></div>`;
  }
  const plain = s => String(s || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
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
    if (c.implements.length) h += `<p class="links">implementa ${c.implements.map(p => chip("up", p, p, C[p] ? C[p].name : "")
      + (c.implements.length > 1 && C[p] ? `<span class="vf">${esc(homePath(p).join(" / "))}</span>` : "")).join("")}</p>`;
    const leaves = c.children.filter(ch => C[ch].leaf), inner = c.children.filter(ch => !C[ch].leaf);  // leaves are listed here, not drawn as boxes inside
    if (leaves.length) h += `<p class="links">governa ${leaves.map(ch => chip("dn", ch, ch, C[ch].name)).join("")}</p>`;
    if (c.kind === "structural") {  // what it covers is its name: shown on its own, to open in the preview
      const root = c.covers === "./", what = root ? "Repository coperto" : isDir(c) ? "Cartella coperta" : "File coperto";
      h += `<h3>${what}</h3><div class="files">${window.CF_LIVE ? `<button class="file" data-file="${esc(c.covers)}" title="apri l'anteprima">${esc(c.covers)}</button>` : `<span>${esc(c.covers)}</span>`}</div>`;
    } else if (c.files.length) h += `<h3>File che governa</h3><div class="files">${c.files.map(f => window.CF_LIVE ? `<button class="file" data-file="${esc(f.startsWith(".") || f.startsWith("/") ? f : "./" + f)}" title="apri l'anteprima">${esc(f)}</button>` : `<span>${esc(f)}</span>`).join("")}</div>`;
    h += `<h3>Come funziona</h3><div class="md">${md(c.view)}</div>`;
    h += `<h3>Clausole · ${c.clauses.length}</h3><div class="clauses">${c.clauses.map(k => clauseHTML(k)).join("")}</div>`;
    if (c.notes) h += `<h3>Note</h3><div class="md notes">${md(c.notes)}</div>`;
    const ts = tByC[id] || [];
    if (ts.length) h += `<h3>Ticket · ${ts.filter(isOpen).length} aperti su ${ts.length}</h3><div class="tkts">${ts.sort((a, b) => isOpen(b) - isOpen(a) || ((b.log[0] || {}).time || "").localeCompare((a.log[0] || {}).time || "")).map(ticketHTML).join("")}</div>`;
    if (inner.length) h += `<h3>Contratti figli · ${inner.length}</h3><div class="kids">${inner.map(ch => boxHTML(ch, path + "/" + ch, id)).join("")}</div>`;
    return h + `</div>`;
  }
  function clauseHTML(k) {
    const dn = k.covered_by.map(r => chip("dn", r, r, K[r] ? K[r].text : ""));
    const upc = (up[k.key] || []).map(r => chip("up", r, r, K[r] ? K[r].text : ""));
    const on = k.on.map(x => chip("on", x, x, C[x] ? C[x].name : ""));
    const cited = (citedBy[k.key] || []).map(x => chip("on", x, "🟣 " + x, "la View di " + x + " la cita"));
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

  // ------------------------------------------------------------------ tree: the contracts as files and folders
  // The graph is a DAG: each contract has one home, the parent under which it unfolds; under its other parents it is a
  // shortcut that leads home. The home is a structural parent (the one whose folder holds its files, the deepest), else the conceptual parent whose folder holds them, else one below
  // the root contract rather than a transverse one, else the first it implements.
  let home = {}, sel = "", reading = false;
  const unfolded = new Set(), folded = new Set();  // by the reader; the top level starts unfolded
  const narrow = matchMedia("(max-width: 860px)"), files = $("#files"), tree = $("#tree");
  function tops() {  // a root that owns its children (they have no other parent) comes first; a cross-cutting one last
    const own = id => C[id].children.filter(x => C[x].implements.length === 1).length;
    return D.contracts.filter(c => !c.implements.some(p => C[p])).map(c => c.id).sort((a, b) => own(b) - own(a) || a.localeCompare(b));
  }
  const dirOf = f => f.replace(/^\.\//, "").replace(/[^/]*$/, "").replace(/\/$/, "");
  function commonDir(paths) {
    const split = paths.map(f => dirOf(f).split("/").filter(Boolean));
    if (!split.length) return "";
    let n = 0; while (split[0][n] !== undefined && split.every(s => s[n] === split[0][n])) n++;
    return split[0].slice(0, n).join("/");
  }
  function findHomes() {
    const root = D.contracts.find(c => c.root), main = root ? new Set([root.id, ...desc(root.id)]) : new Set();
    const under = id => C[id].files.length ? C[id].files : [...desc(id)].flatMap(x => C[x].files);
    home = {};
    D.contracts.forEach(c => {
      const mine = under(c.id).map(f => f.replace(/^\.\//, ""));
      const score = p => { const dir = (C[p].covers ? C[p].covers.replace(/^\.\//, "") : commonDir(C[p].files)).replace(/\/$/, "");
        return dir && mine.length && mine.every(f => f.startsWith(dir + "/")) ? dir.split("/").length : 0; };
      const parents = c.implements.filter(p => C[p]);
      if (parents.length) home[c.id] = parents.slice().sort((a, b) => (C[b].kind === "structural") - (C[a].kind === "structural") || score(b) - score(a) || main.has(b) - main.has(a))[0];
    });
  }
  function homePath(id) { const out = []; for (let x = id; x && !out.includes(x); x = home[x]) out.unshift(x); return out; }
  const isUnfolded = id => unfolded.has(id) || (!home[id] && !folded.has(id));
  function nodeHTML(id, under) {
    const c = C[id], [kc, kl] = kind(c), link = under && home[id] !== under, dir = c.children.length > 0;
    const open = !link && dir && isUnfolded(id), n = link ? 0 : openIn(id), many = c.implements.length;
    const row = `<div class="tr${!link && sel === id ? " on" : ""}${link ? " link" : ""}"${link ? "" : ` data-id="${esc(id)}"`}>
      ${dir && !link ? `<button class="ta" data-fold="${esc(id)}" aria-expanded="${open}" aria-label="apri o chiudi ${esc(id)}">›</button>` : `<span class="ta"></span>`}
      <button class="tl" data-sel="${esc(id)}" title="${esc(c.name + " · " + (link ? "scorciatoia: sta sotto " + homePath(id).slice(0, -1).join(" / ") : kl))}">
        <i class="ico ${link ? "sh" : shape(c)[2]} ${kc}">${link ? "↗" : ""}</i><span class="tx">${esc(id)}</span>
        ${many > 1 && !link ? `<span class="tm" title="implementa ${esc(c.implements.join(", "))}">⑂${many}</span>` : ""}
        ${n ? `<b class="tn" title="ticket aperti">${n}</b>` : ""}</button></div>`;
    if (!open) return `<li>${row}</li>`;
    const rank = x => C[x].kind !== "structural" ? 2 : isDir(C[x]) ? 0 : 1;  // folders, files, then the concepts
    const kids = c.children.slice().sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return `<li>${row}<ul>${kids.map(k => nodeHTML(k, id)).join("")}</ul></li>`;
  }
  function drawFiles() {
    const x = files.scrollTop;
    files.innerHTML = `<ul>${tops().map(id => nodeHTML(id, null)).join("")}</ul>
      <p class="tkey"><span class="ico dir"></span>cartella <span class="ico doc"></span>file <span class="ico cpt"></span>concetto <span>↗ scorciatoia</span></p>`;
    files.scrollTop = x; rendered();
  }
  const openPaths = () => [...tree.querySelectorAll(".box.open")].map(b => b.dataset.path).sort((a, b) => a.split("/").length - b.split("/").length);
  const kept = {};  // the boxes left open inside each contract read
  function drawBox(again) {  // the picked contract; on a narrow screen only while reading, as a diagram drawn unseen has no size
    const was = tree.firstElementChild ? tree.firstElementChild.dataset.id : "";
    if (was) kept[was] = openPaths();
    if (again) kept[sel] = again;
    const open = kept[sel] || [sel];
    tree.innerHTML = "";
    if (!sel || $("#browse").hidden || (narrow.matches && !reading)) return;  // a diagram drawn unseen has no size
    tree.innerHTML = `<button class="btn" id="tback">‹ albero</button>` + boxHTML(sel, sel, null);
    const box = tree.querySelector(":scope > .box");
    toggle(box, !(was === sel && !open.includes(sel)));
    open.forEach(p => { const b = tree.querySelector(`.box[data-path="${CSS.escape(p)}"]`); if (b) toggle(b, true); });
  }
  const mainBox = () => tree.querySelector(":scope > .box");
  const state = () => ({ ...history.state, cf: { sel, reading, y: scrollY } });
  const toY = y => scrollTo({ top: y, behavior: "instant" });
  function select(id, read = true) {  // each contract read is a step the browser's (or the phone's) back undoes
    if (id === sel && reading === read && mainBox()) return mainBox();
    history.replaceState(state(), "");
    if (kept[sel] === undefined && mainBox()) kept[sel] = openPaths();
    sel = id; reading = read;
    homePath(id).slice(0, -1).forEach(p => { unfolded.add(p); folded.delete(p); });
    document.body.classList.toggle("reading", reading);
    history.pushState({ cf: { sel, reading, y: 0 } }, "");
    drawFiles(); drawBox();
    const top = $("#browse").offsetTop - $("#head").offsetHeight;
    if (narrow.matches) toY(0); else if (scrollY > top) toY(Math.max(0, top));
    const row = files.querySelector(".tr.on"); if (row) row.scrollIntoView({ block: "nearest" });
    return mainBox();
  }
  addEventListener("popstate", e => {
    const s = e.state && e.state.cf; if (!s || !C[s.sel]) return;
    sel = s.sel; reading = s.reading; document.body.classList.toggle("reading", reading);
    drawFiles(); drawBox(); toY(s.y || 0);
  });
  files.addEventListener("click", e => {
    const fold = e.target.closest("[data-fold]");
    if (fold) { const id = fold.dataset.fold, open = !isUnfolded(id); unfolded[open ? "add" : "delete"](id); folded[open ? "delete" : "add"](id); return drawFiles(); }
    const pick = e.target.closest("[data-sel]"); if (pick) select(pick.dataset.sel);
  });
  tree.addEventListener("click", e => {
    if (!e.target.closest("#tback")) return;
    if (history.state && history.state.cf && history.length > 1) return history.back();
    reading = false; document.body.classList.remove("reading"); drawFiles();
  });
  narrow.addEventListener("change", () => drawBox(openPaths()));
  new ResizeObserver(() => document.documentElement.style.setProperty("--headh", $("#head").offsetHeight + "px")).observe($("#head"));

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
  function flash(el) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); el.scrollIntoView({ behavior: "smooth", block: el.classList.contains("box") ? "start" : "center" }); }
  function go(target, fromEl) {
    const [cid, clause] = target.split("#");
    if (!C[cid]) return;
    let box = null;
    // 1. an enclosing box already shows it (going up), 2. it is below the box we clicked in, 3. it is picked in the tree
    for (let b = fromEl && fromEl.closest(".box"); b; b = b.parentElement.closest(".box")) if (b.dataset.id === cid) { box = b; break; }
    if (!box && fromEl) {
      for (let b = fromEl.closest(".box"); b && !box; b = b.parentElement.closest(".box")) {
        const ch = pathDown(b.dataset.id, cid); if (ch) box = openChain(b, ch);
      }
    }
    if (!box) box = select(cid);
    if (!box) return;
    toggle(box, true);
    const row = clause && box.querySelector(`:scope > .bb .cl[data-k="${CSS.escape(target)}"]`);
    flash(row || box);
  }

  // a link in the text: a web address opens in a new tab; "#clauses" and "#notes" lead inside the contract (to the clause
  // or the term the link names); "other.md" to that contract; a path to another file opens in the preview
  const LINKS = ".md a, .purpose a", WEB = /^(https?:\/\/|mailto:)/i;
  const label = el => el.textContent.replace(/[`*]/g, "").trim();
  function follow(e, a) {
    const href = a.getAttribute("href") || "";
    if (WEB.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; return; }  // the browser opens it
    e.preventDefault();
    const body = a.closest("[data-body]"), here = body && body.dataset.body, reader = a.closest("#gpanel");
    const base = here && C[here] ? C[here].path : "";
    if (href === "#notes") {
      const notes = body && body.querySelector(":scope > .md.notes"); if (!notes) return;
      const term = label(a).toLowerCase(), row = [...notes.querySelectorAll("tr")].find(r => r.cells[0] && label(r.cells[0]).toLowerCase() === term);
      return flash(row || notes);
    }
    const cid = href.startsWith("#") ? here : contractOf(href, base);
    if (!cid || !C[cid]) {  // another file of the project: the preview (live page only)
      if (href && !href.startsWith("#") && !/^[a-z][a-z0-9+.-]*:/i.test(href) && window.__live) window.__live.preview(resolvePath(base, href));
      return;
    }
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
  $("#collapse").onclick = () => {  // the tree back to its top level, the boxes inside the one read closed
    unfolded.clear(); folded.clear(); drawFiles();
    tree.querySelectorAll(".box .box.open").forEach(b => toggle(b, false));
  };

  // ------------------------------------------------------------------ views: boxes and graph
  let mode = "boxes", seen = false;
  function show(m, target) {
    mode = m;
    document.body.dataset.mode = m;
    $("#browse").hidden = $("#stats").hidden = m !== "boxes"; $("#gwrap").hidden = m !== "graph";
    document.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    if (m === "graph") {
      if (!seen) tree.innerHTML = "";  // the page opens on the graph: the box is drawn when it is first looked at
      window.__graph.show(); if (target) window.__graph.focus(target);
    } else { seen = true; if (!mainBox()) drawBox(); if (target) go(target); }
  }
  const jump = target => mode === "graph" ? window.__graph.focus(target) : go(target);
  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => show(b.dataset.mode));
  $("#gfit").onclick = () => window.__graph.fit();
  $("#gall").onchange = e => window.__graph.all(e.target.checked);

  // ------------------------------------------------------------------ draw (again after live data, keeping open boxes and scroll)
  function drawTree() {
    const open = openPaths(), y = window.scrollY, shown = mainBox() && mainBox().dataset.id === sel;
    findHomes();
    if (!C[sel]) { sel = tops()[0] || ""; reading = false; document.body.classList.remove("reading"); }
    drawFiles(); drawBox(shown ? open : undefined);
    window.scrollTo(0, y);
    const nO = D.tickets.filter(isOpen).length, nL = D.contracts.reduce((n, c) => n + c.clauses.reduce((m, k) => m + k.covered_by.length, 0), 0);
    const stat = (v, l, w) => `<div class="stat${w ? " warn" : ""}"><b>${v}</b><span>${l}</span></div>`;
    $("#stats").innerHTML = stat(D.contracts.length, "contratti") + stat(Object.keys(K).length, "clausole") + stat(D.contracts.filter(c => c.kind === "structural").length + " / " + D.contracts.filter(c => c.kind !== "structural").length, "strutturali / concettuali") + stat(nL, "legami covered-by")
      + stat(nO, "ticket aperti", nO) + stat(D.lint_problems, "problemi di lint", D.lint_problems) + stat(D.generated.replace("T", " "), "generato");
    $("#title").textContent = D.project;
    document.title = D.project + " · contratti";
    rendered();
  }
  // ------------------------------------------------------------------ off contract: the register, listed like the stages
  // one row per entry (name, state, kind, date, the first line of what it says); a click opens the entry's file in the preview, as any file
  const offBtn = $("#offbtn");
  // the file of an entry: its `path` from the export, or (an export of an older tool) beside the contracts: <workspace>/off_contract/O-<name>.md
  const offPath = e => {
    if (e.path) return e.path;
    const c = Object.values(C).find(x => x.path && /\/[^/]+\.md$/.test(x.path));
    return c ? c.path.replace(/\/[^/]+\/[^/]+$/, "") + "/off_contract/O-" + e.name + ".md" : "";
  };
  function offRow(e) {
    const path = offPath(e);
    const b = document.createElement("button"); b.className = "stg"; b.dataset.file = path; b.title = path || e.name;
    const name = Object.assign(document.createElement("span"), { className: "sn", textContent: e.name });
    const st = Object.assign(document.createElement("span"), { className: "pill " + e.status, textContent: e.status });
    b.append(name, st);
    b.append(Object.assign(document.createElement("small"), { textContent: [e.type, (e.created || "").replace("T", " "), e.resolution ? e.resolution.replace("_", " ") : ""].filter(Boolean).join(" · ") }));
    if (e.description) b.append(Object.assign(document.createElement("span"), { className: "sg", textContent: e.description.split("\n")[0] }));
    return b;
  }
  // ------------------------------------------------------------------ tickets: the ones still open, listed like the stages and the register
  function tktRow(t) {
    const b = document.createElement("button"); b.className = "stg"; b.dataset.file = t.path || ""; b.title = t.path || t.id;
    b.append(Object.assign(document.createElement("span"), { className: "sn", textContent: t.title && t.title !== t.id ? `${t.id} · ${t.title}` : t.id }),
             Object.assign(document.createElement("span"), { className: "pill " + t.status, textContent: t.status }));
    const first = t.log && t.log[0] ? String(t.log[0].time || "").replace("T", " ") : "";
    b.append(Object.assign(document.createElement("small"), { textContent: [t.direction, t.contract ? t.contract + (t.clause ? "#" + t.clause : "") : "", first].filter(Boolean).join(" · ") }));
    if (t.problem) b.append(Object.assign(document.createElement("span"), { className: "sg", textContent: t.problem.split("\n")[0] }));
    return b;
  }
  function drawTickets() {
    const open = (D.tickets || []).filter(t => t.status === "open" || t.status === "rerouted");
    $("#tktn").textContent = open.length;
    const out = [], label = { open: "aperti", rerouted: "rimandati" };
    ["open", "rerouted"].forEach(st => {
      const mine = open.filter(t => t.status === st);
      if (mine.length) out.push(Object.assign(document.createElement("h4"), { textContent: `${label[st]} · ${mine.length}` }), ...mine.slice().sort((a, b) => ((b.log[0] || {}).time || "").localeCompare((a.log[0] || {}).time || "")).map(tktRow));
    });
    if (!out.length) out.push(Object.assign(document.createElement("p"), { className: "empty", textContent: "Nessun ticket aperto: i contratti e il progetto coincidono." }));
    $("#tktlist").replaceChildren(...out);
  }
  function drawOff() {
    const all = D.off_contract;
    offBtn.hidden = !all;
    if (!all) return;
    $("#offn").textContent = all.filter(e => e.status === "open").length;
    const label = { open: "aperte", draft: "bozze", closed: "storico" }, out = [];
    ["open", "draft", "closed"].forEach(st => {
      const mine = all.filter(e => e.status === st).sort((a, b) => b.created.localeCompare(a.created));
      if (mine.length) out.push(Object.assign(document.createElement("h4"), { textContent: `${label[st]} · ${mine.length}` }), ...mine.map(offRow));
    });
    if (!out.length) out.push(Object.assign(document.createElement("p"), { className: "empty", textContent: "Nessuna voce: tutto ciò che è stato discusso è nei contratti." }));
    $("#offlist").replaceChildren(...out);
  }

  // ------------------------------------------------------------------ the panels on the right: Stage, Off contract, Tickets; one open at a time, over the page
  const PANELS = { filesbtn: "filespanel", offbtn: "offpanel", tktbtn: "tktpanel", stagesbtn: "stagepanel" };
  function openPanel(id, keepOpen) {
    Object.entries(PANELS).forEach(([b, p]) => {
      const el = $("#" + p), on = p === id && (keepOpen || !el.classList.contains("open"));
      el.classList.toggle("open", on);
      const btn = $("#" + b); if (btn) btn.setAttribute("aria-expanded", String(on));
    });
    window.dispatchEvent(new Event("cf-panel"));
  }
  document.addEventListener("click", e => { const b = e.target.closest("#filesbtn, #offbtn, #tktbtn, #stagesbtn"); if (b) openPanel(PANELS[b.id]); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !e.defaultPrevented) openPanel(""); });

  load(window.CONTRACT_DATA); drawTree(); drawOff(); drawTickets();
  window.__cf = { openPanel, resolvePath, go, toggle, show, body: id => bodyHTML(id, id), diagrams, reload(data) { load(data); drawTree(); drawOff(); drawTickets(); } };
})();
