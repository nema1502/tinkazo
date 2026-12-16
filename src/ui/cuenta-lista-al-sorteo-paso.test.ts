// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, t } from "../i18n";
import type { EstadoDeAlta, ReclamoDelRegalo, ResultadoDeAlta } from "../stellar/alta-api";
import type { EstadoOficial, ResultadoDeActivar } from "../stellar/wallet-pollar";
import {
  type AccesoDelPaso,
  type CuentaDelPaso,
  GUARDA_DE_TOQUE_MS,
  MARCA_CODIGO,
  type OpcionesDelPaso,
  abrirCuentaLista,
  aceptarClicsDePrueba,
} from "./cuenta-lista";

/**
 * «Dejá tu cuenta lista» abierto antes del primer sello oficial (`aPedido`, solo con `VITE_CUENTA_AL_SORTEO`), en jsdom y
 * contra una cuenta de mentira. Volver y Escape devuelven `false` en todo estado que no es el final, la página de atrás
 * vuelve a estar viva y el foco vuelve a Sellar la lista. Cerrar no corta lo que corre ni vota otra vez: reabrir el paso
 * no pide el voto ni el regalo por su cuenta. Sin `aPedido`, Escape y Volver como siempre.
 */

type Est = EstadoOficial;
const NUEVA: Est = { activacion: "falta", proteccion: "falta", correoConfirmado: false, tieneLlaves: false, unicoNavegador: true, correoDeLaCuenta: null };

/**
 * La cuenta de mentira. El voto se porta como el de la billetera: mientras uno está en vuelo, otro pedido se suma a ese
 * (`votos` cuenta los que empezaron de verdad). `soltarVoto` lo termina.
 */
