// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { TEXTOS_DE_LA_NOCHE } from "./noche-textos";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";
import type { Proof } from "./protocol/proof";
import type { Revision } from "./protocol/verificacion";
import type { ChainRaffle } from "./stellar/seals";
import { contratosOficiales } from "./stellar/oficiales";
import { HORIZON_URLS } from "./stellar/config";
import { LOGO_DE_PRUEBA } from "./logo-guardado";

/**
 * Comprobar de verdad (verificar.html con los textos del armado y `verify.ts`), con y sin la noche completa a la vista.
 * De mentira solo lo que sale a la red: la revisión del sorteo (que la cadena lo atestigua), los otros sellos de la
 * cuenta y cualquier pedido. Dice qué tanda es, y la noche nunca cambia el color del veredicto: las tandas hermanas las
 * escribe quien arma el enlace. Apagada con `?noche=0`, no baja ni lee nada de la noche.
 */

const h = vi.hoisted(() => ({
  /** Los sellos de la cuenta que lee Comprobar. */
  sellos: [] as unknown[],
  /** Los que selló otra cuenta con la misma lista. */
  deOtra: [] as unknown[],
  /** Lo que la revisión cambia del sorteo 5 de siempre. */
  cambios: {} as Record<string, unknown>,
  /** El contrato ya no guarda el sorteo: lo atestigua el historial de la transacción de su sello. */
  delHistorial: false,
  /** Lo que el contrato todavía guarda, visto desde un sorteo que atestigua el historial, y por cuál sello se preguntó. */
  delContrato: null as unknown,
  preguntados: [] as unknown[],
  /** Lo que se mandó con Compartir. */
  mandados: [] as { logo?: unknown }[],
  /** Los otros sellos no llegan hasta que la prueba los suelta. */
  demora: null as Promise<void> | null,
}));

vi.mock("./stellar/seals", async (orig) => ({
  ...(await orig<typeof import("./stellar/seals")>()),
  sealsOf: async () => {
    await h.demora;
    return { raffles: h.sellos, truncated: false, elsewhere: h.deOtra };
  },
  sealsDelHistorial: async (...x: unknown[]) => {
    h.preguntados.push(x);
    await h.demora;
    return h.delContrato;
  },
}));
vi.mock("./ui/compartir", async (orig) => ({ ...(await orig<object>()), abrirSorteo: (d: { logo?: unknown }) => void h.mandados.push(d) }));
const OFICIAL = contratosOficiales("testnet").find((c) => c.vigente);
const CONTRATO = OFICIAL?.contractId as string;
const ANA = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
const NOMBRES = ["Ana Quispe", "Beto Mamani", "Nora Choque"];
/** Una hora atrás: el contrato todavía guarda toda la noche. */
const T0 = Math.floor(Date.now() / 1000) - 3600;
const huella = (n: number): string => n.toString(16).padStart(64, "0");

// La revisión del sorteo 5, como si la cadena lo atestiguara: lo que se prueba acá es lo que la página hace con eso.
vi.mock("./protocol/verificacion", async (orig) => {
  const real = await orig<typeof import("./protocol/verificacion")>();
  const revisar = async (p: Proof): Promise<Revision> => {
    const ancla = real.anclaDe(p);
    const s = { organizer: ANA, listHash: huella(5), round: 30_000_005, sealedAt: T0 };
    const comun: Omit<Revision, "registro" | "fuente" | "historial"> = {
      veredicto: "verde",
      motivos: [],
      falta: null,
      ancla,
      nombres: [...p.names],
      huella: s.listHash,
      ronda: p.round,
      firma: "ab".repeat(48),
      firmaOk: true,
      semilla: "cd".repeat(32),
      k: 1,
      ganadores: [0],
    };
    if (h.delHistorial && ancla.tipo === "oficial") {
      const testigo = { ...s, count: p.names.length, numWinners: 1, meta: "", contractId: ancla.contrato.contractId, closedAt: T0, ledger: 900 };
      return { ...comun, registro: null, fuente: "historial", historial: { ok: true, sello: { ...testigo, hash: "e".repeat(64), hashInterior: "e".repeat(64) } } };
    }
    const sello = { id: "5", count: p.names.length, numWinners: 1, meta: "", drawn: true, ...s };
    return { ...comun, registro: { wasm: null, siguiente: null, sello, resultado: null }, fuente: "estado", historial: null, ...h.cambios };
  };
  return { ...real, revisarComprobante: revisar };
});

