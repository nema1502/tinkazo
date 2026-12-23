import { Box3, DirectionalLight, Fog, Group, HemisphereLight, Matrix4, Object3D, PerspectiveCamera, Quaternion, Vector3, type Light, type Scene } from "three";
import { clave, type Clave } from "../../../personajes/clave";
import type { Dibujo } from "../../../premios-vivos/dibujos";
import type { Ajustes3D } from "../calidad";
import { aplicarPose, type Pose3D } from "../camara";
import { DE_FIESTA, type ConFiesta, type MundoDeFiesta, type ObsequioDeFiesta } from "../fiesta";
import { elegirMuneco } from "../gente/a-medida";
import { ALTO, crearGente, posar, type Gente } from "../gente/gente";
import type { Cosa } from "../gente/utileria";
import type { Abrazo } from "../gente/poses";
import { PERSONA_DE_ANTES } from "../figuras";
import { hash, sinAzarDeTres } from "../ids";
import { crearPremio, LADO_DEL_PREMIO } from "../premios/premios";
import { ADELANTE, agarreDe, crearFocos, crearGradas, crearHaces, crearPapeles, crearPisadas, crearSol, crearTarima, gemela } from "./cosas";
import { lugarPorDefecto } from "./lugares";
import { alcanza, aparece, BAJO, dejaLoSuyo, gestoDe, llegada, llegaQuienGana, luzDe, PASOS, pasoDeQuienGana, podiosDe, SEPARA, separaDe, suave, subeLaTarima, subenLasGradas, tomaDe, viaje, type Lugar, type Podio } from "./pasos";
import type { Encuadre, EnPantalla, QuienFesteja } from "./puente";
import { tribunaDe, type Tribuna } from "./tribuna";

/**
 * La fiesta de quien ganó, en el mundo del juego (#773). Se mete en el cuadro del motor después de que el juego acomodó lo suyo: pone
 * a la gente, mueve la cámara y sube la luz. No arma otro lienzo ni otro contexto, y no guarda nada de un cuadro al otro: la misma
 * hora pinta lo mismo.
 */

/** Lo que la fiesta usa del motor de un juego. */
export interface Mesa {
  readonly escena: Scene;
  readonly camara: PerspectiveCamera;
  readonly ajustes: Pick<Ajustes3D, "nivel" | "particulas" | "sombras">;
}

export interface FiestaDelMundo {
  /** Lo que es igual para todos, antes de que se juegue. `premios`, uno por cada premio de este show, aunque sean iguales. */
  preparar(gente: readonly (Clave | null)[], premios: readonly Dibujo[]): void;
  /** El golpe: desde acá la cámara y la luz son de la fiesta. */
  empezar(ganan: readonly QuienFesteja[], juego: string): void;
  /** Los de toda la noche. */
  reunir(ganan: readonly QuienFesteja[]): void;
  /** La hora y el lugar del próximo cuadro. */
  hora(tau: number, en: Encuadre): void;
  /** Con el mundo ya acomodado: pone todo y la cámara. Devuelve lo que hay que deshacer después de dibujar. */
  cuadro(pose: Pose3D): (() => void) | null;
  podios(alLlegar?: boolean): EnPantalla[];
  /** Cuánto mide la pantalla, si la fiesta ya empezó. */
  medida(): { readonly w: number; readonly h: number } | null;
  /** Ya pasó lo mejor: desde acá va con menos cuadros por segundo, y medirlos no dice nada del aparato. */
  tranquila(): boolean;
  soltar(): void;
}

/**
 * Cuánta gente alrededor, y cuántas luces y papeles, según lo que aguanta el aparato. **Hasta sesenta están todos, siempre**: en uno
 * justo se simplifica el muñeco y cambia de postura menos veces por segundo, pero no se saca a nadie.
 */
const CUANTO = {
  alta: { gente: 100, porSegundo: 60, haces: 5, papeles: 420 },
  media: { gente: 72, porSegundo: 30, haces: 4, papeles: 240 },
  baja: { gente: 60, porSegundo: 12, haces: 2, papeles: 110 },
  minima: { gente: 60, porSegundo: 8, haces: 0, papeles: 40 },
} as const;
const HUECO = clave("Tinkazo") as Clave;
const TOPE_DE_PODIO = 24;
/** Cuántos de los que ganaron se moldean con todo el detalle en el cuadro del golpe. Con más se los ve más chicos, y trabaría la sala. */
const DE_CERCA = 3;
/** Cuánto se suben los colores del premio: es lo primero que se tiene que entender, también en un patio de noche. */
const BRILLA = 1.7;
/** Cuánto más arriba van las manos para que el premio no se apoye en la cabeza, y cuánto aprietan. */
const DESPEGA = 5, APRIETA = 1.2;
const DERECHO = new Quaternion();
/** Hasta dónde llega un gorro, desde los pies, y el aire que le queda arriba en la pantalla, en partes de su alto. */
const GORRO = ALTO + 9, AIRE = 0.02;

