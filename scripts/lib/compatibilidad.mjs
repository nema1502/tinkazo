import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { parseSync } from "vite";

// Safari, Chrome/Edge, Firefox. Se registran incluso los usos admitidos por todos
// los pisos actuales (replaceAll y :not con lista). Ver docs/architecture.md.
const support = {
  "Object.hasOwn": [15.4, 93, 92], ".at": [15.4, 92, 90], replaceAll: [13.1, 85, 77],
  "AbortSignal.timeout": [16, 103, 100], lookbehind: [16.4, 62, 78], ":not(lista)": [9, 88, 84],
};
function floor(page, phase) {
  if (page === "participar.html" && phase !== "pago") return [15, 91, 90];
  return /^(index|verificar|vivo)\.html$/.test(page) ? [16.4, 93, 92] : [15.4, 93, 92];
}

function literal(n) {
  if (n?.type === "Literal") return n.value;
  if (n?.type === "TemplateLiteral" && !n.expressions.length) return n.quasis[0].value.cooked;
}
const key = (n) => n?.computed ? literal(n.property) : n?.property?.type === "Identifier" ? n.property.name : undefined;
const text = (n) => n?.type === "TemplateLiteral" ? n.quasis.map(q => q.value.cooked).join("_") : literal(n);
const method = (obj, name) => {
  if (name === "at" || name === "replaceAll") return name === "at" ? ".at" : name;
  const receiver = ["globalThis", "window", "self"].includes(obj?.object?.name) ? key(obj) : obj?.name;
  if (name === "hasOwn" && receiver === "Object") return "Object.hasOwn";
  if (name === "timeout" && receiver === "AbortSignal") return "AbortSignal.timeout";
};

// Huella del subárbol, sin posiciones, formato ni nombres locales que cambian al
// minificar. Conserva propiedades, operadores, literales y relación entre variables.
function fingerprint(node) {
  const names = new Map();
  function normalize(n, property = false) {
    if (!n || typeof n !== "object") return n;
    if (Array.isArray(n)) return n.map(v => normalize(v));
    if (n.type === "Identifier" && !property) {
      if (!names.has(n.name)) names.set(n.name, names.size);
      return ["id", names.get(n.name)];
    }
    return Object.fromEntries(Object.entries(n).filter(([k]) => !["start", "end", "raw"].includes(k))
      .map(([k, v]) => [k, normalize(v, !n.computed && ["property", "key"].includes(k))]));
  }
  return createHash("sha256").update(JSON.stringify(normalize(node), (_, v) => typeof v === "bigint" ? `${v}n` : v)).digest("hex").slice(0, 16);
}

