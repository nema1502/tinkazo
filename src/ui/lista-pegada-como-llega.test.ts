import { describe, expect, it } from "vitest";
import { dropListHeader } from "./csv";
import { enRenglones, leerLista, separarPersonas, unRenglonDeVarias } from "./lista-pegada";

/** Las listas como le llegan a la gente (#593): qué entra marcado y qué queda a la vista, o null si entra sin ventana. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i]) => nombre(i)) };
}
const renglones = (texto: string): string[] => enRenglones(texto).split("\n");
const TRES = ["Ana Paz", "Beto Luna", "Carla"], LISTA = TRES.join("\n");

describe("un título que trae una coma", () => {
  it.each<[string, string[]]>([
    ["Nombres Rifa Solidaria, Navidad", ["Nombres Rifa Solidaria", "Navidad"]], ["Participantes Feria Navidad, Stand Central", ["Feria Navidad", "Stand Central"]], ["Invitados Boda Carla, Salón Imperial", ["Invitados Boda Carla", "Salón Imperial"]],
    ["Lista Feria Navidad, Stand Central", ["Lista Feria Navidad", "Stand Central"]], ["Inscritos Torneo Apertura, Categoría Libre", ["Torneo Apertura", "Categoría Libre"]], ["Participantes Wayra, Inti", ["Wayra", "Inti"]],
  ])("%s: puede ser gente o no, y queda a la vista sin marcar", (titulo, aparte) => expect(ventana(`${titulo}\n${LISTA}`)).toEqual({ van: TRES, aparte }));

  it("con nombres conocidos es gente, y la fila de encabezados sigue siendo eso", () => {
    expect(leerLista(`Participantes Ana Paz, Beto\n${LISTA}`)).toEqual({ texto: `Ana Paz, Beto\n${LISTA}`, tabla: null });
    const texto = "Nombre, Curso\nAna Paz\nBeto";
    expect([leerLista(texto).tabla, dropListHeader(texto).header]).toEqual([null, "Nombre, Curso"]);
  });
});

describe("un equipo o un colegio con nombre de persona", () => {
  it.each(["Alumnos Simón Bolívar", "Estudiantes Juana Azurduy", "Guests Maria", "Students David", "Alumnos Simón Bolívar, Los Andes, Wayra Sur"])("%s se queda con su nombre entero", (texto) => {
    expect(leerLista(texto)).toEqual({ texto, tabla: null });
    expect(separarPersonas(texto).split("\n")).toEqual(texto.split(", "));
  });
  it.each(["Estudiantes Ana, Beto, Carla", "Alumnos: Ana, Beto, Carla"])("%s: con todos los nombres conocidos sigue siendo su rótulo", (texto) => expect(renglones(texto)).toEqual(["Ana", "Beto", "Carla"]));
});

describe("lo que rodea a la lista no esconde el título ni entra como alguien", () => {
  it.each(["¡Suerte a todos!", "Mucha suerte", "Un abrazo a todos", "Good luck!"])("%s, al final", (cierre) => {
    expect(ventana(`${LISTA}\n${cierre}`)).toEqual({ van: TRES, aparte: [cierre] });
    expect(ventana(`Lista para el sorteo\n${LISTA}\n${cierre}`)).toEqual({ van: TRES, aparte: ["Lista para el sorteo", cierre] });
  });
  it("«Suerte Mamani» puede ser alguien", () => expect(ventana(`${LISTA}\nSuerte Mamani`)).toBeNull());
  it("dos enlaces o una frase larga, debajo o encima", () => {
    const enlaces = ["https://example.org/a", "https://example.org/b"], frase = "Para participar hay que seguir la página y comentar la foto con el nombre de un amigo";
    for (const titulo of ["Lista para el sorteo", "Anotados", "Confirmados"]) {
      expect(ventana([titulo, LISTA, ...enlaces].join("\n")), titulo).toEqual({ van: TRES, aparte: [titulo, ...enlaces] });
      expect(ventana([titulo, LISTA, frase].join("\n")), titulo).toEqual({ van: TRES, aparte: [titulo, frase] });
      expect(ventana([enlaces[0], titulo, LISTA].join("\n")), titulo).toEqual({ van: TRES, aparte: [enlaces[0], titulo] });
    }
  });
  it("con una frase corta, una fecha o un botón alrededor, el título tampoco es alguien", () => {
    const enlace = "https://example.org/feria", abajo = [enlace, "Se sortea el viernes a las ocho", "Traigan su entrada por favor"];
    for (const titulo of ["Lista para el sorteo", "Anotados", "Sorteo de la feria", "Confirmados"]) {
      expect(ventana([titulo, LISTA, ...abajo].join("\n")), titulo).toEqual({ van: TRES, aparte: [titulo, ...abajo] });
      for (const arriba of ["24 de diciembre de 2026", "Compartir", "18:30"]) expect(ventana([arriba, enlace, titulo, LISTA].join("\n")), arriba).toEqual({ van: TRES, aparte: [arriba, enlace, titulo] });
    }
    expect(ventana(`Invitado 1\nInvitado 2\nInvitado 3\n${enlace}`)).toEqual({ van: ["Invitado 1", "Invitado 2", "Invitado 3"], aparte: [enlace] });
  });
});

describe("los invitados copiados de la página de un evento", () => {
  const V = ["Ana Paz", "Beto Luna", "Carla Soria"], [a, b, c] = ["ana@example.org", "beto@example.org", "carla@example.org"];
  it.each<[string, string[], string[]]>([
    ["uno sin correo", [V[0]!, a!, V[1]!, V[2]!, c!], [a!, c!]],
    ["con su estado", [V[0]!, a!, "Invited", V[1]!, b!, "Pending Approval", V[2]!, c!, "Waitlist", "3 Going"], [a!, "Invited", b!, "Pending Approval", c!, "Waitlist", "3 Going"]],
    ["con un título cualquiera", ["Asado de fin de año", V[0]!, a!, V[1]!, b!, V[2]!, c!], ["Asado de fin de año", a!, b!, c!]],
    ["con iniciales, y uno sin correo", [V[0]!, "ap@example.org", V[1]!, V[2]!, "cs7@example.org"], ["ap@example.org", "cs7@example.org"]],
    ["con iniciales, título, estado y uno sin correo", ["Guest list", V[0]!, "ap@example.org", "Invited", V[1]!, "Invited", V[2]!, "cs7@example.org", "Invited"], ["Guest list", "ap@example.org", "Invited", "cs7@example.org"]],
    ["con título, estado y uno sin correo", ["Guest list", V[0]!, a!, "Invited", V[1]!, V[2]!, c!, "Invited"], ["Guest list", a!, "Invited", c!]],
  ])("%s: los correos no son personas", (_como, filas, aparte) => expect(ventana(filas.join("\n"))).toEqual({ van: V, aparte }));
  it("un correo de otra persona en una lista de nombres entra", () => {
    for (const texto of ["Ana Paz\nzoe@example.org\nCarla Roca\nDani", "ana@example.org\nbeto@example.org\nCarla", "Ana Paz\nzoe@example.org\nCarla\nana@example.org\nyuri@example.org"]) expect(ventana(texto), texto).toBeNull();
  });
});

describe("varias personas en un renglón, o por equipos", () => {
  it.each(["1) Ana, 2) Beto, 3) Carla", "1. Ana 2. Beto 3. Carla", "Lista: 1- Ana; 2- Beto; 3- Carla", "Ana 🎉 Beto 🔥 Carla"])("%s", (texto) => expect(renglones(texto)).toEqual(["Ana", "Beto", "Carla"]));
  it("la marca que dice algo de cada uno se queda con su dueño", () => {
    expect(renglones("Ana Paz ✅ Beto Luna ❌ Carla ✅")).toEqual(["Ana Paz ✅", "Beto Luna ❌", "Carla ✅"]);
    expect(renglones("✅ Ana Paz ❌ Beto Luna 🙋🏽‍♀️ Carla")).toEqual(["✅ Ana Paz", "❌ Beto Luna", "Carla"]);
  });
  it("un número que no es el de la lista queda", () => {
    for (const texto of ["1. Ana", "Mesa 1, Ana 2", "2) Ana, 5) Beto", "Ana 1. Beto 2. Carla"]) expect(renglones(texto).join("|"), texto).toContain(/\d/.exec(texto)?.[0]);
  });
  it("«Equipo rojo: Ana, Beto» en cada renglón: se pregunta si entran las personas o los equipos, y lo que trae cada uno no es nadie", () => {
    const { tabla } = leerLista("Equipo rojo: Ana, Beto, Carla\nEquipo azul: Dani, Eva y Fito");
    expect([tabla?.equipos, tabla?.rows]).toEqual([true, [["Equipo rojo", "Ana", "Beto", "Carla"], ["Equipo azul", "Dani", "Eva", "Fito"]]]);
    for (const texto of ["Ana: pan, leche, queso\nBeto: agua, jugo, hielo", "Lunes: pan, leche, queso\nMartes: agua, jugo, hielo", "10:00 Ana, Beto, Carla\n11:00 Dani, Eva, Fito"]) expect(enRenglones(texto), texto).toBe(texto);
  });
  it("pegados sin nada en el medio se ofrece separarlos, sin el punto de cada uno, y un nombre largo no", () => {
    for (const texto of ["Ana Beto Carla Dani Wayra", "Ana Beto Carla Dani Eva Mamani", "Ana. Beto. Carla. Dani. Eva.", "Ana 🎉 Wayra 🔥 Inti"]) {
      expect(leerLista(texto)).toEqual({ texto, tabla: null });
      expect(unRenglonDeVarias(texto), texto).toBe(true);
      expect(separarPersonas(texto), texto).not.toMatch(/[.🎉]/u);
    }
    for (const texto of ["Ana María Quispe Mamani Condori", "J. R. R. Tolkien", "María de los Ángeles Rodríguez de la Vega"]) expect(unRenglonDeVarias(texto), texto).toBe(false);
  });
  it.each([["Ana Paz, Caja, 70012345"], ["Eva Vega, eva@example.org, Acme"], ["Eva Vega, Acme, 70012345"], ["Rojas, Mateo, Jr."]])("«%s», al lado de otro renglón con varias, sigue siendo una", (una) => {
    expect(separarPersonas(`${una}\nBeto, Carla, Dani`)).toBe(`${una}\nBeto\nCarla\nDani`);
    // También si las otras vienen de a dos.
    expect(separarPersonas(`${una}\nDani, Eva`)).toBe(`${una}\nDani\nEva`);
    expect(separarPersonas(`${una}\nLuz\nEva Luna, Fito Mamani`)).toBe(`${una}\nLuz\nEva Luna\nFito Mamani`);
  });
});

describe("a quien alguien anota en un chat se lo ve", () => {
  const dicen = (...mensajes: string[]): string[] | undefined => ventana(mensajes.map((m, i) => `[10:${10 + i}, 24/12/2026] Autor ${String.fromCharCode(65 + i)}: ${m}`).join("\n"))?.aparte;
  it.each<[string, string[]]>([
    ["wayra", ["wayra"]], ["Sofi", ["Sofi"]], ["juan perez", ["juan perez"]], ["mi mamá rosa", ["mi mamá rosa"]], ["pon a kevin", ["pon a kevin"]], ["anoten a mi hermano Inti", ["Inti"]],
    ["Anota a Brayan", ["Brayan"]], ["y a Pedro", ["Pedro"]], ["sumen a Carla y a Dani", ["Carla", "Dani"]], ["Fito Soria, Nora Paz", ["Fito Soria", "Nora Paz"]],
  ])("%s, una sola vez", (dice, quedan) => expect(dicen("yo", dice)).toEqual(quedan));
  it.each<[string, string[]]>([
    ["yo y wayra", ["wayra"]], ["yo y Wayra", ["Wayra"]], ["mis hijos Inti y Killa", ["Inti", "Killa"]], ["Wayra porfa", ["Wayra"]], ["wayra también", ["wayra"]], ["también Wayra", ["Wayra"]], ["mi hijo Wayra", ["Wayra"]],
    ["para mi primo Tupac", ["Tupac"]], ["yo y mi hermano wayra", ["wayra"]], ["mi ñaño Kantuta", ["ñaño Kantuta"]], ["va Wayra", ["Wayra"]], ["mi mamá y Wayra", ["Wayra"]], ["me anoto y a Wayra", ["Wayra"]],
    ["yo y Wayra Mamani", ["Wayra Mamani"]], ["Wayra Mamani porfa", ["Wayra Mamani"]], ["Anótenme a mí y a Wayra", ["Wayra"]],
  ])("%s: aunque su nombre no se conozca", (dice, quedan) => expect(dicen("yo", dice)).toEqual(quedan));
  it("lo que se conversa no se llena de gente que no es, y quien no puede ir se ve", () => {
    expect(dicen("ya pagué", "a qué hora es", "gracias por el sorteo", "que lindo sorteo", "no puedo ir", "me avisan cuando empiece", "jajaja buenísimo", "vamos con todo", "voy a ir", "yo y mis amigos")).toEqual(["Autor E"]);
    // Con una palabra que no se sabe qué es, la frase se ve: no se adivina si es alguien.
    expect(dicen("yo", "yo quiero ganar la licuadora")).toEqual(["yo quiero ganar la licuadora"]);
  });
  it("lo que se contesta siempre, y lo que escribe la aplicación, no es nadie", () => {
    expect(dicen("dale", "jajaja", "yo también porfa", "ok", "sí", "buenas noches", "imagen omitida", "<Multimedia omitido>", "Se eliminó este mensaje.", "image omitted", "👍", "+1")).toEqual([]);
  });
  it("quien ya escribió no se repite, y quien puede ser otro con su nombre se ve", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: yo\n[10:22, 24/12/2026] Beto: Ana Paz\n[10:23, 24/12/2026] Carla: gracias Ana")?.aparte).toEqual([]);
    expect(ventana("[10:21, 24/12/2026] Ana Paz: yo\n[10:22, 24/12/2026] Beto: Ana\n[10:23, 24/12/2026] Carla: Beto Luna y Anahí Soto")?.aparte).toEqual(["Ana", "Beto Luna", "Anahí Soto"]);
  });

  it.each([
    "[10:21 AM] Ana Paz\nyo quiero\n[10:22 AM] Beto Luna\nyo\nWayra", "Ana Paz \u2014 hoy a las 10:21\nyo\nBeto Luna \u2014 24/12/2026 10:22\nyo también\nWayra", "Ana Paz  [10:21 AM]\nyo\nBeto Luna  [10:22 AM]\nme anoto\nWayra", "Ana Paz\n  10:21 AM\nyo\nBeto Luna\n  10:22 AM\nyo\nWayra",
  ])("con quien escribió y la hora en un renglón, y el mensaje debajo: %j", (chat) => expect(ventana(chat)).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["Wayra"] }));
  it("un mensaje que termina con una hora sigue siendo de quien lo escribió", () => {
    expect(ventana("24/12/2026, 10:21 - Ana Paz: llego a las 10:30\n24/12/2026, 10:22 - Beto Luna: ok\n24/12/2026, 10:23 - Carla Soria: yo a las 11:00\n24/12/2026, 10:24 - Dani: ok")).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla Soria", "Dani"], aparte: [] });
  });
  it("un horario o los turnos de cada uno no son un chat", () => {
    for (const texto of ["[10:00] Taller\nAna Paz\nBeto\n[11:00] Charla\nCarla\nDani", "Ana Paz 10:00\nBeto Luna 10:30\nCarla 11:00", "Ana Paz\nBeto Luna 10:30\nCarla"]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
  });
});

it("una planilla con su título encima y el total abajo: el encabezado no es una persona, y el total queda sin marcar", () => {
  const { texto, tabla } = leerLista("Lista de la feria,,\n,,\nNombre,Curso,Nota\nAna Paz,5,1\nBeto,6,2\nTOTAL,2,");
  expect(texto.split("\n")[0]).toBe("Nombre,Curso,Nota");
  expect([tabla?.columns, tabla?.rows.map((r) => r[0]), [...(tabla?.aparte ?? [])]]).toEqual([["Nombre", "Curso", "Nota"], ["Ana Paz", "Beto", "TOTAL", "Lista de la feria"], [[2, "frase"], [3, "frase"]]]);
  for (const igual of ["Nombre,Curso\nAna Paz,5\nBeto,6", "Ana Paz\nMamani, Juan\nBeto"]) expect(leerLista(igual), igual).toEqual({ texto: igual, tabla: null });
});

it.each([",", ";", "\t"])("la palabra que alguien puso al lado de un nombre no es un encabezado, y nadie de arriba se pierde: separado con %j", (sep) => {
  for (const palabra of ["invitado", "asistente", "participante", "estado", "ticket", "fecha", "id", "status"]) {
    for (const cuantos of [1, 2, 3]) {
      const texto = [...["Ana Paz", "Beto Luna", "Wayra"].slice(0, cuantos), `Carla Flores${sep}${palabra}`, "Dani", "Eva"].join("\n"), leida = leerLista(texto);
      expect([leida.texto, leida.tabla], texto).toEqual([texto, null]);
    }
  }
  // Con el encabezado de una planilla debajo, si arriba hay alguien conocido tampoco se corta. Y lo que se aparta queda a la vista.
  const conGente = `Ana Paz\nNombre${sep}Correo\nBeto${sep}beto@example.org`;
  expect(leerLista(conGente).texto).toBe(conGente);
  expect(ventana(`Feria de Navidad\nNombre${sep}Curso\nBeto${sep}5\nCarla${sep}6`)).toEqual({ van: ["Beto", "Carla"], aparte: ["Feria de Navidad"] });
  expect(ventana(`Participantes\nNombre${sep}Curso\nBeto${sep}5\nCarla${sep}6`)).toEqual({ van: ["Beto", "Carla"], aparte: ["Participantes"] });
});

it("una lista de 5.000 nombres, y un chat donde cada uno anota a otro, se leen enseguida", () => {
  const nombre = (i: number): string => `Ana Q${[i % 26, Math.floor(i / 26) % 26, Math.floor(i / 676)].map((x) => String.fromCharCode(97 + x)).join("")}`;
  const lista = Array.from({ length: 5000 }, (_, i) => nombre(i)), desde = performance.now();
  expect(leerLista(lista.join("\n")).tabla).toBeNull();
  expect(ventana(lista.map((n, i) => `[10:21, 24/12/2026] Autor ${i % 300}: anoten a ${n}`).join("\n"))?.aparte).toHaveLength(5000);
  for (const raro of ["🎉".repeat(20000), "🎉 a ".repeat(8000), "1. a ".repeat(8000), "a 10:00 ".repeat(8000), "a: b\n".repeat(8000)]) leerLista(raro);
  expect(performance.now() - desde).toBeLessThan(8000);
});
