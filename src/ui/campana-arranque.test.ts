// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_VENTANA, marcarVentana } from "../campana/invitada";

/**
 * El arranque de las campañas en la herramienta (`arrancar`), con la página de mentira: la pestaña que deja la ventana de
 * Google, la entrada de quien ganó, y que quien entra desde la portada se quede en la portada con la ventana del saldo.
 */

const h = vi.hoisted(() => ({
  sesion: null as { address: string } | null,
  sala: false,
  abrirSaldo: vi.fn(),
  callar: vi.fn(),
  esperarla: vi.fn(),
  permitir: vi.fn(),
  red: "mainnet" as "mainnet" | "testnet",
  montar: vi.fn(),
  avisar: vi.fn(),
  cobrar: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    network: {
      ...o.network,
      get name() {
        return h.red;
      },
    },
  };
});
vi.mock("./campana-sala", () => ({ montarPanelDeCampana: () => h.montar() }));
vi.mock("./campana-pendiente", () => ({ avisarEnPrueba: () => h.avisar() }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enPractica: () => false }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion, entrar: async () => undefined, trasLaRetoma: () => Promise.resolve() }));
vi.mock("./cobro", () => ({ cobrarElPremio: async (...a: unknown[]) => h.cobrar(...a) }));
vi.mock("./saldo", () => ({ abrirSaldo: (...a: unknown[]) => h.abrirSaldo(...a) }));
vi.mock("./cuenta-lista-flujo", () => ({
  callarPasoEnEstaCarga: () => h.callar(),
  esperarAQuienGano: () => h.esperarla(),
  nadaSeAbreSolo: () => h.sala,
  permitirPasoDelPremio: (c: string | null) => h.permitir(c),
}));

/** Deja correr lo que baja aparte (la ventana del saldo) antes de afirmar que no pasó nada. */
const dejarCorrer = (): Promise<void> => new Promise((r) => setTimeout(r, 20));
const arrancar = async (): Promise<void> => (await import("./campana-arranque")).arrancar();
const enSesion = (cuenta: string | null): void => void document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: cuenta }));

/** Las escuchas que el arranque deja en la página, para sacarlas al terminar cada prueba. */
type Escucha = [string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined];
const escuchas: Escucha[] = [];

beforeEach(() => {
  const agregar = document.addEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((tipo, f, o) => {
    if (f) escuchas.push([tipo, f, o]);
    agregar(tipo, f, o);
  });
  vi.resetModules();
  vi.stubEnv("VITE_CAMPANAS", "1");
  vi.stubEnv("VITE_RAMPA", "premios");
  h.sesion = null;
  h.sala = false;
  h.red = "mainnet";
  localStorage.clear();
  for (const f of [h.abrirSaldo, h.callar, h.esperarla, h.permitir, h.montar, h.avisar, h.cobrar]) f.mockReset();
  h.abrirSaldo.mockResolvedValue(undefined);
  sessionStorage.clear();
  document.body.innerHTML = "";
  history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [tipo, f, o] of escuchas) document.removeEventListener(tipo, f, o);
  escuchas.length = 0;
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/");
});

describe("la pestaña que deja la ventana de Google", () => {
  it("con la marca de la ventana: dice que vuelvan al sorteo, intenta cerrarse, calla el paso y no arranca el premio", async () => {
    const cerrar = vi.spyOn(window, "close").mockImplementation(() => undefined);
    marcarVentana(sessionStorage, Date.now());
    await arrancar();
    expect(document.querySelector('.campana-ventana[role="status"]')?.textContent).toBe("Listo. Volvé a la pestaña del sorteo.");
    expect(cerrar).toHaveBeenCalledTimes(1);
    expect(h.callar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(CLAVE_VENTANA)).toBeNull();
    expect(h.esperarla).not.toHaveBeenCalled();
  });

  it("con la marca de la ventana y el premio en la dirección: no pinta nada, no se cierra y suelta la marca", async () => {
    const cerrar = vi.spyOn(window, "close").mockImplementation(() => undefined);
    marcarVentana(sessionStorage, Date.now());
    history.replaceState(null, "", "/?red=oficial&premio=1");
    h.sesion = { address: "GAAA" };
    await arrancar();
    expect(document.querySelector(".campana-ventana")).toBeNull();
    expect(cerrar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CLAVE_VENTANA)).toBeNull();
    await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: "GAAA" }));
  });

  it("sin ninguna marca ni premio, no hace nada", async () => {
    await arrancar();
    expect(document.querySelector(".campana-ventana")).toBeNull();
    expect(h.callar).not.toHaveBeenCalled();
    expect(h.permitir).not.toHaveBeenCalled();
    await dejarCorrer();
    expect(h.abrirSaldo).not.toHaveBeenCalled();
  });
});

