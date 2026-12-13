// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ATENCION_PRENDIDA,
  animarEntradaIngreso,
  animarSalidaIngreso,
  atencionPrendida,
  destrabarCtas,
  forzarAtencion,
  iniciarDestelloPie,
  iniciarHoverVivo,
  iniciarTemblorHero,
  type PiezaDeAtencion,
} from "./estilos-atencion";

/**
 * Las animaciones de atención (`estilos-atencion.ts`): decoración que avisa por
 * dónde empezar y qué se puede tocar. Ninguna decide nada del sorteo y ninguna
 * corre con movimiento reducido: ni se arman sus temporizadores. El CSS de
 * todas vive en `styles.css` (bloque "Animaciones de atención"), y las pruebas
 * controlan los tiempos con temporizadores falsos.
 */

const h = vi.hoisted(() => ({ reduce: false, hover: true }));

/** El hero de la portada: el botón grande de entrar y "Probar con un ejemplo". */
function armarHero(): void {
  document.body.innerHTML =
    `<div class="hero-ctas">` +
    `<a class="primary cta" href="#sortear" data-cta-entrar><span class="cta-t">Entrar con Google y sortear</span></a>` +
    `<button type="button" data-entrar-ensayo>Probar con un ejemplo</button>` +
    `</div>`;
}

/** El pie de una página cualquiera: el badge con el que cruza el destello. */
function armarPie(): void {
  document.body.innerHTML = `<footer><div class="bar"><span data-i="footR">Hecho con ♥ en Bolivia</span></div></footer>`;
}

/** Las tarjetas del selector de juegos de la portada, con su captura adentro. */
function armarPortadaJuegos(): void {
  document.body.innerHTML = ["race", "sapo"]
    .map((g) => `<a href="/?demo=${g}" class="tarjeta"><img class="pj-img" src="/juegos/portada/${g}.webp" alt="" /></a>`)
    .join("");
}

/** La ventana de ingreso, como la arma `wallet-ui.ts` (`showModal`). */
function armarModal(): { back: HTMLElement; card: HTMLElement } {
  const back = document.createElement("div");
  back.className = "modal-back";
  const card = document.createElement("div");
  card.className = "modal-card login";
  back.appendChild(card);
  document.body.appendChild(back);
  return { back, card };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  document.body.innerHTML = "";
  // `innerHTML` no limpia los atributos del body: el show de una prueba no tapa el pie de la siguiente.
  document.body.removeAttribute("data-show");
  h.reduce = false;
  h.hover = true;
  // jsdom no tiene matchMedia: el módulo consulta movimiento reducido y hover.
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes("prefers-reduced-motion") ? h.reduce : q.includes("(hover: hover)") ? h.hover : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  // Cada prueba deja los interruptores como los trae el sitio.
  for (const pieza of Object.keys(ATENCION_PRENDIDA) as PiezaDeAtencion[]) forzarAtencion(pieza, null);
});

/**
 * El destello y el hover vivo entran prendidos desde que se arreglaron (issue 70, pruebas de abajo); el pase y el temblor
 * siguen apagados: en Mostrar en grande y en la portada quieta se vieron mal o podían confundir a la sala. El mecanismo de
 * cada una se prueba con su interruptor puesto a mano.
 */
