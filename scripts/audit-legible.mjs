#!/usr/bin/env node
/**
 * El auditor de legibilidad: ¿se lee desde el fondo de la sala y en el celular?
 *
 * Desde el 25 de octubre de 2026 hay un problema concreto que medir: la letra
 * chica se ve mal al proyectar y en el celular. Esto mide el tamaño de
 * cada texto visible, en píxeles de pantalla, y falla por cada uno que queda
 * debajo de la regla (`scripts/lib/legible.mjs`):
 *
 *   proyector 1920×1080: 28 px lo secundario, 48 px lo principal
 *   celular    390×844:  16 px lo secundario, 22 px lo principal
 *   herramienta:         16 px lo secundario, 22 px lo principal
 *
 * El proyector es lo que mira la sala (el estadio y el nombre del ganador); la
 * herramienta es la página de quien organiza, en cualquiera de los dos tamaños:
 * la regla de letra dice que "lo que mira la sala se mide con 28/48 a 1920 y
 * 16/22 a 390; la herramienta, con 16/22". Principal es lo que se lee primero
 * (títulos, el botón de la acción, el nombre del ganador, el cartel del
 * estadio). La regla se cambia con
 * `--reglas proyector=28:48,celular=16:22,herramienta=16:22`.
 *
 * Qué recorre, en los dos tamaños y los dos temas:
 *
 *  - **Los pasos del sorteo**, con el DOM: la herramienta al abrir (la lista) y
 *    un sorteo de demostración (`?demo=wheel&instant=1&lead=3`, con drand de
 *    verdad) en los pasos que se alcanzan a ver: sellada y esperando, ronda
 *    lista y resultado. Cada texto con su tamaño de CSS por la escala con que
 *    se dibuja. Los textos que comparten selector y tamaño son una sola falla
 *    (el pie son cuarenta enlaces con el mismo estilo), con la cuenta.
 *  - **El estadio de cada juego** (`?pose=<juego>`, sin red): con el reloj en
 *    turbo, cada 16 cuadros mira los textos que dibuja Pixi (por el gancho
 *    `window.__PIXI_APP_INIT__`, como `audit-pantalla.mjs`) y los del DOM del
 *    estadio (subtítulos, marcador). De cada texto del lienzo se juzga la
 *    mediana de su tamaño mientras estuvo a la vista, no el instante de entrar
 *    o salir, y también cuánto tiempo pasó leyéndose chico: dos segundos o más
 *    por debajo del mínimo (sin contar lo que se achica hasta desaparecer) es
 *    una falla aunque la mediana pase. El cartel del ganador es lo principal;
 *    nombres, marcador y escena, lo secundario.
 *
 * Capturas recortadas en `--out`, una por falla, hasta 12 por pantalla y 6 por
 * juego: del DOM con el protocolo de DevTools, y del lienzo con un recorte que
 * saca la propia página en el momento (el lienzo conserva el cuadro).
 *
 * Uso:
 *   pnpm preview &
 *   node scripts/audit-legible.mjs [juego|todos] [--base URL] [--out DIR] [--json]
 *       [--temas dark,light] [--tamanos proyector,celular] [--reglas …]
 *       [--sin-dom] [--sin-estadio] [--demo wheel] [--max-grupos 25]
 *
 * Con `--paginas` mide otra cosa: la letra real de las once páginas del sitio
 * (index, juegos, historia, seguridad, precios, terminos, como-funciona, lista,
 * verificar, evento y c) en las seis pantallas de docs/ux.md más 320 px de
 * ancho, contra el piso de las páginas (`paginas=14:18`, o lo que diga
 * `--reglas`). Cada texto que queda abajo es una falla por selector y tamaño,
 * con su captura. Con `--histograma` imprime además cuántos textos hay de cada
 * tamaño: es de donde sale la cifra del piso. `--solo-paginas index,juegos` y
 * `--pantallas celular,escritorio` acotan la corrida.
 *
 * Sale con código 1 si algún texto queda bajo la regla. Necesita drand para el
 * sorteo de demostración (o `--sin-dom`). Pensado para menos de 4 minutos por tema.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launch, sleep } from "./lib/browser.mjs";
import { LO_QUE_MUESTRA_EL_SHOW } from "./lib/evento-con-show.mjs";
import { juegosDe } from "./lib/juegos.mjs";
import { FACTOR_MAYUSCULAS, PAGINAS, PANTALLAS, SEGUNDOS_POR_MUESTRA, archivoDe, agruparEstadio, escanearDom, estadoDelSorteo, evaluarDom, evaluarEstadio, llamar, preludioEstadio, reglasDe } from "./lib/legible.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d;
};
const flag = (n) => args.includes(n);
const cual = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "todos";
const juegos = juegosDe(cual);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
// `--motor 3d` mira la carrera en 3D (docs/motores.md); por defecto, el motor de todos.
const motor = opt("--motor", "");
const outDir = opt("--out", "docs/capturas/legible");
const reglas = reglasDe(opt("--reglas", ""));
const tamanos = opt("--tamanos", "proyector,celular")
  .split(",")
  .filter(Boolean)
  .map((n) => {
    if (!reglas[n]) {
      console.error(`uso: --tamanos proyector,celular (no existe «${n}»)`);
      process.exit(2);
    }
    return reglas[n];
  });
const temas = opt("--temas", "dark,light").split(",").filter(Boolean);
const sinDom = flag("--sin-dom");
const sinEstadio = flag("--sin-estadio");
const modoPaginas = flag("--paginas");
const histograma = flag("--histograma");
const soloPaginas = opt("--solo-paginas", "").split(",").filter(Boolean);
const quierenPantallas = opt("--pantallas", "").split(",").filter(Boolean);
const demo = opt("--demo", "wheel");
const MAX_GRUPOS = Number(opt("--max-grupos", "25"));
const MAX_CAPTURAS = 12;
const MAX_CAPTURAS_JUEGO = 6;
process.env.TINKAZO_GPU = "1";

const checks = [];
const check = (name, ok, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`);
};

const PASOS = { esperando: "sellada y esperando", ronda: "ronda lista", resultado: "resultado" };

/** Una pestaña al tamaño pedido, con lo que haya que inyectar antes de que cargue. */
async function abrir(browser, tamano, url, preludio = "", sinShow = false) {
  const page = await browser.open("about:blank");
  await page.send("Emulation.setDeviceMetricsOverride", { width: tamano.ancho, height: tamano.alto, deviceScaleFactor: 1, mobile: tamano.celular, screenWidth: tamano.ancho, screenHeight: tamano.alto });
  if (sinShow) {
    await page.send("Network.enable");
    await page.send("Network.setBlockedURLs", { urls: [LO_QUE_MUESTRA_EL_SHOW] });
  }
  if (preludio) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: preludio });
  await page.send("Page.navigate", { url });
  return page;
}

