// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { mostrarLista } from "./sala";

vi.mock("./participants", () => ({ parseNames: () => Array.from({ length: 600 }, (_, i) => "Ana " + i) }));
vi.mock("./qr", () => ({ pintarQr: async () => true }));
vi.mock("../contar", () => ({ contar: () => undefined }));

afterEach(() => {
  document.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 60 filas de 20 px y, si se pide, una muy alta. Se ven 390: la última fila siempre queda por la mitad. Con `entranCon`, la letra más grande con la que entran todos. */
const ALTO = 390;
async function proyectar(o: { reducir?: boolean; ancho?: number; alto?: number; dedo?: boolean; filas?: number[]; entranCon?: number } = {}) {
  const filas = o.filas ?? Array.from({ length: 60 }, () => 20);
  vi.useFakeTimers();
  vi.stubGlobal("innerWidth", o.ancho ?? 1280);
  vi.stubGlobal("innerHeight", o.alto ?? 720);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion") ? !!o.reducir : q.includes("coarse") ? !!o.dedo : false }));
  vi.stubGlobal("CompressionStream", undefined);
  await mostrarLista();
  const ol = document.querySelector<HTMLElement>(".sala-nombres")!;
  ol.replaceChildren(...Array.from(ol.children).slice(0, filas.length));
  const total = filas.reduce((a, b) => a + b, 0);
  Object.defineProperties(ol, { clientHeight: { value: ALTO }, scrollHeight: { get: () => (parseFloat(ol.style.fontSize) <= (o.entranCon ?? 0) ? ALTO : total) } });
  const mover = (top: number): void => { ol.scrollTop = Math.min(top, total - ALTO); ol.dispatchEvent(new Event("scroll")); };
  ol.scrollTo = vi.fn(({ top }: ScrollToOptions) => mover(top ?? 0)) as typeof ol.scrollTo;
  ol.getBoundingClientRect = () => new DOMRect(0, 100, 800, ALTO);
  let arriba = 0;
  const lugares = filas.map((alto, i) => {
    const top = arriba;
    arriba += alto;
    ol.children[i]!.getBoundingClientRect = () => new DOMRect(0, 100 + top - ol.scrollTop, 200, alto);
    return { top, abajo: top + alto };
  });
  window.dispatchEvent(new Event("resize"));
  /** Las filas que se leen enteras donde está ahora. */
  const enteras = (): number[] => lugares.flatMap((l, i) => (l.top >= ol.scrollTop && l.abajo <= ol.scrollTop + ALTO ? [i] : []));
  /** Las filas que el borde corta y se ven igual, por la mitad. */
  const aMedias = (): number[] => lugares.flatMap((l, i) => {
    const cruza = [ol.scrollTop, ol.scrollTop + ALTO].some((borde) => l.top < borde && l.abajo > borde);
    return cruza && !ol.children[i]!.hasAttribute("data-cortada") ? [i] : [];
  });
  return { ol, enteras, aMedias, mover, total };
}

it.each([false, true])("con muchos nombres conserva la letra, llega al final y vuelve al inicio (menos movimiento: %s)", async (reducir) => {
  const { ol, total } = await proyectar({ reducir });
  expect(ol.style.fontSize).toBe("19px");
  vi.advanceTimersByTime(8000);
  // La fila 19 no entraba entera: es la primera de este tramo.
  expect(ol.scrollTop).toBe(380);
  expect(ol.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: reducir ? "instant" : "smooth" }));
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBe(760);
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBe(total - ALTO);
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBe(0);
  document.querySelector<HTMLButtonElement>("[data-cerrar]")!.click();
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(4);
});

it.each([
  ["parejas", Array.from({ length: 60 }, () => 20)],
  ["con nombres de varios renglones", Array.from({ length: 40 }, (_, i) => (i % 7 === 3 ? 170 : 27))],
])("cada nombre se lee entero en algún tramo, con filas %s", async (_, filas) => {
  const { ol, enteras } = await proyectar({ filas });
  const leidas = new Set(enteras());
  for (let i = 0; i < 20; i++) {
    vi.advanceTimersByTime(8000);
    if (ol.scrollTop === 0) break;
    enteras().forEach((k) => leidas.add(k));
  }
  expect(leidas.size).toBe(filas.length);
});

it("una fila más alta que la pantalla no la deja trabada", async () => {
  const { ol, total } = await proyectar({ filas: [20, 900, 20, 400] });
  const vistos = [0];
  for (let i = 0; i < 8 && ol.scrollTop < total - ALTO; i++) {
    vi.advanceTimersByTime(8000);
    expect(ol.scrollTop).toBeGreaterThan(vistos.at(-1)!);
    expect(ol.scrollTop - vistos.at(-1)!).toBeLessThan(ALTO);
    vistos.push(ol.scrollTop);
  }
  expect(ol.scrollTop).toBe(total - ALTO);
});

