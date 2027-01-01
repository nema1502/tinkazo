// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { T } from "./i18n";
import { ESPERA_DEL_VEREDICTO_MS } from "./noche-buscar";
import { TEXTOS_DE_LA_NOCHE, TEXTOS_SIN_LA_NOCHE } from "./noche-textos";
import { TEXTOS_DE_OTRO_SORTEO } from "./otro-sorteo-textos";
import type { SorteoDeOtraParte } from "./protocol/noche";
import type { Proof } from "./protocol/proof";
import type { Motivo, Revision } from "./protocol/verificacion";
import type { ErrorDelHistorial } from "./stellar/historial";
import type { ChainRaffle } from "./stellar/seals";
import { contratosOficiales } from "./stellar/oficiales";
import { HORIZON_URLS } from "./stellar/config";
import { LOGO_DE_PRUEBA } from "./logo-guardado";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/**
 * La página del evento de verdad (su HTML con los textos del armado y `evento.ts`), con y sin la noche completa a la vista.
 * De mentira solo lo que sale a la red: la revisión de cada sorteo (que la cadena lo atestigua), lo que guarda el contrato
 * y cualquier pedido. Un sorteo de la misma cuenta que no está en el enlace pone la página en amarillo, y una parte de un evento
 * que no nombra a las otras no acusa. Apagada con `?noche=0`, no se pide nada nuevo ni se pinta Esa noche, y tampoco hay verde.
 */

const h = vi.hoisted(() => ({
  /** Lo que guarda el contrato esa noche. */
  todos: [] as unknown[],
  /** El sello de cada número del enlace, tal como lo atestigua la cadena. */
  sellos: new Map<string, { organizer: string; listHash: string; round: number; sealedAt: number }>(),
  /** El contrato ya no guarda los sorteos: los atestigua el historial de la transacción de su sello. */
  delHistorial: false,
  /** Los números que la página no pudo comprobar: la cadena no contestó por ellos. */
  sinRed: new Set<string>(),
  /** El número público de estos no llegó: no se pudo rehacer quién ganó. */
  sinRonda: new Set<string>(),
  /** Sin conexión de punta a punta: ni la cadena ni el número público contestaron. */
  sinNada: false,
  /** De esos sin número público, el contrato sí contestó: su sello se leyó. */
  conSuSello: false,
  /** De esos, el contrato ya no guarda el sello y el historial contestó esto. */
  sinHistorial: null as ErrorDelHistorial | null,
  /** Los números que el contrato no tiene: la cadena contesta que no están. */
  noEstan: new Set<string>(),
  /** El premio que quedó sellado, si no es ninguno, y cuántas personas ganan. */
  premio: "",
  ganan: 1,
  /** Los números cuya lista no es la sellada: no cuadran. */
  malos: new Set<string>(),
  /** Por qué no cuadran los de `malos`. */
  porque: "lista-cambiada" as Motivo,
  /** Cómo sale la lectura del contrato: entera, cortada por el tope de lectura, o con error. */
  lectura: "entera" as "entera" | "cortada" | "falla",
  /** La lectura del historial tarda hasta que la prueba suelta las de `esperando`. */
  historialDemorado: false,
  /** Las lecturas que esperan. */
  esperando: [] as Array<() => void>,
  /** Lo que devuelve la lectura de la noche en el historial, en vez de pedírselo a la red. */
  historial: null as unknown,
  /** La hora desde la que un evento entero cuenta como uno, en segundos: la prueba la pone antes o después de su evento. */
  desde: 0,
}));

vi.mock("./evento-desde", () => ({
  get EVENTO_COMO_UNO_DESDE_S() {
    return h.desde;
  },
}));

