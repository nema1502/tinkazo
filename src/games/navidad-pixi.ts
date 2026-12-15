import { CanvasSource, Graphics, Sprite, Texture } from "pixi.js";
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

export function guirnaldas(): Sprite | null {
  return adorno(960, 128, (c) => {
    c.scale(1 / 3, 1);
    for (let i = 0; i < 3; i++) {
      c.save();
      guirnalda(c);
      c.restore();
      c.translate(c.canvas.width, 0);
    }
  });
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
