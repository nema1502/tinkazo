/**
 * La configuración de la venta de packs con el QR del banco, aparte de `config.ts`: nadie más la lee. No tiene nada que ver con
 * `COMPRAS_QR` ni `CARGAS`, que son la compra de antes, ni con `QR_BANCO`, que cobra con otro servicio.
 *
 * Lo que se paga va a una cuenta de quien compra (`src/cuenta-para-pagar/`), y de ahí se cobra lo que esa persona autorizó. No hay ninguna
 * variable con una cuenta nuestra que reciba un pago: la caja es una constante, y el proveedor nunca la conoce.
 *
 * Pide `PACKS_QR = "1"`, la red principal, las altas, la huella prendida, algún pack en `PACKS` y todo lo de abajo bien escrito. Si falta
 * algo, queda cerrada entera: nunca a medias. Lo que falta va en `falta`, con nombres fijos y sin valores.
 *
 * `mira` es otra cosa: si se puede terminar lo que ya se abrió. Vale también con la llave de paso en "0": cerrar la venta no corta a quien
 * tiene su QR a la vista ni pierde su pago.
 */
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { direccionBienEscrita, mismaCuenta } from "../../../../src/cuenta-para-pagar/direccion";
import type { Config, IdPack } from "../config";
import { ES_PERSONA } from "../llave/personas";
import { centavosDe } from "../qr-banco/config-qr";
import { cuentaDeLaLlave } from "./firma-cobro";
import { aMillonesimas, unidades } from "./proveedor";

export interface EnvQrPack {
  /** La llave de paso: solo `1` abre la venta. */
  PACKS_QR?: string;
  /** El precio de cada pack en bolivianos y lo mínimo que tiene que llegar en dólares: `eventos10:50:4.00`, separados por coma. */
  PACKS_QR_PRECIOS?: string;
  /** Quiénes pueden comprar: personas de la huella (`v1:…`) separadas por coma, o la palabra `todos`. Vacía: nadie. */
  PACKS_QR_PILOTO?: string;
  /** Lo más que se vende en siete días corridos entre todos, en dólares enteros. Vacía: 900. */
  PACKS_QR_SEMANA?: string;
  /** Cuándo va la huella: `antes` de ver el QR, y lo comprado llega solo, o `despues` de que llega el pago. Vacía: `despues`. */
  PACKS_QR_FIRMA?: string;
  /** Lo más que una persona paga con el QR en siete días, en dólares enteros. Vacía: 100. */
  PACKS_QR_PERSONA_SEMANA?: string;
  /** Lo más que vale la primera compra de una persona con la huella después, en dólares enteros. Vacía: 20. */
  PACKS_QR_PRIMERA_HASTA?: string;
  /** Hasta cuántos dólares en packs puede entregar quien opera, en total, si el proveedor se corta. Vacía: 0. */
  PACKS_QR_ENTREGA_MANO?: string;
  /** Cuánto XLM se guarda por cada pack sin usar: `eventos10:5`, separados por coma. */
  PACKS_XLM_GUARDAR?: string;
  /** Con qué empieza el usuario de cada persona en el proveedor. Nunca un dato de una persona. */
  PACKS_QR_NOMBRE?: string;
  /** La cuenta que cobra, con sus mayúsculas. Solo paga comisiones. */
  PACKS_QR_CUENTA_COBRO?: string;
  /** Secreto: la llave del proveedor, de la app de compras. Nunca se usa la de las altas en su lugar. */
  PACKS_QR_LLAVE?: string;
  /** Secreto: con qué firma el proveedor sus avisos (`whsec_…`). */
  PACKS_QR_AVISO_SECRETO?: string;
  /** Secreto: la llave de la cuenta que cobra. */
  PACKS_QR_LLAVE_COBRO?: string;
}

export interface PrecioDePack {
  id: IdPack;
  centavos: number;
  /** Lo mínimo que tiene que llegar, en millonésimas de dólar. */
  minimo: number;
}

export interface ConfigQrPack {
  /** Vende. */
  activa: boolean;
  /** Puede terminar lo que ya se abrió, venda o no. */
  mira: boolean;
  precios: PrecioDePack[];
  piloto: ReadonlySet<string> | "todos";
  /** Los topes, en millonésimas de dólar. */
  semana: number;
  personaSemana: number;
  primeraHasta: number;
  entregaMano: number;
  firma: "antes" | "despues";
  /** Cuánto XLM se guarda por cada pack, en stroops. */
  guardar: ReadonlyMap<string, number>;
  nombre: string;
  /** La cuenta que cobra, en minúsculas. Vacía si está mal escrita. */
  cobro: string;
  llaveCobro: string;
  aviso: string;
  secreto: string;
  falta: string[];
}

export const SEMANA_POR_DEFECTO = 900;
export const PERSONA_SEMANA_POR_DEFECTO = 100;
export const PRIMERA_HASTA_POR_DEFECTO = 20;
/** Lo más que puede valer un tope en dólares: más es un error de tipeo. */
const TECHO = 100_000;
/** Cuántas veces el precio en dólares puede valer, como mucho, el mínimo que tiene que llegar. */
const MINIMO_SOBRE_EL_PRECIO = 1.25;
const POR_DOLAR = 1_000_000;
/** El resumen de cada persona suma 33 caracteres, y el proveedor acepta 128. */
const NOMBRE = /^[A-Za-z0-9_-]{3,60}$/;

