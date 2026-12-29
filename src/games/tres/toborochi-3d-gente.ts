import { CylinderGeometry, Euler, Group, Matrix4, MeshLambertMaterial, Object3D, Quaternion, Vector3 } from "three";
import type { Geo } from "../pixi/toborochi-arbol";
import type { Clave } from "../../personajes/clave";
import { SombrasDeContacto } from "./escena";
import { Instancias } from "./figuras";
import { ALTO, ASIENTO, crearGente, posar, type ComoPosa, type Distancia, type Gente, type Pose } from "./gente/gente";
import type { Postura } from "./gente/poses";
import { hash } from "./ids";
import type { Motor3D } from "./motor";
import { TOPE, conMuneco, type Moldes } from "./toborochi-3d-moldes";
import { aMundo, bajada, fiestaEn, seLlevaLaMirada, suave, type EntradaToborochi, type FlorE } from "./toborochi-3d-mapa";

/**
 * La gente del Toborochi: cada persona de la lista, con su muñeco, sentada en su flor. A quien el viento suelta baja colgada de
 * la flor, como en paracaídas, y queda al pie del árbol con la flor de sombrero. Ahí se le cae la cabeza un momento, porque ya no juega, y
 * después se queda quieto mirando la copa. Quien gana se para en la suya.
 *
 * De acá sale también dónde va la flor de cada persona, porque en el piso la lleva puesta. No sabe quién gana: `FlorE.gana` llega
 * recién cuando el colibrí toma de esa flor. Todo es función de la hora, y las medidas van en píxeles del dibujo.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** El radio de la flor en las unidades del muñeco: sentado mide de alto lo mismo que su flor de lado a lado. */
const FLOR = ALTO / 2;
/**
 * Cómo va la flor de sombrero, contada desde el centro de la cabeza y en las unidades del muñeco: apoyada arriba, echada para atrás y
 * más chica que cuando era su asiento. Le enmarca el pelo o la gorra, y la cara le queda entera a la vista.
 */
export const DE_SOMBRERO = { y: 14, z: -6, giro: -(55 * Math.PI) / 180, radio: 19 } as const;
/** Cuánto se inclina la flor cuando hace de paracaídas: de abajo se le ve el corazón, y de frente, la cara de quien cuelga. */
const PARACAIDAS = -(55 * Math.PI) / 180;
/** Parada: la flor es el piso de quien gana. */
const TARIMA = -1.18;
/** Por dónde baja quien se suelta: delante de quienes siguen sentados, a esta distancia de la que está más adelante, en radios de flor. */
const POR_DELANTE = 1.3;
/** Cuánto va cada carril delante del anterior, en radios de flor: medio muñeco y un poco más. */
const ENTRE_CARRILES = 1.2;
/** Con cuántas personas en el árbol se pasa a sus muñecos de cerca al quedar las últimas. */
const DE_CERCA = 6;
/** Cuántos cuadros se dibujan los del final al empezar, lejos de la vista: así la placa ya los tiene cuando hacen falta. */
const DE_ENTRADA = 2;
/** Cuántas piezas nuevas se moldean por cuadro, y hasta qué abertura de su flor puede esperar cada quien a su muñeco: recién brota. */
const PIEZAS = 3, BROTA = 0.3;
const enLoJusto = (nivel: Motor3D["ajustes"]["nivel"]): boolean => nivel === "baja" || nivel === "minima";

export interface GenteDelArbol {
  /** Acomoda a todos y dice dónde va cada flor: escribe su matriz con `poner`. */
  cuadro(e: EntradaToborochi, hondo: (i: number) => number, poner: (i: number, flor: Matrix4 | null) => void): void;
  /** Lo que ocupa cada persona con su flor, en el mundo del dibujo: el medio, lo más alto, lo más bajo y su fondo. Null si no se ve. */
  caja(i: number): { x: number; arriba: number; abajo: number; z: number } | null;
  /** Dónde está parada cada persona, hacia dónde mira y cuánto mide, en el mundo del dibujo. */
  donde(i: number): { x: number; y: number; z: number; giro: number; alto: number } | null;
  /** Si el colibrí ya la había elegido: con varios premios, las primeras llegan al golpe de oro. */
  deOro(i: number): boolean;
  /** Delante de todo lo que baja en el último cuadro, en el mundo del dibujo. Sin nadie en el aire, menos infinito. */
  adelante(): number;
  /** Deja de dibujar a esa persona y a su flor: desde el golpe la lleva la fiesta. */
  sacar(i: number): void;
}

