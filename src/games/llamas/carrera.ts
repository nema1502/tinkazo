import { temporadaDe } from "../temporada";
import { guirnaldas } from "../navidad-pixi";
import { crearNavidad2D } from "./carrera-navidad-2d";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import { auditaCon, currentPace, elMotor, motionReduced, paceFactor, params } from "../../state";
import { conSalidaA2D, esDePrueba } from "../permite3d";
import { pasoIntermedio } from "../en-hora";
import { mostrarAlVideo } from "../para-el-video";
import type { Nivel3D } from "../tres/calidad";
import { rearmarUnaVez } from "../tres/rearmar";
import { hospedar, type Huesped } from "../tres/fiesta/huesped";
import { cerrarLaFiesta } from "../tres/fiesta/puente";
import { anotarSalida, type MotivoSalida } from "../tres/salida-2d";
import { ajustarEnRenglones, nivelDeTodos } from "../nombres";
import { colorDeNombre } from "../pixi/foco-vista";
import { crearJuego, minimoPx, planNombres, type Caja, type DefJuego, type FocoPunto, type Kit, type Lanzador, type Nivel, type Textos, type Zona } from "../pixi/kit";
import { anfitrionTinkazo } from "../pixi/kit/anfitrion";
import { caraDelShow, conMundo } from "../cara";
import { CREAM, INK, YELLOW, contorno, hash, mountPixi } from "../pixi/stage";
import { placaDelShow } from "../placas";
import { TAM3D, ZC, camara3D, type Borla3D, type Corredora3D, type Efecto3D, type Entrada3D, type Fabrica3D, type Geometria3D, type Relevo, type SolidoDibujado, type Valla3D, type Vista3D, type ZonaSuelo } from "./carrera-3d-mapa";
import { cambiosDeCara, caraEn, cuantoCara, ponerCaras, quienDeCara } from "./carrera-cara";
import { armarEtiqueta, olvidarEtiqueta, ponerEtiqueta as ponerFicha, type AspectoFicha, type Etiqueta, type EstiloFicha } from "./carrera-etiqueta";
import { formaEn, nivelesDe, type NivelesCarrera } from "./carrera-nombre-nivel";
import { finalChipDecision, startChipShows } from "./carrera-final-fichas";
import { cajaDe3D, carreraCuerpoGanador, carreraEstadoGanador } from "./carrera-cierre-auditor";
import { brincoEnPantalla, despejarEnCierre, escalaDeCapa, reservaDeNombre, saltoActualEn, saltoFestejoEn, type Brinco } from "./carrera-zoom-final";
import { ALTO_FESTEJO, LLEGADA_ANTES, RAMPA_CARTEL, acercaEnLaPista, cajaFinal2D, cercaALaHora, correnPorSegundo, crearCamara3D, grupoFinal2D, zoomDeCaja, zoomFinal2D, type Camara3D, type CercaDeLaPista, type Puesto } from "./carrera-camara";
import { unir } from "../pixi/encuadre";
import { alturaDeFrente, asomaDeFrente, formaDeFrente, libreDeFrente, lugaresDeFrente, techoDeFrente } from "./carrera-fichas-frente";
import { INTERLINEA, tarjetaApaisada, tarjetaRetrato, type DisenoTarjeta } from "./carrera-tarjeta";
import { relatoQueCede } from "./carrera-relato";
import { tiemposFoco } from "../pixi/foco";
import { enLaFoto, encendidosEn, estadoFoto, franjasDeLaFoto, horaDeLaEscena, quienesSeEncienden, type EstadoFoto } from "./foto-de-llegada";
import { ECHADA_DUR, FONDO_CARTEL, arribaDelCartel, carrilesDe, hudDe, vistaDelCorral, type Carriles, type Forma, type Pantalla } from "./carrera-forma";
import { formaDelGrupo } from "./carrera-filas";
import { ANTES_DEL_CARTEL, ECHADA_VISIBLE, LLEGADA_TARDE, apareceTanda, crearCaminata, enTanda, ubicarTandas, type Caminata } from "./carrera-caminata";
import { BAJA, picnicDe, tendido, type Picnic } from "./carrera-picnic";
import { CUERPO } from "./carrera-marcha";
import { ENSANCHE, SALTO_MEDIO } from "./carrera-obstaculos";
import { crearVistaObstaculos } from "./carrera-obstaculos-vista";
import { crearTrayectorias, type Posicion } from "./carrera-trayectorias";
import { bordesDelMundo } from "./carrera-bordes";
import { finDeLaSiembra, sembrarRocas, type Roca } from "./carrera-rocas";
import { crucesDe, descartarPiedritas, elegirTropiezo, MARCA_TROPIEZO, PIEDRITA_COLOR, piedritaEn, sembrarPiedritas, victimaDelTropiezo, type Tropiezo } from "./carrera-piedritas";
import { RECTA, alfabetico, planCarrera, type Datos, type EscenaCarrera } from "./carrera-show";
import { pisaA, metida, sitioLibre, RENGLONES_MAX, type CajaF } from "./carrera-fichas";
import { PESO_MANDA, PESO_MARCADA, crearFichas3D, esperaAlCartel, mandoDeFicha, nombreAlCostado, pesoDeFicha, seguirPrimera, type FichaPedida, type Fija } from "./carrera-fichas-3d";
import { PASOS_POR_SEGUNDO, estadoNuevo, pasoDe, pasoFicha, type EstadoFicha } from "./carrera-fichas-mov";
import { crearLlamaAguayo } from "./llama-aguayo";
import { cintaEn, puntoDeLaCinta, queLaToca, type Hocico } from "./carrera-cinta";
import type { Edicion } from "./carrera-edicion";
import { FICHA_ECHADA, luzDe } from "./carrera-luz";
import { cuantosSiguen, despedida, palabraDibujada, sigueEn } from "../vineta/chau";
import { lugarDeVineta, type LugarDeVineta } from "../vineta/lugar";
import { vinetaEn } from "../vineta/reglas";
import { cintaALaHora, filaDe, gestosEn, NO_PASA_ALFA, nombraAOtra, quienSenala, rinconDeLaFila, ROSADO_CLARO, seApagaEn, tarjetaDeTanda, vinetasDeLaCarrera, vistaConVineta } from "./carrera-salida";
import { crearSalidas } from "./carrera-salida-vista";
import { TEXTOS_CARRERA } from "./carrera-textos";
import { MARCA_PORTON, type Tanda } from "./carrera-tandas";
import type { Terreno } from "./carrera-tiempos";
import { BORLA_RADIO, LLAMA_ALTO, LLAMA_COLA, LLAMA_HOCICO, LLAMA_LARGO, PELAJES, crearBorla, crearLlama, crearManta, type Llama, type Momento } from "./llama";
import { Odometro, type Andar, type Muestra } from "./llama-marcha";

/**
 * La carrera de llamas, sobre el kit (`pixi/kit`). El show es puro
 * (`carrera-show.ts`) y esta escena es una función de la hora del juego: el
 * kit lleva el reloj, la cámara con sus cinco arcos, el relator, el golpe y el
 * foco.
 *
 * Lo que se ve, sin leer (regla del niño, `docs/juegos.md`):
 *
 * - **Hacia dónde**: todo corre de izquierda a derecha, siempre. La cinta de
 *   arriba muestra el camino entero con sus terrenos, la bandera de la meta
 *   al final y, como cursor, la cara de quien va adelante.
 * - **Cuánto falta**: el cursor en la cinta, los postes que pasan, el suelo de
 *   cada terreno y, al final, el arco de la meta que se acerca.
 * - **Quién va adelante**: la de más a la derecha, con la borla amarilla (el
 *   único objeto que cambia de dueña) y la única ficha grande.
 * - **Qué pasó**: la que se echa se echa en el cuerpo (patas plegadas y polvo),
 *   sin perder su color, y quien la montaba tiende su aguayo y arma su picnic
 *   ahí mismo, con su nombre.
 */

/** Lo que asoman el borde y la sombra de la ficha amarilla (`ponerEtiqueta`), en el espacio de la ficha. */
const BORDE_AMARILLA = 4;
/** Dónde va la primera en la pantalla en la carrera nueva, en fracción del ancho (entre 0,62 y 0,82 según corre). */
const AIRE = 0.72;
/** Quien ya pasó su tanda, con la cara nueva del show: el amarillo es solo de quien ganó. */
const PASO = 0x22cdbb;
/** Los colores de los tejidos del arco y de su cinta, en dos dimensiones. Sin amarillo, que es de quien gana. */
const TEJIDO = [0xf0388f, 0xfff3df, 0x12a594, 0xfff3df, 0xff7a1a, 0xfff3df, 0x6c4ce0, 0xfff3df];
/** Hasta dónde baja la tarjeta de nombres en un celular parado: ahí empieza el relato, un poco debajo de la zona del juego. */
const SOBRE_EL_RELATO = 30;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const ease = (v: number): number => {
  const x = clamp01(v);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
};

interface Corredora {
  persona: number;
  llama: Llama;
  raiz: Container;
  etiqueta: Etiqueta;
  fase: number;
  usada: boolean;
}

