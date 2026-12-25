import { Container, Graphics } from "pixi.js";
import { isMuted } from "../../sound";
import { auditaCon, paceFactor } from "../../state";
import { planNombres, type PlanNombres } from "../nombres";
import { pedirHorario } from "../en-hora";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import type { EntradaBolillas } from "../tres/bolillas-3d";
import { crearMira, enPantalla as proyectar, esParada, filaDeMarcas, lasMarcas, type Hora, type P3, type Toma } from "../tres/bolillas-3d-mira";
import { CABEZA_DE, PIES_DE, armarCoreografia, type Coreografia } from "../tres/bolillas-3d-vuelos";
import type { Montaje3D, Vista3D } from "../tres/tipos";
import { CHIP_SCALE, CREAM, INK, crearJuego, medidasMarcador, type DefJuego, type Kit, type Lanzador } from "./kit";
import { anfitrionTinkazo, type Anfitrion } from "./kit/anfitrion";
import { MARCADOR } from "./kit/marcador";
import { escalaChipLegible } from "./letra";
import { mountPixi } from "./stage";
import { ARRIBA, caraDe, haciaAdentro, ladosDe, lugarDelNombre, masTapada, nombreAdelante, type Lado, type Zona } from "./bolillas-nombres";
import { TAPA_POCO, aSusPies, carasDe, ladosDeVarios, nombreDeLaQueSale, pareceDeOtro } from "./bolillas-nombres-3d";
import { anchoDeCasilla, cuantasEntran, hojasDe, repartoDe, type Hoja } from "./bolillas-grilla";
import {
  CANICA_R,
  CIRCULO_R,
  RODADO_CASI,
  RODAR_ENTRA,
  SE_VE,
  TIZA_DE,
  aMundo,
  cabenEnElCirculo,
  franjaDelCierre,
  indicesValidos,
  mapeoDe,
  nombresDe,
  nombresQueSalen,
  planBolillas,
  trayectoriaDe,
  type Datos,
  type Mapeo,
} from "./bolillas-plan";
import { golpesDePremios } from "./kit/golpes";
import { nombresDeQuienesGanan, ponerNombres } from "./nombres-de-quienes-ganan";
import { TEXTOS } from "./bolillas-textos";
import {
  AGUAYO,
  CANICA_ESCALA,
  CHISPA_VIDA,
  ESTALLO_ALFA_BORDE,
  ESTALLO_ALFA_CORAZON,
  ESTALLO_ALFA_LINEA,
  SCUFF_VIDA,
  SEMILLA_FIJA,
  anuncioDeDiana,
  canicaDeManoDe,
  chispasDe,
  coloresCanica,
  dibujarCanica,
  dibujoDe,
  flashDe,
  golpesDe,
  manoDe,
  persecucionDe,
  pintaDe,
  vidrioDePersona,
  palpitoDe,
  polvoDe,
  punteadoDe,
  RADIO_MANO,
  RADIO_VIDRIO,
  titilazo,
  tizaCirculo,
  type ArteCanica,
} from "./bolillas-arte";
import { eventosDe, gradoDe } from "./bolillas-sonido";

/**
 * Bolillas: la escena.
 *
 * Se ve en 3D (`tres/bolillas-3d.ts`): el Salar, la gente y las canicas las dibuja esa vista, y acá quedan los nombres, la lista de
 * quienes no entran en el círculo, el sonido y la entrada de cada cuadro. Lo que sigue es el dibujo plano, para `?motor=pixi`.
 *
 * La sal, el círculo de tiza dibujado a mano alzada (el
 * trazo que decide, con su eco de doble línea). Las canicas son de vidrio: cada asiento
 * lleva su color con la llama remolinando adentro, el brillo arriba y su sombra
 * blanda en la sal, y el nombre de su persona pegado (del lado donde no tapa a
 * nadie): cada canica lleva su nombre desde que entra rodando al
 * círculo hasta que la sacan, y el de la que sale vuelve con ella a la mano de su
 * dueño. Con más de doce, antes del círculo está la grilla de la tanda previa: todos
 * los nombres, y cada uno suma el punto de su color en su oleada. La pegadora tira con el agarre ñati, el interior del índice y
 * el exterior del pulgar: la mano entra, agarra con la pinza cerrada y suelta
 * con el flick exactamente en la largada del plan.
 *
 * Cada turno es la cadena de la troya (S23) y la escena la anima tal cual la
 * contó el plan: la mano de quien tira larga su canica de mano desde afuera y
 * pega en **mi** canica (el primer golpe, blando: polvo, vidrio y un destello
 * corto); mi canica rueda y empuja a la del enemigo (el segundo golpe, fuerte:
 * encima de las mismas chispas de vidrio de S13, el estallido de pelea de S22
 * estrella, líneas de velocidad y micro-sacudón), y la del enemigo sale
 * adelante hasta cruzar la tiza (S21). Los dos golpes se oyen, el blando más
 * bajo que el clic de cristal del fuerte, y el golpe seco de la caída, todo por
 * la voz del kit.
 * Al cierre, la canica que gana rueda hasta la orilla y titila en la tiza,
 * empujones cada vez más chicos que mueren en cero exacto, y se queda: ese es
 * el grito de la sala. Nada decide por su cuenta: la misma ronda dibuja lo
 * mismo cuadro por cuadro, y saltar el show a cualquier segundo da lo mismo
 * que llegar mirando.
 *
 * Todo lo demás (el montaje, la cámara, el foco, los subtítulos, el contador y
 * el cierre) lo hace el kit (`./kit`). El arte determinista vive en
 * `bolillas-arte.ts` y el sonido cosmético en `bolillas-sonido.ts`.
 */
interface Escena {
  /** La tierra de toda la pantalla, en el fondo que no mira la cámara. */
  fondo: Graphics;
  mundo: Container;
  /** El suelo pisado y la tiza del círculo: en el mundo, así el cierre se acerca a la tiza
   * de verdad (en el fondo quieto, la canica crecía con el zoom y el círculo se quedaba del mismo tamaño). */
  piso: Graphics;
  /** Las sombras de las canicas en la tierra, debajo de todas. */
  sombra: Graphics;
  /** El polvo, el scuff y el destello de los choques, encima de todo. */
  fx: Graphics;
  /** La mano de la pegadora, encima de todo. */
  mano: Graphics;
  /** Cómo se llama cada persona en su canica y en la grilla (`games/nombres.ts`). */
  nombres: PlanNombres;
  /** La capa de la pantalla (no la mira la cámara) con la grilla de la tanda previa y los nombres de las que salen. */
  capa: Container;
  /** La de los nombres de quienes ya tuvieron su golpe: en un celular no se apaga con el cartel (`PixiStage.deQuienesGanan`). */
  capaGana: Container;
  /** Con el cartel y varios premios: los hilos que unen un nombre con su dueño, y dónde quedó el de cada premio. */
  hilos: Graphics;
  puestosDeGanar: (number | undefined)[];
  /** El nombre de cada canica del círculo, por persona. */
  fichas: Map<number, Container>;
  /** De qué lado de su canica va cada nombre, paso por paso (`ladosDelPaso`). */
  lados: Map<number, Map<number, Lado>>;
  /** La grilla de la tanda previa (con más de doce): una ficha por persona, en su celda, con el punto del color que pintó. */
  grilla: Grilla | null;
  /** El anuncio de la diana del próximo tiro (el anillo con rayas, S19). */
  anuncio: Graphics;
  /** Los dibujos de las canicas, por su asiento (y la canica de la mano en el -1). */
  bol: Map<number, Graphics>;
  /** Los estallidos que ya sacudieron la escena (S22): el sacudón se pide una sola vez por golpe. */
  sacudidas: Set<string>;
  m: Mapeo;
  /** La cámara del 3D en cada segundo, para acomodar los nombres sobre lo que se ve. Con otra pantalla se pide de nuevo. */
  mira: ((h: Hora) => Toma) | null;
  /** Hasta dónde llegaba el cartel cuando se armó `mira`: recién armado, el cartel mide lo suyo y la toma se rehace. */
  cartel: number;
  /** De qué lado de su dueño va el nombre de los premios del cuarto en adelante (`ladosDeVarios`). */
  varios: Map<number, Lado> | null;
  /** Por dónde vuela cada canica en el 3D, para la auditoría. Se arma solo si se audita. */
  coreo?: Coreografia;
  /** La vista 3D enchufada (se ve por defecto donde se puede, como los demás juegos de la lista) y su entrada, que esta escena llena cuadro a cuadro. */
  v3: Vista3D<EntradaBolillas> | null;
  entrada3: EntradaBolillas | null;
}

