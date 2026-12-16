// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Guardarlo ahora, en Mis sorteos (`history.ts`), con un sorteo de una lista sellada con la llave de quien organiza (paquete F,
 * después de la vuelta 4): si el servicio dice que algo de la red quedó archivado, la nota lo dice con su texto propio
 * (`llGrabarArchivado`, por `llave-grabar.ts`), como el sorteo en la pantalla. Sin la bandera, con una lista que no se selló con
 * la llave, o con otro no, el texto de siempre.
 */

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const h = vi.hoisted(() => ({ terminar: vi.fn(), trasLaNota: vi.fn(), quien: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY" }));

vi.mock("./grabar-sorteo", () => ({ terminarDeGrabar: (...a: unknown[]) => h.terminar(...a) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: h.quien }) }));
// El módulo de la llave, que da los textos por la puerta (`cargarLlave`): acá, solo su catálogo.
vi.mock("../llave/carga", async (orig) => ({ ...(await orig<typeof import("../llave/carga")>()), cargarLlave: async () => await import("../llave/textos") }));
// Mis sorteos pregunta por la segunda salida recién después de poner la nota (y su texto de la llave): es la señal de que terminó.
vi.mock("./sortear-propio", () => ({
  sePuedeSortearPagando: async () => {
    h.trasLaNota();
    return false;
  },
}));

const ARCHIVADO_ES = "El ganador ya salió y no cambia. Para guardar el sorteo falta un paso de nuestro lado. Escribinos a hola@tinkazo.app.";

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}

/** La llave anotó en este navegador que el sorteo 7 se selló con ella (como lo hace al quedar sellada). */
async function selladoConLaLlave(): Promise<void> {
  const { network } = await import("../stellar/config");
  const { anotarSelladoConLlave } = await import("../llave/sin-resolver");
  expect(anotarSelladoConLlave(network.name === "mainnet" ? "mainnet" : "testnet", network.contractId ?? "", "7", Date.now(), localStorage)).toBe(true);
}

/** Mis sorteos con el sorteo 7 jugado y sin guardar: se aprieta Guardarlo ahora y se devuelve la nota que queda. */
async function guardarloAhora(error: unknown): Promise<string> {
  h.terminar.mockResolvedValue({ estado: "fallo", error });
  const { network } = await import("../stellar/config");
  const hist = await import("./history");
  hist.remember({ organizer: WHO, listHash: "aa", count: 2, numWinners: 1, round: 100, sealedAt: 1_000, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], id: "7", contract: network.contractId ?? "", porGrabar: true });
  hist.renderHistory(WHO);
  document.querySelector<HTMLButtonElement>("[data-grabar]")?.click();
  await vi.waitFor(() => expect(h.trasLaNota).toHaveBeenCalledTimes(1), { timeout: 5_000 });
  expect(h.terminar).toHaveBeenCalledTimes(1);
  return document.querySelector(".hc-grab-nota")?.textContent ?? "";
}

async function archivado(): Promise<unknown> {
  const { ErrorPortero } = await import("../stellar/patrocinador");
  return new ErrorPortero("no-permitida", 503, { razon: "restaurar" });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  localStorage.clear();
  h.terminar.mockReset();
  h.trasLaNota.mockReset();
  document.body.innerHTML = seccionDeMisSorteos();
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Guardarlo ahora con un sorteo de la llave", () => {
  it("lo archivado se dice con su texto propio", async () => {
    await selladoConLaLlave();
    expect(await guardarloAhora(await archivado())).toBe(ARCHIVADO_ES);
  });

  it("sin la bandera, el texto de siempre", async () => {
    vi.stubEnv("VITE_LLAVE", "");
    await selladoConLaLlave();
    expect(await guardarloAhora(await archivado())).toBe(T.es.grabNoSePudo);
  });

  it("con una lista que no se selló con la llave, el texto de siempre", async () => {
    expect(await guardarloAhora(await archivado())).toBe(T.es.grabNoSePudo);
  });

  it("con otro no, el texto de siempre", async () => {
    await selladoConLaLlave();
    expect(await guardarloAhora(new Error("otro no"))).toBe(T.es.grabNoSePudo);
  });
});
