import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El arranque de la herramienta (`main.ts`) conecta las animaciones de atención
 * (`estilos-atencion.ts`). El módulo entero no se puede importar en una prueba
 * (necesita la página completa), así que el cableado se mira en la fuente; el
 * comportamiento de cada pieza se prueba en `estilos-atencion.test.ts`.
 */
describe("el arranque conecta las animaciones de atención", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");

  it("importa el módulo y conecta el temblor del hero, el destello del pie y el hover vivo de la portada", () => {
    expect(main).toContain('from "./estilos-atencion"');
    // El temblor es solo de la portada: vive aparte para no viajar con estilos-atencion a la página del celular.
    const entrada = readFileSync(new URL("./entrada-portada.ts", import.meta.url), "utf8");
    expect(entrada).toContain('import { iniciarTemblorHero } from "./estilos-atencion-temblor"');
    expect(entrada).toContain("iniciarTemblorHero()");
    expect(entrada).toContain("alAbrir.temblor = iniciarTemblorHero");
    expect(main).toContain("alAbrir.temblor?.()");
    expect(main).toContain("iniciarDestelloPie()");
    expect(main).toContain('iniciarHoverVivo(".portada-juegos a")');
  });

  it("el texto de sesión del botón grande se destraba cuando el JS lo decidió (contra el FOUC)", () => {
    // Dentro de `pintarCta`: después del primer pintado de estado, no antes.
    expect(main).toMatch(/const pintarCta = [\s\S]*?destrabarCtas\(\);/);
  });

  it("el arranque en Prueba limpia el paso del cupón, no la evaluación de la red", () => {
    expect(main).toContain('import { network } from "./stellar/config"');
    expect(main).toContain('import { limpiarPasoDelCupon } from "./stellar/cupon-paso-guardado"');
    expect(main).toMatch(/if \(network\.name === "testnet"\) limpiarPasoDelCupon\(\);/);
    const limpieza = main.indexOf('if (network.name === "testnet") limpiarPasoDelCupon();');
    expect(limpieza).toBeGreaterThan(-1);
    expect(main.indexOf("ingresarSiLoPidio();", limpieza)).toBeGreaterThan(limpieza);
  });
});

describe("volver de instalar una billetera", () => {
  it("la ventana se abre donde estaba en cualquier parte de la herramienta, antes de mirar si es la de sortear", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8"), desde = main.indexOf("function ingresarSiLoPidio()");
    const sigue = main.indexOf("return pedirEntrar(sigue);", desde), sortear = main.indexOf('location.hash === "#sortear"', desde);
    expect(sigue).toBeGreaterThan(desde);
    expect(sortear).toBeGreaterThan(sigue);
  });
});

describe("Sumar eventos desde la página de precios", () => {
  it("baja solo con su llave y su parámetro, y si no baja lo dice, salvo en el momento del sorteo", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
    const linea = main.split("\n").find((l) => l.includes("sumar-desde-un-enlace\")")) ?? "";
    expect(linea).toMatch(/^if \(import\.meta\.env\.VITE_PRECIO_EMPRESA === "1" && params\.has\("sumar"\)\) void conSalida\(import\(/);
    expect(linea).toContain("() => (enPlenoSorteo() ? undefined : avisarQueNoCargo())");
  });
});

describe("¿Cómo se usa?, si todavía no bajó", () => {
  it("no se abre ni avisa si el sorteo empezó mientras bajaba, y si falla dice que es la ayuda", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8").replace(/\s+/g, " ");
    expect(main).toContain("const empezo = empezoMientrasBajaba(enPlenoSorteo, () => hayShow(false)); ocupadoMientras(document.getElementById(\"btn-como\"), conSalida(bajarLaAyuda(), (m) => (empezo() ? undefined : m.abrirTutorial(desde)), () => (empezo() ? undefined : avisarQueNoCargo(undefined, textosDeListaPegada().noAbrioAyuda))))");
  });
});

describe("el juego que sigue baja antes del sello", () => {
  it("con la lista, al elegirlo y también cuando cambian los premios, que le pasan el turno a otro", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
    expect(main).toMatch(/new MutationObserver\(bajarElJuego\)\.observe\(\$\("names"\)/);
    expect(main).toContain('document.addEventListener("tinkazo:juego", bajarElJuego)');
    expect(main).toContain('$("nw").addEventListener("change", bajarElJuego)');
  });
});

describe("el arranque abre el modo espectador", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");

  it("con #espectador= en la dirección, baja ui/espectador y abre la vista con los datos del enlace", () => {
    expect(main).toContain('location.hash.startsWith("#espectador=")');
    expect(main).toContain('import("./ui/espectador")');
    expect(main).toContain("datosDelEnlace");
    expect(main).toContain("abrirEspectador");
  });
});

describe("el arranque abre la vista de quien se anota", () => {
  it("con #participante= en la dirección, la vista recibe lo que diga el enlace, también cuando llegó roto", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
    expect(main).toMatch(/m\.abrirParticipante\(p\.datosDeParticipante\(location\.hash\), getLang\(\)\)/);
  });
});

describe("la demostración acepta la cantidad de personas", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  const demo = main.slice(main.indexOf("async function autoDemo"), main.indexOf("async function poseScene"));

  it("con ?n= válido carga esa lista y sin él carga la de ejemplo de siempre", () => {
    expect(demo).toContain('cantidadDeLaDemo(params.get("n"))');
    expect(demo).toMatch(/setList\(nombresDeEjemplo\(/);
    expect(demo).toContain("loadSample()");
  });

  it("espera la pantalla del show con la lista ya puesta: con internet lento la herramienta no se ve vacía ni pisa lo que alguien escribe", () => {
    const espera = demo.indexOf("await esperarElShow(");
    expect(espera).toBeGreaterThan(demo.lastIndexOf("setList("));
    expect(espera).toBeGreaterThan(demo.indexOf("laTeclaSePrepara()"));
    expect(espera).toBeLessThan(demo.indexOf("esperarALaGente("));
    expect(espera).toBeLessThan(demo.indexOf("await freeze()"));
  });

  it("con varios premios sale uno por juego, y con uno solo no se toca nada", () => {
    expect(demo).toContain('if (nw > 1) elegirComoSalen("deAUno");');
    expect(demo.indexOf("elegirComoSalen")).toBeLessThan(demo.indexOf("await freeze()"));
  });

  it("la escena fija arma su lista con la misma función", () => {
    expect(main).toContain("nombresDeEjemplo(cantidad)");
  });
});
