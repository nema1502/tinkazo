#!/usr/bin/env node
/**
 * Devolver la inscripción de una campaña sin perder plata, o solo mirar quién la pagó. Es para quien opera: no mueve plata,
 * no firma nada y no lee archivos de entorno.
 *
 *   node scripts/devolver-inscripcion.mjs <archivo de campaña> --mirar [--cuenta G...] [--cobros G...] [--json]
 *   node scripts/devolver-inscripcion.mjs <archivo de campaña> --ref devolucion-0001 --lista sellada|sin-sellar [--varios] [--cuenta G...] [--cobros G...] [--base <portero>] [--json]
 *
 * El archivo es el firmado (`{ texto, firma }`, se toma `texto`) o la campaña suelta, con su `evento` y su `organizadora`.
 * `--cuenta` es la cuenta de Tinkazo que recibe el pago (`VITE_COMISION_CUENTA` si no viene) y `--cobros` la de cobros, que en esa misma
 * transacción recibe el costo del camino (`VITE_RETIRO_CUENTA` si no viene). Quien pagó 6,99 mandó 6,49 a una y 0,50 a la otra: lo pagado, y lo
 * que se devuelve, es la suma de las dos.
 *
 * - `--mirar` lista los pagos que llegaron con la nota del evento (de quién, cuánto, cuándo y su hash) y, aparte, las salidas hacia
 *   quien pagó sin esa nota, sin tocar el portero. Así se sabe quién pagó una campaña que trae `aforo`, que `campana-comision.mjs`
 *   no calcula.
 * - Con `--ref`, primero mira la red: si no hay ningún pago de ese evento (el archivo o la cuenta no son los que van) o la lectura
 *   quedó a medias, sale sin tocar el portero, porque marcarlo no se deshace. Con los pagos a la vista le pide al portero que quite
 *   los sorteos sin usar que dio el acceso de esa campaña (`POST /v1/admin/campanas/devolver`, con la clave de cupones de
 *   `TINKAZO_CUPONES_TOKEN`) y que no vuelva a darlo, y después dice cuánto devolver de cada pago, menos lo que ya salió de la cuenta que cobra hacia quien pagó con la
 *   misma nota. Repetirlo da los mismos números del portero y descuenta lo ya devuelto: dice cuánto falta. Las salidas hacia quien
 *   pagó sin esa nota se listan aparte, sin restarlas. Lo que salió con la nota hacia una cuenta que no figura entre quienes
 *   pagaron se avisa con ATENCIÓN y tampoco se resta (solo con la lectura entera y con pagos a la vista). La plata la devuelve
 *   a mano quien tiene la llave de la cuenta que recibe.
 * - Con `--ref` va siempre `--lista`: si la lista de esa campaña se selló o no, mirado antes. El portero no lo puede saber: el evento pagado
 *   se pudo gastar en una prueba, y la lista se pudo sellar con otro sorteo de la cuenta. Es la regla de los términos (`tmComisionDevuelve`):
 *   `sin-sellar` se devuelve entero, y `sellada` no se devuelve ni se toca el portero, porque marcarlo no se deshace.
 * - `--varios`, solo con `--lista sellada`, es para un pago de antes, que dio varios eventos: se devuelve la parte de los que quedan sin usar
 *   (con 3 dados y 1 usado, dos tercios).
 * - Nunca dice un monto a devolver si la lectura de la red quedó incompleta o el portero contestó números que no se pueden calcular.
 *
 * Salida: 0 listo, 1 uso, archivo malo o ningún pago de ese evento con `--ref`, 2 no se pudo mirar toda la red, el portero no
 * contestó o sus números no sirven, 3 el portero no la devuelve (otra cuenta).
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
/** Lo que el portero no puede saber: sus `usados` son los sorteos del acceso de ESTE evento, no si su lista se selló ni con qué sorteo. */
export const AVISO_DE_USADOS =
  "Antes de devolver con --ref, mirá que la lista de esta campaña no se haya sellado. El portero cuenta solo los sorteos del acceso de este evento: una lista sellada con otro sorteo de la cuenta sale con 0 usados, y se devolvería de más.";

