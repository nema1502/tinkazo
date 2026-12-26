// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../../games/engine", async (de) => ({ ...(await de<object>()), preloadGame: vi.fn(), precargarConLista: vi.fn() }));

import { preloadGame } from "../../games/engine";
import { T } from "../../i18n";
import { app, currentPace, segundosDelShow, type Beacon } from "../../state";
import { enMinutos } from "../en-minutos";
import { empezarLosPremios, juegoDelPremio, olvidarJuegosDeLosPremios, ponerJuegoDelPremio } from "../juego-por-premio";
import { lugarDelProximoShow, numeroDelPremio } from "../orden-de-premios";
import { escucharTeclasDePresentacion } from "../teclas-de-presentacion";
import { disponer, esRetrato, type Disposicion } from "./disposicion";
import { pantallaDelShow, type ShowQueEmpieza } from "./enganche";
import { SIN_LEER_MS, enGrupos, huecoPara } from "./que-sigue";
import { montarElShow } from "./show";
import { bajarLoDeVarios } from "./varios";

await bajarLoDeVarios();

/** El juego del premio que sigue, con quien ganó a la vista: se cambia ahí mismo, y si nadie lo toca nada cambia. */
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna", "Eva Nina", "Franco Paz"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const carta = (): HTMLButtonElement | null => document.querySelector(".sg .cj-carta");
const tira = (): HTMLElement | null => document.querySelector(".sg .cj-tira");
const op = (g: string): HTMLButtonElement | null => document.querySelector(`.cj-tira [data-juego="${g}"]`);
const fila = (): string[] => [...document.querySelectorAll(".sg-fila li")].map((li) => li.textContent ?? "");
/** Un toque con el dedo o el mouse: cuenta uno. */
const tocar = (el: Element | null): void => void el?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
const tecla = (key: string): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
};
const elQueSigue = (): string => juegoDelPremio("Termo", { quedan: 5, todos: 6 });

function pagina(): void {
  document.body.innerHTML = `<div id="stadium"></div><div id="winner-box">
    <section id="again-row"><div class="row" id="again-acciones"><button class="primary" id="btn-again-sin">Siguiente: Termo</button><button class="ghost" id="btn-proof" style="display:none">Compartir</button></div></section>
    <details id="mas-resultado"><summary>Más</summary><div class="row"></div></details><button id="btn-otro-juego">Otro juego</button></div>`;
  document.body.dataset.mundo = "1";
}
/** Salieron `vistos` de los tres premios, y la sala mira a quien ganó el último. */
let losQueFaltan = vi.fn();
function ganaron(vistos: number, premio = TRES, nombres = NOMBRES): void {
  app.frozen = { names: nombres, listHash: "ab", ts: 0, at: "-", prize: premio, round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1, 3, 4], revelados: vistos } as typeof app.drawn;
  const orden = premio === TRES ? [2, 1, 0] : [0, 1, 2], recien = orden[vistos - 1] as number;
  const s: ShowQueEmpieza = { nombres, ganadores: [[1, 3, 4][recien] as number], premio, lugar: recien + 1, vistos: orden.slice(0, vistos - 1), total: 3, turnos: false, stand: false };
  pantallaDelShow()?.resultado(s, { enlace: Promise.resolve(""), corto: false, volverA: $("btn-again-sin") as HTMLButtonElement, vistos: orden.slice(0, vistos), recien, noEsta: null, losQueFaltan: vistos < 2 ? losQueFaltan : null });
}

beforeEach(() => {
  pagina();
  sessionStorage.clear();
  olvidarJuegosDeLosPremios();
  app.game = "race";
  empezarLosPremios(TRES, 3, NOMBRES.length);
  losQueFaltan = vi.fn();
  vi.mocked(preloadGame).mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  montarElShow();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  vi.restoreAllMocks();
  vi.useRealTimers();
  app.frozen = null;
  app.drawn = null;
});

