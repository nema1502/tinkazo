import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formasDeNombres } from "./formas-de-nombre";
import { NOMBRES_DIFICILES } from "./nombres-dificiles";

const una = (nombre: string) => formasDeNombres([nombre])[0]!;
const enJuego = (...lista: string[]): string[] => formasDeNombres(lista).map((f) => f.apellido);
const cortas = (...lista: string[]): string[] => formasDeNombres(lista).map((f) => f.inicial);

describe("los cuarenta nombres difíciles, con la lista entera cargada junta", () => {
  const formas = formasDeNombres(NOMBRES_DIFICILES.map(([nm]) => nm));
  it("son cuarenta", () => expect(NOMBRES_DIFICILES).toHaveLength(40));
  NOMBRES_DIFICILES.forEach(([nombre, juego, corta], i) => {
    it(`${nombre}: en el juego, ${juego}`, () => {
      expect(formas[i]!.entero).toBe(nombre);
      expect(formas[i]!.apellido).toBe(juego);
      expect(formas[i]!.inicial).toBe(corta ?? juego);
    });
  });
});

describe("los ocho nombres de la regla, cada uno solo", () => {
  for (const [entero, dos, uno, corta] of [
    ["María Fernanda Gutiérrez Villarroel", "María Gutiérrez Villarroel", "María Gutiérrez", "María G."],
    ["María Patricia Gutiérrez Peredo", "María Gutiérrez Peredo", "María Gutiérrez", "María G."],
    ["Juan Quispe Mamani", "Juan Quispe Mamani", "Juan Quispe", "Juan Q."],
    ["Ana Lucía Choque", "Ana Choque", "Ana Choque", "Ana C."],
    ["José Luis Mamani Condori", "José Mamani Condori", "José Mamani", "José M."],
    ["Juan Carlos de la Vega Rojas", "Juan de la Vega Rojas", "Juan de la Vega", "Juan V."],
    ["María de los Ángeles Flores Choque", "María Flores Choque", "María Flores", "María F."],
    ["Rosa Quispe de Mamani", "Rosa Quispe", "Rosa Quispe", "Rosa Q."],
  ] as const) {
    it(entero, () => expect(una(entero)).toEqual({ entero, dosApellidos: dos, apellido: uno, inicial: corta, conEmblema: corta }));
  }
});

describe("cómo se elige el primer apellido", () => {
  it("con cuatro palabras es la tercera, con tres la del medio y con dos la última", () => {
    expect(enJuego("María Fernanda Gutiérrez Villarroel")).toEqual(["María Gutiérrez"]);
    expect(enJuego("Juan Quispe Mamani")).toEqual(["Juan Quispe"]);
    expect(enJuego("Wara Condori")).toEqual(["Wara Condori"]);
  });
  it("con tres, si la del medio es un nombre de pila, el apellido es la última; las dudosas no cuentan", () => {
    expect(enJuego("Ana María Pérez", "Juan José Rojas", "JUAN CARLOS ARCE")).toEqual(["Ana Pérez", "Juan Rojas", "JUAN ARCE"]);
    for (const dudosa of ["Cruz", "Flores", "Paz", "Martín", "Santos"]) expect(enJuego(`Ana ${dudosa} Rojas`)).toEqual([`Ana ${dudosa}`]);
  });
  it("Laura y Rosario también son apellidos: a quien se llama así de apellido no se le pierde", () => {
    expect(enJuego("Juan Laura Mamani", "Beto Rosario Paz")).toEqual(["Juan Laura", "Beto Rosario"]);
    expect(enJuego("Nora Marcela Paz")).toEqual(["Nora Paz"]);
  });
  it("una inicial en el medio no es un apellido", () => {
    expect(enJuego("Juan C. Mamani")).toEqual(["Juan Mamani"]);
    expect(una("María Gutiérrez V.").apellido).toBe("María Gutiérrez");
  });
  it("los apellidos de varias palabras van juntos, con mayúsculas o sin ellas", () => {
    expect(enJuego("Juan Carlos de la Vega", "Ana De La Cruz Rojas", "Luis San Martín Arce", "Pedro dos Santos Lima", "Eva La Torre Paz")).toEqual([
      "Juan de la Vega", "Ana De La Cruz", "Luis San Martín", "Pedro dos Santos", "Eva La Torre",
    ]);
    expect(cortas("Juan Carlos de la Vega", "Luis San Martín Arce")).toEqual(["Juan V.", "Luis M."]);
  });
  it("del Carmen y de los Ángeles son nombre si después viene un apellido, y apellido si no viene nada", () => {
    expect(enJuego("Lucía del Carmen Rojas", "María del Rosario Choque Paz", "Carlos del Carmen")).toEqual(["Lucía Rojas", "María Choque", "Carlos del Carmen"]);
  });
  it("el apellido de casada no cuenta", () => {
    expect(enJuego("Ana Flores Vda. de Salinas", "Eva Arce viuda de Paz", "Rosa Quispe Flores de Mamani")).toEqual(["Ana Flores", "Eva Arce", "Rosa Quispe"]);
    expect(enJuego("Juan Carlos de Mesa")).toEqual(["Juan de Mesa"]);
  });
  it("la y entre apellidos", () => {
    expect(una("Juan Carlos Pérez y Rojas")).toMatchObject({ apellido: "Juan Pérez", dosApellidos: "Juan Pérez y Rojas" });
  });
  it("dos personas en un renglón no se acortan", () => {
    expect(enJuego("Ana y Luis", "Eva Flores y Luis Rojas")).toEqual(["Ana y Luis", "Eva Flores y Luis Rojas"]);
  });
});

