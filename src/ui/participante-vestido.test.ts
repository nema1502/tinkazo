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
  escenaBaja: "si" as "si" | "falla" | "colgada" | "sin lienzo",
  alista: 0,
  busca: 0,
  frena: null as Promise<unknown> | null,
  prepara: vi.fn((..._a: unknown[]): any => undefined),
  pone: vi.fn((..._a: unknown[]): any => undefined),
}));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "http://sala.test" }));
vi.mock("../sala/participante", async (orig) => ({
  ...(await orig<typeof import("../sala/participante")>()),
  anotarseEnSala: (...a: unknown[]) => h.anotarse(...a),
  seguirVivo: (...a: unknown[]) => h.seguir(...a),
}));
vi.mock("./show/cuadritos", () => ({ pasarEnCuadritos: (alCubrir: () => void) => (alCubrir(), Promise.resolve()) }));
vi.mock("./mundo/retratos", async (orig) => ({ ...(await orig<typeof import("./mundo/retratos")>()), prepararRetratos: () => undefined, ponerPersona: (caja: HTMLElement, clave: unknown) => void h.pone(caja.className, clave), ponerEntero: () => undefined }));
vi.mock("../personajes/retrato", async (orig) => ({ ...(await orig<typeof import("../personajes/retrato")>()), prepararRetratosDe: (claves: readonly unknown[]) => void h.prepara(claves.length) }));
// El lienzo de quien ganó se mira en un navegador de verdad: acá, a quién pinta.
vi.mock("../juntos/mundo/gano", async (orig) => ({
  ...(await orig<typeof import("../juntos/mundo/gano")>()),
  pintarAQuienGano: async (caja: HTMLElement, s: { nombres: readonly string[]; ganadores: readonly number[] }, k: number) => {
    if (h.escenaBaja === "falla") throw new TypeError("no bajó");
    if (h.escenaBaja === "sin lienzo") throw new Error("Este navegador no da un lienzo");
    if (h.escenaBaja === "colgada") await new Promise(() => undefined);
    if (h.escenaBaja === "si") caja.prepend(Object.assign(document.createElement("canvas"), { className: "vv-lienzo" }));
    h.escena(s.nombres[s.ganadores[k] ?? -1]);
  },
}));

vi.mock("../quien-es-quien", async (orig) => {
  const m = await orig<typeof import("../quien-es-quien")>();
  return { ...m, alistarLaGente: (...a: Parameters<typeof m.alistarLaGente>) => (h.alista++, m.alistarLaGente(...a)), quienEsQuienDeATramos: async (...a: Parameters<typeof m.quienEsQuienDeATramos>) => (h.busca++, await h.frena, m.quienEsQuienDeATramos(...a)) };
});

