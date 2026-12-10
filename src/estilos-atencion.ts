/**
 * Animaciones de atención: decoración para que la página avise por dónde
 * empezar y qué se puede tocar. Ninguna decide nada del sorteo —el resultado lo
 * fija el protocolo antes de que exista ninguna de estas clases— y ninguna
 * corre con movimiento reducido: ahí ni se arman sus temporizadores, y el CSS
 * (`styles.css`, bloque "Animaciones de atención") apaga las animaciones.
 *
 * Las piezas:
 * - `iniciarTemblorHero`: el botón principal de la portada (y el par del cierre)
 *   tiembla sutilmente tras ~8 s sin interactuar, pocas veces por página, solo
 *   si se ve y nunca en la demo; cualquier interacción corta el ciclo y lo rearma.
 * - `iniciarDestelloPie`: cada ~4 s un brillo cruza el badge del pie de la
 *   página (el «sello» de la marca), en ~0,8 s, y se apaga solo.
 * - `iniciarHoverVivo`: la captura de la tarjeta bajo el mouse se mueve suave
 *   dentro de su marco (Ken Burns) mientras el hover dura; en pantalla táctil
 *   no hay hover, y no aplica.
 * - `animarEntradaIngreso` / `animarSalidaIngreso`: la ventana de ingreso entra
 *   con fade y el panel sube; al cerrar, sale más corto antes de quitar el
 *   nodo. Las dos clases las conecta `wallet-ui.ts` (al abrir y en `shut`).
 * - `destrabarCtas`: muestra el texto de sesión del botón grande de la portada
 *   recién cuando el JS lo decidió (contra el FOUC de la recarga); la regla que
 *   lo escondía hasta entonces está apagada (ver `styles.css`, interruptor
 *   `data-cta-espera`).
 *
 * El pase, el temblor, el destello y el hover vivo tienen su interruptor en
 * `ATENCION_PRENDIDA`. El pase y el temblor corren (issue 71); el destello y el
 * hover vivo siguen apagados.
 * TODO(merge-115): conflicto de valores por resolver a revisión: guido/final
 * trae estas animaciones prendidas (su versión no tenía interruptor y siempre
 * corrían, conectadas desde `wallet-ui.ts` y `main.ts`); origin/main las trae
 * apagadas por defecto con este interruptor. Se tomó el default de main; para
 * volver al estado de guido/final, prender las piezas en `ATENCION_PRENDIDA`.
 */

/* -------------------------------------------------- los interruptores */

/** Las piezas que se mueven solas, cada una con su interruptor. */
export type PiezaDeAtencion = "pase" | "temblor" | "destello" | "hoverVivo";

/**
 * Qué piezas corren en el sitio. Entraron apagadas el 13 de noviembre de 2026,
 * la víspera del primer evento con sorteos en la red principal, por lo que se
 * vio a tamaño real:
 * - pase (`ui/espera.ts`): en Mostrar en grande, frente a la sala, la tarjeta
 *   elegida se apagaba a la mitad cada vuelta y parecía que el juego cambió
 *   solo. Arreglado (issue 71): la elegida nunca va hacia atrás. Prendido.
 * - temblor: volvía cada 8,6 s sin fin, también en el recuadro del final de la
 *   demo y sobre la portada oculta, y una sacudida se lee como un error.
 *   Arreglado (issue 71): `TEMBLOR_VECES` por página, solo si el botón se ve
 *   y la pestaña está adelante, y nunca en la demo. Prendido.
 * - destello: en el tema claro es una mancha gris sobre el texto del pie, y
 *   corre cada 4 s en todas las páginas, también tapado por el show.
 * - hoverVivo: al crecer la captura, su borde de abajo baja y engorda, en la
 *   portada se come el aire del marco, y al salir vuelve de golpe.
 * Para prender una, primero se arregla lo que dice su renglón.
 */
