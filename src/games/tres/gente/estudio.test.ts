import { afterEach, expect, it, vi } from "vitest";
import type { Clave } from "../../../personajes/clave";
import { postura, type Postura } from "./poses";

/** Un retrato se hace una vez y queda: nadie sale en él con los ojos cerrados. La placa es de mentira y solo importa cómo se posa. */
const posan: { pose: string; ojos: number }[] = [];
vi.mock("three", async (orig) => ({
  ...(await orig<typeof import("three")>()),
  WebGLRenderer: class { domElement = {}; setPixelRatio(): void {} setClearColor(): void {} setSize(): void {} render(): void {} dispose(): void {} forceContextLoss(): void {} },
}));
vi.mock("./gente", async (orig) => ({
  ...(await orig<typeof import("./gente")>()),
  posar: (_g: unknown, pose: "quieto", _t: number, _i: number, como: { arregla?: (p: Postura) => void }) => {
    const p = postura(pose, 0, 0);
    // Como si justo pestañeara.
    if (p.ojos === 0) p.ojos = 1;
    como.arregla?.(p);
    posan.push({ pose, ojos: p.ojos });
  },
}));
const { abrirEstudio } = await import("./estudio");
afterEach(() => vi.unstubAllGlobals());

it("quien está quieto o saluda sale con los ojos abiertos, y quien gana con los suyos de fiesta", () => {
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ clearRect: () => undefined, drawImage: () => undefined, getImageData: () => ({ data: [0, 0, 0, 255] }) }) }) });
  const e = abrirEstudio()!;
  for (const pose of ["quieto", "saluda", "gana"] as const) e.retratar([{ clave: "ana" as Clave, vista: "cara", pose, hora: 0.4, oro: false }], 64, false);
  expect(posan).toEqual([{ pose: "quieto", ojos: 0 }, { pose: "saluda", ojos: 0 }, { pose: "gana", ojos: 2 }]);
  e.soltar();
});
