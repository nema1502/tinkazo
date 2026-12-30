/**
 * La ventana de Comprobar yo: tres renglones que cualquiera entiende, y una sola acción. Baja con el toque, así que quien no
 * comprueba no la paga. Vive en el cuerpo de la página y no dentro de la pantalla: aunque la pantalla se repinte sola mientras
 * se lee, la respuesta queda donde está.
 *
 * No aparece nunca sola. Si algo no se pudo leer lo dice así, sin poner en duda el resultado, y deja probar de nuevo.
 */

// La hoja viaja adentro del módulo: una que se pide aparte y no llega deja la ventana sin sus estilos hasta recargar.
import hoja from "./comprobar-panel.css?inline";
import type { Lang } from "../idioma";
import { cerrarAlTocarElFondo, frenarElSegundoToque } from "../ui/fondo";
import { dejarElegido } from "../ui/copiar-texto";
import { mandarTexto } from "../ui/mandar";
import { comprobar, SIN_DATOS, SIN_LEER, type Consulta, type Dictamen, type Renglon } from "./comprobar";
import { TEXTOS_COMPROBAR, type ClaveDeComprobar } from "./textos-comprobar";

/** Lo más que se espera una respuesta desde el toque. Pasado esto se dice que no se pudo, y se puede probar de nuevo. */
export const RESPUESTA_MS = 16_000;
/** Con el premio guardado se baja además la librería de Stellar y se lee la transacción del sello. */
export const CON_PREMIO_MS = 25_000;

export interface ParaComprobar {
  idioma: Lang;
  /** Se arma en cada intento, con lo último que sabe la página. Null si todavía no alcanza para comprobar. */
  consulta: () => Omit<Consulta, "signal"> | null;
  /**
   * Cómo se la reconoce en la lista: por su cuenta, por su nombre, sin nombres a la vista, o porque todavía no dijo quién es.
   * `ya-salio`: ganó en un sorteo anterior y en esta lista no está. Se comprueban la lista y el resultado, sin nada que reclamar.
   */
  quien: "cuenta" | "nombre" | "anonima" | "sin-decir" | "ya-salio";
  /** Quien no dijo quién es se busca con esto, si en este momento hay dónde. Se pregunta al dar la respuesta. */
  buscarme?: (() => (() => void) | null) | undefined;
  /** El comprobante completo, para quien quiere ver todo. */
  detalles: string | null;
  /** El dibujo de la persona. Sin esto, el que ya está parado en la pantalla, si hay. */
  figura?: (() => Element | null | Promise<Element | null>) | undefined;
  /** Para las pruebas. */
  comprobar?: (c: Consulta) => Promise<Dictamen>;
}

const ICONOS: Record<Renglon | "leyendo", string> = {
  si: "M5 12.5l4.6 4.6L19 7.6",
  no: "M7 7l10 10M17 7L7 17",
  "no-se-supo": "M9 9.4a3 3 0 1 1 4.4 2.6c-.9.5-1.4 1-1.4 2M12 17.4v.1",
  leyendo: "M12 4a8 8 0 1 1-8 8",
};

const crear = <K extends keyof HTMLElementTagNameMap>(que: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(que);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
};

function icono(cual: Renglon | "leyendo"): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", ICONOS[cual]);
  s.append(p);
  return s;
}

/**
 * Una copia de la persona que la pantalla ya muestra: la imagen de su muñeco, y si está por cambiar la última (`cara/cara.ts`). Si todavía se
 * ve su silueta, la ventana va sin ella. Las pantallas que ya pasaron quedan escondidas en la página con su persona adentro: esas no cuentan.
 */
function retrato(): HTMLCanvasElement | null {
  const suyo = [...document.querySelectorAll<HTMLImageElement>(".cara-yo img")].filter((c) => !c.closest("[hidden]")).pop();
  if (!suyo?.naturalWidth || !suyo.naturalHeight) return null;
  const copia = crear("canvas");
  copia.width = suyo.naturalWidth;
  copia.height = suyo.naturalHeight;
  const pincel = copia.getContext("2d");
  pincel?.drawImage(suyo, 0, 0);
  return pincel ? copia : null;
}

