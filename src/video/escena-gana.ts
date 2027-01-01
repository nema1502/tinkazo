/**
 * El final: la foto estalla en pedazos dorados, quien ganó salta desde el fondo hacia la cámara con su premio en alto y su nombre cae
 * letra por letra. Con varios, un podio con todos y una lista donde se lee lo que ganó cada uno. Al final, quien ganó sigue bailando (con varios, cada uno
 * en su carta, con su nombre grande) y el QR para comprobarlo ocupa un tercio de la pantalla.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Scene, SRGBColorSpace, Vector3 } from "three";
import { grafemas } from "../games/nombres";
import { posar } from "../games/tres/gente/gente";
import type { Clave } from "../personajes/clave";
import { colorDePersona } from "../personajes/color";
import type { Dibujo } from "../premios-vivos/dibujos";
import { CAE_PARADO, caeEn, DURA, LISTA_EN, NOMBRE_EN, PULSO, QR_EN, REMATE_EN, TOMAS_DEL_PODIO } from "./compas";
import { armarPersona, armarPremio } from "./cuerpos";
import { nombresParaGanar, RENGLON, type Acomodado } from "./letra";
import { marcaASalvo } from "./marca-a-salvo";
import type { MarcaDelVideo, TomaDeLaMarca } from "./pancarta";
import { conCuerpo, etiqueta, golpeDeLetra, nombreQueCae, pega } from "./letrero";
import { azar, COLOR, entre01, escribir, lienzoNuevo, llamita, marca, medidor, medirLugar, mezcla, parrafo, ponerPremio, premioSuelto, suave } from "./lienzo";
import { ponerMuneco } from "./munecos";
import { armarArena, armarGente, armarGolpe, armarPapelitos, encuadrar, temblor, type Encuadre, type LugarDeLaGente, type Plato } from "./plato";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Pincel, SorteoDelVideo } from "./tipos";

/** Cuántos entran con su figura. El resto se cuenta. */
export const CABEN = 8;
/** Lo que mide el QR del final, con su margen blanco: un tercio de la pantalla. */
export const LADO_DEL_QR = 372;
/** Lo que mide el premio que alza cada uno, y lo que ocupa quien ganó con los brazos y su premio en alto. */
const LADO_DEL_SUYO = 27;
const OCUPA = { ancho: 66, alto: 94 };
/** Hasta dónde llega el premio en alto, también cuando brinca. Con una sola persona, además, dónde está y hasta dónde llega su gorro. */
const CON_SU_PREMIO = 86, SU_PREMIO = { x0: 14, x1: 44, y0: 43, y1: CON_SU_PREMIO, techo: 74 } as const;
/** Cuándo ya está plantada la pancarta: con una sola persona, un momento después de que cayó parada. Con varias, con la última, y nunca antes que esto. */
const MARCA_EN = { una: CAE_PARADO + 0.34, varias: 1.5 * PULSO } as const;
/** Hasta dónde baja el título cuando ganaron varios, desde el margen de arriba: ahí empieza la pancarta. */
const ALTO_DEL_TITULO = 130;
/** Con qué nombre se encuentra a quien ganó en la escena. */
export const GANO = "gano";
/** Dónde se para cada uno: el escalón y su altura. */
interface Escalon {
  readonly x: number;
  readonly z: number;
  readonly alto: number;
  /** Cuándo cae parado, desde el golpe. */
  readonly en: number;
}

/** Desde dónde se mira el podio en cada corte: de un costado, de abajo del otro, y de más arriba. En grados, de dónde a dónde. */
const MIRAN = [{ gira: [-9, 3], sube: [2, 7], lente: 34, cae: 0 }, { gira: [20, 12], sube: [-3, 0], lente: 46, cae: 3 }, { gira: [-14, -4], sube: [10, 6], lente: 30, cae: -2 }] as const;

/**
 * El podio: en una fila con el primero al medio, o en dos si son más, con los primeros en la de atrás, que es la alta. El 1 es el más alto
 * y cae último. Acostado sobra ancho: van todos en una y se ven más grandes.
 */
function podio(n: number, enUnaFila: number): Escalon[] {
  // Atrás van uno o tres: con un número impar, el 1 queda justo al medio.
  const atras = n > enUnaFila ? (n > 4 ? 3 : 1) : 0;
  return Array.from({ length: n }, (_, i) => {
    const alta = i < atras, k = alta ? i : i - atras, cuantos = alta ? atras : n - atras, lejos = 12 * Math.ceil(k / 2);
    // Del medio para afuera: el primero al medio, el segundo a un costado y el tercero al otro.
    const desde = cuantos % 2 ? (k % 2 ? -1 : 1) * Math.ceil(k / 2) : (k % 2 ? -1 : 1) * (Math.floor(k / 2) + 0.5);
    return { x: desde * 88, z: alta ? -84 : 0, alto: alta ? 196 - lejos : atras ? 34 : Math.max(16, 44 - lejos), en: caeEn(n - 1 - i, n) };
  });
}

