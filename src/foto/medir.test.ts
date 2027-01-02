import { describe, expect, it } from "vitest";
import { medidorDePrueba } from "./letra-de-prueba";
import { COLOR, contraste, encajar, enElHueco, letraSobre, NOMBRE, partir, PREMIO } from "./medir";
import { abreviados, brevesDeLaFoto, masCortos, deLargoACorto, nombreBreve, nombresBreves } from "./nombres";

const medir = medidorDePrueba();
const nombre = (texto: string, w = 936, h = 500): { tam: number; renglones: string[] } => encajar(medir, texto, w, h, { tope: 250, piso: 56, maximo: 6, alto: 0.96, letra: NOMBRE });

describe("la letra más grande que entra", () => {
  it("usa los renglones que la dejan más grande, y entra de verdad", () => {
    const c = nombre("Gabriela Flores");
    expect(c.renglones).toEqual(["Gabriela", "Flores"]);
    for (const r of c.renglones) expect(medir(r, NOMBRE) * c.tam).toBeLessThanOrEqual(936);
    expect(c.tam * 0.96 * 2).toBeLessThanOrEqual(500);
    // Un píxel más y ya no entra.
    expect(Math.max(...c.renglones.map((r) => medir(r, NOMBRE) * (c.tam + 1)), (c.tam + 1) * 0.96 * 2 * (936 / 500))).toBeGreaterThan(936);
  });

  it("no baja un renglón por poca cosa: queda un apellido solo abajo", () => {
    // Con poco alto, en un renglón y en dos la letra queda casi igual.
    expect(nombre("Ana Paz", 936, 250).renglones).toEqual(["Ana Paz"]);
  });

  it("ningún renglón termina en una palabra que se lee con la que sigue, si la letra no baja mucho", () => {
    expect(nombre("Nora de la Cruz del Río").renglones.every((r) => !/ (de|la|del)$/.test(r))).toBe(true);
    expect(partir(medir, "Una canasta familiar con vino, quesos y un vale de la tienda", 936, 60, PREMIO).every((r) => !/ (con|y|un|de|la)$/.test(r))).toBe(true);
  });

  it("una palabra que no entra con la letra más chica se parte con guion, y lo que entra no se parte nunca", () => {
    const c = nombre("Pneumonoultramicroscopicsilicovolcanoconiosis Ana");
    expect(c.tam).toBeGreaterThanOrEqual(56);
    expect(c.renglones.join(" ").replace(/- /g, "")).toBe("Pneumonoultramicroscopicsilicovolcanoconiosis Ana");
    expect(nombre("Maximiliana Villavicencio").renglones).toEqual(["Maximiliana", "Villavicencio"]);
  });

  it("una palabra que hay que partir no separa lo que se lee como una sola letra: un emoji compuesto, una letra con su tilde", () => {
    const familia = "👨‍👩‍👧";
    const c = nombre(familia.repeat(30), 500);
    expect(c.renglones.length).toBeGreaterThan(1);
    for (const r of c.renglones) expect(r.replace(/-$/, "")).toMatch(new RegExp(`^(?:${familia})+$`, "u"));
    // La tilde suelta (una letra y su marca aparte) queda con su letra.
    const conMarca = "á".repeat(60);
    for (const r of nombre(conMarca, 500).renglones) expect(r.replace(/-$/, "")).toMatch(/^(?:á)+$/u);
  });

  it("si con los renglones de siempre no llega al piso, usa los que hagan falta", () => {
    const largo = Array.from({ length: 14 }, (_, i) => `Apellido${"abcdefghijklmn"[i]}`).join(" ");
    const c = nombre(largo, 500, 900);
    expect(c.tam).toBeGreaterThanOrEqual(56);
    expect(c.renglones.length).toBeGreaterThan(6);
    expect(c.renglones.join(" ")).toBe(largo);
  });

  it("partir con la letra fija usa los menos renglones", () => {
    expect(partir(medir, "Dos entradas al cine", 936, 44, PREMIO)).toEqual(["Dos entradas al cine"]);
    expect(partir(medir, "", 936, 44, PREMIO)).toEqual([]);
  });
});

