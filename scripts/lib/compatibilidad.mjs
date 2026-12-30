import { createHash } from "node:crypto";
import { createContext, runInContext } from "node:vm";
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

// Una lista o un texto a la vista. De cualquier otra cosa, `.at` puede ser un campo con una hora.
const isList = n => n?.type === "ArrayExpression" || typeof text(n) === "string" || key(n) === "prototype";

// Los nombres que declara un parámetro o una variable, también al desarmar un objeto o una lista.
function names(n) {
  if (n?.type === "Identifier") return [n];
  if (n?.type === "ObjectPattern") return n.properties.flatMap(p => names(p.value ?? p.argument));
  if (n?.type === "ArrayPattern") return n.elements.flatMap(names);
  return n ? names(n.left ?? n.argument) : [];
}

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
    if (n.operator === "in") return literal(n.left) === key(node) && n.right.type === "Identifier" && n.right.name === node.object.name;
    if (["==", "==="].includes(n.operator)) return [n.left, n.right].some((v, i) =>
      v.operator === "typeof" && same(v.argument) && literal(i ? n.left : n.right) === "function");
    return false;
  }
  // La condición dice que falta: si no se cumple, el método está.
  function denies(n) {
    if (n.operator === "!") return proves(n.argument);
    if (n.operator === "||") return denies(n.left) || denies(n.right);
    return ["!=", "!=="].includes(n.operator) && proves({ ...n, operator: "===" });
  }
  const leaves = n => ["ReturnStatement", "ThrowStatement"].includes((n.type === "BlockStatement" ? n.body.at(-1) : n)?.type);
  if (call?.optional) return true;
  let child = node;
  for (let i = parents.length - 1; i >= 0; child = parents[i--]) {
    const p = parents[i];
    if (p.type.includes("Function")) break;
    if (p.consequent === child && p.test && proves(p.test)) return true;
    if (p.alternate === child && p.test && denies(p.test)) return true;
    if (p.operator === "&&" && p.right === child && proves(p.left)) return true;
    if (p.operator === "||" && p.right === child && denies(p.left)) return true;
    // Una salida temprana en el mismo bloque: lo que sigue corre solo si el método está.
    if (Array.isArray(p.body) && p.body.slice(0, p.body.indexOf(child)).some(n => n.type === "IfStatement" && denies(n.test) && leaves(n.consequent))) return true;
  }
  return false;
}

// Si la referencia misma llega a otro lado: a un objeto, a un return, a un argumento. Preguntar si el método está, escribirlo
// o ponerle un reemplazo detrás de || no la entrega.
function handedOver(node, parents) {
  let child = node;
  for (let i = parents.length - 1; i >= 0; child = parents[i--]) {
    const p = parents[i];
    if (p.type === "UnaryExpression" || p.type === "BinaryExpression" || p.type === "ExpressionStatement") return false;
    if (p.test === child || p.left === child || p.optional && (p.object === child || p.callee === child)) return false;
    if (p.type === "SequenceExpression" && p.expressions.at(-1) !== child) return false;
    if (!["LogicalExpression", "ConditionalExpression", "SequenceExpression", "ChainExpression"].includes(p.type)) return true;
  }
  return false;
}

// Qué métodos deja puestos este código en un navegador que no los trae. Se corre de verdad, en un mundo
// aparte y sin página: así vale cualquier forma de escribirlo. El vigía los pone antes de tocar el
// documento, y ahí se corta. Uno que los pusiera después de leer la página no contaría.
export function provides(source) {
  const world = createContext({});
  runInContext(`delete Object.hasOwn;
    for (const C of [Array, String, Object.getPrototypeOf(Uint8Array)]) delete C.prototype.at;
    globalThis.window = globalThis.self = globalThis;`, world);
  try { runInContext(source, world, { timeout: 1000 }); } catch { /* le falta la página */ }
  const has = check => runInContext(check, world);
  return [
    ...has('typeof Object.hasOwn === "function"') ? ["Object.hasOwn"] : [],
    ...has('[Array, String, Uint8Array].every(C => typeof C.prototype.at === "function")') ? [".at"] : [],
  ];
}

