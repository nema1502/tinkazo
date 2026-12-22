import { CylinderGeometry, Euler, Group, Matrix4, MeshLambertMaterial, Object3D, Quaternion, Vector3 } from "three";
import type { Geo } from "../pixi/toborochi-arbol";
import type { Clave } from "../../personajes/clave";
import { SombrasDeContacto } from "./escena";
import { Instancias } from "./figuras";
import { ALTO, ASIENTO, crearGente, posar, type Distancia, type Gente, type Pose } from "./gente/gente";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { aMundo, bajada, fiestaEn, suave, type EntradaToborochi, type FlorE } from "./toborochi-3d-mapa";

/**
 * La gente del Toborochi: cada persona de la lista, con su muñeco, sentada en su flor. A quien el viento suelta baja colgada de
 * la flor, como en paracaídas, y queda al pie del árbol con la flor de sombrero, alentando. Quien gana se para en la suya.
 *
 * De acá sale también dónde va la flor de cada persona, porque en el piso la lleva puesta. No sabe quién gana: `FlorE.gana` llega
 * recién cuando el colibrí toma de esa flor. Todo es función de la hora, y las medidas van en píxeles del dibujo.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** El radio de la flor en las unidades del muñeco: sentado mide de alto lo mismo que su flor de lado a lado. */
const FLOR = ALTO / 2;
/** Cómo va la flor de sombrero, contada desde el centro de la cabeza y en las unidades del muñeco. */
export const DE_SOMBRERO = { y: 8, z: -12, giro: (7 * Math.PI) / 180, radio: ALTO / 2 } as const;
/** Cuánto se inclina la flor cuando hace de paracaídas: de abajo se le ve el corazón, y de frente, la cara de quien cuelga. */
const PARACAIDAS = -(55 * Math.PI) / 180;
/** Parada: la flor es el piso de quien gana. */
const TARIMA = -1.18;
/** Cuántos muñecos se dibujan como mucho en un equipo justo. Los demás van con su flor sola. */
const TOPE_EN_BAJA = 64;
/** Con cuántas personas en el árbol se rearman de cerca al quedar las últimas. */
const DE_CERCA = 6;

export interface GenteDelArbol {
  /** Acomoda a todos y dice dónde va cada flor: escribe su matriz con `poner`. */
  cuadro(e: EntradaToborochi, hondo: (i: number) => number, poner: (i: number, flor: Matrix4 | null) => void): void;
  /** Lo que ocupa cada persona con su flor, en el mundo del dibujo: el medio, lo más alto, lo más bajo y su fondo. Null si no se ve. */
  caja(i: number): { x: number; arriba: number; abajo: number; z: number } | null;
  /** Dónde está parada cada persona, hacia dónde mira y cuánto mide, en el mundo del dibujo. */
  donde(i: number): { x: number; y: number; z: number; giro: number; alto: number } | null;
  /** Deja de dibujar a esa persona y a su flor: desde el golpe la lleva la fiesta. */
  sacar(i: number): void;
}

