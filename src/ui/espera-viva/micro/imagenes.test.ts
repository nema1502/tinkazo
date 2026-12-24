// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUELLA } from "./huella";

/** Cuándo se bajan las imágenes del micro: de a una, sin apuro, solo las que hacen falta, y qué pasa si no llegan. */

interface Pedida { src: string; fetchPriority: string; onload?: () => void; onerror?: () => void }
let pedidas: Pedida[] = [], quieto = false;
const hojas = (): string[] => pedidas.map((p) => /micro\/(.+)\.webp/.exec(p.src)?.[1] ?? "").filter(Boolean);
const vista = (hoja: string | number): string => document.documentElement.style.getPropertyValue(`--mi-${hoja}`);
const pasar = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
async function llegan(hasta = Infinity): Promise<void> {
  await pasar();
  for (let i = 0; i < pedidas.length && i < hasta; i++) { pedidas[i]?.onload?.(); await pasar(); }
}
/** El módulo recién bajado: recuerda lo que ya pidió. */
const nuevo = async (): Promise<typeof import("./imagenes")> => { vi.resetModules(); return import("./imagenes"); };
const pantalla = (ancho: number, alto: number, puntos: number): void => {
  vi.stubGlobal("innerWidth", ancho);
  vi.stubGlobal("innerHeight", alto);
  vi.stubGlobal("devicePixelRatio", puntos);
};
const cuidar = (si: boolean, red: object = { saveData: true }): void => void Object.defineProperty(navigator, "connection", { value: si ? red : undefined, configurable: true });

beforeEach(() => {
  [pedidas, quieto] = [[], false];
  document.documentElement.removeAttribute("style");
  document.body.innerHTML = "";
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: quieto && q.includes("reduced-motion") }));
  vi.stubGlobal("Image", class { src = ""; fetchPriority = ""; decode = async (): Promise<void> => undefined; constructor() { pedidas.push(this); } });
  pantalla(390, 844, 3);
});
afterEach(() => {
  vi.useRealTimers();
  cuidar(false);
});

