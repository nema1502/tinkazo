// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => {
  [pedidas, quieto] = [[], false];
  document.documentElement.removeAttribute("style");
  document.body.innerHTML = "";
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: quieto && q.includes("reduced-motion") }));
  vi.stubGlobal("Image", class { src = ""; fetchPriority = ""; decode = async (): Promise<void> => undefined; constructor() { pedidas.push(this); } });
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 844);
  vi.stubGlobal("devicePixelRatio", 3);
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
    [1920, 1080, 1, true], [1440, 900, 2, true], [3840, 2160, 1, true],
  ])("a %i por %i y %i puntos por píxel va la que se ve bien sin bajar de más", async (ancho, alto, puntos, grande) => {
    const { vaLaGrande, imagenDelMicro } = await nuevo();
    expect(vaLaGrande(ancho, alto, puntos)).toBe(grande);
    expect(imagenDelMicro(3, grande)).toBe(`/micro/3${grande ? "-g" : ""}.webp?v=${HUELLA}`);
  });
});