const raffle = (id: number, en: number): ChainRaffle => ({
  id: String(id),
  contract: CONTRATO,
  organizer: ANA,
  listHash: huella(id),
  count: id === 5 ? NOMBRES.length : 40 + id,
  numWinners: 1,
  round: 30_000_000 + id,
  sealedAt: T0 + en,
  prize: "",
  drawn: true,
});

/** Los textos que el armado mete en la página (`<script id="textos">`), con el mismo plugin de Vite que usan dev y build. */
async function textosDelArmado(f: string): Promise<string> {
  const plugins = config.plugins as Array<{ name: string; transformIndexHtml?: { handler: Function } }>;
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const html = readFileSync(join(process.cwd(), f), "utf8");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const r = (await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, html, { filename: join(process.cwd(), f), path: `/${f}` })) as
    | Array<{ children: string }>
    | undefined;
  const json = r?.[0]?.children;
  if (!json) throw new Error(`${f}: el armado no le puso el bloque de textos`);
  return json;
}

/** El cuerpo de la página como sale del armado: sin sus scripts de código y con su bloque de textos. */
async function montarPagina(f: string): Promise<void> {
  const leida = new DOMParser().parseFromString(readFileSync(join(process.cwd(), f), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = await textosDelArmado(f);
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
}

let pedidos: string[] = [];

/** Abre Comprobar con el sorteo 5 y, si se le dan, sus tandas hermanas. */
async function abrir(o: { consulta: string; hermanas?: string[]; sellos?: ChainRaffle[]; delHistorial?: boolean; antes?: () => Promise<void> }): Promise<void> {
  h.sellos = o.sellos ?? [];
  h.delHistorial = o.delHistorial === true;
  const { encodeProof } = await import("./protocol/proof");
  const proof: Proof = {
    v: 2,
    names: NOMBRES,
    round: 30_000_005,
    signature: "ab".repeat(48),
    prize: "Una mochila",
    net: "testnet",
    contract: CONTRATO,
    id: "5",
    ...(o.hermanas ? { noche: { t: o.hermanas.map((id) => ({ id })) } } : {}),
    ...(o.delHistorial ? { stx: "e".repeat(64) } : {}),
  };
  history.replaceState(null, "", `/verificar.html${o.consulta}#${await encodeProof(proof)}`);
  await o.antes?.();
  await montarPagina("verificar.html");
  await import("./verify");
}

const clase = (): string => document.getElementById("verdict")?.className ?? "";
const noche = (): HTMLElement => document.getElementById("v-noche") as HTMLElement;
/** Los pedidos al historial de una cuenta (`/accounts/{cuenta}/transactions` de Horizon), sea cual sea el servidor. */
const alHistorialDeCuentas = (): string[] => pedidos.filter((u) => new URL(u, "https://local.invalid").pathname.split("/").includes("accounts"));
/**
 * Todo pedido a Horizon, en las dos redes: las cuentas, su raíz (desde qué ledger guarda), los ledgers y las transacciones
 * por hash. Con estos sorteos, la página de siempre no le pide nada: todo lo que lee del historial es de la noche.
 */
const aHorizon = (): string[] => {
  const servidores = new Set(Object.values(HORIZON_URLS).map((u) => new URL(u).origin));
  return pedidos.filter((u) => servidores.has(new URL(u, "https://local.invalid").origin));
};
/** Que los otros sellos ya se pintaron: la sección aparece. */
const conSellos = (): void => expect(document.getElementById("sec-seals")?.style.display).toBe("block");

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  pedidos = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string | URL | Request) => {
      pedidos.push(String(u instanceof Request ? u.url : u));
      return new Response("{}", { status: 404 });
    }),
  );
  // El enlace sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const TANDAS = [raffle(4, -1200), raffle(5, 0), raffle(6, 1200)];

