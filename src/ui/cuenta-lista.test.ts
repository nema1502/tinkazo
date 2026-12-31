// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang, t } from "../i18n";
import type { EstadoOficial } from "../stellar/wallet-pollar";
import { validarConteo } from "../../workers/enlaces/src/conteo";
import { probarCon } from "../contar";
import { network } from "../stellar/config";
import { CLAVE_CANJES_SIN_RESPUESTA } from "../stellar/pollar-config";
import type { CanjeDeCupon, EstadoDeAlta, ReclamoDelRegalo, ResultadoDeAlta } from "../stellar/alta-api";
import type { AccesoDelPaso } from "./cuenta-lista";
import { type CuentaDelPaso, GUARDA_DE_TOQUE_MS, MARCA_CODIGO, TOPE_CANJES_SIN_RESPUESTA, TOPE_CERRAR_MS, VIGENCIA_CANJE_SIN_RESPUESTA_MS, type OpcionesDelPaso, type SalidasDelPaso, abrirCuentaLista, aceptarClicsDePrueba, cuentaListaAbierta } from "./cuenta-lista";

/**
 * «Dejá tu cuenta lista» (`cuenta-lista.ts`) contra una cuenta simulada: sin Pollar, sin red. Lo que se mira es lo que ve
 * y puede hacer la persona: una sola acción principal, que no se puede seguir en Oficial sin la cuenta lista, que las
 * salidas funcionan siempre, el foco y el teclado, y que cada error dice lo suyo y ofrece su arreglo.
 */

type Est = EstadoOficial;
const NUEVA: Est = { activacion: "falta", proteccion: "falta", correoConfirmado: false, tieneLlaves: false, unicoNavegador: true, correoDeLaCuenta: null };

function cuentaSimulada(inicial: Partial<Est> = {}, partes: Partial<CuentaDelPaso> = {}) {
  const llamadas: string[] = [];
  const estado = { est: { ...NUEVA, ...inicial } as Est };
  const avisos = new Set<() => void>();
  const cuenta: CuentaDelPaso = {
    estadoOficial: vi.fn(async () => {
      llamadas.push("estadoOficial");
      return { ...estado.est };
    }),
    activarCuenta: vi.fn(async () => {
      llamadas.push("activarCuenta");
      estado.est = { ...estado.est, activacion: "lista" };
      return "activada" as const;
    }),
    alCambiarLaCuenta: (cb) => {
      avisos.add(cb);
      return () => avisos.delete(cb);
    },
    sesionViva: () => true,
    confirmarAparatoConDesbloqueo: vi.fn(async () => {
      llamadas.push("aparatoDesbloqueo");
      estado.est = { ...estado.est, proteccion: "lista" };
      return true;
    }),
    mandarCodigoParaEsteAparato: vi.fn(async () => void llamadas.push("aparatoMandar")),
    confirmarCodigoParaEsteAparato: vi.fn(async (c: string) => {
      llamadas.push(`aparatoConfirmar:${c}`);
      estado.est = { ...estado.est, proteccion: "lista" };
      return true;
    }),
    protegerConPasskey: vi.fn(async () => {
      llamadas.push("passkey");
      estado.est = { ...estado.est, proteccion: "lista" };
      return true;
    }),
    mandarCodigoDeProteccion: vi.fn(async (m: string) => void llamadas.push(`mandar:${m}`)),
    confirmarCodigoDeProteccion: vi.fn(async (c: string) => {
      llamadas.push(`confirmar:${c}`);
      estado.est = { ...estado.est, proteccion: "lista" };
      return true;
    }),
    ...partes,
  };
  return { cuenta, llamadas, estado, avisar: () => avisos.forEach((f) => f()) };
}

function salidasSimuladas(puede = true) {
  const s = {
    cerrarSesion: vi.fn(async () => undefined),
    pasarAPrueba: vi.fn(),
    puedePasarAPrueba: vi.fn(() => puede),
    entrarDeNuevo: vi.fn(),
  } satisfies SalidasDelPaso;
  return s;
}

