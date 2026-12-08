// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, t } from "../i18n";
import type { CanjeDeCupon, EstadoDeAlta, ReclamoDelRegalo, ResultadoDeAlta } from "../stellar/alta-api";
import { TRAS_EL_VOTO_MS, VOTO_EN_VUELO_MS } from "../stellar/activacion-intento";
import type { EstadoOficial, OpcionesDeActivar, ResultadoDeActivar } from "../stellar/wallet-pollar";
import {
  type AccesoDelPaso,
  type CuentaDelPaso,
  ESPERA_DEL_TOQUE_MS,
  ESPERA_SIN_SALIDA_MS,
  GUARDA_DE_TOQUE_MS,
  aceptarClicsDePrueba,
  abrirCuentaLista,
} from "./cuenta-lista";

/**
 * El toque con su hora (issue 295), en jsdom con relojes falsos y una cuenta y un servidor de mentira: sin red. Cada toque
 * que activa (Activar mi cuenta, Activar con mi cupón, Probar de nuevo) arma su hora límite, la pasa hasta la activación, y
 * cada espera que dispara termina antes de esa hora, con lo suyo o con su texto: nada gira a los 44 segundos. La cuenta de
 * mentira respeta la hora como la de verdad: antes del voto no vota pasada la hora menos 20 segundos, y después del voto
 * devuelve pendiente a los 20 segundos o a la hora, lo primero.
 */

type Est = EstadoOficial;
const NUEVA: Est = { activacion: "falta", proteccion: "lista", correoConfirmado: false, tieneLlaves: false, unicoNavegador: true, correoDeLaCuenta: null };
const CODIGO = "K7M29QXA4HTR";
const ok = <T>(datos: T): ResultadoDeAlta<T> => ({ ok: true, datos });
const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);
const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** El servidor de las altas, de mentira: da el acceso con el regalo o con el cupón. */
function servidorFalso(o: { regalo?: boolean; acceso?: EstadoDeAlta["acceso"]; guardado?: string | null } = {}) {
  const s = {
    acceso: o.acceso ?? ("ninguno" as EstadoDeAlta["acceso"]),
    guardado: o.guardado ?? null,
    /** Lo que contesta cada pedido del estado (el primero es el 1), en lugar del de verdad. */
    estadoImpl: null as null | ((n: number) => Promise<ResultadoDeAlta<EstadoDeAlta>> | null),
    reclamarImpl: null as null | (() => Promise<ResultadoDeAlta<ReclamoDelRegalo>>),
    pedidosDelEstado: 0,
  };
  const estadoDe = (): EstadoDeAlta => ({
    acceso: s.acceso,
    cuenta: "GAAA",
    abierta: false,
    pedido: null,
    sorteos: { quedan: s.acceso === "ninguno" ? 0 : 3, proximoVence: null },
    orden: null,
    fondeo: "inmediato",
    ...(o.regalo && s.acceso === "ninguno" ? { bienvenida: { estado: "lista" as const, sorteos: 3 } } : {}),
  });
  const base = {
    estado: vi.fn(async (): Promise<ResultadoDeAlta<EstadoDeAlta>> => {
      const n = ++s.pedidosDelEstado;
      return s.estadoImpl?.(n) ?? ok(estadoDe());
    }),
    canjear: vi.fn(async (): Promise<ResultadoDeAlta<CanjeDeCupon>> => {
      s.acceso = "cupon";
      return ok<CanjeDeCupon>({ ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "activar" });
    }),
    cuponGuardado: vi.fn(() => s.guardado),
    guardarCupon: vi.fn((c: string) => void (s.guardado = c)),
    olvidarCupon: vi.fn(() => void (s.guardado = null)),
    refrescarCupo: vi.fn(),
    cuenta: vi.fn(() => "GAAA"),
  };
  const reclamar = vi.fn(async (): Promise<ResultadoDeAlta<ReclamoDelRegalo>> => {
    if (s.reclamarImpl) return s.reclamarImpl();
    s.acceso = "admin";
    return ok<ReclamoDelRegalo>({ ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, regalo: "dado", sigue: "activar" });
  });
  const acceso: AccesoDelPaso = o.regalo ? { ...base, reclamar } : base;
  return { s, acceso, base, reclamar };
}

/**
 * La cuenta de mentira. `activar` es lo que hace la activación (por defecto, la deja lista); cada llamada anota la hora del
 * toque que trajo. Con `pedido` se dice qué contestan las lecturas sin releer la billetera (las de esperar el pedido).
 */
