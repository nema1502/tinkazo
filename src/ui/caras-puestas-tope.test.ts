// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { TODOS } from "../personajes/retrato";

/** Cada persona pide su retrato, que se moldea en 3D. Con más personas que las que entran en la memoria va la figura sola (#542). */
const { poner, figura } = vi.hoisted(() => ({ poner: vi.fn(), figura: vi.fn() }));
vi.mock("./mundo/retratos", () => ({ prepararRetratos: () => undefined, ponerPersona: poner, ponerFigura: figura }));
const { ponerCaras } = await import("./caras-puestas");

afterEach(() => {
  poner.mockReset();
  figura.mockReset();
  document.body.innerHTML = "";
});

/** Viste una lista de tantas personas, cada una en tantos lugares: cuántos lugares piden un retrato y cuántos quedan con su figura. */
async function visten(personas: number, veces = 1): Promise<{ retratos: number; figuras: number }> {
  const lista = Array.from({ length: personas }, (_, i) => `Ana ${i}`), lugares = Array.from({ length: veces }, () => lista).flat();
  document.body.innerHTML = `<ul>${lugares.map((n) => `<li><span class="cara-persona" data-cara="${n}"></span></li>`).join("")}</ul>`;
  ponerCaras(document.body.firstElementChild as Element, () => lista);
  await vi.waitFor(() => expect(poner.mock.calls.length + figura.mock.calls.length).toBe(lugares.length), { timeout: 20_000 });
  return { retratos: poner.mock.calls.filter((c) => c[3] !== false).length, figuras: figura.mock.calls.length };
}

it("una lista que entra pide los retratos de todos", async () => expect(await visten(TODOS)).toEqual({ retratos: TODOS, figuras: 0 }));
it("la cinta de la espera escribe cada nombre más de una vez, y cuentan las personas", async () => expect(await visten(TODOS / 2 + 1, 2)).toEqual({ retratos: TODOS + 2, figuras: 0 }));
it("con una persona más van todas con su figura, también quien ya tenía su retrato hecho", async () => expect(await visten(TODOS + 1)).toEqual({ retratos: 0, figuras: TODOS + 1 }));
