#!/usr/bin/env node
/**
 * Lo que hay que comprobar en Didit antes de prender Mostrar que uno es quien dice (`IDENTIDAD`), y después de cada cambio del flujo.
 * El servicio no recibe la fecha de nacimiento, así que los 18 años se cuidan solo en el flujo: si ahí falta, nadie más lo nota. Y sin el paso
 * que anota desde qué conexión se hizo, no se confirma a nadie. Mira también que el sitio publicado dé el vale de la conexión IPv4
 * (`src/identidad/vale-ipv4.ts`), que es lo que deja comparar a quien sale por IPv6.
 *
 *   node workers/patrocinio/revisar-didit.mjs             lee la última versión publicada del flujo y dice qué le falta. No cambia nada
 *   node workers/patrocinio/revisar-didit.mjs --ensayo    además abre, lee, termina y borra una revisión de mentira con el mismo cliente que
 *                                                         usa el servicio. Solo con la clave de la parte de prueba: la real lo rechaza
 *
 * `DIDIT_CLAVE`, `DIDIT_FLUJO` e `IDENTIDAD_VALE_SECRETO` salen del entorno. Ninguno se imprime ni se guarda. Sale con 0 si está todo, con 1 si algo falta y con 2
 * si no se pudo mirar.
 */
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SERVIDOR = "https://verification.didit.me";
export const EDAD_MINIMA = 18;
/** Cuánto se tiene que parecer el nombre escrito al del documento, y la persona a la foto, de 0 a 100. */
export const NOMBRE_MINIMO = 90;
export const PARECIDO_MINIMO = 60;
/** Donde el sitio firma el vale. */
export const RUTA_DEL_VALE = "https://tinkazo.app/api/conexion";
/** Lo que su API no deja mirar. */
export const A_MANO = ["que el documento vaya primero y su paso no saque la selfie con la cámara de adelante: el permiso tiene que salir después del documento, o no se confirma a nadie", `que el nombre tenga que parecerse ${NOMBRE_MINIMO} o más (Name match score threshold, en el paso del documento)`, "que el permiso para las fotos se pida siempre (Biometric consent, Always): sin él no se confirma a nadie"];
const MAX_PAGINAS = 20;
const objeto = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});

/** Las configuraciones de un paso: las de cada vez que está si el flujo es un dibujo de pasos, o la del flujo entero. */
function delPaso(detalle, claves) {
  if (!detalle.workflow_graph) return [detalle];
  const salida = [];
  const mirar = (x) => {
    if (!x || typeof x !== "object") return;
    if (claves.includes(String(x.feature ?? x.feature_type ?? "").toUpperCase())) salida.push(objeto(x.config));
    for (const y of Object.values(x)) mirar(y);
  };
  mirar(detalle.workflow_graph);
  return salida;
}

/** Todas las edades mínimas por país o por estado, estén a la altura que estén. */
function edadesPorLugar(x) {
  if (!x || typeof x !== "object") return [];
  return Object.entries(x).flatMap(([k, v]) => (k === "minimum_age" ? [v] : edadesPorLugar(v)));
}

