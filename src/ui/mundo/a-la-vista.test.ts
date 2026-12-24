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
    expect(pone(show, "body[data-mundo] :is(.sg-todos:not(.sg-al-pie) .sg-dice b, #_#_)")).toMatch(porPalabra);
    // La letra se mide contra la caja del nombre, en los turnos y con la lista de a dos.
    expect(pone(show, ".sg-todos:not(.sg-al-pie) .sg-dice")).toContain("container-type: inline-size");
  });
});

describe("nada tapa ni parte lo que se usa", () => {
  it("en una compu chica los modos van con su palabra y los botones del costado con su dibujo: con todo escrito, un nombre largo tapaba el último modo", () => {
    const css = hoja("mundo/mundo.css");
    const cuando = /@media ([^{]+?) \{ body\[data-mundo-vivo\] main #sec-participants #modo-botones \.modo-op \.modo-tit \{/.exec(css)?.[1];
    expect(cuando).toBe("(min-width: 700px) and (max-width: 1099px) and (min-height: 481px), (min-width: 1240px)");
    const chica = /@media \(min-width: 1100px\) and \(max-width: 1439px\), \(min-width: 700px\) and \(max-width: 899px\) \{([\s\S]*?)\n\}/.exec(css.replace(/\r/g, ""))?.[1] ?? "";
    expect(chica).toContain("header :is(.mu-pantalla, .mu-detalles) { gap: 0; padding: 0; }");
    expect(chica).toMatch(/header :is\(\.mu-pantalla, \.mu-detalles\) span \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); \}/);
  });
  it("al preparar el aparato, la línea de que ya se confirmó quién es va al medio, como lo demás", () => {
    expect(pone(hoja("ventanas/contenido.css"), "body[data-ventanas] .ll-aparato :is(.cl-pasos, .cl-estado)")).toContain("text-align: center");
  });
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

describe("con cinco premios, se ven todos y enteros", () => {
  const mundo = hoja("mundo/mundo.css"), premios = readFileSync(join(process.cwd(), "src/ui/mundo/premios.ts"), "utf8");
  it("antes de sellar el premio va en tres renglones, y al cerrar su ventana la repisa vuelve al primero", () => {
    const suyo = pone(mundo, ".mu-repisa:not(.mu-salieron) .mu-n");
    expect(suyo).toContain("white-space: normal");
    expect(suyo).toContain("-webkit-line-clamp: 3");
    expect(premios).toContain("alCerrar: () => { cerrarTira(); pintarRepisa(); repisa.scrollLeft = 0; }");
  });
  it("el nombre de quien ganó tiene tres renglones, para que no se lea como el de otra persona", () => {
    expect(pone(despues, "body[data-mundo-despues] .mu-varios .mu-salio .mu-n")).toContain("-webkit-line-clamp: 3");
  });
  it("con nueve o más, el nombre tampoco se corta en un renglón", () => {
    const suyo = pone(despues, "body[data-mundo-salio] .mu-salieron:not(.mu-pocos):not(.mu-varios) .mu-n");
    expect(suyo).toContain("white-space: normal");
    expect(suyo).toContain("-webkit-line-clamp: 3");
    expect(pone(despues, "body[data-mundo-salio] .mu-salieron:not(.mu-pocos):not(.mu-varios) .mu-de-que")).toContain("-webkit-line-clamp: 3");
  });
  it("en un celular corto quienes ganaron van en dos filas y la gente les deja el lugar", () => {
    const corto = despues.slice(despues.indexOf("@media (max-width: 699px) and (min-height: 481px) and (max-height: 700px) {"));
    const bloque = corto.slice(0, corto.indexOf("\n}"));
    expect(bloque).toContain("flex-wrap: wrap");
    const bajo = despues.slice(despues.indexOf("@media (max-height: 700px) and (max-width: 699px), (max-height: 620px) {"));
    expect(bajo.slice(0, bajo.indexOf("\n}"))).toContain("body[data-mundo-salio] .mu-publico { display: none; }");
    // El premio también entra entero: Entrada doble al cine salía cortado con diez.
    for (const cuales of ["body[data-mundo-despues] .mu-varios", "body[data-mundo-salio] .mu-salieron:not(.mu-pocos):not(.mu-varios)"]) expect(pone(despues, `${cuales} .mu-de-que`)).toContain("-webkit-line-clamp: 3");
  });
  it("la tecla que sigue lee el premio entero en el celular: hasta tres renglones", () => {
    const celular = despues.slice(despues.indexOf("@media (max-width: 699px) {"));
    expect(celular.slice(0, celular.indexOf("\n}"))).toContain("-webkit-line-clamp: 3");
  });
});
