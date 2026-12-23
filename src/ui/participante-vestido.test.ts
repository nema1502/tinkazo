// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El celular de quien juega en la sala, con la pantalla del mundo: hace lo mismo que la vista de siempre (`espectador.ts`), con la cara de
 * quien sigue un sorteo en vivo. La sala es de mentira. Sin el mundo no baja nada de esto.
 */
const h = vi.hoisted(() => ({
  anotarse: vi.fn((..._a: unknown[]): any => undefined),
  seguir: vi.fn((..._a: unknown[]): any => undefined),
  escena: vi.fn((..._a: unknown[]): any => undefined),
  escenaBaja: true,
  prepara: vi.fn((..._a: unknown[]): any => undefined),
}));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "http://sala.test" }));
vi.mock("../sala/participante", async (orig) => ({
  ...(await orig<typeof import("../sala/participante")>()),
  anotarseEnSala: (...a: unknown[]) => h.anotarse(...a),
  seguirVivo: (...a: unknown[]) => h.seguir(...a),
}));
vi.mock("./show/cuadritos", () => ({ pasarEnCuadritos: (alCubrir: () => void) => (alCubrir(), Promise.resolve()) }));
vi.mock("./mundo/retratos", async (orig) => ({ ...(await orig<typeof import("./mundo/retratos")>()), prepararRetratos: () => undefined, ponerPersona: () => undefined, ponerEntero: () => undefined }));
vi.mock("../personajes/retrato", async (orig) => ({ ...(await orig<typeof import("../personajes/retrato")>()), prepararRetratosDe: (claves: readonly unknown[]) => void h.prepara(claves.length) }));
// El lienzo de quien ganó se mira en un navegador de verdad: acá, a quién pinta.
vi.mock("../juntos/mundo/gano", async (orig) => ({
  ...(await orig<typeof import("../juntos/mundo/gano")>()),
  pintarAQuienGano: async (_c: unknown, s: { nombres: readonly string[]; ganadores: readonly number[] }, k: number) => {
    if (!h.escenaBaja) throw new TypeError("no bajó");
    h.escena(s.nombres[s.ganadores[k] ?? -1]);
  },
}));

import { T } from "../i18n";
import { bytesToHex, hexToBytes } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import type { DatosParticipante, EscuchaDeParticipante } from "../sala/participante";
import { correrLaPagina } from "./participante-arranque";
import { abrirParticipanteVestido } from "./participante-vestido";

const P: DatosParticipante = { id: "AbCd1234", clave: "c".repeat(22), largos: true };
const capa = (): HTMLElement => document.getElementById("vivo") as HTMLElement;
const cara = (): string | undefined => capa().dataset.cara;
const escucha = (): EscuchaDeParticipante => h.seguir.mock.calls.at(-1)?.[3] as EscuchaDeParticipante;
const campo = (): HTMLInputElement => capa().querySelector("#jv-soy-q") as HTMLInputElement;
const linea = (): string => capa().querySelector(".jv-soy-linea")?.textContent ?? "";
const escribe = (x: string): void => {
  campo().value = x;
  campo().dispatchEvent(new Event("input", { bubbles: true }));
};
const suma = async (x?: string): Promise<void> => {
  if (x !== undefined) escribe(x);
  capa().querySelector<HTMLButtonElement>(".pv-entrar")?.click();
  await vi.advanceTimersByTimeAsync(0);
};
const lista = (): (string | null)[] => [...capa().querySelectorAll(".pv-lista li")].map((li) => li.textContent);
const NOMBRES = ["Ana", "Beto", "Nora", "Hugo"];
/** Una ronda de verdad para esa lista: con quién sale, sin adivinar. */
function ronda(nombres: readonly string[], k = 1): { r: { r: number; randomness: string; listHash: string; k: number }; salen: string[] } {
  const hash = bytesToHex(listHash([...nombres])), randomness = "ab".repeat(32);
  return { r: { r: 1, randomness, listHash: hash, k }, salen: select(hexToBytes(randomness), hexToBytes(hash), nombres.length, k).map((i) => nombres[i] as string) };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "<header></header><main></main>";
  let n = 100;
  h.escenaBaja = true;
  h.escena.mockReset();
  h.anotarse.mockReset().mockImplementation(async () => ({ ok: true, n: ++n }));
  h.seguir.mockReset().mockReturnValue({ parar: () => undefined });
});
afterEach(() => vi.useRealTimers());