import { setLang, T } from "../i18n";
import { elegir } from "../personajes/motor";
import { bytesToHex, hexToBytes } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import type { DatosParticipante, EscuchaDeParticipante } from "../sala/participante";
import { abrirAlParticipante, correrLaPagina } from "./participante-arranque";
import { abrirParticipanteVestido } from "./participante-vestido";
import { avisarEnlaceRoto } from "./espectador";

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
/** Lo que llega de la sala se dibuja junto, un momento después. */
const llego = async (f?: () => unknown): Promise<void> => {
  f?.();
  await vi.advanceTimersByTimeAsync(100);
};
/** Los nombres, con la lista abierta. */
const abreLaLista = (): void => {
  const d = capa().querySelector<HTMLDetailsElement>(".pv-lista") as HTMLDetailsElement;
  d.open = true;
  d.dispatchEvent(new Event("toggle"));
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
  localStorage.clear();
  h.alista = 0;
  h.busca = 0;
  h.frena = null;
  let n = 100;
  h.escenaBaja = "si";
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

  it.each(["es", "en"] as const)("antes de sumarse dice quién va a ver su nombre, y el lector lo lee con el campo (%s)", (lang) => {
    setLang(lang);
    try {
      abrirParticipanteVestido(P);
      const aviso = document.getElementById(campo().getAttribute("aria-describedby") ?? "");
      expect(aviso?.textContent).toBe(T[lang].jiPQuienVe);
      expect(aviso?.textContent).toMatch(lang === "es" ? /verán tu nombre/ : /will see your name/);
      expect(aviso?.closest("[hidden]")).toBeNull();
      expect(aviso?.nextElementSibling).toBe(capa().querySelector(".pv-entrar"));
    } finally {
      setLang("es");
    }
  });

  it("manda el nombre, saluda con él y se ve en la lista, en el orden de la sala", async () => {
    abrirParticipanteVestido(P);
    escucha().alNombre(1, "Ana");
    await suma("  Beto  ");
    expect(h.anotarse).toHaveBeenCalledWith("AbCd1234", P.clave, "Beto", "http://sala.test");
    expect(cara()).toBe("hola");
    expect(capa().querySelector("h1.jv-soy-hola")?.textContent).toContain("Beto");
    expect(document.activeElement).toBe(capa().querySelector("h1.jv-soy-hola"));
    expect(capa().textContent).toContain(T.es.jiPListo);
    // Cerrada no arma ningún renglón.
    expect(lista()).toEqual([]);
    abreLaLista();
    expect(lista()).toEqual(["Ana", "Beto"]);
    // La fiesta del final necesita el muñeco de todos, también el propio, que en el dibujo de atrás no está.
    expect(h.prepara).toHaveBeenLastCalledWith(2);
    await llego(() => escucha().alQuitado?.(1));
    expect(lista()).toEqual(["Beto"]);
  });

  it("mientras escribe ya se ve su muñeco: el mismo con el que va a estar en la lista y en el juego", async () => {
    const { quienEsQuien } = await import("../quien-es-quien");
    // Alguien que, solo, se vería igual que otra persona de la lista: en la lista le toca otro.
    const { clave } = await import("../personajes/clave");
    const antes = Array.from({ length: 40 }, (_, i) => `Persona ${i + 1}`);
    const quien = Array.from({ length: 400 }, (_, i) => `Nora ${i + 1}`).find((n) => JSON.stringify(elegir(quienEsQuien([...antes, n]).clave(n) as never)) !== JSON.stringify(elegir(clave(n) as never))) as string;
    expect(quien).toBeTruthy();
    abrirParticipanteVestido(P);
    await llego(() => antes.forEach((n, i) => escucha().alNombre(i + 1, n)));
    escribe(quien);
    await vi.advanceTimersByTimeAsync(400);
    expect(h.pone.mock.calls.filter(([c]) => c === "vv-fig").at(-1)?.[1]).toBe(quienEsQuien([...antes, quien]).clave(quien));
  });

  it("su muñeco se busca de a tramos y solo si cambió algo: un aviso de la señal no recorre la lista otra vez", async () => {
    abrirParticipanteVestido(P);
    await llego(() => NOMBRES.forEach((n, i) => escucha().alNombre(i + 1, n)));
    escribe("Rosa");
    await vi.advanceTimersByTimeAsync(400);
    const antes = h.busca;
    expect(antes).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) {
      escucha().alReconectando?.(3);
      escucha().alReconecto?.();
    }
    await vi.advanceTimersByTimeAsync(400);
    expect(h.busca).toBe(antes);
    await llego(() => escucha().alNombre(9, "Tito"));
    expect(h.busca).toBe(antes + 1);
  });

  it("si cambia lo escrito mientras se buscaba su muñeco, vale lo último", async () => {
    const { quienEsQuien } = await import("../quien-es-quien");
    abrirParticipanteVestido(P);
    let suelta = (): void => undefined;
    h.frena = new Promise<void>((r) => (suelta = r));
    escribe("Rosa");
    await vi.advanceTimersByTimeAsync(400);
    h.frena = null;
    escribe("Hugo");
    await vi.advanceTimersByTimeAsync(400);
    suelta();
    await vi.advanceTimersByTimeAsync(400);
    const puestas = h.pone.mock.calls.filter(([c]) => c === "vv-fig").map(([, k]) => k);
    expect(puestas.at(-1)).toBe(quienEsQuien(["Hugo"]).clave("Hugo"));
    expect(puestas).not.toContain(quienEsQuien(["Rosa"]).clave("Rosa"));
  });

  it("un nombre que en grande se partiría al medio va más chico", async () => {
    for (const [nombre, chico] of [["Mia Montenegro", true], ["Mia Rojas Paz", false]] as const) {
      document.getElementById("vivo")?.remove();
      abrirParticipanteVestido({ ...P, id: chico ? "IjKl1234" : "IjKl5678" });
      await suma(nombre);
      expect(capa().querySelector(".jv-soy-hola")!.classList.contains("pv-largo"), nombre).toBe(chico);
    }
  });

  it("de una sola letra no se manda, y dice que le faltan letras", async () => {
    abrirParticipanteVestido(P);
    await suma("J");
    expect(h.anotarse).not.toHaveBeenCalled();
    expect(linea()).toBe(T.es.jiPNombreCorto);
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

  it("escribir o tocar antes de sumarse no anuncia que algo está entrando: esta página ya llegó entera", () => {
    abrirParticipanteVestido(P);
    const escritos = new MutationObserver(() => undefined);
    escritos.observe(capa().querySelector(".jv-soy-linea") as HTMLElement, { childList: true });
    escribe("Ana Quispe");
    expect(escritos.takeRecords().flatMap((m) => [...m.addedNodes].map((n) => n.textContent))).toEqual([]);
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

describe("quien mira con un enlace incompleto", () => {
  it("lee el mismo aviso que quien llega a anotarse, con su tecla para seguir", async () => {
    vi.useRealTimers();
    history.replaceState(null, "", "/?mundo=1#espectador=roto");
    try {
      avisarEnlaceRoto("es");
      await vi.waitFor(() => expect(capa().querySelector(".vv-dice-hola h1")?.textContent).toBe(T.es.espEnlaceRoto));
      expect([...capa().querySelectorAll("a.vv-tecla")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([[T.es.espIrALaPagina, "/"]]);
      expect(document.querySelector(".espectador")).toBeNull();
      // La página de atrás queda corrida, y el foco en lo que hay que leer.
      expect(document.body.dataset.participa).toBe("");
      await vi.waitFor(() => expect(document.activeElement).toBe(capa().querySelector(".vv-dice-hola h1")));
    } finally {
      history.replaceState(null, "", "/");
      delete document.body.dataset.participa;
    }
  });

  it("si la pantalla del mundo no termina de bajar, sale el aviso de siempre", async () => {
    vi.doMock("./participante-arranque", () => ({ correrLaPagina: () => {}, abrirAlParticipante: () => new Promise(() => {}) }));
    history.replaceState(null, "", "/?mundo=1#espectador=roto");
    try {
      avisarEnlaceRoto("es");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(document.querySelector(".espectador-roto")).toBeNull();
      await vi.advanceTimersByTimeAsync(1_100);
      expect(document.querySelector(".espectador-roto .espera-motivo")?.textContent).toBe(T.es.espEnlaceRoto);
    } finally {
      vi.doUnmock("./participante-arranque");
      history.replaceState(null, "", "/");
    }
  });

  it("y con la página ya corrida, su botón la carga de verdad: atrás no quedaba nada", async () => {
    document.querySelector(".espectador-roto")?.remove();
    const recargar = vi.fn(), real = window.location;
    vi.stubGlobal("location", new Proxy({}, { get: (_, c) => (c === "reload" ? recargar : Reflect.get(real, c, real)) }));
    vi.doMock("./participante-arranque", () => ({ correrLaPagina: () => {}, abrirAlParticipante: () => new Promise(() => {}) }));
    history.replaceState(null, "", "/?mundo=1#espectador=roto");
    try {
      avisarEnlaceRoto("es");
      // Lo que hace `correrLaPagina`, que acá es de mentira.
      document.body.dataset.participa = "";
      await vi.advanceTimersByTimeAsync(6_100);
      document.querySelector<HTMLButtonElement>(".espectador-roto .espera-accion")?.click();
      expect(recargar).toHaveBeenCalledTimes(1);
      expect(real.hash).toBe("");
    } finally {
      vi.doUnmock("./participante-arranque");
      vi.unstubAllGlobals();
      delete document.body.dataset.participa;
      history.replaceState(null, "", "/");
    }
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

  it("si quitaron su nombre vuelve al campo, y solo a quien puso uno para revisar se le dice que pruebe con otro", async () => {
    for (const [nombre, dice] of [["pendejo", T.es.jiPNombreMalo], ["Ana", T.es.jiPQuitado]] as const) {
      document.getElementById("vivo")?.remove();
      localStorage.clear();
      h.anotarse.mockResolvedValue({ ok: true, n: 101 });
      abrirParticipanteVestido(P);
      await suma(nombre);
      await llego(() => escucha().alQuitado?.(101));
      expect([cara(), linea()], nombre).toEqual(["quien", dice]);
    }
  });

  it("si la lista se abre otra vez sin que haya habido ronda, a quien llegó tarde se le vuelve a ofrecer el campo", async () => {
    abrirParticipanteVestido(P);
    await llego(() => (escucha().alNombre(1, "Ana"), escucha().alCierre?.()));
    expect(cara()).toBe("mira");
    await llego(() => escucha().alReabre?.());
    expect([cara(), linea()]).toEqual(["quien", T.es.jiPReabrio]);
    await suma("Beto");
    expect(cara()).toBe("hola");
  });

  it("a quien la pantalla sacó de la lista no se le dice que llegó tarde: su nombre no entró, y a quién avisarle", async () => {
    abrirParticipanteVestido(P);
    await suma("Beto");
    // Antes del sorteo no se afirma que está en la lista: puede estar esperando que alguien mire su nombre.
    expect(capa().textContent).toContain(T.es.jiPListo);
    expect(capa().textContent).not.toContain(T.es.vvAdentro);
    await llego(() => (escucha().alCierre?.(), NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alQuitado?.(101)));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(T.es.jiPNoEntro);
    await llego(() => escucha().alRonda?.(ronda(NOMBRES).r));
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPNoEntro);
    expect(capa().textContent).not.toContain(T.es.jiPTarde);
  });

  it("la lista se cierra: quien está adentro espera, y quien no llegó lo sabe y mira", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    await llego(() => escucha().alCierre?.());
    expect(cara()).toBe("hola");
    expect(capa().textContent).toContain(T.es.jiPCerrada);
    // Otro celular, que nunca se anotó.
    capa().remove();
    localStorage.clear();
    abrirParticipanteVestido(P);
    await llego(() => escucha().alCierre?.(true));
    expect(cara()).toBe("mira");
    expect(capa().textContent).toContain(T.es.jiPTarde);
    // Que espere el número es para quien está adentro. A quien no, qué puede hacer, y nada de «Ya vamos».
    expect(capa().textContent).toContain(T.es.jiPSiOtraSumate);
    for (const x of [T.es.jiPCerrada, T.es.vvYaVamos]) expect(capa().textContent).not.toContain(x);
    // Sale la ronda, que no es la suya: lee lo mismo, y le queda algo para tocar.
    const antes = capa().querySelector("h1.pv-tarde")?.textContent;
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alRonda?.(ronda(NOMBRES).r, true)));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(antes);
    expect(capa().textContent).not.toContain(T.es.vvYaVamos);
    // Con una sala que no sabe abrir la lista otra vez, no se le promete.
    capa().remove();
    abrirParticipanteVestido(P);
    await llego(() => escucha().alCierre?.(false));
    expect(capa().textContent).not.toContain(T.es.jiPSiOtraSumate);
  });

  it("si la lista se cierra con su nombre en camino, no le dice que quedó afuera antes de saberlo", async () => {
    let llega: (x: unknown) => void = () => undefined;
    h.anotarse.mockImplementation(() => new Promise((r) => (llega = r)));
    abrirParticipanteVestido(P);
    await suma("Ana");
    await llego(() => escucha().alCierre?.());
    expect(cara()).toBe("quien");
    llega({ ok: true, n: 7 });
    await vi.advanceTimersByTimeAsync(0);
    expect(cara()).toBe("hola");
    capa().remove();
    abrirParticipanteVestido(P);
    await suma("Ana");
    await llego(() => escucha().alCierre?.());
    llega({ ok: false, motivo: "cerrada" });
    await vi.advanceTimersByTimeAsync(0);
    expect(cara()).toBe("mira");
  });

  it.each([["cerrada", "la lista ya cerró", "jiPCerrada"], ["rapido", "había mucha gente a la vez", "jiPErrOtro"]] as const)("si el primer envío quedó sin respuesta y al probar de nuevo (%s) %s, no le dice que quedó afuera", async (motivo, _, dice) => {
    h.anotarse.mockResolvedValueOnce({ ok: false, motivo: "red" }).mockResolvedValue({ ok: false, motivo });
    abrirParticipanteVestido(P);
    // La llave del celular se arma al mandar, y acá el envío es de mentira.
    localStorage.setItem(`tk-participante:${P.id}`, "k".repeat(22));
    await suma("Ana");
    expect(linea()).toBe(T.es.jiPErrRed);
    await suma();
    expect(linea()).toBe(T.es[dice]);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.()));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(T.es.jiPCerrada);
    const { r: sale, salen } = ronda(NOMBRES);
    await llego(() => escucha().alRonda?.(sale));
    expect(capa().textContent).not.toContain(T.es.jiPTarde);
    expect(capa().textContent).toContain(salen[0]);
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

describe("al volver a la página", () => {
  const vuelve = (): void => {
    capa().remove();
    abrirParticipanteVestido(P);
  };

  it("quien está en la lista entra solo, con la lista abierta o cerrada, y se entera de cómo le fue", async () => {
    abrirParticipanteVestido(P);
    h.anotarse.mockResolvedValue({ ok: true, n: 2 });
    await suma("Beto");
    vuelve();
    // Hasta que la sala conteste, su nombre ya está escrito.
    expect(campo().value).toBe("Beto");
    await llego(() => (escucha().alNombre(1, "Ana"), escucha().alNombre(2, "Beto")));
    expect(cara()).toBe("hola");
    expect(capa().querySelector("h1.jv-soy-hola")?.textContent).toContain("Beto");
    vuelve();
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.()));
    expect(cara()).toBe("hola");
    expect(capa().textContent).not.toContain(T.es.jiPTarde);
    vuelve();
    const { r: sale, salen } = ronda(NOMBRES);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alRonda?.(sale), escucha().alCierre?.()));
    expect(capa().textContent).toContain(salen.includes("Beto") ? T.es.jiPTeToco : T.es.jiPNoGano);
  });

  it("si la sala sacó su nombre mientras no miraba, ese número ya no está: quedó afuera, y en otra sala nadie lo reconoce", async () => {
    abrirParticipanteVestido(P);
    h.anotarse.mockResolvedValue({ ok: true, n: 2 });
    await suma("Beto");
    vuelve();
    await llego(() => (escucha().alNombre(1, "Ana"), escucha().alCierre?.()));
    expect(cara()).toBe("mira");
    expect(capa().textContent).toContain(T.es.jiPNoEntro);
    capa().remove();
    abrirParticipanteVestido({ ...P, id: "ZyXw9876" });
    expect(campo().value).toBe("");
    await llego(() => escucha().alNombre(2, "Beto"));
    expect(cara()).toBe("quien");
  });

  it.each([["repetido", "jiPTarde"], ["llena", "jiPTarde"], ["quitado", "jiPNoEntro"]] as const)("si la sala le dijo que no (%s) y recarga, no se le pide que espere el número: se le dice que quedó afuera", async (motivo, clave) => {
    abrirParticipanteVestido(P);
    localStorage.setItem(`tk-participante:${P.id}`, "k".repeat(22));
    h.anotarse.mockResolvedValue(motivo === "quitado" ? { ok: true, n: 9 } : { ok: false, motivo });
    await suma("Ana");
    if (motivo === "quitado") await llego(() => escucha().alQuitado?.(9));
    vuelve();
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.(true)));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(T.es[clave]);
    expect(capa().textContent).not.toContain(T.es.vvYaVamos);
    // Prueba otra vez y se queda sin respuesta: ahí vuelve a no saberse.
    await llego(() => escucha().alReabre?.());
    h.anotarse.mockResolvedValue({ ok: false, motivo: "red" });
    await suma("Ana Quispe");
    vuelve();
    await llego(() => escucha().alCierre?.(true));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(T.es.jiPCerrada);
  });

  it("a quien quitaron en una ronda, si recarga en la que sigue, no se le vuelve a decir ni se le cuenta quién salió", async () => {
    for (const como of ["alOtra", "alReabre"] as const) {
      document.getElementById("vivo")?.remove();
      localStorage.clear();
      localStorage.setItem(`tk-participante:${P.id}`, "k".repeat(22));
      h.anotarse.mockResolvedValue({ ok: true, n: 9 });
      abrirParticipanteVestido(P);
      await suma("Hugo Paz");
      await llego(() => escucha().alQuitado?.(9));
      await llego(() => escucha()[como]?.());
      vuelve();
      const { r: sale, salen } = ronda(NOMBRES);
      await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.(true), escucha().alRonda?.(sale, true)));
      expect(capa().querySelector("h1.pv-tarde")?.textContent, como).toBe(T.es.jiPTarde);
      expect(capa().textContent, como).not.toContain(salen[0]);
    }
  });

  it("si mandó su nombre y no supo si entró, no se le dice que quedó afuera", async () => {
    localStorage.setItem(`tk-participante:${P.id}`, "k".repeat(22));
    abrirParticipanteVestido(P);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.()));
    expect(capa().querySelector("h1.pv-tarde")?.textContent).toBe(T.es.jiPCerrada);
    expect(capa().textContent).not.toContain(T.es.jiPTarde);
    const { r: sale, salen } = ronda(NOMBRES);
    await llego(() => escucha().alRonda?.(sale));
    expect(cara()).toBe("todos");
    expect(capa().textContent).not.toContain(T.es.jiPTarde);
    expect(capa().textContent).toContain(salen[0]);
  });
});

