// @vitest-environment jsdom
/**
 * Las pantallas de después del sorteo (Ganaste, quien no ganó, la campaña terminada) bajan en su propio trozo, que la página
 * pide sola cuando su primera pantalla quedó pintada. Con la red cortada entre esa primera pintura y el sorteo la página sigue
 * como siempre: la lista cierra, el resultado llega y queda a la vista la espera, sin una pantalla en blanco ni un error y con
 * las mismas consultas a la sala que con el trozo bajado. Cuando la red vuelve, el trozo baja y aparece el resultado con su
 * festejo. Si con la red andando el trozo falla dos veces seguidas con una pantalla esperándolo, la página recarga una sola vez:
 * antes se pide a sí misma y recarga solo si contesta bien, y nunca con la persona en medio de algo. Con una sala, un trozo y una
 * página de mentira: nada sale a la red.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { setLang, texto } from "../idioma";
import {
  ESPERA_DEL_REINTENTO_MS,
  ESPERA_SIN_AVISO_DE_CALMA_MS,
  TOPE_DE_LA_COMPROBACION_MS,
  TOPE_DEL_REINTENTO_MS,
  type AccionesDeLaCuenta,
  type BotonDeGoogle,
  type DepsDelCelular,
  type EstadoPropio,
  type EstadoPublico,
  type Fase,
} from "./celular";
import { AHORA, CUENTA, OTRA_CUENTA, SESION, asentar, lectura, lecturasDe, pasar, prepararCelular, propio, publico, type Mundo } from "./celular-falso";
import * as despuesDeVerdad from "./despues";
import { guardarMemoria, SIN_CUENTA, type MemoriaDeCampana } from "./memoria";
import { pintarAviso } from "./piezas";
import { TEXTOS_CAMPANA } from "./textos";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

const es = TEXTOS_CAMPANA.es;
const SALA = "evento-ejemplo";
const CODIGO = "4821";

/** El trozo de después detrás de una red que se puede cortar: sin red falla como falla un import() sin conexión. */
function trozoConRed() {
  let cortada = false;
  const pedido = vi.fn(async (): Promise<typeof despuesDeVerdad> => {
    if (cortada) throw new TypeError("Failed to fetch dynamically imported module");
    return despuesDeVerdad;
  });
  return {
    pedido,
    cortar: () => {
      cortada = true;
    },
    volver: () => {
      cortada = false;
    },
  };
}

/** La sala de mentira: la prueba le cambia la fase, y cuenta cada consulta propia y cada pedido del resultado. */
function salaDeMentira(o: { gano: boolean; codigo?: string; persona?: boolean }) {
  let fase: Fase = "abierta";
  const yo = vi.fn(async (): Promise<EstadoPropio> => ({
    ...propio(fase),
    ...(fase === "sorteada" ? { gano: o.gano, ...(o.codigo ? { codigo: o.codigo } : {}) } : {}),
  }));
  const ganadora = o.persona ? "p1:aaaaaaaaaaaaaaaaaaaaaaaaaa" : o.gano ? CUENTA : OTRA_CUENTA;
  const resultado = vi.fn(async () => (fase === "sorteada" ? { ganadoras: [ganadora], comprobante: "/verificar.html?demo=1" } : null));
  return {
    yo,
    resultado,
    pasarA: (nueva: Fase) => {
      fase = nueva;
    },
    consultas: () => ({ yo: yo.mock.calls.length, resultado: resultado.mock.calls.length }),
  };
}

/**
 * La página que se pide a sí misma antes de recargar. En cada prueba contesta bien enseguida, salvo que la prueba la cambie.
 * Sin esto el pedido saldría a la red de verdad.
 */
let comprobacion: Mock<typeof fetch>;

/**
 * Una comprobación con la primera respuesta en manos de la prueba: contesta cuando la prueba dice, o se corta cuando vence su
 * tope, como un pedido de verdad. Las siguientes contestan bien enseguida.
 */
