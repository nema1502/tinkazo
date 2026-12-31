import { describe, expect, it } from "vitest";
import { comoEntra, leerLista, rotuloSacado } from "./lista-pegada";

/** Correos, actas, páginas de invitados, contactos y chats, como los tiene la gente (#593): lo de alrededor no entra, y nadie se pierde callado. */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i, m]) => `${m}: ${nombre(i)}`) };
}
const TRES = ["Ana Paz", "Beto Luna", "Carla Roca"], LISTA = TRES.join("\n");
const frases = (...que: string[]): string[] => que.map((q) => `frase: ${q}`);

describe("a quien alguien anota por otro", () => {
  const dicen = (dice: string): string[] | undefined => ventana(`[24/12/2026 10:21] Ana Paz: yo\n[24/12/2026 10:22] Beto Luna: ${dice}\n[24/12/2026 10:23] Rosa Vega: yo`)?.aparte;
  it.each(["and add my son Wayra", "also Wayra please", "oh and Wayra too", "plus my son Wayra", "can you put Wayra on the list", "ah y mi hijo Wayra", "me anotas a Wayra?", "Me anotas a Wayra, porfa", "me sumas a Wayra", "poneme a Wayra", "inclúyanme a mi y a Wayra", "metanme con Wayra", "que se sume Wayra"])("%s", (dice) => expect(dicen(dice)).toEqual(["mensaje: Wayra"]));
  it.each(["porfa me agregas a Wayra Condori", "Anotame a mi y a Wayra Condori por favor", "me apuntas a Wayra Condori"])("%s: entero, y sin el por favor", (dice) => expect(dicen(dice)).toEqual(["mensaje: Wayra Condori"]));
  it.each(["poneme a wayra", "me sumas a wayra", "sign up my son wayra"])("%s, también en minúscula", (dice) => expect(dicen(dice)).toEqual(["mensaje: wayra"]));
  it("dicho de cualquier otra manera, queda la frase entera", () => {
    for (const dice of ["te mando los datos de Wayra Condori para que entre", "hoy no puedo ir pero en mi lugar va a estar Wayra Condori con todos"]) expect(dicen(dice), dice).toEqual([`mensaje: ${dice}`]);
  });
  it("con uno que se conoce y otro que no, están los dos", () => {
    for (const dice of ["me agregas a Carla y Wayra", "yo voy con Carla y con Wayra"]) expect(dicen(dice)?.join(" "), dice).toMatch(/Carla.*Wayra/);
  });
  it("en el segundo renglón de un mensaje también", () => expect(dicen("hola!\nporfa si pueden anoten tambien a wayra")).toEqual(["mensaje: wayra"]));
  it.each(["count me in", "sign me up please", "add me too", "me too!", "I'm in", "and me", "listo, ya pagué", "YO QUIERO", "Yo voy con mi hermana", "ya me anote para el sorteo", "Feliz Navidad a todos!", "me sumo!"])("%s no nombra a nadie", (dice) => expect(dicen(dice)).toEqual([]));
});

describe("una página de invitados", () => {
  const pagina = (titulo: string, como: string): string => [titulo, "Ana Paz", "ap@example.org", como, "Beto Luna", "bl@example.org", como, "dani99@example.org", como, "Carla Roca", "cs@example.org", como].join("\n");
  it.each([["Guest list", "Checked In"], ["Lista de invitados", "Asistirá"], ["Guest list", "Going"], ["Lista de invitados", "Confirmado"], ["Invitados", "Aprobado"], ["Guest list", "Invited"]])("%s, %s y alguien solo con su correo", (titulo, como) => {
    expect(ventana(pagina(titulo, como))).toEqual({ van: ["Ana Paz", "Beto Luna", "dani99@example.org", "Carla Roca"], aparte: [`frase: ${titulo}`, "correo: ap@example.org", `frase: ${como}`, "correo: bl@example.org", "correo: cs@example.org"] });
  });
  it("también si son pocos, y con el estado antes del correo", () => {
    expect(ventana("Lista de invitados\nAna Paz\nap@example.org\nConfirmado\nBeto Luna\nbl@example.org\nConfirmado\ndani99@example.org\nConfirmado")?.van).toEqual(["Ana Paz", "Beto Luna", "dani99@example.org"]);
    expect(ventana("Guest list\nAna Paz\nConfirmado\nana.paz@example.org\nBeto Luna\nConfirmado\nbeto@example.org")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["frase: Guest list", "frase: Confirmado", "correo: ana.paz@example.org", "correo: beto@example.org"] });
  });
  it("dos personas con el mismo nombre no son un estado", () => {
    expect(ventana("Ana Paz\nana@example.org\nJuan\nBeto Luna\nbeto@example.org\nJuan\nCarla")?.van).toEqual(["Ana Paz", "Juan", "Beto Luna", "Juan", "Carla"]);
    expect(ventana("Wayra\nw1@example.org\nWayra\nw2@example.org\nWayra\nw3@example.org\nBeto\nbeto@example.org")?.van).toEqual(["Wayra", "Wayra", "Wayra", "Beto"]);
  });
  it("una lista donde unos ponen su nombre y otros su correo entra entera", () => {
    const texto = "Wayra\nbeto@example.org\nInti\ndani@example.org\nfito@example.org";
    expect(leerLista(texto)).toEqual({ texto, tabla: null });
  });
});

