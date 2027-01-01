// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { TEXTOS_EN_MARCHA } from "./en-marcha-textos";
import { encodeProof } from "./protocol/proof";
import { roundTime } from "./protocol/quicknet";
import type { Revision } from "./protocol/verificacion";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

const show = vi.hoisted(() => ({ reproducir: vi.fn(), adelantar: vi.fn() }));
vi.mock("./ui/reproducir-show", () => show);
const contador = vi.hoisted(() => ({ contarVeredicto: vi.fn() }));
vi.mock("./contar", async (de) => ({ ...(await de<object>()), ...contador }));
const pagos = vi.hoisted(() => ({ mostrarPagosDelComprobante: vi.fn() }));
vi.mock("./ui/pagos-comprobante", () => pagos);
vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
const seals = vi.hoisted(() => ({ sealsOnChain: vi.fn(), sealsOf: vi.fn() }));
vi.mock("./stellar/seals", async (de) => ({ ...(await de<object>()), ...seals }));
vi.mock("./protocol/firma", async () => ({
  prepararFirma: () => undefined, verifyRoundAsync: (await import("./protocol/drand")).verifyRound,
}));

const contract = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const { round, signature, randomness } = V.quicknet;
const winners = V.cases.find((c) => c.k === 3)!.winners;
const [uno, dos, tres] = winners.map((i) => V.list[i]!) as [string, string, string];
const CON_SUPLENTE = "Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)";
const sello = { id: "4", organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY",
  listHash: V.list_hash, count: V.count, numWinners: 3, round, sealedAt: roundTime(round) - 60, meta: "Libros", drawn: true };
const resultado = { raffleId: "4", round, signature, randomness, winners, drawnAt: roundTime(round) };
const registro = { wasm: "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", siguiente: 5, sello, resultado };
const leer = vi.mocked(leerRegistroConRespaldo);

/** Lo que guarda el contrato: con el resultado, o cerrado y sin sortear. */
const guardado = (meta = "Libros", salio = true) => ({ ...registro, sello: { ...sello, meta, drawn: salio }, resultado: salio ? resultado : null });
const enLaHora = (pasaron: number) => vi.spyOn(Date, "now").mockReturnValue((roundTime(round) + pasaron) * 1000);
const elNumero = vi.fn();

/** Lo que cada página dejó para después. La que sigue mirando si el resultado se graba no puede pintar sobre la de la prueba siguiente. */
const pausas: ReturnType<typeof setTimeout>[] = [], deVerdad = globalThis.setTimeout;
/** Cuántas veces más rápido pasan las pausas de la página. */
let apuro = 1;
beforeEach(() => {
  apuro = 1;
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms / apuro, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
  vi.resetModules();
  document.body.removeAttribute("data-sellos");
  localStorage.removeItem("tinkazo.shows-vistos");
  show.reproducir.mockReset().mockResolvedValue(true);
  show.adelantar.mockReset();
  contador.contarVeredicto.mockReset();
  pagos.mostrarPagosDelComprobante.mockReset();
  leer.mockReset().mockResolvedValue(guardado());
  const hay = { raffles: [{ ...sello, prize: "" }], elsewhere: [], despues: [], cercanos: [], truncated: false };
  seals.sealsOf.mockReset().mockResolvedValue(hay);
  seals.sealsOnChain.mockReset().mockResolvedValue(hay);
  elNumero.mockReset().mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", elNumero);
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  // La revisión que estaba en camino termina, y la que seguía no empieza.
  await new Promise((r) => deVerdad(r, 40));
  globalThis.setTimeout = deVerdad;
  pausas.splice(0).forEach((id) => clearTimeout(id));
});

