// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./qr", () => ({ pintarQr: vi.fn(async () => true) }));

import { setLang, t } from "../i18n";
import type { ErrorDeAlta, OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import { memoIdDe } from "../stellar/alta-api";
import type { Oferta, ProductoALaVenta } from "../stellar/alta-oferta";
import { enlaceDePagoDePrueba } from "./ayuda-de-pruebas-pago";
import {
  type CompraDePaquetes,
  type EstadoDelPaquete,
  type FaseDelPaquete,
  type VistaDelPaquete,
  abrirSumarSorteos,
  paqueteInicial,
  vistaDelPaquete,
} from "./pago-paquete";
import { CADA_MS, DURANTE_MS, DURANTE_SOLO_MS, PRIMEROS_MS } from "./pago-sondeo";
import { textoDelErrorDeLaOrden } from "./pago-vista";

/**
 * «Sumar sorteos» con la cuenta ya lista: la ventana de los paquetes. Lo que se vende sale del servidor y los datos para
 * pagar, de la orden; cada estado con su texto y una sola principal, en el pie. En jsdom, con un servidor de mentira.
 */

const DESTINO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const AHORA = Date.UTC(2026, 10, 16, 15, 0);
const P10: ProductoALaVenta = { id: "p10", usdc: "9", sorteos: 10, dias: 365 };
const P50: ProductoALaVenta = { id: "p50", usdc: "25", sorteos: 50, dias: 365 };
const orden = (id = "ABCD2345", producto = "p10", usdc = "9", vence = AHORA + 72 * 3_600_000): OrdenDePago => ({
  id,
  producto,
  usdc,
  sorteos: 10,
  destino: DESTINO,
  nota: `tk:o:${id}`,
  memoId: memoIdDe(id) as string,
  enlace: enlaceDePagoDePrueba({ destino: DESTINO, usdc, nota: `tk:o:${id}` }),
  vence,
});
const ok = <T>(datos: T): ResultadoDeAlta<T> => ({ ok: true, datos });
const err = (clave: string, motivo: string, estado: number): ErrorDeAlta => ({ ok: false, clave, vars: {}, motivo, estado });
const NO_LLEGO = ok<PagoDeOrden>({ pagada: false, recibido: "0", total: "9", minimo: "8.55" });
const LLEGO = ok<PagoDeOrden>({ pagada: true, sorteos: { quedan: 13, proximoVence: null }, sigue: "lista" });

function servidorFalso(paquetes: ProductoALaVenta[] = [P10]) {
  const s = { pagos: [] as ResultadoDeAlta<PagoDeOrden>[], ordenes: [] as ResultadoDeAlta<OrdenDePago>[] };
  const compra = {
    oferta: vi.fn(async (): Promise<Oferta> => ({ alta: null, paquetes })),
    // Sin una orden fijada, como el servicio de verdad: una orden nueva de la cantidad pedida (`orden` ya trae los sorteos
    // del paquete fijo). Las pruebas de una orden de otra cantidad fijan la suya en `ordenes`.
    orden: vi.fn(
      async (p: string, cantidad?: number): Promise<ResultadoDeAlta<OrdenDePago>> =>
        s.ordenes.length > 1 ? (s.ordenes.shift() as ResultadoDeAlta<OrdenDePago>) : (s.ordenes[0] ?? ok({ ...orden("ABCD2345", p), ...(cantidad !== undefined ? { sorteos: cantidad } : {}) })),
    ),
    pago: vi.fn(async (): Promise<ResultadoDeAlta<PagoDeOrden>> => (s.pagos.length > 1 ? (s.pagos.shift() as ResultadoDeAlta<PagoDeOrden>) : (s.pagos[0] ?? NO_LLEGO))),
    refrescarCupo: vi.fn(),
  } satisfies CompraDePaquetes;
  return { s, compra };
}

const card = (): HTMLElement | null => document.querySelector('[data-pago="paquete"]');
const principal = (): HTMLButtonElement => card()?.querySelector(".dlg-main") as HTMLButtonElement;
const texto = (): string => card()?.textContent ?? "";
const alerta = (): string => card()?.querySelector('[role="alert"]')?.textContent ?? "";
const panel = (): HTMLElement | null => card()?.querySelector('[data-pago="panel"]') ?? null;
const boton = (accion: string): HTMLButtonElement | undefined => [...(card()?.querySelectorAll<HTMLButtonElement>(".dlg-cuerpo button") ?? [])].find((b) => b.dataset.accion === accion);
const pasa = (ms = 20): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
const tocar = async (b: HTMLElement | undefined | null): Promise<void> => {
  expect(b, "el botón está a la vista").toBeTruthy();
  (b as HTMLElement).click();
  await pasa();
};
const cerrar = async (): Promise<void> => {
  (card()?.querySelector('[data-dlg="x"]') as HTMLButtonElement | null)?.click();
  await pasa();
};

/**
 * Abre la ventana y deja pasar lo que hace al abrir. Devuelve la promesa de la ventana dentro de un objeto: una función
 * `async` que la devolviera suelta esperaría a que la ventana se cierre.
 */
async function abrir(srv: ReturnType<typeof servidorFalso>, producto?: string): Promise<{ resultado: Promise<boolean> }> {
  const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", ...(producto ? { producto } : {}) });
  await pasa();
  return { resultado };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  setLang("es");
  document.body.innerHTML = "";
});
afterEach(async () => {
  if (card()) await cerrar();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("la tabla de la ventana", () => {
  it("una sola principal en cada estado, y ningún precio que no venga del servidor", () => {
    const fases: FaseDelPaquete[] = ["leyendo", "elegir", "pidiendo", "pagando", "listo", "sin-venta"];
    let filas = 0;
    for (const fase of fases)
      for (const paquetes of [[], [P10], [P10, P50]])
        for (const conOrden of [false, true])
          for (const buscando of [false, true])
            for (const tarda of [false, true])
              for (const vencida of [false, true])
                for (const falta of [null, { recibido: "4.5", total: "9" }])
                  for (const error of [null, { clave: "pagoErrRed" }])
                    for (const arreglo of ["probar", "ninguno"] as const) {
                      const e: EstadoDelPaquete = { ...paqueteInicial("es", "a•••@gmail.com"), fase, paquetes, elegido: paquetes[0] ?? null, orden: conOrden ? orden() : null, buscando, tarda, vencida, falta, error, arreglo, quedan: fase === "listo" ? 13 : null };
                      const v = vistaDelPaquete(e);
                      filas++;
                      expect(v.principal, JSON.stringify(e)).toBeTruthy();
                      // Una principal: lo secundario nunca repite su acción.
                      expect(v.secundarios.some((s) => s.accion === v.principal.accion && s.producto === v.principal.producto)).toBe(false);
                      // Lo que ofrece un paquete lleva los números del paquete del servidor, y nada más.
                      for (const b of [v.principal, ...v.secundarios]) {
                        if (b.clave !== "cupoOfSumarPaquete") continue;
                        const p = paquetes.find((x) => x.id === b.producto);
                        expect(p, JSON.stringify(b)).toBeTruthy();
                        expect(b.vars?.precio).toContain((p as ProductoALaVenta).usdc);
                      }
                      // Los datos para pagar salen de la orden tal cual, y solo pagando.
                      if (v.panel) {
                        expect(fase).toBe("pagando");
                        expect(v.panel.destino).toBe(DESTINO);
                        expect(v.panel.nota).toBe("tk:o:ABCD2345");
                        // Con un pago a medias, lo que falta (9 menos 4,5), nunca el total.
                        expect(v.panel.usdc).toBe(falta ? "4.5" : "9");
                      }
                      // Una nota vencida sin nada pagado no se muestra para pagar.
                      if (fase === "pagando" && conOrden && vencida && !falta) expect(v.panel).toBeNull();
                    }
    expect(filas).toBeGreaterThan(2000);
  });

  it("los sorteos dados solo cambian la nota de lo que llegó de menos, y solo si cuadran con la orden", () => {
    const falta = { recibido: "4.5", total: "10" };
    const base: EstadoDelPaquete = { ...paqueteInicial("es", ""), fase: "pagando", orden: orden("ABCD2345", "sorteo", "10"), falta };
    const nota = (x: Partial<EstadoDelPaquete>): VistaDelPaquete["nota"] => vistaDelPaquete({ ...base, ...x }).nota;
    // Con decimales, lo que falta como un precio. Mirando solo o no, lo mismo.
    const dados = { clave: "pagoFaltaDados", vars: { dados: "4", n: "10", falta: "5,50 dólares" } };
    expect(nota({ dados: 4, solo: true })).toEqual(dados);
    expect(nota({ dados: 4 })).toEqual(dados);
    // Sin sorteos dados, o tantos como los de la orden (eso ya es pagada), la nota de siempre.
    for (const d of [0, 10, 12]) expect(nota({ dados: d, solo: true })?.clave, String(d)).toBe("pagoFalta");
    // Sin nada llegado, o después de «No llegó», tampoco cambia.
    expect(nota({ dados: 4, solo: true, falta: null })?.clave).not.toBe("pagoFaltaDados");
    expect(nota({ dados: 4, noLlego: true })?.clave).toBe("pagoRedEquivocada");
  });

  it("una orden de otra cantidad que la elegida lo dice en la nota de lo que llegó de menos", () => {
    // El caso real: una orden de 50 sorteos por 25 dólares a la que llegaron 0,40.
    const falta = { recibido: "0.4", total: "25" };
    const base: EstadoDelPaquete = { ...paqueteInicial("es", ""), fase: "pagando", orden: orden("ABCD2345", "sorteo", "25"), falta };
    const nota = (x: Partial<EstadoDelPaquete>): VistaDelPaquete["nota"] => vistaDelPaquete({ ...base, ...x }).nota;
    // Dice de cuántos sorteos es la orden y cuánto falta, ya restado: llegaron 0,40 de 25.
    expect(nota({ ordenDeOtraCantidad: 50, solo: true })).toEqual({ clave: "pagoFaltaOtraCantidad", vars: { n: "50", falta: "24,60 dólares" } });
    expect(nota({ ordenDeOtraCantidad: 50 })).toEqual({ clave: "pagoFaltaOtraCantidad", vars: { n: "50", falta: "24,60 dólares" } });
    expect(nota({ ordenDeOtraCantidad: 50, idioma: "en" })).toEqual({ clave: "pagoFaltaOtraCantidad", vars: { n: "50", falta: "US$24.60" } });
    // De un solo sorteo, en singular.
    expect(nota({ ordenDeOtraCantidad: 1, solo: true })).toEqual({ clave: "pagoFaltaOtraCantidad1", vars: { n: "1", falta: "24,60 dólares" } });
    // Sin diferencia de cantidad, la nota de siempre.
    expect(nota({ ordenDeOtraCantidad: null })?.clave).toBe("pagoFalta");
    // Con sorteos dados, lo de los sorteos dados manda: la otra cantidad no lo pisa.
    expect(nota({ ordenDeOtraCantidad: 50, dados: 4 })?.clave).toBe("pagoFaltaDados");
    // Lo que falta es exactamente un dólar: «1 dólar» en singular, y en inglés «US$1». La línea no cambia de forma.
    const unDolar = { recibido: "24", total: "25" };
    expect(nota({ ordenDeOtraCantidad: 50, solo: true, falta: unDolar })).toEqual({ clave: "pagoFaltaOtraCantidad", vars: { n: "50", falta: "1 dólar" } });
    expect(nota({ ordenDeOtraCantidad: 50, idioma: "en", falta: unDolar })).toEqual({ clave: "pagoFaltaOtraCantidad", vars: { n: "50", falta: "US$1" } });
    // Si lo que llegó ya cubre el total, no hay nada que faltar: el aviso de falta no sale y queda la nota de siempre
    // (el servicio no devuelve este caso: una orden con eso ya llegado está pagada).
    for (const solo of [false, true]) expect(nota({ ordenDeOtraCantidad: 50, solo, falta: { recibido: "25", total: "25" } })?.clave, String(solo)).toBe("pagoFalta");
    // Sin saber todavía cuánto llegó, el aviso de la compra anterior sin el monto, en lugar de cuánto tiene que llegar.
    for (const solo of [false, true]) {
      const v = vistaDelPaquete({ ...base, falta: null, ordenDeOtraCantidad: 50, solo });
      expect(v.nota, String(solo)).toEqual({ clave: "pagoOtraCantidad", vars: { n: "50" } });
      expect(v.textos, String(solo)).toEqual([]);
    }
    expect(nota({ ordenDeOtraCantidad: 1, falta: null, solo: true })).toEqual({ clave: "pagoOtraCantidad1", vars: { n: "1" } });
    // Sin diferencia de cantidad, sigue la línea de siempre, sin aviso.
    expect(nota({ ordenDeOtraCantidad: null, falta: null, solo: true })).toBeNull();
    expect(vistaDelPaquete({ ...base, falta: null, ordenDeOtraCantidad: null, solo: true }).textos.map((x) => x.clave)).toEqual(["pagoLlegar"]);
    // Con un error a la vista, solo el error. Después de No llegó se dice la red equivocada.
    const conError = vistaDelPaquete({ ...base, falta: null, ordenDeOtraCantidad: 50, solo: true, error: { clave: "pagoErrRed" } });
    expect([conError.textos, conError.nota]).toEqual([[], null]);
    expect(nota({ ordenDeOtraCantidad: 50, falta: null, noLlego: true })?.clave).toBe("pagoRedEquivocada");
    expect(nota({ ordenDeOtraCantidad: 50, noLlego: true })?.clave).toBe("pagoRedEquivocada");
  });
});

describe("sumar sorteos", () => {
  it("con un paquete a la venta va directo a los datos para pagar, todos de la orden", async () => {
    const srv = servidorFalso();
    await abrir(srv);
    expect(srv.compra.orden).toHaveBeenCalledWith("p10");
    expect(panel()?.querySelector('[data-dato="destino"]')?.textContent).toBe(`${DESTINO.slice(0, 4)}…${DESTINO.slice(-4)}`);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:ABCD2345");
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("9 USDC");
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(card()?.querySelectorAll(".dlg-main").length).toBe(1);
    // Antes de los datos, una sola pregunta por el pago de esa orden. Después nadie mira solo hasta Ya pagué.
    expect(srv.compra.pago).toHaveBeenCalledTimes(1);
    expect(srv.compra.pago).toHaveBeenCalledWith("ABCD2345");
    await pasa(CADA_MS * 3);
    expect(srv.compra.pago).toHaveBeenCalledTimes(1);
    // Poco texto: a la vista, una sola línea (cómo pagar) y los datos; lo demás, plegado en Más detalles.
    expect([...(card()?.querySelectorAll(".dlg-cuerpo > p, .dlg-cuerpo > .cl-error") ?? [])].map((p) => p.textContent)).toEqual([t("compraAppLineaCompu")]);
    const mas = panel()?.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]');
    expect(mas?.open).toBe(false);
    expect(mas?.querySelector("summary")?.textContent).toBe(t("pagoMasDetalles"));
    expect(mas?.textContent).toContain(t("pagoParaCuenta").replace("{correo}", "a•••@gmail.com"));
    for (const k of ["compraNotaMemo", "compraSinDolares"]) expect(mas?.textContent, k).toContain(t(k));
  });

  it("con varios, primero cuál: el primero de principal con su precio, los otros al lado", async () => {
    const srv = servidorFalso([P10, P50]);
    await abrir(srv);
    expect(srv.compra.orden).not.toHaveBeenCalled();
    expect(principal().textContent).toBe("Organizá 10 sorteos oficiales por 9 dólares");
    expect(boton("elegir")?.textContent).toBe("Organizá 50 sorteos oficiales por 25 dólares");
    await tocar(boton("elegir"));
    expect(srv.compra.orden).toHaveBeenCalledWith("p50");
    expect(panel()).not.toBeNull();
  });

  it("«Ya pagué» mira enseguida y cada 10 segundos; apenas llega, los sorteos que quedan y el cupo se refresca", async () => {
    const srv = servidorFalso();
    // La primera respuesta es la de antes de mostrar los datos.
    srv.s.pagos = [NO_LLEGO, NO_LLEGO, NO_LLEGO, LLEGO];
    const { resultado } = await abrir(srv);
    await tocar(principal());
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
    expect(principal().textContent).toBe(t("pagoBuscando"));
    expect(principal().disabled).toBe(true);
    expect(texto()).toContain(t("pagoNoLlego"));
    await pasa(CADA_MS);
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(4);
    expect(texto()).toContain("Recibimos tu pago. Te quedan 13 sorteos oficiales.");
    expect(panel()).toBeNull();
    expect(principal().textContent).toBe(t("acctClose"));
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
    await pasa(DURANTE_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(4);
    await tocar(principal());
    expect(card()).toBeNull();
    await expect(resultado).resolves.toBe(true);
  });

  it("llegó de menos: cuánto de cuánto, que se completa con la misma nota, y se sigue mirando", async () => {
    const srv = servidorFalso();
    // Antes de los datos no había llegado nada: lo de menos llega después de Ya pagué.
    srv.s.pagos = [NO_LLEGO, ok({ pagada: false, recibido: "4.5", total: "9", minimo: "8.55" })];
    await abrir(srv);
    await tocar(principal());
    expect(texto()).toContain("Llegaron 4,50 de 9 USDC. Mandá lo que falta con la misma nota.");
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:ABCD2345");
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
  });

  it("a los 5 minutos, que tarda y «No llegó», que recién ahí dice lo de la red", async () => {
    const srv = servidorFalso();
    await abrir(srv);
    await tocar(principal());
    await pasa(DURANTE_MS);
    // La de antes de mostrar los datos y las 30 de la mirada.
    expect(srv.compra.pago).toHaveBeenCalledTimes(32);
    expect(texto()).toContain(t("pagoTarda"));
    expect(texto()).not.toContain(t("pagoRedEquivocada"));
    expect(principal().textContent).toBe(t("pagoYaPague"));
    await tocar(boton("no-llego"));
    expect(texto()).toContain(t("pagoRedEquivocada"));
    expect(boton("no-llego")).toBeUndefined();
  });

  it("tras «No llegó», los casos de otra moneda y de la nota llegan a Más detalles del panel, que sigue siendo uno y sigue abierto", async () => {
    const srv = servidorFalso();
    await abrir(srv);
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
    // Los dos pliegues conservan su apertura después de tocar No llegó.
    antes.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]')!.open = true;
    antes.querySelector<HTMLDetailsElement>('details[data-pago="datos"]')!.open = true;
    await tocar(boton("no-llego"));
    const despues = panel() as HTMLElement;
    expect(card()?.querySelectorAll('[data-pago="panel"]').length).toBe(1);
    expect(despues.textContent).toContain(t("pagoOtraMoneda"));
    expect(despues.textContent).toContain(t("pagoOtraNotaEnviada"));
    expect(despues.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]')?.open).toBe(true);
    expect(despues.querySelector<HTMLDetailsElement>('details[data-pago="datos"]')?.open).toBe(true);
    expect(despues.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:ABCD2345");
    // Al tocar Ya pagué de nuevo, los casos se van y el panel se arma otra vez: sigue habiendo uno solo.
    await tocar(principal());
    expect(card()?.querySelectorAll('[data-pago="panel"]').length).toBe(1);
    expect(panel()?.textContent).not.toContain(t("pagoOtraMoneda"));
  });

  it("sin conexión: el motivo y «Probar de nuevo», que vuelve a mirar", async () => {
    const srv = servidorFalso();
    srv.s.pagos = [NO_LLEGO, err("altaErrServicio", "sin-red", 0), NO_LLEGO];
    await abrir(srv);
    await tocar(principal());
    expect(alerta()).toContain(t("pagoErrRed"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
    await pasa(CADA_MS * 3);
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
    await tocar(principal());
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    expect(alerta()).toBe("");
  });

  it("en el celular, Abrir en mi app de pagos es la principal solo mientras la del pie es Ya pagué: con Probar de nuevo, Abrir va de secundaria", async () => {
    // Un celular, como lo mira `esCelular()`.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
    try {
      const srv = servidorFalso();
      srv.s.pagos = [NO_LLEGO, err("altaErrServicio", "sin-red", 0), NO_LLEGO];
      await abrir(srv);
      expect(principal().textContent).toBe(t("pagoYaPague"));
      expect(panel()?.dataset.app).toBe("principal");
      expect(panel()?.querySelector("a[data-pago='app']")?.classList.contains("pago-app-principal")).toBe(true);
      await tocar(principal());
      expect(principal().textContent).toBe(t("clProbarDeNuevo"));
      // Una sola principal a la vista: Probar de nuevo, que es lo que sigue.
      expect(panel()?.dataset.app).toBe("en-espera");
      expect(panel()?.querySelector("a[data-pago='app']")?.classList.contains("pago-app-principal")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("la venta en pausa al pedir la orden: el motivo, nada que ofrezca comprar, y «Cerrar»", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [err("pagoPausado", "venta-pausada", 503)];
    const { resultado } = await abrir(srv);
    // La pausa de hoy es a mano: una frase corta que no promete cuándo vuelve.
    expect(alerta()).toContain(t("pagoNoALaVenta"));
    expect(card()?.querySelectorAll(".dlg-cuerpo > p, .dlg-cuerpo > .cl-error").length).toBe(1);
    expect(principal().textContent).toBe(t("acctClose"));
    expect(panel()).toBeNull();
    expect(texto()).not.toMatch(/dólares/);
    await tocar(principal());
    await expect(resultado).resolves.toBe(false);
  });

  it("una cuenta fuera de la lista del piloto del servidor: lo mismo que la venta en pausa, sin Probar de nuevo", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [err("altaErrServicio", "fuera-del-piloto", 503)];
    const { resultado } = await abrir(srv);
    expect(alerta()).toContain(t("pagoNoALaVenta"));
    expect(principal().textContent).toBe(t("acctClose"));
    expect(panel()).toBeNull();
    await tocar(principal());
    await expect(resultado).resolves.toBe(false);
    expect(srv.compra.orden).toHaveBeenCalledTimes(1);
  });

  it("sin nada a la venta: que no está a la venta, y ningún botón de comprar", async () => {
    const srv = servidorFalso([]);
    await abrir(srv);
    expect(srv.compra.orden).not.toHaveBeenCalled();
    expect(texto()).toContain(t("pagoNoVendemos"));
    expect(texto()).not.toContain(t("pagoNoALaVenta"));
    expect(principal().textContent).toBe(t("acctClose"));
    expect(boton("elegir")).toBeUndefined();
  });

  it("la nota vence: deja de mostrarse para pagar, y «Pedir una nota nueva» pide otra", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [ok(orden("ABCD2345", "p10", "9", AHORA + 60_000)), ok(orden("WXYZ2345"))];
    await abrir(srv);
    expect(panel()).not.toBeNull();
    await pasa(2 * 60_000);
    expect(panel()).toBeNull();
    expect(principal().dataset.accion).toBe("otra-nota");
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenCalledTimes(2);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:WXYZ2345");
  });

  it("cerrar la ventana corta la mirada, y un doble toque no abre dos", async () => {
    const srv = servidorFalso();
    const a = abrirSumarSorteos(srv.compra);
    const b = abrirSumarSorteos(srv.compra);
    expect(a).toBe(b);
    await pasa();
    expect(document.querySelectorAll('[data-pago="paquete"]').length).toBe(1);
    await tocar(principal());
    const veces = srv.compra.pago.mock.calls.length;
    await cerrar();
    await pasa(DURANTE_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(veces);
    await expect(a).resolves.toBe(false);
  });

  it("en inglés, sus textos en inglés", async () => {
    setLang("en");
    const srv = servidorFalso([P10, P50]);
    await abrir(srv);
    expect(principal().textContent).toBe("Run 10 Live draws for US$9");
    setLang("es");
  });

  it("con la wifi lenta del servidor, la orden que llega a los 11 segundos se muestra: espera lo mismo que el resto de la compra", async () => {
    const srv = servidorFalso();
    srv.compra.orden.mockImplementation(() => new Promise((r) => setTimeout(() => r(ok(orden())), 11_000)));
    await abrir(srv);
    await pasa(11_100);
    expect(alerta()).toBe("");
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:ABCD2345");
    // Ya pagué pregunta el pago con el mismo tope.
    srv.compra.pago.mockImplementation(() => new Promise((r) => setTimeout(() => r(LLEGO), 11_000)));
    await tocar(principal());
    await pasa(11_100);
    expect(alerta()).toBe("");
    expect(texto()).toContain("Te quedan 13 sorteos oficiales");
  });

  it("con el QR para esta cuenta y una orden de 10 con 4 recibidos, el panel no ofrece Estoy en Bolivia: queda pagar lo que falta", async () => {
    const srv = servidorFalso();
    srv.s.ordenes = [ok(orden("ABCD2345", "p10", "10"))];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "4", total: "10", minimo: "9.5" })];
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", alQr: vi.fn(), almacenDelMedio: null });
    await pasa();
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("6 USDC");
    expect(panel()?.querySelector('[data-pago="cambio"]')).toBeNull();
    expect(card()?.querySelectorAll(".dlg-main")).toHaveLength(1);
    expect(principal().dataset.accion).toBe("ya-pague");
  });

  it("con el QR para esta cuenta, Estoy en Bolivia va en el panel: recuerda el medio, cierra y lleva al QR con el paquete", async () => {
    const srv = servidorFalso();
    const alQr = vi.fn();
    const guardado = new Map<string, string>();
    const almacen = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) };
    const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", alQr, almacenDelMedio: almacen });
    await pasa();
    const cambio = panel()?.querySelector<HTMLElement>('[data-pago="cambio"]');
    expect(cambio?.textContent).toBe(t("compraEstoy"));
    // Antes de los datos.
    expect(panel()?.firstElementChild).toBe(cambio);
    // Dentro de la hoja, un botón de tono: nada subrayado.
    expect(cambio?.className).toBe("hoja-tono pago-cambio");
    await tocar(cambio);
    expect(guardado.get("tinkazo:medio-de-pago")).toBe("qr");
    expect(card()).toBeNull();
    expect(alQr).toHaveBeenCalledWith("p10");
    await expect(resultado).resolves.toBe(false);
  });

  it("con el medio deducido en el QR, elegir el paquete lleva a Tu compra sin pedir una orden ni recordar nada", async () => {
    const srv = servidorFalso([P10, P50]);
    const alQr = vi.fn();
    const guardado = new Map<string, string>();
    const almacen = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) };
    const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", alQr, medio: "qr", almacenDelMedio: almacen });
    await pasa();
    await tocar(boton("elegir") ?? [...(card()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) => b.dataset.producto === "p50"));
    expect(alQr).toHaveBeenCalledTimes(1);
    expect(card()).toBeNull();
    expect(srv.compra.orden).not.toHaveBeenCalled();
    // La deducción no se guarda sola: solo lo que la persona elige con el enlace.
    expect(guardado.size).toBe(0);
    await expect(resultado).resolves.toBe(false);
  });

  it("con el medio deducido en el QR y el paquete nombrado, va directo a Tu compra con ese paquete", async () => {
    const srv = servidorFalso([P10, P50]);
    const alQr = vi.fn();
    const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", alQr, medio: "qr", producto: "p50", almacenDelMedio: null });
    await pasa();
    expect(alQr).toHaveBeenCalledWith("p50");
    expect(srv.compra.orden).not.toHaveBeenCalled();
    await expect(resultado).resolves.toBe(false);
  });

  it("el medio en el QR sin a quién llevar no cambia nada: el panel de siempre", async () => {
    const srv = servidorFalso();
    const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", medio: "qr" });
    await pasa();
    expect(srv.compra.orden).toHaveBeenCalledTimes(1);
    expect(panel()).toBeTruthy();
    void resultado;
  });

  it("sin el QR para esta cuenta, el panel no ofrece cambiar", async () => {
    const srv = servidorFalso();
    await abrir(srv);
    expect(panel()?.querySelector('[data-pago="cambio"]')).toBeNull();
  });
});