describe("lo que no es nombre", () => {
  it("los tratamientos se sacan si detrás quedan dos palabras o más", () => {
    expect(enJuego("Dra. Ana Rojas", "Prof. Ing. Luis Paz Arce", "Don Beto", "Dr. Mario")).toEqual(["Ana Rojas", "Luis Paz", "Don Beto", "Dr. Mario"]);
  });
  it("los emojis, los números, los paréntesis y el apodo entre comillas quedan afuera", () => {
    expect(enJuego("🌸 Ana Rojas 🌸", "Nora Arce (Ventas)", "Beto Paz 70000001", "Eva Choque 5to B", 'Luis "Lucho" Vargas')).toEqual([
      "Ana Rojas", "Nora Arce", "Beto Paz", "Eva Choque", "Luis Vargas",
    ]);
  });
  it("el apodo de varias palabras entre comillas sale entero, y un apóstrofo no es una comilla", () => {
    expect(enJuego('Juan "El Toro" Pérez', "Ana «La Flaca» Ruiz Paz", "Luis “El 10” Rojas", '"El Toro" Beto Paz', "Nora 'La Jefa' O'Higgins", "Juan O'Higgins D'Angelo", 'Hugo "El Gran Jefe"')).toEqual([
      "Juan Pérez", "Ana Ruiz", "Luis Rojas", "Beto Paz", "Nora O'Higgins", "Juan O'Higgins", 'Hugo "El Gran Jefe"',
    ]);
    // Vuelve solo si es lo que separa a dos.
    expect(enJuego('Juan "El Toro" Pérez', 'Juan "El Flaco" Pérez')).toEqual(['Juan Pérez "El Toro"', 'Juan Pérez "El Flaco"']);
  });
  it("con una sola palabra de nombre el número es parte de quién es", () => {
    expect(enJuego("Persona 17", "Mesa 4", "12")).toEqual(["Persona 17", "Mesa 4", "12"]);
  });
  it("un grupo con su artículo adelante también es un grupo, y si no entra lo que se va es el artículo", () => {
    expect(una("El Club de Leones")).toMatchObject({ apellido: "El Club de Leones", inicial: "El Club de Leones" });
    expect(una("La Fraternidad de los Caporales")).toMatchObject({ apellido: "Fraternidad de los Caporales", inicial: "Fraternidad de los Caporales" });
    // «De la Cruz» y «La Torre» no son grupos.
    expect(una("Ana La Torre").apellido).toBe("Ana La Torre");
  });
  it("una palabra sola, un grupo y otro alfabeto van enteros, y un grupo largo se corta en una palabra entera", () => {
    expect(enJuego("Wara", "Club Deportivo San José", "Panadería El Trigal", "Δημήτρης Παπαδόπουλος")).toEqual([
      "Wara", "Club Deportivo San José", "Panadería El Trigal", "Δημήτρης Παπαδόπουλος",
    ]);
    expect(enJuego("Asociación de Comerciantes de la Feria")).toEqual(["Asociación de Comerciantes"]);
    expect(una("Familia Quispe Mamani").conEmblema).toBe("Familia Quispe");
  });
  it("el nombre de un equipo no se acorta nunca", () => {
    const nombre = "Tarijeños de la Luna Llena y del Sol Naciente";
    expect(formasDeNombres([nombre], (nm) => nm === nombre)[0]).toEqual({ entero: nombre, dosApellidos: nombre, apellido: nombre, inicial: nombre, conEmblema: nombre });
  });
});

