import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Quién paga la comisión, en el toque de Sellar (#576, `docs/ux.md`, principio 9): `pagaElPortero` decide el margen de la ronda
 * con lo que ya se supo del portero mientras la página estaba quieta (el chequeo de la red lo pregunta cada minuto). El toque no
 * le pregunta nunca: si todavía no se supo nada y hay portero, el margen largo. Con el portero y la billetera de mentira: nada sale de la prueba.
 */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

const h = vi.hoisted(() => ({ rigio: null as null | { rige: string }, url: null as string | null, preguntar: vi.fn() }));

vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => ({ kind: "external", address: DIR, submitsItself: true }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));
vi.mock("../stellar/patrocinador", () => ({
  ultimoQueRigio: (g: string) => (g === DIR ? h.rigio : null),
  urlDelPortero: () => h.url,
  estadoDelPatrocinio: (...a: unknown[]) => h.preguntar(...a),
}));

beforeEach(() => {
  h.rigio = null;
  h.url = "https://portero.example";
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

  it("quien toca antes de que se le haya preguntado por su cuenta tampoco espera la pregunta, y recibe el margen largo", async () => {
    const { pagaElPortero } = await import("./anchor");
    expect(await pagaElPortero({})).toBe(true);
    // Pagando con su cuenta el portero no interviene.
    expect(await pagaElPortero({ pagarConMiCuenta: true })).toBe(false);
    // Sin portero en esta red, el margen de siempre.
    h.url = null;
    expect(await pagaElPortero({})).toBe(false);
    expect(h.preguntar).not.toHaveBeenCalled();
  });
});
