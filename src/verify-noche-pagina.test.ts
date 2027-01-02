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
import { rpcFalso } from "./stellar/rpc-falso";

/**
 * Comprobar de verdad (verificar.html con los textos del armado y `verify.ts`), con y sin la noche completa a la vista.
 * De mentira solo lo que sale a la red: la revisión del sorteo (que la cadena lo atestigua), los otros sellos de la
 * cuenta y cualquier pedido. Dice qué tanda es, y la noche nunca cambia el color del veredicto: las tandas hermanas las
 * escribe quien arma el enlace. Apagada con `?noche=0`, no baja ni lee nada de la noche.
 */

// jsdom trae su propio Uint8Array y TextEncoder devuelve el de Node: sin igualarlos, la librería de Stellar no reconoce sus bytes.
vi.hoisted(() => {
  globalThis.Uint8Array = new TextEncoder().encode("").constructor as Uint8ArrayConstructor;
});

const h = vi.hoisted(() => ({
  /** Los sellos de la cuenta que lee Comprobar. */
  sellos: [] as unknown[],
  /** Los que selló otra cuenta con la misma lista. */
  deOtra: [] as unknown[],
  /** Los de otra cuenta, con la misma cantidad de gente y casi a la misma hora. */
  cercanos: [] as unknown[],
  /** Los que otra cuenta selló después, con la misma lista. */
  despues: [] as unknown[],
  /** Los otros sellos se leen con el código de verdad, del RPC de mentira que puso la prueba. */
  deVerdad: false,
  /** Lo que la revisión cambia del sorteo 5 de siempre. */
  cambios: {} as Record<string, unknown>,
  /** El contrato ya no guarda el sorteo: lo atestigua el historial de la transacción de su sello. */
  delHistorial: false,
  /** Lo que el contrato todavía guarda, visto desde un sorteo que atestigua el historial, y por cuál sello se preguntó. */
  delContrato: null as unknown,
  preguntados: [] as unknown[],
  /** Lo que se mandó con Compartir. */
  mandados: [] as { logo?: unknown }[],
  /** Lo que pide Ver el video: qué videos arma, y con qué marca. */
  video: null as null | ((m: unknown) => unknown),
  conVideo: false,
  verElVideo: null as null | (() => void),
  /** Los otros sellos no llegan hasta que la prueba los suelta. */
  demora: null as Promise<void> | null,
}));

