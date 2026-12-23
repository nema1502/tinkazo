#!/usr/bin/env node
/**
 * Las capturas de la página de juegos, `public/juegos/<juego>.webp` y
 * `<juego>-light.webp`.
 *
 * Se hacían a mano, así que cada juego nuevo dependía de acordarse cómo. Esto
 * levanta la escena fija de `?pose=<juego>` a 1600 por 900, la lleva hasta el
 * momento que se le pide, saca la foto en los dos temas y la pasa a WebP de
 * 900 por 506 con ffmpeg.
 *
 * El reloj es virtual, como en el auditor exigente: cada cuadro avanza un
 * sesenta y cuatroavo de segundo, y al llegar al momento pedido la escena se
 * congela. Con espera de verdad, la oscura y la clara salían en instantes
 * distintos (lo vio la revisión visual, 5 de octubre de 2026).
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/capturas-juegos.mjs teleferico --en 6.5
 *
 * `--en` son segundos de juego desde que aparece el estadio: elegí un momento
 * en que se vea de qué se trata el juego, no el cartel final. `--out <carpeta>`
 * las deja en otro lado, para probar momentos sin pisar las de la página.
 *
 * Para elegir el mejor momento, `--en 4,7,10,13` saca una foto en cada uno, en
 * la misma corrida (`<juego>-<segundos>s[-light].webp`), y `--temas dark` solo
 * la oscura.
 *
 * `--sin-nombres` esconde además la capa de los nombres (para las imágenes chicas).
 * `--limpia` esconde, solo en la foto, lo que el show le pone encima: la franja
 * de arriba (la marca, la ronda, SONIDO y Saltar) y la banda del subtítulo, y el marcador de cuántos quedan. Es
 * la que va en las tarjetas de la portada. Con `--tam 640x360` cambia el
 * tamaño de la imagen; por defecto es 900x506. `--vista 960x540` cambia el
 * tamaño de la pantalla que se fotografía (por defecto 1600x900): en una más
 * chica el dibujo sale más grande dentro del cuadro, que es lo que hace falta
 * cuando la imagen se va a ver chica. `--recorte x,y,ancho,alto` se queda con
 * un pedazo de la foto (en píxeles de la pantalla fotografiada) antes de achicarla.
 *
 * `--tam` acepta varios tamaños separados por coma: de la misma foto sale uno por
 * tamaño, con el mismo momento y el mismo recorte. El primero lleva el nombre de
 * siempre y los demás suman su ancho (`<juego>-360.webp`, `<juego>-360-light.webp`).
 * Las tarjetas de la portada van en dos (issue #267), la de 640 y la chica para el celular:
 *   node scripts/capturas-juegos.mjs pinata --en 6 --limpia --tam 640x360,360x203 --out public/juegos/portada
 *
 * `--desde <carpeta>` no abre el navegador: toma las fotos que ya están en la
 * carpeta (`<juego>.webp` y `<juego>-light.webp`) y saca de ellas los tamaños de
 * `--tam`, todos con su ancho en el nombre. Pide `--tam` y `--out` de forma
 * explícita. Sirve para sumar un tamaño a una foto ya elegida sin rehacerla, con
 * su momento y su recorte:
 *   node scripts/capturas-juegos.mjs pinata --desde public/juegos/portada --tam 360x203 --out public/juegos/portada
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const juego = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!juego) {
  console.error("uso: node scripts/capturas-juegos.mjs <juego> [--en segundos] [--base URL] [--out carpeta]");
  process.exit(2);
}
const ens = opt("--en", "6").split(",").map(Number);
const varias = ens.length > 1;
const limpia = args.includes("--limpia");
const sinNombres = args.includes("--sin-nombres");
const tams = opt("--tam", "900x506").split(",").map((t) => t.split("x").map(Number));
const desde = opt("--desde", "");
const [vistaW, vistaH] = opt("--vista", "1600x900").split("x").map(Number);
const recorte = opt("--recorte", "");
const temas = opt("--temas", "dark,light").split(",");
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const outDir = opt("--out", join("public", "juegos"));
// El motor nuevo, con la placa de video; `--motor clasico` fotografía el anterior.
const motor = opt("--motor", "pixi");
if (motor !== "clasico") process.env.TINKAZO_GPU = "1";

/** El nombre de cada imagen: los tamaños que no son el principal llevan su ancho. */
const nombre = (en, tema, ancho, principal) =>
  `${juego}${varias ? `-${String(en).replace(".", "_")}s` : ""}${principal ? "" : `-${ancho}`}${tema === "light" ? "-light" : ""}.webp`;

