// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { PROOF_VERSION, proofUrl } from "../protocol/proof";

/**
 * Issue #697: los avisos de los eventos de Mis sorteos dicen el nombre tal cual. Un nombre con $& o con una marca de
 * nuestros textos no se vuelve a interpretar, en ningún lugar.
 */

// La cadena no contesta nunca. Si la pregunta se cortaba al sacar la red de mentira, volvía con la página de la prueba ya cerrada.
vi.mock("../stellar/seals", async (original) => ({ ...(await original<typeof import("../stellar/seals")>()), sealsOfAccount: () => new Promise<null>(() => undefined) }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const RARO = "Feria $& $1 $$ {nombre} {e} {n}";

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}
/** El texto con su marca llena, armado sin reemplazos: lo que tiene que decir. */
const lleno = (texto: unknown, marca: string, dato = RARO): string => String(texto).split(marca).join(dato);
const seccion = (): string => document.getElementById("sec-history")?.textContent ?? "";
const tocar = (selector: string): void => {
  const b = document.querySelector<HTMLElement>(selector);
  expect(b, selector).not.toBeNull();
  b?.click();
};

/** Mis sorteos con un sorteo (o ninguno) y un evento con el nombre raro (o ninguno). */
async function pintar(o: { sorteo?: boolean; evento?: boolean } = {}): Promise<{ proof: string }> {
  const { network } = await import("../stellar/config");
  const hist = await import("./history");
  const ev = await import("./eventos");
  const sealedAt = Math.floor(Date.now() / 1000) - 3600;
  const names = ["Ana", "Nora"];
  const contract = network.contractId ?? "";
  const proof = await proofUrl({ v: PROOF_VERSION, names, round: 107, sealedAt, prize: "Bici", net: network.name, contract, id: "7", signature: "ab".repeat(48) });
  if (o.sorteo !== false) hist.remember({ organizer: WHO, listHash: "h7", count: 2, numWinners: 1, round: 107, sealedAt, prize: "Bici", names, winners: ["Ana"], id: "7", contract, proof });
  if (o.evento !== false) ev.guardarEventos(network.name, ev.crearEvento([], WHO, RARO, "e1"));
  hist.renderHistory(WHO);
  return { proof };
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = `<div id="pendiente"></div>${seccionDeMisSorteos()}`;
  // El comprobante sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
  // jsdom no trae `CSS.escape`: los ids de esta prueba no lo necesitan.
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("los avisos de los eventos dicen el nombre tal cual (issue #697)", () => {
  it("al sumar desde el evento, y la tarjeta dice en qué evento está", async () => {
    await pintar();
    tocar("[data-evento-sumar]");
    expect(seccion()).toContain(lleno(T.es.evnSumado, "{nombre}"));
    expect(document.querySelector("#hist-list .hc-en")?.textContent).toBe(lleno(T.es.evnEn, "{e}"));
  });

  it("al sumar desde la tarjeta del sorteo", async () => {
    await pintar();
    const sel = document.querySelector<HTMLSelectElement>("select[data-sumar]");
    expect(sel).not.toBeNull();
    if (sel) sel.value = "e1";
    sel?.dispatchEvent(new Event("change", { bubbles: true }));
    expect(seccion()).toContain(lleno(T.es.evnSumado, "{nombre}"));
  });

  it("al quitar un sorteo del evento", async () => {
    await pintar();
    tocar("[data-evento-sumar]");
    tocar("[data-evento-quitar]");
    expect(seccion()).toContain(lleno(T.es.evnQuitado, "{nombre}"));
  });

  it("al crear un evento, con sorteos para sumar y sin ellos", async () => {
    for (const [sorteo, clave] of [[true, "evnCreadoSumar"], [false, "evnCreado"]] as const) {
      localStorage.clear();
      vi.resetModules();
      document.body.innerHTML = `<div id="pendiente"></div>${seccionDeMisSorteos()}`;
      await pintar({ sorteo, evento: !sorteo });
      const campo = document.getElementById("evn-nuevo-in") as HTMLInputElement | null;
      expect(campo).not.toBeNull();
      if (campo) campo.value = RARO;
      campo?.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      expect(seccion(), clave).toContain(lleno(T.es[clave], "{nombre}"));
    }
  });

  it("al cambiarle el nombre", async () => {
    await pintar();
    const campo = document.getElementById("evn-n-e1") as HTMLInputElement | null;
    expect(campo).not.toBeNull();
    if (campo) campo.value = `${RARO} dos`;
    campo?.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(seccion()).toContain(lleno(T.es.evnRenombrado, "{nombre}", `${RARO} dos`));
  });

  it("el aviso del sorteo sellado sin sortear dice el premio tal cual", async () => {
    const { network } = await import("../stellar/config");
    const hist = await import("./history");
    hist.remember({ organizer: WHO, listHash: "h8", count: 2, numWinners: 1, round: 108, sealedAt: Math.floor(Date.now() / 1000) - 60, prize: RARO, names: ["Ana", "Nora"], id: "8", contract: network.contractId ?? "" });
    hist.renderHistory(WHO);
    expect(document.getElementById("pendiente")?.textContent).toContain(RARO);
  });
});