/** Un ganador en el plató. `t` corre desde que cae parado. */
interface Ganador {
  readonly grupo: Group;
  /** `vuela`: lo que dura el salto. */
  mover(t: number, x: number, y: number, z: number, vuela: number): void;
}
/** Desde qué costado se ve llegar a quien ganó, en grados, y desde qué tan atrás salta, en unidades del plató. */
const LLEGA_DE = -26;
const DESDE = 95;
/** Con varios, lo menos que mide cada nombre al final, y lo que mide el retrato de cada uno al dibujarse. */
const LETRA_DE_CARTA = 30;
const RETRATO = 220;
/** En el cierre, el nombre de una sola persona va al lado del QR: hasta este tamaño se lee, y se achica antes de partir una palabra. */
const SE_LEE_ENTERO = 40;
/** Lo menos que mide lo que ganó cada uno, para que se lea en un teléfono. Si no entra así, va en la lista o va su dibujo. */
const PREMIO_SE_LEE = 24;
/** Hasta cuántos pasos se corre alguien del público a quien la pancarta taparía, cuánto mide cada uno, y lo menos que hay de una persona a la de al lado. */
const SE_CORREN = 60, PASO = 5, HOMBROS = 34;
/** Entre el título y la tela de la marca, cuando va a su lado. */
const AL_LADO_DEL_TITULO = 26;
/** Lo que mide como mucho al lado del título del podio, que llega casi hasta los premios. */
const ALTO_AL_LADO_DEL_TITULO = 104;
/** Al cerrar con una sola persona, dónde va la tela: arriba de su gorro, y del lado donde no tiene su premio o, acostado, también arriba de él. */
const TELA_AL_CERRAR = { vertical: { x0: 18, x1: 194, y0: 176, y1: 244 }, horizontal: { x0: 24, x1: 384, y0: 36, y1: 126 } } as const;
interface LugarDeLaTela { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** Lo que sobresale a cada lado el travesaño de la que va sola, en partes de su alto. Y lo más que baja el renglón del título para que ella crezca. */
const SOBRESALE = 0.22, BAJA_EL_TITULO = 80;
/** Lo que queda entre carta y carta, dónde van y cómo quedaron repartidas. */
const AIRE = 10;
interface Zona {
  readonly x0: number;
  readonly ancho: number;
  readonly y0: number;
  readonly y1: number;
  /** Lo más alta que puede ser una. */
  readonly tope: number;
}
interface Cartas extends Zona {
  readonly columnas: number;
  readonly w: number;
  readonly h: number;
  /** El lado del retrato, y el ancho que queda para lo escrito. */
  readonly lado: number;
  readonly tw: number;
  readonly letra: number;
  /** Lo que ganó cada uno, con su letra. Sin nada, va su dibujo. */
  readonly premios: readonly (Acomodado | null)[] | null;
  /** Si todos entraron sin cortar ninguno. */
  readonly enteros: boolean;
}

export function escenaDeQuienGano(s: SorteoDelVideo, p: Plato, caras: readonly (Clave | null)[], dibujos: readonly Dibujo[], qr: HTMLCanvasElement | null, foto: HTMLCanvasElement, marcaSuya: MarcaDelVideo | null = null): Escena {
  const m = p.medida, vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], van = s.ganaron.slice(0, CABEN), uno = van.length === 1, camara = new PerspectiveCamera();
  const nombres = nombresParaGanar(s.participantes, van.map((g) => g.persona)), deMas = s.ganaron.length - van.length, tope = m.alto - m.abajo;
  const arena = armarArena(p, { cenit: "#1d0d33", medio: "#7a2a52", horizonte: "#ffb52e", piso: "#ffb52e", haces: [COLOR.amarillo, "#fff1c4", COLOR.naranja] });
  const escalones = uno ? [{ x: 0, z: 0, alto: 0, en: CAE_PARADO }] : podio(van.length, vertical ? 3 : CABEN), izquierda = Math.min(...escalones.map((e) => e.x)), derecha = Math.max(...escalones.map((e) => e.x)), arriba = Math.max(...escalones.map((e) => e.alto));

