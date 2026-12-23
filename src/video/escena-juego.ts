/**
 * El final del juego de verdad, en 3D, filmado con varias cámaras y cortado al ritmo. Nada delata a nadie: todos los nombres miden lo
 * mismo, ninguna toma elige a una persona y el plano se corta antes de que se sepa.
 */

import type { FiguraDelJuego } from "../games/para-el-video";
import type { Clave } from "../personajes/clave";
import { lienzoDeFigura } from "../personajes/lienzo";
import { PULSO } from "./compas";
import type { FuenteDelJuego } from "./juego";
import { entre01, escribir, lienzoNuevo, medidor, mezcla, suave } from "./lienzo";
import { ponerMuneco, type Munecos } from "./munecos";
import { resplandor, temblor } from "./plato";
import type { Escena, Medida, Pincel } from "./tipos";
import { entreTomas, type Plano } from "./tomas";

/** De qué tamaño van los nombres, todos iguales, y cuántos entran a la vez. */
const LETRA = 30;
const CABEN = 9;
/** Una figura más chica que esto en la pantalla está lejos: su nombre no se escribe. */
const LEJOS = 34;
/** Una cara más grande que esto, contra el lado corto del cuadro, es de alguien pegado al lente: su lugar en la pantalla se dispara y la taparía entera. */
const PEGADA = 0.45;

