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
  prepara: vi.fn((..._a: unknown[]): any => undefined),
  cortinas: 0,
  manda: vi.fn(async (..._a: unknown[]): Promise<any> => "listo"),
}));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "http://sala.test" }));
vi.mock("../sala/participante", async (orig) => ({
  ...(await orig<typeof import("../sala/participante")>()),
  anotarseEnSala: (...a: unknown[]) => h.anotarse(...a),
  seguirVivo: (...a: unknown[]) => h.seguir(...a),
}));
vi.mock("../sala/personaje", async (orig) => ({ ...(await orig<typeof import("../sala/personaje")>()), mandarPersonaje: (...a: unknown[]) => h.manda(...a) }));
vi.mock("../vestidor/escena", () => ({ DE_FRENTE: 0.2, abrirEscena: async () => ({ poner: () => undefined, mirar: () => undefined, girar: () => undefined, foto: () => undefined, soltar: () => undefined, giro: 0, medir: () => undefined }) }));
vi.mock("./show/cuadritos", () => ({ pasarEnCuadritos: (alCubrir: () => void) => (h.cortinas++, alCubrir(), Promise.resolve()) }));
vi.mock("./mundo/retratos", async (orig) => ({ ...(await orig<typeof import("./mundo/retratos")>()), prepararRetratos: () => undefined, ponerPersona: () => undefined, ponerEntero: () => undefined }));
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
  return { ...m, alistarLaGente: (...a: Parameters<typeof m.alistarLaGente>) => (h.alista++, m.alistarLaGente(...a)) };
});

import { T } from "../i18n";
import { bytesToHex, hexToBytes } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import type { DatosParticipante, EscuchaDeParticipante } from "../sala/participante";
import { abrirAlParticipante, correrLaPagina } from "./participante-arranque";
import { abrirParticipanteVestido } from "./participante-vestido";
import { avisarEnlaceRoto } from "./espectador";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { claveSola } from "../personajes/clave";
import { CATALOGO, codigoDe } from "../vestidor/codigo";
import { quienEsQuien } from "../quien-es-quien";
import { guardarEl, poner, vestirALaLista } from "../vestidor/registro";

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