describe("dos que se leen igual", () => {
  it("1. la inicial del segundo apellido", () => {
    expect(enJuego("María Fernanda Gutiérrez Villarroel", "María Patricia Gutiérrez Peredo")).toEqual(["María Gutiérrez V.", "María Gutiérrez P."]);
  });
  it("2. el segundo apellido entero, para todos, si a dos les queda la misma inicial", () => {
    expect(enJuego("María Gutiérrez Villarroel", "María Gutiérrez Vargas", "María Gutiérrez Peredo")).toEqual([
      "María Gutiérrez Villarroel", "María Gutiérrez Vargas", "María Gutiérrez Peredo",
    ]);
  });
  it("3. el segundo nombre de los hermanos", () => {
    expect(enJuego("José Luis Mamani Quispe", "José Miguel Mamani Quispe")).toEqual(["José Luis Mamani", "José Miguel Mamani"]);
  });
  it("4. el nombre entero", () => {
    expect(enJuego("Rosa Quispe de Mamani", "Rosa Quispe de Flores")).toEqual(["Rosa Quispe de Mamani", "Rosa Quispe de Flores"]);
  });
  it("5. un número, los dos, si son idénticos", () => {
    expect(enJuego("Juan Pérez", "Ana Rojas", "juan pérez")).toEqual(["Juan Pérez (1)", "Ana Rojas", "juan pérez (2)"]);
    expect(cortas("Juan Pérez", "Juan Pérez")).toEqual(["Juan P. (1)", "Juan P. (2)"]);
  });
  it("lo que se había sacado vuelve cuando es lo que separa", () => {
    expect(enJuego("Eva Choque 5to A", "Eva Choque 5to B")).toEqual(["Eva Choque 5to A", "Eva Choque 5to B"]);
    expect(cortas("Elena Condori", "Elena Condori 3")).toEqual(["Elena C.", "Elena C. 3"]);
  });
  it("en la forma con inicial, los que chocan se quedan en la larga", () => {
    expect(cortas("María Flores", "María Fernández", "Ana Rojas")).toEqual(["María Flores", "María Fernández", "Ana R."]);
    // Y donde ni esa entra, con su emblema al lado, los dos van con la inicial.
    expect(formasDeNombres(["María Flores", "María Fernández"]).map((f) => f.conEmblema)).toEqual(["María F.", "María F."]);
  });
  it("nadie queda igual a otro en ninguna lista, ni con cien parientes", () => {
    const pilas = ["José Luis", "José", "José Miguel", "María", "María Elena", "Ana"];
    const apellidos = ["Quispe Mamani", "Quispe Mendoza", "Quispe", "Mamani Quispe", "de la Vega Rojas", "Quispe de Mamani"];
    const lista = pilas.flatMap((p) => apellidos.map((a) => `${p} ${a}`));
    const f = formasDeNombres([...lista, ...lista.map((x) => `${x} (2)`), "José Q.", "Ana Quispe M."]);
    for (const forma of ["dosApellidos", "apellido", "inicial"] as const) {
      const vistas = f.map((x) => x[forma].toLowerCase().replace(/\./g, ""));
      const dos = vistas.filter((v, i) => vistas.indexOf(v) !== i);
      expect(dos, forma).toEqual([]);
    }
  });
});

describe("siempre", () => {
  const raros = ["", "   ", "()", "(3)", "de la", "y", "Dr.", "Ana de", "Ana y", "de la Cruz Juan", "Juan Vda. de Paz", "👨🏽‍🚀 Jorge", "-", "1", "A B C D E F", "Ana  \t Rojas", "San José", "Mª José Rojas", "J. Carlos Arce"];
  it("ningún texto tiene puntos suspensivos ni queda vacío, y las palabras salen del nombre", () => {
    const f = formasDeNombres([...raros, ...NOMBRES_DIFICILES.map(([nm]) => nm)]);
    f.forEach((x, i) => {
      const de = [...raros, ...NOMBRES_DIFICILES.map(([nm]) => nm)][i]!;
      for (const s of [x.dosApellidos, x.apellido, x.inicial]) {
        expect(s, de).not.toMatch(/…|\.\.\./u);
        if (de.trim()) expect(s.trim(), de).not.toBe("");
      }
      const propias = new Set(de.normalize("NFC").split(/\s+/u));
      for (const w of x.apellido.split(" ")) if (w && !/^\(\d+\)$/u.test(w) && !/^\p{Lu}\.$/u.test(w)) expect(propias.has(w), `${de}: ${w}`).toBe(true);
    });
  });
  it("sale solo de la lista: dos veces da lo mismo, y cambiar el orden no le cambia la forma a nadie", () => {
    const lista = NOMBRES_DIFICILES.map(([nm]) => nm);
    expect(formasDeNombres(lista)).toEqual(formasDeNombres(lista));
    const alReves = formasDeNombres([...lista].reverse()).reverse();
    expect(alReves).toEqual(formasDeNombres(lista));
  });
  it("con dos mil nombres tarda menos de un cuarto de segundo", () => {
    const base = NOMBRES_DIFICILES.map(([nm]) => nm);
    const lista = Array.from({ length: 2000 }, (_, i) => (i < 40 ? base[i]! : `${base[i % 40]} ${String.fromCharCode(65 + (i % 23))}${"abcdefghij"[Math.floor(i / 40) % 10]}`));
    formasDeNombres(lista.slice(0, 200));
    // Lo que trabajó el procesador en esto, y no lo que pasó en el reloj: con la máquina ocupada el reloj cuenta también lo de los demás.
    const antes = process.cpuUsage();
    formasDeNombres(lista);
    expect(process.cpuUsage(antes).user / 1000).toBeLessThan(250);
  });
  it("el módulo no importa nada", () => {
    expect(readFileSync(new URL("./formas-de-nombre.ts", import.meta.url), "utf8")).not.toMatch(/^import /mu);
  });
});
