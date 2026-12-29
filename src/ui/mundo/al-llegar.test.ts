// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors.json";
import { network } from "../../stellar/config";
import { cascada } from "../ventanas/cascada-prueba";

/**
 * Lo que el lugar suma al sellar baja aparte (#854), con la página de verdad. Sin eso se sella, se guarda y se sigue igual: la tecla está
 * siempre, el lugar no se desarma, y a quién le tocó se ve en Ver a todos. Lo que llega con la lista ya sellada espera al resultado.
 */
const red = vi.hoisted(() => ({ cortada: false, lenta: false, pedidos: 0, soltar: null as null | (() => void), cuenta: null as string | null }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../wallet-ui", async (de) => ({ ...(await de<object>()), currentSession: () => (red.cuenta ? { address: red.cuenta } : null) }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8"), CLAVE = "tinkazo.mundo.noche", { list: LISTA, list_hash: HUELLA, quicknet } = vectores;
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
let soltar: Array<() => void> = [];
/** Los relojes de cada página se van con ella: un reintento de la anterior contaba como pedido de esta. */
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [];

async function abrir(comoLaPagina = false) {
  vi.resetModules();
  vi.doMock("./al-sellar", async () => {
    red.pedidos++;
    if (red.lenta) await new Promise<void>((r) => (red.soltar = r));
    if (red.cortada) throw new Error("sin red");
    return vi.importActual("./al-sellar");
  });
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  if (!comoLaPagina) $<HTMLTextAreaElement>("ta").value = LISTA.join("\n");
  participants.renderNames();
  const acciones = { elegir: () => undefined, poner: () => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: () => undefined };
  const ficha = await import("../ficha");
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo"), llega = await import("./al-llegar"), { app } = await import("../../state");
  if (comoLaPagina) await mundo.conLoQueSeVeYa();
  mundo.montarMundo(acciones);
  soltar.push(() => mundo.desmontarMundo(), () => momentos.desmontarMomentos());
  const sellar = async (): Promise<void> => {
    app.frozen = { names: LISTA, listHash: HUELLA, ts: 1, at: "-", prize: "1.er premio: Bici, 2.º premio: Termo", round: quicknet.round, numWinners: 2 } as unknown as typeof app.frozen;
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    await otraVuelta();
  };
  const mostrar = async (): Promise<void> => {
    app.drawn = { beacon: { round: quicknet.round, randomness: quicknet.randomness, signature: quicknet.signature }, winners: [0, 1] } as unknown as typeof app.drawn;
    // Ya salieron todos: el botón es Otro sorteo.
    $("btn-again-sin").classList.add("otro-sorteo");
    $("winner-box").style.display = "block";
    await otraVuelta();
  };
  return { app, llega, sellar, mostrar };
}
/** Lo que se ve de la escena: si los premios están, y cuánto lugar se deja para el micro. */
const LUGAR = cascada(["src/ui/mundo/mundo.css", "src/ui/mundo/despues.css"], { ancho: 1366, alto: 768 });
const loQueSeVe = () => {
  const premios = $("mundo-repisa"), gente = document.querySelector(".mu-publico") as HTMLElement;
  return { premios: LUGAR(premios, "display") !== "none", nombres: [...premios.querySelectorAll(".mu-n")].map((n) => n.textContent), quietos: premios.hasAttribute("inert"), paraElMicro: LUGAR(gente, "padding-top") !== null };
};
const ponerPremios = async (): Promise<void> => {
  (await import("./premios-pagina")).escribirPremios([{ premio: "Bici", cuantos: 1 }, { premio: "Termo", cuantos: 1 }]);
  await otraVuelta();
};
/** Los avisos de la página y de sus observadores ya se atendieron. */
const otraVuelta = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
};
const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 20_000, interval: 10 });
const vivo = (): boolean => document.body.hasAttribute("data-mundo-vivo") && document.body.dataset.mundo === "1";
const guardado = (): string | null => sessionStorage.getItem(CLAVE);
const pedida = (): Promise<void> => hasta(() => expect(red.soltar).not.toBeNull());
const tapar = (): (() => Promise<void>) => {
  const espera = document.createElement("div");
  espera.className = "espera";
  document.body.append(espera);
  return async () => {
    espera.remove();
    await otraVuelta();
  };
};

beforeEach(() => {
  Object.assign(red, { cortada: false, lenta: false, pedidos: 0, soltar: null, cuenta: null });
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
});
afterEach(async () => {
  red.soltar?.();
  for (const f of soltar) f();
  soltar = [];
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.useRealTimers();
  for (const reloj of relojes) clearTimeout(reloj);
  relojes = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
  // Lo que ya se había pedido termina de llegar antes de la página que sigue.
  await vi.dynamicImportSettled();
});

