import { type ErrorDeAlta, type OrdenDePago, enlaceConMonto, fechaDeAlta } from "../stellar/alta-api";
import { montoVisible } from "../stellar/alta-oferta";
import { faltaPara } from "../stellar/saldo-dolares";
import type { Texto } from "./cuenta-lista-estado";
import { esCelular } from "./mandar";

/**
 * Lo que se ve para pagar un paquete de sorteos oficiales, sin DOM: lo comparten «Dejá tu cuenta lista» (el primer
 * paquete, `cuenta-lista-estado.ts`) y la ventana de sumar sorteos (`pago-paquete.ts`). Solo claves del diccionario.
 *
 * - Solo medios automáticos: el pago lo reconoce el servidor solo, sin que nadie lo confirme a mano. Los medios salen de
 *   una lista (`MEDIOS_DE_PAGO`), y hoy la lista tiene uno: la transferencia con la nota de la orden. Con uno solo no se
 *   pregunta cómo pagar; con más, la pregunta va antes de pedir la orden, sin rehacer la pantalla.
 * - La cuenta, el monto, la nota, el enlace y el vencimiento salen de la orden, tal cual: ninguno se arma acá. La única
 *   excepción es un pago a medias: el monto y el enlace son lo que falta (`montoQueFalta`), nunca el total de la orden.
 * - Poco texto: a la vista, una sola línea (cómo pagar, o lo que pasó con el pago, o el error) y los datos con su
 *   rótulo. Lo demás (para qué cuenta es, qué apps sirven, por qué la nota, hasta cuándo vale y qué pasa si sobra) va
 *   plegado en Más detalles, dentro del panel.
 */

/** Un medio de pago automático: su nombre interno y el texto de su botón. */
export interface MedioDePago {
  id: string;
  clave: string;
}

/**
 * Los medios que se ofrecen siempre, en orden: el primero es la principal cuando hay que elegir. Hoy, la transferencia.
 * Pagar con el saldo de la cuenta (`pago-saldo.ts`, `MEDIO_SALDO`) se suma adelante solo cuando el saldo alcanza.
 */
export const MEDIOS_DE_PAGO: readonly MedioDePago[] = Object.freeze([Object.freeze({ id: "app", clave: "pagoMedioApp" })]);

/**
 * Lo que se muestra para pagar, todo de la orden: a qué cuenta (`destino`), cuánto (`usdc` para copiar, `monto` para
 * leer), con qué nota, el enlace de pago y hasta cuándo vale. `correo`: para qué cuenta es, tapado como en el resto.
 * `detalles`: lo que va plegado en Más detalles. Con un pago a medias, `usdc`, `monto` y `enlace` dicen lo que falta.
 */
export interface PanelDePago {
  correo: string;
  destino: string;
  /** La cuenta a la vista: los primeros 4 y los últimos 4 caracteres. Copiar copia `destino`, entera. */
  cuentaCorta: string;
  usdc: string;
  monto: string;
  nota: string;
  /** La nota numérica de la orden (`memoId`, `alta-api.ts`), para las apps que solo aceptan números: se copia tal cual. */
  memoId: string;
  /** El enlace de pago, o `null` si con lo que falta no se pudo armar uno que se compruebe (no se muestra ni el QR ni Abrir). */
  enlace: string | null;
  vence: number;
  detalles: Texto[];
  /** Con saldo en la cuenta que no alcanza (`pago-saldo.ts`): lo que hay y lo que falta, como un renglón de datos. */
  saldo?: Texto;
  /**
   * El enlace para pasar al QR del banco (Estoy en Bolivia), antes de los datos. Solo cuando quien muestra el panel lo
   * ofrece: la compra con QR en el build y disponible para esta cuenta.
   */
  cambio?: Texto;
}

/** Los primeros 4 y los últimos 4 caracteres: nadie tipea la cuenta, se copia entera. */
export const cuentaCorta = (cuenta: string): string => (cuenta.length > 10 ? `${cuenta.slice(0, 4)}…${cuenta.slice(-4)}` : cuenta);

/** Cómo va el pago de una orden ya pedida: lo que dijo el servidor y lo que hizo la persona. */
export interface PagandoEnLaVista {
  idioma: "es" | "en";
  orden: OrdenDePago | null;
  /** Lo que llegó y lo que hace falta, si llegó algo y no alcanza (lo dice el servidor). */
  falta: { recibido: string; total: string } | null;
  /** Se está mirando si llegó, después de «Ya pagué». */
  buscando: boolean;
  /** Ya se miró y no llegó nada. */
  noVisto: boolean;
  /** Pasaron los 5 minutos mirando. */
  tarda: boolean;
  /** Tocó «No llegó». */
  noLlego: boolean;
  /** La orden venció. */
  vencida: boolean;
}