// En una lista solo cuenta la coma a la profundidad de :not, no la de
// :is(...), un atributo entre comillas ni un comentario o texto de content.
export function hasList(css) {
  const stack = [];
  for (const [token] of css.matchAll(/\/\*[^]*?\*\/|\\.|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|:not\(|[(),]/gi)) {
    if (token === ")") stack.pop();
    else if (token === "(" || token.toLowerCase() === ":not(") stack.push(token !== "(");
    else if (token === "," && stack.at(-1)) return true;
  }
  return false;
}

function guarded(node, call, parents) {
  const same = n => n?.type === "MemberExpression" && key(n) === key(node) &&
    n.object.type === "Identifier" && n.object.name === node.object.name;
  function proves(n) {
    if (same(n)) return true;
    if (n.operator === "&&") return proves(n.left) || proves(n.right);
    if (["==", "==="].includes(n.operator)) return [n.left, n.right].some((v, i) =>
      v.operator === "typeof" && same(v.argument) && literal(i ? n.left : n.right) === "function");
    return false;
  }
  if (call?.optional) return true;
  let child = node;
  for (let i = parents.length - 1; i >= 0; child = parents[i--]) {
    const p = parents[i];
    if (p.type.includes("Function")) break;
    if (p.consequent === child && p.test && proves(p.test)) return true;
    if (p.operator === "&&" && p.right === child && proves(p.left)) return true;
  }
  return false;
}

// Solo una instalación síncrona e incondicional antes del primer módulo cuenta.
// Un import estático evalúa sus dependencias antes del cuerpo, aunque esté al final.
function installs(n) {
  if (n?.type === "ExpressionStatement") return installs(n.expression);
  if (n?.type === "AssignmentExpression" && ["=", "||=", "??="].includes(n.operator) &&
      n.left.object?.name === "Object" && key(n.left) === "hasOwn") return ["ArrowFunctionExpression", "FunctionExpression"].includes(n.right.type);
  if (n?.type === "IfStatement" && n.test.operator === "!" && key(n.test.argument) === "hasOwn" &&
      n.test.argument.object.name === "Object") return installs(n.consequent);
  if (n?.type === "BlockStatement") return installs(n.body[0]);
  if (n?.type !== "CallExpression") return false;
  const fn = n.callee;
  if (["ArrowFunctionExpression", "FunctionExpression"].includes(fn.type) && !fn.async && !fn.generator) return installs(fn.body);
  const [target, name, descriptor] = n.arguments;
  return key(n.callee) === "defineProperty" && n.callee.object.name === "Object" && target?.name === "Object" &&
    literal(name) === "hasOwn" && descriptor?.properties?.some(p => p.key?.name === "value" &&
      ["ArrowFunctionExpression", "FunctionExpression"].includes(p.value.type));
}

export function analyze(source, file) {
  const edges = [], uses = [], parents = [];
  const report = (feature, node, context = node) => uses.push({ feature, offset: node.start, fingerprint: fingerprint(context) });
  if (file.endsWith(".css")) {
    if (hasList(source)) report(":not(lista)", { start: 0 });
    return { edges, uses };
  }
  const { program, errors } = parseSync("chunk.js", source, { preserveParens: false });
  if (errors.length) throw Error(`${file}: ${errors[0].message}`);
  const scopes = [];
  function resolve(obj) {
    if (obj?.type !== "Identifier") return obj;
    return scopes.findLast(s => s.has(obj.name))?.get(obj.name) ?? obj;
  }
  function visit(n) {
    const scope = n.type === "Program" || n.type === "BlockStatement" || n.type.includes("Function");
    if (scope) scopes.push(new Map((n.params ?? []).map(p => [p.name, p])));
    if (n.type === "VariableDeclarator" && n.id.type === "Identifier") {
      const value = resolve(n.init);
      scopes.at(-1).set(n.id.name, ["Object", "AbortSignal"].includes(value?.name) ? value : n.id);
    }
    if (n.type === "CallExpression" && (n.callee.name === "importScripts" || key(n.callee) === "importScripts")) {
      for (const arg of n.arguments) {
        const path = literal(arg);
        if (typeof path === "string") edges.push({ path, worker: true });
      }
    }
    const parent = parents.at(-1);
    if (n.type === "ImportDeclaration" || n.type.startsWith("Export") && n.source || n.type === "ImportExpression") {
      const path = literal(n.source);
      // En wallet-pollar la importación diferida del SDK para decodificar la
      // transacción es de firma. No se relaja la entrada ni el cliente de Google.
      const payment = /\/wallet-pollar-/.test(file) && parents.some(p => p.id?.type === "ObjectPattern" &&
        p.id.properties.some(k => k.key?.name === "TransactionBuilder"));
      if (typeof path === "string") edges.push({ path, lazy: n.type === "ImportExpression", payment });
    }
    if (n.type === "NewExpression" && ["Worker", "SharedWorker"].includes(n.callee.name)) {
      const arg = n.arguments[0];
      const url = arg?.callee?.name === "URL";
      const path = literal(url ? arg.arguments[0] : arg);
      if (typeof path === "string") edges.push({ path, worker: true, documentRelative: !url });
    }
    if (n.type === "ArrayExpression" && parents.some(p => p.id?.name === "__vite__mapDeps")) {
      for (const el of n.elements) {
        const path = literal(el);
        if (/\.(?:css|m?js)$/.test(path)) edges.push({ path: `/${path}`, lazy: true, preload: true });
      }
    }
    if (n.type === "MemberExpression") {
      // Ray.at de Three y otros métodos propios declarados en la misma clase.
      const own = key(n) === "at" && n.object.type === "ThisExpression" && parents.findLast(p => p.type === "ClassBody")
        ?.body.some(m => m.type === "MethodDefinition" && m.key.name === "at");
      const feature = !own && method(resolve(n.object), key(n));
      const sequence = parent.type === "SequenceExpression" && parent.expressions.at(-1) === n;
      const call = parent.callee === n ? parent : sequence && parents.at(-2)?.callee === parent ? parents.at(-2) : null;
      // Un campo como e.at puede ser una hora. Solo inferir la referencia si el receptor es conocido.
      const callback = (feature === "Object.hasOwn" || feature === "AbortSignal.timeout") && parent.arguments?.includes(n);
      const alias = callback || parent.init === n || parent.right === n && parent.operator === "=" || ["call", "apply", "bind"].includes(key(parent));
      if (feature && (call || alias) && !guarded(n, call, parents)) {
        const outer = parents.at(-2);
        const includeContext = call ? outer.type !== "ExpressionStatement" : outer?.callee === parent;
        report(feature, n, includeContext ? outer : parent);
      }
    }
    if (n.type === "VariableDeclarator" && n.id.type === "ObjectPattern") {
      for (const p of n.id.properties) {
        const feature = method(resolve(n.init), p.key?.name ?? literal(p.key));
        if (feature) report(feature, p);
      }
    }
    if (n.regex || (n.type === "CallExpression" || n.type === "NewExpression") && n.callee.name === "RegExp") {
      const pattern = n.regex?.pattern ?? text(n.arguments[0]);
      if (typeof pattern === "string" && /\(\?<[=!]/.test(pattern.replace(/\\.|\[(?:\\.|[^\]\\])*\]/g, "_"))) report("lookbehind", n);
    }
    if (n.type === "CallExpression" && ["querySelector", "querySelectorAll", "matches", "closest"].includes(key(n.callee))) {
      const selector = text(n.arguments[0]);
      if (typeof selector === "string" && hasList(selector)) report(":not(lista)", n);
    }
    parents.push(n);
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) { for (const item of v) if (item?.type) visit(item); }
      else if (v?.type) visit(v);
    }
    parents.pop();
    if (scope) scopes.pop();
  }
  visit(program);
  return { edges, uses, provision: installs(program.body.find(s => !s.directive)) };
}

