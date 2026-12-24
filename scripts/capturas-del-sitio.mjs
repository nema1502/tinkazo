#!/usr/bin/env node
/**
 * Todas las fotos de los juegos que se ven en el sitio, con una sola orden: el mismo instante de cada juego, de noche y de día, en
 * todos los tamaños que piden las páginas. El momento elegido de cada uno, con cuánta gente y desde dónde se mira, está en
 * `lib/fotos-del-sitio.mjs`: si un juego cambia, se corre otra vez con su nombre y sale lo mismo con el dibujo nuevo.
 *
 *   pnpm build && node scripts/capturas-del-sitio.mjs                   # los ocho juegos y sus tarjetas para compartir
 *   pnpm build && node scripts/capturas-del-sitio.mjs trompo,wheel      # solo esos
 *
 * Salen de la escena fija (`?pose=<juego>`) en 3D, sin ningún nombre ni cartel. El reloj es virtual: la misma orden da la misma foto. No
 * hace falta placa de video (con `TINKAZO_GPU=1` va mucho más rápido) ni ffmpeg: los tamaños los hace el mismo Chrome. Sirve `dist/` por
 * su cuenta. Cada foto entra en el peso que dice su formato: si no entra, baja la calidad, y si ni así entra, se corta con error.
 *
 *   --crudas <carpeta>   guarda ahí cada toma entera, y la que ya está la usa sin abrir el juego: sirve para cambiar un recorte o un peso.
 *   --temas dark|light   --formatos mundos,portada,...,mundo,tarjetas   --base <url>   --raiz <carpeta donde escribe, la del proyecto si no se dice>
 *   --tantear 4,8,12     no escribe las fotos del sitio: saca una muestra de cada segundo, para elegir el momento. Con `--n`, `--calidad`,
 *                        `--abre 1.4`, `--vista 1600x900`, `--entera` (sin achicar) y `--salida <carpeta>`, que si no es `capturas/tanteo`.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { launch } from "./lib/browser.mjs";
import { DENSIDAD, ELEGIDAS, FORMATOS, TOMAS, archivosDe, encuadrar, recorteDe } from "./lib/fotos-del-sitio.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def = "") => (args.includes(nombre) ? (args[args.indexOf(nombre) + 1] ?? def) : def);
const suelto = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const juegos = suelto ? suelto.split(",") : Object.keys(ELEGIDAS);
const temas = opt("--temas", "dark,light").split(",");
/** El lugar vacío que se pone detrás de la gente cuando el aparato no puede con el 3D lo saca su propio guion, con sus momentos. */
const VACIO = "mundo", TARJETAS = "tarjetas", TODOS = [...Object.keys(FORMATOS), VACIO, TARJETAS];
const formatos = opt("--formatos", TODOS.join(",")).split(",");
const raiz = resolve(opt("--raiz", "."));
const tantear = opt("--tantear"), crudas = opt("--crudas");
const desconocido = [...juegos.filter((j) => !(j in ELEGIDAS)), ...formatos.filter((f) => !TODOS.includes(f))];
if (desconocido.length) {
  console.error(`No hay foto pensada para ${desconocido.join(", ")}. Juegos: ${Object.keys(ELEGIDAS).join(", ")}. Formatos: ${TODOS.join(", ")}.`);
  process.exit(2);
}

const dist = resolve(opt("--dist", "dist"));
let servidor = null;
let base = opt("--base").replace(/\/$/, "");
if (!base) {
  if (!existsSync(join(dist, "index.html"))) {
    console.error(`No está el sitio armado en ${dist}. Primero: pnpm build`);
    process.exit(2);
  }
  servidor = await servirComoVercel({ dist, vercel: {} });
  base = servidor.base;
}

/**
 * Va antes que el código de la página: un reloj que avanza por cuadro hasta la hora pedida y se queda ahí, dibujando, hasta que la foto
 * sale. Lejos de la hora salta de a un cuarto de segundo, y en el último tramo va de a poco, así la cámara llega como en el show. Los
 * lienzos no escriben: ni el nombre de nadie ni un cartel.
 *
 * Con la cara nueva el show siempre es de noche (`src/games/cara.ts`). La foto de día va en las páginas claras: ahí se saca la marca del
 * mundo antes de que se arme el estadio, que entonces le hace caso al tema.
 */