/** El producto por unidad como lo deja `ofertaDe`: 0,50 por sorteo, de 1 a 50 de a uno, que valen un año. */
const SORTEO: ProductoALaVenta = { id: "sorteo", usdc: "0.50", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } };
const cantidad = (): string => card()?.querySelector('[data-dato="cantidad"]')?.textContent ?? "";
const lado = (accion: "menos" | "mas"): HTMLButtonElement | null =>
  card()?.querySelector<HTMLButtonElement>(`.pago-contador button[data-accion="${accion}"]`) ?? null;
const lineas = (): (string | null)[] => [...(card()?.querySelectorAll(".dlg-cuerpo > p, .dlg-cuerpo > .cl-error") ?? [])].map((p) => p.textContent);

describe("el contador del producto por unidad", () => {
  it("abre en cuántos: la línea del precio, el contador en 1 y Seguir con el total, sin pedir ninguna orden", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    expect(card()?.querySelector(".dlg-h")?.textContent).toBe(t("cupoOfSumar"));
    expect(lineas()).toEqual(["Cada sorteo que organizás, 0,50 dólares en USDC. Valen un año."]);
    expect(cantidad()).toBe("1");
    expect(principal().textContent).toBe("Seguir con 0,50 dólares");
    expect(card()?.querySelectorAll(".dlg-main").length).toBe(1);
    expect(panel()).toBeNull();
    expect(srv.compra.orden).not.toHaveBeenCalled();
    expect(srv.compra.pago).not.toHaveBeenCalled();
  });

  it("más suma de a uno y el total del botón cambia con la cantidad", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    await tocar(lado("mas"));
    expect(cantidad()).toBe("2");
    expect(principal().textContent).toBe("Seguir con 1 dólar");
    await tocar(lado("mas"));
    expect(cantidad()).toBe("3");
    expect(principal().textContent).toBe("Seguir con 1,50 dólares");
    await tocar(lado("menos"));
    await tocar(lado("menos"));
    expect(cantidad()).toBe("1");
    expect(principal().textContent).toBe("Seguir con 0,50 dólares");
  });

  it("no baja de 1: en el mínimo, menos queda apagado y la cantidad no se mueve", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    expect(cantidad()).toBe("1");
    expect(lado("menos")?.disabled).toBe(true);
    expect(lado("mas")?.disabled).toBe(false);
    lado("menos")?.click();
    await pasa();
    expect(cantidad()).toBe("1");
  });

  it("con el mínimo y el paso de antes (de 5 a 50, de a 5), abre en el mínimo del servidor", async () => {
    const srv = servidorFalso([{ ...SORTEO, usdc: "1", unidad: { minimo: 5, maximo: 50, paso: 5 } }]);
    await abrir(srv);
    expect(cantidad()).toBe("5");
    expect(principal().textContent).toBe("Seguir con 5 dólares");
    await tocar(lado("mas"));
    expect(cantidad()).toBe("10");
  });

  it("no pasa de 50: en el máximo, más queda apagado y la cantidad no se mueve", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    for (let i = 0; i < 49; i++) await tocar(lado("mas"));
    expect(cantidad()).toBe("50");
    expect(principal().textContent).toBe("Seguir con 25 dólares");
    expect(lado("mas")?.disabled).toBe(true);
    lado("mas")?.click();
    await pasa();
    expect(cantidad()).toBe("50");
  });

  it("el mínimo, el máximo y el paso son los del servidor", async () => {
    const srv = servidorFalso([{ ...SORTEO, unidad: { minimo: 20, maximo: 40, paso: 10 } }]);
    await abrir(srv);
    expect(cantidad()).toBe("20");
    expect(lado("menos")?.disabled).toBe(true);
    await tocar(lado("mas"));
    expect(cantidad()).toBe("30");
    await tocar(lado("mas"));
    expect(cantidad()).toBe("40");
    expect(lado("mas")?.disabled).toBe(true);
  });

  it("Seguir no cobra: pide la orden de esa cantidad y pasa a los datos para pagar, de la orden", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    await tocar(lado("mas"));
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenCalledTimes(1);
    expect(srv.compra.orden).toHaveBeenCalledWith("sorteo", 2);
    expect(panel()?.querySelector('[data-dato="nota"]')?.textContent).toBe("tk:o:ABCD2345");
    expect(card()?.querySelector(".pago-contador")).toBeNull();
  });

  it("sin conexión al pedir la orden: el motivo, y Probar de nuevo la pide otra vez con la misma cantidad", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [err("altaErrServicio", "sin-red", 0), ok(orden("ABCD2345", "sorteo"))];
    await abrir(srv);
    await tocar(lado("mas"));
    await tocar(principal());
    expect(alerta()).toBe(t("altaErrServicio"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenLastCalledWith("sorteo", 2);
    expect(panel()).not.toBeNull();
  });

  it("el foco queda en el contador al tocarlo, y en el borde pasa al otro lado", async () => {
    const srv = servidorFalso([{ ...SORTEO, unidad: { minimo: 1, maximo: 3, paso: 1 } }]);
    await abrir(srv);
    lado("mas")?.focus();
    await tocar(lado("mas"));
    expect(document.activeElement).toBe(lado("mas"));
    await tocar(lado("mas"));
    expect(cantidad()).toBe("3");
    expect(document.activeElement).toBe(lado("menos"));
    await tocar(lado("menos"));
    expect(document.activeElement).toBe(lado("menos"));
  });

  it("cada botón dice qué hace, y la cantidad se anuncia cuando cambia", async () => {
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    expect(lado("menos")?.getAttribute("aria-label")).toBe(t("pagoMenos"));
    expect(lado("mas")?.getAttribute("aria-label")).toBe(t("pagoMas"));
    expect(card()?.querySelector(".pago-contador")?.getAttribute("aria-label")).toBe(t("pagoCuantos"));
    expect(card()?.querySelector('[data-dato="cantidad"]')?.getAttribute("aria-live")).toBe("polite");
  });

  it("en inglés, sus textos en inglés", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    expect(lineas()).toEqual(["Each draw you run, US$0.50 in USDC. Valid for a year."]);
    expect(principal().textContent).toBe("Continue with US$0.50");
  });

  it("con otros días que un año, la línea dice los días del servidor", async () => {
    const srv = servidorFalso([{ ...SORTEO, dias: 180 }]);
    await abrir(srv);
    expect(lineas()).toEqual(["Cada sorteo que organizás, 0,50 dólares en USDC. Valen 180 días."]);
  });

  it("con el medio deducido en el QR, el producto por unidad sigue por el contador y sin Estoy en Bolivia", async () => {
    const srv = servidorFalso([SORTEO]);
    const alQr = vi.fn();
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", alQr, medio: "qr", almacenDelMedio: null });
    await pasa();
    expect(cantidad()).toBe("1");
    await tocar(principal());
    expect(alQr).not.toHaveBeenCalled();
    expect(srv.compra.orden).toHaveBeenCalledWith("sorteo", 1);
    expect(panel()?.querySelector('[data-pago="cambio"]')).toBeNull();
  });

  it("un paquete fijo nombrado por quien abre la ventana sigue yendo directo a pagarlo", async () => {
    const srv = servidorFalso([SORTEO, P10]);
    await abrir(srv, "p10");
    expect(srv.compra.orden).toHaveBeenCalledWith("p10");
    expect(panel()).not.toBeNull();
  });

  it("la venta por unidad que no se vende no habla de un paquete: dice que ahora no vendemos sorteos oficiales, y nada más", async () => {
    // Cualquier motivo con el que la orden por unidad dice que no se vende, también la pausa.
    for (const motivo of ["pago-apagado", "venta-pausada", "altas-pausadas", "producto", "fuera-del-piloto"]) {
      document.body.innerHTML = "";
      const srv = servidorFalso([SORTEO]);
      srv.s.ordenes = [err(motivo === "venta-pausada" ? "pagoPausado" : "pagoNoALaVenta", motivo, 503)];
      const { resultado } = await abrir(srv);
      await tocar(principal());
      expect(alerta(), motivo).toContain(t("pagoNoVendemos"));
      expect(alerta(), motivo).not.toMatch(/paquete|pack|volver|vuelve|comes back/i);
      expect(texto(), motivo).not.toContain(t("pagoPausado"));
      expect(texto(), motivo).not.toContain(t("pagoNoALaVenta"));
      expect(panel(), motivo).toBeNull();
      expect(principal().textContent, motivo).toBe(t("acctClose"));
      await tocar(principal());
      await expect(resultado).resolves.toBe(false);
    }
  });

  it("en inglés lo mismo, y la frase no nombra un paquete", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [err("pagoPausado", "venta-pausada", 503)];
    await abrir(srv);
    await tocar(principal());
    expect(alerta()).toBe("We aren't selling Live draws right now. What you already bought is still yours.");
    expect(alerta()).not.toMatch(/pack/i);
  });

  it("pagoPausado no llega a ninguna pantalla: ningún motivo de la orden, por unidad o no, lo muestra", () => {
    for (const motivo of ["pago-apagado", "venta-pausada", "altas-pausadas", "producto", "fuera-del-piloto"]) {
      for (const porUnidad of [false, true]) {
        const texto = textoDelErrorDeLaOrden({ clave: "pagoPausado", vars: {}, motivo }, porUnidad);
        expect(texto.clave, `${motivo} ${porUnidad}`).toBe(porUnidad ? "pagoNoVendemos" : "pagoNoALaVenta");
      }
    }
  });

  it("un paquete fijo que no se vende sigue diciendo que ese paquete no se vende", async () => {
    const srv = servidorFalso([P10]);
    srv.s.ordenes = [err("pagoPausado", "venta-pausada", 503)];
    await abrir(srv);
    expect(alerta()).toContain(t("pagoNoALaVenta"));
    expect(alerta()).not.toContain(t("pagoNoVendemos"));
  });
});