describe("Comprobar con la noche a la vista", () => {
  it("un comprobante con sus tandas hermanas dice qué tanda es: Tanda 2 de 3 de este evento", async () => {
    await abrir({ consulta: "", hermanas: ["4", "5", "6"], sellos: TANDAS });
    await vi.waitFor(() => expect(noche().textContent).toContain("Tanda 2 de 3 de este evento"), { timeout: 20_000 });
    expect(noche().hidden).toBe(false);
    expect(noche().querySelectorAll("li.check.falta")).toHaveLength(0);
    // Las tandas hermanas son del evento: no se cuentan como otros sorteos de la cuenta, y se dice que es una de ellas.
    expect(noche().textContent).not.toContain("#4");
    expect(noche().textContent).toContain(TEXTOS_DE_LA_NOCHE.es.nocheDeUnEvento?.replace("{n}", "3"));
  });

  it("la noche no cambia el color del veredicto: con un sorteo escondido de la misma cuenta, el mismo que sin la bandera", async () => {
    const conEscondido = [...TANDAS, raffle(7, 2400)];
    await abrir({ consulta: "?noche=0", hermanas: ["4", "5", "6"], sellos: conEscondido });
    await vi.waitFor(conSellos, { timeout: 20_000 });
    const sinLaBandera = clase();
    expect(sinLaBandera).toMatch(/^verdict /);

    vi.resetModules();
    await abrir({ consulta: "", hermanas: ["4", "5", "6"], sellos: conEscondido });
    await vi.waitFor(() => expect(noche().textContent).toContain("#7"), { timeout: 20_000 });
    expect(clase()).toBe(sinLaBandera);
    // Lo de esa noche va sin color: en Comprobar nada dice que falta.
    expect(noche().querySelectorAll("li.check.falta")).toHaveLength(0);
  });

  it("cambia de idioma con la página abierta y la noche pasa al inglés", async () => {
    await abrir({ consulta: "", hermanas: ["4", "5", "6"], sellos: TANDAS });
    await vi.waitFor(() => expect(noche().textContent).toContain("Tanda 2 de 3 de este evento"), { timeout: 20_000 });
    const { setLang } = await import("./idioma");
    setLang("en");
    await vi.waitFor(() => expect(noche().textContent).toContain("Draw 2 of 3 of this event"), { timeout: 20_000 });
    expect(noche().textContent).toContain(TEXTOS_DE_LA_NOCHE.en.nocheTitulo);
  });
});