vi.mock("./protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("./stellar/registro", () => ({ leerRegistros: async () => new Map() }));
vi.mock("./stellar/seals", async (orig) => ({
  ...(await orig<typeof import("./stellar/seals")>()),
  escanearContrato: async (contrato: string) => {
    if (h.lectura === "falla") throw new Error("rpc");
    return { todos: (h.todos as ChainRaffle[]).filter((x) => x.contract === contrato), truncated: h.lectura === "cortada" };
  },
}));
vi.mock("./stellar/historial-noche", async (orig) => {
  const real = await orig<typeof import("./stellar/historial-noche")>();
  return {
    ...real,
    nocheDeLaCuentaEnElHistorial: async (op: Parameters<typeof real.nocheDeLaCuentaEnElHistorial>[0]) => {
      if (h.historialDemorado) await new Promise<void>((suelta) => h.esperando.push(suelta));
      return (h.historial as Awaited<ReturnType<typeof real.nocheDeLaCuentaEnElHistorial>> | null) ?? real.nocheDeLaCuentaEnElHistorial(op);
    },
  };
});
// La revisión de cada sorteo, como si la cadena lo atestiguara: lo que se prueba acá es lo que la página hace con eso.
vi.mock("./protocol/verificacion", async (orig) => {
  const real = await orig<typeof import("./protocol/verificacion")>();
  const revisar = async (p: Proof): Promise<Revision> => {
    const ancla = real.anclaDe(p);
    const s = h.sellos.get(String(p.id));
    if (h.sinRed.has(String(p.id))) {
      const sinCadena: Revision = {
        veredicto: "sin-red",
        motivos: [],
        falta: h.sinHistorial ? "sin-historial" : h.sinRonda.has(String(p.id)) && !h.sinNada ? "sin-ronda" : "sin-cadena",
        ancla,
        nombres: [...p.names],
        huella: s?.listHash ?? "0".repeat(64),
        ronda: p.round,
        firma: h.sinRonda.has(String(p.id)) ? null : "ab".repeat(48),
        firmaOk: !h.sinRonda.has(String(p.id)),
        semilla: "cd".repeat(32),
        k: 1,
        ganadores: h.sinRonda.has(String(p.id)) ? [] : [0],
        registro: h.conSuSello && s ? { wasm: null, siguiente: null, resultado: null, sello: { id: String(p.id), count: p.names.length, numWinners: h.ganan, meta: h.premio, drawn: true, ...s } } : null,
        fuente: "estado",
        historial: h.sinHistorial ? { ok: false, error: h.sinHistorial } : null,
      };
      return sinCadena;
    }
    const sello = s ? { id: String(p.id), count: p.names.length, numWinners: h.ganan, meta: h.premio, drawn: true, ...s } : null;
    const comun: Omit<Revision, "registro" | "fuente" | "historial"> = {
      veredicto: "verde",
      motivos: [],
      falta: null,
      ancla,
      nombres: [...p.names],
      huella: s?.listHash ?? "0".repeat(64),
      ronda: p.round,
      firma: "ab".repeat(48),
      firmaOk: true,
      semilla: "cd".repeat(32),
      k: h.ganan,
      ganadores: Array.from({ length: h.ganan }, (_, i) => i),
    };
    if (h.delHistorial && s && ancla.tipo === "oficial") {
      const delSello = { ...s, count: p.names.length, numWinners: 1, meta: "", contractId: ancla.contrato.contractId, closedAt: s.sealedAt, ledger: 900 };
      const testigo = { ...delSello, hash: "e".repeat(64), hashInterior: "e".repeat(64) };
      return { ...comun, registro: null, fuente: "historial", historial: { ok: true, sello: testigo } };
    }
    if (h.noEstan.has(String(p.id))) {
      return { ...comun, veredicto: "falta", falta: "sin-sello", registro: { wasm: null, siguiente: null, sello: null, resultado: null }, fuente: "estado", historial: null };
    }
    if (h.malos.has(String(p.id))) {
      const otra: Revision = { ...comun, veredicto: "mal", motivos: [h.porque], huella: "f".repeat(64), registro: { wasm: null, siguiente: null, sello, resultado: null }, fuente: "estado", historial: null };
      return otra;
    }
    return { ...comun, registro: { wasm: null, siguiente: null, sello, resultado: null }, fuente: "estado", historial: null };
  };
  return { ...real, revisarComprobante: revisar };
});

const OFICIAL = contratosOficiales("testnet").find((c) => c.vigente);
const CONTRATO = OFICIAL?.contractId as string;
/** Un contrato anterior de Tinkazo: numera sus sorteos desde el 1, igual que el de hoy. */
const OTRO_CONTRATO = contratosOficiales("testnet").find((c) => !c.vigente)?.contractId as string;
const ANA = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";
const NOMBRES = ["Ana Quispe", "Beto Mamani", "Nora Choque"];
/** Una hora atrás: el contrato todavía guarda toda la noche. */
const T0 = Math.floor(Date.now() / 1000) - 3600;
/** Una lista con códigos (docs/lista-con-codigos.md), y otra de la misma gente en otro sorteo. */
const CODIGOS = ["7ZK2Q0M4XW9RPA3JTB6HVN1CGD8SEFY5", "3HVN1CGD8SEFY57ZK2Q0M4XW9RPAJTB6"];
const OTROS_CODIGOS = ["9RPA3JTB6HVN1CGD8SEFY57ZK2Q0M4XW", "1CGD8SEFY57ZK2Q0M4XW9RPA3JTB6HVN"];
const huella = (n: number): string => n.toString(16).padStart(64, "0");

const raffle = (id: number, en: number): ChainRaffle => ({
  id: String(id),
  contract: CONTRATO,
  organizer: ANA,
  listHash: huella(id),
  count: NOMBRES.length,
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
async function montarPagina(f: string, caraNueva = false): Promise<void> {
  const deHoy = readFileSync(join(process.cwd(), f), "utf8");
  const leida = new DOMParser().parseFromString(caraNueva ? (paginaNueva(f, deHoy, {}, { ...T.es, ...TEXTOS_SITIO.es }) ?? "") : deHoy, "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = await textosDelArmado(f);
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
}

let pedidos: string[] = [];

const deVerdad = globalThis.setTimeout, pausas: ReturnType<typeof setTimeout>[] = [];
/**
 * La página que abrió una prueba sigue mirando la noche cuando la prueba termina, y pintaría lo suyo sobre la que abre la siguiente. Se
 * frenan sus relojes y se espera lo que estaba bajando, así no queda nada que la despierte.
 */
async function apagarLaPagina(): Promise<void> {
  for (let vez = 0; vez < 3; vez++) {
    for (const suelta of h.esperando.splice(0)) suelta();
    for (const id of pausas.splice(0)) clearTimeout(id);
    await vi.dynamicImportSettled();
    await new Promise((ya) => deVerdad(ya));
  }
}

/**
 * Abre la página del evento con sus sorteos anclados (por defecto, solo el número 5) y lo que el contrato guarda esa noche.
 * `sinRed`: los que la página no pudo comprobar.
 */
async function abrirEvento(o: {
  titulo: string;
  consulta: string;
  todos: ChainRaffle[];
  delHistorial?: boolean;
  ids?: number[];
  sinRed?: number[];
  sinRonda?: number[];
  malos?: number[];
  porque?: Motivo;
  /** Los números del enlace que son de otro contrato de Tinkazo. */
  delOtroContrato?: number[];
  noEstan?: number[];
  sinNada?: boolean;
  conSuSello?: boolean;
  sinHistorial?: ErrorDelHistorial;
  /** Quién dice el enlace que ganó: si no se da, quien sale de verdad. */
  dice?: string;
  /** El premio que dice el enlace y el que quedó sellado, y cuántas personas ganan. */
  premioDelEnlace?: string;
  premio?: string;
  ganan?: number;
  /** Lo que pasó antes de llegar a esta página, con la dirección ya puesta. */
  antes?: (ruta: string) => Promise<void>;
  lectura?: "entera" | "cortada" | "falla";
  historial?: unknown;
  demorarHistorial?: boolean;
  /** Los sorteos que el enlace dice que van en otras partes del evento. */
  otras?: SorteoDeOtraParte[];
  /** La lista de cada número del enlace; sin ella, la de siempre. */
  listas?: Record<number, string[]>;
  show?: string;
  /** Con el cuerpo de la cara nueva del sitio. */
  caraNueva?: boolean;
  /** Los números cuyo show esta persona todavía no vio. Los demás ya los vio, y la página los dice como siempre. */
  sinVer?: number[];
}): Promise<void> {
  await apagarLaPagina();
  h.todos = o.todos;
  h.lectura = o.lectura ?? "entera";
  h.historial = o.historial ?? null;
  h.historialDemorado = o.demorarHistorial === true;
  h.delHistorial = o.delHistorial === true;
  h.sinRed = new Set([...(o.sinRed ?? []), ...(o.sinRonda ?? [])].map(String));
  h.sinRonda = new Set((o.sinRonda ?? []).map(String));
  h.malos = new Set((o.malos ?? []).map(String));
  h.porque = o.porque ?? "lista-cambiada";
  h.noEstan = new Set((o.noEstan ?? []).map(String));
  h.sinNada = o.sinNada === true;
  h.conSuSello = o.conSuSello === true;
  h.sinHistorial = o.sinHistorial ?? null;
  h.premio = o.premio ?? "";
  h.ganan = o.ganan ?? 1;
  const ids = o.ids ?? [5];
  for (const id of ids) h.sellos.set(String(id), { organizer: ANA, listHash: huella(id), round: 30_000_000 + id, sealedAt: T0 + (id - 5) * 600 });
  localStorage.setItem("tinkazo.shows-vistos", JSON.stringify(ids.filter((id) => !o.sinVer?.includes(id)).map((id) => `${30_000_000 + id}:${huella(id)}:${h.ganan}`)));
  const { encodeEvento } = await import("./protocol/evento");
  const sorteo = (id: number) => ({
    show: o.show,
    v: 1,
    names: o.listas?.[id] ?? NOMBRES,
    round: 30_000_000 + id,
    signature: "ab".repeat(48),
    prize: o.premioDelEnlace ?? "Una mochila",
    net: "testnet",
    contract: o.delOtroContrato?.includes(id) ? OTRO_CONTRATO : CONTRATO,
    id: String(id),
    ganadores: o.dice ? [o.dice] : (o.listas?.[id] ?? NOMBRES).slice(0, h.ganan),
  });
  const hash = await encodeEvento(o.titulo, ids.map(sorteo), o.otras ?? []);
  history.replaceState(null, "", `/evento.html${o.consulta}${hash.startsWith("#") ? hash : `#${hash}`}`);
  await o.antes?.(location.pathname + location.hash);
  await montarPagina("evento.html", o.caraNueva);
  await import("./evento");
}

const titular = (): string => document.getElementById("ev-veredicto-t")?.textContent ?? "";
const clase = (): string => document.getElementById("ev-veredicto")?.className ?? "";

/** El show no baja: la página queda como la ve quien todavía no vio ninguno. */
const sinElShow = (): void => void vi.doMock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir: () => Promise.reject(new Error("sin red")) }));
beforeEach(() => {
  vi.resetModules();
  vi.doUnmock("./ui/reproducir-show");
  localStorage.clear();
  sessionStorage.clear();
  // La página en español, sea cual sea el idioma del navegador de la prueba.
  localStorage.setItem("tinkazo.lang", "es");
  pedidos = [];
  h.esperando = [];
  globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    const id = deVerdad(f, ms, ...a);
    pausas.push(id);
    return id;
  }) as typeof setTimeout;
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
  // Una lectura demorada que la prueba no soltó no se queda colgada.
  await apagarLaPagina();
  globalThis.setTimeout = deVerdad;
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe("la página del evento con la noche a la vista", () => {
  it.each(["1:wheel.0", "1:wheel.1", undefined])("la escena %s no cambia la revisión, y el que ya se vio se puede ver de nuevo desde Lo que se comprobó", async show => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)], show });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    // Lo de volver a verlo baja aparte. Sin video en este aparato, va adentro de Lo que se comprobó. Si el enlace no dice un juego que sirva, va uno de la casa.
    await vi.waitFor(() => expect([...document.querySelectorAll(".ev-sorteo > .body > .vd-lugar > [data-repeticion]")].map((b) => b.textContent)).toEqual(["Ver el show"]));
    expect(document.querySelector("#ev-veredicto [data-repeticion]")).toBeNull();
    // Con o sin la repetición, el renglón del comprobante cierra la tarjeta: por ese lugar lo encuentra la cara nueva.
    expect(document.querySelector(".ev-sorteo > .body")?.lastElementChild?.matches(".row:has(a)")).toBe(true);
  });
  it("si Ver el show baja con las tarjetas ya vestidas, igual entra en cada una, y el comprobante sigue a la vista", async () => {
    let llega = (): void => undefined;
    const baje = new Promise<void>((r) => (llega = r));
    vi.doMock("./ui/ofrecer-repeticion", async (de) => (await baje, de()));
    try {
      await abrirEvento({ titulo: "Meetup", consulta: "", caraNueva: true, todos: [raffle(5, 0)], show: "1:wheel.0" });
      await import("./sitio/evento");
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      await vi.waitFor(() => expect(document.querySelector(".ev-sorteo > details.s-mas > .body")).not.toBeNull());
      expect(document.querySelector("[data-repeticion]")).toBeNull();
      llega();
      await vi.waitFor(() => expect(document.querySelector(".s-mas > .body [data-repeticion]")?.textContent).toBe("Ver el show"));
      // A la vista queda un solo botón, el de siempre: dos teclas de show juntas, con la de la página, se confunden.
      expect([...document.querySelectorAll(".ev-sorteo > .row > *")].map((x) => x.textContent)).toEqual(["Ver su comprobante"]);
    } finally {
      vi.doUnmock("./ui/ofrecer-repeticion");
    }
  });
  it.each([["1:wheel.0.1", "wheel"], [undefined, null]])("con suplentes, el show (%s) corona solo a quienes ganaron, y la tarjeta los dice aparte", async (show, juego) => {
    // Lo que dice la página cuando el show arranca, antes de que se sepa nada.
    let decia: string | null | undefined;
    const pedido = vi.fn(async (..._: unknown[]) => ((decia = document.getElementById("ev-lista")?.textContent), true)), gente = ["Ana Quispe", "Beto Mamani", "Nora Choque", "Dani Flores"];
    vi.doMock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir: pedido }));
    try {
      const premio = "Libros (ganan las primeras 2 personas distintas, la siguiente es suplente)";
      await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)], show, premio, ganan: 3, listas: { 5: gente }, sinVer: [5] });
      await vi.waitFor(() => expect(pedido).toHaveBeenCalledOnce(), { timeout: 20_000 });
      expect(decia).toContain("Libros");
      expect(decia).not.toMatch(/Ana|Beto|Nora|primeras 2/);
      const [visto] = pedido.mock.calls[0]?.[0] as [{ r: Revision; premio: string; plan: { juego: string; puestos: number[] }[]; suplentes: number[] }];
      expect([visto.r.ganadores, visto.suplentes, visto.premio, visto.plan.flatMap((e) => e.puestos)]).toEqual([[0, 1], [2], "Libros", [0, 1]]);
      if (juego) expect(visto.plan.map((e) => e.juego)).toEqual([juego]);
      const gana = await vi.waitFor(() => {
        const p = document.querySelector(".ev-gana");
        if (!p) throw new Error("todavía no dice quién ganó");
        return p;
      });
      expect([...gana.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["Ana Quispe, Beto Mamani"]);
      expect(gana.querySelector(".ev-suplentes")?.textContent).toBe("Suplente Nora Choque");
      expect(document.querySelector(".ev-sorteo h2")?.textContent).toBe("Libros");
    } finally {
      vi.doUnmock("./ui/reproducir-show");
    }
  });
  it("con la cara nueva los suplentes van después del premio, que es de quien ganó", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", caraNueva: true, todos: [raffle(5, 0)], premio: "Una bici (gana la primera persona, la siguiente es suplente)", ganan: 2, listas: { 5: ["Ana Quispe", "Nora Choque", "Dani Flores"] } });
    await import("./sitio/evento");
    const aparte = await vi.waitFor(() => {
      const p = document.querySelector(".ev-sorteo > .ev-suplentes");
      if (!p) throw new Error("todavía no dice los suplentes");
      return p;
    }, { timeout: 20_000 });
    expect([aparte.textContent, document.querySelector(".ev-gana")?.textContent?.trim()]).toEqual(["Suplente Nora Choque", "Ganó Ana Quispe"]);
    // Se lee en el orden de la hoja: quien ganó, su premio y recién ahí los suplentes.
    const hoja = readFileSync("src/sitio/evento.css", "utf8"), lugar = (regla: RegExp) => Number(regla.exec(hoja)?.[1]);
    expect([lugar(/\.ev-sorteo > \.ev-gana \{[^}]*order: (\d)/), lugar(/\.ev-sorteo > \.head \{[^}]*order: (\d)/), lugar(/\.ev-suplentes \{[^}]*order: (\d)/)]).toEqual([1, 2, 2]);
    expect((document.querySelector(".ev-sorteo > .head") as Element).compareDocumentPosition(aparte) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it.each([
    ["lo siguió en vivo con este aparato", [["testnet:" + CONTRATO + ":5", [0]]], true],
    ["siguió otro sorteo", [["testnet:" + CONTRATO + ":6", [0]]], false],
    ["no vio ese premio", [["testnet:" + CONTRATO + ":5", [1]]], false],
  ])("a quien %s, %j, se le dice o no quién ganó", async (_, anotado, dice) => {
    sinElShow();
    localStorage.setItem("tinkazo.vistos", JSON.stringify(anotado));
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)], sinVer: [5] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect([document.querySelector(".ev-gana b")?.textContent ?? null, document.querySelector("[data-ver]") === null]).toEqual([dice ? NOMBRES[0] : null, dice]);
  });
  it.each(["red-caida", "respuesta-invalida", "no-encontrada", "fuera-de-ventana"] as const)("si el historial contestó %s, uno sin ver ofrece su comprobante, que muestra el show antes de nombrar a nadie", async (sinHistorial) => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)], sinRed: [5], sinHistorial, sinVer: [5] });
    await vi.waitFor(() => expect(clase()).toBe("verdict partial"), { timeout: 20_000 });
    expect(document.querySelectorAll(".ev-sorteo a[href*='/verificar']")).toHaveLength(1);
    expect(document.querySelector(".ev-gana b")).toBeNull();
  });
  it("si la red no dejó mirar uno y otro está en rojo, no hay Comprobar de nuevo: los dos tienen su comprobante", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 5], todos: [raffle(5, 0)], sinRed: [5], sinVer: [5] });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect([document.getElementById("ev-otra-vez")?.hidden, document.querySelectorAll(".ev-sorteo").length, document.querySelectorAll(".ev-sorteo a[href*='/verificar']").length]).toEqual([true, 2, 2]);
  });
  it("con la cara nueva del sitio también llega al veredicto y dice hasta dónde miró", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", caraNueva: true, lectura: "cortada", todos: [raffle(5, 0)] });
    expect(document.getElementById("s-escena")).not.toBeNull();
    await vi.waitFor(() => expect(document.getElementById("ev-otros")?.textContent).toBe("Miramos los 2.000 sorteos más nuevos y en ellos esta lista no se repite."), { timeout: 20_000 });
    expect(document.getElementById("ev-otros")?.hidden).toBe(false);
    expect(titular()).not.toBe(T.es.evTituloRevisando);
    expect(document.querySelectorAll(".ev-sorteo")).toHaveLength(1);
  });

  it("un sorteo de la misma cuenta esa noche que no está en el enlace deja el veredicto en amarillo y Esa noche dice que falta", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    const noche = document.getElementById("ev-noche") as HTMLElement;
    expect(noche.hidden).toBe(false);
    expect(noche.querySelectorAll("li.check.falta")).toHaveLength(1);
    expect(noche.textContent).toContain("#6");
  });

  it("un sorteo de tres horas antes: amarillo y con el texto tranquilo desde que el evento cuenta como uno, y sin color en un evento de antes", async () => {
    const temprano = [raffle(5, 0), raffle(6, -3 * 3600)];
    // El evento arrancó un minuto después de esa hora.
    h.desde = T0 - 60;
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: temprano });
    await vi.waitFor(() => expect(titular()).toBe("Los sorteos cuadran. Esta cuenta hizo otro más"), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toContain("puede ser de otro evento de la misma cuenta");
    expect(document.querySelector("#ev-noche li.check.falta")?.textContent).toContain("#6");

    // Y un minuto antes: lo mismo que decía cuando se compartió.
    vi.resetModules();
    h.desde = T0 + 60;
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: temprano });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
    expect(document.getElementById("ev-noche")?.textContent).toContain("#6");
    h.desde = 0;
  });

  it("sin ese sorteo, la noche cuadra y el veredicto queda en verde", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
  });

  it("un sorteo del enlace que no se pudo comprobar no se acusa: Esa noche dice que está y no se pudo comprobar", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], sinRed: [6], todos: [raffle(5, 0), raffle(6, 600)] });
    const sinComprobar = (TEXTOS_DE_LA_NOCHE.es.nocheSinComprobar as string).split("{h}")[0] as string;
    await vi.waitFor(() => expect(document.getElementById("ev-noche")?.textContent ?? "").toContain(sinComprobar), { timeout: 20_000 });
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
    expect(titular()).not.toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche);
  });

  it("una parte de un evento que no nombra a las otras no acusa, pero tampoco da la noche por vista: amarillo suave y sin verde", async () => {
    await abrirEvento({ titulo: "Meetup: Parte 1 de 2", consulta: "", todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(document.getElementById("ev-noche")?.textContent ?? "").toContain(TEXTOS_DE_LA_NOCHE.es.nocheParteSinOtras as string), { timeout: 20_000 });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloParteSola));
    expect(clase()).toBe("verdict partial");
    // No es la acusación del amarillo de siempre: el sorteo de esa noche sigue sin color.
    expect(titular()).not.toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
  });

  it("un sorteo que el enlace dice que va en otra parte no acusa, pero tampoco da la noche por vista: lo escribe quien arma el enlace", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), raffle(6, 600)], otras: [{ contract: CONTRATO, id: "6" }] });
    await vi.waitFor(() => expect(document.getElementById("ev-noche")?.textContent ?? "").toContain(TEXTOS_DE_LA_NOCHE.es.nocheOtraParteUna as string), { timeout: 20_000 });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloParteSola));
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toContain(TEXTOS_DE_LA_NOCHE.es.evDetalleOtrasPartes as string);
    expect(titular()).not.toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
  });

  it("un enlace que nombra otra parte que esa noche no existe queda en verde: no hay nada que ocultar", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)], otras: [{ contract: CONTRATO, id: "99" }] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
  });

  it("una parte que no nombra a las otras y no tiene otro sorteo esa noche queda en verde: no hay nada que ocultar", async () => {
    await abrirEvento({ titulo: "Meetup: Parte 1 de 2", consulta: "", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(titular()).toBe(T.es.evTituloOk);
  });

  it("si lo que falta se selló después del último del enlace, dice que puede ser otra tanda y que se pida el enlace de nuevo", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toContain(TEXTOS_DE_LA_NOCHE.es.evDetalleNocheDespues as string);

    // Uno de antes: el texto de siempre.
    vi.resetModules();
    h.desde = T0 - 3600;
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), raffle(4, -600)] });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNoche), { timeout: 20_000 });
    expect(document.getElementById("ev-detalle")?.textContent).toContain(TEXTOS_DE_LA_NOCHE.es.evDetalleNoche as string);
    h.desde = 0;
  });
});

