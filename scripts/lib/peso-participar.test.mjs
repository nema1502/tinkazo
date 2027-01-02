import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TOPES, TOPE_DE_NOMBRES, esSoloDelCelular, excesos, hojasDelHtml, informe, loQueBajaCon, medir, nombresDeLaEntrada, trozosDelHtml } from "./peso-participar.mjs";

const carpetas = [];
afterEach(() => {
  for (const c of carpetas.splice(0)) rmSync(c, { recursive: true, force: true });
});

/**
 * Un dist de mentira: el HTML, los trozos y, si se pide, el mapa de cada uno. Los de `aparte` están en el sitio pero el HTML no
 * los pide: son los que la página baja con import(). `atributos`, los que lleva la etiqueta de la página.
 */
function armarDist(trozos, entrada = "/assets/participar-a.js", aparte = [], atributos = "") {
  const dist = mkdtempSync(join(tmpdir(), "peso-"));
  carpetas.push(dist);
  mkdirSync(join(dist, "assets"));
  const precargas = trozos.filter((t) => `/assets/${t.nombre}` !== entrada).map((t) => `<link rel="modulepreload" crossorigin href="/assets/${t.nombre}">`);
  writeFileSync(join(dist, "participar.html"), `<html${atributos}><head><script type="module" crossorigin src="${entrada}"></script>${precargas.join("")}</head></html>`);
  for (const t of [...trozos, ...aparte]) {
    writeFileSync(join(dist, "assets", t.nombre), t.codigo);
    if (t.fuentes) writeFileSync(join(dist, "assets", `${t.nombre}.map`), JSON.stringify({ sources: t.fuentes }));
  }
  return dist;
}

const ruido = (n) => Array.from({ length: n }, (_, i) => String((i * 2654435761) % 1000003)).join(",");

/** El trozo de las pantallas de después, como lo deja el armado: aparte, con su mapa. */
const despuesAparte = (n = 300) => ({ nombre: "despues-d.js", codigo: ruido(n), fuentes: ["../src/campana/despues.ts"] });

