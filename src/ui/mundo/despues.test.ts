// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors.json";
import { network } from "../../stellar/config";

/**
 * Después de sellar (#773), con la página de verdad: el mismo lugar en otro estado. Se recarga en cada uno y se vuelve ahí, y quién
 * ganó sale siempre de la cuenta de siempre, con la lista y el número público de `docs/vectors.json`.
 */
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
const baja = vi.hoisted(() => vi.fn());
vi.mock("../../games/engine", async (orig) => ({ ...(await orig<typeof import("../../games/engine")>()), preloadGame: baja }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const { list: LISTA, list_hash: HUELLA, quicknet } = vectores;
/** Quiénes ganan con tres premios: el 1.º, el 2.º y el 3.º. Salen al revés, el mayor al final. */
const [PRIMERO, SEGUNDO, TERCERO] = [4, 11, 3].map((i) => LISTA[i] as string);
const PREMIOS = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";
const CLAVE = "tinkazo.mundo.noche";

const sello = (mas: object = {}): object => ({ names: LISTA, listHash: HUELLA, ts: 1, at: "-", prize: PREMIOS, round: quicknet.round, numWinners: 3, sinCuenta: true, ...mas });
const guardar = (ahora: object | null, pila: object[] = []): void => sessionStorage.setItem(CLAVE, JSON.stringify({ red: network.name, pila, ahora }));
const salieron = (): string[] => [...document.querySelectorAll("#mundo-salieron .mu-premio")].map((b) => [...b.querySelectorAll(".mu-n, .mu-de-que")].map((n) => n.textContent).join(": "));
const tecla = (): string => document.querySelector("#mundo-sigue .mu-sigue-t")?.textContent ?? "";
const alLado = (): string[] => [...document.querySelectorAll("#mundo-lado button")].map((b) => b.textContent ?? "");

/** El número se comprueba de verdad, y en una máquina lenta eso tarda. */
const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 30_000, interval: 20 });

const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [], soltar: Array<() => void> = [];

/** Un tope de la página, achicado: la prueba ve qué pasa al vencer sin esperarlo entero. */
function acortar(tope: number): void {
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms === tope ? 30 : ms);
    relojes.push(id);
    return id;
  });
}

/** Los juegos que se eligieron a mano. */
const elegir = vi.fn();

async function armar(): Promise<typeof import("../../state")> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Object.assign(document.body.dataset, { ficha: "momentos", mundo: "1", vista: "app", tab: "nuevo" });
  (await import("../../i18n")).setLang("es");
  const participants = await import("../participants");
  participants.bindParticipants();
  (await import("../premios")).montarPremios();
  (await import("../ganadores")).montarGanadores();
  participants.renderNames();
  const acciones = { elegir, poner: () => undefined, alSellar: () => ({ turnos: false, juego: null, premio: "" }), soltar: () => undefined };
  const ficha = await import("../ficha");
  ficha.conectarVitrina(acciones);
  ficha.iniciarFicha();
  const momentos = await import("../momentos/momentos");
  momentos.montarMomentos();
  const mundo = await import("./mundo");
  // Como en la página (`main.ts`), lo que se suma al sellar ya se pidió con el lugar. Acá se lo espera entero, sin tope: la máquina puede ir lenta.
  await (await import("./al-llegar")).bajarLoDeAlSellar();
  mundo.montarMundo(acciones);
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  return import("../../state");
}

beforeEach(() => {
  elegir.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, "", "/#sortear");
  HTMLElement.prototype.scrollTo ??= () => undefined;
  // jsdom no mueve la página ni dibuja en un lienzo.
  Element.prototype.scrollIntoView ??= () => undefined;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width") || q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  for (const f of soltar) f();
  soltar = [];
  for (const r of relojes) clearTimeout(r);
  relojes = [];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("recargar vuelve al mismo lugar", () => {
  it("con la lista sellada y el número ya nacido, invita a ver el juego y no nombra a nadie", async () => {
    guardar({ sello: sello() });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(app.frozen?.names).toEqual(LISTA);
    expect(app.drawn).toBeNull();
    // Lo que falta salir, en el orden en que sale.
    expect([...document.querySelectorAll("#mundo-salieron .mu-n")].map((n) => n.textContent)).toEqual(["Termo", "Polera", "Bici"]);
    expect(document.querySelector("#mundo-salieron .mu-salio")).toBeNull();
    expect(alLado()).toEqual([]);
  });

  it("sin cuenta, lo que decía la franja de la página se lee arriba de la tecla, hasta que se ve quién ganó", async () => {
    const nota = (): string => document.querySelector(".mu-nota")?.textContent ?? "";
    await armar();
    // Antes de sellar es de la escena y se baja con ella: pegada con la tecla tapaba cómo salen los premios en un celular chico.
    const ta = $<HTMLTextAreaElement>("ta");
    ta.value = LISTA.join("\n");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await hasta(() => expect(document.querySelector(".mu-nota")?.parentElement?.id).toBe("mundo-escena"));
    await hasta(() => expect(nota()).toBe("Estás sin cuenta. Lo que sortees no queda a tu nombre."));
    // El cupón que pide entrar la reemplaza: solo a esta, que lleva su marca (cupon-franja.css).
    expect(document.querySelector(".mu-nota")?.hasAttribute("data-sin-cuenta")).toBe(true);
    for (const f of soltar) f();
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect(nota()).toBe("");
    expect(document.querySelector(".mu-nota")?.parentElement?.id).toBe("tecla");
  });

  it("la línea que dice a dónde llega el premio está a la vista en la hoja, con su botón, y vuelve a su lugar al irse el mundo", async () => {
    await armar();
    const { decirDondeLlegaElPremio, sacarLaLineaDelPremio } = await import("../../ingreso/premio");
    decirDondeLlegaElPremio();
    const linea = $("in-premio");
    // La lista está vacía y la mesa, con su tecla, escondida: la línea va en la hoja.
    await hasta(() => expect(linea.parentElement?.parentElement?.classList.contains("mu-hoja")).toBe(true));
    expect(linea.closest("[hidden]")).toBeNull();
    expect(linea.querySelector("button")?.textContent).toBe("Elegir mi cuenta de Google");
    for (const f of soltar) f();
    await hasta(() => expect(document.querySelector("header")?.nextElementSibling).toBe(linea));
    expect(linea.className).toBe("note in-premio");
    sacarLaLineaDelPremio();
    expect($("in-premio")).toBeNull();
  });

  it("con uno ya visto, dice a quién le tocó, lo que sigue con su premio, y calla a los que faltan", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect(salieron()).toEqual([`${TERCERO}: Termo`, "Polera", "Bici"]);
    const vista = $("mundo-escena").textContent ?? "", nombres = [...document.querySelectorAll("#mundo-salieron [aria-label]")].map((b) => b.getAttribute("aria-label")).join();
    for (const falta of [PRIMERO, SEGUNDO]) expect(vista + nombres).not.toContain(falta);
  });

  it("con el show encima no se mide ni se mueve la página: quien ganó llega a su lugar cuando se cierra", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    const llegan: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) { if (this.closest("#mundo-salieron")) llegan.push(this.textContent ?? ""); });
    const grupo = $("mundo-grupo"), midio = vi.fn(() => 400);
    Object.defineProperty(grupo, "clientWidth", { configurable: true, get: midio });
    const show = document.createElement("div");
    show.className = "sala";
    document.body.append(show);
    if (app.drawn) app.drawn.revelados = 2;
    document.dispatchEvent(new Event("tinkazo:comprobante"));
    document.dispatchEvent(new Event("tinkazo:paso"));
    await hasta(() => expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, "Bici"]));
    expect([llegan.length, midio.mock.calls.length]).toEqual([0, 0]);
    show.remove();
    await hasta(() => expect(llegan).toEqual([expect.stringContaining("Polera")]));
    expect(midio).toHaveBeenCalled();
  });

  it("los celulares que miran siguen por donde iba: se les dice cuántos ya se vieron, y ninguno más", async () => {
    const dicho = async (ahora: object): Promise<string[]> => {
      guardar(ahora);
      const { app } = await armar(), { repetirLoQuePaso } = await import("../../juntos/puente"), oido: string[] = [];
      const visto = (ahora as { drawn?: { revelados: number } }).drawn?.revelados;
      await hasta(() => expect(tecla()).toBe(visto === undefined ? "Ver el juego" : visto === 1 ? "El que sigue: Polera" : "Otro sorteo"));
      repetirLoQuePaso(app.frozen, { empieza: (_s, n) => void oido.push(`empieza ${n}`), mostro: (_s, n) => void oido.push(`mostro ${n}`) });
      expect(app.drawn?.juntosDesde).toBe((ahora as { drawn?: { juntosDesde?: number } }).drawn?.juntosDesde);
      for (const f of soltar) f();
      return oido;
    };
    expect(await dicho({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } })).toEqual(["mostro 1"]);
    expect(await dicho({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3, juntosDesde: 1 } })).toEqual(["mostro 3"]);
    expect(await dicho({ sello: sello() })).toEqual([]);
  });

  it("con todos, otro sorteo, y al lado verlos y mandarlo", async () => {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]);
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar", "Comprobar"]));
  });

  it("sin sello lo dice una vez, con quien ganó a la vista, y no ofrece Comprobar", async () => {
    guardar({ sello: { ...sello(), sinSello: true, raffleId: undefined }, firma: quicknet.signature, drawn: { revelados: 3 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    if (app.frozen) { delete app.frozen.raffleId; app.frozen.sinSello = true; }
    document.dispatchEvent(new Event("tinkazo:comprobante"));
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar"]));
    expect(document.querySelector(".mu-nota")?.textContent).toBe("No quedó guardado. No se puede comprobar.");
  });

  it("Comprobar, al lado de Otro sorteo, abre el resultado para comprobarlo", async () => {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(document.getElementById("mundo-lado-comprobar")).not.toBeNull());
    const abre = vi.spyOn(window, "open").mockReturnValue(null);
    $("mundo-lado-comprobar").click();
    expect($("mundo-lado-comprobar").getAttribute("aria-label")).toBe("Comprobar, en otra pestaña");
    const { comprobanteDeAhora } = await import("../draw");
    expect(comprobanteDeAhora()).not.toBe("");
    expect(abre).toHaveBeenCalledWith(comprobanteDeAhora(), "_blank", "noopener");
    abre.mockRestore();
  });

  it("si todavía no se pudo guardar, Guardar el sorteo queda al lado para probar ya, y la tecla sigue con lo suyo", async () => {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    // Como lo deja la página cuando la red no anduvo (`alQuedarPorGuardar`).
    const lanzar = $<HTMLButtonElement>("btn-draw"), toco = vi.fn();
    lanzar.addEventListener("click", toco);
    Object.assign($("grab-estado").dataset, { grabacion: "pendiente" });
    lanzar.textContent = "Guardar el sorteo";
    lanzar.disabled = false;
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar", "Comprobar", "Guardar el sorteo"]));
    expect(tecla()).toBe("Otro sorteo");
    $("mundo-lado-guardar").click();
    expect(toco).toHaveBeenCalledTimes(1);
    // Mientras se guarda no se vuelve a ofrecer.
    lanzar.disabled = true;
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar", "Comprobar"]));
  });

  it.each(["otra-cuenta", "en-la-pagina"])("si guardarlo espera un toque (%s), la tecla es Compartir, como en la página, y Otro sorteo baja al lado", async (como) => {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const comparte = vi.fn();
    $("btn-proof").addEventListener("click", comparte);
    // Con otra cuenta el botón de guardar queda apagado: la línea de arriba dice qué hacer.
    $<HTMLButtonElement>("btn-draw").disabled = true;
    $("grab-estado").dataset.grabacion = como;
    $("mundo-lado-mandar").focus();
    await hasta(() => expect(tecla()).toBe("Compartir"));
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Comprobar", "Otro sorteo"]));
    // Mandar subió a la tecla, y el foco con él.
    expect(document.activeElement?.id).toBe("mundo-sigue");
    $("mundo-sigue").click();
    expect(comparte).toHaveBeenCalledTimes(1);
    $("grab-estado").dataset.grabacion = "guardado";
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar", "Comprobar"]));
  });

  it("en el sorteo de una campaña la tecla también es Compartir", async () => {
    vi.doMock("../sorteo-de-campana", () => ({ sorteoDeCampana: () => true }));
    try {
      guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
      await armar();
      await hasta(() => expect(tecla()).toBe("Compartir"));
      await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Comprobar", "Otro sorteo"]));
    } finally {
      vi.doUnmock("../sorteo-de-campana");
    }
  });

  it("si la tecla que se tocó pasa a decir Otro sorteo, el foco va a Mandar: un Enter de más no suelta este", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const lanzar = $<HTMLButtonElement>("btn-draw");
    $("grab-estado").dataset.grabacion = "aprobar";
    lanzar.textContent = "Guardar el sorteo";
    lanzar.disabled = false;
    await hasta(() => expect(tecla()).toBe("Guardar el sorteo"));
    $("mundo-sigue").focus();
    lanzar.disabled = true;
    $("grab-estado").dataset.grabacion = "guardado";
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    await hasta(() => expect(document.activeElement?.id).toBe("mundo-lado-mandar"));
  });

  it("si lo grabado no coincide, el lugar no festeja a nadie", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    const { app } = await armar();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-gano")).toBe(true));
    if (app.drawn) app.drawn.noCoincide = true;
    document.dispatchEvent(new Event("tinkazo:comprobante"));
    await hasta(() => expect(document.body.hasAttribute("data-mundo-gano")).toBe(false));
  });

  it("si la firma del número no es la suya, no se nombra a nadie", async () => {
    guardar({ sello: sello({ round: quicknet.round + 1 }), firma: quicknet.signature, drawn: { revelados: 3 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(app.drawn).toBeNull();
    expect(document.querySelector("#mundo-salieron .mu-salio")).toBeNull();
  });

  /** Comprobar el número contesta cuando la prueba dice, después del tope. */
  async function comprobarTarda(f: (contestar: (cierra: boolean) => void) => Promise<void>): Promise<void> {
    let contestar = (_: boolean): void => undefined;
    const respuesta = new Promise<boolean>((r) => (contestar = r));
    vi.doMock("../../protocol/firma", () => ({ verifyRoundAsync: () => respuesta, prepararFirma: () => undefined }));
    try {
      acortar((await import("./noche")).TOPE_DE_REPONER_MS);
      guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
      await f(contestar);
    } finally {
      vi.doUnmock("../../protocol/firma");
    }
  }
  const anotado = (): { firma?: string; drawn?: { revelados?: number } } => (JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}") as { ahora?: object }).ahora ?? {};

  it("si comprobar el número tarda, se puede seguir, se dice, y lo ya visto no se borra: vuelve solo al terminar", () => comprobarTarda(async (contestar) => {
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect($<HTMLButtonElement>("mundo-sigue").disabled).toBe(false);
    // Hasta que cierre no se nombra a nadie, y recargar otra vez no lo pierde.
    expect(app.drawn).toBeNull();
    expect(document.querySelector("#mundo-salieron .mu-salio")).toBeNull();
    expect(document.querySelector(".mu-nota")?.textContent).toBe("Ya salió. Lo estamos comprobando.");
    expect($("sig-aviso").textContent).toBe("Ya salió. Lo estamos comprobando.");
    expect([anotado().firma, anotado().drawn?.revelados]).toEqual([quicknet.signature, 3]);
    contestar(true);
    await hasta(() => expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    expect(document.querySelector(".mu-nota")?.textContent).toBe("");
    expect(tecla()).toBe("Otro sorteo");
  }));

  it("si al final el número no cierra, se suelta: queda la lista sellada, y se sortea como siempre", () => comprobarTarda(async (contestar) => {
    const { app } = await armar();
    await hasta(() => expect(document.querySelector(".mu-nota")?.textContent).toBe("Ya salió. Lo estamos comprobando."));
    contestar(false);
    // Vuelve a decir lo de antes de sortear: acá se sigue sin cuenta.
    await hasta(() => expect(document.querySelector(".mu-nota")?.textContent).toBe("Estás sin cuenta. Lo que sortees no queda a tu nombre."));
    expect(tecla()).toBe("Ver el juego");
    expect(app.drawn).toBeNull();
    await hasta(() => expect(anotado().firma).toBeUndefined());
  }));

  it("lo que falta salir se ve y se oye, y no es un botón: no lleva a ningún lado", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect([...document.querySelectorAll("#mundo-salieron button")].map((b) => b.classList.contains("mu-salio"))).toEqual([true]);
    const faltan = [...document.querySelectorAll("#mundo-salieron .mu-premio:not(.mu-salio)")];
    expect(faltan.map((f) => [f.getAttribute("role"), f.getAttribute("aria-label"), f.hasAttribute("tabindex")])).toEqual([["img", "Polera todavía no salió", false], ["img", "Bici todavía no salió", false]]);
  });

  it("con más premios de los que entran se van los más viejos: se ve a quien acaba de ganar", async () => {
    const names = Array.from({ length: 40 }, (_, i) => `Persona ${i + 1}`), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 35, prize: "Termo" }), firma: quicknet.signature, drawn: { revelados: 35 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    expect(salieron()).toEqual((app.drawn?.winners ?? []).slice(5).map((i) => `${names[i]}: Termo`));
  });

  it("lo guardado que no se entiende deja la herramienta como recién abierta", async () => {
    sessionStorage.setItem(CLAVE, "{roto");
    const { app } = await armar();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
    expect(app.frozen).toBeNull();
  });
});

