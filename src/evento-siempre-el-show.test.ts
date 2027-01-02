// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { listHash } from "./protocol/canonical";
import { encodeEvento } from "./protocol/evento";
import { roundTime } from "./protocol/quicknet";
import { select } from "./protocol/select";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";
import { contratosOficiales } from "./stellar/oficiales";

/**
 * La página de un evento también es su show (docs/ux.md, Un enlace para todo el evento): quién ganó cada sorteo se descubre viéndolo. En
 * cada cambio de la página, mientras un show no coronó, se mira que quien ganó no esté escrito en ningún lado. El show es el de verdad, con
 * un juego de mentira, y los sorteos se rehacen de verdad.
 */
const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), hoja: vi.fn() }));
vi.mock("./games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true, preloadGame: () => undefined }));
vi.mock("./games/pixi", () => ({ playPixi: motor.pixi, preloadPixi: async () => undefined }));
vi.mock("./games/mundo", () => ({ mundoShow: motor.mundo }));
vi.mock("./music", async (de) => ({ ...(await de<object>()), startMusic: () => undefined }));
vi.mock("./ui/hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => (await motor.hoja(), { poner: () => undefined, quitar: () => undefined, sacar: () => undefined }) }));
vi.mock("./ui/show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./ui/show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: () => undefined, esperarElShow: async () => undefined, esperarALaGente: async () => undefined, pantallaDelShow: () => null }));
vi.mock("./contar", async (de) => ({ ...(await de<object>()), contarAperturaDeEvento: () => undefined }));
/** Los premios pagados de una campaña dicen a quién: acá, cualquier sorteo tiene los suyos. */
vi.mock("./ui/premios-del-comprobante", () => ({ htmlDeLosPremios: (r: { nombres: string[]; ganadores: number[] }) => `<p class="pagos">Pagado a ${r.ganadores.map((i) => r.nombres[i]).join(", ")}</p>` }));
vi.mock("./protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));

const { round, signature, randomness } = V.quicknet;
const bytes = (hex: string): Uint8Array => Uint8Array.from(hex.match(/../g) ?? [], (x) => parseInt(x, 16));
const quienes = (names: string[], k = 1): string[] => select(bytes(randomness), listHash(names), names.length, k).map((i) => names[i] as string);
/** Dos sorteos de la misma gente: en el segundo ya no está quien ganó el primero. */
const [PRIMERA] = quienes(V.list) as [string], OTRA = V.list.filter((n) => n !== PRIMERA), [SEGUNDA] = quienes(OTRA) as [string];
/** Lo que guarda el contrato de Oficial: todos salieron de la herramienta, con su número. De uno sin guardar no hay show (`sin-guardar-pagina.test.ts`). */
const [OFICIAL] = contratosOficiales("mainnet") as [ReturnType<typeof contratosOficiales>[number]], guardados = new Map<string, { sello: object; resultado: object | null }>();
const sorteo = (names: string[], prize: string, mas: { ganadores?: string[]; [otro: string]: unknown } = {}) => {
  const id = String(guardados.size + 1), huella = listHash(names), numWinners = mas.ganadores?.length ?? 1, winners = select(bytes(randomness), huella, names.length, numWinners), sealedAt = roundTime(round) - 600 + guardados.size;
  const sello = { id, organizer: `G${"B".repeat(55)}`, listHash: Buffer.from(huella).toString("hex"), count: names.length, numWinners, round, sealedAt, meta: prize, prize, drawn: true, contract: OFICIAL.contractId, winners };
  const registro = { wasm: OFICIAL.wasmSha256, siguiente: 1000, sello, resultado: { raffleId: id, round, signature, randomness, winners, drawnAt: roundTime(round) } };
  guardados.set(id, registro);
  return { v: 1, names, round, signature, prize, ganadores: quienes(names), net: "mainnet", contract: OFICIAL.contractId, id, sealedAt, ...mas };
};
/** Esa noche se hicieron los del enlace y ninguno más. */
let esaNoche: object[] = [];
const DOS = [sorteo(V.list, "Una bici", { show: "1:race.0" }), sorteo(OTRA, "Un termo", { show: "1:trompo.0" })];

/** Todo lo que se puede ver, leer, oír o imprimir. Los textos del armado no cuentan, ni la dirección de un comprobante, que lleva la lista entera. */
function loDice(): string {
  const copia = document.body.cloneNode(true) as HTMLElement;
  copia.querySelectorAll("script").forEach((e) => e.remove());
  copia.querySelectorAll("a[href*='/verificar']").forEach((e) => e.removeAttribute("href"));
  return document.title + copia.innerHTML;
}
/** Quiénes se pueden nombrar ya, y las veces que alguien apareció antes de tiempo. */
const seSabe = new Set<string>(), antes: string[] = [];
let mira: MutationObserver;
const lienzo = () => document.getElementById("race-canvas") as HTMLElement;
/** Lo del show se pide dos veces: una mientras se comprueba, para adelantar, y otra al arrancar. */
const AL_ARRANCAR = 2;
/** El juego anuncia a quien ganó, como los de verdad. */
function coronar(gano: string): void {
  seSabe.add(gano);
  lienzo().dataset.corona = "1";
}

const pausas: ReturnType<typeof setTimeout>[] = [], deVerdad = globalThis.setTimeout;
let apuro = 1;
/** Lo que oye la página de ahora cuando alguien se va. La que se fue ya no oye nada. */
const oyen: [EventTarget, string, EventListenerOrEventListenerObject][] = [], dejarDeOir = (): void => oyen.splice(0).forEach(([de, que, f]) => de.removeEventListener(que, f));
beforeEach(async () => {
  apuro = 1;
  for (const de of [window, document]) {
    const oir = de.addEventListener.bind(de) as EventTarget["addEventListener"];
    vi.spyOn(de as EventTarget, "addEventListener").mockImplementation((que, f, como) => {
      if (f && ["pagehide", "visibilitychange"].includes(que)) oyen.push([de, que, f]);
      oir(que, f, como);
    });
  }
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms / apuro, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
  vi.resetModules();
  vi.doUnmock("./ui/reproducir-show");
  vi.doUnmock("./ui/ofrecer-repeticion");
  vi.doMock("./stellar/registro", () => ({ leerRegistros: async () => guardados }));
  vi.doMock("./stellar/seals", async (de) => ({ ...(await de<object>()), escanearContrato: async (c: string) => ({ todos: c === OFICIAL.contractId ? esaNoche : [], truncated: false, leerGanadores: async () => undefined }) }));
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  antes.length = 0;
  seSabe.clear();
  document.getElementById("stadium")?.remove();
  motor.hoja.mockReset();
  const juego = async (_j: string, _n: string[], _g: number[], _b: object, fin: () => void): Promise<boolean> => {
    const { anotarCierre } = await import("./games/en-hora");
    anotarCierre(() => (anotarCierre(null), fin()));
    return true;
  };
  motor.pixi.mockReset().mockImplementation(juego);
  motor.mundo.mockReset().mockImplementation(juego);
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  vi.stubGlobal("scrollTo", () => undefined);
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(async () => {
  mira?.disconnect();
  dejarDeOir();
  vi.restoreAllMocks();
  await new Promise((r) => deVerdad(r, 40));
  globalThis.setTimeout = deVerdad;
  pausas.splice(0).forEach((id) => clearTimeout(id));
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

async function abrir(sorteos: object[] = DOS, consulta = "?lang=es"): Promise<void> {
  esaNoche = [...new Set(sorteos.map((s) => guardados.get((s as { id: string }).id)?.sello))].filter((x) => x !== undefined);
  const hash = await encodeEvento("Fiesta de fin de año", sorteos as Parameters<typeof encodeEvento>[1]);
  history.replaceState(null, "", `/evento.html${consulta}#${hash.replace(/^#/, "")}`);
  const pagina = new DOMParser().parseFromString(paginaNueva("evento.html", readFileSync("evento.html", "utf8"), {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "", "text/html");
  pagina.querySelectorAll("script").forEach((s) => s.remove());
  document.title = pagina.title;
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } });
  document.body.replaceChildren(...Array.from(pagina.body.childNodes, (n) => document.importNode(n, true)), textos);
  const revisar = (): void => {
    const dice = loDice();
    for (const n of [PRIMERA, SEGUNDA]) if (!seSabe.has(n) && dice.includes(n)) antes.push(dice.split(n)[0]?.slice(-140) ?? n);
  };
  mira = new MutationObserver(revisar);
  mira.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  await import("./evento");
  await import("./sitio/evento");
}
/** Lo que hace otra visita en el mismo aparato: la página se carga de nuevo y lo guardado sigue ahí. */
async function volverAAbrir(sorteos?: object[]): Promise<void> {
  mira.disconnect();
  dejarDeOir();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  vi.resetModules();
  document.getElementById("stadium")?.remove();
  await abrir(sorteos);
}
const espera = { timeout: 15_000 };
const enMarcha = (veces = 1) => vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(veces), espera);
const equis = () => (document.querySelector(".rep-x") as HTMLElement).click();
const tarjetas = () => [...document.querySelectorAll<HTMLElement>(".ev-sorteo")];
const gano = (i: number) => tarjetas()[i]?.querySelector(".ev-gana b")?.textContent ?? null;
const comprobados = (n = 2) => vi.waitFor(() => expect([/^verdict (ok|partial)$/.test(document.getElementById("ev-veredicto")?.className ?? ""), tarjetas().length]).toEqual([true, n]), espera);
const tecla = () => document.getElementById("ev-seguir") as HTMLButtonElement;
const dicho = (b: Element | null | undefined) => b?.textContent?.trim() ?? null;
const boton = (i: number) => tarjetas()[i]?.querySelector<HTMLButtonElement>(":scope > .row button") ?? null;
/** Ver quién ganó, sin el show. */
const decirlo = (i: number) => tarjetas()[i]?.querySelector<HTMLButtonElement>(":scope > .row [data-decir]") ?? null;
const respirar = () => new Promise((r) => deVerdad(r, 60));
const juegos = () => motor.pixi.mock.calls.map((c) => c[0] as string);

describe("quién ganó cada sorteo de un evento se descubre en su show", () => {
  it("al abrir arranca solo el primero, al terminar queda en su tarjeta, y la tecla es ver el que sigue", async () => {
    await abrir();
    await enMarcha();
    await comprobados();
    expect([gano(0), gano(1)]).toEqual([null, null]);
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    // La tarjeta queda a la vista y quien usa un lector de pantalla escucha quién ganó.
    await vi.waitFor(() => expect(document.activeElement?.matches(".ev-gana")).toBe(true));
    expect([gano(1), dicho(tecla()), tecla().hidden, dicho(boton(1))]).toEqual([null, "Ver el que sigue", false, "Ver el show"]);
    // Nada arranca otra vez sin que lo pidan.
    await respirar();
    expect(motor.pixi).toHaveBeenCalledTimes(1);
    tecla().click();
    await enMarcha(2);
    coronar(SEGUNDA);
    equis();
    await vi.waitFor(() => expect(gano(1)).toBe(SEGUNDA), espera);
    expect(juegos()).toEqual(["race", "trompo"]);
    expect([...document.querySelectorAll(".pagos")].map(dicho)).toEqual([`Pagado a ${PRIMERA}`, `Pagado a ${SEGUNDA}`]);
    // Con todos vistos la página es la de siempre: la tecla vuelve a ser Mandar, y cada uno se puede ver de nuevo.
    expect(tecla().hidden).toBe(true);
    await vi.waitFor(() => expect(document.getElementById("ev-compartir")?.classList.contains("s-tecla")).toBe(true));
    await vi.waitFor(() => expect(tarjetas().map((t) => dicho(t.querySelector(".s-mas [data-repeticion]")))).toEqual(["Ver el show", "Ver el show"]));
    // Con quien ganó a la vista queda un botón, el de siempre.
    expect(tarjetas().map((t) => [...t.querySelectorAll(":scope > .row > *")].map(dicho))).toEqual([["Ver su comprobante"], ["Ver su comprobante"]]);
    expect(antes).toEqual([]);
  });

  it("la tarjeta de uno que no se vio está viva: su premio en el escenario y una sola acción, sin nombres ni comprobante a la vista", async () => {
    await abrir();
    await enMarcha();
    await comprobados();
    await vi.waitFor(() => expect(tarjetas()[1]?.querySelectorAll(".s-ganadores .s-lleva")).toHaveLength(1), espera);
    const [, otra] = tarjetas();
    expect(dicho(otra?.querySelector("h2"))).toContain("Un termo");
    expect(otra?.querySelector(".ev-gana, .s-oro")).toBeNull();
    expect([...(otra?.querySelectorAll(":scope > .row > *") ?? [])].map(dicho)).toEqual(["Ver el show"]);
    // El comprobante dice quién ganó: tampoco está plegado en Lo que se comprobó.
    expect(otra?.querySelector("a[href*='/verificar']")).toBeNull();
    expect(antes).toEqual([]);
  });

  it("cerrarlo a la mitad no dice nada: la tarjeta y la tecla ofrecen lo que de verdad pasa, y se revela cuando termina", async () => {
    await abrir();
    await enMarcha();
    await comprobados();
    equis();
    // Volver al show se dice solo del que siguió en chico. Uno que terminó al cerrarse empieza de nuevo, y se ofrece como lo que es.
    await vi.waitFor(() => expect(document.querySelector("main")?.hasAttribute("inert")).toBe(false), espera);
    await vi.waitFor(() => expect(document.activeElement).toBe(boton(0)), espera);
    const sigueVivo = document.body.dataset.showChico !== undefined, ofrece = sigueVivo ? "Volver al show" : "Ver el show";
    expect([dicho(boton(0)), dicho(tecla()), dicho(boton(1)), gano(0)]).toEqual([ofrece, ofrece, "Ver el show", null]);
    boton(0)?.click();
    await enMarcha(sigueVivo ? 1 : 2);
    await vi.waitFor(() => expect(document.querySelector("main")?.hasAttribute("inert")).toBe(true), espera);
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(antes).toEqual([]);
  });

  it("el que sigue en chico lo hace adentro de su tarjeta, también si la lista se escribe de nuevo, y los otros esperan", async () => {
    let termina = (_: boolean): void => undefined, vuelve = 0, corre = 0;
    vi.doMock("./ui/reproducir-show", () => ({
      adelantar: () => undefined,
      reproducir: (_s: unknown, _a: unknown, _ms: number, pagina?: { alAchicar(v: () => void): HTMLElement; alVolver(): void }) => {
        corre++;
        // El que arranca solo pasa por la espera de la página: acá se prueba el que se pidió con un toque.
        if (!pagina) return Promise.resolve(false);
        const lugar = pagina.alAchicar(() => (vuelve++, pagina.alVolver()));
        lugar.dataset.show = "chico";
        return new Promise<boolean>((r) => (termina = r));
      },
    }));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect([corre > 0, boton(0)?.hasAttribute("aria-busy")]).toEqual([true, false]), espera);
    if (!document.querySelector(".ev-hueco")) boton(0)?.click();
    await vi.waitFor(() => expect(tarjetas()[0]?.querySelector(":scope > .ev-hueco")).not.toBeNull(), espera);
    const hueco = document.querySelector(".ev-hueco"), van = corre;
    expect([dicho(boton(0)), dicho(tecla())]).toEqual(["Volver al show", "Volver al show"]);
    (await import("./idioma")).setLang("en");
    expect(document.querySelector(".ev-sorteo > .ev-hueco")).toBe(hueco);
    await vi.waitFor(() => expect([dicho(boton(0)), dicho(tecla())]).toEqual(["Back to the show", "Back to the show"]));
    // Con uno en marcha, tocar otro no abre un segundo show encima.
    boton(1)?.click();
    await respirar();
    expect(corre).toBe(van);
    tecla().click();
    expect([vuelve, document.querySelector(".ev-hueco")]).toEqual([1, null]);
    seSabe.add(PRIMERA);
    termina(true);
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(antes).toEqual([]);
  });

  it("lo que se vio se recuerda en el aparato, sin ningún nombre: la próxima vez arranca el primero que falta", async () => {
    await abrir();
    await enMarcha();
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(V.list.filter((n) => JSON.stringify({ ...localStorage }).includes(n))).toEqual([]);
    await volverAAbrir();
    await enMarcha(2);
    await comprobados();
    expect([juegos().at(-1), gano(0), gano(1)]).toEqual(["trompo", PRIMERA, null]);
    coronar(SEGUNDA);
    equis();
    await vi.waitFor(() => expect(gano(1)).toBe(SEGUNDA), espera);
    // Quien ya los vio todos abre la página de siempre, sin ningún show que arranque.
    await volverAAbrir();
    await vi.waitFor(() => expect([gano(0), gano(1)]).toEqual([PRIMERA, SEGUNDA]), espera);
    await respirar();
    expect([motor.pixi.mock.calls.length, tecla().hidden]).toEqual([2, true]);
    expect(antes).toEqual([]);
  });

  it("sin juego en el enlace se juega uno del selector que ande con esa gente, y siempre el mismo", async () => {
    const sin = [sorteo(V.list, "Una bici")];
    await abrir(sin);
    await enMarcha();
    await volverAAbrir(sin);
    await enMarcha(2);
    const [uno, otro] = juegos(), { DE_LA_CASA } = await import("./ui/repeticion-enlace"), { playableGame } = await import("./state");
    expect(uno).toBe(otro);
    expect(DE_LA_CASA).toContain(uno);
    expect(playableGame(uno as (typeof DE_LA_CASA)[number], V.list.length, undefined, [0])).toBe(uno);
    expect(antes).toEqual([]);
  });

  it("si el show pedido tampoco llega, lo dice y no revela nada: quién ganó sale con su cuenta recién si la persona lo elige", async () => {
    motor.hoja.mockRejectedValue(new Error("sin red"));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect(motor.hoja).toHaveBeenCalled(), espera);
    await vi.waitFor(() => expect([dicho(boton(0)), boton(0)?.hasAttribute("aria-busy")]).toEqual(["Ver el show", false]), espera);
    // Del que arrancó solo no se dice nada: nadie lo había pedido.
    expect(decirlo(0)).toBeNull();
    boton(0)?.click();
    await vi.waitFor(() => expect(dicho(boton(0))).toBe("No se abrió. Tocá otra vez"), espera);
    await vi.waitFor(() => expect(document.activeElement).toBe(boton(0)));
    await respirar();
    expect([gano(0), dicho(decirlo(0)), decirlo(1), dicho(tecla()), localStorage.getItem("tinkazo.shows-vistos")]).toEqual([null, "Ver quién ganó", null, "Ver el show", null]);
    const cuenta: (string | null)[] = [], ojo = new MutationObserver(() => cuenta.push(dicho(boton(0))));
    ojo.observe(document.getElementById("ev-lista") as HTMLElement, { subtree: true, childList: true, characterData: true });
    apuro = 5;
    decirlo(0)?.click();
    await vi.waitFor(() => expect(cuenta).toContain("1"), { ...espera, interval: 5 });
    expect(gano(0)).toBeNull();
    seSabe.add(PRIMERA);
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    ojo.disconnect();
    expect(["3", "2", "1"].every((n) => cuenta.includes(n))).toBe(true);
    expect(antes).toEqual([]);
  });

  it("uno que no se abrió se puede pedir de nuevo, y si llega queda como cualquier otro", async () => {
    for (let van = 0; van <= AL_ARRANCAR; van++) motor.hoja.mockRejectedValueOnce(new Error("sin red"));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect([motor.hoja.mock.calls.length, boton(0)?.hasAttribute("aria-busy")]).toEqual([AL_ARRANCAR, false]), espera);
    boton(0)?.click();
    await vi.waitFor(() => expect(decirlo(0)).not.toBeNull(), espera);
    tecla().click();
    await enMarcha();
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(decirlo(0)).toBeNull();
    expect(antes).toEqual([]);
  });

  /** Un show de mentira que cada vez termina como dice la lista: no llegó, o se fue sin decir quién ganó. */
  const terminaCada = (...como: ("no llega" | "sin decirlo")[]) => {
    const reproducir = vi.fn(async () => {
      if (como.shift() === "no llega") throw new Error("sin red");
      return false;
    });
    vi.doMock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir }));
    return (veces: number) => vi.waitFor(() => expect([reproducir.mock.calls.length, document.body.dataset.evShow]).toEqual([veces, undefined]), espera);
  };

  it("uno que se cuelga termina como si lo hubieran cerrado: desde la segunda vez deja elegir saberlo sin el show", async () => {
    const termino = terminaCada();
    await abrir();
    await comprobados();
    await termino(1);
    expect([dicho(boton(0)), decirlo(0)]).toEqual(["Ver el show", null]);
    boton(0)?.click();
    await termino(2);
    // Se abrió las dos veces: no se dice que no.
    expect([dicho(boton(0)), dicho(decirlo(0)), decirlo(1), gano(0), localStorage.getItem("tinkazo.shows-vistos")]).toEqual(["Ver el show", "Ver quién ganó", null, null, null]);
    apuro = 5;
    seSabe.add(PRIMERA);
    decirlo(0)?.click();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(antes).toEqual([]);
  });

  it.each([["epico", "epico"], ["otro", undefined], [undefined, undefined]])("con la sala en %s el show va con su ritmo (%s): nadie sabe quién ganó antes que ella", async (ritmo, va) => {
    const reproducir = vi.fn(async (_: readonly { ritmo?: string }[]) => false);
    vi.doMock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir }));
    await abrir([{ ...DOS[0], ...(ritmo ? { ritmo } : {}) }]);
    await vi.waitFor(() => expect(reproducir).toHaveBeenCalled(), espera);
    expect(reproducir.mock.calls[0]?.[0][0]?.ritmo).toBe(va);
  });

  it("el que se pide con un toque tiene un minuto para llegar, y el que arranca solo, veinte segundos", async () => {
    const reproducir = vi.fn(async (..._: unknown[]) => false);
    vi.doMock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir }));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect([reproducir.mock.calls.length, document.body.dataset.evShow]).toEqual([1, undefined]), espera);
    boton(0)?.click();
    await vi.waitFor(() => expect(reproducir).toHaveBeenCalledTimes(2), espera);
    const [solo, pedido] = reproducir.mock.calls.map((c) => Number(c[2])) as [number, number];
    expect(solo).toBeLessThanOrEqual(20_000);
    expect(pedido).toBeGreaterThan(30_000);
    expect(pedido).toBeLessThanOrEqual(60_000);
  });

  it("con el teléfono bloqueado o en otra aplicación el tiempo no corre: al volver, el show que se pidió sigue llegando", async () => {
    let llega = (): void => undefined;
    vi.doMock("./ui/ofrecer-repeticion", async (de) => (await new Promise<void>((ya) => (llega = ya)), de()));
    const tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    // Cuarenta veces más rápido: en dos segundos pasa de sobra todo lo que se espera a un show.
    apuro = 40;
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect(dicho(boton(0))).toBe("Preparando el show"), espera);
    boton(0)?.click();
    await new Promise((r) => deVerdad(r, 2000));
    expect([dicho(boton(0)), decirlo(0)]).toEqual(["Preparando el show", null]);
    apuro = 1;
    tapada.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    llega();
    await enMarcha();
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(antes).toEqual([]);
  });

  /** La pantalla completa de un navegador que la da. */
  const pantallaCompleta = () => {
    const raiz = document.documentElement, ahora = { en: null as Element | null }, pide = vi.fn(async () => void (ahora.en = raiz));
    Object.assign(raiz, { requestFullscreen: pide });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => ahora.en });
    Object.assign(document, { exitFullscreen: async () => void (ahora.en = null) });
    const sacar = (): void => [raiz, document].forEach((de) => ["requestFullscreen", "fullscreenElement", "exitFullscreen"].forEach((que) => Reflect.deleteProperty(de, que)));
    return { ahora, pide, sacar };
  };

  it("el que se pide con un toque entra en pantalla completa, la suelta al achicarse y la recupera al volver. El que arranca solo no la pide", async () => {
    const { ahora, pide, sacar } = pantallaCompleta();
    try {
      await abrir();
      await enMarcha();
      await comprobados();
      coronar(PRIMERA);
      equis();
      await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
      expect(pide).not.toHaveBeenCalled();
      tecla().click();
      await enMarcha(2);
      expect(ahora.en).toBe(document.documentElement);
      equis();
      await vi.waitFor(() => expect(dicho(tecla())).toBe("Volver al show"), espera);
      expect(ahora.en).toBeNull();
      tecla().click();
      await vi.waitFor(() => expect(ahora.en).toBe(document.documentElement), espera);
      coronar(SEGUNDA);
      equis();
      await vi.waitFor(() => expect(gano(1)).toBe(SEGUNDA), espera);
      expect([ahora.en, antes]).toEqual([null, []]);
    } finally {
      sacar();
    }
  });

  it("con el show en chico, el juego del premio que sigue no lleva la página a la pantalla completa", async () => {
    const { ahora, pide, sacar } = pantallaCompleta(), ganan = quienes(V.list, 2);
    ganan.forEach((n) => seSabe.add(n));
    for (let van = 0; van < AL_ARRANCAR; van++) motor.hoja.mockRejectedValueOnce(new Error("sin red"));
    try {
      await abrir([sorteo(V.list, "Dos premios", { ganadores: ganan, show: "1:race.1:trompo.0" })]);
      await comprobados(1);
      await vi.waitFor(() => expect([dicho(boton(0)), motor.hoja.mock.calls.length, document.body.dataset.evShow]).toEqual(["Ver el show", AL_ARRANCAR, undefined]), espera);
      boton(0)?.click();
      await enMarcha();
      expect(pide).toHaveBeenCalled();
      equis();
      await vi.waitFor(() => expect(dicho(tecla())).toBe("Volver al show"), espera);
      pide.mockClear();
      lienzo().dataset.corona = "1";
      (await import("./games/en-hora")).cerrarElShow(false);
      await enMarcha(2);
      expect([pide.mock.calls.length, ahora.en]).toEqual([0, null]);
    } finally {
      sacar();
    }
  });

  it("uno que no se abría y después abrió ya no dice que no se abrió, aunque se lo cierre a la mitad", async () => {
    const termino = terminaCada("no llega", "no llega");
    await abrir();
    await comprobados();
    await termino(1);
    boton(0)?.click();
    await termino(2);
    expect([dicho(boton(0)), dicho(decirlo(0))]).toEqual(["No se abrió. Tocá otra vez", "Ver quién ganó"]);
    boton(0)?.click();
    await termino(3);
    expect([dicho(boton(0)), decirlo(0), gano(0)]).toEqual(["Ver el show", null, null]);
    expect(antes).toEqual([]);
  });

  it("el toque dado mientras el que arranca solo se prepara le pone su sonido: el iPhone no deja sonar ningún otro", async () => {
    const abiertos: { state: string; close(): Promise<void>; resume(): Promise<void> }[] = [];
    vi.stubGlobal("AudioContext", class extends EventTarget {
      state = "suspended";
      constructor() { super(); abiertos.push(this); }
      async close() { this.state = "closed"; }
      async resume() { this.state = "running"; }
    });
    let llega = (): void => undefined;
    motor.hoja.mockImplementation(() => new Promise<void>((ya) => (llega = ya)));
    await abrir();
    await comprobados();
    // El show ya abrió el suyo, fuera de todo toque, y espera lo que le falta bajar.
    await vi.waitFor(() => expect([motor.hoja.mock.calls.length, abiertos.length]).toEqual([AL_ARRANCAR, 1]), espera);
    tecla().click();
    expect(abiertos).toHaveLength(2);
    const { usarElDelToque } = await import("./sound");
    llega();
    await enMarcha();
    // El del toque es el que queda esperando para sonar. El otro se cierra, que el iPhone deja abiertos muy pocos.
    expect(abiertos.map((a) => a.state)).toEqual(["closed", "running"]);
    usarElDelToque(null);
  });

  /** La fila que deja la herramienta en Mis sorteos, con el resultado a la vista. */
  const enMisSorteos = (names: string[], mas: object = {}) => ({ organizer: "tk:a", listHash: Buffer.from(listHash(names)).toString("hex"), count: names.length, numWinners: 1, round, sealedAt: 1, prize: "Una bici", winners: quienes(names), proof: "https://tinkazo.app/verificar.html#r", ...mas });
  const anotarEnMisSorteos = (...filas: object[]) => localStorage.setItem("tinkazo.history.testnet", JSON.stringify(filas));

  it("a quien los sorteó en este aparato no se le esconde nada: ya vio cada show en su pantalla", async () => {
    [PRIMERA, SEGUNDA].forEach((n) => seSabe.add(n));
    anotarEnMisSorteos(enMisSorteos(V.list), enMisSorteos(OTRA, { vistos: 1 }));
    await abrir();
    await comprobados();
    expect([gano(0), gano(1), tecla().hidden]).toEqual([PRIMERA, SEGUNDA, true]);
    await vi.waitFor(() => expect(document.getElementById("ev-compartir")?.classList.contains("s-tecla")).toBe(true));
    await respirar();
    expect(motor.pixi).not.toHaveBeenCalled();
  });

  it.each([
    ["el resultado todavía no estuvo a la vista", { proof: undefined }],
    ["a la sala le faltan premios por ver", { vistos: 0 }],
    ["salieron otra cantidad de personas", { numWinners: 2 }],
  ])("si %s, su fila en Mis sorteos no alcanza para decirlo", async (_, mas) => {
    anotarEnMisSorteos(enMisSorteos(V.list, mas));
    await abrir();
    await enMarcha();
    await comprobados();
    expect(gano(0)).toBeNull();
    expect(antes).toEqual([]);
  });

  const telon = () => document.querySelector<HTMLElement>("body > .ev-telon");
  it("quien entra con la sala a mitad del show no ve al juego ponerse al día: lo tapa su premio hasta que va por donde va la sala", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ round: round + 5 }))));
    apuro = 20;
    await abrir();
    await enMarcha();
    // Sin tarjeta con las reglas: el show ya empezó.
    expect([document.querySelector(".game-card"), telon()?.getAttribute("aria-hidden")]).toEqual([null, "true"]);
    expect(telon()?.textContent).toBe("");
    await vi.waitFor(() => expect(telon()).toBeNull(), espera);
    expect([gano(0), antes]).toEqual([null, []]);
    // Por encima del juego y debajo de la equis, que se puede tocar igual.
    const capa = (hoja: string, regla: RegExp) => Number(regla.exec(readFileSync(hoja, "utf8"))?.[1]);
    const suya = capa("src/sitio/evento.css", /\.ev-telon \{[^}]*z-index: (\d+)/);
    expect(suya).toBeGreaterThan(capa("src/styles.css", /\.stadium \{[^}]*z-index: (\d+)/));
    expect(suya).toBeLessThan(capa("src/ui/reproducir-show.css", /\.rep-arriba \{[^}]*z-index: (\d+)/));
  });

  it.each(["lo cierran", "se corta"])("si %s mientras el juego se pone al día, el telón no queda puesto", async (como) => {
    let corta = (_: Error): void => undefined;
    vi.doMock("./ui/reproducir-show", () => ({
      adelantar: () => undefined,
      reproducir: (_s: unknown, _a: unknown, _ms: number, pagina: { alTapar(): void; alAchicar(v: () => void): HTMLElement }) => new Promise<boolean>((_, mal) => {
        corta = mal;
        pagina.alTapar();
        // Su premio, como está en la tarjeta, si ya se dibujó.
        expect(telon()?.querySelectorAll(".s-lleva").length).toBe(tarjetas()[0]?.querySelectorAll(".s-lleva").length);
        if (como === "lo cierran") pagina.alAchicar(() => undefined);
      }),
    }));
    await abrir();
    await vi.waitFor(() => expect(document.body.dataset.evShow).toBe(""), espera);
    if (como === "lo cierran") await vi.waitFor(() => expect(document.querySelector(".ev-hueco")).not.toBeNull(), espera);
    else {
      await vi.waitFor(() => expect(telon()).not.toBeNull(), espera);
      corta(new Error("se cortó"));
      await vi.waitFor(() => expect(document.body.dataset.evShow).toBeUndefined(), espera);
    }
    expect(telon()).toBeNull();
  });

  it("el que arranca solo es de un sorteo que ya terminó, y dice que es una repetición", async () => {
    await abrir();
    await enMarcha();
    expect(dicho(document.querySelector(".rep-arriba .st-repeticion"))).toBe("Repetición");
  });

  it("mientras un show se prepara, su botón sigue a la vista diciendo en qué está, y los otros esperan", async () => {
    let llega = (): void => undefined;
    motor.hoja.mockImplementation(() => new Promise<void>((ya) => (llega = ya)));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect(motor.hoja).toHaveBeenCalled(), espera);
    // Los otros quedan en su lugar, apagados: sin el botón la tarjeta mostraba un hueco, como si no hubiera cargado.
    const regla = readFileSync("src/sitio/evento.css", "utf8").split("\n").find((l) => l.startsWith("body[data-ev-show]")) ?? "", apagados = [...document.querySelectorAll(regla.slice(0, regla.indexOf("{")))];
    expect(regla).toMatch(/opacity: \.45; pointer-events: none/);
    expect([0, 1].map((i) => [apagados.includes(boton(i) as Element), boton(i)?.getAttribute("aria-disabled")])).toEqual([[false, null], [true, "true"]]);
    expect([dicho(boton(0)), boton(0)?.getAttribute("aria-busy")]).toEqual(["Preparando el show", "true"]);
    llega();
    await enMarcha();
  });

  it("con la red colgada, que no avisa nada, se deja de esperar: se puede pedir, y pedido lo dice y deja elegir", async () => {
    let suelta = (): void => undefined;
    const colgada = new Promise<void>((ya) => (suelta = ya));
    vi.doMock("./ui/ofrecer-repeticion", async (de) => (await colgada, de()));
    apuro = 40;
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect([dicho(boton(0)), boton(0)?.hasAttribute("aria-busy")]).toEqual(["Ver el show", false]), espera);
    boton(0)?.click();
    await vi.waitFor(() => expect(decirlo(0)).not.toBeNull(), espera);
    expect(gano(0)).toBeNull();
    seSabe.add(PRIMERA);
    decirlo(0)?.click();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    // Y el que sigue se puede abrir.
    expect([document.body.dataset.evShow, dicho(tecla())]).toEqual([undefined, "Ver el que sigue"]);
    suelta();
    expect(antes).toEqual([]);
  });

  it("tocar mientras el que arranca solo se prepara no se pierde: es uno pedido, y abre sin otro toque", async () => {
    let falla = (_: Error): void => undefined;
    motor.hoja.mockResolvedValueOnce(undefined).mockImplementationOnce(() => new Promise<void>((_, mal) => (falla = mal)));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect(motor.hoja).toHaveBeenCalledTimes(AL_ARRANCAR), espera);
    expect(dicho(tecla())).toBe("Preparando el show");
    tecla().click();
    falla(new Error("se cortó"));
    await enMarcha();
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(antes).toEqual([]);
  });

  it("el que se dejó a la mitad no se queda con la tecla después de ver otro", async () => {
    const [TERCERA] = quienes(OTRA.filter((n) => n !== SEGUNDA)) as [string];
    await abrir([...DOS, sorteo(OTRA.filter((n) => n !== SEGUNDA), "Una taza", { show: "1:wheel.0" })]);
    await enMarcha();
    await comprobados(3);
    equis();
    await vi.waitFor(() => expect(document.querySelector("main")?.hasAttribute("inert")).toBe(false), espera);
    await vi.waitFor(() => expect(document.activeElement).toBe(boton(0)), espera);
    if (document.body.dataset.showChico !== undefined) {
      // Uno que sigue en chico no queda dejado: hasta que termina, los otros esperan.
      boton(1)?.click();
      await respirar();
      return expect([juegos(), dicho(tecla())]).toEqual([["race"], "Volver al show"]);
    }
    expect(dicho(tecla())).toBe("Ver el show");
    boton(1)?.click();
    await enMarcha(2);
    coronar(SEGUNDA);
    equis();
    await vi.waitFor(() => expect(gano(1)).toBe(SEGUNDA), espera);
    expect([dicho(tecla()), dicho(boton(0))]).toEqual(["Ver el que sigue", "Ver el show"]);
    tecla().click();
    await enMarcha(3);
    coronar(TERCERA);
    equis();
    await vi.waitFor(() => expect(gano(2)).toBe(TERCERA), espera);
    // La tecla llega al que quedó.
    expect(juegos()).toEqual(["race", "trompo", "wheel"]);
    tecla().click();
    await enMarcha(4);
    expect(juegos().at(-1)).toBe("race");
    expect(antes).toEqual([]);
  });

  it("sin haber visto ninguno la tecla dice Ver el show, aunque el evento tenga un orden de turnos a la vista", async () => {
    motor.hoja.mockRejectedValue(new Error("sin red"));
    const pocos = V.list.slice(0, 4);
    pocos.forEach((n) => seSabe.add(n));
    await abrir([sorteo(pocos, "Turnos para exponer", { ganadores: quienes(pocos, 4) }), DOS[1] as object]);
    await comprobados();
    await vi.waitFor(() => expect(dicho(tecla())).toBe("Ver el show"), espera);
  });

  it("uno sin premio no lo anuncia en grande: el título queda para el lector de pantalla", async () => {
    await abrir([sorteo(V.list, "", { show: "1:race.0" }), DOS[1] as object]);
    await enMarcha();
    await comprobados();
    expect(tarjetas().map((t) => t.hasAttribute("data-sin-premio"))).toEqual([true, false]);
    expect(readFileSync("src/sitio/evento.css", "utf8")).toMatch(/\.ev-sorteo\[data-sin-premio\] > \.head h2 \{[^}]*clip-path: inset\(50%\)/);
  });

  it("a quien pidió menos movimiento también le arranca solo, en el mundo quieto, y se revela cuando termina", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener() {}, addListener() {} }));
    await abrir();
    await vi.waitFor(() => expect(motor.mundo).toHaveBeenCalledTimes(1), espera);
    await comprobados();
    await respirar();
    expect([motor.pixi.mock.calls.length, gano(0), gano(1)]).toEqual([0, null, null]);
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect([gano(1), dicho(tecla())]).toEqual([null, "Ver el que sigue"]);
    tecla().click();
    await vi.waitFor(() => expect(motor.mundo).toHaveBeenCalledTimes(2), espera);
    expect([motor.pixi.mock.calls.length, gano(1), antes]).toEqual([0, null, []]);
  });

  it("mientras un sorteo se comprueba no ofrece el comprobante, y si la red no dejó, sí: es lo único que queda para saber quién ganó", async () => {
    let suelta = (): void => undefined;
    // Cerrado y todavía sin grabar: el número que falta no lo trae ni el enlace ni el contrato.
    const espere = new Promise<void>((ya) => (suelta = ya)), cerrado = sorteo(OTRA, "Un termo", { show: "1:trompo.0" }), sinFirma: Partial<typeof cerrado> = { ...cerrado }, suyo = guardados.get(cerrado.id)!;
    delete sinFirma.signature;
    guardados.set(cerrado.id, { ...suyo, sello: { ...suyo.sello, drawn: false }, resultado: null });
    vi.stubGlobal("fetch", vi.fn(async () => (await espere, new Response("{}", { status: 404 }))));
    apuro = 20;
    motor.hoja.mockRejectedValue(new Error("sin red"));
    await abrir([DOS[0] as object, sinFirma]);
    await vi.waitFor(() => expect(dicho(boton(0))).toBe("Ver el show"), espera);
    const comprobantes = () => tarjetas().map((t) => t.querySelectorAll("a[href*='/verificar']").length);
    expect([tarjetas().length, comprobantes()]).toEqual([2, [0, 0]]);
    suelta();
    await comprobados();
    expect([gano(1), boton(1), comprobantes()]).toEqual([null, null, [0, 1]]);
    expect(antes).toEqual([]);
  });

  it("si el enlace dice que ganó otra persona, ni eso ni quién salió se escribe: solo que no cuadra", async () => {
    await abrir([sorteo(V.list, "Una bici", { ganadores: [SEGUNDA] })]);
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className).toBe("verdict bad"), espera);
    expect(dicho(document.querySelector(".ev-gana"))).toBe(T.es.evSinQuienMal);
    await respirar();
    expect([motor.pixi.mock.calls.length, tecla().hidden]).toEqual([0, true]);
    // Acá no tiene show. Su comprobante no lleva lo que dice el enlace: da bien, y lo muestra antes de nombrar a nadie.
    expect(document.querySelectorAll("#ev-lista a[href*='/verificar']")).toHaveLength(1);
    expect(antes).toEqual([]);
  });

  it("una copia con el nombre cambiado de uno sin ver ofrece el comprobante, y el que tiene su show espera a que se vea", async () => {
    const enlaces = () => tarjetas().map((t) => t.querySelectorAll("a[href*='/verificar']").length);
    await abrir([DOS[0] as object, { ...DOS[0], ganadores: [SEGUNDA] }]);
    await enMarcha();
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className).toBe("verdict bad"), espera);
    expect(enlaces()).toEqual([0, 1]);
    expect(antes).toEqual([]);
    seSabe.add(SEGUNDA);
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(enlaces()).toEqual([1, 1]);
  });

  it("con uno que no cuadra, la tecla de los que faltan ver sigue a la vista, y mandarlo no se ofrece", async () => {
    const hoja = readFileSync("src/sitio/evento.css", "utf8").split("\n"), escondido = (b: Element) => hoja.some((r) => /^[.#b][^{]*\{ display: none( !important)?; \}$/.test(r) && b.matches(r.slice(0, r.indexOf("{"))));
    await abrir([DOS[0] as object, DOS[0] as object, DOS[1] as object]);
    await enMarcha();
    await vi.waitFor(() => expect(document.querySelector(".s-barra")?.classList.contains("s-sin-mandar")).toBe(true), espera);
    const barra = () => ["ev-seguir", "ev-compartir", "ev-copiar"].map((id) => escondido(document.getElementById(id) as Element));
    expect([tecla().hidden, ...barra()]).toEqual([false, false, true, true]);
    coronar(PRIMERA);
    equis();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect([dicho(tecla()), tecla().hidden, ...barra()]).toEqual(["Ver el que sigue", false, false, true, true]);
  });

  it("el mismo sorteo dos veces en el enlace tampoco lo delata, y su show se ofrece una vez", async () => {
    await abrir([DOS[0] as object, DOS[0] as object]);
    await enMarcha();
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className).toBe("verdict bad"), espera);
    expect(document.querySelectorAll("[data-ver]")).toHaveLength(1);
    expect(antes).toEqual([]);
  });

  it("un orden de turnos no tiene show: sale entero, como en la herramienta", async () => {
    const pocos = V.list.slice(0, 4);
    await abrir([sorteo(pocos, "Turnos para exponer", { ganadores: quienes(pocos, 4) })]);
    pocos.forEach((n) => seSabe.add(n));
    await vi.waitFor(() => expect(document.querySelectorAll(".ev-gana bdi").length).toBe(4), espera);
    expect([motor.pixi.mock.calls.length, tecla().hidden]).toEqual([0, true]);
  });

  it("con ?instant=1 se dice todo de una, para los controles automáticos, y no queda anotado que se vio", async () => {
    [PRIMERA, SEGUNDA].forEach((n) => seSabe.add(n));
    await abrir(DOS, "?lang=es&instant=1");
    await vi.waitFor(() => expect([gano(0), gano(1)]).toEqual([PRIMERA, SEGUNDA]), espera);
    expect([motor.pixi.mock.calls.length, localStorage.getItem("tinkazo.shows-vistos")]).toEqual([0, null]);
  });

  it("en el sitio publicado esa marca no vale para una persona: sale de la dirección y la página empieza de nuevo, sin nombrar a nadie", async () => {
    const { jsdom } = globalThis as unknown as { jsdom: { reconfigure(como: { url: string }): void } }, aca = location.origin, recargarPagina = vi.fn();
    vi.doMock("./se-va", async (de) => ({ ...(await de<object>()), recargarPagina }));
    jsdom.reconfigure({ url: "https://tinkazo.app/" });
    try {
      await abrir(DOS, "?lang=es&instant=1");
      await vi.waitFor(() => expect(recargarPagina).toHaveBeenCalledOnce(), espera);
      await respirar();
      expect([location.search, location.hash.length > 100, tarjetas().length]).toEqual(["?lang=es", true, 0]);
      expect(antes).toEqual([]);
      const { seSalteaElShow } = await import("./evento-shows");
      expect([seSalteaElShow(false, "tinkazo.app"), seSalteaElShow(true, "tinkazo.app"), seSalteaElShow(false, "localhost"), seSalteaElShow(false, "127.0.0.1")]).toEqual([false, true, true, true]);
    } finally {
      vi.doUnmock("./se-va");
      sessionStorage.clear();
      jsdom.reconfigure({ url: `${aca}/` });
    }
  });

  it("si el show se llevó la pestaña dos veces ya no arranca solo: queda Ver el show y, al lado, Ver quién ganó con su cuenta", async () => {
    await abrir();
    await enMarcha();
    // La pestaña se cae y el navegador la carga de nuevo, sin avisar. Una vez le pasa a cualquiera.
    await volverAAbrir();
    await enMarcha(2);
    await volverAAbrir();
    await comprobados();
    await respirar();
    expect([motor.pixi.mock.calls.length, document.body.dataset.evShow]).toEqual([2, undefined]);
    expect([dicho(boton(0)), dicho(decirlo(0)), dicho(tecla()), gano(0), decirlo(1)]).toEqual(["Ver el show", "Ver quién ganó", "Ver el show", null, null]);
    // Recargar no lo devuelve al círculo.
    window.dispatchEvent(new Event("pagehide"));
    await volverAAbrir();
    await comprobados();
    await respirar();
    expect([motor.pixi.mock.calls.length, dicho(decirlo(0))]).toEqual([2, "Ver quién ganó"]);
    apuro = 5;
    seSabe.add(PRIMERA);
    decirlo(0)?.click();
    await vi.waitFor(() => expect(gano(0)).toBe(PRIMERA), espera);
    expect(sessionStorage.getItem("tinkazo.shows-sin-final")).toBeNull();
    expect(antes).toEqual([]);
  });

  it.each(["entero", "en chico"])("quien recarga a propósito con el show %s no perdió nada: arranca solo todas las veces", async (como) => {
    for (let van = 1; van <= 4; van++) {
      await (van === 1 ? abrir() : volverAAbrir());
      await enMarcha(van);
      if (como === "en chico") {
        equis();
        await vi.waitFor(() => expect(dicho(tecla())).toBe("Volver al show"), espera);
      }
      expect(decirlo(0)).toBeNull();
      window.dispatchEvent(new Event("pagehide"));
    }
    expect(antes).toEqual([]);
  });

  /** La lista de ejemplo no se avisa nunca: la sella cualquiera que prueba. Acá van otras. */
  const TRES = OTRA.slice(3);
  /** Los sorteos, guardados en el contrato de Prueba con los números 1, 2... `lee`: lo que contesta cuando se le piden todos. */
  const sellados = (listas: string[][], lee: (suyos: object[]) => Promise<object[]>) => {
    const [contrato] = contratosOficiales("testnet") as [ReturnType<typeof contratosOficiales>[number]], organizer = `G${"A".repeat(55)}`;
    const sellos = listas.map((names, i) => ({ id: String(i + 1), organizer, listHash: Buffer.from(listHash(names)).toString("hex"), count: names.length, numWinners: 1, round, sealedAt: roundTime(round) - 600 + i, meta: "Una bici", prize: "Una bici", drawn: true, contract: contrato.contractId, winners: select(bytes(randomness), listHash(names), names.length, 1) }));
    const registros = new Map(sellos.map((sello) => [sello.id, { wasm: contrato.wasmSha256, siguiente: 50, sello, resultado: { raffleId: sello.id, round, signature, randomness, winners: sello.winners, drawnAt: roundTime(round) } }]));
    const escanearContrato = vi.fn(async (de: string) => ({ todos: de === contrato.contractId ? await lee(sellos) : [], truncated: false, leerGanadores: async () => undefined }));
    vi.doMock("./stellar/registro", () => ({ leerRegistros: async () => registros }));
    vi.doMock("./stellar/seals", async (de) => ({ ...(await de<object>()), escanearContrato }));
    return { escanearContrato, enlace: listas.map((names, i) => sorteo(names, "Una bici", { show: "1:race.0", net: "testnet", contract: contrato.contractId, id: String(i + 1), sealedAt: sellos[i]?.sealedAt })) };
  };
  const aviso = () => document.querySelector<HTMLElement>(".ev-sorteo > .ev-antes"), leidos = (f: { mock: { calls: string[][] } }) => f.mock.calls.map(([c]) => c);

  it("si con esa lista hay otro sorteo, su tarjeta lo dice antes del show, con tiempo de leerlo, y con el show andando ya no está", async () => {
    const { enlace, escanearContrato } = sellados([OTRA, TRES], async (suyos) => [...suyos, { ...suyos[0], id: "9" }]), alArrancar: unknown[] = [], juega = motor.pixi.getMockImplementation();
    motor.pixi.mockImplementation((...a: unknown[]) => (alArrancar.push(aviso()), juega?.(...a)));
    // Con varios avisos abiertos la tarjeta pasa de alto a la pantalla, y su medio no es lo que se fue a mostrar.
    const alto = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(5000), traidos: unknown[] = [];
    Element.prototype.scrollIntoView = function () { traidos.push(this.className); };
    apuro = 4;
    await abrir(enlace);
    await vi.waitFor(() => expect(dicho(aviso())).toBe(T.es.evSelloOtraVez?.toString().replace("{id}", "9")), espera);
    expect([aviso()?.parentElement === tarjetas()[0], motor.pixi.mock.calls.length, gano(0)]).toEqual([true, 0, null]);
    await vi.waitFor(() => expect(document.activeElement).toBe(aviso()), espera);
    expect(new Set(traidos)).toEqual(new Set(["ev-antes"]));
    alto.mockRestore();
    // Otra tarjeta que termina de comprobarse las escribe todas de nuevo, y cambiar de idioma también.
    (await import("./idioma")).setLang("en");
    await vi.waitFor(() => expect(dicho(aviso())).toBe(T.en.evSelloOtraVez?.toString().replace("{id}", "9")), espera);
    await enMarcha();
    expect([alArrancar, document.querySelectorAll(".ev-antes").length]).toEqual([[null], 0]);
    // Cada contrato se lee una sola vez para toda la página, también el de la otra red.
    expect(leidos(escanearContrato)).toEqual([...new Set(leidos(escanearContrato))]);
    expect(antes).toEqual([]);
  });

  it("dos sorteos del mismo enlace con la misma lista no se avisan entre ellos", async () => {
    const { enlace, escanearContrato } = sellados([OTRA, OTRA], async (suyos) => suyos), vistos: unknown[] = [];
    await abrir(enlace);
    const ojo = new MutationObserver(() => aviso() && vistos.push(dicho(aviso())));
    ojo.observe(document.body, { subtree: true, childList: true });
    await enMarcha();
    ojo.disconnect();
    expect([leidos(escanearContrato).length, vistos]).toEqual([new Set(leidos(escanearContrato)).size, []]);
  });

  it("si eso no contesta a tiempo el show no espera, y cuando contesta ya no aparece nada", async () => {
    let contesta = (): void => undefined;
    const { enlace } = sellados([OTRA], async (suyos) => (await new Promise<void>((ya) => (contesta = ya)), [...suyos, { ...suyos[0], id: "9" }])), vistos: unknown[] = [];
    apuro = 10;
    await abrir(enlace);
    const ojo = new MutationObserver(() => aviso() && vistos.push(dicho(aviso())));
    ojo.observe(document.body, { subtree: true, childList: true });
    await enMarcha();
    contesta();
    await respirar();
    ojo.disconnect();
    expect([vistos, gano(0), antes]).toEqual([[], null, []]);
  });
});