/** Recorte de una caja de la página, con aire alrededor. */
async function recortar(page, caja, archivo) {
  const pad = 14;
  const clip = { x: Math.max(0, caja.x - pad), y: Math.max(0, caja.y - pad), width: Math.max(8, caja.w + 2 * pad), height: Math.max(8, caja.h + 2 * pad), scale: 1 };
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
  await writeFile(join(outDir, archivo), Buffer.from(data, "base64"));
  return archivo;
}

/** Los textos de una pantalla del DOM contra la regla, con una captura por falla. */
async function juzgarDom(page, textos, pantalla, tamano, tema, { conCaptura = true, herramienta = true, regla = reglas.herramienta, factor = FACTOR_MAYUSCULAS, presupuesto = { n: MAX_CAPTURAS } } = {}) {
  const { medidos, grupos } = evaluarDom(textos, tamano, herramienta ? regla : null, factor);
  const donde = `${tamano.nombre} ${tema} · ${pantalla}`;
  if (!grupos.length) {
    check(`${donde}: ${medidos} textos, ninguno bajo la regla`, medidos > 0, medidos ? "" : "no se midió ningún texto");
    return;
  }
  for (const g of grupos.slice(0, MAX_GRUPOS)) {
    let captura = "";
    if (conCaptura && page && presupuesto.n > 0) {
      try {
        captura = ` · ${await recortar(page, g.caja, archivoDe("legible", tamano.nombre, tema, pantalla, g.ruta, `${Math.round(g.px)}px`))}`;
        presupuesto.n--;
      } catch {
        /* sin captura: la falla se informa igual */
      }
    }
    check(`${donde}: ${g.ruta} mide ${g.px.toFixed(1)} px y la regla pide ${g.minimo}${g.principal ? " (principal)" : ""}${g.herramienta ? " en la herramienta" : ""}${g.mayusculas && factor !== 1 ? ` (en mayúsculas vale ×${factor})` : g.mayusculas ? " (en mayúsculas)" : ""}`, false, `${g.textos.length} texto(s), p. ej. «${g.textos.slice(0, 2).join("», «")}»${captura}`);
  }
  if (grupos.length > MAX_GRUPOS) check(`${donde}: ${grupos.length - MAX_GRUPOS} grupos más bajo la regla`, false, "se corta en --max-grupos");
}