export function crearGenteDelArbol(motor: Motor3D, mundo: Group, g: Geo, D: number, n: number, claves: readonly Clave[], copa: { x: number; y: number }): GenteDelArbol {
  const B = motor.basura, nivel = motor.ajustes.nivel, justo = nivel === "baja" || nivel === "minima";
  const px = 2 * g.r, distancia: Distancia = justo ? "muylejos" : nivel === "alta" && n <= 14 && px > 62 ? "cerca" : px > 40 ? "lejos" : "muylejos";
  // Con más gente que el tope, los que llevan muñeco se eligen por su lugar en la lista, mucho antes de saber nada.
  const conMuneco = Array.from({ length: Math.min(n, claves.length) }, (_, i) => i).sort((a, b) => hash(a, 71) - hash(b, 71)).slice(0, justo ? TOPE_EN_BAJA : n).sort((a, b) => a - b);
  const sala = conMuneco.length ? B.add(crearGente(conMuneco.map((i) => claves[i] as Clave), { distancia })) : null;
  if (sala) mundo.add(sala.malla);
  /** En qué sala está cada persona y con qué número. */
  const donde: ({ sala: Gente; j: number } | null)[] = Array.from({ length: n }, () => null);
  if (sala) conMuneco.forEach((i, j) => (donde[i] = { sala, j }));
  /** Las del final, de cerca. Se arma para todas las que quedan a la vez, cuando ya se ve cuáles son. */
  let final: Gente | null = null;
  let miradas = false;

  const varitas = new Instancias(B.add(new CylinderGeometry(1, 1, 1, 6, 1)), B.add(new MeshLambertMaterial({ color: 0xfff2d2 })), Math.max(1, n), B);
  mundo.add(varitas.malla);
  const sombras = new SombrasDeContacto(motor, Math.max(1, n), 0.26);
  mundo.add(sombras.malla);

  const cajas = Array.from({ length: n }, () => ({ x: 0, arriba: 0, abajo: 0, z: 0, hay: false, pies: 0, giro: 0, alto: 0 }));
  const afuera = new Uint8Array(n);
  const dorada = new Uint8Array(n), llave = new Array<string>(n).fill("");
  const eF = new Euler(), qF = new Quaternion(), qS = new Quaternion(), vC = new Vector3(), vS = new Vector3(), vP = new Vector3(), vM = new Vector3(), arriba = new Vector3(0, 1, 0);
  const mF = new Matrix4(), mA = new Matrix4(), deSombrero = new Matrix4().compose(new Vector3(0, DE_SOMBRERO.y, DE_SOMBRERO.z), new Quaternion().setFromEuler(new Euler(DE_SOMBRERO.giro, 0, 0)), new Vector3(FLOR, FLOR, FLOR));
  const d = new Object3D();

  const caja = (i: number): (typeof cajas)[number] | null => (cajas[i]?.hay ? (cajas[i] as (typeof cajas)[number]) : null);

  /** Las que quedan se ven grandes: si su muñeco era de lejos, se arman otra vez de cerca, todas juntas. */
  const armarElFinal = (e: EntradaToborochi): void => {
    miradas = true;
    if (!claves.length || distancia === "cerca") return;
    const quedan = Array.from({ length: n }, (_, i) => i).filter((i) => !(e.flores[i] as FlorE).cae && !(e.flores[i] as FlorE).suelo);
    if (quedan.length > (justo ? TOPE_EN_BAJA : DE_CERCA) || (justo && quedan.every((i) => donde[i]))) return;
    final = B.add(crearGente(quedan.map((i) => claves[i] as Clave), { distancia: justo ? "muylejos" : nivel === "alta" ? "cerca" : "lejos" }));
    mundo.add(final.malla);
    quedan.forEach((i, j) => {
      const antes = donde[i];
      antes?.sala.poner(antes.j, 0, -1e5, 0, 0, 1e-3);
      donde[i] = { sala: final as Gente, j };
      dorada[i] = 0;
      llave[i] = "";
    });
  };

  return {
    caja,
    donde: (i) => {
      const c = caja(i);
      return c && { x: c.x, y: c.pies, z: c.z, giro: c.giro, alto: c.alto };
    },
    sacar: (i) => void (afuera[i] = 1),
    cuadro(e, hondo, poner) {
      const { t, tau } = e;
      if (!miradas && t >= e.tQuedan0) armarElFinal(e);
      const fiesta = fiestaEn(tau), cada = justo ? 8 : n > 40 ? 12 : 0;
      const pajaro = e.colibri, mP = aMundo(g, D, pajaro.x, pajaro.y, 0);
      /** A dónde miran todos: al viento que llega, al colibrí cuando vuela o a la copa. Nunca a una persona. */
      const vuela = pajaro.visible && pajaro.posado < 0.5, ventea = e.viento > 0.12 && e.frente > -1;
      const haciaElViento: [number, number, number] = [lerp(g.cx - g.w * 0.75, g.cx + g.w * 0.4, Math.max(0, Math.min(1, e.frente))), copa.y, g.r * 3];
      let nVaritas = 0, nSombras = 0;
      for (let i = 0; i < n; i++) {
        const f = e.flores[i], c = cajas[i] as (typeof cajas)[number], suyo = donde[i] ?? null;
        if (!f || f.escala < 0.015 || afuera[i]) {
          c.hay = false;
          poner(i, null);
          if (suyo) suyo.sala.poner(suyo.j, 0, -1e5, 0, 0, 1e-3);
          continue;
        }
        c.hay = true;
        const r = g.r * f.escala, esc = (2 * r) / ALTO, s = hash(i, 9) - 0.5;
        const P0 = aMundo(g, D, f.ox, f.oy, hondo(i));
        // La hora de la pose: en un equipo justo, o con mucha gente, el cuerpo cambia unas veces por segundo. El lugar, siempre.
        const tP = cada ? Math.floor(t * cada + hash(i, 17)) / cada : t;
        let x = P0.X, y = P0.Y, z = P0.Z, giro = 0, pose: Pose = "sentado", desde: Pose | undefined, k = 1, mira: [number, number, number] | undefined, atento = 0.55;
        if (f.cae <= 0 && !f.suelo) {
          /* ---------------------------------------------------------- en la copa */
          const cuelga = f.cuelga, parada = suave(f.gana);
          const enSuFlor = P0.Y - 0.75 * r - ASIENTO * esc, colgada = P0.Y - 2.55 * r, deE = P0.Y - 0.5 * r;
          y = lerp(lerp(enSuFlor, colgada, cuelga), deE, parada);
          z = P0.Z + lerp(0.34 * r, 0.02 * r, parada);
          x += Math.sin(t * 2.1 + i * 1.7) * cuelga * r * 0.16;
          giro = f.rot * 0.8 * (1 - parada);
          qF.setFromEuler(eF.set(TARIMA * parada, f.rot * 1.4 * (1 - parada), f.rot * 0.6 * (1 - parada), "YXZ"));
          mF.compose(vC.set(P0.X, P0.Y - 0.52 * r * parada, P0.Z), qF, vS.setScalar(r));
          if (cuelga > 0.02) [pose, desde, k] = ["cuelga", "sentado", Math.min(1, cuelga * 1.6)];
          else if (f.gana > 0) [pose, desde, k] = ["gana", "sentado", f.gana];
          else if (f.saluda > 0) [pose, desde, k] = ["saluda", "sentado", 0.62 * f.saluda];
          // Al colibrí que se acerca lo miran y sonríen, todas lo mismo.
          else if (t >= e.tQuedan0) [pose, desde, k] = ["sostiene", "sentado", 0.56 * suave((t - e.tQuedan0) / 0.5)];
          if (vuela) mira = [mP.X, mP.Y, g.r * 4];
          else if (ventea) [mira, atento] = [haciaElViento, 0.55 * Math.min(1, e.viento * 3)];
          if (parada > 0) mira = undefined;
          c.x = P0.X;
          c.z = P0.Z;
          c.arriba = lerp(P0.Y + 1.05 * r, y + 2.35 * r, parada);
          c.abajo = lerp(P0.Y - 1.05 * r, P0.Y - r, parada) - 1.2 * r * cuelga;
        } else {
          /* ------------------------------------------------- bajando y en la ronda */
          const P1 = aMundo(g, D, f.px, f.py, 0), v = f.suelo ? 1 : f.cae, abre = suave(v / 0.16), va = suave(v), h = bajada(v);
          const mece = (1 - v) * Math.min(1, v * 5) * Math.sin(v * 9 + i * 2.3);
          x = lerp(P0.X, P1.X, va) + mece * 0.42 * r;
          z = lerp(P0.Z + 0.34 * r, P1.Z, va);
          y = lerp(P0.Y - 1.05 * r, 0, h);
          giro = lerp(0, haciaElArbol(g, P1.X), va) + mece * 0.35;
          const mH = suave(f.hace / 0.3);
          [pose, desde, k] = f.suelo ? [fiesta.festejan > 0.02 ? "festeja" : "alienta", "cuelga", Math.min(1, f.hace / 0.4)] : ["cuelga", "sentado", abre];
          if (fiesta.festejan > 0.02) [desde, k] = ["alienta", fiesta.festejan];
          // Ya en el pasto, mira la copa, o al colibrí cuando vuela. De perfil no se le ve la cara: el cuerpo gira solo hasta ahí.
          if (f.suelo) [mira, atento] = [vuela ? [mP.X, mP.Y, g.r * 2] : [copa.x, copa.y * 0.9, g.r * 4], 0.42];
          if (suyo) {
            suyo.sala.poner(suyo.j, x, y, z, giro, esc);
            posarA(suyo, pose, tP, desde, k, mira, atento, i, f.suelo ? undefined : "fiesta");
            vM.setFromMatrixPosition(suyo.sala.agarre(suyo.j, "habil", mA));
          } else vM.set(x, y + 2.24 * r, z + 0.28 * r);
          // La flor pasa por arriba de la cabeza y queda sobre las manos, que cuelgan de ella por una varita.
          qF.setFromEuler(eF.set(PARACAIDAS * abre, f.rot * 0.5, -mece * 0.32, "YXZ"));
          vC.set(lerp(x, vM.x - mece * 0.12 * r, abre), lerp(y + 1.05 * r, vM.y + 0.4 * r, abre), lerp(z - 0.34 * r, vM.z - 0.1 * r, abre));
          if (mH > 0 && suyo) {
            // De paracaídas a sombrero. Con la fiesta, todos lo tiran al aire y lo vuelven a atajar.
            const vuelo = f.suelo ? fiesta.sombrero(i) : { alto: 0, vuelta: 0 };
            suyo.sala.agarre(suyo.j, "cabeza", mA).multiply(deSombrero).decompose(vP, qS, vS);
            vC.lerp(vP, mH);
            qF.slerp(qS, mH);
            vC.y += vuelo.alto * r;
            qF.premultiply(qS.setFromAxisAngle(arriba, vuelo.vuelta)).multiply(qS.setFromAxisAngle(vP.set(1, 0, 0), vuelo.vuelta));
          } else if (f.suelo && !suyo) {
            // Sin muñeco, la flor queda parada en el pasto.
            vC.set(x, r * 1.02, z);
            qF.setFromEuler(eF.set(-0.3, s * 0.9, 0, "YXZ"));
          }
          mF.compose(vC, qF, vS.setScalar(r));
          if (suyo && mH < 1 && abre > 0.3) {
            // La varita, de las manos al corazón de la flor.
            vP.set(vM.x, vM.y - 0.22 * r, vM.z);
            const dx = vC.x - vP.x, dy = vC.y - vP.y, dz = vC.z - vP.z, largo = Math.hypot(dx, dy, dz) || 1, fino = r * 0.035 * (1 - mH);
            d.position.set(vP.x + dx / 2, vP.y + dy / 2, vP.z + dz / 2);
            d.quaternion.setFromUnitVectors(arriba, vP.set(dx / largo, dy / largo, dz / largo));
            d.scale.set(fino, largo, fino);
            d.updateMatrix();
            varitas.ponerMatriz(nVaritas++, d.matrix);
          }
          if (v > 0.35) sombras.poner(nSombras++, x + 0.1 * r, z - 0.05 * r, r * 0.62 * v, r * 0.4 * v, 0.7);
          c.x = x;
          c.z = z;
          c.arriba = Math.max(vC.y + r * lerp(0.62, 0.92, mH), y + 1.9 * r);
          c.abajo = y;
        }
        c.pies = y;
        c.giro = giro;
        c.alto = 2 * r;
        poner(i, mF);
        if (!suyo) continue;
        if (f.cae <= 0 && !f.suelo) {
          suyo.sala.poner(suyo.j, x, y, z, giro, esc);
          posarA(suyo, pose, tP, desde, k, mira, atento, i);
        }
        const esDorada = f.gana > 0 ? 1 : 0;
        if (dorada[i] !== esDorada) {
          dorada[i] = esDorada;
          suyo.sala.ganar(suyo.j, esDorada === 1);
        }
        // En el silencio, todo queda en penumbra menos el árbol, el colibrí y la flor de la que toma.
        suyo.sala.oscurecer(suyo.j, i === e.elige || esDorada ? 0 : 0.8 * e.apaga);
      }
      varitas.usar(nVaritas);
      varitas.fin();
      sombras.usar(nSombras);
      sombras.fin();
      sala?.fin();
      final?.fin();
    },
  };

  /** Una pose cuesta: si es la misma hora y el mismo gesto que en el cuadro anterior, queda como está. */
  function posarA(q: { sala: Gente; j: number }, pose: Pose, t: number, desde: Pose | undefined, k: number, mira: [number, number, number] | undefined, atento: number, i: number, animo?: "fiesta"): void {
    const esta = `${pose}|${desde ?? ""}|${t.toFixed(4)}|${Math.round(k * 24)}`;
    if (llave[i] === esta && !mira) return;
    if (llave[i] === esta && (justo || n > 40)) return;
    llave[i] = esta;
    posar(q.sala, pose, t, q.j, { ...(desde && k < 1 ? { desde, k } : {}), ...(mira ? { mira, atento } : {}), ...(animo ? { animo } : {}) });
  }
}

/** Hacia dónde gira el cuerpo quien está al pie del árbol: a la copa, pero nunca tanto que no se le vea la cara. */
const haciaElArbol = (g: Geo, x: number): number => Math.max(-0.42, Math.min(0.42, ((g.cx - x) / (g.w * 0.5)) * 1.1));