const raiz = (): HTMLElement | null => document.querySelector(".cuenta-lista");
const principal = (): HTMLButtonElement => raiz()?.querySelector(".cl-principal") as HTMLButtonElement;
const botones = (): HTMLButtonElement[] => [...(raiz()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.closest("[hidden]"));
const boton = (texto: string): HTMLButtonElement => {
  const b = botones().find((x) => x.textContent === texto);
  if (!b) throw new Error(`no hay botón "${texto}": ${botones().map((x) => x.textContent).join(" | ")}`);
  return b;
};
const hayBoton = (texto: string): boolean => botones().some((x) => x.textContent === texto);
const alerta = (): string => [...(raiz()?.querySelectorAll<HTMLElement>('[role="alert"]') ?? [])].map((x) => x.textContent).join(" ");
const textoDe = (): string => raiz()?.textContent ?? "";
/** Las palabras del contenido y del pie, sin la barra de marca e idiomas ni el texto solo para lectores de pantalla. */
const palabrasVisibles = (): number => {
  const selectores = [".cl-titulo", ".cl-bajada", ".cl-pasos", ".cl-notas", ".cl-estado", ".cl-principal", ".cl-volver", ".cl-salidas"];
  const texto = selectores.flatMap((sel) => [...(raiz()?.querySelectorAll<HTMLElement>(sel) ?? [])])
    .filter((el) => !el.closest("[hidden]") && !el.classList.contains("sr-only"))
    .map((el) => el.textContent ?? "")
    .join(" ");
  return texto.split(/\s+/u).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
};
const esc = (): boolean => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
const pasa = (ms = GUARDA_DE_TOQUE_MS + 50): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
const escribir = (sel: string, valor: string): void => {
  const c = raiz()?.querySelector<HTMLInputElement>(sel) as HTMLInputElement;
  c.value = valor;
  c.dispatchEvent(new Event("input", { bubbles: true }));
};

async function abrir(inicial: Partial<Est> = {}, o: Partial<OpcionesDelPaso> = {}, partes: Partial<CuentaDelPaso> = {}, puede = true) {
  const sim = cuentaSimulada(inicial, partes);
  const salidas = salidasSimuladas(puede);
  const promesa = abrirCuentaLista(sim.cuenta, salidas, { para: "entrada", correo: "nora@gmail.com", celular: false, inicial, ...o });
  await pasa();
  return { ...sim, salidas, promesa };
}

beforeEach(() => {
  vi.useFakeTimers();
  setLang("es");
  aceptarClicsDePrueba(true);
  document.body.innerHTML = `<header id="cab">cabecera</header><main id="pagina"><button id="btn-freeze">Sellar la lista</button><button id="btn-pegar">Pegar lista</button></main>`;
  try {
    sessionStorage.clear();
  } catch {
    /* sin almacenamiento */
  }
});

afterEach(async () => {
  // Si una prueba dejó el paso abierto, se cierra con su salida.
  if (raiz()) {
    const b = botones().find((x) => x.textContent === t("acctSignOut"));
    b?.click();
    await vi.advanceTimersByTimeAsync(10);
  }
  aceptarClicsDePrueba(false);
  vi.useRealTimers();
});

describe("las métricas del cupón y de salir a Prueba", () => {
  const CODIGO = "K7M29QXA4HTR";
  const enviados: unknown[] = [];
  const redAnterior = network.name;

  function accesoSimulado() {
    let guardado: string | null = CODIGO;
    const datos: EstadoDeAlta = { acceso: "ninguno", cuenta: "GCUENTA_SINTETICA", abierta: true, pedido: null, sorteos: { quedan: 0, proximoVence: null }, orden: null, fondeo: "inmediato" };
    const canjear = vi.fn(async (_codigo: string): Promise<ResultadoDeAlta<CanjeDeCupon>> => {
      datos.acceso = "cupon";
      return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" } };
    });
    const acceso: AccesoDelPaso = {
      estado: async () => ({ ok: true, datos: { ...datos } }),
      canjear,
      cuponGuardado: () => guardado,
      guardarCupon: (codigo) => { guardado = codigo; },
      olvidarCupon: vi.fn(() => { guardado = null; }),
      refrescarCupo: vi.fn(),
      cuenta: () => datos.cuenta,
    };
    return { acceso, canjear, datos };
  }

  beforeEach(() => {
    // Solo el estado del módulo en esta prueba, nunca changeMode ni una conexión real.
    network.name = "mainnet";
    vi.stubGlobal("sessionStorage", window.sessionStorage);
    sessionStorage.clear();
    enviados.length = 0;
    vi.stubGlobal("location", { hostname: "tinkazo.app", search: "", pathname: "/", hash: "" });
    vi.stubGlobal("navigator", { doNotTrack: null });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      // El mismo fetch lleva los conteos y los avisos de error: acá se miran los conteos.
      if (!url.endsWith("/v1/contar")) return { status: 204 };
      enviados.push(JSON.parse(String(init.body)));
      return { status: 204 };
    }));
    probarCon("https://contador.invalid/v1/contar");
  });

  afterEach(async () => {
    try {
      // Un RED también puede dejar el final abierto, donde ya no hay Cerrar sesión.
      if (raiz()?.classList.contains("cl-final")) esc();
      else if (raiz()) {
        boton(t("acctSignOut")).click();
        await pasa(10);
      }
    } finally {
      // Lo que se restaura va siempre, aunque la limpieza del paso falle: lo que sigue en el archivo no lo hereda.
      network.name = redAnterior;
      probarCon("");
      vi.unstubAllGlobals();
    }
  });

  it("cuenta el canje aceptado una vez por pestaña, no la apertura ni el doble toque", async () => {
    for (let vez = 0; vez < 2; vez++) {
      const { acceso, canjear } = accesoSimulado();
      const { promesa, cuenta } = await abrir({ activacion: "lista" }, { acceso });
      expect(enviados).toHaveLength(vez === 0 ? 0 : 1);
      expect(principal().dataset.accion).toBe("usar-cupon");
      principal().click();
      principal().click();
      await pasa();
      expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
      expect(acceso.cuponGuardado()).toBeNull();
      expect(acceso.refrescarCupo).toHaveBeenCalled();
      expect(cuenta.activarCuenta).not.toHaveBeenCalled();
      expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "cupon" } }]);
      expect(validarConteo(enviados[0])).toMatchObject({ ok: true });
      boton(t("acctSignOut")).click();
      await pasa();
      await expect(promesa).resolves.toBe(false);
    }
  });

  it("el canje con el paso abierto para el sello cuenta la etapa del cupón igual, una sola vez", async () => {
    const { acceso, canjear } = accesoSimulado();
    await abrir({ activacion: "lista" }, { acceso, para: "sello" });
    expect(principal().dataset.accion).toBe("usar-cupon");
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "cupon" } }]);
  });

  it("el canje con el paso abierto para el pago cuenta la etapa del cupón igual, una sola vez", async () => {
    const { acceso, canjear } = accesoSimulado();
    await abrir({ activacion: "lista" }, { acceso, para: "pago" });
    expect(principal().dataset.accion).toBe("usar-cupon");
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "cupon" } }]);
  });

  it("un rechazo transitorio conserva el cupón y el cupo, no cuenta y permite contar el éxito posterior", async () => {
    const { acceso, canjear, datos } = accesoSimulado();
    canjear.mockResolvedValueOnce({ ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 });
    await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    expect(enviados).toEqual([]);
    expect(acceso.cuponGuardado()).toBe(CODIGO);
    expect(datos.acceso).toBe("ninguno");
    expect(acceso.refrescarCupo).not.toHaveBeenCalled();
    expect(alerta()).toContain(t("altaErrServicio"));
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledTimes(2);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "cupon" } }]);
  });

  it("si la respuesta se perdió y el reintento dice repetido, cuenta el canje que gastó un uso", async () => {
    const { acceso, canjear } = accesoSimulado();
    canjear
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        datos: { ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" },
      });
    await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    expect(enviados).toEqual([]);
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledTimes(2);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "cupon" } }]);
    expect(validarConteo(enviados[0])).toMatchObject({ ok: true });
  });

  const SIN_RED = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 } as const;
  const REPETIDO = { ok: true, datos: { ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 3, proximoVence: null }, sigue: "lista" } } as const;
  const OTRO_CODIGO = "B8N30RYC5JVS";

  async function sinRespuestaYReintento(cambia: (a: ReturnType<typeof accesoSimulado>) => void) {
    const sim = accesoSimulado();
    sim.canjear.mockResolvedValueOnce(SIN_RED).mockResolvedValueOnce(REPETIDO);
    await abrir({ activacion: "lista" }, { acceso: sim.acceso });
    principal().click();
    await pasa();
    expect(enviados).toEqual([]);
    cambia(sim);
    principal().click();
    await pasa();
    expect(sim.canjear).toHaveBeenCalledTimes(2);
    return sim;
  }

  it("un repetido de otra cuenta que la del sin-red no cuenta", async () => {
    await sinRespuestaYReintento(({ datos }) => { datos.cuenta = "GOTRA_CUENTA_SINTETICA"; });
    expect(enviados).toEqual([]);
  });

  it("un repetido de otro código que el del sin-red no cuenta", async () => {
    const sim = await sinRespuestaYReintento(({ acceso }) => acceso.guardarCupon(OTRO_CODIGO));
    expect(sim.canjear).toHaveBeenLastCalledWith(OTRO_CODIGO);
    expect(enviados).toEqual([]);
  });

  it("la marca del canje sin respuesta no guarda la cuenta ni el código, solo un resumen corto con la hora", async () => {
    const { acceso, canjear } = accesoSimulado();
    canjear.mockResolvedValueOnce(SIN_RED);
    await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    const crudo = sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA) ?? "";
    expect(crudo).not.toBe("");
    expect(crudo).not.toContain("GCUENTA_SINTETICA");
    expect(crudo).not.toContain(CODIGO);
    const marcas = JSON.parse(crudo) as { h: string; t: number }[];
    expect(marcas).toHaveLength(1);
    expect(marcas[0]?.h).toMatch(/^[0-9a-f]{16}$/);
    expect(Date.now() - (marcas[0]?.t ?? 0)).toBeLessThan(5_000);
  });

  it("una marca de más de diez minutos no confirma nada: el repetido de después no cuenta", async () => {
    const sim = accesoSimulado();
    sim.canjear.mockResolvedValueOnce(SIN_RED).mockResolvedValueOnce(REPETIDO);
    await abrir({ activacion: "lista" }, { acceso: sim.acceso });
    principal().click();
    await pasa();
    vi.setSystemTime(Date.now() + VIGENCIA_CANJE_SIN_RESPUESTA_MS + 1_000);
    principal().click();
    await pasa();
    expect(sim.canjear).toHaveBeenCalledTimes(2);
    expect(enviados).toEqual([]);
  });

  it("las marcas no pasan del tope: la más vieja se descarta", async () => {
    const sim = accesoSimulado();
    sim.canjear.mockResolvedValue(SIN_RED);
    await abrir({ activacion: "lista" }, { acceso: sim.acceso });
    const codigos = ["B8N30RYC5JVS", "C9P41SZD6KWT", "D0Q52TAE7MXV", "E1R63VBF8NYW", "F2S74WCG9PZX"];
    for (const c of codigos.slice(0, TOPE_CANJES_SIN_RESPUESTA + 1)) {
      sim.acceso.guardarCupon(c);
      principal().click();
      await pasa();
      vi.setSystemTime(Date.now() + 1_000);
    }
    const marcas = JSON.parse(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA) ?? "[]") as unknown[];
    expect(marcas).toHaveLength(TOPE_CANJES_SIN_RESPUESTA);
  });

  it("olvidar un cupón que no sirve deja la marca de otro canje sin respuesta", async () => {
    const sim = accesoSimulado();
    const USADO = { ok: false, clave: "altaErrUsado", vars: {}, motivo: "cupon-usado", estado: 409 } as const;
    sim.canjear.mockResolvedValueOnce(SIN_RED).mockResolvedValueOnce(USADO);
    await abrir({ activacion: "lista" }, { acceso: sim.acceso });
    principal().click();
    await pasa();
    const marcaDe = (): { h: string }[] => JSON.parse(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA) ?? "[]") as { h: string }[];
    const primera = marcaDe();
    expect(primera).toHaveLength(1);
    // Otro cupón que no sirve se olvida: la marca del primero sigue esperando su reintento.
    sim.acceso.guardarCupon(OTRO_CODIGO);
    principal().click();
    await pasa();
    expect(sim.acceso.olvidarCupon).toHaveBeenCalled();
    expect(marcaDe()).toEqual(primera);
  });

  it("una respuesta definitiva del mismo canje borra su marca", async () => {
    const sim = accesoSimulado();
    sim.canjear.mockResolvedValueOnce(SIN_RED).mockResolvedValueOnce({ ok: false, clave: "altaErrUsado", vars: {}, motivo: "cupon-usado", estado: 409 });
    await abrir({ activacion: "lista" }, { acceso: sim.acceso });
    principal().click();
    await pasa();
    expect(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA)).not.toBeNull();
    principal().click();
    await pasa();
    expect(sim.canjear).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA)).toBeNull();
  });

  it("el mismo cupón otra vez y ya gastado no cuenta: la pantalla dice que ese cupón ya se usó", async () => {
    const { acceso, canjear } = accesoSimulado();
    canjear.mockResolvedValueOnce({ ok: true, datos: { ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 0, proximoVence: null }, sigue: "lista" } });
    await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
    expect(alerta()).toContain(t("altaErrUsado"));
    expect(enviados).toEqual([]);
    expect(sessionStorage.getItem("tinkazo.contados")).toBeNull();
  });

  it("el mismo cupón otra vez con sorteos que quedan sigue como siempre, pero no cuenta otro canje", async () => {
    const { acceso, canjear } = accesoSimulado();
    canjear.mockResolvedValueOnce({ ok: true, datos: { ok: true, repetido: true, sorteosSumados: 0, sorteos: { quedan: 2, proximoVence: null }, sigue: "lista" } });
    const { cuenta } = await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
    expect(alerta()).not.toContain(t("altaErrUsado"));
    expect(acceso.cuponGuardado()).toBeNull();
    expect(acceso.refrescarCupo).toHaveBeenCalled();
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
    expect(enviados).toEqual([]);
  });

  it("en Prueba el canje sigue funcionando pero no cuenta una etapa de Oficial", async () => {
    network.name = "testnet";
    const { acceso, canjear } = accesoSimulado();
    await abrir({ activacion: "lista" }, { acceso });
    principal().click();
    await pasa();
    expect(canjear).toHaveBeenCalledExactlyOnceWith(CODIGO);
    expect(acceso.cuponGuardado()).toBeNull();
    expect(enviados).toEqual([]);
  });

  it("cuenta la salida a Prueba cuando el cambio de modo se pidió y salió, una sola vez", async () => {
    const { salidas } = await abrir({}, { acceso: "libre" });
    const alSalir: unknown[][] = [];
    salidas.pasarAPrueba.mockImplementation(() => {
      alSalir.push([...enviados]);
      return true;
    });
    boton(t("modeSwitchToTest")).click();
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(2);
    // Cuando se pide el cambio todavía no se contó nada: el conteo sale recién con la respuesta.
    expect(alSalir).toEqual([[], [{ e: "oficial_step", p: { paso: "prueba" } }]]);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "prueba" } }]);
    expect(validarConteo(enviados[0])).toMatchObject({ ok: true });
  });

  it("pasar a Prueba borra los canjes sin respuesta, y un cambio que no salió los deja", async () => {
    const { salidas } = await abrir({}, { acceso: "libre" });
    sessionStorage.setItem(CLAVE_CANJES_SIN_RESPUESTA, JSON.stringify([{ h: "0123456789abcdef", t: Date.now() }]));
    salidas.pasarAPrueba.mockReturnValue(false);
    boton(t("modeSwitchToTest")).click();
    expect(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA)).not.toBeNull();
    salidas.pasarAPrueba.mockReturnValue(true);
    boton(t("modeSwitchToTest")).click();
    expect(sessionStorage.getItem(CLAVE_CANJES_SIN_RESPUESTA)).toBeNull();
  });

  it("un cambio de modo que no salió no cuenta ni gasta la etapa, y el que sale después sí", async () => {
    const { salidas } = await abrir({}, { acceso: "libre" });
    salidas.pasarAPrueba.mockReturnValue(false);
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(1);
    expect(enviados).toEqual([]);
    expect(sessionStorage.getItem("tinkazo.contados")).toBeNull();
    salidas.pasarAPrueba.mockReturnValue(true);
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(2);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "prueba" } }]);
  });

  it("una salida bloqueada o un clic no confiable no cambia el modo ni consume el conteo", async () => {
    const { salidas } = await abrir({}, { acceso: "libre" });
    salidas.pasarAPrueba.mockReturnValue(true);
    aceptarClicsDePrueba(false);
    boton(t("modeSwitchToTest")).click();
    aceptarClicsDePrueba(true);
    salidas.puedePasarAPrueba.mockReturnValue(false);
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).not.toHaveBeenCalled();
    expect(enviados).toEqual([]);
    salidas.puedePasarAPrueba.mockReturnValue(true);
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(1);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "prueba" } }]);
  });

  it("en la red de prueba el cambio de modo sale igual, pero no cuenta una etapa de Oficial", async () => {
    network.name = "testnet";
    const { salidas } = await abrir({}, { acceso: "libre" });
    salidas.pasarAPrueba.mockReturnValue(true);
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(1);
    expect(enviados).toEqual([]);
  });

  /** El final con el regalo lleno, donde está Sortear en Prueba. La salida que devuelve `salio`, propia o la de siempre. */
  async function abrirConSortearEnPrueba(propia: boolean, salio: boolean[]) {
    const { acceso, datos } = accesoSimulado();
    acceso.cuponGuardado = () => null;
    datos.bienvenida = { estado: "lista", sorteos: 3 };
    acceso.reclamar = vi.fn(async (): Promise<ResultadoDeAlta<ReclamoDelRegalo>> => {
      datos.acceso = "admin";
      return { ok: true, datos: { ok: true, repetido: false, sorteosSumados: 0, sorteos: { quedan: 0, proximoVence: null }, sigue: "lista", regalo: "lleno" } };
    });
    const sim = cuentaSimulada({ activacion: "lista", proteccion: "lista" });
    const alSalir: unknown[][] = [];
    const salida = vi.fn((): boolean => {
      alSalir.push([...enviados]);
      return salio[alSalir.length - 1] ?? false;
    });
    const salidas = { ...salidasSimuladas(), ...(propia ? { practicarEnPrueba: salida } : { pasarAPrueba: salida }) };
    const promesa = abrirCuentaLista(sim.cuenta, salidas, { para: "entrada", celular: false, acceso });
    await pasa();
    expect(principal().dataset.accion).toBe("reclamar");
    principal().click();
    await pasa();
    expect(enviados).toEqual([]);
    return { salida, alSalir, promesa };
  }

  it.each([true, false])("Sortear en Prueba cuenta cuando la salida salió, no antes ni si falla (salida propia: %s)", async (propia) => {
    const { salida, alSalir, promesa } = await abrirConSortearEnPrueba(propia, [false, true]);
    boton(t("pagoSortearEnPrueba")).click();
    expect(enviados).toEqual([]);
    boton(t("pagoSortearEnPrueba")).click();
    expect(salida).toHaveBeenCalledTimes(2);
    expect(alSalir).toEqual([[], []]);
    expect(enviados).toEqual([{ e: "oficial_step", p: { paso: "prueba" } }]);
    principal().click();
    await expect(promesa).resolves.toBe(true);
  });

  it.each([true, false])("Sortear en Prueba desde la red de prueba no cuenta (salida propia: %s)", async (propia) => {
    network.name = "testnet";
    const { salida, promesa } = await abrirConSortearEnPrueba(propia, [true]);
    boton(t("pagoSortearEnPrueba")).click();
    expect(salida).toHaveBeenCalledTimes(1);
    expect(enviados).toEqual([]);
    principal().click();
    await expect(promesa).resolves.toBe(true);
  });
});

