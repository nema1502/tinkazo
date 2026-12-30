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
    expect(r.rows).toHaveLength(2);
    expect(r.rows.map((cells) => cells.includes("anaquispe"))).toEqual([true, false]);
    expect((await readList(carpeta, "listas/a.csv")).note).toContain("Participaciones");
  });

  it("de cada persona queda lo que es solo suyo: ni lo que comparte con otra, ni una fecha, una hora o un enlace", async () => {
    await writeFile(join(carpeta, "suyo.csv"), "name,email,city,status,signed,at,link\nAna Paz,ana@example.org,Sucre,came,2026-12-01,10:22,https://example.org/a\nBeto Rey,beto@example.org,Sucre,came,2026-12-02,10:23,https://example.org/b\nNora Sol,familia@example.org,Oruro,,3/12/2026,,\nLuz Sol,familia@example.org,Tarija,,,,\n");
    expect((await readList(carpeta, "suyo.csv")).rows).toEqual([["anapaz", "ana@example.org"], ["betorey", "beto@example.org"], ["norasol", "oruro"], ["luzsol", "tarija"]]);
  });

  it("quien está en varios renglones no pierde lo suyo, se elija la columna que se elija: se cuentan personas", async () => {
    await writeFile(join(carpeta, "compras.csv"), "name,email,city\nAna Paz,ana@example.org,Sucre\nBeto Rey,beto@example.org,Sucre\nana paz,ana@example.org,Sucre\nBeto Rey,beto2@example.org,Sucre\n");
    expect((await readList(carpeta, "compras.csv", { column: "name" })).rows).toEqual([["anapaz", "ana@example.org"], ["betorey", "beto@example.org"], ["anapaz", "ana@example.org"], ["betorey", "beto2@example.org"]]);
    // Por el correo, Beto son dos personas, y su nombre es de las dos.
    expect((await readList(carpeta, "compras.csv", { column: "email" })).rows).toEqual([["anapaz", "ana@example.org"], ["beto@example.org"], ["anapaz", "ana@example.org"], ["beto2@example.org"]]);
  });

  it("un número de inscripción que va uno detrás del otro se separa de los teléfonos y los documentos", async () => {
    await writeFile(join(carpeta, "folios.csv"), "folio,name,phone\nEV-100004,Ana Paz,70012345\nEV-100001,Beto Rey,+591 7123 9876\nEV-100002,Nora Sol,60198234\nEV-100009,Luz Vega,\n");
    expect([...(await readList(carpeta, "folios.csv", { column: "name" })).serial].sort()).toEqual(["ev100001", "ev100002", "ev100004", "ev100009"]);
  });

  it("solo si su encabezado lo dice: el de socio, la matrícula o el celular van seguidos y son de la persona en cualquier archivo", async () => {
    const separa = async (titulo: string): Promise<boolean> => {
      await writeFile(join(carpeta, "seguidos.csv"), `${titulo},name\n${["Ana Paz", "Beto Rey", "Nora Sol", "Luz Vega"].map((n, i) => `${70000001 + i},${n}`).join("\n")}\n`);
      return (await readList(carpeta, "seguidos.csv", { column: "name" })).serial.size > 0;
    };
    for (const titulo of ["Folio", "N.\u00ba de folio", "Ticket #", "TicketID", "N\u00famero de inscripci\u00f3n", "Nro. de orden", "Order number"]) expect(await separa(titulo), titulo).toBe(true);
    for (const titulo of ["Socio", "N.\u00ba de socio", "Folio de socio", "Matr\u00edcula", "Registro universitario", "Legajo", "CI", "Celular", "phone", "N\u00famero", "id"]) expect(await separa(titulo), titulo).toBe(false);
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

  it("lo que parece un título arriba de los nombres se avisa, con su renglón y sin repetirlo", async () => {
    const gente = "Ana Quispe\nBeto Rojas\nNora Paz\n";
    for (const titulo of ["Sorteo de Navidad", "Inscritos", "Christmas giveaway", "Viernes 25", "*Grupo de los jueves*", "\u{1F389} Fiesta", "La fiesta\n"]) {
      const r = await leer(`\n${titulo}\n${gente}`);
      expect(r.people, titulo).toHaveLength(4);
      expect(r.note, titulo).toContain("look at line 2 of the file before sealing");
      expect(r.note).not.toContain(titulo.trim());
    }
    // Lo que tienen también los demás no es un título.
    for (const texto of [gente, "Ana Quispe\n\nBeto Rojas\n\nNora Paz\n", "Ana Quispe\n\nBeto Rojas\n", "Ana Quispe\nBeto Rojas\n\nNora Paz\nHugo Vega\n", "Invitado 1\nInvitado 2\nInvitado 3\n", "\u{1F600} Ana\n\u{1F600} Beto\n\u{1F600} Nora\n", "a1@example.org\nb@example.org\nc@example.org\n"]) {
      expect((await leer(texto)).note, texto).toBeUndefined();
    }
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

describe("el nombre y el apellido en dos columnas", () => {
  const leer = async (texto: string, options: Record<string, unknown> = {}) => {
    await writeFile(join(carpeta, "n.csv"), texto);
    return readList(carpeta, "n.csv", options);
  };
  const nombres = (r: { people: readonly { name: string }[] }): string[] => r.people.map((p) => p.name);

  it.each([
    "Nombre,Apellido", "Nombres,Apellidos", "Nombre(s),Apellido(s)", "NOMBRE,APELLIDO", "Primer nombre,Primer apellido", "Nombres,Ap. Paterno", "Nombre del participante,Apellido del participante", "Participante,Apellido",
    "Name,Surname", "Name,Last Name", "First name,Last name", "first_name,last_name", "firstName,lastName", "FirstName,LastName", "Given name,Family name", "Given names,Surname", "First,Last", "Forename,Surname", "Attendee first name,Attendee last name", "Attendee Name,Last Name",
  ])("%s: se juntan, solas, con más columnas y con el apellido adelante", async (encabezados) => {
    const [a, b] = encabezados.split(",") as [string, string];
    for (const texto of [`${a},${b}\nAna,Quispe\nBeto,Rojas\nNora,Paz\n`, `${a},${b},Correo\nAna,Quispe,a@example.org\nBeto,Rojas,b@example.org\nNora,Paz,c@example.org\n`, `${b};${a}\nQuispe;Ana\nRojas;Beto\nPaz;Nora\n`]) {
      const r = await leer(texto);
      expect(nombres(r), texto).toEqual(["Ana Quispe", "Beto Rojas", "Nora Paz"]);
      expect(r.column, texto).toBe(`${a} + ${b}`);
      // Se juntaron: no hay nada que pedirle a la persona.
      expect(r.note, texto).toBeUndefined();
      expect(r.where?.lines, texto).toEqual([2, 3, 4]);
    }
  });

  it("los dos apellidos entran, y la columna que ya trae el nombre entero queda como está", async () => {
    expect(nombres(await leer("Paterno,Materno,Nombres\nQuispe,Vega,Ana\nRojas,,Beto\n"))).toEqual(["Ana Quispe Vega", "Beto Rojas"]);
    expect(nombres(await leer("name,first_name,last_name\n,Ana,Quispe\n,Beto,Rojas\n"))).toEqual(["Ana Quispe", "Beto Rojas"]);
    for (const texto of ["Name,Surname\nAna Quispe,Quispe\nBeto de la Cruz,De la Cruz\n", "name,first_name,last_name\nAna Quispe,Ana,Quispe\nBeto de la Cruz,Beto,de la Cruz\n", "Nombre,Nombre completo,Apellido\nAna,Ana Quispe,Quispe\nBeto,Beto de la Cruz,de la Cruz\n"]) {
      const r = await leer(texto);
      expect(nombres(r), texto).toEqual(["Ana Quispe", "Beto de la Cruz"]);
      expect(r.note, texto).toBeUndefined();
    }
  });

  it("si en unas filas está y en otras no, no se lee: dice dónde y cómo elegir, sin nombrar a nadie", async () => {
    const texto = "Name,Surname\nAna Quispe,Quispe\nBeto,Rojas\nNora Paz,Paz\n";
    const e = await falla(leer(texto));
    expect(e).toMatchObject({ code: "option-invalid", message: expect.stringContaining("Check line 3 of the file.") });
    expect(e.fix).toContain("column: 1 for Name alone, or column: 3 for Name + Surname together");
    expect(e.message + e.fix).not.toMatch(/quispe|rojas|paz/i);
    expect((await leer(texto, { column: 1 })).note).toContain("line 3 of the file");
    expect(nombres(await leer(texto, { column: 3 }))).toEqual(["Ana Quispe Quispe", "Beto Rojas", "Nora Paz Paz"]);
    // En la planilla de un evento, que trae las tres, alguien se anotó con su apodo: se avisa y sigue.
    const evento = await leer("name,first_name,last_name\nAna Quispe,Ana,Quispe\nBetito,Beto,Rojas\nNora Paz,Nora,Paz\n");
    expect(nombres(evento)).toEqual(["Ana Quispe", "Betito", "Nora Paz"]);
    expect(evento.note).toContain("The name is only what is in name. Left out: first_name in line 3 of the file, last_name in line 3 of the file.");
  });

  it("si se elige una sola, o no se reconoce la otra, avisa lo que queda afuera", async () => {
    const texto = "Name,Surname\nAna,Quispe\nBeto,Rojas\n";
    expect((await leer(texto, { column: "Name" })).note).toBe("The name is only what is in Name. Left out: Surname. Pass column: 3 to use Name + Surname together.");
    expect((await leer("Apellido,Correo\nQuispe,a@example.org\nRojas,b@example.org\n")).note).toContain("If those are only surnames");
    const rara = await leer("Name,Cognome\nAna,Quispe\nBeto,Rojas\n");
    expect(rara.note).toBe('Most names are a single word. Left out: column 2. If the surname is there, ask the person to call that column "Surname".');
    expect((await leer("Name,City\nAna,Sucre\nBeto,Tarija\n")).note).toBeUndefined();
  });

  it.each([
    ["Name,Sur Name,Email\nAna,Quispe,a@example.org\nAna,Flores,b@example.org\n", ["Ana Quispe", "Ana Flores"], undefined],
    ["Name,Surname,2nd Surname\nAna,Quispe,Vega\nAna,Quispe,Flores\n", ["Ana Quispe Vega", "Ana Quispe Flores"], undefined],
    ["Nombre,Apellido de soltera\nAna,Quispe\nAna,Flores\n", ["Ana", "Ana"], "Left out: column 2."],
    ["First Name,Middle Name,Last Name\nJuan,Carlos,Perez\nJuan,Pablo,Perez\n", ["Juan Perez", "Juan Perez"], "Left out: column 2."],
    ["Primer Nombre,Segundo Nombre,Apellido\nJuan,Carlos,Perez\nJuan,,Rojas\nNora,Nora,Paz\n", ["Juan Perez", "Juan Rojas", "Nora Paz"], "in line 2 of the file. If that is part of the name, ask the person to put the whole name in one column."],
  ])("lo que dice una parte del nombre se junta o se avisa, nunca se pierde callado: %s", async (texto, quienes, dice) => {
    const r = await leer(texto);
    expect(nombres(r)).toEqual(quienes);
    if (dice) expect(r.note).toContain(dice);
    else expect(r.note).toBeUndefined();
    expect(r.note ?? "").not.toMatch(/quispe|flores|perez|carlos/i);
  });

  it("un encabezado que tiene la palabra nombre y habla de otra cosa no se avisa", async () => {
    for (const otra of ["Nombre de la empresa", "Company name", "ticket_name", "Last login", "First time?", "Nombre del evento"]) {
      expect((await leer(`Nombre completo,${otra}\nAna Quispe,Una Cosa\nBeto Rojas,Otra Cosa\n`)).note, otra).toBeUndefined();
    }
    // Quien elige la columna de los correos sabe que no son los nombres.
    expect((await leer("Name,Email\nAna Quispe,a@example.org\nBeto Rojas,b@example.org\n", { column: "Email" })).note).toBeUndefined();
  });

  it("un título arriba de esos encabezados se sigue avisando", async () => {
    expect((await falla(leer("Taller del viernes,\nfirst_name,last_name\nAna,Quispe\nBeto,Rojas\n"))).message).toContain("a title above the headers");
  });
});

it("darle más chances a alguien vale por el nombre entero o por el principio, si es una sola persona", () => {
  const gente = [{ name: "Ana Quispe" }, { name: "Ana Rojas" }, { name: "Beto Paz" }];
  const nada = (): void => undefined;
  expect(giveChances(gente, { beto: 3 }, nada)[2]).toEqual({ name: "Beto Paz", entries: 3 });
  expect(giveChances(gente, { "BETO-PAZ.": 3 }, nada)[2]).toEqual({ name: "Beto Paz", entries: 3 });
  expect(() => giveChances(gente, { Bet: 3 }, nada)).toThrow("Nobody on the list");
  expect(() => giveChances(gente, { Ana: 3 }, nada)).toThrow("More than one person");
  expect(() => giveChances(gente, { Zoe: 3 }, nada)).toThrow("Nobody on the list");
});
