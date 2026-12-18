// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que `freeze.ts` mira antes de que baje lo del botón de sellar (`llave-temprana.ts`), en Oficial: a quien ya se sabe que no se le
 * ofrece preparar el aparato no se le hace esperar el toque. Lo que no se sabe cuenta a favor de la oferta.
 */

const h = vi.hoisted(() => ({
  aparato: { enApp: false, puedeSellar: true, tipo: "celular" } as { enApp: boolean; puedeSellar: boolean; tipo: string } | null,
  local: { activacion: "no-se-sabe" } as { activacion: string },
  historia: [] as Array<Record<string, unknown>>,
}));

vi.mock("../llave/bandera", () => ({ armadoDeLlave: () => "1", redDeLaLlave: () => "mainnet" }));
vi.mock("../llave/rp", () => ({ rpDeLaLlave: () => ({ rpId: "localhost", origenes: ["http://localhost:3000"], red: "mainnet" }) }));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => h.aparato, aparatoYaMirado: () => h.aparato }));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { estadoOficialLocal: () => h.local } }));
vi.mock("./history", () => ({ historyOf: () => h.historia }));

const calma = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

/** Lo que baja con la primera pintada, ya con lo suyo pedido. */
async function temprana(): Promise<typeof import("./llave-temprana")> {
  const m = await import("./llave-temprana");
  m.mirarAntes("mainnet");
  await calma();
  return m;
}

beforeEach(() => {
  vi.resetModules();
  h.aparato = { enApp: false, puedeSellar: true, tipo: "celular" };
  h.local = { activacion: "no-se-sabe" };
  h.historia = [];
  localStorage.clear();
});

describe("si la oferta de preparar el aparato sigue en juego, en Oficial", () => {
  it("con una cuenta de la que no se sabe nada, sí: el toque espera", async () => {
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(true);
  });

  it("con la activación anotada por una lectura de antes en este navegador, no, aunque el kit todavía no sepa", async () => {
    const { anotarActivada } = await import("../llave/activada");
    anotarActivada("mainnet", "GAAA", localStorage);
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(false);
    // La de otra persona de este navegador no cuenta.
    expect(m.ofertaEnJuego("mainnet", "GBBB", localStorage)).toBe(true);
  });

  it("si el kit ya sabe sin red que está activada, no, y queda anotada para la página siguiente", async () => {
    h.local = { activacion: "lista" };
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(false);
    const { activadaAntes } = await import("../llave/activada");
    expect(activadaAntes("mainnet", "GAAA", localStorage)).toBe(true);
    // La dirección no queda a la vista en el almacén.
    expect(JSON.stringify({ ...localStorage })).not.toContain("GAAA");
  });

  it("con un sorteo sellado con la cuenta del proveedor en Mis sorteos, no", async () => {
    h.historia = [{ organizer: "GAAA", id: "7", contract: "CREAL" }];
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(false);
  });

  it("con un sorteo sellado con la llave en Mis sorteos, o uno sin sello, sí", async () => {
    h.historia = [
      { organizer: "GAAA", id: "7", contract: "CREAL", llave: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" },
      { organizer: "GAAA", sinSello: true },
    ];
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(true);
  });

  it("con un aparato que ya se sabe que no sirve, no", async () => {
    h.aparato = { enApp: false, puedeSellar: false, tipo: "compu" };
    const m = await temprana();
    expect(m.ofertaEnJuego("mainnet", "GAAA", localStorage)).toBe(false);
  });
});
