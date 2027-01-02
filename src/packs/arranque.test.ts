// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDe } from "../cuenta-para-pagar/direccion";
import { type OfertaDePacks, leerOfertaDePacks } from "./contrato";
import { aparatoDePrueba, porFirmarDePrueba } from "./huella-de-prueba";
import type { DelServicio, ServicioDePacks } from "./servicio";
import type { CompraViva } from "./vista";

/**
 * Cuándo se ofrece el pack, cómo se retoma una compra que se cortó y cuándo la página espera callada. De verdad: la ventana, la marca del
 * navegador y todo lo de `arranque.ts`. De mentira: quién está adentro, el servicio y si hay un sorteo en marcha.
 */

const ANA = `tk:${"a".repeat(64)}`;
const DE = { orden: "7KQ2M9XA", producto: "eventos10", bs: "50" };
const QR = `data:image/png;base64,${btoa("un dibujo")}`;
const MIN = 60_000;
const conQr = (ms = 14 * MIN): CompraViva => ({ estado: "esperando", vence: Date.now() + ms, qr: QR, falta: false, ...DE });
const listo = (eventos = 10): CompraViva => ({ estado: "listo", eventos, sorteos: 40, hasta: null, ...DE });
const de = (estado: "visto" | "vencida" | "mirando"): CompraViva => ({ estado, ...DE });
const PACK = { id: "eventos10", eventos: 10, sorteos: 40, dias: 0, usdc: "4.49" };
const ABIERTA = leerOfertaDePacks({ packs: [{ ...PACK, bs: "50" }], qr: { abierto: true }, tuyos: [] });
const CERRADA = leerOfertaDePacks({ packs: [PACK], qr: { abierto: false, motivo: "fuera-del-piloto" }, tuyos: [] });
const celu = aparatoDePrueba("celu");

const h = vi.hoisted(() => ({
  persona: null as string | null,
  oferta: null as unknown,
  compra: null as unknown,
  empezadas: 0,
  preguntas: 0,
  preparadas: [] as string[],
  sinHuella: false,
  aparatos: [] as Array<{ para?: { titulo: string; linea: string }; alQuedarListo?: () => void }>,
  cuenta: null as unknown,
  momento: false,
  sala: false,
  salio: false,
  dolares: false,
  compradas: 0,
  teclas: [] as string[],
  stellar: { pagada: false, preguntas: 0 },
}));
vi.mock("../stellar/patrocinio-config", () => ({ configDelPortero: () => ({ url: "https://portero.example.org" }) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("../ingreso/tecla", () => ({ AVISO_MOMENTO: "tinkazo:momento", enElMomento: () => h.momento, hacerDeLaTecla: (q: string) => void h.teclas.push(q) }));
vi.mock("../ui/cuenta-tapada", () => ({ tocaronLaCuentaQueSalio: () => h.salio }));
vi.mock("../ui/tapa-la-sala", () => ({ laSalaMira: () => h.sala }));
vi.mock("../ui/wallet-ui", () => ({ trasLaRetoma: async () => undefined }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({}) }));
vi.mock("../ui/llave-sello", () => ({ accionesSinLista: () => ({}), laLlave: () => ({ abrirAparato: (a: (typeof h.aparatos)[number]) => void h.aparatos.push(a) }) }));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => ({ enApp: false, puedeSellar: true, tipo: "compu" }), olvidarElAparato: () => undefined, tipoDeAparato: () => "compu" }));
vi.mock("../ui/qr", () => ({ pintarQr: async () => true }));
vi.mock("./por-stellar", () => ({
  ponerPorStellar: (_d: HTMLElement, _p: string, _c: string, _o: unknown, al: { pedir: (id: string) => void }) => (al.pedir("ORDEN123"), { cerrar: () => undefined }),
  ordenYPago: () => ({ orden: async () => null, pago: async () => (h.stellar.preguntas++, { ok: true, datos: { pagada: h.stellar.pagada } }) }),
}));
vi.mock("./con-mis-dolares", () => ({ seAtiendeConDolares: async () => h.dolares, comprarConDolares: async () => (h.compradas++, true) }));
vi.mock("./quien", () => ({
  quienCompra: () => {
    const persona = h.persona;
    return persona === null ? null : { persona, correo: "ana@example.org", propia: true, sigue: () => h.persona === persona, token: async () => "t", olvidar: async () => undefined, huellas: async () => ({ rpId: "localhost", mias: [celu.credencial] }) };
  },
}));
vi.mock("./servicio", () => ({
  servicioDePacks: (): ServicioDePacks => ({
    oferta: async () => h.oferta as DelServicio<OfertaDePacks>,
    preparar: async (_t, producto, o) => {
      h.preparadas.push(producto);
      const enDolares = o?.con === "deposito" ? ({ bs: "", precio: { forma: "dolares", moneda: "USD", monto: "4.49" }, red: "base", cual: 1, cuenta: cuentaDe([celu.dueno.pub], 1), monto: 4_490_000 } as const) : {};
      return h.sinHuella ? { ok: false, motivo: "sin-huella" } : { ok: true, datos: porFirmarDePrueba([celu], { producto, ...enDolares }) };
    },
    firmar: async () => {
      h.empezadas++;
      h.compra = { ok: true, datos: conQr() };
      return h.compra as DelServicio<CompraViva>;
    },
    cuenta: async () => h.cuenta as never,
    sacar: async () => ({ ok: false, motivo: "nada" }),
    sacarFirmar: async () => ({ ok: false, motivo: "nada" }),
    estado: async () => {
      h.preguntas++;
      return h.compra as DelServicio<CompraViva>;
    },
  }),
}));

