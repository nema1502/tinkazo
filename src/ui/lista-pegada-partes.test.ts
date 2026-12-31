import { describe, expect, it } from "vitest";
import { leerLista, separarPersonas } from "./lista-pegada";

/** Un rótulo que se repite, las viñetas, la «a» de cada uno y las partes de un texto que no son de la gente (#593). */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i, m]) => `${m}: ${nombre(i)}`) };
}
const directo = (texto: string): { texto: string; tabla: null } => ({ texto, tabla: null });
const TRES = ["Ana Paz", "Beto Luna", "Carla Roca"], LISTA = TRES.join("\n");

describe("un rótulo largo en cada renglón sale de todos, o de ninguno", () => {
  const ROTULOS = ["Nombre del participante", "Tu nombre", "Su nombre", "Nombre del alumno", "Nombre del invitado", "Nombre Completo del Participante", "Nombre para el sorteo", "Participante nuevo", "Nombre(s)", "Nombre del alumno del colegio", "Participant name", "Your full name", "*Nombre del participante", "Anotados para hoy", "Lista nueva", "Nombre del equipo"];
  it.each(ROTULOS)("«%s:»", (rotulo) => {
    // Con dos, el primero se perdía entero.
    for (const nombres of [TRES, TRES.slice(0, 2), ["Wayra", "Inti"]]) expect(leerLista(nombres.map((n) => `${rotulo}: ${n}`).join("\n")), nombres.join()).toEqual(directo(nombres.join("\n")));
  });
  it("con los demás datos de cada uno", () => {
    expect(ventana("Nombre del participante: Ana Paz\nCelular: 70012345\nNombre del participante: Beto Luna\nCelular: 70012346")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["telefono: Celular: 70012345", "telefono: Celular: 70012346"] });
    expect(ventana("Nombre del participante: Ana Paz\nNombre de la empresa: Sol\nNombre del participante: Beto Luna\nNombre de la empresa: Mar")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["frase: Nombre de la empresa: Sol", "frase: Nombre de la empresa: Mar"] });
    expect(leerLista("Nombre del participante: Ana\nApellido del participante: Paz\nNombre del participante: Beto\nApellido del participante: Luna")).toEqual(directo("Ana Paz\nBeto Luna"));
    expect(leerLista("Nombre: Ana Paz\nNombre del invitado: Rosa Vega\nNombre: Beto Luna\nNombre del invitado: Eva Soto")).toEqual(directo("Ana Paz\nRosa Vega\nBeto Luna\nEva Soto"));
  });
  it("sin los dos puntos, el primero no es el encabezado de los demás", () => {
    expect(leerLista(TRES.map((n) => `Participante ${n}`).join("\n"))).toEqual(directo(LISTA));
    expect(leerLista("Participante Uno\nParticipante Dos")).toEqual(directo("Participante Uno\nParticipante Dos"));
  });
  it("con varias personas en cada uno son partes de la misma lista", () => expect(leerLista("Nombres de los participantes: Ana, Beto\nNombres de los participantes: Carla, Dani")).toEqual(directo("Ana\nBeto\nCarla\nDani")));
  it("también con nombres que no se conocen", () => expect(leerLista("Participantes: Wayra, Inti\nParticipantes: Tupac, Nina")).toEqual(directo("Wayra\nInti\nTupac\nNina")));
  it.each<[string, string[]]>([
    ["Participantes que pagaron: Ana Paz\nParticipantes que no pagaron: Beto Luna\nCarla Roca", TRES], ["Participantes: Ana Paz\nBeto Luna\nParticipantes nuevos: Carla Roca", TRES],
    ["Invitado de Ana: Beto Luna\nInvitado de Carla: Wayra Condori", ["Beto Luna", "Wayra Condori"]], ["Participantes: Ana Paz\nBeto Luna\nParticipantes deben traer: carnet", ["Ana Paz", "Beto Luna", "Participantes deben traer: carnet"]],
    ["Sorteo de Navidad: Ana Paz\nSorteo de Año Nuevo: Beto Luna", ["Sorteo de Navidad: Ana Paz", "Sorteo de Año Nuevo: Beto Luna"]],
  ])("%j: con rótulos distintos nadie se pierde", (texto, van) => expect(leerLista(texto)).toEqual(directo(van.join("\n"))));
  it("un rótulo con una cuenta no nombra a nadie", () => expect(leerLista("Participantes inscritos: 40\nParticipantes presentes: 32\nAna Paz\nBeto Luna")).toEqual(directo("Participantes inscritos: 40\nParticipantes presentes: 32\nAna Paz\nBeto Luna")));
  it("uno solo sigue siendo el título", () => expect(leerLista(`Nombre del participante: ${LISTA}`)).toEqual(directo(LISTA)));
});

