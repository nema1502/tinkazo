import { describe, expect, it } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import vectors from "../../../docs/vectors-v3.json";
import { listHash } from "../canonical";
import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes } from "@noble/hashes/utils.js";
import {
  EventV3,
  FLAG_DURABLE_KEY,
  FLAG_EVERYONE_ROUNDS,
  absenceNotices,
  arrivalsHash,
  bareArrivals,
  crowdedGroups,
  endNotice,
  groupsByLine,
  listProblems,
  metaFits,
  numberedLabel,
  oddParticipations,
  participationProblems,
  prizeLabel,
  prizeNotices,
  repeatNotices,
  retireNotices,
  returnNotices,
  roundTimeOf,
  selectedBy,
  singleDrawNotice,
  termsNotice,
  undrawnNotices,
  type OpenArgs,
  type SealArgs,
} from "./index";

/** Lo que da rojo o amarillo al comprobar un evento ya rehecho (docs/protocolo-v3.md §13.2). */

const T0 = 1_789_568_265n;
const R0 = 32_254_977n;
const R1 = 32_255_827n;
const { organizer } = vectors.accounts;
const program = "07".repeat(32);
const signatureOf = (round: bigint): Uint8Array => {
  const b = vectors.beacons.find((x) => BigInt(x.round) === round);
  if (!b) throw new Error("falta la firma");
  return hexToBytes(b.signature_uncompressed);
};

/** Un evento abierto a `T0`. La clave cambia quiénes salen. */
function opened(key: number, maxBatches = 0, over: Partial<OpenArgs> = {}): EventV3 {
  const event = new EventV3();
  const got = event.open({
    organizer,
    key: key.toString(16).padStart(64, "0"),
    devices: [],
    flags: FLAG_EVERYONE_ROUNDS,
    maxBatches,
    notBefore: 0n,
    endsAt: T0 + 43_200n,
    tailDays: 7,
    time: T0,
    validUntil: T0 + 240n,
    meta: "",
    terms: "00".repeat(32),
    listLock: null,
    ...over,
  });
  expect(got.ok).toBe(true);
  return event;
}
const seal = (event: EventV3, list: readonly string[], over: Partial<SealArgs> = {}): void => {
  const batch = event.batches.length + 1;
  const time = batch === 1 ? T0 : roundTimeOf(R1) - 30n;
  const got = event.seal({
    batch,
    by: organizer,
    time,
    validUntil: time + 240n,
    addCount: batch === 1 ? list.length : 0,
    addHash: batch === 1 ? bytesToHex(listHash([...list])) : "00".repeat(32),
    retire: [],
    absent: [],
    prizes: 1,
    alternates: 0,
    pool: "remaining",
    when: { now: 30 },
    program,
    meta: "",
    ...over,
  });
  expect(got.ok, JSON.stringify(got, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v))).toBe(true);
};
const draw = (event: EventV3): readonly number[] => {
  const b = event.batches[event.batches.length - 1];
  if (!b) throw new Error("no hay tanda");
  const got = event.draw({ batch: b.batch, time: roundTimeOf(b.round), signature: signatureOf(b.round) });
  if (!got.ok) throw new Error(got.error);
  return got.selected;
};
const close = (event: EventV3, absent: number[] = [], time = T0 + 40_000n): void => {
  expect(event.close({ by: organizer, time, openedAt: T0, batches: event.batches.length, absent }).ok).toBe(true);
};
/** El primer evento, probando claves, cuya tanda 1 elige lo que se busca. */
function search(list: readonly string[], over: Partial<SealArgs>, wanted: (selected: readonly number[]) => boolean): { event: EventV3; selected: readonly number[] } {
  for (let key = 1; key < 400; key++) {
    const event = opened(key);
    seal(event, list, over);
    const selected = draw(event);
    if (wanted(selected)) return { event, selected };
  }
  throw new Error("ninguna clave da eso");
}

