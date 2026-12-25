// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors.json";
import { network } from "../../stellar/config";
import type { Entry } from "../history";

/**
 * Se cierra la compu con un sorteo empezado, o con la lista armada, y se vuelve (#744). Con la página de verdad: cada `cargar` es una
 * pestaña nueva, que conserva solo lo del aparato. Lo simulado es quién está adentro.
 */
const h = vi.hoisted(() => ({ cuenta: null as string | null }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));
vi.mock("../wallet-ui", async (orig) => ({ ...(await orig<typeof import("../wallet-ui")>()), currentSession: () => (h.cuenta ? { address: h.cuenta } : null) }));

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
  sale: () => void;
}
/** Lo último de una pestaña es guardar lo suyo. */
function cerrarLaPestana(): void {
  for (const f of soltar) f();
  dispatchEvent(new Event("pagehide"));
  for (const f of oidos) f();
  soltar = oidos = [];
}
/** Una pestaña nueva en el mismo aparato, con la cuenta que entra. */
async function cargar(cuenta: string | null = ANA): Promise<Pagina> {
  cerrarLaPestana();
  sessionStorage.clear();
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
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
  const sale = (): void => {
    const era = h.cuenta;
    h.cuenta = null;
    alSalirDeLaCuenta(era);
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

  it("el juego elegido queda anotado en el aparato mientras se espera", async () => {
    const p = await cargar();
    p.hist.remember(fila());
    p.entra(ANA);
    await retomarlo();
    await hasta(() => expect(p.app.frozen).not.toBeNull());
    (await import("../juego-por-premio")).elegirEnLaEspera(PREMIOS, 3, "trompo");
    expect((await import("../juegos-del-sorteo")).losJuegosDe({ listHash: HUELLA, round: quicknet.round })?.todos).toBe("trompo");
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