/** Abre Comprobar con ese comprobante. Sin la firma es el enlace que se manda antes de que salga el número. */
async function abrir(mas: object = {}, consulta = "", { idioma = "es", caraNueva = true } = {}): Promise<HTMLElement> {
  const enlace = await encodeProof({ v: 2, names: V.list, round, net: "testnet", contract, id: "4", ...mas });
  history.replaceState(null, "", `/verificar.html?lang=${idioma}${consulta}#${enlace}`);
  const deHoy = readFileSync("verificar.html", "utf8");
  const pagina = new DOMParser().parseFromString(caraNueva ? paginaNueva("verificar.html", deHoy, {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "" : deHoy, "text/html");
  pagina.querySelectorAll("script").forEach((s) => s.remove());
  document.body.className = pagina.body.className;
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es, ...TEXTOS_EN_MARCHA.es }, en: { ...T.en, ...TEXTOS_SITIO.en, ...TEXTOS_EN_MARCHA.en } });
  document.body.replaceChildren(...Array.from(pagina.body.childNodes, (n) => document.importNode(n, true)), textos);
  // La cara de la página, que dibuja las tres marcas.
  if (caraNueva) await import("./sitio/comprobar");
  await import("./verify");
  return document.querySelector("main")!;
}
const titulo = (main: Element) => main.querySelector("#verdict-title")?.textContent;
const enVerde = (main: Element) => vi.waitFor(() => expect(main.querySelector("#verdict")?.className).toBe("verdict ok"), { timeout: 8000 });
const queGanaron = (main: Element) => [...main.querySelectorAll(".winner-name")].map((x) => x.textContent);
const verElShow = (main: Element) => [...main.querySelectorAll("button")].filter((b) => b.textContent === "Ver el show");
const JUEGO = "&juego=wheel";
/** El aparato pide menos movimiento. */
const conMenosMovimiento = () => vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener() {}, addListener() {} }));
const apurar = () => void (apuro = 10);
const LO_VIO = `${round}:${V.list_hash}:3`, vistos = () => JSON.parse(localStorage.getItem("tinkazo.shows-vistos") ?? "[]") as string[];
const detalle = (main: Element) => main.querySelector("#verdict-detail")?.textContent;

const jugado = () => show.reproducir.mock.calls[0]![0][0] as { elegido?: boolean; plan: { juego: string; puestos: number[] }[]; r: Revision; suplentes?: number[] };
/** El telón, que nace puesto en la página. */
const telon = () => document.getElementById("s-telon");

describe("un sorteo ya terminado", () => {
  it.each([
    ["con el juego en el comprobante", { signature, show: "1:race.0.1.2" }, "", "race"],
    ["con el juego en la dirección", {}, JUEGO, "wheel"],
  ])("%s abre con su show, desde el principio, y después dice quién ganó", async (_, mas, consulta, juego) => {
    let fin = (_vio: boolean): void => undefined;
    show.reproducir.mockImplementation((_s, _a, _l, pagina) => (pagina.alAbrir(), new Promise((ya) => (fin = ya))));
    const main = await abrir(mas, consulta);
    expect(telon()).not.toBeNull();
    await vi.waitFor(() => expect(show.reproducir).toHaveBeenCalledOnce(), { timeout: 5000 });
    expect(jugado()).toMatchObject({ plan: [{ juego, puestos: [0, 1, 2] }], premio: "Libros" });
    expect(jugado().elegido).toBeUndefined();
    expect(telon()).toBeNull();
    expect(queGanaron(main)).toEqual([]);
    expect(vistos()).toEqual([]);
    fin(true);
    await enVerde(main);
    // Ya sabe quién ganó: la página de su evento no se lo vuelve a esconder.
    expect(vistos()).toEqual([LO_VIO]);
    expect(queGanaron(main)).toEqual([uno, dos, tres]);
    // Para verlo otra vez.
    expect(verElShow(main)).toHaveLength(1);
  });

  it("sin juego en el enlace también: siempre el mismo para el mismo sorteo, y sin decir que es el que se vio", async () => {
    const vistos: string[] = [];
    for (const consulta of ["", JUEGO]) {
      vi.resetModules();
      show.reproducir.mockClear();
      await enVerde(await abrir({ signature }, consulta));
      expect(jugado().elegido).toBe(true);
      vistos.push(JSON.stringify(jugado().plan));
    }
    expect(vistos[0]).toBe(vistos[1]);
    expect(jugado().plan[0]!.puestos).toEqual([0, 1, 2]);
  });

  it("el show se baja a la vez que se comprueba, y no después", async () => {
    let contesta = (_x: unknown): void => undefined;
    leer.mockImplementation(() => new Promise((ya) => (contesta = ya as never)));
    const main = await abrir({ signature, show: "1:race.0.1.2" });
    await vi.waitFor(() => expect(show.adelantar).toHaveBeenCalledExactlyOnceWith(V.list, "race", 1), { timeout: 5000 });
    expect(show.reproducir).not.toHaveBeenCalled();
    contesta(guardado());
    await enVerde(main);
    expect(show.reproducir).toHaveBeenCalledOnce();
  });

  it.each([["no baja", () => show.reproducir.mockRejectedValue(new Error("sin red"))], ["lo que lo arranca no baja", () => void vi.doMock("./mirar-sorteo", () => new Promise(() => undefined))]])("si el show %s, la página lo dice y deja pedirlo de nuevo, sin contar quién ganó", async (_, antes) => {
    antes();
    apurar();
    const main = await abrir({ signature, show: "1:race.0.1.2" });
    vi.doUnmock("./mirar-sorteo");
    await vi.waitFor(() => expect(titulo(main)).toBe(TEXTOS_EN_MARCHA.es.vShowNoLlego), { timeout: 8000 });
    expect(main.querySelector("#v-volver")?.textContent).toBe(TEXTOS_EN_MARCHA.es.vShowOtraVez);
    expect(telon()).toBeNull();
    await new Promise((r) => deVerdad(r, 600));
    expect(queGanaron(main)).toEqual([]);
    expect(vistos()).toEqual([]);
  });

  it("para los controles, con ?instant=1 abre directo", async () => {
    const main = await abrir({ signature, show: "1:race.0.1.2" }, "&instant=1");
    await enVerde(main);
    expect(show.reproducir).not.toHaveBeenCalled();
    expect(queGanaron(main)).toEqual([uno, dos, tres]);
    // Ninguna persona lo vio.
    expect(vistos()).toEqual([]);
  });
});