describe("la entrada de quien ganó", () => {
  beforeEach(() => history.replaceState(null, "", "/?red=oficial&premio=1&lang=es"));

  it("con la sesión abierta: limpia la dirección, deja el permiso de la cuenta y abre el saldo", async () => {
    h.sesion = { address: "GAAA" };
    await arrancar();
    expect(location.search).toBe("?red=oficial&lang=es");
    expect(h.permitir).toHaveBeenCalledWith("GAAA");
    await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: "GAAA" }));
    expect(h.abrirSaldo).toHaveBeenCalledTimes(1);
  });

  it("sin sesión: deja el permiso esperando y no abre nada; al entrar con Google abre el saldo", async () => {
    await arrancar();
    expect(h.esperarla).toHaveBeenCalledTimes(1);
    await dejarCorrer();
    expect(h.abrirSaldo).not.toHaveBeenCalled();
    enSesion("GAAA");
    expect(h.permitir).toHaveBeenCalledWith("GAAA");
    await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: "GAAA" }));
  });

  it("quien entra desde la portada se queda en la portada: la marca de ir a sortear se borra antes que lo vea la página", async () => {
    await arrancar();
    sessionStorage.setItem("tinkazo.abrir", "app");
    // Lo que hace `main.ts` al llegar la sesión, escuchando después y sin captura.
    let vistaPorLaPagina: string | null = "sin mirar";
    document.addEventListener("tinkazo:sesion", () => {
      vistaPorLaPagina = sessionStorage.getItem("tinkazo.abrir");
    });
    enSesion("GAAA");
    expect(vistaPorLaPagina).toBeNull();
  });

  it("con la sala a la vista no abre el saldo, pero deja el permiso", async () => {
    h.sala = true;
    h.sesion = { address: "GAAA" };
    await arrancar();
    await dejarCorrer();
    expect(h.abrirSaldo).not.toHaveBeenCalled();
    expect(h.permitir).toHaveBeenCalledWith("GAAA");
  });

  it("si llega otra cuenta después, el permiso se apaga", async () => {
    h.sesion = { address: "GAAA" };
    await arrancar();
    await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledTimes(1));
    enSesion("GBBB");
    expect(h.permitir).toHaveBeenLastCalledWith(null);
    expect(h.abrirSaldo).toHaveBeenCalledTimes(1);
  });

  it("con la ventana del saldo apagada en el build, no toca la dirección ni el permiso", async () => {
    vi.stubEnv("VITE_RAMPA", "");
    h.sesion = { address: "GAAA" };
    await arrancar();
    expect(location.search).toBe("?red=oficial&premio=1&lang=es");
    expect(h.permitir).not.toHaveBeenCalled();
    expect(h.esperarla).not.toHaveBeenCalled();
    await dejarCorrer();
    expect(h.abrirSaldo).not.toHaveBeenCalled();
  });

  it("con las campañas apagadas en el build, no hace nada", async () => {
    vi.stubEnv("VITE_CAMPANAS", "");
    h.sesion = { address: "GAAA" };
    await arrancar();
    expect(location.search).toBe("?red=oficial&premio=1&lang=es");
    await dejarCorrer();
    expect(h.abrirSaldo).not.toHaveBeenCalled();
  });
});

