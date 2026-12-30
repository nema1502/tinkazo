// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors.json";
import { roundTime } from "../../protocol/quicknet";
import { network } from "../../stellar/config";
import type { Entry } from "../history";

/**
 * Se cierra la compu con un sorteo empezado, o con la lista armada, y se vuelve (#744). Con la página de verdad: cada `cargar` es una
 * pestaña nueva, que conserva solo lo del aparato. Lo simulado es quién está adentro.
 */
const h = vi.hoisted(() => ({ cuenta: null as string | null, aMano: false, grabar: vi.fn(), yaQuedo: vi.fn() }));
vi.mock("../grabar-sorteo", async (orig) => ({ ...(await orig<typeof import("../grabar-sorteo")>()), grabarElSorteo: h.grabar, loQueYaQuedo: h.yaQuedo }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));
vi.mock("../wallet-ui", async (orig) => ({ ...(await orig<typeof import("../wallet-ui")>()), currentSession: () => (h.cuenta ? { address: h.cuenta, ...(h.aMano ? { aMano: true } : {}) } : null) }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const { list: LISTA, list_hash: HUELLA, quicknet } = vectores;
const [ANA, BETO] = ["cuenta-de-ana", "cuenta-de-beto"];
/** Tres premios: la sala ve primero el Termo y al final la Bici. */
const PREMIOS = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";
const hasta = (f: () => void | Promise<void>): Promise<void> => vi.waitFor(f, { timeout: 20_000, interval: 10 });
const escrito = (): string => $<HTMLTextAreaElement>("ta").value;

let soltar: Array<() => void> = [];
/** Lo que cada pestaña oye de la página: al cerrarla deja de oír. */
let oidos: Array<() => void> = [];
function oirDeEstaPestana(): void {
  for (const de of [document, window]) {
    const oir = de.addEventListener.bind(de) as (...a: Parameters<typeof window.addEventListener>) => void;
    vi.spyOn(de as Window, "addEventListener").mockImplementation((...a: Parameters<typeof window.addEventListener>) => {
      oidos.push(() => de.removeEventListener(a[0], a[1], a[2]));
      oir(...a);
    });
  }
}
interface Pagina {
  app: typeof import("../../state").app;
  hist: typeof import("../history");
  entra: (cuenta: string | null) => void;
  sale: (mas?: { borra?: boolean; ademas?: string[] }) => void;
}
/** Lo último de una pestaña es guardar lo suyo. */
function cerrarLaPestana(): void {
  for (const f of soltar) f();
  dispatchEvent(new Event("pagehide"));
  for (const f of oidos) f();
  soltar = oidos = [];
}
/** Una pestaña nueva en el mismo aparato, con la cuenta que entra. `recarga`: es la misma, que conserva lo suyo. */
async function cargar(cuenta: string | null = ANA, recarga = false): Promise<Pagina> {
  cerrarLaPestana();
  if (!recarga) sessionStorage.clear();
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  // En la página, la cuenta y el sello ya están cuando baja lo de este aparato. Pedidos a la vez, uno veía al otro a medio armar.
  await import("../wallet-ui");
  await import("../draw");
  (await import("../lo-de-este-aparato")).conQueSeTrae(() => import("../en-este-aparato"));
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  const acciones = { elegir: () => undefined, poner: () => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: () => undefined };
  const ficha = await import("../ficha");
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo");
  mundo.montarMundo(acciones);
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
  const { app } = await import("../../state"), { alSalirDeLaCuenta } = await import("../noche-guardada"), hist = await import("../history");
  const entra = (c: string | null): void => {
    h.cuenta = c;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: c }));
    hist.renderHistory(c);
  };
  const sale = (mas: { borra?: boolean; ademas?: string[] } = {}): void => {
    const era = h.cuenta;
    h.cuenta = null;
    alSalirDeLaCuenta(era, false, mas);
    entra(null);
  };
  if (cuenta) entra(cuenta);
  return { app, hist, entra, sale };
}
const fila = (mas: Partial<Entry> = {}): Entry => ({ organizer: ANA, listHash: HUELLA, count: LISTA.length, numWinners: 3, round: quicknet.round, sealedAt: Math.floor(Date.now() / 1000) - 60, prize: PREMIOS, names: LISTA, id: "7", contract: network.contractId ?? "", ...mas });
/** Quienes ganaron en el orden de los premios sellados: Bici, Polera y Termo. */
const GANARON = [4, 11, 3];
const sorteado = (vistos: number, mas: Partial<Entry> = {}): Entry => fila({ winners: GANARON.map((i) => LISTA[i] as string), porGrabar: false, vistos, firma: quicknet.signature, ...mas });
const retomarlo = async (): Promise<void> => {
  await hasta(() => expect(document.querySelector("[data-retomar-pendiente]")).not.toBeNull());
  document.querySelector<HTMLElement>("[data-retomar-pendiente]")?.click();
};