describe("vestir a su personaje mientras espera (#849)", () => {
  const ropa = (): HTMLButtonElement | null => capa().querySelector(".vst-en-la-sala"), vestidor = (): HTMLElement | null => document.querySelector(".vst");
  /** Otra sala: la llave de este celular queda guardada, y las demás pruebas miran a quien no la tiene. */
  const OTRA = { ...P, id: "EfGh5678" };
  /** El vestidor baja aparte: el reloj falso no espera lo que se importa. */
  const baja = async (f: () => void): Promise<void> => vi.waitFor(async () => (await vi.advanceTimersByTimeAsync(20), f()));
  const elDe = (nombre: string): string => codigoDe(quienEsQuien(NOMBRES).clave(nombre) ?? "");
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    Element.prototype.scrollIntoView = () => undefined;
    h.manda.mockClear();
    vestirALaLista(null);
    poner(null);
  });
  afterEach(() => {
    // Con algo sin guardar, el primer toque avisa.
    vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
    vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
    vi.unstubAllGlobals();
  });
  const abre = async (): Promise<void> => {
    abrirParticipanteVestido(OTRA);
    await suma("Ana");
    await baja(() => expect(ropa()).not.toBeNull());
    ropa()!.click();
    await baja(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
  };

  it("un nombre que en grande se partiría al medio va más chico", async () => {
    const letra = async (id: string, nombre: string): Promise<boolean> => {
      abrirParticipanteVestido({ ...P, id });
      await suma(nombre);
      await baja(() => expect(cara()).toBe("hola"));
      return capa().querySelector(".jv-soy-hola")!.classList.contains("pv-largo");
    };
    expect(await letra("IjKl1234", "Mia Montenegro")).toBe(true);
    expect(await letra("IjKl5678", "Mia Rojas Paz")).toBe(false);
  });

  it("el botón está recién cuando ya entró, y no abre nada solo", async () => {
    abrirParticipanteVestido(OTRA);
    await llego(() => escucha().alNombre(1, "Beto"));
    expect(ropa()).toBeNull();
    await suma("Ana");
    await baja(() => expect(ropa()).not.toBeNull());
    expect(ropa()!.textContent).toBe("Vestí a tu personaje");
    expect(vestidor()).toBeNull();
    expect(h.manda).not.toHaveBeenCalled();
  });

  it("cuando llega el botón, o cambia su muñeco, la pantalla no se cierra y se abre de nuevo", async () => {
    abrirParticipanteVestido(OTRA);
    h.cortinas = 0;
    await suma("Ana");
    const titulo = capa().querySelector(".jv-soy-hola"), yo = capa().querySelector<HTMLElement>(".vv-yo")!, antes = yo.dataset.clave;
    await baja(() => expect(ropa()).not.toBeNull());
    await llego();
    expect(ropa()!.nextElementSibling?.className).toBe("pv-lista");
    ropa()!.click();
    await baja(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await baja(() => expect(yo.dataset.clave).not.toBe(antes));
    expect(h.cortinas).toBe(1);
    expect(capa().querySelector(".jv-soy-hola")).toBe(titulo);
    expect(yo.isConnected).toBe(true);
    expect(document.activeElement).toBe(ropa());
    // Al cerrarse la lista cambia lo que dice, y el botón sigue en su lugar.
    await llego(() => escucha().alCierre?.());
    expect(h.cortinas).toBe(2);
    expect(ropa()!.nextElementSibling?.className).toBe("pv-lista");
  });

  it("si el último que había elegido vuelve al de su nombre, los demás dejan de verlo vestido", async () => {
    abrirParticipanteVestido(OTRA);
    NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x));
    escucha().alPersonajes?.(new Map([[2, "12"]]));
    await baja(() => expect(elDe("Beto")).toBe("12"));
    escucha().alPersonajes?.(new Map());
    await baja(() => expect(elDe("Beto")).toBe(""));
  });

  it("lo que elige viaja a la sala y se ve en su celular aunque la sala no lo sepa", async () => {
    await abre();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await baja(() => expect(h.manda).toHaveBeenCalledTimes(1));
    const [quien, codigo] = h.manda.mock.calls[0] as [{ sala: string; llave: string }, string];
    expect(quien.sala).toBe(OTRA.id);
    expect(quien.llave).not.toBe("");
    await baja(() => expect(elDe("Ana")).toBe(codigo));
    expect(codigo).toMatch(/^1/);
    expect(elDe("Beto")).toBe("");
  });

  it("el vestidor abre con el que está viendo, el que le tocó en la lista, y lo que no toca queda así", async () => {
    // Ya hay otra persona con su nombre: a ella le toca otro personaje, y no el de su nombre solo.
    abrirParticipanteVestido(OTRA);
    escucha().alNombre(1, "ANA QUISPE");
    await suma("Ana Quispe");
    await baja(() => expect(ropa()).not.toBeNull());
    const van = ["ANA QUISPE", "Ana Quispe"], mira = (): ReturnType<typeof elegirMuneco> => elegirMuneco(quienEsQuien(van).clave("Ana Quispe")!), antes = mira();
    expect(antes.pelo + antes.cuerpo + antes.cara).not.toBe(((m) => m.pelo + m.cuerpo + m.cara)(elegirMuneco(claveSola("Ana Quispe")!)));
    ropa()!.click();
    await baja(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>("#vst-parte-ropa")!.click();
    const puesta = vestidor()!.querySelector<HTMLInputElement>('[data-campo="ropa"] input:checked')!;
    expect(CATALOGO.ropa[Number(puesta.value) - 1]).toBe(antes.cuerpo);
    vestidor()!.querySelector<HTMLElement>("#vst-parte-piel")!.click();
    vestidor()!.querySelector<HTMLInputElement>('[data-campo="piel"] input:not(:checked)')!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await baja(() => expect(codigoDe(quienEsQuien(van).clave("Ana Quispe")!)).toMatch(/^1/));
    expect(mira()).toMatchObject({ pelo: antes.pelo, suelto: antes.suelto, cara: antes.cara, cuerpo: antes.cuerpo, detalle: antes.detalle });
  });

  it("si había vuelto al de su nombre y la sala no se enteró, al abrir de nuevo se lo dice y se lo ve con el suyo", async () => {
    const { enEstaSala } = await import("../vestidor/en-el-celular"), { llaveDelCelular } = await import("../sala/participante"), quien = enEstaSala(OTRA.id, llaveDelCelular(OTRA.id));
    guardarEl(quien, "12");
    guardarEl(quien, "");
    abrirParticipanteVestido(OTRA);
    // La sala todavía tiene el de antes.
    escucha().alPersonajes?.(new Map([[1, "12"]]));
    await suma("Ana");
    await baja(() => expect(h.manda.mock.calls.map((c) => c[1])).toEqual([""]));
    await baja(() => expect(elDe("Ana")).toBe(""));
  });

  it("si llega la ronda con el vestidor abierto, se guarda, se cierra y se ve el resultado", async () => {
    await abre();
    escucha().alNombre(1, "Beto");
    const { r } = ronda(["Beto", "Ana"]);
    escucha().alRonda?.(r);
    expect(vestidor()).toBeNull();
    await baja(() => expect(["gano", "todos"]).toContain(cara()));
    expect(ropa()).toBeNull();
    expect(h.manda).toHaveBeenCalledTimes(1);
  });

  it("los de los demás se ven con lo que eligieron, también si llegan junto con la ronda", async () => {
    abrirParticipanteVestido(OTRA);
    NOMBRES.forEach((x, i) => escucha().alNombre(i + 1, x));
    escucha().alPersonajes?.(new Map([[2, "12"], [3, "13"]]));
    const { r } = ronda(NOMBRES);
    let alPintar = "";
    const ojo = new MutationObserver(() => (alPintar ||= cara() === "todos" ? elDe("Beto") : ""));
    ojo.observe(capa(), { attributes: true, attributeFilter: ["data-cara"] });
    escucha().alRonda?.(r);
    await baja(() => expect(cara()).toBe("todos"));
    expect([elDe("Ana"), elDe("Beto"), elDe("Nora")]).toEqual(["", "12", "13"]);
    await baja(() => expect(alPintar).toBe("12"));
    ojo.disconnect();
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

  it("si la pantalla quitó su nombre vuelve al campo, con lo que puede probar", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    await llego(() => escucha().alQuitado?.(101));
    expect(cara()).toBe("quien");
    expect(linea()).toBe(T.es.jiPNombreMalo);
  });

  it("la lista se cierra: quien está adentro espera, y quien no llegó lo sabe y mira", async () => {
    abrirParticipanteVestido(P);
    await suma("Ana");
    await llego(() => escucha().alCierre?.());
    expect(cara()).toBe("hola");
    expect(capa().textContent).toContain(T.es.jiPCerrada);
    capa().remove();
    abrirParticipanteVestido(P);
    await llego(() => escucha().alCierre?.());
    expect(cara()).toBe("mira");
    expect(capa().textContent).toContain(T.es.jiPTarde);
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
    expect(capa().textContent).toContain(T.es.jiPTarde);
    capa().remove();
    abrirParticipanteVestido({ ...P, id: "ZyXw9876" });
    expect(campo().value).toBe("");
    await llego(() => escucha().alNombre(2, "Beto"));
    expect(cara()).toBe("quien");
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
  const jugar = async (yo: string, k: number): Promise<string[]> => {
    abrirParticipanteVestido(P);
    NOMBRES.forEach((x, i) => x !== yo && escucha().alNombre(i + 1, x));
    h.anotarse.mockResolvedValue({ ok: true, n: NOMBRES.indexOf(yo) + 1 });
    if (NOMBRES.includes(yo)) await suma(yo);
    const { r, salen } = ronda(NOMBRES, k);
    await llego(() => escucha().alRonda?.(r));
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
    expect(capa().querySelector("a.vv-tecla")?.textContent).toBe(T.es.espHacerElTuyo);
  });

  it("si la fiesta no baja, los nombres escritos dicen lo mismo", async () => {
    h.escenaBaja = "falla";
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
