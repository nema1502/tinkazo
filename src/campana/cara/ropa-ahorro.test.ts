// @vitest-environment jsdom
/** Con ahorro de datos o una conexión de las más lentas, la espera de una campaña no baja el vestidor por su cuenta. */
import { expect, it, vi } from "vitest";
import type { DepsDelCelular } from "../celular";
import { texto } from "../../idioma";
import { ELEGIDO, vestir } from "./cara";
import { estado } from "./estado";

const h = vi.hoisted(() => ({ bajo: vi.fn(), cuida: true }));
vi.mock("./bajar", () => ({ cuidaLosDatos: () => h.cuida, losMunecos: async () => null }));
vi.mock("../../vestidor/en-la-campana", () => (h.bajo(), { ponerse: () => "", seguir: () => undefined }));

it("no baja nada por estar en la espera, ni con la lista sellada, y quien ya había elegido lo tiene igual", async () => {
  const pantalla = document.createElement("div"), quieta = (): Promise<unknown> => new Promise((r) => setTimeout(r, 20));
  pantalla.innerHTML = '<section id="cmp-adentro"><div class="cmp-hero"><p class="cmp-contador"></p></div><p id="cmp-fase"></p></section>';
  Object.assign(estado, { deps: { memoria: localStorage, sala: "AbCdEf12" } as unknown as DepsDelCelular, nombre: null, total: 3 });
  vestir(pantalla);
  await quieta();
  expect(h.bajo).not.toHaveBeenCalled();
  // Con buena conexión, tampoco si la lista ya se selló: no queda nada que elegir.
  h.cuida = false;
  pantalla.querySelector("#cmp-fase")!.textContent = texto("cpSellada");
  vestir(pantalla);
  await quieta();
  expect(h.bajo).not.toHaveBeenCalled();
  h.cuida = true;
  localStorage.setItem(ELEGIDO, "{}");
  vestir(pantalla);
  await vi.waitFor(() => expect(h.bajo).toHaveBeenCalledTimes(1));
});
