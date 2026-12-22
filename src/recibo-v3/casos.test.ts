import { describe, expect, it } from "vitest";
import { hexToBytes } from "@noble/hashes/utils.js";
import casos from "../../docs/vectors-v3.json";
import casosV2 from "../../docs/vectors.json";
import { verifyRound } from "../protocol/drand";
import type { FirstSeal, OpenArgs, SealArgs } from "../protocol/v3";
import { RedDeMentira, programaDe } from "./ayuda-de-pruebas";
import { escribirRecibo, leerRecibo, type Recibo, type TandaDelRecibo } from "./recibo";
import { revisarConFirmas, revisarRecibo } from "./revisar";
import type { TipoDeProblema } from "./tipos";

/**
 * Un recibo por cada evento de docs/vectors-v3.json, con las firmas de drand de verdad: el bueno da verde si trae el cierre, y nombra a
 * los mismos ganadores que dan el contrato y la referencia. Las llamadas que el contrato rechaza no entran, como en la red. Lo único que cambia
 * de los casos es el programa: allá es una huella suelta, y acá son etiquetas con su número.
 */

type U64 = number | string;
interface Primera {
  add_count: number;
  add_hash: string;
  retire: number[];
  absent: number[];
  prizes: number;
  alternates: number;
  pool: FirstSeal["pool"];
  when: { now: number } | { at: U64 };
  program: string;
  meta: string;
}
interface Paso {
  open?: {
    organizer: string;
    key: string;
    devices: string[];
    flags: number;
    max_batches: number;
    not_before: U64;
    ends_at: U64;
    tail_days: number;
    list_lock: { hash: string; count: number } | null;
    terms: string;
    meta: string;
    time: U64;
    valid_until: U64;
    first?: Primera;
  };
  seal?: Primera & { batch: number; by: string; time: U64; valid_until: U64; prev_signature?: string };
  draw?: { batch: number; signature_uncompressed: string };
  close?: { by: string; time: U64; opened_at: U64; batches: number; absent: number[] };
  signature?: string;
  expect: { ok?: true; error?: string };
}
interface Caso {
  name: string;
  list_rule: { v2?: boolean; prefix?: string; from?: number; to?: number; extra?: string[] } | null;
  steps: Paso[];
  final: { opened?: false; sealed: number; batches: { batch: number; owners: (number | null)[] }[]; closed: boolean };
  participation_problems?: { kind: string }[];
  participation_repeats?: { batch: number; prize: number; to: number | null }[];
  salts?: Record<string, string>;
}

const eventos = casos.events as unknown as Caso[];

function listaDe(c: Caso): string[] {
  const { v2, prefix, from = 1, to = 0, extra } = c.list_rule ?? {};
  const seguidas = prefix === undefined ? [] : Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);
  return [...(v2 ? casosV2.list : []), ...seguidas, ...(extra ?? [])];
}

/** La firma comprimida de una sin comprimir: las dos están en los casos. */
const comprimida = (sin: string): string => casos.beacons.find((b) => b.signature_uncompressed === sin)?.signature ?? "";

const selloDe = (p: Primera, program = p.program): FirstSeal => ({
  addCount: p.add_count,
  addHash: p.add_hash,
  retire: p.retire,
  absent: p.absent,
  prizes: p.prizes,
  alternates: p.alternates,
  pool: p.pool,
  when: "now" in p.when ? p.when : { at: BigInt(p.when.at) },
  program,
  meta: p.meta,
});
const aperturaDe = (o: NonNullable<Paso["open"]>, program?: string): Omit<OpenArgs, "room"> => ({
  organizer: o.organizer,
  key: o.key,
  devices: o.devices,
  flags: o.flags,
  maxBatches: o.max_batches,
  notBefore: BigInt(o.not_before),
  endsAt: BigInt(o.ends_at),
  tailDays: o.tail_days,
  listLock: o.list_lock,
  terms: o.terms,
  meta: o.meta,
  time: BigInt(o.time),
  validUntil: BigInt(o.valid_until),
  first: o.first ? selloDe(o.first, program) : null,
});
const tandaDe = (s: NonNullable<Paso["seal"]>, program?: string): SealArgs => ({
  ...selloDe(s, program),
  batch: s.batch,
  by: s.by,
  time: BigInt(s.time),
  validUntil: BigInt(s.valid_until),
  prevSignature: s.prev_signature ? hexToBytes(s.prev_signature) : null,
});