/** El secreto de los avisos en bytes, o null: `whsec_` y lo demás en base64. */
export function bytesDelSecreto(s: string): Uint8Array<ArrayBuffer> | null {
  const m = /^whsec_([A-Za-z0-9+/]{32,}={0,2})$/.exec(s);
  if (!m?.[1]) return null;
  try {
    return Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Lee `PACKS_QR_PRECIOS`. Cualquier cosa mal escrita, o de un pack que no se vende, rechaza todo (null). */
export function leerPreciosDePacks(s: string, packs: Config["packs"]): PrecioDePack[] | null {
  const precios: PrecioDePack[] = [];
  for (const parte of s.split(",")) {
    const campos = parte.trim().split(":");
    const pack = packs.find((p) => p.id === campos[0]);
    const centavos = centavosDe(campos[1]);
    const minimo = unidades(campos[2]);
    if (campos.length !== 3 || !pack || precios.some((p) => p.id === pack.id) || centavos === null || minimo === null || minimo <= 0) return null;
    // Lo que llega de un pago con QR puede pasar por poco del precio en dólares. Muy por encima es un número corrido: no dejaría pasar ninguna venta.
    if (minimo > pack.monto * MINIMO_SOBRE_EL_PRECIO) return null;
    precios.push({ id: pack.id, centavos, minimo: aMillonesimas(minimo) });
  }
  return precios;
}

export function leerPiloto(s: string): ConfigQrPack["piloto"] | null {
  if (s === "todos") return "todos";
  const quienes = s.split(",").map((x) => x.trim());
  return s !== "" && quienes.every((x) => ES_PERSONA.test(x)) ? new Set(quienes) : null;
}

/** Cuánto XLM se guarda por cada pack que se vende. Falta uno, o sobra algo: null. */
export function leerGuardar(s: string, precios: ReadonlyArray<{ id: string }>): Map<string, number> | null {
  const guardar = new Map<string, number>();
  for (const parte of s.split(",")) {
    const [id = "", xlm, ...mas] = parte.trim().split(":");
    const stroops = unidades(xlm);
    if (mas.length || guardar.has(id) || stroops === null || stroops <= 0) return null;
    guardar.set(id, stroops);
  }
  return precios.length > 0 && precios.every((p) => guardar.has(p.id)) ? guardar : null;
}

/** La configuración con que corre el servicio. */
export function leerConfigQrPack(env: EnvQrPack, cfg: Pick<Config, "red" | "altas" | "packs" | "llave">): ConfigQrPack {
  const de = (v: string | undefined) => (v ?? "").trim();
  const pedida = env.PACKS_QR === "1";
  const falta: string[] = [];
  const dolares = (v: string | undefined, fabrica: number, nombre: string, desde = 1): number => {
    const t = de(v);
    const n = t === "" ? fabrica : /^\d{1,6}$/.test(t) ? Number(t) : -1;
    if (n < desde || n > TECHO) falta.push(nombre);
    return Math.max(0, n) * POR_DOLAR;
  };
  const secreto = de(env.PACKS_QR_LLAVE);
  const nombre = de(env.PACKS_QR_NOMBRE);
  const escrita = de(env.PACKS_QR_CUENTA_COBRO);
  const llaveCobro = de(env.PACKS_QR_LLAVE_COBRO);
  if (cfg.red !== "mainnet" || !cfg.altas) falta.push("altas");
  if (!cfg.llave.activa) falta.push("huella");
  if (secreto.length < 16 || /^sec_testnet_/i.test(secreto)) falta.push("llave");
  if (!NOMBRE.test(nombre)) falta.push("nombre");
  // La que cobra es otra que la caja: una sola llave no puede mandar los cobros y mover lo cobrado.
  if (!direccionBienEscrita(escrita) || mismaCuenta(escrita, CAJA)) falta.push("cuenta-cobro");
  else if (cuentaDeLaLlave(llaveCobro) !== escrita.toLowerCase()) falta.push("llave-cobro");
  const mira = falta.length === 0;
  const aviso = de(env.PACKS_QR_AVISO_SECRETO);
  if (!bytesDelSecreto(aviso)) falta.push("aviso-secreto");
  if (!cfg.packs.length) falta.push("packs");
  const precios = leerPreciosDePacks(de(env.PACKS_QR_PRECIOS), cfg.packs);
  if (precios === null) falta.push("precios");
  const piloto = leerPiloto(de(env.PACKS_QR_PILOTO));
  if (piloto === null) falta.push("piloto");
  const firma = de(env.PACKS_QR_FIRMA) || "despues";
  if (firma !== "antes" && firma !== "despues") falta.push("firma");
  const guardar = leerGuardar(de(env.PACKS_XLM_GUARDAR), precios ?? []);
  if (guardar === null) falta.push("guardar");
  const semana = dolares(env.PACKS_QR_SEMANA, SEMANA_POR_DEFECTO, "semana");
  const personaSemana = dolares(env.PACKS_QR_PERSONA_SEMANA, PERSONA_SEMANA_POR_DEFECTO, "persona-semana");
  const primeraHasta = dolares(env.PACKS_QR_PRIMERA_HASTA, PRIMERA_HASTA_POR_DEFECTO, "primera-hasta");
  const entregaMano = dolares(env.PACKS_QR_ENTREGA_MANO, 0, "entrega-mano", 0);
  return {
    activa: pedida && falta.length === 0,
    mira,
    precios: precios ?? [],
    piloto: piloto ?? new Set(),
    semana,
    personaSemana,
    primeraHasta,
    entregaMano,
    firma: firma === "antes" ? "antes" : "despues",
    guardar: guardar ?? new Map(),
    nombre,
    cobro: direccionBienEscrita(escrita) ? escrita.toLowerCase() : "",
    llaveCobro,
    aviso,
    secreto,
    falta: pedida ? falta : [],
  };
}
