/**
 * La lista blanca de los eventos del contrato v3 (docs/protocolo-v3.md): qué llamadas se entienden y con qué topes. Va aparte de la
 * de la v2 (`lista-blanca.ts`) y con ella comparte lo que es igual para las dos: que el sobre sea común, sus recursos, su ventana y
 * su firma. Acá no se cuenta nada: si el evento es de Tinkazo y si todavía tiene lugar lo dice `eventos-v3.ts`.
 *
 * Se aceptan `open`, `seal`, `draw` y `close`, con la forma exacta del contrato, que sale de las mismas tablas con que la aplicación
 * arma sus pedidos (`src/stellar/v3/forma.ts`). La apertura, además, con los topes de una noche: hasta 12 horas, hasta 7 días de vida
 * después, con su primera tanda y sin clave durable. Son los que acotan la renta, que es casi todo lo que cobra la red.
 */
import { Address, StrKey, scValToNative, type xdr } from "@stellar/stellar-sdk/base";
import { FLAG_DURABLE_KEY, MAX_DEVICES, MAX_PLACES } from "../../../src/protocol/v3/constantes";
import { eventId } from "../../../src/protocol/v3/direccion";
import { APERTURA, PRIMERA_TANDA, SELLO, type Tipo, nombreEnLaRed } from "../../../src/stellar/v3/forma";
import { type MotivoRechazo, type Rechazo, type ReglasLista, bytesDe, comprobarElSobre, esDelContrato, hex, leerLlamada, origenDe, rechazo, sinAutorizacion } from "./lista-blanca";
import { horaDeLaRonda } from "./sello-tarde";

/** Cuánto dura un evento como mucho, desde que se abre. */
export const HORAS_DE_UN_EVENTO = 12;
/** Cuántos días vive después en la red, para que se pueda grabar, cerrar y comprobar. */
export const DIAS_DE_VIDA = 7;
/** Lo que puede tardar en llegar una apertura: su hora de término la pone la aplicación un rato antes. */
const DEMORA_S = 600;

export type MetodoV3 = "open" | "seal" | "draw" | "close";

/** Una llamada que se entendió. `premios` cuenta también los suplentes, y `por` es quien la firma en el contrato. */
export type LlamadaV3 =
  | { metodo: "open"; evento: string; por: string; tanda: 1; premios: number; aparatos: string[]; termina: number }
  /** `ronda`: el segundo en que nace una ronda escrita de antemano, o null si se pide al sellar. */
  | { metodo: "seal"; evento: string; por: string; tanda: number; premios: number; ronda: number | null }
  | { metodo: "draw"; evento: string; tanda: number }
  | { metodo: "close"; evento: string; por: string };

export interface TxV3 {
  /** El hash de la transacción interna, en hex. */
  hash: string;
  /** La cuenta de origen (G…). */
  cuenta: string;
  resourceFee: number;
  venceS: number;
  llamada: LlamadaV3;
}

/* ---------------------------------------------------------------- los valores */

/** La variante de un enum del contrato y sus datos. */
function variante(v: xdr.ScVal): { nombre: string; datos: readonly xdr.ScVal[] } | undefined {
  if (v.type !== "scvVec") return undefined;
  const [primero, ...datos] = v.vec ?? [];
  return primero?.type === "scvSymbol" ? { nombre: String(scValToNative(primero)), datos } : undefined;
}
const u32 = (v: xdr.ScVal | undefined): number | undefined => (v?.type === "scvU32" ? v.u32 : undefined);
const u64 = (v: xdr.ScVal | undefined): bigint | undefined => (v?.type === "scvU64" ? v.u64 : undefined);
const bytes = (v: xdr.ScVal | undefined, largo: number): Uint8Array | undefined => {
  const b = v?.type === "scvBytes" ? bytesDe(v.value) : null;
  return b?.length === largo ? b : undefined;
};
const huella = (v: xdr.ScVal | undefined): string | undefined => {
  const b = bytes(v, 32);
  return b && hex(b);
};
const cuenta = (v: xdr.ScVal | undefined): string | undefined => {
  if (v?.type !== "scvAddress") return undefined;
  const direccion = Address.fromScVal(v).toString();
  return StrKey.isValidEd25519PublicKey(direccion) || StrKey.isValidContract(direccion) ? direccion : undefined;
};
function todos<R>(v: xdr.ScVal, uno: (v: xdr.ScVal) => R | undefined): R[] | undefined {
  if (v.type !== "scvVec" || !v.vec) return undefined;
  const leidos = v.vec.map(uno);
  return leidos.every((x) => x !== undefined) ? (leidos as R[]) : undefined;
}

