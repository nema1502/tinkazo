/**
 * Qué se ve en cada momento de la compra de un pack (#486). Puro: sin pantalla, sin red y sin reloj propio. En cada vista hay una sola acción
 * principal, y con un pago en camino, ninguna que pague.
 */
import type { PoseDeLlama } from "../ui/llama-lanuda";
import { DOLAR_ENTERO } from "../cuenta-para-pagar/red";
import type { QueSeVe } from "../precios/primera-forma";
import { type CompraDePack, type PackALaVenta, type Topes, precioEn, sonSueltos } from "./contrato";
import { type ClaveDePacks, type Idioma, bolivianosDichos, dolaresDichos, nombresEnElBanco, textoDePacks } from "./textos";

/** `mandando`: la plata de una compra va a otra cuenta. `terminada`: la compra que miraba se cerró en otro lado. `perdido`: un aparato perdido abre su cuenta: con `manda`, primero manda lo que quedó adentro. `sin-ver`: no se pudo saber si tiene una compra. `fecha`: la del aparato está atrasada. */
export type Falla = "sin-ver" | "fecha" | "no-confirma" | "perdido" | "cerrado" | "intentos" | "sesion" | "sin-red" | "sin-qr" | "semana" | "mandado" | "mandando" | "terminada";
export type CompraViva = Exclude<CompraDePack, { estado: "ninguna" }>;
/** `cambio`: el precio que tocó ya no era el de ahora. `otras`: tocó Otras formas, y van todas a la vista. */
export type Pantalla = { p: "elegir"; cambio?: boolean; otras?: boolean } | { p: "pidiendo"; fila?: boolean } | { p: "compra"; compra: CompraViva } | { p: "falla"; que: Falla; hasta?: number | undefined; manda?: boolean | undefined; /** El número de la compra, si ya la pagó. */ pagada?: string | undefined }
  /** Antes del QR: qué compra y su botón, dormido mientras llega el precio. `huella`: ahí mismo confirma que es ella. */
  | { p: "confirmar"; producto: string; listo: boolean; huella: boolean; cambio?: boolean | undefined }
  /** Ya tiene en su cuenta lo que vale el pack, y cuánto de eso se paga. Null: todavía no se sabe. En millonésimas. */
  | { p: "tiene"; tiene: number; paga: number | null; puedeQr: boolean }
  /** La huella que abre su cuenta está en otro aparato. `codigo`: el código para seguir ya está a la vista. */
  | { p: "otro-aparato"; cual: "celular" | "compu"; codigo: boolean }
  /** `pago`: la compra que ya pagó y espera su confirmación. */
  | { p: "sin-aparato"; pago?: { orden: string; bs: string } | undefined }
  /** Su cuenta para pagar es otra que la última que usó acá: sigue solo si fue ella quien cambió de aparato. */
  | { p: "otra-cuenta" }
  /** Un celular sin huella, cara ni clave puesta. `noPuede`: la puso y sigue sin andar. */
  | { p: "sin-clave"; noPuede: boolean };

export type Accion = "pagar-qr" | "pagar-dolares" | "guardar" | "otro-qr" | "armar" | "escribir" | "probar" | "cerrar" | "ver-qr" | "confirmar" | "usarlos" | "otro-pack" | "mandar" | "seguir-celular" | "mandar-enlace" | "ya-la-puse" | "escribir-cambio" | "escribir-cuenta" | "seguir-cuenta";

export interface Vista {
  /** Cambia solo cuando cambia la pantalla: con la misma, no se toca el foco ni se vuelve a leer. */
  clave: string;
  pose: PoseDeLlama | null;
  titulo: string;
  lineas: string[];
  accion: { que: Accion; texto: string; dormido?: boolean } | null;
  /** Una línea debajo del botón, siempre a la vista. `importa`: va con más peso. Sin botón, va al final de lo que se lee. */
  nota?: string;
  importa?: boolean;
  /** Lo que acaba de pasar, dicho junto al botón. */
  aviso?: string;
  /** Se está esperando algo que no depende de la persona. */
  espera: boolean;
  qr: string | null;
}

export interface LoQueSabe {
  idioma: Idioma;
  celular: boolean;
  /** Los packs a la venta, o ninguno si solo se viene a ver una compra. */
  packs: readonly PackALaVenta[];
  /** En qué forma se ven los precios, o null si no hay ninguna abierta, y lo que dice la regla de esa. */
  forma: string | null;
  ve: QueSeVe;
  ahora: number;
  /** El pago llegó hace rato y el pack todavía no. */
  lento?: boolean;
  /** Cuántos eventos le quedan, para quien perdió su aparato. */
  quedan?: number;
  /** Cuántos sorteos entran por día y por mes, si se sabe. */
  topes?: Topes | null;
  /** Lo que se está pagando son sorteos sueltos. */
  sueltos?: boolean;
}

