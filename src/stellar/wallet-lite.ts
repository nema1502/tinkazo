import { senalConPlazo } from "../senal-con-plazo";
import freighter from "@stellar/freighter-api";
import { esDireccionG } from "./direccion-g";
import { HORIZON_URLS, network } from "./config";
import { grifoApagado } from "./grifo";
import { ponerEnElToque, type EnElToque } from "./billeteras/en-el-toque";

/**
 * Lo de las wallets que no necesita el SDK de Stellar.
 *
 * El SDK pesa casi 700 KB sin comprimir y la ventana de ingreso lo bajaba
 * entero para preguntarle a Freighter si estaba instalada: dos segundos con
 * un celular y 4G lenta antes de ver las opciones (medición del 17 de octubre
 * de 2026). Acá vive todo lo que se puede hacer sin él: Freighter (que habla
 * con su extensión, no con la red), el saldo y el grifo (son un `fetch`), los
 * errores y cuál es la wallet activa. La cuenta de prueba, que sí necesita el
 * SDK para armar su par de llaves, sigue en `wallet.ts`, que además reexporta
 * todo esto: quien importe `wallet.ts` no nota la diferencia.
 */

export type WalletKind = "external" | "guest";

export interface SignedTx {
  signedTxXdr: string;
  signerAddress?: string;
}

export interface WalletAdapter {
  readonly kind: WalletKind;
  /** Nombre para la interfaz: "Varial", "Cuenta de prueba"… */
  readonly label: string;
  /** Dirección activa, o null si no hay sesión. */
  readonly address: string | null;
  connect(): Promise<string>;
  disconnect(): Promise<void>;
  /**
   * Passphrase de la red donde está la wallet, o null si no se puede saber.
   * Sirve para avisar antes de firmar cuando la wallet está en otra red.
   */
  networkPassphrase(): Promise<string | null>;
  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; justoAntesDeAbrir?: () => void },
  ): Promise<SignedTx>;
  /** La ventana que hay que apartar en el toque de sellar, si esta billetera se abre en una. */
  readonly enElToque?: EnElToque | undefined;
}

/** Errores que la interfaz distingue para mostrar el mensaje correcto. */
export const WALLET_ERRORS = {
  notInstalled: "wallet-not-installed",
  rejected: "wallet-rejected",
  /** La billetera falló, sin que la persona dijera que no. */
  fallo: "wallet-fallo",
  /** El navegador no dejó abrir la ventana de la billetera, y en ese momento no se puede pedir otro toque. */
  sinVentana: "wallet-sin-ventana",
  guestTestnetOnly: "guest-testnet-only",
  guestNotConnected: "guest-not-connected",
  friendbot: "friendbot-failed",
  /** El navegador no dejó abrir la ventana de Google (wallet-pollar.ts: `ENTRADA_BLOQUEADA`). */
  popupBlocked: "popup-blocked",
  /** La persona cerró la ventana de Google antes de entrar (wallet-pollar.ts: `ENTRADA_CERRADA`). */
  popupClosed: "popup-closed",
  /** Pollar no pudo armar la entrada con Google (wallet-pollar.ts: `ENTRADA_SIN_SESION`). */
  popupNoSession: "popup-nosession",
  /** Un Salir de este navegador espera a otra pestaña ocupada con la cuenta de antes (wallet-pollar.ts: `ENTRADA_ESPERA_UN_SALIR`). */
  salirPendiente: "salir-pendiente",
} as const;

/* ----------------------------------------------------------------- Varial (antes Freighter) */

/**
 * La billetera del navegador se llama Varial desde el 29 de octubre de 2026 (antes Freighter). Lo que ve la persona dice
 * Varial. El paquete `@stellar/freighter-api`, estos identificadores y la clave `freighter` de las sesiones guardadas y de
 * las métricas conservan el nombre viejo: la propia billetera los mantiene así y cambiarlos rompería sesiones abiertas.
 */
class FreighterWallet implements WalletAdapter {
  readonly kind = "external" as const;
  readonly label = "Varial";
  address: string | null = null;

  /** ¿Está instalada la extensión? */
  static async installed(): Promise<boolean> {
    try {
      const { isConnected, error } = await freighter.isConnected();
      return !error && isConnected;
    } catch {
      return false;
    }
  }

