// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseTable } from "./csv";
import { buildList, initialState, listOpts } from "./quienes-entran";
import { enRenglones, leerLista, noEsNombre, personaPorColumna, separarPersonas, sinDibujos, unRenglonDeVarias } from "./lista-pegada";
import { nuevosPara, quitarDeLaLista, sumarALaLista } from "./momentos/sumar-lista";
import { variasPorResponder } from "./pregunta-comas";

/** Lo que propone la ventana y lo que deja aparte, o null si la lista entra sin ventana (#593). */
function ventana(texto: string): { van: string[]; aparte: string[] } | null {
  const { tabla } = leerLista(texto);
  if (!tabla) return null;
  const nombre = (i: number): string => tabla.rows[i]?.[0] ?? "";
  return { van: tabla.rows.map((_, i) => i).filter((i) => !tabla.aparte?.has(i)).map(nombre), aparte: [...(tabla.aparte ?? [])].map(([i]) => nombre(i)) };
}

describe("una marca que dice algo de alguien no se borra", () => {
  it.each(["Ana Paz ✅\nBeto Ruiz ❌\nCarla ✅", "Ana Paz\nBeto Ruiz ❌\nCarla", "✅ Ana Paz\n⏳ Beto Ruiz\n🚫 Carla", "Ana Paz 🎟️🎟️\nBeto Ruiz 🎟️\nCarla 🎟️", "Ana Paz 💰\nBeto Ruiz\nCarla", "Ana Paz ❌"])("%j queda como estaba", (texto) => {
    expect(sinDibujos(texto)).toBe(texto);
  });

  it("la que llevan todos es un adorno, y los demás dibujos también", () => {
    expect(sinDibujos("Ana Paz ✅\nBeto Ruiz ✅\nCarla ✅")).toBe("Ana Paz\nBeto Ruiz\nCarla");
    expect(sinDibujos("Ana Paz 🎉\nBeto Ruiz ❌\nCarla 🌸")).toBe("Ana Paz\nBeto Ruiz ❌\nCarla");
    expect(ventana("Lista para el sorteo 🎁\n1. Ana Paz ✅\n2. Beto Ruiz ❌\n3. Carla 🎉\nGracias 🙏")).toEqual({ van: ["Ana Paz ✅", "Beto Ruiz ❌", "Carla"], aparte: ["Lista para el sorteo", "Gracias"] });
  });
});

describe("al sumar, los que ya estaban cuentan", () => {
  it("quien se distingue solo por su dibujo no se funde con quien ya estaba", () => {
    expect(sinDibujos("Ana Paz 🌸", "Ana Paz\nBeto")).toBe("Ana Paz 🌸");
    expect(sinDibujos("Ana Paz 🌸\nCarla 🎉\nDani 🎉", "Ana Paz\nBeto")).toBe("Ana Paz 🌸\nCarla\nDani");
  });
  it("la misma lista pegada otra vez, con alguien más, no duplica a nadie", () => {
    const lista = "Ana Paz 🌸\nBeto 🎉\nCarla 🎁";
    expect(sinDibujos(`${lista}\nDani 🚀`, sinDibujos(lista))).toBe("Ana Paz\nBeto\nCarla\nDani");
    expect(sinDibujos("Ana 🌸\nBeto 🎉\nCarla 🎁", "Ana 🌸\nBeto\nCarla")).toBe("Ana 🌸\nBeto\nCarla");
  });
  it("el segundo del mismo apellido entra, y destildarlo lo saca. Se cuenta recién cuando se responde por su coma, como en la lista que se sella", () => {
    const base = "Mamani, Juan", nueva = "Mamani, Rosa\nQuispe, Ana";
    expect(sumarALaLista(base, nueva)).toEqual({ texto: `${base}\n${nueva}`, sumados: 1 });
    expect(nuevosPara(base, nueva).size).toBe(2);
    expect(quitarDeLaLista(`${base}\n${nueva}`, new Set(["Mamani, Rosa"]))).toEqual({ texto: "Mamani, Juan\nQuispe, Ana", quitados: 1 });
    expect(nuevosPara("Ana Paz", "Ana Paz, 3\nAna Paz").size).toBe(0);
  });
});

