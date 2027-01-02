// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { SAMPLE } from "./ejemplo";
import { T } from "./i18n";
import { TEXTOS_EN_MARCHA } from "./en-marcha-textos";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";
import { listHash } from "./protocol/canonical";
import { encodeEvento } from "./protocol/evento";
import { encodeProof } from "./protocol/proof";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "./protocol/quicknet";
import { select } from "./protocol/select";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";
import { contratosOficiales } from "./stellar/oficiales";

/**
 * Nunca sin guardar (docs/ux.md, principio 12), del lado de quien abre el enlace. Uno que no quedó guardado dice primero que no se puede
 * comprobar y no nombra a nadie, ni en Comprobar ni en la página de un evento. Los de antes se ven igual con un toque, con el aviso puesto. Y la
 * misma lista cerrada en las dos redes se dice. Las páginas son las de verdad, con un juego de mentira y sin ninguna red.
 */
const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn(), suyos: vi.fn(), otraRed: vi.fn(), escanea: vi.fn(), registros: vi.fn(), firma: vi.fn(), recarga: vi.fn(), pantalla: vi.fn() }));
vi.mock("./games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true, preloadGame: () => undefined }));
vi.mock("./games/pixi", () => ({ playPixi: motor.pixi, preloadPixi: async () => undefined }));
vi.mock("./games/mundo", () => ({ mundoShow: motor.mundo }));
vi.mock("./music", async (de) => ({ ...(await de<object>()), startMusic: () => undefined }));
vi.mock("./ui/hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => ({ poner: () => undefined, quitar: () => undefined, sacar: () => undefined }) }));
vi.mock("./ui/show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./ui/show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: () => undefined, esperarElShow: async () => undefined, esperarALaGente: async () => undefined, pantallaDelShow: () => null }));
vi.mock("./contar", async (de) => ({ ...(await de<object>()), contarVeredicto: () => undefined, contarAperturaDeEvento: () => undefined }));
vi.mock("./se-va", async (de) => ({ ...(await de<object>()), recargarPagina: motor.recarga }));
vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
vi.mock("./stellar/registro", () => ({ leerRegistros: motor.registros }));
vi.mock("./stellar/seals", async (de) => ({ ...(await de<object>()), sealsOf: motor.suyos, sealsDelHistorial: motor.suyos, sealsOnChain: motor.otraRed, escanearContrato: motor.escanea }));
vi.mock("./stellar/wallet-lite", () => ({ guestAvailable: () => false, freighterInstalled: async () => false }));
vi.mock("./protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: motor.firma }));
vi.mock("./ui/compartir", async (de) => ({ ...(await de<object>()), abrirSorteo: motor.pantalla }));

const { round, signature } = V.quicknet, huella = (names: readonly string[]): string => bytesToHex(listHash([...names]));
const salen = (names: readonly string[], k = 1, de = signature): number[] => select(randomnessOf(de), hexToBytes(huella(names)), names.length, k);
/** Una lista que no es la del ejemplo, con la ronda de los vectores. */
const GENTE = [...Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`), "Persona 26"], GANA = "Persona 7";
/** El primer número que salió con el corte ya pasado. */
const DESPUES = 45_836_212;
const EN_ES = { ...T.es, ...TEXTOS_SITIO.es, ...TEXTOS_DE_OTRO_SORTEO.es, ...TEXTOS_EN_MARCHA.es } as unknown as Record<string, string>, EN_EN = { ...T.en, ...TEXTOS_SITIO.en, ...TEXTOS_DE_OTRO_SORTEO.en, ...TEXTOS_EN_MARCHA.en } as unknown as Record<string, string>;

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
/** La persona tocó Ver igual, o el sorteo está guardado: la lista entera ya está en la página, como en cualquiera, y eso no dice quién ganó. */
let conSuLista = false;
/** Todo lo que se puede ver, leer, oír o imprimir, con el título. Solo quedan afuera los textos del armado. */
function loDice(): string {
  const copia = document.body.cloneNode(true) as HTMLElement;
  copia.querySelectorAll(conSuLista ? "script, #v-names" : "script").forEach((e) => e.remove());
  return document.title + copia.innerHTML;
}
let mira: MutationObserver | undefined, antes: string[] = [], seSabe = false;
const pausas: ReturnType<typeof setTimeout>[] = [], deVerdad = globalThis.setTimeout, espera = { timeout: 9000 };

beforeEach(async () => {
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms / 5, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  antes = [];
  seSabe = conSuLista = false;
  document.getElementById("stadium")?.remove();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  const juego = async (_j: string, _n: string[], _g: number[], _b: object, fin: () => void): Promise<boolean> => {
    const { anotarCierre } = await import("./games/en-hora");
    anotarCierre(() => (anotarCierre(null), fin()));
    return true;
  };
  motor.pixi.mockReset().mockImplementation(juego);
  motor.mundo.mockReset().mockImplementation(juego);
  motor.firma.mockReset().mockResolvedValue(true);
  motor.recarga.mockReset();
  motor.pantalla.mockReset();
  motor.suyos.mockReset().mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false });
  motor.otraRed.mockReset().mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false });
  motor.escanea.mockReset().mockResolvedValue({ todos: [], truncated: false, leerGanadores: async () => undefined });
  motor.registros.mockReset().mockRejectedValue(new Error("sin red"));
  vi.mocked(leerRegistroConRespaldo).mockReset().mockRejectedValue(new Error("sin red"));
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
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

/** Abre la página con ese fragmento y anota cada vez que `nadie` aparece antes de que se sepa. `cara`: la del sitio de hoy, o la de antes. */
async function abrir(pagina: "verificar.html" | "evento.html", fragmento: string, nadie = GANA, consulta = "", cara: "nueva" | "antes" = "nueva"): Promise<void> {
  history.replaceState(null, "", `/${pagina}?lang=es${consulta}#${fragmento.replace(/^#/, "")}`);
  const deHoy = readFileSync(pagina, "utf8"), leida = new DOMParser().parseFromString(cara === "nueva" ? paginaNueva(pagina, deHoy, {}, EN_ES) ?? "" : deHoy, "text/html");
  leida.querySelectorAll("script").forEach((s) => s.remove());
  document.title = leida.title;
  document.body.className = leida.body.className;
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: EN_ES, en: EN_EN });
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
  // El nombre entero: Persona 7 no es Persona 70.
  const suyo = new RegExp(`${nadie}(?!\\d)`), revisar = (): void => void (!seSabe && suyo.test(loDice()) && antes.push(loDice().split(nadie)[0]!.slice(-140)));
  mira = new MutationObserver(revisar);
  mira.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  revisar();
  if (pagina === "evento.html") {
    await import("./evento");
    if (cara === "nueva") await import("./sitio/evento");
  } else {
    if (cara === "nueva") await import("./sitio/comprobar");
    await import("./verify");
  }
}
const suelto = (mas: object = {}): Promise<string> => encodeProof({ v: 2, names: GENTE, round, signature, prize: "Un auto 0 km", ...mas } as never);
const delEvento = (...sorteos: object[]): Promise<string> => encodeEvento("Fiesta", sorteos as never);
const enElEvento = (mas: object = {}) => ({ v: 2, names: GENTE, round, signature, prize: "Un auto 0 km", ganadores: [GANA], ...mas });
const titulo = (): string => $("verdict-title").textContent ?? "", detalle = (): string => $("verdict-detail").textContent ?? "";
const verIgual = (): HTMLButtonElement | null => document.getElementById("v-ver-igual") as HTMLButtonElement | null;
const quien = (): (string | null)[] => [...document.querySelectorAll(".winner-name")].map((x) => x.textContent);
const rotulo = (): string => document.querySelector(".rep-arriba .st-repeticion")?.textContent ?? "";
const enMarcha = () => vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1), espera);
function coronar(): void {
  seSabe = true;
  $("race-canvas").dataset.corona = "1";
}
const equis = (): void => (document.querySelector(".rep-x") as HTMLElement).click();
/** Deja pasar todo lo que la página tenía por hacer. */
const respirar = (ms = 400) => new Promise((r) => deVerdad(r, ms));

