// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/** Con la red floja lo que baja aparte puede no llegar: queda un camino a Pagar, y se vuelve a pedir cuando vuelve la red. */
const red = vi.hoisted(() => ({ cortada: true }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
vi.mock("./pagar", async (de) => {
  if (red.cortada) throw new Error("sin red");
  return de();
});

import { app, type Beacon } from "../../state";
import { pantallaDelShow } from "./enganche";
import { montarElShow } from "./show";

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const paso = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("quien ganó, con la red floja", () => {
  it("sin Pagar queda cómo ver los premios, y al volver la red llega Pagar", async () => {
    document.body.innerHTML = `<div id="winner-box"><div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
      <div class="row" id="again-acciones"><button class="primary" id="btn-proof">Compartir</button><button class="ghost" id="btn-again-sin">Otro sorteo</button></div>
      <section id="pagos-box" style="display:block"><ol><li><span class="gan-est pendiente"></span></li></ol></section>
      <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-again-nueva">Cambiar lista</button></div></details></div>`;
    document.body.dataset.mundo = "1";
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    app.frozen = { names: ["Ana Paz", "Beto Ríos"], listHash: "ab", ts: 0, at: "-", prize: "50 USDC", round: 7 } as unknown as typeof app.frozen;
    app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1] };
    montarElShow();
    await vi.dynamicImportSettled();
    pantallaDelShow()?.resultado(
      { nombres: ["Ana Paz", "Beto Ríos"], ganadores: [1], premio: "50 USDC", vistos: [], total: 1, turnos: false, stand: false },
      { enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null },
    );
    await vi.waitFor(() => expect(document.getElementById("sg-ver-premios")?.closest("#mas-resultado .row")).not.toBeNull());
    expect(document.getElementById("sg-pagar")).toBeNull();
    red.cortada = false;
    dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(document.getElementById("sg-pagar")).not.toBeNull());
    await paso();
    expect(document.getElementById("sg-ver-premios")).toBeNull();
  });
});
