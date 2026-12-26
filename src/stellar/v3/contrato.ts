import { senalConPlazo } from "../../senal-con-plazo";
import { network, type NetworkName } from "../config";
import deployments from "../deployments.json";
import { crearRpcRed, esFalloDeRpc, rpcRed, type RpcRed } from "../rpc-red";

/**
 * Con qué contrato v3 habla la aplicación y por qué RPC, y cómo se le pregunta. Sin la librería de Stellar.
 *
 * La dirección sale de `deployments.json`, de `v3` adentro de la fila de cada red: nunca es el contrato vigente
 * (`contractId`) ni uno de los anteriores, así que Mis sorteos, el portero y los conteos siguen viendo solo la v2.
 *
 * El que la lista marca con `ensayo` no es oficial: vale solo con la página en localhost. En el sitio es como no tener ninguno.
 */

export interface RedV3 {
  readonly red: NetworkName;
  readonly contractId: string;
  readonly passphrase: string;
  /** Los RPC, en orden, con su cambio automático. */
  readonly rpc: RpcRed;
}

const CONTRATO = /^C[A-Z2-7]{55}$/;

/** El contrato v3 escrito en la lista para una red, o `null` si no tiene o si es de ensayo y la página no está en localhost. */
function contratoEscrito(red: NetworkName): { contractId: string; passphrase: string } | null {
  const fila = (deployments as unknown as Partial<Record<NetworkName, { networkPassphrase?: unknown; v3?: { contractId?: unknown; ensayo?: unknown } } | null>>)[red];
  if (fila?.v3?.ensayo && !enLocalhost()) return null;
  const contractId = fila?.v3?.contractId;
  const passphrase = fila?.networkPassphrase;
  if (typeof contractId !== "string" || !CONTRATO.test(contractId) || typeof passphrase !== "string") return null;
  return { contractId, passphrase };
}

const LOCALES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

const hostDeLaPagina = (): string | null => (typeof location === "undefined" ? null : location.hostname);
const enLocalhost = (host = hostDeLaPagina()): boolean => host !== null && LOCALES.has(host);

let repuesto: { clave: string; red: RedV3 } | null = null;

/**
 * La red de repuesto: una red local de Stellar con la misma frase que la de prueba, para ensayar cuando la de prueba no se
 * puede usar. Va con las dos variables del armado (el RPC y el contrato) y vale solo si la página está en localhost y el RPC
 * también. Fuera de localhost no se miran. En localhost, una sola de las dos o una mal escrita es un error y no se sigue: si
 * no, quien ensaya creería estar en la red de repuesto y estaría en la de prueba.
 */
export function redDeRepuesto(
  rpc: unknown = import.meta.env.VITE_V3_RPC,
  contrato: unknown = import.meta.env.VITE_V3_CONTRATO,
  host: string | null = hostDeLaPagina(),
): RedV3 | null {
  if (!enLocalhost(host) || (!rpc && !contrato)) return null;
  if (typeof rpc !== "string" || typeof contrato !== "string" || !CONTRATO.test(contrato) || !esLocal(rpc)) {
    throw new Error("v3-repuesto: el RPC local y el contrato van los dos, y el RPC tiene que estar en localhost");
  }
  const clave = `${rpc} ${contrato}`;
  if (repuesto?.clave !== clave) {
    const passphrase = deployments.testnet.networkPassphrase;
    repuesto = { clave, red: { red: "testnet", contractId: contrato, passphrase, rpc: crearRpcRed("testnet", [rpc]) } };
  }
  return repuesto.red;
}

function esLocal(direccion: string): boolean {
  try {
    return LOCALES.has(new URL(direccion).hostname);
  } catch {
    return false;
  }
}

/** El contrato v3 de una red, para leer. `null` si esa red no tiene. */
export function redV3(red: NetworkName = network.name): RedV3 | null {
  if (red === "testnet") {
    const local = redDeRepuesto();
    if (local) return local;
  }
  const escrito = contratoEscrito(red);
  return escrito && { red, ...escrito, rpc: rpcRed(red) };
}

/**
 * El contrato v3 con el que la aplicación abre, sella, graba y cierra: solo en la red de prueba. En la principal es `null`
 * aunque la lista tenga una fila, y aunque haya un evento v3 guardado en este navegador.
 */
export function redParaSellarV3(red: NetworkName = network.name): RedV3 | null {
  return red === "testnet" ? redV3(red) : null;
}

/** Un error que contestó el RPC, con su número de JSON-RPC. */
export class ErrorDeRpc extends Error {
  constructor(
    mensaje: string,
    readonly code: number | null,
  ) {
    super(mensaje);
    this.name = "ErrorDeRpc";
  }
}

/** ¿Ese RPC no está sirviendo? Se cortó, tardó, está lleno, contestó algo que no es JSON o falló por dentro. */
export const noSirveElRpc = (e: unknown): boolean => (e instanceof ErrorDeRpc ? e.code === -32603 : esFalloDeRpc(e));

async function pedirA(url: string, metodo: string, params: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, ...(params === undefined ? {} : { params }) }),
    signal: senalConPlazo(15_000),
  });
  if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
  let cuerpo: { result?: Record<string, unknown>; error?: { message?: unknown; code?: unknown } } | null;
  try {
    cuerpo = (await res.json()) as typeof cuerpo;
  } catch (e) {
    throw new Error("rpc-sin-respuesta: no contestó JSON", { cause: e });
  }
  if (cuerpo?.error) {
    const { message, code } = cuerpo.error;
    throw new ErrorDeRpc(typeof message === "string" ? message : "rpc-error", typeof code === "number" ? code : null);
  }
  if (!cuerpo?.result) throw new Error("rpc-sin-respuesta: sin resultado");
  return cuerpo.result;
}

/**
 * Una lectura al RPC. Si el vigente no sirve, se lee del otro de la lista. Vale también con el RPC fijado por un envío en
 * curso, porque acá solo se lee y toda lectura de esta carpeta dice de qué bloque salió.
 */
export async function pedirRpc(red: RedV3, metodo: string, params?: unknown): Promise<Record<string, unknown>> {
  const url = red.rpc.actual();
  try {
    return await pedirA(url, metodo, params);
  } catch (e) {
    const lista = red.rpc.lista();
    const otro = lista[(lista.indexOf(url) + 1) % lista.length];
    if (!noSirveElRpc(e) || otro === undefined || otro === url) throw e;
    const r = await pedirA(otro, metodo, params);
    // Con el RPC fijado por un envío, el cambio queda pendiente para cuando se suelte. Si otro pedido ya cambió, cambiar de nuevo volvería
    // al que no sirve.
    if (red.rpc.actual() === url) red.rpc.cambiar(e instanceof Error ? e.message.slice(0, 80) : "fallo");
    return r;
  }
}
