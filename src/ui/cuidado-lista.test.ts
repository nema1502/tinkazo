import { describe, expect, it } from "vitest";
import { canonicalList } from "../protocol/canonical";
import { repartir } from "../participaciones";
import { arreglarComas, conCeros, conTextoTrasLaComa, conVariasComas, leerLista, moverCursor, muyCortos, nombresSinJuntar, repetidosDeLaLista } from "./cuidado-lista";

const CUENTA = `G${"A".repeat(55)}`;

describe("la coma de «Apellido, Nombre»", () => {
  it.each([
    ["Mamani Quispe, Juan", "Mamani Quispe Juan"],
    ["MAMANI QUISPE,JUAN CARLOS", "MAMANI QUISPE JUAN CARLOS"],
    ["  Ñáñez ,  Óscar  ", "Ñáñez Óscar"],
    ['"Mamani Quispe, Juan"', "Mamani Quispe Juan"],
    ["Mamani, Juan,,", "Mamani Juan"],
    ["1, Ana Quispe", "1 Ana Quispe"],
    ["José Torres, Jr.", "José Torres Jr."],
    ["Mamani, ‎Juan", "Mamani Juan"],
    ["Mamani, juan", "Mamani juan"],
    ["MAMANI QUISPE, juan", "MAMANI QUISPE juan"],
    ["Quispe, J.C.", "Quispe J.C."],
    ["Fernández, María de los Ángeles", "Fernández María de los Ángeles"],
    ["Quispe, Ana (2)", "Quispe Ana (2)"],
    ["Quispe, Ana 🎉", "Quispe Ana 🎉"],
  ])("%s pasa a %s", (antes, despues) => {
    expect(arreglarComas(antes)).toEqual({ texto: despues, n: 1, ejemplo: despues });
  });

  it.each([
    ["cuántas veces participa", "Ana Quispe, 3"],
    ["cuántas veces, con una equis", "Ana Quispe, x3"],
    ["un correo", "Ana Quispe, ana@example.org"],
    ["un correo con su rótulo", "Ana Quispe, correo ana@example.org"],
    ["un teléfono", "Ana Quispe, 70012345"],
    ["un teléfono con su rótulo y espacios", "Ana Quispe, cel. 700 12 345"],
    ["un documento", "Ana Quispe, CI 4567890 LP"],
    ["una dirección", "Ana Quispe, calle Sucre 214"],
    ["un enlace", "Ana Quispe, instagram.com/ana"],
    ["la cuenta de un equipo, antes", `${CUENTA}, Los Cóndores`],
    ["la cuenta de un equipo, después", `Los Cóndores, ${CUENTA}`],
    ["un documento corto", "Ana Quispe, CI 1234"],
    ["una fecha con mes y año", "Ana Quispe, mayo de 1990"],
    ["un usuario con número o guion bajo", "Ana Quispe, ana_q92"],
    ["un usuario en minúsculas", "Ana Quispe, anaquispe"],
    ["un usuario con punto", "Ana Quispe, quispe.ana"],
    ["un correo dicho con letras", "Ana Quispe, arroba anaq"],
    ["un estado", "Ana Quispe, Confirmada"],
    ["un estado en inglés", "Ana Quispe, Pending"],
    ["una ciudad", "Ana Quispe, La Paz"],
    ["una ciudad sin tilde", "Ana Quispe, POTOSI"],
    ["un lugar de estudio", "Ana Quispe, Colegio Don Bosco"],
    ["un cargo", "Luis, Gerencia"],
    ["una frase", "Rosa, soy de la sucursal"],
    ["una mesa y su silla", "Mesa 4, silla 2"],
    ["dos comas con texto", "Pérez, Ana, La Paz"],
    ["dos comas y un número", "Pérez, Ana, 2"],
    ["una coma al final, mientras se escribe", "Mamani Quispe, "],
    ["una coma adelante", ", Juan"],
    ["punto y coma", "Mamani; Juan"],
    ["un tabulador", "Mamani\tJuan"],
    ["una cuenta sola", CUENTA],
    ["sin coma", "Ana Quispe"],
  ])("no toca %s", (_que, renglon) => {
    expect(arreglarComas(renglon)).toEqual({ texto: renglon, n: 0, ejemplo: "" });
  });

  it("pasarla dos veces da lo mismo", () => {
    const texto = 'Mamani, Juan\n"Rojas, Rosa"\nAna, 3\nBeto, 70012345\nPérez, Ana, 2\n\nMesa 1, silla 2,\nNora Paz, Pagado\nBeto, Illimani';
    const una = arreglarComas(texto).texto;
    expect(arreglarComas(una)).toEqual({ texto: una, n: 0, ejemplo: "" });
  });

  it("un texto sin nada que arreglar sale idéntico, con sus finales de renglón", () => {
    expect(arreglarComas("Ana, 3\r\nBeto\r\n").texto).toBe("Ana, 3\r\nBeto\r\n");
  });

  it("la misma persona con dos estados sigue siendo una, y se dice", () => {
    const texto = "Ana Quispe, Confirmada\nBeto Rojas, Pagado\nAna Quispe, Pendiente";
    expect(leerLista(texto)).toEqual(["Ana Quispe", "Beto Rojas"]);
    expect(repetidosDeLaLista(arreglarComas(texto).texto).distintos).toEqual([{ nombre: "Ana Quispe", renglones: 2 }]);
  });

  it("una columna que repite unos pocos grupos entre personas distintas no es un nombre, aunque no se la conozca", () => {
    const texto = "Ana Quispe, Aymaras\nBeto Rojas, Quechuas\nCarla Flores, Aymaras\nNora Vargas, Quechuas";
    expect(arreglarComas(texto).n).toBe(0);
    expect(leerLista(texto)).toEqual(["Ana Quispe", "Beto Rojas", "Carla Flores", "Nora Vargas"]);
  });

  it("los hermanos con nombres que se repiten entre familias son cada uno una persona", () => {
    expect(leerLista("Mamani, Juan\nMamani, Rosa\nQuispe, Juan\nQuispe, Rosa")).toEqual(["Mamani Juan", "Mamani Rosa", "Quispe Juan", "Quispe Rosa"]);
  });

  it("quien ya está solo o con un número no pasa a ser dos por otro renglón con texto", () => {
    expect(leerLista("Ana Quispe, 3\nAna Quispe, Illimani")).toEqual(["Ana Quispe"]);
    expect(leerLista("Ana Quispe\nAna Quispe, Illimani")).toEqual(["Ana Quispe"]);
    expect(leerLista("Mamani, 2\nMamani, Juan\nMamani, Rosa")).toEqual(["Mamani", "Mamani Juan", "Mamani Rosa"]);
  });

  it("treinta personas con los mismos apellidos son treinta, y hoy la lista canónica deja una", () => {
    const padron = Array.from({ length: 30 }, (_, i) => `MAMANI QUISPE, PERSONA ${String.fromCharCode(65 + Math.floor(i / 6))}${String.fromCharCode(65 + (i % 6))}`).join("\n");
    expect(canonicalList(padron)).toHaveLength(1);
    expect(leerLista(padron)).toHaveLength(30);
  });

  it("las participaciones se reparten igual que siempre, y quien tiene coma y nombre no se junta con otro", () => {
    const texto = arreglarComas("Ana Quispe, 2\nMamani, Juan\nMamani, Rosa").texto;
    expect(repartir(texto)?.split("\n")).toEqual(["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Mamani Juan", "Mamani Rosa"]);
  });
});

