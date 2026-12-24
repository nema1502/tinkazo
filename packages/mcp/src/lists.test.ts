import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { giveChances, readList } from "./lists";
import type { TinkazoError } from "../../sdk/src/errors";

let raiz: string;
let carpeta: string;
beforeAll(async () => {
  raiz = await mkdtemp(join(tmpdir(), "tinkazo-listas-"));
  carpeta = join(raiz, "abierta");
  await mkdir(join(carpeta, "listas"), { recursive: true });
  await mkdir(join(carpeta, ".oculta"));
  await writeFile(join(raiz, "secreto.csv"), "Ana\nBeto\n");
  await writeFile(join(carpeta, ".claves.txt"), "clave\notra\n");
  await writeFile(join(carpeta, ".oculta", "x.txt"), "clave\notra\n");
  await writeFile(join(carpeta, "clave.pem"), "clave\n");
  await writeFile(join(carpeta, "listas", "a.csv"), "Nombre,Participaciones\nAna Quispe,3\nBeto Rojas,1\n");
});
afterAll(() => rm(raiz, { recursive: true, force: true }));

const conEstados = async (estados: string[], columna = "approval_status"): Promise<string> => {
  await writeFile(join(carpeta, "e.csv"), `name,${columna}\n${estados.map((e, i) => `Persona ${String.fromCharCode(65 + (i % 26))}${i},${e}`).join("\n")}\n`);
  return "e.csv";
};
const falla = async (p: Promise<unknown>): Promise<TinkazoError> =>
  p.then(
    () => Promise.reject(new Error("tenía que fallar")),
    (e: TinkazoError) => e,
  );

describe("solo listas de la carpeta", () => {
  it("lee las de adentro, con sus participaciones", async () => {
    const r = await readList(carpeta, "listas/a.csv", { entries: "Participaciones" });
    expect(r.people).toEqual([{ name: "Ana Quispe", entries: 3 }, { name: "Beto Rojas", entries: 1 }]);
    expect(r.rows).toEqual([0, 1]);
    expect((await readList(carpeta, "listas/a.csv")).note).toContain("Participaciones");
  });

  it("nada de afuera, ni escondido, ni que no sea una lista", async () => {
    for (const f of ["../secreto.csv", "listas/../../secreto.csv", join(raiz, "secreto.csv"), "/etc/passwd", "C:\\x.csv", "~/x.csv", "a.csv:x.csv", ".claves.txt", ".oculta/x.txt", "clave.pem", "listas", "", 7, null]) {
      expect((await falla(readList(carpeta, f))).code, String(f)).toBe("option-invalid");
    }
  });

  it("un enlace que sale de la carpeta tampoco", async ({ skip }) => {
    try {
      await symlink(join(raiz, "secreto.csv"), join(carpeta, "enlace.csv"));
    } catch {
      return skip("esta máquina no deja crear enlaces");
    }
    expect((await falla(readList(carpeta, "enlace.csv"))).message).toContain("Only files inside the folder");
  });
});

describe("la lista de espera", () => {
  it.each(["waitlist", "Waitlisted", "WAIT LIST", "wait_list", "Waiting list", "on_waitlist", "Lista de espera", "En lista de espera", "en espera"])("reconoce %s", async (como) => {
    const f = await conEstados([como, "approved", como, como, "declined"]);
    expect((await readList(carpeta, f, { only: "waitlist" })).people).toHaveLength(3);
    expect((await readList(carpeta, f)).note).toContain('only: "waitlist" leaves 3');
  });

  it("si no la reconoce, dice qué estados hay y cuántos de cada uno, y se puede usar uno tal cual", async () => {
    const f = await conEstados(["Cola B", "Cola B", "approved", "approved", "approved", "Cola B", "Cola B", "Zoe Unica"]);
    const e = await falla(readList(carpeta, f, { only: "waitlist" }));
    expect(e.message).toContain('"Cola B" (4), "approved" (3) and 1 more with another one');
    // Un estado que tiene una sola persona podría ser su nombre: se cuenta y no se dice.
    expect(e.message).not.toContain("Zoe");
    expect((await readList(carpeta, f, { only: "Cola B" })).people).toHaveLength(4);
  });

  it("si la columna de estado trae nombres, no los muestra", async () => {
    const f = await conEstados(["Ana Quispe", "Beto Rojas", "Nora Paz"], "status");
    const e = await falla(readList(carpeta, f, { only: "waitlist" }));
    expect(e.message + e.fix).not.toMatch(/Quispe|Rojas|Paz/);
    expect((await falla(readList(carpeta, f, { only: "Ana Quispe" }))).code).toBe("option-invalid");
  });
});