describe("la campaña por activar que dejó crear-campana.html", () => {
  const BORRADOR = JSON.stringify({ evento: "panaderia-la-estrella-x", empresa: { nombre: "Panadería La Estrella" } });

  it("con el borrador y sin ?campana, en Oficial: monta el panel y abre la herramienta", async () => {
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    const cambios: string[] = [];
    const alCambiar = (): void => void cambios.push(location.hash);
    addEventListener("hashchange", alCambiar);
    await arrancar();
    removeEventListener("hashchange", alCambiar);
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe("#sortear");
    expect(cambios).toEqual(["#sortear"]);
    expect(h.avisar).not.toHaveBeenCalled();
  });

  it("con sesión y con el borrador: la página abre la herramienta, y ahí la sección del sorteo se ve con el panel adentro", async () => {
    h.sesion = { address: "GORGANIZA" };
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    history.replaceState(null, "", "/?campana&red=oficial");
    // La vista la cambia main.ts con el fragmento: #sortear es la herramienta, la misma que abre Sortear del menú.
    const main = readFileSync("src/main.ts", "utf8");
    expect(main).toMatch(/if \(h === "#sortear" \|\| h === "#ta"\) setVista\("app", "nuevo"\);/);
    expect(main).toContain('addEventListener("hashchange", () => void porHash());');
    const html = readFileSync("index.html", "utf8");
    document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? "";
    document.body.dataset.vista = "portada";
    const porHash = (): void => {
      if (location.hash === "#sortear") document.body.dataset.vista = "app";
    };
    addEventListener("hashchange", porHash);
    await arrancar();
    removeEventListener("hashchange", porHash);
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(document.body.dataset.vista).toBe("app");
    // En la herramienta la sección del sorteo se ve (styles.css esconde .app-only solo en la portada), y el panel se monta
    // antes de #origenes, que vive en ella (montarPanelDeCampana).
    const seccion = document.getElementById("sec-participants");
    expect(seccion?.classList.contains("app-only")).toBe(true);
    expect(seccion?.contains(document.getElementById("origenes"))).toBe(true);
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain('body[data-vista="portada"] .app-only { display: none !important; }');
  });

  it("tocar Sortear en el menú (sin ?campana y con #sortear) igual la monta, sin tocar la dirección", async () => {
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    history.replaceState(null, "", "/#sortear");
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe("#sortear");
  });

  it("Mis sorteos se respeta: monta el panel sin cambiar de vista", async () => {
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    history.replaceState(null, "", "/#mis-sorteos");
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe("#mis-sorteos");
  });

  it("en Prueba no monta el panel: avisa y deja la portada como está", async () => {
    h.red = "testnet";
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    await arrancar();
    await vi.waitFor(() => expect(h.avisar).toHaveBeenCalledTimes(1));
    await dejarCorrer();
    expect(h.montar).not.toHaveBeenCalled();
    expect(location.hash).toBe("");
  });

  it("sin borrador no baja nada: ni el panel ni el aviso, y la dirección queda igual", async () => {
    await arrancar();
    await dejarCorrer();
    expect(h.montar).not.toHaveBeenCalled();
    expect(h.avisar).not.toHaveBeenCalled();
    expect(location.hash).toBe("");
    h.red = "testnet";
    await arrancar();
    await dejarCorrer();
    expect(h.montar).not.toHaveBeenCalled();
    expect(h.avisar).not.toHaveBeenCalled();
  });

  it("con ?campana y sin borrador sigue montando el panel, y abre la herramienta donde vive", async () => {
    history.replaceState(null, "", "/?campana&red=oficial");
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe("#sortear");
  });

  it("un borrador roto no cambia nada: ni la vista, ni el panel, ni el aviso", async () => {
    for (const crudo of ["basura", "{}", "null", JSON.stringify({ evento: "x" }), JSON.stringify({ empresa: { nombre: "A" } })]) {
      localStorage.setItem("tinkazo.campana.borrador", crudo);
      history.replaceState(null, "", "/");
      for (const red of ["mainnet", "testnet"] as const) {
        h.red = red;
        await arrancar();
        await dejarCorrer();
        expect(h.montar, crudo).not.toHaveBeenCalled();
        expect(h.avisar, crudo).not.toHaveBeenCalled();
        expect(location.hash, crudo).toBe("");
      }
    }
  });

  it("sin almacenamiento no pasa nada", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    await arrancar();
    await dejarCorrer();
    getItem.mockRestore();
    expect(h.montar).not.toHaveBeenCalled();
    expect(location.hash).toBe("");
  });

  it("la clave del borrador es la misma que usa borrador.ts", async () => {
    const { CLAVE_DEL_BORRADOR } = await import("../campana/borrador");
    const { CLAVE_DEL_BORRADOR_AQUI } = await import("./campana-borrador-aqui");
    expect(CLAVE_DEL_BORRADOR_AQUI).toBe(CLAVE_DEL_BORRADOR);
  });

  it("con ?campana y con sesión, sin borrador: abre la herramienta con el panel, como Sortear del menú", async () => {
    h.sesion = { address: "GORGANIZA" };
    history.replaceState(null, "", "/?campana&red=oficial");
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    expect(location.hash).toBe("#sortear");
  });

  it("con una demostración en la dirección, el borrador no se pone encima", async () => {
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    history.replaceState(null, "", "/?demo=race");
    await arrancar();
    await dejarCorrer();
    expect(h.montar).not.toHaveBeenCalled();
    expect(location.hash).toBe("");
    h.red = "testnet";
    await arrancar();
    await dejarCorrer();
    expect(h.avisar).not.toHaveBeenCalled();
  });

  it("la entrada de quien ganó no se mezcla: con el premio en la dirección no monta la campaña", async () => {
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    history.replaceState(null, "", "/?red=oficial&premio=1");
    await arrancar();
    await dejarCorrer();
    expect(h.montar).not.toHaveBeenCalled();
  });
});

