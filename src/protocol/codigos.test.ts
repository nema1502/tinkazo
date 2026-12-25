import { afterEach, describe, expect, it, vi } from "vitest";
import vectors from "../../docs/vectors-codigos.json";
import planilla from "./codigos.planilla.json";
import { canonicalList, listHash } from "./canonical";
import {
  CodeError,
  codeOf,
  codedList,
  compareUtf8,
  findCode,
  findPerson,
  givesCode,
  linesInOrder,
  newSalt,
  openLines,
  openedInReceipt,
  orderLines,
  organizerFile,
  readOrganizerFile,
  sameNameKey,
  shortCode,
  type OpenedLine,
  type PersonToCode,
} from "./codigos";
import { sha256 } from "@noble/hashes/sha2.js";
import { decodeProof, encodeProof, type Proof } from "./proof";
import { bytesToHex } from "./quicknet";
import { select } from "./select";
import { groupOf } from "./v3/participaciones";

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
/** Una sal que se repite en cada corrida: las pruebas no pueden depender del azar. */
const salt = (seed: string): string => bytesToHex(sha256(text(seed)).slice(0, 16));
const reasonOf = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof CodeError) return e.reason;
    throw e;
  }
  return "no falló";
};

/** Cuarenta personas con nombre y apellido, algunas con más chances. */
const FORTY: PersonToCode[] = ["Ana", "Beto", "Carla", "Dora", "Elmer", "Flora", "Gabriel", "Hilda"].flatMap((first, i) =>
  ["Quispe Mamani", "Rojas Vargas", "Paz Soldán", "Limachi Condori", "Núñez Flores"].map((last, j) => ({ name: `${first} ${last}`, chances: 1 + ((i + j) % 3), salt: salt(`${i}-${j}`) })),
);

afterEach(() => vi.restoreAllMocks());

describe("los casos de docs/vectors-codigos.json", () => {
  it("son por lo menos 25", () => {
    const { codes, invalid, lists, rejected, generated, openings, receipts } = vectors;
    expect(codes.length + invalid.length + lists.length + rejected.length + generated.length + openings.length + receipts.length).toBeGreaterThanOrEqual(25);
  });

  it.each(vectors.codes)("código: $what", (c) => {
    expect(codeOf(c.name, c.salt)).toBe(c.code);
  });

  it.each(vectors.invalid)("no vale: $what", (c) => {
    const name = c.name_utf16 ? String.fromCharCode(...c.name_utf16) : c.name;
    expect(reasonOf(() => codeOf(name, c.salt))).toBe(c.reason);
  });

  it.each(vectors.lists)("lista: $what", (c) => {
    const people = c.people as { name: string; chances: number; salt?: string }[];
    const sameName = "sameName" in c ? (c.sameName as "two-people") : "error";
    const linesFrom = (some: typeof people): string[] =>
      c.coded ? codedList(some, { sameName, correcting: c.correcting }).lines : linesInOrder(some.map((p) => ({ person: p.name, chances: p.chances })));
    const lines = linesFrom(people);
    expect(lines).toEqual(c.lines);
    // Llegue como llegue.
    expect(linesFrom([...people].reverse())).toEqual(c.lines);
    expect(bytesToHex(listHash(lines))).toBe(c.hash);
    // El protocolo la lee tal cual: ni un renglón menos.
    expect(canonicalList(lines.join("\n"))).toEqual(lines);
  });

  it.each(vectors.generated)("lista larga: $what", (c) => {
    const people = Array.from({ length: c.people }, (_, i) => ({ name: `Persona ${i + 1}`, chances: 1 + (i % c.chances_up_to), salt: salt(`${c.seed}\n${i + 1}`) }));
    const { lines, hashHex } = codedList(people, { correcting: true });
    expect([lines.length, lines[0], lines[lines.length - 1], hashHex]).toEqual([c.lines, c.first, c.last, c.hash]);
  });

  it.each(vectors.rejected)("lista que no vale: $what", (c) => {
    expect(reasonOf(() => codedList(c.people, { correcting: c.correcting }))).toBe(c.reason);
  });

  it.each(vectors.openings)("apertura: $what", (c) => {
    expect(givesCode(c.name, c.salt, c.code)).toBe(c.opens);
  });

  it.each(vectors.receipts)("comprobante: $what", (c) => {
    const { lines, problems, notices } = openedInReceipt({ names: c.names, opened: c.opened as unknown as OpenedLine[] }, c.drawn);
    expect({ lines: lines.map((l) => ({ state: l.state, name: l.name })), problems, notices }).toEqual({ lines: c.lines, problems: c.problems, notices: c.notices });
  });
});

