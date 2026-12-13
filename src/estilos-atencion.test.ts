// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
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
  type PiezaDeAtencion,
} from "./estilos-atencion";
import { iniciarTemblorHero, TEMBLOR_VECES } from "./estilos-atencion-temblor";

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
 * Las piezas que se mueven solas entraron apagadas: en Mostrar en grande, en la portada quieta y en el pie se vieron mal
 * o podían confundir a la sala. El pase y el temblor ya están arreglados (issue 71) y vuelven prendidos; el destello y el
 * hover vivo siguen apagados. El mecanismo de cada una sigue probado abajo con su interruptor puesto a mano.
 */
describe("los interruptores de la decoración", () => {
  it("el pase y el temblor entran prendidos; el destello y el hover vivo, apagados", () => {
    expect(ATENCION_PRENDIDA).toEqual({ pase: true, temblor: true, destello: false, hoverVivo: false });
    expect(atencionPrendida("pase")).toBe(true);
    expect(atencionPrendida("temblor")).toBe(true);
    expect(atencionPrendida("destello")).toBe(false);
    expect(atencionPrendida("hoverVivo")).toBe(false);
  });

  it("apagado, el temblor no arma ningún temporizador ni sacude nada", () => {
    forzarAtencion("temblor", false);
    armarHero();
    iniciarTemblorHero();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60000);
    for (const b of document.querySelectorAll<HTMLElement>(".hero-ctas *")) expect(b.classList.contains("temblor")).toBe(false);
  });

  it("apagado, el destello del pie no arma su intervalo", () => {
    armarPie();
    iniciarDestelloPie();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(12000);
    expect(document.querySelector('[data-i="footR"]')?.classList.contains("destello")).toBe(false);
  });

  it("apagado, el hover vivo no engancha las tarjetas", () => {
    armarPortadaJuegos();
    const race = document.querySelector(".tarjeta") as HTMLElement;
    iniciarHoverVivo(".tarjeta");
    race.dispatchEvent(new Event("pointerenter"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });

  it("forzar cambia una pieza sola, y null la devuelve a lo que trae el sitio", () => {
    forzarAtencion("destello", true);
    expect(atencionPrendida("destello")).toBe(true);
    expect(atencionPrendida("hoverVivo")).toBe(false);
    forzarAtencion("destello", null);
    expect(atencionPrendida("destello")).toBe(false);
    forzarAtencion("temblor", false);
    expect(atencionPrendida("temblor")).toBe(false);
    forzarAtencion("temblor", null);
    expect(atencionPrendida("temblor")).toBe(true);
  });
});

describe("el temblor de los botones del hero", () => {
  beforeEach(() => forzarAtencion("temblor", true));

  /**
   * Cada temblor que arranca una prueba se suelta al terminarla: si no, sus escuchas quedan en el documento y, en la
   * prueba siguiente, un toque o un cambio de pestaña lo vuelven a armar.
   */
  const limpiezas: (() => void)[] = [];
  function iniciar(): () => void {
    const limpiar = iniciarTemblorHero();
    limpiezas.push(limpiar);
    return limpiar;
  }
  afterEach(() => {
    for (const limpiar of limpiezas.splice(0)) limpiar();
  });

  it("tras ~8 s de inactividad tiemblan los dos, y la sacudida se corta sola y rearma", () => {
    armarHero();
    const [cta, ensayo] = ([...document.querySelectorAll("[data-cta-entrar], [data-entrar-ensayo]")] as [HTMLElement, HTMLElement]);
    const limpiar = iniciar();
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
    iniciar();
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

  /** Cuántas sacudidas empiezan en `ms`, mirando de a 100 ms cuándo el botón pasa de quieto a temblando. */
  function contarSacudidas(boton: HTMLElement, ms: number): number {
    let veces = 0;
    let antes = boton.classList.contains("temblor");
    for (let t = 0; t < ms; t += 100) {
      vi.advanceTimersByTime(100);
      const ahora = boton.classList.contains("temblor");
      if (ahora && !antes) veces++;
      antes = ahora;
    }
    return veces;
  }

  it("tiembla pocas veces y no sin fin: quieta la página un buen rato, se detiene y no deja temporizadores", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    iniciar();
    expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES);
    expect(TEMBLOR_VECES).toBeGreaterThanOrEqual(1);
    expect(TEMBLOR_VECES).toBeLessThanOrEqual(3);
    expect(cta.classList.contains("temblor")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("las interacciones no le devuelven las sacudidas gastadas: el tope es por página", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    iniciar();
    let veces = 0;
    for (let i = 0; i < 10; i++) {
      veces += contarSacudidas(cta, 9000);
      document.dispatchEvent(new Event("pointermove"));
    }
    expect(veces).toBe(TEMBLOR_VECES);
  });

  it("con la portada tapada desde un ancestro (la herramienta abierta) no tiembla, y no gasta sacudidas", () => {
    document.body.innerHTML =
      `<section class="portada-fin" style="display:none"><div class="hero-ctas">` +
      `<a class="primary cta" href="#sortear" data-cta-entrar><span class="cta-t">Entrar</span></a>` +
      `<button type="button" data-entrar-ensayo>Probar con un ejemplo</button>` +
      `</div></section>`;
    const seccion = document.querySelector("section") as HTMLElement;
    const [cta, ensayo] = [...document.querySelectorAll<HTMLElement>("[data-cta-entrar], [data-entrar-ensayo]")] as [HTMLElement, HTMLElement];
    iniciar();
    expect(contarSacudidas(cta, 60000)).toBe(0);
    expect(ensayo.classList.contains("temblor")).toBe(false);
    // Con el atributo hidden pasa lo mismo.
    seccion.style.display = "";
    seccion.hidden = true;
    expect(contarSacudidas(cta, 30000)).toBe(0);
    // Vuelve a verse: tiembla, con su tope entero.
    seccion.hidden = false;
    expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES);
  });

  it("con la portada tapada por una capa encima (la espera, el show, una ventana) no tiembla", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    const capa = document.createElement("div");
    capa.className = "espera";
    document.body.appendChild(capa);
    // jsdom no dibuja: el botón ocupa un lugar en pantalla y, en ese punto, lo de arriba es la capa.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 10, y: 10, left: 10, top: 10, width: 200, height: 50, right: 210, bottom: 60, toJSON: () => ({}) } as DOMRect);
    let arriba: Element = capa;
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => arriba });
    try {
      iniciar();
      expect(contarSacudidas(cta, 60000)).toBe(0);
      // Se va la capa: el botón queda arriba, y tiembla.
      arriba = cta.querySelector(".cta-t") as Element;
      expect(contarSacudidas(cta, 10000)).toBe(1);
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
      vi.restoreAllMocks();
    }
  });

  it("con movimiento reducido no tiembla nunca, ni arma temporizadores", () => {
    h.reduce = true;
    armarHero();
    iniciar();
    vi.advanceTimersByTime(60000);
    for (const b of document.querySelectorAll<HTMLElement>(".hero-ctas *")) expect(b.classList.contains("temblor")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("el movimiento reducido pedido con la página abierta se respeta en la sacudida siguiente, y el temblor suelta todo", () => {
    armarHero();
    const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
    iniciar();
    expect(contarSacudidas(cta, 9000)).toBe(1);
    // La persona pide poco movimiento con la página abierta: la sacudida que seguía no llega, y no queda nada armado.
    h.reduce = true;
    expect(contarSacudidas(cta, 60000)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    // Ni un toque lo vuelve a armar: las escuchas se soltaron.
    h.reduce = false;
    document.dispatchEvent(new Event("pointermove"));
    expect(vi.getTimerCount()).toBe(0);
    expect(contarSacudidas(cta, 30000)).toBe(0);
  });

  describe("en la demo no tiembla nada", () => {
    /** La portada y el recuadro del final de la demo (index.html, `.demo-fin`), que la demo deja a la vista. */
    function armarConDemoFin(): HTMLElement[] {
      armarHero();
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div class="demo-fin"><div class="hero-ctas"><a class="primary cta" href="/#sortear" data-cta-entrar data-cta-corto><span class="cta-t">Entrar</span></a></div></div>`,
      );
      return [...document.querySelectorAll<HTMLElement>("[data-cta-entrar], [data-entrar-ensayo]")];
    }

    afterEach(() => {
      delete document.body.dataset.demo;
      history.replaceState(null, "", "/");
    });

    it("con body[data-demo] ni el botón del recuadro del final ni el de la portada tiemblan, y no se arma nada", () => {
      document.body.dataset.demo = "1";
      const botones = armarConDemoFin();
      expect(botones).toHaveLength(3);
      iniciar();
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60000);
      for (const b of botones) expect(b.classList.contains("temblor")).toBe(false);
    });

    it("con ?demo= en la dirección tampoco, aunque la marca del body todavía no esté", () => {
      history.replaceState(null, "", "/?demo=race&lead=3");
      const botones = armarConDemoFin();
      iniciar();
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60000);
      for (const b of botones) expect(b.classList.contains("temblor")).toBe(false);
    });

    it("si la marca de la demo llega con el temblor ya armado, la sacudida no sale y se suelta todo", () => {
      const botones = armarConDemoFin();
      iniciar();
      document.body.dataset.demo = "1";
      vi.advanceTimersByTime(60000);
      for (const b of botones) expect(b.classList.contains("temblor")).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("con la pestaña en segundo plano", () => {
    let visibilidad: DocumentVisibilityState = "visible";
    /** La pestaña cambia de estado y el navegador avisa, como al ir a otra pestaña y volver. */
    function pestana(estado: DocumentVisibilityState, avisar = true): void {
      visibilidad = estado;
      if (avisar) document.dispatchEvent(new Event("visibilitychange"));
    }

    beforeEach(() => {
      visibilidad = "visible";
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibilidad });
    });
    afterEach(() => {
      delete (document as { visibilityState?: unknown }).visibilityState;
    });

    it("abierta de fondo (un enlace desde un chat) no gasta ninguna sacudida, y al volver espera los ~8 s enteros", () => {
      visibilidad = "hidden";
      armarHero();
      const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
      iniciar();
      expect(vi.getTimerCount()).toBe(0);
      expect(contarSacudidas(cta, 60000)).toBe(0);
      pestana("visible");
      expect(contarSacudidas(cta, 7900)).toBe(0);
      expect(contarSacudidas(cta, 200)).toBe(1);
      // Con su tope entero: la que se gastó de fondo no existió.
      expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES - 1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("si se va a otra pestaña a mitad de la espera, se corta, no cuenta y vuelve a empezar al volver", () => {
      armarHero();
      const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
      iniciar();
      vi.advanceTimersByTime(5000);
      pestana("hidden");
      expect(vi.getTimerCount()).toBe(0);
      expect(contarSacudidas(cta, 60000)).toBe(0);
      pestana("visible");
      expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES);
    });

    it("aunque el aviso del cambio no llegue, oculta no cuenta: la sacudida espera a que la pestaña vuelva", () => {
      armarHero();
      const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
      iniciar();
      pestana("hidden", false);
      expect(contarSacudidas(cta, 60000)).toBe(0);
      pestana("visible");
      expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES);
    });

    it("gastadas las sacudidas, ir y volver de la pestaña no arma nada: la escucha se soltó", () => {
      armarHero();
      const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
      iniciar();
      expect(contarSacudidas(cta, 120000)).toBe(TEMBLOR_VECES);
      pestana("hidden");
      pestana("visible");
      expect(vi.getTimerCount()).toBe(0);
      expect(contarSacudidas(cta, 60000)).toBe(0);
    });

    it("la limpieza suelta también la escucha de la pestaña", () => {
      armarHero();
      const cta = document.querySelector("[data-cta-entrar]") as HTMLElement;
      const limpiar = iniciar();
      limpiar();
      pestana("hidden");
      pestana("visible");
      expect(vi.getTimerCount()).toBe(0);
      expect(contarSacudidas(cta, 60000)).toBe(0);
    });
  });
});

/**
 * `estilos-atencion.ts` también lo importan, por `pagina.ts`, las páginas de lectura y la del celular de quien participa, y
 * todo lo que tiene viaja en un trozo que esas páginas bajan al abrir. La del celular está al límite de peso: el temblor,
 * que es solo de la portada, vive aparte y no va con él.
 */
describe("el temblor es solo de la portada", () => {
  it("vive en su archivo, lo importa solo main.ts, y estilos-atencion.ts no lo trae ni lo reexporta", () => {
    expect(readFileSync("src/estilos-atencion.ts", "utf8")).not.toMatch(/iniciarTemblorHero\s*\(|estilos-atencion-temblor["']/);
    const importan = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((f) => f.replace(/\\/g, "/"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .filter((f) => /from\s*["'](?:\.{1,2}\/)+(?:[\w-]+\/)*estilos-atencion-temblor["']/.test(readFileSync(`src/${f}`, "utf8")));
    expect(importan).toEqual(["main.ts"]);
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

  it("con movimiento reducido no hay destello", () => {
    h.reduce = true;
    armarPie();
    iniciarDestelloPie();
    vi.advanceTimersByTime(12000);
    expect(document.querySelector('[data-i="footR"]')?.classList.contains("destello")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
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
    for (const clave of ["@keyframes temblor-atencion", "@keyframes destello-atencion", "@keyframes ken-burns-atencion", "@keyframes ingreso-entra-fondo", "@keyframes ingreso-entra-panel"]) {
      expect(css).toContain(clave);
    }
  });
});
