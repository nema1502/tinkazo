/**
 * La parte del aparato en el armazón de la cuenta (paquete F, decisión 18): el mismo marco que «Dejá tu cuenta lista»
 * (`src/ui/cuenta-lista.ts`, las clases `cl-*` y su CSS de `styles.css`), a pantalla completa, con su barra (la marca, el
 * modo y el idioma), el cuerpo (título, línea y notas) y el pie (la línea de estado, la acción principal, una de texto y
 * Volver, y las salidas Pasar a Prueba y Cerrar sesión). No usa la máquina de estados de ese paso: pinta la vista pura de
 * `vista.ts`, y lo que hace cada botón lo decide quien la abre (`alAccion`).
 *
 * El botón principal y la acción de texto avisan su toque dentro del mismo clic, sin esperar nada: así el que prepara el
 * aparato o sella puede pedir la passkey en ese mismo gesto. Un toque que no hizo la persona (un clic simulado) no cuenta.
 *
 * Marca para quien opera y para el auditor: `data-pantalla` (P0a, P0, P2, P2b, P3, huerfana o el fallo) y `data-sello` (lo
 * que se dice de la lista en un fallo). Nada de eso se lee en pantalla.
 */
import { avisarError } from "../errores/aviso";
import { ponerIconoDeAbrir } from "../ui/abrir-afuera";
import { chooseLang, getLang, onLangChange, t } from "../i18n";
import type { Proposito } from "./contrato-portero";
import type { TipoDeAparato } from "./dispositivo";
import { CODIGO_DEL_FALLO } from "./fallos";
import type { LugaresDeP0a, P0aMontada } from "./p0a";
import { CODIGO_DEL_AVISO, vistaDe, type Accion, type Pantalla, type Vista } from "./vista";
import { bajarLoDelPiloto, loDelPiloto } from "./piloto-bajado";

const LLAMA =
  '<svg viewBox="-1 -3 24 28" aria-hidden="true"><rect x="2" y="11" width="16" height="7"/><rect x="15" y="3" width="4" height="10"/><rect x="14" y="0" width="8" height="4"/><rect x="20" y="-2" width="2" height="3"/><rect x="3" y="18" width="2.5" height="6"/><rect x="8" y="18" width="2.5" height="6"/><rect x="12.5" y="18" width="2.5" height="6"/><rect x="16" y="18" width="2.5" height="6"/><rect x="0" y="9" width="3" height="4"/></svg>';
const FOCO = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** La pantalla en la que el pie va pegado al contenido (la misma condición que en `src/styles.css`). */
const ANCHA = "(min-width: 760px) and (min-height: 481px)";

/** Las salidas del pie, las mismas del paso de la cuenta. */
export interface SalidasDeLaPantalla {
  /** Pasar a Prueba (recarga la página). Sin esto, o si no se puede ahora, no se muestra. */
  pasarAPrueba?: () => boolean;
  puedePasarAPrueba?: () => boolean;
  cerrarSesion: () => void | Promise<void>;
}

export interface OpcionesDeLaPantalla {
  aparato: TipoDeAparato;
  /** El modo de la página para la insignia de la barra: Oficial o Modo prueba. */
  modo: "main" | "test";
  salidas: SalidasDeLaPantalla;
  /** Arma P0a (el botón de Google) en los lugares del armazón, con su propósito. */
  montarGoogle: (lugares: LugaresDeP0a, proposito: Proposito, sinCabeza: boolean) => P0aMontada;
  /** El toque en la principal o en la acción de texto, dentro del clic. */
  alAccion: (accion: Accion, evento: MouseEvent) => void;
  /** Volver (y Escape): la persona vuelve a su lista. */
  alVolver: () => void;
  /** A dónde vuelve el foco al cerrar. */
  volverA?: HTMLElement | null;
  /** Si el clic lo hizo la persona. Por defecto, `isTrusted`. */
  confiar?: (evento: Event) => boolean;
  /**
   * Con el piloto de la cuenta (#662): las ofertas (A4 a A7) van sin Volver, sin Pasar a Prueba y sin Cerrar sesión, con la llama y
   * el ícono de la llave de acceso (`pantalla-cuenta.ts`). Escape hace lo de Ahora no, y mientras guarda, la x de la barra y Escape
   * solo esconden (`alEsconder`). Sin esto, como siempre.
   */
  piloto?: boolean;
  /** La x de Guardando tu llave (y Escape mientras guarda), con el piloto: quien abrió la pantalla la esconde. */
  alEsconder?: () => void;
  /** Si Sellar de otra forma lleva a la cuenta del proveedor: la pantalla lo dice en una línea, con su nombre (#694). */
  otraFormaConElProveedor?: () => boolean;
}

