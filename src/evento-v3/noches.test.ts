import { describe, expect, it, vi } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { canonicalList } from "../protocol/canonical";
import { EventV3, participationProblems, programNotices, roundTimeOf, selectEligible } from "../protocol/v3";
import { AHORA, almacenDeMentira, eventoDePrueba, planear } from "./ayuda-de-pruebas";
import {
  afueraDe,
  conPedido,
  leerCuadro,
  loQueDiceLaRed,
  noEsta,
  premiosQueFaltan,
  quienesPueden,
  resultadoDe,
  salioElNumero,
  seCerro,
  seGrabo,
  seMostro,
  tandaSellada,
  ultimaTanda,
  type EventoV3,
} from "./estado";
import { guardarEvento, releerEvento } from "./guardado";
import { posicionDeLinea } from "./lineas";
import { personaDe } from "./personas";
import { HORA_LIMITE_S, planDeApertura, planDeLaTanda, planDelCierre, type PedidoDeTanda, type PlanDeLaTanda } from "./plan";

/**
 * Noches enteras contra la referencia del contrato: cada plan tiene que pasar, contar la misma gente y elegir a los mismos, y el
 * evento se guarda y se vuelve a leer después de cada paso. Los números son inventados: la firma se da por buena y la semilla
 * sale de ella, porque acá no se prueba drand (con firmas de verdad, en `plan.test.ts`).
 */
vi.mock("../protocol/v3/firma", async (original) => {
  const { sha256: hash } = await import("@noble/hashes/sha2.js");
  return { ...(await original<object>()), checkSignature: (_ronda: bigint, firma: Uint8Array) => ({ status: "valid", signature48: firma.subarray(0, 48), randomness: hash(firma) }) };
});

type Pide = Omit<PedidoDeTanda, "huellaDeLosQueLlegan">;

/** Una noche: lo que lleva el aparato, la referencia del contrato y el reloj de la red. */
class Noche {
  readonly red = new EventV3();
  private readonly almacen = almacenDeMentira();
  private hora = BigInt(AHORA / 1000);
  private firma: Uint8Array | null = null;

  constructor(
    private actual: EventoV3,
    private readonly numero: (tanda: number) => number = (t) => t,
  ) {}

  get e(): EventoV3 {
    return this.actual;
  }

  /** Cada cambio se guarda, se vuelve a leer y se sigue con lo leído, como después de recargar. */
  poner(e: EventoV3 | null): void {
    if (e === null) throw new Error("ese paso no se podía");
    const r = guardarEvento(e, this.almacen);
    if (!r.ok) throw new Error(r.motivo);
    const leido = releerEvento(e, this.almacen);
    expect(leido).toEqual(r.evento);
    this.actual = leido as EventoV3;
  }

  cuadro(nombres: readonly string[]): void {
    this.poner(leerCuadro(this.e, nombres.join("\n")).evento);
  }

