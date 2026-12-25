import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { entradasDelArmado } from "../../src/blog/en-el-build";
import { direccionesParaElPublicado, paginasDelSitio } from "./direcciones-del-sitio.mjs";
import { CARGAS_AL_PUBLICADO, lasQueEntran, loMasPedido, problemasDeVueltas } from "./vueltas.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const quieta = { cargas: ["/precios/", "/precios.html"], pedidos: ["/precios.html", "/assets/a.js", "/assets/b.js"] };

describe("qué es dar vueltas", () => {
  it("la página que decide y la que se abre no lo es", () => {
    expect(problemasDeVueltas(quieta)).toEqual([]);
  });

  it("la tercera carga, sí, y dice el camino", () => {
    expect(problemasDeVueltas({ ...quieta, cargas: ["/en/", "/en/", "/en/"] })).toEqual(["se cargó 3 veces: /en/  a  /en/  a  /en/"]);
  });

  it("pedir lo mismo sin parar también, aunque la página no se recargue ni repita el número", () => {
    const pedidos = Array.from({ length: 40 }, (_, i) => `/estado.json?t=${i}`);
    expect(loMasPedido(pedidos)).toEqual(["/estado.json", 40]);
    expect(problemasDeVueltas({ ...quieta, pedidos })).toEqual(["pidió 40 veces /estado.json"]);
  });

  it("que el freno la haya cortado no es estar bien: algo la mandaba en círculo", () => {
    expect(problemasDeVueltas({ ...quieta, frenada: true })).toHaveLength(1);
    expect(problemasDeVueltas({ cargas: [], pedidos: [], abrio: false })).toEqual(["no abrió"]);
  });
});

describe("lo que se mira del sitio publicado", () => {
  it("del blog, las mismas páginas que se arman: en inglés, cada guía con su nombre en inglés", () => {
    const armadas = Object.values(entradasDelArmado(raiz)).map((f) => relative(raiz, f).split("\\").join("/").replace(/\.html$/, ""));
    expect([...paginasDelSitio(raiz).blog].sort()).toEqual(armadas.sort());
    expect(direccionesParaElPublicado(raiz)).toContain("/en/blog/secret-santa");
  });

  it("no pasa del tope de cargas y empieza por las direcciones de cada idioma", () => {
    const { entran, cargas } = lasQueEntran(direccionesParaElPublicado(raiz));
    expect(cargas).toBeLessThanOrEqual(CARGAS_AL_PUBLICADO);
    expect(entran.slice(0, 3)).toEqual(["/", "/en", "/en/"]);
    for (const p of paginasDelSitio(raiz).sueltas.filter((x) => x !== "index" && x !== "404")) expect(entran).toContain(`/${p}.html`);
  });

  it("si no entran todas, dice cuántas faltaron", () => {
    expect(lasQueEntran(["/", "/en", "/a.html", "/b.html"], 4)).toEqual({ entran: ["/", "/en", "/a.html"], cargas: 4, afuera: 1 });
  });
});