export interface PantallaMontada {
  readonly raiz: HTMLElement;
  /** La pantalla que se ve. */
  readonly actual: Pantalla;
  pintar(p: Pantalla): void;
  /**
   * Con el botón de Google a la vista, lo arma otra vez con otro desafío (un token por desafío: después de entregar uno, P0a lo
   * saca). Para cuando el token que dio no sirvió y la pantalla sigue siendo la misma.
   */
  otraVezGoogle(): void;
  cerrar(): void;
  readonly abierta: boolean;
  /**
   * Con el piloto de la cuenta (#662): la esconde sin cerrarla. Lo que corre sigue, y lo de atrás vuelve a poder tocarse. `mostrar` la
   * vuelve a poner como estaba.
   */
  esconder(): void;
  mostrar(): void;
  readonly escondida: boolean;
}

/** El código de una pantalla que dice que algo no salió, si lleva uno. */
function codigoDe(p: Pantalla): string | undefined {
  if (p.p === "fallo") return CODIGO_DEL_FALLO[p.fallo];
  if (p.p !== "buscar" && p.p !== "ya-no-usa") return undefined;
  return p.fase === "sin-conexion" ? CODIGO_DEL_FALLO.F3 : p.fase === "ayuda" ? CODIGO_DEL_FALLO.ayuda : undefined;
}

/** La que está abierta, si hay una: nunca dos a la vez. */
let abiertaAhora: PantallaMontada | null = null;
/**
 * Con otro idioma se vuelve a pintar la que está abierta. Un solo oyente para todas, puesto al abrir la primera: `onLangChange` no
 * tiene cómo sacarlo, y uno por pantalla dejaba viva cada una después de cerrarla.
 */
let oyendoElIdioma = false;
function oirElIdioma(): void {
  if (oyendoElIdioma) return;
  oyendoElIdioma = true;
  onLangChange(() => abiertaAhora?.pintar(abiertaAhora.actual));
}
export const pantallaAbierta = (): PantallaMontada | null => abiertaAhora;

