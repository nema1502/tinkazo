/**
 * La luz se corta en cada lugar donde el puente guarda, pregunta o manda, justo antes y justo después. Siempre tiene que
 * terminar con una sola quema y una sola entrega. Los lugares no se eligen: primero se corre una vez sin cortes, se
 * cuentan, y después se corta en todos. Se dan vueltas enteras, como en el servicio: también se corta la vigilancia.
 */
import { describe, expect, it } from "vitest";
import { leerPuente } from "./config";
import { FirmanteDeOrigen } from "./firma";
import { COBROS, CorteDeLuz, DOLARES, MundoFalso, entornoDePrueba } from "./mundo-falso";
import { type Maquina, TODO } from "./maquina";

type Camino = {
  nombre: string;
  preparar: (w: MundoFalso) => void;
  correr: (w: MundoFalso) => Promise<unknown>;
  /** Cómo quedan los pases, del más nuevo al más viejo. Sin esto, uno solo que llegó. */
  quedan?: string[];
  /** Cuántos dólares sacó otro, y por eso hay un aviso de salida, uno solo. Cero: usó un lugar de la cuenta sin llevarse dólares. */
  robo?: number;
  /** Por qué partes del libro tiene que pasar, además de las de siempre. */
  pasaPor?: string[];
  /** Y por cuáles de las de siempre no pasa, porque la llegada la mandó otro. */
  noPasaPor?: string[];
  /** Qué tiene que quedar dicho en el registro, se corte donde se corte. */
  dice?: string[];
};

const derecho = (w: MundoFalso): Promise<Maquina> => w.correr();

/** Lo que hace una persona con uno que quedó a mano. Si la luz se corta justo ahí, ve que sigue igual y lo pide otra vez. */
async function persona(w: MundoFalso, pide: (m: Maquina) => unknown): Promise<void> {
  for (let i = 0; i < 3 && w.libro.vivo()?.estado === "a-mano"; i++) {
    try {
      await pide(w.prender());
    } catch (e) {
      if (!(e instanceof CorteDeLuz)) throw e;
      w.corte = null;
    }
  }
}

