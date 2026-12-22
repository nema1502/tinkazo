import { expect } from "vitest";
import { OFERTA_BANDERAS, OFERTA_FUENTE, PREGUNTA_FUENTE, SHOW, TEXTO, TOCABLE, VENTANAS } from "../../scripts/lib/momento-reglas.mjs";
import { QUIETO_MS, TECLAS_DEL_PRESENTADOR } from "./teclas-de-presentacion";

/**
 * La guardia del momento del sorteo (`docs/ux.md`, principio 9 y la sección El momento del sorteo), para las pruebas que recorren
 * el sello, el sorteo y el celular de quien se anota (`momento-*.test.ts`). Nada de esto se importa desde la página.
 *
 * Desde el toque de Sellar o de Sortear hasta que se cierra el resultado en grande no aparece nada que la persona no haya visto
 * antes. La guardia se abre justo antes del toque y anota todo lo que aparece desde ahí:
 *
 * - `dialogo`: una ventana de la página que no estaba a la vista (`role=dialog`, `role=alertdialog`, `aria-modal`, un `dialog`
 *   abierto o el fondo de las ventanas del sitio, `.modal-back`);
 * - `ventana`: `window.open`;
 * - `pagina`: un cambio de página (una navegación, o un `history.pushState` a otra ruta);
 * - `crear-llave`: `navigator.credentials.create`, siempre;
 * - `llave-sin-preparar`: `navigator.credentials.get` sin una llave ya preparada (con ella, es el desbloqueo y vale);
 * - `desbloqueo-de-mas`: un segundo `navigator.credentials.get` con la llave ya preparada: solo vale un desbloqueo;
 * - `permiso`: `Notification.requestPermission`, la ubicación, la cámara o el micrófono;
 * - `compartir`: `navigator.share`;
 * - `alerta`: `alert`, `confirm` o `prompt`;
 * - `marco`: un marco (iframe) nuevo, como el aviso de ingreso de otro sitio, o una carga nueva en uno que ya estaba;
 * - `oferta`: un botón o enlace nuevo a la vista que ofrece comprar, pagar, un cupón, un plan o más sorteos;
 * - `pregunta`: cualquier texto nuevo a la vista (div, span, títulos, etiquetas) que tenga una pregunta en cualquier oración
 *   sin ser una ventana, sin contar el texto de sus botones. Una pregunta que ya estaba en la página antes del toque no cuenta
 *   aunque se muestre o se traduzca después;
 * - `preparar-aparato` y `proveedor`: lo anotan los simulacros (`anotar`) cuando les piden preparar el aparato para la llave, o
 *   abrir Google o el ingreso del proveedor de cuentas;
 * - `billetera`: la ventana de una billetera propia para aprobar (la anota el simulacro de la billetera con `anotar`), que vale
 *   antes del show y nunca durante el anuncio (`billeteraPermitida`);
 * - `aviso-en-grande`: con el resultado en grande a la vista, un aviso (`role=alert`) o un botón nuevo encima de quien ganó.
 *
 * Lo que cuenta como ventana, oferta, pregunta, marco y show es lo mismo que mira el auditor en Chrome (`scripts/lib/momento-reglas.mjs`).
 *
 * La única excepción es la de las teclas del control de presentación (`LA_UNICA_EXCEPCION`, issue #714): pasado el anuncio, con
 * el resultado quieto, tocan el Siguiente premio que ya está a la vista. En cualquier otro momento no hacen nada.
 */

export type QueAparecio =
  | "dialogo"
  | "ventana"
  | "pagina"
  | "crear-llave"
  | "llave-sin-preparar"
  | "desbloqueo-de-mas"
  | "permiso"
  | "compartir"
  | "alerta"
  | "marco"
  | "oferta"
  | "pregunta"
  | "preparar-aparato"
  | "proveedor"
  | "billetera"
  | "aviso-en-grande";

export interface Aparicion {
  que: QueAparecio;
  detalle: string;
}

