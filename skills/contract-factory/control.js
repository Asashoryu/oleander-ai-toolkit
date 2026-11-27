// contract-factory control (`serve --control`): a chat that sends messages and keys to an agent running in a terminal
// the server can drive, and shows that terminal's screen when the agent waits for an answer. A click on the character
// opens it under the speech bubble; without a character it floats in the same corner.
(function () {
  if (!window.CF_CONTROL) return;

  // ------------------------------------------------------------------ key: comes with the printed address, never in the page
  let key = "";
  function takeKey() {
    const m = /[#&]key=([\w-]+)/.exec(location.hash);
    if (m) {
      key = m[1];
      try { sessionStorage.setItem("cf-key", key); } catch {}
      history.replaceState(history.state, "", location.pathname + location.search);  // keep it out of the address bar
    } else if (!key) {
      try { key = sessionStorage.getItem("cf-key") || ""; } catch {}
    }
    return !!m;
  }
  takeKey();

  // ------------------------------------------------------------------ elements, held by reference
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const button = (text, cls, title, click) => { const b = el("button", cls, text); b.type = "button"; if (title) b.title = title; b.onclick = click; return b; };
  const bar = el("section"); bar.id = "ctl"; bar.setAttribute("aria-label", "chat con l'agente");
  const head = el("div", "ctl-head"), dot = el("i", "ctl-dot"), pick = el("select"), status = el("span", "ctl-status");
  const peek = button(">_", "ctl-btn ctl-peek", "mostra o nascondi la schermata del terminale", () => { showScreen(!screenOpen, false); poll(); });
  const past = button("☰", "ctl-btn ctl-past", "messaggi precedenti della sessione", () => window.__live.toggleLog());
  const close = button("✕", "ctl-btn", "chiudi la chat (Ctrl+I)", () => setOpen(false));
  pick.setAttribute("aria-label", "agente di destinazione");
  head.append(dot, pick, status, el("span", "ctl-sp"), peek, past, close);
  const box = el("div", "ctl-box"), screen = el("pre", "ctl-screen"), keys = el("div", "ctl-keys");
  const KEYS = [["↑", "up"], ["↓", "down"], ["←", "left"], ["→", "right"], ["Invio", "enter"], ["Esc", "esc"], ["Tab", "tab"],
    ["⇧Tab", "shift+tab"], ["Spazio", "space"], ["⌫", "backspace"], null, ...["1", "2", "3", "4", "5", "y", "n"].map(c => [c, c])];
  const keyButtons = KEYS.map(k => k ? button(k[0], "ctl-key", "", () => press(k[1])) : el("span", "ctl-gap"));
  keys.append(...keyButtons);
  box.append(screen, keys);
  const row = el("div", "ctl-row"), input = el("textarea");
  input.rows = 1; input.spellcheck = false;
  const insert = button("Inserisci", "ctl-btn", "scrive nel terminale senza premere Invio", () => send(false));
  const submit = button("➤", "ctl-btn ctl-send", "invia (Invio; Maiusc+Invio va a capo)", () => send(true));
  submit.setAttribute("aria-label", "invia");
  row.append(input, insert, submit);
  const note = el("div", "ctl-note"); note.setAttribute("role", "status");
  const notices = el("div", "ctl-news");  // what the other agents need or have done
  bar.append(notices, box, row, head, note);
  bar.hidden = true;
  const toggle = button("chat", "btn", "chat con l'agente (Ctrl+I)", () => userOpen(!isOpen));
  toggle.id = "ctlbtn";
  document.getElementById("feedbtn").before(toggle);

  // ------------------------------------------------------------------ place: under the bubble, or floating on its own
  const live = window.__live, dock = live.dock;
  const column = el("div", "ch-col"), figure = dock.querySelector(".ch-fig");
  figure.before(column);
  column.append(dock.querySelector(".blog"), dock.querySelector(".bubble"));
  const withCharacter = () => !!window.CF_AGENTS && !dock.hidden;
  function place() {
    const inside = withCharacter(), home = inside ? column : document.body;
    if (bar.parentNode !== home) home.appendChild(bar);
    bar.classList.toggle("floating", !inside);
    toggle.hidden = inside;  // the character is the button
    past.hidden = !inside;
    live.chat(inside && isOpen);
  }

  // ------------------------------------------------------------------ motion between the character's bubble and the chat
  const MOVE = { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
  let moving = [];
  const bubble = () => dock.querySelector(".bubble");
  // what is on the screen now, also in the middle of a movement
  function look(node, props) {
    const s = getComputedStyle(node), out = { width: node.offsetWidth + "px", height: node.offsetHeight + "px" };
    props.forEach(p => { out[p] = s[p]; });
    return out;
  }
  const BUBBLE = ["marginBottom"], BAR = ["opacity", "marginTop", "paddingTop", "paddingBottom", "transform"];
  const FOLDED = { height: "0px", opacity: 0, marginTop: "0px", paddingTop: "0px", paddingBottom: "0px" };
  function stop() {
    moving.forEach(a => a.cancel()); moving = [];
    bar.classList.remove("moving", "leaving"); dock.removeAttribute("data-moving");
  }
  function run(node, from, to, done) {
    const a = node.animate([from, to], { ...MOVE, fill: done ? "forwards" : "none" });
    moving.push(a);
    a.onfinish = () => { if (done) done(); };
    return a;
  }
  function transition(open) {
    const inside = withCharacter(), shownBar = !bar.hidden;
    const bubbleFrom = inside ? look(bubble(), BUBBLE) : null, barFrom = shownBar ? look(bar, BAR) : null;
    stop();
    bar.hidden = !open;
    place();  // the final layout
    if (!bar.animate || document.hidden) return;  // the character moves also with the system's reduced motion, and so does its chat
    const bubbleTo = inside ? look(bubble(), BUBBLE) : null;
    if (!open) {
      if (!shownBar) return;
      bar.hidden = false; bar.classList.add("leaving");  // kept on screen until it has folded
    }
    bar.classList.add("moving");
    if (inside) {
      dock.setAttribute("data-moving", "");
      const full = look(bar, BAR);
      const from = barFrom || { ...full, ...FOLDED };
      const to = open ? full : { ...FOLDED, width: bubbleTo.width };
      run(bubble(), bubbleFrom, bubbleTo);
      run(bar, from, to, () => { if (!open) bar.hidden = true; stop(); });
    } else {  // floating: it grows out of its corner
      const away = { opacity: 0, transform: "translateY(24px) scale(.9)" }, here = { opacity: 1, transform: "none" };
      const from = barFrom ? { opacity: barFrom.opacity, transform: barFrom.transform } : away;
      run(bar, from, open ? here : away, () => { if (!open) bar.hidden = true; stop(); });
    }
  }
  function userOpen(open) {
    setOpen(open);
    if (open) input.focus();
  }
  if (window.CF_AGENTS) {
    figure.title = "clic: chat con l'agente";
    live.onFigure = () => userOpen(!isOpen);
    // showing or hiding the character moves the chat without motion
    document.addEventListener("cf:ai", () => { stop(); bar.hidden = !isOpen; place(); });
  }

  // ------------------------------------------------------------------ state
  let isOpen = false;  // the chat; while it closes, the bar is still on screen
  let sessions = [], chosen = null;  // chosen: null until the first choice; it never moves to another agent by itself
  let screenOpen = false, autoOpened = false, shown = null;  // shown: the screen on the page {id, hash}
  let wasBlocked = false, sending = false, offline = "", timer = 0, asking = 0;
  const current = () => sessions.find(s => s.id === chosen);
  const drafts = {};  // what was being written to each agent
  const news = new Map(), before = new Map();  // agent -> "blocked" or "done" to tell, and its previous status
  const nameOf = s => `${s.title || s.agent} · ${s.pane}`;
  const NAMES = { idle: "pronto", done: "ha finito", working: "al lavoro", blocked: "aspetta una risposta", unknown: "stato sconosciuto" };

  function say(text, bad) { note.textContent = text; note.classList.toggle("bad", !!bad); }

  function setOpen(open) {
    const changed = open !== isOpen;
    isOpen = open; toggle.classList.toggle("on", open); toggle.setAttribute("aria-pressed", open);
    if (changed) transition(open); else { bar.hidden = !open; place(); }
    if (open) poll(); else schedule();
  }
  function showScreen(open, auto) {
    screenOpen = open; autoOpened = open && auto;
    if (!open) shown = null;
    draw();
  }

  function draw() {
    const s = current(), blocked = !!s && s.status === "blocked", ready = !!s && !offline;
    bar.dataset.status = offline ? "off" : s ? s.status : "none";
    status.textContent = offline ? "non collegato" : s ? NAMES[s.status] || s.status : sessions.length ? "scegli un agente" : "nessun agente";
    const waiting = sessions.some(x => x.status === "blocked");
    toggle.classList.toggle("ask", waiting);
    dock.toggleAttribute("data-alert", waiting);
    dock.toggleAttribute("data-news", !waiting && news.size > 0);
    tell();
    box.hidden = !screenOpen;
    dock.toggleAttribute("data-term", screenOpen);
    bar.classList.toggle("term", screenOpen);
    peek.classList.toggle("on", screenOpen);
    peek.disabled = !ready;
    const fresh = ready && shown && shown.id === s.id;  // keys answer only the screen on the page
    keyButtons.forEach(b => { if (b.tagName === "BUTTON") b.disabled = !fresh || sending; });
    insert.hidden = !screenOpen;
    insert.disabled = !fresh || sending;
    submit.disabled = !ready || blocked || sending;
    input.placeholder = !s ? "Scegli l'agente…" : blocked ? "Usa i tasti, o scrivi e Inserisci" : "Messaggio o /comando…";
  }

  // the chosen agent drives bubble, mood and history too; "chat" is missing when the page follows no conversation
  function follow() {
    const s = current();
    if (s) live.select("chat" in s ? { key: s.id, chat: s.chat, name: nameOf(s) } : null);
    else if (!chosen) live.select(null);  // an agent that disappeared keeps its place: no other one takes it
  }
  function watch() {
    for (const s of sessions) {
      const old = before.get(s.id), was = old && old.status;
      const finished = old && (s.status === "done" ? was !== "done" || old.changes !== s.changes : s.status === "idle" && (was === "working" || was === "blocked"));
      if (s.id === chosen) news.delete(s.id);
      else if (s.status === "blocked") news.set(s.id, "blocked");
      else if (finished) news.set(s.id, "done");
      else if (s.status === "working" || news.get(s.id) === "blocked") news.delete(s.id);
      before.set(s.id, { status: s.status, changes: s.changes });
    }
    for (const id of [...news.keys()]) if (!sessions.some(s => s.id === id)) news.delete(id);
  }
  function tell() {
    const list = sessions.filter(s => news.has(s.id) && s.id !== chosen).sort((a, b) => (news.get(a.id) !== "blocked") - (news.get(b.id) !== "blocked"));
    const sig = JSON.stringify(list.map(s => [s.id, news.get(s.id), nameOf(s)]));
    notices.hidden = !list.length;
    if (notices.dataset.sig === sig) return;
    notices.dataset.sig = sig;
    notices.replaceChildren(...list.map(s => {
      const waits = news.get(s.id) === "blocked";
      const b = button(`${waits ? "!" : "✓"} ${nameOf(s)} ${waits ? "aspetta una risposta" : "ha finito"}`, "ctl-chip" + (waits ? " waits" : ""), "passa a questo agente", () => choose(s.id));
      return b;
    }));
  }
  function choose(id) {
    if (chosen) drafts[chosen] = input.value;
    const had = chosen;
    chosen = id;
    if (had || drafts[id]) input.value = drafts[id] || "";
    grow();
    if (autoOpened) showScreen(false);
    shown = null; wasBlocked = false; say(""); screen.replaceChildren();
    news.delete(id);
    options(); follow(); draw(); poll();
  }

  function options() {
    const label = nameOf;
    const sig = JSON.stringify([sessions.map(label), chosen]);
    if (pick.dataset.sig === sig) return;
    pick.dataset.sig = sig;
    pick.replaceChildren(...(current() ? [] : [new Option("— agente —", "")]), ...sessions.map(s => new Option(label(s), s.id)));
    pick.value = current() ? chosen : "";
  }

  // ------------------------------------------------------------------ the screen: plain text with colour codes
  const BASE = ["#2b2b2b", "#e0655a", "#7fbf6a", "#d9b44a", "#6c9ef0", "#c08adb", "#5cc0c0", "#d8d4ca",
    "#77736a", "#ff8a7a", "#a5e08c", "#f2d36b", "#95bcff", "#dcadf2", "#85e0e0", "#ffffff"];
  const BG = "#17161a", FG = "#e8e4da";
  function color(n) {
    if (n < 16) return BASE[n];
    if (n >= 232) { const v = 8 + 10 * (n - 232); return `rgb(${v},${v},${v})`; }
    const c = n - 16, v = x => x ? 55 + 40 * x : 0;
    return `rgb(${v(Math.floor(c / 36))},${v(Math.floor(c / 6) % 6)},${v(c % 6)})`;
  }
  function paint(text) {
    const parts = text.replace(/\r/g, "").replace(/^(?:(?:\x1b\[[0-9;:]*m|[ \t])*\n)+/, "").replace(/\s+$/, "").split(/\x1b\[([0-9;:]*)m/);
    const out = document.createDocumentFragment();
    let st = {};
    for (let i = 0; i < parts.length; i++) {
      if (i % 2) {
        const a = parts[i].split(/[;:]/).map(Number);
        for (let j = 0; j < a.length; j++) {
          const n = a[j];
          if (n === 0) st = {};
          else if (n === 1) st.bold = true;
          else if (n === 2) st.dim = true;
          else if (n === 4) st.under = true;
          else if (n === 7) st.inv = true;
          else if (n === 22) st.bold = st.dim = false;
          else if (n === 24) st.under = false;
          else if (n === 27) st.inv = false;
          else if (n >= 30 && n <= 37) st.fg = color(n - 30);
          else if (n >= 90 && n <= 97) st.fg = color(n - 82);
          else if (n >= 40 && n <= 47) st.bg = color(n - 40);
          else if (n >= 100 && n <= 107) st.bg = color(n - 92);
          else if (n === 39) delete st.fg;
          else if (n === 49) delete st.bg;
          else if ((n === 38 || n === 48) && (a[j + 1] === 5 || a[j + 1] === 2)) {
            const rgb = a[j + 1] === 2;
            st[n === 38 ? "fg" : "bg"] = rgb ? `rgb(${a[j + 2] || 0},${a[j + 3] || 0},${a[j + 4] || 0})` : color(a[j + 2] || 0);
            j += rgb ? 4 : 2;
          }
        }
        continue;
      }
      const piece = parts[i].replace(/[\x00-\x08\x0b-\x1f]/g, "");
      if (!piece) continue;
      const span = el("span"); span.textContent = piece;
      const fg = st.inv ? st.bg || BG : st.fg, bg = st.inv ? st.fg || FG : st.bg;
      if (fg) span.style.color = fg;
      if (bg) span.style.background = bg;
      if (st.bold) span.style.fontWeight = "700";
      if (st.dim) span.style.opacity = ".65";
      if (st.under) span.style.textDecoration = "underline";
      out.append(span);
    }
    return out;
  }
  function render(s) {
    if (shown && shown.id === s.id && shown.hash === s.hash) return;
    const atEnd = !shown || shown.id !== s.id || screen.scrollHeight - screen.scrollTop - screen.clientHeight < 24;
    screen.replaceChildren(paint(s.text));
    shown = { id: s.id, hash: s.hash };
    if (atEnd) screen.scrollTop = screen.scrollHeight;
  }

  // ------------------------------------------------------------------ server
  async function call(route, body) {
    let r, data;
    try {
      r = await fetch("control/" + route, { method: "POST", headers: { "Content-Type": "application/json", "X-CF-Key": key }, body: JSON.stringify(body) });
      data = await r.json();
    } catch {
      throw Object.assign(new Error("il server non risponde"), { lost: true });
    }
    if (!r.ok) throw Object.assign(new Error(data.message || "errore " + r.status), data);
    return data;
  }

  async function poll() {
    clearTimeout(timer);
    if (!key) { offline = "chiave mancante: apri il link stampato all'avvio del server"; say(offline, true); draw(); return; }
    const turn = ++asking, wanted = chosen;
    try {
      const st = await call("state", { id: wanted, screen: screenOpen && isOpen });
      if (turn !== asking || wanted !== chosen) return;  // a newer request took over
      if (offline) say("");
      offline = "";
      sessions = st.sessions;
      if (chosen === null) {  // first choice: the pane the server was started from, else the only agent
        const first = sessions.find(s => s.own) || (sessions.length === 1 ? sessions[0] : null);
        if (first) { chosen = first.id; options(); follow(); draw(); return poll(); }
      }
      watch();
      options();
      follow();
      const s = current(), blocked = !!s && s.status === "blocked";
      if (blocked && !wasBlocked) {  // a new request: open the chat and its box once; closing them is respected
        if (!screenOpen) showScreen(true, true);
        if (!isOpen) setOpen(true);
      } else if (!blocked && wasBlocked && autoOpened) showScreen(false);
      wasBlocked = blocked;
      if (screenOpen && st.screen && s && st.screen.id === s.id) render(st.screen);
      if (!s && screenOpen) showScreen(false);
    } catch (e) {
      if (turn !== asking) return;
      offline = e.message; shown = null; say(offline, true);
    }
    draw(); schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || !key) return;
    const s = current(), quick = isOpen && (screenOpen || (s && s.status === "blocked"));
    timer = setTimeout(poll, offline ? 5000 : quick ? 1200 : 3000);
  }

  // one request that acts, then a fresh look
  async function act(route, body, done) {
    if (sending) return;
    sending = true; draw();
    try {
      await call(route, body);
      say(done);
    } catch (e) {
      if (e.screen) render(e.screen);
      say(e.lost ? "il server non risponde: non so se l'invio è arrivato, controlla il terminale prima di ripetere" : "non inviato: " + e.message, true);
    }
    await new Promise(r => setTimeout(r, 350));  // give the terminal time to redraw
    sending = false;
    poll();
  }
  function send(withEnter) {
    const s = current(), text = input.value;
    if (!s || !text.trim() || (withEnter ? submit.disabled : insert.disabled)) return;
    act("send", { id: s.id, text, submit: withEnter, seen: shown && shown.hash },
      withEnter ? `inviato a ${s.agent} (${s.pane})` : "inserito, senza Invio").then(() => {
      if (note.classList.contains("bad")) return;  // a failed send keeps the draft
      if (chosen !== s.id) { if (drafts[s.id] === text) delete drafts[s.id]; }
      else if (input.value === text) { input.value = ""; grow(); }
    });
  }
  function press(k) {
    const s = current();
    if (s && shown && shown.id === s.id) act("key", { id: s.id, key: k, seen: shown.hash }, "tasto inviato: " + k);
  }

  // ------------------------------------------------------------------ events
  function grow() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight + 4, 140) + "px"; }
  input.addEventListener("input", grow);
  input.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    send(true);  // does nothing while the agent waits for an answer
  });
  bar.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation(); });  // Esc here must not close graph cards
  pick.addEventListener("change", () => choose(pick.value || ""));
  window.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "i") return;
    e.preventDefault();
    userOpen(!isOpen);
  });
  window.addEventListener("hashchange", () => { if (takeKey()) { offline = ""; say(""); poll(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); else clearTimeout(timer); });

  draw();  // hides the terminal box before the first opening can show it
  setOpen(false);  // closed until the character is clicked
})();
