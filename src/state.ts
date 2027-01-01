import { flechasDeLaRuleta, normalCarrera, normalGuajojo, segundosDe, segundosPinata, segundosRuleta, segundosToborochi, segundosTrompo } from "./duraciones";
import { SAMPLE } from "./ejemplo";
import { enStand } from "./ensayo-modo";
import { MAX_STRETCH, MIN_STRETCH } from "./estiramiento";
import { motorPedido } from "./games/permite3d";
import { hasWebGL } from "./games/webgl";
import { juegoBase } from "./games/ediciones";
import type { JuegoKit } from "./games/pixi/kit/catalogo";
import { laListaDeLaPantallaEs, type TandaSellada } from "./sorteo-clave";

/**
 * `race` y `stellar` son la misma carrera con distinto escenario. Los juegos del
 * kit (`src/games/pixi/kit/`) suman su id desde el catálogo: nacen apagados y se
 * abren con `?demo=<id>`.
 */
export type Game = "race" | "stellar" | "wheel" | "ledger" | "rockets" | "pasanaku" | "teleferico" | "tombola" | "trompo" | "totora" | "pinata" | "oruro" | "luz" | "sapo" | "quien" | "chovena" | "trueque" | "salar" | JuegoKit;

/** Ronda de quicknet ya publicada y verificada. */
export interface Beacon {
  round: number;
  /** `sha256(signature)`, en hex. Igual al `randomness` de drand. */
  randomness: string;
  /** Firma G1 comprimida (48 bytes) en hex. */
  signature: string;
}

/** La tanda de un evento de la v3, con lo que hace falta para saber quién gana (`evento-v3/en-pantalla.ts`). */
export interface TandaEnPantalla extends TandaSellada {
  /** Cuántas líneas tiene la lista del evento hasta esta tanda, puedan salir o no. */
  cantidad: number;
  /** Las líneas que no pueden salir en esta tanda, de menor a mayor. */
  afuera: readonly number[];
  /** Cuántos premios y cuántos suplentes elige el número. */
  premios: number;
  suplentes: number;
}

export interface Frozen {
  names: string[];
  /** `list_hash` en hex (protocolo §1). */
  listHash: string;
  /** Instante del sello (Unix, segundos). */
  ts: number;
  at: string;
  prize: string;
  /** Ronda objetivo de quicknet (protocolo §3). */
  round: number;
  /**
   * Cuántos ganan, tal como se selló. El resultado se calcula en el navegador con esto y no con el campo, que después
   * de sellar se puede tocar (`sorteo-local.ts`). Lo traen el sello y el retomado desde Mis sorteos; un estado viejo sin
   * este dato cae al campo, como antes.
   */
  numWinners?: number;
  /** Id del sorteo en el contrato, si quedó anclado en Stellar. */
  raffleId?: bigint;
  /**
   * El sorteo es una tanda de un evento del contrato v3 (`evento-v3/estado.ts`). Lo identifican el número del evento, en
   * hexadecimal, y su tanda, y `raffleId` queda siempre vacío: es el número del otro contrato. `sala` es el Sorteo #N, y falta
   * hasta que la red contesta. En una tanda `names` son solo quienes pueden salir, y `listHash` es la huella de la tanda, que no
   * es la de esos nombres. De qué contrato es una lista se pregunta con `sorteo-clave.ts`, no mirando `raffleId`.
   */
  v3?: TandaEnPantalla;
  /** Hash de la transacción del sello. */
  sealTx?: string;
  /**
   * Se siguió sin sello porque la red no dejaba sellar (`ui/red.ts`): el sorteo corre en
   * modo libre y **no se puede comprobar**, salvo que el sello entre a tiempo con la misma
   * lista y la misma ronda (entonces `raffleId` se completa y esto se apaga). Mientras
   * esté, el resultado, lo compartido y Mis sorteos lo dicen.
   */
  sinSello?: boolean;
  /**
   * Nació sin cuenta: se eligió seguir sin cuenta cuando el ingreso falló (plan B del ingreso, `ui/ingreso-plan-b.ts`). No
   * queda a nombre de nadie: aunque después se entre con una cuenta, no se anota en Mis sorteos.
   */
  sinCuenta?: boolean;
  /**
   * Se selló con la llave de quien organiza (detrás de `VITE_LLAVE`): quien organiza en el contrato es la cuenta de su aparato, no
   * la del proveedor de cuentas, y el sorteo no pide su firma. Por eso no pasa por las compuertas de esa cuenta (`draw.ts`). Un
   * sorteo retomado lo trae si lo dice su fila de Mis sorteos, y si no, lo dice lo que la llave anotó en este navegador
   * (`seSelloConLaLlave` de `llave/sin-resolver.ts`) o, en última instancia, la cadena (`ui/grabar-sorteo.ts`).
   */
  selladaConLlave?: true;
  /**
   * Se retomó desde Mis sorteos sin que nada diga si se selló con la llave (detrás de `VITE_LLAVE`): antes de pedirle algo a la
   * cuenta del proveedor se lo pregunta a la cadena. Un sorteo recién sellado en esta página no lo lleva: se sabe.
   */
  retomada?: true;
  /**
   * La huella del logo de la comunidad de este sorteo (`logo.ts`), leída al
   * sellar: así volver a compartir un sorteo de septiembre no le pone el logo de
   * octubre. No es parte del sorteo: no entra en el sello, en la huella de la
   * lista ni en el comprobante. Si este navegador no tiene ese logo, no hay logo.
   */
  logo?: string;
  /**
   * Todos los premios salen en un solo juego (`ui/como-salen.ts`), decidido al sellar. Es presentación, como el juego: no entra en lo
   * sellado ni en el comprobante. Sin esto van como siempre: de a uno, o no había qué elegir (un solo premio, un orden de turnos).
   */
  enUnJuego?: boolean;
  /**
   * De qué evento con nombre es (`evento-ahora/cual.ts`, #854): el que había al sellar, o vacío si no había ninguno. Vive en este navegador:
   * no entra en lo sellado ni en el comprobante.
   */
  evento?: string;
}