export interface OpcionesDeLaGuardia {
  /** Este aparato tiene una llave ya preparada: su `navigator.credentials.get` es el desbloqueo y vale. */
  llavePreparada?: boolean;
  /** La aprobación de una billetera propia ya conectada vale (antes del show). */
  billeteraPermitida?: boolean;
  /** Lo que se mira como resultado en grande: ahí, además, un aviso o un botón nuevo cuentan. */
  grande?: string;
  /**
   * Lo que es el show mismo (la espera en grande, la tarjeta del juego, la cortina, el estadio, el resultado en grande): el
   * elemento que lo arma no es algo nuevo. Una ventana, un fondo de ventana o un `role=dialog` metido adentro sí lo es.
   */
  parteDelShow?: string;
}

export interface Guardia {
  readonly apariciones: Aparicion[];
  /** Cuántos desbloqueos valen de una llave ya preparada (solo el primero). */
  readonly desbloqueos: number;
  /** Lo que avisa un simulacro (la ventana de una billetera propia). */
  anotar(a: Aparicion): void;
  /** Cambia lo que vale desde ahora (por ejemplo, la billetera deja de valer cuando empieza el show). */
  cambiar(o: OpcionesDeLaGuardia): void;
  /** Mira la página una vez más, deja todo como estaba y devuelve lo que apareció. */
  soltar(): Aparicion[];
}

/** Lo que el show usa: el de las pruebas del sorteo y el del auditor. */
export const SHOW_DEL_SORTEO = SHOW;

/** Lo que ofrece comprar, pagar, un cupón, un plan o más sorteos, en los dos idiomas. */
export const OFERTA = new RegExp(OFERTA_FUENTE, OFERTA_BANDERAS);
/** Una pregunta a la persona fuera de una ventana. */
export const PREGUNTA = new RegExp(PREGUNTA_FUENTE, "u");

/** Si el elemento se ve: está en la página y ni él ni nadie arriba está escondido. */
function seVe(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && e.hidden) return false;
    if (e.getAttribute("aria-hidden") === "true" && e !== el) return false;
    const estilo = e instanceof HTMLElement ? getComputedStyle(e) : null;
    if (estilo && (estilo.display === "none" || estilo.visibility === "hidden")) return false;
  }
  return true;
}