export function analyze(source, file) {
  const edges = [], uses = [], parents = [];
  // `inside` es la función donde está el uso: ahí se busca de quién es el código. Afuera de una, no se sabe.
  const report = (feature, node, context = node) => {
    const fn = parents.findLast(p => p.type.includes("Function"));
    const use = { feature, offset: node.start, fingerprint: fingerprint(context), inside: fn ? source.slice(fn.start, fn.end) : "" };
    uses.push(use);
    return use;
  };
  if (file.endsWith(".css")) {
    if (hasList(source)) report(":not(lista)", { start: 0 });
    return { edges, uses };
  }
  const { program, errors } = parseSync("chunk.js", source, { preserveParens: false });
  if (errors.length) throw Error(`${file}: ${errors[0].message}`);
  // Cada ámbito guarda sus nombres y cuál lo contiene (`up`). `saved` son los `.at` guardados en una variable y `called`,
  // las variables que se llaman: se cruzan al final, porque una función puede llamar lo que se declara más abajo.
  const scopes = [], saved = [], called = [];
  function owner(name, scope = scopes.at(-1)) {
    while (scope && !scope.has(name)) scope = scope.up;
    return scope;
  }
  function resolve(obj) {
    if (obj?.type !== "Identifier") return obj;
    return owner(obj.name)?.get(obj.name) ?? obj;
  }
  // Un `.at` que se guarda es el método si sale de una lista a la vista. Si no, depende de que después se llame.
  function save(feature, from, target, node, context) {
    if (feature === ".at" && !isList(from) && target?.type !== "Identifier") return;
    const use = report(feature, node, context);
    if (feature === ".at" && !isList(from)) saved.push({ name: target.name, scope: scopes.at(-1), use });
  }
  function visit(n) {
    if (/^(?:Function|Class)Declaration$/.test(n.type) && n.id) scopes.at(-1).set(n.id.name, n.id);
    const scope = n.type === "Program" || n.type === "BlockStatement" || n.type.includes("Function") || /^(?:For|Catch)/.test(n.type);
    if (scope) {
      const own = [...n.type === "FunctionExpression" ? names(n.id) : [], ...(n.params ?? [n.param]).flatMap(names)];
      scopes.push(Object.assign(new Map(own.map(p => [p.name, p])), { up: scopes.at(-1), whole: n.type === "Program" || n.type.includes("Function") }));
    }
    if (n.type === "VariableDeclarator") {
      const value = n.id.type === "Identifier" && resolve(n.init);
      const home = parents.at(-1).kind === "var" ? scopes.findLast(s => s.whole) : scopes.at(-1);
      for (const id of names(n.id)) home.set(id.name, ["Object", "AbortSignal"].includes(value?.name) ? value : id);
    }
    if (n.type === "CallExpression") {
      const fn = ["call", "apply", "bind"].includes(key(n.callee)) ? n.callee.object : n.callee;
      if (fn.type === "Identifier") called.push({ name: fn.name, scope: scopes.at(-1) });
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
      const target = parent.init === n ? parent.id : parent.right === n && parent.operator === "=" ? parent.left : null;
      const alias = feature === "Object.hasOwn" || feature === "AbortSignal.timeout" ? handedOver(n, parents)
        : ["call", "apply", "bind"].includes(key(parent));
      if (feature && target && !guarded(n, call, parents)) save(feature, n.object, target, n, parent);
      else if (feature && (call || alias) && !guarded(n, call, parents)) {
        const outer = parents.at(-2);
        const includeContext = call ? outer.type !== "ExpressionStatement" : outer?.callee === parent;
        report(feature, n, includeContext ? outer : parent);
      }
    }
    if (n.type === "VariableDeclarator" && n.id.type === "ObjectPattern") {
      for (const p of n.id.properties) {
        const feature = method(resolve(n.init), p.key?.name ?? literal(p.key));
        if (feature) save(feature, n.init, names(p.value)[0], p);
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
  const calls = new Map();
  for (const { name, scope } of called) {
    const home = owner(name, scope);
    if (!calls.has(home)) calls.set(home, new Set());
    calls.get(home).add(name);
  }
  const data = new Set(saved.filter(({ name, scope }) => !calls.get(owner(name, scope))?.has(name)).map(s => s.use));
  // Una orden suelta del cuerpo del módulo, que corre entera por su cuenta (`src/metodos-que-faltan.ts`).
  const supplied = program.body.filter(s => /^(?:Expression|If|For|ForOf|Block)Statement$/.test(s.type) && /hasOwn/.test(source.slice(s.start, s.end)))
    .flatMap(s => provides(source.slice(s.start, s.end)));
  return { edges, uses: uses.filter(use => !data.has(use)), supplied };
}

export function audit(paths, read, shared = new Map()) {
  const cache = new Map(), rows = [];
  const pages = paths.filter(p => p.endsWith(".html"));
  if (!pages.length) throw Error("No hay páginas HTML en el armado");
  for (const page of pages) {
    const seen = new Set(), lazy = [], payments = [], preload = [];
    // `installed` está desde antes del primer módulo. `later` lo deja un módulo de la entrada: llega tarde para lo que
    // baja con ella, y a tiempo para todo lo que se pide después.
    const installed = new Set(), later = new Set();
    let started = false;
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
        if (!inWorker && (installed.has(use.feature) || phase !== "entrada" && later.has(use.feature))) continue;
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
    // Lo que corre al abrir: el módulo de la página y lo que importa. Un trozo que solo se precarga no corre.
    const ran = new Set();
    function runs(file, inline) {
      if (!inline && ran.has(file)) return;
      if (!inline) ran.add(file);
      const chunk = inline ?? get(file);
      for (const feature of chunk.supplied) later.add(feature);
      for (const edge of chunk.edges) {
        const dep = !edge.lazy && !edge.worker && local(edge.path, file);
        if (dep) runs(dep);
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
        if (tag.type === "module") runs(file);
        if (!started && tag.localName === "script") for (const feature of provides(read(file))) installed.add(feature);
      }
      else if (tag.textContent) {
        const inline = analyze(tag.textContent, tag.localName === "style" ? "inline.css" : page);
        follow(page, "entrada", inline);
        if (tag.type === "module") runs(page, inline);
        if (!started && tag.localName === "script") for (const feature of provides(tag.textContent)) installed.add(feature);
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

// Un pendiente es una causa conocida, no una cuenta: el mismo código de una librería puede aparecer en otra página
// o partirse en otro trozo sin que nada empeore. Lo nuestro se arregla y no se anota: la huella no guarda los nombres,
// así que una línea corta nuestra puede tener la misma. Por eso `marks`, textos que solo trae la función de la librería.
export function classify(rows, known) {
  return rows.map(row => ({ ...row, pending: known.some(k => k.feature === row.feature && k.fingerprints.includes(row.fingerprint) &&
    k.marks?.length > 0 && k.marks.every(mark => row.inside.includes(mark)) && row.phase !== "entrada") }));
}