describe("una lista con viñetas adentro de un correo", () => {
  it.each(["-", "•", "*", "–"])("«%s» no queda en los nombres aunque la firma sea más larga", (v) => {
    const firma = ["Nora Vega", "Gerente de ventas", "Sol y Mar", "70012345"];
    expect(ventana(["Buenas tardes, les paso la lista", "Participantes:", ...TRES.map((n) => `${v} ${n}`), "Saludos cordiales,", ...firma].join("\n"))).toEqual({
      van: TRES, aparte: ["frase: Buenas tardes, les paso la lista", "frase: Participantes:", "frase: Saludos cordiales,", ...firma.map((r) => `mensaje: ${r}`)],
    });
  });
  it("con el teléfono de cada uno en el medio tampoco", () => expect(ventana(`Hola\n${TRES.map((n, i) => `- ${n}\n7001234${i}`).join("\n")}\nSaludos,\nNora Vega`)?.van).toEqual(TRES));
  it.each(["- Ana\nBeto\nCarla\nDani", "Ana - Beto\n- Carla"])("%j: una sola queda como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("la «a» de cada uno no es de su nombre", () => {
  it.each<[string, string[]]>([
    ["anoten a Juan, a Pedro y a María", ["Juan", "Pedro", "María"]], ["Anoten a Juan, a Pedro, a María y a Rosa porfa", ["Juan", "Pedro", "María", "Rosa"]],
  ])("%s", (texto, van) => {
    expect(leerLista(texto)).toEqual(directo(van.join("\n")));
    expect(ventana(`Buenas! ${texto}`)?.van).toEqual(van);
  });
  it.each<[string, string]>([["anoten a Juan, a Pedro", "Juan\nPedro"], ["anoten a Wayra, a Inti y a Tupac", "Wayra\nInti\nTupac"]])("«%s»: si no se sabe, al separarlos tampoco queda", (texto, van) => {
    expect(separarPersonas(leerLista(texto).texto)).toBe(van);
  });
  it.each(["Agregá a Ana\nBeto", "Ana Paz y Beto Luna, a Dani"])("%j sigue como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("los premios y el orden del día, cuando la gente tiene su propio título", () => {
  it("quedan aparte, estén antes o después, con viñetas, números o nada", () => {
    for (const v of [(): string => "", (): string => "- ", (i: number): string => `${i + 1}. `]) {
      const con = (rs: readonly string[]): string => rs.map((r, i) => v(i) + r).join("\n"), cosas = ["Televisor", "Plancha", "Licuadora"], fuera = ["frase: Premios:", ...cosas.map((c) => `otraLista: ${c}`)];
      expect(ventana(`Premios:\n${con(cosas)}\nParticipantes:\n${con([...TRES, "Wayra"])}`)).toEqual({ van: [...TRES, "Wayra"], aparte: [...fuera, "frase: Participantes:"] });
      expect(ventana(`Participantes:\n${con([...TRES, "Wayra"])}\nPremios:\n${con(cosas)}`)).toEqual({ van: [...TRES, "Wayra"], aparte: ["frase: Participantes:", ...fuera] });
    }
    expect(ventana("Orden del día:\n- Lectura del acta\n- Informe económico\nAsistentes:\nAna Paz\nBeto Luna\nInti Cusi")).toEqual({ van: ["Ana Paz", "Beto Luna", "Inti Cusi"], aparte: ["frase: Orden del día:", "otraLista: Lectura del acta", "otraLista: Informe económico", "frase: Asistentes:"] });
  });
  it("quien se lee como alguien sigue marcado", () => expect(ventana("Participantes:\nAna Paz\nBeto Luna\nPremios:\nTelevisor\nCarla Roca")?.van).toEqual(TRES));
  it.each(["Premios\nAna Paz\nBeto Luna", "Menú\nAna Paz\nParticipantes\nBeto", "Los Invitados\nLos Tigres\nLos Pumas"])("%j: sin los dos títulos, nadie se aparta", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

describe("lo de arriba y lo de abajo", () => {
  it.each(["N° Nombre Firma", "No Nombre y apellido CI Firma", "No. Name Signature"])("las columnas de una hoja en un renglón: «%s»", (cabeza) => expect(ventana(`LISTA DE ASISTENCIA\n${cabeza}\n${LISTA}`)).toEqual({ van: TRES, aparte: ["frase: LISTA DE ASISTENCIA", `frase: ${cabeza}`] }));
  it.each(["See you there!", "See you on Friday!", "Hope to see you soon", "Los espero", "Las esperamos el viernes", "Te esperamos"])("la despedida «%s»", (cierre) => {
    expect(ventana(`${LISTA}\n${cierre}`)).toEqual({ van: TRES, aparte: [`frase: ${cierre}`] });
  });
  it("la invitación entera", () => expect(ventana(`You are invited!\n${LISTA}\nSee you there!`)).toEqual({ van: TRES, aparte: ["frase: You are invited!", "frase: See you there!"] }));
  it.each(["En la ciudad de Oruro, siendo las 19:00 se reunieron los socios", "Siendo las diez de la mañana se dio inicio a la reunión", "Siendo las 10:00 se reunieron"])("el párrafo de un acta: «%s»", (parrafo) => {
    expect(ventana(`${parrafo}\n${LISTA}\nSe levanta la sesión a horas 20:00.`)).toEqual({ van: TRES, aparte: [`frase: ${parrafo}`, "frase: Se levanta la sesión a horas 20:00."] });
    expect(ventana(`${parrafo}\n${LISTA}`)?.van).toEqual(TRES);
  });
  it.each([`${LISTA}\nLos Esperanza`, "See You\nAna\nBeto\nCarla"])("%j sigue como está", (texto) => expect(leerLista(texto)).toEqual(directo(texto)));
});

it("un texto enorme con rótulos, viñetas o títulos se lee en un momento", () => {
  const cada = (forma: (i: number) => string, n = 5000): string => Array.from({ length: n }, (_, i) => forma(i)).join("\n");
  const letras = (i: number): string => [...String(i)].map((c) => "abcdefghij"[Number(c)]).join("");
  const cosas = [
    cada((i) => `Nombre del ${letras(i % 2500)}: Ana Paz`), cada(() => "Nombre del participante: Ana Paz"), cada((i) => `- Ana ${i}`), `Premios:\n${cada((i) => `Tele ${i}`)}\nParticipantes:\n${cada((i) => `Ana ${i}`)}`,
    `anoten a Ana${", a Beto".repeat(5000)}`, `anoten a ${"a ".repeat(20000)}`, `${"-".repeat(40000)} Ana\nBeto`, `${" ".repeat(40000)}\nAna\nBeto`, `Nombre${" del".repeat(10000)}: Ana\nBeto`,
  ];
  const desde = performance.now();
  for (const c of cosas) leerLista(c);
  expect(performance.now() - desde).toBeLessThan(10_000);
});
