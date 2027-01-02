import { describe, expect, it } from "vitest";
import casos from "./primera-forma.casos.json";
import { type FormaDePagar, type Senales, primeraForma, queSeVe } from "./primera-forma";

/** Qué forma de pagar se ve primero, con 46 personas pensadas una por una. La tabla cuida que nadie rompa un caso, no dice cuánto acierta. */

interface Caso {
  persona: string;
  zona: string;
  pais_ip: string;
  idioma: string;
  espera: string;
  otra: string[];
  espera_con_pix?: string;
  espera_con_todos?: string;
  otra_con_pix?: string[];
  otra_con_todos?: string[];
  antes_aqui?: string;
}
const CASOS = casos as unknown as Caso[];
const TABLA = [
  { id: "qr-bo", pais: "BO", moneda: "BOB" },
  { id: "pix", pais: "BR", moneda: "BRL" },
  { id: "transferencia-ar", pais: "AR", moneda: "ARS" },
  { id: "qr-pe", pais: "PE", moneda: "PEN" },
  { id: "transferencia-cl", pais: "CL", moneda: "CLP" },
  { id: "transferencia-mx", pais: "MX", moneda: "MXN" },
  { id: "dolares", pais: null, moneda: "USD" },
] as const;
const con = (...ids: string[]): FormaDePagar[] => TABLA.map((f) => ({ ...f, abierta: ids.includes(f.id) }));
const HOY = con("qr-bo", "dolares"), CON_PIX = con("qr-bo", "pix", "dolares"), CON_TODOS = con(...TABLA.map((f) => f.id));
const senales = (x: Caso): Senales => ({ usada: x.antes_aqui ?? null, idiomas: x.idioma.split(","), zona: x.zona, desde: ["XX", "T1"].includes(x.pais_ip) ? null : x.pais_ip });
const debe = { hoy: (x: Caso) => x.espera, pix: (x: Caso) => x.espera_con_pix ?? x.espera, todos: (x: Caso) => x.espera_con_todos ?? x.espera_con_pix ?? x.espera };
const otras = { hoy: (x: Caso) => x.otra, pix: (x: Caso) => x.otra_con_pix ?? x.otra, todos: (x: Caso) => x.otra_con_todos ?? x.otra_con_pix ?? x.otra };
const mismas = (x: Caso) => JSON.stringify(senales(x));

/** Bien, mal, y las que no puede separar ninguna regla: otra persona con otro banco manda las mismas señales. */
function correr(formas: readonly FormaDePagar[], cual: keyof typeof debe, tapar: Partial<Senales> = {}) {
  const r = CASOS.map((x) => ({ x, da: primeraForma(formas, { ...senales(x), ...tapar }), va: debe[cual](x), empate: CASOS.some((y) => mismas(y) === mismas(x) && debe[cual](y) !== debe[cual](x)) }));
  return { bien: r.filter((c) => c.da === c.va), mal: r.filter((c) => c.da !== c.va && !c.empate), nadie: r.filter((c) => c.da !== c.va && c.empate) };
}
const cuenta = (...a: Parameters<typeof correr>) => {
  const { bien, mal, nadie } = correr(...a);
  return [bien.length, mal.length, nadie.length];
};

describe("la regla", () => {
  it("acierta todo lo que se puede acertar", () => {
    expect(CASOS).toHaveLength(46);
    expect([cuenta(HOY, "hoy"), cuenta(CON_PIX, "pix"), cuenta(CON_TODOS, "todos")]).toEqual([[41, 0, 5], [42, 0, 4], [42, 0, 4]]);
  });

  it("cada señal hace falta: sin una, se nota", () => {
    const mal = (formas: readonly FormaDePagar[], tapar: Partial<Senales> = {}) => correr(formas, "hoy", tapar).mal.length;
    expect([mal(HOY, { desde: null }), mal(HOY, { zona: null }), mal(HOY, { idiomas: [] }), mal(HOY, { usada: null }), mal(HOY.filter((f) => f.id !== "pix"))]).toEqual([10, 6, 3, 2, 2]);
  });

  it("el botón nombra la otra forma que corresponde, con dos, tres y siete", () => {
    for (const [formas, cual] of [[HOY, "hoy"], [CON_PIX, "pix"], [CON_TODOS, "todos"]] as const)
      for (const { x } of correr(formas, cual).bien) {
        const v = queSeVe(formas, senales(x)), va = otras[cual](x);
        expect([x.persona, v.otra, v.mas]).toEqual([x.persona, va[0], va.length > 1]);
      }
  });
});

