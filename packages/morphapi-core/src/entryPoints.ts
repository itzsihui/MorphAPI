/**
 * Entry-point finder — which of a project's own functions should the
 * cross-version check run, for a given library?
 *
 * Built on the same TypeScript program as the code property graph
 * (codePropertyGraph.ts): function nodes, typed symbols, `calls` edges and
 * intra-procedural data flow. It adds three things the migration CPG did not
 * need: library taint, parameter-to-argument flow, and an inter-procedural
 * lift through callers.
 *
 * Rules (fixed before running on projects other than the 6 hand-probed ones):
 *  R1 Library objects: bindings imported/required from the library, and any
 *     variable whose initialiser/assignment references a library object.
 *     A zero-input function that returns a library object (a factory) is one too.
 *  R2 Library call: a call whose callee chain is rooted at a library object.
 *  R3 Sink: a library call in function F where (a) an argument depends on a
 *     parameter of F through value positions (object-literal option values and
 *     JSX do not count: they are configuration, not input), and (b) the call's
 *     value reaches F's return.
 *  R4 Callbacks handed to the library (arguments of a library call, or
 *     assigned to a property of a library object) are called by the library,
 *     not by the project: they are not entry points.
 *  R5 Lift: if G calls F with F's input argument depending on G's parameter,
 *     and the result reaches G's return, G is a candidate one level up.
 *  R6 Choice: per chain, the innermost candidate that the module exports
 *     (narrowest public surface that still contains the project's own pre- and
 *     post-processing). If none is exported, the lib-calling function itself,
 *     exposed by a generated wrapper ("internal").
 *  R7 Input kind: "path" when the input reaches the library through
 *     fs.readFile/readFileSync, otherwise "text".
 *  v2 (added after the first 20-project run, to fix a miss in mda-l2 and a bad internal pick in fragments):
 *  R6b A class method is never "internal top-level" (it cannot be exposed by name).
 *  R1b A parameter whose type annotation names a library type is a library object.
 *  R8  The probe fills such a parameter with the project's own exported
 *      zero-argument factory of library objects (same file, else the only one).
 */
import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript";

export type EntryPoint = {
  file: string;
  name: string;
  exportName: string | null;
  module: "esm" | "cjs";
  inputParam: number;
  paramName: string;
  paramCount: number;
  inputKind: "text" | "path";
  libCall: { file: string; line: number; text: string };
  chain: string[];
  outerCandidates: string[];
  /** R8 (v2): library-typed parameters, filled with the project's own exported zero-argument factory */
  libArgs: Array<{ param: number; factory: { file: string; exportName: string; module: "esm" | "cjs" } | null }>;
};

export type EntryPointReport = {
  projectDir: string;
  library: string;
  filesAnalysed: number;
  libImportFiles: string[];
  unsupportedFiles: string[];
  libCallSites: number;
  sinks: number;
  callbacksExcluded: number;
  entries: EntryPoint[];
};

const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const OTHER_EXT = /\.(vue|svelte|astro)$/;
const SKIP_DIR = new Set(["node_modules", "dist", "build", ".next", "out", "coverage", ".git", ".nuxt", ".output", ".svelte-kit", "vendor", "public", "static"]);
const TEST_PATH = /(^|\/)(__tests__|__mocks__|tests?|spec|e2e|fixtures?)\//;
const TEST_FILE = /\.(test|spec|stories)\.[cm]?[jt]sx?$/;

function listFiles(dir: string, root: string, out: { src: string[]; other: string[] }) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") && e.isDirectory()) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIR.has(e.name)) listFiles(p, root, out);
      continue;
    }
    const rel = path.relative(root, p).split(path.sep).join("/");
    if (TEST_PATH.test(rel) || TEST_FILE.test(rel) || /\.d\.[cm]?ts$/.test(rel) || /\.min\.js$/.test(rel)) continue;
    if (SRC_EXT.test(e.name)) out.src.push(p);
    else if (OTHER_EXT.test(e.name)) out.other.push(p);
  }
}

type FnLike = ts.FunctionDeclaration | ts.MethodDeclaration | ts.ArrowFunction | ts.FunctionExpression;
const isFnLike = (n: ts.Node): n is FnLike =>
  ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n);

type Fn = { id: string; node: FnLike; sf: ts.SourceFile; name: string; symbol: ts.Symbol | undefined; topLevel: boolean };