export interface Drawn {
  /** La cuenta que estaba entrada al sortear: en su Mis sorteos queda, aunque después entre otra. */
  cuenta?: string;
  beacon: Beacon;
  winners: number[];
  /** Hash de la transacción del sorteo, si se registró en el contrato. */
  drawTx?: string;
  /**
   * Con sello: el sorteo ya quedó grabado en el contrato. El show no lo espera (se graba aparte, `draw.ts`), así que
   * hasta que se grabe falta, y Mis sorteos lo sabe. Si ya estaba grabado de antes, queda grabado sin `drawTx`.
   */
  guardado?: boolean;
  /**
   * Con sello: lo que grabó el contrato no coincide con el resultado de la pantalla (no debería pasar nunca). Mientras
   * tanto ese resultado no se comparte ni se muestra su QR (`alNoCoincidir` en `draw.ts`).
   */
  noCoincide?: boolean;
  /**
   * El juego que de verdad contó este resultado la última vez (`playGame` en
   * src/ui/draw.ts): el elegido, o el que lo reemplazó por la cantidad de gente
   * o por el motor de respaldo. Es el que ve quien mira desde su celular. No es
   * parte del sorteo: no entra en el comprobante ni en el historial.
   */
  juego?: Game;
  /**
   * Con qué juegos se vieron los premios, y cuáles (desde cero) en cada uno: el comprobante lo lleva para Ver el show
   * (`ui/repeticion-enlace.ts`). Va acá para que siga después de recargar la página. No es parte del sorteo.
   */
  escenas?: { juego: Game; puestos: number[] }[];
  /**
   * Issue #102: con más de un lugar sellado, la sala ve un lugar por show y «Siguiente premio»
   * muestra el lugar que sigue del mismo resultado, con su show y sin sellar de nuevo. Cuántos
   * lugares se mostraron hasta ahora, siempre al menos 1 (en el celular de quien mira, los que la
   * sala ya mostró, issue 627). Sin esto (el ensayo, el stand, una campaña, un solo lugar o un
   * orden de turnos) se muestran todos de una vez, como siempre. Ver de nuevo repite los que la
   * sala ya vio.
   */
  revelados?: number;
  /**
   * Cuántos lugares había visto la sala cuando salieron, en un solo juego, todos los que faltaban. Con esto Ver de nuevo repite los
   * mismos shows. Sin esto, cada lugar tuvo el suyo.
   */
  juntosDesde?: number;
  /**
   * Los lugares de quienes no estaban cuando salió su nombre, marcados en el momento (`ui/quien-no-esta.ts`). Sus premios se sortean de
   * nuevo al final, con otro sello. No cambia este sorteo ni su comprobante.
   */
  ausentes?: number[];
  /**
   * Los lugares cuyo premio ya se pagó, o cuyo pago está en camino o en duda (`ui/pagos-resultado.ts`). Quedan con el resultado: al recargar,
   * o si la red no contesta, un premio pagado no vuelve a sortearse mientras se averigua.
   */
  pagos?: Record<number, "pagado" | "en-duda">;
}

/** Estado de la pantalla principal. Un solo sorteo por carga de página. */
export const app: { game: Game; frozen: Frozen | null; drawn: Drawn | null } = {
  game: "race",
  frozen: null,
  drawn: null,
};
// La capa que habla con el contrato v2 mira esto antes de mandar nada (`esLaTandaDeLaPantalla`).
laListaDeLaPantallaEs(() => app.frozen);