  /** ¿Ya le diste permiso a este sitio? Pregunta sin abrir ningún popup. */
  static async allowed(): Promise<boolean> {
    try {
      const { isAllowed, error } = await freighter.isAllowed();
      return !error && isAllowed;
    } catch {
      return false;
    }
  }

  /** Retoma la sesión sin pedir permiso: solo si ya estaba concedido. */
  async restore(): Promise<string | null> {
    if (!(await FreighterWallet.allowed())) return null;
    const { address, error } = await freighter.getAddress();
    if (error || !address) return null;
    this.address = address;
    return address;
  }

  async connect(): Promise<string> {
    if (!(await FreighterWallet.installed())) {
      throw new Error(WALLET_ERRORS.notInstalled);
    }
    const { address, error } = await freighter.requestAccess();
    if (error || !address) throw new Error(WALLET_ERRORS.rejected, { cause: error });
    this.address = address;
    return address;
  }

  async disconnect(): Promise<void> {
    // Freighter no expone "cerrar sesión": la app olvida la dirección y la
    // próxima conexión vuelve a pedir permiso si el usuario lo revocó.
    this.address = null;
  }

  async networkPassphrase(): Promise<string | null> {
    try {
      const { networkPassphrase, error } = await freighter.getNetwork();
      return error ? null : (networkPassphrase ?? null);
    } catch {
      return null;
    }
  }

  async signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string; justoAntesDeAbrir?: () => void },
  ): Promise<SignedTx> {
    const passphrase = opts?.networkPassphrase ?? network.networkPassphrase, cuenta = opts?.address ?? this.address;
    opts?.justoAntesDeAbrir?.();
    const { signedTxXdr, signerAddress, error } = await freighter.signTransaction(xdr, {
      networkPassphrase: passphrase,
      ...(opts?.address ? { address: opts.address } : {}),
    });
    if (error) throw new Error(WALLET_ERRORS.rejected, { cause: error });
    if (cuenta) await (await import("./billeteras/comparar")).exigirLoPedido(xdr, signedTxXdr, passphrase, cuenta);
    return { signedTxXdr, signerAddress };
  }
}

/* ------------------------------------------------------------------ invitada */

/** Dónde guarda su llave la cuenta de prueba (ver `GuestWallet` en `wallet.ts`). */
export const GUEST_KEY = "tinkazo.guest.secret.testnet";

/** Hay una cuenta de prueba guardada en este navegador. */
export function guestStored(): boolean {
  try {
    return !!localStorage.getItem(GUEST_KEY);
  } catch {
    return false;
  }
}

/** La cuenta de prueba solo se ofrece en testnet. */
export const guestAvailable = (): boolean => network.name === "testnet";

/* --------------------------------------------------------------- fondos */

/**
 * Le pone XLM de prueba a la cuenta: la crea si no existe y, si ya existe, la carga.
 *
 * Sirve para cualquier cuenta, no solo la de prueba que genera el navegador:
 * una cuenta de Google recién creada tampoco tiene con qué pagar la comisión,
 * y este es el grifo oficial de testnet.
 *
 * El grifo solo crea cuentas. A una que ya existe le contesta 400 y no le pone
 * nada: una cuenta de Google existe desde que se entra, con 0 XLM. Hasta el
 * 19 de diciembre de 2026 ese 400 se tomaba como hecho y la cuenta seguía en
 * cero (#625). Ahora, con el 400, la carga una cuenta puente que crea el grifo
 * (`recarga-de-prueba.ts`).
 *
 * Con `?grifo=0` no hace nada ni llama a la red (ver `grifo.ts`): el grifo se
 * apagó a propósito para probar con una cuenta vacía.
 *
 * `sin-respuesta`: el grifo no contestó a tiempo. No se sabe si está caído o si tarda en crear la cuenta, así que no es un sí
 * ni un no: quien llama lo resuelve mirando el saldo.
 */
