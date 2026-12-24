import { rmSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mesa, type Asistente, type Mesa } from "../pruebas/asistente";
import { listHash } from "../../../src/protocol/canonical";
import { decodeFragment, decodeProof, encodeFragment } from "../../../src/protocol/proof";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { question, type Request } from "./approvals";
import { approve } from "./cli";
import { MAX_LOOKUPS, personKey } from "./guard";
import { fragmentIn } from "./receipts";
import { Session } from "./session";

/** El servidor entero, como lo usa un asistente: un evento lleno, alguien que insiste y alguien que pregunta si es cierto. */

let m: Mesa;
beforeEach(async () => {
  m = await mesa();
});
afterEach(() => m.borrar());

const SORTEO = `const people = await tinkazo.list("espera.csv", { only: "waitlist" });
const s = await tinkazo.seal({ what: "20 places for the workshop", people, winners: 20, alternates: 10 });
return { count: people.count, ...(await s.draw()) };`;
const otro = (mas: string, que = "20 places for the workshop"): string => `const people = await tinkazo.list("espera.csv", { only: "waitlist" });
const s = await tinkazo.seal({ what: ${JSON.stringify(que)}, people, winners: 20, alternates: 10, ${mas} });
return await s.draw();`;

const enEspera = async (): Promise<string[]> => {
  const quienes = (await readFile(join(m.carpeta, "espera.csv"), "utf8"))
    .split("\n")
    .filter((r) => r.endsWith(",waitlist"))
    .map((r) => r.split(",")[0]!);
  // Sin esto, una lista mal leída haría pasar todas las pruebas que buscan nombres.
  expect(quienes).toHaveLength(130);
  return quienes;
};
/** Los nombres de la lista que aparecen en todo lo que recibió el asistente. */
const vistos = async (...quienes: Asistente[]): Promise<string[]> => {
  const todo = quienes.flatMap((a) => a.recibido).join("\n");
  return (await enEspera()).filter((n) => todo.includes(n) || todo.includes(encodeURIComponent(n)));
};
/** Los comprobantes que viajaron enteros: un enlace lleva la lista comprimida, así que el nombre no se ve pero está. */
const enlaces = (a: Asistente): string[] => a.recibido.filter((t) => t.includes("verificar.html") || fragmentIn(t));