describe("lo que vale siempre", () => {
  const TODAS = [HOY, CON_PIX, CON_TODOS, con("pix", "dolares"), con("qr-bo", "pix")];
  const cada = (f: (x: Caso) => unknown): unknown[] => CASOS.filter((x) => !f(x)).map((x) => x.persona);

  it("ordena y nunca cierra: lo que da está abierto, y con una sola la ven todos", () => {
    expect(cada((x) => primeraForma(con("dolares"), senales(x)) === "dolares")).toEqual([]);
    expect(cada((x) => primeraForma(con("qr-bo"), senales(x)) === "qr-bo")).toEqual([]);
    expect(cada((x) => primeraForma(con(), senales(x)) === null)).toEqual([]);
    expect(cada((x) => TODAS.every((f) => f.some((y) => y.abierta && y.id === primeraForma(f, senales(x)))))).toEqual([]);
  });

  it("lo que usó en este aparato manda. Si hoy está cerrado o no existe, es como si nada", () => {
    expect(cada((x) => ["qr-bo", "pix", "dolares"].every((u) => primeraForma(CON_PIX, { ...senales(x), usada: u }) === u))).toEqual([]);
    for (const usada of ["pix", "cualquier cosa"]) expect(cada((x) => primeraForma(HOY, { ...senales(x), usada }) === primeraForma(HOY, { ...senales(x), usada: null }))).toEqual([]);
  });

  it("con dos o más abiertas hay siempre botón, y nunca nombra la que ya se ve", () => {
    expect(cada((x) => TODAS.every((f) => { const v = queSeVe(f, senales(x)); return v.otra !== null && v.otra !== v.primera; }))).toEqual([]);
  });

  it("con el QR frenado un rato se le avisa a quien vería el QR, y a nadie más. Uno que nunca abrió no se nombra", () => {
    const frenado = con("dolares").map((f) => (f.id === "qr-bo" ? { ...f, vuelve: true } : f));
    expect(cada((x) => (queSeVe(frenado, senales(x)).frenada === "qr-bo") === (primeraForma(HOY, senales(x)) === "qr-bo"))).toEqual([]);
    expect(cada((x) => queSeVe(con("dolares"), senales(x)).frenada === null)).toEqual([]);
  });

  it("con solo el QR abierto, a quien nada lo ata a Bolivia se le dice de dónde es el banco. Con las dos, nunca", () => {
    const deAca = (x: Caso) => x.antes_aqui === "qr-bo" || x.pais_ip === "BO" || x.idioma.endsWith("-BO") || (x.zona === "America/La_Paz" && !["PR", "DO", "VE"].includes(x.pais_ip));
    expect(cada((x) => queSeVe(con("qr-bo"), senales(x)).deOtroPais === !deAca(x))).toEqual([]);
    expect(cada((x) => !queSeVe(HOY, senales(x)).deOtroPais)).toEqual([]);
  });

  it("la tabla del primer día, de tres filas, da lo mismo que la entera. Sin ninguna señal, dólares", () => {
    const tres = HOY.filter((f) => ["qr-bo", "pix", "dolares"].includes(f.id));
    expect(cada((x) => JSON.stringify(queSeVe(tres, senales(x))) === JSON.stringify(queSeVe(HOY, senales(x))))).toEqual([]);
    expect(primeraForma(HOY, { usada: null, idiomas: [], zona: null, desde: null })).toBe("dolares");
  });
});