describe("la carta del juego que sigue", () => {
  it("está al lado de Siguiente sin tocar nada, dice el juego y no pregunta", () => {
    ganaron(1);
    expect(carta()?.textContent).toBe("Carrera de llamasCambiar");
    expect(carta()?.querySelector("b > small")?.textContent).toBe("Cambiar");
    expect(carta()?.getAttribute("aria-label")).toBe("Se juega con Carrera de llamas. Cambiar de juego");
    expect(carta()?.querySelector("img")?.getAttribute("src")).toBe("/juegos/carta/race.webp");
    expect($("again-acciones").nextElementSibling).toBe(carta());
    expect(tira()).toBeNull();
    expect(document.activeElement).not.toBe(carta());
    // La única acción principal sigue siendo Siguiente.
    expect(document.querySelectorAll(".sg button.primary:not([style*='none'])")).toHaveLength(1);
  });

  it("un toque abre la tira, otro elige: vale para el que sigue, se baja ya, y el foco queda en Siguiente", () => {
    ganaron(1);
    tocar(carta());
    expect(carta()?.getAttribute("aria-expanded")).toBe("true");
    expect(op("race")?.getAttribute("aria-pressed")).toBe("true");
    tocar(op("sapo"));
    expect(tira()).toBeNull();
    expect(carta()?.textContent).toBe("SapoCambiar");
    expect(elQueSigue()).toBe("sapo");
    expect(preloadGame).toHaveBeenCalledWith("sapo", 6, 3);
    expect(document.activeElement).toBe($("btn-again-sin"));
    // Lo que se ve es de quien ganó: el juego de la página cambia recién en Siguiente.
    expect(app.game).toBe("race");
  });

  it("tocar afuera, Escape o la carta la cierran sin cambiar, y la escena queda", () => {
    ganaron(1);
    tocar(carta());
    tocar(document.querySelector(".sg-lienzo"));
    expect(tira()).toBeNull();
    tocar(carta());
    tecla("Escape");
    expect(tira()).toBeNull();
    expect(document.querySelector(".sg")).not.toBeNull();
    tocar(carta());
    tocar(carta());
    expect(tira()).toBeNull();
    expect(elQueSigue()).toBe("race");
    // El Escape que sigue ya es de la escena.
    tecla("Escape");
    expect(document.querySelector(".sg")).toBeNull();
  });

  it("si Escape sacó la pantalla completa con la tira abierta, se cierra la tira y no la escena", () => {
    let completa: Element | null = document.body;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => completa });
    ganaron(1);
    tocar(carta());
    completa = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(tira()).toBeNull();
    expect(document.querySelector(".sg")).not.toBeNull();
    Reflect.deleteProperty(document, "fullscreenElement");
  });

  it("Sorprendeme deja elegido otro en el toque, y el paseo termina en ese", async () => {
    vi.useFakeTimers();
    ganaron(1);
    tocar(carta());
    tocar(document.querySelector(".cj-azar"));
    const g = elQueSigue();
    expect(g).not.toBe("race");
    expect(tira()?.querySelectorAll(".cj-pasa")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(tira()).toBeNull();
    expect(carta()?.dataset.juego).toBe(g);
  });

  it("en medio del paseo, Siguiente ya sale con el elegido y no queda nada andando", async () => {
    vi.useFakeTimers();
    ganaron(1);
    tocar(carta());
    tocar(document.querySelector(".cj-azar"));
    const g = elQueSigue();
    tocar($("btn-again-sin"));
    expect(tira()).toBeNull();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(elQueSigue()).toBe(g);
  });

  it("solo se ofrecen los que van con la gente que queda", () => {
    ganaron(1, TRES, Array.from({ length: 30 }, (_, i) => `Persona ${i}`));
    tocar(carta());
    expect(op("trompo")).toBeNull();
    expect(op("sapo")).not.toBeNull();
  });

  it("con el último premio a la vista, o si gana sola la persona que queda, no hay carta", () => {
    ganaron(3);
    expect(carta()).toBeNull();
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    pagina();
    ganaron(2, TRES, ["Ana", "Beto", "Carla"]);
    expect(carta()).toBeNull();
  });

  it("si el premio ya tenía su juego, muestra ese", () => {
    ponerJuegoDelPremio("Termo", "guajojo");
    ganaron(1);
    expect(carta()?.textContent).toBe("GuajojóCambiar");
  });

  it("al cerrar la escena la página queda como estaba", () => {
    const antes = document.body.innerHTML;
    ganaron(1);
    tocar(carta());
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    expect(document.body.innerHTML).toBe(antes);
  });
});

