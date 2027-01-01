import { getLang, t } from "../i18n";
import { textoDeSumar } from "../sumar-textos";
import type { Texto } from "./cuenta-lista-estado";
import { esCelular } from "./mandar";
import { type PanelDePago, marcarSinForma } from "./pago-vista";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";

/**
 * Pagar un paquete desde otra app, en un toque (docs/ux.md, principio 10). Con el enlace de pago, que ya trae el monto,
 * la nota y la cuenta juntos:
 *
 * - En el celular, Abrir en mi app de pagos es la acción principal del panel, arriba de todo, con la forma de la
 *   principal del lugar, mientras la principal del pie sea Ya pagué (con otra, va de secundaria). Mientras no se tocó, el
 *   panel lo dice (`data-app="principal"`) y Ya pagué se ve secundaria, así nunca hay dos principales a la vista
 *   (`styles.css` y `hoja.css`). Al tocarla, si una app la toma, pasa a secundaria y lo que sigue es Ya pagué. Si nada
 *   la toma, el pliegue de los datos se abre para pagar copiando (`mirarLaApp`).
 * - En la compu, el QR del enlace a la vista, para escanearlo desde la app de pagos del celular (la cámara del sistema
 *   no abre el enlace), y Abrir en mi app de pagos debajo, como secundaria, por si hay una billetera en la compu. El QR
 *   se dibuja con un número entero de px por módulo, medido con su caja, y se dibuja de nuevo si la caja cambia de ancho:
 *   nunca lo reescala el navegador, que dejaría módulos de 1 px que ninguna cámara lee.
 * - Los datos con su Copiar (la moneda como dato, porque con otra el dinero se pierde, el monto, la nota y la cuenta
 *   corta, que se copia entera) quedan plegados de respaldo, porque pocas apps entienden el enlace. Sin enlace
 *   comprobado, o con la compu sin poder dibujar el QR, los datos quedan a la vista: nunca un panel sin una forma de pagar.
 *
 * Si quien lo muestra ofrece el QR del banco, Estoy en Bolivia va primero. Plegado en Más detalles, lo que no hace falta
 * para pagar: para qué cuenta es, los casos y la nota numérica.
 *
 * Todo sale del panel, que sale de la orden del servidor (`pago-vista.ts`, `panelDe`), tal cual: lo que se copia es
 * exactamente lo que mandó el servidor (el monto, con su punto), y el enlace no se toca. La excepción es un pago a
 * medias: el monto y el enlace son lo que falta, no el total de la orden (quien copia el total paga de más), y si ese
 * enlace no se puede armar comprobado, no hay QR ni Abrir en mi app de pagos. Ningún botón nombra una moneda.
 */

/**
 * Lo máximo que puede medir el QR del enlace en la compu, en px de CSS: con un enlace de pago (unos 65 módulos con el
 * margen) queda en 3 px por módulo, unos 5 cm en una pantalla común, que una app de pagos lee bien a 40 cm. Menos de 3 px
 * por módulo se baja solo con el zoom alto, donde cada px se ve más grande, y nunca queda más chico en la pantalla que esos 3
 * sin zoom (`medidasLegibles`, en `qr.ts`): un QR de pago más chico que eso deja de leerse. Si la caja es más angosta, el QR
 * pasa a un lado menor, sin reescalarlo, y si ni así entra, no se dibuja: se van el QR y su ayuda, los datos quedan a la vista y la línea de arriba pasa a mandar a copiarlos (`alSinForma`).
 */
const LADO_QR = 224;
/** Cuánto dice «Copiado» el botón antes de volver a «Copiar». */
const COPIADO_MS = 2_200;

let n = 0;

/**
 * Reemplaza cada `{clave}` con `split/join`, que inserta el valor tal cual. Con `replaceAll` (que los Safari viejos no
 * traen) un valor con `$&`, `$1` o `$$` se interpretaba como patrón de reemplazo: el cambio es intencional y ahora
 * queda literal, como lo fija la prueba de `pago-panel.test.ts` con `a$&b`.
 */
const poner = (x: Texto): string => Object.entries(x.vars ?? {}).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t(x.clave));

/** Elige el texto del elemento, para copiarlo a mano cuando el navegador no deja copiar. */
function elegir(el: HTMLElement): void {
  try {
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(el);
    sel?.removeAllRanges();
    sel?.addRange(r);
  } catch {
    /* sin selección posible, queda a la vista igual */
  }
}

