// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { leerOfertaDePacks } from "./contrato";
import { pintarLosPacks } from "./en-precios";
import { conPacksEnPrecios, panelDeLosPacks } from "./panel-de-precios";
import arranque from "./en-precios-arranque.ts?raw";

/** Los packs en la página de precios: los números salen del servicio, en la moneda que le toca a cada uno. */

const PACKS = [
  { id: "eventos3", eventos: 3, sorteos: 9, dias: 0, usdc: "1.5", bs: "20" },
  { id: "eventos10", eventos: 10, sorteos: 40, dias: 0, usdc: "4.5", bs: "55" },
];
const oferta = (desde: string, abierto = true) => leerOfertaDePacks({ packs: PACKS.map(({ bs, ...p }) => (abierto ? { ...p, bs } : p)), qr: { abierto }, desde });
const lugar = (): HTMLElement => document.querySelector("[data-packs]") as HTMLElement;
const dice = (): string => lugar().textContent?.replace(/\u00a0/g, " ") ?? "";

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Europe/Madrid" } as Intl.ResolvedDateTimeFormatOptions);
  document.body.innerHTML = panelDeLosPacks((k) => k);
});

it("nace escondido y sin ningún número", () => {
  expect([lugar().hidden, /\d/.test(dice())]).toEqual([true, false]);
});

it("al abrir la página baja solo el arranque: lo demás va aparte, y solo si esta pestaña ve los packs", () => {
  const p = conPacksEnPrecios({ aqui: "precios", clase: "", main: "<section></section>", guiones: ["/a.ts"], hojas: [] }, (k) => k);
  expect(p.guiones).toEqual(["/a.ts", "/src/packs/en-precios-arranque.ts"]);
  expect(arranque.match(/^import .*$/gm)).toEqual(['import { packsALaVista } from "./bandera";']);
});

describe("en la moneda de cada uno", () => {
  it("en Bolivia, bolivianos", () => {
    pintarLosPacks(lugar(), oferta("BO"), "es");
    expect(lugar().hidden).toBe(false);
    for (const t of ["3 eventos", "Bs 20", "10 eventos", "Bs 55", "Bs 5,50 cada uno", "Ahorrás Bs 11", "No vencen. Se paga una sola vez."]) expect(dice()).toContain(t);
  });

  it("desde afuera, dólares, aunque todavía no se atiendan: acá se informa y no se paga", () => {
    pintarLosPacks(lugar(), oferta("ES"), "es");
    expect(dice()).toContain("US$ 4,50");
    expect(dice()).not.toContain("Bs");
    expect(dice()).toContain("Se paga con dólares digitales. No vencen.");
  });

  it("lo que recuerda el aparato manda, sea de quien sea", () => {
    localStorage.setItem("tinkazo.pagar", JSON.stringify({ forma: "qr-bo", persona: "tk:otra" }));
    pintarLosPacks(lugar(), oferta("ES"), "en");
    expect(dice()).toContain("Bs 55");
    expect(dice()).toContain("They never expire.");
  });
});

it("sin packs, esa parte no aparece", () => {
  pintarLosPacks(lugar(), leerOfertaDePacks({}), "es");
  expect(lugar().hidden).toBe(true);
});
