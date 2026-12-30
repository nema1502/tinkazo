/**
 * Solo al tocar: coteja con el registro público las tres cosas que lee la persona. Que la lista se selló antes de que saliera
 * el número, que está en esa lista, y que el resultado que ve es el que quedó grabado. No verifica la firma del número ni
 * vuelve a sortear, y la transacción del sello la mira solo una campaña con el premio guardado: eso lo hace la página del
 * comprobante, así que la ventana dice que coinciden estas tres cosas y no el comprobante entero.
 *
 * Decir que algo no coincide es grave, así que hace falta haberlo leído bien. Si la lectura falla, llega cortada o el registro
 * ya no la tiene, la respuesta es que no se pudo comprobar.
 */
import { canonicalList, listHash } from "../protocol/canonical";
import { decodeProof } from "../protocol/proof";
import { bytesToHex, roundTime } from "../protocol/quicknet";
import { anclaDe, camposDistintos, MARGEN_DE_NUMEROS, MIN_LEAD_SECS, type Registro } from "../protocol/verificacion";
import { cuentaValida } from "../sala/campana";
import type { LecturaDelHistorial } from "../stellar/historial";
import { contratoOficial, type ContratoOficial } from "../stellar/oficiales";
import { avisarError } from "../errores/aviso";
import { sabeDescomprimir } from "../sabe-descomprimir";
import type { TandaQueSeComprueba } from "./comprobar-tanda";
import { leerRepartido } from "./comprobar-registro";
import { esLineaDePersona } from "./forma-persona";
import type { Campana } from "./modelo";

export interface Consulta {
  red: Campana["red"];
  /** El contrato que dijo quien muestra el resultado, o null si no lo dice. */
  contrato: string | null;
  /** La promoción con premio guardado, si la campaña tiene una: se mira que el sorteo sea el suyo. */
  promo?: string | null;
  /** La línea de la persona en la lista (su cuenta o su nombre), o null si este celular no la sabe. */
  persona: string | null;
  /** Todas las líneas que son de la misma persona, si tiene más de una. Sin esto, la suya sola. */
  suyas?: readonly string[];
  /** Quien muestra el resultado le dijo a la persona que ganó. */
  gano?: boolean;
  /** Quiénes salieron, en orden, como se ven en la pantalla. */
  ganadoras: readonly string[];
  /** El número del sorteo y su ronda, como los dijo quien muestra el resultado. */
  sorteo?: string | undefined;
  ronda?: number | undefined;
  /** De dónde sale la lista: del enlace del comprobante o de lo que el celular ya tiene. */
  comprobante?: string;
  lista?: readonly string[];
  /** Un sorteo del contrato nuevo, que guarda varios por evento. */
  tanda?: TandaQueSeComprueba;
  signal?: AbortSignal | undefined;
}

/**
 * - `bien`: las tres cosas coinciden.
 * - `fuera`: el resultado coincide y la persona no está en la lista.
 * - `pendiente`: la lista está sellada y el resultado todavía no quedó grabado.
 * - `distinto`: se leyó bien y algo no es lo que muestra el celular.
 * - `sin-leer`: no se pudo leer, o con lo que hay no alcanza (`porDatos`). No dice nada del sorteo.
 */
export type Estado = "bien" | "fuera" | "pendiente" | "distinto" | "sin-leer";
/** Cada una de las tres cosas: coincide, no coincide o no se supo. */
export type Renglon = "si" | "no" | "no-se-supo";

export interface Dictamen {
  estado: Estado;
  /** El sello, la persona en la lista y el resultado, en ese orden. */
  renglones: readonly [Renglon, Renglon, Renglon];
  personas: number;
  /** El lugar de la persona en la lista, contando desde 1. Null si no está, si no se sabe cuál es o si tiene más de uno. */
  lugar: number | null;
  /** Cuántos segundos pasaron entre el sello y el número, o null si el registro no lo dice. */
  segundos: number | null;
  /** El puesto en que salió, contando desde 1, y si es de suplente. */
  puesto: { n: number; suplente: boolean } | null;
  /** Con `sin-leer`: no fue el internet. Lo que tiene el celular no alcanza, y la página del comprobante mira más. */
  porDatos?: true;
  /** Con `porDatos`: puede ser que el servicio que se leyó vaya atrasado, y dentro de un rato alcance. */
  atrasado?: true;
  /** Con `porDatos`: el enlace va comprimido y este navegador es viejo para abrirlo. La página del comprobante tampoco lo abre acá. */
  viejo?: true;
}