describe("el número del premio que sigue", () => {
  const boton = (): string => $("btn-again-sin").textContent ?? "";
  /** Lo que dice la tarjeta del juego que se abre al tocar Siguiente. */
  const tarjeta = (vistos: number, premio: string): string => {
    const lugar = lugarDelProximoShow(3, vistos, premio) as number;
    return T.es.premioDeTotal(numeroDelPremio(app.frozen, vistos + 1, lugar + 1), 3);
  };

  it("es el mismo en el botón y en la tarjeta: con premios distintos cuenta el orden en que salen, y el mayor es el último", () => {
    ganaron(1);
    expect(boton()).toContain("2 de 3");
    expect(tarjeta(1, TRES)).toBe("Premio 2 de 3");
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    pagina();
    ganaron(2);
    expect(boton()).toContain("3 de 3");
    expect(tarjeta(2, TRES)).toBe("Premio 3 de 3");
  });

  it("con premios iguales sube, y también coincide", () => {
    ganaron(1, "Termo");
    expect(boton()).toContain("2 de 3");
    expect(tarjeta(1, "Termo")).toBe("Premio 2 de 3");
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    pagina();
    ganaron(2, "Termo");
    expect(boton()).toContain("3 de 3");
    expect(tarjeta(2, "Termo")).toBe("Premio 3 de 3");
  });
});

describe("con el teclado y con el control de presentación", () => {
  it("las flechas pasan de juego solo con el foco en la carta, y Enter abre la tira en el de ahora", () => {
    ganaron(1);
    carta()?.focus();
    expect(tecla("ArrowRight").defaultPrevented).toBe(true);
    expect(elQueSigue()).toBe("sapo");
    expect(document.activeElement).toBe(carta());
    // Enter llega como un toque que no cuenta ninguno.
    carta()?.click();
    expect(document.activeElement).toBe(op("sapo"));
    tecla("ArrowRight");
    expect(document.activeElement).toBe(op("trompo"));
    (document.activeElement as HTMLElement).click();
    expect(elQueSigue()).toBe("trompo");
    expect(document.activeElement).toBe(carta());
    expect(document.querySelector(".sg > [aria-live]")?.textContent).toBe("Ahora con Trompo");
  });

  it("después de cambiarlo con el mouse, el control sigue apretando Siguiente", async () => {
    const reloj = { t: 0 }, quitar = escucharTeclasDePresentacion({ ahora: () => reloj.t }), siguiente = vi.fn();
    ganaron(1);
    const b = $("btn-again-sin");
    b.addEventListener("click", siguiente);
    b.getBoundingClientRect = () => ({ x: 9, y: 9, top: 9, left: 9, width: 200, height: 50, bottom: 59, right: 209, toJSON: () => ({}) });
    tocar(carta());
    tocar(op("sapo"));
    await new Promise((r) => setTimeout(r, 0));
    reloj.t = 5_000;
    tecla("ArrowRight");
    expect(siguiente).toHaveBeenCalledTimes(1);
    expect(elQueSigue()).toBe("sapo");
    // Y también con la tira abierta con el mouse.
    await new Promise((r) => setTimeout(r, 0));
    tocar(carta());
    await new Promise((r) => setTimeout(r, 0));
    reloj.t = 20_000;
    tecla("ArrowRight");
    expect(siguiente).toHaveBeenCalledTimes(2);
    quitar();
  });
});

