/**
 * Lo que un papel de `src/dinero/` toma de la configuración: la red, las cuentas de Tinkazo y el costo de cada envío. Entra siempre como dato.
 * En la red principal no se puede cambiar ni quién emite el dólar digital ni la espera de la ayuda: un dato de más lanza.
 */
import { Asset, Networks, StrKey } from "@stellar/stellar-sdk/base";

export type RedDelDinero = "mainnet" | "testnet";

/** Quién emite el dólar digital (USDC de Circle) en cada red. Son los de `src/stellar/pagos.ts`, y una prueba los compara. */
export const EMISOR_DEL_DOLAR: Record<RedDelDinero, string> = {
  mainnet: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  testnet: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
};

/** Cuánto pasa entre el primer papel de la ayuda y el segundo: 48 horas, en segundos. */
export const ESPERA_DE_LA_AYUDA_S = 172_800;

export interface Casa {
  red: RedDelDinero;
  /** La cuenta de Tinkazo que paga las reservas (G…). */
  reservas: string;
  /** La cuenta de cobros (G…), adonde va el costo de cada envío. */
  cobros: string;
  /** El costo exacto de un envío, en diezmillonésimas de dólar. En cero, solo se puede cerrar: mandar pide siempre su costo. */
  costo: bigint;
  /** Las otras cuentas de Tinkazo (la que paga las comisiones, la que sortea): nadie manda a ellas ni ayuda con ellas. */
  otras?: readonly string[];
  /** Solo en la red de prueba: otro emisor, para ensayar con dólares inventados. */
  emisor?: string;
  /** Solo en la red de prueba: una espera más corta, en segundos, para ensayar la ayuda. */
  esperaS?: number;
}

/** La configuración ya comprobada. */
export interface CasaLeida {
  passphrase: string;
  dolar: Asset;
  emisor: string;
  reservas: string;
  cobros: string;
  costo: bigint;
  esperaS: number;
  /** Las cuentas que no son de una persona: las de Tinkazo y la del emisor. Lo que se manda al emisor se pierde. */
  ajenas: ReadonlySet<string>;
}

export const esCuentaG = (x: unknown): x is string => typeof x === "string" && StrKey.isValidEd25519PublicKey(x);

/** Comprueba la configuración. Lanza si algo está mal: es un error de quien la carga, no de la persona. */
export function leerCasa(casa: Casa): CasaLeida {
  const { red, reservas, cobros, costo, otras = [] } = casa;
  if (red !== "mainnet" && red !== "testnet") throw new Error("dinero: la red no es una de las dos");
  if (red === "mainnet" && (casa.emisor !== undefined || casa.esperaS !== undefined)) {
    throw new Error("dinero: en la red principal el emisor y la espera son fijos");
  }
  const emisor = casa.emisor ?? EMISOR_DEL_DOLAR[red];
  const esperaS = casa.esperaS ?? ESPERA_DE_LA_AYUDA_S;
  if (![reservas, cobros, emisor, ...otras].every(esCuentaG)) throw new Error("dinero: falta una cuenta de la configuración o está mal escrita");
  if (reservas === cobros) throw new Error("dinero: las reservas y los cobros van en cuentas distintas");
  if (typeof costo !== "bigint" || costo < 0n) throw new Error("dinero: el costo no es un monto");
  if (!Number.isSafeInteger(esperaS) || esperaS < 1) throw new Error("dinero: la espera no son segundos");
  return {
    passphrase: red === "mainnet" ? Networks.PUBLIC : Networks.TESTNET,
    dolar: new Asset("USDC", emisor),
    emisor,
    reservas,
    cobros,
    costo,
    esperaS,
    ajenas: new Set([reservas, cobros, emisor, ...otras]),
  };
}