export const SIN_LEER: Dictamen = {
  estado: "sin-leer", renglones: ["no-se-supo", "no-se-supo", "no-se-supo"], personas: 0, lugar: null, segundos: null, puesto: null,
};
export const SIN_DATOS: Dictamen = { ...SIN_LEER, porDatos: true };
const ATRASADO: Dictamen = { ...SIN_DATOS, atrasado: true };
/** Se leyó bien y no es un registro de Tinkazo: lo que diga no vale nada, y de las tres cosas no se afirma ninguna. */
const AJENO: Dictamen = { ...SIN_LEER, estado: "distinto" };

export interface Lecturas {
  registro: (contrato: ContratoOficial, id: string, personas: number) => Promise<Registro>;
  /** La transacción del sello con su promoción. Baja la librería de Stellar: solo la pide una campaña con el premio guardado. */
  historial: (red: Consulta["red"], hash: string) => Promise<LecturaDelHistorial>;
}

function lecturas(signal?: AbortSignal): Lecturas {
  return {
    registro: (contrato, id, personas) => leerRepartido(contrato, id, { personas, signal }),
    historial: async (red, hash) => {
      const [{ leerHistorial }, { leerPromocion }] = await Promise.all([import("../stellar/historial"), import("../stellar/premios")]);
      // La librería tarda en bajar y no se puede cancelar. Si termina tarde, no sale ningún pedido.
      const pedir: typeof fetch = async (url, init) => {
        if (signal?.aborted) throw new DOMException("cortado", "AbortError");
        return fetch(url, init);
      };
      return leerHistorial(red, hash, {
        intentos: 1,
        fetch: pedir,
        leerPromocion: (contrato, id) => leerPromocion(contrato, id, { intentos: 1, fetch: pedir }),
      });
    },
  };
}

/**
 * Cuántos avisos se esperan, más o menos, de una sala que no puede leer. Salen todos por el mismo internet que los de la compu
 * que sortea y comparten con ella un cupo por hora: con uno por celular, una sala llena lo gasta y tapa los suyos.
 */
export const AVISOS_POR_SALA = 10;

interface Sorteo {
  contrato: ContratoOficial;
  id: string;
  ronda: number;
  lista: readonly string[];
  /** La transacción del sello, si el comprobante la trae. */
  sello?: string | undefined;
  /** La firma del número que dice el comprobante, si la trae. */
  firma?: string | undefined;
}

/** El sorteo que hay que buscar, o por qué no se puede: lo que tiene el celular no alcanza, o no es de un contrato de Tinkazo. */
async function sorteoDe(c: Consulta): Promise<Sorteo | Dictamen> {
  if (c.lista) {
    const contrato = contratoOficial(c.red, c.contrato);
    return contrato && c.sorteo && c.ronda ? { contrato, id: c.sorteo, ronda: c.ronda, lista: c.lista } : SIN_DATOS;
  }
  const corte = c.comprobante?.indexOf("#") ?? -1;
  if (corte < 0) return SIN_DATOS;
  const enlace = c.comprobante?.slice(corte) ?? "";
  if (enlace.startsWith("#z") && !sabeDescomprimir()) return { ...SIN_DATOS, viejo: true };
  const p = await decodeProof(enlace).catch(() => null);
  if (!p) return SIN_DATOS;
  const ancla = anclaDe(p);
  if (ancla.tipo === "ajeno" || ancla.tipo === "deforme") return AJENO;
  // El celular pudo quedarse con el número de antes si la sala selló de nuevo: con dos datos que no son del mismo sorteo no se
  // afirma nada, y al volver a tocar se arma la consulta con lo último que dijo la sala.
  if (p.net !== c.red || (c.sorteo !== undefined && p.id !== c.sorteo) || (c.ronda !== undefined && p.round !== c.ronda)) return SIN_DATOS;
  if (ancla.tipo !== "oficial") return SIN_DATOS;
  return { contrato: ancla.contrato, id: ancla.id, ronda: p.round, lista: p.names, sello: p.stx, firma: p.signature?.toLowerCase() };
}