/** Pasa por la red de mentira las llamadas que entraron. */
function rehacer(c: Caso): RedDeMentira {
  const red = new RedDeMentira();
  let premio = 0;
  const etiquetasPara = (cuantas: number): string[] => Array.from({ length: cuantas }, () => `${(premio += 1)}. Premio`);
  for (const paso of c.steps.filter((p) => p.expect.ok)) {
    if (paso.open) {
      const o = paso.open;
      const etiquetas = o.first ? etiquetasPara(o.first.prizes) : [];
      red.abrir(aperturaDe(o, programaDe(etiquetas)), { etiquetas });
    } else if (paso.seal) {
      const s = paso.seal;
      if (s.prev_signature && red.red.batches[s.batch - 2]?.selected === null) red.sale(s.batch - 1, comprimida(s.prev_signature), false);
      const etiquetas = etiquetasPara(s.prizes);
      red.sellar(tandaDe(s, programaDe(etiquetas)), etiquetas, c.salts?.[s.batch] ?? null);
      if (paso.signature) red.sale(s.batch, paso.signature);
    } else if (paso.draw) red.sale(paso.draw.batch, comprimida(paso.draw.signature_uncompressed));
    else if (paso.close) {
      const { by, time, opened_at, batches, absent } = paso.close;
      red.cerrar({ by, time: BigInt(time), openedAt: BigInt(opened_at), batches, absent });
    }
  }
  const lineas = red.red.batches[red.red.batches.length - 1]?.count ?? 0;
  red.lista = listaDe(c).slice(0, lineas);
  return red;
}

/** Los que abrieron. Sin una lista que dé su huella no hay recibo que armar: son dos casos que solo miran el contrato. */
const abiertos = eventos.filter((c) => c.final.opened !== false && c.list_rule !== null);

