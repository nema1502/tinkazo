import "./cupon-franja.css";
import { getLang, onLangChange, t } from "../i18n";
import { contarUnaVez } from "../contar";
import { abrirAfuera, compartirOCopiar, entornoDelNavegador, ponerIconoDeAbrir, viaParaAbrir, vigilarQueSePaseAlOtro, type EntornoDeAbrir, type ResultadoDeAbrir } from "./abrir-afuera";
import { textoDeAbrir } from "./abrir-afuera-textos";
import { type AlmacenDeCupon, cuponDelFragmento, cuponGuardado, direccionSinCupon, enlaceConCupon, guardarCupon, olvidarCupon } from "../stellar/cupon-guardado";

/**
 * El cupón que llega en el enlace y lo que se ve mientras tanto (diseño del cobro por uso, sección 3.2). Solo vive con el
 * acceso por cupón a la vista (`VITE_ALTA`); con la bandera apagada, en Prueba o con otra red, `#cupon=` no se mira, no se
 * guarda y la dirección queda como llegó.
 *
 * - El código del fragmento se normaliza (`stellar/cupon-codigo.ts`) y se guarda en la pestaña. Uno mal formado no se guarda.
 * - Al leer uno con la forma correcta se cuenta `cupon_llegada`, una vez por pestaña (`contarUnaVez`). Lleva solo `donde`:
 *   `app` dentro del navegador de una app y `oficial` en cualquier otro. Las dos pasan en Oficial, porque fuera de Oficial
 *   esto no corre. Cuenta la forma del código, no si el cupón sirve, y nunca manda el código ni la dirección.
 * - En el navegador de una app (Instagram, Facebook y parecidos) la dirección no se toca y se pide abrir el enlace
 *   afuera, con Abrir en el navegador (`abrir-afuera.ts`), que lo abre con el código: ahí Google no deja entrar. Si el otro
 *   navegador no se abrió, o no hay otro camino, el botón copia el enlace.
 * - En cualquier otro, el código sale de la dirección (`replaceState`) recién cuando hay sesión, para que no quede en el
 *   historial ni en lo que se comparta. Si el cupón no se pudo guardar, la dirección se queda como está.
 * - Sin sesión, una franja arriba invita a entrar. Con una billetera propia, otra dice que no hace falta cupón.
 * - Cerrar la sesión lo olvida. Canjearlo también (lo hace quien lo canjea: `olvidarCupon`).
 *
 * Todo entra por `EntornoDelCupon`, así se prueba sin la página; `cupon-enlace-entorno.ts` arma el de verdad.
 */

export interface EntornoDelCupon {
  /** El acceso por cupón está a la vista en este build y esta red. */
  activo: boolean;
  /** El navegador de una app, donde Google no deja entrar. */
  enApp: boolean;
  almacen: AlmacenDeCupon | null;
  direccion(): { origen: string; ruta: string; busqueda: string; fragmento: string };
  reemplazar(url: string): void;
  /** La cuenta abierta: si es de Google o de correo (`pollar`) o una billetera propia. `null` si no hay. */
  sesion(): { pollar: boolean } | null;
  /** La cuenta se está retomando o conectando: todavía no se sabe si hay sesión. */
  ocupada(): boolean;
  entrar(): void;
  /** Si al entrar se aceptan los términos (el modo Oficial). */
  conTerminos?(): boolean;
  /** Lo que dice el botón de entrar. */
  claveDeEntrar(): string;
  copiar(texto: string): Promise<boolean>;
  insertar(el: HTMLElement): void;
  /** El navegador para Abrir en el navegador. Sin esto, el de verdad, con `copiar`. */
  abrir?: EntornoDeAbrir;
}

type Modo = "entrar" | "afuera" | "propia";

export interface ControlDelCupon {
  /** Vuelve a mirar la sesión y la dirección (lo llaman los eventos de la página; las pruebas, a mano). */
  actualizar(): void;
  /** Deja de escuchar y saca la franja (las pruebas; la página no lo usa). */
  detener(): void;
}

const SIN_CONTROL: ControlDelCupon = { actualizar: () => undefined, detener: () => undefined };