/** Un precio dicho en la moneda de su forma. */
export const precioDicho = (monto: string, forma: string, idioma: Idioma): string => (forma === "qr-bo" ? bolivianosDichos : dolaresDichos)(monto, idioma);

/** Lo que dice el botón que lleva a esa forma. `mas`: hay otras además de esa. */
export const botonDeLaForma = (id: string, mas: boolean, idioma: Idioma): string => textoDePacks(id === "qr-bo" ? (mas ? "conQrYMas" : "conQrBo") : mas ? "conDolaresYMas" : "conDolares", idioma);

/** Cuántos eventos trae un pack, por su nombre (`eventos10`). */
export const eventosDe = (producto: string): number => Number(producto.replace(/\D/g, ""));

/** Un pack como se ve para elegir, cuando hay más de uno. Todo lo que no es el precio se calcula acá. */
export interface Tarjeta {
  pack: PackALaVenta;
  recomendado: boolean;
  titulo: string;
  /** Null si son sorteos sueltos: ya lo dice el título. */
  tope: string | null;
  precio: string;
  cadaUno: string;
  /** Cuánto menos sale que comprar la misma cantidad del pack más chico, o null si no es menos. */
  ahorro: string | null;
}

/** Las tarjetas, del más chico al más grande. El recomendado es el del medio, y de dos, el grande. */
export function tarjetasDe(packs: readonly PackALaVenta[], forma: string, idioma: Idioma): Tarjeta[] {
  const conQr = forma === "qr-bo";
  const orden = packs.filter((p) => precioEn(p, forma) !== null).sort((a, b) => a.eventos - b.eventos);
  const centavos = (p: PackALaVenta): number => Math.round(Number(precioEn(p, forma)) * 100);
  const dicho = (c: number): string => (conQr ? bolivianosDichos : dolaresDichos)((c / 100).toFixed(2), idioma);
  const tx = (clave: ClaveDePacks, vars: Record<string, string>): string => textoDePacks(clave, idioma, vars);
  const [chico] = orden;
  return orden.map((p, i) => {
    // Para abajo, y los bolivianos sin centavos: nunca se dice un ahorro más grande que el de verdad.
    const menos = chico ? Math.floor((centavos(chico) * p.eventos) / chico.eventos) - centavos(p) : 0;
    const ahorro = conQr ? Math.floor(menos / 100) * 100 : menos;
    return {
      pack: p,
      recomendado: orden.length > 1 && i === Math.floor(orden.length / 2),
      titulo: textoDePacks(p.eventos === 1 ? "unEvento" : "eventos", idioma, { n: String(p.eventos) }, sonSueltos(p)),
      tope: sonSueltos(p) && p.dias === 0 ? null : tx(p.dias === 0 ? "hasta" : "hastaDias", { m: String(p.sorteos), d: String(p.dias) }),
      precio: dicho(centavos(p)),
      cadaUno: tx("cadaUno", { p: dicho(Math.round(centavos(p) / p.eventos)) }),
      ahorro: ahorro > 0 ? tx("ahorras", { p: dicho(ahorro) }) : null,
    };
  });
}

/** Millonésimas de dólar, dichas. Para abajo y con dos decimales: nunca se dice que hay más de lo que hay. */
export const plataDicha = (millonesimas: number, idioma: Idioma): string => dolaresDichos((Math.floor(millonesimas / (DOLAR_ENTERO / 100)) / 100).toFixed(2), idioma);

const MINUTO = 60_000;
/**
 * Los minutos que le quedan a un QR, o null si no se dicen. Un QR dura un cuarto de hora: si da más que eso o menos que nada, el reloj de
 * este aparato está corrido y no sirve para contar.
 */
export function minutosDelQr(vence: number, ahora: number): number | null {
  const quedan = vence - ahora;
  return quedan <= 0 || quedan > 20 * MINUTO ? null : Math.max(1, Math.floor(quedan / MINUTO));
}

/** El día, con su año. En hora de Bolivia, como lo cuenta el servicio. */
const dia = (ms: number, idioma: Idioma): string => new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric", timeZone: "America/La_Paz" }).format(ms);

/** El día de esta semana, sin el año. Se dice el siguiente: a esa hora ya pudo. */
const diaCorto = (ms: number, idioma: Idioma): string => new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", timeZone: "America/La_Paz" }).format(ms + 86_399_999);