function cuentaFalsa(inicial: Partial<Est> = {}) {
  const f = {
    est: { ...NUEVA, ...inicial } as Est,
    horas: [] as Array<number | undefined>,
    activar: null as null | ((o: OpcionesDeActivar) => Promise<ResultadoDeActivar>),
    /** Lo que contesta una lectura, en lugar del estado de ahora (`fresco` es si relee la billetera). */
    leer: null as null | ((fresco: boolean) => Promise<Est>),
  };
  const cuenta = {
    estadoOficial: vi.fn(async (fresco?: boolean): Promise<Est> => (f.leer ? f.leer(fresco === true) : { ...f.est })),
    activarCuenta: vi.fn((o: OpcionesDeActivar = {}): Promise<ResultadoDeActivar> => {
      f.horas.push(o.hasta);
      if (f.activar) return f.activar(o);
      f.est = { ...f.est, activacion: "lista" };
      return Promise.resolve("activada");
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
  return { f, cuenta };
}

/** Como el motor de verdad antes del voto: nada vuelve, y pasada la hora menos 20 segundos, tarda sin votar. */
const tardaAntesDelVoto = (o: OpcionesDeActivar): Promise<ResultadoDeActivar> =>
  esperar(Math.max(0, (o.hasta ?? Infinity) - TRAS_EL_VOTO_MS - Date.now())).then(() => Promise.reject(new Error("pollar-activacion-tarda")));
/** Como el motor de verdad después del voto: si no se cierra, pendiente a los 20 segundos del voto o a la hora, lo primero. */
const pendienteTrasElVoto = (o: OpcionesDeActivar): Promise<ResultadoDeActivar> =>
  esperar(Math.min(TRAS_EL_VOTO_MS, (o.hasta ?? Infinity) - Date.now())).then(() => "pendiente" as const);

const salidasFalsas = () => ({ cerrarSesion: vi.fn(async () => undefined), pasarAPrueba: vi.fn(), puedePasarAPrueba: vi.fn(() => true), entrarDeNuevo: vi.fn(), recargar: vi.fn() });

const raiz = (): HTMLElement | null => document.querySelector(".cuenta-lista");
const principal = (): HTMLButtonElement => raiz()?.querySelector(".cl-principal") as HTMLButtonElement;
const visibles = (): HTMLButtonElement[] => [...(raiz()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.closest("[hidden]"));
const alerta = (): string => [...(raiz()?.querySelectorAll<HTMLElement>('[role="alert"]') ?? [])].map((x) => x.textContent).join(" ");
const lista = (): boolean => (raiz()?.textContent ?? "").includes(t("clListaTitulo"));
const gira = (): boolean => raiz()?.querySelector('[aria-busy="true"]') !== null;
const haySalida = (): boolean => raiz()?.querySelector('[data-accion="recargar"], [data-accion="dejar-el-pedido"]') !== null;
const pasa = (ms = GUARDA_DE_TOQUE_MS + 50): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
/** Toca la principal y devuelve la hora del toque. */
const tocar = async (): Promise<number> => {
  const hora = Date.now();
  principal().click();
  await vi.advanceTimersByTimeAsync(0);
  return hora;
};
/** Lleva el reloj hasta `ms` después de `desde`. */
const hasta = (desde: number, ms: number): Promise<void> => vi.advanceTimersByTimeAsync(Math.max(0, desde + ms - Date.now())).then(() => undefined);

async function abrir(srv: ReturnType<typeof servidorFalso>, cf: ReturnType<typeof cuentaFalsa>) {
  const salidas = salidasFalsas();
  const promesa = abrirCuentaLista(cf.cuenta, salidas, { para: "entrada", correo: "ana@gmail.com", celular: true, inicial: cf.f.est, acceso: srv.acceso });
  await pasa();
  return { salidas, promesa };
}

/** La pestaña se esconde y vuelve, con la hora de pared corrida `ms` mientras estuvo escondida (los temporizadores, quietos). */
function esconderYVolver(ms: number): void {
  const vista = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  vi.setSystemTime(Date.now() + ms);
  vista.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  vista.mockRestore();
}

beforeEach(() => {
  vi.useFakeTimers();
  setLang("es");
  aceptarClicsDePrueba(true);
  document.body.innerHTML = `<main id="pagina"><button id="btn-freeze">Sellar la lista</button></main>`;
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(async () => {
  if (raiz()) {
    await vi.advanceTimersByTimeAsync(GUARDA_DE_TOQUE_MS + 50);
    const cerrar = visibles().find((x) => x.textContent === t("acctSignOut"));
    if (cerrar) cerrar.click();
    else principal()?.click();
    await vi.advanceTimersByTimeAsync(10);
  }
  aceptarClicsDePrueba(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("cada toque lleva su hora hasta la activación", () => {
  it("es un segundo antes de la salida: 44 s, la salida a los 45 y el voto hasta 20 s antes", () => {
    expect(ESPERA_DEL_TOQUE_MS).toBe(44_000);
    expect(ESPERA_SIN_SALIDA_MS).toBe(45_000);
    expect(TRAS_EL_VOTO_MS).toBe(20_000);
  });

  it.each([
    ["el camino directo", () => servidorFalso({ acceso: "cupon" }), "activar"],
    ["el regalo", () => servidorFalso({ regalo: true }), "reclamar"],
    ["el cupón", () => servidorFalso({ guardado: CODIGO }), "usar-cupon"],
  ] as const)("%s: la hora del toque, no la del voto", async (_que, servidor, accion) => {
    const cf = cuentaFalsa();
    await abrir(servidor(), cf);
    expect(principal().dataset.accion).toBe(accion);
    const toque = await tocar();
    await pasa(5_000);
    expect(cf.f.horas).toEqual([toque + 44_000]);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    expect(lista()).toBe(true);
  });

  it("Probar de nuevo después del canje es un toque nuevo, con su hora nueva y un solo voto", async () => {
    const cf = cuentaFalsa();
    let veces = 0;
    cf.f.activar = async () => {
      if (++veces === 1) throw new Error("pollar-activacion-tarda");
      cf.f.est = { ...cf.f.est, activacion: "lista" };
      return "activada";
    };
    await abrir(servidorFalso({ regalo: true }), cf);
    const primero = await tocar();
    await pasa(3_000);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(principal().dataset.accion).toBe("seguir-cupon");
    await pasa(7_000);
    const segundo = await tocar();
    await pasa(3_000);
    expect(cf.f.horas).toEqual([primero + 44_000, segundo + 44_000]);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(2);
  });
});

describe("a los 44 segundos del toque ya nada gira", () => {
  // Cada caso: cómo se cuelga, el segundo en que termina (desde el toque), su texto y cuántas veces se llama a la
  // activación. Lo previo al voto termina a los 24 s, cuando el voto ya no podría salir, y el regalo, a los 29 s de su tope.
  const casos: Array<[string, (srv: ReturnType<typeof servidorFalso>, cf: ReturnType<typeof cuentaFalsa>) => void, number, string, number]> = [
    ["el regalo que no contesta", (srv) => (srv.s.reclamarImpl = () => nunca()), 29_000, "clErrTarda", 0],
    ["una lectura del pedido que no contesta", (_srv, cf) => (cf.f.leer = (fresco) => (fresco ? Promise.resolve({ ...cf.f.est }) : nunca())), 24_000, "clErrTarda", 0],
    ["la pregunta del acceso antes del voto", (srv) => (srv.s.estadoImpl = (n) => (n === 2 ? nunca() : null)), 24_000, "clErrTarda", 0],
    ["la activación que no llega a votar", (_srv, cf) => (cf.f.activar = tardaAntesDelVoto), 24_000, "clErrTarda", 1],
    ["el voto que salió y la cuenta que no aparece", (_srv, cf) => (cf.f.activar = pendienteTrasElVoto), 44_000, "clErrTarda", 1],
  ];

  it.each(casos)("el regalo con %s: gira hasta su segundo, ahí su texto, y a los 44 s nada gira", async (_que, preparar, fin, clave, votos) => {
    const srv = servidorFalso({ regalo: true });
    const cf = cuentaFalsa();
    preparar(srv, cf);
    await abrir(srv, cf);
    const toque = await tocar();
    await hasta(toque, fin - 1);
    expect(gira()).toBe(true);
    expect(haySalida()).toBe(false);
    await hasta(toque, fin);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t(clave));
    expect(principal().disabled).toBe(false);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(votos);
    await hasta(toque, 44_000);
    expect(gira()).toBe(false);
    expect(haySalida()).toBe(false);
  });

  it.each([
    ["la activación que no llega a votar", tardaAntesDelVoto, 24_000],
    ["el voto que salió y la cuenta que no aparece", pendienteTrasElVoto, 44_000],
  ] as const)("el camino directo con %s: gira hasta su segundo, ahí que tarda, y Probar de nuevo solo lee", async (_que, activar, fin) => {
    const cf = cuentaFalsa();
    cf.f.activar = activar;
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, fin - 1);
    expect(gira()).toBe(true);
    await hasta(toque, fin);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(principal().dataset.accion).toBe("leer");
    expect(haySalida()).toBe(false);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("lecturas del pedido de 9 s: a los 24 s, cuando el voto ya no podría salir, que la cuenta se está preparando, sin contar vueltas", async () => {
    const cf = cuentaFalsa();
    let lecturas = 0;
    cf.f.leer = async (fresco) => {
      if (fresco) return { ...cf.f.est };
      lecturas++;
      await esperar(9_000);
      return { ...cf.f.est, activacion: "preparando" };
    };
    await abrir(servidorFalso({ regalo: true }), cf);
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS - TRAS_EL_VOTO_MS - 1);
    expect(gira()).toBe(true);
    await hasta(toque, ESPERA_DEL_TOQUE_MS - TRAS_EL_VOTO_MS);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrSinPedido"));
    expect(principal().dataset.accion).toBe("seguir-cupon");
    // Dos lecturas enteras y la tercera, cortada cuando el voto ya no podría salir: nada de veinte vueltas.
    expect(lecturas).toBe(3);
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("después de pendiente, si la cuenta aparece antes de la hora: lista, sin votar otra vez", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, 30_000);
    expect(gira()).toBe(true);
    cf.f.est = { ...cf.f.est, activacion: "lista" };
    await hasta(toque, 35_000);
    expect(gira()).toBe(false);
    expect(alerta()).toBe("");
    expect(lista()).toBe(true);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("pendiente porque otra pestaña tiene la activación: mira la cuenta y a los 44 s dice que tarda", async () => {
    const cf = cuentaFalsa();
    // El motor devuelve pendiente a los 8 s, sin llamar al kit, si otra pestaña tiene el candado.
    cf.f.activar = () => esperar(8_000).then(() => "pendiente" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, 20_000);
    expect(gira()).toBe(true);
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBeGreaterThan(lecturas);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("la activación dice que no hay pedido tarde: el sondeo no pasa de la hora del toque", async () => {
    const cf = cuentaFalsa();
    // El motor de verdad dice que no hay pedido antes de la hora menos 20 segundos: acá, en el último momento.
    cf.f.activar = () => esperar(ESPERA_DEL_TOQUE_MS - TRAS_EL_VOTO_MS).then(() => "no-hay" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    // Desde el toque, cada lectura tarda 3 s y dice que la cuenta se está preparando.
    cf.f.leer = async () => {
      await esperar(3_000);
      return { ...cf.f.est, activacion: "preparando" };
    };
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrSinPedido"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });
});

describe("lo que se ve cuando el tiempo se acaba", () => {
  it.each([
    ["sigue sin estar lista: la falla queda", false],
    ["quedó lista: se ve lista", true],
  ] as const)("el voto pendiente que llega pasada la hora dice que tarda, y la lectura de fondo, si la cuenta %s", async (_que, quedaLista) => {
    const cf = cuentaFalsa();
    cf.f.activar = (o) =>
      esperar(Math.max(0, (o.hasta ?? 0) - Date.now())).then(() => {
        if (quedaLista) cf.f.est = { ...cf.f.est, activacion: "lista" };
        return "pendiente" as const;
      });
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    await pasa(1_000);
    // La lectura de fondo salió, y solo cambia la pantalla si la cuenta quedó lista.
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBeGreaterThan(lecturas);
    expect(alerta()).toBe(quedaLista ? "" : t("clErrTarda"));
    expect(lista()).toBe(quedaLista);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["la cuenta sigue por activar: no vota y dice que el cupón quedó", false],
    ["la cuenta ya está lista: se ve lista, sin votar", true],
  ] as const)("el canje que se come la hora: la cadena lee la cuenta una vez y %s", async (_que, yaLista) => {
    const srv = servidorFalso({ guardado: CODIGO });
    srv.base.canjear.mockImplementation(async () => {
      await esperar(30_000);
      srv.s.acceso = "cupon";
      return ok<CanjeDeCupon>({ ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "activar" });
    });
    const cf = cuentaFalsa();
    await abrir(srv, cf);
    cf.f.leer = async (fresco) => (fresco || !yaLista ? { ...cf.f.est } : { ...cf.f.est, activacion: "lista" });
    const toque = await tocar();
    await hasta(toque, 30_000);
    await pasa(100);
    // Una lectura de la espera del pedido, y con la cuenta lista, la de fondo del final.
    expect(cf.cuenta.estadoOficial.mock.calls.filter(([fresco]) => fresco !== true)).toHaveLength(yaLista ? 2 : 1);
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
    expect(gira()).toBe(false);
    expect(alerta()).toBe(yaLista ? "" : t("altaCuponGuardado"));
    expect(lista()).toBe(yaLista);
  });

  it("después de pendiente, sin conexión a la hora del toque: el mensaje de red, no el de tarda", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      await hasta(toque, 44_000 - 1);
      expect(gira()).toBe(true);
      await hasta(toque, 44_000);
      expect(gira()).toBe(false);
      expect(alerta()).toBe(t("clErrRed"));
      expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    } finally {
      enLinea.mockRestore();
    }
  });

  it("la lectura de cortesía que no contesta: el giro termina a su tope de 10 s y no llega a la salida de los 45", async () => {
    const srv = servidorFalso({ guardado: CODIGO });
    srv.base.canjear.mockImplementation(async () => {
      await esperar(30_000);
      srv.s.acceso = "cupon";
      return ok<CanjeDeCupon>({ ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "activar" });
    });
    const cf = cuentaFalsa();
    await abrir(srv, cf);
    cf.f.leer = (fresco) => (fresco ? Promise.resolve({ ...cf.f.est }) : nunca<Est>());
    const toque = await tocar();
    // El canje contesta a los 30 s, ya sin tiempo: la lectura de cortesía tiene hasta el segundo 40.
    await hasta(toque, 40_000 - 1);
    expect(gira()).toBe(true);
    await hasta(toque, 40_000);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("altaCuponGuardado"));
    await hasta(toque, 46_000);
    expect(haySalida()).toBe(false);
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("con el voto pendiente, una cuenta que se ve preparando no arranca el sondeo sin pedido: a la hora, que tarda, y nada sigue mirando solo", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    // Después de un voto que salió, el pedido ya no está pendiente y la cuenta se ve preparando hasta que existe.
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, 30_000);
    expect(gira()).toBe(true);
    expect(alerta()).toBe("");
    await hasta(toque, 44_000);
    expect(alerta()).toBe(t("clErrTarda"));
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    await pasa(30_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
    expect(alerta()).toBe(t("clErrTarda"));
  });

  it("con el voto pendiente que terminó en tarda, dentro de los 65 s Probar de nuevo con la cuenta preparando: sigue la falla de tarda, sin sondeo sin pedido ni cuenta para salir y entrar", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrTarda"));
    await pasa();
    // Probar de nuevo solo lee: la cuenta sigue preparando, que después de un voto que salió no es que falte el pedido.
    for (let vez = 0; vez < 2; vez++) {
      expect(principal().dataset.accion).toBe("leer");
      const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
      principal().click();
      await pasa(5_000);
      expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas + 1);
      expect(alerta()).toBe(t("clErrTarda"));
    }
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    await hasta(toque, VOTO_EN_VUELO_MS - 1_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(principal().textContent).not.toBe(t("clSalirYEntrar"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("pasados los 65 s del pendiente, Probar de nuevo con la cuenta preparando vuelve a buscar el pedido: sin pedido, y con el segundo sondeo completo, salir y entrar", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrTarda"));
    // La cuenta no aparece nunca: pasado el tiempo del voto, la pantalla busca el pedido como siempre.
    await hasta(toque, VOTO_EN_VUELO_MS + 1_000);
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedido"));
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedidoFin"));
    expect(principal().textContent).toBe(t("clSalirYEntrar"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("un salto adelante de la hora de pared dentro de los 65 s del pendiente no vence la marca: Probar de nuevo con la cuenta preparando sigue diciendo que tarda", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrTarda"));
    await pasa();
    // El celular corrige su hora un minuto hacia adelante: la marca se mide con el reloj que solo avanza.
    vi.setSystemTime(Date.now() + 60_000);
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    principal().click();
    await pasa(15_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas + 1);
    expect(alerta()).toBe(t("clErrTarda"));
  });

  it("con el voto pendiente que terminó sin conexión, Probar de nuevo con la conexión de vuelta y la cuenta preparando: que tarda, sin quedar girando", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      await hasta(toque, ESPERA_DEL_TOQUE_MS);
    } finally {
      enLinea.mockRestore();
    }
    expect(alerta()).toBe(t("clErrRed"));
    await pasa();
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(gira()).toBe(false);
    expect(principal().dataset.accion).toBe("leer");
  });

  it("con el voto pendiente, una lectura que dice que falta y otra después que dice preparando: que tarda, sin quedar girando", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "falta" });
    await pasa();
    principal().click();
    await pasa();
    expect(principal().dataset.accion).toBe("activar");
    expect(alerta()).toBe("");
    // Una lectura de fondo (vuelve la conexión) trae la cuenta preparando otra vez.
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    window.dispatchEvent(new Event("online"));
    await pasa(1_000);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(gira()).toBe(false);
    expect(principal().dataset.accion).toBe("leer");
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  /**
   * Un primer toque que dice pendiente a los 10 s (la marca vale hasta los 75), que tarda a los 44, y una lectura que trae
   * que falta activar: la pantalla ofrece Activar mi cuenta, a los 45 s, todavía dentro de los 65 s de ese voto.
   */
  async function hastaElSegundoToque(cf: ReturnType<typeof cuentaFalsa>): Promise<number> {
    cf.f.activar = () => esperar(10_000).then(() => "pendiente" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrTarda"));
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "falta" });
    await pasa();
    principal().click();
    await pasa();
    expect(principal().dataset.accion).toBe("activar");
    return toque;
  }

  it("dentro de los 65 s del voto anterior, un toque nuevo que dice que no hay pedido limpia la marca: el sondeo sigue con las lecturas que traen preparando y dice que no hay pedido", async () => {
    const cf = cuentaFalsa();
    const toque = await hastaElSegundoToque(cf);
    cf.f.activar = async () => "no-hay";
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    await tocar();
    // A los 70 s del primer toque, la marca de su voto todavía valdría (hasta los 75): la limpió la respuesta nueva.
    await hasta(toque, 70_000);
    expect(alerta()).toBe(t("clErrSinPedido"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(2);
  });

  it("dentro de los 65 s del voto anterior, un toque nuevo que termina sin votar no borra la marca: con la cuenta preparando sigue la falla de tarda y el sondeo no arranca", async () => {
    const cf = cuentaFalsa();
    const toque = await hastaElSegundoToque(cf);
    // Sin tiempo para votar: el motor rechaza sin votar, y su voto anterior sigue en camino.
    cf.f.activar = () => Promise.reject(new Error("pollar-activacion-tarda"));
    await tocar();
    expect(alerta()).toBe(t("clErrTarda"));
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    await pasa();
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    principal().click();
    await hasta(toque, 70_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas + 1);
    expect(alerta()).toBe(t("clErrTarda"));
  });

  it("dentro de los 65 s del voto anterior, la falla de un toque nuevo que no salió se queda con la cuenta preparando: no queda girando", async () => {
    const cf = cuentaFalsa();
    const toque = await hastaElSegundoToque(cf);
    cf.f.activar = () => Promise.reject(new Error("pollar-activacion-fallo"));
    await tocar();
    expect(alerta()).toBe(t("clErrFallo"));
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    await pasa();
    principal().click();
    await hasta(toque, 70_000);
    expect(alerta()).toBe(t("clErrFallo"));
    expect(gira()).toBe(false);
    expect(principal().dataset.accion).toBe("leer");
  });

  it("con el cupón, Probar de nuevo de la cadena que rechaza sin votar dentro de los 65 s del voto anterior no borra la marca: una lectura con preparando no arranca el sondeo", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = () => esperar(10_000).then(() => "pendiente" as const);
    await abrir(servidorFalso({ guardado: CODIGO }), cf);
    const toque = await tocar();
    // El voto sale y dice pendiente a los 10 s: desde ahí la cuenta se ve preparando, sin pedido pendiente.
    await hasta(toque, 11_000);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("altaCuponGuardado"));
    expect(principal().dataset.accion).toBe("seguir-cupon");
    // Probar de nuevo sigue la cadena, y esta vez la activación rechaza sin votar: el voto de los 10 s sigue en camino.
    cf.f.activar = () => Promise.reject(new Error("pollar-activacion-tarda"));
    await pasa();
    await tocar();
    await pasa();
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(2);
    expect(principal().dataset.accion).toBe("seguir-cupon");
    // Una lectura de fondo trae la cuenta preparando, todavía dentro de los 65 s del primer voto: no busca el pedido.
    window.dispatchEvent(new Event("online"));
    await pasa();
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    await hasta(toque, 70_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
  });

  it("con la activación todavía corriendo, una lectura de fondo que trae preparando no arranca el sondeo sin pedido", async () => {
    const cf = cuentaFalsa();
    // La activación corre hasta la hora del toque y recién ahí dice pendiente.
    cf.f.activar = (o) => esperar(Math.max(0, (o.hasta ?? 0) - Date.now())).then(() => "pendiente" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, 5_000);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const antes = cf.cuenta.estadoOficial.mock.calls.length;
    window.dispatchEvent(new Event("online"));
    await hasta(toque, 6_000);
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    expect(lecturas).toBeGreaterThan(antes);
    await hasta(toque, 40_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
    expect(alerta()).toBe("");
    expect(gira()).toBe(true);
  });

  it("si el pedido aparece por una lectura de fondo, la vuelta programada del sondeo se cancela: no abre otro sondeo ni lee más", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = () => esperar(20_000).then(() => "no-hay" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    let activacion: Est["activacion"] = "preparando";
    cf.f.leer = async () => ({ ...cf.f.est, activacion });
    const toque = await tocar();
    // La activación dice que no hay pedido a los 20 s: el sondeo programa su vuelta para el segundo 24.
    await hasta(toque, 21_000);
    activacion = "falta";
    window.dispatchEvent(new Event("online"));
    await hasta(toque, 22_000);
    expect(principal().dataset.accion).toBe("activar");
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    await hasta(toque, 40_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
  });

  it("en la cadena, la lectura de cortesía después del voto pendiente que no contesta: el giro termina a los 10 s de la hora del toque", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = (o) => esperar(Math.max(0, (o.hasta ?? 0) - Date.now())).then(() => "pendiente" as const);
    await abrir(servidorFalso({ regalo: true }), cf);
    // La lectura fresca (la de mirar si la cuenta ya existe) no contesta nunca.
    cf.f.leer = (fresco) => (fresco ? nunca<Est>() : Promise.resolve({ ...cf.f.est }));
    const toque = await tocar();
    await hasta(toque, 54_000 - 1);
    expect(gira()).toBe(true);
    await hasta(toque, 54_000);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("el sondeo sin pedido cuya hora pasó con la pestaña escondida lee una vez más antes de decir que no hay pedido", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "no-hay";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, 1_000);
    const antes = cf.cuenta.estadoOficial.mock.calls.length;
    esconderYVolver(60_000);
    // La vuelta del sondeo que estaba programada llega ahora, con su hora ya pasada.
    await vi.advanceTimersByTimeAsync(4_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(antes + 1);
    expect(alerta()).toBe(t("clErrSinPedido"));
  });

  it.each([
    ["ve la cuenta lista: se ve lista", true],
    ["no la ve lista: tarda", false],
  ] as const)("en la cadena, el voto pendiente que contesta ya sin tiempo lee la cuenta una vez, y si %s", async (_que, quedaLista) => {
    const cf = cuentaFalsa();
    cf.f.activar = (o) =>
      esperar(Math.max(0, (o.hasta ?? 0) - Date.now())).then(() => {
        if (quedaLista) cf.f.est = { ...cf.f.est, activacion: "lista" };
        return "pendiente" as const;
      });
    await abrir(servidorFalso({ regalo: true }), cf);
    const frescas = (): number => cf.cuenta.estadoOficial.mock.calls.filter(([fresco]) => fresco === true).length;
    const toque = await tocar();
    await hasta(toque, 44_000 - 1);
    const antes = frescas();
    await hasta(toque, 44_000);
    await pasa(100);
    expect(frescas()).toBe(antes + 1);
    expect(alerta()).toBe(quedaLista ? "" : t("clErrTarda"));
    expect(lista()).toBe(quedaLista);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("si el pedido aparece durante un sondeo cortado, el sondeo queda limpio: el siguiente dura sus 20 s y cuenta para salir y entrar", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = () => esperar(20_000).then(() => "no-hay" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    let activacion: Est["activacion"] = "preparando";
    cf.f.leer = async () => ({ ...cf.f.est, activacion });
    const toque = await tocar();
    // La activación dice que no hay pedido a los 20 s: el sondeo queda cortado por la hora del toque.
    await hasta(toque, 25_000);
    activacion = "falta";
    await hasta(toque, 29_000);
    expect(principal().dataset.accion).toBe("activar");
    // Una lectura de fondo (vuelve la conexión) trae que la cuenta se está preparando otra vez: un sondeo nuevo y completo.
    activacion = "preparando";
    window.dispatchEvent(new Event("online"));
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedido"));
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedidoFin"));
    expect(principal().textContent).toBe(t("clSalirYEntrar"));
  });

  it("el sondeo que corta la hora del toque dice que no hay pedido sin contar una vez: salir y entrar llega después de dos sondeos completos", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = () => esperar(20_000).then(() => "no-hay" as const);
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    cf.f.leer = async () => ({ ...cf.f.est, activacion: "preparando" });
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrSinPedido"));
    expect(principal().dataset.accion).toBe("leer");
    // Un sondeo completo todavía no pide salir y entrar: el segundo sí.
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedido"));
    principal().click();
    await pasa(25_000);
    expect(alerta()).toBe(t("clErrSinPedidoFin"));
    expect(principal().textContent).toBe(t("clSalirYEntrar"));
  });
});

describe("la pestaña que vuelve", () => {
  it("con una lectura del pedido colgada y la hora pasada: la corta en el acto, lee una vez más y dice que no hay pedido", async () => {
    const cf = cuentaFalsa();
    let lecturas = 0;
    // La primera lectura del pedido no contesta nunca. Las que siguen dicen que la cuenta se está preparando.
    cf.f.leer = (fresco) => (fresco ? Promise.resolve({ ...cf.f.est }) : ++lecturas === 1 ? nunca<Est>() : Promise.resolve({ ...cf.f.est, activacion: "preparando" }));
    await abrir(servidorFalso({ regalo: true }), cf);
    const toque = await tocar();
    await hasta(toque, 5_000);
    expect(lecturas).toBe(1);
    expect(gira()).toBe(true);
    esconderYVolver(60_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(lecturas).toBe(2);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrSinPedido"));
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("con la pregunta del acceso colgada y la hora pasada: la corta en el acto, y tarda sin votar", async () => {
    const srv = servidorFalso({ regalo: true });
    srv.s.estadoImpl = (n) => (n === 2 ? nunca() : null);
    const cf = cuentaFalsa();
    await abrir(srv, cf);
    const toque = await tocar();
    await hasta(toque, 5_000);
    expect(gira()).toBe(true);
    esconderYVolver(60_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("la página que vuelve de la memoria del navegador (pageshow) también mira su hora en el acto", async () => {
    const cf = cuentaFalsa();
    cf.f.leer = (fresco) => (fresco ? Promise.resolve({ ...cf.f.est }) : nunca<Est>());
    await abrir(servidorFalso({ regalo: true }), cf);
    const toque = await tocar();
    await hasta(toque, 5_000);
    expect(gira()).toBe(true);
    // La página quedó guardada y vuelve: la hora siguió y ningún temporizador disparó.
    vi.setSystemTime(Date.now() + 60_000);
    window.dispatchEvent(new Event("pageshow"));
    await vi.advanceTimersByTimeAsync(0);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("antes de la hora: la pausa termina y se lee en el acto", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, 1_000);
    const antes = cf.cuenta.estadoOficial.mock.calls.length;
    esconderYVolver(2_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(antes + 1);
    expect(gira()).toBe(true);
  });

  it("con la hora del toque pasada: una lectura más, y la falla, sin votar", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const toque = await tocar();
    await hasta(toque, 1_000);
    const antes = cf.cuenta.estadoOficial.mock.calls.length;
    esconderYVolver(60_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(antes + 1);
    expect(gira()).toBe(false);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("con la hora pasada y la cuenta que quedó lista mientras tanto: esa lectura la da por lista", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = pendienteTrasElVoto;
    await abrir(servidorFalso({ regalo: true }), cf);
    const toque = await tocar();
    await hasta(toque, 25_000);
    expect(gira()).toBe(true);
    cf.f.est = { ...cf.f.est, activacion: "lista" };
    esconderYVolver(60_000);
    await vi.advanceTimersByTimeAsync(0);
    await pasa(100);
    expect(alerta()).toBe("");
    expect(lista()).toBe(true);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });
});

describe("lo viejo no vota y lo de después no falla", () => {
  it("una cadena vieja destrabada: el acceso contesta a los 50 s y no vota, y un toque nuevo vota una vez", async () => {
    const srv = servidorFalso({ regalo: true });
    srv.s.estadoImpl = (n) => (n === 2 ? esperar(50_000).then(() => ok<EstadoDeAlta>({ acceso: "admin", cuenta: "GAAA", abierta: false, pedido: null, sorteos: { quedan: 3, proximoVence: null }, orden: null, fondeo: "inmediato" })) : null);
    const cf = cuentaFalsa();
    await abrir(srv, cf);
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(alerta()).toBe(t("clErrTarda"));
    await hasta(toque, 55_000);
    expect(cf.cuenta.activarCuenta).not.toHaveBeenCalled();
    await tocar();
    await pasa(5_000);
    expect(cf.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    expect(lista()).toBe(true);
  });

  it("la pregunta final que no llega con la cuenta activada: se ve lista y el acceso se relee de fondo", async () => {
    const srv = servidorFalso({ regalo: true });
    const cf = cuentaFalsa();
    cf.f.activar = async () => {
      cf.f.est = { ...cf.f.est, activacion: "lista" };
      srv.s.estadoImpl = () => nunca();
      return "activada";
    };
    await abrir(srv, cf);
    const antes = srv.base.estado.mock.calls.length;
    const toque = await tocar();
    await hasta(toque, ESPERA_DEL_TOQUE_MS);
    expect(gira()).toBe(false);
    expect(alerta()).toBe("");
    expect(lista()).toBe(true);
    // La pregunta antes del voto, la de después (que no llegó) y la de fondo.
    expect(srv.base.estado.mock.calls.length - antes).toBe(3);
  });

  it("cerrar a mitad de una espera no deja temporizadores ni oyentes", async () => {
    const cf = cuentaFalsa();
    cf.f.activar = async () => "pendiente";
    const enDocumento = vi.spyOn(document, "addEventListener");
    const sinDocumento = vi.spyOn(document, "removeEventListener");
    const enVentana = vi.spyOn(window, "addEventListener");
    const sinVentana = vi.spyOn(window, "removeEventListener");
    const tipos = ["visibilitychange", "pageshow"];
    await abrir(servidorFalso({ acceso: "cupon" }), cf);
    const puestos = [...enDocumento.mock.calls, ...enVentana.mock.calls].filter(([tipo]) => tipos.includes(tipo));
    const toque = await tocar();
    await hasta(toque, 6_000);
    expect(gira()).toBe(true);
    expect(puestos.some(([tipo]) => tipo === "pageshow")).toBe(true);
    visibles()
      .find((x) => x.textContent === t("acctSignOut"))
      ?.click();
    await vi.advanceTimersByTimeAsync(10);
    expect(raiz()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const sacados = [...sinDocumento.mock.calls, ...sinVentana.mock.calls];
    for (const [tipo, oyente] of puestos) expect(sacados.some(([t2, o2]) => t2 === tipo && o2 === oyente), tipo).toBe(true);
    const lecturas = cf.cuenta.estadoOficial.mock.calls.length;
    esconderYVolver(60_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(cf.cuenta.estadoOficial.mock.calls.length).toBe(lecturas);
  });
});
