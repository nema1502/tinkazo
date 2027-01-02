// @vitest-environment jsdom
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import type { LecturaDePago } from "../stellar/pagos";
import type { DatosDelPago, Preparacion } from "../stellar/pagos-envio";
import type { LectorDePagos } from "../stellar/pagos-red";
import { type Billetera, type ContextoDePago, type Dependencias, type PagoSolo, type ResultadoDelPremio, pagarPremioEn } from "./pagar-premio";
import { montarGanadores } from "./panel-ganadores";

/**
 * Pagar premio con el pago en duda o en camino: Pagar y Otro monto no se ven, queda Volver a mirar, que solo pregunta a la
 * red, y la fila del panel no dice Pendiente. Todo con la cuenta, la red y la billetera de mentira: nada se firma ni se manda.
 */

const cuentaNueva = (): string => Keypair.random().publicKey();
const [ORG, GANA] = [cuentaNueva(), cuentaNueva()];
const ACTIVO = { code: "USDC", issuer: cuentaNueva() };
const HASH = "ab".repeat(32);
const XDR = "AAAAAgAAAAArmado";
const DESDE = 1_800_000_000;
const NOTA = "tk:premio:777:0";
const SORTEO = 1_793_000_000;
const FILA = { puesto: 0, cuenta: GANA, nombre: "Equipo Cohete", nota: NOTA };
const PAGADO: LecturaDePago = { tipo: "pagado", hash: HASH, monto: "50.0000000", cuando: DESDE + 60, de: ORG };
/** El costo de cada envío de la cuenta que paga sola: 0,50 a la cuenta de cobros. */
const COSTO_ENVIO = { stroops: 5_000_000n, destino: cuentaNueva() };

interface Opciones {
  pago?: ResultadoDelPremio;
  /** Si un pago de ese premio con la cuenta todavía puede entrar. Sin esto, la cuenta no lo dice. */
  enCamino?: (nota: string) => boolean;
  /** Sin la cuenta que paga sola: la billetera de siempre, que firma adentro. */
  sinSola?: boolean;
}

/** Dependencias de mentira, con quién fue llamado. `buscar` contesta que no hay pago salvo que se le diga otra cosa. */
function armar(o: Opciones = {}): {
  deps: Dependencias;
  buscar: ReturnType<typeof vi.fn>;
  preparar: ReturnType<typeof vi.fn>;
  mandar: ReturnType<typeof vi.fn>;
  firmar: ReturnType<typeof vi.fn>;
  pagar: ReturnType<typeof vi.fn>;
} {
  const buscar = vi.fn(async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }));
  const preparar = vi.fn(async (d: DatosDelPago): Promise<Preparacion> => ({ ok: true, xdr: XDR, nota: NOTA, monto: d.monto }));
  const mandar = vi.fn(async () => ({ ok: false as const, rechazo: "sin-respuesta" as const, codigos: [] }));
  const firmar = vi.fn(async () => "firmado");
  const pagar = vi.fn(async (): Promise<ResultadoDelPremio> => o.pago ?? { estado: "incierto" });
  const sola: PagoSolo = { costo: COSTO_ENVIO, saldo: async () => 100n * 10_000_000n, pagar, ...(o.enCamino ? { enCamino: o.enCamino } : {}) };
  const billetera: Billetera = {
    direccion: ORG,
    firmaAdentro: true,
    ...(o.sinSola ? {} : { mandaSola: sola }),
    red: async () => null,
    firmar,
  };
  return { deps: { buscar, preparar, mandar, billetera }, buscar, preparar, mandar, firmar, pagar };
}

function contexto(dep: { deps: Dependencias }, extra: Partial<ContextoDePago> = {}): ContextoDePago {
  return {
    red: "mainnet",
    raffleId: "777",
    premio: "Beca de 50 USDC",
    activo: ACTIVO,
    pagadoras: new Set<string>([ORG]),
    desde: DESDE,
    esperaMs: 60_000,
    dependencias: async () => dep.deps,
    destinoDe: (puesto) => (puesto === FILA.puesto ? GANA : null),
    ...extra,
  };
}

