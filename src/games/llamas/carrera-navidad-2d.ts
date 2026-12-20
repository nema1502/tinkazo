import { Container, Graphics, GraphicsContext } from "pixi.js";
import { motionReduced } from "../../state";
import { ARBOL_2D, CABLE_2D, ESCALA_ARBOL_2D, HALO_2D, arbolX2D, brilloDeLuz, colgado, colorConBrillo, copoEn, copos, luzCalida, type Copo } from "./carrera-navidad";

/**
 * La Navidad de la carrera en 2D (issue 30): el árbol con su estrella pasando la meta, las luces colgadas de los postes de la recta y la
 * nieve en el cielo. Lo común con el 3D está en `carrera-navidad.ts`.
 *
 * Nada tapa a nadie: la nieve va en el cielo, detrás de todo el mundo (el suelo la tapa donde empieza), y el árbol y las luces van
 * justo encima del suelo, debajo de las marcas, de las llamas y de las fichas de nombre. El árbol queda detrás de la pista, pasando la
 * meta, y los foquitos de los postes cuelgan arriba del borde de atrás de la pista: ninguno cae sobre un carril.
 */
export interface Navidad2D {
  /**
   * Arma lo fijo para esta pantalla: el árbol, el cable con sus foquitos y los copos. `pie` es el pie de los postes (el borde de atrás de
   * la pista, en el mundo) y `postes`, la fila de postes como la pinta el suelo: el primero, cada cuánto, y de dónde a dónde va el cable.
   */
  armar(o: { w: number; h: number; u: number; metaX: number; pie: number; postes: { primero: number; paso: number; desde: number; hasta: number } }): void;
  /**
   * El cuadro de la hora `t`, con la cámara en `camX` y su acercamiento `zoom`. Solo mueve lo que ya está armado (los copos y el brillo
   * de cada foquito): nada se vuelve a dibujar en cada cuadro. Los foquitos lejos de la cámara se apagan y no se tocan: en una carrera
   * larga el cable lleva cientos.
   */
  cuadro(t: number, camX: number, zoom?: number): void;
  /** El 3D dibuja el estadio: lo del 2D se desarma y no se vuelve a armar, salvo con `prender`. */
  apagar(): void;
  /** El 3D no alcanzó y la carrera volvió al 2D en medio del show (`tres/salida-2d.ts`): se puede armar otra vez. */
  prender(): void;
}

const INK = 0x191919;
const ESTRELLA = 0xffc629;
const PINO = 0x0b9389;
const PINO_CLARO = 0x17c3b2;
const TRONCO = 0x6b4a2c;

/** Las diez puntas de una estrella de cinco, de radio `r`, centrada en (x, y). */
function estrella(x: number, y: number, r: number): number[] {
  const p: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.48 : r;
    p.push(x + Math.sin(a) * d, y - Math.cos(a) * d);
  }
  return p;
}

