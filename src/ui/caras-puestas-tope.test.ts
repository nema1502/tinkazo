// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { TODOS } from "../personajes/retrato";

/** Cada lugar pide su retrato, que se moldea en 3D. Con más lugares que los que entran en la memoria va la figura sola (#542). */
const poner = vi.hoisted(() => vi.fn());
vi.mock("./mundo/retratos", () => ({ prepararRetratos: () => undefined, ponerPersona: poner }));
const { ponerCaras } = await import("./caras-puestas");

afterEach(() => {
  poner.mockReset();
  document.body.innerHTML = "";
});

/** Los lugares que ya están vestidos, y si cada uno pide su retrato. */
async function piden(lugares: number): Promise<boolean[]> {
  const lista = Array.from({ length: lugares }, (_, i) => `Ana ${i}`);
  document.body.innerHTML = `<ul>${lista.map((n) => `<li><span class="cara-persona" data-cara="${n}"></span></li>`).join("")}</ul>`;
  ponerCaras(document.body.firstElementChild as Element, () => lista);
  await vi.waitFor(() => expect(poner).toHaveBeenCalledTimes(lugares), { timeout: 20_000 });
  return [...new Set(poner.mock.calls.map((c) => c[3] as boolean))];
}

it("una lista que entra pide los retratos de todos", async () => expect(await piden(TODOS)).toEqual([true]));
it("una más larga queda con la figura de cada uno y no pide ninguno", async () => expect(await piden(TODOS + 1)).toEqual([false]));
