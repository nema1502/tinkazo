import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lo que se veía mal en la herramienta (#773), en las hojas de estilos: el navegador es quien lo muestra, y acá queda cada regla que lo
 * cuida para que un cambio de al lado no la saque sin querer.
 */
const hoja = (cual: string): string => readFileSync(join(process.cwd(), "src/ui", cual), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const despues = hoja("mundo/despues.css") + hoja("mundo/despues-chica.css"), ventanas = hoja("mundo/ventanas.css"), ficha = hoja("../ficha.css"), show = hoja("show/show.css"), sigue = hoja("show/que-sigue.css");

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
    expect(pone(despues, "body[data-mundo-despues] .mu-salieron:not(.mu-pocos) .mu-salio .mu-n")).toMatch(porPalabra);
    expect(pone(ventanas, ".mu-cosas button > :last-child")).toMatch(porPalabra);
    expect(pone(show, "body[data-mundo] :is(:is(.sg-todos:not(.sg-al-pie), .sg-turnos) .sg-dice b, #_#_)")).toMatch(porPalabra);
    // La letra se mide contra la caja del nombre, en los turnos y con la lista de a dos.
    expect(pone(show, ":is(.sg-todos:not(.sg-al-pie), .sg-turnos) .sg-dice")).toContain("container-type: inline-size");
  });
});

describe("nada tapa ni parte lo que se usa", () => {
  it("en una compu chica los modos van con su palabra y los botones del costado con su dibujo: con todo escrito, un nombre largo tapaba el último modo", () => {
    const css = hoja("mundo/mundo.css");
    const cuando = /@media ([^{]+?) \{ body\[data-mundo-vivo\] main #sec-participants #modo-botones \.modo-op \.modo-tit \{/.exec(css)?.[1];
    expect(cuando).toBe("(min-width: 700px) and (max-width: 1099px) and (min-height: 481px), (min-width: 1240px)");
    // De 1100 a 1119 los del costado, con su palabra, tapaban el modo de Amigo secreto.
    const chica = /@media \(min-width: 1100px\) and \(max-width: 1119px\), \(min-width: 1240px\) and \(max-width: 1439px\), \(min-width: 700px\) and \(max-width: 899px\) \{([\s\S]*?)\n\}/.exec(css.replace(/\r/g, ""))?.[1] ?? "";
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
    const regla = bajita.split("\n").find((l) => l.includes(".mu-escena > .mu-repisa")) ?? "";
    expect(regla).toContain(".mu-repisa { display: none; }");
    expect(regla).toContain(':has(.txstatus.bad:not(:empty))');
    // Y la línea de la cuenta no sube encima del aviso.
    expect(bajita.split("\n").find((l) => l.includes("margin-top: -30px"))).toContain('.txstatus.bad:not(:empty)');
  });
});

describe("la caja de la red en el celular (#593)", () => {
  const mundo = hoja("mundo/mundo.css");
  it("a 360 el botón cede ancho a la frase sin recortar su texto", () => {
    const chico = mundo.split("@media (max-width: 420px) {")[1]?.split("\n}")[0] ?? "";
    const boton = pone(chico, ".mu-hoja #red-estado .red-frase .mini");
    expect(boton).toContain("white-space: normal");
    expect(boton).toContain("max-width: 116px");
  });
  it("acostado, sin una acción, la caja no reserva el lugar del detalle oculto y los premios dejan lugar a la gente", () => {
    expect(mundo).not.toContain(":has(+ .txdetalle) { margin-bottom: 56px;");
    const aviso = mundo.split(".mu-hoja:has(#red-estado:not(.rojo) > *):not(:has(#red-estado button)) .mu-escena {")[1]?.split("\n  }")[0] ?? "";
    expect(pone(aviso, "& > .mu-repisa:not(.mu-salieron) > .mu-premio")).toContain("flex-direction: row");
    expect(pone(aviso, "& > .mu-cortas")).toContain("align-self: flex-end");
  });
});

describe("con cinco premios, se ven todos y enteros", () => {
  const mundo = hoja("mundo/mundo.css"), premios = readFileSync(join(process.cwd(), "src/ui/mundo/premios.ts"), "utf8");
  it("antes de sellar el premio va en tres renglones, y al cerrar su ventana la repisa vuelve al primero", () => {
    const suyo = pone(mundo, ".mu-repisa:not(.mu-salieron) .mu-n");
    expect(suyo).toContain("white-space: normal");
    expect(suyo).toContain("-webkit-line-clamp: 3");
    expect(premios).toContain("alCerrar: () => { cerrarTira(); pintarRepisa(); repisa.scrollLeft = 0;");
  });
  it("acostado, con un aviso en la espera, los premios al costado se leen enteros en dos renglones, sin cortar palabras", () => {
    const enLaEspera = "body[data-mundo-despues]:not([data-mundo-salio]) .mu-hoja:has(#red-estado > *) .mu-repisa:not(:has(.mu-salio))";
    const fila = enLaEspera.replace(" .mu-repisa", " .mu-escena > .mu-repisa");
    expect(pone(mundo, fila)).toContain("scrollbar-width: thin");
    expect(pone(mundo, ".mu-escena > .mu-repisa")).toContain("overflow: auto hidden");
    const nombre = pone(mundo, `${enLaEspera} .mu-n`);
    for (const regla of ["white-space: normal", "overflow-wrap: normal", "min-width: min-content", "max-width: calc(var(--renglon"]) expect(nombre).toContain(regla);
    // Uno largo, que en otros carteles va con el medio cortado, acá va entero.
    expect(nombre).toContain("--partes: none");
    expect(pone(despues, ".mu-partido > *")).toContain("display: var(--partes, block)");
    expect(pone(mundo, `${enLaEspera} .mu-partido::before`)).toContain("content: attr(data-entero)");
  });
  it("el nombre de quien ganó tiene tres renglones, también con nueve o más, para que no se lea como el de otra persona", () => {
    const [todos, suyo, premio] = [".mu-n", ".mu-salio .mu-n", ".mu-de-que"].map((x) => pone(despues, `body[data-mundo-despues] .mu-salieron:not(.mu-pocos) ${x}`));
    expect(todos).toContain("white-space: normal");
    expect(suyo).toContain("-webkit-line-clamp: 3");
    expect(premio).toContain("white-space: normal");
    expect(premio).toContain("-webkit-line-clamp: 3");
  });
  it("en un celular corto quienes ganaron van en dos filas y la gente les deja el lugar", () => {
    const corto = despues.slice(despues.indexOf("@media (max-width: 699px) and (min-height: 481px) and (max-height: 700px) {"));
    const bloque = corto.slice(0, corto.indexOf("\n}"));
    expect(bloque).toContain("flex-wrap: wrap");
    const bajo = despues.slice(despues.indexOf("@media (max-height: 700px) and (max-width: 699px), (max-height: 620px) {"));
    expect(bajo.slice(0, bajo.indexOf("\n}"))).toContain("body[data-mundo-salio] .mu-publico { display: none; }");
  });
  it("la tecla que sigue lee el premio entero en el celular: hasta tres renglones", () => {
    const celular = despues.slice(despues.indexOf("@media (max-width: 699px) {"));
    expect(celular.slice(0, celular.indexOf("\n}"))).toContain("-webkit-line-clamp: 3");
  });
});
