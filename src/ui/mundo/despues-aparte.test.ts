// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo de después de sellar baja aparte (#854), y con la página de verdad: sin él el lugar funciona entero, y si nunca llega queda la mesa. */
const red = vi.hoisted(() => ({ cortada: false, pedidos: 0, sinCuenta: false, soltar: null as null | (() => void), lenta: false }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../sin-cuenta", async (de) => ({ ...(await de<object>()), sinCuentaElegido: () => red.sinCuenta }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
let soltar: Array<() => void> = [];

async function abrir(lista: readonly string[] = ["Ana Paz", "Beto Ríos", "Carla Soto"]) {
  vi.resetModules();
  vi.doMock("./despues", async () => {
    red.pedidos++;
    if (red.lenta) await new Promise<void>((r) => (red.soltar = r));
    if (red.cortada) throw new Error("sin red");
    return vi.importActual("./despues");
  });
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  $<HTMLTextAreaElement>("ta").value = lista.join("\n");
  participants.renderNames();
  const acciones = { elegir: () => undefined, poner: () => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: () => undefined };
  const ficha = await import("../ficha");
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo"), aparte = await import("./despues-aparte"), { app } = await import("../../state");
  mundo.montarMundo(acciones);
  soltar.push(() => mundo.desmontarMundo(), () => momentos.desmontarMomentos());
  const sellar = (): void => {
    app.frozen = { names: lista, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7 } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
  };
  return { app, aparte, mundo, sellar };
}
const vivo = (): boolean => document.body.hasAttribute("data-mundo-vivo");

beforeEach(() => Object.assign(red, { cortada: false, pedidos: 0, sinCuenta: false, soltar: null, lenta: false }));
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  sessionStorage.clear();
  delete document.body.dataset.demo;
});

describe("lo de después de sellar", () => {
  it("el lugar se arma sin esperarlo, y se le suma al llegar sin tocar lo que está a la vista", async () => {
    red.lenta = true;
    await abrir();
    expect(vivo()).toBe(true);
    expect($("mundo-sigue")).toBeNull();
    const escena = $("mundo-escena"), premios = $("mundo-repisa");
    await vi.waitFor(() => expect(red.soltar).not.toBeNull());
    red.soltar?.();
    await vi.waitFor(() => expect($("mundo-sigue")).not.toBeNull());
    expect($("mundo-escena")).toBe(escena);
    expect($("mundo-repisa")).toBe(premios);
    expect([$("mundo-sigue").hidden, $("mundo-lado").hidden, $("mundo-salieron").hidden]).toEqual([true, true, true]);
    expect(red.pedidos).toBe(1);
  });

  it("con él puesto, al sellar la tecla es la que sigue y no se pide nada más", async () => {
    const { aparte, sellar } = await abrir();
    await aparte.bajarLoDeDespues();
    await vi.waitFor(() => expect($("mundo-sigue")).not.toBeNull());
    sellar();
    await vi.waitFor(() => expect($("mundo-sigue").hidden).toBe(false));
    expect(document.body.hasAttribute("data-mundo-despues")).toBe(true);
    expect(red.pedidos).toBe(1);
  });

  it("si no baja nunca, el lugar sigue entero, y al sellar queda la mesa: nunca una tecla que falta", async () => {
    red.cortada = true;
    const quedan = vi.spyOn(console, "warn").mockImplementation(() => undefined), { aparte, sellar } = await abrir();
    await aparte.bajarLoDeDespues();
    expect(red.pedidos).toBeGreaterThan(1);
    expect(vivo()).toBe(true);
    sellar();
    await vi.waitFor(() => expect(vivo()).toBe(false));
    expect(document.body.dataset.mundo).toBeUndefined();
    expect($("tecla").isConnected).toBe(true);
    quedan.mockRestore();
  });

  it("si vuelve internet antes de sellar, llega", async () => {
    red.cortada = true;
    const { aparte } = await abrir();
    await aparte.bajarLoDeDespues();
    red.cortada = false;
    dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect($("mundo-sigue")).not.toBeNull());
  });

  it("el ejemplo y quien sigue sin cuenta lo esperan: el lugar aparece ya con su línea, y si no baja aparece igual", async () => {
    red.sinCuenta = red.lenta = true;
    await abrir();
    expect(vivo()).toBe(false);
    expect(document.body.hasAttribute("data-mundo-viene")).toBe(true);
    await vi.waitFor(() => expect(red.soltar).not.toBeNull());
    red.soltar?.();
    await vi.waitFor(() => expect(vivo()).toBe(true));
    expect($("mundo-sigue")).not.toBeNull();
    expect(document.body.hasAttribute("data-mundo-viene")).toBe(false);
    for (const f of soltar) f();
    soltar = [];
    Object.assign(red, { lenta: false, cortada: true, sinCuenta: false });
    document.body.dataset.demo = "1";
    await abrir();
    await vi.waitFor(() => expect(vivo()).toBe(true));
  });
});
