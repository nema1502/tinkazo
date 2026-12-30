import { inspect } from "node:util";
import { beforeEach, describe, expect, it } from "vitest";
import { tieneCodigos } from "../../../src/forma-de-codigo";
import { decodeProof, encodeProof } from "../../../src/protocol/proof";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { Tinkazo, TinkazoError } from "./index";
import { preparePeople } from "./people";
import type { AppPeople, People, SealOptions, Ticket } from "./types";

/** Los identificadores de una app, tal cual, y la lista sellada con códigos. */

let red: RedDeMentira;
beforeEach(() => {
  red = redDeMentira();
});
const conectar = (): Promise<Tinkazo> => Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
const comprobar = (r: string) => Tinkazo.verify(r, { fetch: red.fetch }, { clock: red.clock });
const falla = async (hacer: () => unknown): Promise<TinkazoError> => {
  const e = await Promise.resolve().then(hacer).then(() => new Error("tenía que fallar"), (x: unknown) => x);
  expect(e).toBeInstanceOf(TinkazoError);
  return e as TinkazoError;
};
const comprobante = (enlace: string) => decodeProof(new URL(enlace).hash.slice(1));

/** Los que dan las apps de verdad: con una coma, dos que solo cambian en las mayúsculas, un correo, un número y uno de 36 letras. */
const IDS = ["user_x,1", "aB3xK9", "ab3xk9", "ana@example.org", "88812", "3f2b8c1e-9d47-4a6f-8e21-7c5d0b9a1f63"];
const GENTE = IDS.map((id, i) => ({ id, name: `Persona ${i + 1}` }));
const SIN_COMA = GENTE.slice(1);

