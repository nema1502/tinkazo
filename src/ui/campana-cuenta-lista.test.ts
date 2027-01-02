// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La cuenta con la que se sella un evento de empresa, mirada con la página quieta: qué le falta, sin abrir nada, y cómo se arregla con
 * el toque de la persona en el panel.
 */
const h = vi.hoisted(() => ({
  red: "mainnet",
  salio: false,
  porUso: true,
  billetera: null as Record<string, unknown> | null,
  acceso: { que: "sigue" } as Record<string, unknown>,
  accesos: 0,
  abiertas: [] as string[],
  termina: true,
}));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, get name() { return h.red; } } };
});
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => h.porUso }));
vi.mock("../stellar/acceso-oficial", () => ({ consultarAcceso: async () => (h.accesos++, h.acceso) }));
vi.mock("./cuenta-tapada", () => ({ laCuentaYaSalio: () => h.salio }));
vi.mock("./cuenta-lista-flujo", () => ({
  cuentaListaParaGrabar: async (para: string) => (h.abiertas.push(`paso:${para}`), (h.billetera = billetera()), true),
  abrirDesdeTusDolares: async () => (h.abiertas.push("paso"), h.termina && (h.billetera = billetera()), h.termina),
}));
vi.mock("./sin-sorteos", () => ({ accesoParaSellar: async (_n: number, o?: { desdeElPanel?: boolean }) => (h.abiertas.push(o?.desdeElPanel === true ? "sorteos" : "sorteos:sellar"), (h.acceso = { que: "sigue" }), true) }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async (e: Error) => e.message === "recovery" }));

const DUENA = "GDUENA";
const E = { duena: DUENA, ganadores: 2 };
const LISTA = { activacion: "lista", proteccion: "lista" };
const billetera = (cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  address: DUENA,
  submitsItself: true,
  tokenDeSesion: async () => "token",
  estadoOficialLocal: () => ({ activacion: "no-se-sabe", proteccion: "no-se-sabe" }),
  estadoOficial: async () => LISTA,
  ...cambios,
});
const montar = (): Promise<typeof import("./campana-cuenta-lista")> => import("./campana-cuenta-lista");

beforeEach(() => {
  vi.resetModules();
  Object.assign(h, { red: "mainnet", salio: false, porUso: true, billetera: billetera(), acceso: { que: "sigue" }, accesos: 0, abiertas: [], termina: true });
  document.body.innerHTML = '<div id="estado"></div>';
});
afterEach(() => vi.useRealTimers());

describe("si se pagaría cerrar la lista de una empresa con su cuenta de Tinkazo", () => {
  it("lo que se supo de una campaña no se dice de otra con la misma cantidad de premios", async () => {
    const m = await montar();
    const suya = (evento: string, dice: "si" | "intentos") => ({ duena: "tk:ana", evento, ganadores: 1, suya: async () => dice });
    expect(await m.queFaltaParaSellar(suya("evento-uno", "intentos"))).toBe("escribir");
    expect(m.loUltimoVisto(suya("evento-uno", "intentos"))).toBe("escribir");
    expect(m.loUltimoVisto(suya("evento-dos", "si"))).toBeUndefined();
    expect(await m.queFaltaParaSellar(suya("evento-dos", "si"))).toBeNull();
  });

  it("con la red cara lo dice aunque la lista todavía no esté cerrada, y sin poder medir vale lo que dice el servicio", async () => {
    const { siSePagaria } = await montar();
    const con = (dice: "si" | "bolsa" | "red", costo: number | null, tope: number | null = 0.9) => siSePagaria({ dice: async () => dice, costo: async () => costo, tope });
    expect(await con("si", 0.95)).toBe("caro");
    expect(await con("si", 0.5)).toBe("si");
    expect(await con("si", null)).toBe("si");
    expect(await con("si", 5, null)).toBe("si");
    expect(await con("bolsa", 5)).toBe("bolsa");
    expect(await con("red", 5)).toBe("red");
    expect(await siSePagaria({ dice: async () => "si", costo: async () => Promise.reject(new Error("rpc")), tope: 0.9 })).toBe("si");
  });
});

