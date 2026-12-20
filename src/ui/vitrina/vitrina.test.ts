// @vitest-environment jsdom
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
    // Nunca más de dos cartas: la que está y la que se va.
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(2);
    de(".vit-ant").click();
    expect(de(".vit-actual").dataset.dir).toBe("ant");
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

  it("al desmontarla, el contenedor queda como estaba", () => {
    const { v, caja } = montar();
    v.desmontar();
    expect(caja.childElementCount).toBe(0);
    expect(caja.getAttribute("aria-hidden")).toBe("true");
    for (const a of ["role", "aria-label", "tabindex", "data-i-aria", "data-juego"]) expect(caja.hasAttribute(a), a).toBe(false);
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
