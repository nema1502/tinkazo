import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime, targetRound } from "../protocol/quicknet";
import { type IntentoDeSello, SelloIncierto, resolverSello } from "../stellar/envio";
import { errorDeRespuesta } from "../stellar/patrocinador";
import { AVISO_OTRA_RONDA_MS, CLAVE_PENDIENTE, MARGEN_CON_PORTERO_S, MAS_LEJOS_POR_INTENTO_S, SelloSinConfirmar, averiguarPendiente, guardarPendiente, leerPendiente, margenDelPrimerIntento, rondasDesde, sellarSinDuplicar } from "./sello-seguro";

/**
 * "Ningún reintento puede crear un segundo sello", contra una red de mentira: el
 * contrato con sus reglas (no acepta una ronda a menos de 30 s del ledger), los
 * ledgers cada 5 segundos, envíos que entran al toque, tarde o nunca, respuestas
 * que llegan o se pierden en el camino, y cortes de red. El que averigua es el de
 * verdad (`resolverSello`); lo único de mentira es la red.
 */

const ORG = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const HUELLA = "cd".repeat(32);

type Entra = "ya" | "tarde" | "nunca";
type Respuesta = "vuelve" | "se-pierde";
interface Guion {
  entra: Entra;
  /** Con "tarde": cuántos ms después del envío entra (si el contrato todavía lo acepta). */
  tardeMs?: number;
  respuesta: Respuesta;
  /** Falla antes de mandar nada, con este error. */
  antes?: unknown;
}

function escenario(guiones: Guion[]) {
  let t = 1_792_600_000_000;
  const ahora = (): number => t;
  const cierre = (): number => Math.floor((t - 3000) / 5000) * 5;
  const secuencia = (): number => Math.floor(t / 5000);
  const sellos: { id: string; intento: IntentoDeSello; ledger: number }[] = [];
  const porEntrar: { cuando: number; intento: IntentoDeSello }[] = [];
  let cortada = false;
  const envios: IntentoDeSello[] = [];

  /** El contrato: acepta el sello si la ronda nace a 30 s o más de la hora del ledger. */
  const aplicar = (i: IntentoDeSello): string | null => {
    if (roundTime(i.round) < cierre() + 30) return null;
    const id = String(500 + sellos.length);
    sellos.push({ id, intento: i, ledger: secuencia() });
    return id;
  };
  /** Lo que estaba en la cola y ya es hora de que entre. */
  const avanzarCola = (): void => {
    for (const p of porEntrar.splice(0)) {
      if (p.cuando <= t) aplicar(p.intento);
      else porEntrar.push(p);
    }
  };
  const dormir = async (ms: number): Promise<void> => {
    t += ms;
    avanzarCola();
  };

  const sellar = vi.fn(async (round: number) => {
    const g = guiones.shift();
    if (!g) throw new Error("el guion no preveía otro envío");
    t += 2500; // armar, simular y firmar
    avanzarCola();
    if (g.antes) throw g.antes;
    const intento: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round, count: 8, numWinners: 1, meta: "premio", desde: Math.floor(t / 1000), hash: `tx${envios.length}` };
    envios.push(intento);
    t += 1500;
    let id: string | null = null;
    if (g.entra === "ya") id = aplicar(intento);
    else if (g.entra === "tarde") porEntrar.push({ cuando: t + (g.tardeMs ?? 8000), intento });
    if (g.respuesta === "se-pierde") throw new SelloIncierto(intento, new TypeError("Load failed"));
    if (!id) throw new Error("tx-FAILED");
    return { raffleId: BigInt(id), txHash: intento.hash as string };
  });

  const fuentes = {
    ultimoLedger: async () => {
      avanzarCola();
      if (cortada) throw new TypeError("Load failed");
      return { secuencia: secuencia(), cierre: cierre() };
    },
    buscarSello: async (i: IntentoDeSello) => {
      if (cortada) throw new TypeError("Load failed");
      const s = sellos.find((x) => x.intento.organizer === i.organizer && x.intento.listHash === i.listHash && x.intento.round === i.round);
      return { ...(s ? { id: s.id } : {}), secuencia: secuencia() };
    },
    ahora,
    dormir,
  };
  const pendientes: (IntentoDeSello | null)[] = [];
  const pasos = {
    sellar,
    resolver: (i: IntentoDeSello) => resolverSello(i, fuentes),
    rondaNueva: () => ({ round: targetRound(Math.floor(t / 1000), 45), ts: Math.floor(t / 1000) }),
    sinGrabar: (e: unknown) => /tx-FAILED|Error\(Contract, #5\)/.test(e instanceof Error ? e.message : String(e)),
    guardarPendiente: (i: IntentoDeSello | null) => void pendientes.push(i),
    dormir,
  };
  return {
    pasos,
    sellos,
    envios,
    pendientes,
    cortar: (si: boolean) => void (cortada = si),
    inicial: () => ({ round: targetRound(Math.floor(t / 1000), 45), ts: Math.floor(t / 1000) }),
    /** Cuántos sellos de esta lista hay en el contrato. Nunca más de uno. */
    sellosDeLaLista: () => sellos.filter((s) => s.intento.listHash === HUELLA).length,
    avanzar: (ms: number) => void dormir(ms),
  };
}

