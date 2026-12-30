import { expect, it } from "vitest";
import { isAmong, isDecorated, personKey, readName, samePerson, type PersonName } from "./person";

/** Cuántos de una lista están también en la otra. */
const enComun = (a: PersonName[], b: PersonName[]): number => Math.min(a.filter(isAmong(b)).length, b.filter(isAmong(a)).length);

/** Una sola regla para saber si dos nombres son la misma persona. Se prueba con todo Unicode, así no queda un signo sin mirar. */

const mismos = (a: string, b: string): boolean => samePerson(readName(a), readName(b));
const TODO = Array.from({ length: 0x20000 }, (_, i) => i)
  .filter((c) => c < 0xd800 || c > 0xdfff)
  .map((c) => String.fromCodePoint(c));
/** Una letra latina de verdad o un número: con una de más, el nombre es otro. */
const cambiaElNombre = (c: string): boolean => /[0-9]/.test(c) || (/[\p{Lu}\p{Ll}\p{Lt}]/u.test(c) && /\p{Script=Latin}/u.test(c) && !/[\ua78b\ua78c]/.test(c) && c.normalize("NFD") === c.normalize("NFKD")) || /[\ufb00-\ufb06\u0132\u0133\u0149\u017f\u01c4-\u01cc\u01f1-\u01f3\u1e9a\u1e9b]/.test(c);

it("agregar cualquier adorno, en cualquier lugar, no hace a otra persona ni sale más barato que el nombre", () => {
  const nombre = "Ana Paz";
  const mal = TODO.filter((c) => !cambiaElNombre(c)).filter((c, i) => {
    const donde = i % (nombre.length + 1);
    const con = readName(nombre.slice(0, donde) + c + nombre.slice(donde));
    return !samePerson(con, readName(nombre)) || !con.readings.includes("anapaz") || !isDecorated(con, "anapaz");
  });
  expect(mal.map((c) => c.codePointAt(0)?.toString(16)).slice(0, 20)).toEqual([]);
});

it("varios adornos juntos tampoco, aunque sean más que las letras del nombre", () => {
  const adornos = TODO.filter((c) => !cambiaElNombre(c) && /[\p{L}\p{N}\p{S}\p{P}\p{M}]/u.test(c));
  // Siempre los mismos: cada vuelta salta por la lista con un paso distinto.
  for (let vuelta = 0; vuelta < 400; vuelta++) {
    const elegidos = Array.from({ length: 1 + (vuelta % 12) }, (_, i) => adornos[(vuelta * 7919 + i * 104729) % adornos.length] as string);
    const con = [..."Nora Vega"].map((l, i) => l + (elegidos[i] ?? "")).join("") + elegidos.slice(9).join("");
    expect(mismos(con, "Nora Vega"), con).toBe(true);
    const lee = readName(con);
    expect(!lee.whole || lee.readings.includes("noravega"), con).toBe(true);
  }
});

it("una letra escrita con otro estilo es esa letra, en cualquier nombre", () => {
  const mal = TODO.filter((c) => {
    const letra = c.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    return /^[a-z]$/.test(letra) && !(mismos(`Mil${c}ne Soto`, `Mil${letra}ne Soto`) && mismos(`${c}lvo Soto`, `${letra}lvo Soto`));
  });
  expect(mal).toEqual([]);
  for (const como of ["B\u1d49\u1d57\u1d52 \u1d9c\u02b3\u1d58\u1dbb", "\u1d2e\u1d49\u1d57\u1d52 \u1d9c\u02b3\u1d58\u1dbb", "\u24b7\u24d4\u24e3\u24de \u24b8\u24e1\u24e4\u24e9", "\u{1d401}\u{1d41e}\u{1d42d}\u{1d428} \u{1d402}\u{1d42b}\u{1d42e}\u{1d433}", "\uff22\uff45\uff54\uff4f Cruz", "Bet\u00ba Cruz"]) {
    // Y con un adorno encima: las letras reemplazadas y el signo de más, a la vez.
    for (const mas of ["", "\u2122", "\u00b9", "\u02bc", " \u{1F389}"]) expect(mismos(`${como}${mas}`, "Beto Cruz"), como + mas).toBe(true);
    expect(mismos(como, "Ana Quispe"), como).toBe(false);
  }
});

