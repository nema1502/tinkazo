import { describe, expect, it, vi } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { randomnessOf } from "../protocol/quicknet";
import { roundTimeOf } from "../protocol/v3";
import { AHORA, CONTRATO, CUENTA, almacenDeMentira, eventoDePrueba, planear, sellar, sortear } from "./ayuda-de-pruebas";
import { conPedido, leerCuadro, noEsta, salioElNumero, seCerro, type EventoV3 } from "./estado";
import {
  VIDA_DEL_EVENTO_MS,
  almacenDelNavegador,
  borrarGuardado,
  claveGuardada,
  esEvento,
  guardarEvento,
  guardarYa,
  limpiarVencidos,
  loGuardado,
  releerEvento,
  venceEl,
  type Almacen,
  type LoGuardado,
} from "./guardado";

const conLista = (): EventoV3 => leerCuadro(eventoDePrueba(["Bici", "Taza", "Vaso"]), "Ana (1/2)\nAna (2/2)\nBeto\nNora\nLuz\nIván\nRosa").evento;
const enCurso = (): EventoV3 => {
  let e = sortear(conLista(), { premios: [2, 3] });
  e = leerCuadro(noEsta(e, 1) as EventoV3, "Ana (1/2)\nAna (2/2)\nBeto\nNora\nLuz\nIván\nRosa\nZoe").evento;
  return conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 1_797_811_440, hash: "h", sobre: "xdr", secuencia: "12", desdeBloque: 9, plan: planear(e, { premios: [1] }) });
};
const guardar = (e: EventoV3, almacen = almacenDeMentira()): EventoV3 => {
  const r = guardarYa(e, almacen);
  if (!r.ok) throw new Error(r.motivo);
  return r.evento;
};
const ACA = { red: "testnet", cuenta: CUENTA, contrato: CONTRATO };
const NADA: LoGuardado = { vigente: null, eventos: [], vencidos: [], deOtroContrato: [], ilegibles: [] };