describe("un recibo por cada evento de los casos", () => {
  it("están casi todos, y las firmas son de drand", () => {
    expect(abiertos.length).toBeGreaterThan(90);
    for (const b of casos.beacons) expect(verifyRound(b.round, b.signature)).toBe(true);
  });

  it.each(abiertos.map((c) => [c.name, c] as const))("%s", (_nombre, c) => {
    const red = rehacer(c);
    // Va y vuelve por JSON, como en un enlace.
    const leido = leerRecibo(JSON.parse(JSON.stringify(escribirRecibo(red.recibo()))));
    if (!leido.ok) throw new Error(JSON.stringify(leido));
    const firmaVale = (ronda: bigint, firma: string): boolean => casos.beacons.some((b) => BigInt(b.round) === ronda && b.signature === firma);
    const r = revisarRecibo(leido.recibo, red.testigos({ firmaVale, avisos: red.avisos, estado: red.estado(), ahora: 2n ** 70n }));

    const malas = c.participation_problems ?? [];
    const sinNumero = red.red.batches.some((b) => b.selected === null);
    // Sin el cierre nunca es verde (§13.2, paso 9), aunque la red diga que sigue abierto.
    const faltas = [...(sinNumero ? ["sin-resultado"] : []), ...(c.final.closed ? [] : ["sin-cierre"])];
    expect(r.faltas.map((f) => f.tipo)).toEqual(faltas);
    expect([...new Set(r.problemas.map((p) => p.paso))]).toEqual(malas.length > 0 ? [8] : []);
    expect(r.color).toBe(malas.length > 0 ? "rojo" : faltas.length > 0 ? "amarillo" : "verde");

    // Los mismos dueños que dan los casos, con lo que se resolvió solo en la última tanda.
    const duenos = c.final.batches.map((b) => [...b.owners]);
    for (const x of c.participation_repeats ?? []) duenos[x.batch - 1]?.splice(x.prize, 1, x.to);
    expect(r.tandas.filter((t) => t.elegidas !== null).map((t) => t.premios.map((p) => p.linea))).toEqual(duenos);
    expect(r.evento?.cerrado !== null).toBe(c.final.closed);
  });

  it("si falta la firma de una tanda y el sello que sigue la trae, sale de ahí", () => {
    let cuantos = 0;
    for (const c of abiertos) {
      const red = rehacer(c);
      const entero = red.recibo();
      // En algunos casos el número ya estaba grabado y la que viene es la de otra ronda: el contrato no la mira.
      const sello = c.steps.find((p) => p.expect.ok && p.seal?.prev_signature && comprimida(p.seal.prev_signature) === entero.tandas[p.seal.batch - 2]?.firma)?.seal;
      if (!sello) continue;
      const sin = entero.tandas.map((t, i): TandaDelRecibo => (i === sello.batch - 2 ? { ...t, firma: null } : t));
      // El sobre del sello que sigue puede venir en el recibo o en el historial.
      const pelado = sin.map((t): TandaDelRecibo => ({ ...t, sello: t.sello && { hash: t.sello.hash } }));
      for (const tandas of [sin, pelado]) {
        const r = revisarRecibo({ ...entero, tandas }, red.testigos());
        const bueno = revisarRecibo({ ...entero, tandas: tandas === sin ? entero.tandas : pelado.map((t, i) => ({ ...t, firma: entero.tandas[i]?.firma ?? null })) }, red.testigos());
        expect(r.firmas).toHaveLength(entero.tandas.filter((t) => t.firma !== null).length);
        expect([c.name, r]).toEqual([c.name, bueno]);
      }
      cuantos += 1;
    }
    expect(cuantos).toBeGreaterThan(0);
  });

  it("las firmas se comprueban de a una: quien las mira en otro hilo tiene un tope por cada una", async () => {
    const c = abiertos.find((x) => x.name === "two-batches-absent-in-tap-order");
    if (!c) throw new Error("falta el caso");
    const red = rehacer(c);
    let ahora = 0;
    let aLaVez = 0;
    let vistas = 0;
    const verificar = async (): Promise<boolean> => {
      vistas += 1;
      ahora += 1;
      aLaVez = Math.max(aLaVez, ahora);
      await Promise.resolve();
      ahora -= 1;
      return true;
    };
    await revisarConFirmas(red.recibo(), red.testigos(), verificar);
    expect({ vistas, aLaVez }).toEqual({ vistas: 2, aLaVez: 1 });
  });

  it("comprobando de verdad las firmas da lo mismo, y con una de otra ronda da rojo por la firma", async () => {
    const c = abiertos.find((x) => x.name === "two-batches-absent-in-tap-order");
    if (!c) throw new Error("falta el caso");
    const red = rehacer(c);
    const verificar = async (ronda: number, firma: string): Promise<boolean> => verifyRound(ronda, firma);
    const { firmaVale: _, ...testigos } = red.testigos();
    const buena = await revisarConFirmas(red.recibo(), testigos, verificar);
    expect(buena).toEqual(revisarRecibo(red.recibo(), red.testigos()));
    expect(buena.color).toBe("verde");

    const recibo = red.recibo();
    const [primera, segunda] = recibo.tandas;
    if (!primera || !segunda) throw new Error("faltan tandas");
    const cambiada = await revisarConFirmas({ ...recibo, tandas: [{ ...primera, firma: segunda.firma }, segunda] }, testigos, verificar);
    expect(cambiada.problemas).toMatchObject([{ paso: 5, tipo: "firma", parte: 1 }]);

    // Quien no puede contestar no hace caer a nadie.
    const caida = await revisarConFirmas(recibo, testigos, () => Promise.reject(new Error("sin red")));
    expect(caida).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "firma-sin-mirar" }, { tipo: "firma-sin-mirar" }] });
  });
});

/**
 * Las llamadas que el contrato rechaza, puestas en un recibo como si hubieran pasado (§13.2, paso 3). Rehacer el evento tiene que dar
 * el mismo error que los casos. Las de grabar un número no van: el recibo no trae esa transacción, trae la firma.
 */
