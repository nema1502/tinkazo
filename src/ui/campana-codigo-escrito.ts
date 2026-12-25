/**
 * El código que muestra quien ganó, escrito en la compu de la marca (issue 848): un solo campo grande. Con la cuarta cifra se comprueba
 * solo, y la sala contesta de quién es. Acá nunca llegó ningún código: lo sabe quien está adelante, y por eso prueba que es esa persona.
 *
 * El momento del sorteo no se interrumpe (docs/ux.md): mientras corre el show, con el resultado en grande a la vista o con premios por
 * mostrar, el campo no está. Aparece cuando la pantalla vuelve al panel, con el cursor puesto.
 *
 * Los códigos mal seguidos los cuenta la sala: acá solo se dice cuánto falta para probar otro. Lo que se escribe no se guarda, no va en
 * ninguna dirección y no queda en ningún registro.
 */
import "../campana/codigo-escrito.css";
import type { CodigoProbado } from "../sala/campana-premios";

/** Cuánto se espera para volver a mirar si terminó el show. */
const MIRAR_EL_SHOW_MS = 400;
/** Cuánto queda a la vista el código que abrió, en verde, antes de dejar el campo vacío para el que sigue. */
export const QUEDA_EL_BUENO_MS = 1_200;
const CIFRAS = 4;

export interface DepsDelCodigoEscrito {
  tx: (clave: string) => string;
  fmt: (clave: string, valores: Record<string, string | number>) => string;
  esperar: (f: () => void, ms: number) => () => void;
  probar: (codigo: string) => Promise<CodigoProbado>;
  /** Ese puesto quedó abierto: el panel lo muestra. Devuelve lo que se dice de esa persona. */
  alAbrir: (puesto: number) => string;
  /** Si hay un sorteo a la vista: ahí el campo no va. */
  enPlenoSorteo: () => boolean;
  /** El show terminó o empezó: hay que dibujar de nuevo. */
  alCambiar: () => void;
}

export interface CodigoEscrito {
  el: HTMLElement;
  /** Lo muestra o lo esconde. Al aparecer pone el cursor, salvo que haya una ventana encima o alguien esté escribiendo en otro lado. */
  pintar: (ver: boolean) => void;
  /** Pone el cursor. `false` si el campo no está a la vista. */
  enfocar: () => boolean;
  /** Deja el campo como nuevo: es otra campaña. */
  olvidar: () => void;
  detener: () => void;
}

/** Cuánto dura el festejo de una fila que se abre: es un saludo corto, no otro show. */
const DURA_LA_FIESTA_MS = 1_100;

/**
 * Se abrió el premio de esa persona: unos papelitos salen de su fila y se van solos. Es un dibujo y nada más: no tapa ni se toca, el lector
 * de pantalla no lo ve, y con el movimiento reducido no está. Va aparte de la fila, que se vuelve a dibujar con cada respuesta de la sala.
 */
export function festejarLaFila(fila: HTMLElement): void {
  if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true) return;
  document.querySelector(".cpo-fiesta")?.remove();
  const donde = fila.getBoundingClientRect();
  const fiesta = document.createElement("div");
  fiesta.className = "cpo-fiesta";
  fiesta.setAttribute("aria-hidden", "true");
  fiesta.style.left = `${donde.left}px`;
  fiesta.style.top = `${donde.top}px`;
  fiesta.style.width = `${donde.width}px`;
  // Repartidos por su lugar y sin azar: cada vez es igual.
  for (let i = 0; i < 26; i++) {
    const p = document.createElement("i");
    p.style.setProperty("--x", `${((i * 37 + 7) % 100) - 50}`);
    p.style.setProperty("--y", `${-(60 + ((i * 53) % 90))}px`);
    p.style.setProperty("--g", `${((i * 97) % 5) * 90 - 180}deg`);
    p.dataset.c = String(i % 4);
    fiesta.append(p);
  }
  document.body.append(fiesta);
  window.setTimeout(() => fiesta.remove(), DURA_LA_FIESTA_MS);
}

type Estado = "escribiendo" | "mirando" | "abriendo" | "bien" | "mal" | "espera" | "red";

