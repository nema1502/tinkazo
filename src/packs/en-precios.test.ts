// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerOfertaDePacks } from "./contrato";
import { conLaCuentaDeSiempre, pintarLosPacks } from "./en-precios";
import { conPacksEnPrecios } from "./panel-de-precios";
import arranque from "./en-precios-arranque.ts?raw";
import { losDolaresSeAtienden } from "./dolares-atendidos";

vi.mock("../stellar/compra-config", () => ({ compraConDolaresActiva: () => true }));
vi.mock("../stellar/retiro-config", async (orig) => ({ ...(await orig<typeof import("../stellar/retiro-config")>()), cuentaDelRetiro: () => `G${"A".repeat(55)}` }));

/** Los packs en la página de precios: los números salen del servicio, en la moneda que le toca a cada uno. */

const PACKS = [
  { id: "eventos3", eventos: 3, sorteos: 9, dias: 0, usdc: "1.5", bs: "20" },
  { id: "eventos10", eventos: 10, sorteos: 40, dias: 0, usdc: "4.5", bs: "55" },
];
const oferta = (desde: string, abierto = true) => leerOfertaDePacks({ packs: PACKS.map(({ bs, ...p }) => (abierto ? { ...p, bs } : p)), qr: { abierto }, desde });
const lugar = (): HTMLElement => document.querySelector("[data-packs]") as HTMLElement;
const dice = (): string => lugar().textContent?.replace(/\u00a0/g, " ") ?? "";

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Europe/Madrid" } as Intl.ResolvedDateTimeFormatOptions);
  document.body.innerHTML = conPacksEnPrecios({ aqui: "precios", clase: "", main: "<section></section>", guiones: [], hojas: [] }, (k) => k).main;
});

it("nace escondido y sin ningún número, con todo lo que lo rodea: no deja un hueco", () => {
  expect([lugar().hidden, /\d/.test(dice())]).toEqual([true, false]);
  expect([lugar().parentElement, lugar().id, lugar().classList.contains("s-seccion")]).toEqual([document.body, "packs", true]);
  expect(lugar().querySelector(".packs-panel [data-packs-lista]")).not.toBeNull();
  expect(lugar().querySelector("[hidden]")).toBeNull();
});

it("sus colores son los de la página, que tiene los dos temas: ninguno queda fijo en claro", () => {
  const hojaDePrecios = readFileSync("src/packs/en-precios.css", "utf8");
  const tarjeta = /\.packs-precios > li \{([^}]*)\}/.exec(hojaDePrecios)?.[1] ?? "";
  expect(tarjeta).toContain("background: var(--field)");
  expect(hojaDePrecios).not.toMatch(/#[0-9a-f]{3,8}\b|var\([^)]*,/i);
});

it("al abrir la página baja solo el arranque: lo demás va aparte, y solo si esta pestaña ve los packs", () => {
  const p = conPacksEnPrecios({ aqui: "precios", clase: "", main: "<section></section>", guiones: ["/a.ts"], hojas: [] }, (k) => k);
  expect(p.guiones).toEqual(["/a.ts", "/src/packs/en-precios-arranque.ts"]);
  expect(arranque.match(/^import .*$/gm)).toEqual(['import { packsALaVista } from "./bandera";']);
});