function cuentaFalsa(inicial: Partial<Est> = {}) {
  const estado = { est: { ...NUEVA, ...inicial } as Est };
  let enVuelo: Promise<ResultadoDeActivar> | null = null;
  let soltar: (() => void) | null = null;
  const sim = {
    votos: 0,
    soltarVoto: (): void => soltar?.(),
  };
  const cuenta = {
    estadoOficial: vi.fn(async () => ({ ...estado.est })),
    activarCuenta: vi.fn((): Promise<ResultadoDeActivar> => {
      enVuelo ??= new Promise<ResultadoDeActivar>((r) => {
        sim.votos++;
        soltar = () => {
          estado.est = { ...estado.est, activacion: "lista" };
          r("activada");
        };
      }).finally(() => {
        enVuelo = null;
      });
      return enVuelo;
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
  return { cuenta, estado, sim };
}

const salidasFalsas = () => ({
  cerrarSesion: vi.fn(async () => undefined),
  pasarAPrueba: vi.fn(() => true),
  puedePasarAPrueba: vi.fn(() => true),
  entrarDeNuevo: vi.fn(),
});

const raiz = (): HTMLElement | null => document.querySelector(".cuenta-lista");
const principal = (): HTMLButtonElement => raiz()?.querySelector(".cl-principal") as HTMLButtonElement;
const visibles = (): HTMLButtonElement[] => [...(raiz()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.closest("[hidden]") && !b.hidden);
const boton = (texto: string): HTMLButtonElement => {
  const b = visibles().find((x) => x.textContent === texto);
  if (!b) throw new Error(`no hay botón "${texto}": ${visibles().map((x) => x.textContent).join(" | ")}`);
  return b;
};
const hay = (texto: string): boolean => visibles().some((x) => x.textContent === texto);
const titulo = (): string => raiz()?.querySelector(".cl-titulo")?.textContent ?? "";
const textoDe = (): string => raiz()?.textContent ?? "";
const pasa = (ms = GUARDA_DE_TOQUE_MS + 50): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
const esc = (): boolean => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

/** Abre el paso para el sello, en una compu, con el correo de la sesión, y espera la primera lectura. */
async function abrir(cuenta: CuentaDelPaso, o: Partial<OpcionesDelPaso> = {}) {
  const salidas = salidasFalsas();
  let resultado: boolean | null = null;
  const promesa = abrirCuentaLista(cuenta, salidas, {
    para: "sello",
    correo: "nora@gmail.com",
    celular: false,
    acceso: "libre",
    volverA: document.getElementById("btn-freeze"),
    ...o,
  });
  void promesa.then((v) => (resultado = v));
  await pasa();
  return { salidas, promesa, resultado: (): boolean | null => resultado };
}

beforeEach(() => {
  vi.useFakeTimers();
  setLang("es");
  aceptarClicsDePrueba(true);
  document.body.innerHTML = `<main id="pagina"><button id="btn-freeze">Sellar la lista</button></main>`;
  sessionStorage.clear();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(async () => {
  if (raiz()) {
    visibles().find((x) => x.textContent === t("acctSignOut"))?.click();
    await vi.advanceTimersByTimeAsync(20);
  }
  aceptarClicsDePrueba(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** El servidor de mentira con los sorteos de regalo sin pedir: `soltarRegalo` contesta el pedido. `tardaMs`, lo que demora en decir cómo está. */
function servidorConRegalo(tardaMs = 0) {
  const srv = { acceso: "ninguno" as EstadoDeAlta["acceso"], bienvenida: true };
  let soltarRegalo: (() => void) | null = null;
  const estadoDe = (): ResultadoDeAlta<EstadoDeAlta> => ({
    ok: true,
    datos: {
      acceso: srv.acceso,
      cuenta: "GAAA",
      abierta: false,
      pedido: null,
      sorteos: { quedan: srv.acceso === "ninguno" ? 0 : 3, proximoVence: null },
      orden: null,
      fondeo: "inmediato",
      ...(srv.bienvenida ? { bienvenida: { estado: "lista" as const, sorteos: 3 } } : {}),
    },
  });
  const reclamar = vi.fn(
    () =>
      new Promise<ResultadoDeAlta<ReclamoDelRegalo>>((r) => {
        soltarRegalo = () => {
          srv.acceso = "admin";
          srv.bienvenida = false;
          r({ ok: true, datos: { ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, regalo: "dado", sigue: "activar" } });
        };
      }),
  );
  const acceso: AccesoDelPaso = {
    estado: vi.fn(async () => {
      if (tardaMs) await new Promise((r) => setTimeout(r, tardaMs));
      return estadoDe();
    }),
    canjear: vi.fn(),
    reclamar,
    cuponGuardado: () => null,
    guardarCupon: vi.fn(),
    olvidarCupon: vi.fn(),
    refrescarCupo: vi.fn(),
    cuenta: () => "GAAA",
  };
  return { acceso, reclamar, soltarRegalo: (): void => (soltarRegalo as (() => void) | null)?.() };
}

describe("con aPedido, el paso se puede cerrar en todo estado", () => {
  it("una cuenta nueva: los textos de antes del primer sorteo, Volver y las dos salidas a la vista", async () => {
    const { cuenta } = cuentaFalsa();
    await abrir(cuenta, { aPedido: "sorteo" });
    expect(titulo()).toBe(t("csTitulo"));
    expect(principal().textContent).toBe(t("csBoton"));
    expect(textoDe()).toContain(t("csLinea"));
    expect(hay(t("clVolver"))).toBe(true);
    expect(hay(t("modeSwitchToTest"))).toBe(true);
    expect(hay(t("acctSignOut"))).toBe(true);
  });

  it("Volver devuelve false, la página de atrás vuelve a estar viva y el foco va a Sellar la lista", async () => {
    const { cuenta } = cuentaFalsa();
    const pagina = document.getElementById("pagina") as HTMLElement;
    const p = await abrir(cuenta, { aPedido: "sorteo" });
    expect(pagina.inert).toBe(true);
    boton(t("clVolver")).click();
    await expect(p.promesa).resolves.toBe(false);
    expect(raiz()).toBeNull();
    expect(pagina.inert).toBe(false);
    expect(pagina.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.id).toBe("btn-freeze");
  });

  it("Escape fuera del final devuelve false, también abierto como una entrada (el cupón al entrar)", async () => {
    for (const para of ["sello", "entrada", "entrada-con-lista"] as const) {
      const { cuenta } = cuentaFalsa();
      const p = await abrir(cuenta, { aPedido: "sorteo", para });
      esc();
      await expect(p.promesa, para).resolves.toBe(false);
      expect(raiz(), para).toBeNull();
    }
  });

  it("con otro (Tus dólares): Volver y Escape, con los textos de siempre", async () => {
    const { cuenta } = cuentaFalsa();
    const p = await abrir(cuenta, { aPedido: "otro", para: "entrada" });
    expect(titulo()).not.toBe(t("csTitulo"));
    expect(principal().textContent).toBe(t("clActivarBoton"));
    expect(hay(t("clVolver"))).toBe(true);
    esc();
    await expect(p.promesa).resolves.toBe(false);
  });

  it("al final, Escape sigue siendo Seguir si se abrió como una entrada, y Volver si se abrió para sellar", async () => {
    const lista = { activacion: "lista", proteccion: "lista" } as const;
    const entrada = await abrir(cuentaFalsa(lista).cuenta, { aPedido: "sorteo", para: "entrada", inicial: lista });
    esc();
    await expect(entrada.promesa).resolves.toBe(true);
    const sello = await abrir(cuentaFalsa(lista).cuenta, { aPedido: "sorteo", inicial: lista });
    esc();
    await expect(sello.promesa).resolves.toBe(false);
  });

  it("cerrar con un código mandado borra su marca, y al reabrir no dice que se recargó la página", async () => {
    const proteger = { activacion: "lista", proteccion: "falta" } as const;
    const { cuenta } = cuentaFalsa(proteger);
    await abrir(cuenta, { aPedido: "sorteo", inicial: proteger });
    expect(titulo()).toBe(t("csUltimo"));
    principal().click();
    await pasa();
    expect(cuenta.mandarCodigoDeProteccion).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA_CODIGO)).toBe("1");
    boton(t("clVolver")).click();
    await pasa();
    expect(sessionStorage.getItem(MARCA_CODIGO)).toBeNull();
    await abrir(cuenta, { aPedido: "sorteo", inicial: proteger });
    expect(textoDe()).not.toContain(t("clCodigoRecargado"));
    expect(titulo()).toBe(t("csUltimo"));
  });

  it("Volver con el voto en vuelo no lo corta, y reabrir no vota por su cuenta: con otro toque se suma al mismo voto", async () => {
    const { cuenta, sim } = cuentaFalsa();
    await abrir(cuenta, { aPedido: "sorteo" });
    principal().click();
    await pasa();
    expect(sim.votos).toBe(1);
    expect(principal().textContent).toBe(t("csHaciendo"));
    // Lo que gira se dice una vez: el pie no repite el botón con otras palabras.
    expect(raiz()?.querySelector(".cl-estado")?.classList.contains("sr-only")).toBe(true);
    boton(t("clVolver")).click();
    await pasa();
    await abrir(cuenta, { aPedido: "sorteo" });
    await pasa(5_000);
    expect(cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    principal().click();
    await pasa();
    expect(cuenta.activarCuenta).toHaveBeenCalledTimes(2);
    expect(sim.votos).toBe(1);
    sim.soltarVoto();
    await pasa();
    expect(titulo()).toBe(t("csUltimo"));
  });

  it("Volver con el regalo pedido: el servidor termina una vez, y al reabrir el paso no lo vuelve a pedir", async () => {
    const { cuenta } = cuentaFalsa();
    const { acceso, reclamar, soltarRegalo } = servidorConRegalo();
    await abrir(cuenta, { aPedido: "sorteo", acceso });
    expect(principal().textContent).toBe(t("csBoton"));
    expect(principal().dataset.accion).toBe("reclamar");
    principal().click();
    await pasa();
    expect(reclamar).toHaveBeenCalledTimes(1);
    boton(t("clVolver")).click();
    await pasa();
    soltarRegalo();
    await pasa();
    await abrir(cuenta, { aPedido: "sorteo", acceso });
    await pasa(2_000);
    expect(principal().dataset.accion).toBe("activar");
    expect(principal().textContent).toBe(t("csBoton"));
    expect(reclamar).toHaveBeenCalledTimes(1);
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("una cuenta nueva con el regalo: el título no cambia a mitad de la preparación", async () => {
    const { cuenta, sim } = cuentaFalsa();
    // Con el wifi de un evento el servidor tarda: en ese hueco la cuenta ya existe y el paso la sigue preparando.
    const { acceso, soltarRegalo } = servidorConRegalo(1_000);
    await abrir(cuenta, { aPedido: "sorteo", acceso });
    await pasa(1_500);
    const titulos = [titulo()];
    const mirar = async (ms: number): Promise<void> => {
      for (let i = 0; i < ms; i += 50) {
        await pasa(50);
        if (titulo() !== titulos.at(-1)) titulos.push(titulo());
      }
    };
    principal().click();
    await mirar(500);
    soltarRegalo();
    await mirar(2_000);
    expect(sim.votos).toBe(1);
    sim.soltarVoto();
    await mirar(5_000);
    expect(titulos).toEqual([t("csTitulo"), t("csUltimo")]);
  });

  it("el enlace de ayuda del bloqueo nombra lo mismo que su botón", async () => {
    const proteger = { activacion: "lista", proteccion: "falta" } as const;
    await abrir(cuentaFalsa(proteger).cuenta, { aPedido: "sorteo", inicial: proteger, celular: true, puedeUsarDesbloqueo: async () => true });
    await pasa();
    expect(principal().textContent).toBe(t("csBloqueoCel"));
    expect(raiz()?.querySelector("summary")?.textContent).toBe(t("csQueEsBloqueo"));
  });
});

describe("sin aPedido, el paso de siempre", () => {
  it("una cuenta nueva no tiene Volver, y Escape no lo cierra: lleva el foco a las salidas", async () => {
    const { cuenta } = cuentaFalsa();
    const p = await abrir(cuenta);
    expect(titulo()).not.toBe(t("csTitulo"));
    expect(hay(t("clVolver"))).toBe(false);
    esc();
    await pasa();
    expect(p.resultado()).toBeNull();
    expect(raiz()).not.toBeNull();
    expect(document.activeElement?.textContent).toBe(t("modeSwitchToTest"));
  });

  it("al cerrar sesión con un código mandado, la marca queda como siempre", async () => {
    const proteger = { activacion: "lista", proteccion: "falta" } as const;
    const { cuenta } = cuentaFalsa(proteger);
    await abrir(cuenta, { inicial: proteger });
    principal().click();
    await pasa();
    expect(sessionStorage.getItem(MARCA_CODIGO)).toBe("1");
    boton(t("acctSignOut")).click();
    await pasa();
    expect(raiz()).toBeNull();
    expect(sessionStorage.getItem(MARCA_CODIGO)).toBe("1");
  });

  it("el enlace de ayuda del bloqueo es el de siempre", async () => {
    const proteger = { activacion: "lista", proteccion: "falta" } as const;
    await abrir(cuentaFalsa(proteger).cuenta, { inicial: proteger, celular: true, puedeUsarDesbloqueo: async () => true });
    await pasa();
    expect(raiz()?.querySelector("summary")?.textContent).toBe(t("clQueEsDesbloqueo"));
  });
});