describe("el juego elegido, al recargar", () => {
  const otraVez = async (): Promise<typeof import("../../state")> => {
    for (const f of soltar) f();
    return armar();
  };
  const anotado = (): string => (JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}") as { ahora?: { juego?: string } }).ahora?.juego ?? "";
  const elDe = async (premio: string): Promise<string> => (await import("../juego-por-premio")).juegoDelPremio(premio, { quedan: LISTA.length - 1, todos: LISTA.length, premios: 3 });

  it("con la lista sellada sale con el que se eligió, y un premio con el suyo lo conserva", async () => {
    guardar({ sello: sello(), juego: "sapo" });
    let { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(app.game).toBe("sapo");
    (await import("../juego-por-premio")).ponerJuegoDelPremio("Termo", "wheel");
    ({ app } = await otraVez());
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    // El Termo sale primero, con su juego. Los demás, con el de todos.
    expect([app.game, await elDe("Polera")]).toEqual(["wheel", "sapo"]);
  });

  it("a mitad de la noche los premios que faltan siguen con el que se cambió en la carta, y lo ya visto con el suyo", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1, juego: "trompo" }, juego: "sapo" });
    let { app } = await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect([app.game, await elDe("Polera")]).toEqual(["trompo", "sapo"]);
    (await import("../juego-por-premio")).elegirDesdeEste("Polera", "pinata");
    // Queda anotado en el momento, sin que haga falta tocar otra cosa.
    await hasta(() => expect(anotado()).toBe("pinata"));
    ({ app } = await otraVez());
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect([app.game, await elDe("Polera"), await elDe("Bici")]).toEqual(["trompo", "pinata", "pinata"]);
  });

  it("si lo anotado no es un juego que se ofrezca, va el de siempre", async () => {
    guardar({ sello: sello(), juego: "rockets" });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(app.game).not.toBe("rockets");
  });
});

describe("cambiar el juego del premio que sigue (#854)", () => {
  it("entre un premio y otro el lugar muestra el juego del que viene, y Cambiar juego lo cambia sin repetir el que ya salió", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1, juego: "trompo" }, juego: "sapo" });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    const cambiar = $<HTMLButtonElement>("mundo-cambiar-juego"), foto = (): string => new URL((cambiar.querySelector("img") as HTMLImageElement).src).pathname;
    expect([cambiar.hidden, cambiar.disabled, foto()]).toEqual([false, false, "/juegos/carta/sapo.webp"]);
    cambiar.click();
    const ruleta = document.querySelector<HTMLElement>('#mundo-juegos .mu-carta[data-juego="wheel"]');
    baja.mockClear();
    ruleta?.click();
    // Baja con el toque: Siguiente no lo espera con la sala mirando.
    expect(baja).toHaveBeenCalledWith("wheel", LISTA.length, 3);
    await hasta(() => expect(foto()).toBe("/juegos/carta/wheel.webp"));
    const { elQueSigue } = await import("../el-que-sigue"), { juegoDelPremio } = await import("../juego-por-premio"), sigue = elQueSigue();
    expect(sigue?.premio).toBe("Polera");
    expect(sigue && juegoDelPremio(sigue.premio, sigue.gente)).toBe("wheel");
    // No se vuelve a mostrar nada, y el que ya salió sigue siendo con el suyo.
    expect(elegir).not.toHaveBeenCalled();
    expect([app.game, app.drawn?.revelados]).toEqual(["trompo", 1]);
  });

  it("Otro juego vuelve a mostrar el que ya salió con el que se elija, y el del que viene queda como estaba", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1, juego: "trompo" }, juego: "sapo" });
    const { app } = await armar(), carta = (g: string) => document.querySelector<HTMLElement>(`#mundo-juegos .mu-carta[data-juego="${g}"]`);
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    const repite = vi.fn(), { elQueSigue, juegoDelQueSigue } = await import("../el-que-sigue");
    (await import("../freeze")).alElegirDespuesDelResultado(repite);
    (await import("../draw")).elegirOtroJuegoParaVer();
    expect($("mundo-juegos").hasAttribute("open")).toBe(true);
    // El de ahora es el que se vio, y no el que viene.
    expect(document.querySelector<HTMLElement>("#mundo-juegos [aria-current]")?.dataset.juego).toBe("trompo");
    carta("wheel")?.click();
    expect(repite).toHaveBeenCalledWith("wheel");
    expect([$("mundo-juegos").hasAttribute("open"), elQueSigue()?.premio, juegoDelQueSigue()]).toEqual([false, "Polera", "sapo"]);
    // Y al revés: abierta y cerrada así, Cambiar juego sigue siendo para el que viene.
    (await import("../draw")).elegirOtroJuegoParaVer();
    document.querySelector<HTMLElement>("#mundo-juegos .mu-cerrar")?.click();
    await hasta(() => expect($("mundo-juegos").hasAttribute("open")).toBe(false));
    $("mundo-cambiar-juego").click();
    expect(document.querySelector<HTMLElement>("#mundo-juegos [aria-current]")?.dataset.juego).toBe("sapo");
    carta("wheel")?.click();
    expect([repite.mock.calls.length, juegoDelQueSigue(), app.drawn?.revelados]).toEqual([1, "wheel", 1]);
  });

  it("si para el último premio queda una sola persona, gana sin jugar: no se ofrece cambiar un juego que nadie va a ver", async () => {
    const tres = LISTA.slice(0, 3), [{ listHash }, { bytesToHex }] = await Promise.all([import("../../protocol/canonical"), import("../../protocol/quicknet")]);
    const con = (revelados: number): void => guardar({ sello: sello({ names: tres, listHash: bytesToHex(listHash(tres)) }), firma: quicknet.signature, drawn: { revelados, juego: "trompo" }, juego: "sapo" });
    const mira = (): boolean[] => [$("mundo-cambiar-juego").hidden === true, $("mundo-juego").getAttribute("aria-disabled") === "true"];
    con(1);
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    expect(mira()).toEqual([false, false]);
    for (const f of soltar) f();
    con(2);
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Bici"));
    expect(mira()).toEqual([true, true]);
    $("mundo-juego").click();
    expect($("mundo-juegos").hasAttribute("open")).toBe(false);
    // Otro juego es para lo que ya salió: abre igual, y al cerrar el teclado queda en el nombre.
    const repite = vi.fn();
    (await import("../freeze")).alElegirDespuesDelResultado(repite);
    (await import("../draw")).elegirOtroJuegoParaVer();
    expect($("mundo-juegos").hasAttribute("open")).toBe(true);
    document.querySelector<HTMLElement>('#mundo-juegos .mu-carta[data-juego="wheel"]')?.click();
    expect(repite).toHaveBeenCalledWith("wheel");
    expect(document.activeElement?.id).toBe("mundo-juego");
  });

  it("con todos a la vista no queda juego por cambiar", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    expect($("mundo-cambiar-juego").hidden).toBe(true);
  });
});