describe("otro sorteo con la misma lista", () => {
  const titular = (): string => document.getElementById("verdict-title")?.textContent ?? "";
  const detalle = (): string => document.getElementById("verdict-detail")?.textContent ?? "";
  const otra = (id: number, en: number, mas: Partial<ChainRaffle> = {}): ChainRaffle => ({ ...raffle(id, en), listHash: huella(5), prize: "Termo", ...mas });
  let ojo: MutationObserver | null = null;
  /** Todos los colores por los que pasó el cartel. */
  function colores(): string[] {
    const vistos: string[] = [];
    ojo = new MutationObserver(() => vistos.push(clase()));
    ojo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    return vistos;
  }
  afterEach(() => {
    h.demora = null;
    h.deOtra = [];
    h.delContrato = null;
    h.preguntados = [];
    h.mandados = [];
    ojo?.disconnect();
  });

  it("el cartel nunca dice que cuadra todo para desdecirse después, y cuenta qué se sorteó en el otro, con un botón para verlo", async () => {
    const vistos = colores();
    let soltar = (): void => undefined;
    h.demora = new Promise<void>((s) => (soltar = s));
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(6, 600)] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toBe(T.es.vMirandoOtros), { timeout: 20_000 });
    expect(clase()).toBe("verdict working");
    soltar();
    await vi.waitFor(() => expect(clase()).toBe("verdict partial"));
    expect(vistos).not.toContain("verdict ok");
    expect(titular()).toBe(T.es.vVerdictSealedAgain);
    expect(detalle()).toContain("Premio: Termo, para 1 persona");
    const boton = await vi.waitFor(() => { const a = document.querySelector<HTMLAnchorElement>("#verdict-otros a"); expect(a).not.toBeNull(); return a as HTMLAnchorElement; });
    expect(boton.textContent).toBe(String(TEXTOS_DE_OTRO_SORTEO.es.otroVer).replace("{id}", "6"));
    const { decodeProof } = await import("./protocol/proof");
    expect(await decodeProof(new URL(boton.href).hash)).toMatchObject({ id: "6", names: NOMBRES, prize: "Termo", round: 30_000_006 });
  });

  it("si el otro fue un Amigo secreto, lo dice y no da su comprobante: es el reparto entero", async () => {
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(6, 600, { prize: "Amigo secreto", numWinners: NOMBRES.length, count: NOMBRES.length })] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toContain("Fue un Amigo secreto"), { timeout: 20_000 });
    // Es uno solo: el botón no promete varios.
    await vi.waitFor(() => expect(document.querySelector("#verdict-otros button")?.textContent).toBe(String(TEXTOS_DE_OTRO_SORTEO.es.otroVerDatos).replace("{id}", "6")));
    expect(document.querySelector("#verdict-otros a")).toBeNull();
  });

  it("uno que se cerró y no se sorteó no se cuenta como un premio que alguien ganó", async () => {
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(6, 600, { drawn: false })] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroSorteoSinSalir).split("{f}")[0]), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroUno).replace("{id}", "6"));
    expect(detalle()).not.toMatch(/Termo|para 1 persona/);
  });

  it("si al sorteo lo atestigua el historial, el verde también espera a los otros sellos de la lista y no sale si hay otro", async () => {
    const vistos = colores();
    let soltar = (): void => undefined;
    h.demora = new Promise<void>((s) => (soltar = s));
    // El suyo sigue en el contrato con el 9: el número del enlace lo escribió quien lo mandó.
    h.delContrato = { raffles: [{ ...otra(6, 600) }, { ...raffle(9, 0), listHash: huella(5) }], truncated: false, elsewhere: [], cercanos: [], suNumero: "9" };
    await abrir({ consulta: "?noche=0", delHistorial: true });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toBe(T.es.vMirandoOtros), { timeout: 20_000 });
    soltar();
    await vi.waitFor(() => expect(clase()).toBe("verdict partial"));
    expect(vistos).not.toContain("verdict ok");
    expect(titular()).toBe(T.es.vVerdictSealedAgain);
    // Habla del otro, y no del suyo.
    expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroUno).replace("{id}", "6"));
    await vi.waitFor(() => expect(document.querySelector("#verdict-otros a")?.textContent).toBe(String(TEXTOS_DE_OTRO_SORTEO.es.otroVer).replace("{id}", "6")));
    expect(h.preguntados).toMatchObject([[{ organizer: ANA, listHash: huella(5), round: 30_000_005, closedAt: T0, contractId: CONTRATO }, "testnet"]]);
  });

  it("con el historial de testigo, uno de otra cuenta también cuenta. Sin ninguno sale en verde, y no afirma que haya uno solo", async () => {
    const suyo = { ...raffle(9, 0), listHash: huella(5) }, nada = { raffles: [suyo], truncated: false, elsewhere: [], cercanos: [], suNumero: "9" };
    const { T } = await import("./i18n");
    h.delContrato = { ...nada, raffles: [], suNumero: undefined, elsewhere: [otra(6, 600, { organizer: `G${"B".repeat(55)}` })] };
    await abrir({ consulta: "?noche=0", delHistorial: true });
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroAjeno).replace("{id}", "6")), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    for (const x of [nada, null]) {
      vi.resetModules();
      h.delContrato = x;
      await abrir({ consulta: "?noche=0", delHistorial: true });
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      expect(document.body.dataset.sellos).toBe("mirados");
      expect(document.getElementById("sec-seals")?.style.display).toBe("none");
    }
  });

  it("Mandar lleva el logo de la empresa también mientras se miran los otros sellos", async () => {
    h.demora = new Promise<void>(() => undefined);
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)], antes: async () => (await import("./enlace-corto")).dejarLogoEntrante(location.pathname + location.hash, LOGO_DE_PRUEBA) });
    await vi.waitFor(() => expect(document.body.dataset.sellos).toBe("mirando"), { timeout: 20_000 });
    expect(clase()).toBe("verdict working");
    document.getElementById("btn-compartir")?.click();
    expect(h.mandados).toMatchObject([{ logo: LOGO_DE_PRUEBA }]);
  });

  it("lo que escribió otra cuenta en su sello no entra en el cartel ni en un comprobante que abra desde acá", async () => {
    h.deOtra = [otra(6, 600, { prize: "Entrá a premios.example.org", organizer: `G${"B".repeat(55)}` })];
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroAjeno).replace("{id}", "6")), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(detalle()).toContain("Fue para 1 persona");
    await vi.waitFor(() => expect(document.querySelector("#verdict-otros button")).not.toBeNull());
    expect(document.querySelector("#verdict-otros a")).toBeNull();
    expect(document.querySelector("main")?.textContent).not.toContain("example.org");
  });

  it("con varios, dice cuántos y el botón lleva a la lista de todos", async () => {
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(6, 600), otra(7, 900)] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroVarios).replace("{n}", "2")), { timeout: 20_000 });
    await vi.waitFor(() => expect(document.querySelector("#verdict-otros button")?.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroVerTodos));
    expect(document.querySelector("#verdict-otros a")).toBeNull();
  });

  it("si los otros sellos no llegan, no se queda esperando: a los dos segundos y medio dice lo comprobado", async () => {
    h.demora = new Promise<void>(() => undefined);
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict working"), { timeout: 20_000 });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 6_000 });
    expect(document.body.dataset.sellos).toBe("vencidos");
  });
});

