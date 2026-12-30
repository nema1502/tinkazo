import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { minifySync, transformWithOxc } from "vite";
import { expect, it } from "vitest";
import { analyze, audit, classify, provides } from "./compatibilidad.mjs";
import { known } from "./compatibilidad-pendientes.mjs";

const entry = '<script type="module" src="/assets/app.js"></script>';
const inspect = (code, files = {}, html = entry) => {
  const site = { "participar.html": html, "assets/app.js": code, ...files };
  return audit(Object.keys(site), (path) => site[path]);
};
const features = (rows) => rows.map((x) => x.feature).sort();

it("sigue reexportaciones, ciclos, juegos y dependencias de Vite una vez por página", () => {
  const rows = inspect(`export * from './lib.js'`, {
    "index.html": entry,
    "assets/lib.js": `import './app.js'; const __vite__mapDeps=(i,d=['assets/audio.js'])=>d[i];
      preload(()=>import(\`./juego.js\`),__vite__mapDeps([0]))`,
    "assets/audio.js": 'AbortSignal["timeout"](100)',
    "assets/juego.js": "xs.at(-1)",
    "assets/aislado.js": "AbortSignal.timeout(1)",
  });
  expect(features(rows)).toEqual([".at", "AbortSignal.timeout", "AbortSignal.timeout"]);
  expect(rows).toContainEqual(expect.objectContaining({ page: "index.html", file: "assets/audio.js", phase: "diferido" }));
});

it("distingue el pago de la entrada y de un toque ordinario", () => {
  const rows = inspect(`import('./pago-con-saldo-12345678.js'); import('./otro.js')`, {
    "assets/pago-con-saldo-12345678.js": `import './sdk.js'; AbortSignal.timeout(1)`,
    "assets/sdk.js": `Object.hasOwn(e,k)`,
    "assets/otro.js": `const {hasOwn:h}=Object; h(e,k)`,
  });
  expect(rows.map((x) => x.phase).sort()).toEqual(["diferido", "pago"]);
});

it("una prueba de disponibilidad solo cubre su rama y su método", () => {
  expect(features(inspect(`if(typeof AbortSignal.timeout===\`function\`) returnSignal(AbortSignal.timeout(ms));
    if(Object.hasOwn) Object.hasOwn(x,k); s.at?.(1); if(ok) xs.at(-1); AbortSignal.timeout(ms)`)))
    .toEqual([".at", "AbortSignal.timeout"]);
});

it("preguntar con in cuenta como respaldo, solo del mismo método y el mismo objeto", () => {
  expect(inspect(`const s = "timeout" in AbortSignal ? AbortSignal.timeout(ms) : undefined; if("hasOwn" in Object && x) Object.hasOwn(x,k);
    "timeout" in AbortSignal && AbortSignal.timeout(ms)`)).toEqual([]);
  expect(features(inspect(`if("any" in AbortSignal) AbortSignal.timeout(ms); if("timeout" in otro) AbortSignal.timeout(ms);
    if(!("timeout" in AbortSignal)) AbortSignal.timeout(ms); "timeout" in AbortSignal ? 0 : AbortSignal.timeout(ms)`)))
    .toEqual(Array(4).fill("AbortSignal.timeout"));
});

it("una salida temprana o una condición negada también son respaldo, solo para lo que viene después", () => {
  expect(inspect(`function a(x,k){ if(!Object.hasOwn) return propio(x,k); return Object.hasOwn(x,k) }
    function b(ms){ if(typeof AbortSignal.timeout !== "function"){ avisar(); throw new Error("falta") } const s = AbortSignal.timeout(ms); return s }
    const c = !("timeout" in AbortSignal) ? undefined : AbortSignal.timeout(ms);
    if(!Object.hasOwn || !x) propio(x,k); else Object.hasOwn(x,k); !Object.hasOwn || Object.hasOwn(x,k)`)).toEqual([]);
  // Sin salir, saliendo por otra cosa, con el uso antes, en la rama equivocada, con las dos condiciones a la vez o en otra función.
  expect(features(inspect(`function a(x,k){ if(!Object.hasOwn) avisar(); return Object.hasOwn(x,k) }
    function b(x,k){ if(!x) return; return Object.hasOwn(x,k) }
    function c(x,k){ const s = Object.hasOwn(x,k); if(!Object.hasOwn) return; return s }
    function d(x,k){ if(!Object.hasOwn) return Object.hasOwn(x,k) }
    if(!Object.hasOwn && !x) propio(x,k); else Object.hasOwn(x,k);
    function e(){ if(!Object.hasOwn) return } function f(x,k){ return Object.hasOwn(x,k) }`)))
    .toEqual(Array(6).fill("Object.hasOwn"));
});