describe("mirar el pago solo, por unidad", () => {
  /** Abre la ventana, deja el contador en 1 y toca Seguir: la orden se muestra y se empieza a mirar. */
  async function aPagar(srv: ReturnType<typeof servidorFalso>): Promise<{ resultado: Promise<boolean> }> {
    const abierta = await abrir(srv);
    await tocar(principal());
    return abierta;
  }

  it("al mostrar la orden ya se mira, sin tocar nada: Buscando tu pago abajo y ningún Ya pagué", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...orden("ABCD2345", "sorteo", "9"), sorteos: 1 })];
    await aPagar(srv);
    // La pregunta de antes de mostrar los datos y la primera de la mirada.
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
    expect(principal().textContent).toBe(t("pagoBuscando"));
    expect(principal().disabled).toBe(true);
    expect(boton("mirar-ya")).toBeUndefined();
    expect(boton("ya-pague")).toBeUndefined();
    // Todavía no pudo pagar: no se dice que no se ve el pago, se dice cuánto tiene que llegar (el total de la orden) y que
    // desde un exchange se suma su comisión.
    expect(lineas()).toEqual(["Tiene que llegar 9 dólares con esta nota. Desde un exchange, sumá su comisión."]);
    expect(texto()).not.toContain(t("pagoNoLlego"));
  });

  it("en el celular, con el pie siempre en Buscando tu pago, Abrir en mi app de pagos es la principal y el pie no compite", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
    try {
      const srv = servidorFalso([SORTEO]);
      await aPagar(srv);
      expect(principal().textContent).toBe(t("pagoBuscando"));
      expect(panel()?.dataset.app).toBe("principal");
      expect(panel()?.querySelector("a[data-pago='app']")?.classList.contains("pago-app-principal")).toBe(true);
      expect(principal().dataset.demotada).toBe("1");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en el celular, un paquete fijo con Buscando tras tocar Ya pagué deja a Abrir de secundaria, como siempre", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
    try {
      const srv = servidorFalso();
      srv.s.pagos = [NO_LLEGO, NO_LLEGO, NO_LLEGO];
      await abrir(srv);
      expect(panel()?.dataset.app).toBe("principal");
      expect(principal().dataset.demotada).toBe("1");
      await tocar(principal());
      // Mirando después de Ya pagué: el pie es Buscando, que no es una acción, y Abrir ya no pesa de principal.
      expect(principal().textContent).toBe(t("pagoBuscando"));
      expect(panel()?.dataset.app).toBe("en-espera");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("plegado en Más detalles: la billetera para compras chicas y que el saldo todavía no sirve para comprar, antes de lo de siempre", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    const mas = panel()?.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]');
    expect(mas?.open).toBe(false);
    for (const k of ["pagoChicas", "pagoSaldoTodaviaNo", "compraNotaMemo", "compraSinDolares"]) expect(mas?.textContent, k).toContain(t(k));
  });

  it("un paquete fijo pagado desde afuera no trae lo de las compras chicas ni lo del saldo: es solo de la venta por unidad", async () => {
    const srv = servidorFalso([P10]);
    await abrir(srv);
    const mas = panel()?.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]');
    expect(mas, "el panel de pago con sus detalles").toBeTruthy();
    for (const k of ["pagoChicas", "pagoSaldoTodaviaNo"]) expect(mas?.textContent, k).not.toContain(t(k));
    expect(mas?.textContent).toContain(t("compraNotaMemo"));
    // Y sin el producto por unidad, la vista de pagar no los suma aunque la orden se mire sola.
    const base: EstadoDelPaquete = { ...paqueteInicial("es", ""), fase: "pagando", paquetes: [P10], elegido: P10, orden: orden("ABCD2345", "p10", "9") };
    const claves = (e: EstadoDelPaquete): string[] => vistaDelPaquete(e).panel?.detalles.map((x) => x.clave) ?? [];
    expect(claves(base)).not.toContain("pagoChicas");
    expect(claves(base)).not.toContain("pagoSaldoTodaviaNo");
  });

  it("con el pago con el saldo en el sitio, no dice que el saldo todavía no sirve", () => {
    const base: EstadoDelPaquete = { ...paqueteInicial("es", ""), fase: "pagando", solo: true, paquetes: [SORTEO], elegido: SORTEO, orden: orden("ABCD2345", "sorteo", "1.5") };
    const claves = (e: EstadoDelPaquete): string[] => vistaDelPaquete(e).panel?.detalles.map((x) => x.clave) ?? [];
    expect(claves(base).slice(0, 2)).toEqual(["pagoChicas", "pagoSaldoTodaviaNo"]);
    expect(claves({ ...base, conSaldo: true })).not.toContain("pagoSaldoTodaviaNo");
    expect(claves({ ...base, conSaldo: true })[0]).toBe("pagoChicas");
    // La línea de arriba dice el total de la orden, tal cual.
    expect(vistaDelPaquete(base).textos).toEqual([{ clave: "pagoLlegar", vars: { total: "1,50 dólares" } }]);
  });

  it("llega sin tocar nada: Recibimos tu pago de título, cuántos quedan y Cerrar, y el cupo se refresca", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.pagos = [NO_LLEGO, NO_LLEGO, LLEGO];
    const { resultado } = await aPagar(srv);
    await pasa(CADA_MS);
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    expect(card()?.querySelector(".dlg-h")?.textContent).toBe(t("pagoListoTitulo"));
    expect(lineas()).toEqual(["Te quedan 13 sorteos oficiales."]);
    expect(panel()).toBeNull();
    expect(principal().textContent).toBe(t("acctClose"));
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
    await pasa(DURANTE_SOLO_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    await tocar(principal());
    await expect(resultado).resolves.toBe(true);
  });

  it("Ya pagué aparece como texto chico recién a los 2 minutos sin el pago, y pregunta ya", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    await pasa(PRIMEROS_MS - 100);
    expect(boton("mirar-ya")).toBeUndefined();
    await pasa(100);
    const ya = boton("mirar-ya");
    expect(ya?.textContent).toBe(t("pagoYaPague"));
    expect(ya?.className).toBe("hoja-tono");
    expect(ya?.dataset.ico).toBe("listo");
    expect(principal().textContent).toBe(t("pagoBuscando"));
    const antes = srv.compra.pago.mock.calls.length;
    await tocar(ya);
    expect(srv.compra.pago).toHaveBeenCalledTimes(antes + 1);
  });

  it("después de los 2 minutos pregunta cada 30 segundos", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    await pasa(PRIMEROS_MS);
    const antes = srv.compra.pago.mock.calls.length;
    await pasa(29_000);
    expect(srv.compra.pago).toHaveBeenCalledTimes(antes);
    await pasa(1_000);
    expect(srv.compra.pago).toHaveBeenCalledTimes(antes + 1);
  });

  it("a los 30 minutos, que se puede cerrar y llega igual, Cerrar de principal, y Ya pagué vuelve a mirar", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    await pasa(DURANTE_SOLO_MS);
    expect(texto()).toContain(t("pagoTardaSolo"));
    expect(principal().textContent).toBe(t("acctClose"));
    expect(boton("no-llego")?.textContent).toBe(t("pagoNoLlegoBoton"));
    const antes = srv.compra.pago.mock.calls.length;
    await pasa(10 * 60_000);
    expect(srv.compra.pago).toHaveBeenCalledTimes(antes);
    await tocar(boton("ya-pague"));
    expect(srv.compra.pago).toHaveBeenCalledTimes(antes + 1);
    expect(principal().textContent).toBe(t("pagoBuscando"));
  });

  it("con la pestaña oculta no pregunta, y al volver a ella pregunta enseguida", async () => {
    let vista: DocumentVisibilityState = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vista });
    try {
      const srv = servidorFalso([SORTEO]);
      await aPagar(srv);
      expect(srv.compra.pago).toHaveBeenCalledTimes(2);
      vista = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
      await pasa(5 * 60_000);
      expect(srv.compra.pago).toHaveBeenCalledTimes(2);
      vista = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
      await pasa();
      expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("volver con el foco también pregunta enseguida", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    await pasa(5_000);
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("focus"));
    await pasa();
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
  });

  it("una falla pasajera se dice y se sigue mirando, y la respuesta buena la borra", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.pagos = [NO_LLEGO, err("altaErrServicio", "sin-red", 0), NO_LLEGO];
    await aPagar(srv);
    expect(alerta()).toBe(t("pagoErrRed"));
    expect(principal().textContent).toBe(t("pagoBuscando"));
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    expect(alerta()).toBe("");
  });

  it("una falla que no se arregla mirando corta, como siempre", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.pagos = [NO_LLEGO, err("pagoErrOrden", "orden", 404)];
    await aPagar(srv);
    expect(alerta()).toBe(t("pagoErrOrden"));
    expect(principal().textContent).toBe(t("acctClose"));
    await pasa(CADA_MS * 3);
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
  });

  it("cerrar la ventana corta la mirada y suelta la pestaña", async () => {
    const srv = servidorFalso([SORTEO]);
    await aPagar(srv);
    await cerrar();
    await pasa(CADA_MS * 3);
    window.dispatchEvent(new Event("focus"));
    await pasa();
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
  });

  it("llegó de menos y ya dio sorteos: cuántos se sumaron y cuánto falta, y el cupo se refresca una sola vez", async () => {
    const srv = servidorFalso([SORTEO]);
    const medias = ok<PagoDeOrden>({ pagada: false, recibido: "9", total: "10", minimo: "9.5", sorteosDados: 9 });
    srv.s.ordenes = [ok(orden("ABCD2345", "sorteo", "10"))];
    srv.s.pagos = [medias, medias, medias, LLEGO];
    await aPagar(srv);
    expect(lineas()).toEqual(["Sumaste 9 de 10 sorteos. Mandá 1 dólar más con la misma nota."]);
    expect(card()?.querySelector(".pago-nota")?.getAttribute("role")).toBe("status");
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
    expect(principal().textContent).toBe(t("pagoBuscando"));
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
    await pasa(CADA_MS);
    expect(card()?.querySelector(".dlg-h")?.textContent).toBe(t("pagoListoTitulo"));
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(2);
  });

  it("si llega más y suben los sorteos dados, la línea y el cupo se ponen al día", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(orden("ABCD2345", "sorteo", "10"))];
    const cinco = ok<PagoDeOrden>({ pagada: false, recibido: "5", total: "10", minimo: "9.5", sorteosDados: 5 });
    srv.s.pagos = [cinco, cinco, ok<PagoDeOrden>({ pagada: false, recibido: "8", total: "10", minimo: "9.5", sorteosDados: 8 })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Sumaste 5 de 10 sorteos. Mandá 5 dólares más con la misma nota."]);
    await pasa(CADA_MS);
    expect(lineas()).toEqual(["Sumaste 8 de 10 sorteos. Mandá 2 dólares más con la misma nota."]);
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(2);
  });

  it("sin sorteos dados en la respuesta, lo de siempre: lo que llegó y lo que falta, sin refrescar el cupo", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...orden("ABCD2345", "sorteo", "10"), sorteos: 1 })];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "9", total: "10", minimo: "9.5" })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Llegaron 9 de 10 USDC. Mandá lo que falta con la misma nota."]);
    expect(srv.compra.refrescarCupo).not.toHaveBeenCalled();
  });

  it("con sorteos dados en 0, lo de siempre y sin refrescar el cupo", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...orden("ABCD2345", "sorteo", "10"), sorteos: 1 })];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "10", minimo: "9.5", sorteosDados: 0 })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Llegaron 0,40 de 10 USDC. Mandá lo que falta con la misma nota."]);
    expect(srv.compra.refrescarCupo).not.toHaveBeenCalled();
  });

  /** La orden del caso real: 50 sorteos por 25 dólares, de una compra anterior a la que ya llegó algo. */
  const DE_50 = (vence?: number): OrdenDePago => ({ ...orden("ABCD2345", "sorteo", "25", vence), sorteos: 50 });
  const DE_1 = (): OrdenDePago => ({ ...orden("ABCD2345", "sorteo", "0.50"), sorteos: 1 });
  /** La primera consulta del pago queda esperando hasta que se la suelta: todavía no se sabe cuánto llegó. */
  function primeraConsultaPendiente(srv: ReturnType<typeof servidorFalso>): (r: ResultadoDeAlta<PagoDeOrden>) => void {
    let soltar: (r: ResultadoDeAlta<PagoDeOrden>) => void = () => undefined;
    srv.compra.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>((res) => (soltar = res)));
    return (r) => soltar(r);
  }

  it("si vuelve una orden de otra cantidad que la elegida, la línea lo dice, con lo que falta ya restado", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Compra anterior de 50 sorteos. Mandá 24,60 dólares más con la misma nota."]);
    expect(card()?.querySelector(".pago-nota")?.getAttribute("role")).toBe("status");
  });

  it("si lo que falta es exactamente un dólar, la línea se lee igual de bien, en los dos idiomas", async () => {
    for (const [idioma, esperada] of [
      ["es", "Compra anterior de 50 sorteos. Mandá 1 dólar más con la misma nota."],
      ["en", "Earlier purchase of 50 Live draws. Send US$1 more with the same memo."],
    ] as const) {
      setLang(idioma);
      const srv = servidorFalso([SORTEO]);
      srv.s.ordenes = [ok(DE_50())];
      srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "24", total: "25", minimo: "23.75" })];
      await aPagar(srv);
      expect(lineas(), idioma).toEqual([esperada]);
      await cerrar();
    }
  });

  it("sin nada llegado a la orden de otra cantidad, el aviso y no cuánto tiene que llegar", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    await aPagar(srv);
    expect(lineas()).toEqual(["Tenés una compra anterior de 50 sorteos sin terminar."]);
    expect(texto()).not.toContain("Tiene que llegar");
  });

  it("mientras no se sabe cuánto llegó, nada para pagar y la ventana ocupada; al saberlo, el aviso ya con lo que falta", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" })];
    const soltar = primeraConsultaPendiente(srv);
    await aPagar(srv);
    expect(panel()).toBeNull();
    expect(principal().textContent).toBe(t("pagoPreparando"));
    expect(principal().disabled).toBe(true);
    soltar(ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" }));
    await pasa();
    expect(lineas()).toEqual(["Compra anterior de 50 sorteos. Mandá 24,60 dólares más con la misma nota."]);
    expect(panel()?.querySelector('[data-dato="monto"]')?.textContent).toBe("24,60 USDC");
  });

  it("mirando solo, si la consulta falla se dice el error y no el aviso, y al contestar con el monto se sigue con lo que falta", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    // Antes de los datos no había llegado nada: la falla es de la mirada.
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0", total: "25", minimo: "23.75" }), err("altaErrServicio", "sin-red", 0), ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" })];
    await aPagar(srv);
    // Con el error a la vista, solo el error: ni el aviso de la compra anterior ni cuánto tiene que llegar.
    expect(srv.compra.pago).toHaveBeenCalledTimes(2);
    expect(alerta()).toBe(t("pagoErrRed"));
    expect(lineas()).toEqual([t("pagoErrRed")]);
    expect(texto()).not.toContain("compra anterior");
    expect(texto()).not.toContain("Compra anterior");
    expect(texto()).not.toContain("Tiene que llegar");
    // Se sigue mirando, y la respuesta buena borra el error y trae lo que falta.
    await pasa(CADA_MS);
    expect(srv.compra.pago).toHaveBeenCalledTimes(3);
    expect(alerta()).toBe("");
    expect(lineas()).toEqual(["Compra anterior de 50 sorteos. Mandá 24,60 dólares más con la misma nota."]);
  });

  it("el aviso, en inglés", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    await aPagar(srv);
    expect(lineas()).toEqual(["You have an earlier purchase of 50 Live draws to finish."]);
    await cerrar();
    const otro = servidorFalso([SORTEO]);
    otro.s.ordenes = [ok(DE_50())];
    otro.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" })];
    await aPagar(otro);
    expect(lineas()).toEqual(["Earlier purchase of 50 Live draws. Send US$24.60 more with the same memo."]);
  });

  it("si la orden anterior es de un solo sorteo y se pidieron más, el aviso va en singular", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_1())];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0", total: "0.50", minimo: "0.475" }), ok<PagoDeOrden>({ pagada: false, recibido: "0.1", total: "0.50", minimo: "0.475" })];
    await abrir(srv);
    for (let i = 0; i < 4; i++) await tocar(lado("mas"));
    expect(cantidad()).toBe("5");
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenCalledWith("sorteo", 5);
    expect(lineas()).toEqual(["Compra anterior de 1 sorteo. Mandá 0,40 dólares más con la misma nota."]);
    await cerrar();
    const sinNada = servidorFalso([SORTEO]);
    sinNada.s.ordenes = [ok(DE_1())];
    await abrir(sinNada);
    for (let i = 0; i < 4; i++) await tocar(lado("mas"));
    await tocar(principal());
    expect(lineas()).toEqual(["Tenés una compra anterior de 1 sorteo sin terminar."]);
  });

  it("una orden de otra cantidad que ya dio sorteos manda la nota de los sorteos dados, como siempre", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50())];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "4.5", total: "25", minimo: "23.75", sorteosDados: 9 })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Sumaste 9 de 50 sorteos. Mandá 20,50 dólares más con la misma nota."]);
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
  });

  it("al volver a empezar y pedir de nuevo, si ahora vuelve una orden de la cantidad pedida, el aviso desaparece", async () => {
    const srv = servidorFalso([SORTEO]);
    // La orden anterior vence sin que se vea nada: se pide una nota nueva, que ya es de 1 sorteo.
    srv.s.ordenes = [ok(DE_50(AHORA + 60_000)), ok(DE_1())];
    await aPagar(srv);
    expect(lineas()).toEqual(["Tenés una compra anterior de 50 sorteos sin terminar."]);
    await pasa(CADA_MS * 8);
    expect(principal().textContent).toBe(t("pagoOtraNota"));
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenCalledTimes(2);
    expect(lineas()).toEqual(["Tiene que llegar 0,50 dólares con esta nota. Desde un exchange, sumá su comisión."]);
    expect(texto()).not.toContain("compra anterior");
  });

  it("si la orden que vuelve es de la cantidad elegida, no hay aviso", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...orden("ABCD2345", "sorteo", "10"), sorteos: 1 })];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "4.5", total: "10", minimo: "9.5" })];
    await aPagar(srv);
    expect(lineas()).toEqual(["Llegaron 4,50 de 10 USDC. Mandá lo que falta con la misma nota."]);
  });

  it("los sorteos dados en inglés, con el monto que falta", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...orden("ABCD2345", "sorteo", "5"), sorteos: 5 })];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "4", total: "5", minimo: "4.75", sorteosDados: 4 })];
    await aPagar(srv);
    expect(lineas()).toEqual(["You've added 4 of 5 Live draws. Send US$1 more with the same memo."]);
  });

  it("un paquete fijo no se mira solo: sigue esperando a Ya pagué", async () => {
    const srv = servidorFalso([P10]);
    await abrir(srv);
    await pasa(CADA_MS * 3);
    // Solo la pregunta de antes de mostrar los datos.
    expect(srv.compra.pago).toHaveBeenCalledTimes(1);
    expect(principal().textContent).toBe(t("pagoYaPague"));
  });

  it("en inglés, sus textos en inglés", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    srv.s.pagos = [NO_LLEGO, LLEGO];
    await aPagar(srv);
    await pasa(CADA_MS);
    expect(card()?.querySelector(".dlg-h")?.textContent).toBe("We got your payment");
    expect(lineas()).toEqual(["You have 13 Live draws left."]);
  });
});

