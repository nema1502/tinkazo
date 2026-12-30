import { describe, expect, it } from "vitest";
import { cadaCelda, enRenglones, leerLista, personaPorColumna, rotuloSacado } from "./lista-pegada";

/** Nadie desaparece callado, y lo que rodea a los nombres no entra como alguien (#593): saludos, equipos, listas de un grupo, invitados y actas. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i, m]) => `${m}: ${nombre(i)}`) };
}
const TRES = ["Ana Paz", "Beto Luna", "Carla Roca"], LISTA = TRES.join("\n");

describe("la lista que alguien manda a un grupo en un solo mensaje", () => {
  const GENTE = ["Wayra Condori", "Inti Mamani", "Beto Ruiz", "Carla Roca"];
  const grupo = (dice: string, gente = GENTE, otro = "gracias"): ReturnType<typeof ventana> => ventana(`[24/12/2026 10:21] Ana Paz: ${dice}\n${gente.join("\n")}\n[24/12/2026 10:22] Luis Soto: ${otro}`);
  it.each(["anoten a", "porfa pongan a estos", "van", "Van estos"])("«%s»: entran los de la lista, y la frase no es una persona más", (dice) => {
    expect(grupo(dice)).toEqual({ van: GENTE, aparte: ["autor: Ana Paz", "autor: Luis Soto"] });
    expect(grupo(dice, GENTE.map((n, i) => `${i + 1}. ${n}`))?.van).toEqual(GENTE);
  });
  it("lo que puede ser el nombre de un grupo queda a la vista", () => expect(grupo("Los de ventas")).toEqual({ van: GENTE, aparte: ["mensaje: Los de ventas", "autor: Ana Paz", "autor: Luis Soto"] }));
  it("con apellidos conocidos alcanza aunque los nombres no lo sean, y con «anoten a» alcanza un nombre solo", () => {
    expect(grupo("Los de ventas", ["Wayra Condori", "Inti Mamani", "Tupac Quispe"])?.van).toEqual(["Wayra Condori", "Inti Mamani", "Tupac Quispe"]);
    expect(grupo("anoten a", ["Wayra", "Inti", "Nina"])?.van).toEqual(["Wayra", "Inti", "Nina"]);
  });
  it("quien dijo que también entra sigue marcado", () => {
    for (const dice of ["yo", "yo también porfa", "me anoto!", "anotame", "count me in"]) expect(grupo("anoten a", GENTE, dice), dice).toEqual({ van: [...GENTE, "Luis Soto"], aparte: ["autor: Ana Paz"] });
  });
  it("quien manda a los suyos y se nombra también entra", () => {
    expect(ventana("[24/12/2026 10:21] Ana Paz: yo\n[24/12/2026 10:22] Luis Soto: yo y mis hermanos\nBeto Soto\nCarla Soto\nDani Soto")).toEqual({ van: ["Beto Soto", "Carla Soto", "Dani Soto", "Ana Paz", "Luis Soto"], aparte: [] });
  });
  it.each<[string, string[]]>([["Ganadores de ayer", GENTE], ["no van", GENTE], ["Compras", ["Pan Integral", "Leche Entera", "Rosa Mosqueta"]], ["hoy llega", ["Licuadora Oster", "Plancha Philips", "Tele Samsung"]]])("«%s» no es la lista del sorteo: queda a la vista", (dice, cosas) => {
    const v = grupo(dice, cosas);
    expect(v?.van).toEqual(["Ana Paz", "Luis Soto"]);
    for (const c of cosas) expect(v?.aparte.some((a) => a.endsWith(`: ${c}`)), c).toBe(true);
  });
});

describe("un apellido que es también un saludo", () => {
  it.each(["Saludos", "Caros", "Oi", "Hi", "Hey", "Hola", "Buenas", "Hello", "Dear", "Saludos Flores"])("«%s, Juan» encima de otros con su apellido se queda", (apellido) => {
    for (const nombre of ["Juan", "Wayra"]) {
      const texto = `${apellido}, ${nombre}\nMamani, Ana\nQuispe, Luis`;
      expect(leerLista(texto), nombre).toEqual({ texto, tabla: null });
      expect(leerLista(texto.toLowerCase()).texto, nombre).toBe(texto.toLowerCase());
    }
  });
  it.each(["Buenas, chicos", "Hola, equipo", "Hola, buen día", "Hola, buenas, les paso la lista"])("«%s» sigue siendo un saludo", (saludo) => expect(leerLista(`${saludo}\nMamani, Ana\nQuispe, Luis`).texto).toBe("Mamani, Ana\nQuispe, Luis"));
});

describe("los equipos con su gente", () => {
  const texto = "Los Tigres: Ana Paz, Beto Luna\nLos Pumas: Carla Roca, Dani Flores y Eva Vega";
  it("se pregunta si se sortea entre las personas o entre los equipos", () => {
    const { tabla } = leerLista(texto);
    if (!tabla) throw new Error("tenía que preguntar");
    expect(personaPorColumna(tabla)).toBe(true);
    expect(tabla.rows.map((r) => r[tabla.suggested])).toEqual(["Los Tigres", "Los Pumas"]);
    const todas = cadaCelda(tabla), nombre = (i: number): string => todas.rows[i]?.[0] ?? "";
    expect(todas.rows.map((_, i) => i).filter((i) => !todas.aparte?.has(i)).map(nombre)).toEqual(["Ana Paz", "Beto Luna", "Carla Roca", "Dani Flores", "Eva Vega"]);
    expect([...(todas.aparte ?? [])].map(([i, m]) => `${m}: ${nombre(i)}`)).toEqual(["equipo: Los Tigres", "equipo: Los Pumas"]);
  });
  it("también si alguno tiene a una sola persona", () => expect(leerLista("Turno mañana: Ana Paz, Beto Luna\nTurno noche: Eva Vega").tabla?.rows).toEqual([["Turno mañana", "Ana Paz", "Beto Luna"], ["Turno noche", "Eva Vega", ""]]));
  it("mientras no se responde, no se saca ningún equipo", () => expect(enRenglones(texto)).toBe(texto));
  it("dos partes de la misma lista no son dos equipos", () => expect(leerLista("Participantes: Ana, Beto\nInvitados: Carla, Dani")).toEqual({ texto: "Ana\nBeto\nCarla\nDani", tabla: null }));
});

describe("a quien se anota en el segundo renglón de un mensaje", () => {
  const dicen = (dice: string): string[] | undefined => ventana(`[24/12/2026 10:21] Ana Paz: yo\n${dice}\n[24/12/2026 10:22] Beto Luna: yo`)?.aparte;
  it.each(["and my son Wayra", "oh and my son Wayra", "and my daughter too, Wayra", "my son is Wayra", "también va mi hijo Wayra", "and Wayra is in"])("%s", (dice) => expect(dicen(dice)).toEqual(["mensaje: Wayra"]));
  it("en minúscula, o dicho de otra manera, también se ve", () => {
    expect(dicen("and my son wayra")).toEqual(["mensaje: wayra"]);
    expect(dicen("Wayra is coming with me")?.join()).toContain("Wayra");
  });
  it("lo que se conversa no suma a nadie", () => expect(dicen("hola a todos\nsi falta alguien me avisan\ncuándo es el sorteo?\nyo quiero participar tambien\ngracias por organizar\nel sábado a las 10:00\nno puedo ir ese día")).toEqual([]));
});

describe("el saludo con su signo, pegado al primer nombre", () => {
  const seguidos = "Carlos Medinaceli, Juan Pérez, María López", todos = seguidos.split(", ").join("\n");
  it.each([
    "Hola a todos!", "Hola chicos.", "Hola chicos -", "Hola chicos \u2013", "Hola chicos ...", "Hola chicos!!", "Hola chicos! 😀", "¡Hola chicos!", "Hola a todos, buenas noches!", "Buenos días a todos.", "Buenas tardes a todos!", "Hola, chicos.",
    "Hi all!", "Hi everyone.", "Hello guys -", "Oi pessoal!", "Hola a todos y todas", "Buenas a todos y todas", "Hola a todas y todos", "Hola chicos y chicas", "Hola a todos ustedes", "Hola chicos 👋", "Hola a tod@s", "Hola a todos/as", "Hola gente linda", "Hola a todos, les paso la lista!",
  ])("«%s» no se lleva a nadie ni queda en el nombre", (saludo) => {
    expect(leerLista(`${saludo} ${seguidos}`)).toEqual({ texto: todos, tabla: null });
    expect(leerLista(`${saludo} Wayra Condori, Juan Pérez`).texto).toBe("Wayra Condori, Juan Pérez");
  });
  it("con su rótulo se dice cuál se sacó", () => {
    const texto = `Hola chicos! Asistentes ${seguidos}`;
    expect([leerLista(texto).texto, rotuloSacado(texto, todos)]).toEqual([todos, "Asistentes"]);
  });
  it("un equipo que empieza con «Los» no lo pierde", () => expect(leerLista("Hola chicos Los Andes, Los Pumas, Los Tigres").texto).toContain("Los Andes"));
});

describe("los invitados copiados de una página", () => {
  const con = (como: string, solos: number, juntos = 2): string => ["Guest list", ...TRES.slice(0, juntos).flatMap((n, i) => [n, `${"abc"[i]}p@example.org`, como]), ...Array.from({ length: solos }, (_, i) => [`u${i}@example.org`, como]).flat()].join("\n");
  it.each(["Checked In", "Asistirá", "Going", "Aprobado", "Invited", "Llega tarde"])("con «%s», también si casi todos vienen solo con su correo", (como) => {
    for (const [solos, juntos] of [[3, 2], [4, 3], [5, 2]] as const) {
      const v = ventana(con(como, solos, juntos));
      expect(v?.van, `${solos} y ${juntos}`).toEqual([...TRES.slice(0, juntos), ...Array.from({ length: solos }, (_, i) => `u${i}@example.org`)]);
      expect(v?.aparte).toEqual(expect.arrayContaining(["frase: Guest list", `frase: ${como}`, "correo: ap@example.org"]));
    }
  });
  it("con uno solo que trae su nombre, y con los de solo correo adelante", () => {
    expect(ventana(con("Going", 4, 1))?.van).toEqual(["Ana Paz", "u0@example.org", "u1@example.org", "u2@example.org", "u3@example.org"]);
    expect(ventana("Guest list\nu1@example.org\nGoing\nAna Paz\nap@example.org\nGoing\nu2@example.org\nGoing")?.van).toEqual(["u1@example.org", "Ana Paz", "u2@example.org"]);
  });
  it("sin correos, el estado de cada uno tampoco es una persona, y quien dijo que no queda aparte con su porqué", () => {
    expect(ventana("3 asisten\nAna Paz\nAsistirá\nBeto Luna\nAsistirá\nCarla Roca\nAsistirá")).toEqual({ van: TRES, aparte: ["frase: 3 asisten", "frase: Asistirá"] });
    expect(ventana("Ana Paz\nAsistirá\nBeto Luna\nNo asistirá\nCarla Roca\nAsistirá")).toEqual({ van: ["Ana Paz", "Carla Roca"], aparte: ["frase: Asistirá", "noVa: Beto Luna", "frase: No asistirá"] });
    expect(ventana("Ana Paz\nap@example.org\nGoing\nBeto Luna\nbl@example.org\nNot going")?.van).toEqual(["Ana Paz"]);
    expect(ventana("Ana Paz\nPendiente\nBeto Luna\nPagado\nCarla Roca\nPagado")).toEqual({ van: TRES, aparte: ["frase: Pendiente", "frase: Pagado"] });
    expect(ventana("Ana\nNo va\nBeto\nCarla\nNo va\nDani")?.van).toEqual(["Beto", "Dani"]);
    // Si no va nadie, no es lo que se quiso pegar: siguen marcados.
    expect(ventana("Ana Paz\nNot going\nBeto Luna\nNot going")?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
  it.each(["Ana\nConfirmado\nBeto", "Confirmado\nPendiente\nAprobado", "Ana\nInvitado\nBeto\nInvitado"])("%j: uno suelto, o quien viene con alguien, sigue siendo alguien", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
});

describe("lo que rodea a la lista en un correo o en un acta", () => {
  it.each(["Un abrazo,", "Abrazos,", "Besos,", "Cheers,", "Best,", "Cordial saludo,", "Bendiciones,"])("«%s» y la firma quedan aparte", (cierre) => expect(ventana(`${LISTA}\n${cierre}\nNora Vega`)).toEqual({ van: TRES, aparte: [`frase: ${cierre}`, "mensaje: Nora Vega"] }));
  it.each(["Ana,\nBeto,\nBest,\nCarla,\nDani,", "Ana\nBeto\nBest\nCarla"])("%j: puede ser un apodo", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
  it.each(["Hola Juan,", "Hi John,", "Estimada Rosa,", "Estimado Sr. Pérez:", "Hola Profe Juan:"])("«%s»: a quien se le escribe no entra", (saludo) => expect(ventana(`${saludo}\n${LISTA}`)).toEqual({ van: TRES, aparte: [`frase: ${saludo}`] }));
  it("con el saludo, el título y la firma juntos, solo entran los de la lista", () => {
    expect(ventana(`Dear John,\n${LISTA}\nBest,\nNora\nSales`)?.van).toEqual(TRES);
    expect(ventana(`Estimada Rosa Pérez,\nLe paso la lista:\n${LISTA}`)?.van).toEqual(TRES);
  });
  it.each(["Hola Juan,\nAna\nBeto", "Hi Fi,\nAna,\nBeto,\nCarla", "Querida Ana\nBeto\nCarla\nDani"])("%j: con pocos debajo, con más comas o sin ninguna, entra como está", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
  it("de un acta sin enlace ni total no entran el título ni las frases", () => {
    const cierre = "Se levanta la sesión a horas 20:00.", frase = "En la ciudad de Oruro se reunieron los vecinos del barrio para tratar el orden del día";
    expect(ventana(`${LISTA}\n${cierre}`)).toEqual({ van: TRES, aparte: [`frase: ${cierre}`] });
    expect(ventana(`Acta de la asamblea\n${frase}\nAsistentes:\n${LISTA}\n${cierre}`)).toEqual({ van: TRES, aparte: ["frase: Acta de la asamblea", `frase: ${frase}`, "frase: Asistentes:", `frase: ${cierre}`] });
  });
  it.each(["Todo para tu hogar.\nLa casa de las telas.\nAna Paz", "Ana Paz\nBeto Luna\nwayra condori de los andes.", "Ana Paz\nBeto Luna\nCarla R."])("%j: un negocio o un nombre con su punto no es un acta", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
});

describe("una videollamada", () => {
  it("«(Tú)» no queda en el nombre, y sus rótulos no son personas", () => {
    expect(leerLista(`Ana Paz (Tú)\nBeto Luna\nCarla Roca`)).toEqual({ texto: LISTA, tabla: null });
    expect(ventana("En esta llamada\nAna Paz (Tú)\nOrganizador de la reunión\nBeto Luna\nCarla Roca")).toEqual({ van: TRES, aparte: ["frase: En esta llamada", "frase: Organizador de la reunión"] });
    for (const rotulo of ["Anfitrión de la reunión", "Meeting host"]) expect(ventana(`Ana Paz\n${rotulo}\nBeto Luna\nCarla Roca`), rotulo).toEqual({ van: TRES, aparte: [`frase: ${rotulo}`] });
  });
});

it("un texto enorme con saludos, equipos, estados o listas de un grupo se lee en un momento", () => {
  const cada = (forma: (i: number) => string, n = 5000): string => Array.from({ length: n }, (_, i) => forma(i)).join("\n");
  const cosas = [
    `Hola a todos${"!".repeat(20000)}, a, b`, `Hola ${"a todos y ".repeat(5000)}, Ana, Beto`, `Hola ${"a todos, ".repeat(5000)}Ana, Beto`, cada(() => "Equipo A: Ana, Beto"), cada((i) => `Ana ${i}\nNo asistirá`), cada((i) => `u${i}@example.org\nLlega tarde`),
    cada((i) => `[24/12/2026 10:21] Autor ${i}: anoten a\n${cada((j) => `Wayra${i} Condori${j}`, 50)}`, 100),
  ];
  const desde = performance.now();
  for (const c of cosas) leerLista(c);
  expect(performance.now() - desde).toBeLessThan(8000);
});
