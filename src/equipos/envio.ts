import { firmoOtra } from "../stellar/billeteras/comparar";
import type { WalletAdapter } from "../stellar/wallet-lite";
import { enviarTransaccion, type MotivoDeEnvio, type ResultadoDeEnvio } from "./horizon";
import { errorKey, esDeRed } from "../stellar/errores";

/**
 * Aprobar y mandar la transacción de cupones, en el mismo toque de Dar cupones y con la cuenta con la que se entró.
 *
 *  - Una billetera propia (Freighter y las demás) o la cuenta de prueba de testnet, si es la cuenta del evento: la aprueba
 *    y la página la manda.
 *  - La cuenta de Google o de correo (Pollar), si es la cuenta del evento y estamos en Prueba: la firma y la manda ella,
 *    con `signAndSubmit`, igual que Mandar (`ui/mandar-usdc.ts`). La puerta de firmas confirma solo la transacción que la
 *    página acaba de armar (`atenderFirmas`, en `wallet-pollar.ts`), y el toque de Dar cupones es el consentimiento.
 *  - La cuenta de Google en Oficial, NO: ahí la firma de esa cuenta se vota solo para el sello, el sorteo y los pagos
 *    que pasan su regla (`motivoContraLoPermitido`, docs/architecture.md, D-27), y un pago de cupones no está entre ellos.
 *    No se le pide nada y sale `con-google`. El panel lo dice antes, al abrir el registro (`ui/equipos-sala.ts`).
 *
 * Nunca se devuelve un código para aprobar en otra herramienta (issue 583): sin la cuenta del evento abierta, sale el
 * motivo y el panel ofrece entrar con ella.
 */

export type Aprobacion =
  | { tipo: "enviado"; hash: string }
  /** La cuenta de Google dejó la aprobación en camino: puede entrar en unos segundos. No se manda de nuevo. */
  | { tipo: "en-camino" }
  | { tipo: "fallo"; motivo: MotivoDeEnvio | "rechazada" | "otra-red" | "cancelada" | "firmo-otra" | "sin-billetera" | "otra-cuenta" | "con-google" };

export interface DependenciasDeEnvio {
  billetera: WalletAdapter | null;
  passphrase: string;
  /** El modo de la pestaña. Sin decirlo, se cuida como en Oficial. */
  red?: "testnet" | "mainnet";
  enviar?: (xdr: string) => Promise<ResultadoDeEnvio>;
}

/** Una billetera que firma y envía por su cuenta (Pollar). */
interface QueSeEnviaSola {
  submitsItself: true;
  signAndSubmit(xdr: string): Promise<string>;
}

const seEnviaSola = (w: WalletAdapter): w is WalletAdapter & QueSeEnviaSola => (w as { submitsItself?: boolean }).submitsItself === true;

/** Si la cuenta de Google o de correo da los cupones en este modo: en Prueba sí, en Oficial no (D-27). */
export const cuponesConLaCuentaDeGoogle = (red: "testnet" | "mainnet"): boolean => red === "testnet";

/** Lo que dijo la red, leído del mensaje con que la cuenta de Google rechaza el envío (`mensajeDeRechazo`). */
function motivoDelRechazo(e: unknown): MotivoDeEnvio | "cancelada" {
  // La persona dijo que no: no es la red la que no aceptó.
  if (errorKey(e) === "userRejected") return "cancelada";
  if (e instanceof DOMException && (e.name === "NetworkError" || e.name === "TimeoutError" || e.name === "AbortError")) return "red";
  // Los cortes llegan con texto ("Failed to fetch", "Request timed out..."): con el mismo criterio que el sello. Un error de
  // código (un TypeError cualquiera) no es un corte, y no se dice "sin conexión".
  if (esDeRed(e)) return "red";
  const texto = e instanceof Error ? e.message : "";
  if (/op_no_destination/.test(texto)) return "sin-destino";
  if (/tx_insufficient_balance|op_underfunded|tx_insufficient_fee/.test(texto)) return "sin-saldo";
  if (/tx_bad_seq/.test(texto)) return "secuencia";
  if (/tx_too_late|tx_too_early/.test(texto)) return "tarde";
  return "rechazada";
}

async function conLaCuentaDeGoogle(w: QueSeEnviaSola, xdr: string): Promise<Aprobacion> {
  try {
    return { tipo: "enviado", hash: await w.signAndSubmit(xdr) };
  } catch (e) {
    // Una co-firma pendiente, o un envío que salió y no se sabe cómo terminó (`TX_SUBMIT_UNCONFIRMED`, `DUPLICATE`...): la
    // transacción puede entrar después. No es un fallo ni se reintenta a ciegas: se mira la red, igual que el sello.
    if (errorKey(e) === "unconfirmed") return { tipo: "en-camino" };
    return { tipo: "fallo", motivo: motivoDelRechazo(e) };
  }
}

export async function aprobarYEnviar(xdr: string, origen: string, d: DependenciasDeEnvio): Promise<Aprobacion> {
  const w = d.billetera;
  if (!w) return { tipo: "fallo", motivo: "sin-billetera" };
  // En Oficial, la cuenta de Google no da cupones sea cual sea la cuenta del evento: se dice eso, no que entre con otra
  // cuenta (ya entró, y entrar de nuevo con Google no la lleva a ningún lado).
  if (seEnviaSola(w) && !cuponesConLaCuentaDeGoogle(d.red ?? "mainnet")) return { tipo: "fallo", motivo: "con-google" };
  if (w.address !== origen) return { tipo: "fallo", motivo: "otra-cuenta" };
  if (seEnviaSola(w)) return conLaCuentaDeGoogle(w, xdr);
  const pass = await w.networkPassphrase().catch(() => null);
  if (pass && pass !== d.passphrase) return { tipo: "fallo", motivo: "otra-red" };
  let aprobada: string;
  try {
    aprobada = (await w.signTransaction(xdr, { networkPassphrase: d.passphrase, address: origen })).signedTxXdr;
  } catch (e) {
    return { tipo: "fallo", motivo: firmoOtra(e) ? "firmo-otra" : "cancelada" };
  }
  const r = await (d.enviar ?? ((x) => enviarTransaccion(x)))(aprobada);
  return r.ok ? { tipo: "enviado", hash: r.hash } : { tipo: "fallo", motivo: r.motivo };
}
