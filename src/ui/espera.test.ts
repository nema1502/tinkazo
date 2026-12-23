// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RANGOS } from "./recomendar";
import { QUEDA_MS, elegirAlAzar, enRueda, type JuegoAzar } from "./azar";

/**
 * El botón Sorprendeme del panel Elegí el juego (`espera.ts`): al tocarlo,
 * elige un juego que encaje con la cantidad de personas y con los premios,
 * recorre las tarjetas con la animación de `azar.ts` y después hace lo mismo
 * que tocar la tarjeta del juego elegido: se lo pasa a `elegirJuego` y cierra
 * el panel, una vez que la tarjeta se quedó marcada un rato (`QUEDA_MS`).
 * Con movimiento reducido, o con una lista que se recorre por dentro, no hay
 * ruleta: queda el elegido directo, con la misma marca y la misma espera.
 */

const h = vi.hoisted(() => ({
  reduce: false,
  ancho: 1366,
  semilla: 0,
  elegido: "race",
  armarQr: vi.fn((..._a: unknown[]): any => Promise.resolve(undefined)),
  /** Si el sorteo es de una campaña (`sorteo-de-campana.ts`), y con qué se preguntó. */
  campana: false,
  preguntas: [] as unknown[][],
  /** El enlace de la noche, si hay. */
  noche: null as string | null | Promise<string | null>,
  atrasados: false,
  /** Con qué se pidió. */
  pedida: [] as unknown[],
}));
vi.mock("./sorteo-de-campana", () => ({
  sorteoDeCampana: (...a: unknown[]) => {
    h.preguntas.push(a);
    return h.campana;
  },
}));

// El enlace de la noche (`juntos/`): sin él, la espera arma el QR de este sorteo, como siempre.
vi.mock("../juntos/sala", () => ({
  pedirElEnlace: async (...a: unknown[]) => ((h.pedida = a), h.noche),
  enlaceDeLaNoche: () => (typeof h.noche === "string" ? h.noche : null),
  vanAtrasados: () => h.atrasados,
}));
vi.mock("./qr", () => ({ pintarQr: async () => true }));

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));
// El QR del espectador: el lugar y los datos son los de verdad; el dibujo (que pide el enlace corto) se anota.
vi.mock("./espectador-enlace", async (orig) => ({
  ...(await orig<typeof import("./espectador-enlace")>()),
  armarQrDeEspectador: (...a: unknown[]) => h.armarQr(...a),
}));

const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito", "Gaby"];

interface Opcion {
  game: string;
  nombre: string;
  rango: string;
  recomendado: boolean;
  elegido: boolean;
  encaja?: boolean;
}

/** Los juegos del panel, en el orden en que los recomienda esta gente (7 personas: todos encajan; con 20, 50 o más, el trompo y el sapo dejan de encajar). */
const BASE = [
  { game: "race", nombre: "Carrera de llamas", rango: "2–200", recomendado: true },
  { game: "sapo", nombre: "Sapo", rango: "2–40", recomendado: true },
  { game: "trompo", nombre: "Trompo", rango: "2–14", recomendado: true },
  { game: "wheel", nombre: "Ruleta", rango: "2–200", recomendado: false },
  { game: "pinata", nombre: "Piñata", rango: "2–200", recomendado: false },
];

const juegos = (base: typeof BASE = BASE): Opcion[] => base.map((j) => ({ ...j, elegido: j.game === h.elegido }));

function armarPagina(): void {
  // El selector de la página queda detrás de la espera. El panel no lo mira: sabe si un juego tiene captura por el catálogo.
  document.body.innerHTML = ["race", "sapo", "trompo", "wheel"]
    .map(
      (g) =>
        `<button id="g-${g}"><img class="sel-img sel-osc" src="/juegos/selector/${g}.webp" alt="" /><img class="sel-img sel-cla" src="/juegos/selector/${g}-light.webp" alt="" /><span>${g}</span></button>`,
    )
    .join("");
}

/** El catálogo numérico que la espera le arma a `azar.ts`, el mismo que arma el botón (con un solo premio no se quita ninguno). */
function catalogo(base: typeof BASE = BASE): JuegoAzar[] {
  return juegos(base).map((j) => ({ game: j.game, rango: RANGOS[j.game as keyof typeof RANGOS] ?? {} }));
}

interface Abierta {
  elegirJuego: ReturnType<typeof vi.fn>;
  sortear: ReturnType<typeof vi.fn>;
  panel: HTMLElement;
}

/** La espera pregunta primero por el enlace de la noche, que baja aparte: hasta saberlo no elige qué QR arma. */
const elegirElQr = async (): Promise<void> => {
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
};

/**
 * Prende la ronda (`app.frozen`) y abre la espera con un `Sorteo` de prueba y el panel de juegos abierto. `premios`: cuántos
 * se sortean. `extra.nombres`: la gente de la lista. `extra.juegos`: los juegos que ofrece el panel.
 */
async function abrirEspera(premios = 1, extra: { nombres?: string[]; juegos?: typeof BASE; raffleId?: bigint } = {}): Promise<Abierta> {
  const { mostrarEspera } = await import("./espera");
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: extra.nombres ?? NOMBRES, listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1, ...(extra.raffleId !== undefined ? { raffleId: extra.raffleId } : {}) };
  app.game = "race";
  const elegirJuego = vi.fn((g: string) => {
    // Como `elegirJuego` de freeze.ts: queda elegido, y `juegos()` lo refleja.
    h.elegido = g;
  });
  const sortear = vi.fn();
  mostrarEspera(() => 30, { sortear, aMano: () => false, graba: false, juegos: (() => juegos(extra.juegos)) as never, elegirJuego, premios: () => premios });
  await elegirElQr();
  // La espera trae su botón de "Cambiar de juego": el toque abre el panel.
  (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
  const panel = document.querySelector(".espera-juegos") as HTMLElement;
  return { elegirJuego, sortear, panel };
}