describe("con mucha gente", () => {
  it("los nombres que llegan juntos se dibujan una vez, después de saber de a tramos quién es quién", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    h.prepara.mockClear();
    h.alista = 0;
    await llego(() => {
      for (let i = 1; i <= 40; i++) escucha().alNombre(i, `Persona ${i}`);
      expect(h.prepara).not.toHaveBeenCalled();
    });
    expect(h.alista).toBe(1);
    expect(h.prepara).toHaveBeenCalledTimes(1);
    expect(capa().querySelector(".vv-cuantos b")?.textContent).toBe("41");
  });

  it("con la lista abierta, quien ya estaba conserva su renglón, y al cerrarse la sala sigue abierta", async () => {
    abrirParticipanteVestido(P);
    await suma("Beto");
    abreLaLista();
    const suyo = capa().querySelector(".pv-lista li");
    await llego(() => escucha().alNombre(1, "Ana"));
    expect(lista()).toEqual(["Ana", "Beto"]);
    expect(capa().querySelectorAll(".pv-lista li")[1]).toBe(suyo);
    await llego(() => escucha().alCierre?.());
    expect(capa().querySelector<HTMLDetailsElement>(".pv-lista")?.open).toBe(true);
    expect(lista()).toEqual(["Ana", "Beto"]);
  });
});