/** Los pasos del sorteo, con el DOM. */
async function pasosDom(browser, tamano, tema, opciones = {}) {
  let page = await abrir(browser, tamano, `${base}/?theme=${tema}&lang=es&red=prueba`);
  await page.waitFor("document.readyState === 'complete'", 30_000);
  await sleep(900);
  await juzgarDom(page, JSON.parse(await page.eval(llamar(escanearDom, ""))), "inicio (la lista)", tamano, tema, opciones);
  await page.send("Page.close").catch(() => {});

  page = await abrir(browser, tamano, `${base}/?demo=${demo}&instant=1&lead=3&theme=${tema}&lang=es`);
  const hechos = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 90_000 && !hechos.has("resultado")) {
    const est = JSON.parse(await page.eval(llamar(estadoDelSorteo)));
    for (const paso of ["esperando", "ronda", "resultado"]) {
      if (!est[paso] || hechos.has(paso)) continue;
      await sleep(paso === "resultado" ? 800 : 250);
      hechos.add(paso);
      await juzgarDom(page, JSON.parse(await page.eval(llamar(escanearDom, ""))), PASOS[paso], tamano, tema, opciones);
    }
    await sleep(150);
  }
  if (!hechos.has("resultado")) check(`${tamano.nombre} ${tema} · el sorteo de demostración llega al resultado`, false, "no apareció el ganador en 90 s (¿sin drand?)");
  for (const paso of ["esperando", "ronda"]) if (!hechos.has(paso)) console.log(`    · el paso «${PASOS[paso]}» no se alcanzó a ver con ?instant=1`);
  await page.send("Page.close").catch(() => {});
}