describe("guardar y volver a leer", () => {
  it("devuelve lo mismo, con un sello en camino y ausencias marcadas", () => {
    const almacen = almacenDeMentira();
    const e = guardar(enCurso(), almacen);
    expect(e.revision).toBe(1);
    expect(releerEvento(e, almacen)).toEqual(e);
    expect(loGuardado(ACA, AHORA, almacen)).toEqual({ ...NADA, vigente: e, eventos: [e] });
  });

  it("va por red y por cuenta", () => {
    const almacen = almacenDeMentira();
    guardar(conLista(), almacen);
    expect(loGuardado({ ...ACA, red: "mainnet" }, AHORA, almacen)).toEqual(NADA);
    expect(loGuardado({ ...ACA, cuenta: "GCXSAAI4C7RL24GURUWHNRBZB7BINKSVK6XVMTCOM76KNLFE6DNIYK4A" }, AHORA, almacen)).toEqual(NADA);
    expect(loGuardado(ACA, AHORA, almacen).eventos).toHaveLength(1);
  });

  it("dos eventos no se pisan, y el vigente es el más nuevo sin cerrar", () => {
    const almacen = almacenDeMentira();
    const viejo = guardar(conLista(), almacen);
    const nuevo = guardar({ ...conLista(), creado: AHORA + 5 }, almacen);
    expect(loGuardado(ACA, AHORA, almacen).eventos).toEqual([nuevo, viejo]);
    guardar(seCerro(nuevo, [], { hash: "c" }), almacen);
    expect(loGuardado(ACA, AHORA, almacen).vigente).toEqual(viejo);
    borrarGuardado(claveGuardada(viejo), almacen);
    expect(loGuardado(ACA, AHORA, almacen).vigente).toBeNull();
  });

  it("el evento de otro contrato no es el vigente, y se avisa aparte", () => {
    const almacen = almacenDeMentira();
    const mio = guardar(conLista(), almacen);
    const ajeno = guardar({ ...conLista(), contrato: "C-ANTERIOR", creado: AHORA + 5 }, almacen);
    expect(loGuardado(ACA, AHORA, almacen)).toEqual({ ...NADA, vigente: mio, eventos: [mio], deOtroContrato: [ajeno] });
  });

  it("una pestaña vieja no pisa lo que guardó otra", () => {
    const almacen = almacenDeMentira();
    const base = guardar(sortear(conLista(), { premios: [2, 3] }), almacen);
    const otra = guardar(noEsta(base, 0) as EventoV3, almacen);
    expect(guardarYa(base, almacen)).toEqual({ ok: false, motivo: "otra-pestana", guardado: otra });
    expect(releerEvento(base, almacen)).toEqual(otra);
  });

  it("dice que no pudo si no hay lugar o no hay almacén", () => {
    expect(guardarYa(conLista(), almacenDeMentira(true))).toEqual({ ok: false, motivo: "sin-lugar" });
    expect(guardarYa(conLista(), null)).toEqual({ ok: false, motivo: "sin-lugar" });
    expect(loGuardado(ACA, AHORA, null)).toEqual(NADA);
  });

  it("no escribe lo que después no podría leer, y deja lo que estaba", () => {
    const almacen = almacenDeMentira();
    const e = guardar(sortear(conLista(), { premios: [2, 3] }), almacen);
    const malos: EventoV3[] = [
      seCerro(e, [99], { hash: "c" }),
      conPedido(e, { tipo: "cerrar", tanda: 1, horaLimite: 0, ausencias: [99] }),
      conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: { ...planear(e, { premios: [1] }), ausencias: [3] } }),
      conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: { ...planear(e, { premios: [1] }), suplentes: Number.NaN } }),
    ];
    for (const malo of malos) expect(guardarYa(malo, almacen)).toEqual({ ok: false, motivo: "incoherente" });
    expect(releerEvento(e, almacen)).toEqual(e);
    // Un cierre con la ausencia que sí corresponde se guarda.
    expect(guardarYa(conPedido(e, { tipo: "cerrar", tanda: 1, horaLimite: 0, ausencias: [0] }), almacen).ok).toBe(true);
  });

  it("no pisa ni borra lo que no entiende, y lo entrega entero", () => {
    const almacen = almacenDeMentira();
    const e = conLista();
    const clave = claveGuardada(e);
    const tarde = AHORA + 9 * VIDA_DEL_EVENTO_MS;
    for (const texto of ["{", JSON.stringify({ ...e, v: 2 }), "null"]) {
      almacen.setItem(clave, texto);
      expect(loGuardado(ACA, tarde, almacen)).toEqual({ ...NADA, ilegibles: [{ clave, texto }] });
      expect(limpiarVencidos(ACA, { deLaRed: tarde, delAparato: tarde }, almacen)).toBe(0);
      expect(guardarYa(e, almacen)).toEqual({ ok: false, motivo: "no-se-entiende" });
      expect(almacen.getItem(clave)).toBe(texto);
    }
    borrarGuardado(clave, almacen);
    expect(loGuardado(ACA, tarde, almacen)).toEqual(NADA);
  });

  it("borrar por clave no toca nada que no sea de un evento", () => {
    const almacen = almacenDeMentira();
    almacen.setItem("tinkazo.otra-cosa", "x");
    borrarGuardado("tinkazo.otra-cosa", almacen);
    expect(almacen.getItem("tinkazo.otra-cosa")).toBe("x");
  });

  it("conserva un campo que no conoce", () => {
    const almacen = almacenDeMentira();
    const base = sortear(conLista(), { premios: [2] });
    const conMas = { ...base, nuevo: 7, tandas: base.tandas.map((t) => ({ ...t, otro: "x" })) };
    guardar(guardar(conMas, almacen), almacen);
    expect(releerEvento(base, almacen)).toMatchObject({ nuevo: 7, revision: 2, tandas: [{ otro: "x" }] });
  });

  it("usa el almacén del navegador, y si no deja leerlo sigue sin él", () => {
    const almacen = almacenDeMentira();
    vi.stubGlobal("localStorage", almacen);
    expect(almacenDelNavegador()).toBe(almacen);
    vi.unstubAllGlobals();
    const roto: Almacen = { ...almacenDeMentira(), length: 1, key: () => claveGuardada(conLista()), getItem: () => { throw new Error("no deja"); } };
    expect(releerEvento(conLista(), roto)).toBeNull();
    expect(loGuardado(ACA, AHORA, roto)).toEqual(NADA);
  });
});

