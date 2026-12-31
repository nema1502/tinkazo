// @vitest-environment jsdom
/**
 * Quién ganó, en el celular de una campaña, se vive: la espera con la gente, el 3, 2, 1 y recién ahí se dice. Una vez por celular,
 * también para quien abre la campaña cuando ya terminó, y sin que nadie quede más lejos de su premio.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../idioma";
import { ANTES_DEL_TRES_MS, CADA_NUMERO_MS } from "../momento/tres-dos-uno";
import type { DepsDelCelular } from "./celular";
import { AHORA, CUENTA, OTRA_CUENTA, SESION, pasar, prepararCelular, propio, publico, type Mundo } from "./celular-falso";
import * as despues from "./despues";
import { guardarMemoria, leerMemoria, SIN_CUENTA, type MemoriaDeCampana } from "./memoria";
import * as momento from "./momento";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { TEXTOS_CAMPANA } from "./textos";

const SALA = "evento-ejemplo", es = TEXTOS_CAMPANA.es as Record<string, string>;
const COMPROBANTE = "/verificar.html?demo=1";
const TODO_MS = ANTES_DEL_TRES_MS + 3 * CADA_NUMERO_MS;

function almacen(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (k) => datos.get(k) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (k) => void datos.delete(k),
    setItem: (k, v) => void datos.set(k, v),
  };
}

const recuerdo = (cambios: Partial<MemoriaDeCampana> = {}): Storage => {
  const m = almacen();
  guardarMemoria(m, SALA, { cuenta: CUENTA, fase: "sellada", resultado: null, comprobante: null, guardado: AHORA, ...cambios });
  return m;
};

/** El celular con el sorteo ya hecho, y con las pantallas de después y su momento ya bajados. */
const abrir = (gano: boolean, cambios: Partial<DepsDelCelular> = {}): Promise<Mundo> => prepararCelular({
  sala: SALA,
  sesion: async () => SESION,
  publico: async () => ({ ...publico(), fase: "sorteada" }),
  yo: async () => ({ ...propio("sorteada"), gano }),
  resultado: async () => ({ ganadoras: [gano ? CUENTA : OTRA_CUENTA], comprobante: COMPROBANTE }),
  bajarDespues: () => ({ ...despues, ...momento }),
  ...cambios,
});

const aLaVista = (raiz: HTMLElement): HTMLElement[] => [...raiz.querySelectorAll<HTMLElement>("section")].filter((s) => !s.hidden && s.textContent?.trim());
const titulo = (raiz: HTMLElement): string => aLaVista(raiz).map((s) => s.querySelector("h1")?.textContent ?? "").join();
const numero = (raiz: HTMLElement): string => (raiz.querySelector("section:not([hidden]) .cmp-cuenta-regresiva")?.textContent ?? "").trim();
/** Todo lo que alguien podría leer u oír en la página: lo escondido no, lo del lector de pantalla sí. */
const loQueDice = (raiz: HTMLElement): string => [...aLaVista(raiz), ...raiz.querySelectorAll<HTMLElement>(".mom-oir")].map((e) => e.textContent).join(" ");

function nadaDicho(raiz: HTMLElement): void {
  const dice = loQueDice(raiz);
  for (const clave of ["cpGanaste", "cpOtraPersona", "cpGracias", "cpRecibir", "cpParaRecibir", "cpComoSeEligio", "cpComprobarYo"]) expect(dice).not.toContain(es[clave]);
  expect(raiz.querySelector("section:not([hidden]) :is(.primary, .cmp-gano, .cmp-otra, [data-comprobar])")).toBeNull();
  expect(raiz.querySelector("[data-fiesta], .cmp-festejo-grande")).toBeNull();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  sessionStorage.clear();
});

