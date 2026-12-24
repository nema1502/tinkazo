import { type ClaveDeComprar, type IdiomaDeComprar, enStroops, precioDicho, restarMonto, textoDeComprar } from "../comprar-textos";
import { type OrdenDePago, type PagoDeOrden, type ResultadoDeAlta, type SorteosDeAlta } from "../stellar/alta-api";
import type { CompraArmada } from "../stellar/compra-envio";
import { VIDA_DEL_PAGO_S, VIDA_MAXIMA_DEL_PAGO_S } from "../stellar/pagos-regla";
import type { PedidoDeCompra, ResultadoDeLaCompra } from "../stellar/wallet-pollar";
import { type CompraEnCamino, anotarLaCompra, compraEnCamino, olvidarLaCompra } from "./compra-en-camino";
import "./comprar.css";
import { abrirDialogo } from "./dialogo";
import "./hoja.css";
import { diceElContador } from "./sumar-sorteos-vista";

/**
 * La ventana de comprar eventos con Mis dólares (#725): lo que pasa después de elegir cuántos y tocar Confirmá con Google.
 *
 * La página nunca cambia de cuenta: la persona sigue en su sesión y la cuenta de los dólares se abre aparte (`CuentaDeLosDolares`). Por eso al
 * terminar, bien o mal, está donde estaba, con el resultado a la vista.
 *
 * 1. Se abre la cuenta de los dólares: con la ventana de Google, que la persona ya sabe que se abre, o sin ninguna si quedó abierta acá.
 * 2. Se pide la orden, y se compara con lo que la persona vio: la misma cantidad por el mismo total. Si no, no se paga. Si la orden ya tenía
 *    una parte pagada, se dice cuánto falta y se paga solo eso, con otro toque.
 * 3. Se arma el pago, se firma y se manda (`comprar` de `wallet-pollar.ts`). Antes queda anotado en el navegador (`compra-en-camino.ts`).
 * 4. Listo se dice recién cuando el servidor vio el pago en la red. Hasta entonces se dice que está en camino y se sigue mirando, también con
 *    la ventana cerrada. Con un pago en camino nunca hay un botón de pagar.
 *
 * Recibe todo lo de afuera como argumento. No firma ni sabe de llaves.
 */

/** Cómo salió abrir la cuenta de los dólares. `elegir`: no se pudo sin ventana, hace falta otro toque que abra Google. */
export type AlAbrirLaCuenta = { que: "cuenta"; cuenta: string } | { que: "cerrada" | "bloqueada" | "otra" | "elegir" | "sin-red" };

export interface CuentaDeLosDolares {
  /** Abrirla ahora muestra la ventana de Google. */
  conVentana(): boolean;
  /** Nunca lanza. */
  abrir(): Promise<AlAbrirLaCuenta>;
}

/** Lo que eligió la persona, como lo vio. `total` es el monto con punto. */
export interface LoQueCompra {
  producto: string;
  cantidad: number;
  total: string;
  dias: number;
  /** Lo que tenía cuando eligió, o `null` si no se sabía. */
  tenia: string | null;
}

export interface DepsDeComprar {
  /** De quién es la sesión de la página: la compra en camino se retoma solo para ella. */
  persona: string;
  correo: string;
  idioma: () => IdiomaDeComprar;
  cuenta: CuentaDeLosDolares;
  orden: (producto: string, cantidad: number) => Promise<ResultadoDeAlta<OrdenDePago>>;
  /** Pregunta si la orden se pagó, y si no cuánto llegó. Corre sola cada unos segundos: nunca abre ninguna ventana. */
  pago: (id: string) => Promise<ResultadoDeAlta<PagoDeOrden>>;
  armar: (cuenta: string, orden: OrdenDePago) => Promise<CompraArmada>;
  comprar: (xdr: string, pedido: PedidoDeCompra) => Promise<ResultadoDeLaCompra>;
  /** El servidor dijo que esa orden ya está pagada. */
  termino: () => void;
  /** Los eventos ya están: que se entere la página. */
  alListo: () => void;
  pausa?: (ms: number) => Promise<void>;
  ahora?: () => number;
}

/** Cómo terminó la ventana. `cargar`: no alcanza y la persona quiere cargar. `de-nuevo`: hay que volver a elegir, con el precio nuevo. */
export type FinDeLaCompra = { que: "listo" } | { que: "cargar"; falta: string } | { que: "de-nuevo" } | { que: "cerrada" };

