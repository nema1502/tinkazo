/**
 * Lo que se configura del puente. Una regla: o todo está bien escrito o el servicio no arranca. Nunca a medias, porque
 * acá un dato mal puesto mueve dinero a donde no va. Lo que está mal se dice con el nombre de la variable y nunca con su
 * valor: dos de ellas son llaves.
 */
import { FirmanteDeOrigen, TOPE_DEL_PERMISO } from "./firma";
import { FirmanteDeLlegada } from "./llegada";
import { leerDolares } from "./montos";
import { type ClaveDeRed, LLEGADAS, ORIGENES, type Etapa, origenDe } from "./redes";

export interface EntornoDelPuente {
  /** `1` lo prende. `0` o vacía: apagado. Otra cosa: apagado y anotado. */
  PUENTE?: string;
  /** `testnet` o `mainnet`. Sin valor no se adivina. */
  RED?: string;
  /** La cuenta de Stellar que recibe (G…). En la red principal tiene que ser además la que está escrita en `redes.ts`. */
  PUENTE_DESTINO?: string;
  /** La cuenta de paso (0x…): la dirección que tiene que dar `PUENTE_LLAVE_ORIGEN`. Así una llave pegada de otro lado no arranca. */
  PUENTE_CUENTA?: string;
  /** La cuenta que paga la llegada (G…): la que tiene que dar `PUENTE_LLAVE_LLEGADA`. */
  PUENTE_PAGADORA?: string;
  /** Con cuánto junto sale un pase, en dólares. Por defecto 50. */
  PUENTE_JUNTA?: string;
  /** Cuántas horas espera lo que no llega a la junta. Por defecto 24. */
  PUENTE_HORAS?: string;
  /** Con menos de esto no sale nunca, en dólares. Por defecto 1. */
  PUENTE_MINIMO?: string;
  /** Lo más que lleva un pase, en dólares. Por defecto 300 y nunca más que el permiso (1.000). */
  PUENTE_TOPE?: string;
  /** Lo más que sale en 24 horas, en dólares. Por defecto 600. */
  PUENTE_TOPE_DIA?: string;
  /** Lo más que se ofrece por unidad de gas, en gwei. Vacía: el de la red en `redes.ts`. */
  PUENTE_TOPE_GWEI?: string;
  /** Secreto: la llave de la cuenta de paso, 32 bytes en hexadecimal. */
  PUENTE_LLAVE_ORIGEN?: string;
  /** Secreto: la semilla de la cuenta que paga la llegada. */
  PUENTE_LLAVE_LLEGADA?: string;
}

/** Cuándo sale un pase y de cuánto. En la unidad del dólar de la red de origen. */
export interface Reglas {
  junta: bigint;
  horasMs: number;
  minimo: bigint;
  tope: bigint;
  topeDia: bigint;
}

export interface Puente {
  clave: ClaveDeRed;
  reglas: Reglas;
  origen: FirmanteDeOrigen;
  llegada: FirmanteDeLlegada;
}

export type Lectura = { prendido: true; puente: Puente } | { prendido: false; mal: string[] };

export const HORA_MS = 3_600_000;
const GWEI = 1_000_000_000n;
/** Ninguna configuración puede ofrecer más que esto por unidad de gas. */
const GWEI_MAXIMO = 5_000n;

const limpio = (x: string | undefined): string => (x ?? "").trim();

/** Las redes de origen de una etapa. Hoy hay una por etapa. */
export const origenesDe = (etapa: Etapa): ClaveDeRed[] => (Object.keys(ORIGENES) as ClaveDeRed[]).filter((c) => ORIGENES[c].etapa === etapa);

function leerReglas(env: EntornoDelPuente, mal: string[]): Reglas {
  const dolares = (nombre: "PUENTE_JUNTA" | "PUENTE_MINIMO" | "PUENTE_TOPE" | "PUENTE_TOPE_DIA", porDefecto: string): bigint => {
    const n = leerDolares(limpio(env[nombre]) || porDefecto);
    if (n === null || n <= 0n) mal.push(nombre);
    return n ?? 0n;
  };
  const minimo = dolares("PUENTE_MINIMO", "1");
  const junta = dolares("PUENTE_JUNTA", "50");
  const tope = dolares("PUENTE_TOPE", "300");
  const topeDia = dolares("PUENTE_TOPE_DIA", "600");
  const horas = limpio(env.PUENTE_HORAS) || "24";
  if (!/^\d{1,3}$/.test(horas) || Number(horas) < 1) mal.push("PUENTE_HORAS");
  // Cada número tiene sentido al lado de los otros, o no arranca.
  if (!mal.length) {
    if (minimo > junta) mal.push("PUENTE_JUNTA");
    if (tope > TOPE_DEL_PERMISO || tope < minimo) mal.push("PUENTE_TOPE");
    else if (topeDia < tope) mal.push("PUENTE_TOPE_DIA");
  }
  return { junta, minimo, tope, topeDia, horasMs: Number(horas) * HORA_MS };
}

/** Lee todo para una red de origen. Con una sola cosa mal, el puente queda apagado y dice cuáles son. */
export function leerPuente(env: EntornoDelPuente, clave: string): Lectura {
  const prendido = limpio(env.PUENTE);
  if (prendido === "" || prendido === "0") return { prendido: false, mal: [] };
  const mal: string[] = [];
  if (prendido !== "1") mal.push("PUENTE");
  const red = origenDe(clave);
  const etapa = limpio(env.RED);
  if (!red || red.etapa !== etapa) mal.push("RED");
  const reglas = leerReglas(env, mal);

  const gwei = limpio(env.PUENTE_TOPE_GWEI);
  if (gwei && (!/^\d{1,5}$/.test(gwei) || BigInt(gwei) < 1n || BigInt(gwei) > GWEI_MAXIMO)) mal.push("PUENTE_TOPE_GWEI");
  if (!red || mal.length) return { prendido: false, mal };

  const destino = limpio(env.PUENTE_DESTINO);
  let origen: FirmanteDeOrigen | null = null;
  let llegada: FirmanteDeLlegada | null = null;
  try {
    origen = new FirmanteDeOrigen(limpio(env.PUENTE_LLAVE_ORIGEN), clave as ClaveDeRed, destino, gwei ? BigInt(gwei) * GWEI : red.topeDeComision);
  } catch (e) {
    mal.push((e as { palabra?: string }).palabra === "destino" ? "PUENTE_DESTINO" : "PUENTE_LLAVE_ORIGEN");
  }
  try {
    llegada = new FirmanteDeLlegada(limpio(env.PUENTE_LLAVE_LLEGADA), LLEGADAS[red.etapa]);
  } catch {
    mal.push("PUENTE_LLAVE_LLEGADA");
  }
  if (origen && origen.cuenta !== limpio(env.PUENTE_CUENTA).toLowerCase()) mal.push("PUENTE_CUENTA");
  // La que paga comisiones no puede ser la que guarda los cobros.
  if (llegada && (llegada.cuenta !== limpio(env.PUENTE_PAGADORA) || llegada.cuenta === destino)) mal.push("PUENTE_PAGADORA");
  if (!origen || !llegada || mal.length) return { prendido: false, mal };
  return { prendido: true, puente: { clave: clave as ClaveDeRed, reglas, origen, llegada } };
}
