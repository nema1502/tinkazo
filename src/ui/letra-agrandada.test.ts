// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PANTALLA_CHICA } from "./mundo/bandera";

/**
 * Lo que se encimaba con la letra agrandada o en una pantalla chica (#854). Lo muestra el navegador: acá queda en qué medidas rige cada
 * arreglo, para que un cambio de al lado no lo saque sin querer.
 */
const hoja = (cual: string): string => readFileSync(join(process.cwd(), "src", cual), "utf8").replace(/\r/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

type Pantalla = readonly [ancho: number, alto: number];
/** Si una medida de `@media` le toca a esa pantalla. Conoce solo las que se usan en estas reglas. */
function toca(medida: string, [w, h]: Pantalla): boolean {
  return medida.split(",").some((una) => una.split(" and ").every((parte) => {
    const [, que = "", n = "", de] = /\(([\w-]+): (\d+)(?:px)?(?:\/(\d+))?\)/.exec(parte) ?? [], cuanto = Number(n) / Number(de ?? 1);
    if (que === "max-width") return w <= cuanto;
    if (que === "min-width") return w >= cuanto;
    if (que === "max-height") return h <= cuanto;
    if (que === "min-height") return h >= cuanto;
    if (que === "min-aspect-ratio") return w / h >= cuanto;
    if (que === "max-aspect-ratio") return w / h <= cuanto;
    throw new Error(`medida que no se conoce: ${parte}`);
  }));
}
/** En qué medidas está escrita la regla que contiene ese texto. */
function medidasDe(css: string, regla: string): string[] {
  const salen: string[] = [];
  let medida = "";
  for (const linea of css.split("\n")) {
    if (linea.startsWith("@media")) medida = linea.slice(7, linea.indexOf("{")).trim();
    if (linea.includes(regla)) salen.push(medida);
    if (linea.startsWith("}") || (linea.startsWith("@media") && linea.trimEnd().endsWith("}"))) medida = "";
  }
  expect(salen.length, `no hay una regla con ${regla}`).toBeGreaterThan(0);
  return salen;
}
const rige = (css: string, regla: string, p: Pantalla): boolean => medidasDe(css, regla).some((m) => m === "" || toca(m, p));

/** Al 130 % cada pantalla mide 1,3 veces menos. */
const grande = (w: number, h: number): Pantalla => [Math.round(w / 1.3), Math.round(h / 1.3)];
const PARADOS = [[412, 785], [360, 640], [320, 568], grande(412, 785), grande(360, 640), grande(375, 667), grande(390, 664)] as const;

describe("Ganaron", () => {
  it("un apellido largo achica su letra antes de partirse, también en el orden de turnos del celular, que no está adentro de la escena", () => {
    const show = hoja("ui/show/show.css").split("\n"), donde = (que: string): string => (show.find((x) => x.includes(que)) ?? "").split("{")[0]?.replace(/, #_#_\)/, ")").trim() ?? "";
    const lugar = new DOMParser().parseFromString('<body data-mundo="1"><div id="vivo"><div class="vv-tabla"><ol class="sg-tabla sg-turnos"><li><div class="sg-dice"><b>Santisteban</b></div></li></ol></div></div></body>', "text/html");
    expect(lugar.querySelector(donde(".sg-dice { container-type: inline-size; }"))).not.toBeNull();
    expect(lugar.querySelector(donde("{ font-size: clamp(12px, 145cqi / var(--ocupa, var(--largo)), 1em); }"))?.textContent).toBe("Santisteban");
  });
  it("de a dos por renglón, el premio también achica su letra antes de partir una palabra", () => {
    expect(hoja("ui/show/quien-falta.css")).toMatch(/\.sg-dos \.sg-premio \{[^}]*font-size: clamp\(12px, 145cqi \/ var\(--largo, 5\), 16px\)/);
  });
  const falta = hoja("ui/show/quien-falta.css"), ganaron = hoja("ui/show/ganaron.css");
  it("la lista va al lado del QR solo con el celular acostado: parado quedaba una letra por renglón", () => {
    const alLado = ".sg-tabla:not(.sg-bloques:not(.sg-en-lista)) { margin-left: calc(var(--sg-lq) + 8px); }";
    for (const p of PARADOS) expect(rige(falta, alLado, p), p.join("x")).toBe(false);
    for (const p of [[800, 360], [844, 390], grande(800, 360)] as const) expect(rige(falta, alLado, p), p.join("x")).toBe(true);
  });
  it("en uno angosto el título entra entre el QR y la X, y le gana al tamaño de siempre", () => {
    const titulo = "body[data-mundo] :is(.sg-con-qr .sg-titulo, #_#_#_) { padding: 0 56px 0 calc(var(--sg-lq) + 10px); font-size: clamp(20px, 15vw - 20px, 27px); }";
    for (const p of [[320, 568], grande(360, 640), grande(412, 785)] as const) expect(rige(ganaron, titulo, p), p.join("x")).toBe(true);
    expect(rige(ganaron, titulo, [412, 785])).toBe(false);
    // Donde no entra entre los dos, va debajo del QR, y esa regla, que baja después, le gana a la de acá: achicarlo lo dejaba en 8 px con el zoom al doble.
    const despues = hoja("ui/show/despues.css"), debajo = "body[data-mundo] :is(.sg-con-qr .sg-titulo, #_#_#_) { margin-top: 56px; padding: 0; font-size: 22px; }";
    for (const p of [[206, 392], [180, 320], grande(320, 568)] as const) expect(rige(despues, debajo, p), p.join("x")).toBe(true);
    for (const p of [[320, 568], grande(360, 640)] as const) expect(rige(despues, debajo, p), p.join("x")).toBe(false);
  });
  it("con el zoom al doble los dibujos dejan su lugar al nombre, también en la lista del mundo del juego: la tecla tapaba a la primera persona", () => {
    const sin = ".sg-todos .sg-tabla :is(.sg-quien, .sg-cosa) { display: none; }";
    expect([rige(falta, sin, [160, 284]), rige(falta, sin, [206, 392]), rige(falta, sin, grande(320, 568)), rige(falta, sin, [320, 568])]).toEqual([true, true, true, false]);
  });
  it("la pregunta de No está se ve como tal aunque no haya bajado lo de quién falta: sus reglas van con el botón", () => {
    const show = hoja("ui/show/show.css");
    expect(medidasDe(show, ".sg-abajo .sg-ausente:has(.ausente-q) { position: absolute; left: 0; bottom: calc(100% + 14px); flex-wrap: wrap;")).toEqual([""]);
    expect(medidasDe(show, "body[data-mundo] :is(.sg .ausente-btn.si, #_#_#_) { background: var(--sg-tinta); color: #191919; }")).toEqual([""]);
    expect(medidasDe(show, "body[data-mundo] :is(.sg .ausente-q, #_#_) { flex: 1 0 100%;")).toEqual([""]);
  });
  it("con Más abierto en un celular corto el QR no tapa el menú", () => {
    for (const p of [[320, 568], grande(412, 785)] as const) expect(rige(falta, ":has(#mas-resultado[open]) .sg-qr", p), p.join("x")).toBe(true);
  });
  it("una lista que no entra se desvanece abajo", () => {
    // En proporción: con el zoom al doble la lista es baja, y 44 px fijos tapaban el nombre y el premio.
    expect(medidasDe(falta, ".sg-todos .sg-hay-mas { padding-bottom: min(36px, 4vh); mask-image: linear-gradient(#000 calc(100% - min(44px, 12%)), #0000); }")).toEqual([""]);
  });
  it("con el zoom al doble, y en el celular más chico con la letra agrandada, quienes ganaron van enteros y la tecla queda pegada abajo: a lo demás se baja con el dedo", () => {
    const css = hoja("ui/show/despues.css");
    // Pegada le gana a la que la deja en su lugar en el mundo del juego (un id y nueve clases, en show.css). Y mide solo la tecla, así asoma lo mismo
    // con una fila de botones debajo que con tres.
    const pegada = "body[data-mundo] :is(.sg-todos .sg-abajo, #_#_#_#_) { position: sticky; z-index: 6; bottom: 6px; height: 46px;";
    for (const regla of [".sg-todos .sg-tabla { overflow: visible;", pegada, "body[data-mundo] :is(.sala.sg, #_#_#_#_) { overflow: hidden auto; overscroll-behavior: contain;", ".sg-abajo #mas-resultado[open] > .row { left: 0; width: auto; min-width: 0; }"]) {
      for (const p of [[180, 320], [206, 392], [195, 422], grande(320, 568)] as const) expect(rige(css, regla, p), `${regla} ${p.join("x")}`).toBe(true);
      for (const p of [[360, 640], [320, 568], grande(360, 640), [800, 360]] as const) expect(rige(css, regla, p), `${regla} ${p.join("x")}`).toBe(false);
    }
  });
  it("acostado y con la letra agrandada el título y la cuenta van al lado, y los botones sin dibujo: el lugar es de quien ganó", () => {
    const alLado = "{ display: flex; flex-direction: row; flex-wrap: wrap; align-content: center; align-items: baseline;";
    for (const p of [grande(800, 360), grande(844, 390)] as const) expect(rige(falta, alLado, p), p.join("x")).toBe(true);
    for (const p of [[800, 360], [320, 568], [180, 320]] as const) expect(rige(falta, alLado, p), p.join("x")).toBe(false);
  });
  it("acostado y con el zoom al doble se baja con el dedo y los botones quedan pegados: la lista era una raya", () => {
    const css = hoja("ui/show/despues.css"), pegados = "body[data-mundo] :is(.sg-todos .sg-abajo, #_#_#_#_) { position: sticky; z-index: 6; bottom: 0;";
    for (const p of [[400, 180], [422, 195]] as const) expect(rige(css, pegados, p), p.join("x")).toBe(true);
    for (const p of [[800, 360], grande(800, 360), [180, 320]] as const) expect(rige(css, pegados, p), p.join("x")).toBe(false);
  });
  it("una palabra corta del premio no se parte con guion si entra en el renglón de abajo: doble salía do-ble", () => {
    for (const cual of ["ui/show/quien-falta.css", "ui/mundo/despues.css"]) for (const [cuerpo] of hoja(cual).matchAll(/\{[^{}]*hyphens: auto[^{}]*\}/g)) expect(cuerpo, cual).toContain("hyphenate-limit-chars: 11 5 4");
  });
  it("una palabra larga del premio, de a dos por renglón, no se sale del cartel", () => {
    expect(falta).toContain(".sg-dos .sg-premio { overflow-wrap: anywhere; hyphens: auto;");
  });
  it("donde el título va entre el QR y la X, el parlante baja: con la letra agrandada le tapaba la mitad", () => {
    const baja = ".sg-todos:is(.sg-con-qr, :has(.sg-nota)):has(> #st-sound) { --sg-son: 0px; }", css = hoja("ui/sonido-a-mano.css");
    for (const p of [[412, 785], [320, 568], grande(360, 640)] as const) expect(rige(css, baja, p), p.join("x")).toBe(true);
    for (const p of [[206, 392], grande(320, 568), [800, 360]] as const) expect(rige(css, baja, p), p.join("x")).toBe(false);
  });
  it("lo que dice el QR va contra el piso de la placa, y no encima del premio", () => {
    expect(hoja("ui/show/despues.css")).toContain(".sg-con-letra .sg-qr .sg-qr-letra { position: absolute; right: calc(100% + .7em); bottom: 0;");
  });
});

describe("de vuelta en la herramienta, los botones no tapan a quien ganó ni su premio", () => {
  const despues = hoja("ui/mundo/despues.css") + hoja("ui/mundo/despues-chica.css");
  it("la mesa ocupa lo que mide, así la escena termina arriba de ella", () => {
    expect(medidasDe(despues, "#momento-mesa#momento-mesa { z-index: 3; min-height: auto; }")).toEqual([""]);
  });
  it("con poco alto la gente deja su lugar y el cartel se ensancha", () => {
    for (const p of [[360, 640], [320, 568], [800, 360], [1024, 600], grande(412, 785), grande(1366, 768)] as const) {
      expect(rige(despues, "body[data-mundo-salio] .mu-publico { display: none; }", p), p.join("x")).toBe(true);
      expect(rige(despues, "--ancho: min(290px, (min(100vw, 760px) - 30px) / var(--son));", p), p.join("x")).toBe(true);
    }
    // En una compu con proyector la gente festeja y la línea del sello se lee, como siempre.
    const linea = "body[data-mundo-salio] main #sec-participants #tecla#tecla > .txstatus.ok:has(> a):not([style*=\"none\"]) { display: none !important; }";
    for (const p of [[412, 785], [1366, 650], [1280, 680]] as const) for (const regla of ["body[data-mundo-salio] .mu-publico { display: none; }", linea]) expect(rige(despues, regla, p), p.join("x")).toBe(false);
  });
  it("de cuatro a ocho en un celular corto: el nombre del juego deja su lugar, y en uno más corto también las figuras", () => {
    const nivel = "body[data-mundo-salio] .mu-escena:has(> .mu-varios) .mu-ver { display: none; }", figuras = "body[data-mundo-salio] .mu-varios .mu-levanta { display: none; }";
    for (const p of [[320, 568], grande(360, 640)] as const) expect(rige(despues, nivel, p), p.join("x")).toBe(true);
    expect([rige(despues, figuras, grande(360, 640)), rige(despues, figuras, [320, 568]), rige(despues, nivel, [412, 785])]).toEqual([true, false, false]);
  });
  it("desde cuatro premios, la letra del nombre y del premio sale de lo que mide su cartel, también acostado y en la tableta", () => {
    expect(medidasDe(despues, "body[data-mundo-despues] .mu-salieron:not(.mu-pocos) > .mu-premio { container-type: inline-size; }")).toEqual([""]);
    const cuerpo = (regla: string): string => new RegExp(`${regla.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")} \\{([^}]*)\\}`).exec(despues)?.[1] ?? "";
    for (const de of [".mu-salio .mu-n", ".mu-de-que"]) expect(cuerpo(`body[data-mundo-despues] .mu-salieron:not(.mu-pocos) ${de}`), de).toContain("font-size: clamp(12px, 145cqi / var(--largo)");
    // En el cartel de 96 px del celular acostado, supermercado (doce letras de .6 em) entra con sus bordes. Con la medida fija de antes se partía.
    expect(((96 * 1.45) / 12) * 0.6 * 12).toBeLessThan(96 - 8);
    expect(despues).not.toContain("--col");
  });
  it("lo de los celulares y las pantallas bajas baja aparte, con todo lo que mira adentro de lo que se pide, y nada más", () => {
    const chica = hoja("ui/mundo/despues-chica.css"), medidas = chica.split("\n").filter((x) => x.startsWith("@media")).map((x) => x.slice(7, x.indexOf("{")).trim());
    const pide = (p: Pantalla): boolean => toca(PANTALLA_CHICA, p);
    expect(medidas.length).toBeGreaterThan(10);
    for (let w = 160; w <= 1920; w += 20) for (let h = 160; h <= 1100; h += 20) if (medidas.some((m) => toca(m, [w, h]))) expect(pide([w, h]), `${w}x${h}`).toBe(true);
    expect([pide([1366, 768]), pide([768, 1024]), pide([412, 785]), pide([1366, 650])]).toEqual([false, false, true, true]);
    // Todo adentro de una medida: suelta, una regla solo valdría para algunos.
    expect(chica.replace(/@media[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, "").trim()).toBe("");
  });
  it("los botones de al lado se reparten el renglón: sin crecer, los que parten de cero medían 46 px y se pisaban", () => {
    const fila = "@media (max-height: 480px) and (min-width: 560px) { .mu-lado:has(#mundo-lado-comprobar) > .mu-chip { flex-grow: 1; flex-basis: 0; padding-inline: 8px; } }";
    expect(despues).toContain(fila);
    for (const cual of ["ui/mundo/despues.css", "ui/mundo/despues-chica.css", "ui/show/quien-falta.css", "ui/show/ganaron.css", "ui/show/despues.css"]) for (const [cuerpo] of hoja(cual).matchAll(/\{[^{}]*flex-basis: 0[^{}]*\}/g)) expect(cuerpo, cual).toContain("flex-grow: 1");
  });
  it("el final de un premio partido también achica su letra: Copacabana se cortaba a la mitad", () => {
    expect(despues).toMatch(/\.mu-partido > :last-child \{ font-size: clamp\(12px, 145cqi \/ var\(--largo\), max\(13px, \.85em\)\); \}/);
    const ancho = ".mu-repisa:not(.mu-salieron) > .mu-premio:has(.mu-partido) { width: 104px; }";
    expect([rige(despues, ancho, [412, 785]), rige(despues, ancho, [320, 568]), rige(despues, ancho, [1366, 768])]).toEqual([true, true, false]);
  });
  it("en el celular más angosto van uno debajo del otro: tres al lado partían los apellidos", () => {
    const columna = "body[data-mundo-salio] .mu-pocos { --ancho: calc(100vw - 30px); flex-direction: column;";
    for (const p of [grande(320, 568), [206, 392]] as const) expect(rige(despues, columna, p), p.join("x")).toBe(true);
    expect(rige(despues, columna, [320, 568])).toBe(false);
  });
  it("con el zoom al doble queda pegada solo la tecla, a todo el ancho: Ver a todos y Mandar tapaban a quien ganó", () => {
    const sola = "#momento-mesa#momento-mesa#momento-mesa { grid-area: 2 / 1 / 3 / -1; bottom: -112px; }";
    for (const p of [[206, 392], [180, 320], grande(320, 568), [400, 180], [422, 195]] as const) expect(rige(despues, sola, p), p.join("x")).toBe(true);
    for (const p of [[320, 568], [360, 640], grande(360, 640), [800, 360], grande(800, 360)] as const) expect(rige(despues, sola, p), p.join("x")).toBe(false);
    // Los tres de abajo van de a dos: en un renglón, Comprobar se salía y tapaba a Mandar.
    const deADos = ".mu-lado:has(#mundo-lado-comprobar) > .mu-chip { flex: 1 1 40%; flex-direction: row;";
    for (const p of [grande(320, 568), [160, 284]] as const) expect(rige(despues, deADos, p), p.join("x")).toBe(true);
    expect(rige(despues, deADos, [320, 568])).toBe(false);
  });
});

describe("la herramienta", () => {
  it("la nota y el aviso de los premios suben delante de la gente solo si se la ve: sin ella caían sobre los botones y el nombre del premio", () => {
    // El lugar lo hace la gente, con su propio margen: escondida no hay margen. Una regla que subiera a la nota valdría también sin nadie detrás.
    const todas = ["ui/mundo/mundo.css", "ui/mundo/despues.css", "ui/mundo/despues-chica.css", "ui/cupon-franja.css"].map(hoja).join("\n");
    const suben = [...todas.matchAll(/([^{}]+)\{([^{}]*margin(?:-top|-bottom)?: ?-\d\dpx[^{}]*)\}/g)].map(([, cual = ""]) => cual.trim()).filter((x) => /mu-(?:nota|junto|publico)/.test(x) && !x.includes("#tecla"));
    expect(suben.length).toBeGreaterThanOrEqual(2);
    for (const cual of suben) expect(cual).toMatch(/\.mu-publico(?::has\([^{}]*\))?$/);
    // Y es la que está pegada a ellos: en un stand, entre la gente y el aviso van sus botones.
    const chica = hoja("ui/mundo/despues-chica.css"), nota = ".mu-publico:has(+ .mu-junto:not(:empty), + .mu-junto + .mu-nota:not(:empty)) { margin-bottom: -40px; }";
    for (const p of [[160, 284], [400, 180], [320, 568], [412, 785]] as const) expect(rige(chica, nota, p), p.join("x")).toBe(true);
    expect(rige(chica, nota, [1366, 768])).toBe(false);
    for (const p of [[160, 284], [400, 180]] as const) expect(rige(chica, "body:not([data-mundo-despues], [data-stand=\"1\"]) :is(.mu-publico, .mu-premio .mu-cosa) { display: none; }", p), p.join("x")).toBe(true);
  });
  const mundo = hoja("ui/mundo/mundo.css"), ventanas = hoja("ui/mundo/ventanas.css");
  it("la tecla queda siempre a la vista, abajo", () => {
    expect(medidasDe(mundo, ".mu-hoja > :is(.mu-tecla, .mu-cuantas, #momento-mesa#momento-mesa) { position: sticky; bottom: 0;")).toEqual([""]);
    expect(mundo).not.toContain("data-mu-bajo");
  });
  it("Pantalla y Detalles van con su dibujo donde el cartel de Prueba tapaba lo de al lado", () => {
    const solo = "header :is(.mu-pantalla, .mu-detalles) { gap: 0; padding: 0; }";
    for (const p of [grande(1440, 900), [1240, 800], [1366, 768], [768, 1024]] as const) expect(rige(mundo, solo, p), p.join("x")).toBe(true);
    for (const p of [[1024, 600], [1440, 900]] as const) expect(rige(mundo, solo, p), p.join("x")).toBe(false);
  });
  it("acostado y con la letra agrandada, el nombre del sitio deja su lugar: el botón de Prueba tapaba Amigo secreto", () => {
    const sin = "header .wm-text { display: none; }";
    for (const p of [grande(800, 360), [400, 180], [320, 568]] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(true);
    for (const p of [[800, 360], [412, 785], [1366, 768]] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(false);
    // Y los modos van pegados al dibujo, no al medio.
    const pegados = "#turnos-opcion { align-self: flex-start; margin-left: 50px; }";
    expect([rige(mundo, pegados, grande(800, 360)), rige(mundo, pegados, [800, 360]), rige(mundo, pegados, [412, 785])]).toEqual([true, false, false]);
  });
  it("con muy poco alto, las figuras de quienes ganaron dejan su lugar también con nueve o más: los botones tapaban el premio", () => {
    const chica = hoja("ui/mundo/despues-chica.css"), sin = "body[data-mundo-salio] :is(.mu-levanta, .mu-ver) { display: none; }";
    expect([rige(chica, sin, grande(800, 360)), rige(chica, sin, [800, 360]), rige(chica, sin, [412, 785])]).toEqual([true, false, false]);
  });
  it("al bajar con el zoom al doble, lo que sube no se lee detrás de la cabecera, y acostado los de abajo van en un renglón", () => {
    const chica = hoja("ui/mundo/despues-chica.css"), fondo = "body[data-mundo-vivo] > header { background: var(--mu-base); }";
    for (const p of [[206, 392], [180, 320], grande(320, 568), [400, 180], [457, 206]] as const) expect(rige(chica, fondo, p), p.join("x")).toBe(true);
    for (const p of [[320, 568], [800, 360], grande(800, 360)] as const) expect(rige(chica, fondo, p), p.join("x")).toBe(false);
    const enUno = "#tecla#tecla > .mu-lado { flex-wrap: nowrap; min-height: 50px; }", asoma = "#momento-mesa#momento-mesa#momento-mesa { bottom: -58px; }";
    for (const regla of [enUno, asoma]) expect([rige(chica, regla, [400, 180]), rige(chica, regla, [457, 206]), rige(chica, regla, [206, 392])], regla).toEqual([true, true, false]);
    // De abajo para arriba: la gente, ese renglón y su aire dejan libre la cabecera, que mide 60.
    expect(180 - (52 + 8 + 7) - 50).toBeGreaterThanOrEqual(60);
  });
  it("Sorprendeme sigue a la vista con el celular acostado, y solo deja su lugar en uno parado y agrandado", () => {
    const sin = ".mu-abajo { display: none; }";
    // Un celular chico, o el navegador de adentro de una app, también es bajo: ahí se queda.
    for (const p of [[844, 390], [915, 412], [932, 430], [800, 360], [412, 785], [320, 568], [360, 500], [375, 515], [320, 454]] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(false);
    for (const p of [grande(360, 640), grande(320, 568)] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(true);
  });
  it("la repisa se desvanece en los bordes, también la de quienes ganaron con muy poco alto, y en la compu entran diez premios a la vez", () => {
    // Es la misma caja antes y después de sortear, y ninguna otra regla le saca el borde a la de cuatro a ocho.
    expect(mundo).toMatch(/\n\.mu-escena > \.mu-repisa \{[^}]*padding: 20px 14px 4px; mask-image: linear-gradient\(90deg, transparent, #000 14px/);
    expect(hoja("ui/mundo/despues.css") + hoja("ui/mundo/despues-chica.css")).not.toMatch(/\.mu-(?:salieron|varios|en-dos)[^{]*\{[^}]*mask-image/);
    const ancha = ".mu-repisa:not(.mu-salieron) > .mu-premio { flex-shrink: 1; min-width: 78px; }";
    for (const p of [[1366, 768], [1366, 650], [1920, 1080]] as const) {
      expect(rige(mundo, ancha, p), p.join("x")).toBe(true);
      expect(rige(mundo, ".mu-escena > .mu-repisa:not(.mu-salieron) { max-width: none; }", p), p.join("x")).toBe(true);
      // Diez premios y el botón de sumar otro, con dos píxeles entre cada uno y los bordes.
      expect(78 * 11 + 20, p.join("x")).toBeLessThanOrEqual(p[0] - 372 - 28);
    }
    expect(rige(mundo, ancha, [412, 785])).toBe(false);
    // Una palabra larga achica su letra según lo que mide cada premio.
    expect(mundo).toMatch(/\.mu-repisa:not\(\.mu-salieron\) \.mu-n \{[^}]*font-size: clamp\(12px, 150cqi \/ var\(--largo/);
  });
  it("el nombre de un premio tiene todo el renglón en cualquier celular, y tres renglones en la repisa", () => {
    for (const p of PARADOS) expect(rige(ventanas, ".mu-tarjeta { grid-template-columns: 44px 58px minmax(0, 1fr); row-gap: 0; }", p), p.join("x")).toBe(true);
    expect(mundo).toMatch(/\.mu-repisa:not\(\.mu-salieron\) \.mu-n \{[^}]*-webkit-line-clamp: 3/);
  });
});

describe("quien ganó, con el celular acostado y el zoom al doble", () => {
  it("lo que dice el QR no se escribe encima del premio: cuenta también sus renglones. Con tan poco alto el QR no va: tapaba Cerrar", () => {
    expect(readFileSync("src/ui/show/show.ts", "utf8")).toContain("...(premio?.renglones ?? []).map((r) => medirTexto(r, premio?.px ?? 0))");
    const css = hoja("ui/show/despues.css"), letra = "body[data-mundo] :is(.sg-gano .sg-qr, #_#_#_) { display: none; }";
    expect([rige(css, letra, [400, 180]), rige(css, letra, [800, 360])]).toEqual([true, false]);
  });
  it("en el celular más angosto el QR no queda debajo del parlante", () => {
    const css = hoja("ui/show/despues.css"), qr = "100vw - 108px";
    expect([rige(css, qr, [160, 284]), rige(css, qr, [360, 640])]).toEqual([true, false]);
  });
});

describe("la pantalla con el QR", () => {
  const css = hoja("juntos/mundo/pantalla.css");
  it("en un celular chico con la letra agrandada va una cosa debajo de la otra", () => {
    const columna = ".vp { display: flex; flex-direction: column; }", encimada = ".vp:has(.vp-nom .nom) .vp-premios { display: none; }";
    for (const p of [grande(360, 640), grande(375, 667), [206, 392]] as const) {
      expect(rige(css, columna, p), p.join("x")).toBe(true);
      expect(rige(css, encimada, p), p.join("x")).toBe(false);
    }
    expect(rige(css, columna, [320, 568])).toBe(false);
  });
  it("y ahí el QR va arriba, justo después de los botones: es lo que se vino a mostrar", () => {
    const orden = (cual: string): number => Number(new RegExp(`${cual} \\{ order: (-?\\d+)`).exec(css)?.[1] ?? 0);
    expect([orden("\\.vp-mandos"), orden("\\.vp > \\.vp-qr")]).toEqual([-2, -1]);
    expect(rige(css, ".vp > .vp-qr { order: -1;", grande(360, 640))).toBe(true);
    expect(rige(css, ".vp > .vp-qr { order: -1;", [412, 785])).toBe(false);
    // En el más angosto los botones ocupan media pantalla: arriba de él queda solo la tecla.
    const primero = ".vp .vp-mandos.vp-mandos > .vp-tecla { order: -2; align-self: stretch; margin: 8px 18px 0; }";
    expect(medidasDe(css, ".vp > .vp-mandos { display: contents; }")).toEqual(medidasDe(css, primero));
    expect([rige(css, primero, [160, 284]), rige(css, primero, [180, 320]), rige(css, primero, grande(360, 640))]).toEqual([true, true, false]);
  });
  it("acostado y agrandado la gente no tapa los premios", () => {
    const sinGente = "(max-height: 300px) { .vp-gente { display: none; } }";
    expect(rige(css, sinGente, grande(800, 360))).toBe(true);
    expect(rige(css, sinGente, [800, 360])).toBe(false);
  });
  it("acostado con seis premios o más, la gente deja su lugar a la segunda fila y queda cuántos son", () => {
    const fila = ".vp-dice:has(.vp-premios > :nth-child(6)) ~ .vp-gente .vp-grupo { display: none; }";
    for (const p of [[800, 360], [844, 390], [915, 412]] as const) expect(rige(css, fila, p), p.join("x")).toBe(true);
    for (const p of [[412, 785], [1366, 768]] as const) expect(rige(css, fila, p), p.join("x")).toBe(false);
  });
  it("acostado, un nombre corto de premio entra en su lugar: Termo salía cortado", () => {
    for (const p of [[800, 360], grande(800, 360)] as const) expect(rige(css, ".vp-premios > li { min-width: 4.4em; }", p), p.join("x")).toBe(true);
    expect(rige(css, ".vp-premios > li { min-width: 4.4em; }", [412, 785])).toBe(false);
  });
  it("acostado y con el zoom al doble los botones van al lado del QR y no encima", () => {
    const alLado = ".vp { display: grid; grid-template-columns: calc(100vh - 24px) minmax(0, 1fr);";
    for (const p of [[400, 180], [422, 195]] as const) expect(rige(css, alLado, p), p.join("x")).toBe(true);
    for (const p of [[800, 360], grande(800, 360), [206, 392]] as const) expect(rige(css, alLado, p), p.join("x")).toBe(false);
  });
});
