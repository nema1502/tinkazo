// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_SIN_3D } from "../games/permite3d";

const h = vi.hoisted(() => ({ webgl: true, software: false }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => h.webgl }));
vi.mock("../games/pixi/calidad", async (original) => ({ ...(await original<object>()), dibujaPorSoftware: () => h.software }));

import { elAparatoPuede } from "./aparato";

const equipo = (nucleos: number, memoria: number): void => {
  Object.defineProperty(navigator, "hardwareConcurrency", { value: nucleos, configurable: true });
  Object.defineProperty(navigator, "deviceMemory", { value: memoria, configurable: true });
};

describe("si el aparato vuelve a jugar el juego para el video", () => {
  beforeEach(() => {
    h.webgl = true;
    h.software = false;
    localStorage.clear();
    equipo(8, 8);
  });
  afterEach(() => localStorage.clear());

  it("con placa y memoria, sí", async () => expect(await elAparatoPuede("race")).toBe(true));

  it("donde el show abre en la calidad mínima va el micro: borroso y a veinticuatro cuadros no es para compartir", async () => {
    h.software = true;
    expect(await elAparatoPuede("race")).toBe(false);
    h.software = false;
    equipo(8, 2);
    expect(await elAparatoPuede("race")).toBe(false);
    equipo(2, 8);
    expect(await elAparatoPuede("race")).toBe(false);
    equipo(8, 8);
    localStorage.setItem(CLAVE_SIN_3D, `${Date.now() - 2000} ${Date.now() - 1000}`);
    expect(await elAparatoPuede("race")).toBe(false);
  });

  it("sin WebGL, no", async () => {
    h.webgl = false;
    expect(await elAparatoPuede("race")).toBe(false);
  });
});