it("quien pregunta con adornos paga por todos los nombres que se pueden leer", () => {
  expect(readName("Ana Quispe").readings).toEqual(["anaquispe"]);
  expect([...readName("Ana Paz\u1d52\u02e2").readings].sort()).toEqual(["anapaz", "anapazo", "anapazos", "anapazs"]);
  // Con demasiados no se cuentan: no entran en ninguna cuenta.
  const largo = `Ana ${"\u1d43\u1d49\u1d52".repeat(10)}`;
  expect(readName(largo)).toMatchObject({ whole: false, readings: [] });
  expect([mismos(largo, "Ana Aoe"), mismos(largo, "Ana Aoz")]).toEqual([true, false]);
});

it("las letras y los números de verdad siguen contando, en cualquier alfabeto", () => {
  expect([personKey("\u{1F389}"), personKey("\u24b6na"), personKey("I\u00f1\u00e9s 2"), personKey("LUZ-MARINA  Soto.")]).toEqual(["\u{1F389}", "ana", "ines2", "luzmarinasoto"]);
  const distintos = ["Ana", "Anai", "Ana 1", "Ana 2", "\u0410\u043d\u0430", "\u0645\u0631\u064a\u0645", "\u5f20\u4f1f", "\u5f20\u4e3d", "\uae40\ubbfc\uc900", "1042", "1043", "1-12", "11-2", "ana.b@example.org", "anab@example.org", "ana1@example.org", "ana_1@example.org"];
  distintos.forEach((a, i) => distintos.slice(i + 1).forEach((b) => expect(mismos(a, b), `${a} ${b}`).toBe(false)));
  for (const correo of ["- ana.b@example.org -", "<Ana.B@example.org>", "ana.b@example.org \u{1F389}"]) expect(mismos(correo, "ana.b@example.org"), correo).toBe(true);
  // Con el apellido en otra escritura son dos personas, y con un número chiquito también: alguien lo puso para distinguirlas.
  for (const [a, b] of [["Ana \u674e", "Ana \u738b"], ["Ana\u00b9", "Ana\u00b2"]] as const) expect(isDecorated(readName(a), personKey(b)) || isDecorated(readName(b), personKey(a))).toBe(false);
});

it("lo que forma el nombre en su escritura no es un adorno: la vocal larga, la que se repite, el sonido y las vocales de la India y de Tailandia", () => {
  for (const [a, b] of [
    ["\u4f50\u3005\u6728", "\u4f50\u6728"], ["\u30e6\u30fc\u30ea", "\u30e6\u30ea"], ["\u304b\u3068\u3046", "\u304c\u3068\u3046"], ["\u307f\u3059\u309e", "\u307f\u3059"],
    ["\u0930\u093e\u092e", "\u0930\u092e\u093e"], ["\u0e2a\u0e21\u0e46", "\u0e2a\u0e21"], ["\u0e21\u0e35\u0e19\u0e32", "\u0e21\u0e32\u0e19\u0e35"], ["\u0e21\u0e34\u0e19", "\u0e21\u0e19"],
  ] as const) expect(mismos(a, b), `${a} ${b}`).toBe(false);
  // Escrito con la marca aparte o en un solo carácter es el mismo, y lo que en las demás escrituras se puede dejar afuera, también.
  for (const [a, b] of [["\u304c\u3068\u3046", "\u304b\u3099\u3068\u3046"], ["\u0645\u064f\u062d\u0645\u0651\u062f", "\u0645\u062d\u0645\u062f"], ["\u0645\u0640\u062d\u0645\u062f", "\u0645\u062d\u0645\u062f"], ["\u0410\u043d\u0434\u0440\u0435\u0439", "\u0410\u043d\u0434\u0440\u0435\u0438\u0306"], ["D\u02bcAngelo", "D'Angelo"]] as const) expect(mismos(a, b), `${a} ${b}`).toBe(true);
});

it("cuenta cuánta gente comparten dos listas, y uno que se lee como varios vale por uno", () => {
  const leer = (l: string[]) => l.map(readName);
  expect(enComun(leer(["Ana Paz", "Beto Cruz", "Nora Vega"]), leer(["beto cruz.", "N\u1d52ra Vega\u2122", "Zoe Luna"]))).toBe(2);
  expect(enComun(leer(["Ana Paz\u1d52\u02e2"]), leer(["Ana Paz", "Ana Pazo", "Ana Pazos"]))).toBe(1);
  // Cinco mil contra cinco mil, con otra escritura al lado, no traba a nadie.
  const muchos = (de: string) => leer(Array.from({ length: 5_000 }, (_, i) => `${de} ${i} \u674e\u4f1f`));
  expect(enComun(muchos("Ana"), muchos("ana."))).toBe(5_000);
});