describe("qué le falta a la cuenta", () => {
  it("con todo listo, nada", async () => expect(await (await montar()).queFaltaParaSellar(E)).toBeNull());

  it.each([
    ["sin cuenta", { address: null }, "entrar"],
    ["con otra cuenta", { address: "GOTRA" }, "entrar"],
    ["con la sesión vencida", { tokenDeSesion: async () => null, sesionPerdida: () => true }, "entrar"],
    ["en un aparato nuevo", { estadoOficial: async () => ({ activacion: "lista", proteccion: "aparato-nuevo" }) }, "paso"],
    ["sin poder leerla", { estadoOficial: async () => Promise.reject(new Error("red")) }, "sin-ver"],
  ])("%s lo dice, sin abrir nada", async (_caso, cambios, falta) => {
    h.billetera = billetera(cambios);
    expect(await (await montar()).queFaltaParaSellar(E)).toBe(falta);
    expect(h.abiertas).toEqual([]);
  });

  it("con quien ya salió en otra pestaña hay que entrar, y sin sorteos se dice antes", async () => {
    h.salio = true;
    const m = await montar();
    expect(await m.queFaltaParaSellar(E, true)).toBe("entrar");
    h.salio = false;
    h.acceso = { que: "sin-sorteos", quedan: 0, hacenFalta: 1 };
    expect(await m.queFaltaParaSellar(E, true)).toBe("sorteos");
    h.acceso = { que: "cerrado", motivo: "sin-respuesta" };
    expect(await m.queFaltaParaSellar(E, true)).toBe("sin-ver");
    expect(m.loQueDiceElServicio("sin-ver")).toBeNull();
  });

  it.each([
    [{ que: "cerrado", motivo: "sin-lugar" }, "sin-lugar", { motivo: "sin-lugar" }],
    [{ que: "cerrado", motivo: "apagado" }, "cerrado", { motivo: "cerrado" }],
    [{ que: "tope-mes", liberaEn: 5 }, "tope", { motivo: "cupo-cuenta", que: "sellos", liberaEn: 5 }],
  ])("lo que frena el servicio se dice con su motivo y no como algo de la cuenta: %o", async (acceso, falta, detalle) => {
    h.acceso = acceso;
    const m = await montar();
    expect(await m.queFaltaParaSellar(E)).toBe(falta);
    expect(m.loQueDiceElServicio(falta as "tope")).toEqual(detalle);
  });

  it("con la red lenta espera a que la sesión se verifique, y nunca dice que hay que entrar de nuevo", async () => {
    vi.useFakeTimers();
    const topes: unknown[][] = [];
    const lenta = (verificaEn: number): Record<string, unknown> => {
      const lista = Date.now() + verificaEn;
      return billetera({ sesionPerdida: () => false, tokenDeSesion: async (...a: unknown[]) => (topes.push(a), Date.now() >= lista ? "token" : null) });
    };
    const m = await montar();
    h.billetera = lenta(12_000);
    const tarda = m.queFaltaParaSellar(E, true);
    await vi.advanceTimersByTimeAsync(13_000);
    expect(await tarda).toBeNull();
    // Sin un tope propio, la billetera usa su espera larga para una sesión recién creada.
    expect(topes.every((a) => a.length === 0)).toBe(true);
    h.billetera = lenta(3_600_000);
    const nunca = m.queFaltaParaSellar(E, true);
    await vi.advanceTimersByTimeAsync(22_000);
    expect(await nunca).toBe("sin-ver");
    // En Prueba no frena: ahí se sella igual.
    h.red = "testnet";
    const enPrueba = m.queFaltaParaSellar(E, true);
    await vi.advanceTimersByTimeAsync(22_000);
    expect(await enPrueba).toBeNull();
    expect(h.abiertas).toEqual([]);
  });

  it("una billetera propia no tiene nada que preparar, y un evento que no nombra a nadie se sella con cualquiera", async () => {
    h.billetera = { address: "GOTRA" };
    expect(await (await montar()).queFaltaParaSellar({ duena: null, ganadores: 1 })).toBeNull();
    expect(h.accesos).toBe(0);
  });

  it("lo que ya se miró sirve al toque por unos minutos, y solo para esa cuenta", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const m = await montar();
    await m.queFaltaParaSellar(E);
    await m.queFaltaParaSellar(E);
    expect(h.accesos).toBe(1);
    vi.setSystemTime(Date.now() + m.VIDA_DE_LO_VISTO_MS + 1);
    await m.queFaltaParaSellar(E);
    expect(h.accesos).toBe(2);
    h.billetera = billetera({ address: "GOTRA" });
    expect(m.loUltimoVisto(E)).toBeUndefined();
  });

  it("un corte no borra que recién estaba todo bien: vale hasta que vence, y se vuelve a mirar enseguida", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const m = await montar();
    await m.queFaltaParaSellar(E);
    const tranquilo = m.hastaOtraMirada();
    h.acceso = { que: "cerrado", motivo: "sin-respuesta" };
    expect(await m.queFaltaParaSellar(E, true)).toBe("sin-ver");
    expect(m.loUltimoVisto(E)).toBeNull();
    expect(m.hastaOtraMirada()).toBeLessThan(tranquilo);
    // Vencido lo que se sabía, ya no se da por bueno.
    vi.setSystemTime(Date.now() + m.VIDA_DE_LO_VISTO_MS + 1);
    expect(m.loUltimoVisto(E)).toBeUndefined();
    await m.queFaltaParaSellar(E);
    expect(m.loUltimoVisto(E)).toBe("sin-ver");
    // Lo que sí se supo manda siempre, también sobre un todo bien.
    h.acceso = { que: "sigue" };
    await m.queFaltaParaSellar(E, true);
    expect(m.hastaOtraMirada()).toBe(tranquilo);
    h.acceso = { que: "sin-sorteos" };
    await m.queFaltaParaSellar(E, true);
    expect(m.loUltimoVisto(E)).toBe("sorteos");
  });
});