/**
 * Lo plegado en Más detalles: para qué cuenta es, hasta cuándo vale la nota, que en otra app la nota puede llamarse
 * memo, qué hacer sin dólares digitales y qué hacer con XLM. La nota numérica de la orden va plegada también, con su
 * Copiar y cuándo usarla (`pago-panel.ts`), y su dato viaja en el panel (`memoId`). El QR del enlace y Abrir en mi app
 * de pagos van ahí también (`pago-panel.ts`).
 */
export function detallesDelPago(o: OrdenDePago, correo: string, idioma: "es" | "en"): Texto[] {
  return [...(correo ? [{ clave: "pagoParaCuenta", vars: { correo } }] : []), { clave: "pagoVence", vars: { fecha: fechaDeAlta(o.vence, idioma) } }, { clave: "compraNotaMemo" }, { clave: "compraSinDolares" }, { clave: "compraDesdeXlm" }];
}

/**
 * Lo que todavía hay que mandar de un pago a medias, como número con punto y sin ceros de más (`24.6`), que es lo que
 * se copia y lo que lleva el enlace. `null` si no hay un pago a medias: nada llegó, o lo que llegó ya cubre el total (un
 * estado que el servidor da por pagado; si aparece igual, el panel sigue mostrando el total, como la nota de la ventana).
 */