describe("sellarSinDuplicar: el sello no se duplica nunca", () => {
  it("todo bien: un envío, un sello", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(r.raffleId).toBe(500n);
    expect(e.sellosDeLaLista()).toBe(1);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
  });

  it("el envío anterior entró y la respuesta se perdió: lo encuentra y no manda otro", async () => {
    const e = escenario([{ entra: "ya", respuesta: "se-pierde" }]);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(r.raffleId).toBe(500n);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.sellosDeLaLista()).toBe(1);
    // Mientras se averiguaba quedó guardado, y al saberlo se borró.
    expect(e.pendientes.at(0)).not.toBeNull();
    expect(e.pendientes.at(-1)).toBeNull();
  });

  it("el envío anterior venció sin entrar: recién cuando el contrato ya no lo aceptaría, manda otro con otra ronda", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "se-pierde" },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(2);
    const [primera, segunda] = e.pasos.sellar.mock.calls.map((c) => c[0]);
    expect(segunda).not.toBe(primera);
    expect(r.round).toBe(segunda);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("el envío anterior sigue pendiente y entra tarde: lo espera, lo encuentra y no manda otro", async () => {
    const e = escenario([{ entra: "tarde", tardeMs: 7000, respuesta: "se-pierde" }]);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(r.raffleId).toBe(500n);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("entra tan tarde que el contrato ya no lo acepta: no quedó nada, y el segundo es el único", async () => {
    const e = escenario([
      { entra: "tarde", tardeMs: 60_000, respuesta: "se-pierde" },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    await sellarSinDuplicar(e.inicial(), e.pasos);
    e.avanzar(120_000);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("sin red para averiguar: no manda otro, guarda el intento y lo dice", async () => {
    const e = escenario([{ entra: "ya", respuesta: "se-pierde" }]);
    const corrida = sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
    });
    await expect(corrida).rejects.toBeInstanceOf(SelloSinConfirmar);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.pendientes.at(-1)).not.toBeNull();
  });

  it("y al volver a apretar, con la red de nuevo: si el primero había entrado, retoma ese y no sella otra vez", async () => {
    const e = escenario([{ entra: "ya", respuesta: "se-pierde" }]);
    let pendiente: IntentoDeSello | null = null;
    e.cortar(false);
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
      guardarPendiente: (i) => void (pendiente = i ?? pendiente),
    }).catch(() => undefined);
    expect(pendiente).not.toBeNull();
    e.cortar(false);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos, pendiente);
    expect(r.retomado).toEqual(pendiente);
    expect(r.raffleId).toBe(500n);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("y si el primero no había entrado, sella una sola vez", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "se-pierde" },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    let pendiente: IntentoDeSello | null = null;
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
      guardarPendiente: (i) => void (pendiente = i ?? pendiente),
    }).catch(() => undefined);
    e.cortar(false);
    e.avanzar(90_000);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos, pendiente);
    expect(r.retomado).toBeUndefined();
    expect(e.pasos.sellar).toHaveBeenCalledTimes(2);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("un pendiente que todavía no se puede averiguar: no se manda nada", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    e.cortar(true);
    const i: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round: e.inicial().round, count: 8, numWinners: 1, meta: "premio", desde: 0 };
    await expect(sellarSinDuplicar(e.inicial(), e.pasos, i)).rejects.toBeInstanceOf(SelloSinConfirmar);
    expect(e.pasos.sellar).not.toHaveBeenCalled();
  });

  it("un pendiente que tarda en averiguarse y no entró: la ronda se elige de nuevo después de averiguar, con el margen entero", async () => {
    // La pestaña murió con el intento guardado y antes de mandarlo: en la red no hay nada. Al volver, averiguarlo espera
    // a que el contrato ya no lo acepte (unos 20 s con este margen). Con la ronda elegida antes de esa espera, el sello
    // nuevo quedaba cerca, fallaba y gastaba uno de los dos cambios de ronda.
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    const antes = e.inicial();
    const pendiente: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round: antes.round, count: 8, numWinners: 1, meta: "premio", desde: antes.ts };
    e.avanzar(5000);
    const inicial = e.inicial();
    const avisos: string[] = [];
    const r = await sellarSinDuplicar(inicial, { ...e.pasos, avisar: (q) => void avisos.push(q) }, pendiente);
    expect(avisos).toEqual(["verificando"]);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(r.round).toBeGreaterThan(inicial.round);
    expect(r.retomado).toBeUndefined();
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("sin rondaNueva (los reintentos de Seguir sin sello), la ronda sigue siendo la misma después de averiguar", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    e.avanzar(90_000);
    const inicial = e.inicial();
    const pendiente: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round: inicial.round - 40, count: 8, numWinners: 1, meta: "premio", desde: inicial.ts - 120 };
    const { sellar, resolver, sinGrabar, guardarPendiente: guardar, dormir } = e.pasos;
    const r = await sellarSinDuplicar(inicial, { sellar, resolver, sinGrabar, guardarPendiente: guardar, dormir }, pendiente);
    expect(e.pasos.sellar.mock.calls.map(([round]) => round)).toEqual([inicial.round]);
    expect(r.round).toBe(inicial.round);
  });

  it("un corte antes de mandar nada (al simular) se reintenta solo, con espera creciente", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve", antes: new TypeError("Failed to fetch") },
      { entra: "nunca", respuesta: "vuelve", antes: Object.assign(new Error("Request failed with status code 503"), { name: "AxiosError", response: { status: 503 } }) },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    const avisos: string[] = [];
    const r = await sellarSinDuplicar(e.inicial(), { ...e.pasos, avisar: (q) => void avisos.push(q) });
    expect(r.raffleId).toBe(500n);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(3);
    expect(avisos).toEqual(["reintentando", "reintentando"]);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  describe("faltó una parte de la página", () => {
    const parte = (): TypeError => new TypeError("Failed to fetch dynamically imported module: https://example.org/assets/x.js");
    const con = (guiones: Guion[]) => {
      const e = escenario(guiones), avisos: string[] = [];
      return { e, avisos, sella: () => sellarSinDuplicar(e.inicial(), { ...e.pasos, avisar: (q) => void avisos.push(q) }) };
    };

    it("prueba una vez más y sale con ese motivo: nunca dice que la red no contestó", async () => {
      const { e, avisos, sella } = con([1, 2, 3].map(() => ({ entra: "nunca", respuesta: "vuelve", antes: parte() }) as const));
      await expect(sella()).rejects.toThrow("dynamically imported module");
      expect(e.pasos.sellar).toHaveBeenCalledTimes(2);
      expect(avisos).toEqual([]);
    });

    it("si fue un corte de un segundo y al volver baja, sella", async () => {
      const { e, avisos, sella } = con([{ entra: "nunca", respuesta: "vuelve", antes: parte() }, { entra: "ya", respuesta: "vuelve" }]);
      expect((await sella()).raffleId).toBe(500n);
      expect(avisos).toEqual([]);
      expect(e.sellosDeLaLista()).toBe(1);
    });
  });

  it("después de cada corte antes de mandar elige la ronda de nuevo, con el margen entero: no gasta un cambio de ronda en 'quedó cerca'", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve", antes: new TypeError("Load failed") },
      { entra: "nunca", respuesta: "vuelve", antes: new TypeError("Load failed") },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    const rondaNueva = vi.fn(e.pasos.rondaNueva);
    const r = await sellarSinDuplicar(e.inicial(), { ...e.pasos, rondaNueva });
    expect(rondaNueva).toHaveBeenCalledTimes(2);
    // Cada intento sale con la ronda recién elegida: 45 s o más desde que se eligió.
    const rondas = e.pasos.sellar.mock.calls.map(([round]) => round);
    expect(new Set(rondas).size).toBe(3);
    expect(r.round).toBe(rondas[2]);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("a la tercera vez sin red antes de mandar, se rinde y dice que no hay red", async () => {
    const corte = (): TypeError => new TypeError("Load failed");
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve", antes: corte() },
      { entra: "nunca", respuesta: "vuelve", antes: corte() },
      { entra: "nunca", respuesta: "vuelve", antes: corte() },
    ]);
    await expect(sellarSinDuplicar(e.inicial(), e.pasos)).rejects.toThrow("Load failed");
    expect(e.sellosDeLaLista()).toBe(0);
  });

  it("la espera de la cuenta de Pollar sin red ya esperó 90 s: no se vuelve a esperar", async () => {
    const e = escenario([{ entra: "nunca", respuesta: "vuelve", antes: new Error("account-check-network") }]);
    await expect(sellarSinDuplicar(e.inicial(), e.pasos)).rejects.toThrow("account-check-network");
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
  });

  it("la ronda quedó cerca (entró y falló): otra ronda, hasta tres intentos, como siempre", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve" },
      { entra: "nunca", respuesta: "vuelve" },
      { entra: "nunca", respuesta: "vuelve" },
    ]);
    await expect(sellarSinDuplicar(e.inicial(), e.pasos)).rejects.toThrow("tx-FAILED");
    expect(e.pasos.sellar).toHaveBeenCalledTimes(3);
    expect(e.sellosDeLaLista()).toBe(0);
  });

  describe("otro sello entró mientras se firmaba este, y el portero no lo mandó", () => {
    const noLoMando = { entra: "nunca", respuesta: "vuelve", antes: errorDeRespuesta(400, { motivo: "recursos", detalle: "huella" }) } as const;

    it("se arma de nuevo solo, con otra ronda y sin otro toque", async () => {
      const e = escenario([noLoMando, { entra: "ya", respuesta: "vuelve" }]);
      const avisos: string[] = [];
      const inicial = e.inicial();
      const r = await sellarSinDuplicar(inicial, { ...e.pasos, avisar: (q) => void avisos.push(q) });
      expect(r.raffleId).toBe(500n);
      expect(r.round).toBeGreaterThan(inicial.round);
      // La misma línea que ya se ve cuando la red rechaza un sello, y un solo envío.
      expect(avisos).toEqual(["otra-ronda"]);
      expect([e.pasos.sellar.mock.calls.length, e.envios.length, e.sellosDeLaLista()]).toEqual([2, 1, 1]);
    });

    it("hasta tres veces en total, y otro no del portero no se repite", async () => {
      const e = escenario([noLoMando, noLoMando, noLoMando]);
      await expect(sellarSinDuplicar(e.inicial(), e.pasos)).rejects.toMatchObject({ motivo: "recursos" });
      expect(e.pasos.sellar).toHaveBeenCalledTimes(3);
      const sinFondo = escenario([{ ...noLoMando, antes: errorDeRespuesta(503, { motivo: "fondo" }) }]);
      await expect(sellarSinDuplicar(sinFondo.inicial(), sinFondo.pasos)).rejects.toMatchObject({ motivo: "fondo" });
      expect(sinFondo.pasos.sellar).toHaveBeenCalledTimes(1);
    });
  });

  it("una mezcla de todo: nunca más de un sello de la lista", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve", antes: new TypeError("Failed to fetch") },
      { entra: "tarde", tardeMs: 90_000, respuesta: "se-pierde" },
      { entra: "tarde", tardeMs: 4000, respuesta: "se-pierde" },
    ]);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    e.avanzar(200_000);
    expect(e.sellosDeLaLista()).toBe(1);
    expect(r.raffleId).toBe(500n);
  });
});

