/**
 * Un archivo que no baja no deja a nadie afuera (issue 999), mirado en Chrome. Abre el sitio armado por sus seis entradas y corta una vez
 * cada hoja de estilos y los módulos principales: tiene que abrir sola, sin aviso y con la dirección entera. Lo mismo si se corta todo durante un segundo, y
 * si el módulo falla en toda la primera carga, como en un navegador que recuerda el que no llegó. Cortando siempre, tiene que salir el aviso una
 * sola vez, con una sola recarga como mucho.
 *
 * Uso:
 *   node scripts/check-carga.mjs [--dist dist] [--pestanas 6] [--entradas portada,sortear] [--modulos todos] [--rapido] [--out carpeta]
 *
 * Con `--modulos todos` corta también cada archivo de código que baja en esa entrada, uno por vez. Con `--rapido`, que es como corre en la
 * revisión automática, va una hoja de la página y las dos principales de la herramienta. Con `--out` deja la tabla y una captura de
 * cada caso que salió mal. El sitio se sirve como en producción, con `vercel.json`, y el navegador no sale a la red.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { ENTRADAS, modulosDe, problemasDeLaCarga, seCuraRecargando, sigueMirando } from "./lib/carga-cortada.mjs";
import { leerVercel } from "./lib/politica-de-guiones.mjs";
import { emitirJson } from "./lib/resumen.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};
const dist = resolve(raiz, opcion("--dist", "dist"));
if (!existsSync(join(dist, "index.html"))) {
  console.error(`No hay sitio armado en ${dist}: corré pnpm build antes.`);
  process.exit(2);
}
const vercel = leerVercel(join(raiz, "vercel.json"));
const out = opcion("--out", "");
if (out) mkdirSync(out, { recursive: true });
const pedidas = opcion("--entradas", "").split(",").filter(Boolean);
const entradas = ENTRADAS.filter((e) => !pedidas.length || pedidas.includes(e.nombre));
/** Lo más que se espera a que abra, a que baje lo que pide con la página quieta, y lo que se la mira después: un aviso o una recarga de más
 * llegan tarde. */
const ABRIR_MS = 45_000;
const QUIETA_MS = 12_000;
const DESPUES_MS = 2_500;

/** Corre antes que la página, en cada carga: cuenta los avisos. */
const MIRA = `new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.id === "aviso-carga" || n.id === "version-nueva" || n.id === "sin-vueltas") __aviso(n.id); }).observe(document, { childList: true, subtree: true });`;

/** Lo que dura el corte de todo, desde que la página empieza a pedir la herramienta. */
const UN_SEGUNDO_MS = 1_000;

/** Abre una entrada con `archivo` cortado (`como`: una vez, primera carga, siempre, un segundo o nada) y anota qué pasó. */
async function mirar(browser, { entrada, archivo = "", como = "nada" }) {
  // Cada caso con su servidor: otro puerto es otro sitio, con su caché y su almacén vacíos.
  const servidor = await servirComoVercel({ dist, vercel });
  const page = await browser.open("about:blank", { ventana: true });
  const v = { entrada: entrada.nombre, archivo, como, cargas: 0, cortes: 0, avisos: [], pedidos: [], abrio: false, direccion: "", ms: 0 };
  let corte = 0;
  const seCorta = (ruta) => {
    if (como !== "un segundo") return como === "siempre" || (como === "primera carga" ? v.cargas <= 1 : v.cortes === 0);
    if (!corte && ruta === `/assets/${archivo}`) corte = Date.now();
    return corte > 0 && Date.now() - corte < UN_SEGUNDO_MS;
  };
  page.ws.addEventListener("message", (ev) => {
    const { method, params } = JSON.parse(String(ev.data));
    if (method === "Page.frameNavigated" && !params.frame.parentId && params.frame.url !== "about:blank") v.cargas++;
    else if (method === "Runtime.bindingCalled" && params.name === "__aviso") v.avisos.push(params.payload);
    else if (method === "Network.requestWillBeSent" && /^https?:/.test(params.request.url)) v.pedidos.push(params.request.url.slice(servidor.base.length));
    else if (method === "Fetch.requestPaused") {
      const corta = seCorta(new URL(params.request.url).pathname);
      if (corta) v.cortes++;
      void page.send(corta ? "Fetch.failRequest" : "Fetch.continueRequest", { requestId: params.requestId, ...(corta ? { errorReason: "ConnectionFailed" } : {}) }).catch(() => {});
    }
  });
  const abierta = () => enLaPagina(page, entrada.abierta).catch(() => false);
  /** Las hojas que la página pidió y no tiene puestas: bajando todavía, o caídas. */
  const sinPoner = () => enLaPagina(page, () => [...document.querySelectorAll("link[rel=stylesheet]")].filter((l) => !l.sheet && !l.disabled).map((l) => l.href.split("/").pop())).catch(() => []);
  try {
    const celular = entrada.celular ? [390, 844, 2, true] : [1280, 800, 1, false];
    await page.send("Emulation.setDeviceMetricsOverride", { width: celular[0], height: celular[1], deviceScaleFactor: celular[2], mobile: celular[3] });
    await page.send("Runtime.addBinding", { name: "__aviso" });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MIRA });
    await page.send("Network.enable");
    if (archivo) await page.send("Fetch.enable", { patterns: [{ urlPattern: como === "un segundo" ? "*" : `*/assets/${archivo}` }] });
    const desde = Date.now();
    await page.send("Page.navigate", { url: servidor.base + entrada.ruta }, ABRIR_MS);
    let toco = !entrada.toca;
    let abrioEn = 0;
    while (Date.now() - desde < ABRIR_MS && sigueMirando({ como, avisos: v.avisos, abrio: v.abrio, haceQueAbrio: Date.now() - abrioEn }, QUIETA_MS)) {
      if (!toco) toco = await enLaPagina(page, entrada.toca).catch(() => false);
      else if ((v.abrio = await abierta())) abrioEn ||= Date.now();
      await sleep(100);
    }
    v.ms = Date.now() - desde;
    // Lo que se corta puede bajar recién con la página quieta.
    for (const t = Date.now(); v.abrio && !v.avisos.length && Date.now() - t < QUIETA_MS && ((archivo && !v.cortes) || (await sinPoner()).length); ) await sleep(200);
    await sleep(DESPUES_MS);
    v.abrio = await abierta();
    // Una que recién se pidió todavía está bajando. Una caída no se pone más.
    for (const t = Date.now(); v.abrio; await sleep(200)) if (!(v.sinHoja = await sinPoner()).length || Date.now() - t > 6_000) break;
    v.direccion = await enLaPagina(page, () => location.pathname + location.search + location.hash).catch(() => "");
    v.guardado = await enLaPagina(page, () => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, window.name])).catch(() => "");
    v.mal = problemasDeLaCarga(v, entrada);
    if (out && (v.mal.length || como === "nada")) await page.screenshot(join(out, `${entrada.nombre}-${como}-${archivo.replace(/[^\w.-]/g, "")}.png`)).catch(() => {});
  } finally {
    await page.send("Page.close", {}, 10_000).catch(() => {});
    await servidor.cerrar();
  }
  return v;
}