/** Un comprobante sin anclar, con la ronda de los vectores: abre verificar.html y evento.html sin red. */
const EJEMPLO = ["María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce"];
const LIBRE = { v: 2, names: EJEMPLO, round: 32254977, signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac" };
const frag = (obj) => "r" + Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
const RELLENOS = {
  "{LIBRE}": () => frag(LIBRE),
  "{EVENTO}": () => frag({ v: 1, kind: "evento", titulo: "Evento de prueba", sorteos: [{ ...LIBRE, ganadores: ["Ana Vargas"] }] }),
};
const rutaDe = (ruta) => Object.entries(RELLENOS).reduce((r, [k, f]) => r.replace(k, f()), ruta);

/** Cuántos textos hay de cada tamaño, de menor a mayor, con la letra en mayúsculas contada por su equivalente. */
const porTamano = new Map();
const cuentaDe = (textos) => {
  for (const t of textos) {
    const k = (Math.round(t.px * 2) / 2).toFixed(1);
    porTamano.set(k, (porTamano.get(k) ?? 0) + 1);
  }
};

/** Las páginas, en cada pantalla: el DOM entero contra el piso de las páginas. */
async function paginas(browser, pantalla, tema) {
  const [nombre, ancho, alto, celular] = pantalla;
  const tamano = { nombre, ancho, alto, celular, secundario: reglas.paginas.secundario, principal: reglas.paginas.principal };
  console.log(`\n${nombre} ${ancho}×${alto} · ${tema} · piso ${tamano.secundario}/${tamano.principal}`);
  const presupuesto = { n: MAX_CAPTURAS };
  for (const [pagina, ruta, sinShow] of PAGINAS) {
    if (soloPaginas.length && !soloPaginas.includes(pagina)) continue;
    const [camino, hash] = rutaDe(ruta).split("#");
    const url = `${base}${camino}${camino.includes("?") ? "&" : "?"}theme=${tema}&lang=es${hash ? `#${hash}` : ""}`;
    const page = await abrir(browser, tamano, url, "", sinShow);
    try {
      await page.waitFor("document.readyState === 'complete'", 30_000);
      await sleep(1200);
      if (sinShow) await page.waitFor("document.querySelector('#ev-lista [data-ver]:not([aria-busy])') && document.body.dataset.evShow === undefined", 30_000);
      const textos = JSON.parse(await page.eval(llamar(escanearDom, "")));
      if (histograma) cuentaDe(textos);
      await juzgarDom(page, textos, pagina, tamano, tema, { herramienta: true, regla: reglas.paginas, factor: 1, presupuesto });
    } finally {
      await page.send("Page.close").catch(() => {});
    }
  }
}

/**
 * La hoja de estilos y los `<style>` de las páginas, leídos como texto: cada
 * `font-size` en px o rem (el mínimo de un `clamp`) debajo del piso es una falla,
 * esté o no a la vista cuando se mide. Es lo que alcanza a lo que el DOM de arriba
 * no abre: «Mis sorteos», el panel de la cuenta, el importador, los avisos.
 */
async function cssChico() {
  const piso = reglas.paginas.secundario;
  // ficha.css también: la mesa nueva vive ahí y el DOM de arriba no abre sus renglones de premios.
  const archivos = ["src/styles.css", "src/ficha.css", ...(await readdir(".")).filter((f) => f.endsWith(".html"))];
  const chicos = [];
  for (const archivo of archivos) {
    const lineas = (await readFile(archivo, "utf8")).split(/\r?\n/);
    lineas.forEach((linea, i) => {
      for (const m of linea.matchAll(/(?:font-size:\s*(?:clamp\(\s*)?|\bfont:\s*[^;}]*?\b)([\d.]+)(px|rem)(?=[/;}, ]|$)/g)) {
        const px = Number(m[1]) * (m[2] === "rem" ? 16 : 1);
        if (px > 0 && px < piso) chicos.push({ archivo, linea: i + 1, px, texto: linea.trim().slice(0, 110) });
      }
    });
  }
  if (!chicos.length) check(`css: ningún font-size por debajo de ${piso} px en ${archivos.length} archivos`, true);
  for (const c of chicos) check(`css: ${c.archivo}:${c.linea} pide ${c.px} px y el piso es ${piso}`, false, c.texto);
}

/** El estadio de un juego: lo que dibuja Pixi y lo que le pone encima el DOM. */
async function estadio(browser, juego, tamano, tema) {
  const donde = `${tamano.nombre} ${tema} · ${juego}`;
  const page = await abrir(browser, tamano, `${base}/?pose=${juego}${motor ? `&motor=${motor}` : ""}&theme=${tema}&lang=es`, preludioEstadio({ principal: tamano.principal, secundario: tamano.secundario }));
  try {
    const listo = await page.waitFor("window.__app && getComputedStyle(document.getElementById('stadium')).display === 'block'", 60_000);
    if (!listo.ok) {
      check(`${donde}: el estadio aparece`, false, "no apareció en 60 s");
      return;
    }
    // El DOM del estadio mientras corre el show; las capturas, en el momento.
    const encima = [];
    const t0 = Date.now();
    let fin = false;
    while (!fin && Date.now() - t0 < 120_000) {
      encima.push(...JSON.parse(await page.eval(llamar(escanearDom, "#stadium"))));
      // El show terminó cuando el estadio, que se vio abierto, se cierra.
      fin = await page.eval("!!(window.__legible && window.__legible.vio && getComputedStyle(document.getElementById('stadium')).display !== 'block')");
      if (!fin) await sleep(300);
    }
    const r = JSON.parse(await page.eval("JSON.stringify({ textos: window.__legible.resumen(), muestras: window.__legible.muestras, errores: window.__legible.errores.slice(0, 3) })"));
    const lienzo = evaluarEstadio(r.textos, tamano);
    if (!lienzo.medidos) {
      check(`${donde}: se midió algún texto del lienzo`, false, `${r.muestras} muestras${r.errores.length ? ` · ${r.errores.join(" | ")}` : " (¿el juego no usa el motor nuevo?)"}`);
    } else if (!lienzo.malos.length) {
      check(`${donde}: ${lienzo.medidos} textos del lienzo, ninguno bajo la regla`, true);
    } else {
      let capturas = 0;
      for (const g of agruparEstadio(lienzo.malos).slice(0, MAX_GRUPOS)) {
        let captura = "";
        if (g.recorte && capturas < MAX_CAPTURAS_JUEGO) {
          const archivo = archivoDe("legible", tamano.nombre, tema, juego, g.capa, `${Math.round(g.mediana)}px`);
          await writeFile(join(outDir, archivo), Buffer.from(g.recorte.split(",")[1], "base64"));
          captura = ` · ${archivo}`;
          capturas++;
        }
        const que = g.sostenido
          ? `${g.textos.length} texto(s) de la capa ${g.capa} pasan ${(g.bajo * SEGUNDOS_POR_MUESTRA).toFixed(1)} s o más por debajo de la regla, hasta ${g.mediana.toFixed(1)} px, y la regla pide ${g.minimo}`
          : `${g.textos.length} texto(s) de la capa ${g.capa} miden ${g.mediana.toFixed(1)} px y la regla pide ${g.minimo}`;
        check(`${donde}: ${que}`, false, `p. ej. «${g.textos.slice(0, 2).join("», «")}», hasta ${g.max.toFixed(1)} px${captura}`);
      }
    }
    // Los subtítulos y el marcador son para la sala: la regla del tamaño, no la de la herramienta.
    await juzgarDom(null, encima, `${juego} · subtítulos y marcador`, tamano, tema, { conCaptura: false, herramienta: false });
  } finally {
    await page.send("Page.close").catch(() => {});
  }
}

