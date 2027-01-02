// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cascada, type Pantalla } from "../ui/ventanas/cascada-prueba";

/**
 * Lo que tiene que leerse entero en el sitio. Cuánto mide cada cosa lo dice el navegador (`scripts/probar-se-toca.mjs`): acá queda qué regla
 * manda, para que un cambio de al lado no lo saque sin querer.
 */
const SITIO = ["src/sitio/base.css", "src/sitio/marco.css", "src/sitio/piezas.css"];
const PANTALLAS: readonly Pantalla[] = [{ ancho: 360, alto: 740 }, { ancho: 390, alto: 844 }, { ancho: 1366, alto: 768 }];

describe("la lista sellada del comprobante", () => {
  it("un nombre de dos renglones los lleva juntos, y el muñeco sigue apoyado abajo", () => {
    document.body.innerHTML = '<div class="names"><i><span class="s-carita"></span>Ana</i></div>';
    const nombre = document.querySelector(".names i") as Element, cara = document.querySelector(".s-carita") as Element;
    for (const p of PANTALLAS) {
      const de = cascada([...SITIO, "src/sitio/comprobar.css"], p), renglon = Number(de(nombre, "line-height"));
      // Un número pelado: crece con la letra. En píxeles, el segundo renglón quedaba a un botón de distancia.
      expect(renglon).toBeGreaterThan(1.1);
      expect(renglon).toBeLessThan(1.4);
      expect([de(nombre, "align-items"), de(nombre, "min-height"), de(cara, "align-self")]).toEqual(["center", "46px", "flex-end"]);
    }
  });
});

describe("los títulos con la letra agrandada", () => {
  it.each([
    ["la portada y las demás", "src/sitio/portada.css", '<main><h1 class="s-titulo">x</h1></main>', "h1"],
    ["las cartas de la portada", "src/sitio/portada.css", '<div class="s-portada"><section class="s-para"><h3>x</h3></section></div>', "h3"],
    ["los precios", "src/sitio/precios-nueva.css", '<main><div class="px-plan"><h2>x</h2></div></main>', "h2"],
    ["las dudas de una guía", "src/blog/cara-nueva.css", '<main><section class="bl-dudas"><h3>x</h3></section></main>', "h3"],
    ["una página de lectura", "src/sitio/lectura.css", '<main><div class="s-contenido"><h2>x</h2></div></main>', "h2"],
    ["un título chico de lectura", "src/sitio/lectura.css", '<main><div class="s-contenido"><h3>x</h3></div></main>', "h3"],
    ["una guía", "src/blog/cara-nueva.css", '<main class="bl-mundo"><h1>x</h1></main>', "h1"],
    ["adentro de una guía", "src/blog/cara-nueva.css", '<main class="bl-mundo"><h2>x</h2></main>', "h2"],
  ])("en %s, una palabra que no entra baja de renglón en vez de cortarse", (_, hoja, html, cual) => {
    // El cuerpo de la portada es el de la herramienta, sin la clase del sitio.
    document.body.className = html.includes("s-portada") ? "" : "sitio";
    document.body.innerHTML = html;
    for (const p of PANTALLAS) expect(cascada([...SITIO, hoja], p)(document.querySelector(cual) as Element, "overflow-wrap"), `${p.ancho}`).toBe("anywhere");
  });
});
