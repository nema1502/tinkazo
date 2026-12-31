// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { TEXTOS_EN_MARCHA } from "./en-marcha-textos";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";
import { encodeProof } from "./protocol/proof";
import { roundTime } from "./protocol/quicknet";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/**
 * La regla (docs/ux.md, principio 12): quién ganó se descubre en el show. Recorre los estados de la página de un sorteo y, en cada cambio que
 * pasa hasta la coronación, mira que quien ganó no esté escrito en ningún lado. El show es el de verdad, con un juego de mentira.
 */
const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), baja: vi.fn(), listo: vi.fn(), sellos: vi.fn(), prueba: vi.fn(), toco: vi.fn() }));
vi.mock("./games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true, preloadGame: () => undefined }));
vi.mock("./games/pixi", () => ({ playPixi: motor.pixi, preloadPixi: motor.listo }));
vi.mock("./games/mundo", () => ({ mundoShow: motor.mundo }));
vi.mock("./music", async (de) => ({ ...(await de<object>()), startMusic: () => undefined }));
vi.mock("./ui/hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => (await motor.baja(), { poner: () => undefined, quitar: () => undefined, sacar: () => undefined }) }));
vi.mock("./ui/show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./ui/show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: () => undefined, esperarElShow: async () => undefined, esperarALaGente: async () => undefined, pantallaDelShow: () => null }));
vi.mock("./contar", async (de) => ({ ...(await de<object>()), contarVeredicto: () => undefined }));
// La lista de los vectores es la del ejemplo, que la sella cualquiera: acá es la de un grupo.
vi.mock("./ejemplo", async (de) => ({ ...(await de<object>()), HUELLAS_DE_EJEMPLO: new Set() }));
vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
vi.mock("./stellar/seals", async (de) => {
  return { ...(await de<object>()), sealsOnChain: motor.sellos, sealsOf: motor.sellos };
});
// Si este navegador puede terminar de grabar un sorteo.
vi.mock("./stellar/wallet-lite", () => ({ guestAvailable: motor.prueba, freighterInstalled: async () => false }));
// Y lo que pasa al tocar Finalizar: no hay ninguna billetera, así que acá no se manda nada.
vi.mock("./stellar/wallet", () => ({ guestAvailable: () => false, guestWallet: null, freighterWallet: null, setActiveWallet: () => undefined, freighterInstalled: async () => (motor.toco(), false) }));
vi.mock("./protocol/firma", async () => ({ prepararFirma: () => undefined, verifyRoundAsync: (await import("./protocol/drand")).verifyRound }));

const { round, signature, randomness } = V.quicknet, contract = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const winners = V.cases.find((c) => c.k === 1)!.winners, gano = V.list[winners[0]!]!;
const sello = { id: "4", organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY", listHash: V.list_hash, count: V.count, numWinners: 1, round, sealedAt: roundTime(round) - 60, meta: "Libros", drawn: true };
const guardado = (salio = true) => ({ wasm: "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", siguiente: 5, sello: { ...sello, drawn: salio }, resultado: salio ? { raffleId: "4", round, signature, randomness, winners, drawnAt: roundTime(round) } : null });
const enLaHora = (pasaron: number) => vi.spyOn(Date, "now").mockReturnValue((roundTime(round) + pasaron) * 1000);
const elNumero = vi.fn(), noSalio = async () => new Response("", { status: 404 });
/** El último número publicado: la hora de verdad, diga lo que diga el reloj del aparato. */
let ultimo = round;
const salio = async (x: unknown) => new Response(JSON.stringify(new URL(String(x)).pathname.endsWith("/public/latest") ? { round: ultimo } : { round, signature }));
/** Pasaron esos segundos desde el número, para el aparato y de verdad. */
const pasaron = (s: number) => (enLaHora(s), void (ultimo = round + Math.floor(s / 3)));

/** Todo lo que se puede ver, leer, oír o imprimir: el texto, los atributos y el título. Los guiones con los textos y la lista entera no cuentan. */
function loDice(): string {
  const copia = document.body.cloneNode(true) as HTMLElement;
  copia.querySelectorAll("#v-names, script").forEach((e) => e.remove());
  return document.title + copia.innerHTML;
}
/** Las veces que apareció antes de tiempo, y en qué parte de la página. */
const antes: string[] = [];
let corono = false, mira: MutationObserver;
const lienzo = () => document.getElementById("race-canvas") as HTMLElement;
/** El juego anuncia a quien ganó, como los de verdad: lo dice en su pantalla en el mismo momento. */
function coronar(): void {
  corono = true;
  lienzo().dataset.corona = "1";
  document.getElementById("commentary")!.textContent = `¡Ganó ${gano}!`;
}
let cierran = 0;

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
  antes.length = cierran = 0;
  corono = false;
  for (const x of ["data-sellos", "data-funcion"]) document.body.removeAttribute(x);
  ultimo = round;
  localStorage.clear();
  document.body.className = "";
  motor.sellos.mockReset().mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false });
  motor.toco.mockReset();
  motor.prueba.mockReset().mockReturnValue(true);
  motor.listo.mockReset().mockResolvedValue(undefined);
  motor.baja.mockReset();
  motor.mundo.mockReset();
  motor.pixi.mockReset();
  const { anotarCierre } = await import("./games/en-hora");
  const juego = async (_j: string, _n: string[], _g: number[], _b: object, fin: () => void) => {
    document.getElementById("stadium")!.style.display = "block";
    anotarCierre(() => {
      anotarCierre(null);
      cierran++;
      document.getElementById("stadium")!.style.display = "none";
      fin();
    });
    return true;
  };
  motor.pixi.mockImplementation(juego);
  motor.mundo.mockImplementation(juego);
  vi.mocked(leerRegistroConRespaldo).mockReset().mockResolvedValue(guardado());
  elNumero.mockReset().mockImplementation(salio);
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", elNumero);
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
});