describe("sellarSinDuplicar: una billetera que para firmar otra vez necesita un toque", () => {
  /** La ventana se aparta en el toque de Sellar, y cada firma gasta la suya. */
  const conUnaVentana = (e: ReturnType<typeof escenario>) => ({ ...e.pasos, puedeRepetir: () => e.envios.length === 0 });

  it.each([
    ["la ronda quedó cerca", [{ entra: "nunca", respuesta: "vuelve" }, { entra: "ya", respuesta: "vuelve" }], "tx-FAILED"],
    ["no se supo, y se averiguó que no entró", [{ entra: "nunca", respuesta: "se-pierde" }, { entra: "ya", respuesta: "vuelve" }], "Load failed"],
  ] as const)("%s: no se prueba sola, sale el motivo y sigue la persona con Sellar", async (_que, guion, motivo) => {
    const e = escenario([...guion] as Parameters<typeof escenario>[0]);
    await expect(sellarSinDuplicar(e.inicial(), conUnaVentana(e))).rejects.toThrow(motivo);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.sellosDeLaLista()).toBe(0);
    // El toque siguiente sella, y no quedan dos.
    await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("si la red se cortó antes de firmar, la ventana sigue apartada y se prueba sola", async () => {
    const e = escenario([{ entra: "nunca", respuesta: "vuelve", antes: new TypeError("Failed to fetch") }, { entra: "ya", respuesta: "vuelve" }] as Parameters<typeof escenario>[0]);
    await sellarSinDuplicar(e.inicial(), conUnaVentana(e));
    expect(e.pasos.sellar).toHaveBeenCalledTimes(2);
    expect(e.sellosDeLaLista()).toBe(1);
  });
});

describe("sellarSinDuplicar: el intento queda guardado antes de mandarlo", () => {
  /**
   * Hasta acá el intento se guardaba solo cuando el envío fallaba sin saberse. Si la página se recargaba o la
   * pestaña moría con el sello ya en la red (en el iPhone el navegador no pregunta antes de salir), no quedaba
   * nada guardado, la lista volvía abierta y el toque siguiente mandaba otro sello con otra ronda: dos sellos de
   * la misma lista. `intentoDe` da el intento que se va a mandar con cada ronda, todavía sin el hash.
   */
  const intentoDe = (round: number): IntentoDeSello => ({ organizer: ORG, listHash: HUELLA, round, count: 8, numWinners: 1, meta: "premio", desde: 1_792_600_000 });

  it("antes de cada envío el intento ya está guardado, con la ronda que se manda", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    const alMandar: (IntentoDeSello | null)[] = [];
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      intentoDe,
      sellar: async (round) => {
        alMandar.push(e.pendientes.at(-1) ?? null);
        return e.pasos.sellar(round);
      },
    });
    const ronda = e.pasos.sellar.mock.calls[0]?.[0] as number;
    expect(alMandar).toEqual([intentoDe(ronda)]);
  });

  it("si el sello entra, el intento se borra al terminar", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    const r = await sellarSinDuplicar(e.inicial(), { ...e.pasos, intentoDe });
    expect(r.raffleId).toBe(500n);
    expect(e.pendientes.at(0)).not.toBeNull();
    expect(e.pendientes.at(-1)).toBeNull();
  });

  it("si el envío falla sin dejar nada, cada ronda se guarda antes de mandarla y al final no queda nada", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve" },
      { entra: "nunca", respuesta: "vuelve" },
      { entra: "nunca", respuesta: "vuelve" },
    ]);
    const alMandar: (IntentoDeSello | null)[] = [];
    await expect(
      sellarSinDuplicar(e.inicial(), {
        ...e.pasos,
        intentoDe,
        sellar: async (round) => {
          alMandar.push(e.pendientes.at(-1) ?? null);
          return e.pasos.sellar(round);
        },
      }),
    ).rejects.toThrow("tx-FAILED");
    const rondas = e.pasos.sellar.mock.calls.map(([round]) => round);
    expect(alMandar).toEqual(rondas.map(intentoDe));
    expect(e.pendientes.at(-1)).toBeNull();
  });

  it("un corte antes de mandar nada tampoco deja un intento guardado de más", async () => {
    const e = escenario([
      { entra: "nunca", respuesta: "vuelve", antes: new TypeError("Failed to fetch") },
      { entra: "ya", respuesta: "vuelve" },
    ]);
    const r = await sellarSinDuplicar(e.inicial(), { ...e.pasos, intentoDe });
    expect(r.raffleId).toBe(500n);
    expect(e.pendientes.at(-1)).toBeNull();
    expect(e.sellosDeLaLista()).toBe(1);
  });

  it("si no se sabe si entró, queda guardado el de la red, con el hash de su transacción", async () => {
    const e = escenario([{ entra: "ya", respuesta: "se-pierde" }]);
    const corrida = sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      intentoDe,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
    });
    await expect(corrida).rejects.toBeInstanceOf(SelloSinConfirmar);
    expect(e.pendientes.at(-1)?.hash).toBe("tx0");
  });

  it("si la página se recarga con el sello ya en la red, el próximo toque lo encuentra y no manda otro", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    // Lo que quedó en el almacenamiento del navegador.
    let guardado: IntentoDeSello | null = null;
    let alAire!: () => void;
    const llegoAlAire = new Promise<void>((r) => (alAire = r));
    // La pestaña muere con el sello hecho: este envío nunca vuelve.
    void sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      intentoDe,
      guardarPendiente: (i) => void (guardado = i),
      sellar: async (round) => {
        await e.pasos.sellar(round);
        alAire();
        return new Promise<never>(() => undefined);
      },
    });
    await llegoAlAire;
    expect(guardado).not.toBeNull();

    // La página nueva, con la misma lista: empieza por lo que quedó guardado.
    const r = await sellarSinDuplicar(e.inicial(), e.pasos, guardado);
    expect(r.retomado).toEqual(guardado);
    expect(r.raffleId).toBe(500n);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
    expect(e.sellosDeLaLista()).toBe(1);
  });
});

