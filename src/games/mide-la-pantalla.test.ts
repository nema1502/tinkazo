import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El juego pregunta la medida cientos de veces por cuadro: el navegador la contesta una sola, y el cambio llega enseguida. */
describe("lo que mide la pantalla", () => {
  let lecturas = 0, W = 390, H = 844;
  const oyen: { f: () => void; captura: boolean }[] = [];
  const avisar = (): void => [...oyen].sort((a, b) => Number(b.captura) - Number(a.captura)).forEach((o) => o.f());
  const poner = (cual: string, da: () => number): void => void Object.defineProperty(globalThis, cual, { configurable: true, get: () => (lecturas++, da()) });

  beforeEach(() => {
    vi.resetModules();
    lecturas = 0;
    oyen.length = 0;
    W = 390;
    H = 844;
    poner("innerWidth", () => W);
    poner("innerHeight", () => H);
    vi.stubGlobal("addEventListener", (_: string, f: () => void, o?: { capture?: boolean }) => oyen.push({ f, captura: o?.capture === true }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, "innerWidth");
    Reflect.deleteProperty(globalThis, "innerHeight");
  });

  it("mil preguntas son una sola lectura de cada lado", async () => {
    const { anchoDeLaPantalla, altoDeLaPantalla } = await import("./mide-la-pantalla");
    for (let i = 0; i < 1000; i++) expect(anchoDeLaPantalla() + altoDeLaPantalla()).toBe(1234);
    expect(lecturas).toBe(2);
  });

  it("al girar el celular, quien escucha el mismo aviso ya ve la medida nueva", async () => {
    let vio = 0;
    const { anchoDeLaPantalla } = await import("./mide-la-pantalla");
    addEventListener("resize", () => (vio = anchoDeLaPantalla()));
    expect(anchoDeLaPantalla()).toBe(390);
    [W, H] = [844, 390];
    avisar();
    expect(vio).toBe(844);
  });

  it("cada show que se monta la lee de nuevo", async () => {
    const { anchoDeLaPantalla, medirLaPantalla } = await import("./mide-la-pantalla");
    expect(anchoDeLaPantalla()).toBe(390);
    W = 360;
    medirLaPantalla();
    expect(anchoDeLaPantalla()).toBe(360);
    expect(oyen).toHaveLength(1);
  });
});