function dato(contenedor: HTMLElement, o: { dato: string; etiqueta: string; valor: string; copia: string | null }): void {
  const id = `pago-et-${++n}`;
  const fila = document.createElement("div");
  fila.className = "pago-dato";
  const et = document.createElement("p");
  et.className = "pago-et";
  et.id = id;
  et.textContent = o.etiqueta;
  const valor = document.createElement("code");
  valor.className = "pago-valor";
  valor.dataset.dato = o.dato;
  valor.textContent = o.valor;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cl-secundario pago-copiar";
  b.dataset.copiar = o.dato;
  b.setAttribute("aria-describedby", id);
  b.textContent = t("pagoCopiar");
  const copia = o.copia;
  // Un dato que no se copia (la moneda): rótulo y valor, sin botón.
  if (copia === null) {
    fila.append(et, valor);
    contenedor.append(fila);
    return;
  }
  let reloj: ReturnType<typeof setTimeout> | null = null;
  b.addEventListener("click", () => {
    void (async () => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(copia);
        ok = true;
      } catch {
        ok = false;
      }
      if (!ok) {
        elegir(valor);
        return;
      }
      b.textContent = t("pagoCopiado");
      if (reloj) clearTimeout(reloj);
      reloj = setTimeout(() => {
        reloj = null;
        if (b.isConnected) b.textContent = t("pagoCopiar");
      }, COPIADO_MS);
    })();
  });
  fila.append(et, valor, b);
  contenedor.append(fila);
}

/** La clase de Abrir en mi app de pagos como secundaria: de tono en la hoja, la de siempre en Dejá tu cuenta lista. */
const claseSecundaria = (enHoja: boolean): string => (enHoja ? "hoja-tono pago-app" : "cl-secundario pago-app");
/** La clase de Abrir en mi app de pagos como la principal del panel. */
const CLASE_PRINCIPAL = "pago-app pago-app-principal";

/**
 * Cuánto se espera, después de tocar Abrir en mi app de pagos, para saber si una app tomó el enlace. Si en ese rato la
 * página siguió a la vista y con el foco, ninguna lo tomó: el pliegue de los datos se abre para pagar copiando.
 */
export const ESPERA_DE_LA_APP_MS = 2_500;

/**
 * Hasta cuánto después del toque la página tiene que pasar a segundo plano para que cuente como que una app tomó el
 * enlace. Lo que la oculta más tarde (la pantalla que se bloquea, otra app que se elige a mano) no cuenta, salvo que la
 * página ya hubiera perdido el foco antes: una app lenta, que pregunta o tarda en tomar el enlace.
 */
export const VENTANA_DE_LA_APP_MS = 1_500;

/**
 * Lo que se mira después de tocar Abrir en mi app de pagos, fuera de los elementos: si el panel se arma de nuevo mientras
 * tanto (llega otro saldo, cambia el idioma o Más detalles), la espera pasa al panel nuevo (`panelDeLaOrden`).
 */
interface Mirada {
  panel: HTMLElement;
  app: HTMLAnchorElement;
  datos: HTMLDetailsElement;
  aviso: HTMLElement;
  enHoja: boolean;
  enlace: string;
  /** Quien muestra el panel, para que repinte la línea de arriba cuando ninguna app tomó el enlace. */
  alSinForma?: () => void;
  soltar: () => void;
}

/** La espera de cada panel que la tiene, por su elemento de ahora. */
const miradas = new WeakMap<HTMLElement, Mirada>();

/**
 * Mira qué pasa después de tocar Abrir en mi app de pagos, sin dar nunca por abierta una app que no se abrió:
 *
 * - Una app tomó el enlace (`abierta`) si la página pasó a segundo plano en `VENTANA_DE_LA_APP_MS`, aunque haya vuelto
 *   antes de `ESPERA_DE_LA_APP_MS`: una app que se abre y se cierra pronto igual se abrió. Se mide con la hora de cada
 *   aviso, porque con la página oculta el celular puede frenar el reloj.
 * - Si la página perdió el foco sin ocultarse (el celular pregunta con qué app abrirlo o pide permiso), se espera la
 *   respuesta: si después se oculta, se abrió una app. Si vuelve el foco, no. Lo mismo si la página se oculta pasada la
 *   ventana pero ya sin foco: una app lenta en tomar el enlace.
 * - Si se ocultó más tarde y con el foco puesto (se bloqueó la pantalla), no se sabe: se decide al volver, y no cuenta
 *   como abierta.
 * - Si no, ninguna app lo tomó (`sin-app`): el pliegue de los datos se abre y se avisa a quien usa lector de pantalla.
 *
 * Decidido, no se mira más. En los dos casos Abrir pasa a secundaria y vuelve Ya pagué.
 */
