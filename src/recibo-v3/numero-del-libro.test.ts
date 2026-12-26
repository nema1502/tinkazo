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
function abierto({ numero = 1, bases: mas = {}, cambio = {}, aparte = false, porDentro = false, ausentes = [], etiquetas = ORDER_LABELS }: { numero?: number; bases?: Partial<Bases>; cambio?: Partial<OpenArgs>; aparte?: boolean; porDentro?: boolean; ausentes?: readonly number[]; etiquetas?: readonly string[] } = {}): Abierto {
  const n = new Noche();
  n.lista = GENTE;
  const bases = basesOf(numero, GENTE, mas);
  const args = openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 });
  if (aparte) {
    n.abrir({ ...args, ...cambio, first: null, time: T0 });
    if (!args.first) throw new Error("la receta sella al abrir");
    n.sellar({ ...args.first, batch: 1, by: CUENTA, time: T0 + 5n, validUntil: T0 + 60n, prevSignature: null }, etiquetas, null);
  } else n.abrir({ ...args, ...cambio, time: T0 }, { etiquetas, porDentro });
  n.sale(1, firmaDeMentira(1));
  n.cerrar({ ...closingOf(CUENTA, T0), absent: ausentes, time: T0 + 90n });
  return { recibo: n.recibo(), testigos: n.testigos(), bases: basesText(bases) };
}
const revisar = ({ recibo, testigos, bases }: Abierto, que: Partial<Parameters<typeof comprobanteDelNumero>[0]> = {}): RevisionDelNumero =>
  comprobanteDelNumero({ recibo, testigos, revision: revisarRecibo(recibo, testigos), bases, ...UNO, ...que });