it("con esta lista y este número sale Persona 7, y la lista no es la del ejemplo", () => {
  expect(salen(GENTE).map((i) => GENTE[i])).toEqual([GANA]);
  expect(salen(SAMPLE)).toHaveLength(1);
});

describe("Comprobar un sorteo que no quedó guardado", () => {
  it.each(["nueva", "antes"] as const)("dice primero que no se puede comprobar, no arranca ningún show y no nombra a nadie en ningún lado (cara %s)", async (cara) => {
    await abrir("verificar.html", await suelto({ show: "1:race.0", sealedAt: roundTime(round) - 60 }), GANA, "", cara);
    await vi.waitFor(() => expect(verIgual()).not.toBeNull(), espera);
    expect([titulo(), $("verdict").className]).toEqual(["Este sorteo no se puede comprobar", "verdict partial"]);
    expect(detalle()).toBe("Este enlace dice que es del 16 de septiembre de 2026. No quedó guardado, así que pudo armarlo cualquiera. Un sorteo que se puede comprobar guarda la lista primero.");
    expect($("verdict-kicker").textContent).toBe("Sin guardar");
    expect(verIgual()!.textContent).toBe("Ver igual");
    await respirar();
    // Ni la lista, ni lo técnico, ni el lector de pantalla, ni el título.
    expect([antes, quien(), motor.pixi.mock.calls.length, document.getElementById("s-telon")]).toEqual([[], [], 0, null]);
    expect(loDice()).not.toMatch(/Persona \d/);
  });

  it("lo primero que se lee ya es eso, sin esperar a que se compruebe nada", async () => {
    motor.firma.mockImplementation(() => new Promise(() => undefined));
    await abrir("verificar.html", await suelto());
    await vi.waitFor(() => expect(titulo()).toBe("Este sorteo no se puede comprobar"), espera);
    await vi.waitFor(() => expect($("s-anuncio").textContent).toContain("Este sorteo no se puede comprobar"), espera);
    expect([verIgual(), antes]).toEqual([null, []]);
  });

  it("la fecha es la de su número, y no la que trae escrita el enlace", async () => {
    await abrir("verificar.html", await suelto({ sealedAt: roundTime(round) + 90 * 86_400 }));
    await vi.waitFor(() => expect(detalle()).toContain("16 de septiembre de 2026"), espera);
  });

  it("uno con un número de después del corte no es de acá: sin nombres, sin la lista y sin Ver igual", async () => {
    await abrir("verificar.html", await suelto({ round: DESPUES, show: "1:race.0" }));
    await respirar();
    expect([titulo(), detalle()]).toEqual(["Este sorteo no se puede comprobar", "Tinkazo guarda la lista antes de cada sorteo, y esta no está guardada. Pedile el enlace de nuevo a quien te lo mandó."]);
    expect([verIgual(), motor.pixi.mock.calls.length, antes, quien()]).toEqual([null, 0, [], []]);
    expect(loDice()).not.toMatch(/Persona \d/);
    // Queda qué tocar: pegar el enlace que le manden.
    await vi.waitFor(() => expect($("s-pegar-otro").hidden).toBe(false), espera);
  });

  it("Ver igual larga el mismo show, con el aviso puesto en el primer cuadro y en el último, y queda con quien ganó y en lo que se manda", async () => {
    await abrir("verificar.html", await suelto({ show: "1:race.0" }));
    await vi.waitFor(() => expect(verIgual()).not.toBeNull(), espera);
    const alArrancar: string[] = [], juega = motor.pixi.getMockImplementation()!;
    motor.pixi.mockImplementation((...a: unknown[]) => (alArrancar.push(rotulo()), juega(...a)));
    conSuLista = true;
    verIgual()!.click();
    // Antes de que el show llegue ya lo dice el telón.
    expect(document.querySelector("#s-telon .s-que-es")?.textContent).toBe("No se puede comprobar");
    await enMarcha();
    expect(motor.pixi.mock.calls[0]?.[0]).toBe("race");
    expect([alArrancar, antes, verIgual()]).toEqual([["No se puede comprobar"], [], null]);
    // En chico lo sigue diciendo la página.
    equis();
    expect([titulo(), document.querySelector(".verdict > .s-que-es")?.textContent]).toEqual(["El show sigue", "No se puede comprobar"]);
    ($("v-volver") as HTMLButtonElement).click();
    coronar();
    expect(rotulo()).toBe("No se puede comprobar");
    equis();
    await vi.waitFor(() => expect(quien()).toEqual([GANA]), espera);
    expect([titulo(), $("verdict").className]).toEqual(["Este sorteo no se puede comprobar", "verdict partial"]);
    expect($("v-winners").querySelector(".sin-sello")?.textContent).toBe("No se puede comprobar");
    // No se ofrece comprobarlo ni su video, y quien lo manda de nuevo manda también eso.
    expect(document.querySelector("[data-ver-video]")).toBeNull();
    $("btn-compartir").click();
    expect(motor.pantalla.mock.calls[0]?.[0]).toMatchObject({ sinSello: true, ganadores: [GANA] });
  });

  it("si la persona cambia de idioma, el aviso y su tecla también", async () => {
    await abrir("verificar.html", await suelto());
    await vi.waitFor(() => expect(verIgual()).not.toBeNull(), espera);
    (await import("./idioma")).setLang("en");
    expect([titulo(), verIgual()!.textContent]).toEqual(["This draw can't be checked", "Watch anyway"]);
    expect(detalle()).toBe("This link says it is from September 16, 2026. It was not saved, so anyone could have made it. A draw that can be checked saves its list first.");
  });

  it.each<[string, object, () => void]>([
    ["la prueba de su número no vale", {}, () => void motor.firma.mockResolvedValue(false)],
    ["su lista llegó deformada", { names: GENTE.map((n, i) => (i === 2 ? `${n} ` : n)) }, () => undefined],
  ])("si además no cuadra porque %s, lo dice, y tampoco nombra a quien salió", async (_, mas, preparar) => {
    preparar();
    conSuLista = true;
    await abrir("verificar.html", await suelto(mas));
    await vi.waitFor(() => expect($("verdict").className).toBe("verdict bad"), espera);
    await respirar();
    expect([verIgual(), quien(), antes]).toEqual([null, [], []]);
  });

  it("con una red, un contrato y un número inventados tampoco: en rojo, ninguna marca dice que el resultado da bien ni nombra a nadie", async () => {
    conSuLista = true;
    await abrir("verificar.html", await suelto({ net: "mainnet", contract: `C${"A".repeat(55)}`, id: "7" }));
    await vi.waitFor(() => expect($("verdict").className).toBe("verdict bad"), espera);
    await respirar();
    const suya = [...document.querySelectorAll("#checks > .check")].find((c) => c.querySelector("b")?.textContent === EN_ES.vCheckWinner);
    expect([suya?.classList.contains("pending"), suya?.classList.contains("ok")]).toEqual([true, false]);
    expect([$("s-p3").dataset.estado, $("s-p3").querySelector("b")?.textContent]).toEqual(["pending", EN_ES.sP3Mal]);
    expect([quien(), antes]).toEqual([[], []]);
  });

  it("la lista de ejemplo del sitio corre su show, y dice todo el tiempo que es un ejemplo", async () => {
    const [gana] = salen(SAMPLE).map((i) => SAMPLE[i]!) as [string];
    await abrir("verificar.html", await suelto({ names: SAMPLE, show: "1:race.0" }), "nadie en particular");
    await enMarcha();
    expect([rotulo(), verIgual()]).toEqual(["Es un ejemplo", null]);
    coronar();
    equis();
    await vi.waitFor(() => expect(quien()).toEqual([gana]), espera);
    expect([titulo(), $("verdict-kicker").textContent, $("verdict").className]).toEqual(["Era un ejemplo. Quien salió no vale.", "Ejemplo", "verdict partial"]);
  });
});

