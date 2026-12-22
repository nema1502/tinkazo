// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./qr", () => ({ pintarQr: vi.fn(async () => true) }));

import { setLang, t } from "../i18n";
import type { CanjeDeCupon, ErrorDeAlta, EstadoDeAlta, OrdenAbierta, OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import { memoIdDe } from "../stellar/alta-api";
import type { Oferta } from "../stellar/alta-oferta";
import { enlaceDePagoDePrueba } from "./ayuda-de-pruebas-pago";
import type { EstadoOficial } from "../stellar/wallet-pollar";
import { type AccesoDelPaso, type CuentaDelPaso, GUARDA_DE_TOQUE_MS, abrirCuentaLista, aceptarClicsDePrueba } from "./cuenta-lista";
import { CADA_MS, DURANTE_MS } from "./pago-sondeo";

/**
 * «Dejá tu cuenta lista» con la compra del primer paquete, en pantalla (jsdom, con un servidor y una cuenta de mentira:
 * sin red). Cada estado del pago con su texto y su única principal: el paquete, los datos para pagar, «Ya pagué» que mira
 * solo cada 10 segundos durante 5 minutos, llegó, llegó de menos, venció, tarda, sin conexión y la venta en pausa. Nunca
 * se activa solo: «Activar mi cuenta» aparece con el acceso que da el servidor y espera el toque de la persona.
 */

type Est = EstadoOficial;
const NUEVA: Est = { activacion: "falta", proteccion: "falta", correoConfirmado: false, tieneLlaves: false, unicoNavegador: true, correoDeLaCuenta: null };
const ID = "ABCD2345";
const DESTINO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const AHORA = Date.UTC(2026, 10, 16, 15, 0);
const orden = (id = ID, vence = AHORA + 72 * 3_600_000): OrdenDePago => ({
  id,
  producto: "alta",
  usdc: "3",
  sorteos: 3,
  destino: DESTINO,
  nota: `tk:o:${id}`,
  memoId: memoIdDe(id) as string,
  enlace: enlaceDePagoDePrueba({ destino: DESTINO, usdc: "3", nota: `tk:o:${id}` }),
  vence,
});
const A_LA_VENTA: Oferta = { alta: { id: "alta", usdc: "3", sorteos: 3, dias: 90 }, paquetes: [] };

const ok = <T>(datos: T): ResultadoDeAlta<T> => ({ ok: true, datos });
const err = (clave: string, motivo: string, estado: number): ErrorDeAlta => ({ ok: false, clave, vars: {}, motivo, estado });
const NO_LLEGO = ok<PagoDeOrden>({ pagada: false, recibido: "0", total: "3", minimo: "2.85" });
const LLEGO = ok<PagoDeOrden>({ pagada: true, sorteos: { quedan: 3, proximoVence: null }, sigue: "activar" });

function servidorFalso(o: { compra?: boolean; oferta?: Oferta; abierta?: OrdenAbierta | null } = {}) {
  const s = { acceso: "ninguno" as EstadoDeAlta["acceso"], abierta: o.abierta ?? null, pagos: [] as ResultadoDeAlta<PagoDeOrden>[], ordenes: [] as ResultadoDeAlta<OrdenDePago>[] };
  const estadoDe = (): EstadoDeAlta => ({ acceso: s.acceso, cuenta: "GAAA", abierta: false, pedido: null, sorteos: { quedan: s.acceso === "ninguno" ? 0 : 3, proximoVence: null }, orden: s.acceso === "ninguno" ? s.abierta : null, fondeo: "inmediato" });
  const estado = vi.fn(async (): Promise<ResultadoDeAlta<EstadoDeAlta>> => ok(estadoDe()));
  const pago = vi.fn(async (): Promise<ResultadoDeAlta<PagoDeOrden>> => {
    const r = s.pagos.length > 1 ? (s.pagos.shift() as ResultadoDeAlta<PagoDeOrden>) : (s.pagos[0] ?? NO_LLEGO);
    // Como el servidor: una orden pagada da el acceso, y el estado ya lo cuenta.
    if (r.ok && r.datos.pagada) s.acceso = "pago";
    return r;
  });
  const pedirOrden = vi.fn(async (_producto: string): Promise<ResultadoDeAlta<OrdenDePago>> => (s.ordenes.length > 1 ? (s.ordenes.shift() as ResultadoDeAlta<OrdenDePago>) : (s.ordenes[0] ?? ok(orden()))));
  const oferta = vi.fn(async (): Promise<Oferta> => o.oferta ?? A_LA_VENTA);
  const base = {
    estado,
    canjear: vi.fn(async (): Promise<ResultadoDeAlta<CanjeDeCupon>> => err("altaErrServicio", "sin-red", 0)),
    cuponGuardado: vi.fn(() => null),
    guardarCupon: vi.fn(),
    olvidarCupon: vi.fn(),
    refrescarCupo: vi.fn(),
    cuenta: vi.fn(() => "GAAA"),
  };
  const acceso: AccesoDelPaso = o.compra === false ? base : { ...base, oferta, orden: pedirOrden, pago };
  return { s, acceso, estado, pago, pedirOrden, oferta };
}

function cuentaFalsa() {
  const estado = { est: { ...NUEVA } as Est };
  const cuenta = {
    estadoOficial: vi.fn(async () => ({ ...estado.est })),
    activarCuenta: vi.fn(async () => {
      estado.est = { ...estado.est, activacion: "lista" };
      return "activada" as const;
    }),
    alCambiarLaCuenta: () => () => undefined,
    sesionViva: () => true,
    confirmarAparatoConDesbloqueo: vi.fn(async () => true),
    mandarCodigoParaEsteAparato: vi.fn(async () => undefined),
    confirmarCodigoParaEsteAparato: vi.fn(async () => true),
    protegerConPasskey: vi.fn(async () => true),
    mandarCodigoDeProteccion: vi.fn(async () => undefined),
    confirmarCodigoDeProteccion: vi.fn(async () => true),
  } satisfies CuentaDelPaso;
  return { cuenta, estado };
}

const raiz = (): HTMLElement | null => document.querySelector(".cuenta-lista");
const principal = (): HTMLButtonElement => raiz()?.querySelector(".cl-principal") as HTMLButtonElement;
const visibles = (): HTMLButtonElement[] => [...(raiz()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.closest("[hidden]"));
const boton = (accion: string): HTMLButtonElement | undefined => visibles().find((b) => b.dataset.accion === accion && !b.classList.contains("cl-principal"));
const textoDe = (): string => raiz()?.textContent ?? "";
const alerta = (): string => raiz()?.querySelector('[role="alert"]')?.textContent ?? "";
const panel = (): HTMLElement | null => raiz()?.querySelector('[data-pago="panel"]') ?? null;
const pasa = (ms = GUARDA_DE_TOQUE_MS + 50): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
const tocar = async (b: HTMLElement | undefined | null): Promise<void> => {
  expect(b, "el botón está a la vista").toBeTruthy();
  (b as HTMLElement).click();
  await pasa();
};

async function abrir(srv: ReturnType<typeof servidorFalso>, extra: Partial<Parameters<typeof abrirCuentaLista>[2]> = {}) {
  const cf = cuentaFalsa();
  const salidas = { cerrarSesion: vi.fn(async () => undefined), pasarAPrueba: vi.fn(), puedePasarAPrueba: vi.fn(() => true), entrarDeNuevo: vi.fn() };
  void abrirCuentaLista(cf.cuenta, salidas, { para: "entrada", correo: "ana@gmail.com", celular: true, inicial: cf.estado.est, acceso: srv.acceso, ...extra });
  await pasa();
  return { cf };
}

/** Hasta los datos para pagar: el paquete y nada más. */
async function hastaPagar(srv: ReturnType<typeof servidorFalso>) {
  const r = await abrir(srv);
  await tocar(principal());
  return r;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  setLang("es");
  aceptarClicsDePrueba(true);
  document.body.innerHTML = `<main id="pagina"></main>`;
});

afterEach(async () => {
  if (raiz()) {
    visibles()
      .find((x) => x.textContent === t("acctSignOut"))
      ?.click();
    await vi.advanceTimersByTimeAsync(10);
  }
  aceptarClicsDePrueba(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("comprar el primer paquete", () => {
  it("con el QR para esta cuenta, Estoy en Bolivia va en el panel, antes de los datos: recuerda el medio y lleva al QR", async () => {
    const srv = servidorFalso();
    const alQr = vi.fn();
    try {
      await abrir(srv, { alQr });
      await tocar(principal());
      const cambio = panel()?.querySelector<HTMLElement>('[data-pago="cambio"]');
      expect(cambio?.textContent).toBe(t("compraEstoy"));
      expect(panel()?.firstElementChild).toBe(cambio);
      // Fuera de la hoja, con el estilo de siempre de Dejá tu cuenta lista: la forma de tono solo existe dentro de la hoja.
      expect(cambio?.className).toBe("cl-texto pago-cambio");
      expect(panel()?.querySelector<HTMLElement>('details[data-pago="detalles"] > summary')?.dataset.ico).toBeUndefined();
      await tocar(cambio);
      expect(localStorage.getItem("tinkazo:medio-de-pago")).toBe("qr");
      expect(alQr).toHaveBeenCalledTimes(1);
    } finally {
      localStorage.removeItem("tinkazo:medio-de-pago");
    }
  });

  it("con el QR para esta cuenta y una orden de 10 con 4 recibidos, el panel no ofrece Estoy en Bolivia: queda pagar lo que falta", async () => {
    const srv = servidorFalso({ oferta: { alta: { id: "alta", usdc: "10", sorteos: 3, dias: 90 }, paquetes: [] } });
    srv.s.ordenes = [ok({ ...orden(), usdc: "10", enlace: enlaceDePagoDePrueba({ destino: DESTINO, usdc: "10", nota: `tk:o:${ID}` }) })];
    srv.s.pagos = [ok({ pagada: false, recibido: "4", total: "10", minimo: "9.5" })];
    await abrir(srv, { alQr: vi.fn() });
    await tocar(principal());
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("6 USDC");
    expect(panel()?.querySelector('[data-pago="cambio"]')).toBeNull();
    expect(raiz()?.querySelectorAll(".cl-principal")).toHaveLength(1);
    expect(principal().textContent).toBe(t("pagoYaPague"));
  });

  it("sin el QR para esta cuenta, el panel no ofrece cambiar", async () => {
    const srv = servidorFalso();
    await abrir(srv);
    await tocar(principal());
    expect(panel()?.querySelector('[data-pago="cambio"]')).toBeNull();
  });

  it("sin cupón y con el paquete a la venta, el paquete es la principal con el precio del servidor, y lleva directo a los datos para pagar", async () => {
    const srv = servidorFalso();
    const { cf } = await abrir(srv);
    expect(principal().textContent).toBe("3 sorteos oficiales por 3 dólares");
    expect(boton("tengo-cupon")).toBeTruthy();
    await tocar(principal());
    // Un solo medio: ninguna pregunta antes.
    expect(visibles().some((b) => b.dataset.accion === "pago-medio")).toBe(false);
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(srv.pedirOrden).toHaveBeenCalledWith("alta");
    expect(panel()?.querySelector('[data-dato="destino"]')?.textContent).toBe(`${DESTINO.slice(0, 4)}…${DESTINO.slice(-4)}`);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("3 USDC");
    // Poco texto: a la vista, el título del paquete, una sola línea (cómo pagar) y los datos; lo demás, plegado.
    const cuerpo = raiz()?.querySelector(".cl-actual .cl-paso-cuerpo");
    expect(raiz()?.querySelector(".cl-titulo")?.textContent).toBe(t("pagoTitulo"));
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe(t("compraAppLineaCompu"));
    expect([...(cuerpo?.querySelectorAll(":scope > p, :scope > .cl-error") ?? [])].map((p) => p.textContent)).toEqual([]);
    const mas = panel()?.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]');
    expect(mas?.open).toBe(false);
    expect(mas?.textContent).toContain(t("pagoParaCuenta").replace("{correo}", "a•••@gmail.com"));
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(principal().disabled).toBe(false);
    // Una sola principal, y nada de activar.
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    expect(visibles().some((b) => b.dataset.accion === "activar")).toBe(false);
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
    // Antes de los datos, una sola pregunta por el pago de esa orden. Después nadie mira solo hasta Ya pagué.
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(srv.pago).toHaveBeenCalledWith(ID);
    await pasa(CADA_MS * 3);
    expect(srv.pago).toHaveBeenCalledTimes(1);
  });

  it("«Ya pagué» mira enseguida y después sola cada 10 segundos; apenas llega, «Recibimos tu pago.» y «Activar mi cuenta», que no se toca sola", async () => {
    const srv = servidorFalso();
    // La primera respuesta es la de antes de mostrar los datos.
    srv.s.pagos = [NO_LLEGO, NO_LLEGO, NO_LLEGO, LLEGO];
    const { cf } = await hastaPagar(srv);
    await tocar(principal());
    expect(srv.pago).toHaveBeenCalledTimes(2);
    expect(principal().textContent).toBe(t("pagoBuscando"));
    expect(principal().disabled).toBe(true);
    expect(textoDe()).toContain(t("pagoNoLlego"));
    await pasa(CADA_MS);
    expect(srv.pago).toHaveBeenCalledTimes(3);
    await pasa(CADA_MS);
    expect(srv.pago).toHaveBeenCalledTimes(4);
    expect(principal().dataset.accion).toBe("activar");
    expect(principal().textContent).toBe(t("clActivarBoton"));
    expect(textoDe()).toContain(t("pagoListo"));
    expect(raiz()?.querySelectorAll(".cl-paso")).toHaveLength(2);
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe(t("clBajada"));
    expect(panel()).toBeNull();
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
    // Llegó: no se pregunta más.
    await pasa(DURANTE_MS);
    expect(srv.pago).toHaveBeenCalledTimes(4);
  });

  it("llegó de menos: cuánto llegó de cuánto, que se completa con la misma nota, y se sigue mirando", async () => {
    const srv = servidorFalso();
    // Antes de los datos no había llegado nada: lo de menos llega después de Ya pagué.
    srv.s.pagos = [NO_LLEGO, ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await hastaPagar(srv);
    await tocar(principal());
    expect(textoDe()).toContain("Llegaron 1,50 de 3 USDC. Mandá lo que falta con la misma nota.");
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    await pasa(CADA_MS);
    expect(srv.pago).toHaveBeenCalledTimes(3);
  });

  it("a los 5 minutos: que algunas apps tardan, y «No llegó», que recién ahí dice lo de la red; «Ya pagué» vuelve a mirar", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await pasa(DURANTE_MS);
    const vecesAntes = srv.pago.mock.calls.length;
    // La de antes de mostrar los datos y las 30 de la mirada.
    expect(vecesAntes).toBe(32);
    expect(textoDe()).toContain(t("pagoTarda"));
    expect(textoDe()).not.toContain(t("pagoRedEquivocada"));
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(principal().disabled).toBe(false);
    await tocar(boton("no-llego"));
    expect(textoDe()).toContain(t("pagoRedEquivocada"));
    expect(boton("no-llego")).toBeUndefined();
    await pasa(10 * 60_000);
    expect(srv.pago).toHaveBeenCalledTimes(vecesAntes);
    await tocar(principal());
    expect(srv.pago).toHaveBeenCalledTimes(vecesAntes + 1);
  });

  it("tras «No llegó», los casos de otra moneda y de la nota llegan a Más detalles del panel, que sigue siendo uno y sigue abierto", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    const antes = panel() as HTMLElement;
    expect(antes).not.toBeNull();
    // Mientras nada cambia, a cada mirada y al pasar los 5 minutos, el panel es el mismo elemento y los dos casos no están.
    await pasa(CADA_MS * 3);
    expect(panel()).toBe(antes);
    await pasa(DURANTE_MS);
    expect(panel()).toBe(antes);
    expect(antes.textContent).not.toContain(t("pagoOtraMoneda"));
    expect(antes.textContent).not.toContain(t("pagoOtraNotaEnviada"));
    // Quien abrió Más detalles lo ve abierto después de tocar No llegó.
    (antes.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open = true;
    // Con el enlace de pago, los datos también van plegados: quien los abrió los sigue viendo abiertos.
    const datosAntes = antes.querySelector('details[data-pago="datos"]') as HTMLDetailsElement;
    expect(datosAntes).not.toBeNull();
    datosAntes.open = true;
    await tocar(boton("no-llego"));
    const despues = panel() as HTMLElement;
    expect(raiz()?.querySelectorAll('[data-pago="panel"]').length).toBe(1);
    expect(despues.textContent).toContain(t("pagoOtraMoneda"));
    expect(despues.textContent).toContain(t("pagoOtraNotaEnviada"));
    expect((despues.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement).open).toBe(true);
    expect((despues.querySelector('details[data-pago="datos"]') as HTMLDetailsElement).open).toBe(true);
    expect(despues.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    // Al tocar Ya pagué de nuevo, los casos se van y el panel se arma otra vez: sigue habiendo uno solo.
    await tocar(principal());
    expect(raiz()?.querySelectorAll('[data-pago="panel"]').length).toBe(1);
    expect(panel()?.textContent).not.toContain(t("pagoOtraMoneda"));
  });

  it("tras «No llegó» y en inglés, los dos casos salen en inglés", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await pasa(DURANTE_MS);
    await tocar(boton("no-llego"));
    setLang("en");
    await pasa();
    expect(panel()?.textContent).toContain(t("pagoOtraMoneda"));
    expect(panel()?.textContent).toContain(t("pagoOtraNotaEnviada"));
    expect(t("pagoOtraMoneda")).toMatch(/^Sent another currency/);
  });

  it("en el celular, Abrir en mi app de pagos es la principal solo mientras la del pie es Ya pagué: con Probar de nuevo, Abrir va de secundaria", async () => {
    // Un celular, como lo mira `esCelular()`.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
    try {
      const srv = servidorFalso();
      srv.s.pagos = [NO_LLEGO, err("altaErrServicio", "sin-red", 0), NO_LLEGO];
      await hastaPagar(srv);
      expect(principal().textContent).toBe(t("pagoYaPague"));
      expect(panel()?.dataset.app).toBe("principal");
      await tocar(principal());
      expect(principal().textContent).toBe(t("clProbarDeNuevo"));
      expect(panel()?.dataset.app).toBe("en-espera");
      expect(panel()?.querySelector("a[data-pago='app']")?.classList.contains("pago-app-principal")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sin conexión: el motivo y «Probar de nuevo», que vuelve a mirar", async () => {
    const srv = servidorFalso();
    srv.s.pagos = [NO_LLEGO, err("altaErrServicio", "sin-red", 0), NO_LLEGO];
    await hastaPagar(srv);
    await tocar(principal());
    expect(alerta()).toContain(t("pagoErrRed"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
    await pasa(CADA_MS * 3);
    expect(srv.pago).toHaveBeenCalledTimes(2);
    await tocar(principal());
    expect(srv.pago).toHaveBeenCalledTimes(3);
    expect(alerta()).toBe("");
  });

  it("la venta en pausa al pedir la orden: el motivo, y nada que ofrezca comprar", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [err("pagoPausado", "venta-pausada", 503)];
    await abrir(srv);
    await tocar(principal());
    // La pausa de hoy es a mano: una frase corta que no promete cuándo vuelve.
    expect(alerta()).toContain(t("pagoNoALaVenta"));
    expect(principal().dataset.accion).toBe("tengo-cupon");
    expect(visibles().some((b) => b.dataset.accion === "comprar")).toBe(false);
    expect(panel()).toBeNull();
  });

  it("la orden venció sin pagar: nada para pagar con la nota vieja, y «Pedir una nota nueva» pide otra", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [ok(orden(ID, AHORA + 60_000)), ok(orden("WXYZ2345"))];
    await hastaPagar(srv);
    expect(panel()).not.toBeNull();
    // Al vencer, sin que nadie toque nada, la nota vencida deja de mostrarse para pagar.
    await pasa(2 * 60_000);
    expect(panel()).toBeNull();
    expect(principal().dataset.accion).toBe("otra-nota");
    expect(textoDe()).toContain(t("pagoVencida").split("{fecha}")[0] as string);
    // «Ya pagué» queda de texto, por si ya pagó: mira una vez y, sin nada pagado, vuelve a ofrecer otra nota.
    await tocar(boton("ya-pague"));
    // La de antes de mostrar la orden y la de Ya pagué.
    expect(srv.pago).toHaveBeenCalledTimes(2);
    expect(principal().dataset.accion).toBe("otra-nota");
    await pasa(CADA_MS * 3);
    expect(srv.pago).toHaveBeenCalledTimes(2);
    await tocar(principal());
    expect(srv.pedirOrden).toHaveBeenCalledTimes(2);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:WXYZ2345");
  });

  it("«Volver» desde el pago vuelve a la caja de la compra y deja de mirar", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("volver-pago"));
    expect(principal().textContent).toBe("3 sorteos oficiales por 3 dólares");
    const veces = srv.pago.mock.calls.length;
    await pasa(DURANTE_MS);
    expect(srv.pago).toHaveBeenCalledTimes(veces);
  });

  it("cerrar el paso corta la mirada: ni una pregunta más", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    const veces = srv.pago.mock.calls.length;
    visibles()
      .find((x) => x.textContent === t("acctSignOut"))
      ?.click();
    await pasa(DURANTE_MS);
    expect(srv.pago).toHaveBeenCalledTimes(veces);
  });

  it("al volver con una orden abierta sin pagar, retoma los datos de esa orden y lo que ya llegó", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "1.5" } });
    srv.s.pagos = [ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await abrir(srv);
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    expect(textoDe()).toContain("Llegaron 1,50 de 3 USDC");
    expect(principal().textContent).toBe(t("pagoYaPague"));
    // Nadie mira solo hasta que la persona toque «Ya pagué».
    await pasa(DURANTE_MS);
    expect(srv.pago).toHaveBeenCalledTimes(1);
  });

  /** Nada de la orden para pagar en el paso: ni el Monto, ni un Copiar, ni el QR, ni un enlace de pago. */
  const sinDatosParaPagar = (): void => {
    expect(panel()).toBeNull();
    expect(raiz()?.querySelector('[data-dato="monto"]')).toBeNull();
    expect(raiz()?.querySelector("[data-copiar]")).toBeNull();
    expect(raiz()?.querySelector("img.pago-qr")).toBeNull();
    expect(raiz()?.querySelector("a[href^='web+stellar']")).toBeNull();
  };

  it("la orden recuperada con una parte: el primer pintado ya pide lo que falta, en el Monto, lo que copia y el enlace, sin tocar Ya pagué", async () => {
    const copiado: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (x: string) => void copiado.push(x)) } });
    const srv = servidorFalso();
    srv.s.pagos = [ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await hastaPagar(srv);
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1,50 USDC");
    expect(new URLSearchParams(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")?.split("?")[1] ?? "").get("amount")).toBe("1.5");
    (panel()?.querySelector('[data-copiar="monto"]') as HTMLButtonElement).click();
    await pasa();
    expect(copiado.at(-1)).toBe("1.5");
    expect(panel()?.textContent).not.toContain("3 USDC");
  });

  it("en inglés, la orden con una parte: el Monto con punto, y lo que copia y el enlace piden lo que falta", async () => {
    const copiado: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (x: string) => void copiado.push(x)) } });
    setLang("en");
    const srv = servidorFalso();
    srv.s.pagos = [ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await hastaPagar(srv);
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1.50 USDC");
    expect(new URLSearchParams(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")?.split("?")[1] ?? "").get("amount")).toBe("1.5");
    (panel()?.querySelector('[data-copiar="monto"]') as HTMLButtonElement).click();
    await pasa();
    expect(copiado.at(-1)).toBe("1.5");
    expect(panel()?.textContent).not.toContain("3 USDC");
  });

  it("al volver con la misma orden, lo que contesta el pago manda sobre lo que traía el estado: lo que falta, sin otra pregunta", async () => {
    // El estado trae lo que había llegado cuando se leyó, y el pago, leído después, ya ve una parte más.
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "1" } });
    srv.s.pagos = [ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await abrir(srv);
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1,50 USDC");
    expect(new URLSearchParams(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")?.split("?")[1] ?? "").get("amount")).toBe("1.5");
    // Nadie mira solo hasta que la persona toque Ya pagué.
    await pasa(DURANTE_MS);
    expect(srv.pago).toHaveBeenCalledTimes(1);
  });

  for (const [caso, lectura] of [
    ["sin conexión", err("altaErrServicio", "sin-red", 0)],
    ["con el servidor que no la encuentra", err("pagoErrOrden", "orden", 404)],
  ] as const) {
    it(`si la pregunta por la orden falla (${caso}): ningún dato para pagar, el motivo de la red, y probar de nuevo la pide otra vez`, async () => {
      const srv = servidorFalso();
      srv.s.pagos = [lectura, ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
      await hastaPagar(srv);
      sinDatosParaPagar();
      expect(alerta()).toBe(t("altaErrServicio"));
      await tocar(principal());
      expect(srv.pedirOrden).toHaveBeenCalledTimes(2);
      expect(srv.pago).toHaveBeenCalledTimes(2);
      expect(alerta()).toBe("");
      expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1,50 USDC");
    });
  }

  it("si la pregunta no contesta, el paso sigue ocupado y al tope dice lo de la red, sin ningún dato para pagar", async () => {
    const srv = servidorFalso();
    srv.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>(() => undefined));
    await hastaPagar(srv);
    sinDatosParaPagar();
    expect(principal().disabled).toBe(true);
    await pasa(60_000);
    sinDatosParaPagar();
    expect(alerta()).toBe(t("altaErrServicio"));
  });

  it("con la sesión vencida en la pregunta, como siempre: su motivo, sin datos para pagar", async () => {
    const srv = servidorFalso();
    srv.s.pagos = [err("clErrSesion", "sesion", 401)];
    await hastaPagar(srv);
    sinDatosParaPagar();
    expect(alerta()).toBe(t("clErrSesion"));
  });

  it("si la pregunta dice que ya está pagada: Recibimos tu pago y Activar, sin datos para pagar", async () => {
    const srv = servidorFalso();
    srv.s.pagos = [LLEGO];
    const { cf } = await hastaPagar(srv);
    sinDatosParaPagar();
    expect(textoDe()).toContain(t("pagoListo"));
    expect(principal().dataset.accion).toBe("activar");
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  /** Ninguna dirección del paso lleva un monto: ni un enlace ni una imagen. */
  const sinMontoEnLasDirecciones = (): void => {
    const direcciones = [...(raiz()?.querySelectorAll("[href], [src]") ?? [])].flatMap((x) => [x.getAttribute("href"), x.getAttribute("src")]).filter((x): x is string => !!x);
    for (const d of direcciones) expect(new URLSearchParams(d.split("?")[1] ?? "").get("amount"), d).toBeNull();
  };

  type CasoDelEstado = "el estado no contesta" | "el estado todavía no da el acceso";
  const CASOS_DEL_ESTADO: readonly CasoDelEstado[] = ["el estado no contesta", "el estado todavía no da el acceso"];
  /** La pregunta del pago dice pagada. Con el estado que no contesta, el servidor ya dio el acceso; con el otro, todavía no. */
  const pagadaSegun = (srv: ReturnType<typeof servidorFalso>, caso: CasoDelEstado): void => {
    if (caso === "el estado no contesta") srv.s.pagos = [LLEGO];
    else srv.pago.mockImplementationOnce(async () => LLEGO);
  };
  /**
   * La próxima lectura del acceso espera a la prueba: así se ve lo que queda mientras se lee. Devuelve cómo contestarla:
   * con la falla del servicio, o con lo que diga el estado del servidor de mentira.
   */
  const estadoQueEspera = (srv: ReturnType<typeof servidorFalso>, falla: boolean): (() => Promise<void>) => {
    const estadoDeVerdad = srv.estado.getMockImplementation() as () => Promise<ResultadoDeAlta<EstadoDeAlta>>;
    let contestar: (r: ResultadoDeAlta<EstadoDeAlta>) => void = () => undefined;
    srv.estado.mockImplementationOnce(() => new Promise<ResultadoDeAlta<EstadoDeAlta>>((res) => (contestar = res)));
    return async () => {
      contestar(falla ? err("altaErrServicio", "sin-red", 0) : await estadoDeVerdad());
      await pasa();
    };
  };
  /** Mientras se lee el acceso de una orden pagada: ocupada con Buscando tu pago, y ningún dato para pagar. */
  const buscandoSinDatos = (): void => {
    sinDatosParaPagar();
    sinMontoEnLasDirecciones();
    expect(principal().textContent).toBe(t("pagoBuscando"));
    expect(principal().disabled).toBe(true);
  };
  /**
   * Con una orden pagada y el acceso sin confirmar: el motivo y una sola principal, Probar de nuevo, sin datos para pagar.
   * Tocarla vuelve a leer el acceso, sin pedir otra orden ni preguntar el pago, y termina en el pago recibido.
   */
  async function probarDeNuevoHastaElPagoRecibido(srv: ReturnType<typeof servidorFalso>): Promise<void> {
    sinDatosParaPagar();
    sinMontoEnLasDirecciones();
    expect(alerta()).toBe(t("pagoErrRed"));
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    expect(principal().dataset.accion).toBe("leer-acceso");
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
    expect(principal().disabled).toBe(false);
    expect(visibles().some((b) => b.dataset.accion === "comprar" || b.dataset.accion === "ya-pague")).toBe(false);
    const pedidas = srv.pedirOrden.mock.calls.length;
    const preguntas = srv.pago.mock.calls.length;
    const lecturas = srv.estado.mock.calls.length;
    // El servidor ya da el acceso. Mientras se lee otra vez: ocupada con Buscando tu pago, sin datos para pagar.
    srv.s.acceso = "pago";
    const contestar = estadoQueEspera(srv, false);
    await tocar(principal());
    buscandoSinDatos();
    await contestar();
    expect(srv.estado).toHaveBeenCalledTimes(lecturas + 1);
    expect(srv.pedirOrden).toHaveBeenCalledTimes(pedidas);
    expect(srv.pago).toHaveBeenCalledTimes(preguntas);
    expect(textoDe()).toContain(t("pagoListo"));
    expect(principal().dataset.accion).toBe("activar");
    sinDatosParaPagar();
  }

  for (const caso of CASOS_DEL_ESTADO) {
    it(`si la pregunta dice que ya está pagada y ${caso}: Buscando tu pago mientras se lee, después el motivo con Probar de nuevo, y nunca datos para pagar`, async () => {
      const srv = servidorFalso();
      await abrir(srv);
      const contestar = estadoQueEspera(srv, caso === "el estado no contesta");
      pagadaSegun(srv, caso);
      await tocar(principal());
      buscandoSinDatos();
      await contestar();
      await probarDeNuevoHastaElPagoRecibido(srv);
    });
  }

  for (const oferta of ["cargada", "que no cargó"] as const) {
    for (const caso of CASOS_DEL_ESTADO) {
      it(`Ya pagué con el pago que llega, con la oferta ${oferta} y ${caso}: la orden se suelta, y Probar de nuevo lee el acceso hasta el pago recibido`, async () => {
        const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "0" } });
        if (oferta === "que no cargó") {
          srv.oferta.mockImplementation(async (): Promise<Oferta> => {
            throw new Error("sin red");
          });
        }
        await abrir(srv);
        // La orden retomada al volver, con sus datos para pagar y Ya pagué.
        expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("3 USDC");
        expect(principal().dataset.accion).toBe("ya-pague");
        const contestar = estadoQueEspera(srv, caso === "el estado no contesta");
        pagadaSegun(srv, caso);
        await tocar(principal());
        expect(srv.pago).toHaveBeenCalledTimes(2);
        buscandoSinDatos();
        await contestar();
        await probarDeNuevoHastaElPagoRecibido(srv);
      });
    }
  }

  /** El campo del cupón, a la vista. */
  const campoVisible = (): boolean => {
    const c = raiz()?.querySelector<HTMLInputElement>("#cl-cupon");
    return !!c && c.isConnected && !c.closest("[hidden]");
  };
  const escribirCupon = (valor: string): void => {
    const c = raiz()?.querySelector<HTMLInputElement>("#cl-cupon") as HTMLInputElement;
    c.value = valor;
    c.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const CUPON = "K7M29QXA4HTR";
  const CANJE_QUE_DA_ACCESO = ok<CanjeDeCupon>({ ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" });

  for (const confirma of [false, true]) {
    it(`escribiendo un cupón mientras se mira el pago, la orden pagada ${confirma ? "con el acceso" : "y el estado que no confirma"}: sale del cupón, una sola principal y termina en el pago recibido`, async () => {
      const srv = servidorFalso();
      await hastaPagar(srv);
      // Ya pagué: el pago todavía no llegó y se sigue mirando.
      await tocar(principal());
      expect(srv.pago).toHaveBeenCalledTimes(2);
      await tocar(boton("tengo-cupon"));
      expect(campoVisible()).toBe(true);
      escribirCupon("K7M2");
      // El mismo campo, para leerlo después aunque no esté a la vista.
      const campo = raiz()?.querySelector<HTMLInputElement>("#cl-cupon") as HTMLInputElement;
      const contestar = estadoQueEspera(srv, !confirma);
      srv.s.pagos = [LLEGO];
      await pasa(CADA_MS);
      expect(srv.pago).toHaveBeenCalledTimes(3);
      // Ya pagó: fuera del cupón, ocupada con Buscando tu pago y una sola principal.
      expect(campoVisible()).toBe(false);
      buscandoSinDatos();
      expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
      await contestar();
      expect(campoVisible()).toBe(false);
      if (confirma) {
        expect(textoDe()).toContain(t("pagoListo"));
        expect(principal().dataset.accion).toBe("activar");
        sinDatosParaPagar();
      } else await probarDeNuevoHastaElPagoRecibido(srv);
      expect(campoVisible()).toBe(false);
      // Lo escrito queda en el campo, y no se canjeó.
      expect(campo.value).toBe("K7M2");
      expect(srv.acceso.canjear).not.toHaveBeenCalled();
    });
  }

  it("con el cupón pedido desde afuera mientras se mira el pago, la orden pagada sale del cupón y llega al pago recibido", async () => {
    const srv = servidorFalso();
    const { cf } = await hastaPagar(srv);
    await tocar(principal());
    // Usar un cupón con el paso ya abierto: pide el campo.
    void abrirCuentaLista(cf.cuenta, { cerrarSesion: vi.fn(async () => undefined), pasarAPrueba: vi.fn(), puedePasarAPrueba: vi.fn(() => true), entrarDeNuevo: vi.fn() }, { para: "entrada", correo: "ana@gmail.com", celular: true, inicial: cf.estado.est, acceso: srv.acceso, cupon: "escribir" });
    await pasa();
    expect(campoVisible()).toBe(true);
    const contestar = estadoQueEspera(srv, false);
    srv.s.pagos = [LLEGO];
    await pasa(CADA_MS);
    expect(campoVisible()).toBe(false);
    buscandoSinDatos();
    await contestar();
    expect(textoDe()).toContain(t("pagoListo"));
    expect(principal().dataset.accion).toBe("activar");
    expect(campoVisible()).toBe(false);
  });

  it("si el cupón que se canjeaba falla mientras se lee el acceso después del pago, el campo no vuelve: sigue la caja del pago y Probar de nuevo lleva al pago recibido", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    const contestar = estadoQueEspera(srv, true);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    buscandoSinDatos();
    // El canje vuelve: ese cupón no existe. Quien ya pagó sigue en la caja del pago, sin el campo del cupón.
    canjear(err("altaErrCupon", "cupon-no-existe", 404));
    await pasa();
    expect(campoVisible()).toBe(false);
    buscandoSinDatos();
    // El cupón que no sirve se olvida igual.
    expect(srv.acceso.olvidarCupon).toHaveBeenCalledTimes(1);
    await contestar();
    await probarDeNuevoHastaElPagoRecibido(srv);
    expect(campoVisible()).toBe(false);
  });

  it("si el canje no contesta por la red mientras se lee el acceso después del pago, el cupón queda guardado", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    expect(srv.acceso.guardarCupon).toHaveBeenCalledWith(CUPON);
    estadoQueEspera(srv, true);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    canjear(err("altaErrServicio", "sin-red", 0));
    await pasa();
    expect(campoVisible()).toBe(false);
    buscandoSinDatos();
    expect(srv.acceso.olvidarCupon).not.toHaveBeenCalled();
  });

  /** Ya pagué, y mientras se mira el pago (sin que llegue), Tengo un cupón con ese código, que el canje contesta con `respuesta`. */
  async function cuponMientrasSeMiraElPago(respuesta: ResultadoDeAlta<CanjeDeCupon>) {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    expect(principal().dataset.accion).toBe("ya-pague");
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    const campo = raiz()?.querySelector<HTMLInputElement>("#cl-cupon") as HTMLInputElement;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(async () => respuesta);
    await tocar(principal());
    expect(srv.acceso.canjear).toHaveBeenCalledWith(CUPON);
    return { srv, campo };
  }

  it("con el pago que todavía no llegó, un cupón que no existe se dice como siempre: el error y el campo con lo escrito, la principal apagada", async () => {
    const { srv, campo } = await cuponMientrasSeMiraElPago(err("altaErrNoExiste", "cupon-no-existe", 404));
    expect(alerta()).toContain(t("altaErrNoExiste"));
    expect(campoVisible()).toBe(true);
    expect(campo.value.replace(/[^A-Z0-9]/gi, "").toUpperCase()).toBe(CUPON);
    expect(principal().dataset.accion).toBe("usar-cupon");
    expect(principal().disabled).toBe(true);
    expect(srv.acceso.olvidarCupon).toHaveBeenCalledTimes(1);
  });

  it("con el pago que todavía no llegó, el mismo cupón ya gastado se dice como siempre: ya se usó, con el campo", async () => {
    const { campo } = await cuponMientrasSeMiraElPago(ok<CanjeDeCupon>({ ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 0, proximoVence: null }, sigue: "lista" }));
    expect(alerta()).toContain(t("altaErrUsado"));
    expect(campoVisible()).toBe(true);
    expect(campo.value.replace(/[^A-Z0-9]/gi, "").toUpperCase()).toBe(CUPON);
    expect(principal().disabled).toBe(true);
  });

  it("el mismo cupón ya gastado, con el pago llegado mientras se canjeaba: no vuelve el campo ni se dice que ya se usó", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    estadoQueEspera(srv, true);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    canjear(ok<CanjeDeCupon>({ ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 0, proximoVence: null }, sigue: "lista" }));
    await pasa();
    expect(campoVisible()).toBe(false);
    expect(alerta()).not.toContain(t("altaErrUsado"));
    buscandoSinDatos();
    expect(srv.acceso.olvidarCupon).toHaveBeenCalledTimes(1);
  });

  it("el canje que falla después de que el acceso se confirmó por el pago: queda Recibimos tu pago con Activar, sin el campo ni error", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    // El pago llega y el estado lo confirma enseguida, con el canje todavía en camino.
    const lecturas = srv.estado.mock.calls.length;
    srv.s.pagos = [LLEGO];
    await pasa(CADA_MS);
    expect(srv.estado).toHaveBeenCalledTimes(lecturas + 1);
    // El canje contesta último: ese cupón no existe.
    canjear(err("altaErrNoExiste", "cupon-no-existe", 404));
    await pasa();
    expect(textoDe()).toContain(t("pagoListo"));
    expect(principal().dataset.accion).toBe("activar");
    expect(campoVisible()).toBe(false);
    expect(alerta()).toBe("");
    expect(srv.acceso.olvidarCupon).toHaveBeenCalledTimes(1);
  });

  /** Una lectura del acceso que espera a la prueba. */
  function lecturaQueEspera(): { promesa: Promise<ResultadoDeAlta<EstadoDeAlta>>; contestar: (r: ResultadoDeAlta<EstadoDeAlta>) => void } {
    let contestar: (r: ResultadoDeAlta<EstadoDeAlta>) => void = () => undefined;
    const promesa = new Promise<ResultadoDeAlta<EstadoDeAlta>>((res) => (contestar = res));
    return { promesa, contestar: (r) => contestar(r) };
  }
  /** Lo que diría el estado del servidor de mentira, con otro acceso o con otro cupo. */
  const estadoCon = async (srv: ReturnType<typeof servidorFalso>, cambio: Partial<EstadoDeAlta>): Promise<ResultadoDeAlta<EstadoDeAlta>> => {
    const r = await (srv.estado.getMockImplementation() as () => Promise<ResultadoDeAlta<EstadoDeAlta>>)();
    return r.ok ? ok({ ...r.datos, ...cambio }) : r;
  };
  const conCupo = (quedan: number): Partial<EstadoDeAlta> => ({ sorteos: { quedan, proximoVence: null } });
  const lineaDelCupo = (n: number): string => t("cupoOfQuedan").replace("{n}", String(n));
  /** La cuenta lista no tiene Cerrar sesión: Seguir cierra el paso, así la prueba que sigue abre el suyo. */
  const cerrarDesdeElFinal = async (): Promise<void> => {
    expect(principal().dataset.accion).toBe("seguir");
    await tocar(principal());
    expect(raiz()).toBeNull();
  };
  /** Hasta el acceso dado por un cupón, con la orden pagada todavía mirándose. Con `lista`, la cuenta ya activada y protegida. */
  async function conElCupon(srv: ReturnType<typeof servidorFalso>, lista = false): Promise<void> {
    const { cf } = await hastaPagar(srv);
    if (lista) cf.estado.est = { ...cf.estado.est, activacion: "lista", proteccion: "lista" };
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(async () => CANJE_QUE_DA_ACCESO);
    srv.s.acceso = "cupon";
    await tocar(principal());
    await pasa();
  }

  it("con el acceso dado por un cupón, si la lectura de fondo después del pago todavía no ve el acceso, la caja no cambia", async () => {
    const srv = servidorFalso();
    await conElCupon(srv);
    const accion = principal().dataset.accion;
    srv.estado.mockImplementationOnce(() => estadoCon(srv, { acceso: "ninguno" }));
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    expect(principal().dataset.accion).toBe(accion);
    expect(alerta()).toBe("");
    sinDatosParaPagar();
  });

  it("con la cuenta lista y el acceso dado por un cupón, la lectura de fondo después del pago trae el cupo nuevo", async () => {
    const srv = servidorFalso();
    await conElCupon(srv, true);
    expect(textoDe()).toContain(lineaDelCupo(3));
    // El servidor ya sumó lo pagado.
    srv.estado.mockImplementationOnce(() => estadoCon(srv, conCupo(13)));
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    expect(textoDe()).toContain(lineaDelCupo(13));
    await cerrarDesdeElFinal();
  });

  it("una lectura de fondo que vuelve después de otra más nueva no la pisa", async () => {
    const srv = servidorFalso();
    const { cf } = await hastaPagar(srv);
    cf.estado.est = { ...cf.estado.est, activacion: "lista", proteccion: "lista" };
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    // Tres lecturas del acceso que esperan: la de después del pago, la de la cadena del cupón y la de fondo.
    const despuesDelPago = lecturaQueEspera();
    const deLaCadena = lecturaQueEspera();
    const deFondo = lecturaQueEspera();
    srv.estado
      .mockImplementationOnce(() => despuesDelPago.promesa)
      .mockImplementationOnce(() => deLaCadena.promesa)
      .mockImplementationOnce(() => deFondo.promesa);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    // El cupón da el acceso: su cadena lee el estado.
    srv.s.acceso = "cupon";
    canjear(CANJE_QUE_DA_ACCESO);
    await pasa();
    // La lectura de después del pago falla: con el acceso ya dado, sale la de fondo.
    despuesDelPago.contestar(err("altaErrServicio", "sin-red", 0));
    await pasa();
    // La de la cadena, más nueva, se aplica con 3. La de fondo vuelve después, con 99, y no la pisa.
    deLaCadena.contestar(await estadoCon(srv, conCupo(3)));
    await pasa();
    expect(textoDe()).toContain(lineaDelCupo(3));
    deFondo.contestar(await estadoCon(srv, conCupo(99)));
    await pasa();
    expect(textoDe()).toContain(lineaDelCupo(3));
    expect(textoDe()).not.toContain(lineaDelCupo(99));
    expect(srv.estado).toHaveBeenCalledTimes(4);
    await cerrarDesdeElFinal();
  });

  it("con el pago por confirmar, pedir el cupón desde afuera no abre el campo: sigue Buscando tu pago y después Recibimos tu pago", async () => {
    const srv = servidorFalso();
    const { cf } = await hastaPagar(srv);
    const contestar = estadoQueEspera(srv, false);
    srv.s.pagos = [LLEGO];
    await tocar(principal());
    buscandoSinDatos();
    // Usar un cupón con el paso ya abierto, mientras se lee el acceso después del pago.
    void abrirCuentaLista(cf.cuenta, { cerrarSesion: vi.fn(async () => undefined), pasarAPrueba: vi.fn(), puedePasarAPrueba: vi.fn(() => true), entrarDeNuevo: vi.fn() }, { para: "entrada", correo: "ana@gmail.com", celular: true, inicial: cf.estado.est, acceso: srv.acceso, cupon: "escribir" });
    await pasa();
    expect(campoVisible()).toBe(false);
    buscandoSinDatos();
    await contestar();
    expect(textoDe()).toContain(t("pagoListo"));
    expect(principal().dataset.accion).toBe("activar");
    expect(campoVisible()).toBe(false);
  });

  it("con un cupón canjeándose cuando llega el pago, el acceso que da el cupón no se pisa con el error del estado", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    expect(srv.acceso.canjear).toHaveBeenCalledWith(CUPON);
    // La orden pagada llega con el cupón en camino, y la lectura del acceso de después del pago falla.
    const contestar = estadoQueEspera(srv, true);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    // El cupón da el acceso mientras se lee.
    srv.s.acceso = "cupon";
    canjear(CANJE_QUE_DA_ACCESO);
    await pasa();
    await contestar();
    expect(alerta()).not.toContain(t("pagoErrRed"));
    expect(visibles().some((b) => b.dataset.accion === "leer-acceso")).toBe(false);
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    sinDatosParaPagar();
  });

  it("con un cupón canjeándose, si primero falla el estado y después el canje da el acceso, queda el acceso del cupón sin el error del pago", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    let canjear: (r: ResultadoDeAlta<CanjeDeCupon>) => void = () => undefined;
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(() => new Promise<ResultadoDeAlta<CanjeDeCupon>>((res) => (canjear = res)));
    await tocar(principal());
    const contestar = estadoQueEspera(srv, true);
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    // Primero falla la lectura del acceso: el motivo con Probar de nuevo.
    await contestar();
    expect(alerta()).toContain(t("pagoErrRed"));
    expect(principal().dataset.accion).toBe("leer-acceso");
    // Después el cupón da el acceso.
    srv.s.acceso = "cupon";
    canjear(CANJE_QUE_DA_ACCESO);
    await pasa();
    expect(alerta()).not.toContain(t("pagoErrRed"));
    expect(visibles().some((b) => b.dataset.accion === "leer-acceso")).toBe(false);
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    sinDatosParaPagar();
  });

  it("si el cupón ya dio el acceso y después se ve la orden pagada, la caja sigue como estaba y el acceso y el cupo se leen de fondo", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(async () => CANJE_QUE_DA_ACCESO);
    srv.s.acceso = "cupon";
    await tocar(principal());
    await pasa();
    const accion = principal().dataset.accion;
    const lecturas = srv.estado.mock.calls.length;
    const cupos = vi.mocked(srv.acceso.refrescarCupo).mock.calls.length;
    const preguntas = srv.pago.mock.calls.length;
    // El pago se sigue mirando y ahora la ve pagada: con el acceso ya dado, no hay nada que confirmar.
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    expect(srv.pago).toHaveBeenCalledTimes(preguntas + 1);
    // El servidor ya sumó lo pagado: una lectura de fondo del acceso y del cupo, sin la caja ocupada.
    expect(srv.estado).toHaveBeenCalledTimes(lecturas + 1);
    expect(srv.acceso.refrescarCupo).toHaveBeenCalledTimes(cupos + 1);
    expect(principal().dataset.accion).toBe(accion);
    expect(textoDe()).not.toContain(t("pagoBuscando"));
    expect(alerta()).toBe("");
    sinDatosParaPagar();
    // Y se deja de mirar.
    await pasa(CADA_MS * 3);
    expect(srv.pago).toHaveBeenCalledTimes(preguntas + 1);
  });

  it("si el cupón ya dio el acceso y la lectura de fondo después del pago falla, no cambia nada de lo que se ve", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    await tocar(principal());
    await tocar(boton("tengo-cupon"));
    escribirCupon(CUPON);
    vi.mocked(srv.acceso.canjear).mockImplementationOnce(async () => CANJE_QUE_DA_ACCESO);
    srv.s.acceso = "cupon";
    await tocar(principal());
    await pasa();
    const accion = principal().dataset.accion;
    const lecturas = srv.estado.mock.calls.length;
    srv.estado.mockImplementationOnce(async () => err("altaErrServicio", "sin-red", 0));
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await pasa(CADA_MS);
    expect(srv.estado).toHaveBeenCalledTimes(lecturas + 1);
    expect(principal().dataset.accion).toBe(accion);
    expect(alerta()).toBe("");
    expect(visibles().some((b) => b.dataset.accion === "leer-acceso")).toBe(false);
  });

  it("Ya pagué con el pago que llega y el acceso en otra cuenta: ese motivo con su salida de siempre, sin Probar de nuevo", async () => {
    const srv = servidorFalso();
    await hastaPagar(srv);
    srv.estado.mockImplementationOnce(async () => err("altaErrCuentaDeOtro", "cuenta-de-otro", 409));
    srv.pago.mockImplementationOnce(async () => LLEGO);
    await tocar(principal());
    expect(alerta()).toContain(t("altaErrCuentaDeOtro"));
    expect(visibles().some((b) => b.dataset.accion === "leer-acceso")).toBe(false);
    expect(principal().dataset.accion).toBe("pasar-a-prueba");
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    sinDatosParaPagar();
  });

  for (const caso of ["falla", "no contesta"] as const) {
    it(`al volver, si la pregunta por el pago ${caso}, la misma orden se muestra con lo que falta según el estado, con una sola pregunta del pago`, async () => {
      // Como lo manda el servicio: la orden del estado trae lo que ya le llegó.
      const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "1.5" } });
      if (caso === "falla") srv.s.pagos = [err("altaErrServicio", "sin-red", 0), NO_LLEGO];
      else srv.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>(() => undefined));
      await abrir(srv);
      // Hasta el tope de la pregunta, y bastante más.
      await pasa(2 * 60_000);
      // Dos pedidos en esta apertura: el pago, que no contestó, y la orden. El pago no se pregunta otra vez.
      expect(srv.pago).toHaveBeenCalledTimes(1);
      expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
      expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
      expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1,50 USDC");
      expect(new URLSearchParams(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")?.split("?")[1] ?? "").get("amount")).toBe("1.5");
      expect(principal().textContent).toBe(t("pagoYaPague"));
    });
  }

  it("al volver, si la pregunta por el pago falla y el servidor da otra orden, no se muestra nada ni se pregunta por la otra", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "0" } });
    srv.s.ordenes = [ok(orden("WXYZ2345"))];
    srv.s.pagos = [err("altaErrServicio", "sin-red", 0), ok({ pagada: false, recibido: "1", total: "3", minimo: "2.85" })];
    await abrir(srv);
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(srv.pago).toHaveBeenCalledWith(ID);
    sinDatosParaPagar();
  });

  it("si el paso se cierra mientras se pregunta, lo que vuelve no pinta nada", async () => {
    const srv = servidorFalso();
    let soltar: (r: ResultadoDeAlta<PagoDeOrden>) => void = () => undefined;
    srv.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>((res) => (soltar = res)));
    await hastaPagar(srv);
    visibles()
      .find((x) => x.textContent === t("acctSignOut"))
      ?.click();
    await pasa();
    soltar(ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" }));
    await pasa();
    expect(document.querySelector('[data-pago="panel"]')).toBeNull();
  });

  it("al volver con una orden abierta, si el servidor da otra orden, se pregunta por su pago antes de mostrarla", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "0" } });
    srv.s.ordenes = [ok(orden("WXYZ2345"))];
    srv.s.pagos = [NO_LLEGO, ok({ pagada: false, recibido: "1", total: "3", minimo: "2.85" })];
    await abrir(srv);
    expect(srv.pago).toHaveBeenNthCalledWith(1, ID);
    expect(srv.pago).toHaveBeenNthCalledWith(2, "WXYZ2345");
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:WXYZ2345");
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("2 USDC");
  });

  it("al volver con un estado sin lo recibido, que el servicio no manda, y la pregunta del pago caída: no se pide nada y la caja sigue sin datos para pagar", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000 } });
    srv.s.pagos = [err("altaErrServicio", "sin-red", 0), ok({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })];
    await abrir(srv);
    expect(srv.pago).toHaveBeenCalledTimes(1);
    expect(srv.pedirOrden).not.toHaveBeenCalled();
    sinDatosParaPagar();
    expect(principal().textContent).toBe("3 sorteos oficiales por 3 dólares");
    // El reintento de la persona: el paquete pide la orden y pregunta su pago, y los datos salen con lo que falta.
    await tocar(principal());
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(srv.pago).toHaveBeenCalledTimes(2);
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("1,50 USDC");
  });

  it("sin nada a la venta, ningún botón ni texto ofrece comprar", async () => {
    const srv = servidorFalso({ oferta: { alta: null, paquetes: [] } });
    await abrir(srv);
    expect(principal().dataset.accion).toBe("tengo-cupon");
    expect(visibles().some((b) => b.dataset.accion === "comprar")).toBe(false);
    expect(textoDe()).not.toMatch(/paquete|dólares/);
  });

  it("sin la compra en el build (el acceso no trae oferta, orden ni pago), el paso de siempre", async () => {
    const srv = servidorFalso({ compra: false });
    await abrir(srv);
    expect(principal().dataset.accion).toBe("tengo-cupon");
    expect(srv.oferta).not.toHaveBeenCalled();
    expect(srv.pedirOrden).not.toHaveBeenCalled();
    expect(panel()).toBeNull();
  });
});