describe("la prueba de peso de la página del celular", () => {
  it("lee el script de entrada y lo que precarga", () => {
    const html = '<script type="module" crossorigin src="/assets/participar-a.js"></script><link rel="modulepreload" href="/assets/x.js"><link rel="stylesheet" href="/assets/m.css">';
    expect(trozosDelHtml(html)).toEqual({ entrada: "/assets/participar-a.js", js: ["/assets/participar-a.js", "/assets/x.js"] });
  });

  it("lee las hojas de estilo que pide el HTML", () => {
    const html = '<link rel="stylesheet" crossorigin href="/assets/menu-a.css"><link rel="stylesheet" href="/assets/campana-b.css"><link rel="modulepreload" href="/assets/x.js">';
    expect(hojasDelHtml(html)).toEqual(["/assets/menu-a.css", "/assets/campana-b.css"]);
  });

  it("mide como hoja de la campaña solo la que trae las reglas del bloque cmp-hero", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: "x", fuentes: ["../src/participar.ts"] }]);
    writeFileSync(join(dist, "participar.html"), '<script type="module" src="/assets/participar-a.js"></script><link rel="stylesheet" href="/assets/general.css"><link rel="stylesheet" href="/assets/campana.css">');
    writeFileSync(join(dist, "assets", "general.css"), `.cmp-aviso{color:red}${ruido(3000)}`);
    writeFileSync(join(dist, "assets", "campana.css"), `.cmp-hero{color:red}${ruido(200)}`);
    const medida = medir(dist);
    expect(medida.hoja).toBeGreaterThan(0);
    expect(medida.hoja).toBeLessThan(1_000);
  });

  it("cuenta como del celular solo lo que no trae nada de la herramienta", () => {
    expect(esSoloDelCelular(["../src/campana/textos.ts"])).toBe(true);
    expect(esSoloDelCelular(["../src/sala/campana.ts", "../src/campana/sesion.ts"])).toBe(true);
    // Comprobar trae la prueba del navegador viejo en su mismo trozo: sin esto, el trozo entero dejaba de contar.
    expect(esSoloDelCelular(["../src/metodos-que-faltan.ts", "../src/campana/comprobar-abrir.ts"])).toBe(true);
    expect(esSoloDelCelular(["../src/campana/comision.ts", "../src/idioma.ts"])).toBe(false);
    expect(esSoloDelCelular(["../node_modules/x/y.js"])).toBe(false);
    expect(esSoloDelCelular([])).toBe(false);
  });

  it("cuenta las figuras de las personas si alguna vez entran, también en un trozo propio", () => {
    expect(esSoloDelCelular(["../src/personajes/figuras.ts", "../src/personajes/dibujos.ts"])).toBe(true);
    // El módulo usa un archivo de todo el sitio: en un mismo trozo tienen que contar igual.
    expect(esSoloDelCelular(["../src/invisibles.ts", "../src/personajes/clave.ts"])).toBe(true);
    const sinFiguras = [{ nombre: "participar-a.js", codigo: ruido(2000), fuentes: ["../src/participar.ts"] }];
    const conFiguras = [...sinFiguras, { nombre: "figuras-b.js", codigo: ruido(1000), fuentes: ["../src/invisibles.ts", "../src/personajes/figuras.ts"] }];
    const antes = medir(armarDist(sinFiguras)).celular;
    const medida = medir(armarDist(conFiguras));
    expect(medida.detalle.map((d) => d.ruta)).toEqual(["/assets/participar-a.js", "/assets/figuras-b.js"]);
    expect(medida.celular).toBeGreaterThan(antes);
  });

  it("cuenta los premios dibujados si alguna vez entran", () => {
    expect(esSoloDelCelular(["../src/premios-vivos/dibujos.ts"])).toBe(true);
    expect(esSoloDelCelular(["../src/idioma.ts", "../src/premios-vivos/catalogo.ts"])).toBe(true);
    // Los premios de la herramienta, que viven en otra carpeta, siguen sin contar.
    expect(esSoloDelCelular(["../src/ui/premios.ts"])).toBe(false);
  });

  it("suma la entrada y los trozos propios, y deja afuera los de otras páginas", () => {
    const dist = armarDist([
      { nombre: "participar-a.js", codigo: ruido(2000), fuentes: ["../src/participar.ts"] },
      { nombre: "textos-b.js", codigo: ruido(1000), fuentes: ["../src/campana/textos.ts"] },
      { nombre: "menu-c.js", codigo: ruido(5000), fuentes: ["../src/idioma.ts", "../src/campana/comision.ts"] },
    ]);
    const medida = medir(dist);
    expect(medida.detalle.map((d) => d.ruta)).toEqual(["/assets/participar-a.js", "/assets/textos-b.js"]);
    expect(medida.celular).toBe(medida.detalle[0].comprimido + medida.detalle[1].comprimido);
    expect(medida.entrada).toBe(medida.detalle[0].comprimido);
    expect(medida.html).toBeGreaterThan(0);
  });

  it("falla por encima del tope y dice cuál", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(60000), fuentes: ["../src/participar.ts"] }]);
    const medida = medir(dist);
    expect(medida.entrada).toBeGreaterThan(TOPES.entrada);
    expect(excesos(medida).map((e) => e.nombre)).toContain("entrada");
    expect(informe(medida)).toContain("PASA EL TOPE: entrada");
    // Con los bytes exactos: el décimo de KB no dice cuánto falta recortar. El tope en KB no es un número entero de bytes, y
    // el informe lo dice redondeado.
    expect(informe(medida)).toContain(`(${medida.entrada} bytes contra ${Math.round(TOPES.entrada)})`);
  });

  it("pasa cuando todo entra", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }], undefined, [despuesAparte()]);
    const medida = medir(dist);
    expect(excesos(medida)).toEqual([]);
    expect(medida.problemas).toEqual([]);
    expect(informe(medida)).not.toContain("PASA EL TOPE");
    expect(informe(medida)).not.toContain("EL ARMADO CAMBIÓ");
  });

  it("mide aparte el trozo de las pantallas de después, que la página pide sola, sin sumarlo a lo que baja al abrir", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts", "../src/campana/celular.ts"] }], undefined, [despuesAparte()]);
    const medida = medir(dist);
    expect(medida.trozoDeDespues).toBe("/assets/despues-d.js");
    expect(medida.despues).toBeGreaterThan(0);
    expect(medida.detalle.map((d) => d.ruta)).toEqual(["/assets/participar-a.js"]);
    expect(medida.celular).toBe(medida.entrada);
    expect(informe(medida)).toContain("Pantallas de después del sorteo (/assets/despues-d.js)");
  });

  it("falla si un import estático vuelve a meter las pantallas de después en la entrada", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts", "../src/campana/despues.ts"] }]);
    const medida = medir(dist);
    expect(medida.problemas).toHaveLength(1);
    expect(medida.problemas[0]).toContain("participar.html baja /assets/participar-a.js al abrir");
    expect(informe(medida)).toContain("EL ARMADO CAMBIÓ");
  });

  it("falla si el HTML precarga el trozo de después aunque esté aparte", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }, despuesAparte()]);
    expect(medir(dist).problemas[0]).toContain("participar.html baja /assets/despues-d.js al abrir");
  });

  it("falla si ningún trozo trae las pantallas de después, y si las trae más de uno", () => {
    const sinNinguno = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }]);
    expect(medir(sinNinguno).problemas[0]).toContain("Ningún trozo trae src/campana/despues.ts");
    const conDos = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }], undefined, [
      despuesAparte(),
      { ...despuesAparte(), nombre: "despues-e.js" },
    ]);
    expect(medir(conDos).problemas[0]).toContain("está en más de un trozo");
  });

  it("el trozo de después tiene su propio tope", () => {
    const dist = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }], undefined, [despuesAparte(60000)]);
    const medida = medir(dist);
    expect(medida.despues).toBeGreaterThan(TOPES.despues);
    expect(excesos(medida).map((e) => e.nombre)).toEqual(["despues"]);
  });

  it("los topes bajaron con la entrada partida y nunca suben", () => {
    const KB = 1024;
    // La entrada es lo que baja un celular antes de mostrar nada: ese tope es el que manda.
    expect(TOPES.entrada).toBe(15.8 * KB);
    expect(TOPES.celular).toBe(29.9 * KB);
    // Las pantallas de después del sorteo las baja todo celular, una vez, apenas pintó la primera.
    expect(TOPES.despues).toBe(1.4 * KB);
    expect(TOPES.html).toBe(8 * KB);
    expect(TOPES.hoja).toBe(5 * KB);
    expect(TOPES.cara).toBe(23 * KB);
    expect(TOPES.comun).toBe(2.1 * KB);
    // Los de antes del issue 403: ninguno puede volver a subir hasta ahí.
    expect(TOPES.entrada).toBeLessThan(16.2 * KB);
    expect(TOPES.celular).toBeLessThan(30.3 * KB);
  });

  describe("la lista de nombres que la entrada lleva para cada import()", () => {
    /** La entrada con su lista, como la escribe el armado, y otro trozo que el HTML ya pide al abrir. */
    const conLista = (nombres) => armarDist(
      [
        { nombre: "participar-a.js", codigo: `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=${JSON.stringify(nombres)})))=>i.map(i=>d[i]);${ruido(200)}`, fuentes: ["../src/participar.ts"] },
        { nombre: "comun-b.js", codigo: ruido(200), fuentes: ["../src/idioma.ts"] },
      ],
      undefined,
      [despuesAparte()],
    );
    const aparte = (n) => Array.from({ length: n }, (_, i) => `assets/aparte-${i}.js`);

    it("la cuenta, y con lo justo no dice nada", () => {
      expect(nombresDeLaEntrada('d=(m.f||(m.f=["assets/a.js","assets/b.css"]))')).toEqual(["assets/a.js", "assets/b.css"]);
      expect(nombresDeLaEntrada("sin lista")).toEqual([]);
      const medida = medir(conLista(aparte(TOPE_DE_NOMBRES)));
      expect(medida.nombres).toBe(TOPE_DE_NOMBRES);
      expect(medida.problemas).toEqual([]);
      expect(informe(medida)).toContain(`Nombres de trozos que la entrada lleva escritos: ${TOPE_DE_NOMBRES} de ${TOPE_DE_NOMBRES}`);
    });

    it("falla si vuelve a crecer, y dice cuáles son", () => {
      const medida = medir(conLista(aparte(TOPE_DE_NOMBRES + 1)));
      expect(medida.problemas).toHaveLength(1);
      expect(medida.problemas[0]).toContain(`lleva ${TOPE_DE_NOMBRES + 1} nombres`);
      expect(medida.problemas[0]).toContain(`assets/aparte-${TOPE_DE_NOMBRES}.js`);
      expect(informe(medida)).toContain("EL ARMADO CAMBIÓ");
    });

    it("falla si nombra un trozo que el HTML ya pidió al abrir: precargarlo otra vez no hace nada y pesa", () => {
      const medida = medir(conLista(["assets/aparte-0.js", "assets/comun-b.js"]));
      expect(medida.problemas).toHaveLength(1);
      expect(medida.problemas[0]).toContain("assets/comun-b.js");
      expect(medida.problemas[0]).not.toContain("assets/aparte-0.js");
    });
  });

  describe("con la cara nueva", () => {
    /** La entrada como la deja el armado: la lista de archivos y, en cada import(), cuáles bajan con él. */
    const entradaCon = (cuales) => 'm.f=["assets/otro.js","assets/cara-n.js","assets/figuras-f.js","assets/cara-h.css","assets/comun.js"]' + `import("./otro.js"),__vite__mapDeps([0]);import(\`./cara-n.js\`).then(f),__vite__mapDeps(${cuales})`;
    /** El sitio armado con la variable: la página lo dice, pide `comun.js` al abrir y la cara baja después. */
    function conCara({ cuales = "[1,2,3,4]", figuras = 1_000, precargada = false, munecos = losMunecos() } = {}) {
      const cara = { nombre: "cara-n.js", codigo: ruido(200), fuentes: ["../src/campana/cara/cara.ts"] };
      // La lista va en otro trozo de la página, que sí puede nombrar lo que el HTML ya pidió: la entrada no.
      const trozos = [{ nombre: "participar-a.js", codigo: ruido(100), fuentes: ["../src/participar.ts"] }, { nombre: "pagina-p.js", codigo: entradaCon(cuales), fuentes: ["../src/idioma.ts"] }, { nombre: "comun.js", codigo: ruido(9_000), fuentes: ["../src/idioma.ts"] }];
      return armarDist(precargada ? [...trozos, cara] : trozos, undefined, [despuesAparte(), ...(precargada ? [] : [cara]), { nombre: "figuras-f.js", codigo: ruido(figuras) }, { nombre: "cara-h.css", codigo: ".cara{color:red}" }, ...munecos], ' lang="es" data-cara="1"');
    }
    /** Lo que dibuja a los muñecos: su trozo trae otros con un import de los de siempre, y uno de esos la página ya lo tenía. */
    const losMunecos = (moldes = 4_000) => [
      { nombre: "estudio-m.js", codigo: `import{a as e}from"./three-t.js";import"./moldes-g.js";import{x}from"./comun.js";const pide=()=>import("./a-medida-z.js");${ruido(50)}`, fuentes: ["../src/games/tres/gente/estudio.ts"] },
      { nombre: "three-t.js", codigo: ruido(9_000) }, { nombre: "moldes-g.js", codigo: `import{b}from"./three-t.js";${ruido(moldes)}` }, { nombre: "a-medida-z.js", codigo: ruido(5_000) },
    ];

    it("cuenta la cara con todo lo que baja con ella, y no lo que la página ya había pedido", () => {
      const medida = medir(conCara(), { conLaCara: true });
      expect(medida.problemas).toEqual([]);
      expect(medida.trozosDeLaCara.map((t) => t.ruta)).toEqual(["/assets/cara-n.js", "/assets/figuras-f.js", "/assets/cara-h.css"]);
      expect(medida.cara).toBe(medida.trozosDeLaCara.reduce((suma, t) => suma + t.comprimido, 0));
      expect(excesos(medida)).toEqual([]);
      expect(informe(medida)).toContain("La gente y los premios dibujados");
    });

    it("cuenta aparte los muñecos, con todo lo que traen, sin lo que la página ya tenía ni lo que baja a pedido", () => {
      const medida = medir(conCara(), { conLaCara: true });
      expect(medida.trozosDeLosMunecos.map((t) => t.ruta)).toEqual(["/assets/estudio-m.js", "/assets/three-t.js", "/assets/moldes-g.js"]);
      expect(medida.munecos).toBe(medida.trozosDeLosMunecos.reduce((suma, t) => suma + t.comprimido, 0));
      expect(informe(medida)).toContain("Los muñecos, que bajan al final");
      // Con una foto, entra como pesa: ya viene comprimida.
      const dist = conCara();
      mkdirSync(join(dist, "gente"));
      writeFileSync(join(dist, "gente", "grupo.webp"), "x".repeat(30_000));
      expect(medir(dist).munecos).toBe(medida.munecos + 30_000);
      const pesados = medir(conCara({ munecos: losMunecos(200_000) }), { conLaCara: true });
      expect(excesos(pesados).map((e) => e.nombre)).toEqual(["munecos"]);
    });

    it("avisa si no encuentra lo que dibuja a los muñecos", () => {
      expect(medir(conCara({ munecos: [] })).problemas[0]).toContain("estudio.ts tiene que estar en un solo trozo");
    });

    it("si las figuras crecen pasa su tope, y solo el suyo", () => {
      const medida = medir(conCara({ figuras: 60_000 }), { conLaCara: true });
      expect(excesos(medida).map((e) => e.nombre)).toEqual(["cara"]);
      expect(informe(medida)).toContain("PASA EL TOPE: cara");
    });

    it("si vuelve a pedir la hoja de la herramienta pasa su tope, y con la cara de siempre no se cuenta", () => {
      const con = (dist) => {
        const archivo = join(dist, "participar.html");
        writeFileSync(join(dist, "assets/styles-h.css"), ruido(20_000));
        writeFileSync(archivo, readFileSync(archivo, "utf8").replace("</head>", '<link rel="stylesheet" crossorigin href="/assets/styles-h.css"></head>'));
        return medir(dist);
      };
      expect(excesos(medir(conCara())).map((e) => e.nombre)).toEqual([]);
      const medida = con(conCara());
      expect(excesos(medida).map((e) => e.nombre)).toEqual(["comun"]);
      expect(informe(medida)).toContain("PASA EL TOPE: comun");
      expect(con(armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }], undefined, [despuesAparte()])).comun).toBe(0);
    });

    it("falla si la cara baja al abrir, si no se puede leer qué trae o si el sitio salió sin ella", () => {
      expect(medir(conCara({ precargada: true })).problemas[0]).toContain("participar.html baja /assets/cara-n.js al abrir");
      expect(medir(conCara({ cuales: "todos" })).problemas[0]).toContain("No se pudo leer");
      const deSiempre = armarDist([{ nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] }], undefined, [despuesAparte()]);
      expect(medir(deSiempre).problemas).toEqual([]);
      expect(medir(deSiempre, { conLaCara: true }).problemas[0]).toContain("VITE_ANOTARSE_NUEVO=1");
    });

    it("lee lo que baja con cada import(), y no lo del que está antes", () => {
      expect(loQueBajaCon(entradaCon("[1,2]"), "/assets/cara-n.js")).toEqual(["/assets/cara-n.js", "/assets/figuras-f.js"]);
      expect(loQueBajaCon(entradaCon("[1,2]"), "/assets/no-esta.js")).toBeNull();
    });

    it("la revisión automática mide las dos caras", () => {
      const ci = readFileSync(".github/workflows/ci.yml", "utf8");
      expect(ci).toMatch(/run: node scripts\/peso-participar\.mjs\r?\n/u);
      expect(ci).toContain("VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-nueva");
      expect(ci).toContain("node scripts/peso-participar.mjs --dist dist-cara-nueva --cara-nueva");
      // Y con las tres variables que van juntas, que es como se publica.
      expect(ci).toContain("VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-entera");
      for (const orden of ["peso-participar.mjs --dist dist-cara-entera --cara-nueva", "peso-paginas.mjs dist-cara-entera --cara-nueva", "check-politica-de-guiones.mjs dist-cara-entera"]) expect(ci).toContain(`node scripts/${orden}`);
    });
  });

  it("avisa si una página baja el SDK de Stellar al abrir, y no si lo baja a pedido", () => {
    const conSdk = { nombre: "sdk-e.js", codigo: ruido(300), fuentes: ["../node_modules/.pnpm/@stellar+stellar-sdk@16.0.0/node_modules/@stellar/stellar-sdk/lib/esm/index.js"] };
    const deLaPagina = { nombre: "participar-a.js", codigo: ruido(500), fuentes: ["../src/participar.ts"] };
    const herramienta = '<script type="module" src="/assets/index-h.js"></script>';
    const aPedido = armarDist([deLaPagina], undefined, [despuesAparte(), conSdk, { nombre: "index-h.js", codigo: "x", fuentes: ["../src/main.ts"] }]);
    writeFileSync(join(aPedido, "index.html"), herramienta);
    expect(medir(aPedido).problemas).toEqual([]);
    // En la página del celular.
    const enElCelular = medir(armarDist([deLaPagina, conSdk], undefined, [despuesAparte()]));
    expect(enElCelular.problemas).toHaveLength(1);
    expect(informe(enElCelular)).toContain("EL ARMADO CAMBIÓ: participar.html baja el SDK de Stellar al abrir (/assets/sdk-e.js)");
    // Y en la herramienta, que lo trae en lo que precarga.
    writeFileSync(join(aPedido, "index.html"), `${herramienta}<link rel="modulepreload" href="/assets/sdk-e.js">`);
    expect(medir(aPedido).problemas.join()).toContain("index.html baja el SDK de Stellar al abrir");
  });

  it("avisa claro si no hay sitio construido o si falta un trozo", () => {
    expect(() => medir(join(tmpdir(), "no-existe-peso"))).toThrow(/Construí el sitio primero/u);
    const dist = armarDist([{ nombre: "participar-a.js", codigo: "x", fuentes: [] }]);
    writeFileSync(join(dist, "participar.html"), '<script type="module" src="/assets/participar-a.js"></script><link rel="modulepreload" href="/assets/falta.js">');
    expect(() => medir(dist)).toThrow(/falta\.js/u);
  });
});