describe("protocolo v3: la lista del recibo contra lo sellado", () => {
  const list = ["Ana Quispe", "Beto Salas", "Nora Rojas"];
  const salt = "5a".repeat(32);
  const event = opened(1);
  seal(event, list);
  draw(event);
  seal(event, list, { addCount: 1, addHash: bytesToHex(arrivalsHash(["Lía Condori"], salt)) });
  const whole = [...list, "Lía Condori"];
  const salts = new Map([[2, salt]]);

  it("con la lista y la sal que se sellaron no hay nada que decir", () => {
    expect(listProblems(whole, event, salts)).toEqual([]);
  });

  it("una persona de más, una de menos, otra o alguien dos veces da rojo", () => {
    expect(listProblems([...whole, "Zoe Mamani"], event, salts)).toEqual([{ kind: "count", sealed: 4, lines: 5 }]);
    expect(listProblems(list, event, salts)).toEqual([{ kind: "count", sealed: 4, lines: 3 }]);
    expect(listProblems([...list, "Zoe Mamani"], event, salts)).toEqual([{ kind: "commitment", batch: 2 }]);
    // Cada tanda se rehace desde la huella sellada de la anterior: el rojo es de la que está cambiada.
    expect(listProblems(["Ana Quispe", "Nora Rojas", "Beto Salas", "Lía Condori"], event, salts)).toEqual([{ kind: "commitment", batch: 1 }]);
    expect(listProblems([...list, "Ana Quispe"], event, salts)).toContainEqual({ kind: "not-canonical" });
  });

  it("sin la sal del recibo, o con otra, la huella de esa tanda no da", () => {
    expect(listProblems(whole, event)).toEqual([{ kind: "commitment", batch: 2, missingSalt: true }]);
    expect(listProblems(whole, event, new Map([[2, "5b".repeat(32)]]))).toEqual([{ kind: "commitment", batch: 2 }]);
  });
});

describe("protocolo v3: la sal de cada tanda por separado", () => {
  const list = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Zoe Mamani"];
  const [s2, s3] = ["5a".repeat(32), "6b".repeat(32)];
  /** Tres tandas: en la 2 llega Lía y en la 3, Iván. */
  const night = (salt2: string | null): EventV3 => {
    const event = opened(1);
    seal(event, list);
    draw(event);
    seal(event, list, { addCount: 1, addHash: bytesToHex(salt2 === null ? listHash(["Lía Condori"]) : arrivalsHash(["Lía Condori"], salt2)) });
    draw(event);
    const time = roundTimeOf(R1);
    seal(event, list, { time, validUntil: time + 240n, addCount: 1, addHash: bytesToHex(arrivalsHash(["Iván Rocha"], s3)) });
    return event;
  };
  const whole = [...list, "Lía Condori", "Iván Rocha"];

  it("si falta la sal de una tanda, el rojo es de esa sola y la que sigue se comprueba igual", () => {
    const event = night(s2);
    expect(listProblems(whole, event, new Map([[2, s2], [3, s3]]))).toEqual([]);
    expect(listProblems(whole, event, new Map([[3, s3]]))).toEqual([{ kind: "commitment", batch: 2, missingSalt: true }]);
    // La que sigue no queda perdonada: con otra persona, también da rojo.
    expect(listProblems([...list, "Lía Condori", "Otra Persona"], event, new Map([[3, s3]]))).toEqual([
      { kind: "commitment", batch: 2, missingSalt: true },
      { kind: "commitment", batch: 3 },
    ]);
    expect(listProblems(whole, event, new Map([[2, "no es una sal"], [3, s3]]))).toEqual([{ kind: "commitment", batch: 2 }]);
  });

  it("una tanda con gente nueva cuya huella da sin sal va en amarillo, no en rojo", () => {
    const event = night(null);
    const salts = new Map([[3, s3]]);
    expect(listProblems(whole, event, salts)).toEqual([]);
    expect(bareArrivals(whole, event, salts)).toEqual([2]);
    // Con su sal, o si la huella tampoco da así, no hay nada que avisar.
    expect(bareArrivals(whole, night(s2), new Map([[2, s2], [3, s3]]))).toEqual([]);
    expect(bareArrivals(whole, night(s2), salts)).toEqual([]);
  });
});