/** La grilla de la tanda previa: todos los nombres a la vista, cada uno en su celda de la pantalla. */
interface Grilla {
  hojas: Hoja[];
  /** Las fichas de todas las hojas, por persona: se arman antes del show y se prenden cuando toca su hoja. */
  fichas: Map<number, { c: Container; punto: Graphics; x: number; y: number; ancho: number; s: number; sale?: number }>;
}

/** Los nombres de la grilla entran de a uno, como quien pasa lista: el primero a este segundo, el último a `+ GRILLA_ENTRA`. */
const GRILLA_DESDE = 0.15;
const GRILLA_ENTRA = 1.6;

/** Cuándo pinta cada uno de una oleada: la hora de su oleada y un escalonado chico dentro de ella. */
const PINTA_ESCALON = 0.45;
/** Lo que tarda en salir el punto de color en la ficha de quien pintó. */
const PINTA_DURA = 0.35;
/** Lo que tiene que durar una hoja de la lista para ir en el cielo, con la gente a la vista. Si dura menos, va a pantalla entera, con más nombres en cada una. */
const HOJA_DURA = 2.5;
const acotado = (x: number): number => Math.max(0, Math.min(1, x));

/** `?auditar=fisica`: lo encimadas que quedan las canicas que se ven, cuadro a cuadro, para `scripts/audit-fisica.mjs`. */
interface AuditoriaFisica {
  juego: string;
  n: number;
  maxOverlap: number;
  maxAt: number;
  escapes: number;
  pasos: number;
  done: boolean;
}

/** La entrada vacía del 3D, armada acá: importa el tipo, no el módulo de three.js. */
function entrada3Vacia(): EntradaBolillas {
  return {
    t: 0, w: 0, h: 0, u: 1,
    cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    plan: null,
    mapeo: { cx: 0, cy: 0, e: 100 },
    nombres: [], tr: 0, top: 0, bottom: 0,
  };
}


/** Lo que ve el 3D en el segundo `t`, en la misma entrada de siempre. */
function llenar(en: EntradaBolillas, k: Kit, d: Datos, m: Mapeo, t: number): EntradaBolillas {
  const { top, bottom } = k.pantalla();
  // Desde el golpe, los segundos de verdad: la hora del juego la estira la duración elegida.
  return Object.assign(en, entradaBase(k.S, t), { plan: d, mapeo: m, nombres: k.nombres, tr: Math.max(0, t - d.duracion) * paceFactor(), top, bottom, cartel: k.S.placaBajo(d.ganadores.length) });
}

/** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): la escena se vuelve a armar en 2D, en el mismo show y sin mover la cámara. */
function volverA2D(k: Kit): void {
  const e = k.escena as Escena | undefined;
  if (e) {
    e.v3 = null;
    e.entrada3 = null;
    e.fondo.visible = true;
  }
  k.S.bg.visible = true;
  k.S.rearmar?.();
}