function mirarLaApp(m: Omit<Mirada, "soltar">): void {
  const desde = Date.now();
  // Si la página se ocultó con cara de app que toma el enlace: dentro de la ventana del toque, o sin foco. No se borra al volver.
  let seOculto = false;
  let sinFoco = false;
  // Pasada la espera, sin decidir todavía: a la vuelta de la página o a la respuesta de la pregunta del celular.
  let fase: "esperando" | "volver" | "pregunta" = "esperando";
  const decidir = (estado: "abierta" | "sin-app"): void => {
    mirada.soltar();
    fijarApp(mirada.panel, estado);
    mirada.app.className = claseSecundaria(mirada.enHoja);
    // Una app sí tomó el enlace, aunque antes ninguna lo hubiera tomado: la línea vuelve a ser la de siempre.
    if (estado === "abierta" && marcarSinForma(mirada.enlace, false)) mirada.alSinForma?.();
    if (estado !== "sin-app") return;
    // La línea de arriba ya no manda a abrir una app que no se abrió: dice que se pague copiando los datos.
    if (marcarSinForma(mirada.enlace)) mirada.alSinForma?.();
    mirada.datos.open = true;
    mirada.aviso.textContent = t("pagoSinAppAviso");
  };
  const alOcultarse = (): void => {
    if (fase === "pregunta") return decidir("abierta");
    if (fase === "esperando" && (sinFoco || Date.now() - desde <= VENTANA_DE_LA_APP_MS)) seOculto = true;
  };
  const alVolver = (): void => {
    if (seOculto) {
      // Pasó la espera con la página oculta: ya se sabe. Si volvió antes, el reloj lo decide.
      if (Date.now() - desde >= ESPERA_DE_LA_APP_MS) decidir("abierta");
      return;
    }
    if (fase === "volver") decidir("sin-app");
  };
  const alCambiarLaVista = (): void => (document.visibilityState === "hidden" ? alOcultarse() : alVolver());
  const alPerderElFoco = (): void => {
    sinFoco = true;
  };
  const alVolverElFoco = (): void => {
    sinFoco = false;
    if (fase === "pregunta") decidir("sin-app");
  };
  const reloj = setTimeout(() => {
    if (seOculto) return decidir("abierta");
    if (document.visibilityState === "hidden") {
      // Oculta y sin foco: una app la tomó. Solo oculta (la pantalla que se bloqueó): se decide al volver.
      if (sinFoco) return decidir("abierta");
      fase = "volver";
      return;
    }
    if (sinFoco) {
      fase = "pregunta";
      return;
    }
    decidir("sin-app");
  }, ESPERA_DE_LA_APP_MS);
  const mirada: Mirada = {
    ...m,
    soltar: () => {
      clearTimeout(reloj);
      document.removeEventListener("visibilitychange", alCambiarLaVista);
      window.removeEventListener("pagehide", alOcultarse);
      window.removeEventListener("pageshow", alVolver);
      window.removeEventListener("blur", alPerderElFoco);
      window.removeEventListener("focus", alVolverElFoco);
      if (miradas.get(mirada.panel) === mirada) miradas.delete(mirada.panel);
    },
  };
  document.addEventListener("visibilitychange", alCambiarLaVista);
  window.addEventListener("pagehide", alOcultarse);
  window.addEventListener("pageshow", alVolver);
  window.addEventListener("blur", alPerderElFoco);
  window.addEventListener("focus", alVolverElFoco);
  miradas.set(m.panel, mirada);
}

/**
 * Al armar de nuevo el panel de la misma orden mientras se mira la app: si el panel nuevo es del celular y lleva el
 * mismo enlace, la espera sigue en él. Si no (llegó una parte del pago y el enlace es otro), la espera se suelta.
 */
