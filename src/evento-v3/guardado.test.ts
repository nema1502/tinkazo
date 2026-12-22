import { describe, expect, it, vi } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { randomnessOf } from "../protocol/quicknet";
import { roundTimeOf } from "../protocol/v3";
import { AHORA, CONTRATO, CUENTA, almacenDeMentira, eventoDePrueba, planear, sellar, sortear } from "./ayuda-de-pruebas";
import { VERSION_DEL_EVENTO, conPedido, leerCuadro, noEsta, salioElNumero, seCerro, seLeyoLaApertura, type Apertura, type EventoV3, type PedidoEnCurso } from "./estado";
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
import { planDelCierre } from "./plan";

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
const NADA: LoGuardado = { vigente: null, eventos: [], vencidos: [], deOtroContrato: [], ilegibles: [], completo: true };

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

  it("dos eventos no se pisan, y el vigente es el más nuevo sin cerrar", async () => {
    const almacen = almacenDeMentira();
    const viejo = guardar(conLista(), almacen);
    const nuevo = guardar({ ...conLista(), creado: AHORA + 5 }, almacen);
    expect(loGuardado(ACA, AHORA, almacen).eventos).toEqual([nuevo, viejo]);
    guardar(seCerro(nuevo, [], { hash: "c" }), almacen);
    expect(loGuardado(ACA, AHORA, almacen).vigente).toEqual(viejo);
    await borrarGuardado(claveGuardada(viejo), almacen);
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
    expect(loGuardado(ACA, AHORA, null)).toEqual({ ...NADA, completo: false });
  });

  it("una pestaña vieja no trae de vuelta lo que otra borró", async () => {
    const almacen = almacenDeMentira();
    const mia = guardar(guardar(conLista(), almacen), almacen);
    await borrarGuardado(claveGuardada(mia), almacen);
    expect(guardarYa(mia, almacen)).toEqual({ ok: false, motivo: "borrado" });
    expect(await guardarEvento(mia, almacen)).toEqual({ ok: false, motivo: "borrado" });
    expect(almacen.datos.size).toBe(0);
    // Si la persona lo quiere seguir, se guarda como uno nuevo.
    expect(guardar({ ...mia, revision: 0 }, almacen)).toEqual({ ...mia, revision: 1 });
  });

  it("no escribe lo que después no podría leer, y deja lo que estaba", () => {
    const almacen = almacenDeMentira();
    const e = guardar(sortear(conLista(), { premios: [2, 3] }), almacen);
    const malos: EventoV3[] = [
      seCerro(e, [99], { hash: "c" }),
      conPedido(e, { tipo: "cerrar", tanda: 1, horaLimite: 0, ausencias: [99] }),
      conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: { ...planear(e, { premios: [1] }), ausencias: [3] } }),
      conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: { ...planear(e, { premios: [1] }), suplentes: Number.NaN } }),
      // Un plan que no es de esta lista: el sello entraría, y después la tanda no se podría anotar.
      conPedido(e, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: { ...planear(e, { premios: [1] }), cantidad: 8 } }),
      // Uno armado antes de tocar No está: no lleva esa ausencia.
      conPedido(noEsta(e, 0) as EventoV3, { tipo: "sellar", tanda: 2, horaLimite: 0, plan: planear(e, { premios: [1] }) }),
    ];
    for (const malo of malos) expect(guardarYa(malo, almacen)).toEqual({ ok: false, motivo: "incoherente" });
    expect(releerEvento(e, almacen)).toEqual(e);
    // Un cierre con la ausencia que sí corresponde se guarda.
    expect(guardarYa(conPedido(e, { tipo: "cerrar", tanda: 1, horaLimite: 0, ausencias: [0] }), almacen).ok).toBe(true);
  });

  it("no pisa ni borra lo que no entiende, y lo entrega entero", async () => {
    const almacen = almacenDeMentira();
    const e = conLista();
    const clave = claveGuardada(e);
    const tarde = AHORA + 9 * VIDA_DEL_EVENTO_MS;
    const casos = [
      ["{", "no-se-entiende"],
      ["null", "no-se-entiende"],
      [JSON.stringify({ ...e, v: "2" }), "no-se-entiende"],
      [JSON.stringify({ ...e, secreto: "ab" }), "no-se-entiende"],
      [JSON.stringify({ ...e, v: VERSION_DEL_EVENTO + 1 }), "mas-nuevo"],
    ] as const;
    for (const [texto, motivo] of casos) {
      almacen.setItem(clave, texto);
      expect(loGuardado(ACA, tarde, almacen)).toEqual({ ...NADA, ilegibles: [{ clave, motivo, texto }] });
      expect(await limpiarVencidos(ACA, { deLaRed: tarde, delAparato: tarde }, almacen)).toBe(0);
      expect(guardarYa(e, almacen)).toEqual({ ok: false, motivo: "no-se-entiende" });
      expect(almacen.getItem(clave)).toBe(texto);
    }
    await borrarGuardado(clave, almacen);
    expect(loGuardado(ACA, tarde, almacen)).toEqual(NADA);
  });

  it("uno de la versión 1 no se sigue, porque elegía con otra regla: se entrega aparte, dice que es más viejo y no se pierde", async () => {
    const almacen = almacenDeMentira();
    const e = sortear(conLista(), { premios: [2, 3] });
    const clave = claveGuardada(e);
    const texto = JSON.stringify({ ...e, v: 1, revision: 4 });
    almacen.setItem(clave, texto);
    // Uno nuevo de la misma cuenta se guarda al lado, y el viejo sigue ahí aunque pase el tiempo.
    const nuevo = guardar(conLista(), almacen);
    const tarde = AHORA + 9 * VIDA_DEL_EVENTO_MS;
    expect(loGuardado(ACA, AHORA, almacen)).toEqual({ ...NADA, vigente: nuevo, eventos: [nuevo], ilegibles: [{ clave, motivo: "mas-viejo", texto }] });
    expect(releerEvento(e, almacen)).toBeNull();
    expect(guardarYa(e, almacen)).toEqual({ ok: false, motivo: "no-se-entiende" });
    expect(await limpiarVencidos(ACA, { deLaRed: tarde, delAparato: tarde }, almacen)).toBe(0);
    expect(almacen.getItem(clave)).toBe(texto);
    // Lo borra solo la persona.
    await borrarGuardado(clave, almacen);
    expect(loGuardado(ACA, AHORA, almacen).ilegibles).toEqual([]);
  });

  it("borrar por clave no toca nada que no sea de un evento", async () => {
    const almacen = almacenDeMentira();
    almacen.setItem("tinkazo.otra-cosa", "x");
    await borrarGuardado("tinkazo.otra-cosa", almacen);
    expect(almacen.getItem("tinkazo.otra-cosa")).toBe("x");
  });

  it("sin la hora de la apertura, o con ella dañada, el evento no se pierde: la hora se lee de nuevo de la red", () => {
    const almacen = almacenDeMentira();
    const { sala: _sala, abiertoA: _hora, ...apertura } = enCurso().apertura as Apertura;
    const e = { ...sortear(conLista(), { premios: [2, 3] }), apertura };
    const clave = claveGuardada(e);
    const nada = guardar(e, almacen);
    expect(releerEvento(e, almacen)).toEqual(nada);
    // Uno más que el mayor número de 64 bits, uno con decimales, uno que no es texto.
    for (const danado of ["18446744073709551616", "99999999999999999999", "1797811200.5", 1_797_811_200, null]) {
      const texto = JSON.stringify({ ...nada, apertura: { ...apertura, sala: danado, abiertoA: danado } });
      almacen.setItem(clave, texto);
      const leido = releerEvento(e, almacen) as EventoV3;
      expect(leido, String(danado)).toEqual(nada);
      expect(planDelCierre(leido)).toEqual({ ok: false, freno: "falta-la-hora" });
      // Leer no toca lo guardado. Recién al guardar de nuevo queda arreglado.
      expect(almacen.getItem(clave)).toBe(texto);
      guardar(seLeyoLaApertura(leido, { sala: 100_001n, abiertoA: 1_797_811_205n }), almacen);
      expect(releerEvento(e, almacen)?.apertura).toEqual({ ...apertura, sala: "100001", abiertoA: "1797811205" });
    }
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
    // Y avisa que puede haber algo que no se vio.
    expect(loGuardado(ACA, AHORA, roto)).toEqual({ ...NADA, completo: false });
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

  it("borrar y limpiar también esperan su turno, y limpiar vuelve a mirar", async () => {
    const locks = turnosDeMentira();
    vi.stubGlobal("navigator", { locks });
    try {
      const almacen = almacenDeMentira();
      const sellado = sellar(conLista(), planear(conLista(), { premios: [2] }));
      for (const borrar of [
        (e: EventoV3) => borrarGuardado(claveGuardada(e), almacen),
        (e: EventoV3) => limpiarVencidos(ACA, { deLaRed: venceEl(e) + 1, delAparato: venceEl(e) + 1 }, almacen),
      ]) {
        const e = guardar({ ...sellado, clave: "ab".repeat(32) }, almacen);
        // La otra pestaña está guardando: tiene el turno y todavía no terminó.
        let soltar = (): void => undefined;
        const otra = locks.request(claveGuardada(e), () => new Promise<void>((listo) => (soltar = listo)));
        const borrado = borrar(e);
        await new Promise((listo) => setTimeout(listo, 0));
        expect(releerEvento(e, almacen)).toEqual(e);
        // Mientras tanto se mandó algo: ya no venció, y limpiar no lo borra.
        const conAlgo = guardar(conPedido(e, { tipo: "grabar", tanda: 1, horaLimite: venceEl(e) / 1000 }), almacen);
        soltar();
        await otra;
        const cuantos = await borrado;
        expect(releerEvento(e, almacen)).toEqual(cuantos === undefined ? null : conAlgo);
        expect(cuantos ?? 0).toBe(0);
      }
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
        await borrarGuardado(claveGuardada(e), almacen);
        expect(almacen.datos.size).toBe(0);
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

  it("se limpia aparte, y solo si venció para la red y para el aparato", async () => {
    const almacen = almacenDeMentira();
    const e = guardar(sellado(0), almacen);
    const justo = venceEl(e);
    const limpiar = (deLaRed: number, delAparato: number): Promise<number> => limpiarVencidos(ACA, { deLaRed, delAparato }, almacen);
    expect([await limpiar(justo, justo), await limpiar(justo, justo * 2), await limpiar(justo * 2, justo)]).toEqual([0, 0, 0]);
    expect(releerEvento(e, almacen)).toEqual(e);
    expect(await limpiar(justo + 1, justo + 1)).toBe(1);
    expect(almacen.datos.size).toBe(0);
    expect(await limpiarVencidos(ACA, { deLaRed: justo * 2, delAparato: justo * 2 }, null)).toBe(0);
  });

  it("uno que nunca tuvo una hora de la red no se limpia: solo se sabe lo que dijo el reloj del aparato", async () => {
    const almacen = almacenDeMentira();
    const armado = conLista();
    const abriendo = conPedido(conLista(), { tipo: "abrir", tanda: 1, horaLimite: 240, terminaA: 43_200, plan: planear(conLista(), { premios: [1] }) });
    // Se armaron con el reloj en 1970, y ahora está bien.
    for (const e of [armado, abriendo]) guardar({ ...e, creado: 0 }, almacen);
    expect(await limpiarVencidos(ACA, { deLaRed: AHORA, delAparato: AHORA }, almacen)).toBe(0);
    // Se entregan como vencidos, y los borra la persona.
    const { vencidos } = loGuardado(ACA, AHORA, almacen);
    expect(vencidos).toHaveLength(2);
    for (const e of vencidos) await borrarGuardado(claveGuardada(e), almacen);
    expect(almacen.datos.size).toBe(0);
  });
});

describe("lo que no es un evento", () => {
  type Suelto = Record<string, unknown>;
  const cambiado = (cambio: (e: Suelto & { tandas: Suelto[]; lista: Suelto[]; pedido: Suelto }) => void): unknown => {
    const e = JSON.parse(JSON.stringify(enCurso()));
    cambio(e);
    return e;
  };
  it("el de la prueba sí lo es, también con el mayor número de 64 bits", () => {
    expect(esEvento(cambiado(() => undefined))).toBe(true);
    expect(esEvento(cambiado((e) => ((e.apertura as Suelto).sala = "18446744073709551615")))).toBe(true);
  });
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
    ["un sello de una apertura", (e) => Object.assign(e.pedido, { tipo: "abrir", terminaA: 900 })],
    ["un pedido con un plazo en cero", (e) => (e.pedido.terminaA = 0)],
    ["un pedido con el plan de otra lista", (e) => ((e.pedido.plan as Suelto).cantidad = 9)],
    ["un pedido que suma a quien ya está", (e) => ((e.pedido.plan as Suelto).suman = ["Beto"])],
    ["un pedido con un sello vacío", (e) => ((e.pedido.plan as Suelto).sello = {})],
    ["una apertura sin plazo", (e) => ((e.apertura as Suelto).terminaA = 0)],
    ["una hora de la apertura que no es un número entero", (e) => ((e.apertura as Suelto).abiertoA = "1797811200.5")],
    ["una hora de la apertura que no entra en 64 bits", (e) => ((e.apertura as Suelto).abiertoA = "18446744073709551616")],
    ["una ronda que no entra en 64 bits", (e) => ((e.tandas[0] as Suelto).ronda = "18446744073709551616")],
    ["tandas sin apertura", (e) => (e.apertura = null)],
    ["un premio con un número que no entra en su etiqueta", (e) => (e.programa = [{ numero: 1_000_000, texto: "Bici" }])],
    ["dos premios con el mismo número", (e) => (e.programa = [{ numero: 1, texto: "a" }, { numero: 1, texto: "b" }])],
  ])("%s", (_que, cambio) => expect(esEvento(cambiado(cambio))).toBe(false));
  it("una apertura lleva su plazo, y sin abrir no se manda otra cosa", () => {
    const e = conLista();
    const plan = planear(e, { premios: [1] });
    const con = (pedido: PedidoEnCurso): boolean => esEvento(conPedido(e, pedido));
    expect(con({ tipo: "abrir", tanda: 1, horaLimite: 0, terminaA: 900, plan })).toBe(true);
    expect(con({ tipo: "abrir", tanda: 1, horaLimite: 0, plan })).toBe(false);
    expect(con({ tipo: "sellar", tanda: 1, horaLimite: 0, plan })).toBe(false);
    expect(con({ tipo: "cerrar", tanda: 0, horaLimite: 0 })).toBe(false);
  });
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
