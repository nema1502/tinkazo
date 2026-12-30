import { describe, expect, it } from "vitest";
import { dropListHeader } from "./csv";
import { comoEntra, leerLista, rotuloSacado, separarPersonas, unRenglonDeVarias } from "./lista-pegada";

/** Lo que se copia al lado de los nombres no entra como alguien, y nadie desaparece callado (#593). */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i]) => nombre(i)) };
}
const TRES = ["Ana Paz", "Beto Luna", "Carla Roca"], LISTA = TRES.join("\n");

describe("el título de la lista", () => {
  it.each(["Rifa navideña", "Rifa:", "Gran Rifa", "Tómbola del colegio", "Raffle", "Presentes", "Presentes:", "Participantes：", "参加者："])("%s queda a la vista, sin marcar", (titulo) => {
    const texto = `${titulo}\n${LISTA}`;
    // El de una columna lo saca la carga de siempre, que lo dice.
    if (dropListHeader(texto).header === null) expect(ventana(texto)).toEqual({ van: TRES, aparte: [titulo] });
    else expect(comoEntra(leerLista(texto).texto)).toMatchObject({ van: LISTA, header: titulo });
  });
  it.each(["Rifa Azul\nRifa Roja\nRifa Verde", "Los Presentes\nLos Tigres\nLos Pumas", "Equipo rojo:\nAna\nBeto"])("%j: son nombres, y entran como están", (texto) => expect(leerLista(texto)).toEqual({ texto, tabla: null }));
  it.each<[string, string[]]>([
    ["Participantes (4)", ["Redmi Note 9", "Beto Luna", "Carla Roca", "Dani Vaca"]], ["Participants (3)", ["Galaxy A12", "Beto Luna", "Carla Roca"]], ["Participantes (6)", ["Redmi Note 9", "Beto_77", "Carla Roca", "Dani Vaca", "Eva Paz", "Fito Luna"]],
    ["Participantes (4)", ["Ana Paz (Host, me)", "Beto Luna", "Carla Roca", "Dani Vaca"]], ["Participantes (2)", ["Ana Paz (Anfitrión, yo)", "Beto_77"]],
  ])("%s, de una videollamada con %j", (titulo, van) => expect(ventana([titulo, ...van].join("\n"))).toEqual({ van: van.map((n) => n.replace(/ \((?:Host|Anfitrión), .*\)/, "")), aparte: [titulo] }));
});

describe("la firma de un correo", () => {
  it.each([["Saludos cordiales,", "Nora Vega", "Gerente de Ventas"], ["Atentamente", "Nora Vega", "Gerente", "Acme"], ["Best regards,", "Nora Vega", "Sales Manager", "+591 70012345"]])("%s y lo que sigue quedan aparte", (...firma) => {
    expect(ventana(`${LISTA}\n\n${firma.join("\n")}`)).toEqual({ van: TRES, aparte: firma });
  });
  it("quien se apellida así, o un saludo en el medio de una lista, sigue siendo alguien", () => {
    for (const texto of ["Gracias Condori\nAna\nBeto\nCarla", "Ana\nBeto\nSaludos Condori\nCarla\nDani", "Ana,\nBeto,\nSaludos Condori,\nCarla,\nDani,"]) expect(leerLista(texto), texto).toEqual({ texto, tabla: null });
  });
});

it.each(["Para: ", ""])("%j con «Apellido, Nombre» y su dirección, separados por comas: cada dos son una persona", (rotulo) => {
  expect(leerLista(`${rotulo}Paz, Ana <ana@example.org>, Luna, Beto <beto@example.org>, Roca, Carla <carla@example.org>`)).toEqual({ texto: "Paz, Ana\nLuna, Beto\nRoca, Carla", tabla: null });
});
it("Para, con quien no trae su dirección, sigue siendo de a uno", () => expect(leerLista("Para: Ana Paz <ana@example.org>, Beto, Carla <c@example.org>").texto).toBe("Ana Paz\nBeto\nCarla"));