describe("anotarse", () => {
  it("abre preguntando quién es, sigue la sala sin token y dice que es de ejemplo", () => {
    expect(abrirParticipanteVestido(P)).toBe(true);
    expect(cara()).toBe("quien");
    expect(h.seguir).toHaveBeenCalledWith("AbCd1234", P.clave, "http://sala.test", expect.anything());
    expect(capa().textContent).toContain(T.es.jiPEjemplo);
    expect(campo().getAttribute("autocomplete")).toBe("name");
    // Una sola capa, aunque la llamen dos veces.
    expect(abrirParticipanteVestido(P)).toBe(false);
    expect(document.querySelectorAll("#vivo")).toHaveLength(1);
  });

  it("manda el nombre, saluda con él y se ve en la lista, en el orden de la sala", async () => {
    abrirParticipanteVestido(P);
    escucha().alNombre(1, "Ana");
    await suma("  Beto  ");
    expect(h.anotarse).toHaveBeenCalledWith("AbCd1234", P.clave, "Beto", "http://sala.test");
    expect(cara()).toBe("hola");
    expect(capa().querySelector("h1.jv-soy-hola")?.textContent).toContain("Beto");
    expect(capa().textContent).toContain(T.es.jiPListo);
    expect(lista()).toEqual(["Ana", "Beto"]);
    // La fiesta del final necesita el muñeco de todos, también el propio, que en el dibujo de atrás no está.
    expect(h.prepara).toHaveBeenLastCalledWith(2);
    escucha().alQuitado?.(1);
    expect(lista()).toEqual(["Beto"]);
  });

  it("un nombre con enlace no se manda, y uno muy largo se acorta a la vista: el segundo toque lo manda", async () => {
    abrirParticipanteVestido(P);
    await suma("mira malo.xyz");
    expect(h.anotarse).not.toHaveBeenCalled();
    expect(linea()).toBe(T.es.jiPNombreMalo);
    await suma("María de los Ángeles Fernández de Córdova y Villarroel Quispe Mamani");
    expect(h.anotarse).not.toHaveBeenCalled();
    expect(campo().value).toBe("María de los Ángeles Fernández de Córdova y Villarroel");
    expect(linea()).toBe(T.es.jiPNombreAcortado);
    await suma();
    expect(h.anotarse).toHaveBeenCalledWith("AbCd1234", P.clave, "María de los Ángeles Fernández de Córdova y Villarroel", "http://sala.test");
  });

  it("mientras escribe dice el tope y lo deja de decir, y con el enlace de una pantalla anterior corta en 40", () => {
    abrirParticipanteVestido(P);
    escribe("a".repeat(61));
    expect(linea()).toBe(T.es.jiPNombreTope);
    escribe("a".repeat(60));
    expect(linea()).toBe("");
    escribe("🦙".repeat(57));
    expect(linea()).toBe(T.es.jiPNombrePesado);
    capa().remove();
    abrirParticipanteVestido({ id: P.id, clave: P.clave });
    expect(campo().maxLength).toBe(40);
  });

  it("si la sala no lo toma dice por qué, deja lo escrito y se puede probar de nuevo", async () => {
    for (const [motivo, clave] of [["llena", "jiPErrLlena"], ["red", "jiPErrRed"], ["repetido", "jiPErrRepetido"], ["rapido", "jiPErrOtro"], ["constructor", "jiPErrOtro"]] as const) {
      h.anotarse.mockResolvedValue({ ok: false, motivo });
      abrirParticipanteVestido(P);
      await suma("Ana");
      expect(linea(), motivo).toBe(T.es[clave]);
      expect(campo().value).toBe("Ana");
      expect(capa().querySelector<HTMLButtonElement>(".pv-entrar")?.disabled).toBe(false);
      capa().remove();
    }
  });

  it("dos toques seguidos lo anotan una vez", async () => {
    let llega: (x: unknown) => void = () => undefined;
    h.anotarse.mockImplementation(() => new Promise((r) => (llega = r)));
    abrirParticipanteVestido(P);
    await suma("Ana");
    await suma();
    capa().querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(h.anotarse).toHaveBeenCalledTimes(1);
    expect(linea()).toBe(T.es.jiPEstadoEntra);
    llega({ ok: true, n: 7 });
    await vi.advanceTimersByTimeAsync(0);
    expect(cara()).toBe("hola");
  });
});