describe("volver a sortear desde otra página del sitio", () => {
  /** Cómo se llegó: el tipo de carga que dice el navegador y la página de donde se vino. */
  const llegar = (type: string, de: string): void => {
    const reloj = performance;
    vi.stubGlobal("performance", { now: () => reloj.now(), timeOrigin: reloj.timeOrigin, getEntriesByType: (que: string) => (que === "navigation" ? [{ type }] : []) });
    vi.spyOn(document, "referrer", "get").mockReturnValue(de);
  };
  const TERMINADO = { sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } };
  const PRECIOS = new URL("/precios.html", location.href).href;

  it("con el sorteo ya terminado la mesa está limpia, y no vuelve en la próxima carga", async () => {
    llegar("navigate", PRECIOS);
    guardar(TERMINADO);
    const { app } = await armar();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
    expect([app.frozen, app.drawn, sessionStorage.getItem(CLAVE)]).toEqual([null, null, null]);
  });

  it.each([
    ["al recargar", "reload", PRECIOS, TERMINADO, "Otro sorteo"],
    ["al volver atrás", "back_forward", PRECIOS, TERMINADO, "Otro sorteo"],
    ["al volver de entrar con Google", "navigate", "https://accounts.example.org/", TERMINADO, "Otro sorteo"],
    ["si todavía no se guardó", "navigate", PRECIOS, { ...TERMINADO, sello: sello({ raffleId: "7" }) }, "Guardar el sorteo"],
  ])("%s, el sorteo terminado sigue ahí", async (_, tipo, de, noche, dice) => {
    llegar(tipo, de);
    guardar(noche);
    await armar();
    await hasta(() => expect(tecla()).toBe(dice));
  });

  it("con premios por salir vuelve siempre: nadie pierde la noche por mirar los precios", async () => {
    llegar("navigate", PRECIOS);
    guardar({ ...TERMINADO, drawn: { revelados: 2 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Bici"));
  });
});

describe("alguien no estaba", () => {
  it("queda a la vista quién ganó los otros premios, y quien no estaba puede volver con su resultado de antes", async () => {
    guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }]);
    const { app } = await armar();
    await hasta(() => expect(salieron()).toEqual([`${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    expect(alLado()).toEqual([`Volvió ${TERCERO}`]);
    $("mundo-volver").click();
    await hasta(() => expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    expect(app.drawn?.winners).toEqual([4, 11, 3]);
    expect(tecla()).toBe("Otro sorteo");
  });

  it("si se cambió la lista o el premio, volver pregunta antes: eso se pierde", async () => {
    guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }]);
    const { app } = await armar();
    await hasta(() => expect(alLado()).toEqual([`Volvió ${TERCERO}`]));
    (await import("../participants")).setList("Uno\nDos\nTres");
    $("mundo-volver").click();
    expect(document.querySelector("#mundo-lado .ausente-q")?.textContent).toBe(`¿Volvió ${TERCERO}? Vuelve el sorteo de antes y se pierde lo que cambiaste.`);
    expect(app.frozen).toBeNull();
    // Dos toques seguidos no pierden nada: el foco queda en Cancelar, y cancelar deja todo como estaba.
    expect(document.activeElement?.textContent).toBe("Cancelar");
    (document.activeElement as HTMLElement).click();
    expect(document.activeElement?.id).toBe("mundo-volver");
    expect($<HTMLTextAreaElement>("ta").value).toContain("Dos");
    $("mundo-volver").click();
    $("mundo-volver-si").click();
    await hasta(() => expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    expect(app.drawn?.winners).toEqual([4, 11, 3]);
  });

  it("con el foco en un botón sin id, volver a pintar los botones de al lado no apaga el lugar", async () => {
    guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }]);
    await armar();
    await hasta(() => expect(alLado()).toEqual([`Volvió ${TERCERO}`]));
    (await import("../participants")).setList("Uno\nDos\nTres");
    $("mundo-volver").click();
    expect([document.activeElement?.textContent, document.activeElement?.id]).toEqual(["Cancelar", ""]);
    // El navegador no acepta buscar "#" solo, y jsdom sí. Ahí se caía el lugar entero y aparecía la página de antes.
    const buscar = Element.prototype.querySelector, avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const comoElNavegador = vi.spyOn(Element.prototype, "querySelector").mockImplementation(function (this: Element, q: string) {
      if (q === "#") throw new SyntaxError("'#' is not a valid selector.");
      return buscar.call(this, q);
    });
    const { setLang } = await import("../../i18n");
    try {
      setLang("en");
      await hasta(() => expect($("mundo-volver").textContent).toContain("back"));
      expect(avisos).not.toHaveBeenCalled();
      expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
      expect(document.activeElement?.id).toBe("mundo-volver");
    } finally {
      comoElNavegador.mockRestore();
      avisos.mockRestore();
      setLang("es");
    }
  });

  it("con un solo premio, No está pregunta en el mismo lugar antes de sortearlo de nuevo", async () => {
    guardar({ sello: sello({ numWinners: 1, prize: "Termo" }), firma: quicknet.signature, drawn: {} });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    document.querySelector<HTMLElement>("#mundo-salieron .mu-salio")?.click();
    expect($("mundo-persona").textContent).toContain(PRIMERO);
    const caja = document.querySelector<HTMLElement>("#mundo-persona .mu-ausente");
    caja?.querySelector("button")?.click();
    expect(app.drawn).not.toBeNull();
    expect(caja?.querySelector(".ausente-q")?.textContent).toBe(`¿No está ${PRIMERO}? Se sortea de nuevo: Termo.`);
    // Dos toques seguidos no sortean nada: el foco queda en Cancelar, y cancelar vuelve al botón.
    expect(document.activeElement?.textContent).toBe("Cancelar");
    (document.activeElement as HTMLElement).click();
    expect(document.activeElement?.id).toBe("mundo-no-esta");
    $("mundo-no-esta").click();
    $("mundo-no-esta-si").click();
    await hasta(() => expect(app.drawn).toBeNull());
    await hasta(() => expect(alLado()).toEqual([`Volvió ${PRIMERO}`]));
    expect($<HTMLInputElement>("prize").value).toBe("Termo");
  });

  it("en el celular la nota dice que no está y que se sortea de nuevo, y no que es otro sorteo (#744)", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    guardar({ sello: sello({ numWinners: 1, prize: "Termo" }), firma: quicknet.signature, drawn: {} });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    (await import("../draw")).newDraw("ausente", 0);
    await hasta(() => expect(document.querySelector(".mu-nota")?.textContent).toBe("Quien ganó no estaba. Se sortea de nuevo."));
  });
});

describe("otro premio, con quienes quedan", () => {
  it("dice que quienes ya ganaron salieron, también en el celular, donde la lista no está a la vista", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    const { app } = await armar(), nota = (): string => document.querySelector(".mu-nota")?.textContent ?? "";
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    expect(nota()).toBe("");
    const toca = vi.fn();
    $("btn-again-sin").addEventListener("click", toca, { once: true });
    $("mundo-sigue").click();
    expect(toca).toHaveBeenCalledOnce();
    (await import("../draw")).newDraw("sinGanadores");
    expect(app.frozen).toBeNull();
    await hasta(() => expect(nota()).toBe("Es otro sorteo, sin quienes ya ganaron"));
    // Devolver a la lista está también al lado de la tecla: en Tu gente, cerrada, no la ve nadie.
    await hasta(() => expect($("mundo-lado").textContent).toBe("Devolver a la lista"));
    const devuelve = vi.fn();
    $("btn-devolver").addEventListener("click", devuelve, { once: true });
    $("mundo-lado-devolver").click();
    expect(devuelve).toHaveBeenCalledOnce();
    // Quien usa lector sabe a quiénes devuelve antes de tocarlo.
    const oye = (): string | null => $("mundo-lado-devolver").getAttribute("aria-label");
    expect(oye()).toMatch(/^Devolver a la lista: /);
    expect(oye()).toBe($("btn-devolver").getAttribute("aria-label"));
    for (const quien of [PRIMERO, SEGUNDO, TERCERO]) expect(oye()).toContain(quien);
    // Desde el toque de Sellar hasta que la lista queda cerrada, el de la página está apagado: acá no queda un botón que no hace nada.
    const { cerrarLista } = await import("../participants");
    cerrarLista(true);
    await hasta(() => expect(document.getElementById("mundo-lado-devolver")).toBeNull());
    // No se selló: vuelve.
    cerrarLista(false);
    await hasta(() => expect(document.getElementById("mundo-lado-devolver")).not.toBeNull());
    // Con otra lista ya no vale.
    (await import("../participants")).setList("Uno\nDos\nTres");
    await hasta(() => expect(nota()).not.toContain("sin quienes ya ganaron"));
    await hasta(() => expect(document.getElementById("mundo-lado-devolver")).toBeNull());
  });
});

describe("cuando no quedan dos para el que sigue (#854)", () => {
  it("en el celular, la nota y Devolver a la lista quedan a la vista, arriba de la tecla que trae a la gente", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const draw = await import("../draw"), ta = $<HTMLTextAreaElement>("ta");
    draw.newDraw("otraLista");
    ta.value = `${LISTA[0]}\n`;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    // La mesa se va, y con ella la tecla de sortear.
    await hasta(() => expect($("tecla").closest("[hidden]")).not.toBeNull());
    await hasta(() => expect($("mundo-lado-devolver").closest("[hidden]")).toBeNull());
    const nota = document.querySelector(".mu-nota") as HTMLElement;
    expect([nota.textContent, nota.closest("[hidden]")]).toEqual(["Es otro sorteo, sin quienes ya ganaron", null]);
    // Acostado o con el zoom al doble no entra todo: se va el dibujo de quien queda, y no la vuelta atrás.
    const { cascada } = await import("../ventanas/cascada-prueba"), publico = document.querySelector(".mu-publico") as HTMLElement;
    const conAlto = (alto: number): string | null => cascada(["src/ui/mundo/mundo.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], { ancho: 683, alto })(publico, "display");
    expect([conAlto(384), conAlto(785)]).toEqual(["none", null]);
    expect($("mundo-lado").compareDocumentPosition($("mundo-traer")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Con la gente de vuelta, la tecla de sortear también vuelve, y la nota con ella.
    draw.devolverALaLista();
    expect(ta.value).toContain(PRIMERO);
    await hasta(() => expect($("tecla").closest("[hidden]")).toBeNull());
    // Siguen en la escena, que se baja con el dedo: abajo queda pegada solo la tecla.
    expect([nota.parentElement?.id, $("mundo-lado").parentElement?.id]).toEqual(["mundo-escena", "mundo-escena"]);
    expect(document.getElementById("mundo-lado-devolver")).toBeNull();
  });
});

describe("repetir el sorteo con la misma gente (#854)", () => {
  const campos = (): string[] => [$<HTMLInputElement>("prize").value, ...[...document.querySelectorAll<HTMLInputElement>("input[data-lugar]")].map((i) => i.value)];
  /** Ya salieron los tres, y se tocó Otro sorteo. */
  async function otroSorteo(): Promise<typeof import("../draw")> {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const draw = await import("../draw");
    draw.newDraw("sinGanadores");
    // Los de antes no pasan solos al sorteo que sigue.
    expect(campos().join("")).toBe("");
    return draw;
  }

  it("Devolver a la lista trae a la gente y también los premios, cada uno en su lugar", async () => {
    const { devolverALaLista } = await otroSorteo();
    devolverALaLista();
    expect($<HTMLTextAreaElement>("ta").value.trim().split("\n")).toEqual(LISTA);
    expect($<HTMLInputElement>("nw").value).toBe("3");
    expect(campos()).toEqual(["Bici", "Polera", "Termo"]);
    expect((await import("../premios")).premioActual()).toBe(PREMIOS);
  });

  it("si quien organiza ya escribió otro premio, manda el suyo", async () => {
    const { devolverALaLista } = await otroSorteo();
    (await import("../premios")).ponerPremio("Una torta");
    devolverALaLista();
    expect(campos().filter(Boolean)).toEqual(["Una torta"]);
  });
});

describe("un premio largo en un cartel angosto", () => {
  it("lleva el nombre entero y cuánto ocupa en dos renglones, sin partir palabras: acostado se lee entero al costado", async () => {
    const { enDosPartes } = await import("./piezas"), renglon = (x: string): number => Number(enDosPartes("mu-n", x).style.getPropertyValue("--renglon"));
    expect([renglon("Bicicleta"), renglon("Cena para dos"), renglon("  una canasta navideña ")]).toEqual([9.25, 8, 11]);
    // En mayúsculas ocupa más.
    expect(renglon("CANASTA NAVIDEÑA")).toBe(10);
    const vale = "Vale de compra en la librería por 100 Bs";
    expect(enDosPartes("mu-n", vale).dataset.entero).toBe(vale);
    expect(renglon(vale)).toBe(20.25);
  });

  it("lo que se corta es el medio: cuatro vales que solo cambian al final no se leen iguales", async () => {
    const { enDosPartes } = await import("./piezas"), deQue = (premio: string, angosto: boolean): HTMLElement => enDosPartes("mu-de-que", premio, angosto);
    const partes = (premio: string, angosto = true): (string | null)[] => [...deQue(premio, angosto).children].map((x) => x.textContent);
    for (const n of [100, 50, 20]) {
      const premio = `Vale de compra en el supermercado de la esquina por ${n} Bs`;
      expect(partes(premio)[1]).toBe(`por ${n} Bs`);
      // Los puntos van escritos: así entran en su renglón y no se salen del cartel.
      expect(partes(premio)[0]).toBe("Vale de compra en el…");
      // La letra se achica por la palabra más larga de las que se ven: supermercado queda en el medio.
      expect(deQue(premio, true).style.getPropertyValue("--largo")).toBe("6");
    }
    // Si lo de adelante es corto va entero: ahí no falta nada.
    expect(partes("Vale de compra por 1000 Bs")).toEqual(["Vale de compra", "por 1000 Bs"]);
    expect(partes("Entrada para la función de la tarde sector A")[1]).toBe("sector A");
    expect(deQue("Vale para el supermercado", true).style.getPropertyValue("--largo")).toBe("12");
    // Uno corto, uno sin espacios o un cartel ancho van como siempre.
    for (const x of [partes("Entrada doble al cine"), partes("x".repeat(60)), partes("Vale de compra en el supermercado por 50 Bs", false)]) expect(x).toEqual([]);
  });
});

describe("un nombre largo", () => {
  it("en la tarima va el primer nombre y el primer apellido, con lo que mide su palabra más larga, y entero para el lector", async () => {
    const names = LISTA.map((n, i) => (i === 4 ? "Maximiliano Villarroel Condori" : n)), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: names.length - 1, prize: "Termo" }), firma: quicknet.signature, drawn: { revelados: names.length - 1 } });
    await armar();
    await hasta(() => expect(document.querySelectorAll("#mundo-salieron .mu-salio").length).toBeGreaterThan(10));
    const suyo = [...document.querySelectorAll<HTMLElement>("#mundo-salieron .mu-salio")].find((b) => b.textContent?.includes("Maximiliano")), nombre = suyo?.querySelector<HTMLElement>(".mu-n");
    expect(nombre?.textContent).toBe("Maximiliano Villarroel");
    expect(suyo?.getAttribute("aria-label")).toContain("Maximiliano Villarroel Condori");
    expect(Number(nombre?.style.getPropertyValue("--largo"))).toBe(11);
  });

  it("quien ganó antes de un reemplazo ya no está en la lista y sigue con su nombre corto", async () => {
    // Los de antes, con dos apellidos, y la lista de ahora ya sin ellos.
    const antes = LISTA.map((n) => `${n} Condori`), ahora = ["Ana Rojas", "Beto Mamani", "Nora Vega"];
    const { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    const conLista = (names: string[], mas: object = {}): object => sello({ names, listHash: bytesToHex(listHash(names)), ...mas });
    guardar({ sello: conLista(ahora, { numWinners: 1, prize: "Termo" }), firma: quicknet.signature, drawn: { revelados: 1 } }, [{ sello: conLista(antes), firma: quicknet.signature, drawn: { revelados: 3 }, falto: antes[3], lugar: 2, enlace: "" }]);
    await armar();
    await hasta(() => expect(document.querySelectorAll("#mundo-salieron .mu-salio").length).toBeGreaterThan(2));
    const nombres = [...document.querySelectorAll("#mundo-salieron .mu-salio .mu-n")].map((n) => n.textContent ?? "");
    expect(nombres.filter((n) => n.includes("Condori"))).toEqual([]);
  });
});

describe("lo que no se puede decir", () => {
  it("en un Amigo secreto el orden es el reparto: no se ve en ninguna parte", async () => {
    const names = LISTA.slice(0, 5), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 5, prize: "Amigo secreto" }), firma: quicknet.signature, drawn: {} });
    await armar();
    await hasta(() => expect(tecla()).toBe("Mandar a cada quien"));
    expect(document.querySelectorAll("#mundo-salieron button")).toHaveLength(0);
  });
});

describe("un orden de turnos", () => {
  it("se puede ver de nuevo: ahí nadie tiene su ventana", async () => {
    guardar({ sello: sello({ raffleId: "7", numWinners: LISTA.length, prize: "Turnos" }), firma: quicknet.signature, drawn: { guardado: true } });
    await armar();
    await hasta(() => expect(alLado()).toEqual(["Ver el orden", "Mandar", "Comprobar", "Verlo de nuevo"]));
    const toco = vi.fn();
    $("btn-replay").addEventListener("click", toco);
    $("mundo-lado-denuevo").click();
    expect(toco).toHaveBeenCalledTimes(1);
  });
});

describe("alguien volvió con el reemplazo ya sorteado", () => {
  /** El Termo se sorteó de nuevo sin quien no estaba, y ya salió. */
  async function conElReemplazo(): Promise<typeof import("../../state")> {
    const names = LISTA.filter((n) => n !== TERCERO), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar(
      { sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 1, prize: "Termo", ts: 2 }), firma: quicknet.signature, drawn: {} },
      [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }],
    );
    const estado = await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    document.querySelector<HTMLElement>("#mundo-salieron .mu-salio:last-child")?.click();
    return estado;
  }

  it("Volvió pregunta antes, nombra a quien se queda sin el premio, y se puede cancelar", async () => {
    const { app } = await conElReemplazo(), tiene = document.querySelector(".mu-quien-n")?.textContent ?? "-";
    $("mundo-volvio").click();
    expect(document.querySelector("#mundo-persona .ausente-q")?.textContent).toBe(`¿Volvió ${TERCERO}? ${tiene} se queda sin el premio.`);
    expect(app.frozen?.ts).toBe(2);
    // Dos toques seguidos no sacan a nadie: el foco queda en Cancelar.
    expect(document.activeElement?.textContent).toBe("Cancelar");
    (document.activeElement as HTMLElement).click();
    expect(document.activeElement?.id).toBe("mundo-volvio");
    $("mundo-volvio").click();
    $("mundo-volvio-si").click();
    await hasta(() => expect(salieron()).toEqual([`${TERCERO}: Termo`, `${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    expect(app.frozen?.ts).toBe(1);
  });

  it("con premios del reemplazo por salir todavía no se ofrece: ese toque no haría nada", async () => {
    const names = LISTA.filter((n) => n !== TERCERO), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar(
      { sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 2, prize: "Termo", ts: 2 }), firma: quicknet.signature, drawn: { revelados: 1 } },
      [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }],
    );
    const { app } = await armar(), elUltimo = (): void => [...document.querySelectorAll<HTMLElement>("#mundo-salieron .mu-salio")].at(-1)?.click();
    await hasta(() => expect(tecla()).toBe("El que sigue: Termo"));
    elUltimo();
    expect($("mundo-persona").hasAttribute("open")).toBe(true);
    expect(document.getElementById("mundo-volvio")).toBeNull();
    document.querySelector<HTMLElement>("#mundo-persona .mu-cerrar")?.click();
    // Con todos a la vista, sí.
    if (app.drawn) app.drawn.revelados = 2;
    document.dispatchEvent(new Event("tinkazo:show"));
    await hasta(() => expect(document.querySelectorAll("#mundo-salieron .mu-salio")).toHaveLength(4));
    elUltimo();
    expect(document.getElementById("mundo-volvio")).not.toBeNull();
  });

  it("con un premio que se paga desde acá no se ofrece: el mismo premio se pagaría dos veces", async () => {
    await conElReemplazo();
    expect(document.getElementById("mundo-volvio")).not.toBeNull();
    $("pagos-box").innerHTML = '<ol><li><span class="gan-est pagado">Pagado</span></li></ol>';
    $("pagos-box").style.display = "block";
    await hasta(() => expect(document.getElementById("mundo-volvio")).toBeNull());
  });
});

