// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  propia: true,
  ofertas: 0,
  frena: null as Promise<void> | null,
  oferta: null as unknown,
  compra: null as unknown,
  empezadas: 0,
  preguntas: 0,
  preparadas: [] as string[],
  conQue: [] as unknown[],
  frenaEstado: null as Promise<void> | null,
  dolaresMudos: false,
  sinHuella: false,
  aparatos: [] as Array<{ para?: { titulo: string; linea: string }; alQuedarListo?: () => void }>,
  cuenta: null as unknown,
  momento: false,
  sala: false,
  stand: false,
  deSiempre: 0,
  salio: false,
  dolares: false,
  compradas: 0,
  reabrir: false,
  teclas: [] as string[],
  quedan: 0 as number | null,
  /** La próxima vez que se mire dos veces en el mismo instante, la segunda ya tiene una lista. */
  instante: false,
  mirada: 0,
  armando(): boolean {
    const ta = document.querySelector<HTMLTextAreaElement>("#ta");
    const otra = h.mirada === Date.now();
    h.mirada = Date.now();
    if (ta && otra && h.instante) {
      h.instante = false;
      ta.value = "Ana";
    }
    return ta?.value.trim() !== "" || document.activeElement === ta;
  },
}));
vi.mock("../stellar/patrocinio-config", () => ({ configDelPortero: () => ({ url: "https://portero.example.org" }) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => h.momento }));
vi.mock("../ingreso/tecla", () => ({ AVISO_MOMENTO: "tinkazo:momento", enElMomento: () => h.momento, hacerDeLaTecla: (q: string) => void h.teclas.push(q), loQueLeQueda: () => h.quedan, seEstaArmandoLaLista: () => h.armando() }));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => h.stand }));
vi.mock("../ui/cuenta-lista-flujo", () => ({ abrirSumarSorteos: async () => (h.deSiempre++, true) }));
vi.mock("../ui/cuenta-tapada", () => ({ tocaronLaCuentaQueSalio: () => h.salio }));
vi.mock("../ui/tapa-la-sala", () => ({ laSalaMira: () => h.sala }));
vi.mock("../ui/wallet-ui", () => ({ trasLaRetoma: async () => undefined }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({}) }));
vi.mock("../ui/llave-sello", () => ({ accionesSinLista: () => ({}), laLlave: () => ({ abrirAparato: (a: (typeof h.aparatos)[number]) => void h.aparatos.push(a) }) }));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: async () => ({ enApp: false, puedeSellar: true, tipo: "compu" }), olvidarElAparato: () => undefined, tipoDeAparato: () => "compu" }));
vi.mock("./con-mis-dolares", () => ({ seAtiendeConDolares: () => (h.dolaresMudos ? new Promise(() => undefined) : Promise.resolve(h.dolares)), comprarConDolares: async (_p: unknown, _q: unknown, _l: unknown, reabrir: () => void) => (h.compradas++, h.reabrir && reabrir(), !h.reabrir) }));
vi.mock("./quien", () => ({
  quienCompra: () => {
    const persona = h.persona;
    return persona === null ? null : { persona, correo: "ana@example.org", propia: h.propia, sigue: () => h.persona === persona, token: async () => "t", olvidar: async () => undefined, huellas: async () => ({ rpId: "localhost", mias: [celu.credencial] }) };
  },
}));
vi.mock("./servicio", () => ({
  servicioDePacks: (): ServicioDePacks => ({
    oferta: async () => {
      h.ofertas++;
      await h.frena;
      return h.oferta as DelServicio<OfertaDePacks>;
    },
    preparar: async (_t, producto, o = {}) => {
      h.preparadas.push(producto);
      h.conQue.push(o.con);
      return h.sinHuella ? { ok: false, motivo: "sin-huella" } : { ok: true, datos: porFirmarDePrueba([celu], { producto, ...(o.con === "saldo" ? { conSaldo: true, tiene: 6_000_000 } : {}) }) };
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
      await h.frenaEstado;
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
  await Promise.all([import("./ventana"), import("./cargando")]);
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
  Object.assign(h, { persona: ANA, propia: true, ofertas: 0, frena: null, oferta: { ok: true, datos: ABIERTA }, empezadas: 0, preguntas: 0, preparadas: [], conQue: [], frenaEstado: null, dolaresMudos: false, sinHuella: false, aparatos: [], cuenta: { ok: true, datos: { hay: false, saldo: 0, usd: "0", alcanza: [], espera: null, salida: null } }, momento: false, sala: false, stand: false, deSiempre: 0, salio: false, dolares: false, compradas: 0, reabrir: false, teclas: [], quedan: 0, instante: false, mirada: 0 });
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

  it("si recién se levantaba y dijo que estaba cerrado, el toque que sigue pregunta otra vez", async () => {
    await cargar();
    h.oferta = { ok: true, datos: { ...CERRADA, qr: { abierto: false, motivo: "proveedor" } } };
    expect(await m.comprarUnPack()).toBeNull();
    h.oferta = { ok: true, datos: ABIERTA };
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
  });

  it("si hoy no se le vende, los toques que siguen abren lo de siempre en el acto, y al rato pregunta otra vez", async () => {
    await cargar();
    h.oferta = { ok: true, datos: CERRADA };
    expect(await m.comprarUnPack()).toBeNull();
    const antes = [h.ofertas, h.preguntas];
    h.frena = new Promise(() => undefined);
    expect(await m.comprarUnPack()).toBeNull();
    expect([h.ofertas, h.preguntas]).toEqual(antes);
    h.frena = null;
    h.oferta = { ok: true, datos: ABIERTA };
    await pasar(31_000);
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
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
    h.cuenta = { ok: true, datos: { hay: true, saldo: 4_080_000, usd: "4.08", alcanza: ["eventos10"], espera: null, salida: null } };
    const linea = await m.loQueQuedoEnTuCuenta((f) => f());
    expect(linea?.textContent?.replace(/\u00a0/g, " ")).toBe("Te quedaron US$ 4,08 de un pagoUsarlosMandarlos");
    linea?.querySelector<HTMLButtonElement>('[data-accion="usarlos"]')?.click();
    await hasta(() => fase() === "tiene");
  });

  it("lo que se está mandando se ve en Tu cuenta aunque no le quede nada, y una vez, que ya llegó", async () => {
    await cargar();
    const linea = async () => (await m.loQueQuedoEnTuCuenta((f) => f()))?.textContent ?? null;
    const va = (estado: string) => void (h.cuenta = { ok: true, datos: { hay: false, saldo: 0, usd: "0", alcanza: [], espera: null, salida: { id: "S1", estado, destino: `0x${"ab".repeat(20)}`, monto: 1 } } });
    // Uno de hace mucho no se cuenta.
    va("listo");
    expect(await linea()).toBeNull();
    va("cobrando");
    expect(await linea()).toBe("Los estamos mandando a 0xabab...abab. Tarda menos de un minuto.");
    va("listo");
    expect([await linea(), await linea()]).toEqual(["Listo. Ya están en 0xabab...abab.", null]);
  });

  it("el cupón adentro de una compra que se abrió desde Tu cuenta lleva a lo de siempre", async () => {
    await cargar();
    dice(porFirmarDePrueba([celu], { estado: "toque" }));
    h.cuenta = { ok: true, datos: { hay: true, saldo: 4_080_000, usd: "4.08", alcanza: [], espera: "eventos10", salida: null } };
    (await m.loQueQuedoEnTuCuenta((f) => f()))?.querySelector<HTMLButtonElement>('[data-accion="usarlos"]')?.click();
    await hasta(() => fase() === "toque");
    tocar("cupon");
    await hasta(() => h.teclas.includes("abrir-sumar"));
    // Y lo de siempre pasa de largo: no pregunta por los packs otra vez.
    expect(await m.comprarUnPack()).toBeNull();
  });

  it("Usarlos paga con lo que tiene aunque el QR esté cerrado, o el servicio no conteste qué vende", async () => {
    h.cuenta = { ok: true, datos: { hay: true, saldo: 6_000_000, usd: "6", alcanza: ["eventos10"], espera: null, salida: null } };
    for (const oferta of [{ ok: true, datos: CERRADA }, { ok: false, motivo: "sin-red" }]) {
      await cargar();
      h.oferta = oferta;
      // Ya se sabía que hoy no se vende: tampoco lo frena.
      expect(await m.comprarUnPack()).toBeNull();
      h.preparadas.length = h.conQue.length = 0;
      (await m.loQueQuedoEnTuCuenta((f) => f()))?.querySelector<HTMLButtonElement>('[data-accion="usarlos"]')?.click();
      await hasta(() => listoParaTocar("usarlos"));
      expect([fase(), h.preparadas, h.conQue, h.teclas]).toEqual(["tiene", ["eventos10"], ["saldo"], []]);
      cerrar();
    }
  });

  it("si el estado de la compra tarda más que lo demás, se lo espera: no se ofrece pagar otra vez", async () => {
    await cargar();
    let contesta = (): void => undefined;
    h.frenaEstado = new Promise((r) => (contesta = r));
    dice(de("visto"));
    void m.comprarUnPack();
    await pasar(6_000);
    expect([hoja(), document.querySelector('[data-hoja="packs-cargando"]') !== null]).toEqual([null, true]);
    contesta();
    await hasta(() => fase() === "visto");
  });

  it("si no se pudo saber, lo dice y prueba de nuevo con un toque. Con el servicio caído entero y nada anotado, lo de siempre", async () => {
    await cargar();
    h.compra = { ok: false, motivo: "sin-red" };
    void m.comprarUnPack();
    await hasta(() => fase() === "sin-ver");
    expect(hoja()?.querySelector(".packs-pack, [data-accion='pagar-qr']")).toBeNull();
    dice(de("visto"));
    tocar("probar");
    await hasta(() => fase() === "visto");
    cerrar();
    // Con una compra anotada acá, tampoco con todo caído se abre lo de siempre.
    await cargar();
    h.compra = h.oferta = { ok: false, motivo: "sin-red" };
    void m.comprarUnPack();
    await hasta(() => fase() === "sin-ver");
    cerrar();
    localStorage.clear();
    await cargar();
    expect(await m.comprarUnPack()).toBeNull();
  });

  it("con el servicio caído se espera una sola vez: los toques que siguen abren lo de siempre en el acto", async () => {
    await cargar();
    h.frena = h.frenaEstado = new Promise(() => undefined);
    let fin: unknown = "espera";
    void m.comprarUnPack().then((x) => (fin = x));
    await pasar(4_500);
    expect(fin).toBeNull();
    const antes = h.ofertas;
    expect([await m.comprarUnPack(), h.ofertas]).toEqual([null, antes]);
  });

  it("los dólares que no contestan no esconden los packs", async () => {
    await cargar();
    h.dolaresMudos = true;
    void m.comprarUnPack();
    await hasta(() => fase() === "elegir");
  });

  it("quien entra desde un aparato sin preparar lee cuántos sorteos de sus packs lo esperan", async () => {
    await cargar();
    expect(await m.loQueLoEspera()).toBeNull();
    h.oferta = { ok: true, datos: leerOfertaDePacks({ packs: [PACK], qr: { abierto: false, motivo: "apagado" }, tuyos: [{ eventos: 10, sorteos: 38, vence: null }, { eventos: 2, sorteos: 2, vence: null }] }) };
    expect(await m.loQueLoEspera()).toEqual({ titulo: "Tenés 40 sorteos esperándote", linea: "Prepará esta compu y usalos desde acá. Es una sola vez." });
    h.frena = new Promise(() => undefined);
    let fin: unknown = "espera";
    void m.loQueLoEspera().then((x) => (fin = x));
    await pasar(2_500);
    expect(fin).toBeNull();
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

  it("si el servicio tarda, se ve que está esperando. Si la cierra, no se abre nada más", async () => {
    await cargar();
    const cargando = () => document.querySelector<HTMLElement>('[data-hoja="packs-cargando"]');
    let sigue = (): void => undefined;
    h.frena = new Promise((r) => (sigue = r));
    const una = m.comprarUnPack();
    await hasta(() => cargando() !== null);
    expect(cargando()?.textContent).toContain("Un momento.");
    sigue();
    await hasta(() => fase() === "elegir");
    expect(cargando()).toBeNull();
    cerrar();
    await una;
    await cargar();
    h.frena = new Promise((r) => (sigue = r));
    const otra = m.comprarUnPack();
    await hasta(() => cargando() !== null);
    cargando()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    sigue();
    await pasar(300);
    expect([await otra, hoja()]).toEqual([false, null]);
  });

  it("si la cierra y toca otra vez antes de que contesten, ese toque es nuevo: se ve que espera, y abre", async () => {
    await cargar();
    const cargando = () => document.querySelector<HTMLElement>('[data-hoja="packs-cargando"]');
    let sigue = (): void => undefined;
    h.frena = new Promise((r) => (sigue = r));
    const una = m.comprarUnPack();
    await hasta(() => cargando() !== null);
    cargando()?.querySelector<HTMLButtonElement>(".acct-x")?.click();
    void m.comprarUnPack();
    await hasta(() => cargando() !== null);
    sigue();
    await hasta(() => fase() === "elegir");
    expect([await una, document.querySelectorAll(".modal-back").length]).toEqual([false, 1]);
  });

  it("si por el camino de siempre se pueden pedir eventos y no le queda ninguno, el botón lo dice", async () => {
    const boton = async () => {
      await cargar();
      void m.comprarUnPack();
      await hasta(() => fase() === "elegir");
      return hoja()?.querySelector('[data-accion="cupon"]')?.textContent;
    };
    expect(await boton()).toBe("Tengo un cupón");
    vi.stubEnv("VITE_PEDIR_EVENTOS", "1");
    expect(await boton()).toBe("Pedir eventos o usar un cupón");
    h.quedan = 3;
    expect(await boton()).toBe("Tengo un cupón");
  });

  it("si no contesta, a los pocos segundos sigue como siempre, y lo que esperaba se va", async () => {
    await cargar();
    h.frena = new Promise(() => undefined);
    let fin: unknown = "espera";
    void m.comprarUnPack().then((x) => (fin = x));
    await pasar(4_500);
    expect([fin, document.querySelector(".modal-back")]).toEqual([null, null]);
  });

  it("con la cuenta de siempre ni pregunta, tampoco con los dólares prendidos: un pack se gasta solo con la huella", async () => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
    h.propia = false;
    await cargar();
    expect([await m.comprarUnPack(), await m.botonDeTuCuenta(), h.ofertas, h.preguntas]).toEqual([null, null, 0, 0]);
  });

  it("por un enlace, si en el medio cambió la lista o se abrió otra ventana, no se abre nada ni se ve que carga", async () => {
    await cargar();
    let sigue = (): void => undefined;
    h.frena = new Promise((r) => (sigue = r));
    let vale = true;
    const p = m.comprarUnPack(undefined, () => vale);
    await pasar(1_000);
    expect(document.querySelector(".modal-back")).toBeNull();
    vale = false;
    sigue();
    await pasar(300);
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

  it("volvió con menos de lo que vale, o con uno que mira una persona: puede elegir otro pack", async () => {
    for (const c of [{ estado: "menos", usd: "2", ...DE } as CompraViva, de("mirando")]) {
      localStorage.clear();
      dice("ninguna");
      await empezar();
      dice(c);
      await cargar();
      await hasta(() => fase() === c.estado);
      tocar("otro-pack");
      await hasta(() => fase() === "elegir");
      // Lo que la compra siga diciendo de fondo no le cambia la pantalla, y el pack que toca se compra.
      await pasar(40_000);
      expect(fase()).toBe("elegir");
      h.preparadas.length = 0;
      tocar("pagar-qr");
      await hasta(() => fase() === "confirmar");
      expect(h.preparadas).toEqual(["eventos10"]);
      cerrar();
    }
  });

  it("su pago volvió al banco: se le cuenta una vez aunque haya cerrado la ventana, y no más", async () => {
    await empezar();
    dice(de("visto"));
    await hasta(() => fase() === "visto");
    cerrar();
    dice({ estado: "vencida", devuelta: true, ...DE });
    await cargar();
    await hasta(() => fase() === "devuelta");
    cerrar();
    await cargar();
    await pasar(5_000);
    expect(hoja()).toBeNull();
  });

  it("cerró esperando su QR y el precio se movió: se le dice que falta otro toque, una sola vez", async () => {
    await empezar();
    dice({ estado: "preparando", tarda: true, fila: false, reintentarEn: 0, ...DE });
    await pasar(6_000);
    cerrar();
    await pasar(1_000);
    dice(porFirmarDePrueba([celu], { otraVez: true }));
    await hasta(() => fase() === "confirmar");
    expect(texto()).toContain("El dólar se movió un poco. Tocá otra vez.");
    cerrar();
    await pasar(1_000);
    await cargar();
    await pasar(20_000);
    expect(hoja()).toBeNull();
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

  it("la que se cerró en otro aparato se deja de seguir", async () => {
    await empezar();
    cerrar();
    dice("ninguna");
    await hasta(() => marca() === null);
    const antes = h.preguntas;
    await pasar(60_000);
    expect(h.preguntas).toBe(antes);
  });

  it("pagó sobre la hora y cerró: cuando llega la plata, se le dice que falta un toque", async () => {
    await empezar();
    dice({ ...de("vencida"), falta: true } as CompraViva);
    await hasta(() => fase() === "vencida");
    cerrar();
    await pasar(40_000);
    expect(hoja()).toBeNull();
    dice(porFirmarDePrueba([celu], { estado: "toque" }));
    await hasta(() => fase() === "toque");
  });

  it("cerró viendo que lo estaban mirando, y después llegó la plata: se le cuenta que falta un toque", async () => {
    await empezar();
    dice(de("mirando"));
    await hasta(() => fase() === "mirando");
    cerrar();
    await pasar(70_000);
    expect(hoja()).toBeNull();
    dice(porFirmarDePrueba([celu], { estado: "toque" }));
    // Lo que mira una persona se pregunta una vez por minuto.
    await pasar(40_000);
    await hasta(() => fase() === "toque");
    cerrar();
    await pasar(70_000);
    expect(hoja()).toBeNull();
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

  it("en el stand, delante de la gente, no se abre. Al salir, sí", async () => {
    await pagado();
    cerrar();
    h.stand = true;
    dice(listo());
    await pasar(20_000);
    expect(hoja()).toBeNull();
    h.stand = false;
    await hasta(() => fase() === "listo");
  });

  it("con la lista ya armada no se le abre encima, aunque no esté escribiendo. La tecla sí se entera", async () => {
    await pagado();
    cerrar();
    const ta = document.querySelector<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement;
    ta.value = "Ana, Beto";
    dice(listo());
    await pasar(20_000);
    expect([hoja(), h.teclas]).toEqual([null, ["releer"]]);
    ta.value = "";
    await hasta(() => fase() === "listo");
  });

  it("si justo cuando iba a abrirse se puso con otra cosa, espera y sale después", async () => {
    await pagado();
    cerrar();
    const ta = document.querySelector<HTMLTextAreaElement>("#ta") as HTMLTextAreaElement;
    dice(de("mirando"));
    h.instante = true;
    await pasar(15_000);
    expect([h.instante, ta.value, hoja()]).toEqual([false, "Ana", null]);
    ta.value = "";
    await hasta(() => fase() === "mirando");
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
