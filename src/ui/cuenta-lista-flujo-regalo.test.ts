// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bienvenida, EstadoDeAlta, ReclamoDelRegalo, ResultadoDeAlta } from "../stellar/alta-api";

/**
 * El regalo fuera del paso (`regaloDisponible` y `recibirRegalo` de `cuenta-lista-flujo.ts`), para la línea del cupo y
 * «Se te acabaron»: una sola lectura del estado por cuenta en la carga de la página, y nada fuera de Oficial con una
 * cuenta de Google o de correo. El servidor y la sesión son de mentira.
 */

const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  cuenta: "GAAA",
  conReclamar: true,
  bienvenida: { estado: "lista", sorteos: 3 } as Bienvenida | null,
  accesoDelEstado: "cupon" as EstadoDeAlta["acceso"],
  estados: 0,
  reclamos: 0,
  refrescos: 0,
  /** Cómo contesta el estado: bien, con un error del servicio, o lanzando (sin red). */
  estadoFalla: null as null | "servicio" | "lanza",
  /**
   * Cómo contesta el pedido del regalo: con los sorteos, sin sorteos (lleno), lleno o ya con sorteos que ya tenía la cuenta,
   * sin decir qué pasó con el regalo (el servicio de antes), con un error o lanzando.
   */
  reclamo: "dado" as "dado" | "lleno" | "lleno-con-sorteos" | "ya-con-sorteos" | "sin-decir" | "servicio" | "lanza",
  /** El mes del gratis que dice el estado (solo con el gratis por mes prendido en el servidor), o `null` si no lo dice. */
  gratisMes: null as { mes: string; faltaMs: number } | null,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enPractica: () => false }));
vi.mock("../stellar/wallet-lite", () => ({
  activeWallet: () => ({ submitsItself: true, address: h.cuenta, estadoOficialLocal: () => ({}), estadoOficial: async () => ({}) }),
}));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { label: "Google", tokenDeSesion: async () => "t", sesionViva: () => true } }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: h.cuenta, mail: "ana@mail.com" }) }));
vi.mock("./cuenta-lista-acceso", () => ({
  fuenteDelAcceso: () => {
    const sorteos = { quedan: 3, proximoVence: null };
    const estado = async (): Promise<ResultadoDeAlta<EstadoDeAlta>> => {
      h.estados++;
      if (h.estadoFalla === "lanza") throw new TypeError("Failed to fetch");
      if (h.estadoFalla === "servicio") return { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
      const datos: EstadoDeAlta = {
        acceso: h.accesoDelEstado,
        cuenta: h.cuenta,
        abierta: true,
        pedido: null,
        sorteos,
        orden: null,
        fondeo: "inmediato",
      };
      const conMes = h.gratisMes ? { ...datos, gratisMes: { ...h.gratisMes } } : datos;
      return { ok: true, datos: h.bienvenida ? { ...conMes, bienvenida: h.bienvenida } : conMes };
    };
    const reclamar = async (): Promise<ResultadoDeAlta<ReclamoDelRegalo>> => {
      h.reclamos++;
      if (h.reclamo === "lanza") throw new TypeError("Failed to fetch");
      if (h.reclamo === "servicio") return { ok: false, clave: "altaSinActivarAhora", vars: {}, motivo: "altas-pausadas", estado: 503 };
      if (h.reclamo === "lleno") {
        const cero = { quedan: 0, proximoVence: null };
        return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 0, sorteos: cero, regalo: "lleno", sigue: "lista" } };
      }
      if (h.reclamo === "lleno-con-sorteos") return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 0, sorteos, regalo: "lleno", sigue: "lista" } };
      if (h.reclamo === "ya-con-sorteos") return { ok: true, datos: { ok: true, repetido: true, sorteosSumados: 0, sorteos, regalo: "ya", sigue: "lista" } };
      if (h.reclamo === "sin-decir") return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 0, sorteos: { quedan: 0, proximoVence: null }, regalo: null, sigue: "lista" } };
      return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 3, sorteos, regalo: "dado", sigue: "lista" } };
    };
    return {
      estado,
      canjear: async () => ({ ok: false, clave: "x", vars: {}, motivo: "x", estado: 0 }),
      cuponGuardado: () => null,
      guardarCupon: () => undefined,
      olvidarCupon: () => undefined,
      refrescarCupo: () => void h.refrescos++,
      cuenta: () => h.cuenta,
      ...(h.conReclamar ? { reclamar } : {}),
    };
  },
}));