/** Lo que le falta a un flujo, en palabras. Vacío si está bien. Lo que Didit no diga cuenta como que falta. */
export function faltaEnElFlujo(detalle) {
  const d = objeto(detalle);
  const falta = [];
  if (d.status !== "published" || d.is_archived === true) falta.push("no está publicado");
  const pasos = String(d.features ?? "").toUpperCase();
  for (const [nombre, claves] of [["el documento", ["OCR", "ID_VERIFICATION"]], ["que sea una persona viva", ["LIVENESS"]], ["que la cara sea la del documento", ["FACE_MATCH"]], ["desde qué conexión se hizo", ["IP_ANALYSIS"]]]) if (!pasos.split(/[^A-Z_]+/).some((p) => claves.includes(p))) falta.push(`falta el paso: ${nombre}`);
  const configs = delPaso(d, ["OCR", "ID_VERIFICATION"]);
  if (configs.length === 0) falta.push("no se encontró el paso del documento");
  for (const c of configs) {
    if (c.is_age_restrictions_enabled !== true) falta.push("la edad mínima no está prendida");
    if (!(Number.isInteger(c.minimum_age) && c.minimum_age >= EDAD_MINIMA)) falta.push(`la edad mínima general no es de ${EDAD_MINIMA}`);
    if (edadesPorLugar(c.age_restrictions_by_country).some((e) => !(Number.isInteger(e) && e >= EDAD_MINIMA))) falta.push(`algún país tiene una edad mínima menor de ${EDAD_MINIMA}`);
    if (c.minimum_age_action !== "DECLINE") falta.push("la edad no rechaza");
    if (c.expected_details_mismatch_action !== "DECLINE") falta.push("un nombre que no coincide no rechaza");
    // Su documentación no dice si es este el que compara con el nombre escrito: si está y es flojo, falta. Si no está, se mira a mano.
    const nombre = c.id_verification_name_match_score_threshold;
    if (Number.isFinite(nombre) && nombre < NOMBRE_MINIMO) falta.push(`el nombre se da por igual con menos de ${NOMBRE_MINIMO}`);
    // Con cualquiera de las dos, Didit pide el permiso para las fotos antes del documento y el servicio no confirma a nadie. Un flujo nuevo las trae.
    if (c.is_document_selfie_portrait_match_enabled === true || c.document_selfie_face_search_enabled === true) falta.push("el paso del documento saca la selfie con la cámara de adelante: el permiso sale antes del documento y no se confirma a nadie");
  }
  const caras = delPaso(d, ["FACE_MATCH"]);
  if (caras.length === 0) falta.push("no se encontró el paso de la cara");
  for (const c of caras) if (!(c.face_match_score_review_threshold >= PARECIDO_MINIMO)) falta.push(`el parecido con la foto del documento se da por bueno con menos de ${PARECIDO_MINIMO}`);
  return [...new Set(falta)];
}

