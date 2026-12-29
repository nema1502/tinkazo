// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";
import { errorDeRespuesta } from "../stellar/patrocinador";

/**
 * Ninguna firma sin acceso (W5), en la compuerta del sello (`freeze.ts`). Con el cobro por uso del modo Oficial (red
 * principal, cuenta de Google o de correo y `VITE_ALTA=1`), antes de pedir la firma el portero tiene que decir en `/cupo`
 * que la cuenta tiene acceso y sorteos oficiales que alcancen. Con 0 no se pide la firma y sale «Se te acabaron»; con 1,
 * sí; con 60 ganadores y 1 sorteo, no; sin `/cupo`, no; sin acceso, el paso de la cuenta; y un 402 que igual llega
 * muestra la ventana. Con la bandera apagada o con Freighter, todo como hoy y sin preguntarle nada al portero.
 */

const URL = "https://pm.ejemplo";

const h = vi.hoisted(() => ({
  sealOnChain: vi.fn(),
  sinPatrocinio: vi.fn(),
  paso: vi.fn(),
  gate: vi.fn(),
  confirmar: vi.fn(),
  billetera: { submitsItself: true } as unknown,
  nombres: ["Ana", "Beto"] as string[],
  sellandoAhora: [] as boolean[],
  cambio: vi.fn(),
  practicar: vi.fn(),
  pendiente: null as unknown,
  // Si paga el portero y qué error cuenta como un sello que no quedó grabado (se prueba con otra ronda).
  conPortero: false,
  sinGrabar: (_e: unknown): boolean => false,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, network: { ...o.network, name: "mainnet", contractId: "CREAL" } };
});
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => h.conPortero,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: (e: unknown) => h.sinGrabar(e),
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sello-seguro", async (orig) => ({
  ...(await orig<typeof import("./sello-seguro")>()),
  leerPendiente: () => h.pendiente,
  guardarPendiente: () => undefined,
  // Como el de verdad: lo que no quedó grabado se prueba con otra ronda, hasta tres intentos en total.
  sellarSinDuplicar: async (inicial: { round: number; ts: number }, o: { sellar: (r: number) => Promise<unknown>; sinGrabar: (e: unknown) => boolean }) => {
    for (let intento = 0; ; intento++) {
      try {
        await o.sellar(inicial.round + intento);
        return { raffleId: 1n, txHash: "H", round: inicial.round, ts: inicial.ts };
      } catch (e) {
        if (!o.sinGrabar(e) || intento >= 2) throw e;
      }
    }
  },
}));
vi.mock("./cuenta-lista-flujo", () => ({
  cuentaListaParaGrabar: (...a: unknown[]) => h.gate(...a),
  abrirParaElError: (...a: unknown[]) => h.paso(...a),
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA" }),
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
}));
vi.mock("./modo-ui", () => ({
  confirmarPrimerSelloOficial: () => h.confirmar(),
  marcarSellandoAhora: (v: boolean) => void h.sellandoAhora.push(v),
  puedeCambiarDeModo: () => h.sellandoAhora.at(-1) !== true,
  pasarAModo: (...a: unknown[]) => h.cambio(...a),
  practicarEnPrueba: () => h.practicar(),
}));
vi.mock("./participants", () => ({
  cerrarLista: () => undefined,
  olvidarBorrador: () => undefined,
  parseNames: () => h.nombres,
  setList: () => undefined,
}));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: (...a: unknown[]) => h.sinPatrocinio(...a),
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  soltarElToque: () => undefined,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

/** Lo que dice `/cupo` del portero de la red principal con el cobro por uso. */
const cupo = (oficial: unknown, sellosQuedan = 99): Record<string, unknown> => ({
  prendido: true,
  rige: "portero",
  red: "mainnet",
  sellos: { usados: 1, max: 100, quedan: sellosQuedan },
  sorteos: { usados: 1, max: 100, quedan: 99 },
  liberaEn: Date.UTC(2026, 11, 1),
  ...(oficial === undefined ? {} : { oficial }),
});
const conSorteos = (quedan: number) => ({ acceso: true, sorteos: { quedan, proximoVence: quedan > 0 ? { fecha: Date.UTC(2027, 0, 14), cuantos: quedan } : null } });