describe("las imágenes del micro, en la página", () => {
  it("se piden de a una y con prioridad baja: la segunda recién cuando llegó la primera", async () => {
    const { pedirElPrimero } = await nuevo();
    pedirElPrimero();
    await pasar();
    expect(hojas()).toEqual(["0"]);
    expect(pedidas[0]?.fetchPriority).toBe("low");
    pedidas[0]?.onload?.();
    await pasar();
    expect(hojas()).toEqual(["0", "comun"]);
    expect(vista(0)).toBe(`url("/micro/0.webp?v=${HUELLA}")`);
    expect(vista("comun")).toBe("");
  });

  it.each([[1, 0], [5, 0], [12, 2], [60, 4], [2000, 4]])("con %i personas baja solo los colores de esa lista, y una vez cada uno", async (personas, ultimo) => {
    const { pedirLosDe } = await nuevo();
    pedirLosDe(personas);
    pedirLosDe(personas);
    await llegan();
    expect(hojas()).toEqual(["0", "comun", ...Array.from({ length: ultimo }, (_, i) => `${i + 1}`)]);
  });

  it("si una no baja sigue con las otras, queda la silueta y la próxima vez se prueba de nuevo", async () => {
    const { pedirElPrimero } = await nuevo();
    pedirElPrimero();
    await pasar();
    pedidas[0]?.onerror?.();
    await pasar();
    pedidas[1]?.onload?.();
    await pasar();
    expect(vista(0)).toBe("");
    expect(vista("comun")).toContain("/micro/comun.webp");
    pedirElPrimero();
    await pasar();
    expect(hojas()).toEqual(["0", "comun", "0"]);
    pedidas[2]?.onload?.();
    await pasar();
    expect(vista(0)).toContain("/micro/0.webp");
  });

  it("una que se cuelga suelta el turno a los pocos segundos, y si llega después entra igual", async () => {
    const { pedirElPrimero, TURNO_MS } = await nuevo();
    vi.useFakeTimers();
    pedirElPrimero();
    await vi.advanceTimersByTimeAsync(TURNO_MS - 100);
    expect(hojas()).toEqual(["0"]);
    await vi.advanceTimersByTimeAsync(200);
    expect(hojas()).toEqual(["0", "comun"]);
    expect(TURNO_MS).toBeLessThanOrEqual(5_000);
    pedidas[0]?.onload?.();
    await pasar();
    expect(vista(0)).toContain("/micro/0.webp");
  });

  it("al pasar de la laptop a una tele la grande toma el lugar de la chica recién cuando llegó, y sin parpadear", async () => {
    pantalla(1366, 768, 1);
    document.body.innerHTML = '<i data-hoja="0"></i>';
    const animada = vi.fn(), { pedirHoja } = await nuevo();
    (document.querySelector("i") as HTMLElement).animate = animada;
    pedirHoja(0);
    await llegan();
    pantalla(1920, 1080, 1);
    pedirHoja(0);
    pedirHoja(0);
    await pasar();
    expect(hojas()).toEqual(["0", "0-g"]);
    expect(vista(0)).toContain("/micro/0.webp");
    pedidas[1]?.onload?.();
    await pasar();
    expect(vista(0)).toContain("/micro/0-g.webp");
    expect(animada).toHaveBeenCalledTimes(1);
    // De vuelta en la laptop queda la buena, y no se baja nada más.
    pantalla(1366, 768, 1);
    pedirHoja(0);
    await pasar();
    expect(hojas()).toEqual(["0", "0-g"]);
  });

  it("si la grande no baja, queda la chica y se prueba de nuevo", async () => {
    pantalla(1366, 768, 1);
    const { pedirHoja } = await nuevo();
    pedirHoja(0);
    await llegan();
    pantalla(1920, 1080, 1);
    pedirHoja(0);
    await pasar();
    pedidas[1]?.onerror?.();
    await pasar();
    expect(vista(0)).toContain("/micro/0.webp");
    pedirHoja(0);
    await pasar();
    expect(hojas()).toEqual(["0", "0-g", "0-g"]);
  });

  it("la que nunca contestó se corta y se vuelve a pedir la próxima vez que hace falta, sin encimar pedidos antes", async () => {
    const { pedirHoja, PERDIDA_MS } = await nuevo();
    vi.useFakeTimers();
    pedirHoja(0);
    await vi.advanceTimersByTimeAsync(PERDIDA_MS - 100);
    pedirHoja(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(pedidas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    pedirHoja(0);
    pedirHoja(0);
    // Primero se corta, y la nueva sale un momento después: en la misma vuelta, el navegador se queda con la descarga colgada.
    await vi.advanceTimersByTimeAsync(0);
    expect(pedidas.map((p) => p.src)).toEqual(["", ""]);
    await vi.advanceTimersByTimeAsync(100);
    expect(pedidas.map((p) => p.src)).toEqual(["", `/micro/0.webp?v=${HUELLA}`]);
    pedidas[1]?.onload?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(vista(0)).toContain("/micro/0.webp");
    pedirHoja(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(pedidas).toHaveLength(2);
  });

  it("si la chica nunca llegó y la grande falla, de vuelta en la laptop se pide otra vez la chica", async () => {
    pantalla(1366, 768, 1);
    const { pedirHoja } = await nuevo();
    pedirHoja(0);
    pantalla(1920, 1080, 1);
    pedirHoja(0);
    await pasar();
    expect(hojas()).toEqual(["0-g"]);
    pedidas.find((p) => p.src)?.onerror?.();
    await pasar();
    pantalla(1366, 768, 1);
    pedirHoja(0);
    await pasar();
    expect(hojas()).toEqual(["0-g", "0"]);
  });

  it("si una chica colgada llega después que la grande, no la pisa", async () => {
    pantalla(1366, 768, 1);
    const { pedirHoja, TURNO_MS } = await nuevo();
    vi.useFakeTimers();
    pedirHoja(0);
    await vi.advanceTimersByTimeAsync(TURNO_MS + 10);
    pantalla(1920, 1080, 1);
    pedirHoja(0);
    await pasar();
    pedidas[1]?.onload?.();
    await pasar();
    pedidas[0]?.onload?.();
    await pasar();
    expect(vista(0)).toContain("/micro/0-g.webp");
  });

  it.each([["quien cuida sus datos", { saveData: true }], ["con 3G", { effectiveType: "3g" }], ["con menos todavía", { effectiveType: "slow-2g" }]])("%s baja lo mínimo: la chica del primero, y las demás recién cuando se van a ver", async (_, red) => {
    cuidar(true, red);
    pantalla(1920, 1080, 1);
    const { pedirLosDe } = await nuevo();
    pedirLosDe(200, true);
    await llegan();
    expect(hojas()).toEqual(["0", "comun"]);
  });

  it("con menos movimiento se ve un solo lugar y el primer micro: no se adelanta ningún otro color", async () => {
    quieto = true;
    const { pedirLosDe } = await nuevo();
    pedirLosDe(200, true);
    await llegan();
    expect(hojas()).toEqual(["0", "comun"]);
  });

  it("con el logo de quien organiza bajan también las placas", async () => {
    const { pedirLosDe } = await nuevo();
    pedirLosDe(8, true);
    await llegan();
    expect(hojas()).toEqual(["0", "comun", "placas", "1"]);
  });

  it("sin la chapa el logo de Stellar no se muestra: aparece con ella", async () => {
    const { pedirHoja } = await nuevo(), ve = (): string => document.documentElement.style.getPropertyValue("--mi-ve-0");
    pedirHoja(0);
    await pasar();
    expect(ve()).toBe("");
    pedidas[0]?.onload?.();
    await pasar();
    expect(ve()).toBe("visible");
  });

  it("aparece suave, y con movimiento reducido o en el viaje quieto aparece y listo", async () => {
    for (quieto of [false, true]) {
      pedidas = [];
      document.body.innerHTML = '<i data-hoja="comun"></i><i data-hoja="0"></i><b data-quieto><i data-hoja="comun"></i></b>';
      const animada = vi.fn();
      for (const i of document.querySelectorAll("i")) i.animate = animada;
      const { pedirHoja } = await nuevo();
      pedirHoja("comun");
      await llegan();
      expect(animada.mock.calls.map(([cuadros]) => cuadros)).toEqual(quieto ? [] : [[{ opacity: 0 }, { opacity: 1 }]]);
    }
  });

  it.each([
    [390, 844, 3, false], [360, 640, 2, false], [844, 390, 3, false], [1366, 768, 1, false],
    [430, 932, 3, false], [440, 956, 3, false], [448, 998, 3, false], [956, 440, 3, false],
    [1920, 1080, 1, true], [1440, 900, 2, true], [3840, 2160, 1, true],
  ])("a %i por %i y %i puntos por píxel va la que se ve bien sin bajar de más", async (ancho, alto, puntos, grande) => {
    const { vaLaGrande, imagenDelMicro } = await nuevo();
    expect(vaLaGrande(ancho, alto, puntos)).toBe(grande);
    expect(imagenDelMicro(3, grande)).toBe(`/micro/3${grande ? "-g" : ""}.webp?v=${HUELLA}`);
  });
});
