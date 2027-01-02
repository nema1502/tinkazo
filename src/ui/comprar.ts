import { type ClaveDeComprar, DE_LA_CUENTA, type IdiomaDeComprar, type SinLaCuenta, enStroops, precioDicho, restarMonto, textoDeComprar } from "../comprar-textos";
import { type OrdenDePago, type PagoDeOrden, type ResultadoDeAlta, type SorteosDeAlta } from "../stellar/alta-api";
import { comprasEnCamino, olvidarLaCompra } from "../stellar/compra-en-camino";
import type { CompraArmada } from "../stellar/compra-envio";
import { VIDA_DEL_PAGO_S, VIDA_MAXIMA_DEL_PAGO_S } from "../stellar/pagos-regla";
import type { PedidoDeCompra, ResultadoDeLaCompra } from "../stellar/wallet-pollar";
import "./comprar.css";
import { abrirDialogo } from "./dialogo";
import "./hoja.css";
import { diceElContador } from "./sumar-sorteos-vista";

/**
 * La ventana de comprar eventos con Mis dólares (#725): lo que pasa después de elegir cuántos y tocar Pagar.
 *
 * La página nunca cambia de cuenta: la persona sigue en su sesión y la cuenta de los dólares se abre aparte (`CuentaDeLosDolares`). Por eso al
 * terminar, bien o mal, está donde estaba, con el resultado a la vista.
 *
 * 1. Se abre la cuenta de los dólares: con la ventana de Google, que la persona ya sabe que se abre, o sin ninguna si quedó abierta acá.
 * 2. Se pide la orden, y se compara con lo que la persona vio: la misma cantidad, y nunca por más. Si no, no se paga. Si la orden ya tenía
 *    una parte pagada, se dice cuánto falta y se paga solo eso, con otro toque.
 * 3. Se arma el pago, se firma y se manda (`comprar` de `wallet-pollar.ts`), que antes deja su marca en el navegador (`compra-en-camino.ts`).
 *    Si esa orden ya la tenía, de otra pestaña o de antes de recargar, no se paga otra vez: se mira esa.
 * 4. Listo se dice recién cuando el servidor vio el pago en la red. Hasta entonces se dice que está en camino y se sigue mirando. Con un pago
 *    en camino nunca hay un botón de pagar.
 *
 * Con la ventana cerrada se sigue mirando de fondo mientras la marca viva (`mirarDeFondo`), y la página se entera cuando se pagó. Nada vuelve
 * a abrirse solo: la hoja de sumar dice que hay una en camino, y lo comprado aparece en la cuenta.
 *
 * Todo botón que paga dice cuánto, y si se abre Google, con qué cuenta.
 *
 * Recibe todo lo de afuera como argumento. No firma ni sabe de llaves.
 */

/** Cómo salió abrir la cuenta de los dólares. */
export type AlAbrirLaCuenta = { que: "cuenta"; cuenta: string } | { que: SinLaCuenta };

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
  /** Con 0, no vence. */
  dias: number;
  /** Lo que tenía cuando eligió, o `null` si no se sabía. */
  tenia: string | null;
}

export interface DepsDeComprar {
  correo: string;
  idioma: () => IdiomaDeComprar;
  cuenta: CuentaDeLosDolares;
  orden: (producto: string, cantidad: number) => Promise<ResultadoDeAlta<OrdenDePago>>;
  /** Pregunta si la orden se pagó, y si no cuánto llegó. Corre sola cada unos segundos: nunca abre ninguna ventana. */
  pago: (id: string) => Promise<ResultadoDeAlta<PagoDeOrden>>;
  armar: (cuenta: string, orden: OrdenDePago) => Promise<CompraArmada>;
  comprar: (xdr: string, pedido: PedidoDeCompra) => Promise<ResultadoDeLaCompra>;
  /** Los eventos ya están: que se entere la página. */
  alListo: () => void;
  pausa?: (ms: number) => Promise<void>;
  ahora?: () => number;
}

/**
 * Cómo terminó la ventana. `cargar`: no alcanza y la persona quiere cargar. `de-nuevo`: hay que volver a elegir, con el precio nuevo.
 */
export type FinDeLaCompra = { que: "listo" } | { que: "cargar"; falta: string } | { que: "de-nuevo" } | { que: "cerrada" };

/** Cada cuánto se pregunta por un pago en camino. */
export const MIRAR_CADA_MS = 4_000;
/**
 * Después de que el pago ya no puede entrar, cuánto se espera para decir que no salió: lo que el servicio lo sigue teniendo en camino
 * (`MARGEN_VENCIMIENTO_S`), más un minuto para su vuelta siguiente. Antes, el botón de pagar chocaría con ese mismo pago.
 */