describe("la página de un evento con un sorteo que no quedó guardado", () => {
  const tarjeta = (i = 0): HTMLElement => document.querySelectorAll<HTMLElement>(".ev-sorteo")[i]!;
  it.each(["nueva", "antes"] as const)("la tarjeta lo dice, sin nombrar a nadie ni ofrecer un show, y el titular también (cara %s)", async (cara) => {
    await abrir("evento.html", await delEvento(enElEvento({ show: "1:race.0", sealedAt: roundTime(round) })), GANA, "", cara);
    await vi.waitFor(() => expect($("ev-veredicto").className).toBe("verdict partial"), espera);
    await respirar();
    expect([$("ev-veredicto-t").textContent, $("ev-kicker").textContent]).toEqual(["Hay sorteos que no quedaron guardados", "Sin guardar"]);
    expect(tarjeta().querySelector(".ev-gana")?.textContent).toBe("No quedó guardado. No se puede comprobar.");
    expect([antes, motor.pixi.mock.calls.length, document.querySelectorAll("[data-ver], [data-repeticion]").length, $("ev-seguir").hidden]).toEqual([[], 0, 0, true]);
    expect(loDice()).not.toMatch(/Persona \d|Sellado el/);
    // Su comprobante queda a mano: ahí se puede ver igual.
    expect(tarjeta().querySelectorAll("a[href*='/verificar']")).toHaveLength(1);
  });

  it("quien ya lo vio en este aparato tampoco lo lee en la tarjeta", async () => {
    const { anotarQueVioElShow, claveDelShow } = await import("./shows-vistos");
    anotarQueVioElShow(claveDelShow({ ronda: round, huella: huella(GENTE), k: 1 }));
    await abrir("evento.html", await delEvento(enElEvento()));
    await vi.waitFor(() => expect($("ev-veredicto").className).toBe("verdict partial"), espera);
    await respirar();
    expect([antes, tarjeta().querySelector(".ev-gana")?.textContent]).toEqual([[], "No quedó guardado. No se puede comprobar."]);
  });

  it("lo que escribió quien armó el enlace no dice que ganó alguien: ni el título de la pestaña, ni el de la tarjeta, ni el mensaje sin decir cuántos van sin guardar", async () => {
    const DICE = "Ganó Ana Pérez", mandado: string[] = [];
    vi.stubGlobal("open", (url: string) => (mandado.push(decodeURIComponent(url.replaceAll("+", " "))), { closed: false }));
    await abrir("evento.html", await encodeEvento(DICE, [enElEvento({ prize: DICE }), enElEvento({ names: SAMPLE, ganadores: salen(SAMPLE).map((i) => SAMPLE[i]!), prize: "Una bici" })] as never));
    await vi.waitFor(() => expect($("ev-veredicto").className).toBe("verdict partial"), espera);
    await respirar();
    expect(document.title).toBe("Tinkazo");
    expect([tarjeta().querySelector("h2")?.textContent, tarjeta().textContent?.includes(DICE)]).toEqual([expect.stringMatching(/Sorteo sin premio$/), false]);
    // El ejemplo no es un sorteo sin guardar: se lee como siempre.
    expect(tarjeta(1).querySelector("h2")?.textContent).toMatch(/Una bici$/);
    $("ev-compartir").click();
    await vi.waitFor(() => expect(mandado).toHaveLength(1), espera);
    expect(mandado[0]).toContain(`Mirá cómo salió. ${DICE}, 1 sin guardar: http`);
  });

  it("el ejemplo del sitio sigue con su show y su rótulo", async () => {
    const [gana] = salen(SAMPLE).map((i) => SAMPLE[i]!) as [string];
    await abrir("evento.html", await delEvento(enElEvento({ names: SAMPLE, ganadores: [gana], show: "1:race.0" })), gana);
    await enMarcha();
    expect([rotulo(), antes]).toEqual(["Es un ejemplo", []]);
    coronar();
    equis();
    await vi.waitFor(() => expect(tarjeta().querySelector(".ev-gana b")?.textContent).toBe(gana), espera);
    expect($("ev-veredicto-t").textContent).toBe("Es un ejemplo: no se guarda");
  });
});

