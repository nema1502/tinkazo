// @vitest-environment jsdom
/**
 * El celular de quien ganó en una campaña de personas: ve su código de cuatro cifras con una línea que le dice que se lo muestre a
 * quien organiza, quien salió por repetida ve su motivo sin hablar de cuentas, y con la sala ya borrada quien recuerda que ganó
 * no puede recibir nada desde el celular: se le dice que hable con quien organiza. Nunca se dice No ganaste sin saberlo.
 * Con un Google y una sala de mentira: nada llama a ningún servicio.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang, texto as tx } from "../idioma";
import { textoDeErrorDeAlta } from "./adentro";
import { AHORA, asentar, prepararCelular, propio, publico, type Mundo } from "./celular-falso";
import { ESPERAS_DEL_CODIGO_MS, type BotonDeGoogle, type DepsDelCelular, type EstadoPropio } from "./celular";
import { guardarMemoria, leerMemoria, SIN_CUENTA } from "./memoria";
import { TEXTOS_CAMPANA } from "./textos";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

const SALA = "evento-ejemplo";
const CODIGO = "4821";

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

/** Un botón de Google que no se usa: la persona ya está anotada y se reconoce por la llave de su celular. */
const google: BotonDeGoogle = { montar: () => () => undefined };

const texto = (raiz: HTMLElement, selector: string): string | undefined => raiz.querySelector(selector)?.textContent ?? undefined;
const pantalla = (raiz: HTMLElement): string => raiz.querySelector("#cmp-estado")?.textContent ?? "";

/** El celular de una persona que ya estaba anotada. */
function memoriaDeAnotada(resultado: "gano" | "otra" | null = null): Storage {
  const memoria = almacenFalso();
  guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: resultado ? "sorteada" : "abierta", resultado, comprobante: null, guardado: AHORA });
  return memoria;
}

/** Los textos de la página en inglés: la página de prueba arma el idioma en español. */
const EN: Partial<DepsDelCelular> = { idioma: () => "en", tx: (clave) => TEXTOS_CAMPANA.en[clave as keyof typeof TEXTOS_CAMPANA.en] ?? clave };

const sorteada = (propioDe: Partial<EstadoPropio>): Partial<DepsDelCelular> => ({
  sala: SALA,
  persona: { google, pantallas: PANTALLAS_DE_PERSONA },
  publico: async () => ({ ...publico(), fase: "sorteada" }),
  yo: async () => ({ ...propio("sorteada"), ...propioDe }),
  resultado: async () => ({ ganadoras: ["p1:aaaaaaaaaaaaaaaaaaaaaaaaaa"], comprobante: "/verificar.html?demo=1" }),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("el código de quien ganó", () => {
  it("Ganaste trae la línea con su código, en su propio renglón, y el texto entero queda en la frase", async () => {
    const mundo = await prepararCelular({ ...sorteada({ gano: true, codigo: CODIGO }), memoria: memoriaDeAnotada() });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo-linea")).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
  });

  it("en inglés dice lo mismo en inglés", async () => {
    const mundo = await prepararCelular({ ...sorteada({ gano: true, codigo: CODIGO }), ...EN, memoria: memoriaDeAnotada() });
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo-linea")).toBe(`This code is for Alcancía Andina. Show it to them: ${CODIGO}`);
  });

  it("el texto existe en los dos idiomas con su lugar para el código, sin signos prohibidos", () => {
    for (const idioma of ["es", "en"] as const) {
      const linea = TEXTOS_CAMPANA[idioma].cpTuCodigo;
      expect(linea).toContain("{codigo}");
      expect(linea).not.toMatch(/[;«»→—–·]/u);
    }
  });

  it("Ganaste no ofrece Recibir mi premio ni la línea de tocar el botón: el código está en la misma pantalla", async () => {
    for (const en of [false, true]) {
      const mundo = await prepararCelular({ ...sorteada({ gano: true, codigo: CODIGO }), ...(en ? EN : {}), memoria: memoriaDeAnotada() });
      expect(texto(mundo.raiz, "#cmp-estado h1")).toBe(en ? "You won" : "Ganaste");
      expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
      expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
      expect(mundo.raiz.querySelector("#cmp-estado .primary")).toBeNull();
      expect(mundo.raiz.querySelector("#cmp-estado .cmp-accion")).toBeNull();
      const dice = pantalla(mundo.raiz);
      expect(dice).not.toMatch(/Recibir mi premio|Get my prize|Tocá el botón|Tap the button/u);
    }
  });

  it("sin código en la respuesta de la sala no hay línea de código", async () => {
    const mundo = await prepararCelular({ ...sorteada({ gano: true }), memoria: memoriaDeAnotada() });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(pantalla(mundo.raiz)).not.toContain("Mostráselo");
    // Sin código la pantalla dice dónde entregan el premio, y sigue sin ningún botón.
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpEntregaL);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("un código que no son cuatro cifras no se muestra", async () => {
    const mundo = await prepararCelular({ ...sorteada({ gano: true, codigo: "12a4" }), memoria: memoriaDeAnotada() });
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
  });

  it("quien ya vio su código lo conserva si una consulta siguiente no lo trae", async () => {
    let respuesta: Partial<EstadoPropio> = { gano: true, codigo: CODIGO };
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => ({ ...propio("sorteada"), ...respuesta }),
      memoria: memoriaDeAnotada(),
    }, true);
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    respuesta = { gano: true, anotada: false };
    await vi.advanceTimersByTimeAsync(120_000);
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
  });

  it("una campaña de cuentas nunca muestra un código, aunque la respuesta lo traiga", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({
      memoria,
      sala: SALA,
      publico: async () => ({ ...publico(), fase: "sorteada" }),
      yo: async () => ({ ...propio("sorteada"), gano: true, codigo: CODIGO }),
    });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
  });
});