describe("sellar antes de que baje", () => {
  it("la tecla que sigue está, el sorteo queda guardado y el lugar no cambia. Lo que llega en la espera se suma con el resultado", async () => {
    red.lenta = true;
    const quejas = vi.spyOn(console, "warn").mockImplementation(() => undefined), { sellar, mostrar } = await abrir();
    await pedida();
    const escena = $("mundo-escena"), tecla = $<HTMLButtonElement>("mundo-sigue");
    expect([vivo(), tecla.hidden]).toEqual([true, true]);
    await sellar();
    expect([vivo(), tecla.hidden, $("mundo-escena") === escena, $("mundo-salieron")]).toEqual([true, false, true, null]);
    expect(guardado()).toContain(HUELLA);
    red.soltar?.();
    await vi.dynamicImportSettled();
    await otraVuelta();
    // Nadie salta al micro ni se corre la escena con la sala esperando el número.
    expect([$("mundo-salieron"), document.querySelector(".mu-micro [data-va]")]).toEqual([null, null]);
    await mostrar();
    await hasta(() => expect($("mundo-salieron")).not.toBeNull());
    expect($("mundo-salieron").children).toHaveLength(2);
    expect([$("mundo-escena") === escena, $("mundo-sigue") === tecla, red.pedidos]).toEqual([true, true, 1]);
    expect(quejas).not.toHaveBeenCalled();
  });

  it("si llegó antes de sellar, la gente sube al micro en el sello, como siempre", async () => {
    const { llega, sellar } = await abrir();
    await llega.bajarLoDeAlSellar();
    await otraVuelta();
    await sellar();
    await hasta(() => expect($("mundo-salieron")?.children).toHaveLength(2));
    await hasta(() => expect(document.querySelector(".mu-micro [data-va]")).not.toBeNull());
  });

  it("no aparece con la espera a la vista ni con el sorteo en marcha: se suma al terminar", async () => {
    red.lenta = true;
    const { app, sellar, mostrar } = await abrir(), marcha = await import("../sorteo-en-marcha");
    await pedida();
    await sellar();
    const destapar = tapar();
    red.soltar?.();
    await vi.dynamicImportSettled();
    await otraVuelta();
    expect($("mundo-salieron")).toBeNull();
    marcha.marcarEnMarcha(app.frozen as object);
    await destapar();
    await mostrar();
    expect($("mundo-salieron")).toBeNull();
    marcha.soltarLaMarcha(app.frozen as object);
    await hasta(() => expect($("mundo-salieron")).not.toBeNull());
  });
});

describe("la espera sin esa parte", () => {
  it("los premios siguen a la vista, sin poder tocarse, y no queda un hueco donde iría el micro. Con la fila puesta se van", async () => {
    red.lenta = true;
    const { sellar, mostrar } = await abrir();
    await pedida();
    await ponerPremios();
    expect(loQueSeVe()).toMatchObject({ premios: true, quietos: false, paraElMicro: false });
    for (const id of ["prize", "nw"]) $<HTMLInputElement>(id).disabled = true;
    await sellar();
    expect(loQueSeVe()).toEqual({ premios: true, nombres: ["Bici", "Termo"], quietos: true, paraElMicro: false });
    // Llega en la espera: no se suma, y nada cambia.
    red.soltar?.();
    await vi.dynamicImportSettled();
    await otraVuelta();
    expect(loQueSeVe()).toEqual({ premios: true, nombres: ["Bici", "Termo"], quietos: true, paraElMicro: false });
    await mostrar();
    await hasta(() => expect($("mundo-salieron")).not.toBeNull());
    expect(loQueSeVe().premios).toBe(false);
  });

  it("si llegó antes, la fila toma su lugar y el micro tiene el suyo, como siempre", async () => {
    const { llega, sellar } = await abrir();
    await llega.bajarLoDeAlSellar();
    await ponerPremios();
    await sellar();
    await hasta(() => expect($("mundo-salieron")?.children).toHaveLength(2));
    expect(loQueSeVe()).toMatchObject({ premios: false, paraElMicro: true });
  });

  it("entre un premio y el que sigue la nota dice a quién le tocó, y con la fila puesta no", async () => {
    red.cortada = true;
    const { app, llega, sellar } = await abrir();
    await sellar();
    // Queda un premio por salir: el botón es Siguiente.
    $("btn-again-sin").className = "primary";
    app.drawn = { beacon: { round: quicknet.round, randomness: quicknet.randomness, signature: quicknet.signature }, winners: [0, 1], revelados: 1 } as unknown as typeof app.drawn;
    $("winner-box").style.display = "block";
    await otraVuelta();
    const nota = (): string => document.querySelector(".mu-nota")?.textContent ?? "";
    expect(nota()).toBe(`Lo que ya salió: Termo, ${LISTA[1]}`);
    red.cortada = false;
    await llega.bajarLoDeAlSellar();
    await hasta(() => expect($("mundo-salieron")).not.toBeNull());
    await hasta(() => expect(nota()).toBe(""));
  });
});

