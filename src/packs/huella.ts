/**
 * La huella de quien compra sobre lo que pide el servicio (#486). **No le cree:** calcula la cuenta con las huellas que vienen, exige que el pago
 * vaya a la caja de Tinkazo, que no pase de lo que vale el pack y que no dure de más, y arma acá mismo lo que se firma. Nunca firma un resumen
 * que le mandan. Si algo no cierra no pide la huella, y dice por qué con una palabra que no lleva ningún dato.
 *
 * `pedirLaHuella` llama al navegador en el mismo turno del toque: nada la espera antes, o Safari no la abre.
 *
 * Algún celular no abre nada ni da error. Por eso la espera siempre tiene salida (`esperaDeLaHuella`): si a los pocos segundos la página sigue
 * adelante, se ofrece pedirla otra vez, con otro toque, y el pedido anterior se corta. Con la ventana del aparato encima no se apura a nadie: crear
 * una clave lleva un rato. Cada pedido sale de su propio toque: ninguna pantalla pide dos seguidos.
 */
import { resumenDelPago, resumenDeLaConstancia, desafioPara, textoDeLaConstancia } from "../cuenta-para-pagar/autorizacion";
import type { Firmado, PorFirmar } from "../cuenta-para-pagar/contrato";
import { cuentaDe, mismaCuenta } from "../cuenta-para-pagar/direccion";
import { CAJA, DOLAR_ENTERO } from "../cuenta-para-pagar/red";
import { CUENTA_DEL_DEPOSITO, type RedDeDeposito } from "../cuenta-para-pagar/redes";
import { pedirDesbloqueo } from "../llave/ceremonia";
import { aBase64url, deBase64url } from "../llave/contrato-portero";
import { derA64 } from "../llave/firma";
import type { LugarDelDeposito } from "./contrato";

/** La cuenta que este navegador ya le vio a cada persona: no cambia nunca. */
export const CLAVE_DE_LA_CUENTA = "tinkazo.packs.cuenta";
/** Lo más lejos que puede vencer un pago que se autoriza. */
const DURA_MS = 9 * 24 * 60 * 60_000;
/** Cuánto más que su precio en dólares se puede pagar por un pack con el QR. */
const DE_MAS = 1.25;
/** Un pack que ya no está a la venta se compara con lo que costó: nunca más dólares que los que dan esos bolivianos a este cambio. */
const BOLIVIANOS_POR_DOLAR = 6;
/** Lo que se espera a que la persona ponga la huella o su clave. */
const TIEMPO_MS = 120_000;

export interface LoQueSabeLaPagina {
  persona: string;
  /** El dominio de las huellas, y las de esa persona que están en este aparato. */
  rpId: string;
  mias: readonly string[];
  /** El precio en dólares del pack, con punto, o null si ya no está a la venta. */
  usdc: string | null;
  /** A dónde pidió mandar lo que le quedó, y de qué red. */
  destino?: string;
  red?: RedDeDeposito;
  ahora: number;
  credenciales?: Pick<CredentialsContainer, "get">;
  /** Corta este pedido. */
  corte?: AbortSignal;
  almacen?: Pick<Storage, "getItem" | "setItem">;
}

/** `raro`: no es lo que tenía que ser, y no se firma. `otro-aparato`: la huella que la abre está en otro. `no-salio`: no la puso. */
export type NoFirmo = "raro" | "otro-aparato" | "no-salio";

function guardadas(a: Pick<Storage, "getItem"> | undefined): Record<string, string> {
  try {
    const x: unknown = JSON.parse((a ?? localStorage).getItem(CLAVE_DE_LA_CUENTA) ?? "{}");
    return x !== null && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, string>) : {};
  } catch {
    return {};
  }
}
/** La del QR y la de los depósitos son dos cuentas de la misma persona. */
const conCual = (persona: string, cual: number): string => (cual === CUENTA_DEL_DEPOSITO ? `${persona}|depositos` : persona);
function recordar(s: Pick<LoQueSabeLaPagina, "persona" | "almacen">, cuenta: string, cual: number): void {
  try {
    (s.almacen ?? localStorage).setItem(CLAVE_DE_LA_CUENTA, JSON.stringify({ ...guardadas(s.almacen), [conCual(s.persona, cual)]: cuenta.toLowerCase() }));
  } catch {
    /* sin almacén se vuelve a calcular cada vez */
  }
}

