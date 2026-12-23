// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { app } from "../state";
import { laTeclaSePrepara } from "./tecla-del-ejemplo";

const tecla = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
beforeEach(() => {
  document.body.innerHTML = '<button id="btn-freeze" data-i="sigEntrarSellar" aria-disabled="true">Entrar para sellar</button>';
});
afterEach(() => {
  setLang("es");
  app.frozen = null;
});

it("mientras se prepara el ejemplo, la tecla lo dice y no ofrece entrar, en los dos idiomas", () => {
  const toque = vi.fn();
  tecla().addEventListener("click", toque);
  for (const lang of ["es", "en"] as const) {
    setLang(lang);
    laTeclaSePrepara();
    expect(tecla().textContent).toBe(T[lang].demoPreparando);
    expect(tecla().dataset.i).toBe("demoPreparando");
  }
  tecla().click();
  expect(toque).not.toHaveBeenCalled();
});

it("sellado, la tecla es del sello, y si no se pudo sellar vuelve a servir", () => {
  const pintar = vi.fn(), soltar = laTeclaSePrepara();
  app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
  soltar(pintar);
  expect([tecla().disabled, pintar.mock.calls.length]).toEqual([true, 0]);
  app.frozen = null;
  soltar(pintar);
  expect([tecla().disabled, pintar.mock.calls.length]).toEqual([false, 1]);
});
