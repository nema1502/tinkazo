#!/usr/bin/env node
/**
 * Devolver la inscripción de una campaña sin perder plata, o solo mirar quién la pagó. Es para quien opera: no mueve plata,
 * no firma nada y no lee archivos de entorno.
 *
 *   node scripts/devolver-inscripcion.mjs <archivo de campaña> --mirar [--cuenta G...] [--json]
 *   node scripts/devolver-inscripcion.mjs <archivo de campaña> --ref devolucion-0001 [--cuenta G...] [--base <portero>] [--json]
 *
 * El archivo es el firmado (`{ texto, firma }`, se toma `texto`) o la campaña suelta, con su `evento` y su `organizadora`.
 * `--cuenta` es la cuenta de Tinkazo que recibe el pago (`VITE_COMISION_CUENTA` si no viene).
 *
 * - `--mirar` lista los pagos que llegaron con la nota del evento (de quién, cuánto, cuándo y su hash), sin tocar el portero. Así
 *   se sabe quién pagó una campaña que trae `aforo`, que `campana-comision.mjs` no calcula.
 * - Con `--ref`, primero le pide al portero que quite los sorteos sin usar que dio el acceso de esa campaña
 *   (`POST /v1/admin/campanas/devolver`, con la clave de cupones de `TINKAZO_CUPONES_TOKEN`) y que no vuelva a darlo, y después
 *   dice cuánto devolver de cada pago: lo pagado menos la parte de los sorteos ya usados (con 3 dados y 1 usado, dos tercios).
 *   Repetirlo da los mismos números: el portero recuerda la primera vez. La plata la devuelve a mano quien tiene la llave de la
 *   cuenta que recibe, a la cuenta que pagó.
 *
 * Salida: 0 listo, 1 uso o archivo malo, 2 no se pudo mirar la red o el portero no contestó, 3 el portero no la devuelve
 * (otra cuenta).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SALIDA = { listo: 0, uso: 1, noSePudo: 2, rechazada: 3 };
const PORTERO = "https://pm.tinkazo.app";
const CLAVE_MINIMA = 32;
const ES_CUENTA = /^G[A-Z2-7]{55}$/;
const ES_EVENTO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const ES_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** Hasta cuándo atrás se miran los pagos con la nota: más que los 30 días en que la sala los cuenta. */
export const DIAS_DE_PAGOS = 60;
const DOLAR = 10_000_000n;
const CENTAVO = 100_000n;

/** Lee los argumentos. Devuelve las opciones o `{ error }`, sin escribir ningún valor. */
export function leerOpciones(argv, env = {}) {
  const o = { archivo: null, mirar: false, json: false, ref: null, cuenta: "", base: PORTERO };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mirar") o.mirar = true;
    else if (a === "--json") o.json = true;
    else if (a === "--ref" || a === "--cuenta" || a === "--base") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) return { error: `a ${a} le falta el valor` };
      o[a.slice(2)] = v;
    } else if (a.startsWith("--")) return { error: `no conozco la opción ${a}` };
    else if (o.archivo === null) o.archivo = a;
    else return { error: "se espera un solo archivo" };
  }
  if (o.archivo === null) return { error: "falta el archivo de la campaña" };
  if (o.cuenta === "") o.cuenta = String(env.VITE_COMISION_CUENTA ?? "").trim();
  if (!ES_CUENTA.test(o.cuenta)) return { error: "falta la cuenta que recibe (--cuenta o VITE_COMISION_CUENTA)" };
  if (o.mirar === (o.ref !== null)) return { error: "va --mirar o --ref, uno solo" };
  if (o.ref !== null && !ES_REF.test(o.ref)) return { error: "--ref va con letras, números, punto, guion o guion bajo" };
  o.base = o.base.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[A-Za-z0-9.:-]+$/.test(o.base)) return { error: "--base no es una dirección" };
  return o;
}

/** El evento y la cuenta de quien organiza de un archivo de campaña, firmado o suelto. `null` si no los trae. */
export function leerCampana(crudo) {
  let x;
  try {
    x = JSON.parse(crudo);
    if (x && typeof x === "object" && typeof x.texto === "string" && typeof x.firma === "string") x = JSON.parse(x.texto);
  } catch {
    return null;
  }
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  if (typeof x.evento !== "string" || !ES_EVENTO.test(x.evento)) return null;
  if (typeof x.organizadora !== "string" || !ES_CUENTA.test(x.organizadora)) return null;
  return { evento: x.evento, organizadora: x.organizadora };
}

/**
 * Lo que se devuelve de un pago: la parte de los sorteos sin usar, al centavo y hacia abajo. Sin sorteos dados (la sala nunca dio
 * el acceso), el pago entero.
 */
export function aDevolver(monto, dados, usados) {
  if (dados <= 0) return monto;
  const sinUsar = BigInt(Math.max(0, dados - Math.min(usados, dados)));
  return ((monto * sinUsar) / BigInt(dados) / CENTAVO) * CENTAVO;
}

const dolares = (m) => `${m / DOLAR},${(m % DOLAR).toString().padStart(7, "0").slice(0, 2)}`;
const fecha = (s) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

/**
 * El informe. `modulos` son los de `src` que comparten el sitio y el guion (`comision` y `red`); `pedirPortero` hace el pedido al
 * portero y devuelve `{ estado, cuerpo }`, o lanza si no contesta. El portero va primero: los sorteos se quitan antes de devolver.
 */
