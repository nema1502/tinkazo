// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conLaSesionDeAna, LUGARES, navegadorDeMentira, paginaDeMentira, pantalla, PERSONA, servicioDeMentira, uno } from "./ayuda-de-pruebas";

/**
 * El momento del sorteo, con el predicado de verdad y sin el módulo del ingreso: quien vuelve con la sesión del proveedor de cuentas no lo
 * baja, y era ese módulo el que decía que hay una lista sellada.
 */

vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));

let app: typeof import("../state").app;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  navegadorDeMentira();
  conLaSesionDeAna();
  ({ app } = await import("../state"));
  servicioDeMentira({ "GET /": [[200, { estado: "no", motivo: "cara", lugares: LUGARES }]] });
});
afterEach(async () => {
  Object.assign(app, { frozen: null, drawn: null });
  (await import("./ventana")).cerrarLaVentana();
  (await import("./seguir")).dejarDeSeguir();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("mientras la lista sellada espera su resultado no se abre nada, y con el resultado cerrado sí", async () => {
  (await import("./marcas")).marcar(PERSONA, { volvio: true });
  Object.assign(app, { frozen: { names: ["Ana", "Beto"] }, drawn: null });
  await (await import("./arranque")).arrancar(paginaDeMentira());
  await vi.advanceTimersByTimeAsync(30_000);
  expect(uno(".cf")).toBeNull();
  Object.assign(app, { drawn: { winners: [0], revelados: 1 } });
  await vi.advanceTimersByTimeAsync(1100);
  expect(pantalla()).toBe("cara");
});

it("Tu cuenta tampoco lo ofrece en ese rato, aunque el arranque no haya bajado", async () => {
  Object.assign(app, { frozen: { names: ["Ana", "Beto"] }, drawn: null });
  const caja = document.createElement("div"), { ana } = await import("./ayuda-de-pruebas");
  document.body.append(caja);
  (await import("./tarjeta")).montar(caja, ana());
  expect(caja.hidden).toBe(true);
});
