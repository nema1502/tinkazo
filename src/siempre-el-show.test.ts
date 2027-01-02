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
const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), baja: vi.fn(), listo: vi.fn(), sellos: vi.fn(), otraRed: vi.fn(), prueba: vi.fn(), toco: vi.fn(), billetera: vi.fn(), conectar: vi.fn(), manda: vi.fn(), cuenta: vi.fn(), recarga: vi.fn() }));
vi.mock("./games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true, preloadGame: () => undefined }));
vi.mock("./games/pixi", () => ({ playPixi: motor.pixi, preloadPixi: motor.listo }));
vi.mock("./games/mundo", () => ({ mundoShow: motor.mundo }));
vi.mock("./music", async (de) => ({ ...(await de<object>()), startMusic: () => undefined }));
vi.mock("./ui/hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => (await motor.baja(), { poner: () => undefined, quitar: () => undefined, sacar: () => undefined }) }));
vi.mock("./ui/show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./ui/show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: () => undefined, esperarElShow: async () => undefined, esperarALaGente: async () => undefined, pantallaDelShow: () => null }));
vi.mock("./contar", async (de) => ({ ...(await de<object>()), contarVeredicto: motor.cuenta }));
vi.mock("./se-va", async (de) => ({ ...(await de<object>()), recargarPagina: motor.recarga }));
// La lista de los vectores es la del ejemplo, que la sella cualquiera: acá es la de un grupo.
vi.mock("./ejemplo", async (de) => ({ ...(await de<object>()), HUELLAS_DE_EJEMPLO: new Set() }));
vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
// Los sellos de esa lista: los de su contrato, y aparte los de Oficial, que se miran también (`otra-red.ts`).
vi.mock("./stellar/seals", async (de) => {
  return { ...(await de<object>()), sealsOnChain: (...a: unknown[]) => (a[1] === contract ? motor.sellos : motor.otraRed)(...a), sealsOf: motor.sellos };
});
// Si este navegador puede terminar de grabar un sorteo.
vi.mock("./stellar/wallet-lite", () => ({ guestAvailable: motor.prueba, freighterInstalled: async () => false }));
// Y lo que pasa al tocar Finalizar: si hay billetera, si la persona la aprueba y si el envío sale. Nada llega a ninguna red.
vi.mock("./stellar/wallet", () => ({ guestAvailable: motor.billetera, guestWallet: { connect: motor.conectar }, freighterWallet: null, setActiveWallet: () => undefined, freighterInstalled: async () => (motor.toco(), false) }));
vi.mock("./ui/anchor", () => ({ drawOnChain: motor.manda, stepLabel: (paso: string) => paso, anchorErrorText: async () => "No se pudo grabar" }));
vi.mock("./protocol/firma", async () => ({ prepararFirma: () => undefined, verifyRoundAsync: (await import("./protocol/drand")).verifyRound }));

const { round, signature, randomness } = V.quicknet, contract = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const winners = V.cases.find((c) => c.k === 1)!.winners, gano = V.list[winners[0]!]!;
const sello = { id: "4", organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY", listHash: V.list_hash, count: V.count, numWinners: 1, round, sealedAt: roundTime(round) - 60, meta: "Libros", drawn: true };
const guardado = (salio = true) => ({ wasm: "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", siguiente: 5, sello: { ...sello, drawn: salio }, resultado: salio ? { raffleId: "4", round, signature, randomness, winners, drawnAt: roundTime(round) } : null });
const enLaHora = (pasaron: number) => (ultimo = round, vi.spyOn(Date, "now")).mockReturnValue((roundTime(round) + pasaron) * 1000);
const elNumero = vi.fn(), noSalio = async () => new Response("", { status: 404 });
/** El último número publicado: la hora de verdad, diga lo que diga el reloj del aparato. */
let ultimo = round + 1000;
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
  ultimo = round + 1000;
  localStorage.clear();
  sessionStorage.clear();
  for (const f of [motor.billetera, motor.conectar, motor.manda, motor.cuenta, motor.recarga]) f.mockReset();
  motor.billetera.mockReturnValue(false);
  document.body.className = "";
  motor.sellos.mockReset().mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false });
  motor.otraRed.mockReset().mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false });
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
const noLlego = () => vi.waitFor(() => expect(document.getElementById("verdict-title")!.textContent).toBe("El show no llegó"), { timeout: 8000 });
const equis = () => (document.querySelector(".rep-x") as HTMLElement).click();
const volver = () => document.getElementById("v-volver") as HTMLButtonElement | null;
/** Los botones de la página que se pueden tocar en ese momento. Rehacer, con el cartel del show puesto, lo esconde la hoja (`en-marcha.css`). */
const botones = () => [...document.querySelectorAll<HTMLElement>("#verdict button, #verdict a")].filter((b) => b.id !== "s-rehacer" && b.style.display !== "none" && !b.hidden && !b.closest("[style*='display:none'], [style*='display: none']")).map((b) => b.textContent);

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
    // El lugar de quien todavía no tiene su muñeco queda vacío: ninguna sombra sobre las luces.
    expect(/\.s-telon > \.s-publico \{[^}]*--fig-sombra: 0;/.test(readFileSync("src/sitio/comprobar.css", "utf8"))).toBe(true);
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

  it("con el show en chico el teclado es de la página: Escape le llega a su menú y no al show", async () => {
    const menu = vi.fn(), delShow = vi.fn();
    motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
    document.addEventListener("keydown", menu);
    window.addEventListener("keydown", delShow);
    try {
      await abrir();
      await vi.waitFor(() => expect(document.querySelector(".game-card:not(.gc-fuera)")).not.toBeNull(), { timeout: 8000 });
      const apretar = () => document.querySelector("main")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      apretar();
      expect(document.body.dataset.showChico).toBe("1");
      expect(menu).not.toHaveBeenCalled();
      delShow.mockClear();
      apretar();
      expect(menu).toHaveBeenCalledTimes(1);
      expect(delShow).not.toHaveBeenCalled();
      // La tarjeta sigue atrás, sin saltearse.
      expect(document.querySelector(".game-card:not(.gc-fuera)")).not.toBeNull();
      volver()!.click();
      apretar();
      expect(menu).toHaveBeenCalledTimes(1);
      await terminarlo();
    } finally {
      document.removeEventListener("keydown", menu);
      window.removeEventListener("keydown", delShow);
    }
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
    // Sin tarjeta que lo diga, el lector de pantalla se entera por el foco, que no se ve.
    expect([document.activeElement?.textContent, document.activeElement?.className]).toEqual(["El show ya empezó", "sr-only"]);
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
    await noLlego();
    expect(botones()).toEqual(["Ver el show"]);
    expect(document.body.classList.contains("s-con-salida")).toBe(false);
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

  it.each([["adelantado", 200], ["una hora adelantado", 3600], ["atrasado", -30]])("con el reloj del aparato %s se entra igual por donde va la sala, y no dice Repetición", async (_, dice) => {
    enLaHora(dice);
    ultimo = round + 7;
    await abrir();
    await enMarcha();
    const { tomarHorario } = await import("./games/en-hora"), { inicio } = tomarHorario()!.horario;
    expect((performance.now() - inicio) / 1000).toBeGreaterThan(15);
    expect((performance.now() - inicio) / 1000).toBeLessThan(25);
    expect(document.querySelector(".st-repeticion")!.textContent).toBe("Sorteo de prueba");
    await terminarlo();
  });

  it("sin saber la hora, uno que todavía no quedó grabado se toma como en marcha: nadie se adelanta", async () => {
    enLaHora(3600);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    elNumero.mockImplementation(async (x: unknown) => new URL(String(x)).pathname.endsWith("/latest") ? new Response("", { status: 500 }) : salio(x));
    await abrir();
    await enMarcha();
    expect(document.getElementById("st-skip")!.hidden).toBe(true);
    expect(document.querySelector(".st-repeticion")!.textContent).toBe("Sorteo de prueba");
    await terminarlo();
  });

  it("si el enlace no dice con qué juego, la sala está viendo otro: no se entra por la mitad", async () => {
    pasaron(21);
    await abrir({ signature });
    await vi.waitFor(() => expect(document.querySelector(".game-card")).not.toBeNull(), { timeout: 8000 });
    expect((await import("./games/en-hora")).horarioPedido()).toBeNull();
    await enMarcha();
    await terminarlo();
  });

  it("con la sala jugando no se salta, y quien se va un momento vuelve a donde va el show", async () => {
    pasaron(1);
    apuro = 4;
    motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
    await abrir();
    await vi.waitFor(() => expect(document.querySelector(".game-card")).not.toBeNull(), { timeout: 8000 });
    expect(document.querySelector(".gc-saltar")).toBeNull();
    expect(document.getElementById("st-skip")!.hidden).toBe(true);
    const { tomarHorario } = await import("./games/en-hora");
    const { horario } = tomarHorario()!;
    expect(horario).toMatchObject({ desdeQueArranca: true, alcanzar: true });
    // Sin Saltar, el foco va a la tarjeta: el lector de pantalla dice qué juego empieza.
    expect(document.activeElement).toBe(document.querySelector(".game-card"));
    // Su segundo 0 es el fin de la tarjeta, aunque la pestaña esté tapada y el primer cuadro tarde.
    expect(horario.desdeCuando!()).toBeNull();
    await vi.waitFor(() => expect(horario.desdeCuando!()).toBeGreaterThan(0), { timeout: 8000 });
    await terminarlo();
  });

  it("una carrera larga sigue en marcha pasado el minuto y cuarto: ni Saltar ni Repetición", async () => {
    const gente = Array.from({ length: 30 }, (_, i) => `Persona ${i + 1}`), { listHash } = await import("./protocol/canonical"), { bytesToHex, hexToBytes } = await import("./protocol/quicknet");
    const huella = listHash(gente), suyo = { listHash: bytesToHex(huella), count: 30 }, { select } = await import("./protocol/select");
    const winners = select(hexToBytes(randomness), huella, 30, 1), g = guardado();
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue({ ...g, sello: { ...g.sello, ...suyo }, resultado: { ...g.resultado, winners } } as never);
    for (const [van, sigue] of [[80, true], [400, false]] as const) {
      vi.resetModules();
      motor.pixi.mockClear();
      pasaron(van);
      motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
      await abrir({ names: gente, signature, show: "1:race.0", ritmo: "epico" });
      await enMarcha();
      expect([document.getElementById("st-skip")!.hidden, document.querySelector(".gc-saltar") === null, document.querySelector(".st-repeticion")!.textContent]).toEqual([sigue, sigue, sigue ? "Sorteo de prueba" : "Repetición, sorteo de prueba"]);
      corono = true;
      lienzo().dataset.corona = "1";
      equis();
      await vi.waitFor(() => expect(quien()).toEqual([gente[winners[0]!]]), { timeout: 8000 });
      mira.disconnect();
      document.getElementById("stadium")?.remove();
      corono = false;
    }
  }, 20_000);

  it("uno que ya terminó se puede saltar, y si se tapa la pestaña se pausa", async () => {
    motor.pixi.mockImplementationOnce(async () => new Promise<boolean>(() => undefined));
    await abrir();
    await vi.waitFor(() => expect(document.querySelector(".gc-saltar")).not.toBeNull(), { timeout: 8000 });
    expect(document.getElementById("st-skip")!.hidden).toBe(false);
    const { tomarHorario } = await import("./games/en-hora");
    expect(tomarHorario()).toBeNull();
    expect(document.querySelector(".st-repeticion")!.textContent).toBe("Repetición, sorteo de prueba");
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
    // Los pasos para rehacer la cuenta están, y a quién le tocó no: ni su lugar en la lista.
    const pasos = document.getElementById("v-steps")!.textContent!;
    expect(pasos).toContain(T.es.vStep4);
    expect(pasos).not.toContain(`[${winners.join(", ")}]`);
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

  it("Finalizar va primero unos segundos y no más, aunque cada consulta a la red se quede colgada", async () => {
    const colgada = (): Promise<never> => new Promise(() => undefined);
    vi.mocked(leerRegistroConRespaldo).mockResolvedValueOnce(guardado(false)).mockImplementation(colgada);
    apuro = 10;
    await abrir({ signature, show: "1:race.0" }, "&terminar");
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    // Doce segundos, a diez veces la velocidad.
    await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), { timeout: 6000 });
    expect(antes).toEqual([]);
    await terminarlo();
  }, 20_000);

  it("si no termina de bajar lo que dice si este navegador puede terminarlo, el show no lo espera para siempre", async () => {
    vi.doMock("./stellar/wallet-lite", () => new Promise(() => undefined));
    try {
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
      apuro = 10;
      await abrir({ signature, show: "1:race.0" }, "&terminar");
      await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), { timeout: 8000 });
      expect(antes).toEqual([]);
      await terminarlo();
    } finally {
      vi.doMock("./stellar/wallet-lite", () => ({ guestAvailable: motor.prueba, freighterInstalled: async () => false }));
    }
  }, 20_000);

  /** Quien organiza abre su enlace, con el resultado sin grabar, y toca Finalizar. */
  async function tocarFinalizar(): Promise<void> {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
    await abrir({ signature, show: "1:race.0" }, "&terminar");
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    (document.getElementById("btn-finish") as HTMLElement).click();
  }

  it("con el envío en curso el show espera, tarde lo que tarde", async () => {
    motor.billetera.mockReturnValue(true);
    motor.conectar.mockImplementation(() => new Promise(() => undefined));
    apuro = 40;
    await tocarFinalizar();
    await new Promise((r) => deVerdad(r, 2500));
    expect([motor.toco.mock.calls.length, document.getElementById("finish-note")!.textContent]).toEqual([1, T.es.connecting]);
    expect(motor.pixi).not.toHaveBeenCalled();
    apuro = 1;
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado());
    await enMarcha();
    await terminarlo();
  }, 25_000);

  it.each([
    ["la persona cancela la firma", () => (motor.billetera.mockReturnValue(true), motor.conectar.mockRejectedValue(new Error("cancelada"))), "No se pudo grabar"],
    ["el envío falla", () => (motor.billetera.mockReturnValue(true), motor.manda.mockRejectedValue(new Error("sin red"))), "No se pudo grabar"],
    ["no hay billetera", () => undefined, T.es.vFinishOrganiza],
  ])("si %s, el show corre igual y Finalizar se vuelve a ofrecer", async (_, preparar, dice) => {
    preparar();
    apuro = 10;
    await tocarFinalizar();
    await vi.waitFor(() => expect(document.getElementById("finish-note")!.textContent).toBe(dice), { timeout: 8000 });
    expect(motor.pixi).not.toHaveBeenCalled();
    await enMarcha();
    expect(antes).toEqual([]);
    await terminarlo();
    await vi.waitFor(() => expect(document.getElementById("finish-box")!.style.display).toBe("flex"), { timeout: 8000 });
    expect(motor.recarga).not.toHaveBeenCalled();
  }, 25_000);

  it("si sale bien no se recarga: el show arranca ahí mismo, con el sonido que abrió ese toque", async () => {
    const abiertos: { state: string; resume: () => Promise<void> }[] = [];
    vi.stubGlobal("AudioContext", class extends EventTarget {
      state = "running";
      resume = vi.fn(async () => undefined);
      close = vi.fn(async () => undefined);
      constructor() { super(); abiertos.push(this); }
    });
    motor.billetera.mockReturnValue(true);
    motor.manda.mockImplementation(async () => void vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado()));
    await tocarFinalizar();
    // Adentro del toque, y no después.
    expect(abiertos).toHaveLength(1);
    expect(abiertos[0]!.resume).toHaveBeenCalled();
    await enMarcha();
    expect(motor.manda).toHaveBeenCalledTimes(1);
    expect(abiertos).toHaveLength(1);
    await new Promise((r) => deVerdad(r, 1400));
    expect(motor.recarga).not.toHaveBeenCalled();
    expect(antes).toEqual([]);
    await terminarlo();
  }, 25_000);

  it("la segunda vez seguida que el show no llega deja elegir: las comprobaciones sin nombrar a nadie, y Ver quién ganó con su cuenta", async () => {
    motor.baja.mockRejectedValue(new Error("sin red"));
    apuro = 5;
    await abrir();
    await noLlego();
    mira.disconnect();
    vi.resetModules();
    await abrir();
    await vi.waitFor(() => expect(botones()).toEqual(["Ver el show", "Ver quién ganó"]), { timeout: 8000 });
    expect(document.body.classList.contains("s-con-salida")).toBe(true);
    // La tecla grande sigue siendo la del show.
    expect([volver()!.className, document.getElementById("v-ver-quien")!.className]).toEqual(["s-tecla", "s-boton"]);
    expect(document.getElementById("checks")!.textContent).toContain(T.es.vCheckWinner);
    await vi.waitFor(() => expect([1, 2, 3].map((n) => document.getElementById(`s-p${n}`)!.dataset.estado)).toEqual(["ok", "ok", "ok"]));
    expect(document.getElementById("v-steps")!.textContent).toBe("");
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(botones()).toEqual(["Watch the show", "See who won"]);
    setLang("es");
    await respirar();
    expect([quien(), antes]).toEqual([[], []]);
    expect(localStorage.getItem("tinkazo.shows-vistos")).toBeNull();
    document.getElementById("v-ver-quien")!.click();
    // La cuenta que ya existe, y recién ahí.
    await vi.waitFor(() => expect(document.getElementById("s-telon")?.dataset.cuenta).toBe(""));
    expect(quien()).toEqual([]);
    corono = true;
    await seRevela();
    // Eligió saberlo sin el show: la página de su evento no se lo vuelve a esconder.
    expect(localStorage.getItem("tinkazo.shows-vistos")).toBe(JSON.stringify([`${round}:${V.list_hash}:1`]));
    expect(document.getElementById("v-ver-quien")).toBeNull();
    expect(document.body.classList.contains("s-con-salida")).toBe(false);
  }, 20_000);

  it("si la pestaña se va antes de que el show dibuje nada, cuenta como uno que falló: a la tercera ya hay salida", async () => {
    // El juego nunca llega a dibujar, y la página se vuelve a cargar cada vez.
    motor.baja.mockImplementation(() => new Promise(() => undefined));
    for (let vez = 0; vez < 2; vez++) {
      motor.baja.mockClear();
      await abrir();
      // Una vez al ir bajándolo, y otra al pedirlo.
      await vi.waitFor(() => expect(motor.baja).toHaveBeenCalledTimes(2), { timeout: 8000 });
      expect(document.getElementById("v-ver-quien")).toBeNull();
      mira.disconnect();
      vi.resetModules();
    }
    await abrir();
    await vi.waitFor(() => expect(botones()).toEqual(["Ver el show", "Ver quién ganó"]), { timeout: 8000 });
    expect([quien(), antes]).toEqual([[], []]);
    // Si pide el show de nuevo, se lo pide de verdad.
    volver()!.click();
    mira.disconnect();
    vi.resetModules();
    motor.baja.mockReset();
    await abrir();
    await enMarcha();
    await terminarlo();
  }, 20_000);

  const pedido = () => sessionStorage.getItem("tinkazo.show-pedido"), sinTarjeta = () => vi.waitFor(() => expect(document.querySelector(".game-card")).toBeNull(), { timeout: 12_000 });
  /** La página se va como cuando la persona recarga: avisa. Si el navegador la mata, no. */
  const recarga = () => void dispatchEvent(new Event("pagehide"));

  it("recargar mientras baja, o con su tarjeta a la vista, no es un show que falló: arranca solo todas las veces", async () => {
    let baja = (): void => undefined;
    motor.baja.mockImplementation(() => new Promise<void>((ya) => (baja = ya)));
    for (let vez = 0; vez < 3; vez++) {
      motor.baja.mockClear();
      await abrir();
      await vi.waitFor(() => expect(motor.baja).toHaveBeenCalledTimes(2), { timeout: 8000 });
      expect(pedido()).not.toBeNull();
      recarga();
      expect(pedido()).toBeNull();
      mira.disconnect();
      vi.resetModules();
    }
    motor.baja.mockReset();
    baja();
    for (let vez = 0; vez < 3; vez++) {
      motor.pixi.mockClear();
      await abrir();
      await enMarcha();
      expect(document.getElementById("v-ver-quien")).toBeNull();
      if (vez === 2) break;
      expect(document.querySelector(".game-card")).not.toBeNull();
      recarga();
      expect(pedido()).toBeNull();
      equis();
      mira.disconnect();
      vi.resetModules();
    }
    await terminarlo();
    expect(antes).toEqual([]);
  }, 40_000);

  it("con el juego dibujando tampoco. Si la pestaña se cae ahí, sin avisar, sí: el navegador no pudo con él", async () => {
    await abrir();
    await enMarcha();
    const { cuadroOCierre } = await import("./games/pixi/cuadro-seguro"), dibuja = setInterval(() => cuadroOCierre(() => undefined, 0, () => undefined), 20), tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const pestana = (oculta: boolean): void => (tapada.mockReturnValue(oculta), void document.dispatchEvent(new Event("visibilitychange")));
    try {
      await sinTarjeta();
      await new Promise((r) => deVerdad(r, 2500));
      // Se cayó en este momento: queda anotado.
      expect(pedido()).not.toBeNull();
      // Se fue a otra aplicación: que el teléfono la mate para hacer lugar no es del show. Al volver se lo sigue mirando.
      pestana(true);
      expect(pedido()).toBeNull();
      pestana(false);
      expect(pedido()).not.toBeNull();
      // Uno que no llegó antes que este ya no cuenta: este se estaba viendo.
      const este = pedido()!, fallo = () => sessionStorage.getItem("tinkazo.sin-show");
      sessionStorage.setItem("tinkazo.sin-show", este);
      recarga();
      expect([pedido(), fallo()]).toEqual([null, null]);
      // Se trabó: ya no se estaba viendo nada, y los dos cuentan.
      clearInterval(dibuja);
      pestana(false);
      sessionStorage.setItem("tinkazo.sin-show", este);
      const reloj = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 15_100);
      recarga();
      reloj.mockRestore();
      expect([pedido(), fallo()]).toEqual([este, este]);
    } finally {
      clearInterval(dibuja);
      tapada.mockRestore();
    }
    await terminarlo();
    expect(pedido()).toBeNull();
  }, 30_000);

  it("si ya tarda mucho y nada se ve, recargar cuenta: es cómo sale quien se cansó de esperar", async () => {
    motor.baja.mockImplementation(() => new Promise(() => undefined));
    await abrir();
    await vi.waitFor(() => expect(motor.baja).toHaveBeenCalledTimes(2), { timeout: 8000 });
    const reloj = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 15_100);
    recarga();
    expect(pedido()).not.toBeNull();
    // Volvió de otra aplicación hace un momento: el rato que no estuvo no es de espera.
    document.dispatchEvent(new Event("visibilitychange"));
    recarga();
    reloj.mockRestore();
    expect(pedido()).toBeNull();
  }, 20_000);

  it("si la hoja ya sacó el telón porque el código tardaba, no vuelve a tapar la página que se estaba mirando", async () => {
    for (const [ve, queda] of [["hidden", false], ["visible", true]] as const) {
      vi.resetModules();
      document.body.innerHTML = `<div id="s-telon" style="visibility:${ve}"></div>`;
      const { cuidarElTelon, ponerElTelon } = await import("./en-marcha");
      cuidarElTelon();
      expect(document.getElementById("s-telon") !== null).toBe(queda);
      // Si después hace falta taparla, la hoja no lo saca por su cuenta.
      ponerElTelon();
      expect(document.getElementById("s-telon")!.hasAttribute("data-vivo")).toBe(true);
    }
  });

  it("un show que llegó corta la cuenta de los que no llegaron", async () => {
    sessionStorage.setItem("tinkazo.sin-show", "otro");
    await abrir();
    await enMarcha();
    await terminarlo();
    await vi.waitFor(() => expect(sessionStorage.getItem("tinkazo.sin-show")).toBeNull());
  });

  describe("un juego que se cuelga", () => {
    const cadaTanto = globalThis.setInterval;
    let dibuja: ReturnType<typeof setInterval> | undefined;
    /** El juego dibuja cuadros hasta que se lo corta, y el vigía cuenta rápido. */
    async function dibujando(): Promise<() => void> {
      const { cuadroOCierre } = await import("./games/pixi/cuadro-seguro");
      dibuja = cadaTanto(() => cuadroOCierre(() => undefined, 0, () => undefined), 5);
      return () => clearInterval(dibuja);
    }
    beforeEach(() => {
      apuro = 20;
      globalThis.setInterval = ((f: () => void, ms = 0) => cadaTanto(f, ms / 50)) as typeof setInterval;
    });
    afterEach(() => {
      clearInterval(dibuja);
      globalThis.setInterval = cadaTanto;
    });
    const enElJuego = async () => (await enMarcha(), await vi.waitFor(() => expect(document.querySelector(".game-card:not(.gc-fuera)")).toBeNull(), { timeout: 8000 }), await new Promise((r) => deVerdad(r, 300)));

    it("mientras avanza, cerrarlo lo achica. Colgado, cerrarlo llega a la salida", async () => {
      await abrir();
      const colgar = await dibujando();
      await enElJuego();
      equis();
      expect(document.getElementById("verdict-title")!.textContent).toBe("El show sigue");
      volver()!.click();
      colgar();
      await new Promise((r) => deVerdad(r, 500));
      // Nadie lo saca de ahí: lo cierra la persona.
      expect(document.querySelector(".rep-x")).not.toBeNull();
      equis();
      await noLlego();
      expect(cierran).toBe(1);
      expect([quien(), antes]).toEqual([[], []]);
    });

    it("en chico no hay qué cerrar: la página lo dice sola", async () => {
      await abrir();
      const colgar = await dibujando();
      await enElJuego();
      equis();
      colgar();
      await noLlego();
      expect(document.body.dataset.showChico).toBeUndefined();
      expect([quien(), antes]).toEqual([[], []]);
    });

    it("con la pestaña tapada no se da por colgado, y el que nunca dibujó nada se dice solo", async () => {
      const tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
      await abrir();
      await enMarcha();
      tapada.mockReturnValue(true);
      await new Promise((r) => deVerdad(r, 1200));
      expect(document.querySelector(".rep-x")).not.toBeNull();
      tapada.mockReturnValue(false);
      await noLlego();
      expect([quien(), antes]).toEqual([[], []]);
    });
  });

  it("un juego que se rompe antes de decir quién ganó no lo revela la página por su cuenta", async () => {
    motor.pixi.mockImplementationOnce(async (...[, , , , fin]: unknown[]) => ((fin as () => void)(), true));
    await abrir();
    await noLlego();
    expect([quien(), antes]).toEqual([[], []]);
  });

  it("el telón promete el show recién cuando ya se sabe que ese sorteo se festeja", async () => {
    let contesta = (_x: unknown): void => undefined;
    vi.mocked(leerRegistroConRespaldo).mockImplementation(() => new Promise((ya) => (contesta = ya as never)));
    await abrir();
    await vi.waitFor(() => expect(leerRegistroConRespaldo).toHaveBeenCalled(), { timeout: 8000 });
    const telon = document.getElementById("s-telon")!;
    expect(telon.dataset.promete).toBeUndefined();
    expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vWorking);
    // Mientras tanto se sabe que algo está pasando: lo dice el lector de pantalla, y a la vista, con menos movimiento, el telón.
    expect(document.getElementById("s-anuncio")!.textContent).toBe(T.es.vWorking);
    expect(telon.querySelector("small")!.textContent).toBe(T.es.vWorking);
    contesta(guardado());
    await vi.waitFor(() => expect(telon.dataset.promete).toBe(""), { timeout: 8000 });
    await enMarcha();
    await terminarlo();
  });

  it("uno que no cuadra nunca lo promete", async () => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue({ ...guardado(), sello: { ...sello, listHash: "ab".repeat(32) } } as never);
    await abrir();
    const telon = document.getElementById("s-telon")!;
    await vi.waitFor(() => expect(document.getElementById("verdict")!.classList.contains("bad")).toBe(true), { timeout: 8000 });
    expect(telon.dataset.promete).toBeUndefined();
    expect(motor.pixi).not.toHaveBeenCalled();
  });

  it.each([
    ["en verde", () => undefined, "green"],
    ["en amarillo, si con esa lista hay otro", () => void motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "3" }], elsewhere: [], despues: [], cercanos: [], truncated: false }), "yellow"],
  ])("la comprobación se cuenta %s antes del show, sin pintar nada, y una sola vez", async (_, preparar, dice) => {
    preparar();
    apuro = 5;
    await abrir();
    await enMarcha();
    expect(motor.cuenta.mock.calls.map(([v]) => v)).toEqual([dice]);
    expect([quien(), antes]).toEqual([[], []]);
    await terminarlo();
    await respirar();
    expect(motor.cuenta).toHaveBeenCalledTimes(1);
  });

  it("si mientras duraba el show se selló otro con la misma lista, el cartel lo dice al terminar", async () => {
    await abrir();
    await enMarcha();
    motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "9", prize: "Libros" }], elsewhere: [], despues: [], cercanos: [], truncated: false });
    const leidos = motor.sellos.mock.calls.length;
    await terminarlo();
    await vi.waitFor(() => expect(motor.sellos.mock.calls.length).toBe(leidos + 1));
    await vi.waitFor(() => expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vVerdictSealedAgain), { timeout: 8000 });
  });

  it.each([["falla", () => motor.sellos.mockRejectedValue(new Error("sin red"))], ["no trae nada", () => motor.sellos.mockResolvedValue(null)]])("si antes del show ya se vio otro sorteo con esa lista, el cartel no se pone en verde porque la segunda lectura %s", async (_, despues) => {
    motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "3", prize: "Libros" }], elsewhere: [], despues: [], cercanos: [], truncated: false });
    apuro = 5;
    await abrir();
    await enMarcha();
    despues();
    await terminarlo();
    await vi.waitFor(() => expect(document.body.dataset.sellos).toBe("mirados"), { timeout: 8000 });
    expect([document.getElementById("verdict-title")!.textContent, document.getElementById("verdict")!.className]).toEqual([T.es.vVerdictSealedAgain, "verdict partial"]);
  });

  it("si antes no había ninguno y no se pudo volver a mirar, se dice que no se pudo", async () => {
    apuro = 5;
    await abrir();
    await enMarcha();
    motor.sellos.mockRejectedValue(new Error("sin red"));
    await terminarlo();
    await vi.waitFor(() => expect(document.getElementById("v-otros")!.hidden).toBe(false), { timeout: 8000 });
    expect(document.getElementById("v-otros")!.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroSinMirar);
  });

  it("lo que hay que saber antes se cuenta con la página a la vista: tapada, no se va sin que se lea", async () => {
    motor.sellos.mockResolvedValue({ raffles: [{ ...sello, id: "3" }], elsewhere: [], despues: [], cercanos: [], truncated: false });
    const tapada = vi.spyOn(document, "hidden", "get").mockReturnValue(false), poner = (si: boolean) => (tapada.mockReturnValue(si), document.dispatchEvent(new Event("visibilitychange")));
    await abrir();
    const telon = document.getElementById("s-telon")!;
    await vi.waitFor(() => expect(telon.dataset.avisa).toBe(""), { timeout: 8000 });
    poner(true);
    await new Promise((r) => deVerdad(r, 4500));
    poner(false);
    await new Promise((r) => deVerdad(r, 1500));
    // Volvió hace un momento: todavía se está leyendo.
    expect(telon.isConnected).toBe(true);
    await enMarcha();
    await terminarlo();
  }, 25_000);

  it.each([
    ["no baja", () => { throw new Error("sin red"); }],
    ["queda colgado", () => new Promise(() => undefined)],
  ])("si lo que espera el número %s, la espera sigue con su hora y su lista, deja pedirlo, y con el número afuera arranca sola", async (_, trozo) => {
    vi.doMock("./mirar-sorteo", trozo as never);
    try {
      const reloj = enLaHora(-7200);
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
      elNumero.mockImplementation(noSalio);
      apuro = 30;
      await abrir({ show: "1:race.0" });
      await vi.waitFor(() => expect(document.getElementById("v-otra-vez")).not.toBeNull(), { timeout: 8000 });
      expect(document.getElementById("verdict-title")!.textContent).toBe(T.es.vVerdictWaiting);
      expect(document.getElementById("verdict-detail")!.textContent).not.toBe("");
      expect(document.body.dataset.funcion).toBe("espera");
      expect(document.getElementById("v-names")!.childElementCount).toBeGreaterThan(0);
      expect(volver()).toBeNull();
      const tecla = document.getElementById("v-otra-vez")!;
      expect([tecla.textContent, tecla.className]).toEqual(["Probar de nuevo", "s-boton"]);
      const { setLang } = await import("./idioma");
      setLang("en");
      expect(tecla.textContent).toBe("Try again");
      setLang("es");
      tecla.click();
      expect(motor.recarga).toHaveBeenCalledTimes(1);
      await respirar();
      expect(motor.recarga).toHaveBeenCalledTimes(1);
      // Salió: hay internet, y la página se carga sola.
      elNumero.mockImplementation(salio);
      reloj.mockReturnValue(roundTime(round) * 1000 + 10);
      await vi.waitFor(() => expect(motor.recarga).toHaveBeenCalledTimes(2), { timeout: 8000 });
      expect(antes).toEqual([]);
    } finally {
      vi.doUnmock("./mirar-sorteo");
    }
  }, 20_000);

  it("si lo que espera el número está por terminar de bajar cuando sale, la página no lo tira cargándose de nuevo", async () => {
    let llega = (): void => undefined;
    vi.doMock("./mirar-sorteo", async (de) => (await new Promise<void>((ya) => (llega = ya)), await de<object>()));
    try {
      const reloj = enLaHora(-40);
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
      elNumero.mockImplementation(noSalio);
      apuro = 30;
      await abrir({ show: "1:race.0" });
      await vi.waitFor(() => expect(document.getElementById("v-otra-vez")).not.toBeNull(), { timeout: 8000 });
      // Desde que el número contesta, el tiempo corre como de verdad.
      elNumero.mockImplementation((x: unknown) => ((apuro = 1), salio(x)));
      reloj.mockReturnValue(roundTime(round) * 1000 + 10);
      await vi.waitFor(() => expect(apuro).toBe(1), { timeout: 8000 });
      await respirar();
      expect(motor.recarga).not.toHaveBeenCalled();
      llega();
      await enMarcha();
      await terminarlo();
      expect([motor.recarga.mock.calls.length, antes]).toEqual([0, []]);
    } finally {
      vi.doUnmock("./mirar-sorteo");
    }
  }, 20_000);

  it("si lo que espera el número llega tarde, la tecla se va y el show arranca como siempre", async () => {
    let llega = (): void => undefined;
    vi.doMock("./mirar-sorteo", async (de) => (await new Promise<void>((ya) => (llega = ya)), await de<object>()));
    try {
      const reloj = enLaHora(-40);
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(guardado(false));
      elNumero.mockImplementation(noSalio);
      apuro = 30;
      await abrir({ show: "1:race.0" });
      await vi.waitFor(() => expect(document.getElementById("v-otra-vez")).not.toBeNull(), { timeout: 8000 });
      apuro = 1;
      llega();
      await vi.waitFor(() => expect(document.getElementById("v-otra-vez")).toBeNull(), { timeout: 8000 });
      elNumero.mockImplementation(salio);
      reloj.mockReturnValue(roundTime(round) * 1000 + 10);
      document.dispatchEvent(new Event("visibilitychange"));
      await enMarcha();
      await terminarlo();
      expect([motor.recarga.mock.calls.length, antes]).toEqual([0, []]);
    } finally {
      vi.doUnmock("./mirar-sorteo");
    }
  }, 20_000);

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
    // Ya contestada, la página abre el show de ese registro: se lo termina acá, o en una máquina lenta se abre en la prueba que sigue.
    await enMarcha();
    await terminarlo();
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