beforeEach(() => {
  vi.resetModules();
  h.red = "mainnet";
  h.cuenta = "GAAA";
  h.conReclamar = true;
  h.bienvenida = { estado: "lista", sorteos: 3 };
  h.accesoDelEstado = "cupon";
  h.estados = 0;
  h.reclamos = 0;
  h.refrescos = 0;
  h.estadoFalla = null;
  h.reclamo = "dado";
  h.gratisMes = null;
});

const flujo = () => import("./cuenta-lista-flujo");

describe("con el gratis por mes (VITE_GRATIS_MES=1), lo sabido vale en su mes de Bolivia", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("al cambiar el mes con la página abierta, se vuelve a preguntar", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:59:00.000Z"));
    h.bienvenida = null;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
    // El 30 de noviembre a las 00:00 de La Paz el servicio todavía cuenta noviembre.
    vi.setSystemTime(new Date("2026-11-30T04:00:00.000Z"));
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
    // Un milisegundo después, el servicio ya cuenta diciembre (24 horas antes del fin del mes): lo de noviembre ya no vale.
    vi.setSystemTime(new Date("2026-11-30T04:00:00.001Z"));
    h.bienvenida = { estado: "lista", sorteos: 5 };
    expect(await f.regaloDisponible()).toBe(5);
    expect(h.estados).toBe(2);
    expect(await f.regaloDisponible()).toBe(5);
    expect(h.estados).toBe(2);
  });

  it("sin el plazo del servidor, lo leído vale hasta su cambio de mes, 24 horas antes del fin del mes de Bolivia", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T12:00:00.000Z"));
    h.bienvenida = null;
    const f = await flujo();
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false, hasta: Date.parse("2026-11-30T04:00:00.001Z") });
    // En las últimas 24 horas de noviembre el servidor ya cuenta diciembre: lo que se lee vale hasta su cambio a enero.
    vi.setSystemTime(new Date("2026-11-30T04:00:00.001Z"));
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false, hasta: Date.parse("2026-12-31T04:00:00.001Z") });
    expect(h.estados).toBe(2);
  });

  it("después de recibirlo, el mes siguiente se vuelve a ofrecer si el servidor lo da", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.recibirRegalo()).toBe("dado");
    expect(await f.regaloDisponible()).toBeNull();
    vi.setSystemTime(new Date("2026-12-01T04:00:00.000Z"));
    expect(await f.regaloDisponible()).toBe(3);
  });

  it("un Recibirlos pedido antes del cambio de mes que contesta después no tapa el ofrecimiento del mes nuevo", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:59:59.000Z"));
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    const pedido = f.recibirRegalo();
    // Contesta cuando el servicio ya cuenta diciembre: lo sabido queda con el mes de noviembre, y en diciembre se vuelve a preguntar.
    vi.setSystemTime(new Date("2026-11-30T04:00:01.000Z"));
    expect(await pedido).toBe("dado");
    h.bienvenida = { estado: "lista", sorteos: 5 };
    expect(await f.regaloDisponible()).toBe(5);
    expect(h.estados).toBe(2);
  });

  it("con el reloj del aparato adelantado, lo leído vale hasta el fin del mes del servidor, no del aparato", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    // Para el aparato ya es diciembre, para el servidor faltan 2 segundos de noviembre y ya recibió el de noviembre.
    const ahora = Date.parse("2026-12-01T04:00:01.000Z");
    vi.setSystemTime(new Date(ahora));
    h.bienvenida = null;
    h.gratisMes = { mes: "2026-11", faltaMs: 2_000 };
    const f = await flujo();
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false, hasta: ahora + 2_001 });
    vi.setSystemTime(new Date(ahora + 1_000));
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
    // Pasado el plazo del servidor, se pregunta otra vez y llegan los de diciembre.
    vi.setSystemTime(new Date(ahora + 3_000));
    h.bienvenida = { estado: "lista", sorteos: 5, renovacion: true };
    h.gratisMes = { mes: "2026-12", faltaMs: 30 * 24 * 3_600_000 };
    expect(await f.regaloDisponible()).toBe(5);
    expect(h.estados).toBe(2);
  });

  it("con el reloj del aparato atrasado, el cambio de mes del aparato no descarta lo que vale para el servidor", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:59:00.000Z"));
    h.bienvenida = null;
    // Para el servidor ya es diciembre y le falta casi todo el mes.
    h.gratisMes = { mes: "2026-12", faltaMs: 30 * 24 * 3_600_000 };
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    // Pasa el cambio de mes que el aparato calcula solo, 24 horas antes del fin de noviembre.
    vi.setSystemTime(new Date("2026-11-30T04:00:01.000Z"));
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });

  it("con sorteos en la cuenta, un lleno o un ya del servidor lo dicen, y el sello puede seguir", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    for (const [reclamo, como] of [
      ["lleno-con-sorteos", "lleno-con-sorteos"],
      ["ya-con-sorteos", "ya-con-sorteos"],
      ["lleno", "lleno"],
      ["dado", "dado"],
      ["sin-decir", "sin-sorteos"],
    ] as const) {
      vi.resetModules();
      h.reclamo = reclamo;
      const f = await flujo();
      expect(await f.recibirRegalo(), reclamo).toBe(como);
    }
  });

  it("sin la compuerta, el cambio de mes no cambia nada: una sola lectura por cuenta", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:59:00.000Z"));
    h.bienvenida = null;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    vi.setSystemTime(new Date("2026-12-01T04:00:00.000Z"));
    h.bienvenida = { estado: "lista", sorteos: 3 };
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });
});