describe("lo que no se festeja", () => {
  const sinShow = async (main: HTMLElement, clase: string) => {
    await vi.waitFor(() => expect(main.querySelector("#verdict")?.className).toBe(`verdict ${clase}`), { timeout: 5000 });
    expect(show.reproducir).not.toHaveBeenCalled();
    expect(telon()).toBeNull();
  };
  it("uno que no cuadra se dice enseguida", async () => {
    leer.mockResolvedValue({ ...guardado(), sello: { ...sello, listHash: "ab".repeat(32) } });
    const main = await abrir({ signature, show: "1:race.0.1.2" });
    await sinShow(main, "bad");
    expect(queGanaron(main)).toEqual([]);
    expect(vistos()).toEqual([]);
  });
  it("uno que no se pudo mirar, también", async () => {
    leer.mockRejectedValue(new TypeError("Failed to fetch"));
    apurar();
    const main = await abrir({ signature, show: "1:race.0.1.2" });
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vVerdictUnknown), { timeout: 8000 });
    expect(show.reproducir).not.toHaveBeenCalled();
    expect(telon()).toBeNull();
  });
  it("un enlace sin sorteo no deja el telón puesto", async () => {
    history.replaceState(null, "", "/verificar.html");
    const pagina = new DOMParser().parseFromString(paginaNueva("verificar.html", readFileSync("verificar.html", "utf8"), {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "", "text/html");
    pagina.querySelectorAll("script").forEach((s) => s.remove());
    document.body.replaceChildren(...Array.from(pagina.body.childNodes, (n) => document.importNode(n, true)));
    await import("./verify");
    expect(telon()).toBeNull();
  });
});

