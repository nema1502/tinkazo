// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** La pantalla grande del mundo no baja (se cortó el wifi, o se publicó otra versión): el toque nunca queda mudo. */
vi.mock("./pantalla", () => {
  throw new Error("no bajó");
});
vi.mock("../../ui/participants", () => ({ parseNames: () => ["Ana Quispe", "Beto Rojas"] }));
vi.mock("../../ui/qr", () => ({ pintarQr: async () => true }));
vi.mock("../../contar", () => ({ contar: () => undefined }));
vi.mock("../sala", () => ({
  CAMBIO_EL_ENLACE: "tinkazo:juntos-enlace",
  CAMBIO_EL_AVISO: "tinkazo:juntos-aviso",
  vanAtrasados: () => false,
  hoyYaNo: () => false,
  hayQueMandarlo: () => false,
  yaSeMando: () => undefined,
  sePuedeSeguir: () => true,
  enlaceDeLaNoche: () => null,
  pedirElEnlace: async () => null,
  terminarLaNoche: async () => undefined,
}));

import { mostrarLista } from "../../ui/sala";
import { invitarAMirar } from "../invitar";
import { botonesDePantalla } from "./boton";

beforeEach(() => {
  document.body.innerHTML = `<button id="abre"></button><input id="prize"><header></header><div id="azulejos"></div>`;
  document.body.dataset.mundo = "1";
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("CompressionStream", undefined);
});
afterEach(() => {
  delete document.body.dataset.mundo;
  vi.unstubAllGlobals();
});

describe("sin la pantalla del mundo", () => {
  it("la lista en grande abre igual, con todos los nombres: no necesita internet", async () => {
    await mostrarLista(document.getElementById("abre"));
    expect([...document.querySelectorAll(".sala-nombres li")].map((x) => x.textContent)).toEqual(["Ana Quispe", "Beto Rojas"]);
  });

  it("invitar a mirar lo dice, y deja probar de nuevo", async () => {
    await invitarAMirar(document.getElementById("abre"));
    expect(document.querySelector(".jv-invitar-estado")?.textContent).toContain("Revisá tu conexión");
    expect(document.querySelector(".jv-invitar-estado + button")?.textContent).toBe("Probar de nuevo");
  });

  it("Pantalla abre la de invitar", async () => {
    const cabecera = document.querySelector("header") as HTMLElement;
    botonesDePantalla(cabecera, null, document.getElementById("azulejos") as HTMLElement, async () => undefined);
    document.getElementById("mundo-pantalla")?.click();
    await vi.waitFor(() => expect(document.querySelector(".jv-invitar-estado")?.textContent).toContain("Revisá tu conexión"));
  });

  it("y casi nunca pasa: baja sola con la página quieta, junto con la lista y la invitación, que solas no la traen", () => {
    const main = readFileSync("src/main.ts", "utf8"), quieta = /setTimeout\(\(\) => \{([^]*?)\}, 4000\);/.exec(main)?.[1] ?? "";
    for (const parte of ["./ui/sala", "./juntos/invitar", "./juntos/mundo/pantalla"]) expect(quieta).toContain(`import("${parte}")`);
    expect(quieta).toMatch(/if \(conMundo\)[^\n]*pantalla/);
  });
});