describe("la compra con la wifi lenta de un stand", () => {
  // Cada pedido al servidor espera el token de la sesión y después la respuesta: con un token de 7 segundos y un pedido
  // de 4, contesta a los 11. Las lecturas del servidor esperan a los dos topes de adentro (`TOPE_LECTURA_SERVIDOR_MS`).
  const LENTO_MS = 11_000;
  const tarda = <T>(r: () => Promise<T>): Promise<T> => new Promise((listo) => setTimeout(() => listo(r()), LENTO_MS));

  it("la orden que contesta a los 11 segundos llega: los datos para pagar, sin Probar de nuevo", async () => {
    const srv = servidorFalso();
    srv.pedirOrden.mockImplementation(() => tarda(async () => ok(orden())));
    await abrir(srv);
    await tocar(principal());
    await pasa(LENTO_MS);
    expect(alerta()).toBe("");
    expect(srv.pedirOrden).toHaveBeenCalledTimes(1);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    expect(principal().textContent).toBe(t("pagoYaPague"));
  });

  it("Ya pagué con el pago y el acceso que contestan a los 11 segundos: Activar mi cuenta, sin Probar de nuevo", async () => {
    const srv = servidorFalso();
    // Al mostrar la orden no había llegado nada.
    srv.s.pagos = [NO_LLEGO, LLEGO];
    const estadoRapido = srv.estado.getMockImplementation() as () => Promise<ResultadoDeAlta<EstadoDeAlta>>;
    const pagoRapido = srv.pago.getMockImplementation() as () => Promise<ResultadoDeAlta<PagoDeOrden>>;
    const { cf } = await hastaPagar(srv);
    srv.estado.mockImplementation(() => tarda(estadoRapido));
    srv.pago.mockImplementation(() => tarda(pagoRapido));
    await tocar(principal());
    await pasa(LENTO_MS);
    await pasa(LENTO_MS);
    expect(alerta()).toBe("");
    expect(principal().dataset.accion).toBe("activar");
    expect(textoDe()).toContain(t("pagoListo"));
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("al volver con una orden abierta, el pago y la orden que contestan a los 11 segundos retoman los datos y lo que ya llegó", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "1.5" } });
    srv.pago.mockImplementation(() => tarda(async () => ok<PagoDeOrden>({ pagada: false, recibido: "1.5", total: "3", minimo: "2.85" })));
    srv.pedirOrden.mockImplementation(() => tarda(async () => ok(orden())));
    await abrir(srv);
    await pasa(LENTO_MS);
    await pasa(LENTO_MS);
    expect(alerta()).toBe("");
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe(`tk:o:${ID}`);
    expect(textoDe()).toContain("Llegaron 1,50 de 3 USDC");
  });

  it("al volver con la orden ya pagada, el acceso que contesta a los 11 segundos dice Recibimos tu pago", async () => {
    const srv = servidorFalso({ abierta: { id: ID, producto: "alta", usdc: "3", nota: `tk:o:${ID}`, vence: AHORA + 3_600_000, recibido: "3" } });
    srv.s.pagos = [LLEGO];
    const estadoRapido = srv.estado.getMockImplementation() as () => Promise<ResultadoDeAlta<EstadoDeAlta>>;
    let lecturas = 0;
    // La primera lectura del acceso es la de siempre, y la de después del pago tarda.
    srv.estado.mockImplementation(() => (++lecturas === 1 ? estadoRapido() : tarda(estadoRapido)));
    await abrir(srv);
    await pasa(LENTO_MS);
    expect(srv.estado).toHaveBeenCalledTimes(2);
    expect(alerta()).toBe("");
    expect(textoDe()).toContain(t("pagoListo"));
  });
});