describe("la misma lista cerrada en las dos redes", () => {
  const ORGANIZA = `G${"A".repeat(55)}`, OTRA = `G${"B".repeat(55)}`, vigente = (red: "testnet" | "mainnet") => contratosOficiales(red).find((c) => c.vigente)!;
  const sello = (mas: object = {}) => ({ id: "4", organizer: ORGANIZA, listHash: huella(GENTE), count: GENTE.length, numWinners: 1, round, sealedAt: roundTime(round) - 60, meta: "Un libro", prize: "Un libro", drawn: true, ...mas });
  const registro = (red: "testnet" | "mainnet") => ({ wasm: vigente(red).wasmSha256, siguiente: 5, sello: sello(), resultado: { raffleId: "4", round, signature, randomness: bytesToHex(randomnessOf(signature)), winners: salen(GENTE), drawnAt: roundTime(round) } });
  /** En la otra red, con esa lista: uno de antes, de otra cuenta y con un premio que no se copia, y uno de después. */
  const DE_ANTES = sello({ id: "90", organizer: OTRA, sealedAt: roundTime(round) - 7200, prize: "PREMIO AJENO", meta: "PREMIO AJENO", drawn: true }), DE_DESPUES = sello({ id: "1", organizer: OTRA, sealedAt: roundTime(round) + 7200 });
  const guardado = (red: "testnet" | "mainnet", mas: object = {}) => ({ net: red, contract: vigente(red).contractId, id: "4", ...mas });
  const ahora = () => vi.spyOn(Date, "now").mockReturnValue((roundTime(round) + 3600) * 1000);
  const amarillo = "Con esta lista ya se había cerrado un sorteo en Oficial.";
  const listo = () => vi.waitFor(() => expect(document.body.dataset.sellos).toBe("mirados"), espera);

  beforeEach(() => void ahora());

  it.each([["la misma cuenta", "raffles"], ["otra cuenta", "elsewhere"]])("en Comprobar, el de Prueba lo dice antes del show y queda en amarillo, con cuándo fue y para cuántos (%s)", async (_, donde) => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(registro("testnet") as never);
    motor.otraRed.mockResolvedValue({ raffles: [], elsewhere: [], despues: [], cercanos: [], truncated: false, [donde]: [DE_ANTES, DE_DESPUES] });
    await abrir("verificar.html", await suelto({ ...guardado("testnet"), show: "1:race.0" }));
    const telon = $("s-telon");
    await vi.waitFor(() => expect(telon.querySelector("p")!.textContent).toBe(amarillo), espera);
    expect([motor.pixi.mock.calls.length, telon.querySelector(".s-que-es > span")?.textContent, telon.querySelector(".s-que-es > em")?.textContent]).toEqual([0, "Sorteo de prueba", "En Prueba cualquiera sortea gratis las veces que quiera."]);
    await enMarcha();
    expect(rotulo()).toMatch(/orteo de prueba$/);
    coronar();
    equis();
    await vi.waitFor(() => expect(quien()).toEqual([GANA]), espera);
    await listo();
    await vi.waitFor(() => expect([titulo(), $("verdict").className]).toEqual([amarillo, "verdict partial"]), espera);
    expect(detalle()).toMatch(/^Fue para 1 persona, el 16 de septiembre de 2026/);
    // Es de otra cuenta: ni su premio ni un botón.
    expect(loDice()).not.toContain("PREMIO AJENO");
    expect(document.getElementById("verdict-otros")).toBeNull();
    expect(document.querySelector(".v-de-prueba")?.textContent).toBe("En Prueba cualquiera sortea gratis las veces que quiera.");
    // Se preguntó por el contrato de Oficial, sin el número de este: los de dos redes no se comparan.
    expect(motor.otraRed.mock.calls[0]?.slice(0, 2)).toEqual([ORGANIZA, vigente("mainnet").contractId]);
    expect(motor.otraRed.mock.calls[0]?.[3]).not.toHaveProperty("id");
  });

  it("en Comprobar, el de Oficial con esa lista antes en Prueba sigue en verde, con una línea sin color", async () => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(registro("mainnet") as never);
    motor.otraRed.mockResolvedValue({ raffles: [DE_ANTES], elsewhere: [], despues: [], cercanos: [], truncated: false });
    await abrir("verificar.html", await suelto(guardado("mainnet")), GANA, "&instant=1");
    seSabe = true;
    await vi.waitFor(() => expect($("verdict").className).toBe("verdict ok"), espera);
    await vi.waitFor(() => expect([$("v-otros").textContent, $("v-otros").hidden]).toEqual(["Antes se probó esta lista en Prueba.", false]), espera);
    expect([titulo(), document.querySelector(".s-que-es, .v-de-prueba")]).toEqual([T.es.vVerdictOkChain, null]);
  });

  it("si lo de la otra red se cerró después, no dice nada", async () => {
    vi.mocked(leerRegistroConRespaldo).mockResolvedValue(registro("testnet") as never);
    motor.otraRed.mockResolvedValue({ raffles: [DE_DESPUES], elsewhere: [], despues: [], cercanos: [], truncated: false });
    await abrir("verificar.html", await suelto(guardado("testnet")), GANA, "&instant=1");
    seSabe = true;
    await listo();
    await vi.waitFor(() => expect([$("verdict").className, $("v-otros").hidden]).toEqual(["verdict ok", true]), espera);
  });

  it("si Oficial no contesta por uno de Prueba, se dice que no se pudo mirar. Si no contesta Prueba por uno de Oficial, nada", async () => {
    motor.otraRed.mockResolvedValue(null);
    for (const [red, dice] of [["testnet", "No pudimos mirar si con esta lista se hizo otro sorteo."], ["mainnet", ""]] as const) {
      vi.resetModules();
      for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
      vi.mocked(leerRegistroConRespaldo).mockResolvedValue(registro(red) as never);
      await abrir("verificar.html", await suelto(guardado(red)), GANA, "&instant=1");
      seSabe = true;
      await listo();
      await vi.waitFor(() => expect([red, $("verdict").className, $("v-otros").textContent]).toEqual([red, "verdict ok", dice]), espera);
      mira?.disconnect();
    }
  });

  /** El evento con ese sorteo, guardado en `red`, y lo que guarda cada contrato. */
  const evento = async (red: "testnet" | "mainnet", enLaOtra: object[] | null, mas: object[] = []): Promise<void> => {
    const otra = red === "testnet" ? "mainnet" : "testnet";
    motor.registros.mockResolvedValue(new Map([["4", registro(red)]]));
    motor.escanea.mockImplementation(async (contrato: string) => (contrato === vigente(otra).contractId ? enLaOtra && { todos: enLaOtra, truncated: false, leerGanadores: async () => undefined } : { todos: [sello()], truncated: false, leerGanadores: async () => undefined }));
    await abrir("evento.html", await delEvento(enElEvento(guardado(red, { show: "1:race.0" })), ...mas), GANA, "&noche=0");
  };
  const tarjeta = (): HTMLElement => document.querySelector<HTMLElement>(".ev-sorteo")!;

  it("en la página del evento, el de Prueba lo dice antes de su show, y su tarjeta y el titular quedan en amarillo", async () => {
    const avisos = new Set<string>(), ojo = new MutationObserver(() => void document.querySelectorAll(".ev-antes").forEach((a) => avisos.add(a.textContent ?? "")));
    ojo.observe(document, { subtree: true, childList: true, characterData: true });
    await evento("testnet", [DE_ANTES, DE_DESPUES]);
    await enMarcha();
    ojo.disconnect();
    expect([[...avisos], rotulo()]).toEqual([[amarillo], expect.stringMatching(/orteo de prueba$/)]);
    await vi.waitFor(() => expect($("ev-veredicto-t").textContent).toBe(T.es.evTituloSellos), espera);
    const suyo = [...tarjeta().querySelectorAll<HTMLElement>(".note[style]")].map((x) => x.textContent);
    expect(suyo).toEqual([expect.stringMatching(/^Con esta lista ya se había cerrado un sorteo en Oficial\. Fue para 1 persona, el 16 de septiembre de 2026/)]);
    expect([tarjeta().querySelector(".ev-otro"), loDice().includes("PREMIO AJENO"), $("ev-veredicto").className, antes]).toEqual([null, false, "verdict partial", []]);
  });

  it("en la página del evento, el de Oficial con esa lista antes en Prueba lo cuenta sin color, y nada lo demora", async () => {
    await evento("mainnet", [DE_ANTES]);
    await enMarcha();
    await vi.waitFor(() => expect([...tarjeta().querySelectorAll(".note:not([style])")].map((x) => x.textContent)).toContain("Antes se probó esta lista en Prueba."), espera);
    expect([$("ev-veredicto-t").textContent, document.querySelector(".ev-antes")]).not.toContain(T.es.evTituloSellos);
  });

  it("en la página del evento, el de Oficial no espera a Prueba: con esa red colgada, el veredicto sale igual", async () => {
    motor.registros.mockResolvedValue(new Map([["4", registro("mainnet")]]));
    motor.escanea.mockImplementation((contrato: string) => (contrato === vigente("testnet").contractId ? new Promise(() => undefined) : Promise.resolve({ todos: [sello()], truncated: false, leerGanadores: async () => undefined })));
    await abrir("evento.html", await delEvento(enElEvento(guardado("mainnet"))), GANA, "&noche=0");
    await vi.waitFor(() => expect($("ev-veredicto").className).not.toBe("verdict working"), espera);
    expect($("ev-otros").textContent).toBe("");
  });

  it("en la página del evento, el de Prueba espera a Oficial un momento, lo dice, y queda en amarillo si contesta después", async () => {
    let contesta: (x: unknown) => void = () => undefined;
    const tarda = new Promise((r) => (contesta = r));
    motor.registros.mockResolvedValue(new Map([["4", registro("testnet")]]));
    motor.escanea.mockImplementation((contrato: string) => (contrato === vigente("mainnet").contractId ? tarda : Promise.resolve({ todos: [sello()], truncated: false, leerGanadores: async () => undefined })));
    await abrir("evento.html", await delEvento(enElEvento(guardado("testnet"))), GANA, "&noche=0");
    await vi.waitFor(() => expect($("ev-veredicto").className).not.toBe("verdict working"), espera);
    expect([$("ev-veredicto-t").textContent === T.es.evTituloSellos, $("ev-otros").textContent]).toEqual([false, "No pudimos mirar si con esta lista se hizo otro sorteo."]);
    contesta({ todos: [DE_ANTES], truncated: false, leerGanadores: async () => undefined });
    await vi.waitFor(() => expect([$("ev-veredicto-t").textContent, $("ev-veredicto").className]).toEqual([T.es.evTituloSellos, "verdict partial"]), espera);
    expect($("ev-otros").textContent).not.toContain("No pudimos mirar");
  });

  it("si el de Oficial está en el mismo enlace, no hay nada escondido que avisar", async () => {
    await evento("testnet", [DE_ANTES], [enElEvento({ ...guardado("mainnet"), id: "90" })]);
    await vi.waitFor(() => expect(document.querySelectorAll(".ev-sorteo")).toHaveLength(2), espera);
    await respirar(900);
    expect(loDice()).not.toContain(amarillo);
  });
});