beforeEach(() => {
  h.cuenta = null;
  h.aMano = false;
  h.grabar.mockReset().mockResolvedValue({ estado: "guardado", txHash: "ef".repeat(32) });
  h.yaQuedo.mockReset().mockResolvedValue(null);
  oirDeEstaPestana();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  HTMLElement.prototype.scrollTo ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width") || q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(async () => {
  // El resultado se anota en Mis sorteos cuando ese módulo baja: si llega tarde, la fila le quedaría a la prueba que sigue.
  await vi.dynamicImportSettled();
  cerrarLaPestana();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("se cierra la compu con el sorteo empezado", () => {
  it("con un premio visto, Retomarlo lo da por visto y sigue con el que falta, también sin internet", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(1));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn?.winners).toEqual(GANARON));
    expect(p.app.drawn).toMatchObject({ revelados: 1, guardado: true });
    const tarjetas = $("winner-cards").textContent ?? "";
    expect(tarjetas).toContain(LISTA[3]);
    for (const i of [4, 11]) expect(tarjetas).not.toContain(LISTA[i]);
    await hasta(() => expect($("pendiente").style.display).toBe("none"));
  });

  it("quien se marcó como que no está sigue marcado, y su premio se sortea de nuevo al final", async () => {
    const p = await cargar();
    // El Termo ya salió, y quien lo ganó no estaba.
    p.hist.remember(sorteado(1, { ausentes: [2] }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn?.winners).toEqual(GANARON));
    const { lugaresPorSortear } = await import("../quien-no-esta");
    expect(lugaresPorSortear()).toEqual([2]);
    expect(p.hist.historyOf(ANA)[0]?.ausentes).toEqual([2]);
  });

  it("con todo mostrado y alguien que no estaba, Retomarlo trae el resultado para sortear de nuevo su premio, una sola vez", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3, { ausentes: [2] }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn?.winners).toEqual(GANARON));
    const { lugaresPorSortear } = await import("../quien-no-esta");
    expect(lugaresPorSortear()).toEqual([2]);
    (await import("../draw")).newDraw("ausente");
    expect(p.hist.historyOf(ANA)[0]).toMatchObject({ ausentes: [2], dejado: true });
    // Si la compu se apaga antes de sellar, la lista sin quienes ganaron vuelve al abrir, y el sorteo de antes no se ofrece otra vez.
    const quedan = escrito();
    expect(quedan.split("\n")).not.toContain(LISTA[3]);
    await cargar();
    expect(escrito()).toBe(quedan);
    expect(document.querySelector("[data-retomar-pendiente]")).toBeNull();
  });

  /** Lo que dice la página de la grabación, y si algo pide tocar. */
  const laGrabacion = (): unknown[] => {
    const caja = document.getElementById("grab-estado") ?? $("draw-status");
    return [caja.dataset.grabacion, caja.classList.contains("bad"), $<HTMLButtonElement>("btn-draw").textContent];
  };
  it.each([
    ["se guarda solo, sin avisar nada", null, 1],
    ["si la cadena ya lo tenía, no se manda otra vez", { estado: "guardado", txHash: "ef".repeat(32) }, 0],
  ])("con un premio visto y sin guardar, %s", async (_que, yaQuedo, veces) => {
    h.yaQuedo.mockResolvedValue(yaQuedo);
    const p = await cargar(), errores: unknown[] = [];
    const mira = new MutationObserver(() => laGrabacion()[1] && errores.push(laGrabacion()));
    mira.observe(document.body, { subtree: true, childList: true, attributes: true });
    p.hist.remember(sorteado(1, { porGrabar: true }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn).toMatchObject({ revelados: 1, guardado: true, drawTx: "ef".repeat(32) }));
    expect(laGrabacion().slice(0, 2)).toEqual(["guardado", false]);
    expect(errores).toEqual([]);
    expect(h.grabar).toHaveBeenCalledTimes(veces);
    await hasta(() => expect(p.hist.historyOf(ANA)[0]).toMatchObject({ porGrabar: false, vistos: 1 }));
    mira.disconnect();
  });

  it("con la billetera propia, lo que falta aprobar se dice con calma y sin abrir nada", async () => {
    h.aMano = true;
    const p = await cargar();
    p.hist.remember(sorteado(1, { porGrabar: true }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(laGrabacion()).toEqual(["aprobar", false, "Guardar el sorteo"]));
    expect(h.grabar).not.toHaveBeenCalled();
  });

  it.each([
    ["un juego para cada premio igual", "Llavero", false, 3],
    ["todos los premios distintos en un juego", PREMIOS, true, 1],
  ])("con todo visto, a los celulares se les dice lo mismo que antes de cerrar: %s", async (_que, prize, enUnJuego, shows) => {
    const p = await cargar(), mostro = vi.fn();
    localStorage.setItem("tinkazo.en-un-juego", JSON.stringify([[`${HUELLA}:${quicknet.round}`, enUnJuego]]));
    (await import("../../juntos/puente")).escucharAlSorteo({ empieza: () => undefined, mostro });
    p.hist.remember(sorteado(3, { prize, ausentes: [2] }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn?.winners).toEqual(GANARON));
    expect(mostro.mock.calls.map(([, n]) => n as number)).toEqual([shows]);
    (await import("../../juntos/puente")).escucharAlSorteo(null);
  });

  it("con premios iguales y uno visto, los que faltan siguen de a uno", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(1, { prize: "Llavero" }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.drawn).toMatchObject({ revelados: 1 }));
    expect(p.app.frozen?.enUnJuego).toBe(false);
  });

  it("con el juego a medias vuelve la lista cerrada, sin decir quién ganó, y sale su juego", async () => {
    const p = await cargar();
    localStorage.setItem("tinkazo.juegos-del-sorteo", JSON.stringify([[`${HUELLA}:${quicknet.round}`, { todos: "sapo", propios: [["Polera", "trompo"]] }]]));
    p.hist.remember(sorteado(0));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen?.names).toEqual(LISTA));
    expect(p.app.drawn).toBeNull();
    const { elDeTodos, juegoPropioDe } = await import("../juego-por-premio");
    expect([elDeTodos(), juegoPropioDe("Polera"), juegoPropioDe("Termo")]).toEqual(["sapo", "trompo", null]);
  });

  it("un premio que se llama igual en la lista que se estaba armando no le presta su juego", async () => {
    const p = await cargar();
    localStorage.setItem("tinkazo.juegos-del-sorteo", JSON.stringify([[`${HUELLA}:${quicknet.round}`, { todos: "sapo", propios: [["Polera", "trompo"]] }]]));
    p.hist.remember(sorteado(0));
    const { elDeTodos, juegoPropioDe, ponerJuegoDelPremio } = await import("../juego-por-premio");
    ponerJuegoDelPremio("Termo", "pinata");
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen?.names).toEqual(LISTA));
    await hasta(() => expect([elDeTodos(), juegoPropioDe("Polera"), juegoPropioDe("Termo")]).toEqual(["sapo", "trompo", null]));
    // Y lo anotado sigue siendo lo suyo.
    expect((await import("../juegos-anotados")).losJuegosDe({ listHash: HUELLA, round: quicknet.round })?.propios).toEqual([["Polera", "trompo"]]);
  });

  it.each<[string, Partial<Entry>, object | undefined]>([
    ["se guardó en este aparato", { drawTx: "cd".repeat(32) }, { drawTx: "cd".repeat(32) }],
    ["se sorteó en otro y la cadena dice quiénes ganaron", { winners: undefined, porGrabar: undefined, winnerIdx: GANARON }, {}],
    ["falta guardarlo", { porGrabar: true }, undefined],
  ])("sin premios vistos, el sorteo que vuelve sabe si ya está guardado: %s", async (_que, mas, sabe) => {
    const p = await cargar(), { seguirElSorteo } = await import("../seguir-el-sorteo");
    expect(await seguirElSorteo(sorteado(0, mas) as Entry & { names: string[] })).toBe("listo");
    expect(p.app.drawn).toBeNull();
    expect(p.app.frozen?.yaGuardado).toEqual(sabe);
    // Pudo mostrar su QR antes de cortarse: los celulares no se enteran antes que la sala.
    expect(p.app.frozen?.seSigue).toBe(true);
  });

  it("al seguirlo se olvida su sello en duda, y el de otra ronda de la misma lista no", async () => {
    const DUDAS = "tinkazo.sello.pendiente";
    for (const [round, quedan] of [[quicknet.round, 0], [quicknet.round + 9_999_999, 1]] as const) {
      await cargar();
      localStorage.setItem(DUDAS, JSON.stringify([{ intento: { organizer: ANA, listHash: HUELLA, round, count: LISTA.length, numWinners: 3, meta: PREMIOS, desde: 1 }, red: network.name, contrato: network.contractId ?? "", premio: PREMIOS }]));
      // La ronda de los vectores ya pasó hace mucho: lo que cuida el plazo se mira con el reloj de entonces.
      vi.spyOn(Date, "now").mockReturnValue(roundTime(quicknet.round) * 1000);
      const { seguirElSorteo: seguir } = await import("../seguir-el-sorteo");
      expect(await seguir(fila() as Entry & { names: string[] })).toBe("listo");
      await vi.dynamicImportSettled();
      expect((JSON.parse(localStorage.getItem(DUDAS) ?? "[]") as unknown[]).length, String(round)).toBe(quedan);
      vi.mocked(Date.now).mockRestore();
    }
  });

  it("el juego elegido queda anotado en el aparato mientras se espera", async () => {
    const p = await cargar();
    p.hist.remember(fila());
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen).not.toBeNull());
    (await import("../juego-por-premio")).elegirEnLaEspera(PREMIOS, 3, "trompo");
    expect((await import("../juegos-anotados")).losJuegosDe({ listHash: HUELLA, round: quicknet.round })?.todos).toBe("trompo");
  });

  it("si no quedó anotado el número y no hay internet, lo dice al lado del botón y no toca nada", async () => {
    const p = await cargar();
    const { TEXTOS_DEL_EMPEZADO } = await import("../sorteo-empezado-textos");
    vi.doMock("../../protocol/quicknet", async (orig) => ({ ...(await orig<object>()), fetchRound: () => Promise.reject(new Error("sin red")) }));
    try {
      p.hist.remember(sorteado(1, { firma: "00" }));
      p.entra(ANA);
      await retomarlo();
      await hasta(() => expect($("pendiente").textContent).toContain(TEXTOS_DEL_EMPEZADO.es.sinNumero));
      expect(p.app.frozen).toBeNull();
      expect(document.querySelector("[data-retomar-pendiente]")).not.toBeNull();
    } finally {
      vi.doUnmock("../../protocol/quicknet");
    }
  });

  it("si la lista guardada en el aparato no es la sellada, no se sigue", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(1, { names: [...LISTA].reverse() }));
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(document.querySelector("#pendiente .hc-grab-nota")).not.toBeNull());
    expect(p.app.frozen).toBeNull();
  });
});

