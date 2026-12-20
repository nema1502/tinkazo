// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "../../prueba-sin-intervalos";
import { ESCENAS } from "./escenas";
import { HECHAS, POSTAL_S, type EscenaId } from "./ruta";
import { rotuloDe } from "./textos";

/**
 * El viaje al juego (#626) en la página: la franja, el botón y la línea. Lo que lee el lector de pantalla y la barra de lo
 * que sigue no cambia, el rótulo es un atributo, nunca hay más de tres postales, la vieja se va solo con su propia
 * animación de salida, y nada queda corriendo al cerrar.
 */

sinIntervalosSueltos();

const conMovimiento = (reducido: boolean): void => {
  window.matchMedia = ((q: string) => ({
    matches: reducido && q.includes("prefers-reduced-motion"),
    media: q,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
};

/** El módulo de la espera de nuevo, con el viaje elegido y ya bajado. */
async function conViaje(search = "?espera=viaje"): Promise<typeof import("../index")> {
  vi.resetModules();
  history.replaceState(null, "", `/${search}`);
  const m = await import("../index");
  await m.cargarEsperaViva();
  return m;
}

const RONDA = 25_000_000;
const tic = (m: typeof import("../index"), caja: HTMLElement, s: number, juego = "race"): boolean =>
  m.pintarEspera(caja, s > 5 ? "Falta un momento" : "Ya casi", s > 5 ? "espMomento" : "cortinaNumero", "reloj", { s, ronda: RONDA, juego });

const postales = (caja: HTMLElement): HTMLElement[] => Array.from(caja.querySelectorAll<HTMLElement>(".v-postal"));
const enEstado = (caja: HTMLElement, e: string): HTMLElement[] => postales(caja).filter((p) => p.dataset.estado === e);

/** El fin de una animación, que sube desde el nodo donde terminó. */
function finDeAnimacion(nodo: Element, nombre: string): void {
  const e = new Event("animationend", { bubbles: true });
  Object.defineProperty(e, "animationName", { value: nombre });
  nodo.dispatchEvent(e);
}

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = "";
  document.documentElement.lang = "es";
  conMovimiento(false);
});

afterEach(() => {
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

describe("la franja grande", () => {
  it("va escondida para el lector, sin texto, y el texto de la caja es la frase, también al cambiar de postal y en la llegada", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    for (let s = 40; s >= 0; s--) {
      expect(tic(m, reloj, s)).toBe(true);
      expect(reloj.textContent).toBe(s > 5 ? "Falta un momento" : "Ya casi");
      const anim = reloj.querySelector<HTMLElement>(".espera-viva");
      expect(anim?.getAttribute("aria-hidden")).toBe("true");
      expect(anim?.textContent).toBe("");
      expect(anim?.querySelector("[role], [aria-live]")).toBeNull();
    }
  });

  it("muestra la postal del momento y, en Ya casi, la llegada del juego que se juega", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    tic(m, reloj, 20, "trompo");
    const franja = reloj.querySelector<HTMLElement>(".v-franja");
    expect(franja?.dataset.llegada).toBe("patio");
    expect(franja?.dataset.postal).not.toBe("patio");
    expect(franja?.dataset.postal).toBeTruthy();
    tic(m, reloj, 4, "trompo");
    expect(franja?.dataset.postal).toBe("patio");
    expect(enEstado(reloj, "ve")[0]?.dataset.rol).toBe("llegada");
  });

  it("la sala y el celular muestran la misma postal en el mismo segundo", async () => {
    const m = await conViaje();
    const sala = document.createElement("div");
    const celular = document.createElement("div");
    document.body.append(sala, celular);
    // El celular abre tarde, con la espera empezada.
    for (let s = 60; s >= 0; s--) {
      tic(m, sala, s, "pinata");
      if (s <= 33) tic(m, celular, s, "pinata");
      if (s <= 33) expect(celular.querySelector<HTMLElement>(".v-franja")?.dataset.postal).toBe(sala.querySelector<HTMLElement>(".v-franja")?.dataset.postal);
    }
  });

  it("el rótulo está en un atributo y no en el texto, y se reescribe al cambiar el idioma", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    tic(m, reloj, 30, "race");
    const ve = enEstado(reloj, "ve")[0];
    const rotulo = ve?.querySelector<HTMLElement>(".v-rotulo");
    const escena = ve?.dataset.escena as EscenaId;
    expect(rotulo?.dataset.rotulo).toBe(rotuloDe(escena, "es"));
    expect(rotulo?.textContent).toBe("");
    document.documentElement.lang = "en";
    tic(m, reloj, 29, "race");
    expect(rotulo?.dataset.rotulo).toBe(rotuloDe(escena, "en"));
    // La llegada de la carrera es la cordillera: en inglés, The Andes.
    tic(m, reloj, 8, "race");
    const llegada = postales(reloj).find((p) => p.dataset.rol === "llegada");
    expect(llegada?.querySelector<HTMLElement>(".v-rotulo")?.dataset.rotulo).toBe("The Andes");
  });

  it("nunca hay más de tres postales, y la vieja se saca solo con su propia animación de salida", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    let salidas = 0;
    for (let s = 60; s >= 0; s--) {
      tic(m, reloj, s);
      expect(postales(reloj).length).toBeLessThanOrEqual(3);
      expect(enEstado(reloj, "ve").length).toBeLessThanOrEqual(1);
      const vieja = enEstado(reloj, "sale")[0];
      if (vieja) {
        salidas++;
        // Lo que termina adentro (la entrada del rótulo) no la saca, ni otra animación de ella misma.
        finDeAnimacion(vieja.querySelector(".v-rotulo") as Element, "v-sale");
        finDeAnimacion(vieja, "v-entra");
        expect(vieja.isConnected).toBe(true);
        finDeAnimacion(vieja, "v-sale");
        expect(vieja.isConnected).toBe(false);
      }
    }
    expect(salidas).toBeGreaterThanOrEqual(5);
  });

  it("prepara la postal siguiente antes del borde, escondida y en pausa", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    // A 16 s faltan 3 para el borde de 13 s: la siguiente ya está.
    tic(m, reloj, 17);
    tic(m, reloj, 16);
    const prepara = enEstado(reloj, "prepara")[0];
    expect(prepara).toBeDefined();
    tic(m, reloj, 13);
    expect(enEstado(reloj, "ve")[0]).toBe(prepara);
  });

  it("las parabas cruzan en cada cambio de postal y en la llegada, cambiando solo un atributo", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    tic(m, reloj, 13 + POSTAL_S);
    const parabas = reloj.querySelector<HTMLElement>(".v-parabas");
    const primero = parabas?.dataset.vuelo;
    expect(primero).toBeTruthy();
    tic(m, reloj, 13);
    expect(parabas?.dataset.vuelo).not.toBe(primero);
    const antes = parabas?.dataset.vuelo;
    tic(m, reloj, 5);
    expect(parabas?.dataset.vuelo).not.toBe(antes);
    expect(reloj.querySelectorAll(".v-parabas")).toHaveLength(1);
  });

  it("al abrir con menos de 3 s por delante en la postal, no cruzan las parabas", async () => {
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    tic(m, reloj, 7);
    expect(reloj.querySelector<HTMLElement>(".v-parabas")?.dataset.vuelo).toBeUndefined();
    expect(enEstado(reloj, "ve")).toHaveLength(1);
  });

  it("con el movimiento reducido hay una sola escena quieta, la llegada, sin parabas ni cambios", async () => {
    conMovimiento(true);
    const m = await conViaje();
    const reloj = document.createElement("div");
    document.body.append(reloj);
    tic(m, reloj, 40, "toborochi");
    const la = enEstado(reloj, "ve")[0];
    expect(reloj.querySelector(".v-parabas")).toBeNull();
    expect(la?.dataset.escena).toBe("toborochi");
    for (let s = 39; s >= 0; s--) {
      tic(m, reloj, s, "toborochi");
      expect(postales(reloj)).toEqual([la]);
    }
  });

  it("no arma intervalos, temporizadores ni cuadros, y al cerrar no queda nada", async () => {
    const m = await conViaje();
    m.esperaElegida();
    const intervalo = vi.spyOn(window, "setInterval");
    const temporizador = vi.spyOn(window, "setTimeout");
    const cuadro = vi.fn();
    window.requestAnimationFrame = cuadro as unknown as typeof window.requestAnimationFrame;
    const reloj = document.createElement("div");
    const boton = document.createElement("button");
    document.body.append(reloj, boton);
    for (let s = 30; s >= 0; s--) {
      tic(m, reloj, s);
      m.pintarEspera(boton, s > 5 ? "Falta un momento" : "Ya casi", s > 5 ? "espMomento" : "cortinaNumero", "boton", { s, ronda: RONDA, juego: "race" });
    }
    document.body.insertAdjacentHTML("beforeend", m.puntosDeEspera("race"));
    expect(intervalo).not.toHaveBeenCalled();
    expect(temporizador).not.toHaveBeenCalled();
    expect(cuadro).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    expect(document.querySelector(".espera-viva, .v-postal")).toBeNull();
  });
});

