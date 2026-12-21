// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * Finalizar el sorteo en el comprobante (issue 588). En la red principal solo lo puede terminar Varial: la cuenta de prueba
 * es de testnet y en esta página no hay sesión de Google ni de correo. Hasta este cambio el botón aparecía siempre y, sin
 * Varial, fallaba con nombres técnicos. Ahora aparece solo si este navegador puede terminarlo, y si no, una línea dice que
 * quien organizó lo termina desde su Tinkazo.
 */

const h = vi.hoisted(() => ({ varial: false, prueba: false }));

vi.mock("./stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("./stellar/wallet-lite")>()),
  freighterInstalled: async () => h.varial,
  guestAvailable: () => h.prueba,
}));

const pagina = readFileSync(join(process.cwd(), "verificar.html"), "utf8");

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});

beforeEach(() => {
  vi.resetModules();
  h.varial = false;
  h.prueba = false;
  history.replaceState(null, "", "/verificar.html?lang=es");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

/** Un sorteo sellado en el contrato de este sitio cuya ronda ya pasó, sin sortear todavía. */
async function ofrecer(): Promise<void> {
  await import("./i18n");
  const { offerToFinish } = await import("./verify");
  const { network } = await import("./stellar/config");
  const r = { veredicto: "pendiente", ronda: 1, ancla: { tipo: "oficial", contrato: { red: network.name, contractId: network.contractId } } };
  await offerToFinish({ id: "7", names: ["Ana", "Beto"] } as never, r as never);
}

const caja = (): HTMLElement => document.getElementById("finish-box") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-finish") as HTMLButtonElement;
const nota = (): HTMLElement => document.getElementById("finish-note") as HTMLElement;

describe("Finalizar el sorteo en el comprobante", () => {
  it("sin Varial y sin la cuenta de prueba no muestra el botón y dice que quien organizó lo termina", async () => {
    await ofrecer();
    expect(caja().style.display).toBe("flex");
    expect(boton().style.display).toBe("none");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
  });

  it("con Varial instalada muestra el botón y ninguna línea", async () => {
    h.varial = true;
    await ofrecer();
    expect(caja().style.display).toBe("flex");
    expect(boton().style.display).not.toBe("none");
    expect(nota().textContent).toBe("");
  });

  it("con la cuenta de prueba de testnet muestra el botón", async () => {
    h.prueba = true;
    await ofrecer();
    expect(boton().style.display).not.toBe("none");
    expect(nota().textContent).toBe("");
  });

  it("si preguntar por Varial falla, cuenta como que no está", async () => {
    const { sePuedeTerminarAca } = await import("./verify");
    const varial = async (): Promise<boolean> => {
      throw new Error("sin extensión");
    };
    expect(await sePuedeTerminarAca({ varial, prueba: () => false })).toBe(false);
  });

  it("la línea no tiene tecnicismos ni nombres de billeteras, en los dos idiomas", () => {
    for (const l of ["es", "en"] as const) {
      const texto = T[l].vFinishOrganiza;
      expect(typeof texto, l).toBe("string");
      expect(texto as string).not.toMatch(/varial|freighter|testnet|wallet|billetera|cadena|chain|contrat|firma|hash|ledger/i);
      // Punto y coma, comillas angulares, punto medio, raya larga y flecha, escritos por su código.
      expect(texto as string).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2192]/);
    }
    expect(T.en.vFinishOrganiza as string).toMatch(/^[\x20-\x7e]*$/);
  });
});