describe("quién ganó en la página del evento", () => {
  const gano = (): string => [...document.querySelectorAll(".ev-gana")].map((p) => p.textContent ?? "").join(" ");
  let ojo: MutationObserver | null = null;
  afterEach(() => ojo?.disconnect());
  /** Guarda todo nombre que la página haya escrito como ganador, aunque lo saque después. */
  function mirarQuien(): string[] {
    const vistos: string[] = [];
    ojo = new MutationObserver(() => vistos.push(...[...document.querySelectorAll(".ev-gana b, .ev-gana bdi")].map((b) => b.textContent ?? "")));
    ojo.observe(document.body, { childList: true, subtree: true });
    return vistos;
  }

  it("con un sorteo que no cuadra no se escribe a nadie, ni mientras se mira", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", malos: [5], todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect(gano()).toBe(T.es.evSinQuienMal);
    expect(vistos).toEqual([]);
    // En rojo no dice que en Prueba sale igual de justo.
    expect(document.getElementById("ev-detalle")?.textContent).not.toContain(T.es.netTestHint);
  });

  it("con dos sorteos y uno cambiado, el honesto dice quién ganó y el otro no", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], malos: [6], listas: { 6: ["Zoe Rocha", "Beto Mamani"] }, todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(gano()).toContain(T.es.evSinQuienMal), { timeout: 20_000 });
    await vi.waitFor(() => expect(gano()).toContain("Ana Quispe"));
    expect(vistos).not.toContain("Zoe Rocha");
  });

  it("si el enlace dice que ganó otra persona, ese nombre no se escribe nunca", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", dice: "Nora Choque", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(gano()).toBe(T.es.evSinQuienMal), { timeout: 20_000 });
    expect(vistos).toEqual([]);
  });

  it("si el número público no llegó, dice que todavía no se pudo comprobar, sin un nombre", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", sinRonda: [5], todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(gano()).toBe(T.es.evSinQuienRed), { timeout: 20_000 });
    expect(vistos).toEqual([]);
  });

  it("con un número de sorteo que la cadena no tiene no se escribe a nadie: el enlace cierra solo y nadie lo atestigua", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", noEstan: [5], todos: [] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloFalta), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(gano()).toBe(T.es.evSinQuienFalta);
    expect(vistos).toEqual([]);
  });

  it("y lo técnico tampoco dice quién saldría de ese sorteo: la lista y el número los eligió quien armó el enlace", async () => {
    const alRehacerlo = String(T.es.evTechNombres).split("{a}")[0] as string, tarjeta = (): string => document.getElementById("ev-lista")?.textContent ?? "";
    for (const sinTestigo of [{ noEstan: [5], todos: [] }, { sinRed: [5], todos: [raffle(5, 0)] }]) {
      vi.resetModules();
      await abrirEvento({ titulo: "Meetup", consulta: "", dice: "Nora Choque", ...sinTestigo });
      await vi.waitFor(() => expect(gano()).toBe(T.es.evSinQuienMal), { timeout: 20_000 });
      expect(tarjeta()).not.toContain(alRehacerlo);
      expect(tarjeta()).not.toContain("Ana Quispe");
    }
  });

  it("con la cadena caída tampoco: dice que todavía no se pudo comprobar", async () => {
    const vistos = mirarQuien();
    await abrirEvento({ titulo: "Meetup", consulta: "", sinRed: [5], todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSinRed), { timeout: 20_000 });
    expect(gano()).toBe(T.es.evSinQuienRed);
    expect(vistos).toEqual([]);
  });

  it("sin conexión de punta a punta no acusa: falta comprobar, no es que no cuadre", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", sinRonda: [5], sinNada: true, todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSinRed), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(gano()).toBe(T.es.evSinQuienRed);
  });

  it("otro sorteo de esa lista que selló otra cuenta no pone su texto en la tarjeta ni trae botón", async () => {
    const ajeno = { ...raffle(4, -600), listHash: huella(5), prize: "Entrá a premios.example.org", organizer: `G${"B".repeat(55)}` };
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), ajeno] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
    const tarjeta = document.querySelector(".ev-sorteo") as HTMLElement;
    expect(tarjeta.textContent).toContain(String(T.es.evSelloOtraCuenta).replace("{id}", "4"));
    expect(tarjeta.textContent).toContain("Fue para 1 persona");
    expect(tarjeta.textContent).not.toContain("example.org");
    expect(tarjeta.querySelector(".ev-otro")).toBeNull();
  });

  it("si otra cuenta la selló después, el evento queda en verde y la tarjeta lo dice en una sola línea, en los dos idiomas", async () => {
    const ajeno = { listHash: huella(5), organizer: `G${"B".repeat(55)}`, prize: "Entrá a premios.example.org" };
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), { ...raffle(6, 600), ...ajeno }, { ...raffle(10, 900), ...ajeno }] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    const veces = (texto: string | undefined): number => (document.querySelector(".ev-sorteo")?.textContent ?? "").split(String(texto)).length - 1;
    expect(veces(TEXTOS_DE_OTRO_SORTEO.es.otroDespues)).toBe(1);
    expect(document.querySelector(".ev-sorteo")?.textContent).not.toMatch(/#6|#10|example\.org/);
    (await import("./idioma")).setLang("en");
    expect(clase()).toBe("verdict ok");
    expect(veces(TEXTOS_DE_OTRO_SORTEO.en.otroDespues)).toBe(1);
  });

  describe("hasta dónde se miraron los otros sorteos del contrato", () => {
    const linea = (): string => (document.getElementById("ev-otros")?.hidden === false ? (document.getElementById("ev-otros")?.textContent ?? "") : "");
    const otraCuenta = { listHash: huella(5), organizer: `G${"B".repeat(55)}` };

    it("con la lectura cortada lo dice una sola vez, debajo de la lista, en los dos idiomas", async () => {
      await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(linea()).toBe("Miramos los 2.000 sorteos más nuevos y en ellos esta lista no se repite."), { timeout: 20_000 });
      expect(document.getElementById("ev-lista")?.textContent).not.toContain("2.000");
      expect(document.getElementById("ev-veredicto")?.textContent).not.toContain("2.000");
      (await import("./idioma")).setLang("en");
      expect(linea()).toBe("We checked the 2,000 newest draws and this list is not repeated in them.");
    });

    it("si alguna lista del evento no se buscó, no dice que ninguna se repite: dice solo entre cuáles se buscó, en los dos idiomas", async () => {
      const ejemplo = [...HUELLAS_DE_EJEMPLO][0] as string;
      const dos = { titulo: "Meetup", consulta: "", lectura: "cortada" as const, ids: [5, 6], todos: [raffle(5, 0), raffle(6, 600)] };
      const casos: Partial<Parameters<typeof abrirEvento>[0]>[] = [
        { noEstan: [6] },
        { sinRed: [6] },
        { malos: [6] },
        { antes: async () => void h.sellos.set("6", { organizer: ANA, listHash: ejemplo, round: 30_000_006, sealedAt: T0 + 600 }) },
      ];
      for (const caso of casos) {
        vi.resetModules();
        await abrirEvento({ ...dos, ...caso });
        await vi.waitFor(() => expect(linea()).toBe("Buscamos listas repetidas solo entre los 2.000 sorteos más nuevos."), { timeout: 20_000 });
        (await import("./idioma")).setLang("en");
        expect(linea()).toBe("We looked for repeated lists only in the 2,000 newest draws.");
        localStorage.setItem("tinkazo.lang", "es");
      }
      vi.resetModules();
      await abrirEvento(dos);
      await vi.waitFor(() => expect(linea()).toBe("Miramos los 2.000 sorteos más nuevos y en ellos estas listas no se repiten fuera de este evento."), { timeout: 20_000 });
    });

    it("un sello posterior de otra cuenta no la calla: dice entre cuáles se buscó", async () => {
      await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", todos: [raffle(5, 0), { ...raffle(6, 600), ...otraCuenta }] });
      await vi.waitFor(() => expect(document.querySelector(".ev-sorteo")?.textContent).toContain(TEXTOS_DE_OTRO_SORTEO.es.otroDespues), { timeout: 20_000 });
      expect(linea()).toBe("Buscamos listas repetidas solo entre los 2.000 sorteos más nuevos.");
    });

    it("si algo se repite, manda el aviso de la tarjeta, y sin cortar no dice nada", async () => {
      await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", todos: [raffle(5, 0), { ...raffle(6, 600), listHash: huella(5) }] });
      await vi.waitFor(() => expect(clase()).toBe("verdict partial"), { timeout: 20_000 });
      expect(linea()).toBe("");
      vi.resetModules();
      await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
      expect(linea()).toBe("");
    });

    it("si no se pudo leer el contrato, dice que no se pudo mirar", async () => {
      await abrirEvento({ titulo: "Meetup", consulta: "?noche=0", lectura: "falla", todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(linea()).toBe(TEXTOS_DE_OTRO_SORTEO.es.otroSinMirar), { timeout: 20_000 });
    });

    describe("con códigos, que en cada sorteo son otros", () => {
      const { es, en } = TEXTOS_DE_OTRO_SORTEO;
      const algunas = (l: Record<string, string>, n: string): string => (l.otroMiradosAlgunas as string).replace("{n}", n);

      it("dice que no se puede saber si esta gente estuvo en otro sorteo, en los dos idiomas", async () => {
        await abrirEvento({ titulo: "Meetup", consulta: "", listas: { 5: CODIGOS }, todos: [raffle(5, 0)] });
        await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
        expect(linea()).toBe(es.otroConCodigos);
        (await import("./idioma")).setLang("en");
        expect(linea()).toBe(en.otroConCodigos);
      });

      it("con la lectura cortada no dice que la lista no se repite, y alcanza con que una del evento los tenga", async () => {
        await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", listas: { 5: CODIGOS }, todos: [raffle(5, 0)] });
        await vi.waitFor(() => expect(linea()).toBe(`${algunas(es, "2.000")} ${es.otroConCodigos}`), { timeout: 20_000 });
        vi.resetModules();
        await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", ids: [5, 6], listas: { 6: CODIGOS }, todos: [raffle(5, 0), raffle(6, 600)] });
        await vi.waitFor(() => expect(linea()).toBe(`${algunas(es, "2.000")} ${es.otroConCodigosVarios}`), { timeout: 20_000 });
        (await import("./idioma")).setLang("en");
        expect(linea()).toBe(`${algunas(en, "2,000")} ${en.otroConCodigosVarios}`);
      });

      it("si no se pudo leer el contrato, dice las dos cosas", async () => {
        await abrirEvento({ titulo: "Meetup", consulta: "?noche=0", lectura: "falla", listas: { 5: CODIGOS }, todos: [raffle(5, 0)] });
        await vi.waitFor(() => expect(linea()).toBe(`${es.otroSinMirar} ${es.otroConCodigos}`), { timeout: 20_000 });
      });
    });
  });

  it("si con esa lista se hizo un Amigo secreto, lo dice y no da el enlace: sería el reparto entero", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), { ...raffle(6, 600), listHash: huella(5), prize: "Amigo secreto", numWinners: NOMBRES.length }] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
    const tarjeta = document.querySelector(".ev-sorteo") as HTMLElement;
    expect(tarjeta.textContent).toContain("Fue un Amigo secreto");
    expect(tarjeta.querySelector(".ev-otro")).toBeNull();
  });

  it("otro sorteo con la misma lista se cuenta sin rojo: qué se sorteó y un botón para verlo", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), { ...raffle(6, 600), listHash: huella(5), prize: "Termo" }] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    const tarjeta = document.querySelector(".ev-sorteo") as HTMLElement;
    expect(tarjeta.textContent).toContain("Premio: Termo, para 1 persona");
    expect(tarjeta.innerHTML).not.toContain("\u26a0");
    const boton = tarjeta.querySelector<HTMLAnchorElement>(".ev-otro a.ghost");
    expect(boton?.textContent).toBe(String(TEXTOS_DE_OTRO_SORTEO.es.otroVer).replace("{id}", "6"));
    const { decodeProof } = await import("./protocol/proof");
    expect(await decodeProof(new URL(boton?.href ?? "").hash)).toMatchObject({ id: "6", names: NOMBRES, prize: "Termo" });
  });

  it("uno que se cerró y no se sorteó no se cuenta como un premio que alguien ganó", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), { ...raffle(6, 600), listHash: huella(5), prize: "Termo", drawn: false }] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
    const tarjeta = document.querySelector(".ev-sorteo") as HTMLElement;
    expect(tarjeta.textContent).toContain(String(T.es.evSelloOtraVez).replace("{id}", "6"));
    expect(tarjeta.textContent).toContain(String(TEXTOS_DE_OTRO_SORTEO.es.otroSorteoSinSalir).split("{f}")[0]);
    expect(tarjeta.textContent).not.toMatch(/Termo|para 1 persona/);
  });

  it("si al sorteo lo atestigua el historial, otro sello de la misma lista que el contrato guarda también se ve", async () => {
    const nada = { ok: true, sellos: [], completo: true }, propio = { ...raffle(9, 0), listHash: huella(5), round: 30_000_005 };
    // El suyo sigue en el contrato con otro número que el del enlace: es el mismo sello, y no se acusa a sí mismo.
    await abrirEvento({ titulo: "Meetup", consulta: "", delHistorial: true, historial: nada, todos: [propio] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    for (const [otra, dice, n] of [[ANA, T.es.evSelloOtraVez, 10], [`G${"B".repeat(55)}`, T.es.evSelloOtraCuenta, 8]] as const) {
      vi.resetModules();
      await abrirEvento({ titulo: "Meetup", consulta: "", delHistorial: true, historial: nada, todos: [propio, { ...raffle(n, 600), listHash: huella(5), organizer: otra }] });
      await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
      expect(clase()).toBe("verdict partial");
      expect(document.querySelector(".ev-sorteo")?.textContent).toContain(String(dice).replace("{id}", String(n)));
      expect(document.querySelector(".ev-sorteo")?.textContent).not.toContain("#9");
    }
    // El de otra cuenta con un número mayor que el que tiene el suyo en el contrato vino después: sigue en verde.
    vi.resetModules();
    await abrirEvento({ titulo: "Meetup", consulta: "", delHistorial: true, historial: nada, todos: [propio, { ...raffle(10, 600), listHash: huella(5), organizer: `G${"B".repeat(55)}` }] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(document.querySelector(".ev-sorteo")?.textContent).toContain(TEXTOS_DE_OTRO_SORTEO.es.otroDespues);
  });

  it("conserva literalmente las marcas del nombre del enlace en el detalle técnico", async () => {
    const dice = "Nora {b} $&";
    await abrirEvento({ titulo: "Meetup", consulta: "", dice, todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    const esperado = String(T.es.evTechNombres).replace("{b}", "Ana Quispe").replace("{a}", () => dice);
    expect(document.querySelector(".tecnico")?.textContent).toContain(esperado);
  });

  it("en rojo por la lista cambiada, lo técnico tampoco dice quién ganaría con esa lista", async () => {
    const alRehacerlo = String(T.es.evTechNombres).split("{a}")[0] as string, pagina = (): string => document.getElementById("ev-lista")?.textContent ?? "";
    await abrirEvento({ titulo: "Meetup", consulta: "", malos: [5], dice: "Nora Choque", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect(pagina()).not.toContain(alRehacerlo);
    // Con la lista sellada y otro nombre en el enlace, sí: quien sale es de verdad.
    vi.resetModules();
    await abrirEvento({ titulo: "Meetup", consulta: "", dice: "Nora Choque", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
    expect(pagina()).toContain(String(T.es.evTechNombres).replace("{a}", "Nora Choque").replace("{b}", "Ana Quispe"));
  });

  it("si fue un orden de turnos lo dice el premio sellado: cambiarlo en el enlace no borra quién ganó qué, ni al revés", async () => {
    const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo", rotulo = (): string | null | undefined => document.querySelector(".ev-gana .kicker")?.textContent;
    await abrirEvento({ titulo: "Meetup", consulta: "", ganan: 3, premio: TRES, premioDelEnlace: "Turnos de limpieza", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(rotulo()).toBe(T.es.evGanaron);
    expect([...document.querySelectorAll(".ev-cada-uno li")].map((li) => li.textContent)).toEqual(["Nora Choque Termo", "Beto Mamani Polera", "Ana Quispe Bici"]);
    vi.resetModules();
    await abrirEvento({ titulo: "Meetup", consulta: "", ganan: 3, premio: "Turnos de limpieza", premioDelEnlace: TRES, todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    expect(rotulo()).toBe(T.es.turnsResultTitle);
    expect(document.querySelector(".ev-cada-uno")).toBeNull();
  });

  it("quien llegó por un corto con el logo de una empresa manda ese mismo, y no se arma otro sin la marca", async () => {
    const abiertas: string[] = [];
    vi.stubGlobal("open", (url: string) => (abiertas.push(url), { opener: null }));
    let corto = "";
    await abrirEvento({
      titulo: "Meetup", consulta: "", todos: [raffle(5, 0)],
      // Lo que hace la página del corto: lo abre, recuerda cuál es y deja el logo para la que sigue.
      antes: async (ruta) => {
        const e = await import("./enlace-corto"), clave = new Uint8Array(16).fill(7);
        const guardado = await e.cifrar(JSON.stringify({ v: 1, u: ruta, l: LOGO_DE_PRUEBA }), clave);
        const r = await e.abrir("Ab3dE6gH", e.b64url(clave), { fetch: async () => new Response(guardado) });
        if (!("ruta" in r)) throw new Error(`no abrió: ${r.error}`);
        e.dejarLogoEntrante(r.ruta, r.logo);
        corto = r.corto.corto;
        // La del evento es otra carga: solo queda lo que se guardó.
        vi.resetModules();
      },
    });
    await vi.waitFor(() => expect(clase()).toBe("verdict ok"), { timeout: 20_000 });
    pedidos = [];
    document.getElementById("ev-compartir")?.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(decodeURIComponent(abiertas[0] ?? "").endsWith(` ${corto}`)).toBe(true);
    expect(pedidos).toEqual([]);
  });

  it("dos contratos con un otro sorteo del mismo número: el botón es del suyo, y la tarjeta que no lleva no recibe el ajeno", async () => {
    // El 6 de este contrato lo selló otra cuenta: no lleva botón. El 6 del otro contrato, sí.
    const ajeno = { ...raffle(6, 600), listHash: huella(5), organizer: `G${"B".repeat(55)}` }, suyo = { ...raffle(6, 700), contract: OTRO_CONTRATO, listHash: huella(7), prize: "Termo" };
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 7], delOtroContrato: [7], listas: { 7: ["Zoe Rocha", "Ema Paz"] }, todos: [raffle(5, 0), ajeno, { ...raffle(7, 1200), contract: OTRO_CONTRATO }, suyo] });
    await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSellos), { timeout: 20_000 });
    const tarjetas = [...document.querySelectorAll<HTMLElement>(".ev-sorteo")];
    expect(tarjetas.map((x) => x.querySelectorAll(".ev-otro a").length)).toEqual([0, 1]);
    const { decodeProof } = await import("./protocol/proof");
    const lleva = tarjetas[1]?.querySelector<HTMLAnchorElement>(".ev-otro a")?.href ?? "";
    expect(await decodeProof(new URL(lleva).hash)).toMatchObject({ id: "6", contract: OTRO_CONTRATO, names: ["Zoe Rocha", "Ema Paz"], prize: "Termo" });
  });

  const otraVez = (): HTMLButtonElement => document.getElementById("ev-otra-vez") as HTMLButtonElement;

  it("si faltó leer algo de la red, el mismo cartel trae el botón que lo vuelve a intentar. En verde y en rojo no está", async () => {
    // El navegador de la prueba no recarga: avisa que no sabe hacerlo, y eso es que se lo pidieron.
    const { virtualConsole } = (globalThis as unknown as { jsdom: { virtualConsole: { on(que: "jsdomError", f: (e: Error) => void): void; off(que: "jsdomError", f: (e: Error) => void): void } } }).jsdom;
    const quejas: string[] = [], anotar = (e: Error): void => void quejas.push(e.message);
    virtualConsole.on("jsdomError", anotar);
    try {
      await abrirEvento({ titulo: "Meetup", consulta: "", sinRed: [5], todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(titular()).toBe(T.es.evTituloSinRed), { timeout: 20_000 });
      expect([otraVez().hidden, otraVez().closest("#ev-veredicto") !== null, otraVez().textContent]).toEqual([false, true, T.es.evOtraVez]);
      expect(document.getElementById("ev-detalle")?.textContent).toContain(String(T.es.evOtraVez));
      const pidio = (): boolean => quejas.some((x) => x.includes("navigation"));
      expect(pidio()).toBe(false);
      otraVez().click();
      expect(pidio()).toBe(true);
    } finally {
      virtualConsole.off("jsdomError", anotar);
    }
    for (const [malos, clases] of [[[], "verdict ok"], [[5], "verdict bad"]] as [number[], string][]) {
      vi.resetModules();
      await abrirEvento({ titulo: "Meetup", consulta: "", malos, todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(clase()).toBe(clases), { timeout: 20_000 });
      expect(otraVez().hidden, clases).toBe(true);
    }
  });

  it("si lo que no se pudo leer son los otros sorteos de la cuenta, también se puede volver a intentar", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "falla", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_DE_LA_NOCHE.es.evTituloNocheSinMirar), { timeout: 20_000 });
    expect(otraVez().hidden).toBe(false);
  });

  it("en rojo dice qué hacer: pedir el enlace de nuevo si llegó cambiado, y preguntar qué pasó si falla lo sellado", async () => {
    const detalle = (): string => document.getElementById("ev-detalle")?.textContent ?? "";
    for (const [que, dice, noDice] of [
      [{ malos: [5], porque: "lista-cambiada" }, T.es.vQueHacer, T.es.vQuePaso],
      [{ malos: [5], porque: "ronda-temprana" }, T.es.vQuePaso, T.es.vQueHacer],
      // El enlace nombra a otra persona: lo sellado está bien y lo cambiado es el enlace.
      [{ dice: "Nora Choque" }, T.es.vQueHacer, T.es.vQuePaso],
    ] as const) {
      vi.resetModules();
      const { malos = [], ...resto } = que as { malos?: readonly number[]; porque?: Motivo; dice?: string };
      await abrirEvento({ titulo: "Meetup", consulta: "", malos: [...malos], ...resto, todos: [raffle(5, 0)] });
      await vi.waitFor(() => expect(clase()).toBe("verdict bad"), { timeout: 20_000 });
      expect(detalle()).toContain(String(T.es.evDetalleMal));
      expect(detalle()).toContain(String(dice));
      expect(detalle()).not.toContain(String(noDice));
    }
  });

  it("la dirección sola, sin ningún enlace, dice que falta el enlace y no que se cortó", async () => {
    history.replaceState(null, "", "/evento.html");
    await montarPagina("evento.html");
    await import("./evento");
    await vi.waitFor(() => expect(titular()).toBe(T.es.vSinEnlace), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toBe(T.es.vSinEnlaceDetail);
  });

  it("un enlace que llegó cortado dice que está incompleto y cómo seguir, sin acusar a nadie", async () => {
    history.replaceState(null, "", "/evento.html#zH4sIAAAA");
    await montarPagina("evento.html");
    await import("./evento");
    await vi.waitFor(() => expect(titular()).toBe(T.es.vNoProof), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toBe(T.es.vNoProofDetail);
    expect(document.getElementById("ev-veredicto")?.hasAttribute("data-otro-navegador")).toBe(false);
  });

  it("en un navegador que no lo sabe abrir no le echa la culpa al enlace: dice que se abra en otro y deja copiarlo", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    history.replaceState(null, "", "/evento.html#zH4sIAAAA");
    await montarPagina("evento.html");
    await import("./evento");
    await vi.waitFor(() => expect(titular()).toBe(T.es.vNavegadorViejo), { timeout: 20_000 });
    expect([clase(), document.getElementById("ev-detalle")?.textContent]).toEqual(["verdict partial", T.es.vNavegadorViejoDetail]);
    expect(document.getElementById("ev-copiar")?.hidden).toBe(false);
    expect(document.getElementById("ev-veredicto")?.hasAttribute("data-otro-navegador")).toBe(true);
  });
});

describe("la tanda de cada sorteo en la página del evento", () => {
  const tandas = (): string[] => [...document.querySelectorAll(".ev-tanda")].map((p) => p.textContent ?? "");

  it.each([
    ["Meetup", [], null],
    ["Meetup: Parte 1 de 2", [], "1"],
    ["Meetup: Parte 1 de 2", [{ contract: CONTRATO, id: "7" }], null],
  ] as const)("Comprobar distingue el alcance de las tandas: %s %j", async (titulo, otras, parte) => {
    await abrirEvento({ titulo, consulta: "", ids: [5, 6], otras: [...otras], todos: [raffle(5, 0), raffle(6, 600), raffle(7, 1200)] });
    await vi.waitFor(() => expect(tandas()).toHaveLength(2));
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href*="verificar.html"]')];
    expect(links).toHaveLength(2);
    for (const link of links) expect(new URL(link.href).searchParams.get("parte")).toBe(parte);
  });

  it("en un evento entero dice Tanda i de n de este evento", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(tandas()).toHaveLength(2));
    expect(tandas()[0]).toContain("Tanda 1 de 2 de este evento");
    expect(tandas()[1]).toContain("Tanda 2 de 2 de este evento");
  });

  it("en una parte de un evento dice que cuenta las de esta parte: las de las otras partes no se ven desde acá", async () => {
    await abrirEvento({ titulo: "Meetup: Parte 1 de 2", consulta: "", ids: [5, 6], todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(tandas()).toHaveLength(2));
    expect(tandas()[0]).toContain("Tanda 1 de 2 de esta parte del evento");
    expect(tandas()[1]).toContain("Tanda 2 de 2 de esta parte del evento");
    expect(tandas().join(" ")).not.toContain("de este evento");
  });

  it("con quienes entraron con su cuenta, los cambios entre tandas no se dicen y la página nunca escribe sus códigos", async () => {
    const persona = (letra: string): string => `p1:${letra.repeat(25)}a`;
    const listas = { 5: [persona("b"), persona("c")], 6: [persona("c"), persona("d")] };
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas, todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Tanda 2 de 2 de este evento"), { timeout: 20_000 });
    expect(tandas()[1]).not.toMatch(/entr|sali/i);
    const pagina = document.body.cloneNode(true) as HTMLElement;
    pagina.querySelector("#textos")?.remove();
    expect(pagina.innerHTML).not.toContain("p1:");
  });

  it("con códigos no se dice quién entró ni quién salió: la misma gente tiene otros en cada tanda", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas: { 5: CODIGOS, 6: OTROS_CODIGOS }, todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Tanda 2 de 2 de este evento"), { timeout: 20_000 });
    expect(tandas()[1]).not.toMatch(/entr|sali|Misma lista/i);
    expect(tandas()[1]).not.toContain(OTROS_CODIGOS[0]);
  });

  it("con participaciones, los cambios entre tandas van por persona: quien sigue en la lista no salió", async () => {
    const listas = { 5: ["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Beto Mamani"], 6: ["Ana Quispe", "Nora Choque (1/2)", "Nora Choque (2/2)"] };
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas, todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Desde la tanda anterior entró Nora Choque. Salió Beto Mamani."), { timeout: 20_000 });
    expect(tandas()[1]).not.toContain("Ana Quispe");
  });

  it("quién salió desde la tanda anterior delata a quien la ganó: no se dice hasta que se vea ese show, tampoco si ya se vio la de ahora", async () => {
    sinElShow();
    const listas = { 5: ["Ana Quispe", "Beto Mamani", "Nora Choque"], 6: ["Beto Mamani", "Nora Choque"] }, todos = [raffle(5, 0), raffle(6, 600)];
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas, todos, sinVer: [5] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Tanda 2 de 2 de este evento"), { timeout: 20_000 });
    expect(document.getElementById("ev-lista")?.textContent).not.toContain("Ana Quispe");
    vi.resetModules();
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas, todos, sinVer: [6] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Desde la tanda anterior salió Ana Quispe."), { timeout: 20_000 });
  });

  it("tampoco se dice quién salió si del sorteo de antes no se pudo saber quién ganó: su tarjeta no nombra a nadie", async () => {
    const listas = { 5: ["Ana Quispe", "Beto Mamani", "Nora Choque"], 6: ["Beto Mamani", "Nora Choque"] };
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6], listas, todos: [raffle(5, 0), raffle(6, 600)], sinRonda: [5], conSuSello: true, sinVer: [5] });
    await vi.waitFor(() => expect(tandas()[1]).toContain("Tanda 2 de 2 de este evento"), { timeout: 20_000 });
    expect(document.querySelector(".ev-sorteo .ev-gana")?.textContent).toBe(T.es.evSinQuienRed);
    expect(document.getElementById("ev-lista")?.textContent).not.toContain("Ana Quispe");
  });

  it("si solo cambia cuántas participaciones tiene alguien, no dice que es la misma lista", async () => {
    const listas = { 5: ["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Beto Mamani"], 6: ["Ana Quispe", "Beto Mamani"], 7: ["Beto Mamani", "Ana Quispe"] };
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6, 7], listas, todos: [raffle(5, 0), raffle(6, 600), raffle(7, 1200)] });
    await vi.waitFor(() => expect(tandas()[2]).toContain("Misma lista que la tanda anterior."), { timeout: 20_000 });
    expect(tandas()[1]).toContain("Tanda 2 de 3 de este evento");
    expect(tandas()[1]).not.toMatch(/Misma lista|entr|sali/i);
  });

  it("con un sorteo que no cuadra, abajo no dice que no se pudo comprobar, y ninguno dice de qué tanda es", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6, 7], malos: [6], todos: [raffle(5, 0), raffle(6, 600), raffle(7, 1200)] });
    const t = TEXTOS_DE_LA_NOCHE.es;
    const noCuadra = (t.nocheNoCuadra as string).split("{h}")[1] as string;
    await vi.waitFor(() => expect(document.getElementById("ev-noche")?.textContent ?? "").toContain(noCuadra), { timeout: 20_000 });
    expect(clase()).toBe("verdict bad");
    expect(document.getElementById("ev-noche")?.textContent).not.toContain((t.nocheSinComprobar as string).split("{h}")[1] as string);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
    expect(tandas().join(" ")).not.toMatch(/Tanda \d/);
  });

  it("con un sorteo que no se pudo comprobar, los demás no dicen de qué tanda son: faltaría uno en la cuenta", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", ids: [5, 6, 7], sinRed: [6], todos: [raffle(5, 0), raffle(6, 600), raffle(7, 1200)] });
    const sinComprobar = (TEXTOS_DE_LA_NOCHE.es.nocheSinComprobar as string).split("{h}")[1] as string;
    await vi.waitFor(() => expect(document.getElementById("ev-noche")?.textContent ?? "").toContain(sinComprobar), { timeout: 20_000 });
    expect(tandas().join(" ")).not.toMatch(/Tanda \d/);
  });
});