  const ganador = (persona: number, dibujo: Dibujo): Ganador => {
    const { grupo, sala } = armarPersona(p, caras[persona] ?? null), premio = armarPremio(p, dibujo, LADO_DEL_SUYO), agarra = new Group();
    grupo.name = GANO;
    // En la palma, al costado de la cara: uno ancho no le toca la cabeza.
    premio.position.x = 3.5;
    agarra.add(premio);
    sala?.ganar(0);
    if (sala) sala.sostener(0, agarra);
    else grupo.add(agarra);
    arena.escena.add(grupo);
    return {
      grupo,
      mover(t, x, y, z, dura) {
        // Viene de atrás hacia el lente, en un salto, y cae en su golpe. Uno solo viene por el medio de lo que se mira: ya se lo ve grande.
        const k = entre01(1 + t / dura), lejos = (1 - k) * DESDE - Math.sin(k * Math.PI) ** 2 * (uno ? 55 : 30), a = uno ? (LLEGA_DE * Math.PI) / 180 : 0, vuela = t < 0, baila = Math.max(0, t - 0.2), ritmo = (baila * Math.PI) / PULSO, brinca = t > 0.2 ? Math.abs(Math.sin(ritmo)) * 7 : 0;
        const aplasta = t >= 0 ? 0.2 * Math.exp(-9 * t) * Math.cos(t * 26) : -0.12 * (1 - k);
        grupo.visible = t >= -dura;
        grupo.position.set(x - Math.sin(a) * lejos, y + (vuela ? 60 * k * (1 - k) + (1 - k) * 8 : brinca), z - Math.cos(a) * lejos);
        grupo.rotation.set(vuela ? (1 - k) * 0.5 : 0, vuela ? (1 - k) * (uno ? a : 0.9) : Math.sin(ritmo / 2) * 0.3 * entre01(baila * 3), t > 0.2 ? Math.sin(ritmo) * 0.05 : 0);
        grupo.scale.set(1 + aplasta * 0.6, 1 - aplasta, 1 + aplasta * 0.6);
        // El premio da una vuelta entera cada cuatro golpes.
        const vuelta = entre01(((t - 0.75) % (4 * PULSO)) / 0.5);
        premio.rotation.y = t > 0.75 ? suave(vuelta) * Math.PI * 2 : 0;
        if (!sala || !grupo.visible) return;
        // Salta con los brazos abiertos y, al caer, levanta su premio con una mano.
        posar(sala, "gana", baila, 0, { desde: "festeja", k: suave(k * 1.3), lado: 1 });
        sala.fin();
      },
    };
  };
  const ganadores = van.map((g, i) => ganador(g.persona, dibujos[i] ?? "sorpresa"));
  // Los escalones, con el tejido adelante.
  if (!uno) {
    const caja = p.guardar(new BoxGeometry(1, 1, 1)), frente = p.guardar(new MeshLambertMaterial({ map: p.textura(64, 64, (c) => {
      c.fillStyle = "#4a31a8";
      c.fillRect(0, 0, 64, 64);
      c.fillStyle = COLOR.amarillo;
      c.fillRect(0, 0, 64, 5);
      c.fillStyle = "#2c1c6d";
      for (let i = 0; i < 4; i++) c.fillRect(i * 16 + 4, 54, 8, 5);
    }, true) }));
    for (const e of escalones) {
      const b = new Mesh(caja, frente);
      b.scale.set(84, e.alto, 60);
      b.position.set(e.x, e.alto / 2, e.z - 6);
      b.receiveShadow = b.castShadow = true;
      arena.escena.add(b);
    }
  }
  /* La cámara, en cada toma. `k`, de 0 a 1: cuánto va de ella. */
  const deUno: readonly ((k: number) => Encuadre)[] = [0, 1, 2].map((toma) => (k) => {
    // Al cerrar en vertical, entero arriba del rótulo del sitio, y el premio que levanta termina antes del nombre.
    const cierra = toma === 2, en = cierra ? (vertical ? { x: 0, y: m.arriba + 4, ancho: 326, alto: 374 } : { x: 10, y: 90, ancho: 380, alto: 600 }) : vertical ? { x: 40, y: m.arriba + 14, ancho: 640, alto: 500 } : { x: 30, y: 70, ancho: 540, alto: 590 };
    // El plano nunca se queda quieto: se acerca, y a mitad de camino cambia de costado.
    const otro = toma === 1, cerca = cierra ? 1 + 0.02 * k * (DURA.gana - QR_EN) : otro ? mezcla(1.02, 1.09, k) : mezcla(0.88, 1, suave(k));
    return { mira: [0, cierra ? 47 : 54, 0], ancho: OCUPA.ancho / cerca, alto: (cierra ? OCUPA.alto : 78) / cerca, en, lente: cierra ? 34 : 42, gira: cierra ? mezcla(8, 16, (k * (DURA.gana - QR_EN)) / 2) : otro ? mezcla(24, 12, k) : mezcla(LLEGA_DE, -6, suave(k)), sube: cierra ? 5 : otro ? 3 : mezcla(-3, 6, k), cae: cierra ? 0 : otro ? 3 : mezcla(-5, 0, suave(k)) };
  });
  const altoDelPodio = arriba + OCUPA.alto + 22, anchoDelPodio = derecha - izquierda + 92, dondeElPodio = vertical ? { x: 14, y: m.arriba + 130, ancho: m.ancho - 28, alto: tope - m.arriba - 170 } : { x: 60, y: 142, ancho: m.ancho - 120, alto: 440 };
  // En cada corte se mira de otro lado, y con una fila larga gira menos: la punta no se sale.
  const deVarios: readonly ((k: number) => Encuadre)[] = MIRAN.map(({ gira, sube, lente, cae }) => (k) => {
    const abre = Math.min(1, 200 / anchoDelPodio);
    return { mira: [(izquierda + derecha) / 2, altoDelPodio / 2, 0], ancho: anchoDelPodio, alto: altoDelPodio, en: dondeElPodio, lente, gira: mezcla(gira[0], gira[1], k) * abre, sube: mezcla(sube[0], sube[1], k), cae };
  });
  /** El nombre de cada uno y qué ganó, en su escalón. `px`, cuántos píxeles mide una unidad ahí. */
  const enSuEscalon = (c: Pincel, px: number): { readonly w: number; readonly letra: number; readonly premios: readonly (Acomodado | null)[]; readonly seLeen: boolean } => {
    const w = 84 * px - 10, letra = Math.min(...nombres.map((n) => medirLugar(c, n, { ancho: w - 10, max: Math.min(44, w * 0.2), renglones: 2 }).px));
    const premios = van.map((g) => (g.premio.trim() ? medirLugar(c, g.premio.trim(), { ancho: w - 10, max: letra * 0.72, renglones: 1 }) : null));
    return { w, letra, premios, seLeen: Math.min(...premios.map((x) => x?.px ?? Infinity)) >= PREMIO_SE_LEE };
  };
  /** La pancarta de quien pone los premios, atrás de todos. Con una persona no llega a su nombre, que en acostado va al costado, y al cerrar, con todo más chico, va
   * la tela sola (`TELA_AL_CERRAR`). */
  const marcaPuesta = marcaSuya && marcaASalvo(() => marcaSuya.plantar(p, uno
    ? { techo: CON_SU_PREMIO, premio: SU_PREMIO, z: 0, alta: 20, llega: MARCA_EN.una, tomas: deUno.slice(0, 2).map((encuadre, i): TomaDeLaMarca => ({ encuadre, de: i ? 0 : 0.4, x0: 0, x1: vertical ? m.ancho : 590, y0: vertical ? m.arriba : m.arriba - 20 })) }
    : { techo: arriba + CON_SU_PREMIO, z: Math.min(...escalones.map((e) => e.z)), alta: Math.min(58, 0.34 * anchoDelPodio), llega: Math.max(MARCA_EN.varias, ...escalones.map((e) => e.en)), brota: true, tomas: deVarios.map((encuadre, i): TomaDeLaMarca => ({ encuadre, de: i ? 0 : 0.6, x0: 0, x1: m.ancho, y0: m.arriba + ALTO_DEL_TITULO })) }));
  if (marcaPuesta) arena.escena.add(marcaPuesta.grupo);