function crearEscena(k: Kit, d: Datos, navidad: boolean, fabrica3d: Fabrica3D | null, edicion: Edicion | null) {
  const S = k.S;
  const cam = k.cam;
  // La luz del tema (`carrera-luz.ts`): de día en el claro, el atardecer de siempre en el oscuro. Solo colores; el plan no la lee.
  // Una edición trae la suya (`carrera-edicion.ts`), en los dos temas.
  const luz = edicion?.luz ?? luzDe(S.dark ? "oscuro" : "claro");
  const TERRENO_COLOR = luz.terreno;
  const TERRENO_ACENTO = luz.acento;
  // Los nombres se leen siempre: nada de desenfoque en los acercamientos (con 8 la escena quedaba borrosa un segundo).
  cam.noBlur();
  const names = d.names;
  const formasN = planNombres(names).formas;
  const pant = (): Pantalla => {
    const p = k.pantalla();
    return { w: p.w, h: p.h, u: p.k, retrato: p.retrato, top: p.top, bottom: p.bottom };
  };
  let P = pant();

  /* ----------------------------------------------------------------- capas */
  const cielo = new Container();
  const cieloFijo = new Graphics();
  const montes: Graphics[] = [new Graphics(), new Graphics(), new Graphics()];
  cielo.addChild(cieloFijo, ...montes);
  S.bg.addChild(cielo);
  const mundo = new Container();
  const suelo = new Graphics();
  const marcas = new Container();
  const porton = new Graphics();
  // La raya del frente (carrera nueva): una línea de luz en el hocico de la primera, debajo de las llamas.
  const raya = new Graphics();
  // Las estelas (carrera nueva): rayitas de velocidad detrás de cada llama que corre, para que se lea hacia dónde van sin leer.
  const estelas = new Graphics();
  // Los obstáculos de la recta (`carrera-obstaculos.ts`): piedras que caen y viento, debajo de las llamas. La valla es fija y va en las marcas.
  const obstaculosG = new Graphics();
  const corredoras = new Container();
  corredoras.sortableChildren = true;
  const borlaCapa = new Container();
  const etiquetas = new Container();
  // Las fichas se ordenan: la amarilla de quien va adelante arriba de todas, y la de quien se acaba de echar arriba de las comunes.
  etiquetas.sortableChildren = true;
  /** Los aguayos de quienes se quedaron de picnic, en dos dimensiones. */
  const picnicG = new Graphics();
  /** La cinta del arco de la fiesta, en dos dimensiones: por delante de las llamas, que llegan a ella. */
  const cintaMeta = new Graphics();
  mundo.addChild(suelo, marcas, porton, raya, estelas, picnicG, obstaculosG, corredoras, cintaMeta, borlaCapa, etiquetas);
  S.scene.addChild(mundo);
  // El árbol, las luces de la recta y la nieve (`carrera-navidad-2d.ts`): justo encima del suelo y en el cielo, debajo de todo lo demás.
  const fiesta = navidad ? crearNavidad2D({ cielo, mundo, suelo }, S.dark) : null;
  const lugar2D = edicion?.mundo2D?.({ cielo, mundo, suelo }) ?? null;
  const hud = new Container();
  // La foto de llegada cuando no hay 3D (`franjasDeLaFoto`): encima de la escena y debajo de todo lo que se lee.
  const fotoG = new Graphics();
  S.hud.addChild(fotoG, hud);

  /** Los momentos de la recta que miran el auditor y las fotos del prototipo 3D. */
const HORAS_Q = [0.25, 0.5, 0.7, 0.88, 1];
/** Cuántas de las que cruzan detrás de quien gana protege la cámara debajo del cartel, además de ella: con más, el golpe no llega a su acercamiento (`audit-emocion`). */
const PROTEGE_DETRAS = 1;
/**
 * Cuánto se agranda la caja de un letrero del 3D (SALIDA, META) para las fichas de nombre, en altos de ficha: a los costados y arriba y abajo. El letrero cruza
 * la pantalla, y hacia dónde va lo mira `carrera-fichas-3d.ts`: esto es solo el aire que se le deja.
 */
const MARGEN_LETRERO_X = 0.5;
const MARGEN_LETRERO_Y = 0.3;

/** La vista 3D (carrera-3d.ts), que se ve por defecto en los equipos que pueden (`?motor=3d` solo la fuerza): si está, dibuja el estadio y las llamas; las fichas, la cinta y el cartel siguen siendo de acá. */
  let tres: Vista3D | null = null;
  let huesped: Huesped<Entrada3D> | null = null;
  /** La cámara del 3D (`carrera-camara.ts`): se arma con la pantalla de ahora y se rearma si cambia. */
  let director3D: Camara3D | null = null;
  /** La hora de juego en que cayó el golpe (`null` mientras no cae): la cámara pasa de la foto al festejo ahí. */
  let golpeEn: number | null = null;

  /* ------------------------------------------------------------- geometría */
  const nombrePx = (): number => k.letra("nombre");
  const medidor = S.text("", { fontSize: 20, fontWeight: "800", fill: CREAM });
  medidor.visible = false;
  const cache = new Map<string, number>();
  const ancho = (s: string, px: number): number => {
    const clave = `${px.toFixed(1)}|${s}`;
    let v = cache.get(clave);
    if (v === undefined) {
      medidor.style.fontSize = px;
      medidor.text = s;
      v = medidor.width;
      cache.set(clave, v);
    }
    return v;
  };
  /** En el cartel de la salida cada una va como va a correr: la sala busca ese mismo nombre en la pista. */
  const enCartel = (i: number): string => formasN[i]?.[2] ?? "";
  // El nivel de los nombres de todas cambia solo cuando cambia cuántas siguen en carrera: horas que el plan ya conoce (`carrera-nombre-nivel.ts`).
  // Con cada pantalla se mide además cuál es el más largo que entra: el nombre típico de la lista en `lugarFicha`.
  let niveles: NivelesCarrera = nivelesDe(d);
  /** Lo más ancha que puede ser la letra de una ficha: en un celular, dos quintos de la pantalla; en el proyector, una ficha de veintitantas letras. */
  const lugarFicha = (): number => (P.retrato ? 0.4 * P.w : 13.5 * nombrePx());
  const enRenglones = new Map<string, string>();
  /** El nombre de la persona `i` en un nivel. Uno larguísimo va en dos renglones: no baja a los demás. */
  const textoDe = (i: number, nivel: Nivel): string => {
    const s = formasN[i]?.[nivel - 1] ?? "", lugar = lugarFicha();
    const clave = `${lugar.toFixed(0)}|${s}`;
    let v = enRenglones.get(clave);
    if (v === undefined) {
      v = ajustarEnRenglones(s, lugar, (x) => ancho(x, nombrePx()), 1).lineas.join("\n");
      enRenglones.set(clave, v);
    }
    return v;
  };

  let forma: Forma;
  /** La fila de cada lugar del grupo según el carril, de `formaDelGrupo`: se renueva con la forma en cada geometría. */
  let filaDeLugar: readonly number[] = [];
  let carr: Carriles;
  let F0 = 0;
  let Xs = 0;
  let metaX = 0;
  let nombreW = 0;
  let gateX = 0;
  let arenaX = 0;
  let formaArena: Forma | null = null;
  /** Cuánto mide un cuerpo en la pantalla: la unidad del modelo, el 3,9 % del ancho (una llama del estadio de 1920). */
  const cuerpoPx = (): number => CUERPO * ENSANCHE * RECTA * P.w;
  function medirGeometria(): void {
    P = pant();
    const px = nombrePx();
    nombreW = 0;
    niveles = nivelesDe(d, Math.max(2, nivelDeTodos(formasN, lugarFicha(), (s) => ancho(s, px))) as Nivel);
    // El ancho de las fichas, con un poco de aire para la ficha amarilla, que es más grande.
    for (const g of d.gente) nombreW = Math.max(nombreW, ancho(textoDe(g, niveles.tope), px) * 1.15);
    const grupo = formaDelGrupo({ P, d, nombrePx: px, nombreW, cuerpoPx: cuerpoPx() });
    forma = grupo.forma;
    filaDeLugar = grupo.filaDeLugar;
    // El grupo ocupa su distancia de verdad (`carrera-orden.ts`), no los casilleros de la flecha: el largo y dónde va el frente salen de ahí.
    forma.profundidad = Math.max(0, d.gente.length - 1) * d.orden.entrePuestos * cuerpoPx();
    const sobraGrupo = forma.arriba ? nombreW / 2 + forma.largo / 2 : nombreW + forma.largo;
    forma.ancla = Math.max(0.5 * P.w, Math.min(0.8 * P.w, forma.profundidad + sobraGrupo + 0.03 * P.w));
    carr = carrilesDe(P, d.lanes.length, px);
    F0 = -(60 * P.u + LLAMA_HOCICO * forma.esc);
    Xs = F0 + d.distAbre * P.w;
    metaX = Xs + RECTA * P.w + LLAMA_HOCICO * carr.esc;
    // Con tandas: el portón queda justo atrás del corral y la tanda que corre espera más atrás, en un grupo apretado sin nombres (están en el cartel).
    // En el celular la tanda que corre va debajo de su tarjeta de nombres: el grupo empieza donde ella termina (lo resuelve `ubicarTandas`).
    const hTarjeta = P.retrato && d.tandas.length ? Math.max(...d.tandas.map((h) => disenoTarjetaRetrato(alfabetico(names, h.miembros)).h)) : 0;
    const ub = ubicarTandas({ P, forma, F0, tam: d.tandas.length ? Math.max(...d.tandas.map((h) => h.miembros.length)) : 1, nombreW, hTarjeta });
    gateX = ub.gateX;
    if (d.tandas.length) {
      formaArena = ub.formaArena;
      arenaX = ub.arenaX;
    }
  }
  medirGeometria();
  const heatDe = new Map<number, number>();
  d.tandas.forEach((h, i) => h.miembros.forEach((m) => heatDe.set(m, i)));
  /** La caminata de las que pasan (`carrera-caminata.ts`): se arma de nuevo cuando cambia el tamaño de la pantalla. */
  let caminata: Caminata | null = null;
  const caminataDe = (): Caminata | null => {
    if (!formaArena || !d.tandas.length) return null;
    caminata ??= crearCaminata(d.tandas, {
      cuerpo: cuerpoPx(), arena: formaArena, arenaX, gateX, escCorral: forma.esc, retrato: P.retrato,
      corral: (persona) => corralDe(persona) ?? { x: F0, y: forma.yPie(0) },
      // Por dónde entra cada una al corral sin tocar a ninguna de las que ya pasaron: mira sus lugares y de qué lado de su fila va.
      lugar: (persona, t) => trayectorias.sinCaminata(persona, t),
      frente: (t) => trayectorias.frente(t),
      abre: d.tAbre,
      subfila: (persona) => trayectorias.signoDe(persona) * trayectorias.delta(),
    }, { llegarAntesDe: d.tSalida + LLEGADA_TARDE - 0.1 });
    return caminata;
  };
  const corralMemo = new Map<number, { x: number; y: number } | null>();
  const corralDe = (persona: number): { x: number; y: number } | null => {
    if (!corralMemo.has(persona)) corralMemo.set(persona, lugarEnGrupo(persona, d.tSalida));
    return corralMemo.get(persona) ?? null;
  };
  /** El lugar de cada llama en el grupo y en la recta, puro (`carrera-trayectorias.ts`): la geometría se lee en cada llamada, porque cambia con la pantalla. */
  const trayectorias = crearTrayectorias(d, {
    get F0() {
      return F0;
    },
    get Xs() {
      return Xs;
    },
    get ancho() {
      return P.w;
    },
    get cuerpo() {
      return cuerpoPx();
    },
    get forma() {
      return forma;
    },
    get filaDeLugar() {
      return filaDeLugar;
    },
    get carr() {
      return carr;
    },
    get caminata() {
      return caminataDe();
    },
    get piedritas() {
      return listaPiedritas();
    },
    get tropiezo() {
      return tropiezoDe();
    },
  });
  /** La lista de rocas y matas de la siembra nueva, armada una vez por geometría: la instancia el 3D y la pinta el 2D. */
  let rocasCache: Roca[] | null = null;
  /** Las piedritas que se saltan (`carrera-piedritas.ts`), armadas junto con las rocas. */
  let piedritasCache: Roca[] = [];
  /**
   * Mientras se siembra, lo que las trayectorias ven como piedritas: ninguna mientras se siembran las rocas (que se descartan contra el
   * camino sin brincos) y las candidatas mientras se mira quién las pisa sin saltar. Así la siembra nunca se llama a sí misma.
   */
  let piedritasEnSiembra: Roca[] | null = null;
  const listaPiedritas = (): Roca[] => {
    if (piedritasEnSiembra) return piedritasEnSiembra;
    listaRocas();
    return piedritasCache;
  };
  /**
   * Quién tropieza y en qué tramo de piedras: de la semilla y del plan, una vez por ronda (`victimaDelTropiezo`). La pantalla solo ubica su
   * piedrita, así que cambiar el tamaño de la ventana no la vuelve a elegir.
   */
  const victimaTropiezo = victimaDelTropiezo({ semilla: d.semillaRocas, tramos: d.tramos, gente: d.gente, cae: (p) => d.tiempos.cae.get(p) ?? Infinity });
  /** El tropiezo de la carrera en esta pantalla (`elegirTropiezo`), ubicado con las piedritas: mientras se siembra no hay ninguno. */
  let tropiezoCache: Tropiezo | null = null;
  const tropiezoDe = (): Tropiezo | null => {
    if (piedritasEnSiembra) return null;
    listaRocas();
    return tropiezoCache;
  };
  /** La piedrita del tropiezo a la hora `t`, para el 3D (que no la tiene entre las fijas): quieta hasta el tropiezo y después despedida. */
  const piedritaMovil = (t: number): { x: number; y: number; a: number; b: number; alto: number; giro: number } | null => {
    const tz = tropiezoDe();
    const r = tz ? listaPiedritas()[tz.piedrita] : undefined;
    if (!tz || !r) return null;
    const p = piedritaEn(r, tz, tz.piedrita, t, forma.altoFila);
    return { x: p.x, y: p.y, a: r.a, b: r.b, alto: r.alto, giro: p.giro };
  };
  const listaRocas = (): Roca[] => {
    if (rocasCache) return rocasCache;
    piedritasCache = [];
    tropiezoCache = null;
    if (!d.tramos.some((tr) => tr.terreno === "piedras" || tr.terreno === "cuesta")) return (rocasCache = []);
    piedritasEnSiembra = [];
    const zonas = d.tramos.map((tr, i) => ({ desde: i === 0 ? 0 : xDeT(tr.t0), hasta: xDeT(tr.t1), tipo: tr.terreno }));
    const filasY = Array.from({ length: forma.filas }, (_, f) => forma.yPie(f));
    rocasCache = sembrarRocas({
      semilla: d.semillaRocas,
      zonas,
      filasY,
      y0: forma.y0, y1: forma.y1,
      huella: { atras: 36 * forma.esc * TAM3D, adelante: 38 * forma.esc * TAM3D, medio: (13 * forma.esc * TAM3D) / ZC, alto: 100 * forma.esc * TAM3D },
      cuerpo: cuerpoPx(),
      esc: forma.esc,
      muestras: trayectorias.muestras(d.tSalida, finDeLaSiembra(d), 1 / 30),
      echadas: d.tiempos.echadas.map((e) => ({ quien: e.quien, t: e.t })),
      bandas: trayectorias.bandas(),
    });
    // Las piedritas: una por fila en cada tramo de piedras; se tira la que alguien pisaría sin saltar (la que se echa encima, la que ya
    // pasa a su carril), mirando el camino con los brincos puestos.
    const candidatas = sembrarPiedritas({
      semilla: d.semillaRocas, zonas, filasY, esc: forma.esc, cuerpo: cuerpoPx(), profundidad: forma.profundidad,
      velocidades: d.tramos.map((tr, i) => ((zonas[i]?.hasta ?? 0) - (zonas[i]?.desde ?? 0)) / Math.max(1e-9, tr.t1 - tr.t0)),
    });
    piedritasEnSiembra = candidatas;
    const conBrincos = trayectorias.muestras(d.tSalida, finDeLaSiembra(d), 1 / 30);
    piedritasCache = descartarPiedritas(candidatas, conBrincos);
    // El tropiezo: el de la víctima del plan, en la piedrita de su fila de ese tramo, si en esta pantalla la cruza. Sacar piedritas solo saca
    // sus brincos: las muestras sirven.
    tropiezoCache = elegirTropiezo(
      { semilla: d.semillaRocas, piedritas: piedritasCache, rocas: rocasCache, altoFila: forma.altoFila, muestras: conBrincos, desde: d.tSalida, paso: 1 / 30, victima: victimaTropiezo },
      crucesDe(piedritasCache, conBrincos, d.tSalida, 1 / 30),
    );
    piedritasEnSiembra = null;
    return rocasCache;
  };
  /** Quién se queda de picnic, dónde y a qué hora, en esta pantalla (`carrera-picnic.ts`). */
  let picnicCache: Picnic | null = null;
  const picnicDeAhora = (): Picnic => (picnicCache ??= picnicDe({ d, tr: trayectorias, arena: formaArena, arenaX, caminata: d.tandas.length ? caminataDe() : null, rocas: [...listaRocas(), ...listaPiedritas()] }));
  /** Dónde está el frente del grupo (el origen de la primera) en el mundo. */
  const xFrente = (t: number): number => F0 + d.dist(Math.min(t, d.tAbre)) * P.w;
  /** El mundo en x para un instante del grupo (de la línea de salida al comienzo de la recta). */
  const xDeT = (t: number): number => F0 + d.dist(t) * P.w;

  /* ------------------------------------------------------------- etiquetas */
  /** Los nombres de la vista de frente: con qué forma van todos y en cuántos renglones. Se decide con el corte y no cambia (`fichasDeFrente`). */
  let frente: { nivel: Nivel; renglones: number } | null = null;
  const aspecto: AspectoFicha = {
    tinta: INK, amarillo: YELLOW, crema: CREAM, echada: FICHA_ECHADA, fichaAlfa: conMundo() ? 0.92 : luz.fichaAlfa, fichaEchadaAlfa: luz.fichaEchadaAlfa, contorno: (fs) => contorno(fs),
    get sinCaras() {
      // De frente en un celular parado los carriles quedan pegados, y la cara ya está abajo, en grande.
      return P.h < 500 || (!!frente && P.retrato);
    },
  };
  function crearEtiqueta(persona: number): Etiqueta {
    const suya = S.figura?.(names[persona] ?? "") ?? null;
    const nombre = (): Text => S.text("", { fontSize: 20, fontWeight: "800", fill: CREAM, stroke: contorno(20), align: "center" });
    return armarEtiqueta({
      raiz: new Container(),
      fondo: new Graphics(),
      texto: nombre(),
      sale: nombre(),
      rotulo: new Container(),
      rotuloTexto: S.text("", { fontSize: 12, fontWeight: "900", fill: YELLOW, stroke: { color: INK, width: 2, join: "round" } }),
      rotuloFondo: new Graphics(),
      cara: suya ? new Sprite(suya) : null,
    });
  }
  /** La ficha con el nombre `s` y, a mitad de un cambio de forma, el que se va (`sale`, con `mezcla` de 0 a 1): `carrera-etiqueta.ts`. */
  function ponerEtiqueta(e: Etiqueta, s: string, sale: string, mezcla: number, px: number, estilo: EstiloFicha, conRotuloAdelante = true, marcada = false): void {
    const conRotulo = d.nueva && P.retrato && estilo === "lider" && conRotuloAdelante;
    // A quien le pasa un obstáculo lleva la marca "!" pegada a su ficha: si va adelante, reemplaza a ADELANTE esos segundos.
    ponerFicha(e, s, sale, mezcla, px, estilo, aspecto, marcada ? "!" : conRotulo ? k.txt("carRotuloPunta") : null, marcada);
  }

  /* ------------------------------------------------------------ corredoras */
  const enUso = new Map<number, Corredora>();
  /** Dónde está cada ficha respecto de su llama (`carrera-fichas-mov.ts`): la decisión de no pisarse cambia de golpe y la ficha se desliza. */
  const fichasMov = new Map<number, EstadoFicha>();
  /** Dónde quedó dibujada cada ficha del 3D (`carrera-fichas-3d.ts`). */
  const fichas3D = crearFichas3D();
  const puntera = seguirPrimera();
  /** El piso del cierre en el último cuadro y su hora. */
  let pisoSuave: number | null = null, pisoEn = 0;
  /** Si ya se ubicaron en el golpe. */
  let golpeFichas = false;
  function tomar(persona: number): Corredora {
    let c = enUso.get(persona);
    if (c) return c;
    // La carrera nueva dibuja la llama de aguayo (la B del diseño); la de siempre, la de lana.
    const llama = (d.nueva ? crearLlamaAguayo : crearLlama)(S, { navidad, pelaje: PELAJES[persona % PELAJES.length] ?? 0xf3ead8, manta: S.color(persona) });
    const raiz = new Container();
    raiz.addChild(llama.root);
    const etiqueta = crearEtiqueta(persona);
    corredoras.addChild(raiz);
    etiquetas.addChild(etiqueta.raiz);
    c = { persona, llama, raiz, etiqueta, fase: hash(persona, 7) * 6.28, usada: true };
    enUso.set(persona, c);
    return c;
  }
  /** Cuando una tanda termina, sus llamas se van: cada una tiene su pelaje y su manta, así que no se reusan. */
  function soltar(persona: number): void {
    const c = enUso.get(persona);
    if (!c) return;
    enUso.delete(persona);
    fichasMov.delete(persona);
    c.raiz.destroy({ children: true });
    c.etiqueta.raiz.destroy({ children: true });
  }

  /* ---------------------------------------------------------- posiciones */
  const VENTANA = 6;
  const DT = 0.05;
  /**
   * El grupo (`carrera-orden.ts`): la x de cada una es su distancia de verdad, en cuerpos desde el frente (el mismo cuerpo que usa la recta,
   * `carrera-marcha.ts`), y su fila es la que tiene al salir y no cambia en toda la carrera. Una se escapa, la alcanzan y la pasan por al lado,
   * y cuando una se echa las de atrás avanzan de a poco: nada se salta de un casillero a otro.
   */
  /** Dónde va quien está en el grupo en `t`: lo calcula el módulo puro de trayectorias. */
  function lugarEnGrupo(persona: number, t: number): { x: number; y: number } | null {
    return trayectorias.lugarEnGrupo(persona, t);
  }
  /** Una persona de una tanda: espera su turno en el grupo apretado; si pasa, sale por el portón al corral; si no, se echa cuando se cierra. */
  function posicionEnTanda(persona: number, t: number): Posicion {
    const oculta: Posicion = { x: 0, y: 0, esc: forma.esc, velocidad: 0, momento: null, visible: false, etiquetar: false };
    const hi = heatDe.get(persona);
    if (hi === undefined || !formaArena) return oculta;
    // Espera en su tanda; si no pasa, se echa ahí; si pasa, sale por el portón y va a su lugar en el corral trotando: un camino suave, a un
    // cuerpo y medio por segundo como mucho y sin carreras al final (`carrera-caminata.ts`). Nadie se teletransporta de la tanda al grupo, y la
    // tanda que entra aparece cuando ya se fueron las echadas de la anterior, que ocupan los mismos lugares (`enTanda`).
    const e = enTanda(d.tandas[hi] as Tanda, persona, t, formaArena, arenaX, caminataDe(), d.tandas[hi - 1], hi === d.tandas.length - 1);
    if (e.que === "oculta") return oculta;
    if (e.que === "echada") return { x: e.x, y: e.y, esc: e.esc, velocidad: 0, momento: { kind: "echada", p: (t - e.desde) / ECHADA_DUR }, visible: true, etiquetar: false };
    if (e.que === "espera") return { x: e.x, y: e.y, esc: e.esc, velocidad: 0.4, momento: null, visible: true, etiquetar: false };
    const camina = e.que === "camina";
    return { x: e.x, y: e.y, esc: e.esc, velocidad: camina ? 1.4 : 0.35, momento: camina ? { kind: "trote", p: e.avance } : null, visible: true, etiquetar: e.avance >= 0.75 || d.lider(t) === persona };
  }

  /** Quienes no pasaron de su tanda: las de la última se quedan de picnic en la largada mientras el grupo corre. */
  const seQuedo = new Set(d.tandas.flatMap((h) => h.noPasan));
  /** La posición de `persona` en `t`, con su postura: las tandas quedan acá y el resto lo calcula el módulo puro. */
  function posicion(persona: number, t: number): Posicion {
    if (d.tandas.length && (t < d.tSalida || seQuedo.has(persona))) return posicionEnTanda(persona, t);
    return trayectorias.posicion(persona, t);
  }

  /* ------------------------------------------------------------ los obstáculos */
  /** Las vallas del plan, en el mundo: cruzan los carriles de la final. */
  function vallasDelPlan(): Valla3D[] {
    return (d.final.obstaculos ?? []).filter((o) => o.tipo === "salto").map((o) => ({ x: Xs + o.valla * RECTA * P.w, y0: carr.y0, y1: carr.y1, alto: 0.34 * carr.altoFila }));
  }
  // Lo que se ve de los obstáculos en cada cuadro, sin Pixi (`carrera-obstaculos-vista.ts`): la geometría se lee de los carriles de este momento.
  const vistaObs = crearVistaObstaculos(d, {
    get xs() {
      return Xs;
    },
    get largo() {
      return RECTA * P.w;
    },
    get ancho() {
      return P.w;
    },
    get esc() {
      return carr.esc;
    },
    get u() {
      return P.u;
    },
    get altoFila() {
      return carr.altoFila;
    },
    yPie: (kk) => carr.yPie(kk),
    piso: (kk, t) => trayectorias.piso(kk, t),
    escEn: (kk, t) => trayectorias.escEn(kk, t),
  });
  /** Las piedras y la ráfaga que están pasando en `t`, tal como las ve el 2D y las dibuja el 3D. */
  const efectosEn = (t: number): Efecto3D[] => vistaObs.efectos(t);
  /** Las personas a las que les está pasando algo en `t` (la piedra, la que salta mal, el grupo de la ráfaga): el director las incluye en el plano. */
  const enApuros = (t: number): readonly number[] => vistaObs.enApuros(t);
  /** Una roca de seis puntas, irregular según `h`, centrada en (x, y). */
  const roca = (x: number, y: number, r: number, h: number, giro: number): number[] => {
    const pts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = giro + (i / 6) * Math.PI * 2;
      const rr = r * (0.72 + 0.4 * hash(i + 3, Math.floor(h * 97)));
      pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.82);
    }
    return pts;
  };
  function pintarObstaculos(t: number): void {
    obstaculosG.clear();
    const ef = efectosEn(t);
    if (!ef.length) return;
    const u = P.u;
    for (const f of ef) {
      const env = Math.sin(Math.PI * Math.min(1, f.s));
      if (f.tipo === "piedras" && f.piedras) {
        // Las mismas piedras que el 3D y el auditor de sólidos (`carrera-obstaculos-vista.ts`): caen delante de la víctima y ruedan delante de ella.
        for (let j = 0; j < f.piedras.length; j++) {
          const p = f.piedras[j];
          if (!p?.visible) continue;
          const r = p.r2 * p.k;
          if (p.cae < 1) {
            // Cae del cerro: viene de arriba y de atrás, con su sombra creciendo en el piso.
            const w = p.cae;
            obstaculosG.ellipse(p.x, p.yPiso, r * (0.5 + w), r * 0.3 * (0.5 + w)).fill({ color: 0x000000, alpha: 0.3 * w });
            obstaculosG.poly(roca(p.x, p.y - (p.alto - p.r), r, hash(f.id, j), w * 9)).fill(0x8d8478).stroke({ width: 2 * u, color: INK });
          } else {
            const v = p.rueda;
            obstaculosG.ellipse(p.x, p.yPiso, r, r * 0.3).fill({ color: 0x000000, alpha: 0.25 * (1 - v) });
            obstaculosG.poly(roca(p.x, p.yPiso - p.rebote - r * 0.3, r, hash(f.id, j), v * 12)).fill(0x8d8478).stroke({ width: 2 * u, color: INK });
            if (v < 0.5) for (let i = 0; i < 4; i++) obstaculosG.circle(p.x + (i - 1.5) * 18 * u, p.yPiso - 8 * u - v * 30 * u * (1 + (i % 2)), (9 + 36 * v) * u).fill({ color: 0xd9cdb4, alpha: 0.5 * (1 - v * 2) });
          }
        }
      } else if (f.tipo === "escupida" && f.boca && f.cara) {
        // El arco y el salpicón, con círculos crema de borde de tinta: la gota grande, tres chicas detrás y ocho al llegar a la cara.
        const esc = carr.esc;
        // La boca y la cara con el tamaño de cada llama a esa hora: mientras pasa de su fila del grupo a su carril, todavía es más grande.
        const boca = { x: f.boca.x, y: f.boca.y - 78 * f.boca.esc };
        const cara = { x: f.cara.x, y: f.cara.y - 78 * f.cara.esc };
        const gota = (x: number, y: number, r: number): void => {
          obstaculosG.circle(x, y, r).fill(CREAM).stroke({ width: 2 * u, color: INK });
        };
        if (f.s <= 1) {
          for (let j = 0; j < 4; j++) {
            const a = f.s - j * 0.09;
            if (a < 0) continue;
            gota(boca.x + (cara.x - boca.x) * a, boca.y + (cara.y - boca.y) * a - Math.sin(Math.PI * a) * 0.3 * LLAMA_ALTO * esc, (j === 0 ? 0.13 : 0.1 - j * 0.018) * LLAMA_ALTO * esc);
          }
        } else {
          const b = Math.max(0, Math.min(1, f.s - 1));
          for (let i = 0; i < 8; i++) {
            const ang = hash(f.id * 37 + i, 12) * Math.PI * 2;
            const dist = 0.35 * LLAMA_ALTO * esc * Math.sin(Math.PI * Math.min(1, b * 1.15));
            gota(cara.x + Math.cos(ang) * dist, cara.y - b * b * 0.5 * LLAMA_ALTO * esc + Math.sin(b * Math.PI) * 0.08 * LLAMA_ALTO * esc, 0.07 * LLAMA_ALTO * esc);
          }
        }
      } else {
        const yTop = f.y - carr.altoFila * 0.85, yBot = f.y1 + carr.altoFila * 0.15;
        for (let i = 0; i < 16; i++) {
          const yy = yTop + hash(f.id * 11 + i, 4) * (yBot - yTop);
          const fase = (hash(f.id * 13 + i, 6) + f.s * 2.6) % 1;
          const xx = f.x - f.ancho / 2 + fase * f.ancho;
          const largo = (60 + 90 * hash(f.id + i, 8)) * u;
          obstaculosG.moveTo(xx, yy + f.lado * fase * 14 * u).lineTo(xx + largo, yy + f.lado * (fase * 14 + 6) * u).stroke({ width: 2.4 * u, color: 0xffffff, alpha: 0.65 * env, cap: "round" });
        }
        for (let i = 0; i < 10; i++) {
          const yy = yTop + hash(f.id * 17 + i, 5) * (yBot - yTop);
          const fase = (hash(f.id * 19 + i, 7) + f.s * 1.8) % 1;
          const xx = f.x - f.ancho / 2 + fase * f.ancho;
          obstaculosG.poly(roca(xx, yy - Math.sin(fase * Math.PI) * 40 * u, 5 * u, hash(i, f.id), fase * 14)).fill({ color: i % 3 ? 0x6fae4a : 0xc9b27a, alpha: 0.85 * env });
        }
      }
    }
  }

  /* --------------------------------------------------------------- el suelo */
  function pintarSuelo(t: number): void {
    const vz = cam.zoom || 1;
    const x0 = cam.x - P.w / (2 * vz) - 120;
    const x1 = cam.x + P.w / (2 * vz) + 120;
    const yTop = forma.y0 - 14 * P.u;
    const yBot = cam.y + P.h / (2 * vz) + 40;
    suelo.clear();
    type ZonaSuelo = { desde: number; hasta: number; tipo: Terreno | "corral" | "recta"; idx: number };
    const zonas: ZonaSuelo[] = [{ desde: -1e9, hasta: 0, tipo: "corral", idx: 0 }];
    d.tramos.forEach((tr, i) => zonas.push({ desde: i === 0 ? 0 : xDeT(tr.t0), hasta: xDeT(tr.t1), tipo: tr.terreno, idx: i + 1 }));
    zonas.push({ desde: d.tramos.length ? Xs : 0, hasta: 1e9, tipo: "recta", idx: 9 });
    if (!d.tramos.length) zonas[0] = { desde: -1e9, hasta: 0, tipo: "corral", idx: 0 };
    for (const z of zonas) {
      const a = Math.max(x0, z.desde), b = Math.min(x1, z.hasta);
      if (b <= a) continue;
      suelo.rect(a, yTop, b - a, yBot - yTop).fill(TERRENO_COLOR[z.tipo]);
      suelo.rect(a, yTop, b - a, 5 * P.u).fill({ color: 0x000000, alpha: 0.22 });
      const T = 150 * P.u;
      for (let i = Math.floor(a / T); i * T < b; i++) {
        for (let m = 0; m < 4; m++) {
          const r1 = hash(i * 31 + m, z.idx * 7 + 1), r2 = hash(i * 17 + m, z.idx * 5 + 3), r3 = hash(i * 13 + m, z.idx * 3 + 9);
          const px = i * T + r1 * T, py = lerp(forma.y0, forma.y1 + 30 * P.u, r2);
          if (px < a || px > b) continue;
          const c = TERRENO_ACENTO[z.tipo];
          if (z.tipo === "barro") suelo.ellipse(px, py, (16 + 22 * r3) * P.u, (5 + 5 * r3) * P.u).fill({ color: luz.charco, alpha: 0.55 });
          else if (z.tipo === "piedras" || z.tipo === "cuesta") { /* Las rocas y las matas salen de la lista de la siembra nueva, más abajo. */ }
          else if (z.tipo === "viento") suelo.moveTo(px, py).lineTo(px + (28 + 40 * r3) * P.u, py - 2 * P.u).stroke({ width: 2 * P.u, color: 0xffffff, alpha: 0.5 });
          else suelo.circle(px, py, 2.5 * P.u).fill({ color: c, alpha: 0.4 });
        }
      }
    }
    // Las rocas y las matas de la lista, como manchas planas: las mismas que el 3D instancia.
    for (const r of listaRocas()) {
      if (r.x + r.a < x0 || r.x - r.a > x1) continue;
      if (r.tipo === "roca") suelo.ellipse(r.x, r.y, r.a, r.b).fill({ color: TERRENO_ACENTO.piedras, alpha: 0.75 }).stroke({ width: 1.5 * P.u, color: INK, alpha: 0.5 });
      else if (r.tipo === "mata") suelo.ellipse(r.x, r.y, r.a, r.b).fill({ color: TERRENO_ACENTO.cuesta, alpha: 0.85 });
    }
    // Las piedritas que se saltan, en el medio de cada fila: una piedra chica parada, con su sombra, que la llama pasa por encima.
    // La del tropiezo sale despedida hacia el pasillo y tiembla (`piedritaEn`): se dibuja donde está a esta hora.
    const tz = tropiezoDe();
    listaPiedritas().forEach((r, k) => {
      if (r.x + r.a < x0 || r.x - r.a > x1) return;
      const p = piedritaEn(r, tz, k, t, forma.altoFila);
      suelo.ellipse(p.x, p.y, r.a * 1.15, r.a * 0.32).fill({ color: 0x000000, alpha: 0.25 });
      suelo.ellipse(p.x, p.y - r.alto * 0.5, r.a, r.alto * 0.5).fill(PIEDRITA_COLOR).stroke({ width: 1.5 * P.u, color: INK });
    });
    // La recta: carriles con sus rayas.
    const aR = Math.max(x0, Xs - 160 * P.u);
    if (x1 > aR) {
      for (let j = 0; j <= carr.n; j++) {
        const y = carr.y0 + j * carr.altoFila;
        suelo.moveTo(aR, y).lineTo(x1, y).stroke({ width: 2.5 * P.u, color: 0xffffff, alpha: j === 0 || j === carr.n ? 0.8 : 0.4 });
      }
    }
    // Postes: uno cada 0,2 anchos, con una banderita del color del terreno. Pasan de derecha a izquierda.
    const gap = 0.2 * P.w;
    for (let i = Math.max(0, Math.floor((x0 - F0) / gap)); F0 + i * gap < x1; i++) {
      const px = F0 + i * gap + gap * 0.5;
      if (px < x0 || px > metaX - 40 * P.u) continue;
      const base = forma.y0 - 4 * P.u;
      const tr = d.tramos.find((t) => px >= xDeT(t.t0) && px < xDeT(t.t1));
      const col = TERRENO_ACENTO[px >= Xs ? "recta" : (tr?.terreno ?? "corral")];
      suelo.rect(px - 3 * P.u, base - 62 * P.u, 6 * P.u, 62 * P.u).fill(INK);
      suelo.poly([px + 3 * P.u, base - 62 * P.u, px + 32 * P.u, base - 52 * P.u, px + 3 * P.u, base - 40 * P.u]).fill(col).stroke({ width: 2 * P.u, color: INK });
    }
  }

  /* --------------------------------------------------- la salida y la meta */
  /** El rótulo META y dónde lo deja la pista: el cuadro lo corre hacia adentro de la pantalla (`acomodarMeta`). */
  let metaTxt: Text | null = null;
  /** El letrero SALIDA, en el mundo: las fichas de nombre no se le ponen encima mientras esté a la vista. */
  let salidaTxt: Text | null = null;
  let metaBase = { x: 0, y: 0 };
  function pintarMarcas(): void {
    marcas.removeChildren().forEach((c) => c.destroy({ children: true }));
    const g = new Graphics();
    const u = P.u;
    const y0 = forma.y0 - 14 * u, y1 = forma.y1 + 8 * u;
    // El corral: una cerca atrás de la línea de salida.
    const ancho = d.tandas.length ? -gateX + P.w * 0.7 : forma.profundidad + nombreW + 260 * u;
    for (let x = -ancho; x <= 0; x += 70 * u) g.rect(x - 3 * u, y0 - 26 * u, 6 * u, 36 * u).fill(0x6b4a2c).stroke({ width: 1.5 * u, color: INK });
    g.rect(-ancho, y0 - 20 * u, ancho, 5 * u).fill(0x8a6238).rect(-ancho, y0 - 6 * u, ancho, 5 * u).fill(0x8a6238);
    // La línea de salida y la de la fiesta: cal echada a mano.
    for (const [x, ancho] of [[-5 * u, 10 * u], [metaX, 12 * u]] as const) for (let y = y0, i = 0; y < y1; i++) {
      const largo = Math.min(y1 - y, (18 + 14 * hash(i, 71)) * u);
      g.rect(x + (hash(i, 73) - 0.5) * 3 * u, y, ancho, largo).fill(0xfff6e8);
      y += largo;
    }
    // El arco de la fiesta: dos postes forrados en tejidos y un travesaño de aguayo con sus pompones.
    const pm = metaX;
    for (const [y, alto] of [[y0 - 78 * u, 78 * u], [y1, 14 * u]] as const) {
      g.rect(pm - 10 * u, y, 20 * u, alto).fill(INK);
      for (let j = 0; j * 9 * u < alto - 4 * u; j++) g.rect(pm - 8 * u, y + 2 * u + j * 9 * u, 16 * u, Math.min(9 * u, alto - 4 * u - j * 9 * u)).fill(TEJIDO[j % TEJIDO.length] as number);
    }
    // Los portones de la recta: uno por carril, donde el grupo se abre. Cuántas pasan se cuenta con cosas, no con números.
    if (d.tiempos.echadas.length) {
      g.rect(Xs - 2 * u, carr.y0, 4 * u, carr.y1 - carr.y0).fill({ color: 0xffffff, alpha: 0.5 });
      for (let j = 0; j <= carr.n; j++) {
        const y = carr.y0 + j * carr.altoFila;
        g.rect(Xs - 3 * u, y - 30 * u, 6 * u, 32 * u).fill(INK);
        g.circle(Xs, y - 34 * u, 7 * u).fill(d.nueva ? CREAM : YELLOW).stroke({ width: 2.5 * u, color: INK });
      }
    }
    // Las vallas del salto: una cerca baja de lado a lado de los carriles, con rayas, y un poste en cada raya de carril.
    for (const v of vallasDelPlan()) {
      const largo = v.y1 - v.y0;
      g.roundRect(v.x - 5 * u, v.y0, 10 * u, largo, 4 * u).fill(0x8a6238).stroke({ width: 2 * u, color: INK });
      for (let y = v.y0, i = 0; y < v.y1; y += 20 * u, i++) if (i % 2) g.rect(v.x - 5 * u, y, 10 * u, Math.min(20 * u, v.y1 - y)).fill(0xe8e2d4);
      for (let j = 0; j <= carr.n; j++) g.circle(v.x, v.y0 + j * carr.altoFila, 9 * u).fill(0x6b4a2c).stroke({ width: 2 * u, color: INK });
      g.rect(v.x - SALTO_MEDIO * RECTA * P.w, v.y0, 2 * SALTO_MEDIO * RECTA * P.w, largo).fill({ color: 0xffffff, alpha: 0.07 });
    }
    // En la carrera nueva el arco de la meta baja al borde de la pista: arriba quedaba debajo de la cabecera y se cortaba.
    const bajaMeta = d.nueva ? 88 * u : 0;
    const yv = y0 - 100 * u + bajaMeta;
    g.roundRect(pm - 90 * u, yv, 180 * u, 38 * u, 6 * u).fill(0xd81e6e);
    for (const [dy, alto, color] of [[4, 4, 0xfff3df], [30, 4, 0xfff3df], [10, 3, 0x12a594], [25, 3, 0x12a594]] as const) g.rect(pm - 90 * u, yv + dy * u, 180 * u, alto * u).fill(color);
    for (let i = 0; i < 9; i++) g.poly([pm - 80 * u + i * 20 * u - 7 * u, yv + 19 * u, pm - 80 * u + i * 20 * u, yv + 13 * u, pm - 80 * u + i * 20 * u + 7 * u, yv + 19 * u, pm - 80 * u + i * 20 * u, yv + 25 * u]).fill(0xfff3df);
    g.roundRect(pm - 90 * u, yv, 180 * u, 38 * u, 6 * u).stroke({ width: 3 * u, color: INK });
    for (let i = 0; i < 10; i++) g.circle(pm - 90 * u + i * 20 * u, yv + 39 * u, 5 * u).fill(TEJIDO[i % TEJIDO.length] as number).stroke({ width: 1.5 * u, color: INK });
    marcas.addChild(g);
    const meta = S.text(k.txt("carRotuloMeta"), { fontSize: 34 * u, fontWeight: "900", fill: CREAM, stroke: contorno(34 * u) });
    meta.anchor.set(0.5);
    // En la nueva, la palabra va al costado del arco: debajo quedaba la ganadora cruzando y la tapaba.
    // En el celular no hay lugar a la derecha del arco: la palabra va a su izquierda.
    if (d.nueva) meta.anchor.set(P.retrato ? 1 : 0, 0.5);
    metaBase = { x: d.nueva ? pm + (P.retrato ? -98 : 98) * u : pm, y: d.nueva ? y0 - 100 * u + bajaMeta + 19 * u : y0 - 118 * u };
    meta.position.set(metaBase.x, metaBase.y);
    metaTxt = meta;
    const salida = S.text(k.txt("carSalida").replace(/[¡!]/g, "").toUpperCase(), { fontSize: 26 * u, fontWeight: "900", fill: CREAM, stroke: contorno(26 * u) });
    salida.anchor.set(0, 0.5);
    salida.position.set(26 * u, y0 + 30 * u);
    salidaTxt = salida;
    marcas.addChild(meta, salida);
  }

  /** La cinta que cierra el arco, sin el 3D: la misma cuenta (`carrera-cinta.ts`) vista de costado. `corona` son los segundos desde el golpe. */
  function pintarCintaMeta(t: number, corona: number): void {
    cintaMeta.clear();
    if (tres || d.nueva) return;
    const s = 1 / (30 * P.u), u = P.u, x = cintaEn({ metaX, w: P.w, u }), hocicos: Hocico[] = [];
    if (corona > 0) hocicos.push({ x: metaX * s, y: 66 * carr.esc * s, z: posicion(d.campeona, d.tCrown).y * s });
    else if (corona > -0.6) for (const q of d.lanes) {
      const p = posicion(q, t);
      hocicos.push({ x: (p.x + LLAMA_HOCICO * p.esc) * s, y: 66 * p.esc * s, z: p.y * s });
    }
    const e = { zA: (forma.y0 - 14 * u) * s, zB: (forma.y1 + 8 * u) * s, alto: LLAMA_ALTO * carr.esc * s, hocicos, desde: corona, t: motionReduced() ? 0 : t }, toca = queLaToca(x, hocicos), N = 12;
    for (const lado of [0, 1] as const) {
      const puntos = Array.from({ length: N + 1 }, (_, i) => {
        const h = puntoDeLaCinta(x, e, toca, lado, 1 - (1 - i / N) ** 1.9);
        return [h.x / s, (h.z - h.y) / s] as const;
      });
      for (const [grosor, tinta] of [[9 * u, true], [5.5 * u, false]] as const) for (let i = 0; i < N; i++) {
        const [a, b] = [puntos[i]!, puntos[i + 1]!];
        cintaMeta.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: grosor, color: tinta ? INK : TEJIDO[i % TEJIDO.length] as number, cap: tinta ? "round" : "butt" });
      }
    }
  }

  /**
   * META entera y a la vista: si su lugar en la pista cae debajo de la cabecera (el medallón de la cinta) o pegado a un borde, se corre
   * hacia adentro de lo que se ve; si habría que correrla más de cuatro veces su alto (la cámara se fue lejos), o ya cayó el golpe (el cartel de quien gana le tapa el lugar), se calla.
   */
  function acomodarMeta(t: number): void {
    const m = metaTxt;
    if (!m || m.destroyed) return;
    const lim = limites();
    // El medallón de la cinta cuelga más abajo que la cinta: META queda debajo de él, no detrás.
    const c = hudG.cinta;
    lim.y0 = Math.max(lim.y0, S.scene.pivot.y + (c.y + c.h / 2 + c.cara + 5 * P.u - S.scene.position.y) / (S.scene.scale.x || 1));
    const w = m.width, h = m.height;
    const ax = m.anchor.x;
    m.visible = t < d.tCrown;
    if (!m.visible) return;
    // Todavía no entró (o ya salió) por el costado: es el mundo que pasa, no hay nada que acomodar.
    const cx = metaBase.x + (0.5 - ax) * w;
    if (cx < lim.x0 || cx > lim.x1 || w > lim.x1 - lim.x0) {
      m.position.set(metaBase.x, metaBase.y);
      return;
    }
    const izq = Math.min(Math.max(metaBase.x - ax * w, lim.x0), lim.x1 - w);
    const arriba = Math.min(Math.max(metaBase.y - h / 2, lim.y0), lim.y1 - h);
    if (Math.abs(arriba - (metaBase.y - h / 2)) > 4 * h) {
      m.visible = false;
      return;
    }
    m.position.set(izq + ax * w, arriba + h / 2);
  }

  /**
   * El letrero SALIDA no baja de la letra mínima en la pantalla, sea cual sea el plano: en el celular el plano del corral se achica (0,6) porque la tarjeta de
   * nombres ocupa el cielo, y a 26 de letra el letrero quedaba en 14,5 px durante más de siete segundos. Crece sobre su ancla (a la izquierda, centrado en su renglón).
   */
  function acomodarSalida(): void {
    const sal = salidaTxt;
    if (!sal || sal.destroyed) return;
    const real = (sal.style.fontSize as number) * (S.scene.scale.x || 1);
    sal.scale.set(Math.max(1, minimoPx("nombre", P.w, P.h) / real));
  }

  /* ------------------------------------------------------------- el cielo */
  function pintarCielo(): void {
    const u = P.u;
    cieloFijo.clear();
    const franjas = luz.franjas;
    franjas.forEach((c, i) => cieloFijo.rect(0, (P.h * i) / franjas.length, P.w, P.h / franjas.length + 1).fill(c));
    const sx = P.w * luz.sol.x, sy = P.h * luz.sol.y;
    // De día el sol lleva un halo de luz: un disco grande y casi transparente detrás.
    if (luz.sol.halo) cieloFijo.circle(sx, sy, 92 * u).fill({ color: luz.sol.color, alpha: 0.28 }).circle(sx, sy, 66 * u).fill({ color: luz.sol.color, alpha: 0.4 });
    cieloFijo.circle(sx, sy, 46 * u).fill({ color: luz.sol.color, alpha: luz.sol.alfa });
    const periodo = 1.4 * P.w;
    montes.forEach((m, j) => {
      m.clear();
      const base = P.h * 0.52;
      const col = luz.cerros[j % 2] as number;
      const picos = [0, 0.12, 0.26, 0.4, 0.55, 0.7, 0.86, 1.0];
      const pts = picos.map((p, i) => [p * periodo, base - (i % 2 ? 110 : 40 + hash(i, 5) * 80) * u] as const);
      m.poly([0, base, ...pts.flatMap(([x, y]) => [x, y]), periodo, base]).fill(col);
      m.rect(0, base - 1, periodo, P.h).fill(col);
      // Las cumbres altas, con nieve: el casquete sigue las dos laderas de la cumbre, hasta unos 26 u de caída.
      if (luz.nieve) {
        pts.forEach(([x, y], i) => {
          if (i === 0 || i === pts.length - 1 || base - y < 100 * u) return;
          const [xa, ya] = pts[i - 1] as readonly [number, number], [xb, yb] = pts[i + 1] as readonly [number, number];
          const fa = Math.min(0.5, (26 * u) / Math.max(1, Math.abs(ya - y))), fb = Math.min(0.5, (26 * u) / Math.max(1, Math.abs(yb - y)));
          const ax = x + (xa - x) * fa, ay = y + (ya - y) * fa, bx = x + (xb - x) * fb, by = y + (yb - y) * fb;
          // El borde de abajo va en zigzag: tres dientes de nieve entre una ladera y la otra.
          m.poly([ax, ay, x, y, bx, by, x + (bx - x) * 0.55, y + (by - y) * 0.62, x + (bx - x) * 0.2, y + (by - y) * 0.42, x - (x - ax) * 0.2, y + (ay - y) * 0.42, x - (x - ax) * 0.55, y + (ay - y) * 0.62]).fill(0xf4f7fb);
        });
      }
    });
  }

  /* ------------------------------------------------------------------ la cinta */
  const cinta = new Container();
  const cintaG = new Graphics();
  const cursor = new Container();
  const cursorAro = new Graphics();
  // Dos caras bajo la misma máscara: cuando la marca pasa a otra, la nueva entra encima de la vieja (`carrera-cara.ts`).
  const cursorCaras = new Container();
  const cursorCaraSale = new Sprite();
  const cursorCara = new Sprite();
  const cursorMascara = new Graphics();
  cursorCaras.addChild(cursorCaraSale, cursorCara);
  cursorCaras.mask = cursorMascara;
  cursor.addChild(cursorAro, cursorCaras, cursorMascara);
  cinta.addChild(cintaG, cursor);
  const ramas = navidad ? guirnaldas() : null;
  if (ramas) hud.addChild(ramas.root);
  hud.addChild(cinta);
  let hudG = hudDe(P);
  // De quién es la cara en cada hora y cuándo puede cambiar (cuando pasa la marca): `carrera-cara.ts`.
  const cambiosCara = cambiosDeCara(d);
  const quienCara = quienDeCara(d);
  let cintaXa = 0;
  let cintaXb = 1;
  /** En una pantalla ancha la cinta le deja la punta derecha a la fila de quienes se quedan, recién cuando hay a quién poner. */
  const finDeLaCinta = (t: number): number => {
    const entera = hudDe(P), sale = enElPicnic[0]?.vuela, vuela = sale === undefined ? undefined : sale / estira;
    return vuela === undefined ? entera.cinta.x1 : cintaALaHora(t, vuela, entera.cinta.x1, rinconDeLaFila(P, entera, enElPicnic.length).cinta);
  };
  function pintarCinta(): void {
    hudG = hudDe(P);
    hudG.cinta.x1 = finDeLaCinta(k.t);
    const c = hudG.cinta;
    const u = P.u;
    ramas?.colocar(P.w, u, P.top * 0.8);
    cintaG.clear();
    const r = c.cara, borde = Math.max(2, 3 * u);
    cintaG.roundRect(c.x0 - borde, c.y - borde, c.x1 - c.x0 + 2 * borde, c.h + 2 * borde, (c.h + 2 * borde) / 2).fill(INK);
    // El camino va entre la cara del principio y el arco del final: la cara nunca queda cortada en el borde.
    cintaXa = c.x0 + r * 0.8;
    cintaXb = c.x1 - r * 2.3;
    const ancho = cintaXb - cintaXa;
    const x0 = cintaXa;
    for (const s of d.cinta) {
      const col = TERRENO_COLOR[s.tipo === "recta" ? "recta" : (s.terreno ?? "corral")];
      // Los dibujitos de cada terreno no entran en una cinta fina: alcanza con su color.
      const a = x0 + s.f0 * ancho, b = x0 + s.f1 * ancho;
      cintaG.rect(a, c.y, b - a, c.h).fill(col);
      if (s.f0 > 0) cintaG.moveTo(a, c.y).lineTo(a, c.y + c.h).stroke({ width: 2 * u, color: INK });
    }
    // El arco de la fiesta, chiquito, al final: en tinta sobre crema, con su cinta.
    const lado = r * 2, bx = c.x1 - lado, by = c.y + c.h / 2 - r, g = lado / 9;
    cintaG.roundRect(bx, by, lado, lado, lado * 0.26).fill(CREAM).stroke({ width: borde, color: INK });
    cintaG.rect(bx + g * 1.5, by + g * 2, g * 1.4, g * 5.6).rect(bx + g * 6.1, by + g * 2, g * 1.4, g * 5.6).rect(bx + g * 1.1, by + g * 1.5, g * 6.8, g * 1.9).fill(INK);
    cintaG.rect(bx + g * 2.9, by + g * 5, g * 3.2, g * 0.9).fill(0xd81e6e);
    // Dónde queda el arco, en píxeles de la pantalla: `audit-lavado.mjs` mide su contraste en el lienzo.
    S.mark("bandera", [bx + g, by + g, g * 7, g * 7].map((v) => Math.round(v)).join(","));
    // El cursor: la cara de quien va adelante.
    cursorAro.clear().circle(0, 0, r).fill(YELLOW).stroke({ width: 3 * u, color: INK });
    cursorMascara.clear().circle(0, 0, r * 0.82).fill(0xffffff);
    for (const s of [cursorCaraSale, cursorCara]) {
      s.anchor.set(0.5);
      s.width = s.height = r * 1.64;
    }
  }

  /* ------------------------------------------------------- quien se queda en el camino */
  // Se la ve en su viñeta, su llama se echa y su cara va a la fila del picnic (`carrera-salida.ts`). La carrera nueva cuenta otra historia y no la lleva.
  const estira = paceFactor(), vinetas = d.nueva ? [] : vinetasDeLaCarrera(d, currentPace(), estira), enElPicnic = d.nueva ? [] : filaDe(d.tandas, vinetas, estira);
  const vuelan = new Container(), SIN_VIVAS: ReadonlySet<string> = new Set();
  const salidas = enElPicnic.length ? crearSalidas(hud, vuelan, vinetas, enElPicnic, {
    despide: (paso) => despedida(formasN[paso.quien]?.[2] ?? names[paso.quien] ?? "", k.idioma, { quien: paso.quien, lista: names, premios: k.ganadores.length, sigue: sigueEn(vinetas.flatMap((v) => v.pasos), paso.t) }),
    palabra: (clave) => palabraDibujada(clave, k.idioma),
    siguen: (v) => cuantosSiguen(Math.max(1, d.n - enElPicnic.filter((x) => x.t <= (v.pasos.at(-1)?.t ?? 0)).length), k.idioma),
    fondo: luzDe(S.dark ? "oscuro" : "claro").franjas[1] as number,
    texto: (s, estilo) => S.text(s, estilo),
    cara: (q) => k.figura(q),
    nombre: (q) => formasN[q]?.[2] ?? names[q] ?? "",
    letraMinima: () => minimoPx("nombre", P.w, P.h),
    quieto: motionReduced(),
  }) : null;
  function medirSalidas(): void {
    lugarVineta = lugarDeLaVineta();
    salidas?.medir({ w: P.w, h: P.h, vineta: lugarVineta, fila: rinconDeLaFila(P, hudDe(P), enElPicnic.length) });
  }
  /** Dónde va la viñeta en esta pantalla: siempre en el mismo lugar, afuera del grupo, que todavía no llegó ahí. */
  let lugarVineta: LugarDeVineta | null = null;
  function lugarDeLaVineta(): LugarDeVineta | null {
    if (!vinetas.length) return null;
    const hud2 = hudDe(P), f = rinconDeLaFila(P, hud2, enElPicnic.length);
    return lugarDeVineta({
      juego: "race", w: P.w, h: P.h, retrato: P.retrato, top: P.top, piso: P.bottom, letra: minimoPx("nombre", P.w, P.h),
      gente: [{ x0: 0, x1: P.retrato ? P.w : 0.66 * P.w, y0: hudG.bajo, y1: P.bottom - 4 * P.u }], contador: [{ x0: 0, x1: P.w, y0: 0, y1: hudG.bajo }], fila: { x0: f.x0, x1: f.x1, y0: f.y, y1: f.y + f.alto },
    });
  }
  /** Sin 3D y en un celular parado, los nombres de la pista no suben hasta la viñeta si va arriba: desde la salida hasta que se va la última. */
  const techoPorLaCara = (): number => (!tres && P.retrato && lugarVineta?.forma === "apilada" && k.t >= d.tSalida && k.t < (vinetas.at(-1)?.cierra ?? 0) / estira ? lugarVineta.caja.y1 : 0);
  /** Dónde está la cabeza de alguien en la pantalla, si se la ve. */
  function cabezaEnPantalla(q: number, t: number): { x: number; y: number } | null {
    let en: { x: number; y: number } | null = tres?.pantallaDe(q) ?? null;
    if (!tres) {
      const p = posicion(q, t);
      en = p.visible ? cam.toScreen(p.x + 20 * p.esc, p.y - 60 * p.esc, P.w, P.h) : null;
    }
    return en && en.x > 0 && en.x < P.w && en.y > P.top && en.y < P.bottom ? en : null;
  }
  function pintarSalidas(t: number): void {
    if (!salidas || pasoIntermedio()) return;
    // Desde donde la cinta deja de señalar no queda nada encima del final.
    salidas.cuadro(t * estira, tres?.vinetas?.() ?? SIN_VIVAS, (q) => cabezaEnPantalla(q, t), 1 - suave((t - (d.tCrown - LLEGADA_ANTES - 0.3)) / 0.3));
  }

  /* -------------------------------------------------------- el cartel de nombres */
  const cartel = new Container();
  const cartelFondo = new Graphics();
  const cartelTextos: Text[] = [];
  /** La raya que tacha los nombres de quienes no pasan. */
  const cartelTachado = new Graphics();
  cartel.addChild(cartelFondo);
  hud.addChild(cartel, vuelan);
  let cartelClave = "";
  /** La tarjeta de ahora baja hasta donde va el relato. */
  let cartelSobreElRelato = false;
  const cederLaCaja = relatoQueCede(document.querySelector<HTMLElement>(".commentary"));
  /** La caja se guarda por la tarjeta y mientras hay una viñeta: una cosa por vez. El lector de pantalla recibe su frase igual. */
  const cederElRelato = (cede: boolean): void => cederLaCaja(cede || (!k.coronado && !!salidas?.vineta(k.t * estira)));
  S.onCleanup(() => cederElRelato(false));
  /** Lo que la página deja libre se lee en el momento: el nombre de quien mira puede crecer con la escena ya armada, y no vale la pena rearmarla. */
  function altoParaLaTarjeta(): number {
    return pant().bottom + SOBRE_EL_RELATO - (hudDe(P).bajo + 8 * P.u);
  }
  let cartelOrden: number[] = [];
  let cartelEstados: number[] = [];
  type LadoCartel = "centro" | "izquierda" | "derecha";
  interface OpcionesCartel {
    lado: LadoCartel;
    /** 0 normal, 1 pasó (turquesa, a plena luz), 2 se queda de picnic (a media luz y tachado). */
    estado?: (i: number) => 0 | 1 | 2;
  }
  function ponerCartel(ids: readonly number[], alfa: number, op: OpcionesCartel = { lado: "centro" }): void {
    cartel.visible = alfa > 0.01 && ids.length > 0;
    cartel.alpha = alfa;
    if (!cartel.visible) return cederElRelato(false);
    const clave = `${ids.join(",")}|${P.w}x${P.h}|${pant().bottom}|${op.lado}`;
    if (clave !== cartelClave) {
      cartelClave = clave;
      cartelEstados = [];
      cartelSobreElRelato = false;
      cartelTachado.clear();
      disponerCartel(ids, op.lado);
    }
    // Se apaga antes de la salida, que el relato canta.
    cederElRelato(cartelSobreElRelato && alfa > 0.5);
    if (op.estado) {
      cartelOrden.forEach((i, j) => {
        const e = op.estado?.(i) ?? 0;
        if (cartelEstados[j] === e) return;
        cartelEstados[j] = e;
        const t = cartelTextos[j];
        if (!t) return;
        t.style.fill = e === 1 ? (conMundo() ? PASO : YELLOW) : e === 2 ? ROSADO_CLARO : CREAM;
        t.alpha = e === 2 ? NO_PASA_ALFA : 1;
        if (e === 2) tachar(t);
      });
    }
  }
  /** Tacha un nombre de la tarjeta, renglón por renglón. */
  function tachar(t: Text): void {
    const lineas = t.text.split("\n"), px = t.style.fontSize as number, alto = t.height / lineas.length;
    lineas.forEach((s, i) => {
      const y = t.y + (i - (lineas.length - 1) / 2) * alto + 0.06 * px;
      cartelTachado.moveTo(t.x - 0.12 * px, y).lineTo(t.x + ancho(s, px) + 0.12 * px, y);
    });
    cartelTachado.stroke({ width: Math.max(2, 0.13 * px), color: ROSADO_CLARO, cap: "round" });
    cartel.addChild(cartelTachado);
  }
  /**
   * La tarjeta en un celular parado: la más chica que entra a lo ancho y no pasa del 25 % de la pantalla (`carrera-tarjeta.ts`). Hasta ahora
   * era una lista centrada o de media pantalla que tapaba el corral; ahora va arriba, en el cielo, y la cámara deja el corral debajo.
   */
  function disenoTarjetaRetrato(ordenados: readonly number[]): DisenoTarjeta {
    const minimo = minimoPx("nombre", P.w, P.h);
    return tarjetaRetrato({
      textos: ordenados.map(enCartel),
      cortos: ordenados.map((i) => formasN[i]?.[1] ?? ""),
      medir: (s2, px) => ancho(s2, px),
      w: P.w, h: P.h, u: P.u, pxNominal: Math.max(nombrePx(), minimo), pxMinimo: minimo,
      alto: altoParaLaTarjeta(),
    });
  }
  function disponerCartelRetrato(ordenados: readonly number[]): void {
    const u = P.u;
    const dis = disenoTarjetaRetrato(ordenados);
    cartelSobreElRelato = dis.h > altoParaLaTarjeta() + 0.5;
    while (cartelTextos.length < ordenados.length) {
      const t = S.text("", { fontSize: 20, fontWeight: "800", fill: CREAM, stroke: contorno(20) });
      t.anchor.set(0, 0.5);
      cartel.addChild(t);
      cartelTextos.push(t);
    }
    const x0 = (P.w - dis.w) / 2 + dis.padX;
    const y0 = hudG.bajo + 8 * u + dis.padY;
    let x = x0;
    for (let c = 0; c < dis.cols; c++) {
      let y = y0;
      for (let r = 0; r < dis.filas; r++) {
        const j = c * dis.filas + r;
        if (j >= ordenados.length) break;
        const lineas = dis.renglones[j] ?? 1;
        const t = cartelTextos[j] as Text;
        t.visible = true;
        t.alpha = 1;
        t.style.fill = CREAM;
        t.style.fontSize = dis.px;
        t.style.stroke = contorno(dis.px);
        t.style.align = "left";
        // El texto tal como lo midió el diseño, en un renglón o en varios.
        t.text = dis.rotulos[j] ?? "";
        t.position.set(x, y + (lineas * dis.lineaH) / 2);
        y += lineas * dis.lineaH;
      }
      x += (dis.anchoCol[c] as number) + dis.gap;
    }
    cartelTextos.forEach((t, j) => {
      if (j >= ordenados.length) t.visible = false;
    });
    if (conMundo()) placaDelShow(cartelFondo.clear(), x0 - dis.padX, y0 - dis.padY, dis.w, dis.h, 18 * u, 1.5 * u);
    else cartelFondo.clear().roundRect(x0 - dis.padX, y0 - dis.padY, dis.w, dis.h, 14 * u).fill({ color: INK, alpha: 1 }).stroke({ width: 3 * u, color: YELLOW });
  }
  /** Lo que mide de alto la tarjeta del celular con todos los nombres (sin tandas), para que la cámara deje el corral debajo. */
  let altoTarjetaMemo = { clave: "", alto: 0 };
  function altoTarjetaCorral(): number {
    if (!P.retrato || d.tandas.length) return 0;
    const clave = `${P.w}x${P.h}|${pant().bottom}|${d.names.length}`;
    if (altoTarjetaMemo.clave !== clave) altoTarjetaMemo = { clave, alto: disenoTarjetaRetrato(alfabetico(names, d.names.map((_, i) => i))).h };
    return altoTarjetaMemo.alto;
  }
  function disponerCartel(ids: readonly number[], lado: LadoCartel): void {
    const u = P.u;
    const ordenados = alfabetico(names, ids);
    cartelOrden = ordenados;
    if (P.retrato) {
      disponerCartelRetrato(ordenados);
      return;
    }
    const izq = lado === "izquierda";
    // El fondo del cartel empieza debajo del marcador QUEDAN (con su sombra), no sobre él; el piso del cartel no se mueve.
    const arriba = arribaDelCartel(P);
    const alto = Math.max(80, P.bottom - 14 * u - arriba);
    const area = izq
      ? { x: P.w * 0.02 + 22 * u, y: arriba, w: P.w * 0.34 - 44 * u, h: alto }
      : { x: P.w * 0.04, y: arriba, w: P.w * 0.92, h: alto };
    const minimo = minimoPx("nombre", P.w, P.h);
    const hueco = 14 * u;
    const dis = tarjetaApaisada({
      textos: ordenados.map(enCartel),
      cortos: ordenados.map((i) => formasN[i]?.[1] ?? ""),
      medir: (s, letra) => ancho(s, letra),
      w: area.w, h: area.h, hueco, pxNominal: nombrePx(), pxMinimo: minimo,
    });
    const px = dis.px;
    const anchoCol = Math.min(dis.anchoCol, Math.max(...dis.lineas.flat().map((s) => ancho(s, px))) + 4 * u);
    while (cartelTextos.length < ordenados.length) {
      const t = S.text("", { fontSize: 20, fontWeight: "800", fill: CREAM, stroke: contorno(20) });
      t.anchor.set(0, 0.5);
      cartel.addChild(t);
      cartelTextos.push(t);
    }
    const lineaH = px * INTERLINEA;
    let altoMax = 0;
    const ys: number[] = [];
    for (let c = 0; c < dis.cols; c++) {
      let y = 0;
      for (let r = 0; r < dis.filas; r++) {
        const j = c * dis.filas + r;
        if (j >= ordenados.length) break;
        const lineas = (dis.lineas[j] as string[]).length;
        ys[j] = y + (lineas * lineaH) / 2;
        y += lineas * lineaH;
      }
      altoMax = Math.max(altoMax, y);
    }
    const ancho2 = dis.cols * anchoCol + (dis.cols - 1) * hueco;
    const x0 = izq ? area.x : lado === "derecha" ? P.w * 0.98 - 22 * u - ancho2 : (P.w - ancho2) / 2;
    const y0 = izq ? area.y : area.y + (area.h - altoMax) / 2;
    cartelTextos.forEach((t, j) => {
      t.visible = j < ordenados.length;
      t.alpha = 1;
      t.style.fill = CREAM;
      if (!t.visible) return;
      t.style.fontSize = px;
      t.style.stroke = contorno(px);
      t.style.align = "left";
      t.text = (dis.lineas[j] as string[]).join("\n");
      const c = Math.floor(j / dis.filas);
      t.position.set(x0 + c * (anchoCol + hueco), y0 + (ys[j] as number));
    });
    if (conMundo()) placaDelShow(cartelFondo.clear(), x0 - 22 * u, y0 - FONDO_CARTEL * u, ancho2 + 44 * u, altoMax + 2 * FONDO_CARTEL * u, 20 * u, 1.5 * u);
    else cartelFondo.clear().roundRect(x0 - 22 * u, y0 - FONDO_CARTEL * u, ancho2 + 44 * u, altoMax + 2 * FONDO_CARTEL * u, 18 * u).fill({ color: INK, alpha: 1 }).stroke({ width: 3 * u, color: YELLOW });
  }

  /** El portón de las tandas: abierto mientras pasan, cerrado cuando las demás se echan. */
  function pintarPorton(t: number): void {
    porton.clear();
    if (!d.tandas.length) return;
    const u = P.u;
    const h = d.tandas.find((x) => t >= x.t0 - 0.3 && t < x.tFin);
    const cerrado = !!h && t >= h.tCierra;
    const ya = forma.y0 - 6 * u, yb = forma.y1 + 4 * u;
    porton.rect(gateX - 6 * u, ya - 34 * u, 12 * u, 42 * u).fill(0x6b4a2c).stroke({ width: 2 * u, color: INK });
    porton.rect(gateX - 6 * u, yb - 8 * u, 12 * u, 42 * u).fill(0x6b4a2c).stroke({ width: 2 * u, color: INK });
    if (cerrado) porton.rect(gateX - 4 * u, ya, 8 * u, yb - ya).fill(0x8a6238).stroke({ width: 2 * u, color: INK });
    else {
      porton.rect(gateX - 4 * u, ya, 8 * u, 30 * u).fill(0x8a6238).stroke({ width: 2 * u, color: INK });
      porton.rect(gateX - 4 * u, yb - 30 * u, 8 * u, 30 * u).fill(0x8a6238).stroke({ width: 2 * u, color: INK });
    }
  }

  /** La dueña de la ficha amarilla y de la manta (`Datos.duena`): en la carrera nueva no parpadea en el acordeón. */
  /** Las horas en que cada una sale por el portón, de la primera a la última. */
  const salidasPorton = d.tandas.flatMap((h) => h.salidas).sort((a, b) => a - b);
  /**
   * Quién lleva la marca de ir adelante (la borla y la ficha amarilla). En el grupo y la recta, quien va adelante. Con tandas, quien pasa por el portón: se queda con ella
   * lo que tarda en cruzarlo (`MARCA_PORTON`) y después nadie la lleva hasta que pasa la siguiente. Antes la llevaba la última que había pasado hasta que pasaba otra, y se
   * veía a una corriendo sola por el campo con la borla mientras las demás esperaban en el corral.
   */
  const estable = (t: number): number => {
    const q = d.duena(t);
    if (!d.tandas.length || t >= d.tSalida || q < 0) return q;
    // En la de siempre, en las tandas no hay marca: pasaban de a una cada 1,2 s y el aro saltaba de una a otra. Quien pasa lo dicen el relator y el
    // cartel (su nombre en amarillo); la marca aparece con la salida, en quien va adelante.
    if (!d.nueva) return -1;
    let ultima = -Infinity;
    for (const s of salidasPorton) {
      if (s > t) break;
      ultima = s;
    }
    return t - ultima > MARCA_PORTON ? -1 : q;
  };

  /* ------------------------------------------------------------ la raya del frente */
  /**
   * La raya del frente (carrera nueva): una línea de luz amarilla en el hocico de la que va primera, de lado a lado de la pista.
   * Contesta cuánto le falta a cada una para alcanzarla y el instante en que la pasan. Sigue al hocico más adelantado de las que
   * corren, así que no salta: cuando dos se cruzan, la raya ya está en las dos.
   */
  let rayaX = 0;
  function pintarRaya(t: number): void {
    raya.clear();
    if (t < d.tSalida + 0.3 || t >= d.tCrown - LLEGADA_ANTES) return;
    const u = P.u;
    const vz = cam.zoom || 1;
    const y0 = (t >= d.tAbre ? carr.y0 : forma.y0) - 10 * u, y1 = (t >= d.tAbre ? carr.y1 : forma.y1) + 6 * u;
    const ancho = Math.max(3 * u, 3.2 / vz);
    raya.rect(rayaX - ancho * 3, y0, ancho * 6, y1 - y0).fill({ color: YELLOW, alpha: 0.2 });
    raya.rect(rayaX - ancho / 2, y0, ancho, y1 - y0).fill({ color: YELLOW, alpha: 0.95 });
    // Tres flechas a la derecha sobre la raya: la línea es vertical, y sin ellas una pantalla alta (el celular) parece correr hacia arriba.
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const y = y0 + (y1 - y0) * f;
      raya.poly([rayaX - 4 * u, y - 12 * u, rayaX + 18 * u, y, rayaX - 4 * u, y + 12 * u]).fill(YELLOW).stroke({ width: 2 * u, color: INK, join: "round" });
    }
  }

  /* --------------------------------------------------------------- la borla */
  // La carrera nueva cambia la borla por la manta amarilla en el lomo de quien va adelante (no tapa su cara) y la raya del frente.
  const borla: Container = d.nueva ? crearManta() : crearBorla();
  borlaCapa.addChild(borla);

  /* ------------------------------------------------------------- el cuadro */
  /** Una caja del cuerpo de quien corre, con el nombre: lo que no puede cortar la cámara. */
  const cuerpoDe = (p: Posicion, conNombre = false, quien?: number): Caja => {
    const w = LLAMA_LARGO * p.esc;
    const h = LLAMA_ALTO * p.esc + (conNombre ? forma.altoNombre : 0);
    // Con el nombre a la izquierda (celular), la caja también lo incluye: la cámara no lo corta.
    const izq = conNombre && quien !== undefined && p.esc === carr.esc && !carr.arriba ? (ancho(textoDe(quien, niveles.tope), nombrePx()) * 1.25 + nombrePx()) * 1.12 : 0;
    return { x: p.x + LLAMA_COLA * p.esc - izq, y: p.y - h, w: w + 6 * p.esc + izq, h };
  };

  interface Ficha {
    q: number;
    c: Corredora;
    p: Posicion;
    estilo: EstiloFicha;
    arriba: boolean;
    comp: number;
    esc: number;
    soyLider: boolean;
  }
  /** Una ficha del 3D: `nariz` es dónde va su hocico en la pista y `corre`, si sigue en pie. */
  interface Ficha3 {
    et: Etiqueta;
    persona: number;
    comp: number;
    nariz: number;
    corre: boolean;
    etiquetar: boolean;
    sinLugar: boolean;
    peso: number;
  }
  /** El ancla de la ficha de una llama: encima de su cabeza, la misma posición con que se dibuja. */
  const anclaFicha = (p: Posicion): { x: number; y: number } => ({ x: p.x + 6 * p.esc, y: p.y - LLAMA_ALTO * p.esc - 3 * P.u });
  /**
   * Cuánto se mueve el ancla de la ficha de `q` respecto del frente del grupo, en cuerpos por segundo, en el paso de la grilla de la hora `t` (`carrera-fichas-mov.ts`):
   * se calcula con la posición de la llama en las horas de la grilla, que es función de la hora, no con lo que hubo entre dos cuadros.
   */
  function velocidadDeAncla(q: number, t: number): number {
    const tg = pasoDe(t) / PASOS_POR_SEGUNDO, ta = tg - 1 / PASOS_POR_SEGUNDO;
    const p1 = posicion(q, tg), p0 = posicion(q, ta);
    if (!p1.visible || !p0.visible) return 0;
    const a1 = anclaFicha(p1), a0 = anclaFicha(p0);
    const dx = a1.x - (F0 + d.dist(tg) * P.w) - (a0.x - (F0 + d.dist(ta) * P.w));
    return (Math.hypot(dx, a1.y - a0.y) * PASOS_POR_SEGUNDO) / cuerpoPx();
  }
  /**
   * La ficha va con su llama y lo que la decisión de no pisar a otra cambia (un renglón, el modo) se desliza (`carrera-fichas-mov.ts`):
   * nunca salta. `quiere` es si la decisión la muestra; `llama(hora)` cuánto se mueve su ancla respecto del frente del grupo (cuerpos por segundo) en esa hora de la grilla
   * (cada paso que avanza la ficha pide la suya) y `cuerpo` los píxeles de un cuerpo en la pantalla.
   */
  function deslizarFicha(q: number, et: Etiqueta, ancla: { x: number; y: number }, quiere: boolean, t: number, llama: (hora: number) => number, cuerpo: number, lim: CajaF): boolean {
    const o = { ox: et.raiz.x - ancla.x, oy: et.raiz.y - ancla.y, visible: quiere, llama: llama(t), llamaEn: llama };
    const previo = fichasMov.get(q);
    const e = previo ? pasoFicha(previo, t, o, cuerpo) : estadoNuevo(t, o);
    fichasMov.set(q, e);
    et.raiz.alpha = e.alfa;
    et.raiz.visible = e.alfa > 0.01;
    if (!et.raiz.visible) return false;
    // Mientras se desliza, la ficha no se sale de lo que se ve de la pantalla (el deslizamiento llega un poco atrasado de lo que decidió `metida`):
    // el límite es continuo en la posición, así que tampoco salta.
    const esc = et.raiz.scale.x;
    const mitadW = (et.w * esc) / 2, izq = et.rotuloW * esc, mitadH = (et.h * esc) / 2;
    let x = ancla.x + e.ox, y = ancla.y + e.oy;
    const antes = { x, y };
    if (lim.x1 - lim.x0 > 2 * mitadW + izq) x = Math.max(lim.x0 + mitadW + izq, Math.min(lim.x1 - mitadW, x));
    if (lim.y1 - lim.y0 > 2 * mitadH) y = Math.max(lim.y0 + mitadH, Math.min(lim.y1 - mitadH, y));
    et.raiz.position.set(x, y);
    // Pegada al borde de la pantalla: la cámara la empuja (la ficha sigue al borde, que se mueve con la cámara); el auditor no la cuenta como un salto.
    return x !== antes.x || y !== antes.y;
  }
  /** Dónde va la ficha de una: arriba de la cabeza (proyector) o a la izquierda del cuerpo (celular), sin salirse de la pantalla ni meterse bajo la cabecera. */
  function ubicarFicha(et: Etiqueta, p: Posicion, arriba: boolean, comp: number, vz: number, lider = false): void {
    const esc = p.esc;
    let x: number, y: number;
    if (arriba) {
      x = p.x + 6 * esc;
      y = p.y - (LLAMA_ALTO * esc + (et.h * comp) / 2 + 3 * P.u);
    } else {
      x = p.x + (LLAMA_COLA * esc - 4 * P.u - (et.w * comp) / 2);
      y = p.y - (LLAMA_ALTO * esc) / 3;
      // La ficha amarilla es más grande, con sombra y borde, y la manta de quien va adelante flamea por detrás de la cola:
      // se corre hacia atrás lo que sobra, para que no tape el cuerpo ni se pegue a la manta.
      if (d.nueva && lider) x -= 8 * esc + 3 * P.u + 5 * comp;
    }
    // Ni debajo de la cabecera (la ficha amarilla es más alta que lo que se reservó).
    const arribaMin = limites().y0 + (et.h * comp) / 2;
    if (y < arribaMin) y = arribaMin;
    et.raiz.position.set(x, y);
  }
  /**
   * Dónde cae la ficha de la ganadora sin más (pegada a su llama y metida en lo que deja ver la pantalla), en el mundo y se vea o no:
   * lo que el cierre le reserva al nombre. Se mide en cada cuadro, después de ubicar la ficha y antes de que `resolverFichas` la
   * apague o la corra, para que no cambie cuando la ficha parpadea. Null mientras no hay ganadora ubicada.
   */
  let sitioFichaGanadora: CajaF | null = null;
  function sitioDeFicha(et: Etiqueta, comp: number): CajaF {
    const w = et.w * comp, h = et.h * comp;
    const c = { x0: et.raiz.x - w / 2 - et.rotuloW * comp, y0: et.raiz.y - h / 2, x1: et.raiz.x + w / 2, y1: et.raiz.y + h / 2 };
    const m = metida(c, limites());
    return m ? { x0: c.x0 + m.dx, y0: c.y0 + m.dy, x1: c.x1 + m.dx, y1: c.y1 + m.dy } : c;
  }
  /**
   * Lo que la pantalla deja ver del mundo, en coordenadas del mundo: debajo de la cabecera y encima del relator, sin pegarse a los bordes.
   * Se mide con lo que la cámara aplicó de verdad a la escena (`scene`: su acercamiento incluye el golpe y el de la emoción, que
   * `cam.zoom` no trae), no con la meta de la cámara.
   */
  /** Desde que cae el golpe las fichas no pasan de la parte de abajo del cartel de quien gana: los nombres de las que llegan detrás no quedan debajo de él. */
  function pisoDeFichas(): number {
    return k.coronado ? S.placaBajo(k.ganadores.length) + 4 * P.u : 0;
  }
  function limites(): CajaF {
    const sc = S.scene;
    const z = sc.scale.x || 1;
    const x = (px: number): number => sc.pivot.x + (px - sc.position.x) / z;
    const y = (py: number): number => sc.pivot.y + (py - sc.position.y) / z;
    return { x0: x(4 * P.u), x1: x(P.w - 4 * P.u), y0: y(Math.max(hudG.bajo + 3 * P.u, pisoDeFichas(), techoPorLaCara())), y1: y(P.bottom) };
  }
  /** Cuánto dura en pantalla la línea del relator que nombra a una (la echada, el cambio de punta). */
  const NOMBRADA_DUR = 2.5;
  /** Las que el relator nombra en `t`: su ficha no puede quedar tapada. */
  function nombradas(t: number): Set<number> {
    const s = new Set<number>();
    for (const e of d.tiempos.echadas) if (t >= e.t && t < e.t + NOMBRADA_DUR) s.add(e.quien);
    for (const c of d.cambiosDePunta) if (t >= c.t && t < c.t + NOMBRADA_DUR) s.add(c.quien);
    // Y a quien le pasa un obstáculo, mientras lleva la marca: el relator la nombra y su ficha no puede apagarse.
    for (const q of d.lanes) if (vistaObs.marcada(q, t)) s.add(q);
    return s;
  }
  /**
   * Las fichas no se pisan, en las dos carreras. Se ubican de la que más manda a la que menos: la que el relator nombra ahora,
   * la amarilla, las que se echaron y después el resto, de adelante hacia atrás. La que pisa a una ya puesta (más del 10 % de la
   * más chica) se corre un renglón arriba o abajo, alternando, sin irse más de dos renglones de su llama. Si no cabe, se calla ese
   * cuadro. Una ficha que no entra entera en la pantalla se corre hacia adentro, o se calla: nunca sale cortada. Es una función del
   * cuadro, sin azar. Desde la corona, la ficha de la ganadora manda más que todas (`ganadora`, su persona): no se calla por pisar a otra,
   * porque su nombre es lo que el cierre tiene que dejar a la vista hasta que el cartel lo toma. El nombre no se acorta acá: la forma del nombre es función de la hora (`carrera-nombre-nivel.ts`) y un nombre
   * que se acortaba por chocar en un cuadro cambiaba de golpe, sin fundido.
   */
  function resolverFichas(fichas: Ficha[], nombrados: ReadonlySet<number>, ganadora = -1): void {
    const puestas: CajaF[] = [];
    const lim = limites();
    // El letrero SALIDA cuenta como una caja ya puesta mientras se ve: las fichas lo pisaban y quedaba «SALI» con un nombre encima.
    const sal = salidaTxt;
    if (sal && !sal.destroyed && marcas.visible && sal.visible) {
      const w = sal.width, h = sal.height;
      const c = { x0: sal.x - sal.anchor.x * w, y0: sal.y - sal.anchor.y * h, x1: sal.x + (1 - sal.anchor.x) * w, y1: sal.y + (1 - sal.anchor.y) * h };
      if (c.x1 > lim.x0 && c.x0 < lim.x1 && c.y1 > lim.y0 && c.y0 < lim.y1) puestas.push(c);
    }
    const caja = (f: Ficha): CajaF => {
      const et = f.c.etiqueta;
      const w = et.w * f.comp, h = et.h * f.comp;
      return { x0: et.raiz.x - w / 2 - et.rotuloW * f.comp, y0: et.raiz.y - h / 2, x1: et.raiz.x + w / 2, y1: et.raiz.y + h / 2 };
    };
    /** Mete la ficha en la pantalla; falso si no entra entera o habría que irse demasiado lejos de su llama. */
    const encajar = (f: Ficha): boolean => {
      const et = f.c.etiqueta;
      const m = metida(caja(f), lim);
      if (!m) return false;
      et.raiz.position.set(et.raiz.x + m.dx, et.raiz.y + m.dy);
      return true;
    };
    // La amarilla se ubica primero, pegada a su llama; la que el relator nombra busca lugar después, sin empujarla.
    const manda = (f: Ficha): number => (f.soyLider || f.q === ganadora ? 5 : nombrados.has(f.q) ? 4 : f.estilo === "echada" ? 2 : 1);
    const orden = [...fichas].sort((a, b) => manda(b) - manda(a) || b.p.x - a.p.x);
    for (const f of orden) {
      const et = f.c.etiqueta;
      // Dónde cae su ficha sin más (y lo que ya se corrió para entrar en la pantalla): el tope de renglones cuenta desde ahí.
      const yNatural = et.raiz.y;
      if (!encajar(f)) {
        et.raiz.visible = false;
        continue;
      }
      const r = caja(f);
      if (pisaA(r, puestas)) {
        if (nombrados.has(f.q) && !f.soyLider) {
          // La que el relator nombra busca lugar debajo de su llama (justo bajo las patas y, si no, un renglón abajo y después arriba).
          // Nunca empuja a la amarilla, y si no hay lugar se queda donde está, por encima de todas.
          const buscar = (): number | null => {
            const cab = caja(f);
            if (f.arriba) {
              const h = cab.y1 - cab.y0;
              const dyPies = f.p.y + 3 * P.u + h / 2 - et.raiz.y;
              const c = { ...cab, y0: cab.y0 + dyPies, y1: cab.y1 + dyPies };
              if (dyPies > 0 && et.raiz.y + dyPies - yNatural <= LLAMA_ALTO * f.p.esc + RENGLONES_MAX * (h + 1) && c.y0 >= lim.y0 && c.y1 <= lim.y1 && !pisaA(c, puestas)) return dyPies;
            }
            return sitioLibre(cab, puestas, lim, false, et.raiz.y - yNatural, true);
          };
          const dy = buscar();
          if (dy !== null) et.raiz.y += dy;
        } else {
          // Un renglón arriba o abajo, alternando (sobre la cabeza, primero para arriba).
          const dy = sitioLibre(r, puestas, lim, f.arriba, et.raiz.y - yNatural);
          if (dy !== null) et.raiz.y += dy;
          else if (manda(f) < 4) {
            et.raiz.visible = false;
            continue;
          }
        }
      }
      puestas.push(caja(f));
      // El cuerpo de la amarilla también cuenta: ninguna otra ficha se le pone encima (la que se leía como suya era la de al lado).
      if (f.soyLider) {
        const b = cuerpoDe(f.p);
        puestas.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h });
      }
    }
  }

  /**
   * Para medir la marcha (`?auditar=marcha`, `scripts/audit-marcha.mjs`): en cada cuadro dibujado, la hora del juego y dónde está cada llama
   * en el mundo (los mismos números que reciben el 2D y el 3D). No cambia nada de lo que se dibuja.
   */
  const auditarMarcha = auditaCon("marcha");
  /**
   * Las fichas del 3D de este cuadro (persona, x, y, transparencia, x e y de la cabeza, escala, ancho, alto y ancho del rótulo de la izquierda), en píxeles de
   * pantalla, para la traza.
   */
  let fichas3Cuadro: number[][] = [];
  /** Las cajas de los letreros del 3D que se ven en este cuadro (x0, y0, x1, y1), en píxeles de pantalla, para la traza. */
  let letreros3Cuadro: number[][] = [];
  /** Las fichas de este cuadro que el borde de la pantalla dejó pegadas (para la traza). */
  const pegadas = new Set<number>();
  const trazaMarcha: { t: number; ref: number; llamas: [number, number, number, string | null, number][]; fichas: number[][]; letreros?: number[][] }[] = [];
  /**
   * Para el auditor de sólidos con navegador (`?auditar=solidos`, `scripts/audit-solidos.mjs --navegador`): cada dos cuadros dibujados, cada
   * llama (persona, x, dónde pisa, cuánto se levanta, tamaño y postura) y las piedras que se mueven, como las dibujó el motor; y una vez, los
   * sólidos fijos que calculó la escena y los que dibujó (en el 3D, leídos de three.js), con las horas del plan (la salida, el paso a los
   * carriles, la recta, la corona y cada echada) para sacar fotos en un momento dado. No cambia nada de lo que se dibuja.
   */
  const auditarSolidos = auditaCon("solidos");
  const volcadoSolidos = auditarSolidos
    ? { motor: "", cuadros: [] as { t: number; llamas: [number, number, number, number, number, string | null][]; moviles: SolidoDibujado[] }[], fijosCalculados: [] as SolidoDibujado[], fijosDibujados: [] as SolidoDibujado[], tropiezo: null as Tropiezo | null, tSalida: d.tSalida, tCarriles: d.tCarriles, tAbre: d.tAbre, tCrown: d.tCrown, echadas: d.tiempos.echadas.map((e) => e.t), n: d.n, w: 0, h: 0, done: false }
    : null;
  if (volcadoSolidos) (window as unknown as { __solidos: unknown }).__solidos = volcadoSolidos;
  let cuadroSolidos = 0;
  /** Las piedras que se mueven en `t` como las dibuja el 2D: las del cerro (con su tamaño del 2D) y la piedrita del tropiezo. */
  const movilesDel2D = (t: number): SolidoDibujado[] => {
    const out: SolidoDibujado[] = [];
    for (const f of efectosEn(t)) {
      if (f.tipo !== "piedras" || !f.piedras) continue;
      for (const p of f.piedras) {
        if (!p.visible) continue;
        const r = p.r2 * p.k, z0 = Math.max(0, p.alto - p.r);
        out.push({ tipo: "piedra", x: p.x, y: p.y, a: r, b: 0.5 * r, giro: 0, z0, z1: z0 + 1.64 * r });
      }
    }
    const pm = piedritaMovil(t);
    if (pm) out.push({ tipo: "piedrita", x: pm.x, y: pm.y, a: pm.a, b: pm.b, giro: pm.giro, z0: 0, z1: pm.alto, movil: true });
    return out;
  };
  if (auditarMarcha) {
    (window as unknown as { __marcha: unknown }).__marcha = {
      cuadros: trazaMarcha,
      meta: () => ({ caminata: (() => { const c = caminataDe(); return c ? { tarde: Math.max(...d.gente.map((g) => c.llega(g))) - d.tSalida, escalaMax: Math.max(...d.gente.map((g) => c.escala(g))), largoMax: Math.max(...d.gente.map((g) => c.largo(g))), cuerpo: cuerpoPx() } : null; })(), causas: d.causas, cuerpo: cuerpoPx(), filaPx: carr.altoFila, n: d.n, gente: d.gente, lanes: d.lanes, campeona: d.campeona, tSalida: d.tSalida, tAbre: d.tAbre, tCrown: d.tCrown, w: P.w, h: P.h, recta: RECTA, xs: Xs, metaX, f0: F0, altoFila: carr.altoFila, altoLlama: forma.alto, escGrupo: forma.esc, escCarril: carr.esc, nueva: d.nueva, arco: d.final.story.arc, echadas: d.tiempos.echadas.map((e) => ({ t: e.t, quien: e.quien })), obstaculos: (d.final.obstaculos ?? []).map((o) => ({ tipo: o.tipo, tq: d.tDeQ(o.q), carriles: o.carriles, malas: o.malas })), cambiosDePunta: d.cambiosDePunta, tDeQ: [0.25, 0.5, 0.75, 0.9, 1].map((q) => d.tDeQ(q)), tramos: d.tramos.map((tr) => ({ t0: tr.t0, t1: tr.t1, terreno: tr.terreno })), piedritas: listaPiedritas().map((r) => ({ x: r.x, fila: r.fila })), tropiezo: tropiezoDe() }),
    };
  }

  /** Cuánto va de lento el reloj de la recta contra el parejo: la llegada frenada se ve en cámara lenta, y no caminando. */
  const parejo = ((): number => { const t0 = d.tDeQ(0.3); return Math.max(1e-6, d.q(t0 + 0.05) - d.q(t0 - 0.05)); })();
  const ritmoEn = (t: number): number => (t <= d.tAbre + 0.06 || t >= d.tCrown - 0.06 ? 1 : Math.max(0.2, Math.min(1.5, (d.q(t + 0.05) - d.q(t - 0.05)) / parejo)));
  /** Los pasos que lleva cada una (`llama-marcha.ts`), contados sobre su lugar en cada hora. Se rehacen si cambia la pantalla. */
  const odometros = new Map<number, Odometro>();
  const semillaDe = (persona: number): number => (Math.imul(persona + 1, 0x9e3779b1) >>> 0) / 4294967296;
  const muestraDe = (p: Posicion, t: number, ritmo = ritmoEn(t)): Muestra => ({ x: p.x, y: p.y * ZC, esc: p.esc * TAM3D, ritmo, apura: suave((t - d.tAbre) / 1.2), visible: p.visible });
  function andarDe(persona: number, t: number, p: Posicion): Andar {
    let o = odometros.get(persona);
    if (!o) {
      // Antes de su tanda no se la ve: esas horas no hace falta contarlas, y son muchas juntas en el cuadro en que aparecen todas.
      const desde = (d.tandas[heatDe.get(persona) ?? -1]?.t0 ?? 0) - 1;
      odometros.set(persona, (o = new Odometro((tt) => muestraDe(posicion(persona, tt), tt), semillaDe(persona), 0.1, desde)));
    }
    return o.en(t, muestraDe(p, t, 1));
  }

  /** Lo más alto que salta quien gana en el festejo, `s` segundos después de cruzar, en píxeles del mundo: cada salto llega a esto y cada vez es más bajo. */
  function saltoFestejo(s: number): number {
    return saltoFestejoEn(s, P.u);
  }
  /** Cuánto está subida quien gana en el festejo, `s` segundos después de cruzar, en píxeles del mundo: dos brincos por segundo. */
  function saltoEn(s: number): number {
    return saltoActualEn(s, P.u);
  }

  /** La hora de juego en que cae el golpe: al terminar la foto de llegada (la carrera nueva no la tiene: a la hora del foco). */
  const tGolpe = d.tCrown + (d.nueva ? tiemposFoco(d.final.story.arc).golpe : d.horasFoto.golpe) / paceFactor();
  /** Cuándo cayó de verdad: la hora nominal, salvo que alguien haya saltado el show. `Infinity` si todavía no. */
  const golpeDe = (t: number): number => {
    if (!k.coronado) return Infinity;
    golpeEn ??= t;
    return Math.abs(golpeEn - tGolpe) < 0.25 ? tGolpe : golpeEn;
  };
  /** La foto de llegada en la hora `real`. Antes del golpe nunca pasa de su último instante: quien ganó se enciende con el golpe y no con el reloj. */
  const desdeElCruce = (real: number, golpe: number): number => (k.coronado ? d.horasFoto.golpe + Math.max(0, real - golpe) * paceFactor() : Math.min((real - d.tCrown) * paceFactor(), d.horasFoto.golpe - 1e-6));
  const fotoEn = (real: number, golpe: number): EstadoFoto | null => estadoFoto(desdeElCruce(real, golpe), motionReduced(), d.horasFoto);
  /** Los aguayos del camino que ya sonaron al abrirse: una tela al viento, corta y baja. Los de las tandas suenan juntos, con el plan. */
  let telas = -1;
  const sonarTelas = (t: number): void => {
    const van = picnicDeAhora().mantas.filter((m) => m.baja > d.tSalida && t >= m.baja + BAJA).length;
    if (telas >= 0 && van > telas && t < picnicDeAhora().tFiesta) k.sonido.viento(0.4, 0, van);
    telas = Math.max(telas, van);
  };
  /** Cuántas veces ya sonó una luz de la foto: cada premio antes del primero lleva su nota, cada vez más alta. La primera se enciende callada. */
  let luces = 0;
  const sonarLuces = (s: number): void => {
    const horas = [...new Set(d.horasFoto.enciende.slice(1))].filter((h) => h <= s).length;
    if (horas > luces && !k.coronado) k.sonido.tono(6 + horas, "evento", { dur: 0.16, vol: 0.05 });
    luces = Math.max(luces, horas);
  };
  /** `real` es la hora del show y `t` la de la escena, que se queda en el cruce mientras dura la foto (`horaDeLaEscena`). */
  function dibujar(real: number): void {
    // La carrera nueva no tiene foto: nada se congela.
    const hasta = d.nueva ? d.tCrown : golpeDe(real);
    const t = horaDeLaEscena(real, d.tCrown, hasta), enFoto = enLaFoto(real, d.tCrown, hasta);
    if (t < d.tCrown - LLEGADA_ANTES || t >= d.tCrown) frente = null;
    const vz = cam.zoom || 1;
    if (!tres) pintarSuelo(t);
    if (!tres) fiesta?.cuadro(t, cam.x, vz);
    if (!tres) lugar2D?.cuadro(t, cam.x);
    const cuadroMarcha: [number, number, number, string | null, number][] = [];
    const llamasSolidos: [number, number, number, number, number, string | null][] = [];
    const gente3: Corredora3D[] = [];
    const fichas3: Ficha3[] = [];
    // El cielo se mueve con la cámara, más despacio.
    const periodo = 1.4 * P.w;
    const desp = -((cam.x * 0.12) % periodo);
    montes.forEach((m, j) => {
      m.position.set(desp + j * periodo - (j === 0 ? periodo : 0), 0);
      m.alpha = 1;
    });
    // Los que se ven: las del grupo y, con tandas, las de la tanda que corre (y las que se echaron en la anterior).
    const quienes = new Set<number>(d.gente.length ? d.gente : d.lanes);
    if (d.tandas.length && t < d.tSalida) for (const [i, h] of d.tandas.entries()) if ((!i || t >= h.t0 - ANTES_DEL_CARTEL) && t < h.tFin + ECHADA_VISIBLE + 0.1) for (const m of h.miembros) quienes.add(m);
    // Las de la última tanda se quedan de picnic en la largada hasta que la carrera llega al pueblo.
    const ultima = d.tandas.at(-1);
    if (ultima && t >= ultima.tCierra && t < picnicDeAhora().tFiesta) for (const m of ultima.noPasan) quienes.add(m);
    for (const q of [...enUso.keys()]) if (!quienes.has(q)) soltar(q);
    const px = nombrePx();
    const lider = estable(t);
    const corona = t - d.tCrown;
    // La ficha grande pasa con la marca y la borla (o el aro) se desliza hasta ella.
    const bp = posicionBorla(t, lider);
    const duenia = bp?.duenia ?? lider;
    let rayaMax = -Infinity;
    estelas.clear();
    pintarPicnic(t);
    pintarCintaMeta(t, corona);
    acomodarMeta(t);
    acomodarSalida();
    const fichas: Ficha[] = [];
    const deLlamas: { q: number; et: Etiqueta; p: Posicion; dentro: boolean }[] = [];
    const nombrados = nombradas(t), enVineta = vinetaEn(vinetas, t * estira)?.pasos.map((p) => p.quien) ?? [];
    for (const q of quienes) {
      const c = tomar(q);
      const p = posicion(q, t);
      if (auditarMarcha && p.visible) cuadroMarcha.push([q, p.x, p.y, p.momento?.kind ?? null, p.alza ?? 0]);
      if (!p.visible) {
        c.raiz.visible = false;
        c.etiqueta.raiz.visible = false;
        c.etiqueta.raiz.alpha = 1;
        fichasMov.delete(q);
        continue;
      }
      const post = c.llama;
      if (d.nueva && p.momento?.kind !== "echada" && (!d.tandas.length || t >= d.tSalida)) {
        const xh = p.x + LLAMA_HOCICO * p.esc;
        if (xh > rayaMax) rayaMax = xh;
      }
      if (d.nueva && p.velocidad > 0.5 && p.momento?.kind !== "echada" && t >= d.tSalida + 0.3) {
        // Tres rayitas que se alargan con el paso, a la altura del lomo, del hocico a la cola y más atrás.
        const largo = (34 + 10 * Math.sin(t * 9 + c.fase)) * p.esc;
        for (const [a, h] of [[0.0, 52], [0.25, 36], [0.5, 22]] as const) {
          estelas.moveTo(p.x + (LLAMA_COLA - 4 - a * 30) * p.esc, p.y - h * p.esc).lineTo(p.x + (LLAMA_COLA - 4) * p.esc - largo * (1 - a * 0.5), p.y - h * p.esc).stroke({ width: Math.max(1.6 * P.u, 2.2 * p.esc), color: 0xffffff, alpha: 0.6, cap: "round" });
        }
      }
      if (p.momento?.kind === "trote") {
        // El polvo del trote: tres bocanadas detrás de las patas, que se agrandan y se desvanecen (función de la hora, sin azar).
        for (let i = 0; i < 3; i++) {
          const ciclo = (t * 2.2 + i / 3 + c.fase) % 1;
          estelas.circle(p.x + (LLAMA_COLA - 8 - ciclo * 46) * p.esc, p.y - (3 + ciclo * 14) * p.esc, (4 + ciclo * 9) * p.esc).fill({ color: 0xd9cdb4, alpha: 0.5 * (1 - ciclo) });
        }
      }
      c.raiz.visible = true;
      c.raiz.position.set(p.x, p.y - (p.alza ?? 0));
      c.raiz.scale.set(p.esc);
      const lying = p.momento?.kind === "echada";
      // La que se acaba de echar queda por encima de las que pasan: la echada no se tapa.
      const reciente = lying && (p.momento?.p ?? 9) < 4;
      c.raiz.zIndex = p.y + (reciente ? 1e5 : 0);
      const ph = t * (p.velocidad > 0.5 ? 13 : 5) + c.fase;
      let momento = p.momento;
      const gana = corona > 0 && d.premiadas.includes(q);
      if (gana) {
        // Festeja: salta. Recién con el golpe: en la foto está congelada como las demás.
        const s = corona;
        c.raiz.position.y = p.y - saltoEn(s);
        momento = null;
      }
      post.pose(ph, corona > 0 && !gana ? 0 : p.velocidad, momento);
      if (volcadoSolidos) llamasSolidos.push([q, c.raiz.position.x, p.y, p.y - c.raiz.position.y, p.esc, momento?.kind ?? null]);
      if (tres && !(lying && t >= picnicDeAhora().tFiesta)) gente3.push({
        persona: q, x: p.x, y: p.y, salto: p.y - c.raiz.position.y, esc: p.esc, velocidad: corona > 0 && !gana ? 0 : p.velocidad, momento: gana ? { kind: "festejo", p: corona } : momento,
        andar: andarDe(q, t, p), semilla: semillaDe(q), ...(lying ? { frena: t < d.tSalida ? 0.8 : trayectorias.frenadoDe(q) } : {}),
      });
      // La marca de la llama ("!", "?!") se lee desde el fondo: en la pantalla nunca mide menos que un nombre.
      if (post.marca.visible) post.marca.scale.set(Math.max(1, minimoPx("nombre", P.w, P.h) / (26 * p.esc * vz)));
      // La etiqueta: pegada al cuerpo.
      const et = c.etiqueta;
      // En los últimos 3 s nada marca a quien va adelante (ni la ficha amarilla ni la manta ni el aro): es el cabeza a cabeza.
      const soyLider = q === duenia && !lying && !enVineta.includes(q) && t < d.tCrown - LLEGADA_ANTES;
      // En el 3D, desde el golpe y nunca antes, la ficha de quien ganó va dorada y por encima de las demás.
      // Con varios premios, la de cada premiada, aunque la primera manda.
      const finalChip = tres ? finalChipDecision(q, d.premiadas, k.coronado) : null;
      // Quien está en la viñeta se señala igual, se vaya o se quede: recién echada su ficha va de rosado.
      const saliendo = enVineta.includes(q);
      const estilo = lying ? "echada" : soyLider || finalChip?.gold ? "lider" : "normal";
      // La forma del nombre sale de la hora: cuando cambia cuántas siguen en carrera, o cuando esta se echa, el nombre viejo se va
      // mientras llega el nuevo (`carrera-nombre-nivel.ts`).
      const fn = frente && !lying ? { de: frente.nivel, a: frente.nivel, mezcla: 1 } : formaEn(niveles, t, lying ? (d.tiempos.cae.get(q) ?? t - (p.momento?.p ?? 0) * ECHADA_DUR) : Infinity);
      // La ficha lleva la marca de alerta mientras a la llama le pasa algo: un obstáculo de la recta o su tropiezo en la piedrita.
      const tzm = tropiezoDe();
      const marcada = !lying && (vistaObs.marcada(q, t) || (!!tzm && tzm.quien === q && t >= tzm.t - MARCA_TROPIEZO[0] && t < tzm.t + MARCA_TROPIEZO[1]));
      ponerEtiqueta(et, textoDe(q, fn.a), fn.mezcla < 1 ? textoDe(q, fn.de) : "", fn.mezcla, saliendo ? px * 1.2 : px, estilo, !finalChip?.gold, marcada);
      // La ficha nunca se ve más chica que el piso del kit (16 px en el celular, el 2,6 % del alto en el proyector).
      const comp = Math.max(1, Math.min(2.2, minimoPx("nombre", P.w, P.h) / (px * vz)));
      et.raiz.scale.set(comp);
      const enCarril = t >= d.tAbre && d.lanes.includes(q);
      const arriba = enCarril ? carr.arriba : forma.arriba;
      const esc = p.esc;
      // Desde el golpe, la ficha de quien gana manda como la amarilla: se ubica primero y queda por encima de las demás.
      if (tres) fichas3.push({ et, persona: q, comp, nariz: p.x + LLAMA_HOCICO * p.esc, corre: !lying, etiquetar: false, sinLugar: false, peso: pesoDeFicha({ amarilla: soyLider, dorada: !!finalChip?.onTop && q === d.campeona, marcada: marcada || !!finalChip?.onTop, reciente, sale: saliendo }) });
      else {
        ubicarFicha(et, p, arriba, comp, vz, soyLider);
        if (q === d.campeona) sitioFichaGanadora = sitioDeFicha(et, comp);
      }
      et.raiz.zIndex = nombrados.has(q) ? 4e6 : soyLider || finalChip?.onTop ? 3e6 : reciente ? 2e6 : 1e6;
      // Las que quedaron lejos de la pantalla no se dibujan.
      const dentro = p.x > cam.x - P.w / (2 * vz) - 300 && p.x < cam.x + P.w / (2 * vz) + 300;
      c.raiz.visible = dentro;
      // En el celular no hay lugar para que los nombres de todas las que se echaron queden a la vista: a los 2,5 s se va la ficha y queda la llama echada.
      const sinLugar = P.retrato && lying && (p.momento?.p ?? 0) > 5;
      // Cuando cae el golpe, quien gana ya tiene su cartel: en el 2D la ficha sobra (el nombre aparecía tres veces). En el 3D queda solo la suya.
      const sobra = d.nueva && ((k.coronado && q === d.campeona && !tres) || p.x + LLAMA_HOCICO * p.esc < cam.x - P.w / (2 * vz) + 4 * P.u);
      et.raiz.visible = dentro && p.etiquetar !== false && !sinLugar && !sobra;
      if (tres) {
        const f = fichas3[fichas3.length - 1];
        if (f) {
          f.etiquetar = p.etiquetar !== false;
          // Con el cartel en pantalla, las fichas de quienes no ganaron se apagan con el fundido de siempre y queda solo la de quien ganó.
          f.sinLugar = sinLugar || sobra || !(finalChip?.shows ?? true);
        }
      } else {
        if (et.raiz.visible) fichas.push({ q, c, p, estilo, arriba, comp, esc, soyLider });
        deLlamas.push({ q, et, p, dentro });
      }
    }
    if (!tres) {
      resolverFichas(fichas, nombrados, k.coronado ? d.campeona : -1);
      // Lo que decidió resolverFichas se aplica deslizando (M9): la ficha sigue a su llama y no salta de un cuadro al otro.
      const lim = limites();
      pegadas.clear();
      for (const r of deLlamas) {
        // La que se aleja de la pantalla se apaga como cualquiera que se calla (en 0,3 s), no de golpe.
        const quiere = r.et.raiz.visible && r.dentro;
        if (!r.dentro && !fichasMov.has(r.q)) {
          r.et.raiz.alpha = 1;
          r.et.raiz.visible = false;
          continue;
        }
        if (deslizarFicha(r.q, r.et, anclaFicha(r.p), quiere, t, (hora) => velocidadDeAncla(r.q, hora), cuerpoPx(), lim)) pegadas.add(r.q);
      }
    }
    pintarPorton(t);
    pintarObstaculos(t);
    if (Number.isFinite(rayaMax)) rayaX = rayaMax;
    // La borla: pasa de una a otra (se calculó antes del bucle).
    // A quien está en la viñeta no se le pone encima la marca de quien va primero: dirían dos cosas a la vez.
    borla.visible = !!bp && !enVineta.includes(bp.duenia) && t < d.tCrown - LLEGADA_ANTES && (!d.tandas.length || t >= ((d.tandas[0] as Tanda).salidas[0] as number));
    if (bp) {
      borla.position.set(bp.x, bp.y);
      borla.scale.set(bp.esc);
      if (d.nueva) (borla as Container & { flamea?(hora: number): void }).flamea?.(t);
    }
    if (d.nueva) pintarRaya(t);
    // En el celular el cartel de quien gana cae justo sobre la cinta: ya no hay nada que medir, y debajo del cartel asomaba a medias.
    // Desde la vista de frente tampoco: la meta ya está ahí. Y en la foto queda la imagen sola, sin un nombre.
    cinta.visible = !(d.nueva && P.retrato && k.coronado) && !enFoto && !(tres && !d.nueva && t >= d.tCrown - LLEGADA_ANTES);
    etiquetas.visible = !enFoto;
    // Con el 3D la foto sale en su propio lienzo. Sin él se arma acá, a la misma hora: la sala y un aparato sin 3D cuentan lo mismo a la vez.
    if (!d.nueva) sonarTelas(real);
    if (!d.nueva && real >= d.tCrown) sonarLuces(desdeElCruce(real, golpeDe(real)));
    const foto2D = tres || d.nueva ? null : fotoEn(real, golpeDe(real));
    fotoG.clear();
    fotoG.visible = !!foto2D;
    if (foto2D) for (const f of franjasDeLaFoto(foto2D, P.w)) fotoG.rect(f.x, 0, f.ancho, P.h).fill({ color: f.color, alpha: f.alfa });
    // Sin el 3D, a quien ya encendió la foto la rodea un aro de oro, que queda hasta el golpe.
    if (foto2D && !k.coronado) for (const lugar of encendidosEn(desdeElCruce(real, golpeDe(real)), d.horasFoto)) {
      const p = posicion(d.premiadas[lugar] as number, d.tCrown), c = cam.toScreen(p.x + 8 * p.esc, p.y - 46 * p.esc, P.w, P.h);
      fotoG.circle(c.x, c.y, 62 * p.esc * vz).stroke({ width: 5 * P.u, color: YELLOW });
    }
    // La cinta: el cursor lleva la cara de quien va adelante.
    if (Math.abs(finDeLaCinta(t) - hudG.cinta.x1) > 0.25) pintarCinta();
    const c = hudG.cinta;
    // La cara del cursor es la de quien va adelante en la lista (no la que lleva la marca): sin marca no pasa a ser la de una finalista.
    // En los últimos tres segundos la cinta no señala a nadie: el aro sigue el avance y la cara se apaga. Cuando la marca pasa a otra (la de siempre),
    // la cara no cambia de golpe ni se apaga: la nueva entra encima de la vieja en 0,3 s, desde la hora de la marca (`carrera-cara.ts`).
    // En las tandas no hay marca y la cara no se ve hasta la salida: ahí entra en 0,3 s y no de golpe (`cuantoCara`).
    ponerCaras(cursorCaraSale, cursorCara, caraEn(t, quienCara, cambiosCara), cuantoCara(d, t), k.figura, c.cara * 1.64);
    cursor.position.set(cintaXa + clamp01(d.frac(t)) * (cintaXb - cintaXa), c.y + c.h / 2);
    // El cartel de los nombres: del vuelo a la salida.
    if (d.tandas.length) {
      // Con tandas: los nombres de la tanda que corre, a un costado y en orden; quien pasa se enciende y, cuando pasó la última, las demás se apagan.
      const tarjeta = tarjetaDeTanda(d.tandas, t), h = tarjeta?.h;
      ponerCartel(h?.miembros ?? [], tarjeta?.alfa ?? 0, {
        lado: "izquierda",
        estado: (i) => (h && h.pasan.some((p2, j) => p2 === i && (h.salidas[j] as number) <= t) ? 1 : h && t >= seApagaEn(h, i) ? 2 : 0),
      });
    } else {
      // Hasta 30: todos juntos, enteros, antes de la salida.
      const aparece = suave((t - (d.tVuelo - 0.3)) / 0.4) * (1 - suave((t - (d.tSalida - 0.15)) / 0.3));
      // Con 12 o menos, el cartel va a un costado (en el proyector) y no tapa al grupo.
      // Acostada, el corral queda a la izquierda: la tarjeta va del otro lado, sobre el campo vacío, y no tapa a nadie. Con pocas, las llamas van
      // más al medio y el lugar libre es el de la izquierda.
      ponerCartel(d.names.map((_, i) => i), aparece, { lado: P.retrato || d.nueva ? (!P.retrato && d.gente.length <= 12 ? "izquierda" : "centro") : d.gente.length <= 6 ? "izquierda" : "derecha" });
    }
    // `ref` es el frente común del grupo en este cuadro (el camino que avanza igual para todas): contra él se mide lo que se mueve cada llama.
    if (tres) dibujar3D(t, gente3, fichas3, bp, corona, real);
    pintarSalidas(t);
    if (volcadoSolidos && cuadroSolidos++ % 2 === 0) {
      const tz = tropiezoDe();
      if (!volcadoSolidos.motor) {
        // Una vez: lo que calculó la escena y lo que dibujó. En el 2D las rocas y las matas son manchas del suelo, sin alto: solo cuentan las piedritas.
        volcadoSolidos.motor = tres ? "3d" : "pixi";
        volcadoSolidos.tropiezo = tz;
        volcadoSolidos.w = P.w;
        volcadoSolidos.h = P.h;
        const fijas = listaPiedritas().filter((_, k2) => k2 !== tz?.piedrita);
        volcadoSolidos.fijosCalculados = [...(tres ? listaRocas() : []), ...fijas].map((r) => ({ tipo: r.tipo, x: r.x, y: r.y, a: r.a, b: r.b, giro: r.giro, z0: 0, z1: r.alto }));
        volcadoSolidos.fijosDibujados = tres?.solidos ? tres.solidos().fijos : volcadoSolidos.fijosCalculados.map((s) => ({ ...s }));
      }
      volcadoSolidos.cuadros.push({ t, llamas: llamasSolidos, moviles: tres?.solidos ? tres.solidos().moviles : movilesDel2D(t) });
      if (t > d.tCrown + 1) volcadoSolidos.done = true;
    }
    if (auditarMarcha) {
      // Las fichas, después de deslizar (M9): persona, x, y y transparencia (0 si no se ve).
      const cuadroFichas: number[][] = [];
      for (const r of deLlamas) cuadroFichas.push([r.q, r.et.raiz.x, r.et.raiz.y, r.et.raiz.visible ? r.et.raiz.alpha : 0, r.p.momento?.kind === "echada" ? 1 : 0, pegadas.has(r.q) ? 1 : 0]);
      trazaMarcha.push({ t, ref: F0 + d.dist(t) * P.w, llamas: cuadroMarcha, fichas: tres ? fichas3Cuadro : cuadroFichas, ...(tres ? { letreros: letreros3Cuadro } : {}) });
    }
  }

  /**
   * Los nombres en la vista de frente (`carrera-fichas-frente.ts`): en renglones parejos encima de las cabezas. Cuántos renglones, y si van con el
   * apellido o con la inicial, se decide una vez con el corte (`frente`). En la foto (`carrilPx` en cero) no hay nombres.
   */
  function fichasDeFrente(fichas: readonly { et: Etiqueta; persona: number }[], carrilPx: number): void {
    // La letra legible de siempre. El acercamiento del 2D acá no cuenta: con él las fichas salían hasta el doble de grandes.
    const comp = Math.max(1, minimoPx("nombre", P.w, P.h) / nombrePx());
    const vistas = fichas.flatMap((f) => {
      const pan = d.lanes.includes(f.persona) ? tres?.pantallaDe(f.persona) : null;
      f.et.raiz.visible = false;
      fichasMov.delete(f.persona);
      return pan && asomaDeFrente(pan, P.w) ? [{ ...f, comp, pan }] : [];
    }).sort((a, b) => a.pan.x - b.pan.x);
    // En un paso que no se dibuja la cámara todavía es la de antes del corte.
    if (!vistas.length || carrilPx <= 0 || pasoIntermedio()) return;
    const aire = 4 * P.u, hoja = { ancho: P.w, borde: 6 * P.u, aire, carrilPx };
    const techo = techoDeFrente(vistas.map((f) => f.pan), P.u);
    /** Lo que ocupa un renglón: la ficha más alta, con la cara que asoma por arriba. */
    const renglon = (): number => Math.max(...vistas.map(({ et, comp }) => Math.max(et.h, et.cara?.visible ? et.cara.height : 0) * comp)) + aire;
    const anchos = (): number[] => vistas.map(({ et, comp }) => (et.w + et.rotuloW) * comp);
    if (!frente) {
      const alta = Math.max(...vistas.map(({ et, comp }) => et.h * comp)), libre = libreDeFrente(techo, P.top - alta / 2, tres?.letreros() ?? [], aire), px = nombrePx();
      const niveles3 = ([3, 2] as const).filter((n) => n <= niveles.tope);
      const poner = (nivel: Nivel): void => {
        frente = { nivel, renglones: 1 };
        for (const f of vistas) ponerEtiqueta(f.et, textoDe(f.persona, nivel), "", 1, px, "normal");
      };
      const formas = niveles3.map((nivel) => {
        poner(nivel);
        return { anchos: anchos(), renglon: renglon() };
      });
      const elegida = formaDeFrente(formas, libre, hoja);
      poner(niveles3[elegida.forma] ?? niveles.tope);
      frente = { nivel: niveles3[elegida.forma] ?? niveles.tope, renglones: elegida.renglones };
    }
    const alto = renglon();
    const lugares = lugaresDeFrente(vistas.map(({ et, comp, pan }) => ({ x: pan.x, izq: (et.w / 2 + et.rotuloW) * comp, der: (et.w / 2) * comp })), Math.min(frente.renglones, vistas.length), hoja);
    vistas.forEach(({ et, comp }, i) => {
      const { x, renglon: r } = lugares[i]!, y = alturaDeFrente(techo, r, alto, et.h * comp, aire);
      et.raiz.scale.set(comp);
      et.raiz.alpha = 1;
      et.raiz.visible = y > P.top;
      et.raiz.position.set(x, y);
      et.raiz.zIndex = 1e6 - r;
    });
  }

  /**
   * El cuadro del prototipo 3D: le pasa a la vista lo que el 2D ya puso (posiciones, posturas, cámara del director) y,
   * con la cámara de este cuadro, lleva cada ficha de nombre a donde cae la cabeza de su llama en la pantalla.
   */
  function dibujar3D(
    t: number,
    gente: Corredora3D[],
    fichas: Ficha3[],
    bp: { x: number; esc: number; pie: number; y: number; duenia: number; vuela?: boolean } | null,
    corona: number,
    real: number,
  ): void {
    if (!tres) return;
    const vz = cam.zoom || 1;
    const medir = auditaCon("3d");
    fichas3Cuadro = [];
    const medidas: { persona: number; px: number; alto: number; ancho: number; x: number; y: number }[] = [];
    const borla3: Borla3D | null = bp && borla.visible ? { x: bp.x, pie: bp.pie, alto: bp.pie - bp.y, radio: BORLA_RADIO * bp.esc, duenia: bp.duenia, manta: d.nueva, vuela: bp.vuela } : null;
    // La cámara: hasta que se abre la recta mira lo que mira el director del 2D; de ahí al festejo la lleva `carrera-camara.ts`, que solo lee
    // dónde pisa cada finalista (de la recta, de la llegada, de la foto y de la ganadora desde el golpe).
    const golpe = golpeDe(real);
    const escMedia = gente.length ? gente.reduce((a, c) => a + c.esc, 0) / gente.length : 0.5;
    // Acostada, un poco más abajo: el relator tapaba las patas de la última fila.
    const cerca = cercaEnLaPista(t), cam3 = { x: cam.x, y: cam.y + (P.retrato ? cerca.baja : (0.03 * P.h) / vz), zoom: vz * cerca.k, rot: cam.rot }, base = camara3D(cam3, P.w, P.h, P.u, escMedia);
    // La cámara pide además dónde pisan en las horas de la grilla por las que pasa entre dos cuadros: no depende de los cuadros que hubo.
    // Quien gana lleva lo más alto de su salto del festejo: la cámara deja debajo del cartel su cabeza en lo alto del salto, no la que pisa el suelo
    // (el salto la subía por detrás del cartel y el auditor de emoción medía 21 % tapado).
    const puestosEn = (tt: number): Puesto[] => d.lanes.map((q) => {
      const p = posicion(q, tt);
      return { persona: q, x: p.x, y: p.y, esc: p.esc, salto: q === d.campeona ? saltoFestejo(tt - golpe) : 0 };
    });
    const puestos = puestosEn(real);
    // La hora del golpe es la del kit (`crear.ts`): lo que tarda el foco, en segundos reales, pasa a hora de juego dividido por el ritmo.
    director3D ??= crearCamara3D({
      marco: { w: P.w, h: P.h, u: P.u }, tAbre: d.tAbre, tCrown: d.tCrown, tGolpe, metaX,
      carriles: { y0: carr.y0, y1: carr.y1, n: carr.n, esc: carr.esc },
    });
    // En el cierre, la cámara deja lugar para el cartel (con su rebote de entrada), debajo la ficha con el nombre de la ganadora y debajo su llama entera.
    const fichaGana = fichas.find((f) => f.persona === d.campeona);
    // El piso es el relator con el texto que tenga: si cambia de renglones, la cámara lo sigue de a poco.
    const aireCierre = Math.max(5, 4 * P.u);
    const altoFicha = fichaGana ? (fichaGana.et.h + 2 * BORDE_AMARILLA) * fichaGana.comp + 3 * P.u + aireCierre : 0;
    const bajoCartel = S.placaBajo(k.ganadores.length, true) + aireCierre;
    if (golpeEn !== null) {
      const piso = Math.min(P.bottom, S.piso()) - aireCierre;
      pisoSuave = pisoSuave === null || real < pisoEn || real - pisoEn > 0.25 ? piso : pisoSuave + (piso - pisoSuave) * (1 - Math.exp(-(real - pisoEn) / 0.12));
      pisoEn = real;
    }
    const pisoCierre = pisoSuave ?? P.bottom - aireCierre;
    const alCostado = !!fichaGana && nombreAlCostado({ banda: pisoCierre - bajoCartel, alto: ALTO_FESTEJO * P.h, w: fichaGana.et.w * fichaGana.comp, h: altoFicha, ancho: P.w });
    const dirigida = director3D.cuadro({ t: real, puestos, puestosEn, base, ganadora: d.campeona, golpeEn, bajoCartel: bajoCartel + (alCostado ? 0 : altoFicha), pisoCierre });
    subeFoco = alCostado ? 0 : altoFicha / 2;
    const pose = dirigida.plano === "base" ? null : dirigida.pose;
    // Con el show a horario, el 3D se dibuja una vez por cuadro, en el último paso (`en-hora.ts`), como en el enchufe de los demás juegos.
    // Con la escena de quien ganó ya encima, no se dibuja.
    const reloj = t * estira, seVa = quienSenala(vinetas, reloj), enVineta = vinetaEn(vinetas, reloj)?.pasos.map((p) => p.quien) ?? [], marcos = salidas?.marcos(reloj) ?? [];
    if (!caraDelShow()?.tapaElJuego())
      if (!pasoIntermedio()) tres.frame({ t, w: P.w, h: P.h, u: P.u, cam: cam3, sigue: d.nueva ? 1 : suave((t / d.tVuelo - 0.55) / 0.4), pose, gente, borla: borla3, sale: seVa ? { persona: seVa.quien, k: seVa.k } : null, vineta: vinetas.length ? { marcos, preparar: reloj < (vinetas[0]?.abre ?? 0) } : null, gestos: gestosEn(vinetas, reloj), campeona: d.campeona, corona, horas: HORAS_Q.map((q) => d.tDeQ(q)), efectos: efectosEn(t), marcaMin: minimoPx("nombre", P.w, P.h), piedrita: piedritaMovil(t), angosta: dirigida.angosta ?? null, foto: d.nueva ? null : fotoEn(real, golpe), encendidas: quienesSeEncienden(d, real, desdeElCruce(real, golpe), corona) });
    if (dirigida.angosta || dirigida.plano === "foto") {
      fichasDeFrente(fichas, dirigida.angosta?.carrilPx ?? 0);
      return;
    }
    // Los letreros SALIDA y META, mientras se ven, cuentan como cajas ya puestas (como SALIDA en el 2D): las fichas los tapaban.
    const letreros = tres.letreros();
    if (auditarMarcha) letreros3Cuadro = letreros.map((c) => [c.x0, c.y0, c.x1, c.y1]);
    // En la largada con pantalla angosta el grupo va junto y en diagonal: antes de la salida las fichas se turnan por el lugar
    // de cada llama en la formación de salida (la de adelante primero), y desde la salida quedan solo las fichas de las que van
    // más adelante en la pista, en el orden en que van en esta hora, hasta que se abre la recta y el grupo queda en carriles.
    const ordenLargada = P.retrato && t < d.tAbre
      ? t < d.tSalida
        ? [...d.gente].sort((a, b2) => d.orden.rango(a) - d.orden.rango(b2) || a - b2)
        : [...fichas].sort((a, b2) => b2.peso - a.peso || (tres?.pantallaDe(b2.persona)?.x ?? -Infinity) - (tres?.pantallaDe(a.persona)?.x ?? -Infinity)).map((f) => f.persona)
      : [];
    // Dónde va cada una lo decide `carrera-fichas-3d.ts`: ninguna ficha dibujada pisa a otra ni la cabeza de otra llama, y si no entran todas se ven menos
    // y enteras. La que va adelante manda y siempre está: la amarilla y la que va primera por el hocico (en los últimos tres segundos nadie lleva la marca).
    const enCabeza = t >= d.tCrown - LLEGADA_ANTES;
    const primera = t >= d.tSalida && t < d.tCrown ? puntera(t, fichas) : -1;
    const lim: CajaF = { x0: 4 * P.u, x1: P.w - 4 * P.u, y0: pose || !P.retrato ? hudG.bajo + 3 * P.u : P.top, y1: P.bottom };
    const pedidas: (FichaPedida & { et: Etiqueta; e: number; borde: number })[] = [];
    for (const f of fichas) {
      const pan = tres.pantallaDe(f.persona);
      const et = f.et;
      et.raiz.visible = false;
      et.raiz.alpha = 1;
      if (!pan) continue;
      const dentro = pan.x > -40 && pan.x < P.w + 40 && pan.y > P.top - 20 && pan.y < P.bottom + 40;
      // La ficha mide en la pantalla lo mismo que en el 2D (`comp` por el acercamiento) y se apoya sobre la cabeza. Con la cámara del
      // director 3D el acercamiento del 2D no cuenta (las llamas miden lo que mide la perspectiva): la letra es la legible de siempre.
      const e = f.comp * (pose ? 1 : vz);
      et.raiz.scale.set(e);
      et.raiz.zIndex = f.peso + pan.y;
      // Con la cámara del director 3D, las llamas que quedan lejos no llevan ficha: las de menos del 6 % del alto de la pantalla (en la recta y en la
      // llegada por igual: con la cámara de la meta de antes el umbral de la llegada era del 12 %, y de costado el carril del fondo quedaba justo en él y su nombre parpadeaba).
      const minAlto = 0.06 * P.h;
      // Y en la llegada no se etiqueta a una echada: una que quedó atrás a la vista tenía su ficha flotando atenuada sobre el horizonte.
      const sigueEnCarrera = !enCabeza || (d.tiempos.cae.get(f.persona) ?? Infinity) > t;
      const enLargada = startChipShows(f.persona, ordenLargada, P.retrato, t, d.tSalida, d.tAbre);
      // Desde que cruza, la ficha dorada no le tapa el cuerpo a su llama. En el cierre, además, espera a que la cámara la acomode debajo del cartel.
      const dorada = f.peso === PESO_MANDA && t >= d.tCrown;
      const cierre = golpeEn !== null && f.persona === d.campeona;
      const espera = esperaAlCartel({ golpeEn: cierre ? golpeEn : null, t: real, rampa: RAMPA_CARTEL, retrato: P.retrato });
      // La amarilla y la dorada llevan borde y sombra: lo que ocupan de verdad es un poco más que la ficha.
      const borde = f.peso === PESO_MANDA ? BORDE_AMARILLA * e : 0;
      const cuerpoEn = (p: { x: number; y: number; alto: number }): CajaF => { const c = cajaDe3D(p); return { x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h }; };
      const fw = et.w * e + 2 * borde, fh = et.h * e + 2 * borde;
      pedidas.push({
        ...(dorada ? { evita: [cuerpoEn(pan)] } : {}),
        ...(cierre && alCostado ? { casa: { dx: -pan.alto * 0.62 - fw / 2, dy: pan.alto * 0.5 } } : {}),
        et, e, borde, persona: f.persona, x: pan.x, y: pan.y, alto: pan.alto, w: fw, h: fh, izq: et.rotuloW * e,
        ...mandoDeFicha(f, (f.nariz - F0) / P.w, primera),
        // La de quien se queda, pegada a su llama o ninguna: más lejos se leía como la de la llama de al lado, y su nombre ya va en grande.
        ...(enVineta.includes(f.persona) ? { renglones: 1 } : {}),
        quiere: dentro && f.etiquetar && !f.sinLugar && sigueEnCarrera && (!pose || t < d.tAbre || pan.alto >= minAlto || f.peso >= PESO_MARCADA) && enLargada && espera.quiere,
        // En la largada angosta, la ficha que no está en su turno se apaga en el acto: con el fundido de siempre se verían dos turnos a la vez.
        deGolpe: espera.deGolpe || (P.retrato && t < d.tAbre && !enLargada),
      });
    }
    // Lo que ninguna ficha tapa: los letreros SALIDA y META mientras se ven (con aire alrededor; en el cierre el arco ya se apagó), la tarjeta de nombres y el cartel de quien gana.
    const fijas: Fija[] = (golpeEn !== null ? [] : letreros).map((c, i) => ({ ...c, clave: `letrero${i}`, mx: MARGEN_LETRERO_X, my: MARGEN_LETRERO_Y }));
    if (cartel.visible && cartel.alpha > 0.05) {
      const c = cartelFondo.getBounds();
      fijas.push({ clave: "tarjeta", quieta: true, x0: c.x, y0: c.y, x1: c.x + c.width, y1: c.y + c.height });
    }
    // Ni la viñeta de quien se queda ni la fila del picnic.
    for (const c of salidas?.cajas() ?? []) fijas.push({ ...c, quieta: true });
    const bajo = k.coronado ? S.cartelBajo() : null;
    if (bajo !== null) fijas.push({ clave: "cartel", quieta: true, x0: 0, x1: P.w, y0: -P.h, y1: bajo });
    // Con el show a horario, los pasos intermedios no se dibujan (`en-hora.ts`): las fichas avanzan en el último, con la cámara de ese cuadro.
    // En el golpe se ubican de cero: el destello cambia la escena, y queda solo el nombre de quien gana.
    const dibuja = !pasoIntermedio(), cae = dibuja && golpeEn !== null && !golpeFichas;
    if (cae) golpeFichas = true;
    const puestas = !dibuja ? null : fichas3D.cuadro({ t, corte: dirigida.corte || cae, lim, sobre: 3 * P.u, fichas: pedidas, fijas });
    for (const f of pedidas) {
      const p = puestas?.get(f.persona), et = f.et;
      if (p) {
        et.raiz.position.set(p.x, p.y);
        et.raiz.alpha = p.alfa;
        et.raiz.visible = p.alfa > 0.01;
      }
      if (auditarMarcha) fichas3Cuadro.push([f.persona, et.raiz.x, et.raiz.y, et.raiz.visible ? et.raiz.alpha : 0, f.x, f.y, et.raiz.scale.x, f.w - 2 * f.borde, f.h - 2 * f.borde, f.izq]);
      if (medir && et.raiz.visible) medidas.push({ persona: f.persona, px: et.texto.style.fontSize as number * f.e, alto: f.h - 2 * f.borde, ancho: f.w - 2 * f.borde, x: et.raiz.x, y: et.raiz.y });
    }
    if (medir) {
      (window as unknown as { __fichas3d: unknown }).__fichas3d = medidas;
      // Para el auditor de nombres: cuántas fichas se pisan entre sí, cuántas tapan la cabeza de otra llama y cuántas llamas con nombre se quedaron sin ficha.
      const rects = medidas.map((m) => {
        const et = fichas.find((f) => f.persona === m.persona)!.et;
        return { persona: m.persona, x0: et.raiz.x - m.ancho / 2, x1: et.raiz.x + m.ancho / 2, y0: et.raiz.y - m.alto / 2, y1: et.raiz.y + m.alto / 2 };
      });
      let entreSi = 0, sobreCabeza = 0;
      rects.forEach((a, i) => {
        for (let j = i + 1; j < rects.length; j++) {
          const b2 = rects[j]!;
          if (a.x0 < b2.x1 - 1 && a.x1 > b2.x0 + 1 && a.y0 < b2.y1 - 1 && a.y1 > b2.y0 + 1) entreSi++;
        }
        for (const f of fichas) {
          if (f.persona === a.persona) continue;
          const pan = tres?.pantallaDe(f.persona);
          if (!pan || pan.x < 0 || pan.x > P.w) continue;
          const h = pan.alto * 0.3;
          if (a.x0 < pan.x + h && a.x1 > pan.x - h && a.y0 < pan.y + h && a.y1 > pan.y - h * 0.3) sobreCabeza++;
        }
      });
      const sinFicha = fichas.filter((f) => f.etiquetar && !f.sinLugar && !f.et.raiz.visible && (tres?.pantallaDe(f.persona)?.x ?? -1) > 0 && (tres?.pantallaDe(f.persona)?.x ?? -1) < P.w).length;
      (window as unknown as { __solapes3d: unknown }).__solapes3d = { fichas: rects.length, entreSi, sobreCabeza, sinFicha };
    }
  }

  /**
   * Dónde va la borla: sobre el lomo de quien va adelante, o volando de una a otra. En la de siempre la ficha amarilla pasa a la nueva dueña en el
   * instante en que cambia la marca (cuando el relator lo dice) y la borla, o el aro del 3D, se desliza hasta ella (`vuela`). En la nueva, el 3D
   * no vuela: la ficha y el aro pasan apenas cambia quién va adelante.
   */
  function posicionBorla(t: number, lider: number): { x: number; y: number; esc: number; duenia: number; pie: number; vuela?: boolean } | null {
    if (lider < 0) return null;
    const sobre = (q: number): { x: number; y: number; esc: number; duenia: number; pie: number; vuela?: boolean } => {
      const p = posicion(q, t);
      // La manta se apoya en el lomo, atrás del cuello: no tapa la cara de quien va primera.
      if (d.nueva) return { x: p.x + 8 * p.esc, y: p.y - 47 * p.esc, esc: p.esc, duenia: q, pie: p.y };
      return { x: p.x - 2 * p.esc, y: p.y - 70 * p.esc, esc: Math.max(p.esc * 1.25, 0.8 * P.u), duenia: q, pie: p.y };
    };
    const vuelo = d.nueva ? 0.3 : 0.45;
    const antes = estable(t - vuelo);
    if (antes < 0 || antes === lider || t - vuelo < d.tSalida) return sobre(lider);
    let a = t - vuelo, b = t;
    for (let i = 0; i < 6; i++) {
      const m = (a + b) / 2;
      if (estable(m) === lider) b = m;
      else a = m;
    }
    const e = ease((t - b) / vuelo);
    const A = sobre(antes), B = sobre(lider);
    return { x: lerp(A.x, B.x, e), y: lerp(A.y, B.y, e) - Math.sin(Math.PI * e) * (d.nueva ? 30 : 46) * P.u, esc: lerp(A.esc, B.esc, e), duenia: lider, pie: lerp(A.pie, B.pie, e), vuela: !d.nueva && e < 1 };
  }

  /* ---------------------------------------------------------------- cámara */
  // La carrera nueva deja aire adelante: la primera va a 0,72 del ancho y, cuando acelera o la alcanzan, entre 0,62 y 0,82. La cámara sigue
  // al frente del grupo (`xFrente`), no a la primera: es función de la hora, saltar da lo mismo.
  const camX = (t: number): number => xFrente(t) - ((d.nueva ? AIRE : forma.ancla / P.w) - 0.5) * P.w;
  /**
   * El corral. En el celular parado la tarjeta de nombres ocupa el cielo, arriba: la cámara baja el corral y lo achica lo justo (no menos de
   * 0,6) para que quede entero debajo de ella. La tarjeta nunca tapa una llama.
   */
  const vistaCorral: () => { x: number; y: number; z: number } = () => {
    const hc = altoTarjetaCorral(), camara = camX(d.tSalida);
    const atras = P.retrato || d.nueva || d.tandas.length ? camara : Math.min(...d.gente.map((q) => posicion(q, d.tSalida).x));
    return vistaDelCorral(P, forma, { camX: camara, atras, yTop: hc ? hudG.bajo + 8 * P.u + hc + 14 * P.u : null });
  };
  /** Con tandas: el portón a 0,7 del ancho, la tanda que espera a la izquierda del portón y el corral a la derecha (los nombres, en el costado izquierdo). */
  const vistaTanda = (): { x: number; y: number; z: number } => (P.retrato ? { x: gateX + 0.05 * P.w, y: P.h / 2, z: 0.52 } : { x: gateX - 0.2 * P.w, y: P.h / 2, z: 1 });
  /** El show arranca parado en el arco de la fiesta: la cámara no viene corriendo desde donde se esperaba. */
  let enElArco = false;
  function vistaPresentacion(t: number) {
    const v = d.tandas.length ? vistaTanda() : vistaCorral();
    const e = ease(t / d.tVuelo);
    const xA = metaX - 0.3 * P.w;
    // La carrera nueva no deja la cámara quieta mientras se leen los nombres: un acercamiento lento (6 %) hasta la salida. Con dos personas el
    // corral era lo único en pantalla y pasaba de 4 s sin que nada cambiara (`audit-rigor`).
    if (!enElArco && !d.nueva && t < 0.3) cam.cut(xA, P.h / 2, 0.62);
    enElArco = true;
    const respira = d.nueva && !d.tandas.length ? 0.06 * suave((t - d.tVuelo) / Math.max(1, d.tSalida - d.tVuelo)) : 0;
    return { x: lerp(xA, v.x, e), y: lerp(P.h / 2, v.y, e), z: lerp(0.62, v.z, e) + respira };
  }
  /** Cuánto más cerca mira el 3D mientras corren (`acercaEnLaPista`): de a poco desde la salida, y más a medida que se quedan. */
  let cercaMemo: { de: string; van: CercaDeLaPista[] } | null = null;
  function cercaEnLaPista(t: number): CercaDeLaPista {
    if (!P.retrato) return { k: 1, baja: 0 };
    const de = `${P.w}x${P.h}`;
    if (cercaMemo?.de !== de) {
      const horas = correnPorSegundo(d, cuerpoPx(), (p) => forma.yPie(trayectorias.filaDe(p)));
      cercaMemo = { de, van: acercaEnLaPista(P, forma, horas, d.nueva ? AIRE : forma.ancla / P.w, hudG.bajo + forma.altoNombre, P.bottom) };
    }
    return cercaALaHora(cercaMemo.van, t - d.tSalida);
  }
  function vistaGrupo(t: number) {
    // Sin 3D las llamas llegan hasta arriba: la cámara le hace lugar a la cara grande de quien se queda.
    const g = tres || !vinetas.length ? { x: camX(t), y: P.h / 2, z: 1 } : vistaConVineta(P, forma, { camX: camX(t), atras: forma.profundidad + (forma.arriba ? nombreW / 2 + forma.largo / 2 : nombreW + forma.largo), asoma: forma.arriba ? Math.max(0, nombreW - forma.largo) / 2 : 0, lugar: lugarVineta });
    if (d.tandas.length || d.nueva) return g;
    // Pasa del corral bajo la tarjeta al plano de siempre sin sacudón: dos segundos, con la tarjeta ya apagada.
    const c = vistaCorral();
    const k = suave((t - d.tSalida) / 2.2);
    return { x: g.x, y: lerp(c.y, g.y, k), z: lerp(c.z, g.z, k) };
  }
  /** Los cuerpos (y sus nombres) de las ocho en la recta. */
  function cajaDeLasOcho(t: number, solo?: readonly number[]): Caja[] {
    const quienes = solo ?? d.lanes;
    return quienes.map((q) => cuerpoDe(posicion(q, Math.max(t, d.tAbre)), true, q));
  }
  function cajaCarriles(t: number): Caja {
    const cajas = cajaDeLasOcho(t);
    const x0 = Math.min(...cajas.map((c) => c.x)) - 24 * P.u;
    const x1 = Math.max(...cajas.map((c) => c.x + c.w)) + 24 * P.u;
    const ancho = Math.max(x1 - x0, 0.55 * P.w);
    return { x: x0 + (x1 - x0) / 2 - ancho / 2, y: carr.y0 - forma.altoNombre, w: ancho, h: carr.y1 - carr.y0 + forma.altoNombre + 16 * P.u };
  }
  /**
   * Los últimos 3 s del 2D: el cabeza a cabeza se mira de más cerca (`ACERCA_FINAL_2D` veces el plano general que traía), centrado en el grupo de
   * punta que había al empezar y no en una sola: el 2D no tiene plano de frente. Sin ficha amarilla ni manta (se apagan a la misma hora).
   */
  let finalZ0: number | null = null;
  let finalGrupo: number[] | null = null;
  function cajaFinalDelGrupo(t: number): Caja | null {
    const tF = d.tCrown - LLEGADA_ANTES;
    if (t < tF) return null;
    if (finalZ0 === null || finalGrupo === null) {
      finalZ0 = zoomDeCaja(unir(cajasDelFrentePrevias(tF)), zona(), 40);
      finalGrupo = grupoFinal2D(d.lanes.map((q) => ({ q, nariz: posicion(q, tF).x + LLAMA_HOCICO * posicion(q, tF).esc })));
    }
    const grupo = finalGrupo.map((q) => cuerpoDe(posicion(q, t), true, q));
    return cajaFinal2D(grupo, zona(), zoomFinal2D(finalZ0, t, tF), 40);
  }
  function cajasDelFrente(t: number): Caja[] {
    const t2 = Math.max(t, d.tAbre);
    const final = cajaFinalDelGrupo(t2);
    return final ? [final] : cajasDelFrentePrevias(t2);
  }
  function cajasDelFrentePrevias(t: number): Caja[] {
    const t2 = Math.max(t, d.tAbre);
    // En el celular entran las ocho: con el nombre a la izquierda, las de atrás se cortaban contra el borde.
    const orden = P.retrato ? d.lanes : [...new Set([...d.vivas(t2).slice(0, 3), ...enApuros(t2)])];
    const cajas = cajaDeLasOcho(t2, orden);
    const m = { x: metaX - 30 * P.u, y: carr.y0 - 40 * P.u, w: 60 * P.u, h: carr.y1 - carr.y0 + 50 * P.u };
    return metaCerca(t2) ? [...cajas, m] : cajas;
  }
  const metaCerca = (t: number): boolean => d.frac(t) >= 0.86;
  function meta(): Caja {
    // En los últimos 3 s la cámara se acerca al grupo: la meta tiene que seguir entrando a lo ancho, pero no de arriba a abajo de todos los carriles.
    if (finalGrupo && k.t >= d.tCrown - LLEGADA_ANTES) {
      const ys = finalGrupo.map((q) => posicion(q, k.t).y);
      const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
      return { x: metaX - 100 * P.u, y: cy - 60 * P.u, w: 140 * P.u, h: 120 * P.u };
    }
    return { x: metaX - 100 * P.u, y: carr.y0 - 130 * P.u, w: 140 * P.u, h: carr.y1 - carr.y0 + 150 * P.u };
  }
  function zona(): Zona {
    return { x0: 0, y0: hudG.bajo, x1: P.w, y1: P.bottom };
  }
  function caja(_t: number): Caja | null {
    return null;
  }
  let subeFoco = 0;
  function foco(): FocoPunto {
    const pan = tres?.pantallaDe(d.campeona);
    // El centro va un poco más arriba que el medio de la llama: el marco de la foto (el duelo) encierra también su nombre y no lo cruza.
    if (pan) return { x: pan.x, y: pan.y + pan.alto * 0.5 - subeFoco, r: pan.alto * 0.62, color: colorDeNombre(names[d.campeona] ?? "") };
    const p = posicion(d.campeona, d.tCrown);
    const c = cuerpoDe(p);
    const s = cam.toScreen(c.x + c.w / 2, c.y + c.h * 0.55, P.w, P.h);
    const z = cam.zoom || 1;
    return { x: s.x, y: s.y, r: Math.max(c.w, c.h) * 0.6 * z, color: colorDeNombre(names[d.campeona] ?? "") };
  }
  /** En qué punto de la pantalla está quien va adelante (la que lleva la borla; al final, la campeona): lo lee la prueba del niño. */
  function puntoDelFrente(t: number): { x: number; y: number } | null {
    const q = t >= d.tCrown ? d.campeona : d.duena(t);
    const p = posicion(q, t);
    if (!p.visible) return null;
    const c = cuerpoDe(p);
    return cam.toScreen(c.x + c.w / 2, c.y + c.h * 0.55, P.w, P.h);
  }
  /**
   * Desde la corona y con el cartel ya puesto en este cuadro, la ganadora (cuerpo y ficha, como se ven) queda entre el cartel y el relator
   * (`carrera-zoom-final.ts`). Sin el chip del estadio: su nombre ya lo lleva su ficha hasta el golpe, y con el chip se leía dos veces.
   * La llama entra con todo su brinco, pasado a la pantalla con la escala de su capa: así la escena no sube y baja con cada brinco.
   */
  let escalaBuena = 0;
  function despejarGanadora(t: number): void {
    const g = enUso.get(d.campeona);
    // La escala de la capa en la pantalla. Si un cuadro no se puede medir se sigue con la última buena: sin ella la caja perdería el
    // brinco y la escena volvería a subir y bajar con cada pisada.
    const z = escalaDeCapa(g?.raiz.parent);
    if (z > 0) escalaBuena = z;
    const brinco: Brinco = brincoEnPantalla(t - d.tCrown, P.u, escalaBuena) ?? { alto: 0, ahora: 0 };
    const capaFicha = g?.etiqueta.raiz.parent;
    const reserva = capaFicha && sitioFichaGanadora ? reservaDeNombre(capaFicha, sitioFichaGanadora) : null;
    despejarEnCierre(S, { t, tCrown: d.tCrown, con3D: !!tres, ganadora: g }, brinco, reserva);
  }
  function protegida(): { caja: Caja; zona: Zona } | null {
    const p = posicion(d.campeona, d.tCrown);
    const c = cuerpoDe(p, true);
    // Con el pelotón apretado en la línea, la que llega pegada a la ganadora tiene que quedar debajo del cartel, con su nombre entero:
    // la caja suma a la que cruza justo detrás, con el nombre. Las fichas de las demás no bajan del cartel (`pisoDeFichas`).
    const todas = d.lanes
      .filter((q) => q !== d.campeona)
      .map((q) => ({ q, p: posicion(q, d.tCrown) }))
      .sort((a, b) => b.p.x - a.p.x)
      .slice(0, PROTEGE_DETRAS)
      .map((o) => cuerpoDe(o.p, true, o.q));
    const cajas = [{ x: c.x, y: c.y + c.h * 0.2, w: c.w, h: c.h * 0.8 }, ...todas];
    const x0 = Math.min(...cajas.map((b) => b.x)), y0 = Math.min(...cajas.map((b) => b.y));
    const x1 = Math.max(...cajas.map((b) => b.x + b.w)), y1 = Math.max(...cajas.map((b) => b.y + b.h));
    return { caja: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, zona: { x0: 8 * P.u, y0: S.placaBajo(k.ganadores.length) + 4 * P.u, x1: P.w - 8 * P.u, y1: P.bottom } };
  }

  /* -------------------------------------------------------------- reconstruir */
  function reconstruir(): void {
    medirGeometria();
    rocasCache = null;
    picnicCache = null;
    cache.clear();
    corralMemo.clear();
    fichasMov.clear();
    fichas3D.olvidar();
    caminata = null;
    for (const c of enUso.values()) olvidarEtiqueta(c.etiqueta);
    pintarCielo();
    pintarMarcas();
    armarFiesta();
    pintarCinta();
    medirSalidas();
    cartelClave = "";
    director3D = null;
    frente = null;
    odometros.clear();
    finalZ0 = null;
    finalGrupo = null;
    tres?.reconstruir(geometria3D());
  }

  /** Los cambios de un grupo por otro en la largada, y lo que ocupan: ahí va el polvo de los que llegan. */
  function relevosDe(): Relevo[] {
    const a = formaArena;
    if (!a) return [];
    return d.tandas.slice(1).map((h, i) => ({ t: (d.tandas[i] as Tanda).tFin + ECHADA_VISIBLE, entran: caminataDe()?.aparece(h, d.tandas[i]) ?? apareceTanda(h, d.tandas[i]), x0: arenaX - a.profundidad - 40 * a.esc, x1: arenaX + 80 * a.esc, y0: a.yPie(0) - 30 * a.esc, y1: a.yPie(a.filas - 1) + 60 * a.esc }));
  }

  /** Sin 3D, los aguayos tendidos y la comida, a la misma hora y en el mismo lugar. */
  function pintarPicnic(t: number): void {
    picnicG.clear();
    if (tres) return;
    for (const m of picnicDeAhora().mantas) {
      const k = t < m.hasta ? tendido(m, t) : 0, x = m.x - m.ancho / 2, y = m.y - m.hondo / 2, r = 5 * m.esc;
      if (!k) continue;
      picnicG.rect(x, y, m.ancho, m.hondo * k).fill(S.color(m.persona)).stroke({ width: 2 * m.esc, color: INK });
      for (const q of [0.14, 0.82]) if (q < k) picnicG.rect(x, y + q * m.hondo, m.ancho, 0.07 * m.hondo).fill(CREAM);
      if (k < 1) continue;
      for (const [dx, c] of [[-1.6, 0xa06a3c], [0, 0xfff0c2], [1.6, 0x7d4a55]] as const) picnicG.circle(m.x + dx * r, m.y, r).fill(c).stroke({ width: 1.5 * m.esc, color: INK });
    }
  }

  /** El mundo 2D que el prototipo 3D tiene que vestir: lo mismo que pinta `pintarSuelo` y `pintarMarcas`. */
  function geometria3D(): Geometria3D {
    const zonas: ZonaSuelo[] = [{ desde: -1e9, hasta: 0, tipo: "corral", color: TERRENO_COLOR.corral, acento: TERRENO_ACENTO.corral }];
    d.tramos.forEach((tr, i) => zonas.push({ desde: i === 0 ? 0 : xDeT(tr.t0), hasta: xDeT(tr.t1), tipo: tr.terreno, color: TERRENO_COLOR[tr.terreno], acento: TERRENO_ACENTO[tr.terreno] }));
    zonas.push({ desde: d.tramos.length ? Xs : 0, hasta: 1e9, tipo: "recta", color: TERRENO_COLOR.recta, acento: TERRENO_ACENTO.recta });
    const corralAncho = d.tandas.length ? -gateX + P.w * 0.7 : forma.profundidad + nombreW + 260 * P.u;
    return {
      ...bordesDelMundo({ d, grupo: forma, corre: Math.max(trayectorias.delta(), trayectorias.apertura()), tanda: formaArena, carr, Xs, u: P.u }),
      w: P.w, h: P.h, u: P.u, F0, Xs, metaX, gateX, y0: forma.y0, y1: forma.y1, carY0: carr.y0, carY1: carr.y1, carN: carr.n, zonas,
      pasoPostes: 0.2 * P.w, conPorton: d.tandas.length > 0, conPortonesRecta: d.tiempos.echadas.length > 0,
      tAbre: d.tAbre,
      corral: corralAncho,
      escRecta: carr.esc, rotuloMeta: k.txt("carRotuloMeta"), rotuloSalida: k.txt("carSalida").replace(/[¡!]/g, "").toUpperCase(),
      vallas: vallasDelPlan(),
      // La piedrita del tropiezo se mueve: no va con las fijas, el 3D la pone en cada cuadro (`Entrada3D.piedrita`).
      rocas: [...listaRocas(), ...listaPiedritas().filter((_, k) => k !== tropiezoDe()?.piedrita)],
      picnic: picnicDeAhora(),
      relevos: relevosDe(),
    };
  }
  reconstruir();

  // El prototipo 3D: si no arranca (sin WebGL, sin memoria), el 2D sigue como siempre y no se entera.
  if (fabrica3d) {
    try {
      /** La vista que está viva. La puede soltar la carrera, o la fiesta de quien ganó si se quedó con ella (`tres/fiesta/huesped.ts`). */
      let viva: Vista3D | null = null;
      const soltarla = (): void => {
        const v = viva;
        viva = null;
        v?.destruir();
      };
      const recibe = hospedar<Entrada3D>({ vista: () => viva, soltar: soltarla });
      huesped = recibe;
      const vista3D = (veniaDe?: Nivel3D): Vista3D => {
        // La del premio anterior suelta su contexto: nunca hay dos a la vez.
        cerrarLaFiesta();
        const suya = viva = fabrica3d({
          navidad,
          edicion,
          lienzoPixi: S.view,
          geometria: geometria3D,
          colores: (persona) => ({ pelaje: PELAJES[persona % PELAJES.length] ?? 0xf3ead8, manta: S.color(persona) }),
          auditar: auditaCon("3d"),
          quienes: {
            nombres: names, grupos: [d.gente.length ? d.gente : d.lanes, ...d.tandas.map((h) => h.miembros)],
          },
          tema: luz.tema,
          alNoAlcanzar: conSalidaA2D(elMotor()) ? volverA2D : perdida3D,
          veniaDe,
        });
        // Desde el golpe lo dibuja la fiesta de quien ganó, con la última entrada.
        // Con la vista ya suelta nadie más la dibuja ni la rearma.
        return {
          ...suya,
          frame: (e) => void (recibe.llega(e) && viva === suya && suya.frame(e)),
          reconstruir: (g) => void (viva === suya && suya.reconstruir(g)),
          destruir: soltarla,
        };
      };
      // Como en los demás juegos: si se pierde el contexto y no vuelve, otra vista en un lienzo nuevo, una vez. Después, el mundo sin WebGL.
      let cerrado = false;
      const perdida3D = rearmarUnaVez({
        cerrado: () => cerrado,
        enSuFiesta() {
          if (!recibe.seCayo()) return false;
          tres = null;
          return true;
        },
        soltar() {
          const v = tres;
          tres = null;
          v?.destruir();
        },
        armar: (veniaDe) => (tres = vista3D(veniaDe)) !== null,
        sinRemedio: () => S.sin3D?.(),
      });
      tres = vista3D();
      medirSalidas();
      // El foco de la corona, el del 3D: solo acá, con el 3D ya arrancado. Si no arrancó, queda el del 2D.
      S.focoSobreTres();
      // El estadio y las llamas del 2D se apagan; las fichas de nombre pasan a la pantalla, sobre el 3D.
      cielo.visible = false;
      fiesta?.apagar();
      lugar2D?.apagar();
      suelo.visible = false;
      marcas.visible = false;
      porton.visible = false;
      corredoras.visible = false;
      borlaCapa.visible = false;
      // Las piedras, la ráfaga, las estelas y la raya del 2D están dibujadas con la cámara del 2D: sobre el 3D quedarían corridas. El 3D dibuja
      // las suyas (`carrera-3d-obstaculos.ts`, el aro del que va adelante).
      obstaculosG.visible = false;
      estelas.visible = false;
      raya.visible = false;
      // Las fichas van sobre el 3D y debajo de la capa `hud` del andamiaje: así no se van con ella cuando, en el celular, entra el cartel de quien
      // gana (la capa se desvanece), y los nombres de las que llegan detrás se siguen leyendo.
      const raiz = S.app.stage;
      raiz.addChildAt(etiquetas, Math.max(0, raiz.getChildIndex(S.hud)));
      S.onCleanup(() => {
        cerrado = true;
        etiquetas.parent?.removeChild(etiquetas);
        // Con el show cerrado ya no hay a qué volver (`volverA2D`). Si la fiesta sigue en este mundo, lo suelta ella.
        if (!huesped?.seQueda()) tres?.destruir();
        tres = null;
      });
      mostrarAlVideo((persona) => (enUso.has(persona) ? tres?.pantallaDe(persona) ?? null : null));
    } catch (err) {
      // Sin su lienzo, el estadio pone el mundo sin WebGL encima (`mundo/relevo.ts`).
      console.warn("[3d] no arrancó", err);
      tres?.destruir();
      tres = null;
    }
  }

  /** La fiesta de fin de año del 2D. Los postes, como los pinta `pintarSuelo`: uno cada 0,2 anchos, hasta antes de la meta. El cable va solo en la recta. */
  function armarFiesta(): void {
    fiesta?.armar({ w: P.w, h: P.h, u: P.u, metaX, pie: forma.y0 - 4 * P.u, postes: { primero: F0 + 0.1 * P.w, paso: 0.2 * P.w, desde: Xs, hasta: metaX - 40 * P.u } });
    lugar2D?.armar({ w: P.w, h: P.h, u: P.u, metaX, pie: forma.y0 - 14 * P.u });
  }

  /**
   * El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): se anota en el navegador según el motivo, se suelta la vista
   * y la carrera sigue en 2D en el mismo show, con la misma hora y la misma ganadora. El 2D corría debajo: se vuelven a
   * prender sus capas y las fichas vuelven al mundo, la fiesta de fin de año del 2D se prende y se arma otra vez, y la
   * corona que todavía no salió se arma con el foco del 2D.
   * Llega dentro del cuadro del 3D: se espera a que termine para no soltar la vista que el cuadro todavía usa.
   */
  let cayendo = false;
  function volverA2D(motivo?: MotivoSalida): void {
    if (cayendo) return;
    cayendo = true;
    anotarSalida(motivo);
    queueMicrotask(() => {
      if (huesped?.seCayo()) {
        tres = null;
        return;
      }
      const v = tres;
      if (!v) return;
      tres = null;
      try {
        v.destruir();
      } catch (err) {
        console.warn("[3d] no se soltó bien", err);
      }
      S.app.renderer.background.alpha = 1;
      S.focoDel2D();
      medirSalidas();
      cielo.visible = true;
      fiesta?.prender();
      armarFiesta();
      lugar2D?.prender();
      suelo.visible = true;
      marcas.visible = true;
      porton.visible = true;
      corredoras.visible = true;
      borlaCapa.visible = true;
      obstaculosG.visible = true;
      estelas.visible = true;
      raya.visible = true;
      mundo.addChild(etiquetas);
    });
  }

  // Para el auditor de emoción: dónde queda quien gana en la pantalla. Sin su nombre: desde el golpe la ficha se va (el cartel ya dice
  // quién gana), y lo que no puede cortar ni tapar el cartel es su cuerpo.
  S.ganadorEn(() => {
    // Con el prototipo 3D la llama se ve por su cámara: de la cabeza al pie, con un ancho parecido a su alto.
    const pan = tres?.pantallaDe(d.campeona);
    if (tres) return pan ? cajaDe3D(pan) : null;
    const c = cuerpoDe(posicion(d.campeona, d.tCrown));
    const a = cam.toScreen(c.x, c.y, P.w, P.h), b = cam.toScreen(c.x + c.w, c.y + c.h, P.w, P.h);
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  }, () => {
    // Para el auditor del cierre (`audit-ganador-altura.mjs --comprobar`): lo dibujado de la ganadora en este cuadro, y desde cuándo se mide.
    const c = enUso.get(d.campeona);
    return carreraCuerpoGanador({
      dibujo2D: c ? { visible: c.raiz.visible, bounds: c.llama.root.getBounds() } : null,
      pantalla3D: tres ? tres.pantallaDe(d.campeona) : undefined,
    });
  }, () => carreraEstadoGanador(k.t, tGolpe));
  // Para el auditor del cierre: la ficha de la ganadora como se ve en este cuadro (si está encendida, su transparencia y su caja en la pantalla) y la ficha misma, para apagarla en la prueba.
  const T = (window as unknown as { __tinkazo?: { fichaGanadora?: unknown } }).__tinkazo;
  if (T) {
    T.fichaGanadora = () => {
      const f = enUso.get(d.campeona)?.etiqueta.raiz;
      if (!f || f.destroyed) return null;
      const b = f.getBounds();
      return { visible: f.visible, alfa: f.visible ? f.getGlobalAlpha() : 0, caja: { x: b.x, y: b.y, w: b.width, h: b.height }, raiz: f };
    };
  }

  /**
   * `?auditar=encuadre`, para `scripts/audit-encuadre.mjs`, `medir-escala-carrera.mjs` y `medir-final-carrera.mjs --navegador`: cuadro a
   * cuadro, dónde cae en la pantalla el cuerpo de cada finalista (sin su nombre), dónde está el cartel del ganador, la caja del relator y
   * la tarjeta de nombres, y cuál va primera según lo dibujado y según el plan. Solo lee: el 2D y el 3D dejan lo mismo, y lo que se
   * dibuja es lo que se mide (en el 3D, la cabeza y el pie de cada llama por la cámara de ese cuadro). Sin el parámetro no existe.
   */
  const auditoria = auditaCon("encuadre")
    ? {
      n: d.n,
      motor: (tres ? "3d" : "2d") as "2d" | "3d",
      ganadora: d.lanes.indexOf(d.campeona),
      rival: d.final.story.rival,
      arco: d.final.story.arc,
      tAbre: d.tAbre,
      tCrown: d.tCrown,
      tSalida: d.tSalida,
      foto: d.final.foto,
      tGolpe: null as number | null,
      pantalla: { w: P.w, h: P.h, retrato: P.retrato },
      muestras: [] as unknown[],
      listo: false,
    }
    : null;
  if (auditoria) {
    (window as unknown as { __encuadre: typeof auditoria }).__encuadre = auditoria;
    // El show termina solo, pocos segundos después del golpe: cuando cierra, ya no hay nada más que anotar.
    S.onCleanup(() => {
      auditoria.listo = true;
    });
  }
  let auditoriaT = -1;
  /** El rectángulo de un elemento de la página, `[x, y, w, h]` en píxeles de la pantalla, o `null` si no se ve. */
  const rectDe = (el: Element | null): number[] | null => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return b.width > 0 && b.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05 ? [b.x, b.y, b.width, b.height] : null;
  };
  function anotarEncuadre(t: number): void {
    if (!auditoria || auditoria.listo) return;
    if (k.coronado && auditoria.tGolpe === null) auditoria.tGolpe = t;
    const dg = auditoria.tGolpe === null ? t - d.tCrown - 99 : t - auditoria.tGolpe;
    const enRecta = t >= d.tAbre - 1;
    // Antes de la recta no hace falta cada cuadro: la tarjeta de nombres se mide diez veces por segundo.
    if (!enRecta && Math.floor(t * 10) === auditoriaT) return;
    auditoriaT = Math.floor(t * 10);
    const vz = cam.zoom || 1;
    const fase = auditoria.tGolpe !== null ? "corona" : t >= d.tCrown ? "silencio" : d.final.story.arc === "duelo" && t >= d.tDeQ(d.final.foto) ? "foto" : t >= d.tAbre ? "recta" : t >= d.tSalida ? "grupo" : "antes";
    const tr = (window as unknown as { __tinkazo?: { cartel?: () => { x: number; y: number; w: number; h: number } | null } }).__tinkazo;
    const ct = tr?.cartel?.() ?? null;
    const fondo = cartel.visible && cartel.alpha > 0.05 ? cartelFondo.getBounds() : null;
    const m: Record<string, unknown> = {
      t: dg,
      tj: t,
      fase,
      z: vz,
      tarjeta: fondo && fondo.width > 0 ? [fondo.x, fondo.y, fondo.width, fondo.height] : null,
      tarjetaAlfa: cartel.visible ? cartel.alpha : 0,
    };
    if (enRecta) {
      const zn = zona();
      m.cajas = d.lanes.map((q) => {
        if (tres) {
          const pan = tres.pantallaDe(q);
          if (!pan) return null;
          const c = cajaDe3D(pan);
          return [c.x, c.y, c.w, c.h];
        }
        const c = cuerpoDe(posicion(q, t));
        const a = cam.toScreen(c.x, c.y, P.w, P.h), b = cam.toScreen(c.x + c.w, c.y + c.h, P.w, P.h);
        return [a.x, a.y, b.x - a.x, b.y - a.y];
      });
      // El hocico de cada una en el mundo, tal como se dibuja: de ahí sale quién va primera en pantalla.
      m.narices = d.lanes.map((q) => {
        const p = posicion(q, t);
        return p.x + LLAMA_HOCICO * p.esc;
      });
      m.lider = d.lanes.indexOf(d.lider(t));
      m.zona = [zn.x0, zn.y0, zn.x1 - zn.x0, zn.y1 - zn.y0];
      m.cartel = ct ? [ct.x, ct.y, ct.w, ct.h] : null;
      m.relator = rectDe(document.querySelector(".commentary"));
    }
    auditoria.muestras.push(m);
  }

  const escena: EscenaCarrera & { rebuild(): void; draw(t: number): void; despejar(t: number): void; calla(quien: number, t: number): boolean } = {
    rebuild: reconstruir,
    // En la foto no se acomoda a nadie: diría quién es.
    despejar: (t) => {
      if (k.coronado) despejarGanadora(horaDeLaEscena(t, d.tCrown, golpeDe(t)));
    },
    draw: (t) => {
      dibujar(t);
      anotarEncuadre(t);
    },
    vistaPresentacion,
    calla: (quien, t) => !!lugarVineta && nombraAOtra(vinetas, quien, t * estira),
    vistaGrupo,
    cajaCarriles,
    cajasDelFrente,
    caja,
    zona,
    meta,
    foco,
    protegida,
    puntoDelFrente,
  };
  return escena;
}