/** Lo que falta armar: de quiénes, con qué detalle y qué se hace al tenerlo. `yaMismo`: es lo que hace que cada quien se vea. */
interface Paso {
  readonly quienes: readonly number[];
  readonly detalle: Distancia;
  readonly yaMismo: boolean;
  listo(s: Gente): void;
}

/**
 * Con `moldes`, la gente se arma de a poco en los primeros cuadros, mientras brotan las flores: primero todos en su versión más simple,
 * después los de siempre y al final las que quedan. Sin eso, todo junto.
 */
export function crearGenteDelArbol(motor: Motor3D, mundo: Group, g: Geo, D: number, n: number, claves: readonly Clave[], copa: { x: number; y: number }, quedan: readonly number[] = [], moldes: Moldes | null = null): GenteDelArbol {
  const B = motor.basura;
  /** La calidad de ahora. Puede bajar en el medio del show, y la gente baja con ella (`aliviar`). */
  let nivel = motor.ajustes.nivel, justo = enLoJusto(nivel);
  const px = 2 * g.r, distancia: Distancia = justo ? "muylejos" : nivel === "alta" && n <= 14 && px > 62 ? "cerca" : px > 40 ? "lejos" : "muylejos";
  /** Una sala con esas personas. Si van de cerca guarda también sus versiones livianas, por si hay que aliviar. */
  const nueva = (quienes: readonly number[], d: Distancia): Gente => B.add(crearGente(quienes.map((i) => claves[i] as Clave), { distancia: d, cambia: d === "cerca" }));
  // Con más gente que el tope, los que llevan muñeco se eligen por su lugar en la lista, mucho antes de saber nada. En el equipo más
  // fuerte los demás también lo llevan, en otra sala.
  const hay = Math.min(n, claves.length), { fijos, demas } = conMuneco(hay, nivel);
  /** La sala de los fijos que se dibuja, su versión más simple, la de los demás y la del final. */
  let sala: Gente | null = null, livianas: Gente | null = null, resto: Gente | null = null, final: Gente | null = null;
  /** En qué sala está cada persona y con qué número. */
  const donde: ({ sala: Gente; j: number } | null)[] = Array.from({ length: n }, () => null);
  /** Pasa a esa sala, en su lugar, y se va de la que tenía. */
  const mudar = (i: number, s: Gente, j: number): void => {
    const antes = donde[i];
    antes?.sala.poner(antes.j, 0, -1e5, 0, 0, 1e-3);
    donde[i] = { sala: s, j };
    dorada[i] = 0;
    suPose[i] = undefined;
  };
  /** Los fijos cambian de sala, todos juntos. La que dejan queda guardada afuera del mundo, por si hay que volver a ella. */
  const cambiarDeSala = (s: Gente, tambienLasDelFinal: boolean): void => {
    sala?.malla.removeFromParent();
    sala = s;
    mundo.add(s.malla);
    fijos.forEach((i, j) => {
      if (tambienLasDelFinal || !final || donde[i]?.sala !== final) mudar(i, s, j);
      else s.poner(j, 0, -1e5, 0, 0, 1e-3);
    });
  };
  /**
   * Las del final. Se arman todas las que quedan a la vez y esperan escondidas: en «quedan dos» y en el silencio que sigue no se crea
   * nada. Van más de cerca si son pocas, o igual que las demás si hace falta para que a ninguna le falte su muñeco. Si ni así entran
   * todas, van las que no lo tienen de antes, hasta el tope.
   */
  const pocas = quedan.length <= DE_CERCA, detalle: Distancia = justo ? "muylejos" : !pocas ? distancia : nivel === "alta" ? "cerca" : "lejos";
  const sirven = hay > 0 && ((hay > TOPE && !demas.length) || (pocas && !justo && detalle !== distancia));
  const delFinal = quedan.length <= TOPE ? quedan : quedan.filter((i) => !fijos.includes(i)).slice(0, TOPE);
  let enElAire = Number.NEGATIVE_INFINITY, alFinal = false, alivio = false, cuadros = 0, entraron = 0, turnos = 1;

  /** Lo que falta armar, en orden. */
  const pasos: Paso[] = [
    { quienes: fijos, detalle: "muylejos", yaMismo: true, listo: (s) => cambiarDeSala((livianas = s), true) },
    { quienes: demas, detalle: distancia, yaMismo: true, listo: (s) => {
      mundo.add((resto = s).malla);
      demas.forEach((i, j) => mudar(i, s, j));
    } },
    { quienes: distancia === "muylejos" ? [] : fijos, detalle: distancia, yaMismo: false, listo: (s) => cambiarDeSala(s, false) },
    { quienes: sirven ? delFinal : [], detalle, yaMismo: false, listo: (s) => {
      mundo.add((final = s).malla);
      entraron = cuadros;
      for (let j = 0; j < delFinal.length; j++) s.poner(j, 0, -1e5, 0, 0, 1e-3);
    } },
  ];
  const faltan = pasos.filter((p) => p.quienes.length > 0);
  /** Arma lo que toca en este cuadro. Si la gente ya se ve o quedan las últimas, lo que haga falta va entero. */
  const armarDeAPoco = (e: EntradaToborochi | null): void => {
    for (let p = faltan[0]; p; p = faltan[0]) {
      // Si el equipo bajó de calidad, lo que iba a verse mejor ya no hace falta.
      if (alivio && !p.yaMismo && justo && (p.quienes === fijos || quedan.every((i) => donde[i]))) {
        faltan.shift();
        continue;
      }
      const detalleDe: Distancia = justo ? "muylejos" : p.detalle;
      const suyas = p.quienes.map((i) => claves[i] as Clave), brotaron = !!e && e.flores.some((f) => f.escala > BROTA);
      const todo = !moldes || !e || e.t >= e.tQuedan0 || (p.yaMismo && brotaron);
      if (moldes) for (const d of detalleDe === "cerca" ? (["cerca", "lejos", "muylejos"] as const) : [detalleDe]) if (!moldes.hacer(suyas, d, todo ? Infinity : PIEZAS)) return;
      faltan.shift();
      p.listo(nueva(p.quienes, detalleDe));
      if (!todo) return;
    }
  };

  const varitas = new Instancias(B.add(new CylinderGeometry(1, 1, 1, 6, 1)), B.add(new MeshLambertMaterial({ color: 0xfff2d2 })), Math.max(1, n), B);
  mundo.add(varitas.malla);
  const sombras = new SombrasDeContacto(motor, Math.max(1, n), 0.26);
  mundo.add(sombras.malla);

  const cajas = Array.from({ length: n }, () => ({ x: 0, arriba: 0, abajo: 0, z: 0, hay: false, pies: 0, giro: 0, alto: 0, oro: false }));
  const afuera = new Uint8Array(n);
  const dorada = new Uint8Array(n);
  /** La última pose de cada quien: si no cambió, no se hace otra vez. */
  const suPose = new Array<Pose | undefined>(n).fill(undefined), suDesde = new Array<Pose | undefined>(n).fill(undefined), suHora = new Float64Array(n), suPaso = new Int16Array(n);
  const como: { -readonly [K in keyof ComoPosa]: ComoPosa[K] } = {};
  // A dónde se mira en este cuadro. Se arman una vez y se corrigen en cada uno.
  const alAve: [number, number, number] = [0, 0, g.r * 4], alAveDeAbajo: [number, number, number] = [0, 0, g.r * 2], alViento: [number, number, number] = [0, copa.y, g.r * 3], aLaCopa: [number, number, number] = [copa.x, copa.y * 0.9, g.r * 4];
  /** A dónde miran quienes siguen arriba y quienes ya están en el pasto, con lo que tira cada quien que baja. */
  const desdeArriba: [number, number, number] = [0, 0, 0], desdeAbajo: [number, number, number] = [0, 0, 0], bajan: number[] = [];
  const eF = new Euler(), qF = new Quaternion(), qS = new Quaternion(), vC = new Vector3(), vS = new Vector3(), vP = new Vector3(), vM = new Vector3(), arriba = new Vector3(0, 1, 0);
  const mF = new Matrix4(), mA = new Matrix4(), deSombrero = new Matrix4().compose(new Vector3(0, DE_SOMBRERO.y, DE_SOMBRERO.z), new Quaternion().setFromEuler(new Euler(DE_SOMBRERO.giro, 0, 0)), new Vector3(DE_SOMBRERO.radio, DE_SOMBRERO.radio, DE_SOMBRERO.radio));
  const d = new Object3D();
  let seAgarra = 0, seApena = 0;

  const caja = (i: number): (typeof cajas)[number] | null => (cajas[i]?.hay ? (cajas[i] as (typeof cajas)[number]) : null);

  /** El equipo no da más: menos detalle para todos. Nadie se queda sin su muñeco por eso. */
  const aliviar = (): void => {
    nivel = motor.ajustes.nivel;
    justo = enLoJusto(nivel);
    alivio = true;
    if (justo) {
      // Cambian todos juntos y en el mismo lugar. A quien ya pasó a la sala del final también le toca.
      if (livianas && sala !== livianas) cambiarDeSala(livianas, true);
      alFinal = alFinal && delFinal.some((i) => donde[i]?.sala === final);
    }
    const d: Distancia = justo ? "muylejos" : nivel === "alta" ? "cerca" : "lejos";
    for (const s of [sala, final]) if (s) for (let j = 0; j < s.cuantos; j++) s.acercar(j, d);
  };
  if (moldes) {
    // Uno solo, afuera de la vista: con él la placa ya sabe dibujar a los demás.
    const uno = fijos[0];
    if (uno !== undefined) {
      moldes.hacer([claves[uno] as Clave], "muylejos");
      sala = nueva([uno], "muylejos");
      sala.poner(0, 0, -1e5, 0, 0, 1e-3);
      mundo.add(sala.malla);
    }
  } else armarDeAPoco(null);

  return {
    caja,
    donde: (i) => {
      const c = caja(i);
      return c && { x: c.x, y: c.pies, z: c.z, giro: c.giro, alto: c.alto };
    },
    deOro: (i) => caja(i)?.oro === true,
    adelante: () => enElAire,
    sacar: (i) => void (afuera[i] = 1),
    cuadro(e, hondo, poner) {
      const { t, tau } = e;
      if (motor.ajustes.nivel !== nivel) aliviar();
      armarDeAPoco(e);
      if (final) {
        // Las que quedan pasan a su sala, todas juntas: porque se ven grandes, o porque a alguna le falta su muñeco.
        if (!alFinal && t >= e.tQuedan0 && ((pocas && !justo) || quedan.some((i) => !donde[i]))) {
          alFinal = true;
          for (let j = 0; j < delFinal.length; j++) mudar(delFinal[j] as number, final, j);
        }
        final.malla.visible = alFinal || cuadros - entraron < DE_ENTRADA;
      }
      cuadros++;
      enElAire = Number.NEGATIVE_INFINITY;
      // Cuántas veces por segundo cambia el cuerpo de pose: en un equipo justo, o con mucha gente, unas pocas. Con cero, en cada cuadro.
      const cada = justo || (n > 100 && nivel !== "alta") ? 8 : n > 40 ? 12 : 0;
      // Y a cuántos les toca en este cuadro: con mucha gente en un equipo que no es fuerte, a uno de cada tres, por turnos. Donde los
      // cuadros son lentos el paso de arriba no alcanza, porque en cada cuadro ya cambió para todos.
      turnos = nivel !== "alta" && n > TOPE ? 3 : 1;
      const fiesta = fiestaEn(tau), pajaro = e.colibri, mP = aMundo(g, D, pajaro.x, pajaro.y, 0);
      alAve[0] = alAveDeAbajo[0] = mP.X;
      alAve[1] = alAveDeAbajo[1] = mP.Y;
      alViento[0] = lerp(g.cx - g.w * 0.75, g.cx + g.w * 0.4, Math.max(0, Math.min(1, e.frente)));
      /** A dónde miran todos: al viento que llega, al colibrí cuando vuela o a la copa. Nunca a una persona. */
      // Y a quien se va: la última que se soltó, mientras baja. Quien todavía cuelga de su flor lo ven venir todos.
      bajan.length = 0;
      for (let i = 0; i < n; i++) if (e.flores[i] && seLlevaLaMirada(e.flores[i] as FlorE) > 0) bajan.push(i);
      bajan.sort((a, b) => (e.flores[b] as FlorE).solto - (e.flores[a] as FlorE).solto || a - b);
      const vuela = pajaro.visible && pajaro.posado < 0.5, ventea = e.viento > 0.12 && e.frente > -1;
      let nVaritas = 0, nSombras = 0, porDelante = 0;
      for (let i = 0; i < n; i++) porDelante = Math.max(porDelante, hondo(i));
      porDelante += POR_DELANTE * g.r;
      /** Desde `en`, que ya se miraba con esas ganas, hacia cada quien que baja, de la primera a la última. Devuelve con cuántas ganas se mira ahora. */
      const siguiendo = (en: [number, number, number], ganas: number): number => {
        for (const j of bajan) {
          const f = e.flores[j] as FlorE, a = aMundo(g, D, f.ox, f.oy, 0), b = aMundo(g, D, f.px, f.py, 0), tira = seLlevaLaMirada(f), total = tira + ganas * (1 - tira), va = tira / total;
          en[0] = lerp(en[0], lerp(a.X, b.X, suave(f.cae / 0.75)), va);
          en[1] = lerp(en[1], lerp(a.Y, g.r, bajada(f.cae)), va);
          en[2] = lerp(en[2], porDelante + 2 * g.r, va);
          ganas = total;
        }
        return ganas;
      };
      for (let q = 0; q < 3; q++) [desdeArriba[q], desdeAbajo[q]] = [alViento[q]!, aLaCopa[q]!];
      const ganas = siguiendo(desdeArriba, ventea ? Math.min(1, e.viento * 3) : 0);
      siguiendo(desdeAbajo, 1);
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
        // La hora de la pose. El lugar cambia siempre.
        const tP = cada ? Math.floor(t * cada + hash(i, 17)) / cada : t;
        let x = P0.X, y = P0.Y, z = P0.Z, giro = 0, pose: Pose = "sentado", desde: Pose | undefined, k = 1, mira: [number, number, number] | undefined, atento = 0.55, apena = 0;
        if (f.cae <= 0 && !f.suelo) {
          /* ---------------------------------------------------------- en la copa */
          // Con la fiesta, a quien el colibrí no eligió también se para en su flor y festeja. Sin dorado: eso es solo de quien gana.
          const cuelga = f.cuelga, festeja = f.gana > 0 ? 0 : fiesta.festejan, parada = suave(Math.max(f.gana, festeja));
          const enSuFlor = P0.Y - 0.75 * r - ASIENTO * esc, colgada = P0.Y - 2.55 * r, deE = P0.Y - 0.5 * r;
          y = lerp(lerp(enSuFlor, colgada, cuelga), deE, parada);
          z = P0.Z + lerp(0.34 * r, 0.02 * r, parada);
          x += Math.sin(t * 2.1 + i * 1.7) * cuelga * r * 0.16;
          giro = f.rot * 0.8 * (1 - parada);
          qF.setFromEuler(eF.set(TARIMA * parada, f.rot * 1.4 * (1 - parada), f.rot * 0.6 * (1 - parada), "YXZ"));
          mF.compose(vC.set(P0.X, P0.Y - 0.52 * r * parada, P0.Z), qF, vS.setScalar(r));
          if (cuelga > 0.02) {
            pose = "cuelga";
            k = Math.min(1, cuelga * 1.6);
          } else if (f.gana > 0) {
            pose = "gana";
            k = f.gana;
          } else if (festeja > 0.02) {
            pose = "festeja";
            k = festeja;
          } else if (f.saluda > 0) {
            pose = "saluda";
            k = 0.62 * f.saluda;
          } else if (t >= e.tQuedan0) {
            // Al colibrí que se acerca lo miran y sonríen, todas lo mismo.
            pose = "sostiene";
            k = 0.56 * suave((t - e.tQuedan0) / 0.5);
          }
          if (pose !== "sentado") desde = "sentado";
          if (f.suelta > 0) {
            // Se le afloja la flor: se va para adelante y tiembla cada vez más, y la persona se agarra con los ojos y la boca redondos.
            const tira = f.suelta * r, tiembla = Math.sin(t * 39 + i) * f.suelta;
            y -= 0.12 * tira;
            z += 0.5 * tira;
            giro *= 1 - f.suelta;
            mF.multiply(mA.makeRotationFromEuler(eF.set(-0.34 * f.suelta, 0, 0.2 * tiembla, "XYZ")));
            mF.elements[14]! += 0.5 * tira;
            x += 0.05 * r * tiembla;
          }
          if (vuela) mira = alAve;
          else if (ganas > 0) {
            mira = desdeArriba;
            atento = 0.55 * ganas;
          }
          if (parada > 0) mira = undefined;
          c.x = P0.X;
          // Con la flor floja se va para adelante, y su nombre con ella: en el paso siguiente ya baja desde ahí.
          c.z = P0.Z + 0.84 * f.suelta * r;
          c.arriba = lerp(P0.Y + 1.05 * r, y + 2.35 * r, parada);
          c.abajo = lerp(P0.Y - 1.05 * r, P0.Y - r, parada) - 1.2 * r * cuelga;
        } else {
          /* ------------------------------------------------- bajando y en la ronda */
          const P1 = aMundo(g, D, f.px, f.py, 0), v = f.suelo ? 1 : f.cae, abre = suave(v / 0.16), va = suave(v), h = bajada(v);
          const mece = (1 - v) * Math.min(1, v * 5) * Math.sin(v * 9 + i * 2.3);
          // Arranca de donde la dejó su flor floja, volcada hacia adelante (`f.suelta`), y no de donde estaba sentada: si no, pegaba un salto. A quien
          // llegó al final y no ganó nunca se le aflojó: esa arranca sentada, sin susto (`f.solto` es de quien se soltó antes del golpe).
          const floja = f.solto >= 0 ? 1 : 0, arranca = f.suelo ? 0 : 1 - abre, venia = floja * arranca, colgaba = ((floja ? 0.18 : 0.3) * r - ASIENTO * esc) * (1 - h);
          // Primero sale para adelante y después baja: por el medio de la copa atravesaba a quienes siguen sentados. Y llega sobre su lugar
          // antes de tocar el pasto, así tampoco roza a quien ya está en la ronda.
          x = lerp(P0.X, P1.X, suave(v / 0.75)) + mece * 0.42 * r;
          z = lerp(lerp(P0.Z + (floja ? 0.84 : 0.34) * r, porDelante + f.carril * ENTRE_CARRILES * g.r, suave(v / 0.12)), P1.Z, suave((v - 0.4) / 0.4));
          y = lerp(P0.Y - 1.05 * r, 0, h) + colgaba;
          // Con el ancho de su flor, que va volcada hacia adelante.
          if (!f.suelo) enElAire = Math.max(enElAire, z + 1.1 * r);
          giro = lerp(0, haciaElArbol(g, P1.X), va) + mece * 0.35;
          const mH = suave(f.hace / 0.3);
          const festeja = fiesta.festejan > 0.02;
          // Ya no juega: sin los brazos en alto, que de lejos parecía que había ganado algo.
          pose = !f.suelo ? "cuelga" : festeja ? "festeja" : "quieto";
          desde = festeja ? "quieto" : f.suelo ? "cuelga" : "sentado";
          k = festeja ? fiesta.festejan : f.suelo ? Math.min(1, f.hace / 0.4) : abre;
          // Ya en el pasto, mira la copa, o al colibrí cuando vuela. De perfil no se le ve la cara: el cuerpo gira solo hasta ahí.
          if (f.suelo) {
            mira = vuela ? alAveDeAbajo : desdeAbajo;
            apena = apenaEn(f.hace) * (1 - fiesta.festejan);
            atento = 0.42 * (1 - apena);
          }
          if (suyo) {
            suyo.sala.poner(suyo.j, x, y, z, giro, esc);
            posarA(suyo, pose, tP, desde, k, mira, atento, i, cada > 0, f.suelo ? undefined : "fiesta", venia, apena);
            vM.setFromMatrixPosition(suyo.sala.agarre(suyo.j, "habil", mA));
          } else vM.set(x, y + 2.24 * r, z + 0.28 * r);
          // La flor pasa por arriba de la cabeza y queda sobre las manos, que cuelgan de ella por una varita.
          qF.setFromEuler(eF.set(PARACAIDAS * abre, f.rot * 0.5, -mece * 0.32, "YXZ"));
          if (arranca > 0) qF.slerp(qS.setFromEuler(eF.set(-0.34 * floja, f.rot * 1.4, f.rot * 0.6, "YXZ")), arranca);
          vC.set(lerp(x, vM.x - mece * 0.12 * r, abre), lerp(y - colgaba + 1.05 * r, vM.y + 0.4 * r, abre), lerp(z - 0.34 * r, vM.z - 0.1 * r, abre));
          let mide = r;
          if (mH > 0 && suyo) {
            // De paracaídas a sombrero. Con la fiesta, todos lo tiran al aire y lo vuelven a atajar.
            const vuelo = f.suelo ? fiesta.sombrero(i) : { alto: 0, vuelta: 0 };
            suyo.sala.agarre(suyo.j, "cabeza", mA).multiply(deSombrero).decompose(vP, qS, vS);
            // Se achica al apoyarse, y en el aire crece un poco.
            const aire = suave(vuelo.alto / 0.7);
            mide = lerp(r, lerp(vS.x, 0.8 * r, aire), mH);
            vC.lerp(vP, mH);
            qF.slerp(qS, mH);
            vC.y += vuelo.alto * r;
            // En el aire gira como un molinete, siempre de cara a la sala: de canto no se veía que era una flor.
            if (aire > 0) qF.slerp(qS.setFromEuler(eF.set(-0.3, 0.35 * Math.sin(vuelo.vuelta), vuelo.vuelta, "XYZ")), aire);
          } else if (f.suelo && !suyo) {
            // Sin muñeco, la flor queda parada en el pasto.
            vC.set(x, r * 1.02, z);
            qF.setFromEuler(eF.set(-0.3, s * 0.9, 0, "YXZ"));
          }
          mF.compose(vC, qF, vS.setScalar(mide));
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
          // Sentada, su nombre va a la profundidad de su flor: sale de ahí con ella.
          c.z = z - (floja ? 0 : 0.34 * r * arranca);
          c.arriba = Math.max(vC.y + mide * lerp(0.62, 0.55, mH), y + 1.9 * r);
          c.abajo = y;
        }
        c.pies = y;
        c.giro = giro;
        c.alto = 2 * r;
        c.oro = f.gana > 0.5;
        poner(i, mF);
        if (!suyo) continue;
        if (f.cae <= 0 && !f.suelo) {
          suyo.sala.poner(suyo.j, x, y, z, giro, esc);
          posarA(suyo, pose, f.suelta > 0 ? t : tP, desde, k, f.suelta > 0 ? undefined : mira, atento, i, cada > 0, undefined, f.suelta);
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
      resto?.fin();
      if (final?.malla.visible) final.fin();
    },
  };

  /** Se agarra de su flor: los brazos para arriba, el cuerpo estirado y la cara de quien ya sabe que se va. */
  function delSusto(s: Postura): void {
    const S = seAgarra, [a, b] = s.brazos, sube = (m: readonly [number, number, number]): [number, number, number] => [m[0] + (20 - m[0]) * S, m[1] + (39 - m[1]) * S, m[2] + (4 - m[2]) * S];
    s.brazos = [{ ...a, mano: sube(a.mano), codo: [1, -0.6, -0.2], dedos: [0.2, 1, 0.1], palma: [-0.2, 0, 1] }, { ...b, mano: sube(b.mano), codo: [1, -0.6, -0.2], dedos: [0.2, 1, 0.1], palma: [-0.2, 0, 1] }];
    s.estira += 0.05 * S;
    if (S > 0.25) [s.ojos, s.boca] = [0, 4];
  }

  /** Se fue del árbol: los hombros caídos, la cabeza gacha, los ojos cerrados y la boca para abajo. */
  function conPena(s: Postura): void {
    const S = seApena;
    s.pecho = [s.pecho[0] + 0.16 * S, s.pecho[1], s.pecho[2]];
    s.cabeza = [s.cabeza[0] + 0.3 * S, s.cabeza[1] * (1 - S), s.cabeza[2]];
    s.estira -= 0.035 * S;
    if (S > 0.4) [s.ojos, s.boca] = [1, 3];
  }

  /** Una pose cuesta: si es la misma hora y el mismo gesto que en el cuadro anterior, queda como está. Con `aPasos`, aunque mire a algo que se mueve. */
  function posarA(q: { sala: Gente; j: number }, pose: Pose, t: number, desde: Pose | undefined, k: number, mira: [number, number, number] | undefined, atento: number, i: number, aPasos: boolean, animo?: "fiesta", suelta = 0, apena = 0): void {
    const paso = Math.round(k * 24);
    if (!suelta && (aPasos || !mira) && suPose[i] === pose && suDesde[i] === desde && suHora[i] === t && suPaso[i] === paso) return;
    // Las del final no esperan su turno, y nadie espera para su primera pose.
    const suTurno = q.sala === resto && justo ? 2 * turnos : turnos;
    if (!suelta && suTurno > 1 && q.sala !== final && suPose[i] && (i + cuadros) % suTurno) return;
    suPose[i] = pose;
    suDesde[i] = desde;
    suHora[i] = t;
    suPaso[i] = paso;
    como.desde = k < 1 ? desde : undefined;
    como.k = k;
    como.mira = mira;
    como.atento = atento;
    como.animo = animo;
    seAgarra = suelta;
    seApena = apena;
    como.arregla = suelta > 0 ? delSusto : apena > 0 ? conPena : undefined;
    posar(q.sala, pose, t, q.j, como);
  }
}

/** Cuánta pena le da, de 0 a 1, a quien pisó el pasto hace `hace` segundos: enseguida, y se le pasa. */
export const apenaEn = (hace: number): number => suave((hace - 0.15) / 0.3) * (1 - suave((hace - 1.7) / 0.5));

/** Hacia dónde gira el cuerpo quien está al pie del árbol: a la copa, pero nunca tanto que no se le vea la cara. */
const haciaElArbol = (g: Geo, x: number): number => Math.max(-0.42, Math.min(0.42, ((g.cx - x) / (g.w * 0.5)) * 1.1));
