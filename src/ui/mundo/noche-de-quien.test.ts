// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vectores from "../../../docs/vectors.json";
import { network } from "../../stellar/config";

/**
 * El sorteo que la pestaña guarda para volver a su lugar al recargar, y a quién se le muestra (#773): nunca en la página de la campaña de
 * una empresa, ni a otra cuenta que la que lo selló. Con la página de verdad. Lo simulado es quién está adentro.
 */
const h = vi.hoisted(() => ({ cuenta: null as string | null }));
vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));
vi.mock("../sin-cuenta", async (orig) => ({ ...(await orig<typeof import("../sin-cuenta")>()), sinCuentaElegido: () => true }));
vi.mock("../wallet-ui", async (orig) => ({ ...(await orig<typeof import("../wallet-ui")>()), currentSession: () => (h.cuenta ? { address: h.cuenta } : null) }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const { list: LISTA, list_hash: HUELLA, quicknet } = vectores;
const CLAVE = "tinkazo.mundo.noche";
const [ANA, BETO] = ["cuenta-de-ana", "cuenta-de-beto"];
/** Tres premios, el mayor al final. */
const sello = (mas: object = {}): object => ({ names: LISTA, listHash: HUELLA, ts: 1, at: "-", prize: "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", round: quicknet.round, numWinners: 3, raffleId: "7", ...mas });
const SELLADO = { sello: sello() };
const SIN_GUARDAR = { sello: sello(), firma: quicknet.signature, drawn: { revelados: 3 } };
const TERMINADO = { sello: sello(), firma: quicknet.signature, drawn: { revelados: 3, guardado: true } };
const guardar = (ahora: object, mas: object = {}): void => sessionStorage.setItem(CLAVE, JSON.stringify({ red: network.name, cuenta: ANA, pila: [], ahora, ...mas }));
const guardado = (): { cuenta?: string | null } | null => JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as { cuenta?: string | null } | null;
const enLaPestana = (): string => JSON.stringify({ ...sessionStorage });
const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 20_000, interval: 10 });
const vivo = (): Promise<void> => hasta(() => expect(document.body.hasAttribute("data-mundo-vivo")).toBe(true));

let soltar: Array<() => void> = [];
type Pagina = { app: typeof import("../../state").app; entra: (cuenta: string | null) => void; sale: () => Promise<void> };

/** La página recién cargada, con lo que la pestaña guarda. */
async function cargar(): Promise<Pagina> {
  for (const f of soltar) f();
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
  await (await import("./al-llegar")).bajarLoDeAlSellar();
  mundo.montarMundo(acciones);
  soltar = [() => mundo.desmontarMundo(), () => momentos.desmontarMomentos()];
  const { app } = await import("../../state"), { alSalirDeLaCuenta } = await import("../noche-guardada");
  const entra = (cuenta: string | null): void => {
    h.cuenta = cuenta;
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: cuenta }));
  };
  // Lo mismo que hace Salir en `wallet-ui.ts`, en su orden.
  const sale = async (): Promise<void> => {
    const era = h.cuenta;
    h.cuenta = null;
    alSalirDeLaCuenta(era);
    entra(null);
    await Promise.resolve();
  };
  return { app, entra, sale };
}
/** Lo que se ve de un sorteo: la lista sellada, quién ganó y lo escrito en el cuadro. */
const limpia = ({ app }: Pagina): void => {
  expect([app.frozen, app.drawn, $<HTMLTextAreaElement>("ta").value]).toEqual([null, null, ""]);
  const seVe = `${$("mundo-escena")?.textContent ?? ""}${$("winner-cards").textContent ?? ""}`;
  for (const n of LISTA) expect(seVe).not.toContain(n);
};
const puesto = ({ app }: Pagina): Promise<void> => hasta(() => expect(app.frozen?.names).toEqual(LISTA));

