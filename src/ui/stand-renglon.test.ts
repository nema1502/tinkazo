import { describe, expect, it } from "vitest";
import { BORRADO, BUSCAR, puedeSerSuyo, renglonDe, type Seguido, seguirRenglones } from "./stand-renglon";

/** Un cuadro con estos renglones, y el de quien se sumó como `nombre`. Cada `queda` es lo que se ve después de una tecla. */
function cuadro(lineas: string[], nombre: string) {
  let antes = lineas;
  const x: Seguido = { linea: BUSCAR, dice: nombre };
  seguirRenglones([], antes, [x], false);
  const cambia = (escrito: boolean, ...ahora: string[]): void => {
    seguirRenglones(antes, ahora, [x], escrito);
    antes = ahora;
  };
  const queda = (...ahora: string[]): void => cambia(true, ...ahora);
  const teclea = (i: number, texto: string): void => {
    for (let k = (antes[i] ?? "").length - 1; k >= 0; k--) queda(...antes.map((l, j) => (j === i ? l.slice(0, k) : l)));
    for (let k = 1; k <= texto.length; k++) queda(...antes.map((l, j) => (j === i ? texto.slice(0, k) : l)));
  };
  return { x, cambia, queda, teclea, donde: () => renglonDe({ nombre, renglon: x.linea >= 0 ? x.dice : undefined }, antes, []) };
}

