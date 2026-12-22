import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { EventV3, FLAG_EVERYONE_ROUNDS, participationProblems, programHash, roundTimeOf } from "../protocol/v3";
import { AHORA, eventoDePrueba, huellaDeMentira, planear, sellar, sortear } from "./ayuda-de-pruebas";
import { conPedido, leerCuadro, noEsta, salioElNumero, seCerro, seLeyoLaApertura, tandaSellada, type Apertura, type EventoV3 } from "./estado";
import { dentroDelPlazo, planDeApertura, planDeEsteEvento, planDeLaTanda, planDelCierre, textoQueEntra, type PedidoDeTanda, type PlanDeLaTanda } from "./plan";

const personas = (n: number, desde = 1): string[] => Array.from({ length: n }, (_, i) => `Persona ${desde + i}`);
const conLista = (premios: string[], nombres: string[], otraVuelta = false): EventoV3 => leerCuadro(eventoDePrueba(premios, otraVuelta), nombres.join("\n")).evento;
const pide = (premios: number[], mas: Partial<PedidoDeTanda> = {}): PedidoDeTanda => ({ premios, huellaDeLosQueLlegan: huellaDeMentira, ...mas });
const frenoDe = (e: EventoV3, p: PedidoDeTanda): string | null => {
  const r = planDeLaTanda(e, p);
  return r.ok ? null : r.freno;
};

