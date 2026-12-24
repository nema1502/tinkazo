import { afterEach, describe, expect, it } from "vitest";
import { comoLoVe, contraste, distancia, numero } from "../ayuda-de-pruebas-color";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { paleta } from "../games/tres/gente/colores";
import { TINTA as EN_3D } from "../games/tres/gente/cosas";
import { clave, claveSola, SEPARADOR, VESTIDOR, type Clave } from "../personajes/clave";
import { elegir, personaDe } from "../personajes/figuras";
import * as TINTA from "../personajes/tintas";
import { clavesDePersonas } from "../quien-es-quien";
import { CAMPOS, CATALOGO, colores, enchufe, escribir, leer, NADA, ofrece, piezas, PELOS, PIELES, seVePuesto, sorpresa, TELAS, tocar, vaLleva, type Campo, type Puesto } from "./codigo";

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
    expect([PIELES, PELOS, TELAS, CATALOGO.gorro].map((l) => l.length)).toEqual([8, 11, 14, 9]);
  });

  it("lo roto, lo raro y lo de una versión que no conocemos no se lee", () => {
    for (const malo of ["", "1", "0", "2aaa", "1 23", "1<b>", "1A", "1ñ", "1\u0001", `1${"a".repeat(33)}`, "javascript:alert(1)", "__proto__", null, undefined, 12, {}, ["12"], "12\n"]) expect(leer(malo), String(malo)).toBeNull();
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
      expect(k.split(SEPARADOR)).toHaveLength(4);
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

describe("lo que se ofrece", () => {
  it("lo que sale de cualquier nombre está en el catálogo, y se marca", () => {
    for (let i = 0; i < 400; i++) {
      const k = clave(`n${i}`)!, van = lucen(k), m = elegirMuneco(k);
      for (const c of CAMPOS) if (CATALOGO[c].length && !(c === "colorGorro" || c === "colorDetalle")) expect(van[c], `${c} de n${i}`).toBeGreaterThan(0);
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
    for (const c of ["peinado", "gorro", "ropa", "pestanas", "festejo"] as const) for (const n of NOMBRES) expect(ofrece(c, lucen(clave(n)!))).toHaveLength(CATALOGO[c].length);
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