describe("protocolo v3: lo que se fija al abrir", () => {
  it("las bases tienen que dar la huella de la apertura", () => {
    const terms = new TextEncoder().encode("Se espera 10 minutos a quien salga. Si no viene, pasa al suplente.");
    const event = opened(1, 0, { terms: bytesToHex(sha256(terms)) });
    expect(termsNotice(event, terms)).toBeNull();
    expect(termsNotice(event, new TextEncoder().encode("Se espera 30 segundos."))).toBe("mismatch");
    expect(termsNotice(event, null)).toBe("missing");
    // Sin bases anunciadas no falta nada, y unas que aparecen después no son las de la apertura.
    expect(termsNotice(opened(1), null)).toBeNull();
    expect(termsNotice(opened(1), terms)).toBe("mismatch");
    expect(() => termsNotice(new EventV3(), null)).toThrow(RangeError);
  });

  it("un solo sorteo pide la clave durable y una sola tanda, las dos", () => {
    expect(singleDrawNotice(opened(1, 1, { flags: FLAG_DURABLE_KEY }))).toBeNull();
    expect(singleDrawNotice(opened(1, 0, { flags: FLAG_DURABLE_KEY }))).toEqual({ durable: true, maxBatches: 64 });
    expect(singleDrawNotice(opened(1, 1))).toEqual({ durable: false, maxBatches: 1 });
  });

  it("el texto corto se mide en los bytes de la red, no en el texto ya leído", () => {
    // 54 bytes que no son UTF-8 entran. Leídos con reemplazo ocupan 162 y no entrarían.
    const metaRaw = new Uint8Array(54).fill(0xff);
    const meta = new TextDecoder().decode(metaRaw);
    expect([metaFits(meta), metaFits(metaRaw), metaFits(new Uint8Array(160)), metaFits(new Uint8Array(161))]).toEqual([false, true, true, false]);
    const event = opened(1, 0, { meta, metaRaw });
    seal(event, ["Ana Quispe", "Beto Salas"], { meta, metaRaw });
    expect(event.batches).toHaveLength(1);
    // Y al revés: un texto corto a la vista no tapa unos bytes de más.
    const sealed = opened(1);
    const over = { batch: 1, by: organizer, time: T0, validUntil: T0 + 240n, addCount: 2, addHash: program, retire: [], absent: [], prizes: 1, alternates: 0 };
    const got = sealed.seal({ ...over, pool: "remaining", when: { now: 30 }, program, meta: "", metaRaw: new Uint8Array(161) });
    expect(got).toMatchObject({ ok: false, error: "MetaTooLong" });
  });
});

