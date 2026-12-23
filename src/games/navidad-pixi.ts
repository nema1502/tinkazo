import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import { guirnalda } from "./navidad";

export function adorno(ancho: number, alto: number, pintar: (c: CanvasRenderingContext2D) => void): Sprite | null {
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const c = canvas.getContext("2d");
  if (!c) return null;
  pintar(c);
  const textura = new Texture({ source: new CanvasSource({ resource: canvas }) });
  const dibujo = new Sprite(textura);
  dibujo.once("destroyed", () => textura.destroy(true));
  return dibujo;
}

/**
 * La guirnalda del borde de arriba de la carrera, de lado a lado: nace y termina fuera de la pantalla, así no queda un
 * pedazo suelto ni se corta contra el logo o los botones, que van encima. Todos los tramos comparten una textura.
 */
export function guirnaldas(): { root: Container; colocar: (ancho: number, u: number, tope: number) => void } | null {
  const primero = adorno(320, 128, guirnalda);
  if (!primero) return null;
  const root = new Container();
  root.addChild(primero);
  return {
    root,
    colocar(ancho, u, tope) {
      // Donde hay poco lugar arriba van más tramos y más chicos: con los mismos, las estrellas y las bolitas salían aplastadas.
      const n = Math.max(3, Math.round(ancho / (230 * u)), Math.ceil((ancho * 0.4) / Math.max(1, tope)));
      while (root.children.length < n) root.addChild(new Sprite(primero.texture));
      const paso = ancho / n;
      const alto = Math.min(paso * 0.4, tope);
      root.children.forEach((tramo, i) => {
        tramo.visible = i < n;
        tramo.position.set(i * paso, -0.04 * alto);
        tramo.setSize(paso, alto);
      });
    },
  };
}

export function gorro(x: number, y: number, escala: number): Graphics {
  const borde = { width: 1.4, color: 0x191919, join: "round" } as const;
  const g = new Graphics();
  g.moveTo(-10, 1).quadraticCurveTo(-12, -11, -23, -4).quadraticCurveTo(-12, -23, 9, -3)
    .closePath().fill(0xf3328f).stroke(borde);
  g.moveTo(-12, -10).lineTo(-9, -6).lineTo(-6, -9).lineTo(-3, -5).lineTo(0, -7)
    .stroke({ width: 1.8, color: 0xffd24d, join: "round" });
  g.poly([-11, -2, 9, -6, 11, -1, -10, 3]).fill(0xfff6e9).stroke(borde);
  g.circle(-22, -4, 4.3).fill(0xfff6e9).stroke(borde);
  g.position.set(x, y);
  g.scale.set(escala);
  return g;
}
