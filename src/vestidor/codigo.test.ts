import { afterEach, describe, expect, it } from "vitest";
import { comoLoVe, contraste, distancia, numero } from "../ayuda-de-pruebas-color";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { paleta } from "../games/tres/gente/colores";
import { TINTA as EN_3D } from "../games/tres/gente/cosas";
import { clave, claveSola, SEPARADOR, VESTIDOR, type Clave } from "../personajes/clave";
import { elegir, personaDe } from "../personajes/figuras";
import * as TINTA from "../personajes/tintas";
import { clavesDePersonas } from "../quien-es-quien";
import { CAMPOS, CATALOGO, colores, conCodigo, deStellar, enchufe, escribir, leer, limpiar, NADA, ofrece, PARCHES, piezas, PELOS, PIELES, seVePuesto, sorpresa, TELAS, tocar, vaLleva, type Campo, type Puesto } from "./codigo";

const con = (de: Partial<Record<Campo, string>>): Puesto => ({ ...NADA, ...Object.fromEntries(Object.entries(de).map(([c, id]) => {
  const n = CATALOGO[c as Campo].indexOf(id) + 1;
  if (!n) throw new Error(`no hay ${c} ${id}`);
  return [c, n];
})) });
const NOMBRES = ["Ana Quispe", "Nora Vaca", "Beto Rojas", "Zoe", "Ñoño Ibáñez", "Mateo", "Lucía", "aeiou", "X"];
/** Un azar que se repite, para las pruebas. */
const azarDe = (s: number) => (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const viste = (quien: string, p: Puesto): string => {
  Object.assign(VESTIDOR, enchufe(claveSola(quien)!, escribir(p)));
  return escribir(p);
};
const desviste = (): void => void Object.assign(VESTIDOR, { viste: (x: unknown) => x, lista: undefined });
afterEach(desviste);
const lucen = (k: Clave): Puesto => seVePuesto(elegirMuneco(k), personaDe(k).colores[0], NADA);

describe("el código del personaje", () => {
  it("lo que se escribe se lee igual, y es corto", () => {
    const azar = azarDe(7);
    for (let i = 0; i < 300; i++) {
      const p = Object.fromEntries(CAMPOS.map((c) => [c, Math.floor(azar() * (CATALOGO[c].length + 1))])) as Puesto, dice = escribir(p);
      expect(leer(dice) ?? NADA).toEqual(p);
      expect(dice.length).toBeLessThanOrEqual(1 + CAMPOS.length);
    }
    expect(escribir(NADA)).toBe("");
  });

  it("lo guardado hoy se va a leer igual siempre: el lugar de cada campo no se mueve", () => {
    expect(escribir(con({ piel: "canela", peinado: "rulos", colorPelo: "rosa", gorro: "nada", ropa: "campera", colorRopa: "azul", festejo: "baile" }))).toBe("150000" + "8b" + "000" + "10" + "2a" + "00" + "3");
    expect([PIELES, PELOS, TELAS].map((l) => l.length)).toEqual([8, 11, 14]);
    // Lo nuevo va siempre al final: lo que ya estaba conserva su número, y con él los personajes guardados.
    expect(CAMPOS.slice(0, 17)).toEqual(["piel", "cabeza", "gesto", "pestanas", "lentes", "peinado", "colorPelo", "barba", "bigote", "colorBarba", "gorro", "colorGorro", "ropa", "colorRopa", "colorDetalle", "lleva", "festejo"]);
    const empieza = (c: Campo, ids: string): void => expect(CATALOGO[c].join(" "), c).toMatch(new RegExp(`^${ids}\\b`));
    empieza("lentes", "nada redondos cuadrados sol");
    empieza("gorro", "nada gorra reves lana boina sombrero chulo vincha auriculares");
    empieza("ropa", "remera campera buzo camisa saco poncho tejido chalina");
    empieza("lleva", "nada mochila credencial camara");
  });

  it("lo roto, lo raro y lo de una versión que no conocemos no se lee", () => {
    for (const malo of ["", "1", "0", "2", "3aaa", "1 23", "1<b>", "1A", "1ñ", "1\u0001", `1${"a".repeat(33)}`, "javascript:alert(1)", "__proto__", null, undefined, 12, {}, ["12"], "12\n"]) expect(leer(malo), String(malo)).toBeNull();
    // Lo que sobra y lo que no está en el catálogo no rompe nada: queda lo del nombre.
    expect(leer("1zzzzzzzzzzzzzzzzz")).toEqual(NADA);
    expect(leer(`13${"0".repeat(20)}9`)).toEqual(con({ piel: "dorada" }));
  });

  it("de cualquier texto sale un personaje que existe", () => {
    const azar = azarDe(99), base = elegirMuneco(clave("Ana Quispe")!);
    for (let i = 0; i < 200; i++) {
      const texto = `1${Array.from({ length: 17 }, () => Math.floor(azar() * 36).toString(36)).join("")}`, m = piezas(base, texto);
      expect(Object.keys(m).sort()).toEqual(expect.arrayContaining(Object.keys(base).sort()));
      for (const c of colores(texto)) expect(c ?? "#000000").toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("el personaje elegido", () => {
  it("sin nadie vestido, todo sale del nombre como siempre", () => {
    for (const n of NOMBRES) expect(clave(n)).not.toContain(SEPARADOR);
  });

  it("lo que no se toca queda como salía del nombre, y lo que se toca cambia en la figura y en el muñeco", () => {
    for (const n of NOMBRES) {
      const antes = elegirMuneco(clave(n)!), color = personaDe(clave(n)!).colores[0];
      viste(n, con({ piel: "oscura" }));
      const k = clave(n)!;
      expect(k.split(SEPARADOR)).toHaveLength(3);
      expect(elegirMuneco(k)).toEqual(antes);
      const ahora = personaDe(k).colores[0];
      expect(ahora[TINTA.piel]).toBe("#7f4f37");
      ahora.forEach((c, i) => { if (![TINTA.piel, TINTA.pielSombra, TINTA.rubor].includes(i as never)) expect(c).toBe(color[i]); });
      expect(paleta(k, elegirMuneco(k))[EN_3D.piel]).toBe(0x7f4f37);
      viste(n, con({ ropa: "poncho", gorro: "boina", gesto: "risa", lentes: "sol", festejo: "saltos", pestanas: "largas" }));
      const otra = clave(n)!, m = elegirMuneco(otra), e = elegir(otra);
      expect([m.cuerpo, m.pelo, m.cara, m.festejo, m.cabeza, m.lado]).toEqual(["poncho", "boina", "risa sol", "saltos", antes.cabeza, antes.lado]);
      expect(m.suma).toContain("pestañas");
      expect([e.cuerpo, e.pelo, e.cara]).toEqual([m.cuerpo, m.pelo, m.cara]);
      desviste();
    }
  });

  it("quien gana sigue todo de dorado, elija lo que elija", () => {
    const antes = paleta(clave("Ana Quispe")!, elegirMuneco(clave("Ana Quispe")!), true);
    viste("Ana Quispe", con({ piel: "ebano", colorPelo: "azul", colorRopa: "rojo", colorDetalle: "azul", colorGorro: "verde" }));
    expect(paleta(clave("Ana Quispe")!, elegirMuneco(clave("Ana Quispe")!), true)).toEqual(antes);
  });

  it("con cualquier nombre, la figura plana y el muñeco siguen siendo los mismos en lo que no se eligió", () => {
    // Con el apellido adelante o con dos nombres, elegir algo tampoco cambia cómo se lee.
    const raros = ["Ana Rosario", "Rosa Luis", "Cruz Flores Ana", "Beto Maria Ana", "Santos Rojas Luis", "Reyes Maria Ana", "Tolaba Flores Luis", "Mamani Quispe Juan"];
    for (const n of [...NOMBRES, ...raros]) {
      const sola = claveSola(n)!, antes = elegir(sola), figura = personaDe(sola).p;
      viste(n, con({ piel: "oscura" }));
      expect(elegir(clave(n)!), n).toEqual(antes);
      expect(personaDe(clave(n)!).p, n).toEqual(figura);
      desviste();
    }
  });

  it("en una lista cambia solo su lugar, y el de nadie más: ni el orden, ni las figuras", () => {
    const lista = ["Beto Rojas", "Ana Quispe", "", "Nora Vaca", "ANA QUISPE", "Mateo"], antes = clavesDePersonas(lista);
    viste("Ana Quispe", con({ ropa: "saco" }));
    const ahora = clavesDePersonas(lista);
    expect(ahora.map((k, i) => k === antes[i])).toEqual([true, false, true, true, true, true]);
    expect(elegirMuneco(ahora[1]!).cuerpo).toBe("saco");
    expect(ahora.map((k) => k?.split(SEPARADOR)[0])).toEqual(antes.map((k) => k?.split(SEPARADOR)[0]));
    expect(clavesDePersonas([...lista])).toEqual(ahora);
  });

  it("la misma lista con lo mismo elegido da siempre el mismo dibujo", () => {
    const vez = (): string => {
      viste("Nora Vaca", con({ ropa: "tejido", peinado: "trenzas", colorPelo: "violeta" }));
      const ks = clavesDePersonas(NOMBRES), sale = JSON.stringify(ks.map((k) => [elegirMuneco(k!), paleta(k!, elegirMuneco(k!)), personaDe(k!)]));
      desviste();
      return sale;
    };
    expect(vez()).toBe(vez());
  });
});

describe("de dónde sale lo que no se tocó", () => {
  /** Una lista donde a alguien le tocó otra vuelta: dos que se llaman igual nunca salen iguales. */
  const LISTA = ["Beto Rojas", "Ana Quispe", "ANA QUISPE", "Nora Paz"], piel = con({ piel: "ebano" });

  it("en una lista, cambiar una sola cosa deja lo demás como se venía viendo", () => {
    const antes = clavesDePersonas(LISTA)[2]!;
    expect(antes.split(SEPARADOR)[1]).not.toBe("0");
    const puesta = conCodigo(antes, escribir(piel));
    Object.assign(VESTIDOR, enchufe("", ""));
    const { festejo: _, ...igual } = elegirMuneco(antes);
    expect(elegirMuneco(puesta)).toMatchObject(igual);
    expect(elegir(puesta)).toEqual(elegir(antes));
    expect(personaDe(puesta).colores[0][TINTA.piel]).not.toBe(personaDe(antes).colores[0][TINTA.piel]);
    expect(conCodigo(puesta, "")).toBe(antes);
    expect(elegir(conCodigo(puesta, ""))).toEqual(elegir(antes));
  });

  it("en una lista de apellido y nombre, o de nombre y apellido, no cambia cómo se lee cada quien", () => {
    const curso = ["QUISPE MAMANI MARIA", "JIMENEZ ROJAS ROSA", "CONDORI VARGAS CARLOS", "MAMANI FLORES JUANA", "ROJAS CHOQUE PEDRO"], claves = clavesDePersonas(curso);
    Object.assign(VESTIDOR, enchufe("", ""));
    for (const k of claves) expect(elegir(conCodigo(k!, escribir(piel)))).toEqual(elegir(k!));
    const comun = clavesDePersonas(["Maria Quispe Mamani", "Rosa Jimenez Rojas", "Carlos Condori Vargas", "Juana Mamani Flores", "Pedro Rojas Choque", "Ana Vaca Pinto", "Luis Calle Soto", "Gabriel Mamani Roxana", "Samuel Apaza Mayerli", "Elena Torrez Paz", "Hugo Choque Luna", "Paola Cruz Arce"]);
    for (const k of comun) expect(elegir(conCodigo(k!, escribir(piel)))).toEqual(elegir(k!));
  });

  it("quien eligió mirando el de su nombre solo, sale con ese en cualquier lista", () => {
    const enLaLista = clavesDePersonas(LISTA)[2]!, sola = claveSola("Ana Quispe")!, codigo = escribir(piel, true);
    expect(codigo).toMatch(/^2/);
    expect(leer(codigo)).toEqual(piel);
    expect(conCodigo(enLaLista, codigo)).toBe(conCodigo(sola, codigo));
    Object.assign(VESTIDOR, enchufe("", ""));
    expect(elegir(conCodigo(enLaLista, codigo))).toEqual(elegir(sola));
    // Sin nada elegido no hay código, y al limpiarlo sigue diciendo lo mismo.
    expect(escribir(NADA, true)).toBe("");
    expect([limpiar(codigo), limpiar(`${codigo}00`), limpiar("9abc"), limpiar(7)]).toEqual([codigo, codigo, "", ""]);
  });
});

describe("lo que se ofrece", () => {
  it("la opción puesta está siempre entre las que se ofrecen, también en la colección", () => {
    const azar = azarDe(23);
    let p = NADA;
    const m = elegirMuneco(clave("Ana Quispe")!);
    for (let i = 0; i < 600; i++) {
      const van = seVePuesto(m, [], p);
      for (const c of ["ropa", "gorro", "lleva", "medias", "colorStellar"] as const) for (const coleccion of [false, true]) if (van[c]) expect(ofrece(c, van, coleccion), `${c} ${coleccion} ${escribir(p)}`).toContain(van[c]);
      const c = (["ropa", "gorro", "lleva", "medias"] as const)[i % 4]!, hay = ofrece(c, van, azar() < 0.6);
      p = tocar(p, van, c, hay[Math.floor(azar() * hay.length)]!);
    }
  });

  it("lo que sale de cualquier nombre está en el catálogo, y se marca", () => {
    for (let i = 0; i < 400; i++) {
      const k = clave(`n${i}`)!, van = lucen(k), m = elegirMuneco(k);
      for (const c of CAMPOS) if (CATALOGO[c].length && !/^color(?:Gorro|Detalle|Stellar)$/.test(c)) expect(van[c], `${c} de n${i}`).toBeGreaterThan(0);
      // Elegir lo que ya se ve deja la misma ropa, la misma cara y lo mismo en la cabeza.
      const igual = piezas(m, escribir({ ...NADA, ropa: van.ropa, gorro: van.gorro, lleva: van.lleva, cabeza: van.cabeza, pestanas: van.pestanas }));
      expect([igual.cuerpo, igual.pelo, igual.cabeza, igual.detalle, igual.suma]).toEqual([m.cuerpo, m.pelo, m.cabeza, m.detalle, m.suma]);
    }
  });

  it("tocar cualquier opción ofrecida la deja puesta, y siempre queda algo que se ofrece", () => {
    const azar = azarDe(3);
    for (const n of NOMBRES) {
      const k = clave(n)!, m = elegirMuneco(k), suyos = personaDe(k).colores[0];
      let p = NADA;
      for (let i = 0; i < 120; i++) {
        const c = CAMPOS[Math.floor(azar() * CAMPOS.length)]!, van = seVePuesto(m, suyos, p), hay = ofrece(c, van);
        if (!CATALOGO[c].length) { expect(hay).toEqual([]); continue; }
        const toca = hay[Math.floor(azar() * hay.length)]!;
        p = tocar(p, van, c, toca);
        const ahora = seVePuesto(m, suyos, p);
        expect(ahora[c], `${n} ${c} ${CATALOGO[c][toca - 1]}`).toBe(toca);
        expect(leer(escribir(p)) ?? NADA).toEqual(p);
        const arma = piezas(m, escribir(p));
        expect(arma.detalle).toBe(CATALOGO.lleva[ahora.lleva - 1]);
        expect(ahora.colorDetalle === ahora.colorRopa && ahora.colorRopa > 0 && p.colorRopa > 0).toBe(false);
      }
    }
  });

  it("elegir el color de un gorro que no está lo pone: ningún toque queda sin hacer nada", () => {
    const k = clave("Beto Rojas")!, m = elegirMuneco(k), suyos = personaDe(k).colores[0], sin: Puesto = { ...NADA, gorro: 1 }, con = tocar(sin, seVePuesto(m, suyos, sin), "colorGorro", 10);
    expect(piezas(m, escribir(con)).pelo).toBe("gorra");
    const boina: Puesto = { ...NADA, gorro: 5 };
    expect(tocar(boina, seVePuesto(m, suyos, boina), "colorGorro", 10).gorro).toBe(5);
  });

  it("todos eligen entre lo mismo: lo que se ofrece no mira el nombre", () => {
    const suma = (n: string): string => JSON.stringify(CAMPOS.map((c) => ofrece(c, { ...NADA, ropa: 1, peinado: 1, lleva: 1, colorRopa: 1, colorDetalle: 2, ...(n ? {} : {}) })));
    expect(suma("Lucía")).toBe(suma("Mateo"));
    for (const c of ["peinado", "gorro", "ropa", "pestanas", "festejo"] as const) for (const n of NOMBRES) expect(ofrece(c, lucen(clave(n)!))).toHaveLength(CATALOGO[c].filter((id) => !deStellar(id)).length);
  });

  it("al azar sale siempre algo que se ofrece, distinto de lo de antes, y sin tocar la piel", () => {
    const azar = azarDe(11), k = clave("Beto Rojas")!, m = elegirMuneco(k), suyos = personaDe(k).colores[0];
    let p = con({ piel: "marron", festejo: "baile" });
    for (let i = 0; i < 400; i++) {
      const van = seVePuesto(m, suyos, p), nueva = sorpresa(p, van, azar), ahora = seVePuesto(m, suyos, nueva), id = (c: Campo): string => CATALOGO[c][ahora[c] - 1] ?? "";
      expect(escribir(nueva)).not.toBe(escribir(p));
      expect([nueva.piel, nueva.festejo]).toEqual([p.piel, p.festejo]);
      for (const c of CAMPOS) if (CATALOGO[c].length && ahora[c]) expect(ofrece(c, ahora), c).toContain(ahora[c]);
      expect(vaLleva(id("lleva"), id("ropa"), id("peinado"))).toBe(true);
      expect(`${id("gorro")} ${id("ropa")}`).not.toMatch(/^(?:chulo|sombrero|vincha) (?:poncho|tejido)$/);
      p = nueva;
    }
    // Con un azar en los bordes tampoco se rompe.
    for (const x of [0, 0.999999]) expect(leer(escribir(sorpresa(p, lucen(k), () => x)))).not.toBeNull();
  });
});

describe("las piezas que bajan aparte y la colección de Stellar", () => {
  const con3d = (p: Puesto): ReturnType<typeof elegirMuneco> => piezas(elegirMuneco(clave("Ana Quispe")!), escribir(p));
  const DE_COLECCION = (["ropa", "gorro", "lleva", "medias"] as const).flatMap((c) => CATALOGO[c].filter(deStellar).map((id): [Campo, string] => [c, id]));

  it("la colección tiene sus seis prendas, y cada una se parece a otra de la lista: con esa sale mientras no baja", () => {
    expect(DE_COLECCION.map(([, id]) => id).sort()).toEqual(["altas stellar", "buzo stellar", "campera stellar", "gorra stellar", "mochila stellar", "remera stellar"]);
    for (const c of ["ropa", "gorro", "lleva"] as const) for (const id of CATALOGO[c]) expect(CATALOGO[c]).toContain(id.split(" ")[0]);
  });

  it("lo de Stellar se ofrece solo en su parte, y en la suya además va solo lo puesto o cómo sacárselo", () => {
    const van = lucen(clave("Beto Rojas")!);
    for (const [c, id] of DE_COLECCION) {
      const n = CATALOGO[c].indexOf(id) + 1;
      expect(ofrece(c, van), id).not.toContain(n);
      const ahi = ofrece(c, { ...van, ropa: 1, lleva: 1, gorro: 1 }, true).map((x) => CATALOGO[c][x - 1]!);
      expect(ahi, id).toContain(id);
      // En su parte también está cómo sacárselo, y lo que lleva puesto.
      expect(ahi.filter((x) => !deStellar(x)), id).toHaveLength(1);
    }
    for (const id of CATALOGO.ropa.filter(deStellar)) expect(ofrece("ropa", { ...van, ropa: CATALOGO.ropa.indexOf(id) + 1 }, true).map((n) => CATALOGO.ropa[n - 1]!).filter((x) => !deStellar(x)), id).toEqual([id.split(" ")[0]]);
    // Si ya la lleva puesta, en la parte de la ropa también se ve cuál es.
    const puesta = seVePuesto(elegirMuneco(clave("Beto Rojas")!), [], con({ ropa: "buzo stellar" }));
    expect(ofrece("ropa", puesta).map((n) => CATALOGO.ropa[n - 1])).toContain("buzo stellar");
  });

  it("el logo queda siempre a la vista: nada cuelga encima ni una mochila lo tapa", () => {
    for (const ropa of ["buzo stellar", "remera stellar"]) for (const lleva of CATALOGO.lleva) expect(vaLleva(lleva, ropa, "raya"), `${ropa} ${lleva}`).toBe(["nada", "mochila urbana", "mochila stellar"].includes(lleva));
    for (const lleva of CATALOGO.lleva.filter((x) => x.startsWith("mochila"))) expect(vaLleva(lleva, "campera stellar", "raya"), lleva).toBe(false);
    // Un pelo que cae por la espalda se metería en la mochila.
    for (const largo of ["largo", "largoFlequillo"]) expect(vaLleva("mochila stellar", "remera", largo)).toBe(false);
    // Tampoco las trenzas con un gorro, que debajo de él son pelo largo.
    const van = seVePuesto(elegirMuneco(clave("Ana Quispe")!), [], con({ ropa: "remera", peinado: "trenzas", gorro: "boina" })), sinGorro = { ...van, gorro: 1 }, hay = (v: Puesto): string[] => ofrece("lleva", v).map((n) => CATALOGO.lleva[n - 1]!);
    expect(hay(van).filter((x) => x.startsWith("mochila"))).toEqual([]);
    expect(hay(sinGorro)).toContain("mochila urbana");
    expect(con3d(con({ ropa: "remera", peinado: "trenzas", gorro: "boina", lleva: "mochila urbana" })).detalle).toBe("nada");
    expect(con3d(con({ ropa: "remera", peinado: "trenzas", gorro: "nada", lleva: "mochila urbana" })).detalle).toBe("mochila urbana");
    // Y si se elige igual, se saca sola en vez de quedar mal.
    expect(con3d(con({ ropa: "campera stellar", lleva: "mochila stellar" })).detalle).toBe("nada");
  });

  it("sus colores son los de la marca y no cambian con los de la ropa: negro o blanco, y el amarillo en un detalle", () => {
    const de = (color: string): readonly (string | undefined)[] => colores(escribir(con({ ropa: "buzo stellar", gorro: "gorra stellar", lleva: "mochila stellar", medias: "altas stellar", colorStellar: color, colorRopa: "rojo", colorGorro: "verde" })));
    for (const [color, lisa] of [["negro", "#1b1b1f"], ["blanco", "#f3f3f0"]] as const) {
      const c = de(color);
      expect([c[TINTA.ropa], c[TINTA.gorro], c[TINTA.cosa], c[EN_3D.media]]).toEqual([lisa, lisa, lisa, lisa]);
      expect([c[EN_3D.vivo], c[TINTA.gorro2], c[TINTA.cosa2], c[EN_3D.media2]]).toEqual(Array(4).fill("#fdda24"));
    }
    expect(con3d(con({ ropa: "buzo stellar", colorStellar: "blanco" })).stellar).toBe("blanco");
    expect(con3d(con({ ropa: "buzo stellar" })).stellar).toBe("negro");
    expect(con3d(con({ ropa: "buzo cierre" })).stellar).toBeUndefined();
  });

  it("ningún toque queda sin hacer nada: un color saca lo de Stellar, y el de Stellar pone una prenda", () => {
    const k = clave("Ana Quispe")!, m = elegirMuneco(k), suyos = personaDe(k).colores[0], toca = (p: Puesto, c: Campo, id: string): Puesto => tocar(p, seVePuesto(m, suyos, p), c, CATALOGO[c].indexOf(id) + 1), id = (p: Puesto, c: Campo): string => CATALOGO[c][p[c] - 1]!;
    expect(id(toca(con({ ropa: "buzo stellar" }), "colorRopa", "rojo"), "ropa")).toBe("buzo");
    expect(id(toca(con({ gorro: "gorra stellar" }), "colorGorro", "rojo"), "gorro")).toBe("gorra visera");
    expect(id(toca(NADA, "colorStellar", "blanco"), "ropa")).toBe("buzo stellar");
    expect(id(toca(NADA, "colorBarba", "colorado"), "barba")).toBe("corta");
    expect(toca(con({ bigote: "clasico" }), "colorBarba", "colorado").barba).toBe(0);
  });

  it("elegir un peinado se ve siempre: lo que llevaba en la cabeza se saca, también la vincha y los auriculares", () => {
    const k = clave("Ana Quispe")!, m = elegirMuneco(k), suyos = personaDe(k).colores[0], n = CATALOGO.peinado.indexOf("rulos") + 1;
    for (const gorro of CATALOGO.gorro.slice(1)) {
      const p = con({ gorro }), queda = tocar(p, seVePuesto(m, suyos, p), "peinado", n);
      expect(piezas(m, escribir(queda)).pelo, gorro).toBe("rulos");
    }
  });

  it("la figura plana lleva siempre una pieza que sabe dibujar, y el muñeco dice qué tiene que bajar", () => {
    const azar = azarDe(21), plana = elegir(clave("Nora Vaca")!), muneco = elegirMuneco(clave("Nora Vaca")!);
    for (let i = 0; i < 400; i++) {
      const p = Object.fromEntries(CAMPOS.map((c) => [c, Math.floor(azar() * (CATALOGO[c].length + 1))])) as Puesto, dos = piezas(plana, escribir(p)), tres = piezas(muneco, escribir(p));
      for (const c of [dos.pelo, dos.cuerpo, dos.detalle]) expect(c).not.toContain(" ");
      expect(dos.suelto).not.toBe("atado");
      expect(Object.keys(dos)).not.toContain("pies");
      const aparte = [tres.pelo, tres.cuerpo, tres.detalle].some((x) => x.includes(" ")) || tres.suelto === "atado" || /barba|bigote/.test(tres.suma) || !!tres.pies || /aviador|lectura/.test(tres.cara) || p.festejo > 1;
      expect(!!tres.nuevo, escribir(p)).toBe(aparte);
    }
  });

  it("al azar nunca salen la barba ni lo de Stellar: eso se elige a propósito", () => {
    const azar = azarDe(5), k = clave("Mateo")!;
    let p = NADA;
    for (let i = 0; i < 400; i++) {
      p = sorpresa(p, lucen(k), azar);
      expect([p.barba, p.bigote, p.colorStellar]).toEqual([0, 0, 0]);
      for (const c of ["ropa", "gorro", "lleva", "medias"] as const) expect(deStellar(CATALOGO[c][p[c] - 1] ?? ""), c).toBe(false);
    }
  });

  it("no hay parches de eventos todavía, y no se ofrece ninguno", () => {
    expect(PARCHES).toEqual([]);
    expect(CATALOGO.parche).toEqual([]);
    expect(ofrece("parche", lucen(clave("Ana Quispe")!))).toEqual([]);
  });
});

describe("los colores que se ofrecen", () => {
  const oros = [0xffcc00, 0xffd24d];
  it("ninguno se confunde con el dorado de quien gana", () => {
    for (const oro of oros) {
      for (const { id, color } of TELAS) {
        expect(distancia(numero(color), oro), id).toBeGreaterThan(28);
        for (const q of ["protan", "deutan"] as const) expect(distancia(comoLoVe(q, numero(color)), comoLoVe(q, oro)), `${q} ${id}`).toBeGreaterThan(11);
      }
      for (const [id, ...suyos] of [...PELOS, ...PIELES]) expect(distancia(numero(suyos[0]), oro), id).toBeGreaterThan(19);
    }
  });
  it("dos telas seguidas se distinguen, y cada una combina con otra que existe", () => {
    TELAS.forEach(({ id, color, con: otra }, i) => {
      for (const b of TELAS.slice(i + 1)) expect(distancia(numero(color), numero(b.color)), `${id} y ${b.id}`).toBeGreaterThan(9);
      expect(TELAS.some((x) => x.id === otra && x.id !== id && !x.propia), id).toBe(true);
    });
  });
  it("la cara se lee en todas las pieles: los ojos y la boca contra la piel", () => {
    for (const [id, , sombra] of PELOS) expect(contraste(numero(sombra), 0xf6c09c), id).toBeGreaterThanOrEqual(4.5);
    for (const [id, piel, sombra] of PIELES) {
      expect(contraste(numero(piel), 0x171126), id).toBeGreaterThanOrEqual(2);
      expect(contraste(numero(piel), numero(sombra)), id).toBeGreaterThanOrEqual(1.3);
    }
  });
});
