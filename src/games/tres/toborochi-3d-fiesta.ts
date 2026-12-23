import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Mesh, Object3D, SphereGeometry, type Group, type ShaderMaterial, type PlaneGeometry } from "three";
import { radioCon, type Geo } from "../pixi/toborochi-arbol";
import { crearResplandor, girar } from "./gente/gente";
import { Instancias } from "./figuras";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { juntar } from "./toborochi-3d-ave";
import { frutosDe } from "./toborochi-3d-copa";
import { fiestaEn, suave, type EntradaToborochi } from "./toborochi-3d-mapa";

/**
 * La fiesta del Toborochi: los frutos que cuelgan cerrados desde el principio y con el golpe sueltan su algodón, como el árbol de
 * verdad, la luz que sale del pie del tronco y el resplandor de quien gana. Todo es función de la hora del golpe (`fiestaEn`).
 */

/** Cuántos copos vuelan, con la calidad más alta y en un equipo justo. */
const COPOS: readonly [number, number] = [80, 24];
/** Cuántos resplandores hay: los tres primeros lugares. */
const RESPLANDORES = 3;

/** Un fruto de alto 2 colgado del cero: un huevo largo, verde pardo, con sus cinco costuras marcadas y su cabito. */
function geoFruto(): BufferGeometry {
  const g = new SphereGeometry(1, 15, 9).toNonIndexed(), p = g.getAttribute("position"), col: number[] = [], c = new Color(), a = new Color(0xa9b06a), b = new Color(0x5f6a34);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), ang = Math.atan2(p.getZ(i), p.getX(i)), lomo = 0.5 + 0.5 * Math.cos(ang * 5), k = 1 + 0.07 * lomo;
    p.setXYZ(i, p.getX(i) * 0.6 * k, y - 1.12, p.getZ(i) * 0.6 * k);
    c.copy(b).lerp(a, 0.25 + 0.5 * lomo + 0.25 * y);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Una mota de algodón de radio 1: varias bolitas juntas, blancas arriba y doradas en la sombra. */
function geoMota(): BufferGeometry {
  return juntar([[0, 0, 0.1, 0.62], [0.48, 0.14, 0, 0.46], [-0.46, 0.2, 0.05, 0.44], [0.1, 0.52, 0, 0.42], [-0.18, -0.44, 0.08, 0.44], [0.36, -0.36, 0.12, 0.38]].map(([x, y, z, r]) => ({
    geo: new IcosahedronGeometry(1, 1), claro: 0xffffff, oscuro: 0xf0b878, m: new Matrix4().makeScale(r!, r!, r!).setPosition(x!, y!, z!),
  })));
}

export interface Fiesta {
  cuadro(e: EntradaToborochi, w: { luz: number; meceX: (y: number) => number; quien: (i: number) => { x: number; arriba: number; abajo: number; z: number } | null }): void;
}