const definicion = (tres?: Montaje3D<EntradaBolillas>): DefJuego<Datos, Escena> => ({
  id: "bolillas",
  textos: TEXTOS,
  plan: (ctx) => ({ ...planBolillas(ctx), filaDeMarcas }),
  pinta: pintaDe,
  // Sin el foco de la casa: la sala leyó el resplandor del cierre como "esa bola blanca que sale al final está feo".
  // El foco está dimensionado sobre un cuerpo de persona (el radio de `momentos.foco`, ~40 unidades) y acá quien gana es
  // un vidrio de 18 px: sus rayos y sus ondas se comen el escenario para señalar algo que ya se ve. Sin foco, el cartel
  // sale como salía antes de que existiera, con su propio destello (`DefJuego.foco`).
  foco: false,

  arma(k, plan, previa) {
    const { S } = k;
    const p = k.pantalla();
    const fondo = previa?.fondo ?? new Graphics();
    const mundo = previa?.mundo ?? new Container();
    if (!previa) {
      S.bg.addChild(fondo);
      S.scene.addChild(mundo);
    }
    fondo.clear().rect(0, 0, p.w, p.h).fill(S.dark ? 0x6d5480 : 0xe9e4e6);
    // Al cambiar de tamaño se tira lo viejo: el círculo y las canicas se piden de nuevo.
    mundo.removeChildren().forEach((c) => c.destroy({ children: true }));
    const m: Mapeo = mapeoDe(p);
    // La tierra va lisa: las manchas decorativas se agrandaban con el zoom del cierre y tapaban la escena.
    // El círculo, en cambio, va en el mundo (`piso`): la cámara se acerca a la tiza y la canica que titila sigue
    // sobre ella. En el fondo quieto la canica crecía con el zoom y la tiza se quedaba del mismo tamaño.
    const piso = new Graphics();
    mundo.addChild(piso);
    // El suelo pisado: adentro de la tiza la tierra queda más lisa (y más clara).
    piso.circle(m.cx, m.cy, CIRCULO_R * m.e * 0.995).fill({ color: S.dark ? 0x8a6fa0 : 0xf7f3f3, alpha: 0.5 });
    // La tiza dibujada a mano alzada: un trazo con sus ondas, y el eco de la doble línea.
    const tiza = tizaCirculo(SEMILLA_FIJA);
    for (const eco of [1, 1.014]) {
      tiza.forEach((q, j) => {
        const w = aMundo(m, { x: q.x * eco, y: q.y * eco });
        if (j === 0) piso.moveTo(w.x, w.y);
        else piso.lineTo(w.x, w.y);
      });
      piso.stroke({
        width: Math.max(2, (eco === 1 ? 5 : 2.4) * p.k),
        color: 0xe0338f,
        alpha: S.dark ? (eco === 1 ? 0.85 : 0.35) : eco === 1 ? 0.95 : 0.4,
      });
    }
    const sombra = new Graphics();
    const fx = new Graphics();
    const mano = new Graphics();
    const anuncio = new Graphics();
    mundo.addChild(sombra, anuncio, fx, mano);
    k.cam.cut(m.cx, m.cy, 1);
    // Los nombres de la pantalla: la grilla de la tanda previa y los que salen. Se arman de nuevo al cambiar de tamaño.
    previa?.capa.destroy({ children: true });
    const capa = new Container();
    S.hud.addChild(capa);
    previa?.capaGana.destroy({ children: true });
    const capaGana = S.deQuienesGanan.addChild(new Container());
    const nombres = previa?.nombres ?? planNombres(k.nombres);
    const grilla = plan.datos.oleadas.length ? armarGrilla(k, plan.datos, nombres, capa) : null;
    if (!previa) {
      // Para el auditor de emoción: dónde queda en la pantalla la canica de quien gana (con el aire de su vidrio).
      S.ganadorEn(() => {
        const e = k.escena as Escena | undefined;
        if (!e) return null;
        const d = plan.datos;
        const dib = dibujoDe(d, d.canicas.indexOf(d.ganador), k.t);
        if (!dib) return null;
        const en3 = e.v3?.pantallaDe(d.canicas.indexOf(d.ganador));
        if (en3) return { x: en3.x - en3.alto * 0.65, y: en3.y - en3.alto * 0.15, w: en3.alto * 1.3, h: en3.alto * 1.3 };
        const pa = k.pantalla();
        const w = aMundo(e.m, dib.p);
        const z = Math.max(0.3, k.cam.toScreen(1, 0, pa.w, pa.h).x - k.cam.toScreen(0, 0, pa.w, pa.h).x);
        const s0 = k.cam.toScreen(w.x, w.y, pa.w, pa.h);
        const r = RADIO_VIDRIO * e.m.e * z * 1.3;
        return { x: s0.x - r, y: s0.y - r, w: 2 * r, h: 2 * r };
      });
      if (auditaCon("fisica")) {
        const audit: AuditoriaFisica = { juego: "bolillas", n: k.nombres.length, maxOverlap: 0, maxAt: 0, escapes: 0, pasos: 0, done: false };
        (window as unknown as { __fisica: AuditoriaFisica }).__fisica = audit;
      }
    }
    // El 3D (si está prendido y arrancó): el fondo y la tierra del 2D se apagan, las canicas las dibuja
    // three.js y los nombres siguen siendo chips de PixiJS proyectados sobre el mismo círculo.
    const v3 = previa ? previa.v3 : enchufar3D(S, tres, () => volverA2D(k));
    v3?.reconstruir?.();
    if (v3) {
      fondo.visible = false;
      piso.visible = false;
      S.bg.visible = false;
    }
    const entrada3 = v3 ? previa?.entrada3 ?? entrada3Vacia() : null;
    // El mundo se arma acá, antes de que corra el reloj: en el primer cuadro del juego se notaba como un tirón.
    if (v3 && entrada3 && !previa) v3.frame(llenar(entrada3, k, plan.datos, m, 0));
    const sacudidas = previa?.sacudidas ?? new Set<string>();
    return { fondo, mundo, piso, sombra, fx, mano, anuncio, nombres, capa, capaGana, hilos: capaGana.addChild(new Graphics()), puestosDeGanar: [], fichas: new Map(), lados: new Map(), grilla, bol: new Map(), sacudidas, m, cartel: S.placaBajo(plan.datos.ganadores.length), mira: v3 ? crearMira(plan.datos, { ...p, cartel: S.placaBajo(plan.datos.ganadores.length) }) : null, varios: null, v3, entrada3 };
  },

  cuadro(k, plan, e, t) {
    const d = plan.datos;
    const S = k.S;
    const en3d = e.v3 != null;
    // La escena se arma antes que el cartel, con lo que se calcula que va a medir: con el de verdad, los nombres miran por la misma cámara que el 3D.
    const cartel = S.placaBajo(d.ganadores.length);
    if (e.mira && cartel !== e.cartel) {
      e.cartel = cartel;
      e.mira = crearMira(d, { ...k.pantalla(), cartel });
      e.varios = null;
    }
    // Los dos golpes de la cadena (S23) vivos en este cuadro: la mano sobre mi canica y la mía sobre la del enemigo.
    const golpes = golpesDe(d, t);
    // El zoom de la toma en este cuadro: el cierre se pega a la canica, y el estallido no puede crecer con la cámara
    // en el teléfono se veía como una mancha blanca gigante (S26/S32). Se dibuja achicado por el mismo factor.
    const pantalla = k.pantalla();
    const zoomCam = Math.max(1, k.cam.toScreen(1, 0, pantalla.w, pantalla.h).x - k.cam.toScreen(0, 0, pantalla.w, pantalla.h).x);
    const achica = Math.min(1, 1 / zoomCam);
    const mano = manoDe(d, t);
    // El titileo arranca cuando la canica que gana llega a la tiza: antes, rueda.
    const llega = d.casi.t + RODADO_CASI;
    const uTitila = (t - llega) / Math.max(0.001, d.duracion - llega);
    // El anuncio de la diana (S19): el anillo con rayas alrededor de la canica que le va a tocar a la
    // pegadora, con su pulso que muere antes del golpe. La cuenta es la del arte puro; acá solo se dibuja.
    const digo = en3d ? null : anuncioDeDiana(d, t);
    e.anuncio.clear();
    if (digo) {
      const wa = aMundo(e.m, digo.tiro.impacto);
      const rA = digo.anillo * e.m.e * (1 + 0.22 * digo.pulso);
      {
        e.anuncio
          .circle(wa.x, wa.y, rA)
          .stroke({ width: Math.max(1.5, 0.2 * CANICA_R * e.m.e * CANICA_ESCALA), color: 0xf6f2e8, alpha: (0.4 + 0.55 * digo.pulso) * (S.dark ? 0.9 : 1) });
        for (const ray of digo.rayas) {
          const caja = Math.cos(ray.a);
          const saba = Math.sin(ray.a);
          e.anuncio
            .moveTo(wa.x + caja * ray.de * e.m.e, wa.y + saba * ray.de * e.m.e)
            .lineTo(wa.x + caja * ray.hasta * e.m.e, wa.y + saba * ray.hasta * e.m.e)
            .stroke({ width: Math.max(2, 0.3 * CANICA_R * e.m.e * CANICA_ESCALA), color: ray.color, alpha: 0.55 + 0.4 * digo.pulso, cap: "round" });
        }
      }
      // La línea punteada negra (S28): qué canica va a golpear la que sale. Guiones parejos del arte puro (siempre el
      // mismo largo y el mismo aire, apartados del vidrio de las dos canicas), con el mismo grosor y punta redonda.
      // Un halo claro debajo y el trazo negro encima: sobre la tierra oscura el negro solo no se lee (S30).
      {
        for (const [de, hasta] of digo.linea) {
          const wd = aMundo(e.m, de);
          const wh = aMundo(e.m, hasta);
          e.anuncio
            .moveTo(wd.x, wd.y)
            .lineTo(wh.x, wh.y)
            .stroke({ width: Math.max(3, 0.34 * CANICA_R * e.m.e * CANICA_ESCALA), color: 0xf6f2e8, alpha: 0.26 + 0.26 * digo.pulso, cap: "round" });
          e.anuncio
            .moveTo(wd.x, wd.y)
            .lineTo(wh.x, wh.y)
            .stroke({ width: Math.max(2, 0.2 * CANICA_R * e.m.e * CANICA_ESCALA), color: 0x14100c, alpha: 0.72 + 0.28 * digo.pulso, cap: "round" });
        }
      }
    }

    // Las sombras, abajo de todo: alguna canica nueva se agrega encima y las tapa bien.
    if (!en3d) e.sombra.clear();

    // Las canicas de los que juegan: adentro en su lugar, la golpeada volando hasta la tiza, la ganadora titilando.
    // Con el 3D enchufado las dibuja three.js; los nombres van igual, sobre la misma proyección.
    d.canicas.forEach((_persona, slot) => {
      // El dibujo de la canica (S25): entera mientras juega, adentro de la tiza, con aire para su cuerpo doblado
      // (S20), apagándose apenas cruza, y nada después: ni cuerpo, ni sombra, ni ficha. La cuenta es la misma que
      // usa el 3D (`dibujoDe`).
      const dib = dibujoDe(d, slot, t);
      // El dibujo de la canica: su radio del plan, agrandado por el multiplicador de la casa (S17).
      const rr = 0.5 * e.m.e * CANICA_R * CANICA_ESCALA;
      const w = dib ? aMundo(e.m, dib.p) : null;
      if (!en3d) {
        let g = e.bol.get(slot);
        if (!g) {
          g = canica(0.5 * e.m.e * CANICA_R * CANICA_ESCALA, coloresCanica(slot), INK);
          e.bol.set(slot, g);
          e.mundo.addChild(g);
        }
        // El vidrio se dibuja centrado en sus propias coordenadas (`dibujarCanica`): el nodo va en el punto de la canica
        // y no hay ninguna altura que compensar.
        g.visible = dib != null;
        if (dib && w) {
          // El titileo: la canica que gana quiero cruzar y no cruza; empujones cada vez más chicos que mueren en cero.
          g.rotation = dib.estado === "titila" ? titilazo(uTitila) : 0;
          // La palpitación del golpe: la canica que acaba de recibir uno, la mía con la mano, la del enemigo con la mía.
          g.scale.set(1 + 0.22 * palpitoDe(d, slot, t));
          g.position.set(w.x, w.y);
          // El velo de la salida: la que cruza la tiza se apaga en un parpadeo y no se vuelve a ver (S25).
          g.alpha = dib.velo;
          // La sombra blanda en la tierra: se va con su canica (S25).
          e.sombra
            .ellipse(w.x + rr * 0.15, w.y + rr * 0.45, rr * 0.95, rr * 0.5)
            .fill({ color: 0x000000, alpha: 0.2 * dib.velo });
        }
      }

    });
    // La entrada del 3D: el plan y el mapeo de este cuadro (`llenar`). Va antes que los nombres, que se apoyan
    // donde el 3D dibujó cada canica en este mismo cuadro.
    if (e.v3 && e.entrada3) {
      e.v3.frame(llenar(e.entrada3, k, d, e.m, t));
    }
    // Los nombres: el de cada canica pegado encima, y el de la que salió donde cruzó la tiza (`pintarNombres`).
    pintarNombres(k, d, e, t);

    // La canica de la mano (S23): sale de la largada del plan, pega en mi canica a la hora `tMano` (el primer impacto
    // de la cadena) y después deriva hasta `mano.hasta` y se apaga. Su vuelo y su deriva son de `canicaDeManoDe`: la
    // escena no tiene reloj propio para la mano. Con el 3D enchufado la dibuja three.js.
    if (!en3d) {
      const rr = 0.42 * e.m.e * CANICA_R * CANICA_ESCALA;
      let tirador = e.bol.get(-1);
      if (!tirador) {
        tirador = canica(rr, coloresCanica(-1), INK);
        e.bol.set(-1, tirador);
        e.mundo.addChild(tirador);
      }
      const enMano = canicaDeManoDe(d, t);
      if (enMano) {
        const w = aMundo(e.m, enMano.p);
        tirador.position.set(w.x, w.y);
        tirador.rotation = 0;
        tirador.scale.set(1);
        tirador.alpha = enMano.velo;
        tirador.visible = true;
        e.sombra
          .ellipse(w.x + rr * 0.15, w.y + rr * 0.45, rr * 0.9, rr * 0.5)
          .fill({ color: 0x000000, alpha: 0.2 * enMano.velo });
      } else {
        tirador.visible = false;
      }
    }

    // Los golpes de la cadena, encima de todo y con el reloj del plan: el de la mano en `choque` (polvo, vidrio y un
    // destello blando) y el de mi canica en `empuje.donde` (lo mismo, más el estallido de pelea de S22).
    // Con el 3D enchufado los dibuja three.js.
    if (!en3d) {
      e.fx.clear();
      e.mundo.addChild(e.fx);
      for (const golpe of golpes) {
        const edad = golpe.edad;
        const w = aMundo(e.m, golpe.punto);
        // El scuff: la marca oscura donde rozó la tierra, que se desvanece.
        e.fx
          .ellipse(w.x, w.y + 1.5 * e.m.e * CANICA_R * achica, CANICA_R * e.m.e * 1.05 * achica, CANICA_R * e.m.e * 0.5 * achica)
          .fill({ color: S.dark ? 0x241a10 : 0xa98a5c, alpha: 0.22 * (1 - edad / SCUFF_VIDA) });
        // El destello del impacto (S22, afinado en S26): un círculo chico y suave pegado a la canica golpeada, el de la
        // mano, más blando todavía (`brillo`), no la nube blanca que tapaba la escena.
        if (golpe.flash > 0) {
          const fl = flashDe(golpe);
          e.fx.circle(w.x, w.y, fl.r * e.m.e).fill({ color: 0xfff6dd, alpha: fl.alfa });
        }
        // La nube de polvo, corrida para donde viaja la canica golpeada.
        if (edad < 0.6) {
          for (const grano of polvoDe(golpe.semilla, golpe.punto, golpe.dir)) {
            if (edad >= grano.vida) continue;
            const uv = edad / grano.vida;
            e.fx
              .circle(
                w.x + grano.dx * edad * e.m.e * achica,
                w.y + grano.dy * edad * e.m.e * achica,
                grano.r * e.m.e * (1 + uv * 2.2) * achica,
              )
              .fill({ color: S.dark ? 0x6b5230 : 0xd9c9a8, alpha: (1 - uv) * 0.55 });
          }
        }
        // Las chispas del vidrio (S13), punteadas (S19): rayitos que saltan más vivos y mueren antes que el polvo,
        // cada uno viaja con su rumbo del plan, en tramos de tiza (nada de líneas de una pieza).
        if (edad < CHISPA_VIDA) {
          for (const chispa of chispasDe(golpe.semilla, golpe.punto, golpe.dir)) {
            if (edad >= chispa.vida) continue;
            const uv = edad / chispa.vida;
            const hx = w.x + chispa.dx * edad * e.m.e * achica;
            const hy = w.y + chispa.dy * edad * e.m.e * achica;
            const tx = hx - chispa.dx * chispa.largo * e.m.e * achica;
            const ty = hy - chispa.dy * chispa.largo * e.m.e * achica;
            for (const [q, r] of punteadoDe({ x: tx, y: ty }, { x: hx, y: hy }, Math.max(1, chispa.largo * e.m.e * 0.3))) {
              e.fx.moveTo(q.x, q.y).lineTo(r.x, r.y).stroke({ width: Math.max(1.5, 0.3 * CANICA_R * e.m.e * CANICA_ESCALA), color: 0xfff2bd, alpha: (1 - uv) * 0.8, cap: "round" });
              e.fx.moveTo(q.x, q.y).lineTo(r.x, r.y).stroke({ width: Math.max(0.8, 0.15 * CANICA_R * e.m.e * CANICA_ESCALA), color: 0xffffff, alpha: 1 - uv, cap: "round" });
            }
          }
        }
        // El estallido de pelea (S22) del segundo golpe: la estrella del destello, las líneas de velocidad que radian
        // del impacto y el micro-sacudón de la escena. Todo de `golpesDe`; acá solo se dibuja.
        const est = golpe.estallo;
        if (est && edad < est.vida) {
          const uv = edad / est.vida;
          const crece = 0.55 + 0.45 * (1 - uv);
          const estrella = (f: number): number[] =>
            est.estrella.flatMap((q) => [w.x + q.x * e.m.e * crece * f * achica, w.y + q.y * e.m.e * crece * f * achica]);
          // Un borde de la paleta de la casa y el corazón blanco: el destello del golpe de manga, doble y suave (S26).
          e.fx.poly(estrella(1)).fill({ color: AGUAYO[1], alpha: ESTALLO_ALFA_BORDE * (1 - uv) });
          e.fx.poly(estrella(0.6)).fill({ color: 0xfffdf2, alpha: ESTALLO_ALFA_CORAZON * (1 - uv) });
          // Las líneas de velocidad: cada una corre hacia afuera del impacto y se apaga con su vida.
          for (const linea of est.lineas) {
            const v = Math.min(1, edad / linea.vida);
            const cab = (linea.de + linea.largo * v) * achica;
            const cola = cab - linea.largo * 0.55 * achica;
            const ca = Math.cos(linea.a);
            const sa = Math.sin(linea.a);
            const x0 = w.x + ca * cola * e.m.e;
            const y0 = w.y + sa * cola * e.m.e;
            const x1 = w.x + ca * cab * e.m.e;
            const y1 = w.y + sa * cab * e.m.e;
            const grosor = Math.max(1, linea.ancho * e.m.e * achica);
            e.fx.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: grosor, color: AGUAYO[1], alpha: ESTALLO_ALFA_LINEA * 0.7 * (1 - v), cap: "round" });
            e.fx.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: grosor * 0.45, color: 0xffffff, alpha: ESTALLO_ALFA_LINEA * (1 - v), cap: "round" });
          }
          // El micro-sacudón (S22): una vez por golpe, con la fuerza del arte puro (el kit lo tiembla y lo apaga solo).
          const clave = `sacudon:${golpe.i}`;
          if (!e.sacudidas.has(clave)) {
            e.sacudidas.add(clave);
            k.cam.shake(est.sacudida * e.m.e);
          }
        }
      }

      // La persecución de la ganadora (S24): en una escena plana no hay punto de vista, así que la escena le pone
      // la velocidad, rayitas que se estiran para atrás mientras su canica rueda hacia la rival. La cámara la
      // acerca el plan (la toma de `momentos`); acá solo se dibuja lo que el arte puro ya decidió.
      const persigue = persecucionDe(d, t);
      if (persigue && persigue.peso > 0) {
        const w = aMundo(e.m, persigue.p);
        const lado = { x: -persigue.dir.y, y: persigue.dir.x };
        for (const estela of persigue.estelas) {
          const base = {
            x: w.x - persigue.dir.x * estela.atras * e.m.e * achica + lado.x * estela.lado * e.m.e * achica,
            y: w.y - persigue.dir.y * estela.atras * e.m.e * achica + lado.y * estela.lado * e.m.e * achica,
          };
          const cola = { x: base.x - persigue.dir.x * estela.largo * e.m.e * achica, y: base.y - persigue.dir.y * estela.largo * e.m.e * achica };
          const vivo = 0.5 * persigue.peso * Math.max(0, 1 - estela.atras / 0.6);
          // El grosor es una fracción de la canica dibujada y no crece con la cámara: con `1.6 * e.m.e` cada rayita medía
          // más que el círculo entero y el último tiro quedaba tapado por una nube crema.
          e.fx.moveTo(base.x, base.y).lineTo(cola.x, cola.y).stroke({ width: Math.max(1, 0.25 * CANICA_R * e.m.e * CANICA_ESCALA * achica), color: 0xfff6dd, alpha: vivo, cap: "round" });
        }
      }
    }

    // La pegadora de ñati: entra, agarra por atrás con la pinza cerrada, suelta con el flick y se retira.
    // Con el 3D enchufado la dibuja three.js.
    if (!en3d) {
      e.mano.clear();
      e.mundo.addChild(e.mano);
      if (mano) {
        e.mano.alpha = mano.velo;
        const w = aMundo(e.m, mano.en);
        const rr = 0.42 * e.m.e * CANICA_R * CANICA_ESCALA;
        const rh = 3.4 * rr; // la mano mide contra la canica que agarra
        // El brazo entra por el radial, desde afuera del círculo.
        const px = w.x + mano.radial.x * rh * 1.25;
        const py = w.y + mano.radial.y * rh * 1.25;
        const ax = w.x + mano.radial.x * rh * 6.5;
        const ay = w.y + mano.radial.y * rh * 6.5;
        e.mano.moveTo(ax, ay).lineTo(px, py).stroke({ width: rh * 0.7, color: INK, cap: "round" });
        e.mano.moveTo(ax, ay).lineTo(px, py).stroke({ width: rh * 0.52, color: S.color(2), cap: "round" });
        // La palma, detrás de la canica: el ñati agarra por atrás.
        e.mano.circle(px, py, rh * 0.62).fill(0xc68a5c).stroke({ width: Math.max(1, rh * 0.08), color: INK });
        // Índice y pulgar: casi juntos con la pinza cerrada, abiertos de golpe con el flick.
        const aparte = 0.32 + 0.85 * mano.pinza;
        const hacia = Math.atan2(-mano.radial.y, -mano.radial.x);
        for (const lado of [-1, 1]) {
          const a = hacia + lado * aparte;
          const tx = px + Math.cos(a) * rh * 1.05;
          const ty = py + Math.sin(a) * rh * 1.05;
          e.mano.moveTo(px, py).lineTo(tx, ty).stroke({ width: rh * 0.24, color: INK, cap: "round" });
          e.mano.moveTo(px, py).lineTo(tx, ty).stroke({ width: rh * 0.17, color: 0xc68a5c, cap: "round" });
        }
      } else {
        e.mano.alpha = 0;
      }
    }

    // El sonido de los choques, cosmético: por la voz del kit (muda con el estadio en silencio), una sola vez por evento.
    // Corre también con el 3D enchufado: es la única voz de sonido del juego.
    for (const ev of eventosDe(d, t, !isMuted())) {
      k.sonido.una(ev.clave, () => {
        const tocar = (): void => k.sonido.tono(ev.grado, ev.cat, { dur: ev.dur, timbre: ev.timbre, vol: ev.vol });
        if (ev.retrasoMs) k.sonido.despues(ev.retrasoMs, tocar);
        else tocar();
      });
    }

    // Con el golpe suenan juntas todas las notas de las canicas que volvieron.
    if (k.coronado && d.tiros.length) k.sonido.una("todas", () => k.sonido.escalera(d.tiros.map((_, i) => gradoDe(i))));

    // `?auditar=fisica`: nada atraviesa nada. Se mide lo que se dibuja, cuadro a cuadro.
    if ((globalThis as { __fisica?: unknown }).__fisica) medirFisica(d, t, en3d ? (e.coreo ??= armarCoreografia(d, esParada(pantalla))) : null);

  },
});

