/**
 * Las noches de contracts/raffle-v3/noches, listas para una red de verdad. Cada archivo trae las llamadas de la noche, paso por paso, y
 * lo que tiene que dar cada una. Acá solo cambia lo que no puede ser igual en una red:
 *
 * - **Las cuentas.** Las de los archivos no tienen llave que alguien conozca. Cada una se cambia por una nueva, siempre la misma.
 * - **Los números de ensayo.** Una noche con más tandas que rondas había en los casos usa semillas inventadas (`trial`). Acá todas las
 *   tandas se graban con la firma de drand de su ronda.
 * - **Quién gana.** Sale de lo anterior, así que se vuelve a calcular con la referencia. Dos noches cuentan algo que depende de quién
 *   gane (`GANA`): con la hora de los archivos se busca una clave que haga ganar a esa persona, y a la hora de hoy, donde el número no se
 *   conoce antes, el pedido siguiente se arma con quien ganó, como haría la aplicación.
 *
 * Lo demás queda como está: qué se pide, en qué orden, y con qué error tiene que fallar lo que falla.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { RAIZ } from "./cargar.mjs";

const CARPETA = join(RAIZ, "contracts/raffle-v3/noches");
/** Cuántas noches y cuántos eventos tiene que haber: un archivo que falta no se cuenta como pasado. */
export const NOCHES = 14;
export const EVENTOS = 45;

/** Las dos noches donde la historia pide que gane alguien en la tanda 1, por su línea. */
const GANA = { participaciones: 8, "nombre-corregido-tarde": 0 };

/** Las que no entran en una corrida de minutos a la hora de hoy, y por qué. A la hora de los archivos corren todas. */
export const NO_ENTRAN_HOY = Object.freeze({
  institucion: "son trece días entre el anuncio y el cierre",
  "noche-que-sale-mal": "una cuenta ajena recién cierra media hora después del último número",
  "el-mas-grande": "son 64 tandas seguidas, con 30 segundos o más cada una",
});

export function leerNoches({ carpeta = CARPETA, solo = null } = {}) {
  const archivos = readdirSync(carpeta).filter((f) => f.endsWith(".json")).sort();
  const noches = archivos.map((f) => ({ archivo: f.slice(0, -5), eventos: JSON.parse(readFileSync(join(carpeta, f), "utf8")) }));
  if (!solo) return noches;
  const faltan = solo.filter((n) => !noches.some((x) => x.archivo === n));
  if (faltan.length) throw new Error(`no hay una noche ${faltan.join(", ")}`);
  return noches.filter((n) => solo.includes(n.archivo));
}

/** Los nombres de una noche: cada tramo de «Persona N» va escrito como [desde, hasta]. */
export const listaDe = (evento) => evento.list.flatMap((x) => (typeof x === "string" ? [x] : Array.from({ length: x[1] - x[0] + 1 }, (_, i) => `Persona ${x[0] + i}`)));

/** Las cuentas que aparecen en un evento: quien organiza, su aparato y la ajena, por el papel que hacen. */
export function papelesDe(evento) {
  const aperturas = evento.steps.flatMap((s) => (s.open ? [s.open] : []));
  const papeles = new Map(aperturas.map((a) => [a.organizer, "organizadora"]));
  for (const d of aperturas.flatMap((a) => a.devices)) papeles.set(d, "aparato");
  for (const s of evento.steps) {
    const por = s.seal?.by ?? s.close?.by;
    if (por && !papeles.has(por)) papeles.set(por, "ajena");
  }
  return papeles;
}

/** Un paso del archivo, con el nombre de su llamada. Un número de ensayo es grabar la tanda. */
export function pasoDe(s) {
  if (s.trial) return { metodo: "draw", crudo: { batch: s.trial.batch, time: s.trial.time }, espera: s.expect };
  const metodo = ["open", "seal", "draw", "close"].find((m) => s[m]);
  if (!metodo) throw new Error("un paso sin llamada");
  return { metodo, crudo: s[metodo], espera: s.expect };
}

const tandaDe = (t) => ({
  addCount: t.add_count,
  addHash: t.add_hash,
  retire: t.retire,
  absent: t.absent,
  prizes: t.prizes,
  alternates: t.alternates,
  pool: t.pool,
  when: "now" in t.when ? { now: t.when.now } : { at: BigInt(t.when.at) },
  program: t.program,
  meta: t.meta,
});

/**
 * Los argumentos de un paso. `cuenta(g)` cambia una cuenta del archivo por la suya y `hora(campo, valor, crudo)` da cada hora que se
 * pide: la del archivo tal cual, o la que le toca hoy. `firma` es la del número de la tanda anterior, si el sello la trae.
 */
