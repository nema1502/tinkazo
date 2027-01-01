/**
 * El show a una hora fija: el reloj del juego cuando la sala o el celular de quien mira lo lanzan con horario.
 *
 * Sin horario (la demo, el ensayo, un sorteo lanzado con el botón, ver de nuevo) el estadio corre como siempre: un paso
 * por cuadro, de 0,05 s como mucho, y una pantalla que dibuja menos de 20 cuadros por segundo estira el juego.
 *
 * Con horario (`pedirHorario`, lo toma el estadio al arrancar como toma la compuerta de la tarjeta) el juego sigue una
 * hora del reloj monótono, la que puso el ancla del número (`reloj-de-la-ronda.ts`, `arranque-del-show.ts`):
 *
 * - **Cuenta desde la hora fijada**, no desde el primer cuadro: si el primer cuadro llega unas décimas tarde, el juego
 *   se las salta y sigue a horario. La sala que arranca más de 1,5 s tarde arranca desde cero y queda marcada
 *   (`reanclado`): ya no va a la par.
 * - **Va con el reloj de verdad**: cada cuadro se reparte en pasos de 0,05 s como mucho (`PASO_S`), así el juego que
 *   pasa por cada paso es el de siempre, y en una pantalla lenta el juego no se atrasa. Lo caro se paga una vez por
 *   cuadro: el 3D se dibuja solo en el último paso (`pasoIntermedio`), y un cuadro no da más de 12 pasos (40 al
 *   ponerse al día, con un tope de tiempo). Lo que no alcanza queda como atraso.
 * - **La sala se pausa al esconderse** (la pestaña escondida no dibuja): vuelve donde estaba y queda marcada
 *   (`seEscondio`). Mientras está escondida queda marcada como `oculto`: ningún cuadro corre, así que su atraso es el de
 *   antes de esconderse y no dice nada. El celular, con `alcanzar`, se pone al día: los pasos que faltan, con los
 *   efectos callados para que no suenen de golpe los de los segundos que se saltan (la música sigue). La sala que ya
 *   grabó a la par (`ponerseAlDiaAlVolver`) tampoco se pausa: lo grabado soltó el final de los celulares, que siguen a
 *   horario, y la sala no puede quedar atrás de ellos. Al volver se pone al día igual que el celular.
 * - **Ponerse al día no se come a quien gana** (#955): el celular que volvió, o que entró sobre el final, corre hasta unos segundos antes y
 *   eso lo ve entero. Si en la sala ese juego ya terminó, no se salta nada: sigue desde donde lo dejó, o desde el principio (`sigueSolo`).
 * - **El celular retiene el final** (`retener`): el juego no pasa de su momento decisivo (lo dice cada juego, el estadio
 *   lo pregunta) hasta `soltarElFinal()`. Mientras retiene se sigue dibujando (la cámara respira con el reloj de
 *   verdad) y el horario se corre: al soltar, el juego sigue desde ahí, sin saltar.
 * - **O espera solo en el borde** (`yaSePuede`, el celular del en vivo): el juego no llega al golpe que anuncia a quien
 *   gana hasta que le dicen que ya se puede. El borde no es el cartel: es cuando se empieza a ver, lo que cada juego dice
 *   (`coronaEn`: el cruce de la meta, la argolla que entra), y sin eso, su momento decisivo. Un poco antes avisa (`alAcercarse`), para que
 *   la respuesta ya esté al llegar. La sala lo avisa apenas antes de llegar ahí (`alVerse`), y el celular va detrás: con la red bien no
 *   frena. Si no llega, quien contesta le pone un plazo corto.
 * - **La hora se puede corregir con el show en marcha** (`ponerElHorario`): el celular que arrancó por las suyas y después
 *   supo a qué hora empezó de verdad la sala. El juego la espera quieto si iba adelante, o se pone al día si iba detrás.
 *
 * El estadio cuenta lo que pasó (`estado`): la sala lo mira para saber si va a la par antes de grabar el sorteo.
 * `cuadro` recibe el paso del juego, que devuelve `false` si el juego terminó adentro de él (cerró el estadio).
 */