const CAMINOS: Camino[] = [
  { nombre: "con permiso y pase", preparar: (w) => void (w.permitido = 0n), correr: derecho },
  { nombre: "con un reemplazo", preparar: (w) => void (w.topeMinimo = 28_000_000_000n), correr: derecho },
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
  {
    nombre: "con la llegada mandada por otro antes de armar la nuestra",
    preparar: () => undefined,
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "comprobado" || p.estado === "llegando" });
      if (!w.entregas.length) w.llegaPorOtro();
      return w.correr({ maquina: m });
    },
    noPasaPor: ["libro.llegando", "stellar.mandar"],
    pasaPor: ["stellar.simular"],
    dice: ["llegada-de-otro"],
  },
  {
    nombre: "con el comprobante vencido y la llegada ya hecha por otro",
    preparar: (w) => void (w.cambiarMensaje = (m) => void (m.vence = 9n)),
    correr: async (w) => {
      const m = await w.correr({ hasta: () => w.libro.vivo()?.duda === "comprobante-vence" });
      w.llegaPorOtro();
      return w.correr({ maquina: m });
    },
    noPasaPor: ["libro.llegando", "stellar.mandar"],
    dice: ["comprobante-vence", "llegada-de-otro"],
  },
  {
    nombre: "con cinco llegadas que fallan y una persona que lo retoma",
    preparar: (w) => void (w.fallanAlEntrar = 5),
    correr: async (w) => {
      await w.correr({ hasta: (p) => p.estado === "a-mano" });
      await persona(w, (m) => m.retomar());
      return w.correr();
    },
    dice: ["llegada-falla", "retomado"],
  },
  {
    nombre: "con uno que la red deshace y el que sigue",
    preparar: (w) => void (w.deshace = 1),
    correr: async (w) => {
      for (let i = 0; i < 4 && !w.entregas.length; i++) {
        await w.correr();
        w.avanzar(10 * 60_000);
      }
    },
    quedan: ["llegado", "fallado"],
  },
  {
    nombre: "con el lugar del pase usado por otro y el pase que sigue",
    preparar: (w) => void (w.atascada = true),
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "mandado" });
      w.usarPorAfuera();
      w.fila.clear();
      w.atascada = false;
      return w.correr({ maquina: m });
    },
    quedan: ["llegado", "fallado"],
    robo: 0,
    pasaPor: ["libro.perdido"],
  },
  {
    nombre: "con uno que queda a mano y una persona lo retoma",
    preparar: (w) => void (w.cambiarMensaje = (m) => void (m.vence = 9n)),
    correr: async (w) => {
      await w.correr({ hasta: (p) => p.estado === "a-mano" });
      w.cambiarMensaje = null;
      await persona(w, (m) => m.retomar());
      return w.correr();
    },
  },
  {
    nombre: "con uno que queda a mano, una persona lo cierra y el que sigue",
    preparar: (w) => {
      w.atascada = true;
      w.mentira = (que, v) => (que === "origen.nuncaEntra" ? false : v);
    },
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "mandado" });
      w.usarPorAfuera();
      w.fila.clear();
      w.atascada = false;
      await w.correr({ maquina: m, hasta: (p) => p.estado === "a-mano" });
      w.mentira = null;
      await persona(w, (x) => x.cerrarAMano());
      return w.correr();
    },
    quedan: ["llegado", "a-mano"],
    robo: 0,
    pasaPor: ["libro.cerrarAMano", "libro.lugarAjeno"],
  },
  {
    nombre: "con un robo mientras el pase está en camino",
    preparar: (w) => void (w.demoraDeCircle = 20),
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "quemado" });
      w.avanzar(1_000);
      if (!w.robos.length) w.robar(DOLARES(0.2));
      await w.correr({ maquina: m, hasta: () => w.libro.salida() !== null });
      return w.correr();
    },
    robo: 0.2,
    pasaPor: ["libro.anotarAjena"],
  },
  {
    nombre: "con lo que pide una persona después de un robo, que empieza por el permiso",
    preparar: (w) => {
      w.permitido = 0n;
      w.modo = { ...TODO, empieza: false };
    },
    correr: async (w) => {
      await w.correr();
      w.avanzar(1_000);
      if (!w.robos.length) {
        w.saldo += DOLARES(0.2);
        w.robar(DOLARES(0.2));
      }
      for (let i = 0; i < 4 && !w.libro.salida(); i++) {
        w.avanzar(60_000);
        await w.correr();
      }
      w.modo = TODO;
      // Con la junta en mil, sale solo porque lo pidieron. Si la luz se corta justo ahí, lo pide otra vez.
      w.puente = { ...w.puente, reglas: { ...w.puente.reglas, junta: DOLARES(1_000) } };
      for (let i = 0; i < 3 && !w.entregas.length; i++) {
        try {
          await w.prender().paso(true);
        } catch (e) {
          if (!(e instanceof CorteDeLuz)) throw e;
          w.corte = null;
        }
        await w.correr();
      }
    },
    robo: 0,
    pasaPor: ["libro.anotarPedido", "libro.anotarAjena"],
  },
  {
    nombre: "con una llegada que falla en Stellar y se rehace",
    preparar: () => undefined,
    correr: async (w) => {
      const m = await w.correr({ hasta: (p) => p.estado === "llegando" });
      if (!w.entregas.length) w.estadoDelDestino = "sin-linea";
      await w.correr({ maquina: m, hasta: () => w.falladasEnStellar.size > 0 || w.entregas.length > 0 });
      w.estadoDelDestino = "lista";
      return w.correr();
    },
  },
  {
    nombre: "con un comprobante que no pasa y Circle da otro",
    preparar: (w) => void (w.comprobanteQueDa = `0x${"cd".repeat(130)}`),
    correr: async (w) => {
      await w.correr({ hasta: () => w.libro.freno()?.motivo === "llegada-no-pasa" });
      w.comprobanteQueDa = w.comprobanteBueno;
      return w.correr();
    },
  },
  {
    nombre: "con una salida que inventa un servidor y se descarta",
    preparar: (w) => {
      w.demoraDeCircle = 25;
      w.mentira = (que, v) => (que === "origen.salidas" ? { ...(v as object), salidas: [...(v as { salidas: object[] }).salidas, { numero: `0x${"e".repeat(64)}`, bloque: w.altura, a: `0x${"6".repeat(40)}`, monto: 1n, dicen: 1 }] } : v);
    },
    correr: derecho,
    pasaPor: ["libro.descartar"],
  },
];

