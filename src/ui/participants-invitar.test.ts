// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../state";
import { bindParticipants, renderNames } from "./participants";

/** Que lo vean en su celular, al lado de La lista: solo donde el toque lleva a un enlace que se puede mirar. */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const campo = (id: string): HTMLInputElement => document.getElementById(id) as HTMLInputElement;
const seVe = (): boolean => !campo("btn-invitar").hidden;
const poner = (id: string, valor: string): void => {
  campo(id).value = valor;
  campo(id).dispatchEvent(new Event("input", { bubbles: true }));
};
const SELLO = { names: ["Ana", "Beto", "Nora"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Un termo", round: 1_000_000, numWinners: 1 };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  app.frozen = null;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  bindParticipants();
  poner("ta", "Ana\nBeto\nNora");
});

describe("el botón de invitar a mirar", () => {
  it("sale desde dos personas, y se va en un Amigo secreto en cuanto lo es", () => {
    expect(seVe()).toBe(true);
    poner("prize", "Amigo secreto de la oficina");
    expect(seVe()).toBe(true);
    poner("nw", "3");
    expect(seVe()).toBe(false);
    poner("prize", "Un termo");
    expect(seVe()).toBe(true);
  });

  it("con la lista cerrada sin sello no se ofrece, y con el sello sí", () => {
    app.frozen = { ...SELLO };
    renderNames();
    expect(seVe()).toBe(false);
    app.frozen = { ...SELLO, raffleId: 7n };
    renderNames();
    expect(seVe()).toBe(true);
  });

  it("con el enlace del evento ya abierto se queda: desde ahí se termina", () => {
    localStorage.setItem("tinkazo.juntos", "{}");
    app.frozen = { ...SELLO };
    renderNames();
    expect(seVe()).toBe(true);
  });
});