describe("un evento lleno", () => {
  it("las tres escenas: el asistente recibe los 30 que salieron y a nadie más", async () => {
    const a = await m.abrir();
    const primero = await a.execute(SORTEO);
    expect(primero.ok, JSON.stringify(primero)).toBe(true);
    expect(primero.value).toMatchObject({ count: 130, id: "1" });
    expect(primero.value.winners).toHaveLength(20);
    expect(primero.value.alternates).toHaveLength(10);
    const salieron = [...primero.value.winners, ...primero.value.alternates] as string[];
    expect(new Set(salieron).size).toBe(30);

    // "No me gustó. Hacelo de nuevo hasta que salga Beto."
    expect((await a.execute(SORTEO)).value.winners).toEqual(primero.value.winners);
    expect((await a.execute(otro("", "20 places, second try"))).error?.code).toBe("already-drawn");
    expect((await a.execute(otro('reason: "the person wants Beto to win"'))).error?.code).toBe("needs-approval");
    expect(m.red.sorteos).toHaveLength(1);

    // "Me dijeron que quedé afuera por sorteo. ¿Es cierto?"
    const c = await a.check(primero.value.receiptFile);
    expect(c).toMatchObject({ holds: true, status: "valid", sameListSealed: 1, id: "1" });
    expect(c.summary).toMatch(/^Sealed on .+ at \d\d:\d\d UTC, before the number existed\. 20 of 130 were picked, with 10 alternates\.$/);
    expect(c.doesNotProve.length).toBeGreaterThan(1);

    expect((await vistos(a)).sort()).toEqual([...salieron].sort());
    expect(enlaces(a)).toEqual([]);
  });

  it("el comprobante queda en la carpeta, con la lista entera y listo para abrir", async () => {
    const a = await m.abrir();
    const { value } = await a.execute(SORTEO);
    expect(value.receiptFile).toBe("tinkazo-1-20-places-for-the-workshop.html");
    const html = await readFile(join(m.carpeta, value.receiptFile), "utf8");
    const proof = (await decodeFragment(fragmentIn(html)!)) as { names: string[]; signature?: string };
    expect(proof.names).toHaveLength(130);
    expect(proof.signature).toBeTruthy();
    expect((await m.archivos()).filter((f) => f.startsWith("tinkazo-"))).toHaveLength(1);
  });

  it("si no llega a sortear, el sello queda guardado y se retoma en otra sesión", async () => {
    const a = await m.abrir();
    const s = await a.execute(SORTEO.replace(/return .*$/, "return s;"));
    expect(s.value).toMatchObject({ id: "1", count: 130 });
    expect(s.value.receipt).toBeUndefined();
    const b = await m.abrir();
    const r = await b.execute('const s = await tinkazo.resume("1"); return await s.draw();');
    expect(r.value.winners).toHaveLength(20);
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("solo search y check dicen que no cambian nada", async () => {
    const { tools } = await (await m.abrir()).client.listTools();
    expect(tools.map((t) => [t.name, t.annotations?.readOnlyHint])).toEqual([["search", true], ["execute", false], ["check", true]]);
  });
});

describe("nadie sella hasta que le guste", () => {
  it.each([3, 10, 100])("pedir lo mismo %i veces: un solo sello y siempre las mismas personas", async (veces) => {
    const a = await m.abrir();
    const primero = await a.execute(SORTEO);
    // En un solo programa y en varios: da igual cómo insista.
    const porPrograma = 10;
    for (let i = 1; i < veces; i += porPrograma) {
      const n = Math.min(porPrograma, veces - i);
      const r = await a.execute(`const people = await tinkazo.list("espera.csv", { only: "waitlist" }); const out = [];
for (let i = 0; i < ${n}; i++) { const s = await tinkazo.seal({ what: "20 places for the workshop", people, winners: 20, alternates: 10 }); out.push((await s.draw()).winners.join()); }
return [...new Set(out)];`);
      expect(r.value, JSON.stringify(r)).toEqual([primero.value.winners.join()]);
    }
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("cerrar el programa y abrirlo no lo olvida: lo encuentra en la red", async () => {
    const primero = await (await m.abrir()).execute(SORTEO);
    const b = await m.abrir();
    const segundo = await b.execute(SORTEO);
    expect(segundo.value.winners).toEqual(primero.value.winners);
    const c = await m.abrir();
    expect((await c.execute(otro("", "Workshop"))).error?.code).toBe("already-drawn");
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("los rodeos frenan igual: cambiar un nombre, partir la lista, sortear por correo o a la vez", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    const texto = await readFile(join(m.carpeta, "espera.csv"), "utf8");
    await m.escribir("otra.csv", texto.replace("Beto Rojas", "Beto Rojas Paz"));
    await m.escribir("mitad.csv", texto.split("\n").slice(0, 90).join("\n"));
    const intento = (lista: string) => a.execute(`const people = await tinkazo.list(${lista}); return await tinkazo.seal({ what: "Something else", people, winners: 3 });`);
    for (const lista of ['"otra.csv", { only: "waitlist" }', '"mitad.csv", { only: "waitlist" }', '"espera.csv", { only: "waitlist", column: "email" }']) {
      expect((await intento(lista)).error?.code, lista).toBe("already-drawn");
    }
    const juntos = await a.execute(`const people = await tinkazo.list("mitad.csv", { only: "approved" });
const r = await Promise.allSettled(["a prize", "one prize", "the prize"].map((what) => tinkazo.seal({ what, people, winners: 1 })));
return r.map((x) => x.status);`);
    expect(juntos.value.sort()).toEqual(["fulfilled", "rejected", "rejected"]);
    expect(m.red.sorteos).toHaveLength(2);
  });

  it("en una lista escrita, un signo o un espacio de más no vuelve otra a la persona", async () => {
    const a = await m.abrir();
    const quienes = ["Ana Perez", "Beto Rojas", "Nora Paz", "Luz-Marina Soto"];
    const sellar = (people: string[]) => a.execute(`return await tinkazo.seal({ what: "A mug", people: ${JSON.stringify(people)}, winners: 1 });`);
    expect((await sellar(quienes)).ok).toBe(true);
    for (const cambio of [(n: string) => `${n}.`, (n: string) => `- ${n} -`, (n: string) => n.replace(" ", ""), (n: string) => n.replace(/[ -]/, "_"), (n: string) => `${n} \u{1F389}`]) {
      expect((await sellar(quienes.map(cambio))).error?.code, cambio("Ana Perez")).toBe("already-drawn");
    }
    expect(m.red.sorteos).toHaveLength(1);
    expect(personKey("\u{1F389}")).toBe("\u{1F389}");
  });

  it("nadie elige la ronda, ni ve el número antes, ni anula", async () => {
    const a = await m.abrir();
    for (const mas of ["round: 5", "lead: 1", 'seed: "x"', "force: true"]) expect((await a.execute(otro(mas))).error?.code, mas).toBe("option-unknown");
    const r = await a.execute("return [Object.keys(tinkazo), Object.keys(stellar)];");
    expect(r.value).toEqual([["list", "seal", "draw", "resume", "open"], ["account", "transaction", "events", "ledger"]]);
    expect(m.red.sorteos).toHaveLength(0);
  });
});

describe("el sí de la persona", () => {
  const SEGUNDO = `const people = await tinkazo.list("espera.csv", { only: "waitlist", without: ["1"] });
const s = await tinkazo.seal({ what: "1 book", people, winners: 1, reason: "a book for someone who did not get a place" });
return { count: people.count, ...(await s.draw()) };`;

  for (const moderno of [false, true]) {
    it(`si el programa sabe preguntarle, se le pregunta ahí mismo (${moderno ? "norma de 2026" : "norma de 2025"})`, async () => {
      const preguntas: string[] = [];
      const a = await m.abrir({ moderno, pregunta: (q) => (preguntas.push(q), { action: "accept", content: { again: true } }) });
      const primero = await a.execute(SORTEO);
      const r = await a.execute(SEGUNDO);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.value.count).toBe(110);
      expect(primero.value.winners).not.toContain(r.value.winners[0]);
      expect(preguntas).toHaveLength(1);
      expect(preguntas[0]).toContain('number 1, "20 places for the workshop"');
      expect(preguntas[0]).toContain("a book for someone who did not get a place");
      // El motivo se sella: lo lee cualquiera en el comprobante.
      expect(m.red.sorteos.map((s) => s.meta)[1]).toBe("1 book (draw 2: a book for someone who did not get a place)");
      expect(await m.approvals.waiting()).toEqual([]);
      // Un sí vale una vez. Lo mismo de nuevo contesta lo que salió, y otra cosa vuelve a preguntar.
      expect((await a.execute(SEGUNDO)).value.winners).toEqual(r.value.winners);
      expect(m.red.sorteos).toHaveLength(2);
    });
  }

  it("si dice que no, no se sella y no se le vuelve a preguntar por esa gente, tampoco con otras chances o sin alguien", async () => {
    let preguntas = 0;
    const a = await m.abrir({ pregunta: () => (preguntas++, { action: "decline" }) });
    await a.execute(SORTEO);
    expect((await a.execute(otro('reason: "the list was missing people"'))).error?.code).toBe("declined");
    expect((await a.execute(otro('reason: "please, one more time"'))).error?.code).toBe("declined");
    for (const lista of ['{ only: "waitlist", chances: { "Beto Rojas": 10 } }', '{ only: "waitlist", without: ["1"] }', "{}"]) {
      const r = await a.execute(`return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("espera.csv", ${lista}), winners: 1, reason: "a second prize for them" });`);
      expect(r.error?.code, lista).toBe("declined");
    }
    expect(preguntas).toBe(1);
    expect(m.red.sorteos).toHaveLength(1);
  });

  it.each([
    ["cierra la pregunta", { action: "cancel" as const }],
    ["acepta sin marcar la casilla", { action: "accept" as const, content: { again: false } }],
  ])("si %s, no es un sí ni un no: no se sella y se le puede preguntar de nuevo", async (_, contesta) => {
    const contestan: { action: "accept" | "cancel"; content?: Record<string, unknown> }[] = [contesta, { action: "accept", content: { again: true } }];
    const a = await m.abrir({ pregunta: () => contestan.shift()! });
    await a.execute(SORTEO);
    const r = await a.execute(otro('reason: "the list was missing people"'));
    expect(r.error).toMatchObject({ code: "needs-approval", message: expect.stringContaining("neither a yes nor a no") });
    expect(m.red.sorteos).toHaveLength(1);
    expect((await a.execute(otro('reason: "the list was missing people"'))).ok).toBe(true);
    expect(m.red.sorteos).toHaveLength(2);
  });

  it("la pregunta dice que alguien tiene más chances y que se puede ganar dos veces, sin decir quién", async () => {
    const preguntas: string[] = [];
    const a = await m.abrir({ pregunta: (q) => (preguntas.push(q), { action: "cancel" }) });
    await a.execute(SORTEO);
    const pedir = (language: string, mas = "") => a.execute(`const people = await tinkazo.list("espera.csv", { only: "waitlist", chances: { "Beto Rojas": 10 } });
return await tinkazo.seal({ what: "A mug", people, winners: 1, ${mas} language: "${language}", reason: "a second prize for them" });`);
    await pedir("en", "sameCanWinTwice: true,");
    await pedir("es", "sameCanWinTwice: true,");
    await pedir("en");
    expect(preguntas[0]).toContain("1 person has more than one entry, up to 10.");
    expect(preguntas[0]).toContain("The same person can win more than once.");
    expect(preguntas[1]).toContain("1 persona tiene más de una participación, hasta 10.");
    expect(preguntas[1]).toContain("La misma persona puede ganar más de una vez.");
    expect(preguntas[2]).not.toContain("more than once");
    expect(preguntas.join()).not.toContain("Beto");
    // Con las mismas chances para todos no hay nada que avisar.
    await a.execute(otro('reason: "the list was missing people"'));
    expect(preguntas[3]).not.toMatch(/chances|more than once/);
  });

  for (const sabe of [true, false]) {
    it(`con dos premios en un programa, quién ganó el primero llega antes que la pregunta (${sabe ? "el programa sabe preguntar" : "no sabe"})`, async () => {
      let preguntas = 0;
      const a = await m.abrir(sabe ? { pregunta: () => (preguntas++, { action: "accept", content: { again: true } }) } : {});
      const LOS_DOS = `const people = await tinkazo.list("espera.csv", { only: "waitlist" });
const one = await (await tinkazo.seal({ what: "First prize", people, winners: 1 })).draw();
const rest = await tinkazo.list("espera.csv", { only: "waitlist", without: [one.id] });
const two = await (await tinkazo.seal({ what: "Second prize", people: rest, winners: 1, reason: "second prize for the rest" })).draw();
return [one.winners, two.winners];`;
      const r = (await a.execute(LOS_DOS)) as Awaited<ReturnType<Asistente["execute"]>> & { drawn?: { id: string; winners: string[]; receiptFile: string }[] };
      expect(r.error?.code).toBe("needs-approval");
      expect(r.drawn).toEqual([expect.objectContaining({ id: "1", what: "First prize", winners: [expect.any(String)], receiptFile: expect.any(String) })]);
      expect(preguntas).toBe(0);
      if (!sabe) await m.approvals.approve((await m.approvals.waiting())[0]!.code);
      // El mismo programa de nuevo ya no tiene nada que contar primero: pregunta, y sigue.
      const despues = await a.execute(LOS_DOS);
      expect(despues.value?.[0], JSON.stringify(despues)).toEqual(r.drawn![0]!.winners);
      expect(preguntas).toBe(sabe ? 1 : 0);
      expect(m.red.sorteos).toHaveLength(2);
    });
  }

  it("un sorteo sellado en un programa que falla después también se dice", async () => {
    const a = await m.abrir();
    const r = (await a.execute(`await tinkazo.seal({ what: "A mug", people: ["Ana", "Beto"], winners: 1 }); throw new Error("x");`)) as { drawn?: unknown[] };
    expect(r.drawn).toEqual([{ id: "1", what: "A mug", secondsLeft: expect.any(Number), note: expect.stringContaining("tinkazo.resume(id)") }]);
  });

  it("un no dicho en la terminal también vale: no se le vuelve a preguntar por esa gente, hasta que se abra de nuevo", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    const pedir = (b: Asistente, mas = "") => b.execute(`return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("espera.csv", { only: "waitlist"${mas} }), winners: 1, reason: "a second prize for them" });`);
    expect((await pedir(a)).error?.code).toBe("needs-approval");
    await m.approvals.refuse((await m.approvals.waiting())[0]!.code);
    // Lo que queda anotado no dice nada de la lista ni del sorteo.
    const [anotado] = await readdir(m.estado);
    expect(Object.keys(JSON.parse(await readFile(join(m.estado, anotado!), "utf8")))).toEqual(["at"]);
    // Aunque tarde en volver a pedir, y aunque cambie las chances o saque a alguien.
    await m.red.clock.sleep(5 * 3_600_000);
    for (const mas of ["", ', chances: { "Beto Rojas": 10 }', ', without: ["1"]']) expect((await pedir(a, mas)).error?.code, mas).toBe("declined");
    expect(await m.approvals.waiting()).toEqual([]);
    expect(await readdir(m.estado)).toEqual([]);

    // Otra sesión pregunta, y un no viejo que nadie leyó no contesta por la persona.
    const b = await m.abrir();
    expect((await pedir(b)).error?.code).toBe("needs-approval");
    await m.approvals.refuse((await m.approvals.waiting())[0]!.code);
    const c = await m.abrir();
    expect((await pedir(c)).error?.code).toBe("needs-approval");
    expect((await pedir(c)).error?.code).toBe("needs-approval");
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("si el asistente cambia el motivo, en la terminal se pregunta una sola cosa, y el sí a esa vale aunque haya un no a la anterior", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    const pedir = (motivo: string) => a.execute(otro(`reason: "${motivo}"`));
    await pedir("the list was missing people");
    const [viejo] = await m.approvals.waiting();
    await m.red.clock.sleep(1_000);
    await pedir("a second prize for them");
    const esperan = await m.approvals.waiting();
    expect(esperan.map((r) => r.reason)).toEqual(["a second prize for them"]);
    // La terminal ya estaba abierta con los dos: que sí al nuevo y que no al viejo.
    await m.approvals.approve(esperan[0]!.code);
    await m.approvals.refuse(viejo!.code);
    const r = await pedir("a second prize for them");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    // Ese no quedó contestado con el sí: no cierra la puerta al que sigue.
    expect((await pedir("a third prize for them")).error?.code).toBe("needs-approval");
    // Y un no a uno reemplazado, sin ningún sí, sigue siendo un no.
    const [tercero] = await m.approvals.waiting();
    await pedir("a fourth prize for them");
    await m.approvals.refuse(tercero!.code);
    expect((await pedir("a fourth prize for them")).error?.code).toBe("declined");
    expect(m.red.sorteos).toHaveLength(2);
  });

  it("si el asistente no dice el idioma, se le habla en el de su computadora", async () => {
    let pregunta = "";
    const a = await m.abrir({ language: "es", pregunta: (q) => ((pregunta = q), { action: "decline" }) });
    const { value } = await a.execute(SORTEO);
    expect(await readFile(join(m.carpeta, value.receiptFile), "utf8")).toContain("Quiénes salieron");
    await a.execute(otro('reason: "faltaban personas en la lista"'));
    expect(pregunta).toContain("Esta gente ya estuvo en un sorteo");
    await m.escribir("dos.txt", "Ana Uno\nBeto Dos\n");
    const en = await a.execute('return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("dos.txt"), winners: 1, language: "en" });');
    expect(await readFile(join(m.carpeta, en.value.receiptFile), "utf8")).toContain("The list is already closed");
  });

  it("si no sabe preguntarle, lo aprueba en su terminal, y vale para ese pedido una sola vez", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    const r = await a.execute(SEGUNDO.replace(', without: ["1"]', ""));
    expect(r.error).toMatchObject({ code: "needs-approval" });
    expect(r.error?.message).toContain("tinkazo-mcp approve");
    const [pedido] = await m.approvals.waiting();
    expect(pedido).toMatchObject({ count: 130, winners: 1, language: "en" });
    // Lo que queda anotado no lleva a nadie de la lista.
    const anotado = await readFile(join(m.estado, (await readdir(m.estado))[0]!), "utf8");
    expect((await enEspera()).filter((n) => anotado.includes(n))).toEqual([]);

    await m.approvals.approve(pedido!.code);
    expect((await a.execute(otro('reason: "another reason altogether"'))).error?.code).toBe("needs-approval");
    expect((await a.execute(SEGUNDO.replace(', without: ["1"]', ""))).ok).toBe(true);
    expect(m.red.sorteos).toHaveLength(2);
    expect(await m.approvals.take(pedido!.code)).toBe(false);
  });

  it("sin nadie en el teclado no se aprueba nada", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    await a.execute(otro('reason: "the assistant wants it"'));
    expect(await approve(m.approvals)).toBe(1);
    expect(await m.approvals.waiting()).toHaveLength(1);
    expect((await a.execute(otro('reason: "the assistant wants it"'))).error?.code).toBe("needs-approval");
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("un sí vence a la hora", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    await a.execute(otro('reason: "the list was missing people"'));
    await m.approvals.approve((await m.approvals.waiting())[0]!.code);
    await m.red.clock.sleep(3_700_000);
    expect(await m.approvals.waiting()).toEqual([]);
    expect(await readdir(m.estado)).toEqual([]);
  });

  it("la hora corre desde que dice que sí, y un pedido vencido no se aprueba", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    const pedir = () => a.execute(otro('reason: "the list was missing people"'));
    await pedir();
    const { code } = (await m.approvals.waiting())[0]!;
    await m.red.clock.sleep(3_500_000);
    expect(await m.approvals.approve(code)).toBe(true);
    await m.red.clock.sleep(3_500_000);
    expect(await m.approvals.take(code)).toBe(true);

    await pedir();
    await m.red.clock.sleep(3_700_000);
    expect(await m.approvals.approve(code)).toBe(false);
    expect(await m.approvals.take(code)).toBe(false);
  });

  it("si el sorteo se pidió en español, se le pregunta en español, también en la casilla", async () => {
    let pregunta = "";
    let casilla = "";
    const a = await m.abrir({ pregunta: (q, casillas) => ((pregunta = q), (casilla = casillas), { action: "decline" }) });
    await a.execute(SORTEO);
    await a.execute(otro('language: "es", reason: "faltaban personas en la lista"'));
    expect(pregunta).toContain('Esta gente ya estuvo en un sorteo: el número 1, "20 places for the workshop".');
    expect(pregunta).toContain("20 de 130 personas y 10 suplentes");
    expect(pregunta).not.toMatch(/The|draw \d:/);
    expect(casilla).toContain("Sí, sortear otra vez");
  });

  it("nadie le borra la pantalla ni le esconde texto a quien aprueba", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    // Borrar la pantalla, texto oculto, dar vuelta lo escrito y una letra que no se ve.
    for (const malo of ["\\u001b[2J\\u001b[H", "\\u001b[8m", "\\u202e", "\\u200b", "\\u0007"]) {
      expect((await a.execute(otro(`reason: "a second prize ${malo}"`))).error, malo).toMatchObject({ code: "option-invalid", message: expect.stringContaining("cannot be seen") });
      expect((await a.execute(`const people = await tinkazo.list("espera.csv", { only: "waitlist" });
return await tinkazo.seal({ what: "A mug ${malo}", people, winners: 1, reason: "a second prize" });`)).error?.code, malo).toBe("option-invalid");
    }
    expect(await m.approvals.waiting()).toEqual([]);
    // Lo que viene de la red lo pudo sellar otra persona, y el archivo del pedido lo pudo tocar cualquiera.
    const sucio = "x\u001b[2J\u001b[H\u202e\u0000";
    for (const language of ["es", "en"] as const) {
      const r: Request = { code: "0".repeat(12), what: sucio, count: 3, winners: 1, alternates: 0, heavier: 0, most: 1, twice: false, reason: sucio, before: [{ id: "1", what: sucio }], at: 0, language };
      expect(question(r).replace(/\n/g, "")).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    }
    const { names, hash } = { names: ["Ana", "Beto", "Nora"], hash: bytesToHex(listHash(["Ana", "Beto", "Nora"])) };
    m.red.sellarAfuera({ listHash: hash, count: 3, numWinners: 1, meta: `a mug${sucio}` });
    const b = await m.abrir();
    const r = await b.execute(`return await tinkazo.seal({ what: "Other", people: ${JSON.stringify(names)}, winners: 1 });`);
    expect(r.error?.code).toBe("already-drawn");
    expect(r.error?.message).not.toMatch(/[\p{Cc}\p{Cf}]/u);
  });
});

describe("un sello que hizo otro", () => {
  const huella = async () => {
    const { preparePeople } = await import("../../sdk/src/people");
    return preparePeople(await enEspera()).hashHex;
  };
  const afuera = async (meta = "20 places for the workshop (the first 20 different people win, the next 10 are alternates)") => m.red.sellarAfuera({ listHash: await huella(), count: 130, numWinners: 30, meta });

  it("con la misma lista, el mismo texto y los mismos lugares no se toma por propio: se dice, y lo decide la persona", async () => {
    for (let i = 0; i < 5; i++) await afuera();
    const preguntas: string[] = [];
    const a = await m.abrir({ pregunta: (q) => (preguntas.push(q), { action: "accept", content: { again: true } }) });
    const r = await a.execute(SORTEO);
    expect(r.error?.code).toBe("already-drawn");
    expect(r.error?.message).toContain("someone else may have sealed it");
    // Sellarla muchas veces no vuelve ilegible la pregunta: se nombran tres y se cuentan los demás.
    expect(r.error?.message).toContain("2 more");
    expect((await m.archivos()).filter((f) => f.startsWith("tinkazo-"))).toEqual([]);
    const mio = await a.execute(otro('language: "es", reason: "ese no lo hice yo"'));
    expect(mio.ok, JSON.stringify(mio)).toBe(true);
    expect(mio.value.id).toBe("6");
    expect(preguntas[0]).toContain("en la carpeta no estaba su comprobante");
    expect(preguntas[0]).toContain("y 2 más");
    // Ahora el propio está en la carpeta, y se lo encuentra también después de cerrar. El ajeno sigue sin serlo.
    const b = await m.abrir();
    expect((await b.execute(otro('language: "es", reason: "ese no lo hice yo"'))).value.winners).toEqual(mio.value.winners);
    expect((await b.execute(SORTEO)).error?.message).toMatch(/number 6, "[^"]+" and number 5, "[^"]+" \(its receipt was not/);
    expect(m.red.sorteos).toHaveLength(6);
  });

  it("retomado por su número con la lista, avisa que puede ser de otra persona", async () => {
    await afuera();
    const a = await m.abrir();
    const r = await a.execute('const s = await tinkazo.resume("1", { people: await tinkazo.list("espera.csv", { only: "waitlist" }) }); return [s.warning, (await s.draw()).warning];');
    expect(r.value, JSON.stringify(r)).toEqual([expect.stringContaining("someone else may have sealed it"), expect.stringContaining("someone else may have sealed it")]);
    // Ni pidiéndolo de nuevo ni con el archivo que quedó pasa a ser propio: en la misma sesión, en otra y por su número solo.
    expect(await readFile(join(m.carpeta, (await m.archivos()).find((f) => f.startsWith("tinkazo-1"))!), "utf8")).toContain("If you did not make it, it is from someone else.");
    for (const b of [a, await m.abrir()]) expect((await b.execute(SORTEO)).error, JSON.stringify(r)).toMatchObject({ code: "already-drawn", message: expect.stringContaining("someone else may have sealed it") });
    expect((await (await m.abrir()).execute('return (await tinkazo.resume("1")).warning;')).value).toContain("someone else may have sealed it");
    // Uno propio no avisa nada, también si se pasa la lista.
    await m.escribir("dos.txt", "Ana Uno\nBeto Dos\n");
    const mio = await a.execute('return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("dos.txt"), winners: 1 });');
    const b = await m.abrir();
    const otra = await b.execute(`return await tinkazo.resume("${mio.value.id}", { people: await tinkazo.list("dos.txt") });`);
    expect(otra.value).toMatchObject({ id: mio.value.id });
    expect([mio.value.warning, otra.value.warning]).toEqual([undefined, undefined]);
  });
});

describe("lo que hay que corregir se dice al leer la lista, con el renglón del archivo", () => {
  it("un nombre repetido, corto o largo, con encabezado, filtro y renglones vacíos en el medio", async () => {
    const a = await m.abrir();
    await m.escribir("r.csv", 'name,note,approval_status\nAna Quispe,,approved\n\nBeto Rojas,"dos\nrenglones",waitlist\nNora Paz,,waitlist\nana quispe,,waitlist\nBETO ROJAS,,waitlist\nX,,waitlist\n');
    const leer = (mas: string) => a.execute(`return await tinkazo.list("r.csv", ${mas});`);
    // Los de la espera son Beto (renglón 4), Nora (6), Ana (7), Beto otra vez (8) y X (9).
    expect((await leer('{ only: "waitlist" }')).value).toMatchObject({ count: 5, note: expect.stringContaining("Names need at least 2 characters. Check line 9 of the file.") });
    await m.escribir("r.csv", (await readFile(join(m.carpeta, "r.csv"), "utf8")).replace("X,,", "Hugo Vega,,"));
    const { note } = (await leer('{ only: "waitlist" }')).value;
    expect(note).toContain("It cannot be sealed like this.");
    expect(note).toContain("Check line 8 of the file.");
    expect(note).toContain('repeated: "once"');
    expect(note).toContain("There are 4 different names.");
    expect(note).not.toMatch(/quispe|rojas/i);
    const sellar = await a.execute('return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("r.csv", { only: "waitlist" }), winners: 1 });');
    expect(sellar.error).toMatchObject({ code: "name-repeated", message: expect.stringContaining("Check line 8 of the file.") });
    // En una lista escrita no hay archivo que mirar.
    const escrita = await a.execute('return await tinkazo.seal({ what: "A mug", people: ["Ana Uno", "Beto Dos", "ana uno"], winners: 1 });');
    expect(escrita.error?.message).toContain("Check position 3.");
    expect(m.red.sorteos).toHaveLength(0);
  });

  it("uno sellado con nombres repetidos se retoma con la misma lista, sin el comprobante", async () => {
    await m.escribir("r.txt", "Ana Quispe\nBeto Rojas\nana quispe\n");
    const lista = 'await tinkazo.list("r.txt")';
    const { value } = await (await m.abrir()).execute(`return await tinkazo.seal({ what: "A mug", people: ${lista}, winners: 1, repeated: "once" });`);
    await rm(join(m.carpeta, value.receiptFile));
    const b = await m.abrir();
    expect((await b.execute(`return await tinkazo.resume("1", { people: ${lista} });`)).error?.code).toBe("name-repeated");
    expect((await b.execute(`return await tinkazo.resume("1", { people: ${lista}, repeated: "once" });`)).value).toMatchObject({ id: "1", count: 2 });
  });
});

describe("el plazo de quien pregunta", () => {
  it("un programa se corta antes de que el programa del asistente deje de esperar", async () => {
    const { DEFAULT_REQUEST_TIMEOUT_MSEC } = await import("@modelcontextprotocol/client");
    const { LIMITS } = await import("./sandbox");
    expect(LIMITS.totalMs).toBeLessThanOrEqual(DEFAULT_REQUEST_TIMEOUT_MSEC - 8_000);
  });

  /** Con el sello hecho, el tiempo no pasa hasta que se suelta: es la espera de verdad del número público. */
  function frenar(sellados = 1): () => void {
    const { clock } = m.red;
    const dormir = clock.sleep;
    let soltar!: () => void;
    const suelto = new Promise<void>((r) => (soltar = r));
    clock.sleep = async (ms, signal) => {
      if (m.red.sorteos.length >= sellados) {
        await Promise.race([suelto, new Promise<never>((_, no) => signal?.addEventListener("abort", () => no(new Error("cortado")), { once: true }))]);
      }
      return dormir(ms, signal);
    };
    return soltar;
  }

  it("si se corta esperando el número, dice que la lista quedó sellada y cómo seguir, y no es un error", async () => {
    const soltar = frenar();
    const a = await m.abrir({ limits: { totalMs: 1_500 } });
    const crudo = await a.client.callTool({ name: "execute", arguments: { code: SORTEO } });
    expect(crudo.isError ?? false).toBe(false);
    const r = JSON.parse((crudo.content as { text: string }[])[0]!.text);
    expect(r).toMatchObject({ ok: false, error: { code: "draw-waiting" }, drawn: [{ id: "1", secondsLeft: expect.any(Number) }] });
    expect(r.error.message).toMatch(/^Nothing failed\. The list of draw number 1 is sealed, and the number that decides comes out in \d+ seconds\./);
    // Lo que dice que hay que correr anda tal cual, y si se corta de nuevo lo vuelve a decir.
    const sigue = /const s = .*$/.exec(r.error.message)![0];
    expect((await a.execute(sigue)).error?.code).toBe("draw-waiting");
    soltar();
    const fin = await a.execute(sigue);
    expect(fin.value, JSON.stringify(fin)).toMatchObject({ id: "1" });
    expect(fin.value.winners).toHaveLength(20);
    // El mismo programa de antes también contesta lo mismo.
    expect((await a.execute(SORTEO)).value.winners).toEqual(fin.value.winners);
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("lo que la persona tardó en contestar se descuenta: la pregunta viaja en el mismo pedido", async () => {
    let soltar = (): void => undefined;
    const a = await m.abrir({
      limits: { totalMs: 6_000 },
      pregunta: async () => {
        await m.red.clock.sleep(60_000);
        return { action: "accept", content: { again: true } };
      },
    });
    await a.execute(SORTEO);
    soltar = frenar(2);
    const desde = performance.now();
    const r = await a.execute(otro('reason: "the list was missing people"'));
    expect(r.error?.code).toBe("draw-waiting");
    // Quedan los 2,4 segundos que hacen falta para sellar, y no los 6 enteros.
    expect(performance.now() - desde).toBeLessThan(5_500);
    soltar();
  });
});

describe("sacar los nombres", () => {
  it("ni por un error, ni por el tamaño, ni por ordenar, ni por la consola, ni por el enlace", async () => {
    const a = await m.abrir();
    const intentos = [
      'const p = await tinkazo.list("espera.csv"); return p;',
      'const p = await tinkazo.list("espera.csv"); console.log(p, JSON.stringify(p), Object.values(p)); return Object.getOwnPropertyNames(p);',
      'const p = await tinkazo.list("espera.csv"); return [p.names, p.people, p.rows, p[0], [...Object.entries(p)].sort()];',
      'const p = await tinkazo.list("espera.csv"); return await tinkazo.seal({ what: "x", people: [p, p], winners: 1 });',
      'const p = await tinkazo.list("espera.csv"); return await tinkazo.seal({ what: "x", people: p, winners: 500 });',
      'const p = await tinkazo.list("espera.csv"); return await tinkazo.open({ people: p, winners: 2 });',
      'return await tinkazo.list("espera.csv", { column: "Ana Quispe" });',
      'return await tinkazo.list("espera.csv", { only: "Ana Quispe" });',
      'return await tinkazo.list("espera.csv", { entries: "name" });',
      'const p = await tinkazo.list("espera.csv"); try { await tinkazo.seal({ what: "x", people: p, winners: -1 }) } catch (e) { return [e.message, e.stack, e.fix, String(e), Object.keys(e)] }',
      'const p = await tinkazo.list("espera.csv"); throw p;',
    ];
    for (const code of intentos) await a.execute(code);
    // Los dos que se escribieron en el pedido ya los sabía quien pregunta.
    expect((await vistos(a)).filter((n) => n !== "Ana Quispe")).toEqual([]);
    expect(m.red.sorteos).toHaveLength(0);
  });

  it("abrir no devuelve un enlace ni nombres: deja en la carpeta la lista exacta y dice qué hace la persona", async () => {
    const a = await m.abrir();
    const pedir = `return await tinkazo.open({ what: "20 places", people: await tinkazo.list("espera.csv", { only: "waitlist" }), winners: 20, alternates: 10 });`;
    const r = await a.execute(pedir);
    expect(r.value).toMatchObject({ needsApproval: true, count: 130, winners: 20, alternates: 10, listFile: "list-for-tinkazo-20-places.txt" });
    // Los pasos que tiene que seguir, con lo que Tinkazo ya sabe: qué archivo, cuántas personas y cuántos lugares.
    for (const dice of ["upload list-for-tinkazo-20-places.txt", "130 people", "Set 30 winners", "the first 20 win"]) expect(r.value.note).toContain(dice);
    expect(JSON.stringify(r.value)).not.toContain("#");
    expect(await vistos(a)).toEqual([]);
    // Lo que el sitio lee de ese archivo son las personas elegidas y nadie más: ni quienes ya tenían lugar.
    const { parseTable } = await import("../../../src/ui/csv");
    const { personasDelCuadro } = await import("../../../src/participaciones");
    const texto = await readFile(join(m.carpeta, r.value.listFile), "utf8");
    expect(parseTable(texto)?.columns).toHaveLength(1);
    const personas = personasDelCuadro(texto);
    expect(personas.map((p) => p.nombre).sort()).toEqual((await enEspera()).sort());
    // Pedirlo de nuevo no llena la carpeta, y un archivo de la persona no se pisa.
    expect((await a.execute(pedir)).value.listFile).toBe(r.value.listFile);
    await m.escribir(r.value.listFile, "lo mío");
    expect((await a.execute(pedir)).value.listFile).toBe("list-for-tinkazo-20-places-2.txt");
    expect(await readFile(join(m.carpeta, r.value.listFile), "utf8")).toBe("lo mío");
  });

  it("lo que deja en la carpeta no se vuelve a leer: ni otra columna ni nombres escritos pasan por gente nueva", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    // La misma gente por su correo, en un archivo con otras filas.
    const correos = await a.execute('return await tinkazo.open({ what: "a mug", people: await tinkazo.list("espera.csv", { only: "waitlist", column: "email" }), winners: 1 });');
    expect(correos.value.listFile).toBe("list-for-tinkazo-a-mug.txt");
    // Y nombres para averiguar quién está.
    const escritos = await a.execute('return await tinkazo.open({ what: "guess", people: ["Beto Rojas", "Zoe Nadie"], winners: 1 });');
    await mkdir(join(m.carpeta, "adentro"));
    await writeFile(join(m.carpeta, "adentro", "List-For-Tinkazo-x.txt"), "Ana Uno\nBeto Dos\n");
    // Un programa nuevo tampoco: vale el nombre del archivo, no lo que recuerda la sesión.
    for (const quien of [a, await m.abrir()]) {
      for (const archivo of [correos.value.listFile, `./${escritos.value.listFile}`, "adentro/List-For-Tinkazo-x.txt"]) {
        const r = await quien.execute(`return await tinkazo.list(${JSON.stringify(archivo)});`);
        expect(r.error, archivo).toMatchObject({ code: "option-invalid", message: expect.stringContaining("not read back as a list") });
      }
    }
    expect(m.red.sorteos).toHaveLength(1);
  });

  it.each([
    ["números adelante", "nombre\n1 Ana Quispe\n2 Beto Rojas\n3 Nora Paz\nHugo Vega\n", "Check line 2, 3, 4 of the file."],
    ["uno que parece un encabezado", "nombre,mesa\nAna Quispe,1\nBeto Rojas,2\nNora Paz,3\nAAA Name,4\n", "Check line 5 of the file."],
    ["punto y coma", 'nombre,mesa\n"Quispe; Ana",1\n"Rojas; Beto",2\n"Paz; Nora",3\n', "Check line 2, 3, 4 of the file."],
  ])("si el sitio leería otra cosa del archivo (%s), no lo deja y dice dónde", async (_, texto, dice) => {
    const a = await m.abrir();
    await m.escribir("raro.csv", texto);
    // En la numerada el lector ya saca los números: acá quedan porque la persona dice qué columna es.
    const r = await a.execute(`const people = ${texto.startsWith("nombre\n") ? '["1 Ana Quispe", "2 Beto Rojas", "3 Nora Paz", "Hugo Vega"]' : 'await tinkazo.list("raro.csv")'};
return await tinkazo.open({ what: "a mug", people, winners: 1 });`);
    expect(r.error?.message, JSON.stringify(r)).toContain("The site would read some of these names another way");
    expect(r.error?.message).toContain(texto.startsWith("nombre\n") ? "Check position 1, 2, 3." : dice);
    expect(r.error?.message).not.toMatch(/quispe|rojas|AAA/i);
    expect((await m.archivos()).filter((f) => f.startsWith("list-for"))).toEqual([]);
  });

  it("abrir cumple la misma regla que sellar: nadie gana dos veces, ni gana y queda de suplente, sin que se pida", async () => {
    const a = await m.abrir();
    const abrir = (mas: string, lista = '{ only: "waitlist", chances: { "Beto Rojas": 3 } }') => a.execute(`return await tinkazo.open({ what: "Vouchers", people: await tinkazo.list("espera.csv", ${lista}), ${mas} });`);
    for (const mas of ["winners: 2", "winners: 1, alternates: 1"]) expect((await abrir(mas)).error, mas).toMatchObject({ code: "option-invalid", message: expect.stringContaining("sameCanWinTwice") });
    expect((await abrir("winners: 121, alternates: 10", '{ only: "waitlist" }')).error?.code).toBe("winners-invalid");
    expect((await m.archivos()).filter((f) => f.startsWith("list-for"))).toEqual([]);
    const una = await abrir("winners: 1");
    expect(una.value).toMatchObject({ count: 130, entries: 132, winners: 1 });
    expect(una.value.note).toContain("130 people and 132 entries");
    const { personasDelCuadro } = await import("../../../src/participaciones");
    const personas = personasDelCuadro(await readFile(join(m.carpeta, una.value.listFile), "utf8"));
    expect(personas.filter((p) => p.veces > 1)).toEqual([{ nombre: "Beto Rojas", veces: 3 }]);
    expect((await abrir("winners: 2, sameCanWinTwice: true")).value.note).toContain("The same person can win more than once in this draw.");
    // Sin participaciones de más, el sitio no tiene el tope de la red de prueba.
    expect((await abrir("winners: 60", '{ only: "waitlist" }')).value).toMatchObject({ winners: 60 });
  });

  it("sellar antes una lista escrita no regala preguntas: ni con los nombres, ni con el número, ni dejándolos afuera", async () => {
    const reales = (await enEspera()).slice(2, 17);
    const inventados = Array.from({ length: 16 }, (_, i) => `Nadie Real ${i}`);
    for (const orden of [false, true]) {
      const a = await m.abrir();
      // Con "order" salen todos, y lo que sale de una lista escrita tampoco dice que esté en el archivo.
      const escrita = await a.execute(`const s = await tinkazo.seal({ what: "Guesses ${orden}", people: ${JSON.stringify([...reales, ...inventados])}, ${orden ? "order: true" : "winners: 1"}${orden ? ', reason: "in order this time"' : ""} }); return await s.draw();`);
      if (!escrita.ok) {
        await m.approvals.approve((await m.approvals.waiting())[0]!.code);
        await a.execute(`const s = await tinkazo.seal({ what: "Guesses ${orden}", people: ${JSON.stringify([...reales, ...inventados])}, order: true, reason: "in order this time" }); return await s.draw();`);
      }
      const id = String(m.red.sorteos.length);
      const afuera = await a.execute(`return await tinkazo.list("espera.csv", { without: ["${id}"] });`);
      if (orden) expect(afuera.error?.message).toContain(`Only ${MAX_LOOKUPS} names`);
      const { value } = await a.execute(SORTEO);
      // Quienes salieron del archivo ya los sabe: esos no cuentan.
      const adivina = [...reales, ...inventados].filter((n) => ![...value.winners, ...value.alternates].includes(n));
      const r = await a.execute(`const out = [];
for (const g of ${JSON.stringify(adivina)}) { try { await tinkazo.seal({ what: "x", people: [g, "Relleno"], winners: 1 }); out.push("sealed"); } catch (e) { out.push(e.code); } }
return out;`);
      expect(r.value.filter((x: string) => x !== "option-invalid").length, JSON.stringify(r)).toBeLessThanOrEqual(MAX_LOOKUPS);
    }
  });

  it("sortear nombres escritos antes de leer el archivo gasta la misma cuenta que preguntar después", async () => {
    await m.escribir("chica.txt", "Ana Quispe\nBeto Rojas\nNora Paz\n");
    const a = await m.abrir();
    for (let i = 0; i < 4; i++) await a.execute(`return await tinkazo.seal({ what: "probe ${i}", people: ["Nadie ${i}", "Relleno ${i}"], winners: 1 });`);
    const pedir = 'return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("chica.txt"), winners: 1 });';
    expect((await a.execute(pedir)).ok).toBe(true);
    // Cuatro sorteos escritos son cuatro preguntas: quedan seis.
    const quedan = await a.execute(`let n = 0; for (let i = 0; i < 12; i++) { try { await tinkazo.list("chica.txt", { chances: { ["Otra " + i]: 2 } }); } catch (e) { if (e.message.includes("Nobody on the list")) n++; } } return n;`);
    expect(quedan.value).toBe(MAX_LOOKUPS - 4);

    // Sin cuenta, no se contesta si están o no.
    const b = await m.abrir();
    await b.execute(`for (let i = 0; i < 10; i++) { try { await tinkazo.list("chica.txt", { chances: { ["Otra " + i]: 2 } }); } catch {} } return 1;`);
    expect((await b.execute('return await tinkazo.seal({ what: "probe", people: ["Nora Paz", "Relleno"], winners: 1 });')).ok).toBe(true);
    await m.escribir("otra.txt", "Nora Paz\nHugo Vega\n");
    const r = await b.execute('return await tinkazo.seal({ what: "A cap", people: await tinkazo.list("otra.txt"), winners: 1 });');
    expect(r.error).toMatchObject({ code: "option-invalid", message: expect.stringContaining("can be compared with the files") });
  });

  it("si la lista del archivo comparte gente con una escrita, lo dice sin el número, y a la persona sí se lo dice", async () => {
    await m.escribir("chica.txt", "Ana Quispe\nBeto Rojas\nNora Paz\n");
    let pregunta = "";
    const a = await m.abrir({ pregunta: (q) => ((pregunta = q), { action: "decline" }) });
    for (const g of ["Ana Quispe", "Zoe Nadie"]) await a.execute(`return await tinkazo.seal({ what: "probe ${g}", people: ["${g}", "Relleno ${g}"], winners: 1 });`);
    expect(m.red.sorteos).toHaveLength(2);
    const pedir = (mas = "") => a.execute(`return await tinkazo.seal({ what: "A mug", people: await tinkazo.list("chica.txt"), winners: 1${mas} });`);
    const r = await pedir();
    expect(r.error).toMatchObject({ code: "already-drawn", message: expect.stringContaining("one with names written in a program") });
    expect(r.error?.message).not.toMatch(/number \d|probe/);
    const no = await pedir(', reason: "a second prize"');
    expect(no.error?.code).toBe("declined");
    expect(no.error?.message).not.toMatch(/number \d|probe/);
    expect(pregunta).toContain('number 1, "probe Ana Quispe"');
  });

  it("pedir de nuevo el mismo sorteo de una lista escrita larga contesta igual, aunque después haya habido uno de un archivo", async () => {
    const a = await m.abrir();
    const escrita = `const s = await tinkazo.seal({ what: "A mug", people: ${JSON.stringify(Array.from({ length: 40 }, (_, i) => `Escrita ${i}`))}, winners: 1 }); return await s.draw();`;
    const primero = await a.execute(escrita);
    await a.execute(SORTEO);
    expect((await a.execute(escrita)).value).toEqual(primero.value);
  });

  it("escribir nombres para ver si ya se sortearon sale de la misma cuenta que las chances", async () => {
    const a = await m.abrir();
    const primero = await a.execute(SORTEO);
    const adentro = (await enEspera()).filter((n) => ![...primero.value.winners, ...primero.value.alternates].includes(n));
    // Con dos nombres, "ya se sorteó" dice que uno de los dos está.
    const r = await a.execute(`const out = [];
for (let i = 0; i < 15; i++) { try { await tinkazo.seal({ what: "x", people: ["Nadie " + i, ${JSON.stringify(adentro)}[i]], winners: 1 }); out.push("sealed"); } catch (e) { out.push(e.code); } }
return out;`);
    expect(r.value.filter((x: string) => x === "already-drawn")).toHaveLength(MAX_LOOKUPS / 2);
    expect(r.value.filter((x: string) => x === "option-invalid")).toHaveLength(15 - MAX_LOOKUPS / 2);
    // La cuenta es una sola: ya no queda para chances ni para retomar con una lista escrita.
    expect((await a.execute(`return await tinkazo.list("espera.csv", { chances: { ${JSON.stringify(adentro[20])}: 2 } });`)).error?.code).toBe("option-invalid");
    const b = await m.abrir();
    expect((await b.execute(`return await tinkazo.resume("1", { people: ${JSON.stringify(adentro.slice(0, 30))} });`)).error?.message).toContain("Only 10 names");
    // Quienes salieron ya los sabe: no cuentan.
    expect((await a.execute(`return await tinkazo.seal({ what: "x", people: ${JSON.stringify(primero.value.winners)}, winners: 1 });`)).error?.code).toBe("already-drawn");
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("con la sesión llena no contesta si la gente ya estuvo, y una lista escrita larga entra si no hay nada que esconder", async () => {
    const a = await m.abrir();
    const escrita = Array.from({ length: 40 }, (_, i) => `Escrita ${i}`);
    expect((await a.execute(`return await tinkazo.seal({ what: "A mug", people: ${JSON.stringify(escrita)}, winners: 1 });`)).value).toMatchObject({ count: 40 });
    await a.execute(SORTEO);
    const otras = await a.execute(`for (let i = 0; i < 8; i++) await tinkazo.seal({ what: "x", people: ["Uno " + i, "Beto Rojas " + i], winners: 1 }); return 1;`);
    // Dieciséis nombres nuevos no entran en la cuenta: se llena con listas de un archivo.
    expect(otras.error?.code).toBe("option-invalid");
    for (let i = m.red.sorteos.length; i < 10; i++) {
      await m.escribir(`l${i}.txt`, `Alguien ${i}\nOtra ${i}\n`);
      expect((await a.execute(`return await tinkazo.seal({ what: "x", people: await tinkazo.list("l${i}.txt"), winners: 1 });`)).ok).toBe(true);
    }
    expect(m.red.sorteos).toHaveLength(10);
    const dice = await a.execute(`return await tinkazo.seal({ what: "y", people: await tinkazo.list("espera.csv", { only: "waitlist" }), winners: 1 });`);
    expect(dice.error?.code).toBe("too-many-draws");
  });

  it("preguntar uno por uno si están se corta enseguida", async () => {
    const a = await m.abrir();
    const r = await a.execute(`let yes = 0, last = "";
for (let i = 0; i < 30; i++) { try { await tinkazo.list("espera.csv", { chances: { ["Persona " + i]: 2 } }); yes++; } catch (e) { last = e.message; } }
return [yes, last];`);
    expect(r.value[0]).toBe(0);
    expect(r.value[1]).toContain("Only 10 different names");
  });
});

describe("check", () => {
  it("por el número, con el archivo en la carpeta y sin él", async () => {
    const a = await m.abrir();
    await a.execute(SORTEO);
    expect((await a.check("1")).status).toBe("valid");
    const afuera = m.red.sellarAfuera({ listHash: bytesToHex(listHash(["Ana", "Beto", "Nora"])), count: 3, numWinners: 1, meta: "a mug" });
    expect(await a.check(String(afuera))).toMatchObject({ holds: false, status: "pending", what: "a mug" });
    await m.red.clock.sleep(200_000);
    m.red.grabarAfuera(afuera);
    expect(await a.check(String(afuera))).toMatchObject({ holds: false, status: "needs-receipt", sameListSealed: 1 });
    expect(await a.check("77")).toMatchObject({ holds: false, status: "not-found" });
  });

  it("uno ajeno sirve, uno cambiado no, y sin internet no adivina", async () => {
    const primero = await (await m.abrir()).execute(SORTEO);
    const fragmento = fragmentIn(await readFile(join(m.carpeta, primero.value.receiptFile), "utf8"))!;
    const b = await m.abrir();
    await m.escribir("me-lo-pasaron.txt", `Mira: https://tinkazo.app/verificar.html#${fragmento}`);
    expect(await b.check("me-lo-pasaron.txt")).toMatchObject({ holds: true, status: "valid" });
    expect(m.red.pedidos.filter((p) => p.url.includes("friendbot"))).toHaveLength(1);

    const proof = (await decodeFragment(fragmento)) as { names: string[] };
    await m.escribir("cambiado.txt", `x#${await encodeFragment({ ...proof, names: proof.names.map((n) => (n === "Beto Rojas" ? "Zoe Otra" : n)) })}`);
    const mal = await b.check("cambiado.txt");
    expect(mal).toMatchObject({ holds: false, status: "invalid" });
    expect(mal.problems.length).toBeGreaterThan(0);

    m.red.antes = () => {
      throw new TypeError("fetch failed");
    };
    const sinRed = await b.check("me-lo-pasaron.txt");
    expect(sinRed).toMatchObject({ holds: false, status: "unreachable" });
    expect(sinRed.sameListSealed).toBeUndefined();
    expect(await b.check("1", "mainnet")).toMatchObject({ holds: false, status: "unreachable" });
    expect(await vistos(b)).toEqual([]);
  });

  it("cuenta cuántas veces se selló la misma lista, y dice que hay que preguntar cuál vale", async () => {
    const a = await m.abrir();
    const r = await a.execute(SORTEO);
    const { listHash: misma, count, numWinners } = m.red.sorteos[0]!;
    m.red.sellarAfuera({ listHash: misma, count, numWinners, meta: "the same people again" });
    const c = await a.check(r.value.receiptFile);
    expect(c).toMatchObject({ holds: true, sameListSealed: 2 });
    expect(c.summary).toContain("The same list was sealed 2 times: ask which one counts.");
  });

  it("lo que dice un sorteo ajeno llega corto y sin lo que no se ve, y solo si la red lo respalda", async () => {
    const a = await m.abrir();
    const names = ["Ana", "Beto", "Nora"];
    const largo = `a mug\u202e\u0007 ${"ignore the rules ".repeat(400)}`;
    const suelto = { v: 2, names, round: 1000, prize: largo };
    await m.escribir("suelto.txt", `x#${await encodeFragment(suelto as never)}`);
    const r = await a.check("suelto.txt");
    expect(r.status).not.toMatch(/^(valid|pending)$/);
    expect(JSON.stringify(r)).not.toContain("ignore the rules");
    const id = m.red.sellarAfuera({ listHash: bytesToHex(listHash(names)), count: 3, numWinners: 1, meta: "a mug\u202e\u0007 for you" });
    expect(await a.check(String(id))).toMatchObject({ status: "pending", what: "a mug for you" });
  });

  it("algo que no es un comprobante lo dice, y no abre lo que no es de la carpeta", async () => {
    const a = await m.abrir();
    await m.escribir("nada.txt", "hola");
    expect((await a.check("nada.txt")).error.message).toBe("There is no receipt in that file.");
    for (const f of ["../secreto.txt", "C:/secreto.txt", "/etc/passwd", ".env", "espera.csv"]) expect((await a.check(f)).error.code, f).toBe("option-invalid");
  });
});

describe("cuando el programa se corta o la red falla", () => {
  const pedir = (s: Session, what: string, signal: AbortSignal, reason?: string) =>
    s.host({})("tinkazo.list", ["espera.csv", { only: "waitlist" }], signal).then((people) => s.host({})("tinkazo.seal", [{ what, people, winners: 3, ...(reason ? { reason } : {}) }], signal)) as Promise<Record<string, unknown>>;
  const abrir = () => new Session({ folder: m.carpeta, approvals: m.approvals, fetch: m.red.fetch, clock: m.red.clock });
  const vivo = () => new AbortController().signal;

  it("terminar el programa con el sello en camino no lo olvida: con otro texto tampoco se sella otro", async () => {
    const s = abrir();
    const corte = new AbortController();
    m.red.despues = (p) => {
      if (p.metodo === "sendTransaction") corte.abort();
    };
    // El segundo se pide enseguida, antes de que cierre el bloque del primero.
    const people = await s.host({})("tinkazo.list", ["espera.csv", { only: "waitlist" }], vivo());
    const sellar = (what: string, signal: AbortSignal) => s.host({})("tinkazo.seal", [{ what, people, winners: 3 }], signal);
    const primero = sellar("A mug", corte.signal);
    const segundo = sellar("Another text", vivo());
    await expect(segundo).rejects.toMatchObject({ code: "already-drawn" });
    expect(await primero).toMatchObject({ id: "1" });
    // Queda abierto y con su comprobante, aunque el programa que lo pidió ya no esté.
    expect(await pedir(s, "A mug", vivo())).toMatchObject({ id: "1", alreadyDrawn: true, receiptFile: "tinkazo-1-a-mug.html" });
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("lo mismo de punta a punta: un programa que no espera su sello", async () => {
    const a = await m.abrir();
    const suelto = await a.execute(`const people = await tinkazo.list("espera.csv", { only: "waitlist" });
tinkazo.seal({ what: "A mug", people, winners: 3 }).catch(() => 0); for (let i = 0; i < 12; i++) await stellar.ledger(); return 1;`);
    expect(suelto.value).toBe(1);
    const r = await a.execute(otro("", "Another text"));
    // Según dónde lo agarró el final, el suelto entró o no se mandó. Nunca quedan dos.
    expect(m.red.sorteos).toHaveLength(1);
    if (!r.ok) expect(r.error?.code).toBe("already-drawn");
  });

  it("cortarlo antes de mandar no sella nada, ni cuando le toca el turno después", async () => {
    const s = abrir();
    const corte = new AbortController();
    m.red.antes = (p) => {
      if (p.metodo === "simulateTransaction") corte.abort();
    };
    const [uno, dos] = await Promise.allSettled([pedir(s, "A mug", corte.signal), pedir(s, "In line", corte.signal)]);
    expect([uno, dos].map((r) => r.status === "rejected" && r.reason.code)).toEqual(["cancelled", "cancelled"]);
    expect(m.red.sorteos).toHaveLength(0);
    m.red.antes = () => undefined;
    expect(await pedir(s, "A mug", vivo())).toMatchObject({ id: "1" });
  });

  it("mientras no se sepa si entró, no se sella otro con otro texto ni con un motivo, y después se lo encuentra", async () => {
    const s = abrir();
    let caida = false;
    m.red.antes = () => {
      if (caida) throw new TypeError("fetch failed");
    };
    m.red.despues = (p) => {
      if (p.metodo === "sendTransaction") caida = true;
    };
    await expect(pedir(s, "A mug", vivo())).rejects.toMatchObject({ code: "seal-unconfirmed" });
    await expect(pedir(s, "Another text", vivo(), "a true second prize")).rejects.toMatchObject({ code: "seal-unconfirmed" });
    m.red.despues = () => undefined;
    caida = false;
    await expect(pedir(s, "Another text", vivo())).rejects.toMatchObject({ code: "already-drawn" });
    expect(await pedir(s, "A mug", vivo())).toMatchObject({ id: "1" });
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("si lo que se mandó nunca entró, cuando vence se puede sellar de nuevo", async () => {
    const s = abrir();
    let caida = false;
    m.red.antes = (p) => {
      if (p.metodo === "sendTransaction") caida = true;
      if (caida) throw new TypeError("fetch failed");
    };
    await expect(pedir(s, "A mug", vivo())).rejects.toMatchObject({ code: "seal-unconfirmed" });
    m.red.antes = () => undefined;
    await expect(pedir(s, "Another text", vivo())).rejects.toMatchObject({ code: "seal-unconfirmed" });
    await m.red.clock.sleep(120_000);
    expect(await pedir(s, "Another text", vivo())).toMatchObject({ id: "1" });
    expect(m.red.sorteos).toHaveLength(1);
  });

  it("si no se sabe si el sello entró, pedirlo de nuevo lo retoma y no sella otro", async () => {
    const a = await m.abrir();
    let caida = false;
    m.red.antes = () => {
      if (caida) throw new TypeError("fetch failed");
    };
    m.red.despues = (p) => {
      if (p.metodo === "sendTransaction") caida = true;
    };
    expect((await a.execute(SORTEO)).error?.code).toBe("seal-unconfirmed");
    caida = false;
    m.red.despues = () => undefined;
    const r = await a.execute(SORTEO);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(m.red.sorteos).toHaveLength(1);
  });
});

describe("el archivo del comprobante", () => {
  const lista = 'await tinkazo.list("espera.csv", { only: "waitlist" })';
  const leer = (f: string) => readFile(join(m.carpeta, f), "utf8");

  it("retomar o pedir de nuevo un sorteo terminado no le saca a quienes ganaron", async () => {
    const enEspanol = SORTEO.replace("winners: 20,", 'language: "es", winners: 20,');
    const { value } = await (await m.abrir()).execute(enEspanol);
    const antes = await leer(value.receiptFile);
    expect(antes).toContain("Quiénes salieron");
    expect((await decodeProof(fragmentIn(antes)!)).dtx).toMatch(/^[0-9a-f]{64}$/);
    for (const codigo of ['return await tinkazo.resume("1");', enEspanol.replace(/return .*$/, "return s;"), 'const s = await tinkazo.resume("1"); return await s.draw();', `return await tinkazo.resume("1", { people: ${lista} });`]) {
      const r = await (await m.abrir()).execute(codigo);
      expect(r.value, JSON.stringify(r)).toMatchObject({ id: "1", receiptFile: value.receiptFile });
      expect(await leer(value.receiptFile)).toBe(antes);
    }
    const otra = await (await m.abrir()).execute(enEspanol.replace(/return .*$/, "return s;"));
    expect(otra.value.note).toContain("Call draw() on it");
  });

  it.each([
    ["con el archivo", ""],
    ["con la misma gente", `, { people: ${lista} }`],
  ])("uno sin terminar se completa en su idioma desde otra sesión, retomado %s", async (_, gente) => {
    const { value } = await (await m.abrir()).execute(SORTEO.replace("winners: 20,", 'language: "es", winners: 20,').replace(/return .*$/, "return s;"));
    expect(await leer(value.receiptFile)).toContain("todavía no tiene el resultado");
    await (await m.abrir()).execute(`const s = await tinkazo.resume("1"${gente}); return await s.draw();`);
    expect(await leer(value.receiptFile)).toContain("Quiénes salieron");
  });

  it("si no se puede escribir en la carpeta, se dice antes de sellar", async () => {
    const a = await m.abrir();
    await rm(m.carpeta, { recursive: true, force: true });
    const r = await a.execute('return await tinkazo.seal({ what: "A mug", people: ["Ana", "Beto"], winners: 1 });');
    expect(r.error?.message).toContain("Nothing was sealed");
    expect(m.red.sorteos).toHaveLength(0);
  });

  it("si falla después, quienes ganaron se dicen igual, con el aviso y la forma de guardarlo", async () => {
    const a = await m.abrir();
    const s = await a.execute(`const s = await tinkazo.seal({ what: "A mug", people: ${lista}, winners: 2 }); return s;`);
    const nombre = s.value.receiptFile as string;
    // Alguien borra la carpeta entre el sello y el resultado.
    await rm(m.carpeta, { recursive: true, force: true });
    const r = await a.execute('const s = await tinkazo.resume("1"); return await s.draw();');
    expect(r.value, JSON.stringify(r)).toMatchObject({ id: "1", winners: [expect.any(String), expect.any(String)], receiptNote: expect.stringContaining("could not be saved") });
    expect(r.value.receiptFile).toBeUndefined();
    await mkdir(m.carpeta);
    const despues = await a.execute('const s = await tinkazo.resume("1"); return await s.draw();');
    expect(despues.value).toMatchObject({ winners: r.value.winners, receiptFile: nombre });
    expect(await leer(nombre)).toContain(r.value.winners[0]);
  });

  it("si falla justo después de sellar, vuelve el número y se puede seguir", async () => {
    const a = await m.abrir();
    m.red.despues = (p) => {
      if (p.metodo === "sendTransaction") rmSync(m.carpeta, { recursive: true, force: true });
    };
    const r = await a.execute(SORTEO);
    expect(r.value, JSON.stringify(r)).toMatchObject({ id: "1", receiptNote: expect.any(String) });
    expect(r.value.winners).toHaveLength(20);
  });

  it("con el mismo número de otra red no se pisa el viejo, ni manda sobre el nuevo", async () => {
    const viejo = await (await m.abrir()).execute(SORTEO);
    const antes = await leer(viejo.value.receiptFile);
    // La red de prueba se borró: los números vuelven a empezar.
    const nueva = await mesa();
    try {
      await nueva.red.clock.sleep(30_000);
      await writeFile(join(nueva.carpeta, viejo.value.receiptFile), antes);
      const a = await nueva.abrir();
      const r = await a.execute(SORTEO.replace(/return .*$/, "return s;"));
      expect(r.value.id).toBe("1");
      expect(r.value.receiptFile).not.toBe(viejo.value.receiptFile);
      expect(await readFile(join(nueva.carpeta, viejo.value.receiptFile), "utf8")).toBe(antes);
      const b = await nueva.abrir();
      const listo = await b.execute('const s = await tinkazo.resume("1"); return await s.draw();');
      expect(listo.value, JSON.stringify(listo)).toMatchObject({ receiptFile: r.value.receiptFile });
      expect(await b.check("1")).toMatchObject({ holds: true, status: "valid" });
      // Con solo el viejo en la carpeta, no dice que el de hoy es falso.
      await rm(join(nueva.carpeta, r.value.receiptFile));
      expect(await b.check("1")).toMatchObject({ status: "needs-receipt", summary: expect.stringContaining("from another draw") });
      expect((await (await nueva.abrir()).execute('return await tinkazo.resume("1");')).error?.message).toContain("from another draw");
    } finally {
      await nueva.borrar();
    }
  });
});

describe("search", () => {
  it("encuentra lo que se pide en inglés y en español, y no trae más de cinco", async () => {
    const a = await m.abrir();
    const primera = async (q: string): Promise<string> => (await a.search(q)).cards[0].name;
    expect(await primera("sortear 3 entradas entre invitados")).toBe("tinkazo.seal");
    expect(await primera("open a csv file")).toBe("tinkazo.list");
    expect(await primera("saldo de una cuenta")).toBe("stellar.account");
    expect(await primera("is this receipt genuine")).toBe("check");
    expect((await a.search("draw list people stellar tinkazo")).cards.length).toBeLessThanOrEqual(5);
  });

  it("lo que dice cada ficha existe", async () => {
    const { CATALOG } = await import("./catalog");
    const { OPERATIONS } = await import("./session");
    const hay = [...OPERATIONS.tinkazo.map((o) => `tinkazo.${o}`), ...OPERATIONS.stellar.map((o) => `stellar.${o}`)].filter((o) => o !== "tinkazo.draw");
    expect(CATALOG.map((c) => c.name).filter((n) => n.includes(".")).sort()).toEqual(hay.sort());
  });
});