it("el relleno del vigía se necesita antes de las dependencias, no en el cuerpo del módulo", () => {
  const install = `if(!Object.hasOwn) Object.defineProperty(Object,'hasOwn',{value:(x,k)=>Object.prototype.hasOwnProperty.call(x,k)})`;
  const polyfill = `<script>(()=>{${install}})()</script>`;
  const files = { "assets/dep.js": `Object['hasOwn'](x,k)` };
  expect(inspect(`import './dep.js'`, files, polyfill + entry)).toEqual([]);
  expect(features(inspect(`${install}; import './dep.js'`, files))).toEqual(["Object.hasOwn"]);
  expect(features(inspect(`import './dep.js'`, files, entry + polyfill))).toEqual(["Object.hasOwn"]);
});

it("un archivo externo debe ser síncrono y no basta con declarar un instalador", () => {
  const files = { "vigia.js": "Object.hasOwn ||= (x,k)=>Object.prototype.hasOwnProperty.call(x,k)" };
  const dep = "window.Object.hasOwn(a,b)";
  expect(inspect(dep, files, '<script src="vigia.js"></script>' + entry)).toEqual([]);
  expect(features(inspect(dep, files, '<script async src="vigia.js"></script>' + entry))).toEqual(["Object.hasOwn"]);
  expect(features(inspect(dep, {}, `<script>function install(){${files["vigia.js"]}}</script>` + entry))).toEqual(["Object.hasOwn"]);
});

it("lee patrones reales y listas de primer nivel, no ejemplos ni comas anidadas", () => {
  const code = `const ejemplo='Object.hasOwn(x,k) x.at(1) (?<! :not(a,b)'; /[(?<=]/; /(?<=a)b/;
    new RegExp(\`(?<!\${x})\`); document.querySelector(':not(:is(a,b))');
    document.querySelector(':not([x=","],b)'); s.replaceAll('a','b')`;
  expect(features(inspect(code, { "juegos.html": entry }))).toEqual(["lookbehind", "lookbehind", "lookbehind", "lookbehind"]);
});

it("registra también los métodos y selectores admitidos por los pisos de hoy", () => {
  const code = `s['replaceAll'](x,y); d.matches(':not([x=","],:is(b,c))');
    s.attr(); d.closest(':not(:is(a,b))'); const s1 = 'a:not(a,b)';`;
  expect(features(analyze(code, "x.js").uses)).toEqual([":not(lista)", "replaceAll"]);
  expect(features(analyze("@media print {a:not(.a,.b){color:red}}", "x.css").uses)).toEqual([":not(lista)"]);
  expect(analyze('/* :not(a,b) */ a:not(:is(a,b)){content:":not(c,d)"}', "x.css").uses).toEqual([]);
});

it("distingue métodos propios y conserva el piso más estricto en trozos compartidos", () => {
  const code = `class Ray { at(){} x(){this.at(1)} } class A { #at(){} x(){this.#at()} }
    import('./pago-con-saldo-12345678.js'); import('./vista.js');`;
  const rows = inspect(code, {
    "assets/pago-con-saldo-12345678.js": `import './sdk.js'`,
    "assets/vista.js": `import './sdk.js'`,
    "assets/sdk.js": `Uint8Array.prototype.at.call(x,0); (Object.hasOwn)(x,k)`,
  });
  expect(features(rows)).toEqual([".at", "Object.hasOwn"]);
  expect(rows.every(row => row.phase === "diferido")).toBe(true);
});

it("un pendiente vale por su causa, esté donde esté, y nunca en lo que corre al abrir", () => {
  const later = code => inspect(code).map(row => ({ ...row, phase: "diferido" }));
  const [old] = later('function f(x){Object.hasOwn(x,"a");x.deLaLibreria()}');
  const known = [{ feature: old.feature, fingerprints: [old.fingerprint], marks: ["deLaLibreria"] }];
  const [same, other] = later('const g=y=>{Object.hasOwn(y,"a"); Object.hasOwn(y,"b"); y.deLaLibreria()}');
  // La cantidad, la página y el trozo cambian solos: no frenan a nadie.
  const rows = [old, same, { ...same, page: "otra.html", file: "assets/otro.js" }, { ...same, phase: "pago" }];
  expect(classify(rows, known).map(x => x.pending)).toEqual([true, true, true, true]);
  // Otro uso, otro método o el mismo al abrir la página, sí.
  expect(classify([other, { ...old, feature: ".at" }, { ...old, phase: "entrada" }], known).map(x => x.pending)).toEqual([false, false, false]);
});