export function crearNavidad2D(capas: { cielo: Container; mundo: Container; suelo: Container }, oscuro: boolean): Navidad2D {
  const o = { quieto: motionReduced(), oscuro };
  // En el cielo, encima de los cerros: lo fijo de la pantalla. El suelo del mundo la tapa donde empieza.
  const nieve = new Container();
  capas.cielo.addChild(nieve);
  // En el mundo, justo encima del suelo: debajo de las marcas, de las llamas y de las fichas.
  const fondo = new Container();
  const arbol = new Graphics();
  const cable = new Graphics();
  const luces = new Container();
  fondo.addChild(arbol, cable, luces);
  capas.mundo.addChildAt(fondo, capas.mundo.getChildIndex(capas.suelo) + 1);
  // Un copo y un foquito se dibujan una sola vez y se reusan: un círculo blanco que se tiñe y se corre.
  const formaCopo = new GraphicsContext().circle(0, 0, 1).fill(0xffffff);
  const formaHalo = new GraphicsContext().circle(0, 0, HALO_2D).fill({ color: 0xffffff, alpha: 0.45 }).circle(0, 0, 1.4).fill({ color: 0xffffff, alpha: 0.6 });
  const formaFoco = new GraphicsContext().circle(0, 0, 1).fill(0xffffff).stroke({ width: 0.3, color: INK, alpha: 0.85 });
  // Las formas compartidas no se van con cada dibujo: se tiran cuando se cierra el show.
  fondo.once("destroyed", () => [formaCopo, formaHalo, formaFoco].forEach((f) => f.destroy()));
  let lista: { copo: Copo; g: Graphics }[] = [];
  let focos: { i: number; x: number; halo: Graphics; foco: Graphics }[] = [];
  let P = { w: 1, h: 1, u: 1, x: 0, pie: 0 };
  let apagado = false;

  function pintarArbol(): void {
    const { x, pie } = P;
    const u = P.u * ESCALA_ARBOL_2D;
    arbol.clear();
    const t = ARBOL_2D.tronco;
    const e = ARBOL_2D.estrella;
    // El brillo de la estrella, blando y detrás del árbol: tres círculos tenues, cada uno más chico. Uno solo, pleno, se veía como un
    // disco gris sobre el cielo y tapaba la punta del árbol.
    for (const [k, a] of [[2.2, 0.06], [1.7, 0.07], [1.3, 0.09]] as const) {
      arbol.circle(x, pie + e.y * u, e.r * k * u).fill({ color: ESTRELLA, alpha: o.oscuro ? a * 1.6 : a });
    }
    arbol.rect(x - (t.ancho / 2) * u, pie - t.alto * u, t.ancho * u, t.alto * u).fill(TRONCO).stroke({ width: 2 * u, color: INK });
    for (const p of ARBOL_2D.pisos) {
      const yb = pie + p.base * u, yp = pie + p.punta * u, m = (p.ancho / 2) * u;
      arbol.poly([x - m, yb, x, yp, x + m, yb]).fill(PINO).stroke({ width: 2.4 * u, color: INK, join: "round" });
      // La luz de un lado: el piso un poco más claro a la izquierda, como el sol del cielo.
      arbol.poly([x - m * 0.82, yb - 2 * u, x - 2 * u, yp + 10 * u, x - m * 0.2, yb - 2 * u]).fill({ color: PINO_CLARO, alpha: 0.55 });
    }
    arbol.poly(estrella(x, pie + e.y * u, e.r * u)).fill(ESTRELLA).stroke({ width: 2.4 * u, color: INK, join: "round" });
  }

  /** Un foquito en (x, y) de radio `r`: el halo blando detrás y la bombita encima, con su tinte de luz cálida. */
  function foco(x: number, y: number, r: number): void {
    const i = focos.length;
    const halo = new Graphics(formaHalo);
    const bombita = new Graphics(formaFoco);
    for (const g of [halo, bombita]) {
      g.position.set(x, y);
      g.scale.set(r);
      g.tint = luzCalida(i);
    }
    luces.addChild(halo, bombita);
    focos.push({ i, x, halo, foco: bombita });
  }

  return {
    armar(g) {
      if (apagado) return;
      P = { w: g.w, h: g.h, u: g.u, x: arbolX2D(g.metaX, g.u), pie: g.pie };
      const { u, pie } = P;
      pintarArbol();
      for (const c of [...nieve.removeChildren(), ...luces.removeChildren()]) c.destroy();
      focos = [];
      // Las luces del árbol.
      const ua = u * ESCALA_ARBOL_2D;
      for (const l of ARBOL_2D.luces) foco(P.x + l.x * ua, pie + l.y * ua, 4.4 * ua);
      // El cable de los postes de la recta: de poste a poste, con sus foquitos colgando.
      cable.clear();
      const { primero, paso, desde, hasta } = g.postes;
      const y = pie - CABLE_2D.alto * u;
      const caida = CABLE_2D.caida * u;
      for (let i = Math.max(0, Math.ceil((desde - primero) / paso)); paso > 0 && primero + (i + 1) * paso <= hasta; i++) {
        const xa = primero + i * paso + 3 * u, xb = primero + (i + 1) * paso - 3 * u;
        cable.moveTo(xa, y);
        for (let k = 1; k <= 8; k++) {
          const q = colgado(xa, xb, y, caida, k / 8);
          cable.lineTo(q.x, q.y);
        }
        for (let k = 0; k < CABLE_2D.foquitos; k++) {
          const q = colgado(xa, xb, y, caida, (k + 1) / (CABLE_2D.foquitos + 1));
          foco(q.x, q.y + CABLE_2D.cuelga * u, CABLE_2D.radio * u);
        }
      }
      cable.stroke({ width: Math.max(1, 1.4 * u), color: INK, alpha: 0.85 });
      // Pocos copos y chicos: unos 30 en una pantalla grande, 14 en un celular.
      lista = copos(Math.max(14, Math.min(34, Math.round((g.w * g.h) / 40000)))).map((copo) => {
        const c = new Graphics(formaCopo);
        c.scale.set((1.6 + 1.9 * copo.r) * u);
        c.alpha = (o.oscuro ? 0.55 : 0.8) + 0.2 * copo.r;
        nieve.addChild(c);
        return { copo, g: c };
      });
    },
    cuadro(t, camX, zoom = 1) {
      if (apagado) return;
      const { w, h } = P;
      // La nieve, en la pantalla: se corre apenas con la cámara, como los cerros, y baja despacio.
      const corre = (camX * 0.05) / Math.max(1, w);
      for (const { copo, g } of lista) {
        const p = copoEn(copo, t, o.quieto);
        g.position.set(((((p.x - corre) % 1) + 1) % 1) * w, p.y * h);
      }
      // Cada foquito respira con la hora: el halo, más o menos visible, y la bombita, de su luz más tenue a la entera. Solo los que
      // están cerca de la cámara: media pantalla a cada lado de lo que se ve, más otra media de aire.
      const alcance = w / Math.max(0.2, zoom);
      for (const f of focos) {
        const cerca = Math.abs(f.x - camX) <= alcance;
        f.halo.visible = f.foco.visible = cerca;
        if (!cerca) continue;
        const b = brilloDeLuz(f.i, t, o.quieto);
        f.halo.alpha = (o.oscuro ? 0.5 : 0.36) * b;
        f.foco.tint = colorConBrillo(luzCalida(f.i), b);
      }
    },
    apagar() {
      // Con el 3D no queda nada del 2D armado: ni el árbol, ni los foquitos, ni los copos.
      apagado = true;
      lista = [];
      focos = [];
      arbol.clear();
      cable.clear();
      for (const c of [...nieve.removeChildren(), ...luces.removeChildren()]) c.destroy();
      fondo.visible = false;
      nieve.visible = false;
    },
    prender() {
      apagado = false;
      fondo.visible = true;
      nieve.visible = true;
    },
  };
}
