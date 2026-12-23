import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lo que se veía mal en la herramienta (#773), en las hojas de estilos: el navegador es quien lo muestra, y acá queda cada regla que lo
 * cuida para que un cambio de al lado no la saque sin querer.
 */
const hoja = (cual: string): string => readFileSync(join(process.cwd(), "src/ui", cual), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const despues = hoja("mundo/despues.css"), ventanas = hoja("mundo/ventanas.css"), ficha = hoja("../ficha.css"), show = hoja("show/show.css"), sigue = hoja("show/que-sigue.css");

/** Lo que pone la hoja en las reglas que nombran ese selector tal cual. */
function pone(css: string, selector: string): string {
  const van = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, cual = ""]) => cual.trim() === selector).map(([, , que = ""]) => que);
  expect(van.length, `no hay una regla ${selector}`).toBeGreaterThan(0);
  return van.join(";");
}

describe("las letras entran enteras", () => {
  it("la tecla que sigue deja lugar para la cola de la g, la j y la y: su renglón es más alto que la letra", () => {
    const suya = pone(despues, ".mu-sigue-t");
    expect(suya).toContain("overflow: hidden");
    expect(Number(/line-height: ([\d.]+)/.exec(suya)?.[1])).toBeGreaterThanOrEqual(1.25);
  });
  it("los nombres de la tarima no se recortan", () => {
    expect(pone(despues, "body[data-mundo-despues] .mu-pocos .mu-letrero > span")).toContain("overflow: visible");
  });
  it("una palabra larga achica su letra antes de partirse, en la tarima, en los turnos y en los estantes", () => {
    const porPalabra = /font-size: [^;]*var\(--largo/;
    expect(pone(despues, "body[data-mundo-despues] .mu-pocos .mu-salio .mu-n")).toMatch(porPalabra);
    expect(pone(despues, "body[data-mundo-despues] .mu-pocos .mu-de-que")).toMatch(porPalabra);
    expect(pone(despues, "body[data-mundo-despues] .mu-varios .mu-salio .mu-n")).toMatch(porPalabra);
    expect(pone(ventanas, ".mu-cosas button > :last-child")).toMatch(porPalabra);
    expect(pone(show, "body[data-mundo] :is(:is(.sg-turnos, .sg-dos) .sg-dice b, #_#_)")).toMatch(porPalabra);
    // La letra se mide contra la caja del nombre, en los turnos y con la lista de a dos.
    expect(pone(show, ":is(.sg-turnos, .sg-dos) .sg-dice")).toContain("container-type: inline-size");
  });
});

describe("nada tapa ni parte lo que se usa", () => {
  it("con Más abierto, los que faltan en un solo juego se corren: tapaban Otro juego", () => {
    expect(pone(sigue, ".sg-con-tira .sg-juntos.sg-encima, .sg-abajo:has(#mas-resultado[open]) .sg-juntos.sg-encima")).toContain("visibility: hidden");
  });
  it("el foco se ve en el borde del campo, y el halo de antes no lo parte al medio", () => {
    expect(pone(ventanas, ".mu-campo input:focus-visible")).toContain("box-shadow: none");
    expect(pone(ventanas, ".mu-campo:focus-within")).toContain("box-shadow: inset");
  });
  it("la lista como texto es el cuadro, también sin el cursor adentro: el dibujo de antes no vuelve", () => {
    expect(pone(ventanas, "body[data-mundo-vivo] main #sec-participants #momento-lista .cuadro-columnas")).toContain("display: none !important");
  });
  it("Privacidad mide lo que dice", () => {
    expect(pone(ficha, "body[data-mundo-vivo] main #sec-participants #momento-mesa .amigo-privacidad-fila")).toContain("width: fit-content");
  });
  it("en el celular, cuántas son va al lado del título, y deja el lugar de los dos botones", () => {
    expect(pone(ventanas, "#mundo-gente .mu-v-cab > .mu-num")).toContain("margin-right: 100px");
    expect(ventanas).not.toContain("grid-area: 2 / 1");
  });
});

describe("con el zoom al 200 % y una falla al sellar", () => {
  it("los premios le dejan el lugar al aviso, y solo entonces", () => {
    const bajita = despues.slice(despues.indexOf("@media (max-height: 340px)"));
    const regla = bajita.split("\n").find((l) => l.includes(".mu-repisa")) ?? "";
    expect(regla).toContain(".mu-repisa { display: none; }");
    expect(regla).toContain(':has(.txstatus.bad:not(:empty))');
    // Y la línea de la cuenta no sube encima del aviso.
    expect(bajita.split("\n").find((l) => l.includes("margin-top: -30px"))).toContain('.txstatus.bad:not(:empty)');
  });
});
