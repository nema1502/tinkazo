import { TEXTOS_ALTA } from "../alta-textos";
import { TEXTOS_ALTA_PAGO } from "../alta-textos-pago";
import { type IdiomaDeComprar, precioDicho, restarMonto, textoDeComprar } from "../comprar-textos";
import { hablaDeEventos } from "../evento-cuenta";
import { PALABRAS_DEL_EVENTO } from "../evento-textos";
import { type Oferta, type ProductoALaVenta, cantidadInicial, cantidadesDe, precioVisible, totalDe, varsDelProducto, varsDelTotal } from "../stellar/alta-oferta";
import { cantidadConMisDolares, cantidadesConMisDolares } from "../stellar/compra-config";
import { alcanza, faltaPara } from "../stellar/saldo-dolares";
import { type ClaveDeSumar, textoDeSumar } from "../sumar-textos";

/**
 * Qué va en la hoja Sumar sorteos, sin DOM: qué formas salen, cuál viene elegida, qué dice la tecla y cuántas palabras
 * quedan a la vista. La pinta `sumar-sorteos.ts`.
 *
 * Cada pieza sale solo si su puerta está abierta para esa cuenta:
 * - Tus 5 del mes, si el servidor dice que hay regalo para pedir ahora.
 * - Dólares digitales, si la venta está a la vista, el servidor la ofrece y la cuenta tiene acceso. Con el producto por
 *   unidad, con su contador, y lo que cuesta es el total de la cantidad elegida, lo mismo que dice la tecla. Desde el
 *   sello, si ya está el regalo, no se ofrece: el regalo alcanza en un toque y la ventana de antes tampoco ofrece
 *   comprar con el regalo a mano. Si lo que se vende (o el acceso) todavía viene en camino, o el servidor de precios no
 *   contestó, la fila sale igual, sin precio ni contador, y Pagar sigue a la ventana de los paquetes, que pregunta
 *   cuántos ella misma. Si contestó sin nada a la venta (en pausa), la fila no sale.
 * - Tengo un cupón, con el acceso por cupón prendido. Sortear en Prueba, solo desde el sello y si se puede cambiar de modo.
 * - Al final, la fila QR de tu banco con la marca Muy pronto, siempre que la compra con QR siga apagada. No paga ni pide
 *   nada: abre su vista.
 *
 * Una sola tecla como mucho. Ninguna vista pasa de `TOPE_DE_PALABRAS`, contando las cifras.
 */

export type DesdeDeLaHoja = "sello" | "ficha" | "cuenta";
export type FormaDeSumar = "regalo" | "mis-dolares" | "dolares";
export type Idioma = "es" | "en";