describe("dos pestañas que guardan a la vez", () => {
  /** Turnos como los del navegador: el que pide una clave espera a los que la pidieron antes. */
  const turnosDeMentira = (): { request: <T>(clave: string, f: () => T | Promise<T>) => Promise<T> } => {
    const filas = new Map<string, Promise<unknown>>();
    return {
      request: (clave, f) => {
        const mio = (filas.get(clave) ?? Promise.resolve()).then(f);
        filas.set(clave, mio);
        return mio;
      },
    };
  };

  it("la segunda espera a la primera y se entera de lo que guardó", async () => {
    const locks = turnosDeMentira();
    vi.stubGlobal("navigator", { locks });
    try {
      const almacen = almacenDeMentira();
      const base = guardar(sortear(conLista(), { premios: [2, 3] }), almacen);
      // La otra pestaña ya leyó la revisión y todavía no escribió.
      let escribir = (): void => undefined;
      const otra = locks.request(claveGuardada(base), async () => {
        await new Promise<void>((listo) => (escribir = listo));
        return guardar(noEsta(base, 0) as EventoV3, almacen);
      });
      const mia = guardarEvento(base, almacen);
      await Promise.resolve();
      escribir();
      expect(await mia).toEqual({ ok: false, motivo: "otra-pestana", guardado: await otra });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("guarda igual si el navegador no tiene turnos o no los da", async () => {
    try {
      for (const navegador of [{}, { locks: { request: () => Promise.reject(new Error("no deja")) } }]) {
        vi.stubGlobal("navigator", navegador);
        const almacen = almacenDeMentira();
        const e = conLista();
        expect(await guardarEvento(e, almacen)).toEqual({ ok: true, evento: { ...e, revision: 1 } });
        expect(releerEvento(e, almacen)?.revision).toBe(1);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("cuánto dura", () => {
  const RONDA_MS = Number(roundTimeOf(33_000_001n)) * 1000;
  const sellado = (creado: number): EventoV3 => {
    const e = conLista();
    return { ...sellar(e, planear(e, { premios: [1] })), creado };
  };

  it("siete días desde que se armó, o desde lo último que pasó en la red", () => {
    expect(venceEl(conLista())).toBe(AHORA + VIDA_DEL_EVENTO_MS);
    // Con algo en la red no cuenta cuándo se armó, que es del reloj del aparato.
    for (const creado of [0, AHORA * 2]) expect(venceEl(sellado(creado))).toBe(RONDA_MS + VIDA_DEL_EVENTO_MS);
    // Abierto y todavía sin ninguna tanda: la hora de la apertura.
    const abierto: EventoV3 = { ...conLista(), creado: 0, apertura: { hash: "h", hora: AHORA / 1000, terminaA: 0 } };
    expect(venceEl(abierto)).toBe(AHORA + VIDA_DEL_EVENTO_MS);
    const mandando = conPedido({ ...conLista(), creado: 0 }, { tipo: "abrir", tanda: 1, horaLimite: AHORA / 1000, plan: planear(conLista(), { premios: [1] }) });
    expect(venceEl(mandando)).toBe(AHORA + VIDA_DEL_EVENTO_MS);
  });

  it("leer no borra nunca, diga lo que diga el reloj", () => {
    const almacen = almacenDeMentira();
    const e = guardar(sellado(0), almacen);
    const antes = new Map(almacen.datos);
    expect(loGuardado(ACA, RONDA_MS + 400 * VIDA_DEL_EVENTO_MS, almacen)).toEqual({ ...NADA, vencidos: [e] });
    expect(almacen.datos).toEqual(antes);
    // Con el reloj bien puesto, sigue ahí.
    expect(loGuardado(ACA, RONDA_MS, almacen).vigente).toEqual(e);
  });

  it("se limpia aparte, y solo si venció para la red y para el aparato", () => {
    const almacen = almacenDeMentira();
    const e = guardar(sellado(0), almacen);
    const justo = venceEl(e);
    const limpiar = (deLaRed: number, delAparato: number): number => limpiarVencidos(ACA, { deLaRed, delAparato }, almacen);
    expect([limpiar(justo, justo), limpiar(justo, justo * 2), limpiar(justo * 2, justo)]).toEqual([0, 0, 0]);
    expect(releerEvento(e, almacen)).toEqual(e);
    expect(limpiar(justo + 1, justo + 1)).toBe(1);
    expect(almacen.datos.size).toBe(0);
    expect(limpiarVencidos(ACA, { deLaRed: justo * 2, delAparato: justo * 2 }, null)).toBe(0);
  });
});

describe("lo que no es un evento", () => {
  type Suelto = Record<string, unknown>;
  const cambiado = (cambio: (e: Suelto & { tandas: Suelto[]; lista: Suelto[]; pedido: Suelto }) => void): unknown => {
    const e = JSON.parse(JSON.stringify(enCurso()));
    cambio(e);
    return e;
  };
  it("el de la prueba sí lo es", () => expect(esEvento(cambiado(() => undefined))).toBe(true));
  it.each<[string, Parameters<typeof cambiado>[0]]>([
    ["sin secreto", (e) => delete e.secreto],
    ["una clave corta", (e) => (e.clave = "ab")],
    ["un nombre repetido", (e) => ((e.lista[1] as Suelto).nombre = "Beto")],
    ["una línea menos", (e) => e.lista.pop()],
    ["una línea de una tanda que no existe", (e) => ((e.lista[6] as Suelto).tanda = 2)],
    ["un retiro fuera de la lista", (e) => (e.retiros = [7])],
    ["una tanda salteada", (e) => ((e.tandas[0] as Suelto).tanda = 2)],
    ["una elegida de más", (e) => ((e.tandas[0] as Suelto).elegidas = [0, 1])],
    ["una elegida fuera de la lista", (e) => ((e.tandas[0] as Suelto).elegidas = [0, 1, 2, 3, 4, 99])],
    ["una ausencia que no puede ser", (e) => ((e.tandas[0] as Suelto).noEstaban = [5])],
    ["una ronda que no es un número", (e) => ((e.tandas[0] as Suelto).ronda = "33.5")],
    ["un premio mostrado que no está", (e) => ((e.tandas[0] as Suelto).mostrados = [2])],
    ["otras líneas elegidas que las de su semilla", (e) => ((e.tandas[0] as Suelto).elegidas = [...((e.tandas[0] as Suelto).elegidas as number[])].reverse())],
    ["otra semilla", (e) => ((e.tandas[0] as Suelto).semilla = "ab".repeat(32))],
    ["elegidas sin semilla", (e) => delete (e.tandas[0] as Suelto).semilla],
    ["una firma que no da su semilla", (e) => ((e.tandas[0] as Suelto).firma = "ab".repeat(48))],
    ["un pedido con una ausencia que no puede ser", (e) => ((e.pedido.plan as Suelto).ausencias = [5])],
    ["un pedido sin plan", (e) => delete e.pedido.plan],
    ["un pedido de otra tanda", (e) => (e.pedido.tanda = 3)],
    ["tandas sin apertura", (e) => (e.apertura = null)],
    ["dos premios con el mismo número", (e) => (e.programa = [{ numero: 1, texto: "a" }, { numero: 1, texto: "b" }])],
  ])("%s", (_que, cambio) => expect(esEvento(cambiado(cambio))).toBe(false));
  it("con la firma de verdad de su semilla, sí", () => {
    const { signature, randomness } = vectores.beacons[0] as { signature: string; randomness: string };
    const e = conLista();
    expect(bytesToHex(randomnessOf(signature))).toBe(randomness);
    expect(esEvento(salioElNumero(sellar(e, planear(e, { premios: [2, 3] })), 1, randomness, signature))).toBe(true);
  });
  it("ni nada que no sea un objeto", () => {
    for (const x of [null, undefined, 3, "e", [], {}]) expect(esEvento(x)).toBe(false);
  });
});