describe("la página del evento con la noche a la vista, cuando no se pudo mirar toda la noche", () => {
  const noche = (): string => document.getElementById("ev-noche")?.textContent ?? "";
  const es = TEXTOS_DE_LA_NOCHE.es as Record<string, string>;
  /** Ni amarillo ni verde de noche completa: el veredicto es el de los sorteos. */
  const sinAfirmarLaNoche = (): void => {
    expect(clase()).toBe("verdict ok");
    expect(titular()).not.toBe(es.evTituloNoche);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
    expect(document.querySelectorAll("#ev-noche li.check.ok")).toHaveLength(0);
  };

  it("si la lectura del contrato falla, Esa noche dice que no se pudo mirar y nada acusa, aunque haya otro sorteo", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "falla", todos: [raffle(5, 0), raffle(6, 600)] });
    await vi.waitFor(() => expect(noche()).toContain(es.nocheSinMirar), { timeout: 20_000 });
    // La defensa es mirar la noche: si no se pudo, el veredicto no sale verde. Tampoco acusa: amarillo suave.
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloNocheSinMirar));
    expect(clase()).toBe("verdict partial");
    expect(titular()).not.toBe(es.evTituloNoche);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
  });

  it("si la lectura del contrato se cortó antes de la noche, Esa noche dice que no alcanzó a mirarla toda, sin verde", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", lectura: "cortada", todos: [raffle(5, 0)] });
    await vi.waitFor(() => expect(noche()).toContain(es.nocheIncompleta), { timeout: 20_000 });
    sinAfirmarLaNoche();
    expect(noche()).not.toContain(es.nocheUno);
  });

  it("un sello del historial del que no se sabe si se sorteó no se acusa: se dice que no se sabe", async () => {
    const sinDraw = { organizer: ANA, listHash: huella(6), round: 30_000_006, count: NOMBRES.length, sealedAt: T0 + 600, drawn: null, stx: "f".repeat(64) };
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [], delHistorial: true, historial: { ok: true, sellos: [sinDraw], completo: true } });
    const sinSaber = (es.nocheSinSaber as string).split("{h}")[0] as string;
    await vi.waitFor(() => expect(noche()).toContain(sinSaber), { timeout: 20_000 });
    sinAfirmarLaNoche();
  });
});