describe("el lugar para la tira", () => {
  const medir = (texto: string, px: number): number => texto.length * px * 0.55;
  /** Las pantallas de la guía, con el alto que ocupa la tira en cada una. */
  const PANTALLAS = [[1366, 768, 147], [1920, 1080, 191], [390, 844, 223], [360, 640, 213], [320, 568, 119], [844, 390, 106], [683, 384, 114], [820, 1180, 321]] as const;

  it("la placa con el nombre termina arriba de la tira, y a quien ganó le queda lugar, en todas las pantallas", () => {
    for (const [W, H, tira] of PANTALLAS) for (const nombre of ["Eva Nina", "Maximiliano Alejandro Fernández de Córdoba"]) {
      const con = (hueco: number): Disposicion => disponer({ nombre, conQr: false, retrato: esRetrato(W, H) }, W, H - hueco, medir);
      const pie = (hueco: number): number => con(hueco).placa.y + con(hueco).placa.h + con(hueco).canto;
      const arriba = con(0).botones.y - 12 - tira, d = con(huecoPara(arriba, pie)), caso = `${W}x${H} ${nombre}`;
      expect(d.placa.y + d.placa.h + d.canto, caso).toBeLessThanOrEqual(arriba - 16);
      expect(d.tarima.h, caso).toBeGreaterThan(H * 0.13);
      expect(d.retrato, caso).toBe(esRetrato(W, H));
    }
  });

  it("si ya entra, la escena no se mueve", () => {
    expect(huecoPara(700, () => 600)).toBe(0);
  });

  it("la línea del guardado va arriba de la tira y no debajo, y al cerrarla vuelve a su lugar", () => {
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("cj-tira") ? -235 : this.classList.contains("sg-abajo") ? 600 : 0;
    });
    ganaron(2);
    const corre = (): string | undefined => document.querySelector<HTMLElement>(".sg")?.style.getPropertyValue("--sg-encima");
    expect(corre()).toBe("");
    tocar(carta());
    expect(tira()).not.toBeNull();
    expect(corre()).toBe("235px");
    tocar(carta());
    expect(tira()).toBeNull();
    expect(corre()).toBe("");
  });
});

describe("los premios que quedan", () => {
  it("van en el orden en que se van a ver, con el que sigue marcado, y no se tocan", () => {
    ganaron(1);
    expect(fila()).toEqual(["Sigue Termo", "Bici"]);
    expect(document.querySelector(".sg-fila .sg-va svg")).not.toBeNull();
    expect(document.querySelector(".sg-fila")?.getAttribute("aria-label")).toBe("Premios que quedan");
    expect(document.querySelector(".sg-fila button, .sg-fila [tabindex]")).toBeNull();
    for (const falta of ["Beto", "Diego"]) expect(document.querySelector(".sg")?.textContent).not.toContain(falta);
  });

  it("con uno solo no se repite: ya lo dibuja Siguiente", () => {
    ganaron(2);
    expect(carta()).not.toBeNull();
    expect(document.querySelector(".sg-fila")).toBeNull();
  });

  it("los iguales van juntos con cuántos son", () => {
    expect(enGrupos(["Termo", "Termo", "Bici"])).toEqual([{ premio: "Termo", n: 2 }, { premio: "Bici", n: 1 }]);
    ganaron(1, "Termo");
    expect(fila()).toEqual(["Sigue Termo x2x2"]);
  });
});