describe("los identificadores de una app", () => {
  it("con códigos entran todos y vuelven iguales, con su nombre", async () => {
    const sealed = await (await conectar()).seal({ what: "El orden", people: GENTE, order: true, codes: true });
    const { winners } = await sealed.draw();
    expect(winners.map((w) => ({ id: w.id, name: w.name })).sort((a, b) => a.name.localeCompare(b.name))).toEqual(GENTE);
  });

  it("sin códigos, el que no se puede sellar tal cual se dice con su lugar, y los demás vuelven iguales", async () => {
    const tinkazo = await conectar();
    const pedido = (people: AppPeople): SealOptions<AppPeople> => ({ what: "El orden", people, order: true });
    const e = await falla(() => tinkazo.seal(pedido(GENTE)));
    expect(e).toMatchObject({ code: "name-reserved", details: { positions: [1] }, fix: expect.stringContaining("codes: true") });
    expect(JSON.stringify([e.message, e.fix, e.details])).not.toContain("user_x");
    expect(red.sorteos).toHaveLength(0);

    const sealed = await tinkazo.seal(pedido(SIN_COMA));
    expect((await comprobante(sealed.receipt)).names).toEqual(expect.arrayContaining(IDS.slice(1)));
    const { winners, receipt } = await sealed.draw();
    expect(winners.map((w) => ({ id: w.id, name: w.name })).sort((a, b) => a.name.localeCompare(b.name))).toEqual(SIN_COMA);
    // El comprobante no lleva los nombres: lo que se selló son los identificadores.
    const v = await comprobar(receipt);
    expect(v).toMatchObject({ valid: true, problems: [] });
    expect(v.winners.map((w) => w.name)).toEqual(winners.map((w) => w.id));
  });

  it("nunca se cambia uno: ni un espacio, ni una tilde escrita de otra forma, ni un carácter que no se ve", () => {
    for (const id of [" abc", "abc ", "a", "", "a,b", "a\nb", "a\rb", "a\u2028b", "a\u2029b", "Ana (1/3)", "\ud800x"]) {
      expect(() => preparePeople([{ id }, { id: "otro" }]), JSON.stringify(id)).toThrow(expect.objectContaining({ code: "name-reserved", details: { positions: [1] } }));
    }
    const raros = ["Mari\u0301a", "Mar\u00eda", "ab\u200bc", "abc", "ABC", "a-b", "a b", "a  b", "(3/2)", "x (3/2)", "🎈"];
    expect([...preparePeople(raros.map((id) => ({ id }))).lines].sort()).toEqual([...raros].sort());
    // Con códigos entran más, y siguen sin cambiar: al abrir uno en el comprobante, el protocolo lo recorta y le junta las tildes.
    const conCodigos = ["a", "a,b", "Ana (1/3)", "Mar\u00eda", "a  b"];
    expect(preparePeople(conCodigos.map((id) => ({ id })), "error", true).tickets!.map((t) => t.id)).toEqual(conCodigos);
    for (const id of ["a\nb", "", "  ", "\ud800x", " abc", "abc ", "abc\u00a0", "Mari\u0301a"]) expect(() => preparePeople([{ id }, { id: "otro" }], "error", true), JSON.stringify(id)).toThrow(expect.objectContaining({ code: "name-reserved" }));
  });

  it("los tienen todos o nadie, son texto, y uno repetido se dice", () => {
    const casos: [unknown[], string, number[]][] = [
      [[{ id: "u1" }, "Ana Quispe", { name: "Beto Rojas" }], "option-invalid", [2, 3]],
      [[{ id: "u1" }, { id: 88812 }], "option-invalid", [2]],
      [[{ id: "u1" }, { id: "u2", name: 7 }], "option-invalid", [2]],
      [[{ id: "u1" }, { id: "x".repeat(121) }], "name-too-long", [2]],
      [[{ id: "u1" }, { id: "u2" }, { id: "u1" }], "name-repeated", [3]],
    ];
    for (const [people, code, positions] of casos) expect(() => preparePeople(people as AppPeople), code).toThrow(expect.objectContaining({ code, details: expect.objectContaining({ positions }) }));
    const people = [{ id: "u1", entries: 2 }, { id: "u2" }, { id: "u1", entries: 3 }];
    expect(preparePeople(people, "add").people).toEqual([{ name: "u1", entries: 5 }, { name: "u2", entries: 1 }]);
    // Un nombre vacío en la base no frena a nadie: el identificador alcanza.
    expect(preparePeople([{ id: "u1", name: null }, { id: "u2" }] as unknown as AppPeople).lines).toEqual(["u1", "u2"]);
  });

  it("de uno repetido queda un nombre si alguna fila lo trae, y es el mismo en cualquier orden", () => {
    const filas = [{ id: "u1" }, { id: "u1", name: "Beto R." }, { id: "u1", name: "\u3164" }, { id: "u1", name: "Beto" }, { id: "u2" }];
    for (const people of [filas, [...filas].reverse()]) {
      expect(preparePeople(people, "once").who.get("u1")).toEqual({ id: "u1", name: "Beto" });
      expect(preparePeople(people, "add", true).tickets!.find((t) => t.id === "u1")).toMatchObject({ name: "Beto", entries: 4 });
    }
    expect(preparePeople([{ id: "u1" }, { id: "u1" }, { id: "u2" }], "once").who.get("u1")).toEqual({ id: "u1", name: "u1" });
  });

  it("con códigos, u1 y u1 con un espacio no son dos personas que después se confunden: el segundo se dice", async () => {
    const e = await falla(() => preparePeople([{ id: "u1" }, { id: " u1" }], "error", true));
    expect(e).toMatchObject({ code: "name-reserved", message: expect.stringMatching(/space at one end.+Check position 2\.$/), details: { positions: [2] } });
  });

  it("si sumando sus filas alguien pasa de 10, se dice en qué lugar está y cómo se arregla", () => {
    const filas = (quien: (i: number) => object) => [quien(0), quien(1), ...Array.from({ length: 10 }, () => quien(1))] as AppPeople;
    for (const [people, que] of [[filas((i) => ({ id: `u${i}` })), "ids"], [filas((i) => ({ name: ["Ana Quispe", "Beto Rojas"][i] })), "names"]] as const) {
      expect(() => preparePeople(people, "add")).toThrow(
        expect.objectContaining({ code: "entries-invalid", message: expect.stringMatching(new RegExp(`repeated ${que}.+Check position 2\\.$`)), fix: expect.stringContaining("Math.min(n, 10)"), details: { positions: [2], max: 10 } }),
      );
    }
  });

  it("un nombre vacío o en blanco es como no darlo: quien gana vuelve con su id", async () => {
    for (const codes of [false, true]) {
      const people = [{ id: "u1", name: "" }, { id: "u2", name: "  " }, { id: "u3", name: "\u200b" }];
      const { winners } = await (await (await conectar()).seal({ what: "El orden", people, order: true, codes })).draw();
      expect(winners.map((w) => w.name)).toEqual(winners.map((w) => w.id));
      expect(winners.map((w) => w.id).sort()).toEqual(["u1", "u2", "u3"]);
    }
  });

  it("los de 32 letras que dan algunas bases caben en un código, y no se los toma por códigos", async () => {
    const people = ["0A1B2C3D4E5F60718293A4B5C6D7E8F9", "0A1B2C3D4E5F60718293A4B5C6D7E8FA", "0A1B2C3D4E5F60718293A4B5C6D7E8FB"].map((id) => ({ id, entries: 2 }));
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal({ what: "Una taza", people, winners: 1 });
    const { receipt, winners } = await (await tinkazo.resume(sealed.receipt)).draw();
    expect(winners).toEqual([{ place: 1, name: expect.stringMatching(/^0A1B/) }]);
    expect((await comprobar(receipt)).winners).toEqual(winners);
    expect(tieneCodigos((await comprobante(receipt)).names)).toBe(false);
  });

  it("uno escrito igual que un código no se sella sin códigos: quien sale volvería con un código que no existe", () => {
    const base32 = "01HZX3KQ7M9VBN4RTYW2C5D8EF" + "GJKMNP";
    for (const id of [base32, `${base32} (1/3)`]) {
      expect(() => preparePeople([{ id: "u1" }, { id }]), id).toThrow(expect.objectContaining({ code: "name-reserved", message: expect.stringContaining("the form of a code"), fix: expect.stringContaining("codes: true"), details: { positions: [2] } }));
      expect(preparePeople([{ id: "u1" }, { id }], "error", true).tickets!.map((t) => t.id)).toEqual(["u1", id]);
    }
    // En minúsculas, o con otro largo, no es un código.
    for (const id of [base32.toLowerCase(), base32.slice(1), `${base32}X`]) expect(preparePeople([{ id }, { id: "u1" }]).lines).toContain(id);
  });

  it("uno sin nada que se vea se dice con su lugar, con códigos y sin ellos: quien sale volvería en blanco", () => {
    for (const codes of [false, true]) {
      for (const id of ["\u200b", "\u200b\u200b", "\u2800\u2800", "\u3164\u200d"]) {
        expect(() => preparePeople([{ id: "u1" }, { id }], "error", codes), JSON.stringify([id, codes])).toThrow(expect.objectContaining({ code: "name-reserved", details: { positions: [2] } }));
      }
    }
  });

  it("sin id en la base, null, no se aconseja pasarlo a texto: se sellaría a esa persona como null", () => {
    expect(() => preparePeople([{ id: "u1" }, { id: null, name: "Ana Quispe" }] as unknown as AppPeople)).toThrow(
      expect.objectContaining({ code: "option-invalid", message: expect.stringContaining("Some people have an id and some do not"), fix: expect.not.stringContaining("String("), details: { positions: [2] } }),
    );
  });

  it("con todos en null no dice que algunos tienen y otros no: dice que vinieron vacíos y cómo sacarlos", () => {
    const filas = [{ id: null, name: "Ana Quispe" }, { id: null, name: "Beto Rojas" }];
    expect(() => preparePeople(filas as unknown as AppPeople)).toThrow(
      expect.objectContaining({ code: "option-invalid", message: "Everyone came with an empty id, null.", fix: expect.stringContaining("people.map(({ id, ...rest }) => rest)") }),
    );
    expect(preparePeople(filas.map(({ id: _, ...rest }) => rest)).lines).toEqual(["Ana Quispe", "Beto Rojas"]);
  });

  it("retomar con la gente uno que se selló con códigos dice que se pasen los papeles, y no una opción que ahí no existe", async () => {
    const tinkazo = await conectar();
    const people = [{ id: "a,b" }, { id: "u2" }];
    const sealed = await tinkazo.seal({ what: "Una taza", people, winners: 1, codes: true });
    for (const hacer of [() => tinkazo.resume(sealed.receipt, { people }), () => tinkazo.earlier(people), () => Tinkazo.finish(sealed.receipt, { people, fetch: red.fetch }, { clock: red.clock })]) {
      expect(await falla(hacer)).toMatchObject({ code: "name-reserved", fix: expect.stringContaining("pass its tickets instead of the people") });
    }
  });

  it("earlier() se llama también antes de sellar: conserva cómo se arregla la lista", async () => {
    const tinkazo = await conectar();
    for (const people of [[{ id: "1" }, { id: "2" }], ["Ana Quispe (1/3)", "Beto Rojas"]]) {
      const alSellar = await falla(async () => tinkazo.review({ what: "Una taza", people, winners: 1 }));
      const antes = await falla(() => tinkazo.earlier(people));
      expect(antes.code).toBe("name-reserved");
      expect(antes.fix).toBe(`${alSellar.fix} If it was already sealed with codes: true, pass its tickets instead of the people.`);
    }
  });

  it("dos personas que se llaman igual entran con su identificador, y con varias chances vuelve el suyo", async () => {
    const people = [{ id: "u1", name: "Ana Quispe", entries: 3 }, { id: "u2", name: "Ana Quispe" }];
    const { winners } = await (await (await conectar()).seal({ what: "Vales", people, winners: 4, sameCanWinTwice: true })).draw();
    expect(winners.map((w) => w.id).sort()).toEqual(["u1", "u1", "u1", "u2"]);
    expect(new Set(winners.map((w) => w.name))).toEqual(new Set(["Ana Quispe"]));
  });

  it("sin nombre vuelve el identificador en los dos, y retomado solo con el comprobante no se sabe que lo era", async () => {
    const people = [{ id: "u1" }, { id: "u2" }, { id: "u3" }];
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal({ what: "Uno", people, winners: 1 });
    const [w] = (await sealed.draw()).winners;
    expect(w).toEqual({ place: 1, id: w!.id, name: w!.id });
    expect((await (await tinkazo.resume(sealed.receipt)).draw()).winners).toEqual([{ place: 1, name: w!.id }]);
    expect((await (await tinkazo.resume(sealed.receipt, { people })).draw()).winners).toEqual([w]);
  });
});

