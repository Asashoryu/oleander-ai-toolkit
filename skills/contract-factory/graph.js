// contract-factory graph view: contracts as a tree (each under its main parent), clause rows, covered-by edges from clause to clause.
// Small cards by default; a click opens a card and the cards bound to it (clause rows), a click on a clause opens its text; broken chains,
// flowing edges on the focused and the agent's chain, agent pulses, a reader with the whole contract,
// and smooth moves when live data changes.
// Sections: index, layout, cards, edges, broken chains, focus, reader, pulses, pan/zoom, api.
(function () {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // GAP_X between subtrees, GAP_Y between a level and the next; leaf children from STACK_FROM up are stacked in
  // columns of about STACK_ROWS, each with a trunk TRUNK px to the left of its cards; BUS: height of the elbow above the children
  const W = 280, GAP_X = 70, GAP_Y = 120, GAP_STACK_X = 60, GAP_STACK_Y = 26, PAD = 80, LABEL = 130, MOVE = 420;
  const STACK_FROM = 4, STACK_ROWS = 5, TRUNK = GAP_STACK_X / 2, GUTTER = 14, BUS = 44;
  const isOpen = t => t.status === "open" || t.status === "rerouted";
  // ------------------------------------------------------------------ index
  let D, C, K, down, up, tByKey, kids, levels, lv, pos, broken, main, tree;
  const linked = key => down[key].length || (up[key] || []).length || tByKey[key] || broken[key];
  function load(data) {
    D = data; C = {}; K = {}; down = {}; up = {}; tByKey = {}; kids = {}; levels = {}; pos = {}; broken = {};
    D.contracts.forEach(c => { C[c.id] = c; kids[c.id] = []; });
    D.contracts.forEach(c => c.implements.forEach(p => kids[p] && kids[p].push(c.id)));
    D.contracts.forEach(c => c.clauses.forEach(k => { const key = c.id + "#" + k.name; K[key] = Object.assign({}, k, { key, contract: c.id }); down[key] = []; up[key] = up[key] || []; }));
    Object.values(K).forEach(k => k.covered_by.forEach(r => { if (!K[r]) return; down[k.key].push(r); (up[r] = up[r] || []).push(k.key); }));
    D.tickets.filter(isOpen).forEach(t => { const key = t.contract + "#" + t.clause; (tByKey[key] = tByKey[key] || []).push(t); });
    // broken chain: a clause with an open ticket breaks every clause above it; `code` wins over `contract`/`escalate`
    Object.entries(tByKey).forEach(([key, ts]) => {
      const kind = ts.some(t => t.direction === "code") ? "code" : "contract", q = [key];
      while (q.length) { const x = q.pop(); if (!K[x] || broken[x] === "code" || broken[x] === kind) continue; broken[x] = kind; q.push(...(up[x] || [])); }
    });
    D.contracts.forEach(c => (levels[c.level] = levels[c.level] || []).push(c.id));
    lv = Object.keys(levels).map(Number).sort((a, b) => a - b);
    if (!lv.length) return;
    const setPos = l => levels[l].forEach((id, i) => pos[id] = (i + .5) / levels[l].length);
    const own = id => kids[id].filter(x => C[x].implements.length === 1).length;
    levels[lv[0]].sort((a, b) => own(b) - own(a) || a.localeCompare(b)); setPos(lv[0]);
    const bary = (id, nb) => { const ps = nb(id).filter(x => pos[x] !== undefined); return ps.length ? ps.reduce((s, x) => s + pos[x], 0) / ps.length : pos[id] ?? .5; };
    for (let it = 0; it < 6; it++) {
      lv.slice(1).forEach(l => { levels[l].sort((a, b) => bary(a, x => C[x].implements) - bary(b, x => C[x].implements)); setPos(l); });
      lv.slice(0, -1).reverse().forEach(l => { levels[l].sort((a, b) => bary(a, x => kids[x]) - bary(b, x => kids[x])); setPos(l); });
    }
    plant();
  }

  // Most contracts have one parent, so the graph is drawn as a tree: each contract hangs under its main parent,
  // the one it shares most clause links with (then the closest level, then the name). Other parents stay as faint arcs.
  function plant() {
    main = {}; tree = {};
    D.contracts.forEach(c => tree[c.id] = []);
    const links = (p, c) => C[p].clauses.reduce((n, k) => n + down[p + "#" + k.name].filter(r => K[r].contract === c).length, 0);
    D.contracts.forEach(c => {
      const ps = c.implements.filter(p => C[p] && C[p].level < c.level)
        .sort((a, b) => links(b, c.id) - links(a, c.id) || C[b].level - C[a].level || a.localeCompare(b));
      if (ps.length) { main[c.id] = ps[0]; tree[ps[0]].push(c.id); }
    });
    Object.values(tree).forEach(ch => ch.sort((a, b) => (pos[a] ?? .5) - (pos[b] ?? .5) || a.localeCompare(b)));
  }

  // ------------------------------------------------------------------ layout: a tidy tree, every subtree in its own column of space
  // a block is what sits side by side under a parent: one subtree, or the stack of its leaf children
  function blocksOf(ids) {
    const leaves = ids.filter(id => !tree[id].length);
    if (leaves.length < STACK_FROM) return ids.map(id => measure(id));
    const cols = Math.max(2, Math.ceil(leaves.length / STACK_ROWS)), rows = Math.ceil(leaves.length / cols);
    const names = [...leaves].sort((a, b) => C[a].name.localeCompare(C[b].name));
    const stack = { cols: Array.from({ length: cols }, (_, i) => names.slice(i * rows, (i + 1) * rows)).filter(c => c.length) };
    stack.w = stack.cols.length * W + (stack.cols.length - 1) * GAP_STACK_X;
    const inner = ids.filter(id => tree[id].length).map(id => measure(id));
    inner.splice(Math.floor(inner.length / 2), 0, stack);
    return inner;
  }
  const across = blocks => blocks.reduce((s, b) => s + b.w, 0) + GAP_X * Math.max(0, blocks.length - 1);
  function measure(id) {
    const below = tree[id].length ? blocksOf(tree[id]) : [];
    return { id, below, w: Math.max(W, across(below)) };
  }
  function layout() {
    // roots with children first, lone contracts after them
    const roots = D.contracts.filter(c => !main[c.id]).map(c => c.id).sort((a, b) => !!tree[b].length - !!tree[a].length || a.localeCompare(b));
    const forest = roots.map(measure), totalW = Math.max(W, across(forest));
    // the top of each level: below the tallest card of the level above (the first one of a stack: a stack grows downwards in its own space)
    const tall = {}, note = id => tall[C[id].level] = Math.max(tall[C[id].level] || 0, cards.get(id).offsetHeight);
    const scan = bs => bs.forEach(b => { if (b.cols) b.cols.forEach(col => note(col[0])); else { note(b.id); scan(b.below); } });
    scan(forest);
    const top = {}; let y = PAD;
    lv.forEach(l => { top[l] = y; y += (tall[l] || 0) + GAP_Y; });
    let bottom = 0;
    const put = (id, x, yy, stacked) => {
      const el = cards.get(id);
      el.style.left = x + "px"; el.style.top = yy + "px"; el._x = x; el._y = yy; el._stack = stacked;
      el._bus = top[C[id].level] - BUS;  // where the elbow from the main parent turns
      bottom = Math.max(bottom, yy + el.offsetHeight);
    };
    const place = (b, x) => {
      if (b.cols) return b.cols.forEach((col, i) => {
        let yy = top[C[col[0]].level];
        col.forEach(id => { put(id, x + i * (W + GAP_STACK_X), yy, true); yy += cards.get(id).offsetHeight + GAP_STACK_Y; });
      });
      put(b.id, x + (b.w - W) / 2, top[C[b.id].level], false);
      let cx = x + (b.w - across(b.below)) / 2;
      b.below.forEach(s => { place(s, cx); cx += s.w + GAP_X; });
    };
    let x = PAD + LABEL;
    forest.forEach(b => { place(b, x); x += b.w + GAP_X; });
    // the level marks are kept, not redrawn, so they glide with the cards (same transition as the cards) instead of jumping
    [...labels.children].forEach(e => { if (!lv.includes(+e.dataset.l)) e.remove(); });
    lv.forEach(l => {
      let e = labels.querySelector(`.glvl[data-l="${l}"]`);
      if (!e) { e = document.createElement("div"); e.className = "glvl"; e.dataset.l = l; e.textContent = "L" + l; e.style.left = PAD + "px"; e.style.top = top[l] + "px"; labels.appendChild(e); }
      else e.style.top = top[l] + "px";
    });
    bounds = { w: totalW + LABEL + PAD * 2, h: bottom + PAD };
    world.style.width = bounds.w + "px"; world.style.height = bounds.h + "px";
    svg.setAttribute("width", bounds.w); svg.setAttribute("height", bounds.h);
  }

  // ------------------------------------------------------------------ cards (kept between renders, so they can move)
  const view = document.getElementById("gview"), world = document.getElementById("gworld"), svg = document.getElementById("gedges");
  const labels = document.createElement("div"); world.prepend(labels);
  const cards = new Map(), paths = new Map();
  let showAll = false, focus = null, bounds = { w: 0, h: 0 }, built = false;
  // expansion: a card opens to show its clauses (level 2), a clause opens to show its text (level 3).
  // openBy[id] = the cards whose click opened `id`; a card closes when nothing keeps it open.
  const openBy = new Map();
  const isOpenCard = id => openBy.has(id) && openBy.get(id).size > 0;
  function cardHTML(c) {
    const vis = c.clauses.filter(k => showAll || linked(c.id + "#" + k.name)), hidden = c.clauses.length - vis.length;
    const kc = c.root ? "root" : c.leaf ? "leaf" : "mid", kl = c.root ? "radice" : c.leaf ? "foglia" : "intermedio";
    const keys = c.clauses.map(k => c.id + "#" + k.name), nOpen = keys.filter(k => tByKey[k]).length, nBrk = keys.filter(k => broken[k] && !tByKey[k]).length;
    const dots = keys.map(k => `<i class="${tByKey[k] ? "t" : broken[k] ? "b" : ""}"></i>`).join("");
    const rows = vis.map(k => {
      const key = c.id + "#" + k.name, out = down[key].length, inn = (up[key] || []).length;
      const brk = broken[key] && !tByKey[key] ? ` gbrk ${broken[key]}` : "";
      return `<div class="gcl${brk}" data-k="${esc(key)}" title="${esc(k.text)}"><i class="${out ? "out" : ""} ${inn ? "in" : ""}"></i><span class="gn">${esc(k.name)}</span>${tByKey[key] ? `<em>●</em>` : brk ? `<em class="w" title="dipende da un ticket aperto">⚠</em>` : ""}</div>`;
    }).join("");
    const more = c.implements.filter(p => C[p] && p !== main[c.id]);
    const extra = more.length ? `<span class="gmulti" title="implementa anche: ${esc(more.map(p => C[p].name).join(", "))}">+${more.length} padr${more.length === 1 ? "e" : "i"}</span>` : "";
    // the head is the same closed and open (so the title never changes size: the card only grows); below it, the dots or the rows
    return `<button class="gread" data-read="${esc(c.id)}" title="leggi il contratto">leggi →</button>
      <div class="gch" data-c="${esc(c.id)}">${window.__icon(c)}${nOpen ? `<span class="gt">${nOpen} ticket</span>` : nBrk ? `<span class="gt w">⚠ dipende</span>` : ""}<b>${esc(c.name)}</b>
        <span class="gid">${esc(c.id)}</span></div>
      <div class="gfar" data-c="${esc(c.id)}"><span class="dots">${dots}</span>${extra}</div>
      <div class="grows">${rows}${hidden ? `<div class="gmore">+ ${hidden} clausol${hidden === 1 ? "a" : "e"} senza legami</div>` : ""}</div>`;
  }
  function snapshot() {
    const out = new Map();
    paths.forEach((p, key) => {
      if (key[0] !== "k" || p.classList.contains("off")) return;
      const [a, b] = key.slice(2).split(">"), ra = rowEl(a), rb = rowEl(b); if (!ra || !rb) return;
      const rel = el => { const c = el.closest(".gcard"), r = at(el, c); return { id: c.dataset.id, x: r.x - c.offsetLeft, y: r.y - c.offsetTop, w: r.w, h: r.h }; };
      out.set(key, { cls: p.getAttribute("class"), a: rel(ra), b: rel(rb) });
    });
    return out;
  }
  function render(animate) {
    const was = lead ? snapshot() : null;  // the clause arcs before the change, with where each end sat in its card
    const seen = new Set(), toggled = new Map();  // the cards that open or close: id -> the height they had
    D.contracts.forEach(c => {
      let el = cards.get(c.id);
      if (!el) { el = document.createElement("div"); el.className = "gcard" + (built ? " enter" : ""); el.dataset.id = c.id; world.appendChild(el); cards.set(c.id, el); }
      const was = el.classList.contains("x"), now = isOpenCard(c.id), before = el.offsetHeight;
      if (built && was !== now) { el.classList.remove("growing"); el.style.height = ""; }
      const old = built && was && !now && !still() ? el.innerHTML : null;  // closing: the open content is not cut at once, it fades while the box shrinks
      el.innerHTML = cardHTML(c); el.classList.toggle("x", now); seen.add(c.id);
      if (old) {
        const gone = document.createElement("div"); gone.className = "gold"; gone.innerHTML = old; el.appendChild(gone);
        void gone.offsetHeight; gone.style.opacity = "0"; setTimeout(() => gone.remove(), GROW + 40);
      }
      if (built && was !== now) { toggled.set(c.id, before); el.classList.add("opening"); setTimeout(() => el.classList.remove("opening"), 520); }
    });
    cards.forEach((el, id) => { if (!seen.has(id)) { cards.delete(id); el.classList.add("leave"); setTimeout(() => el.remove(), 400); } });
    world.classList.toggle("moving", !!animate);
    layout();
    syncEdges(animate);
    if (toggled.size) expand(toggled, was);
    applyFocus();
    if (animate) { trackEdges(MOVE + 60); setTimeout(() => world.classList.remove("moving"), MOVE + 60); }
    document.dispatchEvent(new CustomEvent("cf:rendered"));
  }

  // a card that opens or closes grows (or shrinks) to its new height; the arcs of the card that was clicked appear (or go) with it:
  // the clause arcs are drawn from where each starts to where it ends (or pulled back), and over the tree line, which is never
  // hidden, a dark stroke runs the same way. All at once, in the time the card takes.
  const GROW = 420, NS = "http://www.w3.org/2000/svg";
  let maskN = 0, lead = null; const ghosts = new Set();  // lead: the card the reader clicked, set by whoever opens or closes cards
  const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  // show (or hide) an arc along its length through a mask, whatever its own style (solid, dashed, flowing)
  function wipe(p, back) {
    const old = p._reveal; if (old) { p.removeAttribute("mask"); old.remove(); }
    const id = "gm" + ++maskN, mask = mk("mask", { id, maskUnits: "userSpaceOnUse", x: -60, y: -60, width: bounds.w + 120, height: bounds.h + 120 });
    const line = mk("path", { class: "gm" + (back ? " back" : ""), pathLength: 1, d: p.getAttribute("d") || "" });
    mask.appendChild(line); svg.querySelector("defs").appendChild(mask);
    p.setAttribute("mask", `url(#${id})`); p._mask = line; p._reveal = mask;
    const head = p.getAttribute("marker-end"); p.removeAttribute("marker-end");  // the arrowhead is at the end: it comes last, and goes first
    return () => { if (p._reveal === mask) { p.removeAttribute("mask"); p._mask = p._reveal = null; } if (head && !back) p.setAttribute("marker-end", head); mask.remove(); };
  }
  function sweep(p, back) {  // a dark stroke over the tree line
    const s = mk("path", { class: "gsw" + (back ? " back" : ""), pathLength: 1, d: p.getAttribute("d") || "" });
    svg.querySelector("#gpulses").appendChild(s); p._sweep = s;
    setTimeout(() => { s.remove(); if (p._sweep === s) p._sweep = null; }, GROW + 300);
  }
  const still = () => document.documentElement.classList.contains("still");  // no animations: everything changes at once
  function expand(toggled, was) {
    if (still()) return;
    toggled.forEach((before, id) => {
      const el = cards.get(id), now = el.offsetHeight;
      if (!before || before === now) return;
      el.classList.add("growing"); el.style.height = before + "px"; void el.offsetHeight; el.style.height = now + "px";
      setTimeout(() => { el.classList.remove("growing"); el.style.height = ""; }, GROW + 40);
    });
    const touches = key => { const [a, b] = key.slice(2).split(">"), card = x => key[0] === "c" ? x : (K[x] || {}).contract; return lead && (card(a) === lead || card(b) === lead); };
    const closing = lead && !isOpenCard(lead);
    paths.forEach((p, key) => {
      if (p.classList.contains("off") || p.classList.contains("enter") || !touches(key)) return;
      if (key[0] === "c") sweep(p, closing);
      else if (!closing) { const done = wipe(p, false); setTimeout(done, GROW + 20); }
    });
    if (closing && was) was.forEach((s, key) => {  // the clause arcs that go: they keep their colour, stay hooked to where their clauses were
      const p = paths.get(key);
      if (!p || !p.classList.contains("off") || !touches(key)) return;
      const ghost = p.cloneNode(false); // the colour it had while the card was in focus (the focus is already gone): yellow going down from the card, violet coming up to it
      ghost.setAttribute("class", s.cls.replace(/\b(off|leave|enter|dn|upc|on)\b/g, "").trim() + (s.a.id === lead ? " ghd" : " ghu") + " flow");  // own classes: applyFocus clears dn and upc from everything
      p.parentNode.appendChild(ghost);
      const f = () => {  // each end follows its card, held inside it while the card shrinks
        const end = r => { const c = cards.get(r.id); return c ? { x: c.offsetLeft + r.x, y: c.offsetTop + Math.min(r.y, Math.max(0, c.offsetHeight - 24)), w: r.w, h: r.h, c } : null; };
        const A = end(s.a), B = end(s.b); return A && B ? clauseArc(A, B, A.c, B.c) : null;
      };
      ghost.setAttribute("d", f() || ""); ghost._geo = f;
      const done = wipe(ghost, true); ghosts.add(ghost);
      setTimeout(() => { done(); ghosts.delete(ghost); ghost.remove(); }, GROW + 20);
    });
    trackEdges(GROW + 120);
  }

  // ------------------------------------------------------------------ edges: kept by key, so new ones draw in and old ones fade out
  const rowEl = key => world.querySelector(`.gcl[data-k="${CSS.escape(key)}"]`);
  const at = (el, card) => ({ x: card.offsetLeft + el.offsetLeft, y: card.offsetTop + el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  function elbow(pts, r = 14) {  // straight segments with rounded corners
    pts = pts.filter((p, i) => !i || Math.abs(p[0] - pts[i - 1][0]) > .5 || Math.abs(p[1] - pts[i - 1][1]) > .5);
    let d = `M${pts[0]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [p, q, n] = [pts[i - 1], pts[i], pts[i + 1]];
      const toward = o => { const len = Math.hypot(o[0] - q[0], o[1] - q[1]) || 1, k = Math.min(r, len / 2) / len; return [q[0] + (o[0] - q[0]) * k, q[1] + (o[1] - q[1]) * k]; };
      d += ` L${toward(p)} Q${q} ${toward(n)}`;
    }
    return d + ` L${pts[pts.length - 1]}`;
  }
  function geometry(key) {
    const [t, rest] = [key[0], key.slice(2)], [a, b] = rest.split(">");
    if (t === "c") {
      const A = cards.get(a), B = cards.get(b); if (!A || !B) return null;
      const x1 = A.offsetLeft + W / 2, y1 = A.offsetTop + A.offsetHeight, x2 = B.offsetLeft + W / 2, y2 = B.offsetTop, m = Math.max(40, (y2 - y1) / 2);
      if (main[b] !== a) return `M${x1},${y1} C${x1},${y1 + m} ${x2},${y2 - m} ${x2},${y2}`;
      const busY = B.offsetTop - (B._y - B._bus);  // follows the card while it moves
      if (!B._stack) return elbow([[x1, y1], [x1, busY], [x2, busY], [x2, y2]]);
      const tx = B.offsetLeft - TRUNK, mid = B.offsetTop + 30;
      return elbow([[x1, y1], [x1, busY], [tx, busY], [tx, mid], [B.offsetLeft, mid]]);
    }
    const ra = rowEl(a), rb = rowEl(b); if (!ra || !rb || !ra.closest(".gcard.x") || !rb.closest(".gcard.x")) return null;
    return clauseArc(at(ra, ra.closest(".gcard")), at(rb, rb.closest(".gcard")), ra.closest(".gcard"), rb.closest(".gcard"));
  }
  function clauseArc(A, B, cardA, card) {
    if (card._stack && card !== cardA) {
      // into a stacked card: down the gutter left of its column, then in from the side, never behind the cards above
      const gx = card.offsetLeft - GUTTER, fromX = gx < A.x + A.w / 2 ? A.x : A.x + A.w, s = fromX === A.x ? -1 : 1;
      const y1 = A.y + 11, y2 = B.y + 11, turn = Math.max(y1, Math.min(y2, card.offsetTop - (card._y - card._bus))), m = Math.max(50, Math.abs(gx - fromX) / 2);
      const r = Math.min(10, Math.max(0, y2 - turn));
      return `M${fromX},${y1} C${fromX + s * m},${y1} ${gx},${turn - 60} ${gx},${turn} L${gx},${y2 - r} Q${gx},${y2} ${gx + r},${y2} L${B.x},${y2}`;
    }
    const right = B.x + B.w / 2 >= A.x + A.w / 2, s = right ? 1 : -1, sx = right ? A.x + A.w : A.x, sy = A.y + 11, ey = B.y + 11;
    const same = Math.abs(B.x - A.x) < W, ex = same ? sx : (right ? B.x : B.x + B.w), c2 = same ? s : -s, dx = Math.max(60, Math.abs(ex - sx) / 3);
    return `M${sx},${sy} C${sx + s * dx},${sy} ${ex + c2 * dx},${ey} ${ex},${ey}`;
  }
  function edgeKeys() {
    const out = [];
    D.contracts.forEach(c => kids[c.id].forEach(ch => out.push("c:" + c.id + ">" + ch)));
    Object.entries(down).forEach(([a, bs]) => bs.forEach(b => out.push("k:" + a + ">" + b)));
    return out;
  }
  let known = null;
  function syncEdges() {
    if (!svg.querySelector("defs")) svg.innerHTML = `<defs><marker id="gar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker></defs><g id="gpaths"></g><g id="gpulses"></g>`;
    const g = svg.querySelector("#gpaths"), keys = edgeKeys(), now = new Set(keys);
    keys.forEach(key => {
      let p = paths.get(key);
      if (!p) {
        p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        const [a, b] = key.slice(2).split(">");
        p.setAttribute("class", key[0] === "c" ? "gk" : "ge"); p.dataset.a = a; p.dataset.b = b;
        if (key[0] === "k") p.setAttribute("marker-end", "url(#gar)");
        if (known && !known.has(key)) p.classList.add("enter");
        g.appendChild(p); paths.set(key, p);
      }
      if (key[0] === "c") { const [from, to] = key.slice(2).split(">"); p.classList.toggle("extra", main[to] !== from); }
      const d = geometry(key); p.classList.toggle("off", !d); if (d) p.setAttribute("d", d);
      if (p.classList.contains("enter")) { p.setAttribute("pathLength", "1"); setTimeout(() => { p.classList.remove("enter"); p.removeAttribute("pathLength"); }, 1300); }
      const b = key.slice(2).split(">")[1];
      p.classList.toggle("brk", key[0] === "k" && !!broken[b]);
      p.classList.toggle("dash", key[0] === "k" && broken[b] === "contract");
    });
    paths.forEach((p, key) => { if (!now.has(key)) { paths.delete(key); p.classList.add("leave"); setTimeout(() => p.remove(), 500); } });
    known = now;
  }
  function trackEdges(ms) {  // follow the cards while they move
    const end = performance.now() + ms;
    const step = () => { ghosts.forEach(x => { const d = x._geo(); if (d) { x.setAttribute("d", d); if (x._mask) x._mask.setAttribute("d", d); } }); paths.forEach((p, key) => { const d = geometry(key); if (d) { p.setAttribute("d", d); if (p._mask) p._mask.setAttribute("d", d); if (p._sweep) p._sweep.setAttribute("d", d); } }); if (performance.now() < end) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ focus, and the agent's chain flowing
  const closure = (start, nb) => { const s = new Set(), q = [...start]; while (q.length) (nb[q.pop()] || []).forEach(x => { if (!s.has(x)) { s.add(x); q.push(x); } }); return s; };
  const cClosure = (id, f) => { const s = new Set(), q = [id]; while (q.length) f(q.pop()).forEach(x => { if (C[x] && !s.has(x)) { s.add(x); q.push(x); } }); return s; };
  function agentKey() {
    const f = D.flow; if (!f) return "";
    if (f.contract) return f.contract;
    const t = D.tickets.find(x => x.id === f.ticket); return t ? t.contract + "#" + t.clause : "";
  }
  function applyFocus() {
    view.classList.toggle("focus", !!focus);
    world.querySelectorAll(".dim,.dn,.upc,.sel,.on").forEach(n => n.classList.remove("dim", "dn", "upc", "sel", "on"));
    paths.forEach(p => p.classList.remove("dn", "upc", "on", "flow"));
    const ak = agentKey();
    if (ak && K[ak]) { const ch = new Set([ak, ...closure([ak], up)]); paths.forEach(p => { if (p.classList.contains("ge") && ch.has(p.dataset.a) && ch.has(p.dataset.b)) p.classList.add("flow"); }); }
    const info = document.getElementById("ginfo");
    if (!focus) { info.innerHTML = ""; return; }
    let seeds, keep;
    if (focus.k) { seeds = [focus.k]; keep = new Set([K[focus.k].contract, ...K[focus.k].on]); }
    else { seeds = C[focus.c].clauses.map(k => focus.c + "#" + k.name); keep = new Set([focus.c, ...cClosure(focus.c, x => C[x].implements), ...cClosure(focus.c, x => kids[x])]); }
    const dn = closure(seeds, down), upc = closure(seeds, up);
    [...dn, ...upc].forEach(k => keep.add(K[k].contract));
    cards.forEach((el, id) => keep.has(id) ? el.classList.toggle("sel", !focus.k && id === focus.c) : el.classList.add("dim"));
    world.querySelectorAll(".gcl").forEach(el => {
      const k = el.dataset.k;
      if (focus.k && k === focus.k) el.classList.add("sel"); else if (dn.has(k)) el.classList.add("dn"); else if (upc.has(k)) el.classList.add("upc");
      else if (focus.k || !seeds.includes(k)) el.classList.add("dim");
    });
    const inDn = new Set([...seeds, ...dn]), inUp = new Set([...seeds, ...upc]);
    paths.forEach(p => {
      if (p.classList.contains("gk")) { if (keep.has(p.dataset.a) && keep.has(p.dataset.b)) p.classList.add("on"); return; }
      const a = p.dataset.a, b = p.dataset.b;
      if (inDn.has(a) && dn.has(b)) p.classList.add("dn", "flow"); else if (upc.has(a) && inUp.has(b)) p.classList.add("upc", "flow");
    });
    info.innerHTML = focus.k ? `<b>${esc(focus.k)}</b><span>${esc(K[focus.k].text)}</span><small>${dn.size} clausole sotto · ${upc.size} sopra${broken[focus.k] ? " · ⚠ catena con ticket aperto" : ""} · Esc per uscire</small><button class="gread" data-clause="${esc(focus.k)}">leggi nel contratto →</button>`
      : `<b>${esc(C[focus.c].name)}</b><small>${C[focus.c].clauses.length} clausole · Esc per uscire</small>`;
  }
  function frame() {
    const els = [...cards.values()].filter(e => !e.classList.contains("dim")); if (!els.length) return fit();
    const x0 = Math.min(...els.map(e => e._x)), y0 = Math.min(...els.map(e => e._y));
    const x1 = Math.max(...els.map(e => e._x + e.offsetWidth)), y1 = Math.max(...els.map(e => e._y + e.offsetHeight));
    const r = view.getBoundingClientRect(), free = r.width, m = 50;
    sc = Math.min(1.05, (free - 2 * m) / (x1 - x0), (r.height - 2 * m) / (y1 - y0));
    tx = m + (free - 2 * m - (x1 - x0) * sc) / 2 - x0 * sc; ty = m + (r.height - 2 * m - (y1 - y0) * sc) / 2 - y0 * sc; animate();
  }
  function setFocus(f, pan) {
    focus = f; applyFocus();
    if (pan && f) frame();
  }
  // re-render keeping one card where it is on screen, so the view does not jump
  function rerender(anchorId) {
    const a = anchorId && cards.get(anchorId), before = a ? a._y : 0;
    lead = anchorId || null;
    render(true);
    lead = null;
    if (a && cards.get(anchorId)) { ty -= (cards.get(anchorId)._y - before) * sc; apply(); }
  }
  const neighbours = id => {  // the cards bound to this one by clause links, both ways
    const out = new Set();
    C[id].clauses.forEach(k => { const key = id + "#" + k.name; [...down[key], ...(up[key] || [])].forEach(x => out.add(K[x].contract)); });
    out.delete(id); return out;
  };
  function toggleCard(id) {  // one open card at a time: its group replaces the previous one; a second click closes it
    const isSource = openBy.has(id) && openBy.get(id).has(id);
    openBy.clear();
    if (isSource) focus = null;
    else { [id, ...neighbours(id)].forEach(x => openBy.set(x, new Set([id]))); focus = { c: id }; }
    rerender(id);
  }
  function selectClause(key) {  // light the clause's chain and explain it in the box at the top left; nothing moves
    focus = focus && focus.k === key ? { c: K[key].contract } : { k: key };
    applyFocus();
  }
  function collapseAll() { const keep = focus && (focus.k ? K[focus.k].contract : focus.c); openBy.clear(); focus = null; rerender(keep); }

  // ------------------------------------------------------------------ reader: the whole contract on a sheet over the graph,
  // with an index of its sections. Links inside it move the reader only, so closing it leaves the graph as it was.
  const panel = document.getElementById("gpanel"), scrim = document.getElementById("gscrim");
  const trail = [];  // the contracts read before this one, with where each was scrolled
  let panelC = null, sections = [], pinned = null;
  const page = () => panel.querySelector(".gpc");
  const topOf = el => el.getBoundingClientRect().top - page().getBoundingClientRect().top + page().scrollTop;
  function openPanel(id, clause) {
    const same = panelC === id && panel.classList.contains("open"), top = same ? page().scrollTop : 0;
    panelC = id;
    const c = C[id], back = trail[trail.length - 1];
    const ups = c.implements.filter(p => C[p]).map(p => `<button class="gup" data-go="${esc(p)}" title="contratto padre">↑ ${esc(C[p].name)}</button>`).join("");
    panel.innerHTML = `<div class="gph"><div class="gcrumbs">${back && C[back.id] ? `<button class="gup back" data-back title="torna al contratto di prima">← ${esc(C[back.id].name)}</button>` : ""}${ups}</div>
        ${window.__icon(c)}<b>${esc(c.name)}</b><span class="gid">${esc(id)}</span>
        <span class="gact"><button class="gread" data-tograph title="chiudi e inquadra il contratto nel grafo">grafo ◎</button><button class="gread" data-read="${esc(id)}">albero →</button></span>
        <button class="gx" data-close title="chiudi (Esc)" aria-label="chiudi">×</button></div>
      <div class="gpb"><nav class="gtoc" aria-label="sezioni del contratto"></nav><div class="gpc" tabindex="-1">${window.__cf.body(id)}</div></div>`;
    const content = page();
    window.__cf.diagrams(content);
    sections = [["Sintesi", content.querySelector(".purpose")], ...[...content.querySelectorAll(".bb > h3")].map(h => [h.textContent, h])];
    panel.querySelector(".gtoc").innerHTML = sections.map((s, i) => `<button data-toc="${i}">${esc(s[0])}</button>`).join("");
    content.addEventListener("scroll", spy, { passive: true });
    ["wheel", "pointerdown", "keydown"].forEach(t => content.addEventListener(t, () => pinned = null, { passive: true }));
    panel.classList.add("open"); scrim.classList.add("open");
    pinned = null;
    const row = clause && content.querySelector(`.cl[data-k="${CSS.escape(clause)}"]`);
    if (row) { content.scrollTop = topOf(row) - 60; row.classList.add("flash"); }
    else content.scrollTop = top;
    spy();
    if (!same) content.focus({ preventScroll: true });  // arrows and page keys scroll the contract
    document.dispatchEvent(new CustomEvent("cf:rendered"));
  }
  function spy() {  // mark in the index the section being read; a clicked entry stays marked until the user scrolls
    const content = page(); if (!content) return;
    let now = 0;
    sections.forEach((s, i) => { if (topOf(s[1]) <= content.scrollTop + 90) now = i; });
    if (content.scrollTop > 0 && content.scrollTop + content.clientHeight >= content.scrollHeight - 4) now = sections.length - 1;
    if (pinned !== null) now = pinned;
    panel.querySelectorAll("[data-toc]").forEach(b => b.classList.toggle("on", +b.dataset.toc === now));
  }
  function read(target) {  // follow a link to a contract or a clause without leaving the reader
    const [id, clause] = target.split("#"); if (!C[id]) return;
    const open = panel.classList.contains("open");
    if (open && id !== panelC) trail.push({ id: panelC, top: page().scrollTop });
    openPanel(id, clause && K[target] ? target : null);
  }
  function goBack() {
    const was = trail.pop(); if (!was || !C[was.id]) return;
    openPanel(was.id); page().scrollTop = was.top; spy();
  }
  function closePanel() { panelC = null; trail.length = 0; panel.classList.remove("open"); scrim.classList.remove("open"); }
  scrim.addEventListener("click", closePanel);
  panel.addEventListener("click", e => {
    if (e.target.closest("[data-close]")) return closePanel();
    if (e.target.closest("[data-back]")) return goBack();
    if (e.target.closest("[data-tograph]")) return window.__graph.focus(panelC);
    const toc = e.target.closest("[data-toc]");
    if (toc) { const i = +toc.dataset.toc; page().scrollTo({ top: i ? topOf(sections[i][1]) - 14 : 0, behavior: "smooth" }); pinned = i; return spy(); }
    const rd = e.target.closest("[data-read]"); if (rd) { const id = rd.dataset.read; closePanel(); window.__cf.show("boxes", id); }
  });
  document.getElementById("ginfo").addEventListener("click", e => {
    const b = e.target.closest("[data-clause]"); if (b) { trail.length = 0; openPanel(b.dataset.clause.split("#")[0], b.dataset.clause); }
  });

  // ------------------------------------------------------------------ pulses: a dot climbs from a clause to the roots
  const queue = []; let pulsing = false;
  function pulse(key, kind) { queue.push([key, kind]); if (!pulsing) nextPulse(); }
  function climb(key) {  // edges by depth: covered-by upwards, then implements when a clause has no parent clause
    const steps = []; let front = [key], seen = new Set([key]);
    while (front.length) {
      const step = [], next = [];
      front.forEach(x => (up[x] || []).forEach(p => { const e = paths.get("k:" + p + ">" + x); if (e && !e.classList.contains("off")) step.push(e); if (!seen.has(p)) { seen.add(p); next.push(p); } }));
      if (step.length) steps.push(step); front = next;
    }
    if (steps.length) return steps;
    let cs = [key.split("#")[0]]; const cseen = new Set(cs);
    while (cs.length) {
      const step = [], next = [];
      cs.forEach(c => (C[c] ? C[c].implements : []).forEach(p => { const e = paths.get("c:" + p + ">" + c); if (e) step.push(e); if (!cseen.has(p)) { cseen.add(p); next.push(p); } }));
      if (step.length) steps.push(step); cs = next;
    }
    return steps;
  }
  function nextPulse() {
    const item = queue.shift(); if (!item) { pulsing = false; return; }
    pulsing = true;
    const [key, kind] = item, steps = climb(key), layer = svg.querySelector("#gpulses"), DUR = 520;
    const src = rowEl(key) || cards.get(key.split("#")[0]);
    if (src) { src.classList.remove("ping"); void src.offsetWidth; src.classList.add("ping", kind); setTimeout(() => src.classList.remove("ping", kind), 1400); }
    steps.forEach((step, i) => setTimeout(() => step.forEach(p => {
      const len = p.getTotalLength(), dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("r", 8); dot.setAttribute("class", "gpulse " + kind); layer.appendChild(dot);
      p.classList.add("lit", kind);
      const t0 = performance.now();
      const step2 = t => { const k = Math.min(1, (t - t0) / DUR), pt = p.getPointAtLength(len * (1 - k)); dot.setAttribute("cx", pt.x); dot.setAttribute("cy", pt.y);
        if (k < 1) requestAnimationFrame(step2); else { dot.remove(); setTimeout(() => p.classList.remove("lit", kind), 500); } };
      requestAnimationFrame(step2);
    }), 250 + i * DUR));
    setTimeout(nextPulse, 250 + steps.length * DUR + 300);
  }

  // ------------------------------------------------------------------ pan/zoom
  let tx = 0, ty = 0, sc = 1;
  // the view stays on the graph: it cannot be zoomed out beyond the whole graph, and it can be moved only within its edges (MARGIN of empty space at most);
  // a graph smaller than the screen on one axis is not moved on that axis
  const MARGIN = 60, MAXZOOM = 3;
  const minScale = () => { const r = view.getBoundingClientRect(); return bounds.w && r.width ? Math.min(r.width / bounds.w, r.height / bounds.h, 1) : .06; };
  function clamp() {
    if (!bounds.w) return;
    const r = view.getBoundingClientRect(); if (!r.width) return;
    sc = Math.min(MAXZOOM, Math.max(minScale(), sc));
    const w = bounds.w * sc, h = bounds.h * sc;
    tx = w <= r.width ? (r.width - w) / 2 : Math.min(MARGIN, Math.max(r.width - w - MARGIN, tx));
    ty = h <= r.height ? 10 : Math.min(MARGIN, Math.max(r.height - h - MARGIN, ty));
  }
  function apply() { clamp(); world.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`; }
  window.addEventListener("resize", () => { if (built) apply(); });
  const animate = () => { world.style.transition = "transform .35s cubic-bezier(0.22,1,0.36,1)"; apply(); setTimeout(() => world.style.transition = "", 360); };
  { // the legend is in a window, opened from the settings of the hub (or with ? on the graph)
    const lg = document.getElementById("glegend");
    document.getElementById("glx").onclick = () => lg.close();
    lg.addEventListener("click", e => { if (e.target === lg) lg.close(); });
    window.__cf.legend = () => lg.open ? lg.close() : lg.showModal();
  }
  function fit() {  // the whole graph
    const r = view.getBoundingClientRect();
    const place = left => { sc = Math.min((r.width - left) / bounds.w, r.height / bounds.h, 1); tx = left + (r.width - left - bounds.w * sc) / 2; ty = 10; };
    place(0);
    apply();
  }
  // scrolling (two fingers or the wheel) moves the graph; a pinch, or Ctrl/Cmd with the wheel, zooms on the pointer
  view.addEventListener("wheel", e => {
    e.preventDefault(); world.style.transition = ""; stopGlide();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.clientHeight : 1;  // some browsers count lines or pages
    let dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) {  // a pinch arrives as Ctrl + small steps; a wheel notch is large, so it is capped
      const r = view.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const ns = Math.min(MAXZOOM, Math.max(minScale(), sc * Math.exp(-Math.max(-25, Math.min(25, dy)) * .01)));
      tx = mx - (mx - tx) * ns / sc; ty = my - (my - ty) * ns / sc; sc = ns;
    } else {
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }  // Shift + wheel: sideways
      tx -= dx; ty -= dy;
    }
    apply();
  }, { passive: false });
  // one finger or the mouse drags the graph, a tap selects; two fingers pinch (zoom on their middle) and drag together
  let drag = null, pinch = null, glide = 0;
  const fingers = new Map(), trace = [];  // trace: the last positions of a finger, to know how fast it let go
  const stopGlide = () => { cancelAnimationFrame(glide); glide = 0; };
  // a quick flick keeps the graph moving and slows it down (about 0.3 s to lose most of the speed); a graph edge stops it on that axis
  function startGlide(vx, vy) {
    stopGlide(); let last = performance.now();
    const step = now => {
      const dt = Math.min(40, now - last); last = now;
      const k = Math.exp(-dt / 325), nx = tx + vx * dt, ny = ty + vy * dt;
      tx = nx; ty = ny; apply();
      vx = Math.abs(tx - nx) > .5 ? 0 : vx * k; vy = Math.abs(ty - ny) > .5 ? 0 : vy * k;
      glide = Math.hypot(vx, vy) > .03 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }
  const pair = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  view.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    stopGlide(); trace.length = 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      drag = null; const r = view.getBoundingClientRect(), p = pair();
      pinch = { d: p.d, sc, tx, ty, x: p.x - r.left, y: p.y - r.top };
      view.classList.add("drag");
    } else if (fingers.size === 1) drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false };
  });
  window.addEventListener("pointermove", e => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size >= 2) {
      const r = view.getBoundingClientRect(), p = pair(), mx = p.x - r.left, my = p.y - r.top;
      const ns = Math.min(MAXZOOM, Math.max(minScale(), pinch.sc * p.d / pinch.d));
      tx = mx - (pinch.x - pinch.tx) * ns / pinch.sc; ty = my - (pinch.y - pinch.ty) * ns / pinch.sc; sc = ns;
      world.style.transition = ""; apply(); return;
    }
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < (e.pointerType === "mouse" ? 4 : 9)) return;
    drag.moved = true; view.classList.add("drag"); world.style.transition = ""; tx = drag.tx + dx; ty = drag.ty + dy; apply();
    trace.push({ t: e.timeStamp, x: tx, y: ty }); if (trace.length > 6) trace.shift();
  });
  const lift = e => {
    fingers.delete(e.pointerId);
    if (pinch && fingers.size < 2) { pinch = null; view.classList.remove("drag"); drag = null; }
  };
  window.addEventListener("pointercancel", e => { lift(e); if (!fingers.size) { drag = null; view.classList.remove("drag"); } });
  window.addEventListener("pointerup", e => {
    const wasPinch = !!pinch; lift(e);
    const d = wasPinch ? null : drag; drag = null; if (!pinch) view.classList.remove("drag");
    if (d && d.moved && e.pointerType !== "mouse") {  // the speed of the last 100 ms
      const from = trace.find(s => e.timeStamp - s.t <= 100), to = trace[trace.length - 1];
      if (from && to && to.t > from.t && e.timeStamp - to.t < 80) {
        const vx = (to.x - from.x) / (to.t - from.t), vy = (to.y - from.y) / (to.t - from.t);
        if (Math.hypot(vx, vy) > .25) startGlide(vx, vy);
      }
    }
    if (!d || d.moved || !(e.target instanceof Node) || !view.contains(e.target)) return;
    const rd = e.target.closest("[data-read]");
    if (rd) { trail.length = 0; return openPanel(rd.dataset.read); }
    const t = e.target.closest(".gcl,.gch,.gfar"); if (!t) return focus && setFocus(null);
    if (t.dataset.k) selectClause(t.dataset.k); else toggleCard(t.dataset.c);
  });
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape" || document.getElementById("gwrap").hidden) return;
    if (panel.classList.contains("open")) closePanel(); else collapseAll();
  });

  // ------------------------------------------------------------------ api
  load(window.CONTRACT_DATA);
  window.__graph = {
    show() { if (!built) { render(false); built = true; fit(); } },
    focus(target) {  // explicit navigation (search, links, the boxes): open the card and the clause, then frame them
      this.show(); const [c] = target.split("#"); if (!C[c]) return;
      closePanel();
      if (!isOpenCard(c)) [c, ...neighbours(c)].forEach(x => { if (!openBy.has(x)) openBy.set(x, new Set()); openBy.get(x).add(c); });
      lead = c; render(true); lead = null; setFocus(K[target] ? { k: target } : { c }, false); setTimeout(frame, MOVE + 80);
    },
    fit: () => focus ? frame() : fit(),
    collapse: collapseAll,
    read,
    all(on) { showAll = on; if (built) render(true); },
    reload(data) {
      load(data);
      if (focus && !(focus.k ? K[focus.k] : C[focus.c])) focus = null;
      if (!built) return;
      render(true);
      if (panelC) { if (C[panelC]) openPanel(panelC); else closePanel(); }
    },
    pulse(key, kind) { if (built && !document.getElementById("gwrap").hidden && (K[key] || C[key])) pulse(key, kind || "flow"); },
  };
  window.__cf.show("graph");
})();
