import { describe, expect, it } from "vitest";
import { parseTable, quitarNumeracion } from "./csv";
import { enRenglones, leerLista, noEsNombre, puedenSerVarias, separarPersonas, vanDesparejos } from "./lista-pegada";
import { sumarALaLista } from "./momentos/sumar-lista";

/** Lo que se pega de verdad y se puede leer de dos maneras (#593): nadie se pierde, nadie entra de más, y lo que no se sabe se pregunta. */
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
const TRES = ["Ana", "Beto", "Carla"];

describe("un renglón con varios nombres", () => {
  it.each([
    "Participantes Ana, Beto, Carla", "Los anotados son Ana, Beto y Carla", "Los que participan son Ana, Beto, Carla", "Lista de participantes Ana; Beto; Carla", "Anoté a Ana, Beto, Carla", "Participantes - Ana - Beto - Carla",
    "Anotados, Ana, Beto, Carla", "Attendees Ana, Beto, Carla",
  ])("el rótulo sin dos puntos no se lleva a la primera persona: %s", (texto) => expect(renglones(texto)).toEqual(TRES));

  it.each([["John Smith, Emma Brown, Liam Jones", ["John Smith", "Emma Brown", "Liam Jones"]], ["Mamani Juan, Quispe Ana, Rojas Eva", ["Mamani Juan", "Quispe Ana", "Rojas Eva"]], ["@ana, @beto, @carla", ["@ana", "@beto", "@carla"]]])("se ve que son personas: %s", (texto, nombres) => expect(renglones(texto)).toEqual(nombres));

  it("si el rótulo es de verdad parte de los nombres, se queda", () => {
    expect(renglones("Lista Azul, Lista Roja, Lista Verde, Lista Gris, Lista Rosa")).toHaveLength(5);
    expect(renglones("Lista Azul, Lista Roja, Lista Verde, Lista Gris, Lista Rosa")[0]).toBe("Lista Azul");
    expect(separarPersonas("Participantes Ana, Beto")).toBe("Ana\nBeto");
  });

  it.each([
    "Mamani Quispe, Juan Carlos, 5to B", "Mamani, Juan, Carlos", "Pérez, Juan, Contador público", "Franco, Juan, Quinto", "Wara, Inti, Nina", "Flores - Paz - Asociados", "Flores / Paz / Asociados", "Rojas, Ana, Primaria, Rojo, Tarde", "Ana, 5to, Rojo",
  ])("puede ser una sola persona, o una empresa, y no se parte solo: %s", (texto) => {
    expect(leerLista(texto)).toEqual({ texto, tabla: null });
    // Quien organiza lo separa con un toque.
    expect(separarPersonas(texto)).not.toBe(texto);
  });

  it("un correo es una persona, o el dato de quien está adelante si es suyo", () => {
    const correos = ["ana@example.org", "beto@example.org", "carla@example.org"];
    expect(renglones(correos.join(", "))).toEqual(correos);
    expect(renglones(correos.slice(0, 2).join("; "))).toEqual(correos.slice(0, 2));
    expect(separarPersonas(correos.join(", ")).split("\n")).toEqual(correos);
    expect(renglones("Ana Paz <ana@example.org>, beto@example.org, Carla Roca <carla@example.org>")).toEqual(["Ana Paz", "beto@example.org", "Carla Roca"]);
    expect(separarPersonas("Ana Paz, beto@example.org, Carla Roca").split("\n")).toEqual(["Ana Paz", "beto@example.org", "Carla Roca"]);
    expect(separarPersonas("Ana Paz, ana.paz@example.org, Beto Luna").split("\n")).toEqual(["Ana Paz, ana.paz@example.org", "Beto Luna"]);
    expect(renglones("Ana, uno@example.org, Beto, dos@example.org")).toEqual(["Ana, uno@example.org", "Beto, dos@example.org"]);
  });

  it("Para, en un renglón solo, no queda en el nombre, y en el medio de una lista es de quien lo escribió", () => {
    expect(renglones("Para: Ana Paz <ana@example.org>; Beto Luna <beto@example.org>")).toEqual(["Ana Paz", "Beto Luna"]);
    expect(renglones("Para: Ana Paz; Beto Luna")).toEqual(["Ana Paz", "Beto Luna"]);
    expect(renglones("To: Ana, Wara, Inti")).toEqual(["Ana", "Wara", "Inti"]);
    expect(renglones("Ana\nPara: todos\nBeto")).toEqual(["Ana", "Para: todos", "Beto"]);
  });

  it.each([
    "Hola, equipo", "Hello, everyone", "Hola, buenas", "Buenas, Ana", "Buenas,", "Chicos, la lista", "Van los nombres, gracias", "Buenas, chicos, les paso la lista", "Hola, buenas, les paso la lista", "Hola, gente, van los nombres",
  ])("un saludo con comas encima no es una fila: %s", (saludo) => {
    const v = ventana(`${saludo}\nAna, Beto, Carla, Dani, Eva`);
    expect([v?.van, v?.aparte[0]]).toEqual([["Ana", "Beto", "Carla", "Dani", "Eva"], `frase: ${saludo}`]);
  });

  it("tampoco encima de varios renglones, y un encabezado de verdad sigue siendo de su tabla", () => {
    expect(leerLista("Hola, equipo\nAna, Beto, Carla\nDani, Eva, Fito").texto).toBe("Ana, Beto, Carla\nDani, Eva, Fito");
    for (const texto of ["Equipo, Nombre, Curso\nRojo, Ana, Quinto", "Nombre\nMamani, Quispe, Juan", "Fito Soria, Ana\nBeto, Carla, Dani"]) expect(enRenglones(texto), texto).toBe(texto);
  });

  it("separar con un toque no se ofrece si un apellido entraría como persona", () => {
    const pueden = (...rs: string[]): boolean => puedenSerVarias(rs, rs.join("\n"));
    expect([pueden("Mamani, Wayra", "Quispe, Inti", "Rojas, Tupac"), pueden("Choque, Amaru"), pueden("Franco, Juan"), pueden("Dani, Wayra")]).toEqual([false, false, false, true]);
  });
});