describe("si un comprobante es el de un número del libro", () => {
  it("el del número, con su receta y sus bases, es verde", () => {
    expect(revisar(abierto())).toEqual({ color: "verde", esEse: true, receta: [], recetaEntera: true, bases: "ok", anuncia: { voids: [], corrects: [] }, abierto: T0 });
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
    for (const [a, falla] of casos) expect(revisar(a), falla).toMatchObject({ color: "amarillo", esEse: true, receta: [falla], anuncia: falla === "not-its-announcement" ? null : { voids: [], corrects: [] }, abierto: T0 });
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

  /** Se firma un cierre que dice cero y no se manda, porque el contrato no lo aceptaría: ese número selló después. */
  it("con un cierre que nadie de afuera confirma no dice que no selló nada", () => {
    const n = new Noche();
    const bases = basesOf(1, GENTE);
    n.abrir({ ...openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 }), first: null, time: T0 });
    n.cerrar({ ...closingOf(CUENTA, T0), batches: 0, time: T0 + 90n });
    const recibo = n.recibo();
    if (!recibo.cierre) throw new Error("se cerró");
    const sinCierre = new Map(n.testigos().historial);
    sinCierre.delete(recibo.cierre.hash);
    const a = { recibo, testigos: n.testigos({ historial: sinCierre }), bases: basesText(bases) };
    expect(revisarRecibo(a.recibo, a.testigos).faltas).toContainEqual({ tipo: "sin-historial", parte: "cierre" });
    expect(revisar(a)).toMatchObject({ color: "amarillo", esEse: true, receta: [], recetaEntera: false });
    // Si lo confirma un aviso de la red alcanza, aunque el historial no lo tenga.
    expect(revisar({ ...a, testigos: { ...a.testigos, avisos: n.avisos } })).toMatchObject({ color: "amarillo", receta: ["nothing-sealed"], recetaEntera: true });
    // Sin confirmar la apertura tampoco: la receta sale de ella.
    const sinApertura = new Map(n.testigos().historial);
    sinApertura.delete(recibo.apertura.hash);
    expect(revisar({ ...a, testigos: n.testigos({ historial: sinApertura }) })).toMatchObject({ color: "amarillo", receta: [], recetaEntera: false });
    // Ni si el cierre vino por dentro de otro contrato y nadie probó los bytes de su resultado: lo que dice lo escribió quien lo entrega.
    const otro = new Noche();
    otro.abrir({ ...openingOf({ organizer: CUENTA, bases, lines: GENTE, now: T0 }), first: null, time: T0 });
    otro.cerrar({ ...closingOf(CUENTA, T0), batches: 0, time: T0 + 90n }, { porDentro: true });
    const porDentro = { recibo: otro.recibo(), testigos: otro.testigos(), bases: basesText(bases) };
    expect(revisar(porDentro)).toMatchObject({ receta: ["nothing-sealed"], recetaEntera: true });
    const sinProbar = new Map([...otro.historial].map(([hash, vista]) => [hash, { ...vista, hashDelResultado: null }]));
    expect(revisar({ ...porDentro, testigos: otro.testigos({ historial: sinProbar }) })).toMatchObject({ color: "amarillo", receta: [], recetaEntera: false });
    // Ni con un rojo: ese comprobante no se cree.
    expect(revisar({ ...a, testigos: n.testigos({ codigo: "00".repeat(32) }) })).toMatchObject({ color: "rojo", receta: [], recetaEntera: false });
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
    expect(revisar(sinElSello)).toMatchObject({ color: "amarillo", esEse: true, receta: [], recetaEntera: false });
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

  /** Con el resultado ya visto se firma otra apertura, que la red rechaza, con la fecha y la anulación que convienen. */
  it("una anulación cuya apertura nadie de afuera confirma no se da por anunciada, ni su hora por cierta", () => {
    const notes = [{ kind: "void", number: 3, reason: "Faltaba gente", replacedBy: null }] as const;
    const siete = { numero: 7 };
    const noSeSabe = { esEse: null, receta: [], recetaEntera: false, bases: "not-compared", anuncia: null, abierto: null };
    const a = abierto({ numero: 7, bases: { notes } });
    const buena = { esEse: true, anuncia: { voids: [3], corrects: [] }, abierto: T0 };
    expect(revisar(a, siete)).toMatchObject({ color: "verde", ...buena });
    const sin = (de: Abierto, hash: string): Abierto => ({ ...de, testigos: { ...de.testigos, historial: new Map([...(de.testigos.historial ?? [])].filter(([h]) => h !== hash)) } });
    const fabricada = sin(a, a.recibo.apertura.hash);
    expect(revisarRecibo(fabricada.recibo, fabricada.testigos).faltas).toEqual([{ tipo: "sin-historial", parte: "apertura" }]);
    expect(revisar(fabricada, siete)).toEqual({ color: "amarillo", ...noSeSabe });
    // Tampoco se acusa a nadie con ella: ni de otras bases, ni de otra receta.
    expect(revisar(fabricada, { ...siete, bases: basesText(basesOf(7, GENTE)) })).toEqual({ color: "amarillo", ...noSeSabe });
    const con64 = abierto({ numero: 7, bases: { notes }, cambio: { maxBatches: 64 } });
    expect(revisar(sin(con64, con64.recibo.apertura.hash), siete)).toEqual({ color: "amarillo", ...noSeSabe });
    // Y si el comprobante es rojo por otra cosa, sigue rojo.
    expect(revisar({ ...fabricada, testigos: { ...fabricada.testigos, codigo: "00".repeat(32) } }, siete)).toEqual({ color: "rojo", ...noSeSabe });
    // Un aviso de la red la confirma, si trae la hora de su bloque.
    const n = new Noche();
    n.abrir({ ...openingOf({ organizer: CUENTA, bases: basesOf(7, GENTE, { notes }), lines: GENTE, now: T0 }), first: null, time: T0 });
    const conAvisos = (avisos: Testigos["avisos"]): Abierto => ({ recibo: n.recibo(), testigos: n.testigos({ historial: new Map(), avisos: avisos ?? [] }), bases: a.bases });
    expect(revisar(conAvisos(n.avisos), siete)).toMatchObject({ color: "amarillo", bases: "ok", ...buena });
    expect(revisar(conAvisos(n.avisos.map((x) => ({ ...x, hora: undefined }))), siete)).toEqual({ color: "amarillo", ...noSeSabe });
    // Por dentro de otro contrato, vale si el hash que guardó la red ata lo que pasó.
    const dentro = abierto({ numero: 7, bases: { notes }, porDentro: true });
    expect(revisar(dentro, siete)).toMatchObject({ color: "verde", ...buena });
    const sinAtar = new Map([...(dentro.testigos.historial ?? [])].map(([hash, vista]) => [hash, { ...vista, hashDelResultado: null }]));
    expect(revisar({ ...dentro, testigos: { ...dentro.testigos, historial: sinAtar } }, siete)).toEqual({ color: "amarillo", ...noSeSabe });
  });

  it("de un comprobante rojo no se toma ninguna nota ni ninguna hora", () => {
    const a = abierto({ numero: 7, bases: { notes: [{ kind: "void", number: 3, reason: "Faltaba gente", replacedBy: null }] } });
    const rojos: readonly Abierto[] = [
      { ...a, testigos: { ...a.testigos, codigo: "00".repeat(32) } },
      { ...a, recibo: { ...a.recibo, lista: [...GENTE].reverse() } },
      { ...a, recibo: { ...a.recibo, apertura: { ...a.recibo.apertura, hora: T0 - 60n } } },
    ];
    for (const rojo of rojos) expect(revisar(rojo, { numero: 7 })).toMatchObject({ color: "rojo", anuncia: null, abierto: null });
    // Si lo que no va son las bases publicadas, el comprobante sigue bien: lo que se anunció cuenta igual.
    expect(revisar(a, { numero: 7, bases: basesText(basesOf(7, GENTE)) })).toMatchObject({ color: "rojo", bases: "not-the-sealed-ones", anuncia: { voids: [3], corrects: [] }, abierto: T0 });
  });

  it("de un sello o un cierre que nadie de afuera confirma no dice en qué se apartó", () => {
    const etiquetas = ["Un viaje"];
    const a = abierto({ aparte: true, ausentes: [0] });
    const [tanda] = a.recibo.tandas;
    if (!tanda?.sello || !a.recibo.cierre) throw new Error("se selló aparte y se cerró");
    const sin = (...hashes: readonly string[]): Abierto => ({ ...a, testigos: { ...a.testigos, historial: new Map([...(a.testigos.historial ?? [])].filter(([h]) => !hashes.includes(h))) } });
    expect(revisar(a).receta).toEqual(["absences", "sealed-after-opening"]);
    expect(revisar(sin(a.recibo.cierre.hash))).toMatchObject({ color: "amarillo", esEse: true, receta: ["sealed-after-opening"], recetaEntera: false, abierto: T0 });
    expect(revisar(sin(tanda.sello.hash))).toMatchObject({ color: "amarillo", esEse: true, receta: ["absences"], recetaEntera: false, abierto: T0 });
    expect(revisar(sin(tanda.sello.hash, a.recibo.cierre.hash))).toMatchObject({ color: "amarillo", receta: [], recetaEntera: false });
    // Ni qué lista ni qué etiquetas selló.
    const b = new Noche();
    b.lista = ["Beto", "Ana"];
    const args = openingOf({ organizer: CUENTA, bases: basesOf(1, GENTE), lines: GENTE, now: T0 });
    if (!args.first) throw new Error("la receta sella al abrir");
    b.abrir({ ...args, listLock: null, first: null, time: T0 });
    b.sellar({ ...args.first, addCount: 2, addHash: aHex(listHash([...b.lista])), program: programaDe(etiquetas), batch: 1, by: CUENTA, time: T0 + 5n, validUntil: T0 + 60n, prevSignature: null }, etiquetas, null);
    const recibo = b.recibo();
    const conSello = { recibo, testigos: b.testigos(), bases: basesText(basesOf(1, GENTE)) };
    const deLaApertura = revisar({ ...conSello, testigos: b.testigos({ historial: new Map([...b.historial].filter(([h]) => h === recibo.apertura.hash)) }) });
    expect(revisar(conSello).receta).toEqual(expect.arrayContaining(["not-a-list-of-the-book", "not-the-labels-of-the-book", "sealed-after-opening"]));
    for (const falla of ["not-a-list-of-the-book", "bases-do-not-fit-the-list", "not-the-labels-of-the-book", "sealed-after-opening"]) expect(deLaApertura.receta, falla).not.toContain(falla);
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
