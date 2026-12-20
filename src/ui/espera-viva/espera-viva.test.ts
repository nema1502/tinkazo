// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VERSIONES_DE_ESPERA } from "./eleccion";

/**
 * La espera antes del juego, animada (#626): lo que pintan el botón, la frase grande y los lugares de los tres puntos.
 * Sin versión, todo queda letra por letra como siempre. Con una versión, el texto sigue siendo el mismo (lo lee el lector
 * de pantalla) y la animación va al lado, escondida para el lector, sin texto y sin nada que quede corriendo.
 */

const LOS_TRES_PUNTOS = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;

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

/** El módulo de nuevo, con la dirección pedida: cada prueba arranca sin los dibujos bajados. */
async function conDireccion(search: string): Promise<typeof import("./index")> {
  vi.resetModules();
  history.replaceState(null, "", `/${search}`);
  return import("./index");
}

const nodo = (html: string): HTMLElement => {
  const caja = document.createElement("div");
  caja.innerHTML = html;
  return caja.firstElementChild as HTMLElement;
};

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = "";
  conMovimiento(false);
});

afterEach(() => {
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

describe("sin una versión elegida, la espera de siempre", () => {
  it("los tres puntos, letra por letra", async () => {
    const m = await conDireccion("?lang=es");
    expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
    expect(m.PUNTOS_DE_SIEMPRE).toBe(LOS_TRES_PUNTOS);
  });

  it("no toca el botón ni la frase grande", async () => {
    const m = await conDireccion("");
    const boton = document.createElement("button");
    boton.textContent = "Falta un momento";
    expect(m.pintarEspera(boton, "Ya casi", "cortinaNumero", "boton")).toBe(false);
    expect(boton.innerHTML).toBe("Falta un momento");
  });

  it("con ?espera=no tampoco", async () => {
    const m = await conDireccion("?espera=no");
    expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
  });
});

describe.each(VERSIONES_DE_ESPERA)("la versión %s", (version) => {
  it("en el botón: la frase sigue entera y la animación va antes, escondida para el lector y sin texto", async () => {
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    const boton = document.createElement("button");
    document.body.append(boton);
    expect(m.pintarEspera(boton, "Falta un momento", "espMomento", "boton")).toBe(true);
    expect(boton.textContent).toBe("Falta un momento");
    const anim = boton.firstElementChild as HTMLElement;
    expect(anim.classList.contains("espera-viva")).toBe(true);
    expect(anim.getAttribute("aria-hidden")).toBe("true");
    expect(anim.dataset.version).toBe(version);
    expect(anim.dataset.fase).toBe("momento");
    expect(anim.textContent).toBe("");
    expect(anim.querySelector(".ea-fondo")).not.toBeNull();
    // Ya casi: la misma animación cambia de momento, no vuelve a empezar.
    expect(m.pintarEspera(boton, "Ya casi", "cortinaNumero", "boton")).toBe(true);
    expect(boton.textContent).toBe("Ya casi");
    expect(boton.firstElementChild).toBe(anim);
    expect(anim.dataset.fase).toBe("casi");
    expect(boton.querySelectorAll(".espera-viva")).toHaveLength(1);
  });

  it("en la frase grande va debajo del texto", async () => {
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    const reloj = document.createElement("div");
    m.pintarEspera(reloj, "Falta un momento", "espMomento", "reloj");
    expect(reloj.firstElementChild?.className).toBe("espera-viva-texto");
    expect((reloj.lastElementChild as HTMLElement).dataset.lugar).toBe("reloj");
    expect(reloj.textContent).toBe("Falta un momento");
    expect(reloj.querySelector(".ea-fondo")).toBeNull();
  });

  it("si otro escribió la caja (otro idioma, otro texto), se rearma", async () => {
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    const boton = document.createElement("button");
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton");
    boton.textContent = "Lanzar el sorteo";
    m.pintarEspera(boton, "Just a moment", "espMomento", "boton");
    expect(boton.textContent).toBe("Just a moment");
    expect(boton.querySelectorAll(".espera-viva")).toHaveLength(1);
  });

  it("en lugar de los tres puntos, la animación en Ya casi", async () => {
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    const anim = nodo(m.puntosDeEspera());
    expect(anim.classList.contains("espera-viva")).toBe(true);
    expect(anim.getAttribute("aria-hidden")).toBe("true");
    expect(anim.dataset.fase).toBe("casi");
    expect(anim.dataset.lugar).toBe("linea");
    expect(anim.textContent).toBe("");
    expect(anim.querySelector(".ea-escena")?.children.length).toBeGreaterThan(0);
    expect(anim.querySelector("[role], [aria-live]")).toBeNull();
  });

  it("no arma intervalos, temporizadores ni cuadros: todo se mueve con la hoja de estilos", async () => {
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    // La elección ya quedó anotada en la pestaña (jsdom avisa de cada anotación con un temporizador propio).
    m.esperaElegida();
    const intervalo = vi.spyOn(window, "setInterval");
    const temporizador = vi.spyOn(window, "setTimeout");
    const cuadro = vi.fn();
    window.requestAnimationFrame = cuadro as unknown as typeof window.requestAnimationFrame;
    const boton = document.createElement("button");
    document.body.append(boton);
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton");
    m.pintarEspera(boton, "Ya casi", "cortinaNumero", "boton");
    document.body.insertAdjacentHTML("beforeend", m.puntosDeEspera());
    expect(intervalo).not.toHaveBeenCalled();
    expect(temporizador).not.toHaveBeenCalled();
    expect(cuadro).not.toHaveBeenCalled();
    // Se cierra la espera: se van los nodos y no queda nada.
    document.body.innerHTML = "";
    expect(document.querySelector(".espera-viva")).toBeNull();
  });

  it("con el movimiento reducido queda quieta", async () => {
    conMovimiento(true);
    const m = await conDireccion(`?espera=${version}`);
    await m.cargarEsperaViva();
    expect(nodo(m.puntosDeEspera()).hasAttribute("data-quieta")).toBe(true);
    conMovimiento(false);
    expect(nodo(m.puntosDeEspera()).hasAttribute("data-quieta")).toBe(false);
  });
});

describe("los dibujos se bajan aparte", () => {
  it("lo que se pintó antes de que lleguen queda vacío y se llena al llegar", async () => {
    const m = await conDireccion("?espera=llama");
    const antes = nodo(m.puntosDeEspera());
    expect(antes.hasAttribute("data-vacia")).toBe(true);
    expect(antes.getAttribute("aria-hidden")).toBe("true");
    document.body.append(antes);
    await m.cargarEsperaViva();
    expect(antes.hasAttribute("data-vacia")).toBe(false);
    expect(antes.querySelector(".ea-llama")).not.toBeNull();
    expect(antes.textContent).toBe("");
  });

  it("sin versión no se bajan ni se espera nada", async () => {
    const m = await conDireccion("");
    const hacer = vi.fn();
    m.alLlegarLaEspera(hacer);
    await m.cargarEsperaViva();
    expect(hacer).not.toHaveBeenCalled();
  });

  it("con versión, avisa cuando llegaron", async () => {
    const m = await conDireccion("?espera=senal");
    const hacer = vi.fn();
    m.alLlegarLaEspera(hacer);
    await m.cargarEsperaViva();
    expect(hacer).toHaveBeenCalledTimes(1);
    m.alLlegarLaEspera(hacer);
    expect(hacer).toHaveBeenCalledTimes(2);
  });
});

describe("la hoja de estilos y los dibujos", () => {
  const css = readFileSync(join(process.cwd(), "src/ui/espera-viva/espera-viva.css"), "utf8");
  const dibujos = readFileSync(join(process.cwd(), "src/ui/espera-viva/dibujos.ts"), "utf8");

  it("en las animaciones solo se mueven transform y opacity", () => {
    const fotogramas = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\}\s*\}/g)];
    expect(fotogramas.length).toBeGreaterThan(10);
    for (const [, nombre, cuerpo] of fotogramas) {
      const propiedades = [...(cuerpo ?? "").matchAll(/([a-z-]+)\s*:/g)].map((p) => p[1]);
      expect({ nombre, propiedades: propiedades.filter((p) => p !== "transform" && p !== "opacity") }).toEqual({ nombre, propiedades: [] });
    }
  });

  it("con el movimiento reducido se apaga toda animación", () => {
    const reducido = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(reducido).toContain(".espera-viva *");
    expect(reducido).toContain("animation: none !important");
    expect(css).toMatch(/\.espera-viva\[data-quieta\] \*[^{]*\{ animation: none !important/);
  });

  it("nada al azar", () => {
    expect(dibujos).not.toContain("Math.random");
    expect(readFileSync(join(process.cwd(), "src/ui/espera-viva/index.ts"), "utf8")).not.toContain("Math.random");
  });
});