describe("los blancos de toque del contador", () => {
  it("menos y más miden 48 por 48 como mínimo, y los dos llevan esa regla", async () => {
    const css = readFileSync("src/styles.css", "utf8");
    const regla = css.slice(css.indexOf("  .pago-contador-boton {"), css.indexOf("  .pago-contador-boton:disabled"));
    expect(regla).toMatch(/min-width: 48px;/);
    expect(regla).toMatch(/min-height: 48px;/);
    const srv = servidorFalso([SORTEO]);
    await abrir(srv);
    for (const b of [lado("menos"), lado("mas")]) {
      expect(b?.className).toBe("pago-contador-boton");
      expect(b?.type).toBe("button");
    }
  });
});

describe("el monto del panel con un pago a medias", () => {
  /** La orden del caso real: 50 sorteos por 25 dólares, con el enlace como lo arma el servidor. */
  const DE_50: OrdenDePago = {
    ...orden("ABCD2345", "sorteo", "25"),
    sorteos: 50,
    enlace: enlaceDePagoDePrueba({ destino: DESTINO, usdc: "25", nota: "tk:o:ABCD2345" }),
  };
  const LLEGARON_040 = ok<PagoDeOrden>({ pagada: false, recibido: "0.4", total: "25", minimo: "23.75" });
  const monto = (): string => panel()?.querySelector('[data-dato="monto"]')?.textContent ?? "";
  const cantidadDe = (e: string | null | undefined): string | null => new URLSearchParams((e ?? "").slice("web+stellar:pay?".length)).get("amount");
  const mas = (): HTMLDetailsElement => panel()?.querySelector('details[data-pago="detalles"]') as HTMLDetailsElement;
  let copiado: string[] = [];

  beforeEach(() => {
    copiado = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async (x: string) => void copiado.push(x)) } });
  });

  async function aPagar(srv: ReturnType<typeof servidorFalso>): Promise<void> {
    await abrir(srv);
    await tocar(principal());
  }

  it("a la orden de 25 le llegaron 0,40: el Monto es lo que falta, lo que copia es 24.6 y el enlace lleva 24.6", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [LLEGARON_040];
    await aPagar(srv);
    expect(monto()).toBe("24,60 USDC");
    (panel()?.querySelector('[data-copiar="monto"]') as HTMLButtonElement).click();
    await pasa();
    expect(copiado.at(-1)).toBe("24.6");
    // Abrir en mi app de pagos (arriba de los datos, fuera de Más detalles) lleva lo que falta, no el total.
    const app = panel()?.querySelector("a[data-pago='app']");
    expect(app).not.toBeNull();
    expect(mas().contains(app ?? null)).toBe(false);
    expect(cantidadDe(app?.getAttribute("href"))).toBe("24.6");
    // La nota de siempre ya decía cuánto falta, y no cambia.
    expect(lineas()).toEqual(["Compra anterior de 50 sorteos. Mandá 24,60 dólares más con la misma nota."]);
  });

  it("en inglés, el monto con punto", async () => {
    setLang("en");
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [LLEGARON_040];
    await aPagar(srv);
    expect(monto()).toBe("24.60 USDC");
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("24.6");
  });

  it("antes de saber cuánto llegó, ni el Monto ni el enlace; al saberlo, el primer pintado ya pide lo que falta", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [LLEGARON_040];
    let soltar: (r: ResultadoDeAlta<PagoDeOrden>) => void = () => undefined;
    srv.compra.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>((res) => (soltar = res)));
    await aPagar(srv);
    expect(panel()).toBeNull();
    expect(card()?.querySelector("[data-copiar], a[href^='web+stellar'], img.pago-qr")).toBeNull();
    expect(texto()).not.toContain("25 USDC");
    soltar(LLEGARON_040);
    await pasa();
    expect(monto()).toBe("24,60 USDC");
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("24.6");
  });

  it("cuando llega más a la orden que se mira, el Monto pasa a lo nuevo que falta y Más detalles sigue abierto", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [LLEGARON_040, LLEGARON_040, ok<PagoDeOrden>({ pagada: false, recibido: "20", total: "25", minimo: "23.75" })];
    await aPagar(srv);
    expect(monto()).toBe("24,60 USDC");
    mas().open = true;
    await pasa(CADA_MS);
    expect(monto()).toBe("5 USDC");
    expect(mas().open).toBe(true);
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("5");
  });

  it("con un paquete fijo, que lo que llegó se completa mandando lo que falta, en el monto y en el enlace", async () => {
    const srv = servidorFalso([P10]);
    srv.s.ordenes = [ok({ ...DE_50, producto: "p10", sorteos: 10, usdc: "9", enlace: DE_50.enlace.replace("amount=25", "amount=9") })];
    srv.s.pagos = [ok({ pagada: false, recibido: "4.5", total: "9", minimo: "8.55" })];
    await abrir(srv);
    await tocar(principal());
    expect(monto()).toBe("4,50 USDC");
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("4.5");
    expect(texto()).toContain("Llegaron 4,50 de 9 USDC. Mandá lo que falta con la misma nota.");
  });

  it("sin nada llegado, todo como hoy: el total y el enlace de la orden", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "0", total: "25", minimo: "23.75" })];
    await aPagar(srv);
    expect(monto()).toBe("25 USDC");
    expect(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")).toBe(DE_50.enlace);
    (panel()?.querySelector('[data-copiar="monto"]') as HTMLButtonElement).click();
    await pasa();
    expect(copiado.at(-1)).toBe("25");
  });

  it("con lo recibido igual o mayor que el total (el servidor no lo da por pagado), el panel sigue con el total y su enlace", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [ok<PagoDeOrden>({ pagada: false, recibido: "25", total: "25", minimo: "23.75" })];
    await aPagar(srv);
    expect(monto()).toBe("25 USDC");
    expect(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href")).toBe(DE_50.enlace);
  });

  it("si el enlace con lo que falta no se puede comprobar, no hay QR ni Abrir en mi app, y el Monto es lo que falta", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok({ ...DE_50, enlace: `${DE_50.enlace}&msg=hola` })];
    srv.s.pagos = [LLEGARON_040];
    await aPagar(srv);
    expect(monto()).toBe("24,60 USDC");
    expect(panel()?.querySelector("a[data-pago='app']")).toBeNull();
    expect(panel()?.querySelector("img.pago-qr")).toBeNull();
    expect(panel()?.querySelector('[data-copiar="destino"]')).toBeTruthy();
    expect(panel()?.querySelector('[data-copiar="nota"]')).toBeTruthy();
  });

  /** Nada de la orden para pagar en la ventana: ni el Monto, ni un Copiar, ni el QR, ni un enlace de pago. */
  const sinDatosParaPagar = (): void => {
    expect(panel()).toBeNull();
    expect(card()?.querySelector('[data-dato="monto"]')).toBeNull();
    expect(card()?.querySelector("[data-copiar]")).toBeNull();
    expect(card()?.querySelector("img.pago-qr")).toBeNull();
    expect(card()?.querySelector("a[href^='web+stellar']")).toBeNull();
  };

  it("con un paquete fijo, la orden recuperada con una parte: el primer pintado ya pide lo que falta, sin tocar Ya pagué", async () => {
    const srv = servidorFalso([P10]);
    srv.s.ordenes = [ok({ ...DE_50, producto: "p10", sorteos: 10, usdc: "9", enlace: DE_50.enlace.replace("amount=25", "amount=9") })];
    srv.s.pagos = [ok({ pagada: false, recibido: "4.5", total: "9", minimo: "8.55" })];
    await abrir(srv);
    // Una sola pregunta, la de antes de mostrar los datos: nadie tocó Ya pagué.
    expect(srv.compra.pago).toHaveBeenCalledTimes(1);
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(monto()).toBe("4,50 USDC");
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("4.5");
    (panel()?.querySelector('[data-copiar="monto"]') as HTMLButtonElement).click();
    await pasa();
    expect(copiado.at(-1)).toBe("4.5");
    // El total solo aparece en la nota de cuánto llegó de cuánto, nunca como lo que hay que mandar.
    expect(panel()?.textContent).not.toContain("9 USDC");
  });

  it("por unidad, la orden recuperada con una parte: el primer pintado ya pide lo que falta", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    // La mirada sola no contesta: lo que se ve es lo del primer pintado.
    srv.compra.pago.mockImplementationOnce(async () => LLEGARON_040).mockImplementation(() => new Promise<ResultadoDeAlta<PagoDeOrden>>(() => undefined));
    await aPagar(srv);
    expect(monto()).toBe("24,60 USDC");
    expect(cantidadDe(panel()?.querySelector("a[data-pago='app']")?.getAttribute("href"))).toBe("24.6");
    expect(texto()).not.toContain("25 USDC");
  });

  for (const [caso, lectura] of [
    ["sin conexión", err("altaErrServicio", "sin-red", 0)],
    ["con el servidor que no la encuentra", err("pagoErrOrden", "orden", 404)],
  ] as const) {
    it(`si la pregunta por la orden falla (${caso}): ningún dato para pagar, el motivo de la red y Probar de nuevo la pide otra vez`, async () => {
      const srv = servidorFalso([P10]);
      srv.s.pagos = [lectura, ok({ pagada: false, recibido: "4.5", total: "9", minimo: "8.55" })];
      await abrir(srv);
      sinDatosParaPagar();
      expect(alerta()).toBe(t("altaErrServicio"));
      expect(principal().textContent).toBe(t("clProbarDeNuevo"));
      await tocar(principal());
      expect(srv.compra.orden).toHaveBeenCalledTimes(2);
      expect(srv.compra.pago).toHaveBeenCalledTimes(2);
      expect(alerta()).toBe("");
      expect(monto()).toBe("4,50 USDC");
    });
  }

  it("si la pregunta no contesta, la ventana sigue ocupada y al tope dice lo de la red, sin ningún dato para pagar", async () => {
    const srv = servidorFalso([P10]);
    srv.compra.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>(() => undefined));
    await abrir(srv);
    sinDatosParaPagar();
    expect(principal().textContent).toBe(t("pagoPreparando"));
    expect(principal().disabled).toBe(true);
    await pasa(60_000);
    sinDatosParaPagar();
    expect(alerta()).toBe(t("altaErrServicio"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
  });

  it("por unidad, si la pregunta falla: ningún dato para pagar, y Probar de nuevo pide la misma cantidad", async () => {
    const srv = servidorFalso([SORTEO]);
    srv.s.ordenes = [ok(DE_50)];
    srv.s.pagos = [err("altaErrServicio", "sin-red", 0), LLEGARON_040];
    await aPagar(srv);
    sinDatosParaPagar();
    expect(alerta()).toBe(t("altaErrServicio"));
    await tocar(principal());
    expect(srv.compra.orden).toHaveBeenLastCalledWith("sorteo", 1);
    expect(monto()).toBe("24,60 USDC");
  });

  it("con la sesión vencida en la pregunta, como siempre: su motivo y Cerrar, sin datos para pagar", async () => {
    const srv = servidorFalso([P10]);
    srv.s.pagos = [err("clErrSesion", "sesion", 401)];
    await abrir(srv);
    sinDatosParaPagar();
    expect(alerta()).toBe(t("clErrSesion"));
    expect(principal().textContent).toBe(t("acctClose"));
  });

  it("si la pregunta dice que ya está pagada: los sorteos que quedan, sin datos para pagar", async () => {
    const srv = servidorFalso([P10]);
    srv.s.pagos = [LLEGO];
    const { resultado } = await abrir(srv);
    sinDatosParaPagar();
    expect(texto()).toContain("Recibimos tu pago. Te quedan 13 sorteos oficiales.");
    expect(srv.compra.refrescarCupo).toHaveBeenCalledTimes(1);
    await tocar(principal());
    await expect(resultado).resolves.toBe(true);
  });

  it("si la ventana se cierra mientras se pregunta, lo que vuelve no pinta nada", async () => {
    const srv = servidorFalso([P10]);
    let soltar: (r: ResultadoDeAlta<PagoDeOrden>) => void = () => undefined;
    srv.compra.pago.mockImplementationOnce(() => new Promise<ResultadoDeAlta<PagoDeOrden>>((res) => (soltar = res)));
    await abrir(srv);
    await cerrar();
    soltar(ok({ pagada: false, recibido: "4.5", total: "9", minimo: "8.55" }));
    await pasa();
    expect(card()).toBeNull();
    expect(document.querySelector('[data-pago="panel"]')).toBeNull();
  });
});