describe("lo que rodea a los nombres", () => {
  it.each(["anoten a Ana, Beto, Karen porfa 🙏", "Ana, Beto, Karen please!", "Ana, Beto y Karen, porfa"])("%s: el pedido no queda en el último nombre", (texto) => {
    expect(enRenglones(texto).split("\n")).toEqual(["Ana", "Beto", "Karen"]);
    expect(ventana(`Buenas, ${texto}`)?.van).toEqual(["Ana", "Beto", "Karen"]);
  });
  it.each(["Holaaa", "Holis!", "Feliz Navidad", "Feliz Navidad a todos 🎄", "Felices fiestas"])("%s arriba del título no es una persona", (saludo) => {
    expect(ventana(`${saludo}\nLista para el sorteo\n1. Ana Paz\n2. Beto Luna`)?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
  it.each(["Guest list", "Confirmados ✅", "Anótense para el sorteo 👇", "¿Quiénes van? 🙋", "Gran sorteo", "Who's in?", "Participantes (4)", "Sorteo de Navidad, 24 de diciembre"])("%s es un título", (titulo) => {
    expect(ventana(`${titulo}\nAna Paz (yo)\nBeto Luna\nCarla`)).toEqual({ van: ["Ana Paz", "Beto Luna", "Carla"], aparte: [sinDibujos(titulo).replace(" ✅", "")] });
  });
  it("también encima de correos", () => {
    expect(ventana("Lista de invitados\nana@example.org\nbeto@example.org")?.van).toEqual(["ana@example.org", "beto@example.org"]);
    expect(ventana("Lista de invitados\nAna Paz\nana@example.org\nBeto Luna\nbeto@example.org")?.van).toEqual(["Ana Paz", "Beto Luna"]);
  });
  it("un dibujo suelto al final queda aparte, y una lista de dibujos entra entera", () => {
    expect(ventana("Ana Paz\nBeto Luna\n👍")).toEqual({ van: ["Ana Paz", "Beto Luna"], aparte: ["👍"] });
    expect(ventana("🦊\n🐻\n🐼")).toBeNull();
  });
  it("los botones de un comentario en un solo renglón no son nadie", () => {
    const botones = "Me gusta \u00b7 Responder \u00b7 2 h";
    expect(noEsNombre(botones)).toBe(true);
    expect(ventana(`Ana Paz\n${botones}\nBeto Luna\n${botones}`)?.van).toEqual(["Ana Paz", "Beto Luna"]);
    expect(noEsNombre("Ana | Beto")).toBe(false);
  });
});

describe("nadie cambia de nombre ni queda afuera sin que se diga", () => {
  it.each(["Alumnos Unidos, Los Andes, Bolívar", "Estudiantes de La Plata, Boca, River", "Asistentes Sociales, Los Andes, Tigres", "Guests United, Reds, Blues", "Students FC, Reds, Blues", "Buenos Días Oruro, Los Andes, Tigres"])("%s: el primero es un equipo", (texto) => {
    expect(enRenglones(texto)).toBe(texto);
    expect(separarPersonas(texto).split("\n")).toEqual(texto.split(", "));
  });
  it("en una lista con su título entran los que en el cuadro son dos", () => {
    const texto = "Lista para el sorteo\nJosé Paz\nJose Paz\nAna Luna\nANA LUNA\nGracias", { tabla } = leerLista(texto);
    if (!tabla) throw new Error("tenía que abrir la ventana");
    const s = initialState(tabla, "");
    expect(buildList(tabla, 0, s.picked, listOpts(s)).names).toEqual(["José Paz", "Jose Paz", "Ana Luna", "ANA LUNA"]);
  });
  it("a quien alguien anota por otro en un chat se lo ve, sin marcar", () => {
    const chat = "[10:21, 24/12/2026] Karen: Anoten a Beto Ruiz y Carla Paz\n[10:22, 24/12/2026] Dani: yo, gracias Karen\n[10:23, 24/12/2026] Eva: yo y mi mamá Rosa Luna\n[10:24, 24/12/2026] Gabi: Fito Soria, Nora Paz";
    expect(ventana(chat)).toEqual({ van: ["Karen", "Dani", "Eva", "Gabi"], aparte: ["Beto Ruiz", "Carla Paz", "Rosa Luna", "Fito Soria", "Nora Paz"] });
  });
  it.each(["2026年12月24日 10:21 - 王芳: 我\n2026年12月24日 10:22 - 李伟: 我也要", "[2026/12/24 上午10:21] 王芳: 我\n[2026/12/24 上午10:22] 李伟: 我也要"])("un chat de un teléfono en otro idioma: %j", (chat) => expect(ventana(chat)?.van).toEqual(["王芳", "李伟"]));
  it("un chat con las cifras del árabe", () => expect(ventana("٢٤/١٢/٢٠٢٦، ١٠:٢١ ص - أحمد: أنا\n٢٤/١٢/٢٠٢٦، ١٠:٢٢ ص - سارة: أنا")?.van).toEqual(["أحمد", "سارة"]));
});

describe("Son varias personas separa personas", () => {
  it("los datos de una sola quedan con ella", () => {
    expect(separarPersonas("Ana Paz, La Paz, Bolivia\nBeto Ruiz, Carla Luna, Dani Soria")).toBe("Ana Paz, La Paz, Bolivia\nBeto Ruiz\nCarla Luna\nDani Soria");
    expect(separarPersonas("Ana Paz, Contadora, Banco Sol\nBeto, Carla, Dani")).toBe("Ana Paz, Contadora, Banco Sol\nBeto\nCarla\nDani");
    expect(variasPorResponder("Ana Paz, La Paz, Bolivia")).toEqual([]);
  });
  it("se ofrece también sin comas, y nada se parte solo", () => {
    for (const [texto, van] of [["Ana Paz y Beto Luna", 2], ["Ana Paz y Beto Luna y Carla Soria", 3], ["Ana Beto Carla Dani Eva", 5]] as const) {
      expect(leerLista(texto)).toEqual({ texto, tabla: null });
      expect(unRenglonDeVarias(texto), texto).toBe(true);
      expect(separarPersonas(texto).split("\n"), texto).toHaveLength(van);
    }
    for (const texto of ["José Ortega y Gasset", "Juan Carlos Mamani Quispe", "Los Tigres del Norte"]) expect(unRenglonDeVarias(texto), texto).toBe(false);
  });
  it("una planilla de una sola columna no pregunta cuántas personas son", () => {
    for (const texto of ["Ana Paz,,\nBeto Luna,,\nCarla Soria,,", "Ana Paz\t\t\t\nBeto Luna\t\t\t"]) {
      const t = parseTable(texto);
      expect(t && personaPorColumna(t), texto).toBe(false);
    }
    const varias = parseTable("Ana Paz,Beto Luna,Carla Soria\nDani,Eva,Fito");
    expect(varias && personaPorColumna(varias)).toBe(true);
  });
});