describe("una planilla sigue siendo una planilla", () => {
  it.each(["1, Ana Paz\n2, Beto Luna\nTotal: 2", "24/12/2026, Ana Paz, Ventas\n25/12/2026, Beto Luna, Caja\nhttps://example.org/feria", "7, Ana Paz\n8, Beto Luna\n9, Carla Roca\netc"])("sin encabezado y con un renglón de más entran los nombres, y no la primera columna: %s", (texto) => {
    const v = ventana(texto), t = leerLista(texto).tabla;
    expect(v?.van.slice(0, 2)).toEqual(["Ana Paz", "Beto Luna"]);
    expect(v?.aparte).toHaveLength(1);
    expect(t?.columns.length).toBeGreaterThan(1);
  });

  it("un total abajo no vuelve encabezado a la primera persona, y la numeración no hace una planilla", () => {
    expect(ventana("Mamani, Juan\nQuispe, Ana\nTotal: 2")).toEqual({ van: ["Mamani, Juan", "Quispe, Ana"], aparte: ["frase: Total: 2"] });
    const texto = "1. Ana, Beto, Carla\n2. Dani, Eva";
    expect(vanDesparejos(parseTable(texto) as NonNullable<ReturnType<typeof parseTable>>, texto)).toBe(true);
  });

  it("con un chat adentro de una celda, las filas no desaparecen", () => {
    const respuesta = '"Me lo pidieron así:\n[10:00, 12/12/2026] Juan: hola\ngracias"';
    for (const texto of [`Nombre,Comentario\nAna Paz,${respuesta}\nBeto Luna,nada\nCarla Roca,nada`, `Ana Paz,${respuesta}\nBeto Luna,nada\nCarla Roca,nada`]) {
      expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
      expect(parseTable(texto)?.rows.map((r) => r[0])).toEqual(["Ana Paz", "Beto Luna", "Carla Roca"]);
    }
    // Un chat con comas y comillas sigue siendo un chat.
    expect(ventana('[10:21, 24/12/2026] Ana Paz: "yo", dale\n[10:22, 24/12/2026] Beto Luna: "yo"')?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("renglones de nombres con distinta cantidad no son una planilla: nadie queda afuera", () => {
    const son = (texto: string): boolean => vanDesparejos(parseTable(texto) as NonNullable<ReturnType<typeof parseTable>>, texto);
    const texto = "Ana Paz, Beto Rojas, Eva Vega\nCarla, Dani\nFito, Gabi";
    expect(son(texto)).toBe(true);
    expect(separarPersonas(texto).split("\n")).toEqual(["Ana Paz", "Beto Rojas", "Eva Vega", "Carla", "Dani", "Fito", "Gabi"]);
    expect([son("Ana, Beto, Carla\nDani, Eva, Fito"), son("Mamani, Juan\nQuispe, Ana\nRojas, Mateo, Jr\nPaz, Rosa"), son("Ana, Ventas, La Paz\nBeto, Caja"), son("Nombre,Apellido,Curso\nAna,Paz"), son("Ana Paz\nMamani, Juan"), son("Ana Paz,Licuadora,\nBeto Luna,Plancha,Becado")]).toEqual([false, false, false, false, false, false]);
  });

  it("al sumar, un renglón con más gente detrás de la coma no se pierde, y el dato de alguien no lo repite", () => {
    expect(sumarALaLista("Ana", "Ana, Beto, Carla\nDani, Eva").texto).toBe("Ana\nAna, Beto, Carla\nDani, Eva");
    expect(sumarALaLista("Zoe", "Ana, Beto, Carla\nAna, Dario, Eva\nFito").texto).toBe("Zoe\nAna, Beto, Carla\nAna, Dario, Eva\nFito");
    expect(sumarALaLista("Ana, Beto, Carla", "Ana, Beto, Carla").texto).toBe("Ana, Beto, Carla");
    expect(sumarALaLista("Ana Paz", "Ana Paz, Equipo Rojo, Capitana").sumados).toBe(0);
  });
});

describe("la lista que pasa por un grupo", () => {
  const lista = (hora: number, quien: string, nombres: string[], titulo = "Sorteo"): string => `[10:${10 + hora}, 24/12/2026] ${quien}: ${titulo}\n${nombres.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;

  it("dos que se sumaron a la vez sobre la misma base: el de antes queda a la vista con su porqué", () => {
    expect(ventana([lista(1, "Ana", ["Ana", "Beto"]), lista(2, "Carla", ["Ana", "Beto", "Carla"]), lista(3, "Dani", ["Ana", "Beto ✅", "Dani"])].join("\n"))).toEqual({ van: ["Ana", "Beto ✅", "Dani"], aparte: ["anterior: Carla"] });
  });

  it("con los lugares libres sin llenar, el número no queda en el nombre", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: Lista\n1. Ana Paz\n2.\n3.\n[10:25, 24/12/2026] Beto: 1. Ana Paz\n2. Beto\n3.")).toEqual({ van: ["Ana Paz", "Beto"], aparte: [] });
  });

  it("otra lista que comparte a una persona entra entera", () => {
    expect(ventana([lista(1, "Ana", ["Ana", "Beto", "Carla"], "Anotados turno mañana"), lista(2, "Ana", ["Ana", "Dani", "Eva"], "Anotados turno tarde")].join("\n"))).toEqual({ van: ["Ana", "Beto", "Carla", "Dani", "Eva"], aparte: [] });
  });

  it("una lista posterior con parte de la gente no saca a los demás", () => {
    expect(ventana([lista(1, "Ana", ["Ana", "Beto", "Carla", "Dani", "Eva"], "Anotados"), lista(2, "Ana", ["Beto", "Eva"], "Anotados que pagaron")].join("\n"))?.van).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva"]);
  });

  it("dos iguales en la misma lista son dos renglones, y la misma persona en dos listas es una", () => {
    expect(ventana(lista(1, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz"], "Participantes"))?.van).toEqual(["Ana Paz", "Beto Luna", "Ana Paz"]);
    expect(ventana([lista(1, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz"], "Participantes"), lista(2, "Fito", ["Ana Paz", "Beto Luna", "Ana Paz", "Carla"], "Participantes")].join("\n"))?.van).toEqual(["Ana Paz", "Beto Luna", "Ana Paz", "Carla"]);
  });

  it("lo que hay que llevar no entra aunque el título salude a la gente o hable de los participantes", () => {
    const con = (titulo: string, cosas: string[]): ReturnType<typeof ventana> => ventana(`${lista(1, "Eva Vega", cosas, titulo)}\n[10:22, 24/12/2026] Beto Luna: yo\n[10:23, 24/12/2026] Carla Roca: yo`);
    for (const titulo of ["Hola gente, para mañana:", "Gente, traigan:", "Buenas gente! Menú del sábado:", "Para 20 personas:", "Para los participantes:", "Cada participante debe:", "Los participantes pueden ganar:", "Los inscritos reciben:", "Hola gente!\nPara mañana:"]) {
      expect(con(titulo, ["Refrescos", "Platos", "Vasos"]), titulo).toEqual({ van: ["Eva Vega", "Beto Luna", "Carla Roca"], aparte: ["otraLista: Refrescos", "otraLista: Platos", "otraLista: Vasos"] });
    }
    for (const titulo of ["Hola gente, los anotados del sábado:", "Participantes de hoy:", "Lista de compradores:", "Programadores inscritos:"]) expect(con(titulo, ["Wayra", "Inti", "Nina"])?.van, titulo).toEqual(["Wayra", "Inti", "Nina"]);
    expect(con("Hola gente, para mañana:", ["Dani Flores", "Fito Soria"])?.van).toEqual(["Dani Flores", "Fito Soria"]);
  });
});

describe("un horario no es un chat, y un chat donde cada uno escribe una vez sí", () => {
  it.each([
    "10:00 - Taller: intro\n11:00 - Taller: cierre\n12:00 - Sorteo\nAna\nBeto\nCarla",
    "10:00 - Charla: introducción a la red\n11:00 - Charla: cierre del evento\nAna Paz\nBeto Luna",
    "10:00 - Grupo A: Ana Paz y Beto Ruiz\n11:00 - Grupo B: Dani Flores y Eva Rojas\n12:00 - Grupo A: Gina Soto y Hugo Mena",
    "10:00 - Turno: Ana Paz (5to)\n11:00 - Turno: Beto Ruiz - Ventas",
    "10:00 - Grupo A: Ana Paz, Beto Ruiz, Carla Vega\n11:00 - Grupo B: Dani Flores, Eva Rojas, Fabio Luna\n12:00 - Grupo A: Gina Soto, Hugo Mena, Iris Poma",
  ])("%s", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));

  it("con la hora sola entra quien escribió, sin la hora ni el mensaje", () => {
    expect(ventana("10:00 - Ana Paz: yo\n10:01 - Beto Ruiz: yo\n10:02 - Carla Vega: yo")).toEqual({ van: ["Ana Paz", "Beto Ruiz", "Carla Vega"], aparte: [] });
    expect(ventana("[10:00] Ana Paz: anotame\n[10:01] Wayra Condori: yo quiero")?.van).toEqual(["Ana Paz", "Wayra Condori"]);
  });

  it("si no se reconoce, la hora no se toma por el número de la lista", () => {
    const texto = "10:30 - Wayra\n10:31 - Inti\n[10:32] Nina";
    expect(quitarNumeracion(texto).text).toBe(texto);
    expect(quitarNumeracion("10:00\n11:00\n12:00").text).toBe("10:00\n11:00\n12:00");
    expect(quitarNumeracion("1: Ana\n2:Beto\n10:Carla").text).toBe("Ana\nBeto\nCarla");
  });

  it("una nota con fecha en una lista no es una persona, y nadie de la lista se pierde", () => {
    const nombres = ["Ana Paz", "Beto Luna", "María del Carmen Quispe Mamani", "Rojas, Mateo", "Luis 2"];
    for (const en of [0, 2, 5]) {
      const texto = [...nombres.slice(0, en), "[24/12/2026 10:00] Nota: traer carnet", ...nombres.slice(en)].join("\n");
      expect(ventana(texto), texto).toEqual({ van: nombres, aparte: ["autor: Nota", "mensaje: traer carnet"] });
    }
    expect(ventana("24/12/2026 10:00 - Taller: intro\n24/12/2026 11:00 - Taller: cierre\n24/12/2026 12:00 - Entrega\nAna\nBeto\nCarla")).toEqual({ van: TRES, aparte: ["autor: Taller", "mensaje: intro", "mensaje: cierre", "mensaje: Entrega"] });
  });

  it("debajo de un renglón con hora que no dice de quién es, o de un mensaje, los nombres quedan a la vista", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: yo\n[10:22, 24/12/2026] Dani Flores creó el grupo\nBeto\nRojas, Mateo\nMaría del Carmen Quispe Mamani\nLuis 2")).toEqual({ van: ["Ana Paz"], aparte: ["Beto", "Rojas, Mateo", "María del Carmen Quispe Mamani", "Luis 2"].map((n) => `mensaje: ${n}`) });
  });
});

describe("lo que rodea a una lista", () => {
  it.each(["Hola", "Buenas, gente", "Lista 2026", "Participantes (3)", "Sorteo 24/12", "Inscritos 2026:"])("el título con un número queda aparte: %s", (titulo) => {
    expect(ventana(`${titulo}\nAna Paz\nBeto Luna\nCarla`)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: [`frase: ${titulo}`] });
  });

  it.each(["Gracias!", "Muchas gracias a todos", "Saludos", "Enviado desde mi celular", "Total: 3 personas", "Sent from my phone"])("el saludo del final queda aparte, también con título: %s", (cierre) => {
    expect(ventana(`Ana Paz\nBeto Luna\nCarla\n${cierre}`)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: [`frase: ${cierre}`] });
    expect(ventana(`Lista del curso\nAna Paz\nBeto Luna\nCarla\n${cierre}`)?.aparte).toEqual(["frase: Lista del curso", `frase: ${cierre}`]);
  });

  it("en el medio puede ser un apodo", () => expect(ventana("Ana Paz\nSaludos\nBeto\nCarla\nDani")).toBeNull());

  it("un párrafo con comas no entra por lo que dice antes de la primera", () => {
    const acta = "En la ciudad de Santa Cruz, a los veinte días del mes de diciembre, se reunieron los vecinos del barrio en la sede de la junta, con el fin de tratar el orden del día y elegir a la nueva directiva";
    expect(noEsNombre(acta)).toBe(true);
    expect(noEsNombre(`Ana Paz, ${acta}`)).toBe(false);
  });
});