export async function informe(o, campana, { modulos: m, pedirPortero, fetch: fetchF = fetch, ahora = Date.now() }) {
  const nota = m.comision.notaDeLaComision(campana.evento);
  const base = { evento: campana.evento, organizadora: campana.organizadora, nota };
  let portero = null;
  if (!o.mirar) {
    let r;
    try {
      r = await pedirPortero("/v1/admin/campanas/devolver", { cuenta: campana.organizadora, evento: campana.evento, ref: o.ref });
    } catch {
      return { ...base, salida: SALIDA.noSePudo, problema: "el portero no contestó: no devuelvas nada todavía" };
    }
    if (r.estado === 409) return { ...base, salida: SALIDA.rechazada, problema: "el portero dice que ese evento dio su acceso a otra cuenta: no se devuelve" };
    if (r.estado !== 200) return { ...base, salida: SALIDA.noSePudo, problema: `el portero contestó ${r.estado}: no devuelvas nada todavía` };
    portero = { dados: Number(r.cuerpo.dados), usados: Number(r.cuerpo.usados), quitados: Number(r.cuerpo.quitados), repetido: r.cuerpo.repetido === true };
  }
  const desde = Math.floor(ahora / 1000) - DIAS_DE_PAGOS * 86_400;
  const lectura = await m.red.listarLosPagosDeLaComision({ cuenta: o.cuenta, nota, desde, origen: null }, { fetch: fetchF });
  const pagos = lectura.pagos.map((p) => ({
    ...p,
    devolver: portero === null ? null : aDevolver(p.monto, portero.dados, portero.usados),
  }));
  const suma = pagos.reduce((a, p) => a + p.monto, 0n);
  const devolver = portero === null ? null : pagos.reduce((a, p) => a + (p.devolver ?? 0n), 0n);
  return {
    ...base,
    portero,
    pagos,
    suma,
    devolver,
    completa: lectura.completa,
    salida: lectura.completa ? SALIDA.listo : SALIDA.noSePudo,
    ...(lectura.completa ? {} : { problema: "no se pudo mirar toda la red: probá de nuevo, repetir no cambia nada en el portero" }),
  };
}

/** El informe para leer. */
export function textoDelInforme(i) {
  const l = [`Evento ${i.evento}, nota ${i.nota}, de ${i.organizadora}`];
  if (i.portero) {
    const p = i.portero;
    l.push(`Portero: ${p.dados} sorteos dados, ${p.usados} usados, ${p.quitados} quitados${p.repetido ? " (ya se había devuelto: mismos números)" : ""}. El evento ya no da acceso.`);
  }
  if (i.pagos) {
    if (i.pagos.length === 0) l.push("No llegó ningún pago con esa nota.");
    for (const p of i.pagos) {
      const parte = p.devolver === null ? "" : `, devolver ${dolares(p.devolver)}`;
      l.push(`  ${dolares(p.monto)} de ${p.de} el ${fecha(p.cuando)} (${p.hash})${parte}`);
    }
    l.push(`Pagado: ${dolares(i.suma)}${i.devolver === null ? "" : `. A devolver, a la cuenta de cada pago y con la misma nota: ${dolares(i.devolver)}`}`);
  }
  if (i.problema) l.push(`Atención: ${i.problema}`);
  return l.join("\n");
}

async function cargarModulos() {
  const { runnerImport } = await import("vite");
  const cargar = async (ruta) => (await runnerImport(fileURLToPath(new URL(ruta, import.meta.url)), { configFile: false, logLevel: "silent" })).module;
  const [comision, red] = await Promise.all([cargar("../src/campana/comision.ts"), cargar("../src/campana/comision-red.ts")]);
  return { comision, red };
}

const aTexto = (x) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);

async function principal() {
  const o = leerOpciones(process.argv.slice(2), process.env);
  if (o.error) {
    console.error(`${o.error}. Uso: node scripts/devolver-inscripcion.mjs <archivo de campaña> (--mirar | --ref <ref>) [--cuenta G...] [--base url] [--json]`);
    return SALIDA.uso;
  }
  let campana = null;
  try {
    campana = leerCampana(readFileSync(resolve(o.archivo), "utf8"));
  } catch {
    campana = null;
  }
  if (campana === null) {
    console.error("el archivo no es una campaña con su evento y la cuenta de quien organiza");
    return SALIDA.uso;
  }
  const clave = String(process.env.TINKAZO_CUPONES_TOKEN ?? "");
  if (!o.mirar && clave.length < CLAVE_MINIMA) {
    console.error("falta la clave de cupones: cargala en TINKAZO_CUPONES_TOKEN (no la pegues en el comando)");
    return SALIDA.uso;
  }
  const pedirPortero = async (ruta, cuerpo) => {
    const r = await fetch(`${o.base}${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${clave}` },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15_000),
    });
    return { estado: r.status, cuerpo: await r.json().catch(() => ({})) };
  };
  const i = await informe(o, campana, { modulos: await cargarModulos(), pedirPortero });
  console.log(o.json ? aTexto(i) : textoDelInforme(i));
  return i.salida;
}

const directo = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (directo) process.exitCode = await principal();
