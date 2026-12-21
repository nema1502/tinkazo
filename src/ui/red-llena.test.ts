// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import type { EstadoDelPatrocinio } from "../stellar/patrocinador";

/**
 * La red de prueba llena (#716), en la caja de la red. En Prueba, con una cuenta de Google, la comisión la paga el portero,
 * que paga hasta 1 XLM por transacción. Cuando sellar cuesta más, la caja roja con Sellar con saldo de prueba y Seguir sin
 * sello tiene que estar antes del toque, no después de que el portero diga que no. Y si se elige sellar con saldo de
 * prueba, la grabación de ese sorteo también la paga la cuenta: el portero tampoco la cubriría.
 *
 * La red, el portero y la cuenta son de mentira: el chequeo de fondo (900 ms después de la cuenta y la lista) devuelve un
 * sello de muestra con el costo que pide cada prueba, y `/cupo` dice quién rige.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const LIBERA = Date.UTC(2026, 11, 1);

const h = vi.hoisted(() => ({ estado: null as unknown, consultas: 0, costoXlm: 0.05 }));

vi.mock("./wallet-ui", () => ({ canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" }) }));
vi.mock("./anchor", () => ({ limpiarDetalle: () => undefined }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ verError: () => undefined }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enStand: () => false }));
vi.mock("../stellar/grifo", () => ({ grifoDisponible: () => true }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => false, redPrincipalConPollar: () => false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null, xlmBalance: async () => 10_000, fundWithFriendbot: async () => undefined, cuentaExiste: async () => true }));
vi.mock("../stellar/chequeo-red", async (orig) => {
  const real = await orig<typeof import("../stellar/chequeo-red")>();
  const base: Diagnostico = {
    nivel: "verde",
    caso: null,
    casos: [],
    red: "testnet",
    rpc: null,
    pagador: "patrocinado",
    costoXlm: 0.05,
    rojoXlm: 33,
    ms: 300,
    ledger: 1,
    protocolo: 30,
    inclusionP90: 100,
    saldoXlm: null,
    restaurar: false,
    sinInternet: false,
    sinChequeo: false,
    motivo: "x",
    hora: 0,
  };
  // Lo que mide la red sin saber quién paga: con Pollar, hasta 33 es verde o amarillo.
  return {
    ...real,
    chequearRed: async () => {
      const nivel = real.nivelDelCosto(h.costoXlm, "patrocinado", "testnet");
      const casos = nivel === "verde" ? [] : [{ caso: "costo-alto" as const, nivel }];
      return { ...base, nivel, caso: nivel === "verde" ? null : "costo-alto", casos, costoXlm: h.costoXlm, hora: Date.now() };
    },
  };
});
vi.mock("../stellar/patrocinador", async (orig) => {
  const real = await orig<typeof import("../stellar/patrocinador")>();
  return {
    ...real,
    estadoDelPatrocinio: async (g: string) => {
      h.consultas++;
      const estado = h.estado as EstadoDelPatrocinio;
      document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: g, estado } }));
      return estado;
    },
  };
});
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => CUENTA, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("../stellar/rpc-red", () => ({ rpcRed: () => ({ actual: () => "https://rpc", lista: () => ["https://rpc"], cambiar: () => undefined }) }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => true }));

const portero = (): EstadoDelPatrocinio => ({
  rige: "portero",
  cupo: { sellos: { usados: 0, max: 20, quedan: 20 }, sorteos: { usados: 0, max: 40, quedan: 40 }, liberaEn: LIBERA },
});
const pollar = (): EstadoDelPatrocinio => ({ rige: "pollar", configurado: true });

const caja = (): HTMLElement => document.getElementById("red-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const visible = (): boolean => caja().style.display === "block";

let r: typeof import("./red");
const sellar = vi.fn(async (_o: unknown) => undefined);

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML =
    '<button id="btn-freeze">Sellar la lista</button><aside id="red-estado" style="display:none"></aside><div id="red-fila"></div><button id="btn-red"><span id="btn-red-txt"></span></button><div id="names"></div>';
  h.consultas = 0;
  h.costoXlm = 0.05;
  h.estado = portero();
  r = await import("./red");
  sellar.mockReset().mockImplementation(async () => undefined);
  r.iniciarRed({ sellar });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(async () => {
  r.limpiarRed();
  // Cada prueba importa su propia caja, y la de antes sigue escuchando la conexión y la pestaña: con la lista ya sellada
  // no mira más, y no pisa la caja de la prueba siguiente.
  const { app } = await import("../state");
  app.frozen = {} as NonNullable<typeof app.frozen>;
  vi.restoreAllMocks();
});

/** Dos nombres y la cuenta: lo que dispara el chequeo de fondo, 900 ms después. */
function hayLista(): void {
  const names = document.getElementById("names") as HTMLElement;
  names.replaceChildren(document.createElement("span"), document.createElement("span"));
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: CUENTA }));
}

/** La lista y la cuenta, y espera a que el chequeo de fondo le haya preguntado al portero. */
async function hayListaYMira(): Promise<void> {
  hayLista();
  await vi.waitFor(() => expect(h.consultas).toBeGreaterThan(0), { timeout: 8000, interval: 20 });
}

