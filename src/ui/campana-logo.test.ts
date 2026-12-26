// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campana } from "../campana/modelo";
import { LOGO_DE_PRUEBA, huellasGuardadas, logoActual, logoPorHuella } from "../logo-guardado";
import { aBase64, huellaLogo } from "../logo";
import { logoParaElSorteo } from "./campana-logo";

/** El logo que trae una campaña, listo para su sorteo: tal cual si sirve, achicado si es más grande que lo que entra, y si no hay caso, ninguno. */

const h = vi.hoisted(() => ({ achicar: vi.fn() }));
vi.mock("../campana/crear/logo", () => ({ achicarLogo: (...a: unknown[]) => h.achicar(...a), blobDeLogo: () => new Blob([]), depsDelNavegador: () => ({}) }));

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const png = (w: number, alto: number): string => aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(w), ...u32(alto), 8, 2, 0, 0, 0, 0, 0, 0, 0]));
const con = (logo: Campana["empresa"]["logo"]): Campana => ({ empresa: { nombre: "Alcancía Andina", color: "verde", logo } }) as unknown as Campana;

beforeEach(() => {
  localStorage.clear();
  h.achicar.mockReset();
});

describe("el logo de la campaña para su sorteo", () => {
  it("queda guardado para el sorteo, sin quedar puesto ni salir en Tus logos", async () => {
    const huella = await logoParaElSorteo(con({ tipo: LOGO_DE_PRUEBA.t, datos: LOGO_DE_PRUEBA.b }));
    expect(huella).toBe(huellaLogo(LOGO_DE_PRUEBA));
    expect(logoPorHuella(huella)).toEqual(LOGO_DE_PRUEBA);
    expect(logoActual()).toBeNull();
    expect(huellasGuardadas().every((g) => g.oculto)).toBe(true);
    expect(h.achicar).not.toHaveBeenCalled();
  });

  it("uno claro con su placa, que mide más de lo que entra, se achica", async () => {
    h.achicar.mockResolvedValue({ tipo: "image/png", datos: png(512, 512) });
    const huella = await logoParaElSorteo(con({ tipo: "image/png", datos: png(655, 655) }));
    expect(logoPorHuella(huella)).toEqual({ t: "image/png", b: png(512, 512) });
  });

  it("sin logo, o con uno que no se puede abrir, no hay logo y no falla nada", async () => {
    expect(await logoParaElSorteo(con(null))).toBeUndefined();
    h.achicar.mockResolvedValue(null);
    expect(await logoParaElSorteo(con({ tipo: "image/jpeg", datos: "AAAA" }))).toBeUndefined();
    h.achicar.mockRejectedValue(new Error("roto"));
    expect(await logoParaElSorteo(con({ tipo: "image/jpeg", datos: "AAAA" }))).toBeUndefined();
    expect(await logoParaElSorteo({} as Campana)).toBeUndefined();
  });
});
