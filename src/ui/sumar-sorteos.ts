import { getLang, t } from "../i18n";
import type { Oferta, ProductoALaVenta } from "../stellar/alta-oferta";
import { moverCantidad, totalDe } from "../stellar/alta-oferta";
import { lineaParaPedir, piezaParaPedir } from "../pedir-eventos";
import { textoDeComprar } from "../comprar-textos";
import { moverConMisDolares } from "../stellar/compra-config";
import { textoDeSumar } from "../sumar-textos";
import type { ReciboDelRegalo } from "./cuenta-lista-flujo";
import { abrirDialogo } from "./dialogo";
import "./hoja.css";
import { cargaOpcional } from "../carga-opcional";
import { type DesdeDeLaHoja, type FormaDeSumar, type Idioma, type LoDeMisDolares, TOPE_DE_LECTURA_MS, type VistaDeLaHoja, vistaDeLaHoja, vistaDelQr } from "./sumar-sorteos-vista";

/**
 * La hoja Sumar sorteos: todas las formas de conseguir sorteos oficiales que andan para esta cuenta, en un solo lugar. La
 * abre solo `abrirSumarSorteos` de `cuenta-lista-flujo.ts` (desde la ventana Se te acabaron, desde la línea del cupo y
 * desde Tu cuenta), nunca se abre sola, y qué va adentro lo decide `sumar-sorteos-vista.ts`.
 *
 * La UX, para cuando se escriba en la guía de la experiencia:
 * - Arriba, las formas que suman ahora (Tus 5 del mes y Dólares digitales), cada una con su ícono y lo que cuesta. Con
 *   las dos se elige con círculos y viene elegido el regalo. Abajo, el cupón y, desde el sello, Prueba. Al final, la
 *   fila QR de tu banco con la marca Muy pronto, que abre su vista y no paga nada.
 * - Una sola tecla, fija en el pie: la de la forma elegida. Sin ninguna forma no hay tecla.
 * - Mientras lee (hasta `TOPE_DE_LECTURA_MS`), solo el título y la tecla trabajando. Después se pinta todo de una vez, y
 *   lo que llega más tarde no cambia nada: nada salta bajo el dedo. Si lo que se vende todavía no llegó, Dólares
 *   digitales sale igual en su lugar, sin precio ni contador, y Pagar sigue a la ventana de los paquetes, que lo lee ella
 *   misma: con la red lenta, o con el servidor de precios que no contestó, no se pierde la forma de pagar. Solo si lo
 *   que llega tarde dice que no hay acceso, la fila se va.
 * - Pedir el regalo deja la tecla trabajando. Si llegó, el aviso va en el lugar de la fila y, desde Tu cuenta, la tecla
 *   pasa a Listo; desde el sello o la ficha la hoja se cierra sola para que el sello vuelva a mirar. Si no llegó, el
 *   motivo va un momento dentro de la misma tecla. Si no llegó pero la cuenta igual tiene sorteos, también el motivo, y
 *   después como si hubiera llegado: el sello vuelve a mirar. Si la persona cierra la hoja mientras se pide, lo que
 *   devuelve espera la respuesta, así el sello no pierde los sorteos que llegaron.
 *
 * Recibe sus fuentes de datos como argumento (las pruebas y la demo las reemplazan) y devuelve lo que eligió la persona:
 * quien la abrió hace lo que sigue (pagar, el cupón o Prueba).
 */