afterEach(async () => {
  await vi.dynamicImportSettled();
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("quién ganó no sale de golpe", () => {
  it("quien ganó espera con la gente, cuenta 3, 2, 1 y ahí ve Ganaste con su fiesta y su botón", async () => {
    const vibrar = vi.fn(), { raiz } = await abrir(true, { vibrar });
    expect(titulo(raiz)).toBe("¿Quién ganó?");
    expect(numero(raiz)).toBe("");
    nadaDicho(raiz);
    await pasar(ANTES_DEL_TRES_MS);
    for (const n of ["3", "2", "1"]) {
      expect(numero(raiz)).toBe(n);
      nadaDicho(raiz);
      expect(vibrar).not.toHaveBeenCalled();
      await pasar(CADA_NUMERO_MS);
    }
    expect(titulo(raiz)).toBe(es.cpGanaste);
    expect(raiz.querySelector("#cmp-estado .cmp-festejo-grande")).not.toBeNull();
    expect(vibrar).toHaveBeenCalledWith([80, 60, 80, 60, 80]);
    // El premio queda a los mismos toques de siempre: su botón sale con el resultado.
    expect(raiz.querySelector("#cmp-estado .primary")?.textContent).toBe(es.cpRecibir);
  });

  it("quien no ganó cuenta igual, ve festejar a la gente y su gracias, sin un toque de más", async () => {
    const vibrar = vi.fn(), { raiz } = await abrir(false, { vibrar });
    await pasar(TODO_MS - 1);
    nadaDicho(raiz);
    await pasar(1);
    expect(titulo(raiz)).toBe(es.cpOtraPersona);
    expect(loQueDice(raiz)).toContain(es.cpGracias);
    expect(raiz.querySelector<HTMLElement>("#cmp-estado")?.dataset.fiesta).toBe("1");
    // Su celular no vibra como el de quien ganó.
    expect(vibrar.mock.calls).toEqual([[[60]]]);
  });

  it("la espera es la de siempre, con el sorteo y el premio arriba y nada para tocar", async () => {
    const { raiz } = await abrir(true), lugar = raiz.querySelector("#cmp-adentro");
    expect(lugar?.className).toBe("cmp-adentro cmp-regresiva cmp-momento");
    expect(lugar?.querySelectorAll(".cmp-rotulos p")).toHaveLength(2);
    expect(raiz.querySelectorAll("section:not([hidden]) :is(a, button)")).toHaveLength(0);
  });

  it("a quien ya llamaron del stand el celular no le vibra antes de decírselo", async () => {
    const vibrar = vi.fn();
    await abrir(true, { vibrar, yo: async () => ({ ...propio("sorteada"), gano: true, avisado: true }) });
    await pasar(TODO_MS - 1);
    expect(vibrar).not.toHaveBeenCalled();
  });

  it("en una campaña de personas, el código espera a que se diga", async () => {
    const { raiz } = await abrir(true, {
      persona: { google: { montar: () => () => undefined }, pantallas: PANTALLAS_DE_PERSONA },
      sesion: async () => null,
      memoria: recuerdo({ cuenta: SIN_CUENTA }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: "0421" }),
    });
    await pasar(TODO_MS - 1);
    nadaDicho(raiz);
    expect(raiz.textContent).not.toContain("0421");
    await pasar(1);
    expect(raiz.querySelector("#cmp-estado .cmp-codigo")?.textContent).toBe("0421");
  });
});

describe("una vez por celular", () => {
  it("la primera vez que se abre la campaña ya terminada se vive, y las siguientes el resultado sale directo", async () => {
    const memoria = recuerdo(), primera = await abrir(true, { memoria, sesion: async () => null });
    nadaDicho(primera.raiz);
    await pasar(TODO_MS);
    expect(titulo(primera.raiz)).toBe(es.cpGanaste);
    primera.vista.desmontar();
    const otra = await abrir(true, { memoria, sesion: async () => null });
    expect(titulo(otra.raiz)).toBe(es.cpGanaste);
    expect(otra.raiz.querySelector("#cmp-estado .primary")?.textContent).toBe(es.cpRecibir);
    expect(otra.raiz.querySelector(".cmp-festejo-grande, .cmp-cuenta-regresiva")).toBeNull();
  });

  it("quien cierra en el medio de la cuenta la vive al volver", async () => {
    const memoria = recuerdo(), primera = await abrir(false, { memoria, sesion: async () => null });
    await pasar(ANTES_DEL_TRES_MS + CADA_NUMERO_MS);
    primera.vista.desmontar();
    document.body.innerHTML = "";
    const otra = await abrir(false, { memoria, sesion: async () => null });
    nadaDicho(otra.raiz);
    await pasar(TODO_MS);
    expect(titulo(otra.raiz)).toBe(es.cpOtraPersona);
    expect(leerMemoria(memoria, SALA, AHORA)).toMatchObject({ fase: "sorteada", resultado: "otra" });
  });

  it("quien ya sabía su resultado de antes de esto no vuelve a esperar", async () => {
    const { raiz } = await abrir(true, { memoria: recuerdo({ fase: "sorteada", resultado: "gano", comprobante: COMPROBANTE }), sesion: async () => null });
    expect(titulo(raiz)).toBe(es.cpGanaste);
  });

  it("con la sala ya terminada también es una sola vez, y quien ya lo sabía no vuelve a esperar", async () => {
    const memoria = recuerdo({ resultado: "gano" }), terminada = { memoria, sesion: async () => null, publico: async () => "terminada" as const };
    const primera = await abrir(true, terminada);
    expect(titulo(primera.raiz)).toBe("¿Quién ganó?");
    nadaDicho(primera.raiz);
    await pasar(TODO_MS);
    expect(titulo(primera.raiz)).toBe(es.cpGanaste);
    primera.vista.desmontar();
    for (const m of [memoria, recuerdo({ fase: "sorteada", resultado: "gano" })]) {
      const otra = await abrir(true, { ...terminada, memoria: m });
      expect(titulo(otra.raiz)).toBe(es.cpGanaste);
      expect(otra.raiz.querySelector(".mom-oir, .cmp-cuenta-regresiva")).toBeNull();
      otra.vista.desmontar();
    }
  });

  it("si lo que recuerda el celular puede ser de otra persona, no se cuenta para no decir nada", async () => {
    const con = (tapado: boolean): Promise<Mundo> => abrir(true, {
      persona: { google: { montar: () => () => undefined }, pantallas: PANTALLAS_DE_PERSONA, tapado: () => tapado },
      sesion: async () => null,
      memoria: recuerdo({ cuenta: SIN_CUENTA, resultado: "gano" }),
      publico: async () => "terminada",
    });
    const suya = await con(false);
    expect(titulo(suya.raiz)).toBe("¿Quién ganó?");
    suya.vista.desmontar();
    const { raiz } = await con(true);
    expect(raiz.querySelector(".mom-oir, section:not([hidden]) .cmp-cuenta-regresiva")).toBeNull();
    expect(raiz.querySelector<HTMLElement>("#cmp-estado")?.hidden).toBe(false);
  });

  it("si la sala se termina en el medio, la cuenta sigue y después se dice", async () => {
    let termino = false;
    const { raiz, disparar } = await abrir(true, { yo: async () => (termino ? "terminada" : { ...propio("sorteada"), gano: true }) });
    await pasar(ANTES_DEL_TRES_MS);
    termino = true;
    await disparar(60_000);
    nadaDicho(raiz);
    expect(numero(raiz)).toBe("3");
    await pasar(3 * CADA_NUMERO_MS);
    expect(titulo(raiz)).toBe(es.cpGanaste);
  });
});

describe("para todas las personas y todos los celulares", () => {
  it("con la pestaña escondida la cuenta se queda donde estaba: nadie vuelve y ya pasó", async () => {
    const mundo = await abrir(true);
    await pasar(ANTES_DEL_TRES_MS + CADA_NUMERO_MS);
    expect(numero(mundo.raiz)).toBe("2");
    mundo.ponerVisible(false);
    await pasar(60_000);
    nadaDicho(mundo.raiz);
    mundo.ponerVisible(true);
    await pasar(3 * CADA_NUMERO_MS);
    expect(titulo(mundo.raiz)).toBe(es.cpGanaste);
  });

  it("con menos movimiento va la misma cuenta, sin papelitos", async () => {
    const { raiz } = await abrir(true, { movimientoReducido: () => true }), cae = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "animate", { value: cae, configurable: true });
    await pasar(ANTES_DEL_TRES_MS);
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
    expect(numero(raiz)).toBe("3");
    nadaDicho(raiz);
    await pasar(3 * CADA_NUMERO_MS);
    expect(titulo(raiz)).toBe(es.cpGanaste);
    expect(raiz.querySelector(".cmp-papelito")).toBeNull();
    expect(cae).not.toHaveBeenCalled();
  });

  it("el lector de pantalla oye la pregunta y después cómo salió, y los números no lo interrumpen", async () => {
    const { raiz } = await abrir(false), oir = raiz.querySelector(".mom-oir");
    expect(oir?.getAttribute("role")).toBe("status");
    expect(oir?.textContent).toBe("¿Quién ganó?");
    await pasar(ANTES_DEL_TRES_MS);
    expect(raiz.querySelector(".cmp-cuenta-regresiva")?.getAttribute("aria-hidden")).toBe("true");
    expect(oir?.textContent).toBe("¿Quién ganó?");
    await pasar(3 * CADA_NUMERO_MS);
    expect(oir?.textContent).toBe(`${es.cpOtraPersona}. ${es.cpGracias}`);
  });

  it("en inglés también, y cambiar el idioma en el medio no vuelve a contar", async () => {
    const mundo = await abrir(true);
    await pasar(ANTES_DEL_TRES_MS + CADA_NUMERO_MS);
    setLang("en");
    mundo.vista.pintar();
    expect(titulo(mundo.raiz)).toBe("Who won?");
    expect(numero(mundo.raiz)).toBe("2");
    await pasar(2 * CADA_NUMERO_MS);
    expect(titulo(mundo.raiz)).toBe(TEXTOS_CAMPANA.en.cpGanaste);
  });

  it("quien cambia de cuenta en este celular empieza de nuevo: la cuenta de antes no termina sobre otra pantalla", async () => {
    const mundo = await abrir(true);
    await pasar(ANTES_DEL_TRES_MS);
    mundo.vista.desmontar();
    const aviso = mundo.raiz.querySelector<HTMLElement>("#cmp-adentro") as HTMLElement;
    aviso.hidden = true;
    await pasar(10 * CADA_NUMERO_MS);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent ?? "").not.toBe(es.cpGanaste);
  });
});

it("el momento baja con las pantallas de después, y no está en la entrada", () => {
  const celular = readFileSync("src/campana/celular.ts", "utf8");
  expect(celular).toContain('deps.bajarDespues ?? (() => import("./momento"))');
  // Las pantallas de después siguen en su trozo, que es lo que mide su tope: las trae el momento, y la vista para armar campañas las pide solas.
  expect(readFileSync("src/campana/momento.ts", "utf8")).toContain('export * from "./despues"');
  expect(readFileSync("src/campana/vista-previa.ts", "utf8")).toContain('import("./despues")');
  expect(celular).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+["'](?:\.\/momento|\.\.\/momento\/tres-dos-uno)["']/mu);
});
