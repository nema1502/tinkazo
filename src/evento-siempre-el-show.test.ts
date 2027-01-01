// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { listHash } from "./protocol/canonical";
import { encodeEvento } from "./protocol/evento";
import { select } from "./protocol/select";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/**
 * La página de un evento también es su show (docs/ux.md, Un enlace para todo el evento): quién ganó cada sorteo se descubre viéndolo. En
 * cada cambio de la página, mientras un show no coronó, se mira que quien ganó no esté escrito en ningún lado. El show es el de verdad, con
 * un juego de mentira, y los sorteos se rehacen de verdad.
 */
const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), hoja: vi.fn() }));
vi.mock("./games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true, preloadGame: () => undefined }));
vi.mock("./games/pixi", () => ({ playPixi: motor.pixi }));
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
const sorteo = (names: string[], prize: string, mas: object = {}) => ({ v: 1, names, round, signature, prize, ganadores: quienes(names), ...mas });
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
/** El juego anuncia a quien ganó, como los de verdad. */
function coronar(gano: string): void {
  seSabe.add(gano);
  lienzo().dataset.corona = "1";
}

const pausas: ReturnType<typeof setTimeout>[] = [], deVerdad = globalThis.setTimeout;
let apuro = 1;
beforeEach(async () => {
  apuro = 1;
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms / apuro, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
  vi.resetModules();
  vi.doUnmock("./ui/reproducir-show");
  vi.doUnmock("./ui/ofrecer-repeticion");
  localStorage.clear();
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
  vi.restoreAllMocks();
  await new Promise((r) => deVerdad(r, 40));
  globalThis.setTimeout = deVerdad;
  pausas.splice(0).forEach((id) => clearTimeout(id));
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

async function abrir(sorteos: object[] = DOS, consulta = "?lang=es"): Promise<void> {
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
  vi.resetModules();
  document.getElementById("stadium")?.remove();
  await abrir(sorteos);
}
const espera = { timeout: 15_000 };
const enMarcha = (veces = 1) => vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(veces), espera);
const equis = () => (document.querySelector(".rep-x") as HTMLElement).click();
const tarjetas = () => [...document.querySelectorAll<HTMLElement>(".ev-sorteo")];
const gano = (i: number) => tarjetas()[i]?.querySelector(".ev-gana b")?.textContent ?? null;
const comprobados = (n = 2) => vi.waitFor(() => expect([document.getElementById("ev-veredicto")?.className, tarjetas().length]).toEqual(["verdict partial", n]), espera);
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
    motor.hoja.mockRejectedValueOnce(new Error("sin red")).mockRejectedValueOnce(new Error("sin red"));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect([motor.hoja.mock.calls.length, boton(0)?.hasAttribute("aria-busy")]).toEqual([1, false]), espera);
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
    await vi.waitFor(() => expect([motor.hoja.mock.calls.length, abiertos.length]).toEqual([1, 1]), espera);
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
    anotarEnMisSorteos(enMisSorteos(V.list), enMisSorteos(OTRA, { porVer: false }));
    await abrir();
    await comprobados();
    expect([gano(0), gano(1), tecla().hidden]).toEqual([PRIMERA, SEGUNDA, true]);
    await vi.waitFor(() => expect(document.getElementById("ev-compartir")?.classList.contains("s-tecla")).toBe(true));
    await respirar();
    expect(motor.pixi).not.toHaveBeenCalled();
  });

  it.each([
    ["el resultado todavía no estuvo a la vista", { proof: undefined }],
    ["a la sala le faltan premios por ver", { porVer: true }],
    ["salieron otra cantidad de personas", { numWinners: 2 }],
  ])("si %s, su fila en Mis sorteos no alcanza para decirlo", async (_, mas) => {
    anotarEnMisSorteos(enMisSorteos(V.list, mas));
    await abrir();
    await enMarcha();
    await comprobados();
    expect(gano(0)).toBeNull();
    expect(antes).toEqual([]);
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
    motor.hoja.mockImplementationOnce(() => new Promise<void>((_, mal) => (falla = mal)));
    await abrir();
    await comprobados();
    await vi.waitFor(() => expect(motor.hoja).toHaveBeenCalledTimes(1), espera);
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

  it("mientras un sorteo se comprueba, o si la red no dejó, no ofrece el comprobante, que diría quién ganó", async () => {
    let suelta = (): void => undefined;
    const espere = new Promise<void>((ya) => (suelta = ya)), sinFirma: Partial<ReturnType<typeof sorteo>> = { ...DOS[1] };
    delete sinFirma.signature;
    vi.stubGlobal("fetch", vi.fn(async () => (await espere, new Response("{}", { status: 404 }))));
    apuro = 20;
    motor.hoja.mockRejectedValue(new Error("sin red"));
    await abrir([DOS[0] as object, sinFirma]);
    await vi.waitFor(() => expect(dicho(boton(0))).toBe("Ver el show"), espera);
    const comprobantes = () => tarjetas().map((t) => t.querySelectorAll("a[href*='/verificar']").length);
    expect([tarjetas().length, comprobantes()]).toEqual([2, [0, 0]]);
    suelta();
    await comprobados();
    expect([gano(1), boton(1), comprobantes()]).toEqual([null, null, [0, 0]]);
    expect(antes).toEqual([]);
  });

  it("si el enlace dice que ganó otra persona, ni eso ni quién salió se escribe: solo que no cuadra", async () => {
    await abrir([sorteo(V.list, "Una bici", { ganadores: [SEGUNDA] })]);
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className).toBe("verdict bad"), espera);
    expect(dicho(document.querySelector(".ev-gana"))).toBe(T.es.evSinQuienMal);
    await respirar();
    expect([motor.pixi.mock.calls.length, tecla().hidden]).toEqual([0, true]);
    // Su comprobante no lleva lo que dice el enlace: da bien, y nombraría a quien ganó sin su show.
    expect(document.querySelector("#ev-lista a[href*='/verificar']")).toBeNull();
    expect(antes).toEqual([]);
  });

  it("una copia con el nombre cambiado de uno sin ver tampoco ofrece el comprobante, y vuelve cuando se vio", async () => {
    const enlaces = () => tarjetas().map((t) => t.querySelectorAll("a[href*='/verificar']").length);
    await abrir([DOS[0] as object, { ...DOS[0], ganadores: [SEGUNDA] }]);
    await enMarcha();
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className).toBe("verdict bad"), espera);
    expect(enlaces()).toEqual([0, 0]);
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
});