describe("quien ve Ganaste antes de que llegue su código", () => {
  /** Las consultas del reloj antes de parar: tres esperas cortas y ocho de un minuto (la primera prueba fija cuáles). */
  const CONSULTAS_DEL_SONDEO = 11;

  /** El reloj de la página pasa por todas las esperas del sondeo, una por una, hasta agotarlo. */
  async function agotarElSondeo(mundo: Mundo): Promise<void> {
    for (const ms of ESPERAS_DEL_CODIGO_MS) await mundo.disparar(ms);
  }

  /** Quien recarga ya habiendo ganado ve Ganaste desde su memoria, y la sala contesta recién después. */
  async function conLaSalaCaida(): Promise<{ mundo: Awaited<ReturnType<typeof prepararCelular>>; dar: (codigo: string) => void; preguntas: () => number }> {
    let respuesta: EstadoPropio | "red" = "red";
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => {
        preguntas += 1;
        return respuesta;
      },
      memoria: memoriaDeAnotada("gano"),
    });
    return { mundo, dar: (codigo) => { respuesta = { ...propio("sorteada"), gano: true, codigo }; }, preguntas: () => preguntas };
  }

  it("dice dónde entregan el premio, sin ningún botón, y lo muestra en la misma pantalla cuando llega", async () => {
    const { mundo, dar } = await conLaSalaCaida();
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpEntregaL);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
    dar(CODIGO);
    await mundo.disparar(15_000);
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpEntregaL);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("el sondeo son tres esperas cortas y después una por minuto: unos 10 minutos con el ritmo del celular de personas", () => {
    expect(ESPERAS_DEL_CODIGO_MS).toEqual([15_000, 30_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000]);
    expect(ESPERAS_DEL_CODIGO_MS).toHaveLength(CONSULTAS_DEL_SONDEO);
    // El celular de personas estira la espera de 15 segundos a 30 (`conectar-persona.ts`): en total son 10 minutos, más su azar.
    expect(ESPERAS_DEL_CODIGO_MS.reduce((suma, ms) => suma + (ms === 15_000 ? 30_000 : ms), 0)).toBe(10 * 60_000);
  });

  it("si la sala no contesta, sigue pidiendo sin ningún botón hasta agotar las esperas y después para con Probar de nuevo", async () => {
    const { mundo, dar, preguntas } = await conLaSalaCaida();
    const alEntrar = preguntas();
    await mundo.disparar(15_000);
    expect(preguntas()).toBe(alEntrar + 1);
    await mundo.disparar(30_000);
    expect(preguntas()).toBe(alEntrar + 2);
    // Pasadas las esperas cortas sigue una vez por minuto, y mientras tanto la pantalla dice dónde se entrega el premio, sin botón.
    for (let consulta = 3; consulta <= CONSULTAS_DEL_SONDEO; consulta += 1) {
      expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
      expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpEntregaL);
      await mundo.disparar(60_000);
      expect(preguntas()).toBe(alEntrar + consulta);
    }
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(texto(mundo.raiz, "#cmp-estado button")).toBe(TEXTOS_CAMPANA.es.cpProbarDeNuevo);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpEntregaL);
    // Agotadas las esperas, el reloj ya no pide nada.
    await mundo.disparar(60_000);
    expect(preguntas()).toBe(alEntrar + CONSULTAS_DEL_SONDEO);
    // El reintento manual trae el código a la misma pantalla y el botón se va.
    dar(CODIGO);
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-estado button")?.click();
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("Probar de nuevo da señal: el botón se apaga mientras busca, y si no llega el código lo dice y vuelve a ofrecerlo", async () => {
    let pendiente: ((r: EstadoPropio | "red") => void) | null = null;
    let manual = false;
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: () => {
        preguntas += 1;
        if (!manual) return Promise.resolve("red" as const);
        return new Promise<EstadoPropio | "red">((resolver) => {
          pendiente = resolver;
        });
      },
      memoria: memoriaDeAnotada("gano"),
    });
    await agotarElSondeo(mundo);
    const boton = (): HTMLButtonElement | null => mundo.raiz.querySelector<HTMLButtonElement>("#cmp-estado button");
    expect(boton()?.textContent).toBe(TEXTOS_CAMPANA.es.cpProbarDeNuevo);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpCodigoNoLlego);
    manual = true;
    const alAgotar = preguntas;
    // Al tocar, mientras consulta: apagado.
    boton()?.click();
    expect(preguntas).toBe(alAgotar + 1);
    expect(boton()?.disabled).toBe(true);
    // Un segundo toque mientras busca no consulta de nuevo.
    boton()?.click();
    expect(preguntas).toBe(alAgotar + 1);
    // La consulta falla por la red: una línea dice que no hay conexión (no que el código no llegó) y el botón vuelve.
    pendiente!("red");
    await asentar();
    expect(boton()?.disabled).toBe(false);
    expect(boton()?.textContent).toBe(TEXTOS_CAMPANA.es.cpProbarDeNuevo);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpSinRed);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpCodigoNoLlego);
    // Vuelve la sala, pero sin el código: lo mismo.
    boton()?.click();
    expect(boton()?.disabled).toBe(true);
    pendiente!({ ...propio("sorteada"), gano: true });
    await asentar();
    expect(boton()?.disabled).toBe(false);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpCodigoNoLlego);
    // Cada toque es una consulta y nada más: no queda ningún sondeo andando, ni el de las esperas cortas ni el de cada minuto.
    const conTodo = preguntas;
    for (const ms of new Set(ESPERAS_DEL_CODIGO_MS)) await mundo.disparar(ms);
    expect(preguntas).toBe(conTodo);
    // Cuando llega, el código se muestra y el botón se va.
    boton()?.click();
    pendiente!({ ...propio("sorteada"), gano: true, codigo: CODIGO });
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(boton()).toBeNull();
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpCodigoNoLlego);
  });

  it("Probar de nuevo con otra consulta ya en vuelo apaga el botón, consulta igual y no dice nada raro", async () => {
    let pendientes: Array<(r: EstadoPropio | "red") => void> = [];
    let enVuelo = false;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: () => {
        if (!enVuelo) return Promise.resolve("red" as const);
        return new Promise<EstadoPropio | "red">((resolver) => {
          pendientes.push(resolver);
        });
      },
      memoria: memoriaDeAnotada("gano"),
    });
    await agotarElSondeo(mundo);
    const boton = (): HTMLButtonElement | null => mundo.raiz.querySelector<HTMLButtonElement>("#cmp-estado button");
    enVuelo = true;
    // Una consulta de la vuelta a la pestaña queda en vuelo.
    void mundo.volver();
    await asentar();
    expect(pendientes).toHaveLength(1);
    // El toque no se pierde en silencio: el botón se apaga y consulta él mismo.
    boton()?.click();
    expect(boton()?.disabled).toBe(true);
    expect(pendientes).toHaveLength(2);
    pendientes[1]!({ ...propio("sorteada"), gano: true, codigo: CODIGO });
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(boton()).toBeNull();
    pendientes[0]!({ ...propio("sorteada"), gano: true, codigo: CODIGO });
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    pendientes = [];
  });

  it("la línea nueva de Probar de nuevo existe en los dos idiomas, sin signos prohibidos", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const clave of ["cpCodigoNoLlego"] as const) {
        const linea = TEXTOS_CAMPANA[idioma][clave];
        expect(linea, `${idioma} ${clave}`).toBeTruthy();
        expect(linea).not.toMatch(/[;«»→—–·]/u);
      }
    }
    expect(TEXTOS_CAMPANA.en.cpCodigoNoLlego).toMatch(/^[\x20-\x7E]+$/u);
  });

  it("las fallas de red también gastan las esperas: una respuesta sin el código completa la última", async () => {
    let respuesta: EstadoPropio | "red" = "red";
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => {
        preguntas += 1;
        return respuesta;
      },
      memoria: memoriaDeAnotada("gano"),
    });
    const alEntrar = preguntas;
    for (const ms of ESPERAS_DEL_CODIGO_MS.slice(0, -1)) await mundo.disparar(ms);
    expect(preguntas).toBe(alEntrar + CONSULTAS_DEL_SONDEO - 1);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
    respuesta = { ...propio("sorteada"), gano: true };
    await mundo.disparar(60_000);
    expect(preguntas).toBe(alEntrar + CONSULTAS_DEL_SONDEO);
    expect(texto(mundo.raiz, "#cmp-estado button")).toBe(TEXTOS_CAMPANA.es.cpProbarDeNuevo);
    await mundo.disparar(60_000);
    expect(preguntas).toBe(alEntrar + CONSULTAS_DEL_SONDEO);
  });

  it("no repinta Ganaste cuando la consulta vuelve sin novedades", async () => {
    const { mundo } = await conLaSalaCaida();
    const antes = mundo.raiz.querySelector("#cmp-estado h1");
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-estado h1")).toBe(antes);
  });

  it("no repinta Ganaste cuando la sala contesta que ganó, sin código y sin novedades, y sí al llegar el código", async () => {
    let respuesta: EstadoPropio = { ...propio("sorteada"), gano: true };
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => respuesta,
      memoria: memoriaDeAnotada("gano"),
    });
    const titulo = (): Element | null => mundo.raiz.querySelector("#cmp-estado h1");
    const antes = titulo();
    expect(antes).not.toBeNull();
    // La sala contesta de verdad, y lo mismo: la pantalla no se toca.
    await mundo.disparar(15_000);
    expect(titulo()).toBe(antes);
    // Llega el código: ahora Ganaste cambia y se pinta de nuevo.
    respuesta = { ...propio("sorteada"), gano: true, codigo: CODIGO };
    await mundo.disparar(30_000);
    expect(titulo()).not.toBe(antes);
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    // Otra respuesta igual no la repinta, pero un repintado pedido (cambió el idioma, por ejemplo) sí.
    const conCodigo = titulo();
    await mundo.disparar(60_000);
    expect(titulo()).toBe(conCodigo);
    mundo.vista.pintar();
    expect(titulo()).not.toBe(conCodigo);
  });

  it("si la sala contesta sin el código, el sondeo también para al agotar las esperas", async () => {
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => {
        preguntas += 1;
        return { ...propio("sorteada"), gano: true };
      },
      memoria: memoriaDeAnotada("gano"),
    });
    const alEntrar = preguntas;
    await agotarElSondeo(mundo);
    expect(preguntas).toBe(alEntrar + CONSULTAS_DEL_SONDEO);
    expect(texto(mundo.raiz, "#cmp-estado button")).toBe(TEXTOS_CAMPANA.es.cpProbarDeNuevo);
    await mundo.disparar(60_000);
    expect(preguntas).toBe(alEntrar + CONSULTAS_DEL_SONDEO);
  });

  it("volver a la pestaña consulta en el acto y no gasta las consultas del reloj", async () => {
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => {
        preguntas += 1;
        return { ...propio("sorteada"), gano: true };
      },
      memoria: memoriaDeAnotada("gano"),
    });
    const alEntrar = preguntas;
    await mundo.volver();
    await mundo.volver();
    await mundo.volver();
    expect(preguntas).toBe(alEntrar + 3);
    // Volver no gasta las consultas del reloj, que siguen su ritmo y después paran.
    await agotarElSondeo(mundo);
    expect(preguntas).toBe(alEntrar + 3 + CONSULTAS_DEL_SONDEO);
    await mundo.disparar(60_000);
    expect(preguntas).toBe(alEntrar + 3 + CONSULTAS_DEL_SONDEO);
  });

  it("si el código llega en la primera consulta, deja el ritmo corto y sigue con el de cada minuto", async () => {
    const { mundo, dar, preguntas } = await conLaSalaCaida();
    dar(CODIGO);
    await mundo.disparar(15_000);
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    const conCodigo = preguntas();
    await mundo.disparar(15_000);
    expect(preguntas()).toBe(conCodigo);
    await mundo.disparar(60_000);
    expect(preguntas()).toBe(conCodigo + 1);
  });

  it("si el código llega en la segunda consulta, la siguiente sale al ritmo de cada minuto y no al corto", async () => {
    let respuesta: EstadoPropio = { ...propio("sorteada"), gano: true };
    let preguntas = 0;
    const mundo = await prepararCelular({
      ...sorteada({}),
      yo: async () => {
        preguntas += 1;
        return respuesta;
      },
      memoria: memoriaDeAnotada("gano"),
    });
    await mundo.disparar(15_000);
    respuesta = { ...propio("sorteada"), gano: true, codigo: CODIGO };
    await mundo.disparar(30_000);
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    const conCodigo = preguntas;
    await mundo.disparar(15_000);
    expect(preguntas).toBe(conCodigo);
    await mundo.disparar(60_000);
    expect(preguntas).toBe(conCodigo + 1);
  });
});