describe("el regalo fuera del paso", () => {
  it("listo: cuántos sorteos trae, con una sola lectura del estado por cuenta", async () => {
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.regaloDisponible()).toBe(3);
    expect(h.estados).toBe(1);
  });

  it("con otra cuenta en la sesión, se pregunta por esa", async () => {
    const f = await flujo();
    await f.regaloDisponible();
    h.cuenta = "GBBB";
    await f.regaloDisponible();
    expect(h.estados).toBe(2);
  });

  it("lleno, sin el campo (el servicio de antes) o sin acceso: no hay regalo que ofrecer", async () => {
    for (const armar of [
      () => (h.bienvenida = { estado: "llena", sorteos: 3 }),
      () => (h.bienvenida = null),
      () => (h.accesoDelEstado = "ninguno"),
    ]) {
      vi.resetModules();
      h.bienvenida = { estado: "lista", sorteos: 3 };
      h.accesoDelEstado = "cupon";
      armar();
      const f = await flujo();
      expect(await f.regaloDisponible()).toBeNull();
    }
  });

  // Quien activó con el regalo lleno quedó con un alta que el servidor nombra `admin`: cuando el regalo vuelve a estar,
  // se le ofrece igual. `gratis` se tolera si llega.
  it.each(["admin", "gratis"] as const)("con el acceso %s y el regalo listo, cuántos sorteos trae", async (acceso) => {
    h.accesoDelEstado = acceso;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
  });

  it.each(["admin", "gratis"] as const)("con el acceso %s y el regalo lleno, no hay regalo que ofrecer", async (acceso) => {
    h.accesoDelEstado = acceso;
    h.bienvenida = { estado: "llena", sorteos: 3 };
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
  });

  it("un acceso que no sabe pedir el regalo no pregunta nada", async () => {
    h.conReclamar = false;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(0);
  });

  it("fuera de Oficial no pregunta nada", async () => {
    h.red = "testnet";
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(0);
  });

  it("«Recibirlos» lo pide una vez, refresca el cupo y no se vuelve a ofrecer en esta carga", async () => {
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.recibirRegalo()).toBe("dado");
    expect(h.reclamos).toBe(1);
    expect(h.refrescos).toBe(1);
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });

  it("sin cómo pedirlo, «Recibirlos» no hace nada", async () => {
    h.conReclamar = false;
    const f = await flujo();
    expect(await f.recibirRegalo()).toBe("error");
    expect(h.reclamos).toBe(0);
  });

  it("si el servidor contestó lleno sin sorteos, dice sin-sorteos, como antes, y no se vuelve a ofrecer en esta carga", async () => {
    h.reclamo = "lleno";
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.recibirRegalo()).toBe("sin-sorteos");
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });

  // Sin el gratis por mes en el sitio, como antes: con sorteos en la cuenta, llegó, diga lo que diga el servidor del regalo.
  // Así Se te acabaron vuelve a mirar el acceso y el sello sigue.
  it.each(["lleno-con-sorteos", "ya-con-sorteos", "dado"] as const)("con sorteos en la cuenta, un %s del servidor da dado, como antes", async (reclamo) => {
    h.reclamo = reclamo;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.recibirRegalo()).toBe("dado");
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });

  it("sin la compuerta, Recibirlos contesta lo mismo que antes del gratis por mes para cada respuesta del servidor", async () => {
    // Antes: con sorteos en la cuenta, dado; sin ellos, sin-sorteos; sin respuesta, error.
    for (const [reclamo, como] of [
      ["dado", "dado"],
      ["lleno", "sin-sorteos"],
      ["lleno-con-sorteos", "dado"],
      ["ya-con-sorteos", "dado"],
      ["sin-decir", "sin-sorteos"],
      ["servicio", "error"],
      ["lanza", "error"],
    ] as const) {
      vi.resetModules();
      h.reclamo = reclamo;
      const f = await flujo();
      expect(await f.recibirRegalo(), reclamo).toBe(como);
    }
  });

  it("sin la compuerta, los sorteos de un mes siguiente no se ofrecen aunque el servidor los dé, y no hay plazo", async () => {
    h.accesoDelEstado = "admin";
    h.bienvenida = { estado: "lista", sorteos: 5, renovacion: true };
    h.gratisMes = { mes: "2026-12", faltaMs: 1_000 };
    const f = await flujo();
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false });
  });

  it("un servidor que no dice qué pasó con el regalo y deja cero sorteos: sin-sorteos, como antes", async () => {
    h.reclamo = "sin-decir";
    const f = await flujo();
    expect(await f.recibirRegalo()).toBe("sin-sorteos");
  });

  it("si el pedido no salió, dice error y la próxima lectura vuelve a preguntar", async () => {
    h.reclamo = "servicio";
    const f = await flujo();
    expect(await f.regaloDisponible()).toBe(3);
    expect(await f.recibirRegalo()).toBe("error");
    expect(await f.regaloDisponible()).toBe(3);
    expect(h.estados).toBe(2);
  });

  it("si el pedido lanza, dice error sin lanzar y el regalo se puede ofrecer de nuevo", async () => {
    h.reclamo = "lanza";
    const f = await flujo();
    expect(await f.recibirRegalo()).toBe("error");
    expect(await f.regaloDisponible()).toBe(3);
  });

  it("una lectura del estado con error no se recuerda: la siguiente pregunta de nuevo", async () => {
    h.estadoFalla = "servicio";
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    h.estadoFalla = null;
    expect(await f.regaloDisponible()).toBe(3);
    expect(h.estados).toBe(2);
  });

  it("una lectura del estado que lanza tampoco se recuerda", async () => {
    h.estadoFalla = "lanza";
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    h.estadoFalla = null;
    expect(await f.regaloDisponible()).toBe(3);
    expect(h.estados).toBe(2);
  });

  it("una lectura que salió bien sin regalo sí se recuerda", async () => {
    h.bienvenida = null;
    const f = await flujo();
    expect(await f.regaloDisponible()).toBeNull();
    expect(await f.regaloDisponible()).toBeNull();
    expect(h.estados).toBe(1);
  });
});