describe("una campaña ya sorteada con premios sin mandar", () => {
  const HORA = 3_600_000;
  /** `primerDia`: cuánto le falta (o hace que pasó) al primer día de la campaña. */
  const recordar = (primerDia: number): void =>
    localStorage.setItem(
      "tinkazo.campana.org",
      JSON.stringify({ mainnet: { sala: { id: "AbCd1234", token: "T".repeat(22), clave: "C".repeat(22), evento: "evento-uno", red: "mainnet", servicio: "https://s.tinkazo.app", vence: Date.now() + 120 * HORA, venceSinEspera: Date.now() + primerDia }, fase: "sorteada" } }),
    );
  const linea = (): HTMLElement | null => document.getElementById("premios-sin-mandar");

  it("pasado el primer día la herramienta es la de siempre, y una línea la trae de vuelta", async () => {
    recordar(-HORA);
    await arrancar();
    await vi.waitFor(() => expect(linea()?.querySelector("button")?.textContent).toBe("Ver premios"));
    expect(h.montar).not.toHaveBeenCalled();
    expect(localStorage.getItem("tinkazo.campana.org")).toContain("AbCd1234");
  });

  it("el primer día sigue a la vista, sin la línea", async () => {
    recordar(HORA);
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    await dejarCorrer();
    expect(linea()).toBeNull();
  });

  it("quien abre la dirección del panel la ve, salvo que ya tenga otra campaña por activar", async () => {
    recordar(-HORA);
    history.replaceState(null, "", "/?campana=premios");
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    const enSuLugar = (): boolean => "mainnet" in (JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as object);
    expect(enSuLugar()).toBe(true);
    localStorage.setItem("tinkazo.campana.borrador", JSON.stringify({ evento: "otra-campana-x", empresa: { nombre: "Casa Andina" } }));
    // Pidió ver los premios: la que está por activar espera, y una línea vuelve a ella.
    await arrancar();
    expect(enSuLugar()).toBe(true);
    await vi.waitFor(() => expect(linea()?.querySelector("button")?.textContent).toBe("Volver"));
    linea()?.remove();
    history.replaceState(null, "", "/?campana=1");
    await arrancar();
    expect(enSuLugar()).toBe(false);
    expect(localStorage.getItem("tinkazo.campana.org")).toContain("AbCd1234");
    // Y con la que está por activar a la vista, la línea lleva a los premios.
    await vi.waitFor(() => expect(linea()?.querySelector("button")?.textContent).toBe("Ver premios"));
  });

  it("la que se dejó sin terminar para ir a mandar un premio vuelve sola al abrir la página", async () => {
    recordar(-HORA);
    const todo = JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as { mainnet: { sala: object } };
    const sinTerminar = { sala: { ...todo.mainnet.sala, id: "EfGh5678", evento: "evento-dos", vence: Date.now() + 20 * HORA, venceSinEspera: undefined }, fase: "abierta" };
    localStorage.setItem("tinkazo.campana.org", JSON.stringify({ ...todo, esperan: { mainnet: [sinTerminar] } }));
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    const queda = JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as { mainnet: { sala: { id: string } }; esperan: { mainnet: { sala: { id: string } }[] } };
    expect([queda.mainnet.sala.id, queda.esperan.mainnet.map((m) => m.sala.id)]).toEqual(["EfGh5678", ["AbCd1234"]]);
    await vi.waitFor(() => expect(linea()?.querySelector("button")?.textContent).toBe("Ver premios"));
  });

  it("con otra por activar no vuelve sola: la que está por activar queda a la vista y la línea lleva a la otra", async () => {
    recordar(-HORA);
    const todo = JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as { mainnet: { sala: object } };
    const sinTerminar = { sala: { ...todo.mainnet.sala, id: "EfGh5678", evento: "evento-dos", vence: Date.now() + 20 * HORA, venceSinEspera: undefined }, fase: "abierta" };
    localStorage.setItem("tinkazo.campana.org", JSON.stringify({ esperan: { mainnet: [sinTerminar] } }));
    localStorage.setItem("tinkazo.campana.borrador", JSON.stringify({ evento: "otra-campana-x", empresa: { nombre: "Casa Andina" } }));
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    const queda = JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as { mainnet?: unknown; esperan: { mainnet: { sala: { id: string } }[] } };
    expect([queda.mainnet, queda.esperan.mainnet.map((m) => m.sala.id)]).toEqual([undefined, ["EfGh5678"]]);
    await vi.waitFor(() => expect(linea()?.textContent).toBe("Tenés otra campaña sin terminar.Volver"));
  });

  it("en una demostración no se toca nada ni sale la línea", async () => {
    recordar(-HORA);
    const antes = localStorage.getItem("tinkazo.campana.org");
    history.replaceState(null, "", "/?demo=race");
    await arrancar();
    await dejarCorrer();
    expect(localStorage.getItem("tinkazo.campana.org")).toBe(antes);
    expect(linea()).toBeNull();
  });
});