describe("el color de una empresa", () => {
  it("la letra es la que más se lee: oscura sobre un color claro, crema sobre uno oscuro", () => {
    expect(letraSobre("#17c3b2")).toBe(COLOR.tinta);
    expect(letraSobre("#8f1d3f")).toBe(COLOR.crema);
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21);
  });

  it("un logo entra entero en su hueco, con su forma", () => {
    expect(enElHueco(1, 200, 178)).toEqual({ w: 178, h: 178 });
    expect(enElHueco(2, 200, 178)).toEqual({ w: 200, h: 100 });
    expect(enElHueco(0.5, 200, 178)).toEqual({ w: 89, h: 178 });
  });
});

describe("el primer nombre y el primer apellido", () => {
  it.each([
    ["Ana", "Ana"],
    ["Ana Quispe", "Ana Quispe"],
    ["Ana Quispe Mamani", "Ana Quispe"],
    ["María José Gutiérrez", "María Gutiérrez"],
    ["Juan Carlos Condori Choque", "Juan Condori"],
    ["María Fernanda de los Ángeles Justiniano Peña", "María Justiniano"],
    ["Nora de la Cruz Paz", "Nora de la Cruz"],
    ["Beto del Río", "Beto del Río"],
    ["  Ana   Paz  ", "Ana Paz"],
    // El apellido compuesto no se come al primero: la foto de este decía Maximiliano de Córdova.
    ["Maximiliano Fernández de Córdova Aramayo", "Maximiliano Fernández de Córdova"],
    ["María de los Ángeles Guadalupe Fernández de Córdova y Aramayo", "María Fernández de Córdova"],
    ["Rosa Quispe de Mamani", "Rosa Quispe"],
    ["Nora Lucía Terrazas y Pinto", "Nora Terrazas"],
    ["Ana Laura Quispe", "Ana Laura Quispe"],
    ["Juan Laura Mamani", "Juan Laura Mamani"],
    ["Nora Marcela Paz", "Nora Paz"],
    ["María Rosario Choque", "María Rosario Choque"],
    // No se sabe si la del medio es otro nombre o el apellido: va entero, y el apellido no se pierde.
    ["José Martín Quispe", "José Martín Quispe"],
    ["Ana Victoria Condori", "Ana Victoria Condori"],
    // Tampoco con un apellido de varias palabras, un tratamiento, un emoji o algo entre paréntesis.
    ["José Martín de la Vega", "José Martín de la Vega"],
    ["Ana Victoria de la Cruz", "Ana Victoria de la Cruz"],
    ["José Martín Quispe 🎉", "José Martín Quispe"],
    ["Dr. José Martín Quispe", "José Martín Quispe"],
    ["José Martín Quispe (Pepe)", "José Martín Quispe"],
    ["José Martín de Quispe", "José Martín de Quispe"],
    // Cuando se sabe cuál es el apellido, va corto.
    ["Juan Carlos Flores Quispe", "Juan Flores"],
    ["José Martín Quispe Mamani", "José Quispe"],
    ["Dra. Nora Paz 🎉", "Nora Paz"],
    // Con las tildes sueltas, como salen de algunos archivos, y con el emoji pegado a la palabra.
    ["José Martín de la Vega".normalize("NFD"), "José Martín de la Vega"],
    ["🎉José Martín Quispe", "José Martín Quispe"],
    ["José🎉 Martín Quispe", "José Martín Quispe"],
    ["José Martín🎉 Quispe", "José Martín Quispe"],
    ['José "Pepe" Martín Quispe', "José Martín Quispe"],
    ['José "El Toro" Martín Quispe', "José Martín Quispe"],
    ['Juan "El Toro" Pérez Mamani', "Juan Pérez"],
    // Con los apellidos adelante no se sabe cuál dejar sin perder el nombre: va entero.
    ["Quispe Mamani Juan Carlos", "Quispe Mamani Juan Carlos"],
    ["Quispe Mamani, Juan", "Quispe Mamani, Juan"],
    ["Quispe Mamani Juan", "Quispe Mamani Juan"],
    ["Choque Huanca Ronald", "Choque Huanca Ronald"],
    // Con el nombre adelante, o si no es una sola persona, nada cambia.
    ["Juan Carlos Quispe", "Juan Quispe"],
    ["María José Mamani", "María Mamani"],
    ["Beto y Juan", "Beto y Juan"],
    ["Dr. Juan Carlos", "Juan Carlos"],
    ["Beto Rojas P.", "Beto Rojas"],
    ["Kiosco San José", "Kiosco San José"],
    ["Juan Carlos Quispe Julio", "Juan Quispe"],
    // Un grupo o una empresa largos van enteros: lo que los distingue suele ir al final.
    ["Asociación de Artesanas y Artesanos Virgen de Copacabana", "Asociación de Artesanas y Artesanos Virgen de Copacabana"],
    ["Restaurante y Pensión Familiar Doña Zoila", "Restaurante y Pensión Familiar Doña Zoila"],
    ["Familia Quispe Mamani", "Familia Quispe Mamani"],
  ])("%s da %s", (entero, breve) => {
    expect(nombreBreve(entero)).toBe(breve);
  });

  it("dos personas que quedarían escritas igual van completas", () => {
    expect(nombresBreves(["María José Flores", "María Elena Flores", "Juan Carlos Paz"])).toEqual(["María José Flores", "María Elena Flores", "Juan Paz"]);
  });
});