/**
 * El show que se juega es de un solo lugar de un sorteo con varios («Siguiente premio», issue 424): cuál, y quiénes
 * ganaron los lugares de antes, por su puesto en la lista. Lo pone `playGame` (ui/draw.ts) antes de lanzar el juego y lo
 * saca al terminar. La ruleta lo usa para girar con el azar de ese lugar, y no con el del primero, y para mostrar con su
 * medalla a quienes ya ganaron. Sin un lugar que seguir, `null`.
 */
export interface LugarDelShow {
  lugar: number;
  anteriores: readonly number[];
  /** De cuántos lugares es el sorteo, para la placa («Premio 1 de 3»). */
  total?: number;
  /**
   * El número de premio de cada uno de `anteriores`, en el mismo orden: el de su medalla en la ruleta (`numeroDelPremio`).
   * Sin esto, 1, 2 y así.
   */
  lugares?: readonly number[];
}
let lugarEnShow: LugarDelShow | null = null;
export function setLugarDelShow(v: LugarDelShow | null): void {
  lugarEnShow = v;
}
export const lugarDelShow = (): LugarDelShow | null => lugarEnShow;

/**
 * Cuántos premios del sorteo quedan por salir después de este show, cuando el show no es de un lugar: Ver de nuevo a mitad de un sorteo con premios
 * iguales de a uno repite los que ya se vieron, y quien no ganó esos sigue en juego.
 */
let faltanEnShow = 0;
export function setFaltanDespues(n: number): void {
  faltanEnShow = n;
}
export const faltanDespues = (): number => faltanEnShow;

/** El número de premio de cada uno de los que ganan en este show, en su orden: el que dicen la tarjeta y la lista (`orden-de-premios.ts`). */
let numerosEnShow: readonly number[] | null = null;
export function setNumerosDelShow(v: readonly number[] | null): void {
  numerosEnShow = v;
}
/**
 * El número de premio de quien gana en el puesto `i` (desde cero) del show que corre: el del cartel, la medalla de la ruleta y la argolla
 * del sapo. Si antes ya salieron dos y ahora los que faltaban, sigue esa cuenta.
 */
export const numeroDelPremio = (i: number): number => numerosEnShow?.[i] ?? i + 1;

/** Variables CSS de la paleta, en el orden que usan carriles y gajos. */
export const LCOLORS = ["--magenta", "--orange", "--teal", "--purple", "--yellow"] as const;

/**
 * La ruleta llega hasta esta cantidad de participantes. Hasta veinticuatro, un
 * gajo por persona; con más, cada gajo reúne a un grupo (`games/wheel-layout.ts`).
 */
export const WHEEL_MAX = 200;

/** Los premios que entran en la recta final de la carrera, uno por carril (`CARRILES_CARRERA`, `ui/recomendar.ts`: una prueba los compara). */
const CARRERA_PREMIOS = 8;

/**
 * El Sapo tiene doce agujeros: con más nombres juega una clasificatoria hasta
 * doce finalistas (`games/pixi/qualifier.ts`). Solo no puede con más de doce
 * ganadores, y ahí el sorteo pasa a la ruleta.
 */
export { SAPO_MAX } from "./games/pixi/sapo-plan";
import { SAPO_MAX as SAPO_CAP } from "./games/pixi/sapo-plan";

/**
 * Bolillas cuenta hasta once premios: el círculo lleva doce canicas, y con once premios queda una sola que sacar (es
 * `CANICAS_MAX - 1` de `games/pixi/bolillas-plan.ts` y el `premios` de su rango en el catálogo; una prueba compara los
 * tres, y el plan no se importa acá porque no viaja en este trozo). Con más, el sorteo pasa a la ruleta.
 */
export const BOLILLAS_PREMIOS = 11;

/**
 * El juego que de verdad se cuenta: si el elegido no aguanta tantos nombres,
 * otro que sí, y siempre uno que se ve en 3D. La ruleta pasados WHEEL_MAX no se
 * juega: el selector ya cambió el juego al sellar (`juegoPorDefecto`,
 * `ui/recomendar.ts`), y acá queda la red para quien llegue por otro camino. El Sapo con más de SAPO_MAX ganadores,
 * a la ruleta, que cuenta cualquier cantidad de premios (en la carrera corren ocho); y con más gente de la que entra en la
 * ruleta, a la piñata, que no tiene tope. Lo mismo Bolillas con más de BOLILLAS_PREMIOS. No altera quién ganó: el juego solo narra.
 *
 * `names` y `winners` son opcionales: el Sapo mira cuántos ganadores hay.
 */