describe("lo que ya hay en la pantalla", () => {
  /** El número tarda: contesta cuando se le dice. */
  const conRedLenta = async (hacer: (contestar: () => void) => Promise<void>): Promise<void> => {
    let contestar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (contestar = r));
    vi.doMock("../../protocol/quicknet", async (orig) => ({ ...(await orig<object>()), fetchRound: () => llega.then(() => ({ round: quicknet.round, signature: quicknet.signature })) }));
    try {
      await hacer(contestar);
    } finally {
      vi.doUnmock("../../protocol/quicknet");
    }
  };
  const TARDE = { firma: "00", names: LISTA };
  const seguirlo = async (f: Entry): Promise<string> => (await import("../seguir-el-sorteo")).seguirElSorteo(f as Entry & { names: string[] });
  const yaSeVioTodo = (p: Pagina): void => {
    if (p.app.drawn) delete p.app.drawn.revelados;
  };
  /** La sala vio todo y se toca Otro sorteo: en el cuadro queda la gente de ese sorteo, y se ofrece la lista de antes. */
  const dejarlo = async (p: Pagina): Promise<void> => {
    yaSeVioTodo(p);
    (await import("../draw")).newDraw("otraLista");
    await hasta(() => expect($("btn-recuperar").style.display).toBe(""));
  };

  it("si mientras llega el número se sella otra lista, el que se quería seguir no la saca", () =>
    conRedLenta(async (contestar) => {
      const p = await cargar(), como = seguirlo(sorteado(1, TARDE));
      await import("../seguir-el-sorteo");
      const nuevo = { names: ["Eva", "Dani"], listHash: "00".repeat(32), ts: 1, at: "", prize: "", round: 1 };
      p.app.frozen = nuevo;
      contestar();
      expect(await como).toBe("ocupada");
      expect(p.app.frozen).toBe(nuevo);
      expect(p.app.drawn).toBeNull();
    }));

  it("ni el sello que está en marcha, con la lista ya cerrada", () =>
    conRedLenta(async (contestar) => {
      const p = await cargar(), como = seguirlo(sorteado(1, TARDE)), { cerrarLista, setList } = await import("../participants");
      setList("Eva\nDani");
      cerrarLista(true);
      contestar();
      expect(await como).toBe("ocupada");
      expect([p.app.frozen, escrito()]).toEqual([null, "Eva\nDani"]);
    }));

  it.each<[string, (h: () => Promise<void>) => Promise<void>]>([
    ["recién tocado, con la lista todavía sin cerrar", async (h) => {
      const { marcarTocoSellar } = await import("../logo-a-tiempo");
      marcarTocoSellar(true);
      await h();
      marcarTocoSellar(false);
    }],
    ["que espera para seguir solo", async (h) => {
      const { marcarToqueQueEspera } = await import("../toque-que-espera");
      marcarToqueQueEspera(Date.now() + 60_000);
      await h();
      marcarToqueQueEspera(null);
    }],
  ])("ni el toque de Sellar %s", (_que, conElToque) =>
    conRedLenta(async (contestar) => {
      const p = await cargar(), como = seguirlo(sorteado(1, TARDE));
      (await import("../participants")).setList("Eva\nDani");
      await conElToque(async () => {
        contestar();
        expect(await como).toBe("ocupada");
      });
      expect([p.app.frozen, p.app.drawn, escrito()]).toEqual([null, null, "Eva\nDani"]);
    }));

  it("si mientras tanto se tocó Otro sorteo y se escribió otra lista, esa vuelve con un toque", () =>
    conRedLenta(async (contestar) => {
      const p = await cargar();
      expect(await seguirlo(sorteado(2))).toBe("listo");
      yaSeVioTodo(p);
      const como = seguirlo(sorteado(2, TARDE)), { setList, recuperarLaPisada } = await import("../participants");
      (await import("../draw")).newDraw("otraLista");
      setList("Gael\nHugo");
      contestar();
      expect(await como).toBe("listo");
      await dejarlo(p);
      recuperarLaPisada();
      expect(escrito()).toBe("Gael\nHugo");
    }));

  it("un resultado con el premio de alguien que no estaba por sortear de nuevo no se pisa", async () => {
    const p = await cargar(), { seguirElSorteo } = await import("../seguir-el-sorteo");
    expect(await seguirElSorteo(sorteado(3, { ausentes: [2] }) as Entry & { names: string[] })).toBe("listo");
    const enPantalla = p.app.drawn;
    expect(enPantalla?.ausentes).toEqual([2]);
    expect(await seguirElSorteo(fila({ round: quicknet.round + 1 }) as Entry & { names: string[] })).toBe("ocupada");
    expect(p.app.drawn).toBe(enPantalla);
  });

  it("tampoco lo pisa Repetir con la misma gente", async () => {
    const p = await cargar(), { repetirConLaMismaGente } = await import("../repetir-con-la-misma-gente");
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    const enPantalla = p.app.drawn;
    expect(repetirConLaMismaGente(["Gael", "Hugo"])).toBe(false);
    expect(p.app.drawn).toBe(enPantalla);
    expect(escrito()).not.toContain("Gael");
  });

  it("si la cuenta sale con el premio de alguien por sortear de nuevo, a la suya le sigue faltando", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3, { ausentes: [2] }));
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    await vi.dynamicImportSettled();
    const { newDraw } = await import("../draw"), { queFalta } = await import("../sorteo-empezado");
    // Así lo suelta la página cuando nadie está adentro (`noche.ts`).
    newDraw("rechazado", -1, true);
    expect(p.app.drawn).toBeNull();
    const suya = p.hist.historyOf(ANA)[0] as Entry;
    expect([suya.dejado, queFalta(suya)]).toEqual([undefined, "reemplazar"]);
  });

  it("si faltaban dos y aparece una, el premio de la otra vuelve a quedar por sortear", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3, { ausentes: [1, 2] }));
    expect(await seguirlo(sorteado(3, { ausentes: [1, 2] }))).toBe("listo");
    await vi.dynamicImportSettled();
    (await import("../draw")).newDraw("ausente");
    await vi.dynamicImportSettled();
    expect(p.hist.historyOf(ANA)[0]).toMatchObject({ ausentes: [1, 2], dejado: true });
    // Quien ganó el Termo estaba en el baño.
    expect((await import("./noche")).volvio(LISTA[3] as string)).toBe(true);
    await vi.dynamicImportSettled();
    const { queFalta } = await import("../sorteo-empezado"), suya = p.hist.historyOf(ANA)[0] as Entry;
    expect([suya.ausentes, suya.dejado, queFalta(suya)]).toEqual([[1], undefined, "reemplazar"]);
  });

  it("en la página de una campaña no entra otro sorteo, ni para seguirlo ni para repetirlo", async () => {
    const p = await cargar(), { repetirConLaMismaGente } = await import("../repetir-con-la-misma-gente");
    (await import("../participants")).setList("Dani\nEva");
    document.documentElement.dataset.campana = "1";
    try {
      expect(await seguirlo(sorteado(1))).toBe("ocupada");
      expect(repetirConLaMismaGente(LISTA)).toBe(false);
    } finally {
      delete document.documentElement.dataset.campana;
    }
    expect([p.app.frozen, escrito()]).toEqual([null, "Dani\nEva"]);
  });

  it("si ese mismo ya está en la pantalla, se vuelve a él", async () => {
    const p = await cargar();
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    const enPantalla = p.app.drawn;
    location.hash = "#mis-sorteos";
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    expect([p.app.drawn === enPantalla, location.hash]).toEqual([true, "#sortear"]);
  });

  it("uno sellado que espera su número no se reemplaza por otro", async () => {
    const p = await cargar();
    expect(await seguirlo(fila())).toBe("listo");
    const espera = p.app.frozen;
    expect(await seguirlo(fila({ round: quicknet.round + 1, id: "8" }))).toBe("ocupada");
    expect(p.app.frozen).toBe(espera);
    // El mismo sí: vuelve a la vista.
    expect(await seguirlo(fila())).toBe("listo");
  });

  it("si nadie tocó nada, sigue aunque el número tarde", () =>
    conRedLenta(async (contestar) => {
      const p = await cargar(), como = seguirlo(sorteado(1, TARDE));
      contestar();
      expect(await como).toBe("listo");
      expect(p.app.drawn).toMatchObject({ revelados: 1 });
    }));

  it("la lista que se estaba armando vuelve con un toque al terminar", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(2));
    (await import("../participants")).setList("Dani\nEva\nFito");
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen?.names).toEqual(LISTA));
    expect(localStorage.getItem("tinkazo.lista-un-dia")).toContain("Fito");
    expect($("btn-recuperar").style.display).toBe("none");
    if (p.app.drawn) delete p.app.drawn.revelados;
    (await import("../draw")).newDraw("otraLista");
    await hasta(() => expect($("btn-recuperar").style.display).toBe(""));
    (await import("../participants")).recuperarLaPisada();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("vuelve con su premio, cuántos ganan, su modo y sus juegos, y al deshacerlo vuelven los del sorteo que se dejó", async () => {
    const p = await cargar(), { setList, recuperarLaPisada } = await import("../participants");
    const premios = await import("../premios"), ganadores = await import("../ganadores"), turnos = await import("../turnos"), juegos = await import("../juego-por-premio");
    const esta = (): unknown[] => [escrito(), $<HTMLInputElement>("prize").value, premios.premiosDeLaReserva().filter(Boolean), ganadores.ganadoresPedidos(), turnos.modoTurnosActivo(), juegos.juegoPropioDe("Tablet"), p.app.game];
    const armar = (lista: string, cuantos: number, ...suyos: string[]): void => {
      setList(lista);
      ganadores.ponerGanadores(cuantos);
      premios.ponerPremio(suyos[0] ?? "");
      premios.reponerLugares(suyos.slice(1));
    };
    armar("Dani\nEva\nFito\nGael", 2, "Tablet", "Mochila");
    juegos.ponerJuegoDelPremio("Tablet", "sapo");
    p.app.game = "trompo";
    const armada = esta();
    expect(armada).toEqual(["Dani\nEva\nFito\nGael", "Tablet", ["Mochila"], 2, false, "sapo", "trompo"]);
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    const quedo = esta();
    expect(quedo).not.toEqual(armada);
    recuperarLaPisada();
    expect(esta()).toEqual(armada);
    recuperarLaPisada();
    expect(esta().slice(0, 6)).toEqual(quedo.slice(0, 6));
    recuperarLaPisada();
    expect(esta()).toEqual(armada);
    // Un premio solo, con el retomado de tres ganadores: no hereda la cantidad ni los otros premios.
    armar("Hugo\nNora", 1, "Termo");
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    recuperarLaPisada();
    expect(esta().slice(0, 5)).toEqual(["Hugo\nNora", "Termo", [], 1, false]);
    // Y un orden de turnos vuelve como orden.
    setList("Ana\nBeto\nNora");
    turnos.ponerModoTurnos(true);
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    expect(turnos.modoTurnosActivo()).toBe(false);
    recuperarLaPisada();
    expect(esta().slice(0, 5)).toEqual(["Ana\nBeto\nNora", "Turnos", [], 3, true]);
  });

  it("al recargar uno que se sigue, todavía se sabe que pudo haber celulares mirando", async () => {
    const p = await cargar();
    p.hist.remember(fila());
    expect(await seguirlo(fila())).toBe("listo");
    expect(p.app.frozen?.seSigue).toBe(true);
    await hasta(() => expect(sessionStorage.getItem("tinkazo.mundo.noche")).toContain(HUELLA));
    const otra = await cargar(ANA, true);
    await hasta(() => expect(otra.app.frozen?.listHash).toBe(HUELLA));
    expect(otra.app.frozen?.seSigue).toBe(true);
  });

  it("Cambiar lista con alguien que no estaba deja su premio puesto, y esa lista queda en el aparato", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3, { ausentes: [2] }));
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    (await import("../draw")).newDraw("otraLista");
    const quedan = escrito().trim();
    expect($<HTMLInputElement>("prize").value).toBe("Termo");
    await cargar();
    expect([escrito().trim(), $<HTMLInputElement>("prize").value]).toEqual([quedan, "Termo"]);
  });

  it.each<["ausente" | "otraLista"]>([["ausente"], ["otraLista"]])("con otra lista a medio armar, la del premio de quien no estaba también queda en el aparato, y la otra no se pierde: %s", async (modo) => {
    const p = await cargar();
    (await import("../participants")).setList("Dani\nEva\nFito");
    dispatchEvent(new Event("pagehide"));
    p.hist.remember(sorteado(3, { ausentes: [2] }));
    expect(await seguirlo(sorteado(3, { ausentes: [2] }))).toBe("listo");
    await vi.dynamicImportSettled();
    (await import("../draw")).newDraw(modo);
    await new Promise((r) => setTimeout(r));
    const quedan = escrito().trim();
    expect(quedan.split("\n")).toContain(LISTA[0]);
    // Se cierra la compu antes de sellar: vuelve la del premio que falta, con su premio.
    await cargar();
    expect([escrito().trim(), $<HTMLInputElement>("prize").value]).toEqual([quedan, "Termo"]);
    // Se sella esa, y se cierra otra vez: ahora vuelve la que se estaba armando.
    (await import("../participants")).olvidarBorrador();
    $<HTMLTextAreaElement>("ta").value = "";
    await cargar();
    expect(escrito()).toBe("Dani\nEva\nFito");
    // Salir se lleva las dos.
    (await import("../participants")).setList("Gael\nHugo");
    dispatchEvent(new Event("pagehide"));
    (await cargar()).sale();
    expect(JSON.stringify([{ ...sessionStorage }, localStorage.getItem("tinkazo.lista-un-dia")])).not.toMatch(/Fito|Hugo/);
  });

  it("si se cambia la gente que dejó el sorteo, se guardan esa lista y la que esperaba", async () => {
    const p = await cargar();
    (await import("../participants")).setList("Dani\nEva\nFito");
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    $<HTMLTextAreaElement>("ta").value += "\nZoe";
    dispatchEvent(new Event("pagehide"));
    const q = await cargar();
    expect(escrito()).toContain("Zoe");
    // Al retomar y dejar otro sorteo, la última que esperaba sigue a un toque.
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(q);
    const { recuperarLaPisada, setList } = await import("../participants");
    recuperarLaPisada();
    expect(escrito()).toContain("Zoe");
    dispatchEvent(new Event("pagehide"));
    setList("");
    dispatchEvent(new Event("pagehide"));
    await cargar();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("en el celular se ofrece al lado de la tecla, en el lugar de Devolver a la lista, y con un toque vuelve", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const p = await cargar();
    (await import("../participants")).setList("Dani\nEva\nFito");
    // La página lo ata en `main.ts`.
    $("btn-recuperar").addEventListener("click", () => void import("../participants").then((m) => m.recuperarLaPisada()));
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    const lado = (): (string | null)[] => [...document.querySelectorAll("#mundo-lado button")].map((b) => b.textContent);
    await hasta(() => expect(lado()).toEqual(["Volver a la lista que estabas armando"]));
    const quedaban = escrito();
    expect(quedaban).not.toBe("");
    $("mundo-lado-devolver").click();
    await hasta(() => expect(escrito()).toBe("Dani\nEva\nFito"));
    // Un toque sin querer no pierde a quienes quedaban: ahí mismo se deshace, y otra vez al revés.
    await hasta(() => expect(lado()).toEqual(["Recuperar la lista anterior"]));
    $("mundo-lado-devolver").click();
    await hasta(() => expect(escrito()).toBe(quedaban));
    await hasta(() => expect(lado()).toEqual(["Volver a la lista que estabas armando"]));
    $("mundo-lado-devolver").click();
    await hasta(() => expect(escrito()).toBe("Dani\nEva\nFito"));
  });

  it("al retomar un segundo sorteo, los que quedaban del primero no pisan la lista que se estaba armando", async () => {
    const p = await cargar(), { setList, recuperarLaPisada } = await import("../participants");
    setList("Dani\nEva\nFito");
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    expect(escrito()).toContain(LISTA[0]);
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    recuperarLaPisada();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("dos listas a medio armar se recuperan las dos, primero la última", async () => {
    const p = await cargar(), { setList, recuperarLaPisada } = await import("../participants");
    for (const lista of ["Dani\nEva\nFito", "Gael\nHugo"]) {
      setList(lista);
      expect(await seguirlo(sorteado(2))).toBe("listo");
      await dejarlo(p);
    }
    recuperarLaPisada();
    expect(escrito()).toBe("Gael\nHugo");
    setList("");
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    recuperarLaPisada();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("al sortear de nuevo el premio de quien no estaba no se ofrece otra lista, y al dejar el sorteo sí, dicha como lo que es", async () => {
    const dejandolo = async (modo: "ausente" | "sinGanadores"): Promise<void> => {
      const p = await cargar();
      (await import("../participants")).setList("Dani\nEva\nFito");
      expect(await seguirlo(sorteado(3))).toBe("listo");
      (await import("../draw")).newDraw(modo, 0);
      await new Promise((r) => setTimeout(r));
      expect(p.app.frozen).toBeNull();
    };
    await dejandolo("ausente");
    expect($("btn-recuperar").style.display).toBe("none");
    localStorage.clear();
    await dejandolo("sinGanadores");
    const boton = $("btn-recuperar"), { recuperarLaPisada } = await import("../participants");
    expect([boton.style.display, boton.textContent]).toEqual(["", "Volver a la lista que estabas armando"]);
    recuperarLaPisada();
    expect([escrito(), boton.style.display, boton.textContent]).toEqual(["Dani\nEva\nFito", "", "Recuperar la lista anterior"]);
  });

  it.each<[string, (p: Pagina) => Promise<void> | void]>([
    ["se cierra la pestaña con los que quedan en el cuadro", () => undefined],
    ["se recarga antes con los que quedan en el cuadro", async () => {
      const { reponerBorrador, guardarBorrador } = await import("../participants");
      $<HTMLTextAreaElement>("ta").value = "";
      reponerBorrador();
      guardarBorrador();
    }],
    ["se vacía el cuadro", async () => {
      const { setList, guardarBorrador } = await import("../participants");
      setList("");
      guardarBorrador();
    }],
    ["se sellan los que quedan", async () => {
      (await import("../participants")).olvidarBorrador();
      $<HTMLTextAreaElement>("ta").value = "";
    }],
  ])("la que se estaba armando vuelve al otro día aunque se deje el retomado y %s", async (_que, hacer) => {
    const p = await cargar();
    (await import("../participants")).setList("Dani\nEva\nFito");
    expect(await seguirlo(sorteado(2))).toBe("listo");
    await dejarlo(p);
    expect(escrito()).toContain(LISTA[0]);
    dispatchEvent(new Event("pagehide"));
    await hacer(p);
    dispatchEvent(new Event("pagehide"));
    await cargar();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("la de equipos vuelve con sus nombres, y no con los del sorteo que se retomó", async () => {
    const p = await cargar(), { ponerEtiquetas, paraMostrar, esListaDeEquipos } = await import("../../equipos/etiquetas");
    const { setList, recuperarLaPisada } = await import("../participants"), SUYAS = ["cuenta-1", "cuenta-2"];
    ponerEtiquetas(new Map(LISTA.map((n, i): [string, string] => [n, `Equipo ${i}`])));
    p.hist.remember(sorteado(2));
    ponerEtiquetas(new Map([["cuenta-1", "Los Cóndores"], ["cuenta-2", "Las Llamas"]]));
    setList(SUYAS.join("\n"));
    expect(await seguirlo(sorteado(2))).toBe("listo");
    expect(paraMostrar(LISTA)[0]).toBe("Equipo 0");
    await dejarlo(p);
    recuperarLaPisada();
    expect(escrito()).toBe(SUYAS.join("\n"));
    expect(paraMostrar(SUYAS)).toEqual(["Los Cóndores", "Las Llamas"]);
    expect([esListaDeEquipos(SUYAS), esListaDeEquipos(LISTA)]).toEqual([true, false]);
  });

  it("si se cierra la pestaña con el retomado en la pantalla, la que se estaba armando también vuelve", async () => {
    const p = await cargar();
    p.hist.remember(fila());
    (await import("../participants")).setList("Dani\nEva\nFito");
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen?.names).toEqual(LISTA));
    await cargar();
    expect(escrito()).toBe("Dani\nEva\nFito");
  });

  it("la lista apartada no le queda a quien entra después en la misma pestaña", async () => {
    const p = await cargar();
    p.hist.remember(fila());
    (await import("../participants")).setList("Dani\nEva\nFito");
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen?.names).toEqual(LISTA));
    expect(JSON.stringify({ ...sessionStorage })).toContain("Fito");
    p.sale();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("Fito");
  });
});

describe("la lista armada y sin sortear", () => {
  const GUARDADA = "tinkazo.lista-un-dia";
  const armar = async (): Promise<void> => {
    (await import("../participants")).setList("Ana\nBeto\nNora");
    (await import("../premios")).ponerPremio("Termo");
  };
  it("vuelve al abrir otra pestaña con la misma cuenta, con su premio, y lo dice", async () => {
    await cargar();
    await armar();
    await cargar();
    expect(escrito()).toBe("Ana\nBeto\nNora");
    expect($<HTMLInputElement>("prize").value).toBe("Termo");
    expect($("csv-aviso").textContent).toBe("Recuperamos la lista que estabas armando.");
  });

  it("la de equipos vuelve con sus nombres, y no con las cuentas", async () => {
    await cargar();
    const SUYAS = ["cuenta-1", "cuenta-2"];
    (await import("../../equipos/etiquetas")).ponerEtiquetas(new Map([["cuenta-1", "Los Cóndores"], ["cuenta-2", "Las Llamas"], ["cuenta-3", "De otro sorteo"]]));
    (await import("../participants")).setList(SUYAS.join("\n"));
    await cargar();
    expect(escrito()).toBe(SUYAS.join("\n"));
    const { esListaDeEquipos, paraMostrar } = await import("../../equipos/etiquetas");
    expect([paraMostrar(SUYAS), esListaDeEquipos(SUYAS)]).toEqual([["Los Cóndores", "Las Llamas"], true]);
    expect(localStorage.getItem(GUARDADA)).not.toContain("De otro sorteo");
  });

  it("la gente que dejó Otro sorteo no se guarda ni hace preguntar a Salir, hasta que alguien la cambia", async () => {
    const p = await cargar(), { seguirElSorteo } = await import("../seguir-el-sorteo");
    expect(await seguirElSorteo(sorteado(2) as Entry & { names: string[] })).toBe("listo");
    if (p.app.drawn) delete p.app.drawn.revelados;
    (await import("../draw")).newDraw("otraLista");
    expect(escrito()).not.toBe("");
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(GUARDADA)).toBeNull();
    const { hayListaQueSeBorra } = await import("../salir-con-lista");
    expect(hayListaQueSeBorra(ANA)).toBe(false);
    $<HTMLTextAreaElement>("ta").value += "Eva\n";
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(GUARDADA)).toContain("Eva");
    expect(hayListaQueSeBorra(ANA)).toBe(true);
  });

  it("a otra cuenta no se le muestra, y a la suya la espera", async () => {
    await cargar();
    await armar();
    await cargar(BETO);
    expect(escrito()).toBe("");
    await cargar(null);
    expect(escrito()).toBe("");
    await cargar(ANA);
    expect(escrito()).toBe("Ana\nBeto\nNora");
  });

  it("sin cuenta dura lo que la pestaña, como siempre", async () => {
    await cargar(null);
    await armar();
    await cargar(ANA);
    expect(escrito()).toBe("");
    expect(JSON.stringify({ ...localStorage })).not.toContain("Nora");
  });

  it.each<[string, (p: Pagina) => Promise<void> | void]>([
    ["se vació", async () => (await import("../participants")).setList("")],
    ["se salió de la cuenta", (p) => p.sale()],
    ["se selló", async () => {
      (await import("../participants")).olvidarBorrador();
      $<HTMLTextAreaElement>("ta").value = "";
    }],
  ])("no vuelve si %s", async (_que, hacer) => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem("tinkazo.lista-un-dia")).toContain("Nora");
    await hacer(p);
    await cargar();
    expect(escrito()).toBe("");
  });

  it("sellar en esta pestaña no se lleva la que se armó en otra", async () => {
    await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    // En otra pestaña se guardó otra después.
    const deLaOtra = JSON.stringify({ cuenta: ANA, t: Date.now(), borrador: JSON.stringify({ texto: "Gael\nHugo" }), con: {} });
    localStorage.setItem(GUARDADA, deLaOtra);
    (await import("../participants")).olvidarBorrador();
    $<HTMLTextAreaElement>("ta").value = "";
    expect(localStorage.getItem(GUARDADA)).toBe(deLaOtra);
    await cargar();
    expect(escrito()).toBe("Gael\nHugo");
  });

  it("no vuelve si ya pasó un día", async () => {
    const guardada = (hace: number): void => localStorage.setItem("tinkazo.lista-un-dia", JSON.stringify({ cuenta: ANA, t: Date.now() - hace, borrador: JSON.stringify({ texto: "Nora\nBeto" }), con: {} }));
    const { DURA_MS } = await import("../lista-un-dia");
    guardada(DURA_MS + 1000);
    await cargar();
    expect([escrito(), localStorage.getItem("tinkazo.lista-un-dia")]).toEqual(["", null]);
    guardada(DURA_MS - 60_000);
    await cargar();
    expect(escrito()).toBe("Nora\nBeto");
  });

  it("abrir y cerrar no le suma tiempo: el día se cuenta desde que se armó, y empieza de nuevo si se cambia", async () => {
    const hace = Date.now() - 20 * 3_600_000, cuando = (): number => (JSON.parse(localStorage.getItem(GUARDADA) ?? "{}") as { t: number }).t;
    localStorage.setItem(GUARDADA, JSON.stringify({ cuenta: ANA, t: hace, borrador: JSON.stringify({ texto: "Nora\nBeto" }), con: {} }));
    await cargar();
    expect(escrito()).toBe("Nora\nBeto");
    dispatchEvent(new Event("pagehide"));
    await cargar();
    dispatchEvent(new Event("pagehide"));
    expect(cuando()).toBe(hace);
    (await import("../participants")).setList("Nora\nBeto\nEva");
    dispatchEvent(new Event("pagehide"));
    expect(cuando()).toBeGreaterThan(hace);
  });

  it("pasado el día se borra del aparato, entre quien entre y aunque no entre nadie", async () => {
    const vencida = (): void => localStorage.setItem(GUARDADA, JSON.stringify({ cuenta: ANA, t: Date.now() - 2 * 86_400_000, borrador: JSON.stringify({ texto: "Nora\nBeto" }), con: {} }));
    for (const quien of [BETO, null]) {
      vencida();
      await cargar(quien);
      expect(localStorage.getItem(GUARDADA)).toBeNull();
    }
    // Venció con la página abierta.
    const p = await cargar(null);
    vencida();
    p.entra(BETO);
    expect(localStorage.getItem(GUARDADA)).toBeNull();
  });

  it("si se selló en otra pestaña, esta no la vuelve a guardar, salvo que se cambie", async () => {
    await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    localStorage.removeItem(GUARDADA);
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(GUARDADA)).toBeNull();
    (await import("../participants")).setList("Ana\nBeto\nNora\nEva");
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(GUARDADA)).toContain("Eva");
  });

  it("la de quien salió no queda a nombre de quien entra después en la misma pestaña", async () => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    p.sale();
    p.entra(BETO);
    dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem(GUARDADA)).toBeNull();
    (await import("../participants")).setList("Dani\nEva");
    dispatchEvent(new Event("pagehide"));
    expect(JSON.parse(localStorage.getItem(GUARDADA) ?? "{}")).toMatchObject({ cuenta: BETO });
  });

  it("al salir tampoco queda en el cuadro ni en la pestaña: quien entra después no la ve", async () => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    p.sale();
    expect(escrito()).toBe("");
    p.entra(BETO);
    dispatchEvent(new Event("pagehide"));
    expect(escrito()).toBe("");
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }])).not.toContain("Nora");
  });

  it("si en otra pestaña solo se entró con otra cuenta, la lista queda en el cuadro y espera a la suya", async () => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    p.sale({ borra: false });
    expect(escrito()).toBe("Ana\nBeto\nNora");
    await cargar(ANA);
    expect(escrito()).toBe("Ana\nBeto\nNora");
  });

  it("quien entró después con otra cuenta y toca Salir no deja la lista de la primera en el aparato", async () => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    p.entra(BETO);
    expect(localStorage.getItem(GUARDADA)).toContain("Nora");
    p.sale();
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }])).not.toContain("Nora");
    // Y desde una pestaña que nunca la tuvo, con las cuentas que habían cambiado.
    await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    const otra = await cargar(BETO);
    otra.sale({ ademas: [ANA] });
    expect(localStorage.getItem(GUARDADA)).toBeNull();
  });

  it("al volver con tres premios, la tecla de sortear dice los tres", async () => {
    await cargar();
    (await import("../participants")).setList(LISTA.join("\n"));
    (await import("../ganadores")).ponerGanadores(3);
    const premios = await import("../premios");
    premios.ponerPremio("Bici");
    premios.reponerLugares(["Polera", "Termo"]);
    dispatchEvent(new Event("pagehide"));
    await cargar();
    expect($<HTMLInputElement>("nw").value).toBe("3");
    expect($("sellar-resumen").textContent).toContain("3 ganadores");
  });

  it("Salir pregunta solo si hay una lista a medio armar, acá o en otra pestaña", async () => {
    await cargar();
    const mirar = async (): Promise<boolean> => (await import("../salir-con-lista")).hayListaQueSeBorra(ANA);
    expect(await mirar()).toBe(false);
    await armar();
    expect(await mirar()).toBe(true);
    dispatchEvent(new Event("pagehide"));
    await cargar(null);
    expect(escrito()).toBe("");
    expect(await mirar()).toBe(true);
    expect((await import("../salir-con-lista")).hayListaQueSeBorra(BETO)).toBe(false);
  });

  it("si la sesión venció sola, o nadie había entrado, la lista sigue en el cuadro", async () => {
    await cargar();
    await armar();
    const { alSalirDeLaCuenta } = await import("../noche-guardada");
    alSalirDeLaCuenta(ANA, true);
    expect(escrito()).toBe("Ana\nBeto\nNora");
    await cargar(null);
    await armar();
    (await import("../noche-guardada")).alSalirDeLaCuenta(null);
    expect(escrito()).toBe("Ana\nBeto\nNora");
  });

  it("al entrar con otra cuenta, la lista sigue esperando a la suya", async () => {
    const p = await cargar();
    await armar();
    dispatchEvent(new Event("pagehide"));
    p.entra(BETO);
    await cargar(ANA);
    expect(escrito()).toBe("Ana\nBeto\nNora");
  });

  it("si la cuenta tarda en entrar, no pisa el premio que ya se escribió, y la de ayer no se pierde", async () => {
    await cargar();
    await armar();
    const p = await cargar(null);
    (await import("../premios")).ponerPremio("Bici");
    p.entra(ANA);
    dispatchEvent(new Event("pagehide"));
    expect([escrito(), $<HTMLInputElement>("prize").value]).toEqual(["", "Bici"]);
    expect(localStorage.getItem(GUARDADA)).toContain("Nora");
  });

  it("una pestaña vacía no borra la que se armó en otra", async () => {
    await cargar();
    await armar();
    await cargar(null);
    dispatchEvent(new Event("pagehide"));
    await cargar(ANA);
    expect(escrito()).toBe("Ana\nBeto\nNora");
  });
});

