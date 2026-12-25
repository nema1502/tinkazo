import { BoxGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type Texture } from "three";
import type { Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { EN_PENUMBRA } from "../pixi/salida";
import { ALTO, crearGente, moldear, posar, type Distancia, type Gente, type Pose } from "./gente/gente";
import { hash } from "./ids";
import type { Nivel3D } from "./calidad";
import type { Motor3D } from "./motor";
import { alCostadoDeQuienGano, quienVaDonde, TABLAS, tablasPara, type Lugar, type Lugares } from "./sapo-3d-lugares";
import type { Tema } from "./sapo-3d-luz";
import { texturaBlanda } from "./sapo-3d-texturas";

/**
 * La gente del sapo: una persona por ranita, con su muñeco de vinilo, el mismo que tiene en la lista. Están todas, desde el primer cuadro
 * y hasta el final (`sapo-3d-lugares.ts` dice dónde), y ninguna se va: la que ya cantó en la mesa sigue cantando desde las gradas.
 *
 * Todas hacen lo mismo cuando pasa algo: alientan con el coro, siguen la argolla con la cabeza y, cuando cae la última, saltan bajo la
 * lluvia. Nada de lo que hacen depende de quién gana.
 */

/** Hasta cuántas se ven todas, en cualquier aparato: el juego se ofrece hasta cuarenta. */
export const TODAS = 60;
/** Con más, cuántas se ven según la calidad. En un aparato justo cada muñeco y cada ranita se pagan: ahí van menos. */
export const TOPE_GENTE: Record<Nivel3D, number> = { alta: 120, media: 120, baja: 48, minima: 36 };

/** Quiénes se ven, por su lugar en la lista: todas. Si no entran, las de la mesa siempre, y las demás repartidas parejo. */
export function quienesMiran(n: number, mesa: readonly number[], tope: number): number[] {
  if (n <= Math.max(TODAS, tope)) return Array.from({ length: Math.max(0, n) }, (_, i) => i);
  const suyas = new Set(mesa), resto = Array.from({ length: n }, (_, i) => i).filter((i) => !suyas.has(i)), k = tope - suyas.size;
  return [...suyas, ...Array.from({ length: k }, (_, i) => resto[Math.floor(((i + 0.5) * resto.length) / k)] as number)].sort((x, y) => x - y);
}

/** Lo que tarda en saltar a su lugar cuando ya se sabe quiénes van a la mesa. */
const TARDA = 0.75;

export interface PersonaDelSapo {
  /** Dónde pisa, en unidades de la mesa: `x` a lo ancho y `z` desde la pared del fondo. */
  x: number;
  z: number;
  /** Cuánto mide de alto, en las mismas unidades. */
  alto: number;
  /** Hacia dónde mira, en radianes: 0 es de frente a la sala y positivo, a la derecha de la pantalla. */
  mira: number;
  hace: "mira" | "alienta" | "corre" | "festeja" | "asusta";
  /** La pose de antes y cuánto falta para la de ahora, de 0 a 1. */
  antes: PersonaDelSapo["hace"];
  va: number;
  /** Cuánto se despegó del piso. */
  salta: number;
  /** El alto de la grada en la que está parada. */
  banca: number;
}

/** Desde cuándo se asusta alguien por su ranita, cuándo la ve en el agua y hasta cuándo la festeja, contra la hora en que salta. */
const LE_TOCA = 0.7, CAE_AL_AGUA = 0.7, TERMINA = 1.9;

const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

export interface MomentoDeLaGente {
  t: number;
  golpes: readonly { t: number }[];
  /** Desde cuándo cantan las ranitas, o -1 si ahora no cantan. */
  canta: number;
  /** La hora en que cayó la última argolla, o -1. */
  adentro: number;
  /** Cuándo vuelan a la mesa las doce que siguen: ahí cada persona salta a su lugar. */
  vuelan: number;
  /** Cuándo cae la última argolla. Quien salta después festeja con todos: antes de que caiga, nadie pone cara de perder. */
  ultima?: number | undefined;
  /** Los segundos desde el golpe, o -1. */
  golpe?: number;
}

/** Cuánto tarda en correrse al costado de quien ganó, desde el golpe: llega antes que la cámara. */
const SE_CORRE = { desde: 0.06, dura: 0.8 } as const;

/** Lo que sube quien pasa por arriba de la mesa, con las ranitas coronadas encima. */
export const SALTA_LA_MESA = 1.9;

/** La misma persona, ya con el golpe: de un salto por arriba de la mesa va a `a`, donde quien ganó no la tapa. */
export function correrAlCostado(p: PersonaDelSapo, i: number, a: Lugar, golpe: number): PersonaDelSapo {
  const u = (golpe - SE_CORRE.desde - 0.1 * hash(i, 404)) / SE_CORRE.dura;
  if (u <= 0) return p;
  const q = suave(u), mezcla = (r: number, s: number): number => r + (s - r) * q, mira = a.x > 0 ? -0.22 : a.x < 0 ? 0.22 : 0;
  const va = { ...p, x: mezcla(p.x, a.x), z: mezcla(p.z, a.z), banca: mezcla(p.banca, a.banca), mira: mezcla(p.mira, mira) };
  return u < 1 ? { ...va, salta: SALTA_LA_MESA * 4 * u * (1 - u), hace: "corre", antes: p.hace, va: suave(u / 0.15) } : { ...va, hace: "festeja", antes: "corre", va: suave((u - 1) / 0.3) };
}

/** La persona `i`, que va de `de` a `a`. `tam` es su tamaño contra el de siempre y `sale`, cuándo saltó su ranita a la fuente (o nunca). */
export function personaDelSapo(i: number, { de, a, tam }: { de: Lugar; a: Lugar; tam: number }, m: MomentoDeLaGente, sale = Infinity, casi: readonly number[] = []): PersonaDelSapo {
  // Hasta que cae la argolla, a la que salta y a la que casi le pasa lo mismo.
  const seVa = m.t < sale + TERMINA && m.t > sale - LE_TOCA && sale > m.vuelan && sale < (m.ultima ?? Infinity), toca = seVa ? sale : (casi.find((c) => m.t > c - LE_TOCA && m.t < c + TERMINA) ?? Infinity);
  const suyo = 0.12 * hash(i, 402), en = (l: Lugar): Pick<PersonaDelSapo, "x" | "z" | "banca" | "mira"> => ({ x: l.x, z: l.z, banca: l.banca, mira: Math.max(-0.34, Math.min(0.34, -0.2 * l.x)) });
  const p: PersonaDelSapo = { ...en(m.t < m.vuelan ? de : a), alto: (1.6 + 0.05 * hash(i, 401)) * tam, hace: "mira", antes: "mira", va: 1, salta: 0 };
  if (de !== a && m.t >= m.vuelan) {
    const x = m.t - m.vuelan - 0.3 * hash(i, 403), u = Math.max(0, x / TARDA), lejos = Math.hypot(a.x - de.x, a.z - de.z);
    if (u < 1) {
      // De un salto y por arriba de todas, como su ranita: así nadie atraviesa a nadie.
      const q = suave(u), b = en(de), c = en(a), mezcla = (r: number, s: number): number => r + (s - r) * q;
      return { ...p, x: mezcla(b.x, c.x), z: mezcla(b.z, c.z), banca: mezcla(b.banca, c.banca), mira: mezcla(b.mira, c.mira) + 0.5 * Math.sign(a.x - de.x) * Math.sin(Math.PI * q), salta: Math.min(1.7, 0.7 + 0.3 * lejos) * 4 * u * (1 - u), hace: "corre", va: suave(x / 0.12) };
    }
    if (u < 1.3) Object.assign(p, { antes: "corre", va: suave((u - 1) / 0.3) });
  }
  if (m.adentro >= 0 && m.t >= m.adentro + suyo) return { ...p, hace: "festeja", va: suave((m.t - m.adentro - suyo) / 0.25) };
  for (const g of [...m.golpes.map((x) => ({ t: x.t, alto: 0.055 })), { t: sale, alto: 0.2 }]) {
    // Con un golpe en la madera saltan todas igual, y con su ranita, cada una.
    const u = (m.t - g.t - suyo) / 0.42;
    if (u >= 0 && u < 1) p.salta = Math.max(p.salta, g.alto * tam * Math.sin(Math.PI * u));
  }
  // Le toca a la suya: se agarra la cara. Cuando ya cayó al agua, la mira desde su lugar. Si se salvó, festeja apenas la argolla se va.
  const x = m.t - toca;
  if (x > -LE_TOCA && x < TERMINA) return x < (seVa ? CAE_AL_AGUA : 0) ? { ...p, hace: "asusta", va: suave((x + LE_TOCA) / 0.2) } : { ...p, hace: seVa ? "mira" : "alienta", antes: "asusta", va: suave((x - (seVa ? CAE_AL_AGUA : 0)) / 0.25) };
  if (m.canta >= 0) return { ...p, hace: "alienta", va: suave((m.t - m.canta - suyo) / 0.35) };
  return p;
}

/** Cuánto queda en penumbra alguien: desde que su ranita está en el agua, ya no juega. Cuando cae la última argolla se vuelven a ver todas, para la fiesta. */
export const penumbraDelSapo = (sale: number, m: Pick<MomentoDeLaGente, "t" | "adentro">): number =>
  EN_PENUMBRA * suave((m.t - sale - CAE_AL_AGUA) / 0.45) * (m.adentro >= 0 ? 1 - suave((m.t - m.adentro) / 0.4) : 1);

const POSE: Record<PersonaDelSapo["hace"], Pose> = { asusta: "lamenta", mira: "quieto", alienta: "alienta", corre: "corre", festeja: "festeja" };

/** Quiénes son: la lista entera, de quién es cada agujero de la mesa, y cuándo saltó a la fuente cada ranita que se fue. */
export interface ListaDelPatio {
  nombres: readonly string[];
  mesa: readonly number[];
  saltan: readonly { quien: number; sale: number }[];
  /** A quiénes casi les queda una argolla, y cuándo baila en su borde. */
  casi?: readonly { quien: number; at: number }[];
}

/** Con cuánto detalle van `k` personas en cada calidad. Con más gente, muñecos más simples: nadie se queda afuera por el aparato. */
export const distanciaDe = (nivel: Nivel3D, k: number): Distancia => (nivel === "alta" && k <= 18 ? "cerca" : (nivel === "alta" || nivel === "media") && k <= 60 ? "lejos" : "muylejos");
/** Los más simples que ese, a los que puede bajar en medio del show. Están desde el principio: bajar no arma nada, justo cuando el aparato no da más. */
const MAS_SIMPLES: Readonly<Record<Distancia, readonly Distancia[]>> = { cerca: ["lejos", "muylejos"], lejos: ["muylejos"], muylejos: [] };

/** A quiénes se dibuja, por su lugar en la lista. */
const aLaVista = ({ nombres, mesa }: Pick<ListaDelPatio, "nombres" | "mesa">, nivel: Nivel3D, claves: readonly (Clave | null)[]): number[] => quienesMiran(nombres.length, mesa, TOPE_GENTE[nivel]).filter((i) => claves[i] !== null);

/** Moldea de a una pieza a la gente que se va a ver: es casi todo lo que cuesta `armarPublico`. Hace falta `guardarMoldes`. */
export function* moldearPublico(lista: Pick<ListaDelPatio, "nombres" | "mesa">, nivel: Nivel3D): Generator<void> {
  const claves = clavesDeLasLineas(lista.nombres), suyas = aLaVista(lista, nivel, claves).map((i) => claves[i] as Clave), d = distanciaDe(nivel, suyas.length);
  yield;
  for (const x of [d, ...MAS_SIMPLES[d]]) yield* moldear(suyas, x);
}

export interface Publico {
  grupo: Group;
  /** Dónde está ahora la persona `i` de la lista, en las medidas del patio, o null si no se dibuja. */
  donde(persona: number): PersonaDelSapo | null;
  /** La calidad bajó en medio del show: desde acá van con los muñecos de esa calidad y, si son muchas, cambian de postura por turnos. */
  aligerar(nivel: Nivel3D): void;
  /** Deja de dibujarla. */
  sacar(persona: number): void;
  /** Dónde queda cada una cuando ya está cada cual en su lugar, y cuánto mide contra la de siempre: lo que la cámara del final tiene que mostrar. */
  lugares(): Lugares;
  /** `parado` y `medio` son de la pantalla: con otra, cada una va a otro lugar. */
  cuadro(m: MomentoDeLaGente, pantalla: { parado: boolean; medio: number }, mira: readonly [number, number, number], luz: number): void;
}

/** Las dos únicas luces de la escena, y son para la gente: todo lo demás lleva la suya pintada y no las mira. */
export function lucesDeLaGente(tema: Tema): { cielo: HemisphereLight; foco: DirectionalLight } {
  const noche = tema === "oscuro", cielo = new HemisphereLight(noche ? 0xffd9b0 : 0xffffff, noche ? 0x7a4a5e : 0xd9b48c, noche ? 2.1 : 2.3), foco = new DirectionalLight(noche ? 0xffc98a : 0xfff2d8, noche ? 2.3 : 2.4);
  foco.position.set(noche ? 0.4 : -2, noche ? 3 : 4, 3.4);
  return { cielo, foco };
}

/** Los muñecos de todas las personas de la lista, con la misma figura que cada una tiene en todos lados. */
export function armarPublico(motor: Motor3D, { nombres, mesa, saltan, casi = [] }: Pick<ListaDelPatio, "nombres" | "mesa" | "saltan" | "casi">, tema: Tema, piso: number, veta: Texture | null = null, { cielo, foco } = lucesDeLaGente(tema)): Publico {
  const nivel = motor.ajustes.nivel, enLoJusto = nivel === "baja" || nivel === "minima", claves = clavesDeLasLineas(nombres), grupo = new Group(), noche = tema === "oscuro";
  const cuales = aLaVista({ nombres, mesa }, nivel, claves), k = cuales.length;
  const suLugar = mesa.map((persona) => cuales.indexOf(persona)).filter((i) => i >= 0), cuando = new Map(saltan.map((x) => [x.quien, x.sale])), casis = new Map(casi.map((x) => [x.quien, casi.filter((y) => y.quien === x.quien).map((y) => y.at)]));
  const distancia = distanciaDe(nivel, k), sala: Gente = motor.basura.add(crearGente(cuales.map((i) => claves[i] as Clave), { distancia, cambia: MAS_SIMPLES[distancia] }));
  sala.malla.castShadow = sala.malla.receiveShadow = false;
  // Adelante de la luz que la fiesta le pone atrás a quien ganó.
  sala.malla.renderOrder = 21;
  const base = [cielo.intensity, foco.intensity] as const;
  grupo.add(sala.malla);
  if (!cielo.parent) grupo.add(cielo, foco, foco.target);
  const blanda = texturaBlanda(motor.basura);
  const sombras = blanda ? new InstancedMesh(motor.basura.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), motor.basura.add(new MeshBasicMaterial({ color: noche ? 0x0c0716 : 0x3a2030, map: blanda, transparent: true, opacity: noche ? 0.75 : 0.5, depthWrite: false })), Math.max(1, k)) : null;
  if (sombras) {
    motor.basura.add({ dispose: () => sombras.dispose() });
    sombras.frustumCulled = false;
    sombras.renderOrder = 1;
    sombras.userData.fija = true;
    grupo.add(sombras);
  }
  // Las gradas de madera en las que se paran las filas de atrás: un cajón con su veta, más oscuro hacia el piso, y arriba el tablón, más
  // claro y un poco salido. La luz va en los vértices, como en todo el patio.
  const cajon = motor.basura.add(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), claros: number[] = [];
  for (let i = 0, P = cajon.getAttribute("position"), N = cajon.getAttribute("normal"); i < P.count; i++) {
    const c = N.getY(i) > 0.5 ? 1.12 : N.getZ(i) > 0.5 ? 0.5 + 0.42 * P.getY(i) : 0.45;
    claros.push(c, c, c);
  }
  cajon.setAttribute("color", new Float32BufferAttribute(claros, 3));
  const tablas = new InstancedMesh(cajon, motor.basura.add(new MeshBasicMaterial({ color: noche ? 0x7a4a2e : 0xc48a55, map: veta, vertexColors: true })), 2 * TABLAS), deAbajo = new Color(0xc9b6ac), delTablon = new Color(0xffffff), madera = (tablas.material as MeshBasicMaterial).color.clone();
  motor.basura.add({ dispose: () => tablas.dispose() });
  tablas.frustumCulled = false;
  tablas.userData.fija = true;
  grupo.add(tablas);
  /** Quienes no ganaron y a dónde se corren con la fiesta, si son pocas: por su lugar en `cuales`. */
  const alCostado = (parado: boolean): Map<number, Lugar> => {
    const quedan = cuales.flatMap((quien, i) => (afuera.has(quien) ? [] : [i])), van = afuera.size ? alCostadoDeQuienGano(quedan.map((i) => lugares.a[i] as Lugar), k - quedan.length, parado) : [];
    return new Map(quedan.flatMap((i, j) => (van[j] ? [[i, van[j] as Lugar] as const] : [])));
  };
  const m4 = new Matrix4(), ahora: PersonaDelSapo[] = [], afuera = new Set<number>();
  let lugares: Lugares = { tam: 1, de: [], a: [] }, clave = "", vez = 0;
  // En un aparato justo, con mucha gente, cada una cambia de postura cuadro por medio, por turnos. Su lugar y su salto, en todos.
  let deAMedias = enLoJusto && k > 24;
  const acomodar = (parado: boolean, medio: number): void => {
    // De a poco no: con cada ancho de pantalla cambia todo junto, una sola vez.
    const suya = `${parado} ${medio.toFixed(2)}`;
    if (suya === clave) return;
    clave = suya;
    lugares = quienVaDonde(k, suLugar, parado, medio);
    const van = tablasPara(lugares.de);
    tablas.count = 2 * van.length;
    van.forEach(({ x0, x1, z, banca }, i) => {
      const grueso = Math.min(0.06, banca / 2), medio = (x0 + x1) / 2;
      tablas.setMatrixAt(2 * i, m4.makeScale(x1 - x0 - 0.05, banca - grueso, 0.33).setPosition(medio, piso, z - 0.02));
      tablas.setMatrixAt(2 * i + 1, m4.makeScale(x1 - x0, grueso, 0.38).setPosition(medio, piso + banca - grueso, z - 0.02));
      tablas.setColorAt(2 * i, deAbajo);
      tablas.setColorAt(2 * i + 1, delTablon);
    });
    tablas.instanceMatrix.needsUpdate = true;
    if (tablas.instanceColor) tablas.instanceColor.needsUpdate = true;
  };
  return {
    grupo,
    donde: (persona) => (afuera.has(persona) ? null : (ahora[cuales.indexOf(persona)] ?? null)),
    aligerar(a) {
      deAMedias = k > 24;
      const suya = distanciaDe(a, k);
      if (MAS_SIMPLES[distancia].includes(suya)) for (let i = 0; i < k; i++) sala.acercar(i, suya);
    },
    sacar: (persona) => void afuera.add(persona),
    lugares: () => lugares,
    cuadro(m, { parado, medio }, mira, luz) {
      acomodar(parado, medio);
      cielo.intensity = base[0] * luz;
      foco.intensity = base[1] * luz;
      (tablas.material as MeshBasicMaterial).color.copy(madera).multiplyScalar(0.42 + 0.58 * luz);
      const pie = 0.42 * lugares.tam, turno = ahora.length < k ? -1 : (vez = 1 - vez), golpe = m.golpe ?? -1, corren = golpe >= 0 ? alCostado(parado) : null;
      for (let i = 0; i < k; i++) {
        const quien = cuales[i] as number, suya = personaDelSapo(i, { de: lugares.de[i] as Lugar, a: lugares.a[i] as Lugar, tam: lugares.tam }, m, cuando.get(quien), casis.get(quien)), costado = corren?.get(i), p = costado ? correrAlCostado(suya, i, costado, golpe) : suya;
        ahora[i] = p;
        sala.oscurecer(i, penumbraDelSapo(cuando.get(quien) ?? Infinity, m));
        if (afuera.has(quien)) {
          sala.poner(i, 0, -99, 0, 0, 0.001);
          sombras?.setMatrixAt(i, m4.makeScale(0, 0, 0));
          continue;
        }
        sala.poner(i, p.x, piso + p.banca + p.salta, p.z, p.mira, p.alto / ALTO);
        if (!deAMedias || turno < 0 || i % 2 === turno) posar(sala, POSE[p.hace], m.t, i, { desde: POSE[p.antes], k: p.va, mira, atento: p.hace === "corre" ? 0 : p.hace === "festeja" ? 0.4 : Math.abs(p.x) > 2 ? 0.5 : 0.9 });
        const chica = Math.max(0.3, 1 - 0.4 * p.salta);
        sombras?.setMatrixAt(i, m4.makeScale(pie * chica, 1, pie * 0.8 * chica).setPosition(p.x, piso + p.banca + 0.007, p.z + 0.03));
      }
      if (sombras) sombras.instanceMatrix.needsUpdate = true;
      sala.fin();
    },
  };
}