export type Escena = ReturnType<typeof crearEscena>;

/** Lo que dice el relator, con lo que la edición dice a su manera. */
const textosDe = (e: Edicion | null): Textos => (e?.textos ? { es: { ...TEXTOS_CARRERA.es, ...e.textos.es }, en: { ...TEXTOS_CARRERA.en, ...e.textos.en } } : TEXTOS_CARRERA);

/** Una edición es la misma carrera: el mismo `id`, así la misma ronda da el mismo plan, número por número. */
const definicion = (fabrica3d: Fabrica3D | null, navidad: boolean, edicion: Edicion | null): DefJuego<Datos, Escena> => ({
  id: "race",
  textos: textosDe(edicion),
  // `?carrera=nueva`: una que todavía se prueba, hasta que pase las compuertas. En el sitio, con esa dirección o sin ella, la de siempre.
  plan: (ctx) => planCarrera(ctx, { nueva: params.get("carrera") === "nueva" && esDePrueba(params, location.hostname) }),
  arma(k, plan, previa) {
    if (!previa) return crearEscena(k, plan.datos, navidad, fabrica3d, edicion);
    previa.rebuild();
    return previa;
  },
  cuadro(_k, _plan, escena, t) {
    escena.draw(t);
  },
  calla: (_k, _plan, escena, quien, t) => escena.calla(quien, t),
  trasCorona(_k, _plan, escena, t) {
    escena.despejar(t);
  },
});

