// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROOF_VERSION, proofUrl } from "../protocol/proof";

/**
 * La etiqueta de Sumar un sorteo a un evento se arma con las dos marcas en una sola pasada: un premio que diga {e} o
 * que traiga $& se lee tal cual, y el nombre del evento va en su lugar.
 */

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = seccionDeMisSorteos();
  // El comprobante sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("la etiqueta de sumar un sorteo a un evento", () => {
  it("un premio que dice {e} y $& se lee tal cual, y el evento va en su lugar", async () => {
    const { network } = await import("../stellar/config");
    const { t } = await import("../i18n");
    const ev = await import("./eventos");
    const hist = await import("./history");
    ev.guardarEventos(network.name, ev.crearEvento([], WHO, "Fiesta", "e1"));
    const premio = "Premio {e} $&";
    const sealedAt = Math.floor(Date.now() / 1000) - 3600;
    const names = ["Ana", "Nora"];
    const base = { v: PROOF_VERSION, names, round: 107, sealedAt, prize: premio, net: network.name, contract: network.contractId ?? "", id: "7" };
    const proof = await proofUrl({ ...base, signature: "ab".repeat(48) });
    const entrada = { organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: premio, names, winners: ["Ana"] };
    hist.remember({ ...entrada, id: "7", contract: network.contractId ?? "", proof } as never);
    hist.renderHistory(WHO);
    const boton = document.querySelector<HTMLElement>("#hist-eventos [data-evento-sumar]");
    const [antes = "", despues = ""] = t("evnSumarA").split("{s}");
    expect(boton?.getAttribute("aria-label")).toBe(`${antes}${premio}${despues.replace("{e}", "Fiesta")}`);
  });
});