describe("quien ganó no está y faltan premios", () => {
  const abrirPersona = (cual = 0): void => document.querySelectorAll<HTMLElement>("#mundo-salieron .mu-salio")[cual]?.click();
  const nota = (): string => document.querySelector("#mundo-persona .mu-quien-e")?.textContent ?? "";
  const arriba = (): string => document.querySelector(".mu-nota")?.textContent ?? "";
  const cartel = (): string => document.querySelector("#mundo-salieron .mu-falta")?.textContent ?? "";

  it("se marca en el momento con un toque, el premio que sigue sigue siendo la principal, y otro toque la vuelve a poner (#744)", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    // Como en `main.ts`.
    $("winner-cards").addEventListener("click", (await import("../draw")).alTocarGanadores);
    abrirPersona();
    expect([nota(), $("mundo-no-esta").textContent, cartel()]).toEqual(["Se manda cuando salgan todos", "No está", ""]);
    $("mundo-no-esta").click();
    expect([nota(), $("mundo-no-esta").textContent]).toEqual(["No está. Al final se sortea de nuevo: Termo", "Volvió"]);
    expect(document.activeElement?.id).toBe("mundo-no-esta");
    await hasta(() => expect([cartel(), arriba()]).toEqual(["No está", "Al final se sortea de nuevo: Termo"]));
    expect(document.querySelector("#mundo-salieron .mu-salio")?.getAttribute("aria-label")).toBe(`No está. Termo, ${TERCERO}. Ver a quién le tocó`);
    expect([tecla(), app.drawn?.winners]).toEqual(["El que sigue: Polera", [4, 11, 3]]);
    $("mundo-no-esta").click();
    await hasta(() => expect([cartel(), arriba()]).toEqual(["", ""]));
  });

  it("al recargar se acuerda, y al final la tecla sortea de nuevo los premios que faltan, juntos (#744)", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const { marcarQuienNoEsta } = await import("../quien-no-esta");
    marcarQuienNoEsta(2);
    marcarQuienNoEsta(0);
    await hasta(() => expect([tecla(), arriba()]).toEqual(["Sortear de nuevo 2 premios", ""]));
    for (const f of soltar) f();
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Sortear de nuevo 2 premios"));
    expect(app.drawn?.ausentes).toEqual([2, 0]);
    // La página de verdad conecta este botón en `main.ts`.
    (await import("../draw")).siguientePremio();
    // Uno solo, por más que falten varias: apilados tapaban los premios en el celular.
    await hasta(() => expect(alLado()).toEqual(["Volvió alguien"]));
    expect(salieron()).toEqual([`${SEGUNDO}: Polera`]);
    expect([$<HTMLInputElement>("nw").value, $<HTMLInputElement>("prize").value, document.querySelector<HTMLInputElement>('input[data-lugar="2"]')?.value]).toEqual(["2", "Bici", "Termo"]);
    expect($("again-note").textContent).toBe(`${PRIMERO} y ${TERCERO} no están: sus 2 premios se sortean de nuevo entre las ${LISTA.length - 3} personas que quedan.`);
    // Aparece una: vuelve el resultado, y queda por sortear solo el premio de la otra.
    $("mundo-volver").click();
    const ventana = $("mundo-quien-volvio"), nombres = [...ventana.querySelectorAll<HTMLElement>(".mu-azulejos button")];
    expect([ventana.hasAttribute("open"), ventana.querySelector("h2")?.textContent, nombres.map((b) => b.textContent)]).toEqual([true, "¿Quién volvió?", [PRIMERO, TERCERO]]);
    expect(document.activeElement).toBe(nombres[0]);
    nombres[0]?.click();
    await hasta(() => expect(tecla()).toBe("Sortear de nuevo: Termo"));
    expect(ventana.hasAttribute("open")).toBe(false);
    expect(app.drawn?.winners).toEqual([4, 11, 3]);
  });

  it("con varias que no estaban, si se cambió la lista también se pregunta antes, en la misma ventana", async () => {
    guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3, ausentes: [2, 0] }, faltaron: [PRIMERO, TERCERO], enlace: "" }]);
    const { app } = await armar();
    await hasta(() => expect(alLado()).toEqual(["Volvió alguien"]));
    (await import("../participants")).setList("Uno\nDos\nTres");
    $("mundo-volver").click();
    $("mundo-volver-1").click();
    expect(document.querySelector("#mundo-quien-volvio .ausente-q")?.textContent).toBe(`¿Volvió ${TERCERO}? Vuelve el sorteo de antes y se pierde lo que cambiaste.`);
    expect([document.activeElement?.textContent, app.frozen]).toEqual(["Cancelar", null]);
    $("mundo-volver-1-si").click();
    await hasta(() => expect(tecla()).toBe("Sortear de nuevo: Bici"));
  });

  it("al recargar con el reemplazo por sellar se sigue diciendo por qué se sortea de nuevo, en el celular y en la compu, hasta que la lista es otra (#744)", async () => {
    for (const compu of [false, true]) {
      vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion") || (compu && q.includes("min-width")), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
      guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3, ausentes: [2] }, faltaron: [TERCERO], enlace: "" }]);
      sessionStorage.setItem(CLAVE, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}"), mesa: { lista: LISTA.filter((n) => ![PRIMERO, SEGUNDO, TERCERO].includes(n)).join("\n"), premios: [{ premio: "Termo", cuantos: 1 }] } }));
      await armar();
      await hasta(() => expect(alLado()).toContain(`Volvió ${TERCERO}`));
      await hasta(() => expect(arriba()).toBe("Quien ganó no estaba. Se sortea de nuevo."));
      // En la compu va pegado a la tecla, que tapa el final de la escena. En el celular se baja con ella.
      expect($("mundo-lado").parentElement?.id).toBe(compu ? "tecla" : "mundo-escena");
      (await import("../participants")).setList("Uno\nDos\nTres");
      await hasta(() => expect(arriba()).not.toContain("no estaba"));
      for (const f of soltar) f();
    }
  });

  it("en el celular la nota habla de varias, y si la tecla es otra cosa el botón de al lado dice que sortea de nuevo", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    const { marcarQuienNoEsta } = await import("../quien-no-esta");
    marcarQuienNoEsta(2);
    marcarQuienNoEsta(0);
    const caja = $("pagos-box");
    caja.innerHTML = '<ol><li><span class="gan-est pendiente">Pendiente</span></li></ol>';
    caja.style.display = "block";
    await hasta(() => expect([tecla(), alLado().at(-1)]).toEqual(["Pagar el premio", "Sortear de nuevo 2 premios"]));
    (await import("../draw")).siguientePremio();
    await hasta(() => expect(arriba()).toBe("No estaban. Se sortea de nuevo."));
  });

  it("con lo que falta sortear de nuevo el sorteo no está terminado: vuelve aunque se llegue de otra página (#744)", async () => {
    const { terminada } = await import("../noche-guardada");
    const ahora = { sello: { names: LISTA, numWinners: 3 }, firma: quicknet.signature, drawn: { revelados: 3 } };
    expect([terminada({ ahora }), terminada({ ahora: { ...ahora, drawn: { ...ahora.drawn, ausentes: [1] } } }), terminada({ ahora: { ...ahora, drawn: { ...ahora.drawn, ausentes: [] } } })]).toEqual([true, false, true]);
  });

  it("el reemplazo de varios dice en lugar de quién va cada uno, y ya no ofrece volver: les sacaría el premio también a los otros (#744)", async () => {
    const names = LISTA.filter((n) => n !== TERCERO && n !== PRIMERO), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar(
      { sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 2, prize: "1.er premio: Bici, 2.º premio: Termo", ts: 2 }), firma: quicknet.signature, drawn: { revelados: 2 } },
      [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3, ausentes: [2, 0] }, faltaron: [PRIMERO, TERCERO], enlace: "" }],
    );
    await armar();
    await hasta(() => expect(document.querySelectorAll("#mundo-salieron .mu-salio")).toHaveLength(3));
    const dicen: string[] = [];
    for (const k of [1, 2]) {
      abrirPersona(k);
      dicen.push(document.querySelector(".mu-quien-p")?.textContent ?? "");
      expect(document.getElementById("mundo-volvio")).toBeNull();
      document.querySelector<HTMLElement>("#mundo-persona .mu-cerrar")?.click();
    }
    expect(dicen).toEqual([`Termo, 2 de 2. En lugar de ${TERCERO}`, `Bici, 1 de 2. En lugar de ${PRIMERO}`]);
  });

  it("al recargar, el premio que ya se le había pagado a quien no estaba sigue siendo suyo, y solo el otro se sortea de nuevo", async () => {
    const { bytesToHex, randomnessOf } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical"), { select } = await import("../../protocol/select");
    // Una lista con alguien anotado dos veces, que con este número gana el primero y el tercero.
    const dobles = LISTA.flatMap((_, i) => LISTA.map((n) => LISTA.map((x, k) => (k === i ? n : x)))).filter((l) => new Set(l).size < LISTA.length);
    const salen = (l: string[]): string[] => select(randomnessOf(quicknet.signature), listHash(l), l.length, 3).map((i) => l[i] as string);
    const names = dobles.find((l) => salen(l)[0] === salen(l)[2]) as string[], [deDos = "", delMedio = ""] = salen(names);
    const foto = { sello: sello({ names, listHash: bytesToHex(listHash(names)) }), firma: quicknet.signature, drawn: { revelados: 3, ausentes: [2] }, faltaron: [deDos], enlace: "" };
    const deQuien = async (mas: object): Promise<string[]> => {
      guardar(null, [{ ...foto, ...mas }]);
      await armar();
      await hasta(() => expect(salieron().length).toBeGreaterThan(0));
      const van = salieron();
      for (const f of soltar) f();
      return van;
    };
    // Lo guardado antes de anotar los lugares se lee como siempre.
    expect([await deQuien({}), await deQuien({ lugares: [2] })]).toEqual([[`${delMedio}: Polera`], [`${delMedio}: Polera`, `${deDos}: Bici`]]);
  });

  it("al recargar, un premio ya pagado no vuelve a Sortear de nuevo, aunque la red no conteste", async () => {
    const { bytesToHex, randomnessOf } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical"), { select } = await import("../../protocol/select"), { Keypair } = await import("@stellar/stellar-sdk"), { activoDePagos } = await import("../../stellar/pagos");
    const cuentas = LISTA.map(() => Keypair.random().publicKey()), paga = Keypair.random().publicKey(), activo = activoDePagos(network.name), gana = cuentas[select(randomnessOf(quicknet.signature), listHash(cuentas), cuentas.length, 3)[0] as number] as string;
    vi.stubEnv("VITE_PAGOS", "1");
    vi.stubEnv("VITE_PAGOS_CUENTAS", paga);
    try {
      const { roundTime } = await import("../../protocol/quicknet");
      vi.stubGlobal("fetch", async (url: string | URL | Request) => {
        const de = new URL(url instanceof Request ? url.url : url, location.href);
        if (!de.pathname.startsWith("/accounts/")) throw new TypeError("sin red");
        return de.pathname.split("/")[2] !== gana ? new Response("{}", { status: 404 }) : new Response(JSON.stringify({ _embedded: { records: [{
          type: "payment", paging_token: "1", transaction_successful: true, asset_type: "credit_alphanum4", asset_code: activo.code, asset_issuer: activo.issuer, from: paga, to: gana, amount: "50.0000000",
          transaction_hash: "ab".repeat(32), created_at: new Date((roundTime(quicknet.round) + 60) * 1000).toISOString(), transaction: { successful: true, memo_type: "text", memo: "tk:premio:779:0" },
        }] } }));
      });
      guardar({ sello: sello({ names: cuentas, listHash: bytesToHex(listHash(cuentas)), raffleId: "779", sinCuenta: false }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true, ausentes: [0, 1] } });
      const porSortear = async (): Promise<number[]> => (await import("../quien-no-esta")).lugaresPorSortear();
      await armar();
      await hasta(() => expect(document.querySelector('#pagos-box [data-puesto="0"] .gan-est')?.textContent).toBe("Pagado"));
      expect(await porSortear()).toEqual([1]);
      // Queda anotado en la pestaña, sin tocar nada más.
      await hasta(() => expect(JSON.parse(sessionStorage.getItem(CLAVE) ?? "{}").ahora?.drawn?.pagos).toEqual({ 0: "pagado" }));
      for (const f of soltar) f();
      vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));
      const { app } = await armar();
      await hasta(() => expect(app.drawn).not.toBeNull());
      expect(await porSortear()).toEqual([1]);
      await hasta(() => expect(document.querySelector('#pagos-box [data-puesto="0"] .gan-est')?.textContent).toMatch(/Sin consulta/i));
      expect(await porSortear()).toEqual([1]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("si no va a quedar con quién volver a sortear, no se ofrece", async () => {
    const names = [PRIMERO, SEGUNDO, TERCERO] as string[], { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)) }), firma: quicknet.signature, drawn: { revelados: 1 } });
    await armar();
    await hasta(() => expect(tecla()).toMatch(/^El que sigue/));
    abrirPersona();
    expect([nota(), document.getElementById("mundo-no-esta")]).toEqual(["Se manda cuando salgan todos", null]);
  });
});

