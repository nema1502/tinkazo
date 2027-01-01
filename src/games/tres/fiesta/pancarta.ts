import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, type BufferAttribute } from "three";
import { bulto, girada, tubo, type Forma } from "../gente/malla";
import { crearCosa } from "../gente/utileria";
import { alPlano, carasEnVista, enLaTela, golpecito, juntas, leFalta, lejosDe, MAS_CHICA, PALO, telaCon, type CajaEnPantalla, type CajaVista, type PedidoDeTela } from "./pancarta-lugar";
import { ADELANTE, tardaEnSubir } from "./pasos";
import type { Encuadre } from "./puente";
import type { Pancarta } from "./puesto-de-la-pancarta";
import type { Tribuna } from "./tribuna";

/**
 * La pancarta de quien pone los premios, plantada atrás de quienes ganaron (#749): dos palos de madera con sus cintas y un travesaño, en el
 * vinilo de todo lo demás, y la tela con el logo. Son dos mallas y un solo dibujo, que se sueltan con la fiesta.
 *
 * El logo es el archivo de esa marca, y se ve con sus colores: la tela no recibe la luz de la fiesta, que cambia con la hora, ni la niebla, ni
 * el brillo del premio. El mismo dibujo va en la placa del frente de la tarima.
 *
 * En un juego que deja a su gente donde estaba no hay dónde clavar los palos sin cruzar a alguien, o una mesa: ahí la tela cuelga de dos sogas, y
 * si en ese mundo le taparía la cara a alguien, es más chica o no va. Las dos bajan desde arriba: desde el piso cruzaban a quienes están atrás.
 */

/** Lo que trae la página: el dibujo ya hecho, y dónde está cada cosa en él, en partes de su tamaño y desde arriba a la izquierda. */
export interface TelaDibujada {
  readonly lienzo: HTMLCanvasElement;
  /** El logo con su aire, para la placa de la tarima. */
  readonly placa: CajaEnPantalla;
  /** Un punto del borde: con ese color va el marco de la placa. */
  readonly marco: readonly [x: number, y: number];
  /** El ancho del logo por cada unidad de alto. */
  readonly p: number;
  /** Lo que la página pone arriba, para no tocarlo. */
  estorbos(W: number, H: number, en: Encuadre): readonly CajaEnPantalla[];
  /** El alto del logo en el cartelito de la esquina de esta pantalla, en píxeles: si en la tela va a quedar más chico, no hay pancarta. */
  minimo?(W: number, H: number): number;
  /** Si la página puso algo encima de todo el mundo, como la lista de quienes ganaron: ahí la tela, apagada y cortada, no va, y sigue el cartelito. */
  tapada?(): boolean;
  /** Se empieza a ver, o deja de verse: porque al girar el celular ya no entra, o porque la fiesta terminó. La página saca o devuelve el cartelito. */
  seVe?(si: boolean): void;
}

/** Cuánto hay desde la última fila de quienes ganaron hasta la tela. */
const ATRAS = 34;
/** De la madera, del rosado, el turquesa, el naranja y el violeta de la tarima. */
const TINTAS = [0x9a5f33, 0xff5cb3, 0x22cdbb, 0xff8b3d, 0x9b7bff] as const;
/** La gente de un juego que está hasta ahí tampoco le pasa por delante al logo. */
const ADELANTE_DE_ELLA = 60;
/** Qué tan atrás de la tela se paran las filas que asoman por sus costados: al girar la cámara, la tela se les corre por delante. */
const HASTA_ATRAS = 45;
/** Desde qué tan alto baja, en partes de lo que se ve de alto: desde ahí no se ve ni la punta de sus palos. */
const BAJA = 1.35;
/** Cuánto puede cambiar el alto de su lugar con la pancarta ya puesta sin que nadie se corra, en partes de la pantalla. */
const UNOS_PUNTOS = 0.03;
/** El alto del logo en la placa del frente, en píxeles: más chico es una rayita de colores, y entonces la tarima queda sin placa. */
const PLACA_SE_LEE = 16;
/** Hasta dónde siguen para arriba las sogas de la que cuelga, y su grosor contra el de un palo. */
const SOGA = { sube: 320, grosor: 0.45 } as const;
/** En cuántos pedazos va la tela, y cada placa. */
const COLUMNAS = 24, FILAS = 6, DE_LA_PLACA = 14, PLACAS = 2;
/** Cuánto ondea en su medio, en unidades del muñeco. */
const ONDA = 1.5;
/** Lo que cuelga la cinta más larga. */
const LARGO_DE_LAS_CINTAS = 23;
/** Con cuánto alto se moldean los palos: después cada pieza va a su lugar, y solo el palo se estira. */
const MOLDE = 100;
/** Los cortes de un palo derecho: juntos en las puntas, que si no sale afilado como un lápiz. */
const RECTO = [0, 0.004, 0.01, 0.5, 0.99, 0.996, 1] as const;