export async function comprobar(c: Consulta, red: Lecturas = lecturas(c.signal)): Promise<Dictamen> {
  // Todo sorteo tiene quien salió. Sin esa lista el celular todavía no la leyó, y no hay con qué cotejar.
  if (c.ganadoras.length === 0) return SIN_DATOS;
  /** Cuánta gente hay en la sala. En una campaña se sabe recién con el comprobante abierto. */
  let enLaSala = c.lista?.length ?? 1;
  try {
    if (c.tanda) return await (await import("./comprobar-tanda")).comprobarTanda(c, c.tanda);
    const s = await sorteoDe(c);
    if (c.signal?.aborted) return SIN_LEER;
    if ("estado" in s) return s;
    enLaSala = s.lista.length;
    if (s.contrato.ultimoId !== undefined && BigInt(s.id) > BigInt(s.contrato.ultimoId)) return AJENO;
    const canonica = canonicalList(s.lista.join("\n"));
    if (canonica.length < 2 || canonica.length !== s.lista.length || canonica.some((linea, i) => linea !== s.lista[i])) return AJENO;
    if (!c.lista && !s.lista.every(c.persona === null ? esLineaDePersona : cuentaValida)) return SIN_DATOS;
    const registro = await red.registro(s.contrato, s.id, s.lista.length);
    if (c.signal?.aborted) return SIN_LEER;
    const d = cotejar(c, s, registro);
    if (!c.promo || (d.estado !== "bien" && d.estado !== "fuera")) return d;
    const suya = await esDeLaPromocion(c, s, registro, red);
    if (c.signal?.aborted) return SIN_LEER;
    if (typeof suya !== "boolean") return suya;
    return suya ? d : { ...d, estado: "distinto", renglones: [d.renglones[0], d.renglones[1], "no"] };
  } catch (e) {
    // Con internet y sin que la persona haya cerrado, quien mantiene el sitio se entera.
    if (!c.signal?.aborted && globalThis.navigator?.onLine !== false && Math.random() * enLaSala < AVISOS_POR_SALA) avisarError("sinLeer", "verificar", e);
    // Cualquier falla de la lectura es eso, una falla: nunca un veredicto sobre el sorteo.
    return SIN_LEER;
  }
}

/** Las tres cosas, con el registro ya leído. No pide nada. */
export function cotejar(c: Consulta, s: Pick<Sorteo, "contrato" | "id" | "ronda" | "lista" | "firma">, r: Registro): Dictamen {
  const personas = s.lista.length;
  if (r.wasm === null) return ATRASADO;
  // Contestó, y en esa dirección corre otro programa: lo que guarde no vale nada, y de las tres cosas no se leyó ninguna.
  if (r.wasm !== s.contrato.wasmSha256) return AJENO;
  const { sello, resultado } = r;
  // Un número que el contrato todavía no dio nunca existió.
  if (!sello && r.siguiente !== null && BigInt(s.id) >= BigInt(r.siguiente) + MARGEN_DE_NUMEROS) return AJENO;
  // Sin el sello no se sabe si venció o si ese servicio va atrasado.
  if (!sello || sello.id !== s.id) return ATRASADO;
  const nacio = roundTime(s.ronda);
  const antes = sello.round === s.ronda && sello.sealedAt + MIN_LEAD_SECS <= nacio;
  const mismaLista = sello.count === personas && sello.listHash === bytesToHex(listHash([...s.lista]));
  const { lugar, esta } = lugarDe(c, s.lista);
  const base = { personas, lugar: mismaLista ? lugar : null, segundos: antes ? nacio - sello.sealedAt : null, puesto: null };
  const uno: Renglon = antes ? "si" : "no";
  // No estar en la lista no es que algo no coincida: se dice aparte, y el resultado se sigue comprobando.
  const dos: Renglon = !mismaLista ? "no" : esta ? "si" : "no-se-supo";
  if (!resultado) {
    const roto = !antes || !mismaLista;
    return { ...base, estado: roto ? "distinto" : "pendiente", renglones: [uno, dos, "no-se-supo"] };
  }
  const { iguales, puesto } = puestosDe(c, s.lista, resultado.winners);
  const mismoResultado = iguales && sello.drawn && resultado.raffleId === s.id && resultado.round === s.ronda
    && resultado.drawnAt >= nacio && resultado.winners.length === sello.numWinners
    // El comprobante que se abre desde acá usa la suya: si es otra, allá sale mal, y las dos pantallas tienen que decir lo mismo.
    && (s.firma === undefined || s.firma === resultado.signature);
  // Con otra lista los lugares son de otras personas: del resultado no se dice nada.
  const tres: Renglon = !mismaLista ? "no-se-supo" : mismoResultado ? "si" : "no";
  const distinto = [uno, dos, tres].includes("no");
  return { ...base, puesto, estado: distinto ? "distinto" : esta ? "bien" : "fuera", renglones: [uno, dos, tres] };
}