function lanzador(fabrica: Fabrica3D | null, edicion: Edicion | null = null): Lanzador {
  return (nombres, ganadores, beacon, listo) => {
    // Una edición ya tiene su fiesta: la de la temporada no se le suma.
    const juego = definicion(fabrica, !edicion && temporadaDe(beacon.round) === "navidad", edicion);
    const lanzar = crearJuego(juego, fabrica ? {
      ...anfitrionTinkazo,
      montar: (baliza, fin, alSaltar, o) => mountPixi(baliza, fin, alSaltar, { music: o.musica, transparente: true }),
    } : anfitrionTinkazo);
    return lanzar(nombres, ganadores, beacon, listo);
  };
}

export const carreraPixi = lanzador(null);

/**
 * La carrera en 3D (docs/motores.md), que se ve por defecto en los equipos que pueden (`?motor=3d` solo la fuerza): el
 * mismo juego, con el lienzo de PixiJS transparente y la vista 3D debajo. `index.ts` la pide solo cuando `engine.ts` lo
 * permite, y trae three.js recién ahí.
 */
export const carreraPixi3D = (fabrica: Fabrica3D) => lanzador(fabrica);

/** Una edición de la carrera (`carrera-edicion.ts`), en 3D o, sin su fábrica, en dos dimensiones. */
export const carreraDeEdicion = (edicion: Edicion, fabrica: Fabrica3D | null) => lanzador(fabrica, edicion);