it.each(["pointerdown", "wheel", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "])("con %s sobre la lista no vuelve a avanzar ni al medir otra vez", async (tipo) => {
  const { ol } = await proyectar();
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBeGreaterThan(0);
  ol.dispatchEvent(["pointerdown", "wheel"].includes(tipo) ? new Event(tipo, { bubbles: true }) : new KeyboardEvent("keydown", { key: tipo, bubbles: true }));
  window.dispatchEvent(new Event("resize"));
  vi.advanceTimersByTime(16000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(1);
});

it.each(["ArrowLeft", "ArrowRight", "ArrowUp", "Home", " "])("escribir en un campo con %s no la frena", async (key) => {
  const { ol } = await proyectar();
  const campo = document.createElement("input");
  document.querySelector(".sala")!.append(campo);
  campo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(1);
});

it("la flecha a los costados no mueve la lista y no la frena", async () => {
  const { ol } = await proyectar();
  ol.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTo).toHaveBeenCalledTimes(1);
});

it.each([["parado", 390, 720], ["acostado", 844, 390]])("en el celular %s no pasa sola", async (_, ancho, alto) => {
  const { ol } = await proyectar({ ancho, alto, dedo: true });
  vi.advanceTimersByTime(16000);
  expect(ol.scrollTo).not.toHaveBeenCalled();
});

it("una laptop con la ventana baja no es un celular: avanza, con la letra que se lee", async () => {
  const { ol } = await proyectar({ ancho: 1093, alto: 480 });
  expect(ol.style.fontSize).toBe("19px");
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop).toBeGreaterThan(0);
});

it.each([
  ["en 1080, 22 px alcanzan para verlos a todos", 1920, 1080, 22, "22px", false],
  ["en 1080, con la mínima justa", 1920, 1080, 19, "19px", false],
  ["en 1080, si hace falta menos que la mínima, avanza con la letra de la sala", 1920, 1080, 18, "28px", true],
  ["en una pantalla del doble la mínima también es el doble", 3840, 2160, 30, "56px", true],
  ["en una tele parada manda el ancho", 1080, 1920, 22, "22px", false],
  ["en una ventana baja nunca menos de 19", 1093, 480, 14, "19px", true],
  ["en una ventana baja, más grande si entra", 1093, 480, 24, "24px", false],
] as const)("%s", async (_, ancho, alto, entranCon, letra, avanza) => {
  const { ol } = await proyectar({ ancho, alto, entranCon });
  expect(ol.style.fontSize).toBe(letra);
  expect(ol.hasAttribute("data-tramos")).toBe(avanza);
  vi.advanceTimersByTime(8000);
  expect(ol.scrollTop > 0).toBe(avanza);
});

it("ninguna fila se ve cortada, ni abajo ni arriba, en ningún tramo ni al moverla a mano", async () => {
  const { ol, aMedias, mover, enteras, total } = await proyectar();
  expect(ol.children[19]!.hasAttribute("data-cortada")).toBe(true);
  expect(aMedias()).toEqual([]);
  for (let i = 0; i < 3; i++) {
    vi.advanceTimersByTime(8000);
    expect(aMedias()).toEqual([]);
    enteras().forEach((k) => expect(ol.children[k]!.hasAttribute("data-cortada")).toBe(false));
  }
  // El último empieza en el medio de una fila: la de arriba ya se leyó en el tramo de antes.
  expect(ol.scrollTop).toBe(total - ALTO);
  expect(ol.querySelectorAll("[data-cortada]")).toHaveLength(1);
  ol.dispatchEvent(new Event("wheel"));
  mover(95);
  expect(aMedias()).toEqual([]);
  expect(ol.querySelectorAll("[data-cortada]")).toHaveLength(2);
});

it("una fila más alta que la lista se ve aunque no entre entera", async () => {
  const { ol } = await proyectar({ filas: [20, 900, 20, 400] });
  expect(ol.children[1]!.hasAttribute("data-cortada")).toBe(false);
});

it("las dos listas dejan en blanco la fila cortada", () => {
  for (const [ruta, lista] of [["src/styles.css", ".sala-nombres"], ["src/juntos/mundo/pantalla.css", ".vp-nombres"]] as const)
    expect(readFileSync(ruta, "utf8")).toContain(`${lista}[data-tramos] > li[data-cortada] { opacity: 0; }`);
});

it("la barra que deja una letra que no entraba no esconde a nadie al costado", async () => {
  const { ol } = await proyectar({ ancho: 1093, alto: 480, entranCon: 46 });
  // Como en Chrome: con 24 no entran, la barra de abajo aparece, saca alto, y con 23 ya tampoco entran.
  let barra = false;
  Object.defineProperties(ol, {
    clientWidth: { value: 800 },
    scrollWidth: { get: () => {
      const grande = parseFloat(ol.style.fontSize) > 23;
      if (grande && ol.style.overflowX !== "hidden") barra = true;
      return grande || barra ? 1135 : 800;
    } },
  });
  window.dispatchEvent(new Event("resize"));
  expect(ol.style.fontSize).toBe("23px");
  expect(ol.style.overflowX).toBe("");
  expect(ol.scrollWidth).toBe(800);
});