describe("antes de que salga el número", () => {
  beforeEach(() => leer.mockResolvedValue(guardado("Libros", false)));

  it.each([["es", "Falta un momento", "Quedate, empieza solo."], ["en", "Just a moment", "Stay, it starts by itself."]])("espera ahí mismo con las palabras del sitio, sin ningún número (%s)", async (idioma, dice, detalle) => {
    enLaHora(-40);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    const main = await abrir({}, JUEGO, { idioma });
    await vi.waitFor(() => expect(titulo(main)).toBe(dice), { timeout: 5000 });
    const cartel = main.querySelector("#verdict")!;
    expect(main.querySelector("#verdict-detail")?.textContent).toBe(detalle);
    expect([...main.querySelectorAll("#verdict-kicker, #verdict-title, #verdict-detail")].map((x) => x.textContent).join(" ")).not.toMatch(/\d/);
    expect(cartel.querySelector("[role=timer], #v-ver-quien")).toBeNull();
    // Las tres marcas de siempre para un sorteo que espera su número.
    await vi.waitFor(() => expect([...main.querySelectorAll<HTMLElement>(".s-prueba")].map((x) => x.dataset.estado)).toEqual(["ok", "pending", "pending"]));
    expect(queGanaron(main)).toEqual([]);
  });

  it("si falta mucho dice a qué hora sale, y no que falta un momento", async () => {
    enLaHora(-3600);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    const main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(titulo(main)).toBe("El número todavía no salió"), { timeout: 5000 });
    // Sigue esperando sola: no manda a nadie a irse y volver.
    const dice = main.querySelector("#verdict")!.textContent!;
    expect(dice).toMatch(/Sale a las \d{1,2}:\d{2}.*Si dejás esta página abierta, lo ves apenas salga\./);
    expect(dice).not.toContain("Volvé a abrir");
  });

  it("cuando sale, el show arranca solo con quién gana ya decidido, y después queda el veredicto", async () => {
    const reloj = enLaHora(-0.3);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    show.reproducir.mockImplementation(async () => {
      // Lo termina de grabar quien organiza, mientras tanto.
      leer.mockResolvedValue(guardado());
      await new Promise((r) => setTimeout(r, 3500));
      return true;
    });
    const main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(titulo(main)).toBe("Ya casi"), { timeout: 5000 });
    expect(show.reproducir).not.toHaveBeenCalled();
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await vi.waitFor(() => expect(show.reproducir).toHaveBeenCalledOnce(), { timeout: 8000 });
    expect(show.reproducir.mock.calls[0]![0]).toMatchObject([{ plan: [{ juego: "wheel", puestos: [0, 1, 2] }], r: { firma: signature, semilla: randomness, ganadores: winners } }]);
    await enVerde(main);
    expect(queGanaron(main)).toEqual([uno, dos, tres]);
  });

  it.each([
    ["sin juego en el enlace", "", () => undefined],
    ["con un juego que no se puede mostrar", "&juego=nada", () => undefined],
    ["si el aparato pide menos movimiento", JUEGO, conMenosMovimiento],
  ])("%s el show arranca igual, y el cartel cambia solo cuando se graba", async (_, consulta, antes) => {
    antes();
    const reloj = enLaHora(-0.3);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    const main = await abrir({}, consulta);
    await vi.waitFor(() => expect(titulo(main)).toBe("Ya casi"), { timeout: 5000 });
    expect(detalle(main)).toBe("Quedate, empieza solo.");
    expect(document.body.dataset.funcion).toBe("espera");
    expect(telon()).toBeNull();
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vVerdictPending), { timeout: 5000 });
    expect(queGanaron(main)).toEqual([uno, dos, tres]);
    // Se está grabando: cómo terminarlo a mano no aparece para irse enseguida.
    expect(main.querySelector<HTMLElement>("#finish-box")?.style.display).toBe("none");
    leer.mockResolvedValue(guardado());
    await enVerde(main);
    expect(queGanaron(main)).toEqual([uno, dos, tres]);
    expect(document.body.dataset.funcion).toBeUndefined();
    expect(show.reproducir).toHaveBeenCalledOnce();
    expect(main.querySelector<HTMLElement>("#finish-box")?.style.display).toBe("none");
  });

  it("cuando el cartel pasa a verde solo, aparece también lo que faltaba, y se cuenta una sola verificación", async () => {
    vi.stubEnv("VITE_PAGOS", "1");
    const reloj = enLaHora(-0.3);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    const main = await abrir();
    await vi.waitFor(() => expect(titulo(main)).toBe("Ya casi"), { timeout: 5000 });
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vVerdictPending), { timeout: 5000 });
    expect(main.querySelector("#v-proof")?.textContent).not.toContain("on-chain");
    leer.mockResolvedValue(guardado());
    await enVerde(main);
    expect(main.querySelector("#v-proof")?.textContent).toContain("on-chain");
    // El panel de premios se muestra recién con el verde.
    await vi.waitFor(() => expect(pagos.mostrarPagosDelComprobante).toHaveBeenLastCalledWith(expect.objectContaining({ veredicto: "verde" }), "Libros"));
    expect(contador.contarVeredicto.mock.calls.map(([v]) => v)).toEqual(["yellow"]);
  });

  it("con el reloj del aparato adelantado, espera igual y no dice que falló", async () => {
    // Faltan dos minutos, y para este aparato salió hace tres.
    const reloj = enLaHora(180);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    apuro = 100;
    const main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(titulo(main)).toBe("Falta un momento"), { timeout: 5000 });
    for (let s = 200; s <= 260; s += 20) {
      reloj.mockReturnValue((roundTime(round) + s) * 1000);
      await new Promise((r) => deVerdad(r, 150));
      expect(titulo(main)).toBe("Falta un momento");
    }
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    await vi.waitFor(() => expect(show.reproducir).toHaveBeenCalledOnce(), { timeout: 5000 });
  });

  it("sin internet y pasada la hora, lo dice enseguida: no espera", async () => {
    enLaHora(180);
    elNumero.mockRejectedValue(new TypeError("Failed to fetch"));
    apuro = 100;
    const main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vCannotFinish), { timeout: 5000 });
  });

  it("quien esperó sin juego en el enlace lo puede terminar, como siempre", async () => {
    const reloj = enLaHora(-0.3);
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
    const main = await abrir();
    await vi.waitFor(() => expect(titulo(main)).toBe("Ya casi"), { timeout: 5000 });
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    apurar();
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vVerdictPending), { timeout: 8000 });
    await vi.waitFor(() => {
      expect(main.querySelector<HTMLElement>("#finish-box")?.style.display).toBe("flex");
      expect(main.querySelector<HTMLElement>("#btn-finish")?.style.display).toBe("");
    }, { timeout: 8000 });
  });

  it("con el reloj del aparato atrasado y el número ya afuera, no espera nada", async () => {
    enLaHora(-3600);
    const main = await abrir();
    await vi.waitFor(() => expect(queGanaron(main)).toEqual([uno, dos, tres]), { timeout: 5000 });
  });
});

