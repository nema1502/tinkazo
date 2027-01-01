/**
 * La luz se corta en cada lugar donde el puente guarda, pregunta o manda, justo antes y justo después. Siempre tiene que
 * terminar con una sola quema y una sola entrega. Los lugares no se eligen: primero se corre una vez sin cortes, se
 * cuentan, y después se corta en todos.
 */
import { describe, expect, it } from "vitest";
import { COBROS, DOLARES, MundoFalso } from "./mundo-falso";
import type { Maquina } from "./maquina";

type Camino = { nombre: string; preparar: (w: MundoFalso) => void; correr: (w: MundoFalso) => Promise<unknown> };

const derecho = (w: MundoFalso): Promise<Maquina> => w.correr();

const CAMINOS: Camino[] = [
  { nombre: "con permiso y pase", preparar: (w) => void (w.permitido = 0n), correr: derecho },
  { nombre: "con reemplazos hasta que entra", preparar: (w) => void (w.topeMinimo = 30_000_000_000n), correr: derecho },
  {
    nombre: "con una llegada que vence",
    preparar: (w) => void (w.stellarAtascada = true),
    correr: async (w) => {
      const m = await w.correr({ hasta: () => (w.libro.ultimos(1)[0]?.llegadas.length ?? 0) >= 2 });
      w.stellarAtascada = false;
      return w.correr({ maquina: m });
    },
  },
  {
    nombre: "con la red reordenada",
    preparar: (w) => void (w.demoraDeCircle = 4),
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "quemado" });
      if (w.quemas.length) w.reordenar();
      return w.correr({ maquina: m });
    },
  },
  {
    nombre: "con la llegada mandada por otro",
    preparar: () => undefined,
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "llegando" });
      if (!w.entregas.length) w.llegaPorOtro();
      return w.correr({ maquina: m });
    },
  },
];

function nuevo(c: Camino): MundoFalso {
  const w = new MundoFalso();
  w.saldo = DOLARES(60) + w.red.resto;
  c.preparar(w);
  return w;
}

/** Vuelve a prender hasta que no quede nada andando: un corte en el último renglón puede dejar el cierre para después. */
async function terminar(w: MundoFalso, c: Camino): Promise<void> {
  await c.correr(w);
  for (let i = 0; i < 5 && (w.libro.vivo() || w.entregas.length === 0); i++) {
    w.avanzar(60_000);
    await w.correr();
  }
}

function comprobar(w: MundoFalso, donde: string): void {
  expect(w.quemas.length, donde).toBe(1);
  expect(w.entregas.map(({ a, monto }) => ({ a, monto })), donde).toEqual([{ a: COBROS, monto: DOLARES(60) * 10n }]);
  expect(w.saldo, donde).toBe(w.red.resto);
  const pases = w.libro.ultimos(50).filter((m) => m.que === "pase");
  expect(pases.map((m) => m.estado), donde).toEqual(["llegado"]);
  expect(pases[0]?.quema, donde).toBe(w.quemas[0]?.t.numero);
}

describe("un corte en cada lugar", () => {
  it.each(CAMINOS.map((c) => [c.nombre, c] as const))("%s", async (_, c) => {
    const limpio = nuevo(c);
    await terminar(limpio, c);
    comprobar(limpio, "sin cortes");
    const lugares = [...limpio.llamadas];
    // Que de verdad pase por todo lo que se guarda y se manda.
    for (const x of ["libro.abrir", "libro.cambiar", "libro.llegando", "origen.mandar", "stellar.mandar"]) expect(lugares).toContain(x);

    for (let en = 1; en <= lugares.length; en++) {
      for (const cuando of ["antes", "despues"] as const) {
        const w = nuevo(c);
        w.corte = { en, cuando };
        await terminar(w, c);
        comprobar(w, `${cuando} de ${lugares[en - 1]}, llamada ${en}`);
      }
    }
  });

  it("dos cortes: después de cada cosa guardada o mandada, y otra vez en cada uno de los cinco lugares que siguen", async () => {
    const c = CAMINOS[0] as Camino;
    const limpio = nuevo(c);
    await terminar(limpio, c);
    const fuertes = limpio.llamadas.flatMap((x, i) => (/^libro\.|\.mandar$/.test(x) ? [i + 1] : []));
    expect(fuertes.length).toBeGreaterThan(10);
    for (const primero of fuertes) {
      for (let sigue = 1; sigue <= 5; sigue++) {
        const w = nuevo(c);
        w.corte = { en: primero, cuando: "despues" };
        const m = w.prender();
        await w.correr({ maquina: m, hasta: () => w.llamadas.length > primero });
        w.corte = { en: w.llamadas.length + sigue, cuando: "antes" };
        await terminar(w, c);
        comprobar(w, `${primero} y después ${sigue}`);
      }
    }
  });
});
