// @vitest-environment jsdom
/** Quien entró después en otro celular elige su personaje en ese. Acá se la dibuja igual, con su nombre, y el botón de elegir no va. */
import { expect, it, vi } from "vitest";
import { llaveDelCelular } from "../../equipos/celular";
import { setLang, usarTextos } from "../../idioma";
import { TEXTOS_CAMPANA } from "../textos";
import { vestir } from "./cara";
import { estado } from "./estado";

const sala = vi.hoisted(() => ({ preguntas: 0 }));
vi.mock("./bajar", () => ({ cuidaLosDatos: () => false, losMunecos: async () => null }));
vi.mock("../../sala/personaje", () => ({ miPersonaje: async () => (sala.preguntas++, { p: "12", d: "", mira: true }) }));

it("se la dibuja con lo que eligió en el otro, y no se ofrece elegir", async () => {
  history.replaceState(null, "", `#${"c".repeat(22)}`);
  llaveDelCelular("AbCdEf12");
  Object.assign(estado, { deps: { memoria: localStorage, sala: "AbCdEf12", persona: true }, nombre: "Ana" });
  document.body.innerHTML = '<section id="cmp-adentro"><div class="cmp-hero"></div></section>';
  usarTextos(TEXTOS_CAMPANA);
  setLang("es");
  vestir(document.body);
  const { elPuesto } = await import("../../vestidor/registro");
  await vi.waitFor(() => expect(elPuesto()).toBe("12"));
  for (let i = 0; i < 3; i++) vestir(document.body);
  await vi.dynamicImportSettled();
  expect(document.querySelector("button.vst-en-la-sala")).toBeNull();
  // Una sola pregunta, por más que la pantalla se pinte de nuevo.
  expect(sala.preguntas).toBe(1);
});