describe("el botón", () => {
  it("lleva el ícono del juego que viene, sin el brillo ni el aguayo de la primera tanda", async () => {
    const m = await conViaje();
    const boton = document.createElement("button");
    document.body.append(boton);
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 30, ronda: RONDA, juego: "trompo" });
    const anim = boton.querySelector<HTMLElement>(".espera-viva");
    expect(boton.textContent).toBe("Falta un momento");
    expect(anim?.dataset.icono).toBe("patio");
    expect(anim?.textContent).toBe("");
    expect(boton.querySelector(".ea-tejido, .ea-brillo, .ea-fondo, .v-franja")).toBeNull();
  });

  it("solo usa la tinta, el magenta y el fondo", async () => {
    const m = await conViaje();
    const boton = document.createElement("button");
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 30, ronda: RONDA, juego: "race" });
    const clases = new Set(Array.from(boton.querySelectorAll(".v-icono [class]")).flatMap((e) => Array.from(e.classList)));
    const rellenos = [...clases].filter((c) => c.startsWith("f-"));
    expect(rellenos.length).toBeGreaterThan(0);
    for (const c of rellenos) expect(["f-ink", "f-magenta", "f-paper"]).toContain(c);
  });

  it("con las opciones del observador de la barra de lo que sigue, no registra ningún cambio en 20 tics de Falta un momento", async () => {
    const m = await conViaje();
    const boton = document.createElement("button");
    document.body.append(boton);
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 60, ronda: RONDA, juego: "race" });
    const cambios: MutationRecord[] = [];
    const obs = new MutationObserver((r) => cambios.push(...r));
    obs.observe(boton, { attributes: true, attributeFilter: ["disabled", "aria-disabled", "class", "style"], childList: true, characterData: true, subtree: true });
    for (let s = 59; s > 39; s--) m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s, ronda: RONDA, juego: "race" });
    await Promise.resolve();
    cambios.push(...obs.takeRecords());
    obs.disconnect();
    expect(cambios).toEqual([]);
  });

  it("cambiar de juego cambia el ícono con un atributo", async () => {
    const m = await conViaje();
    const boton = document.createElement("button");
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 30, ronda: RONDA, juego: "race" });
    const anim = boton.querySelector<HTMLElement>(".espera-viva");
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 29, ronda: RONDA, juego: "pinata" });
    expect(boton.querySelector(".espera-viva")).toBe(anim);
    expect(anim?.dataset.icono).toBe("fiesta");
  });
});

