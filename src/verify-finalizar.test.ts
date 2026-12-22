// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * Finalizar el sorteo en el comprobante (issue 588). En la red principal solo lo puede terminar Varial: la cuenta de prueba
 * es de testnet y en esta página no hay sesión de Google ni de correo. Hasta este cambio el botón aparecía siempre y, sin
 * Varial, fallaba con nombres técnicos. Ahora aparece solo si este navegador puede terminarlo, y si no, una línea dice que
 * quien organizó lo termina desde su Tinkazo, en Mis sorteos, con la acción que la lleva ahí. La herramienta sí lo termina
 * (vuelve a probar con el servicio primero), así que no hay ida y vuelta. La línea está desde el principio, cambia de idioma
 * con la página y aparece también si la consulta no se pudo cargar. El veredicto de arriba dice lo mismo en los dos casos y no
 * cambia (issue 701).
 */

const h = vi.hoisted(() => ({ varial: false as boolean | Promise<boolean>, prueba: false }));

vi.mock("./stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("./stellar/wallet-lite")>()),
  freighterInstalled: async () => h.varial,
  guestAvailable: () => h.prueba,
}));

const pagina = readFileSync(join(process.cwd(), "verificar.html"), "utf8");

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});

beforeEach(() => {
  vi.resetModules();
  h.varial = false;
  h.prueba = false;
  history.replaceState(null, "", "/verificar.html?lang=es");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

/** El sorteo pendiente: sellado en el contrato de este sitio, con la ronda ya pasada y sin sortear todavía. */
async function pendiente(cargar?: () => Promise<never>, tiempos: Partial<{ otraVez: readonly number[]; callada: number }> = {}): Promise<{ ofrecer: () => Promise<void> }> {
  await import("./i18n");
  const { offerToFinish } = await import("./verify");
  const { network } = await import("./stellar/config");
  const r = { veredicto: "pendiente", ronda: 1, ancla: { tipo: "oficial", contrato: { red: network.name, contractId: network.contractId } } };
  const proof = { id: "7", names: ["Ana", "Beto"] } as never;
  // Una sola pregunta y la línea a la vista enseguida, salvo en las pruebas que miran justamente eso: así ninguna espera segundos reales.
  const consulta = cargar ?? ((() => import("./stellar/wallet-lite")) as unknown as () => Promise<never>);
  return { ofrecer: () => offerToFinish(proof, r as never, consulta, { otraVez: [], callada: 0, ...tiempos }) };
}

/** Una consulta que contesta lo que diga `varial` en cada pregunta, contándolas. */
function consultaQue(varial: (vez: number) => boolean): { cargar: () => Promise<never>; preguntas: () => number } {
  let veces = 0;
  const cargar = (async () => ({
    freighterInstalled: async () => varial(++veces),
    guestAvailable: () => false,
  })) as unknown as () => Promise<never>;
  return { cargar, preguntas: () => veces };
}

async function ofrecer(): Promise<void> {
  await (await pendiente()).ofrecer();
}

/** Punto y coma, comillas angulares, punto medio, raya media, raya larga, flecha y doble guion, escritos por su código. */
const SIGNOS_QUE_NO_VAN = /[;\u00ab\u00bb\u00b7\u2013\u2014\u2192]|--/;

const caja = (): HTMLElement => document.getElementById("finish-box") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-finish") as HTMLButtonElement;
const nota = (): HTMLElement => document.getElementById("finish-note") as HTMLElement;
const misSorteos = (): HTMLAnchorElement | null => document.getElementById("finish-mis") as HTMLAnchorElement | null;
const detalle = (): HTMLElement => document.getElementById("verdict-detail") as HTMLElement;

describe("Finalizar el sorteo en el comprobante", () => {
  it("si Varial tarda en contestar al abrir la página, se vuelve a preguntar y el botón aparece apenas contesta", async () => {
    const c = consultaQue((vez) => vez > 1);
    await (await pendiente(c.cargar, { otraVez: [0, 0] })).ofrecer();
    await vi.waitFor(() => expect(boton().style.display).toBe(""));
    expect(nota().textContent).toBe("");
    expect(caja().style.visibility).toBe("");
  });

  it("si después de volver a preguntar sigue sin poder, queda la línea de quien organizó", async () => {
    const c = consultaQue(() => false);
    await (await pendiente(c.cargar, { otraVez: [0, 0] })).ofrecer();
    await vi.waitFor(() => expect(c.preguntas()).toBe(3));
    expect(boton().style.display).toBe("none");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
    await vi.waitFor(() => expect(caja().style.visibility).toBe(""));
  });

  it("no espera a que una pregunta termine para hacer la siguiente: una que nunca contesta no frena el botón", async () => {
    let veces = 0;
    const cargar = (async () => ({
      freighterInstalled: () => (++veces === 1 ? new Promise<boolean>(() => undefined) : Promise.resolve(true)),
      guestAvailable: () => false,
    })) as unknown as () => Promise<never>;
    void (await pendiente(cargar, { otraVez: [0] })).ofrecer();
    await vi.waitFor(() => expect(boton().style.display).toBe(""));
    expect(caja().style.display).toBe("flex");
    expect(caja().style.visibility).toBe("");
  });

  it("mientras no se sabe no se ve ni la línea ni el botón, con el lugar ya tomado, y después sale directo lo que corresponde", async () => {
    let contestar: (v: boolean) => void = () => undefined;
    h.varial = new Promise<boolean>((r) => {
      contestar = r;
    });
    const corriendo = (await pendiente(undefined, { callada: 60_000 })).ofrecer();
    expect(caja().style.display).toBe("flex");
    expect(caja().style.visibility).toBe("hidden");
    contestar(true);
    await corriendo;
    expect(caja().style.visibility).toBe("");
    expect(boton().style.display).toBe("");
    expect(nota().textContent).toBe("");
  });

  it("el lugar tomado es el del más alto de los dos, y no se achica cuando la línea pasa a ser el botón", async () => {
    // La línea con su acción ocupa 90, y el botón solo, 56.
    Object.defineProperty(caja(), "offsetHeight", { configurable: true, get: () => (boton().style.display === "none" ? 90 : 56) });
    const c = consultaQue((vez) => vez > 1);
    await (await pendiente(c.cargar, { otraVez: [0] })).ofrecer();
    await vi.waitFor(() => expect(boton().style.display).toBe(""));
    expect(caja().style.minHeight).toBe("90px");
  });

  it("al volver a la pestaña se vuelve a preguntar, y el botón toma el foco que tenía la línea", async () => {
    let instalada = false;
    const c = consultaQue(() => instalada);
    await (await pendiente(c.cargar)).ofrecer();
    await vi.waitFor(() => expect(caja().style.visibility).toBe(""));
    expect(boton().style.display).toBe("none");
    misSorteos()?.focus();
    // Escondida no pregunta: recién al volver.
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(c.preguntas()).toBe(1);
    visible.mockRestore();
    instalada = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(boton().style.display).toBe(""));
    expect(document.activeElement).toBe(boton());
    // Con el botón a la vista ya no hay nada que preguntar.
    const preguntas = c.preguntas();
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
    expect(c.preguntas()).toBe(preguntas);
  });

  it("pregunta seguido al principio y todavía a los 20 segundos", async () => {
    const { TIEMPOS_DE_LA_CONSULTA } = await import("./verify");
    const { otraVez, callada } = TIEMPOS_DE_LA_CONSULTA;
    expect(callada).toBeLessThanOrEqual(1500);
    expect(otraVez[0]).toBeLessThanOrEqual(500);
    expect(otraVez.filter((ms) => ms <= 2500).length).toBeGreaterThanOrEqual(3);
    expect(otraVez[otraVez.length - 1]).toBe(20_000);
    // Entre una y otra nunca más de cinco segundos.
    otraVez.forEach((ms, i) => expect(ms - (otraVez[i - 1] ?? 0)).toBeLessThanOrEqual(5000));
  });

  it("sin Varial y sin la cuenta de prueba no muestra el botón y dice que quien organizó lo termina", async () => {
    await ofrecer();
    expect(caja().style.display).toBe("flex");
    expect(boton().style.display).toBe("none");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
  });

  it("la línea lleva a Mis sorteos de la herramienta, que lo termina con el servicio", async () => {
    await ofrecer();
    const a = misSorteos();
    expect(a).not.toBeNull();
    expect(a?.textContent).toBe(T.es.vFinishAbrirMis);
    expect(a?.style.display).not.toBe("none");
    const destino = new URL(a?.href ?? "", location.href);
    expect(destino.origin).toBe(location.origin);
    expect(destino.pathname).toBe("/");
    expect(destino.hash).toBe("#mis-sorteos");
  });

  it("la línea está desde el principio, antes de saber si hay Varial, y no corre al ganador cuando llega la respuesta", async () => {
    let contestar: (v: boolean) => void = () => undefined;
    h.varial = new Promise<boolean>((r) => {
      contestar = r;
    });
    const { ofrecer: ofrecerYa } = await pendiente();
    const corriendo = ofrecerYa();
    // Todavía sin respuesta: la línea ya ocupa su lugar.
    expect(caja().style.display).toBe("flex");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
    contestar(false);
    await corriendo;
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
    expect(boton().style.display).toBe("none");
  });

  it("con Varial instalada muestra el botón y ninguna línea ni enlace", async () => {
    h.varial = true;
    await ofrecer();
    expect(caja().style.display).toBe("flex");
    expect(boton().style.display).not.toBe("none");
    expect(nota().textContent).toBe("");
    expect(nota().dataset.i).toBeUndefined();
    expect(misSorteos()?.style.display ?? "none").toBe("none");
  });

  it("con la cuenta de prueba de testnet muestra el botón", async () => {
    h.prueba = true;
    await ofrecer();
    expect(boton().style.display).not.toBe("none");
    expect(nota().textContent).toBe("");
  });

  it("si la consulta no se puede cargar, no rompe: queda la línea, sin botón", async () => {
    const { ofrecer: sinConsulta } = await pendiente(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    await expect(sinConsulta()).resolves.toBeUndefined();
    expect(caja().style.display).toBe("flex");
    expect(boton().style.display).toBe("none");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
    expect(misSorteos()).not.toBeNull();
  });

  it("la línea y su acción cambian de idioma con la página", async () => {
    await ofrecer();
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(nota().textContent).toBe(T.en.vFinishOrganiza);
    expect(misSorteos()?.textContent).toBe(T.en.vFinishAbrirMis);
    setLang("es");
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);
  });

  it("el veredicto dice lo mismo antes y después de saber si en esta página se puede", async () => {
    // La página, sin comprobante en el enlace, termina de revisar sola: se espera a que lo diga, para que no pise el detalle.
    const termino = (): void => expect(document.getElementById("verdict-title")?.textContent).not.toBe("Revisando el sorteo");
    const { ofrecer: sinVarial } = await pendiente();
    await vi.waitFor(termino);
    // El veredicto del pendiente, como lo pinta la página mientras no se sabe.
    detalle().textContent = T.es.vVerdictPendingDetailOrganiza as string;
    await sinVarial();
    expect(detalle().textContent).toBe(T.es.vVerdictPendingDetailOrganiza);
    expect(detalle().textContent).not.toMatch(/cualquiera/i);
    expect(nota().textContent).toBe(T.es.vFinishOrganiza);

    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
    h.varial = true;
    const { ofrecer: conVarial } = await pendiente();
    await vi.waitFor(termino);
    detalle().textContent = T.es.vVerdictPendingDetailOrganiza as string;
    await conVarial();
    expect(detalle().textContent).toBe(T.es.vVerdictPendingDetailOrganiza);
    expect(boton().style.display).not.toBe("none");
  });

  it("el veredicto del pendiente tiene un solo texto, y ninguna clave sin uso", () => {
    const fuente = readFileSync(join(process.cwd(), "src", "verify.ts"), "utf8");
    expect(fuente.match(/vVerdictPendingDetail\w*/g)).toEqual(["vVerdictPendingDetailOrganiza"]);
    for (const l of ["es", "en"] as const) {
      expect(T[l]).not.toHaveProperty("vVerdictPendingDetail");
      expect(T[l]).not.toHaveProperty("vFinishNoWallet");
    }
  });

  it("si preguntar por Varial falla, cuenta como que no está", async () => {
    const { sePuedeTerminarAca } = await import("./verify");
    const varial = async (): Promise<boolean> => {
      throw new Error("sin extensión");
    };
    expect(await sePuedeTerminarAca({ varial, prueba: () => false })).toBe(false);
  });

  it("los textos nuevos no tienen tecnicismos ni nombres de billeteras, en los dos idiomas", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["vFinishOrganiza", "vFinishAbrirMis", "vVerdictPendingDetailOrganiza"] as const) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}: ${clave}`).toBe("string");
        expect(texto as string).not.toMatch(/varial|freighter|testnet|wallet|billetera|cadena|chain|contrat|firma|hash|ledger|cualquiera|anyone/i);
        expect(texto as string).not.toMatch(SIGNOS_QUE_NO_VAN);
      }
      expect(T[l].vFinishOrganiza as string).toContain(T[l].navMis as string);
    }
    for (const clave of ["vFinishOrganiza", "vFinishAbrirMis", "vVerdictPendingDetailOrganiza"] as const) expect(T.en[clave] as string).toMatch(/^[\x20-\x7e]*$/);
  });

  it("el aviso de la puerta del premio, que manda a terminarlo desde acá, sigue las mismas reglas en los dos idiomas", () => {
    for (const clave of ["errAnchor.premioGuardadoSorteo", "errAnchor.premioSinSaberSorteo"] as const) {
      for (const l of ["es", "en"] as const) {
        expect(typeof T[l][clave], `${l}: ${clave}`).toBe("string");
        expect(T[l][clave] as string, `${l}: ${clave}`).not.toMatch(SIGNOS_QUE_NO_VAN);
        // La billetera se llama Varial: el nombre de antes no se dice.
        expect(T[l][clave] as string, `${l}: ${clave}`).not.toMatch(/freighter/i);
      }
      expect(T.en[clave] as string).toMatch(/^[\x20-\x7e]*$/);
    }
    for (const l of ["es", "en"] as const) expect(T[l]["errAnchor.premioGuardadoSorteo"] as string).toContain("Varial");
  });

  it("la regla de los signos los encuentra a todos", () => {
    for (const signo of [";", "\u00ab", "\u00bb", "\u00b7", "\u2013", "\u2014", "\u2192", "--"]) expect(`una ${signo} dos`).toMatch(SIGNOS_QUE_NO_VAN);
    expect("una-dos, y tres.").not.toMatch(SIGNOS_QUE_NO_VAN);
  });
});
