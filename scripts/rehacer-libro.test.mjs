import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { basesText, noteHash, noteText, readBases } from "../src/protocol/v3/libro.ts";
import { onePerPersonWords, ruleWords, wholeOrderWords } from "../src/protocol/v3/reglas.ts";
import { casos } from "./lib/libro/casos.ts";
import { NEEDS_THE_NETWORK } from "../src/protocol/v3/rehacer-del-libro.ts";
import { check } from "./rehacer-libro.mjs";

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const guardados = () => JSON.parse(leer("../docs/vectors-libro.json"));

describe("los casos del libro numerado", () => {
  it("la segunda cuenta, hecha desde la norma, da lo mismo en todos", () => {
    const { compared, problems } = check(guardados());
    expect(problems).toEqual([]);
    expect(compared).toBeGreaterThan(300);
  });

  it("el módulo sigue dando los casos guardados", () => {
    expect(JSON.parse(JSON.stringify(casos()))).toEqual(guardados());
  });

  it("están las tres reglas con 2, 300 y 1.000 renglones", () => {
    const hay = new Set(guardados().draws.map((d) => `${d.bases.rule.name} ${d.expect.count}`));
    for (const regla of ["pick", "split", "seats"]) for (const n of [2, 300, 1_000]) expect(hay).toContain(`${regla} ${n}`);
  });

  it("nota un caso cambiado", () => {
    const cambios = [
      (v) => (v.series[0].key = v.series[1].key),
      (v) => v.list_order[0].ordered.reverse(),
      (v) => (v.draws[3].expect.assigned.all[0].line += 1),
      (v) => (v.draws[15].expect.waiting.sha256 = "00".repeat(32)),
      (v) => (v.draws[4].unable = []),
      (v) => (v.draws[7].bases.rule.reserved[0].places = 2),
      (v) => (v.notes[0].hash = v.notes[1].hash),
    ];
    for (const cambiar of cambios) {
      const v = guardados();
      cambiar(v);
      expect(check(v).problems.length, String(cambiar)).toBeGreaterThan(0);
    }
  });
});

describe("la norma dice lo que hace el código", () => {
  const norma = leer("../docs/libro-numerado.md");
  const ejemplos = [...norma.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => m[1]);

  it("las bases y la nota de ejemplo valen, letra por letra", () => {
    const [bases, nota] = ejemplos;
    expect(readBases(bases)).toMatchObject({ series: "Bonos 2027", number: 3, lines: 520, rule: { name: "pick", places: 25 } });
    const n = { kind: "void", number: 3, reason: "La lista no tenía a todos", replacedBy: 4 };
    expect(noteText("Bonos 2027", n)).toBe(nota);
    expect(guardados().notes[0].hash).toBe(noteHash("Bonos 2027", n));
  });

  it("las palabras de cada regla son las de la tabla", () => {
    const reservas = { es: "2 para hermanos", en: "2 for hermanos" };
    for (const lang of ["es", "en"]) {
      const enLaTabla = (texto) => expect(norma).toContain(`| ${texto} |`);
      enLaTabla(ruleWords({ name: "pick", places: 1 }, lang));
      enLaTabla(ruleWords({ name: "pick", places: 9 }, lang).replace("9", "N"));
      enLaTabla(ruleWords({ name: "split", into: ["a", "b"] }, lang).replace("a, b.", "SALAS."));
      enLaTabla(ruleWords({ name: "seats", places: 9, reserved: [{ group: "hermanos", places: 2 }] }, lang).replace("9", "N").replace(reservas[lang], "RESERVAS"));
      enLaTabla(onePerPersonWords(lang));
      enLaTabla(wholeOrderWords(lang));
      const { words } = JSON.parse(basesText({ lang, series: "Bonos 2027", number: 1, what: "Un bono", register: { total: 2, leftOut: [] }, lines: 2, rule: { name: "pick", places: 1 } })).if_no_number;
      enLaTabla(words);
    }
  });

  it("nombra cada código que piden los casos", () => {
    const v = guardados();
    const codigos = new Set([...v.bad_series.map((c) => c.error), ...v.bad_lists.map((c) => c.trouble), ...v.bad_rules.map((c) => c.problem), ...v.bad_bases.map((c) => c.error)]);
    expect(codigos.size).toBeGreaterThan(14);
    for (const c of codigos) expect(norma).toContain(`\`${c}\``);
  });

  it("los casos tienen lugares vacíos, destinos vacíos y grupos sin reserva", () => {
    const { draws } = guardados();
    expect(draws.some((d) => d.expect.vacant > 0)).toBe(true);
    expect(draws.some((d) => d.expect.groups_without_reserve.length > 0)).toBe(true);
    // Con dos se nota el orden: el de la lista, que acá no es el alfabético.
    expect(draws.map((d) => d.expect.groups_without_reserve)).toContainEqual(["traslado", "hermanos"]);
  });

  it("manda comparar la ronda con la red: otra hora, con la misma lista, da otro resultado", () => {
    expect(norma).toContain("**La ronda de su tanda**");
    expect(norma).not.toContain("u otra hora se cae ahí");
    // La hora de la apertura no alcanza: se puede abrir sin sellar, y sellar después.
    expect(norma).not.toContain("o la hora del bloque en que se abrió");
    expect(norma).toContain("**No sirve comparar la hora en que se abrió.**");
  });

  it("unas bases con cada motivo dentro de su tope valen, aunque sumados pasen de 1.000 bytes", () => {
    const { good_bases: buenas } = guardados();
    const motivos = buenas.flatMap((c) => readBases(c.text).register.leftOut.map((l) => Buffer.byteLength(l.why)));
    expect(motivos).toEqual([1_000, 1_000]);
  });

  it("dice cómo saber que un comprobante es el del número N, y las seis cosas que faltan comprobar", () => {
    expect(norma).toContain("### El comprobante de un número");
    expect(norma).toContain("**Un comprobante verde puede ser de otro evento.**");
    expect(NEEDS_THE_NETWORK).toHaveLength(6);
    for (const x of NEEDS_THE_NETWORK) expect(norma).toContain(`\`${x}\``);
    expect(norma).toContain("**La carpeta no sabe si el número está anulado.**");
  });

  it("dice qué color da cada cosa que tienen las bases, y un número anulado", () => {
    const parte = norma.slice(norma.indexOf("**Lo que cambia el color.**"), norma.indexOf("**Las ausencias**"));
    for (const x of ["of-another-number", "not-the-sealed-ones", "unreadable", "missing", "could-not-look", "not-compared", "not-a-list-of-the-book", "short-tail"]) expect(parte).toContain(`\`${x}\``);
    expect(parte).toContain("anulado");
  });

  it("para saber que no está anulado pide también que no falte leer ninguna nota", () => {
    const parte = norma.slice(norma.indexOf("- **Que no esté anulado**"), norma.indexOf("Si una no da, la carpeta"));
    for (const x of ["mustLookFurther", "mayHaveNotes", "cannot-tell"]) expect(parte).toContain(`\`${x}\``);
  });

  it("nombra los ocho estados y los tres motivos de no saber", () => {
    for (const x of ["free", "opened-not-sealed", "sealed-waiting", "sealed-not-recorded", "drawn-not-closed", "drawn-once", "could-draw-more", "unknown", "could-not-look", "already-gone", "does-not-add-up"]) expect(norma).toContain(`\`${x}\``);
  });
});
