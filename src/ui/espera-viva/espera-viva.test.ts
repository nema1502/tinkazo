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

/** Las versiones de la primera tanda. El viaje al juego y el viaje en micro tienen sus propias pruebas. */
const DE_LA_PRIMERA_TANDA = VERSIONES_DE_ESPERA.filter((v) => v !== "viaje" && v !== "micro");

describe("el viaje al juego", () => {
  it("nunca lleva el aguayo ni el brillo de la primera tanda", async () => {
    const m = await conDireccion("?espera=viaje");
    await m.cargarEsperaViva();
    const boton = document.createElement("button");
    const reloj = document.createElement("div");
    document.body.append(boton, reloj);
    m.pintarEspera(boton, "Falta un momento", "espMomento", "boton", { s: 30, ronda: 25_000_000, juego: "race" });
    m.pintarEspera(reloj, "Falta un momento", "espMomento", "reloj", { s: 30, ronda: 25_000_000, juego: "race" });
    document.body.insertAdjacentHTML("beforeend", m.puntosDeEspera("race"));
    expect(document.querySelectorAll(".espera-viva[data-version='viaje']").length).toBe(3);
    expect(document.querySelector(".ea-tejido, .ea-brillo")).toBeNull();
  });
});

describe.each(DE_LA_PRIMERA_TANDA)("la versión %s", (version) => {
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
  it("en lugar de los tres puntos, mientras no llegaron quedan los puntos de siempre, y no cambian al llegar", async () => {
    const m = await conDireccion("?espera=llama");
    expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
    document.body.innerHTML = `<div class="cortina"><p class="cortina-t">Ya casi</p>${m.puntosDeEspera()}</div>`;
    const puntos = document.querySelector(".cortina-puntos");
    await m.cargarEsperaViva();
    // La cortina abierta no salta: lo que ya estaba a la vista queda igual.
    expect(document.querySelector(".cortina-puntos")).toBe(puntos);
    expect(document.querySelector(".espera-viva")).toBeNull();
    // La espera siguiente ya va con la animación.
    expect(nodo(m.puntosDeEspera()).querySelector(".ea-llama")).not.toBeNull();
  });

  it("si los dibujos no bajan, quedan los tres puntos de siempre, y se vuelve a probar", async () => {
    vi.resetModules();
    vi.doMock("./dibujos", () => {
      throw new Error("sin red");
    });
    try {
      history.replaceState(null, "", "/?espera=senal");
      const m = await import("./index");
      await m.cargarEsperaViva();
      expect(m.esperaVivaLista()).toBe(false);
      expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
      // En el botón y en la frase grande, la frase sola, como siempre.
      const boton = document.createElement("button");
      boton.textContent = "Falta un momento";
      expect(m.pintarEspera(boton, "Falta un momento", "espMomento", "boton")).toBe(false);
      expect(boton.innerHTML).toBe("Falta un momento");
      vi.doUnmock("./dibujos");
      await m.cargarEsperaViva();
      expect(m.esperaVivaLista()).toBe(true);
    } finally {
      vi.doUnmock("./dibujos");
    }
  });

  it("si el micro no bajó, la espera siguiente lo vuelve a pedir, y tampoco sin fin", async () => {
    vi.resetModules();
    let pedidos = 0;
    vi.doMock("./micro/index", () => {
      pedidos += 1;
      throw new Error("sin red");
    });
    try {
      history.replaceState(null, "", "/?espera=micro");
      const m = await import("./index");
      await m.precargarEsperaViva();
      expect([pedidos, m.esperaVivaLista()]).toEqual([1, false]);
      await m.precargarEsperaViva();
      expect(pedidos).toBe(2);
      for (let i = 0; i < m.INTENTOS_DE_LA_ESPERA + 5; i++) await m.precargarEsperaViva();
      expect(pedidos).toBe(m.INTENTOS_DE_LA_ESPERA);
    } finally {
      vi.doUnmock("./micro/index");
    }
  });

  it("sin red no se pide sin fin: después de unos intentos queda la espera de siempre", async () => {
    vi.resetModules();
    let pedidos = 0;
    vi.doMock("./dibujos", () => {
      pedidos += 1;
      throw new Error("sin red");
    });
    try {
      history.replaceState(null, "", "/?espera=llama");
      const m = await import("./index");
      for (let i = 0; i < m.INTENTOS_DE_LA_ESPERA + 5; i++) {
        expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
        await m.cargarEsperaViva();
      }
      expect(pedidos).toBe(m.INTENTOS_DE_LA_ESPERA);
      expect(m.esperaVivaLista()).toBe(false);
    } finally {
      vi.doUnmock("./dibujos");
    }
  });

  it("en el botón y en la frase grande, antes de que lleguen, la frase sola, y la animación entra al llegar", async () => {
    const m = await conDireccion("?espera=senal");
    const boton = document.createElement("button");
    boton.textContent = "Falta un momento";
    document.body.append(boton);
    expect(m.pintarEspera(boton, "Falta un momento", "espMomento", "boton")).toBe(false);
    expect(boton.innerHTML).toBe("Falta un momento");
    await m.cargarEsperaViva();
    expect(m.pintarEspera(boton, "Falta un momento", "espMomento", "boton")).toBe(true);
    expect(boton.querySelector(".espera-viva .ea-estrella")).not.toBeNull();
    expect(boton.textContent).toBe("Falta un momento");
  });

  it("se adelantan al abrir la herramienta: con una versión elegida, la espera ya los encuentra", async () => {
    const m = await conDireccion("?espera=tejido");
    expect(m.esperaVivaLista()).toBe(false);
    await m.precargarEsperaViva();
    expect(m.esperaVivaLista()).toBe(true);
    expect(nodo(m.puntosDeEspera()).querySelector(".ea-tejido")).not.toBeNull();
  });

  it("con la llama se adelantan también sus imágenes, antes de la espera, y con otra versión no se piden", async () => {
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class { set src(v: string) { pedidas.push(v); } });
    try {
      await (await conDireccion("?espera=tejido")).precargarEsperaViva();
      expect(pedidas).toEqual([]);
      const m = await conDireccion("?espera=llama");
      await m.precargarEsperaViva();
      expect(pedidas).toHaveLength(2);
      expect([...nodo(m.puntosDeEspera()).querySelectorAll("image")].map((i) => i.getAttribute("href"))).toEqual(pedidas);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sin versión elegida no se adelantan", async () => {
    const m = await conDireccion("?lang=es");
    await m.precargarEsperaViva();
    expect(m.esperaVivaLista()).toBe(false);
  });

  it("un navegador que no la sabe dibujar se queda con la espera de siempre y no baja nada", async () => {
    const antes = Object.getOwnPropertyDescriptor(window, "CSS");
    Object.defineProperty(window, "CSS", { configurable: true, value: { supports: (q: string) => !q.includes(":has") } });
    try {
      const m = await conDireccion("?espera=llama");
      await m.precargarEsperaViva();
      await m.cargarEsperaViva();
      expect(m.puntosDeEspera()).toBe(LOS_TRES_PUNTOS);
      const boton = document.createElement("button");
      boton.textContent = "Ya casi";
      expect(m.pintarEspera(boton, "Ya casi", "cortinaNumero", "boton")).toBe(false);
      expect(boton.innerHTML).toBe("Ya casi");
      const hacer = vi.fn();
      m.alLlegarLaEspera(hacer);
      await Promise.resolve();
      expect(hacer).not.toHaveBeenCalled();
    } finally {
      if (antes) Object.defineProperty(window, "CSS", antes);
      else delete (window as { CSS?: unknown }).CSS;
    }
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

  it("en el botón de sellar, que ya separa con su hueco, la animación no suma otro margen, y el aguayo no ocupa lugar", () => {
    // ficha.css arma el botón con display flex y gap: el margen de la animación se suma al hueco.
    const ficha = readFileSync(join(process.cwd(), "src/ficha.css"), "utf8");
    const BOTON = 'body[data-vista="app"][data-tab="nuevo"] main #sec-participants #btn-freeze';
    expect(ficha).toContain(`${BOTON} { width: 100%; min-height: 60px; margin: 0; padding: 8px 14px; font-size: 20px; display: flex; align-items: center; justify-content: center; gap: 10px; }`);
    expect(css).toContain(`${BOTON} > .espera-viva[data-lugar="boton"] { margin-inline-end: 0; }`);
    // El aguayo va de fondo: fuera de la fila, así el hueco no corre la frase.
    expect(css).toMatch(/\.espera-viva\[data-lugar="boton"\]\[data-version="tejido"\] \{[^}]*position: absolute; inset: 0;[^}]*\}/);
  });

  it("nada al azar", () => {
    expect(dibujos).not.toContain("Math.random");
    expect(readFileSync(join(process.cwd(), "src/ui/espera-viva/index.ts"), "utf8")).not.toContain("Math.random");
  });
});