describe("la espera", () => {
  it("sin señal lo dice sin tocar lo que escribe, y al volver deja de decirlo", () => {
    abrirParticipanteVestido(P);
    const antes = campo(), red = capa().querySelector<HTMLElement>(".jv-red");
    escribe("Ana");
    escucha().alReconectando?.(1);
    expect(red?.hidden).toBe(false);
    expect(red?.textContent).toBe(T.es.jiPReconectando);
    expect(campo()).toBe(antes);
    expect(campo().value).toBe("Ana");
    escucha().alReconecto?.();
    expect(red?.hidden).toBe(true);
  });

  it("si la pantalla quitó su nombre vuelve al campo, con lo que puede probar", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    escucha().alQuitado?.(101);
    expect(cara()).toBe("quien");
    expect(linea()).toBe(T.es.jiPNombreMalo);
  });

  it("la lista se cierra: quien está adentro espera, y quien no llegó lo sabe y mira", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    escucha().alCierre?.();
    expect(cara()).toBe("hola");
    expect(capa().textContent).toContain(T.es.jiPCerrada);
    capa().remove();
    abrirParticipanteVestido(P);
    escucha().alCierre?.();
    expect(cara()).toBe("mira");
    expect(capa().textContent).toContain(T.es.jiPTarde);
  });

  it("si la lista se cierra con su nombre en camino, no le dice que quedó afuera antes de saberlo", async () => {
    let llega: (x: unknown) => void = () => undefined;
    h.anotarse.mockImplementation(() => new Promise((r) => (llega = r)));
    abrirParticipanteVestido(P);
    await suma("Ana");
    escucha().alCierre?.();
    expect(cara()).toBe("quien");
    llega({ ok: true, n: 7 });
    await vi.advanceTimersByTimeAsync(0);
    expect(cara()).toBe("hola");
    capa().remove();
    abrirParticipanteVestido(P);
    await suma("Ana");
    escucha().alCierre?.();
    llega({ ok: false, motivo: "cerrada" });
    await vi.advanceTimersByTimeAsync(0);
    expect(cara()).toBe("mira");
  });

  it("si la sala se cierra avisa, deja de mirar y ofrece seguir", () => {
    const parar = vi.fn();
    h.seguir.mockReturnValue({ parar });
    abrirParticipanteVestido(P);
    escucha().alVencida?.();
    expect(parar).toHaveBeenCalled();
    expect(capa().textContent).toContain(T.es.jiPFin);
    expect(capa().querySelector("a.vv-tecla")?.getAttribute("href")).toBe("/");
  });
});