export function vistaDe(x: Pantalla, s: LoQueSabe): Vista {
  const sueltos = x.p === "compra" ? x.compra.sueltos === true : x.p === "elegir" ? s.packs.length > 0 && s.packs.every(sonSueltos) : s.sueltos === true;
  const tx = (clave: ClaveDePacks, vars: Record<string, string> = {}): string => textoDePacks(clave, s.idioma, vars, sueltos);
  const vista = (clave: string, pose: PoseDeLlama | null, titulo: string, lineas: string[], accion: Vista["accion"] = null, mas: Partial<Vista> = {}): Vista => ({ clave, pose, titulo, lineas, accion, espera: false, qr: null, ...mas });
  const esperando = (clave: string, titulo: ClaveDePacks, linea: string): Vista => vista(clave, "espera", tx(titulo), [linea], null, { espera: true });

  const tope = (p: PackALaVenta): string => tx(sonSueltos(p) && p.dias === 0 ? "sinVencer" : p.dias === 0 ? "topeSinVencer" : p.dias === 365 || p.dias === 366 ? "topeUnAno" : "topeDias", { m: String(p.sorteos), d: String(p.dias) });

  /** Cuántos entran por día y por mes, solo si alguno de estos trae más que lo de un día. */
  const entran = (ps: readonly PackALaVenta[]): string[] => (s.topes && ps.some((p) => p.sorteos > (s.topes?.dia ?? 0)) ? [tx("topes", { d: String(s.topes.dia), m: String(s.topes.mes) })] : []);

  /** La única línea que se dice además de los packs: la primera que corresponda. Null: nada especial. */
  const avisa = (cambio?: boolean): string | null => (cambio ? tx("precioNuevo") : s.ve.frenada !== null ? tx("frenado") : s.ve.deOtroPais ? tx("bancoDeBo") : null);

  if (x.p === "elegir") {
    const [p] = s.packs;
    const { forma } = s;
    if (!p || forma === null) return vista("cerrado", "preocupa", tx("cerradoT"), [tx("cerradoL")], { que: "cerrar", texto: tx("cerrar") });
    const noVencen = s.packs.every((q) => q.dias === 0);
    const clave = `${forma}${x.cambio ? "-cambio" : ""}${x.otras ? "-otras" : ""}`;
    // Con varios, cada pack es su botón: tocarlo lleva a pagarlo.
    if (s.packs.length > 1) return vista(`packs-${clave}`, "saluda", "", [avisa(x.cambio) ?? tx(!noVencen ? "unaVez" : forma === "dolares" ? "sonDolares" : "sinVencer"), ...entran(s.packs)]);
    const pagar = forma === "qr-bo" ? ({ que: "pagar-qr", texto: tx(s.ve.deOtroPais ? "conQrBo" : "pagarQr") } as const) : ({ que: "pagar-dolares", texto: tx("pagarDolares", { usd: dolaresDichos(p.usdc, s.idioma) }) } as const);
    return vista(`elegir-${clave}`, "saluda", p.eventos === 1 ? tx("unEvento") : tx("eventos", { n: String(p.eventos) }), [avisa(x.cambio) ?? tope(p), ...entran([p])], pagar);
  }
  if (x.p === "pidiendo") return esperando(x.fila ? "preparando-fila" : "preparando", "preparandoT", tx(x.fila ? "filaL" : "preparandoL"));
  if (x.p === "confirmar") {
    const p = s.packs.find((q) => q.id === x.producto);
    // Cuántos eventos son ya lo dice el título de la ventana. A dónde va la plata, los Términos.
    return vista(`confirmar${x.listo ? "" : "-espera"}${x.cambio ? "-cambio" : ""}`, "saluda", "", [...(p ? [tope(p), ...entran([p])] : []), ...(s.ve.deOtroPais ? [tx("bancoDeBo")] : [])], { que: "ver-qr", texto: tx("verMiQr"), dormido: !x.listo }, { ...(x.huella ? { nota: tx("primeroConfirmas") } : {}), ...(x.cambio ? { aviso: tx("dolarSeMovio") } : {}) });
  }
  if (x.p === "tiene") {
    const usarlos = { que: "usarlos" as const, texto: tx("usarlos"), dormido: x.paga === null };
    const usd = plataDicha(x.tiene, s.idioma);
    if (x.paga === null) return vista("tiene-espera", "festeja", tx("tenesT", { usd }), [tx("tenesL")], usarlos);
    // Lo que se firma, a la vista: cuánto sale de ahí, para arriba, y cuánto queda.
    const queda = x.tiene - x.paga;
    if (queda < DOLAR_ENTERO / 100) return vista("tiene", "festeja", tx("usasTodoT", { usd }), [tx("tenesL")], usarlos);
    const paga = plataDicha(Math.ceil(x.paga / (DOLAR_ENTERO / 100)) * (DOLAR_ENTERO / 100), s.idioma);
    return vista(`tiene-${x.paga}`, "festeja", tx("usasT", { paga, usd }), [`${tx("tenesL")} ${tx("teQuedan", { usd: plataDicha(queda, s.idioma) })}`], usarlos);
  }
  if (x.p === "otro-aparato") {
    const titulo = tx(x.cual === "compu" ? "otraCompu" : "otroCelular");
    if (x.codigo) return vista("otro-aparato-codigo", null, titulo, [tx("escanea")]);
    return vista("otro-aparato", "espera", titulo, [], s.celular || x.cual === "compu" ? { que: "mandar-enlace", texto: tx("mandarEnlace") } : { que: "seguir-celular", texto: tx("seguirEnMiCelular") });
  }
  if (x.p === "otra-cuenta") return vista("otra-cuenta", "preocupa", tx("otraCuentaT"), [tx("otraCuentaL")], { que: "seguir-cuenta", texto: tx("seguir") });
  if (x.p === "sin-aparato") {
    const n = s.quedan ?? 0;
    // Primero lo que acaba de pagar: está guardado, y con su número lo terminamos.
    if (x.pago) return vista("sin-aparato-pago", "saluda", tx("pagoGuardadoT", { bs: bolivianosDichos(x.pago.bs, s.idioma) }), [tx("pagoGuardadoL"), tx("numero", { orden: x.pago.orden })], { que: "escribir-cambio", texto: tx("escribir") });
    if (n === 0) return vista("sin-aparato", "saluda", tx("paraVolver"), [], { que: "escribir-cambio", texto: tx("escribir") });
    return vista("sin-aparato", "saluda", n === 1 ? tx("sigueTuyo") : tx("siguenTuyos", { n: String(n) }), [], { que: "armar", texto: tx("armar") });
  }
  if (x.p === "sin-clave") return vista(x.noPuede ? "sin-clave-no" : "sin-clave", "preocupa", tx(x.noPuede ? "esteNoPuede" : "sinClaveT"), x.noPuede ? [] : [tx("sinClaveL")], x.noPuede ? { que: "mandar-enlace", texto: tx("seguirEnOtro") } : { que: "ya-la-puse", texto: tx("yaLaPuse") });
  if (x.p === "falla") {
    const probar = { que: "probar" as const, texto: tx("probar") };
    switch (x.que) {
      case "sin-ver":
        return vista("sin-ver", "preocupa", tx("sinVerT"), [tx("sinVerL")], probar);
      case "fecha":
        // Con el pago ya adentro nunca se dice que no se cobró nada.
        if (x.pagada !== undefined) return vista("fecha-pagada", "preocupa", tx("mirandoT"), [tx("fechaL"), tx("numero", { orden: x.pagada })], probar);
        return vista("fecha", "preocupa", tx("sinQrT"), [`${tx("sinCobro")} ${tx("fechaL")}`], probar);
      case "no-confirma":
        return vista("no-confirma", "preocupa", tx("mirandoT"), [tx("noConfirmaL"), tx("numero", { orden: x.pagada ?? "" })], { que: "escribir", texto: tx("escribir") });
      case "cerrado":
        return vista("cerrado", "preocupa", tx("cerradoT"), [tx("cerradoL")], { que: "cerrar", texto: tx("cerrar") });
      case "intentos":
        return vista("intentos", "espera", tx("intentosT"), [tx("intentosL", { n: String(Math.min(60, Math.max(2, Math.ceil(((x.hasta ?? 0) - s.ahora) / MINUTO)))) })], { que: "cerrar", texto: tx("cerrar") });
      case "sesion":
        return vista("sesion", "saluda", tx("sesionT"), [tx("sesionL")], { que: "probar", texto: tx("entrar") });
      case "sin-red":
        return vista("sin-red", "preocupa", tx("sinRedT"), [tx("sinRedL")], probar);
      case "sin-qr":
        return vista("sin-qr", "preocupa", tx("sinQrT"), [tx("sinQrL")], probar);
      case "mandando":
        return vista("mandando", "espera", tx("mandandoT"), [tx("mandandoL")], probar);
      case "perdido":
        if (!x.manda) return vista("perdido-escribi", "preocupa", tx("perdidoEscribiT"), [x.hasta ? tx("perdidoDesde", { dia: diaCorto(x.hasta, s.idioma) }) : tx("perdidoEscribiL")], { que: "escribir-cambio", texto: tx("escribir") });
        return vista("perdido", "preocupa", tx("perdidoT"), [tx("perdidoL")], { que: "mandar", texto: tx("mandarlos") });
      case "terminada":
        return vista("terminada", "saluda", tx("terminadaT"), [tx("terminadaL")], { que: "cerrar", texto: tx("entendido") });
      case "semana":
      case "mandado":
        return vista(x.que, "espera", tx(x.que === "semana" ? "semanaT" : "mandadoT"), [tx(x.que === "semana" ? "semanaL" : "mandadoL", { dia: diaCorto(x.hasta ?? s.ahora, s.idioma) })], { que: "cerrar", texto: tx("entendido") });
    }
  }
  const c = x.compra;
  const bs = bolivianosDichos(c.bs, s.idioma);
  const n = String(eventosDe(c.producto));
  switch (c.estado) {
    case "preparando":
      return esperando(c.fila ? "preparando-fila" : c.tarda ? "preparando-tarda" : "preparando", "preparandoT", tx(c.fila ? "filaL" : c.tarda ? "tardaL" : "preparandoL"));
    case "toque":
      return vista("toque", "festeja", tx("toqueT", { bs }), [n === "1" ? tx("toqueUno") : tx("toqueL", { n })], { que: "confirmar", texto: tx("confirmarQueSoy") });
    case "firmar":
      return esperando("preparando", "preparandoT", tx("preparandoL"));
    case "menos":
      // Con algo a la venta, otro pack. Si no, puede dejar su plata ahí para después. Mandarla va siempre abajo.
      return vista(s.packs.length && s.forma !== null ? "menos" : "menos-despues", "preocupa", tx("menosT", { usd: dolaresDichos(c.usd, s.idioma) }), [tx("menosL")], s.packs.length && s.forma !== null ? { que: "otro-pack", texto: tx("otroPack") } : { que: "cerrar", texto: tx("dejarlo") });
    case "esperando":
      if (c.qr === null) return esperando("viendo", "viendoT", tx("viendoL"));
      return vista(`qr-${c.orden}`, null, tx("qrT", { bs }), [tx(s.celular ? "qrCelular" : "qrCompu"), tx("qrNombre", { nombres: nombresEnElBanco(s.idioma) })], s.celular ? { que: "guardar", texto: tx("guardar") } : null, { qr: c.qr, ...(c.falta ? { nota: tx("faltaUnToque"), importa: true } : {}) });
    case "visto":
      // Con los dólares en camino y su toque pendiente no se promete que llega solo.
      if (c.falta) return esperando(s.lento ? "visto-falta-lento" : "visto-falta", "vistoT", tx(s.lento ? "vistoFaltaLento" : "vistoFalta"));
      return esperando(s.lento ? "visto-lento" : "visto", "vistoT", tx(s.lento ? "vistoLento" : "vistoL", { n }));
    case "listo":
      return vista("listo", "festeja", c.eventos === 1 ? tx("listoUno") : tx("listoT", { n: String(c.eventos) }), [c.hasta === null ? (sueltos ? tx("noVencen") : tx("listoSinVencer", { m: String(c.sorteos) })) : tx("listoL", { m: String(c.sorteos), fecha: dia(c.hasta, s.idioma) })], { que: "armar", texto: tx("armar") });
    case "vencida":
      if (c.devuelta) return vista("devuelta", "saluda", tx("devueltaT"), [tx("devueltaL")], { que: "otro-qr", texto: tx("otroQr") });
      if (c.sinQr) return vista("sin-qr", "preocupa", tx("sinQrT"), [tx("sinQrL")], { que: "otro-qr", texto: tx("probar") });
      return vista("vencida", "espera", tx("vencidaT"), [tx(c.falta ? "vencidaFalta" : "vencidaL")], { que: "otro-qr", texto: tx("otroQr") });
    case "mirando":
      // Nunca hubo un QR: no se le dice que su pago está seguro a quien no pagó nada.
      if (c.sinPago) return vista("mirando-sin-pago", "preocupa", tx("sinQrT"), [tx("sinQrL"), tx("numero", { orden: c.orden })], { que: "escribir", texto: tx("escribir") });
      return vista("mirando", "espera", tx("mirandoT"), [tx("mirandoL"), tx("numero", { orden: c.orden })], { que: "escribir", texto: tx("escribir") });
  }
}