vi.mock("./stellar/seals", async (orig) => ({
  ...(await orig<typeof import("./stellar/seals")>()),
  sealsOf: async (...x: Parameters<typeof import("./stellar/seals")["sealsOf"]>) => {
    if (h.deVerdad) return (await orig<typeof import("./stellar/seals")>()).sealsOf(...x);
    await h.demora;
    return { raffles: h.sellos, truncated: false, elsewhere: h.deOtra, cercanos: h.cercanos, despues: h.despues };
  },
  // En la otra red no hay ninguno con esa lista (`otra-red.ts`).
  sealsOnChain: async (...x: Parameters<typeof import("./stellar/seals")["sealsOnChain"]>) =>
    h.deVerdad ? (await orig<typeof import("./stellar/seals")>()).sealsOnChain(...x) : { raffles: [], truncated: false, elsewhere: [], cercanos: [], despues: [] },
  sealsDelHistorial: async (...x: unknown[]) => {
    h.preguntados.push(x);
    await h.demora;
    return h.delContrato;
  },
}));
// El show se da por visto: acá se mira lo que la página dice después (`siempre-el-show.test.ts` cuida lo de antes).
vi.mock("./ui/reproducir-show", () => ({ reproducir: async () => true, adelantar: () => undefined }));
vi.mock("./ui/compartir", async (orig) => ({ ...(await orig<object>()), abrirSorteo: (d: { logo?: unknown }, _idioma?: unknown, op?: { video?: (m: unknown) => unknown }) => {
  h.mandados.push(d);
  h.video = op?.video ?? null;
} }));
// Ver el video, como en un aparato que puede: se guarda lo que hace su toque.
vi.mock("./ui/video/puerta", async (orig) => { const de = await orig<{ hayVideo: () => boolean }>(); return { ...de, hayVideo: () => h.conVideo || de.hayVideo() }; });
vi.mock("./ui/video/se-puede", async (orig) => { const de = await orig<{ yaSePuede: () => boolean }>(); return { ...de, yaSePuede: () => h.conVideo || de.yaSePuede() }; });
vi.mock("./ui/video/en-las-paginas", async (orig) => ({ ...(await orig<object>()), ofrecerEnElComprobante: async (_c: unknown, _l: unknown, _v: unknown, abrir: () => void) => void (h.verElVideo = abrir) }));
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
async function abrir(o: { consulta: string; hermanas?: string[]; sellos?: ChainRaffle[]; delHistorial?: boolean; nombres?: string[]; antes?: () => Promise<void> }): Promise<void> {
  h.sellos = o.sellos ?? [];
  h.delHistorial = o.delHistorial === true;
  const { encodeProof } = await import("./protocol/proof");
  const proof: Proof = {
    v: 2,
    names: o.nombres ?? NOMBRES,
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

/** Lo que cada página dejó para después: la de una prueba no puede escribir sobre la de la que sigue. */
const pausas: ReturnType<typeof setTimeout>[] = [], deVerdad = globalThis.setTimeout;
beforeEach(() => {
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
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

afterEach(async () => {
  await new Promise((r) => deVerdad(r, 40));
  globalThis.setTimeout = deVerdad;
  pausas.splice(0).forEach((id) => clearTimeout(id));
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const TANDAS = [raffle(4, -1200), raffle(5, 0), raffle(6, 1200)];

describe("Comprobar con la noche a la vista", () => {
  it("una parte sin las demás cuenta solo sus tandas sin cambiar el veredicto", async () => {
    await abrir({ consulta: "", hermanas: ["4", "5", "6"], sellos: TANDAS });
    await vi.waitFor(() => expect(noche().textContent).toContain("Tanda 2 de 3 de este evento"), { timeout: 20_000 });
    const entero = clase();
    vi.resetModules();
    await abrir({ consulta: "?parte=1", hermanas: ["4", "5", "6"], sellos: TANDAS });
    await vi.waitFor(() => expect(noche().textContent).toContain("Tanda 2 de 3"), { timeout: 20_000 });
    expect(noche().textContent).toContain("Tanda 2 de 3 de esta parte del evento");
    expect(clase()).toBe(entero);
    document.getElementById("btn-compartir")?.click();
    expect(h.mandados.at(-1)).toMatchObject({ enlace: location.href });
    expect(noche().querySelectorAll("li.check.falta")).toHaveLength(0);
  });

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
    h.despues = [];
    h.deVerdad = false;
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
    vi.resetModules();
    h.delContrato = nada;
    await abrir({ consulta: "?noche=0", delHistorial: true });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(document.body.dataset.sellos).toBe("mirados");
    expect(document.getElementById("sec-seals")?.style.display).toBe("none");
  });

  it("Mandar lleva el logo de la empresa también mientras se miran los otros sellos", async () => {
    h.demora = new Promise<void>(() => undefined);
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)], antes: async () => (await import("./enlace-corto")).dejarLogoEntrante(location.pathname + location.hash, LOGO_DE_PRUEBA) });
    await vi.waitFor(() => expect(document.body.dataset.sellos).toBe("mirando"), { timeout: 20_000 });
    expect(clase()).toBe("verdict working");
    document.getElementById("btn-compartir")?.click();
    expect(h.mandados).toMatchObject([{ logo: LOGO_DE_PRUEBA }]);
  });

  it("Ver el video lleva la misma marca que la foto", async () => {
    h.conVideo = true;
    try {
      await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)], antes: async () => (await import("./enlace-corto")).dejarLogoEntrante(location.pathname + location.hash, LOGO_DE_PRUEBA) });
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      await vi.waitFor(() => expect(h.verElVideo).not.toBeNull(), { timeout: 20_000 });
      h.verElVideo?.();
      expect(h.mandados.at(-1)).toMatchObject({ logo: LOGO_DE_PRUEBA });
      const { conLaMarca, videosDelComprobante } = await import("./ui/video/datos");
      const videos = h.video?.({ conLaMarca, videosDelComprobante }) as { sorteo: { logo?: unknown } }[];
      expect(videos.length).toBeGreaterThan(0);
      for (const v of videos) expect(v.sorteo.logo).toEqual(LOGO_DE_PRUEBA);
    } finally {
      h.conVideo = false;
    }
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

  it("si otra cuenta la selló después queda en verde, con una sola línea sin color aunque sean muchos, en los dos idiomas", async () => {
    const ajeno = `G${"B".repeat(55)}`, notas = (): (string | null)[] => [...document.querySelectorAll("#v-seals-list .note")].map((x) => x.textContent);
    h.despues = [otra(6, 600, { organizer: ajeno }), otra(7, 900, { organizer: ajeno, prize: "Entrá a premios.example.org" })];
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(document.body.dataset.sellos).toBe("mirados");
    expect(notas()).toEqual([TEXTOS_DE_OTRO_SORTEO.es.otroDespues]);
    const seccion = document.getElementById("sec-seals") as HTMLElement;
    expect(seccion.textContent).not.toMatch(/\u26a0|#6|#7|example\.org/);
    expect(document.getElementById("verdict-otros")).toBeNull();
    (await import("./idioma")).setLang("en");
    expect(clase()).toBe("verdict ok");
    expect(notas()).toEqual([TEXTOS_DE_OTRO_SORTEO.en.otroDespues]);
  });

  it("si otra cuenta la selló después y hay más sellos de quien organiza, dice que ninguno repite la lista solo de los suyos", async () => {
    const { T } = await import("./i18n");
    const suyos = [raffle(5, 0), { ...raffle(9, 300), count: NOMBRES.length + 4 }];
    const razon = (): string => document.getElementById("v-seals-why")?.textContent ?? "";
    for (const [consulta, siempre] of [["?noche=0", T.es.vSealsWhy], ["", TEXTOS_DE_LA_NOCHE.es.vSealsWhyNoche]] as const) {
      for (const hay of [false, true]) {
        vi.resetModules();
        h.despues = hay ? [otra(6, 600, { organizer: `G${"B".repeat(55)}` })] : [];
        await abrir({ consulta, sellos: suyos });
        await vi.waitFor(() => expect(document.getElementById("v-seals-list")?.textContent).toContain("#9"), { timeout: 20_000 });
        expect(razon()).toBe(hay ? TEXTOS_DE_OTRO_SORTEO.es.otroSuyos : siempre);
        expect((document.getElementById("v-seals-list")?.textContent ?? "").includes(String(TEXTOS_DE_OTRO_SORTEO.es.otroDespues))).toBe(hay);
      }
    }
  });

  it("con uno de antes y otro de después, el amarillo habla solo del de antes", async () => {
    const ajeno = { organizer: `G${"B".repeat(55)}` };
    h.deOtra = [otra(4, -600, ajeno)];
    h.despues = [otra(6, 600, ajeno)];
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroAjeno).replace("{id}", "4")), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("v-seals-list")?.textContent).toContain(TEXTOS_DE_OTRO_SORTEO.es.otroDespues);
  });

  it("con el historial de testigo, uno posterior de otra cuenta tampoco baja el verde, y se dice", async () => {
    h.delContrato = { raffles: [], truncated: false, elsewhere: [], cercanos: [], despues: [otra(6, 600, { organizer: `G${"B".repeat(55)}` })] };
    await abrir({ consulta: "?noche=0", delHistorial: true });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    conSellos();
    expect(document.getElementById("v-seals-list")?.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroDespues);
  });

  describe("con códigos en vez de nombres", () => {
    const CODIGOS = ["7ZK2Q0M4XEVAPA3JTB6HVN1CGD8SEFY5", "Q1B7TR5ZXK0M9WJ2HNV4GCD6PSEA38FY (1/2)", "Q1B7TR5ZXK0M9WJ2HNV4GCD6PSEA38FY (2/2)"];
    const afuera = (): string => (document.getElementById("v-otros")?.hidden === false ? (document.getElementById("v-otros")?.textContent ?? "") : "");
    const texto = (id: string): string => document.getElementById(id)?.textContent ?? "";

    it("nunca dice que la lista no se repite: dice que con códigos no se sabe, a la vista y en los dos idiomas", async () => {
      const suyos = [raffle(5, 0), { ...raffle(9, 300), count: 40 }];
      // Con otro sello de la cuenta, sin ninguno, y con uno entre los nombres sueltos.
      for (const [nombres, sellos] of [[CODIGOS, suyos], [CODIGOS, [raffle(5, 0)]], [[CODIGOS[0]!, "Ana Quispe", "Beto Mamani"], suyos]] as const) {
        vi.resetModules();
        await abrir({ consulta: "", nombres: [...nombres], sellos: [...sellos] });
        await vi.waitFor(conSellos, { timeout: 20_000 });
        await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
        expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos);
        expect(texto("v-seals-why")).toBe("");
        (await import("./idioma")).setLang("en");
        expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.en.otroConCodigos);
      }
    });

    it("si hay otro sello con la misma cantidad de gente, o de otra cuenta casi a la misma hora, se explica qué puede ser", async () => {
      const { T } = await import("./i18n");
      await abrir({ consulta: "?noche=0", nombres: CODIGOS, sellos: [raffle(5, 0), { ...raffle(9, 300), count: 3 }] });
      await vi.waitFor(() => expect(texto("v-seals-why")).toBe(T.es.vSealsSameCountWhy), { timeout: 20_000 });
      expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos);
      vi.resetModules();
      h.cercanos = [{ ...raffle(8, 60), count: 40, organizer: `G${"B".repeat(55)}` }];
      try {
        await abrir({ consulta: "?noche=0", nombres: CODIGOS, sellos: [raffle(5, 0)] });
        await vi.waitFor(() => expect(texto("v-seals-why")).toBe(T.es.vSealsNearWhy), { timeout: 20_000 });
      } finally {
        h.cercanos = [];
      }
    });

    it("la misma lista de códigos sellada dos veces sí se ve, y el verde baja igual que siempre", async () => {
      const { T } = await import("./i18n");
      await abrir({ consulta: "?noche=0", nombres: CODIGOS, sellos: [raffle(5, 0), { ...raffle(9, 300), listHash: huella(5), count: 3 }] });
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"), { timeout: 20_000 });
      expect(texto("v-seals-why")).toBe(T.es.vSealsAgainWhy);
      expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos);
    });

    it("se busca el código, y a quien escribe su nombre no le dice que no aparece", async () => {
      await abrir({ consulta: "?noche=0", nombres: CODIGOS });
      const campo = await vi.waitFor(() => {
        const c = document.getElementById("v-buscar") as HTMLInputElement;
        expect(c.placeholder).toBe("Pegá tu código");
        return c;
      }, { timeout: 20_000 });
      const buscar = (q: string): string => {
        campo.value = q;
        campo.dispatchEvent(new Event("input"));
        return texto("v-buscar-out");
      };
      expect(buscar("Ana Quispe")).toBe(TEXTOS_DE_OTRO_SORTEO.es.codigoNada);
      expect(buscar(CODIGOS[0]!)).toBe("Estás en el puesto 1 de 3.");
      expect(buscar("7zk2 q0m4")).toBe("Estás en el puesto 1 de 3.");
      // Copiado a mano: con la O por el 0, y en grupos de cinco, que dejan al final uno de dos letras.
      expect(buscar(CODIGOS[0]!.replaceAll("0", "O").replaceAll("1", "l"))).toBe("Estás en el puesto 1 de 3.");
      expect(buscar(CODIGOS[0]!.replace(/(.{5})(?=.)/g, "$1 "))).toBe("Estás en el puesto 1 de 3.");
      // Mientras se escribe, no se afirma que no está.
      for (const q of ["7", "7ZK2", "7zk2-q0m", "Q"]) expect(buscar(q), q).toBe("");
      // Un nombre corto, o su primera letra, está por azar adentro del código de cualquiera.
      for (const q of ["Eva", "e", "7ZK3"]) expect(buscar(q), q).toBe(TEXTOS_DE_OTRO_SORTEO.es.codigoNada);
      expect(document.querySelectorAll("#v-names i.match")).toHaveLength(0);
      (await import("./idioma")).setLang("en");
      expect(campo.placeholder).toBe("Paste your code");
      expect(buscar("Ana Quispe")).toBe(TEXTOS_DE_OTRO_SORTEO.en.codigoNada);
    });

    it("con un nombre suelto entre los códigos, a esa persona sí se la encuentra, y no dice que no se puede buscar por nombre", async () => {
      await abrir({ consulta: "?noche=0", nombres: [...CODIGOS, "Eva Rojas"] });
      const campo = await vi.waitFor(() => {
        const c = document.getElementById("v-buscar") as HTMLInputElement;
        expect(c.placeholder).toBe("Escribí tu nombre");
        return c;
      }, { timeout: 20_000 });
      const buscar = (q: string): string => {
        campo.value = q;
        campo.dispatchEvent(new Event("input"));
        return texto("v-buscar-out");
      };
      const { T } = await import("./i18n");
      expect(buscar("eva")).toBe("Estás en el puesto 4 de 4.");
      expect(buscar("7zk2 q0m4")).toBe("Estás en el puesto 1 de 4.");
      expect(buscar("Nora Vega")).toBe(T.es.buscateNada);
      // El aviso de que con códigos no se sabe si esta gente estuvo en otro sorteo sigue, y no dice que la lista no tiene nombres.
      expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos);
      for (const idioma of ["es", "en"] as const) expect(TEXTOS_DE_OTRO_SORTEO[idioma].otroConCodigos).not.toMatch(/en vez de|instead of/);
    });

    it("si no se pudo buscar otro sello de la misma lista, lo dice también, en los dos idiomas", async () => {
      h.deVerdad = true;
      vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
      await abrir({ consulta: "?noche=0", nombres: CODIGOS });
      await vi.waitFor(() => expect(afuera()).toBe(`${TEXTOS_DE_OTRO_SORTEO.es.otroSinMirar} ${TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos}`), { timeout: 20_000 });
      (await import("./idioma")).setLang("en");
      expect(afuera()).toBe(`${TEXTOS_DE_OTRO_SORTEO.en.otroSinMirar} ${TEXTOS_DE_OTRO_SORTEO.en.otroConCodigos}`);
    });

    it("si se leyeron solo los más nuevos dice cuántos, y no que la lista no se repite", async () => {
      h.delContrato = { raffles: [], truncated: true, elsewhere: [], cercanos: [], despues: [] };
      await abrir({ consulta: "?noche=0", nombres: CODIGOS, delHistorial: true });
      await vi.waitFor(() => expect(texto("v-seals-why")).toBe("Buscamos listas repetidas solo entre los 2.000 sorteos más nuevos."), { timeout: 20_000 });
      expect(afuera()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroConCodigos);
    });

    it("una lista de nombres queda como siempre", async () => {
      await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
      await vi.waitFor(conSellos, { timeout: 20_000 });
      expect([afuera(), (document.getElementById("v-buscar") as HTMLInputElement).placeholder]).toEqual(["", "Escribí tu nombre"]);
    });
  });

  describe("cuando el contrato va más de dos mil sorteos adelante", () => {
    const razon = (): string => document.getElementById("v-seals-why")?.textContent ?? "";
    /** El contrato guarda el sorteo 5 y va por el `ultimo`: se leen los dos mil últimos. */
    const conElContrato = async (ultimo: number, ...mas: { id: number; organizer?: string; listHash?: string; count?: number }[]): Promise<void> => {
      h.deVerdad = true;
      const sellos = [{ id: 5, listHash: huella(5) }, ...mas].map((s) => ({ organizer: ANA, count: NOMBRES.length, sealedAt: T0 + s.id, ...s }));
      vi.stubGlobal("fetch", rpcFalso([{ contractId: CONTRATO, nextId: ultimo + 1, sellos }]).fetch);
      await abrir({ consulta: "?noche=0" });
    };

    /** La línea que dice hasta dónde se miró, con el número que usa la lectura. */
    const mirados = (lang: "es" | "en" = "es"): string => String(TEXTOS_DE_OTRO_SORTEO[lang].otroMirados).replace("{n}", lang === "es" ? "2.000" : "2,000");
    const veces = (dice: string): number => (document.querySelector("main")?.textContent ?? "").split(dice).length - 1;

    it("el cartel verde queda como siempre y afuera, una sola vez, dice hasta dónde se miró, en los dos idiomas", async () => {
      // El 4 repite la lista y queda antes de lo que se lee, igual que el 5.
      await conElContrato(2_006, { id: 4, listHash: huella(5) });
      const { T } = await import("./i18n");
      await vi.waitFor(() => expect(razon()).toBe("Miramos los 2.000 sorteos más nuevos y en ellos esta lista no se repite."), { timeout: 20_000 });
      expect(clase()).toBe("verdict ok");
      conSellos();
      expect(detalle()).toBe(T.es.vVerdictOkChainDetailTest);
      expect(veces(mirados())).toBe(1);
      expect(document.getElementById("v-seals-since")?.textContent).toBe(T.es.vSealsMany);
      (await import("./idioma")).setLang("en");
      expect(detalle()).toBe(T.en.vVerdictOkChainDetailTest);
      expect(razon()).toBe("We checked the 2,000 newest draws and this list is not repeated in them.");
      expect(veces(mirados("en"))).toBe(1);
    });

    it("si uno de la misma cuenta repite la lista entre los que se leyeron, manda el aviso de siempre", async () => {
      await conElContrato(2_006, { id: 2_000, listHash: huella(5) });
      await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroUno).replace("{id}", "2000")), { timeout: 20_000 });
      expect(clase()).toBe("verdict partial");
      expect(veces(mirados())).toBe(0);
    });

    it("si otra cuenta la selló después, sigue diciendo entre cuáles se buscó, y no que la lista no se repite", async () => {
      await conElContrato(2_006, { id: 2_000, listHash: huella(5), organizer: "GCKFBEIYV2U22IO2BJ4KVJOIP7XPWQGQFKKWXR6DOSJBV7STMAQSMTGG" });
      await vi.waitFor(() => expect(document.getElementById("v-seals-list")?.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroDespues), { timeout: 20_000 });
      expect(clase()).toBe("verdict ok");
      expect(razon()).toBe("Buscamos listas repetidas solo entre los 2.000 sorteos más nuevos.");
    });

    it("con el sorteo adentro de lo que se leyó y otro con la misma cantidad de gente, dice las dos cosas", async () => {
      await conElContrato(2_004, { id: 9 });
      const { T } = await import("./i18n");
      await vi.waitFor(() => expect(razon()).toBe(`${T.es.vSealsSameCountWhy} ${mirados()}`), { timeout: 20_000 });
      expect(clase()).toBe("verdict ok");
    });

    it("si se leyeron todos, dice lo de siempre", async () => {
      await conElContrato(2_000);
      const { T } = await import("./i18n");
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      await vi.waitFor(() => expect(razon()).toBe(T.es.vSealsOnly));
      expect(veces(mirados())).toBe(0);
    });

    it("con el historial de testigo, lo mismo: el verde de siempre y la línea afuera", async () => {
      h.delContrato = { raffles: [], truncated: true, elsewhere: [], cercanos: [], despues: [] };
      await abrir({ consulta: "?noche=0", delHistorial: true });
      await vi.waitFor(() => expect(razon()).toBe(mirados()), { timeout: 20_000 });
      expect(clase()).toBe("verdict ok");
      expect(veces(mirados())).toBe(1);
    });
  });

  describe("cuando la lectura falla", () => {
    const razon = (): string => (document.getElementById("v-otros")?.hidden === false ? (document.getElementById("v-otros")?.textContent ?? "") : "");

    it("si falla entera, el verde queda y una línea dice que no se pudo mirar, en los dos idiomas", async () => {
      h.deVerdad = true;
      vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
      await abrir({ consulta: "?noche=0" });
      await vi.waitFor(() => expect(razon()).toBe("No pudimos mirar si con esta lista se hizo otro sorteo."), { timeout: 20_000 });
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      // A la vista: afuera de la sección de los otros sellos, que en la cara nueva está plegada.
      expect(document.getElementById("sec-seals")?.style.display).toBe("none");
      (await import("./idioma")).setLang("en");
      expect(razon()).toBe("Could not check whether this list was used in another draw.");
    });

    it("con el historial de testigo, también lo dice", async () => {
      h.delContrato = null;
      await abrir({ consulta: "?noche=0", delHistorial: true });
      await vi.waitFor(() => expect(razon()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroSinMirar), { timeout: 20_000 });
      expect(clase()).toBe("verdict ok");
    });
  });

  it("con varios, dice cuántos y el botón lleva a la lista de todos", async () => {
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(6, 600), otra(7, 900)] });
    const { T } = await import("./i18n");
    await vi.waitFor(() => expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroVarios).replace("{n}", "2")), { timeout: 20_000 });
    await vi.waitFor(() => expect(document.querySelector("#verdict-otros button")?.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroVerTodos));
    expect(document.querySelector("#verdict-otros a")).toBeNull();
  });

  describe("cuando la búsqueda tarda más que la espera", () => {
    /** Abre con una búsqueda que no contesta hasta que se la suelta, y espera a que se venza la espera. */
    async function hastaQueSeVence(o: Omit<Parameters<typeof abrir>[0], "consulta">): Promise<() => void> {
      let soltar = (): void => undefined;
      h.demora = new Promise<void>((s) => (soltar = s));
      await abrir({ consulta: "?noche=0", ...o });
      await vi.waitFor(() => expect(document.body.dataset.sellos).toBe("vencidos"), { timeout: 20_000 });
      return soltar;
    }

    it("dice lo que ya se sabe y que todavía busca, nunca el verde, y si aparece otro sorteo pasa una sola vez a amarillo", async () => {
      const vistos = colores();
      const soltar = await hastaQueSeVence({ sellos: [raffle(5, 0), otra(6, 600)] });
      const { T } = await import("./i18n");
      const { setLang } = await import("./idioma");
      const cartel = (): string[] => [clase(), document.getElementById("verdict-kicker")?.textContent ?? "", titular(), detalle()];
      for (const lang of ["en", "es"] as const) {
        setLang(lang);
        const dicen = TEXTOS_DE_OTRO_SORTEO[lang];
        // Es de Prueba, y eso lo dice el rótulo en cualquier estado. Que todavía se busca lo dicen el titular y el detalle.
        expect(cartel()).toEqual(["verdict working", T[lang].msgPrueba, dicen.otroBuscando, dicen.otroBuscandoDetalle]);
      }
      soltar();
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"));
      expect(titular()).toBe(T.es.vVerdictSealedAgain);
      expect(document.body.dataset.sellos).toBe("mirados");
      expect(vistos).not.toContain("verdict ok");
    });

    it("si no hay otro, recién ahí sale el verde", async () => {
      const soltar = await hastaQueSeVence({ sellos: [raffle(5, 0)] });
      expect(clase()).toBe("verdict working");
      soltar();
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"));
      expect(document.body.dataset.sellos).toBe("mirados");
    });

    it("con el historial de testigo, lo mismo", async () => {
      const vistos = colores();
      h.delContrato = { raffles: [otra(6, 600)], truncated: false, elsewhere: [], cercanos: [] };
      const soltar = await hastaQueSeVence({ delHistorial: true });
      expect([clase(), titular()]).toEqual(["verdict working", TEXTOS_DE_OTRO_SORTEO.es.otroBuscando]);
      soltar();
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"));
      expect(vistos).not.toContain("verdict ok");
    });
  });

  it("con una búsqueda que contesta a tiempo, el verde sale sin pasar por el cartel de que todavía se busca", async () => {
    const pasos: (string | undefined)[] = [];
    ojo = new MutationObserver(() => pasos.push(document.body.dataset.sellos));
    ojo.observe(document.body, { attributes: true, attributeFilter: ["data-sellos"] });
    await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(pasos).not.toContain("vencidos");
  });

  describe("cuando lo que se cerró con la lista dice que no es el primer sorteo", () => {
    /** El sorteo 5, con este texto guardado en su sello. */
    const conElTexto = (meta: string): void => {
      h.cambios = { registro: { wasm: null, siguiente: null, resultado: null, sello: { id: "5", organizer: ANA, listHash: huella(5), round: 30_000_005, sealedAt: T0, count: NOMBRES.length, numWinners: 1, drawn: true, meta } } };
    };
    afterEach(() => void (h.cambios = {}));

    it("no da el verde aunque la búsqueda no encuentre nada, y dice por qué, en los dos idiomas", async () => {
      const vistos = colores();
      conElTexto("1 book (draw 2: a book for someone who did not get a place)");
      await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"), { timeout: 20_000 });
      expect([titular(), detalle()]).toEqual([TEXTOS_DE_OTRO_SORTEO.es.otroNoEsElPrimero, String(TEXTOS_DE_OTRO_SORTEO.es.otroNoEsElPrimeroDetalle).replace("{n}", "2")]);
      expect(vistos).not.toContain("verdict ok");
      (await import("./idioma")).setLang("en");
      expect([titular(), detalle()]).toEqual([TEXTOS_DE_OTRO_SORTEO.en.otroNoEsElPrimero, String(TEXTOS_DE_OTRO_SORTEO.en.otroNoEsElPrimeroDetalle).replace("{n}", "2")]);
    });

    it("tampoco si la red no contesta, y dice además que no se pudo mirar", async () => {
      h.deVerdad = true;
      conElTexto("Un libro (sorteo 3: faltaba gente) (gana 1, después 2 suplentes)");
      vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
      await abrir({ consulta: "?noche=0" });
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"), { timeout: 20_000 });
      expect(detalle()).toContain("es el sorteo 3");
      expect(document.getElementById("v-otros")?.textContent).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroSinMirar);
    });

    it("si la búsqueda encuentra el otro, manda ese aviso, que dice cuál es", async () => {
      conElTexto("Un libro (sorteo 2: faltaba gente)");
      await abrir({ consulta: "?noche=0", sellos: [raffle(5, 0), otra(4, -600)] });
      const { T } = await import("./i18n");
      await vi.waitFor(() => expect(titular()).toBe(T.es.vVerdictSealedAgain), { timeout: 20_000 });
      expect(detalle()).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroUno).replace("{id}", "4"));
    });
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
