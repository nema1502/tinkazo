/**
 * Dónde se ofrece la llave y con qué identificador de la passkey (el RP ID de WebAuthn). Puro, sin importar nada.
 *
 * - Con la llave de la red principal (`VITE_LLAVE=1`), solo en `https://tinkazo.app` y con el RP ID `tinkazo.app`
 *   (`VITE_LLAVE_RP_ID`, que si se pone tiene que decir eso mismo). Ni en www.tinkazo.app, ni en tinkazo.vercel.app, ni
 *   en las vistas previas: una passkey creada ahí quedaría atada a otro nombre, y el portero exige el de la red principal.
 * - Con la de prueba (`VITE_LLAVE=prueba`), solo en `localhost` (nunca 127.0.0.1: WebAuthn no acepta una IP como RP ID) y
 *   con el origen de la página, contra un portero local.
 * - Apagada, o en cualquier otro anfitrión: null, y la opción no se muestra.
 */

/** El RP ID de la red principal. */
export const RP_ID_PRINCIPAL = "tinkazo.app";
/** El único origen de la red principal. */
export const ORIGEN_PRINCIPAL = "https://tinkazo.app";
/** El RP ID de la corrida local contra la red de prueba. */
export const RP_ID_LOCAL = "localhost";

export interface RpDeLaLlave {
  /** El RP ID con que se crea y se usa la passkey. */
  rpId: string;
  /** Los orígenes que se aceptan en lo que firma la passkey: el de esta página y ninguno más. */
  origenes: readonly string[];
  /** La red en la que sella. */
  red: "mainnet" | "testnet";
}

export interface LugarDeLaPagina {
  /** La bandera del armado: `1`, `prueba` o null. */
  armado: "1" | "prueba" | null;
  /** `location.hostname`. */
  host: string;
  /** `location.origin`. */
  origen: string;
  /** `VITE_LLAVE_RP_ID`, si el armado la trae. */
  rpIdDelArmado?: string | null | undefined;
}

const ORIGEN_LOCAL = /^http:\/\/localhost:\d{2,5}$/;

/** El RP ID y los orígenes de la llave en esta página, o null si acá no se ofrece. */
export function rpDeLaLlave(l: LugarDeLaPagina): RpDeLaLlave | null {
  const pedido = (l.rpIdDelArmado ?? "").trim();
  if (l.armado === "1") {
    if (pedido !== "" && pedido !== RP_ID_PRINCIPAL) return null;
    if (l.host !== RP_ID_PRINCIPAL || l.origen !== ORIGEN_PRINCIPAL) return null;
    return { rpId: RP_ID_PRINCIPAL, origenes: Object.freeze([ORIGEN_PRINCIPAL]), red: "mainnet" };
  }
  if (l.armado === "prueba") {
    if (pedido !== "" && pedido !== RP_ID_LOCAL) return null;
    if (l.host !== RP_ID_LOCAL || !ORIGEN_LOCAL.test(l.origen)) return null;
    return { rpId: RP_ID_LOCAL, origenes: Object.freeze([l.origen]), red: "testnet" };
  }
  return null;
}