describe("abierta desde la hoja Sumar sorteos", () => {
  const UNO: ProductoALaVenta = { id: "sorteo", usdc: "0.5", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } };

  it("con la cantidad elegida arranca pidiendo la orden de esa cantidad, sin el paso de cuántos", async () => {
    const srv = servidorFalso([UNO]);
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", cantidad: 7 });
    await pasa();
    expect(srv.compra.orden).toHaveBeenCalledWith("sorteo", 7);
    expect(card()?.querySelector(".pago-contador")).toBeNull();
    expect(card()?.classList.contains("hoja")).toBe(true);
    // Cuánto valen los sorteos queda a la vista como un dato del panel, sin nombrar la moneda.
    expect(panel()?.querySelector('[data-dato="vigencia"]')?.textContent).toBe("1 año");
  });

  it("con una cantidad que el servidor no acepta, el paso de cuántos de siempre", async () => {
    const srv = servidorFalso([UNO]);
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", cantidad: 51 });
    await pasa();
    expect(srv.compra.orden).not.toHaveBeenCalled();
    expect(card()?.querySelector(".pago-contador")).not.toBeNull();
  });

  it("con conPrueba, Sortear en Prueba va en el pie como botón de tono: cierra sin el pago y pasa a Prueba", async () => {
    const srv = servidorFalso([UNO]);
    const conPrueba = vi.fn();
    const resultado = abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", cantidad: 1, conPrueba });
    await pasa();
    const prueba = card()?.querySelector<HTMLButtonElement>('.dlg-pie [data-accion="prueba"]');
    expect(prueba?.textContent).toBe(t("pagoSortearEnPrueba"));
    expect(prueba?.className).toBe("hoja-tono");
    expect(prueba?.dataset.ico).toBe("prueba");
    expect(card()?.querySelectorAll(".dlg-pie .dlg-main").length).toBe(1);
    await tocar(prueba);
    await expect(resultado).resolves.toBe(false);
    expect(conPrueba).toHaveBeenCalledTimes(1);
  });

  it("la tecla principal lleva su ícono antes del texto: celular para pagar y listo para Ya pagué", async () => {
    const srv = servidorFalso([UNO]);
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", cantidad: 51 });
    await pasa();
    expect(principal().dataset.accion).toBe("seguir");
    expect(principal().dataset.ico).toBe("celular");
    await cerrar();
    await abrir(servidorFalso());
    expect(principal().textContent).toBe(t("pagoYaPague"));
    expect(principal().dataset.ico).toBe("listo");
  });

  it("los otros paquetes, al lado de la principal, también son botones de tono con su ícono", async () => {
    const srv = servidorFalso([P10, P50]);
    await abrir(srv);
    const otro = boton("elegir");
    expect(otro?.className).toBe("hoja-tono");
    expect(otro?.dataset.ico).toBe("pago");
    expect(card()?.querySelector(".cl-secundario")).toBeNull();
  });

  it("sin conPrueba no hay Prueba en el pie, y Más detalles es un botón de tono con ícono", async () => {
    const srv = servidorFalso([UNO]);
    void abrirSumarSorteos(srv.compra, { correo: "a•••@gmail.com", cantidad: 1 });
    await pasa();
    expect(card()?.querySelector('.dlg-pie [data-accion="prueba"]')).toBeNull();
    expect(panel()?.querySelector("summary")?.dataset.ico).toBe("mas");
  });
});