await mkdir(outDir, { recursive: true });
const browser = await launch({ port: Number(process.env.CDP_PORT || 9501), width: 1920, height: 1080 });
try {
  if (modoPaginas) {
    if (!soloPaginas.length || soloPaginas.includes("css")) await cssChico();
    for (const tema of temas) {
      for (const pantalla of PANTALLAS) {
        if (quierenPantallas.length && !quierenPantallas.includes(pantalla[0])) continue;
        if (!soloPaginas.length || soloPaginas.includes("pasos")) {
          const tamano = { nombre: pantalla[0], ancho: pantalla[1], alto: pantalla[2], celular: pantalla[3], secundario: reglas.paginas.secundario, principal: reglas.paginas.principal };
          await pasosDom(browser, tamano, tema, { herramienta: true, regla: reglas.paginas, factor: 1 }).catch((e) => check(`${pantalla[0]} ${tema} · los pasos del sorteo corrieron sin caerse`, false, String(e.message ?? e).slice(0, 200)));
        }
        await paginas(browser, pantalla, tema).catch((e) => check(`${pantalla[0]} ${tema} · las páginas corrieron sin caerse`, false, String(e.message ?? e).slice(0, 200)));
      }
    }
    if (histograma) {
      const total = [...porTamano.values()].reduce((a, b) => a + b, 0);
      console.log("\ntextos por tamaño (px de CSS, de a medio píxel):");
      let acum = 0;
      for (const [k, n] of [...porTamano].sort((a, b) => Number(a[0]) - Number(b[0]))) {
        acum += n;
        console.log(`  ${k.padStart(5)} px  ${String(n).padStart(6)}  ${((100 * acum) / total).toFixed(1).padStart(5)} % acumulado`);
      }
    }
  } else
  for (const tema of temas) {
    for (const tamano of tamanos) {
      console.log(`\n${tamano.nombre} ${tamano.ancho}×${tamano.alto} · ${tema}`);
      if (!sinDom) {
        await pasosDom(browser, tamano, tema).catch((e) => check(`${tamano.nombre} ${tema} · los pasos del sorteo corrieron sin caerse`, false, String(e.message ?? e).slice(0, 200)));
      }
      if (!sinEstadio) {
        for (const juego of juegos) {
          await estadio(browser, juego, tamano, tema).catch((e) => check(`${tamano.nombre} ${tema} · ${juego}: la medición corrió sin caerse`, false, String(e.message ?? e).slice(0, 200)));
        }
      }
    }
  }
} finally {
  await browser.close();
}

const malos = checks.filter((c) => !c.ok);
console.log(`\n${malos.length ? "RECHAZADO" : "APROBADO"}: ${checks.length - malos.length}/${checks.length} comprobaciones · capturas en ${outDir}`);
emitirJson({ auditor: "audit-legible", objetivo: cual, checks });
process.exit(malos.length ? 1 : 0);