describe("al cerrar lo que tapaba la página", () => {
  it("con todos a la vista el foco va a Mandar, y no a la tecla: dice Otro sorteo, y un Enter de más soltaría este", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    (await import("../show/show")).montarElShow();
    await (await import("../show/varios")).bajarLoDeVarios();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    $("sec-draw").style.display = "none";
    $("mundo-lado-todos").click();
    expect(document.querySelector(".sg")).not.toBeNull();
    document.querySelector<HTMLElement>(".sg-x")?.click();
    expect(document.querySelector(".sg")).toBeNull();
    expect(document.activeElement?.id).toBe("mundo-lado-mandar");
  });

  it("con premios por salir, el foco va a la tecla: El que sigue no suelta nada", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
    const { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO } = await import("../foco-a-la-vista");
    enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
    expect(document.activeElement?.id).toBe("mundo-sigue");
  });

  it("si al sellar no se abre la espera en grande, el foco sigue en la tecla que toma el lugar de Sortear. Al recargar no se mueve", async () => {
    await armar();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
    // La hoja del mundo esconde la caja de la espera de siempre, con su botón.
    $("btn-draw").hidden = true;
    (await import("../freeze")).resumeFrozen({ names: LISTA, listHash: HUELLA, sealedAt: 1, prize: "Termo", round: quicknet.round, numWinners: 1 });
    await hasta(() => expect(document.activeElement?.id).toBe("mundo-sigue"));
    for (const f of soltar) f();
    guardar({ sello: sello() });
    await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(document.activeElement?.id).not.toBe("mundo-sigue");
  });

  it("si Compartir no se pudo abrir, se lee al lado de la tecla, y en la escena si está abierta", async () => {
    vi.doMock("../compartir", () => ({ abrirSorteo: () => { throw new TypeError("sin red"); } }));
    try {
      guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
      await armar();
      (await import("../show/show")).montarElShow();
      await (await import("../show/varios")).bajarLoDeVarios();
      await hasta(() => expect(tecla()).toBe("Otro sorteo"));
      const { T } = await import("../../i18n"), aviso = (): HTMLElement | null => document.getElementById("compartir-aviso");
      // Lo que hace `main.ts` con el botón de siempre.
      const { shareProof } = await import("../draw");
      $("btn-proof").addEventListener("click", shareProof);
      $("mundo-lado-mandar").click();
      await hasta(() => expect(aviso()?.textContent).toBe(T.es.espCompartirFallo));
      expect(aviso()?.previousElementSibling?.id).toBe("mundo-lado");
      expect(aviso()?.closest("#sec-draw")).toBeNull();
      expect(readFileSync(join(process.cwd(), "src/ui/mundo/despues.css"), "utf8")).toContain("body[data-mundo-salio] main #sec-participants #tecla#tecla > #compartir-aviso { display: block !important;");
      $("mundo-lado-todos").click();
      $("btn-proof").click();
      expect(aviso()?.textContent).toBe("");
      await hasta(() => expect(aviso()?.textContent).toBe(T.es.espCompartirFallo));
      expect(aviso()?.closest(".sg")).not.toBeNull();
      expect(document.querySelectorAll("#compartir-aviso")).toHaveLength(1);
    } finally {
      vi.doUnmock("../compartir");
    }
  });
});