describe("lo que la lista junta", () => {
  it("separa lo que estaba igual de lo que cambia después de la coma", () => {
    expect(repetidosDeLaLista("Ana\nAna\n Ana \nBeto")).toEqual({ iguales: 2, distintos: [] });
    expect(repetidosDeLaLista("Ana, 70012345\nAna, 70012346\nAna, 70012346\nBeto,\nBeto")).toEqual({
      iguales: 2,
      distintos: [{ nombre: "Ana", renglones: 2 }],
    });
    expect(repetidosDeLaLista("Ana\nBeto\n7\n7")).toEqual({ iguales: 0, distintos: [] });
  });

  it("los nombres sin juntar conservan los dos iguales", () => {
    expect(nombresSinJuntar("Nora\nMamani, Juan\nNora\n7\n")).toEqual(["Nora", "Mamani Juan", "Nora"]);
  });

  it("los renglones con varias comas y texto, no los de números ni los de una cuenta", () => {
    expect(conVariasComas(`Ana, Nora, Beto\nCarla, 3, 4\n${CUENTA}, Los Cóndores, La Paz\nBeto, Rojas,`)).toEqual(["Ana"]);
  });
});

describe("los renglones de un solo carácter", () => {
  it("se cuentan todos y se nombran una vez", () => {
    expect(muyCortos("1\n2\n2\n10\nA\n\nAna")).toEqual({ n: 4, cuales: ["1", "2", "A"] });
    expect(muyCortos("Ana\nB", 1)).toEqual({ n: 0, cuales: [] });
  });

  it("los números de una cifra llevan un cero adelante, y lo demás queda igual", () => {
    expect(conCeros("1\n 9 \n10\n7, 3\n3 Marías\nA\n0")).toBe("01\n 09 \n10\n07, 3\n3 Marías\nA\n00");
    expect(conCeros(conCeros("7"))).toBe("07");
  });
});

describe("lo que queda detrás de la coma", () => {
  it("se cuentan los renglones con texto que no es un nombre, sin los números, los correos ni las dos comas", () => {
    const texto = "Ana, Pagado\nBeto, 3\nNora, nora@example.org\nCarla, La Paz,\nLuis, Uno, Dos\nDiego";
    expect(conTextoTrasLaComa(texto)).toEqual(["Ana", "Carla"]);
  });
});

describe("el cursor cuando cambian unos renglones", () => {
  it("sigue en el mismo renglón y en la misma letra", () => {
    const antes = "1\n2\nAna Quispe";
    const despues = conCeros(antes);
    expect(moverCursor(antes, despues, 0)).toBe(0);
    expect(moverCursor(antes, despues, 1)).toBe(2);
    expect(moverCursor(antes, despues, 7)).toBe(9);
    expect(moverCursor(antes, despues, antes.length)).toBe(despues.length);
  });
});