/** Lee un campo según su tipo. `undefined`: no es de ese tipo. Los que esta lista no usa no se aceptan. */
function leerCampo(tipo: Tipo, v: xdr.ScVal): unknown {
  switch (tipo) {
    case "u32":
      return u32(v);
    case "u64":
      return u64(v);
    case "texto":
      return v.type === "scvString" ? true : undefined;
    case "huella":
      return huella(v);
    case "firma?":
      return v.type === "scvVoid" ? null : bytes(v, 96);
    case "cuentas":
      return todos(v, cuenta);
    case "lineas":
      return todos(v, u32);
    case "listaAnunciada": {
      const x = variante(v);
      if (x?.nombre === "Unannounced") return x.datos.length === 0 ? null : undefined;
      return x?.nombre === "Announced" && x.datos.length === 2 && huella(x.datos[0]) !== undefined && u32(x.datos[1]) !== undefined ? true : undefined;
    }
    case "vuelta": {
      const x = variante(v);
      return x?.datos.length === 0 && (x.nombre === "Remaining" || x.nombre === "Everyone") ? x.nombre : undefined;
    }
    case "cuando": {
      const x = variante(v);
      if (x?.datos.length !== 1) return undefined;
      if (x.nombre === "Now" && u32(x.datos[0]) !== undefined) return "ahora";
      return x.nombre === "At" ? u64(x.datos[0]) : undefined;
    }
    default:
      return undefined;
  }
}

/** Una estructura del contrato, con todos los campos de su tabla en su orden y ninguno más. `undefined` si algo no es así. */
function estructura(tabla: { readonly [campo: string]: Tipo }, v: xdr.ScVal | undefined): Record<string, unknown> | undefined {
  if (v?.type !== "scvMap" || !v.map) return undefined;
  const campos = Object.entries(tabla)
    .map(([campo, tipo]) => ({ campo, tipo, nombre: nombreEnLaRed(campo) }))
    .sort((a, b) => (a.nombre < b.nombre ? -1 : 1));
  if (v.map.length !== campos.length) return undefined;
  const leidos: Record<string, unknown> = {};
  for (const [i, { campo, tipo, nombre }] of campos.entries()) {
    const fila = v.map[i];
    if (fila?.key.type !== "scvSymbol" || String(scValToNative(fila.key)) !== nombre) return undefined;
    const valor = leerCampo(tipo, fila.val);
    if (valor === undefined) return undefined;
    leidos[campo] = valor;
  }
  return leidos;
}

/** Los lugares de una tanda (premios y suplentes) y cuándo nace su ronda, si va escrita. */
function tandaDe(campos: Record<string, unknown>): { premios: number; ronda: number | null } | undefined {
  const premios = Number(campos.prizes) + Number(campos.alternates);
  if (Number(campos.prizes) < 1 || premios > MAX_PLACES) return undefined;
  const { when } = campos;
  return { premios, ronda: typeof when === "bigint" ? horaDeLaRonda(Number(when)) : null };
}

/* ---------------------------------------------------------------- las llamadas */

type Leida = { ok: true; llamada: LlamadaV3 } | { ok: false; motivo: MotivoRechazo; detalle: string };
const no = (detalle: string, motivo: MotivoRechazo = "no-permitida"): Leida => ({ ok: false, motivo, detalle });