/** Lo que se sabe al pintar la hoja. */
export interface EntradaDeLaHoja {
  desde: DesdeDeLaHoja;
  idioma: Idioma;
  /** Cuántos sorteos del mes se pueden pedir ahora, o `null`. */
  regalo: number | null;
  /** La venta está a la vista en este sitio (`altaPagoActivo`). */
  venta: boolean;
  /**
   * Lo que el servidor vende ahora, o `null` si no se leyó (no contestó). Contestado y vacío es que no vende: la venta
   * en pausa o apagada.
   */
  oferta: Oferta | null;
  /** Si la cuenta tiene acceso al modo Oficial: `null` si no se sabe. */
  acceso: boolean | null;
  /** El acceso por cupón está a la vista (`altaActiva`). */
  cupon: boolean;
  /** Se puede pasar a Prueba ahora (`puedeCambiarDeModo`). */
  puedePrueba: boolean;
  /** La compra con QR está prendida (`compraQrActiva`). */
  qrActiva: boolean;
  /** La forma que tocó la persona, o `null` (la que viene elegida). */
  elegida?: FormaDeSumar | null;
  /** La cantidad del contador, o `null` (la inicial). */
  cantidad?: number | null;
  /**
   * Lo que se vende o el acceso no llegaron al tope de la lectura y siguen en camino: Dólares digitales sale sin precio
   * ni contador, salvo que el acceso ya se sepa que no.
   */
  ventaEnCamino?: boolean;
  /** Se puede comprar con Mis dólares (`VITE_COMPRA_CON_DOLARES`): va antes que las otras formas de pagar. Sin esto, nada cambia. */
  misDolares?: LoDeMisDolares | null;
  /** Quien está adentro no paga de otra forma (la sesión propia): Otra app no va, se pueda o no comprar así ahora. */
  soloConMisDolares?: boolean;
  /** No se pudo saber si se puede comprar con Mis dólares: su fila queda, lo dice y ofrece probar de nuevo. */
  sinRespuesta?: boolean;
  /** Hay una compra con Mis dólares en camino: se dice, y no frena nada. */
  compraEnCamino?: boolean;
  /**
   * Todavía no se sabe si se puede comprar con Mis dólares, y la hoja ya se pinta con lo demás: su fila guarda el lugar, apagada. Cuando se
   * sabe se prende ahí mismo, sin mover la elegida ni lo que está debajo.
   */
  misDolaresEnCamino?: boolean;
  /** Lo que se vende y el acceso, para esa fila, si llegaron después de pintar. Sin esto, los de la hoja. */
  ventaConDolares?: readonly [Oferta | null, boolean | null] | null;
  /** La cantidad de esa fila, o `null` (lo menos que se compra así). */
  cantidadConDolares?: number | null;
}

/** Lo que se sabe de los dólares de la persona al pintar la hoja. */
export interface LoDeMisDolares {
  /** Lo que tiene, con punto, o `null` si no se sabe: entonces no se dice. */
  saldo: string | null;
  /** Al confirmar se abre la ventana de Google. */
  ventana: boolean;
  correo: string;
}

export interface ContadorDeLaHoja {
  cantidad: number;
  /** «1 sorteo», «7 sorteos». */
  dice: string;
  menosApagado: boolean;
  masApagado: boolean;
}

export interface OpcionDeLaHoja {
  forma: FormaDeSumar;
  icono: string;
  nombre: string;
  /** Lo que cuesta, a la derecha, o `null` (el regalo no tiene precio). */
  precio: string | null;
  contador: ContadorDeLaHoja | null;
  /** Una línea debajo del contador: hasta cuándo vale, y lo que le queda o le falta. */
  detalle?: string;
  /** Solo guarda su lugar: todavía no se puede elegir. */
  enCamino?: true;
}

export interface AlternativaDeLaHoja {
  accion: "cupon" | "prueba";
  icono: string;
  texto: string;
}

export interface TeclaDeLaHoja {
  accion: "regalo" | "pagar" | "mis-dolares" | "cargar" | "de-nuevo";
  icono: string;
  texto: string;
}

export interface VistaDeLaHoja {
  titulo: string;
  opciones: OpcionDeLaHoja[];
  elegida: FormaDeSumar | null;
  /** Con dos formas a la vista, se elige con círculos. Con una, no. */
  circulos: boolean;
  alternativas: AlternativaDeLaHoja[];
  /** La fila del QR, o `null` con la compra con QR prendida. Nunca tiene una acción de pago. */
  qr: { texto: string; marca: string; lector: string; abre: "vista" } | null;
  tecla: TeclaDeLaHoja | null;
  /** El producto que se pagaría, y la cantidad (solo con el producto por unidad). */
  producto: ProductoALaVenta | null;
  cantidad: number | null;
  /** Lo que se compraría con Mis dólares: el producto, cuántos, el total y, si no alcanza, cuánto falta. `dicho`: todo eso junto, para el lector de pantalla. */
  conDolares?: { producto: ProductoALaVenta; cantidad: number; total: string; falta: string | null; dicho: string };
  /** Que hay una compra en camino, arriba de todo. */
  compraEnCamino?: string;
  /** Una línea antes de la tecla: con qué cuenta de Google se sigue. Si la tecla no nombra a Google, dice que se abre. */
  antesDeLaTecla?: string;
  /** Todo lo que se lee a la vista, en orden: para contar las palabras. */
  aLaVista: string[];
}