describe("averiguarPendiente: saber si un sello entró sin mandar ninguno", () => {
  it("si entró, lo dice y no lo borra: quien sigue lo retoma", async () => {
    const e = escenario([{ entra: "ya", respuesta: "se-pierde" }]);
    let pendiente: IntentoDeSello | null = null;
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
      guardarPendiente: (i) => void (pendiente = i ?? pendiente),
    }).catch(() => undefined);
    e.cortar(false);
    const avisos: string[] = [];
    const r = await averiguarPendiente(pendiente as unknown as IntentoDeSello, { resolver: e.pasos.resolver, guardarPendiente: e.pasos.guardarPendiente, avisar: (q) => void avisos.push(q) });
    expect(r.estado).toBe("entro");
    expect(avisos).toEqual(["verificando"]);
    // No se borró nada: el que sigue lo retoma y lo borra al saber cómo terminó.
    expect(e.pendientes).toEqual([]);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
  });

  it("si no entró ni puede entrar, lo borra y no manda nada", async () => {
    const e = escenario([{ entra: "nunca", respuesta: "se-pierde" }]);
    let pendiente: IntentoDeSello | null = null;
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      sellar: async (round) => {
        const r = e.pasos.sellar(round);
        e.cortar(true);
        return r;
      },
      guardarPendiente: (i) => void (pendiente = i ?? pendiente),
    }).catch(() => undefined);
    e.cortar(false);
    e.avanzar(90_000);
    const r = await averiguarPendiente(pendiente as unknown as IntentoDeSello, { resolver: e.pasos.resolver, guardarPendiente: e.pasos.guardarPendiente });
    expect(r.estado).toBe("no-entro");
    expect(e.pendientes.at(-1)).toBeNull();
    expect(e.pasos.sellar).toHaveBeenCalledTimes(1);
  });

  it("si no se puede averiguar, lo dice y deja el intento guardado", async () => {
    const e = escenario([{ entra: "ya", respuesta: "vuelve" }]);
    e.cortar(true);
    const i: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round: e.inicial().round, count: 8, numWinners: 1, meta: "premio", desde: 0 };
    const r = await averiguarPendiente(i, { resolver: e.pasos.resolver, guardarPendiente: e.pasos.guardarPendiente });
    expect(r.estado).toBe("no-se-sabe");
    expect(e.pendientes).toEqual([]);
    expect(e.pasos.sellar).not.toHaveBeenCalled();
  });
});