export function audit(paths, read, shared = new Map()) {
  const cache = new Map(), rows = [];
  const pages = paths.filter(p => p.endsWith(".html"));
  if (!pages.length) throw Error("No hay páginas HTML en el armado");
  for (const page of pages) {
    const seen = new Set(), lazy = [], payments = [], preload = [];
    let installed = false, started = false;
    // Primero la entrada, luego el uso ordinario, por último los pagos. Un
    // trozo compartido siempre se comprueba contra el camino más exigente.
    function get(file) {
      if (!cache.has(file)) {
        // Entre armados se reutiliza el análisis, nunca la fase ni la decisión de compatibilidad.
        const source = read(file);
        const id = file + ":" + createHash("sha256").update(source).digest("hex");
        if (!shared.has(id)) shared.set(id, analyze(source, file));
        cache.set(file, shared.get(id));
      }
      return cache.get(file);
    }
    function local(path, file) {
      const url = new URL(path, `https://local.invalid/${file}`);
      if (url.origin === "https://local.invalid") return url.pathname.slice(1);
    }
    function follow(file, phase, inline) {
      const inWorker = phase === "hilo";
      const id = inWorker ? "hilo:" + file : file;
      if (!inline && seen.has(id)) return;
      if (!inline) seen.add(id);
      const chunk = inline ?? get(file);
      for (const use of chunk.uses) {
        if (!inWorker && installed && use.feature === "Object.hasOwn") continue;
        if (support[use.feature].some((min, i) => min > floor(page, phase)[i])) rows.push({ page, file, phase, ...use });
      }
      for (const edge of chunk.edges) {
        const dep = local(edge.path, edge.documentRelative ? page : file);
        if (!dep) continue;
        if (edge.worker || inWorker) follow(dep, "hilo");
        else if (edge.preload) preload.push(dep);
        else if (!edge.lazy) follow(dep, phase);
        else if (phase === "pago" || page === "participar.html" && (edge.payment ||
          /\/(?:pago-con-saldo|pagos-red|cofirma-regla|pagos-regla|mandar-usdc|retiro)-/.test(dep))) payments.push(dep);
        else lazy.push(dep);
      }
    }
    const doc = JSDOM.fragment(read(page));
    for (const tag of doc.querySelectorAll("script, style, link[rel=modulepreload], link[rel=stylesheet]")) {
      if (tag.localName === "script" && !["", "module", "text/javascript", "application/javascript"].includes(tag.type)) continue;
      const ref = tag.getAttribute("src") || tag.getAttribute("href");
      if (tag.type === "module" || tag.hasAttribute("async") || tag.hasAttribute("defer")) started = true;
      if (ref) {
        const file = local(ref, page);
        if (!file) continue;
        follow(file, "entrada");
        if (!started && tag.localName === "script" && get(file).provision) installed = true;
      }
      else if (tag.textContent) {
        const inline = analyze(tag.textContent, tag.localName === "style" ? "inline.css" : page);
        follow(page, "entrada", inline);
        if (inline.provision && !started) installed = true;
      }
    }
    // La tabla de Vite puede traer estilos u otros archivos sin import propio.
    let i = 0, j = 0, k = 0;
    while (i < lazy.length || j < payments.length || k < preload.length) {
      if (i < lazy.length) follow(lazy[i++], "diferido");
      else if (j < payments.length) follow(payments[j++], "pago");
      else follow(preload[k++], "diferido");
    }
  }
  return rows;
}

export function classify(rows, known) {
  const remaining = new Map(known.map(([page, phase, feature, fingerprint, count]) => [[page, phase, feature, fingerprint].join(), count]));
  return rows.map(row => {
    const id = [row.page, row.phase, row.feature, row.fingerprint].join();
    const count = remaining.get(id) ?? 0;
    remaining.set(id, count - 1);
    return { ...row, pending: count > 0 };
  });
}
