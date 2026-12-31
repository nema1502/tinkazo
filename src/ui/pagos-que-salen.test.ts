// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { app } from "../state";
import { mostrarPagosDelResultado } from "./pagos-resultado";
import { lugaresPorSortear, sePuedeMarcar } from "./quien-no-esta";

/** El pago salió y la red no contesta: el formulario ya sabe que está hecho (#744). Va en su archivo, porque reemplaza el formulario. */
const h = vi.hoisted(() => ({ estado: "nada" as "nada" | "en-duda" | "pagado", terminar: (): void => undefined, cambiar: (): void => undefined }));
const QUIEN = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: QUIEN, label: "Google" }), entrar: async () => undefined }));
vi.mock("./pagar-premio", () => ({
  pagarPremioEn: () => {
    const suyo = (dice: string) => (f: { puesto: number }): boolean => f.puesto === 0 && h.estado === dice;
    return Object.assign((_f: unknown, _caja: HTMLElement, alTerminar: () => void, alCambiar: () => void) => {
      h.terminar = alTerminar;
      h.cambiar = alCambiar;
    }, { enUso: suyo("en-duda"), sinConfirmar: async (f: { puesto: number }) => suyo("en-duda")(f), pagado: suyo("pagado") });
  },
}));

const caja = (): HTMLElement => document.getElementById("pagos-box") as HTMLElement;
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  app.frozen = app.drawn = null;
});

describe("un pago que salió desde acá", () => {
  it.each([["enseguida", false], ["después de quedar en duda", true]])("%s, cuenta como pagado aunque la red no conteste: ese premio no se sortea de nuevo, tampoco al recargar", async (_, conDuda) => {
    vi.stubEnv("VITE_PAGOS", "1");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("sin red"); }));
    document.body.innerHTML = '<section id="pagos-box" style="display:none"></section>';
    setLang("es");
    h.estado = "nada";
    const cuentas = [0, 1].map(() => Keypair.random().publicKey());
    app.frozen = { names: [...cuentas, "Ana", "Beto", "Caro"], listHash: "ab".repeat(32), ts: 1_793_000_000, at: "", prize: "50 USDC", round: 100, raffleId: 777n };
    app.drawn = { beacon: { round: Math.floor((Date.now() / 1000 - 1_692_803_367) / 3) + 1, randomness: "cd".repeat(32), signature: "ef".repeat(48) }, winners: [0, 1] };
    mostrarPagosDelResultado();
    await vi.waitFor(() => expect(caja().textContent).not.toContain("Consultando"));
    caja().querySelector<HTMLButtonElement>(".gan-pagar")?.click();
    expect(sePuedeMarcar(0)).toBe(true);
    if (conDuda) {
      h.estado = "en-duda";
      h.terminar();
      expect(app.drawn.pagos).toEqual({ 0: "en-duda" });
    }
    h.estado = "pagado";
    h.terminar();
    h.cambiar();
    expect(app.drawn.pagos).toEqual({ 0: "pagado" });
    expect([sePuedeMarcar(0), sePuedeMarcar(1)]).toEqual([false, true]);
    // Se recargó, y el formulario ya no está: queda lo anotado con el resultado.
    h.estado = "nada";
    app.drawn.ausentes = [0, 1];
    mostrarPagosDelResultado();
    await vi.waitFor(() => expect(caja().textContent).not.toContain("Consultando"));
    expect([lugaresPorSortear(), app.drawn.pagos]).toEqual([[1], { 0: "pagado" }]);
  });
});
