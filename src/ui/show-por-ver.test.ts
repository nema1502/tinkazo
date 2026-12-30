// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import type { Entry } from "./history";

/**
 * Quién ganó se descubre en el show (#955). Un sorteo que se cortó antes de verlo no lo dice en Mis sorteos, ni en la planilla, ni en el
 * panel de la cuenta: ofrece Ver el show. En otro aparato de la misma cuenta, durante un día, también, con Ver quién ganó a un toque.
 */

const h = vi.hoisted(() => ({ resumeFrozen: vi.fn(), arranca: vi.fn(), libre: true }));
vi.mock("./compartir", () => ({ compartirEvento: () => undefined, compartirSorteo: () => undefined }));
vi.mock("./ver-el-show", () => ({ dejarLugar: () => h.libre, arrancarElShow: () => h.arranca() }));
vi.mock("./freeze", () => ({ resumeFrozen: (...a: unknown[]) => h.resumeFrozen(...a) }));

const WHO = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const TX = "cd".repeat(32), SELLO = "ef".repeat(32);
const PROOF = "https://tinkazo.app/verificar.html#p=comprobante-de-prueba";
const NOMBRES = ["Ana Rojas", "Beto Mamani", "Cami Quispe", "Dani Flores", "Eva Choque"];
const HORA = 3600;
type Dice = (typeof T.es)[keyof typeof T.es] | undefined;

const pagina = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
function seccionDeMisSorteos(): string {
  const desde = pagina.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  return pagina.slice(desde, pagina.indexOf("</section>", desde) + "</section>".length);
}
const hace = (s: number): number => Math.floor(Date.now() / 1000) - s;
/** Un sorteo que se jugó en este aparato, ya guardado. */
const deAca = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "ab".repeat(32), count: 5, numWinners: 1, round: 4242, sealedAt: hace(600), prize: "Bici",
  names: NOMBRES, winners: ["Ana Rojas"], id: "9", proof: PROOF, sealTx: SELLO, drawTx: TX, porGrabar: false, ...mas,
});
/** El mismo, como lo cuenta la cadena en un aparato que no lo jugó. */
const deOtro = (mas: Partial<Entry> = {}): Entry => ({
  organizer: WHO, listHash: "ab".repeat(32), count: 5, numWinners: 1, round: 4242, sealedAt: hace(600), prize: "Bici", id: "9", fromChain: true, winnerIdx: [3], ...mas,
});
const lista = (): HTMLElement => document.getElementById("hist-list") as HTMLElement;
const estado = (): string | null | undefined => lista().querySelector(".hc-estado")?.textContent;
const boton = (dice: Dice): HTMLButtonElement | undefined => [...lista().querySelectorAll("button")].find((b) => b.textContent === dice);
async function pintar(...filas: Entry[]): Promise<typeof import("./history")> {
  const hist = await import("./history");
  localStorage.setItem("tinkazo.history.testnet", JSON.stringify(filas));
  hist.renderHistory(WHO);
  return hist;
}