/** Lo que mide en la pantalla quien se ve más chico de los que miran, en partes de lo que se ve de alto. Sin nadie, cero. */
const loQueMiden = ({ lugares, alto }: Tribuna): number => (lugares.length ? Math.min(...lugares.map((l) => l.talla)) / alto : 0);

/** Cada pieza de los palos: de qué lado va, a qué altura se agarra y si se estira. */
interface Tramo { readonly desde: number; readonly hasta: number; readonly lado: -1 | 0 | 1; readonly va: "palo" | "pie" | "punta" | "atada" | "travesano"; readonly alto?: number }

/** Dónde va la tela en un cuadro: desde dónde, su ancho, hasta dónde llega por abajo y su plano. `falta`, de 1 a 0 lo que le falta llegar, y `sube`, cuánto más arriba está. */
export interface PuestaDeLaTela { readonly de: number; readonly ancho: number; readonly abajo: number; readonly z: number; readonly tau: number; readonly falta: number; readonly sube: number; readonly quieta?: boolean; readonly colgada?: boolean }
/** La tela con sus dos palos y sus cintas, sin saber dónde va: la planta la fiesta (`crearPancarta`) y el video del sorteo. */
export interface TelaPlantada {
  readonly grupo: Group;
  /** Lo que mide de alto con ese ancho: el dibujo no se deforma. */
  mide(ancho: number): number;
  poner(o: PuestaDeLaTela): void;
  /** En esa pantalla la tela no entra: ni ella ni sus palos se ven, y quedan solo las placas. */
  sinTela(): void;
  /** Los puntos de las placas, que van en la misma malla: se escriben después de `poner`. */
  readonly lugar: Float32BufferAttribute;
  /** Desde qué punto empiezan. */
  readonly placas: number;
  dispose(): void;
}
export function crearTela(d: Pick<TelaDibujada, "lienzo" | "placa" | "marco">, conPlacas = PLACAS): TelaPlantada {
  const grupo = new Group(), tramos: Tramo[] = [];
  const palos = crearCosa(TINTAS, (t) => {
    const pieza = (lado: Tramo["lado"], va: Tramo["va"], alto: number | undefined, ...formas: readonly (readonly [tinta: number, forma: Forma, u: number, v: number | readonly number[]])[]): void => {
      const desde = t.pos.length / 3;
      for (const [tinta, forma, u, v] of formas) {
        t.tinta = tinta;
        t.superficie(forma, u, v);
      }
      tramos.push({ desde, hasta: t.pos.length / 3, lado, va, ...(alto === undefined ? {} : { alto }) });
    };
    pieza(0, "travesano", undefined, [0, girada(tubo([[0, -MOLDE / 2, 0, 1.1], [0, 0, 0, 1.1], [0, MOLDE / 2, 0, 1.1]], 1, 0.01), 2, 90), 10, RECTO]);
    for (const lado of [-1, 1] as const) {
      pieza(lado, "palo", undefined, [0, tubo([[0, 0, 0, 1.7], [0, MOLDE / 2, 0, 1.6], [0, MOLDE, 0, 1.5]], 1, 0.01), 12, RECTO]);
      // El montoncito de tierra apretada donde se clava.
      pieza(lado, "pie", undefined, [0, bulto([0, 0.3, 0], [3.6, 1.5, 3.2], 0.8), 14, 6]);
      // La punta redonda y las cintas, que caen para afuera y nunca sobre la tela.
      const cinta = (cual: number, x: number, largo: number): readonly [number, Forma, number, number] => [cual, tubo([[0, -1.6, 0.4, 0.5], [lado * x * 0.6, -4, 0.8, 1.2], [lado * x, -largo * 0.55, 0.3, 1.35], [lado * x * 0.72, -largo, 0.9, 1.1]], 0.22, 0.06), 10, 14];
      pieza(lado, "punta", undefined, [lado < 0 ? 1 : 2, bulto([0, 0.9, 0], [2.7, 2.7, 2.7]), 16, 10], [4, bulto([0, -1.9, 0], [2.3, 0.9, 2.3]), 14, 6], cinta(1, 5.4, 21), cinta(2, 3.4, 26), cinta(3, 1.6, 17));
      // Los lazos que atan la tela.
      for (const alto of [0.06, 0.5, 0.94]) pieza(lado, "atada", alto, [3, bulto([-lado * 1.4, 0, 0.3], [2.6, 0.7, 2.1], 0.7), 12, 6]);
    }
  });
  palos.malla.castShadow = palos.malla.receiveShadow = false;
  palos.malla.frustumCulled = false;
  const enElMolde = Float32Array.from((palos.malla.geometry.getAttribute("position") as BufferAttribute).array);

  const textura = new CanvasTexture(d.lienzo), geo = new BufferGeometry(), porTela = (COLUMNAS + 1) * (FILAS + 1), porTira = (DE_LA_PLACA + 1) * 2, total = porTela + conPlacas * 2 * porTira;
  textura.colorSpace = SRGBColorSpace;
  textura.anisotropy = 4;
  const uv: number[] = [], indices: number[] = [], tejer = (desde: number, columnas: number, filas: number): void => {
    for (let f = 0; f < filas; f++) for (let c = 0; c < columnas; c++) {
      const a = desde + f * (columnas + 1) + c, b = a + columnas + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  for (let f = 0; f <= FILAS; f++) for (let c = 0; c <= COLUMNAS; c++) uv.push(c / COLUMNAS, f / FILAS);
  tejer(0, COLUMNAS, FILAS);
  // De cada placa, primero el marco, que es todo de un color, y adelante el logo con su aire.
  for (let k = 0; k < conPlacas * 2; k++) {
    for (const f of [0, 1]) for (let c = 0; c <= DE_LA_PLACA; c++) uv.push(...(k % 2 ? [d.placa.x + (d.placa.w * c) / DE_LA_PLACA, 1 - d.placa.y - d.placa.h * (1 - f)] : [d.marco[0], 1 - d.marco[1]]));
    tejer(porTela + k * porTira, DE_LA_PLACA, 1);
  }
  const lugar = new Float32BufferAttribute(new Float32Array(total * 3), 3);
  geo.setAttribute("position", lugar);
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  // Va en la lista de lo transparente, después del halo del premio: si no, el brillo le lavaba los colores. Tapa y es tapada como todo.
  const material = new MeshBasicMaterial({ map: textura, fog: false, toneMapped: false, transparent: true }), tela = new Mesh(geo, material);
  tela.renderOrder = ADELANTE + 1;
  tela.frustumCulled = false;
  grupo.add(palos.malla, tela);

  let medida = "", tierra = 0;
  /** Lleva cada pieza de los palos a su lugar. Solo cuando cambia la medida. */
  const armar = (ancho: number, abajo: number, arriba: number, colgada: boolean): void => {
    // Con una tela baja las cintas son más cortas: no llegan a la cara de quien está debajo.
    const cuelgan = Math.min(1, Math.max(0.4, (arriba - abajo - 3) / LARGO_DE_LAS_CINTAS));
    const cual = [ancho, abajo, arriba, +colgada].map((v) => v.toFixed(2)).join();
    if (cual === medida) return;
    medida = cual;
    tierra = 0;
    const p = palos.malla.geometry.getAttribute("position") as BufferAttribute, punta = arriba + PALO.sube - 2.6;
    for (const { desde, hasta, lado, va, alto = 0 } of tramos) for (let i = desde; i < hasta; i++) {
      const x = enElMolde[3 * i]!, y = enElMolde[3 * i + 1]!, z = enElMolde[3 * i + 2]!;
      if (va === "travesano") p.setXYZ(i, (x / MOLDE) * (ancho + 2 * PALO.sale), y + arriba + 0.4, z - 0.9);
      // Colgada: donde iba el palo baja una soga hasta la punta de abajo de la tela, y en el piso no hay nada.
      else if (colgada && va === "palo") p.setXYZ(i, x * SOGA.grosor + lado * (ancho / 2 + PALO.sale), abajo - 1 + (y / MOLDE) * (arriba - abajo + SOGA.sube), z * SOGA.grosor);
      else if (colgada && va === "pie") p.setXYZ(i, lado * (ancho / 2 + PALO.sale), abajo, 0);
      else p.setXYZ(i, x + lado * (ancho / 2 + PALO.sale), va === "palo" ? (y / MOLDE) * punta : va === "pie" ? y : va === "punta" ? Math.max(y, -3) + Math.min(0, y + 3) * cuelgan + punta : y + abajo + (arriba - abajo) * alto, z);
    }
    p.needsUpdate = true;
  };

  /** La tierra no baja con el palo: se junta en el piso mientras llega. */
  const juntarTierra = (falta: number, sube: number): void => {
    const p = palos.malla.geometry.getAttribute("position") as BufferAttribute;
    for (const { desde, hasta, va } of tramos) if (va === "pie") for (let i = desde; i < hasta; i++) p.setY(i, enElMolde[3 * i + 1]! * (1 - falta) - sube);
    p.needsUpdate = true;
  };

  const mide = (ancho: number): number => (ancho * d.lienzo.height) / d.lienzo.width;
  return {
    grupo, mide, lugar, placas: porTela,
    poner({ de, ancho, abajo, z: enZ, tau, falta, sube, quieta = false, colgada = false }) {
      const alto = mide(ancho);
      palos.malla.visible = true;
      armar(ancho, abajo, abajo + alto, colgada);
      if (!colgada && sube !== tierra) juntarTierra(falta, (tierra = sube));
      palos.malla.position.set(de + ancho / 2, sube, enZ);
      let i = 0;
      for (let f = 0; f <= FILAS; f++) for (let k = 0; k <= COLUMNAS; k++, i++) {
        const u = k / COLUMNAS, v = f / FILAS;
        // Atada de los costados y de arriba: ondea del medio para abajo.
        const z = quieta ? 0 : ONDA * Math.sin(Math.PI * u) * (1.15 - v) * Math.sin(u * 9 - tau * 1.7 + 0.8 * (1 - v));
        lugar.setXYZ(i, de + u * ancho, sube + abajo + v * alto, z + enZ);
      }
      lugar.needsUpdate = true;
    },
    sinTela() {
      palos.malla.visible = false;
      for (let i = 0; i < porTela; i++) lugar.setXYZ(i, 0, -9999, 0);
    },
    dispose() {
      grupo.removeFromParent();
      palos.destruir();
      geo.dispose();
      material.dispose();
      textura.dispose();
    },
  };
}

/** Los palos, las cintas y la tela, listos para plantar en la fiesta. La medida y el lugar los da `acomodar`, y en cada cuadro la pone `pintar`. */
export function crearPancarta(d: TelaDibujada): Pancarta {
  const suya = crearTela(d), { grupo, lugar } = suya;
  let pedido: PedidoDeTela | null = null, donde: Encuadre | null = null, atras = ATRAS, colgada = false, seVe = false, tarda = 0, mira = { elevacion: 0, vuelta: 0 };
  /** El lugar de la tela para cada alto. La tribuna lo pregunta cientos de veces para los mismos pocos, y todo pasa en el cuadro del golpe. */
  const sabidas = new Map<string, CajaVista | null>();
  const cajaEn = (alto: number): CajaVista | null => {
    if (!pedido) return null;
    const cual = `${pedido.achica}|${alto}`, hay = sabidas.get(cual);
    if (hay !== undefined) return hay;
    const nueva = telaCon(alto, pedido);
    sabidas.set(cual, nueva);
    return nueva;
  };
  /** Lo que se acomodó la última vez que entró: el mismo podio en la misma pantalla, y dónde quedó cada quien. */
  let puesta: { readonly de: string; readonly tribuna: Tribuna } | null = null;
  /**
   * Con la pancarta ya a la vista llegan los botones, que pueden ocupar unos puntos más de lo que se les guardó: la cámara se aleja apenas y nadie cambia
   * de lugar. Buscarlo todo de nuevo sacaba la tela, o corría a la gente de grada, en pleno festejo. Si lo de arriba se movió, se busca otra vez.
   */
  const sigueIgual = (en: Encuadre, de: string, cuantos: number): Tribuna | null => {
    if (!seVe || !puesta || !pedido || puesta.de !== de || puesta.tribuna.lugares.length !== cuantos) return null;
    const { libre } = pedido, { tribuna } = puesta, cerca = (a: number, b: number, hasta: number): boolean => Math.abs(a - b) <= hasta;
    if (!cerca(libre.x, en.libre.x, 1) || !cerca(libre.w, en.libre.w, 1) || !cerca(libre.y, en.libre.y, 1) || !cerca(libre.h, en.libre.h, en.H * UNOS_PUNTOS)) return null;
    const antes = pedido;
    pedido = { ...pedido, libre: en.libre };
    const c = enLaPantalla(tribuna.alto);
    if (c && !d.estorbos(en.W, en.H, en).some((e) => c.x0 < e.x + e.w && c.x1 > e.x && c.y0 < e.y + e.h && c.y1 > e.y)) return tribuna;
    pedido = antes;
    return null;
  };
  const avisar = (si: boolean): void => {
    if (si === seVe) return;
    seVe = si;
    d.seVe?.(si);
  };
  /** De cómo se ve a dónde va de verdad, en su plano. */
  const enSuPlano = (c: CajaVista, alto: number, elevacion: number): { readonly de: number; readonly ancho: number; readonly abajo: number } => {
    const toma = { alto, lejos: lejosDe(alto, pedido!.H, pedido!.libre.h), elevacion }, enX = (x: number): number => alPlano(x, (c.y0 + c.y1) / 2, -atras, toma).x, de = enX(c.x0);
    return { de, ancho: enX(c.x1) - de, abajo: alPlano(0, c.y0, -atras, toma).y };
  };
  /** La tela con lo que se corre al girar la cámara, y cada palo hasta el piso: ninguno pasa por delante de una cara. */
  const cajas = (alto: number): readonly CajaVista[] => {
    const c = cajaEn(alto);
    if (!c) return [];
    const { de, ancho } = enSuPlano(c, alto, mira.elevacion), seCorre = 3 + HASTA_ATRAS * Math.sin(mira.vuelta), palo = (x: number, clavado: number): CajaVista => ({ x0: x - 2.5, x1: x + 2.5, y0: 0, y1: c.y1, palo: { x: clavado, z: -atras } });
    return [{ x0: c.x0 - seCorre, x1: c.x1 + seCorre, y0: c.y0 - 2, y1: c.y1 + 6 }, palo(c.x0 - PALO.sale, de - PALO.sale), palo(c.x1 + PALO.sale, de + ancho + PALO.sale)];
  };

  const enLaPantalla = (alto: number): { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number; readonly z: number } | null => {
    const c = cajaEn(alto);
    if (!c || !pedido) return null;
    const { libre } = pedido, s = (libre.h * 0.97) / alto, cx = libre.x + libre.w / 2, yc = libre.y + libre.h / 2, y = (v: number): number => yc - (v - (alto / 2 - 11)) * s;
    return { x0: cx + c.x0 * s, x1: cx + c.x1 * s, y0: y(c.y1), y1: y(c.y0), z: -atras };
  };

  return {
    grupo,
    enPantalla: enLaPantalla,
    acomodar(en, { base, techo, alLado, podio, elevacion, vuelta, gente }, pedir) {
      const sinElla = pedir(base), { alto } = sinElla, de = JSON.stringify([en.W, en.H, podio, techo, alLado, elevacion, vuelta, gente?.length]), igual = sigueIgual(en, de, sinElla.lugares.length);
      donde = en;
      if (igual) return igual;
      atras = ATRAS - Math.min(0, ...podio.map((x) => x.z));
      mira = { elevacion, vuelta };
      colgada = gente !== null;
      // Con varias, quien ganó el primer lugar sube al final: la marca llega con esa persona, y no antes que ella.
      tarda = tardaEnSubir(0, podio.length);
      sabidas.clear();
      const vistas = new Map<number, readonly CajaVista[]>(), caras = (alto: number): readonly CajaVista[] => {
        const hay = vistas.get(alto) ?? juntas(carasEnVista(gente ?? [], -atras, { alto, lejos: lejosDe(alto, en.H, en.libre.h), ...mira }, ADELANTE_DE_ELLA));
        vistas.set(alto, hay);
        return hay;
      };
      const entera: PedidoDeTela = { W: en.W, H: en.H, libre: en.libre, estorbos: d.estorbos(en.W, en.H, en), techo, ganan: podio.length, p: d.p, gira: atras * Math.sin(vuelta), ...(alLado ? { alLado } : {}), ...(d.minimo ? { minimo: d.minimo(en.W, en.H) } : {}), ...(gente?.length ? { caras } : {}) };
      // Primero la persona: con la marca la cámara es la misma que sin ella, y quienes miran se ven igual de grandes y no falta nadie. Lo único
      // que cambia es dónde se para cada quien. Si no entran, una tela más chica les hace lugar, y si ni así, queda el cartelito.
      const limite = { alto: alto * 1.001, mide: 0.999 * loQueMiden(sinElla) };
      for (const achica of [1, ...MAS_CHICA]) {
        pedido = { ...entera, achica };
        if (!cajaEn(alto)) continue;
        const con = pedir(alto, colgada ? undefined : cajas, limite);
        if (con.lugares.length >= sinElla.lugares.length && Math.abs(con.alto - alto) < 0.002 * alto) return (puesta = { de, tribuna: { ...con, alto } }).tribuna;
      }
      pedido = puesta = null;
      return sinElla;
    },
    pintar(tau, { alto, elevacion, quieta, tarimas }) {
      const c = cajaEn(alto), falta = leFalta(tau - tarda);
      grupo.visible = falta < 1 && !d.tapada?.();
      avisar(grupo.visible && c !== null);
      if (!donde) return;
      if (c) {
        const { de, ancho, abajo } = enSuPlano(c, alto, elevacion);
        suya.poner({ de, ancho, abajo, z: -atras, tau, falta, sube: golpecito(tau - tarda) + falta * alto * BAJA, quieta, colgada });
      } else suya.sinTela();
      let i = suya.placas;
      // La placa abraza el frente de la tarima, debajo de su borde. No tapa a nadie: va también donde la tela no entra.
      const r = d.placa.w * d.lienzo.width / (d.placa.h * d.lienzo.height), enPx = ((donde.libre.h * 0.97) / alto) * (enLaTela(d.p).h / d.placa.h);
      for (let k = 0; k < PLACAS; k++) {
        // Crece mientras baja la tela: no aparece de golpe. Donde el logo no se llega a leer, no va.
        const t = tarimas[k], entera = t ? Math.min(t.alto - 3.4, 11, (t.radio * 1.25) / r) : 0, h = entera * (1 - falta);
        for (const marco of [1, 0]) for (const f of [0, 1]) for (let j = 0; j <= DE_LA_PLACA; j++, i++) {
          if (!t || entera * enPx < PLACA_SE_LEE) lugar.setXYZ(i, 0, -9999, 0);
          else {
            const borde = 0.55 * marco, R = t.radio + 1 - 0.25 * marco, a = ((j / DE_LA_PLACA - 0.5) * (h * r + 2 * borde)) / R, medio = t.y - 1.9 - 0.55 - h / 2;
            lugar.setXYZ(i, t.x + R * Math.sin(a), medio + (f - 0.5) * (h + 2 * borde), t.z + R * Math.cos(a));
          }
        }
      }
      lugar.needsUpdate = true;
    },
    dispose() {
      avisar(false);
      suya.dispose();
    },
  };
}
