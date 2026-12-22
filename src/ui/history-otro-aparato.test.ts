// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Mis sorteos la primera vez que una persona entra en otro aparato (#792): los que selló en el primero llegan en esa misma visita, y
 * mientras se buscan la pantalla lo dice. Nunca Todavía no hay sorteos si todavía no se sabe. La cadena es de mentira: contesta por
 * las cuentas de sellar que se saben al preguntarle, como la de verdad.
 */

const TK = `tk:${"a".repeat(64)}`;
const C = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";

const h = vi.hoisted(() => ({ preguntas: [] as string[][], cadena: null as Promise<void> | null, caida: false }));

vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: `tk:${"a".repeat(64)}` }) }));
vi.mock("./llave-historia", async () => {
  const { misCuentas } = await import("../llave/sin-resolver");
  const { network } = await import("../stellar/config");
  return {
    sellosDeLaPersona: async (persona: string) => {
      const suyas = misCuentas(network.name, persona, localStorage).cuentas;
      h.preguntas.push(suyas);
      if (h.cadena && suyas.length) await h.cadena;
      if (h.caida) return null;
      return { raffles: suyas.map((organizer) => ({ id: "42", organizer, listHash: "ab".repeat(32), count: 3, numWinners: 1, round: 100, sealedAt: 1_800_000_000, meta: "Una mochila", winners: [], drawn: false, contractId: "CREAL" })), truncated: false };
    },
    pintarLaOferta: () => undefined,
  };
});

const calma = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
/** Lo que dice la cuenta vacía, o null si hay sorteos a la vista. */
const vacia = (): string | null => {
  const lista = document.getElementById("sec-history") as HTMLElement;
  if (lista.style.display !== "none") return null;
  return document.getElementById("hist-ninguno")?.textContent ?? "";
};

/** Lo que hace el ingreso cuando el servicio contesta: anota las cuentas de sellar de la persona y vuelve a pintar Mis sorteos. */
async function contesta(cuentas: string[]): Promise<void> {
  const { anotarMisCuentas } = await import("../llave/sin-resolver");
  const { anotarLeida } = await import("../ingreso/las-de-antes");
  const { network } = await import("../stellar/config");
  anotarMisCuentas(network.name, TK, cuentas, localStorage);
  anotarLeida(TK);
  (await import("./history")).renderHistory(TK);
}

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  Object.assign(h, { preguntas: [], cadena: null, caida: false });
  const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const desde = html.indexOf('<section class="block app-only tab-hist" id="sec-history"');
  document.body.innerHTML = html.slice(desde, html.indexOf("</section>", html.indexOf('id="hist-vacio"')) + "</section>".length);
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  (await import("../ingreso/las-de-antes")).olvidarLoDeAntes();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Mis sorteos en el segundo aparato", () => {
  it("mientras el servicio no contesta dice que los busca, y en esa misma visita trae los del otro aparato", async () => {
    const hist = await import("./history");
    hist.renderHistory(TK);
    await calma();
    expect(vacia()).toBe("Buscando tus sorteos…");
    let llega: () => void = () => undefined;
    h.cadena = new Promise<void>((r) => (llega = r));
    await contesta([C]);
    await calma();
    // Ya se sabe de qué cuentas, y la cadena todavía no contestó: se sigue buscando.
    expect(h.preguntas.at(-1)).toEqual([C]);
    expect(vacia()).toBe("Buscando tus sorteos…");
    llega();
    await calma();
    expect(vacia()).toBeNull();
    expect(hist.historyOf(TK).map((e) => e.id)).toEqual(["42"]);
    // Con las mismas cuentas no se pregunta otra vez.
    const antes = h.preguntas.length;
    hist.renderHistory(TK);
    await calma();
    expect(h.preguntas).toHaveLength(antes);
  });

  it("si de verdad no tiene ninguno, lo dice recién cuando se sabe", async () => {
    const hist = await import("./history");
    hist.renderHistory(TK);
    await calma();
    expect(vacia()).toBe("Buscando tus sorteos…");
    await contesta([]);
    await calma();
    expect(vacia()).toBe("Todavía no hay sorteos.");
  });

  it("si el servicio o la cadena no contestan, no queda buscando para siempre", async () => {
    const hist = await import("./history");
    const { anotarSinRespuesta } = await import("../ingreso/las-de-antes");
    hist.renderHistory(TK);
    await calma();
    anotarSinRespuesta(TK);
    hist.renderHistory(TK);
    await calma();
    expect(vacia()).not.toBe("Buscando tus sorteos…");
    h.caida = true;
    await contesta([C]);
    await calma();
    expect(vacia()).not.toBe("Buscando tus sorteos…");
  });
});