function comprobacionEnVilo() {
  let veces = 0;
  let contestar: (ok: boolean) => void = () => undefined;
  const pedido = vi.fn<typeof fetch>((_direccion, init) => {
    veces += 1;
    if (veces > 1) return Promise.resolve({ ok: true } as Response);
    return new Promise<Response>((resolver, rechazar) => {
      contestar = (ok) => resolver({ ok } as Response);
      init?.signal?.addEventListener("abort", () => rechazar(new DOMException("Se cortó", "AbortError")));
    });
  });
  vi.stubGlobal("fetch", pedido);
  return { pedido, contestar: (ok = true) => contestar(ok) };
}

function almacenFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => {
      datos.delete(clave);
    },
    setItem: (clave, valor) => {
      datos.set(clave, valor);
    },
  };
}

/** El celular de una persona que ya estaba anotada, con lo que recuerda de esta sala. */
function memoriaDe(cambios: Partial<MemoriaDeCampana> = {}): Storage {
  const memoria = almacenFalso();
  guardarMemoria(memoria, SALA, { cuenta: CUENTA, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA, ...cambios });
  return memoria;
}

/** Un botón de Google que no se usa: en una campaña de personas, quien ya está anotada se reconoce por su celular. */
const google: BotonDeGoogle = { montar: () => () => undefined };

/** Las secciones que se ven, con lo que dicen. Una pantalla en blanco es una lista vacía. */
const aLaVista = (raiz: HTMLElement): string[] =>
  [...raiz.querySelectorAll<HTMLElement>("#cmp-estado, #cmp-saber, #cmp-hola, #cmp-adentro, #cmp-pie")]
    .filter((seccion) => !seccion.hidden && (seccion.textContent ?? "").trim() !== "")
    .map((seccion) => seccion.id);
const tituloDe = (raiz: HTMLElement, selector: string): string => raiz.querySelector(`${selector} h1`)?.textContent ?? "";
/** Lo que diría que algo salió mal: una línea de error, un aviso de problema o el de sin conexión. */
const errores = (raiz: HTMLElement): string[] => {
  const sinRed = es.cpSinRed ?? "";
  return [
    ...[...raiz.querySelectorAll<HTMLElement>(".cmp-error, .cmp-alerta")].filter((e) => !e.hidden && e.closest("[hidden]") === null).map((e) => e.className),
    ...(sinRed !== "" && (raiz.textContent ?? "").includes(sinRed) ? [sinRed] : []),
  ];
};

/** La espera de quien está en la lista, entera y a la vista, sin error. */
function esperaALaVista(mundo: Mundo): void {
  expect(aLaVista(mundo.raiz)).toEqual(["cmp-adentro"]);
  expect([es.cpAdentro, es.cpYaEstabas]).toContain(tituloDe(mundo.raiz, "#cmp-adentro"));
  expect(mundo.raiz.querySelector("#cmp-adentro .cmp-al-dia")).not.toBeNull();
  expect(errores(mundo.raiz)).toEqual([]);
}

/**
 * Del montaje al sorteo: la primera pintura, el pedido del trozo cuando el navegador queda libre, la lista que cierra y la sala
 * que dice el resultado. Con `cortar`, la red se corta justo después de la primera pintura.
 */