/** Lo que se arma una vez y se repite (`gemela`). */
type Pieza = Cosa & { alDia?(): void };

interface Festeja {
  readonly quien: QuienFesteja;
  readonly podio: Podio;
  readonly de: Lugar & { readonly giro: number; readonly tam: number };
  /** No estaba en la escena del juego: aparece creciendo. */
  readonly nuevo: boolean;
  readonly premio: Pieza | null;
  /** Por dónde lo agarra con las dos manos. */
  readonly agarre: ReturnType<typeof agarreDe> | null;
  readonly obsequio: ObsequioDeFiesta | null;
  /** Lo de su historia, si lo tenía en la mano y llega un premio: lo deja a sus pies, de ese lado y a esa altura, y levanta el premio con las dos. */
  readonly alPiso: { readonly lado: number; readonly alto: number } | null;
  readonly tarima: Pieza | null;
}

export function crearFiesta(mesa: Mesa, vista: ConFiesta): FiestaDelMundo {
  const grupo = new Group(), sueltan = new Set<{ dispose(): void }>(), n = CUANTO[mesa.ajustes.nivel];
  const guardar = <T extends { dispose(): void }>(x: T): T => {
    sueltan.add(x);
    return x;
  };
  grupo.visible = false;
  mesa.escena.add(grupo);
  let gente: Gente | null = null, claves: Clave[] = [], preparada = false, calentar = 0;
  const premios = new Map<Dibujo, Pieza[]>();
  let haces: ReturnType<typeof crearHaces> | null = null, papeles: ReturnType<typeof crearPapeles> | null = null, sol: ReturnType<typeof crearSol> | null = null, focos: ReturnType<typeof crearFocos> | null = null, pisadas: ReturnType<typeof crearPisadas> | null = null, gradas: ReturnType<typeof crearGradas> | null = null;
  const tarimas: Pieza[] = [];

  let mundo: MundoDeFiesta | null = null, quienes: Gente | null = null, festejan: Festeja[] = [], juegoEs = "", pendiente: readonly QuienFesteja[] | null = null;
  /** A quiénes ya no dibuja el juego. */
  const sacados = new Set<number>();
  /** Cuánto lugar tiene cada quien en el podio. */
  let separa: number = SEPARA;
  let primera: Pose3D | null = null;
  let tau = 0, en: Encuadre | null = null, desdeLaFiesta = false, viejos: Object3D[] = [];
  let pantalla: EnPantalla[] = [];
  /** Hasta dónde llega el gorro de cada quien que ganó en este cuadro. */
  let cabezas: Vector3[] = [];
  const m = new Matrix4(), v = new Vector3(), luces: { luz: Light; era: number }[] = [];

  /** Un premio para alguien: el que ya está armado si nadie lo tiene, u otro igual. */
  const unPremio = (cual: Dibujo, usados: Set<Cosa>): Pieza => {
    const hay = premios.get(cual) ?? [];
    let suyo = hay.find((c) => !usados.has(c));
    if (!suyo) {
      // Los iguales comparten su forma: se moldea una sola vez.
      suyo = guardar(hay[0] ? gemela(hay[0]) : crearPremio(cual, BRILLA));
      premios.set(cual, [...hay, suyo]);
      agarreDe(suyo);
      grupo.add(suyo.malla);
    }
    usados.add(suyo);
    return suyo;
  };
  const unaTarima = (i: number): Pieza => {
    // La primera es la grande, para quien gana solo. Las demás, del podio de varios.
    const hay = tarimas[i];
    if (hay) return hay;
    const nueva = guardar(i > 1 ? gemela(unaTarima(1)) : crearTarima(i ? 20.5 : 31, i ? 20 : 11));
    tarimas[i] = nueva;
    grupo.add(nueva.malla);
    return nueva;
  };

  const preparar: FiestaDelMundo["preparar"] = (todos, cuales) => {
    if (preparada) return;
    preparada = true;
    haces = guardar(crearHaces(n.haces));
    sol = guardar(crearSol(118));
    focos = guardar(crearFocos());
    pisadas = guardar(crearPisadas(n.gente + TOPE_DE_PODIO));
    gradas = guardar(crearGradas(40));
    grupo.add(gradas.malla, haces.grupo, sol.malla, focos.malla, pisadas.malla);
    // Todo lo del podio, uno por cada premio de este show: cuántos son se sabe desde antes, y no dice de quién es cada uno.
    const usados = new Set<Cosa>();
    for (const cual of cuales.slice(0, TOPE_DE_PODIO)) unPremio(cual, usados);
    for (let i = 0; i <= (cuales.length > 1 ? Math.min(cuales.length, TOPE_DE_PODIO) : 0); i++) unaTarima(i);
    const suyas = todos.filter((c): c is Clave => c !== null);
    claves = suyas.length <= n.gente ? suyas : Array.from({ length: n.gente }, (_, i) => suyas[Math.floor((i * suyas.length) / n.gente)] as Clave);
    if (!vista.conSuGente && claves.length) {
      gente = guardar(crearGente(claves, { distancia: mesa.ajustes.nivel === "alta" || (mesa.ajustes.nivel === "media" && claves.length <= 40) ? "lejos" : "muylejos" }));
      grupo.add(gente.malla);
    }
    // Se dibuja una vez donde nadie lo ve: los sombreadores y las mallas ya están en la placa cuando llega el golpe.
    calentar = 1;
  };

  /** De un lugar del mundo a uno de la tarima. */
  const alPie = (x: number, y: number, z: number): Vector3 => v.set(x, y, z).applyMatrix4(m.copy(grupo.matrixWorld).invert());

  const acomodar = (ganan: readonly QuienFesteja[]): void => {
    if (!mundo) return;
    const { lugar, sinTarima } = mundo, van = ganan.slice(0, TOPE_DE_PODIO), esc = lugar.alto / ALTO, usados = new Set<Cosa>();
    quienes?.destruir();
    if (quienes) sueltan.delete(quienes);
    quienes = guardar(crearGente(van.map((g) => g.clave ?? HUECO), { distancia: mesa.ajustes.nivel === "baja" || van.length > (desdeLaFiesta ? 8 : DE_CERCA) ? "lejos" : "cerca" }));
    grupo.add(quienes.malla);
    for (const c of [...tarimas, ...[...premios.values()].flat()]) c.malla.visible = false;
    for (const f of festejan) if (f.obsequio) f.obsequio.cosa.visible = false;
    const retrato = !!en && en.H > en.W * 1.05, podios = podiosDe(van.length, retrato ? 4 : 8, (separa = separaDe(van.length, retrato)), sinTarima);
    festejan = van.map((quien, i): Festeja => {
      const podio = podios[i] as Podio, suyo = desdeLaFiesta || quien.persona < 0 ? null : (mundo?.gente?.donde(quien.persona) ?? null), cual = quien.persona < 0 ? 500 + i : quien.persona, lado = hash(cual, 77) < 0.5 ? -1 : 1;
      let de: Festeja["de"];
      if (suyo) {
        const p = alPie(suyo.x, suyo.y, suyo.z);
        de = { x: p.x, y: p.y, z: p.z, giro: suyo.giro - lugar.giro, tam: suyo.alto / ALTO / esc };
      } else if (desdeLaFiesta) de = { ...podio, giro: 0, tam: 1 };
      else de = { x: lado * (72 + 16 * hash(cual, 78)), y: 0, z: 30 + 10 * hash(cual, 79), giro: -lado * 0.5, tam: 1 };
      // Desde acá lo dibuja la fiesta, y nadie está dos veces: tampoco los de los premios de antes, que miraban con la gente.
      if (quien.persona >= 0 && !sacados.has(quien.persona)) {
        sacados.add(quien.persona);
        mundo?.gente?.sacar(quien.persona);
      }
      const premio = quien.premio ? unPremio(quien.premio, usados) : null, tarima = sinTarima && van.length === 1 ? null : unaTarima(van.length === 1 ? 0 : i + 1), obsequio = mundo?.obsequio?.(i) ?? null;
      if (tarima) {
        tarima.malla.visible = true;
        tarima.malla.position.set(podio.x, podio.y - (van.length === 1 ? 11 : 20), podio.z);
      }
      const alPiso = premio && obsequio?.donde === "habil" ? { lado: elegirMuneco(quien.clave ?? HUECO).lado === "derecha" ? -1 : 1, alto: -new Box3().setFromObject(obsequio.cosa).min.y } : null;
      if (obsequio) {
        if (alPiso) quienes?.malla.add(obsequio.cosa);
        else quienes?.sostener(i, obsequio.cosa, obsequio.donde);
        obsequio.cosa.visible = false;
      }
      const agarre = premio ? agarreDe(premio) : null;
      if (agarre) {
        // Las manos se abren a su medida. El premio lo mueve la fiesta, que lo hace caer.
        const entreLasManos = new Object3D();
        entreLasManos.userData.abraza = { medio: agarre.medio - APRIETA, baja: agarre.baja + DESPEGA } satisfies Abrazo;
        quienes?.sostener(i, entreLasManos);
      }
      return { quien, podio, de, nuevo: !suyo && !desdeLaFiesta, premio, agarre, obsequio, alPiso, tarima };
    });
    tribuna = null;
    focos?.poner(festejan.flatMap((f) => (f.tarima ? [{ ...f.podio, radio: van.length === 1 ? 31 : 20.5 }] : [])));
  };

  /** El podio con el premio arriba: lo que la cámara muestra entero aunque no haya nadie más. */
  const delPodio = (): { alto: number; ancho: number } => {
    const medio = Math.max(...festejan.map((f) => Math.abs(f.podio.x)));
    return { alto: Math.max(...festejan.map((f) => f.podio.y)) + BAJO + ALTO + 13 + (festejan.some((f) => f.premio) ? LADO_DEL_PREMIO : 6), ancho: festejan.length === 1 ? 74 : 2 * medio + separa + 8 };
  };
  /** Dónde se para cada quien en esta pantalla. Se vuelve a pensar solo si cambió la pantalla o el podio. */
  let tribuna: Tribuna | null = null, para = "", quedan: number[] = [];
  const ultimas: number[] = [];
  const laTribuna = (e: Encuadre): Tribuna => {
    const { W, H, libre } = e, clave = [W, H, libre.w, libre.h].map(Math.round).join();
    if (tribuna && para === clave) return tribuna;
    const ganaron = new Set(festejan.map((f) => f.quien.clave)), esc = mundo ? mundo.lugar.alto / ALTO : 1, { alto, ancho } = delPodio(), ventana = H / (libre.h * 0.97);
    quedan = gente ? claves.map((_, i) => i).filter((i) => !ganaron.has(claves[i] ?? null)) : [];
    tribuna = tribunaDe(quedan.length, {
      base: alto, minimo: ancho, ventana, aspecto: (ventana * libre.w * 0.97) / H, tope: mundo?.ancho ? mundo.ancho / esc : Infinity,
      elevacion: mundo?.elevacion ?? DE_FIESTA.elevacion, podio: festejan.map((f) => f.podio), conPremio: festejan.some((f) => f.premio),
    });
    para = clave;
    ultimas.length = 0;
    gradas?.poner(tribuna.gradas);
    for (let i = 0; i < (gente?.cuantos ?? 0); i++) gente?.poner(i, 0, 0, 0, 0, 0);
    return tribuna;
  };

  const ponerLaGente = (e: Encuadre): number => {
    const { lugares } = laTribuna(e), sube = desdeLaFiesta ? 1 : subenLasGradas(tau);
    if (gradas) gradas.malla.scale.y = Math.max(0.001, sube);
    if (!gente) return 0;
    lugares.forEach((l, j) => {
      const i = quedan[j];
      if (i === undefined || !gente) return;
      // Cada quien cambia de postura en su momento, y en un aparato justo, menos veces: la hora de cada uno va de a saltos chicos.
      const suya = tau < 1.4 ? tau : Math.floor(tau * n.porSegundo + hash(i, 87)) / n.porSegundo;
      if (ultimas[i] === suya) return;
      ultimas[i] = suya;
      const llega = desdeLaFiesta || l.fila ? { x: l.x, z: l.z, giro: l.giro, corre: 0 } : llegada(i, l, suya), g = gestoDe(i, suya - 1), tam = desdeLaFiesta ? 1 : aparece(suya, i), y = l.y * sube;
      gente.poner(i, llega.x, y, llega.z, llega.giro, l.talla * tam);
      if (llega.corre > 0.5) posar(gente, "corre", suya, i);
      else posar(gente, g.pose, suya, i, { desde: g.desde, k: g.k });
      pisadas?.poner(j, llega.x, y, llega.z, 13 * l.talla * tam);
    });
    gente.fin();
    return lugares.length;
  };

  const ponerAQuienGana = (sombras: number): void => {
    if (!quienes) return;
    const alta = festejan.length === 1 ? 11 : 20, falta = (alta + 3) * (1 - (desdeLaFiesta ? 1 : subeLaTarima(tau)));
    for (const f of festejan) if (f.tarima) f.tarima.malla.position.y = f.podio.y - alta - falta;
    if (focos) focos.malla.position.y = -falta;
    cabezas = [];
    festejan.forEach((f, i) => {
      const tarde = desdeLaFiesta ? 0 : Math.min(i, 6) * 0.12, t = desdeLaFiesta ? tau + PASOS.baila + 0.2 : tau, p = pasoDeQuienGana(t, f.de, f.podio, tarde), k = suave(Math.max(0, Math.min(1, t / PASOS.cae))), tam = (f.de.tam + (1 - f.de.tam) * k) * (f.nuevo ? llegaQuienGana(t) : 1);
      quienes?.poner(i, p.x, p.y, p.z, p.giro, tam);
      cabezas[i] = new Vector3(p.x, p.y + GORRO * tam, p.z);
      if (quienes) posar(quienes, p.pose, t, i, { ...(p.desde ? { desde: p.desde } : {}), ...(p.k === undefined ? {} : { k: p.k }), ...(p.avance === undefined ? {} : { avance: p.avance }) });
      quienes?.ganar(i, p.oro);
      if (f.obsequio) f.obsequio.cosa.visible = f.obsequio.yaLoTiene === true || t - tarde >= PASOS.cae;
      if (f.alPiso && f.obsequio) {
        const { cosa } = f.obsequio, { lado, alto: alza } = f.alPiso, solo = festejan.length === 1, k = dejaLoSuyo(t - tarde), s = suave(k);
        quienes!.agarre(i, "habil", m).decompose(cosa.position, cosa.quaternion, v);
        cosa.position.lerp(v.set(f.podio.x + lado * (solo ? 17 : 12.5), f.podio.y + alza, f.podio.z + (solo ? 11 : 9)), s);
        cosa.position.y += 26 * k * (1 - k);
        cosa.quaternion.slerp(DERECHO, s);
      }
      pisadas?.poner(sombras + i, p.x, t - tarde > PASOS.cae ? f.podio.y : f.de.y, p.z, 14);
      if (!f.premio) return;
      const malla = f.premio.malla, manos = v.setFromMatrixPosition(quienes!.agarre(i, "manos", m));
      malla.visible = t - tarde > PASOS.oro - 0.24;
      // En el aire gira; en las manos se hamaca con quien lo levanta.
      const alto = Math.max(0, p.premio), caer = 190 * alto * alto + 190 * 0.25 * alto, alza = p.pose === "gana" ? 1 : p.desde === "gana" ? 1 - (p.k ?? 1) : 0, arriba = f.agarre ? -alza * (1.6 + f.agarre.baja) : 1.5 * alza;
      const x = manos.x, y = manos.y, z = manos.z;
      const medio = f.agarre ? f.agarre.centro * alza : 0, fondo = f.agarre ? f.agarre.fondo * alza : 0;
      malla.position.set(x - medio * Math.cos(p.giro) - fondo * Math.sin(p.giro), y + 1.6 + arriba + caer, z + (f.agarre ? 1 - alza : 1) + medio * Math.sin(p.giro) - fondo * Math.cos(p.giro));
      malla.rotation.set(0, p.giro + p.vuelta + (p.premio > 0 ? 0 : (f.agarre ? 0.06 : 0.2) * Math.sin(t * 2.3 + i)), (p.premio > 0 ? 0.5 * alto : (f.agarre ? 0.03 : 0.07) * Math.sin(t * 3 + 1 + i)));
      const golpe = Math.max(0, 1 - Math.abs(t - tarde - PASOS.ataja) / 0.16);
      malla.scale.set(1 + 0.16 * golpe, 1 - 0.2 * golpe, 1 + 0.16 * golpe);
    });
    quienes.fin();
    pisadas?.fin(sombras + festejan.length);
  };

  /** Dónde cae cada podio en la pantalla. `lugar`, de la tarima al mundo de esa cámara. */
  const proyectar = (cam: PerspectiveCamera, lugar: Matrix4): EnPantalla[] => {
    const { W, H } = en ?? { W: 1, H: 1 }, cae = (x: number, p: Podio): Vector3 => v.set(x, p.y, p.z).applyMatrix4(lugar).project(cam);
    return festejan.map(({ podio: p }) => {
      const x = ((cae(p.x, p).x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
      return { x, y, ancho: Math.abs(((cae(p.x + separa / 2, p).x + 1) / 2) * W - x) * 2 };
    });
  };
  const camaraDe = (t: number, e: Encuadre): ReturnType<typeof tomaDe> =>
    // En un podio de varios la cámara casi no gira: cada nombre se queda al pie del suyo.
    tomaDe(t, e, laTribuna(e), { elevacion: mundo?.elevacion ?? DE_FIESTA.elevacion, vuelta: Math.min(mundo?.vuelta ?? DE_FIESTA.vuelta, festejan.length > 1 ? 0.07 : Infinity) });

  return {
    preparar,
    empezar(ganan, juego) {
      if (!preparada) preparar([], ganan.flatMap((g) => (g.premio ? [g.premio] : [])));
      calentar = 0;
      juegoEs = juego;
      pendiente = ganan;
      desdeLaFiesta = false;
    },
    reunir(ganan) {
      pendiente = ganan;
      desdeLaFiesta = true;
    },
    hora(t, e) {
      tau = t;
      en = e;
    },
    cuadro(pose) {
      primera ??= { ...pose, mira: [...pose.mira], pos: [...pose.pos] };
      if (calentar) {
        calentar--;
        grupo.visible = true;
        grupo.position.set(0, -5000, 0);
        return () => void (grupo.visible = false);
      }
      if (pendiente && en) sinAzarDeTres(() => {
        const ganan = pendiente as readonly QuienFesteja[];
        if (!mundo) {
          mundo = vista.fiesta?.({ ganadores: ganan.map((g) => g.persona), retrato: !!en && en.H > en.W * 1.05 }) ?? lugarPorDefecto(juegoEs, juegoEs === "race" ? pose : (primera ?? pose));
          const { x, y, z, giro, alto } = mundo.lugar;
          grupo.position.set(x, y, z);
          grupo.rotation.y = giro;
          grupo.scale.setScalar(alto / ALTO);
          grupo.updateMatrixWorld(true);
          grupo.visible = true;
          // La gente de antes, la que era toda igual, no está en la fiesta de nadie.
          mesa.escena.traverse((o) => void (o.name === PERSONA_DE_ANTES && viejos.push(o)));
          mesa.escena.traverse((o) => void ((o instanceof HemisphereLight || o instanceof DirectionalLight) && luces.push({ luz: o, era: 0 })));
        }
        if (mundo.cae === "mistura" && !papeles) {
          papeles = guardar(crearPapeles(n.papeles));
          grupo.add(papeles.malla);
        }
        acomodar(ganan);
        // La luz de atrás va sobre el mundo, y quienes festejan, sobre ella.
        grupo.traverse((o) => void (o.renderOrder || (o.renderOrder = ADELANTE)));
        pendiente = null;
      });
      if (!mundo || !en) return null;
      for (const o of viejos) o.visible = false;
      for (const c of [...tarimas, ...[...premios.values()].flat()]) c.alDia?.();
      mundo.pintar?.(tau);
      const { lugar } = mundo, t = desdeLaFiesta ? tau + 3 : tau;
      const toma = camaraDe(t, en);
      ponerAQuienGana(ponerLaGente(en));
      const entra = suave(Math.min(1, Math.max(0, (t - 0.1) / 0.9)));
      haces?.pintar(t, entra);
      papeles?.pintar(t, Math.min(560, laTribuna(en).ancho * 1.25));
      if (typeof mundo.cae === "function") mundo.cae(tau);
      const primero = festejan[0];
      if (primero) sol?.malla.position.set(primero.podio.x, primero.podio.y + 44, primero.podio.z - 26);
      sol?.pintar(t, entra * (festejan.length > 1 ? 0.4 : 0.55));
      focos?.pintar(t, entra);
      // La cámara viaja desde donde la tenía el juego, sin ningún corte.
      const k = viaje(t), a = (p: Lugar): readonly [number, number, number] => {
        v.set(p.x, p.y, p.z).applyMatrix4(grupo.matrixWorld);
        return [v.x, v.y, v.z];
      }, mezcla = (x: readonly [number, number, number], y: readonly [number, number, number]): [number, number, number] => [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
      const suya: Pose3D = { pos: mezcla(pose.pos, a(toma.pos)), mira: mezcla(pose.mira, a(toma.mira)), fov: pose.fov + (toma.fov - pose.fov) * k, giro: pose.giro * (1 - k) }, cam = mesa.camara;
      // Un juego puede tener el lente corrido o cerrado sobre una parte: de ahí sale, y al terminar el cuadro queda como estaba.
      const suLente = cam.view?.enabled ? { ...cam.view } : null, f = suLente ? en.W / Math.max(1, suLente.width) : 1, d = (de: number, a: number): number => de + (a - de) * k;
      aplicarPose(cam, suya, en.W / Math.max(1, en.H));
      const lente = [d((suLente?.fullWidth ?? en.W) * f, en.W), d((suLente?.fullHeight ?? en.H) * f, en.H), d((suLente?.offsetX ?? 0) * f, -toma.corre[0])] as const, baja = d((suLente?.offsetY ?? 0) * f, -toma.corre[1]);
      cam.setViewOffset(...lente, baja, en.W, en.H);
      // Quien salta al podio, o baja de un árbol, no se va de la pantalla: la imagen baja lo que haga falta para que se le vea la cabeza.
      const seVa = Math.max(0, ...cabezas.map((c) => en!.H * AIRE - ((1 - v.copy(c).applyMatrix4(grupo.matrixWorld).project(cam).y) / 2) * en!.H)) * alcanza(t);
      if (seVa > 0) cam.setViewOffset(...lente, baja - seVa, en.W, en.H);
      // Con mucha gente la cámara mira de más lejos que en el juego, y la niebla de ese mundo apagaba a todos. Empieza detrás de ellos.
      const niebla = mesa.escena.fog instanceof Fog ? mesa.escena.fog : null, era = niebla && { cerca: niebla.near, lejos: niebla.far };
      if (niebla) {
        const corre = Math.max(0, cam.position.distanceTo(grupo.position) + 140 * grupo.scale.x - niebla.near) * k;
        niebla.near += corre;
        niebla.far += corre;
      }
      const fuerza = luzDe(t);
      for (const l of luces) {
        l.era = l.luz.intensity;
        l.luz.intensity *= fuerza;
        // La sombra cae donde está la fiesta.
        if (l.luz instanceof DirectionalLight && l.luz.castShadow) {
          v.copy(l.luz.position).sub(l.luz.target.position);
          l.luz.target.position.set(lugar.x, lugar.y, lugar.z);
          l.luz.position.copy(l.luz.target.position).add(v);
          l.luz.target.updateMatrixWorld();
        }
      }
      cam.updateMatrixWorld();
      pantalla = proyectar(cam, grupo.matrixWorld);
      return () => {
        for (const l of luces) l.luz.intensity = l.era;
        if (niebla && era) {
          niebla.near = era.cerca;
          niebla.far = era.lejos;
        }
        if (suLente) cam.setViewOffset(suLente.fullWidth, suLente.fullHeight, suLente.offsetX, suLente.offsetY, suLente.width, suLente.height);
        else cam.clearViewOffset();
      };
    },
    medida: () => (mundo && en ? { w: en.W, h: en.H } : null),
    tranquila: () => mundo !== null && tau > 4.8,
    podios(alLlegar = false) {
      if (!alLlegar || !en || !mundo) return [...pantalla];
      const { fov, pos, mira, corre } = camaraDe(1.2, en), cam = new PerspectiveCamera();
      aplicarPose(cam, { fov, pos: [pos.x, pos.y, pos.z], mira: [mira.x, mira.y, mira.z], giro: 0 }, en.W / Math.max(1, en.H));
      cam.setViewOffset(en.W, en.H, -corre[0], -corre[1], en.W, en.H);
      return proyectar(cam, new Matrix4());
    },
    soltar() {
      mundo = en = pendiente = null;
      calentar = 0;
      grupo.removeFromParent();
      for (const x of sueltan) x.dispose();
      sueltan.clear();
      if (mesa.camara.view) mesa.camara.clearViewOffset();
    },
  };
}