export const ATENCION_PRENDIDA: Readonly<Record<PiezaDeAtencion, boolean>> = {
  pase: true,
  temblor: true,
  destello: false,
  hoverVivo: false,
};

const forzadas: Partial<Record<PiezaDeAtencion, boolean>> = {};

/** Para las pruebas: `true` prende la pieza, `false` la apaga y `null` la devuelve a lo que trae el sitio. */
export function forzarAtencion(pieza: PiezaDeAtencion, valor: boolean | null): void {
  if (valor === null) delete forzadas[pieza];
  else forzadas[pieza] = valor;
}

/** ¿Corre hoy esta pieza? */
export function atencionPrendida(pieza: PiezaDeAtencion): boolean {
  return forzadas[pieza] ?? ATENCION_PRENDIDA[pieza];
}

/** ¿Pide el navegador poco movimiento? Sin `matchMedia` (pruebas sin stub) no anima. */
function movimientoReducido(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** ¿Hay hover de verdad (mouse)? En pantalla táctil el hover vivo no aplica. */
function conHover(): boolean {
  return !(typeof matchMedia === "function") || matchMedia("(hover: hover)").matches;
}

/* -------------------------------------------------- el temblor del hero */

/** Los ms de inactividad (sin mouse, toque ni tecla) antes del temblor del hero. */
export const TEMBLOR_TRAS_MS = 8000;
/** Cuánto dura una sacudida: ~0,5 s con dos vaivenes dentro; el tiempo exacto lo manda el CSS. */
export const TEMBLOR_DURACION_MS = 600;
/** Cuántas sacudidas, como mucho, en toda la vida de la página: avisa por dónde empezar y se calla. Tocar no las devuelve. */
export const TEMBLOR_VECES = 2;
/**
 * Los botones de la portada que tiemblan: el grande de entrar (arriba y en el cierre) y el "Probar con un ejemplo" del cierre,
 * que va en la misma fila. El de arriba ya no está en la fila del botón grande, vive en su puerta, y no tiembla: el temblor del
 * hero queda en el botón principal.
 */
const BOTONES_HERO = ".hero-ctas [data-cta-entrar], .hero-ctas [data-entrar-ensayo]";

/**
 * ¿Se ve el botón? No, si él o un ancestro está oculto (`hidden`, `display: none`, `visibility: hidden`), como la
 * portada con la herramienta abierta. Tampoco si otra capa lo tapa (la espera, el show, una ventana) o quedó fuera de la
 * pantalla: en el centro del botón, lo de arriba tiene que ser él. Sin caja dibujada (jsdom) solo cuenta lo primero.
 */
function seVe(b: HTMLElement): boolean {
  for (let el: HTMLElement | null = b; el; el = el.parentElement) {
    if (el.hidden) return false;
    const estilo = getComputedStyle(el);
    if (estilo.display === "none" || estilo.visibility === "hidden") return false;
  }
  const caja = b.getBoundingClientRect();
  if (!caja.width || !caja.height || typeof document.elementFromPoint !== "function") return true;
  const arriba = document.elementFromPoint(caja.left + caja.width / 2, caja.top + caja.height / 2);
  return !!arriba && b.contains(arriba);
}

/**
 * ¿Es la demostración (`?demo=`, que `main.ts` marca en `body[data-demo]`)? Ahí no tiembla nada: ni el botón del
 * recuadro del final (`.demo-fin`), que la demo deja a la vista, ni el de la portada.
 */
function enDemo(): boolean {
  return document.body.dataset.demo === "1" || new URLSearchParams(location.search).has("demo");
}

/**
 * El botón principal de la portada (y el par del cierre) tiembla cuando nadie interactúa hace
 * ~8 s: una sacudida corta, y se vuelve a armar, hasta `TEMBLOR_VECES` en toda la página.
 * Cualquier interacción corta el ciclo en el acto. Solo cuenta una sacudida que alguien puede
 * ver: con la portada oculta o tapada (`seVe`), o con la pestaña en segundo plano, no se sacude
 * nada ni se gasta una vez, y al volver a la pestaña la espera de ~8 s empieza de cero. En la
 * demo no tiembla nada. El movimiento reducido se mira al arrancar y en cada sacudida: pedido
 * con la página abierta, el temblor se calla y suelta todo. Devuelve la limpieza.
 */
export function iniciarTemblorHero(raiz: ParentNode = document): () => void {
  if (!atencionPrendida("temblor") || movimientoReducido() || enDemo()) return () => undefined;
  const botones = (): HTMLElement[] => [...raiz.querySelectorAll<HTMLElement>(BOTONES_HERO)];
  let tArmado = 0;
  let tSacudida = 0;
  let veces = 0;
  const cortar = (): void => {
    if (tArmado) clearTimeout(tArmado);
    if (tSacudida) clearTimeout(tSacudida);
    tArmado = 0;
    tSacudida = 0;
    for (const b of botones()) b.classList.remove("temblor");
  };
  const armar = (): void => {
    if (tArmado) clearTimeout(tArmado);
    tArmado = 0;
    // Gastadas las sacudidas, no se arma más: ni temporizador ni escucha.
    if (veces >= TEMBLOR_VECES) {
      soltar();
      return;
    }
    // Con la pestaña en segundo plano no corre nada: la rearma la vuelta (`visibilitychange`, en `tipos`).
    if (document.visibilityState !== "visible") return;
    tArmado = window.setTimeout(sacudir, TEMBLOR_TRAS_MS);
  };
  const sacudir = (): void => {
    tArmado = 0;
    // La demo, o el movimiento reducido pedido con la página abierta: no tiembla más, y se suelta todo.
    if (movimientoReducido() || enDemo()) {
      soltar();
      return;
    }
    // La portada puede estar oculta o tapada (la herramienta, la espera, el show), o la pestaña en segundo plano aunque
    // su aviso no haya llegado: no tiembla nada que no se ve, y no se gasta una vez.
    const visibles = document.visibilityState === "visible" ? botones().filter(seVe) : [];
    if (!visibles.length) {
      armar();
      return;
    }
    veces++;
    for (const b of visibles) b.classList.add("temblor");
    tSacudida = window.setTimeout(() => {
      tSacudida = 0;
      for (const b of botones()) b.classList.remove("temblor");
      armar();
    }, TEMBLOR_DURACION_MS);
  };
  const alInteraccion = (): void => {
    cortar();
    armar();
  };
  // Ir a otra pestaña y volver también corta y rearma: de fondo no se arma nada (`armar`), y al volver la espera empieza de cero.
  const tipos = ["pointermove", "pointerdown", "keydown", "wheel", "click", "visibilitychange"] as const;
  const soltar = (): void => {
    for (const tipo of tipos) document.removeEventListener(tipo, alInteraccion, { capture: true });
  };
  for (const tipo of tipos) document.addEventListener(tipo, alInteraccion, { passive: true, capture: true });
  armar();
  return () => {
    cortar();
    soltar();
  };
}

/* -------------------------------------------------- el destello del pie */

/** Cada cuánto vuelve a cruzar el brillo del pie. */
export const DESTELLO_CADA_MS = 4000;
/** Cuánto se ve el brillo cada vez: el cruce dura ~0,8 s; el movimiento lo manda el CSS. */
export const DESTELLO_BRILLO_MS = 800;
/** El badge del pie de todas las páginas, donde hoy vive el sello de la marca. */
export const SELECTOR_PIE = 'footer [data-i="footR"]';

/**
 * Cada ~4 s un brillo cruza el badge del pie en ~0,8 s y se apaga solo: una
 * clase con temporizador limpio, no un glow permanente. Devuelve la limpieza.
 */
export function iniciarDestelloPie(selector: string = SELECTOR_PIE, raiz: ParentNode = document): () => void {
  if (!atencionPrendida("destello") || movimientoReducido()) return () => undefined;
  const pendientes = new Set<number>();
  const cruzar = (): void => {
    for (const el of raiz.querySelectorAll<HTMLElement>(selector)) {
      el.classList.add("destello");
      const quitar = window.setTimeout(() => {
        pendientes.delete(quitar);
        el.classList.remove("destello");
      }, DESTELLO_BRILLO_MS);
      pendientes.add(quitar);
    }
  };
  const id = setInterval(cruzar, DESTELLO_CADA_MS);
  return () => {
    clearInterval(id);
    for (const t of pendientes) clearTimeout(t);
    pendientes.clear();
    for (const el of raiz.querySelectorAll<HTMLElement>(selector)) el.classList.remove("destello");
  };
}

/* -------------------------------------------------- el hover vivo */

/**
 * La captura de la tarjeta bajo el mouse se anima mientras el hover dura (la
 * clase `hover-vivo` conecta el Ken Burns del CSS) y al salir vuelve. En
 * pantalla táctil no hay hover: no aplica. Devuelve la limpieza.
 */
export function iniciarHoverVivo(selector: string, raiz: ParentNode = document): () => void {
  if (!atencionPrendida("hoverVivo") || movimientoReducido() || !conHover()) return () => undefined;
  const sueltos: { el: HTMLElement; entra: () => void; sale: () => void }[] = [];
  for (const el of raiz.querySelectorAll<HTMLElement>(selector)) {
    const entra = (): void => el.classList.add("hover-vivo");
    const sale = (): void => el.classList.remove("hover-vivo");
    el.addEventListener("pointerenter", entra);
    el.addEventListener("pointerleave", sale);
    sueltos.push({ el, entra, sale });
  }
  return () => {
    for (const { el, entra, sale } of sueltos) {
      el.removeEventListener("pointerenter", entra);
      el.removeEventListener("pointerleave", sale);
      el.classList.remove("hover-vivo");
    }
  };
}

/* ------------------------------------------ la ventana de ingreso */

/** Cuánto tarda en entrar el panel (~220 ms) y en salir (~150 ms): la espera al quitar el nodo; el movimiento lo manda el CSS. */
export const INGRESO_ENTRA_MS = 220;
export const INGRESO_SALE_MS = 150;
const ENTRA = "ingreso-entra";
const SALE = "ingreso-sale";

/**
 * La ventana de ingreso se abre: el fondo hace fade y el panel sube (las
 * animaciones están en `styles.css`, enganchadas a esta clase). El módulo
 * llama esto apenas agrega la capa al documento.
 */
export function animarEntradaIngreso(back: HTMLElement): void {
  if (movimientoReducido()) return;
  back.classList.remove(SALE);
  back.classList.add(ENTRA);
}

/**
 * La ventana de ingreso se cierra: sale más corto y después se quita el nodo.
 * Llámalo en vez de `back.remove()`: la clase prende la salida del CSS y el
 * temporizador limpia la capa; una segunda llamada mientras sale no duplica la
 * espera, y una capa ya quitada se quita sin drama.
 */
export function animarSalidaIngreso(back: HTMLElement): void {
  if (movimientoReducido() || !back.isConnected) {
    back.remove();
    return;
  }
  if (back.classList.contains(SALE)) return;
  back.classList.remove(ENTRA);
  back.classList.add(SALE);
  window.setTimeout(() => back.remove(), INGRESO_SALE_MS);
}

/* -------------------------------------------------- el FOUC de la portada */

/**
 * El texto de sesión del botón grande («Entrar con Google y sortear» / «Ir a
 * sortear») no se ve hasta que el JS lo decidió: sin flash de texto equivocado
 * al recargar. El CSS lo esconde mientras falte esta marca, y `pintarCta` la
 * pone después de pintar el estado de verdad.
 */
export function destrabarCtas(raiz: ParentNode = document): void {
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-cta-entrar]")) el.setAttribute("data-cta-listo", "");
}
