// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import type { ChainRaffle } from "../stellar/seals";

/**
 * Los sorteos sellados con la llave en Mis sorteos (`llave-historia.ts` y `history.ts`): se preguntan también por las cuentas de sellar
 * de la persona, los de otro aparato se ofrecen buscar en una línea y solo a quien corresponde, y uno sin sortear se retoma trayendo
 * su lista.
 */

const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const C_DE_ANA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
const C_DE_OTRA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const LISTA = ["Ana", "Beto", "Nora"];
const HUELLA = bytesToHex(listHash(LISTA));

const h = vi.hoisted(() => ({
  esParaElla: true,
  sellos: [] as unknown[],
  leidas: 0,
  sinCadena: false,
  nombres: [] as string[],
  refrescar: vi.fn(),
  buscar: vi.fn(),
  retomar: vi.fn(),
  cargar: (async () => ({})) as () => Promise<unknown>,
}));

vi.mock("../stellar/seals", async (orig) => ({
  ...(await orig<typeof import("../stellar/seals")>()),
  escanearContrato: async () => {
    h.leidas++;
    if (h.sinCadena) return null;
    return { todos: h.sellos, truncated: false, leerGanadores: async () => undefined };
  },
  sealsOfAccount: async (quien: string) => {
    h.leidas++;
    return { raffles: (h.sellos as ChainRaffle[]).filter((r) => r.organizer === quien), truncated: false };
  },
}));
vi.mock("../stellar/oficiales", async (orig) => ({ ...(await orig<typeof import("../stellar/oficiales")>()), contratosOficiales: () => [{ contractId: "CREAL", rpcUrl: "https://rpc.example.org" }] }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "testnet", contractId: "CREAL" } };
});
vi.mock("../llave/carga", async (orig) => ({ ...(await orig<typeof import("../llave/carga")>()), cargarLlave: () => h.cargar() }));
vi.mock("./llave-sello", () => ({
  laLlaveEsParaQuienEntro: () => h.esParaElla,
  laLlave: () => ({ refrescarMisCuentas: h.refrescar, buscarMisCuentas: h.buscar }),
  accionesSinLista: () => ({}),
}));
vi.mock("./participants", () => ({ parseNames: () => h.nombres }));
vi.mock("./ver-el-show", () => ({ dejarLugar: () => true, arrancarElShow: () => undefined }));
vi.mock("./freeze", () => ({ resumeFrozen: (...a: unknown[]) => h.retomar(...a) }));

const sello = (o: Partial<ChainRaffle> = {}): ChainRaffle => ({ id: "42", contract: "CREAL", organizer: C_DE_ANA, listHash: HUELLA, count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, prize: "Una mochila", drawn: false, ...o });

function secciones(): string {
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const de = (marca: string): string => html.slice(html.indexOf(marca), html.indexOf("</section>", html.indexOf(marca)) + "</section>".length);
  return de('<section class="block app-only tab-hist" id="sec-history"') + de('<section class="block app-only tab-hist" id="hist-vacio"');
}
const calma = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
};
const oferta = (): HTMLElement | null => document.getElementById("hist-otros-aparatos");

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  Object.assign(h, { esParaElla: true, sellos: [], leidas: 0, sinCadena: false, nombres: [], cargar: async () => ({}) });
  h.refrescar.mockReset().mockResolvedValue(false);
  h.buscar.mockReset();
  h.retomar.mockReset();
  localStorage.clear();
  document.body.innerHTML = secciones();
  // Lo que Mis sorteos baja con import(), ya bajado: las pruebas esperan a las promesas y no a los archivos.
  await import("../stellar/seals");
  await import("./llave-historia");
  await import("./freeze");
});
afterEach(() => void vi.unstubAllEnvs());

async function anotar(cuentas: string[], confirmadas?: number): Promise<void> {
  const { anotarMisCuentas } = await import("../llave/sin-resolver");
  anotarMisCuentas("testnet", ANA, cuentas, localStorage, confirmadas);
}