export function argumentosDelPaso({ metodo, crudo }, { cuenta, hora, firma = null }) {
  if (metodo === "open") {
    return {
      devices: crudo.devices.map((d) => cuenta(d).id),
      flags: crudo.flags,
      maxBatches: crudo.max_batches,
      notBefore: BigInt(crudo.not_before === 0 ? 0 : hora("not_before", crudo.not_before, crudo)),
      endsAt: BigInt(hora("ends_at", crudo.ends_at, crudo)),
      tailDays: crudo.tail_days,
      listLock: crudo.list_lock,
      terms: crudo.terms,
      meta: crudo.meta,
      first: crudo.first ? tandaDe(crudo.first) : null,
      validUntil: BigInt(hora("valid_until", crudo.valid_until, crudo)),
    };
  }
  if (metodo === "seal") return { batch: crudo.batch, ...tandaDe(crudo), validUntil: BigInt(hora("valid_until", crudo.valid_until, crudo)), prevSignature: firma };
  if (metodo === "close") return { batches: crudo.batches, absent: crudo.absent };
  return { batch: crudo.batch };
}

/** A la hora de hoy, lo que el pedido siguiente a la tanda 1 dice de quien ganó en ella. */
export function conQuienGano(archivo, paso, ganadora, lista, S) {
  if (paso.metodo !== "seal" || paso.crudo.batch !== 2 || !(archivo in GANA)) return paso;
  if (archivo === "nombre-corregido-tarde") return { ...paso, crudo: { ...paso.crudo, retire: [ganadora] } };
  const grupos = S.groupsByLine(lista);
  const hermanas = grupos[ganadora] === null ? [] : grupos.flatMap((g, i) => (g === grupos[ganadora] && i !== ganadora ? [i] : []));
  return { ...paso, crudo: { ...paso.crudo, retire: hermanas } };
}

/**
 * La noche entera hecha con la referencia, a las horas del archivo y con las firmas de verdad. Devuelve lo que da cada paso, o null si
 * algo de lo que no depende de quién gane no es lo que dice el archivo: entonces esa clave no sirve para contar la misma noche.
 */
export function recorrer({ S, archivo, evento, clave, cuenta, firmas }) {
  const e = new S.EventV3();
  const da = [];
  for (const s of evento.steps) {
    const paso = pasoDe(s);
    const args = argumentosDelPaso(paso, { cuenta, hora: (_, valor) => valor, firma: paso.crudo.prev_round ? firmas.get(paso.crudo.prev_round) : null });
    const time = BigInt(paso.crudo.time);
    let r;
    if (paso.metodo === "open") r = e.open({ organizer: cuenta(paso.crudo.organizer).id, key: clave, ...args, time });
    else if (paso.metodo === "seal") r = e.seal({ by: cuenta(paso.crudo.by).id, ...args, time });
    else if (paso.metodo === "close") r = e.close({ by: cuenta(paso.crudo.by).id, openedAt: BigInt(paso.crudo.opened_at), ...args, time });
    else r = e.draw({ batch: paso.crudo.batch, time, signature: firmas.get(Number(e.batches[paso.crudo.batch - 1].round)) });
    if (!comoElArchivo(paso, r)) return null;
    if (paso.metodo === "draw" && r.ok && paso.crudo.batch === 1 && archivo in GANA && r.selected[0] !== GANA[archivo]) return null;
    da.push(r);
  }
  return da;
}

/** ¿Lo que dio un paso es lo del archivo? Todo menos los elegidos: la ronda, la cantidad, la huella, cuántas pueden salir y el error. */
export function comoElArchivo({ metodo, espera }, r) {
  if (!espera.ok) return !r.ok && r.error === espera.error && r.code === espera.code;
  if (!r.ok) return false;
  const tanda = metodo === "open" ? r.first : metodo === "seal" ? r : null;
  const suya = metodo === "open" ? espera.first : metodo === "seal" ? espera : null;
  if (!!tanda !== !!suya) return false;
  if (tanda && (Number(tanda.round) !== suya.round || tanda.count !== suya.count || tanda.commitment !== suya.commitment || tanda.eligible !== suya.eligible)) return false;
  return metodo !== "draw" || r.selected.length === espera.selected.length;
}

/** Las rondas que hacen falta para grabar todo un evento a las horas del archivo. */
export const rondasDe = (evento) => evento.steps.flatMap((s) => [s.expect.first?.round, s.seal && s.expect.ok ? s.expect.round : null].filter(Boolean));

const huella = (texto) => createHash("sha256").update(texto).digest("hex");

/** La clave con que la noche cuenta lo mismo que el archivo con estas cuentas: la suya, o la primera que sirva. */
export function claveQueSirve(datos) {
  const { evento } = datos;
  const suya = evento.steps[0].open.key;
  for (let i = 0; i < 400; i++) {
    const clave = i === 0 ? suya : huella(`${evento.name} ${i}`);
    const da = recorrer({ ...datos, clave });
    if (da) return { clave, da, vueltas: i };
  }
  throw new Error(`${evento.name}: ninguna de 400 claves cuenta la misma noche que el archivo`);
}