function pasarLaMirada(previo: HTMLElement, nuevo: HTMLElement, misma: boolean, enHoja: boolean): void {
  const mirada = miradas.get(previo);
  if (!mirada) return;
  const app = nuevo.querySelector<HTMLAnchorElement>(":scope > a[data-pago='app']");
  const datos = nuevo.querySelector<HTMLDetailsElement>('details[data-pago="datos"]');
  const aviso = nuevo.querySelector<HTMLElement>('[data-pago="aviso"]');
  if (!misma || nuevo.dataset.app === undefined || !app || !datos || !aviso || app.getAttribute("href") !== mirada.enlace) {
    mirada.soltar();
    return;
  }
  miradas.delete(previo);
  Object.assign(mirada, { panel: nuevo, app, datos, aviso, enHoja });
  miradas.set(nuevo, mirada);
}

/**
 * Si Abrir en mi app de pagos puede ser la principal del panel: solo cuando la principal del pie es Ya pagué de verdad,
 * prendida y sin buscar. Con Buscando, Probar de nuevo (que usa la misma acción), Cerrar u otra, Abrir va como
 * secundaria: si no, habría dos principales a la vista. La excepción es `mirandoSola`, el producto por unidad, que se mira
 * solo desde que se muestra la orden: su pie es siempre Buscando tu pago, que es un estado y no una acción, y Abrir es la
 * única acción a la vista.
 */
export function abrirPuedeSerPrincipal(pie: { accion: string; clave: string; apagado?: boolean; ocupado?: boolean } | null | undefined, mirandoSola = false): boolean {
  if (!pie || pie.accion !== "ya-pague") return false;
  if (pie.clave === "pagoYaPague") return pie.apagado !== true && pie.ocupado !== true;
  return mirandoSola && pie.clave === "pagoBuscando" && pie.apagado === true && pie.ocupado === true;
}

/** El botón del pie de cada panel que lo tiene, para marcarlo mientras Abrir es la principal. */
const pies = new WeakMap<HTMLElement, HTMLElement>();

/** Marca el botón del pie del panel (`data-demotada`) mientras Abrir es la principal, y lo suelta si no. */
function marcarSegunElPanel(panel: HTMLElement): void {
  const pie = pies.get(panel);
  if (!pie) return;
  if (panel.dataset.app === "principal") pie.dataset.demotada = "1";
  else delete pie.dataset.demotada;
}

/**
 * El botón del pie de quien muestra el panel: mientras Abrir en mi app de pagos es la principal del panel, el del pie
 * (Ya pagué) lleva `data-demotada` y se ve secundario (`styles.css` y `hoja.css`), así nunca hay dos principales a la
 * vista. Lo marca este archivo y no el CSS con `:has()`, que los navegadores de algunos celulares viejos no entienden.
 * Quien muestra el panel lo llama cada vez que pinta, con el panel que se ve (o `null` si no hay): el panel lo sigue
 * cuando Abrir cambia de forma sin que nadie repinte, por ejemplo cuando ninguna app tomó el enlace.
 */
export function marcarElPie(panel: HTMLElement | null, pie: HTMLElement): void {
  if (!panel) {
    delete pie.dataset.demotada;
    return;
  }
  pies.set(panel, pie);
  marcarSegunElPanel(panel);
}

/** Cambia la forma de Abrir en mi app de pagos y lo dice al botón del pie. */
function fijarApp(panel: HTMLElement, estado: string): void {
  panel.dataset.app = estado;
  marcarSegunElPanel(panel);
}

/** Pone a Abrir en mi app de pagos como principal o secundaria mientras no se tocó. Lo ya tocado no cambia. */
function ponerLaPrincipal(panel: HTMLElement, si: boolean, enHoja: boolean): void {
  const estado = panel.dataset.app;
  const app = panel.querySelector<HTMLAnchorElement>(":scope > a[data-pago='app']");
  if ((estado !== "principal" && estado !== "en-espera") || !app) return;
  fijarApp(panel, si ? "principal" : "en-espera");
  app.className = si ? CLASE_PRINCIPAL : claseSecundaria(enHoja);
}

/**
 * Con Abrir como principal, en un celular chico o con el zoom alto puede quedar debajo de lo que se ve: se lleva a la
 * vista, lo mínimo, apenas el panel está en la página. Si ya se ve, no se mueve. Solo al armar el panel de una orden.
 */
function llevarAbrirALaVista(panel: HTMLElement): void {
  const app = panel.querySelector<HTMLAnchorElement>(":scope > a[data-pago='app']");
  if (!app) return;
  queueMicrotask(() => {
    if (!app.isConnected || typeof app.scrollIntoView !== "function") return;
    app.scrollIntoView({ block: "nearest" });
  });
}

