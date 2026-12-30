import { describe, expect, it } from "vitest";
import { dropListHeader, parseTable } from "./csv";
import { traeVarias } from "./cuidado-lista";
import { enRenglones, leerLista, noEsNombre, separarPersonas, vanDesparejos } from "./lista-pegada";
import { sumarALaLista } from "./momentos/sumar-lista";

/** Lo que rodea a los nombres (una despedida, un saludo, un rótulo, un total, una nota) no se lleva a nadie ni entra como alguien (#593). */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => (tabla.rows[i]?.[tabla.suggested] ?? "").trim();
  return {
    van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre),
    aparte: [...(tabla.aparte ?? [])].map(([i, motivo]) => `${motivo}: ${nombre(i)}`),
  };
}
const renglones = (texto: string): string[] => enRenglones(texto).split("\n");
const CUATRO = ["Ana", "Beto", "Carla", "Dani"];

describe("detrás del último nombre", () => {
  it.each(["Dani. Gracias!", "Dani, gracias", "Dani!", "Dani.", "Dani :)", "Dani. Suerte!", "Dani, muchas gracias a todos", "Dani. Gracias. Saludos!", "Dani; saludos", "Dani jaja"])("Ana, Beto, Carla y %s", (final) => {
    expect(leerLista(`Ana, Beto, Carla y ${final}`)).toEqual({ texto: CUATRO.join("\n"), tabla: null });
    expect(separarPersonas(`Ana, Beto, Carla y ${final}\nEva`).split("\n")).toEqual([...CUATRO, "Eva"]);
  });

  it("si viene alguien más que no se nombra, no se parte solo: se pregunta", () => {
    for (const texto of ["Ana, Beto, Carla y sus hijos", "Ana, Beto, Carla y familia", "Ana, Beto, Carla y más", "Ana, Beto, Carla, y todos los demás", "Ana, Beto y todos los que quieran, gracias", "Ana, Beto, Carla. Avisen si falta alguien"]) expect(enRenglones(texto), texto).toBe(texto);
  });

  it("el punto de una inicial o de Jr. es del nombre, y varios unidos con «y» son varios", () => {
    expect(renglones("Ana Paz, Beto Luna, Carla R.")).toEqual(["Ana Paz", "Beto Luna", "Carla R."]);
    expect(renglones("Ana, Beto y Carla y Dani")).toEqual(CUATRO);
    expect(renglones("@ana, @beto y @carla")).toEqual(["@ana", "@beto", "@carla"]);
    expect(renglones("Ana, Beto, José Ortega y Gasset")).toEqual(["Ana", "Beto", "José Ortega y Gasset"]);
  });

  it.each(["Gracias Condori", "Saludos Flores", "gracias flores"])("%s, al final de la lista, puede ser alguien: queda marcado", (nombre) => {
    expect(ventana(`Ana Paz\nBeto\nCarla\n${nombre}`)).toBeNull();
    expect(ventana(`Ana Paz\nBeto\nCarla\n${nombre}\nMuchas gracias!`)).toEqual({ van: ["Ana Paz", "Beto", "Carla", nombre], aparte: ["frase: Muchas gracias!"] });
  });
  it.each(["Gracias amigos", "Saludos cordiales", "Gracias por participar", "GRACIAS A TODOS", "Gracias, Beto"])("%s sigue siendo una despedida", (cierre) => {
    expect(ventana(`Ana Paz\nBeto\nCarla\n${cierre}`)?.aparte).toEqual([`frase: ${cierre}`]);
  });
});

describe("las direcciones copiadas de un correo", () => {
  it.each([
    '"Paz, Ana" <ana@example.org>, "Rojas, Beto" <beto@example.org>', '"Paz, Ana" <ana@example.org>; "Rojas, Beto" <beto@example.org>', '"Paz, Ana" <ana@example.org>\n"Rojas, Beto" <beto@example.org>', 'Para: "Paz, Ana" <ana@example.org>; "Rojas, Beto" <beto@example.org>',
  ])("con el nombre entre comillas es una persona por dirección: %s", (texto) => expect(renglones(texto)).toEqual(["Paz, Ana", "Rojas, Beto"]));

  it("dos destinatarios, uno solo con su correo, son dos", () => {
    for (const sep of [",", ";"]) expect(renglones(`Ana Paz <ana@example.org>${sep} carla@example.org`)).toEqual(["Ana Paz", "carla@example.org"]);
    expect(renglones("ana@example.org, beto@example.org\ncarla@example.org, dani@example.org")).toHaveLength(4);
    // Con un encabezado son dos columnas de una planilla.
    const tabla = "Correo,Otro correo\nana@example.org,beto@example.org";
    expect(enRenglones(tabla)).toBe(tabla);
  });
});