describe("la lista con códigos", () => {
  const PEDIDO: SealOptions = { what: "2 entradas", people: ["Ana Quispe", "Beto Rojas", "Quispe, Carla", "Nora Vega", "B"], winners: 1, alternates: 1, codes: true };
  const nombres = /quispe|rojas|carla|vega/i;

  it("los renglones de una persona no pasan por varias: hay que decir cuántas participaciones tiene", () => {
    for (const people of [["Ana Quispe (1/3)", "Ana Quispe (2/3)", "Beto Rojas"], [{ name: "Ana Quispe (1/3)" }, { name: "Ana Quispe (2/3)" }, { name: "Beto Rojas" }]])
      expect(() => preparePeople(people, "error", true)).toThrow(expect.objectContaining({ code: "name-reserved", fix: expect.stringContaining("entries: 3"), details: { positions: [1, 2] } }));
    expect(preparePeople([{ id: "Ana (1/3)" }, { id: "Ana (2/3)" }], "error", true).people).toHaveLength(2);
  });

  it("el comprobante lleva códigos, y abre solo a quienes salieron, suplentes también", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const antes = await comprobante(sealed.receipt);
    expect(antes.opened).toBeUndefined();
    expect(antes.names.every((n) => /^[0-9A-Z]{32}$/.test(n))).toBe(true);
    expect(sealed.tickets!.map((t) => t.name)).toEqual(PEDIDO.people);
    expect(new Set(sealed.tickets!.map((t) => t.salt)).size).toBe(5);

    const result = await sealed.draw();
    const salieron = [...result.winners, ...result.alternates];
    const { opened } = await comprobante(result.receipt);
    expect(opened!.map((o) => o.name)).toEqual(salieron.map((w) => w.name));
    expect(opened!.map((o) => o.line)).toEqual(salieron.map((w) => w.code));
    const texto = JSON.stringify(await comprobante(result.receipt));
    for (const t of sealed.tickets!) expect(texto.includes(t.salt), t.name).toBe(salieron.some((w) => w.code === t.code));

    const v = await comprobar(result.receipt);
    expect(v).toMatchObject({ valid: true, problems: [], count: 5, winners: result.winners, alternates: result.alternates });
    // Antes de que salga el número tampoco se manda ningún nombre.
    expect(red.pedidos.map((p) => p.cuerpo).join("\n")).not.toMatch(nombres);
  });

  it("los papeles no salen en la consola, ni en un JSON, ni al copiar el sorteo", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    for (const x of [inspect(sealed, { depth: 9 }), JSON.stringify(sealed), JSON.stringify({ ...sealed })]) expect(x).not.toMatch(nombres);
    expect((await (await conectar()).seal({ ...PEDIDO, people: ["Ana", "Beto"], codes: false })).tickets).toBeUndefined();
  });

  it("con los papeles guardados se retoma por el comprobante, por el número y por la transacción, y lo puede terminar otro", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const tickets = JSON.parse(JSON.stringify(sealed.tickets)) as Ticket[];
    const otro = await conectar();
    const primero = await Tinkazo.finish(sealed.receipt, { tickets, fetch: red.fetch }, { clock: red.clock });
    for (const ref of [sealed.receipt, sealed.id, sealed.transaction!, primero.receipt]) {
      const r = await (await otro.resume(ref, { tickets: [...tickets].reverse() })).draw();
      expect([r.winners, r.alternates]).toEqual([primero.winners, primero.alternates]);
    }
    // El comprobante con quienes salieron ya los trae abiertos.
    expect((await (await otro.resume(primero.receipt)).draw()).winners).toEqual(primero.winners);
    expect(red.sorteos).toHaveLength(1);
  });

  it("los papeles que vuelven de una base con el id en null son los mismos", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const guardados = sealed.tickets!.map((t) => ({ id: null, ...t })) as unknown as Ticket[];
    const r = await (await (await conectar()).resume(sealed.receipt, { tickets: guardados })).draw();
    expect(r.winners).toEqual((await sealed.draw()).winners);
    expect(r.winners[0]).not.toHaveProperty("id");
  });

  it("sin los papeles se termina igual, con códigos en vez de nombres y sin abrir a nadie", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const r = await Tinkazo.finish(sealed.receipt, { fetch: red.fetch }, { clock: red.clock });
    expect(r.recorded).toBe(true);
    for (const w of r.winners) expect(w).toEqual({ place: w.place, name: w.code, code: expect.stringMatching(/^[0-9A-Z]{32}$/) });
    expect((await comprobante(r.receipt)).opened).toBeUndefined();
    expect((await comprobar(r.receipt)).valid).toBe(true);
    expect((await sealed.draw()).winners.map((w) => w.code)).toEqual(r.winners.map((w) => w.code));
  });

  it("los papeles de otro sorteo, tocados o incompletos no sirven, y se dice", async () => {
    const tinkazo = await conectar();
    const uno = await tinkazo.seal(PEDIDO);
    const otro = await tinkazo.seal(PEDIDO);
    expect(red.sorteos[0]!.listHash).not.toBe(red.sorteos[1]!.listHash);
    const [t, ...demas] = uno.tickets!;
    expect((await falla(() => tinkazo.resume(uno.id, { tickets: otro.tickets! }))).code).toBe("list-mismatch");
    expect((await falla(() => tinkazo.resume(uno.id, { tickets: demas }))).code).toBe("list-mismatch");
    expect((await falla(() => tinkazo.resume(uno.id, { people: ["Ana Quispe", "Beto Rojas"] }))).fix).toContain("tickets");
    const casos: unknown[] = [[{ ...t, name: "Otra" }, ...demas], [{ ...t, entries: 0 }, ...demas], [...uno.tickets!, t], [null, ...demas]];
    for (const tickets of casos) expect((await falla(() => tinkazo.resume(uno.id, { tickets: tickets as Ticket[] }))).code).toBe("option-invalid");
    expect((await falla(() => tinkazo.resume(uno.id, { tickets: "x" as never }))).code).toBe("option-invalid");
    expect((await falla(() => tinkazo.resume(uno.id, { tickets: uno.tickets!, people: PEDIDO.people }))).code).toBe("option-invalid");
  });

  it("si la red se cae después de mandar, el error trae los papeles sin mostrarlos, y como dice se retoma", async () => {
    const tinkazo = await conectar();
    red.antes = (p) => (p.metodo === "getLedgerEntries" && red.sorteos.length ? 503 : undefined);
    const e = await falla(() => tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-unconfirmed", fix: expect.stringContaining("resume(transaction, { tickets })") });
    expect(inspect(e, { depth: 9 }) + JSON.stringify(e) + e.message + e.fix).not.toMatch(nombres);
    red.antes = () => undefined;
    const r = await (await tinkazo.resume(e.details.transaction as string, { tickets: e.tickets! })).draw();
    expect(r.winners[0]!.code).toBeTruthy();
    expect(r.winners[0]!.name).not.toBe(r.winners[0]!.code);

    const control = new AbortController();
    red.despues = (p) => {
      if (p.metodo === "sendTransaction") control.abort();
    };
    expect((await falla(() => tinkazo.seal({ ...PEDIDO, signal: control.signal }))).tickets).toHaveLength(5);
  }, 30_000);

  it("onTickets se espera antes de mandar, y si falla no se sella nada", async () => {
    const tinkazo = await conectar();
    let guardados: readonly Ticket[] = [];
    const sealed = await tinkazo.seal({
      ...PEDIDO,
      onTickets: async (t) => {
        await new Promise((r) => setTimeout(r, 0));
        expect(red.sorteos).toHaveLength(0);
        expect(red.pedidos.some((p) => p.metodo === "sendTransaction")).toBe(false);
        guardados = t;
      },
    });
    expect(guardados).toBe(sealed.tickets);
    // Si el programa se cortó justo después, con lo guardado se sabe si el sello entró y cuál es.
    expect((await tinkazo.earlier(guardados)).map((d) => d.id)).toEqual([sealed.id]);
    expect(await tinkazo.earlier(preparePeople(PEDIDO.people, "error", true).tickets!)).toEqual([]);
    await expect(tinkazo.seal({ ...PEDIDO, onTickets: () => Promise.reject(new Error("la base no anda")) })).rejects.toThrow("la base no anda");
    expect(red.sorteos).toHaveLength(1);
    expect((await falla(() => tinkazo.seal({ ...PEDIDO, codes: false, onTickets: () => undefined }))).code).toBe("option-invalid");
    expect((await falla(() => tinkazo.seal({ ...PEDIDO, codes: "yes" } as never))).code).toBe("option-invalid");
  });

  it("alguien dos veces en la lista se dice antes de hacer los códigos: después no lo ve nadie", async () => {
    const tinkazo = await conectar();
    for (const otra of ["ana  quispe", "ANA QUISPE.", "Ana Quispe"]) {
      expect(await falla(() => tinkazo.review({ ...PEDIDO, people: ["Ana Quispe", "Beto Rojas", otra] })), otra).toMatchObject({ code: "name-repeated", details: { positions: [3] } });
    }
    expect(preparePeople(["Ana Quispe", "Beto Rojas", "ana quispe"], "once", true).tickets).toHaveLength(2);
    expect((await falla(() => tinkazo.review({ ...PEDIDO, people: ["Ana", " \n"] }))).code).toBe("name-too-short");
  });

  it("dos correos que solo cambian en un signo: el error dice los dos lugares, que repeated no los junta y qué hacer", async () => {
    const people = ["Ana Quispe", "beto.rojas@example.org", "Nora Vega", "betorojas@example.org"];
    expect(preparePeople(people).lines).toHaveLength(4);
    for (const repeated of ["error", "once", "add"] as const) {
      const e = await falla(() => preparePeople(people, repeated, true));
      expect(e).toMatchObject({ code: "name-repeated", message: expect.stringMatching(/With codes.+signs do not.+Check position 2, 4\.$/), fix: expect.stringMatching(/leave one of the two: repeated does not.+give everyone an id/), details: { positions: [2, 4] } });
    }
    expect(preparePeople(people.map((name, i) => ({ id: `u${i}`, name })), "error", true).tickets).toHaveLength(4);
  });

  it("un nombre cambiado en el enlace no se muestra: queda el código, se dice, y el sorteo sigue siendo cierto", async () => {
    const result = await (await (await conectar()).seal(PEDIDO)).draw();
    const [pagina, fragmento] = result.receipt.split("#") as [string, string];
    const proof = await decodeProof(fragmento);
    const con = async (opened: unknown) => comprobar(`${pagina}#${await encodeProof({ ...proof, opened: opened as never })}`);
    const [primero, segundo] = proof.opened!;
    const v = await con([{ ...primero, name: "Zoe Otra" }, segundo]);
    expect(v).toMatchObject({ status: "valid", problems: [{ code: "name-does-not-match" }], alternates: result.alternates });
    expect(v.winners).toEqual([{ place: 1, name: result.winners[0]!.code, code: result.winners[0]!.code }]);
    expect(JSON.stringify(v)).not.toContain("Zoe");
    for (const mal of ["x", [7], [{ line: "no está", name: "Zoe Otra", salt: primero!.salt }]]) expect(await con(mal)).toMatchObject({ status: "valid", problems: [{ code: "bad-names" }] });
  });
});