/** Si esa cuenta no es la que sale de sus huellas, o no es la que este navegador ya le vio. Null si está bien. */
function otraCuenta(p: Pick<PorFirmar, "duenos" | "cual">, cuenta: string, s: Pick<LoQueSabeLaPagina, "persona" | "almacen">): string | null {
  let suya: string;
  try {
    suya = cuentaDe(p.duenos.map((d) => d.pub), p.cual);
  } catch {
    return "duenos";
  }
  if (!mismaCuenta(suya, cuenta)) return "cuenta";
  const antes = guardadas(s.almacen)[conCual(s.persona, p.cual)];
  return antes !== undefined && !mismaCuenta(antes, cuenta) ? "otra-cuenta" : null;
}

/** Si la dirección que dice el servicio es la que calcula esta página con las huellas de esa persona. Con otra, no se muestra ninguna. */
export function esSuDireccion(d: LugarDelDeposito, s: Pick<LoQueSabeLaPagina, "persona" | "almacen">): boolean {
  const mal = d.firma.cual !== CUENTA_DEL_DEPOSITO || !mismaCuenta(d.firma.cuenta, d.cuenta) ? "cuenta" : otraCuenta(d.firma, d.cuenta, s);
  if (mal) console.warn("[tinkazo] no se muestra la dirección", mal);
  else recordar(s, d.cuenta, CUENTA_DEL_DEPOSITO);
  return mal === null;
}

/** Lo que no cierra de lo que pide el servicio, o null si está todo bien. */
export function loRaro(p: PorFirmar, s: LoQueSabeLaPagina): string | null {
  const mal = otraCuenta(p, p.cuenta, s);
  if (mal) return mal;
  if (s.red !== undefined && p.red !== s.red) return "red";
  if (p.hasta * 1_000 > s.ahora + DURA_MS) return "fecha";
  if (p.que === "salida") return s.destino !== undefined && mismaCuenta(p.destino, s.destino) ? null : "destino";
  if (!mismaCuenta(p.destino, CAJA)) return "destino";
  if (p.que === "constancia") return p.texto === textoDeLaConstancia(p.cuenta, p.numero) ? null : "texto";
  // En un depósito se cobra el precio, ni un centavo más.
  if (p.precio.forma === "dolares") return p.monto <= Math.round(Number(s.usdc ?? p.precio.monto) * DOLAR_ENTERO) && p.monto <= Math.round(Number(p.precio.monto) * DOLAR_ENTERO) ? null : "monto";
  const tope = s.usdc !== null ? Number(s.usdc) * DE_MAS : Number(p.bs) / BOLIVIANOS_POR_DOLAR;
  return p.monto <= tope * DOLAR_ENTERO ? null : "monto";
}

/** El navegador, con un corte nuestro: aunque no conteste nunca, al cortarlo termina. */
function conCorte(credenciales: Pick<CredentialsContainer, "get">, corte: AbortSignal): Pick<CredentialsContainer, "get"> {
  return {
    get: (o) => {
      const junto = new AbortController();
      const cortar = (): void => junto.abort();
      corte.addEventListener("abort", cortar, { once: true });
      o?.signal?.addEventListener("abort", cortar, { once: true });
      const cortado = new Promise<never>((_, no) => junto.signal.addEventListener("abort", () => no(new DOMException("cortado", "AbortError")), { once: true }));
      return Promise.race([credenciales.get({ ...o, signal: junto.signal }), cortado]);
    },
  };
}