describe("si no baja nunca", () => {
  it("se sella, se guarda y se sigue, y a quién le tocó se ve en Ver a todos", async () => {
    red.cortada = true;
    const { sellar, mostrar } = await abrir();
    await sellar();
    expect([vivo(), $("mundo-sigue").hidden]).toEqual([true, false]);
    await mostrar();
    expect([vivo(), $("mundo-sigue").hidden, $<HTMLButtonElement>("mundo-sigue").disabled]).toEqual([true, false, false]);
    await hasta(() => expect($("mundo-lado-todos")).not.toBeNull());
    expect($("mundo-salieron")).toBeNull();
    expect(guardado()).toContain(quicknet.signature);
  });

  it("se pide dos veces más, nunca con la espera a la vista, y otra al volver internet", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    red.cortada = true;
    const { llega } = await abrir(), pasar = async (): Promise<void> => {
      vi.advanceTimersByTime(llega.OTRA_VEZ_MS[1] as number);
      await vi.dynamicImportSettled();
      await otraVuelta();
    };
    await vi.dynamicImportSettled();
    await otraVuelta();
    expect(red.pedidos).toBe(1);
    const destapar = tapar();
    await pasar();
    expect(red.pedidos).toBe(1);
    await destapar();
    await pasar();
    await pasar();
    expect(red.pedidos).toBe(3);
    await pasar();
    expect(red.pedidos).toBe(3);
    red.cortada = false;
    dispatchEvent(new Event("online"));
    await hasta(() => expect($("mundo-salieron")).not.toBeNull());
    expect(red.pedidos).toBe(4);
  });
});

describe("un lugar que nace con la lista sellada", () => {
  const guardar = (clave = CLAVE): void => sessionStorage.setItem(clave, JSON.stringify({ red: network.name, cuenta: red.cuenta, pila: [], ahora: { sello: { names: LISTA, listHash: HUELLA, ts: 1, at: "-", prize: "Bici", round: quicknet.round, numWinners: 1, raffleId: "7" } } }));

  it("la espera un momento, y si no contesta se arma igual", async () => {
    guardar();
    red.lenta = true;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const viene = abrir(true);
    await pedida();
    await otraVuelta();
    expect(vivo()).toBe(false);
    // Quien recargó en plena espera no puede quedar esperando esto: menos de medio segundo.
    vi.advanceTimersByTime(300);
    const { app } = await viene;
    expect([vivo(), document.body.hasAttribute("data-mundo-viene")]).toEqual([true, false]);
    await hasta(() => expect(app.frozen?.listHash).toBe(HUELLA));
    // El premio que se sortea se ve también así, y no queda el hueco del micro.
    await hasta(() => expect(loQueSeVe()).toEqual({ premios: true, nombres: ["Bici"], quietos: true, paraElMicro: false }));
  });

  it("sin nada guardado no espera, y volver a la herramienta con la lista sellada tampoco la tapa", async () => {
    red.lenta = true;
    const { sellar } = await abrir(true);
    expect(vivo()).toBe(true);
    await sellar();
    document.body.dataset.tab = "historial";
    await hasta(() => expect(vivo()).toBe(false));
    document.body.dataset.tab = "nuevo";
    await hasta(() => expect(vivo()).toBe(true));
    expect([document.body.hasAttribute("data-mundo-viene"), $("mundo-sigue").hidden]).toEqual([false, false]);
  });

  it("lo que esperaba a su cuenta vuelve aunque todavía no haya bajado, sin desarmar nada", async () => {
    red.lenta = true;
    const { app } = await abrir(true), escena = $("mundo-escena");
    red.cuenta = "cuenta-de-ana";
    guardar(`${CLAVE}.${network.name}.${red.cuenta}`);
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: red.cuenta }));
    await hasta(() => expect(app.frozen?.listHash).toBe(HUELLA));
    await hasta(() => expect($("mundo-sigue").hidden).toBe(false));
    expect([vivo(), $("mundo-escena") === escena]).toEqual([true, true]);
  });
});