describe("los invitados copiados de una página", () => {
  it("quien aparece solo con su correo entra, y los correos de los demás quedan aparte aunque no se parezcan", () => {
    expect(ventana("Invitados\nAna Paz\nap@example.org\nBeto Luna\nbl@example.org\ndani99@example.org\nCarla\ncs@example.org")).toEqual({ van: ["Ana Paz", "Beto Luna", "dani99@example.org", "Carla"], aparte: ["Invitados", "ap@example.org", "bl@example.org", "cs@example.org"] });
  });
  it.each([["Guest list", "Going"], ["Lista de invitados", "Confirmado"], ["Guest list", "Checked In"], ["Invitados", "Asistirá"]])("%s y %s no son nadie", (titulo, como) => {
    expect(ventana(`${titulo}\n${TRES.map((n, i) => `${n}\n${"abc"[i]}@example.org\n${como}`).join("\n")}`)).toEqual({ van: TRES, aparte: [titulo, "a@example.org", como, "b@example.org", "c@example.org"] });
  });
  it("dos que se llaman igual, cada uno con su correo, son dos", () => {
    expect(ventana("Ana\na1@example.org\nAna\na2@example.org\nBeto\nbeto@example.org")?.van).toEqual(["Ana", "Ana", "Beto"]);
  });
});

it("Invitado, debajo de alguien, es quien viene con esa persona. Debajo de un título, el encabezado de la columna", () => {
  expect(leerLista("Ana Paz\nInvitado\nBeto Luna\nCarla Roca").tabla).toBeNull();
  expect(ventana("Sorteo de la feria\nInvitado\nBeto Luna\nCarla Roca")?.aparte).toEqual(["Sorteo de la feria", "Invitado"]);
  expect(ventana("Colegio Bolívar\nNombre\nBeto Luna\nCarla Roca")?.aparte).toEqual(["Colegio Bolívar", "Nombre"]);
});

describe("a quien se anota en un chat", () => {
  const dicen = (dice: string): string[] | undefined => ventana(`[10:21, 24/12/2026] Ana Paz: yo\n[10:22, 24/12/2026] Beto Luna: ${dice}\n[10:23, 24/12/2026] Rosa Vega: yo`)?.aparte;
  const FRASE = "anotá por favor también a la señora de la tienda de al lado";
  it.each<[string, string[]]>([
    ["Porfa agregame a mi y a Wayra Condori", ["Wayra Condori"]], ["agregame a mi y a wayra", ["wayra"]], ["me anotan a mi y a Carla y a wayra", ["Carla", "wayra"]], ["anotame con mi hermana Wayra", ["Wayra"]], ["podés anotar a mi primo Tupac Quispe", ["Tupac Quispe"]],
    [FRASE, [FRASE]],
  ])("%s", (dice, quedan) => expect(dicen(dice)).toEqual(quedan));
  it.each(["anotame porfa", "agregame", "sumame!!", "me anoto para el sorteo", "anotame en la lista", "ya me anoté, gracias", "cuándo es el sorteo?", "voy con todo"])("%s no nombra a nadie", (dice) => expect(dicen(dice)).toEqual([]));
});

describe("el rótulo pegado al primer nombre", () => {
  const TODOS = "Carlos Medinaceli\nJuan Pérez\nMaría López", seguidos = "Asistentes Carlos Medinaceli, Juan Pérez, María López";
  it.each([seguidos, `Hola a todos\n${seguidos}`, `Sorteo de fin de año\n${seguidos}`, `Hola, ${seguidos}`, `Hola ${seguidos}`])("%j: se saca y se dice cuál", (texto) => {
    const { texto: van } = leerLista(texto);
    expect(van).toBe(TODOS);
    expect(rotuloSacado(texto, van)).toBe("Asistentes");
  });
  it("con un nombre que no se conoce queda como se escribió, también detrás de un saludo", () => expect(leerLista("Hola, Asistentes Wayra Condori, Juan Pérez, María López").texto).toBe("Asistentes Wayra Condori, Juan Pérez, María López"));
  it("Participantes se dice si puede ser de un equipo, y si no, no", () => {
    expect(rotuloSacado("Participantes Unidos, Los Andes, Los Pumas", leerLista("Participantes Unidos, Los Andes, Los Pumas").texto)).toBe("Participantes");
    for (const texto of ["Participantes Ana, Beto, Carla", "Participantes: Unidos, Los Andes, Los Pumas", LISTA]) expect(rotuloSacado(texto, leerLista(texto).texto), texto).toBe("");
  });
});

it.each(["Ana y Beto", "Ana. Beto. Carla. Dani. Eva.", "Ana Beto Carla Dani Eva"])("%s se puede separar también con un renglón vacío antes o después", (texto) => {
  const van = separarPersonas(texto);
  expect(van).toContain("\n");
  for (const crudo of [`${texto}\n`, `\n${texto}`, `${texto}\r\n`]) {
    expect(separarPersonas(crudo)).toBe(van);
    expect(unRenglonDeVarias(crudo)).toBe(true);
  }
});
