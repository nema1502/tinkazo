// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";
import type { OpcionesDeLaVitrina } from "./vitrina";

/**
 * La vitrina de juegos (#626): arranca en el elegido, moverse es elegir (con las flechas, el teclado, los puntitos o
 * deslizando), los que no entran se saltean, el lector oye una vez en cuál está y con movimiento reducido no hay cartas que
 * vuelan. Lo que se ve y cuánto dura se mira en Chrome: acá se cuida lo que una prueba sin pantalla puede cuidar.
 */

const JUEGOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi"] as Game[];

let pieza: typeof import("./vitrina");
let i18n: typeof import("../../i18n");

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML = "";
  i18n = await import("../../i18n");
  i18n.setLang("es");
  pieza = await import("./vitrina");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function montar(extra: Partial<OpcionesDeLaVitrina> = {}, inicial: Game = "race") {
  const caja = document.createElement("div");
  caja.setAttribute("aria-hidden", "true");
  document.body.append(caja);
  let elegido: Game = inicial;
  const elegir = vi.fn((g: Game) => {
    elegido = g;
  });
  const v = pieza.montarVitrina(caja, { juegos: JUEGOS, elegido: () => elegido, elegir, ...extra });
  const de = <E extends HTMLElement = HTMLElement>(sel: string): E => caja.querySelector<E>(sel) as E;
  return {
    caja,
    v,
    elegir,
    de,
    ahora: (): Game => elegido,
    poner: (g: Game): void => {
      elegido = g;
    },
    actual: (): string | undefined => de(".vit-actual")?.dataset.juego,
    anuncio: (): string => de(".vit-anuncio").textContent ?? "",
  };
}

function puntero(en: Element, tipo: string, x: number, y = 0): void {
  const e = new MouseEvent(tipo, { clientX: x, clientY: y, button: 0, bubbles: true });
  Object.defineProperty(e, "pointerId", { value: 1 });
  en.dispatchEvent(e);
}

const tecla = (en: Element, key: string): void => void en.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