describe("con el número recién salido", () => {
  it("al cerrar el show no vuelve a empezar: el resultado se fue leyendo mientras tanto", async () => {
    leer.mockResolvedValue(guardado("Libros", false));
    enLaHora(20);
    const dicho: (string | null | undefined)[] = [];
    let main!: HTMLElement;
    show.reproducir.mockImplementation(async () => {
      leer.mockResolvedValue(guardado());
      await new Promise((r) => setTimeout(r, 4500));
      new MutationObserver(() => dicho.push(main.querySelector("#v-winners")?.childElementCount ? "con quien ganó" : titulo(main))).observe(main.querySelector("#verdict-title")!, { childList: true });
      return true;
    });
    main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(main.querySelector("#verdict")?.className).toBe("verdict ok"), { timeout: 12_000 });
    expect(dicho[0]).toBe("con quien ganó");
  }, 20_000);

  it("con varios juegos, se ven todos", async () => {
    enLaHora(20);
    const main = await abrir({ show: "1:race.2:wheel.0.1" });
    await vi.waitFor(() => expect(show.reproducir).toHaveBeenCalledOnce(), { timeout: 5000 });
    expect(show.reproducir.mock.calls[0]![0]).toMatchObject([{ plan: [{ juego: "race", puestos: [2] }, { juego: "wheel", puestos: [0, 1] }] }]);
    await enVerde(main);
  });

  it("quien mira nunca puede terminar el sorteo, tampoco si falta grabarlo", async () => {
    leer.mockResolvedValue(guardado("Libros", false));
    enLaHora(20);
    const main = await abrir({}, JUEGO);
    await vi.waitFor(() => expect(titulo(main)).toBe(T.es.vVerdictPending), { timeout: 5000 });
    expect(show.reproducir).toHaveBeenCalledOnce();
    apurar();
    await vi.waitFor(() => expect(main.querySelector<HTMLElement>("#finish-box")?.style.display).toBe("flex"), { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 1500));
    expect(main.querySelector<HTMLElement>("#btn-finish")?.style.display).toBe("none");
    // Queda dicho quién lo termina, con a dónde ir.
    expect(main.querySelector<HTMLElement>("#finish-box")?.style.cssText).toBe("display: flex;");
    expect(main.querySelector("#finish-mis")?.textContent).toBe(T.es.vFinishAbrirMis);
  });
});

