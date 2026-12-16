import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVACION_TARDA,
  ANTES_DEL_VOTO_MS,
  ESPERA_DEL_CANDADO_MS,
  type FinDelIntento,
  IntentoDeActivar,
  type RelojDeLaActivacion,
  SIN_AVANCE_MS,
  TRAS_EL_VOTO_MS,
  VOTO_EN_VUELO_MS,
  relojDelNavegador,
} from "./activacion-intento";

/**
 * La vigencia de un intento de activar la cuenta (issue 295), con el reloj de mentira de Vitest y sin red:
 * `advanceTimersByTimeAsync` corre el tiempo con los temporizadores, y `setSystemTime` sin avanzarlos imita la pestaña que
 * el celular congeló (la hora de pared sigue, los temporizadores no).
 */

/** El `setImmediate` de verdad, tomado antes de que la prueba ponga el reloj de mentira. */
const inmediato = globalThis.setImmediate;
const T0 = Date.parse("2026-12-08T12:00:00.000Z");

function diferida<T>() {
  let resolver!: (v: T) => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<T>((si, no) => {
    resolver = si;
    rechazar = no;
  });
  return { promesa, resolver, rechazar };
}
const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);
const espera = (ms: number): Promise<void> => new Promise<void>((r) => setTimeout(r, ms));
/** Deja correr lo que está en la cola de microtareas, sin mover el reloj. */
async function vacio(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

interface Seguida<T> {
  listo: boolean;
  valor?: T;
  error?: unknown;
}
/** Mira una promesa sin esperarla: si terminó, con qué valor o con qué error. */
function seguir<T>(p: Promise<T>): Seguida<T> {
  const estado: Seguida<T> = { listo: false };
  p.then(
    (v) => Object.assign(estado, { listo: true, valor: v }),
    (e: unknown) => Object.assign(estado, { listo: true, error: e }),
  );
  return estado;
}

/** La pestaña de mentira: `document` con su visibilidad y `window`, los dos contando sus oyentes. */
function pestana() {
  const oyentes = { doc: 0, win: 0 };
  const contar = <E extends EventTarget>(t: E, clave: keyof typeof oyentes): E => {
    const poner = t.addEventListener.bind(t);
    const sacar = t.removeEventListener.bind(t);
    t.addEventListener = (...a: Parameters<EventTarget["addEventListener"]>) => {
      oyentes[clave]++;
      poner(...a);
    };
    t.removeEventListener = (...a: Parameters<EventTarget["removeEventListener"]>) => {
      oyentes[clave]--;
      sacar(...a);
    };
    return t;
  };
  const doc = contar(Object.assign(new EventTarget(), { visibilityState: "visible" }), "doc");
  const win = contar(new EventTarget(), "win");
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  return {
    oyentes,
    esconder: () => {
      doc.visibilityState = "hidden";
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    volver: () => {
      doc.visibilityState = "visible";
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    restaurar: () => win.dispatchEvent(new Event("pageshow")),
  };
}

const fin = (f: FinDelIntento): FinDelIntento => f;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("antes del voto", () => {
  it("un paso que no termina vence a los 20 s y después no se puede votar", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const carrera = seguir(intento.correr<unknown>(() => intento.paso(nunca(), "pendientes"), fin));
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS - 1);
    expect(carrera.listo).toBe(false);
    expect(intento.puedeVotar()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: "pendientes" });
    expect(intento.vivo).toBe(false);
    expect(intento.puedeVotar()).toBe(false);
    expect(() => intento.votar()).toThrow(ACTIVACION_TARDA);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pasos de 15 s que sí avanzan se cortan a los 40 s en total, y el que vuelve después no sigue", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    let pasos = 0;
    const carrera = seguir(
      intento.correr<unknown>(async () => {
        for (;;) {
          await intento.paso(espera(15_000), "pedido");
          pasos++;
        }
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(ANTES_DEL_VOTO_MS - 1);
    expect(carrera.listo).toBe(false);
    expect(pasos).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: "pedido" });
    // El tercer paso vuelve en el segundo 45: ya no cuenta.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(pasos).toBe(2);
  });

  it("con hasta, el voto no sale después de hasta menos 20 s", async () => {
    const votos: number[] = [];
    const conVoto = (segundaEspera: number): Promise<unknown> => {
      const intento = new IntentoDeActivar(relojDelNavegador(), { hasta: Date.now() + 44_000 });
      return intento.correr<unknown>(async () => {
        await intento.paso(espera(15_000), "pedido");
        await intento.paso(espera(segundaEspera), "verificacion");
        intento.votar();
        votos.push(Date.now() - T0);
        return "votó";
      }, fin);
    };
    // Vuelve en el segundo 23,999: llega a votar.
    const aTiempo = seguir(conVoto(8_999));
    await vi.advanceTimersByTimeAsync(24_000);
    expect(aTiempo.valor).toBe("votó");
    expect(votos).toEqual([23_999]);
    // Vuelve en el segundo 24: ya no.
    vi.setSystemTime(T0);
    votos.length = 0;
    const tarde = seguir(conVoto(9_000));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tarde.valor).toEqual({ fase: "antes", por: "tiempo", paso: "verificacion" });
    expect(votos).toEqual([]);
  });

  it("sin margen al empezar no se puede votar, y un hasta que no es un número tampoco deja", () => {
    const sinMargen = new IntentoDeActivar(relojDelNavegador(), { hasta: Date.now() + TRAS_EL_VOTO_MS });
    expect(sinMargen.puedeVotar()).toBe(false);
    expect(sinMargen.esperaDelCandado()).toBe(0);
    expect(() => sinMargen.votar()).toThrow(ACTIVACION_TARDA);
    const roto = new IntentoDeActivar(relojDelNavegador(), { hasta: Number.NaN });
    expect(roto.puedeVotar()).toBe(false);
    expect(roto.esperaDelCandado()).toBe(0);
  });

  it("el candado se espera 8 s como mucho, o lo que quede para votar", () => {
    expect(new IntentoDeActivar(relojDelNavegador()).esperaDelCandado()).toBe(ESPERA_DEL_CANDADO_MS);
    expect(new IntentoDeActivar(relojDelNavegador(), { hasta: Date.now() + 44_000 }).esperaDelCandado()).toBe(ESPERA_DEL_CANDADO_MS);
    expect(new IntentoDeActivar(relojDelNavegador(), { hasta: Date.now() + 25_000 }).esperaDelCandado()).toBe(5_000);
  });

  it("un paso que vuelve después del tope lanza pollar-activacion-tarda, aunque el temporizador no haya disparado", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const d = diferida<string>();
    let delPaso: unknown = null;
    const carrera = seguir(
      intento.correr<unknown>(
        () =>
          intento.paso(d.promesa, "pedido").catch((e: unknown) => {
            delPaso = e;
            throw e;
          }),
        fin,
      ),
    );
    // La pestaña estuvo congelada: la hora siguió y el temporizador no.
    vi.setSystemTime(T0 + SIN_AVANCE_MS + 5_000);
    d.resolver("tarde");
    await vacio();
    expect((delPaso as Error | null)?.message).toBe(ACTIVACION_TARDA);
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: "pedido" });
  });

  it("puedeVotar da falso con la hora corrida aunque el temporizador no haya disparado", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const carrera = seguir(intento.correr<unknown>(() => nunca(), fin));
    vi.setSystemTime(T0 + SIN_AVANCE_MS);
    expect(vi.getTimerCount()).toBe(1);
    expect(intento.vivo).toBe(false);
    expect(intento.puedeVotar()).toBe(false);
    expect(() => intento.votar()).toThrow(ACTIVACION_TARDA);
    await vacio();
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: null });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("después del voto", () => {
  it("el tope es 20 s desde el voto", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const carrera = seguir(
      intento.correr<unknown>(async () => {
        await intento.paso(espera(5_000), "verificacion");
        intento.votar();
        return nunca<string>();
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(5_000 + TRAS_EL_VOTO_MS - 1);
    expect(carrera.listo).toBe(false);
    expect(intento.puedeVotar()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
  });

  it("con hasta, el voto que sale al final termina a tiempo: nunca pasa de hasta", async () => {
    const hasta = Date.now() + 44_000;
    const intento = new IntentoDeActivar(relojDelNavegador(), { hasta });
    const carrera = seguir(
      intento.correr<unknown>(async () => {
        await intento.paso(espera(15_000), "pedido");
        await intento.paso(espera(8_999), "verificacion");
        intento.votar();
        return nunca<string>();
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(23_999 + TRAS_EL_VOTO_MS - 1);
    expect(carrera.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
    expect(Date.now()).toBeLessThanOrEqual(hasta);
  });

  it("mirar tiene el mismo tope y no cuenta como voto", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    let sostenido: Seguida<void> | null = null;
    const carrera = seguir(
      intento.correr<unknown>(async () => {
        await intento.paso(espera(3_000), "pedido");
        intento.mirar();
        const trabajo = nunca<string>();
        sostenido = seguir(intento.sostener(trabajo));
        return trabajo;
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(3_000);
    expect(intento.vivo).toBe(true);
    expect(intento.puedeVotar()).toBe(false);
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS - 1);
    expect(carrera.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
    // Sin un voto en vuelo, el candado se suelta en el acto: no espera los 65 s.
    expect((sostenido as Seguida<void> | null)?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("la pestaña que vuelve", () => {
  it.each([
    ["visibilitychange", "volver"],
    ["pageshow", "restaurar"],
  ] as const)("con la hora pasada, al volver por %s termina en el acto", async (_evento, como) => {
    const p = pestana();
    const intento = new IntentoDeActivar(relojDelNavegador());
    const carrera = seguir(intento.correr<unknown>(() => intento.paso(nunca(), "billetera"), fin));
    p.esconder();
    vi.setSystemTime(T0 + 60_000);
    await vacio();
    expect(carrera.listo).toBe(false);
    p[como]();
    await vacio();
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: "billetera" });
    expect(vi.getTimerCount()).toBe(0);
    expect(p.oyentes).toEqual({ doc: 0, win: 0 });
  });

  it("si vuelve a tiempo, sigue en pie", async () => {
    const p = pestana();
    const intento = new IntentoDeActivar(relojDelNavegador());
    const carrera = seguir(intento.correr<unknown>(() => intento.paso(nunca(), "billetera"), fin));
    p.esconder();
    vi.setSystemTime(T0 + 5_000);
    p.volver();
    await vacio();
    expect(carrera.listo).toBe(false);
    expect(intento.puedeVotar()).toBe(true);
    intento.abandonar();
  });

  it("el reloj del navegador oye visibilitychange solo al quedar a la vista, y pageshow, y se saca los dos oyentes", () => {
    const p = pestana();
    const f = vi.fn();
    const soltar = relojDelNavegador().alVolver(f);
    expect(p.oyentes).toEqual({ doc: 1, win: 1 });
    p.esconder();
    expect(f).not.toHaveBeenCalled();
    p.volver();
    expect(f).toHaveBeenCalledTimes(1);
    p.restaurar();
    expect(f).toHaveBeenCalledTimes(2);
    soltar();
    expect(p.oyentes).toEqual({ doc: 0, win: 0 });
    p.volver();
    p.restaurar();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("sin document ni window, el reloj del navegador no oye nada y no falla", () => {
    expect(typeof document).toBe("undefined");
    const soltar = relojDelNavegador().alVolver(() => undefined);
    expect(() => soltar()).not.toThrow();
  });
});

describe("dejar el intento y correr", () => {
  it("abandonar suelta el temporizador y el oyente, avisa a quien espera el fin y no deja votar", async () => {
    const p = pestana();
    const intento = new IntentoDeActivar(relojDelNavegador());
    const alTerminar = vi.fn();
    intento.cuandoTermine(alTerminar);
    const carrera = seguir(intento.correr<unknown>(() => nunca(), fin));
    expect(vi.getTimerCount()).toBe(1);
    expect(p.oyentes).toEqual({ doc: 1, win: 1 });
    intento.abandonar();
    await vacio();
    expect(carrera.valor).toEqual({ fase: "antes", por: "abandono", paso: null });
    expect(alTerminar).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(p.oyentes).toEqual({ doc: 0, win: 0 });
    expect(intento.vivo).toBe(false);
    expect(intento.puedeVotar()).toBe(false);
    expect(() => intento.votar()).toThrow(ACTIVACION_TARDA);
    // Quien pide el fin después de terminado lo recibe en el acto.
    const tarde = vi.fn();
    intento.cuandoTermine(tarde);
    expect(tarde).toHaveBeenCalledTimes(1);
  });

  it("si el trabajo termina primero, su resultado, sin temporizadores ni oyentes", async () => {
    const p = pestana();
    const intento = new IntentoDeActivar(relojDelNavegador());
    const r = intento.correr<unknown>(async () => {
      await intento.paso(espera(1_000), "cliente");
      return "activada";
    }, fin);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(r).resolves.toBe("activada");
    expect(vi.getTimerCount()).toBe(0);
    expect(p.oyentes).toEqual({ doc: 0, win: 0 });
    expect(intento.vivo).toBe(false);
  });

  it("con un trabajo eterno resuelve con su fin, y el trabajo que falla después no deja rechazos sin atender", async () => {
    const sinAtender = vi.fn();
    process.on("unhandledRejection", sinAtender);
    try {
      const intento = new IntentoDeActivar(relojDelNavegador());
      const d = diferida<string>();
      const r = seguir(intento.correr<unknown>(() => d.promesa, () => Promise.reject(new Error(ACTIVACION_TARDA))));
      await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS);
      expect((r.error as Error | undefined)?.message).toBe(ACTIVACION_TARDA);
      d.rechazar(new Error("el kit falló tarde"));
      await new Promise<void>((listo) => inmediato(() => listo()));
      await new Promise<void>((listo) => inmediato(() => listo()));
      expect(sinAtender).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", sinAtender);
    }
  });

  it("un paso pedido con el intento ya vencido lanza tarda, y el rechazo tardío de su promesa queda atendido", async () => {
    const sinAtender = vi.fn();
    process.on("unhandledRejection", sinAtender);
    try {
      const intento = new IntentoDeActivar(relojDelNavegador());
      // La hora pasó con la pestaña congelada: el intento ya no está en pie.
      vi.setSystemTime(T0 + 60_000);
      const d = diferida<string>();
      await expect(intento.paso(d.promesa, "pedido")).rejects.toThrow(ACTIVACION_TARDA);
      d.rechazar(new Error("el kit falló tarde"));
      await new Promise<void>((listo) => inmediato(() => listo()));
      await new Promise<void>((listo) => inmediato(() => listo()));
      expect(sinAtender).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", sinAtender);
    }
  });

  it("el cuerpo trabado: medio JSON que no cierra no termina nunca, y el intento vence a los 20 s", async () => {
    const cuerpo = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"content":{"requests":[{"id":"pedido-1",'));
      },
    });
    const respuesta = new Response(cuerpo, { status: 200, headers: { "content-type": "application/json" } });
    const intento = new IntentoDeActivar(relojDelNavegador());
    let leido = false;
    const carrera = seguir(
      intento.correr<unknown>(async () => {
        const texto = await intento.paso(respuesta.text(), "pendientes");
        leido = true;
        return texto;
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS - 1);
    expect(carrera.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(carrera.valor).toEqual({ fase: "antes", por: "tiempo", paso: "pendientes" });
    expect(leido).toBe(false);
  });
});

describe("lo que retiene el candado", () => {
  it("con el voto en vuelo, 65 s exactos desde el voto", () => {
    expect(VOTO_EN_VUELO_MS).toBe(65_000);
  });

  it("sin voto, se suelta cuando el intento vence", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const trabajo = intento.paso(nunca(), "pedido");
    trabajo.catch(() => undefined);
    const sostenido = seguir(intento.sostener(trabajo));
    seguir(intento.correr<unknown>(() => trabajo, fin));
    await vi.advanceTimersByTimeAsync(SIN_AVANCE_MS - 1);
    expect(sostenido.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(sostenido.listo).toBe(true);
  });

  it("se suelta cuando termina el trabajo", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    const d = diferida<string>();
    const sostenido = seguir(intento.sostener(d.promesa));
    seguir(intento.correr<unknown>(() => d.promesa, fin));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(sostenido.listo).toBe(false);
    d.resolver("activada");
    await vacio();
    expect(sostenido.listo).toBe(true);
  });

  /** Un intento que vota a los 2 s y deja el voto en vuelo hasta que la prueba lo conteste. */
  function conElVotoEnVuelo(reloj: RelojDeLaActivacion = relojDelNavegador()) {
    const intento = new IntentoDeActivar(reloj);
    const voto = diferida<void>();
    let sostenido: Seguida<void> | null = null;
    const carrera = seguir(
      intento.correr<unknown>(() => {
        const trabajo = (async (): Promise<string> => {
          await intento.paso(espera(2_000), "verificacion");
          intento.votar();
          try {
            await voto.promesa;
          } finally {
            intento.votoContesto();
          }
          return nunca<string>();
        })();
        sostenido = seguir(intento.sostener(trabajo));
        return trabajo;
      }, fin),
    );
    return { intento, voto, carrera, sostenido: () => sostenido };
  }

  it("con el voto en vuelo, el intento vence a los 20 s del voto pero el candado sigue hasta que el voto contesta", async () => {
    const v = conElVotoEnVuelo();
    await vi.advanceTimersByTimeAsync(2_000 + TRAS_EL_VOTO_MS);
    expect(v.carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
    expect(v.sostenido()?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(v.sostenido()?.listo).toBe(false);
    v.voto.resolver();
    await vacio();
    expect(v.sostenido()?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con el voto en vuelo que no contesta nunca, el candado se suelta a los 65 s del voto", async () => {
    const v = conElVotoEnVuelo();
    await vi.advanceTimersByTimeAsync(2_000 + VOTO_EN_VUELO_MS - 1);
    expect(v.carrera.listo).toBe(true);
    expect(v.sostenido()?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(v.sostenido()?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("la hora de pared que salta 2 minutos adelante a los 10 s del voto no suelta el candado antes: sigue hasta los 65 s del reloj que solo avanza", async () => {
    const v = conElVotoEnVuelo();
    await vi.advanceTimersByTimeAsync(2_000 + 10_000);
    vi.setSystemTime(Date.now() + 120_000);
    // El intento vence por la hora de pared, pero el voto puede seguir en camino: el candado sigue.
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS - 10_000);
    expect(v.carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
    expect(v.sostenido()?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - TRAS_EL_VOTO_MS - 1);
    expect(v.sostenido()?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(v.sostenido()?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("la hora de pared que retrocede 10 minutos a los 10 s del voto no traba el candado: se suelta a los 65 s del reloj que solo avanza", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    let sostenido: Seguida<void> | null = null;
    seguir(
      intento.correr<unknown>(() => {
        const trabajo = (async (): Promise<string> => {
          await intento.paso(espera(2_000), "verificacion");
          intento.votar();
          return "pendiente";
        })();
        sostenido = seguir(intento.sostener(trabajo));
        return trabajo;
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(2_000 + 10_000);
    vi.setSystemTime(Date.now() - 600_000);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 10_000 - 1);
    expect((sostenido as Seguida<void> | null)?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((sostenido as Seguida<void> | null)?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sin reloj que solo avanza vale la hora de pared, como antes: con la hora 2 minutos adelante, el candado se suelta cuando el intento vence", async () => {
    const r = relojDelNavegador();
    const v = conElVotoEnVuelo({ ahora: r.ahora, programar: r.programar, alVolver: r.alVolver });
    await vi.advanceTimersByTimeAsync(2_000 + 10_000);
    vi.setSystemTime(Date.now() + 120_000);
    await vi.advanceTimersByTimeAsync(TRAS_EL_VOTO_MS - 10_000);
    expect(v.carrera.valor).toEqual({ fase: "despues", por: "tiempo", paso: null });
    expect(v.sostenido()?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con el voto sin respuesta, que el trabajo termine no suelta el candado: sigue hasta los 65 s del voto", async () => {
    const intento = new IntentoDeActivar(relojDelNavegador());
    let sostenido: Seguida<void> | null = null;
    const carrera = seguir(
      intento.correr<unknown>(() => {
        const trabajo = (async (): Promise<string> => {
          await intento.paso(espera(2_000), "verificacion");
          intento.votar();
          // El voto se cortó: el trabajo mira el pedido y termina, sin respuesta del proveedor.
          return "pendiente";
        })();
        sostenido = seguir(intento.sostener(trabajo));
        return trabajo;
      }, fin),
    );
    await vi.advanceTimersByTimeAsync(2_000);
    await vacio();
    expect(carrera.valor).toBe("pendiente");
    expect((sostenido as Seguida<void> | null)?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(VOTO_EN_VUELO_MS - 1);
    expect((sostenido as Seguida<void> | null)?.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((sostenido as Seguida<void> | null)?.listo).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dejar el intento con el voto en vuelo tampoco suelta el candado antes de que el voto conteste", async () => {
    const v = conElVotoEnVuelo();
    await vi.advanceTimersByTimeAsync(3_000);
    v.intento.abandonar();
    await vacio();
    expect(v.carrera.valor).toEqual({ fase: "despues", por: "abandono", paso: null });
    expect(v.sostenido()?.listo).toBe(false);
    v.voto.rechazar(new Error("sin respuesta"));
    await vacio();
    expect(v.sostenido()?.listo).toBe(true);
  });
});