it("quien ya leía una lista de personas, o un pedido, sigue compilando: ahí todas tienen nombre", () => {
  const nombres = (o: SealOptions): string[] => o.people.map((p) => (typeof p === "string" ? p : p.name));
  const people: People = ["Ana", { name: "Beto", entries: 2 }];
  expect(nombres({ what: "Una taza", people, winners: 1 })).toEqual(["Ana", "Beto"]);
});

it("un número en el lugar del nombre se dice por lo que es, y no como un nombre corto: ese consejo dejaba gente afuera", () => {
  for (const codes of [false, true]) {
    for (const people of [["Ana", 48213, "Beto", 77], [{ name: "Ana" }, { name: 48213 }, { name: "Beto" }, { name: 77 }]]) {
      let e: unknown;
      try {
        preparePeople(people as never, "error", codes);
      } catch (x) {
        e = x;
      }
      expect(e).toMatchObject({ code: "option-invalid", fix: "Pass a number as String(n).", details: { positions: [2, 4] } });
      expect((e as Error).message).not.toContain("48213");
    }
    // Quien no tiene nombre no tiene nada que pasar a texto.
    expect(() => preparePeople(["Ana", null, "Beto"] as never, "error", codes)).toThrow(expect.objectContaining({ code: "name-too-short" }));
  }
});