/** La caja roja de la revisión ya se pintó. */
async function pintada(): Promise<void> {
  await vi.waitFor(() => expect(visible()).toBe(true), { timeout: 8000, interval: 20 });
}

describe("con el portero, en Prueba: la caja roja antes del toque", () => {
  it("con el sello barato no dice nada y se sella como siempre", async () => {
    await hayListaYMira();
    // El toque mira lo medido (o mide de nuevo) y deja seguir.
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(visible()).toBe(false);
    expect(boton().textContent).toBe("Sellar la lista");
    expect(r.hayAccionDeRed()).toBe(false);
  });

  it.each([1.2, 5, 20])("con el sello a %s XLM, por encima del tope del portero: caja roja con Sellar con saldo de prueba y Seguir sin sello", async (costo) => {
    h.costoXlm = costo;
    await hayListaYMira();
    await pintada();
    expect(caja().dataset.caso).toBe("costo-alto");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
    expect(caja().textContent).toContain("Hoy sellar cuesta más de lo que Tinkazo puede pagar.");
    expect(caja().textContent).toContain("Seguir sin sello");
    expect(caja().textContent).not.toContain("ocupado");
    // El toque de Sellar no decide con otra cosa: lo medido ya dice rojo.
    expect(await r.chequearAntesDeSellar({ conLoSabido: true })).toBe(false);
  });

  it("por encima de 33 también, como antes", async () => {
    h.costoXlm = 40;
    // Con la red ya en rojo no hace falta preguntarle al portero.
    hayLista();
    await pintada();
    expect(caja().dataset.caso).toBe("costo-alto");
    expect(boton().textContent).toBe("Sellar con saldo de prueba");
  });

  it("si paga Pollar, hasta 33 se sella como siempre", async () => {
    h.estado = pollar();
    h.costoXlm = 5;
    await hayListaYMira();
    // Amarillo: se dice y se sella igual.
    expect(await r.chequearAntesDeSellar()).toBe(true);
    expect(boton().textContent).not.toBe("Sellar con saldo de prueba");
    expect(r.hayAccionDeRed()).toBe(false);
  });

  it("Sellar con saldo de prueba sella pagando con la cuenta, y la grabación de ese sorteo también la paga la cuenta", async () => {
    h.costoXlm = 1.2;
    const { app } = await import("../state");
    sellar.mockImplementation(async () => {
      app.frozen = {} as NonNullable<typeof app.frozen>;
    });
    await hayListaYMira();
    await pintada();
    expect(r.alApretarSellar()).toBe(true);
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, pagarConMiCuenta: true }), { timeout: 8000, interval: 20 });
    await vi.waitFor(() => expect(sellar.mock.settledResults[0]?.type).toBe("fulfilled"), { timeout: 8000, interval: 20 });
    await new Promise((x) => setTimeout(x, 0));
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(true);
    app.frozen = null;
  });
});

describe("la caja del tope del portero no queda pegada", () => {
  /** Deja correr lo que quedó en la cola, sin esperar un tiempo fijo de la red. */
  const vueltas = async (n = 20): Promise<void> => {
    for (let i = 0; i < n; i++) await new Promise((x) => setTimeout(x, 0));
  };

  it("de la revisión: al volver la conexión se mide de nuevo y, si el costo bajó, se va sola", async () => {
    h.costoXlm = 1.2;
    await hayListaYMira();
    await pintada();
    expect(caja().dataset.caso).toBe("costo-alto");
    h.costoXlm = 0.05;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(visible()).toBe(false), { timeout: 8000, interval: 20 });
    expect(boton().textContent).toBe("Sellar la lista");
    expect(r.hayAccionDeRed()).toBe(false);
  });

  it("de un sello que no entró por costo alto: se queda, la persona está leyendo por qué", async () => {
    await hayListaYMira();
    // La primera revisión (en verde) termina de pintar antes de que el sello diga que no.
    await vueltas();
    await r.mostrarCostoAlto(1.2, false);
    await pintada();
    const antes = h.consultas;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(h.consultas).toBeGreaterThan(antes), { timeout: 8000, interval: 20 });
    await vueltas();
    expect(visible()).toBe(true);
    expect(caja().dataset.caso).toBe("costo-alto");
  });
});

describe("Sellar con saldo de prueba por encima de 33, con Pollar", () => {
  it("la grabación de ese sorteo también la paga la cuenta, a propósito: Pollar tampoco la cubriría, y en Prueba es saldo de prueba", async () => {
    h.estado = pollar();
    h.costoXlm = 40;
    const { app } = await import("../state");
    sellar.mockImplementation(async () => {
      app.frozen = {} as NonNullable<typeof app.frozen>;
    });
    hayLista();
    await pintada();
    expect(r.alApretarSellar()).toBe(true);
    await vi.waitFor(() => expect(sellar).toHaveBeenCalledWith({ saltarChequeo: true, pagarConMiCuenta: true }), { timeout: 8000, interval: 20 });
    await vi.waitFor(() => expect(sellar.mock.settledResults[0]?.type).toBe("fulfilled"), { timeout: 8000, interval: 20 });
    await new Promise((x) => setTimeout(x, 0));
    const { tomarLaEleccion } = await import("./sortear-propio");
    expect(tomarLaEleccion()).toBe(true);
    app.frozen = null;
  });
});