export async function fundWithFriendbot(address: string): Promise<void | "sin-respuesta"> {
  const grifo = network.friendbotUrl;
  if (!grifo || grifoApagado) return;
  try {
    // Con tope: un grifo que no contesta no puede dejar colgado a quien espera la carga.
    const res = await fetch(`${grifo}/?addr=${encodeURIComponent(address)}`, conTope(TOPE_DEL_GRIFO_MS)).catch((e: unknown) => {
      if (pasoElTope(e)) return null;
      throw e;
    });
    if (!res) return "sin-respuesta";
    if (res.status === 400) {
      // Solo el 400 de "la cuenta ya existe" se carga por la puente. Otro motivo del grifo es un error, y una cuenta de
      // contrato no se puede cargar con un pago de la red de prueba.
      if (!esDireccionG(address) || !(await elGrifoDiceQueYaExiste(res))) throw new Error("friendbot 400");
      const { recargarCuentaExistente } = await import("./recarga-de-prueba");
      await recargarCuentaExistente(address, { friendbotUrl: grifo, horizonUrl: horizonBase(), passphrase: network.networkPassphrase });
      return;
    }
    if (!res.ok) throw new Error(`friendbot ${res.status}`);
  } catch (e) {
    throw new Error(WALLET_ERRORS.friendbot, { cause: e });
  }
}

/** El pedido se cortó por su tope. Los Safari viejos lo dicen con un `AbortError` (`senal-con-plazo.ts`). */
const pasoElTope = (e: unknown): boolean => ["TimeoutError", "AbortError"].includes((e as { name?: string } | null)?.name ?? "");

/** Lee el motivo de un 400 del grifo: es "la cuenta ya existe" si el cuerpo lo dice ("already" o `op_already_exists`). */
async function elGrifoDiceQueYaExiste(res: Response): Promise<boolean> {
  try {
    const cuerpo = (await res.json()) as Record<string, unknown>;
    return JSON.stringify(cuerpo).toLowerCase().includes("already");
  } catch {
    return false;
  }
}

/** Cuánto se espera la primera respuesta del grifo. */
export const TOPE_DEL_GRIFO_MS = 20_000;

/** Un tope para un pedido que también anda en los Safari anteriores al 16 (`senal-con-plazo.ts`). */
const conTope = (ms: number): { signal: AbortSignal } => ({ signal: senalConPlazo(ms) });

/**
 * Si la cuenta ya existe en la red: `false` con el 404 de Horizon, `null` si no se sabe. Sirve para no pedirle al grifo
 * que cree una cuenta de Google o de correo que Pollar todavía está creando.
 */
export async function cuentaExiste(address: string): Promise<boolean | null> {
  try {
    const res = await fetch(`${horizonBase()}/accounts/${encodeURIComponent(address)}`, conTope(12_000));
    if (res.status === 404) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}

/** Lo que Horizon dice de una cuenta, lo que usa esta página. */
export interface CuentaEnHorizon {
  subentry_count?: number;
  num_sponsoring?: number;
  num_sponsored?: number;
  balances?: { asset_type?: string; balance?: string; selling_liabilities?: string }[];
}

/**
 * Cuántos XLM tiene una cuenta. `0` si no existe todavía.
 *
 * Se pregunta a Horizon y no al RPC porque el saldo es un dato de cuenta, no
 * de contrato, y Horizon lo devuelve de una. `alLeer` recibe la cuenta entera de
 * esa misma lectura, para quien necesita algo más que el saldo.
 */
export async function xlmBalance(address: string, alLeer?: (cuenta: CuentaEnHorizon) => void): Promise<number> {
  const base = horizonBase();
  try {
    const res = await fetch(`${base}/accounts/${encodeURIComponent(address)}`, {
      signal: senalConPlazo(12_000),
    });
    // 404 es "la cuenta no existe todavía", que para esto es lo mismo que cero.
    if (res.status === 404) return 0;
    if (!res.ok) return -1;
    const body = (await res.json()) as CuentaEnHorizon;
    alLeer?.(body);
    const native = body.balances?.find((b) => b.asset_type === "native");
    return Number(native?.balance ?? 0);
  } catch {
    // Sin respuesta no se afirma nada: -1 significa "no sé".
    return -1;
  }
}

const horizonBase = (): string => HORIZON_URLS[network.name];

/* -------------------------------------------------------------------- sesión */

export const freighterWallet = new FreighterWallet();

let active: WalletAdapter | null = null;

export const activeWallet = (): WalletAdapter | null => active;

export function setActiveWallet(w: WalletAdapter | null): void {
  active = w;
  ponerEnElToque(w?.enElToque);
}

export const freighterAllowed = (): Promise<boolean> => FreighterWallet.allowed();

export const freighterInstalled = (): Promise<boolean> => FreighterWallet.installed();