  // Con una marca, quien quedaría detrás de su pancarta se para a un costado de su misma fila: no falta nadie y no se tapa ninguna cara.
  const lugares: LugarDeLaGente[] = [], ancho = Math.max(130, derecha - izquierda + 150), columnas = Math.ceil(ancho / 34);
  for (let f = 0; f < 3; f++) {
    const fila = Array.from({ length: columnas }, (_, i): LugarDeLaGente => ({ x: (i - (columnas - 1) / 2) * 40 + (f % 2) * 20, y: f * 20, z: -112 - f * 32 - (uno ? 0 : 60), talla: 0.82, penumbra: [0.15, 0.4, 0.6][f] ?? 0 })), estan = fila.filter((l) => !marcaPuesta?.tapa(l));
    // El más cercano al suyo donde se lo ve y no le toca el hombro a nadie.
    for (const l of fila.filter((q) => !estan.includes(q)).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))) {
      let va = l;
      for (let k = 1; va === l && k <= SE_CORREN; k++) for (const lado of [Math.sign(l.x) || 1, -Math.sign(l.x) || -1]) {
        const otro = { ...l, x: l.x + lado * k * PASO };
        if (va === l && estan.every((q) => Math.abs(q.x - otro.x) >= HOMBROS) && !marcaPuesta?.tapa(otro)) va = otro;
      }
      estan.push(va);
    }
    lugares.push(...estan);
  }
  const publico = armarGente(p, caras, lugares, s.ganaron.map((g) => g.persona)), papeles = armarPapelitos(p, 240), otros = armarPapelitos(p, 200), golpe = armarGolpe(p, COLOR.amarillo), pedazos = armarPedazos(p, foto);
  arena.escena.add(publico.grupo, papeles.malla, otros.malla, golpe.grupo, camara);
  camara.add(pedazos.malla);

  /** Comprobalo vos, el QR y si fue Oficial o Prueba, en una tarjeta blanca que pega en el segundo 0 de `t`. */
  const comprobar = (c: Pincel, x: number, y: number, w: number, h: number, t: number): void => {
    const e = pega(t);
    if (e <= 0) return;
    c.save();
    c.translate(x + w / 2, y + h / 2);
    c.scale(e, e);
    c.translate(-w / 2, -h / 2);
    for (const [corre, color] of [[14, "#a87b12"], [0, "#ffffff"]] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(0, corre, w, h, 30);
      c.fill();
    }
    if (!qr) {
      // El enlace no entra en un QR que se lea: queda dónde mirar, sin prometer cómo.
      const u = w > h ? 1 : 1.1, sello = s.oficial ? textos.oficial : textos.prueba, letra = medirLugar(c, "TINKAZO", { ancho: w - 80, max: 96 * u, renglones: 1 }).px, sitio = medirLugar(c, textos.sitio, { ancho: w - 80, max: 60, renglones: 1 }).px, sw = medidor(c)(sello) * 40 + 44, y0 = (h - (w > h ? 330 : 430)) / 2;
      llamita(c, w / 2 - 65, y0, 130);
      marca(c, w / 2 - (medidor(c)("TINKAZO") * letra) / 2, y0 + 130 + letra, letra, COLOR.tinta);
      if (h > w) escribir(c, textos.sitio, w / 2, y0 + 160 + letra + sitio, sitio, { color: "#c23a83", al: "center" });
      c.fillStyle = s.oficial ? COLOR.turquesa : COLOR.naranja;
      c.beginPath();
      c.roundRect((w - sw) / 2, y0 + (h > w ? 200 + letra + sitio : 160 + letra), sw, 64, 16);
      c.fill();
      escribir(c, sello, w / 2, y0 + (h > w ? 200 + letra + sitio : 160 + letra) + 46, 40, { color: COLOR.tinta, al: "center" });
      c.restore();
      return;
    }
    const acostada = w > h, lado = qr.width, hueco = (Math.min(w, h) - lado) / 2, tx = acostada ? hueco + lado + 2 : 34, tw = w - tx - 30;
    c.drawImage(qr, Math.round(acostada ? hueco : (w - lado) / 2), Math.round(acostada ? hueco : hueco - 8));
    // Dónde se comprueba va enorme: parada, adentro de la tarjeta, y acostada, arriba.
    let va = parrafo(c, medirLugar(c, textos.comprobalo, { ancho: tw, max: acostada ? 46 : 48, renglones: acostada ? 3 : 1 }), tx, acostada ? 84 : lado + hueco - 10, { color: COLOR.tinta });
    if (!acostada) {
      const sitio = medirLugar(c, textos.sitio, { ancho: tw, max: 70, renglones: 1 });
      escribir(c, textos.sitio, tx, va + sitio.px * 0.9, sitio.px, { color: "#c23a83" });
      va += sitio.px;
    }
    // Si fue Oficial o Prueba, siempre, y la marca.
    const sello = s.oficial ? textos.oficial : textos.prueba, px = 30, sw = medidor(c)(sello) * px + 32, sx = acostada ? tx : w - 34 - sw, sy = acostada ? va + 24 : h - 64, letra = Math.min(34, (tw - 60) / medidor(c)("TINKAZO")), my = acostada ? sy + 78 : h - 65;
    c.fillStyle = s.oficial ? COLOR.turquesa : COLOR.naranja;
    c.beginPath();
    c.roundRect(sx, sy, sw, 48, 13);
    c.fill();
    escribir(c, sello, sx + 16, sy + 35, px, { color: COLOR.tinta });
    llamita(c, tx, my, 50);
    marca(c, tx + 62, my + 25 + letra * 0.35, acostada ? letra : 32, COLOR.tinta);
    c.restore();
  };

  /** La tela sola, tan grande como entra en ese lugar, colgada de su borde de arriba. */
  const telaEn = (c: Pincel, { x0, x1, y0, y1 }: LugarDeLaTela, t: number): void => {
    const tela = marcaSuya?.tela;
    if (!tela) return;
    const r = tela.width / Math.max(1, tela.height), h = Math.min(y1 - y0, (x1 - x0) / r);
    laTelaSola(c, tela, (x0 + x1) / 2, y0 + h / 2, h * r, h, t);
  };
  const conUno = (c: Pincel, t: number): void => {
    const nombre = nombres[0] ?? "", premio = van[0]?.premio.trim() ?? "", cierra = t >= QR_EN;
    if (!cierra) {
      const x = vertical ? m.ancho / 2 : 900, w = vertical ? m.ancho - 60 : 660, base = vertical ? tope - (premio ? 92 : 20) : premio ? 560 : 620, n = medirLugar(c, nombre, { ancho: w, max: vertical ? 170 : 200, renglones: 2, alto: vertical ? 256 : 340 }), y = base - n.lineas.length * n.px * RENGLON;
      etiqueta(c, textos.gano, x - Math.min(w * 0.3, 190), y - 34, vertical ? 52 : 50, t - CAE_PARADO, { color: COLOR.magenta, tinta: COLOR.tinta, giro: -0.06 });
      nombreQueCae(c, n, x, y, t, NOMBRE_EN, { color: COLOR.amarillo, canto: "#a8480c" });
      if (premio) conPremio(c, premio, dibujos[0] ?? "sorpresa", x, base + 48, vertical ? 46 : 44, w - 40, t - NOMBRE_EN - 0.12);
      return;
    }
    telaEn(c, TELA_AL_CERRAR[vertical ? "vertical" : "horizontal"], t - QR_EN);
    const d = t - QR_EN, x = vertical ? 522 : 560, w = vertical ? 360 : 380, n = medirLugar(c, nombre, { ancho: w, max: 92, renglones: 3, alto: 230, entera: SE_LEE_ENTERO }), alto = n.lineas.length * n.px * RENGLON, y = (vertical ? 384 : 340) - alto / 2;
    etiqueta(c, textos.gano, x, y - 34, 38, d, { color: COLOR.magenta, tinta: COLOR.tinta, giro: -0.04 });
    n.lineas.forEach((linea, i) => golpeDeLetra(c, linea, x, y + (i + 0.8) * n.px * RENGLON, n.px, d - 0.04 * i, { color: COLOR.amarillo, canto: "#a8480c" }));
    if (premio) conPremio(c, premio, dibujos[0] ?? "sorpresa", x, y + alto + 42, 34, w, d - 0.1);
  };

  /** El título de los que ganaron: cuánto mide, dónde va y desde dónde queda libre abajo. */
  const tituloDeVarios = (c: Pincel, cuando: "podio" | "lista" | "cierre"): { readonly titulo: number; readonly x: number; readonly y: number; readonly y1: number } => {
    const titulo = medirLugar(c, textos.ganaron, { ancho: cuando === "podio" ? 640 : 420, max: { podio: 124, lista: 72, cierre: 56 }[cuando], renglones: 1 }).px, y = m.arriba + titulo * 0.8;
    return { titulo, x: !vertical && cuando === "cierre" ? 390 : m.ancho / 2, y, y1: y + titulo * 0.2 + 8 };
  };
  const conVarios = (c: Pincel, t: number, px: number): void => {
    const cuando = t >= QR_EN ? "cierre" : t >= LISTA_EN && listaDeAntes(c) ? "lista" : "podio", cierra = cuando !== "podio", d = cuando === "cierre" ? t - QR_EN + 0.1 : cuando === "lista" ? t - LISTA_EN + 0.1 : t, { titulo: entero, x: medio, y: arribaDeTodo } = tituloDeVarios(c, cuando);
    const cartas = cuando === "cierre" ? alCierre(c) : cuando === "lista" ? lista : null, tela = cierra ? marcaSuya?.tela : null, r = tela ? tela.width / Math.max(1, tela.height) : 1;
    // Cuántos más ganaron va al lado del título o, si es enorme, abajo. Nunca encima.
    const mas = textos.yMas(deMas), px2 = Math.max(26, entero * 0.32), wMas = deMas > 0 ? medidor(c)(mas) * px2 + px2 * 1.1 + 12 : 0;
    // Con las cartas adelante la pancarta queda a oscuras o tapada: la misma tela va limpia al lado del título.
    // Crece en el alto que las cartas dejan libre, y si a lo ancho no entra, la que cede es la letra del título: nunca falta.
    const baja = tela && cartas ? Math.min(BAJA_EL_TITULO, loQueSobra(cartas)) : 0, queda = (cuando === "cierre" && !vertical ? 740 : m.ancho - 40) - wMas - AL_LADO_DEL_TITULO, porAlto = r + 2 * SOBRESALE, deLetra = medidor(c)(textos.ganaron);
    const titulo = tela ? Math.min(entero, Math.max(0.6 * entero, (queda - 0.8 * entero * porAlto) / deLetra)) : entero, wT = deLetra * titulo, y = arribaDeTodo + baja / 2;
    const altoTela = tela ? Math.min(entero * 1.05 + baja, (queda - wT) / porAlto) : 0, wTela = tela ? altoTela * porAlto + AL_LADO_DEL_TITULO : 0, x = medio - wTela / 2;
    if (tela) laTelaSola(c, tela, x + (wT + wMas + wTela + AL_LADO_DEL_TITULO) / 2, y - entero * 0.33, altoTela * r, altoTela, d - 0.1);
    // Acostado y con el podio a todo el alto la pancarta no entra arriba de los premios: la tela va al lado del título, que queda en su lugar.
    if (!cierra && !vertical && !marcaPuesta) telaEn(c, { x0: x + wT / 2 + AL_LADO_DEL_TITULO, x1: m.ancho - 30, y0: m.arriba - 8, y1: m.arriba - 8 + ALTO_AL_LADO_DEL_TITULO }, t - MARCA_EN.varias);
    golpeDeLetra(c, textos.ganaron, cierra ? x - wMas / 2 : x, y, titulo, d, { color: COLOR.amarillo, canto: "#a8480c" });
    if (deMas > 0) etiqueta(c, mas, cierra ? x + wT / 2 + 6 : Math.min(m.ancho - 24 - wMas / 2, x + wT * 0.42), cierra ? y - titulo * 0.3 : y + titulo * 0.3 + px2, px2, d - (cierra ? 0.1 : 0.6), { color: COLOR.magenta, tinta: COLOR.tinta, giro: -0.05 });
    if (cartas) return enCartas(c, t - (cuando === "cierre" ? QR_EN : LISTA_EN), { ...cartas, y0: cartas.y0 + baja });
    // El nombre de cada uno, en su escalón, y qué ganó si ahí se llega a leer. Todos del mismo tamaño.
    const { w, letra, premios, seLeen } = enSuEscalon(c, px);
    van.forEach((_, i) => {
      const e = escalones[i];
      if (!e) return;
      const pie = new Vector3(e.x, e.alto, e.z + 25).project(camara), cx = ((pie.x + 1) / 2) * m.ancho, cy = ((1 - pie.y) / 2) * m.alto, k = pega(t - e.en - 0.04);
      if (k <= 0) return;
      const n = medirLugar(c, nombres[i] ?? "", { ancho: w - 10, max: letra, renglones: 2 }), q = seLeen ? premios[i] : null, h = n.lineas.length * n.px * RENGLON + (q ? q.px * 1.25 : 0) + letra * 0.5;
      c.save();
      c.translate(cx, cy + 2);
      c.scale(k, k);
      c.fillStyle = COLOR.noche;
      c.beginPath();
      c.roundRect(-w / 2 - 4, -4, w + 8, h + 12, 12);
      c.fill();
      c.fillStyle = COLOR.amarillo;
      c.beginPath();
      c.roundRect(-w / 2, 0, w, h, 10);
      c.fill();
      const fin = parrafo(c, n, 0, letra * 0.2, { color: COLOR.tinta, al: "center" });
      if (q) escribir(c, q.lineas[0] ?? "", 0, fin + q.px * 0.9, q.px, { color: "#6b2a10", al: "center", peso: 800 });
      c.restore();
    });
  };

  /** El retrato de cada uno, festejando sobre su color. Se dibuja una vez, cuando hace falta. */
  let retratos: HTMLCanvasElement[] | null = null;
  p.guardar({ dispose() { for (const x of retratos ?? []) x.width = x.height = 0; } });
  const retratar = (): HTMLCanvasElement[] => {
    const grande = lienzoNuevo(m.ancho, m.alto), escena = new Scene(), lente = new PerspectiveCamera(), sol = new DirectionalLight(0xfff4e2, 2.1), x = (m.ancho - RETRATO) / 2, y = (m.alto - RETRATO) / 2;
    sol.position.set(-60, 90, 130);
    escena.add(new HemisphereLight(0xffffff, 0x6a4a9a, 1.7), sol);
    const salen = van.map((g) => {
      const { grupo: quien, sala } = armarPersona(p, caras[g.persona] ?? null), { lienzo, c } = lienzoNuevo(RETRATO, RETRATO);
      if (sala) {
        sala.ganar(0);
        posar(sala, "quieto", 0.4, 0, { animo: "fiesta" });
        sala.fin();
      }
      escena.background = new Color(colorDePersona(caras[g.persona] ?? null));
      escena.add(quien);
      encuadrar(lente, m, { mira: [0, 41, 0], ancho: 43, alto: 43, en: { x, y, ancho: RETRATO, alto: RETRATO }, lente: 30, gira: -14, sube: 4 });
      p.pintar(grande.c, escena, lente, 0);
      escena.remove(quien);
      c.drawImage(grande.lienzo, x, y, RETRATO, RETRATO, 0, 0, RETRATO, RETRATO);
      return lienzo;
    });
    grande.lienzo.width = 0;
    return salen;
  };
  /** Las cartas de quienes ganaron, puestas en su lugar: cuánto miden, con qué letra van y cuánto del premio se lee. */
  const repartirCartas = (c: Pincel, z: Zona, columnas: number): Cartas => {
    const filas = Math.ceil(van.length / columnas), w = (z.ancho - AIRE * (columnas - 1)) / columnas, h = Math.min(z.tope, (z.y1 - z.y0 - AIRE * (filas - 1)) / filas), lado = Math.min(h - 12, w * (columnas > 1 && vertical ? 0.3 : 0.36)), tw = w - lado - 30;
    // Todos los nombres del mismo tamaño, y todos los premios también.
    const letraDe = (alto: number): number => Math.min(...nombres.map((n) => medirLugar(c, n, { ancho: tw, max: 44, renglones: 2, alto }).px)), entera = letraDe(h - 8), base = { ...z, columnas, w, h, lado, tw, letra: entera };
    if (!conQue) return { ...base, premios: null, enteros: true };
    for (let letra = entera; letra >= Math.min(entera, LETRA_DE_CARTA); letra -= 2) {
      const queda = nombres.map((n) => { const { px, lineas } = medirLugar(c, n, { ancho: tw, max: letra, renglones: 2 }); return h - 18 - lineas.length * px * RENGLON; });
      const px = Math.min(...van.map((g, i) => (g.premio.trim() ? medirLugar(c, g.premio.trim(), { ancho: tw, max: Math.min(36, letra * 0.85), renglones: 4, alto: queda[i] ?? 0 }, 800).px : Infinity)));
      if (px >= PREMIO_SE_LEE) return { ...base, letra, enteros: true, premios: van.map((g) => (g.premio.trim() ? medirLugar(c, g.premio.trim(), { ancho: tw, max: px, renglones: 4 }, 800) : null)) };
    }
    // No entran todos enteros: con la letra más chica que se lee, los renglones que caben.
    const letra = Math.min(entera, LETRA_DE_CARTA);
    return { ...base, letra, enteros: false, premios: van.map((g, i) => {
      if (!g.premio.trim()) return null;
      const n = medirLugar(c, nombres[i] ?? "", { ancho: tw, max: letra, renglones: 2 }), { px, lineas } = medirLugar(c, g.premio.trim(), { ancho: tw, max: PREMIO_SE_LEE, renglones: 99 }, 800), caben = Math.max(1, Math.floor((h - 18 - n.lineas.length * n.px * RENGLON) / (px * RENGLON)));
      return { px, lineas: lineas.length > caben ? [...lineas.slice(0, caben - 1), `${grafemas(lineas[caben - 1] ?? "").slice(0, -1).join("")}…`] : lineas };
    }) };
  };
  const conQue = van.some((g) => g.premio.trim());
  /** Con varios: una carta por persona, con su retrato, su nombre grande y lo que ganó. Si no se llega a leer, va su dibujo. */
  const enCartas = (c: Pincel, d: number, { x0, y0, ancho, columnas, w, h, lado, tw, letra, premios }: Cartas): void => {
    retratos ??= retratar();
    van.forEach((g, i) => {
      const f = Math.floor(i / columnas), enFila = Math.min(columnas, van.length - f * columnas), x = x0 + ancho / 2 + ((i % columnas) - (enFila - 1) / 2) * (w + AIRE), y = y0 + f * (h + AIRE) + h / 2, e = pega(d + 0.1 - i * 0.04), brinca = Math.abs(Math.sin((d * Math.PI) / PULSO + i * 0.4)) * 4;
      if (e <= 0) return;
      c.save();
      c.translate(x, y - brinca);
      c.scale(e, e);
      c.translate(-w / 2, -h / 2);
      for (const [corre, color] of [[7, COLOR.noche], [0, COLOR.amarillo]] as const) {
        c.fillStyle = color;
        c.beginPath();
        c.roundRect(0, corre, w, h, 18);
        c.fill();
      }
      const cara = retratos?.[i];
      if (cara) ponerMuneco(c, cara, 6, (h - lado) / 2, lado);
      const n = medirLugar(c, nombres[i] ?? "", { ancho: tw, max: letra, renglones: 2 }), suyo = premios?.[i], alto = n.lineas.length * n.px * RENGLON + (suyo ? 2 + suyo.lineas.length * suyo.px * RENGLON : 0);
      const fin = parrafo(c, n, lado + 18, (h - alto) / 2, { color: COLOR.tinta });
      if (suyo) parrafo(c, suyo, lado + 18, fin + 2, { color: "#6b2a10", peso: 800 });
      else if (g.premio.trim()) ponerPremio(c, premioSuelto(dibujos[i] ?? "sorpresa", 36), lado - 28, (h + lado) / 2 - 34);
      c.restore();
    });
  };
  /** El alto de su zona que las cartas no usan. */
  const loQueSobra = ({ y0, y1, h, columnas }: Cartas): number => {
    const filas = Math.ceil(van.length / columnas);
    return Math.max(0, y1 - y0 - filas * h - (filas - 1) * AIRE);
  };
  /** Con varios, las cartas del cierre, al lado del QR. */
  let cierre: Cartas | null = null, lista: Cartas | null = null;
  const alCierre = (c: Pincel): Cartas => {
    if (cierre) return cierre;
    const y0 = tituloDeVarios(c, "cierre").y1, van1 = repartirCartas(c, vertical ? { x0: 20, ancho: m.ancho - 40, y0, y1: tope - 414 - 72, tope: 150 } : { x0: 30, ancho: 740, y0, y1: tope, tope: 150 }, van.length > (vertical ? 3 : 4) ? 2 : 1);
    return (cierre = van1.enteros ? van1 : { ...van1, premios: null });
  };
  /** Y si ahí no entró lo que ganó cada uno, antes va una lista a pantalla llena donde sí se lee. */
  const listaDeAntes = (c: Pincel): Cartas | null => {
    if (!conQue || alCierre(c).premios) return null;
    return (lista ??= repartirCartas(c, { x0: vertical ? 20 : 40, ancho: m.ancho - (vertical ? 40 : 80), y0: tituloDeVarios(c, "lista").y1, y1: tope, tope: 240 }, van.length > (vertical ? 4 : 2) ? 2 : 1));
  };

  return {
    segundos: DURA.gana,
    armar: () => void (uno || (retratos ??= retratar())),
    dibujar(c, t) {
      const cierra = t >= QR_EN, d = t - QR_EN, pegoAlCaer = t - CAE_PARADO, remata = t - REMATE_EN;
      arena.mover(t, 1);
      arena.contra.intensity = 90_000 * (1.4 + 3 * Math.exp(-5 * t));
      ganadores.forEach((g, i) => {
        const e = escalones[i];
        if (e) g.mover(t - e.en, e.x, e.alto, e.z, Math.min(PULSO, e.en));
      });
      publico.mover(t, remata > 0 ? REMATE_EN - 0.1 : -0.2, remata > 0 ? 1.5 : 1);
      papeles.mover(t);
      otros.mover(remata);
      golpe.mover(0, uno ? 0 : 40, pegoAlCaer / 0.6);
      const nombre = t - NOMBRE_EN, [a, b] = temblor(pegoAlCaer, 7, 0.4), [a2, b2] = temblor(nombre, 5, 0.3), [a3, b3] = temblor(d, 4, 0.25), [a4, b4] = temblor(remata, 5, 0.3), tiembla = [a + a2 + a3 + a4, b + b2 + b3 + b4] as const;
      let px = 1;
      // Con una marca, la cámara se aleja lo justo mientras baja la pancarta. En el golpe es la de siempre.
      const toma = uno ? (cierra ? 2 : t >= 4 * PULSO ? 1 : 0) : Math.max(0, TOMAS_DEL_PODIO.filter((desde) => t >= desde - 1e-6).length - 1), desde = uno ? ([0, 4 * PULSO, QR_EN][toma] ?? 0) : (TOMAS_DEL_PODIO[toma] ?? 0);
      const hasta = uno ? ([4 * PULSO, QR_EN, DURA.gana][toma] ?? 0) : (TOMAS_DEL_PODIO[toma + 1] ?? QR_EN), mirar = (uno ? deUno : deVarios)[toma] ?? (uno ? deUno : deVarios)[0]!, encuadre = { ...mirar((t - desde) / (hasta - desde)), tiembla };
      marcaPuesta?.mover(t);
      // Con las cartas adelante, o al cerrar, la marca va una sola vez: la tela sola.
      const enLasCartas = !uno && (cierra || (t >= LISTA_EN && !!listaDeAntes(c)));
      if (marcaPuesta && (enLasCartas || cierra)) marcaPuesta.grupo.visible = false;
      px = encuadrar(camara, m, marcaPuesta ? marcaPuesta.con(toma, encuadre) : encuadre);
      pedazos.mover(t, camara);
      p.pintar(c, arena.escena, camara, 0.42, marcaPuesta?.puntas(camara));
      if (enLasCartas) {
        // El podio queda atrás, a oscuras: ahora se leen las cartas.
        c.fillStyle = "rgba(29,13,51,.72)";
        c.fillRect(0, 0, m.ancho, m.alto);
      }
      // La luz que barre a quien ganó.
      const barre = (t - 3 * PULSO) / 0.42;
      if (barre > 0 && barre < 1) {
        const x = mezcla(-0.4, 1.4, barre) * m.ancho, g = c.createLinearGradient(x - 130, 0, x + 130, 90);
        g.addColorStop(0, "rgba(255,240,190,0)");
        g.addColorStop(0.5, "rgba(255,240,190,.55)");
        g.addColorStop(1, "rgba(255,240,190,0)");
        c.save();
        c.globalCompositeOperation = "lighter";
        c.fillStyle = g;
        c.fillRect(0, 0, m.ancho, m.alto);
        c.restore();
      }
      if (uno) conUno(c, t);
      else conVarios(c, t, px);
      if (cierra) {
        if (vertical) {
          const n = medirLugar(c, textos.sitio, { ancho: 640, max: uno ? 104 : 84, renglones: 1 }), salta = remata > 0 ? 1 + 0.16 * Math.exp(-7 * remata) * Math.cos(remata * 24) : 1;
          c.save();
          c.translate(m.ancho / 2, tope - 414);
          c.scale(salta, salta);
          golpeDeLetra(c, textos.sitio, 0, 0, n.px, d - 0.04, { canto: COLOR.magenta });
          c.restore();
          comprobar(c, 40, tope - 392, 640, 392, d);
        }
        else comprobar(c, m.ancho - 40 - 440, 40, 440, 640, d);
      }
      // El golpe: un destello corto que deja ver a quien ganó.
      if (t < 0.12) {
        c.globalAlpha = 0.8 * (1 - t / 0.12);
        c.fillStyle = "#fff2c9";
        c.fillRect(0, 0, m.ancho, m.alto);
        c.globalAlpha = 1;
      }
    },
  };
}

