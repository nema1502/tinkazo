// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Visto } from "../../logo-apoyo";

/** El logo de quien organiza en la placa de su micro: entero, sin deformar, tan grande como entra y sin un recuadro adentro de otro. */

let visto: Visto, dibujado: number[] = [];

async function poner(ancho: number, alto: number): Promise<{ lienzo: HTMLCanvasElement; placa: string }> {
  vi.resetModules();
  const fuente = Object.assign(document.createElement("canvas"), { width: ancho, height: alto });
  vi.doMock("../../logo", () => ({ logoALienzo: () => Promise.resolve(fuente) }));
  vi.doMock("../logo-sorteo", () => ({ logoDelSorteo: () => ({ t: "image/png", b: "" }) }));
  vi.doMock("../../logo-apoyo", async (original) => ({ ...(await original<object>()), mirarLogo: () => visto }));
  const { logoDelMicro } = await import("./logo-del-micro");
  document.body.innerHTML = `<div class="mi-micro"><div class="mi-placa"></div></div>`;
  const lienzo = logoDelMicro()?.(60) as HTMLCanvasElement;
  document.querySelector(".mi-placa")?.append(lienzo);
  await new Promise((r) => setTimeout(r, 0));
  return { lienzo, placa: document.querySelector<HTMLElement>(".mi-micro")?.style.getPropertyValue("--placa") ?? "" };
}
/** Un logo de un solo color. */
const tintaDe = (luz: number, rgb: [number, number, number], densidad = 0.5): Visto["tinta"] => ({ contorno: [{ peso: 1, luz, rgb, lab: rgb }], cubos: [], densidad, radio: 1 });

beforeEach(() => {
  dibujado = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: (_: unknown, ...n: number[]) => void (dibujado = n) })) as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const m of ["../../logo", "../logo-sorteo", "../../logo-apoyo"]) vi.doUnmock(m);
});

describe("el logo en el micro", () => {
  it("si trae su fondo, la placa entera toma ese color y se usa solo lo que tiene tinta, sin deformarlo", async () => {
    visto = { forma: "placa", placa: { color: "#0a3a6b", tinta: [0.25, 0.25, 0.75, 0.75] }, tinta: tintaDe(1, [255, 255, 255]) };
    const { lienzo, placa } = await poner(400, 200);
    expect(placa).toBe("#0a3a6b");
    expect(dibujado.slice(0, 4)).toEqual([100, 50, 200, 100]);
    const [x = 0, y = 0, ancho = 0, alto = 0] = dibujado.slice(4);
    expect(ancho / alto).toBeCloseTo(2, 5);
    // Entra entero, con el mismo aire en los cuatro lados.
    expect(x).toBeCloseTo(y, 5);
    expect([2 * x + ancho, 2 * y + alto].map(Math.round)).toEqual([lienzo.width, lienzo.height]);
  });

  it("una tarjeta de puntas redondas también trae su fondo", async () => {
    visto = { forma: "suelto", placa: { color: "#f7efda", tinta: [0.1, 0.1, 0.8, 0.9] }, tinta: tintaDe(0.86, [247, 239, 218], 0.98) };
    expect((await poner(128, 64)).placa).toBe("#f7efda");
  });

  it("un escudo o un círculo van enteros, con su forma", async () => {
    for (const forma of ["suelto", "circulo"] as const) {
      visto = { forma, placa: { color: "#0a3a6b", tinta: [0.3, 0.3, 0.7, 0.7] }, tinta: { ...tintaDe(0.04, [10, 58, 107], 0.8), propia: true } };
      expect((await poner(200, 200)).placa).toBe("");
      expect(dibujado.slice(0, 4)).toEqual([0, 0, 200, 200]);
    }
  });

  it("si en la crema se perdería, cambia la placa entera y no se le pone un recuadro atrás", async () => {
    visto = { forma: "suelto", placa: { color: null, tinta: [0, 0, 1, 1] }, tinta: tintaDe(1, [255, 255, 255]) };
    const { placa } = await poner(300, 100);
    expect(placa).toBe("#171126");
  });

  it("si se ve bien, la placa queda crema", async () => {
    visto = { forma: "suelto", placa: { color: null, tinta: [0, 0, 1, 1] }, tinta: tintaDe(0.01, [20, 20, 30]) };
    expect((await poner(300, 100)).placa).toBe("");
  });
});