/** El paso más largo que recibe un juego, en segundos de reloj: el de siempre. */
export const PASO_S = 0.05;
/** Los pasos que da un cuadro como mucho: medio segundo. */
const PASOS_POR_CUADRO = 12;
/** Al ponerse al día (más de medio segundo atrás), hasta cuarenta pasos por cuadro, sin pasar este tiempo de cálculo. */
const PASOS_AL_PONERSE = 40;
const TOPE_AL_PONERSE_MS = 28;
/** Con más que esto de atraso, el cuadro se pone al día. */
const PONERSE_DESDE_S = 0.5;
/** Los efectos se callan mientras falte más que esto: los del último tramo suenan. */
const CALLAR_SI_FALTAN_S = 0.3;
/** Ponerse al día llega, como mucho, hasta este rato antes de que se vea quién gana (#955). Menos que lo que deja `juntos/celular.ts` cuando la sala lo salta. */
const ANTES_DEL_GOLPE_S = 3.5;
/** La sala que arranca más tarde que esto arranca desde cero. */
export const TARDE_PARA_ARRANCAR_S = 1.5;

/** Cuánto antes del borde se avisa que se acerca, en segundos de reloj: lo que la sala le lleva al celular, y un viaje de red. */
const ACERCARSE_S = 1;
/**
 * Y cuánto antes lo avisa la sala. Es menos de lo que el celular va detrás, así que nadie lo ve antes que ella, y le da a la red ese rato: el
 * juego no se queda quieto en lo mejor.
 */
const VERSE_S = 0.25;

export interface Horario {
  /** El reloj monótono (`performance.now`, ms) en que el juego tiene que estar en su segundo 0. */
  inicio: number;
  /** No tiene una hora fijada: su segundo 0 es su primer cuadro, y desde ahí sigue el reloj. */
  desdeQueArranca?: boolean;
  /** Con `desdeQueArranca`: su segundo 0, si ya se sabe. La tarjeta terminó con la pestaña tapada, y el primer cuadro llega recién al volver. */
  desdeCuando?(): number | null;
  /** El celular: el juego no pasa de su momento decisivo hasta `soltarElFinal()`. */
  retener?: boolean;
  /** El celular del en vivo: si ya se puede ver a quien gana. Mientras diga que no, el juego espera justo antes. */
  yaSePuede?(): boolean;
  /** El celular: si queda atrás (entró tarde, se le apagó la pantalla), se pone al día. Sin esto, se pausa. */
  alcanzar?: boolean;
  /** Y cuántos segundos dura en la sala: pasados, allá ya terminó y no hay a quién alcanzar. */
  dura?: number;
}

export interface Avisos {
  /** El primer cuadro: cuántos segundos tarde llegó respecto de la hora fijada (negativo, antes). */
  alArrancar?(tarde: number): void;
  /** Llegó al momento decisivo y lo retiene. */
  alRetener?(): void;
  /** Se soltó el final. */
  alSoltar?(): void;
  /** La sala: se está por ver quién gana. Una vez por show, un momento antes del cartel. */
  alVerse?(): void;
  /** Se ve el cartel de quien gana. */
  alCoronar?(): void;
  /** Empieza o termina de ponerse al día, y cuántos segundos le faltan. */
  alPonerseAlDia?(en: boolean, atraso: number): void;
  /** Falta muy poco para el borde: lo que haya que preguntar para no frenar ahí se pregunta ahora. Una vez por show. */
  alAcercarse?(): void;
  /** Empieza o termina de esperar justo antes de que se vea quién gana (`Horario.yaSePuede`). */
  alEsperarEnElBorde?(en: boolean): void;
}

export interface EstadoDelShow {
  arranco: boolean;
  /** Segundos tarde del primer cuadro respecto de la hora fijada. */
  tardeAlArrancar: number;
  /** Arrancó desde cero, no a la hora fijada. */
  reanclado: boolean;
  /** Segundos de juego que faltan para estar a horario. */
  atraso: number;
  /** Se escondió la pestaña y el juego se pausó. */
  seEscondio: boolean;
  /** La pestaña está escondida ahora: no corre ningún cuadro y el atraso es el de antes de esconderse. */
  oculto: boolean;
  /** Está o estuvo retenido en el momento decisivo. */
  retenido: boolean;
  /** Segundos que estuvo retenido. */
  retenidoS: number;
  /** Se vio el cartel de quien gana. */
  coronado: boolean;
  /** En la sala ese juego ya terminó y acá sigue desde donde se lo dejó, a su propio tiempo. */
  sigueSolo?: boolean;
  /** Segundos que faltan para el momento decisivo, si el estadio lo dice (negativo, ya pasó). */
  falta?: number;
  /** Y para que se vea quién gana, que puede llegar bastante después. */
  faltaParaVerse?: number;
  /** El segundo 0 del juego en el reloj monótono (ms), corrido si arrancó tarde o se pausó: la hora en que empezó de verdad. */
  readonly inicio?: number;
  /**
   * Va en el mundo sin WebGL (`mundo/`). Su ronda puede durar otra cosa que el juego en 3D, y con el 3D en un aparato y el mundo en el
   * otro, ir a la misma hora no quiere decir coronar a la vez: la sala no se da por a horario, y el celular espera a que ella lo muestre.
   */
  readonly aSuTiempo?: boolean;
}