describe("los suplentes", () => {
  beforeEach(() => leer.mockResolvedValue(guardado(CON_SUPLENTE)));

  it.each([[true, "es", "Suplente"], [false, "en", "Alternate"]])("van aparte de quienes ganan, según lo sellado y no según el enlace (cara nueva: %s, %s)", async (caraNueva, idioma, rotulo) => {
    const main = await abrir({ signature, prize: "Otro" }, "", { caraNueva, idioma });
    await enVerde(main);
    expect(queGanaron(main)).toEqual([uno, dos]);
    expect([...main.querySelectorAll(".winner-prize")].map((x) => x.textContent?.replace(/^.*(?=Libros)/, ""))).toEqual(["Libros", "Libros"]);
    expect(main.querySelector(".v-suplentes")?.textContent).toBe(`${rotulo} ${tres}`);
    // Los pasos para rehacerlo siguen con todos los lugares que salieron.
    expect(main.querySelector("#v-steps")?.textContent).toContain(`[${winners.join(", ")}]`);
  });

  it("el show corona solo a quienes ganan y sabe quién quedó de suplente", async () => {
    const main = await abrir({}, JUEGO);
    await enVerde(main);
    expect(show.reproducir.mock.calls[0]![0]).toMatchObject([{ plan: [{ juego: "wheel", puestos: [0, 1] }], premio: "Libros", suplentes: [winners[2]], r: { ganadores: winners.slice(0, 2) } }]);
  });

  it("un enlace que corona al suplente no vale: se ve otro, con quienes ganaron", async () => {
    const main = await abrir({ signature, show: "1:race.0.1.2" });
    await enVerde(main);
    expect(jugado()).toMatchObject({ elegido: true, plan: [{ puestos: [0, 1] }] });
  });
});

describe("por dónde va el show principal", () => {
  const r = { ronda: round, nombres: V.list } as unknown as Revision, plan = [{ juego: "race" as const, puestos: [0] }];
  it.each([[4, false], [7, false], [9, true], [20, true], [300, false], [-5, false]])("%i segundos después del número: por la mitad, %s", async (pasaron, si) => {
    const { dondeVa } = await import("./ui/donde-va"), va = dondeVa({ r, plan, premio: "" }, (roundTime(round) + pasaron) * 1000);
    if (!si) return expect(va).toBeUndefined();
    expect((performance.now() - (va?.inicio ?? 0)) / 1000).toBeCloseTo(pasaron - 4.6, 0);
    expect(va!.margen).toBeGreaterThan(0);
  });
  it("en Rápido la sala larga antes, sin la cuenta", async () => {
    const [{ dondeVa }, { forzarRitmo }] = await Promise.all([import("./ui/donde-va"), import("./state")]);
    forzarRitmo("rapido");
    const va = dondeVa({ r, plan, premio: "" }, (roundTime(round) + 6.5) * 1000);
    expect((performance.now() - (va?.inicio ?? 0)) / 1000).toBeCloseTo(3.5, 1);
  });
});