function nuevo(c: Camino): MundoFalso {
  const w = new MundoFalso();
  w.entera = true;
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

function comprobar(w: MundoFalso, c: Camino, donde: string): void {
  expect(w.quemas.length, donde).toBe(1);
  expect(w.entregas.map(({ a, monto }) => ({ a, monto })), donde).toEqual([{ a: COBROS, monto: DOLARES(60) * 10n }]);
  expect(w.saldo, donde).toBe(w.red.resto - DOLARES(c.robo ?? 0));
  const avisos = w.libro.sucesos(500).filter((s) => s.palabra === "salida-de-afuera" || s.palabra === "saldo-mas-bajo");
  expect(avisos.map((s) => s.palabra), donde).toEqual(c.robo === undefined ? [] : ["salida-de-afuera"]);
  const pases = w.libro.ultimos(50).filter((m) => m.que === "pase");
  expect(pases.map((m) => m.estado), donde).toEqual(c.quedan ?? ["llegado"]);
  expect(pases[0]?.quema, donde).toBe(w.quemas[0]?.t.numero);
  const dicho = w.libro.sucesos(500).map((s) => s.palabra);
  for (const x of c.dice ?? []) expect(dicho, donde).toContain(x);
}

describe("un corte en cada lugar", () => {
  it.each(CAMINOS.map((c) => [c.nombre, c] as const))("%s", async (_, c) => {
    const limpio = nuevo(c);
    await terminar(limpio, c);
    comprobar(limpio, c, "sin cortes");
    const lugares = [...limpio.llamadas];
    // Que de verdad pase por todo lo que se guarda y se manda.
    for (const x of ["libro.abrir", "libro.cambiar", "libro.llegando", "libro.anotarMirado", "libro.anotarFoto", "origen.salidas", "origen.mandar", "stellar.mandar", ...(c.pasaPor ?? [])]) {
      if (c.noPasaPor?.includes(x)) expect(lugares).not.toContain(x);
      else expect(lugares).toContain(x);
    }

    for (let en = 1; en <= lugares.length; en++) {
      for (const cuando of ["antes", "despues"] as const) {
        const w = nuevo(c);
        w.corte = { en, cuando };
        await terminar(w, c);
        comprobar(w, c, `${cuando} de ${lugares[en - 1]}, llamada ${en}`);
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
        comprobar(w, c, `${primero} y después ${sigue}`);
      }
    }
  });

  it("al terminar lo que quedó en una cuenta de paso robada, con la nueva moviendo lo suyo a la vez", async () => {
    const LLAVE = "0b".repeat(32);
    const cuenta = new FirmanteDeOrigen(LLAVE, "arc-de-prueba", COBROS, 1n).cuenta;
    const nueva = leerPuente(entornoDePrueba({ PUENTE_LLAVE_ORIGEN: LLAVE, PUENTE_CUENTA: cuenta }), "arc-de-prueba").puente;
    if (!nueva) throw new Error("falta la cuenta nueva");
    const preparado = async () => {
      const w = new MundoFalso();
      w.entera = true;
      w.saldo = DOLARES(60) + w.red.resto;
      await w.correr({ hasta: (p) => p.estado === "mandado" });
      // La quema entra y nadie alcanzó a anotarla: se cambia la cuenta antes.
      w.avanzar(1_000);
      w.libro.anotarAjena("lugar:9", null, w.ahora);
      w.puente = nueva;
      w.nonceUsado = 0;
      w.saldo = DOLARES(55) + w.red.resto;
      w.llamadas = [];
      return w;
    };
    const seguir = async (w: MundoFalso, donde: string) => {
      for (let i = 0; i < 300 && (w.entregas.length < 2 || w.libro.vivo() || w.libro.deOtrasCuentas().length); i++) {
        await w.correr({ tope: 1 });
        w.avanzar(5_000);
      }
      expect(w.entregas.map((e) => e.monto / 10n).sort(), donde).toEqual([DOLARES(55), DOLARES(60)]);
      expect(w.quemas.length, donde).toBe(2);
      expect([w.libro.ultimos(9), w.libro.anteriores(9)].map((x) => x.map((m) => `${m.estado} ${m.monto}`)), donde).toEqual([[`llegado ${DOLARES(55)}`], [`llegado ${DOLARES(60)}`]]);
    };
    const limpio = await preparado();
    await seguir(limpio, "sin cortes");
    const lugares = [...limpio.llamadas];
    for (let en = 1; en <= lugares.length; en++) {
      for (const cuando of ["antes", "despues"] as const) {
        const w = await preparado();
        w.corte = { en, cuando };
        await seguir(w, `${cuando} de ${lugares[en - 1]}, llamada ${en}`);
      }
    }
  });
});