describe("lo que dice el cartel cuando algo no está bien", () => {
  const texto = (id: string): string => document.getElementById(id)?.textContent ?? "";
  afterEach(() => void (h.cambios = {}));

  it("un rojo por lo sellado manda a preguntar qué pasó, y uno por el enlace, a pedirlo de nuevo", async () => {
    const { T } = await import("./i18n");
    for (const [motivo, dice, noDice] of [["ronda-temprana", T.es.vQuePaso, T.es.vQueHacer], ["lista-cambiada", T.es.vQueHacer, T.es.vQuePaso]] as const) {
      vi.resetModules();
      h.cambios = { veredicto: "mal", motivos: [motivo] };
      await abrir({ consulta: "?noche=0" });
      await vi.waitFor(() => expect(clase(), motivo).toBe("verdict bad"), { timeout: 20_000 });
      expect(texto("verdict-detail"), motivo).toContain(dice);
      expect(texto("verdict-detail"), motivo).not.toContain(noDice);
    }
  });

  it("si el número no se pudo traer, esa comprobación queda pendiente aunque el rojo sea por otra cosa", async () => {
    const { T } = await import("./i18n");
    const estado = (): string => [...document.querySelectorAll("#checks > .check")].find((li) => li.querySelector("b")?.textContent === T.es.vCheckRound)?.className ?? "";
    h.cambios = { veredicto: "mal", motivos: ["lista-cambiada"], falta: "sin-ronda", firma: null, firmaOk: false, semilla: null, ganadores: [] };
    await abrir({ consulta: "?noche=0" });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect(estado()).toBe("check pending");
    // Un número que sí vino cambiado sigue en rojo.
    vi.resetModules();
    h.cambios = { veredicto: "mal", motivos: ["firma"], firma: null, firmaOk: false, semilla: null, ganadores: [] };
    await abrir({ consulta: "?noche=0" });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect(estado()).toBe("check bad");
  });

  it("la dirección sola dice que falta el enlace. Uno que llegó roto, que está incompleto", async () => {
    const { T } = await import("./i18n");
    for (const [hash, titulo, detalle] of [["", T.es.vSinEnlace, T.es.vSinEnlaceDetail], ["#zH4sIAAAA", T.es.vNoProof, T.es.vNoProofDetail]] as const) {
      vi.resetModules();
      history.replaceState(null, "", `/verificar.html${hash}`);
      await montarPagina("verificar.html");
      await import("./verify");
      await vi.waitFor(() => expect(texto("verdict-title")).toBe(titulo), { timeout: 20_000 });
      expect([clase(), texto("verdict-detail")]).toEqual(["verdict partial", detalle]);
    }
  });

  it("y si se cambia de idioma con ese cartel a la vista, cambia entero", async () => {
    const { T } = await import("./i18n");
    for (const [hash, clave] of [["", "vSinEnlace"], ["#zH4sIAAAA", "vNoProof"]] as const) {
      vi.resetModules();
      history.replaceState(null, "", `/verificar.html${hash}`);
      await montarPagina("verificar.html");
      await import("./verify");
      const cartel = (): string[] => ["verdict-title", "verdict-detail", "verdict-kicker"].map(texto);
      await vi.waitFor(() => expect(cartel()).toEqual([T.es[clave], T.es[`${clave}Detail`], T.es.vEventoRotulo]), { timeout: 20_000 });
      (await import("./idioma")).setLang("en");
      expect(cartel()).toEqual([T.en[clave], T.en[`${clave}Detail`], T.en.vEventoRotulo]);
    }
  });
});