/** El formulario abierto debajo de una fila, y las veces que avisó que cambió el estado del pago. */
function abrir(dep: { deps: Dependencias }, extra: Partial<ContextoDePago> = {}): { caja: HTMLElement; form: HTMLFormElement; cambios: number[] } {
  const caja = document.createElement("div");
  document.body.append(caja);
  const cambios: number[] = [];
  pagarPremioEn(contexto(dep, extra))(FILA, caja, () => undefined, () => cambios.push(1));
  return { caja, form: caja.querySelector("form") as HTMLFormElement, cambios };
}

const enviar = (form: HTMLFormElement): void => void form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
const botonCon = (caja: HTMLElement, rotulo: string): HTMLButtonElement | undefined =>
  [...caja.querySelectorAll("button")].find((b) => b.textContent === rotulo);
const q = <T extends HTMLElement>(caja: HTMLElement, sel: string): T => caja.querySelector(sel) as T;
const mensaje = (caja: HTMLElement): string => q(caja, ".gan-msg").textContent ?? "";
const principal = (caja: HTMLElement): HTMLButtonElement => q<HTMLButtonElement>(caja, "button[type=submit]");
const visible = (e: HTMLElement | null | undefined): boolean => !!e && !e.hidden && !e.closest("[hidden]");

const DUDA = "No sabemos si el pago salió. No vuelvas a pagar: lo estamos revisando.";
const EN_CAMINO = "Ya hay un pago de este premio en camino. No pagues de nuevo.";
const NO_SALIO = "Ese pago no salió. Podés volver a intentarlo.";
const SIN_RED = "Todavía no sabemos si salió. No vuelvas a pagar. Tocá Volver a mirar en un rato.";