/** Pasa una foto (la captura o una imagen ya hecha) a WebP en cada tamaño de `--tam`, con el recorte si lo hay. */
function aWebp(entrada, en, tema, conPrincipal, conRecorte) {
  tams.forEach(([ancho, alto], i) => {
    const out = join(outDir, nombre(en, tema, ancho, conPrincipal && i === 0));
    mkdirSync(dirname(out), { recursive: true });
    const corte = conRecorte && recorte ? `crop=${recorte.split(",")[2]}:${recorte.split(",")[3]}:${recorte.split(",")[0]}:${recorte.split(",")[1]},` : "";
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", entrada, "-vf", `${corte}scale=${ancho}:${alto}:flags=lanczos`, "-c:v", "libwebp", "-quality", "80", "-compression_level", "6", out]);
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
    console.log(`  ✓ ${out}`);
  });
}

if (desde) {
  // Sin tamaño y salida explícitos, el achicado podría escribir en un lugar y con un nombre que no corresponden.
  // Un valor que en realidad es otra opción (por ejemplo --tam --out) tampoco vale.
  const tamPedido = opt("--tam", "");
  const outPedido = opt("--out", "");
  const faltan = [
    /^\d+x\d+(,\d+x\d+)*$/.test(tamPedido) ? "" : "--tam",
    outPedido && !outPedido.startsWith("--") ? "" : "--out",
  ].filter(Boolean);
  if (faltan.length) {
    console.error(`--desde necesita --tam y --out. ${faltan.length === 1 ? "Falta" : "Faltan"} ${faltan.join(" y ")}`);
    console.error("Ejemplo: node scripts/capturas-juegos.mjs pinata --desde public/juegos/portada --tam 360x203 --out public/juegos/portada");
    process.exit(2);
  }
  // Las fotos ya tienen su momento y su recorte: solo se achican.
  if (recorte) {
    console.error("--desde toma las fotos ya recortadas: no lleva --recorte");
    process.exit(2);
  }
  const entradas = temas.map((tema) => ({ tema, ruta: join(desde, `${juego}${tema === "light" ? "-light" : ""}.webp`) }));
  const ausente = entradas.find(({ ruta }) => !existsSync(ruta));
  if (ausente) {
    console.error(`Falta la foto de entrada ${ausente.ruta}`);
    process.exit(1);
  }
  for (const { tema, ruta } of entradas) aWebp(ruta, ens[0], tema, false, false);
  process.exit(0);
}

/**
 * Se inyecta antes que cualquier script de la página: `requestAnimationFrame`
 * y `performance.now()` dejan de dar la hora real y dan un reloj que avanza de
 * a 1/64 s por cuadro. Un bombeo con el rAF de verdad despacha los cuadros
 * hasta el momento pedido, y ahí se detiene: la escena queda quieta para la foto.
 */