describe("los nombres de la pantalla del stand que no entran ni en dos renglones", () => {
  it("un apodo de varias palabras no reemplaza al apellido ni deja una comilla suelta", () => {
    expect([200, 100, 50].map((lado) => abreviados(['Juan "El Toro" Pérez'], lado)[0])).toEqual(["Juan Pérez", "Juan P.", "Juan"]);
  });
  it("con los apellidos adelante va entero a cualquier tamaño: si no, quedaba sin su nombre. Y si no entra, conserva los dos", () => {
    const van = ["Quispe Mamani Juan Carlos", "Condori Flores, María Elena", "Ana Paz"];
    for (const lado of [220, 108, 56]) expect(abreviados(van, lado).slice(0, 2), String(lado)).toEqual(van.slice(0, 2));
    expect(van.slice(0, 2).map(masCortos)).toEqual([["Juan Quispe"], ["María Condori"]]);
    expect(masCortos("De la Cruz Quispe Juan Carlos")).toEqual(["Juan De la Cruz"]);
  });
  it("con dos apellidos y un solo nombre también: entero, y si no entra, el nombre y el primer apellido", () => {
    const van = ["Quispe Mamani Juan", "Choque Huanca Ronald", "Juan Carlos Quispe", "María José Mamani"];
    for (const lado of [220, 108, 56]) expect(abreviados(van, lado).slice(0, 2), String(lado)).toEqual(van.slice(0, 2));
    expect(abreviados(van, 220).slice(2)).toEqual(["Juan Quispe", "María Mamani"]);
    expect(van.slice(0, 2).map(masCortos)).toEqual([["Juan Quispe"], ["Ronald Choque"]]);
  });
  it("un grupo con emoji o con artículo adelante no pierde lo que lo nombra", () => {
    expect(masCortos("🎉 Familia Quispe")).toEqual(["Familia Quispe"]);
    expect(masCortos("🎉 Familia Quispe Mamani").slice(0, 2)).toEqual(["Familia Quispe Mamani", "Familia Quispe"]);
    expect(nombreBreve("La Fraternidad de los Caporales")).toBe("La Fraternidad de los Caporales");
    for (const lado of [220, 108, 56]) expect(abreviados(["La Fraternidad de los Caporales", "El Club de Leones"], lado), String(lado)).toEqual(["Fraternidad de los Caporales", "El Club de Leones"]);
    for (const x of ["La Fraternidad de los Caporales", "La Fraternidad Artística de los Caporales San Simón"]) for (const corto of masCortos(x)) expect(corto).toMatch(/^Fraternidad \S/);
    expect(masCortos("🎉🎉")).toEqual([]);
  });
  it("con las figuras más chicas nadie queda escrito solo como Dr., Tía o una inicial", () => {
    expect(abreviados(["Dr. Pérez", "Lic. Condori", "Tía Rosa", "J. Quispe", "Ma. Fernanda Rojas", "Doña Zoila", "Ana Paz"], 56)).toEqual(["Dr. Pérez", "Lic. Condori", "Tía Rosa", "J. Quispe", "Ma. Fernanda Rojas", "Doña Zoila", "Ana"]);
    expect(abreviados(["J. Quispe", "Dr. Pérez"], 108)).toEqual(["J. Quispe", "Dr. Pérez"]);
  });
  it("en la foto un grupo tiene formas más cortas que dicen cómo se llama, y nunca dos igual", () => {
    const van = brevesDeLaFoto(["Asociación de Artesanas Virgen de Copacabana", "Ana María Quispe Mamani", "Asociación de Artesanas Virgen de Urkupiña"]);
    expect(van[1]).toEqual(["Ana Quispe"]);
    expect([van[0]?.length, van[2]?.length].every((n) => (n ?? 0) > 0)).toBe(true);
    expect((van[0] ?? []).filter((x) => van[2]?.includes(x))).toEqual([]);
    expect([van[0]?.at(-1), van[2]?.at(-1)]).toEqual(["Asociación Copacabana", "Asociación Urkupiña"]);
    // Dos personas en un renglón son dos, y una lista con comas no es un apellido.
    expect(brevesDeLaFoto(["Ana Flores Mamani y Luis Rojas Condori"])).toEqual([["Ana y Luis"]]);
    expect(brevesDeLaFoto(["Asociación de Artesanas, Artesanos y Tejedoras"])[0]?.every((x) => x.startsWith("Asociación"))).toBe(true);
  });
  it("la razón social, los números del final y lo que va entre paréntesis no pasan por el nombre de un grupo", () => {
    for (const [grupo, suyo] of [["Empresa Constructora Los Andes S.R.L.", "Andes"], ["Empresa Los Andes S.R.L.", "Andes"], ["Constructora Los Andes S. R. L.", "Andes"], ["Farmacia Los Andes Ltda.", "Andes"], ["Comercial Hermanos Pérez y Cía. Ltda.", "Pérez"]] as const)
      for (const formas of [masCortos(grupo), brevesDeLaFoto([grupo])[0] ?? []]) {
        expect(formas.length, grupo).toBeGreaterThan(0);
        for (const x of formas) expect(x, grupo).toMatch(new RegExp(`${suyo}$`, "u"));
      }
    for (const grupo of ["Fundación Arco Iris 2026", "Grupo Scout Illimani (La Paz)", "Unidad Educativa Simón Bolívar Nº 5"]) for (const x of [...masCortos(grupo), ...(brevesDeLaFoto([grupo])[0] ?? [])]) expect(x, grupo).not.toMatch(/\d|[()]|Nº|Paz/);
    expect(["Restaurante S.A.", "Andes S.R.L.", "Fundación 2026", "Pérez y Cía.", "Grupo (Los Andes)"].map(masCortos)).toEqual([[], [], [], [], []]);
    // Dos que solo cambian en eso van enteras.
    expect(brevesDeLaFoto(["Restaurante Los Andes S.A.", "Restaurante Los Andes Ltda."])).toEqual([[], []]);
  });
  it("quien tiene en el medio un apellido que también es nombre tiene una forma más corta en la foto, con los dos, y nunca la de otro", () => {
    expect(brevesDeLaFoto(["Juan Flores Mamani", "Guadalupe Victoria Fernández", "José Martín de la Vega", "Nora Paz Choque"])).toEqual([["Juan Flores M."], ["Guadalupe V. Fernández"], ["José M. de la Vega"], ["Nora Paz C."]]);
    expect(brevesDeLaFoto(["Juan Flores Mamani", "Juan Flores Mendoza"])).toEqual([[], []]);
  });
  it("quien empieza con su nombre no se da vuelta, y con dos nombres al final va el primero", () => {
    expect(["Tomás Mejía Ángel", "Gloria Mamani Rosa", "Santiago Alejandro David", "Martín Quispe Ángel"].map(nombreBreve)).toEqual(["Tomás Mejía", "Gloria Mamani", "Santiago David", "Martín Quispe"]);
    expect(["Quispe Juan Carlos", "Mamani María José", "Flores Mamani Juan"].map(masCortos)).toEqual([["Juan Quispe"], ["María Mamani"], ["Juan Flores"]]);
  });
  it("dos personas que chocan en la inicial no pasan por un grupo: en la foto no se les escribe el apellido de su madre como si fuera el suyo", () => {
    const dos = ["Juan Carlos Fernández Mamani Quispe", "Juan Carlos Fernández Mamani Flores", "Juan Alberto Fernández de Mamani", "José Alejandro Montenegro Villarroel", "José Alejandra Montenegro Villavicencio"];
    for (const a of dos) for (const b of dos) if (a !== b) expect(brevesDeLaFoto([a, b]), `${a} y ${b}`).toEqual(nombresBreves([a, b]).map((x, i) => (x === [a, b][i] ? [] : [x])));
  });
  it("la última palabra nunca se va sola: es el apellido, o lo que separa a dos personas", () => {
    expect(masCortos("Guadalupe Victoria Fernández")).toEqual(["Guadalupe V. Fernández", "Guadalupe Fernández", "Guadalupe F.", "G. Fernández"]);
    expect(masCortos("José Martín de la Vega")).toEqual(["José M. de la Vega", "José de la Vega", "José V.", "J. de la Vega"]);
    expect(masCortos("Alejandra Montenegro (2)")).toEqual(["Alejandra M. (2)", "Alejandra (2)", "A. (2)"]);
    expect(masCortos("Ana Montenegro-Gutiérrez")).toEqual(["Ana Montenegro", "Ana M.", "A. Montenegro-Gutiérrez"]);
  });
  it("de alguien que ya va con la inicial de su apellido no quedan solo dos letras", () => {
    expect(["GUADALUPE M.", "Guadalupe Victoria F."].map(masCortos)).toEqual([[], ["Guadalupe V. F.", "Guadalupe F."]]);
  });
  it("en árabe va el primero con el último, sin inventar iniciales", () => {
    expect(masCortos("محمد حسن الشريف")).toEqual(["محمد الشريف"]);
    // «عبد» solo no es el nombre de nadie: va con la que sigue, al principio y en el medio.
    expect(masCortos("عبد الرحمن محمد الشريف")).toEqual(["عبد الرحمن الشريف"]);
    expect(masCortos("محمد عبد الله الشريف")).toEqual(["محمد الشريف"]);
    expect(masCortos("عبد الرحمن")).toEqual([]);
  });
  it("un grupo se corta del final, y si así se confunde con otro conserva su última palabra", () => {
    expect(masCortos("Familia Quispe Mamani")).toEqual(["Familia Quispe", "Familia Q. Mamani", "Familia Mamani"]);
    expect(masCortos("Familia Fernández de la Vega")[0]).toBe("Familia Fernández");
    expect(["Fernández-Gutiérrez", "Familia Fernández-Gutiérrez", "-Ana", ""].map(masCortos)).toEqual([["Fernández"], ["Familia Fernández"], [], []]);
    expect(masCortos("Los Kjarkas")).toEqual([]);
    expect(masCortos("Ana")).toEqual([]);
  });
  it("una forma que también podría ser de otra persona de la lista no se usa", () => {
    expect(deLargoACorto(["Guadalupe Victoria Fernández", "Guadalupe Flores", "Familia Quispe Mamani", "FAMILIA QUISPE Condori"])).toEqual([
      ["Guadalupe Victoria Fernández", "Guadalupe V. Fernández", "Guadalupe Fernández", "G. Fernández"],
      ["Guadalupe Flores", "G. Flores"],
      ["Familia Quispe Mamani", "Familia Q. Mamani", "Familia Mamani"],
      ["FAMILIA QUISPE Condori", "FAMILIA Q. Condori", "FAMILIA Condori"],
    ]);
  });
});