/** Lo más que puede decir una vista, contando las cifras. */
export const TOPE_DE_PALABRAS = 25;

/**
 * Cuánto espera la hoja, como mucho, el regalo, lo que se vende y el acceso antes de pintar: el mismo tope de la ventana
 * Se te acabaron (`TOPE_DE_LECTURA_MS` de `sin-sorteos.ts`, que una prueba compara).
 */
export const TOPE_DE_LECTURA_MS = 1_200;

/**
 * Lo que dice la vista del QR, en una sola constante: la primera compra suma 4 dólares de recargo y trae 2 sorteos
 * oficiales de regalo, y las siguientes suman 0,50. El recargo es el del servicio (`RECARGO_QR` de la red principal, que
 * una prueba compara con esta constante). El regalo de 2 sorteos todavía no lo da el servidor: antes de prender la compra
 * con QR, la primera compra tiene que darlo de verdad.
 */
export const QR_MUY_PRONTO = Object.freeze({ primera: "4", siguientes: "0.50", regalo: 2 });

const s = (clave: ClaveDeSumar, idioma: Idioma, vars: Record<string, string | number> = {}): string => textoDeSumar(clave, idioma, vars);
const alta = (clave: string, idioma: Idioma): string => TEXTOS_ALTA[idioma][clave] as string;
const pago = (clave: string, idioma: Idioma): string => TEXTOS_ALTA_PAGO[idioma][clave] as string;

/** Cuántas palabras tiene un texto: cada tramo separado por espacios, también las cifras. */
export const palabrasDe = (texto: string): number => texto.split(/\s+/u).filter((x) => x !== "").length;

/** Las palabras de todo lo que se lee a la vista. */
export const contarPalabras = (aLaVista: readonly string[]): number => aLaVista.reduce((n, x) => n + palabrasDe(x), 0);

/** Desde el sello, con el regalo a mano, no se ofrece pagar. */
const conElRegaloEnElSello = (e: EntradaDeLaHoja): boolean => e.desde === "sello" && e.regalo !== null && e.regalo > 0;

/** El producto que vende la hoja: el primero que ofrece el servidor (el producto por unidad va primero), o `null`. */
function productoDe(e: EntradaDeLaHoja): ProductoALaVenta | null {
  if (!e.venta || e.acceso !== true || !e.oferta) return null;
  if (conElRegaloEnElSello(e)) return null;
  return e.oferta.paquetes[0] ?? null;
}

/**
 * Dólares digitales sin lo que se vende todavía: la venta a la vista, en camino, y sin saberse que no hay acceso. O el
 * servidor de precios no contestó (`oferta` en `null`) con el acceso sabido: la forma de pagar no se pierde y la ventana
 * de los paquetes lo lee ella misma. Si contestó vacío, la venta está en pausa: no se ofrece pagar.
 */
function dolaresEnCamino(e: EntradaDeLaHoja): boolean {
  if (!e.venta || conElRegaloEnElSello(e)) return false;
  if (e.ventaEnCamino === true) return e.acceso !== false;
  return e.acceso === true && e.oferta === null;
}

/** Lo que dice el contador: «1 sorteo» o «{n} sorteos». */
export const diceElContador = (n: number, idioma: Idioma): string => (n === 1 ? s("sumarSorteo1", idioma) : s("sumarSorteosN", idioma, { n }));

/** La cantidad que vale para el contador: la elegida si se puede pedir, y si no, la inicial. */
export function cantidadDeLaHoja(u: NonNullable<ProductoALaVenta["unidad"]>, n: number | null | undefined): number {
  return n !== null && n !== undefined && cantidadesDe(u).includes(n) ? n : cantidadInicial(u);
}