describe("la vitrina de juegos", () => {
  it("arranca en el elegido, con su nombre grande y la frase de su tarjeta, y es un grupo con nombre", () => {
    const { caja, de, actual, anuncio, elegir } = montar({}, "wheel");
    expect(actual()).toBe("wheel");
    expect(caja.dataset.juego).toBe("wheel");
    expect(de(".vit-actual .vit-nombre").textContent).toBe("Ruleta");
    expect(de(".vit-actual .vit-frase").textContent).toBe("Gana el gajo que queda bajo la flecha.");
    const imgs = [...caja.querySelectorAll<HTMLImageElement>(".vit-actual img")].map((i) => i.getAttribute("src"));
    expect(imgs).toEqual(["/juegos/portada/wheel.webp", "/juegos/portada/wheel-light.webp"]);
    expect(caja.getAttribute("role")).toBe("group");
    expect(caja.getAttribute("aria-label")).toBe("Elegí el juego");
    expect(caja.hasAttribute("aria-hidden")).toBe(false);
    expect(caja.tabIndex).toBe(0);
    // Montar no elige nada ni anuncia nada.
    expect(elegir).not.toHaveBeenCalled();
    expect(anuncio()).toBe("");
  });

  it("las flechas tienen su ícono y su nombre, y cada blanco de toque es un botón", () => {
    const { de, caja } = montar();
    expect(de(".vit-ant").getAttribute("aria-label")).toBe("Juego anterior");
    expect(de(".vit-sig").getAttribute("aria-label")).toBe("Juego siguiente");
    for (const b of [de(".vit-ant"), de(".vit-sig")]) {
      expect(b.tagName).toBe("BUTTON");
      expect(b.dataset.ico).toBe("atras");
      expect(b.title).toBeTruthy();
    }
    expect(caja.querySelectorAll("button.vit-punto")).toHaveLength(JUEGOS.length);
  });

  it("siguiente y anterior eligen, y la vitrina muestra lo que quedó elegido", () => {
    const { de, actual, ahora, elegir } = montar();
    de(".vit-sig").click();
    expect(elegir).toHaveBeenLastCalledWith("sapo");
    expect(ahora()).toBe("sapo");
    expect(actual()).toBe("sapo");
    de(".vit-ant").click();
    expect(ahora()).toBe("race");
    // Desde el primero, anterior da la vuelta al último.
    de(".vit-ant").click();
    expect(ahora()).toBe("toborochi");
    expect(actual()).toBe("toborochi");
  });

  it("los que no entran para esta lista se saltean al pasar, y su puntito no se puede elegir", () => {
    const { de, caja, ahora, elegir } = montar({ entra: (g) => g !== "sapo" && g !== "trompo" });
    de(".vit-sig").click();
    expect(ahora()).toBe("pinata");
    de(".vit-ant").click();
    expect(ahora()).toBe("race");
    const sapo = caja.querySelector<HTMLButtonElement>('.vit-punto[data-juego="sapo"]');
    expect(sapo?.getAttribute("aria-disabled")).toBe("true");
    elegir.mockClear();
    sapo?.click();
    expect(elegir).not.toHaveBeenCalled();
    expect(ahora()).toBe("race");
  });

  it("los puntitos dicen en cuál se está y llevan a su juego, y el lector oye una vez Ruleta, 5 de 7", () => {
    const { caja, ahora, anuncio, actual } = montar();
    const punto = (g: string): HTMLButtonElement => caja.querySelector(`.vit-punto[data-juego="${g}"]`) as HTMLButtonElement;
    expect(punto("race").getAttribute("aria-current")).toBe("true");
    expect(punto("wheel").getAttribute("aria-label")).toBe("Ruleta, 5 de 7");
    punto("wheel").click();
    expect(ahora()).toBe("wheel");
    expect(actual()).toBe("wheel");
    expect(punto("wheel").getAttribute("aria-current")).toBe("true");
    expect(punto("race").hasAttribute("aria-current")).toBe(false);
    expect(anuncio()).toBe("Ruleta, 5 de 7");
    const viva = caja.querySelector(".vit-anuncio");
    expect(viva?.getAttribute("aria-live")).toBe("polite");
    expect(viva?.classList.contains("sr-only")).toBe(true);
    // Tocar el mismo puntito no vuelve a anunciar ni a elegir.
    if (viva) viva.textContent = "";
    punto("wheel").click();
    expect(anuncio()).toBe("");
  });

  it("las flechas del teclado pasan de juego con la vitrina enfocada", () => {
    const { caja, ahora } = montar();
    caja.focus();
    tecla(caja, "ArrowRight");
    expect(ahora()).toBe("sapo");
    tecla(caja, "ArrowRight");
    expect(ahora()).toBe("trompo");
    tecla(caja, "ArrowLeft");
    expect(ahora()).toBe("sapo");
    // Otra tecla no hace nada.
    tecla(caja, "Enter");
    expect(ahora()).toBe("sapo");
  });

  it("con Alt, Ctrl, Shift o Cmd la flecha es del navegador, y la tecla que se queda apretada no pasa juegos en ráfaga", () => {
    const { caja, ahora, elegir } = montar();
    for (const mod of ["altKey", "ctrlKey", "shiftKey", "metaKey"] as const) {
      const init: KeyboardEventInit = { key: "ArrowLeft", bubbles: true, cancelable: true };
      init[mod] = true;
      const e = new KeyboardEvent("keydown", init);
      caja.dispatchEvent(e);
      // Alt con la flecha vuelve atrás en el navegador: no se cancela.
      expect(e.defaultPrevented, mod).toBe(false);
    }
    expect(elegir).not.toHaveBeenCalled();
    tecla(caja, "ArrowRight");
    expect(ahora()).toBe("sapo");
    for (let i = 0; i < 5; i++) caja.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, repeat: true }));
    expect(ahora()).toBe("sapo");
    expect(elegir).toHaveBeenCalledTimes(1);
  });

  it("al enfocarla, el lector oye en qué juego está y que se pasa con las flechas", () => {
    const { caja, de } = montar({}, "wheel");
    const id = caja.getAttribute("aria-describedby") ?? "";
    expect(id).not.toBe("");
    const pista = document.getElementById(id);
    expect(pista?.classList.contains("sr-only")).toBe(true);
    expect(pista?.textContent).toBe(`Ruleta, 5 de 7. ${String(i18n.T.es.vitrinaPista)}`);
    de(".vit-sig").click();
    expect(pista?.textContent).toBe(`${de(".vit-actual .vit-nombre").textContent}, 6 de 7. ${String(i18n.T.es.vitrinaPista)}`);
    i18n.setLang("en");
    expect(pista?.textContent).toContain(String(i18n.T.en.vitrinaPista));
    i18n.setLang("es");
  });

  it("quieta (lista sellada o sorteo en marcha): no elige nada, las flechas y los puntitos se ven apagados, y sigue al elegido", () => {
    let quieta = false;
    const { caja, de, elegir, actual, poner, v } = montar({ bloqueada: () => quieta });
    quieta = true;
    de(".vit-sig").click();
    de(".vit-ant").click();
    tecla(caja, "ArrowRight");
    caja.querySelector<HTMLButtonElement>('.vit-punto[data-juego="wheel"]')?.click();
    const escenario = de(".vit-escenario");
    puntero(escenario, "pointerdown", 300);
    puntero(escenario, "pointerup", 100);
    expect(elegir).not.toHaveBeenCalled();
    expect(actual()).toBe("race");
    for (const b of [de(".vit-ant"), de(".vit-sig")]) expect(b.getAttribute("aria-disabled")).toBe("true");
    expect(caja.querySelector('.vit-punto[data-juego="wheel"]')?.getAttribute("aria-disabled")).toBe("true");
    // Sin la pista de las flechas: ahí no se pasa.
    expect(document.getElementById(caja.getAttribute("aria-describedby") ?? "")?.textContent).toBe(`${de(".vit-actual .vit-nombre").textContent}, 1 de 7`);
    // El juego cambia desde afuera (el sello, la espera): la vitrina lo muestra igual.
    poner("trompo");
    v.refrescar();
    expect(actual()).toBe("trompo");
  });

  it("la frase es la del sorteo que se arma: en un orden de turnos la del turno 1, con varios premios la de varios", () => {
    let sorteo = { personas: 5, premios: 5, turnos: true };
    const { de, v, poner } = montar({ sorteo: () => sorteo }, "wheel");
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcWheelOrden));
    sorteo = { personas: 8, premios: 3, turnos: false };
    poner("sapo");
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcSapoMany));
    // Cambia el sorteo y no el juego: la frase se repinta igual.
    sorteo = { personas: 8, premios: 1, turnos: false };
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcSapo));
  });

  it("deslizar a la izquierda pasa al siguiente y a la derecha al anterior; lo vertical o corto no cambia nada", () => {
    const { de, ahora } = montar();
    const escenario = de(".vit-escenario");
    puntero(escenario, "pointerdown", 300);
    puntero(escenario, "pointermove", 220);
    puntero(escenario, "pointerup", 200);
    expect(ahora()).toBe("sapo");
    puntero(escenario, "pointerdown", 100);
    puntero(escenario, "pointerup", 220);
    expect(ahora()).toBe("race");
    puntero(escenario, "pointerdown", 100, 0);
    puntero(escenario, "pointerup", 60, 200);
    puntero(escenario, "pointerdown", 100);
    puntero(escenario, "pointerup", 80);
    expect(ahora()).toBe("race");
    // Un arrastre cancelado tampoco.
    puntero(escenario, "pointerdown", 300);
    puntero(escenario, "pointercancel", 100);
    expect(ahora()).toBe("race");
  });

  it("al pasar, la carta que se va sale y la nueva entra; el toque siguiente corta la animación", () => {
    const { de, caja } = montar();
    de(".vit-sig").click();
    expect(caja.querySelectorAll(".vit-carta.vit-sale.vit-quitando")).toHaveLength(1);
    expect(de(".vit-actual").classList.contains("vit-entra")).toBe(true);
    expect(de(".vit-actual").dataset.dir).toBe("sig");
    expect(de(".vit-actual .vit-chispas")).not.toBeNull();
    de(".vit-sig").click();
    de(".vit-sig").click();
    // Nunca más de tres cartas: la que está, la que se va y la que se iba, que termina con un fundido muy corto.
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(3);
    expect(caja.querySelectorAll(".vit-carta.vit-apura")).toHaveLength(1);
    de(".vit-ant").click();
    expect(de(".vit-actual").dataset.dir).toBe("ant");
  });

  it("un toque a mitad del cambio no da saltos: la que entraba sale desde donde iba y la que se iba se apaga, no desaparece en seco", () => {
    vi.useFakeTimers();
    const { de, caja } = montar();
    de(".vit-sig").click();
    const seIba = caja.querySelector<HTMLElement>(".vit-sale") as HTMLElement;
    const entraba = de(".vit-actual");
    de(".vit-sig").click();
    // La que venía entrando sale desde su lugar de ahora: lo dicen las variables que usan los `from` de vitrina.css.
    expect(entraba.classList.contains("vit-sale")).toBe(true);
    expect(entraba.style.getPropertyValue("--vit-desde-t")).not.toBe("");
    expect(entraba.style.getPropertyValue("--vit-desde-o")).not.toBe("");
    // La que ya se iba sigue un instante, apagándose desde donde estaba, y después sale del todo.
    expect(seIba.isConnected).toBe(true);
    expect(seIba.classList.contains("vit-apura")).toBe(true);
    expect(seIba.style.getPropertyValue("--vit-desde-o")).not.toBe("");
    vi.advanceTimersByTime(150);
    expect(seIba.isConnected).toBe(false);
  });

  it("la hoja anima la salida desde donde estaba la carta, y la que se apura con un fundido corto", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8");
    for (const nombre of ["vit-sale-izq", "vit-sale-der", "vit-apura"]) {
      expect(css, nombre).toContain(`@keyframes ${nombre} { from { opacity: var(--vit-desde-o, 1); transform: var(--vit-desde-t, none); }`);
    }
    expect(css).toMatch(/\.vitrina \.vit-apura \{ animation: vit-apura \d+ms/);
  });

  it("la hoja deja ampliar con dos dedos, no achica la escena hasta cortar el nombre, tope de dos renglones y foco por fuera", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.vitrina \.vit-escenario \{[^}]*touch-action: pan-y pinch-zoom;/);
    expect(css).toMatch(/#sec-participants \.ficha-escena\.vitrina \{ min-height: 180px; \}/);
    expect(css).toMatch(/\.vitrina \.vit-frase \{[^}]*-webkit-line-clamp: 2;/);
    expect(css).toMatch(/\.vitrina:focus-visible \{ outline: 3px solid var\(--ink\); outline-offset: 3px; \}/);
  });

  it("la carta que se fue sale del todo al rato, y nadie espera para seguir", () => {
    vi.useFakeTimers();
    const { de, caja } = montar();
    de(".vit-sig").click();
    vi.advanceTimersByTime(500);
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(1);
  });

  it("con movimiento reducido no hay cartas que vuelan: un fundido corto, sin chispas ni seguimiento del dedo", () => {
    const { de, caja, ahora } = montar({ reducido: () => true });
    expect(de(".vit-chispas")).toBeNull();
    de(".vit-sig").click();
    expect(ahora()).toBe("sapo");
    expect(caja.querySelectorAll(".vit-entra, .vit-sale")).toHaveLength(0);
    expect(de(".vit-actual").classList.contains("vit-funde")).toBe(true);
    expect(caja.querySelectorAll(".vit-funde.vit-quitando")).toHaveLength(1);
    const escenario = de(".vit-escenario");
    puntero(escenario, "pointerdown", 300);
    puntero(escenario, "pointermove", 200);
    expect(de(".vit-actual").style.getPropertyValue("--vit-arrastre")).toBe("");
    expect(caja.classList.contains("vit-arrastrando")).toBe(false);
  });

  it("el foco no se pierde: sigue en la flecha o en el puntito que se tocó", () => {
    const { de, caja } = montar({ entra: (g) => g !== "sapo" });
    de(".vit-sig").focus();
    de(".vit-sig").click();
    expect(document.activeElement).toBe(de(".vit-sig"));
    const punto = caja.querySelector<HTMLButtonElement>('.vit-punto[data-juego="wheel"]') as HTMLButtonElement;
    punto.focus();
    punto.click();
    expect(document.activeElement).toBe(punto);
  });

  it("si elegir no lo deja, la vitrina se queda donde está y no anuncia nada", () => {
    const { de, actual, anuncio } = montar({ elegir: () => undefined });
    de(".vit-sig").click();
    expect(actual()).toBe("race");
    expect(anuncio()).toBe("");
  });

  it("refrescar muestra el juego que se eligió desde afuera, sin anunciarlo", () => {
    const { v, poner, actual, anuncio } = montar();
    poner("trompo");
    v.refrescar();
    expect(actual()).toBe("trompo");
    expect(anuncio()).toBe("");
  });

  it("habla en el idioma de la página", () => {
    const { de, caja } = montar({}, "wheel");
    i18n.setLang("en");
    expect(de(".vit-actual .vit-nombre").textContent).toBe("Wheel");
    expect(caja.querySelector('.vit-punto[data-juego="wheel"]')?.getAttribute("aria-label")).toBe("Wheel, 5 of 7");
    expect(caja.getAttribute("aria-label")).toBe("Choose the game");
    expect(de(".vit-sig").getAttribute("aria-label")).toBe("Next game");
    i18n.setLang("es");
  });

  it("las portadas del anterior y del siguiente se piden recién con la página quieta", () => {
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal(
      "Image",
      class {
        decoding = "";
        set src(url: string) {
          pedidas.push(url);
        }
      },
    );
    montar({}, "wheel");
    expect(pedidas).toEqual([]);
    window.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(3000);
    expect(pedidas.sort()).toEqual(["/juegos/portada/guajojo-light.webp", "/juegos/portada/pinata-light.webp"]);
  });

  it("con la página todavía cargando, las portadas esperan a que termine la carga", () => {
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal(
      "Image",
      class {
        decoding = "";
        set src(url: string) {
          pedidas.push(url);
        }
      },
    );
    Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
    try {
      montar({}, "wheel");
      vi.advanceTimersByTime(10_000);
      expect(pedidas).toEqual([]);
      window.dispatchEvent(new Event("load"));
      vi.advanceTimersByTime(3000);
      expect(pedidas).toHaveLength(2);
    } finally {
      delete (document as { readyState?: unknown }).readyState;
    }
  });

  it("si la escena no se ve (en el celular está escondida), no pide portadas que nadie va a ver", () => {
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal(
      "Image",
      class {
        decoding = "";
        set src(url: string) {
          pedidas.push(url);
        }
      },
    );
    const { caja, de } = montar({}, "sapo");
    caja.style.display = "none";
    window.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(3000);
    de(".vit-sig").click();
    vi.advanceTimersByTime(3000);
    expect(pedidas).toEqual([]);
  });

  it("montarla y desmontarla muchas veces deja una sola escucha del cambio de idioma", async () => {
    vi.resetModules();
    const escuchas: Array<() => void> = [];
    vi.doMock("../../i18n", async (orig) => ({ ...(await orig<typeof import("../../i18n")>()), onLangChange: (f: () => void) => void escuchas.push(f) }));
    try {
      const otra = await import("./vitrina");
      for (let i = 0; i < 5; i++) {
        const caja = document.createElement("div");
        document.body.append(caja);
        otra.montarVitrina(caja, { juegos: JUEGOS, elegido: () => "race", elegir: () => undefined }).desmontar();
      }
      expect(escuchas).toHaveLength(1);
    } finally {
      vi.doUnmock("../../i18n");
    }
  });

  it("al desmontarla, el contenedor queda como estaba", () => {
    const { v, caja } = montar();
    v.desmontar();
    expect(caja.childElementCount).toBe(0);
    expect(caja.getAttribute("aria-hidden")).toBe("true");
    for (const a of ["role", "aria-label", "aria-describedby", "tabindex", "data-i-aria", "data-juego"]) expect(caja.hasAttribute(a), a).toBe(false);
    expect(caja.classList.contains("vitrina")).toBe(false);
  });

  it("no usa azar: las chispas salen de su número y son las mismas en cada carta", () => {
    const random = vi.spyOn(Math, "random");
    const { de, caja } = montar();
    const lugares = (): string[] => [...caja.querySelectorAll<HTMLElement>(".vit-actual .vit-chispas i")].map((i) => i.getAttribute("style") ?? "");
    const antes = lugares();
    de(".vit-sig").click();
    expect(lugares()).toEqual(antes);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