export interface FuentesDeLaHoja {
  desde: DesdeDeLaHoja;
  /** La venta está a la vista en este sitio (`altaPagoActivo`). Sin ella, no se le pregunta nada a nadie sobre la venta. */
  venta: boolean;
  /** El acceso por cupón está a la vista (`altaActiva`). */
  cupon: boolean;
  /** La compra con QR está prendida (`compraQrActiva`): la fila Muy pronto no sale. */
  qrActiva: boolean;
  puedePrueba(): boolean;
  /** Cuántos sorteos del mes se pueden pedir ahora, o `null`. */
  regalo(): Promise<number | null>;
  /**
   * Lo que se vende: solo se llama con la venta a la vista. `null` si el servidor de precios no contestó: la fila de pagar
   * sale sin precio. Vacío si contestó que no vende (en pausa): no se ofrece pagar.
   */
  oferta(): Promise<Oferta | null>;
  /** Si la cuenta tiene acceso al modo Oficial, o `null` si no se sabe. */
  acceso(): Promise<boolean | null>;
  /** Pedir el regalo (`recibirRegalo` del flujo). */
  recibir(): Promise<ReciboDelRegalo>;
  /**
   * Quiero más eventos (#775). Sin esto, el botón no va. `leer`: `null` si le queda alguno o si no se sabe, y si no le queda ninguno, de qué
   * mes son los gratis que ya recibió (`mes`, o `null`). Contesta recién cuando también se sabe si hay un regalo para pedir. `puede`: no hay
   * un sorteo sin terminar. Se mira al pintar y en cada toque.
   */
  pedir?: { leer(): Promise<{ mes: string | null } | null>; puede(): boolean };
  /**
   * Comprar con Mis dólares (#725, `VITE_COMPRA_CON_DOLARES`). Sin esto la fila no va. `leer`: lo que tiene la persona, o `null` si ahora no
   * se puede comprar así, y `sin-respuesta` si no se pudo saber. `cantidad`: la que ya había elegido, si vuelve de cargar.
   */
  misDolares?: {
    leer(): Promise<LoDeMisDolares | "sin-respuesta" | null>;
    cantidad?: number | null;
    /** Si hay una compra en camino en este navegador: se dice en una línea, y no frena nada. */
    enCamino?(): boolean;
    /** No se paga de otra forma (la sesión propia): la fila de Otra app no va. */
    solo?: true;
  };
}

export type EleccionDeLaHoja =
  | { que: "regalo" }
  /** `producto` es `null` si lo que se vende no había llegado: la ventana de los paquetes lo lee ella misma. */
  | { que: "pagar"; producto: ProductoALaVenta | null; cantidad: number | null }
  /** Comprar con Mis dólares, con lo que la persona vio. */
  | { que: "mis-dolares"; producto: ProductoALaVenta; cantidad: number; total: string; tenia: string | null }
  /** No le alcanza: cargar, y volver con lo elegido. */
  | { que: "cargar"; cantidad: number; falta: string }
  /** No hubo respuesta sobre comprar con Mis dólares, y la persona quiere probar otra vez. */
  | { que: "de-nuevo"; cantidad: number | null }
  | { que: "cupon" }
  | { que: "prueba" }
  | { que: "cerrar" };

/** Después de este tiempo pidiendo el regalo, la tecla dice Pidiendo. */
export const PIDIENDO_TRAS_MS = 900;
/** Cuánto queda el motivo de un regalo que no llegó dentro de la tecla. */
export const MOTIVO_MS = 1_500;
/** Cuánto queda a la vista el aviso de que llegaron los sorteos. */
export const AVISO_MS = 4_000;
/** Desde el sello o la ficha, cuánto se ve el aviso antes de que la hoja se cierre sola. */
export const CIERRE_TRAS_REGALO_MS = 1_200;

/**
 * Los recibos que dejan sorteos en la cuenta: el sello vuelve a mirar. Solo con `dado` llegaron los del regalo: con los
 * otros dos el regalo no se dio, pero la cuenta tiene sorteos por otro lado.
 */
const CON_SORTEOS: readonly ReciboDelRegalo[] = ["dado", "lleno-con-sorteos", "ya-con-sorteos"];

/**
 * Cuánto se espera saber si se puede comprar con Mis dólares y lo que tiene la persona, contado desde que se abre la hoja y junto con lo que
 * se vende. Lo demás (el regalo, el cupón, pagar desde otra app) no lo espera: se pinta a `TOPE_DE_LECTURA_MS`, con el lugar de esa fila
 * guardado. Solo se espera entero si vuelve de cargar con lo que había elegido.
 */
export const TOPE_DE_MIS_DOLARES_MS = 6_000;

let abierta: Promise<EleccionDeLaHoja> | null = null;

export function conTope<T>(p: Promise<T>, ms: number, sinRespuesta: T): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<T>((r) => {
    reloj = setTimeout(() => r(sinRespuesta), ms);
  });
  return Promise.race([p.catch(() => sinRespuesta), tope]).finally(() => clearTimeout(reloj));
}

/** Lo de Mis dólares y lo que se vende, los dos dentro del mismo tope: pasado el tope, no contestaron. */
const losDosConTope = <M, V>(mis: Promise<M>, venta: Promise<V>): Promise<[M | "sin-respuesta", V | null]> =>
  Promise.all([conTope<M | "sin-respuesta">(mis, TOPE_DE_MIS_DOLARES_MS, "sin-respuesta"), conTope<V | null>(venta, TOPE_DE_MIS_DOLARES_MS, null)]);

const ico = (el: HTMLElement, nombre: string): HTMLElement => {
  el.dataset.ico = nombre;
  return el;
};