/**
 * Abrir en mi app de pagos: un enlace de verdad, con el enlace del servidor sin tocar. `principal`: en el celular,
 * mientras no se tocó y la del pie es Ya pagué. En el celular, el toque deja seguir la navegación y mira qué pasó
 * (`mirarLaApp`): una sola espera por panel, aunque se toque de nuevo.
 */
function abrirApp(
  panel: HTMLElement,
  enlace: string,
  o: { principal: boolean; enHoja: boolean; celular: boolean; datos: HTMLDetailsElement; aviso: HTMLElement; alSinForma?: () => void },
): HTMLAnchorElement {
  const app = document.createElement("a");
  app.className = o.principal ? CLASE_PRINCIPAL : claseSecundaria(o.enHoja);
  app.dataset.pago = "app";
  if (o.enHoja) app.dataset.ico = "celular";
  app.setAttribute("href", enlace);
  app.textContent = t("pagoAbrirApp");
  app.addEventListener("click", () => {
    // En la compu no sabemos si alguna app tomó el enlace. Ofrecemos el respaldo sin descartar el QR.
    if (!o.celular) {
      o.datos.open = true;
      o.aviso.textContent = t("pagoSinAppAviso");
      return;
    }
    if (miradas.has(panel)) return;
    mirarLaApp({ panel, app, datos: o.datos, aviso: o.aviso, enHoja: o.enHoja, enlace, alSinForma: o.alSinForma });
  });
  return app;
}

/**
 * El QR del enlace de pago, con su texto corto. Si no se puede dibujar nunca, se va y avisa (`sinQr`). Si la caja es más
 * angosta de lo que deja leer el QR (zoom alto), el QR se esconde y avisa lo mismo, pero la caja se queda en la página
 * para seguir midiéndola: cuando vuelve a haber lugar (menos zoom, el aparato girado), el QR se dibuja de nuevo y avisa
 * (`conQr`).
 */
function qrDelEnlace(enlace: string, sinQr: () => void, conQr: () => void): HTMLElement {
  const caja = document.createElement("div");
  caja.className = "pago-qr-caja";
  const img = document.createElement("img");
  img.className = "pago-qr";
  img.alt = t("pagoQrAlt");
  img.width = LADO_QR;
  img.height = LADO_QR;
  seAgranda(img, "pagar");
  const ayuda = document.createElement("p");
  ayuda.className = "pago-et pago-qr-ayuda";
  ayuda.textContent = t("pagoQrAyuda");
  caja.append(img, ayuda);
  // Deja de mirar la caja: se llama al quitar el QR y cuando el panel ya no está en la página.
  let parar = (): void => undefined;
  const quitar = (): void => {
    parar();
    caja.remove();
    sinQr();
  };
  // Escondido por la caja angosta: la caja sigue en la página, sin alto y sin verse (`styles.css`), y sigue midiéndose.
  const esconder = (): void => {
    const nuevo = caja.dataset.sinQr !== "1";
    caja.dataset.sinQr = "1";
    if (nuevo) sinQr();
  };
  // Se dibuja con un número entero de px por módulo que entre en la caja (`pintarQr` con el tamaño fijo), y de nuevo si la
  // caja cambia de ancho (zoom, girar el aparato, achicar la ventana): así el navegador nunca lo reescala. Solo cuenta lo
  // último que se pidió. Si un dibujo nuevo no sale, queda el de antes; si nunca salió ninguno, el QR se va y se avisa.
  let pedido = 0;
  let pintado = false;
  const pedir = (): void => {
    const mio = ++pedido;
    const listo = (ok: boolean): void => {
      if (mio !== pedido) return;
      // Una caja más angosta de lo que deja leer el QR (zoom alto): el navegador lo achicaría y no se leería. Se esconde,
      // aunque antes hubiera salido, y quedan los datos a la vista. Un fallo al dibujar con uno ya a la vista deja el de antes.
      if (!ok && img.dataset.qrAngosto === "1") return esconder();
      if (!ok) return pintado ? undefined : quitar();
      pintado = true;
      delete caja.dataset.sinQr;
      conQr();
      // El alto libre: si la caja resulta más angosta que el QR (`max-width` en `styles.css`), sigue cuadrado en vez de estirarse.
      img.style.height = "auto";
      // Abrir va a su lado en una ventana baja (`styles.css`) y usa el ancho que queda.
      caja.parentElement?.style.setProperty("--qr-mide", img.style.width);
    };
    // En una ventana baja el QR se achica para dejar lugar a Abrir, con módulos enteros y solo si así se lee. Nunca deja de salir por eso.
    void pintarQr(img, enlace, LADO_QR, true, true, Math.floor(window.innerHeight * 0.4)).then(listo, () => listo(false));
  };
  pedir();
  // El alto de la ventana puede cambiar sin que cambie el ancho de la caja, incluso con el QR escondido.
  const alCambiar = (): void => {
    if (!caja.isConnected) return parar();
    pedir();
  };
  const mira = typeof ResizeObserver === "function" ? new ResizeObserver(alCambiar) : null;
  mira?.observe(caja);
  window.addEventListener("resize", alCambiar);
  parar = (): void => {
    mira?.disconnect();
    window.removeEventListener("resize", alCambiar);
  };
  return caja;
}