let pedido: { horario: Horario; avisos: Avisos } | null = null;
let soltado = false;
let intermedio = false;
let actual: EstadoDelShow | null = null;
let avisosActuales: Avisos = {};
let alVolverSePoneAlDia = false;
let correrElInicio: ((inicio: number) => void) | null = null;

/** Pide el horario del próximo show (o ninguno, con null). El estadio lo toma una sola vez al arrancar. */
export function pedirHorario(h: Horario | null, avisos: Avisos = {}): void {
  pedido = h ? { horario: h, avisos } : null;
  porCerrar = false;
  soltado = false;
  actual = null;
  avisosActuales = avisos;
  alVolverSePoneAlDia = false;
  correrElInicio = null;
}

/** Corrige la hora de arranque del show que corre, o del que está por arrancar (reloj monótono, ms). */
export function ponerElHorario(inicio: number): void {
  if (pedido) pedido = { ...pedido, horario: { ...pedido.horario, inicio } };
  else correrElInicio?.(inicio);
}

/** La hora fijada, sin tomarla: mientras el show se arma, `ponerElHorario` y `cerrarElShow` siguen valiendo. Nada apura al que arranca cuando puede. */
export const horarioPedido = (): Horario | null => (pedido?.horario.desdeQueArranca ? null : pedido?.horario) ?? null;

/** Lo toma el estadio cuando ya está armado: después ya no está. */
export function tomarHorario(): { horario: Horario; avisos: Avisos } | null {
  const p = pedido;
  pedido = null;
  return p;
}

let cierre: (() => void) | null = null;
/** Se pidió cerrar un show que todavía se está armando: se cierra apenas se arme, sin que se llegue a ver. */
let porCerrar = false;
/** El estadio que corre se anota para que lo puedan cerrar (`cerrarElShow`), con horario o sin él. */
export function anotarCierre(fn: (() => void) | null): void {
  cierre = fn;
  // Después de que el estadio termine de anotar lo suyo, y antes de que empiece.
  if (fn && porCerrar) queueMicrotask(() => cerrarElShow());
}
/**
 * Cierra el show sin soltar su final: el celular que vio que lo grabado no es lo que calculó, y Atrás en la sala. Como el final
 * nunca se soltó, no mostró quién gana. Si tiene horario y el juego todavía baja o se arma, se cierra en cuanto esté.
 *
 * `siSeArma`: lo mismo sin horario, para quien repite un show (`ui/reproducir-show.ts`). Sabe si el juego todavía se arma, y cuando ya
 * no, lo llama en falso: si no llegó a armarse ninguno, no se lleva al que sigue.
 */
export function cerrarElShow(siSeArma = pedido !== null): void {
  const c = cierre;
  cierre = null;
  porCerrar = !c && siSeArma;
  c?.();
}

/** Suelta el final retenido (el celular vio lo grabado, o la sala dijo que arrancó a la par). */
export function soltarElFinal(): void {
  if (soltado) return;
  soltado = true;
  avisosActuales.alSoltar?.();
}

export const finalSoltado = (): boolean => soltado;

/**
 * La sala grabó a la par (`puerta-de-la-grabacion.ts`): lo grabado suelta el final de los celulares, que siguen a
 * horario. Desde ahora, si la pestaña de la sala se esconde, al volver se pone al día como el celular, en vez de pausarse.
 * Vale hasta el próximo show (`pedirHorario`).
 */
export function ponerseAlDiaAlVolver(): void {
  alVolverSePoneAlDia = true;
}

/** El estado del show con horario que corre (o el último), o null si no hubo. */
export const estadoDelShow = (): EstadoDelShow | null => actual;

/** Si el paso que corre ahora no es el último del cuadro: el 3D no se dibuja en él (`tres/enchufe.ts`). */
export const pasoIntermedio = (): boolean => intermedio;

/** Corre un paso del juego que no es el último de su cuadro: el 3D no se dibuja en él. Lo usa el estadio sin horario. */
export function enPasoIntermedio(fn: () => void): void {
  intermedio = true;
  try {
    fn();
  } finally {
    intermedio = false;
  }
}