/**
 * Lee una llamada al contrato v3 y mira que entre en los topes de una noche. No mira quién la manda ni si el evento existe.
 * `ahoraS` es la hora de la red, en segundos.
 */
export function leerLlamadaV3(metodo: string, args: readonly xdr.ScVal[], ahoraS: number): Leida {
  switch (metodo) {
    case "open": {
      const por = cuenta(args[0]);
      const clave = huella(args[1]);
      const abre = estructura(APERTURA, args[2]);
      if (args.length !== 5 || !por || !clave || !abre || u64(args[4]) === undefined) return no("argumentos");
      // Sin una tanda no hay nada que sortear, y la aplicación abre siempre con la primera.
      const primera = estructura(PRIMERA_TANDA, args[3]);
      const tanda = primera && tandaDe(primera);
      if (!tanda) return no("primera-tanda");
      const aparatos = abre.devices as string[];
      if (aparatos.length > MAX_DEVICES) return no("aparatos");
      if ((Number(abre.flags) & FLAG_DURABLE_KEY) !== 0) return no("clave-durable");
      const termina = Number(abre.endsAt);
      const tope = ahoraS + HORAS_DE_UN_EVENTO * 3_600 + DEMORA_S;
      if (termina > tope || (tanda.ronda !== null && tanda.ronda > tope)) return no("plazo");
      if (Number(abre.tailDays) > DIAS_DE_VIDA) return no("dias");
      return { ok: true, llamada: { metodo, evento: eventId(por, clave, false), por, tanda: 1, premios: tanda.premios, aparatos, termina } };
    }
    case "seal": {
      const por = cuenta(args[0]);
      const evento = huella(args[1]);
      const numero = u32(args[2]);
      const sello = estructura(SELLO, args[3]);
      const tanda = sello && tandaDe(sello);
      if (args.length !== 4 || !por || !evento || !numero || !tanda) return no("argumentos");
      return { ok: true, llamada: { metodo, evento, por, tanda: numero, ...tanda } };
    }
    case "draw": {
      const evento = huella(args[0]);
      const tanda = u32(args[1]);
      if (args.length !== 3 || !evento || !tanda || !bytes(args[2], 96)) return no("argumentos");
      return { ok: true, llamada: { metodo, evento, tanda } };
    }
    case "close": {
      const por = cuenta(args[0]);
      const evento = huella(args[1]);
      if (args.length !== 5 || !por || !evento || u64(args[2]) === undefined || u32(args[3]) === undefined || !args[4] || !todos(args[4], u32)) return no("argumentos");
      return { ok: true, llamada: { metodo, evento, por } };
    }
    default:
      return no("metodo");
  }
}

/** Decide si una transacción firmada llama al contrato v3 como se acepta: quien firma es la cuenta de origen y quien figura en el evento. */
export async function evaluarV3(xdrBase64: string, r: ReglasLista): Promise<{ ok: true; tx: TxV3 } | Rechazo> {
  const leida = leerLlamada(xdrBase64);
  if (!leida.ok) return leida;
  if (!esDelContrato(leida, r.contractId)) return rechazo("no-permitida", "contrato");
  const origen = origenDe(leida);
  if (!origen.ok) return origen;
  const v = leerLlamadaV3(String(leida.llamada.functionName), leida.llamada.args, r.ahoraS);
  if (!v.ok) return rechazo(v.motivo, v.detalle);
  if ("por" in v.llamada && v.llamada.por !== origen.cuenta) return rechazo("no-permitida", "organizador");
  if ("por" in v.llamada && sinAutorizacion(leida)) return rechazo("no-permitida", "sin-autorizacion");
  const s = await comprobarElSobre(xdrBase64, leida, origen, r);
  if (!s.ok) return s;
  return { ok: true, tx: { hash: s.hash, cuenta: origen.cuenta, resourceFee: s.resourceFee, venceS: s.venceS, llamada: v.llamada } };
}
