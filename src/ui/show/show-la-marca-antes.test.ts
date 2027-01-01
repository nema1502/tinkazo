// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Lo de la marca de quien pone los premios se prepara mientras se arma la lista, y no después del toque de Sellar: el momento del sorteo no espera
 * nada que baje, y sin internet la tiene igual (#749).
 */
const prepara = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./pancarta", () => ({ prepararLaMarca: prepara, pancartaDe: vi.fn() }));

import { guardarLogo, LOGO_DE_PRUEBA, quitarLogo } from "../../logo-guardado";
import { validarLogo } from "../../logo";
import { avisarDeLaMarca } from "../../marca-de-empresa/puesta";
import { app } from "../../state";
import { montarElShow } from "./show";

beforeEach(() => {
  localStorage.clear();
  app.frozen = null;
  document.body.innerHTML = "";
  document.body.dataset.mundo = "1";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  prepara.mockClear();
});
afterEach(() => vi.restoreAllMocks());
const pedidos = async (): Promise<number> => {
  await vi.dynamicImportSettled();
  return prepara.mock.calls.length;
};

it("al llegar la pantalla del show con un logo ya puesto, al ponerlo después y al cambiar algo en Tu marca, sin que nadie haya sellado. Sin logo, nada", async () => {
  void montarElShow();
  expect(await pedidos()).toBe(0);
  guardarLogo(validarLogo(LOGO_DE_PRUEBA)!);
  await vi.waitFor(() => expect(prepara).toHaveBeenCalledExactlyOnceWith(LOGO_DE_PRUEBA), { timeout: 10_000 });
  avisarDeLaMarca();
  expect(await pedidos()).toBe(2);
  void montarElShow();
  expect(await pedidos()).toBe(3);
  expect(app.frozen).toBeNull();
  quitarLogo();
  avisarDeLaMarca();
  expect(await pedidos()).toBe(3);
});
