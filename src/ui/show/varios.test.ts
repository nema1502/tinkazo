// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Lo de varios ganadores baja aparte (#854): antes del sorteo, solo si hacen falta, y si no llega nunca igual se sabe quién ganó. */
const red = vi.hoisted(() => ({ cortada: false, pedidos: 0, enElShow: false, porVer: false, deQuienMira: false }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: vi.fn(async () => true) }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: vi.fn(async () => null) }));
vi.mock("./en-pleno-sorteo", async (de) => ({ ...(await de<object>()), enPlenoSorteo: (premios = true) => red.enElShow || (premios && !red.deQuienMira && red.porVer) }));

const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto", "Diego Luna"];
const POR_LUGAR = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera";
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
type Pagina = { app: typeof import("../../state").app; pantalla: import("./enganche").PantallaDelShow; golpe: () => boolean | undefined; varios: typeof import("./varios") };

/** La página con el show recién bajado y `premios` en la lista. */
async function abrir(premios: number, deQuienMira = false): Promise<Pagina> {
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
  red.deQuienMira = deQuienMira;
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

/** Pasan veinte segundos, y todo lo que eso movió ya terminó: el pedido contestó y, si falló, el reloj del siguiente está puesto. */
async function veinteSegundos(varios: Pagina["varios"]): Promise<void> {
  vi.advanceTimersByTime(20_000);
  await vi.dynamicImportSettled();
  await varios.adelantarLoDeVarios(false);
  // Quien lo pidió se entera del fallo unos pasos después que quien lo espera acá: se deja terminar esa vuelta entera.
  await new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
}

/**
 * Lo que cada página deja oyendo y esperando se va con ella: si no, la de una prueba anterior volvía a pedir su parte en el medio de esta, y lo
 * que le llegaba quedaba guardado para la nueva.
 */
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [], oyen: Array<() => void> = [];
function seguirLoQueDeja(): void {
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
  for (const de of [document, window]) {
    const poner = de.addEventListener.bind(de) as EventTarget["addEventListener"];
    vi.spyOn(de as EventTarget, "addEventListener").mockImplementation((tipo, f, como) => {
      poner(tipo, f, como);
      oyen.push(() => de.removeEventListener(tipo, f as EventListener, como));
    });
  }
}

beforeEach(() => {
  seguirLoQueDeja();
  Object.assign(red, { cortada: false, pedidos: 0, enElShow: false, porVer: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(async () => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  vi.useRealTimers();
  for (const reloj of relojes) clearTimeout(reloj);
  for (const dejar of oyen) dejar();
  relojes = [];
  oyen = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Lo que ya se había pedido termina de llegar antes de la página que sigue.
  await vi.dynamicImportSettled();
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

describe("con premios por ver", () => {
  it("el celular de quien entra entre un premio y otro lo baja, y la sala que sortea no", async () => {
    red.porVer = true;
    expect((await abrir(2, true)).varios.estaLoDeVarios()).toBe(true);
    expect(red.pedidos).toBe(1);
    expect((await abrir(2)).varios.estaLoDeVarios()).toBe(false);
    expect(red.pedidos).toBe(1);
  });

  it("en ese celular, con un juego a la vista tampoco", async () => {
    red.enElShow = true;
    expect((await abrir(2, true)).varios.estaLoDeVarios()).toBe(false);
    expect(red.pedidos).toBe(0);
  });
});

describe("si hizo falta en pleno sorteo", () => {
  it("se pide solo cuando termina, sin que nadie toque nada", async () => {
    red.enElShow = true;
    const { varios } = await abrir(1);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    unPremioMas();
    vi.advanceTimersByTime(30_000);
    await vi.dynamicImportSettled();
    expect(red.pedidos).toBe(0);
    red.enElShow = false;
    vi.advanceTimersByTime(1_000);
    await varios.adelantarLoDeVarios(false);
    expect([red.pedidos, varios.estaLoDeVarios()]).toEqual([1, true]);
  });
});

describe("si falla", () => {
  it("después de los dos reintentos, otro premio o la conexión que vuelve empiezan de cero", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    red.cortada = true;
    const { varios } = await abrir(2), pasar = (): Promise<void> => veinteSegundos(varios);
    await pasar();
    await pasar();
    // Ya vuelve a andar, y nadie toca nada: no se pide sin fin.
    red.cortada = false;
    await pasar();
    expect(varios.estaLoDeVarios()).toBe(false);
    // Con otro premio falla una vez más, y esa sí tiene quien la repita.
    red.cortada = true;
    unPremioMas();
    await veinteSegundos(varios);
    expect(varios.estaLoDeVarios()).toBe(false);
    red.cortada = false;
    await pasar();
    expect(varios.estaLoDeVarios()).toBe(true);
  });

  it("con la lista sellada se insiste hasta que sale alguien, y sin nada sellado se dice que no bajó", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    red.cortada = true;
    const p = await abrir(2), noBajo = vi.fn(), pasar = (): Promise<void> => veinteSegundos(p.varios);
    (await import("../no-bajo")).alNoBajar(noBajo);
    sale(p, [1, 2]);
    p.app.drawn = null;
    for (let i = 0; i < 5; i++) await pasar();
    expect([red.pedidos, noBajo.mock.calls.length]).toEqual([6, 0]);
    p.app.frozen = null;
    await pasar();
    await pasar();
    expect([red.pedidos, noBajo.mock.calls.length]).toEqual([7, 1]);
    expect((noBajo.mock.calls[0] as [() => boolean])[0]()).toBe(true);
  });

  it("para un reemplazo se insiste aunque sea de un solo premio: se ven también los que ya habían ganado", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const p = await abrir(1);
    sale(p, [1, 2]);
    red.cortada = true;
    p.pantalla.noEstaba({ nombres: ["Beto Ríos"], premio: "1.er premio: Bici, 2.º premio: Termo" });
    // El sorteo de antes ya se soltó, y el que viene es de uno.
    p.app.frozen = p.app.drawn = null;
    await vi.dynamicImportSettled();
    expect([red.pedidos, p.varios.estaLoDeVarios()]).toEqual([1, false]);
    red.cortada = false;
    await veinteSegundos(p.varios);
    expect([red.pedidos, p.varios.estaLoDeVarios()]).toEqual([2, true]);
  });

  it("y la vuelta a pedirlo cae en pleno sorteo, espera a que termine y no se pierde", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    red.cortada = true;
    const { varios } = await abrir(2);
    expect(red.pedidos).toBe(1);
    red.cortada = false;
    red.enElShow = true;
    vi.advanceTimersByTime(60_000);
    await vi.dynamicImportSettled();
    expect([red.pedidos, varios.estaLoDeVarios()]).toEqual([1, false]);
    red.enElShow = false;
    vi.advanceTimersByTime(5_000);
    await varios.adelantarLoDeVarios(false);
    expect(varios.estaLoDeVarios()).toBe(true);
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