describe("si la escena de quien ganó no está", () => {
  /** Con la página quieta la baja `main.ts`. Acá se dice cuándo llega, o que no llega. */
  async function sinLaEscena(montar: () => void, f: () => Promise<void>): Promise<void> {
    vi.doMock("../show/show", () => ({ montarElShow: montar }));
    vi.spyOn(console, "warn").mockReturnValue(undefined);
    try {
      await f();
    } finally {
      vi.doUnmock("../show/show");
    }
  }
  /** Lo que se le cuenta a la escena cuando llega: quién faltó y cuántos ganaron en ese sorteo. */
  async function loQueOye(app: { drawn: { winners: number[] } | null }): Promise<Array<[string | null, number]>> {
    const oyo: Array<[string | null, number]> = [];
    (await import("../show/enganche")).ponerPantallaDelShow({
      gente: () => () => true, tarjeta: () => undefined, empieza: () => undefined, termina: () => undefined, resultado: () => true, amigo: () => true,
      noEstaba: (quienes) => void oyo.push([quienes?.nombres.join(", ") ?? null, app.drawn?.winners.length ?? 0]),
    });
    return oyo;
  }
  const noBaja = (): void => { throw new TypeError("sin red"); };

  it("al llegar después de recargar sabe quién no estaba y quiénes ya habían ganado", async () => {
    guardar(null, [{ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 }, falto: TERCERO, lugar: 2, enlace: "" }]);
    const { app } = await armar();
    await hasta(() => expect(salieron()).toEqual([`${SEGUNDO}: Polera`, `${PRIMERO}: Bici`]));
    // Con el resultado de aquel sorteo a la vista, que es de donde saca a los demás. Y queda todo como estaba.
    expect(await loQueOye(app)).toEqual([[null, 0], [TERCERO, 3]]);
    expect(app.drawn).toBeNull();
  });

  it("también si alguien no estaba antes de que llegara, sin haber recargado", () => sinLaEscena(noBaja, async () => {
    const { app } = await armar(), { newDraw, retomarElResultado } = await import("../draw");
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));
    (await import("../freeze")).resumeFrozen({ names: LISTA, listHash: HUELLA, sealedAt: 1, prize: PREMIOS, round: quicknet.round, numWinners: 3 });
    retomarElResultado({ beacon: { round: quicknet.round, signature: quicknet.signature, randomness: "" }, winners: [4, 11, 3], revelados: 3 });
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    newDraw("ausente", 2);
    expect(await loQueOye(app)).toEqual([[null, 0], [TERCERO, 3]]);
  }));

  it("si el resultado sale sin ella, el foco va a Mandar y no se pierde", () => sinLaEscena(noBaja, async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    // La hoja del mundo esconde el resultado de siempre, con sus botones.
    $("sec-draw").style.display = "none";
    (document.activeElement as HTMLElement | null)?.blur();
    if (app.frozen && app.drawn) (await import("../draw")).reveal(app.frozen.names, app.drawn.winners, app.drawn.beacon, app.frozen.listHash);
    await hasta(() => expect(document.activeElement?.id).toBe("mundo-lado-mandar"));
  }));

  it("Ver a todos la vuelve a pedir y se abre en el mismo toque", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    $("mundo-lado-todos").click();
    await hasta(() => expect(document.querySelector(".sg")).not.toBeNull());
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    document.querySelector<HTMLElement>(".sg-x")?.click();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
  });

  it("si no baja, Ver a todos deja la página de siempre, entera, con el resultado a la vista", () => sinLaEscena(noBaja, async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    $("mundo-lado-todos").click();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false));
    expect(document.body.dataset.mundo).toBeUndefined();
    expect(document.querySelector('[class^="mu-"]')).toBeNull();
    for (const n of [PRIMERO, SEGUNDO, TERCERO]) expect($("winner-cards").textContent).toContain(n);
    expect(document.activeElement?.closest("#sec-draw")).not.toBeNull();
    // Recargar todavía vuelve a este sorteo. Empezado otro, que en esta página nadie anota, ya no.
    expect(sessionStorage.getItem(CLAVE)).not.toBeNull();
    (await import("../draw")).newDraw("otraLista");
    expect(sessionStorage.getItem(CLAVE)).toBeNull();
  }));

  it("en un Amigo secreto, Mandar a cada quien llega igual al Mandar de cada persona", () => sinLaEscena(noBaja, async () => {
    const names = LISTA.slice(0, 5), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 5, prize: "Amigo secreto" }), firma: quicknet.signature, drawn: {} });
    await armar();
    await hasta(() => expect(tecla()).toBe("Mandar a cada quien"));
    $("mundo-sigue").click();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false));
    expect(document.querySelectorAll("#winner-cards [data-amigo-mandar]")).toHaveLength(5);
    expect($("sec-draw").style.display).toBe("block");
  }));

  /** La escena de mentira que llega cuando la prueba dice, y si se le pidió mostrar a todos. */
  async function tarda(f: (llegar: () => void, abrio: ReturnType<typeof vi.fn>) => Promise<void>): Promise<void> {
    let llegar = (): void => undefined, ya = false;
    const abrio = vi.fn(() => true);
    const montarElShow = async (): Promise<void> => {
      (await import("../show/enganche")).ponerPantallaDelShow({ gente: () => () => true, tarjeta: () => undefined, empieza: () => undefined, termina: () => undefined, noEstaba: () => undefined, resultado: abrio, amigo: abrio });
    };
    vi.doMock("../show/show", () => new Promise((r) => {
      llegar = () => r({ montarElShow });
      if (ya) llegar();
    }));
    vi.spyOn(console, "warn").mockReturnValue(undefined);
    try {
      // Se pide un momento después del toque: puede llegar antes de que la pidan.
      await f(() => {
        ya = true;
        llegar();
      }, abrio);
    } finally {
      vi.doUnmock("../show/show");
    }
  }

  it("si tarda, el lugar sigue ahí y se abre sola en ese mismo toque", () => tarda(async (llegar, abrio) => {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    $("mundo-lado-todos").focus();
    $("mundo-lado-todos").click();
    // Lo dice el botón que se tocó, con el foco en él. La tecla sigue con lo suyo, y se puede tocar.
    await hasta(() => expect(alLado()).toEqual(["Abriendo", "Mandar", "Comprobar"]));
    expect(document.activeElement?.id).toBe("mundo-lado-todos");
    expect(tecla()).toBe("Otro sorteo");
    expect($<HTMLButtonElement>("mundo-sigue").disabled).toBe(false);
    expect($("sig-aviso").textContent).toBe("Abriendo");
    // Una red lenta no es una red cortada: se espera bastante más que lo que tarda en bajar.
    expect((await import("./despues")).TOPE_DE_LA_ESCENA_MS).toBeGreaterThanOrEqual(15_000);
    llegar();
    await hasta(() => expect(abrio).toHaveBeenCalledTimes(1));
    expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true);
    await hasta(() => expect(alLado()).toEqual(["Ver a todos", "Mandar", "Comprobar"]));
  }));

  it("en un Amigo secreto lo dice la tecla, que es lo que se tocó, y sigue prendida", () => tarda(async (llegar, abrio) => {
    const names = LISTA.slice(0, 5), { bytesToHex } = await import("../../protocol/quicknet"), { listHash } = await import("../../protocol/canonical");
    guardar({ sello: sello({ names, listHash: bytesToHex(listHash(names)), numWinners: 5, prize: "Amigo secreto" }), firma: quicknet.signature, drawn: {} });
    await armar();
    await hasta(() => expect(tecla()).toBe("Mandar a cada quien"));
    $("mundo-sigue").click();
    await hasta(() => expect(tecla()).toBe("Abriendo"));
    expect($<HTMLButtonElement>("mundo-sigue").disabled).toBe(false);
    llegar();
    await hasta(() => expect(abrio).toHaveBeenCalledTimes(1));
    await hasta(() => expect(tecla()).toBe("Mandar a cada quien"));
  }));

  it("si no llega nunca queda la página de siempre, y la escena que llega tarde no se le pone encima", () => tarda(async (llegar, abrio) => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    acortar((await import("./despues")).TOPE_DE_LA_ESCENA_MS);
    $("mundo-lado-todos").click();
    await hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(false));
    const { pantallaDelShow, precargarElShow } = await import("../show/enganche");
    document.body.dataset.mundo = "1";
    const llega = precargarElShow();
    delete document.body.dataset.mundo;
    llegar();
    await llega;
    expect(pantallaDelShow()).toBeNull();
    expect(abrio).not.toHaveBeenCalled();
  }));
});