beforeEach(() => {
  document.body.replaceChildren();
  setLang("es");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("en la duda, no se sabe si el pago salió", () => {
  it("Pagar no se ve: queda el aviso y Volver a mirar como único botón principal", async () => {
    const dep = armar({ pago: { estado: "incierto" } });
    const { caja, form } = abrir(dep);
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(form);
    await vi.waitFor(() => expect(mensaje(caja)).toBe(DUDA));
    expect(visible(principal(caja))).toBe(false);
    expect(principal(caja).disabled).toBe(true);
    expect(visible(botonCon(caja, "Otro monto"))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
    // Un Enter con Pagar escondido no arma otro pago.
    enviar(form);
    await Promise.resolve();
    expect(dep.pagar).toHaveBeenCalledTimes(1);
  });

  it("con la billetera de siempre, que firma adentro, también se esconde Firmar y pagar", async () => {
    const dep = armar({ sinSola: true });
    const { caja, form } = abrir(dep);
    expect(visible(principal(caja))).toBe(true);
    enviar(form);
    await vi.waitFor(() => expect(mensaje(caja)).toContain("No supimos si el pago salió"));
    expect(visible(principal(caja))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
    expect(dep.mandar).toHaveBeenCalledTimes(1);
    // Cuando la red dice con certeza que no está, vuelve el formulario de siempre.
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(visible(principal(caja))).toBe(true));
    expect(principal(caja).disabled).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(false);
  });

  it("al resolverse como que no salió, vuelven Pagar y Otro monto y se esconde Volver a mirar", async () => {
    const dep = armar({ pago: { estado: "incierto" } });
    const { caja, form } = abrir(dep);
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(form);
    await vi.waitFor(() => expect(mensaje(caja)).toBe(DUDA));
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(NO_SALIO));
    expect(visible(principal(caja))).toBe(true);
    expect(principal(caja).disabled).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(false);
  });
});

describe("un pago de este premio en camino, con la cuenta que todavía puede entrar", () => {
  it("no hay Pagar ni Otro monto, y sí Volver a mirar como botón principal", async () => {
    const dep = armar({ enCamino: () => true });
    const { caja } = abrir(dep);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    expect(visible(principal(caja))).toBe(false);
    expect(principal(caja).disabled).toBe(true);
    expect(visible(botonCon(caja, "Otro monto"))).toBe(false);
    expect(visible(q(caja, ".gan-otra"))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
  });

  it("Volver a mirar solo pregunta a la red: no arma, no firma ni manda nada", async () => {
    const dep = armar({ enCamino: () => true });
    const { caja } = abrir(dep);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(SIN_RED));
    // Preguntó una vez, por la nota de ese premio y la cuenta de quien ganó, y nada más.
    expect(dep.buscar).toHaveBeenCalledTimes(1);
    expect(dep.buscar.mock.calls[0]?.[0]).toMatchObject({ destino: GANA, nota: NOTA, desde: DESDE });
    expect(dep.preparar).not.toHaveBeenCalled();
    expect(dep.pagar).not.toHaveBeenCalled();
    expect(dep.firmar).not.toHaveBeenCalled();
    expect(dep.mandar).not.toHaveBeenCalled();
    // Con la marca todavía viva sigue frenado.
    expect(visible(principal(caja))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
  });

  it("si el pago aparece en la red, queda pagado sin pagar otra vez", async () => {
    const dep = armar({ enCamino: () => true });
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => PAGADO);
    const { caja } = abrir(dep);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe("Listo, el pago salió."));
    expect(visible(principal(caja))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(false);
    expect(dep.pagar).not.toHaveBeenCalled();
  });

  it("al vencer la marca y decir la red que no entró, vuelve el formulario de siempre", async () => {
    let vivo = true;
    const dep = armar({ enCamino: () => vivo });
    const { caja } = abrir(dep);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    vivo = false;
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(NO_SALIO));
    expect(visible(principal(caja))).toBe(true);
    expect(principal(caja).disabled).toBe(false);
    expect(visible(botonCon(caja, "Otro monto"))).toBe(true);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(false);
    expect(q(caja, ".gan-explica").textContent).toContain("Pagás a Equipo Cohete");
    expect(dep.pagar).not.toHaveBeenCalled();
  });

  it("avisa al panel cuando el pago pasa a estar en camino y cuando deja de estarlo", async () => {
    let vivo = true;
    const dep = armar({ enCamino: () => vivo });
    const { caja, cambios } = abrir(dep);
    await vi.waitFor(() => expect(cambios).toHaveLength(1));
    vivo = false;
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(cambios).toHaveLength(2));
  });

  it("si la marca vence pero la red no contesta, sigue frenado hasta que la red diga que no entró", async () => {
    let vivo = true;
    const dep = armar({ enCamino: () => vivo });
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => ({ tipo: "sin-consulta" }));
    const { caja } = abrir(dep);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    vivo = false;
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(SIN_RED));
    // El mensaje pide no pagar y tocar Volver a mirar: ese es el botón que queda, y Pagar no se ve.
    expect(visible(principal(caja))).toBe(false);
    expect(principal(caja).disabled).toBe(true);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
    expect(visible(botonCon(caja, "Otro monto"))).toBe(false);
    expect(visible(q(caja, ".gan-otra"))).toBe(false);
    // Repintar (cambiar de idioma) con la marca ya vencida no devuelve Pagar sin preguntar.
    setLang("en");
    setLang("es");
    expect(visible(principal(caja))).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(true);
    // Recién cuando la red dice que no está, vuelve el formulario.
    dep.buscar.mockImplementation(async (): Promise<LecturaDePago> => ({ tipo: "no-hay" }));
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(NO_SALIO));
    expect(visible(principal(caja))).toBe(true);
    expect(principal(caja).disabled).toBe(false);
    expect(visible(botonCon(caja, "Volver a mirar"))).toBe(false);
    expect(dep.buscar).toHaveBeenCalledTimes(2);
    expect(dep.preparar).not.toHaveBeenCalled();
    expect(dep.pagar).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ la fila del panel */

/** El panel de un solo premio, con el manejador de pagos de verdad y las dependencias de mentira. */
function montarPanel(dep: { deps: Dependencias }, lector: LectorDePagos): { raiz: HTMLElement; fila: HTMLElement } {
  const raiz = document.createElement("section");
  document.body.append(raiz);
  montarGanadores(raiz, {
    red: "mainnet",
    raffleId: "777",
    premio: "Beca de 50 USDC",
    activo: ACTIVO,
    ganadores: [{ puesto: 0, entrada: GANA }],
    sorteoEn: SORTEO,
    desde: DESDE,
    pagadoras: new Set([ORG]),
    lector,
    ahora: () => SORTEO + 3600,
    etiquetaDe: () => "Equipo Cohete",
    pagar: pagarPremioEn(contexto(dep)),
  });
  return { raiz, fila: raiz.querySelector(".gan-fila") as HTMLElement };
}

const chip = (fila: HTMLElement): HTMLElement => fila.querySelector(".gan-est") as HTMLElement;
const sinPago: LectorDePagos = async () => ({ tipo: "no-hay" });

describe("la fila de esa persona en el panel", () => {
  it("con el pago en duda dice Sin confirmar, y al resolverse vuelve a Pendiente", async () => {
    const dep = armar({ pago: { estado: "incierto" } });
    const { fila } = montarPanel(dep, sinPago);
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Pendiente"));
    (fila.querySelector(".gan-pagar") as HTMLButtonElement).click();
    const caja = fila.querySelector(".gan-pago") as HTMLElement;
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(q(caja, "form"));
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Sin confirmar"));
    expect(chip(fila).classList.contains("sin-consulta")).toBe(true);
    expect(chip(fila).classList.contains("pendiente")).toBe(false);
    // Cerrar el formulario no cambia lo que dice la fila: el pago sigue en duda.
    (fila.querySelector(".gan-pagar") as HTMLButtonElement).click();
    expect(chip(fila).textContent).toBe("Sin confirmar");
    // Se vuelve a abrir, la red dice que ese pago no está y la fila vuelve a Pendiente.
    (fila.querySelector(".gan-pagar") as HTMLButtonElement).click();
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Pendiente"));
    expect(chip(fila).classList.contains("pendiente")).toBe(true);
  });

  it("con un pago en camino, sin abrir el formulario, dice Sin confirmar, y al vencer la marca vuelve a Pendiente", async () => {
    let vivo = true;
    const dep = armar({ enCamino: () => vivo });
    const { raiz, fila } = montarPanel(dep, sinPago);
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Sin confirmar"));
    expect(chip(fila).classList.contains("sin-consulta")).toBe(true);
    // Pagar premio sigue ahí para abrir el formulario, que muestra el aviso y Volver a mirar.
    expect(visible(fila.querySelector(".gan-pagar"))).toBe(true);
    vivo = false;
    (raiz.querySelector(".gan-actualizar") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Pendiente"));
    expect(chip(fila).classList.contains("pendiente")).toBe(true);
  });

  it("un premio ya pagado dice Pagado, aunque la marca siga viva", async () => {
    const dep = armar({ enCamino: () => true });
    const { fila } = montarPanel(dep, async () => PAGADO);
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Pagado"));
    expect(chip(fila).classList.contains("pagado")).toBe(true);
  });

  it("sin pago en duda ni en camino, o sin quien lo pregunte, dice Pendiente como siempre", async () => {
    const { fila } = montarPanel(armar({ enCamino: () => false }), sinPago);
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Pendiente"));
    const raiz = document.createElement("section");
    document.body.append(raiz);
    montarGanadores(raiz, {
      red: "mainnet",
      raffleId: "777",
      premio: "",
      activo: ACTIVO,
      ganadores: [{ puesto: 0, entrada: GANA }],
      sorteoEn: SORTEO,
      desde: DESDE,
      pagadoras: new Set([ORG]),
      lector: sinPago,
      ahora: () => SORTEO + 3600,
      etiquetaDe: () => undefined,
    });
    await vi.waitFor(() => expect(raiz.querySelector(".gan-est")?.textContent).toBe("Pendiente"));
  });

  it("en inglés dice Not confirmed", async () => {
    setLang("en");
    const { fila } = montarPanel(armar({ enCamino: () => true }), sinPago);
    await vi.waitFor(() => expect(chip(fila).textContent).toBe("Not confirmed"));
    setLang("es");
    expect(chip(fila).textContent).toBe("Sin confirmar");
  });

  it("sin pagar con Google en la red principal no pregunta por la billetera: la fila queda como siempre", async () => {
    const manejador = pagarPremioEn({
      red: "testnet",
      raffleId: "777",
      premio: "Beca de 50 USDC",
      activo: ACTIVO,
      pagadoras: new Set([ORG]),
      desde: DESDE,
    });
    expect(await manejador.sinConfirmar?.(FILA)).toBe(false);
  });

  it.each(["", "piloto", "1"])("si la página vuelve a otra cuenta, la fila mira el pago en camino con la cuenta del formulario: sigue Sin confirmar (#647, ingreso propio %j)", async (ingreso) => {
    vi.stubEnv("VITE_INGRESO_PROPIO", ingreso);
    const dep = armar({ enCamino: () => true });
    let deps: Dependencias = dep.deps;
    const manejador = pagarPremioEn(contexto(dep, { dependencias: async () => deps }));
    const caja = document.createElement("div");
    document.body.append(caja);
    manejador(FILA, caja, () => undefined, () => undefined);
    await vi.waitFor(() => expect(q(caja, ".gan-explica").textContent).toBe(EN_CAMINO));
    // La página volvió a la sesión propia: ya no hay billetera activa.
    deps = { ...dep.deps, billetera: null };
    expect(await manejador.sinConfirmar?.(FILA)).toBe(true);
    // O la página está con otra cuenta que paga sola y que no sabe de ese pago: tampoco parece segura para pagar otra vez.
    deps = armar({ enCamino: () => false }).deps;
    expect(await manejador.sinConfirmar?.(FILA)).toBe(true);
  });
});

/* ------------------------------------------- lo que el panel sabe para soltar la cuenta */

describe("si el pago todavía necesita la cuenta que paga (#647)", () => {
  it("un pago sin respuesta sigue en uso cuando avisa, y deja de estarlo cuando la red dice que no está", async () => {
    const dep = armar({ pago: { estado: "incierto" } });
    const caja = document.createElement("div");
    document.body.append(caja);
    const manejador = pagarPremioEn(contexto(dep));
    const alTerminar: boolean[] = [];
    manejador(FILA, caja, () => void alTerminar.push(manejador.enUso?.(FILA) ?? false), () => undefined);
    expect(manejador.enUso?.(FILA)).toBe(false);
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(q<HTMLFormElement>(caja, "form"));
    await vi.waitFor(() => expect(mensaje(caja)).toBe(DUDA));
    expect(alTerminar).toEqual([true]);
    expect([manejador.enUso?.(FILA), manejador.pagado?.(FILA)]).toEqual([true, false]);
    botonCon(caja, "Volver a mirar")?.click();
    await vi.waitFor(() => expect(mensaje(caja)).toBe(NO_SALIO));
    expect(manejador.enUso?.(FILA)).toBe(false);
  });

  it("un pago que salió ya no está en uso cuando avisa", async () => {
    const dep = armar({ pago: { estado: "salio", hash: HASH } });
    const caja = document.createElement("div");
    document.body.append(caja);
    const manejador = pagarPremioEn(contexto(dep));
    expect(manejador.enUso).toBeTypeOf("function");
    const alTerminar: boolean[] = [];
    manejador(FILA, caja, () => void alTerminar.push(manejador.enUso?.(FILA) ?? true), () => undefined);
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(q<HTMLFormElement>(caja, "form"));
    await vi.waitFor(() => expect(alTerminar).toHaveLength(1));
    expect(alTerminar).toEqual([false]);
    expect(manejador.pagado?.(FILA)).toBe(true);
  });

  it.each(["", "piloto", "1"])("con el formulario cerrado mientras se paga, avisa al panel cuando el pago termina aunque no haya salido (ingreso propio %j)", async (ingreso) => {
    vi.stubEnv("VITE_INGRESO_PROPIO", ingreso);
    const dep = armar({ pago: { estado: "no-salio", motivo: "cancelado" } });
    const caja = document.createElement("div");
    document.body.append(caja);
    const manejador = pagarPremioEn(contexto(dep));
    const cambios: boolean[] = [];
    manejador(FILA, caja, () => undefined, () => void cambios.push(manejador.enUso?.(FILA) ?? true));
    await vi.waitFor(() => expect(visible(botonCon(caja, "Pagar"))).toBe(true));
    enviar(q<HTMLFormElement>(caja, "form"));
    // Cancelar mientras se manda.
    caja.replaceChildren();
    await vi.waitFor(() => expect(cambios).toHaveLength(1));
    expect(cambios).toEqual([false]);
    expect(dep.pagar).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------- mientras cambian los costos */

describe("mientras se pregunta cuánto cuesta el envío", () => {
  const NUEVO = { ...COSTO_ENVIO, stroops: 12_000_000n };
  /** Una cuenta que paga sola y que todavía no sabe cuál de los dos costos vale. La prueba suelta la respuesta. */
  function preguntando(): { dep: ReturnType<typeof armar>; contestar: (c: typeof NUEVO | null) => void; fallar: () => void; preguntas: () => number } {
    const dep = armar({ pago: { estado: "salio", hash: HASH } });
    let contestar: (c: typeof NUEVO | null) => void = () => undefined;
    let fallar: () => void = () => undefined;
    const confirmarCosto = vi.fn(
      (_quedan?: unknown) =>
        new Promise<typeof NUEVO | null>((si, no) => {
          contestar = si;
          fallar = () => no(new Error("corte"));
        }),
    );
    const b = dep.deps.billetera as Billetera;
    dep.deps = { ...dep.deps, billetera: { ...b, mandaSola: { ...(b.mandaSola as PagoSolo), costo: NUEVO, confirmarCosto } } };
    return { dep, contestar: (c) => contestar(c), fallar: () => fallar(), preguntas: () => confirmarCosto.mock.calls.length };
  }
  const abierto = async (dep: ReturnType<typeof armar>): Promise<{ caja: HTMLElement; form: HTMLFormElement }> => {
    const x = abrir(dep);
    await vi.waitFor(() => expect(visible(q(x.caja, ".gan-google"))).toBe(true));
    return x;
  };

  it("ya se ve el pago con la cuenta, sin el campo del monto, con Pagar apagado y sin decir ningún costo", async () => {
    const { dep } = preguntando();
    const { caja, form } = await abierto(dep);
    expect(caja.querySelector("input[inputmode=decimal]")).toBeNull();
    expect(visible(principal(caja))).toBe(true);
    expect(principal(caja).disabled).toBe(true);
    expect(mensaje(caja)).toBe("Un momento…");
    expect(visible(q(caja, ".gan-explica"))).toBe(false);
    enviar(form);
    await new Promise((r) => setTimeout(r, 0));
    expect(dep.buscar).not.toHaveBeenCalled();
    expect(dep.pagar).not.toHaveBeenCalled();
  });

  it("dice el costo que vale y paga con ese, sin volver a preguntar al tocar Pagar", async () => {
    const x = preguntando();
    const { caja, form } = await abierto(x.dep);
    x.contestar(COSTO_ENVIO);
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    expect(mensaje(caja)).toBe("");
    expect(q(caja, ".gan-explica").textContent).toContain("0,50");
    enviar(form);
    await vi.waitFor(() => expect(x.dep.pagar).toHaveBeenCalledTimes(1));
    // Lo que se arma lleva el costo que se vio, aunque la billetera se haya leído de nuevo con el otro.
    expect(x.dep.preparar.mock.calls[0]?.[0]).toMatchObject({ costo: COSTO_ENVIO });
    expect(x.preguntas()).toBe(1);
  });

  it("pregunta con los premios de ese sorteo que faltan pagar, y sin el monto de alguno no dice cuánto suman", async () => {
    const con = async (extra: Partial<ContextoDePago>): Promise<unknown> => {
      const { dep } = preguntando();
      abrir(dep, extra);
      const lector = dep.deps.billetera?.mandaSola?.confirmarCosto as ReturnType<typeof vi.fn>;
      await vi.waitFor(() => expect(lector).toHaveBeenCalledTimes(1));
      return lector.mock.calls[0]?.[0];
    };
    expect(await con({})).toEqual({ total: 500_000_000n, cuantos: 1 });
    // La propia fila no se cuenta dos veces.
    expect(await con({ faltan: () => [0, 1, 2] })).toEqual({ total: 1_500_000_000n, cuantos: 3 });
    expect(await con({ faltan: () => [0, 1], premio: "1.er premio: 50 USDC, 2.º premio: 20 USDC" })).toEqual({ total: 700_000_000n, cuantos: 2 });
    expect(await con({ faltan: () => [0, 1], premio: "1.er premio: 50 USDC, 2.º premio: Una torta" })).toBeUndefined();
    expect(await con({ premio: "Una torta" })).toBeUndefined();
  });

  it("si no se pudo preguntar, vale el de ahora y se puede pagar", async () => {
    const x = preguntando();
    const { caja } = await abierto(x.dep);
    x.fallar();
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    expect(q(caja, ".gan-explica").textContent).toContain("1,20");
  });

  it("si no contestó al abrir, vuelve a preguntar al tocar Pagar: si es el mismo, paga en ese toque", async () => {
    const x = preguntando();
    const { caja, form } = await abierto(x.dep);
    x.contestar(null);
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    enviar(form);
    await vi.waitFor(() => expect(x.preguntas()).toBe(2));
    expect(x.dep.preparar).not.toHaveBeenCalled();
    x.contestar(NUEVO);
    await vi.waitFor(() => expect(x.dep.pagar).toHaveBeenCalledTimes(1));
    expect(x.dep.preparar.mock.calls[0]?.[0]).toMatchObject({ costo: NUEVO });
  });

  it("y si es otro, lo muestra sin pagar nada, y paga con ese en el toque que sigue", async () => {
    const x = preguntando();
    const { caja, form } = await abierto(x.dep);
    x.fallar();
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    enviar(form);
    await vi.waitFor(() => expect(x.preguntas()).toBe(2));
    x.contestar(COSTO_ENVIO);
    await vi.waitFor(() => expect(mensaje(caja)).toBe("Todavía no se pagó. El envío cuesta 0,50. Tocá Pagar otra vez."));
    expect(q(caja, ".gan-explica").textContent).toContain("0,50");
    expect(x.dep.preparar).not.toHaveBeenCalled();
    setLang("en");
    expect(mensaje(caja)).toBe("It hasn't been paid yet. Sending it costs 0.50. Tap Pay again.");
    enviar(form);
    await vi.waitFor(() => expect(x.dep.pagar).toHaveBeenCalledTimes(1));
    expect(x.dep.preparar.mock.calls[0]?.[0]).toMatchObject({ costo: COSTO_ENVIO });
    expect(x.preguntas()).toBe(2);
  });

  it("sin respuesta tampoco al tocar, paga con el que se ve: la billetera pregunta de nuevo antes de la firma", async () => {
    const x = preguntando();
    const { caja, form } = await abierto(x.dep);
    x.fallar();
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    enviar(form);
    await vi.waitFor(() => expect(x.preguntas()).toBe(2));
    x.fallar();
    await vi.waitFor(() => expect(x.dep.pagar).toHaveBeenCalledTimes(1));
    expect(x.dep.preparar.mock.calls[0]?.[0]).toMatchObject({ costo: NUEVO });
  });

  it("un costo que ya no se puede pagar se pregunta otra vez en el toque que sigue, sin recargar la página", async () => {
    const x = preguntando();
    const { caja, form } = await abierto(x.dep);
    x.contestar(NUEVO);
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    x.dep.pagar.mockResolvedValueOnce({ estado: "no-salio", motivo: "ahora-no" });
    enviar(form);
    await vi.waitFor(() => expect(mensaje(caja)).toContain("Ahora no se puede pagar desde esta cuenta"));
    expect(x.preguntas()).toBe(1);
    enviar(form);
    await vi.waitFor(() => expect(x.preguntas()).toBe(2));
    x.contestar(COSTO_ENVIO);
    await vi.waitFor(() => expect(mensaje(caja)).toContain("El envío cuesta 0,50"));
    enviar(form);
    await vi.waitFor(() => expect(x.dep.pagar).toHaveBeenCalledTimes(2));
    expect(x.dep.preparar.mock.calls[1]?.[0]).toMatchObject({ costo: COSTO_ENVIO });
  });

  it("si con el que vale no alcanza el saldo, dice lo que falta y no pide tocar Pagar", async () => {
    const x = preguntando();
    const b = x.dep.deps.billetera as Billetera;
    x.dep.deps = { ...x.dep.deps, billetera: { ...b, mandaSola: { ...(b.mandaSola as PagoSolo), costo: COSTO_ENVIO, saldo: async () => 505_000_000n } } };
    const { caja, form } = await abierto(x.dep);
    x.fallar();
    await vi.waitFor(() => expect(principal(caja).disabled).toBe(false));
    enviar(form);
    await vi.waitFor(() => expect(x.preguntas()).toBe(2));
    x.contestar(NUEVO);
    await vi.waitFor(() => expect(visible(q(caja, ".gan-falta"))).toBe(true));
    expect(mensaje(caja)).toBe("");
    expect(visible(principal(caja))).toBe(false);
    expect(x.dep.preparar).not.toHaveBeenCalled();
  });
});
