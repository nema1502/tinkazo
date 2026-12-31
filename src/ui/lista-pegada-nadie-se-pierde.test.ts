import { describe, expect, it } from "vitest";
import { dropListHeader, parseTable } from "./csv";
import { traeVarias } from "./cuidado-lista";
import { canonicalList } from "../protocol/canonical";
import { comoEntra, enRenglones, leerLista, noEsNombre, separarPersonas, vanDesparejos } from "./lista-pegada";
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

  it.each<[string, string[], string]>([
    ["Buenas, anoten a Juan Perez, Maria Lopez\nCarlos, Dani, Eva", ["Juan Perez, Maria Lopez", "Carlos, Dani, Eva"], "Buenas, anoten a"], ["Buenas, anoten a Juan Perez\nCarlos, Dani, Eva", ["Juan Perez", "Carlos, Dani, Eva"], "Buenas, anoten a"],
    ["Hola, somos Ana, Beto y Carla\nDani, Eva, Fede", ["Ana, Beto y Carla", "Dani, Eva, Fede"], "Hola, somos"], ["Hola a todos, acá va la lista: Ana, Beto\nCarla, Dani, Eva", ["Ana, Beto", "Carla, Dani, Eva"], "Hola a todos, acá va la lista:"], ["Buenas, Ana, Beto, Carla, Dani, Eva", ["Ana", "Beto", "Carla", "Dani", "Eva"], "Buenas"],
  ])("los nombres que vienen al lado del saludo se quedan: %s", (texto, van, saludo) => expect(ventana(texto)).toEqual({ van, aparte: [`frase: ${saludo}`] }));

  it("Ola, sin tilde y con más gente, es una persona", () => {
    for (const texto of ["Ola, Beto, Carla\nDani, Eva, Fede", "Ola, Beto, Carla\nDani, Eva, Fede\nGabi, Hugo, Ines", "Ola\nBeto\nCarla"]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
  });

  it.each(["Buenos días, equipo", "Buen día,", "Saludos, equipo", "Buenas tardes, gente", "Bom dia, pessoal"])("%s también es solo un saludo", (saludo) => expect(ventana(`${saludo}\nAna, Beto, Carla, Dani`)).toEqual({ van: CUATRO, aparte: [`frase: ${saludo}`] }));
});