/** Qué va en la hoja con lo que se sabe. */
export function vistaDeLaHoja(e: EntradaDeLaHoja): VistaDeLaHoja {
  const { idioma } = e;
  const titulo = (hablaDeEventos() ? PALABRAS_DEL_EVENTO[idioma].cupoOfSumar : undefined) ?? alta("cupoOfSumar", idioma);
  const opciones: OpcionDeLaHoja[] = [];
  const regalo = e.regalo !== null && e.regalo > 0 ? e.regalo : null;
  if (regalo !== null) opciones.push({ forma: "regalo", icono: "regalo", nombre: s("sumarRegaloFila", idioma, { n: regalo }), precio: null, contador: null });
  const conDolares = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? loDeMisDolares(e) : null;
  if (conDolares) opciones.push(conDolares.opcion);
  const guardaLugar = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && conDolares === null && puedeLlegarMisDolares(e);
  const noContesto = guardaLugar && !e.misDolaresEnCamino;
  if (guardaLugar)
    opciones.push({ forma: "mis-dolares", icono: "pago", nombre: textoDeComprar("cdNombre", idioma), precio: null, contador: null, ...(noContesto ? { detalle: textoDeComprar("cdSinRedT", idioma) } : { enCamino: true as const }) });
  // Con esta cuenta no se paga de otra forma, o esta ya lleva el nombre de los dólares: la otra es desde otra app.
  const sinOtraApp = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && e.soloConMisDolares === true;
  const producto = sinOtraApp ? null : productoDe(e);
  const nombreDeDolares = conDolares || guardaLugar ? textoDeComprar("cdOtraApp", idioma) : s("sumarDolares", idioma);
  let cantidad: number | null = null;
  if (producto) {
    const u = producto.unidad;
    let contador: ContadorDeLaHoja | null = null;
    if (u) {
      cantidad = cantidadDeLaHoja(u, e.cantidad);
      const lista = cantidadesDe(u);
      contador = { cantidad, dice: diceElContador(cantidad, idioma), menosApagado: cantidad <= (lista[0] ?? cantidad), masApagado: cantidad >= (lista[lista.length - 1] ?? cantidad) };
    }
    // Lo que cuesta: con el producto por unidad, el total de la cantidad elegida (el de la tecla). Con paquetes fijos, el
    // precio del primero solo si es el único.
    const unico = !u && (e.oferta?.paquetes.length ?? 0) === 1;
    const precio = u && cantidad !== null ? varsDelTotal(producto, cantidad, idioma).total : unico ? varsDelProducto(producto, idioma).precio : null;
    // Con las dos, la que no está elegida es solo su nombre: menos para leer.
    const vieneElegida = guardaLugar && !e.elegida && regalo === null;
    const elegidaEsta = !(conDolares || guardaLugar) || e.elegida === "dolares" || vieneElegida;
    opciones.push({ forma: "dolares", icono: "celular", nombre: nombreDeDolares, precio: elegidaEsta ? precio : null, contador: elegidaEsta ? contador : null });
  } else if (!sinOtraApp && dolaresEnCamino(e)) opciones.push({ forma: "dolares", icono: "celular", nombre: nombreDeDolares, precio: null, contador: null });
  const formas = opciones.filter((o) => !o.enCamino).map((o) => o.forma);
  // Sin tocar ninguna, viene la que anda: la que no contestó, solo si no hay otra.
  const elegida: FormaDeSumar | null = e.elegida && formas.includes(e.elegida) ? e.elegida : (formas.find((f) => !noContesto || f !== "mis-dolares") ?? formas[0] ?? null);

  const alternativas: AlternativaDeLaHoja[] = [];
  if (e.cupon) alternativas.push({ accion: "cupon", icono: "etiqueta", texto: alta("altaTengoCupon", idioma) });
  if (e.desde === "sello" && e.puedePrueba) alternativas.push({ accion: "prueba", icono: "prueba", texto: pago("pagoSortearEnPrueba", idioma) });

  // Comprar con Mis dólares ya es sin salir de acá: lo que todavía no se puede no se nombra al lado.
  const qr = e.qrActiva || conDolares || guardaLugar ? null : { texto: s("sumarQr", idioma), marca: s("sumarMuyPronto", idioma), lector: s("sumarQrLector", idioma), abre: "vista" as const };

  let tecla: TeclaDeLaHoja | null = null;
  if (elegida === "regalo" && regalo !== null) tecla = { accion: "regalo", icono: "regalo", texto: s("sumarRegaloTecla", idioma, { n: regalo }) };
  else if (elegida === "dolares" && producto) {
    const total = producto.unidad && cantidad !== null ? varsDelTotal(producto, cantidad, idioma).total : (e.oferta?.paquetes.length ?? 0) === 1 ? varsDelProducto(producto, idioma).precio : null;
    tecla = { accion: "pagar", icono: "celular", texto: total !== null ? s("sumarPagar", idioma, { total }) : s("sumarPagarSinMonto", idioma) };
  } else if (elegida === "mis-dolares" && conDolares) tecla = conDolares.tecla;
  else if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && elegida === "mis-dolares") tecla = { accion: "de-nuevo", icono: "historial", texto: textoDeComprar("cdOtraVez", idioma) };
  else if (elegida === "dolares") tecla = { accion: "pagar", icono: "celular", texto: s("sumarPagarSinMonto", idioma) };

  if (conDolares && elegida !== "mis-dolares") Object.assign(conDolares.opcion, { precio: null, contador: null, detalle: "" });
  const antesDeLaTecla = conDolares && elegida === "mis-dolares" && e.misDolares?.ventana && !((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && e.misDolares.correo === "") ? textoDeComprar(conDolares.compra.falta === null ? "cdElegi" : "cdSeAbre", idioma, { correo: e.misDolares.correo }) : "";

  const compraEnCamino = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && e.compraEnCamino === true ? textoDeComprar("cdHayUna", idioma) : "";

  const aLaVista = [
    titulo,
    ...(compraEnCamino ? [compraEnCamino] : []),
    ...opciones.flatMap((o) => [o.nombre, ...(o.precio ? [o.precio] : []), ...(o.contador ? [o.contador.dice] : []), ...(o.detalle ? [o.detalle] : [])]),
    ...alternativas.map((a) => a.texto),
    ...(qr ? [qr.texto, qr.marca] : []),
    ...(antesDeLaTecla ? [antesDeLaTecla] : []),
    ...(tecla ? [tecla.texto] : []),
  ];
  const dela = { titulo, opciones, elegida, circulos: opciones.length > 1, alternativas, qr, tecla, producto, cantidad, aLaVista, ...(compraEnCamino ? { compraEnCamino } : {}) };
  return conDolares ? { ...dela, conDolares: conDolares.compra, ...(antesDeLaTecla ? { antesDeLaTecla } : {}) } : dela;
}