/** `scrollIntoView` no existe en jsdom: se anota con qué se lo llama. */
const llevadas = vi.fn();
let rectOriginal: typeof Element.prototype.getBoundingClientRect;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  armarPagina();
  h.reduce = false;
  h.ancho = 1366;
  h.semilla = 0;
  h.elegido = "race";
  llevadas.mockClear();
  (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView = llevadas;
  rectOriginal = Element.prototype.getBoundingClientRect;
  // jsdom no tiene matchMedia: la espera la consulta (ajustar) y el botón, para el movimiento reducido.
  vi.stubGlobal("matchMedia", (q: string) => ({
    // Reducir el movimiento, o un ancho de pantalla: (max-width: Npx) se cumple si la pantalla simulada es de N o menos.
    matches: (q.includes("prefers-reduced-motion") && h.reduce) || (/max-width:\s*(\d+)px/u.test(q) && h.ancho <= Number(/max-width:\s*(\d+)px/u.exec(q)?.[1])),
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // La semilla del toque, fija para la prueba: cada clic toma el valor de `h.semilla`.
  vi.stubGlobal("crypto", { getRandomValues: (a: Uint32Array) => { a[0] = h.semilla; return a; } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Element.prototype.getBoundingClientRect = rectOriginal;
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  document.body.innerHTML = "";
});

/** Con la pantalla del mundo (#773) los botones de la página están escondidos: al cerrar la espera sigue la tecla del mundo. */
describe("cerrar la espera con la pantalla del mundo", () => {
  const cerrar = (): void => void dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  const poner = (tecla: string): void => {
    document.body.insertAdjacentHTML("beforeend", `<section style="display:none"><button id="btn-draw" disabled></button><button id="btn-espera"></button></section><button id="mundo-abrir-detalles"></button>${tecla}`);
  };
  it("el foco va a la tecla que se ve", async () => {
    poner('<button id="mundo-sigue"></button>');
    const { panel } = await abrirEspera();
    // El primer Escape cierra los juegos; el segundo, la espera.
    cerrar();
    expect(panel.hidden).toBe(true);
    cerrar();
    expect(document.querySelector(".espera")).toBeNull();
    expect(document.activeElement?.id).toBe("mundo-sigue");
  });
  it("y si la tecla está apagada, a Detalles", async () => {
    poner('<button id="mundo-sigue" disabled></button>');
    await abrirEspera();
    cerrar();
    cerrar();
    expect(document.activeElement?.id).toBe("mundo-abrir-detalles");
  });
});

const resaltadas = (panel: HTMLElement): string[] =>
  [...panel.querySelectorAll("[data-game][aria-pressed='true']")].map((b) => (b as HTMLElement).dataset.game ?? "");

const botonAzar = (): HTMLButtonElement => document.querySelector(".espera-juegos [data-azar]") as HTMLButtonElement;

/** Recorre los timers hasta que la ruleta termina y el panel se cierra (la ruleta y la marca de llegada, unos cuatro segundos). */
function correrLaAnimacion(): void {
  for (let i = 0; i < 80 && vi.getTimerCount() > 1; i++) vi.advanceTimersByTime(100);
}

/**
 * Toca el botón con la semilla dada y deja correr la ruleta de a 50 ms. Devuelve el juego que quedó y todas las tarjetas
 * que se vieron encendidas por el camino. Si el panel está cerrado, lo abre primero.
 */
function sortearUna(elegirJuego: ReturnType<typeof vi.fn>, panel: HTMLElement, semilla: number): { quedo: string; vistas: Set<string> } {
  h.semilla = semilla;
  if (panel.hidden) (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
  const vistas = new Set<string>();
  botonAzar().click();
  for (let i = 0; i < 160 && !panel.hidden; i++) {
    for (const g of resaltadas(panel)) vistas.add(g);
    vi.advanceTimersByTime(50);
  }
  const ultima = elegirJuego.mock.calls[elegirJuego.mock.calls.length - 1];
  return { quedo: String(ultima?.[0] ?? ""), vistas };
}

/**
 * Cuántos temporizadores quedan una vez asentada la espera. Al abrirse deja unos cortos que vencen enseguida: quedan el reloj
 * de la cuenta y poco más, y es contra eso que se compara lo que deja o no deja la ruleta.
 */
function temporizadoresAsentados(): number {
  vi.advanceTimersByTime(1000);
  return vi.getTimerCount();
}

/** Semillas de toda clase: chicas, grandes y el máximo de 32 bits. Con la semilla 0 la ruleta arranca justo en la carrera. */
const SEMILLAS = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 144, 12345, 2147483647, 4294967295];

/**
 * El pase entró apagado el 13 de noviembre de 2026: en Mostrar en grande la tarjeta elegida se apagaba a la mitad cada
 * vuelta, frente a la sala, y se podía leer como si el juego cambiara solo. Arreglado eso (issue 71), vuelve prendido;
 * el interruptor sigue y, apagado, ni con el panel quieto ni después de un toque arranca.
 */
describe("el interruptor del pase de tarjetas", () => {
  afterEach(async () => {
    const { forzarAtencion } = await import("../estilos-atencion");
    forzarAtencion("pase", null);
  });

  it("el interruptor viene prendido", async () => {
    const { ATENCION_PRENDIDA, atencionPrendida } = await import("../estilos-atencion");
    expect(ATENCION_PRENDIDA.pase).toBe(true);
    expect(atencionPrendida("pase")).toBe(true);
  });

  it("apagado, con el panel quieto no arranca, y un toque dentro del panel tampoco lo arma", async () => {
    const { forzarAtencion } = await import("../estilos-atencion");
    forzarAtencion("pase", false);
    const { panel } = await abrirEspera();
    vi.advanceTimersByTime(12000);
    expect(panel.classList.contains("pase")).toBe(false);
    panel.dispatchEvent(new Event("pointermove"));
    vi.advanceTimersByTime(12000);
    expect(panel.classList.contains("pase")).toBe(false);
    expect(panel.querySelectorAll(".pase-viva, .pase-atras")).toHaveLength(0);
    // La tarjeta elegida sigue con su marca: nada la apaga.
    expect(resaltadas(panel)).toEqual(["race"]);
  });
});

describe("el pase de tarjetas del selector", () => {
  // El mecanismo, con el interruptor prendido a mano como lo trae el sitio: la prueba no depende de ese valor.
  beforeEach(async () => {
    const { forzarAtencion } = await import("../estilos-atencion");
    forzarAtencion("pase", true);
  });

  /** La tarjeta marcada como viva del pase. */
  const viva = (panel: HTMLElement): number =>
    [...panel.querySelectorAll<HTMLElement>("[data-game]")].findIndex((t) => t.classList.contains("pase-viva"));

  it("al cerrar el panel y al cerrar la espera, el pase queda parado sin marcas puestas", async () => {
    const { panel } = await abrirEspera();
    vi.advanceTimersByTime(6000);
    expect(panel.classList.contains("pase")).toBe(true);
    // Cerrar el panel apaga el pase: sin marcas ni bucles colgados.
    (document.querySelector("[data-juegos-listo]") as HTMLButtonElement).click();
    expect(panel.classList.contains("pase")).toBe(false);
    expect(panel.querySelectorAll(".pase-viva, .pase-atras")).toHaveLength(0);
    // Y al volver a abrirlo, el pase se rearma: a los ~6 s vuelve a entrar.
    (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(6000);
    expect(panel.classList.contains("pase")).toBe(true);
  });

  it("tras ~6 s sin tocar el panel da una sola vuelta, de a una tarjeta, y queda quieto sin marcas ni temporizadores hasta un toque", async () => {
    const { panel } = await abrirEspera();
    vi.advanceTimersByTime(5900);
    expect(panel.classList.contains("pase")).toBe(false);
    vi.advanceTimersByTime(100);
    expect(panel.classList.contains("pase")).toBe(true);
    // Una vuelta: cada tarjeta pasa adelante una vez, en orden y de a una, con el paso que da `pasoDelPase`.
    const tarjetas = [...panel.querySelectorAll<HTMLElement>("[data-game]")];
    const { pasoDelPase } = await import("./espera-pase");
    for (let i = 0; i < tarjetas.length; i++) {
      expect(viva(panel)).toBe(i);
      expect(panel.querySelectorAll(".pase-viva")).toHaveLength(1);
      vi.advanceTimersByTime(pasoDelPase(tarjetas.length));
    }
    // Pasada la última, vuelve a su lugar y el panel suelta la marca.
    expect(panel.querySelectorAll(".pase-viva")).toHaveLength(0);
    vi.advanceTimersByTime(600);
    expect(panel.classList.contains("pase")).toBe(false);
    // Quieto: un minuto después no hubo ningún paso más, y lo armado es solo lo de la espera (su reloj), igual que al terminar.
    const quieto = vi.getTimerCount();
    for (let t = 0; t < 60000; t += 500) {
      vi.advanceTimersByTime(500);
      expect(panel.classList.contains("pase")).toBe(false);
      expect(panel.querySelectorAll(".pase-viva")).toHaveLength(0);
    }
    expect(vi.getTimerCount()).toBe(quieto);
    // Un toque rearma solo la espera de ~6 s: un temporizador más. Si la vuelta hubiera dejado uno colgado, el toque lo
    // habría cortado y la cuenta no subiría.
    panel.dispatchEvent(new Event("pointermove"));
    expect(vi.getTimerCount()).toBe(quieto + 1);
    vi.advanceTimersByTime(5900);
    expect(panel.classList.contains("pase")).toBe(false);
    vi.advanceTimersByTime(100);
    expect(panel.classList.contains("pase")).toBe(true);
    // Y la vuelta nueva empieza por la primera.
    expect(viva(panel)).toBe(0);
  });

  it("ninguna tarjeta recibe opacidad baja ni se achica por el pase: el CSS solo agranda un poco la de adelante", () => {
    const css = readFileSync("src/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((m) => ({ selector: (m[1] ?? "").trim(), cuerpo: m[2] ?? "" }))
      .filter((r) => /\.pase\b/.test(r.selector));
    // Las reglas del pase están: la prueba no pasa en vacío.
    expect(reglas.some((r) => r.selector.includes(".pase-viva"))).toBe(true);
    for (const r of reglas) {
      expect(r.cuerpo, r.selector).not.toMatch(/opacity|filter|visibility/);
      for (const m of r.cuerpo.matchAll(/scale\(\s*([\d.]+)/g)) expect(Number(m[1]), r.selector).toBeGreaterThanOrEqual(1);
    }
    // Y el código no manda ninguna tarjeta hacia atrás.
    expect(readFileSync("src/ui/espera.ts", "utf8")).not.toContain("pase-atras");
  });

  it("en Mostrar en grande, durante toda la vuelta la elegida sigue siendo la única marcada y ninguna tarjeta va hacia atrás", async () => {
    const { panel } = await abrirEspera();
    // El panel es el de la espera en grande: la vista de Mostrar en grande.
    expect(panel.closest(".espera")).not.toBeNull();
    vi.advanceTimersByTime(6000);
    expect(panel.classList.contains("pase")).toBe(true);
    const tarjetas = [...panel.querySelectorAll<HTMLElement>("[data-game]")];
    // Cada paso y la mitad de cada paso, hasta pasado el final: la única marca del pase es la de adelante, de a una.
    for (let paso = 0; paso < tarjetas.length * 2 + 4; paso++) {
      expect(resaltadas(panel)).toEqual(["race"]);
      for (const t of tarjetas) expect([...t.classList].filter((c) => c.startsWith("pase")), t.dataset.game).toEqual(t.classList.contains("pase-viva") ? ["pase-viva"] : []);
      expect(panel.querySelectorAll(".pase-viva").length).toBeLessThanOrEqual(1);
      vi.advanceTimersByTime(750);
    }
  });

  it("una interacción corta el pase y el panel vuelve al estado normal", async () => {
    const { panel } = await abrirEspera();
    vi.advanceTimersByTime(6000);
    expect(panel.classList.contains("pase")).toBe(true);
    panel.dispatchEvent(new Event("pointermove"));
    expect(panel.classList.contains("pase")).toBe(false);
    expect(panel.querySelectorAll(".pase-viva, .pase-atras")).toHaveLength(0);
    // La elección real no la toca el pase: una sola tarjeta con aria-pressed, la elegida.
    const marcadas = panel.querySelectorAll<HTMLElement>("[data-game][aria-pressed='true']");
    expect(marcadas).toHaveLength(1);
    expect(marcadas[0]?.dataset.game).toBe("race");
    // Y sin más interacción, el pase vuelve a armarse a los ~6 s.
    vi.advanceTimersByTime(6000);
    expect(panel.classList.contains("pase")).toBe(true);
  });

  it("con la ruleta de Sorprendeme corriendo, el pase no arranca: la de ella manda", async () => {
    const { panel } = await abrirEspera();
    (panel.querySelector("[data-azar]") as HTMLButtonElement).click();
    // La inactividad de ~6 s alcanza de sobra mientras la ruleta recorre (~2,5 s).
    vi.advanceTimersByTime(3000);
    expect(panel.classList.contains("pase")).toBe(false);
    correrLaAnimacion();
    // La ruleta terminó y eligió: el panel se cerró, nunca hubo pase.
    expect(panel.hidden).toBe(true);
    expect(panel.classList.contains("pase")).toBe(false);
  });

  /** Cuánto tarda la vuelta desde que entra hasta que el panel suelta la marca, de a 10 ms. Null si no entró. */
  const duracionDeLaVuelta = (panel: HTMLElement): number | null => {
    vi.advanceTimersByTime(6000);
    if (!panel.classList.contains("pase")) return null;
    let ms = 0;
    while (panel.classList.contains("pase") && ms < 60000) {
      vi.advanceTimersByTime(10);
      ms += 10;
    }
    return ms;
  };

  it.each([2, 7, 30, 200])("con %i juegos la vuelta entera dura menos de 5 s, sin mover nada más después", async (cuantos) => {
    const muchos = Array.from({ length: cuantos }, (_, i) => ({ game: `juego${i}`, nombre: `Juego ${i}`, rango: "2–200", recomendado: false }));
    h.elegido = "juego0";
    const { panel } = await abrirEspera(1, { juegos: muchos });
    expect(panel.querySelectorAll("[data-game]")).toHaveLength(cuantos);
    const ms = duracionDeLaVuelta(panel);
    expect(ms).not.toBeNull();
    expect(ms ?? 0).toBeLessThan(5000);
    // Al terminar queda quieta: ninguna marca del pase y la elegida de siempre sigue siendo la única marcada.
    expect(panel.querySelectorAll(".pase-viva")).toHaveLength(0);
    expect(resaltadas(panel)).toEqual(["juego0"]);
  });

  it("con movimiento reducido no hay pase", async () => {
    h.reduce = true;
    const { panel } = await abrirEspera();
    vi.advanceTimersByTime(12000);
    expect(panel.classList.contains("pase")).toBe(false);
  });
});

describe("el botón Sorprendeme", () => {
  it("está en el panel Elegí el juego, en español, sin dado ni ícono y sin la palabra azar", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    await abrirEspera();
    const boton = botonAzar();
    expect(boton).not.toBeNull();
    expect(boton.textContent?.trim()).toBe("Sorprendeme");
    // Ni el dado ni ningún dibujo adentro: solo el nombre.
    expect(boton.children).toHaveLength(0);
    expect(boton.textContent).not.toMatch(/🎲|azar|dado/i);
    expect(boton.className).toContain("ghost");
    // Y en todo el panel que ve la sala, la palabra azar no aparece.
    expect(document.querySelector(".espera-juegos")?.textContent).not.toMatch(/azar/i);
    // Va junto a Listo, en la barra pegada abajo: los dos quedan a la vista aunque la lista de juegos se recorra.
    const barra = document.querySelector(".espera-juegos .espera-juegos-acc");
    expect(barra?.querySelector("[data-azar]")).toBe(boton);
    expect(barra?.querySelector("[data-juegos-listo]")).not.toBeNull();
  });

  it("en inglés dice Surprise me, sin dado ni ícono", async () => {
    const { setLang } = await import("../i18n");
    setLang("en");
    await abrirEspera();
    const boton = botonAzar();
    expect(boton.textContent?.trim()).toBe("Surprise me");
    expect(boton.children).toHaveLength(0);
    expect(boton.textContent).not.toMatch(/🎲|dice|random/i);
  });

  it("al tocarlo lanza la animación y después elige, como si se tocara la tarjeta", async () => {
    const { elegirJuego, panel } = await abrirEspera();
    expect(panel.hidden).toBe(false);
    botonAzar().click();

    // Mientras corre, no eligió todavía, pero ya hay una tarjeta resaltada.
    expect(elegirJuego).not.toHaveBeenCalled();
    expect(resaltadas(panel)).toHaveLength(1);

    correrLaAnimacion();

    // El mismo camino que tocar la tarjeta: se elige y el panel se cierra. El de partida (la carrera) no sale.
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, h.semilla, "race").elegido?.game;
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    expect(elegirJuego).toHaveBeenCalledWith(esperado);
    // Con 7 personas, la Chovena (8–80) y el Teleférico (16–200) no pueden salir.
    expect(["chovena", "teleferico"]).not.toContain(elegirJuego.mock.calls[0]?.[0]);
    expect(panel.hidden).toBe(true);
    // Y el nombre del juego queda pintado en la espera.
    const nombre = document.querySelector(".espera-juego-n b");
    expect(nombre?.textContent).toBe(juegos().find((j) => j.game === elegirJuego.mock.calls[0]?.[0])?.nombre);
  });

  it("con movimiento reducido no hay ruleta: elige directo, y la tarjeta se queda marcada lo mismo antes de cerrar", async () => {
    h.reduce = true;
    const { elegirJuego, panel } = await abrirEspera();
    botonAzar().click();
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, h.semilla, "race").elegido?.game;
    expect(elegirJuego).toHaveBeenCalledWith(esperado);
    // Sin recorrido: una sola tarjeta marcada, la elegida, con la marca de llegada y sin la de giro.
    expect(resaltadas(panel)).toEqual([esperado]);
    expect(panel.querySelector(".azar-quedo")?.getAttribute("data-game")).toBe(esperado);
    expect(panel.classList.contains("girando")).toBe(false);
    // La espera es la misma: el panel no se cierra de golpe.
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(QUEDA_MS - 1);
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(panel.hidden).toBe(true);
    // Y la lista no se movió: con movimiento reducido el desplazamiento es sin animación.
    expect(llevadas).not.toHaveBeenCalled();
  });
});

describe("mientras gira", () => {
  it("las semillas de la prueba arrancan la ruleta en tarjetas distintas de la elegida de partida", () => {
    // Si todas arrancaran en la carrera, la prueba de abajo no vería nunca dos tarjetas encendidas.
    const arranques = new Set(SEMILLAS.map((s) => catalogo()[elegirAlAzar(catalogo(), NOMBRES.length, s, "race").recorrido[0]?.indice ?? 0]?.game));
    expect(arranques.size).toBeGreaterThanOrEqual(3);
    expect([...arranques].filter((g) => g !== "race").length).toBeGreaterThanOrEqual(2);
  });

  it.each(SEMILLAS)("con la semilla %i queda una sola tarjeta encendida en cada paso y termina en el elegido", async (semilla) => {
    h.semilla = semilla;
    const { elegirJuego, panel } = await abrirEspera();
    // De partida está elegida la carrera: es la tarjeta violeta.
    expect(resaltadas(panel)).toEqual(["race"]);
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, semilla, "race");
    botonAzar().click();
    const ultimo = esperado.recorrido.length - 1;
    esperado.recorrido.forEach((paso, i) => {
      // La que estaba elegida de partida se apagó: solo brilla la que recorre la ruleta.
      expect(resaltadas(panel), `paso ${i}`).toEqual([catalogo()[paso.indice]?.game]);
      if (i < ultimo) {
        expect(elegirJuego, `paso ${i}`).not.toHaveBeenCalled();
        vi.advanceTimersByTime(paso.pausa);
      }
    });
    // La luz cayó: se elige ya y la tarjeta queda marcada. El panel sigue ahí hasta que la sala la vea.
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    expect(elegirJuego).toHaveBeenCalledWith(esperado.elegido?.game);
    expect(panel.querySelector(".azar-quedo")?.getAttribute("data-game")).toBe(esperado.elegido?.game);
    expect(resaltadas(panel)).toEqual([esperado.elegido?.game]);
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(QUEDA_MS - 1);
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(panel.hidden).toBe(true);
    expect(elegirJuego).toHaveBeenCalledTimes(1);
  });

  it("el elegido de partida se apaga al arrancar y queda una sola encendida, también en el primer cuadro", async () => {
    h.semilla = 5;
    const { panel } = await abrirEspera();
    expect(panel.querySelector("[data-game='race']")?.getAttribute("aria-pressed")).toBe("true");
    botonAzar().click();
    expect(resaltadas(panel)).toHaveLength(1);
    // La carrera no es el arranque de esta semilla: tiene que haberse apagado.
    expect(resaltadas(panel)).not.toContain("race");
  });

  it("el panel avisa que gira: las tarjetas que no pueden salir se distinguen y el botón queda en marcha", async () => {
    h.semilla = 5;
    const cincuenta = Array.from({ length: 50 }, (_, i) => `Persona ${i + 1}`);
    const { panel } = await abrirEspera(1, { nombres: cincuenta });
    expect(panel.classList.contains("girando")).toBe(false);
    expect(botonAzar().hasAttribute("aria-disabled")).toBe(false);
    botonAzar().click();
    vi.advanceTimersByTime(300);
    expect(panel.classList.contains("girando")).toBe(true);
    expect(botonAzar().getAttribute("aria-disabled")).toBe("true");
    // Con 50 personas el sapo (hasta 40) y el trompo (hasta 14) no pueden salir: son los únicos sin la marca de "en juego".
    const sinMarca = [...panel.querySelectorAll<HTMLElement>("[data-game]")].filter((c) => c.dataset.enJuego === undefined).map((c) => c.dataset.game);
    expect(sinMarca.sort()).toEqual(["sapo", "trompo"]);
    correrLaAnimacion();
    // Al cerrar no queda nada de la marca de giro.
    expect(panel.classList.contains("girando")).toBe(false);
    expect(botonAzar().hasAttribute("aria-disabled")).toBe(false);
    expect(panel.querySelectorAll("[data-en-juego], .azar-quedo")).toHaveLength(0);
  });

  it("con la lista entera a la vista no se la mueve a cada paso: la ruleta no llama a scrollIntoView", async () => {
    h.semilla = 5;
    const { panel } = await abrirEspera();
    // jsdom no tiene diseño y los dos altos valen 0: la prueba pasaría sola. Se fijan iguales, a propósito, para que el panel
    // no se recorra (con la lista que se recorre, la ruleta sí mueve la lista: ver más abajo).
    Object.defineProperty(panel, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(panel, "clientHeight", { value: 600, configurable: true });
    botonAzar().click();
    correrLaAnimacion();
    expect(panel.hidden).toBe(true);
    expect(llevadas).not.toHaveBeenCalled();
  });

  it("la luz da la vuelta: con las tarjetas en una grilla, el recorrido sigue el orden del ángulo y no el de la lista", async () => {
    // Cinco tarjetas en dos columnas: jsdom no tiene diseño, así que cada tarjeta dice dónde está según su lugar.
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      const caja = (left: number, top: number, width: number, height: number): DOMRect =>
        ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
      if (this.classList.contains("espera-juegos-lista")) return caja(0, 0, 400, 480);
      const lista = this.parentElement;
      if (this.classList.contains("espera-juego-op") && lista?.classList.contains("espera-juegos-lista")) {
        const i = [...lista.children].indexOf(this);
        return caja((i % 2) * 200, Math.floor(i / 2) * 160, 190, 150);
      }
      return rectOriginal.call(this);
    };
    h.semilla = 12345;
    const { panel } = await abrirEspera();
    const centroDe = (i: number): { x: number; y: number } => ({ x: (i % 2) * 200 + 95, y: Math.floor(i / 2) * 160 + 75 });
    const enOrden = enRueda(catalogo(), (j) => centroDe(catalogo().findIndex((c) => c.game === j.game)), { x: 200, y: 240 });
    // Con 7 personas la luz pasa por las que encajan, en este orden de vuelta.
    expect(enOrden.map((j) => j.game)).not.toEqual(catalogo().map((j) => j.game));
    const esperado = elegirAlAzar(enOrden, NOMBRES.length, h.semilla, "race");
    const vistas: string[] = [];
    botonAzar().click();
    for (const paso of esperado.recorrido) {
      vistas.push(resaltadas(panel)[0] ?? "");
      vi.advanceTimersByTime(paso.pausa);
    }
    expect(vistas).toEqual(esperado.recorrido.map((p) => enOrden[p.indice]?.game));
  });

  it("cerrar el panel a mitad de la ruleta la detiene y no elige nada", async () => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    botonAzar().click();
    vi.advanceTimersByTime(600);
    (document.querySelector(".espera-juegos [data-juegos-listo]") as HTMLButtonElement).click();
    expect(panel.hidden).toBe(true);
    correrLaAnimacion();
    expect(elegirJuego).not.toHaveBeenCalled();
  });

  it("un toque en una tarjeta mientras gira no corta la ruleta ni elige ese juego", async () => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    botonAzar().click();
    vi.advanceTimersByTime(300);
    (panel.querySelector("[data-game='trompo']") as HTMLButtonElement).click();
    expect(panel.hidden).toBe(false);
    expect(elegirJuego).not.toHaveBeenCalled();
    correrLaAnimacion();
    expect(elegirJuego).toHaveBeenCalledTimes(1);
  });

  it("un segundo toque en Sorprendeme mientras gira no arranca otra ruleta", async () => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    botonAzar().click();
    vi.advanceTimersByTime(300);
    const timers = vi.getTimerCount();
    h.semilla = 99;
    botonAzar().click();
    expect(vi.getTimerCount()).toBe(timers);
    correrLaAnimacion();
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    expect(elegirJuego).toHaveBeenCalledWith(elegirAlAzar(catalogo(), NOMBRES.length, 5, "race").elegido?.game);
    expect(panel.hidden).toBe(true);
  });
});

