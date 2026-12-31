import { describe, expect, it } from "vitest";
import { leerLista } from "./lista-pegada";

/** Lo que rodea a los nombres no entra como alguien, y ningún nombre se pierde por estar al lado (#593): fichas, firmas, encabezados, listas numeradas y correos. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i, m]) => `${m}: ${nombre(i)}`) };
}
const directo = (texto: string): { texto: string; tabla: null } => ({ texto, tabla: null });
const TRES = ["Ana Paz", "Beto Luna", "Carla Roca"], LISTA = TRES.join("\n"), NUMERADA = TRES.map((n, i) => `${i + 1}. ${n}`).join("\n");

describe("una ficha por persona", () => {
  it.each(["Nombre", "Name", "Participante", "Nombre completo", "Invitado", "*Nombre", "Asistentes"])("«%s:» en cada renglón se le saca a todos", (rotulo) => {
    expect(leerLista(TRES.map((n) => `${rotulo}: ${n}`).join("\n"))).toEqual(directo(LISTA));
    // Con nombres que no se conocen, el primero se perdía entero.
    expect(leerLista(`${rotulo}: Wayra Condori\n${rotulo}: Inti Cusi`)).toEqual(directo("Wayra Condori\nInti Cusi"));
  });
  it("también con el número de cada uno, detrás del rótulo o delante", () => {
    for (const texto of ["Invitado 1: Ana Paz\nInvitado 2: Beto Luna", "1. Nombre: Ana Paz\n2. Nombre: Beto Luna"]) expect(leerLista(texto), texto).toEqual(directo("Ana Paz\nBeto Luna"));
  });
  it("un documento no es un teléfono", () => expect(ventana("Nombre: Ana Paz\nCI: 1234567\nNombre: Beto Luna\nCI: 7654321")?.aparte).toEqual(["frase: CI: 1234567", "frase: CI: 7654321"]));
  it("el teléfono, el correo y los demás datos quedan aparte", () => {
    expect(ventana("Nombre: Ana Paz\nCelular: 70012345\nNombre: Beto Luna\nCelular: 70012346")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["telefono: Celular: 70012345", "telefono: Celular: 70012346"] });
    expect(ventana("*Name:* Ana Paz\n*Email:* ana@example.org\n*Company:* Sol\n\n*Name:* Beto Luna\n*Email:* beto@example.org\n*Company:* Mar")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["correo: *Email:* ana@example.org", "frase: *Company:* Sol", "correo: *Email:* beto@example.org", "frase: *Company:* Mar"] });
  });
  it("el nombre y el apellido pedidos por separado son de una persona, en cualquier orden", () => {
    expect(leerLista("Nombre: Ana\nApellido: Paz\nNombre: Beto\nApellido: Luna")).toEqual(directo("Ana Paz\nBeto Luna"));
    expect(ventana("Apellidos: Paz\nNombres: Ana\nCurso: 5to B\nApellidos: Luna\nNombres: Beto\nCurso: 6to A")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["frase: Curso: 5to B", "frase: Curso: 6to A"] });
  });
  it("una sola vez es el título, y con varias personas en cada uno son partes de la lista", () => {
    expect(leerLista("Nombre: Ana Paz\nBeto Luna")).toEqual(directo("Ana Paz\nBeto Luna"));
    expect(leerLista("Participantes: Ana, Beto\nParticipantes: Carla, Dani")).toEqual(directo("Ana\nBeto\nCarla\nDani"));
    expect(leerLista("Nombre: Paz, Ana\nNombre: Luna, Beto").texto).toBe("Paz, Ana\nLuna, Beto");
  });
  it.each(["Empresa: Sol\nEmpresa: Mar\nEmpresa: Luna", "Turno: Ana Paz\nMesa: Beto Luna"])("%j: sin el nombre de nadie, sigue como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("un grupo donde cada uno escribe su nombre desde un número no agendado", () => {
  const grupo = (...dicen: string[]): ReturnType<typeof ventana> => ventana(["[24/12/2026 10:20] Nora Vega: pasen sus nombres", ...dicen.map((d, i) => `[24/12/2026 10:2${i}] +591 700 1234${i}: ${d}`)].join("\n"));
  it("entra el nombre, y no el teléfono", () => {
    expect(grupo("Ana Paz", "soy Beto Luna", "Hola! Wayra Condori porfa", "Nombre: Carla Roca", "ana maría")).toEqual({ van: ["Nora Vega", "Ana Paz", "Beto Luna", "Wayra Condori", "Carla Roca", "ana maría"], aparte: [] });
  });
  it("si antes solo saludó, también", () => expect(ventana("[24/12/2026 10:21] +591 700 12345: hola\n[24/12/2026 10:22] +591 700 12345: Ana Paz\n[24/12/2026 10:23] +591 700 12346: yo")).toEqual({ van: ["Ana Paz"], aparte: ["telefono: +591 700 12346"] }));
  it("dos números con el mismo nombre pueden ser dos personas", () => expect(grupo("Ana Paz", "Ana Paz")?.van).toEqual(["Nora Vega", "Ana Paz", "Ana Paz"]));
  it.each(["Muchas Gracias", "Cuanto cuesta", "Feliz Navidad", "yo", "Dani Flores y Eva Vega", "anoten a Rosa Luna", "Santa Cruz"])("«%s» no es el nombre de quien escribe: queda su teléfono aparte", (dice) => {
    const v = grupo(dice);
    expect(v?.van).toEqual(["Nora Vega"]);
    expect(v?.aparte[0]).toBe("telefono: +591 700 12340");
  });
  it("con la hora sola también es un chat", () => expect(ventana("10:21 - +591 700 12345: Ana Paz\n10:22 - +591 700 12346: Beto Luna")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: [] }));
  it("quien contesta «Listo» no se anotó", () => {
    expect(ventana(`[24/12/2026 10:21] Ana Paz: Wayra Condori\nInti Mamani\nBeto Ruiz\nCarla Roca\n[24/12/2026 10:22] Dani Flores: Listo`)).toEqual({ van: ["Wayra Condori", "Inti Mamani", "Beto Ruiz", "Carla Roca"], aparte: ["autor: Ana Paz", "autor: Dani Flores"] });
  });
});

describe("una lista numerada con una coma en lo que la rodea", () => {
  const COMO = [NUMERADA, NUMERADA.replaceAll(".", ")"), "1\ufe0f\u20e3 Ana Paz\n2\ufe0f\u20e3 Beto Luna\n3\ufe0f\u20e3 Carla Roca", `${NUMERADA}\n4.\n5.`];
  it.each([
    ["el saludo", ["Hola chicos, les paso la lista", "Sorteo de fin de año"], ["Premio: Licuadora", "El sorteo es en el Salón Los Andes"]],
    ["la fecha", ["Gran Bingo Solidario", "Sábado 24 de diciembre, 20:00", "Lugar: Cancha Los Tigres"], ["Traer carnet"]],
    ["las reglas", ["Bingo del curso 5to B"], ["Reglas: estar presente, ser puntual", "Se sortea a las 20:00"]],
    ["todos lados", ["Sorteo de Navidad, curso 5to B", "Sábado, 20:00"], ["Reglas: estar presente, ser puntual", "Si falta alguien, avisen"]],
  ])("en %s: entra la gente, y nada de lo que la rodea", (_, encima, debajo) => {
    for (const lista of COMO) {
      const texto = [...encima, lista, ...debajo].join("\n"), v = ventana(texto);
      expect(v?.van, texto).toEqual(TRES);
      expect(v?.aparte.map((x) => x.slice(x.indexOf(":") + 2)), texto).toEqual([...encima, ...debajo]);
    }
  });
  it("quien está arriba o abajo de la lista sigue adentro", () => expect(ventana(`Nora Vega\nBuenas, va la lista\n${NUMERADA}\nDani Flores`)).toEqual({ van: ["Nora Vega", ...TRES, "Dani Flores"], aparte: ["mensaje: Buenas, va la lista"] }));
  it("con la coma en cada nombre tampoco entra el título", () => {
    expect(ventana("Bingo Solidario\n1. Ana Paz, 70012345\n2. Beto Luna, 70012346\n3. Carla Roca, 70012347\nTraer carnet")).toEqual({ van: TRES, aparte: ["mensaje: Bingo Solidario", "mensaje: Traer carnet"] });
    expect(ventana("Bingo Solidario\n1. Paz, Ana\n2. Luna, Beto\n3. Roca, Carla")).toEqual({ van: ["Paz, Ana", "Luna, Beto", "Roca, Carla"], aparte: ["mensaje: Bingo Solidario"] });
  });
  it("con los nombres en la segunda columna sigue la planilla, para poder elegirla", () => expect(ventana("Bingo Solidario\n1. Azul, Ana Paz\n2. Blanco, Beto Luna\n3. Rojo, Carla Roca")).toBeNull());
  it("sin nada alrededor entra igual que siempre", () => {
    expect(leerLista("1. Ana Paz, 70012345\n2. Beto Luna, 70012346\n3. Carla Roca, 70012347").tabla).toBeNull();
    expect(leerLista("1. Paz, Ana\n2. Luna, Beto\n3. Roca, Carla")).toEqual(directo("Paz, Ana\nLuna, Beto\nRoca, Carla"));
  });
});

describe("la firma sin coma", () => {
  it.each(["Thanks!", "Saludos", "Muchas gracias.", "Gracias", "Un abrazo", "Best regards"])("«%s», con quien la mandó y su cargo, queda aparte", (cierre) => {
    for (const debajo of [["Nora Vega"], ["Nora Vega", "Gerente de ventas"], ["Nora", "Ventas", "70012345"], ["Nora Vega", "Sent from my iPhone"]]) {
      expect(ventana([LISTA, cierre, ...debajo].join("\n")), debajo.join()).toEqual({ van: TRES, aparte: [`frase: ${cierre}`, ...debajo.map((r) => `mensaje: ${r}`)] });
    }
  });
  it.each(["Ana\nBeto\nGracias\nCarla\nDani", "Ana\nBeto\nSaludos\nCarla\nDani\nEva\nFito", "Gracias\nAna\nBeto"])("%j: en el medio puede ser un apodo", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("los encabezados copiados con la tabla", () => {
  it.each([["Guest list\nName\nStatus", 3], ["Name\nStatus", 2], ["Invitados\nNombre\nCorreo\nEstado", 4], ["Sorteo de la feria\nNombre", 2]])("%j no entra al sorteo", (arriba, cuantos) => {
    const v = ventana(`${arriba}\n${LISTA}`);
    expect(v?.van).toEqual(TRES);
    expect(v?.aparte).toHaveLength(cuantos);
  });
  it("el nombre de un evento encima queda a la vista", () => expect(ventana(`Feria de Navidad\nName\nStatus\n${LISTA}`)).toEqual({ van: ["Feria de Navidad", ...TRES], aparte: ["frase: Name", "frase: Status"] }));
  it.each(["Ana Paz\nInvitado\nBeto Luna\nInvitado", "Nombre\nInvitado\nAna\nBeto"])("%j: «Invitado» puede ser quien viene con alguien", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("la lista numerada para anotarse", () => {
  it("el título, las reglas y el pie quedan aparte, y los números se van", () => {
    expect(ventana(`Canasta navideña 🎁\nPara anotarse agregar su nombre\n${NUMERADA}\n4.\nSe sortea el viernes 26 a las 20:00`)).toEqual({ van: TRES, aparte: ["mensaje: Canasta navideña", "mensaje: Para anotarse agregar su nombre", "mensaje: Se sortea el viernes 26 a las 20:00"] });
    expect(ventana(`Canasta\nRegla uno: sin repetir\nRegla dos: pagar antes\n${NUMERADA}\nSe sortea el viernes\nCierra a las ocho`)?.van).toEqual(TRES);
    expect(ventana("Sorteo Oruro\n1. Wayra\n2. Inti\n3. Tupac\nSe sortea el viernes")).toEqual({ van: ["Wayra", "Inti", "Tupac"], aparte: ["frase: Sorteo Oruro", "mensaje: Se sortea el viernes"] });
  });
  it("con números de dibujo también", () => expect(ventana("Lista\n1️⃣ Ana Paz\n2️⃣ Beto Luna\n3️⃣ Carla Roca\nSe sortea el viernes")?.van).toEqual(TRES));
  it("quien se sumó sin su número sigue marcado, se conozca o no su nombre", () => {
    expect(ventana(`Canasta\n${NUMERADA}\nDani Flores\nWayra Condori\nXiomy`)).toEqual({ van: [...TRES, "Dani Flores", "Wayra Condori", "Xiomy"], aparte: ["mensaje: Canasta"] });
    // Debajo del último, corto y sin nada que diga otra cosa. Lo que está encima del 1, una frase, una fecha y un aviso siguen aparte.
    expect(ventana(`Canasta\n${NUMERADA}\n4. Dani\nXiomy\nla wayra\nGabi 5to\nDomingo\n20 de diciembre\nTraer carnet\nLos que faltan pagan mañana\nGracias`)).toEqual({
      van: [...TRES, "Dani", "Xiomy", "la wayra", "Gabi 5to", "Domingo"], aparte: ["mensaje: Canasta", "mensaje: 20 de diciembre", "mensaje: Traer carnet", "mensaje: Los que faltan pagan mañana", "frase: Gracias"],
    });
  });
  it.each(["1. Licuadora\n2. Plancha\n3. Tele\nWayra\nInti", "1. Ana Paz\n2. Beto Luna\n3. Carla Roca\nWayra\nInti\nTupac\nNina"])("%j: si no se sabe cuáles son las personas, nadie se aparta", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
  it("lo numerado puede ser el orden del día", () => expect(ventana("Orden del día\n1. Lectura del acta\n2. Informe económico\n3. Varios\nAsistentes:\nAna Paz\nBeto Luna\nInti Cusi")?.van).toEqual(expect.arrayContaining(["Ana Paz", "Beto Luna", "Inti Cusi"])));
  it("con el teléfono detrás de una coma, el número no queda en el nombre", () => expect(leerLista("Sorteo\n1. Ana Paz, 70012345\n2. Beto Luna, 70012346\n3. Carla Roca, 70012347").texto).toBe("Sorteo\nAna Paz, 70012345\nBeto Luna, 70012346\nCarla Roca, 70012347"));
});

describe("un correo con su lista en el cuerpo", () => {
  const sobre = "De: Nora Vega <nora@example.org>\nPara: Luis Soto <luis@example.org>, Ana Paz <ana@example.org>\nCc: Eva Vega <eva@example.org>\nAsunto: la lista";
  it("a quienes se mandó quedan aparte, y quien también está en la lista entra", () => {
    const fuera = ["frase: De: Nora Vega", "destinatario: Luis Soto", "destinatario: Ana Paz", "destinatario: Eva Vega", "frase: Asunto: la lista"];
    expect(ventana(`${sobre}\n${LISTA}`)).toEqual({ van: TRES, aparte: fuera });
    expect(ventana(`${sobre}\n${NUMERADA}\nSaludos\nNora Vega`)).toEqual({ van: TRES, aparte: [...fuera, "frase: Saludos", "mensaje: Nora Vega"] });
  });
  it("sin otra lista, son ellos", () => {
    expect(ventana(sobre)?.van).toEqual(["Luis Soto", "Ana Paz", "Eva Vega"]);
    expect(ventana(`${sobre}\nLes paso los datos.\nSaludos,\nNora Vega\nVentas`)?.van).toEqual(expect.arrayContaining(["Luis Soto", "Ana Paz", "Eva Vega"]));
  });
});

describe("lo que se copia con la gente", () => {
  it.each(["Agregar personas", "Add people", "Add others"])("el botón «%s» de una videollamada", (boton) => expect(ventana(`${boton}\n${LISTA}`)).toEqual({ van: TRES, aparte: [`frase: ${boton}`] }));
  it("la hoja firmada que se pasó de una foto a texto", () => {
    expect(ventana("LISTA DE ASISTENCIA\nAna Paz\n______\nBeto Luna\n______\nCarla Roca\nFIRMA\nPágina 1 de 2")).toEqual({ van: TRES, aparte: ["frase: LISTA DE ASISTENCIA", "frase: ______", "frase: FIRMA", "frase: Página 1 de 2"] });
    expect(ventana(`${LISTA}\nPage 1 of 2`)).toEqual({ van: TRES, aparte: ["frase: Page 1 of 2"] });
  });
  it.each(["Ana\nFirma\nBeto", "Ana\n🔥\nBeto\nCarla", "Ana\n-\nBeto"])("%j sigue como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("la frase que presenta la lista", () => {
  it.each(["Van estos", "Van estos:", "anoten a", "anoten a:", "pongan a estos", "estos son los que van", "Van los siguientes:", "these are in"])("«%s» no es alguien, con saludo y sin él", (frase) => {
    expect(ventana(`${frase}\n${LISTA}`)).toEqual({ van: TRES, aparte: [`frase: ${frase}`] });
    expect(ventana(`Buenas tardes\n${frase}\n${LISTA}`)).toEqual({ van: TRES, aparte: ["frase: Buenas tardes", `frase: ${frase}`] });
  });
  it.each(["mi mamá\nmi papá\nmi hermano\nAna", "Van Gogh\nAna\nBeto", "Van\nAna\nBeto", "Ana\nVan estos\nBeto"])("%j sigue como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

it("un texto enorme con fichas, números, rayas o teléfonos se lee en un momento", () => {
  const cada = (forma: (i: number) => string, n = 5000): string => Array.from({ length: n }, (_, i) => forma(i)).join("\n");
  const cosas = [
    cada(() => "Nombre: Ana Paz\nCelular: 70012345"), cada(() => "1. Ana"), `Sorteo\n${cada((i) => `${i + 1}. Ana ${i}`)}\n${cada(() => "viernes")}`, `Hola todos ${"a".repeat(40000)}, b, c`, `Hola todos ${"chicos.".repeat(5000)}a, b, c`, `${"_".repeat(50000)}\nAna\nBeto`,
    cada((i) => `[24/12/2026 10:21] +591 7${1000000 + i}: Ana Paz`), `Para: ${cada((i) => `Ana ${i} <u${i}@example.org>`).replaceAll("\n", ", ")}\n${cada(() => "Ana Paz\nBeto Luna")}`,
  ];
  const desde = performance.now();
  for (const c of cosas) leerLista(c);
  expect(performance.now() - desde).toBeLessThan(10_000);
});