describe("la línea de mientras llega", () => {
  it("es la llegada ya hecha, sin texto ni rótulo a la vista, escondida para el lector", async () => {
    const m = await conViaje();
    const caja = document.createElement("div");
    caja.innerHTML = m.puntosDeEspera("toborochi");
    const anim = caja.firstElementChild as HTMLElement;
    expect(anim.dataset.version).toBe("viaje");
    expect(anim.dataset.lugar).toBe("linea");
    expect(anim.getAttribute("aria-hidden")).toBe("true");
    expect(anim.textContent).toBe("");
    expect(anim.querySelector(".v-franja")?.hasAttribute("data-hecha")).toBe(true);
    expect(anim.querySelector<HTMLElement>(".v-postal")?.dataset.escena).toBe("toborochi");
    expect(anim.querySelector(".v-parabas")).toBeNull();
  });
});

describe("los dibujos", () => {
  it("ningún dibujo lleva id ni referencias", async () => {
    const m = await conViaje();
    const { postalHtml } = await import("./index");
    const html = [
      ...HECHAS.flatMap((id) => [postalHtml(id, "paso"), postalHtml(id, "llegada")]),
      ...HECHAS.map((id) => ESCENAS[id]?.icono?.() ?? ""),
      m.puntosDeEspera("race"),
    ].join("");
    expect(html.length).toBeGreaterThan(1000);
    expect(html).not.toMatch(/\sid="/);
    expect(html).not.toMatch(/<defs|<use|clipPath|<pattern|url\(#/);
  });

  it("cada escena hecha tiene su dibujo, y las de llegada su ícono", () => {
    for (const id of HECHAS) expect(ESCENAS[id], id).toBeDefined();
    for (const id of ["carreton", "toborochi", "cordillera", "patio", "fiesta"] as const) expect(ESCENAS[id]?.icono, id).toBeDefined();
  });
});

describe("la hoja de estilos y el código", () => {
  const raiz = __dirname;
  const archivos = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? archivos(p) : [p];
    });
  const hojas = archivos(raiz).filter((p) => p.endsWith(".css"));
  const codigo = archivos(raiz).filter((p) => p.endsWith(".ts") && !p.endsWith(".test.ts"));

  it("en las animaciones solo se mueven transform, opacity, translate, rotate y scale", () => {
    const permitidas = new Set(["transform", "opacity", "translate", "rotate", "scale"]);
    let cuantas = 0;
    for (const p of hojas) {
      const css = readFileSync(p, "utf8");
      for (const [, nombre, cuerpo] of css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\}\s*\}/g)) {
        cuantas++;
        const propiedades = [...(cuerpo ?? "").matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1] ?? "").filter((x) => !permitidas.has(x));
        expect({ archivo: p, nombre, propiedades }).toEqual({ archivo: p, nombre, propiedades: [] });
      }
    }
    expect(cuantas).toBeGreaterThan(20);
  });

  it("sin desenfoque, máscaras, recortes ni filtros", () => {
    for (const p of hojas) expect(readFileSync(p, "utf8"), p).not.toMatch(/filter\s*:|backdrop-filter|mask|clip-path|blur\(/);
  });

  it("con colores forzados no se dibuja, y en Ya casi no hay rótulo", () => {
    const css = readFileSync(join(raiz, "viaje.css"), "utf8");
    expect(css).toMatch(/@media \(forced-colors: active\) \{\s*\.espera-viva\[data-version="viaje"\] \{ display: none/);
    expect(css).toMatch(/\.v-franja\[data-fase="casi"\] \.v-rotulo[^{]*\{ display: none; \}/);
  });

  it("nada al azar", () => {
    for (const p of codigo) expect(readFileSync(p, "utf8"), p).not.toContain("Math.random");
  });
});