describe("sellarSinDuplicar: con la red lenta, cada ronda nueva nace más lejos", () => {
  /**
   * Una red lenta como la del 8 de noviembre de 2026 (testnet, portero en local): del
   * momento en que se elige la ronda hasta el ledger que la incluye pasan 20 s. El
   * contrato pide 30 s entre ese ledger y la ronda, así que con 45 s de margen siempre
   * falla (`RoundTooSoon`) y con 65 entra.
   */
  function redLenta(demoraS = 20) {
    let t = 1_792_600_000;
    const sellos: number[] = [];
    const rondaNueva = vi.fn((masLejosS = 0) => ({ round: targetRound(t, 45 + masLejosS), ts: t }));
    const sellar = vi.fn(async (round: number) => {
      t += demoraS;
      if (roundTime(round) < t + 30) throw new Error("HostError: Error(Contract, #5)");
      sellos.push(round);
      return { raffleId: BigInt(600 + sellos.length), txHash: `tx${sellos.length}` };
    });
    const avisos: string[] = [];
    const pasos = {
      sellar,
      resolver: async () => ({ estado: "no-entro" as const }),
      rondaNueva,
      sinGrabar: (e: unknown) => /Error\(Contract, #5\)|tx-FAILED/.test(e instanceof Error ? e.message : String(e)),
      guardarPendiente: () => undefined,
      dormir: async () => undefined,
      avisar: (q: string) => void avisos.push(q),
    };
    return { pasos, sellos, avisos, rondaNueva, inicial: () => rondaNueva(0) };
  }

  it("la primera ronda queda cerca y la segunda, 20 s más lejos, entra; se avisa que se prueba con otra", async () => {
    const e = redLenta();
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(e.pasos.sellar).toHaveBeenCalledTimes(2);
    expect(e.rondaNueva.mock.calls.map((c) => c[0])).toEqual([0, 20]);
    expect(e.avisos).toEqual(["otra-ronda"]);
    expect(e.sellos).toEqual([r.round]);
    expect(r.raffleId).toBe(601n);
  });

  it("si la red está todavía más lenta, la tercera va 40 s más lejos", async () => {
    const e = redLenta(38);
    const r = await sellarSinDuplicar(e.inicial(), e.pasos);
    expect(e.rondaNueva.mock.calls.map((c) => c[0])).toEqual([0, 20, 40]);
    expect(e.avisos).toEqual(["otra-ronda", "otra-ronda"]);
    expect(e.sellos).toEqual([r.round]);
  });

  it("y si ni así alcanza, se rinde a la tercera con el error del contrato, sin grabar nada", async () => {
    const e = redLenta(60);
    await expect(sellarSinDuplicar(e.inicial(), e.pasos)).rejects.toThrow("Error(Contract, #5)");
    expect(e.pasos.sellar).toHaveBeenCalledTimes(3);
    expect(e.sellos).toEqual([]);
  });

  it("un sello que se cortó y no entró también vuelve con la ronda más lejos", async () => {
    let t = 1_792_600_000;
    const rondaNueva = vi.fn((masLejosS = 0) => ({ round: targetRound(t, 45 + masLejosS), ts: t }));
    let vez = 0;
    const sellar = vi.fn(async (round: number) => {
      t += 5;
      vez++;
      const intento: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round, count: 8, numWinners: 1, meta: "premio", desde: t, hash: `tx${vez}` };
      if (vez === 1) throw new SelloIncierto(intento, new TypeError("Load failed"));
      return { raffleId: 700n, txHash: "tx2" };
    });
    const avisos: string[] = [];
    const r = await sellarSinDuplicar(rondaNueva(0), {
      sellar,
      resolver: async () => ({ estado: "no-entro" as const }),
      rondaNueva,
      sinGrabar: () => false,
      guardarPendiente: () => undefined,
      dormir: async () => undefined,
      avisar: (q) => void avisos.push(q),
    });
    expect(r.raffleId).toBe(700n);
    expect(rondaNueva.mock.calls.map((c) => c[0])).toEqual([0, 20]);
    expect(avisos).toEqual(["verificando", "otra-ronda"]);
  });

  it("el aviso de otra ronda queda a la vista 1,5 s antes de seguir, y la espera no le quita margen a la ronda", async () => {
    const e = redLenta();
    const orden: string[] = [];
    const rondaNueva = vi.fn((masLejosS = 0) => {
      orden.push(`ronda:${masLejosS}`);
      return e.rondaNueva(masLejosS);
    });
    await sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      rondaNueva,
      avisar: (q) => void orden.push(`aviso:${q}`),
      dormir: async (ms) => void orden.push(`espera:${ms}`),
    });
    expect(AVISO_OTRA_RONDA_MS).toBeGreaterThanOrEqual(1500);
    // Primero el aviso, después la espera y recién ahí se elige la ronda, contada desde ese momento.
    expect(orden).toEqual(["aviso:otra-ronda", `espera:${AVISO_OTRA_RONDA_MS}`, "ronda:20"]);
  });

  it("un corte antes de mandar nada no aleja la ronda: no fue la red lenta, se elige con el margen del camino", async () => {
    const e = redLenta(0);
    let vez = 0;
    const sellar = vi.fn(async (round: number) => {
      vez++;
      if (vez === 1) throw new TypeError("Failed to fetch");
      return e.pasos.sellar(round);
    });
    await sellarSinDuplicar(e.inicial(), { ...e.pasos, sellar });
    expect(e.rondaNueva.mock.calls.map((c) => c[0])).toEqual([0, 0]);
    expect(e.avisos).toEqual(["reintentando"]);
  });

  it("un corte después de una ronda que no quedó grabada conserva lo que ya se había alejado", async () => {
    const e = redLenta(0);
    let vez = 0;
    const sellar = vi.fn(async (round: number) => {
      vez++;
      if (vez === 1) throw new Error("HostError: Error(Contract, #5)");
      if (vez === 2) throw new TypeError("Failed to fetch");
      return e.pasos.sellar(round);
    });
    await sellarSinDuplicar(e.inicial(), { ...e.pasos, sellar });
    expect(e.rondaNueva.mock.calls.map((c) => c[0])).toEqual([0, 20, 20]);
    expect(e.avisos).toEqual(["otra-ronda", "reintentando"]);
  });
});