it("lo nuestro escrito igual que lo de una librería es nuevo: la huella sola no alcanza", () => {
  // La función de verdad, de la librería instalada, y una línea corta como la que escribiría cualquiera.
  const require = createRequire(import.meta.url);
  const sdk = createRequire(require.resolve("@stellar/stellar-sdk"));
  const library = readFileSync(sdk.resolve("feaxios"), "utf8");
  const ours = "export async function leer(o,p){ if(o.timeout) p.signal=AbortSignal.timeout(o.timeout); return fetch(o.url,p) }";
  const lazy = code => audit(["participar.html", "assets/app.js", "assets/x.js"], p => p.endsWith(".html") ? entry : p.endsWith("app.js") ? "import('./x.js')" : code);
  const fromLibrary = lazy(library), own = lazy(ours);
  expect(own).toHaveLength(1);
  expect(fromLibrary.map(x => x.fingerprint)).toContain(own[0].fingerprint);
  expect(classify(fromLibrary, known).map(x => x.pending)).toEqual(fromLibrary.map(() => true));
  expect(classify(own, known).map(x => x.pending)).toEqual([false]);
  // Un pendiente sin marcas, o un uso suelto en el módulo, no se da por conocido.
  expect(classify(fromLibrary, known.map(({ marks, ...k }) => k)).some(x => x.pending)).toBe(false);
  expect(classify(lazy("if(o.timeout) p.signal=AbortSignal.timeout(o.timeout)"), known).map(x => x.pending)).toEqual([false]);
});

const vigia = readFileSync(new URL("../../src/vigia-de-carga.js", import.meta.url), "utf8");
const { code: faltan } = await transformWithOxc(readFileSync(new URL("../../src/metodos-que-faltan.ts", import.meta.url), "utf8"), "f.ts");

it("reconoce el vigía de verdad, y que un guion que llega tarde a ponerlo no cuenta", () => {
  expect(provides(vigia)).toEqual(["Object.hasOwn"]);
  expect(provides(minifySync("vigia.js", vigia, { compress: false }).code)).toEqual(["Object.hasOwn"]);
  expect(provides(`document.title; ${vigia}`)).toEqual([]);
  expect(inspect("import './dep.js'", { "assets/dep.js": "Object.hasOwn(x,k)" }, `<script>${vigia}</script>` + entry)).toEqual([]);
});

it("lo que pone un módulo de la entrada sirve para lo que baja después, y no para lo que baja con él", () => {
  const files = { "assets/faltan.js": minifySync("f.js", faltan, { module: true }).code, "assets/panel.js": "import './sdk.js'", "assets/sdk.js": "Object.hasOwn(x,k); xs.at(-1)" };
  expect(inspect("import './faltan.js'; import('./panel.js')", files)).toEqual([]);
  expect(features(inspect("import './faltan.js'; import './sdk.js'", files))).toEqual([".at", "Object.hasOwn"]);
  // Si solo se precarga o se pide después, no corrió.
  const preload = '<link rel="modulepreload" href="/assets/faltan.js">';
  expect(features(inspect("import('./panel.js')", files, preload + entry))).toEqual([".at", "Object.hasOwn"]);
  expect(features(inspect("import('./faltan.js'); import('./panel.js')", files))).toEqual([".at", "Object.hasOwn"]);
});

it("sigue el módulo en otro hilo sin prestar el relleno de la página", () => {
  const html = '<script>Object.hasOwn ||= (x,k)=>Object.prototype.hasOwnProperty.call(x,k)</script>' + entry;
  const rows = inspect("new Worker(new URL(`/assets/hilo.js`, import.meta.url))", {
    "assets/hilo.js": "import './dep.js'",
    "assets/dep.js": "Object.hasOwn(x,k)",
  }, html);
  expect(rows).toEqual([expect.objectContaining({ feature: "Object.hasOwn", file: "assets/dep.js", phase: "hilo" })]);
});

it("no comparte decisiones ni contenido cambiado entre armados de igual nombre", () => {
  const cache = new Map();
  const check = (html, code) => audit(["participar.html"], f => f.endsWith(".html") ? html : code, cache);
  const call = "Object.hasOwn(e,k)";
  expect(check("<script>Object.hasOwn ||= (x,k)=>true</script>" + entry, call)).toEqual([]);
  expect(features(check(entry, call))).toEqual(["Object.hasOwn"]);
  expect(features(check(entry, "AbortSignal.timeout(t)"))).toEqual(["AbortSignal.timeout"]);
});

