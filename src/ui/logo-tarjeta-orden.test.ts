// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/**
 * El resultado en grande con un solo ganador lleva el logo en su tarjeta, en un renglón arriba del nombre. El logo se mide
 * con la letra del nombre (0,9 de ella), y al medirse cambia el alto de la tarjeta: la letra del nombre se vuelve a buscar
 * después, así el nombre entra con el logo ya puesto y no con el renglón vacío de antes.
 */

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
const pasos = vi.hoisted(() => [] as string[]);
vi.mock("./logo-sorteo", () => ({
  piezaEnGrande: () => {
    const p = document.createElement("span") as HTMLElement & { medir?: () => void };
    p.className = "logo-pieza logo-tarjeta";
    p.medir = () => void pasos.push("logo");
    return p;
  },
  hechoConTinkazo: () => document.createElement("span"),
}));

describe("el logo en la tarjeta de quien gana", () => {
  it("la letra del nombre se vuelve a buscar después de medir el logo", async () => {
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Termo", round: 1 } as never;
    app.drawn = { beacon: { round: 1, randomness: "00".repeat(32), signature: "" }, winners: [1] } as never;
    // Cada vez que se busca la letra del nombre, `encajar` la pone en `--letra`.
    const poner = CSSStyleDeclaration.prototype.setProperty;
    vi.spyOn(CSSStyleDeclaration.prototype, "setProperty").mockImplementation(function (this: CSSStyleDeclaration, k: string, v: string | null, p?: string) {
      if (k === "--letra") pasos.push("letra");
      return poner.call(this, k, v, p);
    });
    const { mostrarResultado } = await import("./pantalla");
    // La primera vez que se acomoda la pantalla, en el acto, antes de esperar el enlace.
    const abierta = mostrarResultado("https://tinkazo.app/v#x");
    // Buscar la letra prueba varias: cada búsqueda cuenta una vez.
    const enElActo = pasos.filter((p, i) => p !== pasos[i - 1]);
    await abierta;
    vi.restoreAllMocks();
    expect(document.querySelector(".pantalla-ganador .pantalla-marca .logo-tarjeta")).not.toBeNull();
    // Se busca la letra, se mide el logo con ella, se vuelve a buscar la letra con el logo puesto y el logo se mide otra vez.
    expect(enElActo).toEqual(["letra", "logo", "letra", "logo"]);
  });
});