/** Cada cuánto se pregunta por un pago en camino. */
export const MIRAR_CADA_MS = 4_000;
/** Después de que el pago ya no puede entrar, lo que se espera a que el servidor lo vea si entró. */
export const MARGEN_S = 120;
/** Con la ventana cerrada, cuánto se sigue mirando después de que el pago ya no puede entrar. */
const DE_FONDO_S = 600;
/**
 * Lo más que se sigue preguntando por un pago que ya no puede entrar y del que no se sabe: después se suelta y se dice, así la persona no
 * queda sin poder sumar.
 */
export const SOLTAR_TRAS_MS = 24 * 3_600_000;
/** El servicio ya no va a decir otra cosa de esa orden: se cerró, o no es de esta persona. */
const SIN_VUELTA: readonly string[] = ["orden-cerrada", "orden"];

type Falla = "cerrada" | "bloqueada" | "otra" | "elegir" | "no-alcanza" | "vencio" | "pausa" | "sin-red" | "cambio" | "otro-pago" | "no-entro" | "sin-saber";
type Estado =
  | { fase: "google" | "pagando" | "en-camino" | "llego" }
  | { fase: "listo"; sorteos: SorteosDeAlta }
  /** La orden ya tenía una parte: lo que falta y para cuántos eventos. */
  | { fase: "parte"; falta: string; cuantos: number }
  | { fase: "falla"; que: Falla; falta?: string };

interface Pantalla {
  titulo: ClaveDeComprar;
  linea: ClaveDeComprar;
  boton: { clave: ClaveDeComprar; que: "pagar" | "cargar" | "de-nuevo" | "cerrar" } | null;
}