describe("la forma del paso", () => {
  it("tapa todo: los hermanos quedan inertes, una sola principal (la única magenta) y con el foco", async () => {
    await abrir();
    expect(raiz()?.getAttribute("role")).toBe("dialog");
    expect(raiz()?.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById("cab")?.inert).toBe(true);
    expect(document.getElementById("pagina")?.inert).toBe(true);
    expect(document.documentElement.classList.contains("con-cuenta-lista")).toBe(true);
    expect(raiz()?.querySelectorAll(".cl-principal").length).toBe(1);
    expect(principal().textContent).toBe(t("clActivarBoton"));
    expect(document.activeElement).toBe(principal());
    expect(textoDe()).not.toContain("Entraste con Google como Nora.");
    expect(textoDe()).toContain(t("clTitulo"));
  });

  it("no hay «Ahora no» ni X, y Escape no cierra: lleva el foco a «Pasar a Prueba»", async () => {
    await abrir();
    expect(hayBoton("Ahora no")).toBe(false);
    expect(raiz()?.querySelector(".acct-x, [aria-label='Cerrar']")).toBeNull();
    esc();
    await pasa(10);
    expect(raiz()).not.toBeNull();
    expect(document.activeElement?.textContent).toBe(t("modeSwitchToTest"));
  });

  it("un toque simulado (no de una persona) o uno apenas se abre no hace nada", async () => {
    const sim = cuentaSimulada();
    const salidas = salidasSimuladas();
    void abrirCuentaLista(sim.cuenta, salidas, { para: "entrada", celular: false });
    await vi.advanceTimersByTimeAsync(10);
    // Antes de 500 ms: el Enter del código de entrada que cae en el paso recién abierto.
    principal().click();
    await vi.advanceTimersByTimeAsync(10);
    expect(sim.cuenta.activarCuenta).not.toHaveBeenCalled();
    await pasa();
    aceptarClicsDePrueba(false);
    principal().click();
    await vi.advanceTimersByTimeAsync(10);
    expect(sim.cuenta.activarCuenta).not.toHaveBeenCalled();
    aceptarClicsDePrueba(true);
    principal().click();
    await vi.advanceTimersByTimeAsync(10);
    expect(sim.cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("si ya hay uno abierto, devuelve el mismo y sube el motivo", async () => {
    const { promesa, cuenta } = await abrir();
    const otra = abrirCuentaLista(cuenta, salidasSimuladas(), { para: "sello" });
    expect(document.querySelectorAll(".cuenta-lista").length).toBe(1);
    expect(cuentaListaAbierta()).toBe(true);
    void promesa;
    void otra;
  });
});

describe("la sucesión de una cuenta nueva", () => {
  it("activar, proteger con el desbloqueo del celular y seguir: resuelve true y corre lo del final dentro del toque", async () => {
    const alSeguir = vi.fn();
    const { promesa, llamadas } = await abrir({}, { celular: true, puedeUsarDesbloqueo: async () => true, alSeguir });
    principal().click();
    await pasa();
    expect(llamadas).toContain("activarCuenta");
    expect(textoDe()).toContain(t("clActivada"));
    expect(principal().textContent).toBe(t("clDesbloqueoCel"));
    principal().click();
    await pasa();
    expect(llamadas).toContain("passkey");
    expect(principal().textContent).toBe(t("clSeguir"));
    expect(textoDe()).toContain(t("clListaTitulo"));
    // Al final no hay salidas.
    expect(hayBoton(t("modeSwitchToTest"))).toBe(false);
    principal().click();
    expect(alSeguir).toHaveBeenCalledTimes(1);
    await expect(promesa).resolves.toBe(true);
    expect(raiz()).toBeNull();
    expect(document.getElementById("cab")?.inert).toBe(false);
  });

  it("un voto que queda pendiente no se repite: se espera leyendo, y a la hora del toque dice que tarda", async () => {
    const { llamadas, cuenta } = await abrir({}, {}, { activarCuenta: vi.fn(async () => "pendiente" as const) });
    principal().click();
    await pasa(9_000);
    expect(textoDe()).toContain(t("clActivarLento"));
    await pasa(60_000);
    expect(alerta()).toContain(t("clErrTarda"));
    expect(cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    expect(llamadas.filter((x) => x === "estadoOficial").length).toBeGreaterThan(3);
    // «Probar de nuevo» solo lee.
    principal().click();
    await pasa();
    expect(cuenta.activarCuenta).toHaveBeenCalledTimes(1);
  });

  it("después de recargar con un voto vigente sigue preparando y Probar de nuevo solo lee, sin votar", async () => {
    const hayVotoDeActivacionEnCurso = vi.fn(() => true);
    const { cuenta, llamadas } = await abrir({ activacion: "preparando" }, {}, { hayVotoDeActivacionEnCurso });
    await pasa(25_000);
    expect(hayVotoDeActivacionEnCurso).toHaveBeenCalled();
    expect(alerta()).toContain(t("clErrTarda"));
    expect(alerta()).not.toContain(t("clErrSinPedido"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
    expect(principal().dataset.accion).toBe("leer");
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
    const lecturas = llamadas.filter((x) => x === "estadoOficial").length;
    principal().click();
    await pasa();
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
    expect(llamadas.filter((x) => x === "estadoOficial").length).toBeGreaterThan(lecturas);
  });

  it("con un voto guardado que vence, la pantalla vuelve a leer sola cuando vence y ofrece la activación", async () => {
    const venceEn = Date.now() + 20_000;
    const estado = { ...NUEVA };
    const llamadas: number[] = [];
    const estadoOficial = vi.fn(async () => {
      llamadas.push(Date.now());
      return { ...estado, activacion: Date.now() < venceEn ? ("preparando" as const) : ("falta" as const) };
    });
    const { cuenta } = await abrir(
      { activacion: "preparando" },
      {},
      { estadoOficial, hayVotoDeActivacionEnCurso: () => Date.now() < venceEn, votoDeActivacionFalta: () => Math.max(0, venceEn - Date.now()) },
    );
    expect(principal().dataset.accion).toBe("leer");
    // Sin ningún aviso externo: pasado el vencimiento hubo una lectura y la pantalla ya no gira.
    await pasa(25_000);
    expect(llamadas.some((cuando) => cuando >= venceEn)).toBe(true);
    expect(principal().dataset.accion).not.toBe("leer");
    expect(alerta()).not.toContain(t("clErrTarda"));
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("con un voto guardado vigente lee cada pocos segundos sin votar y ve la cuenta antes de que venza el voto", async () => {
    const venceEn = Date.now() + 40_000;
    const apareceEn = Date.now() + 15_000;
    const llamadas: number[] = [];
    let intento = 0;
    const estadoOficial = vi.fn(async () => {
      llamadas.push(Date.now());
      // La tercera lectura falla: la pantalla queda como está y la siguiente espera más.
      if (++intento === 3) throw new Error("sin red");
      return { ...NUEVA, activacion: Date.now() < apareceEn ? ("preparando" as const) : ("lista" as const) };
    });
    const { cuenta } = await abrir(
      { activacion: "preparando" },
      {},
      { estadoOficial, hayVotoDeActivacionEnCurso: () => Date.now() < venceEn, votoDeActivacionFalta: () => Math.max(0, venceEn - Date.now()) },
    );
    await pasa(14_000);
    const hastaLaFalla = llamadas.length;
    // Sin falla, las lecturas van cada cuatro segundos y medio.
    for (let i = 1; i < hastaLaFalla; i++) expect(llamadas[i]! - llamadas[i - 1]!).toBeLessThanOrEqual(5_000);
    expect(hastaLaFalla).toBeGreaterThanOrEqual(3);
    // La lectura que falló no pinta una falla de red: queda lo de siempre con un voto en camino (que tarda).
    expect(alerta()).not.toContain(t("clErrRed"));
    expect(principal().dataset.accion).toBe("leer");
    // Tras la falla se espera más antes de la lectura siguiente: nueve segundos, no cuatro y medio.
    await pasa(12_000);
    const despuesDeLaFalla = llamadas[3]! - llamadas[2]!;
    expect(despuesDeLaFalla).toBeGreaterThanOrEqual(9_000);
    // La cuenta aparece a los 15 s, con el voto todavía en su ventana, y la pantalla la ve sola.
    expect(Date.now()).toBeLessThan(venceEn);
    expect(principal().dataset.accion).not.toBe("leer");
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("si la última relectura al vencer el voto no contesta, lee una vez más con retroceso y no queda sin botón", async () => {
    const t0 = Date.now();
    const venceEn = t0 + 12_000;
    const llamadas: number[] = [];
    // Desde los 9 s y hasta los 22 s nada contesta: la lectura que cae justo al vencer el voto tampoco, ni la siguiente.
    const estadoOficial = vi.fn(async () => {
      llamadas.push(Date.now() - t0);
      if (Date.now() >= t0 + 9_000 && Date.now() < t0 + 60_000) throw new Error("sin red");
      return { ...NUEVA, activacion: Date.now() < venceEn ? ("preparando" as const) : ("falta" as const) };
    });
    const { cuenta } = await abrir(
      { activacion: "preparando" },
      {},
      { estadoOficial, hayVotoDeActivacionEnCurso: () => Date.now() < venceEn, votoDeActivacionFalta: () => Math.max(0, venceEn - Date.now()) },
    );
    await pasa(40_000);
    // Hubo lecturas después de que venció el voto: una con retroceso y, como seguía sin saberse, la normal.
    const despuesDelVoto = llamadas.filter((ms) => ms >= 12_000);
    expect(despuesDelVoto.length).toBeGreaterThanOrEqual(2);
    // La pantalla no queda girando: dice lo que pasa y vuelve a tener su botón de siempre.
    expect(principal().dataset.accion).toBe("leer");
    expect(alerta().includes(t("clErrRed")) || alerta().includes(t("clErrTarda"))).toBe(true);
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("si la última relectura al vencer el voto no contesta pero la siguiente sí, ofrece la activación sin ningún aviso", async () => {
    const t0 = Date.now();
    const venceEn = t0 + 12_000;
    // Solo la lectura que cae al vencer el voto falla.
    const estadoOficial = vi.fn(async () => {
      if (Date.now() >= t0 + 11_000 && Date.now() < t0 + 14_000) throw new Error("sin red");
      return { ...NUEVA, activacion: Date.now() < venceEn ? ("preparando" as const) : ("falta" as const) };
    });
    const { cuenta } = await abrir(
      { activacion: "preparando" },
      {},
      { estadoOficial, hayVotoDeActivacionEnCurso: () => Date.now() < venceEn, votoDeActivacionFalta: () => Math.max(0, venceEn - Date.now()) },
    );
    await pasa(40_000);
    expect(principal().dataset.accion).not.toBe("leer");
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it("si el voto guardado vence entre las dos preguntas de la pantalla, igual lee al vencer y ofrece la activación", async () => {
    // La pantalla pregunta si hay un voto guardado en curso (todavía sí) y enseguida cuánto falta: en ese instante venció.
    let vencio = false;
    const estadoOficial = vi.fn(async () => ({ ...NUEVA, activacion: vencio ? ("falta" as const) : ("preparando" as const) }));
    const { cuenta } = await abrir(
      { activacion: "preparando" },
      {},
      {
        estadoOficial,
        hayVotoDeActivacionEnCurso: () => !vencio,
        votoDeActivacionFalta: () => {
          vencio = true;
          return 0;
        },
      },
    );
    await pasa(5_000);
    // Sin ningún aviso externo hubo otra lectura después de la primera, y la pantalla ofrece la activación.
    expect(estadoOficial.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(principal().dataset.accion).toBe("activar");
    expect(alerta()).not.toContain(t("clErrTarda"));
    expect(cuenta.activarCuenta).not.toHaveBeenCalled();
  });

  it.each([
    ["pollar-activacion-tope", "clErrTope", "clSalirYEntrar"],
    ["pollar-activacion-rara", "clErrRara", "clProbarDeNuevo"],
    ["pollar-activacion-fallo", "clErrFallo", "clProbarDeNuevo"],
    ["SDK_NETWORK_TIMEOUT", "clErrRed", "clProbarDeNuevo"],
    ["pollar-activacion-tarda", "clErrTarda", "clProbarDeNuevo"],
    ["SDK_CREDITS_INSUFFICIENT", "clErrServicio", "clProbarDeNuevo"],
  ])("si la activación falla con %s: su mensaje y su arreglo", async (codigo, clave, arreglo) => {
    await abrir({}, {}, { activarCuenta: vi.fn(async () => Promise.reject(new Error(codigo))) });
    principal().click();
    await pasa();
    expect(alerta()).toContain(t(clave));
    expect(principal().textContent).toBe(t(arreglo));
  });

  it("la activación que tarda no se ve como una falla, y Probar de nuevo solo lee: no vota otra vez", async () => {
    const { cuenta, llamadas } = await abrir({}, {}, { activarCuenta: vi.fn(async () => Promise.reject(new Error("pollar-activacion-tarda"))) });
    principal().click();
    await pasa();
    expect(alerta()).toContain(t("clErrTarda"));
    expect(alerta()).not.toContain(t("clErrFallo"));
    const lecturas = llamadas.filter((x) => x === "estadoOficial").length;
    principal().click();
    await pasa();
    expect(cuenta.activarCuenta).toHaveBeenCalledTimes(1);
    expect(llamadas.filter((x) => x === "estadoOficial").length).toBeGreaterThan(lecturas);
  });

  it("la activación que tarda sin conexión: el mensaje de red", async () => {
    await abrir({}, {}, { activarCuenta: vi.fn(async () => Promise.reject(new Error("pollar-activacion-tarda"))) });
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      principal().click();
      await pasa();
      expect(alerta()).toContain(t("clErrRed"));
      expect(alerta()).not.toContain(t("clErrTarda"));
    } finally {
      enLinea.mockRestore();
    }
  });

  it("«Cerrar sesión y entrar de nuevo» cierra la sesión y abre la entrada", async () => {
    const { salidas, promesa } = await abrir({}, {}, { activarCuenta: vi.fn(async () => Promise.reject(new Error("pollar-activacion-tope"))) });
    principal().click();
    await pasa();
    principal().click();
    await pasa(10);
    expect(salidas.cerrarSesion).toHaveBeenCalledTimes(1);
    // Es para entrar con otra cuenta, no Salir.
    expect(salidas.cerrarSesion).toHaveBeenCalledWith({ paraCambiar: true });
    expect(salidas.entrarDeNuevo).toHaveBeenCalledTimes(1);
    await expect(promesa).resolves.toBe(false);
  });

  it("sin pedido todavía: «Revisando…» 20 segundos y después lo dice; la segunda vez, cerrar sesión y entrar de nuevo", async () => {
    await abrir({ activacion: "preparando" });
    expect(principal().textContent).toBe(t("clRevisando"));
    await pasa(25_000);
    expect(alerta()).toContain(t("clErrSinPedido"));
    principal().click();
    await pasa(25_000);
    expect(alerta()).toContain(t("clErrSinPedidoFin"));
    expect(principal().textContent).toBe(t("clSalirYEntrar"));
  });

  it("sin red al leer: lo dice y deja probar de nuevo", async () => {
    await abrir({}, {}, { estadoOficial: vi.fn(async () => Promise.reject(new Error("Failed to fetch"))) });
    expect(alerta()).toContain(t("clErrRed"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
  });

  it("una lectura que no contesta a tiempo, con conexión: dice que tarda, y no que no hay conexión", async () => {
    await abrir({}, {}, { estadoOficial: vi.fn(() => new Promise<EstadoOficial>(() => undefined)) });
    await pasa(10_000);
    expect(alerta()).toBe(t("clErrTarda"));
    expect(principal().textContent).toBe(t("clProbarDeNuevo"));
  });

  it("la misma lectura sin conexión: el mensaje de red", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      await abrir({}, {}, { estadoOficial: vi.fn(() => new Promise<EstadoOficial>(() => undefined)) });
      await pasa(10_000);
      expect(alerta()).toBe(t("clErrRed"));
    } finally {
      enLinea.mockRestore();
    }
  });

  it("la sesión se cerró: pide entrar de nuevo", async () => {
    await abrir({}, {}, { sesionViva: () => false });
    expect(alerta()).toContain(t("clErrSesion"));
    expect(principal().textContent).toBe(t("clEntrarDeNuevo"));
  });
});

describe("proteger con el correo", () => {
  it("la explicación del desbloqueo queda plegada hasta que la persona la pida", async () => {
    await abrir({ activacion: "lista" }, { celular: true, puedeUsarDesbloqueo: async () => true });
    const ayuda = raiz()?.querySelector<HTMLDetailsElement>("details.cl-detalles");
    expect(ayuda?.open).toBe(false);
    expect(ayuda?.querySelector("summary")?.textContent).toBe("¿Qué es el desbloqueo?");
    expect(ayuda?.textContent).toContain("Es tu huella, tu cara o tu clave del celular. Tinkazo no la ve.");
  });

  it("mandar, código malo, vencido, y el bueno; el código se confirma con Enter", async () => {
    const malos = ["SDK_INVALID_OTP", "OTP EXPIRED"];
    const ref: { estado?: { est: Est } } = {};
    const confirmar = vi.fn(async (c: string) => {
      const e = malos.shift();
      if (e) throw new Error(e);
      if (c === "123456" && ref.estado) ref.estado.est = { ...ref.estado.est, proteccion: "lista" };
      return c === "123456";
    });
    const { llamadas, promesa, estado } = await abrir({ activacion: "lista" }, {}, { confirmarCodigoDeProteccion: confirmar });
    ref.estado = estado;
    expect(principal().textContent).toBe(t("clMandarA").replace("{mail}", "n•••@gmail.com"));
    principal().click();
    await pasa();
    expect(llamadas).toContain("mandar:nora@gmail.com");
    expect(textoDe()).toContain(t("protCodeTitulo"));
    expect(principal().disabled).toBe(true);
    // «Confirmar» espera el código: apagada, pero no ocupada.
    expect(principal().hasAttribute("aria-busy")).toBe(false);
    escribir("#cl-codigo", "11 11");
    expect(principal().disabled).toBe(false);
    principal().click();
    await pasa();
    expect(alerta()).toContain(t("protBadCode"));
    principal().click();
    await pasa();
    expect(alerta()).toContain(t("clCodigoVencido"));
    expect(principal().textContent).toBe(t("protOtroCodigo"));
    principal().click();
    await pasa();
    escribir("#cl-codigo", "123456");
    (raiz()?.querySelector(".cl-form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    await pasa();
    expect(confirmar.mock.calls.map((c) => c[0])).toEqual(["1111", "1111", "123456"]);
    expect(textoDe()).toContain(t("clListaTitulo"));
    expect(sessionStorage.getItem(MARCA_CODIGO)).toBeNull();
    principal().click();
    await expect(promesa).resolves.toBe(true);
  });

  it("el código del correo es de letras y números: el campo abre el teclado de texto, en mayúsculas y sin corrector", async () => {
    await abrir({ activacion: "lista" });
    principal().click();
    await pasa();
    const c = raiz()?.querySelector<HTMLInputElement>("#cl-codigo") as HTMLInputElement;
    expect(c.getAttribute("inputmode")).toBe("text");
    expect(c.getAttribute("autocapitalize")).toBe("characters");
    expect(c.getAttribute("autocorrect")).toBe("off");
    expect(c.getAttribute("spellcheck")).toBe("false");
    expect(c.autocomplete).toBe("one-time-code");
    // Nada que sugiera seis números, y lugar de sobra para lo pegado con espacios.
    expect(c.placeholder).not.toMatch(/\d|^•{6}$/);
    expect(c.maxLength).toBeGreaterThanOrEqual(16);
  });

  it("al confirmar, los espacios de más se sacan y las letras quedan como las escribió la persona", async () => {
    const confirmar = vi.fn(async (_c: string) => true);
    await abrir({ activacion: "lista" }, {}, { confirmarCodigoDeProteccion: confirmar });
    principal().click();
    await pasa();
    escribir("#cl-codigo", "  aB3d 9fGh7 ");
    principal().click();
    await pasa();
    expect(confirmar.mock.calls.map((c) => c[0])).toEqual(["aB3d9fGh7"]);
  });

  // El servicio de códigos contestó 500 con {"code":2,"message":"turnkey: the OTP code has either expired or is invalid
  // (status=401)"} y el SDK de Pollar (`authProxy`) lo lanza como un `PollarApiError`: su `message` es solo el código
  // `SDK_COSIGN_TURNKEY_REJECTED` y lo que dijo el servicio queda en `body.message`.
  describe.each([
    ["proteger la cuenta", { activacion: "lista" as const }, "confirmarCodigoDeProteccion" as const],
    ["sumar este navegador", { proteccion: "aparato-nuevo" as const, correoConfirmado: true, correoDeLaCuenta: "cuenta@mail.com", unicoNavegador: false }, "confirmarCodigoParaEsteAparato" as const],
  ])("el servicio de códigos rechaza el código (%s)", (_nombre, inicial, metodo) => {
    const rechazo = async (mensaje: string) => {
      const { PollarApiError } = await import("@pollar/core");
      return new PollarApiError("SDK_COSIGN_TURNKEY_REJECTED", { turnkeyStatus: 500, message: mensaje });
    };

    it("si dice que el código venció o no sirve, sale el aviso del código y no el genérico", async () => {
      const error = await rechazo("turnkey: the OTP code has either expired or is invalid (status=401)");
      const confirmar = vi.fn(async (_c: string): Promise<boolean> => {
        throw error;
      });
      await abrir(inicial, {}, { [metodo]: confirmar });
      principal().click();
      await pasa();
      escribir("#cl-codigo", "AB12CD34E");
      principal().click();
      await pasa();
      expect(confirmar).toHaveBeenCalledTimes(1);
      expect(alerta()).toContain(t("protBadCode"));
      expect(alerta()).not.toContain(t("protFalla"));
      // Sigue el campo del código para volver a probar.
      expect(raiz()?.querySelector("#cl-codigo")).not.toBeNull();
    });

    it("si el servicio rechaza por otra cosa, sigue el aviso genérico: no se culpa al código sin evidencia", async () => {
      const error = await rechazo("turnkey: internal error (status=500)");
      await abrir(inicial, {}, { [metodo]: vi.fn(async (_c: string): Promise<boolean> => { throw error; }) });
      principal().click();
      await pasa();
      escribir("#cl-codigo", "AB12CD34E");
      principal().click();
      await pasa();
      expect(alerta()).toContain(t("protFalla"));
      expect(alerta()).not.toContain(t("protBadCode"));
    });
  });

  it("los textos del código dicen cómo es y qué hacer si no llega, en las dos lenguas", () => {
    expect(T.es.protBadCode).toBe("Ese código no sirve. Revisalo o pedí otro.");
    expect(T.en.protBadCode).toBe("That code doesn't work. Check it or ask for a new one.");
    expect(T.es.clCorreoSpam).toBe("¿No llegó? Mirá en Spam. Puede venir en inglés.");
    // En inglés no hace falta avisar que el correo puede venir en inglés, y no se nombran las Promociones.
    expect(T.en.clCorreoSpam).toBe("Not there? Check Spam.");
    expect(T.es.clCodigoLabel).toBe("Código de letras y números");
    expect(T.en.clCodigoLabel).toBe("Code with letters and numbers");
  });

  it("una sesión retomada trae el correo después de abrirse: ofrece mandar el código a ese correo y no pide escribirlo", async () => {
    let correo: string | undefined;
    const { llamadas } = await abrir({ activacion: "lista" }, { correo: () => correo });
    // Todavía no llegó el perfil: no hay a quién mandar, y se puede escribir el correo.
    expect(principal().textContent).toBe(t("protMailGo"));
    expect(raiz()?.querySelector("#cl-correo")).not.toBeNull();
    correo = "nora@gmail.com";
    await pasa(2_000);
    expect(principal().textContent).toBe(t("clMandarA").replace("{mail}", "n•••@gmail.com"));
    expect(raiz()?.querySelector("#cl-correo")).toBeNull();
    principal().click();
    await pasa();
    // El código va al correo que verificó el proveedor.
    expect(llamadas).toContain("mandar:nora@gmail.com");
  });

  it("si el correo nunca llega, queda el campo y nada se manda a otra dirección", async () => {
    const { llamadas } = await abrir({ activacion: "lista" }, { correo: () => undefined });
    await pasa(20_000);
    expect(principal().textContent).toBe(t("protMailGo"));
    expect(principal().disabled).toBe(true);
    expect(llamadas.some((x) => x.startsWith("mandar:"))).toBe(false);
  });

  it("con otro correo escrito a mano, se muestra entero", async () => {
    const { llamadas } = await abrir({ activacion: "lista" });
    boton(t("clOtroCorreo")).click();
    await pasa(10);
    expect(principal().textContent).toBe(t("protMailGo"));
    expect(principal().disabled).toBe(true);
    escribir("#cl-correo", "otra@correo.com");
    expect(principal().disabled).toBe(false);
    await pasa();
    principal().click();
    await pasa();
    expect(llamadas).toContain("mandar:otra@correo.com");
    expect(raiz()?.querySelector(".cl-bajada b")?.textContent).toBe("otra@correo.com");
  });

  it("«¿No llegó?» a los 20 segundos y otro código recién a los 30", async () => {
    await abrir({ activacion: "lista" });
    principal().click();
    await pasa();
    expect(textoDe()).not.toContain(t("clCorreoSpam"));
    const otro = (): HTMLButtonElement | null => raiz()?.querySelector('[data-accion="otro-codigo"]') ?? null;
    expect(otro()).toBeNull();
    await pasa(20_000);
    expect(textoDe()).toContain(t("clCorreoSpam"));
    expect(otro()?.disabled).toBe(true);
    expect(otro()?.textContent).toMatch(/Otro código en \d+ segundos/);
    await pasa(10_000);
    expect(otro()?.disabled).toBe(false);
    expect(otro()?.textContent).toBe(t("protOtroCodigo"));
  });

  it("si la página se recargó con un código mandado, lo dice y no manda otro solo", async () => {
    sessionStorage.setItem(MARCA_CODIGO, "1");
    const { llamadas } = await abrir({ activacion: "lista" });
    expect(textoDe()).toContain(t("clCodigoRecargado"));
    expect(llamadas.some((x) => x.startsWith("mandar"))).toBe(false);
  });

  it("la marca de un código mandado es la que la billetera borra al cerrar sesión", async () => {
    const { MARCAS_DE_LA_CUENTA } = await import("../stellar/wallet-pollar");
    expect(MARCA_CODIGO).toBe(MARCAS_DE_LA_CUENTA.codigo);
  });

  it("si el desbloqueo falla, el correo pasa a ser lo principal; cerrar el cuadro no es una falla", async () => {
    let veces = 0;
    const proteger = vi.fn(async () => {
      veces++;
      if (veces === 1) throw Object.assign(new Error("cerró"), { name: "AbortError" });
      throw new Error("algo raro");
    });
    await abrir({ activacion: "lista" }, { celular: true, puedeUsarDesbloqueo: async () => true }, { protegerConPasskey: proteger });
    expect(principal().textContent).toBe(t("clDesbloqueoCel"));
    principal().click();
    await pasa();
    expect(principal().textContent).toBe(t("clDesbloqueoCel"));
    principal().click();
    await pasa();
    expect(alerta()).toContain(t("clDesbloqueoFalla"));
    expect(principal().dataset.accion).toBe("mandar-codigo");
  });
});

describe("otro celular u otra compu", () => {
  it("el aviso del aparato prestado queda para después de confirmar, en los dos idiomas", () => {
    expect(T.es.clAparatoListoCel).toBe("Si este celular no es tuyo, cerrá sesión al terminar.");
    expect(T.es.clAparatoListoCompu).toBe("Si esta compu no es tuya, cerrá sesión al terminar.");
    expect(T.en.clAparatoListoCel).toBe("If this phone isn't yours, sign out when you finish.");
    expect(T.en.clAparatoListoCompu).toBe("If this computer isn't yours, sign out when you finish.");
  });

  it("confirmar que sos vos va primero, por el correo de la cuenta, y después activar", async () => {
    const inicial = { proteccion: "aparato-nuevo" as const, correoConfirmado: true, correoDeLaCuenta: "cuenta@mail.com", unicoNavegador: false };
    const { llamadas } = await abrir(inicial, { celular: true });
    const cajas = [...(raiz()?.querySelectorAll<HTMLElement>(".cl-paso") ?? [])];
    expect(cajas[0]?.dataset.parte).toBe("proteger");
    expect(cajas[0]?.textContent).toContain(t("clAparatoTitulo"));
    expect(principal().textContent).toBe(t("clMandarA").replace("{mail}", "c•••@mail.com"));
    principal().click();
    await pasa();
    expect(llamadas).toContain("aparatoMandar");
    escribir("#cl-codigo", "123456");
    principal().click();
    await pasa();
    expect(llamadas).toContain("aparatoConfirmar:123456");
    expect(textoDe()).toContain("Si este celular no es tuyo, cerrá sesión al terminar.");
    expect(raiz()?.querySelector(".cl-estado")?.classList.contains("sr-only")).toBe(false);
    expect(principal().textContent).toBe(t("clActivarBoton"));
  });
});

describe("la pantalla con un solo paso pendiente", () => {
  const CAPTURA = {
    activacion: "lista" as const,
    proteccion: "aparato-nuevo" as const,
    correoConfirmado: true,
    correoDeLaCuenta: "nora@gmail.com",
    unicoNavegador: false,
  };

  it("la captura muestra solo confirmar, su línea, el botón con el correo tapado y las dos salidas, en español", async () => {
    await abrir(CAPTURA, { celular: true });
    expect(raiz()?.querySelector(".cl-titulo")?.textContent).toBe("Confirmá que sos vos");
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe("Es una sola vez en este celular.");
    expect(principal().textContent).toBe("Mandar un código a n•••@gmail.com");
    expect(boton("Pasar a Prueba")).toBeTruthy();
    expect(boton("Cerrar sesión")).toBeTruthy();
    expect(raiz()?.querySelectorAll(".cl-paso")).toHaveLength(1);
    expect(raiz()?.querySelector(".cl-paso-cab")).toBeNull();
    expect(raiz()?.querySelector(".cl-quien")).toBeNull();
    expect(raiz()?.querySelector(".cl-cuenta-modo")).toBeNull();
    expect(textoDe()).not.toContain("dos pasos");
    expect(textoDe()).not.toContain("En Prueba los sorteos son de ensayo");
  });

  it("la captura muestra solo confirmar, su línea, el botón con el correo tapado y las dos salidas, en inglés", async () => {
    setLang("en");
    await abrir(CAPTURA, { celular: true });
    expect(raiz()?.querySelector(".cl-titulo")?.textContent).toBe("Confirm it's you");
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe("You only do this once on this phone.");
    expect(principal().textContent).toBe("Send a code to n•••@gmail.com");
    expect(boton("Switch to Test")).toBeTruthy();
    expect(boton("Sign out")).toBeTruthy();
    expect(raiz()?.querySelectorAll(".cl-paso")).toHaveLength(1);
    expect(raiz()?.querySelector(".cl-paso-cab")).toBeNull();
    expect(raiz()?.querySelector(".cl-quien")).toBeNull();
    expect(raiz()?.querySelector(".cl-cuenta-modo")).toBeNull();
    expect(textoDe()).not.toContain("two steps");
    expect(textoDe()).not.toContain("In Test, draws are for practice");
    setLang("es");
  });

  it("la captura no pasa de 25 palabras visibles", async () => {
    await abrir(CAPTURA, { celular: true });
    expect(palabrasVisibles()).toBeLessThanOrEqual(25);
    setLang("en");
    expect(palabrasVisibles()).toBeLessThanOrEqual(25);
    setLang("es");
  });

  it("con solo activar pendiente, no muestra la parte ya lista ni cuántos pasos faltan", async () => {
    await abrir({ proteccion: "lista" });
    expect(raiz()?.querySelectorAll(".cl-paso")).toHaveLength(1);
    expect(raiz()?.querySelector(".cl-paso")?.classList.contains("cl-sola")).toBe(true);
    expect(raiz()?.querySelector(".cl-paso-cab")).toBeNull();
    expect(raiz()?.querySelector(".cl-titulo")?.textContent).toBe("Activá tu cuenta");
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).not.toContain("dos pasos");
  });

  it("con dos pasos pendientes, hay dos filas breves y ninguna palabra de estado", async () => {
    await abrir();
    const filas = [...(raiz()?.querySelectorAll(".cl-paso") ?? [])];
    expect(filas).toHaveLength(2);
    expect(filas[0]?.querySelector(".cl-paso-titulo")?.textContent).toBe("Paso 1 de 2: Activá tu cuenta");
    expect(filas[1]?.querySelector(".cl-paso-titulo")?.textContent).toBe("Paso 2 de 2: Protegé tu cuenta");
    expect(raiz()?.querySelector(".cl-palabra")).toBeNull();
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe("Es una sola vez.");
  });
});

describe("sin forma desde acá", () => {
  it("dice qué hacer y la principal es «Pasar a Prueba»", async () => {
    const { salidas } = await abrir({ activacion: "lista", proteccion: "sin-forma", unicoNavegador: false });
    expect(textoDe()).toContain(t("clSinForma"));
    expect(principal().textContent).toBe(t("modeSwitchToTest"));
    expect(botones().filter((b) => b.textContent === t("modeSwitchToTest")).length).toBe(1);
    principal().click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(1);
  });
});

describe("las salidas", () => {
  it("«Cerrar sesión» funciona mientras se protege, y el paso devuelve false", async () => {
    const { salidas, promesa } = await abrir({ activacion: "lista" }, { celular: true, puedeUsarDesbloqueo: async () => true }, { protegerConPasskey: () => new Promise<boolean>(() => undefined) });
    principal().click();
    await pasa(10);
    expect(principal().disabled).toBe(true);
    const salir = boton(t("acctSignOut"));
    expect(salir.disabled).toBe(false);
    expect(boton(t("modeSwitchToTest")).disabled).toBe(false);
    salir.click();
    await pasa(10);
    expect(salidas.cerrarSesion).toHaveBeenCalledTimes(1);
    // Cerrar sesión es Salir, con todo.
    expect((salidas.cerrarSesion.mock.calls[0] as unknown[] | undefined)?.[0]).toBeUndefined();
    await expect(promesa).resolves.toBe(false);
    expect(raiz()).toBeNull();
  });

  it("si Cerrar sesión borra una lista a medio armar, el paso se cierra y pregunta, y la sesión sigue hasta que se conteste (#744)", async () => {
    const { salidas, promesa } = await abrir(), preguntar = vi.fn(() => expect(raiz()).toBeNull());
    // La pregunta tarda en bajar: el toque contesta en el acto, y otro no la pide dos veces.
    let baja: (p: () => void) => void = () => undefined;
    const pedir = vi.fn(() => new Promise<() => void>((r) => (baja = r)));
    Object.assign(salidas, { preguntaAlSalir: pedir });
    const antes = raiz()?.innerHTML, salir = boton(t("acctSignOut"));
    salir.click();
    expect(raiz()?.innerHTML).not.toBe(antes);
    salir.click();
    await pasa(10);
    expect(pedir).toHaveBeenCalledTimes(1);
    baja(preguntar);
    await pasa(10);
    expect(preguntar).toHaveBeenCalledTimes(1);
    expect(salidas.cerrarSesion).not.toHaveBeenCalled();
    await expect(promesa).resolves.toBe(false);
  });

  it("si esa pregunta no baja con la red colgada, el botón vuelve y lo dice: no sale borrando la lista sin preguntar (#744)", async () => {
    const { salidas } = await abrir();
    Object.assign(salidas, { preguntaAlSalir: () => new Promise(() => undefined) });
    boton(t("acctSignOut")).click();
    await pasa(TOPE_CERRAR_MS + 10);
    expect(salidas.cerrarSesion).not.toHaveBeenCalled();
    expect(boton(t("acctSignOut")).disabled).toBe(false);
    expect(textoDe()).toContain(t("clErrRed"));
    // Con la red de vuelta, el mismo botón sale.
    Object.assign(salidas, { preguntaAlSalir: async () => null });
    boton(t("acctSignOut")).click();
    await pasa(10);
    expect(salidas.cerrarSesion).toHaveBeenCalledTimes(1);
  });

  it("«Pasar a Prueba» llama al cambio de modo; desde el sorteo queda apagado con la nota de por qué", async () => {
    const { salidas } = await abrir();
    boton(t("modeSwitchToTest")).click();
    expect(salidas.pasarAPrueba).toHaveBeenCalledTimes(1);
    boton(t("acctSignOut")).click();
    await pasa(10);
    await abrir({}, { para: "sorteo" }, {}, false);
    expect(boton(t("modeSwitchToTest")).disabled).toBe(true);
    expect(textoDe()).toContain(t("modeSwitchBlocked"));
  });

  it("no hay explicación bajo Pasar a Prueba", async () => {
    await abrir();
    expect(raiz()?.querySelector(".cl-cuenta-modo")).toBeNull();
    const notaVieja = "En Prueba entrás de nuevo. Tu cuenta de Oficial te espera.";
    expect(textoDe()).not.toContain(notaVieja);
  });

  it("«Cerrar sesión» con la red colgada: a los 12 segundos el paso se cierra igual y nadie queda encerrado", async () => {
    const { salidas, promesa } = await abrir();
    salidas.cerrarSesion.mockImplementation(() => new Promise<undefined>(() => undefined));
    boton(t("acctSignOut")).click();
    await pasa(10);
    expect(raiz()).not.toBeNull();
    expect(textoDe()).toContain(t("clCerrando"));
    await pasa(TOPE_CERRAR_MS);
    await expect(promesa).resolves.toBe(false);
    expect(raiz()).toBeNull();
  });

  it("con la red colgada, «Cerrar sesión y entrar de nuevo» cierra el paso pero no vuelve a entrar encima del cierre", async () => {
    const { salidas, promesa } = await abrir({}, {}, { activarCuenta: vi.fn(async () => Promise.reject(new Error("pollar-activacion-tope"))) });
    salidas.cerrarSesion.mockImplementation(() => new Promise<undefined>(() => undefined));
    principal().click();
    await pasa();
    principal().click();
    await pasa(TOPE_CERRAR_MS + 10);
    await expect(promesa).resolves.toBe(false);
    expect(salidas.entrarDeNuevo).not.toHaveBeenCalled();
  });

  it("la sesión cambia con el paso abierto: se cierra con false", async () => {
    const { promesa } = await abrir({}, { direccion: "GAAA" });
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GBBB" }));
    await expect(promesa).resolves.toBe(false);
    expect(raiz()).toBeNull();
  });
});

describe("los avisos de la cuenta", () => {
  it("un aviso mientras se lee no arma otra lectura encima: se lee una sola vez más, al terminar", async () => {
    let lecturas = 0;
    const lenta = vi.fn(
      () =>
        new Promise<Est>((r) => {
          lecturas++;
          setTimeout(() => r({ ...NUEVA }), 1_000);
        }),
    );
    const { avisar } = await abrir({}, {}, { estadoOficial: lenta });
    // La lectura al abrir sigue en vuelo: dos avisos separados, como los de la co-firma del kit.
    expect(lecturas).toBe(1);
    avisar();
    await pasa(400);
    avisar();
    expect(lecturas).toBe(1);
    await pasa(5_000);
    expect(lecturas).toBe(2);
  });
});

describe("el final", () => {
  it("al entrar sin lista: el texto del primer sello y Seguir deja la confirmación marcada", async () => {
    const marcar = vi.fn();
    const alSeguir = vi.fn();
    const { promesa } = await abrir({ activacion: "lista", proteccion: "lista" }, { para: "entrada", primerOficial: { pendiente: () => true, marcar }, alSeguir });
    expect(textoDe()).toContain("Solo se publica el sello, nunca los nombres.");
    expect(principal().textContent).toBe(t("clSeguir"));
    principal().click();
    expect(marcar).toHaveBeenCalledTimes(1);
    expect(alSeguir).toHaveBeenCalledTimes(1);
    await expect(promesa).resolves.toBe(true);
  });

  it("para sellar: el texto del primer sello en Oficial, lo marca al tocar, y el foco vuelve al botón", async () => {
    const marcar = vi.fn();
    const volverA = document.getElementById("btn-freeze") as HTMLButtonElement;
    const alSeguir = vi.fn();
    const { promesa } = await abrir({ activacion: "lista", proteccion: "lista" }, { para: "sello", primerOficial: { pendiente: () => true, marcar }, volverA, alSeguir });
    expect(textoDe()).toContain("Solo se publica el sello, nunca los nombres.");
    expect(principal().textContent).toBe(t("freeze"));
    principal().click();
    expect(marcar).toHaveBeenCalledTimes(1);
    expect(alSeguir).toHaveBeenCalledTimes(1);
    await expect(promesa).resolves.toBe(true);
    expect(document.activeElement).toBe(volverA);
  });

  it("«Volver» resuelve false sin sellar; Escape al final tampoco sella", async () => {
    const alSeguir = vi.fn();
    const a = await abrir({ activacion: "lista", proteccion: "lista" }, { para: "sello", alSeguir });
    boton(t("clVolver")).click();
    await expect(a.promesa).resolves.toBe(false);
    const b = await abrir({ activacion: "lista", proteccion: "lista" }, { para: "sorteo", alSeguir });
    esc();
    await expect(b.promesa).resolves.toBe(false);
    expect(alSeguir).not.toHaveBeenCalled();
  });
});

describe("el idioma", () => {
  it("cambiar el idioma repinta el paso", async () => {
    await abrir();
    expect(textoDe()).toContain("Dejá tu cuenta lista");
    boton("EN").click();
    await pasa(10);
    expect(textoDe()).toContain("Get your account ready");
    expect(principal().textContent).toBe("Activate my account");
    setLang("es");
  });

});

describe("lo que se ve mientras activa", () => {
  it("«Activando…» se lee una sola vez, en la principal; la línea de estado lo dice solo para el lector de pantalla", async () => {
    await abrir({}, {}, { activarCuenta: vi.fn(() => new Promise<never>(() => undefined)) });
    principal().click();
    await pasa(10);
    expect(principal().disabled).toBe(true);
    expect(principal().textContent).toBe(t("clActivarHaciendo"));
    // Ocupada, no a la espera de algo: entera y con la ruedita, no con el borde punteado de «Confirmar» sin código.
    expect(principal().getAttribute("aria-busy")).toBe("true");
    const estado = raiz()?.querySelector(".cl-estado") as HTMLElement;
    expect(estado.textContent).toBe(t("clActivarHaciendo"));
    expect(estado.classList.contains("sr-only")).toBe(true);
    expect(raiz()?.querySelector(".cl-palabra")).toBeNull();
    // A los 8 segundos la línea dice otra cosa, y entonces sí se ve.
    await pasa(8_100);
    expect(estado.textContent).toBe(t("clActivarLento"));
    expect(estado.classList.contains("sr-only")).toBe(false);
  });
});

describe("la muestra y la pantalla no traen la billetera", () => {
  it("cuenta-lista.ts solo usa los tipos de la billetera (no la importa)", () => {
    const fuente = readFileSync(resolve(process.cwd(), "src/ui/cuenta-lista.ts"), "utf8");
    const imports = fuente.split("\n").filter((l) => /^import /.test(l) && l.includes("wallet-pollar"));
    expect(imports.every((l) => l.startsWith("import type"))).toBe(true);
  });
});

describe("con un error a la vista, la pantalla conserva su primera línea", () => {
  const MALO = new Error("SDK_INVALID_OTP");

  it.each(["es", "en"] as const)("con el código mandado y un código malo se ve el error y a qué correo se mandó (%s)", async (lang) => {
    setLang(lang);
    const confirmar = vi.fn(async (_c: string): Promise<boolean> => {
      throw MALO;
    });
    await abrir({ activacion: "lista" }, {}, { confirmarCodigoDeProteccion: confirmar });
    principal().click();
    await pasa();
    escribir("#cl-codigo", "AB12CD34E");
    principal().click();
    await pasa();
    expect(alerta()).toContain(t("protBadCode"));
    const [antes = "", despues = ""] = t("protCodeLead").split("{mail}");
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe(`${antes}n•••@gmail.com${despues}`);
    expect(raiz()?.querySelector(".cl-bajada b")?.textContent).toBe("n•••@gmail.com");
    // Y pedir otro código está a la vista aunque no pasaron los 20 segundos.
    expect(raiz()?.querySelector('[data-accion="otro-codigo"]')).not.toBeNull();
  });

  it.each(["es", "en"] as const)("con otro celular y un error se ve el error y la línea de confirmar (%s)", async (lang) => {
    setLang(lang);
    const inicial = { proteccion: "aparato-nuevo" as const, correoConfirmado: true, correoDeLaCuenta: "cuenta@mail.com", unicoNavegador: false };
    const mandar = vi.fn(async (): Promise<void> => {
      throw new Error("algo raro");
    });
    await abrir(inicial, { celular: true }, { mandarCodigoParaEsteAparato: mandar });
    principal().click();
    await pasa();
    expect(mandar).toHaveBeenCalledTimes(1);
    expect(alerta()).toContain(t("protFalla"));
    expect(raiz()?.querySelector(".cl-bajada")?.textContent).toBe(t("clAparatoTextoCel"));
  });
});

describe("el tic del código repinta al cruzar los 20 y los 30 segundos, aunque se atrase", () => {
  it("si el reloj salta de 19 a 21 segundos, aparecen el aviso de Spam y otro código", async () => {
    await abrir({ activacion: "lista" });
    principal().click();
    await pasa();
    await pasa(18_000);
    expect(textoDe()).not.toContain(t("clCorreoSpam"));
    // El navegador frenó el intervalo: en el próximo tic ya pasaron más de 20 segundos.
    vi.setSystemTime(Date.now() + 2_500);
    await pasa(1_000);
    expect(textoDe()).toContain(t("clCorreoSpam"));
    expect(raiz()?.querySelector('[data-accion="otro-codigo"]')).not.toBeNull();
  });

  it("si salta de 25 a 34, el botón queda listo para pedir otro código", async () => {
    await abrir({ activacion: "lista" });
    principal().click();
    await pasa();
    await pasa(24_000);
    const otro = (): HTMLButtonElement | null => raiz()?.querySelector('[data-accion="otro-codigo"]') ?? null;
    expect(otro()?.disabled).toBe(true);
    vi.setSystemTime(Date.now() + 8_000);
    await pasa(1_000);
    expect(otro()?.disabled).toBe(false);
    expect(otro()?.textContent).toBe(t("protOtroCodigo"));
  });
});

describe("el foco vuelve al pliegue que lo tenía", () => {
  it("un resumen igual en otra parte de la pantalla no roba el foco al repintar", async () => {
    const { avisar } = await abrir({ activacion: "lista", proteccion: "sin-forma", unicoNavegador: false });
    const resumen = raiz()?.querySelector<HTMLElement>("summary[data-pliegue]") as HTMLElement;
    expect(resumen.dataset.pliegue).toBe("pagoMasDetalles");
    // Otro resumen con la misma acción y antes en el documento: antes del arreglo, el repintado le daba el foco a este.
    const impostor = document.createElement("summary");
    impostor.dataset.accion = "mas-detalles";
    impostor.tabIndex = 0;
    raiz()?.prepend(impostor);
    resumen.tabIndex = 0;
    resumen.focus();
    expect(document.activeElement).toBe(resumen);
    avisar();
    await pasa(2_000);
    const despues = raiz()?.querySelector<HTMLElement>("summary[data-pliegue]") as HTMLElement;
    expect(despues).not.toBe(resumen);
    expect(document.activeElement).toBe(despues);
    expect(document.activeElement).not.toBe(impostor);
  });

  it("cada pliegue lleva su propio identificador", async () => {
    await abrir({ activacion: "lista" }, { celular: true, puedeUsarDesbloqueo: async () => true });
    const claves = [...(raiz()?.querySelectorAll<HTMLElement>("summary[data-pliegue]") ?? [])].map((s) => s.dataset.pliegue);
    expect(claves).toEqual(["clQueEsDesbloqueo"]);
  });
});
