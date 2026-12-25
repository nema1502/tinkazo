#!/usr/bin/env node
/**
 * Las fotos de cada juego que se ven en la herramienta desde un celular hasta que llega su 3D: `src/sitio/mundos/<juego>-largada*.webp`. Van de
 * noche y de día, en las tres formas de su cuadro (`src/ui/vitrina/cuadro.ts`), y la ruleta también con los adornos de Navidad.
 *
 * Cada una es un cuadro del mismo 3D, con la misma cámara, el mismo lugar libre y la misma gente de muestra que se ve con la lista vacía
 * (`src/ui/mundo/escenario.ts`). Antes era otro momento del juego visto desde otro lado, y al llegar el 3D la escena cambiaba de golpe. Si
 * cambia la largada de un juego o dónde van sus figuras en el celular, se corre otra vez.
 *
 * Se arma con lo que está prendido en producción (la tabla de `docs/operacion.md`): el nombre del evento corre los botones para abajo.
 *
 *   VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm build && node scripts/capturas-largada.mjs [juego,juego] [--formas alta,baja,corta] [--temas dark,light] [--raiz carpeta] [--base url]
 *
 * No hace falta placa de video. El aparato se presenta como un celular bueno: en uno flojo queda la foto y no hay 3D que copiar.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { LARGADA, fotosDe, sinPerfil } from "./lib/foto-de-largada.mjs";
import { ELEGIDAS } from "./lib/fotos-del-sitio.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => (args.includes(nombre) ? (args[args.indexOf(nombre) + 1] ?? def) : def);
const juegos = (args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? Object.keys(ELEGIDAS).join(",")).split(",");
const raiz = resolve(opt("--raiz", ".")), temas = opt("--temas", "dark,light").split(","), formas = opt("--formas", "alta,baja,corta").split(",");
const servidor = opt("--base", "") ? null : await servirComoVercel({ dist: resolve("dist"), vercel: {} });
const base = opt("--base", servidor?.base);

/** Un celular con buena placa, memoria y conexión, con quien organiza sin cuenta. */
function celularBueno() {
  for (const P of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const de = P.prototype.getParameter;
    P.prototype.getParameter = function (k) {
      return k === 37446 ? "Adreno (TM) 740" : k === 37445 ? "Qualcomm" : de.call(this, k);
    };
  }
  const es = (k, v) => Object.defineProperty(navigator, k, { get: () => v });
  es("deviceMemory", 8);
  es("hardwareConcurrency", 8);
  es("connection", { effectiveType: "4g", saveData: false, addEventListener() {}, removeEventListener() {} });
  sessionStorage.setItem("tinkazo.sin-cuenta", "1");
}
/** El cuadro entero a la vista y del tamaño de la foto: en la herramienta sube hasta que las figuras quedan debajo de los botones, y en uno bajo crece. */
const EL_CUADRO = (w, h) => `.mu-capas { left: 0 !important; top: 0 !important; width: ${w}px !important; height: ${h}px !important; }`;
/** Queda solo el 3D, quieto, sin la luz ni el fundido que la herramienta le pone encima: la foto los lleva igual cuando se muestra. */
const SOLO_EL_3D = `body * { visibility: hidden !important; }
.mu-capa .vit-vivo, .mu-capa .vit-vivo canvas { visibility: visible !important; opacity: 1 !important; animation: none !important; transition: none !important; }
.mu-capas, .mu-capa, .mu-cam { overflow: visible !important; mask: none !important; animation: none !important; transform: none !important; }`;

/** Corre en la página. */
function ponerHoja(css) {
  const hoja = document.createElement("style");
  hoja.textContent = css;
  document.head.append(hoja);
}

const chrome = await launch({ port: Number(process.env.CDP_PORT || 9392), width: 500, height: 900, extra: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let mal = 0;
async function fotografiar({ juego, tema, forma, navidad, archivo: ruta }) {
  const [w, alto] = forma.pantalla, h = forma.cuadro[1], densidad = forma.tam[0] / w;
  const p = await chrome.open("about:blank");
  try {
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: alto, deviceScaleFactor: densidad, mobile: true });
    await p.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${celularBueno.toString()})()` });
    await p.send("Page.navigate", { url: `${base}/?mundo=1&lang=es&temporada=${navidad ? "navidad" : "ninguna"}&theme=${tema === "light" ? "light" : "dark"}#sortear` });
    if (!(await p.waitFor("document.body?.hasAttribute('data-mundo-vivo') && document.querySelector('.mu-capa')", 60_000)).ok) throw new Error("no llegó la herramienta");
    await enLaPagina(p, ponerHoja, EL_CUADRO(w, h));
    for (let i = 0; i < 12 && (await enLaPagina(p, () => [...document.querySelectorAll(".mu-capa")].at(-1)?.dataset.juego)) !== juego; i++) {
      await enLaPagina(p, () => document.getElementById("mundo-juego-despues")?.click());
      await sleep(900);
    }
    // El último lienzo que quedó a la vista es el de este juego: con una sola capa, el paseo ya terminó.
    if (!(await p.waitFor("document.querySelectorAll('.mu-capa').length === 1 && document.querySelector('.mu-capa .vit-vivo.listo')", 60_000)).ok) throw new Error(`no llegó el 3D (${await enLaPagina(p, () => `${document.querySelectorAll(".mu-capa").length} lugares, ${document.querySelector(".mu-capas").className}`)})`);
    if ((await enLaPagina(p, () => document.querySelector(".mu-capa").dataset.juego)) !== juego) throw new Error("no es su juego");
    // La caja del juego es justo el cuadro, y está en su lugar.
    const caja = await enLaPagina(p, () => { const r = document.querySelector(".mu-capas").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); });
    if (caja !== [0, 0, w, h].join()) throw new Error(`la caja del juego mide ${caja}, y la foto es de ${w} por ${h}`);
    // Se mueve unos segundos y queda en un momento de reposo: ese es el que se copia.
    await sleep(LARGADA.reposo);
    await enLaPagina(p, ponerHoja, SOLO_EL_3D);
    await sleep(300);
    for (let quality = 84; quality >= 40; quality -= 4) {
      const { data } = await p.send("Page.captureScreenshot", { format: "webp", quality, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }, 60_000);
      const datos = sinPerfil(Buffer.from(data, "base64"));
      if (datos.length > LARGADA.tope) continue;
      const archivo = join(raiz, ruta);
      mkdirSync(dirname(archivo), { recursive: true });
      writeFileSync(archivo, datos);
      return console.log(`  ✓ ${ruta} (${(datos.length / 1000).toFixed(1)} kB, calidad ${quality})`);
    }
    throw new Error(`no entra en ${LARGADA.tope} bytes`);
  } finally {
    await p.send("Page.close", {}, 5000).catch(() => {});
  }
}
try {
  for (const foto of juegos.flatMap(fotosDe).filter((f) => temas.includes(f.tema) && formas.includes(f.forma.foto.slice(1) || "alta"))) {
    try {
      await fotografiar(foto);
    } catch (e) {
      mal++;
      console.log(`  ✗ ${foto.archivo}: ${e.message}`);
    }
  }
} finally {
  await chrome.close();
  await servidor?.cerrar();
}
process.exit(mal ? 1 : 0);