type Arranque = typeof import("./arranque");
let m: Arranque;
/** Una carga nueva de la página: el mismo navegador, los módulos de cero. */
const cargar = async (consulta = ""): Promise<Arranque> => {
  // La página de antes ya no corre: ni su ventana ni sus relojes.
  vi.clearAllTimers();
  for (const x of document.querySelectorAll(".modal-back")) x.remove();
  vi.resetModules();
  await import("./ventana");
  m = await import("./arranque");
  await m.arrancarPacks(new URLSearchParams(consulta), () => h.momento);
  return m;
};
const hoja = () => document.querySelector<HTMLElement>('[data-hoja="packs"]');
const fase = () => hoja()?.dataset.fase;
const cerrar = () => hoja()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
const tocar = (que: string) => hoja()?.querySelector<HTMLButtonElement>(`[data-accion="${que}"]`)?.click();
/** Corre el reloj de a poco y deja que lo que baja con `import()` llegue: eso no va por el reloj. */
const pasar = async (ms: number): Promise<void> => {
  for (let i = 0; i < ms; i += 100) {
    await vi.advanceTimersByTimeAsync(100);
    await new Promise((r) => setImmediate(r));
  }
};
const hasta = async (que: () => boolean): Promise<void> => {
  for (let i = 0; i < 300 && !que(); i++) await pasar(100);
  expect(que()).toBe(true);
};
const dice = (c: CompraViva | "ninguna"): void => void (h.compra = { ok: true, datos: c === "ninguna" ? { estado: "ninguna" } : c });
const texto = (): string => hoja()?.textContent?.replace(/\u00a0/g, " ") ?? "";
const listoParaTocar = (que: string): boolean => hoja()?.querySelector<HTMLButtonElement>(`[data-accion="${que}"]`)?.disabled === false;
const enZona = (timeZone: string): void => void vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
const marca = (): { orden: string; cerrada: boolean } | null => JSON.parse(localStorage.getItem("tinkazo.packs.compra") ?? "null") as never;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"], now: Date.UTC(2027, 0, 5, 15) });
  vi.stubEnv("VITE_PACKS_QR", "1");
  vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
  vi.stubEnv("TZ", "America/La_Paz");
  localStorage.clear();
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  document.body.dataset.vista = "app";
  Object.assign(h, { persona: ANA, oferta: { ok: true, datos: ABIERTA }, empezadas: 0, preguntas: 0, preparadas: [], sinHuella: false, aparatos: [], cuenta: { ok: true, datos: { hay: false, saldo: 0, usd: "0", alcanza: [], lugares: [], salida: null } }, momento: false, sala: false, salio: false, dolares: false, compradas: 0, teclas: [], stellar: { pagada: false, preguntas: 0 } });
  dice("ninguna");
  Object.defineProperty(navigator, "credentials", { value: celu, configurable: true });
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "America/La_Paz" } as Intl.ResolvedDateTimeFormatOptions);
});
afterEach(async () => {
  h.persona = null;
  cerrar();
  await pasar(1_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cuándo se ofrece", () => {
  it("apagada, nada: ni pregunta ni abre, tampoco con la marca del piloto", async () => {
    for (const v of ["", "0", "si"]) {
      vi.stubEnv("VITE_PACKS_QR", v);
      await cargar("piloto=packs");
      expect([await m.comprarUnPack(), await m.botonDeTuCuenta()]).toEqual([null, null]);
    }
    expect([hoja(), h.preguntas]).toEqual([null, 0]);
  });

  it("en piloto, solo con la marca, que queda para la próxima y se saca con ?piloto=no", async () => {
    vi.stubEnv("VITE_PACKS_QR", "piloto");
    await cargar();
    expect(await m.comprarUnPack()).toBeNull();
    await cargar("piloto=packs");
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    await cargar("piloto=no");
    expect(await m.comprarUnPack()).toBeNull();
  });

  it("si el servicio no lo tiene abierto para esa persona, o no contesta, Sumar eventos es el de siempre", async () => {
    await cargar();
    h.oferta = { ok: true, datos: CERRADA };
    expect(await m.comprarUnPack()).toBeNull();
    h.oferta = { ok: false, motivo: "sin-red" };
    expect([await m.comprarUnPack(), await m.botonDeTuCuenta(), hoja()]).toEqual([null, null, null]);
  });

  it("sin nadie adentro que use eventos, tampoco", async () => {
    await cargar();
    h.persona = null;
    expect(await m.comprarUnPack()).toBeNull();
  });

  it("con las dos abiertas, un aparato en Lima ve dólares y el botón del QR. Mirar no cambia nada, y pagar sí", async () => {
    h.dolares = true;
    h.oferta = { ok: true, datos: { ...ABIERTA, desde: "PE" } };
    enZona("America/Lima");
    await cargar();
    const ver = async () => {
      void m.comprarUnPack();
      await hasta(() => fase() === "elegir");
      return texto();
    };
    expect(await ver()).toContain("US$ 4,49");
    tocar("otra-forma");
    expect(texto()).toContain("Bs 50");
    cerrar();
    await pasar(200);
    expect(await ver()).toContain("US$ 4,49");
    tocar("otra-forma");
    tocar("pagar-qr");
    await hasta(() => listoParaTocar("ver-qr"));
    tocar("ver-qr");
    await hasta(() => fase() === "qr");
    cerrar();
    dice("ninguna");
    localStorage.removeItem("tinkazo.packs.compra");
    await cargar();
    expect(await ver()).toContain("Bs 50");
  });

  it("en un celular prestado, lo que usó otra persona no decide", async () => {
    h.dolares = true;
    localStorage.setItem("tinkazo.pagar", JSON.stringify({ forma: "dolares", persona: "tk:el-nieto" }));
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    expect(texto()).toContain("Bs 50");
  });

  it("con solo el QR abierto, en Lima lo ve igual y lee de qué banco es. Un servicio de antes, sin las formas, anda", async () => {
    enZona("America/Lima");
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    expect(texto()).toContain("Por ahora se paga con un QR de un banco de Bolivia.");
  });

  it("una forma que esta página no conoce cuenta como cerrada, y una sin precio también", async () => {
    await cargar();
    const conPix = leerOfertaDePacks({ packs: [PACK], qr: { abierto: true }, formas: [{ id: "qr-bo", pais: "BO", moneda: "BOB", abierta: true }, { id: "pix", pais: "BR", moneda: "BRL", abierta: true }, { id: "dolares", pais: null, moneda: "USD", abierta: false }], desde: "BR" });
    expect(m.loQueSeVende(conPix, false, null).ve.primera).toBeNull();
    expect(m.loQueSeVende(conPix, true, null).ve).toMatchObject({ primera: "dolares", otra: null });
  });

  it("sin la huella preparada, prepara este aparato diciendo para qué, y vuelve al mismo pack", async () => {
    h.sinHuella = true;
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("pagar-qr");
    await hasta(() => h.aparatos.length === 1);
    expect([hoja(), h.aparatos[0]?.para]).toEqual([null, { titulo: "Prepará esta compu para pagar", linea: "Hacelo en una compu tuya. Es una sola vez." }]);
    h.sinHuella = false;
    h.aparatos[0]?.alQuedarListo?.();
    await hasta(() => fase() === "confirmar");
    expect(h.preparadas).toEqual(["eventos10", "eventos10"]);
  });

  it("lo que le quedó en su cuenta va en Tu cuenta, solo si quedó algo", async () => {
    await cargar();
    expect(await m.loQueQuedoEnTuCuenta((f) => f())).toBeNull();
    h.cuenta = { ok: true, datos: { hay: true, saldo: 4_080_000, usd: "4.08", alcanza: ["eventos10"], lugares: [{ cual: 0, red: "polygon", saldo: 4_080_000, usd: "4.08", alcanza: ["eventos10"] }], salida: null } };
    const linea = await m.loQueQuedoEnTuCuenta((f) => f());
    expect(linea?.textContent?.replace(/\u00a0/g, " ")).toBe("Te quedaron US$ 4,08 de un pagoUsarlosMandarlos");
    linea?.querySelector<HTMLButtonElement>('[data-accion="usarlos"]')?.click();
    await hasta(() => fase() === "confirmar");
  });

  it("lo que le quedó de un depósito se usa por ese camino, aunque acá el QR vaya primero", async () => {
    h.cuenta = { ok: true, datos: { hay: true, saldo: 4_500_000, usd: "4.5", alcanza: ["eventos10"], lugares: [{ cual: 1, red: "base", saldo: 4_500_000, usd: "4.5", alcanza: ["eventos10"] }], salida: null } };
    h.oferta = { ok: true, datos: leerOfertaDePacks({ packs: [{ ...PACK, bs: "50" }], qr: { abierto: true }, tuyos: [], formas: [{ id: "qr-bo", pais: "BO", moneda: "BOB", abierta: true }, { id: "dolares", pais: null, moneda: "USD", abierta: true }] }) };
    await cargar();
    const linea = await m.loQueQuedoEnTuCuenta((f) => f());
    linea?.querySelector<HTMLButtonElement>('[data-accion="usarlos"]')?.click();
    await hasta(() => fase() === "confirmar");
    expect(texto()).toContain("US$ 4,49");
    expect(texto()).toContain("dólares digitales");
  });

  it("Usarlos con un depósito esperando va al pack que alcanza, y no a la dirección de antes", async () => {
    dice({ estado: "deposito", orden: "7KQ2M9XA", producto: "eventos25", bs: "", llego: "0" } as unknown as CompraViva);
    await cargar();
    void m.comprarUnPack("eventos10");
    await hasta(() => fase() === "confirmar");
    expect(h.preparadas).toEqual(["eventos10"]);
  });

  const RECIBE = leerOfertaDePacks({ packs: [{ ...PACK, bs: "50" }], qr: { abierto: true }, tuyos: [], formas: [{ id: "qr-bo", pais: "BO", moneda: "BOB", abierta: true }, { id: "dolares", pais: null, moneda: "USD", abierta: true }] });
  const depositoDe = (hace: number, llego = "0"): CompraViva => {
    const precio = { forma: "dolares", moneda: "USD", monto: "4.49" } as const;
    const cuenta = cuentaDe([celu.dueno.pub], 1);
    const firma = porFirmarDePrueba([celu], { producto: "eventos10", bs: "", precio, red: "base", cual: 1, cuenta, monto: 4_490_000 });
    return { estado: "deposito", orden: DE.orden, producto: "eventos10", bs: "", precio, cuenta: firma.cuenta, usdc: "4.49", llego, falta: llego === "0" ? "0" : "2.49", red: "base", enRed: "base", redes: ["base"], alcanza: null, desde: Date.now() - hace, firma } as CompraViva;
  };
  it("miró la dirección hace rato y no mandó nada: al tocar Sellar elige de nuevo, con su cupón, y puede seguir ese depósito", async () => {
    h.oferta = { ok: true, datos: RECIBE };
    dice(depositoDe(31 * MIN));
    await cargar();
    expect(await m.botonDeTuCuenta()).toBe("Sumar eventos");
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    expect([...(hoja()?.querySelectorAll<HTMLElement>(".packs-mas button") ?? [])].map((b) => b.dataset.accion)).toEqual(["seguir-deposito", "otra-forma", "cupon"]);
    tocar("seguir-deposito");
    expect(fase()).toBe("deposito");
  });
  it("si la miró recién o ya le llegó algo, va derecho ahí. Sin nada a la venta, también", async () => {
    h.oferta = { ok: true, datos: RECIBE };
    for (const [c, oferta] of [[depositoDe(5 * MIN), RECIBE], [depositoDe(5 * 60 * MIN, "2"), RECIBE], [depositoDe(5 * 60 * MIN), CERRADA]] as const) {
      h.oferta = { ok: true, datos: oferta };
      dice(c);
      await cargar();
      expect(await m.botonDeTuCuenta()).toBe("Ver mi compra");
      void m.comprarUnPack();
      await hasta(() => fase() === "deposito");
      localStorage.clear();
    }
  });
  it("pidió pagar por Stellar y cerró: cuando llega se entera, con la página quieta, y nunca en el momento del sorteo", async () => {
    h.oferta = { ok: true, datos: RECIBE };
    enZona("America/Lima");
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("pagar-dolares");
    await hasta(() => hoja()?.querySelector('[data-accion="otras-formas"]') != null);
    tocar("otras-formas");
    tocar("por-stellar");
    await pasar(500);
    expect(fase()).toBe("por-stellar");
    cerrar();
    await pasar(25_000);
    expect([hoja(), h.stellar.preguntas > 1, h.teclas]).toEqual([null, true, []]);
    h.stellar.pagada = true;
    h.momento = h.sala = true;
    const antes = h.stellar.preguntas;
    await pasar(25_000);
    expect([hoja(), h.teclas, h.stellar.preguntas]).toEqual([null, [], antes]);
    h.momento = h.sala = false;
    await hasta(() => fase() === "listo");
    expect([new Set(h.teclas), texto().includes("Ya tenés 10 eventos")]).toEqual([new Set(["releer"]), true]);
  });

  it("si el servicio recibe depósitos manda ese camino, y quien entró con la cuenta de antes va por Stellar", async () => {
    await cargar();
    const o = leerOfertaDePacks({ packs: [PACK], qr: { abierto: false, motivo: "apagado" }, tuyos: [], formas: [{ id: "dolares", pais: null, moneda: "USD", abierta: true }] });
    expect([m.loQueSeVende(o, true, ANA).dolares, m.loQueSeVende(o, true, ANA, false).dolares, m.loQueSeVende(CERRADA, true, ANA).dolares, m.loQueSeVende(CERRADA, false, ANA).dolares]).toEqual(["deposito", "stellar", "mis-dolares", null]);
  });

  it("un depósito se abre solo la primera hora a quien recargó sin cerrar. Después, solo si llegó algo que no vio", async () => {
    await cargar();
    const lugar = (llego: string) => ({ estado: "deposito", llego, orden: "7KQ2M9XA", producto: "eventos10", bs: "" }) as unknown as CompraViva;
    const ajena = { estado: "ajena", que: "USDT", enRed: "Base", deposito: lugar("0"), orden: "7KQ2M9XA", producto: "eventos10", bs: "" } as unknown as CompraViva;
    const marca = { orden: "7KQ2M9XA", persona: ANA, desde: 0, cerrada: false, mirando: false };
    const HORA = 60 * 60_000;
    expect([m.hayQueContarlo(lugar("0"), marca, HORA - 1), m.hayQueContarlo(lugar("0"), marca, HORA + 1), m.hayQueContarlo(lugar("0"), { ...marca, cerrada: true }, 1)]).toEqual([true, false, false]);
    expect([m.hayQueContarlo(lugar("2"), { ...marca, cerrada: true, vio: "0" }, 5 * HORA), m.hayQueContarlo(lugar("2"), { ...marca, cerrada: true, vio: "2" }, 5 * HORA)]).toEqual([true, false]);
    expect([m.hayQueContarlo(ajena, { ...marca, cerrada: true, vio: "0" }, 5 * HORA), m.hayQueContarlo(ajena, { ...marca, cerrada: true, vio: "USDT|Base" }, 5 * HORA)]).toEqual([true, false]);
  });

  it("en el momento del sorteo un toque no abre nada, tampoco si empezó mientras se preguntaba", async () => {
    await cargar();
    h.momento = true;
    expect(await m.comprarUnPack()).toBe(false);
    h.momento = false;
    const p = m.comprarUnPack();
    h.momento = true;
    expect([await p, hoja()]).toEqual([false, null]);
  });

  it("un cupón sigue por el camino de siempre, y pagar con dólares por el suyo", async () => {
    h.dolares = true;
    await cargar();
    const cupon = m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("cupon");
    expect(await cupon).toBeNull();
    const dolares = m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("otra-forma");
    tocar("pagar-dolares");
    expect([await dolares, h.compradas]).toEqual([true, 1]);
  });
});

describe("si se corta", () => {
  const empezar = async (): Promise<void> => {
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("pagar-qr");
    await hasta(() => listoParaTocar("ver-qr"));
    tocar("ver-qr");
    await hasta(() => fase() === "qr");
  };

  it.each([
    ["con el QR a la vista", () => conQr(), "qr"],
    ["con el pago visto", () => de("visto"), "visto"],
    ["con el QR recién vencido", () => de("vencida"), "vencida"],
    ["con los eventos ya dados", () => listo(), "listo"],
    ["para mirar a mano", () => de("mirando"), "mirando"],
    ["con la plata adentro y sin confirmar", () => porFirmarDePrueba([celu], { estado: "toque" }), "toque"],
    ["con menos de lo que vale", () => ({ estado: "menos", usd: "2", ...DE }) as CompraViva, "menos"],
  ] as const)("recarga %s: se abre sola donde está, sin empezar otra", async (_n, compra, cual) => {
    await empezar();
    dice(compra());
    await cargar();
    await hasta(() => fase() === cual);
    expect(h.empezadas).toBe(1);
  });

  it("la cerró con el QR: no le salta encima, se ofrece en Tu cuenta, y cuando paga aparece sola", async () => {
    await empezar();
    cerrar();
    await pasar(20_000);
    expect([hoja(), marca()?.cerrada, await m.botonDeTuCuenta()]).toEqual([null, true, "Ver mi compra"]);
    dice(listo());
    await hasta(() => fase() === "listo");
    expect([marca(), h.teclas]).toEqual([null, ["releer"]]);
  });

  it("vuelve otro día desde otro aparato: su compra está en Sumar eventos", async () => {
    await cargar();
    dice(de("visto"));
    await pasar(5_000);
    expect(hoja()).toBeNull();
    void m.comprarUnPack();
    await hasta(() => fase() === "visto");
    expect(h.empezadas).toBe(0);
  });

  it("aunque la venta se haya cerrado, quien ya pagó ve su compra", async () => {
    await empezar();
    h.oferta = { ok: true, datos: CERRADA };
    dice(de("visto"));
    await cargar();
    await hasta(() => fase() === "visto");
  });

  it("el precio que miró y no confirmó no es una compra: no aparece en ningún lado", async () => {
    await cargar();
    dice(porFirmarDePrueba([celu]));
    expect(await m.botonDeTuCuenta()).toBe("Sumar eventos");
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
  });

  it("la que pagó de otra forma se olvida: no queda preguntando por ella", async () => {
    await empezar();
    cerrar();
    dice("ninguna");
    await hasta(() => marca() === null);
    const antes = h.preguntas;
    await pasar(40_000);
    expect(h.preguntas).toBe(antes);
  });

  it("dos pestañas: la que se queda atrás no la cuenta otra vez", async () => {
    await empezar();
    cerrar();
    await hasta(() => marca()?.cerrada === true);
    localStorage.removeItem("tinkazo.packs.compra");
    dice(listo());
    await pasar(30_000);
    expect(hoja()).toBeNull();
  });

  it("con otra persona adentro no se muestra, y la marca queda para quien es", async () => {
    await empezar();
    h.persona = `tk:${"b".repeat(64)}`;
    dice(listo());
    await cargar();
    await pasar(5_000);
    expect([hoja(), marca()?.orden]).toEqual([null, DE.orden]);
  });

  it("lo que ya se vio una vez no vuelve a salir", async () => {
    await empezar();
    dice(listo());
    await hasta(() => fase() === "listo");
    cerrar();
    await cargar();
    await pasar(5_000);
    expect([hoja(), await m.botonDeTuCuenta()]).toEqual([null, "Sumar eventos"]);
  });
});

describe("el pago que llega en otro momento", () => {
  const pagado = async (): Promise<void> => {
    await cargar();
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
    tocar("pagar-qr");
    await hasta(() => listoParaTocar("ver-qr"));
    tocar("ver-qr");
    await hasta(() => fase() === "qr");
  };

  it("con un sorteo en marcha o la sala mirando, espera callado hasta que termina", async () => {
    await pagado();
    h.momento = h.sala = true;
    document.dispatchEvent(new Event("tinkazo:momento"));
    dice(listo());
    await pasar(20_000);
    expect([hoja(), h.teclas]).toEqual([null, []]);
    h.momento = false;
    await pasar(5_000);
    expect(hoja()).toBeNull();
    h.sala = false;
    await hasta(() => fase() === "listo");
  });

  it("mientras escribe su lista o con otra ventana abierta, tampoco", async () => {
    await pagado();
    cerrar();
    const ta = document.querySelector<HTMLTextAreaElement>("#ta");
    ta?.focus();
    dice(listo());
    await pasar(20_000);
    expect(hoja()).toBeNull();
    ta?.blur();
    const otra = document.createElement("div");
    otra.className = "modal-back";
    document.body.append(otra);
    await pasar(5_000);
    expect(hoja()).toBeNull();
    otra.remove();
    await hasta(() => fase() === "listo");
  });
});