describe("cómo le fue", () => {
  const jugar = async (yo: string, k: number, reabre = true): Promise<string[]> => {
    abrirParticipanteVestido(P);
    NOMBRES.forEach((x, i) => x !== yo && escucha().alNombre(i + 1, x));
    h.anotarse.mockResolvedValue({ ok: true, n: NOMBRES.indexOf(yo) + 1 });
    if (NOMBRES.includes(yo)) await suma(yo);
    const { r, salen } = ronda(NOMBRES, k);
    await llego(() => escucha().alRonda?.(r, reabre));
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
    // El botón que tocó ya no está: el foco sigue en el título de lo que se ve.
    expect(document.activeElement).toBe(capa().querySelector(".vv-escena h1"));
    // La señal va y viene, o la sala se cierra: se queda donde eligió.
    escucha().alReconectando?.(1);
    escucha().alVencida?.();
    expect(cara()).toBe("todos");
  });

  it("en la fiesta no hay ningún renglón de más: la promesa de otra ronda se lee al ver a todos", async () => {
    const yo = ronda(NOMBRES, 2).salen[0] as string, pie = (): HTMLElement => capa().querySelector(".vv-acciones .jv-sigue") as HTMLElement;
    await jugar(yo, 2);
    expect([cara(), pie().hidden]).toEqual(["gano", true]);
    // Que no haya señal o que la sala se cierre no le cambia nada a quien está mostrando que salió: tampoco se dice en voz alta.
    const oir = (): string | null | undefined => capa().querySelector(".pv-oir")?.textContent, dicho = oir();
    escucha().alReconectando?.(1);
    expect([pie().hidden, oir()]).toEqual([true, dicho]);
    escucha().alReconecto?.();
    expect([pie().hidden, oir()]).toEqual([true, dicho]);
    capa().querySelector<HTMLButtonElement>(".vv-ver-todos")?.click();
    expect([cara(), pie().hidden, pie().textContent]).toEqual(["todos", false, T.es.jiPSiOtra]);
  });

  it("si la sala se cierra durante la fiesta no aparece ninguna caja: el botón pasa a ser el grande, y se lee al ver a todos", async () => {
    const yo = ronda(NOMBRES, 2).salen[0] as string, pie = (): HTMLElement => capa().querySelector(".vv-acciones .jv-sigue") as HTMLElement;
    await jugar(yo, 2);
    escucha().alVencida?.();
    expect([cara(), pie().hidden, capa().querySelector("a.vv-tecla")?.textContent]).toEqual(["gano", true, T.es.espHacerElTuyo]);
    capa().querySelector<HTMLButtonElement>(".vv-ver-todos")?.click();
    expect([cara(), pie().hidden, pie().textContent]).toEqual(["todos", false, T.es.jiPFin]);
  });

  it("si ya empieza otra, eso sí se dice en la fiesta", async () => {
    const yo = ronda(NOMBRES, 2).salen[0] as string, pie = (): HTMLElement => capa().querySelector(".vv-acciones .jv-sigue") as HTMLElement;
    await jugar(yo, 2);
    await llego(() => escucha().alOtra?.());
    expect([cara(), pie().hidden, pie().textContent, capa().querySelector(".pv-oir")?.textContent]).toEqual(["gano", false, T.es.jiPYaOtra, T.es.jiPYaOtra]);
  });

  it("mientras la fiesta baja se lee que le tocó y su nombre, y si llega tarde no tapa a todos", async () => {
    h.escenaBaja = "colgada";
    const yo = ronda(NOMBRES, 2).salen[0] as string;
    await jugar(yo, 2);
    expect(cara()).toBe("gano");
    const dice = capa().querySelector(".pv-salio") as HTMLElement;
    expect(dice.textContent).toBe(`${T.es.jiPTeToco}${yo}`);
    expect(dice.closest(".sr-only")).toBeNull();
    const marco = dice.parentElement as HTMLElement;
    capa().querySelector<HTMLButtonElement>(".vv-ver-todos")?.click();
    // Es lo que mira la escena antes de dibujar.
    expect(marco.isConnected).toBe(false);
  });

  it("si no hay dónde dibujar la fiesta, los nombres escritos dicen lo mismo", async () => {
    h.escenaBaja = "sin lienzo";
    await jugar(ronda(NOMBRES).salen[0] as string, 1);
    expect(cara()).toBe("todos");
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPTeToco);
  });

  it("si la sala contesta que entró después de la ronda, se corrige lo que se lee", async () => {
    const yo = NOMBRES.find((x) => !ronda(NOMBRES).salen.includes(x)) as string;
    let llega: (x: unknown) => void = () => undefined;
    h.anotarse.mockImplementation(() => new Promise((r) => (llega = r)));
    abrirParticipanteVestido(P);
    await suma(yo);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alRonda?.(ronda(NOMBRES).r)));
    expect(cara()).toBe("todos");
    await llego(() => llega({ ok: true, n: NOMBRES.indexOf(yo) + 1 }));
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPNoGano);
  });

  it("quien no salió ve quiénes, con la palabra Ejemplo al lado y algo para hacer después", async () => {
    const yo = NOMBRES.find((x) => !ronda(NOMBRES).salen.includes(x)) as string;
    const salen = await jugar(yo, 1);
    expect(cara()).toBe("todos");
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPNoGano);
    expect(capa().textContent).not.toContain(T.es.jiPTeToco);
    expect(capa().querySelector(".vv-tabla")?.textContent).toContain(salen[0]);
    expect(capa().querySelector(".pv-marca")?.textContent).toBe(T.es.jiPMarcaEjemplo);
    // Se va de la página, así que con la sala abierta no es lo grande.
    expect([capa().querySelector("a.vv-boton")?.textContent, capa().querySelector(".vv-tecla:not(.pv-entrar)")]).toEqual([T.es.espHacerElTuyo, null]);
    // Y que si juegan otra ya está adentro: no tiene que hacer nada.
    expect(capa().textContent).toContain(T.es.jiPSiOtra);
    expect(capa().querySelector(".pv-oir")?.textContent).toContain(T.es.jiPSiOtra);
  });

  it("si van a jugar otra, quien ya jugó sigue viendo cómo le fue hasta que sale el que sigue, y quien quedó afuera se puede anotar", async () => {
    abrirParticipanteVestido(P);
    await llego(() => NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)));
    const uno = ronda(NOMBRES);
    await llego(() => (escucha().alCierre?.(), escucha().alRonda?.(uno.r)));
    expect(cara()).toBe("aviso");
    await llego(() => escucha().alOtra?.());
    expect([cara(), linea()]).toEqual(["quien", T.es.jiPOtra]);
    await suma("Carla");
    await llego();
    expect(cara()).toBe("hola");
    const dos = ronda([...NOMBRES, "Carla"]);
    await llego(() => (escucha().alCierre?.(), escucha().alRonda?.({ ...dos.r, r: 2 })));
    const cual = cara(), escrito = (): string => capa().querySelector(".vv-escena")?.textContent ?? "", dice = escrito();
    expect(["todos", "gano"]).toContain(cual);
    // La lista vuelve a abrirse y entra alguien más: cómo le fue no se borra, y el pie dice que empieza otra con él adentro.
    await llego(() => (escucha().alOtra?.(), escucha().alNombre(9, "Zoe")));
    expect([cara(), escrito()]).toEqual([cual, dice.split(T.es.jiPSiOtra as string).join(T.es.jiPYaOtra as string)]);
    expect([capa().querySelector<HTMLElement>(".vv-acciones .jv-sigue")?.hidden, capa().querySelector(".pv-oir")?.textContent]).toEqual([false, T.es.jiPYaOtra]);
  });

  it("a quien lo quitan después de haber jugado, por ejemplo porque ya salió, no le dice que su nombre esté mal", async () => {
    const yo = ronda(NOMBRES).salen[0] as string;
    await jugar(yo, 1);
    await llego(() => (escucha().alOtra?.(), escucha().alQuitado?.(NOMBRES.indexOf(yo) + 1)));
    expect([cara(), linea()]).toEqual(["quien", T.es.jiPQuitado]);
  });

  it("sin señal con el resultado a la vista lo dice en el pie, en vez de prometer la ronda que sigue, y al volver lo saca", async () => {
    const salio = ronda(NOMBRES).salen[0] as string, otra = NOMBRES.find((x) => x !== salio) as string;
    for (const yo of [salio, otra]) {
      document.getElementById("vivo")?.remove();
      localStorage.clear();
      await jugar(yo, 1);
      const pie = (): string | null | undefined => capa().querySelector(".vv-acciones .jv-sigue")?.textContent, oir = (): string | null | undefined => capa().querySelector(".pv-oir")?.textContent, promete = pie();
      expect(promete).toBe(T.es.jiPSiOtra);
      escucha().alReconectando?.(1);
      // En la fiesta de quien salió se calla.
      if (yo === otra) expect([pie(), oir()], yo).toEqual([T.es.jiPReconectando, T.es.jiPReconectando]);
      else expect(oir(), yo).toContain(T.es.jiPTeToco);
      // Al volver, el lector de pantalla no repite todo el resultado.
      escucha().alReconecto?.();
      expect(pie(), yo).toBe(promete);
      if (yo === otra) expect(oir()).toBe(promete);
    }
    // También mientras abren la lista para otra.
    document.getElementById("vivo")?.remove();
    localStorage.clear();
    await jugar(NOMBRES[0] as string, 1);
    await llego(() => escucha().alOtra?.());
    escucha().alReconectando?.(1);
    expect(capa().querySelector(".vv-acciones .jv-sigue")?.textContent).toBe(T.es.jiPReconectando);
  });

  it("con una sala que no sabe abrir la lista otra vez, a quien llegó tarde no le promete que se va a poder anotar", async () => {
    await jugar("nadie", 1, false);
    expect(capa().textContent).toContain(T.es.jiPTarde);
    expect([cara(), capa().querySelector("a.vv-tecla")?.textContent]).toEqual(["aviso", T.es.espHacerElTuyo]);
    expect(capa().textContent).not.toContain(T.es.jiPSiOtraSumate);
  });

  it("a quien llegó tarde, con la ronda ya salida le queda algo para tocar, sin nombrar a quien salió, y si llega mientras mira también", async () => {
    abrirParticipanteVestido(P);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.(true)));
    const enlace = (): HTMLAnchorElement | null => capa().querySelector(".vv-barra > a.pv-salir");
    // Todavía no salió nadie: se espera la ronda.
    expect([cara(), enlace()]).toEqual(["mira", null]);
    const { r, salen } = ronda(NOMBRES);
    await llego(() => escucha().alRonda?.(r, true));
    expect([cara(), enlace()?.textContent, enlace()?.getAttribute("href"), enlace()?.classList.contains("vv-tecla")]).toEqual(["mira", T.es.espHacerElTuyo, "/", false]);
    expect(capa().textContent).not.toContain(salen[0]);
  });

  it("si se cierra la sala deja de prometer otra ronda: lo dice, y hacer el suyo pasa a ser lo grande sin que empiece todo de nuevo", async () => {
    for (const salio of [true, false]) {
      document.getElementById("vivo")?.remove();
      localStorage.clear();
      const yo = NOMBRES.find((x) => ronda(NOMBRES).salen.includes(x) === salio) as string;
      await jugar(yo, 1);
      const cual = cara(), titulo = capa().querySelector(".vv-escena h1"), fiestas = h.escena.mock.calls.length;
      expect(capa().textContent).toContain(T.es.jiPSiOtra);
      escucha().alVencida?.();
      expect([cara(), capa().querySelector(".vv-escena h1"), h.escena.mock.calls.length], yo).toEqual([cual, titulo, fiestas]);
      expect(capa().textContent).not.toContain(T.es.jiPSiOtra);
      expect(capa().querySelector(".vv-acciones .jv-sigue")?.textContent).toBe(T.es.jiPFin);
      expect(capa().querySelector("a.vv-tecla")?.textContent).toBe(T.es.espHacerElTuyo);
      if (!salio) expect(capa().querySelector(".pv-oir")?.textContent).toBe(T.es.jiPFin);
    }
  });

  it("también si se cierra cuando ya habían abierto la lista para otra: sigue viendo cómo le fue, aunque los nombres ya sean los de la que sigue", async () => {
    const yo = NOMBRES.find((x) => !ronda(NOMBRES).salen.includes(x)) as string, salen = await jugar(yo, 1);
    await llego(() => (escucha().alOtra?.(), escucha().alNombre(9, "Zoe")));
    escucha().alVencida?.();
    expect(cara()).toBe("todos");
    expect(capa().querySelector(".vv-tabla")?.textContent).toContain(salen[0]);
    expect(capa().querySelector(".vv-acciones .jv-sigue")?.textContent).toBe(T.es.jiPFin);
    expect(capa().textContent).not.toContain(T.es.jiPNoSePudo);
  });

  it("al abrirse el campo para otra ronda, el lector de pantalla no se queda con lo que se dijo de la anterior", async () => {
    abrirParticipanteVestido(P);
    await llego(() => (NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x)), escucha().alCierre?.(), escucha().alRonda?.(ronda(NOMBRES).r)));
    const oir = capa().querySelector(".pv-oir");
    expect(oir?.textContent).toContain(T.es.jiPTarde);
    await llego(() => escucha().alOtra?.());
    expect([cara(), linea(), oir?.textContent]).toEqual(["quien", T.es.jiPOtra, ""]);
  });

  it("si la fiesta no baja, los nombres escritos dicen lo mismo", async () => {
    h.escenaBaja = "falla";
    const yo = ronda(NOMBRES).salen[0] as string;
    await jugar(yo, 1);
    expect(cara()).toBe("todos");
    expect(capa().querySelector("h1:not([hidden])")?.textContent).toBe(T.es.jiPTeToco);
    expect(capa().querySelector(".vv-tabla")?.textContent).toContain(yo);
  });

  it("quien llegó tarde ve a la gente y que puede entrar en la que sigue, sin que ningún texto le diga quién salió", async () => {
    const salen = await jugar("nadie", 1);
    expect([cara(), capa().querySelector("h1.pv-tarde")?.textContent]).toEqual(["mira", T.es.jiPTarde]);
    expect(capa().querySelector(".vv-dice-hola .vv-nota")?.textContent).toBe(T.es.jiPSiOtraSumate);
    expect(capa().querySelector(".pv-oir")?.textContent).toBe(`${T.es.jiPTarde} ${T.es.jiPSiOtraSumate}`);
    expect(capa().textContent).not.toContain(salen[0]);
    expect(capa().textContent).not.toContain(T.es.jiPGanadores);
    // Sin señal lo sabe, como mientras espera.
    escucha().alReconectando?.(1);
    expect([capa().querySelector<HTMLElement>(".jv-red")?.hidden, capa().querySelector(".jv-red")?.textContent]).toEqual([false, T.es.jiPReconectando]);
    escucha().alReconecto?.();
    // Van a jugar otra: el campo. Y si la sala se cierra antes, lo dice.
    await llego(() => escucha().alOtra?.());
    expect([cara(), linea()]).toEqual(["quien", T.es.jiPOtra]);
    await llego(() => escucha().alRonda?.(ronda(NOMBRES).r, true));
    escucha().alVencida?.();
    expect([cara(), capa().querySelector(".vv-dice-hola h1")?.textContent, capa().textContent?.includes(salen[0] as string)]).toEqual(["aviso", T.es.jiPFin, false]);
  });

  it("si la lista del celular no es la que se cerró, no afirma nada", async () => {
    abrirParticipanteVestido(P);
    escucha().alNombre(1, "Ana");
    await suma("Beto");
    await llego(() => escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: "b".repeat(64), k: 1 }));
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
    // Mientras baja lo suyo se lee que está entrando.
    expect(document.querySelector(".pv-viene")?.textContent).toBe(T.es.jiPEstadoEntra);
    abrirParticipanteVestido(P);
    expect(getComputedStyle(capa()).display).not.toBe("none");
  });

  it("lo que se lee mientras baja se va cuando su pantalla llega", async () => {
    correrLaPagina();
    await abrirAlParticipante(async () => P);
    expect(cara()).toBe("quien");
    expect(document.querySelector(".pv-viene")).toBeNull();
  });

  it("la hoja no toca otra cosa que su pantalla", () => {
    const css = readFileSync("src/ui/participante-vestido.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes pv-[^\n]+/g, "");
    for (const regla of css.split("}").map((x) => x.split("{").at(-2)?.trim() ?? "").filter((x) => x && !x.startsWith("@"))) expect(regla).toMatch(/^#vivo(#vivo)?\.participa/);
  });
});