/** Cuánto dura "Copiado" en el botón. */
const AVISO_DE_COPIA_MS = 2_500;

export function iniciarCuponDelEnlace(env: EntornoDelCupon): ControlDelCupon {
  if (!env.activo) return SIN_CONTROL;

  const llegada = cuponDelFragmento(env.direccion().fragmento);
  if (llegada.codigo) {
    // Una vez por pestaña: recargar, volver de Prueba o abrir de nuevo la misma dirección no suman otra llegada. La clave
    // no lleva el código.
    contarUnaVez("cupon_llegada", "cupon_llegada", { donde: env.enApp ? "app" : "oficial" });
    guardarCupon(llegada.codigo, env.almacen);
  }

  let franja: HTMLElement | null = null;
  let modoActual: Modo | null = null;
  let vioSesion = false;
  let copiado = false;
  let cerrada = false;
  const abrir = env.abrir ?? entornoDelNavegador((texto) => env.copiar(texto));
  /**
   * Lo que hace el botón: abrir en el otro navegador, el compartir del teléfono (si no se abrió y hay) o copiar. Copiar desde el
   * principio si no hay otro camino, y después de abrir si el otro navegador no se abrió y no hay compartir.
   */
  const viaInicial = viaParaAbrir(abrir.ua, typeof abrir.compartir === "function");
  let via: "abrir" | "compartir" | "copiar" = viaInicial === "copiar" ? "copiar" : "abrir";
  /** Donde lo único que hay es el compartir del teléfono: el botón dice Abrir en el navegador, pero no hay nada que esperar. */
  const soloCompartir = viaInicial === "compartir";
  let abriendo = false;
  /** El otro navegador no se abrió: la franja lo dice con su línea (`noSalio` o `noSalioCompartir`) mientras queda el respaldo. */
  let noSalio = false;
  /** Nada copió (ni el compartir del teléfono): el enlace queda a la vista para copiarlo a mano. */
  let sinCopia = false;
  /** El campo del enlace recibe el foco una sola vez, cuando aparece: pintar de nuevo no se lo vuelve a llevar. */
  let enfocarElEnlace = false;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let detenido = false;
  let soltarElAviso: (() => void) | null = null;

  /** La página sabe qué franja se ve (`cupon-franja.css`): en una app, el botón rosa de entrar se esconde. */
  const marcarLaPagina = (modo: Modo | null): void => {
    if (typeof document === "undefined") return;
    if (modo) document.body.dataset.cuponFranja = modo;
    else delete document.body.dataset.cuponFranja;
  };

  /**
   * Pinta de nuevo después de un toque en la franja sin perder el foco: el botón que lo tenía se reemplaza, así que el foco pasa
   * al botón nuevo, salvo que ya lo haya tomado el campo del enlace.
   */
  const repintarConFoco = (): void => {
    const conFoco = typeof document !== "undefined" && franja?.contains(document.activeElement) === true;
    pintar();
    if (conFoco && !franja?.contains(document.activeElement)) franja?.querySelector("button")?.focus();
  };

  const alCopiar = (ok: boolean): void => {
    if (!ok) {
      sinCopia = true;
      enfocarElEnlace = true;
      repintarConFoco();
      return;
    }
    sinCopia = false;
    copiado = true;
    clearTimeout(reloj);
    reloj = setTimeout(() => {
      copiado = false;
      repintarConFoco();
    }, AVISO_DE_COPIA_MS);
    repintarConFoco();
  };

  /**
   * Con Chrome lento el aviso de que no se abrió llega aunque sí se abrió, un poco después, y quien abrió el otro navegador y vuelve
   * no tiene que ver que no se abrió. Si la página se oculta o pierde el foco poco después del aviso, o el foco vuelve cuando no se
   * sabía, la línea se borra, el botón vuelve a Abrir en el navegador y la marca del intento se olvida (`vigilarQueSePaseAlOtro`).
   */
  const vigilarElAviso = (sinSaberlo: boolean): void => {
    soltarElAviso?.();
    soltarElAviso = vigilarQueSePaseAlOtro(sinSaberlo, () => {
      soltarElAviso = null;
      if (detenido || abriendo || sinCopia || copiado || !noSalio) return;
      noSalio = false;
      via = "abrir";
      abrir.intento?.olvidar();
      repintarConFoco();
    });
  };

  /** Lo que pasó al tocar Abrir en el navegador o Compartir el enlace. Todo resultado deja una respuesta a la vista. */
  const alResultado = (r: ResultadoDeAbrir): void => {
    abriendo = false;
    if (r === "no-salio" || r === "no-seguro") {
      // No se abrió, o no se sabe: el compartir del teléfono va antes que copiar.
      via = abrir.compartir ? "compartir" : "copiar";
      noSalio = true;
      vigilarElAviso(r === "no-seguro");
      repintarConFoco();
    } else if (r === "cancelo" && soloCompartir && via === "abrir") {
      // Cerró el compartir del teléfono sin elegir nada: la línea dice qué hacer, y el botón sigue siendo el mismo.
      noSalio = true;
      repintarConFoco();
    } else if (r === "copiado" || r === "no-copio") {
      // El compartir falló y ya se copió: el botón queda en Copiar el enlace.
      via = "copiar";
      alCopiar(r === "copiado");
    } else {
      // Se compartió o se cerró el compartir: el botón vuelve a lo que era, y la línea que estaba, queda.
      repintarConFoco();
    }
  };

  const sacar = (): void => {
    franja?.remove();
    franja = null;
    marcarLaPagina(null);
    modoActual = null;
  };

  const boton = (clase: string, texto: string, alTocar: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = clase;
    b.textContent = texto;
    b.addEventListener("click", alTocar);
    return b;
  };

  const dibujar = (modo: Modo, cupon: string): void => {
    if (!franja) {
      franja = document.createElement("aside");
      franja.id = "cupon-franja";
      franja.className = "cupon-franja";
      franja.setAttribute("role", "status");
      env.insertar(franja);
    }
    franja.dataset.modo = modo;
    modoActual = modo;
    marcarLaPagina(modo);
    franja.replaceChildren();
    const texto = document.createElement("p");
    texto.className = "cupon-franja-t";
    texto.textContent = t(modo === "entrar" ? "altaFranja" : modo === "afuera" ? "altaAbrirAfuera" : "altaConBilleteraPropia");
    franja.appendChild(texto);
    if (modo === "entrar") {
      franja.appendChild(boton("cupon-franja-b", t(env.claveDeEntrar()), () => env.entrar()));
      // Este botón va directo a Google, sin la ventana de entrar: los términos que se aceptan al entrar van debajo de él.
      if (env.conTerminos?.()) {
        const terminos = document.createElement("p");
        terminos.className = "login-terminos cupon-franja-terminos";
        terminos.innerHTML = t("entrarTerminos");
        franja.appendChild(terminos);
      }
    } else if (modo === "afuera") {
      const enlace = (): string => {
        const d = env.direccion();
        return enlaceConCupon(d.origen, d.ruta, d.busqueda, cupon);
      };
      // La página volvió a cargar después de intentar salir: el navegador de la app no abrió el otro. Con un intento en vuelo, la
      // marca es la de ese intento y no de una recarga: una pintada de mientras (la sesión, el idioma) no la lee.
      if (via === "abrir" && !abriendo && abrir.intento?.volvio(enlace())) {
        via = abrir.compartir ? "compartir" : "copiar";
        noSalio = true;
      }
      if (via === "copiar") {
        franja.appendChild(boton("cupon-franja-b", t(copiado ? "errCopiado" : "altaCopiarEnlace"), () => void env.copiar(enlace()).then(alCopiar)));
      } else {
        // Abrir en el navegador, o el compartir del teléfono, que también lleva a abrirlo: los dos con su icono. Mientras se espera
        // al otro navegador (hasta el tope) el botón dice que se está abriendo.
        const idioma = getLang() === "en" ? "en" : "es";
        const esperando = via === "abrir" && abriendo && !soloCompartir;
        const b = boton("cupon-franja-b", textoDeAbrir(esperando ? "abriendo" : via === "compartir" ? "compartir" : "abrir", idioma), () => {
          if (abriendo) return;
          abriendo = true;
          // Con un toque la persona ya hizo su parte: el aviso de antes no se retira solo.
          soltarElAviso?.();
          soltarElAviso = null;
          // Abrir puede tardar: el botón responde en el mismo toque. El compartir no espera nada: la hoja del teléfono ya es la respuesta.
          if (via === "abrir" && !soloCompartir) repintarConFoco();
          void (via === "compartir" ? compartirOCopiar(enlace(), abrir) : abrirAfuera(enlace(), abrir)).then(alResultado);
        });
        if (esperando) b.setAttribute("aria-busy", "true");
        ponerIconoDeAbrir(b);
        franja.appendChild(b);
      }
      if (noSalio && !sinCopia) {
        const linea = document.createElement("p");
        linea.className = "cupon-franja-t";
        linea.textContent = textoDeAbrir(via === "compartir" || (via === "abrir" && abrir.compartir) ? "noSalioCompartir" : "noSalio", getLang() === "en" ? "en" : "es");
        franja.appendChild(linea);
      }
      if (sinCopia) mostrarElEnlaceDelCupon(franja, enlace());
    } else {
      const cerrar = boton("cupon-franja-b cupon-franja-x", t("acctClose"), () => {
        cerrada = true;
        pintar();
      });
      franja.appendChild(cerrar);
    }
  };

  /** No se pudo copiar: lo dice y deja el enlace con el código en un campo de solo lectura, ya elegido para copiarlo a mano. */
  const mostrarElEnlaceDelCupon = (donde: HTMLElement, enlace: string): void => {
    const idioma = getLang() === "en" ? "en" : "es";
    const aviso = document.createElement("p");
    aviso.className = "cupon-franja-t";
    aviso.textContent = textoDeAbrir("noCopio", idioma);
    const campo = document.createElement("input");
    campo.className = "cupon-franja-enlace";
    campo.type = "url";
    campo.readOnly = true;
    campo.value = enlace;
    campo.setAttribute("aria-label", textoDeAbrir("enlace", idioma));
    campo.addEventListener("focus", () => campo.select());
    donde.append(aviso, campo);
    if (!enfocarElEnlace) return;
    enfocarElEnlace = false;
    campo.focus();
    campo.select();
  };

  function pintar(): void {
    if (detenido) return;
    const cupon = cuponGuardado(env.almacen);
    const s = env.sesion();
    let modo: Modo | null = null;
    if (cupon) {
      if (s) modo = s.pollar || cerrada ? null : "propia";
      else if (env.enApp) modo = "afuera";
      else if (!env.ocupada()) modo = "entrar";
    }
    if (!modo || !cupon) {
      sacar();
      return;
    }
    dibujar(modo, cupon);
  }

  function actualizar(): void {
    if (detenido) return;
    const s = env.sesion();
    if (s) vioSesion = true;
    else if (vioSesion && !env.ocupada()) {
      // La sesión se cerró en esta página: el cupón no sigue a la cuenta que se fue.
      vioSesion = false;
      cerrada = false;
      olvidarCupon(env.almacen);
    }
    // La dirección limpia, recién con sesión y fuera del navegador de una app.
    if (s && !env.enApp) {
      const d = env.direccion();
      const hay = cuponDelFragmento(d.fragmento);
      if (hay.hay && (hay.codigo === null || cuponGuardado(env.almacen) === hay.codigo)) env.reemplazar(direccionSinCupon(d.ruta, d.busqueda, d.fragmento));
    }
    pintar();
  }

  document.addEventListener("tinkazo:sesion", actualizar);
  document.addEventListener("tinkazo:cuenta", actualizar);
  onLangChange(pintar);
  actualizar();
  return {
    actualizar,
    detener: () => {
      detenido = true;
      clearTimeout(reloj);
      soltarElAviso?.();
      document.removeEventListener("tinkazo:sesion", actualizar);
      document.removeEventListener("tinkazo:cuenta", actualizar);
      sacar();
    },
  };
}