/** La tela de la marca colgada de su travesaño, sin los palos, con su medio en `x` e `y`: la misma que se vio plantada. Pega en el segundo 0 de `t`. Si no se puede pintar, el cuadro sigue sin ella. */
function laTelaSola(c: Pincel, tela: HTMLCanvasElement, x: number, y: number, w: number, h: number, t: number): void {
  c.save();
  try {
    pintarLaTelaSola(c, tela, x, y, w, h, t);
  } catch {
    /* es un adorno */
  } finally {
    c.restore();
  }
}
function pintarLaTelaSola(c: Pincel, tela: HTMLCanvasElement, x: number, y: number, w: number, h: number, t: number): void {
  const e = pega(t);
  if (e <= 0) return;
  c.translate(x, y);
  c.scale(e, e);
  // Lo que mide una unidad de la plantada.
  const u = h / 26;
  c.fillStyle = "rgba(10,5,24,.45)";
  c.fillRect(-w / 2 + 0.8 * u, -h / 2 + 1.6 * u, w, h);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(tela, -w / 2, -h / 2, w, h);
  const madera = c.createLinearGradient(0, -h / 2 - 1.8 * u, 0, -h / 2 + 0.8 * u);
  for (const [k, color] of [[0, "#7c4726"], [0.3, "#d69a66"], [0.62, "#a9693a"], [1, "#5f3419"]] as const) madera.addColorStop(k, color);
  c.fillStyle = madera;
  c.fillRect(-w / 2 - 3 * u, -h / 2 - 1.8 * u, w + 6 * u, 2.6 * u);
  for (const lado of [-1, 1]) {
    // El lazo que la ata y la punta de su color.
    c.fillStyle = COLOR.naranja;
    c.fillRect(lado * (w / 2 - 3 * u) - 0.8 * u, -h / 2 - 2.1 * u, 1.6 * u, 4 * u);
    c.fillStyle = lado < 0 ? COLOR.magenta : COLOR.turquesa;
    c.beginPath();
    c.arc(lado * (w / 2 + 3.2 * u), -h / 2 - 0.5 * u, 2.4 * u, 0, 2 * Math.PI);
    c.fill();
  }
}

