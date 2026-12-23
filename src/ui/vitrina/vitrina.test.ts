// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../state";
import type { OpcionesDeLaVitrina } from "./vitrina";

// Con placa: sin ella la ruleta juega en el mundo dibujado y su frase es otra (gamecard-varios.test.ts).
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));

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
  const v = pieza.montarVitrina(caja, { juegos: JUEGOS, elegido: () => elegido, elegir, soloImagen: true, ...extra });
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

/** La ayuda del mouse de una miniatura. */
const ayuda = (b: Element): HTMLElement => b.querySelector(".vit-ayuda") as HTMLElement;

const tecla = (en: Element, key: string): void => void en.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

/**
 * Los bloques de primer nivel de una hoja: la cabeza (los selectores, o la regla @ con su nombre) y lo de adentro. Cuenta llaves,
 * así que una regla @ trae entero lo que tiene adentro, y una regla común, solo sus declaraciones.
 */
function bloques(css: string): Array<{ cabeza: string; cuerpo: string }> {
  const fuera: Array<{ cabeza: string; cuerpo: string }> = [];
  let hondo = 0;
  let desde = 0;
  let cabeza = "";
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") {
      if (hondo === 0) {
        cabeza = css.slice(desde, i).trim();
        desde = i + 1;
      }
      hondo++;
    } else if (css[i] === "}") {
      hondo--;
      if (hondo === 0) {
        fuera.push({ cabeza, cuerpo: css.slice(desde, i).trim() });
        desde = i + 1;
      }
    }
  }
  return fuera;
}

/** Las declaraciones de una regla: cada propiedad con su valor. */
const declaraciones = (cuerpo: string): Array<[string, string]> =>
  cuerpo
    .split(";")
    .map((d) => d.trim())
    .filter((d) => d.includes(":"))
    .map((d): [string, string] => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]);