describe("la marca de que el panel viene (para que el editor no se pinte antes)", () => {
  const marca = (): boolean => document.documentElement.hasAttribute("data-campana");
  afterEach(() => document.documentElement.removeAttribute("data-campana"));

  it("con ?campana queda puesta desde que arranca y se saca cuando el panel ya está montado", async () => {
    history.replaceState(null, "", "/?campana&red=oficial");
    let enElMontaje: boolean | null = null;
    h.montar.mockImplementation(() => void (enElMontaje = marca()));
    await arrancar();
    expect(marca()).toBe(true);
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    // Al montar todavía está: se saca recién después, así no hay un cuadro sin ninguna de las dos cosas.
    expect(enElMontaje).toBe(true);
    await vi.waitFor(() => expect(marca()).toBe(false));
  });

  it("si el panel no se puede montar, la marca se saca igual y el editor no queda escondido", async () => {
    history.replaceState(null, "", "/?campana&red=oficial");
    h.montar.mockImplementation(() => {
      throw new Error("no cargó");
    });
    await arrancar();
    expect(marca()).toBe(true);
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(marca()).toBe(false));
  });

  it("con la campaña recordada en esta compu también se pone", async () => {
    localStorage.setItem("tinkazo.campana.borrador", JSON.stringify({ evento: "panaderia-la-estrella-x", empresa: { nombre: "La Estrella" } }));
    await arrancar();
    expect(marca()).toBe(true);
    await vi.waitFor(() => expect(marca()).toBe(false));
  });

  it("sin campaña, o con una demostración, no se pone nunca", async () => {
    await arrancar();
    expect(marca()).toBe(false);
    history.replaceState(null, "", "/?campana&demo=race");
    await arrancar();
    expect(marca()).toBe(false);
  });
});