describe("los interruptores de la decoración", () => {
  it("el destello y el hover vivo entran prendidos; el pase y el temblor, apagados", () => {
    expect(atencionPrendida("destello")).toBe(true);
    expect(atencionPrendida("hoverVivo")).toBe(true);
    expect(atencionPrendida("pase")).toBe(false);
    expect(atencionPrendida("temblor")).toBe(false);
    // Las cuatro piezas tienen su interruptor, cada una con el suyo.
    expect(Object.keys(ATENCION_PRENDIDA).sort()).toEqual(["destello", "hoverVivo", "pase", "temblor"]);
  });

  it("apagado, el temblor no arma ningún temporizador ni sacude nada", () => {
    armarHero();
    iniciarTemblorHero();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60000);
    for (const b of document.querySelectorAll<HTMLElement>(".hero-ctas *")) expect(b.classList.contains("temblor")).toBe(false);
  });

  it("apagado, el destello del pie no arma su intervalo", () => {
    forzarAtencion("destello", false);
    armarPie();
    iniciarDestelloPie();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(12000);
    expect(document.querySelector('[data-i="footR"]')?.classList.contains("destello")).toBe(false);
  });

  it("apagado, el hover vivo no engancha las tarjetas", () => {
    forzarAtencion("hoverVivo", false);
    armarPortadaJuegos();
    const race = document.querySelector(".tarjeta") as HTMLElement;
    iniciarHoverVivo(".tarjeta");
    race.dispatchEvent(new Event("pointerenter"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });

  it("forzar prende o apaga una pieza sola, y null la devuelve a lo que trae el sitio", () => {
    forzarAtencion("temblor", true);
    expect(atencionPrendida("temblor")).toBe(true);
    expect(atencionPrendida("pase")).toBe(false);
    forzarAtencion("temblor", null);
    expect(atencionPrendida("temblor")).toBe(false);
    forzarAtencion("destello", false);
    expect(atencionPrendida("destello")).toBe(false);
    expect(atencionPrendida("hoverVivo")).toBe(true);
    forzarAtencion("destello", null);
    expect(atencionPrendida("destello")).toBe(true);
  });
});

describe("el temblor de los botones del hero", () => {
  beforeEach(() => forzarAtencion("temblor", true));

  it("tras ~8 s de inactividad tiemblan los dos, y la sacudida se corta sola y rearma", () => {
    armarHero();
    const [cta, ensayo] = ([...document.querySelectorAll("[data-cta-entrar], [data-entrar-ensayo]")] as [HTMLElement, HTMLElement]);
    const limpiar = iniciarTemblorHero();
    vi.advanceTimersByTime(7990);
    expect(cta.classList.contains("temblor")).toBe(false);
    vi.advanceTimersByTime(10);
    // Los dos a la vez: avisar por dónde empezar.
    expect(cta.classList.contains("temblor")).toBe(true);
    expect(ensayo.classList.contains("temblor")).toBe(true);
    // La sacudida dura ~0,5 s: se corta sola y rearma la espera.
    vi.advanceTimersByTime(600);
    expect(cta.classList.contains("temblor")).toBe(false);
    vi.advanceTimersByTime(8000);
    expect(cta.classList.contains("temblor")).toBe(true);
    limpiar();
  });

  it("cualquier interacción corta el temblor en el acto y rearma el temporizador", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    iniciarTemblorHero();
    vi.advanceTimersByTime(8000);
    expect(cta.classList.contains("temblor")).toBe(true);
    document.dispatchEvent(new Event("pointermove"));
    expect(cta.classList.contains("temblor")).toBe(false);
    // La sacudida no vuelve a su tiempo: empezó a contar de nuevo.
    vi.advanceTimersByTime(7990);
    expect(cta.classList.contains("temblor")).toBe(false);
    vi.advanceTimersByTime(10);
    expect(cta.classList.contains("temblor")).toBe(true);
  });

  it("con movimiento reducido no tiembla nunca, ni arma temporizadores", () => {
    h.reduce = true;
    armarHero();
    iniciarTemblorHero();
    vi.advanceTimersByTime(60000);
    for (const b of document.querySelectorAll<HTMLElement>(".hero-ctas *")) expect(b.classList.contains("temblor")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("el destello del pie", () => {
  beforeEach(() => forzarAtencion("destello", true));

  it("cada ~4 s el brillo cruza el badge y se apaga solo", () => {
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    vi.advanceTimersByTime(3990);
    expect(pie.classList.contains("destello")).toBe(false);
    vi.advanceTimersByTime(10);
    expect(pie.classList.contains("destello")).toBe(true);
    // El cruce dura ~0,8 s: se apaga solo, no queda glow permanente.
    vi.advanceTimersByTime(800);
    expect(pie.classList.contains("destello")).toBe(false);
    // Y vuelve a los ~4 s de nuevo (la segunda pasada arranca a los 8 s).
    vi.advanceTimersByTime(3200);
    expect(pie.classList.contains("destello")).toBe(true);
    vi.advanceTimersByTime(800);
    expect(pie.classList.contains("destello")).toBe(false);
    // La limpieza apaga el ciclo para siempre.
    limpiar();
    vi.advanceTimersByTime(8000);
    expect(pie.classList.contains("destello")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con el show a la vista no cruza: el pie queda tapado, y al terminar el show vuelve", () => {
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    // `marcarShow` (ui/freeze.ts) marca el body mientras el show corre.
    document.body.setAttribute("data-show", "");
    vi.advanceTimersByTime(12000);
    expect(pie.classList.contains("destello")).toBe(false);
    document.body.removeAttribute("data-show");
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(true);
    limpiar();
  });

  it("si el show arranca a mitad de un cruce, ese cruce termina solo y no vuelve otro", () => {
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(true);
    document.body.setAttribute("data-show", "");
    vi.advanceTimersByTime(800);
    expect(pie.classList.contains("destello")).toBe(false);
    // A los 8 s y a los 12 s tocaba otro cruce: el show lo tapa, no corre.
    vi.advanceTimersByTime(3300);
    expect(pie.classList.contains("destello")).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(false);
    limpiar();
  });

  it("en el tema claro el brillo no es una mancha gris: es amarillo de la marca y va detrás de las letras, no en currentColor", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const bloque = css.slice(
      css.indexOf("@keyframes destello-atencion"),
      css.indexOf('@media (prefers-reduced-motion: reduce) { [data-i="footR"].destello'),
    );
    expect(bloque).toContain('[data-i="footR"].destello::after {');
    // currentColor es la tinta del pie, que es gris: en el tema claro cae sobre las letras y se lee como una mancha.
    expect(bloque).not.toContain("currentColor");
    expect(bloque).toContain("var(--yellow)");
    // Y va detrás de las letras: el badge aísla su capa y el brillo lleva z-index negativo.
    expect(css).toContain('footer .bar [data-i="footR"] { position: relative; overflow: clip; isolation: isolate; }');
    expect(bloque).toContain("z-index: -1;");
  });

  it("con movimiento reducido no hay destello", () => {
    h.reduce = true;
    armarPie();
    iniciarDestelloPie();
    vi.advanceTimersByTime(12000);
    expect(document.querySelector('[data-i="footR"]')?.classList.contains("destello")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sin hover (celular) no se arma", () => {
    h.hover = false;
    armarPie();
    iniciarDestelloPie();
    vi.advanceTimersByTime(12000);
    expect(document.querySelector('[data-i="footR"]')?.classList.contains("destello")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con la pestaña de fondo no cruza, y al volver sigue", () => {
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    let estado: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
    try {
      vi.advanceTimersByTime(12000);
      expect(pie.classList.contains("destello")).toBe(false);
      estado = "visible";
      vi.advanceTimersByTime(4000);
      expect(pie.classList.contains("destello")).toBe(true);
    } finally {
      delete (document as unknown as Record<string, unknown>).visibilityState;
      limpiar();
    }
  });

  it("solo cruza mientras el pie está en pantalla, y la limpieza suelta el observador", () => {
    let aviso: (e: { target: Element; isIntersecting: boolean }[]) => void = () => undefined;
    const desconectar = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: typeof aviso) {
          aviso = cb;
        }
        observe(): void {}
        disconnect = desconectar;
      },
    );
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(false);
    aviso([{ target: pie, isIntersecting: true }]);
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(true);
    vi.advanceTimersByTime(800);
    aviso([{ target: pie, isIntersecting: false }]);
    vi.advanceTimersByTime(4000);
    expect(pie.classList.contains("destello")).toBe(false);
    limpiar();
    expect(desconectar).toHaveBeenCalled();
  });

  it("si el movimiento reducido se prende después de armar, el cruce lo respeta", () => {
    armarPie();
    const pie = document.querySelector('[data-i="footR"]') as HTMLElement;
    const limpiar = iniciarDestelloPie();
    h.reduce = true;
    vi.advanceTimersByTime(8000);
    expect(pie.classList.contains("destello")).toBe(false);
    limpiar();
  });

  it("el brillo es del 12 %: la tinta del pie sigue en 4,5:1 sobre el brillo, también en oscuro", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("color-mix(in srgb, var(--yellow) 12%, transparent) 50%");
  });
});

describe("el hover vivo de las capturas", () => {
  beforeEach(() => forzarAtencion("hoverVivo", true));

  it("al pasar por encima de una tarjeta, esa captura se anima; al salir, vuelve", () => {
    armarPortadaJuegos();
    const [race, sapo] = [...document.querySelectorAll(".tarjeta")] as [HTMLElement, HTMLElement];
    iniciarHoverVivo(".tarjeta");
    race.dispatchEvent(new Event("pointerenter"));
    // Solo la tarjeta hovered: la otra queda quieta.
    expect(race.classList.contains("hover-vivo")).toBe(true);
    expect(sapo.classList.contains("hover-vivo")).toBe(false);
    race.dispatchEvent(new Event("pointerleave"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });

  it("en pantalla táctil no hay hover, y no aplica", () => {
    h.hover = false;
    armarPortadaJuegos();
    const race = document.querySelector(".tarjeta") as HTMLElement;
    iniciarHoverVivo(".tarjeta");
    race.dispatchEvent(new Event("pointerenter"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });

  it("con movimiento reducido no aplica tampoco", () => {
    h.reduce = true;
    armarPortadaJuegos();
    const race = document.querySelector(".tarjeta") as HTMLElement;
    iniciarHoverVivo(".tarjeta");
    race.dispatchEvent(new Event("pointerenter"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });
});

/*
 * Lo que se vio mal del hover vivo (issue 70): el borde iba en la propia captura, así que al crecer la captura su borde de
 * abajo bajaba y engordaba; en la portada la captura se comía el aire del marco; y al salir volvía de golpe, porque se
 * quitaba una animación infinita. Ahora el borde lo pone el marco, la captura se recorta en su lugar y el movimiento es una
 * transición, que al salir vuelve desde donde estaba. Se mira el CSS: el tamaño y el recorte no se pueden medir en jsdom.
 */
describe("el CSS del hover vivo", () => {
  const css = readFileSync("src/styles.css", "utf8");

  it("en la página de juegos el borde de abajo lo pone el <picture>, que recorta: la captura crece sin tocarlo", () => {
    expect(css).toContain(".juego picture { display: block; overflow: hidden; border-bottom: var(--bw) solid var(--ink); }");
    expect(css).toContain(".juego img { display: block; width: 100%; height: auto; }");
    expect(css).not.toMatch(/\.juego img \{[^}]*border/);
  });

  it("en la portada el marco de la captura no crece: lo dibuja la tarjeta encima, y la captura se recorta a su lugar", () => {
    expect(css).toContain('.portada-juegos a::after { content: ""; position: absolute; top: 8px; left: 8px; right: 8px; aspect-ratio: 16 / 9; border: 2px solid var(--ink); pointer-events: none; }');
    expect(css).toContain(".portada-juegos .pj-img { border-color: transparent; }");
    // El recorte va con la escala: lo que queda a la vista es siempre la caja quieta de la captura, sin el aire del marco.
    expect(css).toContain(".portada-juegos a.hover-vivo .pj-img { clip-path: inset(");
    expect(css).toContain(".portada-juegos .pj-img { clip-path: inset(0); }");
  });

  it("entra lento y sale suave desde donde estaba: transición, no una animación infinita que se corta", () => {
    expect(css).not.toContain("ken-burns-atencion");
    expect(css).toContain(".portada-juegos .pj-img, .juego img { transform-origin: 40% 35%; transition: transform 0.6s ease-out, clip-path 0.6s ease-out; }");
    expect(css).toContain(".portada-juegos a.hover-vivo .pj-img, .juego.hover-vivo img { transform: scale(1.06); transition-duration: 7s; transition-timing-function: ease-in-out; }");
  });

  it("con movimiento reducido o sin mouse no se mueve: el bloque vive en (hover: hover) and (prefers-reduced-motion: no-preference)", () => {
    expect(css).toContain("@media (hover: hover) and (prefers-reduced-motion: no-preference) {");
  });
});

describe("la entrada y la salida de la ventana de ingreso", () => {
  it("al abrir, el fondo entra con fade y el panel sube (clases que conecta el CSS)", () => {
    const { back, card } = armarModal();
    animarEntradaIngreso(back);
    expect(back.classList.contains("ingreso-entra")).toBe(true);
    // El panel es el que sube: la clase del fondo es la que engancha la animación de la tarjeta.
    expect(back.contains(card)).toBe(true);
    expect(card.className).toContain("modal-card login");
  });

  it("al cerrar, sale más corto y el nodo se quita después; una segunda llamada no lo duplica", () => {
    const { back } = armarModal();
    animarSalidaIngreso(back);
    expect(back.classList.contains("ingreso-sale")).toBe(true);
    expect(back.isConnected).toBe(true);
    animarSalidaIngreso(back);
    vi.advanceTimersByTime(149);
    expect(back.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(back.isConnected).toBe(false);
    // Cerrar una capa ya quitada no rompe nada.
    animarSalidaIngreso(back);
  });

  it("con movimiento reducido no hay transición: el nodo se quita al instante", () => {
    h.reduce = true;
    const { back } = armarModal();
    animarEntradaIngreso(back);
    expect(back.classList.contains("ingreso-entra")).toBe(false);
    animarSalidaIngreso(back);
    expect(back.isConnected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("el FOUC de la recarga de la portada", () => {
  it("el JS destraba el texto de sesión del botón grande cuando ya lo decidió", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    expect(cta.hasAttribute("data-cta-listo")).toBe(false);
    destrabarCtas();
    expect(cta.hasAttribute("data-cta-listo")).toBe(true);
  });

  it("el HTML estático no trae estados de transición de sesión pintados", () => {
    // Sin los comentarios: son documentación, no lo que se ve.
    const html = readFileSync("index.html", "utf8").replace(/<!--[\s\S]*?-->/g, "");
    // "Retomando…" y "Conectando…" son estados que solo puede pintar el JS: si el HTML los traiga, se ven mal un instante.
    expect(html).not.toContain("Retomando");
    expect(html).not.toContain("Conectando");
  });

  it("styles.css esconde el texto de sesión hasta la destraba, y la caja de la cuenta guarda su lugar", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("[data-cta-entrar]:not([data-cta-listo]) .cta-t { visibility: hidden; }");
    expect(css).toContain(".auth:empty { visibility: hidden;");
    // Y todas las animaciones nuevas se apagan con movimiento reducido.
    for (const clave of [
      ".espera-juegos.pase .espera-juego-op { transition: none; }",
      ".hero-ctas .temblor { animation: none; }",
      "[data-i=\"footR\"].destello::after { animation: none; content: none; }",
      ".modal-back.ingreso-entra, .modal-back.ingreso-entra .modal-card.login,",
    ]) expect(css).toContain(clave);
    for (const clave of ["@keyframes temblor-atencion", "@keyframes destello-atencion", "@keyframes ingreso-entra-fondo", "@keyframes ingreso-entra-panel"]) {
      expect(css).toContain(clave);
    }
  });
});
