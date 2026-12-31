// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { app } from "../state";
import { mostrarPagosDelResultado } from "./pagos-resultado";
import { lugaresPorSortear } from "./quien-no-esta";

/** Va en su archivo: el lector de pagos es uno por página, y recuerda por un rato que la red no contestó. */
const cuenta = (): string => Keypair.random().publicKey();
const caja = (): HTMLElement => document.getElementById("pagos-box") as HTMLElement;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  app.frozen = app.drawn = null;
});

describe("lo que se recuerda de los pagos con el resultado (#744)", () => {
  it("lo que ya se sabía de un pago vale mientras la red no contesta: uno pagado queda, y uno en duda hasta que la red dice que no está (#744)", async () => {
    vi.stubEnv("VITE_PAGOS", "1");
    let red = false;
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (!red) throw new TypeError("sin red");
      return new Response("{}", { status: 404 });
    }));
    // Se recargó, y todavía no entró la cuenta que pagó: la red sola no lo reconoce.
    document.body.innerHTML = '<section id="pagos-box" style="display:none"></section>';
    setLang("es");
    app.frozen = { names: [cuenta(), cuenta(), cuenta(), "Ana", "Beto", "Caro"], listHash: "ab".repeat(32), ts: 1_793_000_000, at: "", prize: "50 USDC", round: 100, raffleId: 777n };
    // Una ronda de ahora: el plazo para pagar no venció.
    const round = Math.floor((Date.now() / 1000 - 1_692_803_367) / 3) + 1;
    app.drawn = { beacon: { round, randomness: "cd".repeat(32), signature: "ef".repeat(48) }, winners: [0, 1, 2], ausentes: [0, 1, 2], pagos: { 0: "pagado", 1: "en-duda" } };
    const dicen = (): (string | null)[] => [...caja().querySelectorAll(".gan-est")].map((e) => e.textContent);
    expect(lugaresPorSortear()).toEqual([2]);
    mostrarPagosDelResultado();
    expect(lugaresPorSortear()).toEqual([2]);
    await vi.waitFor(() => expect(dicen()).toEqual(["Sin consulta", "Sin consulta"]));
    expect(lugaresPorSortear()).toEqual([2]);
    red = true;
    await vi.waitFor(() => expect(caja().querySelector<HTMLButtonElement>(".gan-actualizar")?.disabled).toBe(false));
    caja().querySelector<HTMLButtonElement>(".gan-actualizar")?.click();
    await vi.waitFor(() => expect(app.drawn?.pagos).toEqual({ 0: "pagado" }));
    expect([lugaresPorSortear(), dicen()]).toEqual([[1, 2], ["Pendiente"]]);
  });
});