export function crearCodigoEscrito(deps: DepsDelCodigoEscrito): CodigoEscrito {
  const el = document.createElement("form");
  el.id = "cpo-codigo";
  el.className = "cpo-codigo";
  el.hidden = true;
  el.noValidate = true;
  const etiqueta = document.createElement("label");
  etiqueta.htmlFor = "cpo-codigo-campo";
  const caja = document.createElement("div");
  caja.className = "cpo-codigo-caja";
  const campo = document.createElement("input");
  campo.id = "cpo-codigo-campo";
  campo.type = "text";
  campo.inputMode = "numeric";
  campo.autocomplete = "off";
  campo.spellcheck = false;
  campo.setAttribute("aria-describedby", "cpo-codigo-dice");
  // Las cuatro casillas son el dibujo de lo que está escrito: el campo de verdad es uno solo y va encima.
  const casillas = Array.from({ length: CIFRAS }, () => {
    const c = document.createElement("span");
    c.className = "cpo-codigo-casilla";
    c.setAttribute("aria-hidden", "true");
    return c;
  });
  caja.append(...casillas, campo);
  const dice = document.createElement("p");
  dice.id = "cpo-codigo-dice";
  dice.className = "cpo-codigo-dice";
  dice.setAttribute("role", "status");
  const otraVez = document.createElement("button");
  otraVez.type = "submit";
  otraVez.className = "ghost";
  otraVez.hidden = true;
  el.append(etiqueta, caja, dice, otraVez);

  let estado: Estado = "escribiendo";
  /** Lo escrito cuando la sala contestó: lo que se teclee después empieza un código nuevo. */
  let contestado: string | null = null;
  /** Lo último que se dijo, para volver a escribirlo en el otro idioma. */
  let dicho: () => string = () => "";
  let pararEspera: (() => void) | null = null;
  let pararShow: (() => void) | null = null;
  /** El panel lo pide: falta abrir alguna fila. Con la última recién abierta ya no, y el código bueno se queda un momento a la vista. */
  let pedido = false;
  /** Una respuesta de antes de olvidar no dice nada de esta campaña. */
  let vuelta = 0;

  function dibujar(): void {
    el.dataset.estado = estado;
    const cifras = campo.value;
    casillas.forEach((c, i) => {
      const cifra = cifras[i] ?? "";
      if (c.textContent !== cifra) c.textContent = cifra;
      c.toggleAttribute("data-sigue", i === cifras.length && estado !== "mirando" && estado !== "espera");
    });
    campo.readOnly = estado === "mirando" || estado === "espera" || !pedido;
    caja.setAttribute("aria-busy", String(estado === "mirando"));
    if (estado === "mal") campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
    otraVez.hidden = estado !== "red";
    const texto = dicho();
    if (dice.textContent !== texto) dice.textContent = texto;
  }

  function pasar(a: Estado, que: () => string = () => ""): void {
    pararEspera?.();
    pararEspera = null;
    estado = a;
    dicho = que;
    contestado = a === "mal" || a === "bien" ? campo.value : null;
    dibujar();
  }

  /** El campo vacío, listo para otro código. */
  function vaciar(): void {
    campo.value = "";
    pasar("escribiendo");
  }

  async function comprobar(): Promise<void> {
    const codigo = campo.value;
    if (codigo.length !== CIFRAS || estado === "mirando" || estado === "espera") return;
    const mia = ++vuelta;
    pasar("mirando", () => deps.tx("cpoCargando"));
    const r = await deps.probar(codigo).catch((): CodigoProbado => "red");
    if (mia !== vuelta) return;
    if (typeof r === "object" && "puesto" in r) {
      // El panel se vuelve a dibujar adentro de esta llamada: con la última fila abierta, el campo no se va antes de decir de quién es.
      estado = "abriendo";
      const de = deps.alAbrir(r.puesto);
      pasar("bien", () => de);
      pararEspera = deps.esperar(() => {
        // Si ya se escribió otro, o el show empezó, no se toca nada.
        if (estado !== "bien") return;
        campo.value = "";
        contestado = null;
        estado = "escribiendo";
        if (pedido) return dibujar();
        dicho = () => "";
        deps.alCambiar();
      }, QUEDA_EL_BUENO_MS);
    } else if (typeof r === "object") {
      pasar("espera", () => deps.fmt("cpoCodigoEspera", { s: r.esperaS }));
      pararEspera = deps.esperar(() => {
        const tenia = document.activeElement === campo;
        vaciar();
        if (tenia) campo.focus();
      }, r.esperaS * 1000);
    } else if (r === "sin-ruta") {
      // En esta campaña el código dejó de abrir el premio, y el panel ya lo sabe: el campo se va con él.
      vaciar();
    } else if (r === "no-es") {
      pasar("mal", () => deps.tx("cpoCodigoNoEs"));
    } else pasar("red", () => deps.tx("cpoSinConexion"));
  }

  campo.addEventListener("input", (e) => {
    if (estado === "mirando" || estado === "espera") return;
    let cifras = campo.value.replace(/[^0-9]/g, "");
    // Después de una respuesta, lo que se teclea es otro código: el de antes se va entero, sin tener que borrarlo.
    if (contestado !== null && cifras.startsWith(contestado)) cifras = cifras.slice(CIFRAS);
    else if (contestado !== null && (e as InputEvent).inputType?.startsWith("delete")) cifras = "";
    campo.value = cifras.slice(0, CIFRAS);
    pasar("escribiendo");
    if (campo.value.length === CIFRAS) void comprobar();
  });
  // Se escribe siempre al final: con un toque en medio de las casillas, la cifra que sigue entraba entre las otras y el código era otro.
  const alFinal = (): void => {
    const n = campo.value.length;
    if (campo.selectionStart !== n || campo.selectionEnd !== n) campo.setSelectionRange(n, n);
  };
  for (const que of ["focus", "click", "select", "keyup"]) campo.addEventListener(que, alFinal);
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    // Con el botón de probar de nuevo a punto de irse, el foco vuelve al campo.
    if (document.activeElement === otraVez) campo.focus();
    void comprobar();
  });

  /** Con el show a la vista no se dibuja nada: se mira cada tanto si ya terminó. */
  function esperarAlShow(): void {
    if (pararShow) return;
    pararShow = deps.esperar(() => {
      pararShow = null;
      if (deps.enPlenoSorteo()) esperarAlShow();
      else deps.alCambiar();
    }, MIRAR_EL_SHOW_MS);
  }
  const elShow = new MutationObserver(() => {
    if (!el.hidden) deps.alCambiar();
  });
  elShow.observe(document.body, { attributes: true, attributeFilter: ["data-show"] });

  function enfocar(): boolean {
    if (el.hidden || !pedido) return false;
    // Lo que se dijo de la persona anterior ya pasó: el campo es para quien sigue.
    if (estado === "escribiendo" && campo.value === "") pasar("escribiendo");
    campo.focus();
    return true;
  }

  /** Si poner el cursor le sacaría el lugar a otra cosa: una ventana abierta, o alguien escribiendo. Una ventana guardada en la página no cuenta. */
  const ocupada = (): boolean =>
    [...document.querySelectorAll('[aria-modal="true"]')].some((v) => v.getClientRects().length > 0) ||
    (document.activeElement !== campo && document.activeElement?.matches("input, textarea, select") === true);

  /** El campo apareció y todavía no se le pudo poner el cursor: la herramienta todavía no estaba a la vista, o había una ventana encima. */
  let faltaElCursor = false;
  function ponerElCursor(): void {
    if (!faltaElCursor || el.hidden || ocupada()) return;
    campo.focus();
    faltaElCursor = document.activeElement !== campo;
  }
  // Al recargar, el panel se arma antes de que la herramienta se vea, y ahí el navegador no deja poner el cursor.
  const alVerse = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => ponerElCursor());
  alVerse?.observe(el);
  // Quien ya está en otra cosa no lo pierde: el cursor pendiente se deja.
  const enOtraCosa = (e: Event): void => {
    if (e.target !== campo) faltaElCursor = false;
  };
  document.addEventListener("pointerdown", enOtraCosa, true);

  return {
    el,
    pintar(falta) {
      pedido = falta;
      const ver = falta || estado === "abriendo" || estado === "bien";
      const pleno = ver && deps.enPlenoSorteo();
      if (pleno) esperarAlShow();
      else {
        pararShow?.();
        pararShow = null;
      }
      const aparece = ver && !pleno && el.hidden;
      el.hidden = !ver || pleno;
      etiqueta.textContent = deps.tx("cpoCodigoPide");
      otraVez.textContent = deps.tx("cpoReintentar");
      dibujar();
      if (aparece) faltaElCursor = true;
      ponerElCursor();
    },
    enfocar,
    olvidar() {
      vuelta++;
      vaciar();
    },
    detener() {
      vuelta++;
      pararEspera?.();
      pararShow?.();
      elShow.disconnect();
      alVerse?.disconnect();
      document.removeEventListener("pointerdown", enOtraCosa, true);
    },
  };
}