describe("el margen de cada intento según quién paga la comisión", () => {
  it("con portero el primer intento pide 65 s; sin portero, 45; con Freighter, 45 más", () => {
    expect(MARGEN_CON_PORTERO_S).toBe(65);
    expect(margenDelPrimerIntento(45, { conPortero: true, paraAprobar: 0 })).toBe(65);
    expect(margenDelPrimerIntento(45, { conPortero: false, paraAprobar: 0 })).toBe(45);
    expect(margenDelPrimerIntento(45, { conPortero: false, paraAprobar: 45 })).toBe(90);
    // Si la URL pide más (`?lead=`), manda la URL también con portero.
    expect(margenDelPrimerIntento(80, { conPortero: true, paraAprobar: 0 })).toBe(80);
  });

  /** Una red donde nada entra hasta la tercera ronda: se miran los márgenes que se pidieron. */
  function margenesPedidos(margen: number) {
    const t = 1_792_600_000;
    const rondas = rondasDesde(margen, () => t);
    const pedidas: number[] = [];
    const sellar = vi.fn(async (round: number) => {
      pedidas.push(roundTime(round) - t);
      if (pedidas.length < 3) throw new Error("HostError: Error(Contract, #5)");
      return { raffleId: 1n, txHash: "tx" };
    });
    return Object.assign(pedidas, {
      correr: () =>
        sellarSinDuplicar(rondas(), {
          sellar,
          resolver: async () => ({ estado: "no-entro" as const }),
          rondaNueva: rondas,
          sinGrabar: () => true,
          guardarPendiente: () => undefined,
          dormir: async () => undefined,
        }),
    });
  }

  it.each([
    ["con portero", 65],
    ["sin portero", 45],
  ])("%s, los reintentos suman 20 s cada uno sobre el margen del camino", async (_, margen) => {
    const pedidas = margenesPedidos(margen);
    await pedidas.correr();
    expect(MAS_LEJOS_POR_INTENTO_S).toBe(20);
    // La ronda de quicknet nace cada 3 s: la elegida cae a lo sumo 3 s después del margen.
    expect(pedidas).toHaveLength(3);
    pedidas.forEach((s, i) => {
      expect(s).toBeGreaterThanOrEqual(margen + 20 * i);
      expect(s).toBeLessThan(margen + 20 * i + 3);
    });
  });

  it("la ronda sale del reloj de ese momento, no de una constante", () => {
    let t = 1_792_600_000;
    const rondas = rondasDesde(65, () => t);
    const a = rondas();
    t += 30;
    const b = rondas();
    expect(a.round).toBe(targetRound(1_792_600_000, 65));
    expect(b).toEqual({ round: targetRound(1_792_600_030, 65), ts: 1_792_600_030 });
  });
});

