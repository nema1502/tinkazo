import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quién paga la comisión, en el toque de Sellar (#576, `docs/ux.md`, principio 9): `pagaElPortero` decide el margen de la ronda
 * con lo que ya se supo del portero mientras la página estaba quieta (el chequeo de la red lo pregunta cada minuto). Solo si no se
 * supo nada de esta cuenta le pregunta a él. Con el portero y la billetera de mentira: nada sale de la prueba.
 */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

const h = vi.hoisted(() => ({
  ultimo: null as null | { rige: string },
  preguntar: vi.fn(),
}));

vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => ({ kind: "external", address: DIR, submitsItself: true }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));
vi.mock("../stellar/patrocinador", () => ({
  ultimoEstado: (g: string) => (g === DIR ? h.ultimo : null),
  estadoDelPatrocinio: (...a: unknown[]) => h.preguntar(...a),
}));

beforeEach(() => {
  h.ultimo = null;
  h.preguntar.mockReset();
  h.preguntar.mockResolvedValue({ rige: "portero" });
});

describe("quién paga la comisión, sin preguntar en el toque", () => {
  it("con lo que se supo del portero para esta cuenta, decide sin preguntarle otra vez", async () => {
    const { pagaElPortero } = await import("./anchor");
    h.ultimo = { rige: "portero" };
    expect(await pagaElPortero({})).toBe(true);
    h.ultimo = { rige: "pollar" };
    expect(await pagaElPortero({})).toBe(false);
    expect(h.preguntar).not.toHaveBeenCalled();
  });

  it("sin nada sabido de esta cuenta, le pregunta como siempre", async () => {
    const { pagaElPortero } = await import("./anchor");
    expect(await pagaElPortero({})).toBe(true);
    expect(h.preguntar).toHaveBeenCalledWith(DIR);
  });
});