/**
 * Un reloj de prueba solo para la espera del veredicto: el temporizador de `ESPERA_DEL_VEREDICTO_MS` no corre solo, lo dispara
 * la prueba cuando quiere. Los demás temporizadores (los de `vi.waitFor` y los de la página) siguen siendo los de siempre.
 */
function relojDeLaEspera(): { armados: () => number; disparar: () => void } {
  const real = { poner: globalThis.setTimeout, sacar: globalThis.clearTimeout };
  const pendientes = new Map<number, () => void>();
  let proximo = 9_000_000;
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number, ...resto: unknown[]) => {
    if (ms !== ESPERA_DEL_VEREDICTO_MS) return real.poner(f, ms, ...resto);
    pendientes.set(++proximo, f);
    return proximo;
  });
  vi.stubGlobal("clearTimeout", (id?: number) => {
    if (id !== undefined && pendientes.delete(id)) return;
    real.sacar(id);
  });
  return {
    armados: () => pendientes.size,
    disparar: () => {
      for (const [id, f] of [...pendientes]) {
        pendientes.delete(id);
        f();
      }
    },
  };
}

describe("la página del evento con la noche a la vista, cuando la lectura del historial tarda", () => {
  const es = TEXTOS_DE_LA_NOCHE.es as Record<string, string>;
  const noche = (): string => document.getElementById("ev-noche")?.textContent ?? "";
  const soltarLecturas = (): void => {
    for (const suelta of h.esperando.splice(0)) suelta();
  };
  /** Un sorteo hecho de la misma cuenta, grabado en el historial, que el enlace no trae: ni su número ni su hash están en él. */
  const hecho = { organizer: ANA, listHash: huella(6), round: 30_000_006, count: NOMBRES.length, sealedAt: T0 + 600, drawn: true, stx: "f".repeat(64) };
  const delHistorial = { ok: true, sellos: [hecho], completo: true };
  const sinNumero = (es.nocheFaltaSinNumero as string).split("{h}")[0] as string;

  it("a los 3 segundos el veredicto sale verde con lo comprobado, y baja a amarillo cuando llega el sorteo que falta", async () => {
    const reloj = relojDeLaEspera();
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [], delHistorial: true, historial: delHistorial, demorarHistorial: true });
    // Mientras la noche no llega, el veredicto espera y dice que falta mirarla.
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloMirandoNoche));
    expect(clase()).toBe("verdict working");
    expect(noche()).toContain(es.nocheMirando);
    expect(reloj.armados()).toBe(1);
    // Pasan los 3 segundos sin que llegue: sale con lo comprobado, y Esa noche sigue diciendo que mira.
    reloj.disparar();
    expect(clase()).toBe("verdict ok");
    expect(titular()).toBe(T.es.evTituloOk);
    expect(noche()).toContain(es.nocheMirando);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(0);
    // Llega la noche, con un sorteo de la misma cuenta que el enlace no trae: el veredicto baja a amarillo.
    soltarLecturas();
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloNoche));
    expect(clase()).toBe("verdict partial");
    expect(noche()).toContain(sinNumero);
    expect(noche()).not.toContain(es.nocheMirando);
    expect(document.querySelectorAll("#ev-noche li.check.falta")).toHaveLength(1);
  });

  it("si la noche llega antes de los 3 segundos, el veredicto no pasa por el verde", async () => {
    const reloj = relojDeLaEspera();
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [], delHistorial: true, historial: delHistorial, demorarHistorial: true });
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloMirandoNoche));
    // Cada color que tuvo el veredicto desde acá: el valor anterior de cada cambio de clase.
    const colores: string[] = [];
    const visor = new MutationObserver((cambios) => cambios.forEach((c) => colores.push(c.oldValue ?? "")));
    visor.observe(document.getElementById("ev-veredicto") as HTMLElement, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    soltarLecturas();
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloNoche));
    visor.takeRecords().forEach((c) => colores.push(c.oldValue ?? ""));
    visor.disconnect();
    expect(colores).toContain("verdict working");
    expect(colores).not.toContain("verdict ok");
    expect(clase()).toBe("verdict partial");
    // El tope no llegó a cumplirse: el temporizador ya no está.
    expect(reloj.armados()).toBe(0);
  });

  it("la noche leída del historial con un sorteo hecho que el enlace no trae pone el veredicto en amarillo, con su hora y sin número", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [], delHistorial: true, historial: delHistorial });
    await vi.waitFor(() => expect(titular()).toBe(es.evTituloNoche));
    expect(clase()).toBe("verdict partial");
    const falta = document.querySelectorAll("#ev-noche li.check.falta");
    expect(falta).toHaveLength(1);
    expect(falta[0]?.textContent).toContain(sinNumero);
    expect(falta[0]?.textContent).not.toContain("#");
  });
});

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