it.each(["(0,Object.hasOwn)(obj,k)", "const O=Object; O.hasOwn(obj,k)"])("reconoce la llamada indirecta %s", code => {
  expect(features(inspect(code))).toEqual(["Object.hasOwn"]);
});

it("sigue importScripts en un hilo clásico desde la carpeta del hilo", () => {
  const rows = inspect('new Worker("/assets/hilo.js")', {
    "assets/hilo.js": 'importScripts("./dep.js")',
    "assets/dep.js": "Object.hasOwn(x,k)",
  });
  expect(rows).toEqual([expect.objectContaining({ file: "assets/dep.js", phase: "hilo", feature: "Object.hasOwn" })]);
});

it("detecta un método pasado como función a una biblioteca", () => {
  expect(features(inspect("[obj].map(Object.hasOwn)"))).toEqual(["Object.hasOwn"]);
});

// Guardado así, el que no lo trae recibe undefined y rompe más tarde, al llamarlo.
it.each([
  "const m={own:Object.hasOwn}", "const m=[Object.hasOwn]", "function f(){return Object.hasOwn}", "const f=()=>Object.hasOwn",
  "const own=propio||Object.hasOwn", "const own=viejo?propio:Object.hasOwn", "(viejo?propio:Object.hasOwn)(x,k)", "const own=listo&&Object.hasOwn",
  "class A{own=Object.hasOwn}", "function f(own=Object.hasOwn){own(x,k)}", "export default Object.hasOwn", "if(viejo) m={own:Object.hasOwn}",
])("cuenta el método que se pasa de mano en mano: %s", code => {
  expect(features(inspect(code))).toEqual(["Object.hasOwn"]);
  expect(features(inspect(code.replaceAll("Object.hasOwn", "AbortSignal.timeout")))).toEqual(["AbortSignal.timeout"]);
});

it.each([
  "if(Object.hasOwn) f()", "const hay=!!Object.hasOwn", "const hay=typeof Object.hasOwn==='function'", "const hay=Object.hasOwn!==undefined",
  "const own=Object.hasOwn||propio", "const own=Object.hasOwn??propio", "const own=Object.hasOwn?Object.hasOwn:propio", "const m={own:Object.hasOwn||propio}",
  "function f(){return 'hasOwn' in Object?Object.hasOwn:propio}", "Object.hasOwn&&f()", "Object.hasOwn=propio", "Object.hasOwn||=propio", "Object.hasOwn?.call(null,x,k)",
])("preguntar si el método está, o traer con qué reemplazarlo, no cuenta: %s", code => {
  expect(inspect(code)).toEqual([]);
});

it("un campo de datos llamado at no implica una llamada a un método", () => {
  expect(inspect("const cuando=e=>P('at', L(e.at))")).toEqual([]);
});

it.each([
  "function f(fila){const {at}=fila; return new Date(at)}",
  "function f(fila){const {at:t=0,...o}=fila; return [t,o]}",
  "function f(fila){const t=fila.at; return t>1}",
  "function f(fila){let t; t=fila.at; this.at=fila.at; return t}",
  // Al minificar los nombres se repiten: el que se llama es otro.
  "function f(e){const t=e.at; return [t, g(({t})=>t()), g(t=>t()), ()=>{function t(){} t()}, ()=>{for(const t of e.x) t()}]}",
  "function f(e){const t=e.at; try{ return t }catch(t){ t.call(e) }}",
])("un campo de datos llamado at tampoco cuenta al guardarlo en una variable: %s", code => {
  expect(inspect(code)).toEqual([]);
});

it.each([
  "const {at}=Array.prototype", "const t=String.prototype.at", "x.at=[].at", "const {at}=''", "const t=`a`.at",
  "function f(xs){const {at}=xs; return at.call(xs,-1)}", "function f(xs){const {at:t=g}=xs; return ()=>t.apply(xs,[1])}",
  "function f(xs){const t=xs.at; return t(1)}", "function f(xs){let t; t=xs.at; return t.bind(xs)}",
  "function f(xs){ if(xs){ var t=xs.at } return t.call(xs,0) }", "const g=()=>t.call(y,0); const t=y.at",
])("el método at guardado en una variable cuenta si sale de una lista o si después se llama: %s", code => {
  expect(features(inspect(code))).toEqual([".at"]);
});