describe("Mis sorteos con sorteos de la llave", () => {
  it("trae de la cadena los de las cuentas de sellar de la persona, en una sola recorrida, y nunca los de otra", async () => {
    h.sellos = [sello(), sello({ id: "43", organizer: ANA, prize: "Un libro" }), sello({ id: "44", organizer: C_DE_OTRA, prize: "Ajeno" })];
    await anotar([C_DE_ANA]);
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await vi.waitFor(() => expect(hist.historyOf(ANA).map((e) => e.id).sort()).toEqual(["42", "43"]), { timeout: 5_000 });
    expect(h.leidas).toBe(1);
  });

  it("con los datos del sitio borrados menos su fila, la cuenta de sellar que guarda la fila alcanza para encontrar los demás", async () => {
    h.sellos = [sello(), sello({ id: "45", listHash: "cd".repeat(32), prize: "Otro de ese aparato" })];
    const hist = await import("./history");
    hist.remember({ organizer: ANA, listHash: HUELLA, count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, prize: "Una mochila", id: "42", contract: "CREAL", llave: C_DE_ANA, names: LISTA });
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA).map((e) => e.id).sort()).toEqual(["42", "45"]);
    // La fila de este equipo es la misma del contrato: no sale dos veces, y sigue a nombre de la sesión.
    expect(hist.historyOf(ANA).find((e) => e.id === "42")).toMatchObject({ organizer: ANA, names: LISTA });
  });

  it("sin la bandera no se pregunta por ninguna cuenta de sellar ni se ofrece nada", async () => {
    vi.stubEnv("VITE_LLAVE", "");
    h.sellos = [sello()];
    await anotar([C_DE_ANA]);
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA)).toEqual([]);
    expect(oferta()).toBeNull();
  });
});

describe("la línea que ofrece buscar los de otro aparato", () => {
  it("en la cuenta vacía y con sorteos, una línea con su botón; a quien no puede sellar así, nada", async () => {
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(oferta()?.textContent).toBe("¿Falta un sorteo que sellaste con otro aparato? Buscarlo");
    expect(oferta()?.nextElementSibling?.id).toBe("hist-vacio-otro-modo");
    hist.remember({ organizer: ANA, listHash: HUELLA, count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, prize: "", id: "1", contract: "CREAL" });
    hist.renderHistory(ANA);
    await calma();
    expect(document.querySelectorAll("#hist-otros-aparatos")).toHaveLength(1);
    expect(oferta()?.nextElementSibling?.id).toBe("hist-otro-modo");
    h.esParaElla = false;
    hist.renderHistory(ANA);
    await calma();
    expect(oferta()).toBeNull();
  });

  it("recién confirmado no se ofrece; pasadas las 12 horas vuelve, porque pudo sellar con un aparato nuevo", async () => {
    const { VALE_LA_CONFIRMACION_MS } = await import("./llave-historia");
    const hist = await import("./history");
    await anotar([], Date.now() - 60_000);
    hist.renderHistory(ANA);
    await calma();
    expect(oferta()).toBeNull();
    await anotar([], Date.now() - VALE_LA_CONFIRMACION_MS - 1);
    hist.renderHistory(ANA);
    await calma();
    expect(oferta()).not.toBeNull();
  });

  it("si otra parte de la página se entera tarde de una cuenta suya, la línea sigue ahí y en un toque aparece su sorteo", async () => {
    h.sellos = [sello()];
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA)).toEqual([]);
    // El panel de la cuenta lee el estado cuando la cadena ya contestó sin esa cuenta.
    await anotar([C_DE_ANA]);
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA)).toEqual([]);
    h.refrescar.mockResolvedValue(true);
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(hist.historyOf(ANA).map((e) => e.id)).toEqual(["42"]);
    expect(h.buscar).not.toHaveBeenCalled();
  });

  it("queda anotado que se buscó solo cuando la cadena los trajo: si la cadena falló, al volver a abrir se ofrece otra vez", async () => {
    const { misCuentas } = await import("../llave/sin-resolver");
    h.refrescar.mockImplementation(async () => {
      await anotar([C_DE_ANA]);
      return true;
    });
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    h.sinCadena = true;
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(oferta()?.textContent).toBe("No pudimos buscarlos. Probá de nuevo en un momento. Buscarlo");
    expect(misCuentas("testnet", ANA, localStorage).confirmadas).toBeNull();
    h.sinCadena = false;
    const antes = Date.now();
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(oferta()?.textContent).toBe("No encontramos otros sorteos tuyos.");
    expect(misCuentas("testnet", ANA, localStorage).confirmadas).toBeGreaterThanOrEqual(antes);
    expect(misCuentas("testnet", ANA, localStorage).cuentas).toEqual([C_DE_ANA]);
  });

  it("buscarlo confirma con Google y el sorteo del otro aparato aparece", async () => {
    h.sellos = [sello()];
    h.buscar.mockImplementation(async (_acciones: unknown, alSaber: () => void) => {
      await anotar([C_DE_ANA]);
      alSaber();
    });
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(hist.historyOf(ANA)).toEqual([]);
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(h.buscar).toHaveBeenCalledTimes(1);
    expect(hist.historyOf(ANA).map((e) => e.id)).toEqual(["42"]);
    expect(oferta()?.textContent).toBe("Listo. Acá están todos tus sorteos.");
  });

  it("si no había otros lo dice, y si el módulo no baja también, con el botón para probar de nuevo", async () => {
    h.refrescar.mockImplementation(async () => {
      await anotar([]);
      return true;
    });
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    h.cargar = async () => {
      throw new Error("sin conexión");
    };
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(oferta()?.textContent).toBe("No pudimos buscarlos. Probá de nuevo en un momento. Buscarlo");
    h.cargar = async () => ({});
    oferta()?.querySelector("button")?.click();
    await calma();
    expect(h.buscar).not.toHaveBeenCalled();
    expect(oferta()?.textContent).toBe("No encontramos otros sorteos tuyos.");
  });
});

