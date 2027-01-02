/**
 * Qué se ve al pagar un pack mandando dólares digitales (#486): las pantallas que no tiene el QR. Puro, como `vista.ts`, que le pasa las suyas.
 * En cada una hay una sola acción principal, y ninguna dice que algo vence.
 */
import type { PoseDeLlama } from "../ui/llama-lanuda";
import type { CompraDePack } from "./contrato";
import { TARDA_EL_DEPOSITO_MS, cuantoMandar, llegoAlgo, nombreDeRed } from "./lugar";
import { type ClaveDePacks, type Idioma, dolaresDichos } from "./textos";
import type { Accion, Falla, LoQueSabe, Vista } from "./vista";

type Tx = (clave: ClaveDePacks, vars?: Record<string, string>) => string;
type Armar = (clave: string, pose: PoseDeLlama | null, titulo: string, lineas: string[], accion?: Vista["accion"], mas?: Partial<Vista>) => Vista;

const usd = (m: string, idioma: Idioma): string => dolaresDichos(m, idioma);
/** Millonésimas, para abajo: nunca se dice que su app descontó más. */
const centavos = (n: number): string => (Math.floor(n / 10_000) / 100).toFixed(2);

/** Lo de un depósito que ya empezó, o null si esa pantalla es la de siempre. */
export function vistaDelDeposito(c: Exclude<CompraDePack, { estado: "ninguna" }>, s: LoQueSabe, tx: Tx, vista: Armar, n: string): Vista | null {
  if (c.estado === "deposito") {
    const falta = llegoAlgo(c);
    const tarda = !falta && s.ahora - c.desde > TARDA_EL_DEPOSITO_MS;
    const cuanto = usd(cuantoMandar(c), s.idioma);
    return vista(
      `deposito-${c.orden}-${c.red}-${c.redes.join("")}-${c.llego}-${c.enRed}${s.conQr ? "-qr" : ""}`,
      null,
      falta ? tx("menosT", { usd: usd(c.llego, s.idioma) }) : tx("depT", { usd: cuanto }),
      falta ? [tx("faltaL", { falta: cuanto })] : [],
      { que: "copiar-direccion", texto: tx("copiarDireccion") },
      { alLado: { que: "copiar-monto", texto: falta ? tx("copiar", { usd: cuanto }) : tx("copiarMonto") }, pie: tx("depSola"), ...(tarda ? { tardanza: tx("depTarda", { red: nombreDeRed(c.red) }) } : {}) },
    );
  }
  if (c.estado === "ajena") {
    const otraRed = c.que === "USDC";
    return vista(`ajena-${c.que}-${c.enRed}`, "espera", otraRed ? tx("otraRedT", { red: c.enRed }) : tx("ajenaT", { moneda: c.que }), [tx(otraRed ? "otraRedL" : "ajenaL"), tx("numero", { orden: c.orden })], { que: "escribir", texto: tx("escribir") });
  }
  if (c.estado === "toque" && c.precio.forma === "dolares" && c.porQue !== null) {
    const linea = c.porQue === "red" ? tx("toqueRed", { red: nombreDeRed(c.red), n }) : tx("toqueComision", { usd: usd(centavos(c.descuento), s.idioma), n });
    return vista(`toque-${c.porQue}`, "festeja", tx("vistoT"), [linea], { que: "confirmar", texto: tx("confirmarQueSoy") });
  }
  return null;
}

/** Lo que se suma a Ya tenés tus eventos: lo que pusimos y lo que le quedó. */
export const deMasEnListo = (c: { queda?: string | undefined; pusimos?: string | undefined }, idioma: Idioma, tx: Tx): string[] => [
  ...(Number(c.pusimos ?? 0) > 0 ? [tx("pusimos", { usd: usd(c.pusimos as string, idioma) })] : []),
  ...(Number(c.queda ?? 0) > 0 ? [tx("teQuedaron", { usd: usd(c.queda as string, idioma) })] : []),
];

/** Lo que no salió, cuando se paga con dólares digitales. Null: se dice como siempre. */
export function fallaDelDeposito(que: Falla, tx: Tx, vista: Armar, dia: string): Vista | null {
  const cerrar: Vista["accion"] = { que: "cerrar", texto: tx("cerrar") };
  switch (que) {
    case "cerrado":
      return vista("dep-cerrado", "preocupa", tx("depCerradoT"), [tx("cerradoL")], cerrar);
    case "sin-qr":
      return vista("dep-sin-direccion", "preocupa", tx("depSinDireccionT"), [tx("sinQrL")], { que: "probar", texto: tx("probar") });
    case "de-paso":
      return vista("de-paso", "espera", tx("dePasoT"), [tx("dePasoL", { dia })], { que: "cerrar", texto: tx("entendido") });
    default:
      return null;
  }
}

/** Las formas que no son la que está viendo. */
export interface OtraForma {
  que: Accion;
  texto: string;
  /** De un país, con su `id`. */
  forma?: string;
}
export const otrasFormas = (tx: Tx, deUnPais: ReadonlyArray<{ id: string; texto: string }>, varios: boolean, cupon = false): OtraForma[] => [
  { que: "por-stellar", texto: tx("sinEsasRedes") },
  { que: "sin-dolares", texto: tx("noTengo") },
  ...(varios ? [{ que: "otro-pack" as const, texto: tx("quieroOtro") }] : []),
  ...deUnPais.map((f) => ({ que: "ver-con" as const, texto: f.texto, forma: f.id })),
  ...(cupon ? [{ que: "cupon" as const, texto: tx("cupon") }] : []),
];

/** Lo que se le dice de frente a quien no tiene dólares digitales. `gratis`: cuántos eventos gratis hay por mes, si los hay. */
export const sinDolares = (tx: Tx, suPaisYa: boolean, gratis: number | null): string[] => {
  const g = gratis === null ? "" : tx(suPaisYa ? "cadaMes" : "mientras", { g: String(gratis) });
  return [tx("sinTarjeta"), ...(suPaisYa ? (g ? [g] : []) : [g ? `${tx("cuandoSePueda")} ${g}` : tx("cuandoSePueda")])];
};