describe("los contactos con su teléfono debajo", () => {
  it.each([["Ana Paz", "Beto Luna", "Carla Roca"], ["1. Ana Paz", "2. Beto Luna", "3. Carla Roca"]])("%s: el número queda aparte", (...nombres) => {
    expect(ventana(nombres.map((n, i) => `${n}\n7001234${i}`).join("\n"))).toEqual({ van: TRES, aparte: ["telefono: 70012340", "telefono: 70012341", "telefono: 70012342"] });
  });
  it("con su correo también, y con un guion", () => expect(ventana("Ana Paz\n7001-2345\nap@example.org\nBeto Luna\n7001-2346\nbl@example.org")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["telefono: 7001-2345", "correo: ap@example.org", "telefono: 7001-2346", "correo: bl@example.org"] }));
  it.each(["70012345\n70012346\n70012347", "Ana\nBeto\n70012345\n70012346\nCarla\n70012347", "Ana Paz\nBeto Luna\n70012345"])("%j: los números son participantes, y entran", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
});

describe("lo de arriba de la lista", () => {
  it.each(["Hola:", "Hola：", "Buenas tardes:", "Buenos días:", "Buenas:", "Saludos:", "Estimados,", "Estimadas:", "Queridos todos:", "Dear all,", "Prezados,", "Estimados padres:", "Adjunto la lista.", "Aquí va la lista", "Acá les va la lista:", "Estos son:", "Here is the list:"])("%s queda aparte", (saludo) => {
    expect(ventana(`${saludo}\n${LISTA}`)).toEqual({ van: TRES, aparte: frases(saludo) });
  });
  it.each([["Estimados,", "Los inscritos son"], ["Chicos,", "Los inscritos son:"], ["Junta Vecinal Norte", "Participantes"], ["Junta Vecinal Norte", "Lista de inscritos"], ["Feria del Libro", "Participantes (3)"]])("%s y %s, los dos aparte", (...arriba) => {
    expect(ventana([...arriba, LISTA].join("\n"))).toEqual({ van: TRES, aparte: frases(...arriba) });
    expect(ventana([...arriba, LISTA, "Saludos cordiales,", "Nora Vega"].join("\n"))?.van).toEqual(TRES);
  });
  it.each(["Dear Quispe\nAna\nBeto", "Ana Paz\nInvitados\nBeto Luna\nCarla", "Los Tigres\nLa Rifa\nLos Pumas", "Caros Medina\nAna\nBeto"])("%j: son nombres, y entran como están", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
  it.each(["Nome completo", "Alumno", "Estudiante", "Persona", "Student"])("%s encima de los nombres es el encabezado de la columna", (cabeza) => {
    expect(comoEntra(leerLista(`${cabeza}\n${LISTA}`).texto)).toMatchObject({ van: LISTA, header: cabeza });
    expect(comoEntra(`${cabeza}\nAna`).header).toBeNull();
    expect(comoEntra(`Ana Paz, ${cabeza}\nBeto Luna, ${cabeza}\nCarla, ${cabeza}`).header).toBeNull();
  });
});

it("la lista numerada adentro de un acta entra sin sus números", () => {
  const acta = `Acta de la asamblea\nEn la ciudad de Oruro, a los veinte días del mes de diciembre de dos mil veintiséis se reunieron los vecinos\nAsistentes:\n1. Ana Paz\n2. Beto Luna\n3. Carla Roca\nSe levanta la sesión a horas 20:00.\nQueda pendiente el informe de la comisión de fiestas.\nhttps://example.org/acta`;
  expect(ventana(acta)?.van).toEqual(expect.arrayContaining(TRES));
  // Sueltos, o sin ir de corrido, son parte del nombre.
  expect(ventana("Mesas de hoy\n2) Azul\n4) Roja\nhttps://example.org/feria\nAna Paz\nBeto Luna\nCarla")?.van).toEqual(expect.arrayContaining(["2) Azul", "4) Roja"]));
});

describe("quienes están en una videollamada", () => {
  it.each(["Ana Paz (Host, me)", "Ana Paz (Anfitrión, yo)", "Ana Paz (Co-host)", "Ana Paz (yo)"])("%s entra con su nombre entero", (ella) => expect(leerLista(`${ella}\nBeto Luna\nCarla Roca`)).toEqual({ texto: LISTA, tabla: null }));
  it.each(["Ana\nAna (yo)\nBeto", "Ana (5to, paralelo B)\nBeto", "Ana Paz (Guest)\nBeto Luna", "Ana (yo)"])("%j queda como está", (texto) => expect(leerLista(texto).texto).toBe(texto));
});

describe("un apellido que es también un rótulo", () => {
  it.each(["Lista", "Rifa"])("%s, Ana es Ana", (apellido) => {
    const texto = `${apellido}, Ana\nPaz, Beto\nRoca, Carla`;
    expect(leerLista(texto).texto).toBe(texto);
  });
  it("si se saca, se dice, también con una coma detrás", () => {
    const texto = "Lista, Unidos, Los Andes, Los Pumas", { texto: van } = leerLista(texto);
    expect(rotuloSacado(texto, van)).toBe(van.startsWith("Lista") ? "" : "Lista");
    expect(rotuloSacado("Rifa, Wayra, Inti", "Wayra, Inti")).toBe("Rifa");
  });
});

describe("las firmas de un acta", () => {
  const acta = (...firmas: string[]): string => ["Acta de la reunión del curso", "Siendo las 19:00 se dio inicio a la reunión con los presentes.", "Asistentes:", ...TRES, "Se levanta la sesión a horas 20:00.", ...firmas].join("\n");
  it("el cargo de quien firma no es una persona, y quien firma sí", () => {
    const v = ventana(acta("Firmas:", "_______________", "Nora Vega", "Presidenta", "_______________", "Dani Flores", "Secretario de actas", "_______________", "Eva Vega", "Vocal 1"));
    expect(v?.van).toEqual([...TRES, "Nora Vega", "Dani Flores", "Eva Vega"]);
    expect(v?.aparte).toEqual(expect.arrayContaining(frases("Firmas:", "_______________", "Presidenta", "Secretario de actas", "Vocal 1")));
    expect(ventana(acta("_______________", "Presidente", "_______________", "Secretaria", "_______________", "Tesorera"))?.van).toEqual(TRES);
  });
  it("sin un acta, o antes de las firmas, un cargo suelto puede ser un apodo", () => {
    expect(leerLista("Ana Paz\nPresidente\nBeto Luna\nVocal")).toEqual({ texto: "Ana Paz\nPresidente\nBeto Luna\nVocal", tabla: null });
    expect(ventana(acta("El Presidente", "Firmas:", "Nora Vega"))?.van).toEqual([...TRES, "El Presidente", "Nora Vega"]);
  });
});

describe("el mensaje que convoca en un chat", () => {
  const dicen = (dice: string): string[] | undefined => ventana(`[24/12/2026 10:20] Nora Vega: ${dice}\n[24/12/2026 10:21] Ana Paz: yo\n[24/12/2026 10:22] Beto Luna: yo`)?.aparte;
  it.each(["Chicos, anótense para el sorteo", "Chicos anótense", "Chicas apúntense!", "Anótense", "Gente, anoten"])("%s: no nombra a nadie", (dice) => expect(dicen(dice)).toEqual([]));
  it("y lo que sí nombra a alguien se sigue viendo", () => {
    expect(dicen("Chicos, anoten a Wayra")).toEqual(["mensaje: Wayra"]);
    expect(dicen("Chicos, anótense\nLucía Vargas")).toEqual(["mensaje: Lucía Vargas"]);
    expect(dicen("Familia Pérez")).toEqual(["mensaje: Familia Pérez"]);
  });
});