describe("el intento pendiente se guarda para después de recargar", () => {
  const datos = new Map<string, string>();
  const HUELLA_B = "ef".repeat(32);
  /** De quién es cada intento: la cuenta y la lista. Con la red y el contrato, es su lugar. */
  const de = { organizer: ORG, listHash: HUELLA };
  const deB = { organizer: ORG, listHash: HUELLA_B };
  const i: IntentoDeSello = { organizer: ORG, listHash: HUELLA, round: 33_300_000, count: 8, numWinners: 2, meta: "Una bici", desde: 1_792_600_000, hash: "ab12" };
  // La hora de estas pruebas es fija: el pendiente vence a las 6 h de su ronda y, con la
  // hora real, esta ronda ya venció y las pruebas fallaban solo por el paso del tiempo.
  // Lo vencido también se limpia al guardar, así que el reloj queda en esa hora.
  const AHORA = roundTime(i.round) + 60;
  /** Los lugares que usan estas pruebas: se vacían al terminar cada una, también en la memoria de la pestaña. */
  const lugares: [string, string, { organizer: string; listHash: string }][] = [
    ["testnet", "CCONTRATO", de],
    ["testnet", "CCONTRATO", deB],
    ["mainnet", "CCONTRATO", de],
    ["testnet", "CPRUEBA", deB],
    ["testnet", "CCONTRATO", { organizer: "GOTRA", listHash: HUELLA }],
  ];
  beforeEach(() => {
    datos.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, v),
      removeItem: (k: string) => void datos.delete(k),
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA * 1000);
  });
  afterEach(() => {
    for (const [red, contrato, quien] of lugares) guardarPendiente(null, red, contrato, "", quien);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lo guarda con la red, el contrato y el premio, y lo devuelve solo para la misma cuenta, lista, red y contrato", () => {
    guardarPendiente(i, "testnet", "CCONTRATO", "Una bici", de);
    expect(JSON.parse(datos.get(CLAVE_PENDIENTE) as string)).toEqual([{ intento: i, red: "testnet", contrato: "CCONTRATO", premio: "Una bici" }]);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
    expect(leerPendiente("GOTRA", HUELLA, "testnet", "CCONTRATO", AHORA)).toBeNull();
    expect(leerPendiente(ORG, HUELLA_B, "testnet", "CCONTRATO", AHORA)).toBeNull();
    expect(leerPendiente(ORG, HUELLA, "mainnet", "CCONTRATO", AHORA)).toBeNull();
    expect(leerPendiente(ORG, HUELLA, "testnet", "COTRO", AHORA)).toBeNull();
  });

  it("vence seis horas después de su ronda: si había entrado, se retoma desde Mis sorteos", () => {
    guardarPendiente(i, "testnet", "CCONTRATO", "", de);
    const ronda = roundTime(i.round);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", ronda + 5 * 3600)).not.toBeNull();
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", ronda + 6 * 3600 + 1)).toBeNull();
  });

  it("con null lo borra", () => {
    guardarPendiente(i, "testnet", "CCONTRATO", "", de);
    guardarPendiente(null, "testnet", "CCONTRATO", "", de);
    expect(datos.has(CLAVE_PENDIENTE)).toBe(false);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toBeNull();
  });

  it("cada cuenta, lista, red y contrato tiene su lugar: guardar o borrar uno no toca a los demás", () => {
    const b: IntentoDeSello = { ...i, listHash: HUELLA_B, round: i.round + 10, meta: "Una pizza" };
    guardarPendiente(i, "testnet", "CCONTRATO", "Una bici", de);
    guardarPendiente(b, "testnet", "CCONTRATO", "Una pizza", deB);
    // Borrar el de otra cuenta, o el de esta lista en la otra red, no borra nada de lo que hay.
    guardarPendiente(null, "testnet", "CCONTRATO", "", { organizer: "GOTRA", listHash: HUELLA });
    guardarPendiente(null, "mainnet", "CCONTRATO", "", de);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
    expect(leerPendiente(ORG, HUELLA_B, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: b, premio: "Una pizza" });
    // Y borrar el de la lista B deja el de la lista A.
    guardarPendiente(null, "testnet", "CCONTRATO", "", deB);
    expect(leerPendiente(ORG, HUELLA_B, "testnet", "CCONTRATO", AHORA)).toBeNull();
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
  });

  it("un sello bueno de otra lista deja intacto el intento sin confirmar de esta", async () => {
    // La lista A quedó en Oficial con un sello que no se sabe si entró. Se pasa a Prueba y se sella bien la lista B:
    // guardar antes de mandar y borrar al terminar son de B. Al volver a la lista A, el suyo sigue ahí.
    guardarPendiente(i, "mainnet", "CCONTRATO", "Una bici", de);
    const r = await sellarSinDuplicar(
      { round: i.round + 20, ts: AHORA },
      {
        sellar: async () => ({ raffleId: 9n, txHash: "tx9" }),
        resolver: async () => ({ estado: "no-entro" as const }),
        sinGrabar: () => false,
        guardarPendiente: (x) => guardarPendiente(x, "testnet", "CPRUEBA", "Una pizza", deB),
        intentoDe: (round) => ({ ...i, listHash: HUELLA_B, round, meta: "Una pizza" }),
      },
    );
    expect(r.raffleId).toBe(9n);
    expect(leerPendiente(ORG, HUELLA_B, "testnet", "CPRUEBA", AHORA)).toBeNull();
    expect(leerPendiente(ORG, HUELLA, "mainnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
  });

  it("lee el intento que guardó la versión de antes, uno solo, y guardar el de otra lista lo conserva", () => {
    datos.set(CLAVE_PENDIENTE, JSON.stringify({ intento: i, red: "testnet", contrato: "CCONTRATO", premio: "Una bici" }));
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
    guardarPendiente({ ...i, listHash: HUELLA_B }, "testnet", "CCONTRATO", "", deB);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toEqual({ intento: i, premio: "Una bici" });
    guardarPendiente(null, "testnet", "CCONTRATO", "", de);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)).toBeNull();
  });

  it("lo vencido se limpia al guardar otro", () => {
    // Ocho horas antes que la de `i`: 9.600 rondas de 3 s.
    const viejo: IntentoDeSello = { ...i, listHash: HUELLA_B, round: i.round - 9600 };
    guardarPendiente(viejo, "testnet", "CCONTRATO", "", deB);
    guardarPendiente(i, "testnet", "CCONTRATO", "", de);
    const quedan = JSON.parse(datos.get(CLAVE_PENDIENTE) as string) as { intento: IntentoDeSello }[];
    expect(quedan.map((g) => g.intento.listHash)).toEqual([HUELLA]);
  });

  it("sin almacenamiento, dura en memoria mientras dure la pestaña, cada uno en su lugar", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    });
    guardarPendiente(i, "testnet", "CCONTRATO", "x", de);
    guardarPendiente({ ...i, listHash: HUELLA_B }, "testnet", "CCONTRATO", "y", deB);
    guardarPendiente(null, "testnet", "CCONTRATO", "", deB);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)?.intento).toEqual(i);
    expect(leerPendiente(ORG, HUELLA_B, "testnet", "CCONTRATO", AHORA)).toBeNull();
  });

  it("algo que no se entiende en el almacenamiento no es un pendiente, y guardar encima funciona", () => {
    datos.set(CLAVE_PENDIENTE, "{roto");
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO")).toBeNull();
    datos.set(CLAVE_PENDIENTE, JSON.stringify({ intento: { organizer: ORG } }));
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO")).toBeNull();
    datos.set(CLAVE_PENDIENTE, JSON.stringify([null, 3, "x", { intento: { organizer: ORG } }]));
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO")).toBeNull();
    guardarPendiente(i, "testnet", "CCONTRATO", "", de);
    expect(leerPendiente(ORG, HUELLA, "testnet", "CCONTRATO", AHORA)?.intento).toEqual(i);
    expect(JSON.parse(datos.get(CLAVE_PENDIENTE) as string)).toHaveLength(1);
  });
});