/** El portero de mentira: cada pedido a `/cupo` contesta lo que sigue en la lista (el último se repite). */
function portero(...respuestas: Array<Record<string, unknown> | "caido">) {
  let i = 0;
  const f = vi.fn(async (u: string) => {
    if (!String(u).includes("/v1/patrocinio/cupo")) throw new Error(`pedido inesperado: ${u}`);
    const r = respuestas[Math.min(i++, respuestas.length - 1)];
    if (r === "caido" || r === undefined) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

/** Después del sello, la página de verdad tiene más que esta: lo que falta se ignora (como en `freeze-cuenta-lista.test.ts`). */
function armarPagina(ganadores = 1): void {
  document.body.innerHTML = `<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una pizza"><input id="nw" type="number" value="${ganadores}"><div id="seal-status"></div>${["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left"].map((id) => `<div id="${id}"></div>`).join("")}<button id="btn-draw"></button><button id="g-wheel"></button>`;
  Element.prototype.scrollIntoView = () => undefined;
}

const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>(".sin-sorteos");

async function esperar(cond: () => boolean, ms = 2_000): Promise<void> {
  const hasta = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > hasta) throw new Error("no llegó a pasar");
    await new Promise((r) => setTimeout(r, 5));
  }
}

sinIntervalosSueltos();

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", URL);
  // Fuera de los modos que cuida la puerta del premio (`freeze-premio.test.ts`): esto mira el cobro por uso.
  vi.stubEnv("VITE_RAMPA", "pollar");
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.sinPatrocinio.mockReset();
  h.sinPatrocinio.mockResolvedValue(undefined);
  h.paso.mockReset();
  h.paso.mockResolvedValue(false);
  h.gate.mockReset();
  h.gate.mockResolvedValue(true);
  h.confirmar.mockReset();
  h.confirmar.mockResolvedValue(true);
  h.cambio.mockReset();
  h.practicar.mockReset();
  h.billetera = { submitsItself: true };
  h.nombres = ["Ana", "Beto"];
  h.sellandoAhora = [];
  h.pendiente = null;
  h.conPortero = false;
  h.sinGrabar = () => false;
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  const { app } = await import("../state");
  app.frozen = null;
  app.drawn = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  document.querySelectorAll(".modal-back").forEach((e) => e.remove());
});