/**
 * Si los premios no entran en el círculo, el show no arranca y va directo al resultado completo, en los dos motores: con
 * doce canicas, un ganador de más tendría que verse salir. El sitio ya manda esos sorteos a la ruleta antes de llegar acá
 * (`playableGame` en `state.ts`), así que esta es la red.
 */
function conPremios(jugar: Lanzador): Lanzador {
  return async (nombres, ganadores, baliza, listo) => {
    const validos = indicesValidos(nombres.length, ganadores);
    if (!validos.length || !cabenEnElCirculo(validos.length)) {
      pedirHorario(null);
      listo();
      return;
    }
    return jugar(nombres, validos, baliza, listo);
  };
}

export const bolillasPixi = conPremios(crearJuego<Datos, Escena>(definicion()));

/** El mismo juego con el 3D debajo: lo lanza `src/games/tres/bolillas-3d.ts`. Se ve por defecto, como los demás juegos de la lista; `?motor=3d` solo lo fuerza donde no está. */
const anfitrion3D: Anfitrion = { ...anfitrionTinkazo, montar: (baliza, listo, alSaltar, o) => mountPixi(baliza, listo, alSaltar, { music: o.musica, transparente: true }) };
export const bolillasPixi3D = (tres: Montaje3D<EntradaBolillas>): Lanzador => conPremios(crearJuego<Datos, Escena>(definicion(tres), anfitrion3D));