describe("si la escena está y no bajó lo de varios ganadores", () => {
  const enGrande = (): string[] => [...document.querySelectorAll(".pantalla:not(.sg) .pantalla-nombre")].map((n) => n.textContent ?? "");
  const vivo = (): boolean => document.body.hasAttribute("data-mundo-vivo") && document.body.dataset.mundo === "1";
  /** `varios` y `pantalla`: lo que contesta la red al pedir cada parte. */
  async function conTres(varios: () => Promise<object>, f: () => Promise<void>, pantalla?: () => Promise<object>): Promise<void> {
    vi.doMock("../show/varios-juntos", varios);
    if (pantalla) vi.doMock("../pantalla", pantalla);
    vi.spyOn(console, "warn").mockReturnValue(undefined);
    try {
      guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
      await armar();
      void (await import("../show/show")).montarElShow();
      await hasta(() => expect(tecla()).toBe("Otro sorteo"));
      await f();
    } finally {
      vi.doUnmock("../show/varios-juntos");
      vi.doUnmock("../pantalla");
    }
  }
  const cortada = (): Promise<object> => Promise.reject(new Error("sin red"));

  it("Ver a todos los muestra en el resultado en grande de siempre, y el lugar no se desarma", () => conTres(cortada, async () => {
    const escena = $("mundo-escena");
    $("mundo-lado-todos").click();
    await hasta(() => expect(enGrande()).toHaveLength(3));
    for (const [i, quien] of [PRIMERO, SEGUNDO, TERCERO].entries()) expect(enGrande()[i]).toContain(quien);
    expect([vivo(), $("mundo-escena") === escena]).toEqual([true, true]);
  }));

  it("si no contesta nunca, igual: pasado el tope van en el de siempre", () => conTres(() => new Promise(() => undefined), async () => {
    acortar((await import("./despues")).TOPE_DE_LA_ESCENA_MS);
    $("mundo-lado-todos").click();
    await hasta(() => expect(enGrande()).toHaveLength(3));
    expect(vivo()).toBe(true);
  }));

  it("si tampoco baja el de siempre, el mismo botón dice que se pruebe de nuevo", () => conTres(cortada, async () => {
    $("mundo-lado-todos").click();
    await hasta(() => expect(alLado()[0]).toBe("Probar de nuevo"));
    expect([vivo(), $("sig-aviso").textContent, tecla()]).toEqual([true, "Probar de nuevo", "Otro sorteo"]);
  }, cortada));
});

describe("al recargar con premios por salir", () => {
  it("la escena de quien ganó baja igual: en esta página todavía no empezó ningún juego", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 1 } });
    const montar = vi.fn();
    vi.doMock("../show/show", () => ({ montarElShow: montar }));
    try {
      await armar();
      await hasta(() => expect(tecla()).toBe("El que sigue: Polera"));
      void (await import("../show/enganche")).precargarElShow();
      await vi.waitFor(() => expect(montar).toHaveBeenCalled(), { timeout: 4_000 });
    } finally {
      vi.doUnmock("../show/show");
    }
  });
});

describe("un sorteo que no se sabe reponer", () => {
  it("con uno del contrato nuevo a la vista, recargar no trae el de antes como si fuera el de ahora", async () => {
    guardar({ sello: sello() });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    expect(sessionStorage.getItem(CLAVE)).not.toBeNull();
    const { recordarLaNoche } = await import("./noche");
    if (app.frozen) app.frozen = { ...app.frozen, v3: {} as never };
    recordarLaNoche(false);
    expect(sessionStorage.getItem(CLAVE)).toBeNull();
  });
});

describe("desde el toque de sortear hasta el juego", () => {
  it("con cinco premios se puede correr la fila sin abrir nada, aun al repintar, y al volver se respetan los bloqueos ajenos", async () => {
    guardar({ sello: sello({ numWinners: 5, prize: `${PREMIOS}, 4.º premio: Libro, 5.º premio: Taza` }) });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    const fila = $("mundo-salieron"), marcha = await import("../sorteo-en-marcha");
    expect(salieron()).toEqual(["Taza", "Libro", "Termo", "Polera", "Bici"]);
    expect(fila.hasAttribute("inert")).toBe(false);
    const primero = fila.firstElementChild!;
    primero.setAttribute("inert", "");
    marcha.marcarEnMarcha(app.frozen as object);
    await hasta(() => expect(document.body.hasAttribute("data-mundo-sortea")).toBe(true));
    const pintadas = vi.spyOn(fila, "toggleAttribute");
    for (let i = 0; i < 2; i++) {
      pintadas.mockClear();
      document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 2 } }));
      await hasta(() => expect(pintadas).toHaveBeenCalledWith("inert", true));
      expect(fila.hasAttribute("inert")).toBe(false);
      expect(fila.querySelectorAll(":scope > .mu-premio[inert]")).toHaveLength(5);
      expect(fila.querySelector("button, .mu-salio")).toBeNull();
    }
    marcha.soltarLaMarcha(app.frozen as object);
    await hasta(() => expect(document.body.hasAttribute("data-mundo-sortea")).toBe(false));
    expect(primero.hasAttribute("inert")).toBe(true);
    expect(fila.querySelectorAll(":scope > [inert]")).toHaveLength(1);
  });

  it("si el número tarda no se cambia de juego ni se abre ninguna ventana, y al terminar vuelve", async () => {
    guardar({ sello: sello() });
    const { app } = await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
    const marcha = await import("../sorteo-en-marcha"), { crearVentana } = await import("./ventana");
    const pasar = (): void => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
    const detalles = $<HTMLButtonElement>("mundo-abrir-detalles"), nombre = $<HTMLButtonElement>("mundo-juego"), una = crearVentana("una", "detalles");
    document.body.append(una.caja);
    pasar();
    expect(elegir).toHaveBeenCalledTimes(1);
    marcha.marcarEnMarcha(app.frozen as object);
    pasar();
    una.abrir();
    expect(elegir).toHaveBeenCalledTimes(1);
    expect(una.abierta()).toBe(false);
    // Y se ve: lo que no se puede tocar está apagado.
    await hasta(() => expect(detalles.disabled).toBe(true));
    expect([nombre.disabled, $<HTMLButtonElement>("mundo-cuantas").disabled, $("mundo-salieron").hasAttribute("inert"), $("momento-lista").hasAttribute("inert"), $<HTMLButtonElement>("mesa-ficha-modo").disabled, document.body.hasAttribute("data-mundo-sortea")]).toEqual([true, true, true, true, true, true]);
    detalles.click();
    expect($("mundo-detalles").hasAttribute("open")).toBe(false);
    marcha.soltarLaMarcha(app.frozen as object);
    await hasta(() => expect(detalles.disabled).toBe(false));
    expect([$("momento-lista").hasAttribute("inert"), $<HTMLButtonElement>("mesa-ficha-modo").disabled, document.body.hasAttribute("data-mundo-sortea")]).toEqual([false, false, false]);
    detalles.click();
    expect($("mundo-detalles").hasAttribute("open")).toBe(true);
  });
});