export function playableGame(game: Game, people: number, _names?: readonly string[], winners?: readonly number[]): Game {
  // La ruleta con más gente, a la carrera, donde hoy pasan todos por tandas. Con más premios que carriles en su recta final,
  // a la piñata, que no tiene tope. Hasta el pedido 773 iba a la tómbola, que se dibuja en dos dimensiones.
  if (game === "wheel" && people > WHEEL_MAX) return (winners?.length ?? 1) > CARRERA_PREMIOS ? "pinata" : "race";
  if (game === "sapo" && (winners?.length ?? 1) > SAPO_CAP) return people > WHEEL_MAX ? "pinata" : "wheel";
  // La carrera con más premios que carriles en su recta final, igual: alguien que se quedó en el camino no puede aparecer ganando.
  if (juegoBase(game) === "race" && (winners?.length ?? 1) > CARRERA_PREMIOS) return people > WHEEL_MAX ? "pinata" : "wheel";
  // Bolillas con más premios que canicas para sacar, igual.
  if (game === "bolillas" && (winners?.length ?? 1) > BOLILLAS_PREMIOS) return people > WHEEL_MAX ? "pinata" : "wheel";
  return game;
}

/** Lo que vale de `?motor=` en esta página: los dibujos de antes, solo para probar (`motorPedido`). */
export const elMotor = (): string | null => motorPedido(params, location.hostname);

/** Si se juega el juego elegido: siempre, con WebGL o sin él (`games/mundo/`), salvo que un auditor pida el motor anterior (`?motor=clasico`). */
export const motorNuevo = (): boolean => elMotor() !== "clasico";

/** Lo que de verdad juega el motor anterior (`?motor=clasico`, para los auditores): el resto lo cuenta como la carrera. */
export function classicPlayable(game: Game, n: number): Game {
  if (game === "wheel") return n <= WHEEL_MAX ? "wheel" : "tombola";
  if (game === "stellar" || game === "ledger" || game === "pasanaku" || game === "teleferico" || game === "tombola" || game === "rockets") return game;
  return "race";
}

/**
 * El juego que de verdad se juega con esta cantidad de personas y de premios: el del motor nuevo (`pixi`) o el del de
 * respaldo. Recibe la cantidad de premios y nunca el resultado: en la espera todavía no hay ganadores, y el sapo con más
 * premios de los que entran pasa a la ruleta igual. Lo usan el show y la espera, que anuncia en su llegada (#626) el
 * juego que se va a ver en ese aparato.
 */
export function juegoQueSeJuega(game: Game, people: number, prizes: number, pixi: boolean = motorNuevo()): Game {
  return pixi ? playableGame(game, people, undefined, Array.from({ length: Math.max(1, prizes) }, () => 0)) : classicPlayable(game, people);
}

export const params = new URLSearchParams(location.search);

/**
 * `?auditar=` admite varias cosas a la vez, separadas por coma (`nino,camara,encuadre`): cada auditor pide lo que necesita
 * y puede sumar lo de otro. Solo lee la dirección; en el sorteo de verdad no hay `?auditar` y esto es siempre falso.
 */
export const auditaCon = (clave: string): boolean => (params.get("auditar") ?? "").split(",").includes(clave);

/**
 * Con `?auditar=`, anota en `window.__golpe` la hora de la página (en segundos) en que pasó cada parte del golpe, la primera vez que pasa:
 * la luz, el cartel, el acercamiento. Lo lee `scripts/medir-drama-carrera.mjs` para medir que caigan juntas. Sin `?auditar` no hace nada.
 */
export function anotarGolpe(clave: string): void {
  if (!params.get("auditar")) return;
  const w = window as unknown as { __golpe?: Record<string, number> };
  const g = (w.__golpe ??= {});
  if (g[clave] === undefined) g[clave] = performance.now() / 1000;
}

/** `?instant=1`: salta las animaciones (capturas y pruebas). */
export const instantMode = params.get("instant") === "1";

/**
 * El modo para compartir: más contraste, nombres más grandes y menos partículas
 * en el show, para que se lea en Zoom o en una pantalla compartida. Vive en la
 * pestaña (`sessionStorage`): se prende y apaga desde el sorteo, y dura hasta
 * cerrar la pestaña. `?compartir=1` lo prende al abrir. Sin almacenamiento
 * (una ventana privada, por ejemplo) no se recuerda, y no pasa nada más.
 */
const COMPARTIR_KEY = "tinkazo.compartir";

export function paraCompartir(): boolean {
  try {
    return sessionStorage.getItem(COMPARTIR_KEY) === "1";
  } catch {
    return false;
  }
}

export function setParaCompartir(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(COMPARTIR_KEY, "1");
    else sessionStorage.removeItem(COMPARTIR_KEY);
  } catch {
    /* sin almacenamiento, el modo dura lo que la página */
  }
}

if (params.get("compartir") === "1") setParaCompartir(true);