function span(clase: string, texto?: string): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = clase;
  if (texto !== undefined) s.textContent = texto;
  return s;
}

function boton(clase: string, accion: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.dataset.accion = accion;
  return b;
}

/** Abre la hoja y espera lo que elija la persona. Solo una a la vez: un doble toque no abre dos. Nunca lanza. */
export function abrirHojaDeSumar(f: FuentesDeLaHoja): Promise<EleccionDeLaHoja> {
  if (abierta) return abierta;
  let resolver!: (e: EleccionDeLaHoja) => void;
  const promesa = new Promise<EleccionDeLaHoja>((r) => (resolver = r));
  abierta = promesa;
  let listo = false;
  /** La cuenta tiene sorteos después de pedir el regalo: cerrar la hoja de cualquier forma devuelve que sumó. */
  let llego = false;
  /** La hoja se cerró mientras se pedía el regalo: lo que devuelve sale de la respuesta. */
  let cerradaPidiendo = false;
  const relojes = new Set<ReturnType<typeof setTimeout>>();
  const despues = (ms: number, fn: () => void): void => {
    const r = setTimeout(() => {
      relojes.delete(r);
      fn();
    }, ms);
    relojes.add(r);
  };
  /** La hoja deja de existir: nada más se pinta y se puede abrir otra. */
  const soltar = (): void => {
    listo = true;
    for (const r of relojes) clearTimeout(r);
    relojes.clear();
    if (abierta === promesa) abierta = null;
  };
  const terminar = (e: EleccionDeLaHoja): void => {
    if (listo) return;
    soltar();
    resolver(e);
  };

  const dlg = abrirDialogo({
    titulo: t("cupoOfSumar"),
    forma: "hoja",
    onCerrar: () => {
      if (listo) return;
      // Cerrada mientras se pide el regalo: la hoja se va ya, y lo que devuelve espera la respuesta (`pedirRegalo`).
      if (pidiendo && !llego) {
        soltar();
        cerradaPidiendo = true;
        return;
      }
      terminar(llego ? { que: "regalo" } : { que: "cerrar" });
    },
  });
  dlg.card.classList.add("sumar-hoja");
  dlg.card.dataset.hoja = "sumar";
  const h2 = dlg.card.querySelector<HTMLElement>(".dlg-h") as HTMLElement;
  const cabeza = dlg.card.querySelector<HTMLElement>(".acct-head") as HTMLElement;
  const tecla = boton("tecla", "leyendo");
  dlg.pie.append(tecla);
  /** Lo que se oye al cambiar cuántos: el cuerpo se pinta de nuevo cada vez, y lo que nace con su texto no se anuncia. */
  const seOye = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && f.misDolares ? span("sr-only") : null;
  if (seOye) {
    seOye.setAttribute("role", "status");
    dlg.card.append(seOye);
  }

  /** Lo que se supo al tope: no cambia en esta apertura. */
  let leido: { regalo: number | null; oferta: Oferta | null; acceso: boolean | null; prueba: boolean; misDolares?: LoDeMisDolares | null; ventaConDolares?: readonly [Oferta | null, boolean | null] | null } | null = null;
  /** Lo que se vende o el acceso no llegaron al tope: Dólares digitales queda sin precio ni contador. */
  let enCamino = false;
  /** Lo de Mis dólares tampoco: su fila guarda el lugar. */
  let misDolaresEnCamino = false;
  /** No se pudo saber si se compra con Mis dólares, que no es lo mismo que no se pueda. */
  let sinRespuesta = false;
  /** Lo que se supo de Mis dólares, para pintarlo. */
  const loQueDijo = ([mis, vende]: readonly [LoDeMisDolares | "sin-respuesta" | null, readonly [Oferta | null, boolean | null] | null]): LoDeMisDolares | null => {
    sinRespuesta = mis === "sin-respuesta" || (mis !== null && !vende?.[0]);
    return mis === "sin-respuesta" ? null : mis;
  };
  let elegida: FormaDeSumar | null = null;
  /** La forma que tocó la persona (el círculo o el contador), o `null`. */
  let tocada: FormaDeSumar | null = null;
  let cantidad: number | null = null;
  let cantidadConDolares: number | null = f.misDolares?.cantidad ?? null;
  /** Pidiendo el regalo: la tecla no acepta otro toque. */
  let pidiendo = false;
  let pidiendoLargo = false;
  /** El motivo de un regalo que no llegó, dentro de la tecla, por un momento. */
  let motivo: string | null = null;
  /** El aviso de que llegaron, en el lugar de la fila del regalo. */
  let aviso: string | null = null;
  let enQr = false;
  /** Se sabe que no le queda ninguno, y de qué mes son los gratis que ya recibió (`pedir`). */
  let sinNinguno: { mes: string | null } | null = null;
  const idioma = (): Idioma => (getLang() === "en" ? "en" : "es");
  /** Lo que cuesta, también en la moneda de esta persona. Baja mientras se lee lo demás: si no llega a tiempo, queda el dólar. */
  let enSuMoneda: import("../precios/linea").EnUnaVentana | null = null;

  const vista = (): VistaDeLaHoja =>
    vistaDeLaHoja({
      desde: f.desde,
      idioma: idioma(),
      regalo: leido?.regalo ?? null,
      venta: f.venta,
      oferta: leido?.oferta ?? null,
      acceso: leido?.acceso ?? null,
      cupon: f.cupon,
      puedePrueba: leido?.prueba ?? false,
      qrActiva: f.qrActiva,
      elegida,
      cantidad,
      ventaEnCamino: enCamino,
      ...(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && f.misDolares
        ? { misDolares: leido?.misDolares ?? null, ventaConDolares: leido?.ventaConDolares ?? null, cantidadConDolares, misDolaresEnCamino, sinRespuesta, soloConMisDolares: f.misDolares.solo === true, compraEnCamino: f.misDolares.enCamino?.() === true }
        : {}),
    });

  /** La tecla: trabajando mientras lee, la de la forma elegida, el motivo, Listo o nada. */
  function pintarTecla(v: VistaDeLaHoja | null): void {
    tecla.hidden = false;
    dlg.pie.hidden = false;
    tecla.removeAttribute("aria-busy");
    tecla.removeAttribute("aria-disabled");
    tecla.classList.remove("tecla-motivo");
    // Sin otra forma mientras se mira si se puede con Mis dólares, la tecla sigue trabajando en su lugar: nada salta cuando se sabe.
    if (!leido || (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && misDolaresEnCamino && !v?.tecla && !llego)) {
      tecla.dataset.accion = "leyendo";
      tecla.setAttribute("aria-busy", "true");
      tecla.setAttribute("aria-disabled", "true");
      tecla.textContent = t("clRevisando");
      delete tecla.dataset.ico;
      return;
    }
    if (motivo !== null) {
      tecla.dataset.accion = "motivo";
      tecla.classList.add("tecla-motivo");
      tecla.setAttribute("aria-disabled", "true");
      ico(tecla, "cerrar").textContent = motivo;
      return;
    }
    // Llegaron los sorteos: Listo cierra, salvo que la persona haya elegido pagar más. Desde el sello o la ficha, la hoja
    // también se cierra sola.
    if (llego && !(tocada === "dolares" && v?.tecla?.accion === "pagar") && !(tocada === "mis-dolares" && elegida === "mis-dolares")) {
      tecla.dataset.accion = "listo";
      ico(tecla, "listo").textContent = textoDeSumar("sumarListo", idioma());
      return;
    }
    const k = v?.tecla ?? null;
    if (!k) {
      // Sin ninguna forma no hay tecla, ni el pie con su línea: la hoja queda con el cupón y el QR.
      tecla.hidden = true;
      dlg.pie.hidden = true;
      tecla.dataset.accion = "ninguna";
      return;
    }
    tecla.dataset.accion = k.accion;
    ico(tecla, k.icono);
    if (pidiendo) {
      tecla.setAttribute("aria-busy", "true");
      tecla.textContent = pidiendoLargo ? textoDeSumar("sumarRegaloPidiendo", idioma(), { n: leido.regalo ?? "" }) : k.texto;
      return;
    }
    tecla.textContent = k.texto;
  }

  /** La fila de una forma: con círculo si hay dos, sin él si hay una. */
  function fila(o: VistaDeLaHoja["opciones"][number], v: VistaDeLaHoja): HTMLElement {
    const nombre = span("opcion-nombre", o.nombre);
    const icono = ico(span("opcion-ico"), o.icono);
    icono.setAttribute("aria-hidden", "true");
    const partes: HTMLElement[] = [icono, nombre];
    if (o.precio) partes.push(span("opcion-precio", o.precio));
    let el: HTMLElement;
    if (v.circulos) {
      const label = document.createElement("label");
      label.className = "opcion";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "sumar-forma";
      input.value = o.forma;
      input.checked = v.elegida === o.forma;
      input.disabled = o.enCamino === true;
      input.addEventListener("change", () => {
        if (!input.checked) return;
        elegida = o.forma;
        tocada = o.forma;
        pintar();
      });
      const marca = document.createElement("i");
      marca.className = "opcion-tilde";
      marca.setAttribute("aria-hidden", "true");
      label.append(input, ...partes, marca);
      el = label;
    } else {
      el = document.createElement("div");
      el.className = "opcion sola";
      el.append(...partes);
    }
    el.dataset.forma = o.forma;
    if (o.enCamino) el.dataset.enCamino = "1";
    return el;
  }

  /** El contador de menos y más: se toca, nunca se escribe. Tocarlo elige Dólares digitales. */
  function contador(c: NonNullable<VistaDeLaHoja["opciones"][number]["contador"]>, forma: FormaDeSumar): HTMLElement {
    const paso = document.createElement("div");
    paso.className = "paso";
    paso.setAttribute("role", "group");
    paso.setAttribute("aria-label", t("pagoCuantos"));
    const lado = (accion: "menos" | "mas", clave: string, apagado: boolean): HTMLButtonElement => {
      const b = ico(boton("paso-boton", accion), accion) as HTMLButtonElement;
      b.setAttribute("aria-label", t(clave));
      b.disabled = apagado;
      b.addEventListener("click", () => mover(accion === "menos" ? -1 : 1, forma));
      return b;
    };
    const dice = document.createElement("output");
    dice.className = "paso-dice";
    dice.setAttribute("aria-live", import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && forma === "mis-dolares" ? "off" : "polite");
    dice.textContent = c.dice;
    paso.append(lado("menos", "pagoMenos", c.menosApagado), dice, lado("mas", "pagoMas", c.masApagado));
    return paso;
  }

  function mover(hacia: -1 | 1, forma: FormaDeSumar): void {
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && forma === "mis-dolares") {
      const c = vista().conDolares;
      if (!c?.producto.unidad || listo) return;
      elegida = tocada = "mis-dolares";
      cantidadConDolares = moverConMisDolares(c.producto.unidad, c.cantidad, hacia);
      pintar();
      if (seOye) seOye.textContent = vista().conDolares?.dicho ?? "";
      return;
    }
    const u = vista().producto?.unidad;
    if (!u || listo) return;
    elegida = "dolares";
    tocada = "dolares";
    cantidad = moverCantidad(u, vista().cantidad ?? u.minimo, hacia);
    pintar();
  }

  /** Pinta la vista principal. Conserva el foco en lo mismo que lo tenía. */
  function pintar(): void {
    if (listo) return;
    if (enQr) return pintarQr();
    const antes = document.activeElement instanceof HTMLElement && dlg.card.contains(document.activeElement) ? document.activeElement : null;
    const clave = antes ? claveDelFoco(antes) : null;
    h2.textContent = t("cupoOfSumar");
    if (!leido) {
      dlg.cuerpo.replaceChildren();
      pintarTecla(null);
      return;
    }
    const v = vista();
    elegida = v.elegida;
    const hijos: HTMLElement[] = [];
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && v.compraEnCamino) {
      const p = document.createElement("p");
      p.className = "opcion-detalle";
      p.textContent = v.compraEnCamino;
      hijos.push(p);
    }
    const formas = document.createElement("div");
    formas.className = "opciones";
    if (v.circulos) {
      formas.setAttribute("role", "radiogroup");
      formas.setAttribute("aria-labelledby", h2.id);
    }
    for (const o of v.opciones) {
      if (o.forma === "regalo" && aviso !== null) {
        const a = ico(span("opcion sola hoja-aviso", aviso), "listo");
        a.setAttribute("role", "status");
        formas.append(a);
        continue;
      }
      if (o.contador || (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && o.detalle)) {
        const bloque = document.createElement("div");
        bloque.className = "opcion-bloque";
        bloque.append(fila(o, v), ...(o.contador ? [contador(o.contador, o.forma)] : []));
        // Lo que no contestó puede saberse con la hoja ya a la vista.
        if (seOye && !o.contador) seOye.textContent = o.detalle ?? "";
        if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && o.detalle) {
          const d = document.createElement("p");
          d.className = "opcion-detalle";
          d.id = "sumar-detalle";
          d.textContent = o.detalle;
          bloque.append(d);
        }
        formas.append(bloque);
      } else formas.append(fila(o, v));
    }
    if (aviso !== null && !v.opciones.some((o) => o.forma === "regalo")) {
      const a = ico(span("opcion sola hoja-aviso", aviso), "listo");
      a.setAttribute("role", "status");
      formas.prepend(a);
    }
    if (formas.childElementCount > 0) hijos.push(formas);
    // Acá no se puede comprar ahora: queda el cupón, y dónde se piden los de cada mes.
    else if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && f.misDolares?.solo && !misDolaresEnCamino && !sinNinguno) {
      const p = document.createElement("p");
      p.className = "opcion-detalle";
      p.textContent = textoDeComprar("cdDelMes", idioma());
      hijos.push(p);
    }
    // No le queda ninguno y nada de acá suma ahora: Quiero más eventos es la principal, y el cupón queda más chico.
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && f.pedir?.puede() && sinNinguno && v.tecla === null && !(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && misDolaresEnCamino) && motivo === null && !llego) hijos.push(piezaParaPedir({ idioma: idioma(), linea: lineaParaPedir(idioma(), sinNinguno.mes, true), clase: "tecla", puede: () => f.pedir?.puede() === true }));
    if (v.alternativas.length > 0) {
      const cuadros = document.createElement("div");
      cuadros.className = `cuadros${v.alternativas.length === 1 ? " uno" : ""}`;
      for (const a of v.alternativas) {
        const b = ico(boton("cuadro", a.accion), a.icono) as HTMLButtonElement;
        b.textContent = a.texto;
        // Mientras se pide el regalo, apagadas: elegir otra cosa perdería la respuesta.
        b.disabled = pidiendo;
        b.addEventListener("click", () => {
          if (!pidiendo) elegir(a.accion === "cupon" ? { que: "cupon" } : { que: "prueba" });
        });
        cuadros.append(b);
      }
      hijos.push(cuadros);
    }
    let botonDeMoneda: HTMLElement | null = null;
    if (import.meta.env.VITE_PRECIOS_LOCALES === "1") {
      // Va al lado del precio que se ve: el de Mis dólares, si es la forma elegida.
      const conMis = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && v.elegida === "mis-dolares" ? v.conDolares : undefined;
      const total = conMis?.total ?? (v.producto ? totalDe(v.producto.usdc, v.cantidad ?? 1) : null);
      const local = total !== null && formas.querySelector(".opcion-precio") ? enSuMoneda?.(total) : null;
      if (local) formas.querySelector(`[data-forma="${conMis ? "mis-dolares" : "dolares"}"]`)?.after(local.renglon);
      botonDeMoneda = local?.boton ?? null;
    }
    if (v.qr) {
      const q = boton("hoja-qr", "qr");
      q.setAttribute("aria-label", v.qr.lector);
      const icono = ico(span("hoja-qr-ico"), "qr");
      icono.setAttribute("aria-hidden", "true");
      const punta = ico(span("hoja-qr-punta"), "derecha");
      punta.setAttribute("aria-hidden", "true");
      q.append(icono, span("hoja-qr-texto", v.qr.texto), span("hoja-marca", v.qr.marca), punta);
      q.addEventListener("click", () => abrirQr());
      hijos.push(q);
    }
    if (import.meta.env.VITE_PRECIOS_LOCALES === "1" && botonDeMoneda) hijos.push(botonDeMoneda);
    dlg.cuerpo.replaceChildren(...hijos);
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1") {
      dlg.pie.querySelector(".tecla-antes")?.remove();
      if (v.antesDeLaTecla && !llego) {
        const p = document.createElement("p");
        p.className = "tecla-antes";
        p.id = "sumar-antes";
        p.textContent = v.antesDeLaTecla;
        tecla.before(p);
      }
      const antesDeTocar = ["sumar-antes", "sumar-detalle"].filter((id) => dlg.card.querySelector(`#${id}`)).join(" ");
      if (antesDeTocar) tecla.setAttribute("aria-describedby", antesDeTocar);
      else tecla.removeAttribute("aria-describedby");
    }
    pintarTecla(v);
    if (clave) volverAlFoco(clave);
  }

  function claveDelFoco(el: HTMLElement): string | null {
    if (el instanceof HTMLInputElement && el.type === "radio") return `input[value="${el.value}"]`;
    if (el.dataset.accion) return `[data-accion="${el.dataset.accion}"]`;
    return null;
  }

  function volverAlFoco(clave: string): void {
    const el = dlg.card.querySelector<HTMLElement>(clave);
    if (el && !(el as HTMLButtonElement).disabled && !el.hidden) el.focus({ preventScroll: true });
    else if (clave.includes("menos") || clave.includes("mas")) dlg.card.querySelector<HTMLElement>('.paso button:not(:disabled)')?.focus({ preventScroll: true });
  }

  /** La vista del QR, dentro de la misma hoja: volver, el título, la marca y tres datos. Sin tecla. */
  function pintarQr(): void {
    const q = vistaDelQr(idioma());
    h2.textContent = q.titulo;
    let volver = cabeza.querySelector<HTMLButtonElement>(".hoja-volver");
    if (!volver) {
      volver = ico(boton("hoja-volver", "volver"), "izquierda") as HTMLButtonElement;
      volver.addEventListener("click", () => cerrarQr());
      cabeza.prepend(volver);
    }
    volver.setAttribute("aria-label", q.volver);
    // La marca va arriba, pegada debajo del título: en un celular de 320 no entra al lado sin partir el título.
    const marca = span("hoja-marca hoja-marca-qr", q.marca);
    const lista = document.createElement("ul");
    lista.className = "hoja-datos";
    for (const d of q.datos) {
      const li = document.createElement("li");
      li.className = "hoja-dato";
      const icono = ico(span("hoja-dato-ico"), d.icono);
      icono.setAttribute("aria-hidden", "true");
      li.append(icono, span("hoja-dato-texto", d.texto));
      lista.append(li);
    }
    dlg.cuerpo.replaceChildren(marca, lista);
    tecla.hidden = true;
    dlg.pie.hidden = true;
  }

  function abrirQr(): void {
    if (listo) return;
    enQr = true;
    pintarQr();
    cabeza.querySelector<HTMLElement>(".hoja-volver")?.focus({ preventScroll: true });
  }

  function cerrarQr(): void {
    if (listo) return;
    enQr = false;
    cabeza.querySelector(".hoja-volver")?.remove();
    dlg.pie.hidden = false;
    pintar();
    dlg.card.querySelector<HTMLElement>(".hoja-qr")?.focus({ preventScroll: true });
  }

  function elegir(e: EleccionDeLaHoja): void {
    if (listo) return;
    terminar(e);
    dlg.cerrar();
  }

  async function pedirRegalo(): Promise<void> {
    if (pidiendo || !leido) return;
    pidiendo = true;
    pidiendoLargo = false;
    despues(PIDIENDO_TRAS_MS, () => {
      if (!pidiendo) return;
      pidiendoLargo = true;
      pintar();
    });
    pintar();
    let r: ReciboDelRegalo;
    try {
      r = await f.recibir();
    } catch {
      r = "error";
    }
    pidiendo = false;
    pidiendoLargo = false;
    if (listo) {
      if (cerradaPidiendo) resolver(CON_SORTEOS.includes(r) ? { que: "regalo" } : { que: "cerrar" });
      return;
    }
    if (r === "lleno-con-sorteos" || r === "ya-con-sorteos") {
      // El regalo no se dio, pero la cuenta tiene sorteos: el motivo, sin decir que llegaron, y después como si llegaran.
      llego = true;
      motivo = textoDeSumar(r === "ya-con-sorteos" ? "sumarRegaloYa" : "sumarRegaloNoHay", idioma());
      pintar();
      despues(MOTIVO_MS, () => {
        motivo = null;
        if (leido) leido = { ...leido, regalo: null };
        elegida = null;
        if (f.desde !== "cuenta") elegir({ que: "regalo" });
        else pintar();
      });
      return;
    }
    if (r === "dado") {
      llego = true;
      // Sin cifra: el recibo no dice cuántos dio, y lo leído al abrir puede no ser lo que llegó.
      aviso = textoDeSumar("sumarRegaloLlegaron", idioma());
      elegida = null;
      pintar();
      // El regalo ya se pidió: la fila se va cuando pasa el aviso.
      despues(AVISO_MS, () => {
        aviso = null;
        if (leido) leido = { ...leido, regalo: null };
        pintar();
      });
      if (f.desde !== "cuenta") despues(CIERRE_TRAS_REGALO_MS, () => elegir({ que: "regalo" }));
      return;
    }
    motivo = textoDeSumar(r === "ya" ? "sumarRegaloYa" : r === "error" ? "sumarRegaloSinRespuesta" : "sumarRegaloNoHay", idioma());
    pintar();
    despues(MOTIVO_MS, () => {
      motivo = null;
      // Ahora no hay o ya los pidió: la opción se va. Sin respuesta, queda para probar de nuevo.
      if (r !== "error" && leido) {
        leido = { ...leido, regalo: null };
        elegida = null;
      }
      pintar();
    });
  }

  tecla.addEventListener("click", () => {
    if (listo || tecla.getAttribute("aria-disabled") === "true" || tecla.getAttribute("aria-busy") === "true") return;
    const accion = tecla.dataset.accion;
    if (accion === "regalo") return void pedirRegalo();
    if (accion === "listo") return elegir({ que: "regalo" });
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && accion === "de-nuevo") return elegir({ que: "de-nuevo", cantidad: cantidadConDolares });
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && (accion === "mis-dolares" || accion === "cargar")) {
      const c = vista().conDolares;
      if (!c) return;
      if (accion === "cargar") return elegir({ que: "cargar", cantidad: c.cantidad, falta: c.falta ?? c.total });
      return elegir({ que: "mis-dolares", producto: c.producto, cantidad: c.cantidad, total: c.total, tenia: leido?.misDolares?.saldo ?? null });
    }
    if (accion === "pagar") {
      const v = vista();
      if (v.tecla?.accion === "pagar") elegir({ que: "pagar", producto: v.producto, cantidad: v.producto?.unidad ? v.cantidad : null });
    }
  });

  pintar();
  void (async () => {
    const sinVenta: Oferta = { alta: null, paquetes: [] };
    // Lo que se vende y el acceso, juntos y sin tope: nunca lanza. Al tope, `null` quiere decir que sigue en camino.
    const venta: Promise<readonly [Oferta | null, boolean | null]> = f.venta
      ? Promise.all([f.oferta().catch(() => null), f.acceso().catch(() => null)])
      : Promise.resolve([sinVenta, null] as const);
    // Su tope empieza antes que el del regalo: si alcanzó a contestar, el regalo también.
    const loDePedir = (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && f.pedir ? conTope(f.pedir.leer(), TOPE_DE_LECTURA_MS, null) : null;
    // Lo de Mis dólares y lo que se vende, juntos y con un solo tope: sin las dos cosas su fila no va.
    let misDolares: LoDeMisDolares | null = null;
    const deMisDolares = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && f.misDolares ? losDosConTope(f.misDolares.leer(), venta) : null;
    const yaSeSabe = deMisDolares ? conTope<Awaited<typeof deMisDolares> | null>(deMisDolares, TOPE_DE_LECTURA_MS, null) : null;
    const moneda = import.meta.env.VITE_PRECIOS_LOCALES === "1" ? conTope(cargaOpcional(import("../precios/linea")), TOPE_DE_LECTURA_MS, undefined) : null;
    const [regalo, aTiempo] = await Promise.all([conTope(f.regalo(), TOPE_DE_LECTURA_MS, null), conTope<readonly [Oferta | null, boolean | null] | null>(venta, TOPE_DE_LECTURA_MS, null)]);
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && loDePedir) sinNinguno = await loDePedir;
    if (import.meta.env.VITE_PRECIOS_LOCALES === "1") enSuMoneda = (await moneda)?.enUnaVentana() ?? null;
    let vendido = aTiempo;
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deMisDolares) {
      // Vuelve con lo que había elegido: se lo espera. Si no, lo demás ya se puede usar.
      const loEspera = cantidadConDolares !== null;
      const sabe = loEspera ? await deMisDolares : await yaSeSabe;
      misDolaresEnCamino = sabe === null || sabe === undefined;
      if (sabe) misDolares = loQueDijo(sabe);
      if (loEspera && misDolares) vendido ??= sabe?.[1] ?? null;
    }
    if (listo) return;
    leido = { regalo, oferta: vendido?.[0] ?? null, acceso: vendido?.[1] ?? null, prueba: f.puedePrueba(), ...(misDolares ? { misDolares } : {}) };
    // Vuelve de cargar con lo que había elegido: esa forma viene elegida, también si hay un regalo.
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && cantidadConDolares !== null) elegida = "mis-dolares";
    enCamino = f.venta && vendido === null;
    pintar();
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deMisDolares && misDolaresEnCamino)
      void deMisDolares.then((dijo) => {
        if (listo || !leido) return;
        misDolaresEnCamino = false;
        const [mis, vende] = [loQueDijo(dijo), dijo[1]];
        // Se prende en su lugar. La elegida y lo demás quedan como la persona los está viendo.
        leido = { ...leido, misDolares: mis, ventaConDolares: vende };
        pintar();
      });
    if (!enCamino) return;
    // Llegó tarde: la fila queda como está, y Pagar sigue a la ventana de los paquetes. Se va si dice que no hay acceso,
    // o si el servidor contestó que no vende (en pausa). Si no contestó, se queda.
    const [oferta, acceso] = await venta;
    if (listo) return;
    if (acceso === true && (oferta === null || oferta.paquetes.length > 0)) return;
    enCamino = false;
    pintar();
  })();
  return promesa;
}