/** La fila Mis dólares guarda su lugar: falta saber algo de lo que pide, porque no llegó o porque no contestó, y nada de lo que se sabe la deja afuera. */
function puedeLlegarMisDolares(e: EntradaDeLaHoja): boolean {
  const [oferta, acceso] = e.ventaConDolares ?? [e.oferta, e.acceso];
  if (!(e.misDolaresEnCamino || e.sinRespuesta) || !e.venta || e.desde === "sello" || acceso === false) return false;
  return oferta === null || oferta.paquetes.some((p) => p.unidad);
}

/** Cuánto vale lo que se compra, contado en días. Va antes de pagar: lo comprado no se devuelve. */
export const diceCuantoVale = (dias: number, idioma: IdiomaDeComprar): string =>
  dias === 365 ? textoDeComprar("cdValenUnAno", idioma) : textoDeComprar("cdValenDias", idioma, { n: String(dias) });

/**
 * La fila Mis dólares: cuántos, lo que cuesta y lo que le queda o le falta. Solo con el producto por unidad, y nunca desde el sello:
 * entre tocar Sellar y el sorteo no se ofrece un pago (docs/ux.md, principio 9). Si no alcanza, la tecla lleva a cargar.
 */
function loDeMisDolares(e: EntradaDeLaHoja): { opcion: OpcionDeLaHoja; tecla: TeclaDeLaHoja; compra: NonNullable<VistaDeLaHoja["conDolares"]> } | null {
  const mis = e.misDolares;
  const [oferta, acceso] = e.ventaConDolares ?? [e.oferta, e.acceso];
  if (!mis || e.desde === "sello" || !e.venta || acceso !== true) return null;
  const producto = oferta?.paquetes.find((p) => p.unidad);
  const u = producto?.unidad;
  const cantidad = u ? cantidadConMisDolares(u, e.cantidadConDolares) : null;
  if (!producto || !u || cantidad === null) return null;
  const idioma: IdiomaDeComprar = e.idioma;
  const lista = cantidadesConMisDolares(u);
  const total = totalDe(producto.usdc, cantidad);
  const falta = mis.saldo !== null && !alcanza(mis.saldo, total) ? faltaPara(mis.saldo, total) : null;
  const loQueHay =
    mis.saldo === null ? ""
    : falta !== null ? textoDeComprar("cdTeFaltan", idioma, { falta: precioDicho(falta, idioma) })
    : textoDeComprar("cdTeQuedan", idioma, { queda: precioDicho(restarMonto(mis.saldo, total), idioma, "abajo") });
  const detalle = [diceCuantoVale(producto.dias, idioma), loQueHay].filter((x) => x !== "").join(" ");
  const aPagar = precioDicho(total, idioma);
  // Dice que es el total: al lado de Mis dólares, un número solo se lee como lo que tiene.
  const precio = textoDeComprar("cdTotal", idioma, { total: aPagar });
  const cuantos = diceElContador(cantidad, idioma);
  return {
    opcion: {
      forma: "mis-dolares",
      icono: "pago",
      nombre: textoDeComprar("cdNombre", idioma),
      precio,
      contador: { cantidad, dice: cuantos, menosApagado: cantidad <= (lista[0] ?? cantidad), masApagado: cantidad >= (lista[lista.length - 1] ?? cantidad) },
      detalle,
    },
    tecla:
      falta !== null ? { accion: "cargar", icono: "mas", texto: textoDeComprar("cdCargar", idioma) }
      : { accion: "mis-dolares", icono: "pago", texto: textoDeComprar(mis.ventana ? "cdPagarGoogle" : "cdPagar", idioma, { total: aPagar }) },
    compra: { producto, cantidad, total, falta, dicho: `${cuantos}. ${precio}. ${loQueHay}`.trim() },
  };
}

/** Un dato de la vista del QR: su ícono y lo que dice. */
export interface DatoDelQr {
  icono: string;
  texto: string;
}

/** La vista del QR: el título, la marca y tres datos. Sin tecla. Los números salen de `QR_MUY_PRONTO`. */
export function vistaDelQr(idioma: Idioma): { titulo: string; marca: string; volver: string; datos: DatoDelQr[]; aLaVista: string[] } {
  const titulo = s("sumarQr", idioma);
  const marca = s("sumarMuyPronto", idioma);
  const datos: DatoDelQr[] = [
    { icono: "cuenta", texto: s("sumarQrIdentidad", idioma) },
    { icono: "pago", texto: s("sumarQrPrimera", idioma, { primera: precioVisible(QR_MUY_PRONTO.primera, idioma), regalo: QR_MUY_PRONTO.regalo }) },
    { icono: "historial", texto: s("sumarQrDespues", idioma, { siguientes: precioVisible(QR_MUY_PRONTO.siguientes, idioma) }) },
  ];
  return { titulo, marca, volver: s("sumarVolver", idioma), datos, aLaVista: [titulo, marca, ...datos.map((d) => d.texto)] };
}