const nombreDe = (el: Element): string => {
  const id = el.id ? `#${el.id}` : "";
  const clase = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).join(".")}` : "";
  const rol = el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : "";
  const texto = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
  return `${el.tagName.toLowerCase()}${id}${clase}${rol}${texto ? ` "${texto}"` : ""}`;
};

/** Cambia una propiedad de un objeto por otra y devuelve cómo volver atrás. Si no se puede cambiar, no hace nada. */
function reemplazar(obj: object | undefined | null, clave: string, valor: unknown): () => void {
  if (!obj) return () => undefined;
  const antes = Object.getOwnPropertyDescriptor(obj, clave);
  try {
    Object.defineProperty(obj, clave, { value: valor, configurable: true, writable: true });
  } catch {
    return () => undefined;
  }
  return () => {
    if (antes) Object.defineProperty(obj, clave, antes);
    else delete (obj as Record<string, unknown>)[clave];
  };
}

/** Abre la guardia justo antes del toque. */
export function abrirGuardia(o: OpcionesDeLaGuardia = {}): Guardia {
  let opciones = { ...o };
  const apariciones: Aparicion[] = [];
  const anotar = (a: Aparicion): void => {
    if (a.que === "billetera" && opciones.billeteraPermitida) return;
    apariciones.push(a);
  };

  // Lo que ya se veía antes del toque no es nuevo.
  const vistas = new Set<Element>([...document.querySelectorAll(VENTANAS)].filter(seVe));
  const botonesDeAntes = new Set<Element>([...document.querySelectorAll(TOCABLE)].filter(seVe));
  /** Lo que dice el elemento con sus propios nodos de texto, sin contar el texto de sus botones ni de sus hijos. */
  const textoPropio = (el: Element): string =>
    [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  /** Los elementos que tienen un nodo de texto propio no vacío, sin recorrer todo el árbol de etiquetas. */
  const elementosConTexto = (): Element[] => {
    const out = new Set<Element>();
    if (!document.body) return [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!(n.textContent ?? "").trim()) continue;
      const p = (n as Text).parentElement;
      if (!p || p.matches("script, style, noscript, textarea")) continue;
      out.add(p);
    }
    return [...out];
  };
  /**
   * De cada elemento con texto propio, lo que decía antes del toque y si se veía. Una pregunta que ya estaba a la vista y
   * sigue igual no es nueva; una que cambió a otra pregunta sí. Un oculto que se muestra con el mismo texto sí se anota: es
   * justo la aparición que la regla quiere frenar. Si un oculto se muestra con otro texto (una traducción), no cuenta.
   */
  const textosDeAntes = new Map<Element, { texto: string; visible: boolean }>(
    elementosConTexto().map((p) => [p, { texto: textoPropio(p), visible: seVe(p) }]),
  );
  /** Si el elemento es el botón o enlace mismo, o parte del rótulo de un botón: los botones los mira la regla de ofertas. */
  const esTextoDelControl = (el: Element): boolean => {
    const control = el.closest(TOCABLE);
    if (!control) return false;
    return control === el || control.tagName === "BUTTON";
  };
  /** Las preguntas dentro del show (el relator del estadio, la espera) no son preguntas nuevas: el show habla solo. */
  const esDelShow = (el: Element): boolean => !!el.closest(SHOW) || !!el.closest("#commentary, #commentary-sr");
  /** De cada marco, la dirección que cargaba antes del toque: una carga nueva en uno que ya estaba es nueva. */
  const marcosDeAntes = new WeakSet<Element>([...document.querySelectorAll("iframe, frame")]);
  const fuentesDeMarcos = new WeakMap<Element, string>(
    [...document.querySelectorAll("iframe, frame")].map((el) => [el, el.getAttribute("src") ?? ""]),
  );
  const anotadas = new Set<Element>();
  let suelta = false;
  /** De cada resultado en grande, lo que traía cuando apareció (su Cerrar, lo que sigue) y si ya se veía. */
  const grandesVistas = new WeakSet<Element>();
  const traiaLaGrande = new Map<Element, boolean>();
  const mirarGrande = (): void => {
    const sel = opciones.grande;
    if (!sel) return;
    for (const g of document.querySelectorAll(sel)) {
      if (!seVe(g)) continue;
      if (!grandesVistas.has(g)) {
        grandesVistas.add(g);
        for (const el of g.querySelectorAll(TOCABLE)) traiaLaGrande.set(el, seVe(el));
      }
      // Un aviso encima de quien ganó no vale nunca, aunque haya llegado con la pantalla. Un botón, si no estaba a la vista.
      for (const el of g.querySelectorAll(`[role='alert'], ${TOCABLE}`)) {
        if (anotadas.has(el) || !seVe(el)) continue;
        if (el.getAttribute("role") !== "alert" && traiaLaGrande.get(el) === true) continue;
        anotadas.add(el);
        anotar({ que: "aviso-en-grande", detalle: nombreDe(el) });
      }
    }
  };
  // Solo el elemento que arma el show: lo que cuelga adentro (una ventana, un fondo, un `role=dialog`) cuenta igual.
  const delShow = (el: Element): boolean => !!opciones.parteDelShow && el.matches(opciones.parteDelShow);
  const mirar = (): void => {
    // Un aviso que llega con el documento ya desarmado (la prueba terminó) no tiene nada que mirar.
    if (suelta || typeof document === "undefined") return;
    mirarGrande();
    for (const el of document.querySelectorAll(VENTANAS)) {
      if (vistas.has(el) || anotadas.has(el) || delShow(el) || !seVe(el)) continue;
      // El fondo y su tarjeta son la misma ventana: se anota una vez.
      if ([...anotadas].some((x) => x.contains(el))) continue;
      anotadas.add(el);
      anotar({ que: "dialogo", detalle: nombreDe(el) });
    }
    for (const el of document.querySelectorAll("iframe, frame")) {
      const src = el.getAttribute("src") ?? "";
      if (!marcosDeAntes.has(el)) {
        marcosDeAntes.add(el);
        fuentesDeMarcos.set(el, src);
        anotar({ que: "marco", detalle: nombreDe(el) + (src ? ` ${src}` : "") });
      } else if (fuentesDeMarcos.get(el) !== src) {
        fuentesDeMarcos.set(el, src);
        anotar({ que: "marco", detalle: nombreDe(el) + (src ? ` ${src}` : "") });
      }
    }
    for (const el of document.querySelectorAll(TOCABLE)) {
      if (botonesDeAntes.has(el) || anotadas.has(el) || !seVe(el)) continue;
      if ([...anotadas].some((x) => x.contains(el))) continue;
      if (!OFERTA.test(el.textContent ?? "")) continue;
      anotadas.add(el);
      anotar({ que: "oferta", detalle: nombreDe(el) });
    }
    for (const el of elementosConTexto()) {
      if (anotadas.has(el)) continue;
      const texto = textoPropio(el);
      if (!texto || !PREGUNTA.test(texto)) continue;
      if (esDelShow(el) || esTextoDelControl(el) || !seVe(el)) continue;
      const antes = textosDeAntes.get(el);
      if (antes && antes.visible && antes.texto === texto) continue;
      if (antes && !antes.visible && antes.texto !== texto) continue;
      if ([...anotadas].some((x) => x.contains(el))) continue;
      anotadas.add(el);
      anotar({ que: "pregunta", detalle: nombreDe(el) });
    }
  };
  const observador = new MutationObserver(mirar);
  observador.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "style", "class", "open", "role", "aria-modal", "aria-hidden", "src"] });

  const volver: Array<() => void> = [];
  const pila = (): string => (new Error().stack ?? "").split("\n").slice(3, 5).join(" ").trim();
  volver.push(reemplazar(window, "open", (url?: string | URL) => {
    anotar({ que: "ventana", detalle: `window.open(${String(url ?? "")})` });
    return null;
  }));
  for (const nombre of ["alert", "confirm", "prompt"] as const) {
    volver.push(reemplazar(window, nombre, (texto?: unknown) => {
      anotar({ que: "alerta", detalle: `${nombre}(${String(texto ?? "").slice(0, 60)})` });
      return nombre === "confirm" ? false : nombre === "prompt" ? null : undefined;
    }));
  }
  let desbloqueos = 0;
  const nav = navigator as Navigator & { credentials?: CredentialsContainer };
  const credenciales = nav.credentials;
  const getDeVerdad = credenciales?.get?.bind(credenciales);
  const createDeVerdad = credenciales?.create?.bind(credenciales);
  const credencialesDeLaGuardia = {
    create: (op?: CredentialCreationOptions) => {
      anotar({ que: "crear-llave", detalle: `navigator.credentials.create ${pila()}` });
      return createDeVerdad ? createDeVerdad(op) : Promise.reject(Object.assign(new Error("NotAllowedError"), { name: "NotAllowedError" }));
    },
    get: (op?: CredentialRequestOptions) => {
      if (!opciones.llavePreparada) anotar({ que: "llave-sin-preparar", detalle: `navigator.credentials.get ${pila()}` });
      else if (desbloqueos === 0) desbloqueos++;
      else anotar({ que: "desbloqueo-de-mas", detalle: `navigator.credentials.get ${pila()}` });
      return getDeVerdad ? getDeVerdad(op) : Promise.reject(Object.assign(new Error("NotAllowedError"), { name: "NotAllowedError" }));
    },
    store: credenciales?.store?.bind(credenciales),
    preventSilentAccess: credenciales?.preventSilentAccess?.bind(credenciales),
  };
  volver.push(reemplazar(nav, "credentials", credencialesDeLaGuardia));
  volver.push(reemplazar(nav, "share", (d?: ShareData) => {
    anotar({ que: "compartir", detalle: `navigator.share(${String(d?.url ?? d?.text ?? "")})` });
    return Promise.reject(Object.assign(new Error("AbortError"), { name: "AbortError" }));
  }));
  const permiso = (cual: string) => () => {
    anotar({ que: "permiso", detalle: cual });
    return Promise.resolve("denied");
  };
  const g = globalThis as { Notification?: { requestPermission?: unknown } };
  const notificacionDeAntes = Object.getOwnPropertyDescriptor(globalThis, "Notification");
  if (g.Notification) volver.push(reemplazar(g.Notification, "requestPermission", permiso("Notification.requestPermission")));
  else {
    Object.defineProperty(globalThis, "Notification", { value: { permission: "default", requestPermission: permiso("Notification.requestPermission") }, configurable: true, writable: true });
    volver.push(() => {
      if (notificacionDeAntes) Object.defineProperty(globalThis, "Notification", notificacionDeAntes);
      else delete (globalThis as Record<string, unknown>).Notification;
    });
  }
  volver.push(reemplazar(nav, "geolocation", { getCurrentPosition: permiso("geolocation"), watchPosition: permiso("geolocation") }));
  volver.push(reemplazar(nav, "mediaDevices", { getUserMedia: permiso("getUserMedia"), getDisplayMedia: permiso("getDisplayMedia") }));
  // Un cambio de página: jsdom no navega, lo dice por la consola; y una ruta nueva con `history.pushState`.
  const errorDeConsola = console.error;
  volver.push(reemplazar(console, "error", (...a: unknown[]) => {
    const texto = a.map((x) => (x instanceof Error ? x.message : String(x))).join(" ");
    if (/Not implemented: navigation/i.test(texto)) anotar({ que: "pagina", detalle: texto.slice(0, 120) });
    else errorDeConsola.apply(console, a);
  }));
  const ruta = location.pathname;
  const pushDeVerdad = history.pushState.bind(history);
  volver.push(reemplazar(history, "pushState", (estado: unknown, titulo: string, url?: string | URL | null) => {
    if (url !== undefined && url !== null && new URL(String(url), location.href).pathname !== ruta) anotar({ que: "pagina", detalle: `history.pushState(${String(url)})` });
    pushDeVerdad(estado, titulo, url);
  }));
  const clicDeVerdad = HTMLAnchorElement.prototype.click;
  volver.push(reemplazar(HTMLAnchorElement.prototype, "click", function (this: HTMLAnchorElement) {
    const destino = this.getAttribute("href") ?? "";
    if (destino && !destino.startsWith("#") && !this.hasAttribute("download")) anotar({ que: this.target === "_blank" ? "ventana" : "pagina", detalle: `clic en <a href="${destino.slice(0, 80)}">` });
    else clicDeVerdad.call(this);
  }));

  return {
    apariciones,
    get desbloqueos() {
      return desbloqueos;
    },
    anotar,
    cambiar(nuevas) {
      opciones = { ...opciones, ...nuevas };
      mirar();
    },
    soltar() {
      if (!suelta) {
        mirar();
        suelta = true;
        observador.disconnect();
        for (const f of volver.reverse()) f();
      }
      return apariciones;
    },
  };
}

/**
 * La única excepción de la regla (issue #714): las teclas del control de presentación (la flecha derecha y Avance de página)
 * tocan Siguiente premio cuando el resultado ya está quieto, a la vista y con lugares de este resultado por mostrar, recién
 * `QUIETO_MS` después de que el cartel queda quieto (`teclas-de-presentacion.ts`). No abre nada nuevo: es el mismo botón que ya
 * está a la vista, y lo que sigue es el show del premio que sigue. En cualquier otro momento esas teclas no hacen nada, y lo
 * prueba `momento-teclas.test.ts` con `apretarLasTeclasDelPresentador` en cada paso del sorteo.
 */
export const LA_UNICA_EXCEPCION = {
  que: "Siguiente premio con el control de presentación",
  teclas: TECLAS_DEL_PRESENTADOR,
  quietoMs: QUIETO_MS,
  issue: "#714",
} as const;

/**
 * Aprieta las teclas del control de presentación donde está el foco, como un control inalámbrico, y devuelve lo que tocaron (sus
 * clics) y las que la página se quedó (`preventDefault`). Vacío es que no hicieron nada.
 */
export function apretarLasTeclasDelPresentador(): string[] {
  const tocado: string[] = [];
  const anotarClic = (e: Event): void => {
    tocado.push(`clic en ${e.target instanceof Element ? nombreDe(e.target) : String(e.target)}`);
  };
  document.addEventListener("click", anotarClic, true);
  try {
    for (const key of LA_UNICA_EXCEPCION.teclas) {
      const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      (document.activeElement ?? document.body).dispatchEvent(e);
      if (e.defaultPrevented) tocado.push(`${key} usada`);
    }
  } finally {
    document.removeEventListener("click", anotarClic, true);
  }
  return tocado;
}

/**
 * Lo que hoy no cumple la regla, cada cosa con su issue abierto. La lista solo puede achicarse: cada entrada se comprueba en su
 * caso, y si lo anotado deja de aparecer la prueba falla y pide sacarla. Lo que aparece sin estar acá también falla. Cada
 * entrada lleva el número de su issue: lo que la guardia encuentra sin un issue abierto no entra hasta que se abra el suyo.
 */
export interface Pendiente {
  /** El caso de la prueba (el nombre que le da `comprobarElMomento`). */
  caso: string;
  que: QueAparecio;
  /** Lo que aparece hoy, para encontrarlo en el detalle: una parte del texto o del nombre. */
  donde: RegExp;
  issue: `#${number}`;
  /** Cuántas veces puede aparecer como mucho en su caso; si aparece más, la prueba falla. */
  veces: number;
  /** Qué es, en palabras. */
  nota: string;
}

