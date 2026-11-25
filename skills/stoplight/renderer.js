function render(data, root) {
  const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const svgNS = 'http://www.w3.org/2000/svg';
  const NAME = { F: 'Fatto', I: 'Interpretazione', S: 'Supposizione' };
  const MEAN = { F: 'la fonte lo dice per intero', I: 'in parte dalla fonte', S: 'manca nella fonte' };
  const BY = { ai: 'IA', user: 'utente' };
  const claims = Object.fromEntries(data.claims.map(c => [c.id, c]));
  const rs = Object.fromEntries(data.reasonings.map(r => [r.id, r]));
  const into = id => data.reasonings.filter(r => r.to === id);
  const linked = new Set(data.reasonings.flatMap(r => [r.to, ...r.from]));
  const isolated = data.claims.filter(c => !linked.has(c.id));
  const attempts = Object.fromEntries((data.attempts || []).map(a => [a.claim, a.reason]));
  const tagOf = id => el('span', 't ' + claims[id].type, id);
  const edges = data.reasonings.flatMap(r => r.from.map(f => ({ r: r.id, from: f, to: r.to, t: r.type || 'F' })));
  edges.forEach((e, i) => { e.i = i; });
  const incident = id => edges.filter(e => e.from === id || e.to === id);
  const related = id => {
    const out = new Set([id]);
    const up = x => edges.filter(e => e.to === x).forEach(e => { if (!out.has(e.from)) { out.add(e.from); up(e.from); } });
    const down = x => edges.filter(e => e.from === x).forEach(e => { if (!out.has(e.to)) { out.add(e.to); down(e.to); } });
    up(id); down(id); return out;
  };
  // a selection is a card or an arc. The popup shows the reasonings of a selection: for a card,
  // the ones that lead to it; for an arc, its own reasoning
  // a card's popup shows the reasonings that lead to it; a card with none shows the ones it leads to
  const popupIdsOf = s => (s.type === 'card'
    ? (into(s.id).length ? into(s.id) : data.reasonings.filter(r => r.from.includes(s.id))).map(r => r.id)
    : [s.id]);
  // the cards involved in a selection: a card and its premises, or the two ends of an arc
  const involvedOf = s => {
    const set = new Set();
    if (s.type === 'card') { set.add(s.id); popupIdsOf(s).forEach(id => { const r = rs[id]; set.add(r.to); r.from.forEach(f => set.add(f)); }); }
    else { const r = rs[s.id]; set.add(r.to); r.from.forEach(f => set.add(f)); }
    return set;
  };
  // the pointer, and the card under it
  const anchor = { x: 0, y: 0, card: null };
  // focus: set by a click, leaves on Esc, a click on empty space, or a click on the card it came from
  // hover: set by the mouse outside focus mode
  let focus = null, hover = null, focusMode = false, invShown = '', chosen = null, geo = [];
  const current = () => focus || hover;
  const shownId = ids => (chosen && ids.includes(chosen) ? chosen : ids[0]);

  // heading, with a button that hides the side panel and gives the width to the graph
  const head = el('div', 'sl-head');
  head.append(el('h2', null, 'Mappa dei ragionamenti'));
  // the side panel (compression, what is left out, discards) starts closed; the button opens it
  if (document.querySelector('.layout > aside#scheda')) {
    const layout = document.querySelector('.layout');
    layout.classList.add('side-closed');
    const tg = el('button', 'sl-side-toggle', 'Mostra altro');
    tg.onclick = () => {
      const closed = layout.classList.toggle('side-closed');
      tg.textContent = closed ? 'Mostra altro' : 'Nascondi';
    };
    head.append(tg);
  }
  root.append(head);
  const lg = el('div', 'sl-legend');
  for (const t of ['F', 'I', 'S']) lg.append(el('span', 'chip ' + t, NAME[t] + ' · ' + MEAN[t]));
  root.append(lg);

  // one row per depth: a claim sits below the claims it rests on
  const depth = {}, busy = new Set();
  const dep = id => {
    if (depth[id] !== undefined) return depth[id];
    if (busy.has(id)) return 0;
    busy.add(id);
    const ps = data.reasonings.filter(r => r.to === id).flatMap(r => r.from);
    depth[id] = ps.length ? Math.max(...ps.map(dep)) + 1 : 0;
    busy.delete(id);
    return depth[id];
  };
  // isolated claims are not in the graph: they are listed at the bottom
  const connected = data.claims.filter(c => linked.has(c.id));
  connected.forEach(c => dep(c.id));
  const levels = [];
  connected.forEach(c => (levels[depth[c.id]] ||= []).push(c));

  // the source is in the card only in focus mode, for the cards involved (CSS); otherwise it shows in the popup
  // the reasonings behind a claim, each counted once, however many roads lead to it
  const upstream = id => {
    const seen = new Set(), visited = new Set();
    const walk = x => {
      if (visited.has(x)) return;
      visited.add(x);
      for (const r of into(x)) { seen.add(r.id); r.from.forEach(walk); }
    };
    walk(id);
    return seen.size;
  };
  // the claim text, with its keywords in bold (keywords chosen by the AI, present in the text)
  const richNodes = (text, keys, type) => {
    const ks = (keys || []).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!ks.length) return [document.createTextNode(text)];
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(' + ks.map(esc).join('|') + ')', 'gi');
    return text.split(re).map((part, i) => (i % 2 ? el('strong', 'kw ' + (type || ''), part) : document.createTextNode(part)));
  };
  // a bar of eight segments, filled one per reasoning behind the claim, up to eight; none when there is none
  const supBar = n => {
    const bar = el('div', 'sl-sup'); bar.title = 'Ragionamenti alle spalle';
    for (let i = 0; i < 8; i++) bar.append(el('span', 'sl-seg' + (i < Math.min(n, 8) ? ' on' : '')));
    return bar;
  };
  const card = c => {
    const d = el('div', 'sl-card ' + c.type + (c.by === 'ai' ? ' ai' : ''));
    const id = el('div', 'id', c.id); id.append(el('span', null, NAME[c.type] + (c.by ? ' · ' + BY[c.by] : '')));
    const p = el('p', null); p.append(...richNodes(c.text, c.keys, c.type));
    d.append(id, p);
    d.append(supBar(upstream(c.id)));
    const more = el('div', 'more');
    if (c.cite) more.append(el('div', 'cite', 'Fonte: ' + c.cite));
    if (c.basis && c.basis !== 'none') more.append(el('div', 'cite', 'Base: ' + c.basis));
    if (more.childElementCount) d.append(more);
    return d;
  };

  const graph = el('div', 'sl-graph');
  // arcs under the cards (hidden where a card covers them), and the lines of the selection over them
  const svgBack = document.createElementNS(svgNS, 'svg'); svgBack.setAttribute('class', 'sl-svg back');
  const svgFront = document.createElementNS(svgNS, 'svg'); svgFront.setAttribute('class', 'sl-svg front');
  graph.append(svgBack);
  const nodes = {};
  for (const lvl of levels.filter(Boolean)) {
    const row = el('div', 'sl-row');
    for (const c of lvl) { const d = card(c); d.dataset.g = '1'; d.dataset.id = c.id; nodes[c.id] = d; row.append(d); }
    graph.append(row);
  }
  graph.append(svgFront);
  root.append(graph);

  // popup: it never takes the pointer, it moves to the side of the pointer that is free,
  // and it does not cover the card under the pointer
  const tip = el('div', 'sl-tip'); document.body.append(tip);
  const hideTip = () => tip.classList.remove('on');
  const place = () => {
    // the popup takes the colour of the card (or the arc) it refers to
    const sel = current();
    const tipType = sel ? (sel.type === 'card' ? claims[sel.id].type : (rs[sel.id].type || 'F')) : 'F';
    tip.style.setProperty('--tc', 'var(--' + tipType + ')');
    const w = tip.offsetWidth, h = tip.offsetHeight, m = 18, x = anchor.x, y = anchor.y, c = anchor.card;
    // beside the pointer first, then beside the card under it (the popup is wider than a card)
    const cands = [[x + m, y + m], [x - w - m, y + m], [x + m, y - h - m], [x - w - m, y - h - m]];
    if (c) cands.push([c.right + 8, c.top], [c.left - w - 8, c.top], [c.left, c.bottom + 8], [c.left, c.top - h - 8]);
    const inView = ([l, t]) => l >= 8 && t >= 8 && l + w <= innerWidth - 8 && t + h <= innerHeight - 8;
    const hitsPointer = ([l, t]) => x > l - 6 && x < l + w + 6 && y > t - 6 && y < t + h + 6;
    const hitsCard = ([l, t]) => !!c && l < c.right && l + w > c.left && t < c.bottom && t + h > c.top;
    const pick = cands.find(p => inView(p) && !hitsPointer(p) && !hitsCard(p))
      || cands.find(p => inView(p) && !hitsPointer(p)) || cands[0];
    tip.style.left = Math.max(8, Math.min(pick[0], innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(pick[1], innerHeight - h - 8)) + 'px';
  };
  const reasoningBlock = rid => {
    const r = rs[rid], b = el('div', 'sl-rb');
    const h = el('div', 'h'); h.append(el('b', null, r.id + '  '));
    r.from.forEach((f, i) => { if (i) h.append(document.createTextNode(' + ')); h.append(tagOf(f)); });
    h.append(document.createTextNode(' → '), tagOf(r.to));
    h.append(el('span', 'm', '  ' + NAME[r.type || 'F'] + (r.by ? ' · ' + BY[r.by] : '') + (r.dir === 'back' ? ' · ↺ spiegazione all\'indietro' : '')));
    b.append(h, el('div', 'x', r.text));
    const src = r.cite || (r.basis && r.basis !== 'none' ? 'Base: ' + r.basis : '');
    if (src) b.append(el('div', 'src', src));
    for (const f of r.from) {
      const p = el('div', 'prem'), ph = el('div', 'ph');
      const pt = el('span', 'ptext'); pt.append(...richNodes(claims[f].text, claims[f].keys, claims[f].type));
      ph.append(tagOf(f), pt);
      p.append(ph); b.append(p);
    }
    return b;
  };
  const showTip = (x, y, ids, cardRect) => {
    anchor.x = x; anchor.y = y; anchor.card = cardRect || null;
    if (!ids.length) { hideTip(); return; }
    tip.replaceChildren(reasoningBlock(shownId(ids)));
    tip.classList.add('on'); place();
  };
  // the same popup again, for the reasoning chosen with the buttons of the focused card
  const refreshTip = () => {
    if (!focus) return;
    const ids = popupIdsOf(focus);
    if (!ids.length) return;
    tip.replaceChildren(reasoningBlock(shownId(ids))); tip.classList.add('on'); place();
  };
  // several reasonings lead to the focused card: its buttons, under the card, choose the one the popup shows
  const syncNav = () => {
    for (const n of Object.values(nodes)) { const old = n.querySelector(':scope > .sl-nav'); if (old) old.remove(); }
    if (!focus || focus.type !== 'card') return;
    const ids = popupIdsOf(focus);
    if (ids.length < 2) return;
    const nav = el('div', 'sl-nav');
    for (const id of ids) {
      const b = el('button', id === shownId(ids) ? 'on' : '', id);
      b.onclick = ev => { ev.stopPropagation(); chosen = id; syncNav(); refreshTip(); };
      nav.append(b);
    }
    nodes[focus.id].append(nav);
  };
  // the pointer position, so that leaving focus with the pointer on a card shows that card's popup at once
  const pointer = { x: -1, y: -1 };
  document.addEventListener('mousemove', ev => { pointer.x = ev.clientX; pointer.y = ev.clientY; }, true);
  const exitFocus = () => {
    focus = null; chosen = null; hover = null; hideTip(); applyState();
    const under = document.elementFromPoint(pointer.x, pointer.y);
    const d = under && under.closest ? under.closest('.sl-card[data-g]') : null;
    if (!d) return;
    hover = { type: 'card', id: d.dataset.id }; applyState();
    showTip(pointer.x, pointer.y, popupIdsOf(hover), d.getBoundingClientRect());
  };

  // what is drawn over the cards: the lines of the current selection
  const labelText = (x, y, txt, cls) => {
    const t = document.createElementNS(svgNS, 'text');
    t.setAttribute('class', cls); t.setAttribute('x', x); t.setAttribute('y', y + 3);
    t.setAttribute('text-anchor', 'middle'); t.textContent = txt;
    return t;
  };
  // a change that alters the height of the cards keeps the card that was at the top of the view where it is
  const keepView = change => {
    const cards = [...document.querySelectorAll('.sl-card')];
    const ref = cards.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom > 0; })
      || cards.find(c => c.getBoundingClientRect().bottom > 0);
    const before = ref ? ref.getBoundingClientRect().top : 0;
    change();
    if (ref) window.scrollBy(0, ref.getBoundingClientRect().top - before);
  };
  const applyState = () => {
    const fm = !!focus;
    // in focus mode only the cards involved in the focused reasoning show their source
    const inv = fm ? involvedOf(focus) : new Set();
    const invKey = [...inv].sort().join(',');
    if (fm !== focusMode || invKey !== invShown) {
      keepView(() => {
        focusMode = fm; invShown = invKey;
        root.classList.toggle('sl-focus-mode', fm);
        Object.entries(nodes).forEach(([k, n]) => n.classList.toggle('inv', inv.has(k)));
        syncNav();
        draw();
      });
      return;
    }
    const s = current();
    const act = !s ? [] : s.type === 'card' ? incident(s.id) : edges.filter(e => e.r === s.id);
    svgFront.replaceChildren();
    const labelled = new Set();
    for (const e of act) {
      const g = geo[e.i];
      if (!g) continue;
      const p = document.createElementNS(svgNS, 'path'); p.setAttribute('class', 'arc ' + e.t); p.setAttribute('d', g.d);
      svgFront.append(p);
      if (!labelled.has(e.r)) { labelled.add(e.r); svgFront.append(labelText(g.mx, g.my, e.r, 'lab')); }
    }
    const rel = focus ? related(focus.type === 'card' ? focus.id : rs[focus.id].to) : null;
    graph.classList.toggle('focus', !!rel);
    Object.entries(nodes).forEach(([k, n]) => n.classList.toggle('rel', !!rel && rel.has(k)));
  };
  const arcEvents = (node, rid) => {
    const onMove = ev => {
      if (focus) { if (focus.type === 'arc' && focus.id === rid) showTip(ev.clientX, ev.clientY, [rid], null); return; }
      if (!hover || hover.type !== 'arc' || hover.id !== rid) { hover = { type: 'arc', id: rid }; applyState(); }
      showTip(ev.clientX, ev.clientY, [rid], null);
    };
    node.addEventListener('mouseenter', onMove);
    node.addEventListener('mousemove', onMove);
    node.addEventListener('mouseleave', () => {
      if (focus) { if (focus.type === 'arc' && focus.id === rid) hideTip(); return; }
      hover = null; hideTip(); applyState();
    });
    node.addEventListener('click', ev => {
      ev.stopPropagation();
      if (focus && focus.type === 'arc' && focus.id === rid) {
        // the arc it came from: back to the normal hover of that arc
        focus = null; chosen = null; hover = { type: 'arc', id: rid }; applyState();
        showTip(ev.clientX, ev.clientY, [rid], null);
        return;
      }
      focus = { type: 'arc', id: rid }; hover = null; chosen = null;
      draw();
      showTip(ev.clientX, ev.clientY, [rid], null);
    });
  };
  // a click on empty space leaves focus mode; a click on a card of the graph is handled by the card
  document.addEventListener('click', ev => {
    if (!focus || ev.target.closest('.sl-card[data-g]')) return;
    exitFocus();
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') exitFocus(); });

  // arcs: from the bottom of the premise card to the top of the conclusion card
  const draw = () => {
    svgBack.replaceChildren();
    const g = graph.getBoundingClientRect();
    for (const s of [svgBack, svgFront]) { s.setAttribute('width', graph.clientWidth); s.setAttribute('height', graph.clientHeight); }
    geo = edges.map(e => {
      const a = nodes[e.from].getBoundingClientRect(), b = nodes[e.to].getBoundingClientRect();
      const x1 = a.left + a.width / 2 - g.left, y1 = a.bottom - g.top;
      const x2 = b.left + b.width / 2 - g.left, y2 = b.top - g.top, my = (y1 + y2) / 2;
      return { d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, mx: (x1 + x2) / 2, my };
    });
    edges.forEach((e, i) => {
      const gi = geo[i];
      const p = document.createElementNS(svgNS, 'path'); p.setAttribute('class', 'arc ' + e.t); p.setAttribute('d', gi.d);
      const hit = document.createElementNS(svgNS, 'path'); hit.setAttribute('class', 'hit'); hit.setAttribute('d', gi.d);
      const lab = labelText(gi.mx, gi.my, e.r, 'lab');
      arcEvents(hit, e.r); arcEvents(lab, e.r);
      svgBack.append(p, hit, lab);
    });
    applyState();
  };
  requestAnimationFrame(draw); addEventListener('resize', draw);
  if ('ResizeObserver' in window) new ResizeObserver(draw).observe(graph);

  // cards: outside focus mode, hover shows the lines and the popup; in focus mode, the popup
  // follows only the cards involved in the focused reasoning. A click focuses the card, or,
  // on the card the focus came from, leaves focus mode
  for (const [id, d] of Object.entries(nodes)) {
    const onMove = ev => {
      if (focus) {
        if (involvedOf(focus).has(id)) showTip(ev.clientX, ev.clientY, popupIdsOf(focus), d.getBoundingClientRect());
        return;
      }
      const s = { type: 'card', id };
      if (!hover || hover.type !== 'card' || hover.id !== id) { hover = s; applyState(); }
      showTip(ev.clientX, ev.clientY, popupIdsOf(s), d.getBoundingClientRect());
    };
    d.addEventListener('mouseenter', onMove);
    d.addEventListener('mousemove', onMove);
    d.addEventListener('mouseleave', () => {
      if (focus) { if (involvedOf(focus).has(id)) hideTip(); return; }
      hover = null; hideTip(); applyState();
    });
    d.addEventListener('click', ev => {
      if (focus && focus.type === 'card' && focus.id === id) {
        focus = null; chosen = null; hover = { type: 'card', id }; applyState();
        showTip(ev.clientX, ev.clientY, popupIdsOf(hover), d.getBoundingClientRect());
        return;
      }
      focus = { type: 'card', id }; hover = null; chosen = null;
      draw();
      showTip(ev.clientX, ev.clientY, popupIdsOf(focus), d.getBoundingClientRect());
    });
  }

  // claims with no reasoning in or out, at the bottom, with what was tried
  const iso = el('div', 'sl-iso');
  iso.append(el('h3', null, 'Atomi isolati (' + isolated.length + ')'));
  if (!isolated.length) iso.append(el('p', 'muted', 'Nessuno: ogni affermazione è collegata ad almeno un ragionamento.'));
  else {
    const row = el('div', 'sl-row start');
    for (const c of isolated) {
      const d = card(c);
      d.append(el('div', 'attempt', attempts[c.id] ? 'Tentativo: ' + attempts[c.id] : 'Non ancora tentato'));
      row.append(d);
    }
    iso.append(row);
  }
  root.append(iso);
}