describe("la página del evento con la noche apagada", () => {
  /** Los sorteos cuadran, pero nadie miró la noche: el verde no sale, y la página lo dice con sus propios textos. */
  const sinMirar = async (): Promise<void> => {
    await vi.waitFor(() => expect(titular()).toBe(TEXTOS_SIN_LA_NOCHE.es.evTituloSinNoche), { timeout: 20_000 });
    expect(clase()).toBe("verdict partial");
    expect(document.getElementById("ev-detalle")?.textContent).toContain(TEXTOS_SIN_LA_NOCHE.es.evDetalleSinNoche as string);
  };

  it("con un sorteo que atestigua el historial, apagada no lee el historial de ninguna cuenta, y prendida sí", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "?noche=0", todos: [], delHistorial: true });
    await sinMirar();
    expect(aHorizon()).toEqual([]);
    expect(document.getElementById("ev-noche")?.hidden).toBe(true);

    vi.resetModules();
    pedidos = [];
    await abrirEvento({ titulo: "Meetup", consulta: "", todos: [], delHistorial: true });
    await vi.waitFor(() => expect(alHistorialDeCuentas().length).toBeGreaterThan(0), { timeout: 20_000 });
    // Y el mismo vigía de arriba los ve: lo que mira sin la bandera es todo Horizon, no solo las cuentas.
    expect(aHorizon().length).toBeGreaterThan(0);
  });

  it("apagarla en la dirección no esconde un sorteo: el veredicto no sale en verde, y no pinta Esa noche ni la tanda", async () => {
    await abrirEvento({ titulo: "Meetup", consulta: "?noche=0", todos: [raffle(5, 0), raffle(6, 600)] });
    await sinMirar();
    expect(aHorizon()).toEqual([]);
    const noche = document.getElementById("ev-noche") as HTMLElement;
    expect(noche.hidden).toBe(true);
    expect(noche.innerHTML).toBe("");
    expect(document.querySelectorAll(".ev-tanda")).toHaveLength(0);
  });

  it("si el código de la noche no baja, tampoco hay verde: la página dice que esa noche falta mirarla", async () => {
    vi.doMock("./noche-pagina", () => {
      throw new Error("sin red");
    });
    try {
      await abrirEvento({ titulo: "Meetup", consulta: "", todos: [raffle(5, 0), raffle(6, 600)] });
      await sinMirar();
      expect(aHorizon()).toEqual([]);
    } finally {
      vi.doUnmock("./noche-pagina");
    }
  });
});