/**
 * Una canica de vidrio, en píxeles de mundo: el cuerpo translúcido, la llama adentro y el brillo arriba. El dibujo entero
 * está centrado en `(0, 0)` (`dibujarCanica`), así que la escena pone este nodo en el punto de la canica y nada más: no
 * hay ninguna altura que compensar, y ningún arco hereda el punto de la forma anterior (el bug de dibujo de S13).
 */
function canica(r: number, arte: ArteCanica, tinta: number): Graphics {
  const g = new Graphics();
  dibujarCanica(g, r, arte, tinta);
  return g;
}

/**
 * Los nombres de las canicas, cuadro a cuadro.
 *
 * - **Pegados a la canica**: el de cada canica que juega, desde que entra rodando hasta que la sacan (`nombresDe`), del lado
 *   donde no tapa a nadie (`ladosDe`). El lado se elige una vez por turno, con las canicas quietas, y el nombre va con la
 *   suya mientras rueda. Es la regla del niño: el nombre pegado al cuerpo. Con la coronación el de quien gana se va: el
 *   cartel lo dice una sola vez (S12).
 * - **Donde cruzó**: el de la canica que salió se queda un rato sobre la tiza, en el punto por donde cruzó
 *   (`nombresQueSalen`) y se apaga. En 3D acompaña a la canica hasta su dueño, donde no le tape la cara a nadie.
 * - **La grilla de la tanda previa**: con más de doce, todos los nombres a la vista, y cada uno con su color cuando le toca.
 */