it("un nombre en blanco no entra con códigos, y uno con medio emoji se dice por lo que es", () => {
  for (const name of ["\u200b", "\u2800", "\u3164 \u200d", ""]) {
    expect(() => preparePeople(["Ana", { name }], "error", true), JSON.stringify(name)).toThrow(expect.objectContaining({ code: "name-too-short", details: { positions: [2] } }));
  }
  expect(preparePeople(["Ana", "B"], "error", true).tickets).toHaveLength(2);
  const cortado = { message: expect.stringMatching(/broken character, half an emoji. Check position 2/), details: { positions: [2] } };
  expect(() => preparePeople(["Ana", "Beto \ud83c"], "error", true)).toThrow(expect.objectContaining(cortado));
  for (const codes of [false, true]) expect(() => preparePeople([{ id: "u1" }, { id: "u2\ud83c" }], "error", codes)).toThrow(expect.objectContaining({ ...cortado, fix: expect.not.stringContaining("codes") }));
});

it("un nombre que se escribe como un código no vuelve de códigos una lista de nombres", async () => {
  const people = ["Ana Quispe", "0".repeat(32), "Beto Rojas"];
  const tinkazo = await conectar();
  const sealed = await tinkazo.seal({ what: "El orden", people, order: true });
  const { receipt, winners } = await (await tinkazo.resume(sealed.receipt)).draw();
  for (const w of [...winners, ...(await comprobar(receipt)).winners]) expect(w).toEqual({ place: w.place, name: w.name });
});