export function findEntryPoints(projectDir: string, library: string): EntryPointReport {
  projectDir = path.resolve(projectDir);
  const files = { src: [] as string[], other: [] as string[] };
  listFiles(projectDir, projectDir, files);

  // Compiler options: the project's tsconfig (for path aliases) if any, forced to read JS.
  let base: ts.CompilerOptions = {};
  const cfg = path.join(projectDir, "tsconfig.json");
  if (fs.existsSync(cfg)) {
    const read = ts.readConfigFile(cfg, ts.sys.readFile);
    if (!read.error) base = ts.parseJsonConfigFileContent(read.config, ts.sys, projectDir).options;
  }
  const options: ts.CompilerOptions = {
    ...base,
    allowJs: true,
    checkJs: false,
    noEmit: true,
    skipLibCheck: true,
    types: [],
    maxNodeModuleJsDepth: 0,
    jsx: base.jsx ?? ts.JsxEmit.Preserve,
    target: ts.ScriptTarget.ESNext,
    module: base.module ?? ts.ModuleKind.ESNext,
    moduleResolution: base.moduleResolution ?? ts.ModuleResolutionKind.Bundler,
  };
  const program = ts.createProgram({ rootNames: files.src, options });
  const checker = program.getTypeChecker();
  const rel = (f: string) => path.relative(projectDir, f).split(path.sep).join("/");
  const sfs = files.src.map((f) => program.getSourceFile(f)).filter((s): s is ts.SourceFile => Boolean(s));

  const isLibSpec = (s: string) => s === library || s.startsWith(`${library}/`);
  const libImportFiles = new Set<string>();
  const unsupportedFiles = files.other
    .filter((f) => {
      const t = fs.readFileSync(f, "utf8");
      return t.includes(`'${library}'`) || t.includes(`"${library}"`) || t.includes(`'${library}/`) || t.includes(`"${library}/`);
    })
    .map(rel);

  const symOf = (n: ts.Node): ts.Symbol | undefined => {
    try {
      return checker.getSymbolAtLocation(n);
    } catch {
      return undefined;
    }
  };
  const realSym = (s: ts.Symbol | undefined): ts.Symbol | undefined => {
    if (s && s.flags & ts.SymbolFlags.Alias) {
      try {
        const a = checker.getAliasedSymbol(s);
        if (a && !(a.flags & ts.SymbolFlags.Alias) && a.declarations?.length) return a;
      } catch {
        /* unresolved import: keep the local alias */
      }
    }
    return s;
  };
  const isRef = (id: ts.Identifier) => {
    const p = id.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === id) return false;
    if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p)) && p.name === id) return false;
    if (ts.isBindingElement(p) && p.propertyName === id) return false;
    if (ts.isJsxAttribute(p)) return false;
    return true;
  };

  // ── Functions (every function-like, so the enclosing function is exact) ──
  const fns: Fn[] = [];
  const fnByNode = new Map<ts.Node, Fn>();
  const fnBySym = new Map<ts.Symbol, Fn>();
  for (const sf of sfs) {
    const visit = (n: ts.Node, depth: number) => {
      if (isFnLike(n)) {
        let name = "<anonymous>";
        let symbol: ts.Symbol | undefined;
        let anchor: ts.Node = n;
        if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isFunctionExpression(n)) && n.name) {
          name = n.name.getText(sf);
          symbol = symOf(n.name);
        }
        // const f = () => …   |   const f = wrapper(() => …)   (e.g. React cache())
        let p: ts.Node = n.parent;
        if (ts.isCallExpression(p) && p.arguments.includes(n as ts.Expression) && p.arguments.filter(isFnLike).length === 1) p = p.parent;
        if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && !ts.isFunctionDeclaration(n)) {
          name = p.name.text;
          symbol = symOf(p.name);
          anchor = p;
        } else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && !ts.isFunctionDeclaration(n)) {
          name = p.left.getText(sf);
        }
        const line = sf.getLineAndCharacterOfPosition(anchor.getStart(sf)).line + 1;
        const f: Fn = { id: `${rel(sf.fileName)}#${name}@L${line}`, node: n, sf, name, symbol, topLevel: depth === 0 && !ts.isMethodDeclaration(n) };
        fns.push(f);
        fnByNode.set(n, f);
        if (symbol) fnBySym.set(symbol, f);
        ts.forEachChild(n, (c) => visit(c, depth + 1));
        return;
      }
      ts.forEachChild(n, (c) => visit(c, depth));
    };
    visit(sf, 0);
  }
  const enclosing = (n: ts.Node): Fn | null => {
    for (let c: ts.Node | undefined = n.parent; c; c = c.parent) {
      const f = fnByNode.get(c);
      if (f) return f;
    }
    return null;
  };

  // ── Binding events (lhs symbol ← rhs expression) ────────────────────────
  type Ev = { lhs: ts.Symbol; rhs: ts.Expression; fn: Fn | null };
  const events: Ev[] = [];
  const returns = new Map<Fn, ts.Expression[]>();
  for (const sf of sfs) {
    const visit = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && n.initializer) {
        const ids: ts.Identifier[] = [];
        const collect = (b: ts.BindingName) => {
          if (ts.isIdentifier(b)) ids.push(b);
          else for (const e of b.elements) if (!ts.isOmittedExpression(e)) collect(e.name);
        };
        collect(n.name);
        for (const id of ids) {
          const s = symOf(id);
          if (s) events.push({ lhs: s, rhs: n.initializer, fn: enclosing(n) });
        }
      } else if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(n.left)) {
        const s = symOf(n.left);
        if (s) events.push({ lhs: s, rhs: n.right, fn: enclosing(n) });
      } else if (ts.isReturnStatement(n) && n.expression) {
        const f = enclosing(n);
        if (f) returns.set(f, [...(returns.get(f) ?? []), n.expression]);
      } else if (ts.isArrowFunction(n) && !ts.isBlock(n.body)) {
        const f = fnByNode.get(n);
        if (f) returns.set(f, [...(returns.get(f) ?? []), n.body]);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }

  // ── R1 Library objects ─────────────────────────────────────────────────
  const T = new Set<ts.Symbol>();
  for (const sf of sfs) {
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && isLibSpec(n.moduleSpecifier.text) && n.importClause && !n.importClause.isTypeOnly) {
        libImportFiles.add(rel(sf.fileName));
        const c = n.importClause;
        const add = (id: ts.Identifier) => {
          const s = symOf(id);
          if (s) T.add(s);
        };
        if (c.name) add(c.name);
        if (c.namedBindings) {
          if (ts.isNamespaceImport(c.namedBindings)) add(c.namedBindings.name);
          else for (const el of c.namedBindings.elements) if (!el.isTypeOnly) add(el.name);
        }
      }
      if (
        ts.isCallExpression(n) &&
        ((ts.isIdentifier(n.expression) && n.expression.text === "require") || n.expression.kind === ts.SyntaxKind.ImportKeyword) &&
        n.arguments[0] && ts.isStringLiteralLike(n.arguments[0]) && isLibSpec(n.arguments[0].text)
      ) {
        libImportFiles.add(rel(sf.fileName));
        let p: ts.Node = n.parent;
        while (ts.isAwaitExpression(p) || ts.isParenthesizedExpression(p) || ts.isPropertyAccessExpression(p)) p = p.parent;
        if (ts.isVariableDeclaration(p)) {
          const collect = (b: ts.BindingName) => {
            if (ts.isIdentifier(b)) {
              const s = symOf(b);
              if (s) T.add(s);
            } else for (const e of b.elements) if (!ts.isOmittedExpression(e)) collect(e.name);
          };
          collect(p.name);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  // R1b (v2, added after the first 20-project run; see report/entrypoints/README.md):
  // a parameter whose type annotation names a library type is a library object.
  const libParams = new Map<Fn, number[]>();
  for (const f of fns) {
    f.node.parameters.forEach((p, i) => {
      if (!p.type || !ts.isIdentifier(p.name)) return;
      let hit = false;
      const v = (n: ts.Node) => {
        if (hit) return;
        if (ts.isIdentifier(n)) {
          const s = symOf(n);
          if (s && T.has(s)) hit = true;
        }
        ts.forEachChild(n, v);
      };
      v(p.type);
      if (hit) {
        const s = symOf(p.name);
        if (s) T.add(s);
        libParams.set(f, [...(libParams.get(f) ?? []), i]);
      }
    });
  }
  const refsLib = (e: ts.Node): boolean => {
    let hit = false;
    const v = (n: ts.Node) => {
      if (hit) return;
      if (isFnLike(n)) return; // a nested function is not the value itself
      if (ts.isIdentifier(n) && isRef(n)) {
        const s = symOf(n);
        if (s && (T.has(s) || T.has(realSym(s) as ts.Symbol))) hit = true;
        return;
      }
      ts.forEachChild(n, v);
    };
    v(e);
    return hit;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const ev of events) if (!T.has(ev.lhs) && refsLib(ev.rhs)) (T.add(ev.lhs), (changed = true));
    for (const f of fns) {
      if (!f.symbol || T.has(f.symbol) || f.node.parameters.length > 0) continue;
      if ((returns.get(f) ?? []).some(refsLib)) (T.add(f.symbol), (changed = true));
    }
  }
  const rootOf = (e: ts.Expression): ts.Identifier | null => {
    let c: ts.Expression = e;
    for (;;) {
      if (ts.isPropertyAccessExpression(c) || ts.isElementAccessExpression(c)) c = c.expression;
      else if (ts.isCallExpression(c)) c = c.expression;
      else if (ts.isParenthesizedExpression(c) || ts.isNonNullExpression(c) || ts.isAsExpression(c)) c = c.expression;
      else break;
    }
    return ts.isIdentifier(c) ? c : null;
  };
  const isLibObj = (id: ts.Identifier | null) => {
    if (!id) return false;
    const s = symOf(id);
    return Boolean(s && (T.has(s) || T.has(realSym(s) as ts.Symbol)));
  };

  // ── Dependence on parameters (value positions only) ─────────────────────
  type Dep = string; // "<paramIndex>" or "<paramIndex>:read"
  const paramIndex = (f: Fn) => {
    const m = new Map<ts.Symbol, number>();
    f.node.parameters.forEach((p, i) => {
      const collect = (b: ts.BindingName) => {
        if (ts.isIdentifier(b)) {
          const s = symOf(b);
          if (s) m.set(s, i);
        } else for (const e of b.elements) if (!ts.isOmittedExpression(e)) collect(e.name);
      };
      collect(p.name);
    });
    return m;
  };
  const depCache = new Map<Fn, Map<ts.Symbol, Set<Dep>>>();
  const depsOfFn = (f: Fn) => {
    let d = depCache.get(f);
    if (d) return d;
    d = new Map();
    for (const [s, i] of paramIndex(f)) d.set(s, new Set([String(i)]));
    depCache.set(f, d);
    const evs = events.filter((e) => e.fn === f);
    for (let changed = true; changed; ) {
      changed = false;
      for (const ev of evs) {
        const add = exprDeps(f, ev.rhs);
        const cur = d.get(ev.lhs) ?? new Set();
        const before = cur.size;
        for (const x of add) cur.add(x);
        d.set(ev.lhs, cur);
        if (cur.size !== before) changed = true;
      }
    }
    return d;
  };
  const isFileRead = (c: ts.CallExpression) => {
    const e = c.expression;
    const nm = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : "";
    return /^readFile(Sync)?$/.test(nm);
  };
  function exprDeps(f: Fn, e: ts.Node): Set<Dep> {
    const d = depCache.get(f) ?? depsOfFn(f);
    const out = new Set<Dep>();
    const v = (n: ts.Node, read: boolean) => {
      if (ts.isObjectLiteralExpression(n) || ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) return;
      if (ts.isTypeNode(n)) return;
      if (ts.isCallExpression(n) && isFileRead(n)) {
        n.arguments.forEach((a) => v(a, true));
        return;
      }
      if (ts.isIdentifier(n) && isRef(n)) {
        const s = symOf(n);
        for (const x of (s && d.get(s)) ?? []) out.add(read && !x.endsWith(":read") ? `${x}:read` : x);
        return;
      }
      ts.forEachChild(n, (c) => v(c, read));
    };
    v(e, false);
    return out;
  }
  // Does call node `c` (inside f) reach f's return value?
  const reachesReturn = (f: Fn, c: ts.Node) => {
    const rets = returns.get(f) ?? [];
    const within = (outer: ts.Node) => c.pos >= outer.pos && c.end <= outer.end;
    if (rets.some(within)) return true;
    const R = new Set<ts.Symbol>();
    const idsIn = (e: ts.Node) => {
      const v = (n: ts.Node) => {
        if (ts.isIdentifier(n) && isRef(n)) {
          const s = symOf(n);
          if (s) R.add(s);
        }
        ts.forEachChild(n, v);
      };
      v(e);
    };
    rets.forEach(idsIn);
    const evs = events.filter((e) => e.fn === f);
    for (let changed = true; changed; ) {
      changed = false;
      for (const ev of evs) {
        if (R.has(ev.lhs)) {
          const n = R.size;
          idsIn(ev.rhs);
          if (R.size !== n) changed = true;
        }
      }
    }
    return evs.some((ev) => R.has(ev.lhs) && within(ev.rhs));
  };

  // ── R4 Callbacks handed to the library ─────────────────────────────────
  const callbacks = new Set<Fn>();
  const markCb = (e: ts.Expression) => {
    let x: ts.Node = e;
    while (ts.isParenthesizedExpression(x)) x = x.expression;
    if (isFnLike(x)) {
      const f = fnByNode.get(x);
      if (f) callbacks.add(f);
    } else if (ts.isIdentifier(x)) {
      const s = realSym(symOf(x));
      const f = (s && fnBySym.get(s)) || fnBySym.get(symOf(x) as ts.Symbol);
      if (f) callbacks.add(f);
    }
  };

  // ── R2/R3 Library calls and sinks ──────────────────────────────────────
  type Sink = { fn: Fn; param: number; read: boolean; call: ts.CallExpression };
  const sinks: Sink[] = [];
  let libCallSites = 0;
  for (const sf of sfs) {
    const visit = (n: ts.Node) => {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && (ts.isPropertyAccessExpression(n.left) || ts.isElementAccessExpression(n.left)) && isLibObj(rootOf(n.left))) {
        markCb(n.right);
      }
      if (ts.isCallExpression(n) && isLibObj(rootOf(n.expression))) {
        libCallSites += 1;
        n.arguments.forEach(markCb);
        const f = enclosing(n);
        if (f) {
          const deps = new Set<Dep>();
          for (const a of n.arguments) for (const x of exprDeps(f, a)) deps.add(x);
          if (deps.size && reachesReturn(f, n)) {
            for (const x of deps) sinks.push({ fn: f, param: Number(x.split(":")[0]), read: x.endsWith(":read"), call: n });
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }

  // ── Exports ────────────────────────────────────────────────────────────
  const exportNameOf = new Map<Fn, string>();
  const moduleKind = new Map<ts.SourceFile, "esm" | "cjs">();
  for (const sf of sfs) {
    const esm = sf.statements.some((s) => ts.isImportDeclaration(s) || ts.isExportDeclaration(s) || ts.isExportAssignment(s) || (ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)));
    moduleKind.set(sf, esm || /\.(mjs|mts|ts|tsx)$/.test(sf.fileName) ? "esm" : "cjs");
    const ms = symOf(sf);
    if (!ms) continue;
    let exps: ts.Symbol[] = [];
    try {
      exps = checker.getExportsOfModule(ms);
    } catch {
      /* ignore */
    }
    for (const e of exps) {
      let s: ts.Symbol | undefined = e;
      try {
        if (s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
      } catch {
        /* ignore */
      }
      let f = s ? fnBySym.get(s) : undefined;
      const decl = s?.valueDeclaration ?? e.valueDeclaration;
      if (!f && decl) {
        // export default <fn>  |  module.exports = <fn>
        const node = ts.isExportAssignment(decl) ? decl.expression : ts.isBinaryExpression(decl) ? decl.right : decl;
        f = fnByNode.get(node) ?? (ts.isIdentifier(node) ? fnBySym.get(symOf(node) as ts.Symbol) : undefined);
        if (!f && ts.isPropertyAccessExpression(decl) && ts.isBinaryExpression(decl.parent)) f = fnByNode.get(decl.parent.right);
      }
      if (f && !exportNameOf.has(f)) exportNameOf.set(f, e.escapedName === "export=" ? "module.exports" : String(e.escapedName));
    }
  }

  // ── R5 Lift through callers ────────────────────────────────────────────
  type Cand = { fn: Fn; param: number; read: boolean };
  const callSitesOf = new Map<Fn, ts.CallExpression[]>();
  for (const sf of sfs) {
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const e = n.expression;
        const id = ts.isIdentifier(e) ? e : ts.isPropertyAccessExpression(e) ? e.name : null;
        if (id) {
          const s = symOf(id);
          const f = (s && fnBySym.get(s)) || (s && fnBySym.get(realSym(s) as ts.Symbol));
          if (f) callSitesOf.set(f, [...(callSitesOf.get(f) ?? []), n]);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  const lift = (c: Cand): Cand[] => {
    const out: Cand[] = [];
    for (const call of callSitesOf.get(c.fn) ?? []) {
      const g = enclosing(call);
      if (!g || g === c.fn || callbacks.has(g)) continue;
      const a = call.arguments[c.param];
      if (!a) continue;
      if (!reachesReturn(g, call)) continue;
      for (const x of exprDeps(g, a)) out.push({ fn: g, param: Number(x.split(":")[0]), read: c.read || x.endsWith(":read") });
    }
    return out;
  };

  // ── R6 choose per chain ────────────────────────────────────────────────
  const entries = new Map<string, EntryPoint>();
  const seenSink = new Set<string>();
  for (const s of sinks) {
    if (callbacks.has(s.fn)) continue;
    const key0 = `${s.fn.id}|${s.param}`;
    if (seenSink.has(key0)) continue;
    seenSink.add(key0);
    // BFS upward, keeping each chain
    const chains: Cand[][] = [[{ fn: s.fn, param: s.param, read: s.read }]];
    const done: Cand[][] = [];
    const visited = new Set<string>([key0]);
    while (chains.length) {
      const ch = chains.shift() as Cand[];
      const ups = lift(ch[ch.length - 1]).filter((u) => !visited.has(`${u.fn.id}|${u.param}`));
      if (!ups.length || ch.length > 8) done.push(ch);
      for (const u of ups) {
        visited.add(`${u.fn.id}|${u.param}`);
        chains.push([...ch, u]);
      }
    }
    for (const ch of done) {
      const pick = ch.find((c) => exportNameOf.has(c.fn)) ?? (ch[0].fn.topLevel ? ch[0] : null);
      if (!pick) continue;
      const p = pick.fn.node.parameters[pick.param];
      const line = s.fn.sf.getLineAndCharacterOfPosition(s.call.getStart(s.fn.sf)).line + 1;
      const ep: EntryPoint = {
        file: rel(pick.fn.sf.fileName),
        name: pick.fn.name,
        exportName: exportNameOf.get(pick.fn) ?? null,
        module: moduleKind.get(pick.fn.sf) ?? "esm",
        inputParam: pick.param,
        paramName: p ? p.name.getText(pick.fn.sf) : `#${pick.param}`,
        paramCount: pick.fn.node.parameters.length,
        inputKind: pick.read ? "path" : "text",
        libCall: { file: rel(s.fn.sf.fileName), line, text: s.call.getText(s.fn.sf).replace(/\s+/g, " ").slice(0, 80) },
        chain: ch.map((c) => `${c.fn.id}(${c.param})`),
        outerCandidates: ch.slice(ch.indexOf(pick) + 1).map((c) => `${c.fn.id}${exportNameOf.has(c.fn) ? " [exported]" : ""}`),
        libArgs: [],
      };
      ep.libArgs = (libParams.get(pick.fn) ?? []).map((param) => {
        const facs = fns.filter((f) => f.symbol && T.has(f.symbol) && f.node.parameters.length === 0 && exportNameOf.has(f));
        const fac = facs.find((f) => f.sf === pick.fn.sf) ?? (facs.length === 1 ? facs[0] : undefined);
        return { param, factory: fac ? { file: rel(fac.sf.fileName), exportName: exportNameOf.get(fac) as string, module: moduleKind.get(fac.sf) ?? "esm" } : null };
      });
      const k = `${ep.file}#${ep.name}|${ep.inputParam}`;
      if (!entries.has(k)) entries.set(k, ep);
    }
  }

  return {
    projectDir,
    library,
    filesAnalysed: sfs.length,
    libImportFiles: [...libImportFiles].sort(),
    unsupportedFiles,
    libCallSites,
    sinks: seenSink.size,
    callbacksExcluded: callbacks.size,
    entries: [...entries.values()],
  };
}
