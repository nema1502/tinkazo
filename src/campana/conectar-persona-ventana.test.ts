// @vitest-environment jsdom
/**
 * La ventana rápida del resultado en una campaña de personas, con las dependencias de `conectar-persona.ts` y la página de
 * verdad (`participar.html`) contra una sala de mentira: cada cuánto sale cada pedido mientras se espera a quien ganó, cuándo
 * afloja, qué pasa con la pantalla apagada y qué pasa con la sala caída.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, texto } from "../idioma";
import { roundAt } from "../protocol/quicknet-hora";
import { llaveDelCelular } from "../equipos/celular";
import { AHORA, pasar as pasarElReloj, asentar, prepararCelular, type Mundo } from "./celular-falso";
import { depsDePersona, type PiezasDeLaPersona } from "./conectar-persona";
import { campanaDeEjemplo } from "./ejemplo";
import { horaDeLaRondaMs, MARGEN_DEL_SHOW_MS, VENTANA_LENTA_HASTA_MS, VENTANA_RAPIDA_MS } from "./empieza-ritmo";

// Lo que la página baja con import() llega en unos pocos turnos si ya está cargado.
await import("./empieza");
await import("./volver-con-google");
await import("../ui/despierta");

const SALA = "ABCDEFGH";
const RONDA = roundAt(AHORA / 1000 + 600) + 1;
/** Cuándo empieza la ventana rápida. La sala y este celular tienen la misma hora. */
const INICIO = horaDeLaRondaMs(RONDA) + MARGEN_DEL_SHOW_MS;
const FIN_DE_LA_RAPIDA = INICIO + VENTANA_RAPIDA_MS;
const FIN_DE_LA_LENTA = INICIO + VENTANA_LENTA_HASTA_MS;
const LINEA = `p1:${"a".repeat(26)}`;

type Conducta = "contesta" | "error" | "colgada";

interface Montaje {
  mundo: Mundo;
  /** La hora de cada pedido, por el último tramo de su ruta. */
  pedidos: { ruta: string; en: number }[];
  /** Los que todavía no terminaron, y el máximo que hubo a la vez. */
  aLaVez: { ahora: number; maximo: number };
  /** Desde ahora la sala tiene el resultado. */
  sortear: () => void;
  poner: (c: Conducta) => void;
  /** La pantalla del celular se apaga o se prende, como lo avisa el navegador. */
  pantalla: (prendida: boolean) => Promise<void>;
}

const asentarTodo = async (): Promise<void> => {
  await vi.dynamicImportSettled();
  await asentar();
};
const hasta = async (hora: number): Promise<void> => {
  await pasarElReloj(hora - Date.now());
  await asentarTodo();
};

function almacen(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => void datos.delete(clave),
    setItem: (clave, valor) => void datos.set(clave, valor),
  };
}

/** Abre el celular de alguien que ya se anotó, con la lista sellada y un rato antes de la ventana rápida. */
async function montar(): Promise<Montaje> {
  const pedidos: Montaje["pedidos"] = [];
  const aLaVez = { ahora: 0, maximo: 0 };
  let sorteado = false;
  let conducta: Conducta = "contesta";
  let visible = true;
  const avisos = new Set<() => void>();

  const contestar = (ruta: string): Response => {
    const cabeceras = { Date: new Date(Date.now()).toUTCString() };
    const responder = (estado: number, cuerpo: unknown): Response => new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras });
    if (conducta === "error") return responder(503, { error: "caida" });
    const comun = { fase: sorteado ? "sorteada" : "sellada", total: 250, cierraMs: AHORA, ronda: RONDA, sorteo: "77" };
    if (ruta === "estado") return responder(200, { ...comun, pase: "sin" });
    if (ruta === "yo") return responder(200, { ...comun, anotada: true, ...(sorteado ? { gano: false } : {}) });
    return sorteado ? responder(200, { sorteo: "77", ganadoras: [LINEA], comprobante: null }) : responder(404, { error: "sin-resultado" });
  };
  const pedir: typeof fetch = async (url, init) => {
    const ruta = new URL(String(url)).pathname.split("/").pop() ?? "";
    pedidos.push({ ruta, en: Date.now() });
    aLaVez.ahora += 1;
    aLaVez.maximo = Math.max(aLaVez.maximo, aLaVez.ahora);
    try {
      if (conducta !== "colgada") return contestar(ruta);
      return await new Promise<Response>((_listo, falla) => {
        init?.signal?.addEventListener("abort", () => falla(new DOMException("tiempo vencido", "AbortError")), { once: true });
      });
    } finally {
      aLaVez.ahora -= 1;
    }
  };

  const memoria = almacen();
  llaveDelCelular(SALA, memoria);
  const piezas: PiezasDeLaPersona = {
    base: {
      tx: texto,
      idioma: getLang,
      enApp: false,
      ahora: () => Date.now(),
      cada: (f, ms) => {
        const reloj = setInterval(f, ms);
        return () => clearInterval(reloj);
      },
      visible: () => visible,
      alVolver: (f) => {
        avisos.add(f);
        return () => void avisos.delete(f);
      },
      vibrar: () => undefined,
      movimientoReducido: () => true,
    },
    campana: campanaDeEjemplo(AHORA),
    servicio: "https://servicio.example.org",
    sala: SALA,
    clave: "abcdefghijklmnopqrstuv",
    pase: null,
    google: { montar: () => () => undefined },
    memoria,
    red: "testnet",
    enLinea: () => true,
    enlace: () => "https://tinkazo.example.org/participar.html?c=x",
    // Con 0,5 el azar del 20 % queda en cero y el primer pedido de cada tramo sale a la mitad de su período.
    dep: { fetch: pedir, azar: () => 0.5 },
  };
  // La consulta propia sale cada 30 segundos desde acá: ninguna cae justo en el segundo en que empieza la ventana.
  vi.setSystemTime(INICIO - 50_000);
  const mundo = await prepararCelular(depsDePersona(piezas), true);
  await asentarTodo();
  return {
    mundo,
    pedidos,
    aLaVez,
    sortear: () => {
      sorteado = true;
    },
    poner: (c) => {
      conducta = c;
    },
    pantalla: async (prendida) => {
      visible = prendida;
      for (const avisar of avisos) avisar();
      await asentarTodo();
    },
  };
}