/** Lo que ganó: su dibujo en chico y su nombre, juntos y centrados. Pegan en el segundo 0 de `t`. */
function conPremio(c: Pincel, texto: string, dibujo: Dibujo, x: number, y: number, px: number, ancho: number, t: number): void {
  const e = pega(t);
  if (e <= 0) return;
  const lado = Math.round((px * 1.5) / 18) * 18, n = medirLugar(c, texto, { ancho: ancho - lado - 10, max: px, renglones: 2, alto: px * 2.1 }), w = Math.max(...n.lineas.map((l) => medidor(c)(l) * n.px));
  c.save();
  c.translate(x, y);
  c.scale(e, e);
  ponerPremio(c, premioSuelto(dibujo, lado), Math.round(-(w + lado + 10) / 2), Math.round(-lado / 2));
  n.lineas.forEach((l, i) => conCuerpo(c, l, -(w + lado + 10) / 2 + lado + 10, n.px * 0.35 + (i - (n.lineas.length - 1) / 2) * n.px * RENGLON, n.px, { al: "left", canto: COLOR.magenta }));
  c.restore();
}

/** La foto en pedazos, pegada a la cámara: en el golpe salen todos volando hacia quien mira. */
function armarPedazos(p: Plato, foto: HTMLCanvasElement): { readonly malla: Mesh; mover(t: number, camara: PerspectiveCamera): void } {
  const { ancho, alto } = p.medida, LADO = 80, columnas = Math.ceil(ancho / LADO), filas = Math.ceil(alto / LADO), N = columnas * filas, uv: number[] = [], indice: number[] = [], pos = new Float32Array(N * 12);
  for (let j = 0; j < filas; j++) for (let i = 0; i < columnas; i++) {
    const [a, b, c, d] = [i / columnas, (i + 1) / columnas, 1 - j / filas, 1 - (j + 1) / filas], n = (j * columnas + i) * 4;
    uv.push(a, c, b, c, b, d, a, d);
    indice.push(n, n + 3, n + 2, n, n + 2, n + 1);
  }
  const imagen = p.guardar(new CanvasTexture(foto)), g = p.guardar(new BufferGeometry()), puntos = new BufferAttribute(pos, 3), malla = new Mesh(g, p.guardar(new MeshBasicMaterial({ map: imagen, side: DoubleSide })));
  imagen.colorSpace = SRGBColorSpace;
  g.setAttribute("position", puntos);
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(indice);
  malla.frustumCulled = false;
  const v = new Vector3(), eje = new Vector3(), LEJOS = 60;
  let iba = Infinity;
  return {
    malla,
    mover(t, camara) {
      // La escena se puede armar y repasar antes de que la foto exista: al empezar de verdad se vuelve a leer.
      if (t < iba) imagen.needsUpdate = true;
      iba = t;
      malla.visible = t < 0.9;
      if (!malla.visible) return;
      // En el primer cuadro tapa justo lo que se ve.
      const h = 2 * LEJOS * Math.tan((camara.fov * Math.PI) / 360), w = (h * ancho) / alto, cw = w / columnas, ch = h / filas, k = Math.max(0, t - 1 / 30), v0 = camara.view;
      malla.position.set(v0 ? (v0.offsetX / ancho) * w : 0, v0 ? (-v0.offsetY / alto) * h : 0, 0);
      for (let i = 0; i < N; i++) {
        const x = ((i % columnas) + 0.5) * cw - w / 2, y = h / 2 - (Math.floor(i / columnas) + 0.5) * ch, r = Math.hypot(x, y) || 1, empuje = (26 + 46 * azar(i, 97)) * k, giro = k * (4 + 9 * azar(i, 98)) * (i % 2 ? 1 : -1);
        eje.set(azar(i, 95) - 0.5, azar(i, 96) - 0.5, azar(i, 99) - 0.5).normalize();
        [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([a = 0, b = 0], q) => {
          v.set((a * cw) / 2, (b * ch) / 2, 0).applyAxisAngle(eje, giro);
          puntos.setXYZ(i * 4 + q, v.x + x + (x / r) * empuje, v.y + y + (y / r) * empuje - 30 * k * k, v.z - LEJOS + (24 + 62 * azar(i, 94)) * k);
        });
      }
      puntos.needsUpdate = true;
    },
  };
}