describe("una llamada que el contrato rechaza", () => {
  const firmaVale = (ronda: bigint, firma: string): boolean => casos.beacons.some((b) => BigInt(b.round) === ronda && b.signature === firma);

  function conLaRechazada(c: Caso, i: number): { recibo: Recibo; hash: string; red: RedDeMentira } {
    const paso = c.steps[i] as Paso;
    const red = rehacer({ ...c, steps: c.steps.slice(0, i) });
    const suelta: TandaDelRecibo = { sello: null, firma: null, etiquetas: null, sal: null };
    if (paso.open) {
      const args = aperturaDe(paso.open);
      const tx = red.laRechazada({ metodo: "open", args }, args.time);
      const tandas = args.first ? [suelta] : [];
      return { recibo: { red: "testnet", contrato: red.contrato, organiza: args.organizer, clave: args.key, lista: [], apertura: tx, tandas, cierre: null }, hash: tx.hash, red };
    }
    // Con la firma de cada tanda que ya nació, aunque la red no la tuviera grabada.
    const recibo = red.recibo();
    const tandas = recibo.tandas.map((t, k) => ({ ...t, firma: t.firma ?? casos.beacons.find((b) => BigInt(b.round) === red.red.batches[k]?.round)?.signature ?? null }));
    if (paso.seal) {
      const { time, ...args } = tandaDe(paso.seal);
      const tx = red.laRechazada({ metodo: "seal", id: red.numero, args }, time);
      return { recibo: { ...recibo, tandas: [...tandas, { ...suelta, sello: tx }] }, hash: tx.hash, red };
    }
    const { by, time, opened_at, batches, absent } = paso.close as NonNullable<Paso["close"]>;
    const tx = red.laRechazada({ metodo: "close", id: red.numero, args: { by, openedAt: BigInt(opened_at), batches, absent } }, BigInt(time));
    return { recibo: { ...recibo, tandas, cierre: tx }, hash: tx.hash, red };
  }

  /** Lo que el recibo delata con otro nombre: antes de rehacer la llamada ya se ve que no es de ahí. */
  const CON_OTRO_NOMBRE: { readonly [llamada: string]: TipoDeProblema } = {
    "seal WrongBatch": "tanda-salteada",
    "seal EventClosed": "fuera-de-orden",
    "close WrongBatch": "menos-tandas",
    "close NotFound": "otra-apertura",
  };
  /** Lo que solo sabe la red: si el evento ya estaba abierto o cerrado, y si el número anterior ya estaba grabado. */
  const SOLO_LA_RED = ["open EventExists", "seal PreviousNotDrawn", "seal InvalidSignature", "seal sin error", "close EventClosed", "close PreviousNotDrawn"];

  const rechazadas = eventos.flatMap((c) =>
    c.steps.flatMap((p, i) => (p.expect.ok || p.draw ? [] : [{ c, i, nombre: `${c.name}, llamada ${i + 1}`, metodo: p.open ? "open" : p.seal ? "seal" : "close", error: p.expect.error ?? "sin error" }])),
  );
  // Sin una apertura que haya pasado no hay recibo donde poner la llamada.
  const conRecibo = rechazadas.filter(({ c, i, metodo }) => metodo === "open" || c.steps.slice(0, i).some((p) => p.open && p.expect.ok));

  it("están todas, salvo las tres que no tienen ninguna apertura antes", () => {
    expect(conRecibo.length).toBeGreaterThan(100);
    expect(rechazadas.filter((x) => !conRecibo.includes(x)).map((x) => `${x.metodo} ${x.error}`)).toEqual(["seal NotFound", "seal NotFound", "close NotFound"]);
  });

  it.each(conRecibo.map((x) => [x.nombre, `${x.metodo} ${x.error}`, x] as const))("%s: %s", (_nombre, llamada, { c, i, error }) => {
    const { recibo, hash, red } = conLaRechazada(c, i);
    const sinHistorial = revisarRecibo(recibo, red.testigos({ firmaVale, historial: new Map() }));
    // Uno de los casos cuenta casi cuatro mil trescientos millones de personas en la tanda 1, y no hay lista que las tenga: se para ahí.
    const sinLineas = red.red.batches.some((b) => b.count > recibo.lista.length);
    if (SOLO_LA_RED.includes(llamada)) expect(sinHistorial.color).not.toBe("verde");
    else {
      const otro = sinLineas ? "lista-cantidad" : CON_OTRO_NOMBRE[llamada];
      expect(sinHistorial.problemas[0]).toMatchObject(otro === undefined ? { paso: 3, tipo: "no-pasa", detalle: error } : { tipo: otro });
      expect(sinHistorial.color).toBe("rojo");
    }
    // Si el historial la tiene, dice que falló, y no hace falta nada más.
    const fallo = { salioBien: false, bloque: red.bloque, hora: 1n };
    const conHistorial = revisarRecibo(recibo, red.testigos({ firmaVale, historial: new Map([...red.historial, [hash, fallo]]) }));
    expect(conHistorial.problemas[0]).toMatchObject(sinLineas ? { tipo: "lista-cantidad" } : { paso: 2, tipo: "transaccion-fallida" });
  });
});
