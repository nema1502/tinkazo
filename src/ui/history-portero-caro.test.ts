// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { errorDeRespuesta } from "../stellar/patrocinador";

/**
 * La red de prueba llena (#716), en Mis sorteos. Guardarlo ahora le pide la grabación al portero, que en Prueba paga hasta
 * 1 XLM por transacción: con la red llena dice que no, y volver a probar no lo arregla. La nota lo dice con la frase del
 * costo, no con "probá de nuevo", y la acción destacada pasa a ser guardarlo pagando con la cuenta. En Oficial, como siempre.
 */

const h = vi.hoisted(() => ({
  terminar: vi.fn(),
  red: "testnet" as "testnet" | "mainnet",
  puede: true,
  who: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY",
}));

vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get network() {
      return { ...real.network, name: h.red };
    },
  };
});
vi.mock("./grabar-sorteo", () => ({ terminarDeGrabar: (...a: unknown[]) => h.terminar(...a) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: h.who }) }));
vi.mock("./sortear-propio", () => ({ sePuedeSortearPagando: async () => h.puede }));

const WHO = h.who;
const caro = () => errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" });

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}

async function pintar(): Promise<void> {
  const { network } = await import("../stellar/config");
  const hist = await import("./history");
  hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7", contract: network.contractId ?? "", porGrabar: true });
  hist.renderHistory(WHO);
}

const guardar = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar]");
const propio = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-grabar-propio]");
const nota = (): string => document.querySelector(".hc-grab-nota")?.textContent ?? "";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.terminar.mockReset();
  h.red = "testnet";
  h.puede = true;
  document.body.innerHTML = seccionDeMisSorteos();
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Guardarlo ahora con la red de prueba llena", () => {
  it("la nota dice que hoy cuesta más de lo que Tinkazo puede pagar, y pagar con la cuenta pasa a ser lo destacado", async () => {
    h.terminar.mockResolvedValueOnce({ estado: "fallo", error: caro() }).mockReturnValue(new Promise(() => undefined));
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(propio()).not.toBeNull());
    expect(nota()).toBe(T.es["errAnchor.porteroCaro"]);
    expect(nota()).not.toContain(T.es.grabNoSePudo);
    // Una sola acción destacada: la que sí guarda.
    expect(propio()?.className).toContain("primary");
    expect(guardar()?.className).not.toContain("primary");
    expect(guardar()?.className).toContain("ghost");
    propio()?.click();
    await vi.waitFor(() => expect(h.terminar).toHaveBeenCalledTimes(2));
    expect(h.terminar.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ pagarConMiCuenta: true }));
    // Al volver a probar, Guardarlo ahora vuelve a ser el de siempre.
    expect(guardar()?.className).toContain("primary");
    expect(guardar()?.className).not.toContain("ghost");
  });

  it("si la cuenta tampoco puede pagarlo, la nota dice qué hacer, y Guardarlo ahora sigue siendo la acción", async () => {
    h.puede = false;
    h.terminar.mockResolvedValue({ estado: "fallo", error: caro() });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(nota()).toBe(T.es.grabCaroMasTarde));
    await vi.waitFor(() => expect(guardar()?.disabled).toBe(false));
    expect(propio()).toBeNull();
    expect(guardar()?.className).toContain("primary");
  });

  it("esa frase está en los dos idiomas, dice cuándo probar y sigue las reglas de escritura", () => {
    expect(T.es.grabCaroMasTarde).toBe("Hoy guardarlo cuesta más de lo que Tinkazo puede pagar. El ganador no cambia. Probá de nuevo más tarde.");
    expect(T.en.grabCaroMasTarde).toBe("Saving it costs more today than Tinkazo can cover. The winner stays the same. Try again later.");
    for (const l of ["es", "en"] as const) expect(String(T[l].grabCaroMasTarde)).not.toMatch(/[;\u00ab\u00bb\u00b7\u2013\u2014\u2192]|--|XLM|testnet/);
    expect(String(T.en.grabCaroMasTarde)).toMatch(/^[\x20-\x7e]+$/);
  });

  it("en Oficial, la nota y los botones de siempre", async () => {
    h.red = "mainnet";
    h.terminar.mockResolvedValue({ estado: "fallo", error: caro() });
    await pintar();
    guardar()?.click();
    await vi.waitFor(() => expect(propio()).not.toBeNull());
    expect(nota()).toBe(T.es.grabNoSePudo);
    expect(guardar()?.className).toContain("primary");
    expect(propio()?.className).not.toContain("primary");
  });
});