  /** Sella la tanda. La anterior se graba acá mismo si nadie la grabó. */
  sellar(pide: Pide): PlanDeLaTanda {
    const plan = planear(this.e, pide);
    // El plan no depende de nada que se pierda al recargar.
    expect(planear(JSON.parse(JSON.stringify(this.e)) as EventoV3, pide)).toEqual(plan);
    const primera = plan.tanda === 1;
    const apertura = planDeApertura(this.e, Number(this.hora));
    const horaLimite = Number(this.hora) + HORA_LIMITE_S;
    this.poner(conPedido(this.e, { tipo: primera ? "abrir" : "sellar", tanda: plan.tanda, horaLimite, plan, ...(primera ? { terminaA: Number(apertura.endsAt) } : {}) }));
    const guardado = this.e.pedido?.plan as PlanDeLaTanda;
    this.hora += 5n;
    const cuando = { time: this.hora, validUntil: BigInt(horaLimite) };
    const r = primera
      ? this.red.open({ ...apertura, ...cuando, first: guardado.sello, room: 10_001n })
      : this.red.seal({ ...guardado.sello, ...cuando, batch: plan.tanda, by: this.e.cuenta, prevSignature: this.firma });
    if (!r.ok) throw new Error(`la red rechazó la tanda ${plan.tanda}: ${r.error}`);
    const sello = "first" in r ? r.first : r;
    expect(sello).toMatchObject({ count: plan.cantidad, commitment: plan.huella, out: plan.afuera, eligible: plan.entran.lineas });
    const enLaRed = this.red.batches[plan.tanda - 1];
    this.poner(tandaSellada(this.e, guardado, { hash: `s${plan.tanda}`, hora: Number(this.hora), ronda: enLaRed?.round ?? 0n, ...(primera ? { sala: 10_001n } : {}) }));
    // Lo que se espera leer de la red después del sello.
    expect(loQueDiceLaRed(this.e)).toMatchObject({ tandas: plan.tanda, cantidad: plan.cantidad, huella: plan.huella });
    if (!plan.conTodos) expect([...new Set([...(loQueDiceLaRed(this.e)?.ganaron ?? []), ...(loQueDiceLaRed(this.e)?.retiradas ?? [])])].sort((a, b) => a - b)).toEqual(enLaRed?.out);
    this.hora = roundTimeOf(enLaRed?.round ?? 0n) + 10n;
    return plan;
  }

  /** Sale el número. Si no se graba, lo graba el sello siguiente. */
  sale(grabar = true): void {
    const t = ultimaTanda(this.e)?.tanda ?? 0;
    this.firma = new Uint8Array(96).fill(this.numero(t) & 0xff, 0, 48).fill((this.numero(t) >> 8) & 0xff, 48);
    this.poner(salioElNumero(this.e, t, bytesToHex(sha256(this.firma))));
    if (grabar) {
      expect(this.red.draw({ batch: t, time: this.hora, signature: this.firma })).toMatchObject({ ok: true, selected: this.e.tandas[t - 1]?.elegidas });
      this.poner(seGrabo(this.e, t));
    }
    // La posición del show lleva a la línea de la lista, y la línea vuelve a la misma posición.
    const pueden = quienesPueden(this.e, t);
    const enLaRed = this.red.batches[t - 1];
    const { positions, selected } = selectEligible(sha256(this.firma), enLaRed?.commitment ?? new Uint8Array(), enLaRed?.count ?? 0, enLaRed?.out ?? [], (enLaRed?.prizes ?? 0) + (enLaRed?.alternates ?? 0));
    expect(positions.map((p) => pueden.lineas[p])).toEqual(selected);
    expect(selected.map((l) => posicionDeLinea(l, afueraDe(this.e, t)))).toEqual(positions);
    expect(selected).toEqual(this.e.tandas[t - 1]?.elegidas);
  }

  /** Alguien graba la última tanda, que no tiene un sello siguiente que la grabe. */
  grabarLaUltima(): void {
    const t = this.e.tandas.length;
    if (this.e.tandas[t - 1]?.grabada || this.firma === null) return;
    expect(this.red.draw({ batch: t, time: this.hora, signature: this.firma })).toMatchObject({ ok: true });
    this.poner(seGrabo(this.e, t));
  }

  duenos(tanda = this.e.tandas.length): (string | null)[] {
    return (resultadoDe(this.e, tanda)?.duenos ?? []).map((l) => (l === null ? null : (this.e.lista[l]?.nombre ?? "")));
  }

  cerrar(): void {
    this.grabarLaUltima();
    const c = planDelCierre(this.e);
    if (!c.ok) throw new Error(c.freno);
    expect(this.red.close({ ...c.cierre, by: this.e.cuenta, time: this.hora })).toEqual({ ok: true });
    this.poner(seCerro(this.e, c.cierre.absent, { hash: "c" }));
    this.revisar();
  }

