import "./juntos.css";
import { conSusEstilos } from "../carga-con-salida";
import { esc } from "../dom";
import { getLang, setLang, t, T, type Lang } from "../i18n";
import { LCOLORS, app, conCuenta, forzarRitmo, juegoQueSeJuega, paceSeconds, setCadenaEnElShow, setShowJunto, type Beacon } from "../state";
import { dejoDeMirar, setMiraEnSuCelular, setSoloMirar } from "../solo-mirar";
import { isMuted, silenciarPorAhora } from "../sound";
import { vibrar } from "../vibrar";
import { CUENTA_DE_LA_SALA_S, LECTURA_DE_LA_TARJETA_S, arranqueDelShow, lecturaMinimaS } from "../arranque-del-show";
import { skipGame } from "../games/overlay";
import { estadoDelShow, ponerElHorario, type EstadoDelShow } from "../games/en-hora";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../protocol/quicknet";
import { select } from "../protocol/select";
import { verifyRoundAsync } from "../protocol/firma";
import { horaDeLaRonda, medirElReloj, olvidarLaMedida, relojComprobado } from "../reloj-de-la-ronda";
import { contratoOficial } from "../stellar/oficiales";
import { abrirLaComprobacion, cerrarLaComprobacion } from "../campana/comprobar-abrir";
import { esLineaDePersona } from "../campana/forma-persona";
import { paraMostrar, ponerEtiquetas } from "../equipos/etiquetas";
import { nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { isTurnOrder } from "../modos/turnos";
import { porSuNombre } from "../personajes-elegidos";
import { isSecretSanta } from "../modos/amigo";
import { mantenerDespierta, soltarDespierta } from "../ui/despierta";
import type { ParaComprobar } from "../campana/comprobar-panel";
import type { ShowALaPar } from "../ui/draw";
import { fijarVersionDelEnlace, precargarEsperaViva, puntosDeEspera } from "../ui/espera-viva/index";
import { avisarEnlaceRoto, compartirElSorteo, enlaceDelComprobante, nombresDeGanadores, traerBeacon } from "../ui/espectador";
import { EsAmigoSecreto, NoCoincide, NoEsta, buscarGuardado, revisarElDeAntes, revisarSello, type Leer, type SorteoDelEnlace } from "../ui/espectador-cadena";
import type { Registro, Sello } from "../protocol/verificacion";
import type { DatosEspectador } from "../ui/espectador-enlace";
import { conTarjeta, segundosDelJuego } from "../ui/espectador-regla";
import { loQueSeLleva, mirarElDeOtro, premioDeLugarEn } from "../ui/lugares-de-meta";
import { ordenDeMuestra, premiosEnLaEspera, showsVistos } from "../ui/orden-de-premios";
import { papelPicado } from "../ui/papel-picado";
import { vieneUnShow } from "../ui/show/enganche";
import { anotarQueVi, loQueVi } from "../lo-que-vi";
import { horaDelShow } from "./puente";
import { deSinVer } from "./sin-ver";
import { cortarLaCuenta, seCuenta, tresDosUno } from "./tres-dos-uno";
import { crearCaras, type Caras } from "./caras";
import { comoSeLoQuitaron, leerHoja, listaDe, marcaDeQuitado, pizarraDe, type Donde, type Leida, type Lista, type Pizarra, type Salio, type Show } from "./pizarra";
import { marcaDe } from "./marca";
import { DETRAS_DE_LA_SALA_MS, EN_EL_BORDE_MS, pausaDeLectura } from "./ritmo";
import { anotarQueSalio, cajaDeSoy, cuandoEligio, olvidarQuienSoy, recordado } from "./soy";
import { dudaDe, queHacer, sinNumero } from "./tocayos";

export { dondeDelFragmento } from "./pizarra";

/**
 * La noche en vivo, en el celular de quien mira: entra una vez y se queda todo el evento.
 *
 * Lee la pizarra de la sala (`pizarra.ts`) cada pocos segundos (`ritmo.ts`) y muestra en qué va: la espera, la cuenta, cada
 * premio con su juego y quién salió (`caras.ts`). Todo sale de la última pizarra leída y nada de lo que se perdió en el
 * medio: quien se quedó sin internet, bloqueó el teléfono o llegó tarde lee una vez y está donde está la sala.
 *
 * - **Arranca a la vez.** La pizarra dice a qué hora empieza cada show, en la hora de la ronda pública, que este celular mide
 *   aunque su reloj esté corrido (`reloj-de-la-ronda.ts`). El primero sale solo, a la hora que ya se sabe desde que se cerró
 *   la lista, si el reloj está medido. Sin medir no hay cuenta ni primer show por las suyas: espera a que la sala avise que
 *   empieza. Va medio segundo detrás de la sala (`DETRAS_DE_LA_SALA_MS`), y si entra tarde
 *   se pone al día (`en-hora.ts`).
 * - **La sala es el reloj.** Con la lista y el número, el celular sabe quién gana antes de que termine el juego. Si la sala dijo que va a
 *   horario, el celular va medio segundo detrás y sigue de largo. Si no, espera en un solo lugar, el borde (justo antes de que se vea), a que
 *   la pizarra diga que en la sala ya se ve (`yaSePuede`), y nada tapa el juego. Si en `SIN_SENAL_MS` no llega nada, sigue solo con la hora
 *   de la red: la sala ya lo mostró y no lo pudo escribir, o acá no se pudo leer. La espera más si ella lo pidió (`Show.p`) o si todavía no
 *   empezó ese show. Y si corre su hora, el celular corre la suya lo mismo (`corregirLaHora`). Quedan dos límites: si su compu se apagó en
 *   pleno juego, o si se frena en los dos segundos de antes de quién gana y el aviso no llega a tiempo, el celular termina el suyo.
 * - **Quién ganó se descubre en el show, siempre (#955).** De cada sorteo se recuerda qué lugares se vieron ganar en este aparato
 *   (`lo-que-vi.ts`). Lo que la sala ya mostró y acá no se vio se repasa solo, un juego por cada show y en el mismo orden (`repasar`), y
 *   recién ahí se nombra a alguien. Si la sala empieza otro show en el medio, manda la sala, y lo que faltó queda cerrado con Ver el show.
 *   Si la sala saltó un juego, acá no se corta: corre hasta poco antes de quién gana y eso se ve entero (`noQuedarseAtras`). Lo mismo si a quien
 *   ganó lo marcan como que no está mientras lo mira: no se le dice encima del juego, que sería contarle que ganó (`apurarSiLoMarcaron`).
 * - **Quien ganó se entera aunque no estuviera mirando.** La pizarra dice quiénes ganaron el último sorteo que mostró la sala: con eso le
 *   alcanza al celular que estuvo apagado, que recargó o que recién entra, sin leer nada más. Se le dice solo a esa persona, con su cuenta
 *   de tres (`tres-dos-uno.ts`), y a los demás no se les nombra a nadie.
 * - **No manda nada.** Ni quién es, ni que está mirando, ni nada que la sala tenga que esperar.
 *
 * El número lo trae él mismo y comprueba su firma. El que viene en la pizarra es para cuando no lo puede traer, y se comprueba
 * igual. Quién ganó lo calcula con el protocolo.
 *
 * Que el sorteo esté guardado, y sea ese, lo mira en la cadena (`buscarEste` y `quedoGuardado`). Quien tenía la lista antes de que naciera el
 * número ve su show sin esperar eso. Lo que la sala ya mostró, el sorteo de antes y Compartir salen recién con el sorteo visto en la cadena. Si
 * la red contesta un buen rato que no está, se dice, sin cortar un show que ya corre. Mientras tanto, o si no contesta, se manda a mirar la
 * pantalla de la sala. Del sorteo de antes, quién ganó lo dice la sala: acá se comprueba que ese sorteo existe (`revisarElDeAntes`).
 */

/** Para las pruebas: las lecturas, el azar, el reloj y la cadena sin red. */
export interface Opciones {
  leer?: typeof leerHoja;
  azar?: () => number;
  medir?: () => Promise<unknown>;
  comprobado?: () => boolean;
  cadena?: Leer;
  traer?: (round: number) => Promise<Beacon>;
  /** El módulo del show (`ui/draw.ts`), que baja aparte. `margenMs`: lo que puede esperar a algo más sin correr la hora. Sin él, no se corre nada. */
  show?: (margenMs?: number) => Promise<Pick<typeof import("../ui/draw"), "showALaPar" | "verDeNuevo">>;
  /** La ventana de Comprobar yo, que baja al tocar. */
  comprobar?: () => Promise<Pick<typeof import("../campana/comprobar-panel"), "abrirPanel">>;
  /** Otra cara para lo mismo (`mundo/cara.ts`). */
  vestido?: Vestido;
}

/** Por qué el enlace no abre: llegó cortado, la noche ya no está, o lo que contesta no se entiende (el wifi de un local, otra llave). */
export type PorQueNoAbre = "incompleto" | "no-esta" | "no-se-entiende";

/**
 * Quien viste la noche de otra manera: trae su capa ya puesta en la página y dice cómo se ve cada cosa. Qué pasa y a qué hora se
 * sigue decidiendo acá.
 */
export interface Vestido {
  /** Con su `.jv-cuerpo`, su `.jv-red`, su `.jv-sonido` y su `.en-vivo`. */
  capa: HTMLElement;
  /** `hayShow`: acá corre uno, o está por salir. Nada sale encima. */
  caras: (el: HTMLElement, hayShow: () => boolean) => Caras;
  soy: typeof cajaDeSoy;
  /** Llegó una pizarra nueva. */
  alLeer: (p: Pizarra) => void;
  /** La lista del sorteo que empieza, antes de mostrar nada de él: con ella se sabe cómo se lee cada nombre. */
  lista: (nombres: readonly string[]) => void;
  /**
   * Si acá se le puede preguntar quién es, y los nombres a la vista: null si la lista todavía no llegó. `otros`: los que están en la lista
   * que se arma y no en la del sorteo que se está mirando.
   */
  ponerSoy: (si: boolean, nombres: readonly string[] | null, otros?: readonly string[]) => void;
  /** Se ve el juego: haya salido la tarjeta de reglas o no, lo que era de la espera se va. */
  alVerseElJuego: () => void;
  /**
   * Quiénes ganaron en el último sorteo que mostró la sala, si no es el que se está siguiendo. Cada vez que cambia. `eligioAntes`: quien mira
   * eligió su nombre antes de que saliera. `tranquila`: no hay ningún sorteo en marcha. `sinVer`: los lugares que acá no se vieron ganar.
   */
  salioAntes: (d: Salio, o: { eligioAntes: boolean; tranquila: boolean; sinVer: readonly number[] }) => void;
  /** El enlace no abre, y por qué: no se arregla igual. */
  roto: (porque?: PorQueNoAbre) => void;
  /** La noche terminó sin nada que mostrar, y la persona toca seguir. */
  irse: () => void;
}

/**
 * Con la sala ya en el show que sigue, si al de acá le falta más que esto se corta. A un juego que ya mostró quién gana le queda el
 * cartel, unos segundos: con menos que eso el celular va a la par, y ve su final.
 */
const CORTAR_SI_FALTA_MS = 8_000;
/** Si la sala ya mostró quién gana y acá falta más, el juego corre hasta este rato antes: desde ahí se ve entero. */
const ANTES_DEL_GOLPE_MS = 4_000;
/** Lo que deja el resultado que se acaba de ver antes de repasar solo lo que le faltó ver a quien ganó algo ahí. */
const REPASO_TRAS_MS = 8_000;
/** Cuánto antes de la tarjeta de un sorteo nuevo se corta el repaso del anterior: lo que hace falta para llegar a horario. */
const CORTAR_EL_REPASO_MS = 6_000;
/** Cuánto se espera a quien está escribiendo su nombre antes de empezar el repaso. */
const TERMINAR_DE_ESCRIBIR_MS = 15_000;
/** Y cuánto a quien recién entra y tiene la pregunta a la vista, sin tocar nada: si dice quién es, lo que ganó va primero. */
const DECIR_QUIEN_ES_MS = 10_000;
/** Lo que se espera a que baje el show que se va a repasar: con la red colgada no se queda en Abriendo, cuenta tres y se dice. */
const BAJAR_EL_SHOW_MS = 20_000;
/** Lo que se espera a la medida del reloj antes de arrancar un show. */
const ESPERAR_EL_RELOJ_MS = 7_000;
/**
 * Lo más que falta para un show que la sala ya anunció: su tarjeta y su cuenta. Con el reloj sin medir, una hora más lejos
 * que esto es el reloj corrido de este celular, y no se espera.
 */
const ANUNCIO_MAX_MS = (LECTURA_DE_LA_TARJETA_S + CUENTA_DE_LA_SALA_S) * 1000;
/** Con la última lectura más vieja que esto no se sabe en qué va la sala. */
const RECIEN_LEIDO_MS = 6_000;
/** La sala empezó más tarde (o antes) de lo que este celular calculó: con más que esto, se corrige con el show en marcha. */
const CORREGIR_MS = 300;
/**
 * La hora de un show pasó hace más que esto y la pizarra sigue diciendo que está por salir o que corre: la compu de la sala se
 * apagó, o siguió en otra. Un juego dura bastante menos. No se espera un final que no va a llegar.
 */
const CALLADA_MS = 5 * 60_000;
/** Con el juego empezado hace menos que esto nadie llega tarde: es un tropezón del teléfono, y se recupera callado. */
const LLEGO_TARDE_S = 3;
/**
 * Lo que se espera la señal de la sala justo antes de quién gana. Casi siempre son unas décimas. Con el medio segundo que el celular va
 * detrás suman dos: el que la sala tarda como mucho en darse cuenta de que se frenó (`sala.ts` mira cada segundo) y otro para escribirlo y
 * que acá se lea. Más corto se le adelantaría, y más largo el juego se queda quieto en lo mejor.
 */
const SIN_SENAL_MS = 1_500;
/** Cuántas lecturas van a la vez en ese rato, como mucho: en un wifi lleno llega primero la que se pide de nuevo. */
const A_LA_VEZ = 4;
/** Y un momento antes de llegar ahí: menos, para que con una red lenta quede lugar para las que salen cuando la sala ya lo mostró. */
const AL_ACERCARSE = 2;
/** Lo que se deja entre que se terminó de esperar al show y lo que tiene que salir a su hora. */
const AIRE_MS = 250;
/** Lecturas seguidas en que el servicio dice que la pizarra no está: la sala terminó la noche y la borró. */
const YA_NO_ESTA = 2;
/** Dicho que terminó se sigue mirando un rato, por si no era cierto: si la pizarra vuelve, la noche sigue. */
const TERMINADA_CADA_MS = 20_000;
const TERMINADA_HASTA_MS = 5 * 60_000;
/**
 * Una pizarra que nació hace más que esto ya no puede cambiar: el servicio deja seis horas, y antes de eso la sala se muda a
 * otra y lo dice. Es el doble, por las dudas. Las dos horas son la de la ronda: la fecha de un aparato puede estar mal.
 */
const YA_NO_CAMBIA_MS = 12 * 60 * 60_000;
/** Lo mismo cuando el reloj no se pudo medir: la fecha de este celular puede estar corrida un día. */
const SIN_MEDIR_MS = 48 * 60 * 60_000;
/** Lecturas seguidas que no se entienden, sin haber leído nunca la pizarra, para decir que el enlace está roto. */
const NO_SE_ENTIENDE = 3;
/** La pantalla queda prendida mientras puede pasar algo: sin novedades en este rato, se deja apagar. */
const DESPIERTA_MS = 30 * 60_000;
/** Al volver a la página se lee en el acto, pero no más de una vez cada tanto. */
const VOLVER_A_LEER_MS = 1_500;
/** Entre que llega una lectura y sale la otra pasa por lo menos esto. */
const LEER_ENSEGUIDA_MS = 500;
/** Cada cuánto se vuelve a medir el reloj con la página a la vista, y al volver de un rato dormido. */
const MEDIR_CADA_MS = 15 * 60_000;
/** Y con el reloj sin medir, bastante antes: más de lo que tarda una medida entera en darse por vencida. */
const MEDIR_OTRA_VEZ_MS = 20_000;
const MEDIR_AL_VOLVER_MS = 60_000;
/** Cuánto se separan el reloj de pared y el monótono para saber que el teléfono durmió o le cambiaron la hora. */
const SE_CORRIO_MS = 1_000;
/** La lectura de la cadena sale repartida en este rato, para que cien celulares del mismo wifi no la pidan juntos. */
const CADENA_EN_MS = 25_000;
/** Cuánto espera la lista a que baje lo que viste a quienes eligieron su personaje. Si tarda más, cada quien sale con el de su nombre. */
const VESTIR_MS = 1_500;
/** Cuántas mudanzas de pizarra se siguen, como mucho. */
const MUDANZAS = 20;

/** Cuál es un sorteo, de todos los de la noche. */
const cualEs = (d: { net: string; k: string; i: string }): string => `${d.net}:${d.k}:${d.i}`;

type Numero = { beacon: Beacon; winners: number[] };

interface Sorteo {
  clave: string;
  round: number;
  /** Desde cuándo está acá la lista con la que se sortea (reloj monótono). */
  desde: number;
  lista: Lista;
  huella: string;
  /** Lo mismo que dice el enlace de un sorteo suelto: con eso se arma el comprobante y se comparte. */
  datos: DatosEspectador;
  orden: boolean;
  deAUno: boolean;
  /** El número comprobado, con quiénes ganaron. */
  numero: Promise<Numero>;
  resultado: Numero | null;
  /** Llegó un número por la pizarra. */
  llego: (firma: string) => void;
  /** La sala ya empezó a mostrarlo. */
  salaEmpezo: boolean;
  /** Cuántos shows de este sorteo ya mostró la sala, hasta donde acá se sabe. */
  vistos: number;
  /** Lo mismo, también mientras acá corre un show: `vistos` espera a que termine. */
  mostro: number;
  /** Los lugares que se vieron ganar en este aparato. Lo mostrado que no está acá no se nombra (`porVer`). */
  vi: Set<number>;
  /** Desde cuándo hay algo para repasar, y cuándo terminó el último show que se vio (reloj monótono). */
  quiereRepasar?: number;
  vioEn?: number;
  /** Desde cuándo se espera a quien escribe su nombre. */
  escribeDesde?: number;
  /** Está repasando, y sigue hasta el último que le falte. */
  repasando?: boolean;
  /** Cuántos había mostrado la sala cuando lo que faltaba dejó de salir solo (`noSigueSolo`): lo de antes lo ve si toca Ver el show. */
  vioLoSuyo?: number;
  /** Cuántos lugares se habían visto cuando la sala sacó juntos los que faltaban. Null si no los sacó juntos. */
  juntosDesde: number | null;
  /** El último show de la sala que arrancó acá. */
  jugado: number;
  /** El último que acá terminó sin show, mientras se espera a que la sala lo muestre, y hasta qué premio llega. */
  sinShow?: Corriendo & { van: number };
  /** Cuántos premios propios ya se festejaron. */
  festejado: number;
  /** En la última lectura, la sala tenía marcado a quien mira como que no está. */
  marcado?: boolean;
  /** La sala lo soltó o se cortó con él a medias: si lo retoma, el juego sale con su aviso y no por las suyas. */
  seCorto: boolean;
  /** Se vio guardado, y lo sellado es lo que se sigue acá, con su lista (`compararEste`). */
  visto: boolean;
  /** Lo sellado no es lo que dice la pizarra. */
  noCoincide: boolean;
}

interface Corriendo {
  n: number;
  show: ShowALaPar | null;
  /** Cuándo empieza y cuándo termina el juego, en el reloj monótono, o null si todavía no arrancó. */
  inicio: number;
  termina: number | null;
  /** Desde cuándo está justo antes de mostrar a quien ganó, esperando a la sala (reloj monótono). */
  enElBorde?: number | undefined;
  /** El plazo no cuenta desde antes de esto (reloj monótono): la sala pidió que la esperen, o su hora se tomó sin poder comprobarla. */
  noAntesDe: number;
  /** Lo que la sala dijo de este show cuando se calculó `inicio`. Sin nada, salió a la hora que ya se sabía. */
  dijo?: Show | undefined;
  /** Ya se empezó a ver quién gana: el final corre entero, sin volver a esperar en el cuadro que sigue. */
  siguio?: boolean;
  /** Salen varios en el mismo juego: si la sala se frena entre uno y otro, se la espera también ahí. */
  varios?: boolean;
  /** Repasa algo que la sala ya mostró: va a su propio tiempo. */
  repaso?: boolean;
  /** Los lugares que salen en este show. */
  lugares: readonly number[];
  /** Su hora se adelantó porque la sala ya lo mostró: ya no sigue la de la sala. */
  adelantado?: boolean;
  /** Se lo llevó hasta poco antes de quién gana, porque a quien mira lo marcaron como que no está. */
  apurado?: boolean;
  /** Ya está preguntando seguido (`preguntarSeguido`). */
  pregunta?: boolean;
  /** La persona llegó con el juego empezado, o volvió a la página: hay algo que contarle. */
  llegoTarde?: boolean;
  /** Su hora se calculó con el reloj medido, el de este celular y el de la sala. */
  deFiar: boolean;
  /** El estado que dejó el show anterior: mientras siga siendo ese, el de este todavía no arrancó. */
  delAnterior: EstadoDelShow | null;
}

/** Para las pruebas: cierra la vista abierta. */
let cerrarLaVista: () => void = () => undefined;
export const cerrarJuntos = (): void => cerrarLaVista();

/**
 * Si esta pestaña entró por el nombre del enlace. Se recuerda: recargar con el final de la dirección borrado no cambia cómo se entró. Con el
 * QR se abre otra pestaña, y ahí vale lo que diga el suyo.
 */
function entroPorSuNombre(desde: Donde): boolean {
  const clave = "tinkazo.juntos.por-nombre";
  try {
    if (desde.porNombre) sessionStorage.setItem(clave, desde.id);
    return sessionStorage.getItem(clave) === desde.id;
  } catch {
    return !!desde.porNombre;
  }
}

/** Abre la noche. Devuelve false si el enlace llegó roto o si ya hay una vista abierta. */
export function abrirJuntos(desde: Donde | null, lang: Lang = getLang(), op: Opciones = {}): boolean {
  if (!desde) {
    avisarEnlaceRoto(lang);
    return false;
  }
  if (document.querySelector(".espectador")) return false;
  setLang(lang);
  const estabaCallada = isMuted();
  silenciarPorAhora(true);
  setSoloMirar(true);
  mirarElDeOtro(true);
  setCadenaEnElShow(false);
  document.getElementById("st-skip")?.setAttribute("hidden", "");
  const leer = op.leer ?? leerHoja;
  const azar = op.azar ?? Math.random;
  const comprobado = op.comprobado ?? relojComprobado;
  const bajarElShow = op.show ?? (() => import("../ui/draw"));
  const ahoraMs = (): number => horaDeLaRonda() * 1000;
  /** Una hora de la ronda (ms) en el reloj monótono de este celular. */
  const enMonotono = (h: number): number => performance.now() + h - ahoraMs();
  /** La noche es la del primer enlace, aunque la pizarra se mude: con eso se recuerda quién sos. */
  const noche = desde.id;
  /** Para que quien organiza sepa cuántos entraron: vacía con la bandera apagada. */
  const marca = marcaDe(noche);
  const porNombre = entroPorSuNombre(desde);

  const vestido = op.vestido;
  const capa = vestido?.capa ?? document.createElement("div");
  capa.classList.add("espera", "espectador", "juntos");
  if (!vestido) {
    capa.setAttribute("role", "dialog");
    capa.setAttribute("aria-modal", "true");
    capa.setAttribute("aria-label", t("espVistaEspectador"));
    capa.tabIndex = -1;
    capa.innerHTML =
      `<div class="espera-top"><span class="sticker en-vivo">${esc(t("espVistaEspectador"))}</span>` +
      `<div class="espera-top-acc"><button class="ghost jv-sonido" type="button" data-ico="volumen">${esc(t("jvSonidoSi"))}</button></div></div>` +
      `<p class="jv-red" role="status" hidden>${esc(t("jvSinRed"))}</p>` +
      `<div class="jv-cuerpo"></div>`;
    document.body.appendChild(capa);
    capa.focus({ preventScroll: true });
  }
  let corriendo: Corriendo | null = null;
  const caras = (vestido?.caras ?? crearCaras)(capa.querySelector<HTMLElement>(".jv-cuerpo") as HTMLElement, () => corriendo !== null);
  /** Lo que hacen los botones de lo que salió. Se oyen desde acá: con otra cara pueden llegar a la página un momento después. */
  let alTocar: { otraVez: () => void; compartir: (b: HTMLButtonElement) => void; comprobar: (b: HTMLButtonElement) => void } | null = null;
  caras.el.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("[data-otra-vez], [data-compartir], [data-comprobar]");
    if (b?.hasAttribute("data-otra-vez")) alTocar?.otraVez();
    else if (b?.hasAttribute("data-compartir")) alTocar?.compartir(b);
    else if (b) alTocar?.comprobar(b);
  });
  const avisoDeRed = capa.querySelector<HTMLElement>(".jv-red") as HTMLElement;
  const sonido = capa.querySelector<HTMLButtonElement>(".jv-sonido") as HTMLButtonElement;
  const ponerElSonido = (si: boolean): void => {
    silenciarPorAhora(!si);
    sonido.textContent = t(isMuted() ? "jvSonidoSi" : "jvSonidoNo");
    // Para quien lo dibuja con un parlante: va con lo que quedó, en el mismo toque.
    sonido.toggleAttribute("data-suena", !isMuted());
  };
  sonido.addEventListener("click", () => ponerElSonido(isMuted()));
  /** La noche terminó sin nada que mostrar y se calló lo que sonaba: si sigue, vuelve. */
  let sonaba = false;
  const recuerdo = recordado(noche);
  let yo = recuerdo?.nombre ?? null;
  /** Los nombres propios que este celular ya vio salir en la noche: a quien ganó lo suelen sacar de la lista que sigue. */
  const yaSalieron = new Set(yo !== null && recuerdo?.salio ? [yo] : []);
  /** El sorteo desde cuya comprobación se fue a buscar en la lista: al encontrarse, se le contesta en qué renglón está. */
  let seBuscaPara = "";
  /** Acaba de decir quién es: lo que se le contesta lo pidió ella, también con un sorteo ya sellado. */
  let toco = false;
  const soy = (vestido?.soy ?? cajaDeSoy)(
    noche,
    (n) => {
      yo = n;
      toco = n !== null;
      queueMicrotask(() => (toco = false));
      // El repaso esperaba a que dijera quién es: sale ya.
      if (sorteo?.quiereRepasar !== undefined) queueMicrotask(() => void (!cerrada && !corriendo && seguir()));
      const de = seBuscaPara;
      seBuscaPara = "";
      // Quizás ya había ganado en el sorteo de antes.
      if (!vestido) saberSiGano();
      if (caras.el.dataset.cara !== "salio") return;
      // Puede estar en la lista que se arma y no en la de este sorteo.
      if (vestido) ponerSoy(true);
      // Se buscó con el resultado a la vista: si ya había salido, se entera acá.
      const festejo = festejarLoQueSeVe();
      // Quien salió tiene su festejo a la vista: ahí no se le pone nada encima.
      if (n !== null && !festejo && de !== "" && de === sorteo?.clave) caras.el.querySelector<HTMLElement>("[data-comprobar]")?.click();
    },
    // Sin la lista que se arma acá, no se sabe si falta en ella.
    () => pizarra?.x === "e" && !!lista && lista.h === pizarra.l?.h,
    porNombre,
  );
  let festejarLoQueSeVe: () => boolean = () => false, saberSiGano: () => void = () => undefined;

  let cerrada = false;
  let donde: Donde = desde;
  let mudanzas = 0;
  let pizarra: Pizarra | null = null;
  /** La primera que se leyó: el show que ya decía pudo empezar hace rato. Uno que apareció después, no. */
  let alEntrar: Pizarra | null = null;
  /** El contador de la última pizarra: nunca se vuelve a una anterior. */
  let contador = 0;
  /** Cuándo cambió por última vez (reloj monótono). */
  let cambio = performance.now();
  let fallas = 0;
  /** Cuándo salió la última lectura que se entendió (reloj monótono): lo que trae es de ahí o de un poco después. */
  let leida = Number.NEGATIVE_INFINITY;
  let lista: { h: string; c: string; lista: Lista } | null = null;
  let bajandoLista = "";
  let sorteo: Sorteo | null = null;
  /** Se puede calcular a qué hora empieza algo: el reloj ya se midió, o se esperó lo suficiente. */
  let hayHora = false;
  /** Y la medida salió bien. */
  let relojMedido = false;
  /** La medida terminó, bien o mal. */
  let yaSeMidio = false;
  /** La sala volvió a escribir desde que se la mira: está viva, diga lo que diga la fecha de este aparato. */
  let viva = false;
  let darElReloj: () => void = () => undefined;
  const relojListo = new Promise<void>((r) => (darElReloj = r));
  /** La sala terminó la noche, y cuándo se supo (reloj monótono). */
  let terminada = false;
  /** Ya tuvo su momento para decir quién es antes del primer show: no se la espera entre uno y otro. */
  let tuvoSuMomento = false;
  /** Terminó con una cuenta de tres en marcha: falta poner lo del final. */
  let faltaElFinal = false;
  let terminadaEn = 0;
  /** Cada show que arranca o se corta cambia el turno: lo que llega de uno anterior no hace nada. */
  let turno = 0;

  /** Lo que viste a la gente, desde que una lista trae personajes elegidos (#849), y si ahora hay alguien vestido. */
  let ropero: typeof import("../vestidor/registro") | null = null;
  let vestidos = false;
  /** Va antes de dibujar a nadie: así no se lo ve cambiar de ropa. */
  const vestirALaGente = ({ m, n }: Pick<Lista, "m" | "n">): void => {
    if (!ropero || (!m && !vestidos)) return;
    vestidos = !!m;
    ropero.vestirALaLista(m ? () => porSuNombre(m, n) : null);
  };
  const traerElRopero = async (): Promise<void> => {
    if (ropero) return;
    const baja = import("../vestidor/registro").then((r) => void (ropero = r)).catch(() => undefined);
    await Promise.race([baja, new Promise((r) => window.setTimeout(r, VESTIR_MS))]);
  };

  /* ---------------------------------------------------------------- lo que se ve */

  const juegoDeAhora = (): string => (pizarra ? juegoQueSeJuega(pizarra.g, pizarra.q, pizarra.w) : app.game);
  const linea = (clave: string): void => caras.linea("linea", t(clave), juegoDeAhora());
  /** Falta un momento para tener qué mostrar. En la cara de siempre, cambiarla le sacaría el campo a quien está escribiendo su nombre. */
  const entrando = (): void => {
    if (vestido || !soy.escribiendo()) linea("jvAbriendo");
  };
  /** Los nombres como los ve la sala, uno por persona. */
  const nombresALaVista = (l: Lista): string[] => {
    const n = paraMostrar(l.n);
    return seCuentaPorPersona(l.n, modesVisible()) ? n.map(nombreDePersona) : n;
  };
  /** Con un premio por lugar, el texto sellado los trae todos con su rótulo: en la espera van los tres primeros que salen y cuántos más hay. */
  const loQueSeSortea = (p: Pizarra): string | null => (p.z ? premiosEnLaEspera(p.z, T[getLang()].losPremios) : null);
  /** El sorteo cuyo resultado se está mirando. */
  let mirando: Sorteo | null = null;
  /**
   * En qué lista se busca la gente. Mirando un resultado, en la de ese sorteo, aunque la sala ya arme la que sigue: así se entera de si
   * ganó, y quien ganó no pierde lo suyo cuando lo sacan. Quien no está en ella, en la que se arma.
   */
  const dondeBuscar = (): { es: Lista | null; otra: Lista | null } => {
    const nueva = lista?.lista ?? null;
    if (!mirando) return { es: nueva, otra: null };
    const esta = (l: Lista): boolean => yo !== null && nombresALaVista(l).includes(yo), otra = lista && lista.h !== mirando.huella ? nueva : null;
    return otra && !esta(mirando.lista) && esta(otra) ? { es: otra, otra: null } : { es: mirando.lista, otra };
  };
  const conNombres = (l: Lista): string[] => (l.n.every((x) => !esLineaDePersona(x) || l.e?.some(([c]) => c === x)) ? nombresALaVista(l) : []);
  /** ¿Sos vos?, en su lugar. Con una lista de cuentas sin nombre no hay a quién buscar. */
  const ponerSoy = (si: boolean): void => {
    const lugar = caras.lugarDeSoy();
    if (!lugar) return;
    const estan = lista ? nombresDeSiempre(conNombres(lista.lista)) : nombresDeSiempre([]);
    if (vestido) {
      // Los nombres van siempre, se pregunte o no: con ellos se lee cada quien, y se distingue que la lista no llegó de que esta persona no
      // está en ella. Vacía es una lista de cuentas sin nombre.
      const { es, otra } = dondeBuscar();
      vestido.ponerSoy(si, es && conNombres(es), otra ? conNombres(otra) : []);
      return;
    }
    if (!si || !estan.length) {
      soy.el.remove();
      return;
    }
    if (soy.el.parentElement !== lugar) lugar.replaceChildren(soy.el);
    soy.poner(estan, !lista);
  };
  /**
   * Con la cara de siempre se busca en la lista que se arma y también entre quienes ya ganaron, en el resultado a la vista o en el de antes:
   * a quien ganó lo sacan de la que sigue, y no se le puede decir que no está. A quien ya se encontró entre ellos no se lo saluda como a uno
   * que va: lo suyo está arriba.
   */
  const nombresDeSiempre = (estan: readonly string[]): string[] => {
    const s = mirando, r = s?.resultado, ganaron = (elDeAntes()?.g ?? []).map(([, n]) => nombreDePersona(n)).filter((n) => n !== yo);
    if (s && r && !s.orden && lista?.h !== s.huella) {
      const suya = nombresALaVista(s.lista), lugares = mostrados(s).flat();
      ganaron.push(...lugares.flatMap((k) => suya[r.winners[k] ?? -1] ?? []));
    }
    return [...new Set([...estan, ...ganaron])];
  };

  /** Los sorteos en los que lo sellado no era lo que decía la pizarra: de esos no se dice nada. */
  const noCoinciden = new Set<string>();
  /** El último que mostró la sala, si no es uno que ya se sabe acá. */
  const elDeAntes = (): Salio | null => {
    const d = pizarra?.t;
    // Sin el número de ese sorteo acá no se puede decir quién ganó, y la sala lo dice.
    return d && (cualEs(d) !== sorteo?.clave || !sorteo.resultado) && quedoGuardado(d) ? d : null;
  };

  /** Lo que se vio guardado de cada sorteo, y quiénes ganaron, si ya se sabe. Que sea el que se sigue acá se compara aparte (`Sorteo.visto`). */
  const guardados = new Map<string, { sello: Sello; ganadores: readonly number[] | null }>();
  /** Por los que se está preguntando, con lo que hace salir ya a la pregunta que esperaba su turno. */
  const buscando = new Map<string, () => void>();
  /** Aquellos por los que se preguntó y la red no contesta. */
  const mudos = new Set<string>();
  /** Pregunta por un sorteo hasta saber si está guardado, mientras haga falta. `tras`: cuánto espera antes de empezar. */
  const buscar = (d: NonNullable<Pizarra["d"]>, sirve: (r: Registro) => boolean, tras = 0): void => {
    const clave = cualEs(d), contrato = contratoOficial(d.net, d.k), ya = buscando.get(clave);
    if (ya || !contrato || cerrada) return tras ? undefined : ya?.();
    let empezar: () => void = () => undefined;
    const turno = new Promise<void>((r) => (empezar = r));
    buscando.set(clave, empezar);
    if (tras) window.setTimeout(empezar, tras);
    else empezar();
    const sigue = (): boolean => !cerrada && (sorteo?.clave === clave || (!!pizarra?.t && cualEs(pizarra.t) === clave));
    void turno
      .then(() => buscarGuardado(contrato, d.i, sirve, { leer: op.cadena, azar, sigue, alNoContestar: () => (mudos.add(clave), decidir()) }))
      .then(
        (r) => {
          const suyo = sorteo?.clave === clave ? sorteo.resultado : null;
          if (r?.sello) guardados.set(clave, { sello: r.sello, ganadores: r.resultado?.winners ?? suyo?.winners ?? null });
          if (!cerrada && sorteo?.clave === clave) compararEste(sorteo);
        },
        (e: unknown) => {
          if (!(e instanceof NoCoincide || e instanceof EsAmigoSecreto)) return;
          noCoinciden.add(clave);
          if (!cerrada && sorteo?.clave === clave) noEsEste(sorteo, e instanceof NoEsta);
        },
      )
      .finally(() => {
        buscando.delete(clave);
        mudos.delete(clave);
        if (cerrada) return;
        if (!terminada) decidir();
        else if (sorteo?.clave === clave && !corriendo && !seCuenta()) alFinalDeLaNoche();
      });
  };
  /** El sorteo de antes que dice la pizarra está guardado, y es ese. Si no se sabe todavía, se pregunta. */
  const quedoGuardado = (d: Salio): boolean => {
    const clave = cualEs(d), g = guardados.get(clave);
    if (noCoinciden.has(clave)) return false;
    if (g?.ganadores) {
      try {
        revisarElDeAntes(g.sello, g.ganadores, d);
        return true;
      } catch {
        noCoinciden.add(clave);
        return false;
      }
    }
    buscar(d, ({ sello, resultado }) => {
      if (sello) revisarElDeAntes(sello, resultado?.winners ?? null, d);
      return !!sello && !!resultado;
    });
    return false;
  };
  /** Lo que se sigue acá, para compararlo con lo sellado. */
  const loDeEste = (s: Sorteo): SorteoDelEnlace | null => {
    const contrato = contratoOficial(s.datos.net, s.datos.k);
    return contrato && { contrato, id: s.datos.i, listHash: s.huella, count: s.lista.n.length, numWinners: s.datos.w, round: s.round, ...(s.datos.z ? { premio: s.datos.z } : {}) };
  };
  /** Lo que se sigue no es lo guardado. `noEsta`: la red dice que no está, y el show que ya corre termina igual. */
  const noEsEste = (s: Sorteo, noEsta = false): void => {
    s.noCoincide = true;
    if (sorteo === s && !(noEsta && corriendo)) cortarElShow();
  };
  /** Lo que se vio guardado con ese número es lo que se sigue acá. Quien preguntó pudo ser el sorteo de antes, que no mira la lista. */
  const compararEste = (s: Sorteo): void => {
    const g = guardados.get(s.clave), suyo = loDeEste(s);
    if (!g || !suyo || s.visto || s.noCoincide) return;
    try {
      revisarSello(g.sello, suyo);
      s.visto = true;
    } catch {
      noCoinciden.add(s.clave);
      noEsEste(s);
    }
  };
  /** Pregunta por el sorteo que se sigue. */
  const buscarEste = (s: Sorteo, tras = 0): void => {
    compararEste(s);
    const suyo = loDeEste(s);
    if (!suyo || s.visto || s.noCoincide) return;
    buscar({ r: s.round, net: s.datos.net, k: s.datos.k, i: s.datos.i }, ({ sello }) => {
      if (sello) revisarSello(sello, suyo);
      return !!sello;
    }, tras);
  };
  /** La lista ya estaba acá cuando nació el número. */
  const estabaAntes = (s: Sorteo): boolean => s.desde < enMonotono(roundTime(s.round) * 1000);
  /** Mientras no se sabe si está guardado, de él no se muestra nada. */
  const esperarLaCadena = (s: Sorteo): void => {
    buscarEste(s);
    if (mudos.has(s.clave)) linea("espSinConfirmar");
    else entrando();
  };
  /** La pizarra dice que quien mira ganó en el sorteo de antes, y la red no contesta si es cierto: se lo manda a mirar la sala. */
  const faltaSaberLoSuyo = (): boolean => {
    const d = pizarra?.t;
    return !!d && yo !== null && mudos.has(cualEs(d)) && d.g.some(([k, n]) => nombreDePersona(n) === nombreDePersona(yo as string) && !loQueVi(d).has(k));
  };
  /** Los lugares de ese sorteo que acá no se vieron ganar. */
  const sinVerDe = (d: Salio): number[] => {
    const vi = loQueVi(d);
    return d.g.map(([k]) => k).filter((k) => !vi.has(k));
  };
  /** Lo que se le dijo a quien mira del sorteo de antes: cambia si cambia, y vibra una vez. */
  let dichoDeAntes = "", yaSeLeConto = "", avisado = "";
  /** Quien mira ya había elegido su nombre cuando nació el número de esa ronda. */
  const eligioAntes = (ronda: number): boolean => {
    const eligio = cuandoEligio(noche);
    return eligio !== null && eligio + ahoraMs() - Date.now() < roundTime(ronda) * 1000;
  };
  /** Con la cara de siempre, lo que ganó quien mira en el sorteo de antes va arriba de lo que haya. */
  const decirLoDeAntes = (): void => {
    if (vestido) return;
    const d = elDeAntes();
    if (!d || yo === null) return caras.mio(null);
    const mio = nombreDePersona(yo), iguales = dudaDe([...d.g.map(([, n]) => n), ...(d.n ?? [])], mio), suyos = d.g.filter(([, n]) => nombreDePersona(n) === mio);
    // Quien eligió el otro número de un nombre repetido puede ser quien ganó: también tiene que preguntar.
    const van = suyos.length || !iguales ? suyos : d.g.filter(([, n]) => sinNumero(nombreDePersona(n)) === sinNumero(mio));
    if (!van.length) return caras.mio(null);
    // Lo eligió después de que saliera, y ese nombre está en la lista de ahora: puede ser de otra persona.
    const duda = iguales || (!eligioAntes(d.r) && !!lista && conNombres(lista.lista).includes(yo) ? 1 : 0);
    const lugares = van.map(([k]) => k), premio = loQueSeLleva(d.z ?? "", lugares), dicho = `${cualEs(d)} ${yo} ${premio} ${duda}`, anotado = recordado(noche), sabia = anotado?.salio && anotado.ronda === d.r ? (anotado.lugares ?? lugares) : [], sinVer = sinVerDe(d).filter((k) => !sabia.includes(k));
    // No lo vio salir, y todavía no lo sabe: es su momento, 3, 2, 1. Con el que sigue ya sellado le queda a mano, y lo abre cuando quiere (#955).
    if (dicho !== dichoDeAntes && dicho !== yaSeLeConto && van.some(([k]) => sinVer.includes(k))) {
      const contar = (): void => {
        if (seCuenta() || corriendo || cerrada) return;
        void tresDosUno(capa).then((entera) => {
          if (!entera || cerrada) return;
          yaSeLeConto = dicho;
          papelPicado(d.r, LCOLORS.map((c) => `var(${c})`));
          decirLoDeAntes();
        });
      };
      if (toco || terminada || pizarra?.x === "e" || (pizarra?.x === "m" && (pizarra.m ?? 0) >= (pizarra.o === 1 ? pizarra.w : 1))) {
        caras.mio(null);
        return contar();
      }
      if (avisado !== dicho) vibrar("cartel");
      avisado = dicho;
      return caras.mio({ titulo: deSinVer("algo"), premio: "", linea: "", de: dicho, abrir: contar });
    }
    if (dicho !== dichoDeAntes && suyos.length) {
      dichoDeAntes = dicho;
      yaSalieron.add(yo);
      if (!corriendo && !(anotado?.salio && anotado.premio === premio)) vibrar("cartel");
      anotarQueSalio(noche, yo, premio, duda, d.r, { lugares, sellado: d.z ?? "" });
    }
    caras.mio({ titulo: t("jvSalisteAntes"), premio, linea: queHacer(duda, "jvSalisteB") });
  };
  saberSiGano = () => void (pizarra && caras.el.dataset.cara !== "salio" && decidir());
  // Quien entró por el nombre del enlace no ve pasar los de la lista mientras espera: una dirección fácil la adivina cualquiera. Escribe el
  // suyo. Con el resultado a la vista tiene lo mismo que los demás: comprobar un sorteo no se le niega a nadie, y la lista es la prueba.
  const cintasDeAhora = (): { h: string; n: readonly string[] } | null => (lista && !porNombre ? { h: lista.h, n: lista.lista.n } : null);

  /** La lista de ahora ya se puede mirar: la sala la cuenta, y la que hay acá no es la de un sorteo que ya pasó. */
  const hayDondeBuscarse = (p: Pizarra): boolean => !!p.l && (!lista || lista.h === p.l.h || lista.h !== sorteo?.huella);
  const verLaEspera = (p: Pizarra, cortada: boolean): void => {
    mirando = null;
    const hay = hayDondeBuscarse(p), ganaron = !!elDeAntes()?.g.length && (hay || !lista);
    caras.espera({ cortada, sinLista: !hay, seSortea: loQueSeSortea(p), orden: isTurnOrder(p.q, p.w, p.z ?? ""), personas: p.q, nombres: cintasDeAhora() });
    // Con un sorteo a medias no se pregunta nada nuevo: queda el saludo de quien ya se encontró, y con la cara del mundo, a mano, Buscarme.
    if (cortada && lista) soy.poner(nombresALaVista(lista.lista));
    soy.soloSaludo(cortada);
    // Buscarse en la de antes le diría que está, o que no, en un sorteo que ya pasó. A quien está escribiendo no se le borra nada.
    ponerSoy(soy.encontrado() || ((!cortada || !!vestido) && (hay || ganaron || soy.escribiendo())));
    decirLoDeAntes();
  };
  const verLaCuenta = (p: Pizarra, s: Sorteo): void => {
    mirando = null;
    // Quien ya se encontró ve su saludo. Quien no, tiene la pregunta a mano desde que empieza la espera: el que escanea con la lista ya
    // cerrada también puede ganar, y su celular se lo tiene que decir.
    const foco = document.activeElement;
    const campo = foco instanceof HTMLInputElement && soy.el.contains(foco) ? foco : null;
    // Sin medir el reloj no se sabe cuánto falta: un celular corrido minutos diría Ya casi, o nada, por un buen rato.
    const falta = relojMedido ? Math.max(0, Math.ceil(roundTime(s.round) - ahoraMs() / 1000)) : null;
    // Antes de dibujar: a quien no está en esta lista no se le dice que va.
    if (lista) soy.poner(vestido ? nombresALaVista(lista.lista) : nombresDeSiempre(conNombres(lista.lista)));
    // La cara del mundo elige qué mostrar según haya o no a quién buscar.
    if (vestido) ponerSoy(true);
    caras.cuenta({
      clave: s.clave,
      seSortea: loQueSeSortea(p),
      orden: s.orden,
      falta,
      ronda: s.round,
      juego: juegoDeAhora(),
      loLanzaAMano: p.u !== 1,
      suPremio: suPremio(),
      nombres: porNombre ? null : { h: s.huella, n: s.lista.n },
    });
    soy.soloSaludo(soy.encontrado());
    if (!vestido) ponerSoy(true);
    decirLoDeAntes();
    // Al cambiar de cara la caja se movió: el teclado sigue abierto donde estaba.
    if (campo?.isConnected && document.activeElement !== campo) campo.focus({ preventScroll: true });
  };

  /** Lo que ganó en el resultado que se mira ya se sorteó de nuevo, aunque la sala vaya por otro (`Pizarra.f`). */
  const meQuitaron = (k?: number, s = mirando): boolean => yo !== null && !!s && !!pizarra?.f?.length && pizarra.f.includes(marcaDeQuitado(s.round, yo, k));
  /** De ese resultado, los premios que se le quitaron a quien mira y conserva otro, porque ya se le pagó. */
  const losQueMeQuitaron = (s = mirando): number[] => {
    if (yo === null || !s || !pizarra?.f?.length) return [];
    const nombres = nombresALaVista(s.lista);
    return (s.resultado?.winners ?? []).flatMap((i, k) => (nombres[i] === yo && meQuitaron(k, s) ? [k] : []));
  };
  /** La sala marcó que quien mira no está: puede estar ahí, y todavía llega. O ya le quitó ese premio. */
  const meMarcaron = (): boolean => meQuitaron() || losQueMeQuitaron().length > 0 || (yo !== null && (pizarra?.r ?? []).includes(yo));
  /** Este sorteo reemplaza a quien mira, que ya no está en la lista. Vacío si no. `yaSalio`: su premio ya es de otra persona. */
  const suPremio = (yaSalio = false): string => (meQuitaron() || (yo !== null && (pizarra?.v ?? []).includes(yo) && !(lista && nombresALaVista(lista.lista).includes(yo))) ? t(yaSalio ? "jvTuPremioYa" : "jvTuPremio") : "");
  /** Quienes ganaron y no estaban, según la sala, y que su premio se sortea de nuevo. Vacío si están todos. A quien mira se le habla de vos. */
  const quienFalto = (faltanPremios: boolean): string => {
    const van = meQuitaron() ? [] : losQueMeQuitaron(), cuales = van.length ? loQueSeLleva(mirando?.datos.z ?? "", van) : "";
    // Le queda otro: se dice cuál se le fue.
    if (cuales) return t("jvEsteYa").replace("{premio}", () => cuales);
    const r = pizarra?.r ?? [], ultimo = r[r.length - 1];
    const suyo = suPremio(!faltanPremios);
    if (ultimo === undefined || suyo) return suyo;
    if (meMarcaron()) return t("jvNoEstas");
    const quien = r.length > 1 ? `${r.slice(0, -1).join(", ")} ${t("jvY")} ${ultimo}` : ultimo;
    return t(`${faltanPremios ? "jvNoEsta" : "jvNoEstaba"}${r.length > 1 ? "n" : ""}`).replace("{quien}", () => quien);
  };
  /** Los shows de este sorteo que la sala ya mostró, cada uno con sus lugares, en el orden en que los mostró. */
  const mostrados = (s: Sorteo): number[][] => (s.vistos < 1 ? [] : showsVistos(s.datos.w, s.deAUno ? s.vistos : undefined, s.datos.z ?? "", s.juntosDesde ?? undefined));
  /** Los que acá no se vieron. De quién ganó en ellos no se dice nada. */
  const porVer = (s: Sorteo): number[][] => mostrados(s).filter((show) => !show.every((k) => s.vi.has(k)));
  /** Lo que se está mirando se puede mandar recién con el sorteo visto en la cadena (juntos.css). */
  const ponerSiSeManda = (): void => void capa.toggleAttribute("data-sin-saber", !!mirando && !mirando.visto);
  /** Lo que salió: lo que la sala ya mostró de este sorteo y acá se vio, y qué sigue. */
  const verLoQueSalio = (s: Sorteo): void => {
    const r = s.resultado;
    if (!r) return;
    mirando = s;
    const total = s.deAUno ? s.datos.w : 1;
    const vistos = Math.min(s.vistos, total);
    const faltan = total - vistos;
    const cerrados = porVer(s).flat().sort((a, b) => a - b), lugares = mostrados(s).flat().filter((k) => !cerrados.includes(k)).sort((a, b) => a - b);
    if (s.deAUno && app.drawn) app.drawn.revelados = vistos;
    // Quién no estaba es quien ganó: con algún lugar sin ver, solo se le dice lo suyo a quien mira.
    const falto = terminada || (cerrados.length && !meMarcaron()) ? "" : quienFalto(faltan > 0);
    // El reemplazo empieza solo recién cuando quien organiza lo pide. Con el resultado todavía a la vista de la sala, no se promete.
    const loPidieron = !!pizarra?.r && pizarra.x !== "m";
    const nombres = nombresDeGanadores(s.datos, r.winners), enElJuego = paraMostrar(s.datos.n);
    const premioDe = (k: number): string => (s.orden ? "" : (premioDeLugarEn(s.datos.z ?? "", k + 1) ?? ""));
    ponerSiSeManda();
    const nueva = caras.salio({
      clave: `${s.clave}:${vistos}${cerrados.length ? `:${cerrados.join()}` : ""}`,
      cerrados: cerrados.map((k) => ({ lugar: k, premio: premioDe(k) })),
      quienes: lugares.map((k) => ({ nombre: nombres[k] ?? "", quien: enElJuego[r.winners[k] ?? -1], premio: premioDe(k) })),
      // Si la sala se recargó a mitad de los premios, los que faltan ya no salen acá.
      sigue: terminada ? t("jvTermino") : faltan <= 0 ? (falto && meMarcaron() ? "" : t(loPidieron ? "jvEmpieza" : "jvOtro")) : pizarra?.x === "c" ? t("espFinFaltanSala") : faltan === 1 ? t("jvFaltaUno") : t("jvFaltan").replace("{n}", String(faltan)),
      terminado: faltan <= 0,
      falto,
    });
    // Quien no se buscó antes se puede buscar acá, también entre un premio y otro: si ya había salido, se entera en ese momento.
    soy.soloSaludo(false);
    if (vestido) ponerSoy(!terminada);
    else {
      if (lista) soy.poner(nombresDeSiempre(nombresALaVista(lista.lista)));
      // A quien ya se encontró no se le repite el saludo. Si se encuentra acá, le contesta en el mismo lugar.
      // La sala ya va por el que sigue y su lista no llegó: no se ofrece buscarse en la que pasó.
      const paso = !!pizarra && (pizarra.x === "e" || pizarra.x === "c") && !hayDondeBuscarse(pizarra);
      ponerSoy(!terminada && (soy.el.isConnected || !soy.encontrado()) && (!paso || soy.encontrado() || soy.escribiendo()));
    }
    // Lo marcaron, o ya no, con su festejo a la vista: deja de mandarlo a buscar su premio, o lo vuelve a mandar.
    // Y con la cara de siempre, lo que haya ganado en el de antes se dice también con este a la vista.
    if (!nueva && (!vestido || (s.marcado ?? false) !== meMarcaron())) festejarLoQueSeVe();
    s.marcado = meMarcaron();
    if (!nueva) return;
    festejarLoQueSeVe = () => festejar(s, lugares);
    festejarLoQueSeVe();
    if (cerrados.length) {
      const nada = (): void => undefined;
      alTocar = { otraVez: () => void (sorteo === s && !corriendo && !cerrada && repasar(s)), compartir: nada, comprobar: nada };
      return;
    }
    if (faltan > 0) return;
    // El comprobante se arma ya: el toque abre la pestaña sin esperar nada, que es cuando el navegador la deja abrir.
    let comprobante = "";
    if (app.drawn) void enlaceDelComprobante(s.datos, app.drawn).then((e) => (comprobante = e));
    /** Lo que baja con el toque puede llegar cuando ya sale otro sorteo: ahí no se abre encima. */
    const sigueAca = (): boolean => !cerrada && sorteo === s && !corriendo;
    alTocar = {
      otraVez() {
        void bajarElShow().then((m) => {
          if (!sigueAca()) return;
          setSoloMirar(false);
          // Con la página recargada acá no corrió ningún show que lo dijera: a quien pidió menos movimiento le toca la versión tranquila.
          setMiraEnSuCelular(true);
          document.getElementById("st-skip")?.removeAttribute("hidden");
          m.verDeNuevo();
        });
      },
      compartir(b) {
        if (!app.drawn || !s.visto) return;
        const aviso = caras.el.querySelector<HTMLElement>(".espectador-aviso");
        if (aviso) aviso.textContent = "";
        const ventana = (): Promise<typeof import("../ui/compartir")> => conSusEstilos(import("../ui/compartir")).then((m) => (sigueAca() ? m : new Promise<never>(() => undefined)));
        compartirElSorteo(s.datos, app.drawn, ventana, b).catch(() => {
          if (aviso?.isConnected) aviso.textContent = t("espCompartirFallo");
        });
      },
      comprobar(boton) {
        const aviso = caras.el.querySelector<HTMLElement>(".espectador-aviso");
        if (aviso) aviso.textContent = "";
        boton.parentElement?.querySelector("[data-detalles]")?.remove();
        void abrirLaComprobacion(boton, paraComprobar(s, r, comprobante), op.comprobar).then((abrio) => {
          if (abrio || !aviso?.isConnected) return;
          aviso.textContent = t("jvComprobarFallo");
          if (!comprobante.includes("#")) return;
          // Hay navegadores que no vuelven a pedir lo que falló hasta recargar: el comprobante entero queda a mano.
          const otro = document.createElement("button");
          otro.type = "button";
          otro.className = boton.className;
          otro.dataset.detalles = "";
          // Con el zoom al 200 % en un celular de los botones queda solo el dibujo.
          otro.dataset.ico = "registro";
          otro.textContent = t("jvDetalles");
          otro.addEventListener("click", () => window.open(comprobante, "_blank", "noopener"));
          boton.after(otro);
        });
      },
    };
  };

  /** Lo que se coteja al tocar Comprobar yo: la lista y quiénes salieron acá, contra lo que quedó grabado. Con el nombre que eligió, su lugar. */
  const paraComprobar = (s: Sorteo, r: Numero, comprobante: string): ParaComprobar => {
    const lineas = s.lista.n;
    const nombres = nombresALaVista(s.lista);
    const suyas = yo === null ? [] : lineas.filter((_, i) => nombres[i] === yo);
    // Quien ya salió en otro sorteo de la noche y no está en esta lista no tiene nada que reclamar.
    // También si lo descubrió al buscarse más tarde, con ese resultado ya fuera de la vista: queda anotado en este celular.
    const anotado = recordado(noche), yaSalio = yo !== null && suyas.length === 0 && (yaSalieron.has(yo) || (anotado?.nombre === yo && anotado.salio === true));
    // El nombre de una lista anterior que en esta ya no está: se dice, no se calla.
    const persona = yo === null || yaSalio ? null : (suyas[0] ?? yo);
    return {
      idioma: getLang(),
      quien: yaSalio ? "ya-salio" : persona !== null ? "nombre" : lineas.every((l) => esLineaDePersona(l) && !s.lista.e?.some(([c]) => c === l)) ? "anonima" : "sin-decir",
      // Si el comprobante no se pudo armar, esa dirección lleva al número crudo, que no le dice nada a nadie.
      detalles: comprobante.includes("#") ? comprobante : null,
      consulta: () => ({
        red: s.datos.net,
        contrato: s.datos.k,
        sorteo: s.datos.i,
        ronda: s.round,
        lista: lineas,
        ganadoras: r.winners.map((i) => lineas[i] ?? ""),
        persona,
        suyas,
      }),
      buscarme: () => (!terminada && soy.el.isConnected && !soy.el.hidden ? () => {
        seBuscaPara = s.clave;
        soy.buscar();
      } : null),
      figura: async () => (yo === null ? null : (await import("./figura")).figuraDe(yo, paraMostrar(lineas))),
    };
  };

  /** Si salió el nombre que eligió este celular, lo festeja: una vez por premio. Devuelve si salió. */
  const festejar = (s: Sorteo, lugares: readonly number[]): boolean => {
    const nombres = nombresALaVista(s.lista);
    const mios = yo === null ? [] : lugares.filter((k) => nombres[s.resultado?.winners[k] ?? -1] === yo);
    if (yo === null || !mios.length) {
      decirLoDeAntes();
      return false;
    }
    if (s.orden) {
      caras.mio({ titulo: t("jvTurno").replace("{n}", String((mios[0] ?? 0) + 1)), premio: "", linea: "" });
      return false;
    }
    // De lo que ganó, lo que sigue siendo suyo. Si ya no le queda nada se nombra igual, y la línea de abajo dice qué pasó.
    const quedan = meQuitaron() ? [] : mios.filter((k) => !meQuitaron(k)), sellado = s.datos.z ?? "", premio = loQueSeLleva(sellado, quedan.length ? quedan : mios);
    yaSalieron.add(yo);
    const duda = dudaDe(nombres, yo);
    if (quedan.length) anotarQueSalio(noche, yo, premio, duda, s.round, { lugares: quedan, sellado });
    caras.mio({ titulo: t("jvSaliste"), premio, linea: !quedan.length || (pizarra?.r ?? []).includes(yo) ? "" : queHacer(duda, "jvSalisteB") });
    if (vestido || mios.length <= s.festejado) return true;
    s.festejado = mios.length;
    vibrar("cartel");
    papelPicado(s.round + mios.length, LCOLORS.map((c) => `var(${c})`));
    return true;
  };

  /** La línea que tapa el estadio mientras se pone al día. `renglon`: va arriba, sin tapar el juego. */
  let telon: HTMLElement | null = null;
  const tapar = (clave: string, renglon = false): void => {
    // Lo mismo no se vuelve a escribir: el lector de pantalla lo leería otra vez.
    if (telon?.dataset.dice === clave) return;
    if (!telon) {
      telon = document.createElement("div");
      telon.className = "cortina espectador-telon";
      document.body.appendChild(telon);
    }
    telon.dataset.dice = clave;
    telon.classList.toggle("renglon", renglon);
    telon.innerHTML = `<p class="cortina-t" role="status">${esc(t(clave))}</p>${puntosDeEspera(juegoDeAhora())}`;
  };
  const destapar = (): void => {
    telon?.remove();
    telon = null;
  };
  /** Cómo va el show `c`. Null si todavía no arrancó: lo que hay es lo que dejó el anterior. */
  const estadoDe = (c: Corriendo): EstadoDelShow | null => {
    const e = estadoDelShow();
    return e !== c.delAnterior ? e : null;
  };
  /** El show que corre acá ya pasó en la sala: se repasa, o el celular quedó atrás y lo termina a su propio tiempo. */
  const yaPasoAlla = (): boolean => !!corriendo && !!sorteo && (corriendo.repaso === true || mostradosPorLaSala(sorteo) >= corriendo.n);
  /** Todo lo que ganó quien mira en ese sorteo ya se sortea de nuevo, o alguno de los lugares por los que se pregunta. */
  const seLoQuitaron = (s: Sorteo, lugares: (k: number) => boolean): boolean => !terminada && (meQuitaron(undefined, s) || losQueMeQuitaron(s).some(lugares));
  /** La sala dice que quien mira no está. Lo que ganó y acá no vio, con lo que sale en `c`. */
  const loMarcaron = (): boolean => !terminada && yo !== null && !!pizarra?.r?.includes(yo);
  const leFaltaVerLoSuyo = (s: Sorteo, c?: Corriendo): boolean => ganoAlgoEn(s, [...(c?.lugares ?? []), ...porVer(s).flat()].filter((k) => !s.vi.has(k)));
  /**
   * La sala ya mostró este show y dice que quien mira, que ganó algo, no está, o ya lo sortea de nuevo: si espera el final puede perder su premio. Decírselo encima del
   * juego sería contarle que ganó. El juego corre hasta poco antes de quién gana, eso se ve entero, y ahí se entera de las dos cosas. A quien
   * va a la hora de la sala ya lo alcanza `noQuedarseAtras`.
   */
  const apurarSiLoMarcaron = (): void => {
    const c = corriendo, s = sorteo, e = c && estadoDe(c);
    if (!c || !s || !e || c.apurado || e.coronado || e.oculto || !(c.repaso || e.sigueSolo) || e.inicio === undefined || e.faltaParaVerse === undefined) return;
    if (!yaPasoAlla() || !leFaltaVerLoSuyo(s, c) || !(loMarcaron() || seLoQuitaron(s, (k) => !s.vi.has(k)))) return;
    c.apurado = c.adelantado = true;
    const corre = (e.faltaParaVerse - e.atraso) * 1000 - ANTES_DEL_GOLPE_MS;
    if (corre > 1_000) ponerElHorario(e.inicio - corre);
  };
  /** Con quién ganó ya a la vista. Con la cara del mundo lo dice el pie, en el golpe (`mundo/cara.ts`). */
  const decirSiLoMarcaron = (s: Sorteo, lugares: readonly number[]): void => {
    if (vestido || leFaltaVerLoSuyo(s)) return;
    if (ganoAlgoEn(s, lugares) && seLoQuitaron(s, (k) => lugares.includes(k))) tapar(comoSeLoQuitaron(pizarra, s.round), true);
    else if (loMarcaron()) tapar("jvNoEstas", true);
  };
  // El estadio va debajo de esta capa: mientras está arriba, la capa se corre.
  const estadio = document.getElementById("stadium");
  const correr = (): void => {
    const antes = capa.classList.contains("detras");
    if (capa.classList.toggle("detras", estadio?.style.display === "block") && !antes) vestido?.alVerseElJuego();
  };
  const obs = estadio ? new MutationObserver(correr) : null;
  if (estadio) obs?.observe(estadio, { attributes: true, attributeFilter: ["style"] });

  /* ---------------------------------------------------------------- el sorteo */

  /** El show que se cortó termina de cerrarse. El que sigue espera: dos estadios a la vez se quitarían la hora. */
  let cerrandose: Promise<unknown> = Promise.resolve();
  /** Corta el show que corre, que no llegó a mostrar a nadie: si la sala lo vuelve a anunciar, vuelve a salir. */
  const cortarElShow = (): void => {
    turno++;
    cortarLaCuenta();
    const c = corriendo;
    corriendo = null;
    if (sorteo) sorteo.repasando = false;
    if (c && sorteo && !c.repaso) sorteo.jugado = Math.min(sorteo.jugado, c.n - 1);
    if (c?.show) cerrandose = Promise.resolve(c.show.cancelar());
    setShowJunto(null);
    destapar();
    correr();
  };

  /** El número de un sorteo: el que trae este celular o el que viene en la pizarra, el primero que llegue con su firma bien. */
  const pedirElNumero = (round: number, sigue: () => boolean, deLaPizarra: Promise<string>): Promise<Beacon> => {
    const propio = async (): Promise<Beacon> => {
      // Con el reloj corrido y sin medir, lo pediría minutos antes o después de que nazca.
      await relojListo;
      // Repartidos en un segundo: cien celulares del mismo wifi no lo piden en el mismo instante.
      const falta = roundTime(round) * 1000 + 200 + azar() * 1_000 - ahoraMs();
      if (falta > 0) await new Promise((r) => window.setTimeout(r, falta));
      for (;;) {
        try {
          return await (op.traer ?? ((r: number) => traerBeacon(r, () => undefined)))(round);
        } catch (e) {
          if (!sigue()) throw e;
          await new Promise((r) => window.setTimeout(r, 2_000 + azar() * 1_000));
        }
      }
    };
    const deLaSala = deLaPizarra.then(async (firma): Promise<Beacon> => {
      const bien = await verifyRoundAsync(round, firma).catch(() => false);
      // Si no da, queda el propio.
      if (!bien) return new Promise<never>(() => undefined);
      return { round, randomness: bytesToHex(randomnessOf(firma)), signature: firma };
    });
    return Promise.race([propio(), deLaSala]);
  };

  /** Un sorteo que este celular todavía no tenía: pide su número, y mira que esté guardado y sea ese. */
  const empezarSorteo = (p: Pizarra, l: { h: string; lista: Lista }): Sorteo => {
    // Quien estaba viendo de nuevo el anterior pasa a este.
    if (!corriendo && estadio?.style.display === "block") skipGame();
    cortarElShow();
    // Otro sorteo: la comprobación del anterior no queda encima de lo que sigue, aunque acá no llegue a correr su show.
    cerrarLaComprobacion();
    const d = p.d as NonNullable<Pizarra["d"]>;
    const orden = isTurnOrder(l.lista.n.length, p.w, p.z ?? "");
    let llego: (firma: string) => void = () => undefined;
    const deLaPizarra = new Promise<string>((r) => (llego = r));
    const s: Sorteo = {
      clave: cualEs(d),
      round: d.r,
      desde: performance.now(),
      lista: l.lista,
      huella: l.h,
      datos: { r: d.r, g: p.g, p: p.p, w: p.w, n: l.lista.n, net: d.net, k: d.k, i: d.i, h: 1, ...(p.z ? { z: p.z } : {}), ...(l.lista.e ? { e: l.lista.e, q: l.lista.q ?? 0 } : {}) },
      orden,
      deAUno: p.o === 1 && p.w > 1 && !orden,
      numero: pedirElNumero(d.r, () => !cerrada && sorteo === s, deLaPizarra).then((beacon) => {
        s.resultado = { beacon, winners: select(hexToBytes(beacon.randomness), hexToBytes(s.huella), s.lista.n.length, s.datos.w) };
        const g = guardados.get(s.clave);
        if (g && s.visto) g.ganadores ??= s.resultado.winners;
        return s.resultado;
      }),
      resultado: null,
      llego,
      salaEmpezo: false,
      vistos: 0,
      mostro: 0,
      vi: loQueVi(d),
      juntosDesde: null,
      jugado: 0,
      festejado: 0,
      seCorto: false,
      visto: false,
      noCoincide: false,
    };
    ponerEtiquetas(new Map(l.lista.e ?? []), l.lista.q ? "personas" : "equipos");
    vestirALaGente(l.lista);
    vestido?.lista(nombresALaVista(l.lista));
    app.frozen = null;
    app.drawn = null;
    vieneUnShow(s.lista.n);
    s.numero.then(
      () => {
        if (sorteo === s) decidir();
      },
      () => undefined,
    );
    buscarEste(s, azar() * CADENA_EN_MS);
    return s;
  };

  /** El resultado queda en la página como en la sala: de ahí lo leen el juego, Ver de nuevo y Compartir. */
  const ponerResultado = (s: Sorteo): void => {
    const r = s.resultado;
    if (!r) return;
    if (app.drawn?.beacon !== r.beacon) {
      app.frozen = { names: s.lista.n, listHash: s.huella, ts: roundTime(s.round), at: "-", prize: s.datos.z ?? "", round: s.round };
      app.drawn = { beacon: r.beacon, winners: r.winners };
    }
    // Cómo salieron: todos en un juego, los que faltaban juntos o de a uno. Ver de nuevo repite esos mismos shows, y la ruleta gira
    // una vez por cada premio que salió junto.
    const enUnJuego = s.datos.w > 1 && !s.deAUno && !s.orden;
    if (app.frozen) app.frozen.enUnJuego = enUnJuego;
    setCadenaEnElShow(enUnJuego || s.juntosDesde !== null);
    if (app.drawn && s.deAUno) app.drawn.revelados = Math.max(1, s.vistos);
    if (app.drawn && s.juntosDesde !== null) app.drawn.juntosDesde = s.juntosDesde;
  };

  /** Acá se vio quién ganó esos lugares. */
  const vio = (s: Sorteo, lugares: readonly number[]): void => {
    if (lugares.every((k) => s.vi.has(k))) return;
    for (const k of lugares) s.vi.add(k);
    s.vioEn = performance.now();
    anotarQueVi(s.datos, lugares);
  };
  /** Lo que sigue cuando un show o una cuenta de tres terminó acá: la noche, o lo que quedó si ya se había terminado. */
  const seguir = (): void => (terminada ? alFinalDeLaNoche() : decidir());

  /**
   * Repasa lo que la sala ya mostró y acá no se vio: un juego por cada show, con los mismos ganadores y en el mismo orden. El juego es el
   * último que eligió la sala, que para un premio de antes puede no ser el que tuvo allá. Va a su propio tiempo, y si la sala empieza otro
   * show se corta (`seguirLaPizarra`). Al terminar el último se dice quién ganó.
   */
  const repasar = async (s: Sorteo): Promise<void> => {
    // Lo que ganó quien mira, primero: puede tener que ir a buscar su premio ya.
    const faltan = porVer(s), suyo = faltan.find((x) => ganoAlgoEn(s, x)), lugares = suyo ?? faltan[0];
    if (!lugares || !s.resultado) return;
    s.repasando = tuvoSuMomento = true;
    // Si en el que sigue está otra vez escribiendo su nombre, se lo espera otra vez.
    delete s.quiereRepasar;
    delete s.escribeDesde;
    if (estadio?.style.display === "block") skipGame();
    cerrarLaComprobacion();
    const orden = mostrados(s), antes = orden.slice(0, orden.findIndex((x) => x[0] === lugares[0])).flat();
    const este = ++turno, c: Corriendo = (corriendo = { n: antes.length + 1, show: null, inicio: 0, termina: null, noAntesDe: 0, deFiar: false, delAnterior: null, repaso: true, lugares });
    // Hasta que arranque, lo que dice el estadio es del show anterior.
    c.delAnterior = estadoDelShow();
    // Con lo que salió a la vista no se cambia nada hasta que el juego lo tape.
    if (caras.el.dataset.cara !== "salio") linea("jvAbriendo");
    setSoloMirar(true);
    document.getElementById("st-skip")?.setAttribute("hidden", "");
    let show: ShowALaPar | null = null;
    /**
     * Acá este juego no se pudo ver: se dice igual, después de contar tres, y los otros que faltan tienen su show. Si no bajó, ese y lo que
     * ganó quien mira. Los demás quedan cerrados, con Ver el show: no se cuentan de a uno.
     */
    const sinJuego = (bajo: boolean): void => (bajo ? conSuMomento(s, lugares) : conSuMomento(s, [...new Set([...lugares, ...porVer(s).filter((x) => ganoAlgoEn(s, x)).flat()])], true));
    try {
      await cerrandose;
      const { showALaPar } = await Promise.race([bajarElShow(), new Promise<never>((_, no) => window.setTimeout(() => no(new Error("el show no bajó a tiempo")), BAJAR_EL_SHOW_MS))]);
      if (este !== turno) return;
      app.game = s.datos.g;
      forzarRitmo(s.datos.p);
      ponerResultado(s);
      const varios = lugares.length > 1 && !s.orden, todos = s.deAUno && varios;
      setCadenaEnElShow(varios);
      setShowJunto(todos ? { ganan: lugares.length, juegan: s.lista.n.length - antes.length } : null);
      const inicio = horaDelShow(performance.now());
      c.show = show = showALaPar({
        personas: s.lista.n.length, premios: s.datos.w, orden: s.orden, resultado: Promise.resolve({ terminaEn: inicio }), deAUno: s.deAUno, premio: s.datos.z ?? "", antes: antes.length,
        ...(varios ? { todos: true } : {}),
        ...(antes.every((k) => s.vi.has(k)) ? {} : { sinNombrar: true }),
      });
      if (soy.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      c.delAnterior = estadoDelShow();
      const alCoronar = (): void => {
        if (corriendo !== c) return;
        vio(s, lugares);
        decirSiLoMarcaron(s, lugares);
      };
      show.jugar({ horario: { inicio }, avisos: { alCoronar } }, (conShow) => {
        if (este !== turno) return;
        corriendo = null;
        setShowJunto(null);
        correr();
        destapar();
        if (!conShow) return sinJuego(true);
        vio(s, lugares);
        // Ya vio todo lo que ganó: se queda con eso a la vista, y qué hacer.
        if (suyo && !porVer(s).some((x) => ganoAlgoEn(s, x))) noSigueSolo(s);
        seguir();
      });
    } catch (e) {
      console.warn("[tinkazo] el repaso del celular no arrancó", e);
      show?.cancelar();
      if (este !== turno) return;
      corriendo = null;
      setShowJunto(null);
      destapar();
      sinJuego(show !== null);
    }
  };
  /** Lo que le falta ver de lo que la sala ya mostró no sale solo: queda cerrado, con Ver el show. */
  const noSigueSolo = (s: Sorteo): void => {
    s.repasando = false;
    s.vioLoSuyo = s.vistos;
  };
  /** Lo que no se pudo ver jugar en este aparato, y la sala ya mostró, tampoco aparece de golpe: cuenta tres y se dice. */
  const conSuMomento = (s: Sorteo, lugares: readonly number[], yNadaMas = false): void => {
    if (caras.el.dataset.cara !== "salio") linea("jvAbriendo");
    void tresDosUno(capa).then((entera) => {
      if (cerrada || sorteo !== s) return;
      if (entera) {
        vio(s, lugares);
        if (yNadaMas) noSigueSolo(s);
      }
      seguir();
    });
  };
  /** Quien mira ganó alguno de esos lugares. */
  const ganoAlgoEn = (s: Sorteo, lugares: readonly number[]): boolean => {
    const nombres = yo === null || s.orden ? [] : nombresALaVista(s.lista);
    return nombres.length > 0 && lugares.some((k) => nombres[s.resultado?.winners[k] ?? -1] === yo);
  };
  /** Queda un show que acá sale solo: lo último que mostró la sala, lo que ganó quien mira, o lo que sigue del repaso. */
  const quedaRepaso = (s: Sorteo): boolean => {
    const faltan = porVer(s), ultimo = mostrados(s).at(-1);
    return faltan.length > 0 && !!s.resultado && !s.noCoincide && s.visto && (s.repasando === true || (s.vioLoSuyo !== s.vistos && faltan.some((x) => x[0] === ultimo?.[0])) || ganoAlgoEn(s, faltan.flat()));
  };
  /**
   * El repaso espera un momento a quien todavía puede decir quién es: a quien escribe, y a quien recién entra con la pregunta a la vista. Si lo
   * dice, ve primero lo que ganó, y no después de todos los shows que le faltan.
   */
  const puedeDecirQuienEs = (s: Sorteo): boolean => {
    const ahora = performance.now(), empieza = s.quiereRepasar === undefined;
    s.quiereRepasar ??= ahora;
    // También a quien empezó a escribir antes de que llegara la lista: sin los nombres no se podría encontrar.
    if (soy.preguntando?.()) ponerSoy(true);
    if (soy.escribiendo()) return ahora - (s.escribeDesde ??= ahora) < TERMINAR_DE_ESCRIBIR_MS;
    if (tuvoSuMomento || terminada || !soy.preguntando?.() || !conNombres(s.lista).length || ahora - s.quiereRepasar >= DECIR_QUIEN_ES_MS) return false;
    // Sin esperar a la lectura que sigue: a quien no toca nada, el show le sale a su hora.
    if (empieza) window.setTimeout(() => void (!cerrada && !corriendo && sorteo === s && s.quiereRepasar !== undefined && seguir()), DECIR_QUIEN_ES_MS);
    return true;
  };
  /** Lo que la sala ya mostró. Antes de decir quién ganó, lo que acá no se vio se ve. */
  const contarLoQueSalio = (s: Sorteo): void => {
    if (seCuenta() || corriendo) return;
    const faltan = porVer(s), ultimo = mostrados(s).at(-1), ahora = performance.now();
    if (faltan.length && ultimo) {
      if (!s.visto) return esperarLaCadena(s);
      const sinVerElUltimo = faltan.includes(ultimo) || faltan.some((x) => x[0] === ultimo[0]);
      // Acá el juego de la sala corrió y no se pudo ver: no se lo prueba otra vez.
      if (sinVerElUltimo && s.sinShow?.lugares.includes(ultimo[0] as number)) return conSuMomento(s, s.sinShow.lugares);
      // Quien ganó algo que no vio no se lo puede perder: su show sale solo un momento después, sin esperar los premios que faltan.
      const esSuyo = ganoAlgoEn(s, faltan.flat()) && (terminada || pizarra?.x !== "j") && ahora - (s.vioEn ?? Number.NEGATIVE_INFINITY) > REPASO_TRAS_MS;
      if ((sinVerElUltimo && s.vioLoSuyo !== s.vistos) || esSuyo || s.repasando) {
        // Con la página escondida nadie lo vería.
        if (document.visibilityState !== "hidden" && !puedeDecirQuienEs(s)) return void repasar(s);
        if (sinVerElUltimo) return entrando();
        // Lo espera con lo que salió a la vista, y después sigue con los que le faltan.
        ponerResultado(s);
        return verLoQueSalio(s);
      }
    }
    s.repasando = false;
    ponerResultado(s);
    verLoQueSalio(s);
  };

  /** El show `n` de este sorteo, que empieza a la hora `hora` (ms de la ronda). */
  const largar = async (s: Sorteo, n: number, hora: number): Promise<void> => {
    const p = pizarra as Pizarra;
    cortarLaCuenta();
    if (estadio?.style.display === "block") skipGame();
    // El show que empieza no compite con nada: si quedó abierta la comprobación del anterior, se cierra.
    cerrarLaComprobacion();
    const este = ++turno;
    s.jugado = n;
    tuvoSuMomento = true;
    delete s.quiereRepasar;
    delete s.escribeDesde;
    mirando = null;
    corriendo = { n, show: null, inicio: 0, termina: null, noAntesDe: 0, deFiar: false, delAnterior: null, lugares: [] };
    // Empieza el juego: el teclado de quien estaba escribiendo se cierra.
    if (soy.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    // Quien entra con el juego en marcha no pasó por la cuenta: acá se sabe si está en esta lista.
    if (vestido && lista) soy.poner(nombresALaVista(lista.lista));
    setSoloMirar(true);
    document.getElementById("st-skip")?.setAttribute("hidden", "");
    app.game = p.g;
    forzarRitmo(p.p);
    s.datos.g = p.g;
    s.datos.p = p.p;
    const cuenta = conCuenta(p.p);
    let darHora: (h: { terminaEn: number }) => void = () => undefined;
    const resultado = new Promise<{ terminaEn: number }>((r) => (darHora = r));
    // La sala saca juntos este premio y los que faltan: el celular juega el mismo show, con los mismos ganadores.
    const todos = s.deAUno && p.j?.n === n && p.j.f !== undefined && n < s.datos.w;
    if (todos) s.juntosDesde = n - 1;
    const enElShow = todos ? s.datos.w - n + 1 : s.deAUno || s.orden ? 1 : s.datos.w;
    const enOrden = ordenDeMuestra(s.datos.w, s.datos.z ?? ""), lugares = !s.deAUno ? enOrden : todos ? enOrden.slice(n - 1) : enOrden.slice(n - 1, n);
    // Quien entró por el tercer premio no vio ganar a los dos de antes: su tarjeta y su ruleta tampoco dicen quiénes fueron.
    const sinNombrar = s.deAUno && !enOrden.slice(0, n - 1).every((k) => s.vi.has(k));
    const comun = { personas: s.lista.n.length, premios: s.datos.w, orden: s.orden, resultado, deAUno: s.deAUno, premio: s.datos.z ?? "", antes: n - 1, ...(enElShow > 1 ? { todos: true } : {}), ...(sinNombrar ? { sinNombrar: true } : {}) };
    const dura = (): number => segundosDelJuego(paceSeconds(p.p), cuenta) * 1000;
    const recien = performance.now() + ANUNCIO_MAX_MS;
    /** Los dos relojes están medidos: el de este celular, y el de la sala cuando escribió su hora. */
    const deFiar = (): boolean => relojMedido && !(pizarra?.j?.n === n && pizarra.j.d === 1);
    /** Este show ya estaba en la pizarra al entrar: no se sabe cuándo se anunció. */
    const yaEstaba = alEntrar?.x === "j" && alEntrar.j?.n === n && alEntrar.d?.i === p.d?.i;
    /**
     * La hora de arranque en el reloj monótono de este celular. Con un reloj sin medir se cuenta como recién anunciado, que
     * nunca es antes que la sala: uno adelantado unos segundos haría pasar por empezado un show que todavía no salió. La
     * escrita vale solo para quien entró con el show ya dicho, si es de uno que puede estar corriendo ahora.
     */
    const inicioDe = (h: number): number => {
      const en = enMonotono(h);
      return deFiar() || (yaEstaba && en <= recien && en + dura() >= performance.now()) ? en + DETRAS_DE_LA_SALA_MS : recien + DETRAS_DE_LA_SALA_MS;
    };
    const daParaLaTarjeta = (h: number): boolean => conTarjeta(inicioDe(h) - performance.now(), cuenta);
    /**
     * Lo que puede esperar la bajada sin comerse la tarjeta ni correr la hora. Con la cuenta ya empezada en la sala, o el juego en
     * marcha, nada: sale con lo que haya. Quien entra a último momento es quien menos tiempo tiene.
     */
    const margen = (): number => {
      const cuentaMs = cuenta ? CUENTA_DE_LA_SALA_S * 1000 : 0, falta = inicioDe(hora) - performance.now();
      return Math.max(0, falta - cuentaMs - (conTarjeta(falta, cuenta) ? lecturaMinimaS() * 1000 : 0) - AIRE_MS);
    };
    linea("cortinaNumero");
    let show: ShowALaPar | null = null;
    try {
      await cerrandose;
      const { showALaPar } = await bajarElShow(margen());
      if (este !== turno) return;
      // La ruleta lleva una flecha por premio, como en la sala, y dura lo que dura allá. Con el show de antes ya cerrado, que lo suelta.
      setCadenaEnElShow(enElShow > 1);
      setShowJunto(todos ? { ganan: enElShow, juegan: s.lista.n.length - n + 1 } : null);
      // Antes del número, la tarjeta sale igual que en la sala: no dice quién gana. Solo la del primero: la de los que siguen
      // dice quiénes ya ganaron y juega sin ellos, y eso se sabe recién con el número.
      if (n === 1 && !s.resultado && daParaLaTarjeta(hora)) {
        show = showALaPar(comun);
        if (corriendo) corriendo.show = show;
      }
      await s.numero;
      if (este !== turno) return;
      ponerResultado(s);
      // Mientras llegaba el número, la sala pudo escribir su hora de verdad.
      const deLaSala = pizarra?.x === "j" && pizarra.j?.n === n ? pizarra.j.t : hora;
      show ??= showALaPar({ ...comun, conTarjeta: daParaLaTarjeta(deLaSala) });
      const inicio = inicioDe(deLaSala);
      // Con la hora escrita y sin poder comprobarla, la sala puede haberlo anunciado recién: el plazo cuenta desde lo más tarde que terminaría.
      const aCiegas = recien + DETRAS_DE_LA_SALA_MS, noAntesDe = deFiar() || inicio === aCiegas ? 0 : aCiegas + dura();
      const c: Corriendo = { n, show, inicio, termina: inicio + dura(), noAntesDe, dijo: deFiar() ? suShow({ n }) : p.j?.n === n ? p.j : undefined, deFiar: deFiar(), varios: enElShow > 1, lugares, delAnterior: estadoDelShow(), llegoTarde: performance.now() - inicio > LLEGO_TARDE_S * 1000 };
      corriendo = c;
      darHora({ terminaEn: inicio });
      show.jugar(
        {
          horario: { inicio, alcanzar: true, dura: dura() / 1000, yaSePuede: () => yaSePuede(s, c) },
          avisos: {
            alAcercarse: () => {
              if (corriendo === c) preguntarSeguido(c);
            },
            alEsperarEnElBorde: (en) => {
              if (corriendo !== c) return;
              if (en) return esperarEnElBorde(c);
              c.enElBorde = undefined;
              destapar();
            },
            // Lo que tapa es para quien llega tarde de verdad, y no para un teléfono lento. A quien ganó no lo tapa nunca.
            alPonerseAlDia: (en, atraso) => {
              if (corriendo !== c) return;
              if (en && c.llegoTarde && atraso > LLEGO_TARDE_S && !estadoDelShow()?.coronado) tapar("espPonerAlDia");
              else if (!en) destapar();
            },
            alCoronar: () => {
              destapar();
              if (corriendo !== c) return;
              vio(s, lugares);
              decirSiLoMarcaron(s, lugares);
            },
          },
        },
        (conShow) => {
          if (este !== turno) return;
          corriendo = null;
          // También si no se llegó a ver (sin movimiento, o el juego no arrancó): lo que se promete vuelve a ser lo del resultado.
          setShowJunto(null);
          destapar();
          correr();
          // Se vio el cartel: la sala ya lo mostró o va delante. Sin show (menos movimiento, sin motor) el borde es la hora en que su juego termina.
          const van = todos ? s.datos.w : n;
          if (conShow) {
            s.vistos = Math.max(s.vistos, van);
            vio(s, lugares);
          } else s.sinShow = { ...c, enElBorde: undefined, pregunta: false, van };
          seguir();
        },
      );
      noQuedarseAtras();
    } catch (e) {
      console.warn("[tinkazo] el show del celular no arrancó", e);
      show?.cancelar();
      if (este !== turno) return;
      corriendo = null;
      setShowJunto(null);
      destapar();
      decidir();
    }
  };

  /** Cuántos shows de este sorteo ya mostró la sala, según la pizarra. */
  const mostradosPorLaSala = (s: Sorteo): number => {
    const p = pizarra;
    if (!p) return 0;
    if (p.d && cualEs(p.d) === s.clave) return p.m ?? 0;
    // Ya va por otro, y dice hasta dónde llegó con este: con el teléfono apagado en el medio, es la única manera de enterarse.
    if (p.t && cualEs(p.t) === s.clave) return p.t.m;
    // Ya mostró uno más nuevo: pasaron dos mientras este celular estaba apagado. Vale lo mismo que en la espera, acá abajo.
    if (p.t && p.t.r > s.round && s.salaEmpezo) return s.datos.w;
    // La sala ya espera otro sorteo: no puede pasar a otro sin haber mostrado todos los premios de uno que empezó. De uno que
    // no empezó (soltó la lista), o si su página se recargó en el medio, no se sabe, y acá no se muestra nada.
    return p.x === "e" && s.salaEmpezo ? s.datos.w : 0;
  };

  /** Lo que la sala dice del show que corre acá, si lo está jugando. */
  const suShow = (c: Pick<Corriendo, "n">): Show | undefined => (pizarra?.x === "j" && pizarra.j?.n === c.n && !!pizarra.d && cualEs(pizarra.d) === sorteo?.clave ? pizarra.j : undefined);
  /** En la sala ya se ve quién gana en ese show, o ya lo mostró. Mientras pida que la esperen no: se frenó ahí, o lo muestra a su propio tiempo. */
  const seVeEnLaSala = (s: Sorteo, c: Corriendo): boolean => {
    const j = suShow(c);
    return mostradosPorLaSala(s) >= c.n || (j?.c === 1 && j.p !== 1);
  };
  /**
   * La sala dijo hace segundos que su juego va a horario, y no se desdijo. Acá se va medio segundo detrás con los dos relojes medidos: no hay
   * nada que esperar. El mundo sin WebGL no cuenta: corona a su propio tiempo.
   */
  const vaAHorario = (c: Corriendo): boolean => {
    const j = suShow(c);
    return (j?.p ?? j?.f ?? 0) > 1 && c.deFiar && !estadoDelShow()?.aSuTiempo && performance.now() - leida <= RECIEN_LEIDO_MS;
  };
  /** La regla del borde, la única: lo que falta se ve si la sala va a horario, si ya se ve en ella o si no llegó ninguna señal (`pasoElPlazo`). */
  const yaSePuede = (s: Sorteo, c: Corriendo): boolean =>
    mostradosPorLaSala(s) >= c.n || (c.siguio === true && !(c.varios && suShow(c)?.p === 1)) || (c.siguio = vaAHorario(c) || seVeEnLaSala(s, c) || pasoElPlazo(c));
  /**
   * Hay que esperar a la sala: lo pidió (`Show.p`), o se la lee bien y ese show todavía no corre allá. Una abierta desde antes con el sitio
   * anterior no lo pide: solo dice si va a horario.
   */
  const pideQueEsperen = (c: Corriendo): boolean => {
    const j = suShow(c);
    if (!j) return performance.now() - leida <= RECIEN_LEIDO_MS;
    return j.c === undefined ? (j.p ?? j.f ?? 0) <= 1 : j.p === 1;
  };
  /**
   * Ya se esperó la señal de la sala lo que se espera: el juego sigue. Mientras ella pida que la esperen, el plazo no empieza. El mundo sin
   * WebGL corona a su propio tiempo, que puede ser antes: cuenta desde que el juego termina en la sala.
   */
  const pasoElPlazo = (c: Corriendo): boolean => {
    const ya = performance.now();
    // Con el teléfono apagado no se lee nada: al volver se pregunta de nuevo (`alVolver`).
    if (document.visibilityState === "hidden") return false;
    if (pideQueEsperen(c)) {
      c.noAntesDe = ya;
      return false;
    }
    return ya - Math.max(c.enElBorde ?? Infinity, c.noAntesDe, estadoDelShow()?.aSuTiempo ? (c.termina ?? 0) : 0) >= SIN_SENAL_MS;
  };

  /** La sala cambió de juego o de duración y acá corre el de antes, que muestra quién gana en otro momento. */
  const cambioElJuego = (p: Pizarra): boolean => {
    const s = sorteo;
    if (!corriendo || !s || !p.d || cualEs(p.d) !== s.clave) return false;
    if (p.x !== "s" && !(p.x === "j" && p.j?.n === corriendo.n)) return false;
    return p.g !== s.datos.g || p.p !== s.datos.p;
  };

  /** La sala dejó de escribir con un show anunciado: ya tendría que haber terminado hace rato. */
  const seCallo = (p: Pizarra): boolean => {
    // Tiene que decirlo recién: con el teléfono dormido o sin internet la que está atrasada es la de acá.
    if (performance.now() - leida > RECIEN_LEIDO_MS) return false;
    const j = p.x === "j" ? p.j : undefined;
    // Sin lanzarlo sola, quien organiza se puede tomar su tiempo.
    if (!j && !(p.x === "s" && p.u === 1 && p.d)) return false;
    const hora = j ? j.t : roundTime(p.d?.r ?? 0) * 1000;
    // Sin los dos relojes medidos esa hora no dice nada: se cuenta desde lo último que cambió acá.
    return (relojMedido && j?.d !== 1 ? ahoraMs() - hora : performance.now() - cambio) > CALLADA_MS;
  };

  /**
   * La sala corrió su hora: su número tardó, se lanzó más tarde, o se escondió y siguió donde estaba. Acá se corre lo mismo, sin cortar el
   * juego y también si terminó sin verse, para no ir delante. Sin los dos relojes medidos alcanza con la diferencia entre lo que dijo antes y
   * lo que dice ahora. Si no hay con qué comparar, la sala lo acaba de anunciar: el plazo cuenta desde lo más tarde que terminaría.
   */
  const corregirLaHora = (): void => {
    const c = corriendo ?? sorteo?.sinShow, j = c && suShow(c), antes = c?.dijo;
    if (!c || c.termina === null || !j || c.adelantado || c.repaso) return;
    c.dijo = j;
    let corre = 0;
    if (c.deFiar && relojMedido && j.d !== 1) corre = enMonotono(j.t) + DETRAS_DE_LA_SALA_MS - c.inicio;
    else if (antes && antes.d === j.d) {
      corre = j.t - antes.t;
      if (c.noAntesDe) c.noAntesDe += corre;
    } else c.noAntesDe = performance.now() + ANUNCIO_MAX_MS + DETRAS_DE_LA_SALA_MS + c.termina - c.inicio;
    if (Math.abs(corre) <= CORREGIR_MS) return;
    c.termina += corre;
    c.inicio += corre;
    if (c === corriendo) ponerElHorario(c.inicio);
    else c.enElBorde = undefined;
  };

  /**
   * Con la cara del mundo, este show ya pasó su momento decisivo sin esperar a la sala: el celular va medio segundo detrás, y el
   * aviso le puede llegar justo antes de que se vea quién gana. Si la sala ya va por el que sigue, no se la hace esperar.
   */
  const yaPasoElFinal = (c: Corriendo): boolean => {
    const e = estadoDelShow();
    return !!vestido && !!e && e !== c.delAnterior && (e.falta ?? 1) <= 0 && !(pizarra?.x === "j" && (pizarra.j?.n ?? 0) > c.n);
  };

  /**
   * La sala ya mostró quién gana en este show, porque lo saltó, y acá falta. No se corta: el juego corre de una hasta poco antes de quién
   * gana, y eso se ve entero. Solo si la sala ya empezó el show siguiente manda ese, y este queda sin ver.
   */
  const noQuedarseAtras = (): void => {
    const c = corriendo, s = sorteo;
    if (!c || !s || c.termina === null || c.repaso || !seVeEnLaSala(s, c)) return;
    const suyo = estadoDe(c);
    // Lo que en la sala ya terminó y acá sigue a su propio tiempo: lo que queda lo dice el juego, que la hora de la sala ya pasó.
    const queda = suyo?.sigueSolo && suyo.faltaParaVerse !== undefined ? suyo.faltaParaVerse * 1000 + ANTES_DEL_GOLPE_MS : c.termina - performance.now();
    if (pizarra?.x === "j" && (pizarra.j?.n ?? 0) > c.n) {
      // Esperaba a la sala justo antes de quién gana: lo que sigue es lo mejor del juego, y no se corta.
      if (c.enElBorde !== undefined || yaPasoElFinal(c) || queda <= CORTAR_SI_FALTA_MS) return;
      cortarElShow();
      s.vistos = Math.max(s.vistos, c.n);
      return;
    }
    // Escondido, su atraso es el de antes de esconderse: al volver se pone al día solo. Y lo que la sala ya terminó sigue a su propio tiempo.
    if (c.enElBorde !== undefined || c.apurado || suyo?.oculto || suyo?.sigueSolo) return;
    // Lo que falta de verdad: lo que el juego ya se está poniendo al día no cuenta. Si el juego no lo dice, el cartel son los últimos segundos.
    const falta = suyo?.faltaParaVerse !== undefined ? (suyo.faltaParaVerse - (suyo.atraso ?? 0)) * 1000 : queda - CORTAR_SI_FALTA_MS;
    const corre = falta - ANTES_DEL_GOLPE_MS;
    if (corre <= 1_000) return;
    c.adelantado = true;
    c.inicio -= corre;
    c.termina -= corre;
    ponerElHorario(c.inicio);
  };

  /** Entre sorteo y sorteo. Lo que salió queda a la vista hasta el que sigue: quien ganó lo está mostrando. */
  const decidirSinSorteo = (p: Pizarra): void => {
    const s = sorteo;
    // La página de la sala se recargó en el medio: lo que no mostró hasta acá no se sabe, tampoco cuando siga con otra cosa.
    if (s && p.x === "c") {
      s.salaEmpezo = false;
      s.seCorto = true;
    }
    // Lo que ya se sabía de este vale también si lo que se cortó es uno más nuevo.
    const hasta = s ? Math.max(s.mostro, mostradosPorLaSala(s)) : 0;
    if (corriendo) {
      if (corriendo.repaso || hasta >= corriendo.n) return;
      // La sala soltó la lista o se recargó a mitad del juego: no lo mostró, y acá tampoco.
      cortarElShow();
    }
    if (s && !s.noCoincide) {
      s.vistos = Math.max(s.vistos, hasta);
      if (s.vistos > 0 && s.resultado) return contarLoQueSalio(s);
    }
    if (faltaSaberLoSuyo()) return linea("espSinConfirmar");
    verLaEspera(p, p.x === "c");
  };

  /* ---------------------------------------------------------------- el que ya pasó */

  /** Lo último que se contó del sorteo de antes. */
  let contado = "";
  /** La sala ya mostró otro sorteo, y acá puede que no se haya visto entero: con la cara del mundo, a quien ganó le queda anotado y con su marca. */
  function contarLoDeAntes(): void {
    const d = elDeAntes(), dice = d ? JSON.stringify(d) : contado;
    if (!vestido || !d || dice === contado || cerrada || (pizarra?.l && pizarra.l.h !== lista?.h)) return;
    contado = dice;
    vestido.salioAntes(d, { eligioAntes: eligioAntes(d.r), tranquila: !corriendo && pizarra?.x === "e", sinVer: sinVerDe(d) });
  }

  /** Lo que salió de ese sorteo, como lo diría la sala (`sala.ts`). Null si no hay a quién nombrar. */
  const comoSalio = (s: Sorteo): Salio | null => {
    const r = s.resultado;
    if (!r || s.orden || s.noCoincide) return null;
    const dicen = paraMostrar(s.lista.n), personas = [...new Set(dicen.map(nombreDePersona))];
    const g = mostrados(s).flat().sort((a, b) => a - b).flatMap((k): [number, string][] => {
      const i = r.winners[k] ?? -1, dice = dicen[i];
      return dice ? [[k, dice]] : [];
    });
    const suyos = new Set(g.map(([, n]) => nombreDePersona(n))), seLlaman = new Set([...suyos].map(sinNumero));
    return { r: s.round, net: s.datos.net, k: s.datos.k, i: s.datos.i, m: s.deAUno ? s.vistos : s.datos.w, w: s.datos.w, q: personas.length, ...(s.datos.z ? { z: s.datos.z } : {}), g, n: personas.filter((x) => !suyos.has(x) && seLlaman.has(sinNumero(x))) };
  };
  /**
   * La sala va por otro sorteo y acá se suelta este. Ella recuerda el último que mostró: si ya pasaron dos, lo que ganó quien mira en este lo
   * sabe solo su celular, y no se lo puede perder.
   */
  function dejarAnotado(s: Sorteo, p: Pizarra): void {
    s.vistos = Math.max(s.vistos, s.mostro);
    if (!vestido || s.vistos < 1 || !s.visto || (p.t && cualEs(p.t) === s.clave)) return;
    const d = comoSalio(s), sinVer = porVer(s).flat();
    if (d?.g.length && (sinVer.length || ganoAlgoEn(s, d.g.map(([k]) => k)))) vestido.salioAntes(d, { eligioAntes: eligioAntes(d.r), tranquila: false, sinVer });
  }

  /** Mira la pizarra y lo que hay acá, y hace lo que falta. Se puede llamar en cualquier momento. */
  function decidir(): void {
    if (!pizarra || cerrada || terminada) return;
    seguirLaPizarra();
    ponerSiSeManda();
    // Después: con la lista de ahora ya a la vista se sabe si el nombre de quien ganó también está en ella.
    contarLoDeAntes();
  }
  function seguirLaPizarra(): void {
    if (!pizarra) return;
    // Se sigue leyendo: si la sala vuelve a escribir, se sigue donde esté.
    if (seCallo(pizarra)) pizarra = { ...pizarra, x: "c" };
    const p = pizarra;
    if (sorteo) sorteo.mostro = Math.max(sorteo.mostro, mostradosPorLaSala(sorteo));
    // El nuevo sale más abajo, a su hora.
    if (cambioElJuego(p)) cortarElShow();
    corregirLaHora();
    noQuedarseAtras();
    if (p.x === "e" || p.x === "c") {
      decidirSinSorteo(p);
      return;
    }
    if (!lista || lista.h !== p.l?.h) {
      if (!corriendo) entrando();
      return;
    }
    // Un Amigo secreto no se mira: el orden que saldría es el reparto entero.
    if (isSecretSanta(lista.lista.n.length, p.w, p.z ?? "") || p.w > lista.lista.n.length) {
      verLaEspera({ x: "e", q: 0, w: 1, g: p.g, p: p.p }, false);
      return;
    }
    const d = p.d as NonNullable<Pizarra["d"]>;
    if (sorteo?.clave !== cualEs(d)) {
      // Todavía mira uno que la sala ya mostró, y este recién se sella: hay tiempo para que lo termine de ver. También entre un show y otro.
      if (p.x === "s" && !(p.u === 1 && relojMedido && ahoraMs() > arranqueDelShow(d.r, conCuenta(p.p)).tarjeta * 1000 - CORTAR_EL_REPASO_MS)) {
        if (yaPasoAlla()) return;
        if (sorteo && !corriendo) {
          sorteo.vistos = Math.max(sorteo.vistos, sorteo.mostro);
          if (quedaRepaso(sorteo)) return contarLoQueSalio(sorteo);
        }
      }
      // Alguien cambió de personaje justo antes del sello: se está leyendo la hoja nueva (`bajarLaLista`), y el sorteo empieza con ella.
      if (lista.c !== (p.l?.c ?? "")) return;
      if (sorteo) dejarAnotado(sorteo, p);
      sorteo = empezarSorteo(p, lista);
    }
    const s = sorteo;
    // La sala se recargó sin saber que sus premios salían todos en un juego, y va de a uno: el celular también. Si estaba en el juego
    // que los junta, lo corta, porque su final nombra a quienes la sala todavía no mostró.
    const deAUno = p.o === 1 && p.w > 1 && !s.orden;
    if (deAUno !== s.deAUno) {
      if (corriendo) cortarElShow();
      s.deAUno = deAUno;
      s.jugado = s.vistos;
    }
    if (p.y !== undefined) s.juntosDesde = p.y;
    if (p.x !== "s") s.salaEmpezo = true;
    if (p.b) s.llego(p.b);
    if (s.noCoincide && !corriendo) {
      caras.aviso(t("espNoCoincide"));
      return;
    }
    // Se ponía al día y la sala empezó otro: manda la sala. Lo que faltó ver queda para después.
    if (corriendo?.repaso && p.x === "j" && p.j && p.j.n > s.vistos) cortarElShow();
    if (corriendo) return;
    // Un show que la sala ya empezó y este celular todavía no.
    const sePuede = s.visto || estabaAntes(s);
    if (p.x === "j" && p.j && p.j.n > s.jugado && p.j.n > s.vistos) {
      if (!sePuede) return esperarLaCadena(s);
      if (!hayHora) {
        linea("cortinaNumero");
        return;
      }
      s.vistos = Math.max(s.vistos, p.j.n - 1);
      void largar(s, p.j.n, p.j.t);
      return;
    }
    // El primero, solo: la hora se sabe desde que se cerró la lista, y la sala lo lanza sin que nadie toque nada.
    // Con el reloj sin medir no: podría creer que ya es la hora minutos antes de que nazca el número. Sale con el aviso.
    if (p.x === "s" && p.u === 1 && s.jugado === 0 && relojMedido && !s.seCorto) {
      const a = arranqueDelShow(s.round, conCuenta(p.p));
      if (ahoraMs() >= a.tarjeta * 1000 + DETRAS_DE_LA_SALA_MS) {
        if (!sePuede) return esperarLaCadena(s);
        void largar(s, 1, a.juego * 1000);
        return;
      }
    }
    s.vistos = Math.max(s.vistos, mostradosPorLaSala(s));
    const c = s.jugado > s.vistos && s.sinShow?.n === s.jugado ? s.sinShow : null;
    if (c && c.enElBorde === undefined && performance.now() >= (c.termina ?? 0) && document.visibilityState !== "hidden") esperarEnElBorde(c);
    if (c && pasoElPlazo(c)) s.vistos = c.van;
    if (s.jugado > s.vistos) {
      // Acá terminó sin show, y la sala todavía no lo mostró.
      linea(s.orden ? "espMiraLaSalaOrden" : "espMiraLaSala");
    } else if (s.vistos === 0) {
      // Mientras se mide, que es un momento, la cuenta no sale: diría una cosa y enseguida otra.
      if (hayHora || caras.el.dataset.cara === "cuenta") verLaCuenta(p, s);
      else entrando();
    }
    else if (!s.resultado) entrando();
    else contarLoQueSalio(s);
  }

  /* ---------------------------------------------------------------- las lecturas */

  /** Cuántas lecturas van en camino: una, salvo justo antes de quién gana. */
  let leyendo = 0;
  let noEsta = 0;
  let noSeEntiende = 0;
  let ultima = Number.NEGATIVE_INFINITY;
  let proxima = 0;

  const bajarLaLista = async (l: NonNullable<Pizarra["l"]>): Promise<void> => {
    const c = l.c ?? "", cual = l.h + c;
    if ((lista && lista.h + lista.c === cual) || bajandoLista === cual) return;
    bajandoLista = cual;
    const r = await leer({ id: l.i, clave: l.k }).catch(() => null);
    const nueva = !cerrada && r && typeof r !== "string" ? listaDe(r.contenido, l.h) : null;
    if (nueva?.m) await traerElRopero();
    if (bajandoLista === cual) bajandoLista = "";
    // Si no es la de esa huella (la sala la está cambiando), la próxima pizarra trae la que vale.
    if (cerrada || pizarra?.l?.h !== l.h) return;
    if (!nueva) {
      // Los nombres ya estaban, y faltaba solo cómo va vestida la gente: el sorteo no espera por eso.
      if (lista?.h !== l.h) return;
      lista.c = c;
      decidir();
      return;
    }
    lista = { h: l.h, c, lista: nueva };
    if (!corriendo) {
      ponerEtiquetas(new Map(nueva.e ?? []), nueva.q ? "personas" : "equipos");
      vestirALaGente(nueva);
    }
    decidir();
  };

  /**
   * El enlace de otro día, o el de una sala que siguió en otra compu: nada de lo que se espera va a llegar. Con un resultado
   * a la vista no hace falta decir nada. Se sabe recién con el reloj medido: antes, la fecha de este celular puede ser otra. Si no se
   * pudo medir se espera bastante más, y con la sala escribiendo no se dice nunca. Una hoja que no trae su hora cuenta desde su ronda.
   */
  const quedoVieja = (r: Exclude<Leida, string | null>): boolean => {
    const p = pizarraDe(r.contenido);
    if (!p || p.n || p.x === "m" || !(relojMedido || (yaSeMidio && !viva))) return false;
    const nacio = typeof r.desde === "number" ? r.desde : p.d ? roundTime(p.d.r) * 1000 : null;
    return nacio !== null && ahoraMs() - nacio > (relojMedido ? YA_NO_CAMBIA_MS : SIN_MEDIR_MS);
  };

  const programar = (): void => {
    window.clearTimeout(proxima);
    if (cerrada || document.visibilityState === "hidden") return;
    if (terminada) {
      if (performance.now() - terminadaEn < TERMINADA_HASTA_MS) proxima = window.setTimeout(() => void leerAhora(), TERMINADA_CADA_MS);
      return;
    }
    const p = pizarra;
    const pausa = pausaDeLectura(
      {
        fase: p?.x ?? "e",
        faltan: p?.o === 1 && (p.m ?? 0) < p.w,
        rapido: p ? !conCuenta(p.p) : false,
        sinCambios: performance.now() - cambio,
        trasElNumero: p?.d ? ahoraMs() / 1000 - roundTime(p.d.r) : null,
        fallas,
      },
      azar,
    );
    // El ritmo va de lectura a lectura: con una red lenta, lo que tardó la última no se suma a la pausa.
    const ms = fallas ? pausa : Math.max(LEER_ENSEGUIDA_MS, pausa - (performance.now() - ultima));
    proxima = window.setTimeout(() => void leerAhora(), ms);
  };
  /** Ese show sigue esperando a la sala: el que corre, o el que acá terminó sin verse. */
  const sigueEsperando = (c: Corriendo): boolean => corriendo === c || (!corriendo && sorteo?.sinShow === c && sorteo.vistos < c.n);
  /** Este celular está justo antes de mostrar a quien ganó, y la sala todavía no dijo que lo mostró. */
  function esperarEnElBorde(c: Corriendo): void {
    c.enElBorde = performance.now();
    preguntarSeguido(c);
  }
  /**
   * Pregunta seguido, sin esperar a que vuelva la pregunta anterior. Empieza un momento antes de llegar al borde (`alAcercarse`): con la red
   * bien la respuesta ya está cuando el juego llega, y no se queda quieto en lo mejor. Pasado `SIN_SENAL_MS`, o sigue solo, o la sala pidió
   * que la esperen: ahí se dice en un renglón, y se vuelve al ritmo de siempre.
   */
  function preguntarSeguido(c: Corriendo): void {
    if (c.pregunta) return;
    c.pregunta = true;
    const empezo = performance.now();
    const preguntar = (): void => {
      c.pregunta = false;
      if (cerrada || !sigueEsperando(c) || document.visibilityState === "hidden" || (sorteo && seVeEnLaSala(sorteo, c))) return;
      if (performance.now() - (c.enElBorde ?? empezo) >= SIN_SENAL_MS) return void (corriendo === c && c.enElBorde !== undefined && pideQueEsperen(c) && tapar("espEsperaLaSala", true));
      c.pregunta = true;
      if (leyendo < (c.enElBorde === undefined ? AL_ACERCARSE : A_LA_VEZ)) void leerAhora(true);
      window.setTimeout(preguntar, EN_EL_BORDE_MS);
    };
    // Repartidos, para que los celulares de la sala no pregunten todos en el mismo instante.
    window.setTimeout(preguntar, azar() * 250);
  }
  /** `apurada`: la pide el borde aunque haya otra en camino. Si no llega no dice nada de la conexión: son varias a la vez. */
  async function leerAhora(apurada = false): Promise<void> {
    if ((leyendo && !apurada) || cerrada) return;
    leyendo++;
    const salio = (ultima = performance.now());
    window.clearTimeout(proxima);
    let otraYa = false;
    const de = donde;
    try {
      const r = await leer(de, {}, marca).catch(() => null);
      // Con varias a la vez, otra pudo traer que la noche se mudó: esta contesta por la pizarra de antes, y su cuenta ya no dice nada.
      if (cerrada || de !== donde) return;
      noSeEntiende = r === "no-se-entiende" ? noSeEntiende + 1 : 0;
      if (!pizarra && (r === "no-esta" || noSeEntiende >= NO_SE_ENTIENDE)) {
        cerrar();
        if (vestido) {
          // Su aviso no tiene dónde apagar el sonido: se queda callado.
          silenciarPorAhora(true);
          vestido.roto(r === "no-esta" ? "no-esta" : "no-se-entiende");
        } else avisarEnlaceRoto(lang);
        return;
      }
      // Terminó solo si lo dice el servicio. Lo que no se entiende (una página del wifi en el medio) es como no tener internet.
      noEsta = r === "no-esta" ? noEsta + 1 : 0;
      if (r && typeof r !== "string" && contador > 0 && r.n > contador) viva = true;
      if (terminada) {
        if (!r || typeof r === "string" || quedoVieja(r)) return;
        seguirLaNoche();
      }
      if (noEsta >= YA_NO_ESTA) {
        terminar();
        return;
      }
      if (!r || typeof r === "string") {
        if (apurada) return;
        fallas++;
        // Una lectura suelta que falla no se dice: con dos seguidas, sí, y el sorteo que corre sigue igual.
        avisoDeRed.hidden = fallas < 2;
        return;
      }
      fallas = 0;
      leida = Math.max(leida, salio);
      avisoDeRed.hidden = true;
      const p = pizarraDe(r.contenido);
      if (p?.n && mudanzas < MUDANZAS) {
        mudanzas++;
        donde = { id: p.n.i, clave: p.n.k };
        contador = 0;
        viva = false;
        otraYa = true;
        return;
      }
      if (p && r.n > contador) {
        contador = r.n;
        cambio = performance.now();
        pizarra = p;
        alEntrar ??= p;
        fijarVersionDelEnlace(p.a);
        vestido?.alLeer(p);
      }
      if (quedoVieja(r)) {
        terminar();
        return;
      }
      if (pizarra?.l) void bajarLaLista(pizarra.l);
      decidir();
    } catch (e) {
      console.warn("[tinkazo] la noche en vivo", e);
    } finally {
      leyendo--;
      // La nueva se lee ya, aunque todavía estén en camino las que se pidieron a la de antes.
      if (otraYa) void leerAhora(leyendo > 0);
      else programar();
    }
  }

  /* ---------------------------------------------------------------- volver, dormir, salir */

  let medido = performance.now();
  let paredMenosMonotono = Date.now() - performance.now();
  const seCorrio = (): boolean => Math.abs(Date.now() - performance.now() - paredMenosMonotono) > SE_CORRIO_MS;
  let medicion = 0;
  const medir = (): void => {
    if (seCorrio()) {
      // Durmió, o le cambiaron la hora: la medida de antes ya no vale, tampoco si la de ahora no sale.
      olvidarLaMedida();
      hayHora = false;
      relojMedido = false;
      yaSeMidio = false;
    }
    const esta = ++medicion;
    medido = performance.now();
    paredMenosMonotono = Date.now() - performance.now();
    const seguir = (): void => {
      if (cerrada || esta !== medicion) return;
      hayHora = true;
      darElReloj();
      decidir();
    };
    const tope = window.setTimeout(seguir, ESPERAR_EL_RELOJ_MS);
    void (op.medir ?? (() => medirElReloj()))()
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(tope);
        if (esta === medicion) {
          relojMedido = comprobado();
          yaSeMidio = true;
        }
        seguir();
      });
  };
  const alVolver = (e: Event): void => {
    if (document.visibilityState === "hidden") {
      if (corriendo) corriendo.llegoTarde = true;
      window.clearTimeout(proxima);
      return;
    }
    // Lo que el teléfono estuvo apagado no cuenta como espera: al volver se pregunta de nuevo antes de mostrar a nadie.
    const c = corriendo ?? sorteo?.sinShow;
    if (e.type === "visibilitychange" && c?.enElBorde !== undefined && sigueEsperando(c)) esperarEnElBorde(c);
    if (performance.now() - medido > MEDIR_AL_VOLVER_MS || seCorrio()) medir();
    if (performance.now() - ultima >= VOLVER_A_LEER_MS) void leerAhora();
    else programar();
  };
  const alVolverLaRed = (): void => void leerAhora();
  const enVivo = capa.querySelector<HTMLElement>(".en-vivo") as HTMLElement;
  /** La pizarra volvió: el servicio había contestado mal un rato, y la noche sigue donde está la sala. */
  const seguirLaNoche = (): void => {
    terminada = false;
    capa.querySelector(".espera-top")?.prepend(enVivo);
    sonido.hidden = false;
    if (sonaba) ponerElSonido(true);
    sonaba = false;
    // La salida que dejó `terminar`: la noche sigue, y otra cara puede no volver a escribir todo.
    caras.el.querySelector(".espera-accion")?.remove();
  };
  /** Por dónde seguir cuando la noche terminó. */
  const ponerLaSalida = (): void => {
    caras.el.querySelector(".espera-accion")?.remove();
    const ir = document.createElement("button");
    ir.type = "button";
    ir.className = "primary espera-accion";
    ir.textContent = t("espIrALaPagina");
    ir.addEventListener("click", () => {
      if (vestido) return vestido.irse();
      history.replaceState(null, "", location.pathname + location.search);
      cerrar();
      dejoDeMirar();
    });
    caras.el.append(ir);
  };
  /** La sala terminó la noche y borró su pizarra. Lo que salió queda a la vista, con su comprobante. */
  const terminar = (): void => {
    terminada = true;
    terminadaEn = performance.now();
    // El nombre que eligió era para esta noche: no queda en un celular que puede ser prestado.
    olvidarQuienSoy();
    avisoDeRed.hidden = true;
    enVivo.remove();
    // Lo que la sala ya mostró se termina de ver acá: su final no depende de nadie más. Lo que no mostró se corta.
    if (corriendo && sorteo && yaPasoAlla()) {
      sorteo.vistos = Math.max(sorteo.vistos, mostradosPorLaSala(sorteo));
      return;
    }
    if (!seCuenta()) cortarElShow();
    alFinalDeLaNoche();
  };
  /** Con la noche ya terminada: lo que salió a la vista, o que terminó. */
  function alFinalDeLaNoche(): void {
    if (cerrada) return;
    faltaElFinal = false;
    const sinSaber = !!sorteo && !sorteo.visto && porVer(sorteo).length > 0;
    if (sorteo && sinSaber) buscarEste(sorteo);
    if (sorteo && !sinSaber && !sorteo.noCoincide && sorteo.vistos > 0 && sorteo.resultado) {
      // Con lo que salió a la vista la música sigue: su botón también, que es lo único que la apaga.
      sonido.hidden = isMuted();
      contarLoQueSalio(sorteo);
      if (corriendo || seCuenta()) return void (faltaElFinal = true);
      // Con premios que ya no van a salir acá no están los botones del final. La otra cara la pone en su lugar (`mundo/cara.ts`).
      if (!vestido && sorteo.deAUno && sorteo.vistos < sorteo.datos.w) ponerLaSalida();
      return;
    }
    // Sin nada que mirar, la música termina con la noche.
    sonaba ||= !isMuted();
    if (sonaba) ponerElSonido(false);
    sonido.hidden = true;
    caras.aviso(t("jvTermino"));
    ponerLaSalida();
  }
  let despierta = true;
  const tic = window.setInterval(() => {
    const queda = !terminada && (corriendo !== null || performance.now() - cambio < DESPIERTA_MS);
    if (queda !== despierta) {
      despierta = queda;
      if (queda) mantenerDespierta("juntos");
      else soltarDespierta("juntos");
    }
    if (document.visibilityState !== "hidden" && !corriendo && (seCorrio() || performance.now() - medido > (relojMedido ? MEDIR_CADA_MS : MEDIR_OTRA_VEZ_MS))) medir();
    apurarSiLoMarcaron();
    // Terminada la noche ya no se lee nada: lo que quedó por poner o por repasar se mira acá. Sin nada que salga solo no se vuelve a dibujar.
    if (terminada && !corriendo && !seCuenta()) {
      if (faltaElFinal) alFinalDeLaNoche();
      else if (sorteo && document.visibilityState !== "hidden" && quedaRepaso(sorteo)) contarLoQueSalio(sorteo);
    }
    if (pizarra?.x === "s" ? !corriendo || yaPasoAlla() : !corriendo && sorteo?.sinShow && sorteo.jugado > sorteo.vistos) decidir();
  }, 250);
  document.addEventListener("visibilitychange", alVolver);
  addEventListener("focus", alVolver);
  addEventListener("online", alVolverLaRed);
  function cerrar(): void {
    if (cerrada) return;
    cerrada = true;
    cerrarLaComprobacion();
    cortarElShow();
    window.clearInterval(tic);
    window.clearTimeout(proxima);
    document.removeEventListener("visibilitychange", alVolver);
    removeEventListener("focus", alVolver);
    removeEventListener("online", alVolverLaRed);
    obs?.disconnect();
    soltarDespierta("juntos");
    fijarVersionDelEnlace(null);
    setSoloMirar(false);
    mirarElDeOtro(false);
    capa.remove();
    vestirALaGente({ n: [] });
    // El silencio era de esta vista: lo que siga en la página suena como estaba.
    silenciarPorAhora(estabaCallada);
  }
  cerrarLaVista = cerrar;

  linea("jvAbriendo");
  mantenerDespierta("juntos");
  // Los dibujos de la espera y el sorteo entero bajan ya, mientras espera: con la sala llena el wifi se pone lento después.
  void precargarEsperaViva();
  void bajarElShow().catch(() => undefined);
  medir();
  void leerAhora();
  return true;
}