describe("dos personas con el mismo nombre y otro correo", () => {
  const DOS = ["Ana Paz <ana@example.org>", "Ana Paz <ap@example.org>"];
  it.each([[DOS.join("\n")], [DOS.join(", ")], [`Para: ${DOS.join("; ")}`], [`Para: ${DOS[0]}\nCc: ${DOS[1]}`]])("%s: siguen siendo dos, y los demás van sin su dirección", (dos) => {
    expect(renglones(dos)).toEqual(DOS);
    const sep = dos.includes(", ") ? ", " : dos.includes("; ") ? "; " : dos.includes("Cc:") ? "; " : "\n";
    expect(renglones(`${dos}${sep}Beto Luna <beto@example.org>`)).toEqual([...DOS, "Beto Luna"]);
  });
  it("en un renglón que queda entero tampoco se juntan", () => {
    for (const texto of [`${DOS.join(", ")}, Beto\nCarla, Dani, Eva`, `${DOS[0]}\nAna Paz`]) expect(enRenglones(texto), texto).toBe(texto);
  });
  it.each<[string, (r: string, i: number) => string]>([["con una coma al final", (r) => `${r},`], ["con punto y coma al final", (r) => `${r};`], ["numerada", (r, i) => `${i + 1}. ${r}`], ["numerada con paréntesis", (r, i) => `${i + 1}) ${r}`], ["con viñetas", (r) => `- ${r}`], ["con un dibujo", (r) => `🎉 ${r}`]])("en una lista %s también son dos, sin mirar cómo viene escrita", (_como, forma) => {
    const gente = [...DOS, "Beto Luna <beto@example.org>"];
    for (const texto of [gente.map(forma).join("\n"), `Hola a todos\n${gente.map(forma).join("\n")}`]) {
      const v = ventana(texto), van = canonicalList(v ? v.van.join("\n") : comoEntra(leerLista(texto).texto).van);
      expect(van, texto).toEqual([...DOS, "Beto Luna"]);
    }
  });
  it("con el teléfono detrás de su coma se ven los dos, para que se sepa que son otros", () => {
    expect(ventana("Leer más\nAna Paz, 70012345\nAna Paz, 70012346\nBeto Luna, 70012347")?.van).toEqual(["Ana Paz, 70012345", "Ana Paz, 70012346", "Beto Luna"]);
  });
  it("con la misma dirección es una sola persona, y quien recibió el correo no se repite en la lista de abajo", () => {
    expect(renglones(`${DOS[0]}\n${DOS[0]}\nBeto Luna`)).toEqual(["Ana Paz", "Ana Paz", "Beto Luna"]);
    expect(ventana(`Para: ${DOS[0]}\nAsunto: la lista\nAna Paz\nBeto Luna\nCarla`)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: ["destinatario: Ana Paz", "frase: Asunto: la lista"] });
    expect(ventana(`Para: ${DOS.join(", ")}\nAsunto: la lista\nAna Paz\nBeto Luna\nCarla`)?.van).toEqual(["Ana Paz", "Beto Luna", "Carla"]);
  });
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
    // Entran los tres renglones, y hasta que se responda por ellos es una sola Ana más.
    const tres = "Ana, Beto, El Chino\nAna, Dario, Eva\nAna, Fito, La Negra";
    expect(sumarALaLista("Zoe", tres)).toEqual({ texto: `Zoe\n${tres}`, sumados: 1 });
    expect(["Ana Paz, Equipo Rojo, Capitana", "Ana Paz, Capitana, La Paz", "Rojas, Mateo, Jr.", "Ana Paz, Caja, 70012345", "Ana, Beto"].map(traeVarias)).toEqual([false, false, false, false, false]);
  });

  it("una lista numerada con comas se lee sin sus números, y una planilla con números no se toca", () => {
    expect(leerLista("1. Paz, Ana\n2. Rojas, Beto").texto).toBe("Paz, Ana\nRojas, Beto");
    for (const texto of ["24-12, Ana\n25-12, Beto", "5 B, Ana\n5 A, Beto", "1, Ana\n2, Beto", "1. Paz;Ana\n2. Rojas;Beto", "3. Paz, Ana\n1. Rojas, Beto"]) expect(leerLista(texto).texto, texto).toBe(texto);
  });
});

describe("en un chat, quien comparte el nombre de pila con otro", () => {
  const chat = (...dicen: [string, string][]): string => dicen.map(([quien, dice], i) => `[10:2${i}, 24/12/2026] ${quien}: ${dice}`).join("\n");
  it.each<[string, string[]]>([
    ["Juan Mamani", ["Juan Mamani"]], ["anoten a Juan Mamani", ["Juan Mamani"]], ["y mi primo Juan Mamani", ["Juan Mamani"]], ["Juan Mamani, Beto Luna", ["Juan Mamani", "Beto Luna"]],
    ["Juan Pérez y María", ["Juan Pérez", "María"]], ["y mi primo Juan", ["Juan"]], ["gracias Juan Mamani", ["Juan Mamani"]],
  ])("si ya escribió Juan, «%s» queda a la vista", (dice, quedan) => {
    expect(ventana(chat(["Juan", "yo"], ["Ana Paz", dice]))).toEqual({ van: ["Juan", "Ana Paz"], aparte: quedan.map((n) => `mensaje: ${n}`) });
  });

  it("también si lo dice él, y no es solo su nombre", () => {
    expect(ventana(chat(["Juan", "Juan Pérez y María"], ["Ana Paz", "yo"]))?.aparte).toEqual(["mensaje: Juan Pérez", "mensaje: María"]);
    expect(ventana(chat(["Juan", "yo y mi hermano Juan Carlos"], ["Ana Paz", "yo"]))?.aparte).toEqual(["mensaje: Juan Carlos"]);
    for (const dice of ["anoten a Juan", "Juan y Beto", "Juan"]) expect(ventana(chat(["Juan Mamani", "yo"], ["Ana Paz", dice]))?.aparte, dice).toContain("mensaje: Juan");
  });

  it("quien dice su propio nombre, o a quien se le habla, no se repite", () => {
    for (const dice of ["Juan Mamani", "juan mamani porfa", "Hola, Juan Mamani"]) expect(ventana(chat(["Juan", dice], ["Ana Paz", "yo"])), dice).toEqual({ van: ["Juan", "Ana Paz"], aparte: [] });
    for (const dice of ["dale Juan!", "Juan ya pagó", "anoten a Ana"]) expect(ventana(chat(["Juan Mamani", "yo"], ["Ana", dice])), dice).toEqual({ van: ["Juan Mamani", "Ana"], aparte: [] });
  });
});