async function abrir(mas: object | string = { signature, show: "1:race.0" }, consulta = ""): Promise<void> {
  const enlace = typeof mas === "string" ? mas : await encodeProof({ v: 2, names: V.list, round, net: "testnet", contract, id: "4", ...mas });
  history.replaceState(null, "", `/verificar.html?lang=es${consulta}#${enlace}`);
  const pagina = new DOMParser().parseFromString(paginaNueva("verificar.html", readFileSync("verificar.html", "utf8"), {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "", "text/html");
  pagina.querySelectorAll("script").forEach((s) => s.remove());
  document.title = pagina.title;
  document.body.className = pagina.body.className;
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es, ...TEXTOS_DE_OTRO_SORTEO.es, ...TEXTOS_EN_MARCHA.es }, en: { ...T.en, ...TEXTOS_SITIO.en, ...TEXTOS_EN_MARCHA.en } });
  document.body.replaceChildren(...Array.from(pagina.body.childNodes, (n) => document.importNode(n, true)), textos);
  const revisar = (): void => void (!corono && loDice().includes(gano) && antes.push(loDice().split(gano)[0]!.slice(-120)));
  mira = new MutationObserver(revisar);
  mira.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  revisar();
  await import("./sitio/comprobar");
  await import("./verify");
}
const enMarcha = (veces = 1) => vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(veces), { timeout: 8000 });
const quien = () => [...document.querySelectorAll(".winner-name")].map((x) => x.textContent);
const seRevela = () => vi.waitFor(() => expect(quien()).toEqual([gano]), { timeout: 8000 });
/** Corona, se cierra y la página lo revela: no queda ningún show abierto para la prueba que sigue. */
const terminarlo = async () => (coronar(), equis(), await seRevela());
const respirar = () => new Promise((r) => deVerdad(r, 60));
const equis = () => (document.querySelector(".rep-x") as HTMLElement).click();
const volver = () => document.getElementById("v-volver") as HTMLButtonElement | null;
/** Los botones de la página que se pueden tocar en ese momento. */
const botones = () => [...document.querySelectorAll<HTMLElement>("#verdict button, #verdict a")].filter((b) => b.style.display !== "none" && !b.hidden && !b.closest("[style*='display:none'], [style*='display: none']")).map((b) => b.textContent);