describe("el rótulo, el título y el saludo", () => {
  it.each<[string, string[]]>([
    ["Participantes Ana, Beto", ["Ana, Beto"]], ["Participantes: Ana, Beto", ["Ana, Beto"]], ["Participantes Juan Pérez, María López", ["Juan Pérez, María López"]], ["Asistentes Ana Paz, Beto Rojas", ["Ana Paz, Beto Rojas"]],
    ["Participantes Ana y Beto", ["Ana", "Beto"]], ["Participantes: Ana y Beto", ["Ana", "Beto"]], ["Participantes Wayra, Nayra, Inti", ["Wayra", "Nayra", "Inti"]], ["Participantes Wayra, Inti", ["Wayra, Inti"]],
    ["Participantes Ana, Beto, Carla\nDani\nEva", ["Ana, Beto, Carla", "Dani", "Eva"]], ["Participantes Ana\nBeto\nCarla", ["Ana", "Beto", "Carla"]],
  ])("%s: el rótulo no se lleva a nadie", (texto, quedan) => {
    expect(renglones(texto)).toEqual(quedan);
    expect(dropListHeader(enRenglones(texto)).header).toBeNull();
  });

  it("lo que se sortea no entra por venir detrás de su rótulo", () => {
    expect(ventana("Sorteo: Licuadora, Plancha\nAna Paz\nBeto\nCarla")).toEqual({ van: ["Ana Paz", "Beto", "Carla"], aparte: ["frase: Sorteo: Licuadora, Plancha"] });
    expect(renglones('Ana, "Rojas, Beto", Carla')).toEqual(["Ana", "Rojas, Beto", "Carla"]);
  });

  it("la fila de encabezados de una tabla y el título de una lista siguen siendo eso", () => {
    for (const texto of ["Participantes Confirmados, Curso\nAna Paz, A\nBeto, B", "Nombres completos, Curso\nAna Paz, A\nBeto, B", "Participantes San Martín\nBeto\nCarla", "Nombre del participante, curso\nAna Paz, A"]) {
      expect(enRenglones(texto), texto).toBe(texto);
      expect(dropListHeader(texto).header, texto).toBe(texto.split("\n")[0]);
    }
    // Con una coma puede ser gente o un título: se ve en la ventana, sin marcar.
    expect(ventana("Participantes Wayra, Inti\nNina\nSol")).toEqual({ van: ["Nina", "Sol"], aparte: ["frase: Wayra", "frase: Inti"] });
  });

  it.each(["Lista Azul", "Alumnos Unidos", "Estudiantes de La Plata", "Invitados FC", "Guests United"])("%s, primero entre equipos, es un equipo", (equipo) => {
    expect(leerLista(`${equipo}\nFrente Amplio\nRayo\nTigres`).tabla).toBeNull();
  });
  it.each(["Lista final", "Lista de hoy", "Estudiantes del curso", "Los alumnos de 5to B", "Alumnos:", "Invitados de la boda", "Sorteo Navidad"])("%s sigue siendo un título", (titulo) => {
    expect(ventana(`${titulo}\nAna Paz\nBeto\nCarla`)).toEqual({ van: ["Ana Paz", "Beto", "Carla"], aparte: [`frase: ${titulo}`] });
  });

  it("el encabezado de la columna, debajo de un título, tampoco es una persona", () => {
    expect(ventana("Sorteo de la feria\nNombre\nAna Paz\nBeto")).toEqual({ van: ["Ana Paz", "Beto"], aparte: ["frase: Sorteo de la feria", "frase: Nombre"] });
    expect(ventana("Feria del barrio 2026\nNombre y apellido\nAna Paz\nBeto")?.aparte).toEqual(["frase: Feria del barrio 2026", "frase: Nombre y apellido"]);
  });

  it.each<[string, string]>([
    ["Buenas, anoten a Juan Perez, Maria Lopez\nCarlos, Dani, Eva", "Juan Perez, Maria Lopez\nCarlos, Dani, Eva"], ["Buenas, anoten a Juan Perez\nCarlos, Dani, Eva", "Juan Perez\nCarlos, Dani, Eva"],
    ["Hola, somos Ana, Beto y Carla\nDani, Eva, Fede", "Ana, Beto y Carla\nDani, Eva, Fede"], ["Hola a todos, acá va la lista: Ana, Beto\nCarla, Dani, Eva", "Ana, Beto\nCarla, Dani, Eva"], ["Buenas, Ana, Beto, Carla, Dani, Eva", "Ana\nBeto\nCarla\nDani\nEva"],
  ])("los nombres que vienen al lado del saludo se quedan: %s", (texto, quedan) => expect(enRenglones(texto)).toBe(quedan));

  it("Ola, sin tilde y con más gente, es una persona", () => {
    for (const texto of ["Ola, Beto, Carla\nDani, Eva, Fede", "Ola, Beto, Carla\nDani, Eva, Fede\nGabi, Hugo, Ines", "Ola\nBeto\nCarla"]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
  });

  it.each(["Buenos días, equipo", "Buen día,", "Saludos, equipo", "Buenas tardes, gente", "Bom dia, pessoal"])("%s también es solo un saludo", (saludo) => expect(renglones(`${saludo}\nAna, Beto, Carla, Dani`)).toEqual(CUATRO));
});

describe("lo que no es una lista limpia", () => {
  it("de un acta, las frases con coma y las que terminan en punto quedan aparte", () => {
    const acta = ["En la ciudad de Oruro, a los veinte días del mes de diciembre de dos mil veintiséis se reunieron los vecinos", "Ana Paz", "Beto Luna", "Se levanta la sesión a horas 20:00.", "Elección de la nueva directiva del barrio.", "https://example.org/acta"];
    expect(ventana(acta.join("\n"))?.van).toEqual(["Ana Paz", "Beto Luna"]);
    expect([noEsNombre("juan carlos de la cruz mamani.", true), noEsNombre("María de los Ángeles Rodríguez de la Vega, viene con su hermano y con todos los que quieran", true)]).toEqual([false, false]);
  });

  it.each([["1,Ana,Paz\n2,Beto,Ruiz\n3,Carla,Soto\n4,Dani,Vega", CUATRO], ["1,Ana Paz,Quinto B\n2,Beto Ruiz,Quinto A\n3,Carla Soto,Quinto B\n4,Dani Vega,Quinto A", ["Ana Paz", "Beto Ruiz", "Carla Soto", "Dani Vega"]], ["Blanco,Ana Paz\nBlanco,Beto Ruiz\nBlanco,Carla Soto\nBlanco,Dani Vega", ["Ana Paz", "Beto Ruiz", "Carla Soto", "Dani Vega"]]])("una planilla con dos columnas de nombres y un total abajo muestra los nombres: %s", (filas, nombres) => {
    expect(ventana(`${filas}\nTotal: 4`)).toEqual({ van: nombres, aparte: ["frase: Total: 4"] });
  });

  it("los renglones de personas con distinta cantidad no son una planilla aunque alguna no se lea como un nombre", () => {
    const son = (texto: string): boolean => vanDesparejos(parseTable(texto) as NonNullable<ReturnType<typeof parseTable>>, texto);
    for (const ultima of ["La Chela", "Gabi (5to B)", "De la Cruz", "María del Carmen de la Cruz", 'Gabi "Chino"', "Gabi?", "Eva!"]) {
      const texto = `Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani\nFito, ${ultima}`;
      expect(son(texto), ultima).toBe(true);
      expect(separarPersonas(texto).split("\n"), ultima).toEqual(["Ana Paz", "Beto Rojas", "Eva Vega", "Carla", "Dani", "Fito", ultima.replace("!", "")]);
    }
    expect(son("Los de la promo\nAna, Beto, Carla\nDani, Eva\nFito, Gabi")).toBe(true);
    expect(separarPersonas("Ana, Beto, Carla;\nDani, Eva").split("\n")).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva"]);
    // Una planilla con una fila de más, o con sus comillas, sigue siendo una planilla.
    expect(["Ana Paz,Ventas,La Paz\nBeto,Sistemas,Oruro\nCarla,Caja,Sucre,Bolivia", "1,Ana Paz,Ventas\n2,Beto,Caja,Oruro", '"Rojas, Ana",Beto\nCarla,Dani,Eva'].map(son)).toEqual([false, false, false]);
  });

  it("al sumar, nadie que venga detrás de una coma se pierde aunque su nombre sea raro", () => {
    for (const otro of ["El Chino", "La Flaca", "De la Cruz", "@carla", "Guido2"]) {
      expect(sumarALaLista("Ana", `Ana, Beto, ${otro}\nDani, Eva`).texto, otro).toBe(`Ana\nAna, Beto, ${otro}\nDani, Eva`);
      expect(traeVarias(`Ana, Beto, ${otro}`)).toBe(true);
    }
    expect(sumarALaLista("Zoe", "Ana, Beto, El Chino\nAna, Dario, Eva\nAna, Fito, La Negra").sumados).toBe(3);
    expect(["Ana Paz, Equipo Rojo, Capitana", "Ana Paz, Capitana, La Paz", "Rojas, Mateo, Jr.", "Ana Paz, Caja, 70012345", "Ana, Beto"].map(traeVarias)).toEqual([false, false, false, false, false]);
  });

  it("una lista numerada con comas se lee sin sus números, y una planilla con números no se toca", () => {
    expect(leerLista("1. Paz, Ana\n2. Rojas, Beto").texto).toBe("Paz, Ana\nRojas, Beto");
    for (const texto of ["24-12, Ana\n25-12, Beto", "5 B, Ana\n5 A, Beto", "1, Ana\n2, Beto", "1. Paz;Ana\n2. Rojas;Beto", "3. Paz, Ana\n1. Rojas, Beto"]) expect(leerLista(texto).texto, texto).toBe(texto);
  });
});

describe("en un chat", () => {
  it.each([
    "10:00 - Cancha San Martín: Ana Paz y Beto Ruiz\n11:00 - Cancha San Martín: Dani Flores y Eva Rojas\n12:00 - Cancha San Martín: Gina Soto y Hugo Mena",
    "10:00 - Profe Carlos: Ana Paz (5to)\n11:00 - Profe Ana: Beto Ruiz (6to)\n12:00 - Profe Luis: Carla Vega (4to)", "10:00 - Sala Victoria: Ana Paz - Ventas\n11:00 - Sala Victoria: Beto Ruiz - Caja",
  ])("un horario con un nombre en su rótulo sigue siendo un horario: %s", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));

  it("con la hora sola, lo que alguien aclara no hace un horario", () => {
    expect(ventana("10:00 - Ana Paz: yo\n10:01 - Beto Ruiz: yo (y mi hermano)\n10:02 - Carla Vega: yo - porfa")?.van).toEqual(["Ana Paz", "Beto Ruiz", "Carla Vega"]);
  });

  it.each([["1. ", "2. ", "3. ", "4. "], ["- ", "- ", "- ", "- "]])("una nota con fecha no aparta a una lista con «%s», esté donde esté", (...marcas) => {
    const lista = ["Ana Paz", "Beto Luna", "Carla", "Dani"].map((n, i) => `${marcas[i]}${n}`);
    for (const en of [0, 2, 4]) expect(ventana([...lista.slice(0, en), "[24/12/2026 10:00] Nota: traer carnet", ...lista.slice(en)].join("\n")), String(en)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla", "Dani"], aparte: ["autor: Nota"] });
    expect(ventana("[10:21, 24/12/2026] Wayra Condori: Premios:\n1. Licuadora\n2. Plancha")).toEqual({ van: ["Wayra Condori"], aparte: ["otraLista: Licuadora", "otraLista: Plancha"] });
  });

  const con = (titulo: string, cosas: string[]): ReturnType<typeof ventana> => ventana(`[10:21, 24/12/2026] Eva Vega: ${titulo}\n${cosas.map((c, i) => `${i + 1}. ${c}`).join("\n")}\n[10:22, 24/12/2026] Beto Luna: yo`);
  it.each(["Los participantes necesitan:", "Los invitados van a necesitar:", "Participantes, no olviden:", "Jugadores, no olviden:", "Asistentes, lo que incluye:"])("%s dice qué llevar, y no quiénes son", (titulo) => {
    expect(con(titulo, ["Refrescos", "Platos", "Vasos"])).toEqual({ van: ["Eva Vega", "Beto Luna"], aparte: ["otraLista: Refrescos", "otraLista: Platos", "otraLista: Vasos"] });
  });
  it.each(["Los participantes confirmados son:", "Anotados - turno mañana:", "Inscritos (3):", "Asistentes"])("%s sí dice quiénes son", (titulo) => expect(con(titulo, ["Wayra", "Inti", "Nina"])?.van).toEqual(["Wayra", "Inti", "Nina"]));
  it.each(["Sorteo de premios:", "Para el premio:", "Entran al sorteo del premio:"])("%s, encima de personas, es de personas", (titulo) => expect(con(titulo, ["Dani Flores", "Fito Soria", "Gabi"])?.van).toEqual(["Dani Flores", "Fito Soria", "Gabi"]));
});

it("un texto enorme y raro se lee en un momento", () => {
  const cosas = ['"'.repeat(20001), "(".repeat(20001), `Ana, ${"a y ".repeat(5000)}`, `Ana, Beto, ${"gracias. ".repeat(4000)}`, `Buenas, ${"Ana, ".repeat(8000)}`, `Participantes ${"Ana ".repeat(8000)}, Beto`];
  const desde = performance.now();
  for (const c of cosas) leerLista(c);
  expect(performance.now() - desde).toBeLessThan(5000);
});