/** El estadio avisa que se ve el cartel de quien gana. */
export function avisarCorona(): void {
  if (!actual || actual.coronado) return;
  actual.coronado = true;
  avisosActuales.alCoronar?.();
}

export interface OpcionesDelReloj {
  /** El factor del ritmo (`paceFactor`): el juego recibe `paso / ritmo`. */
  ritmo: number;
  avisos?: Avisos;
  /** Calla o devuelve los efectos de sonido. */
  callar?: (callado: boolean) => void;
  /** El reloj monótono, para el tope de cálculo al ponerse al día. */
  ahora?: () => number;
  /** El mundo sin WebGL (`EstadoDelShow.aSuTiempo`). */
  aSuTiempo?: boolean;
}

/**
 * El reloj de un show con horario. `cuadro(now, paso, decisivo)` lo llama el estadio en cada cuadro, con la hora del
 * cuadro (ms del reloj monótono), el paso del juego (`dt` en segundos de juego y la hora del show en segundos de reloj,
 * para la cámara) y si el juego ya llegó a su momento decisivo. `alBorde`: si en el paso que sigue, o dentro de
 * `antes` segundos de reloj, se vería quién gana. `faltaParaVerse`: cuántos segundos de juego faltan para eso. Hasta ahí se pone al día el
 * celular que quedó atrás. Medido contra el momento decisivo no alcanzaba más a la sala: en una carrera es varios segundos antes.
 */