describe("en un chat, quien solo escribió que no", () => {
  const chat = (...dicen: [string, string][]): string => dicen.map(([quien, dice], i) => `[10:2${i}, 24/12/2026] ${quien}: ${dice}`).join("\n");
  it.each(["no puedo esta vez", "No voy", "Esta vez paso.", "Hola, no puedo ir, gracias", "can't make it, sorry", "Not going", "não posso hoje", "no voy a ir", "no voy a poder", "no voy a poder ir, perdón", "No podré asistir", "yo no", "Esta vez no", "paso", "Paso, gracias!", "no alcanzo a llegar", "creo que no puedo", "I can't", "I can’t this time", "sorry, I won't be able to make it", "I cannot attend"])("%s: queda a la vista, sin marcar", (dice) => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", dice]))).toEqual({ van: ["Ana Paz"], aparte: ["noVa: Beto Luna"] });
  });
  it("quien después saluda, o escribe desde un número no agendado, tampoco va, y de su mensaje no sale ningún nombre", () => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", "no voy a poder"], ["Beto Luna", "suerte chicos!"]))).toEqual({ van: ["Ana Paz"], aparte: ["noVa: Beto Luna"] });
    expect(ventana(chat(["Ana Paz", "yo"], ["+591 700 12345", "no voy a poder"]))).toEqual({ van: ["Ana Paz"], aparte: ["telefono: +591 700 12345"] });
    // Si después dijo que sí, vale lo último: ante la duda, sigue marcado.
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", "no puedo"], ["Beto Luna", "yo sí"]))?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
  it.each(["no puedo esperar", "no sé", "no puedo ir, anoten a mi hermana", "yo voy, no puedo faltar", "paso a las 8", "no", "paso hoy", "no voy solo", "yo no sabía", "I can't wait", "no puedo ir a pagar hoy", "gracias"])("%s: ante la duda, sigue marcado", (dice) => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", dice]))?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
  it.each([
    "No llego, yo participo", "no puedo ir. Yo juego!", "no puedo ir pero yo participo", "No llego\nyo participo", "No alcanzo a llegar, igual participo", "no voy a poder ir, entro igual", "No, voy", "No, yo participo", "No gracias, voy", "no puedo ir yo participo",
    "can't make it, count me in", "Can't come today, I'm in", "I can't go. I play!", "won't be able to come, count me in!", "não posso ir, eu participo", "não consigo ir hoje, eu vou participar",
  ])("%s: no puede estar pero entra, y sigue marcado", (dice) => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", dice]))).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: [] });
  });
  it("a quien nombra el que no puede se lo ve igual, sin marcar", () => {
    for (const [dice, quien] of [["no puedo ir, anoten a Wayra Condori", "Wayra Condori"], ["no puedo ir, va Carla", "Carla"], ["No llego\nDani Flores", "Dani Flores"]] as const) expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", dice]))?.aparte.join(), dice).toContain(quien);
  });
  it.each(["No, no puedo", "No puedo, no voy a ir", "no voy, no participo", "I'm not going, can't make it", "hoy no, no llego", "Hoy no puedo... gracias!", "count me out, can't go"])("%s: dos veces que no sigue siendo que no", (dice) => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", dice]))).toEqual({ van: ["Ana Paz"], aparte: ["noVa: Beto Luna"] });
  });
  it("si después dijo otra cosa entra, y si nadie va no se saca a ninguno", () => {
    expect(ventana(chat(["Ana Paz", "yo"], ["Beto Luna", "no puedo"], ["Beto Luna", "ahora sí, yo"]))?.van).toEqual(["Ana Paz", "Beto Luna"]);
    expect(ventana(chat(["Ana Paz", "no puedo"], ["Beto Luna", "no voy"]))?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
});

describe("lo que rodea a los nombres al copiarlos de otro lado", () => {
  it("el lugar y la fecha que van encima de Participantes: quedan a la vista, sin marcar", () => {
    expect(ventana("Hola a todos!\nFeria Navidad\nSábado 20 de diciembre\nPlaza Central\nParticipantes:\nAna Paz\nBeto Luna\nCarla")).toEqual({
      van: ["Ana Paz", "Beto Luna", "Carla"], aparte: ["frase: Hola a todos!", "mensaje: Feria Navidad", "mensaje: Sábado 20 de diciembre", "mensaje: Plaza Central", "frase: Participantes:"],
    });
    // Si encima solo hay nombres, o hay alguien conocido, pueden ser más gente.
    expect(ventana("Wayra\nInti\nParticipantes:\nAna Paz\nBeto Luna")?.van).toEqual(["Wayra", "Inti", "Ana Paz", "Beto Luna"]);
    expect(ventana("Hola a todos\nDani Soria\nInti\nParticipantes:\nAna Paz\nBeto Luna")?.van).toEqual(["Dani Soria", "Inti", "Ana Paz", "Beto Luna"]);
  });

  it("de una página de invitados, Va y Anfitrión dicen cómo está cada uno si otro renglón ya lo dice", () => {
    expect(ventana("Nora Vega\nAnfitrión\nAna Paz\nVa\nBeto Luna\nNo va\nCarla Soto\nQuizás\nDani Rojas\nVa")).toEqual({ van: ["Nora Vega", "Ana Paz", "Carla Soto", "Dani Rojas"], aparte: ["frase: Anfitrión", "frase: Va", "noVa: Beto Luna", "frase: No va", "frase: Quizás"] });
    expect(ventana("Nora Vega\nHost\nAna Paz\nGoing\nBeto Luna\nNot going")?.van).toEqual(["Nora Vega", "Ana Paz"]);
    // Solos pueden ser un apodo.
    expect(leerLista("Ana Paz\nVa\nBeto Luna\nAnfitrión\nCarla").tabla).toBeNull();
  });

  it("los rótulos de una videollamada, también con cuántos son", () => {
    expect(ventana("En esta reunión (3)\nAna Paz\nOrganizador\nBeto Luna\nCarla")).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: ["frase: En esta reunión (3)", "frase: Organizador"] });
    expect(ventana("People\nInvite someone\nIn this meeting (2)\nAna Paz\nOrganizer\nBeto Luna")?.van).toEqual(["Ana Paz", "Beto Luna"]);
    // Sin ningún otro rótulo puede ser un apodo.
    expect(leerLista("Ana Paz\nOrganizador\nBeto Luna").tabla).toBeNull();
  });

  it("a quién se mandó la lista, sin su dirección, no es uno más", () => {
    for (const para of ["Para: Equipo de Ventas", "To: Sales Team", "CC: Todos"]) expect(ventana(`${para}\nAna Paz\nBeto Luna\nCarla`), para).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: [`frase: ${para}`] });
    expect(ventana("Para: Nora Vega\nAna Paz\nBeto Luna")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["destinatario: Nora Vega"] });
  });

  it("el total al pie de una planilla, también con su número al lado", () => {
    for (const pie of ["Total: 2", "Total: 2 personas", "Total\t2"]) expect(ventana(`Nombre\tCurso\nAna Paz\t5A\nBeto Luna\t5B\n${pie}`)?.van, pie).toEqual(["Ana Paz", "Beto Luna"]);
    expect(ventana("Curso\tNombre\n5A\tAna Paz\n5B\tBeto Luna\nTotal: 2\t")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["frase: Total: 2"] });
  });

  it("la raya para firmar no es parte del nombre", () => {
    expect(renglones("Ana Paz ______\nBeto Luna _ _ _ _\nCarla ........")).toEqual(["Ana Paz", "Beto Luna", "Carla"]);
    for (const texto of ["ana___\nbeto_luna\nCarla", "Ana Paz Jr.\nBeto...\nCarla", "Ana Paz\t______\nBeto Luna\t______"]) expect(enRenglones(texto), texto).toBe(texto);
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
    for (const en of [0, 2, 4]) {
      const v = ventana([...lista.slice(0, en), "[24/12/2026 10:00] Nota: traer carnet", ...lista.slice(en)].join("\n"));
      expect([v?.van, v?.aparte.map((a) => a.split(": ")[1]).sort()], String(en)).toEqual([["Ana Paz", "Beto Luna", "Carla", "Dani"], ["Nota", "traer carnet"]]);
    }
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

describe("en un chat, a quien se nombra en minúscula o adentro de una frase se lo ve", () => {
  const apartes = (dice: string): string[] | undefined => ventana(`[10:21, 24/12/2026] Ana Paz: yo\n[10:22, 24/12/2026] Beto Luna: ${dice}\n[10:23, 24/12/2026] Carla Roca: yo`)?.aparte;
  it.each([
    "que vaya tambien wilson el de la tienda", "wilson tambien quiere participar con nosotros", "le digo a wayra que tambien juegue", "mi esposo tupac tambien quiere entrar al sorteo", "no se olviden de tupac",
    "falta tupac del grupo", "mi vecina quiere entrar se llama wayra", "wayra dice que lo anoten porfa", "que juegue julio el de la esquina", "anoten a mi mamá",
  ])("%s: queda la frase entera", (dice) => expect(apartes(dice)).toEqual([`mensaje: ${dice}`]));
  it("con otro que sí se sabe quién es, los dos", () => expect(apartes("Rosa va conmigo y tambien wilson el de la tienda")).toEqual(["mensaje: Rosa", "mensaje: Rosa va conmigo y tambien wilson el de la tienda"]));
  it.each(["yo", "Me anoto!", "jajaja", "cuándo es el sorteo?", "a qué hora empieza", "ya pagué", "Feliz navidad a todos", "anotame a mí porfa", "no puedo ir pero yo participo", "👍", "https://example.org/x"])("%s: no nombra a nadie", (dice) => {
    expect(apartes(dice)).toEqual([]);
  });
  it("en los demás renglones de un mensaje, y en uno que no dice de quién es, también", () => {
    expect(apartes("yo\ntambien va la wayra con su hermana")).toEqual(["mensaje: tambien va la wayra con su hermana"]);
    expect(ventana("[24/12/2026 10:00] Nota: ana lleva la torta\nAna Paz\nBeto Luna\nCarla Roca\nwilson el de la tienda tambien")).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla Roca"], aparte: ["mensaje: wilson el de la tienda tambien", "autor: Nota", "mensaje: ana lleva la torta"] });
  });
  it("sin su número en una lista numerada, adentro de un mensaje, se diga como se diga", () => {
    const lista = (...mas: string[]): string => ["[10:21, 24/12/2026] Ana Paz: Lista:", "1. Ana Paz", "2. Beto Luna", "3. Carla Roca", ...mas].join("\n");
    const sumados = ["y mi primo wayra del curso", "mi hermana tambien porfa", "wilson el de la tienda de abajo", "gracias, sumen a tupac", "Invitada: nina, la del 5to"];
    expect(ventana(lista(...sumados, "Muchas gracias a todos"))).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla Roca"], aparte: sumados.map((r) => `mensaje: ${r}`) });
    // Encima, el título no es de nadie, y lo que sigue a sus dos puntos puede serlo.
    for (const r of ["Invitada: wayra, la del 5to", "Invitada wayra", "sumen al sorteo a wilson"]) for (const n of [["1. ", "2. "], ["", ""]]) {
      expect(ventana(`[10:21, 24/12/2026] Eva Vega: ${n[0] ? "Lista del sorteo\n" : ""}${r}\n${n[0]}Ana Paz\n${n[1]}Beto Luna`)?.aparte, r).toEqual([`mensaje: ${r}`, "autor: Eva Vega"]);
    }
  });
});