describe("la cara nueva del panel", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SITIO_NUEVO", "1");
    document.body.dataset.mundo = "1";
    history.replaceState(null, "", "/?campana=1");
  });
  afterEach(() => {
    vi.doUnmock("./campana-vestida");
    delete document.body.dataset.mundo;
  });

  it("si llega a tiempo, el panel se monta ya vestido", async () => {
    const orden: string[] = [];
    vi.doMock("./campana-vestida", () => (orden.push("cara"), {}));
    h.montar.mockImplementation(() => orden.push("panel"));
    await arrancar();
    await vi.waitFor(() => expect(orden).toEqual(["cara", "panel"]), { timeout: 20_000 });
  });

  it("si no llega nunca, el panel se monta igual y el editor no queda escondido", async () => {
    let soltar = (): void => undefined;
    vi.doMock("./campana-vestida", () => new Promise((r) => { soltar = () => r({}); }));
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1), { timeout: 20_000 });
    await vi.waitFor(() => expect(document.documentElement.dataset.campana).toBeUndefined());
    soltar();
  });

  it("si falla, el panel se monta igual", async () => {
    vi.doMock("./campana-vestida", () => { throw new Error("no bajó"); });
    await arrancar();
    await vi.waitFor(() => expect(h.montar).toHaveBeenCalledTimes(1), { timeout: 20_000 });
  });
});

describe("el borrador de otra cuenta", () => {
  const BORRADOR = JSON.stringify({ evento: "panaderia-la-estrella-x", empresa: { nombre: "Panadería La Estrella" } });

  it("la clave de la cuenta del borrador es la misma que usa borrador.ts", async () => {
    const { CLAVE_DE_LA_CUENTA_DEL_BORRADOR } = await import("../campana/borrador");
    const { CLAVE_DE_LA_CUENTA_DEL_BORRADOR_AQUI } = await import("./campana-borrador-aqui");
    expect(CLAVE_DE_LA_CUENTA_DEL_BORRADOR_AQUI).toBe(CLAVE_DE_LA_CUENTA_DEL_BORRADOR);
  });

  it("anotado a una cuenta no cuenta para otra, y sin sesión o con la dueña sí", async () => {
    const { hayBorrador } = await import("./campana-borrador-aqui");
    localStorage.setItem("tinkazo.campana.borrador", BORRADOR);
    localStorage.setItem("tinkazo.campana.borrador.cuenta", "cuenta-a");
    expect(hayBorrador("cuenta-a")).toBe(true);
    expect(hayBorrador("cuenta-b")).toBe(false);
    expect(hayBorrador(null)).toBe(true);
    // Sin dueña anotada vale para quien entre primero.
    localStorage.removeItem("tinkazo.campana.borrador.cuenta");
    expect(hayBorrador("cuenta-b")).toBe(true);
    expect(localStorage.getItem("tinkazo.campana.borrador")).toBe(BORRADOR);
  });
});

describe("Recibir mi premio de una campaña de personas (?premio=1&cobrar=, issue 584)", () => {
  it("con la bandera, al entrar deja la cuenta en la sala antes de abrir el saldo, y una recarga lo retoma", async () => {
    vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
    const clave = "C".repeat(22);
    history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=AbCd1234#cobrar=${clave}`);
    await arrancar();
    expect(h.esperarla).toHaveBeenCalled();
    expect(h.cobrar).not.toHaveBeenCalled();
    // Entrar puede cambiar el fragmento: la clave ya se había leído.
    history.replaceState(null, "", "/?red=oficial&premio=1&cobrar=AbCd1234#portada");
    enSesion("GANA");
    await vi.waitFor(() => expect(h.cobrar).toHaveBeenCalledWith("AbCd1234", "GANA", clave));
    expect(h.abrirSaldo).not.toHaveBeenCalled();
    expect(location.search).toBe("?red=oficial&premio=1&cobrar=AbCd1234");
  });

  it("sin la bandera, o con una sala sin su forma, es la entrada del premio de siempre", async () => {
    for (const [bandera, sala] of [["", "AbCd1234"], ["1", "no-es-una-sala"]] as const) {
      vi.resetModules();
      h.abrirSaldo.mockClear();
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", bandera);
      history.replaceState(null, "", `/?red=oficial&premio=1&cobrar=${sala}`);
      h.sesion = { address: "GANA" };
      await arrancar();
      await vi.waitFor(() => expect(h.abrirSaldo).toHaveBeenCalledWith({ address: "GANA" }));
      expect(h.cobrar).not.toHaveBeenCalled();
      expect(new URLSearchParams(location.search).get("premio")).toBeNull();
    }
  });
});