describe("arreglarlo", () => {
  // El paso para pagar no tiene cómo volver y habla de pagar un evento que ya está pagado, y el de sellar termina en Sellar la lista.
  it("cada falta se arregla con un toque, con el paso que tiene Volver y termina en Seguir, y se vuelve a mirar", async () => {
    const m = await montar();
    h.billetera = billetera({ address: null });
    await m.arreglarLoQueFalta("entrar", E, () => void (h.billetera = billetera({ estadoOficial: async () => ({ activacion: "falta", proteccion: "lista" }) })));
    expect(m.loUltimoVisto(E)).toBe("paso");
    await m.arreglarLoQueFalta("paso", E, () => undefined);
    expect(m.loUltimoVisto(E)).toBeNull();
    h.acceso = { que: "sin-acceso" };
    await m.arreglarLoQueFalta("sorteos", E, () => undefined);
    expect(h.abiertas).toEqual(["paso", "sorteos"]);
    expect(m.loUltimoVisto(E)).toBeNull();
  });

  it("al sellar se dice en una línea con su botón, y al quedar lista la línea se va sin sellar sola", async () => {
    const m = await montar();
    const donde = document.getElementById("estado") as HTMLElement;
    const lista = vi.fn();
    h.acceso = { que: "sin-sorteos" };
    m.decirLoQueFalta(donde, "sorteos", E, "es", { entrar: () => undefined, alQuedarLista: lista });
    expect(donde.textContent).toContain("Todavía no se selló nada.");
    expect(h.abiertas).toEqual([]);
    donde.querySelector("button")?.click();
    await vi.waitFor(() => expect(lista).toHaveBeenCalledTimes(1));
  });

  it("si se arregla desde el panel, la línea de Sellar se va sola y su botón ya no vuelve a pedir entrar", async () => {
    const m = await montar();
    const donde = document.getElementById("estado") as HTMLElement;
    const lista = vi.fn();
    const entrar = vi.fn();
    const decir = async (): Promise<HTMLButtonElement> => {
      h.billetera = billetera({ address: null });
      expect(await m.queFaltaParaSellar(E, true)).toBe("entrar");
      m.decirLoQueFalta(donde, "entrar", E, "es", { entrar, alQuedarLista: lista });
      return donde.querySelector("button") as HTMLButtonElement;
    };
    const boton = await decir();
    await m.arreglarLoQueFalta("entrar", E, () => void (h.billetera = billetera()));
    expect(lista).toHaveBeenCalledTimes(1);
    boton.click();
    await vi.waitFor(() => expect(boton.disabled).toBe(true));
    expect(entrar).not.toHaveBeenCalled();
    // Entró por otro lado y todavía nadie volvió a mirar: el toque mira, y tampoco cierra la sesión que sirve.
    const otro = await decir();
    h.billetera = billetera();
    otro.click();
    await vi.waitFor(() => expect(lista).toHaveBeenCalledTimes(2));
    expect(entrar).not.toHaveBeenCalled();
    // Con otra falta a la vista, el mismo botón arregla la de ahora.
    const tercero = await decir();
    h.billetera = billetera();
    h.acceso = { que: "sin-sorteos" };
    await m.queFaltaParaSellar(E, true);
    tercero.click();
    await vi.waitFor(() => expect(lista).toHaveBeenCalledTimes(3));
    expect([h.abiertas, entrar.mock.calls.length]).toEqual([["sorteos"], 0]);
  });

  it("reconoce el sello que no salió por la cuenta", async () => {
    const m = await montar();
    expect(await m.faltaDelFallo(E, Object.assign(new Error("x"), { name: "ErrorPortero", motivo: "sin-sorteos" }))).toBe("sorteos");
    expect(await m.faltaDelFallo(E, new Error("otra cosa"))).toBeNull();
    expect(await m.queFaltaParaSellar(E, true)).toBeNull();
    expect(await m.faltaDelFallo(E, new Error("recovery"))).toBe("paso");
  });

  it("si el sello falló por un paso que se creía hecho, el botón lo abre y la línea queda hasta terminarlo", async () => {
    const m = await montar();
    h.billetera = billetera({ estadoOficialLocal: () => LISTA });
    h.termina = false;
    await m.faltaDelFallo(E, new Error("recovery"));
    expect(await m.queFaltaParaSellar(E, true)).toBe("paso");
    await m.arreglarLoQueFalta("paso", E, () => undefined);
    expect(h.abiertas).toEqual(["paso"]);
    expect(m.loUltimoVisto(E)).toBe("paso");
    h.termina = true;
    await m.arreglarLoQueFalta("paso", E, () => undefined);
    expect(m.loUltimoVisto(E)).toBeNull();
  });

  it("si el sello falló por el aparato, lo que se recordaba como listo se vuelve a leer antes de abrir el paso", async () => {
    const m = await montar();
    let recordada = true;
    const enOtroAparato = { activacion: "lista", proteccion: "aparato-nuevo" };
    h.billetera = billetera({
      estadoOficialLocal: () => (recordada ? LISTA : { activacion: "lista", proteccion: "no-se-sabe" }),
      estadoOficial: async () => (recordada ? LISTA : enOtroAparato),
      olvidarQueEstaLista: () => void (recordada = false),
    });
    // Otra clase de error no olvida nada.
    await m.faltaDelFallo(E, new Error("otra cosa"));
    expect(recordada).toBe(true);
    await m.faltaDelFallo(E, new Error("recovery"));
    expect(recordada).toBe(false);
    expect(await m.queFaltaParaSellar(E, true)).toBe("paso");
  });

  it("los textos van en los dos idiomas, sin signos ni palabras prohibidas", async () => {
    const m = await montar();
    const { TEXTOS_DEL_LUGAR } = await import("./campana-lugar");
    for (const textos of [m.TEXTOS_DE_LA_CUENTA, TEXTOS_DEL_LUGAR]) {
      expect(Object.keys(textos.en)).toEqual(Object.keys(textos.es));
      for (const texto of [...Object.values(textos.es), ...Object.values(textos.en)]) {
        expect(texto).not.toMatch(/[;«»"“”„—–·¡!→]/u);
        expect(texto).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|cr[eé]dito|credit)\b/iu);
      }
      for (const texto of Object.values(textos.en)) expect(texto).toMatch(/^[\x20-\x7e]+$/u);
    }
  });
});
