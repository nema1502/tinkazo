// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Internet } from "../stellar/como-esta-internet";

const h = vi.hoisted(() => ({ como: "bien" as Internet, miradas: 0 }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({
  ...(await orig<typeof import("../stellar/como-esta-internet")>()),
  comoEstaInternet: async () => (h.miradas++, h.como),
}));

const pantalla = vi.hoisted(() => ({ avisarQueFaltaUnaParte: vi.fn(() => true) }));
vi.mock("./wallet-ui", () => pantalla);

/** Lo que el sorteo necesita después del toque baja antes, de a una parte y sin insistir con lo que ya está. */

const conectado = (si: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(si);
/** El aparato sin conexión: el navegador lo dice, y el sitio no contesta. */
const apagado = (): void => void (conectado(false), (h.como = "sin"));
const traer = async () => (await import("./bajar-antes")).bajarAntes;

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  sessionStorage.clear();
  pantalla.avisarQueFaltaUnaParte.mockReset().mockReturnValue(true);
  conectado(true);
  h.como = "bien";
  h.miradas = 0;
});
afterEach(() => void vi.useRealTimers());

describe("lo que el sorteo va a necesitar, apenas hay lista", () => {
  it("baja todo de a uno, y no lo vuelve a pedir", async () => {
    const bajarAntes = await traer(), orden: string[] = [];
    let juntas = 0, masJuntas = 0;
    const parte = (n: string) => vi.fn(async () => {
      masJuntas = Math.max(masJuntas, ++juntas);
      await Promise.resolve();
      juntas--;
      orden.push(n);
    });
    const partes = [parte("sellar"), parte("qr"), parte("guardar")];
    await Promise.all([bajarAntes(partes), bajarAntes(partes)]);
    await bajarAntes(partes);
    expect(orden).toEqual(["sellar", "qr", "guardar"]);
    expect(masJuntas).toBe(1);
  });

  it("lo que no bajó no frena a lo demás, y se vuelve a pedir una vez ahí mismo", async () => {
    const bajarAntes = await traer();
    const falla = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({}), otra = vi.fn(async () => ({}));
    const ofrecer = vi.fn(async () => true);
    await bajarAntes([falla, otra], ofrecer);
    await bajarAntes([falla, otra], ofrecer);
    expect([falla.mock.calls.length, otra.mock.calls.length]).toEqual([2, 1]);
    expect(ofrecer).not.toHaveBeenCalled();
  });

  it("la que se cortó a mitad de camino y el navegador ya no vuelve a pedir: con internet de vuelta ofrece recargar antes del toque, una sola vez", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer(), { OTRA_VUELTA_MS } = await import("./bajar-antes");
    const rota = vi.fn(async () => {
      if (rota.mock.calls.length === 1) h.como = "mudo";
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const otra = vi.fn(async () => ({})), partes = [rota, otra];
    // La primera vez no se puede decir (hay un sorteo a la vista): queda para la pintada que sigue.
    const ofrecer = vi.fn(async () => true).mockResolvedValueOnce(false);
    const vuelta = bajarAntes(partes, ofrecer);
    await vi.advanceTimersByTimeAsync(1_000);
    await vuelta;
    expect(ofrecer).not.toHaveBeenCalled();
    h.como = "bien";
    await vi.advanceTimersByTimeAsync(OTRA_VUELTA_MS + 1_000);
    expect(ofrecer).toHaveBeenCalledTimes(1);
    expect(otra).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 3; i++) {
      const otraVez = bajarAntes(partes, ofrecer);
      await vi.advanceTimersByTimeAsync(1_000);
      await otraVez;
    }
    expect(ofrecer).toHaveBeenCalledTimes(2);
  });

  it("la que quedó rota se dice enseguida, sin esperar a que bajen las demás", async () => {
    const bajarAntes = await traer(), orden: string[] = [];
    const rota = async (): Promise<never> => (orden.push("rota"), Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    const otra = async (): Promise<void> => void orden.push("otra");
    await bajarAntes([rota, otra, otra], async () => (orden.push("ofrece"), true));
    expect(orden).toEqual(["rota", "rota", "ofrece", "otra", "otra"]);
  });

  describe("después de recargar", () => {
    const anda = async (): Promise<object> => ({});
    const rota = async (): Promise<never> => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    /** Cada vuelta es una página nueva en la misma pestaña. Devuelve cuántas veces se ofreció recargar en ella. */
    const pagina = async (...partes: Array<() => Promise<unknown>>): Promise<number> => {
      vi.resetModules();
      pantalla.avisarQueFaltaUnaParte.mockClear();
      await (await traer())(partes);
      return pantalla.avisarQueFaltaUnaParte.mock.calls.length;
    };

    it("si bajó todo y más tarde otro corte rompe una parte, se vuelve a ofrecer", async () => {
      expect([await pagina(rota, anda), await pagina(anda, anda), await pagina(rota, anda)]).toEqual([1, 0, 1]);
    });

    it("la misma parte que sigue sin bajar no se ofrece otra vez, y otra distinta sí", async () => {
      expect([await pagina(rota, anda, anda), await pagina(rota, anda, anda), await pagina(rota, anda, rota)]).toEqual([1, 0, 1]);
    });

    it("con varias rotas se ofrece una sola vez, y después ninguna insiste", async () => {
      expect([await pagina(rota, rota, anda), await pagina(rota, rota, anda)]).toEqual([1, 0]);
    });
  });

  it("si no baja porque se publicó otra versión lo dice la cinta, y acá no se repite", async () => {
    document.head.innerHTML = '<script type="module" src="/assets/index-VIEJA.js"></script>';
    vi.stubGlobal("fetch", async () => new Response('<!doctype html><script type="module" src="/assets/index-NUEVA.js"></script>', { headers: { "content-type": "text/html" } }));
    try {
      const bajarAntes = await traer(), ofrecer = vi.fn(async () => true);
      const vieja = vi.fn(async () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"))), partes = [vieja];
      await bajarAntes(partes, ofrecer);
      expect(ofrecer).not.toHaveBeenCalled();
      // Seguir escribiendo la lista no vuelve a pedir lo que ya no existe.
      const pedidas = vieja.mock.calls.length, miradas = h.miradas;
      for (let i = 0; i < 3; i++) await bajarAntes(partes, ofrecer);
      expect([vieja.mock.calls.length, h.miradas]).toEqual([pedidas, miradas]);
    } finally {
      vi.unstubAllGlobals();
      document.head.innerHTML = "";
    }
  });

  it("lo que solo viste al sorteo baja al final, y si falla no se manda a nadie a recargar ni se insiste", async () => {
    const bajarAntes = await traer(), orden: string[] = [], ofrecer = vi.fn(async () => true);
    const adorno = vi.fn(async () => (orden.push("video"), Promise.reject(new TypeError("Failed to fetch dynamically imported module"))));
    const historia = vi.fn(async () => void orden.push("historia")), partes = [async () => void orden.push("guardar")];
    for (let i = 0; i < 3; i++) await bajarAntes(partes, ofrecer, [adorno, historia]);
    expect(orden).toEqual(["guardar", "video", "video", "historia"]);
    expect(ofrecer).not.toHaveBeenCalled();
  });

  it("si el corte dura más que una vuelta sigue esperando: al volver ofrece recargar sin que nadie toque la lista", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer(), { OTRA_VUELTA_MS } = await import("./bajar-antes");
    const rota = vi.fn(async () => {
      if (rota.mock.calls.length === 1) apagado();
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const otra = vi.fn(async () => ({})), ofrecer = vi.fn(async () => true);
    const vuelta = bajarAntes([rota, otra], ofrecer);
    await vi.advanceTimersByTimeAsync(1_000);
    await vuelta;
    await vi.advanceTimersByTimeAsync(OTRA_VUELTA_MS * 3);
    expect([rota.mock.calls.length, otra.mock.calls.length]).toEqual([1, 0]);
    h.como = "bien";
    conectado(true);
    await vi.advanceTimersByTimeAsync(OTRA_VUELTA_MS + 1_000);
    expect([ofrecer.mock.calls.length, otra.mock.calls.length]).toEqual([1, 1]);
  });

  it("si el toque en Recargar no llegó a recargar porque empezó un sorteo, se vuelve a ofrecer con la lista que sigue", async () => {
    const bajarAntes = await traer(), otraVez: Array<() => void> = [];
    const rota = async (): Promise<never> => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    const ofrecer = vi.fn(async (f: () => void) => (otraVez.push(f), true));
    await bajarAntes([rota], ofrecer);
    await bajarAntes([rota], ofrecer);
    expect(ofrecer).toHaveBeenCalledTimes(1);
    otraVez[0]?.();
    await bajarAntes([rota], ofrecer);
    expect(ofrecer).toHaveBeenCalledTimes(2);
  });

  it("sin internet no pide nada", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const bajarAntes = await traer(), parte = vi.fn(async () => ({}));
    apagado();
    const vuelta = bajarAntes([parte]);
    await vi.advanceTimersByTimeAsync(1_000);
    await vuelta;
    expect(parte).not.toHaveBeenCalled();
  });

  it("si el navegador dice que no hay internet por error, baja igual", async () => {
    const bajarAntes = await traer(), partes = [vi.fn(async () => ({})), vi.fn(async () => ({}))];
    conectado(false);
    await bajarAntes(partes);
    expect(partes.map((p) => p.mock.calls.length)).toEqual([1, 1]);
  });

  it.each(["avisa el navegador", "sin", "mudo"] as const)("internet se corta a mitad de la lista (%s): no pide ni una más contra una red muerta, y sigue sola cuando vuelve", async (como) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer();
    const cortar = (): void => (como === "avisa el navegador" ? apagado() : void (h.como = como));
    const primera = vi.fn(async () => ({}));
    // Se corta mientras baja: falla ella, que es la única que se pidió.
    const cae = vi.fn(async () => ({})).mockImplementationOnce(async () => {
      cortar();
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const otras = Array.from({ length: 30 }, () => vi.fn(async () => ({})));
    const pedidas = (): number => otras.filter((f) => f.mock.calls.length).length;
    const vuelta = bajarAntes([primera, cae, ...otras]);
    await vi.advanceTimersByTimeAsync(1_000);
    await vuelta;
    expect([primera.mock.calls.length, cae.mock.calls.length, pedidas()]).toEqual([1, 1, 0]);
    conectado(true);
    h.como = "lento";
    const { OTRA_VUELTA_MS } = await import("./bajar-antes");
    await vi.advanceTimersByTimeAsync(OTRA_VUELTA_MS + 5_000);
    expect([primera.mock.calls.length, cae.mock.calls.length, pedidas()]).toEqual([1, 2, 30]);
  });

  it("si se corta entre una parte y la otra tampoco las pide, y no pregunta por internet en cada una", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const bajarAntes = await traer();
    const despacio = Array.from({ length: 10 }, () => vi.fn(() => new Promise((r) => setTimeout(r, 1_000))));
    const vuelta = bajarAntes(despacio);
    await vi.advanceTimersByTimeAsync(4_500);
    const iban = despacio.filter((f) => f.mock.calls.length).length;
    expect(h.miradas).toBeLessThan(iban);
    h.como = "mudo";
    await vi.advanceTimersByTimeAsync(10_000);
    await vuelta;
    // A lo sumo las que entraban en lo que vale la última mirada.
    expect(despacio.filter((f) => f.mock.calls.length).length).toBeLessThanOrEqual(iban + 2);
  });
});