export function relojDelShow(horario: Horario, o: OpcionesDelReloj) {
  const avisos = o.avisos ?? {};
  const ahora = o.ahora ?? (() => performance.now());
  /** El segundo 0 del juego, corrido por las pausas y lo retenido. */
  let inicio = horario.inicio;
  const estado: EstadoDelShow = {
    arranco: false,
    tardeAlArrancar: 0,
    reanclado: false,
    atraso: 0,
    seEscondio: false,
    oculto: false,
    retenido: false,
    retenidoS: 0,
    coronado: false,
    ...(o.aSuTiempo ? { aSuTiempo: true } : {}),
    get inicio() {
      return inicio;
    },
  };
  actual = estado;
  avisosActuales = avisos;
  /** El segundo 0 sin correr: la cámara respira con esa hora. */
  let inicio0 = horario.inicio;
  /** Segundos de reloj de juego ya corridos. */
  let hecho = 0;
  let ocultoDesde = -1;
  /** El último cuadro, o cuándo volvió la pestaña. */
  let anterior = Number.NaN;
  let poniendose = false;
  /** Ya corre para alcanzar a la sala, desde que entró o volvió. */
  let alcanzando = false;
  let enElBorde = false;
  let seAcerco = false;
  let seVio = false;
  let callado = false;
  const callar = (c: boolean): void => {
    if (c === callado) return;
    callado = c;
    o.callar?.(c);
  };
  /** Cuándo termina en la sala. Si se la adelanta porque lo saltó, eso no cambia. */
  const suFinal = (): number => inicio + (horario.dura ?? Infinity) * 1000;
  let termina = suFinal();
  correrElInicio = (en) => {
    inicio = en;
    termina = Math.max(termina, suFinal());
    estado.sigueSolo = false;
    // Con el juego en marcha la cámara sigue con su hora: no salta.
    if (!estado.arranco) inicio0 = en;
  };

  return {
    estado,
    /** La pestaña se escondió (la sala se pausa al volver). */
    esconder(now: number): void {
      estado.oculto = true;
      alcanzando = false;
      if (ocultoDesde < 0) ocultoDesde = now;
    },
    /** La pestaña volvió: la sala corre su horario lo que estuvo escondida; el celular, y la sala que grabó a la par, se ponen al día. */
    mostrar(now: number): void {
      estado.oculto = false;
      if (ocultoDesde < 0) return;
      const pausa = now - ocultoDesde;
      ocultoDesde = -1;
      anterior = now;
      if (!estado.arranco || horario.alcanzar || alVolverSePoneAlDia || pausa <= 0) return;
      inicio += pausa;
      estado.seEscondio = true;
    },
    /** El segundo 0 del juego en el reloj monótono (el de la cámara: sin correr por las pausas ni lo retenido). */
    inicioDelJuego: (): number => inicio0,
    cuadro(now: number, paso: (dt: number, t: number) => boolean | void, decisivo: () => boolean, faltaParaElDecisivo?: () => number, alBorde?: (antes?: number) => boolean, faltaParaVerse = faltaParaElDecisivo): void {
      let borde = false;
      /** Está en el momento decisivo, o en el borde de que se vea quién gana, y no puede pasar. */
      const frena = (): boolean => {
        if (horario.retener && !soltado && decisivo()) return true;
        return (borde = !estado.coronado && !!horario.yaSePuede && (alBorde ?? decisivo)() && !horario.yaSePuede());
      };
      if (!estado.arranco) {
        estado.arranco = true;
        if (horario.desdeQueArranca) {
          inicio = inicio0 = horario.desdeCuando?.() ?? now;
          termina = suFinal();
        }
        estado.tardeAlArrancar = (now - inicio) / 1000;
        if (!horario.alcanzar && estado.tardeAlArrancar > TARDE_PARA_ARRANCAR_S) {
          inicio = now;
          inicio0 = now;
          estado.reanclado = true;
        }
        avisos.alArrancar?.(estado.tardeAlArrancar);
      }
      const t = (now - inicio0) / 1000;
      /** Lo que dura este cuadro avanza siempre. Si no, un teléfono que dibuja uno cada medio segundo se queda quieto justo antes de quién gana. */
      const loDelCuadro = Math.min(PONERSE_DESDE_S, (now - anterior) / 1000 || 0);
      anterior = now;
      let falta = (now - inicio) / 1000 - hecho;
      if (horario.alcanzar && faltaParaVerse && !estado.coronado && falta > PONERSE_DESDE_S) {
        // Se decide al empezar: si la hora de la sala se cumple mientras corre, no se queda a la mitad.
        if (now > termina && !alcanzando) estado.sigueSolo = true;
        alcanzando = !estado.sigueSolo;
        const corre = Math.max(loDelCuadro, estado.sigueSolo ? 0 : Math.min(falta, faltaParaVerse() * o.ritmo - ANTES_DEL_GOLPE_S));
        inicio += (falta - corre) * 1000;
        falta = corre;
      } else alcanzando = false;
      const ponerse = falta > PONERSE_DESDE_S;
      if (ponerse !== poniendose) {
        poniendose = ponerse;
        avisos.alPonerseAlDia?.(ponerse, falta);
      }
      const max = ponerse ? PASOS_AL_PONERSE : PASOS_POR_CUADRO;
      const c0 = ahora();
      let n = 0;
      let reteniendo = false;
      while (falta > 1e-6 && n < max) {
        if (frena()) {
          reteniendo = true;
          break;
        }
        if (ponerse && n > 0 && ahora() - c0 > TOPE_AL_PONERSE_MS) break;
        const p = Math.min(PASO_S, falta);
        callar(falta - p > CALLAR_SI_FALTAN_S);
        intermedio = falta - p > 1e-6 && n + 1 < max;
        const sigue = paso(p / o.ritmo, t);
        hecho += p;
        falta -= p;
        n++;
        // El juego terminó adentro de este paso (cerró el estadio): no hay más pasos.
        if (sigue === false) {
          falta = 0;
          break;
        }
      }
      intermedio = false;
      callar(false);
      // Sin pasos (antes de la hora, o retenido) el juego igual se dibuja: la cámara sigue respirando.
      if (n === 0) paso(0, t);
      if (!reteniendo && falta > 1e-6 && frena()) reteniendo = true;
      if (reteniendo) {
        // Retenido: lo que faltaba no es atraso, es tiempo quieto. El horario se corre para seguir desde acá.
        inicio += falta * 1000;
        estado.retenidoS += falta;
        falta = 0;
        if (!estado.retenido && !borde) {
          estado.retenido = true;
          avisos.alRetener?.();
        }
      }
      if (!seAcerco && horario.yaSePuede && !estado.coronado && alBorde?.(ACERCARSE_S)) {
        seAcerco = true;
        avisos.alAcercarse?.();
      }
      if (!seVio && avisos.alVerse && alBorde?.(VERSE_S)) {
        seVio = true;
        avisos.alVerse();
      }
      if (borde !== enElBorde) {
        enElBorde = borde;
        avisos.alEsperarEnElBorde?.(borde);
      }
      estado.atraso = Math.max(0, falta);
      if (faltaParaElDecisivo) estado.falta = faltaParaElDecisivo() * o.ritmo;
      if (faltaParaVerse) estado.faltaParaVerse = faltaParaVerse() * o.ritmo;
    },
  };
}