export function escenaDelJuego(m: Medida, fuente: FuenteDelJuego, planos: readonly Plano[], caras: readonly (Clave | null)[], cortos: readonly string[], munecos: Munecos | null = null): Escena {
  const empieza = planos.map((_, i) => planos.slice(0, i).reduce((a, p) => a + p.dura, 0)), segundos = planos.reduce((a, p) => a + p.dura, 0), luz = lienzoNuevo(Math.round(m.ancho / 10), Math.round(m.alto / 10));
  // De un cuadro al otro cada nombre sigue de su lado: si no, dos que van a la par se lo pelean.
  let corridos = new Map<number, number>(), iba = -1;

  /** La cara de alguien, en un cuadrado de `lado`: su muñeco o, si el aparato no pudo con ellos, su figura. */
  const suCara = (c: Pincel, persona: number, x: number, y: number, lado: number, puntos: number): void => {
    const suya = caras[persona] ?? null, muneco = munecos?.cara(suya);
    if (muneco) ponerMuneco(c, muneco, x, y, lado);
    else c.drawImage(lienzoDeFigura(suya, puntos, { nivel: "chico" }), x, y, lado, lado);
  };

  /** Los nombres, arriba de cada cabeza. El que no tiene lugar se corre para arriba o se calla. Manda el que ya se leía y el de más cerca. */
  const nombrar = (c: Pincel, figuras: readonly FiguraDelJuego[], alfa: number): void => {
    const puestos: { x0: number; y0: number; x1: number; y1: number }[] = [], antes = corridos, cara = 2 * 19, alto = LETRA * 1.55;
    corridos = new Map();
    const vistas = figuras.filter((f) => f.alto > LEJOS && f.x > 20 && f.x < m.ancho - 20 && f.y > m.arriba && f.y < m.alto - m.abajo).sort((a, b) => Number(antes.has(b.persona)) - Number(antes.has(a.persona)) || b.alto - a.alto || a.persona - b.persona);
    for (const f of vistas) {
      if (corridos.size >= CABEN) break;
      const texto = cortos[f.persona] ?? "", w = medidor(c, 800)(texto) * LETRA + cara + 22, x0 = Math.max(12, Math.min(m.ancho - 12 - w, f.x - w / 2)), base = f.y - alto - 14;
      const libre = [antes.get(f.persona) ?? 0, 0, -1, -2, 1].find((k) => {
        const y0 = base + k * (alto + 4);
        return y0 > m.arriba && y0 + alto < m.alto - m.abajo && !puestos.some((p) => x0 - 4 < p.x1 && x0 + w + 4 > p.x0 && y0 - 2 < p.y1 && y0 + alto + 2 > p.y0);
      });
      if (libre === undefined) continue;
      const y0 = base + libre * (alto + 4);
      corridos.set(f.persona, libre);
      puestos.push({ x0, y0, x1: x0 + w, y1: y0 + alto });
      c.globalAlpha = alfa;
      c.fillStyle = "rgba(23,17,38,.94)";
      c.beginPath();
      c.roundRect(Math.round(x0), Math.round(y0), w, alto, 12);
      c.fill();
      suCara(c, f.persona, Math.round(x0 + 5), Math.round(y0 + alto - cara - 2), cara, cara);
      escribir(c, texto, x0 + cara + 12, y0 + alto * 0.69, LETRA, { peso: 800 });
      c.globalAlpha = 1;
    }
  };
  /** Donde el juego lleva puesta la cara de cada quien, va su figura. */
  const ponerCaras = (c: Pincel, figuras: readonly FiguraDelJuego[]): void => {
    const tope = PEGADA * Math.min(m.ancho, m.alto);
    for (const { m: q, mira = 0, persona } of figuras) {
      if (!q || mira < 0.2 || Math.max(Math.hypot(q.a, q.b), Math.hypot(q.c, q.d)) > tope) continue;
      c.save();
      c.globalAlpha = entre01((mira - 0.2) * 5);
      c.transform(q.a, q.b, q.c, q.d, q.tx, q.ty);
      suCara(c, persona, -0.5, -0.5, 1, 76);
      c.restore();
    }
  };

  return {
    segundos,
    async dibujar(c, t) {
      const i = Math.max(0, empieza.filter((x) => t >= x - 1e-6).length - 1), p = planos[i], suyo = t - (empieza[i] ?? 0);
      if (!p) return;
      const corte = i !== iba;
      if (corte) corridos = new Map();
      iba = i;
      // El plano que sigue empieza más adelante en el juego: se lo adelanta de a poco, y la página puede responder.
      if (corte && i) await fuente.adelantar(p.desde);
      const { lienzo, figuras } = fuente.cuadro(p.desde + suyo * p.velocidad, p.de && entreTomas(p.de, p.a ?? p.de, suyo / p.dura), corte);
      // Cada corte entra con un empujón, y en la cámara lenta la imagen late.
      const ultimo = i === planos.length - 1, late = ultimo ? 0.035 * Math.exp(-8 * (t % PULSO)) : 0, e = 1 + (i ? 0.07 * (1 - suave(suyo / 0.16)) : 0) + late, [a, b] = i ? temblor(suyo, 7, 0.22) : [0, 0];
      c.save();
      c.translate(m.ancho / 2 + a, m.alto / 2 + b);
      c.scale(e, e);
      c.translate(-m.ancho / 2, -m.alto / 2);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(lienzo, 0, 0, m.ancho, m.alto);
      c.imageSmoothingEnabled = false;
      ponerCaras(c, figuras);
      if (p.nombres) nombrar(c, figuras, entre01(0.6 + suyo * 6));
      c.restore();
      resplandor(c, lienzo, luz, m, 0.3);
      const oscuro = ultimo ? mezcla(0.45, 0.8, suyo / p.dura) : 0.45, borde = c.createRadialGradient(m.ancho / 2, m.alto / 2, Math.min(m.ancho, m.alto) * 0.45, m.ancho / 2, m.alto / 2, Math.hypot(m.ancho, m.alto) * 0.58);
      borde.addColorStop(0, "rgba(10,5,24,0)");
      borde.addColorStop(1, `rgba(10,5,24,${oscuro.toFixed(3)})`);
      c.fillStyle = borde;
      c.fillRect(0, 0, m.ancho, m.alto);
    },
    soltar() {
      fuente.soltar();
      luz.lienzo.width = luz.lienzo.height = 0;
    },
  };
}
