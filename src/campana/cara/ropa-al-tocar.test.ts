// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { llaveDelCelular } from "../../equipos/celular";
import { setLang, usarTextos } from "../../idioma";
import { TEXTOS_CAMPANA } from "../textos";
import { vestir } from "./cara";
import { estado } from "./estado";

// En su propio archivo para que otra prueba no haya importado la ventana antes.
const editor = vi.hoisted(() => ({ load: vi.fn(), open: vi.fn(async () => false) }));
vi.mock("../../vestidor/ventana", () => {
  editor.load();
  return { abrirVestidor: editor.open };
});
vi.mock("./bajar", () => ({ cuidaLosDatos: () => false, losMunecos: async () => null }));
vi.mock("../../sala/personaje", () => ({ miPersonaje: async () => ({ p: "12", d: "" }) }));

it("la espera recupera el personaje de la sala sin importar el editor hasta activar el botón", async () => {
  const sala = "AbCdEf12";
  history.replaceState(null, "", `#${"c".repeat(22)}`);
  llaveDelCelular(sala);
  Object.assign(estado, { deps: { memoria: localStorage, sala, persona: true }, nombre: "Ana" });
  document.body.innerHTML = '<section id="cmp-adentro"><div class="cmp-hero"></div></section>';
  usarTextos(TEXTOS_CAMPANA);
  setLang("es");
  vestir(document.body);
  const button = await vi.waitFor(() => {
    const b = document.querySelector<HTMLButtonElement>("button.vst-en-la-sala");
    expect(b?.textContent).toBe("Vestí a tu personaje");
    return b!;
  });
  const { elPuesto } = await import("../../vestidor/registro");
  expect(elPuesto()).toBe("12");
  setLang("en");
  vestir(document.body);
  expect(button.textContent).toBe("Dress your character");
  button.focus();
  expect(document.activeElement).toBe(button);
  await vi.dynamicImportSettled();
  expect(editor.load).not.toHaveBeenCalled();

  button.click();
  await vi.dynamicImportSettled();
  expect(editor.load).toHaveBeenCalledTimes(1);
  expect(editor.open).toHaveBeenCalledTimes(1);
});
