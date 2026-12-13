import { atencionPrendida, movimientoReducido } from "./estilos-atencion";

/**
 * El temblor del botón principal de la portada (y del par del cierre), una de las animaciones de atención
 * (`estilos-atencion.ts`, donde está su interruptor). Vive aparte porque es solo de la portada: `estilos-atencion.ts`
 * también lo importan, por `pagina.ts`, las páginas de lectura y la del celular de quien participa, y lo que tiene viaja
 * en un trozo que esas páginas bajan al abrir. Ahí el temblor no hace nada, y la página del celular está al límite de
 * peso (`scripts/lib/peso-participar.mjs`). Lo importa solo `main.ts`.
 */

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