/** Lo que está mal en una lista de lo que hoy no cumple: una entrada sin issue, sin cuántas veces o dos para lo mismo. */
export function problemasDeLaLista(lista: readonly Pendiente[]): string[] {
  const problemas: string[] = [];
  const vistas = new Set<string>();
  for (const p of lista) {
    if (!/^#[1-9]\d*$/.test(String(p.issue))) problemas.push(`${p.caso}: ${p.que} va sin el número de su issue (${String(p.issue)}). Abrí el issue y anotalo.`);
    if (!Number.isInteger(p.veces) || p.veces < 1) problemas.push(`${p.caso}: ${p.que} no dice cuántas veces puede aparecer (${String(p.veces)}).`);
    const clave = `${p.caso}|${p.que}`;
    if (vistas.has(clave)) problemas.push(`${p.caso}: ${p.que} está dos veces.`);
    vistas.add(clave);
  }
  return problemas;
}

export const LO_QUE_HOY_NO_CUMPLE: readonly Pendiente[] = [
  // #557: el paso de la cuenta, preparar el aparato, Este sorteo cuenta y Se te acabaron salen al tocar Sellar. Van con el ingreso propio.
  {
    caso: "sellar con una cuenta nueva", que: "dialogo", donde: /Dejá tu cuenta lista/, issue: "#557", veces: 1,
    nota: "el paso de la cuenta se abre al tocar Sellar",
  },
  {
    caso: "sellar con la cuenta de antes en un aparato nuevo", que: "dialogo", donde: /Dejá tu cuenta lista/, issue: "#557", veces: 1,
    nota: "confirmar este navegador, en el paso de la cuenta, se abre al tocar Sellar",
  },
  {
    caso: "sellar en un navegador sin almacenamiento", que: "dialogo", donde: /Este sorteo cuenta|This draw counts/, issue: "#557", veces: 1,
    nota: "sin poder recordarla, la pregunta Este sorteo cuenta sale en cada toque de Sellar",
  },
  {
    caso: "sellar sin sorteos", que: "dialogo", donde: /sin-sorteos|Se te acabaron|You ran out/, issue: "#557", veces: 1,
    nota: "Se te acabaron los sorteos sale al tocar Sellar",
  },
  {
    caso: "sellar sin acceso", que: "dialogo", donde: /Dejá tu cuenta lista/, issue: "#557", veces: 1,
    nota: "el paso de la cuenta se abre al tocar Sellar para conseguir el acceso",
  },
  {
    caso: "sellar con la llave sin preparar", que: "dialogo", donde: /Confirmá que sos vos/, issue: "#557", veces: 1,
    nota: "preparar el aparato (Confirmá que sos vos, con Google) se ofrece al tocar Sellar",
  },
  {
    caso: "sellar con la llave sin preparar", que: "preparar-aparato", donde: /abrirAparato/, issue: "#557", veces: 1,
    nota: "al tocar Sellar se le pide al módulo de la llave preparar el aparato",
  },
  // El sello que falla porque a la cuenta le falta un paso (recuperarla, este navegador, activarla) abre Protegé tu cuenta, que es
  // el paso de la cuenta, encima de la sala que espera.
  {
    caso: "sellar y el sello pide proteger la cuenta", que: "dialogo", donde: /Dejá tu cuenta lista/, issue: "#557", veces: 1,
    nota: "el sello que falla por la cuenta abre el paso de la cuenta después del toque",
  },
  // La tarjeta final de la demo (h3 de .demo-fin) nace escondida en la página y se muestra al abrirse la sección del sorteo.
  // En el sitio la esconde la hoja de estilos salvo en la demo; en jsdom no se carga y la guardia la ve aparecer.
  {
    caso: "sortear con la ronda lista", que: "pregunta", donde: /Así de fácil|Lo hacemos con tu lista/, issue: "#705", veces: 1,
    nota: "la tarjeta final de la demo se muestra al abrir la sección del sorteo",
  },
  {
    caso: "el resultado en grande hasta que se cierra", que: "pregunta", donde: /Así de fácil|Lo hacemos con tu lista/, issue: "#705", veces: 1,
    nota: "la tarjeta final de la demo se muestra al abrir la sección del sorteo",
  },
  {
    caso: "la grabación falla durante el anuncio", que: "pregunta", donde: /Así de fácil|Lo hacemos con tu lista/, issue: "#705", veces: 1,
    nota: "la tarjeta final de la demo se muestra al abrir la sección del sorteo",
  },
  {
    caso: "la grabación pide proteger la cuenta durante el anuncio", que: "pregunta",
    donde: /Así de fácil|Lo hacemos con tu lista/, issue: "#705", veces: 1,
    nota: "la tarjeta final de la demo se muestra al abrir la sección del sorteo",
  },
  {
    caso: "sortear con una billetera propia", que: "pregunta", donde: /Así de fácil|Lo hacemos con tu lista/, issue: "#705", veces: 1,
    nota: "la tarjeta final de la demo se muestra al abrir la sección del sorteo",
  },
];

/**
 * Lo que todavía aparece después del toque con la mesa por momentos (`?ficha=momentos`, #626): la lista de arriba sin lo que la mesa
 * ya no abre. Este sorteo cuenta no se pregunta (el modo está a la vista en su ficha), Se te acabaron es una línea junto a la tecla,
 * y preparar el aparato no se ofrece. Lo que queda es de cuando el toque llega antes de que se sepa el estado de la cuenta: si se
 * sabía, la tecla ya decía otra cosa (`momentos/antes-del-toque.ts`).
 */
const YA_NO_CON_LA_MESA: readonly string[] = ["sellar en un navegador sin almacenamiento", "sellar sin sorteos", "sellar con la llave sin preparar"];
export const LO_QUE_NO_CUMPLE_CON_LA_MESA: readonly Pendiente[] = LO_QUE_HOY_NO_CUMPLE.filter((p) => !YA_NO_CON_LA_MESA.includes(p.caso));

/**
 * Compara lo que apareció en un caso con lo que hoy no cumple: falla con lo nuevo, con lo que aparece más veces de las que la
 * entrada dice y con lo anotado que ya no aparece. `lista` es para las pruebas de la propia guardia.
 */
export function comprobarElMomento(caso: string, apariciones: readonly Aparicion[], lista: readonly Pendiente[] = LO_QUE_HOY_NO_CUMPLE): void {
  const malEscrita = problemasDeLaLista(lista);
  const delCaso = lista.filter((p) => p.caso === caso);
  const nuevas = apariciones.filter((a) => !delCaso.some((p) => p.que === a.que && p.donde.test(a.detalle)));
  const cuentaDeCadaUna = delCaso.map((p) => ({ p, cuantas: apariciones.filter((a) => a.que === p.que && p.donde.test(a.detalle)).length }));
  const deMas = cuentaDeCadaUna.filter((x) => x.cuantas > x.p.veces);
  const yaCumple = cuentaDeCadaUna.filter((x) => x.cuantas === 0).map((x) => x.p);
  const mensaje = [
    ...malEscrita,
    ...nuevas.map((a) => `${caso}: apareció ${a.que} después del toque (${a.detalle}). Si es nuevo y no se arregla en este cambio, va en LO_QUE_HOY_NO_CUMPLE con su issue.`),
    ...deMas.map((x) => `${caso}: apareció ${x.p.que} ${x.cuantas} veces y la lista solo permite ${x.p.veces} (${x.p.nota}, ${x.p.issue}).`),
    ...yaCumple.map((p) => `${caso}: ya no aparece ${p.que} (${p.nota}, ${p.issue}). Sacá esa entrada de LO_QUE_HOY_NO_CUMPLE: la lista solo se achica.`),
  ];
  expect(mensaje, mensaje.join("\n")).toEqual([]);
}

/** Cómo terminó el tramo del toque (`recorrerElToque`). */
export interface TramoDelToque {
  /** Las ventanas que se abrieron esperando a la persona y la prueba cerró para seguir mirando, por su título. */
  cerradas: string[];
  /** Lo que lanzó el toque, si lanzó. */
  error?: unknown;
}

const tituloDe = (v: Element): string => {
  const card = v.matches(".modal-back") ? (v.querySelector('[role="dialog"], [role="alertdialog"]') ?? v) : v;
  const id = card.getAttribute("aria-labelledby");
  const t = (id ? document.getElementById(id) : null) ?? card.querySelector("h1, h2, h3, legend");
  return ((t ?? card).textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
};

/** La ventana de arriba de todo que está esperando a la persona (no el show, ni una que ya estaba antes del toque). */
function ventanaQueEspera(antes: ReadonlySet<Element>): Element | null {
  const abiertas = [...document.querySelectorAll(VENTANAS)].filter((v) => !antes.has(v) && !v.matches(SHOW) && seVe(v) && !v.parentElement?.closest(VENTANAS));
  return abiertas[abiertas.length - 1] ?? null;
}

/** Cierra una ventana como la persona que no quiere seguir por ahí: su cruz, su Volver o su Ahora no, y si no tiene, Escape. */
function cerrarVentana(v: Element): void {
  const boton = v.querySelector<HTMLElement>('[data-dlg="x"], .acct-x, .modal-x, [data-cerrar], [data-volver], [data-ahora-no]');
  if (boton) {
    boton.click();
    return;
  }
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  (v.querySelector('[role="dialog"]') ?? v).dispatchEvent(escape);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

/**
 * El toque y todo su tramo, hasta un estado final: no corta en la primera cosa que aparece. Corre `toque` y, mientras no termina,
 * cada ventana que se abre esperando a la persona se deja quieta un momento (`quietoMs`, para que la guardia la vea entera) y se
 * cierra como lo haría quien no quiere seguir por ahí, así lo que viene después también se mira. Termina cuando el toque termina
 * (sellada y esperando, o el error que frena). Si no termina en `topeMs`, o una ventana no se deja cerrar, lanza diciendo qué
 * quedó a la vista (`motivo`).
 */
export async function recorrerElToque(toque: () => Promise<unknown>, o: { topeMs?: number; quietoMs?: number; motivo?: () => string } = {}): Promise<TramoDelToque> {
  const topeMs = o.topeMs ?? 15_000;
  const quietoMs = o.quietoMs ?? 60;
  const antes = new Set([...document.querySelectorAll(VENTANAS)].filter(seVe));
  const tramo: TramoDelToque = { cerradas: [] };
  let termino = false;
  void toque().then(
    () => void (termino = true),
    (e: unknown) => {
      tramo.error = e;
      termino = true;
    },
  );
  const inicio = Date.now();
  const vistaDesde = new Map<Element, number>();
  const intentos = new Map<Element, number>();
  const queQuedo = (): string => {
    const abiertas = [...document.querySelectorAll(VENTANAS)].filter((v) => !v.matches(SHOW) && seVe(v)).map(tituloDe);
    return [abiertas.length ? `a la vista: ${abiertas.join(", ")}` : "ninguna ventana a la vista", tramo.cerradas.length ? `cerradas antes: ${tramo.cerradas.join(", ")}` : "", o.motivo?.() ?? ""].filter(Boolean).join(". ");
  };
  while (!termino) {
    await new Promise((r) => setTimeout(r, 10));
    if (termino) break;
    const v = ventanaQueEspera(antes);
    if (v) {
      const desde = vistaDesde.get(v) ?? Date.now();
      vistaDesde.set(v, desde);
      if (Date.now() - desde >= quietoMs) {
        const n = (intentos.get(v) ?? 0) + 1;
        intentos.set(v, n);
        if (n > 3) throw new Error(`El toque se colgó: la ventana ${tituloDe(v)} no se deja cerrar. ${queQuedo()}`);
        if (n === 1) tramo.cerradas.push(tituloDe(v));
        vistaDesde.set(v, Date.now());
        cerrarVentana(v);
        continue;
      }
    }
    if (Date.now() - inicio > topeMs) throw new Error(`El toque se colgó: no llegó a un estado final en ${Math.round(topeMs / 1000)} s. ${queQuedo()}`);
  }
  // Lo que llega justo después de terminar (un aviso que se pinta en la vuelta siguiente) también es del tramo.
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  return tramo;
}