function preludio(deDia) {
  if (deDia) new MutationObserver(() => document.body?.removeAttribute("data-mundo")).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-mundo"] });
  const cuadro = window.requestAnimationFrame.bind(window), pendientes = new Map();
  let ahora = 0, id = 0, abre = -1;
  const foto = (window.__foto = { hasta: Infinity, cuadros: 0, desde: 0, lista: false, termino: false });
  window.requestAnimationFrame = (f) => (pendientes.set(++id, f), id);
  window.cancelAnimationFrame = (x) => void pendientes.delete(x);
  performance.now = () => ahora;
  CanvasRenderingContext2D.prototype.fillText = CanvasRenderingContext2D.prototype.strokeText = () => {};
  const vuelta = () => {
    const estadio = document.getElementById("stadium"), abierto = estadio?.style.display === "block";
    if (abre < 0 && abierto) abre = ahora;
    if (abre >= 0 && !abierto) foto.termino = true;
    const falta = abre < 0 ? 0 : foto.hasta - (ahora - abre);
    // Con la foto lista se queda quieta: sin placa, seguir dibujando no deja sacarla.
    if (abre >= 0 && falta <= 0 && foto.cuadros >= 4 && Date.now() - foto.desde > 2500) foto.lista = true;
    if (pendientes.size && !foto.lista) {
      const lote = [...pendientes.values()];
      pendientes.clear();
      if (abre >= 0 && falta <= 0) {
        // Ya es la hora: el tiempo casi no corre, y lo que todavía estaba bajando alcanza a dibujarse.
        if (!foto.cuadros++) foto.desde = Date.now();
        ahora += 0.01;
      } else ahora += abre < 0 ? 1000 / 60 : Math.min(falta, falta > 750 ? 250 : 1000 / 15);
      for (const f of lote) {
        try {
          f(ahora);
        } catch (e) {
          console.error(e);
        }
      }
    }
    cuadro(vuelta);
  };
  cuadro(vuelta);
}

/** En la foto queda solo el lugar en 3D: ni la franja de arriba, ni el relator, ni las etiquetas con nombre. */
const SOLO_EL_LUGAR = "#stadium > *:not(#tres-canvas):not(:has(#tres-canvas)), #pixi-canvas, .st-top, .commentary { visibility: hidden !important; }";

/** Llama a una función en la página con sus datos como argumentos. */
async function llamar(page, funcion, ...datos) {
  const { result } = await page.send("Runtime.evaluate", { expression: "globalThis" });
  const r = await page.send("Runtime.callFunctionOn", { functionDeclaration: funcion.toString(), objectId: result.objectId, arguments: datos.map((value) => ({ value })), returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

/**
 * Corta y achica una foto, y la guarda con la mejor calidad que entra en su peso. Corre adentro de Chrome.
 */
async function achicar(png, [x, y, w, h], [ancho, alto], tipo, tope, duro = tope, piso = 0.14) {
  const imagen = new Image();
  imagen.src = `data:image/png;base64,${png}`;
  await imagen.decode();
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const c = lienzo.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(imagen, x, y, w, h, 0, 0, ancho, alto);
  // Una foto grande aguanta una calidad baja mucho mejor que menos tamaño: comparado a tamaño real, los bordes siguen nítidos.
  // Primero se busca entrar en `tope` sin bajar de `piso`. Si no se puede, queda en esa calidad, hasta `duro` y ni un byte más.
  for (const [desde, hasta, max] of [[0.86, piso, tope], [piso, 0.14, duro]]) {
    for (let calidad = desde; calidad > hasta - 0.001; calidad -= 0.03) {
      const datos = lienzo.toDataURL(tipo, calidad), pesa = Math.floor((datos.length - datos.indexOf(",") - 1) * 0.75);
      if (pesa <= max) return { datos: datos.slice(datos.indexOf(",") + 1), pesa, calidad: Math.round(calidad * 100) };
    }
  }
  return null;
}

const ESPERA = Number(process.env.TINKAZO_GPU === "1" ? 60_000 : 420_000);
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9391), width: 1700, height: 1200 });
const taller = await chrome.open("about:blank");
let mal = 0;
const hechas = new Set();