describe("si la cuenta nunca tuvo sorteos oficiales, de la misma lectura", () => {
  it.each([
    // El alta del regalo y la de quien ganó nacen sin sorteos: con el regalo sin recibir, nunca tuvo.
    ["admin", { estado: "lista", sorteos: 3 }, true],
    ["admin", { estado: "llena", sorteos: 3 }, true],
    ["premio", { estado: "llena", sorteos: 3 }, true],
    // Con el gratis por mes, quien ya los recibió un mes anterior: tuvo, aunque el servidor le ofrezca los de este mes.
    ["admin", { estado: "lista", sorteos: 5, renovacion: true }, false],
    ["admin", { estado: "llena", sorteos: 5, renovacion: true }, false],
    ["premio", { estado: "llena", sorteos: 5, renovacion: true }, false],
    // Con el regalo ya recibido (o el servicio de antes, sin el campo), no se sabe.
    ["admin", null, null],
    // El cupón y la compra traen sorteos: tuvo, aunque el regalo siga sin recibir.
    ["cupon", { estado: "lista", sorteos: 3 }, false],
    ["pago", null, false],
    // Lo que no se conoce no se adivina.
    ["gratis", { estado: "lista", sorteos: 3 }, null],
    ["ninguno", { estado: "lista", sorteos: 3 }, null],
  ] as const)("con el acceso %s y el regalo %j: %s", async (acceso, bienvenida, nunca) => {
    h.accesoDelEstado = acceso;
    h.bienvenida = bienvenida;
    const f = await flujo();
    expect((await f.leerElRegalo()).nuncaTuvo).toBe(nunca);
    // Una sola lectura del estado para las dos preguntas.
    await f.regaloDisponible();
    expect(h.estados).toBe(1);
  });

  it("fuera de Oficial no se sabe y no pregunta nada", async () => {
    h.red = "testnet";
    h.accesoDelEstado = "admin";
    const f = await flujo();
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: null });
    expect(h.estados).toBe(0);
  });

  it("al recibir el regalo ya tuvo, y si no llegó sigue sin tener", async () => {
    h.accesoDelEstado = "admin";
    const f = await flujo();
    expect((await f.leerElRegalo()).nuncaTuvo).toBe(true);
    expect(await f.recibirRegalo()).toBe("dado");
    expect(await f.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false });
    vi.resetModules();
    h.reclamo = "lleno";
    const g = await flujo();
    expect((await g.leerElRegalo()).nuncaTuvo).toBe(true);
    expect(await g.recibirRegalo()).toBe("sin-sorteos");
    expect(await g.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: true });
    // Si quedaron sorteos en la cuenta, tuvo.
    vi.resetModules();
    h.reclamo = "ya-con-sorteos";
    const k = await flujo();
    expect((await k.leerElRegalo()).nuncaTuvo).toBe(true);
    expect(await k.recibirRegalo()).toBe("dado");
    expect(await k.leerElRegalo()).toEqual({ disponible: null, nuncaTuvo: false });
  });
});

