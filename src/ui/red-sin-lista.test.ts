// @vitest-environment jsdom
/** Lo que cuesta cerrar una lista se mide para el panel de una empresa antes de que la lista esté en el cuadro (#557). Sin red. */
import { expect, it, vi } from "vitest";

const medidas = vi.hoisted(() => ({ n: 0 }));
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => "GMUESTRA", armarSelloDeMuestra: async () => ({ xdr: "AAAA" }) }));
vi.mock("../stellar/chequeo-red", async (original) => ({
  ...(await original<typeof import("../stellar/chequeo-red")>()),
  chequearRed: async () => (medidas.n++, { nivel: "verde", caso: null, casos: [], costoXlm: 0.95, pagador: "propio", sinInternet: false, sinChequeo: false, red: "testnet", motivo: "", hora: Date.now() }),
}));

it("se mide con el cuadro vacío, y una medida reciente alcanza", async () => {
  document.body.innerHTML = '<div id="names"></div>';
  const { costoDeSellarAhora } = await import("./red");
  expect(await costoDeSellarAhora()).toBe(0.95);
  expect(await costoDeSellarAhora()).toBe(0.95);
  expect(medidas.n).toBe(1);
});
