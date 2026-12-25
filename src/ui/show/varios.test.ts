// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo de varios ganadores baja aparte (#854): antes del sorteo, solo si hacen falta, y si no llega nunca igual se sabe quién ganó. */
const red = vi.hoisted(() => ({ cortada: false, pedidos: 0, enElShow: false }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
vi.mock("./en-pleno-sorteo", async (de) => ({ ...(await de<object>()), enPlenoSorteo: () => red.enElShow }));

const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna"];
const POR_LUGAR = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera";
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
type Pagina = { app: typeof import("../../state").app; pantalla: import("./enganche").PantallaDelShow; golpe: () => boolean | undefined; varios: typeof import("./varios") };

/** La página con el show recién bajado y `premios` en la lista. */
async function abrir(premios: number): Promise<Pagina> {
  vi.resetModules();
  // En cada página de nuevo: lo que ya bajó una vez queda guardado para la que sigue.
  vi.doMock("./varios-juntos", async () => {
    red.pedidos++;
    if (red.cortada) throw new Error("sin red");
    return vi.importActual("./varios-juntos");
  });
  document.body.innerHTML = `<input id="prize"><input id="nw" type="number" value="${premios}"><div id="winner-box"><div id="winner-cards"></div><p id="grab-estado" style="display:none"></p>
    <div class="row" id="again-acciones"><button class="primary" id="btn-again-sin">Siguiente: Termo</button><button class="ghost" id="btn-proof">Compartir</button></div>
    <details id="mas-resultado"><summary>Más</summary><div class="row"><button id="btn-again-nueva">Cambiar lista</button></div></details></div>`;
  document.body.dataset.mundo = "1";
  const { app } = await import("../../state"), { caraDelShow } = await import("../../games/cara"), { pantallaDelShow } = await import("./enganche"), varios = await import("./varios");
  const montado = (await import("./show")).montarElShow();
  await vi.dynamicImportSettled();
  await montado;
  return { app, varios, pantalla: pantallaDelShow() as Pagina["pantalla"], golpe: () => caraDelShow()?.corona({ nombres: ["Beto Ríos"], personas: [1], desde: null, hace: 0 }) };
}
const sale = ({ app }: Pagina, winners: number[], premio = POR_LUGAR): void => {
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: premio, round: 7, numWinners: winners.length } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" }, winners } as unknown as typeof app.drawn;
};
const unPremioMas = (): void => {
  $<HTMLInputElement>("nw").value = "2";
  $("prize").dispatchEvent(new CustomEvent("tinkazo:premio"));
};
const resultado = (mas: object = {}): import("./enganche").ResultadoParaVer => ({ enlace: Promise.resolve(""), corto: false, volverA: $<HTMLButtonElement>("btn-proof"), vistos: [0], recien: 0, noEsta: null, ...mas });

beforeEach(() => {
  Object.assign(red, { cortada: false, pedidos: 0, enElShow: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  vi.restoreAllMocks();
});

describe("cuándo baja lo de varios ganadores", () => {
  it("con un premio no se pide, y apenas hay dos, sí, una sola vez", async () => {
    const { varios } = await abrir(1);
    expect(red.pedidos).toBe(0);
    unPremioMas();
    await vi.waitFor(() => expect(varios.estaLoDeVarios()).toBe(true));
    unPremioMas();
    await vi.dynamicImportSettled();
    expect(red.pedidos).toBe(1);
  });

  it("con dos premios desde el principio, montar el show termina cuando ya está", async () => {
    const { varios } = await abrir(2);
    expect(varios.estaLoDeVarios()).toBe(true);
  });

  it("entre el toque de Sortear y el resultado no se pide nada, y si no bajó se prueba al volver internet", async () => {
    red.cortada = true;
    const { varios } = await abrir(2);
    expect([varios.estaLoDeVarios(), red.pedidos]).toEqual([false, 1]);
    red.cortada = false;
    red.enElShow = true;
    dispatchEvent(new Event("online"));
    await vi.dynamicImportSettled();
    expect(varios.estaLoDeVarios()).toBe(false);
    red.enElShow = false;
    dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(varios.estaLoDeVarios()).toBe(true));
  });
});

describe("si no llega nunca", () => {
  it("con los tres premios en un juego va el resultado de siempre, y nada queda a medias en la pantalla", async () => {
    red.cortada = true;
    const p = await abrir(3);
    sale(p, [1, 2, 3]);
    const s = { nombres: NOMBRES, ganadores: [1, 2, 3], premio: POR_LUGAR, vistos: [], total: 3, turnos: false, stand: false };
    p.pantalla.empieza(s);
    expect(p.golpe()).toBe(false);
    expect(document.querySelector(".sg")).toBeNull();
    expect(p.pantalla.resultado(s, resultado({ vistos: [0, 1, 2] }))).toBe(false);
    expect(document.querySelector(".sg")).toBeNull();
    // Los botones siguen en la página.
    expect($("btn-proof").closest("#winner-box")).not.toBeNull();
  });

  it("con un premio por juego quien ganó sale en su escena y Siguiente funciona: falta solo la carta del juego", async () => {
    red.cortada = true;
    const p = await abrir(3);
    sale(p, [1, 2, 3]);
    const s = { nombres: NOMBRES, ganadores: [2], premio: POR_LUGAR, lugar: 2, vistos: [], total: 3, turnos: false, stand: false };
    p.pantalla.empieza(s);
    expect(p.golpe()).toBe(true);
    expect(p.pantalla.resultado(s, resultado({ vistos: [1], recien: 1, volverA: $("btn-again-sin") }))).toBe(true);
    expect(document.querySelector(".sg .pantalla-nombre")?.textContent).toBe("Carla Soto");
    expect($("btn-again-sin").closest(".sg-abajo")).not.toBeNull();
    expect(document.querySelector(".cj-carta")).toBeNull();
    // Escape la cierra, como siempre.
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector(".sg")).toBeNull();
  });

  it("en el último premio están los botones de siempre, y no uno para ver a todos que no abre nada", async () => {
    red.cortada = true;
    const p = await abrir(3);
    sale(p, [1, 2, 3]);
    const s = { nombres: NOMBRES, ganadores: [1], premio: POR_LUGAR, lugar: 1, vistos: [2, 1], total: 3, turnos: false, stand: false };
    p.pantalla.empieza(s);
    expect(p.golpe()).toBe(true);
    expect(p.pantalla.resultado(s, resultado({ vistos: [0, 1, 2] }))).toBe(true);
    expect(document.getElementById("sg-ver-todos")).toBeNull();
    expect($("btn-proof").closest(".sg-abajo")).not.toBeNull();
  });

  it("si después se pide ver a todos, se baja en ese momento", async () => {
    red.cortada = true;
    const p = await abrir(3);
    sale(p, [1, 2, 3]);
    const s = { nombres: NOMBRES, ganadores: [1, 2, 3], premio: POR_LUGAR, vistos: [], total: 3, turnos: false, stand: false }, r = resultado({ vistos: [0, 1, 2], verATodos: true });
    expect(p.pantalla.resultado(s, r)).toBe(false);
    red.cortada = false;
    await p.pantalla.loQueFalta?.();
    expect(p.pantalla.resultado(s, r)).toBe(true);
    expect(document.querySelectorAll(".sg-tabla > li")).toHaveLength(3);
  });
});