/** El pliegue de los datos con su Copiar, de respaldo: se abre con lo que lleva a pagar copiando. */
function pliegueDeDatos(o: { celular: boolean; abierto: boolean; enHoja: boolean }): HTMLDetailsElement {
  const datos = document.createElement("details");
  datos.className = "mas pago-mas pago-datos";
  datos.dataset.pago = "datos";
  datos.open = o.abierto;
  const resumen = document.createElement("summary");
  if (o.enHoja) resumen.dataset.ico = "mas";
  resumen.textContent = t(o.celular ? "pagoDatosSinApp" : "pagoDatosSinQr");
  datos.append(resumen);
  return datos;
}

/**
 * El panel, armado una vez por orden: quien lo muestra lo vuelve a usar mientras no cambie nada de lo que dice (`panelDeLaOrden`).
 * `alCambiar`: el toque de Estoy en Bolivia, si el panel lo ofrece (sin quien lo atienda, no se pinta). `abierto`: Más
 * detalles se arma abierto, porque quien lo veía lo había abierto. `enHoja`: el panel va dentro de una hoja
 * (`hoja.css`), donde Estoy en Bolivia y Más detalles son botones de tono con ícono. Sin esto, el estilo de siempre de
 * Dejá tu cuenta lista. `celular`: el aparato (si no se dice, `esCelular()`). `datosAbiertos`: el pliegue de los datos se
 * arma abierto. `abrio`: en el celular, Abrir en mi app de pagos ya se tocó y va como secundaria. `abrirPrincipal`: si
 * Abrir puede ser la principal, porque la del pie es Ya pagué (`abrirPuedeSerPrincipal`). Si no se dice, puede.
 * `alSinForma`: se llama cuando la forma de pagar en un toque no salió (el QR no se pudo dibujar, o ninguna app tomó el
 * enlace), para que quien muestra el panel repinte la línea de arriba (`comoPagar`).
 */