describe("sellarSinDuplicar: la puerta del premio frena antes de mandar", () => {
  const premio = (que: "puede-guardar" | "no-se-sabe"): Error => Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que });
  const intentoDe = (round: number): IntentoDeSello => ({ organizer: ORG, listHash: HUELLA, round, count: 8, numWinners: 1, meta: "premio", desde: 1 });

  for (const que of ["puede-guardar", "no-se-sabe"] as const) {
    it(`${que}: sale el mismo error, sin otra ronda ni reintento de corte, y el intento guardado se borra`, async () => {
      const e = escenario([]);
      const error = premio(que);
      const sellar = vi.fn(async () => {
        throw error;
      });
      const rondaNueva = vi.fn(e.pasos.rondaNueva);
      const dormir = vi.fn(async () => undefined);
      const avisar = vi.fn();
      const corrida = sellarSinDuplicar(e.inicial(), { ...e.pasos, sellar, rondaNueva, dormir, avisar, intentoDe });
      await expect(corrida).rejects.toBe(error);
      expect(sellar).toHaveBeenCalledTimes(1);
      expect(rondaNueva).not.toHaveBeenCalled();
      expect(dormir).not.toHaveBeenCalled();
      expect(avisar).not.toHaveBeenCalled();
      // Se anotó antes de mandar y se borró al ver que nada salió: no queda un sello que averiguar.
      expect(e.pendientes).toHaveLength(2);
      expect(e.pendientes[0]).not.toBeNull();
      expect(e.pendientes.at(-1)).toBeNull();
    });
  }

  it("no se toma por un sello incierto: no se averigua nada en la red", async () => {
    const e = escenario([]);
    const resolver = vi.fn(e.pasos.resolver);
    const corrida = sellarSinDuplicar(e.inicial(), {
      ...e.pasos,
      resolver,
      intentoDe,
      sellar: async () => {
        throw premio("no-se-sabe");
      },
    });
    await expect(corrida).rejects.toMatchObject({ name: "PremioGuardado" });
    expect(resolver).not.toHaveBeenCalled();
  });
});