describe("quien salió de la lista en una campaña de personas", () => {
  it("por repetida ve su motivo sin hablar de una cuenta", async () => {
    const mundo = await prepararCelular({
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      sala: SALA,
      yo: async () => ({ ...propio("abierta"), quitada: "repetida" }),
      memoria: memoriaDeAnotada(),
    });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Saliste de la lista");
    const dice = pantalla(mundo.raiz);
    expect(dice).toContain("Motivo: persona repetida.");
    expect(dice).not.toContain("cuenta");
  });

  it("en inglés dice duplicate person", async () => {
    const mundo = await prepararCelular({
      persona: { google, pantallas: PANTALLAS_DE_PERSONA },
      sala: SALA,
      yo: async () => ({ ...propio("abierta"), quitada: "repetida" }),
      memoria: memoriaDeAnotada(),
      ...EN,
    });
    expect(pantalla(mundo.raiz)).toContain("Reason: duplicate person.");
  });

  it("una campaña de cuentas sigue diciendo cuenta repetida", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({ memoria, sala: SALA, yo: async () => ({ ...propio("abierta"), quitada: "repetida" }) });
    expect(pantalla(mundo.raiz)).toContain("Motivo: cuenta repetida.");
  });
});

describe("la sala ya no existe y el celular recuerda lo que pasó", () => {
  const sinSala = (memoria: Storage, cambios: Partial<DepsDelCelular> = {}): ReturnType<typeof prepararCelular> =>
    prepararCelular({ persona: { google, pantallas: PANTALLAS_DE_PERSONA }, sala: SALA, publico: async () => "terminada", yo: async () => "terminada", memoria, ...cambios });

  it("quien recuerda que ganó en una campaña de personas oye que hable con quien organiza y no ve Recibir mi premio", async () => {
    const mundo = await sinSala(memoriaDeAnotada("gano"));
    const dice = pantalla(mundo.raiz);
    expect(dice).toContain("Ganaste");
    expect(dice).toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
    expect(dice).not.toContain("Recibir mi premio");
    expect(dice).not.toContain("Tocá el botón");
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
    expect(mundo.raiz.querySelector("#cmp-estado .primary")).toBeNull();
  });

  it("en inglés lo dice en inglés", async () => {
    const mundo = await sinSala(memoriaDeAnotada("gano"), EN);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.en.cpTerminoGanaste);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("sigue ofreciendo ver cómo se eligió cuando el celular recuerda el enlace", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: SIN_CUENTA, fase: "sorteada", resultado: "gano", comprobante: "/verificar.html?x=1", guardado: AHORA });
    const mundo = await sinSala(memoria);
    expect(mundo.raiz.querySelector<HTMLAnchorElement>("#cmp-estado a")?.getAttribute("href")).toBe("/verificar.html?x=1");
  });

  it("quien no recuerda nada nunca ve No ganaste ni Ganaste", async () => {
    const mundo = await sinSala(memoriaDeAnotada());
    const dice = pantalla(mundo.raiz);
    expect(dice).toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(dice).not.toContain("otra persona");
    expect(dice).not.toContain("Ganaste");
  });

  it("una campaña de cuentas conserva Ganaste con Recibir mi premio, como siempre", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    const mundo = await prepararCelular({ memoria, sala: SALA, publico: async () => "terminada", yo: async () => "terminada" });
    expect(texto(mundo.raiz, "#cmp-estado .primary")).toBe("Recibir mi premio");
    expect(leerMemoria(memoria, SALA, AHORA)?.resultado).toBe("gano");
  });
});

