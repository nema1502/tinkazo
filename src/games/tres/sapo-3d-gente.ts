import { BoxGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from "three";
import type { Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { ALTO, crearGente, posar, type Gente, type Pose } from "./gente/gente";
import { hash } from "./ids";
import type { Nivel3D } from "./calidad";
import type { Motor3D } from "./motor";
import { bajan, quienVaDonde, TABLAS, tablasPara, type Lugar, type Lugares } from "./sapo-3d-lugares";
import type { Tema } from "./sapo-3d-luz";
import { texturaBlanda } from "./sapo-3d-texturas";

/**
 * La gente del sapo: una persona por ranita, con su muñeco de vinilo, el mismo que tiene en la lista. Están todas, desde el primer cuadro
 * y hasta el final (`sapo-3d-lugares.ts` dice dónde), y ninguna se va: la que ya cantó en la mesa sigue cantando desde las gradas.
 *
 * Todas hacen lo mismo cuando pasa algo: alientan con el coro, siguen la argolla con la cabeza y, cuando cae la última, saltan bajo la
 * lluvia. Nada de lo que hacen depende de quién gana.
 */

/** Cuántas se ven como mucho, según la calidad. El juego se ofrece hasta cuarenta: hasta ahí, y bastante más, están todas en cualquier aparato. */
export const TOPE_GENTE: Record<Nivel3D, number> = { alta: 120, media: 120, baja: 90, minima: 60 };

/** Quiénes se ven, por su lugar en la lista: todas. Si no entran, las de la mesa siempre, y las demás repartidas parejo. */
export function quienesMiran(n: number, mesa: readonly number[], tope: number): number[] {
  if (n <= tope) return Array.from({ length: Math.max(0, n) }, (_, i) => i);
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
  hace: "mira" | "alienta" | "corre" | "festeja";
  /** La pose de antes y cuánto falta para la de ahora, de 0 a 1. */
  antes: PersonaDelSapo["hace"];
  va: number;
  /** Cuánto se despegó del piso. */
  salta: number;
  /** El alto de la grada en la que está parada. */
  banca: number;
}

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
}

/** La persona `i`, que va de `de` a `a`. `tam` es su tamaño contra el de siempre y `sale`, cuándo saltó su ranita a la fuente (o nunca). */
export function personaDelSapo(i: number, { de, a, tam }: { de: Lugar; a: Lugar; tam: number }, m: MomentoDeLaGente, sale = Infinity): PersonaDelSapo {
  const suyo = 0.12 * hash(i, 402), k = m.adentro < 0 ? 0 : bajan(m.t - m.adentro), en = (l: Lugar): Pick<PersonaDelSapo, "x" | "z" | "banca" | "mira"> => ({ x: l.x, z: l.z, banca: l.banca - l.baja * k, mira: Math.max(-0.34, Math.min(0.34, -0.2 * l.x)) });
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
  if (m.canta >= 0) return { ...p, hace: "alienta", va: suave((m.t - m.canta - suyo) / 0.35) };
  return p;
}

const POSE: Record<PersonaDelSapo["hace"], Pose> = { mira: "quieto", alienta: "alienta", corre: "corre", festeja: "festeja" };

/** Quiénes son: la lista entera, de quién es cada agujero de la mesa, y cuándo saltó a la fuente cada ranita que se fue. */
export interface ListaDelPatio {
  nombres: readonly string[];
  mesa: readonly number[];
  saltan: readonly { quien: number; sale: number }[];
}

export interface Publico {
  grupo: Group;
  /** Dónde está ahora la persona `i` de la lista, en las medidas del patio, o null si no se dibuja. */
  donde(persona: number): PersonaDelSapo | null;
  /** Deja de dibujarla. */
  sacar(persona: number): void;
  /** `parado` y `medio` son de la pantalla: con otra, cada una va a otro lugar. */
  cuadro(m: MomentoDeLaGente, pantalla: { parado: boolean; medio: number }, mira: readonly [number, number, number], luz: number): void;
}

/** Los muñecos de todas las personas de la lista, con la misma figura que cada una tiene en todos lados. */
export function armarPublico(motor: Motor3D, { nombres, mesa, saltan }: ListaDelPatio, tema: Tema, piso: number): Publico {
  const nivel = motor.ajustes.nivel, enLoJusto = nivel === "baja" || nivel === "minima", claves = clavesDeLasLineas(nombres), grupo = new Group(), noche = tema === "oscuro";
  const cuales = quienesMiran(nombres.length, mesa, TOPE_GENTE[nivel]).filter((i) => claves[i] !== null), k = cuales.length;
  const suLugar = mesa.map((persona) => cuales.indexOf(persona)).filter((i) => i >= 0), cuando = new Map(saltan.map((x) => [x.quien, x.sale]));
  // Con más gente, muñecos más simples: nadie se queda afuera por el aparato.
  const cerca = nivel === "alta" && k <= 18, lejos = !enLoJusto && k <= 60;
  const sala: Gente = motor.basura.add(crearGente(cuales.map((i) => claves[i] as Clave), { distancia: cerca ? "cerca" : lejos ? "lejos" : "muylejos" }));
  sala.malla.castShadow = sala.malla.receiveShadow = false;
  // Adelante de la luz que la fiesta le pone atrás a quien ganó.
  sala.malla.renderOrder = 21;
  // Las dos únicas luces de la escena, y son para ellos: todo lo demás lleva la suya pintada y no las mira.
  const cielo = new HemisphereLight(noche ? 0xffd9b0 : 0xffffff, noche ? 0x7a4a5e : 0xd9b48c, noche ? 2.1 : 2.3), foco = new DirectionalLight(noche ? 0xffc98a : 0xfff2d8, noche ? 2.3 : 2.4);
  foco.position.set(noche ? 0.4 : -2, noche ? 3 : 4, 3.4);
  const base = [cielo.intensity, foco.intensity] as const;
  grupo.add(sala.malla, cielo, foco, foco.target);
  const blanda = texturaBlanda(motor.basura);
  const sombras = blanda ? new InstancedMesh(motor.basura.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), motor.basura.add(new MeshBasicMaterial({ color: noche ? 0x0c0716 : 0x3a2030, map: blanda, transparent: true, opacity: noche ? 0.75 : 0.5, depthWrite: false })), Math.max(1, k)) : null;
  if (sombras) {
    motor.basura.add({ dispose: () => sombras.dispose() });
    sombras.frustumCulled = false;
    sombras.renderOrder = 1;
    sombras.userData.fija = true;
    grupo.add(sombras);
  }
  // Las gradas de madera en las que se paran las filas de atrás.
  const tablas = new InstancedMesh(motor.basura.add(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), motor.basura.add(new MeshBasicMaterial({ color: noche ? 0x6a4028 : 0xb98250 })), TABLAS), madera = (tablas.material as MeshBasicMaterial).color.clone();
  motor.basura.add({ dispose: () => tablas.dispose() });
  tablas.frustumCulled = false;
  tablas.userData.fija = true;
  grupo.add(tablas);
  const m4 = new Matrix4(), ahora: PersonaDelSapo[] = [], afuera = new Set<number>();
  let lugares: Lugares = { tam: 1, de: [], a: [] }, clave = "", van: ReturnType<typeof tablasPara> = [], abajo = -1;
  const acomodar = (parado: boolean, medio: number): void => {
    // De a poco no: con cada ancho de pantalla cambia todo junto, una sola vez.
    const suya = `${parado} ${medio.toFixed(2)}`;
    if (suya === clave) return;
    clave = suya;
    lugares = quienVaDonde(k, suLugar, parado, medio);
    van = tablasPara(lugares.de);
    tablas.count = van.length;
    abajo = -1;
  };
  /** Las tablas, `k` de 0 (arriba) a 1 (abajo). */
  const ponerTablas = (k: number): void => {
    if (k === abajo) return;
    abajo = k;
    van.forEach(({ x0, x1, z, banca, baja }, i) => tablas.setMatrixAt(i, m4.makeScale(x1 - x0, Math.max(0.001, banca - baja * k), 0.36).setPosition((x0 + x1) / 2, piso, z - 0.02)));
    tablas.instanceMatrix.needsUpdate = true;
  };
  return {
    grupo,
    donde: (persona) => (afuera.has(persona) ? null : (ahora[cuales.indexOf(persona)] ?? null)),
    sacar: (persona) => void afuera.add(persona),
    cuadro(m, { parado, medio }, mira, luz) {
      acomodar(parado, medio);
      ponerTablas(m.adentro < 0 ? 0 : bajan(m.t - m.adentro));
      cielo.intensity = base[0] * luz;
      foco.intensity = base[1] * luz;
      (tablas.material as MeshBasicMaterial).color.copy(madera).multiplyScalar(0.42 + 0.58 * luz);
      const pie = 0.42 * lugares.tam;
      for (let i = 0; i < k; i++) {
        const quien = cuales[i] as number, p = personaDelSapo(i, { de: lugares.de[i] as Lugar, a: lugares.a[i] as Lugar, tam: lugares.tam }, m, cuando.get(quien));
        ahora[i] = p;
        if (afuera.has(quien)) {
          sala.poner(i, 0, -99, 0, 0, 0.001);
          sombras?.setMatrixAt(i, m4.makeScale(0, 0, 0));
          continue;
        }
        sala.poner(i, p.x, piso + p.banca + p.salta, p.z, p.mira, p.alto / ALTO);
        posar(sala, POSE[p.hace], m.t, i, { desde: POSE[p.antes], k: p.va, mira, atento: p.hace === "corre" ? 0 : p.hace === "festeja" ? 0.4 : Math.abs(p.x) > 2 ? 0.5 : 0.9 });
        const chica = Math.max(0.3, 1 - 0.4 * p.salta);
        sombras?.setMatrixAt(i, m4.makeScale(pie * chica, 1, pie * 0.8 * chica).setPosition(p.x, piso + p.banca + 0.007, p.z + 0.03));
      }
      if (sombras) sombras.instanceMatrix.needsUpdate = true;
      sala.fin();
    },
  };
}