/** En qué lugar de la lista está la persona. Sin saber quién es, está todo bien: se comprueba la lista. */
export function lugarDe(c: Pick<Consulta, "persona" | "suyas">, lista: readonly string[]): { lugar: number | null; esta: boolean } {
  if (c.persona === null) return { lugar: null, esta: true };
  const suyas = new Set(c.suyas ?? [c.persona]);
  const lugares = lista.flatMap((linea, i) => (suyas.has(linea) ? [i + 1] : []));
  return { lugar: lugares.length === 1 ? (lugares[0] ?? null) : null, esta: lugares.length > 0 };
}

/** Si quienes se ven en la pantalla son, uno por uno y en orden, los que quedaron grabados, y en qué puesto salió la persona. */
export function puestosDe(
  c: Pick<Consulta, "persona" | "suyas" | "gano" | "ganadoras">,
  lista: readonly string[],
  grabados: readonly number[],
): { iguales: boolean; puesto: Dictamen["puesto"] } {
  const { ganadoras } = c;
  const suyas = new Set(c.suyas ?? (c.persona === null ? [] : [c.persona]));
  const iguales = grabados.length === ganadoras.length && new Set(grabados).size === grabados.length
    && ganadoras.every((g, i) => lista[grabados[i] ?? -1] === g)
    // A la persona le dijeron que ganó y no está entre quienes ganaron.
    && !(c.gano && c.persona !== null && !ganadoras.some((g) => suyas.has(g)));
  const n = grabados.findIndex((i) => suyas.has(lista[i] ?? ""));
  return { iguales, puesto: n < 0 ? null : { n: n + 1, suplente: false } };
}

/** ¿El sorteo es el de la promoción de esta campaña? Si no se pudo saber, por qué. Una lista igual sellada dos veces daría dos resultados. */
async function esDeLaPromocion(c: Consulta, s: Sorteo, r: Registro, red: Lecturas): Promise<boolean | Dictamen> {
  if (!s.sello || !r.sello) return SIN_DATOS;
  const lectura = await red.historial(c.red, s.sello);
  if (!lectura.ok) {
    const { error } = lectura;
    if (error === "red-caida" || error === "respuesta-invalida") return SIN_LEER;
    if (error === "no-encontrada") return ATRASADO;
    // Se leyó la transacción, y no es un sello de Tinkazo. Las demás ya no están a la vista, y eso no dice nada del sorteo.
    return error === "fallida" || error === "no-es-un-sello" || (error === "contrato-ajeno" && !lectura.sinTope) ? AJENO : SIN_DATOS;
  }
  const h = lectura.sello;
  if (h.hash !== s.sello && h.hashInterior !== s.sello) return SIN_DATOS;
  return (!c.contrato || c.contrato === h.contractId || c.contrato === h.premio?.contrato)
    && h.premio?.sorteoId === s.id && h.premio.promocionId === c.promo
    && camposDistintos(r.sello, h, s.contrato.contractId).length === 0;
}