/** `true` si el sistema pide menos movimiento. Seguro sin `matchMedia`. */
export function motionReduced(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let motionForced = false;

/** Fuerza el movimiento para una repetición ("Ver la animación igual"). */
export function forceMotion(on: boolean): void {
  motionForced = on;
}

let miraEnSuCelular = false;

/**
 * El show que viene es el del celular de quien mira o participa (`showALaPar` y `showDelEspectador`, en `ui/draw.ts`), y no el de la
 * sala. Quien toca Sortear en esta misma página lo devuelve a la sala.
 */
export function setMiraEnSuCelular(si: boolean): void {
  miraEnSuCelular = si;
}

/**
 * Con la cara nueva, el show de la sala se juega siempre, también en una compu con las animaciones apagadas (muy común en las laptops
 * flojas): tocar Sortear es pedirlo, la sala está mirando y tiene su botón de Saltar. Lo que se calma solo (`motionReduced`) sigue
 * calmado. En su propio celular, quien mira ve lo que eligió para su aparato: el resultado, a la hora de la sala.
 */
const laSalaLoJuega = (): boolean => import.meta.env.VITE_MUNDO === "1" && !miraEnSuCelular;

/** El juego se salta por la preferencia del sistema, y no por `?instant=1`. */
export const skippedForReducedMotion = (): boolean => !instantMode && motionReduced() && !motionForced && !laSalaLoJuega();

/** Si los juegos deben saltarse su animación y entregar el resultado de una. */
export const skipMotion = (): boolean => instantMode || skippedForReducedMotion();

/**
 * Segundos entre el sello y la ronda objetivo, en modo libre.
 *
 * La espera no es un trámite: es todo el truco. La lista se cierra **antes** de
 * que exista el número que va a decidir, y por eso nadie pudo elegirlo. Lo que
 * se necesita es que la ronda objetivo esté en el futuro al momento de sellar,
 * y quicknet publica una cada tres segundos.
 *
 * Diez segundos alcanzan y se sienten mucho mejor en un evento, con la sala
 * mirando. El margen que queda cubre un reloj desfasado unos pocos segundos, y
 * si el reloj de la máquina está peor que eso, el comprobante lo delata: quien
 * verifica recalcula la hora de la ronda desde el génesis de drand, no desde el
 * reloj del organizador.
 *
 * `?lead=N` la acorta todavía más para pruebas.
 */
export const LEAD_SECONDS = Math.max(3, Number(params.get("lead")) || 10);

/**
 * Margen mínimo cuando el sello va a la cadena.
 *
 * Acá no lo elijo yo: el contrato rechaza con `RoundTooSoon` cualquier ronda
 * que nazca antes de treinta segundos, y el contrato es inmutable. Sobre esos
 * treinta hay que dejar lo que tarde la transacción en confirmarse, porque el
 * contrato mide contra la hora de cierre del ledger, no contra la del
 * navegador. Cuarenta y cinco es lo que aguantó sin fallar en testnet. Si la comisión la paga el
 * portero del patrocinio, la primera ronda nace a 65 (`MARGEN_CON_PORTERO_S` en `ui/sello-seguro.ts`):
 * ese camino hace más llamadas a la red.
 */
export const ANCHOR_LEAD_SECONDS = 45;

/**
 * Margen de "Seguir sin sello" (la red no deja sellar y quien organiza decide seguir).
 *
 * Más que los 45 de siempre a propósito: la ronda nace a 90 segundos y quedan unos 50
 * para seguir intentando el sello de esa misma ronda (hasta 40 segundos antes de que
 * nazca, `ui/sin-sello.ts`). Si entra, el sorteo queda anclado con el mismo ganador. La
 * ronda es una sola: sellar otra sería otro sorteo, nunca "anclar" este.
 */
export const SIN_SELLO_LEAD_SECONDS = 90;

/**
 * Margen del sello de una lista de campaña de empresa (`campana/en-curso.ts`). La sala solo acepta el aviso de sellada si
 * la ronda todavía no salió: a 90 segundos quedan más de 60 para avisarle aunque el wifi del evento falle un rato.
 * Fuera de una campaña no se usa: el margen es el de siempre.
 */
export const CAMPANA_LEAD_SECONDS = 90;

/**
 * Cuánto dura el show, **en segundos**.
 *
 * No es un número fijo porque no hay uno bueno para todos los casos. Un sorteo
 * entre amigos en un bar quiere veinte segundos; el cierre de una conferencia
 * con doscientas personas mirando una pantalla gigante aguanta el doble y lo
 * agradece.
 *
 * Era un multiplicador (0,8 / 1,4 / 2,2) y eso tenía un problema de fondo: los
 * seis juegos no duran lo mismo sin estirar, así que el mismo botón entregaba
 * una carrera de 23,5 segundos y un Cierre de Libro de 9,3. No había ninguna
 * posición del selector en la que los seis duraran algo parecido, y el
 * organizador tenía que reaprender el botón cada vez que cambiaba de juego.
 *
 * Ahora el selector dice cuánto tiene que durar el show y cada juego declara
 * cuánto dura sin estirar. "Normal" significa treinta y ocho segundos en todos.
 *
 * Era treinta hasta el 17 de octubre de 2026. En el primer evento después de
 * Stellar Elite, los juegos se sintieron cortos: hacía falta más
 * emoción y expectativa. Treinta y ocho y cuarenta y cinco son
 * lo que alcanzan los doce juegos sin pasar de `MAX_STRETCH`, o sea sin
 * volverse cámara lenta: con cincuenta, el teleférico y el aguayo quedaban en
 * 39,5 (auditor exigente, 17 de octubre). La carrera, además, ganó contenido: la clasificatoria y la
 * presentación de los carriles.
 *
 * El resultado no cambia: el ganador ya estaba decidido antes de que empiece.
 */
export const PACES = { rapido: 20, normal: 38, epico: 45 } as const;
export type Pace = keyof typeof PACES;

const PACE_KEY = "tinkazo.pace";

function initialPace(): Pace {
  const fromUrl = params.get("pace");
  if (fromUrl && fromUrl in PACES) return fromUrl as Pace;
  try {
    const saved = localStorage.getItem(PACE_KEY);
    if (saved && saved in PACES) return saved as Pace;
  } catch {
    /* sin almacenamiento, se usa el de siempre */
  }
  return "normal";
}

let pace: Pace = initialPace();

/**
 * Un ritmo de paso, que no se guarda: el ensayo va en el rápido sin cambiar
 * el que eligió la persona para sus sorteos (`ensayo.ts`). Elegir uno en el
 * selector lo suelta.
 */
let forzado: Pace | null = null;
export function forzarRitmo(p: Pace | null): void {
  forzado = p;
}
const ritmo = (): Pace => forzado ?? pace;

// Hasta dónde se deja estirar un juego (`MIN_STRETCH` y `MAX_STRETCH`): en `estiramiento.ts`, sin DOM, porque los
// tramos de la ruleta también lo leen.

/** Segundos de juego del juego en curso, y los que no se estiran nunca. */
let nominal = 0;
let fijo = 0;
/**
 * Cuánto promete "Normal" este juego, si no son los `PACES` de todos. La
 * carrera de hasta 30 dura más cuanta más gente corre (`src/duraciones.ts`):
 * lo declara el propio juego con su cantidad, y los otros siguen en 38.
 */
let normalPropio: number | null = null;

/**
 * Cuánto dura el juego en curso sin estirar, para que el selector pueda
 * apuntarle a una duración.
 *
 * `nominalSeconds` son los segundos de juego hasta el revelado, que sí se
 * estiran. `fixedSeconds` son los segundos reales que no se estiran nunca
 * porque le hablan a una persona y no al reloj del juego: el sostén del cartel
 * del ganador, y la cuenta regresiva de la carrera. Lo que tarda alguien en
 * leer un nombre proyectado no cambia porque se elija una duración más larga.
 *
 * Con cero vuelve al factor neutro, que es lo que corresponde cuando no hay
 * ningún juego corriendo.
 */
export function setGameLength(nominalSeconds: number, fixedSeconds = 0, normalSeconds: number | null = null): void {
  nominal = Math.max(0, nominalSeconds);
  fijo = Math.max(0, fixedSeconds);
  normalPropio = normalSeconds;
}

/** Los segundos de juego del juego en curso hasta el revelado, sin estirar (lo que declaró con `setGameLength`). */
export const largoNominal = (): number => nominal;

/**
 * Los segundos de la tarjeta de "cómo se juega" que va antes del juego. Son
 * parte del show, así que salen del mismo total: "normal" sigue siendo
 * treinta segundos, tarjeta incluida. Cero cuando no hay tarjeta (la escena
 * fija de `?pose=` no la muestra).
 */
let tarjeta = 0;
export function setCardSeconds(seconds: number): void {
  tarjeta = Math.max(0, seconds);
}

/**
 * La compuerta del estadio: el motor nuevo arranca mientras la tarjeta está
 * arriba (tarda hasta un segundo y medio en una laptop lenta, y dos en un
 * celular), pero el reloj del juego no corre hasta que la tarjeta termina.
 * Antes arrancaba recién después, y la tarjeta quedaba de dos a cinco segundos
 * de más. El estadio la toma una sola vez.
 */
let compuerta: Promise<void> | null = null;
export function setShowGate(gate: Promise<void> | null): void {
  compuerta = gate;
}
export function takeShowGate(): Promise<void> | null {
  const g = compuerta;
  compuerta = null;
  return g;
}

/**
 * Cuántos premios van en el primer show cuando todavía no se sorteó (issue 424): uno, salvo donde todos van juntos. El
 * ensayo y una campaña lo dicen con la cantidad sellada (una función, porque se sella después); al salir vuelve a uno.
 * Con el resultado a la vista manda el resultado (`paceSeconds`).
 */
let premiosEnShow: number | (() => number) = 1;
export function setPremiosEnShow(n: number | (() => number)): void {
  premiosEnShow = n;
}
const premiosDelShow = (): number => Math.max(1, typeof premiosEnShow === "function" ? premiosEnShow() : premiosEnShow);

/**
 * Si un show con varios premios los da todos en la misma ruleta, con una flecha por premio. El celular de quien mira lo apaga
 * salvo que el enlace diga que la sala muestra todos los premios en un solo show (`espectador.ts`): en el sorteo de a un
 * premio la sala ve uno por show, y el celular también. Al cerrar la vista vuelve a prenderse.
 */
let cadenaEnElShow = true;
export function setCadenaEnElShow(si: boolean): void {
  cadenaEnElShow = si;
}
export const hayCadenaEnElShow = (): boolean => cadenaEnElShow;

/**
 * Ver de nuevo en curso (`draw.ts`): repite los lugares que la sala ya vio, con una flecha de la ruleta por cada uno, y la
 * duración que se promete es la de esos.
 */
let repeticion = false;
export function setRepeticion(si: boolean): void {
  repeticion = si;
}

/**
 * Cuántos ganan y cuántos juegan en el show que corre, si salen juntos los premios que faltaban: ni uno ni todos. Lo pone quien
 * lanza el show (`draw.ts`, el celular que mira) y lo saca al terminar. Con `null` manda el resultado.
 */
let showJunto: { ganan: number; juegan: number } | null = null;
export function setShowJunto(s: { ganan: number; juegan: number } | null): void {
  showJunto = s;
}

/** El sorteo que se está armando, con cómo van a salir sus premios: el juego, cuánta gente (`null` si todavía no hay) y cuántos premios en ese juego. */
export interface SorteoPorArmar {
  readonly juego: Game;
  readonly personas: number | null;
  readonly premios: number;
  /** Cada premio va en su juego: lo que dura es lo del primero, y después vienen los demás. */
  readonly porPremio?: boolean;
  /** Con cada premio en su juego, cuáles son, del primer lugar al último. */
  readonly juegos?: readonly Game[];
}
let porArmar: (() => SorteoPorArmar | null) | null = null;
/** Lo dice quien deja elegir cómo salen los premios (`ui/mundo/premios.ts`): así la duración promete lo mismo en todos lados antes de sellar. */
export function setSorteoPorArmar(fn: (() => SorteoPorArmar | null) | null): void {
  porArmar = fn;
}
export const sorteoPorArmar = (): SorteoPorArmar | null => porArmar?.() ?? null;

/** El factor por el que se multiplica el tiempo del juego en curso. */
export const paceFactor = (): number => {
  if (nominal <= 0) return 1;
  // Un piso de cuatro segundos para que un objetivo chico y un juego con mucho
  // tiempo fijo no den un factor absurdo.
  // `ritmo()` y no `pace`: el ensayo va en el rápido sin cambiar el ritmo guardado (`forzarRitmo`).
  const p = ritmo();
  const meta = normalPropio !== null ? segundosDe(p, normalPropio) : PACES[p];
  const util = Math.max(4, meta - fijo - tarjeta);
  return Math.max(MIN_STRETCH, Math.min(MAX_STRETCH, util / nominal));
};
export const currentPace = (): Pace => ritmo();

/**
 * Cómo se llama cada posición del selector, con su duración.
 *
 * El número sale de `PACES` y no de una cadena escrita a mano, así que no se
 * puede despegar del código. Sin el número, "Normal" no le dice nada a alguien
 * que está preparando un evento y quiere saber cuánto va a durar la pantalla.
 */
export const paceSeconds = (p: Pace): number => {
  const d = app.drawn;
  const premios = showJunto ? showJunto.ganan : (d ? (d.revelados !== undefined ? (repeticion ? Math.max(1, d.revelados) : 1) : d.winners.length) : premiosDelShow());
  const armado = d || app.frozen || showJunto || premios > 1 ? null : porArmar?.();
  if (armado) return segundosDelShow(p, armado.juego, armado.personas, armado.premios);
  // El juego se decide con la lista entera y con todos los premios, aunque este show dé uno solo (`playGame`, draw.ts).
  const todos = app.frozen?.names.length ?? null;
  const juego = juegoQueSeJuega(app.game, todos ?? 2, d?.winners.length ?? app.frozen?.numWinners ?? premios);
  return segundosDelShow(p, juego, showJunto?.juegan ?? todos, premios);
};

/** Si lo que dice `paceSeconds` es lo de un solo premio y después vienen otros, cada uno en su juego. Con el sello, lo que se decidió al sellar. */
export const duraPorPremio = (): boolean => !showJunto && !repeticion && (app.frozen ? app.frozen.enUnJuego === false : porArmar?.()?.porPremio === true);

/**
 * Lo que dura un show de `pedido` con esa gente y esos premios. Sin gente todavía (`null`), lo que promete para cualquiera. Es el tiempo
 * del juego que de verdad se juega (`juegoQueSeJuega`): el sapo con más premios de los que entran sale en la ruleta, y dura lo de ella.
 * `conPlaca`: el de otra pantalla que sí tiene placa de video, aunque este aparato no.
 */
export function segundosDelShow(p: Pace, pedido: Game, personas: number | null, premios: number, conPlaca = false): number {
  const juego = juegoBase(juegoQueSeJuega(pedido, personas ?? 2, premios));
  // La ruleta con varios premios en un solo show gira una sola vez y suma lo que duran los tinkazos de más
  // (`ruleta-giros.ts`). Los premios del show: los del resultado (uno si la sala los ve de a uno, con
  // Siguiente premio, o los que ya vio si es Ver de nuevo), o antes de sortear, los que dice quien sabe que van todos
  // juntos (el ensayo, una campaña). El motor anterior gira una vez (con `?motor=clasico` o sin WebGL: si el motor nuevo
  // no arranca por otra cosa, `draw.ts` cae al anterior y esto promete de más), el stand también, y el celular sin la
  // marca de la cadena (`hayCadenaEnElShow`).
  if (juego === "wheel" && personas !== null && motorNuevo() && !enStand() && cadenaEnElShow && (conPlaca || hasWebGL())) {
    const flechas = flechasDeLaRuleta(premios, personas, enStand());
    if (flechas > 1) return segundosRuleta(PACES[p], flechas) + (conCuenta(p) ? CUENTA_SECONDS : 0);
  }
  // El Toborochi apunta a lo de siempre y no siempre llega: con mucha gente no entra en Rápido. Se dice lo que va a durar.
  if (juego === "toborochi" && personas !== null) return segundosToborochi(PACES[p], personas) + (conCuenta(p) ? CUENTA_SECONDS : 0);
  // La Piñata y el Trompo, con poca gente, tampoco llegan.
  if ((juego === "pinata" || juego === "trompo") && personas !== null) return (juego === "pinata" ? segundosPinata : segundosTrompo)(PACES[p], personas, premios) + (conCuenta(p) ? CUENTA_SECONDS : 0);
  // La carrera de hasta 30 promete según cuánta gente corre; el resto, lo de siempre.
  // (El motor anterior, con `?motor=clasico`, no tiene pelotón: ahí vale lo de todos.)
  const propio =
    personas !== null && motorNuevo()
      ? juego === "race"
        ? normalCarrera(personas)
        : juego === "guajojo"
          ? normalGuajojo(personas)
          : null
      : null;
  return (propio !== null ? segundosDe(p, propio) : PACES[p]) + (conCuenta(p) ? CUENTA_SECONDS : 0);
}

/**
 * "¡Cuenten conmigo!": el 3, 2, 1 que cuenta la sala entera al final de la
 * tarjeta de "cómo se juega" (un ritual de sala, de la auditoría de juegos).
 * Se suma al show en vez de quitarle segundos al juego, y por eso el selector
 * lo cuenta. En la duración rápida no va: es la que se elige para ir al grano.
 */
export const CUENTA_SECONDS = 3;
export const conCuenta = (p: Pace = ritmo()): boolean => p !== "rapido";

/**
 * Si la sala ya contó "3, 2, 1" con la tarjeta: el juego larga directo, sin
 * una segunda cuenta. La carrera tenía la suya y quedaban dos seguidas
 * (revisión del experto en sorteos, 16 de octubre de 2026).
 */
let contaron = false;
export function setYaContaron(v: boolean): void {
  contaron = v;
}
export const yaContaron = (): boolean => contaron;

export function setPace(p: Pace): void {
  pace = p;
  forzado = null;
  try {
    localStorage.setItem(PACE_KEY, p);
  } catch {
    /* que no se guarde no rompe nada */
  }
}

export { SAMPLE };

/**
 * Una lista de ejemplo de `cantidad` personas: los nombres de ejemplo, y con la segunda vuelta en adelante
 * numerados (María Quispe 2). La usan la escena fija (`?pose=&n=`) y la demostración (`?demo=&n=`), para
 * mirar un juego o la espera con dos personas y con doscientas sin cuenta ni red.
 */
export function nombresDeEjemplo(cantidad: number): string[] {
  return Array.from({ length: cantidad }, (_, i) => {
    const vuelta = Math.floor(i / SAMPLE.length);
    return `${SAMPLE[i % SAMPLE.length]}${vuelta ? ` ${vuelta + 1}` : ""}`;
  });
}

/**
 * La cantidad que pide `?n=` en la demostración: un entero de 2 a 2000, escrito solo con cifras. Cualquier otra
 * cosa (vacío, una letra, un decimal, uno solo, de más) se ignora, y la demostración queda con su lista de siempre.
 */
export function cantidadDeLaDemo(valor: string | null): number | null {
  if (valor === null || !/^\d{1,4}$/.test(valor)) return null;
  const n = Number(valor);
  return n >= 2 && n <= 2000 ? n : null;
}

// El avatar se dibuja en el navegador. Antes se le pedía a un servicio
// externo con el nombre de la persona en la dirección, lo que sacaba la lista
// entera del navegador de a un nombre por vez. Ver src/avatar.ts.
export { avatar, drawAvatar } from "./avatar";
