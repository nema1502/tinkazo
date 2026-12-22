import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quién paga la comisión, en el toque de Sellar (#576, `docs/ux.md`, principio 9): `pagaElPortero` decide el margen de la ronda
 * con lo que ya se supo del portero mientras la página estaba quieta (el chequeo de la red lo pregunta cada minuto). El toque no
 * le pregunta nunca: sin nada sabido queda el margen de siempre. Con el portero y la billetera de mentira: nada sale de la prueba.
 */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

const h = vi.hoisted(() => ({ rigio: null as null | { rige: string }, preguntar: vi.fn() }));

vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => ({ kind: "external", address: DIR, submitsItself: true }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));
vi.mock("../stellar/patrocinador", () => ({
  ultimoQueRigio: (g: string) => (g === DIR ? h.rigio : null),
  estadoDelPatrocinio: (...a: unknown[]) => h.preguntar(...a),
}));

beforeEach(() => {
  h.rigio = null;
  h.preguntar.mockReset();
  h.preguntar.mockResolvedValue({ rige: "portero" });
});

describe("quién paga la comisión, sin preguntar en el toque", () => {
  it("con lo que se supo del portero para esta cuenta, decide sin preguntarle", async () => {
    const { pagaElPortero } = await import("./anchor");
    h.rigio = { rige: "portero" };
    expect(await pagaElPortero({})).toBe(true);
    h.rigio = { rige: "pollar" };
    expect(await pagaElPortero({})).toBe(false);
    expect(h.preguntar).not.toHaveBeenCalled();
  });

  it("sin nada sabido de esta cuenta tampoco le pregunta: el margen de siempre", async () => {
    const { pagaElPortero } = await import("./anchor");
    expect(await pagaElPortero({})).toBe(false);
    expect(h.preguntar).not.toHaveBeenCalled();
  });
});