describe("retomar un sorteo sellado en otro aparato y sin sortear", () => {
  async function conElSorteo() {
    h.sellos = [sello()];
    await anotar([C_DE_ANA], Date.now());
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    return hist;
  }
  const traer = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-traer-lista]");

  it("con la misma lista ya en la página, sigue en ese toque y queda en este equipo con su cuenta de sellar", async () => {
    const hist = await conElSorteo();
    h.nombres = LISTA;
    expect(traer()?.textContent).toBe("Sortear ahora");
    traer()?.click();
    await calma();
    expect(h.retomar).toHaveBeenCalledTimes(1);
    expect(h.retomar.mock.calls[0]?.[0]).toMatchObject({ id: "42", names: LISTA, llave: C_DE_ANA, organizer: ANA });
    expect(hist.historyOf(ANA)).toHaveLength(1);
    expect(hist.historyOf(ANA)[0]).toMatchObject({ organizer: ANA, llave: C_DE_ANA, names: LISTA });
    expect(hist.historyOf(ANA)[0]?.fromChain).toBeUndefined();
  });

  it("uno ya sorteado se trae para ver su show, y que falta verlo no queda guardado: visto entero, la fila lo dice", async () => {
    const recien = Math.floor(Date.now() / 1000) - 600;
    h.sellos = [sello({ drawn: true, winners: [1], sealedAt: recien })];
    await anotar([C_DE_ANA], Date.now());
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    h.nombres = LISTA;
    expect(traer()?.textContent).toBe("Ver el show");
    traer()?.click();
    await vi.waitFor(() => expect(h.retomar).toHaveBeenCalledTimes(1));
    expect(hist.historyOf(ANA)[0]).toMatchObject({ names: LISTA });
    expect(hist.historyOf(ANA)[0]).not.toHaveProperty("porVer");
    // Es lo que anota el sorteo al terminar su show.
    hist.remember({ ...(hist.historyOf(ANA)[0] as NonNullable<ReturnType<typeof hist.historyOf>[0]>), winners: ["Beto"], vistos: 1 });
    hist.renderHistory(ANA);
    expect(document.querySelector(".hist-card .hc-estado")?.textContent).toBe("Sorteado");
    expect(document.querySelector(".hist-card")?.textContent).toContain("Beto");
  });

  it("si la persona no tiene a mano la lista del que se jugó en otro aparato, quién ganó también está a un toque, con su 3, 2, 1 (#955)", async () => {
    const recien = Math.floor(Date.now() / 1000) - 600;
    h.sellos = [sello({ drawn: true, winners: [1], sealedAt: recien })];
    await anotar([C_DE_ANA], Date.now());
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    const fila = (): string => document.querySelector(".hist-card")?.textContent ?? "", quien = document.querySelector<HTMLButtonElement>("[data-ver-quien]");
    expect([traer()?.textContent, quien?.textContent]).toEqual(["Ver el show", "Ver quién ganó"]);
    expect(fila()).not.toContain("nº 2");
    let sale = (): void => undefined;
    const contar = (e: Event): void => (e.preventDefault(), void (sale = (e as CustomEvent<() => void>).detail));
    document.addEventListener("tinkazo:contar", contar);
    quien?.click();
    document.removeEventListener("tinkazo:contar", contar);
    expect(fila()).not.toContain("nº 2");
    sale();
    expect(fila()).toContain("nº 2");
  });

  it("sin ella, pide pegarla y solo sigue si es la misma", async () => {
    await conElSorteo();
    h.nombres = ["Otra", "Lista"];
    traer()?.click();
    await calma();
    const cuadro = document.querySelector<HTMLTextAreaElement>(".dlg-card textarea");
    const seguir = document.querySelector<HTMLButtonElement>(".dlg-card .dlg-main");
    const nota = (): string => document.querySelector(".dlg-card [role=alert]")?.textContent ?? "";
    if (!cuadro || !seguir) throw new Error("sin la ventana");
    cuadro.value = "Ana\nBeto";
    seguir.click();
    expect(nota()).toBe("Esa lista tiene 2 participantes y la sellada tiene 3.");
    cuadro.value = "Beto\nAna\nNora";
    seguir.click();
    expect(nota()).toBe("Esa no es la lista que sellaste. Tiene que tener los mismos nombres y en el mismo orden.");
    expect(h.retomar).not.toHaveBeenCalled();
    cuadro.value = "Ana\nBeto\nNora\n";
    seguir.click();
    await calma();
    expect(h.retomar).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".dlg-card")).toBeNull();
  });

  it("con otro sorteo en pantalla no lo pisa: lo dice", async () => {
    await conElSorteo();
    const { app } = await import("../state");
    app.frozen = { names: ["Otra", "Lista"], listHash: "00".repeat(32), ts: 1, at: "", prize: "", round: 1 };
    h.nombres = LISTA;
    traer()?.click();
    await calma();
    expect(document.querySelector(".dlg-card [role=alert]")?.textContent).toBe("Terminá el sorteo que tenés en pantalla y volvé a probar.");
    expect(h.retomar).not.toHaveBeenCalled();
    app.frozen = null;
  });

  it("uno de la cuenta de siempre sellado en otro equipo sigue como hoy, sin ese botón", async () => {
    h.sellos = [sello({ organizer: ANA })];
    const hist = await import("./history");
    hist.renderHistory(ANA);
    await calma();
    expect(document.querySelector(".hist-card")).not.toBeNull();
    expect(traer()).toBeNull();
  });
});

