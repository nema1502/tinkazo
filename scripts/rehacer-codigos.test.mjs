import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { check, codeOf } from "./rehacer-codigos.mjs";

const read = (path) => readFileSync(path, "utf8");
const vectors = () => JSON.parse(read("docs/vectors-codigos.json"));

describe("la segunda cuenta de la lista con códigos", () => {
  it("no importa nada del proyecto ni de afuera, solo lo que trae Node", () => {
    const from = [...read("scripts/rehacer-codigos.mjs").matchAll(/ from "([^"]+)"/g)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(2);
    expect(from.filter((x) => !x.startsWith("node:"))).toEqual([]);
  });

  it("da lo mismo que el módulo en todos los casos", () => {
    const { compared, problems } = check(vectors());
    expect(problems).toEqual([]);
    expect(compared).toBeGreaterThanOrEqual(40);
  });

  it("nota un código, un orden, una huella, un rechazo y un comprobante cambiados", () => {
    const changes = [
      (v) => (v.codes[0].code = v.codes[1].code),
      (v) => (v.lists[1].lines = [...v.lists[1].lines].sort()),
      (v) => (v.generated[0].hash = "ab".repeat(32)),
      (v) => (v.openings[2].opens = true),
      (v) => (v.invalid[0].reason = "bad-salt"),
      (v) => (v.rejected[0].reason = "too-few"),
      (v) => (v.receipts[0].lines[0].state = "wrong"),
      (v) => v.receipts[1].problems.pop(),
      // Dos que se llaman igual, sin decir que son dos personas.
      (v) => delete v.lists.find((l) => l.sameName).sameName,
      // Con su sal, sin decir que se corrige la lista.
      (v) => delete v.lists[0].correcting,
      (v) => (v.rejected.find((r) => r.reason === "salt-given").correcting = true),
      // Una entrada sin forma que pasa a no decirse.
      (v) => v.receipts.find((r) => r.problems.some((p) => p.kind === "malformed" && p.at === 0)).problems.shift(),
    ];
    for (const change of changes) {
      const v = vectors();
      change(v);
      expect(check(v).problems).toHaveLength(1);
    }
  });

  it("medio emoji suelto no vale, y el ejemplo del documento da lo que dice", () => {
    expect(codeOf("Ana \ud83c", "00".repeat(16))).toEqual({ reason: "broken-text" });
    const [, name, salt, code] = /"([^"]+)" con la sal `([0-9a-f]{32})` da `([0-9A-Z]{32})`/.exec(read("docs/lista-con-codigos.md"));
    expect(codeOf(name, salt).code).toBe(code);
  });
});