describe("Comprobar sin la bandera", () => {
  it("con un comprobante del historial que trae sus tandas, no lee el historial de ninguna cuenta ni pinta Esa noche", async () => {
    await abrir({ consulta: "?noche=0", hermanas: ["4", "5", "6"], delHistorial: true });
    await vi.waitFor(() => expect(clase()).toMatch(/^verdict (ok|partial)$/), { timeout: 20_000 });
    expect(aHorizon()).toEqual([]);
    expect(noche().hidden).toBe(true);
    expect(noche().innerHTML).toBe("");

    // Con la bandera, el mismo comprobante sí lee el historial de la cuenta: la prueba ve esos pedidos cuando los hay.
    vi.resetModules();
    pedidos = [];
    await abrir({ consulta: "", hermanas: ["4", "5", "6"], delHistorial: true });
    await vi.waitFor(() => expect(alHistorialDeCuentas().length).toBeGreaterThan(0), { timeout: 20_000 });
    // Y el mismo vigía de arriba los ve: lo que mira sin la bandera es todo Horizon, no solo las cuentas.
    expect(aHorizon().length).toBeGreaterThan(0);
  });

  it("dice qué tanda es solo con la bandera: sin ella, Esa noche queda escondida y vacía", async () => {
    await abrir({ consulta: "?noche=0", hermanas: ["4", "5", "6"], sellos: TANDAS });
    await vi.waitFor(conSellos, { timeout: 20_000 });
    expect(noche().hidden).toBe(true);
    expect(noche().innerHTML).toBe("");
    expect(document.body.textContent).not.toContain("Tanda 2 de 3");
    expect(aHorizon()).toEqual([]);
  });
});
