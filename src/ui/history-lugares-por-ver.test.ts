// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Issue #641: mientras la sala va mostrando los premios de a uno, la tarjeta de ese sorteo en Mis sorteos no nombra a
 * nadie, ni ofrece Compartir, el comprobante o el registro: todos nombran también a quien gana el premio mayor, que la
 * sala ve al final. Con el último lugar a la vista, la tarjeta se completa. Lo guardado no cambia.
 */

vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: () => undefined }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const TX = "cd".repeat(32);
const GANADORES = ["Ana Rojas", "Beto Mamani", "Cami Quispe"];
const PROOF = "https://tinkazo.app/verificar.html#p=comprobante-de-prueba";

function seccionDeMisSorteos(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  const hasta = html.indexOf("</section>", desde) + "</section>".length;
  return html.slice(desde, hasta);
}

/** Un sorteo de tres premios ya sorteado y guardado, con sus ganadores, su comprobante y su registro. */
async function anotar(): Promise<{ listHash: string; round: number }> {
  const { network } = await import("../stellar/config");
  const fila = {
    organizer: WHO,
    listHash: "ab".repeat(32),
    count: 5,
    numWinners: 3,
    round: 4242,
    sealedAt: Math.floor(Date.now() / 1000) - 600,
    prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro",
    names: [...GANADORES, "Dani Flores", "Eva Choque"],
    winners: [...GANADORES],
    id: "9",
    contract: network.contractId ?? "",
    proof: PROOF,
    drawTx: TX,
    porGrabar: false,
  };
  (await import("./history")).remember(fila);
  return { listHash: fila.listHash, round: fila.round };
}

const lista = (): HTMLElement => document.getElementById("hist-list") as HTMLElement;
/** Adonde lleva cada enlace de la lista, tal cual. */
const enlaces = (): (string | null)[] => [...lista().querySelectorAll("a")].map((a) => a.getAttribute("href"));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = seccionDeMisSorteos();
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Mis sorteos con el sorteo en pantalla y lugares por mostrar (issue #641)", () => {
  it("con 1 de 3 lugares vistos, la tarjeta no nombra a nadie ni ofrece Compartir, el comprobante o el registro", async () => {
    const sorteo = await anotar();
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer((listHash, round) => listHash === sorteo.listHash && round === sorteo.round);
    const hist = await import("./history");
    const { txUrl } = await import("../stellar/config");
    hist.renderHistory(WHO);
    for (const nombre of GANADORES) expect(lista().textContent).not.toContain(nombre);
    expect(enlaces()).not.toContain(txUrl(TX));
    expect(enlaces()).not.toContain(PROOF);
    expect(lista().querySelector("[data-compartir]")).toBeNull();
    expect(lista().querySelector("[data-retomar]")).toBeNull();
    expect(lista().querySelector("[data-rearmar]")).toBeNull();
    expect(document.querySelector("#hist-list [data-evento]")).toBeNull();
    expect(lista().querySelector(".hc-estado")?.textContent).toBe(T.es.histStateEnCurso);
    // El archivo que se baja tampoco los trae.
    const csv = hist.toCsv(WHO);
    for (const nombre of GANADORES) expect(csv).not.toContain(nombre);
    expect(csv).not.toContain(TX);
    // Lo guardado sigue entero, por si la pestaña se cierra.
    expect(hist.historyOf(WHO)[0]?.winners).toEqual(GANADORES);
  });

  it("con el último lugar a la vista, la tarjeta se completa con los nombres, Compartir, el comprobante y el registro", async () => {
    const sorteo = await anotar();
    let faltan = true;
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer((listHash, round) => faltan && listHash === sorteo.listHash && round === sorteo.round);
    const hist = await import("./history");
    const { txUrl } = await import("../stellar/config");
    hist.renderHistory(WHO);
    expect(lista().textContent).not.toContain(GANADORES[0]);
    faltan = false;
    hist.renderHistory(WHO);
    for (const nombre of GANADORES) expect(lista().textContent).toContain(nombre);
    expect(enlaces()).toContain(txUrl(TX));
    expect(enlaces()).toContain(PROOF);
    expect(lista().querySelector("[data-compartir]")).not.toBeNull();
    expect(lista().querySelector(".hc-estado")?.textContent).toBe(T.es.histStateDone);
  });

  it("en otra pestaña tampoco nombra a nadie, y se completa sola cuando la sala termina (issue #663)", async () => {
    const sorteo = await anotar();
    // La pestaña que sortea: su propia copia de los módulos, con el mismo almacén.
    const sala = await import("./lugares-por-ver");
    sala.anotarLugaresPorVer(sorteo);
    vi.resetModules();
    const hist = await import("./history");
    hist.renderHistory(WHO);
    for (const nombre of GANADORES) expect(lista().textContent).not.toContain(nombre);
    expect(enlaces()).not.toContain(PROOF);
    expect(lista().querySelector(".hc-estado")?.textContent).toBe(T.es.histStateEnCurso);
    sala.anotarLugaresPorVer(null);
    for (const nombre of GANADORES) expect(lista().textContent).toContain(nombre);
    expect(enlaces()).toContain(PROOF);
  });

  it("con el resultado en duda ya no se esconde sin salida: sin nombres, con el comprobante y el registro (issue #663)", async () => {
    const sorteo = await anotar();
    const hist = await import("./history");
    const { txUrl } = await import("../stellar/config");
    hist.remember({ ...(hist.historyOf(WHO)[0] as NonNullable<ReturnType<typeof hist.historyOf>[0]>), noCoincide: true });
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer((listHash, round) => listHash === sorteo.listHash && round === sorteo.round);
    hist.renderHistory(WHO);
    // Los lugares que faltaban ya no se van a mostrar: nombrar a esas personas sería dar por bueno un resultado en duda.
    for (const nombre of GANADORES) expect(lista().textContent).not.toContain(nombre);
    expect(lista().textContent).toContain(T.es.grabNoCoincide);
    expect(enlaces()).toEqual(expect.arrayContaining([PROOF, txUrl(TX)]));
    expect(lista().querySelector(".hc-estado")?.textContent).toBe(T.es.histStateDone);
    expect(lista().querySelector("[data-compartir]")).toBeNull();
    expect(lista().querySelector("[data-retomar]")).toBeNull();
  });
});