const PRELUDIO = `(() => {
  const RAF = window.requestAnimationFrame.bind(window);
  const STEP = 1000 / 64;
  let virt = 0, id = 0, v0 = -1;
  const cbs = new Map();
  window.__foto = { lista: false, hasta: ${ens[0] * 1000} };
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (x) => { cbs.delete(x); };
  performance.now = () => virt;
  const bombear = () => {
    // Con --limpia, la interfaz del juego (el marcador de cuántos quedan y lo que cuelga de ella) no se dibuja.
    if (${limpia}) { const T = window.__tinkazo; if (T && T.hud) T.hud.renderable = false; }
    // Con --sin-nombres, tampoco la capa de los nombres (para las imágenes chicas, donde serían letra que no se lee).
    if (${sinNombres}) {
      const T = window.__tinkazo;
      if (T && T.hud && T.hud.parent) {
        const hoja = (c) => !c.children || c.children.length === 0 || typeof c.text === 'string';
        const recorrer = (n) => {
          for (const c of n.children || []) {
            if (typeof c.text === 'string' && c.text.length) {
              // El texto y, si vive en una etiqueta chica (fondo y letra), la etiqueta entera.
              const p = c.parent;
              if (p && p !== T.hud.parent && p.children.length <= 4 && p.children.every((x) => hoja(x) || x.children.length <= 3)) p.renderable = false; else c.renderable = false;
            }
            recorrer(c);
          }
        };
        recorrer(T.hud.parent);
      }
    }
    const st = document.getElementById('stadium');
    if (v0 < 0 && st && st.style.display === 'block') v0 = virt;
    if (v0 >= 0 && st && st.style.display !== 'block') window.__foto.cerro = true;
    if (v0 >= 0 && virt - v0 >= window.__foto.hasta) { window.__foto.lista = true; RAF(bombear); return; }
    if (cbs.size) {
      const lote = [...cbs.values()];
      cbs.clear();
      virt += STEP;
      for (const cb of lote) { try { cb(virt); } catch (e) { console.error(e); } }
    }
    RAF(bombear);
  };
  RAF(bombear);
})()`;

/** Espera a que la escena llegue al momento pedido. Cada consulta tiene su plazo: si la página ya cerró el estadio, no se cuelga. */
async function esperarFoto(page, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await page.send("Runtime.evaluate", { expression: "!!(window.__foto && window.__foto.lista)", returnByValue: true }, 4000);
      if (r.result?.value) return { ok: true };
      // Con varios momentos, si el estadio se cerró (terminó el show) no hay más que esperar.
      const e = await page.send("Runtime.evaluate", { expression: "window.__foto.cerro === true", returnByValue: true }, 4000);
      if (e.result?.value) return { ok: false };
    } catch {
      /* la página puede estar ocupada o navegando */
    }
    await sleep(300);
  }
  return { ok: false };
}

const tmp = mkdtempSync(join(tmpdir(), "tinkazo-capturas-"));
mkdirSync(outDir, { recursive: true });
const browser = await launch({ port: Number(process.env.CDP_PORT || 9381), width: vistaW, height: vistaH });
try {
  for (const tema of temas) {
    const page = await browser.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: vistaW, height: vistaH, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDIO });
    await page.send("Page.navigate", { url: `${base}/?pose=${juego === "race" ? "1" : juego}&theme=${tema}&motor=${motor}${limpia || sinNombres ? "&auditar=camara" : ""}` });
    if (limpia) {
      // Recién cuando la página nueva tiene su `head`: inyectarlo antes fallaba a veces en el segundo tema (el documento
      // todavía era el anterior o no tenía `head`) y la captura clara no salía.
      await page.waitFor(`location.href.startsWith(${JSON.stringify(base)}) && !!document.head`, 20_000);
      await page.eval(`(() => { const e = document.createElement("style"); e.textContent = ".st-top, .commentary { visibility: hidden !important; }"; document.head.appendChild(e); })()`);
    }
    for (const en of ens) {
      if (en !== ens[0]) await page.eval(`window.__foto.lista = false; window.__foto.hasta = ${en * 1000}`);
      const ok = await esperarFoto(page, 120_000);
      if (!ok.ok) {
        // Con varios momentos, los que pasan del final del show se saltean.
        if (varias) { console.log(`  (${en} s: el show ya terminó)`); break; }
        throw new Error(`la escena de ${juego} no llegó a los ${en} s`);
      }
      // Un respiro para que el último cuadro llegue a la pantalla.
      await sleep(300);
      const png = join(tmp, `${juego}-${en}-${tema}.png`);
      await page.screenshot(png);
      aWebp(png, en, tema, true, true);
    }
    try {
      await page.send("Page.close");
    } catch {
      /* ya cerrada */
    }
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