describe("los textos, con las reglas de los demás de la llave", () => {
  it("los dos idiomas, los mismos huecos, sin palabras técnicas ni signos que no van, el inglés en ASCII y el español en voseo", async () => {
    const { TEXTOS_DE_LA_HISTORIA: T } = await import("./llave-historia");
    const claves = Object.keys(T.es) as Array<keyof typeof T.es>;
    expect(Object.keys(T.en)).toEqual(claves);
    const tecnicas = /\b(passkeys?|firmas?|firmar|red|redes|hash|huella|blockchain|tokens?|nonce|stellar|contratos?|contracts?|signatures?|network|fingerprint)\b/iu;
    const huecos = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
    for (const k of claves) {
      expect(huecos(T.en[k]), k).toEqual(huecos(T.es[k]));
      expect(T.en[k], k).toMatch(/^[\x20-\x7e]+$/u);
      for (const t of [T.es[k], T.en[k]]) {
        expect(t, k).not.toMatch(/[;«»"“”—–·→←↑↓]/u);
        expect(t, k).not.toMatch(tecnicas);
      }
      expect(T.es[k], k).not.toMatch(/\b(confirma|elige|prueba|espera|puedes|tienes|intenta|vuelve|pega|termina)\b/iu);
    }
  });
});

describe("la sesión del ingreso propio sin ninguna cuenta", () => {
  it("sin cuentas de antes ni cuentas de sellar no recorre la cadena: su clave nunca selló nada", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { sellosDeLaPersona } = await import("./llave-historia");
    const got = await sellosDeLaPersona(`tk:${"b".repeat(64)}`, [{ contractId: "CREAL", rpcUrl: "https://rpc.example.org" }], []);
    expect(got).toEqual({ raffles: [], truncated: false });
    expect(h.leidas).toBe(0);
  });
});