export function armarPanelDePago(
  p: PanelDePago,
  o: {
    alCambiar?: (e: Event) => void;
    abierto?: boolean;
    vigencia?: number;
    enHoja?: boolean;
    celular?: boolean;
    datosAbiertos?: boolean;
    abrio?: boolean;
    abrirPrincipal?: boolean;
    alSinForma?: () => void;
  } = {},
): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "pago-panel";
  el.dataset.pago = "panel";
  const enHoja = o.enHoja === true;
  const alCambiar = o.alCambiar;
  if (p.cambio && alCambiar) {
    const cambio = document.createElement("button");
    cambio.type = "button";
    cambio.className = o.enHoja ? "hoja-tono pago-cambio" : "cl-texto pago-cambio";
    cambio.dataset.pago = "cambio";
    cambio.textContent = poner(p.cambio);
    cambio.addEventListener("click", (e) => alCambiar(e));
    el.append(cambio);
  }
  // Con el enlace comprobado, la forma de pagar en un toque va arriba y los datos se pliegan de respaldo. Sin él, los
  // datos quedan a la vista como siempre.
  let datos: HTMLElement = el;
  if (p.enlace !== null) {
    const celular = o.celular ?? esCelular();
    const pliegue = pliegueDeDatos({ celular, abierto: o.datosAbiertos === true, enHoja });
    // Lo que cambia sin que se vea venir (la app no se abrió, el QR no se pudo dibujar), dicho al lector de pantalla.
    const aviso = document.createElement("p");
    aviso.className = "sr-only";
    aviso.setAttribute("role", "status");
    aviso.dataset.pago = "aviso";
    if (celular) {
      const principal = o.abrio !== true && o.abrirPrincipal !== false;
      el.dataset.app = o.abrio === true ? "abierta" : principal ? "principal" : "en-espera";
      el.append(abrirApp(el, p.enlace, { principal, enHoja, celular, datos: pliegue, aviso, alSinForma: o.alSinForma }));
      // Un panel nuevo con Abrir todavía sin tocar: lo de una vez anterior (ninguna app tomó el enlace) ya no vale. Después de
      // armarlo, para que quien lo muestra repinte la línea sin repintar en medio de armar.
      const enlace = p.enlace;
      if (o.abrio !== true && marcarSinForma(enlace, false)) queueMicrotask(() => o.alSinForma?.());
    } else {
      const enlace = p.enlace;
      // Sin el QR, en la compu lo que queda a la vista para pagar son los datos: se abren solos, y el resumen ya no
      // pregunta por escanear.
      const sinQr = (): void => {
        pliegue.open = true;
        const resumen = pliegue.querySelector("summary");
        if (resumen) resumen.textContent = t("pagoDatosCopiar");
        aviso.textContent = t("pagoSinQrAviso");
        pliegue.dataset.sinQr = "1";
        // La línea de arriba deja de mandar a escanear un código que no está.
        if (marcarSinForma(enlace)) o.alSinForma?.();
      };
      // El QR por fin se dibujó: la línea vuelve a mandar a escanearlo.
      const conQr = (): void => {
        if (pliegue.dataset.sinQr === "1") {
          delete pliegue.dataset.sinQr;
          const resumen = pliegue.querySelector("summary");
          if (resumen) resumen.textContent = t("pagoDatosSinQr");
          aviso.textContent = "";
        }
        if (marcarSinForma(enlace, false)) o.alSinForma?.();
      };
      el.append(qrDelEnlace(enlace, sinQr, conQr), abrirApp(el, p.enlace, { principal: false, enHoja, celular, datos: pliegue, aviso, alSinForma: o.alSinForma }));
    }
    el.append(pliegue, aviso);
    datos = pliegue;
  }
  // La moneda, como dato y sin Copiar: «Moneda: USDC en Stellar».
  const moneda = t("compraDatoMoneda");
  const dos = moneda.indexOf(": ");
  dato(datos, { dato: "moneda", etiqueta: dos >= 0 ? moneda.slice(0, dos) : moneda, valor: dos >= 0 ? moneda.slice(dos + 2) : "", copia: null });
  dato(datos, { dato: "monto", etiqueta: t("pagoMonto"), valor: `${p.monto} USDC`, copia: p.usdc });
  dato(datos, { dato: "nota", etiqueta: t("compraNotaRotulo"), valor: p.nota, copia: p.nota });
  dato(datos, { dato: "destino", etiqueta: t("pagoCuenta"), valor: p.cuentaCorta, copia: p.destino });
  // Cuánto valen los sorteos, con los días del servidor (hoy, un año): el producto por unidad, sin nombrar la moneda.
  if (o.vigencia !== undefined && o.vigencia > 0) {
    const idioma = getLang();
    const valor = o.vigencia === 365 ? textoDeSumar("sumarUnAnio", idioma) : textoDeSumar("sumarDias", idioma, { n: o.vigencia });
    dato(datos, { dato: "vigencia", etiqueta: textoDeSumar("sumarValen", idioma), valor, copia: null });
  }

  // Con saldo en la cuenta que no alcanza, después de los datos (para que no se lea como lo que hay que mandar): cuánto
  // hay y cuánto falta, como dato y sin nada que copiar. Siempre a la vista, también con los datos plegados: quien paga
  // con Abrir o con el QR tiene que ver que su saldo no alcanza.
  if (p.saldo) {
    const fila = document.createElement("div");
    fila.className = "pago-dato pago-dato-saldo";
    fila.dataset.pago = "saldo";
    const et = document.createElement("p");
    et.className = "pago-et";
    et.textContent = t("pagoSaldoEt");
    const valor = document.createElement("p");
    valor.className = "pago-valor pago-valor-saldo";
    valor.textContent = poner(p.saldo);
    fila.append(et, valor);
    el.append(fila);
  }

  // Plegado: lo que no hace falta para pagar.
  const mas = document.createElement("details");
  mas.className = "mas pago-mas";
  mas.dataset.pago = "detalles";
  mas.open = o.abierto === true;
  const resumen = document.createElement("summary");
  // En la hoja, un botón de tono con su ícono, nunca un texto subrayado.
  if (o.enHoja) resumen.dataset.ico = "mas";
  resumen.textContent = t("pagoMasDetalles");
  mas.append(resumen);
  for (const x of p.detalles) {
    const parrafo = document.createElement("p");
    parrafo.className = "pago-detalle";
    parrafo.textContent = poner(x);
    mas.append(parrafo);
  }
  // La nota numérica de la orden (`memoId`): para quien paga desde un exchange que solo acepta memos de números. Va
  // plegada porque casi nadie la necesita: la nota de texto es la que vale, y esta no la reemplaza sino que acompaña.
  dato(mas, { dato: "memoId", etiqueta: t("pagoMemoNumRotulo"), valor: p.memoId, copia: p.memoId });
  const usoMemo = document.createElement("p");
  usoMemo.className = "pago-detalle";
  usoMemo.textContent = t("pagoMemoNumUso");
  mas.append(usoMemo);
  el.append(mas);
  return el;
}

