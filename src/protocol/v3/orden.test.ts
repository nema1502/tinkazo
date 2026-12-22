import { describe, expect, it } from "vitest";
import { afterLastLedger, announcedProblems, orderProblems, type CallPlace } from "./index";

/** El orden de las llamadas de un recibo, el último bloque de un contrato retirado y lo anunciado (docs/protocolo-v3.md §13.2). */

const open: CallPlace = { call: "open", batch: null, tx: "a", time: 100n, ledger: 10 };
const one: CallPlace = { call: "seal", batch: 1, tx: "b", time: 105n, ledger: 11 };
const two: CallPlace = { call: "seal", batch: 2, tx: "c", time: 200n, ledger: 30 };
const close: CallPlace = { call: "close", batch: null, tx: "d", time: 300n, ledger: 50 };
const night = [open, one, two, close];

describe("protocolo v3: cada llamada entró después de la anterior", () => {
  it("una noche en orden no tiene nada, y dos llamadas pueden tener la misma hora", () => {
    expect(orderProblems(night, false)).toEqual([]);
    expect(orderProblems([open, { ...one, time: open.time }], false)).toEqual([]);
  });

  it("un sello o un cierre anterior a la apertura da rojo", () => {
    expect(orderProblems([open, { ...one, time: 99n, ledger: 9 }, two, close], false)).toEqual([{ kind: "before-previous", call: "seal", batch: 1 }]);
    expect(orderProblems([open, { ...close, time: 99n, ledger: 9 }], false)).toEqual([{ kind: "before-previous", call: "close", batch: null }]);
    // Una vieja no tapa a la que sigue: las dos son anteriores a la apertura.
    expect(orderProblems([open, { ...one, time: 50n, ledger: 5 }, { ...two, time: 60n, ledger: 6 }], false).map((p) => p.batch)).toEqual([1, 2]);
  });

  it("dos sellos cambiados de lugar, o un cierre antes del último sello, también", () => {
    expect(orderProblems([open, two, one, close], false)).toEqual([{ kind: "before-previous", call: "seal", batch: 1 }]);
    expect(orderProblems([open, one, two, { ...close, time: 150n, ledger: 20 }], false)).toEqual([{ kind: "before-previous", call: "close", batch: null }]);
  });

  it("con la misma hora decide el bloque, y en el mismo bloque, la posición", () => {
    const seal = { ...one, time: open.time };
    expect(orderProblems([open, { ...seal, ledger: 9 }], false)).toHaveLength(1);
    const placed = { ...open, index: 4 };
    expect(orderProblems([placed, { ...seal, ledger: 10, index: 5 }], false)).toEqual([]);
    expect(orderProblems([placed, { ...seal, ledger: 10, index: 3 }], false)).toHaveLength(1);
    // Sin la posición no se sabe, y no se inventa.
    expect(orderProblems([placed, { ...seal, ledger: 10 }], false)).toEqual([]);
  });

  it("sin los bloques alcanza con la hora", () => {
    const bare = ({ call, batch, tx, time }: CallPlace): CallPlace => ({ call, batch, tx, time });
    expect(orderProblems(night.map(bare), false)).toEqual([]);
    expect(orderProblems([bare(open), { ...bare(one), time: 99n }], false)).toHaveLength(1);
  });

  it("varias llamadas en una sola transacción están en orden", () => {
    const same = night.map((c) => ({ ...c, tx: "a", time: 100n, ledger: 10, index: 1 }));
    expect(orderProblems(same, false)).toEqual([]);
  });

  it("si la apertura trae la tanda 1, es esa y ninguna otra", () => {
    expect(orderProblems([open, { ...one, tx: "a", time: open.time, ledger: 10 }, two], true)).toEqual([]);
    expect(orderProblems([open, one, two], true)).toEqual([{ kind: "not-the-first", call: "seal", batch: 1 }]);
  });

  it("un recibo empieza por su apertura", () => {
    expect(() => orderProblems([one, two], false)).toThrow(RangeError);
    expect(() => orderProblems([], false)).toThrow(RangeError);
  });
});

describe("protocolo v3: un contrato oficial retirado", () => {
  it("lo que entró después de su último bloque da rojo, también en un evento abierto antes", () => {
    expect(afterLastLedger(night, null)).toEqual([]);
    expect(afterLastLedger(night, 50)).toEqual([]);
    expect(afterLastLedger(night, 29)).toEqual([two, close]);
  });

  it("sin el bloque de una llamada no se la da por buena", () => {
    const { ledger: _bloque, ...unplaced } = open;
    expect(() => afterLastLedger([unplaced], 29)).toThrow(RangeError);
    expect(afterLastLedger([unplaced], null)).toEqual([]);
  });
});

describe("protocolo v3: lo anunciado", () => {
  it("se comparan juntos la red, el contrato y el número", () => {
    const announced = { net: "mainnet", contract: "C1", id: "aa" };
    expect(announcedProblems(announced, announced)).toEqual([]);
    // El mismo número durable, abierto en la red de prueba.
    expect(announcedProblems({ net: "testnet", contract: "C2", id: "aa" }, announced)).toEqual(["net", "contract"]);
    expect(announcedProblems({ ...announced, id: "bb" }, announced)).toEqual(["id"]);
  });
});