describe("el código de una persona", () => {
  it("medio emoji suelto no vale: no tiene bytes propios y daría el código de otro nombre", () => {
    for (const name of ["Ana \ud83c", "\udf88 Ana"]) expect(reasonOf(() => codeOf(name, salt("x")))).toBe("broken-text");
    expect(reasonOf(() => codeOf("Ana 🎈", salt("x")))).toBe("no falló");
  });

  it("cada persona tiene una sal nueva, y la misma gente da otra lista cada vez", () => {
    const people = ["Ana Quispe", "Beto Rojas", "Nora Paz"].map((name) => ({ name }));
    const [a, b] = [codedList(people), codedList(people)];
    expect(new Set([...a.people, ...b.people].map((p) => p.salt)).size).toBe(6);
    expect(a.hashHex).not.toBe(b.hashHex);
    for (const p of a.people) expect(p.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{32}$/);
    expect(shortCode(a.people[0]!.code)).toBe(a.people[0]!.code.slice(0, 8));
  });

  it("el azar es el del sistema, y una sal que una planilla leería como un número se vuelve a pedir", () => {
    const given = ["12345678901234567890123456789012", "1234567890123456789012345678e123", "00000000000000000000000000000abc"];
    const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation((into) => {
      (into as unknown as Uint8Array).set(Uint8Array.from((given.shift() as string).match(/../g)!, (h) => parseInt(h, 16)));
      return into;
    });
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random no");
    });
    expect(newSalt()).toBe("00000000000000000000000000000abc");
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("quien ya tenía su sal conserva su código cuando la lista se corrige", () => {
    const before = codedList([{ name: "Ana Quispe" }, { name: "Beto Rojas" }]);
    const after = codedList([...before.people, { name: "Nora Paz" }], { correcting: true });
    for (const p of before.people) expect(after.lines).toContain(p.code);
  });

  it("en otro sorteo la lista guardada no pasa con sus sales, y sin ellas ningún código se repite", () => {
    const before = codedList([{ name: "Ana Quispe" }, { name: "Beto Rojas", chances: 2 }]);
    const { people } = readOrganizerFile(organizerFile(before.people, "es"));
    let error: unknown;
    try {
      codedList([{ name: "Nora Paz" }, ...people]);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ reason: "salt-given", at: [1] });
    const next = codedList(people.map(({ name, chances }) => ({ name, chances })));
    const known = new Set(before.people.map((p) => p.code));
    expect(next.people.filter((p) => known.has(p.code))).toEqual([]);
  });

  it("dos con el mismo nombre se avisan, y se aceptan solo si se dice que son dos personas", () => {
    const people = [{ name: "Ana Quispe" }, { name: "Beto Rojas" }, { name: " Ana Quispe " }];
    expect(reasonOf(() => codedList(people))).toBe("same-name");
    const { lines } = codedList(people, { sameName: "two-people" });
    expect(new Set(lines).size).toBe(3);
  });

  it("el mismo nombre escrito de otra forma se avisa igual, y el código sale del nombre como se escribió", () => {
    for (const other of ["ana quispe", "ANA  QUISPE", "Ána Quispé", "Ána Quispé".normalize("NFD"), "Ana-Quispe.", "Ana Quispe 🎈", "Ana\u200b Quispe"])
      expect(reasonOf(() => codedList([{ name: "Ana Quispe" }, { name: other }]))).toBe("same-name");
    for (const [a, b] of [["Ana Quispe", "Ana Quispes"], ["Mesa 1-12", "Mesa 11-2"], ["🎈", "🚀"], ["かき", "がき"]] as const) expect(sameNameKey(a)).not.toBe(sameNameKey(b));
    const [p] = codedList([{ name: "ANA  Quispe" }, { name: "Beto" }]).people.filter((x) => x.name === "ANA  Quispe");
    expect(p!.code).toBe(codeOf("ANA  Quispe", p!.salt));
  });

  it("un emoji con un selector que no se ve no junta a dos personas ni esconde un repetido", () => {
    const [heart, peace, sun] = ["\u2764", "\u270c", "\u2600"] as const;
    const people = [heart, peace, sun].map((e) => ({ name: `${e}\ufe0f` }));
    expect(codedList(people).lines).toHaveLength(3);
    const same = [["Ana", `Ana ${heart}\ufe0f`], [`Ana ${heart}`, `Ana ${heart}\ufe0f`], [heart, `${heart}\ufe0f`], [heart, `${heart} \ufe0f`], ["Ana", "Ana\u{e0100}"], ["Mesa 1", "Mesa 1\ufe0f\u20e3"]] as const;
    for (const [a, b] of same) expect(sameNameKey(a), JSON.stringify(b)).toBe(sameNameKey(b));
    // Una marca que no va con ninguna letra tampoco es un nombre.
    expect(sameNameKey(`${heart}\u3099`)).not.toBe(sameNameKey(`${sun}\u3099`));
    // Las marcas que sí son del nombre quedan.
    for (const [a, b] of [["\u0915\u093f", "\u0915\u0940"], ["Mesa 1\ufe0f\u20e3 2\ufe0f\u20e3", "Mesa 12"]] as const) expect(sameNameKey(a)).not.toBe(sameNameKey(b));
  });

  it("no acepta la misma sal para dos personas, chances fuera de 1 a 10, ni una lista de una sola", () => {
    const s = salt("x");
    expect(reasonOf(() => codedList([{ name: "Ana", salt: s }, { name: "Beto", salt: s }], { correcting: true }))).toBe("same-salt");
    for (const chances of [0, 11, 1.5, NaN]) expect(reasonOf(() => codedList([{ name: "Ana", chances }, { name: "Beto" }]))).toBe("bad-chances");
    expect(reasonOf(() => codedList([{ name: "Ana" }]))).toBe("too-few");
  });
});