describe("el elegido se queda marcado donde cayó", () => {
  it("la tarjeta lleva la marca de llegada desde el último paso y la mantiene el tiempo que se pide", async () => {
    h.semilla = 5;
    const { panel } = await abrirEspera();
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, 5, "race");
    botonAzar().click();
    const hastaLlegar = esperado.recorrido.slice(0, -1).reduce((a, p) => a + p.pausa, 0);
    vi.advanceTimersByTime(hastaLlegar - 1);
    expect(panel.querySelector(".azar-quedo")).toBeNull();
    vi.advanceTimersByTime(1);
    expect(panel.querySelector(".azar-quedo")?.getAttribute("data-game")).toBe(esperado.elegido?.game);
    // La pausa de un paso de la ruleta (medio segundo) no alcanza: la marca dura más que eso.
    vi.advanceTimersByTime(600);
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector(".azar-quedo")).not.toBeNull();
    vi.advanceTimersByTime(QUEDA_MS - 600);
    expect(panel.hidden).toBe(true);
  });

  it("un toque en otra tarjeta o en Sorprendeme mientras se queda marcada no cambia nada", async () => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, 5, "race");
    botonAzar().click();
    vi.advanceTimersByTime(esperado.recorrido.slice(0, -1).reduce((a, p) => a + p.pausa, 0) + 200);
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    (panel.querySelector("[data-game='trompo']") as HTMLButtonElement).click();
    botonAzar().click();
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    expect(panel.querySelector(".azar-quedo")?.getAttribute("data-game")).toBe(esperado.elegido?.game);
  });

  /** Un panel que mide más de lo que se ve: `visible` es el alto de la pantalla, y cada tarjeta mide 150 px (dos filas y media son 375). */
  function recorrerse(panel: HTMLElement, visible: number): void {
    Object.defineProperty(panel, "scrollHeight", { value: 900, configurable: true });
    Object.defineProperty(panel, "clientHeight", { value: visible, configurable: true });
    for (const tarjeta of panel.querySelectorAll(".espera-juego-op")) Object.defineProperty(tarjeta, "offsetHeight", { value: 150, configurable: true });
  }

  it.each([375, 700])("con %i px a la vista (dos filas y media o más) la ruleta corre aunque la lista se recorra, y la lista sigue a la luz sin quedar debajo de la barra", async (visible) => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    // Un celular parado: se ven más de dos filas y media de tarjetas.
    recorrerse(panel, visible);
    botonAzar().click();
    expect(panel.classList.contains("girando")).toBe(true);
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, 5, "race");
    // Cada paso lleva la tarjeta encendida a la vista, lo justo (las del medio no se mueven si ya se ven).
    expect(llevadas).toHaveBeenLastCalledWith({ block: "nearest" });
    const pasos = esperado.recorrido.length;
    correrLaAnimacion();
    expect(llevadas.mock.calls.filter(([o]) => o.block === "nearest")).toHaveLength(pasos);
    // Y al caer, la tarjeta final se lleva al medio una sola vez.
    expect(llevadas.mock.calls.filter(([o]) => o.block === "center")).toEqual([[{ block: "center", behavior: "smooth" }]]);
    expect(elegirJuego).toHaveBeenCalledWith(esperado.elegido?.game);
    expect(panel.hidden).toBe(true);
  });

  it.each([250, 340, 374])("con %i px a la vista (menos de dos filas y media) no hay ruleta: queda marcado el elegido y se lo lleva a la vista, sin temblor", async (visible) => {
    h.semilla = 5;
    const { elegirJuego, panel } = await abrirEspera();
    // Un celular acostado o un zoom de 200 %: el panel mide más de lo que se ve, y entra una fila o poco más. A 340 px caben
    // dos filas justas de 150 pero no el título que va arriba: es el caso del celular acostado a 844 x 390.
    recorrerse(panel, visible);
    botonAzar().click();
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, 5, "race").elegido?.game;
    // Ya eligió y no pasó por ninguna otra tarjeta: una sola marcada, la de llegada, sin la marca de giro.
    expect(elegirJuego).toHaveBeenCalledWith(esperado);
    expect(resaltadas(panel)).toEqual([esperado]);
    expect(panel.querySelector(".azar-quedo")?.getAttribute("data-game")).toBe(esperado);
    expect(panel.classList.contains("girando")).toBe(false);
    // Se lleva a la vista una sola vez: la tarjeta final, al medio, con animación.
    expect(llevadas).toHaveBeenCalledTimes(1);
    expect(llevadas).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
    expect(panel.hidden).toBe(false);
    vi.advanceTimersByTime(QUEDA_MS);
    expect(panel.hidden).toBe(true);
    expect(llevadas).toHaveBeenCalledTimes(1);
  });
});