  /** Lo mismo que mira quien comprueba un evento terminado. */
  revisar(): void {
    const lista = this.e.lista.map((l) => l.nombre);
    expect(canonicalList(lista.join("\n"))).toEqual(lista);
    expect(participationProblems(lista, this.red)).toEqual([]);
    expect(programNotices(this.red, new Map(this.e.tandas.map((t) => [t.tanda, t.etiquetas])))).toEqual([]);
    expect(this.red.results().map((r) => r.owners)).toEqual(this.e.tandas.map((t) => resultadoDe(this.e, t.tanda)?.duenos));
    expect(this.red.results().map((r) => r.used)).toEqual(this.e.tandas.map((t) => resultadoDe(this.e, t.tanda)?.usadas));
  }
}

const personas = (n: number, desde = 1): string[] => Array.from({ length: n }, (_, i) => `Persona ${desde + i}`);

describe("noches enteras", () => {
  it("57 líneas con participaciones y tres premios de a uno", () => {
    const lista = Array.from({ length: 19 }, (_, i) => [1, 2, 3].map((k) => `Persona ${i + 1} (${k}/3)`)).flat();
    const n = new Noche(eventoDePrueba(["Laptop", "Mochila", "Polera"]));
    n.cuadro(lista);
    const entran: number[] = [];
    for (const premio of [3, 2, 1]) {
      const plan = n.sellar({ premios: [premio] });
      entran.push(plan.entran.lineas);
      expect(plan.suplentes).toBe(3);
      n.sale();
      n.poner(seMostro(n.e, n.e.tandas.length, 0));
      // Se vuelve a pegar la lista entera, con quienes ya ganaron.
      n.cuadro(lista);
    }
    // Salen las tres líneas de quien ganó.
    expect(entran).toEqual([57, 54, 51]);
    expect(new Set([1, 2, 3].map((t) => personaDe(n.duenos(t)[0] ?? ""))).size).toBe(3);
    n.cerrar();
  });

  it("22 nombres, tandas de 1, 1, 3, 5 y 4 premios, y otra vuelta con todos", () => {
    const lista = personas(22);
    const n = new Noche(eventoDePrueba(Array.from({ length: 15 }, (_, i) => `Premio ${i + 1}`), true));
    n.cuadro(lista);
    let falta = 15;
    const entran = [1, 1, 3, 5, 4].map((cuantos, i) => {
      if (i === 1) n.cuadro([...lista].reverse());
      if (i === 4) {
        // Se van dos que no ganaron nada.
        const siguen = quienesPueden(n.e, 4).nombres.filter((x) => !n.duenos(4).includes(x));
        n.cuadro(lista.filter((x) => !siguen.slice(0, 2).includes(x)));
      }
      const premios = Array.from({ length: cuantos }, (_, k) => falta - k);
      falta -= cuantos;
      const plan = n.sellar({ premios });
      n.sale(i % 2 === 0);
      return plan.entran.lineas;
    });
    // Entran 21 después de pegar la lista entera, y dos menos antes de la quinta.
    expect(entran).toEqual([22, 21, 20, 17, 10]);
    expect(new Set([1, 2, 3, 4, 5].flatMap((t) => n.duenos(t))).size).toBe(14);
    const ultima = n.sellar({ premios: [1], conTodos: true });
    expect(ultima.entran.lineas).toBe(20);
    n.sale();
    n.cerrar();
    expect(premiosQueFaltan(n.e)).toEqual([]);
  });

  it("43 personas, dos ausencias, gente que llega y la bici que se sortea de nuevo", () => {
    const n = new Noche(eventoDePrueba(["Bici", "Parlante", "Polera", "Taza", "Sticker", "Sticker", "Sticker", "Vaso"]));
    n.cuadro(personas(43));
    expect(n.sellar({ premios: [2] }).suplentes).toBe(1);
    n.sale(false);
    n.cuadro(personas(45));
    expect(n.sellar({ premios: [3, 4, 5, 6, 7, 8] })).toMatchObject({ entran: { lineas: 44 }, suplentes: 2 });
    n.sale(false);
    n.poner(noEsta(n.e, 0));
    n.poner(noEsta(n.e, 3));
    n.cuadro(personas(47));
    // 47 menos los 9 que ya salieron.
    expect(n.sellar({ premios: [1] })).toMatchObject({ entran: { lineas: 38 }, suplentes: 0 });
    n.sale();
    n.poner(noEsta(n.e, 0));
    expect(n.duenos()).toEqual([null]);
    expect(premiosQueFaltan(n.e).map((p) => p.numero)).toEqual([1]);
    expect(n.sellar({ premios: [1] })).toMatchObject({ entran: { lineas: 37 }, etiquetas: ["1. Bici"] });
    n.sale();
    n.cerrar();
  });

  it("6 personas con 10 líneas cada una y 5 premios: nadie se lleva dos", () => {
    let repetidas = 0;
    for (let caso = 0; caso < 40; caso++) {
      const n = new Noche(eventoDePrueba(["A1", "B2", "C3", "D4", "E5"]), () => caso);
      n.cuadro(Array.from({ length: 6 }, (_, i) => Array.from({ length: 10 }, (_x, k) => `Persona ${i + 1} (${k + 1}/10)`)).flat());
      n.sellar({ premios: [1, 2, 3, 4, 5] });
      n.sale();
      const duenos = n.duenos().filter((x): x is string => x !== null);
      expect(new Set(duenos.map(personaDe)).size).toBe(duenos.length);
      if ((resultadoDe(n.e, 1)?.ausencias.length ?? 0) > 0) repetidas++;
      n.cerrar();
    }
    expect(repetidas).toBeGreaterThan(20);
  });
});