beforeEach(() => {
  vi.resetModules();
  h.resumeFrozen.mockReset();
  h.libre = true;
  history.replaceState(null, "", "/#mis-sorteos");
  localStorage.clear();
  document.body.innerHTML = `<div id="sec-frozen" style="display:block"></div>${seccionDeMisSorteos()}`;
  // La cadena no contesta: lo que se mira es lo de este navegador.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});
afterEach(() => vi.unstubAllGlobals());

describe("un sorteo que se cortó antes de verlo", () => {
  it("la fila no nombra a nadie: dice que hay un show por ver, con su tecla, y la planilla tampoco lo dice", async () => {
    const hist = await pintar(deAca({ vistos: 0 }));
    expect(lista().textContent).not.toContain("Ana Rojas");
    expect(lista().querySelector(`a[href="${PROOF}"]`)).toBeNull();
    expect(lista().innerHTML).not.toContain(TX);
    expect(estado()).toBe(T.es.histPorVer);
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    // Acá no se ofrece saltearse el show.
    expect(boton(T.es.vVerQuien)).toBeUndefined();
    const csv = hist.toCsv(WHO);
    expect(csv).not.toContain("Ana Rojas");
    expect(csv).not.toContain(PROOF);
  });

  it("Ver el show lo pone en pantalla y lo arranca en el mismo toque", async () => {
    h.arranca.mockReset();
    await pintar(deAca({ vistos: 0 }));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(h.arranca).toHaveBeenCalledTimes(1));
    expect(h.resumeFrozen).toHaveBeenCalledWith(expect.objectContaining({ names: NOMBRES, round: 4242, id: "9" }));
  });

  it("con otro sorteo a medias en la pantalla, Ver el show lleva a ese y no lo pisa", async () => {
    h.libre = false;
    await pintar(deAca({ vistos: 0 }));
    boton(T.es.histVerShow)?.click();
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
    expect(h.resumeFrozen).not.toHaveBeenCalled();
  });

  it("con premios por salir todavía falta el show, y con todos vistos queda como siempre", async () => {
    const tres = { numWinners: 3, prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", winners: NOMBRES.slice(0, 3) };
    await pintar(deAca({ ...tres, vistos: 2 }));
    expect(lista().textContent).not.toContain("Ana Rojas");
    await pintar(deAca({ ...tres, vistos: 3 }));
    for (const n of tres.winners) expect(lista().textContent).toContain(n);
    expect(estado()).toBe(T.es.histStateDone);
    expect(lista().querySelector(`a[href="${PROOF}"]`)).not.toBeNull();
  });

  it("los de antes, que no anotaban cuánto se vio, no cambian", async () => {
    await pintar(deAca());
    expect(lista().textContent).toContain("Ana Rojas");
    expect(estado()).toBe(T.es.histStateDone);
  });

  it("con lo guardado en duda no hay show que ofrecer: la fila lo dice", async () => {
    await pintar(deAca({ vistos: 0, noCoincide: true }));
    expect(boton(T.es.histVerShow)).toBeUndefined();
    expect(lista().textContent).toContain(T.es.grabNoCoincide);
  });
});

describe("un sorteo que se hizo en otro aparato de la misma cuenta", () => {
  it("durante un día no dice quién ganó, y a un toque sí: queda dicho también después", async () => {
    await pintar(deOtro());
    expect(estado()).toBe(T.es.histPorVer);
    expect(lista().querySelector(".hc-meta")?.textContent).not.toMatch(/ganó|puesto|4/i);
    boton(T.es.vVerQuien)?.click();
    expect(estado()).toBe(T.es.histStateDone);
    expect(lista().textContent).toContain(T.es.histWon);
    // Al abrir la página otra vez no lo vuelve a preguntar.
    vi.resetModules();
    document.body.innerHTML = seccionDeMisSorteos();
    await pintar(deOtro());
    expect(estado()).toBe(T.es.histStateDone);
  });

  it("si la lista está en este aparato, primero va Ver el show", async () => {
    await pintar(deOtro({ names: NOMBRES }));
    expect(boton(T.es.histVerShow)?.classList.contains("primary")).toBe(true);
    expect(boton(T.es.vVerQuien)?.classList.contains("ghost")).toBe(true);
  });

  it("pasado un día se ve como siempre", async () => {
    await pintar(deOtro({ sealedAt: hace(25 * HORA) }));
    expect(estado()).toBe(T.es.histStateDone);
  });

  it("un orden de turnos no nombra a nadie en su fila: no cambia", async () => {
    await pintar(deOtro({ prize: "Turnos", numWinners: 5, winnerIdx: [3, 0, 1, 4, 2] }));
    expect(estado()).toBe(T.es.histStateDone);
  });
});

describe("el panel chico de la cuenta", () => {
  it("con el show por ver no ofrece el comprobante, que lo dice", async () => {
    const { calla } = await import("./show-por-ver");
    expect([calla(deAca({ vistos: 0 })), calla(deAca({ vistos: 1 })), calla(deAca())]).toEqual([true, false, false]);
  });
});