describe("al volver a abrir el panel, el juego elegido se ve", () => {
  /** El panel mide más de lo que se ve cuando `alto` pasa de `visible`. En jsdom no hay diseño: los dos valen 0 si no se fijan. */
  function fijarAlto(panel: HTMLElement, alto: number, visible: number): void {
    Object.defineProperty(panel, "scrollHeight", { value: alto, configurable: true });
    Object.defineProperty(panel, "clientHeight", { value: visible, configurable: true });
  }
  /** Cierra el panel con Listo y lo vuelve a abrir con Cambiar de juego, sin contar lo que se movió antes. */
  function volverAAbrir(panel: HTMLElement): void {
    (panel.querySelector("[data-juegos-listo]") as HTMLButtonElement).click();
    expect(panel.hidden).toBe(true);
    llevadas.mockClear();
    (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
    expect(panel.hidden).toBe(false);
  }

  it("con la lista recorriéndose por dentro lleva la tarjeta elegida a la vista, lo justo, una sola vez", async () => {
    h.elegido = "wheel";
    const { panel } = await abrirEspera();
    fijarAlto(panel, 900, 400);
    volverAAbrir(panel);
    expect(llevadas).toHaveBeenCalledTimes(1);
    expect(llevadas).toHaveBeenCalledWith({ block: "nearest" });
    const llevada = llevadas.mock.contexts[0] as HTMLElement;
    expect(llevada.dataset.game).toBe("wheel");
    expect(llevada.getAttribute("aria-pressed")).toBe("true");
  });

  it("lleva la que quedó elegida después de cambiarla, no la de partida", async () => {
    const { panel } = await abrirEspera();
    fijarAlto(panel, 900, 400);
    (panel.querySelector("[data-game='pinata']") as HTMLButtonElement).click();
    expect(h.elegido).toBe("pinata");
    volverAAbrir(panel);
    expect((llevadas.mock.contexts[0] as HTMLElement).dataset.game).toBe("pinata");
  });

  it("con la lista entera a la vista (el alto de adentro igual al de afuera, fijado a propósito) no la mueve", async () => {
    h.elegido = "wheel";
    const { panel } = await abrirEspera();
    fijarAlto(panel, 600, 600);
    volverAAbrir(panel);
    expect(llevadas).not.toHaveBeenCalled();
  });

  it("sin ningún juego marcado no mueve nada ni falla", async () => {
    h.elegido = "ninguno";
    const { panel } = await abrirEspera();
    fijarAlto(panel, 900, 400);
    volverAAbrir(panel);
    expect(llevadas).not.toHaveBeenCalled();
  });
});

describe("si nace el número con la ruleta andando", () => {
  // Se cuentan los temporizadores de la ruleta: el del pase (armado al abrir el panel, cortado por la ruleta) no entra.
  beforeEach(async () => {
    const { forzarAtencion } = await import("../estilos-atencion");
    forzarAtencion("pase", false);
  });
  afterEach(async () => {
    const { forzarAtencion } = await import("../estilos-atencion");
    forzarAtencion("pase", null);
  });

  it("a mitad de la ruleta: no elige nada, no queda ningún temporizador suyo y el show sigue con el juego de partida", async () => {
    h.semilla = 5;
    const { nacioElNumero } = await import("./espera");
    const { elegirJuego, sortear, panel } = await abrirEspera();
    const base = temporizadoresAsentados();
    botonAzar().click();
    vi.advanceTimersByTime(700);
    expect(vi.getTimerCount()).toBe(base + 1);
    expect(panel.classList.contains("girando")).toBe(true);

    nacioElNumero();

    // El sorteo arrancó solo y la lista se cerró sin que la ruleta termine de elegir.
    expect(sortear).toHaveBeenCalledTimes(1);
    expect(panel.hidden).toBe(true);
    expect(panel.classList.contains("girando")).toBe(false);
    // Sin temporizadores de la ruleta: ni a que se venzan vuelve a elegir.
    expect(vi.getTimerCount()).toBe(base);
    vi.advanceTimersByTime(10_000);
    expect(elegirJuego).not.toHaveBeenCalled();
    // El juego sigue siendo el de partida, y el nombre de la espera también.
    expect(h.elegido).toBe("race");
    expect(document.querySelector(".espera-juego-n b")?.textContent).toBe("Carrera de llamas");
  });

  it("con la tarjeta ya marcada: el juego que la sala veía es el que se cuenta, y el panel se cierra", async () => {
    h.semilla = 5;
    const { nacioElNumero } = await import("./espera");
    const { elegirJuego, sortear, panel } = await abrirEspera();
    const base = temporizadoresAsentados();
    const esperado = elegirAlAzar(catalogo(), NOMBRES.length, 5, "race");
    botonAzar().click();
    vi.advanceTimersByTime(esperado.recorrido.slice(0, -1).reduce((a, p) => a + p.pausa, 0) + 300);
    expect(panel.querySelector(".azar-quedo")).not.toBeNull();

    nacioElNumero();

    expect(sortear).toHaveBeenCalledTimes(1);
    expect(panel.hidden).toBe(true);
    // Sin temporizadores de la ruleta.
    expect(vi.getTimerCount()).toBe(base);
    expect(elegirJuego).toHaveBeenCalledTimes(1);
    expect(h.elegido).toBe(esperado.elegido?.game);
    vi.advanceTimersByTime(10_000);
    expect(elegirJuego).toHaveBeenCalledTimes(1);
  });
});

describe("el juego que ya estaba elegido", () => {
  it("nunca sale otra vez: cada toque cambia de juego", async () => {
    const { elegirJuego, panel } = await abrirEspera();
    for (let semilla = 0; semilla < 60; semilla++) {
      const antes = h.elegido;
      const { quedo } = sortearUna(elegirJuego, panel, semilla);
      expect(quedo, `semilla ${semilla}`).not.toBe(antes);
      expect(h.elegido).toBe(quedo);
    }
  });

  it("con la semilla 7 y 7 personas, que antes caía en la carrera estando elegida, ahora cae en otro", async () => {
    const { elegirJuego, panel } = await abrirEspera();
    expect(h.elegido).toBe("race");
    expect(sortearUna(elegirJuego, panel, 7).quedo).not.toBe("race");
  });
});

describe("los premios que se sortean", () => {
  it("con 9 premios la carrera, que cuenta hasta 8, no sale ni se enciende nunca, y el sapo, que cuenta 12, sí", async () => {
    const { elegirJuego, panel } = await abrirEspera(9);
    const salieron = new Set<string>();
    const vistasTodas = new Set<string>();
    for (let semilla = 0; semilla < 60; semilla++) {
      const { quedo, vistas } = sortearUna(elegirJuego, panel, semilla);
      salieron.add(quedo);
      for (const g of vistas) vistasTodas.add(g);
    }
    expect(salieron).not.toContain("race");
    expect(vistasTodas).not.toContain("race");
    expect(salieron).toContain("sapo");
    // Y no queda nada fuera por demás: los que no tienen tope siguen saliendo.
    expect(salieron).toContain("wheel");
    expect(salieron).toContain("pinata");
  });

  it("con 13 premios no salen ni la carrera ni el sapo", async () => {
    const { elegirJuego, panel } = await abrirEspera(13);
    const salieron = new Set<string>();
    for (let semilla = 0; semilla < 60; semilla++) salieron.add(sortearUna(elegirJuego, panel, semilla).quedo);
    expect([...salieron].sort()).toEqual(["pinata", "trompo", "wheel"]);
  });

  it("con un solo premio salen todos los que encajan con la gente, la carrera y el sapo también", async () => {
    const { elegirJuego, panel } = await abrirEspera(1);
    const salieron = new Set<string>();
    for (let semilla = 0; semilla < 80; semilla++) salieron.add(sortearUna(elegirJuego, panel, semilla).quedo);
    expect([...salieron].sort()).toEqual(["pinata", "race", "sapo", "trompo", "wheel"]);
  });
});

describe("cuando no hay a dónde ir, Sorprendeme no se ofrece", () => {
  it("si no entra ningún juego, el botón no se ve y el panel sigue siendo el de siempre", async () => {
    // Un panel con la carrera y el sapo, 20 personas y 13 premios: la carrera cuenta hasta 8 y el sapo hasta 12.
    const sinSalida = BASE.filter((j) => ["race", "sapo"].includes(j.game));
    const veinte = Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`);
    const { elegirJuego, panel } = await abrirEspera(13, { juegos: sinSalida, nombres: veinte });
    expect(botonAzar().hidden).toBe(true);
    expect(panel.hidden).toBe(false);
    // Un toque a pesar de todo (por teclado, por un lector de pantalla) no hace nada.
    botonAzar().click();
    correrLaAnimacion();
    expect(elegirJuego).not.toHaveBeenCalled();
    expect(panel.classList.contains("girando")).toBe(false);
    // Listo sigue ahí.
    expect((document.querySelector(".espera-juegos [data-juegos-listo]") as HTMLElement).hidden).toBe(false);
  });

  it("con más de doscientas personas no cabe ningún juego: el botón no se ve", async () => {
    const muchas = Array.from({ length: 250 }, (_, i) => `Persona ${i + 1}`);
    const { elegirJuego, panel } = await abrirEspera(1, { nombres: muchas });
    expect(botonAzar().hidden).toBe(true);
    botonAzar().click();
    correrLaAnimacion();
    expect(elegirJuego).not.toHaveBeenCalled();
    expect(panel.hidden).toBe(false);
  });

  it("con doscientas justas sí hay a dónde ir, y con 201 ya no", async () => {
    const juegosLargos = BASE.filter((j) => ["race", "wheel", "pinata"].includes(j.game));
    const dosCientas = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`);
    await abrirEspera(1, { nombres: dosCientas, juegos: juegosLargos });
    expect(botonAzar().hidden).toBe(false);
    document.body.innerHTML = "";
    vi.resetModules();
    armarPagina();
    await abrirEspera(1, { nombres: [...dosCientas, "Una más"], juegos: juegosLargos });
    expect(botonAzar().hidden).toBe(true);
  });

  it("con un solo juego posible no se ve: la luz se quedaría quieta en la misma tarjeta", async () => {
    // Cincuenta personas y un panel con la carrera, el sapo y el trompo: solo la carrera encaja.
    const cincuenta = Array.from({ length: 50 }, (_, i) => `Persona ${i + 1}`);
    const { elegirJuego, panel } = await abrirEspera(1, { nombres: cincuenta, juegos: BASE.filter((j) => ["race", "sapo", "trompo"].includes(j.game)) });
    expect(botonAzar().hidden).toBe(true);
    botonAzar().click();
    vi.advanceTimersByTime(5000);
    expect(elegirJuego).not.toHaveBeenCalled();
    expect(panel.querySelectorAll("[aria-pressed='true']")).toHaveLength(1);
  });

  it("con dos posibles se ve, y alterna: cada toque pasa al otro", async () => {
    const dos = BASE.filter((j) => ["race", "sapo", "trompo"].includes(j.game));
    const veinte = Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`);
    const { elegirJuego, panel } = await abrirEspera(1, { juegos: dos, nombres: veinte });
    expect(botonAzar().hidden).toBe(false);
    expect(sortearUna(elegirJuego, panel, 3).quedo).toBe("sapo");
    expect(sortearUna(elegirJuego, panel, 3).quedo).toBe("race");
  });
});

describe("lo que dice el panel de cada juego", () => {
  it("el rango lleva su unidad, y se lee en la lengua de la pantalla", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    await abrirEspera();
    const rangos = [...document.querySelectorAll(".espera-juegos [data-game='race'] small, .espera-juegos [data-game='sapo'] small")].map((s) => s.textContent);
    expect(rangos).toEqual(["2 a 200 personas", "2 a 40 personas"]);
    document.body.innerHTML = "";
    vi.resetModules();
    armarPagina();
    const en = await import("../i18n");
    en.setLang("en");
    await abrirEspera();
    expect([...document.querySelectorAll(".espera-juegos [data-game='sapo'] small")].map((s) => s.textContent)).toEqual(["2 to 40 people"]);
  });

  it("una línea bajo el título explica la estrella con la cantidad de gente", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    await abrirEspera();
    const sub = document.querySelector(".espera-juegos .espera-juegos-sub");
    expect(sub?.textContent?.replace(/\s+/g, " ").trim()).toBe("★ Los que mejor andan con 7 personas");
    // La estrella de la línea es decoración: las tarjetas ya dicen Recomendado para el lector de pantalla.
    expect(sub?.querySelector("i")?.getAttribute("aria-hidden")).toBe("true");
    // Va entre el título y la lista.
    const hijos = [...(document.querySelector(".espera-juegos")?.children ?? [])].map((c) => c.className);
    expect(hijos.indexOf("espera-juegos-sub")).toBe(hijos.indexOf("espera-juegos-t") + 1);
    expect(hijos.indexOf("espera-juegos-lista")).toBe(hijos.indexOf("espera-juegos-sub") + 1);
  });

  it("en inglés la línea dice Best with 7 people, y sin ninguna recomendada no hay línea", async () => {
    const { setLang } = await import("../i18n");
    setLang("en");
    await abrirEspera();
    expect(document.querySelector(".espera-juegos-sub")?.textContent?.replace(/\s+/g, " ").trim()).toBe("★ Best with 7 people");
    document.body.innerHTML = "";
    vi.resetModules();
    armarPagina();
    await abrirEspera(1, { juegos: BASE.filter((j) => !j.recomendado) });
    expect(document.querySelector(".espera-juegos-sub")).toBeNull();
  });

  it("la palabra azar no aparece en lo que ve la gente, tampoco en las líneas nuevas", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    await abrirEspera();
    expect(document.querySelector(".espera-juegos")?.textContent).not.toMatch(/azar/i);
    expect(document.querySelector(".espera-juegos")?.textContent).not.toMatch(/[«»;]/);
  });
});

describe("el QR del espectador durante la espera", () => {
  beforeEach(() => h.armarQr.mockClear());

  /** Los datos con los que la espera pidió armar el QR del espectador. */
  const pedidos = (): Array<{ capa: HTMLElement; datos: Record<string, unknown> }> =>
    (h.armarQr.mock.calls as unknown as Array<[HTMLElement, Record<string, unknown>]>).map(([capa, datos]) => ({ capa, datos }));

  it("arma el QR del espectador con la ronda, el juego, el pace, los ganadores, los nombres y el número del sello", async () => {
    await abrirEspera(2, { nombres: ["Ana", "Beto", "Cami"], raffleId: 42n });
    const p = pedidos();
    expect(p).toHaveLength(1);
    expect(p[0]?.capa.classList.contains("espera")).toBe(true);
    expect(p[0]?.datos).toMatchObject({ r: 1, g: "race", p: "normal", w: 2, z: "Un premio", n: ["Ana", "Beto", "Cami"], net: "testnet", i: "42" });
    // El lugar del QR está en la espera, junto a la cuenta, aunque el dibujo llegue después.
    expect(document.querySelector(".espera .espera-qr img")).toBeTruthy();
  });

  it("con una campaña de tres premios el QR lleva c: 1: la sala los muestra en un solo show y el celular también (issue 424)", async () => {
    h.campana = true;
    h.preguntas = [];
    try {
      await abrirEspera(3, { nombres: ["Ana", "Beto", "Cami", "Dani"], raffleId: 42n });
      expect(pedidos()[0]?.datos).toMatchObject({ w: 3, c: 1 });
      // La misma condición que el sorteo, con el número y la lista de este sello.
      expect(h.preguntas[0]).toEqual([42n, "ab"]);
    } finally {
      h.campana = false;
    }
  });

  it("con el sorteo de a uno de tres premios, el QR va sin c: el celular gira una vez, como la sala en cada show", async () => {
    await abrirEspera(3, { nombres: ["Ana", "Beto", "Cami", "Dani"], raffleId: 42n });
    expect(pedidos()[0]?.datos.w).toBe(3);
    expect(pedidos()[0]?.datos.c).toBeUndefined();
  });

  it("lo que sigue va pegado a la frase de la espera y el QR después: al nacer el número, el QR no salta", async () => {
    await abrirEspera(2, { nombres: ["Ana", "Beto", "Cami"], raffleId: 42n });
    const orden = [...document.querySelectorAll<HTMLElement>(".espera > *")].map((el) => el.className.split(" ")[0]);
    const reloj = orden.indexOf("espera-reloj");
    expect(orden.slice(reloj, reloj + 2)).toEqual(["espera-reloj", "espera-sigue"]);
    expect(orden.indexOf("espera-qr")).toBeGreaterThan(orden.indexOf("espera-sigue"));
    // Sin reloj ni cuenta regresiva: una frase, sin un solo número.
    expect(document.querySelector(".espera-reloj")?.textContent).toMatch(/^(Falta un momento|Ya casi)$/);
  });

  it("en la demo no hay QR: no es un sorteo real", async () => {
    history.replaceState(null, "", "/?demo=1");
    try {
      await abrirEspera();
      expect(pedidos()).toHaveLength(0);
      expect(document.querySelector(".espera .espera-qr")).toBeNull();
    } finally {
      history.replaceState(null, "", "/");
    }
  });

  for (const modo of ["marcarEnsayo", "marcarStand"] as const) {
    it(`con ${modo === "marcarEnsayo" ? "el ensayo" : "el modo stand"} tampoco: no se graba nada ni se comparte la lista`, async () => {
      const m = await import("../ensayo-modo");
      m[modo](true);
      try {
        await abrirEspera();
        expect(pedidos()).toHaveLength(0);
        expect(document.querySelector(".espera .espera-qr")).toBeNull();
      } finally {
        m[modo](false);
      }
    });
  }

  it("sin el número del sorteo en Stellar (el modo libre) no hay QR: el celular no sabría cuándo lo lanza la sala", async () => {
    await abrirEspera();
    expect(pedidos()).toHaveLength(0);
    expect(document.querySelector<HTMLElement>(".espera .espera-qr")?.hidden).toBe(true);
  });

  it("con el QR a la vista Cambiar de juego sigue, y el juego nuevo vuelve a publicar el QR con el mismo sello", async () => {
    h.armarQr.mockResolvedValueOnce("https://tinkazo.app/c/AbCd1234#" + "k".repeat(22));
    // `abrirEspera` abre el panel de juegos con un toque, y el QR llega después.
    const { panel, elegirJuego } = await abrirEspera(1, { raffleId: 42n });
    await vi.advanceTimersByTimeAsync(0);
    // El panel sigue abierto y Cambiar de juego sigue a la vista: hasta el 16 de noviembre de 2026 se escondía.
    expect(panel.hidden).toBe(false);
    const cambiar = [...document.querySelectorAll<HTMLElement>(".espera [data-juego]")];
    expect(cambiar.length).toBeGreaterThan(0);
    expect(cambiar.some((b) => !b.hidden)).toBe(true);
    // Se elige otro juego: queda elegido y el QR se vuelve a publicar con él, para el mismo sello.
    const otro = panel.querySelector<HTMLButtonElement>('.espera-juego-op:not([aria-pressed="true"])');
    otro?.click();
    await elegirElQr();
    expect(elegirJuego).toHaveBeenCalledWith(otro?.dataset.game);
    const { app } = await import("../state");
    app.game = otro?.dataset.game as never;
    const ultimo = h.armarQr.mock.calls.at(-1) as unknown as [HTMLElement, Record<string, unknown>, unknown];
    expect(h.armarQr.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(ultimo[2]).toBe(app.frozen);
  });

  it("un cambio de duración desde la página, con la espera abierta, rehace el QR", async () => {
    await abrirEspera(1, { raffleId: 42n });
    await vi.advanceTimersByTimeAsync(0);
    const antes = h.armarQr.mock.calls.length;
    const { setPace } = await import("../state");
    setPace("rapido");
    document.dispatchEvent(new CustomEvent("tinkazo:ritmo"));
    await elegirElQr();
    expect(h.armarQr.mock.calls.length).toBe(antes + 1);
    expect((h.armarQr.mock.calls.at(-1) as unknown as [HTMLElement, Record<string, unknown>])[1]).toMatchObject({ p: "rapido" });
    setPace("normal");
  });

  it("con el enlace de la noche, el QR es ese y cambiar de juego no lo toca", async () => {
    h.noche = "https://tinkazo.app/c/Noche001#" + "k".repeat(22);
    try {
      await abrirEspera(1, { raffleId: 42n });
      const figura = document.querySelector<HTMLElement>(".espera .espera-qr");
      expect(figura?.dataset.enlace).toBe(h.noche);
      expect(figura?.dataset.estado).toBe("listo");
      // Nadie lo pidió: la noche que abre cuenta los sorteos, y no la lista que se arma después (`juntos/sala.ts`).
      expect(h.pedida[1]).toBe(true);
      // Tampoco pasado el plazo de la noche que todavía no existe: hasta el 23 de diciembre de 2026 lo cambiaba por el de este sorteo.
      for (const pasan of [0, 3_000]) {
        await vi.advanceTimersByTimeAsync(pasan);
        document.dispatchEvent(new CustomEvent("tinkazo:ritmo"));
        await elegirElQr();
        expect(figura?.dataset.enlace).toBe(h.noche);
        expect(pedidos()).toHaveLength(0);
      }
      // Y si la noche se muda, va su enlace nuevo.
      h.noche = "https://tinkazo.app/c/Noche002#" + "k".repeat(22);
      document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
      await elegirElQr();
      expect(figura?.dataset.enlace).toBe(h.noche);
      expect(pedidos()).toHaveLength(0);
    } finally {
      h.noche = null;
    }
  });

  /** El turno con el que se armó el QR del sorteo: qué contestó, o que todavía no. */
  const turnoDelSorteo = (): { va: boolean | null } => {
    const dado = { va: null as boolean | null };
    void (h.armarQr.mock.calls.at(-1) as unknown as [unknown, unknown, unknown, Promise<boolean>])[3].then((v) => (dado.va = v));
    return dado;
  };
  const NOCHE = "https://tinkazo.app/c/Noche001#" + "k".repeat(22);

  it.each([
    ["la primera noche llega a 1 s: va ella y el del sorteo no se dibuja", 1_000, false],
    ["llega a 5 s: a los 2,5 s va el del sorteo, y la noche no lo cambia", 5_000, true],
    ["no llega nunca: a los 2,5 s va el del sorteo", null, true],
  ])("%s", async (_que, llegaA, vaElDelSorteo) => {
    let llega: (e: string) => void = () => undefined;
    h.noche = new Promise((r) => (llega = r));
    h.pedida = [];
    try {
      await abrirEspera(1, { raffleId: 42n });
      // El del sorteo se prepara a la vez que se pide la noche, y espera su turno.
      expect(pedidos()).toHaveLength(1);
      expect(h.pedida[1]).toBe(true);
      const turno = turnoDelSorteo();
      const figura = document.querySelector<HTMLElement>(".espera .espera-qr");
      if (llegaA === 1_000) {
        await vi.advanceTimersByTimeAsync(1_000);
        llega(NOCHE);
        await elegirElQr();
        expect(turno.va).toBe(false);
        expect(figura?.dataset.enlace).toBe(NOCHE);
        // La que nació recién también queda: cambiar de juego un rato después no pide el del sorteo.
        h.noche = NOCHE;
        await vi.advanceTimersByTimeAsync(3_000);
        document.dispatchEvent(new CustomEvent("tinkazo:ritmo"));
        await elegirElQr();
        expect(figura?.dataset.enlace).toBe(NOCHE);
        expect(pedidos()).toHaveLength(1);
        return;
      }
      await vi.advanceTimersByTimeAsync(2_400);
      expect(turno.va).toBeNull();
      await vi.advanceTimersByTimeAsync(100);
      expect(turno.va).toBe(vaElDelSorteo);
      if (llegaA !== null) {
        await vi.advanceTimersByTimeAsync(llegaA - 2_500);
        llega(NOCHE);
      }
      // Tampoco si la noche se muda o se cambia la duración: ese QR es el de este sorteo hasta que sale.
      document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
      document.dispatchEvent(new CustomEvent("tinkazo:ritmo"));
      await elegirElQr();
      expect(figura?.dataset.enlace).toBeUndefined();
    } finally {
      h.noche = null;
    }
  });

  it("con la noche atrasada va el de este sorteo, y si se atrasa con la espera abierta también pasa a él", async () => {
    const { CAMBIO_EL_AVISO } = await vi.importActual<typeof import("../juntos/sala")>("../juntos/sala");
    h.noche = "https://tinkazo.app/c/Noche001#" + "k".repeat(22);
    try {
      await abrirEspera(1, { raffleId: 42n });
      const figura = document.querySelector<HTMLElement>(".espera .espera-qr");
      expect(figura?.dataset.enlace).toBe(h.noche);
      // Sin red el del sorteo tampoco sale: queda el de la noche, y sigue al volver la señal.
      h.atrasados = true;
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
      await elegirElQr();
      expect(pedidos()).toHaveLength(1);
      expect(h.armarQr.mock.calls.at(-1)?.[4]).toBe(true);
      expect([figura?.dataset.enlace, figura?.dataset.estado]).toEqual([h.noche, "listo"]);
      h.atrasados = false;
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
      await elegirElQr();
      expect(figura?.dataset.enlace).toBe(h.noche);
      expect(pedidos()).toHaveLength(1);
      h.atrasados = true;
      h.armarQr.mockResolvedValueOnce("https://tinkazo.app/c/AbCd1234#" + "k".repeat(22));
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
      await elegirElQr();
      expect(pedidos()).toHaveLength(2);
      // El del sorteo ya salió: se queda, aunque la noche se ponga al día. El dibujo de mentira no lo anota en el lugar.
      delete figura!.dataset.enlace;
      h.atrasados = false;
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
      await elegirElQr();
      expect(figura?.dataset.enlace).toBeUndefined();
    } finally {
      h.noche = null;
      h.atrasados = false;
    }
  });

  it.each([["no sale: vuelve solo con el de la noche apenas se pone al día", null], ["sale: ese queda", "https://tinkazo.app/c/AbCd1234#" + "k".repeat(22)]] as const)("si la noche ya venía atrasada al abrir y el de este sorteo %s", async (_, corto) => {
    const { CAMBIO_EL_AVISO } = await vi.importActual<typeof import("../juntos/sala")>("../juntos/sala");
    h.noche = "https://tinkazo.app/c/Noche001#" + "k".repeat(22);
    h.atrasados = true;
    h.armarQr.mockResolvedValueOnce(corto);
    try {
      await abrirEspera(1, { raffleId: 42n });
      await elegirElQr();
      const figura = document.querySelector<HTMLElement>(".espera .espera-qr");
      expect(pedidos()).toHaveLength(1);
      expect(figura?.dataset.enlace).toBeUndefined();
      h.atrasados = false;
      document.dispatchEvent(new CustomEvent(CAMBIO_EL_AVISO));
      await elegirElQr();
      expect(figura?.dataset.enlace).toBe(corto ? undefined : h.noche);
      expect(pedidos()).toHaveLength(1);
    } finally {
      h.noche = null;
      h.atrasados = false;
    }
  });

  it("mientras llega el enlace corto, el lugar del QR dice que se está preparando y no dibuja nada", async () => {
    await abrirEspera(1, { raffleId: 42n });
    const figura = document.querySelector<HTMLElement>(".espera .espera-qr");
    expect(figura?.dataset.estado).toBe("preparando");
    expect(figura?.querySelector("img")?.hidden).toBe(true);
    expect(figura?.querySelector(".espera-qr-estado")?.textContent).toBeTruthy();
  });

  it("con el sello todavía en camino no hay QR, y aparece cuando el sello entra, con el número del sorteo", async () => {
    const { app } = await import("../state");
    const { mostrarEspera } = await import("./espera");
    app.drawn = null;
    app.frozen = { names: ["Ana", "Beto", "Cami"], listHash: "ab", ts: 1, at: "", prize: "", round: 1, sinSello: true };
    mostrarEspera(() => 30, { sortear: vi.fn(), aMano: () => false, graba: false, juegos: (() => juegos()) as never, elegirJuego: vi.fn(), premios: () => 1 });
    expect(pedidos()).toHaveLength(0);
    expect(document.querySelector<HTMLElement>(".espera .espera-qr")?.hidden).toBe(true);
    // Entró el sello: el sorteo pasa a tener número, y el QR se arma con él.
    const f = app.frozen as { raffleId?: bigint; sinSello?: boolean };
    f.raffleId = 42n;
    delete f.sinSello;
    document.dispatchEvent(new CustomEvent("tinkazo:sello"));
    await elegirElQr();
    expect(pedidos()).toHaveLength(1);
    expect(pedidos()[0]?.datos).toMatchObject({ i: "42" });
  });
});

/**
 * La calcomanía de la sala dice Ya se puede sortear solo cuando hay que tocar Lanzar (la billetera propia). Si el sorteo
 * arranca solo, o falla, sigue con Todavía nadie sabe quién gana: cambiarla unos segundos antes de que nazca el número
 * decía algo falso.
 */
describe("la calcomanía de la sala cuando nace el número", () => {
  /** Abre la espera con un sorteo que arranca solo (`aMano` falso) o que pide aprobarlo en la billetera (verdadero). */
  async function abrirCon(aMano: boolean): Promise<{ nacioElNumero: () => void; sticker: HTMLElement; capa: HTMLElement }> {
    const { mostrarEspera, nacioElNumero } = await import("./espera");
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: NOMBRES, listHash: "ab", ts: 1, at: "", prize: "Un premio", round: 1 };
    app.game = "race";
    mostrarEspera(() => 30, { sortear: vi.fn(), aMano: () => aMano, graba: false, juegos: (() => juegos()) as never, elegirJuego: vi.fn(), premios: () => 1 });
    const capa = document.querySelector(".espera") as HTMLElement;
    return { nacioElNumero, sticker: capa.querySelector(".sticker") as HTMLElement, capa };
  }

  it("con el sorteo que arranca solo, al pasar a Ya casi la calcomanía y el nombre de la capa no cambian", async () => {
    const { T } = await import("../i18n");
    const { nacioElNumero, sticker, capa } = await abrirCon(false);
    nacioElNumero();
    expect(capa.querySelector(".espera-sigue .cortina-t")?.textContent).toBe(T.es.cortinaNumero);
    expect(sticker.textContent).toBe(T.es.espSticker);
    expect(capa.getAttribute("aria-label")).toBe(T.es.espSticker);
  });

  it("si el número tarda, la sala lo lee en lugar de Ya casi, y antes de que nazca no", async () => {
    const { nacioElNumero, capa } = await abrirCon(false);
    const tarda = (): boolean => document.dispatchEvent(new CustomEvent("tinkazo:numero-tarda", { detail: "Todavía no llega el número" }));
    tarda();
    expect(capa.textContent).not.toContain("Todavía no llega el número");
    nacioElNumero();
    tarda();
    expect(capa.querySelector(".espera-sigue .cortina-t")?.textContent).toBe("Todavía no llega el número");
  });

  it("si el sorteo falla y se ofrece reintentarlo, la calcomanía tampoco cambia", async () => {
    const { T } = await import("../i18n");
    const { nacioElNumero, sticker, capa } = await abrirCon(false);
    nacioElNumero();
    document.dispatchEvent(new CustomEvent("tinkazo:error", { detail: "Sin red", cancelable: true }));
    expect(capa.querySelector(".espera-sigue .espera-motivo")?.textContent).toBe("Sin red");
    expect(sticker.textContent).toBe(T.es.espSticker);
    expect(capa.getAttribute("aria-label")).toBe(T.es.espSticker);
  });

  it("con la billetera propia, cuando hay que tocar Lanzar pasa a Ya se puede sortear", async () => {
    const { T } = await import("../i18n");
    const { nacioElNumero, sticker, capa } = await abrirCon(true);
    expect(sticker.textContent).toBe(T.es.espSticker);
    nacioElNumero();
    expect(capa.querySelector(".espera-sigue .espera-accion")).not.toBeNull();
    expect(sticker.textContent).toBe(T.es.espStickerYa);
    expect(capa.getAttribute("aria-label")).toBe(T.es.espStickerYa);
  });

  it("con la fase de Lanzar, cambiar de idioma la deja en Ready to draw y no la vuelve atrás", async () => {
    const { T, setLang } = await import("../i18n");
    const { nacioElNumero, sticker, capa } = await abrirCon(true);
    nacioElNumero();
    setLang("en");
    expect(sticker.textContent).toBe(T.en.espStickerYa);
    expect(capa.getAttribute("aria-label")).toBe(T.en.espStickerYa);
  });
});

/**
 * La presentación de la lista sellada durante la cuenta (`games-teaser.ts`,
 * issue #78): el show de la espera en grande presenta a cada persona que
 * participa, y todo lo que presenta sale de lo sellado: nada del resultado,
 * que todavía no existe, y nada que cambie la selección del juego.
 */
describe("la presentación de la lista sellada durante la cuenta", () => {
  /** Las tarjetas de la presentación, en el orden sellado. */
  const tarjetas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".espera-teaser-tarjeta")];

  /** Con una lista sellada de 3, las tres presentaciones se ven durante la cuenta. */
  it("con una lista sellada de 3, las tres presentaciones se muestran durante la cuenta, antes de que nazca la ronda", async () => {
    const { setLang } = await import("../i18n");
    const { T } = await import("../i18n");
    setLang("es");
    const { sortear } = await abrirEspera(1, { nombres: ["Ana", "Beto", "Cami"] });
    expect(tarjetas().map((t) => t.dataset.nombre)).toEqual(["Ana", "Beto", "Cami"]);
    // La ronda no nació: el sorteo no arrancó y la sala sigue con el cartel de siempre.
    expect(sortear).not.toHaveBeenCalled();
    expect(document.querySelector(".espera .sticker")?.textContent).toBe(T.es.espSticker);
    // La cuenta sigue y la presentación sigue en escena, sin adelantar nada.
    vi.advanceTimersByTime(12_000);
    expect(tarjetas()).toHaveLength(3);
    expect(sortear).not.toHaveBeenCalled();
  });

  /** En el show antes de la ronda no hay señal del ganador ni de la selección. */
  it("guard: nada del resultado antes de la ronda, y la selección no se toca", async () => {
    const { setLang } = await import("../i18n");
    setLang("es");
    const { elegirJuego, sortear } = await abrirEspera(1, { nombres: ["Ana", "Beto", "Cami"] });
    const teaser = document.querySelector<HTMLElement>(".espera-teaser");
    // La presentación habla de quiénes participan, no de quien va a salir: guarda su texto sin pistas.
    expect(teaser?.dataset.fuente).toBe("sellada");
    expect(teaser?.textContent).not.toMatch(/ganador|ganado|gana\b|winner/i);
    // La selección del juego tampoco cambia mientras presenta.
    expect(elegirJuego).not.toHaveBeenCalled();
    // Nace la ronda: ahí sí arranca el sorteo, y la presentación no agrega nada nuevo después.
    const { nacioElNumero } = await import("./espera");
    nacioElNumero();
    expect(sortear).toHaveBeenCalledTimes(1);
    const alNacer = tarjetas();
    vi.advanceTimersByTime(10_000);
    expect(tarjetas()).toEqual(alNacer);
  });

  /** El juego elegido da el gancho visual: al cambiar de juego durante la cuenta, la presentación lo sigue. */
  it("al cambiar de juego durante la cuenta, la presentación toma el gancho del juego nuevo", async () => {
    const { elegirJuego } = await abrirEspera(1, { nombres: ["Ana", "Beto", "Cami"] });
    expect(document.querySelector<HTMLElement>(".espera-teaser")?.dataset.juego).toBe("race");
    // Se elige otro juego desde el panel (el camino de verdad), y la página de atrás lo publica.
    (document.querySelector(".espera [data-juego]") as HTMLButtonElement).click();
    (document.querySelector('.espera-juegos [data-game="sapo"]') as HTMLButtonElement).click();
    document.dispatchEvent(new CustomEvent("tinkazo:cambio-con-qr"));
    expect(elegirJuego.mock.calls[elegirJuego.mock.calls.length - 1]?.[0]).toBe("sapo");
    expect(document.querySelector<HTMLElement>(".espera-teaser")?.dataset.juego).toBe("sapo");
    expect(tarjetas().map((t) => t.dataset.nombre)).toEqual(["Ana", "Beto", "Cami"]);
  });

  /** La presentación aparece solo si entran todas las personas: con una lista más larga la espera queda como siempre. */
  for (const [ancho, total] of [[1366, 2], [1366, 6], [1920, 6], [390, 2], [360, 1]] as const) {
    it(`con ${total} personas a ${ancho} px hay ${total} tarjetas, sin línea de más y con un solo reloj`, async () => {
      h.ancho = ancho;
      const nombres = Array.from({ length: total }, (_, i) => `Persona ${i + 1}`);
      await abrirEspera(1, { nombres });
      expect(tarjetas().map((t) => t.dataset.nombre)).toEqual(nombres);
      expect(document.querySelector(".espera-teaser-mas")).toBeNull();
      expect(document.querySelectorAll(".espera-reloj")).toHaveLength(1);
      expect(document.querySelectorAll(".espera-cinta").length).toBeGreaterThan(0);
    });
  }

  for (const [ancho, total] of [[1366, 7], [1366, 18], [1366, 150], [1366, 300], [1920, 150], [390, 3], [390, 18], [390, 150]] as const) {
    it(`con ${total} personas a ${ancho} px no hay presentación y la espera es la de siempre: el reloj y las cintas`, async () => {
      h.ancho = ancho;
      const nombres = Array.from({ length: total }, (_, i) => `Persona ${i + 1}`);
      await abrirEspera(1, { nombres });
      expect(tarjetas()).toHaveLength(0);
      expect(document.querySelector(".espera-teaser")).toBeNull();
      expect(document.querySelector(".espera-teaser-mas")).toBeNull();
      expect(document.querySelector(".espera-teaser-t")).toBeNull();
      expect(document.querySelector(".espera-teaser-caja")?.childElementCount).toBe(0);
      expect(document.querySelectorAll(".espera-reloj")).toHaveLength(1);
      expect(document.querySelectorAll(".espera-cinta").length).toBeGreaterThan(0);
    });
  }

  /** Un celular que se gira con la cuenta en marcha: se vuelve a decidir con el ancho nuevo, y nunca se ve un pedazo de la lista. */
  it("al girar el celular con la cuenta en marcha, la presentación aparece si entran todas y se va si no", async () => {
    const nombres = Array.from({ length: 5 }, (_, i) => `Persona ${i + 1}`);
    h.ancho = 390;
    await abrirEspera(1, { nombres });
    expect(tarjetas()).toHaveLength(0);
    h.ancho = 844;
    window.dispatchEvent(new Event("resize"));
    expect(tarjetas().map((t) => t.dataset.nombre)).toEqual(nombres);
    expect(document.querySelector(".espera-teaser-mas")).toBeNull();
    h.ancho = 390;
    window.dispatchEvent(new Event("resize"));
    expect(tarjetas()).toHaveLength(0);
    expect(document.querySelectorAll(".espera-reloj")).toHaveLength(1);
  });

  /**
   * jsdom no tiene diseño: se simula el alto de la capa. Lo fijo (premio, reloj, cintas, pie, QR) escala con `--ajuste` y con
   * cada nivel de cintas quitadas, y la presentación suma su alto fijo mientras la capa no la esconda.
   */
  function simularAlto(visible: number, fijo: number, presentacion: number): { visible: (v: number) => void; restaurar: () => void } {
    const sd = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
    const cd = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight");
    let vis = visible;
    const esCapa = (e: Element): e is HTMLElement => e.classList.contains("espera");
    Object.defineProperty(Element.prototype, "scrollHeight", {
      configurable: true,
      get(this: Element) {
        if (!esCapa(this)) return 0;
        const ajuste = Number.parseFloat(this.style.getPropertyValue("--ajuste") || "1");
        const nivel = Number(this.dataset.apretada ?? 0);
        return fijo * ajuste * (1 - 0.1 * nivel) + (this.dataset.sinTeaser ? 0 : presentacion);
      },
    });
    Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: (): number => vis });
    return {
      visible: (v) => void (vis = v),
      restaurar: () => {
        if (sd) Object.defineProperty(Element.prototype, "scrollHeight", sd);
        if (cd) Object.defineProperty(Element.prototype, "clientHeight", cd);
      },
    };
  }
  const capa = (): HTMLElement => document.querySelector<HTMLElement>(".espera") as HTMLElement;
  const nombres150 = Array.from({ length: 6 }, (_, i) => `Persona ${i + 1}`);

  it("en una pantalla donde el reloj y las cintas no entran con la presentación, se esconde ella y el reloj queda del tamaño completo", async () => {
    // 1366 x 768: lo de siempre ocupa 700 y la presentación suma 130.
    const alto = simularAlto(768, 700, 130);
    try {
      await abrirEspera(1, { nombres: nombres150 });
      expect(capa().dataset.sinTeaser).toBe("1");
      expect(capa().dataset.apretada).toBeUndefined();
      expect(capa().style.getPropertyValue("--ajuste")).toBe("1");
      // Con más alto, al cambiar el tamaño la presentación vuelve.
      alto.visible(1000);
      window.dispatchEvent(new Event("resize"));
      expect(capa().dataset.sinTeaser).toBeUndefined();
      expect(capa().style.getPropertyValue("--ajuste")).toBe("1");
    } finally {
      alto.restaurar();
    }
  });

  it("donde todo entra con la presentación al tamaño completo, la presentación se queda", async () => {
    const alto = simularAlto(1080, 700, 130);
    try {
      await abrirEspera(1, { nombres: nombres150 });
      expect(capa().dataset.sinTeaser).toBeUndefined();
      expect(capa().dataset.apretada).toBeUndefined();
      expect(capa().style.getPropertyValue("--ajuste")).toBe("1");
    } finally {
      alto.restaurar();
    }
  });

  it("si lo de siempre tampoco entra, se achica como antes y la presentación ya no suma", async () => {
    const alto = simularAlto(600, 700, 130);
    try {
      await abrirEspera(1, { nombres: nombres150 });
      expect(capa().dataset.sinTeaser).toBe("1");
      const ajuste = Number.parseFloat(capa().style.getPropertyValue("--ajuste"));
      expect(ajuste).toBeLessThan(1);
      expect(ajuste).toBeGreaterThanOrEqual(0.7);
    } finally {
      alto.restaurar();
    }
  });

  /** Con 6 personas entran todas, con una sola imagen por tarjeta, y el reloj y las cintas de nombres siguen en la pantalla. */
  it("con 6 personas presenta a todas, deja el reloj y las cintas, y no agrega ningún reloj", async () => {
    const nombres = Array.from({ length: 6 }, (_, i) => `Persona ${i + 1}`);
    await abrirEspera(1, { nombres });
    expect(tarjetas()).toHaveLength(6);
    expect(document.querySelectorAll(".espera-teaser-mas")).toHaveLength(0);
    // Una sola cuenta regresiva en la capa, y las cintas de nombres de siempre.
    expect(document.querySelectorAll(".espera-reloj")).toHaveLength(1);
    expect(document.querySelectorAll(".espera-cinta").length).toBeGreaterThan(0);
    // Y una sola imagen por tarjeta.
    for (const t of tarjetas()) expect(t.querySelectorAll("img").length).toBeLessThanOrEqual(1);
  });
});