/** Números al azar que se repiten: la misma semilla da siempre la misma noche. */
function azar(semilla: number): (tope: number) => number {
  let s = semilla;
  return (tope) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % tope;
  };
}

describe("noches al azar", () => {
  it("la red acepta todos los planes, con gente que llega, se va, falta y participa varias veces", () => {
    const vistas = { tandas: 0, ausencias: 0, retiros: 0, conTodos: 0, sinDueno: 0 };
    for (let caso = 1; caso <= 120; caso++) {
      const r = azar(caso);
      let siguiente = 1;
      const llegan = (cuantos: number): string[] =>
        Array.from({ length: cuantos }, () => {
          const veces = r(3) === 0 ? 1 + r(4) : 0;
          const quien = `Persona ${siguiente++}`;
          return veces === 0 ? [quien] : Array.from({ length: veces }, (_, k) => `${quien} (${k + 1}/${veces})`);
        }).flat();
      let cuadro = llegan(4 + r(20));
      const n = new Noche(eventoDePrueba(Array.from({ length: 3 + r(10) }, (_, i) => `Premio ${i + 1}`), r(2) === 0), (t) => caso * 31 + t);
      n.cuadro(cuadro);
      for (let i = 0; i < 6; i++) {
        const faltan = premiosQueFaltan(n.e).map((p) => p.numero);
        const pide: Pide = { premios: faltan.slice(-(1 + r(4))), conTodos: n.e.otraVuelta && r(4) === 0, ...(r(3) === 0 ? { suplentes: r(6) } : {}) };
        const sale = planDeLaTanda(n.e, { ...pide, huellaDeLosQueLlegan: () => new Uint8Array(32) });
        if (!sale.ok) {
          expect(["sin-premios", "faltan-personas"]).toContain(sale.freno);
          break;
        }
        const plan = n.sellar(pide);
        n.sale(r(2) === 0);
        for (let k = r(4); k > 0; k--) n.poner(noEsta(n.e, r(plan.premios.length)) ?? n.e);
        vistas.tandas++;
        vistas.retiros += plan.retiran.length;
        vistas.conTodos += plan.conTodos ? 1 : 0;
        vistas.ausencias += resultadoDe(n.e, plan.tanda)?.ausencias.length ?? 0;
        vistas.sinDueno += resultadoDe(n.e, plan.tanda)?.sinDueno.length ?? 0;
        cuadro = [...cuadro.filter(() => r(12) !== 0), ...llegan(r(4))];
        if (r(2) === 0) cuadro.reverse();
        n.cuadro(cuadro);
      }
      n.cerrar();
    }
    // Que las noches hayan pasado por todo.
    for (const [que, cuantas] of Object.entries(vistas)) expect(cuantas, que).toBeGreaterThan(20);
  });
});