export function crearFiesta(motor: Motor3D, mundo: Group, g: Geo, pie: { x: number; z: number; ancho: number }, s: number): Fiesta {
  const B = motor.basura, frutos = frutosDe(g);
  const cascaras = new Instancias(B.add(geoFruto()), B.add(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true })), frutos.length, B);
  // El algodón: motas redondas, blancas y con la luz dorada del árbol. Sin luces, para que brillen.
  const matCopo = B.add(new MeshBasicMaterial({ color: 0xffffff, fog: false, vertexColors: true }));
  const copos = new Instancias(B.add(geoMota()), matCopo, frutos.length + COPOS[0], B);
  copos.malla.renderOrder = 4;
  mundo.add(cascaras.malla, copos.malla);

  // La luz que el tronco echa en el pasto: un disco que se apaga hacia el borde.
  const N = 26, pos: number[] = [0, 0, 0], col: number[] = [1, 0.62, 0.24], idx: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
    col.push(0.5, 0.26, 0.09);
    idx.push(0, 1 + ((i + 1) % N), 1 + i);
  }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, j = (i + 1) % N;
    pos.push(Math.cos(a), 0, Math.sin(a));
    col.push(0, 0, 0);
    idx.push(1 + i, 1 + j, 1 + N + i, 1 + j, 1 + N + j, 1 + N + i);
  }
  const geoCharco = B.add(new BufferGeometry());
  geoCharco.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geoCharco.setAttribute("color", new Float32BufferAttribute(col, 3));
  geoCharco.setIndex(idx);
  const matCharco = B.add(new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }));
  const charco = new Mesh(geoCharco, matCharco);
  charco.position.set(pie.x, 0.9, pie.z);
  charco.renderOrder = 2;
  mundo.add(charco);

  // El resplandor va de cara a la cámara y no mira la escala de su malla: se arma ya en las unidades del 3D (`s`). Uno grande para
  // el primer lugar y dos más chicos para los que lo acompañan.
  const R = radioCon(g, 2) * s;
  const brillos: Mesh<PlaneGeometry, ShaderMaterial>[] = Array.from({ length: RESPLANDORES }, (_, i) => {
    const m = crearResplandor(R * (i ? 2.7 : 4.6));
    m.visible = false;
    B.add(m.geometry);
    B.add(m.material);
    mundo.add(m);
    return m;
  });
  const o = new Object3D(), blanco = new Color(0xfffaf0), dorado = new Color(0xffd98a), tinte = new Color();

  return {
    cuadro(e, w) {
      const { t, tau } = e, f = fiestaEn(tau), alto = g.copa.alto;
      cascaras.usar(frutos.length);
      let c = 0;
      frutos.forEach((q, i) => {
        const abre = suave((f.frutos - 0.12 * hash(i, 61)) / 0.6), x = g.cx + q.x + w.meceX(q.y), baila = Math.sin(t * 1.3 + i * 2) * 0.05 + e.viento * 0.22;
        o.position.set(x, q.y, q.z);
        o.rotation.set(0, hash(i, 62) * 6, baila);
        // Se abre: la cáscara se ensancha y se encoge, y de adentro sale la mota.
        o.scale.set(q.r * (1 + 0.35 * abre), q.r * (1 - 0.35 * abre), q.r * (1 + 0.35 * abre));
        o.updateMatrix();
        cascaras.ponerMatriz(i, o.matrix);
        if (abre > 0.01) {
          o.position.set(x + Math.sin(baila) * q.r * 1.1, q.y - q.r * 1.1, q.z + q.r * 0.25);
          o.scale.setScalar(q.r * 1.12 * abre * (1 + 0.04 * Math.sin(tau * 5 + i)));
          o.updateMatrix();
          copos.ponerMatriz(c, o.matrix);
          copos.malla.setColorAt(c++, tinte.copy(blanco).lerp(dorado, 0.35));
        }
      });
      if (tau >= 0) {
        // Los copos salen de cada fruto y se van con el aire, girando despacio, hasta llenar el cielo.
        const cuantos = Math.round(COPOS[1] + (COPOS[0] - COPOS[1]) * Math.max(0, Math.min(1, (motor.ajustes.particulas - 0.25) / 0.75)));
        for (let m = 0; m < cuantos; m++) {
          const de = frutos[m % frutos.length] as (typeof frutos)[number], dura = 3.4 + 1.6 * hash(m, 64), va = (tau - 0.08 - 0.7 * hash(m, 63)) / dura, u = va % 1, vuelta = Math.floor(va);
          if (va <= 0) continue;
          const mide = Math.max(2.4 * g.k, alto * 0.02) * (0.6 + 0.8 * hash(m, 68)) * Math.min(1, u * 9, (1 - u) * 5);
          if (vuelta > 0) {
            // Después del primer soplo el algodón sigue cayendo del cielo, despacio, mientras dure la fiesta.
            o.position.set(g.cx + (hash(m, 163 + vuelta) - 0.5) * g.w * 1.3 + Math.sin(tau * 0.9 + m) * g.r * 0.5, 4 + (1 - u) * (g.suelo - g.cima) * 1.1, g.h * (0.75 * hash(m, 263 + vuelta) - 0.1));
            o.rotation.set(m + tau, m * 2 + tau * 0.7, 0);
            o.scale.setScalar(mide * 1.2);
            o.updateMatrix();
            copos.ponerMatriz(c, o.matrix);
            copos.malla.setColorAt(c++, tinte.copy(blanco).lerp(dorado, hash(m, 69) * 0.8));
            continue;
          }
          const sale = 1 - (1 - u) ** 2.4, an = hash(m, 65) * 6.28, lejos = g.w * (0.1 + 0.42 * hash(m, 66));
          const x = g.cx + de.x + Math.cos(an) * lejos * sale + Math.sin(tau * 1.1 + m) * g.r * 0.35, y = de.y - de.r + sale * alto * (0.5 + 0.9 * hash(m, 67)) - u * u * alto * 0.35, z = de.z + g.r + Math.abs(Math.sin(an)) * g.r * 5 * sale;
          o.position.set(x, Math.max(3, y), z);
          o.rotation.set(m + tau, m * 2 + tau * 0.7, 0);
          o.scale.setScalar(mide);
          o.updateMatrix();
          copos.ponerMatriz(c, o.matrix);
          copos.malla.setColorAt(c++, tinte.copy(blanco).lerp(dorado, hash(m, 69) * 0.8));
        }
      }
      copos.usar(c);
      copos.malla.visible = c > 0;
      copos.fin();
      if (c && copos.malla.instanceColor) copos.malla.instanceColor.needsUpdate = true;
      cascaras.fin();

      const late = 1 + 0.05 * Math.sin(t * 2.2);
      charco.visible = w.luz > 0.01;
      charco.scale.set(pie.ancho * (1.3 + 2.6 * w.luz) * late, 1, pie.ancho * (0.7 + 1.3 * w.luz) * late);
      matCharco.opacity = Math.min(1, 0.25 + 0.75 * w.luz);

      for (const m of brillos) m.visible = false;
      // Con varios premios, al lado hay otra persona: la luz va detrás de todas las del árbol y más suave, y a nadie le lava la cara.
      const varios = e.premios > 1;
      let b = 1, atras = Infinity;
      if (varios) for (let i = 0; i < e.n; i++) {
        const f = e.flores[i], q = f && f.cae <= 0 && !f.suelo ? w.quien(i) : null;
        if (q) atras = Math.min(atras, q.z - (q.arriba - q.abajo) * 0.5);
      }
      for (let i = 0; i < e.n; i++) {
        const gana = e.flores[i]?.gana ?? 0, primero = i === e.ganador;
        if (gana <= 0 || (!primero && (e.premios > RESPLANDORES || b >= RESPLANDORES))) continue;
        const q = w.quien(i), m = brillos[primero ? 0 : b++] as (typeof brillos)[number];
        if (!q) continue;
        m.visible = true;
        m.position.set(q.x, (q.arriba + q.abajo) / 2, Math.min(q.z, atras));
        girar(m, t, (varios ? (primero ? 0.42 : 0.3) : 0.55) * suave(gana));
      }
    },
  };
}
