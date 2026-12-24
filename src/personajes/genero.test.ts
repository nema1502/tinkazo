import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { leerNombre, type Lectura } from "./genero";
import { DE_QUIEN, QUE_ES } from "./nombres";

const lee = (nombre: string): Lectura => leerNombre(clave(nombre) ?? "");
/** Que todos los de la lista, separados por comas, se lean así. Si falla, dice cuáles no. */
const como = (esperado: Lectura, lista: string): void => {
  expect(lista.split(",").map((n) => n.trim()).filter((n) => lee(n) !== esperado)).toEqual([]);
};

describe("qué se lee en un nombre", () => {
  it("lee a casi cualquiera, con su apellido o sin él", () => {
    como("f", "Andrea Rojas, María José Vargas, Guadalupe Flores, Ma. Elena Rojas, Lic. Carla Vargas, Noemí Calle, Ruth Apaza, Carmen Ticona, Nicole Rojas, Lourdes Vargas, Valentina Camargo, Marlene Pardo, Yaneth Serrano, Jhoselin Franco, Shirley Bazán, Mariel, Yalile, Karen, Rosario Mamani, Wara Condori");
    como("m", "José María Quispe, René Apaza, Ing. Marco Rojas, DIEGO ROJAS, Mateo Choque, Santiago Blanco, Thiago Luna, Wilmer Zapata, Efraín Bravo, Jhon Mamani, Kevin Choque, Juan Pablo Ríos, Ramiro Rojas Poma, Limber Mamani, Grover Choque, Tupac Mamani, Alex Torrez");
  });

  it("lee los que terminan como los del otro", () => {
    como("f", "Nicol Quispe, Nikol, Karol Daniela Rojas, Mayerlin, Meybol, Allison, Allyson, Madelein, Rachel, Lauren, Itziar, Rocío, Rosio, Consuelo Vargas, Ester, Flor");
    como("m", "Elías Gómez, Joshua Mendoza, Wesley Santos, Stanley Quispe, Bradley Vargas, Keneth Rojas, Seth Rojas, Julen García, Gorka Pérez, Kepa Ruiz, Gaizka, Borja, Luiz Silva, Jesús, Gael");
  });

  it("lee los apodos, y a papá, mamá y los abuelos", () => {
    como("f", "Vicky, Susy, Rosy Quispe, Chayo, Flo Rojas, Fio, Angie, Ruthy, Lupe Mamani, Vero, Vero Rojas, ROJAS VERO, Charo Quispe, Chio, Mamá, Mami, Abuela, Tía Rosa");
    como("m", "beto, Jhonny, Freddy Choque, Henry, Eloy Vargas, Quique, Josema, Pepe, Nando, Memo, Juanma, Santy, Mati, Papá, Tata, Abuelo, Tío Juan, Atahualpa, Huayna Mamani, Ollanta");
  });

  it("si alguien se anota con el apellido adelante, lee el nombre que va después", () => {
    como("m", "QUISPE MAMANI JUAN CARLOS, MAMANI JUAN, LAURA MAMANI EDWIN, Zapata Santiago, Ochoa Choque Leonardo, Ruiz Santiago, Arias Thiago, Mora Santiago, Huaman Mateo, Ticonipa Huaylla Brayan, Mollinedo Arteaga Jhon, Tola Wilson, Luna Benjamín, Balderrama Mateo");
    como("f", "QUISPE MAMANI MARIA, JIMENEZ ROJAS ROSA, Camargo Valentina, Bravo Mariana, Mamani Condori Yhoselin, Condarco Villegas Nancy, Franco Victoria, Colque Shirley");
    // Un apellido no se toma por nombre, tampoco cuando va solo.
    como("", "MEDINA QUISPE, Cruz Choque, Flores, Mendoza, Rocha, Quispe, Vargas");
  });

  it("después de un título puede venir el nombre o el apellido", () => {
    como("m", "Univ. Flores Mamani Kevin, Lic. Vargas Juan, Ing. Mayta Pedro, Lic. Ing. Mora Juan, Lic. Juan, Dr. García Luis");
    como("f", "Lic. Carla Vargas, Ing. Rojas Mamani Ana, Prof. Mamani Rosa, Lic. María, M.Sc. Maria Perez, Ph.D. Ana Rojas");
    // Con el apellido y nada más, algunos títulos ya dicen de quién es y los otros no.
    como("", "Dr. García, Lic. Flores, Ing. Mendoza, Dr. Souza, Univ. Quispe, Lic.");
    como("m", "Sr. Flores, Don Flores, Sr. Mora, Don Omar");
    como("f", "Sra. Rojas, Srta. Condori, Doña Quispe, Dra. Ruiz, Profa. Mamani, Seño Betty, Sra. de Pérez");
  });

  it("una inicial no dice nada", () => {
    como("", "A. Quispe, Quispe Mamani A., Condori C., O. Vargas, M. A. Rojas, J");
    como("f", "Ana M., María J. Quispe, Laura M., Valentina R., Mariana S., Ana P., Sofía");
    como("m", "Juan C. Mamani, Quispe M. Juan, Andrés M., Santiago R., Martín S., Mateo C., Franco L.");
  });

  it("cuando no está claro no contesta, y nunca dice lo contrario", () => {
    como("", "Inti Mamani, Gaby, Dani, Cris, Ale, Noah Pérez, Luca Rossi, Mayta Santiago, Souza Davi, Laruta Erick, Marco Paz, Joseth Mamani, Josseth, Jhoseth");
  });

  it("dos que se llaman igual se leen igual, y el número de la planilla no cuenta", () => {
    como("m", "Juan Pérez (2), 14. Juan Pérez, 3) JUAN PEREZ");
    como("f", "Ana Quispe (12), 7 - Ana Quispe");
  });

  it("no contesta por una mesa, una cuenta ni una pareja", () => {
    como("", "Mesa 4, Mesa cuatro, @maria_lp, Equipo Rojo, Familia Quispe, Los del fondo, Las Marías, Ana y Luis, Ana & Luis, ana@example.org");
  });

  it("no contesta en otro alfabeto, con emojis ni con cualquier cosa rara, y no se traba con una palabra larguísima", () => {
    como("", "王芳, Анна, محمد, 🔥🔥🔥, __proto__, toString, hasOwnProperty, -, 1234");
    expect(leerNombre("")).toBe("");
    // Con una expresión que se repite sobre sí misma, cada uno de estos tardaría minutos.
    for (const largo of ["x", "de ", "de la ", "1", " ", "(1) ", "de", "lic ", "a "]) expect(typeof lee(`${largo.repeat(100_000)}!`)).toBe("string");
  });
});

describe("la tabla", () => {
  it.each([["de quién es un nombre", DE_QUIEN, ["f", "m", ""]], ["si es nombre o apellido", QUE_ES, ["a", "p", ""]]] as const)("%s: finales bien escritos, sin repetir y no más largos de lo que se mira", (_, tabla, clases) => {
    expect(Object.keys(tabla)).toEqual(clases);
    const finales = Object.values(tabla).flatMap((t) => t.split(" "));
    expect(finales.filter((f) => !/^\^?[a-z]{1,20}$/.test(f))).toEqual([]);
    expect(new Set(finales).size).toBe(finales.length);
  });
});