describe("protocolo v3: lo que falta en un recibo", () => {
  const list = Array.from({ length: 12 }, (_, i) => `Persona ${i + 1}`);

  it("sin el cierre nunca es verde a secas, y con el tope de tandas alcanzado la duda es otra", () => {
    const event = opened(1);
    seal(event, list);
    draw(event);
    expect(endNotice(event)).toEqual({ batches: 1, moreBatches: true });
    close(event);
    expect(endNotice(event)).toBeNull();
    const single = opened(1, 1);
    seal(single, list);
    expect(endNotice(single)).toEqual({ batches: 1, moreBatches: false });
    expect(endNotice(new EventV3())).toBeNull();
  });

  it("una tanda sin su resultado aparece desde que nace su número", () => {
    const event = opened(1);
    seal(event, list);
    expect(undrawnNotices(event, roundTimeOf(R0) - 1n)).toEqual([]);
    expect(undrawnNotices(event, roundTimeOf(R0))).toEqual([1]);
    // Su resultado existe igual: sale de la firma, comprimida como en el recibo o entera, y es el que después se graba.
    const b = event.batches[0];
    const beacon = vectors.beacons.find((x) => BigInt(x.round) === R0);
    if (!b || !beacon) throw new Error("falta la tanda o la firma");
    const known = selectedBy(b, hexToBytes(beacon.signature));
    expect(b.selected).toBeNull();
    expect(known).toEqual(selectedBy(b, signatureOf(R0)));
    expect(selectedBy(b, signatureOf(R1))).toBeNull();
    expect(selectedBy(b, new Uint8Array(48))).toBeNull();
    expect(selectedBy(b, new Uint8Array(47))).toBeNull();
    expect(draw(event)).toEqual(known);
    expect(undrawnNotices(event, roundTimeOf(R0) + 999n)).toEqual([]);
  });

  it("cada ausencia dice cuánto después del número se declaró", () => {
    const event = opened(1);
    seal(event, list, { alternates: 2 });
    draw(event);
    close(event, [0], roundTimeOf(R0) + 7_200n);
    expect(absenceNotices(event).map((n) => n.secondsAfter)).toEqual([7_200n]);
  });
});