/** Abre la ventana y empieza a leer. Devuelve cómo cerrarla. */
export function abrirPanel(para: ParaComprobar, volverA: HTMLElement): () => void {
  const x = (clave: ClaveDeComprobar, datos: Record<string, string> = {}): string =>
    Object.entries(datos).reduce((s, [k, v]) => s.replace(`{${k}}`, () => v), TEXTOS_COMPROBAR[para.idioma][clave] as string);
  const cantidad = (n: number): string => n.toLocaleString(para.idioma === "es" ? "es-BO" : "en-US");

  const ventana = crear("dialog", "cyo");
  ventana.tabIndex = -1;
  ventana.setAttribute("aria-labelledby", "cyo-t");
  const caja = crear("div", "cyo-caja");
  ventana.append(crear("style", "", hoja));
  // Todo lo que cambia va en una región que se lee sola: el resultado se escucha sin buscarlo.
  const voz = crear("div", "cyo-voz");
  voz.setAttribute("role", "status");
  voz.setAttribute("aria-atomic", "true");
  const titulo = crear("h2", "cyo-t");
  titulo.id = "cyo-t";
  const linea = crear("p", "cyo-b");
  const lista = crear("ol", "cyo-lista");
  voz.append(titulo, linea, lista);
  const acciones = crear("div", "cyo-acc");
  const dibujo = para.figura ? para.figura() : retrato();
  if (dibujo) {
    const marco = crear("div", "cyo-figura");
    marco.setAttribute("aria-hidden", "true");
    caja.append(marco);
    // Es un adorno: si no baja, la ventana dice lo mismo sin él.
    void Promise.resolve(dibujo).then((d) => (d ? marco.append(d) : marco.remove()), () => marco.remove());
  }
  caja.append(voz, acciones);
  ventana.append(caja);

  let abierta = true;
  let intento: AbortController | null = null;
  /** El número del sorteo que se comprobó, para que quien organiza sepa de cuál se le habla. */
  let sorteo: string | undefined;

  const cerrar = (): void => {
    if (!abierta) return;
    abierta = false;
    intento?.abort();
    if (ventana.open && typeof ventana.close === "function") ventana.close();
    ventana.remove();
    document.removeEventListener("keydown", conEscape);
    // La pantalla pudo repintarse: el botón de ahora es otro.
    const boton = volverA.isConnected ? volverA : document.querySelector<HTMLElement>("[data-comprobar]");
    boton?.focus({ preventScroll: true });
  };
  const conEscape = (e: KeyboardEvent): void => {
    if (e.key === "Escape") cerrar();
  };
  ventana.addEventListener("cancel", (e) => {
    e.preventDefault();
    cerrar();
  });
  cerrarAlTocarElFondo(ventana, cerrar);
  const cambianLosBotones = frenarElSegundoToque(acciones);

  const boton = (texto: string, clase: string, alTocar: () => void): HTMLButtonElement => {
    const b = crear("button", clase, texto);
    b.type = "button";
    b.addEventListener("click", alTocar);
    return b;
  };
  const ponerAcciones = (...botones: (HTMLElement | null)[]): void => {
    acciones.replaceChildren(...botones.filter((b): b is HTMLElement => b !== null));
    // El botón que se tocó ya no está: el foco no se pierde en la página de atrás.
    if (!ventana.contains(document.activeElement)) ventana.focus({ preventScroll: true });
  };
  const detalles = (clase = "cyo-otro"): HTMLElement | null => {
    if (!para.detalles) return null;
    const a = crear("a", clase, x("detalles"));
    a.href = para.detalles;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };
  const elCerrar = (): HTMLButtonElement => boton(x("cerrar"), "cyo-otro", cerrar);

  const tiempo = (s: number): string => {
    if (s < 120) return x("segundos", { n: cantidad(s) });
    if (s < 7_200) return x("minutos", { n: cantidad(Math.round(s / 60)) });
    if (s < 172_800) return x("horas", { n: cantidad(Math.round(s / 3_600)) });
    return x("dias", { n: cantidad(Math.round(s / 86_400)) });
  };
  const avisar = async (mensaje: string): Promise<void> => {
    const como = await mandarTexto(mensaje);
    // Donde no se puede mandar queda copiado, y si tampoco, el mensaje a la vista.
    if (!abierta || (como !== "copy" && como !== null)) return;
    linea.textContent = como === "copy" ? x("copiado") : mensaje;
    linea.hidden = false;
  };
  /** Este navegador no abre el comprobante, y otro sí: se manda entero, que es lo que hay que abrir allá. */
  const mandarEnlace = async (enlace: string): Promise<void> => {
    const como = await mandarTexto(enlace);
    if (!abierta || (como !== "copy" && como !== null)) return;
    if (como === "copy") linea.textContent = x("enlaceCopiado");
    // Puede ser largo: queda en un renglón, ya elegido para copiarlo a mano, y al volver a tocar no se repite.
    else if (!caja.querySelector("input")) dejarElegido(enlace, x("mandar"), voz);
  };
  const conPersona = para.quien === "cuenta" || para.quien === "nombre";
  const poner = (d: Dictamen | null): void => {
    const buscarme = para.quien === "sin-decir" ? (para.buscarme?.() ?? null) : null;
    const [sello, quien, resultado] = d?.renglones ?? SIN_LEER.renglones;
    const deQuien = para.quien === "cuenta" ? "cuenta" : para.quien === "nombre" ? "nombre" : "lista";
    const fuera = d?.estado === "fuera" || (d !== null && d.personas > 0 && quien === "no-se-supo" && conPersona);
    const segunda: ClaveDeComprobar = quien === "si" ? `${deQuien}Si`
      : quien === "no" ? "listaNo"
      : fuera && deQuien !== "lista" ? `${deQuien}Fuera` : `${deQuien}Duda`;
    const suDetalle = quien !== "si" || !d ? ""
      : d.lugar !== null ? x("lugar", { n: cantidad(d.lugar), total: cantidad(d.personas) })
      : conPersona ? "" : x(para.quien === "ya-salio" ? "yaSalio" : para.quien === "anonima" ? "anonimas" : buscarme ? "buscate" : "personas", { n: cantidad(d.personas) });
    const puesto = d?.puesto && resultado === "si" ? x(d.puesto.suplente ? "suplente" : d.puesto.n === 1 ? "primero" : "puesto", { n: cantidad(d.puesto.n) }) : "";
    const renglon = (cual: Renglon, clave: ClaveDeComprobar, detalle: string): HTMLLIElement => {
      const li = crear("li");
      li.dataset.r = d ? cual : "leyendo";
      const texto = crear("span", "cyo-que", x(clave));
      if (detalle) texto.append(" ", crear("small", "", detalle));
      li.append(icono(d ? cual : "leyendo"), texto);
      return li;
    };
    const de = (r: Renglon, que: "sello" | "resultado"): ClaveDeComprobar => (r === "si" ? `${que}Si` : r === "no" ? `${que}No` : `${que}Duda`);
    lista.replaceChildren(
      renglon(sello, de(sello, "sello"), d && d.segundos !== null ? x("despues", { t: tiempo(d.segundos) }) : ""),
      renglon(quien, segunda, suDetalle),
      renglon(resultado, de(resultado, "resultado"), puesto),
    );
    const estado = d?.estado ?? "leyendo";
    ventana.dataset.estado = estado;
    const clave = estado === "sin-leer" ? "sinLeer" : estado;
    titulo.textContent = x(clave);
    // Ninguna de las tres se pudo leer y aun así no coincide: el registro es de otro programa.
    const ajeno = estado === "distinto" && !d?.renglones.includes("no");
    // Quien eligió su nombre lo eligió de una lista de esta noche. Pudo salir con el celular bloqueado, y este aparato no se enteró.
    const quizasSalio = estado === "fuera" && para.quien === "nombre";
    // No fue el internet: con el comprobante a mano se manda ahí, que mira más. Probar de nuevo casi siempre daría lo mismo,
    // menos si el registro va atrasado.
    const porDatos = estado === "sin-leer" && d?.porDatos;
    const suPagina = porDatos ? detalles("primary") : null;
    if (d?.viejo && para.detalles) {
      const enlace = new URL(para.detalles, location.href).href;
      linea.textContent = x("viejoB");
      linea.hidden = false;
      return ponerAcciones(boton(x("mandar"), "primary", () => void mandarEnlace(enlace)), elCerrar());
    }
    linea.textContent = clave === "bien" ? "" : x(ajeno ? "ajenoB" : quizasSalio ? "fueraNombreB" : suPagina ? "sinDatosB" : porDatos ? "pendienteB" : `${clave}B`);
    linea.hidden = clave === "bien";
    const denuevo = (clase: string): HTMLButtonElement => boton(x("denuevo"), clase, () => {
      cambianLosBotones();
      void leer();
    });
    if (suPagina) return ponerAcciones(suPagina, d?.atrasado ? denuevo("cyo-otro") : null, elCerrar());
    switch (estado) {
      case "leyendo": return ponerAcciones(elCerrar());
      case "bien": return ponerAcciones(boton(x("listo"), "primary", cerrar), buscarme && boton(x("buscarme"), "cyo-otro", () => {
        cerrar();
        buscarme();
      }), detalles());
      case "pendiente":
      case "sin-leer": return ponerAcciones(denuevo("primary"), detalles(), elCerrar());
      default: {
        // La dirección de esta página, que es la del evento y es corta. El comprobante lleva la lista entera adentro: en un chat son
        // miles de letras.
        const mensaje = x(estado === "fuera" ? "fueraMsg" : ajeno ? "ajenoMsg" : "avisarMsg", {
          sorteo: sorteo ? x("esElSorteo", { n: sorteo }) : "", enlace: location.href,
        });
        const elAvisar = (clase: string): HTMLButtonElement => boton(x("avisar"), clase, () => void avisar(mensaje));
        if (quizasSalio) return ponerAcciones(boton(x("listo"), "primary", cerrar), elAvisar("cyo-otro"), detalles());
        return ponerAcciones(elAvisar("primary"), detalles(), elCerrar());
      }
    }
  };

  async function leer(): Promise<void> {
    const este = new AbortController();
    intento = este;
    poner(null);
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const consulta = para.consulta();
    sorteo = consulta?.sorteo;
    const d = await Promise.race([
      consulta ? (para.comprobar ?? comprobar)({ ...consulta, signal: este.signal }).catch(() => SIN_LEER) : SIN_DATOS,
      new Promise<Dictamen>((listo) => {
        reloj = setTimeout(() => {
          este.abort();
          listo(SIN_LEER);
        }, consulta?.promo ? CON_PREMIO_MS : RESPUESTA_MS);
      }),
    ]);
    clearTimeout(reloj);
    // Llegó después de cerrar, o ya hay otro intento: no toca nada.
    if (abierta && intento === este) poner(d);
  }

  document.body.append(ventana);
  if (typeof ventana.showModal === "function") ventana.showModal();
  else {
    // Los teléfonos viejos no traen la ventana del navegador: se ve igual, y se cierra igual.
    ventana.setAttribute("open", "");
    ventana.setAttribute("role", "dialog");
    ventana.setAttribute("aria-modal", "true");
    document.addEventListener("keydown", conEscape);
  }
  ventana.focus({ preventScroll: true });
  void leer();
  return cerrar;
}