function pintarNombres(k: Kit, d: Datos, e: Escena, t: number): void {
  const p = k.pantalla();
  const zoom = Math.max(0.3, k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x);
  const enPantalla = (q: { x: number; y: number }): { x: number; y: number } => {
    const w = aMundo(e.m, q);
    return k.cam.toScreen(w.x, w.y, p.w, p.h);
  };
  pintarGrilla(k, e, t);
  for (const f of e.fichas.values()) f.visible = false;
  const ficha = (persona: number): Container => {
    let c = e.fichas.get(persona);
    if (!c) {
      // Sin la cara: la canica ya es su figura, y sin ella el nombre tapa un sexto menos. En una pantalla angosta con muchas
      // canicas, y con gente en las gradas (el círculo se ve de más lejos), va la inicial del apellido, para todos por igual.
      const nivel = d.n > d.canicas.length || (p.w < p.h && d.canicas.length > 6) ? 2 : 3;
      c = k.S.chip(e.nombres.formas[persona]?.[nivel - 1] ?? "", 1, k.nombres[persona] ?? "", null, false);
      e.fichas.set(persona, c);
      e.capa.addChild(c);
    }
    return c;
  };
  const poner = (persona: number, x: number, y: number, alfa: number): void => {
    const c = ficha(persona);
    c.position.set(x - c.width / 2, y);
    c.alpha = alfa;
    c.visible = true;
  };
  /** El de quien ya tuvo su golpe: sale de la capa que se apaga con el cartel. */
  const ponerAlQueGana = (persona: number, x: number, y: number, alfa: number): void => {
    const c = ficha(persona);
    if (c.parent !== e.capaGana) e.capaGana.addChild(c);
    poner(persona, x, y, alfa);
  };
  const aire = 5 * p.k;

  // Los de las que salieron: el nombre va con su canica de vuelta a la mano de su dueño, y se apaga.
  for (const sale of nombresQueSalen(d, t)) {
    const q = e.v3?.pantallaDe(TIZA_DE + sale.slot) ?? enPantalla(sale.donde), c = ficha(sale.persona), va = { x: q.x, y: q.y - aire - c.height / 2 };
    const { x, y, alfa } = e.v3 && e.mira ? nombreDeLaQueSale(d, e.mira, p, sale.slot, t, va, { w: c.width, h: c.height, aire }) : { ...va, alfa: 1 };
    poner(sale.persona, x, y, sale.velo * alfa);
  }

  // Los de las que siguen, pegados a su canica. El lado cambia dos veces por turno: con las que quedan quietas, y cuando la que
  // tira arranca y va a quedar pegada a la otra. El que cambia de lado se apaga de uno y se prende del otro en un tercio de
  // segundo: si fuera de un lado al otro, le pasaría por encima a su canica.
  const turno = d.tiros.filter((x) => t >= cruzaLaTiza(x)).length;
  const tiro = d.tiros[turno];
  const rueda = tiro !== undefined && t >= tiro.tMano - 0.35;
  const paso = 2 * turno + (rueda ? 1 : 0);
  const medidas = { ficha: (i: number) => ficha(i), aire };
  const ahora = ladosDelPaso(k, d, e, paso, medidas);
  const antes = paso > 0 ? ladosDelPaso(k, d, e, paso - 1, medidas) : ahora;
  const previo = d.tiros[turno - 1];
  const cambio = rueda ? tiro.tMano - 0.35 : previo ? cruzaLaTiza(previo) : -9;
  const u = acotado((t - cambio) / 0.35);
  const bajoElCartel = k.coronado ? k.S.cartelBajo() : null;
  const golpes = golpesDePremios(d.ganadores.length, d.n).en;
  const real = (t - d.duracion) * paceFactor();
  const enPantallaDe = (slot: number, p2: { x: number; y: number }): { x: number; y: number; r: number } => {
    const en3 = e.v3?.pantallaDe(slot);
    return en3 ? { x: en3.x, y: en3.y + en3.alto / 2, r: en3.alto / 2 } : { ...enPantalla(p2), r: RADIO_VIDRIO * e.m.e * zoom };
  };
  const delCartel = k.coronado && !e.v3 && d.ganadores.length > 1 ? ladosConCartel(k, d, e, t, ficha, enPantallaDe, aire) : null;
  e.hilos.clear();
  // Con el cartel y varios premios en 3D, todos los que ganan llevan su nombre, también el primero (`nombres-de-quienes-ganan.ts`).
  const todos = bajoElCartel !== null && e.v3 && d.ganadores.length > 1 && d.ganadores.length <= 12;
  if (todos) {
    const cabeza = (i: number): { x: number; y: number; alto: number } | null | undefined => e.v3?.pantallaDe(CABEZA_DE + i);
    const fichas = d.ganadores.map((i) => ficha(i));
    const quienes = d.ganadores.map((i, lugar) => {
      const q = cabeza(i), c = fichas[lugar] as Container;
      return q ? { x: q.x, arriba: q.y, menton: q.y + 0.54 * q.alto, pies: q.y + q.alto, w: c.width, h: c.height } : null;
    });
    const caras = Array.from({ length: d.n }, (_, i) => cabeza(i)).flatMap((q) => (q ? [caraDe(q)] : []));
    const lugares = nombresDeQuienesGanan(quienes, { x0: 4, y0: bajoElCartel + aire, x1: p.w - 4, y1: k.S.piso() - aire }, caras, aire, e.puestosDeGanar);
    d.ganadores.forEach((_, lugar) => {
      const c = fichas[lugar] as Container;
      if (c.parent !== e.capaGana) e.capaGana.addChild(c);
      c.alpha = lugar ? nombreAdelante(lugar, real, golpes) ?? 1 : acotado((real - 0.45) / 0.25);
    });
    ponerNombres(fichas, quienes, lugares, { hilos: e.hilos, antes: e.puestosDeGanar, k: p.k, tinta: INK, papel: CREAM });
  }
  /** Quienes ya tuvieron su golpe y cayeron adelante, con otros premios todavía por salir. */
  const cayeron = e.v3 && d.ganadores.length > 1 ? d.ganadores.flatMap((g, lugar) => (real >= (golpes[lugar] ?? Infinity) ? (e.v3?.pantallaDe(CABEZA_DE + g) ?? []) : [])) : [];
  for (const i of nombresDe(d, t)) {
    if (k.coronado && i === d.ganador) continue;
    if (todos && d.ganadores.includes(i)) continue;
    const slot = d.canicas.indexOf(i);
    // En 3D, quien ya tuvo su golpe cae adelante y su nombre con él: a los pies, y del cuarto en adelante, del lado donde no tape a nadie.
    const lugar = e.v3 ? d.ganadores.indexOf(i) : -1, alfa = nombreAdelante(lugar, real, golpes);
    if (alfa !== null) {
      const c = ficha(i);
      if (lugar < 3) {
        const pies = e.v3?.pantallaDe(PIES_DE + slot);
        if (pies) ponerAlQueGana(i, pies.x, aSusPies(p, d.ganadores.length, pies.y, c.height), alfa);
      } else if (e.mira) {
        const mide = (cual: number): { w: number; h: number } => ((f) => ({ w: f.width, h: f.height }))(ficha(d.ganadores[cual] as number));
        e.varios ??= ladosDeVarios(d, e.mira({ t: d.duracion + 9, tr: 9 }), p, k.S.placaBajo(d.ganadores.length), mide, aire);
        const q = e.v3?.pantallaDe(CABEZA_DE + i), lado = e.varios.get(lugar);
        if (q && lado) {
          const { x, y } = lugarDelNombre({ x: q.x, y: q.y + q.alto / 2, r: q.alto / 2, w: c.width, h: c.height }, lado, aire);
          // Mientras el primero salta por delante, el nombre que le caería en la cara no va.
          const caras = d.ganadores.flatMap((g): Zona[] => ((s) => (s ? [caraDe(s)] : []))(e.v3?.pantallaDe(CABEZA_DE + g)));
          if (masTapada({ x0: x - c.width / 2, x1: x + c.width / 2, y0: y - c.height / 2, y1: y + c.height / 2 }, caras) <= TAPA_POCO) ponerAlQueGana(i, x, y, alfa);
        }
      }
      continue;
    }
    const dib = dibujoDe(d, slot, t);
    if (!dib) continue;
    const c = ficha(i);
    const canica = { ...enPantallaDe(slot, dib.p), w: c.width, h: c.height };
    const conCartel = delCartel?.get(i);
    if (conCartel) {
      const { x, y } = lugarDelNombre(canica, conCartel, aire);
      if (bajoElCartel === null || y - c.height / 2 >= bajoElCartel) ponerAlQueGana(i, x, y, acotado((t - d.duracion) / 0.35));
      continue;
    }
    const [a, b] = [antes.get(i) ?? ARRIBA, ahora.get(i) ?? ARRIBA];
    const muda = a.sx !== b.sx || a.sy !== b.sy;
    const { x, y } = lugarDelNombre(canica, muda && u < 0.5 ? a : b, aire);
    // Con el cartel a la vista, los nombres que quedarían a medias debajo de él no van: ya están escritos en el cartel.
    if (bajoElCartel !== null && y - c.height / 2 < bajoElCartel) continue;
    // Quien ya ganó cayó justo ahí: con este nombre encima parecía suyo. Ese cuadro no va.
    if (pareceDeOtro({ x0: x - c.width / 2, x1: x + c.width / 2, y0: y - c.height / 2, y1: y + c.height / 2 }, cayeron, aire)) continue;
    poner(i, x, y, muda ? Math.abs(1 - 2 * u) : 1);
  }
}

