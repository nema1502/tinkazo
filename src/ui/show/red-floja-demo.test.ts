// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/** El final de la demo cuando no baja lo que va aparte del show. Va en su propio archivo: lo que ya bajó queda guardado para el que sigue. */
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

describe("el final de la demo, con la red floja", () => {
  it("los términos entran con su hoja: sin ella quedan en la página, y no como un botón más en medio de la frase", async () => {
    document.body.innerHTML = `<div id="winner-box"><div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
      <div class="demo-fin"><div class="hero-ctas"><a class="primary" id="btn-proof">Entrar</a></div><p class="hero-terminos">Al entrar aceptás los <a href="/terminos.html">términos</a>.</p></div></div>`;
    Object.assign(document.body.dataset, { mundo: "1", demo: "1" });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    app.frozen = { names: ["Ana Paz", "Beto Ríos"], listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7 } as unknown as typeof app.frozen;
    app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" } as Beacon, winners: [1] };
    const dondeEstan = (): string | undefined => document.querySelector(".hero-terminos")?.parentElement?.className;
    try {
      montarElShow();
      await vi.dynamicImportSettled();
      pantallaDelShow()?.resultado(
        { nombres: ["Ana Paz", "Beto Ríos"], ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false },
        { enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null },
      );
      await vi.dynamicImportSettled();
      await paso();
      expect($("btn-proof").closest(".sg-abajo")).not.toBeNull();
      expect(dondeEstan()).toBe("demo-fin");
      red.cortada = false;
      dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(dondeEstan()).toBe("sg-abajo"));
      // Al cerrar vuelven a su lugar en la página.
      document.querySelector<HTMLButtonElement>(".sg-x")?.click();
      expect(dondeEstan()).toBe("demo-fin");
    } finally {
      delete document.body.dataset.demo;
    }
  });
});