describe("el total en la moneda de esta persona (VITE_PRECIOS_LOCALES)", () => {
  const renglon = (): string | undefined => card()?.querySelector("[data-usd]")?.textContent?.replaceAll("\u00a0", " ");
  const conLoQueBaja = async (): Promise<void> => {
    vi.useRealTimers();
    await import("../precios/linea");
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
    localStorage.setItem("tinkazo.moneda", "BOB");
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("prendido, debajo del contador va cuánto es más o menos, y sigue a la cantidad", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    await abrir(servidorFalso([SORTEO]));
    expect(renglon()).toBe("unos Bs 6");
    await tocar(lado("mas"));
    expect(renglon()).toBe("unos Bs 12");
    expect(principal().textContent).toBe("Seguir con 1 dólar");
    expect(card()?.querySelectorAll(".tm-abrir")).toHaveLength(1);
  });

  it("al pagar, los datos de la orden van solo en dólares", async () => {
    await conLoQueBaja();
    vi.stubEnv("VITE_PRECIOS_LOCALES", "1");
    await abrir(servidorFalso([SORTEO]));
    await tocar(principal());
    expect(panel()).not.toBeNull();
    expect(card()?.querySelector("[data-usd], .tm-elegir")).toBeNull();
  });

  it("apagado, queda como siempre", async () => {
    await conLoQueBaja();
    for (const v of [undefined, "0", "true"]) {
      vi.stubEnv("VITE_PRECIOS_LOCALES", v);
      await abrir(servidorFalso([SORTEO]));
      expect(principal().textContent).toBe("Seguir con 0,50 dólares");
      expect(card()?.innerHTML).not.toMatch(/data-usd|tm-/);
      await cerrar();
    }
  });
});