const cruzaLaTiza = (x: Datos["tiros"][number]): number => x.t + x.salida.vuelo;

/** El paso del cierre con varios premios, en `e.lados`. */
const CON_CARTEL = -1;

/**
 * Los lados con el cartel de varios premios a la vista: cada canica que gana lleva su nombre donde ni el cartel ni el relator lo
 * tapan. Con los lados del último turno, la que tenía el nombre arriba lo perdía debajo del cartel y quedaba sin decir de quién era.
 * Se calcula una vez, al salir el cartel.
 */
function ladosConCartel(
  k: Kit, d: Datos, e: Escena, t: number,
  ficha: (i: number) => Container,
  donde: (slot: number, p: { x: number; y: number }) => { x: number; y: number; r: number },
  aire: number,
): Map<number, Lado> {
  const hecho = e.lados.get(CON_CARTEL);
  if (hecho) return hecho;
  const p = k.pantalla();
  const quedan = nombresDe(d, t);
  const lados = ladosDe(
    quedan.map((i) => {
      const slot = d.canicas.indexOf(i);
      const c = ficha(i);
      const q = donde(slot, dibujoDe(d, slot, t)?.p ?? { x: 0, y: 0 });
      // La del primero no lleva nombre, pero nadie la tapa.
      return i === d.ganador ? { ...q, w: 0, h: 0 } : { ...q, w: c.width, h: c.height };
    }),
    { ...franjaDelCierre(p, k.S.placaBajo(d.ganadores.length)), x0: 4, x1: p.w - 4 },
    aire,
  );
  const mapa = new Map(quedan.map((i, j) => [i, lados[j] as Lado]));
  e.lados.set(CON_CARTEL, mapa);
  return mapa;
}

/**
 * El lado de cada nombre en un paso: dos por turno, el de las canicas quietas (par) y el de la que tira llegando a la otra
 * (impar), que es cuando los dos nombres se pisaban. Se calcula una vez, y cada paso arranca de los lados del anterior.
 */
function ladosDelPaso(k: Kit, d: Datos, e: Escena, paso: number, o: { ficha: (i: number) => Container; aire: number }): Map<number, Lado> {
  const hecho = e.lados.get(paso);
  if (hecho) return hecho;
  const p = k.pantalla();
  const turno = Math.floor(paso / 2);
  const previo = d.tiros[turno - 1];
  const tiro = paso % 2 ? d.tiros[turno] : undefined;
  const cuando = Math.max(d.tTroya, previo ? cruzaLaTiza(previo) : 0);
  const quedan = nombresDe(d, cuando);
  const en = (i: number): { x: number; y: number } =>
    tiro?.tirador === i ? tiro.empuje.hasta : dibujoDe(d, d.canicas.indexOf(i), cuando)?.p ?? { x: 0, y: 0 };
  let lados: Lado[];
  if (quedan.length === 1) lados = [haciaAdentro(d.casi.titila)];
  else {
    const antes = paso > 0 ? ladosDelPaso(k, d, e, paso - 1, o) : null;
    // En 3D, sobre lo que ve su cámara en ese momento: las de atrás son más chicas y están más juntas.
    const toma = e.mira?.({ t: cuando + 0.7, tr: 0 });
    const enLaVista = (q: { x: number; y: number }): { x: number; y: number; r: number } => {
      if (!toma) return { ...aMundo(e.m, q), r: RADIO_VIDRIO * e.m.e };
      const s = proyectar(toma, p, [q.x, RADIO_VIDRIO, q.y]);
      return { x: s.x, y: s.y, r: (RADIO_VIDRIO * p.h) / 2 / Math.tan(toma.fov / 2) / Math.max(0.1, s.fondo) };
    };
    lados = ladosDe(
      quedan.map((i) => {
        const q = en(i);
        const c = o.ficha(i);
        // Con un poco de aire alrededor: dos nombres que se tocan se leen como uno.
        return { ...enLaVista(q), w: c.width + 10 * p.k, h: c.height + 7 * p.k };
      }),
      { x0: 4, y0: p.top, x1: p.w - 4, y1: p.bottom },
      o.aire,
      [{ x0: 0, y0: 0, x1: (MARCADOR.x + 235) * p.k, y1: p.top + MARCADOR.y * p.k + medidasMarcador(p.k).alto + lasMarcas(p, d.n).alto }],
      quedan.map((i) => antes?.get(i)),
      toma ? carasDe(d, toma, p) : [],
    );
  }
  const mapa = new Map(quedan.map((i, j) => [i, lados[j] as Lado]));
  e.lados.set(paso, mapa);
  return mapa;
}

/** Hasta dónde llega el cielo mientras se ve la lista (`crearMira` pone a la gente debajo). */
const cieloLibre = (p: { top: number; bottom: number }): number => p.top + (p.bottom - p.top) * 0.47;

/**
 * La grilla de la tanda previa, en la pantalla: una ficha por persona, en el cielo y con la gente debajo, en el orden de la lista. Solo con más de doce. La letra nunca baja de la que se lee: si no entran todos con su apellido, van con la
 * inicial, y si tampoco entran, la grilla pasa hojas (`hojasDe`).
 *
 * Las fichas son propias y no las del estadio (`S.chip`): están quietas en su casilla y no se pisan, y la revisión de cada
 * cuadro del estadio compara cada nombre con todos los demás. Con doscientos eran veinte mil comparaciones por cuadro.
 */