describe("esperar el número", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: (roundTime(round) - 330) * 1000 });
    elNumero.mockImplementation(async () => new Response("", { status: 404 }));
  });
  afterEach(() => void vi.useRealTimers());
  const falta = { veredicto: "sin-red", falta: "sin-ronda", ronda: round } as Revision, listo = { veredicto: "verde", ronda: round } as Revision;

  it("dice que falta mucho, poco y casi, y pregunta recién a la hora", async () => {
    const { esperarElNumero } = await import("./mirar-sorteo"), dicho: string[] = [], revisar = vi.fn(async () => listo);
    const fin = esperarElNumero(falta, 60, revisar, (x) => void (dicho.at(-1) !== x && dicho.push(x)));
    await vi.advanceTimersByTimeAsync(329_000);
    expect(dicho).toEqual(["lejos", "poco", "casi"]);
    expect(revisar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(await fin).toBe(listo);
    expect(revisar).toHaveBeenCalledOnce();
  });

  it("si el número no llega sigue probando un minuto, y ahí deja lo que haya", async () => {
    const { esperarElNumero } = await import("./mirar-sorteo"), revisar = vi.fn(async () => falta);
    const fin = esperarElNumero(falta, 60, revisar, () => undefined);
    await vi.advanceTimersByTimeAsync(395_000);
    expect(await fin).toBe(falta);
    expect(revisar.mock.calls.length).toBeGreaterThan(20);
  });

  it.each([["en la espera", 100_000], ["mientras probaba", 331_000]])("si el teléfono se durmió %s, al despertar pregunta igual y sigue probando", async (_, cuando) => {
    let hay = falta;
    const { esperarElNumero } = await import("./mirar-sorteo"), revisar = vi.fn(async () => hay);
    const fin = esperarElNumero(falta, 60, revisar, () => undefined);
    await vi.advanceTimersByTimeAsync(cuando);
    // Una hora con todo quieto. Al volver, la red tarda un momento en contestar.
    vi.setSystemTime((roundTime(round) + 3600) * 1000);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(5_000);
    hay = listo;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await Promise.race([fin, Promise.resolve("sigue esperando")])).toBe(listo);
  });

  it("con el reloj del aparato atrasado, se entera de que ya salió sin esperar a su hora", async () => {
    const { esperarElNumero } = await import("./mirar-sorteo"), revisar = vi.fn(async () => listo);
    const fin = esperarElNumero(falta, 60, revisar, () => undefined);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(revisar).not.toHaveBeenCalled();
    elNumero.mockImplementation(async () => new Response(JSON.stringify({ round, signature })));
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await Promise.race([fin, Promise.resolve("sigue esperando")])).toBe(listo);
  });

  it("con las fuentes colgadas, avisa pasado un minuto y no tres", async () => {
    vi.setSystemTime((roundTime(round) + 1) * 1000);
    // Cada vuelta tarda lo que tardan seis pedidos sin contestar.
    const { esperarElNumero } = await import("./mirar-sorteo"), revisar = vi.fn(() => new Promise<Revision>((ya) => setTimeout(() => ya(falta), 40_000)));
    const fin = esperarElNumero(falta, 60, revisar, () => undefined);
    await vi.advanceTimersByTimeAsync(85_000);
    expect(await Promise.race([fin, Promise.resolve("sigue esperando")])).toBe(falta);
  });

  it("con el reloj atrasado y una fuente que no contesta, se entera por otra", async () => {
    const { preguntarYa } = await import("./numero-recien");
    const api = "https://api.drand.sh", aCual = () => elNumero.mock.calls.map(([x]) => new URL(String(x)).origin);
    elNumero.mockImplementation(async (x: string) => {
      if (new URL(x).origin === api) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({ round, signature }));
    });
    const sale = preguntarYa(round);
    await vi.advanceTimersByTimeAsync(100);
    expect((await sale).signature).toBe(signature);
    // Si una dice que todavía no salió, no se molesta a las otras.
    elNumero.mockReset().mockImplementation(async () => new Response("", { status: 404 }));
    const falla = expect(preguntarYa(round)).rejects.toThrow("404");
    await vi.advanceTimersByTimeAsync(100);
    await falla;
    expect(aCual()).toEqual([api, api]);
  });

  it("con la pestaña tapada el show no arranca hasta que vuelve", async () => {
    vi.useRealTimers();
    const tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const { verElShow } = await import("./mirar-sorteo"), fin = verElShow({ r: { ronda: round, nombres: [] }, plan: [] } as never, {} as never);
    await new Promise((r) => setTimeout(r, 30));
    expect(show.reproducir).not.toHaveBeenCalled();
    tapada.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await fin).toBe(true);
  });
});