describe("el orden de la lista", () => {
  it("una lista sellada en el orden de antes se retoma y se encuentra con la misma gente", async () => {
    const people = ["🎈 Fiesta", "\uff21na Paz", "Beto Rojas"];
    const { older, hashHex, lines } = preparePeople(people);
    expect(older!.lines).toEqual(["Beto Rojas", "🎈 Fiesta", "\uff21na Paz"]);
    expect(lines).toEqual(["Beto Rojas", "\uff21na Paz", "🎈 Fiesta"]);
    expect(older!.hashHex).not.toBe(hashHex);
    const id = red.sellarAfuera({ listHash: older!.hashHex, count: 3, numWinners: 1, meta: "Una taza" });
    const tinkazo = await conectar();
    expect((await tinkazo.earlier(people)).map((d) => d.id)).toEqual([String(id)]);
    const r = await (await tinkazo.resume(id, { people })).draw();
    expect(r.winners[0]!.name).toBe(older!.lines[red.sorteos[0]!.draw!.winners[0]!]);
    expect((await comprobar(r.receipt)).valid).toBe(true);
    // Con las letras de siempre los dos órdenes son el mismo.
    expect(preparePeople(["Ana", "Ñato", "Zoe"]).older).toBeUndefined();
  });

  it("con 0 o con 14 participaciones dice cómo se arregla", () => {
    for (const entries of [0, 14]) {
      expect(() => preparePeople([{ name: "Ana", entries }, "Beto"])).toThrow(expect.objectContaining({ code: "entries-invalid", fix: expect.stringMatching(/^Leave out people with 0, and cap the rest at 10/) }));
    }
  });
});