/** Revisa y pide la huella en el mismo turno. */
export function pedirLaHuella(p: PorFirmar, s: LoQueSabeLaPagina): Promise<{ ok: true; firmado: Firmado } | { ok: false; porque: NoFirmo }> {
  const raro = loRaro(p, s);
  if (raro) {
    console.warn("[tinkazo] no se pide la huella", raro);
    return Promise.resolve({ ok: false, porque: "raro" });
  }
  const deAca = p.duenos.filter((d) => s.mias.includes(d.credencial));
  // Este aparato tiene su huella y no es de las que abren la cuenta: se preparó después.
  if (s.mias.length > 0 && deAca.length === 0) return Promise.resolve({ ok: false, porque: "otro-aparato" });
  // Sin ninguna anotada acá se prueba con todas: muchas se copian solas entre los aparatos de alguien.
  const permitidas = (deAca.length ? deAca : p.duenos).flatMap((d) => deBase64url(d.credencial) ?? []);
  const que = p.texto === null ? resumenDelPago(p) : resumenDeLaConstancia(p.texto);
  const navegador = s.credenciales ?? navigator.credentials;
  const credenciales = (s.corte ? conCorte(navegador, s.corte) : navegador) as never;
  return pedirDesbloqueo({ rpId: s.rpId, permitidas, desafio: desafioPara(p.cuenta, que, p.red), tiempoMs: TIEMPO_MS, credenciales }).then(
    (d) => {
      recordar(s, p.cuenta, p.cual);
      return { ok: true, firmado: { ...(p.precio.forma === "dolares" ? { red: p.red } : {}), orden: p.orden, monto: p.monto, credencial: aBase64url(d.credencial), authenticatorData: aBase64url(d.authenticatorData), clientDataJSON: aBase64url(d.clientDataJSON), firma: aBase64url(derA64(d.der)) } } as const;
    },
  ).catch(() => ({ ok: false, porque: "no-salio" }) as const);
}

/**
 * Cuánto se espera antes de ofrecer pedirla otra vez: poco si la página sigue adelante, que es cuando de verdad no se abrió nada, y más si tiene
 * algo encima, que casi siempre es la ventana donde la persona está poniendo su huella o su clave.
 */
export const TARDA_MS = 8_000;
export const TARDA_TAPADA_MS = 30_000;

export interface EsperaDeLaHuella {
  /** La pidió hace rato y no volvió nada: un toque la pide de nuevo. */
  tardo(): boolean;
  /** Pide la huella en el mismo turno del toque. Si ya había un pedido, lo corta. `null`: la persona pidió otra, y lo de este no importa. */
  pedir(p: PorFirmar, s: LoQueSabeLaPagina, alTardar: () => void): Promise<Awaited<ReturnType<typeof pedirLaHuella>> | null>;
  /** Se cierra la ventana: no queda ningún pedido colgado. */
  cortar(): void;
}

export function esperaDeLaHuella(): EsperaDeLaHuella {
  let este: { corte: AbortController; tardo: boolean } | null = null;
  const cortar = (): void => {
    const x = este;
    este = null;
    x?.corte.abort();
  };
  return {
    tardo: () => este?.tardo === true,
    cortar,
    pedir(p, s, alTardar) {
      cortar();
      const yo = { corte: new AbortController(), tardo: false };
      este = yo;
      const puesta = pedirLaHuella(p, { ...s, corte: yo.corte.signal });
      let va = 0;
      const reloj = setInterval(() => {
        va += 1_000;
        if (va < TARDA_MS || (va < TARDA_TAPADA_MS && !document.hasFocus())) return;
        clearInterval(reloj);
        yo.tardo = true;
        alTardar();
      }, 1_000);
      return puesta.then((r) => {
        clearInterval(reloj);
        if (este !== yo) return null;
        este = null;
        return r;
      });
    },
  };
}