export const MARGEN_S = 660;
/** El servicio ya no va a decir otra cosa de esa orden: se cerró, o no es de esta persona. */
const SIN_VUELTA: readonly string[] = ["orden-cerrada", "orden"];

type Falla = SinLaCuenta | "no-alcanza" | "vencio" | "pausa" | "cambio" | "otro-pago" | "no-entro" | "sin-saber";
type Estado =
  | { fase: "google" | "pagando" | "en-camino" | "llego" }
  | { fase: "listo"; sorteos: SorteosDeAlta }
  /** La orden ya tenía una parte: lo que falta y para cuántos eventos. */
  | { fase: "parte"; falta: string; cuantos: number }
  | { fase: "falla"; que: Falla; falta?: string };

interface Pantalla {
  titulo: ClaveDeComprar;
  linea: ClaveDeComprar;
  /** `pagar` no lleva texto: el botón dice siempre lo que se paga. */
  boton: { clave: ClaveDeComprar; que: "cargar" | "de-nuevo" | "cerrar" | "escribir" } | { que: "pagar" } | null;
}

const alAbrir = (que: SinLaCuenta): Pantalla => ({ titulo: DE_LA_CUENTA[que].titulo, linea: DE_LA_CUENTA[que].linea, boton: { que: "pagar" } });
const DE_LA_FALLA: Readonly<Record<Falla, Pantalla>> = {
  cerrada: alAbrir("cerrada"),
  bloqueada: alAbrir("bloqueada"),
  otra: alAbrir("otra"),
  elegir: alAbrir("elegir"),
  ocupada: alAbrir("ocupada"),
  "sin-red": alAbrir("sin-red"),
  "no-alcanza": { titulo: "cdNoAlcanzaT", linea: "cdNoAlcanzaL", boton: { clave: "cdCargar", que: "cargar" } },
  vencio: { titulo: "cdVencioT", linea: "cdNada", boton: { que: "pagar" } },
  pausa: { titulo: "cdPausaT", linea: "cdPausaL", boton: { clave: "cdCerrar", que: "cerrar" } },
  cambio: { titulo: "cdCambioT", linea: "cdNada", boton: { clave: "cdVerlo", que: "de-nuevo" } },
  "otro-pago": { titulo: "cdOtroPagoT", linea: "cdOtroPagoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  "no-entro": { titulo: "cdNoEntroT", linea: "cdNada", boton: { que: "pagar" } },
  "sin-saber": { titulo: "cdSinSaberT", linea: "cdSinSaberL", boton: { clave: "cdEscribir", que: "escribir" } },
};
const DE_LA_FASE: Readonly<Record<Exclude<Estado["fase"], "falla">, Pantalla>> = {
  google: { titulo: "cdGoogleT", linea: "cdGooglePagaL", boton: null },
  pagando: { titulo: "cdPagandoT", linea: "cdPagandoL", boton: null },
  "en-camino": { titulo: "cdEnCaminoT", linea: "cdEnCaminoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  llego: { titulo: "cdLlegoT", linea: "cdLlegoL", boton: { clave: "cdCerrar", que: "cerrar" } },
  listo: { titulo: "cdListoT", linea: "cdListoL", boton: { clave: "cdListo", que: "cerrar" } },
  parte: { titulo: "cdParteT", linea: "cdParteL", boton: { que: "pagar" } },
};
const TRABAJANDO: readonly Estado["fase"][] = ["google", "pagando", "en-camino", "llego"];

const UN_DIA_MS = 86_400_000;
/** El día, con su año: lo que se compra vale mucho. En hora de Bolivia, como lo cuenta el servidor. */
const diaDicho = (ms: number, idioma: IdiomaDeComprar): string =>
  new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric", timeZone: "America/La_Paz" }).format(ms);

/** Lo que dice el servidor cuando no da la orden. Sin respuesta, o con la sesión por confirmar, se puede probar de nuevo. */
const sinOrden = (motivo: string): Falla => (["sin-red", "sin-token", "respuesta", "sesion"].includes(motivo) ? "sin-red" : "pausa");

type Mirado = ResultadoDeAlta<PagoDeOrden> | null;
type LoQueMira = Pick<DepsDeComprar, "pago" | "alListo" | "pausa" | "ahora">;
const sinVuelta = (r: Mirado): boolean => r !== null && !r.ok && SIN_VUELTA.includes(r.motivo);
const esperar = (d: LoQueMira): Promise<void> => (d.pausa ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))))(MIRAR_CADA_MS);

/** Pregunta una vez por esa orden. Apenas se ve pagada se borra su marca y se entera la página. `null` si no hubo respuesta. */
async function mirarla(orden: string, d: LoQueMira): Promise<Mirado> {
  const r = await d.pago(orden).catch(() => null);
  if (r?.ok && r.datos.pagada) {
    olvidarLaCompra(orden);
    d.alListo();
  }
  return r;
}