const DE_LA_FALLA: Readonly<Record<Falla, Pantalla>> = {
  cerrada: { titulo: "cdCerradaT", linea: "cdNada", boton: { clave: "cdGoogle", que: "pagar" } },
  bloqueada: { titulo: "cdBloqueadaT", linea: "cdBloqueadaL", boton: { clave: "cdGoogle", que: "pagar" } },
  otra: { titulo: "cdOtraT", linea: "cdOtraL", boton: { clave: "cdElegir", que: "pagar" } },
  elegir: { titulo: "cdElegirT", linea: "cdElegirL", boton: { clave: "cdGoogle", que: "pagar" } },
  "no-alcanza": { titulo: "cdNoAlcanzaT", linea: "cdNoAlcanzaL", boton: { clave: "cdCargar", que: "cargar" } },
  vencio: { titulo: "cdVencioT", linea: "cdNada", boton: { clave: "cdOtraVez", que: "pagar" } },
  pausa: { titulo: "cdPausaT", linea: "cdPausaL", boton: { clave: "cdCerrar", que: "cerrar" } },
  "sin-red": { titulo: "cdSinRedT", linea: "cdSinRedL", boton: { clave: "cdOtraVez", que: "pagar" } },
  cambio: { titulo: "cdCambioT", linea: "cdNada", boton: { clave: "cdVerlo", que: "de-nuevo" } },
  "otro-pago": { titulo: "cdOtroPagoT", linea: "cdOtroPagoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  "no-entro": { titulo: "cdNoEntroT", linea: "cdNada", boton: { clave: "cdOtraVez", que: "pagar" } },
  "sin-saber": { titulo: "cdSinSaberT", linea: "cdSinSaberL", boton: { clave: "cdCerrar", que: "cerrar" } },
};
const DE_LA_FASE: Readonly<Record<Exclude<Estado["fase"], "falla">, Pantalla>> = {
  google: { titulo: "cdGoogleT", linea: "cdGoogleL", boton: null },
  pagando: { titulo: "cdPagandoT", linea: "cdPagandoL", boton: null },
  "en-camino": { titulo: "cdEnCaminoT", linea: "cdEnCaminoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  llego: { titulo: "cdLlegoT", linea: "cdLlegoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  listo: { titulo: "cdListoT", linea: "cdListoL", boton: { clave: "cdListo", que: "cerrar" } },
  parte: { titulo: "cdParteT", linea: "cdParteL", boton: { clave: "cdPagar", que: "pagar" } },
};
const TRABAJANDO: readonly Estado["fase"][] = ["google", "pagando", "en-camino", "llego"];

const UN_DIA_MS = 86_400_000;
/** El día, con su año: lo que se compra vale mucho. En hora de Bolivia, como lo cuenta el servidor. */
const diaDicho = (ms: number, idioma: IdiomaDeComprar): string =>
  new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric", timeZone: "America/La_Paz" }).format(ms);

/** Lo que dice el servidor cuando no da la orden. Sin respuesta, o con la sesión por confirmar, se puede probar de nuevo. */
const sinOrden = (motivo: string): Falla => (["sin-red", "sin-token", "respuesta", "sesion"].includes(motivo) ? "sin-red" : "pausa");

/** Cómo terminó de mirarse. `sin-saber`: se soltó sin poder confirmarla. `no-se-sabe`: se dejó de mirar por ahora, y sigue anotada. */
type FinDeLaMirada = SorteosDeAlta | "no-entro" | "sin-saber" | "no-se-sabe";

/** Las compras que esta página ya está mirando: retomar una no arranca otra mirada. */
const mirando = new Map<string, Promise<FinDeLaMirada>>();

/**
 * Pregunta por una compra en camino hasta saber cómo terminó. `no-entro` solo cuando ya no puede entrar y el servidor, preguntado después,
 * dice que no llegó nada más. Sin respuesta del servidor nunca se dice que no entró: pasado `SOLTAR_TRAS_MS`, o si la orden se cerró, que no
 * se pudo confirmar.
 *
 * Lo que no salió bien se dice con la ventana abierta. Si se cerró, la compra queda anotada y se dice al volver a abrir Sumar.
 */
function mirarLaCompra(c: CompraEnCamino, d: DepsDeComprar, abierta: () => boolean): Promise<FinDeLaMirada> {
  const ya = mirando.get(c.orden);
  if (ya) return ya;
  const ahora = d.ahora ?? Date.now;
  const pausa = d.pausa ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const mirada = (async () => {
    for (;;) {
      const antes = ahora();
      const r = await d.pago(c.orden).catch(() => null);
      if (r?.ok && r.datos.pagada) {
        olvidarLaCompra(c.orden);
        d.termino();
        d.alListo();
        return r.datos.sorteos;
      }
      const llego = compraEnCamino(c.persona)?.llego === true;
      if (r?.ok && !r.datos.pagada && !llego && antes > c.hasta && enStroops(r.datos.recibido) <= enStroops(c.tenia ?? "0")) {
        if (!abierta()) return "no-se-sabe" as const;
        olvidarLaCompra(c.orden);
        return "no-entro" as const;
      }
      const cerrada = r !== null && !r.ok && SIN_VUELTA.includes(r.motivo);
      if ((cerrada && antes > c.hasta) || antes > c.hasta + SOLTAR_TRAS_MS) {
        if (!abierta()) return "no-se-sabe" as const;
        olvidarLaCompra(c.orden);
        return "sin-saber" as const;
      }
      if (!abierta() && antes > c.hasta + DE_FONDO_S * 1000) return "no-se-sabe" as const;
      await pausa(MIRAR_CADA_MS);
    }
  })().finally(() => mirando.delete(c.orden));
  mirando.set(c.orden, mirada);
  return mirada;
}

/**
 * Abre la ventana y compra. Con `retomar`, no compra nada: sigue mirando la que quedó en camino. Termina cuando la persona la cierra.
 * Nunca lanza.
 */
export function abrirCompra(que: LoQueCompra | { retomar: CompraEnCamino }, d: DepsDeComprar): Promise<FinDeLaCompra> {
  const ahora = d.ahora ?? Date.now;
  const compra: LoQueCompra = "retomar" in que ? { ...que.retomar, tenia: null } : que;
  return new Promise((resolver) => {
    let abierta = true;
    let fin: FinDeLaCompra = { que: "cerrada" };
    let corriendo = false;
    let estado: Estado = { fase: "pagando" };
    /** Hasta cuándo vale lo que se suma: los días del producto desde que se pagó. */
    let vale = "retomar" in que ? que.retomar.vale : ahora() + compra.dias * UN_DIA_MS;
    /** Lo que se está pagando: el total, o lo que le faltaba a la orden. */
    let aPagar = compra.total;
    /** Lo que falta de esa orden, como lo vio la persona y lo aceptó con su toque. */
    let acepto: { orden: string; falta: string } | null = null;
    const tx = (clave: ClaveDeComprar, vars: Record<string, string> = {}): string => textoDeComprar(clave, d.idioma(), vars);

    const dlg = abrirDialogo({
      titulo: tx("cdNombre"),
      forma: "hoja",
      onCerrar: () => {
        abierta = false;
        resolver(estado.fase === "listo" ? { que: "listo" } : fin);
      },
    });
    dlg.card.classList.add("comprar-hoja");
    dlg.card.dataset.hoja = "comprar";
    // Una sola zona que se lee sola: lo que pasa y qué hacer, juntos.
    const zona = document.createElement("div");
    zona.className = "compra-dice";
    zona.setAttribute("role", "status");
    const dibujo = document.createElement("span");
    dibujo.className = "compra-dibujo";
    dibujo.setAttribute("aria-hidden", "true");
    const titulo = document.createElement("strong");
    const linea = document.createElement("p");
    zona.append(titulo, linea);
    dlg.cuerpo.append(dibujo, zona);
    const boton = document.createElement("button");
    boton.type = "button";
    dlg.pie.append(boton);

    const cerrarCon = (f: FinDeLaCompra): void => {
      fin = f;
      dlg.cerrar();
    };

    function pintar(e: Estado): void {
      estado = e;
      if (!abierta) return;
      const p = e.fase === "falla" ? DE_LA_FALLA[e.que] : DE_LA_FASE[e.fase];
      const cambioElSaldo = e.fase === "falla" && e.que === "no-alcanza" && compra.tenia !== null && enStroops(compra.tenia) >= enStroops(compra.total);
      const vars = {
        correo: d.correo,
        total: precioDicho(aPagar, d.idioma()),
        falta: (e.fase === "falla" || e.fase === "parte") && e.falta ? precioDicho(e.falta, d.idioma()) : "",
        cuantos: e.fase === "listo" ? diceElContador(e.sorteos.quedan, d.idioma()) : e.fase === "parte" ? diceElContador(e.cuantos, d.idioma()) : "",
        fecha: diaDicho(vale, d.idioma()),
      };
      const fase = e.fase === "falla" ? e.que : e.fase;
      dlg.card.dataset.fase = fase;
      dibujo.dataset.ico = e.fase === "listo" ? "listo" : e.fase === "parte" ? "pago" : "historial";
      if (TRABAJANDO.includes(e.fase)) delete dibujo.dataset.ico;
      dibujo.classList.toggle("compra-espera", TRABAJANDO.includes(e.fase));
      titulo.textContent = tx(cambioElSaldo ? "cdCambioElSaldoT" : p.titulo, vars);
      linea.textContent = tx(p.linea, vars);
      dlg.pie.hidden = p.boton === null;
      if (!p.boton) return dlg.card.focus({ preventScroll: true });
      const { que: accion, clave } = p.boton;
      // Cerrar con un pago en camino no es la acción principal: el botón va en tono.
      boton.className = TRABAJANDO.includes(e.fase) ? "hoja-tono" : "tecla";
      boton.dataset.accion = accion;
      boton.textContent = tx(clave, vars);
      boton.onclick = () => {
        if (accion === "pagar") void pagar();
        else if (accion === "cargar") cerrarCon({ que: "cargar", falta: e.fase === "falla" ? (e.falta ?? "") : "" });
        else if (accion === "de-nuevo") cerrarCon({ que: "de-nuevo" });
        else dlg.cerrar();
      };
      boton.focus({ preventScroll: true });
    }
    const falla = (f: Falla, falta?: string): void => pintar({ fase: "falla", que: f, ...(falta ? { falta } : {}) });

    async function seguir(c: CompraEnCamino): Promise<void> {
      const r = await mirarLaCompra(c, d, () => abierta);
      if (r === "no-entro" || r === "sin-saber") falla(r);
      else if (r !== "no-se-sabe") pintar({ fase: "listo", sorteos: r });
      // La miraba otra ventana que ya se cerró: esta sigue.
      else if (abierta) return seguir(c);
    }

    async function pagar(): Promise<void> {
      if (corriendo) return;
      corriendo = true;
      try {
        await unaVez();
      } catch {
        // Antes de mandar nada, lo que se corta es sin respuesta. Con la compra anotada, no se sabe: se mira.
        const c = compraEnCamino(d.persona);
        if (!c) falla("sin-red");
        else {
          pintar({ fase: "en-camino" });
          void seguir(c);
        }
      } finally {
        corriendo = false;
      }
    }

    /** Otra pestaña pudo dejar una en camino mientras esta ventana estaba abierta: no se paga encima, se sigue esa. */
    function seguirLaDeAntes(): boolean {
      const deAntes = compraEnCamino(d.persona);
      if (!deAntes) return false;
      vale = deAntes.vale;
      pintar({ fase: deAntes.llego ? "llego" : "en-camino" });
      void seguir(deAntes);
      return true;
    }

    async function unaVez(): Promise<void> {
      if (seguirLaDeAntes()) return;
      pintar({ fase: d.cuenta.conVentana() ? "google" : "pagando" });
      const a = await d.cuenta.abrir();
      // Cerró esta ventana mientras elegía: no se compra nada.
      if (!abierta) return;
      if (a.que !== "cuenta") return falla(a.que);
      pintar({ fase: "pagando" });
      const o = await d.orden(compra.producto, compra.cantidad);
      if (!abierta) return;
      if (!o.ok) return falla(sinOrden(o.motivo));
      // La orden abierta puede ser una de antes, con una parte ya pagada: se paga justo lo que le falta, y la persona lo ve primero.
      const p = await d.pago(o.datos.id);
      if (!abierta) return;
      if (!p.ok) return falla(sinOrden(p.motivo));
      if (p.datos.pagada) {
        d.termino();
        d.alListo();
        return pintar({ fase: "listo", sorteos: p.datos.sorteos });
      }
      const tenia = enStroops(p.datos.recibido) > 0n ? p.datos.recibido : null;
      const orden = tenia === null ? o.datos : { ...o.datos, usdc: restarMonto(o.datos.usdc, tenia) };
      if (tenia === null && (orden.sorteos !== compra.cantidad || enStroops(orden.usdc) !== enStroops(compra.total))) return falla("cambio");
      aPagar = tenia === null ? compra.total : orden.usdc;
      if (tenia !== null && (acepto?.orden !== orden.id || acepto.falta !== orden.usdc)) {
        acepto = { orden: orden.id, falta: orden.usdc };
        return pintar({ fase: "parte", falta: orden.usdc, cuantos: orden.sorteos });
      }
      pintar({ fase: "pagando" });
      if (orden.vence - ahora() < VIDA_DEL_PAGO_S * 1000) return falla("vencio");
      const armada = await d.armar(a.cuenta, orden);
      if (!abierta) return;
      if (!armada.ok) return armada.motivo === "sin-saldo" ? falla("no-alcanza", armada.falta) : falla(armada.motivo === "orden" ? "pausa" : "sin-red");
      // Mientras se abría Google y se armaba, otra pestaña pudo anotar la suya: anotar encima borraría el único registro de ese pago.
      if (seguirLaDeAntes()) return;
      // Desde acá puede salir plata: queda anotado antes de pedir la firma.
      const c: CompraEnCamino = {
        persona: d.persona,
        orden: orden.id,
        producto: compra.producto,
        cantidad: orden.sorteos,
        total: aPagar,
        dias: compra.dias,
        ...(tenia === null ? {} : { tenia }),
        vale: ahora() + compra.dias * UN_DIA_MS,
        hasta: ahora() + (VIDA_MAXIMA_DEL_PAGO_S + MARGEN_S) * 1000,
      };
      vale = c.vale;
      anotarLaCompra(c);
      const r = await d.comprar(armada.xdr, { cuenta: a.cuenta, destino: orden.destino, monto: orden.usdc, nota: orden.nota });
      if (r.estado === "salio" || (r.estado === "no-salio" && r.motivo === "pagada")) {
        anotarLaCompra({ ...c, llego: true });
        pintar({ fase: "llego" });
        return void seguir({ ...c, llego: true });
      }
      if (r.estado === "incierto") {
        pintar({ fase: "en-camino" });
        return void seguir(c);
      }
      // Un no de verdad: no salió nada y no queda nada en camino.
      olvidarLaCompra(c.orden);
      if (r.motivo === "sin-saldo") {
        const otra = await d.armar(a.cuenta, orden).catch(() => null);
        return otra && !otra.ok && otra.motivo === "sin-saldo" ? falla("no-alcanza", otra.falta) : falla("pausa");
      }
      if (r.motivo === "vencio") return falla("vencio");
      if (r.motivo === "red") return falla("sin-red");
      if (r.motivo === "otro-en-curso") return falla("otro-pago");
      return falla(r.motivo === "cancelado" ? "no-entro" : "pausa");
    }

    if ("retomar" in que) {
      pintar({ fase: que.retomar.llego ? "llego" : "en-camino" });
      void seguir(que.retomar);
    } else void pagar();
  });
}