/** Lee los argumentos. Devuelve las opciones o `{ error }`, sin escribir ningún valor. */
export function leerOpciones(argv, env = {}) {
  const o = { archivo: null, mirar: false, json: false, ref: null, lista: null, varios: false, cuenta: "", cobros: "", base: PORTERO };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mirar") o.mirar = true;
    else if (a === "--json") o.json = true;
    else if (a === "--varios") o.varios = true;
    else if (a === "--ref" || a === "--lista" || a === "--cuenta" || a === "--cobros" || a === "--base") {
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
  if (o.cobros === "") o.cobros = String(env.VITE_RETIRO_CUENTA ?? "").trim();
  if (!ES_CUENTA.test(o.cobros)) return { error: "falta la cuenta de cobros (--cobros o VITE_RETIRO_CUENTA): sin ella se devolvería de menos" };
  if (o.cobros === o.cuenta) return { error: "la cuenta que recibe y la de cobros no pueden ser la misma" };
  if (o.mirar === (o.ref !== null)) return { error: "va --mirar o --ref, uno solo" };
  if (o.ref !== null && !ES_REF.test(o.ref)) return { error: "--ref va con letras, números, punto, guion o guion bajo" };
  if (o.lista !== null && o.lista !== "sellada" && o.lista !== "sin-sellar") return { error: "--lista va con sellada o sin-sellar" };
  if (o.ref !== null && o.lista === null) return { error: "con --ref va --lista: mirá si la lista de esa campaña se selló, y decilo con sellada o sin-sellar" };
  if (o.varios && o.lista !== "sellada") return { error: "--varios va solo con --lista sellada: sin sellar se devuelve entero" };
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
 * Lo que se devuelve de un pago según `lista`, si se selló la de esa campaña: sin sellar, entero. Sellada, la parte de los sorteos sin usar,
 * al centavo y hacia abajo, si el pago dio más de uno. Con uno solo, o ninguno, nada.
 */
export function aDevolver(monto, dados, usados, lista) {
  if (lista === "sin-sellar") return monto;
  if (dados <= 1) return 0n;
  const sinUsar = BigInt(Math.max(0, dados - Math.min(usados, dados)));
  return ((monto * sinUsar) / BigInt(dados) / CENTAVO) * CENTAVO;
}

const dolares = (m) => `${m / DOLAR},${(m % DOLAR).toString().padStart(7, "0").slice(0, 2)}`;
const fecha = (s) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

/**
 * Lo devuelto de más a una cuenta. Menos de un centavo no cuenta: lo que le toca se redondea al centavo y lo que ya salió es el
 * monto exacto, así que una fracción de centavo no es un exceso.
 */
const exceso = (c) => (c.yaDevuelto - c.devolver >= CENTAVO ? c.yaDevuelto - c.devolver : 0n);

/** La suma de los montos por cuenta (`clave` dice qué campo es la cuenta). */
function sumarPorCuenta(items, clave) {
  const m = new Map();
  for (const x of items) m.set(x[clave], (m.get(x[clave]) ?? 0n) + x.monto);
  return m;
}

/**
 * El informe. `modulos` son los de `src` que comparten el sitio y el guion (`comision` y `red`); `pedirPortero` hace el pedido al
 * portero y devuelve `{ estado, cuerpo }`, o lanza si no contesta. Primero se mira la red: marcar el evento en el portero no se
 * deshace, así que no se llama si no hay pagos de ese evento o si la lectura quedó a medias. Con los pagos a la vista el portero va
 * antes de calcular: los sorteos se quitan antes de devolver.
 */
export async function informe(o, campana, { modulos: m, pedirPortero, fetch: fetchF = fetch, ahora = Date.now() }) {
  const nota = m.comision.notaDeLaComision(campana.evento);
  const base = { evento: campana.evento, organizadora: campana.organizadora, nota, aviso: AVISO_DE_USADOS };
  const desde = Math.floor(ahora / 1000) - DIAS_DE_PAGOS * 86_400;
  const lectura = await m.red.listarLosMovimientosDeLaComision({ cuenta: o.cuenta, nota, desde, origen: null }, { fetch: fetchF });
  // Lo que pagó cada uno es lo que llegó más el costo que salió en la misma transacción. Sin poder leerlo, es como una lectura a medias.
  const conCosto = lectura.completa ? await m.red.conElCostoDeCadaPago(lectura.pagos, { nota, desde }, o.cobros, { fetch: fetchF }) : null;
  if (conCosto === null) lectura.completa = false;
  else lectura.pagos = conCosto.map((p) => ({ ...p, monto: p.monto + p.costo }));
  const suma = lectura.pagos.reduce((a, p) => a + p.monto, 0n);
  const pagadores = new Set(lectura.pagos.map((p) => p.de));
  const salidasSinNota = (lectura.salidasSinNota ?? []).filter((d) => pagadores.has(d.a));
  // Lo que salió con la nota del evento hacia una cuenta que no figura entre quienes pagaron: una devolución mandada a la cuenta
  // equivocada. Se avisa y no baja lo que falta devolver. Solo con la lectura entera y con pagos a la vista: la red se lee de lo
  // más nuevo a lo más viejo, y con la lectura a medias una devolución bien hecha parecería ir a alguien que no pagó.
  const devueltosAOtraCuenta = lectura.completa && lectura.pagos.length > 0 ? lectura.devueltos.filter((d) => !pagadores.has(d.a)) : [];
  if (!lectura.completa) {
    // Sin la lectura entera no se sabe cuánto se pagó ni cuánto ya se devolvió: ningún monto a devolver, y el portero no se toca.
    return {
      ...base,
      portero: null,
      pagos: lectura.pagos.map((p) => ({ ...p, devolver: null })),
      devueltos: lectura.devueltos,
      devueltosAOtraCuenta,
      salidasSinNota,
      suma,
      devolver: null,
      yaDevuelto: null,
      falta: null,
      deMas: null,
      completa: false,
      salida: SALIDA.noSePudo,
      problema: o.mirar ? "no se pudo mirar toda la red: probá de nuevo" : "no se pudo mirar toda la red. No se tocó el portero: probá de nuevo",
    };
  }
  if (!o.mirar && lectura.pagos.length === 0) {
    return {
      ...base,
      portero: null,
      pagos: [],
      devueltos: lectura.devueltos,
      devueltosAOtraCuenta,
      salidasSinNota,
      suma: 0n,
      devolver: null,
      yaDevuelto: null,
      falta: null,
      deMas: null,
      completa: true,
      salida: SALIDA.uso,
      problema: "no llegó ningún pago con la nota de ese evento: revisá el archivo y la cuenta que recibe (--cuenta). No se tocó el portero",
    };
  }
  // Sellada y de un solo evento: no hay nada que devolver, y marcarlo le sacaría a quien pagó lo que le queda de su noche.
  const nadaQueDevolver = !o.mirar && o.lista === "sellada" && !o.varios;
  let portero = null;
  if (!o.mirar && !nadaQueDevolver) {
    let r;
    try {
      r = await pedirPortero("/v1/admin/campanas/devolver", { cuenta: campana.organizadora, evento: campana.evento, ref: o.ref });
    } catch {
      return { ...base, salida: SALIDA.noSePudo, problema: "el portero no contestó: no devuelvas nada todavía" };
    }
    if (r.estado === 409) return { ...base, salida: SALIDA.rechazada, problema: "el portero dice que ese evento dio su acceso a otra cuenta: no se devuelve" };
    if (r.estado !== 200) return { ...base, salida: SALIDA.noSePudo, problema: `el portero contestó ${r.estado}: no devuelvas nada todavía` };
    const cuerpo = r.cuerpo && typeof r.cuerpo === "object" ? r.cuerpo : {};
    const invalidos = ["dados", "usados", "quitados"].filter((campo) => !Number.isSafeInteger(cuerpo[campo]) || cuerpo[campo] < 0);
    // Los tres tienen que cerrar entre sí: no se usan más sorteos de los que se dieron, y lo quitado es lo que quedaba sin usar.
    const noCierran = invalidos.length === 0 && (cuerpo.usados > cuerpo.dados || cuerpo.quitados !== cuerpo.dados - cuerpo.usados);
    if (invalidos.length > 0 || noCierran) {
      return {
        ...base,
        portero: null,
        pagos: lectura.pagos.map((p) => ({ ...p, devolver: null })),
        devueltos: lectura.devueltos,
        devueltosAOtraCuenta,
        salidasSinNota,
        porCuenta: null,
        suma,
        devolver: null,
        yaDevuelto: null,
        falta: null,
        deMas: null,
        completa: true,
        salida: SALIDA.noSePudo,
        problema:
          (noCierran
            ? `el portero contestó números que no cierran entre sí (dados ${cuerpo.dados}, usados ${cuerpo.usados}, quitados ${cuerpo.quitados}): ` +
              "usados no puede pasar de dados y quitados tiene que ser dados menos usados. "
            : `el portero contestó valores inválidos en ${invalidos.join(", ")}: dados, usados y quitados tienen que ser números enteros, ` +
              "no negativos y seguros. ") +
          "No se calculó ninguna devolución. No devuelvas nada todavía. El portero ya marcó el evento como devuelto y eso no se deshace: " +
          "repetí con el mismo --ref cuando conteste bien",
      };
    }
    portero = { dados: cuerpo.dados, usados: cuerpo.usados, quitados: cuerpo.quitados, repetido: cuerpo.repetido === true };
  }
  const conMonto = portero !== null || nadaQueDevolver;
  const pagos = lectura.pagos.map((p) => ({ ...p, devolver: conMonto ? aDevolver(p.monto, portero?.dados ?? 1, portero?.usados ?? 0, o.lista) : null }));
  const devolver = conMonto ? pagos.reduce((a, p) => a + p.devolver, 0n) : null;
  // Lo que ya salió hacia cada cuenta que pagó se resta de lo que le toca: repetir la herramienta dice cuánto falta, no vuelve a decir el total.
  let yaDevuelto = null;
  let falta = null;
  let deMas = null;
  let porCuenta = null;
  if (conMonto) {
    const toca = sumarPorCuenta(pagos.map((p) => ({ de: p.de, monto: p.devolver })), "de");
    const salio = sumarPorCuenta(lectura.devueltos, "a");
    porCuenta = [...toca].map(([de, aDevolverA]) => {
      const ya = salio.get(de) ?? 0n;
      return { de, devolver: aDevolverA, yaDevuelto: ya, falta: aDevolverA > ya ? aDevolverA - ya : 0n };
    });
    yaDevuelto = porCuenta.reduce((a, c) => a + c.yaDevuelto, 0n);
    falta = porCuenta.reduce((a, c) => a + c.falta, 0n);
    deMas = porCuenta.reduce((a, c) => a + exceso(c), 0n) + devueltosAOtraCuenta.reduce((a, d) => a + d.monto, 0n);
  }
  return {
    ...base,
    portero,
    pagos,
    devueltos: lectura.devueltos,
    devueltosAOtraCuenta,
    salidasSinNota,
    porCuenta,
    suma,
    devolver,
    yaDevuelto,
    falta,
    deMas,
    completa: true,
    salida: SALIDA.listo,
    ...(nadaQueDevolver ? { problema: "la lista se selló y ese pago dio un solo evento: no se devuelve nada. No se tocó el portero" } : {}),
  };
}

/** El informe para leer. */
export function textoDelInforme(i) {
  const l = [`Evento ${i.evento}, nota ${i.nota}, de ${i.organizadora}`];
  if (i.portero) {
    const p = i.portero;
    l.push(`Portero: ${p.dados} sorteos dados, ${p.usados} usados, ${p.quitados} quitados${p.repetido ? " (ya se había devuelto: mismos números)" : ""}. El evento ya no da acceso.`);
  }
  for (const c of i.porCuenta ?? []) {
    if (exceso(c) > 0n) {
      l.push(`ATENCIÓN: ya se devolvió de más a ${c.de}: ${dolares(exceso(c))}. No mandes más plata a esa cuenta hasta revisarlo.`);
    }
  }
  for (const d of i.devueltosAOtraCuenta ?? []) {
    l.push(
      `ATENCIÓN: salieron ${dolares(d.monto)} con la nota de este evento hacia ${d.a}, que no figura entre quienes pagaron en los ` +
        `últimos ${DIAS_DE_PAGOS} días, el ${fecha(d.cuando)} (${d.hash}). No bajan lo que falta devolver.`,
    );
  }
  if (i.pagos) {
    if (i.pagos.length === 0) l.push("No llegó ningún pago con esa nota.");
    for (const p of i.pagos) {
      const parte = p.devolver === null || p.devolver === undefined ? "" : `, devolver ${dolares(p.devolver)}`;
      const partido = p.costo > 0n ? `, ${dolares(p.monto - p.costo)} a la cuenta que cobra y ${dolares(p.costo)} de costo` : "";
      l.push(`  ${dolares(p.monto)} de ${p.de} el ${fecha(p.cuando)} (${p.hash})${partido}${parte}`);
    }
    // Lo que fue a una cuenta que no pagó ya salió arriba con su ATENCIÓN: acá va solo lo devuelto a quien pagó.
    // Una misma transacción puede llevar varios pagos: se distingue por su hash y por a quién fue.
    const aOtraCuenta = new Set((i.devueltosAOtraCuenta ?? []).map((d) => `${d.hash}:${d.a}`));
    for (const d of i.devueltos ?? []) {
      if (!aOtraCuenta.has(`${d.hash}:${d.a}`)) l.push(`  ya devuelto ${dolares(d.monto)} a ${d.a} el ${fecha(d.cuando)} (${d.hash})`);
    }
    if ((i.salidasSinNota ?? []).length > 0) {
      l.push("Salidas sin la nota del evento hacia quien pagó. No se restaron de lo que falta devolver:");
      for (const d of i.salidasSinNota) {
        l.push(`  ${dolares(d.monto)} a ${d.a} el ${fecha(d.cuando)} (${d.hash})`);
      }
    }
    const total =
      i.devolver === null || i.devolver === undefined
        ? ""
        : `. A devolver, a la cuenta de cada pago y con la misma nota: ${dolares(i.devolver)}. Ya devuelto: ${dolares(i.yaDevuelto)}. Falta devolver: ${dolares(i.falta)}`;
    l.push(`Pagado: ${dolares(i.suma)}${total}`);
    const costos = i.pagos.reduce((a, p) => a + (p.costo ?? 0n), 0n);
    if (i.falta > 0n && costos > 0n) {
      l.push(
        `Antes de devolver, pasá ${dolares(costos)} de la cuenta de cobros a la cuenta que cobra, sin la nota de este evento: con la nota contaría ` +
          "como otro pago. Si ya los pasaste, no los pases otra vez. Todo se devuelve desde la cuenta que cobra.",
      );
    }
    for (const c of i.porCuenta ?? []) {
      if (c.yaDevuelto > 0n) l.push(`  A ${c.de}: toca ${dolares(c.devolver)}, ya devuelto ${dolares(c.yaDevuelto)}, falta ${dolares(c.falta)}`);
    }
  }
  if (i.problema) l.push(`Atención: ${i.problema}`);
  if (i.aviso) l.push(`Ojo: ${i.aviso}`);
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
    console.error(`${o.error}. Uso: node scripts/devolver-inscripcion.mjs <archivo de campaña> (--mirar | --ref <ref> --lista sellada|sin-sellar [--varios]) [--cuenta G...] [--cobros G...] [--base url] [--json]`);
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