describe("la sala termina mientras quien ganó mira Ganaste", () => {
  /** Quien ganó tiene Ganaste a la vista, y la consulta siguiente dice que la sala ya no existe. */
  async function conLaSalaQueTermina(cambios: Partial<DepsDelCelular>, gano: Partial<EstadoPropio> = { gano: true, codigo: CODIGO }) {
    let respuesta: EstadoPropio | "terminada" = { ...propio("sorteada"), ...gano };
    const yo = vi.fn(async () => respuesta);
    const mundo = await prepararCelular({ ...sorteada({}), yo, ...cambios });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe(cambios.idioma ? "You won" : "Ganaste");
    respuesta = "terminada";
    // Con el código a la vista la consulta es la de cada minuto, y sin él, la de cada pocos segundos.
    await mundo.disparar(gano.codigo ? 60_000 : 15_000);
    await asentar();
    return { mundo, yo };
  }

  it("sigue viendo Ganaste con su código, y suma la línea de que el sorteo terminó", async () => {
    const { mundo } = await conLaSalaQueTermina({ memoria: memoriaDeAnotada() });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo-linea")).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpEntregaL);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("quien se reconoció solo por la llave de su celular, sin recuerdo, tampoco pierde Ganaste ni su código", async () => {
    const { mundo } = await conLaSalaQueTermina({ memoria: almacenFalso(), llaveGuardada: () => true });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpPreguntaEnStand);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("si el código nunca llegó, sigue viendo Ganaste con la línea de hablar con quien organiza", async () => {
    const { mundo } = await conLaSalaQueTermina({ memoria: memoriaDeAnotada() }, { gano: true });
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpEntregaL);
  });

  it("en inglés dice lo mismo en inglés", async () => {
    const { mundo } = await conLaSalaQueTermina({ memoria: memoriaDeAnotada(), ...EN });
    expect(texto(mundo.raiz, "#cmp-estado .cmp-codigo")).toBe(CODIGO);
    expect(pantalla(mundo.raiz)).toContain(TEXTOS_CAMPANA.en.cpTerminoGanaste);
  });

  it("conserva el enlace para ver cómo se eligió y deja de consultar a la sala", async () => {
    const { mundo, yo } = await conLaSalaQueTermina({ memoria: memoriaDeAnotada() });
    expect(mundo.raiz.querySelector<HTMLAnchorElement>("#cmp-estado a")?.getAttribute("href")).toBe("/verificar.html?demo=1");
    const pedidos = yo.mock.calls.length;
    await mundo.disparar(15_000);
    await mundo.disparar(60_000);
    expect(yo.mock.calls.length).toBe(pedidos);
  });

  it("una campaña de cuentas sigue como siempre: Ganaste con Recibir mi premio y sin ningún código", async () => {
    const memoria = almacenFalso();
    guardarMemoria(memoria, SALA, { cuenta: `G${"A".repeat(55)}`, fase: "sorteada", resultado: "gano", comprobante: null, guardado: AHORA });
    let respuesta: EstadoPropio | "terminada" = { ...propio("sorteada"), gano: true, codigo: CODIGO };
    const mundo = await prepararCelular({ memoria, sala: SALA, publico: async () => ({ ...publico(), fase: "sorteada" }), yo: async () => respuesta });
    respuesta = "terminada";
    await mundo.disparar(60_000);
    await asentar();
    expect(texto(mundo.raiz, "#cmp-estado h1")).toBe("Ganaste");
    expect(texto(mundo.raiz, "#cmp-estado .primary")).toBe("Recibir mi premio");
    expect(mundo.raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(pantalla(mundo.raiz)).not.toContain(TEXTOS_CAMPANA.es.cpTerminoGanaste);
  });
});

describe("el mensaje de quien ya estaba anotada y pasó su tope de la hora", () => {
  const con = (persona: boolean): DepsDelCelular =>
    ({ tx, ...(persona ? { persona: { google, pantallas: PANTALLAS_DE_PERSONA } } : {}) }) as unknown as DepsDelCelular;

  it("en una campaña de personas, sin saber cuál tope fue (una sala anterior), no la manda a cambiar de red: dice que hubo demasiados intentos", () => {
    setLang("es");
    expect(textoDeErrorDeAlta(con(true), "wifi")).toBe(TEXTOS_CAMPANA.es.cpErrTopePersona);
    expect(TEXTOS_CAMPANA.es.cpErrTopePersona).toBe("Hubo demasiados intentos desde acá. Probá de nuevo en un rato.");
    expect(TEXTOS_CAMPANA.es.cpErrTopePersona).not.toMatch(/wifi|datos del celular/iu);
  });

  it("si la sala dice que el tope fue el de la conexión, aconseja probar con los datos del celular", () => {
    setLang("es");
    expect(textoDeErrorDeAlta(con(true), "wifi-conexion")).toBe(TEXTOS_CAMPANA.es.cpErrWifi);
    expect(TEXTOS_CAMPANA.es.cpErrWifi).toContain("datos del celular");
  });

  it("en inglés también", () => {
    setLang("en");
    expect(textoDeErrorDeAlta(con(true), "wifi")).toBe("Too many tries from here. Try again in a while.");
    expect(TEXTOS_CAMPANA.en.cpErrTopePersona).not.toMatch(/wifi|mobile data/iu);
    expect(textoDeErrorDeAlta(con(true), "wifi-conexion")).toBe(TEXTOS_CAMPANA.en.cpErrWifi);
    expect(TEXTOS_CAMPANA.en.cpErrWifi).toContain("mobile data");
  });

  it("una campaña de cuentas sigue con el texto de la wifi", () => {
    setLang("es");
    expect(textoDeErrorDeAlta(con(false), "wifi")).toBe(TEXTOS_CAMPANA.es.cpErrWifi);
  });

  it("los demás motivos de una campaña de personas no cambian", () => {
    setLang("es");
    expect(textoDeErrorDeAlta(con(true), "llena")).toBe(TEXTOS_CAMPANA.es.cpErrLlena);
    expect(textoDeErrorDeAlta(con(true), "espera")).toBe(TEXTOS_CAMPANA.es.cpErrEspera);
  });
});