describe("lo que se ofrece después", () => {
  async function salio(): Promise<void> {
    guardar({ sello: sello({ raffleId: "7" }), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
  }

  /** Con el modo Oficial prendido: su ventana se abre. */
  async function conOficial(f: () => Promise<void>): Promise<void> {
    vi.doMock("../../stellar/config", async (original) => ({ ...(await original<typeof import("../../stellar/config")>()), hayModoOficial: true }));
    try {
      await salio();
      (await import("../pasar-a-oficial")).ofrecerPasarAOficial(true);
      await f();
    } finally {
      vi.doUnmock("../../stellar/config");
    }
  }
  const pregunta = (): HTMLElement => $("pasar-oficial-confirma");

  it("Pasar a Oficial es la tarjeta del botón de arriba, y con el sorteo terminado pregunta ahí mismo antes de recargar", () => conOficial(async () => {
    $("mundo-abrir-detalles").click();
    expect(document.querySelector("#mundo-detalles #mundo-oficial")).toBeNull();
    document.querySelector<HTMLElement>("#mundo-detalles .mu-cerrar")?.click();
    $("mesa-ficha-modo").click();
    $("mesa-modo-ventana-oficial").click();
    expect(pregunta().hidden).toBe(false);
    expect(pregunta().closest("#mesa-modo-ventana[open]")).not.toBeNull();
    expect(document.activeElement?.id).toBe("pasar-oficial-confirma-quedar");
    $("pasar-oficial-confirma-quedar").click();
    expect(pregunta().hidden).toBe(true);
    expect(document.activeElement?.id).toBe("mesa-modo-ventana-oficial");
    // La pregunta va en el lugar de las tarjetas.
    // Queda sola con el título: lo demás de esa ventana está nombrado uno por uno en la hoja, y uno nuevo también tiene que estar.
    const seEsconden = ".momento-menu-ops, .mesa-modo-estado, .momento-menu-pie";
    expect(readFileSync(join(process.cwd(), "src/ui/mundo/despues.css"), "utf8")).toContain(`#mesa-modo-ventana:has(.pasar-confirma:not([hidden])) > :is(${seEsconden}) { display: none !important; }`);
    expect([...$("mesa-modo-ventana").children].filter((x) => !x.matches(`.momento-menu-cab, .pasar-confirma, ${seEsconden}`)).map((x) => x.outerHTML.slice(0, 80))).toEqual([]);
  }));

  it("si se toca en la escena de quien ganó, la pregunta abre la ventana del modo: en la página nadie la vería", () => conOficial(async () => {
    (await import("../show/show")).montarElShow();
    await (await import("../show/varios")).bajarLoDeVarios();
    $("mundo-lado-todos").click();
    expect($("btn-pasar-oficial").closest(".sg")).not.toBeNull();
    $("btn-pasar-oficial").click();
    expect(document.querySelector(".sg")).toBeNull();
    expect(pregunta().closest("#mesa-modo-ventana[open]")).not.toBeNull();
    expect(document.activeElement?.id).toBe("pasar-oficial-confirma-quedar");
  }));

  it("si falta pagar un premio, la tecla es Pagar el premio, abre el panel de siempre, y Otro sorteo baja al lado", async () => {
    await salio();
    expect(tecla()).toBe("Otro sorteo");
    const caja = $("pagos-box");
    caja.innerHTML = '<ol><li><span class="gan-est pendiente">Pendiente</span></li></ol>';
    caja.style.display = "block";
    await hasta(() => expect([tecla(), ...alLado()]).toEqual(["Pagar el premio", "Ver a todos", "Mandar", "Comprobar", "Otro sorteo"]));
    $("mundo-sigue").click();
    expect(caja.closest("#mundo-pagos[open]")).not.toBeNull();
    const estado = caja.querySelector("span") as HTMLElement;
    // Mientras no se sepa que está pagado, Otro sorteo no es lo que más se ve: soltaría este con el premio en el aire.
    const con = async (clase: string, dice: string[]): Promise<void> => {
      estado.className = `gan-est ${clase}`;
      const es = clase === "vencido" ? "Pagar el premio" : clase === "pagado" ? "Otro sorteo" : "Compartir";
      await hasta(() => expect([tecla(), ...alLado()]).toEqual([es, ...dice, "Ver a todos", ...(es === "Compartir" ? [] : ["Mandar"]), "Comprobar", ...(es === "Otro sorteo" ? [] : ["Otro sorteo"])]));
    };
    // Vencido también se paga desde ahí. Si no se pudo mirar, o hay un pago sin confirmar, se va a ver, sin invitar a pagar de nuevo.
    await con("sin-consulta", ["Premios pagados"]);
    await con("vencido", []);
    await con("cargando", []);
    await con("sin-consulta", ["Premios pagados"]);
    document.querySelector<HTMLElement>("#mundo-pagos .mu-cerrar")?.click();
    $("mundo-lado-verpagos").click();
    expect(caja.closest("#mundo-pagos[open]")).not.toBeNull();
    // Pagado, se sigue pudiendo mirar.
    await con("cargando", []);
    await con("pagado", ["Premios pagados"]);
    document.querySelector<HTMLElement>("#mundo-pagos .mu-cerrar")?.click();
    // Y desde la escena de quien ganó, también.
    document.dispatchEvent(new Event("tinkazo:ver-pagos"));
    expect(caja.closest("#mundo-pagos[open]")).not.toBeNull();
  });

  it("si se pagó con la ventana abierta, al cerrarla el foco va a Mandar: la tecla que la abrió ahora dice Otro sorteo (#854)", async () => {
    await salio();
    const caja = $("pagos-box");
    caja.innerHTML = '<ol><li><span class="gan-est pendiente">Pendiente</span></li></ol>';
    caja.style.display = "block";
    await hasta(() => expect(tecla()).toBe("Pagar el premio"));
    const cerrar = async (): Promise<void> => {
      document.querySelector<HTMLElement>("#mundo-pagos .mu-cerrar")?.click();
      await hasta(() => expect($("mundo-pagos").hasAttribute("open")).toBe(false));
      await Promise.resolve();
    };
    // Sin pagar, vuelve a la tecla: ese Enter solo abre los pagos otra vez.
    $("mundo-sigue").focus();
    $("mundo-sigue").click();
    await cerrar();
    expect(document.activeElement?.id).toBe("mundo-sigue");
    $("mundo-sigue").click();
    (caja.querySelector("span") as HTMLElement).className = "gan-est pagado";
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    await cerrar();
    expect(document.activeElement?.id).toBe("mundo-lado-mandar");
  });
});

describe("cada cosa donde se usa, con la lista sellada (#854)", () => {
  /** Lo que se puede tocar en ese lugar. */
  const van = (donde: string): string[] => [...document.querySelectorAll<HTMLElement>(`${donde} :is(button, a)`)].filter((b) => b.closest("[hidden]") === null).map((b) => b.id);
  const EN_TU_GENTE = ".mu-g-arriba > .mu-enlaces";
  const CUATRO = ["mundo-sonido", "mundo-idioma", "mundo-ver-como", "mundo-empresas"];
  const tocadoEnLaPagina = (id: string): (() => number) => {
    const toque = vi.fn();
    $(id).addEventListener("click", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      toque();
    }, true);
    return () => toque.mock.calls.length;
  };
  async function esperando(): Promise<void> {
    guardar({ sello: sello() });
    await armar();
    await hasta(() => expect(tecla()).toBe("Ver el juego"));
  }
  async function terminado(): Promise<void> {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
  }

  it.each([["esperando", esperando], ["terminado", terminado]] as const)("%s, Detalles tiene los mismos cuatro botones y nada más", async (_, estar) => {
    await estar();
    for (const id of ["btn-invitar", "btn-ver-en-vivo", "btn-vibrar"]) $(id).hidden = false;
    $("mundo-abrir-detalles").click();
    const cuerpo = $("mundo-detalles").querySelector(".mu-v-cuerpo") as HTMLElement;
    expect([...cuerpo.querySelectorAll<HTMLElement>("button, a, input, select")].filter((b) => b.closest("[hidden]") === null).map((b) => b.id)).toEqual(CUATRO);
  });

  it("esperando, en Tu gente están el número del sorteo, la invitación, las bases y el sello", async () => {
    await esperando();
    $("btn-sello-espera").hidden = false;
    $("btn-sello-espera").setAttribute("href", "https://example.org/sello");
    $("wait-id").style.display = "";
    $("wait-id").textContent = "Sorteo 278";
    await hasta(() => expect(van(EN_TU_GENTE)).toEqual(expect.arrayContaining(["mundo-pantalla-gente", "mundo-rules-mandar", "mundo-rules", "mundo-sello-espera"])));
    expect(document.querySelector(`${EN_TU_GENTE} .mu-numero-del-sorteo`)?.textContent).toBe("Sorteo 278");
    // El que abre otra pestaña lo dice, para el lector de pantalla. Los demás se leen como se ven.
    expect(["mundo-sello-espera", "mundo-rules"].map((id) => $(id).getAttribute("aria-label"))).toEqual(["Sello de la lista, en otra pestaña", null]);
    for (const [aca, alla] of [["mundo-rules-mandar", "btn-rules-mandar"], ["mundo-rules", "btn-rules"], ["mundo-sello-espera", "btn-sello-espera"]] as const) {
      const veces = tocadoEnLaPagina(alla);
      $(aca).click();
      expect(veces(), aca).toBe(1);
    }
    // Copiadas se lee en el botón que se tocó, que es el que se mira.
    $("btn-rules").textContent = "¡Copiado!";
    await hasta(() => expect($("mundo-rules").textContent).toBe("¡Copiado!"));
    // Lo de después, todavía no.
    for (const id of ["mundo-registro", "mundo-ver-en-vivo", "mundo-again-nueva"]) expect(van(EN_TU_GENTE), id).not.toContain(id);
  });

  it("terminado, en Tu gente quedan el QR en vivo, el registro y Cambiar lista, y las bases ya no", async () => {
    await terminado();
    // El código de ese sorteo se arma en el aparato: va siempre, por si la invitación no abre.
    $("btn-ver-en-vivo").hidden = false;
    $("btn-registro").hidden = false;
    $("btn-registro").setAttribute("href", "https://example.org/registro");
    await hasta(() => expect(van(EN_TU_GENTE)).toEqual(expect.arrayContaining(["mundo-registro", "mundo-ver-en-vivo", "mundo-again-nueva"])));
    for (const id of ["mundo-rules-mandar", "mundo-rules"]) expect(van(EN_TU_GENTE), id).not.toContain(id);
    expect($("mundo-registro").getAttribute("aria-label")).toBe("Registro del sorteo, en otra pestaña");
    const vivo = tocadoEnLaPagina("btn-ver-en-vivo"), otra = tocadoEnLaPagina("btn-again-nueva");
    $("mundo-ver-en-vivo").click();
    $("mundo-again-nueva").click();
    expect([vivo(), otra()]).toEqual([1, 1]);
  });

  it("la duración está al lado de elegir el juego hasta que sale, y los nombres grandes siempre: el show se puede volver a ver", async () => {
    const enJuegos = "#mundo-juegos .mu-enlaces";
    await esperando();
    $("mundo-juego").click();
    expect($("mundo-juegos").hasAttribute("open")).toBe(true);
    expect(van(enJuegos)).toEqual(["mundo-pace", "mundo-compartir"]);
    // La duración pasa a la que sigue, le avisa a la página y lo dice.
    const ritmo = $<HTMLSelectElement>("pace"), cambio = vi.fn(), antes = ritmo.selectedIndex, decia = $("mundo-pace").textContent;
    ritmo.addEventListener("change", cambio);
    expect(decia).toBe(`Duración: ${ritmo.selectedOptions[0]?.text}`);
    $("mundo-pace").click();
    expect([ritmo.selectedIndex, cambio.mock.calls.length]).toEqual([(antes + 1) % ritmo.options.length, 1]);
    expect($("mundo-pace").textContent).not.toBe(decia);
    const toque = tocadoEnLaPagina("btn-compartir");
    expect($("mundo-compartir").textContent).toBe("Nombres grandes: no");
    $("mundo-compartir").click();
    expect(toque()).toBe(1);
    $("btn-compartir").textContent = "Nombres grandes: sí";
    await hasta(() => expect($("mundo-compartir").textContent).toBe("Nombres grandes: sí"));
    for (const f of soltar) f();
    await terminado();
    // Con el sorteo terminado los juegos se abren igual.
    $("mundo-juego").click();
    await hasta(() => expect(van(enJuegos)).toEqual(["mundo-compartir"]));
  });

  it("Sonido abre lo que suena y lo que vibra, y con el sonido apagado la música no se ofrece", async () => {
    await terminado();
    $("btn-vibrar").hidden = false;
    $("mundo-abrir-detalles").click();
    $("mundo-sonido").click();
    expect([$("mundo-detalles").hasAttribute("open"), $("mundo-lo-que-suena").hasAttribute("open")]).toEqual([false, true]);
    await hasta(() => expect(van("#mundo-lo-que-suena .mu-azulejos")).toEqual(["mundo-sound", "mundo-music", "mundo-vibrar"]));
    for (const [aca, alla] of [["mundo-music", "btn-music"], ["mundo-vibrar", "btn-vibrar"]] as const) {
      const veces = tocadoEnLaPagina(alla);
      $(aca).click();
      expect(veces(), aca).toBe(1);
      expect($("mundo-lo-que-suena").hasAttribute("open"), aca).toBe(true);
    }
    const { toggleSound } = await import("../../sound");
    $("btn-sound").addEventListener("click", toggleSound);
    $("mundo-sound").click();
    expect(van("#mundo-lo-que-suena .mu-azulejos")).toEqual(["mundo-sound", "mundo-vibrar"]);
  });
});

describe("las bases que no se pudieron copiar (#854)", () => {
  it("en la compu el texto se desplaza en su lugar y le deja lugar a la lista, que está en un panel fijo", async () => {
    const { cascada } = await import("../ventanas/cascada-prueba");
    await armar();
    document.body.setAttribute("data-mundo-vivo", "");
    const alto = (ancho: number): string | null => cascada(["src/ui/mundo/ventanas.css", "src/ui/mundo/despues.css", "src/ui/mundo/despues-chica.css"], { ancho, alto: 650 })($("rules-text"), "max-height");
    expect([alto(412), alto(1366)]).toEqual(["40dvh", "min(24dvh, 160px)"]);
  });
});

describe("la cara de antes", () => {
  it("lo de siempre sigue en la página, con sus ids, y la hoja del mundo lo esconde", async () => {
    guardar({ sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } });
    await armar();
    await hasta(() => expect(tecla()).toBe("Otro sorteo"));
    for (const id of ["sec-frozen", "sec-draw", "btn-draw", "btn-espera", "btn-again-sin", "btn-proof", "winner-cards"]) expect(document.querySelectorAll(`#${id}`), id).toHaveLength(1);
    const hoja = readFileSync(join(process.cwd(), "src/ui/mundo/despues.css"), "utf8");
    for (const que of ["#sec-frozen", "#sec-draw", ".demo-banner", ".ensayo-banda"]) expect(hoja.split("{")[0], que).toContain(que);
  });
});