beforeEach(() => {
  h.cuenta = null;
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
  for (const f of soltar) f();
  soltar = [];
  delete document.documentElement.dataset.campana;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("en la página de la campaña de una empresa no vuelve el sorteo de antes", () => {
  const CAMPANA = JSON.stringify({ evento: "e1", empresa: { nombre: "Panadería Nora" } });

  it("con el panel por llegar la mesa se arma limpia, y lo de antes sigue guardado hasta que la página deja de ser de la campaña", async () => {
    guardar(SIN_GUARDAR);
    document.documentElement.dataset.campana = "";
    const p = await cargar();
    await vivo();
    limpia(p);
    // El panel llega y la marca se va: sigue siendo la página de la campaña.
    const panel = document.createElement("section");
    panel.id = "cpo-panel";
    document.body.append(panel);
    delete document.documentElement.dataset.campana;
    p.entra(ANA);
    await Promise.resolve();
    limpia(p);
    expect(guardado()?.cuenta).toBe(ANA);
    panel.remove();
    p.entra(ANA);
    await puesto(p);
    await hasta(() => expect(p.app.drawn).not.toBeNull());
  });

  it("antes de la marca lo dicen la dirección y, en Oficial, la campaña por activar", async () => {
    vi.stubEnv("VITE_CAMPANAS", "1");
    guardar(SELLADO);
    history.replaceState(null, "", "/?campana#sortear");
    limpia(await cargar());
    history.replaceState(null, "", "/#sortear");
    localStorage.setItem("tinkazo.campana.borrador", CAMPANA);
    const { esDeUnaCampana } = await import("./de-campana"), { network: red } = await import("../../stellar/config");
    expect(esDeUnaCampana()).toBe(red.name === "mainnet");
    Object.assign(red, { name: "mainnet" });
    expect(esDeUnaCampana()).toBe(true);
  });

  it("sin la bandera de las campañas la dirección no cambia nada", async () => {
    vi.stubEnv("VITE_CAMPANAS", "");
    guardar(SELLADO);
    history.replaceState(null, "", "/?campana#sortear");
    await puesto(await cargar());
  });
});

describe("un sorteo retomado desde Mis sorteos es del evento que había al sellarlo (#854)", () => {
  const EVENTOS = [{ id: "e1", nombre: "Feria", organizer: ANA, sorteos: [] }, { id: "e2", nombre: "Cena", organizer: ANA, sorteos: [] }];
  it.each([["e1", "Feria"], [undefined, ""]])("con %s en su fila lleva el nombre %s, aunque ahora haya otro", async (evento, nombre) => {
    h.cuenta = ANA;
    localStorage.setItem(`tinkazo.eventos.${network.name}`, JSON.stringify(EVENTOS));
    localStorage.setItem(`tinkazo.evento-de-ahora.${network.name}`, JSON.stringify({ ahora: { id: "e2", nombre: "Cena", cuenta: ANA, t: Date.now() } }));
    const p = await cargar();
    await vivo();
    const hist = await import("../history"), { nombreDelEvento } = await import("../../evento-ahora/cual");
    hist.remember({ organizer: ANA, listHash: HUELLA, count: LISTA.length, numWinners: 1, round: quicknet.round, sealedAt: Math.floor(Date.now() / 1000) - 60, prize: "Bici", names: LISTA, sinSello: true, ...(evento ? { evento } : {}) });
    hist.renderHistory(ANA);
    await hasta(() => expect(document.querySelector("[data-retomar-pendiente]")).not.toBeNull());
    document.querySelector<HTMLElement>("[data-retomar-pendiente]")?.click();
    await puesto(p);
    expect([p.app.frozen?.evento, nombreDelEvento(p.app.frozen), nombreDelEvento()]).toEqual([evento ?? "", nombre, "Cena"]);
  });
});

describe("cada sorteo vuelve solo a su cuenta", () => {
  it("queda anotado con qué cuenta se selló, y no con la que entra después", async () => {
    h.cuenta = ANA;
    const p = await cargar();
    await vivo();
    const { resumeFrozen } = await import("../freeze");
    resumeFrozen({ names: LISTA, listHash: HUELLA, sealedAt: 1, prize: "Bici", round: quicknet.round, numWinners: 1, id: "7" });
    document.dispatchEvent(new Event("tinkazo:sellado"));
    await hasta(() => expect(guardado()?.cuenta).toBe(ANA));
    p.entra(BETO);
    await Promise.resolve();
    expect(guardado()?.cuenta).toBe(ANA);
  });

  it("con otra cuenta adentro no se repone: lo terminado se borra y lo que falta espera a la suya", async () => {
    h.cuenta = BETO;
    guardar(TERMINADO);
    limpia(await cargar());
    expect(enLaPestana()).not.toContain(LISTA[0]);
    guardar(SIN_GUARDAR);
    const p = await cargar();
    await vivo();
    limpia(p);
    expect(guardado()).toBeNull();
    p.entra(ANA);
    await puesto(p);
    await hasta(() => expect(p.app.drawn?.winners).toEqual([4, 11, 3]));
  });

  it("al recargar vuelve enseguida, sin esperar a la cuenta, y si la que llega es otra se suelta", async () => {
    guardar(SIN_GUARDAR);
    let p = await cargar();
    await hasta(() => expect(p.app.drawn).not.toBeNull());
    p.entra(ANA);
    await Promise.resolve();
    expect(p.app.drawn).not.toBeNull();
    h.cuenta = null;
    p = await cargar();
    await hasta(() => expect(p.app.drawn).not.toBeNull());
    p.entra(BETO);
    await hasta(() => limpia(p));
    p.entra(ANA);
    await puesto(p);
  });

  it("al soltar lo que no es suyo se olvida también de a quién se iba a reemplazar: no sale en los celulares de la cuenta que sigue (#744)", async () => {
    h.cuenta = ANA;
    guardar({}, { ahora: null, pila: [{ ...TERMINADO, faltaron: [LISTA[4]], enlace: "" }] });
    const p = await cargar();
    await vivo();
    const { aQuienesSeReemplaza } = await import("../quien-no-esta");
    await hasta(() => expect(aQuienesSeReemplaza(LISTA)?.quienes).toEqual([LISTA[4]]));
    await p.sale();
    await hasta(() => expect(aQuienesSeReemplaza(LISTA)).toBeNull());
  });

  it("vuelve con el evento que tenía al sellar, también si no tenía ninguno (#854)", async () => {
    for (const evento of ["", "e1"]) {
      guardar({ sello: sello({ evento }) });
      const p = await cargar();
      await puesto(p);
      expect(p.app.frozen?.evento).toBe(evento);
    }
  });

  it("lo guardado antes de que se anotara la cuenta no se repone a nadie que haya entrado", async () => {
    h.cuenta = ANA;
    guardar(SIN_GUARDAR, { cuenta: undefined });
    const p = await cargar();
    await vivo();
    limpia(p);
  });

  it("lo que se selló sin cuenta sigue ahí al entrar con una", async () => {
    guardar({ sello: sello({ raffleId: undefined, sinCuenta: true }) }, { cuenta: null });
    const p = await cargar();
    await puesto(p);
    p.entra(ANA);
    await Promise.resolve();
    expect(p.app.frozen).not.toBeNull();
  });

  it("si se recarga a mitad de Ver el show, el sorteo vuelve sabiendo que ya estaba guardado y cuánto se vio (#955)", async () => {
    h.cuenta = ANA;
    const deAntes = { vistos: 0, grabado: { drawTx: "cd" } };
    guardar({ sello: sello({ deAntes }) });
    const p = await cargar();
    await puesto(p);
    expect(p.app.frozen?.deAntes).toEqual(deAntes);
  });

  it("lo que espera a su cuenta no pisa otra lista que ya se escribió", async () => {
    h.cuenta = BETO;
    guardar(SELLADO);
    const p = await cargar();
    await vivo();
    (await import("../participants")).setList("Nora\nBeto\nAna");
    p.entra(ANA);
    await Promise.resolve();
    expect([p.app.frozen, $<HTMLTextAreaElement>("ta").value]).toEqual([null, "Nora\nBeto\nAna"]);
  });
});

describe("a mitad de un reemplazo, con la lista escrita sin quien no estaba", () => {
  const APARTE = `${CLAVE}.${network.name}.${ANA}`;
  const guardarAparte = (): void => sessionStorage.setItem(APARTE, JSON.stringify({ red: network.name, cuenta: ANA, pila: [{ ...TERMINADO, falto: LISTA[0], lugar: 0, enlace: "" }], ahora: null }));
  it("el sorteo vuelve cuando su cuenta entra de nuevo, y con otra lista escrita sigue esperando", async () => {
    const { traerLaApartada } = await import("../noche-guardada");
    guardarAparte();
    expect(traerLaApartada(network.name, ANA, [...LISTA.slice(1), "Otra Persona"])).toBe(false);
    expect(sessionStorage.getItem(APARTE)).not.toBeNull();
    expect(traerLaApartada(network.name, BETO, LISTA.slice(1))).toBe(false);
    expect(traerLaApartada(network.name, ANA, LISTA.slice(1))).toBe(true);
    expect(sessionStorage.getItem(APARTE)).toBeNull();
    expect((guardado() as { pila?: unknown[] } | null)?.pila).toHaveLength(1);
  });
});

describe("salir y volver a entrar a mitad de un reemplazo", () => {
  const SIN_QUIEN_FALTO = LISTA.slice(1).join("\n");
  const aMitad = (): void => guardar(null as unknown as object, { pila: [{ ...TERMINADO, falto: LISTA[0], lugar: 0, enlace: "" }], mesa: { lista: SIN_QUIEN_FALTO, premios: [{ premio: "Termo", cuantos: 1 }] } });
  const escrito = async (): Promise<unknown[]> => [$<HTMLTextAreaElement>("ta").value, (await import("./premios-pagina")).leerPremios().map((p) => p.premio)];

  it("vuelven la lista del reemplazo y sus premios, sin decir que alguien tocó la lista", async () => {
    h.cuenta = ANA;
    aMitad();
    const p = await cargar();
    await hasta(async () => expect(await escrito()).toEqual([SIN_QUIEN_FALTO, ["Termo"]]));
    await p.sale();
    limpia(p);
    p.entra(ANA);
    await hasta(async () => expect(await escrito()).toEqual([SIN_QUIEN_FALTO, ["Termo"]]));
    expect((await import("./noche")).cambioDesdeQueFalto()).toBe(false);
  });

  it("con varios premios vuelven en su orden, también lo que dejó guardado una página de antes, que los anotaba al revés", async () => {
    h.cuenta = ANA;
    const deUno = (...de: string[]): object[] => de.map((premio) => ({ premio, cuantos: 1 }));
    for (const mesa of [{ premios: deUno("Termo", "Bici") }, { delMayor: deUno("Bici", "Termo") }]) {
      guardar(null as unknown as object, { pila: [{ ...TERMINADO, falto: LISTA[0], lugar: 0, enlace: "" }], mesa: { lista: SIN_QUIEN_FALTO, ...mesa } });
      await cargar();
      await hasta(async () => expect(await escrito()).toEqual([SIN_QUIEN_FALTO, ["Bici", "Termo"]]));
    }
  });

  it("y si nadie tocó nada, volver a lo que guardó la página de antes no pregunta si se pierden cambios", async () => {
    h.cuenta = ANA;
    const { semilla } = await import("../../personajes/semilla"), alReves = ["Termo", "Bici"].map((premio) => ({ premio, cuantos: 1 }));
    // Como la hacía la página de antes: la lista, y los premios en el orden en que salen.
    const quedo = semilla(JSON.stringify([LISTA.slice(1), alReves]));
    guardar(null as unknown as object, { pila: [{ ...TERMINADO, falto: LISTA[0], lugar: 0, enlace: "", quedo }], mesa: { lista: SIN_QUIEN_FALTO, premios: alReves } });
    await cargar();
    await hasta(async () => expect(await escrito()).toEqual([SIN_QUIEN_FALTO, ["Bici", "Termo"]]));
    const { cambioDesdeQueFalto } = await import("./noche");
    expect(cambioDesdeQueFalto()).toBe(false);
    (await import("../participants")).setList(`${SIN_QUIEN_FALTO}\nNora`);
    expect(cambioDesdeQueFalto()).toBe(true);
  });

  it("si ya hay otra lista escrita no se pisa", async () => {
    h.cuenta = ANA;
    aMitad();
    const p = await cargar();
    await hasta(async () => expect((await escrito())[0]).toBe(SIN_QUIEN_FALTO));
    await p.sale();
    (await import("../participants")).setList("Nora\nBeto");
    p.entra(ANA);
    await Promise.resolve();
    expect((await escrito())[0]).toBe("Nora\nBeto");
  });
});

describe("al salir de la cuenta", () => {
  it.each([["terminado", TERMINADO], ["sin guardar", SIN_GUARDAR], ["con premios por salir", { ...SIN_GUARDAR, drawn: { revelados: 1 } }], ["sellado y esperando", SELLADO]])("%s, la página queda limpia, también al recargar", async (_, noche) => {
    guardar(noche);
    let p = await cargar();
    await hasta(() => expect(p.app.drawn !== null).toBe("firma" in noche));
    p.entra(ANA);
    await p.sale();
    limpia(p);
    expect(guardado()).toBeNull();
    p = await cargar();
    await vivo();
    limpia(p);
    p.entra(BETO);
    await Promise.resolve();
    limpia(p);
  });

  it("lo que faltaba guardar vuelve cuando entra la misma cuenta, y lo terminado no", async () => {
    for (const [noche, vuelve] of [[SIN_GUARDAR, true], [TERMINADO, false]] as const) {
      guardar(noche);
      const p = await cargar();
      await hasta(() => expect(p.app.drawn).not.toBeNull());
      p.entra(ANA);
      await p.sale();
      expect(enLaPestana().includes(LISTA[0] as string)).toBe(vuelve);
      p.entra(ANA);
      if (vuelve) await hasta(() => expect(p.app.drawn?.winners).toEqual([4, 11, 3]));
      else limpia(p);
    }
  });

  it("un sorteo en marcha no se corta: se suelta al terminar", async () => {
    guardar(SELLADO);
    const p = await cargar();
    await puesto(p);
    p.entra(ANA);
    const marcha = await import("../sorteo-en-marcha"), sello = p.app.frozen as object;
    marcha.marcarEnMarcha(sello);
    await p.sale();
    expect(p.app.frozen).toBe(sello);
    marcha.soltarLaMarcha(sello);
    await hasta(() => limpia(p));
    p.entra(ANA);
    await puesto(p);
  });

  it.each([["el primero", false], ["el segundo premio", true]])("con %s en un show que sigue aparte, el show se cierra con la cuenta: no vuelve sobre la sesión que sigue, y nadie queda nombrado (#955)", async (_, yaSalioUno) => {
    guardar(yaSalioUno ? { ...SIN_GUARDAR, drawn: { revelados: 1 } } : SELLADO);
    const p = await cargar();
    await puesto(p);
    if (yaSalioUno) await hasta(() => expect(p.app.drawn?.revelados).toBe(1));
    p.entra(ANA);
    await Promise.resolve();
    // El resultado ya está puesto y el juego corre sin verse: el final de siempre escribe a quien ganó si el sorteo sigue en la página.
    if (!yaSalioUno) p.app.drawn = { beacon: { round: quicknet.round, signature: quicknet.signature, randomness: quicknet.randomness }, winners: [4, 11, 3], revelados: 1 };
    const estadio = $("stadium"), { anotarCierre } = await import("../../games/en-hora"), { APARTE } = await import("../tapa-la-sala"), final = vi.fn();
    estadio.style.display = "block";
    document.body.setAttribute(APARTE, "");
    anotarCierre(() => {
      anotarCierre(null);
      estadio.style.display = "none";
      document.body.removeAttribute(APARTE);
      final(p.app.frozen, p.app.drawn);
    });
    await p.sale();
    expect(final).toHaveBeenCalledTimes(1);
    expect(final).toHaveBeenCalledWith(null, null);
    limpia(p);
    // Vuelve a su cuenta con lo que la sala vio, y nada más.
    p.entra(ANA);
    await puesto(p);
    if (yaSalioUno) await hasta(() => expect(p.app.drawn?.revelados).toBe(1));
    else expect(p.app.drawn).toBeNull();
  });

  it("si el juego que sigue aparte todavía se arma, se cierra apenas está", async () => {
    guardar(SELLADO);
    const p = await cargar();
    await puesto(p);
    p.entra(ANA);
    const estadio = $("stadium"), { anotarCierre } = await import("../../games/en-hora"), { APARTE } = await import("../tapa-la-sala");
    estadio.style.display = "block";
    document.body.setAttribute(APARTE, "");
    await p.sale();
    expect(p.app.frozen).not.toBeNull();
    anotarCierre(() => {
      anotarCierre(null);
      estadio.style.display = "none";
      document.body.removeAttribute(APARTE);
    });
    await hasta(() => limpia(p));
  });

  it("lo que se selló sin cuenta y no terminó se queda: no tiene a dónde volver", async () => {
    guardar({ sello: sello({ raffleId: undefined, sinCuenta: true }) }, { cuenta: null });
    const p = await cargar();
    await puesto(p);
    p.entra(ANA);
    await p.sale();
    expect(p.app.frozen).not.toBeNull();
    expect(guardado()).not.toBeNull();
  });
});

describe("la sesión de Tinkazo y la cuenta del proveedor de una misma persona", () => {
  const SUJETO = "a".repeat(64), TK = `tk:${SUJETO}`;
  const DEL_PROVEEDOR = `G${"A".repeat(55)}`, DE_OTRA_PERSONA = `G${"B".repeat(55)}`;
  /** Entró con Tinkazo y siguió por la cuenta del proveedor: la sesión queda guardada, con la marca. */
  async function marcar(): Promise<void> {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { guardarSesionPropia } = await import("../../ingreso/sesion-propia");
    const proveedor = await import("../../ingreso/por-el-proveedor");
    const red = network.name === "mainnet" ? "mainnet" : "testnet", ahora = Date.now();
    expect(guardarSesionPropia(red, { sesion: "tk1.a.b", vence: ahora + 86_400_000, sujeto: SUJETO, google: ahora, acepto: ahora, nombre: "Ana", foto: "", correo: "ana@example.org" })).toBe(true);
    proveedor.anotarPorElProveedor(red);
    proveedor.anotarLaCuentaDelProveedor(red, DEL_PROVEEDOR);
  }

  it.each([["sellado con Tinkazo y abierto con la del proveedor", TK, DEL_PROVEEDOR], ["sellado con la del proveedor y abierto con Tinkazo", DEL_PROVEEDOR, TK]])("%s: el resultado sigue en la pantalla al recargar", async (_, sello_, llega) => {
    await marcar();
    h.cuenta = llega;
    guardar(SIN_GUARDAR, { cuenta: sello_ });
    let p = await cargar();
    await hasta(() => expect(p.app.drawn?.winners).toEqual([4, 11, 3]));
    // Sin la cuenta todavía al abrir, y llega después: tampoco se suelta.
    h.cuenta = null;
    p = await cargar();
    await hasta(() => expect(p.app.drawn).not.toBeNull());
    p.entra(llega);
    await Promise.resolve();
    expect(p.app.drawn).not.toBeNull();
  });

  it.each([["Tinkazo", TK, DEL_PROVEEDOR], ["la del proveedor", DEL_PROVEEDOR, TK]])("el evento que empezó con %s sigue al pasar a la otra, y con otra persona no se ve", async (_, empezo, llega) => {
    await marcar();
    localStorage.setItem(`tinkazo.evento-de-ahora.${network.name}`, JSON.stringify({ ahora: { id: "e1", nombre: "Feria", cuenta: empezo, t: Date.now() } }));
    h.cuenta = llega;
    await cargar();
    const { nombreDelEvento, laCuenta } = await import("../../evento-ahora/cual");
    // Queda a nombre de su sesión, que es la que Mis sorteos muestra desde las dos.
    expect([nombreDelEvento(), laCuenta()]).toEqual(["Feria", TK]);
    h.cuenta = DE_OTRA_PERSONA;
    expect([nombreDelEvento(), laCuenta()]).toEqual(["", DE_OTRA_PERSONA]);
  });

  it("lo que esperaba aparte también vuelve a la misma persona", async () => {
    await marcar();
    h.cuenta = DEL_PROVEEDOR;
    sessionStorage.setItem(`${CLAVE}.${network.name}.${TK}`, JSON.stringify({ red: network.name, cuenta: TK, pila: [], ahora: SIN_GUARDAR }));
    const p = await cargar();
    await hasta(() => expect(p.app.drawn?.winners).toEqual([4, 11, 3]));
  });

  it("otra persona sigue sin ver nada", async () => {
    await marcar();
    h.cuenta = DE_OTRA_PERSONA;
    guardar(SIN_GUARDAR, { cuenta: TK });
    const p = await cargar();
    await vivo();
    limpia(p);
    expect(guardado()).toBeNull();
  });
});
