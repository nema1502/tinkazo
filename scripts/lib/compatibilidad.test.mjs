import { expect, it } from "vitest";
import { analyze, audit, classify } from "./compatibilidad.mjs";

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

it("rechaza más usos con la misma huella y cambios de página, fase o argumentos", () => {
  const [old] = inspect('Object.hasOwn(x,"a")');
  const current = inspect('Object.hasOwn(y,"a"); Object.hasOwn(y,"a"); Object.hasOwn(y,"b")');
  const known = [[old.page, old.phase, old.feature, old.fingerprint, 1]];
  expect(classify([...current, { ...old, phase: "pago" }, { ...old, page: "otra.html" }], known).map(x => x.pending))
    .toEqual([true, false, false, false, false]);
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

it("un campo de datos llamado at no implica una llamada a un método", () => {
  expect(inspect("const cuando=e=>P('at', L(e.at))")).toEqual([]);
});