function armarGrilla(k: Kit, d: Datos, nombres: PlanNombres, capa: Container): Grilla {
  const { S } = k;
  const p = k.pantalla();
  const debajo = p.top + (MARCADOR.y + 8) * p.k + medidasMarcador(p.k).alto + lasMarcas(p, d.n).alto;
  const entera = { x0: p.w * 0.03, y0: debajo, w: p.w * 0.94, h: Math.max(40, p.bottom - 6 * p.k - debajo) };
  // En el cielo, con la gente a la vista: al lado del contador en una pantalla ancha, y debajo de él en una parada.
  const contador = Math.max(250, lasMarcas(p, d.n).ancho / p.k + 20);
  const lado = p.w < p.h ? 0 : (MARCADOR.x + contador) * p.k, y1 = cieloLibre(p);
  const cielo = { x0: lado || entera.x0, y0: lado ? p.top + 8 * p.k : debajo, w: lado ? p.w * 0.985 - lado : entera.w, h: Math.max(20, y1 - (lado ? p.top + 8 * p.k : debajo)) };
  const u = CHIP_SCALE * p.k;
  const alto = 22 * u;
  const aire = { x: 8 * p.k, y: 7 * p.k };
  const piso = escalaChipLegible(p.k);
  const textos = Array.from({ length: d.n }, () => S.text("", { fontSize: 12 * u, fontWeight: "800", fill: INK }));
  const medir = (nivel: 2 | 3): number => {
    textos.forEach((tx, i) => (tx.text = nombres.formas[i]?.[nivel - 1] ?? ""));
    return anchoDeCasilla(textos.map((tx) => tx.width)) + 14 * u + aire.x;
  };
  const [larga, corta] = [medir(3), medir(2)];
  const paginas = (z: typeof cielo): { celda: number; hojas: Hoja[] } => {
    const celda = cuantasEntran(z.w, z.h, larga, alto + aire.y, piso) < d.n ? corta : larga;
    return { celda, hojas: hojasDe(d, Math.max(1, cuantasEntran(z.w, z.h, celda, alto + aire.y, piso))) };
  };
  const arriba = paginas(cielo), alcanza = arriba.hojas.every((x) => x.hasta - x.desde >= HOJA_DURA);
  const { x0, y0, w, h } = alcanza ? cielo : entera;
  const { celda, hojas } = alcanza ? arriba : paginas(entera);
  medir(celda === corta ? 2 : 3);
  // Todas las hojas con la misma letra: la de la que más gente tiene.
  const lugar = hojas.reduce((m, hoja) => Math.max(m, hoja.gente.length), 1);
  const s = repartoDe(lugar, w, h, celda, alto + aire.y, 1.15).s;
  const fichas: Grilla["fichas"] = new Map();
  const sale = new Map(d.oleadas.flatMap((o) => o.gente.map((i) => [i, o.t] as const)));
  for (const hoja of hojas) {
    const { cols, filas } = repartoDe(hoja.gente.length, w / s, h / s, celda, alto + aire.y, 1);
    hoja.gente.forEach((i, j) => {
      const tx = textos[i] as (typeof textos)[number];
      // El que es más largo que su casilla se achica él solo, sin tocar a los demás.
      const entra = Math.min(1, (celda - aire.x - 14 * u) / Math.max(1, tx.width));
      tx.scale.set(entra);
      const ancho = tx.width + 14 * u;
      tx.position.set(-tx.width / 2, -tx.height / 2);
      const c = new Container();
      // El punto del color que pintó: sale cuando le toca a su oleada, y ahí queda.
      const punto = new Graphics().circle(0, 0, 6.5 * u).fill(coloresCanica(vidrioDePersona(d, i)).base).stroke({ width: 2 * u, color: INK });
      punto.position.set(-ancho / 2 + 1 * u, -alto / 2 + 2 * u);
      punto.scale.set(0);
      c.addChild(
        new Graphics()
          .roundRect(-ancho / 2 + 3 * u, -alto / 2 + 3 * u, ancho, alto, 5 * u)
          .fill(INK)
          .roundRect(-ancho / 2, -alto / 2, ancho, alto, 5 * u)
          .fill(S.dark ? CREAM : 0xffffff)
          .stroke({ width: 2 * u, color: INK }),
        tx,
        punto,
      );
      c.visible = false;
      capa.addChild(c);
      fichas.set(i, {
        c,
        punto,
        x: x0 + w / 2 + ((j % cols) - (cols - 1) / 2) * celda * s,
        y: y0 + h / 2 + (Math.floor(j / cols) - (filas - 1) / 2) * (alto + aire.y) * s,
        ancho: ancho * s,
        s,
        sale: sale.get(i),
      });
    });
  }
  return { hojas, fichas };
}

/** La grilla en el segundo `t`: la hoja del momento, que entra de a uno, suma su color por oleadas y se apaga al irse. */
function pintarGrilla(k: Kit, e: Escena, t: number): void {
  const g = e.grilla;
  if (!g) return;
  g.hojas.forEach((hoja, h) => {
    const ultima = h === g.hojas.length - 1;
    // La última se apaga cuando entran las canicas. Las otras se van en un parpadeo justo antes de la hoja que sigue.
    const apaga = ultima ? acotado((t - hoja.hasta) / 0.5) : acotado((t - hoja.hasta + 0.15) / 0.15);
    const seVe = t >= hoja.desde && apaga < 1;
    const dura = hoja.tacha - hoja.desde;
    const cuantos = Math.max(1, hoja.gente.length - 1);
    let orden = 0;
    for (const [j, i] of hoja.gente.entries()) {
      const f = g.fichas.get(i);
      if (!f) continue;
      f.c.visible = false;
      if (!seVe) continue;
      // Con una sola hoja cada uno pinta en su oleada. Si la oleada pasa hojas, cuando le toca a la suya.
      const tacha = f.sale === undefined ? Infinity : g.hojas.length === 1 ? f.sale : hoja.tacha;
      const ti = tacha + (f.sale === undefined ? 0 : (orden++ / (cuantos + 1)) * Math.min(PINTA_ESCALON, dura * 0.3));
      const x = acotado((t - ti) / PINTA_DURA);
      // Entra de a uno, con un salto chico: la grilla se arma como quien pasa lista, y la pantalla no queda quieta.
      const entra = acotado((t - (hoja.desde + (h ? 0 : GRILLA_DESDE) + (j / cuantos) * (g.hojas.length > 1 ? 0.35 : GRILLA_ENTRA))) / 0.25);
      if (entra <= 0) continue;
      f.c.visible = true;
      f.c.position.set(f.x, f.y);
      f.c.scale.set(f.s * (0.82 + 0.18 * entra));
      f.c.alpha = entra * (1 - apaga);
      f.punto.scale.set(x < 1 ? x * (1 + 0.6 * Math.sin(Math.PI * x)) : 1);
    }
  });
}

/**
 * `?auditar=fisica` (`scripts/audit-fisica.mjs`): lo más encimadas que quedan dos canicas que se ven, cuadro a cuadro,
 * en fracción de la suma de sus radios dibujados (la canica que salta con el golpe, con su palpito), y si una canica
 * que juega quedó afuera de la tiza. Las que entran todavía no juegan, y las que salen se miden hasta apagarse: hasta
 * el 13 de diciembre de 2026 se dejaban de medir a mitad del apagado (0,6), y la mano que pasaba por encima de la del
 * tiro anterior no contaba. Ahora el umbral es el del plan (`SE_VE`).
 */
function medirFisica(d: Datos, t: number, en3d: Coreografia | null): void {
  const a = (globalThis as unknown as { __fisica?: AuditoriaFisica }).__fisica;
  if (!a || a.done) return;
  a.pasos++;
  const cuerpos: { p: { x: number; y: number }; r: number }[] = [];
  d.canicas.forEach((_persona, slot) => {
    const dib = dibujoDe(d, slot, t);
    if (!dib || dib.velo < SE_VE) return;
    const r = RADIO_VIDRIO * (1 + 0.22 * palpitoDe(d, slot, t));
    cuerpos.push({ p: dib.p, r });
    const en = d.entradas[slot];
    const entrando = en ? t < en.t + RODAR_ENTRA : false;
    if (dib.enJuego && !entrando && Math.hypot(dib.p.x, dib.p.y) + r > CIRCULO_R + 1e-6) a.escapes++;
  });
  if (en3d) {
    // En 3D las canicas también vuelan: se mide en el aire, y las que alguien ya tiene en la mano no cuentan.
    const vuelan: { p: P3; r: number }[] = d.canicas.map((_, s) => en3d.canica(s, { t, tr: 0 })).filter((x) => x.donde !== "mano").map((x) => ({ p: x.p, r: RADIO_VIDRIO }));
    for (const x of en3d.deMano(t)) if (x.vuela) vuelan.push({ p: x.p, r: RADIO_MANO });
    vuelan.forEach((x, i) => vuelan.slice(i + 1).forEach((y) => {
      const min = x.r + y.r, encima = (min - Math.hypot(x.p[0] - y.p[0], x.p[1] - y.p[1], x.p[2] - y.p[2])) / min;
      if (encima > a.maxOverlap) [a.maxOverlap, a.maxAt] = [encima, Math.round(t * 100) / 100];
    }));
    if (t >= d.duracion + 0.5) a.done = true;
    return;
  }
  const mano = canicaDeManoDe(d, t);
  if (mano && mano.velo >= SE_VE) cuerpos.push({ p: mano.p, r: RADIO_MANO });
  for (let i = 0; i < cuerpos.length; i++) {
    for (let j = i + 1; j < cuerpos.length; j++) {
      const ci = cuerpos[i] as (typeof cuerpos)[number];
      const cj = cuerpos[j] as (typeof cuerpos)[number];
      const min = ci.r + cj.r;
      const dist = Math.hypot(ci.p.x - cj.p.x, ci.p.y - cj.p.y);
      if (dist < min && (min - dist) / min > a.maxOverlap) {
        a.maxOverlap = (min - dist) / min;
        a.maxAt = Math.round(t * 100) / 100;
      }
    }
  }
  if (t >= d.duracion + 0.5) a.done = true;
}