describe("la vitrina de juegos", () => {
  it("arranca en el elegido, con su nombre grande y la frase de su tarjeta, y es un grupo con nombre", () => {
    const { caja, de, actual, anuncio, elegir } = montar({}, "wheel");
    expect(actual()).toBe("wheel");
    expect(caja.dataset.juego).toBe("wheel");
    expect(de(".vit-actual .vit-nombre").textContent).toBe("Ruleta");
    expect(de(".vit-actual .vit-frase").textContent).toBe("La luz pasa por todos. Gana quien se queda con la luz.");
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

  it("si elegir avisa el cambio y la vitrina se refresca en el medio, igual anuncia el juego y entra del lado de la flecha", () => {
    // En la ficha, elegir avisa el cambio en el momento y la ficha llama a refrescar antes de que elegir vuelva.
    let elegido: Game = "race";
    const vit: { v?: import("./vitrina").Vitrina } = {};
    const { caja, v, anuncio } = montar({
      elegido: () => elegido,
      elegir: (g) => {
        elegido = g;
        vit.v?.refrescar();
      },
    });
    vit.v = v;
    const actual = (): HTMLElement => caja.querySelector(".vit-actual") as HTMLElement;
    (caja.querySelector(".vit-sig") as HTMLButtonElement).click();
    expect(actual().dataset.juego).toBe("sapo");
    expect(anuncio()).toBe("Sapo, 2 de 7");
    (caja.querySelector(".vit-ant") as HTMLButtonElement).click();
    (caja.querySelector(".vit-ant") as HTMLButtonElement).click();
    // Del primero al último: la carta nueva entra del lado de la flecha de anterior, no del otro.
    expect(actual().dataset.juego).toBe("toborochi");
    expect(actual().dataset.dir).toBe("ant");
    expect(anuncio()).toBe("El Toborochi, 7 de 7");
    (caja.querySelector(".vit-sig") as HTMLButtonElement).click();
    expect(actual().dataset.juego).toBe("race");
    expect(actual().dataset.dir).toBe("sig");
  });

  it("las miniaturas son una sola parada de Tab, en la del juego elegido", () => {
    const { caja, de } = montar();
    const punto = (g: string): Element | null => caja.querySelector(`.vit-punto[data-juego="${g}"]`);
    const conTab = (): Element[] => [caja, ...caja.querySelectorAll<HTMLElement>("button, [tabindex]")].filter((el) => el.tabIndex >= 0);
    expect(conTab()).toEqual([caja, de(".vit-ant"), de(".vit-sig"), punto("race")]);
    de(".vit-sig").click();
    expect(conTab()).toEqual([caja, de(".vit-ant"), de(".vit-sig"), punto("sapo")]);
  });

  it("con las flechas del teclado en las miniaturas se llega a cada juego, al motivo del apagado y a Sorprendeme", () => {
    const { caja, ahora, elegir, anuncio } = montar({ entra: (g) => g !== "sapo", motivo: (g) => (g === "sapo" ? "Hasta 14" : null) });
    const foco = (): HTMLElement => document.activeElement as HTMLElement;
    const aviso = caja.querySelector(".vit-aviso") as HTMLElement;
    (caja.querySelector('.vit-punto[data-juego="race"]') as HTMLElement).focus();
    // El apagado no se saltea: se llega, dice por qué y no se elige.
    tecla(foco(), "ArrowRight");
    expect(foco().dataset.juego).toBe("sapo");
    expect(foco().tabIndex).toBe(0);
    expect(foco().getAttribute("aria-label")).toBe("Sapo, 2 de 7. Hasta 14");
    expect(aviso.textContent).toBe("Sapo. Hasta 14");
    expect(aviso.classList.contains("se-ve")).toBe(true);
    expect(elegir).not.toHaveBeenCalled();
    // Moverse a uno que entra es elegirlo. El lector ya lee la miniatura con el foco: no se anuncia dos veces.
    tecla(foco(), "ArrowRight");
    expect(foco().dataset.juego).toBe("trompo");
    expect(ahora()).toBe("trompo");
    expect(elegir).toHaveBeenCalledTimes(1);
    expect(anuncio()).toBe("");
    expect(aviso.classList.contains("se-ve")).toBe(false);
    // Hacia atrás desde la primera está la última, Sorprendeme, que se toca con Enter como cualquier botón.
    for (let i = 0; i < 3; i++) tecla(foco(), "ArrowLeft");
    expect(foco().classList.contains("vit-sorpresa")).toBe(true);
    expect(ahora()).toBe("race");
    expect(caja.querySelectorAll('.vit-puntos [tabindex="0"]')).toHaveLength(1);
    foco().click();
    expect(ahora()).not.toBe("race");
    expect(foco().classList.contains("vit-sorpresa")).toBe(true);
  });

  it("el foco de las miniaturas le gana a la tinta de la ficha: amarillo y adentro del botón, que no lo corta el borde", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regla = bloques(css).find((r) => r.cabeza.includes("#sec-participants .vitrina :is(.vit-punto, .vit-sorpresa):focus-visible"));
    const valores = new Map(declaraciones(regla?.cuerpo ?? ""));
    expect(valores.get("outline")).toBe("3px solid var(--yellow)");
    expect(valores.get("outline-offset")).toBe("-3px");
  });

  it("con la vitrina quieta, las flechas del teclado en las miniaturas no mueven ni eligen nada", () => {
    let quieta = false;
    const { caja, elegir } = montar({ bloqueada: () => quieta });
    const race = caja.querySelector('.vit-punto[data-juego="race"]') as HTMLElement;
    race.focus();
    quieta = true;
    tecla(race, "ArrowRight");
    expect(document.activeElement).toBe(race);
    expect(elegir).not.toHaveBeenCalled();
  });

  it("si con esta lista entra un solo juego, las flechas y Sorprendeme lo dicen en vez de no hacer nada", () => {
    let quieta = false;
    const { caja, de, elegir } = montar({ entra: (g) => g === "race", bloqueada: () => quieta });
    const aviso = de(".vit-aviso");
    for (const sel of [".vit-sorpresa", ".vit-sig", ".vit-ant"]) {
      aviso.textContent = "";
      de(sel).click();
      expect(aviso.textContent, sel).toBe("Con esta lista solo entra este juego.");
      expect(aviso.classList.contains("se-ve"), sel).toBe(true);
    }
    aviso.textContent = "";
    tecla(caja, "ArrowRight");
    expect(aviso.textContent).toBe("Con esta lista solo entra este juego.");
    // Desde el toque de Sellar no aparece nada nuevo.
    quieta = true;
    aviso.textContent = "";
    de(".vit-sorpresa").click();
    expect(aviso.textContent).toBe("");
    expect(elegir).not.toHaveBeenCalled();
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
    // Sin la pista de las flechas: ahí no se pasa, y quien llega con el teclado o con el mouse sabe por qué.
    const porque = String(i18n.T.es.vitrinaQuieta);
    const pista = caja.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(pista)?.textContent).toBe(`${de(".vit-actual .vit-nombre").textContent}, 1 de 7. ${porque}`);
    for (const sel of [".vit-ant", ".vit-sig", ".vit-sorpresa"]) expect(de(sel).getAttribute("aria-describedby"), sel).toBe(pista);
    expect(de('.vit-punto[data-juego="wheel"]').getAttribute("aria-label")).toBe(`Ruleta, 5 de 7. ${porque}`);
    expect(de('.vit-punto[data-juego="race"]').getAttribute("aria-label")).not.toContain(porque);
    // A la vista no aparece nada nuevo: es el momento del sorteo.
    expect(de(".vit-aviso").classList.contains("se-ve")).toBe(false);
    // El juego cambia desde afuera (el sello, la espera): la vitrina lo muestra igual.
    poner("trompo");
    v.refrescar();
    expect(actual()).toBe("trompo");
    quieta = false;
    v.refrescar();
    expect(de(".vit-sig").hasAttribute("aria-describedby")).toBe(false);
    expect(de('.vit-punto[data-juego="wheel"]').getAttribute("aria-label")).toBe("Ruleta, 5 de 7");
  });

  it("con un toque de Sellar en curso no se elige ni se adelanta ninguna portada, aunque la lista siga abierta, y si no sella vuelve", () => {
    vi.useFakeTimers();
    const pedidas: string[] = [];
    vi.stubGlobal("Image", class {
      decoding = "";
      set src(url: string) {
        pedidas.push(url);
      }
    });
    let avisar = (_: boolean): void => undefined;
    const dejar = vi.fn();
    const { caja, de, elegir, actual, v } = montar({
      alSellar: (fn) => {
        avisar = fn;
        return dejar;
      },
    }, "wheel");
    // El toque llega antes de que la página esté quieta: lo que estaba por pedirse ya no se pide.
    avisar(true);
    vi.advanceTimersByTime(5000);
    expect(pedidas).toEqual([]);
    for (const sel of [".vit-ant", ".vit-sig", ".vit-sorpresa", '.vit-punto[data-juego="sapo"]']) {
      expect(de(sel).getAttribute("aria-disabled"), sel).toBe("true");
      de(sel).click();
    }
    tecla(caja, "ArrowRight");
    puntero(de(".vit-escenario"), "pointerdown", 300);
    puntero(de(".vit-escenario"), "pointerup", 100);
    // Refrescar en el medio (la ficha lo hace con cada cambio) tampoco pide nada.
    v.refrescar();
    vi.advanceTimersByTime(5000);
    expect(elegir).not.toHaveBeenCalled();
    expect(actual()).toBe("wheel");
    expect(pedidas).toEqual([]);
    expect(de(".vit-aviso").classList.contains("se-ve")).toBe(false);
    avisar(false);
    expect(de(".vit-sig").hasAttribute("aria-disabled")).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(pedidas).toHaveLength(2);
    de(".vit-sig").click();
    expect(elegir).toHaveBeenCalledWith("guajojo");
    v.desmontar();
    expect(dejar).toHaveBeenCalledTimes(1);
  });

  it("montada con un toque de Sellar ya en curso, arranca quieta", () => {
    const { de, elegir } = montar({ alSellar: (fn) => (fn(true), () => undefined) });
    expect(de(".vit-sig").getAttribute("aria-disabled")).toBe("true");
    de(".vit-sig").click();
    expect(elegir).not.toHaveBeenCalled();
  });

  it("en el stand la frase es la de quién sale en la ronda, con uno y con varios, como la tarjeta del stand", () => {
    let sorteo: { personas: number; premios: number; turnos: boolean; stand?: boolean } = { personas: 8, premios: 3, turnos: false, stand: true };
    const { de, v, poner } = montar({ sorteo: () => sorteo }, "sapo");
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcStandSapoMany));
    sorteo = { personas: 8, premios: 1, turnos: false, stand: true };
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcStandSapo));
    // La piñata tiene una estrella por cada uno que sale.
    sorteo = { personas: 8, premios: 3, turnos: false, stand: true };
    poner("pinata");
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcStandPinataMany));
    poner("trompo");
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcStandTrompoMany));
    // Fuera del stand, la de siempre.
    sorteo = { personas: 8, premios: 1, turnos: false };
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcTrompo));
  });

  it("la frase sigue al sorteo: el turno 1, varios premios juntos y un lugar si van de a uno", () => {
    let sorteo: { personas: number; premios: number; turnos: boolean; deAUno?: boolean } = { personas: 5, premios: 5, turnos: true };
    const { de, v, poner } = montar({ sorteo: () => sorteo }, "wheel");
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcWheelOrden));
    sorteo = { personas: 8, premios: 3, turnos: false };
    poner("sapo");
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcSapoMany));
    // Con los premios de a uno, el show juega un lugar por vez: la frase es la de un ganador, no la de todos juntos.
    sorteo = { personas: 8, premios: 3, turnos: false, deAUno: true };
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcSapo));
    poner("wheel");
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcWheel));
    // Cambia el sorteo y no el juego: la frase se repinta igual.
    sorteo = { personas: 8, premios: 1, turnos: false };
    v.refrescar();
    expect(de(".vit-actual .vit-frase").textContent).toBe(String(i18n.T.es.gcWheel));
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
    vi.useFakeTimers();
    const { de, caja } = montar();
    de(".vit-sig").click();
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(2);
    expect(caja.querySelectorAll(".vit-carta.vit-sale.vit-quitando")).toHaveLength(1);
    expect(de(".vit-actual").classList.contains("vit-entra")).toBe(true);
    expect(de(".vit-actual").dataset.dir).toBe("sig");
    expect(de(".vit-actual .vit-chispas")).not.toBeNull();
    de(".vit-sig").click();
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(3);
    de(".vit-sig").click();
    // La que se iba termina su fundido y la nueva sale: quedan cuatro un instante, sin sacar ninguna en seco.
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(4);
    expect(caja.querySelectorAll(".vit-carta.vit-apura")).toHaveLength(2);
    de(".vit-ant").click();
    expect(de(".vit-actual").dataset.dir).toBe("ant");
  });

  it("con tres toques seguidos, la carta que se apagaba termina su fundido y no desaparece en seco", () => {
    vi.useFakeTimers();
    const { de, caja } = montar();
    de(".vit-sig").click();
    de(".vit-sig").click();
    const apurandose = caja.querySelector<HTMLElement>('.vit-carta[data-juego="race"].vit-apura');
    expect(apurandose).not.toBeNull();
    de(".vit-sig").click();
    // Sigue en la escena, con su fundido, hasta que pasa su tiempo.
    expect(apurandose?.isConnected).toBe(true);
    expect(caja.querySelectorAll(".vit-apura")).toHaveLength(2);
    vi.advanceTimersByTime(pieza.APURA_MS - 1);
    expect(apurandose?.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(apurandose?.isConnected).toBe(false);
  });

  it("en una ráfaga de toques, cada toque deja a lo sumo la actual, la que sale y las que se apuran dentro de su fundido", () => {
    vi.useFakeTimers();
    // Un toque por cuadro, uno cada 40 ms y uno por décima de segundo: más rápido que cualquier dedo, y uno más calmo.
    for (const paso of [16, 40, 100]) {
      const { de, caja, v } = montar();
      /** Cuándo empezó a apurarse cada carta: desde el segundo toque, cada toque apura a la que se estaba yendo. */
      const apuradas: number[] = [];
      for (let i = 0; i < 15; i++) {
        if (i > 0) vi.advanceTimersByTime(paso);
        const ahora = i * paso;
        de(".vit-sig").click();
        if (i > 0) apuradas.push(ahora);
        const enSuFundido = apuradas.filter((desde) => ahora - desde < pieza.APURA_MS).length;
        const donde = `cada ${paso} ms, toque ${i + 1}`;
        expect(caja.querySelectorAll(".vit-actual"), donde).toHaveLength(1);
        expect(caja.querySelectorAll(".vit-quitando:not(.vit-apura)").length, donde).toBeLessThanOrEqual(1);
        expect(caja.querySelectorAll(".vit-apura").length, donde).toBeLessThanOrEqual(enSuFundido);
        expect(caja.querySelectorAll(".vit-carta").length, donde).toBeLessThanOrEqual(2 + enSuFundido);
        // Por rápido que se toque, nunca más que las que entran en lo que dura un fundido.
        expect(caja.querySelectorAll(".vit-carta").length, donde).toBeLessThanOrEqual(2 + Math.ceil(pieza.APURA_MS / paso));
      }
      v.desmontar();
    }
  });

  it("una ráfaga larga de toques deja solo la carta actual al pasar el tiempo, y al desmontar no queda ninguna ni relojes", () => {
    vi.useFakeTimers();
    const { de, caja, v } = montar();
    for (let i = 0; i < 15; i++) de(".vit-sig").click();
    vi.advanceTimersByTime(1000);
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(1);
    expect(caja.querySelectorAll(".vit-apura")).toHaveLength(0);
    for (let i = 0; i < 15; i++) de(".vit-sig").click();
    v.desmontar();
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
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

  it("un toque mientras el nombre todavía cae: el nombre, la frase y el brillo se van con la carta desde donde iban", () => {
    const { de } = montar();
    de(".vit-sig").click();
    const entraba = de(".vit-actual");
    // jsdom no anima: se finge que el nombre, la frase y el brillo siguen en su animación de entrada.
    const partes = [".vit-nombre", ".vit-frase", ".vit-brillo"].map((sel) => entraba.querySelector(sel) as HTMLElement);
    for (const el of partes) Object.assign(el, { getAnimations: () => [{ playState: "running" }] });
    de(".vit-sig").click();
    for (const el of partes) {
      expect(el.style.animation, el.className).toBe("none");
      expect(el.style.opacity, el.className).not.toBe("");
    }
  });

  it("una carta que ya terminó de entrar no congela nada al irse: el nombre queda como estaba y el brillo apagado", () => {
    const { de } = montar();
    de(".vit-sig").click();
    const quieta = de(".vit-actual");
    const partes = [".vit-nombre", ".vit-frase", ".vit-brillo"].map((sel) => quieta.querySelector(sel) as HTMLElement);
    for (const el of partes) Object.assign(el, { getAnimations: () => [{ playState: "finished" }] });
    de(".vit-sig").click();
    for (const el of partes) expect(el.style.animation, el.className).toBe("");
  });

  it("la hoja anima la salida desde donde estaba la carta, y la que se apura con un fundido corto", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8");
    for (const nombre of ["vit-sale-izq", "vit-sale-der", "vit-apura"]) {
      expect(css, nombre).toContain(`@keyframes ${nombre} { from { opacity: var(--vit-desde-o, 1); transform: var(--vit-desde-t, none); }`);
    }
    expect(css).toMatch(/\.vitrina \.vit-apura \{ animation: vit-apura \d+ms/);
  });

  it("la hoja deja ampliar con dos dedos, no achica la escena hasta cortar el nombre, con tope de renglones y foco por fuera", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.vitrina \.vit-escenario \{[^}]*touch-action: pan-y pinch-zoom;/);
    expect(css).toMatch(/#sec-participants \.ficha-escena\.vitrina \{ min-height: 180px; \}/);
    expect(css).toMatch(/\.vitrina \.vit-frase \{[^}]*-webkit-line-clamp: 4;/);
    expect(css).toMatch(/\.vitrina:focus-visible \{ outline: 3px solid var\(--ink\); outline-offset: 3px; \}/);
  });

  it("la frase entera se lee: el pie va de lado a lado debajo de las flechas y solo se acorta en una escena baja", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Todo el contenido de la vitrina va encima, así que medirla por su caja no cambia su tamaño.
    expect(css).toMatch(/\.vitrina \{[^}]*container-type: size;/);
    expect(css).toMatch(/\.vitrina \.vit-pie \{[^}]*left: 14px; right: 14px;/);
    // Según el alto, los renglones de la frase y el piso de las flechas (100% menos tantos px), con los de la hoja.
    const base = /\.vitrina \.vit-flecha \{[^}]*top: min\(50% - 40px, 100% - (\d+)px\);/.exec(css);
    const tramos = [{ max: Infinity, renglones: 4, piso: Number(base?.[1]) }];
    for (const m of css.matchAll(/@container \(max-height: (\d+)px\) \{\s*\.vitrina \.vit-frase \{[^}]*-webkit-line-clamp: (\d+);[^}]*\}\s*\.vitrina \.vit-flecha \{ top: min\(50% - 40px, 100% - (\d+)px\); \}/g)) {
      tramos.push({ max: Number(m[1]), renglones: Number(m[2]), piso: Number(m[3]) });
    }
    expect(tramos.length).toBe(4);
    // Los tramos van después de la regla de las flechas: con la misma fuerza, gana la que viene después.
    expect(css.indexOf("@container")).toBeGreaterThan(css.search(/\.vitrina \.vit-flecha \{ position/));
    const tramo = (alto: number) => tramos.filter((t) => alto <= t.max).sort((a, b) => a.max - b.max)[0];
    // La escena va de 180 px (su mínimo) a 440 (en Turnos).
    for (const alto of [180, 195, 209, 210, 230, 249, 250, 270, 295, 329, 330, 440]) {
      const t = tramo(alto);
      if (!t) throw new Error(`sin tramo para ${alto}`);
      const arribaDeLaFlecha = Math.min(alto / 2 - 40, alto - t.piso);
      // El pie: 46 px de los puntitos, el nombre (26 por 1,1 y 4 de margen) y cada renglón de la frase (15 px por 1,25).
      const arribaDelPie = alto - 46 - 33 - t.renglones * 18.75;
      expect(arribaDeLaFlecha + 50, `alto ${alto}`).toBeLessThanOrEqual(arribaDelPie);
      // Y la flecha no se sale por arriba.
      expect(arribaDeLaFlecha, `alto ${alto}`).toBeGreaterThanOrEqual(8);
      // Siempre al menos dos renglones desde una escena de 210 px, y tres en la de una compu común.
      if (alto >= 210) expect(t.renglones, `alto ${alto}`).toBeGreaterThanOrEqual(2);
      if (alto >= 250) expect(t.renglones, `alto ${alto}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("la carta que se fue sale del todo al rato, y nadie espera para seguir", () => {
    vi.useFakeTimers();
    const { de, caja } = montar();
    de(".vit-sig").click();
    vi.advanceTimersByTime(500);
    expect(caja.querySelectorAll(".vit-carta")).toHaveLength(1);
  });

  it("la portada se detiene con la pestaña escondida o fuera de la vista, no por perder el foco", () => {
    let oculta = false;
    Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (oculta ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => oculta });
    const avisos: Array<(e: IntersectionObserverEntry[]) => void> = [];
    const desconectar = vi.fn();
    class ObservadorFalso {
      constructor(avisar: (e: IntersectionObserverEntry[]) => void) {
        avisos.push(avisar);
      }
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = desconectar;
      takeRecords = (): IntersectionObserverEntry[] => [];
    }
    vi.stubGlobal("IntersectionObserver", ObservadorFalso);
    try {
      const { caja, v } = montar();
      // Sin foco pero a la vista: sigue animándose.
      window.dispatchEvent(new Event("blur"));
      expect(caja.classList.contains("vit-pausa")).toBe(false);
      const aLaVista = (dentro: boolean): void => {
        avisos[avisos.length - 1]?.([{ isIntersecting: dentro } as IntersectionObserverEntry]);
      };
      aLaVista(false);
      expect(caja.classList.contains("vit-pausa")).toBe(true);
      aLaVista(true);
      expect(caja.classList.contains("vit-pausa")).toBe(false);
      oculta = true;
      document.dispatchEvent(new Event("visibilitychange"));
      expect(caja.classList.contains("vit-pausa")).toBe(true);
      oculta = false;
      document.dispatchEvent(new Event("visibilitychange"));
      expect(caja.classList.contains("vit-pausa")).toBe(false);
      v.desmontar();
      expect(caja.classList.contains("vit-pausa")).toBe(false);
      expect(desconectar).toHaveBeenCalled();
    } finally {
      delete (document as { hasFocus?: unknown }).hasFocus;
      delete (document as { visibilityState?: unknown }).visibilityState;
      delete (document as { hidden?: unknown }).hidden;
    }
  });

  it("la hoja detiene la respiración y las chispas con la vitrina quieta, la página escondida, fuera de la vista y el show", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const hoja = bloques(css);
    const reglas = hoja.filter((b) => !b.cabeza.startsWith("@"));
    // Los selectores que pausan, todos juntos: no importa el orden ni si van en una regla o en varias.
    const pausan = new Set(
      reglas
        .filter((r) => declaraciones(r.cuerpo).some(([p, v]) => p === "animation-play-state" && v === "paused"))
        .flatMap((r) => r.cabeza.split(",").map((s) => s.trim().replace(/\s+/g, " "))),
    );
    expect([...pausan].sort()).toEqual(
      [
        ".vitrina.vit-quieta .vit-marco img",
        ".vitrina.vit-quieta .vit-chispas i",
        ".vitrina.vit-pausa .vit-marco img",
        ".vitrina.vit-pausa .vit-chispas i",
        ".vitrina.vit-viva .vit-marco img",
        "body[data-show] .vitrina .vit-marco img",
        "body[data-show] .vitrina .vit-chispas i",
      ].sort(),
    );
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.vitrina \.vit-marco img[^}]*animation:\s*none/);
    // La regla dura: la respiración de la portada y las chispas solo animan transform y opacity. Sus nombres salen de las
    // reglas de la portada y de las chispas, así que la prueba no queda mirando otra animación si se renombran.
    const keyframes = new Map(hoja.filter((b) => b.cabeza.startsWith("@keyframes")).map((b) => [b.cabeza.split(/\s+/)[1] ?? "", b.cuerpo]));
    const animacionDe = (selector: string): string => {
      const valor = reglas
        .filter((r) => r.cabeza.split(",").map((s) => s.trim()).includes(selector))
        .flatMap((r) => declaraciones(r.cuerpo))
        .find(([p]) => p === "animation")?.[1] ?? "";
      return valor.split(/\s+/).find((palabra) => keyframes.has(palabra)) ?? "";
    };
    for (const selector of [".vitrina .vit-marco img", ".vitrina .vit-chispas i"]) {
      const nombre = animacionDe(selector);
      expect(nombre, selector).not.toBe("");
      const propiedades = new Set(bloques(keyframes.get(nombre) ?? "").flatMap((paso) => declaraciones(paso.cuerpo).map(([p]) => p)));
      expect(propiedades.size, nombre).toBeGreaterThan(0);
      expect([...propiedades].filter((p) => p !== "transform" && p !== "opacity"), nombre).toEqual([]);
    }
    // Cada estado alcanza de verdad a la portada y a las chispas, y sin ninguno nada queda en pausa.
    const vit = document.createElement("div");
    vit.className = "vitrina";
    vit.innerHTML = '<figure class="vit-carta"><div class="vit-marco"><img alt=""></div><span class="vit-chispas"><i></i></span></figure>';
    document.body.append(vit);
    const partes = [vit.querySelector(".vit-marco img"), vit.querySelector(".vit-chispas i")].filter((e): e is Element => e !== null);
    const enPausa = (): boolean[] => partes.map((el) => [...pausan].some((s) => el.matches(s)));
    expect(enPausa()).toEqual([false, false]);
    const estados: Array<[string, () => void]> = [
      ["quieta", () => vit.classList.add("vit-quieta")],
      ["en pausa", () => vit.classList.add("vit-pausa")],
      ["en el show", () => void (document.body.dataset.show = "1")],
    ];
    for (const [estado, poner] of estados) {
      poner();
      expect(enPausa(), estado).toEqual([true, true]);
      vit.classList.remove("vit-quieta", "vit-pausa");
      delete document.body.dataset.show;
    }
    document.body.innerHTML = "";
  });

  it("con movimiento reducido, la sombra, la frase y el nombre tampoco se corren de a poco", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const hoja = bloques(css);
    const media = hoja.find((b) => b.cabeza === "@media (prefers-reduced-motion: reduce)")?.cuerpo ?? "";
    const selectores = (r: { cabeza: string }): string[] => r.cabeza.split(/,(?![^(]*\))/).map((s) => s.trim());
    // Cada regla que pone una transición tiene su mismo selector sin transición: con la misma fuerza, gana la que viene después.
    const conTransicion = hoja
      .filter((r) => !r.cabeza.startsWith("@") && declaraciones(r.cuerpo).some(([p]) => p === "transition"))
      .flatMap(selectores);
    const sin = new Set(bloques(media).filter((r) => declaraciones(r.cuerpo).some(([p, v]) => p === "transition" && v === "none")).flatMap(selectores));
    expect(conTransicion.length).toBeGreaterThan(5);
    expect(conTransicion.filter((s) => !sin.has(s))).toEqual([]);
  });

  it("con movimiento reducido, el 3D y lo que dice la vitrina aparecen sin transición", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const reducido = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducido).toMatch(/\.vitrina \.vit-vivo, \.vitrina \.vit-aviso \{ transition: none; \}/);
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

  it("mientras la página carga, al desmontar se saca la escucha de load", () => {
    Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
    const poner = vi.spyOn(window, "addEventListener");
    const quitar = vi.spyOn(window, "removeEventListener");
    try {
      const { v } = montar();
      const puesto = poner.mock.calls.find(([tipo]) => tipo === "load");
      expect(puesto).toBeDefined();
      v.desmontar();
      expect(quitar.mock.calls.some(([tipo, oyente]) => tipo === "load" && oyente === puesto?.[1])).toBe(true);
    } finally {
      delete (document as { readyState?: unknown }).readyState;
      poner.mockRestore();
      quitar.mockRestore();
    }
  });

  it("al repetir el adelanto o desmontar se cancela la espera de inactividad", () => {
    Object.defineProperty(document, "readyState", { value: "complete", configurable: true });
    let siguiente = 0;
    const programar = vi.fn(() => ++siguiente);
    const cancelar = vi.fn();
    vi.stubGlobal("requestIdleCallback", programar);
    vi.stubGlobal("cancelIdleCallback", cancelar);
    try {
      const { de, v } = montar({}, "wheel");
      expect(programar).toHaveBeenCalledTimes(1);
      const primero = programar.mock.results[0]?.value;
      de(".vit-sig").click();
      expect(cancelar).toHaveBeenCalledWith(primero);
      const segundo = programar.mock.results[1]?.value;
      v.desmontar();
      expect(cancelar).toHaveBeenCalledWith(segundo);
    } finally {
      delete (document as { readyState?: unknown }).readyState;
    }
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

  it("las miniaturas llevan la imagen chica de su juego, con la estrella en los recomendados, y Sorprendeme va al final", () => {
    const { caja } = montar({ recomendado: (g) => g === "race" || g === "sapo", entra: (g) => g !== "sapo" });
    const puntos = [...caja.querySelectorAll<HTMLButtonElement>(".vit-punto")];
    expect(puntos.map((b) => b.dataset.juego)).toEqual(JUEGOS);
    for (const b of puntos) {
      expect([...b.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual([`/juegos/portada/${b.dataset.juego}-360.webp`, `/juegos/portada/${b.dataset.juego}-360-light.webp`]);
      for (const i of b.querySelectorAll("img")) expect(i.alt).toBe("");
    }
    // Uno que no entra nunca lleva la estrella, aunque se lo recomiende.
    expect(puntos.filter((b) => b.classList.contains("recomendado")).map((b) => b.dataset.juego)).toEqual(["race"]);
    // Y la estrella también se oye: lo dicen el nombre de la miniatura y su ayuda.
    expect(puntos[0]?.getAttribute("aria-label")).toBe("Carrera de llamas, 1 de 7. Recomendado para esta lista");
    expect(ayuda(puntos[0] as HTMLElement).title).toBe("Carrera de llamas. Recomendado para esta lista");
    for (const b of puntos.slice(1)) expect(`${b.getAttribute("aria-label")} ${ayuda(b).title}`, b.dataset.juego).not.toContain("Recomendado");
    const ultimo = caja.querySelector(".vit-puntos")?.lastElementChild;
    expect(ultimo?.classList.contains("vit-sorpresa")).toBe(true);
    expect(ultimo?.getAttribute("aria-label")).toBe("Sorprendeme");
  });

  it("el juego apagado dice por qué en su ayuda, y al tocarlo se lee en la carta sin elegirlo", () => {
    const { caja, elegir, ahora } = montar({ entra: (g) => g !== "trompo", motivo: (g) => (g === "trompo" ? "Hasta 14" : null) });
    const trompo = caja.querySelector<HTMLButtonElement>('.vit-punto[data-juego="trompo"]') as HTMLButtonElement;
    expect(trompo.getAttribute("aria-label")).toBe("Trompo, 3 de 7. Hasta 14");
    // La ayuda del mouse no va en el botón: el lector la sumaría a su nombre y diría lo mismo dos veces.
    expect(ayuda(trompo).title).toBe("Trompo. Hasta 14");
    for (const b of caja.querySelectorAll<HTMLButtonElement>(".vit-punto")) {
      expect(b.hasAttribute("title")).toBe(false);
      expect(ayuda(b).getAttribute("aria-hidden")).toBe("true");
      expect(ayuda(b).title).not.toBe("");
    }
    const aviso = caja.querySelector(".vit-aviso") as HTMLElement;
    expect(aviso.classList.contains("se-ve")).toBe(false);
    trompo.click();
    expect(elegir).not.toHaveBeenCalled();
    expect(ahora()).toBe("race");
    expect(aviso.textContent).toBe("Trompo. Hasta 14");
    expect(aviso.classList.contains("se-ve")).toBe(true);
    expect(aviso.getAttribute("role")).toBe("status");
    // Al pasar a otro juego ya no hace falta.
    (caja.querySelector(".vit-sig") as HTMLButtonElement).click();
    expect(aviso.classList.contains("se-ve")).toBe(false);
  });

  it("repetir el mismo aviso se vuelve a oír: el texto cambia aunque se lea igual", () => {
    const { caja } = montar({ entra: (g) => g !== "trompo", motivo: (g) => (g === "trompo" ? "Hasta 14" : null) });
    const trompo = caja.querySelector<HTMLButtonElement>('.vit-punto[data-juego="trompo"]') as HTMLButtonElement;
    const aviso = caja.querySelector(".vit-aviso") as HTMLElement;
    const oidos: string[] = [];
    for (let i = 0; i < 3; i++) {
      trompo.click();
      oidos.push(aviso.textContent ?? "");
    }
    expect(oidos.map((s) => s.trim())).toEqual(Array(3).fill("Trompo. Hasta 14"));
    expect(oidos[1]).not.toBe(oidos[0]);
    expect(oidos[2]).not.toBe(oidos[1]);
  });

  it("al llegar a un apagado con el teclado, el motivo se oye una sola vez: lo dice la miniatura, y el aviso solo se ve", () => {
    const { caja } = montar({ entra: (g) => g !== "sapo", motivo: (g) => (g === "sapo" ? "Hasta 14" : null) });
    const aviso = caja.querySelector(".vit-aviso") as HTMLElement;
    const race = caja.querySelector('.vit-punto[data-juego="race"]') as HTMLElement;
    race.focus();
    tecla(race, "ArrowRight");
    const sapo = document.activeElement as HTMLElement;
    expect(sapo.getAttribute("aria-label")).toContain("Hasta 14");
    expect(aviso.classList.contains("se-ve")).toBe(true);
    expect(aviso.getAttribute("aria-live")).toBe("off");
    // Al tocarlo sí se dice.
    sapo.click();
    expect(aviso.getAttribute("aria-live")).toBe("polite");
  });

  it("mientras se lee un aviso no se ve ningún nombre de la lista, y después vuelven todos", () => {
    vi.useFakeTimers();
    const { v, caja } = montar();
    v.decir("Con esta lista ya no va Trompo. Queda Piñata.");
    expect(caja.classList.contains("vit-avisando")).toBe(true);
    vi.advanceTimersByTime(pieza.AVISO_MS + 1);
    expect(caja.classList.contains("vit-avisando")).toBe(false);
    v.decir("Con esta lista ya no va Trompo. Queda Piñata.");
    v.desmontar();
    expect(caja.classList.contains("vit-avisando")).toBe(false);
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8");
    expect(css).toMatch(/\.vitrina\.vit-avisando \.vit-nombres \{ opacity: 0; \}/);
  });

  it("cada miniatura es un blanco de 44 px que no se achica: si no entran todas, la fila se corre y muestra la del juego elegido", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const de44 = new Map(declaraciones(bloques(css).find((r) => r.cabeza === ".vitrina :is(.vit-punto, .vit-sorpresa)")?.cuerpo ?? ""));
    expect([de44.get("flex"), de44.get("min-width"), de44.get("min-height")]).toEqual(["0 0 44px", "44px", "44px"]);
    const deLaFila = new Map(declaraciones(bloques(css).find((r) => r.cabeza === ".vitrina .vit-puntos")?.cuerpo ?? ""));
    expect(deLaFila.get("overflow-x")).toBe("auto");
    // Una carta de 300 px: entran seis miniaturas y un pedazo.
    const { caja, v, poner } = montar();
    const fila = caja.querySelector(".vit-puntos") as HTMLElement;
    Object.defineProperty(fila, "clientWidth", { value: 300 });
    [...fila.children].forEach((b, i) => {
      Object.defineProperty(b, "offsetLeft", { value: i * 44 });
      Object.defineProperty(b, "offsetWidth", { value: 44 });
    });
    poner("toborochi");
    v.refrescar();
    expect(fila.scrollLeft).toBe(7 * 44 - 300);
    // Una que ya se ve entera no mueve la fila debajo del dedo.
    poner("pinata");
    v.refrescar();
    expect(fila.scrollLeft).toBe(7 * 44 - 300);
    poner("race");
    v.refrescar();
    expect(fila.scrollLeft).toBe(0);
  });

  it("la frase de cómo se gana vuelve con el teclado en cualquier botón de la vitrina, no solo en la caja", () => {
    const css = readFileSync(join(process.cwd(), "src/ui/vitrina/vitrina.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const reglas = bloques(css).filter((r) => r.cabeza.startsWith(".vitrina.vit-despejada"));
    expect(reglas).toHaveLength(3);
    for (const r of reglas) expect(r.cabeza).toContain(".vit-despejada:not(:hover, :focus-visible, :has(:focus-visible))");
  });

  it("lo que dice la vitrina se va solo", () => {
    vi.useFakeTimers();
    const { v, caja } = montar();
    v.decir("Con esta lista ya no va Trompo. Queda Piñata.");
    const aviso = caja.querySelector(".vit-aviso") as HTMLElement;
    expect(aviso.classList.contains("se-ve")).toBe(true);
    vi.advanceTimersByTime(pieza.AVISO_MS + 1);
    expect(aviso.classList.contains("se-ve")).toBe(false);
  });

  it("Sorprendeme elige uno de los que entran, distinto del que está, sin azar, y no hace nada con la vitrina quieta", () => {
    const random = vi.spyOn(Math, "random");
    let quieta = false;
    const { caja, ahora, elegir } = montar({ entra: (g) => g !== "sapo" && g !== "wheel", bloqueada: () => quieta });
    const sorpresa = caja.querySelector(".vit-sorpresa") as HTMLButtonElement;
    const hora = vi.spyOn(performance, "now");
    const vistos = new Set<string>();
    for (let i = 0; i < 40; i++) {
      hora.mockReturnValue(1000 + i * 7.3);
      const antes = ahora();
      sorpresa.click();
      expect(ahora()).not.toBe(antes);
      vistos.add(ahora());
    }
    hora.mockRestore();
    expect([...vistos].sort()).toEqual(["guajojo", "pinata", "race", "toborochi", "trompo"]);
    quieta = true;
    elegir.mockClear();
    sorpresa.click();
    expect(elegir).not.toHaveBeenCalled();
    expect(sorpresa.getAttribute("aria-disabled")).toBe("true");
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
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