describe("de quién es cada renglón del cuadro", () => {
  it("si borran su renglón, el que se escribe después a mano es de otra persona, aunque se parezca", () => {
    for (const [suyo, otra] of [["Juan", "Juana"], ["Maria", "Mario"], ["Ana", "Ana Rojas"], ["Juan Mamani", "Rosa Mamani"]] as const) {
      // Se borra el renglón entero y se escribe uno nuevo al final. En el camino, Juana pasa por Juan.
      const c = cuadro([suyo, "Beto"], suyo);
      c.queda("Beto");
      c.queda("Beto", "");
      c.teclea(1, otra);
      expect([c.x.linea, c.donde()], otra).toEqual([BORRADO, -1]);
      // Y borrando letra por letra, en el mismo renglón: es como escribirle encima. Con el apellido que faltaba sigue siendo él.
      const d = cuadro([suyo, "Beto"], suyo);
      d.teclea(0, otra);
      expect([d.x.linea, d.donde()], otra).toEqual([0, otra === "Ana Rojas" ? 0 : -1]);
      // Ya estaba escrita antes: tampoco.
      const e = cuadro([suyo, otra], suyo);
      e.queda(otra);
      expect(e.donde(), otra).toBe(-1);
      // Se lo sacó con su cruz y se sumó a la otra desde el campo, sin escribir en el cuadro: cambia una sola línea.
      const f = cuadro(["Beto", suyo], suyo);
      f.cambia(false, "Beto", otra);
      expect([f.x.linea, f.donde()], otra).toEqual([BORRADO, -1]);
    }
  });

  it("vaciar el renglón y escribirlo de nuevo es corregirlo, y dejarlo vacío o sacar la línea es borrarlo", () => {
    const c = cuadro(["Ana", "Juan", "Beto"], "Juan");
    c.teclea(1, "");
    expect(c.x.linea).toBe(1);
    c.teclea(1, "Juan Pérez");
    expect([c.x, c.donde()]).toEqual([{ linea: 1, dice: "Juan Pérez" }, 1]);
    // Se fue del cuadro con el renglón vacío: lo que se escriba ahí después es de otra persona.
    c.teclea(1, "");
    c.cambia(false, "Ana", "", "Beto");
    expect(c.x.linea).toBe(BORRADO);
    const d = cuadro(["Ana", "Juan", "Beto"], "Juan");
    d.teclea(1, "");
    d.queda("Ana", "Beto");
    expect([d.x.linea, d.donde()]).toEqual([BORRADO, -1]);
  });

  it("el que se corrige en su lugar sigue siendo suyo, también si después cambia el resto de la lista", () => {
    const c = cuadro(["Ana", "Jaun Peres", "Beto"], "Jaun Peres");
    c.queda("Ana", "Juan Peres", "Beto");
    c.queda("Ana", "Juan Perez", "Beto");
    c.queda("Ana", "Juan Perez", "Beto", "Nora");
    c.queda("Juan Perez", "Beto", "Nora");
    expect([c.x, c.donde()]).toEqual([{ linea: 0, dice: "Juan Perez" }, 0]);
    // Se ordena la lista de una vez: vale el que dice lo mismo.
    c.queda("Nora", "Beto", "Juan Perez");
    expect(c.donde()).toBe(2);
  });

  it("si escriben a Juana encima de Juan no es él, aunque cambie una sola letra, y tampoco se afirma que no está", () => {
    for (const [suyo, otra] of [["Juan", "Juana"], ["Juana", "Juan"], ["Maria", "Mario"], ["Daniel", "Daniela"], ["Marta", "Maria"], ["Clara", "Carla"], ["Juan Paz", "Juana Paz"], ["Dario Rojas", "Mario Rojas"], ["Juan P.", "Juan M."], ["Juan P.", "Juan Mamani"], ["Ana Li", "Ana Wu"], ["Juan A", "Juan B"], ["Ana 1", "Ana 2"], ["Persona 117", "Persona 118"], ["Juan Paz", "Juan Li"], ["Maira", "Maria"]] as const) {
      // Con el cursor al final, o seleccionando el nombre y escribiendo encima: el renglón es el mismo.
      const c = cuadro([suyo, "Beto"], suyo);
      c.queda(otra, "Beto");
      expect([c.x, c.donde(), puedeSerSuyo(suyo, otra)], otra).toEqual([{ linea: 0, dice: otra }, -1, true]);
    }
  });

  it("una letra corregida en el apellido es él, y en el primer nombre solo dos letras dadas vuelta", () => {
    const de = (nombre: string, renglon: string): number => renglonDe({ nombre, renglon }, [renglon], []);
    expect([de("Jaun Peres", "Juan Pérez"), de("Jaun", "Juan"), de("Mariela Condri", "Mariela Condori")]).toEqual([0, 0, 0]);
    // Con una palabra más o menos, o el apellido en su inicial.
    expect([de("Juan P.", "Juan Pérez"), de("Juan Pérez Mamani", "Juan P."), de("Ana", "Ana Li"), de("Ana de la Paz", "Ana Paz"), de("Ana P. Quispe", "Ana Paz Quispe")]).toEqual([0, 0, 0, 0, 0]);
    expect([de("Rosa Paz", "Nora Paz"), de("Juan Mamani", "Rosa Mamani"), de("Ana Paz", "Eva Paz")]).toEqual([-1, -1, -1]);
  });

  it("si en su renglón escriben a otra persona, deja de ser suyo", () => {
    const c = cuadro(["Juan", "Beto"], "Juan");
    c.queda("P", "Beto");
    c.queda("Pe", "Beto");
    expect([c.x, c.donde()]).toEqual([{ linea: 0, dice: "Pe" }, -1]);
  });

  it("sin haberlo seguido, vale el que está igual o el único que cambia en una tilde, una mayúscula o un signo", () => {
    const de = (nombre: string, ...renglones: string[]): number => renglonDe({ nombre }, renglones, []);
    expect(de("jose quispe", "Beto", "José Quispe")).toBe(1);
    expect(de("Ana", "ANA", "Ana")).toBe(1);
    expect(de("ana", "ANA", "Ana")).toBe(-1);
    expect(de("Ana", "Ana Paz")).toBe(-1);
    expect(de("Jaun", "Juan")).toBe(-1);
    // El de otra persona nunca: Mari es de otro celular y se lo corrigieron.
    expect(renglonDe({ nombre: "Maria" }, ["Maria"], [{ nombre: "Mari", renglon: "Maria" }])).toBe(-1);
  });

  it("en un nombre de dos o tres letras, una sola cambiada puede ser él o no: no se dice ninguna de las dos cosas", () => {
    for (const [a, b] of [["李伟", "李玮"], ["王小明", "王晓明"], ["Ana", "Ada"], ["김민수", "김민서"]] as const) {
      expect([renglonDe({ nombre: a, renglon: b }, [b], []), puedeSerSuyo(a, b)], a).toEqual([-1, true]);
    }
    expect(puedeSerSuyo("李伟", "王芳")).toBe(false);
  });
});