describe("protocolo v3: la misma persona dos veces", () => {
  it("la línea sin sufijo es del grupo de su nombre si otra lo lleva", () => {
    expect(groupsByLine(["Ana Quispe", "Beto Salas", "Ana Quispe (1/2)", "Beto Salas Rojas", "Lía (3/2)"])).toEqual(["Ana Quispe", null, "Ana Quispe", null, null]);
    for (const c of vectors.participation_lists) expect(groupsByLine(c.list)).toEqual(c.groups);
  });

  it("avisa un grupo de más de diez líneas", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Ana Quispe (${i + 1}/10)`);
    expect(crowdedGroups([...ten, "Beto Salas"])).toEqual([]);
    expect(crowdedGroups([...ten, "Ana Quispe"])).toEqual([{ group: "Ana Quispe", lines: 11 }]);
  });

  it("avisa una participación mal escrita, que no forma grupo y da chances de más", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `Ana Quispe (${i + 1}/11)`);
    expect(groupsByLine(eleven)).toEqual(eleven.map(() => null));
    expect(oddParticipations([...eleven, "Beto Salas"])).toEqual(eleven.map((_, line) => ({ line, name: "Ana Quispe" })));
    expect(crowdedGroups(eleven)).toEqual([{ group: "Ana Quispe", lines: 11 }]);
    const written = ["Lía (01/2)", "Lía (3/2)", "Lía (0/2)", "Lía (1/2)", "Lía (1/2) ", "Lía (vecina)", "Lía (1/2/3)", "Lía (a/2)", "Lía (/2)", "(1/11)"];
    expect(oddParticipations(written).map((o) => o.line)).toEqual([0, 1, 2]);
  });

  it("quien se retiró vuelve con su marca sin aviso, y quien ganó o seguía jugando se avisa", () => {
    const names = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori"];
    for (const [name, retire, notices] of [
      ["Ana Quispe 2", [0], []],
      ["Ana Quispe 2", [], [{ batch: 2, line: 4, of: 0, won: false }]],
      ["Beto Salas 2", [], [{ batch: 2, line: 4, of: 1, won: true }]],
      // Retirar la línea que ganó no la vuelve a habilitar con otro nombre.
      ["Beto Salas 2", [1], [{ batch: 2, line: 4, of: 1, won: true }]],
      ["Beto Salas 3 (1/2)", [], [{ batch: 2, line: 4, of: 1, won: true }]],
      ["Zoe Mamani 2", [], []],
      ["Ana Quispe 1", [], []],
      ["Ana Quispe 02", [], []],
    ] as const) {
      // Beto gana la tanda 1, y en la 2 llega alguien.
      const { event } = search(names, {}, (s) => s[0] === 1);
      seal(event, names, { addCount: 1, addHash: bytesToHex(listHash([name])), retire: [...retire] });
      expect(returnNotices([...names, name], event), `${name} ${retire.join()}`).toEqual(notices);
    }
    // Dos personas que ya estaban en la primera lista no son nadie que vuelve.
    const both = opened(1);
    seal(both, ["Ana Quispe", "Ana Quispe 2", "Beto Salas"]);
    expect(returnNotices(["Ana Quispe", "Ana Quispe 2", "Beto Salas"], both)).toEqual([]);
  });

  const list = ["Nora Rojas (1/3)", "Nora Rojas (2/3)", "Nora Rojas (3/3)", "Ana Quispe", "Beto Salas", "Lía Condori"];
  const nora = (x: number | undefined): boolean => x !== undefined && x < 3;

  it("en la última tanda se queda con el premio más alto, y el otro pasa al suplente que sigue", () => {
    const { event, selected } = search(list, { prizes: 2, alternates: 2 }, (s) => nora(s[0]) && nora(s[1]) && !nora(s[2]));
    expect(repeatNotices(list, event)).toEqual([{ batch: 1, prize: 1, line: selected[1], to: selected[2] }]);
    expect(participationProblems(list, event)).toEqual([]);
    // Con la ausencia declarada en el cierre ya no hay nada que resolver.
    close(event, [1]);
    expect(repeatNotices(list, event)).toEqual([]);
    // Y esa ausencia no es de alguien que faltó: ya había ganado en esta tanda. Solo se sabe con la lista.
    expect(absenceNotices(event, list).map((n) => n.repeated)).toEqual([true]);
    expect(absenceNotices(event)[0]).not.toHaveProperty("repeated");
  });

  it("la ausencia de quien no tiene otro premio es una ausencia, también con participaciones", () => {
    const { event } = search(list, { prizes: 2, alternates: 1 }, (s) => nora(s[0]) && !nora(s[1]) && !nora(s[2]));
    close(event, [0]);
    expect(absenceNotices(event, list)[0]).not.toHaveProperty("repeated");
  });

  it("si el suplente también es ella, sigue el otro, y sin suplentes queda sin dueño", () => {
    const three = search(list, { prizes: 2, alternates: 2 }, (s) => nora(s[0]) && nora(s[1]) && nora(s[2]));
    expect(repeatNotices(list, three.event).map((n) => [n.prize, n.line, n.to])).toEqual([
      [1, three.selected[1], three.selected[2]],
      [1, three.selected[2], three.selected[3]],
    ]);
    const alone = search(list, { prizes: 2 }, (s) => nora(s[0]) && nora(s[1]));
    expect(repeatNotices(list, alone.event).map((n) => n.to)).toEqual([null]);
  });

  it("en una tanda que no es la última, sin declararlo, sigue siendo rojo", () => {
    const { event, selected } = search(list, { prizes: 2, alternates: 1 }, (s) => nora(s[0]) && nora(s[1]));
    seal(event, list, { retire: [0, 1, 2].filter((x) => !selected.slice(0, 2).includes(x)) });
    expect(participationProblems(list, event)).toEqual([{ batch: 1, kind: "two-prizes", lines: [selected[0], selected[1]] }]);
    expect(repeatNotices(list, event)).toEqual([]);
  });

  it("retirar la línea sin sufijo de quien ganó es de una hermana, y no se avisa", () => {
    const mixed = ["Ana Quispe", "Ana Quispe (1/1)", "Beto Salas", "Nora Rojas", "Lía Condori"];
    const { event } = search(mixed, {}, (s) => s[0] === 1);
    seal(event, mixed, { retire: [0, 2] });
    expect(retireNotices(mixed, event).map((n) => n.line)).toEqual([2]);
  });
});

describe("protocolo v3: el mismo premio entre tandas", () => {
  it("la etiqueta lleva su número en el programa y en pantalla va sola", () => {
    expect(numberedLabel(4, " Taza ")).toBe("4. Taza");
    expect(prizeLabel("4. Taza")).toEqual({ number: 4, name: "Taza" });
    expect(prizeLabel("12. Vale de 1. nivel")).toEqual({ number: 12, name: "Vale de 1. nivel" });
    // Se recorta antes de leer el número, como en la huella: con espacios o sin ellos es el mismo premio.
    expect(prizeLabel("  4. Taza ")).toEqual({ number: 4, name: "Taza" });
    expect(prizeLabel("999999. Taza").number).toBe(999_999);
    expect(prizeLabel(" Taza ")).toEqual({ number: null, name: "Taza" });
    for (const plain of ["Taza", "4 Taza", "4.Taza", "04. Taza", "0. Taza", "4.", "1.5. Taza", "٤. Taza", "1234567. Taza"]) {
      expect(prizeLabel(plain), plain).toEqual({ number: null, name: plain });
    }
    for (const bad of [0, 1.5, 1_000_000]) expect(() => numberedLabel(bad, "Taza")).toThrow(RangeError);
  });

  const list = Array.from({ length: 12 }, (_, i) => `Persona ${i + 1}`);
  /** Dos tandas de un premio. En la segunda se declara si la primera quedó sin dueño. */
  const two = (vacant: boolean): EventV3 => {
    const event = opened(1);
    seal(event, list);
    draw(event);
    seal(event, list, { absent: vacant ? [0] : [] });
    draw(event);
    return event;
  };

  it("sortearlo de nuevo se avisa si ya tenía dueño, y no si había quedado sin dueño", () => {
    const labels = new Map([[1, ["1. Taza"]], [2, ["1. Taza"]]]);
    expect(prizeNotices(two(true), labels)).toEqual([]);
    expect(prizeNotices(two(false), labels)).toEqual([{ batch: 2, prize: 0, kind: "had-owner" }]);
    expect(prizeNotices(two(false), new Map([[1, ["1. Taza"]], [2, [" 1. Taza"]]]))).toEqual([{ batch: 2, prize: 0, kind: "had-owner" }]);
    // Otra taza lleva otro número.
    expect(prizeNotices(two(false), new Map([[1, ["1. Taza"]], [2, ["2. Taza"]]]))).toEqual([]);
  });

  it("avisa un número con otro nombre y una etiqueta sin número", () => {
    expect(prizeNotices(two(true), new Map([[1, ["1. Taza"]], [2, ["1. Celular"]]]))).toEqual([{ batch: 2, prize: 0, kind: "renamed" }]);
    expect(prizeNotices(two(true), new Map([[1, ["Taza"]], [2, ["2. Taza"]]]))).toEqual([{ batch: 1, prize: 0, kind: "unnumbered" }]);
    const single = opened(1);
    seal(single, list);
    expect(prizeNotices(single, new Map([[1, ["Taza"]]]))).toEqual([]);
  });

  it("de nuevo más de dos veces se avisa, aunque siempre quede sin dueño", () => {
    // Cuatro tandas del mismo premio: la original y tres de nuevo. Con dos números de verdad no alcanza, así que la
    // referencia recibe las tandas ya grabadas.
    const event = two(true);
    const [first, second] = event.batches;
    if (!first || !second) throw new Error("faltan tandas");
    const vacant = { prizes: 1, alternates: 0, selected: [0], owners: [null], consumed: 0 };
    const fake = {
      batches: [1, 2, 3, 4].map((batch) => ({ ...first, ...vacant, batch })),
      results: () => [1, 2, 3, 4].map((batch) => ({ batch, owners: [null], used: [0], vacant: [0] })),
    } as unknown as EventV3;
    const labels = new Map([1, 2, 3, 4].map((b) => [b, ["7. Bici"]] as const));
    expect(prizeNotices(fake, labels)).toEqual([{ batch: 4, prize: 0, kind: "many-times" }]);
  });
});