/** Abre la parte del aparato en `inicial`. Si ya había una abierta, la cierra antes. */
export function abrirPantalla(inicial: Pantalla, o: OpcionesDeLaPantalla): PantallaMontada {
  abiertaAhora?.cerrar();
  const doc = document;
  const confiar = o.confiar ?? ((e: Event) => e.isTrusted);
  const raiz = doc.createElement("div");
  raiz.className = "cuenta-lista ll-aparato";
  raiz.setAttribute("role", "dialog");
  raiz.setAttribute("aria-modal", "true");
  raiz.setAttribute("aria-labelledby", "ll-titulo");
  raiz.setAttribute("aria-describedby", "ll-bajada");
  raiz.innerHTML =
    `<div class="cl-barra"><span class="cl-marca">${LLAMA}<span class="cl-nombre">TINKAZO</span></span>` +
    `<span class="netbadge ${o.modo} cl-modo"></span>` +
    `<span class="cl-idiomas"><button type="button" class="cl-idioma" data-lang="es" lang="es">ES</button><button type="button" class="cl-idioma" data-lang="en" lang="en">EN</button></span>` +
    (o.piloto ? `<button type="button" class="ll-esconder" hidden><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : "") +
    `</div>` +
    `<div class="cl-cuerpo"><div class="cl-contenido"><div class="cl-cabeza ll-cabeza-propia">` +
    `<h2 id="ll-titulo" class="cl-titulo" tabindex="-1"></h2><p id="ll-bajada" class="cl-bajada"></p></div>` +
    `<div class="cl-pasos"></div><div class="cl-notas"></div></div></div>` +
    `<div class="cl-pie"><div class="cl-pie-dentro"><div class="cl-salidas"><div class="cl-salida-prueba">` +
    `<button type="button" class="cl-texto cl-salida" data-salida="pasar-a-prueba"></button></div>` +
    `<button type="button" class="cl-texto cl-salida" data-salida="cerrar-sesion"></button></div>` +
    `<div class="cl-accion"><p class="cl-estado" role="status" aria-live="polite"></p><div class="ll-lugar-google"></div>` +
    `<button type="button" class="cl-principal"></button><button type="button" class="cl-texto ll-secundario"></button>` +
    `<button type="button" class="cl-texto cl-volver"></button></div></div></div>`;
  const $ = <T extends HTMLElement>(sel: string): T => raiz.querySelector(sel) as T;
  const cabeza = $<HTMLDivElement>(".ll-cabeza-propia");
  const titulo = $<HTMLHeadingElement>(".cl-titulo");
  const bajada = $<HTMLParagraphElement>(".cl-bajada");
  const pasos = $<HTMLDivElement>(".cl-pasos");
  const notas = $<HTMLDivElement>(".cl-notas");
  const contenido = $<HTMLDivElement>(".cl-contenido");
  const pie = $<HTMLDivElement>(".cl-pie-dentro");
  const salidasFila = $<HTMLDivElement>(".cl-salidas");
  const aPrueba = $<HTMLButtonElement>('[data-salida="pasar-a-prueba"]');
  const cerrarSes = $<HTMLButtonElement>('[data-salida="cerrar-sesion"]');
  const estado = $<HTMLParagraphElement>(".cl-estado");
  // La línea de estado puede traer un enlace entero (F2a, para copiarlo a mano): que se parta donde haga falta.
  estado.style.overflowWrap = "anywhere";
  const lugarGoogle = $<HTMLDivElement>(".ll-lugar-google");
  const principal = $<HTMLButtonElement>(".cl-principal");
  const secundario = $<HTMLButtonElement>(".ll-secundario");
  // Como Volver: al medio, debajo de la principal (sin tocar la hoja de estilos del sitio).
  secundario.style.alignSelf = "center";
  const volver = $<HTMLButtonElement>(".cl-volver");
  // La x de Guardando tu llave, solo con el piloto (#662).
  const esconderBoton: HTMLButtonElement | null = raiz.querySelector(".ll-esconder");
  const accionDelPie = $<HTMLDivElement>(".cl-accion");

  let actual = inicial;
  let vista: Vista | null = null;
  let cerrada = false;
  /** Con el piloto, escondida mientras guarda la llave: sigue abierta, sin tapar nada. */
  let escondida = false;
  /** P0a armada, con su propósito y si va sin cabeza: se vuelve a armar solo si cambia. */
  let google: { p0a: P0aMontada; proposito: Proposito; sinCabeza: boolean } | null = null;
  const inertes: HTMLElement[] = [];
  const idioma = (): "es" | "en" => (getLang() === "en" ? "en" : "es");

  function sacarGoogle(): void {
    google?.p0a.sacar();
    google = null;
  }

  /** El pie con las salidas abajo en una pantalla baja, y las notas arriba de la principal en una ancha (como el paso). */
  function ubicarPiezas(): void {
    const mira = (q: string): boolean => typeof matchMedia === "function" && matchMedia(q).matches;
    const bajo = mira("(max-height: 480px)");
    const donde = bajo ? contenido : pie;
    if (salidasFila.parentElement !== donde) {
      if (bajo) contenido.append(salidasFila);
      else pie.insertBefore(salidasFila, accionDelPie);
    }
    const ancha = mira(ANCHA);
    if (ancha && notas.parentElement !== pie) pie.prepend(notas);
    if (!ancha && notas.parentElement !== contenido) pasos.after(notas);
  }

  function pintarBoton(b: HTMLButtonElement, datos: Vista["principal"]): void {
    b.hidden = datos === null;
    if (!datos) {
      delete b.dataset.accion;
      return;
    }
    b.dataset.accion = datos.accion;
    b.textContent = datos.texto;
    // Abrir en el navegador lleva su icono, como en todos los lugares donde aparece.
    if (datos.accion === "abrir-afuera") ponerIconoDeAbrir(b);
    b.disabled = datos.apagado === true;
    if (datos.ocupado) b.setAttribute("aria-busy", "true");
    else b.removeAttribute("aria-busy");
  }

  function pintar(p: Pantalla): void {
    if (cerrada) return;
    const deNuevo = vista !== null && actual === p;
    actual = p;
    const v = vistaDe(p, idioma(), o.aparato, o.piloto === true);
    const habiaFoco = raiz.contains(doc.activeElement) ? doc.activeElement : null;
    const cambioDePantalla = vista?.pantalla !== v.pantalla;
    vista = v;
    raiz.dataset.pantalla = v.pantalla;
    if (v.lista) raiz.dataset.sello = v.lista;
    else delete raiz.dataset.sello;
    $<HTMLSpanElement>(".cl-modo").textContent = t(o.modo === "main" ? "netMain" : "netTest");
    for (const b of raiz.querySelectorAll<HTMLButtonElement>(".cl-idioma")) b.setAttribute("aria-pressed", String(b.dataset.lang === idioma()));
    // El título: el de la vista, o el de P0a cuando la pantalla es la de Google sin título propio.
    cabeza.hidden = v.titulo === null;
    titulo.textContent = v.titulo ?? "";
    // La primera línea va debajo del título; las demás, como notas.
    bajada.textContent = v.lineas[0] ?? "";
    bajada.hidden = !v.lineas[0];
    // El código de lo que falló, junto a su línea. Volver a pintar la misma pantalla (otro idioma) no lo avisa otra vez.
    const codigo = deNuevo ? undefined : codigoDe(p);
    if (codigo) avisarError(codigo, "sellar", undefined, bajada);
    notas.replaceChildren(
      ...v.lineas.slice(1).map((l) => {
        const n = doc.createElement("p");
        n.className = "cl-nota";
        n.textContent = l;
        return n;
      }),
    );
    // Con el piloto, Sellar de otra forma abre la ventana de Google del proveedor, con otro dominio (#694): lo dice antes del toque, con su
    // nombre, con la misma línea que la ventana de la otra forma de sellar. Sin el piloto, como siempre.
    if (o.piloto === true && (v.principal?.accion === "otra-forma" || v.secundario?.accion === "otra-forma") && o.otraFormaConElProveedor?.()) {
      const n = doc.createElement("p");
      n.className = "cl-nota ll-con-el-proveedor";
      n.textContent = t("conLaCuentaDelProveedor");
      notas.append(n);
    }
    // P0a: su cabeza (si la vista no trae título), su nota y su error en los pasos, y su botón en el pie.
    if (v.google) {
      const sinCabeza = v.titulo !== null;
      if (!google || google.proposito !== v.google || google.sinCabeza !== sinCabeza) {
        sacarGoogle();
        google = { p0a: o.montarGoogle({ contenido: pasos, accion: lugarGoogle }, v.google, sinCabeza), proposito: v.google, sinCabeza };
      } else google.p0a.repintar();
      // Con P0a, la principal es el botón de Google: el de la casa no se ve.
      raiz.dataset.principal = "google";
    } else {
      sacarGoogle();
      pasos.replaceChildren();
      delete raiz.dataset.principal;
    }
    lugarGoogle.hidden = !v.google;
    pintarBoton(principal, v.principal);
    pintarBoton(secundario, v.secundario);
    estado.textContent = v.estado ?? "";
    // Los sorteos gratis que no se pudieron dar llevan su código junto a la línea de estado.
    const codigoDelEstado = !deNuevo && p.p === "fallo" && p.fallo === "F8" && p.regalo === "error" ? CODIGO_DEL_AVISO.error : undefined;
    if (codigoDelEstado) avisarError(codigoDelEstado, "sellar", undefined, estado);
    volver.textContent = t("clVolver");
    // Una sola salida: si la principal ya es Volver a la lista, o la de texto es Ahora no que solo cierra, el Volver de texto haría lo
    // mismo y no se muestra.
    volver.hidden = v.principal?.accion === "volver-a-la-lista" || v.secundario?.accion === "cerrar";
    const conPrueba = !!o.salidas.pasarAPrueba && (o.salidas.puedePasarAPrueba?.() ?? true);
    aPrueba.hidden = !conPrueba;
    aPrueba.textContent = t("modeSwitchToTest");
    cerrarSes.textContent = t("acctSignOut");
    // Con el piloto, las ofertas van sin salidas de más: Ahora no es su Volver. Mientras guarda (también si tarda, si otra pestaña la
    // guarda o mientras se revisa lo último), la x que esconde: ninguna de esas pantallas queda sin salida.
    // Lo del piloto baja aparte (`piloto-bajado.ts`): sin él todavía, la pantalla sale como siempre y se vuelve a pintar al llegar.
    const pz = loDelPiloto();
    const oferta = pz?.adornarConElPiloto(raiz, contenido, principal, p, o.piloto === true) ?? false;
    if (oferta) {
      volver.hidden = true;
      aPrueba.hidden = true;
      cerrarSes.hidden = true;
    } else cerrarSes.hidden = false;
    if (esconderBoton) {
      esconderBoton.hidden = !(oferta && (p.p === "P2" || (p.p === "P3" && p.revision === "revisando")) && o.alEsconder);
      if (pz) esconderBoton.setAttribute("aria-label", pz.textoDeLaLlaveCuenta("lcCerrar", idioma()));
    }
    ubicarPiezas();
    // El foco: al cambiar de pantalla, el título (o la principal, si no hay título que leer). Si el foco estaba en un botón que
    // sigue a la vista, se queda.
    if (!escondida && (cambioDePantalla || !habiaFoco || !(habiaFoco as HTMLElement).isConnected || (habiaFoco as HTMLElement).closest("[hidden]"))) {
      const destino = v.titulo !== null ? titulo : (google?.p0a.titulo ?? (principal.hidden ? titulo : principal));
      // Otra pantalla con el foco ya en su título (Guardando y después Listo): el título cambió y el foco tiene que volver a llegar, o
      // el lector de pantalla no lo anuncia.
      if (cambioDePantalla && doc.activeElement === destino) destino.blur();
      destino.focus({ preventScroll: true });
    }
  }

  const tocar = (b: HTMLButtonElement) => (ev: MouseEvent) => {
    if (!confiar(ev) || b.disabled || cerrada) return;
    const accion = b.dataset.accion as Accion | undefined;
    if (accion) o.alAccion(accion, ev);
  };
  principal.addEventListener("click", tocar(principal));
  secundario.addEventListener("click", tocar(secundario));
  volver.addEventListener("click", (ev) => {
    if (confiar(ev)) o.alVolver();
  });
  esconderBoton?.addEventListener("click", (ev) => {
    if (confiar(ev) && !cerrada) o.alEsconder?.();
  });
  aPrueba.addEventListener("click", (ev) => {
    if (!confiar(ev) || !o.salidas.pasarAPrueba) return;
    if (o.salidas.puedePasarAPrueba?.() ?? true) o.salidas.pasarAPrueba();
  });
  cerrarSes.addEventListener("click", (ev) => {
    if (!confiar(ev)) return;
    montada.cerrar();
    void Promise.resolve(o.salidas.cerrarSesion()).catch(() => undefined);
  });
  for (const b of raiz.querySelectorAll<HTMLButtonElement>(".cl-idioma")) {
    b.addEventListener("click", () => {
      const l = b.dataset.lang;
      if (l === "es" || l === "en") chooseLang(l);
      pintar(actual);
    });
  }

  const alTeclear = (ev: KeyboardEvent): void => {
    if (cerrada || escondida) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      // Con el piloto, en una oferta Escape hace lo de Ahora no (o lo de la x mientras guarda). En Listo cierra por el camino de Armar
      // mi sorteo, también cuando la principal sella: así la página se entera y la tecla dice lo que sigue.
      if (raiz.classList.contains("ll-cuenta") && vista) {
        if (vista.secundario?.accion === "ahora-no") return o.alAccion("ahora-no", ev as unknown as MouseEvent);
        if (esconderBoton && !esconderBoton.hidden) return o.alEsconder?.();
        const listo = actual.p === "P3" && actual.revision === "listo";
        if (vista.principal?.accion === "armar" || (listo && vista.principal?.accion === "sellar")) return o.alAccion("armar", ev as unknown as MouseEvent);
      }
      o.alVolver();
      return;
    }
    if (ev.key !== "Tab") return;
    const items = [...raiz.querySelectorAll<HTMLElement>(FOCO)].filter((el) => !el.closest("[hidden]"));
    const primero = items[0];
    const ultimo = items[items.length - 1];
    if (!primero || !ultimo) return;
    const en = doc.activeElement;
    if (!(en instanceof Node) || !raiz.contains(en)) {
      ev.preventDefault();
      (ev.shiftKey ? ultimo : primero).focus();
    } else if (ev.shiftKey && en === primero) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && en === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  };
  const alRedimensionar = (): void => ubicarPiezas();
  oirElIdioma();

  /** Lo de atrás no existe mientras la pantalla está a la vista. */
  function inertizar(): void {
    for (const el of [...doc.body.children]) {
      if (el instanceof HTMLElement && el !== raiz && !el.inert && !el.hasAttribute("inert")) {
        el.inert = true;
        el.setAttribute("inert", "");
        inertes.push(el);
      }
    }
    doc.documentElement.classList.add("con-cuenta-lista");
  }
  function soltarLoDeAtras(): void {
    for (const el of inertes.splice(0)) {
      el.inert = false;
      el.removeAttribute("inert");
    }
    doc.documentElement.classList.remove("con-cuenta-lista");
  }

  const montada: PantallaMontada = {
    raiz,
    get actual() {
      return actual;
    },
    get abierta() {
      return !cerrada;
    },
    get escondida() {
      return escondida;
    },
    esconder: () => {
      if (cerrada || escondida) return;
      escondida = true;
      raiz.hidden = true;
      soltarLoDeAtras();
      const destino = o.volverA;
      if (destino && destino.isConnected) destino.focus({ preventScroll: true });
    },
    mostrar: () => {
      if (cerrada || !escondida) return;
      escondida = false;
      raiz.hidden = false;
      inertizar();
      titulo.focus({ preventScroll: true });
    },
    pintar,
    otraVezGoogle: () => {
      if (!cerrada) google?.p0a.reintentar();
    },
    cerrar: () => {
      if (cerrada) return;
      cerrada = true;
      // Escondida, la persona sigue en la página (por ejemplo, escribiendo la lista): el foco se mueve solo si estaba en esta pantalla o
      // en ningún lado. Así un espacio entre nombre y apellido nunca aprieta la tecla de Sellar.
      const foco = doc.activeElement;
      const moverElFoco = !escondida || !foco || foco === doc.body || raiz.contains(foco);
      sacarGoogle();
      doc.removeEventListener("keydown", alTeclear, true);
      window.removeEventListener("resize", alRedimensionar);
      raiz.remove();
      soltarLoDeAtras();
      if (abiertaAhora === montada) abiertaAhora = null;
      const destino = o.volverA;
      if (moverElFoco && destino && destino.isConnected) destino.focus({ preventScroll: true });
    },
  };

  // Lo de atrás no existe mientras la parte del aparato está abierta.
  inertizar();
  doc.body.append(raiz);
  doc.addEventListener("keydown", alTeclear, true);
  window.addEventListener("resize", alRedimensionar);
  abiertaAhora = montada;
  pintar(inicial);
  // Con el piloto y sin lo suyo todavía (se pide al bajar el módulo), salió como siempre: al llegar, se vuelve a pintar con lo suyo. Con
  // el literal de la bandera: el piloto pide el ingreso propio, y sin él el armado no emite ni el trozo del piloto.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && o.piloto && !loDelPiloto()) {
    void bajarLoDelPiloto().then(
      () => {
        if (!cerrada) pintar(actual);
      },
      () => undefined,
    );
  }
  return montada;
}