describe("la compuerta del sello con el cobro por uso", () => {
  it("con 0 sorteos no se pide la firma: sale «Se te acabaron», sin venta con «Sortear en Prueba» como principal", async () => {
    portero(cupo(conSorteos(0), 0));
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    const p = freeze();
    await esperar(() => ventana() !== null);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    const v = ventana() as HTMLElement;
    expect(v.textContent).toContain(t("cupoOfCeroTitulo"));
    expect(v.textContent).toContain(t("cupoOfCeroTextoSinVenta"));
    const principal = v.querySelector<HTMLButtonElement>(".dlg-main");
    expect(principal?.textContent).toBe(t("pagoSortearEnPrueba"));
    expect(v.querySelectorAll(".dlg-main")).toHaveLength(1);
    // Ningún cobro a la vista: puede estar proyectada frente a la sala.
    expect(v.textContent).not.toMatch(/dólares|US\$/);
    // El cupón va como enlace chico, y abre el paso de la cuenta directo en el campo del cupón.
    const cupon = v.querySelector<HTMLButtonElement>('[data-accion="cupon"]');
    expect(cupon?.textContent).toBe(t("altaTengoCupon"));
    expect(cupon?.classList.contains("dlg-main")).toBe(false);
    cupon?.click();
    await p.catch(() => undefined);
    // La persona salió del paso, y no se selló nada.
    expect(h.paso).toHaveBeenCalledWith("sello", expect.anything(), { cupon: "escribir" });
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.confirmar).not.toHaveBeenCalled();
    expect(h.practicar).not.toHaveBeenCalled();
  });

  it("con 1 sorteo sí se pide la firma", async () => {
    const f = portero(cupo(conSorteos(1), 1));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(ventana()).toBeNull();
    expect(String(f.mock.calls[0]?.[0])).toBe(`${URL}/v1/patrocinio/cupo?cuenta=GAAA`);
  });

  it("con 60 ganadores y 1 sorteo no se pide la firma (ese sello usa 2); con 2, sí", async () => {
    h.nombres = Array.from({ length: 80 }, (_, i) => `Persona ${i + 1}`);
    armarPagina(60);
    portero(cupo(conSorteos(1), 1));
    const { freeze } = await import("./freeze");
    const p = freeze();
    await esperar(() => ventana() !== null);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    (ventana()?.querySelector('[data-dlg="x"]') as HTMLButtonElement).click();
    await p.catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();

    vi.resetModules();
    portero(cupo(conSorteos(2), 2));
    const { freeze: otra } = await import("./freeze");
    await otra().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect((h.sealOnChain.mock.calls[0]?.[0] as { numWinners: number }).numWinners).toBe(60);
  });

  it("sin respuesta de /cupo no se pide la firma: cerrado, con la caja de la red", async () => {
    portero("caido");
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).toHaveBeenCalledWith({ motivo: "cerrado" });
    expect((document.getElementById("btn-freeze") as HTMLButtonElement).disabled).toBe(false);
  });

  it("si /cupo no trae lo oficial, o lo trae y no se entiende, tampoco", async () => {
    for (const cuerpo of [cupo(undefined), cupo({ acceso: "si" }), cupo({ acceso: true, sorteos: null }), cupo({ acceso: true, sorteos: { quedan: "3" } })]) {
      vi.resetModules();
      h.sinPatrocinio.mockClear();
      portero(cuerpo);
      const { freeze } = await import("./freeze");
      await freeze().catch(() => undefined);
      expect(h.sealOnChain, JSON.stringify(cuerpo)).not.toHaveBeenCalled();
      expect(h.sinPatrocinio).toHaveBeenCalledWith({ motivo: "cerrado" });
    }
  });

  it("sin acceso se abre el paso de la cuenta y no se firma; si al volver el portero ya da acceso, se sella", async () => {
    portero(cupo({ acceso: false }, 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.paso).toHaveBeenCalledTimes(1);
    expect(h.paso.mock.calls[0]?.[0]).toBe("sello");
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).toHaveBeenCalledWith({ motivo: "ajena" });

    // Lo que diga el paso no alcanza: se le pregunta de nuevo al portero.
    vi.resetModules();
    h.paso.mockResolvedValue(true);
    const f = portero(cupo({ acceso: false }, 0), cupo(conSorteos(3), 3));
    const { freeze: otra } = await import("./freeze");
    await otra().catch(() => undefined);
    expect(f).toHaveBeenCalledTimes(2);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("desde «Usar un cupón» de la caja de la red, el paso de la cuenta abre directo en el campo del cupón", async () => {
    portero(cupo({ acceso: false }, 0));
    const { freeze } = await import("./freeze");
    await freeze({ saltarChequeo: true, conCupon: true }).catch(() => undefined);
    expect(h.paso).toHaveBeenCalledTimes(1);
    expect(h.paso).toHaveBeenCalledWith("sello", expect.anything(), { cupon: "escribir" });
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("si vuelve del paso y sigue sin acceso, no se firma", async () => {
    h.paso.mockResolvedValue(true);
    portero(cupo({ acceso: false }, 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.paso).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).toHaveBeenCalledWith({ motivo: "ajena" });
  });

  it("con sorteos pero en el tope de sellos del mes, no se firma y se dice con la caja de la red", async () => {
    portero(cupo(conSorteos(5), 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).toHaveBeenCalledWith({ motivo: "cupo-cuenta", que: "sellos", liberaEn: Date.UTC(2026, 11, 1) });
  });

  it("un 402 que igual llega muestra la ventana, y «Sortear en Prueba» pasa a Prueba con la cuenta de prueba", async () => {
    portero(cupo(conSorteos(1), 1));
    h.sealOnChain.mockRejectedValue(errorDeRespuesta(402, { motivo: "sin-sorteos", vencieron: 0 }));
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    const p = freeze();
    await esperar(() => ventana() !== null);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    const prueba = ventana()?.querySelector<HTMLButtonElement>('[data-accion="prueba"]');
    expect(prueba?.textContent).toBe(t("pagoSortearEnPrueba"));
    expect(prueba?.disabled).toBe(false);
    prueba?.click();
    await p.catch(() => undefined);
    // El sello ya terminó: la guarda del cambio de modo está abierta (el botón se muestra) y el toque pasa a Prueba.
    expect(h.practicar).toHaveBeenCalledTimes(1);
    expect(h.cambio).not.toHaveBeenCalled();
    expect(h.sinPatrocinio).not.toHaveBeenCalled();
  });
});

describe("un sello cortado que todavía no se sabe si entró", () => {
  it("no lo frena la compuerta: averiguarlo no pide firma (y si hay que sellar de nuevo, el candado de antes de la firma vuelve a mirar)", async () => {
    h.pendiente = { intento: { round: 1 } };
    const f = portero(cupo(conSorteos(0), 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(f).not.toHaveBeenCalled();
    expect(ventana()).toBeNull();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("fuera del cobro por uso, como hoy", () => {
  it("con la bandera apagada, en la red principal, se sella sin preguntarle nada al portero", async () => {
    vi.stubEnv("VITE_ALTA", "");
    const f = portero(cupo(conSorteos(0), 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(f).not.toHaveBeenCalled();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("con Freighter, aunque la bandera esté puesta, se sella sin preguntarle nada al portero", async () => {
    h.billetera = { kind: "external", submitsItself: false };
    const f = portero(cupo(conSorteos(0), 0));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(f).not.toHaveBeenCalled();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });
});

/**
 * Un sello que entró a la cadena y falló ahí (la noche del 13 de noviembre de 2026: la firma tardó, entró tarde y el
 * contrato lo rechazó). La pantalla dice qué pasó, que no fue un error de la persona y qué pasa con el sorteo oficial.
 */
describe("después de un sello que entró a la cadena y falló", () => {
  const enLaCadena = (): Error => new Error("tx-FAILED");
  const frenadoAntes = (): Error => Object.assign(new Error("la ronda quedó cerca antes de mandar el sello (faltan 31 s): Error(Contract, #5)"), { name: "RondaMuyCerca" });
  const status = (): string => document.getElementById("seal-status")?.textContent ?? "";

  beforeEach(() => {
    h.conPortero = true;
    h.sinGrabar = (e) => /tx-FAILED|Error\(Contract, #5\)/.test(String((e as Error)?.message));
  });

  /** El portero que devuelve lo anuncia en `/cupo`. */
  const queDevuelve = (oficial: unknown, sellosQuedan: number): Record<string, unknown> => ({ ...cupo(oficial, sellosQuedan), devuelve: true });

  it("con cero sorteos en el reintento no sale Se te acabaron: se dice que no fue su error y que el sorteo vuelve", async () => {
    // La promesa viene de la lectura de /cupo posterior al fallo (la del hash del sello que falló), no de la de antes.
    porteroDelIntento(queDevuelve(conSorteos(1), 1), { ...queDevuelve(conSorteos(1), 1), devuelto: false });
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(errorDeRespuesta(402, { motivo: "sin-sorteos", vencieron: 0 }));
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(2);
    expect(ventana()).toBeNull();
    expect(status()).toBe(t("selloTardeSinSorteos"));
  });

  it("con un portero de antes, que no anuncia la devolución, no se la promete, y tampoco sale Se te acabaron", async () => {
    portero(cupo(conSorteos(1), 1));
    h.sealOnChain.mockRejectedValueOnce(enLaCadena()).mockRejectedValueOnce(errorDeRespuesta(402, { motivo: "sin-sorteos", vencieron: 0 }));
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(2);
    expect(ventana()).toBeNull();
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
    expect(status()).not.toMatch(/vuelve solo|comes back/);
  });

  it("con el portero nuevo y el tope del día lleno, /cupo ya no promete la devolución: no fue su error y a dónde escribir", async () => {
    // Antes del primer sello la cuenta estaba por debajo del tope. El intento entra tarde y falla, y el tope lo deja para
    // devolver a mano. El candado de antes de la firma del reintento vuelve a preguntar (la firma lenta tardó más que lo
    // que se guarda una respuesta de /cupo) y ahora el portero dice cero sorteos y devuelve:false.
    portero(queDevuelve(conSorteos(1), 1), { ...cupo(conSorteos(0), 0), devuelve: false });
    h.sealOnChain.mockRejectedValueOnce(enLaCadena()).mockImplementationOnce(async () => {
      const { exigirAcceso } = await import("../stellar/acceso-oficial");
      await exigirAcceso("GAAA", "sello", 1, { forzar: true });
      throw new Error("el candado tenía que frenar la firma");
    });
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(2);
    expect(ventana()).toBeNull();
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
    expect(status()).not.toMatch(/vuelve solo|comes back/);
  });

  /** El sello que falló en la cadena, con el hash de su transacción (lo que el sitio le pregunta al portero). */
  const HASH = "ab".repeat(32);
  const fallaConHash = (): Error => Object.assign(new Error("tx-FAILED"), { txHash: HASH });
  const sinSorteos = (): Error => errorDeRespuesta(402, { motivo: "sin-sorteos", vencieron: 0 });
  /** Contesta una cosa al `/cupo` de antes de sellar y otra al que lleva el hash del sello que falló. */
  function porteroDelIntento(antes: Record<string, unknown>, delIntento: Record<string, unknown> | "caido" | "viejo" | 429 | 500) {
    const f = vi.fn(async (u: string) => {
      if (!String(u).includes("/v1/patrocinio/cupo")) throw new Error(`pedido inesperado: ${u}`);
      const conHash = String(u).includes("&hash=");
      if (conHash && delIntento === "caido") throw new TypeError("Failed to fetch");
      if (conHash && (delIntento === 429 || delIntento === 500)) return new Response(JSON.stringify({ motivo: "cupo-ip" }), { status: delIntento, headers: { "Content-Type": "application/json" } });
      // Un portero de antes ignora el hash: contesta lo mismo que antes.
      const r = conHash && delIntento !== "viejo" ? delIntento : antes;
      return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", f);
    return f;
  }
  const hashesPreguntados = (f: ReturnType<typeof vi.fn>): string[] => f.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("&hash="));

  it("el portero dice que el sorteo de ESE intento ya volvió (tope lleno, sin promesa): lo dice, y con sorteos invita a sellar otra vez", async () => {
    const f = porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: false }, { ...cupo(conSorteos(1), 1), devuelve: false, devuelto: true });
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(ventana()).toBeNull();
    expect(status()).toBe(t("selloTardeSinSorteosDevuelto"));
    expect(hashesPreguntados(f)).toEqual([`${URL}/v1/patrocinio/cupo?cuenta=GAAA&hash=${HASH}`]);
  });

  it("si no se sabe que queden sorteos, dice que volvió pero no invita a sellar otra vez", async () => {
    porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: false }, { ...cupo(conSorteos(0), 0), devuelve: false, devuelto: true });
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteosDevueltoSinReintento"));
    expect(status()).not.toMatch(/Sellar otra vez|Seal again/);
  });

  it("dos sorteos de la misma cuenta, uno devuelto hace diez minutos y otro tardío nuevo que no vuelve: no dice que volvió", async () => {
    // El portero tiene una devolución reciente de otro intento (tope lleno, `devuelve` en false), pero este hash no volvió.
    const f = porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: false }, { ...cupo(conSorteos(0), 0), devuelve: false, devuelto: false });
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
    expect(status()).not.toMatch(/ya volvió|already back/);
    expect(hashesPreguntados(f)).toHaveLength(1);
  });

  it("con otro error al final y el intento devuelto: el de siempre y que el sorteo de este intento ya volvió", async () => {
    porteroDelIntento({ ...cupo(conSorteos(5), 5), devuelve: false }, { ...cupo(conSorteos(5), 5), devuelve: false, devuelto: true });
    h.sealOnChain.mockRejectedValue(fallaConHash());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(3);
    expect(status()).toBe(`tx-FAILED ${t("selloTardeAvisoDevuelto")}`);
  });

  it("si el segundo /cupo no llega, la lectura de antes del fallo no alcanza para prometer: escribinos, nunca que ya volvió", async () => {
    porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: true }, "caido");
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
    expect(status()).not.toMatch(/ya volvió|already back/);
  });

  it("si el segundo /cupo contesta 429 o 500, tampoco se promete con la lectura de antes del fallo: escribinos, nunca que ya volvió", async () => {
    for (const estado of [429, 500] as const) {
      vi.resetModules();
      h.sealOnChain.mockReset();
      porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: true }, estado);
      h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
      const { freeze } = await import("./freeze");
      const { t } = await import("../i18n");
      await freeze().catch(() => undefined);
      expect(status(), String(estado)).toBe(t("selloTardeSinSorteosSinDevolucion"));
    }
  });

  it("si el segundo /cupo no llega y no se prometía nada, escribinos", async () => {
    porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: false }, "caido");
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
  });

  it("con un portero viejo, que ignora el hash y no manda devuelto, se porta como hoy", async () => {
    porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: true }, "viejo");
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteos"));
    // Y sin la promesa, escribinos, como hoy.
    vi.resetModules();
    porteroDelIntento({ ...cupo(conSorteos(1), 1) }, "viejo");
    h.sealOnChain.mockReset();
    h.sealOnChain.mockRejectedValueOnce(fallaConHash()).mockRejectedValueOnce(sinSorteos());
    const otra = await import("./freeze");
    await otra.freeze().catch(() => undefined);
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
  });

  it("un intento que falló sin hash (no se sabe cuál) no pregunta nada y no dice que volvió", async () => {
    const f = porteroDelIntento({ ...cupo(conSorteos(1), 1), devuelve: true }, { ...cupo(conSorteos(1), 1), devuelto: true });
    h.sealOnChain.mockRejectedValueOnce(enLaCadena()).mockRejectedValueOnce(sinSorteos());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(hashesPreguntados(f)).toHaveLength(0);
    // Sin hash no hay lectura nueva: la de antes del fallo no alcanza para prometer.
    expect(status()).toBe(t("selloTardeSinSorteosSinDevolucion"));
  });

  it("con un portero de antes y otro error al final: el de siempre y que no fue su error, sin prometer que vuelve", async () => {
    portero(cupo(conSorteos(5), 5));
    h.sealOnChain.mockRejectedValue(enLaCadena());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(3);
    expect(status()).toBe(`tx-FAILED ${t("selloTardeAvisoSinDevolucion")}`);
  });

  it("si el primero se frenó antes de mandar, no gastó nada: con cero sorteos, Se te acabaron como siempre", async () => {
    portero(cupo(conSorteos(1), 1));
    h.sealOnChain.mockRejectedValueOnce(frenadoAntes()).mockRejectedValueOnce(errorDeRespuesta(402, { motivo: "sin-sorteos", vencieron: 0 }));
    const { freeze } = await import("./freeze");
    const p = freeze();
    await esperar(() => ventana() !== null);
    expect(status()).not.toContain("hola@tinkazo.app");
    ventana()?.querySelector<HTMLButtonElement>('[data-accion="prueba"]')?.click();
    await p.catch(() => undefined);
  });

  it("los tres intentos fallaron en la cadena: el error de siempre y, después, qué pasa con el sorteo", async () => {
    porteroDelIntento(queDevuelve(conSorteos(5), 5), { ...queDevuelve(conSorteos(5), 5), devuelto: false });
    h.sealOnChain.mockRejectedValue(fallaConHash());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(3);
    expect(status()).toBe(`tx-FAILED ${t("selloTardeAviso")}`);
  });

  it("dos fallos seguidos con la caché de 15 segundos (sin relectura): la lectura de antes del primero no promete", async () => {
    // El /cupo de antes de sellar dice que vuelve, y los intentos siguientes lo reusan de la caché. Después de los fallos,
    // el segundo /cupo no llega: esa lectura es anterior al fallo y el aviso sale sin promesa.
    porteroDelIntento(queDevuelve(conSorteos(5), 5), "caido");
    h.sealOnChain.mockRejectedValue(fallaConHash());
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(3);
    expect(status()).toBe(`tx-FAILED ${t("selloTardeAvisoSinDevolucion")}`);
  });

  it("con la billetera propia no pasa por el portero ni gasta sorteos oficiales: el error de siempre, sin nada más", async () => {
    h.billetera = { kind: "external", submitsItself: false };
    h.conPortero = false;
    portero(queDevuelve(conSorteos(5), 5));
    h.sealOnChain.mockRejectedValue(enLaCadena());
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(3);
    expect(status()).toBe("tx-FAILED");
  });
});