const empezo = Date.now();
const lineas = [];
const decir = (t) => {
  console.log(t);
  lineas.push(t);
};
const vistas = [];
const browser = await launch({ port: Number(process.env.CDP_PORT || 9356), exige3D: false, extra: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] });
try {
  const cola = entradas.map((entrada) => ({ entrada }));
  const uno = async (caso) => {
    const v = await mirar(browser, caso).catch((e) => ({ entrada: caso.entrada.nombre, archivo: caso.archivo ?? "", como: caso.como ?? "nada", cargas: 0, cortes: 0, avisos: [], ms: 0, mal: [`no se pudo mirar: ${e.message}`] }));
    vistas.push(v);
    decir(`${v.mal.length ? "MAL " : "bien"} ${v.entrada.padEnd(9)} ${v.como.padEnd(13)} ${v.archivo.padEnd(38)} cargas ${v.cargas}, avisos ${v.avisos.length}, ${(v.ms / 1000).toFixed(1)} s${v.mal.length ? `  ${v.mal.join(". ")}` : ""}`);
    if (caso.archivo || !v.pedidos) return;
    // La primera pasada, sin cortar nada, dice qué baja en esta entrada.
    const bajan = [...new Set(v.pedidos.filter((p) => p.startsWith("/assets/")).map((p) => p.slice(8).split("?")[0]))];
    const todas = bajan.filter((a) => a.endsWith(".css"));
    const hojas = args.includes("--rapido") ? todas.filter((a, i) => !i || /^(main|herramienta-estilos)-/.test(a)) : todas;
    const modulos = opcion("--modulos", "uno") === "todos" ? bajan.filter((a) => a.endsWith(".js")) : modulosDe(bajan, caso.entrada);
    for (const archivo of [...hojas, ...modulos]) cola.push({ entrada: caso.entrada, archivo, como: "una vez" });
    const suyos = modulosDe(bajan, caso.entrada);
    for (const archivo of suyos.filter(seCuraRecargando)) cola.push({ entrada: caso.entrada, archivo, como: "primera carga" });
    cola.push({ entrada: caso.entrada, archivo: suyos[0], como: "un segundo" });
    for (const archivo of [hojas[0], hojas.find((h) => h.startsWith("main-")), ...suyos]) if (archivo) cola.push({ entrada: caso.entrada, archivo, como: "siempre" });
  };
  let andando = 0;
  await new Promise((listo) => {
    const sigue = () => {
      if (!cola.length && !andando) return listo();
      while (cola.length && andando < Number(opcion("--pestanas", "6"))) {
        andando++;
        void uno(cola.shift()).finally(() => {
          andando--;
          sigue();
        });
      }
    };
    sigue();
  });
} finally {
  await browser.close();
}
const fallos = vistas.filter((v) => v.mal.length);
decir(`\n${vistas.length} casos en ${Math.round((Date.now() - empezo) / 1000)} s.`);
decir(fallos.length ? `RECHAZADO: ${fallos.length} casos` : "APROBADO: la página se cura sola");
if (out) writeFileSync(join(out, "carga.txt"), lineas.join("\n"));
emitirJson({ auditor: "check-carga", objetivo: "carga", checks: vistas.map((v) => ({ nombre: `${v.entrada} ${v.como} ${v.archivo}`, ok: !v.mal.length, detalle: v.mal.join(". ") })) });
process.exit(fallos.length ? 1 : 0);