describe("lo que nadie ve en pantalla se dice antes de sellar", () => {
  const leer = async (texto: string, options: Record<string, unknown> = {}) => {
    await writeFile(join(carpeta, "s.txt"), texto);
    return readList(carpeta, "s.txt", options);
  };
  const nombres = (r: { people: readonly { name: string }[] }): string[] => r.people.map((p) => p.name);

  it("con varias columnas y sin encabezado no elige una: dice cómo seguir y no muestra a nadie", async () => {
    const casos = [
      "Quispe, Ana\nRojas, Beto\nPaz, Nora\n",
      "Ana Quispe, Beto Rojas, Nora Paz, Hugo Vega\nElsa Ruiz, Saul Soto, Rita Luna, Olga Cruz\n",
      "Ana Quispe, Beto Rojas, Nora Paz\n",
      "Ana Quispe\tmesa uno\nBeto Rojas\tmesa uno\nNora Paz\tmesa dos\n",
      // Acá la primera fila parece un encabezado solo porque las otras tienen números: era una persona que se perdía.
      "Ana Quispe, mesa uno\nBeto Rojas, mesa 2\nNora Paz, mesa 3\n",
    ];
    for (const texto of casos) {
      const e = await falla(leer(texto));
      expect(e.code, texto).toBe("option-invalid");
      expect(e.message, texto).toContain("no headers that say which one has the names");
      expect(e.message + e.fix).not.toMatch(/quispe|rojas|paz|ruiz|mesa/i);
    }
  });

  it("si se le dice la columna la usa, y avisa lo que quedó afuera", async () => {
    const apellidos = "Quispe, Ana\nRojas, Beto\nPaz, Nora\n";
    expect((await falla(leer(apellidos))).fix).toContain("column: 3, which is columns 1 and 2 together");
    const juntas = await leer(apellidos, { column: 3 });
    expect(nombres(juntas)).toEqual(["Quispe Ana", "Rojas Beto", "Paz Nora"]);
    expect(juntas.note).toBeUndefined();
    expect((await leer(apellidos, { column: 1 })).note).toBe("The name is only what is in column 1. Left out: column 2.");
    expect((await leer("Ana Quispe, mesa uno\nBeto Rojas, mesa 2\n", { column: 1 })).note).toContain("The first row was taken as the headers");
    expect(nombres(await leer('"Quispe, Ana"\n"Rojas, Beto"\n'))).toEqual(["Quispe Ana", "Rojas Beto"]);
    // Una coma de más al final no es otra columna.
    expect(nombres(await leer("Ana Quispe,\nBeto Rojas,\n"))).toEqual(["Ana Quispe", "Beto Rojas"]);
  });

  it("un renglón con coma entre otros sin coma no se vuelve una sola persona", async () => {
    const e = await falla(leer("Nora Paz\nAna Quispe, Beto Rojas\nHugo Vega\nElsa Ruiz\n"));
    expect(e.message).toContain("Check line 2.");
    expect(nombres(await leer('Nora Paz\n"Quispe, Ana"\nHugo Vega\n'))).toEqual(["Nora Paz", "Quispe Ana", "Hugo Vega"]);
  });

  it("las chances escritas al lado del nombre no se pierden", async () => {
    const texto = "Ana Quispe, 3\nBeto Rojas, 1\n";
    expect((await falla(leer(texto))).fix).toContain("If column 2 says how many chances each person has, pass entries: 2.");
    expect((await leer(texto, { entries: 2 })).people).toEqual([{ name: "Ana Quispe", entries: 3 }, { name: "Beto Rojas", entries: 1 }]);
    expect((await leer(texto, { column: 1 })).note).toContain("Column 2 is all numbers");
  });

  it("dice en qué renglón del archivo está cada persona, con encabezado, renglones vacíos y celdas de dos renglones", async () => {
    const en = async (texto: string, options = {}) => (await leer(texto, options)).where;
    expect(await en("Nombre,Correo\n\nAna Quispe,a@example.org\n,\nBeto Rojas,b@example.org\n")).toEqual({ lines: [3, 5], excel: false });
    expect(await en('Nombre,Nota\nAna Quispe,"una\ndos"\nBeto Rojas,x\n')).toEqual({ lines: [2, 4], excel: false });
    expect(await en('Nombre,Nota\nAna Quispe,5" de alto\nBeto Rojas,x\n')).toEqual({ lines: [2, 3], excel: false });
    expect(await en("Nombre\n\nAna Quispe\n\nBeto Rojas\n")).toEqual({ lines: [3, 5], excel: false });
    const e = await falla(leer("Nombre,Participaciones\n\nAna Quispe,3\nBeto Rojas,99\n", { entries: 2 }));
    expect(e.message).toContain("Check line 4 of the file.");
  });

  it("un teléfono, un correo, un enlace o un renglón sin letras no entra como una persona", async () => {
    for (const malo of ["+591 700 12345", "Cel 70012345", "nora@example.org", "https://example.org/lista", "-----", "\u{1F389}\u{1F389}"]) {
      const e = await falla(leer(`Ana Quispe\nBeto Rojas\n${malo}\nNora Paz\n`));
      expect(e, malo).toMatchObject({ code: "option-invalid", message: expect.stringContaining("Check line 3.") });
      expect(e.message + e.fix).not.toContain(malo);
    }
    // Si la lista es de eso, no hay nada raro.
    for (const texto of ["a@example.org\nb@example.org\nc@example.org\n", "1042\n1043\n1044\n"]) {
      const r = await leer(texto);
      expect([r.people.length, r.note], texto).toEqual([3, undefined]);
    }
    expect((await leer("Ana Quispe\n70012345\n")).note).toContain("line 2 of the file");
  });

  it("un saludo, una frase o un renglón con viñeta se avisa, con su renglón y sin repetirlo", async () => {
    for (const raro of ["Gracias a todos", "Hola", "Nos vemos el viernes!", "- Hugo Vega", "4. Hugo Vega", "acuérdense de traer su carnet y llegar temprano al salón grande"]) {
      const r = await leer(`Ana Quispe\nBeto Rojas\nNora Paz\n${raro}\n`);
      expect(r.people, raro).toHaveLength(4);
      expect(r.note, raro).toContain("line 4 of the file");
      expect(r.note).not.toContain(raro);
    }
    expect((await leer("Ana Quispe\nMaría de los Ángeles Pérez de la Cruz\nJuan P.\nHilda Paz\nHola-Mar Ruiz\n")).note).toBeUndefined();
  });

  it("de quien no tiene nombre dice en qué renglón está", async () => {
    const r = await leer("name,first_name,last_name\nAna Quispe,Ana,Quispe\n\n,Beto,Rojas\nNora Paz,Nora,Paz\n,Hugo,Vega\n");
    expect(nombres(r)).toEqual(["Ana Quispe", "Nora Paz"]);
    expect(r.note).toContain("2 rows have no name in that column and were left out: line 4, 6 of the file.");
  });

  it("un título no entra como una persona", async () => {
    for (const [texto, linea] of [
      ["Sorteo del viernes\n1. Ana Quispe\n2. Beto Rojas\n3. Nora Paz\n", 1],
      ["Nombre\n\nSorteo del viernes\n1. Ana Quispe\n2. Beto Rojas\n3. Nora Paz\n", 3],
      ["Lista del viernes:\nAna Quispe\nBeto Rojas\n", 1],
      ["Taller del viernes\nNombre\nAna Quispe\nBeto Rojas\n", "1, 2"],
      ["Taller del viernes\nParticipantes\nAna Quispe\nBeto Rojas\n", "1, 2"],
      ["Taller\n\nViernes 5\nLista de participantes\nAna Quispe\nBeto Rojas\n", "1, 3, 4"],
      ["Taller\nAsistentes\n1. Ana Quispe\n2. Beto Rojas\n3. Nora Paz\n", "1, 2"],
    ] as const) {
      const e = await falla(leer(texto));
      expect(e.message, texto).toContain(`Check line ${linea}.`);
      expect(e.message + e.fix).not.toMatch(/viernes|quispe/i);
    }
    for (const texto of [
      "Taller del viernes,\nNombre,Correo\nAna Quispe,a@example.org\nBeto Rojas,b@example.org\n",
      "Taller del viernes\nNombre,Correo\nAna Quispe,a@example.org\nBeto Rojas,b@example.org\n",
      "Participantes,\nNombre,Correo\nAna Quispe,a@example.org\nBeto Rojas,b@example.org\n",
      "Lista de participantes,\nParticipante,Celular extra\nAna Quispe,1\nBeto Rojas,2\n",
      "Taller,\nParticipante,Mesa\nAna Quispe,1\nBeto Rojas,2\n",
    ]) {
      expect((await falla(leer(texto))).message, texto).toContain("a title above the headers");
      expect((await falla(leer(texto, { column: 1 }))).message, texto).toContain("a title above the headers");
    }
    // Una columna de tipo o de estado dice las mismas palabras y no es un título, ni con una sola persona de cada uno.
    for (const texto of [
      "Nombre,Tipo,Estado\nAna Quispe,Participante,Invitado\nBeto Rojas,Participante,Invitado\n",
      "Nombre,Tipo,Estado\nAna Quispe,Participante,Invitado\nBeto Rojas,Ponente,Aprobado\n",
      "Nombre,Tipo,Estado\n,Participante,Invitado\nAna Quispe,Participante,Invitado\nBeto Rojas,Ponente,Aprobado\n",
    ]) {
      expect(nombres(await leer(texto)), texto).toEqual(["Ana Quispe", "Beto Rojas"]);
      expect(nombres(await leer(texto, { column: "Nombre" })), texto).toEqual(["Ana Quispe", "Beto Rojas"]);
    }
    expect(nombres(await leer("Nombre,Mesa\nParticipante A,1\nParticipante B,2\n"))).toEqual(["Participante A", "Participante B"]);
    expect(nombres(await leer("1. Ana Quispe\n2. Beto Rojas\n3.\n"))).toEqual(["Ana Quispe", "Beto Rojas"]);
    expect(nombres(await leer("Nombre,Correo\nAna Quispe,a@example.org\nBeto Rojas,\n"))).toEqual(["Ana Quispe", "Beto Rojas"]);
    expect(nombres(await leer("Nombre,Apellido,Mesa\nAna,Quispe,1\nBeto,Rojas,2\n"))).toEqual(["Ana Quispe", "Beto Rojas"]);
  });
});

it("darle más chances a alguien vale por el nombre entero o por el principio, si es una sola persona", () => {
  const gente = [{ name: "Ana Quispe" }, { name: "Ana Rojas" }, { name: "Beto Paz" }];
  const nada = (): void => undefined;
  expect(giveChances(gente, { beto: 3 }, nada)[2]).toEqual({ name: "Beto Paz", entries: 3 });
  expect(() => giveChances(gente, { Ana: 3 }, nada)).toThrow("More than one person");
  expect(() => giveChances(gente, { Zoe: 3 }, nada)).toThrow("Nobody on the list");
});
