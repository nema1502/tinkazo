import { describe, expect, it } from "vitest";
import { listHash } from "../protocol/canonical";
import { basesOf } from "../protocol/v3/ayuda-del-libro";
import type { OpenArgs } from "../protocol/v3/evento";
import { ORDER_LABELS, basesHash, basesText, closingOf, openingOf, type Bases } from "../protocol/v3/libro";
import { CUENTA, Noche, OFICIAL, OTRO_CONTRATO, T0, aHex, firmaDeMentira, programaDe } from "./ayuda-de-pruebas";
import { comprobanteDelNumero, type RevisionDelNumero } from "./numero-del-libro";
import { revisarRecibo } from "./revisar";
import type { Recibo } from "./recibo";
import type { Testigos } from "./tipos";

const GENTE = ["Ana", "Beto", "Carla", "Dina"];
const SERIE = "Bonos 2027";
const UNO = { red: OFICIAL.red, contrato: OFICIAL.contrato, cuenta: CUENTA, serie: SERIE, numero: 1 };

interface Abierto {
  readonly recibo: Recibo;
  readonly testigos: Testigos;
  readonly bases: string;
}
/** El comprobante de un número abierto con la receta, o cambiada en lo que diga `cambio`, sorteado y cerrado. */
function abierto({ numero = 1, bases: mas = {}, cambio = {}, aparte = false, ausentes = [], etiquetas = ORDER_LABELS }: { numero?: number; bases?: Partial<Bases>; cambio?: Partial<OpenArgs>; aparte?: boolean; ausentes?: readonly number[]; etiquetas?: readonly string[] } = {}): Abierto {
  const n = new Noche();
  n.lista = GENTE;
  const bases = basesOf(numero, GENTE, mas);
  const args = openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 });
  if (aparte) {
    n.abrir({ ...args, ...cambio, first: null, time: T0 });
    if (!args.first) throw new Error("la receta sella al abrir");
    n.sellar({ ...args.first, batch: 1, by: CUENTA, time: T0 + 5n, validUntil: T0 + 60n, prevSignature: null }, etiquetas, null);
  } else n.abrir({ ...args, ...cambio, time: T0 }, { etiquetas });
  n.sale(1, firmaDeMentira(1));
  n.cerrar({ ...closingOf(CUENTA, T0), absent: ausentes, time: T0 + 90n });
  return { recibo: n.recibo(), testigos: n.testigos(), bases: basesText(bases) };
}
const revisar = ({ recibo, testigos, bases }: Abierto, que: Partial<Parameters<typeof comprobanteDelNumero>[0]> = {}): RevisionDelNumero =>
  comprobanteDelNumero({ recibo, testigos, revision: revisarRecibo(recibo, testigos), bases, ...UNO, ...que });

