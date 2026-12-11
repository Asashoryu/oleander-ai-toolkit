/* Colour for the code the preview shows: a small tokenizer, no library. cfHighlight(text, name) gives the lines of the
   file as lists of [class, text] (class "" is plain text), or null when the kind of file is not one it knows. */
(function () {
  const words = s => new RegExp("^(?:" + s.trim().split(/\s+/).join("|") + ")$");
  const C_KW = "if else for while do switch case default break continue return goto sizeof typedef struct union enum static extern const volatile register inline restrict auto void signed unsigned";
  const C_TY = "int char short long float double bool size_t ssize_t uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t FILE NULL true false";
  const JS_KW = "var let const function return if else for while do switch case default break continue new delete typeof instanceof in of class extends super this import export from as async await yield try catch finally throw static get set void with debugger interface type enum implements public private protected readonly abstract namespace declare";
  const JS_LIT = "true false null undefined NaN Infinity";
  const PY_KW = "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case";
  const PY_LIT = "True False None self cls";
  const PY_BI = "print len range int str float list dict set tuple bool open isinstance super type enumerate zip map filter sorted min max sum abs any all repr id input iter next getattr setattr hasattr";
  const SH_KW = "if then else elif fi for while until do done case esac in function select time return exit break continue local export readonly unset source alias set shift trap";
  const SQL_KW = "select from where group by order having insert into values update set delete create table alter drop index view join inner outer left right full on as and or not null is in like between exists union all distinct limit offset case when then else end primary key foreign references default unique check constraint with returning";
  const GO_KW = "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var";
  const RS_KW = "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while";
  const JAVA_KW = "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while var record";
  const NUM = String.raw`(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?[uUlLfF]*)`;
  const ID = String.raw`[A-Za-z_$][\w$]*`;

  // a language: ordered rules [class, regexp source]; the first that matches at the cursor wins. `words` classes a word
  const lang = (rules, kinds) => ({ rules, kinds });
  const cLike = (kw, extra = [], ty = C_TY, lit = "") => lang([
    ["c", String.raw`\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))`],
    ...extra,
    ["s", String.raw`"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?`],
    ["n", NUM],
    ["w", ID],
  ], [["k", words(kw)], ["t", words(ty)], ["l", words(lit || "true false null NULL nil")]]);
  const pre = ["m", String.raw`^[ \t]*#[ \t]*\w+(?:[ \t]+<[^>\n]*>)?`];
  const LANGS = {
    c: cLike(C_KW, [pre]),
    cpp: cLike(C_KW + " class public private protected virtual override namespace using template typename new delete this try catch throw operator friend explicit constexpr nullptr auto decltype noexcept final", [pre], C_TY + " string vector map set unique_ptr shared_ptr std"),
    java: cLike(JAVA_KW, [], "String Integer Long Double Boolean List Map Set Object"),
    go: cLike(GO_KW, [["s", "`[^`]*`?"]], "string int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 float32 float64 bool byte rune error any", "true false nil iota"),
    rs: cLike(RS_KW, [], "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box", "true false None Some Ok Err"),
    js: cLike(JS_KW, [["s", "`(?:\\\\[\\s\\S]|[^`\\\\])*`?"]], "string number boolean any unknown never Promise Array Map Set Object Date Error", JS_LIT),
    py: lang([
      ["c", String.raw`#[^\n]*`],
      ["s", String.raw`(?:[rRbBfFuU]{0,2})(?:"""[\s\S]*?(?:"""|(?![\s\S]))|'''[\s\S]*?(?:'''|(?![\s\S]))|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)`],
      ["m", String.raw`@[A-Za-z_][\w.]*`],
      ["n", NUM],
      ["w", ID],
    ], [["k", words(PY_KW)], ["l", words(PY_LIT)], ["t", words(PY_BI)]]),
    sh: lang([
      ["c", String.raw`#[^\n]*`],
      ["s", String.raw`"(?:\\[\s\S]|[^"\\])*"?|'[^']*'?`],
      ["v", String.raw`\$(?:\{[^}\n]*\}?|\(\(?|[\w@*#?!$-]+)`],
      ["n", String.raw`\b\d+\b`],
      ["w", String.raw`[A-Za-z_][\w-]*`],
    ], [["k", words(SH_KW)]]),
    sql: lang([
      ["c", String.raw`--[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))`],
      ["s", String.raw`'(?:''|[^'])*'?`],
      ["n", NUM],
      ["w", ID],
    ], [["k", { test: w => words(SQL_KW).test(w.toLowerCase()) }]]),
    json: lang([
      ["p", String.raw`"(?:\\[\s\S]|[^"\\\n])*"(?=\s*:)`],
      ["s", String.raw`"(?:\\[\s\S]|[^"\\\n])*"?`],
      ["n", String.raw`-?\d+\.?\d*(?:[eE][+-]?\d+)?`],
      ["w", String.raw`[A-Za-z_]\w*`],
    ], [["l", words("true false null")]]),
    yaml: lang([
      ["c", String.raw`#[^\n]*`],
      ["p", String.raw`^[ \t]*(?:- +)?[\w.\/-]+(?=[ \t]*:(?:\s|(?![\s\S])))|"[^"\n]*"(?=\s*:)`],
      ["s", String.raw`"(?:\\[\s\S]|[^"\\\n])*"?|'[^'\n]*'?`],
      ["m", String.raw`^---|^\.\.\.|[&*][\w-]+`],
      ["n", String.raw`-?\b\d+\.?\d*\b`],
      ["w", String.raw`[A-Za-z_]\w*`],
    ], [["l", words("true false null yes no on off ~")]]),
    ini: lang([
      ["c", String.raw`[#;][^\n]*`],
      ["m", String.raw`^[ \t]*\[[^\]\n]*\]`],
      ["p", String.raw`^[ \t]*[\w.-]+(?=[ \t]*=)`],
      ["s", String.raw`"(?:\\[\s\S]|[^"\\\n])*"?|'[^'\n]*'?`],
      ["n", String.raw`-?\b\d+\.?\d*\b`],
      ["w", String.raw`[A-Za-z_]\w*`],
    ], [["l", words("true false")]]),
    css: lang([
      ["c", String.raw`\/\*[\s\S]*?(?:\*\/|(?![\s\S]))`],
      ["s", String.raw`"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?`],
      ["m", String.raw`@[\w-]+`],
      ["n", String.raw`#[0-9a-fA-F]{3,8}\b|-?\d*\.?\d+(?:px|em|rem|%|vh|vw|s|ms|deg|fr|ch)?\b`],
      ["p", String.raw`--?[A-Za-z][\w-]*(?=\s*:)|[A-Za-z-]+(?=\s*:(?!:))`],
      ["w", String.raw`[A-Za-z_][\w-]*`],
    ], []),
    html: lang([
      ["c", String.raw`<!--[\s\S]*?(?:-->|(?![\s\S]))`],
      ["m", String.raw`<!\w[^>]*>?`],
      ["g", String.raw`<\/?[A-Za-z][\w:.-]*|\/?>`],
      ["s", String.raw`"[^"]*"?|'[^']*'?`],
      ["p", String.raw`[A-Za-z_:@][\w:.-]*(?=\s*=)`],
      ["w", String.raw`[^\s<>"'=\/]+|[\s\S]`],
    ], []),
  };
  LANGS.ts = LANGS.js; LANGS.xml = LANGS.html;
  const EXT = {
    py: "py", pyw: "py", c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", ino: "cpp", java: "java", kt: "java", cs: "java",
    go: "go", rs: "rs", js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "js", tsx: "js", sh: "sh", bash: "sh", zsh: "sh", sql: "sql",
    json: "json", jsonc: "json", yaml: "yaml", yml: "yaml", toml: "ini", ini: "ini", cfg: "ini", conf: "ini", env: "ini",
    css: "css", scss: "css", html: "html", htm: "html", xml: "html", svg: "html", vue: "html", svelte: "html",
  };
  const NAMES = { makefile: "sh", dockerfile: "sh", ".bashrc": "sh", ".gitignore": "sh" };
  const compiled = new Map();
  const build = l => {
    if (!compiled.has(l)) compiled.set(l, new RegExp(l.rules.map(r => "(" + r[1] + ")").join("|"), "gym"));
    return compiled.get(l);
  };

  function kindOf(name) {
    const base = String(name || "").split("/").pop().toLowerCase(), ext = base.includes(".") ? base.split(".").pop() : "";
    return EXT[ext] || NAMES[base] || null;
  }
  function tokens(text, l) {
    const re = build(l), out = [];
    let at = 0, m;
    const plain = to => { if (to > at) out.push(["", text.slice(at, to)]); };
    re.lastIndex = 0;
    while (at < text.length) {
      re.lastIndex = at;
      m = re.exec(text);
      if (!m || m.index !== at || !m[0]) { const n = at + 1; out.push(["", text.slice(at, n)]); at = n; continue; }
      let cls = "";
      for (let i = 0; i < l.rules.length; i++) if (m[i + 1] !== undefined) { cls = l.rules[i][0]; break; }
      if (cls === "w") { cls = ""; for (const [c, t] of l.kinds) if (t.test(m[0])) { cls = c; break; } }
      out.push([cls, m[0]]); at += m[0].length;
    }
    return out;
  }
  // the tokens cut into lines, so each line can carry its number
  function cfHighlight(text, name) {
    const k = kindOf(name), l = k && LANGS[k];
    if (!l || text.length > 400000) return null;
    const lines = [[]];
    for (const [c, t] of tokens(text, l)) {
      const parts = t.split("\n");
      parts.forEach((p, i) => {
        if (i) lines.push([]);
        const line = lines[lines.length - 1], last = line[line.length - 1];
        if (p) last && last[0] === c ? last[1] += p : line.push([c, p]);
      });
    }
    return lines;
  }
  // comma, semicolon or tab separated values, as rows of cells (quotes and line breaks inside quotes understood)
  function cfTable(text, name) {
    const ext = String(name || "").toLowerCase().split(".").pop();
    if (!["csv", "tsv", "tab"].includes(ext)) return null;
    const head = text.split("\n", 1)[0], sep = ext === "csv" ? (((head.match(/;/g) || []).length > (head.match(/,/g) || []).length) ? ";" : ",") : "\t";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length && rows.length < 3000; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && !cell) q = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.length ? rows : null;
  }
  window.cfHighlight = cfHighlight; window.cfTable = cfTable; window.cfKind = kindOf;
})();