/** Las horas de los pedidos de una ruta entre dos instantes, contadas desde el primero de los dos. */
const entre = (m: Montaje, ruta: string, desde: number, fin: number): number[] =>
  m.pedidos.filter((p) => p.ruta === ruta && p.en >= desde && p.en < fin).map((p) => p.en - desde);
/** Si el celular sigue esperando el sorteo, o si ya muestra cómo salió. */
const muestra = (m: Montaje): "espera" | "resultado" | "nada" => {
  const visible = (id: string): boolean => m.mundo.raiz.querySelector(`${id}:not([hidden]) h1`) !== null;
  return visible("#cmp-adentro") ? "espera" : visible("#cmp-estado") ? "resultado" : "nada";
};
const saltos = (horas: number[]): number[] => horas.slice(1).map((h, i) => h - (horas[i] ?? 0));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  sessionStorage.clear();
});

afterEach(async () => {
  await vi.dynamicImportSettled();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("la ventana rápida del resultado en una campaña de personas", () => {
  it("mira cada 8 segundos, a los 150 segundos pasa a cada 15 y a los diez minutos vuelve al ritmo de siempre", async () => {
    const m = await montar();
    expect(muestra(m)).toBe("espera");
    await hasta(FIN_DE_LA_LENTA + 5 * 60_000);

    // Antes de la ventana nadie pregunta por el resultado.
    expect(m.pedidos.filter((p) => p.ruta === "resultado" && p.en < INICIO)).toEqual([]);

    const rapidos = entre(m, "resultado", INICIO, FIN_DE_LA_RAPIDA);
    expect(rapidos.length).toBeGreaterThanOrEqual(18);
    expect(rapidos[0]).toBeLessThanOrEqual(8_001);
    expect(new Set(saltos(rapidos))).toEqual(new Set([8_000]));

    const lentos = entre(m, "resultado", FIN_DE_LA_RAPIDA, FIN_DE_LA_LENTA);
    expect(lentos.length).toBeGreaterThanOrEqual(28);
    expect(new Set(saltos(lentos))).toEqual(new Set([15_000]));

    // Dentro de la ventana el resultado reemplaza a la consulta propia: no se suman.
    expect(entre(m, "yo", INICIO + 1, FIN_DE_LA_LENTA)).toEqual([]);

    // Un celular olvidado no sigue preguntando rápido.
    expect(entre(m, "resultado", FIN_DE_LA_LENTA + 1, Infinity)).toEqual([]);
    const deSiempre = entre(m, "yo", FIN_DE_LA_LENTA, Infinity);
    expect(deSiempre.length).toBeGreaterThanOrEqual(9);
    expect(new Set(saltos(deSiempre))).toEqual(new Set([30_000]));
  });

  it("se entera de que ya hay resultado en menos de 10 segundos, y nunca antes de que la sala lo tenga", async () => {
    const m = await montar();
    const corono = INICIO + 33_000;
    await hasta(corono);
    expect(muestra(m)).toBe("espera");
    m.sortear();
    await hasta(corono + 10_000);
    expect(muestra(m)).toBe("resultado");
    // Con el resultado puesto, una consulta propia dice si ganó.
    expect(entre(m, "yo", corono, corono + 10_000)).toHaveLength(1);
    // Y la ventana se apaga: queda una mirada por minuto, la de siempre con el resultado a la vista.
    await hasta(corono + 5 * 60_000);
    const despues = entre(m, "resultado", corono + 10_000, Infinity);
    expect(despues.length).toBeLessThanOrEqual(5);
    expect(new Set(saltos(despues))).toEqual(new Set([60_000]));
  });

  it("con la pantalla apagada no pregunta nada, y al prenderla se entera enseguida", async () => {
    const m = await montar();
    await hasta(INICIO + 10_000);
    await m.pantalla(false);
    const antes = m.pedidos.length;
    m.sortear();
    await hasta(INICIO + 100_000);
    expect(m.pedidos).toHaveLength(antes);
    await m.pantalla(true);
    expect(muestra(m)).toBe("resultado");
    // Se enteró con esa vuelta, sin que corriera ni un segundo más: el resultado, si ella ganó y el comprobante.
    expect(m.pedidos.slice(antes).map((p) => [p.ruta, p.en - INICIO])).toEqual([
      ["resultado", 100_000],
      ["yo", 100_000],
      ["resultado", 100_000],
    ]);
  });

  it.each(["error", "colgada"] as const)("con la sala caída (%s) hay un solo pedido a la vez y al ritmo de siempre, y al volver se entera", async (conducta) => {
    const m = await montar();
    await hasta(INICIO);
    m.poner(conducta);
    await hasta(INICIO + 120_000);
    const caidos = m.pedidos.filter((p) => p.en >= INICIO);
    // Nada se repite por su cuenta: como mucho uno cada 8 segundos, y ninguno sale con otro en vuelo.
    expect(caidos.length).toBeLessThanOrEqual(15);
    expect(caidos.length).toBeGreaterThanOrEqual(7);
    expect(m.aLaVez.maximo).toBe(1);
    m.poner("contesta");
    m.sortear();
    await hasta(INICIO + 140_000);
    expect(muestra(m)).toBe("resultado");
  });
});
