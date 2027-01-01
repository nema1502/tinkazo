// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Campana } from "../campana/modelo";
import { LOGO_DE_PRUEBA, huellasGuardadas, logoActual, logoPorHuella } from "../logo-guardado";
import { aBase64, huellaLogo, validarLogo } from "../logo";
import { conSuAire, logoParaElSorteo } from "./campana-logo";

/** El logo que trae una campaña, listo para su sorteo: tal cual si sirve, achicado si es más grande que lo que entra, y si no hay caso, ninguno. */

const h = vi.hoisted(() => ({ achicar: vi.fn(), abrir: vi.fn(), prepara: vi.fn(async () => undefined) }));
vi.mock("./show/pancarta", () => ({ prepararLaMarca: h.prepara }));
vi.mock("../campana/crear/logo", () => ({ achicarLogo: (...a: unknown[]) => h.achicar(...a), blobDeLogo: () => new Blob([]), depsDelNavegador: () => ({ abrir: h.abrir }) }));

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (w: number, alto: number): string => aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(w), ...u32(alto), 8, 2, 0, 0, 0, 0, 0, 0, 0]));
const con = (logo: Campana["empresa"]["logo"]): Campana => ({ empresa: { nombre: "Alcancía Andina", color: "verde", logo } }) as unknown as Campana;

beforeEach(() => {
  localStorage.clear();
  h.achicar.mockReset();
  h.prepara.mockClear();
});

describe("el logo de la campaña para su sorteo", () => {
  it("queda guardado para el sorteo, sin quedar puesto ni salir en Tus logos", async () => {
    const huella = await logoParaElSorteo(con({ tipo: LOGO_DE_PRUEBA.t, datos: LOGO_DE_PRUEBA.b }));
    expect(huella).toBe(huellaLogo(LOGO_DE_PRUEBA));
    expect(logoPorHuella(huella)).toEqual(LOGO_DE_PRUEBA);
    expect(logoActual()).toBeNull();
    expect(huellasGuardadas().every((g) => g.oculto)).toBe(true);
    expect(h.achicar).not.toHaveBeenCalled();
    // Su pancarta se deja hecha acá, al pasar la lista, y no después del toque.
    await vi.waitFor(() => expect(h.prepara).toHaveBeenCalledExactlyOnceWith(LOGO_DE_PRUEBA), { timeout: 10_000 });
  });

  it("uno claro con su placa, que mide más de lo que entra, se achica", async () => {
    h.achicar.mockResolvedValue({ tipo: "image/png", datos: png(512, 512) });
    const huella = await logoParaElSorteo(con({ tipo: "image/png", datos: png(655, 655) }));
    expect(logoPorHuella(huella)).toEqual({ t: "image/png", b: png(512, 512) });
  });

  it("uno de más de 3 a 1 se prepara con su aire y queda para el juego, la foto y el video", async () => {
    h.achicar.mockResolvedValue({ tipo: "image/png", datos: png(512, 171) });
    const huella = await logoParaElSorteo(con({ tipo: "image/png", datos: png(512, 100) }));
    expect(logoPorHuella(huella)).toEqual({ t: "image/png", b: png(512, 171) });
    // Quien lo achica recibe con qué darle su aire.
    expect(h.achicar.mock.calls[0]![1].abrir).not.toBe(h.abrir);
  });

  it("sin logo, o con uno que no se puede abrir, no hay logo y no falla nada", async () => {
    expect(await logoParaElSorteo(con(null))).toBeUndefined();
    h.achicar.mockResolvedValue(null);
    expect(await logoParaElSorteo(con({ tipo: "image/jpeg", datos: "AAAA" }))).toBeUndefined();
    h.achicar.mockRejectedValue(new Error("roto"));
    expect(await logoParaElSorteo(con({ tipo: "image/jpeg", datos: "AAAA" }))).toBeUndefined();
    expect(await logoParaElSorteo({} as Campana)).toBeUndefined();
    await vi.dynamicImportSettled();
    expect(h.prepara).not.toHaveBeenCalled();
  });
});

describe("uno muy estirado, que en un sorteo no entra tal cual", () => {
  /** Un lienzo de mentira: anota lo que se pinta, y en las puntas tiene ese color. */
  const lienzoDe = (puntas: readonly number[]) => {
    const pasos: unknown[][] = [], c = { fillStyle: "", drawImage: (_: unknown, ...n: number[]) => void pasos.push(["logo", ...n]), fillRect: (...n: number[]) => void pasos.push([c.fillStyle, ...n]), getImageData: () => ({ data: puntas }) };
    const lienzo = { width: 0, height: 0, getContext: () => c };
    vi.spyOn(document, "createElement").mockReturnValue(lienzo as unknown as HTMLCanvasElement);
    return { pasos, lienzo };
  };
  const deps = (ancho: number, alto: number) => ({ abrir: async () => ({ imagen: {} as CanvasImageSource, ancho, alto }), dibujar: async () => null, bytes: async () => new Uint8Array() });
  afterEach(() => vi.restoreAllMocks());

  it("queda en el medio, sin deformarse, con aire hasta la forma más estirada que entra", async () => {
    for (const [ancho, alto, w, h, x, y, dw, dh] of [[500, 100, 500, 167, 0, 33, 500, 100], [80, 400, 134, 400, 27, 0, 80, 400], [8000, 800, 512, 171, 0, 60, 512, 51]] as const) {
      const { pasos, lienzo } = lienzoDe([0, 0, 0, 0]), a = await conSuAire(deps(ancho, alto)).abrir(new Blob([]));
      expect(a).toMatchObject({ ancho: w, alto: h });
      expect([lienzo.width, lienzo.height]).toEqual([w, h]);
      expect(pasos).toEqual([["logo", x, y, dw, dh]]);
      expect(validarLogo({ t: "image/png", b: png(w, h) })).not.toBeNull();
      vi.restoreAllMocks();
    }
  });

  it("el aire es transparente también con un fondo de un color: unas letras negras adentro de un marco negro no quedan tapadas", async () => {
    for (const puntas of [[20, 110, 80, 255], [0, 0, 0, 255]]) {
      const { pasos } = lienzoDe(puntas);
      await conSuAire(deps(500, 100)).abrir(new Blob([]));
      expect(pasos).toEqual([["logo", 0, 33, 500, 100]]);
      vi.restoreAllMocks();
    }
  });

  it("uno que ya entra no se toca", async () => {
    const { pasos } = lienzoDe([20, 110, 80, 255]);
    expect(await conSuAire(deps(655, 655)).abrir(new Blob([]))).toEqual({ imagen: {}, ancho: 655, alto: 655 });
    expect(pasos).toHaveLength(0);
  });
});