describe("los que faltan, en un solo juego (#809)", () => {
  const juntos = (): HTMLButtonElement | null => document.querySelector(".sg .sg-juntos");

  const anuncio = (): string | null | undefined => document.querySelector(".sg > [aria-live]")?.textContent;
  const palabras = (): string | null | undefined => juntos()?.querySelector("span")?.textContent;

  it("con dos o más por mostrar hay un botón que los saca juntos con un segundo toque, sin quitarle el lugar a Siguiente", () => {
    vi.useFakeTimers();
    ganaron(1);
    expect(juntos()?.textContent).toMatch(/^Los 2 que faltan, en un solo juego \d+ s$/);
    expect(document.querySelectorAll(".sg button.primary:not([style*='none'])")).toHaveLength(1);
    let momento = "";
    document.addEventListener("tinkazo:show", (e) => (momento = (e as CustomEvent<{ momento: string }>).detail.momento), { once: true });
    juntos()?.click();
    expect(losQueFaltan).not.toHaveBeenCalled();
    expect(momento).toBe("");
    vi.advanceTimersByTime(SIN_LEER_MS);
    juntos()?.click();
    expect(losQueFaltan).toHaveBeenCalledTimes(1);
    expect(momento).toBe("sigue");
    // La escena queda hasta que la tapa el juego que viene.
    expect(document.querySelector(".sg")).not.toBeNull();
  });

  it("un toque de más no los saca: el botón pide otro, lo dice en voz alta, y espera sin apuro", () => {
    vi.useFakeTimers();
    ganaron(1);
    juntos()?.focus();
    juntos()?.click();
    expect(palabras()).toBe("Tocá otra vez y salen los 2 juntos");
    expect(anuncio()).toBe("Tocá otra vez y salen los 2 juntos");
    // Es el mismo botón, con el foco donde estaba: ninguna ventana.
    expect(document.activeElement).toBe(juntos());
    expect(document.querySelector("dialog[open]")).toBeNull();
    // Dos toques nerviosos son uno, y Enter apretado de más tampoco cuenta.
    juntos()?.click();
    const pegada = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    juntos()?.dispatchEvent(pegada);
    expect(pegada.defaultPrevented).toBe(true);
    expect(losQueFaltan).not.toHaveBeenCalled();
    // Quien lee despacio o usa un lector de pantalla llega igual: no vence solo.
    vi.advanceTimersByTime(60_000);
    expect(palabras()).toBe("Tocá otra vez y salen los 2 juntos");
    juntos()?.click();
    expect(losQueFaltan).toHaveBeenCalledTimes(1);
  });

  it("golpear el botón no confirma nada, sean los toques que sean: hace falta parar", () => {
    vi.useFakeTimers();
    ganaron(1);
    for (let i = 0; i < 12; i++) {
      juntos()?.click();
      vi.advanceTimersByTime(SIN_LEER_MS - 100);
    }
    expect(losQueFaltan).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    juntos()?.click();
    expect(losQueFaltan).toHaveBeenCalledTimes(1);
    // Un doble clic lento, el más lento que cuenta como uno solo, dura medio segundo.
    expect(SIN_LEER_MS).toBeGreaterThan(500);
  });

  it("al ir a otra cosa se olvida: el foco que se va, un toque en otro lado, o Escape, que no cierra la escena", () => {
    vi.useFakeTimers();
    ganaron(1);
    const otraCosa = [() => $("btn-again-sin").focus(), () => tocar(document.querySelector(".sg-lienzo")), () => void tecla("Escape")];
    for (const ir of otraCosa) {
      juntos()?.focus();
      juntos()?.click();
      expect(anuncio()).toBe("Tocá otra vez y salen los 2 juntos");
      ir();
      expect(palabras()).toBe("Los 2 que faltan, en un solo juego");
      // Vacío, así la próxima vez se vuelve a leer.
      expect(anuncio()).toBe("");
      vi.advanceTimersByTime(SIN_LEER_MS);
    }
    expect(losQueFaltan).not.toHaveBeenCalled();
    expect(document.querySelector(".sg")).not.toBeNull();
    // El Escape que sigue ya es de la escena.
    tecla("Escape");
    expect(document.querySelector(".sg")).toBeNull();
  });

  it("si lo que pierde el foco es la ventana entera, el botón sigue esperando", () => {
    vi.useFakeTimers();
    ganaron(1);
    juntos()?.focus();
    juntos()?.click();
    juntos()?.dispatchEvent(new FocusEvent("blur"));
    expect(palabras()).toBe("Tocá otra vez y salen los 2 juntos");
  });

  it("si en el medio se abre la tira de juegos, el segundo toque se olvida", () => {
    vi.useFakeTimers();
    ganaron(1);
    juntos()?.click();
    tocar(carta());
    tocar(op("wheel"));
    expect(palabras()).toBe("Los 2 que faltan, en un solo juego");
    vi.advanceTimersByTime(SIN_LEER_MS);
    juntos()?.click();
    expect(losQueFaltan).not.toHaveBeenCalled();
  });

  it("dice lo que dura de verdad, con la gente que queda, y cambia con el juego", () => {
    ganaron(1);
    const dura = (): string | null | undefined => juntos()?.querySelector("small")?.textContent;
    expect(dura()).toBe(enMinutos(segundosDelShow(currentPace(), "race", 5, 2)));
    tocar(carta());
    tocar(op("wheel"));
    const conRuleta = enMinutos(segundosDelShow(currentPace(), "wheel", 5, 2));
    expect(conRuleta).not.toBe(enMinutos(segundosDelShow(currentPace(), "race", 5, 2)));
    expect(dura()).toBe(conRuleta);
  });

  it("con uno solo por mostrar no está: ese es Siguiente", () => {
    ganaron(2);
    expect(juntos()).toBeNull();
    expect(carta()).not.toBeNull();
  });
});