export function montoQueFalta(falta: { recibido: string; total: string } | null | undefined): string | null {
  if (!falta || !/[1-9]/.test(falta.recibido)) return null;
  const resto = faltaPara(falta.recibido, falta.total);
  if (!/[1-9]/.test(resto)) return null;
  return resto.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/**
 * Los datos para pagar, de la orden tal cual. `saldo`: el renglón del saldo que no alcanza, si lo hay. `cambio`: se
 * ofrece Estoy en Bolivia, salvo con un pago a medias (el QR del banco no puede terminar una orden que ya recibió algo).
 * `noLlego`: después de «No llegó», los otros dos casos de un pago que no llega (otra moneda,
 * sin la nota o con otra) se suman plegados a Más detalles; el de la red equivocada ya se ve en la nota del panel.
 * `falta`: lo que llegó de un pago a medias. Con eso, el monto es lo que falta (quien copia el total paga de más) y el
 * enlace lleva ese monto: si no se puede armar comprobado (`enlaceConMonto`), sin enlace. Con un pago a medias, el panel
 * tampoco lleva el renglón del saldo (`saldo`) aunque se lo pasen: el saldo no se usa y diría otro faltante que el Monto.
 */
export function panelDe(
  o: OrdenDePago,
  correo: string,
  idioma: "es" | "en",
  saldo?: Texto | null,
  cambio = false,
  noLlego = false,
  falta: { recibido: string; total: string } | null = null,
): PanelDePago {
  const detalles = detallesDelPago(o, correo, idioma);
  const resto = montoQueFalta(falta);
  const usdc = resto ?? o.usdc;
  return {
    correo,
    destino: o.destino,
    cuentaCorta: cuentaCorta(o.destino),
    usdc,
    monto: montoVisible(usdc, idioma),
    nota: o.nota,
    memoId: o.memoId,
    enlace: resto === null ? o.enlace : enlaceConMonto(o, resto),
    vence: o.vence,
    detalles: noLlego ? [...detalles, { clave: "pagoOtraMoneda" }, { clave: "pagoOtraNotaEnviada" }] : detalles,
    // Con un pago a medias el saldo no se usa (pagaría el total): el renglón de lo que falta de saldo contradiría al Monto.
    ...(saldo && resto === null ? { saldo } : {}),
    ...(cambio && resto === null ? { cambio: { clave: "compraEstoy" } } : {}),
  };
}

/** La única línea de ayuda arriba de los datos: mandar exactamente ese monto, con esa nota. La moneda va como dato. */
export const COMO_PAGAR: Texto = Object.freeze({ clave: "compraAppLinea" });
const COMO_PAGAR_CELULAR: Texto = Object.freeze({ clave: "compraAppLineaCelular" });
const COMO_PAGAR_COMPU: Texto = Object.freeze({ clave: "compraAppLineaCompu" });

/**
 * Cómo se paga, dicho para el aparato. Con el enlace de pago comprobado, el panel pone arriba la forma de pagar en un toque
 * (Abrir en mi app de pagos en el celular, el QR en la compu) y los datos plegados: la línea dice eso, no que hay que
 * mandar el monto y la nota a mano. Sin enlace, los datos quedan a la vista y la línea es la de mandarlos.
 */
export function comoPagar(enlace: string | null | undefined, celular: boolean = esCelular()): Texto {
  if (!enlace || enlace === sinFormaDe) return COMO_PAGAR;
  return celular ? COMO_PAGAR_CELULAR : COMO_PAGAR_COMPU;
}

/** El enlace cuya forma de pagar en un toque no salió (el QR no se pudo dibujar, o ninguna app tomó el enlace). */
let sinFormaDe: string | null = null;

/**
 * Anota que con este enlace la forma de pagar en un toque no salió, para que la línea de arriba diga que se pague copiando
 * los datos, que el panel ya abrió, y no que se escanee un código que no está o se abra una app que no se abrió. Devuelve
 * si algo cambió, para repintar solo entonces. `si: false` la suelta (el QR por fin se dibujó).
 */
export function marcarSinForma(enlace: string, si = true): boolean {
  const antes = sinFormaDe === enlace;
  if (antes === si) return false;
  sinFormaDe = si ? enlace : null;
  return true;
}

/** Lo que se sabe del pago, de lo más útil a lo menos: la red equivocada solo después de «No llegó». */
export function notaDelPago(p: Pick<PagandoEnLaVista, "idioma" | "falta" | "tarda" | "noVisto" | "noLlego">): Texto | null {
  if (p.noLlego) return { clave: "pagoRedEquivocada" };
  if (p.falta) return { clave: "pagoFalta", vars: { recibido: montoVisible(p.falta.recibido, p.idioma), total: montoVisible(p.falta.total, p.idioma) } };
  if (p.tarda) return { clave: "pagoTarda" };
  if (p.noVisto) return { clave: "pagoNoLlego" };
  return null;
}

/**
 * La línea que se ve arriba de los datos para pagar: el error si lo hay, si no lo que pasó con el pago, y si no, cómo
 * se paga. Nunca dos a la vez: se dice lo que la persona necesita para el paso siguiente. `enlace`: el del panel que se
 * muestra, para decir cómo se paga en ese aparato (`comoPagar`).
 */
export function lineaDelPago(
  p: Pick<PagandoEnLaVista, "idioma" | "falta" | "tarda" | "noVisto" | "noLlego">,
  hayError: boolean,
  enlace: string | null = null,
): { textos: Texto[]; nota: Texto | null } {
  if (hayError) return { textos: [], nota: null };
  const nota = notaDelPago(p);
  return nota ? { textos: [], nota } : { textos: [comoPagar(enlace)], nota: null };
}

/** La orden venció sin nada pagado: no se muestra para pagar (una nota vencida no se usa). */
export const vencidaSinPagar = (p: Pick<PagandoEnLaVista, "vencida" | "falta">): boolean => p.vencida && !p.falta;

/** Llegó algo y no alcanza: lo que llegó y lo que hace falta, como lo dice el servidor. Sin nada llegado, `null`. */
export const faltaDe = (recibido: string | undefined, total: string): { recibido: string; total: string } | null => (recibido !== undefined && Number(recibido) > 0 ? { recibido, total } : null);

/**
 * Los motivos de la orden que dicen que ese paquete no se vende ahora (el pago apagado, la venta pausada, el piso de
 * créditos, un producto que el servidor no vende, una cuenta fuera de la lista del piloto del servidor). En las
 * pantallas de la compra se dicen con una sola frase corta,
 * `pagoNoALaVenta`: la pausa de hoy es a mano, y no se promete cuándo vuelve.
 */
export const NO_SE_VENDE: ReadonlySet<string> = new Set(["pago-apagado", "venta-pausada", "altas-pausadas", "producto", "fuera-del-piloto"]);

/**
 * El texto de un error al pedir la orden, en las pantallas de la compra. Si lo que se pidió era el producto por unidad,
 * que no se vende no habla de un paquete: no hay paquetes (`pagoNoVendemos`). La venta pausada también se dice así, con la
 * frase corta de siempre: `pagoPausado` no llega a ninguna pantalla.
 */
export function textoDelErrorDeLaOrden(e: Pick<ErrorDeAlta, "clave" | "vars" | "motivo">, porUnidad = false): Texto {
  return NO_SE_VENDE.has(e.motivo) ? { clave: porUnidad ? "pagoNoVendemos" : "pagoNoALaVenta" } : { clave: e.clave, vars: e.vars };
}

/**
 * Lo que se dice cuando no se pudo mirar el pago. La sesión, la cuenta de otro y la orden que no aparece tienen lo
 * suyo; lo demás (sin red, el servidor que no contesta) es que ahora no se pudo buscar.
 */
export function textoDelErrorDelPago(e: Pick<ErrorDeAlta, "clave" | "vars">): Texto {
  if (e.clave === "clErrSesion" || e.clave === "altaErrCuentaDeOtro" || e.clave === "pagoErrOrden") return { clave: e.clave, vars: e.vars };
  return { clave: "pagoErrRed" };
}
