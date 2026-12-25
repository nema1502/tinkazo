import { afterEach, describe, expect, it, vi } from "vitest";
import { logoEsClaro } from "../campana/crear/logo";
import { abrirLogoDeEmpresa } from "./logo-de-empresa";

/** La campaña y la foto que la empresa manda miran el mismo logo: si una le pone la placa de noche y la otra no, sale de dos formas. */
const LADO = 256;
type Pinta = (x: number, y: number) => readonly number[];
const LOGO = { tipo: "image/png" as const, datos: "AAAA" };
const BLANCO = [255, 255, 255, 255], NARANJA = [240, 140, 40, 255], NEGRO = [20, 20, 20, 255], NADA = [0, 0, 0, 0];

/** Un navegador que abre un logo de 256 por 256 pintado así, y lo lee del tamaño que le pidan. */
function navegador(pinta: Pinta): void {
  vi.stubGlobal("Image", class { src = ""; naturalWidth = LADO; naturalHeight = LADO; decode = async (): Promise<void> => undefined; });
  vi.stubGlobal("createImageBitmap", async () => ({ width: LADO, height: LADO, close: () => undefined }));
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    drawImage: () => undefined,
    getImageData: (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4), k = LADO / width;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pinta((x + 0.5) * k, (y + 0.5) * k), (y * width + x) * 4);
      return { data, width, height };
    },
  }) }) });
}
const enLaFoto = async (): Promise<boolean | undefined> => (await abrirLogoDeEmpresa(LOGO))?.medidas.claro;
const redonda = (x: number, y: number, r: number): boolean => Math.hypot(Math.max(r - x, x - LADO + r, 0), Math.max(r - y, y - LADO + r, 0)) <= r;
const letra = (x: number, y: number): boolean => y > 104 && y < 152 && x > 64 && x < 192;

const CASOS: readonly (readonly [dice: string, pinta: Pinta, lleva: boolean])[] = [
  ["unas letras blancas", (x, y) => (letra(x, y) ? BLANCO : NADA), true],
  ["unas letras negras", (x, y) => (letra(x, y) ? NEGRO : NADA), false],
  ["un círculo blanco con su dibujo", (x, y) => (!redonda(x, y, 128) ? NADA : letra(x, y) ? NARANJA : BLANCO), false],
  ["una placa blanca de esquinas redondas", (x, y) => (!redonda(x, y, 80) ? NADA : letra(x, y) ? NARANJA : BLANCO), false],
  ["un círculo blanco con las letras caladas", (x, y) => (!redonda(x, y, 128) || letra(x, y) ? NADA : BLANCO), true],
];

describe("la placa oscura del logo de una empresa", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../logo-apoyo");
    vi.resetModules();
  });

  it.each(CASOS)("%s: la foto hace lo mismo que la campaña", async (_dice, pinta, lleva) => {
    navegador(pinta);
    expect([await enLaFoto(), await logoEsClaro(LOGO)]).toEqual([lleva, lleva]);
  });

  it("si no baja lo que mira su forma, la foto sale igual, y uno claro va sobre la oscura", async () => {
    vi.resetModules();
    vi.doMock("../logo-apoyo", () => {
      throw new Error("sin red");
    });
    navegador(CASOS[0]![1]);
    const { abrirLogoDeEmpresa: abrir } = await import("./logo-de-empresa");
    expect((await abrir(LOGO))?.medidas.claro).toBe(true);
  });
});
