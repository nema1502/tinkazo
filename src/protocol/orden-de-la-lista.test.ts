import { describe, expect, it } from "vitest";
import { inListOrder } from "./orden-de-la-lista";

const shuffled = <T>(xs: readonly T[], step: number): T[] => xs.map((_, i) => xs[(i * step) % xs.length] as T);

describe("el orden único de una lista", () => {
  it("las participaciones van por su número, no por sus letras", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Ana (${i + 1}/10)`);
    expect(inListOrder(shuffled(ten, 3))).toEqual(ten);
    expect([...ten].sort()[1]).toBe("Ana (10/10)");
  });

  it("la persona va antes que sus participaciones: «Ana» entera antes que «Ana B», que tiene un espacio en el mismo lugar", () => {
    expect(inListOrder(["Ana B", "Ana (2/2)", "Ana (1/2)"])).toEqual(["Ana (1/2)", "Ana (2/2)", "Ana B"]);
    expect(inListOrder(["Ana !", "Ana (1/2)", "Ana (2/2)"])).toEqual(["Ana (1/2)", "Ana (2/2)", "Ana !"]);
  });

  it("va por los bytes de UTF-8 y no por el orden de JavaScript, que pone un emoji antes que «ﬁ»", () => {
    const [ligature, emoji] = ["ﬁn", "😀n"] as const;
    expect([ligature, emoji].sort()).toEqual([emoji, ligature]);
    expect(inListOrder([emoji, ligature, "Ñandú", "Zoe", "ana"])).toEqual(["Zoe", "ana", "Ñandú", ligature, emoji]);
  });

  it("con grupo, el grupo es parte de la persona", () => {
    expect(inListOrder(["07 [b] (2/2)", "07 [b] (1/2)", "07 [a]"])).toEqual(["07 [a]", "07 [b] (1/2)", "07 [b] (2/2)"]);
  });

  it("la misma gente da la misma lista, venga como venga", () => {
    const lines = Array.from({ length: 97 }, (_, i) => `P-${i} ñ`);
    const one = inListOrder(lines);
    for (const step of [2, 5, 31, 96]) expect(inListOrder(shuffled(lines, step))).toEqual(one);
  });
});
