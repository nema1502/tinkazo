import type { Graphics } from "pixi.js";
import type { Game } from "../../state";
import { temporadaForzada } from "../temporada-vista";

const juegos: readonly Game[] = ["sapo", "trompo", "pinata", "guajojo", "toborochi", "chovena", "teleferico", "oruro"];
const guirnalda = Symbol("guirnalda");

/** Los lanzadores 2D y 3D pasan este mismo callback a mountPixi. No marcar el original: se puede reutilizar. */
export function finDeJuego(game: Game, done: () => void): () => void {
  if (!juegos.includes(game) || temporadaForzada() !== "navidad") return done;
  return Object.assign(() => done(), { [guirnalda]: true });
}

export function llevaGuirnalda(done: () => void): boolean {
  return guirnalda in done;
}

/** Luces estáticas, en la franja que el estadio reserva por encima de los nombres. */
export function dibujarGuirnalda(g: Graphics, ancho: number, techo: number): void {
  const tinta = 0x191919;
  const oro = 0xffc629;
  const borde = { color: tinta, width: 2, join: "round" } as const;
  const escala = Math.min(1.35, ancho / 240, ancho <= 800 ? 1 : 1.35);
  g.clear();
  g.scale.set(escala);
  g.position.set(ancho / 2, techo - 38 * escala);
  g.moveTo(-108, 0).quadraticCurveTo(0, 24, 108, 0).stroke({ color: tinta, width: 5, cap: "round" });
  g.moveTo(-108, 0).quadraticCurveTo(0, 24, 108, 0).stroke({ color: 0x49c698, width: 2 });
  for (const [i, color] of [oro, 0xff5858, 0x49c698, 0xff5858].entries()) {
    for (const lado of [-1, 1]) {
      const x = lado * (i + 1) * 25;
      const y = 12 * (1 - (x / 108) ** 2);
      g.roundRect(x - 3, y, 6, 7, 2).fill(tinta);
      g.ellipse(x, y + 11, 5, 7).fill(color).stroke(borde);
      g.circle(x - 1.5, y + 9, 1.5).fill(0xfff9dc);
    }
  }
  g.star(0, 20, 5, 13, 6.5).fill(oro).stroke(borde);
  g.star(0, 20, 5, 6, 3).fill(0xfff9dc);
}