describe("en la moneda de cada uno", () => {
  it("en Bolivia, bolivianos", () => {
    pintarLosPacks(lugar(), oferta("BO"), "es", false);
    expect(lugar().hidden).toBe(false);
    for (const t of ["3 eventos", "Bs 20", "10 eventos", "Bs 55", "Bs 5,50 cada uno", "Ahorrás Bs 11", "No vencen. Se paga una sola vez."]) expect(dice()).toContain(t);
  });

  it("el recomendado va con su color, su etiqueta y la llama, como en la ventana, y una sola vez aunque se pinte de nuevo", () => {
    for (const idioma of ["es", "en"] as const) pintarLosPacks(lugar(), oferta("BO"), idioma, false);
    pintarLosPacks(lugar(), oferta("BO"), "es", false);
    const marcados = [...lugar().querySelectorAll(".packs-recomendado")].map((x) => [x.querySelector("em")?.textContent, x.querySelector("b")?.textContent]);
    expect([marcados, lugar().querySelectorAll(".packs-llama svg").length]).toEqual([[["Recomendado", "10 eventos"]], 1]);
    expect(readFileSync("src/packs/en-precios.css", "utf8")).toMatch(/\.packs-recomendado \{[^}]*background: var\(--magenta\)/);
  });

  it("con tantos eventos como sorteos, todo dice sorteos", () => {
    const sueltos = leerOfertaDePacks({ packs: [12, 40, 75].map((n) => ({ id: `eventos${n}`, eventos: n, sorteos: n, dias: 0, usdc: "2", bs: String(n) })), qr: { abierto: true }, desde: "BO" });
    for (const x of lugar().querySelectorAll("[data-i]")) x.textContent = x.tagName === "H2" ? "Packs de eventos" : "Sumar eventos";
    pintarLosPacks(lugar(), sueltos, "es", false);
    for (const t of ["Packs de sorteos", "40 sorteos", "Sumar sorteos"]) expect(dice()).toContain(t);
    expect(dice()).not.toMatch(/evento|Hasta/);
  });

  it("desde afuera, dólares, si este sitio los atiende", () => {
    pintarLosPacks(lugar(), oferta("ES"), "es", true);
    expect(dice()).toContain("US$ 4,50");
    expect(dice()).not.toContain("Bs");
    expect(dice()).toContain("Se paga con dólares digitales. No vencen.");
  });

  it("si no los atiende, lo único que se puede pagar, y de qué banco es", () => {
    pintarLosPacks(lugar(), oferta("ES"), "es", false);
    expect(dice()).toContain("Bs 55");
    expect(dice()).toContain("Por ahora se paga con un QR de un banco de Bolivia.");
  });

  it("con el QR cerrado y sin dólares no hay nada que pagar: ni precios ni botón. Con dólares, sí", () => {
    for (const desde of ["BO", "ES"]) {
      pintarLosPacks(lugar(), oferta(desde, false), "es", false);
      expect(lugar().hidden).toBe(true);
      pintarLosPacks(lugar(), oferta(desde, false), "es", true);
      expect([lugar().hidden, dice().includes("US$ 4,50")]).toEqual([false, true]);
    }
  });

  it("lo que recuerda el aparato manda, sea de quien sea", () => {
    localStorage.setItem("tinkazo.pagar", JSON.stringify({ forma: "qr-bo", persona: "tk:otra" }));
    pintarLosPacks(lugar(), oferta("ES"), "en", true);
    expect(dice()).toContain("Bs 55");
    expect(dice()).toContain("They never expire.");
  });
});

describe("lo que hoy no se atiende no cuenta", () => {
  it("quien dejó abierta su cuenta de siempre no ve el QR: sin dólares no hay nada que mostrarle", () => {
    expect(conLaCuentaDeSiempre()).toBe(false);
    localStorage.setItem("pollar:abc:session", '{"token":"x"}');
    expect(conLaCuentaDeSiempre()).toBe(true);
    pintarLosPacks(lugar(), oferta("BO"), "es", false, false);
    expect(lugar().hidden).toBe(true);
    pintarLosPacks(lugar(), oferta("BO"), "es", true, false);
    expect([lugar().hidden, dice().includes("US$ 4,50"), dice().includes("Bs")]).toEqual([false, true, false]);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", "{}");
    expect(conLaCuentaDeSiempre()).toBe(false);
  });

  it("los dólares, solo si el servicio dice que los atiende ahora", async () => {
    const dice = { compra: true, venta: true };
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      const ruta = new URL(u).pathname;
      pedidos.push(ruta);
      return new Response(JSON.stringify(ruta === "/v1/patrocinio/cupo" ? { red: "mainnet", pagos: { premio: true, retiro: true, compra: dice.compra, costoRetiro: null, costoPremio: null, enCurso: null } } : { cupon: true, venta: dice.venta }));
    });
    const url = "https://portero.example.org";
    expect(await losDolaresSeAtienden(url, true)).toBe(true);
    expect(pedidos).toHaveLength(2);
    dice.venta = false;
    expect([await losDolaresSeAtienden(url, true), await losDolaresSeAtienden(url, false)]).toEqual([false, true]);
    Object.assign(dice, { compra: false, venta: true });
    expect(await losDolaresSeAtienden(url, true)).toBe(false);
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("sin red")));
    expect(await losDolaresSeAtienden(url, true)).toBe(false);
  });
});

it("sin packs, esa parte no aparece", () => {
  pintarLosPacks(lugar(), leerOfertaDePacks({}), "es", true);
  expect(lugar().hidden).toBe(true);
});
