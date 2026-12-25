import { describe, expect, it } from "vitest";
import { parseTable } from "./csv";
import { cadaCelda, enPartes, enRenglones, leerLista, noEsNombre, personaPorColumna, puedenSerVarias, separarPersonas, sonVarios } from "./lista-pegada";

/** Quiénes entran marcados y qué queda aparte, con su porqué. Null si no hace falta mostrar nada antes. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return {
    van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre),
    aparte: [...(tabla.aparte ?? [])].map(([i, motivo]) => `${motivo}: ${nombre(i)}`),
  };
}

describe("los nombres en un renglón son personas y entran directo", () => {
  it.each([
    ["Ana, Beto, Carla, Dani, Eva", ["Ana", "Beto", "Carla", "Dani", "Eva"]],
    ["Ana,Beto,Carla", ["Ana", "Beto", "Carla"]],
    ["Ana Paz; Beto Luna; Carla Roca", ["Ana Paz", "Beto Luna", "Carla Roca"]],
    ["Ana Paz\tBeto Luna\tCarla Roca", ["Ana Paz", "Beto Luna", "Carla Roca"]],
    ["Ana | Beto | Carla", ["Ana", "Beto", "Carla"]],
    ["Ana/Beto/Carla", ["Ana", "Beto", "Carla"]],
    ["Ana Paz / Beto Luna / Carla", ["Ana Paz", "Beto Luna", "Carla"]],
    ["Ana - Beto - Carla", ["Ana", "Beto", "Carla"]],
    ["Ana Paz – Beto Luna — Carla", ["Ana Paz", "Beto Luna", "Carla"]],
    ["Ana Paz-Beto Luna-Carla Roca", ["Ana Paz", "Beto Luna", "Carla Roca"]],
    ["Ana • Beto • Carla", ["Ana", "Beto", "Carla"]],
    ["Ana, Beto y Carla", ["Ana", "Beto", "Carla"]],
    ["Ana, Beto, and Carla", ["Ana", "Beto", "Carla"]],
    ["Ana Paz, Beto Luna, Carla Roca y Dani Flores", ["Ana Paz", "Beto Luna", "Carla Roca", "Dani Flores"]],
    ["Ana, Beto, José Ortega y Gasset", ["Ana", "Beto", "José Ortega y Gasset"]],
    ["Participantes: Ana, Beto, Carla", ["Ana", "Beto", "Carla"]],
    ["Lista del sorteo: Ana, Beto, Carla", ["Ana", "Beto", "Carla"]],
    ["Mesa 1, Mesa 2, Mesa 3", ["Mesa 1", "Mesa 2", "Mesa 3"]],
    ["1, 2, 3, 4", ["1", "2", "3", "4"]],
    ["Ana Paz <ana@example.org>, Beto Luna <beto@example.org>", ["Ana Paz", "Beto Luna"]],
    ["Ana, Beto; Carla", ["Ana", "Beto", "Carla"]],
    ["王小明、李娜、张伟", ["王小明", "李娜", "张伟"]],
    ["محمد علي، فاطمة حسن، يوسف", ["محمد علي", "فاطمة حسن", "يوسف"]],
    ["Mamani, Juan; Quispe, Ana", ["Mamani, Juan", "Quispe, Ana"]],
    // Lo que va entre paréntesis, y lo que cierra un nombre, no es otra persona.
    ["Ana (5to, 5B), Beto, Carla", ["Ana (5to, 5B)", "Beto", "Carla"]],
    ["Ana Paz, Beto Luna, Jr., Carla", ["Ana Paz", "Beto Luna Jr.", "Carla"]],
    ["Fiesta del barrio: Ana, Beto, Carla Roca.", ["Ana", "Beto", "Carla Roca"]],
    ["Para: Ana Paz <ana@example.org>, Beto <beto@example.org>, Carla <carla@example.org>", ["Ana Paz", "Beto", "Carla"]],
    ["  Ana ,  Beto ,, Carla , ", ["Ana", "Beto", "Carla"]],
    // El dato que acompaña a cada uno queda detrás de su coma, que la lista no toma.
    ["Ana, 3, Beto, 2", ["Ana, 3", "Beto, 2"]],
    ["Ana, ana@example.org, Beto, beto@example.org", ["Ana, ana@example.org", "Beto, beto@example.org"]],
  ])("%s", (texto, nombres) => {
    expect(enRenglones(texto).split("\n")).toEqual(nombres);
    if (nombres.length > 1) expect(leerLista(texto)).toEqual({ texto: nombres.join("\n"), tabla: null });
  });

  it.each([
    "Mamani, Juan", "Ana, Beto", "Rojas, Mateo, Jr.", "Rojas, Mateo, 70012345", "Ana Paz, Contadora, La Paz", "Ana Paz, Equipo Rojo, Capitana", "Ana, Beto y todos los que quieran, gracias",
    "Ana Paz / Beto Luna", "Ana Paz; Beto Luna", "Mamani; Juan",
    "Mamani Quispe, Juan", "Ana Paz, 70012345", "Ana Paz, ana@example.org, 70012345", "Ana, 3", "Ana-María Paz", "Jean-Pierre", "Ana Paz - Ventas", "24/12/2026", "Ana (she/her)", "Ana Quispe",
    "Nombre,Correo,Ciudad", '"Rojas, Ana",ana@example.org', "", "Santiago Ramón y Cajal",
  ])("«%s» queda como está", (texto) => expect(enRenglones(texto)).toBe(texto));

  it("con más de un renglón, cada renglón es una persona: no se parte nada solo", () => {
    for (const texto of ["Ana, Beto, Carla\nDani, Eva", "Ana, Beto, Carla,\nDani, Eva, Fito", "Ana, Beto, Carla\nDani, Eva, Fito", "Mesa 1, Mesa 2, Mesa 3\nMesa 4, Mesa 5", "Ana,\nBeto,\nCarla", "Ana, Beto, Carla\nDani - mamá de Eva"]) {
      expect(leerLista(texto)).toEqual({ texto, tabla: null });
    }
  });

  it("el título encima del renglón no es una persona, y uno que no es un título no se pierde", () => {
    expect(enRenglones("Participantes del sorteo\n\nAna, Beto, Carla y Dani").split("\n")).toEqual(["Ana", "Beto", "Carla", "Dani"]);
    expect(enRenglones("Los anotados son:\nAna, Beto, Carla").split("\n")).toEqual(["Ana", "Beto", "Carla"]);
    expect(enRenglones("Fito Soria\nAna, Beto, Carla")).toBe("Fito Soria\nAna, Beto, Carla");
  });

  it("un saludo con coma encima del renglón tampoco es una fila", () => {
    for (const saludo of ["Buenas, les paso la lista", "Hola a todos, acá va la lista:", "Hola gente, estos son los que quieren participar", "Hi all, here is the list", "¡Hola!"]) {
      expect(leerLista(`${saludo}\nAna, Beto, Carla, Dani`), saludo).toEqual({ texto: "Ana\nBeto\nCarla\nDani", tabla: null });
    }
    expect(enRenglones("Hola a todos, acá va la lista: Ana, Beto, Carla").split("\n")).toEqual(["Ana", "Beto", "Carla"]);
    for (const texto of ["Nombre,Participante,Curso\nAna,Beto,Carla", "Ana, Beto, Carla\nDani, Eva, Fito"]) expect(enRenglones(texto)).toBe(texto);
  });

  it("una fila copiada de una planilla, o dos apellidos y un nombre, puede ser una sola persona: no se parte sola", () => {
    for (const texto of ["Juan\tMamani\tQuispe", "Ana\tBeto\tCarla", "Juan Carlos\tMamani\tQuispe", "Mamani, Quispe, Juan", "Mamani; Quispe; Rojas; Juan"]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
    expect(personaPorColumna(parseTable("Juan\tMamani\tQuispe") as NonNullable<ReturnType<typeof parseTable>>)).toBe(true);
    expect(separarPersonas("Wara, Inti, Ana").split("\n")).toEqual(["Wara", "Inti", "Ana"]);
  });

  it("no se ofrece separar cuando algún renglón se lee como apellido y nombre", () => {
    const pueden = (...rs: string[]): boolean => puedenSerVarias(rs, rs.join("\n"));
    expect([pueden("Dani, Eva"), pueden("Ana Paz, Beto Luna"), pueden("Dani, Eva", "Ana, Beto")]).toEqual([true, true, true]);
    expect([pueden("Mamani Quispe, Juan"), pueden("Rojas, Ana"), pueden("Mamani Quispe, Wayra"), pueden("Dani, Eva", "Rojas, Ana"), pueden("Condori, Wayra", "Condori, Inti"), pueden()]).toEqual([false, false, false, false, false, false]);
  });

  it("el correo que copia un programa de correo no queda en el nombre, tampoco con uno por renglón", () => {
    expect(enRenglones("Ana Paz <ana@example.org>\nBeto Luna <beto@example.org>,\n<carla@example.org>")).toBe("Ana Paz\nBeto Luna,\n<carla@example.org>");
    expect(enRenglones("Paz, Ana <ana@example.org>")).toBe("Paz, Ana");
    expect(enRenglones("Ana <3\nBeto <b>")).toBe("Ana <3\nBeto <b>");
  });

  it("con un toque se parten los renglones con comas, y los demás quedan igual", () => {
    expect(separarPersonas("Ana, Beto, Carla\nDani, Eva\nFito\nGabi, 3\n").split("\n")).toEqual(["Ana", "Beto", "Carla", "Dani", "Eva", "Fito", "Gabi, 3", ""]);
    expect(separarPersonas("Ana Paz, Equipo Rojo, Capitana").split("\n")).toEqual(["Ana Paz", "Equipo Rojo", "Capitana"]);
    expect(separarPersonas("Ana, Beto")).toBe("Ana\nBeto");
    expect(separarPersonas("Ana; Beto; Carla")).toBe("Ana\nBeto\nCarla");
    expect(separarPersonas("Mamani, Juan\nAna, Beto, Carla", (r) => r === "Mamani, Juan")).toBe("Mamani, Juan\nAna\nBeto\nCarla");
  });

  it("la ventana pregunta si hay una persona en cada columna solo si todas se leen como nombres, y se puede volver", () => {
    const de = (texto: string) => parseTable(texto) as NonNullable<ReturnType<typeof parseTable>>;
    expect(["Ana,Beto,Carla\nDani,Eva,Fito", "Ana Paz; Beto Luna", "Ana,Beto,Carla\nDani,,Fito"].map((x) => personaPorColumna(de(x)))).toEqual([true, true, true]);
    expect(["Ana Paz,Ventas,La Paz\nBeto,Sistemas,Oruro", "Ana Paz; 70012345", "Nombre,Apellido,Curso\nAna,Paz,Quinto"].map((x) => personaPorColumna(de(x)))).toEqual([false, false, false]);
    const tabla = de("Ana,Beto,Carla\nDani,,Fito"), celdas = cadaCelda(tabla);
    expect(celdas.rows.flat()).toEqual(["Ana", "Beto", "Carla", "Dani", "Fito"]);
    expect(celdas.columnas).toBe(tabla);
    expect([...(cadaCelda(de("Ver más\nAna,Beto,Carla\nDani,Eva,Fito")).aparte ?? [])]).toEqual([[0, "frase"]]);
  });

  it("una tabla, y el apellido con su nombre por renglón, no se tocan", () => {
    for (const texto of [
      "Ana Paz,Ventas,La Paz\nBeto Luna,Sistemas,Oruro",
      "Ana Paz, Ventas, La Paz\nBeto Luna, Oruro",
      "Ana Paz, Contadora, La Paz\nBeto Luna, Ingeniero, El Alto",
      "Nombre,Apellido,Correo\nAna,Paz\nBeto,Luna,beto@example.org",
      "Mamani Quispe, Juan\nMamani Quispe, Rosa",
      "Nora Rojas\nMamani Quispe, Juan\nMamani Quispe, Rosa",
      "Ana Quispe, 3\nBeto Rojas, 1",
      "Ana Quispe, Entregado\nBeto Rojas, Listo\nCarla Flores",
      "Mamani,Quispe,Juan\nRojas,Paz,Ana",
      '"Rojas, Ana",a@example.org\n"Paz, Beto",b@example.org,x',
    ]) expect(leerLista(texto)).toEqual({ texto, tabla: null });
  });

  it("en el lugar de un nombre se separa igual, y la coma separa siempre", () => {
    expect(enPartes("Diego Flores, Nora  Paz, Ana Rojas, X")).toEqual(["Diego Flores", "Nora Paz", "Ana Rojas", "X"]);
    expect(enPartes("Mamani, Juan")).toEqual(["Mamani", "Juan"]);
    expect(enPartes("Ana; Beto; Carla")).toEqual(["Ana", "Beto", "Carla"]);
    expect(enPartes(" Ana  Paz ")).toEqual(["Ana Paz"]);
    expect(enPartes("Ana-María")).toEqual(["Ana-María"]);
    expect(enPartes("")).toEqual([]);
    expect([sonVarios("Ana Paz"), sonVarios("Ana, Beto, Carla"), sonVarios("Ana\nBeto"), sonVarios("[10:21, 24/12/2026] Ana Paz: yo")]).toEqual([false, true, true, true]);
  });
});

describe("un chat copiado: entra quien escribió, una vez y sin su mensaje", () => {
  const TRES = { van: ["Ana Paz", "Beto Luna", "Carla Roca"], aparte: [] };
  const chat = (sello: (hora: number) => string): string =>
    [["Ana Paz", "yo quiero"], ["Beto Luna", "yo también: anotame, porfa"], ["Ana Paz", "dale"], ["Carla Roca", "¿todavía se puede?\nsegunda línea del mensaje"]]
      .map(([quien, dice], i) => `${sello(i)}${quien}: ${dice}`).join("\n");
  /** Cada renglón de adentro de un mensaje que podría ser alguien queda a la vista. */
  const CON_LO_DE_ADENTRO = { ...TRES, aparte: ["mensaje: segunda línea del mensaje"] };

  it.each<[string, (i: number) => string]>([
    ["web, hora y fecha", (i) => `[10:2${i}, 24/12/2026] `],
    ["web en inglés", (i) => `[10:2${i} AM, 12/24/2026] `],
    ["web con a. m.", (i) => `[10:2${i} a. m., 24/12/2026] `],
    ["iPhone, español", (i) => `[24/12/26, 10:21:0${i}] `],
    ["iPhone, con marca invisible y a. m. con el espacio angosto", (i) => `\u200e[24/12/26, 10:21:0${i}\u202fa.\u00a0m.] `],
    ["iPhone, inglés", (i) => `[12/24/26, 10:21:0${i}\u202fAM] `],
    ["iPhone, portugués", (i) => `[24/12/2026 10:21:0${i}] `],
    ["Android, español", (i) => `24/12/2026, 10:2${i} - `],
    ["Android, español de 12 horas", (i) => `24/12/2026, 10:2${i} p. m. - `],
    ["Android, inglés", (i) => `12/24/26, 10:2${i} PM - `],
    ["Android, portugués", (i) => `24/12/2026 10:2${i} - `],
    ["Android, varios copiados", (i) => `[24/12, 10:2${i}] `],
    ["fecha con puntos", (i) => `24.12.26, 10:2${i} - `],
    ["fecha con el año primero", (i) => `2026-12-24, 10:2${i} – `],
    ["fecha con el mes en letras", (i) => `[24 de dic. de 2026, 10:2${i}] `],
    ["solo la hora", (i) => `10:2${i} - `],
  ])("%s", (_cual, sello) => {
    expect(ventana(chat(sello))).toEqual(CON_LO_DE_ADENTRO);
    expect(ventana(chat(sello).replaceAll("\n", "\r\n"))).toEqual(CON_LO_DE_ADENTRO);
  });

  it("los avisos del chat no son personas, en los tres idiomas", () => {
    const con = (avisos: string[]): string => [...avisos, "24/12/2026, 10:21 - Ana Paz: yo", "24/12/2026, 10:22 - Beto Luna: yo"].join("\n");
    const DOS = { van: ["Ana Paz", "Beto Luna"], aparte: [] };
    for (const aviso of [
      "Los mensajes y las llamadas están cifrados de extremo a extremo. Nadie fuera de este chat puede leerlos.", "Dani Flores creó el grupo \"Feria: 2026\"", "Dani Flores se unió usando el enlace de invitación de este grupo.",
      "Dani Flores cambió el asunto de \"Feria\" a \"Sorteo: fin de año\"", "Dani Flores añadió a Eva Vega", "Dani Flores salió del grupo", "+591 700 12345 se unió",
      "Messages and calls are end-to-end encrypted. No one outside of this chat can read them.", "Dani Flores created group \"Fair: 2026\"", "Dani Flores changed the subject to \"Draw: tonight\"", "Dani Flores joined using this group's invite link", "Dani Flores left",
      "As mensagens e ligações são protegidas com a criptografia de ponta a ponta.", "Dani Flores criou o grupo \"Feira: 2026\"", "Dani Flores entrou usando o link", "Dani Flores mudou o nome do grupo para \"Sorteio: hoje\"", "Dani Flores saiu",
    ]) expect(ventana(con([`24/12/2026, 10:20 - ${aviso}`])), aviso).toEqual(DOS);
    // El iPhone los pone a nombre del grupo o de la persona, con una marca que no se ve.
    expect(ventana("[24/12/26, 10:00:00] Feria del barrio: \u200eLos mensajes y las llamadas están cifrados de extremo a extremo.\n[24/12/26, 10:01:00] Dani Flores: \u200eDani Flores se unió usando el enlace.\n[24/12/26, 10:21:00] Ana Paz: yo\n[24/12/26, 10:22:00] Beto Luna: \u200eimagen omitida")).toEqual(DOS);
  });

  it("quien cuenta en su mensaje que alguien se unió o que cambió el lugar sigue siendo una persona", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: cambió el lugar, vengan\n[10:22, 24/12/2026] Beto Luna: mi hermano se unió")?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("un teléfono en lugar del nombre queda aparte, y quien no está agendado entra con el nombre que se puso", () => {
    expect(ventana("[10:21, 24/12/2026] +591 700-12345: yo\n[10:22, 24/12/2026] ~\u202fBeto Luna: yo\n[10:23, 24/12/2026] +1 (555) 010-0199: me\n[10:24, 24/12/2026] Ana 🌸: yo")).toEqual({ van: ["Beto Luna", "Ana 🌸"], aparte: ["telefono: +591 700-12345", "telefono: +1 (555) 010-0199"] });
    // Como lo copia el chat de la compu: con un guion que no corta y marcas de dirección que no se ven.
    expect(ventana("[10:21, 24/12/2026] \u202a+591 700\u201112345\u202c: yo")).toEqual({ van: [], aparte: ["telefono: +591 700\u201112345"] });
  });

  it("un solo mensaje también es un chat", () => expect(ventana("[10:21, 24/12/2026] Ana Paz: yo quiero")).toEqual({ van: ["Ana Paz"], aparte: [] }));

  it("si la lista viene adentro de un mensaje, la lista es esa, y quien solo escribió queda aparte", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: Hola a todos\nles paso la lista\n1. Beto Luna\n2. Carla Roca ✅\n3. \n\nsi falta alguien me avisan\n[10:22, 24/12/2026] Dani Flores: gracias")).toEqual({ van: ["Beto Luna", "Carla Roca ✅"], aparte: ["autor: Ana Paz", "autor: Dani Flores"] });
    expect(ventana("24/12/2026, 10:21 - Ana Paz: Lista:\n- Beto Luna\n- Carla Roca")?.van).toEqual(["Beto Luna", "Carla Roca"]);
    expect(ventana("24/12/2026, 10:21 - Ana Paz: Participantes:\nBeto Luna\nCarla Roca\nDani")?.van).toEqual(["Beto Luna", "Carla Roca", "Dani"]);
    expect(ventana("24/12/2026, 10:21 - Ana Paz: Beto Luna\nCarla Roca\nDani Flores")?.van).toEqual(["Beto Luna", "Carla Roca", "Dani Flores"]);
    expect(ventana("24/12/2026, 10:21 - Ana Paz: Lista: Beto, Carla y Dani")?.van).toEqual(["Beto", "Carla", "Dani"]);
  });

  it("una lista de premios, de reglas o de lo que hay que llevar no es la de las personas", () => {
    for (const titulo of ["Premios del sorteo:", "Reglas", "Cosas para llevar:", "Lista de premios:"]) {
      expect(ventana(`[10:21, 24/12/2026] Ana Paz: ${titulo}\n1. Licuadora\n2. Plancha\n[10:22, 24/12/2026] Beto Luna: yo quiero`), titulo).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["otraLista: Licuadora", "otraLista: Plancha"] });
    }
    // Sin título tampoco, si escribió más de uno y ninguno está en ella.
    expect(ventana("[10:21, 24/12/2026] Ana Paz: Para el sábado\n- Gaseosas\n- Hielo\n[10:22, 24/12/2026] Beto Luna: yo")?.van).toEqual(["Ana Paz", "Beto Luna"]);
    // Con quien escribió adentro, es la de las personas.
    expect(ventana("[10:21, 24/12/2026] Ana Paz: Para el sábado\n1. Ana\n2. Carla\n[10:22, 24/12/2026] Beto Luna: yo")?.van).toEqual(["Ana", "Carla"]);
  });

  it("el título dice si es de personas, y si no alcanza lo dicen sus renglones", () => {
    const chat = (titulo: string, cosas: string[], mas = "\n[10:22, 24/12/2026] Beto Luna: yo\n[10:23, 24/12/2026] Carla Roca: yo"): ReturnType<typeof ventana> => ventana(`[10:21, 24/12/2026] Eva Vega: ${titulo}\n${cosas.map((c, i) => `${i + 1}. ${c}`).join("\n")}${mas}`);
    const COSAS = ["Seguir la página", "Licuadora", "Plancha"], GENTE = ["Dani Flores", "Fito Soria", "Gabi"];
    for (const titulo of ["Bases del sorteo:", "Cómo participar:", "En el sorteo de hoy:", "Premios para los participantes:", "Requisitos de inscripción:"]) expect(chat(titulo, COSAS)?.van, titulo).toEqual(["Eva Vega", "Beto Luna", "Carla Roca"]);
    for (const titulo of ["Lista de compradores:", "Participantes por el premio:", "Programadores inscritos:", "Anotados para el sorteo de premios:", "En el sorteo de hoy:", "Lista:"]) expect(chat(titulo, GENTE)?.van, titulo).toEqual(GENTE);
    // Con un solo mensaje también: lo que hay que llevar no entra al sorteo, y quien lo escribió no queda afuera.
    expect(chat("Para mañana:", ["Refrescos", "Platos", "Vasos"], "")).toEqual({ van: ["Eva Vega"], aparte: ["otraLista: Refrescos", "otraLista: Platos", "otraLista: Vasos"] });
    // Un título de personas alcanza, con nombres de cualquier lado.
    expect(chat("Inscritos:", ["Wayra", "Los Tigres", "Mesa 4"])?.van).toEqual(["Wayra", "Los Tigres", "Mesa 4"]);
  });

  it("el chat guardado de una videollamada también, con el mensaje al lado o debajo", () => {
    expect(ventana("10:21:33 From Ana Paz to Everyone: yo\n10:22:10 From Beto Luna to Everyone:\n\tpresente\n10:23:00 From Ana Paz to Everyone: gracias")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: [] });
    expect(ventana("10:21:33 De Ana Paz a Todos: yo\n10:22:10\t De  Beto Luna  para  Todos: yo")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: [] });
  });

  it("un mensaje de varios renglones que no es una lista no lo parece", () => {
    expect(ventana("[10:21, 24/12/2026] Ana Paz: hola\nyo quiero\ngracias\n[10:22, 24/12/2026] Beto Luna: Hola\nYo\nGracias")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: [] });
  });

  it("la lista que cada uno copia y agranda vale por la última, y quien estaba en otra y se perdió queda a la vista", () => {
    const l = (hora: number, quien: string, nombres: string[]): string => `[10:2${hora}, 24/12/2026] ${quien}: Sorteo\n${nombres.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
    expect(ventana([l(1, "Ana", ["Ana", "Beto"]), l(2, "Carla", ["Ana", "Beto", "Carla"]), l(3, "Dani", ["Ana", "Beto", "Dani"])].join("\n"))).toEqual({ van: ["Ana", "Beto", "Dani"], aparte: ["otraLista: Carla"] });
    expect(ventana([l(1, "Ana", ["Ana", "Beto"]), l(2, "Ana", ["Carla", "Dani"])].join("\n"))).toEqual({ van: ["Ana", "Beto", "Carla", "Dani"], aparte: [] });
  });

  it("lo que viene antes del primer mensaje no se pierde", () => {
    expect(ventana("y yo también\n[10:21, 24/12/2026] Ana Paz: yo")).toEqual({ van: ["Ana Paz"], aparte: ["frase: y yo también"] });
  });

  it("una hora en un renglón de la lista, o un horario, no la vuelven un chat", () => {
    for (const texto of [
      "Ana Paz\nBeto Luna\n10:30 - Turno: Carla Roca\nDani\nEva", "10:30 - Turno: Carla Roca\nAna Paz\nBeto Luna", "[10:30] Turno: Carla Roca\nAna Paz\nBeto Luna", "Ana Paz\nBeto Luna\n24/12/2026 10:30 - Entrega: en la plaza\nDani",
      "10:00 - Apertura: Ana Paz\n11:00 - Taller: Beto Luna\n12:00 - Cierre: Carla Roca", "10:00 - Taller: Ana Paz\n11:00 - Taller: Beto Luna\n12:00 - Cierre: Carla Roca",
    ]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
    // Adentro de un mensaje con su fecha, tampoco es otro mensaje.
    expect(ventana("[10:21, 24/12/2026] Ana Paz: esto es hoy\n10:30 - Turno: Carla Roca\n[10:22, 24/12/2026] Beto Luna: yo")?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("nadie que esté adentro de un mensaje, o arriba del primero, se pierde callado", () => {
    expect(ventana("24/12/2026, 19:00 - Sorteo: feria del barrio\nAna Paz\nBeto Luna\nCarla Roca")?.van).toEqual(["Ana Paz", "Beto Luna", "Carla Roca"]);
    expect(ventana("[10:21, 24/12/2026] Ana Paz: se suman\nBeto\nCarla\n[10:22, 24/12/2026] Dani: dale")).toEqual({ van: ["Ana Paz", "Dani"], aparte: ["mensaje: Beto", "mensaje: Carla"] });
    expect(ventana("Beto Luna\nCarla Roca\nhttps://example.org/feria\n[10:21, 24/12/2026] Ana Paz: yo")).toEqual({ van: ["Beto Luna", "Carla Roca", "Ana Paz"], aparte: ["frase: https://example.org/feria"] });
    // Uno que no se lee como un nombre no esconde a los demás de la lista.
    expect(ventana("[10:21, 24/12/2026] Ana Paz: Participantes:\nBeto Luna\nCarla Roca\nDani\nEva\nMesa 4 del fondo\n[10:22, 24/12/2026] Fito: gracias")?.van).toEqual(["Beto Luna", "Carla Roca", "Dani", "Eva"]);
  });

  it("el chat de Telegram, con el nombre adelante de la fecha", () => {
    expect(ventana("Ana Paz, [24/12/2026 10:21]\nyo\n\nBeto Luna, [24.12.2026 10:22]\nme anoto\nAna Paz, [24/12/2026 10:23]\n")?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });

  it("una planilla con fecha y hora no es un chat, ni una agenda sin mensajes", () => {
    expect(ventana("Fecha,Nombre\n24/12/2026 10:21:33,Ana Paz\n24/12/2026 10:22:10,Beto Luna")).toBeNull();
    expect(ventana("[1:30] Ana Paz")).toBeNull();
  });
});

describe("el texto que no es una lista", () => {
  it("lo que no parece un nombre queda aparte, y los nombres, marcados", () => {
    expect(ventana("Inicio | Nosotros | Contacto\n\nBienvenidos a la feria del barrio\nEste sábado nos juntamos en la plaza para celebrar otro año. Habrá comida y música en vivo\n\nAna Paz\nBeto Luna\nLeer más\nCompartir\n© 2026 Todos los derechos reservados\nhttps://ejemplo.example.org/feria?utm=1")).toEqual({
      van: ["Ana Paz", "Beto Luna"],
      aparte: ["Inicio | Nosotros | Contacto", "Bienvenidos a la feria del barrio", "Este sábado nos juntamos en la plaza para celebrar otro año. Habrá comida y música en vivo", "Leer más", "Compartir", "© 2026 Todos los derechos reservados", "https://ejemplo.example.org/feria?utm=1"].map((t) => `frase: ${t}`),
    });
  });

  it("los comentarios de una red: el mismo botón se dice una vez", () => {
    expect(ventana("Ana Paz\nYo quiero participar\nMe gusta\nResponder\n2 h\nBeto Luna\nyo también\nMe gusta\nResponder\n3 h\nEditado")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["Yo quiero participar", "Me gusta", "Responder", "2 h", "yo también", "3 h", "Editado"].map((t) => `frase: ${t}`) });
  });

  it("los invitados copiados de la página del evento: el correo y el estado no son personas", () => {
    expect(ventana("Ana Paz\nana@example.org\nConfirmado\nBeto Luna\nbeto@example.org\nConfirmado")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["correo: ana@example.org", "frase: Confirmado", "correo: beto@example.org"] });
  });

  it("sin nada de una página, todo es una persona y entra como siempre: apodos, negocios, colegios, usuarios, fechas y horas", () => {
    for (const texto of [
      "Share\nHome\nLike\nAutor\nPresente", "10:00\n11:00\n12:00", "Colegio 25 de Mayo\nBarrio 16 de julio\nPromo 6 de agosto", "maria.bo\njuan.me\nana.net", "Todo para tu hogar\nLa que más vende\nMás que café",
      "Ana Paz\nbeto@example.org\nCarla Roca", "https://example.org/ana\nhttps://example.org/beto", "Ana Paz\nBeto Luna\n¿Quién más?", "TODO PARA EL HOGAR\nPARA TI", "Equipo rojo:\nAna\nBeto",
    ]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
  });

  it("con algo de una página, los colegios, los usuarios y los negocios en mayúscula siguen marcados", () => {
    expect(ventana("Leer más\nColegio 25 de Mayo\nmaria.bo\nTodo Para Tu Hogar\nAna Paz https://example.org/ana\nbeto@example.org")?.aparte).toEqual(["frase: Leer más"]);
  });

  it("una lista de correos, de números o de equipos sigue siendo una lista", () => {
    for (const texto of ["ana@example.org\nbeto@example.org", "70012345\n70012346", "1\n2\n3", "Mesa 4\nMesa 5", "Los Tigres\nLas Águilas", "🎉\nAna 🌸\nBeto ❤️", "Ana Quispe\nBeto Rojas"]) expect(ventana(texto), texto).toBeNull();
  });

  it("en la ventana el correo y el teléfono no se publican, y por las demás comas pregunta el cuadro", () => {
    const SOLOS = ["Gabi", "Hugo", "Inés", "Julio", "Karla", "Luis", "Marta"];
    expect(ventana(`Leer más\nMamani, Juan\nAna Paz, 70012345\nBeto, beto@example.org, 5to B\nCarla, 3\nDani, Eva, Fito\nRojas, Mateo, Jr.\n${SOLOS.join("\n")}`)?.van).toEqual(["Mamani, Juan", "Ana Paz", "Beto, 5to B", "Carla, 3", "Dani, Eva, Fito", "Rojas, Mateo, Jr.", ...SOLOS]);
  });

  it("con algo de una página entre renglones con comas, ninguno se pierde ni se funde con otro", () => {
    expect(ventana("Ver más\nAna, Beto, Carla\nDani, Eva")).toEqual({ van: ["Ana, Beto, Carla", "Dani, Eva"], aparte: ["frase: Ver más"] });
    expect(ventana("Mamani, Juan\nMamani, Rosa\nhttps://example.org/feria")?.van).toEqual(["Mamani, Juan", "Mamani, Rosa"]);
    // Una planilla sigue siendo una planilla.
    expect(ventana("Nombre,Web\nAna,https://example.org/ana\nBeto,https://example.org/beto")).toBeNull();
  });

  it("los comentarios de una red se reconocen por hace cuánto se comentó y por el botón que se repite", () => {
    expect(ventana("@anapaz\nhace 2 días\nYo quiero ganar!\nResponder\n@beto\nhace 3 días\nsuerte para todos\nResponder")).toEqual({ van: ["@anapaz", "@beto"], aparte: ["hace 2 días", "Yo quiero ganar!", "Responder", "hace 3 días", "suerte para todos"].map((t) => `frase: ${t}`) });
    expect(ventana("Ana Paz\n2 h\nparticipo\nResponder\nBeto Rojas\n2 sem\nResponder")?.van).toEqual(["Ana Paz", "Beto Rojas"]);
    expect(ventana("anapaz\n2h\nReply\nbeto\n3h\nReply")?.van).toEqual(["anapaz", "beto"]);
    expect(ventana("Ana\n5 d\nBeto\nShare")).toBeNull();
  });

  it("un etc al final de una lista escrita a mano no hace dudar de los apodos", () => {
    expect(ventana("Share\nHome\nAna\netc")).toEqual({ van: ["Share", "Home", "Ana"], aparte: ["frase: etc"] });
    expect(ventana("Ana Paz\nBeto Luna\nTotal: 2")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["frase: Total: 2"] });
  });

  it("el título o el saludo de arriba de la lista queda aparte, y quien se llama parecido no", () => {
    for (const titulo of ["Sorteo Navidad", "Lista del curso", "Alumnos", "Buenas, les paso la lista", "Los inscritos de hoy"]) {
      expect(ventana(`${titulo}\nAna Paz\nBeto Luna\nCarla`), titulo).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: [`frase: ${titulo}`] });
    }
    for (const texto of ["Invitado 1\nInvitado 2\nInvitado 3", "Lista Azul\nLista Roja\nLista Verde", "Sorteo Navidad\nAna Paz", "Los Tigres\nAna\nBeto", "Hi Fi Club\nAna\nBeto"]) expect(ventana(texto), texto).toBeNull();
  });

  it("un párrafo con una coma se mira entero, y quien trae una aclaración sigue siendo una persona", () => {
    const parrafo = "El sábado pasado, nos juntamos en la plaza para celebrar otro año con comida y música";
    expect(noEsNombre(parrafo)).toBe(true);
    expect([noEsNombre("Ana Paz, viene con su hermano"), noEsNombre("Ana Paz, viene con su hermano y con todos los que quieran", true)]).toEqual([false, false]);
  });

  it("lo copiado de un correo: cada persona de Para y de Cc en su renglón, y lo demás aparte", () => {
    const uno = "Para: Ana Paz <ana@example.org>; Beto Luna <beto@example.org>\nCc: Carla Roca <carla@example.org>, Dani <dani@example.org>";
    expect(leerLista(uno)).toEqual({ texto: "Ana Paz\nBeto Luna\nCarla Roca\nDani", tabla: null });
    expect(ventana(`De: Eva Vega <eva@example.org>\nEnviado: jueves 24 de diciembre\n${uno}\nAsunto: El sorteo`)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla Roca", "Dani"], aparte: ["frase: De: Eva Vega", "frase: Enviado: jueves 24 de diciembre", "frase: Asunto: El sorteo"] });
    expect(enRenglones("To: Paz, Ana <ana@example.org>\nCc: Luna, Beto <beto@example.org>; Roca, Carla <carla@example.org>").split("\n")).toEqual(["Paz, Ana", "Luna, Beto", "Roca, Carla"]);
    expect(enRenglones("Para: Ana\nPara: Beto\nPara: Carla").split("\n")).toEqual(["Ana", "Beto", "Carla"]);
  });

  it("nada se saca callado: todo lo escrito está en la ventana", () => {
    const renglones = ["Los anotados son:", "Ana Paz", "https://example.org", "Beto", "¿Quién más?", "24 de diciembre de 2026", "Dani, Eva"];
    const v = ventana(renglones.join("\n"));
    expect([...(v?.van ?? []), ...(v?.aparte ?? []).map((t) => t.slice(t.indexOf(" ") + 1))].sort()).toEqual([...renglones].sort());
  });
});

describe("un nombre raro o largo de verdad no se toma por una frase", () => {
  it.each([
    "Ana", "Bo", "O", "Ñ", "Juan carlos perez", "Maria del carmen lopez quispe", "María de los Ángeles Rodríguez de la Vega", "JUAN PEREZ DE LA CRUZ", "ana maria quispe mamani de rojas",
    "Pablo Diego José Francisco de Paula Juan Nepomuceno María de los Remedios Cipriano de la Santísima Trinidad Ruiz y Picasso", "José Ortega y Gasset", "Juan de Dios Mamani", "Ma. Elena Paz", "J. R. R. Tolkien", "Juan Pérez Jr.", "Sr. Beto",
    "Nguyễn Thị Mỹ An", "Do Thi My An", "to thi my an", "Kim Jong Un", "Park Se Ri", "Son Heung-min", "Lo Mi Su", "Zhou En Lai", "Can Yaman", "Abdul Rahman bin Abdullah Al Saud", "Mohammed ibn Rashid al Maktoum",
    "Uvuvwevwevwe Onyetenyevwe Ugwemubwem Ossas", "Wolfeschlegelsteinhausenbergerdorff", "Ludwig van Beethoven", "Anna van der Berg", "Maria do Carmo dos Santos e Silva", "Sean O'Brien", "Jean-Pierre Dupont", "D'Angelo", "Björk Guðmundsdóttir",
    "王小明", "欧阳娜娜", "山田 太郎", "김민수", "محمد علي بن أحمد", "Александр Иванович Петров", "नरेन्द्र कुमार", "สมชาย ใจดี", "Will Smith", "Abril Mayo", "Julio 2", "Mesa 4", "5 D", "3ro B", "@ana_paz", "ana.paz", "Ana (prima de Beto)", "Ana con C", "Los Tigres del Norte", "Equipo Rojo", "🦙🦙🦙", "Ana 🌸",
  ])("%s", (nombre) => expect([noEsNombre(nombre), noEsNombre(nombre, true)]).toEqual([false, false]));

  it.each([
    "Leer más", "Read more", "Ler mais", "Me gusta", "hace 3 días", "2 h", "www.example.org", "example.org/feria", "¿Quién quiere participar?", "Yo quiero participar", "Click here to join the draw", "Todos os direitos reservados", "TODOS LOS DERECHOS RESERVADOS",
    "Para participar hay que comentar esta foto", "10:21", "24/12/2026 10:21", "24 de diciembre de 2026", "Los anotados son:", "Quem quer participar com a gente?", "这是一个很长的句子，不是名字。",
  ])("y esto sí, en lo copiado de una página: %s", (frase) => expect(noEsNombre(frase, true)).toBe(true));
});

it("un texto enorme se lee en un momento", () => {
  const cosas = ["<".repeat(20000), " ".repeat(20000), "a@".repeat(20000), "[".repeat(20000), `${"-".repeat(5000)} `.repeat(4), "1:11 ".repeat(8000), Array.from({ length: 20000 }, (_, i) => `[10:21, 24/12/2026] Persona ${i}: yo quiero`).join("\n")];
  const desde = performance.now();
  for (const c of cosas) leerLista(c);
  expect(performance.now() - desde).toBeLessThan(5000);
});