/** Las que esta página ya mira de fondo. */
const deFondo = new Set<string>();

/** Pregunta ahora por cada compra en camino, y la sigue mirando sin ninguna ventana hasta que se ve pagada o su marca vence. Termina con lo de ahora. */
export function mirarDeFondo(d: LoQueMira): Promise<unknown> {
  const vivas = (): string[] => comprasEnCamino((d.ahora ?? Date.now)());
  return Promise.all(
    vivas().map((orden) => {
      const primera = mirarla(orden, d);
      if (!deFondo.has(orden)) {
        deFondo.add(orden);
        void (async () => {
          for (let r = await primera; !sinVuelta(r) && vivas().includes(orden); r = await mirarla(orden, d)) await esperar(d);
        })().finally(() => deFondo.delete(orden));
      }
      return primera;
    }),
  );
}

/** El correo del aparato, con el número de la compra ya escrito. */
function escribirnos(asunto: string, carta: string): void {
  const a = document.createElement("a");
  a.href = `mailto:hola@tinkazo.app?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(carta)}`;
  a.click();
}

/**
 * Abre la ventana y compra. Termina cuando la persona la cierra. Nunca lanza.
 */
export function abrirCompra(compra: LoQueCompra, d: DepsDeComprar): Promise<FinDeLaCompra> {
  const ahora = d.ahora ?? Date.now;
  return new Promise((resolver) => {
    let abierta = true;
    let fin: FinDeLaCompra = { que: "cerrada" };
    let corriendo = false;
    let estado: Estado = { fase: "pagando" };
    /** Hasta cuándo vale lo que se suma: los días del producto desde que se pagó. */
    const vale = ahora() + compra.dias * UN_DIA_MS;
    /** Lo que se está pagando: el total, o lo que le faltaba a la orden. */
    let aPagar = compra.total;
    /** Lo que falta de esa orden, como lo vio la persona y lo aceptó con su toque. */
    let acepto: { orden: string; falta: string } | null = null;
    /** El número de la orden que se paga. */
    let numero = "";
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
    // Quien no ve la pantalla lo oye también al abrirse la ventana: una zona que nace con su texto no se anuncia sola.
    zona.id = "compra-dice";
    dlg.card.setAttribute("aria-describedby", zona.id);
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
        orden: numero,
        falta: (e.fase === "falla" || e.fase === "parte") && e.falta ? precioDicho(e.falta, d.idioma()) : "",
        cuantos: diceElContador(e.fase === "listo" ? e.sorteos.quedan : e.fase === "parte" ? e.cuantos : compra.cantidad, d.idioma()),
        fecha: diaDicho(vale, d.idioma()),
      };
      const fase = e.fase === "falla" ? e.que : e.fase;
      dlg.card.dataset.fase = fase;
      dibujo.dataset.ico = e.fase === "listo" ? "listo" : e.fase === "parte" ? "pago" : "historial";
      if (TRABAJANDO.includes(e.fase)) delete dibujo.dataset.ico;
      dibujo.classList.toggle("compra-espera", TRABAJANDO.includes(e.fase));
      titulo.textContent = tx(cambioElSaldo ? "cdCambioElSaldoT" : p.titulo, vars);
      const conGoogle = p.boton?.que === "pagar" && d.cuenta.conVentana();
      const queDice = tx(p.linea === "cdListoL" && compra.dias === 0 ? "cdListoSinVencer" : p.linea, vars);
      // El botón abre Google: se dice con qué cuenta, si la línea no lo decía.
      linea.textContent = conGoogle && d.correo && !queDice.includes(d.correo) ? `${queDice} ${tx("cdElegi", vars)}.` : queDice;
      dlg.pie.hidden = p.boton === null;
      if (!p.boton) return dlg.card.focus({ preventScroll: true });
      const accion = p.boton.que;
      // Cerrar con un pago en camino no es la acción principal: el botón va en tono.
      boton.className = TRABAJANDO.includes(e.fase) ? "hoja-tono" : "tecla";
      boton.dataset.accion = accion;
      boton.textContent = tx(p.boton.que === "pagar" ? (conGoogle ? "cdPagarGoogle" : "cdPagar") : p.boton.clave, vars);
      boton.onclick = () => {
        if (accion === "pagar") void pagar();
        else if (accion === "escribir") escribirnos(tx("cdCartaT", vars), tx("cdCartaL", vars));
        else if (accion === "cargar") cerrarCon({ que: "cargar", falta: e.fase === "falla" ? (e.falta ?? "") : "" });
        else if (accion === "de-nuevo") cerrarCon({ que: "de-nuevo" });
        else dlg.cerrar();
      };
      boton.focus({ preventScroll: true });
    }
    const falla = (f: Falla, falta?: string): void => pintar({ fase: "falla", que: f, ...(falta ? { falta } : {}) });

    /**
     * Mira el pago de esta orden hasta saber cómo terminó. Pasada su hora, solo una respuesta del servidor cambia lo que se dice: que no llegó
     * nada es que no salió, y si la red ya había dicho que entró, o la orden se cerró, que no se pudo confirmar. Sin respuesta se sigue.
     */
    async function seguir(orden: string, tenia: string, llego: boolean): Promise<void> {
      const hasta = ahora() + (VIDA_MAXIMA_DEL_PAGO_S + MARGEN_S) * 1000;
      pintar({ fase: llego ? "llego" : "en-camino" });
      do {
        const antes = ahora();
        const r = await mirarla(orden, d);
        if (r?.ok && r.datos.pagada) return pintar({ fase: "listo", sorteos: r.datos.sorteos });
        if (antes > hasta && r?.ok) return falla(!r.datos.pagada && !llego && enStroops(r.datos.recibido) <= enStroops(tenia) ? "no-entro" : "sin-saber");
        if (antes > hasta && sinVuelta(r)) return falla("sin-saber");
        await esperar(d);
      } while (abierta);
      void mirarDeFondo(d);
    }

    async function pagar(): Promise<void> {
      if (corriendo) return;
      corriendo = true;
      try {
        await unaVez();
      } catch {
        // Antes de mandar nada, lo que se corta es sin respuesta. Con la marca puesta, no se sabe: se mira.
        if (enCamino(numero)) void seguir(numero, "0", false);
        else falla("sin-red");
      } finally {
        corriendo = false;
      }
    }

    const enCamino = (orden: string): boolean => comprasEnCamino(ahora()).includes(orden);

    async function unaVez(): Promise<void> {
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
      numero = o.datos.id;
      const p = await mirarla(numero, d);
      if (!abierta) return;
      if (p?.ok && p.datos.pagada) return pintar({ fase: "listo", sorteos: p.datos.sorteos });
      const recibido = p?.ok && !p.datos.pagada ? p.datos.recibido : "0";
      // Esta misma orden ya tiene un pago en camino: se mira ese, y no se paga otra vez.
      if (enCamino(numero)) return void seguir(numero, recibido, false);
      if (!p?.ok) return falla(sinOrden(p?.motivo ?? "sin-red"));
      const tenia = enStroops(recibido) > 0n ? recibido : null;
      const orden = tenia === null ? o.datos : { ...o.datos, usdc: restarMonto(o.datos.usdc, tenia) };
      // Más caro que lo que decía el botón, no. Más barato sí: es una orden de antes, que conserva su precio, y se paga ese.
      if (tenia === null && (orden.sorteos !== compra.cantidad || enStroops(orden.usdc) > enStroops(aPagar))) return falla("cambio");
      aPagar = orden.usdc;
      if (tenia !== null && (acepto?.orden !== orden.id || acepto.falta !== orden.usdc)) {
        acepto = { orden: orden.id, falta: orden.usdc };
        return pintar({ fase: "parte", falta: orden.usdc, cuantos: orden.sorteos });
      }
      pintar({ fase: "pagando" });
      if (orden.vence - ahora() < VIDA_DEL_PAGO_S * 1000) return falla("vencio");
      const armada = await d.armar(a.cuenta, orden);
      if (!abierta) return;
      if (!armada.ok) return armada.motivo === "sin-saldo" ? falla("no-alcanza", armada.falta) : falla(armada.motivo === "orden" ? "pausa" : "sin-red");
      const r = await d.comprar(armada.xdr, { cuenta: a.cuenta, destino: orden.destino, monto: orden.usdc, nota: orden.nota });
      const llego = r.estado === "salio" || (r.estado === "no-salio" && r.motivo === "pagada");
      if (llego || r.estado === "incierto") return void seguir(numero, recibido, llego);
      // Un no de verdad: no salió nada y no queda nada en camino.
      const otra = r.motivo === "sin-saldo" ? await d.armar(a.cuenta, orden).catch(() => null) : null;
      if (!abierta) return;
      if (otra && !otra.ok && otra.motivo === "sin-saldo") return falla("no-alcanza", otra.falta);
      if (r.motivo === "vencio") return falla("vencio");
      if (r.motivo === "red") return falla("sin-red");
      if (r.motivo === "otro-en-curso") return falla("otro-pago");
      return falla(r.motivo === "cancelado" ? "no-entro" : "pausa");
    }

    void pagar();
  });
}