describe("si un comprobante es el de un número del libro", () => {
  it("el del número, con su receta y sus bases, es verde", () => {
    expect(revisar(abierto())).toEqual({ color: "verde", esEse: true, receta: [], recetaEntera: true, bases: "ok", anuncia: { voids: [], corrects: [] } });
    // Sin las bases también se sabe que es ese número, y queda dicho que faltan.
    expect(revisar(abierto(), { bases: undefined })).toMatchObject({ color: "verde", esEse: true, bases: "not-compared" });
  });

  it("uno verde de otro número, de otra serie o de otra cuenta es rojo", () => {
    const a = abierto();
    expect(revisarRecibo(a.recibo, a.testigos).color).toBe("verde");
    for (const otro of [{ numero: 2 }, { serie: "Bonos 2028" }, { cuenta: OTRO_CONTRATO }]) {
      expect(revisar(a, { ...otro, bases: undefined }), JSON.stringify(otro)).toMatchObject({ color: "rojo", esEse: false, anuncia: null });
    }
    // El mismo nombre y número con la clave que se puede volver a usar es otro evento.
    expect(revisar(abierto({ cambio: { flags: 1 } }))).toMatchObject({ color: "rojo", esEse: false });
  });

  it("el del mismo número en otra red o en otro contrato oficial es rojo: el número del evento es igual en todos", () => {
    const a = abierto();
    for (const otro of [{ red: "mainnet" }, { contrato: OTRO_CONTRATO }]) expect(revisar(a, otro), JSON.stringify(otro)).toMatchObject({ color: "rojo", esEse: false });
  });

  it("el del número, abierto para sacar más de un resultado, no es verde aunque el comprobante solo sí", () => {
    const a = abierto({ cambio: { maxBatches: 64 } });
    expect(revisarRecibo(a.recibo, a.testigos).color).toBe("verde");
    expect(revisar(a)).toMatchObject({ color: "amarillo", esEse: true, receta: ["more-than-one-batch"] });
  });

  it("nota lo que la auditoría no ve: las etiquetas, el sello aparte, el pedido y las ausencias", () => {
    const etiquetas = ["Un viaje"];
    const programa = openingOf({ organizer: CUENTA, bases: basesOf(1, GENTE), lines: GENTE, now: T0 }).first;
    if (!programa) throw new Error("la receta sella al abrir");
    const casos: readonly (readonly [Abierto, string])[] = [
      [abierto({ etiquetas, cambio: { first: { ...programa, program: programaDe(etiquetas) } } }), "not-the-labels-of-the-book"],
      [abierto({ aparte: true }), "sealed-after-opening"],
      [abierto({ cambio: { validUntil: T0 + 200n } }), "valid-until"],
      [abierto({ ausentes: [0] }), "absences"],
      [abierto({ cambio: { tailDays: 1 } }), "short-tail"],
      [abierto({ cambio: { meta: "Bonos 2027 #2" } }), "not-its-announcement"],
    ];
    for (const [a, falla] of casos) expect(revisar(a), falla).toMatchObject({ color: "amarillo", esEse: true, receta: [falla] });
  });

  it("un número gastado sin sellar nada no es verde: su comprobante no trae ningún resultado", () => {
    const n = new Noche();
    const bases = basesOf(1, GENTE);
    n.abrir({ ...openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 }), first: null, time: T0 });
    n.cerrar({ ...closingOf(CUENTA, T0), batches: 0, time: T0 + 90n });
    expect(revisar({ recibo: n.recibo(), testigos: n.testigos(), bases: basesText(bases) })).toMatchObject({ color: "amarillo", esEse: true, receta: ["nothing-sealed"] });
  });

  /** Se abre sin sellar, se sella después, y cuando la red ya lo borró se presenta solo la apertura. */
  it("con la apertura sola no dice que ese número no selló nada: falta el cierre, que lo cuenta", () => {
    const n = new Noche();
    const bases = basesOf(1, GENTE);
    n.abrir({ ...openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 }), first: null, time: T0 });
    const sola = { recibo: n.recibo(), testigos: n.testigos(), bases: basesText(bases) };
    expect(sola.recibo).toMatchObject({ tandas: [], cierre: null });
    expect(revisar(sola)).toMatchObject({ color: "amarillo", esEse: true, receta: [], recetaEntera: false });
  });

  /** Lo que no se pudo rehacer no se da por visto: ni que no selló nada, ni que cerró sin ausencias. */
  it("con el comprobante rehecho a medias no afirma lo que no vio", () => {
    const a = abierto({ aparte: true });
    const [tanda] = a.recibo.tandas;
    if (!tanda?.sello) throw new Error("se selló aparte");
    const { sobre: _s, resultado: _r, ...sello } = tanda.sello;
    const historial = new Map(a.testigos.historial);
    historial.delete(sello.hash);
    const sinElSello = { ...a, recibo: { ...a.recibo, tandas: [{ ...tanda, sello }] }, testigos: { ...a.testigos, historial } };
    expect(revisar(sinElSello)).toMatchObject({ color: "amarillo", esEse: true, receta: ["sealed-after-opening"], recetaEntera: false });
    // Tampoco si el comprobante calla esa tanda y el cierre la cuenta.
    expect(revisar({ ...a, recibo: { ...a.recibo, tandas: [] } })).toMatchObject({ color: "rojo", receta: [], recetaEntera: false });
    // Sin el número de la tanda, un cierre con ausencias no se rehace.
    const b = abierto({ ausentes: [0] });
    const sinFirma = { ...b, recibo: { ...b.recibo, tandas: b.recibo.tandas.map((t) => ({ ...t, firma: null })) } };
    expect(revisar(sinFirma)).toMatchObject({ color: "amarillo", esEse: true, receta: [], recetaEntera: false });
    // Sin el cierre tampoco se sabe si declaró ausencias.
    expect(revisar({ ...b, recibo: { ...b.recibo, cierre: null } })).toMatchObject({ color: "amarillo", receta: [], recetaEntera: false });
    // Tampoco si calla la tanda y también el cierre.
    expect(revisar({ ...a, recibo: { ...a.recibo, tandas: [], cierre: null } })).toMatchObject({ receta: [], recetaEntera: false });
    // La tanda que se selló al abrir y el comprobante calla: selló.
    const c = abierto();
    expect(revisar({ ...c, recibo: { ...c.recibo, tandas: [] } })).toMatchObject({ receta: [], recetaEntera: false });
  });

  it("una lista que no vale para el libro no es verde, con las bases o sin ellas", () => {
    const n = new Noche();
    n.lista = ["Beto", "Ana"];
    const hash = aHex(listHash([...n.lista]));
    const args = openingOf({ organizer: CUENTA, bases: basesOf(1, GENTE), lines: GENTE, now: T0 });
    if (!args.first) throw new Error("la receta sella al abrir");
    n.abrir({ ...args, listLock: { hash, count: 2 }, first: { ...args.first, addCount: 2, addHash: hash }, time: T0 }, { etiquetas: ORDER_LABELS });
    n.sale(1, firmaDeMentira(1));
    n.cerrar({ ...closingOf(CUENTA, T0), time: T0 + 90n });
    const a = { recibo: n.recibo(), testigos: n.testigos(), bases: "" };
    expect(revisarRecibo(a.recibo, a.testigos).color).toBe("verde");
    expect(revisar(a, { bases: undefined })).toMatchObject({ color: "amarillo", esEse: true, bases: "not-compared", receta: ["not-a-list-of-the-book"] });
  });

  it("con otras bases es rojo, y con unas que no hablan de esa lista, amarillo", () => {
    const a = abierto();
    expect(revisar(a, { bases: basesText(basesOf(1, GENTE, { what: "Otra cosa" })) })).toMatchObject({ color: "rojo", esEse: true, bases: "not-the-sealed-ones" });
    const deOtra = basesText(basesOf(1, GENTE.slice(1)));
    expect(revisar(abierto({ cambio: { terms: basesHash(deOtra) } }), { bases: deOtra })).toMatchObject({ color: "amarillo", bases: "ok", receta: ["bases-do-not-fit-the-list"] });
  });

  it("dice a quiénes anuló y corrigió, que es lo que falta cuando la red ya lo borró", () => {
    const a = abierto({ numero: 7, bases: { notes: [{ kind: "void", number: 3, reason: "Faltaba gente", replacedBy: null }, { kind: "correction", number: 1, reason: "Era uno", replacedBy: null }] } });
    expect(revisar(a, { numero: 7 })).toMatchObject({ color: "verde", anuncia: { voids: [3], corrects: [1] } });
    // También sin las bases: cuenta lo que se anunció.
    expect(revisar(a, { numero: 7, bases: undefined }).anuncia).toEqual({ voids: [3], corrects: [1] });
  });

  it("si la apertura no se pudo leer, no dice ni que es ni que no es", () => {
    const { recibo, testigos, bases } = abierto();
    const { sobre: _s, resultado: _r, ...apertura } = recibo.apertura;
    const sinNada = { recibo: { ...recibo, apertura }, testigos: { ...testigos, historial: new Map() }, bases };
    expect(revisar(sinNada)).toMatchObject({ color: "amarillo", esEse: null, anuncia: null });
    // Con otra clave sí se sabe.
    expect(revisar(sinNada, { numero: 2 })).toMatchObject({ color: "rojo", esEse: false, bases: "not-compared", recetaEntera: false });
  });

  it("nunca mejora el color del comprobante", () => {
    const a = abierto();
    expect(revisar({ ...a, testigos: { ...a.testigos, codigo: null } }).color).toBe("amarillo");
    expect(revisar({ ...a, recibo: { ...a.recibo, lista: [...GENTE].reverse() } }).color).toBe("rojo");
    expect(revisar({ ...a, testigos: { ...a.testigos, oficiales: [] } })).toMatchObject({ color: "rojo", esEse: null });
  });
});