/** Un panel ya armado, con lo que lo reconoce: `orden` son los datos de la orden y `clave` es todo lo que muestra. */
export interface PanelArmado {
  orden: string;
  clave: string;
  el: HTMLElement;
}

/**
 * El panel de esta orden: el mismo elemento mientras no cambie nada de lo que muestra (la orden, el idioma, el cambio,
 * el renglón del saldo, lo plegado en Más detalles y el aparato). Si cambia algo, por ejemplo cuando después de No
 * llegó se suman casos a Más detalles, o cuando llega una parte y el monto pasa a ser lo que falta, se arma de nuevo, y
 * si es la misma orden, Más detalles y el pliegue de los datos quedan abiertos o cerrados como estaban. Que ya se tocó
 * Abrir en mi app de pagos se recuerda mientras sea la misma orden con el mismo enlace: con lo que falta de un pago a
 * medias, hay que volver a abrir la app. `previo`: el que ya se armó.
 */
export function panelDeLaOrden(
  previo: PanelArmado | null,
  p: PanelDePago,
  idioma: string,
  o: { alCambiar?: (e: Event) => void; vigencia?: number; enHoja?: boolean; abrirPrincipal?: boolean; alSinForma?: () => void } = {},
): PanelArmado {
  const celular = esCelular();
  const enHoja = o.enHoja === true;
  const abrirPrincipal = o.abrirPrincipal !== false;
  const orden = `${p.nota}|${p.destino}|${p.vence}|${p.memoId}`;
  const clave = `${orden}|${p.usdc}|${p.enlace}|${p.correo}|${p.cambio ? "qr" : ""}|${p.detalles.map((x) => x.clave).join(",")}|${JSON.stringify(p.saldo ?? null)}|${idioma}|${o.vigencia ?? ""}|${celular ? "celular" : "compu"}`;
  // Con lo mismo, el mismo panel: si cambió la principal del pie, Abrir cambia de forma ahí mismo, sin rearmar nada.
  if (previo?.clave === clave) {
    ponerLaPrincipal(previo.el, abrirPrincipal, enHoja);
    return previo;
  }
  const misma = previo?.orden === orden ? previo.el : null;
  const abierto = misma?.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]')?.open === true;
  const datosAbiertos = misma?.querySelector<HTMLDetailsElement>('details[data-pago="datos"]')?.open === true;
  // Ya tocada, se haya abierto una app o no: no vuelve a ser la principal mientras el enlace sea el mismo.
  const tocada = misma?.dataset.app === "abierta" || misma?.dataset.app === "sin-app";
  const abrio = tocada && misma?.querySelector("a[data-pago='app']")?.getAttribute("href") === p.enlace;
  const el = armarPanelDePago(p, { ...o, abierto, datosAbiertos, abrio, celular, abrirPrincipal });
  // Si se estaba mirando si se abrió la app, la espera sigue en el panel nuevo.
  if (previo) pasarLaMirada(previo.el, el, misma !== null, enHoja);
  // Una orden nueva con Abrir de principal: que se vea sin tener que buscarlo.
  if (misma === null && el.dataset.app === "principal") llevarAbrirALaVista(el);
  return { orden, clave, el };
}
