/**
 * Una corrida de `scripts/audit-comprension.mjs`: abre la escena fija de un juego con el grabador adentro (`comprension-pagina.mjs`) y trae lo que vio.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { sleep } from "./browser.mjs";
import { GUION } from "./comprension-pagina.mjs";

/** Las dos pantallas, un proyector y un celular parado, y la calidad con que un equipo común de cada uno dibuja el 3D (`nivelInicial3D`, `src/games/tres/calidad.ts`). */
export const PANTALLAS = { 1080: { ancho: 1920, alto: 1080, movil: false, calidad: "alta" }, 390: { ancho: 390, alto: 844, movil: true, calidad: "media" } };
/** Hasta cuántas personas admite cada juego en el selector, donde son menos de sesenta (`RANGOS`, `src/ui/recomendar.ts`). */
export const ADMITE = { trompo: 14, sapo: 40 };
/** La semilla número `i`: la misma lista de siempre, así dos corridas miran lo mismo. */
export const semillaDe = (i) => createHash("sha256").update(`semilla-${i}`).digest("hex");
/**
 * La carrera se mide con la calidad mínima: corren las mismas llamas, con los mismos nombres y en los mismos lugares, y en la alta, sin placa de video, un
 * show con sesenta personas tarda más de dos minutos. Los demás van con la de un equipo común, porque la Piñata muestra a más o menos gente según el equipo.
 */
const LIVIANOS = { race: "minima" };
/** Lo que se espera a un show entero, en milisegundos. Con el reloj apurado tarda unos segundos. */
const TOPE_MS = Number(process.env.TINKAZO_TOPE_MS || 60_000);

/**
 * La escena fija de un caso. `calidad` va fija: algunos juegos muestran a menos gente en un equipo que no da más, y sin decirla el número dependería de la
 * máquina que mide. Sin pedir otra, es la de un equipo común.
 */
export function direccion(base, { juego, n, nw, semilla, motor = "", romper = "", foto = "", calidad = "", pantalla = 1080 }) {
  const s = semillaDe(semilla), u = new URL("/", base);
  for (const [k, v] of Object.entries({ pose: juego === "race" ? "1" : juego, semilla: s, ganador: s, n, nw, pace: "normal", lang: "es", mundo: "1", auditar: "comprension,nino,marcas,3d,encuadre", motor, romper, foto, calidad: calidad || LIVIANOS[juego] || PANTALLAS[pantalla].calidad })) if (v !== "") u.searchParams.set(k, String(v));
  return u.href;
}

/** Los casos de un juego en una pantalla: cada cantidad de gente con cada cantidad de premios y cada semilla. Donde el juego admite menos gente, va la que admite. */
export function casosDe({ juego, pantalla, gente, premios, semillas, ...mas }) {
  const cuantas = [...new Set(gente.map((n) => Math.min(n, ADMITE[juego] ?? Infinity)))], casos = [];
  for (const n of cuantas) for (const nw of premios) if (nw < n) for (let semilla = 1; semilla <= semillas; semilla++) casos.push({ juego, pantalla, n, nw, semilla, ...mas });
  return casos;
}

/** Por qué no vale lo que se grabó, o vacío si vale. Un juego que se cae al dibujar deja a la vista lo último que quedó, y eso no se mide. */
export function noVale(r) {
  if (r.falla) return `el grabador falló ${r.fallas} veces: ${r.falla}`;
  if (r.errores) return `el juego falló ${r.errores} veces al dibujar: ${r.error}`;
  if (!r.cara) return "la escena de quien ganó no se abrió: salió el cartel del estadio, que no es lo que ve la gente";
  return "";
}

/** Corre un caso y devuelve lo grabado. Con `foto` y `captura`, además guarda lo que se veía ahí. */
export async function correr(br, base, caso, captura = "") {
  const { ancho, alto, movil } = PANTALLAS[caso.pantalla], page = await br.open("about:blank", { ventana: true });
  try {
    await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: movil });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: GUION });
    await page.send("Page.navigate", { url: direccion(base, caso) });
    const ok = await page.waitFor("window.__comprension && window.__comprension.listo", TOPE_MS);
    if (captura && ok.ok) {
      await sleep(400);
      const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
      writeFileSync(captura, Buffer.from(data, "base64"));
    }
    const r = JSON.parse(await page.eval("JSON.stringify({ ...window.__comprension, pose: window.__pose || null, motor: document.getElementById('stadium')?.dataset.motor || null, t: window.__nino ? window.__nino.t() : null })"));
    if (!ok.ok) throw new Error(`el show no terminó en ${TOPE_MS / 1000} s (iba por el segundo ${r.t}${r.falla ? `, ${r.falla}` : ""}${page.exceptions.length ? `, ${page.exceptions[0]}` : ""})`);
    // Para una foto el show se para antes, y no hay nada que medir.
    const mal = caso.foto ? "" : noVale(r);
    if (mal) throw new Error(`${mal}${page.exceptions.length ? `. Además: ${page.exceptions[0]}` : ""}`);
    return { ...r, caso };
  } finally {
    await page.send("Page.close").catch(() => undefined);
  }
}