async function hastaElSorteo(o: { cortar: boolean; gano?: boolean; cambios?: Partial<DepsDelCelular> }) {
  const red = trozoConRed();
  const sala = salaDeMentira({ gano: o.gano ?? true });
  const mundo = await prepararCelular({ sesion: async () => SESION, yo: sala.yo, resultado: sala.resultado, bajarDespues: red.pedido, ...o.cambios });
  esperaALaVista(mundo);
  // La primera pintura no espera ni pide el trozo: sale cuando el navegador queda libre.
  expect(red.pedido).not.toHaveBeenCalled();
  if (o.cortar) red.cortar();
  await pasar(ESPERA_SIN_AVISO_DE_CALMA_MS);
  expect(red.pedido).toHaveBeenCalledTimes(1);
  sala.pasarA("cerrada");
  await mundo.disparar(15_000);
  sala.pasarA("sellada");
  await mundo.disparar(15_000);
  sala.pasarA("sorteada");
  await mundo.disparar(15_000);
  return { red, sala, mundo };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  sessionStorage.clear();
  comprobacion = vi.fn<typeof fetch>(async () => ({ ok: true }) as Response);
  vi.stubGlobal("fetch", comprobacion);
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("el trozo de después, con la red bien", () => {
  it("se pide una sola vez, después de la primera pintura, y Ganaste sale en la misma consulta que trae el resultado", async () => {
    const { red, mundo } = await hastaElSorteo({ cortar: false });
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-festejo-grande")).not.toBeNull();
    // Las consultas de después no lo vuelven a pedir: ya está.
    await mundo.disparar(60_000);
    await mundo.volver();
    expect(red.pedido).toHaveBeenCalledTimes(1);
  });
});

describe("con la red cortada entre la primera pintura y el sorteo", () => {
  it("la lista cierra, llega el resultado y queda la espera a la vista, sin pantalla en blanco ni error", async () => {
    const { red, mundo } = await hastaElSorteo({ cortar: true });
    esperaALaVista(mundo);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe("");
    // Se volvió a pedir en cada consulta y cuando la lista cerró, y cada vez falló.
    expect(red.pedido.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("le pregunta a la sala lo mismo que con el trozo bajado, también después del resultado", async () => {
    const conRed = await hastaElSorteo({ cortar: false });
    const sinRed = await hastaElSorteo({ cortar: true });
    expect(sinRed.sala.consultas()).toEqual(conRed.sala.consultas());
    // Después del resultado las dos siguen al ritmo de Ganaste, una consulta por minuto.
    await conRed.mundo.disparar(60_000);
    await sinRed.mundo.disparar(60_000);
    await conRed.mundo.disparar(15_000);
    await sinRed.mundo.disparar(15_000);
    expect(sinRed.sala.consultas()).toEqual(conRed.sala.consultas());
  });

  it("cuando vuelve la red, el trozo baja solo y aparece Ganaste con su festejo", async () => {
    const { red, mundo } = await hastaElSorteo({ cortar: true });
    const antes = red.pedido.mock.calls.length;
    red.volver();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(red.pedido).toHaveBeenCalledTimes(antes + 1);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-festejo-grande")).not.toBeNull();
    expect(mundo.raiz.querySelector("#cmp-estado .primary")?.textContent).toBe(es.cpRecibir);
    expect(errores(mundo.raiz)).toEqual([]);
  });

  it("mientras la red no vuelve lo pide de nuevo con esperas que se duplican hasta un minuto, sin sumar consultas a la sala", async () => {
    const { red, sala, mundo } = await hastaElSorteo({ cortar: true });
    const consultas = sala.consultas();
    const pedidos = (): number => red.pedido.mock.calls.length;
    let antes = pedidos();
    const esperas = [3_000, 6_000, 12_000, 24_000, 48_000, 60_000, 60_000];
    expect(esperas[0]).toBe(ESPERA_DEL_REINTENTO_MS);
    expect(esperas.at(-1)).toBe(TOPE_DEL_REINTENTO_MS);
    for (const espera of esperas) {
      await pasar(espera - 1);
      expect(pedidos()).toBe(antes);
      await pasar(1);
      expect(pedidos()).toBe(antes + 1);
      antes = pedidos();
    }
    expect(sala.consultas()).toEqual(consultas);
    esperaALaVista(mundo);
  });

  it("quien no ganó sigue viendo la espera y, con la red, ve que salió otra persona", async () => {
    const { red, mundo } = await hastaElSorteo({ cortar: true, gano: false });
    esperaALaVista(mundo);
    red.volver();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpOtraPersona);
    expect(mundo.raiz.querySelector<HTMLAnchorElement>("#cmp-estado .primary")?.getAttribute("href")).toBe("/verificar.html?demo=1");
  });

  it("con la pestaña escondida no lo pide: lo pide al volver a verla, y Ganaste aparece", async () => {
    const { red, mundo } = await hastaElSorteo({ cortar: true });
    mundo.ponerVisible(false);
    red.volver();
    const antes = red.pedido.mock.calls.length;
    await pasar(5 * 60_000);
    expect(red.pedido).toHaveBeenCalledTimes(antes);
    esperaALaVista(mundo);
    mundo.ponerVisible(true);
    await mundo.volver();
    expect(red.pedido).toHaveBeenCalledTimes(antes + 1);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
  });

  it("en una campaña de personas, Ganaste llega con su código cuando vuelve la red", async () => {
    const red = trozoConRed();
    const sala = salaDeMentira({ gano: true, codigo: CODIGO, persona: true });
    const memoria = memoriaDe({ cuenta: SIN_CUENTA });
    const mundo = await prepararCelular({ persona: { google, pantallas: PANTALLAS_DE_PERSONA }, sala: SALA, memoria, yo: sala.yo, resultado: sala.resultado, bajarDespues: red.pedido });
    esperaALaVista(mundo);
    red.cortar();
    await pasar(ESPERA_SIN_AVISO_DE_CALMA_MS);
    sala.pasarA("sellada");
    await mundo.disparar(15_000);
    sala.pasarA("sorteada");
    await mundo.disparar(15_000);
    esperaALaVista(mundo);
    red.volver();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(mundo.raiz.querySelector("#cmp-estado .cmp-codigo")?.textContent).toBe(CODIGO);
  });
});

describe("quien recarga y ya sabe su resultado", () => {
  /** Lo que `participar.ts` muestra mientras carga la campaña, antes de montar el celular. */
  const cargando = (raiz: HTMLElement): void => {
    const estado = raiz.querySelector<HTMLElement>("#cmp-estado");
    if (estado) pintarAviso(estado, texto("cpCargando"));
  };

  it("pide el trozo junto con la primera consulta, sin esperar su respuesta, y pinta Ganaste", async () => {
    const red = trozoConRed();
    let responder: (valor: EstadoPublico) => void = () => undefined;
    const mundo = await prepararCelular({
      memoria: memoriaDe({ fase: "sorteada", resultado: "gano" }),
      sala: SALA,
      publico: () => new Promise<EstadoPublico>((resolver) => {
        responder = resolver;
      }),
      yo: async () => ({ ...propio("sorteada"), gano: true }),
      bajarDespues: red.pedido,
    }, false, cargando);
    // La sala todavía no contestó y el trozo ya salió.
    expect(red.pedido).toHaveBeenCalledTimes(1);
    responder({ ...publico(), fase: "sorteada" });
    await pasar(50);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(red.pedido).toHaveBeenCalledTimes(1);
  });

  it("sin red para el trozo sigue el Un momento de la carga, recarga una vez, y con la red aparece Ganaste", async () => {
    const red = trozoConRed();
    red.cortar();
    const recargar = vi.fn();
    const mundo = await prepararCelular({
      memoria: memoriaDe({ fase: "sorteada", resultado: "gano" }),
      sala: SALA,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true }),
      bajarDespues: red.pedido,
      recargar,
    }, false, cargando);
    await pasar(50);
    expect(aLaVista(mundo.raiz)).toEqual(["cmp-estado"]);
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toBe(es.cpCargando);
    expect(errores(mundo.raiz)).toEqual([]);
    // Con Ganaste esperando, el trozo ya falló dos veces seguidas con la red andando: la página se pidió a sí misma, contestó y
    // recargó, una sola vez.
    expect(comprobacion).toHaveBeenCalledTimes(1);
    expect(recargar).toHaveBeenCalledTimes(1);
    red.volver();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(recargar).toHaveBeenCalledTimes(1);
  });
});

describe("si el trozo sigue sin bajar con la red andando, la página recarga una vez", () => {
  const MARCA = `tinkazo.cmp.recarga.${SALA}`;
  /** Un celular que recuerda esta sala: al recargar vuelve a su pantalla. */
  const conMemoria = (recargar: () => void): Partial<DepsDelCelular> => ({ recargar, sala: SALA, memoria: almacenFalso() });

  it("dos fallas seguidas con Ganaste esperando recargan una sola vez, y la marca evita la segunda", async () => {
    const recargar = vi.fn();
    const { red, mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    // Una falla con Ganaste esperando todavía no recarga, ni pide la página.
    expect(recargar).not.toHaveBeenCalled();
    expect(comprobacion).not.toHaveBeenCalled();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    // A la segunda, la página se pide a sí misma, sin caché y con un tope, contesta bien y recarga.
    expect(comprobacion).toHaveBeenCalledTimes(1);
    expect(comprobacion).toHaveBeenCalledWith(location.href, expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }));
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA)).toBe("1");
    // Si la recarga no se llevó la página, siguen los reintentos, y la marca no deja recargar de nuevo ni pedir la página.
    await pasar(2 * ESPERA_DEL_REINTENTO_MS);
    await mundo.disparar(60_000);
    await pasar(4 * ESPERA_DEL_REINTENTO_MS);
    expect(red.pedido.mock.calls.length).toBeGreaterThan(5);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(comprobacion).toHaveBeenCalledTimes(1);
    esperaALaVista(mundo);
    // Cuando el trozo baja, aparece Ganaste y la marca se va.
    red.volver();
    await pasar(TOPE_DEL_REINTENTO_MS);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    expect(sessionStorage.getItem(MARCA)).toBeNull();
  });

  it("recarga recién cuando la página contestó bien, y recién ahí pone la marca", async () => {
    const enVilo = comprobacionEnVilo();
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(enVilo.pedido).toHaveBeenCalledTimes(1);
    // Mientras la página no contesta, ni recarga ni marca, y la espera sigue a la vista.
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    esperaALaVista(mundo);
    enVilo.contestar(true);
    await pasar(0);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA)).toBe("1");
  });

  it("si la página no se puede traer, no recarga ni pone la marca: siguen los reintentos y prueba de nuevo en la falla siguiente", async () => {
    // La primera vez el pedido no sale (un wifi sin salida), la segunda contesta con un error y la tercera contesta bien.
    comprobacion.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({ ok: false } as Response);
    const recargar = vi.fn();
    const { red, mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(comprobacion).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    esperaALaVista(mundo);
    await pasar(2 * ESPERA_DEL_REINTENTO_MS);
    expect(comprobacion).toHaveBeenCalledTimes(2);
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    esperaALaVista(mundo);
    // El trozo se siguió pidiendo en cada reintento, y a la falla siguiente la página contesta bien: recarga, una vez.
    const pedidosDelTrozo = red.pedido.mock.calls.length;
    await pasar(4 * ESPERA_DEL_REINTENTO_MS);
    expect(red.pedido.mock.calls.length).toBe(pedidosDelTrozo + 1);
    expect(comprobacion).toHaveBeenCalledTimes(3);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA)).toBe("1");
  });

  it("si la página no contesta a tiempo, el pedido se corta sin recargar ni marcar, y la falla siguiente prueba de nuevo", async () => {
    const enVilo = comprobacionEnVilo();
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    await pasar(ESPERA_DEL_REINTENTO_MS);
    const senal = enVilo.pedido.mock.calls[0]?.[1]?.signal;
    expect(senal?.aborted).toBe(false);
    await pasar(TOPE_DE_LA_COMPROBACION_MS);
    expect(senal?.aborted).toBe(true);
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    esperaALaVista(mundo);
    await pasar(2 * ESPERA_DEL_REINTENTO_MS);
    expect(enVilo.pedido).toHaveBeenCalledTimes(2);
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it("si armar el corte de la comprobación falla, la página no queda trabada: la falla siguiente vuelve a probar", async () => {
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    // Un navegador sin AbortController: armar el corte de la comprobación lanza.
    const deVerdad = globalThis.AbortController;
    let armados = 0;
    class SinCorte {
      constructor() {
        armados += 1;
        throw new TypeError("AbortController is not a constructor");
      }
    }
    vi.stubGlobal("AbortController", SinCorte);
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(armados).toBe(1);
    expect(comprobacion).not.toHaveBeenCalled();
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    esperaALaVista(mundo);
    // La falla siguiente vuelve a intentarlo: la primera no dejó nada puesto que lo impida.
    await pasar(2 * ESPERA_DEL_REINTENTO_MS);
    expect(armados).toBe(2);
    expect(recargar).not.toHaveBeenCalled();
    esperaALaVista(mundo);
    // Con el corte de vuelta, la falla siguiente comprueba la página y recarga, una vez.
    vi.stubGlobal("AbortController", deVerdad);
    await pasar(4 * ESPERA_DEL_REINTENTO_MS);
    expect(comprobacion).toHaveBeenCalledTimes(1);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA)).toBe("1");
  });

  it("con la tarjeta de confirmar el correo en curso no recarga: lo deja para la falla siguiente", async () => {
    const enVilo = comprobacionEnVilo();
    let fallarElCodigo: (error: Error) => void = () => undefined;
    const acciones: AccionesDeLaCuenta = {
      puedeDesbloqueo: vi.fn(async () => false),
      mandarCodigo: vi.fn(() => new Promise<void>((_resolver, rechazar) => {
        fallarElCodigo = rechazar;
      })),
      confirmarCodigo: vi.fn(async () => lectura("lista", { protegida: true, correoDeLaSesionConfirmado: true })),
      usarDesbloqueo: vi.fn(async () => false),
      alCambiar: vi.fn(() => () => undefined),
    };
    const red = trozoConRed();
    const sala = salaDeMentira({ gano: true });
    const recargar = vi.fn();
    const mundo = await prepararCelular({
      sesion: async () => SESION,
      yo: sala.yo,
      resultado: sala.resultado,
      bajarDespues: red.pedido,
      cuenta: { leer: lecturasDe(lectura("falta", { puedeMandar: true, correoTapado: "a•••@ejemplo.com" })), confirmar: async () => acciones },
      ...conMemoria(recargar),
    });
    red.cortar();
    // En la espera aparece la tarjeta, todavía sin tocar.
    const tarjeta = mundo.raiz.querySelector<HTMLElement>("#cmp-cuenta") as HTMLElement;
    await vi.waitFor(() => expect(tarjeta.querySelector(".primary")).not.toBeNull());
    for (const fase of ["cerrada", "sellada", "sorteada"] as const) {
      sala.pasarA(fase);
      await mundo.disparar(15_000);
    }
    // Llegó el resultado sin el trozo: dos fallas, y la página se está comprobando.
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(enVilo.pedido).toHaveBeenCalledTimes(1);
    // Mientras tanto la persona pide el código: la tarjeta queda en curso, esperando el correo.
    tarjeta.querySelector<HTMLButtonElement>(".primary")?.click();
    await pasar(100);
    expect(acciones.mandarCodigo).toHaveBeenCalledTimes(1);
    expect(tarjeta.hidden).toBe(false);
    // La página contesta bien, pero no recarga: se llevaría el código a medias.
    enVilo.contestar(true);
    await pasar(0);
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    // Con la tarjeta en curso, las fallas siguientes ni siquiera piden la página.
    await pasar(2 * ESPERA_DEL_REINTENTO_MS);
    expect(red.pedido.mock.calls.length).toBeGreaterThan(3);
    expect(enVilo.pedido).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
    // El pedido del código falla y la tarjeta queda libre: en la falla siguiente la página se comprueba y recarga, una vez.
    fallarElCodigo(new Error("sin respuesta"));
    await pasar(4 * ESPERA_DEL_REINTENTO_MS);
    expect(enVilo.pedido).toHaveBeenCalledTimes(2);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(MARCA)).toBe("1");
  });

  it("con Recibir en curso no recarga: si el trozo baja mientras se comprueba la página, la respuesta no se lleva Ganaste", async () => {
    const enVilo = comprobacionEnVilo();
    const red = trozoConRed();
    red.cortar();
    const recargar = vi.fn();
    const recibir = vi.fn();
    let decir: (quien: "si") => void = () => undefined;
    const laSesionEs = vi.fn(() => new Promise<"si" | "otra" | "no-se-sabe">((resolver) => {
      decir = resolver;
    }));
    const mundo = await prepararCelular({
      memoria: memoriaDe({ fase: "sorteada", resultado: "gano" }),
      sala: SALA,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true }),
      bajarDespues: red.pedido,
      recargar,
      recibir,
      cuenta: { leer: async () => lectura("lista", { protegida: true, correoDeLaSesionConfirmado: true }), laSesionEs },
    });
    await pasar(50);
    // Con Ganaste esperando, el trozo falló dos veces: la página se está comprobando.
    expect(enVilo.pedido).toHaveBeenCalledTimes(1);
    // Vuelve la red: el trozo baja y aparece Ganaste, con la comprobación todavía en camino.
    red.volver();
    await pasar(ESPERA_DEL_REINTENTO_MS);
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpGanaste);
    // La persona toca Recibir, que antes de ir compara la sesión con la cuenta.
    const boton = [...mundo.raiz.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === es.cpRecibir);
    boton?.click();
    await asentar();
    expect(boton?.getAttribute("aria-busy")).toBe("true");
    // La página contesta bien, pero ya no recarga: nada le corta Recibir.
    enVilo.contestar(true);
    await pasar(0);
    expect(recargar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(MARCA)).toBeNull();
    // Termina la comparación y Recibir sigue a su destino.
    await vi.waitFor(() => expect(laSesionEs).toHaveBeenCalledTimes(1));
    decir("si");
    await pasar(0);
    expect(recibir).toHaveBeenCalledTimes(1);
    expect(recargar).not.toHaveBeenCalled();
  });

  it("con la marca de una recarga anterior en esta pestaña no vuelve a recargar", async () => {
    sessionStorage.setItem(MARCA, "1");
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    await pasar(7 * ESPERA_DEL_REINTENTO_MS);
    expect(recargar).not.toHaveBeenCalled();
    expect(comprobacion).not.toHaveBeenCalled();
    esperaALaVista(mundo);
  });

  it("sin una pantalla esperando el trozo, las fallas no recargan: siguen los reintentos de siempre", async () => {
    const red = trozoConRed();
    const sala = salaDeMentira({ gano: true });
    const recargar = vi.fn();
    const mundo = await prepararCelular({ sesion: async () => SESION, yo: sala.yo, resultado: sala.resultado, bajarDespues: red.pedido, ...conMemoria(recargar) });
    red.cortar();
    await pasar(ESPERA_SIN_AVISO_DE_CALMA_MS);
    for (const fase of ["cerrada", "sellada"] as const) {
      sala.pasarA(fase);
      for (let vuelta = 0; vuelta < 3; vuelta += 1) await mundo.disparar(15_000);
    }
    expect(red.pedido.mock.calls.length).toBeGreaterThan(5);
    expect(recargar).not.toHaveBeenCalled();
    esperaALaVista(mundo);
  });

  it("fuera de línea no recarga, aunque Ganaste espere", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: conMemoria(recargar) });
    await pasar(7 * ESPERA_DEL_REINTENTO_MS);
    expect(recargar).not.toHaveBeenCalled();
    esperaALaVista(mundo);
  });

  it("sin memoria, como la demostración, no recarga: al volver no tendría a qué pantalla ir", async () => {
    const recargar = vi.fn();
    const { mundo } = await hastaElSorteo({ cortar: true, cambios: { recargar } });
    await pasar(7 * ESPERA_DEL_REINTENTO_MS);
    expect(recargar).not.toHaveBeenCalled();
    esperaALaVista(mundo);
  });
});

describe("las pantallas que no esperan el trozo", () => {
  it("la campaña terminada sin un resultado que recordar es un aviso de la entrada: no pide ni espera nada", async () => {
    const red = trozoConRed();
    red.cortar();
    const mundo = await prepararCelular({ publico: async () => "terminada", bajarDespues: red.pedido });
    expect(tituloDe(mundo.raiz, "#cmp-estado")).toBe(es.cpTermino);
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain(es.cpPreguntaEnStand);
    await pasar(60_000);
    expect(red.pedido).not.toHaveBeenCalled();
  });

  it("el sorteo ya hecho para quien no se anotó tampoco lo pide", async () => {
    const red = trozoConRed();
    const mundo = await prepararCelular({ publico: async () => ({ ...publico(), fase: "sorteada" }), bajarDespues: red.pedido });
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain(es.cpSorteado);
    await pasar(60_000);
    expect(red.pedido).not.toHaveBeenCalled();
  });
});