describe("el orden, uno solo", () => {
  it("compara por los bytes UTF-8, que con emoji no es lo mismo que comparar texto en JavaScript", () => {
    const names = ["🎈 Ana", "Ａna", "ñandú", "Ana", "Zoe", "Ana Paz", "ﬁn", "é", ""];
    const byBytes = [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    expect([...names].sort(compareUtf8)).toEqual(byBytes);
    expect([...names].sort()).not.toEqual(byBytes);
  });

  it("primero la persona y después k como número, llegue la lista como llegue", () => {
    const right = ["Ana Paz", ...Array.from({ length: 10 }, (_, k) => `Ana Quispe (${k + 1}/10)`), "Beto (1/2)", "Beto (2/2)", "Zoe"];
    expect(linesInOrder([{ person: "Zoe", chances: 1 }, { person: "Beto", chances: 2 }, { person: "Ana Quispe", chances: 10 }, { person: "Ana Paz", chances: 1 }])).toEqual(right);
    expect(orderLines([...right].sort())).toEqual(right);
    expect(orderLines([...right].reverse())).toEqual(right);
    expect([...right].sort()).not.toEqual(right);
  });

  it("dos nombres iguales dan la misma lista llegue uno o el otro antes: sin número primero, después k y después m", () => {
    const [one, two, three] = [1, 2, 3].map((chances) => ({ person: "Ana", chances })) as [{ person: string; chances: number }, { person: string; chances: number }, { person: string; chances: number }];
    const right = ["Ana", "Ana (1/2)", "Ana (1/3)", "Ana (2/2)", "Ana (2/3)", "Ana (3/3)"];
    for (const people of [[one, two, three], [three, two, one], [two, three, one]]) expect(linesInOrder(people)).toEqual(right);
    expect(orderLines([...right].reverse())).toEqual(right);
  });

  it("el contrato nuevo junta las chances de un código como las de un nombre", () => {
    const { people, lines } = codedList(FORTY, { correcting: true });
    for (const p of people.filter((x) => x.chances > 1)) expect(lines.filter((l) => groupOf(l) === p.code)).toHaveLength(p.chances);
  });
});

describe("buscarse en la lista", () => {
  const list = codedList(FORTY, { correcting: true });

  it("con el nombre y la sal, o con el código, da todos los lugares propios", () => {
    const ana = list.people.find((p) => p.name === "Carla Quispe Mamani")!;
    const mine = list.lines.flatMap((l, i) => (l.startsWith(ana.code) ? [i] : []));
    expect(mine).toHaveLength(ana.chances);
    expect(findPerson(list.lines, ana.name, ana.salt)).toEqual(mine);
    expect(findCode(list.lines, ana.code)).toEqual(mine);
    // Copiado a mano: minúsculas, espacios y guiones, y las letras que se confunden con números.
    const typed = ana.code.toLowerCase().replace(/(.{4})/g, "$1-").replace(/0/g, "o").replace(/1/g, "l");
    expect(findCode(list.lines, ` ${typed} `)).toEqual(mine);
  });

  it("las primeras ocho letras no alcanzan, y otra sal u otro nombre no encuentran nada", () => {
    const p = list.people[0]!;
    expect(findCode(list.lines, shortCode(p.code))).toEqual([]);
    expect(findPerson(list.lines, p.name, salt("otra"))).toEqual([]);
    expect(findPerson(list.lines, `${p.name}s`, p.salt)).toEqual([]);
  });
});

describe("un comprobante con códigos", () => {
  const list = codedList(FORTY, { correcting: true });
  const seed = sha256(text("un número público"));
  const drawn = select(seed, list.hash, list.lines.length, 3);
  const proof: Proof = {
    v: 2,
    names: list.lines,
    round: 35_058_218,
    prize: "3 entradas",
    opened: openLines(
      list.people,
      drawn.map((i) => list.lines[i]!),
    ),
  };
  const change = (over: object, at = 0): Pick<Proof, "names" | "opened"> => ({ ...proof, opened: proof.opened!.map((o, i) => (i === at ? { ...o, ...over } : o)) });
  const otherLetter = (s: string, at: number): string => s.slice(0, at) + (s[at] === "7" ? "8" : "7") + s.slice(at + 1);

  it("del enlace no sale ningún nombre ni ninguna sal de quien no salió", async () => {
    const fragment = await encodeProof(proof);
    const back = JSON.stringify(await decodeProof(fragment));
    const out = new Set(proof.opened!.map((o) => o.name));
    expect(out.size).toBeGreaterThan(0);
    let hidden = 0;
    for (const p of list.people) {
      const came = out.has(p.name);
      expect(back.includes(p.name)).toBe(came);
      expect(back.includes(p.salt)).toBe(came);
      if (!came) hidden++;
    }
    expect(hidden).toBe(40 - out.size);
  });

  it("el lector de hoy lo lee sin cambiar de versión y no pierde lo que se abre", async () => {
    expect((await decodeProof(await encodeProof(proof))).opened).toEqual(proof.opened);
  });

  it("cada renglón vuelve con su nombre comprobado, y los demás cerrados", () => {
    const r = openedInReceipt(proof, drawn);
    expect([r.coded, r.problems, r.notices]).toEqual([true, [], []]);
    expect(r.lines).toHaveLength(list.lines.length);
    for (const i of drawn) expect(r.lines[i]).toMatchObject({ position: i, line: list.lines[i], state: "open", name: list.people.find((p) => list.lines[i]!.startsWith(p.code))!.name });
    const names = new Set(proof.opened!.map((o) => o.name));
    for (const l of r.lines) if (l.state === "closed") expect(l.name).toBeNull();
    expect(new Set(r.lines.filter((l) => l.state === "open").map((l) => l.name))).toEqual(names);
  });

  it.each([
    ["una letra del nombre", { name: `${proof.opened![0]!.name}s` }, "name-does-not-match"],
    ["una letra de la sal", { salt: otherLetter(proof.opened![0]!.salt, 5) }, "name-does-not-match"],
    ["una sal que no es una sal", { salt: "zz" }, "bad-salt"],
    ["un nombre con un salto de línea", { name: "Ana\nQuispe" }, "line-break"],
    ["un nombre que no es texto", { name: 7 }, "malformed"],
    ["una letra del código", { line: otherLetter(proof.opened![0]!.line, 3) }, "not-in-list"],
  ])("%s cambiada no pasa, y dice por qué", (_, over, reason) => {
    const r = openedInReceipt(change(over), drawn);
    expect(r.problems).toEqual([{ kind: reason, at: 0, line: reason === "malformed" ? null : ((over as { line?: string }).line ?? proof.opened![0]!.line) }]);
    // El nombre que no se pudo comprobar no vuelve como el de nadie.
    expect(r.lines[drawn[0]!]!.name).toBeNull();
    expect(r.lines[drawn[0]!]!.state).toBe(reason === "not-in-list" || reason === "malformed" ? "closed" : "wrong");
  });

  it("una letra del código cambiada en la lista tampoco pasa", () => {
    const names = [...list.lines];
    names[drawn[0]!] = otherLetter(names[drawn[0]!]!, 3);
    expect(openedInReceipt({ ...proof, names }, drawn).problems.map((p) => p.kind)).toContain("not-in-list");
  });

  it("avisa si abre a quien no salió, si falta abrir a alguien y si la lista no sigue la norma", () => {
    const someone = list.people.find((p) => !proof.opened!.some((o) => o.name === p.name))!;
    const more = [...proof.opened!, ...openLines(list.people, [list.lines.find((l) => l.startsWith(someone.code))!])];
    expect(openedInReceipt({ ...proof, opened: more }, drawn).notices).toEqual([{ kind: "did-not-come-out", line: more[3]!.line }]);
    // Sin saber quiénes salieron, no se dice nada de eso.
    expect(openedInReceipt({ ...proof, opened: more }).notices).toEqual([]);
    const { opened: _, ...closed } = proof;
    expect(openedInReceipt(closed, drawn).notices).toEqual(drawn.map((i) => ({ kind: "still-closed", line: list.lines[i] })));
    expect(openedInReceipt({ ...proof, names: [...list.lines].reverse() }).notices).toEqual([{ kind: "out-of-order", line: null }]);
    const half = list.lines.find((l) => l.endsWith("(2/3)"))!;
    expect(openedInReceipt({ names: list.lines.filter((l) => l !== half) }).notices).toEqual([{ kind: "odd-chances", line: half.slice(0, 32) }]);
    expect(openedInReceipt({ names: [...list.lines, "Zoe Aguilar"] }).notices).toEqual([{ kind: "name-in-sight", line: "Zoe Aguilar" }]);
  });

  it("avisa si dos códigos abiertos llevan el mismo nombre: con códigos nadie ve a quien está dos veces", () => {
    const twice = codedList([{ name: "Ana Quispe" }, { name: "ana quispe" }, { name: "Beto Rojas" }], { sameName: "two-people" });
    const opened = openLines(twice.people, twice.lines);
    const second = twice.people.filter((p) => p.name.toLowerCase() === "ana quispe")[1]!;
    expect(openedInReceipt({ names: twice.lines, opened }).notices).toEqual([{ kind: "same-name", line: second.code }]);
    // Las chances de una misma persona no son dos personas.
    const { people, lines } = codedList([{ name: "Ana Quispe", chances: 3 }, { name: "Beto Rojas" }]);
    expect(openedInReceipt({ names: lines, opened: openLines(people, lines) }).notices).toEqual([]);
  });

  it("con una lista de nombres no dice nada, y con un campo roto no se cae", () => {
    const plain = openedInReceipt({ names: ["Ana", "Beto"] }, [0]);
    expect([plain.coded, plain.problems, plain.notices]).toEqual([false, [], []]);
    expect(plain.lines.map((l) => [l.state, l.name])).toEqual([["name", "Ana"], ["name", "Beto"]]);
    for (const opened of ["x", 3, null, {}]) expect(openedInReceipt({ names: list.lines, opened } as never).problems.map((p) => p.kind)).toEqual(["malformed"]);
    for (const entry of [null, 3, [], {}]) expect(openedInReceipt({ names: list.lines, opened: [entry] } as never).problems.map((p) => p.kind)).toEqual(["malformed"]);
    expect(openedInReceipt({ names: [3, null] } as never).coded).toBe(false);
    expect(openedInReceipt({ opened: [] } as never).lines).toEqual([]);
    // Más aperturas que renglones: no se hace esa cuenta.
    const many = Array.from({ length: list.lines.length + 1 }, () => proof.opened![0]!);
    expect(openedInReceipt({ names: list.lines, opened: many }).problems.map((p) => p.kind)).toEqual(["too-many"]);
  });

  it("no abre un renglón que no es de la lista", () => {
    expect(reasonOf(() => openLines(list.people, ["Ana"]))).toBe("not-in-list");
  });
});

describe("el archivo de quien organiza", () => {
  const odd = codedList([
    { name: 'Rojas, Ana "Anita"', chances: 3 },
    { name: "=1+1" },
    { name: "'=cmd" },
    { name: "-Beto" },
    { name: "María Peña 🎈" },
  ]);

  it.each(["es", "en"] as const)("vuelve igual, y cada idioma separa como su planilla (%s)", (language) => {
    const file = organizerFile(odd.people, language);
    expect(readOrganizerFile(file)).toEqual({ people: odd.people, bad: [] });
    expect(readOrganizerFile(text(file))).toEqual({ people: odd.people, bad: [] });
    expect(file.split("\r\n")[0]).toBe(language === "es" ? '\ufeff"nombre";"código";"sal";"chances"' : '\ufeff"name","code","salt","chances"');
  });

  // Los archivos de codigos.planilla.json los guardó Excel en español: no están armados a mano.
  it.each(planilla.saved)("vuelve entero después de guardarlo con Excel: $what", ({ text: saved }) => {
    expect(readOrganizerFile(saved)).toEqual({ people: planilla.people, bad: [] });
    expect(readOrganizerFile(text(saved))).toEqual({ people: planilla.people, bad: [] });
  });

  it("lo mismo con el archivo en español en una planilla que separa con comas", () => {
    // Este sí sale de cambiar el separador en el que guardó Excel.
    const mirrored = planilla.saved[1]!.text.replace(/,""/g, ';""');
    expect(mirrored).toContain('María Peña;""');
    expect(readOrganizerFile(mirrored)).toEqual({ people: planilla.people, bad: [] });
  });

  it("guardado sin UTF-8 vuelven las tildes, y se dice qué filas perdieron un emoji", () => {
    const bytes = Uint8Array.from(planilla.bytes_ansi, (c) => c.charCodeAt(0));
    const lost = planilla.people.findIndex((p) => p.name.includes("🎈"));
    expect(readOrganizerFile(bytes)).toEqual({ people: planilla.people.filter((_, i) => i !== lost), bad: [lost + 2] });
  });

  it("guardado con la codificación vieja de Mac no se lee, y se dice qué filas perdieron las tildes", () => {
    const { people } = codedList([{ name: "Ana Paz" }, { name: "Peña" }, { name: "Beto Rojas" }]);
    // En esa codificación la eñe es el byte 0x96 y la o con tilde de los títulos, el 0x97.
    const bytes = Uint8Array.from(organizerFile(people, "es").slice(1).replace(/\r\n/g, "\r").replace("Peña", "Pe\x96a").replace("código", "c\x97digo"), (c) => c.charCodeAt(0));
    const lost = people.findIndex((p) => p.name === "Peña");
    expect(readOrganizerFile(bytes)).toEqual({ people: people.filter((_, i) => i !== lost), bad: [lost + 2] });
  });

  it("lo que una planilla cambiaría lleva un apóstrofo adelante, y las tildes se leen bien", () => {
    const file = organizerFile(odd.people, "es");
    expect(file.charCodeAt(0)).toBe(0xfeff);
    expect(file).not.toMatch(/(^|;|\n)"?[=+\-@]/);
    const { people } = codedList(["00123", "Julio 2", "3-4", "10%", "Verdadero", "#N/A", "Mayo"].map((name) => ({ name })));
    const written = organizerFile(people, "es").split("\r\n").slice(1, -1).map((row) => row.slice(1, row.indexOf('";')));
    expect(written.sort()).toEqual(["'#N/A", "'00123", "'10%", "'3-4", "'Julio 2", "'Verdadero", "Mayo"].sort());
  });

  it("si la planilla sacó el apóstrofo, la persona vuelve igual", () => {
    const { people } = codedList([{ name: "Julio 2" }, { name: "Ana Paz" }]);
    expect(readOrganizerFile(organizerFile(people, "es").replace("'Julio", "Julio"))).toEqual({ people, bad: [] });
  });

  it("sin la fila de títulos no se pierde a nadie", () => {
    const [, ...rows] = organizerFile(odd.people, "en").split("\r\n");
    expect(readOrganizerFile(rows.join("\r\n"))).toEqual({ people: odd.people, bad: [] });
    expect(readOrganizerFile(rows.join("\r\n").replace('"1"', '"x"')).bad).toHaveLength(1);
  });

  it.each(["es", "en"] as const)("vuelve entero de una planilla que corta las filas solo con un retorno de carro (%s)", (language) => {
    const file = organizerFile(odd.people, language).replace(/\r\n/g, "\r");
    expect(file).not.toContain("\n");
    expect(readOrganizerFile(file)).toEqual({ people: odd.people, bad: [] });
    expect(readOrganizerFile(text(file))).toEqual({ people: odd.people, bad: [] });
    // Sin los títulos no se pierde a nadie, y la fila que no da su código se cuenta igual.
    const rows = file.split("\r").slice(1);
    expect(readOrganizerFile(rows.join("\r"))).toEqual({ people: odd.people, bad: [] });
    rows[2] = rows[2]!.replace(/[0-9a-f]{32}/, "0".repeat(32));
    expect(readOrganizerFile(rows.join("\r"))).toEqual({ people: odd.people.filter((_, i) => i !== 2), bad: [3] });
  });

  it("con un salto, con retorno y salto, o con las líneas en blanco del final, las filas se cuentan igual", () => {
    for (const end of ["\n", "\r\n", "\r"]) {
      const file = organizerFile(odd.people, "es").replace(/\r\n/g, end).replace(odd.people[3]!.salt, "x");
      expect(readOrganizerFile(file + end), JSON.stringify(end)).toEqual({ people: odd.people.filter((_, i) => i !== 3), bad: [5] });
    }
  });

  it.each([
    [";", ["Quispe, Ana", "Beto Rojas", "Paz, Nora"], "nombre;código;sal;chances"],
    [",", ["Rojas; Ana", "Beto Paz", "Quispe; Nora"], "name,code,salt,chances"],
  ])("un nombre con el otro signo en la primera fila no estropea el archivo que separa con %s", (separator, names, titles) => {
    // Una planilla no pone entre comillas la celda que solo trae el signo que ella no usa.
    const list = codedList(names.map((name) => ({ name })));
    const people = names.map((name) => list.people.find((p) => p.name === name)!);
    const rows = people.map((p) => [p.name, p.code, p.salt, "1"].join(separator));
    // Sin los títulos, y con la hoja ordenada: los títulos quedaron más abajo, y esa fila se dice.
    expect(readOrganizerFile(rows.join("\r\n"))).toEqual({ people, bad: [] });
    expect(readOrganizerFile([...rows, titles, ""].join("\r\n"))).toEqual({ people, bad: [4] });
    // Si ninguna fila da su código se dicen todas, también la primera. Una fila vacía de la planilla no cuenta.
    const broken = rows.map((r) => r.replace(/[0-9a-f]{32}/, "0".repeat(32)));
    expect(readOrganizerFile([...broken, separator.repeat(3)].join("\r\n"))).toEqual({ people: [], bad: [1, 2, 3] });
  });

  it("dice qué filas ya no dan su código", () => {
    const file = organizerFile(odd.people, "es").replace("Peña", "Pena");
    const at = odd.people.findIndex((p) => p.name.startsWith("María")) + 2;
    const back = readOrganizerFile(file);
    expect(back.bad).toEqual([at]);
    expect(back.people).toHaveLength(4);
  });
});

describe("las chances", () => {
  it("en 20.000 sorteos cada persona sale lo que le toca, con códigos igual que con nombres", () => {
    const people = [1, 1, 2, 3, 5, 8, 10].map((chances, i) => ({ name: `Persona ${i + 1}`, chances }));
    const total = people.reduce((n, p) => n + p.chances, 0);
    const named = linesInOrder(people.map((p) => ({ person: p.name, chances: p.chances })));
    const namedHash = listHash(named);
    const byName = new Map<string, number>();
    const byCode = new Map<string, number>();
    const add = (m: Map<string, number>, k: string): unknown => m.set(k, (m.get(k) ?? 0) + 1);
    const DRAWS = 20_000;
    for (let d = 0; d < DRAWS; d++) {
      const seed = sha256(text(`sorteo ${d}`));
      const a = named[select(seed, namedHash, total, 1)[0]!]!;
      add(byName, groupOf(a) ?? a);
      const list = codedList(people.map((p, i) => ({ ...p, salt: salt(`${d}/${i}`) })), { correcting: true });
      const b = list.lines[select(seed, list.hash, total, 1)[0]!]!;
      add(byCode, list.people.find((p) => b.startsWith(p.code))!.name);
    }
    for (const p of people) {
      const expected = p.chances / total;
      const margin = 4 * Math.sqrt((expected * (1 - expected)) / DRAWS);
      for (const m of [byName, byCode]) expect(Math.abs((m.get(p.name) ?? 0) / DRAWS - expected)).toBeLessThan(margin);
    }
  });
});