/** Abre el juego, lo lleva a cada hora de `horas` y le saca la foto. */
async function fotografiar(juego, tema, { n, semilla, calidad = "alta", abre = 1, corre: [x, y] = [0, 0] }, [ancho, alto], horas, alSalir, densidad = 1) {
  const page = await chrome.open("about:blank");
  try {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "prefers-color-scheme", value: tema }] });
    await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: densidad, mobile: false });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${preludio.toString()})(${tema === "light"})` });
    if (abre !== 1 || x || y) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${encuadrar.toString()})(${Number(abre)}, ${Number(x)}, ${Number(y)})` });
    const url = new URL(base);
    url.search = new URLSearchParams({ pose: juego === "race" ? "1" : juego, motor: "3d", calidad, temporada: "ninguna", lang: "es", theme: tema, n: String(n), ...(semilla ? { semilla } : {}) }).toString();
    await page.send("Page.navigate", { url: url.href });
    await page.waitFor("window.__foto && document.head", 30_000);
    await llamar(page, (css) => {
      const hoja = document.createElement("style");
      hoja.textContent = css;
      document.head.append(hoja);
    }, SOLO_EL_LUGAR);
    for (const hora of horas) {
      await llamar(page, (h) => void Object.assign(window.__foto, { hasta: h, cuadros: 0, lista: false }), hora * 1000);
      const t0 = Date.now();
      const r = await page.waitFor("window.__foto.termino || (window.__foto.lista && document.getElementById('tres-canvas'))", ESPERA);
      if (!r.ok) throw new Error(`no llegó al segundo ${hora}`);
      if (await page.eval("window.__foto.termino")) return void console.log(`  ${juego}: a los ${hora} s ya terminó`);
      const { data } = await page.send("Page.captureScreenshot", { format: "png" }, 90_000);
      await alSalir(data, hora);
      if (tantear) console.log(`  ${juego} ${tema} ${hora} s, en ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  } finally {
    await page.send("Page.close", {}, 5000).catch(() => {});
  }
}

function guardar(archivo, { datos, pesa, calidad }) {
  mkdirSync(dirname(archivo), { recursive: true });
  writeFileSync(archivo, Buffer.from(datos, "base64"));
  console.log(`  ✓ ${archivo.slice(raiz.length + 1).replaceAll("\\", "/")} (${(pesa / 1000).toFixed(1)} kB, calidad ${calidad})`);
}

try {
  for (const juego of juegos) for (const tema of temas) for (let vuelta = 1; vuelta <= 2; vuelta++) {
    const elegida = ELEGIDAS[juego];
    try {
      if (tantear) {
        const vista = opt("--vista", "1600x900").split("x").map(Number), n = Number(opt("--n", String(elegida.n)));
        await fotografiar(juego, tema, { ...elegida, n, ...(opt("--calidad") ? { calidad: opt("--calidad") } : {}), ...(opt("--abre") ? { abre: Number(opt("--abre")) } : {}) }, vista, tantear.split(",").map(Number), async (png, hora) => {
          const ancho = args.includes("--entera") ? vista[0] : 960, alto = Math.round((ancho * vista[1]) / vista[0]);
          guardar(join(resolve(opt("--salida", "capturas/tanteo")), `${juego}-${tema}-${vista[0]}x${vista[1]}-n${n}-${String(hora).padStart(4, "0")}.jpg`), await llamar(taller, achicar, png, [0, 0, ...vista], [ancho, alto], "image/jpeg", 900_000));
        });
        break;
      }
      for (const [nombre, vista] of Object.entries(TOMAS)) {
        const salen = archivosDe(juego, tema).filter((a) => a.toma === nombre && formatos.includes(a.formato) && !hechas.has(a.archivo));
        if (!salen.length) continue;
        // Un mismo cuadro puede ir en varios tamaños: se abre una sola vez por hora.
        const horas = [...new Set(salen.map((a) => a.en))].sort((a, b) => a - b), densidad = DENSIDAD[nombre] ?? 1;
        const cruda = (hora) => join(resolve(crudas), `${juego}-${tema}-${nombre}-${hora}.png`), ya = (hora) => crudas !== "" && existsSync(cruda(hora));
        const alSalir = async (png, hora) => {
          if (crudas && !ya(hora)) {
            mkdirSync(resolve(crudas), { recursive: true });
            writeFileSync(cruda(hora), Buffer.from(png, "base64"));
          }
          for (const a of salen.filter((s) => s.en === hora)) {
            const foto = await llamar(taller, achicar, png, recorteDe(a, vista).map((v) => v * densidad), a.tam, "image/webp", a.tope, a.duro, a.piso);
            // Una que no entra no frena a las demás, y repetirla daría lo mismo.
            hechas.add(a.archivo);
            if (foto) guardar(join(raiz, a.archivo), foto);
            else mal += console.log(`  ✗ ${a.archivo} no entra en ${a.duro} bytes`) ?? 1;
          }
        };
        for (const hora of horas.filter(ya)) await alSalir(readFileSync(cruda(hora)).toString("base64"), hora);
        const faltan = horas.filter((h) => !ya(h));
        if (faltan.length) await fotografiar(juego, tema, elegida, vista, faltan, alSalir, densidad);
      }
      break;
    } catch (e) {
      // Una máquina sin placa a veces no contesta a tiempo: lo que faltó se prueba una vez más.
      console.log(`  ✗ ${juego} ${tema}: ${e.message}${vuelta === 1 ? ". Otra vez" : ""}`);
      if (vuelta === 2) mal++;
    }
  }
  await chrome.close();
  /** Las que salen de su propio guion, con sus momentos. */
  const aparte = async (guion, ...suyos) => {
    const codigo = await new Promise((listo) => spawn(process.execPath, [join(import.meta.dirname, guion), ...suyos], { stdio: "inherit" }).once("exit", listo));
    if (codigo !== 0) mal++;
  };
  if (!tantear && formatos.includes(VACIO)) await aparte("capturas-mundo.mjs", juegos.join(","), "--base", base, "--out", join(raiz, "public", "juegos", "mundo"), "--temas", temas.join(","));
  // Las tarjetas para compartir llevan la carrera de fondo.
  if (!tantear && formatos.includes(TARJETAS) && juegos.includes("race")) await aparte("capturas-de-tarjetas.mjs", "--raiz", raiz);
} finally {
  await chrome.close();
  await servidor?.cerrar();
}
process.exit(mal ? 1 : 0);
