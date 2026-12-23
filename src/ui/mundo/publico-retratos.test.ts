// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** El retrato llega cuando la prueba dice. */
const banco = vi.hoisted(() => ({ llegan: [] as ((r: unknown[]) => void)[] }));
vi.mock("../../personajes/retrato", () => ({ retratoListo: () => null, hayRetratos: () => true, pedirRetratos: () => new Promise((f) => banco.llegan.push(f)), cuandoSePuede: () => undefined, alDejarlos: () => undefined }));
const { montarPublico } = await import("./publico");

afterEach(() => vi.unstubAllGlobals());

it("si la fila cambia mientras el retrato se dibuja, sale a la medida de donde quedó", async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined }));
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  let ancho = 260;
  const caja = document.createElement("div"), ana = { nombre: "Ana", dice: "Ana", veces: 1, clave: clave("Ana") };
  Object.defineProperties(caja, { clientWidth: { get: () => ancho }, clientHeight: { get: () => ancho / 4 } });
  document.body.replaceChildren(caja);
  const publico = montarPublico(caja, { seVe: () => true, alTocarSinNadie: () => undefined });
  publico.pintar([ana]);
  const f = caja.querySelector(".mu-f") as HTMLElement, antes = parseFloat(f.style.width);
  ancho = 200;
  publico.pintar([ana]);
  const ahora = parseFloat(f.style.width);
  expect(ahora).toBeLessThan(antes);
  banco.llegan[0]?.([Object.assign(document.createElement("canvas"), { width: 512, height: 512 })]);
  for (let i = 0; i < 6; i++) await Promise.resolve();
  expect(caja.querySelector("canvas")?.width).toBe(Math.round(ahora));
  publico.soltar();
});