describe("el plan de una tanda", () => {
  it("la primera lleva la lista entera", () => {
    const e = conLista(["Bici", "Taza"], personas(43));
    const plan = planear(e, { premios: [2], texto: "Noche de prueba" });
    expect(plan).toMatchObject({ tanda: 1, premios: [2], etiquetas: ["2. Taza"], suplentes: 1, entran: { lineas: 43, personas: 43 }, retiran: [], ausencias: [], afuera: [] });
    expect(plan.sello).toMatchObject({ addCount: 43, addHash: plan.huella, retire: [], absent: [], prizes: 1, alternates: 1, pool: "remaining", when: { now: 30 }, meta: "Noche de prueba" });
    expect(plan.sello.program).toBe(bytesToHex(programHash(["2. Taza"])));
  });

  it("los premios van siempre del mayor al menor", () => {
    expect(planear(conLista(["Bici", "Taza", "Vaso"], personas(9)), { premios: [3, 1, 2] }).etiquetas).toEqual(["1. Bici", "2. Taza", "3. Vaso"]);
  });

  it("la siguiente suma a quienes llegaron, retira a quien se fue y declara la ausencia", () => {
    let e = sortear(conLista(["Bici", "Taza"], personas(10)), { premios: [2] }, (x) => x.join() === "1,4");
    e = noEsta(e, 0) as EventoV3;
    e = leerCuadro(e, [...personas(10).filter((n) => n !== "Persona 8"), "Zoe"].join("\n")).evento;
    const plan = planear(e, { premios: [1] });
    expect(plan).toMatchObject({ suman: ["Zoe"], retiran: [{ linea: 7, nombre: "Persona 8", motivo: "se-borro" }], ausencias: [0], cantidad: 11, afuera: [1, 4, 7], entran: { lineas: 8, personas: 8 } });
    expect(plan.sello).toMatchObject({ addCount: 1, retire: [7], absent: [0] });
  });

  it("si gana una participación, las otras de esa persona se retiran, y de ella no entra ninguna nueva", () => {
    let e = conLista(["Bici", "Taza"], ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora", "Luz"]);
    expect(planear(e, { premios: [2] }).entran).toEqual({ lineas: 6, personas: 4 });
    e = sortear(e, { premios: [2] }, (x) => x[0] === 1);
    const plan = planear(e, { premios: [1] });
    expect(plan.retiran.map((r) => [r.linea, r.motivo])).toEqual([[0, "gano-con-otra"], [2, "gano-con-otra"]]);
    expect(plan.entran).toEqual({ lineas: 3, personas: 3 });
  });

  it("si no estaba, sus otras participaciones se retiran con ese motivo, y no porque ganó", () => {
    const e = sortear(conLista(["Bici", "Taza"], ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora", "Luz"]), { premios: [2], suplentes: 1 }, (x) => x.join() === "1,3");
    const plan = planear(noEsta(e, 0) as EventoV3, { premios: [1] });
    expect(plan.retiran.map((r) => [r.linea, r.motivo])).toEqual([[0, "no-estaba"], [2, "no-estaba"]]);
    expect(plan).toMatchObject({ ausencias: [0], entran: { lineas: 2, personas: 2 } });
  });

  it("quien ganó con su nombre solo no vuelve con participaciones, y se avisa", () => {
    const e = sortear(conLista(["Bici", "Taza"], ["Ana", "Ana (1/2)", "Beto", "Nora", "Luz"]), { premios: [2] }, (x) => x[0] === 0);
    const r = leerCuadro(e, ["Ana (1/2)", "Ana (2/2)", "Beto", "Nora", "Luz"].join("\n"));
    expect(r.yaGanaron).toEqual(["Ana"]);
    expect(planear(r.evento, { premios: [1] })).toMatchObject({ suman: [], retiran: [{ linea: 1, nombre: "Ana (1/2)", motivo: "gano-con-otra" }], entran: { lineas: 3, personas: 3 } });
  });

  it("un número que no lo es no llega al sello", () => {
    const e = conLista(["Bici", "Taza", "Vaso"], personas(9));
    for (const raro of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const plan = planear(e, { premios: [2, 3], suplentes: raro, margen: raro });
      expect(plan).toMatchObject({ suplentes: 2, sello: { alternates: 2, when: { now: 30 } } });
      expect(JSON.parse(JSON.stringify(plan))).toEqual(plan);
    }
    expect(planear(e, { premios: [2, 3], suplentes: 1.9, margen: 45 })).toMatchObject({ suplentes: 1, sello: { when: { now: 45 } } });
    expect(planear(e, { premios: [2, 3], suplentes: -4, margen: 5 })).toMatchObject({ suplentes: 0, sello: { when: { now: 30 } } });
  });

  it("otra vuelta con todos: vuelven quienes ganaron, y no quienes se retiraron", () => {
    let e = sortear(conLista(["Bici", "Taza", "Vaso"], personas(8), true), { premios: [3], suplentes: 0 }, (x) => x[0] === 5);
    e = leerCuadro(e, personas(8).filter((n) => n !== "Persona 1").join("\n")).evento;
    e = sortear(e, { premios: [2], suplentes: 0 });
    const plan = planear(e, { premios: [1], conTodos: true });
    expect(plan.afuera).toEqual([0]);
    expect(plan.sello.pool).toBe("everyone");
  });

  it("en otra vuelta con todos vuelve también quien no estaba, con la línea que salió, y nadie queda afuera para siempre por eso", () => {
    // Ana gana el vaso con una de sus tres. En la vuelta con todos le toca la bici, y ya se fue.
    let e = sortear(conLista(["Bici", "Taza", "Vaso"], ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora", "Luz"], true), { premios: [3], suplentes: 0 }, (x) => x[0] === 1);
    e = noEsta(sortear(e, { premios: [1], conTodos: true }, (x) => x[0] === 1), 0) as EventoV3;
    const deNuevo = planear(e, { premios: [1], conTodos: true });
    expect(deNuevo).toMatchObject({ etiquetas: ["1. Bici"], suplentes: 0, ausencias: [0], retiran: [], afuera: [0, 2], entran: { lineas: 4, personas: 4 } });
    // Y sigue entrando después: un retiro no se deshace nunca, y la página lo mostraría como la palabra de quien organiza.
    const despues = sortear(e, { premios: [1], conTodos: true }, (x) => x[0] !== 1);
    expect(planear(despues, { premios: [2], conTodos: true })).toMatchObject({ retiran: [], afuera: [0, 2] });
    // En una tanda normal sigue afuera, como todos los que ya salieron.
    expect(planear(e, { premios: [1] })).toMatchObject({ retiran: [], afuera: [0, 1, 2] });
  });

  it("a quien le tocaron dos en la misma tanda sí estaba: por el que dejó puede volver a salir en la vuelta con todos", () => {
    const e = sortear(conLista(["Bici", "Taza"], ["Ana (1/2)", "Ana (2/2)", "Beto", "Nora"], true), { premios: [1, 2], suplentes: 0 }, (x) => x.join() === "0,1");
    expect(planear(e, { premios: [2], conTodos: true })).toMatchObject({ ausencias: [1], retiran: [], afuera: [], entran: { lineas: 4, personas: 3 } });
  });

  it("quien ganó y después se fue se retira solo si puede haber otra vuelta con todos", () => {
    for (const otraVuelta of [false, true]) {
      const e = conLista(["Bici", "Taza"], personas(8), otraVuelta);
      const sellado = sellar(e, planear(e, { premios: [2], suplentes: 0 }));
      // Se borra mientras todavía no salió el número, y sale.
      const borrada = leerCuadro(sellado, personas(8).slice(1).join("\n")).evento;
      const semilla = Array.from({ length: 200 }, (_, i) => i.toString(16).padStart(64, "0")).find((s) => salioElNumero(borrada, 1, s).tandas[0]?.elegidas?.[0] === 0) as string;
      const plan = planear(salioElNumero(borrada, 1, semilla), { premios: [1] });
      expect(plan.sello.retire).toEqual(otraVuelta ? [0] : []);
      expect(plan.afuera).toEqual([0]);
    }
  });

  it("el texto que no entra se corta sin partir una letra", () => {
    expect(textoQueEntra("ñ".repeat(81))).toBe("ñ".repeat(80));
    expect(textoQueEntra(`${"a".repeat(158)}🎉`)).toBe("a".repeat(158));
    expect(textoQueEntra("Feria")).toBe("Feria");
  });

  it("no cambia el evento", () => {
    const e = conLista(["Bici"], personas(5));
    const antes = structuredClone(e);
    planear(e, { premios: [1] });
    expect(e).toEqual(antes);
  });
});

describe("el plan que lleva un pedido es de este evento", () => {
  let e = noEsta(sortear(conLista(["Bici", "Taza"], personas(10), true), { premios: [2] }, (x) => x.join() === "1,4"), 0) as EventoV3;
  e = leerCuadro(e, [...personas(10).filter((n) => n !== "Persona 8"), "Zoe"].join("\n")).evento;
  const plan = planear(e, { premios: [1] });
  const conSello = (cambio: Partial<PlanDeLaTanda["sello"]>): PlanDeLaTanda => ({ ...plan, sello: { ...plan.sello, ...cambio } });

  it("el que salió de él sí, también si después cambió el cuadro", () => {
    expect(planDeEsteEvento(e, plan)).toBe(true);
    expect(planDeEsteEvento(leerCuadro(e, "Hugo").evento, plan)).toBe(true);
    expect(planDeEsteEvento(e, planear(e, { premios: [1], conTodos: true }))).toBe(true);
  });

  it.each<[string, PlanDeLaTanda]>([
    ["otra tanda", { ...plan, tanda: 3 }],
    ["una cantidad que no es la de la lista", { ...plan, cantidad: 12, entran: { lineas: 9, personas: 9 } }],
    ["otra huella", { ...plan, huella: "ab".repeat(32) }],
    ["alguien que ya está en la lista", { ...plan, suman: ["Persona 3"] }],
    ["otra persona que se suma", { ...plan, suman: ["Zoe", "Hugo"] }],
    ["un retiro fuera de la lista", { ...plan, retiran: [{ linea: 40, nombre: "Persona 8", motivo: "se-borro" }] }],
    ["un retiro con otro nombre", { ...plan, retiran: [{ linea: 7, nombre: "Persona 9", motivo: "se-borro" }] }],
    ["un retiro repetido", { ...plan, retiran: [...plan.retiran, ...plan.retiran], sello: { ...plan.sello, retire: [7, 7] } }],
    ["quien ya ganó, adentro", { ...plan, afuera: [7], entran: { lineas: 10, personas: 10 } }],
    ["sin la ausencia que se tocó", { ...plan, ausencias: [], sello: { ...plan.sello, absent: [] } }],
    ["otra cuenta de quienes entran", { ...plan, entran: { lineas: 9, personas: 8 } }],
    ["ningún premio", { ...plan, premios: [], etiquetas: [], sello: { ...plan.sello, prizes: 0, program: bytesToHex(programHash([])) } }],
    ["un sello que suma otra cantidad", conSello({ addCount: 2 })],
    ["un sello con otra huella", conSello({ addHash: "ab".repeat(32) })],
    ["un sello sin el retiro", conSello({ retire: [] })],
    ["un sello sin la ausencia", conSello({ absent: [] })],
    ["un sello con otros premios", conSello({ prizes: 2 })],
    ["un sello con otros suplentes", conSello({ alternates: plan.suplentes + 1 })],
    ["un sello con todos", conSello({ pool: "everyone" })],
    ["un sello con otro programa", conSello({ program: "ab".repeat(32) })],
  ])("con %s, no", (_que, otro) => expect(planDeEsteEvento(e, otro)).toBe(false));

  it("ni con todos si no se anunció, ni antes de que salga el número", () => {
    const todos = planear(e, { premios: [1], conTodos: true });
    expect(planDeEsteEvento({ ...e, otraVuelta: false }, todos)).toBe(false);
    const sellado = sellar(e, plan);
    expect(planDeEsteEvento(sellado, { ...plan, tanda: 3 })).toBe(false);
  });

  it("si no se suma nadie, el sello no lleva la huella de nadie", () => {
    const solos = planear({ ...e, llegadas: [] }, { premios: [1] });
    expect(planDeEsteEvento(e, solos)).toBe(true);
    expect(planDeEsteEvento(e, { ...solos, sello: { ...solos.sello, addHash: "ab".repeat(32) } })).toBe(false);
  });
});

describe("lo que no deja sellar", () => {
  const e = conLista(["Bici", "Taza", "Vaso"], personas(5));
  it("los premios", () => {
    expect(frenoDe(e, pide([]))).toBe("sin-premios");
    expect(frenoDe(e, pide([9]))).toBe("premio-que-no-esta");
    expect(frenoDe(e, pide([1, 1]))).toBe("premio-que-no-esta");
    expect(frenoDe(sortear(e, { premios: [3] }), pide([3]))).toBe("premio-que-no-va");
    expect(frenoDe(e, pide([1], { conTodos: true }))).toBe("sin-anunciar");
  });
  it("la gente: nunca menos personas que premios, ni una sola", () => {
    expect(frenoDe(conLista(["Bici"], ["Ana"]), pide([1]))).toBe("faltan-personas");
    expect(frenoDe(conLista(["Bici"], ["Ana (1/2)", "Ana (2/2)"]), pide([1]))).toBe("faltan-personas");
    expect(frenoDe(conLista(["Bici", "Taza", "Vaso"], ["Ana (1/2)", "Ana (2/2)", "Beto"]), pide([1, 2, 3]))).toBe("faltan-personas");
    for (const n of [2, 3]) expect(planear(conLista(["Bici", "Taza"], personas(n)), { premios: [2] }).suplentes).toBe(1);
  });
  it("el momento", () => {
    const sellado = sellar(e, planear(e, { premios: [3] }));
    expect(frenoDe(sellado, pide([2]))).toBe("falta-el-numero");
    expect(frenoDe(conPedido(e, { tipo: "abrir", tanda: 1, horaLimite: 1, plan: planear(e, { premios: [3] }) }), pide([2]))).toBe("mandando");
    const salio = salioElNumero(sellado, 1, "44".repeat(32));
    expect(frenoDe(conPedido(salio, { tipo: "grabar", tanda: 1, horaLimite: 0 }), pide([2]))).toBeNull();
    expect(frenoDe(seCerro(salio, [], { hash: "c" }), pide([2]))).toBe("cerrado");
  });
  it("los topes: los suplentes ceden antes que los premios", () => {
    const muchos = personas(1100);
    const e300 = conLista(Array.from({ length: 301 }, (_, i) => `Premio ${i}`), muchos);
    const todos = Array.from({ length: 301 }, (_, i) => i + 1);
    expect(frenoDe(e300, pide(todos))).toBe("demasiados");
    expect(planear(e300, { premios: todos.slice(0, 299), suplentes: 40 }).suplentes).toBe(1);
    const una = sortear(conLista(["Bici", "Taza"], muchos), { premios: [2], suplentes: 0 });
    const quedan = (n: number): EventoV3 => leerCuadro(una, muchos.filter((_, i) => i >= n || una.tandas[0]?.elegidas?.includes(i)).join("\n")).evento;
    const conAfuera = quedan(1022);
    expect(planear(conAfuera, { premios: [1], suplentes: 2 })).toMatchObject({ suplentes: 1024 - 1 - new Set([...conAfuera.retiros, ...(una.tandas[0]?.elegidas ?? [])]).size });
    expect(frenoDe(quedan(1060), pide([1]))).toBe("demasiados");
  });
});

describe("abrir y cerrar", () => {
  it("los valores de la apertura, con otra vuelta solo si se anunció", () => {
    const e = conLista(["Bici"], personas(3));
    expect(planDeApertura(e, 1000.9)).toMatchObject({ key: e.clave, flags: 0, maxBatches: 0, notBefore: 0n, endsAt: 44_200n, tailDays: 7, listLock: null });
    expect(planDeApertura({ ...e, otraVuelta: true }, 1000).flags).toBe(FLAG_EVERYONE_ROUNDS);
  });
  it("el plazo se mira con la hora de la apertura", () => {
    const e = conLista(["Bici"], personas(3));
    expect(dentroDelPlazo(e, 9e9)).toBe(true);
    const abierto = sellar(e, planear(e, { premios: [1] }));
    expect([43_200, 43_201].map((s) => dentroDelPlazo(abierto, AHORA / 1000 + s))).toEqual([true, false]);
  });
  it("el cierre lleva la hora de la apertura, cuántas tandas hubo y las ausencias de la última, si las hay", () => {
    const e = sortear(conLista(["Bici", "Taza"], personas(6)), { premios: [2] });
    const openedAt = BigInt(AHORA / 1000);
    expect(planDelCierre(e)).toEqual({ ok: true, cierre: { openedAt, batches: 1, absent: [] } });
    const falto = noEsta(e, 0) as EventoV3;
    expect(planDelCierre(falto)).toEqual({ ok: true, cierre: { openedAt, batches: 1, absent: [0] } });
    expect(planDelCierre(seCerro(falto, [0], { hash: "c" }))).toEqual({ ok: false, freno: "cerrado" });
    expect(planDelCierre(eventoDePrueba([]))).toEqual({ ok: false, freno: "cerrado" });
  });
  it("sin la hora que dio el contrato no se cierra: se lee de la red, y ninguna otra hora la reemplaza", () => {
    const e = sortear(conLista(["Bici", "Taza"], personas(6)), { premios: [2] });
    const { abiertoA: _hora, ...sinHora } = e.apertura as Apertura;
    const sinLeer: EventoV3 = { ...e, apertura: { ...sinHora, hora: AHORA / 1000 } };
    expect(planDelCierre(sinLeer)).toEqual({ ok: false, freno: "falta-la-hora" });
    // Solo frena el cierre: la noche sigue.
    expect(frenoDe(sinLeer, pide([1]))).toBeNull();
    const leido = seLeyoLaApertura(sinLeer, { abiertoA: 1_797_811_207n });
    expect(planDelCierre(leido)).toEqual({ ok: true, cierre: { openedAt: 1_797_811_207n, batches: 1, absent: [] } });
  });
});

describe("con números de drand de verdad", () => {
  it("dos tandas y el cierre pasan por la referencia del contrato, con la misma gente", () => {
    const rondas = vectores.beacons.filter((b) => [33_375_876, 33_376_978].includes(b.round));
    expect(rondas).toHaveLength(2);
    const horaDelSello = (i: number): bigint => roundTimeOf(BigInt(rondas[i]?.round ?? 0)) - 30n;
    let e = conLista(["Bici", "Taza", "Vaso"], ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", ...personas(12)]);
    const red = new EventV3();
    rondas.forEach((b, i) => {
      const time = horaDelSello(i);
      const plan = planear(e, { premios: i === 0 ? [2, 3] : [1] });
      const cuando = { time, validUntil: time + 240n };
      const r = i === 0 ? red.open({ ...planDeApertura(e, Number(time)), ...cuando, first: plan.sello }) : red.seal({ ...plan.sello, ...cuando, batch: i + 1, by: e.cuenta });
      expect(r).toMatchObject({ ok: true });
      e = tandaSellada(e, plan, { hash: `s${i}`, ronda: red.batches[i]?.round ?? 0n, terminaA: 1, ...("openedAt" in r ? { sala: r.room, abiertoA: r.openedAt } : {}) });
      const grabada = red.draw({ batch: i + 1, time: time + 40n, signature: hexToBytes(b.signature_uncompressed) });
      e = salioElNumero(e, i + 1, b.randomness, b.signature);
      expect(grabada).toMatchObject({ ok: true, selected: e.tandas[i]?.elegidas });
      if (i === 0) e = leerCuadro(noEsta(e, 0) as EventoV3, [...e.lista.map((l) => l.nombre), "Zoe"].join("\n")).evento;
    });
    const cierre = planDelCierre(e);
    expect(cierre.ok && red.close({ ...cierre.cierre, by: e.cuenta, time: horaDelSello(1) + 60n })).toEqual({ ok: true });
    expect(participationProblems(e.lista.map((l) => l.nombre), red)).toEqual([]);
  });
});