describe("repetir con la misma gente", () => {
  it("arma la lista con esa gente, y la que estaba a medio armar vuelve con Recuperar la lista anterior", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3));
    (await import("../participants")).setList("Ana\nBeto");
    p.entra(ANA);
    // En el celular la gente va en su ventana, y el botón que la abre se ve recién cuando la herramienta está a la vista.
    const cuantas = $("mundo-cuantas"), abrio = vi.fn();
    cuantas.addEventListener("click", abrio);
    vi.spyOn(cuantas, "getClientRects").mockReturnValueOnce([] as unknown as DOMRectList).mockReturnValue([{}] as unknown as DOMRectList);
    document.querySelector<HTMLElement>("[data-repetir]")?.click();
    await hasta(() => expect(escrito().split("\n")).toEqual(LISTA));
    await hasta(() => expect(abrio).toHaveBeenCalledTimes(1));
    expect(p.app.frozen).toBeNull();
    expect(location.hash).toBe("#sortear");
    expect($("btn-recuperar").style.display).toBe("");
    (await import("../participants")).recuperarLaPisada();
    expect(escrito()).toBe("Ana\nBeto");
  });

  it.each<[string, (si: boolean) => Promise<void>]>([
    ["recién se tocó Sellar", async (si) => (await import("../logo-a-tiempo")).marcarTocoSellar(si)],
    ["el toque de Sellar espera para seguir solo", async (si) => (await import("../toque-que-espera")).marcarToqueQueEspera(si ? Date.now() + 60_000 : null)],
    ["el sello está en envío", async (si) => (await import("../participants")).cerrarLista(si)],
  ])("si %s, no cambia la lista: lo dice", async (_que, sellando) => {
    const p = await cargar();
    p.hist.remember(sorteado(3));
    (await import("../participants")).setList("Ana\nBeto");
    p.entra(ANA);
    await sellando(true);
    try {
      document.querySelector<HTMLElement>("[data-repetir]")?.click();
      await hasta(() => expect($("hist-list").textContent).toContain("Terminá el sorteo que tenés en pantalla"));
      expect(escrito()).toBe("Ana\nBeto");
    } finally {
      await sellando(false);
    }
  });

  it("con un sorteo sin terminar en la pantalla no lo pisa: lo dice", async () => {
    const p = await cargar();
    p.hist.remember(sorteado(3, { listHash: "ab".repeat(32), id: "6" }));
    p.hist.remember(fila());
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen).not.toBeNull());
    document.querySelector<HTMLElement>("[data-repetir]")?.click();
    await hasta(() => expect($("hist-list").textContent).toContain("Terminá el sorteo que tenés en pantalla"));
    expect(escrito().trim().split("\n")).toEqual(LISTA);
    expect(p.app.frozen).not.toBeNull();
  });
});