describe("cómo le fue", () => {
  const jugar = async (yo: string, k: number): Promise<string[]> => {
    abrirParticipanteVestido(P);
    NOMBRES.forEach((x, i) => x !== yo && escucha().alNombre(i + 1, x));
    h.anotarse.mockResolvedValue({ ok: true, n: NOMBRES.indexOf(yo) + 1 });
    if (NOMBRES.includes(yo)) await suma(yo);
    const { r, salen } = ronda(NOMBRES, k);
    escucha().alRonda?.(r);
    await vi.advanceTimersByTimeAsync(0);
    return salen;
  };

  it("quien salió se ve en grande con su nombre, y puede ver a los demás", async () => {
    const yo = ronda(NOMBRES, 2).salen[1] as string;
    const salen = await jugar(yo, 2);
    expect(cara()).toBe("gano");
    expect(h.escena).toHaveBeenCalledWith(yo);
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPTeToco);
    expect(capa().querySelector(".pv-marca")?.textContent).toBe(T.es.jiPMarcaEjemplo);
    capa().querySelector<HTMLButtonElement>(".vv-ver-todos")?.click();
    expect(cara()).toBe("todos");
    for (const s of salen) expect(capa().querySelector(".vv-tabla")?.textContent).toContain(s);
  });

  it("quien no salió ve quiénes, con la palabra Ejemplo al lado y algo para hacer después", async () => {
    const yo = NOMBRES.find((x) => !ronda(NOMBRES).salen.includes(x)) as string;
    const salen = await jugar(yo, 1);
    expect(cara()).toBe("todos");
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPNoGano);
    expect(capa().textContent).not.toContain(T.es.jiPTeToco);
    expect(capa().querySelector(".vv-tabla")?.textContent).toContain(salen[0]);
    expect(capa().querySelector(".pv-marca")?.textContent).toBe(T.es.jiPMarcaEjemplo);
    expect(capa().querySelector("a.vv-tecla")?.textContent).toBe(T.es.espHacerElTuyo);
  });

  it("si la fiesta no baja, los nombres escritos dicen lo mismo", async () => {
    h.escenaBaja = false;
    const yo = ronda(NOMBRES).salen[0] as string;
    await jugar(yo, 1);
    expect(cara()).toBe("todos");
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPTeToco);
    expect(capa().querySelector(".vv-tabla")?.textContent).toContain(yo);
  });

  it("sin haberse sumado ve igual quiénes salieron, y que quedó afuera", async () => {
    await jugar("nadie", 1);
    expect(cara()).toBe("todos");
    expect(capa().textContent).toContain(T.es.jiPTarde);
    expect(capa().textContent).toContain(ronda(NOMBRES).salen[0]);
  });

  it("si la lista del celular no es la que se cerró, no afirma nada", async () => {
    abrirParticipanteVestido(P);
    escucha().alNombre(1, "Ana");
    await suma("Beto");
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: "b".repeat(64), k: 1 });
    expect(cara()).toBe("aviso");
    expect(capa().textContent).toContain(T.es.jiPNoSePudo);
    expect(capa().textContent).not.toContain(T.es.jiPTeToco);
  });

  it("un enlace roto se dice, sin buscar ninguna sala y con la salida", () => {
    expect(abrirParticipanteVestido(null)).toBe(false);
    expect(h.seguir).not.toHaveBeenCalled();
    expect(capa().textContent).toContain(T.es.espEnlaceRoto);
    expect(capa().querySelector("a.vv-tecla")?.textContent).toBe(T.es.espIrALaPagina);
  });
});

describe("cómo entra a la página", () => {
  const MAIN = readFileSync("src/main.ts", "utf8").replaceAll("\r\n", "\n");

  it("sin el mundo, la vista de siempre se abre con las mismas líneas", () => {
    expect(MAIN).toContain('const juegaDesdeSuCelular = conMundo && location.hash.startsWith("#participante=");');
    expect(MAIN).toContain('else if (location.hash.startsWith("#participante=")) {\n  void Promise.all([import("./ui/espectador"), import("./sala/participante")]).then(([m, p]) => {');
    // Solo se pide con el mundo: nadie más lo importa.
    expect(MAIN).not.toContain("participante-vestido");
  });

  it("la página se corre antes de que se arme nada, y lo suyo queda a la vista", () => {
    const corre = MAIN.indexOf("if (juegaDesdeSuCelular) correrLaPagina();");
    expect(corre).toBeGreaterThan(0);
    expect(corre).toBeLessThan(MAIN.indexOf("pedirElMundo("));
    correrLaPagina();
    expect(getComputedStyle(document.querySelector("header") as Element).display).toBe("none");
    abrirParticipanteVestido(P);
    expect(getComputedStyle(capa()).display).not.toBe("none");
  });

  it("la hoja no toca otra cosa que su pantalla", () => {
    const css = readFileSync("src/ui/participante-vestido.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes pv-[^\n]+/g, "");
    for (const regla of css.split("}").map((x) => x.split("{").at(-2)?.trim() ?? "").filter((x) => x && !x.startsWith("@"))) expect(regla).toMatch(/^#vivo(#vivo)?\.participa/);
  });
});