/** La última versión publicada de ese flujo, entera. Null si no hay ninguna. Lanza si Didit no contesta. */
export async function leerFlujo({ clave, flujo, fetch: pedir = fetch }) {
  const leer = async (ruta) => {
    const r = await pedir(`${SERVIDOR}${ruta}`, { headers: { "x-api-key": clave, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (r.status !== 200) throw new Error(`Didit contestó ${r.status}`);
    return r.json();
  };
  const versiones = [];
  for (let pagina = 0, ruta = "/v3/workflows/"; ruta; pagina++) {
    if (pagina >= MAX_PAGINAS) throw new Error("la lista de flujos no termina");
    const { results, next } = await leer(ruta);
    versiones.push(...(Array.isArray(results) ? results : []));
    // De la página que sigue vale solo la ruta: la clave no sale a otro servidor.
    const sigue = next ? new URL(next, SERVIDOR) : null;
    ruta = sigue ? `${sigue.pathname}${sigue.search}` : null;
  }
  const publicada = versiones.filter((v) => v.workflow_id === flujo && v.status === "published").sort((a, b) => b.version - a.version)[0];
  return publicada ? leer(`/v3/workflows/${encodeURIComponent(publicada.uuid)}/`) : null;
}

/** La vuelta entera contra la parte de prueba. Devuelve lo que no salió. `didit` es el cliente del servicio. */
export async function ensayar({ didit, clave, flujo, fetch: pedir = fetch }) {
  const fallas = [];
  const intento = randomBytes(16).toString("hex");
  const a = await didit.abrir({ intento, nombre: "Ana", apellido: "Prueba", idioma: "es", vuelta: "https://tinkazo.app/" });
  if (!a.ok) return [`abrir: ${a.codigo}`];
  try {
    const antes = await didit.leer(a.sesion);
    // Antes que nada: con una clave real no se termina ninguna de mentira.
    if (!antes.ok || antes.decision.ambiente !== "sandbox") return ["no es la parte de prueba"];
    if (antes.decision.status !== "Not Started") fallas.push(`recién abierta dice ${antes.decision.status}`);
    const s = await pedir(`${SERVIDOR}/v3/session/${a.sesion}/simulate/`, { method: "POST", headers: { "x-api-key": clave, "Content-Type": "application/json" }, body: JSON.stringify({ scenario: "approve" }), redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (s.status >= 300) fallas.push(`terminarla: ${s.status}`);
    const luego = await didit.leer(a.sesion);
    if (!luego.ok || luego.decision.status !== "Approved") fallas.push(`terminada dice ${luego.ok ? luego.decision.status : luego.codigo}`);
    else if (luego.decision.intento !== intento || luego.decision.flujo !== flujo) fallas.push("no vuelve con nuestro intento o nuestro flujo");
  } finally {
    // Pase lo que pase, no queda nada allá.
    const revision = await didit.borrarRevision(a.sesion, intento);
    if (!revision.ok) fallas.push(`borrarla: ${revision.codigo}`);
    const ficha = await didit.borrarFicha(intento);
    if (!ficha.ok) fallas.push(`borrar la ficha: ${ficha.codigo}`);
  }
  return fallas;
}

/** Un módulo del servicio, cargado desde su código. */
async function delServicio(archivo) {
  const { runnerImport } = await import("vite");
  return (await runnerImport(fileURLToPath(new URL(`./src/identidad/${archivo}`, import.meta.url)), { configFile: false })).module;
}

/** El mismo cliente que usa el servicio. */
export async function clienteDelServicio({ clave, flujo, fetch: pedir = fetch }) {
  return (await delServicio("didit.ts")).clienteDeDidit({ clave, flujo, fetch: pedir, reloj: () => Date.now() });
}

/** Lo que le falta al vale que da el sitio, con un solo pedido y leído como lo lee el servicio. */
export async function faltaEnElVale({ secreto, fetch: pedir = fetch, reloj = () => Date.now() }) {
  if (!secreto) return ["no está IDENTIDAD_VALE_SECRETO en el entorno"];
  const { leerVale } = await delServicio("vale-ipv4.ts");
  try {
    const r = await pedir(RUTA_DEL_VALE, { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (r.status !== 200) return [`el sitio contestó ${r.status}`];
    return (await leerVale(objeto(await r.json()).vale, reloj(), secreto)) ? [] : ["el vale que da el sitio no sirve: no es de una IPv4, venció o tiene otro secreto"];
  } catch {
    return ["el sitio no contestó un vale"];
  }
}

async function correr() {
  const clave = (process.env.DIDIT_CLAVE ?? "").trim();
  const flujo = (process.env.DIDIT_FLUJO ?? "").trim().toLowerCase();
  if (!clave || !flujo) {
    console.error("Faltan DIDIT_CLAVE o DIDIT_FLUJO en el entorno.");
    return 2;
  }
  const detalle = await leerFlujo({ clave, flujo });
  const falta = detalle ? faltaEnElFlujo(detalle) : ["ese flujo no tiene ninguna versión publicada"];
  console.log(falta.length ? `FALLA el flujo\n${falta.map((f) => `  - ${f}`).join("\n")}` : `OK el flujo: los cuatro pasos, ${EDAD_MINIMA} años como mínimo y el nombre que no coincide se rechaza`);
  console.log(`A MANO en la consola de Didit\n${A_MANO.map((x) => `  - ${x}`).join("\n")}`);
  let fallas = [];
  if (process.argv.includes("--ensayo")) {
    fallas = await ensayar({ didit: await clienteDelServicio({ clave, flujo }), clave, flujo });
    console.log(fallas.length ? `FALLA el ensayo\n${fallas.map((f) => `  - ${f}`).join("\n")}` : "OK el ensayo: se abrió, se leyó, se terminó y se borró");
  } else {
    // En la parte de prueba no hace falta: ahí se corre sin él.
    fallas = await faltaEnElVale({ secreto: (process.env.IDENTIDAD_VALE_SECRETO ?? "").trim() });
    console.log(fallas.length ? `FALLA el vale\n${fallas.map((f) => `  - ${f}`).join("\n")}` : "OK el vale de la conexión IPv4");
  }
  return falta.length || fallas.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  correr().then(
    (codigo) => (process.exitCode = codigo),
    (e) => {
      console.error(`No se pudo mirar: ${e instanceof Error ? e.message : "falla"}`);
      process.exitCode = 2;
    },
  );
}
