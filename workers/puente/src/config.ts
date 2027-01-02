/**
 * Lo que se configura del puente. Una regla: o todo está bien escrito o el servicio no mueve nada. Nunca a medias, porque
 * acá un dato mal puesto mueve dinero a donde no va. Lo que está mal se dice con el nombre de la variable y nunca con su
 * valor: cuatro de ellas son secretos.
 *
 * Apagado se lee todo igual: un pase que quedó a la mitad hay que terminarlo, y un robo no espera a que lo prendan.
 */
import { FirmanteDeOrigen, TOPE_DEL_PERMISO } from "./firma";
import { FirmanteDeLlegada } from "./llegada";
import { leerDolares } from "./montos";
import { type ClaveDeRed, LLEGADAS, ORIGENES, type Etapa, origenDe } from "./redes";

export interface EntornoDelPuente {
  /** `1` lo prende. `0` o vacía: no empieza pases y termina el que esté a la mitad. Otra cosa: no hace nada y lo dice. */
  PUENTE?: string;
  /** `1`: hace todo menos mandar y anota lo que haría. */
  PUENTE_ENSAYO?: string;
  /** `1`: el corte total. No manda nada, tampoco lo que está a la mitad. */
  PUENTE_CORTE?: string;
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
  /** Secreto: la clave que deja ver el estado. 32 caracteres o más. */
  PUENTE_CLAVE_LEER?: string;
  /** Secreto: la clave que deja pausar, pasar ahora y reintentar. Distinta de la otra. */
  PUENTE_CLAVE_OPERAR?: string;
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

/** `mal`: lo que tiene un valor que no sirve. `falta`: lo que está vacío. Con una sola cosa en cualquiera de las dos, no hay puente. */
export interface Lectura {
  puente: Puente | null;
  /** Lo que piden las variables, sin contar si una persona lo pausó. */
  prendido: boolean;
  ensayo: boolean;
  corte: boolean;
  mal: string[];
  falta: string[];
}

export const HORA_MS = 3_600_000;
const GWEI = 1_000_000_000n;
/** Ninguna configuración puede ofrecer más que esto por unidad de gas. */
const GWEI_MAXIMO = 5_000n;

/** El largo mínimo de una clave. */
const CLAVE_MINIMA = 32;

const limpio = (x: string | undefined): string => (x ?? "").trim();
/** Lo que no puede estar vacío. */
const HACEN_FALTA = ["RED", "PUENTE_DESTINO", "PUENTE_CUENTA", "PUENTE_PAGADORA", "PUENTE_LLAVE_ORIGEN", "PUENTE_LLAVE_LLEGADA", "PUENTE_CLAVE_LEER", "PUENTE_CLAVE_OPERAR"] as const;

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

/** Un interruptor: `1` prende, `0` o vacía apaga, y otra cosa está mal escrita. */
function interruptor(env: EntornoDelPuente, nombre: "PUENTE" | "PUENTE_ENSAYO" | "PUENTE_CORTE", mal: string[]): boolean {
  const v = limpio(env[nombre]);
  if (v !== "" && v !== "0" && v !== "1") mal.push(nombre);
  return v === "1";
}

/** Lee todo para una red de origen. Con una sola cosa mal o vacía no hay puente, y dice cuáles son. */
export function leerPuente(env: EntornoDelPuente, clave: string | undefined): Lectura {
  const mal: string[] = [];
  const falta: string[] = HACEN_FALTA.filter((n) => !limpio(env[n]));
  const lectura: Lectura = { puente: null, prendido: interruptor(env, "PUENTE", mal), ensayo: interruptor(env, "PUENTE_ENSAYO", mal), corte: interruptor(env, "PUENTE_CORTE", mal), mal, falta };
  /** Solo se queja de lo que tiene algo escrito: lo vacío ya está dicho. */
  const estaMal = (nombre: (typeof HACEN_FALTA)[number]) => {
    if (!falta.includes(nombre)) mal.push(nombre);
  };
  const red = origenDe(clave ?? "");
  if (!red || red.etapa !== limpio(env.RED)) estaMal("RED");
  const reglas = leerReglas(env, mal);
  const gwei = limpio(env.PUENTE_TOPE_GWEI);
  if (gwei && (!/^\d{1,5}$/.test(gwei) || BigInt(gwei) < 1n || BigInt(gwei) > GWEI_MAXIMO)) mal.push("PUENTE_TOPE_GWEI");
  const [leer, operar] = [limpio(env.PUENTE_CLAVE_LEER), limpio(env.PUENTE_CLAVE_OPERAR)];
  if (leer.length < CLAVE_MINIMA) estaMal("PUENTE_CLAVE_LEER");
  if (operar.length < CLAVE_MINIMA || operar === leer) estaMal("PUENTE_CLAVE_OPERAR");
  if (!red || mal.length) return lectura;

  const destino = limpio(env.PUENTE_DESTINO);
  const pagadora = limpio(env.PUENTE_PAGADORA);
  let origen: FirmanteDeOrigen | null = null;
  let llegada: FirmanteDeLlegada | null = null;
  try {
    origen = new FirmanteDeOrigen(limpio(env.PUENTE_LLAVE_ORIGEN), clave as ClaveDeRed, destino, gwei ? BigInt(gwei) * GWEI : red.topeDeComision);
  } catch (e) {
    estaMal((e as { palabra?: string }).palabra === "destino" ? "PUENTE_DESTINO" : "PUENTE_LLAVE_ORIGEN");
  }
  try {
    llegada = new FirmanteDeLlegada(limpio(env.PUENTE_LLAVE_LLEGADA), LLEGADAS[red.etapa]);
  } catch {
    estaMal("PUENTE_LLAVE_LLEGADA");
  }
  // Cada llave tiene que ser la de la cuenta escrita al lado: una pegada de otro lugar no arranca.
  if (origen && origen.cuenta !== limpio(env.PUENTE_CUENTA).toLowerCase()) estaMal("PUENTE_CUENTA");
  // La que paga comisiones no puede ser la que guarda los cobros.
  if ((llegada && llegada.cuenta !== pagadora) || pagadora === destino) estaMal("PUENTE_PAGADORA");
  if (!origen || !llegada || mal.length || falta.length) return lectura;
  return { ...lectura, puente: { clave: clave as ClaveDeRed, reglas, origen, llegada } };
}