it("el telón dice lo mismo en el HTML y en el código", () => {
  for (const l of ["es", "en"] as const) expect(TEXTOS_SITIO[l].vYaEmpieza).toBe(TEXTOS_EN_MARCHA[l].vYaEmpieza);
});

describe("quién ganó se descubre en el show", () => {
  it("mientras carga hay un telón con vida, y no dice nada", async () => {
    let baja = (): void => undefined;
    motor.baja.mockImplementation(() => new Promise<void>((ya) => (baja = ya)));
    await abrir();
    expect(document.querySelectorAll("#s-telon .s-publico > span").length).toBeGreaterThan(3);
    await vi.waitFor(() => expect(motor.baja).toHaveBeenCalled(), { timeout: 8000 });
    await respirar();
    expect(document.getElementById("s-telon")).not.toBeNull();
    baja();
    await enMarcha();
    expect(document.getElementById("s-telon")).toBeNull();
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it("cerrarlo a la mitad no lo termina: la página dice que sigue, con una sola tecla, y al coronar lo revela ahí mismo", async () => {
    await abrir();
    await enMarcha();
    equis();
    expect(document.getElementById("verdict-title")!.textContent).toBe("El show sigue");
    expect(botones()).toEqual(["Volver al show"]);
    expect(document.activeElement).toBe(volver());
    // El foco salta a la tecla: el lector de pantalla dice también qué pasó.
    expect(volver()!.getAttribute("aria-describedby")).toBe("verdict-title");
    // El mismo juego sigue corriendo, en chico y sin que nadie lo lea antes de tiempo.
    expect(cierran).toBe(0);
    // Atrás está la gente, para cuando un juego deja lugar al que sigue.
    expect(document.querySelector(".s-hueco > .s-publico > span")).not.toBeNull();
    expect(document.body.dataset.showChico).toBe("1");
    expect(document.getElementById("stadium")!.hasAttribute("inert")).toBe(true);
    expect(document.querySelector("main")!.hasAttribute("inert")).toBe(false);
    await respirar();
    coronar();
    // Entre que el show se va y quién ganó aparece no hay ni un cuadro con el lugar vacío.
    let vacio = 0;
    while (!quien().length) {
      await new Promise((r) => setImmediate(r));
      if (cierran && volver()) vacio++;
    }
    expect(vacio).toBe(0);
    await seRevela();
    expect(cierran).toBe(1);
    expect(volver()).toBeNull();
    // La gente de la espera vuelve a su lugar.
    expect(document.querySelectorAll(".s-cara-gente > .s-publico > span").length).toBeGreaterThan(3);
    // Quien usa el teclado o un lector de pantalla queda parado en quien ganó.
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("v-winners"));
    expect(document.body.classList.contains("s-en-marcha")).toBe(false);
    expect(document.body.dataset.showChico).toBeUndefined();
    expect(antes).toEqual([]);
  });

  it.each([["la tecla", () => volver()!.click()], ["el show en chico", () => (document.querySelector(".s-hueco") as HTMLElement).click()]])("con %s se vuelve al mismo show, donde va", async (_, tocar) => {
    await abrir();
    await enMarcha();
    for (let i = 0; i < 2; i++) {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      expect(volver()).not.toBeNull();
      tocar();
      expect(volver()).toBeNull();
      expect(document.body.dataset.showChico).toBeUndefined();
      expect(document.querySelector("main")!.hasAttribute("inert")).toBe(true);
      expect(document.getElementById("stadium")!.hasAttribute("inert")).toBe(false);
    }
    expect([motor.pixi.mock.calls.length, cierran]).toEqual([1, 0]);
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it("con el show principal en marcha se entra por donde va, y se ve recién cuando el juego llegó", async () => {
    pasaron(21);
    await abrir({ signature, show: "1:race.0" });
    await enMarcha();
    const { tomarHorario } = await import("./games/en-hora"), va = tomarHorario()!;
    // La sala larga el juego 4,6 segundos después del número. Sin tarjeta: ya pasó.
    expect((performance.now() - va.horario.inicio) / 1000).toBeGreaterThan(15);
    expect((performance.now() - va.horario.inicio) / 1000).toBeLessThan(25);
    expect(va.horario.alcanzar).toBe(true);
    expect(document.querySelector(".game-card")).toBeNull();
    va.avisos.alArrancar!(15);
    va.avisos.alPonerseAlDia!(true, 15);
    await respirar();
    expect(document.getElementById("s-telon")).not.toBeNull();
    va.avisos.alPonerseAlDia!(false, 0);
    await vi.waitFor(() => expect(document.getElementById("s-telon")).toBeNull());
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it("antes de que salga el número espera la gente, sin ninguna cara seria", async () => {
    const reloj = enLaHora(-0.3);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    elNumero.mockImplementation(noSalio);
    await abrir({ show: "1:race.0" });
    await vi.waitFor(() => expect(document.body.dataset.funcion).toBe("espera"), { timeout: 5000 });
    expect(document.querySelector(".s-cara-gente .s-publico > span")).not.toBeNull();
    elNumero.mockImplementation(salio);
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await enMarcha();
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it("si no puede llegar, no dice quién ganó: queda la gente y una sola tecla para pedirlo de nuevo", async () => {
    motor.baja.mockRejectedValue(new Error("sin red"));
    apuro = 5;
    await abrir();
    await vi.waitFor(() => expect(document.getElementById("verdict-title")!.textContent).toBe("El show no llegó"), { timeout: 8000 });
    expect(botones()).toEqual(["Ver el show"]);
    expect(document.getElementById("s-telon")).toBeNull();
    // Sin ninguna pantalla que mostrar no va el marco de la pantalla.
    expect(document.querySelector(".s-hueco.s-sin-marco > .s-publico > span")).not.toBeNull();
    await new Promise((r) => deVerdad(r, 900));
    expect(quien()).toEqual([]);
    expect(antes).toEqual([]);
  });

  it.each([["", "normal"], ["epico", "epico"], ["cualquiera", "normal"]])("dura lo que duró en la sala (%s), aunque este aparato tenga elegido Rápido", async (ritmo, va) => {
    localStorage.setItem("tinkazo.pace", "rapido");
    const { currentPace } = await import("./state"), alJugar: string[] = [];
    motor.pixi.mockImplementationOnce(async (...[, , , , fin]: unknown[]) => (alJugar.push(currentPace()), coronar(), (fin as () => void)(), true));
    await abrir({ signature, show: "1:race.0", ...(ritmo ? { ritmo } : {}) });
    await seRevela();
    expect(alJugar).toEqual([va]);
    // Lo que la persona eligió para sus sorteos queda como estaba.
    expect(currentPace()).toBe("rapido");
  });

  it("quien entra por la mitad ve el juego a la velocidad de la sala, que tuvo su tarjeta y su cuenta", async () => {
    pasaron(21);
    await abrir();
    await enMarcha();
    const { paceFactor, setGameLength, yaContaron } = await import("./state");
    setGameLength(20);
    // 38 segundos en total, menos los 3,5 de la tarjeta.
    expect(paceFactor()).toBeCloseTo(34.5 / 20, 5);
    expect(yaContaron()).toBe(true);
  });

  it.each([
    ["el reloj de este aparato va adelantado", async () => (enLaHora(20), salio)],
    ["no se puede saber la hora de verdad", async () => (pasaron(20), async (x: unknown) => new URL(String(x)).pathname.endsWith("/latest") ? new Response("", { status: 500 }) : salio(x))],
    ["el juego tarda en bajar y ya queda poco", async () => {
      const { dondeVa } = await import("./ui/donde-va"), r = { ronda: round, nombres: V.list } as never;
      const margen = dondeVa({ r, plan: [{ juego: "race", puestos: [0] }], premio: "" }, (roundTime(round) + 9) * 1000)!.margen;
      // Queda menos de lo que tarda en bajar.
      pasaron(9 + Math.floor(margen / 3000) * 3);
      motor.listo.mockImplementation(() => new Promise((ya) => deVerdad(ya, 3200)));
      return salio;
    }],
  ])("si %s, va desde el principio y nunca delante de la sala", async (_, preparar) => {
    elNumero.mockImplementation(await preparar());
    await abrir();
    await vi.waitFor(() => expect(document.querySelector(".game-card")).not.toBeNull(), { timeout: 9000 });
    const { horarioPedido } = await import("./games/en-hora");
    expect(horarioPedido()).toBeNull();
    expect(antes).toEqual([]);
  });

  it.each([
    ["con esa lista hay otro sorteo", () => void motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "3" }], elsewhere: [], despues: [], cercanos: [], truncated: false }), "vVerdictSealedAgain"],
    ["el sello dice que no es el primero", () => void vi.mocked(leerRegistroConRespaldo).mockResolvedValue({ ...guardado(), sello: { ...sello, meta: "Libros (sorteo 2: faltó uno)" } } as never), "otroNoEsElPrimero"],
  ])("si %s, se dice antes del show y no después", async (_, preparar, clave) => {
    preparar();
    let dicho = "";
    await abrir();
    const telon = document.getElementById("s-telon")!;
    motor.pixi.mockImplementationOnce(async (...[, , , , fin]: unknown[]) => (coronar(), (fin as () => void)(), true));
    new MutationObserver(() => (dicho ||= !telon.isConnected && motor.pixi.mock.calls.length === 0 ? telon.querySelector("p")!.textContent! : "")).observe(document.body, { childList: true });
    await vi.waitFor(() => expect(telon.dataset.avisa).toBe(""), { timeout: 8000 });
    expect(motor.pixi).not.toHaveBeenCalled();
    expect(quien()).toEqual([]);
    await seRevela();
    expect(dicho).toBe((T.es as Record<string, string>)[clave] ?? TEXTOS_DE_OTRO_SORTEO.es[clave as "otroNoEsElPrimero"]);
  });

  it("lo que contesta mientras el show todavía baja se dice antes, aunque haya tardado", async () => {
    apuro = 10;
    motor.sellos.mockImplementation(() => new Promise((ya) => deVerdad(() => ya({ raffles: [{ ...sello, id: "3" }], elsewhere: [], despues: [], cercanos: [], truncated: false }), 900)));
    motor.baja.mockImplementation(() => new Promise<void>((ya) => deVerdad(ya, 1300)));
    await abrir();
    const telon = document.getElementById("s-telon")!;
    await vi.waitFor(() => expect(telon.dataset.avisa).toBe(""), { timeout: 8000 });
    expect(telon.querySelector("p")!.textContent).toBe(T.es.vVerdictSealedAgain);
    expect(motor.pixi).not.toHaveBeenCalled();
    await enMarcha();
    await terminarlo();
  });

  it("a quien espera el número se le dice en la espera, y con el número afuera se vuelve a mirar", async () => {
    const reloj = enLaHora(-0.3);
    motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "3" }], elsewhere: [], despues: [], cercanos: [], truncated: false });
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    elNumero.mockImplementation(noSalio);
    await abrir({ show: "1:race.0" });
    await vi.waitFor(() => expect(document.getElementById("verdict-detail")!.textContent).toBe(T.es.vVerdictSealedAgain), { timeout: 5000 });
    expect(motor.sellos).toHaveBeenCalledTimes(1);
    elNumero.mockImplementation(salio);
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await vi.waitFor(() => expect(motor.sellos).toHaveBeenCalledTimes(2), { timeout: 8000 });
    await enMarcha();
    await terminarlo();
    expect(antes).toEqual([]);
  });

  it("la espera se ve aunque lo que muestra el show no termine de bajar", async () => {
    vi.doMock("./mirar-sorteo", () => new Promise(() => undefined));
    try {
      enLaHora(-7200);
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
      elNumero.mockImplementation(noSalio);
      await abrir({ show: "1:race.0" });
      await vi.waitFor(() => expect(document.getElementById("s-telon")).toBeNull(), { timeout: 8000 });
      expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vVerdictWaiting);
      expect(document.getElementById("verdict-detail")!.textContent).not.toBe("");
    } finally {
      vi.doUnmock("./mirar-sorteo");
    }
  });

  it("quien esperaba y despierta tarde el teléfono entra por donde va, y tapado hasta que el juego llega", async () => {
    const reloj = enLaHora(-0.3);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    elNumero.mockImplementation(noSalio);
    await abrir({ show: "1:race.0" });
    await vi.waitFor(() => expect(document.body.dataset.funcion).toBe("espera"), { timeout: 5000 });
    expect(document.getElementById("s-telon")).toBeNull();
    elNumero.mockImplementation(salio);
    ultimo = round + 7;
    reloj.mockReturnValue((roundTime(round) + 21) * 1000);
    await enMarcha();
    expect(document.getElementById("s-telon")).not.toBeNull();
    const { tomarHorario } = await import("./games/en-hora"), va = tomarHorario()!;
    expect(va.horario.desdeQueArranca).toBeUndefined();
    va.avisos.alPonerseAlDia!(false, 0);
    await vi.waitFor(() => expect(document.getElementById("s-telon")).toBeNull());
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it.each([["adelantado", 200], ["atrasado", -30]])("con el reloj del aparato %s se entra igual por donde va la sala, y no dice Repetición", async (_, dice) => {
    ultimo = round + 7;
    enLaHora(dice);
    await abrir();
    await enMarcha();
    const { tomarHorario } = await import("./games/en-hora"), { inicio } = tomarHorario()!.horario;
    expect((performance.now() - inicio) / 1000).toBeGreaterThan(15);
    expect((performance.now() - inicio) / 1000).toBeLessThan(25);
    expect(document.querySelector(".st-repeticion")!.textContent).toBe("");
    await terminarlo();
  });

  it("con la sala jugando no se salta, y quien se va un momento vuelve a donde va el show", async () => {
    pasaron(1);
    motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
    await abrir();
    await vi.waitFor(() => expect(document.querySelector(".game-card")).not.toBeNull(), { timeout: 8000 });
    expect(document.querySelector(".gc-saltar")).toBeNull();
    expect(document.getElementById("st-skip")!.hidden).toBe(true);
    const { tomarHorario } = await import("./games/en-hora");
    expect(tomarHorario()!.horario).toMatchObject({ desdeQueArranca: true, alcanzar: true });
    await terminarlo();
  });

  it("uno que ya terminó se puede saltar, y si se tapa la pestaña se pausa", async () => {
    motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
    await abrir();
    await vi.waitFor(() => expect(document.querySelector(".gc-saltar")).not.toBeNull(), { timeout: 8000 });
    expect(document.getElementById("st-skip")!.hidden).toBe(false);
    const { tomarHorario } = await import("./games/en-hora");
    expect(tomarHorario()).toBeNull();
    expect(document.querySelector(".st-repeticion")!.textContent).toBe("Repetición");
    await terminarlo();
  });

  it("solo los controles automáticos y el sitio armado acá se saltean el show", async () => {
    await abrir();
    const { seSalteaElShow } = await import("./verify");
    await enMarcha();
    await terminarlo();
    expect([seSalteaElShow(false, "tinkazo.app"), seSalteaElShow(true, "tinkazo.app"), seSalteaElShow(false, "localhost")]).toEqual([false, true, true]);
  });

  it("cerrar el show no lleva la página a la pantalla completa, que se pide al armarse el juego", async () => {
    const pide = vi.fn(async () => undefined);
    document.documentElement.requestFullscreen = pide;
    await abrir();
    await enMarcha();
    equis();
    const { takeOverScreen } = await import("./games/overlay");
    takeOverScreen(document.documentElement);
    expect(pide).not.toHaveBeenCalled();
    coronar();
    await seRevela();
    // Lo que la persona pida después, con su toque, sigue igual.
    expect(document.body.dataset.showSolo).toBeUndefined();
  });

  it("al volver al show, la tarjeta que ya estaba puesta se puede tocar", async () => {
    await abrir();
    await enMarcha();
    equis();
    const tarjeta = document.createElement("div");
    tarjeta.className = "game-card";
    document.body.append(tarjeta);
    volver()!.click();
    expect(tarjeta.hasAttribute("inert")).toBe(false);
    expect(document.querySelector("main")!.hasAttribute("inert")).toBe(true);
    tarjeta.remove();
    coronar();
    equis();
    await seRevela();
  });

  it("con la red cortada, quién ganó tampoco sale entre las comprobaciones", async () => {
    vi.mocked(leerRegistroConRespaldo).mockRejectedValue(new TypeError("Failed to fetch"));
    apuro = 10;
    await abrir();
    await vi.waitFor(() => expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vVerdictUnknown), { timeout: 8000 });
    expect(document.getElementById("checks")!.textContent).toContain(T.es.vCheckWinner);
    expect(antes).toEqual([]);
  });

  it("quien esperó el número y achicó el show puede cambiar de idioma: sigue diciendo que el show sigue", async () => {
    const reloj = enLaHora(-0.3);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    elNumero.mockImplementation(noSalio);
    await abrir({ show: "1:race.0" });
    await vi.waitFor(() => expect(document.body.dataset.funcion).toBe("espera"), { timeout: 5000 });
    elNumero.mockImplementation(salio);
    reloj.mockReturnValue(roundTime(round) * 1000 + 10);
    await enMarcha();
    equis();
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(document.getElementById("verdict-title")!.textContent).toBe(TEXTOS_EN_MARCHA.en.vShowSigue);
    expect(document.getElementById("verdict")!.className).toBe("verdict working");
    setLang("es");
    coronar();
    await seRevela();
  });

  it("quien viene de la herramienta a terminar de grabarlo lo tiene a mano, sin show antes y sin que diga quién ganó", async () => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    await abrir({ signature, show: "1:race.0" }, "&terminar");
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    // El detalle de siempre habla del ganador que ves, y acá no se ve ninguno.
    expect(["title", "detail"].map((x) => document.getElementById(`verdict-${x}`)!.textContent)).toEqual([T.es.vVerdictPending, ""]);
    expect(motor.pixi).not.toHaveBeenCalled();
    // Quien copia la dirección manda el sorteo, no el pedido de terminarlo.
    expect(new URLSearchParams(location.search).has("terminar")).toBe(false);
    // Al quedar grabado, su show.
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado());
    await enMarcha();
    expect(document.getElementById("finish-box")!.style.display).toBe("none");
    expect(antes).toEqual([]);
    coronar();
    equis();
    await seRevela();
  }, 20_000);

  it.each([["este navegador no puede terminarlo", false], ["nadie lo termina", true]])("si %s, quien viene a terminarlo ve el show igual, y la página termina", async (_, puede) => {
    motor.prueba.mockReturnValue(puede);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    apuro = 10;
    await abrir({ signature, show: "1:race.0" }, "&terminar");
    if (puede) await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), { timeout: 15_000 });
    expect(document.getElementById("finish-box")!.style.display).toBe("none");
    expect(antes).toEqual([]);
    coronar();
    equis();
    await seRevela();
    // Y Finalizar, o quién lo termina, queda ofrecido.
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    // Se lo haya ofrecido una vez o dos, un toque lo manda una sola vez. Los del rato en que el show se cerró no cuentan.
    await new Promise((r) => deVerdad(r, 900));
    (document.getElementById("btn-finish") as HTMLElement).click();
    await vi.waitFor(() => expect(motor.toco).toHaveBeenCalled(), { timeout: 8000 });
    await respirar();
    expect(motor.toco).toHaveBeenCalledTimes(1);
  }, 25_000);

  it("quien tocó Finalizar no pierde su lugar aunque tarde: el show espera a que quede grabado", async () => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    apuro = 40;
    await abrir({ signature, show: "1:race.0" }, "&terminar");
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    (document.getElementById("btn-finish") as HTMLElement).click();
    await new Promise((r) => deVerdad(r, 2500));
    expect([motor.toco.mock.calls.length, document.getElementById("finish-note")!.textContent]).toEqual([1, T.es.vFinishOrganiza]);
    expect(motor.pixi).not.toHaveBeenCalled();
    apuro = 1;
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado());
    await enMarcha();
    await terminarlo();
  }, 25_000);

  it("el enlace sin nombres tampoco lo promete: mira la mascota mientras se consulta", async () => {
    vi.mocked(leerRegistroConRespaldo).mockImplementation(() => new Promise(() => undefined));
    await abrir(`publico/testnet/${contract}/4`);
    expect(document.getElementById("s-telon")).toBeNull();
    expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vWorking);
    expect(document.body.classList.contains("s-sin-show")).toBe(true);
    // Con la cara de antes lo dice el HTML hasta que la consulta termina.
    expect(new DOMParser().parseFromString(readFileSync("verificar.html", "utf8"), "text/html").getElementById("verdict-title")!.textContent).toBe(T.es.vWorking);
  });

  it.each([["un orden de turnos", "Turnos de limpieza"], ["un Amigo secreto", "Amigo secreto"]])("%s no promete un show que no tiene", async (_, prize) => {
    let contesta = (): void => undefined;
    vi.mocked(leerRegistroConRespaldo).mockImplementation(() => new Promise((ya) => (contesta = () => ya(guardado() as never))));
    await abrir({ signature, prize });
    await vi.waitFor(() => expect(leerRegistroConRespaldo).toHaveBeenCalled(), { timeout: 8000 });
    expect(document.getElementById("s-telon")).toBeNull();
    expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vWorking);
    contesta();
  });

  it("a quien pidió menos movimiento también se le revela en su momento, en el mundo quieto", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener() {}, addListener() {} }));
    await abrir();
    await vi.waitFor(() => expect(motor.mundo).toHaveBeenCalledTimes(1), { timeout: 8000 });
    expect(motor.pixi).not.toHaveBeenCalled();
    await respirar();
    expect(quien()).toEqual([]);
    coronar();
    equis();
    await seRevela();
    expect(antes).toEqual([]);
  });

  it.each([["visto entero", false], ["cerrado a la mitad", true]])("al recargar con la página bajada, %s, el festejo se ve desde arriba", async (_, aLaMitad) => {
    const va = vi.fn();
    vi.stubGlobal("scrollTo", va);
    vi.stubGlobal("scrollY", 740);
    await abrir();
    await enMarcha();
    if (aLaMitad) equis();
    va.mockClear();
    coronar();
    if (!aLaMitad) equis();
    await seRevela();
    await vi.waitFor(() => expect(va).toHaveBeenCalled());
    expect(va.mock.calls.at(-1)).toEqual([{ top: 0, behavior: "instant" }]);
  });

  it("al volver a abrir arranca de nuevo, y sigue sin decir nada", async () => {
    await abrir();
    await enMarcha();
    coronar();
    equis();
    await seRevela();
    mira.disconnect();
    corono = false;
    vi.resetModules();
    document.getElementById("stadium")?.remove();
    await abrir();
    await enMarcha(2);
    expect(quien()).toEqual([]);
    expect(antes).toEqual([]);
  });
});