describe("el mes que ya recibió, para Quiero más eventos (#775)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("solo prendido y con los de este mes ya recibidos", async () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    h.gratisMes = { mes: "2026-12", faltaMs: 1_000_000 };
    h.accesoDelEstado = "admin";
    const leer = async (cuenta: string): Promise<string | undefined> => {
      h.cuenta = cuenta;
      return (await (await flujo()).leerElRegalo()).mesRecibido;
    };
    h.bienvenida = null;
    expect(await leer("GAPAGADO")).toBeUndefined();
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    expect(await leer("GRECIBIDO")).toBe("2026-12");
    // Ahora no se dan, o salen por la llave: no se sabe si el mes que viene le tocan acá.
    h.bienvenida = { estado: "llena", sorteos: 5, renovacion: true };
    expect(await leer("GLLENA")).toBeUndefined();
  });

  /** Lo que la hoja sabe de quien la abre, con lo que dijo el portero de lo que le queda. */
  const loDeLaHoja = async (cuenta: string): Promise<{ mes: string | null } | null | undefined> => {
    h.cuenta = cuenta;
    let pedir: import("./sumar-sorteos").FuentesDeLaHoja["pedir"];
    vi.doMock("./sumar-sorteos", () => ({ abrirHojaDeSumar: async (f: import("./sumar-sorteos").FuentesDeLaHoja) => ((pedir = f.pedir), { que: "cerrar" }) }));
    await (await flujo()).abrirSumarSorteos({ desde: "cuenta" });
    return pedir?.leer();
  };

  it("la hoja lo ofrece solo si se sabe que no le queda ninguno, sin uno abierto hoy y con el regalo leído", async () => {
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    h.gratisMes = { mes: "2026-12", faltaMs: 1_000_000 };
    h.accesoDelEstado = "admin";
    h.bienvenida = null;
    const con = (quedan: number, abierto: { termina: number; lleva: number; quedan: number } | null = null): object => ({ rige: "portero", oficial: { acceso: true, sorteos: { quedan, proximoVence: null }, evento: { abierto } } });
    let portero: object = con(0);
    vi.doMock("../stellar/patrocinador", async (orig) => ({ ...(await orig<object>()), estadoDelPatrocinio: async () => portero }));
    try {
      expect(await loDeLaHoja("GCERO")).toEqual({ mes: "2026-12" });
      for (const [i, x] of [con(3), con(0, { termina: Date.now() + 60_000, lleva: 1, quedan: 4 }), { rige: "cerrado", motivo: "sin-respuesta" }, { rige: "pollar", configurado: true }].entries()) {
        portero = x;
        expect(await loDeLaHoja(`GNO${i}`), JSON.stringify(x)).toBeNull();
      }
      // El de hoy ya se cerró: no le queda nada.
      portero = con(0, { termina: Date.now() - 1, lleva: 1, quedan: 4 });
      expect(await loDeLaHoja("GCERRADO")).toEqual({ mes: "2026-12" });
      // El regalo no se pudo leer: puede tener los suyos sin pedir.
      for (const falla of ["servicio", "lanza"] as const) {
        h.estadoFalla = falla;
        expect(await loDeLaHoja(`GSIN${falla}`), falla).toBeNull();
      }
      h.estadoFalla = null;
      // Lo pidió y no llegó: ya se sabe que no hay, también al volver a abrir la hoja.
      h.bienvenida = { estado: "lista", sorteos: 5, renovacion: true };
      h.reclamo = "lleno";
      portero = con(0);
      h.cuenta = "GLLENO";
      const f = await flujo();
      await f.leerElRegalo();
      expect(await f.recibirRegalo()).toBe("lleno");
      expect(await loDeLaHoja("GLLENO")).toEqual({ mes: null });
    } finally {
      vi.doUnmock("../stellar/patrocinador");
      vi.doUnmock("./sumar-sorteos");
    }
  });
});
