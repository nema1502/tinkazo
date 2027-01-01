import { entradaDe, clavesDe } from "../games/pixi/kit/catalogo";
import { flechasDeLaRuleta } from "../games/pixi/ruleta-giros";
import { motorPedido } from "../games/permite3d";
import { TOPE_DEL_3D, TOPE_DEL_PLAN } from "../games/tope-del-3d";
import { hasWebGL } from "../games/webgl";
import { showDeNoche } from "../games/tema-del-show";
import { T, getLang, t } from "../i18n";
import type { Game } from "../state";
import { cargaOpcional } from "../carga-opcional";
import { esSoloMirar } from "../solo-mirar";
import { LECTURA_DE_LA_TARJETA_S, lecturaMinimaS } from "../arranque-del-show";
import { llegarAlJuego, puntosDeEspera } from "./espera-viva/index";
import { pantallaDelShow } from "./show/enganche";
import { APARTAR, REPONER } from "./tapa-la-sala";

/**
 * La tarjeta de "cómo se juega", antes de que arranque el juego.
 *
 * Grande, para que la lea la sala entera en el proyector: el nombre del juego,
 * la regla en una línea corta y una línea de honestidad, que el ganador ya
 * salió del número público y el juego solo lo cuenta. Se agregó el 4 de
 * octubre de 2026, y va con la regla de los juegos: los primeros segundos son
 * para llamar la atención de una sala que, entre el clic y "todos mirando",
 * está hablando (docs/juegos.md).
 *
 * Sale en los sorteos de verdad y en las demos. La escena fija de `?pose=`,
 * la de los auditores y las capturas, no pasa por acá, y con `?instant=1` o
 * con movimiento reducido no hay show. No suena por su cuenta: la música del
 * juego arranca con ella.
 */
/** Lo que dura la lectura; sale del total elegido. La cuenta va después y se suma. Vive en `arranque-del-show.ts`. */
export const CARD_SECONDS = LECTURA_DE_LA_TARJETA_S;
/** Lo más que se queda, pasado su tiempo, esperando a que el juego se vea: lo que se espera al 3D y, si no llegó, al que va en su lugar. */
const SIN_JUEGO_MS = TOPE_DEL_3D + TOPE_DEL_PLAN;
/** A los cuántos ms de terminada dice que falta poco, si el juego todavía no se ve. */
const YA_CASI_MS = 1_200;

/** El nombre de cada juego, el mismo del selector. */
export const NOMBRE: Partial<Record<Game, string>> = {
  race: "jgRaceN", luz: "jgLuzN", trompo: "jgTroN", pinata: "jgPinN", oruro: "jgOruN",
  tombola: "jgTomN", wheel: "jgWheelN", teleferico: "jgTelN", pasanaku: "jgPasN", stellar: "jgStellarN",
  sapo: "jgSapoN", quien: "jgQuienN", ledger: "jgLedgerN", rockets: "jgRocketsN", totora: "jgTotN",
  chovena: "jgChoN", trueque: "jgTruequeN", salar: "jgSalarN",
};

/** La regla de cada uno, en una línea corta: qué mirar y quién gana. */
export const REGLA: Partial<Record<Game, string>> = {
  race: "gcRace", luz: "gcLuz", trompo: "gcTrompo", pinata: "gcPinata", oruro: "gcOruro",
  tombola: "gcTombola", wheel: "gcWheel", teleferico: "gcTeleferico", pasanaku: "gcPasanaku", stellar: "gcStellar",
  sapo: "gcSapo", quien: "gcQuien", ledger: "gcLedger", rockets: "gcRockets", totora: "gcTotora",
  chovena: "gcChovena", trueque: "gcTrueque",
};

/** La regla cuando el resultado es un orden: quién recibe el turno 1, sin ganadores ni premios. */
export const REGLA_ORDEN: Partial<Record<Game, string>> = {
  race: "gcRaceOrden", salar: "gcRaceOrden", wheel: "gcWheelOrden", chovena: "gcChovenaOrden", guajojo: "gcGuajojoOrden",
};

/**
 * Los que cuentan cada premio en pantalla, con su regla en plural. Los demás
 * cuentan el primero y muestran a todos en el cartel final, y la tarjeta lo
 * dice: con tres premios, "gana el último que sigue bailando" era mentira para
 * el segundo y el tercero.
 */
export const VARIOS: Partial<Record<Game, string>> = { sapo: "gcSapoMany", pinata: "gcPinataMany", quien: "gcQuienMany", teleferico: "gcTelefericoMany", chovena: "gcChovenaMany", trueque: "gcTruequeMany", trompo: "gcTrompoMany", salar: "gcRaceMany" };

/**
 * La regla cuando hay tantos premios como personas, en los que ahí cuentan otra cosa: en el Guajojó la noche va hasta la última
 * persona en vela y quien se duerme antes también se lleva el suyo, así que "ganan quienes se quedan en vela" no era verdad.
 */
export const PARA_TODOS: Partial<Record<Game, string>> = { guajojo: "gcGuajojoTodos" };

/**
 * Las reglas de varios premios que hablan del primero, y su frase para un juego que no lo reparte: con premios iguales, después
 * de dos juegos de a uno, los que faltan son los lugares 3 en adelante.
 */
export const SIN_EL_PRIMERO: Readonly<Record<string, string>> = {
  gcGuajojoTodos: "gcGuajojoTodosSinPrimero", gcToborochiMany: "gcToborochiManySinPrimero", gcWheelPodio: "gcWheelPodioSinPrimero",
};

/**
 * La regla de cada juego en una ronda del stand: quién sale. Ahí nadie gana ni se lleva un premio y no hay número público.
 * Cubre los que estuvieron en el selector y la tómbola. Un juego que no
 * esté acá (solo abre con `?demo=`) cae a una línea general (`gcStandGeneral`).
 */
export const REGLA_STAND: Partial<Record<Game, string>> = {
  race: "gcStandRace", salar: "gcStandRace", chovena: "gcStandChovena", trompo: "gcStandTrompo", pinata: "gcStandPinata", oruro: "gcStandOruro",
  wheel: "gcStandWheel", teleferico: "gcStandTeleferico", sapo: "gcStandSapo", guajojo: "gcStandGuajojo", toborochi: "gcStandToborochi",
  bolillas: "gcStandBolillas", tombola: "gcStandTombola",
};

/** Los que cuentan a cada persona que sale, en una ronda del stand. Los demás cuentan a la primera y suman la nota general. */
export const VARIOS_STAND: Partial<Record<Game, string>> = {
  sapo: "gcStandSapoMany", teleferico: "gcStandTelefericoMany", chovena: "gcStandChovenaMany", guajojo: "gcStandGuajojoMany", toborochi: "gcStandToborochiMany", trompo: "gcStandTrompoMany",
  bolillas: "gcStandBolillasMany", pinata: "gcStandPinataMany",
};

/** Los que tienen captura en public/juegos, para el fondo. */
const CAPTURA = new Set<Game>(["race", "chovena", "luz", "trompo", "pinata", "oruro", "tombola", "wheel", "teleferico", "pasanaku", "stellar", "sapo", "quien", "trueque", "salar"]);

/**
 * Las claves de texto de un juego: las de la tabla y, para los del kit, las de
 * la convención (`clavesDe`): `jg<Id>N`, `gc<Id>` y `gc<Id>Many`.
 */
export const claveNombre = (g: Game): string => NOMBRE[g] ?? clavesDe(g).nombre;
export const claveRegla = (g: Game): string => REGLA[g] ?? clavesDe(g).regla;
/**
 * La regla con varios premios del juego, solo si tiene su texto en el idioma de ahora. El catálogo del kit la
 * supone por convención (`gc<Juego>Many`) pero no la exige: con una que no existe, la sala leía la clave cruda
 * ("gcRaceMany") en letra grande, la carrera con dos premios o más entre ellas. Sin ella, la tarjeta cae a la regla
 * de siempre con la nota general de varios premios (`gcPrizesNote`).
 */
const claveVarios = (g: Game, alcanzaParaTodos: boolean): string | undefined => {
  const clave = (alcanzaParaTodos ? PARA_TODOS[g] : undefined) ?? VARIOS[g] ?? (entradaDe(g) ? clavesDe(g).varios : undefined);
  return clave !== undefined && typeof T[getLang()][clave] === "string" ? clave : undefined;
};
const tieneCaptura = (g: Game): boolean => CAPTURA.has(g) || entradaDe(g)?.captura === true;
/** Los que salieron del selector sin una captura chica. */
const SIN_CHICA = new Set<Game>(["luz", "tombola", "pasanaku", "stellar", "quien", "trueque"]);
/** La captura del fondo: la chica, porque va tan borrosa que no se nota, y pesa la cuarta parte justo cuando el juego está bajando. */
export const fondoDe = (g: Game): string => `/juegos/${SIN_CHICA.has(g) ? g : `portada/${g}-360`}.webp`;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

export interface GameCard {
  /** Se cumple cuando pasó el tiempo de la tarjeta, o antes si alguien la saltó. */
  ready: Promise<void>;
  /** La saca, con un fundido corto. Se puede llamar varias veces. */
  hide: () => void;
  /**
   * Cambia el juego que anuncia, sin reiniciar su tiempo: si el motor nuevo no arrancó, se juega otro. `motorNuevo`:
   * si lo juega el motor nuevo; sin decirlo, el de antes del cambio.
   */
  update: (game: Game, motorNuevo?: boolean) => void;
}

/**
 * La regla de la ruleta cuando da varios premios en un solo giro: con el motor nuevo, fuera del stand y de un orden, y con
 * varios premios entre más personas. Con una flecha por premio, una luz para cada uno, y si no alcanzan, tres para los tres
 * primeros. Cuenta las flechas como la rueda (`wheel.ts`): si el show da un solo premio (`juntos` en falso, el celular de
 * quien mira en el sorteo normal), ninguna de las dos: la de siempre.
 */
function reglaDeLaRueda(game: Game, people: number, prizes: number, orden: boolean, stand: boolean, motorNuevo: boolean, juntos: boolean): string | undefined {
  if (game !== "wheel" || orden || stand || !motorNuevo || (juntos ? flechasDeLaRuleta(prizes, people, false) : 1) < 2) return undefined;
  return flechasDeLaRuleta(prizes, people, false) >= prizes ? "gcWheelMany" : "gcWheelPodio";
}

/**
 * La regla de la ruleta en un aparato sin WebGL: ahí el show es el mundo en una imagen (`games/mundo`), donde no hay rueda ni luz y la
 * gente va saliendo. Con el motor anterior, en un orden y en el stand, la que ya tiene.
 */
function reglaSinRueda(game: Game, prizes: number, orden: boolean, stand: boolean, motorNuevo: boolean): string | undefined {
  if (game !== "wheel" || orden || stand || !motorNuevo || hasWebGL()) return undefined;
  return prizes > 1 ? "gcWheelMundoMany" : "gcWheelMundo";
}

/**
 * La regla de un juego para el sorteo que se está armando, la que promete la vitrina de juegos (#626) antes de sellar: en un
 * orden de turnos, quién recibe el turno 1; con varios premios, la de varios si el juego la tiene; si no, la de siempre. Cuando
 * los premios van de a uno, la vitrina la llama con un premio (un lugar por show) y sale la regla de ese lugar, la misma que la
 * tarjeta del show. En el stand (`stand`), la de quién sale, la misma que la tarjeta de la ronda (`caja`).
 */
export function claveReglaDelSorteo(game: Game, people: number, prizes: number, orden: boolean, stand = false): string {
  if (orden) return REGLA_ORDEN[game] ?? "gcOrdenGeneral";
  // En el stand nadie gana: con varios que salen, la de varios si el juego la tiene; si no, la de la ronda o la general.
  if (stand) return (prizes > 1 ? VARIOS_STAND[game] : undefined) ?? REGLA_STAND[game] ?? "gcStandGeneral";
  const sinRueda = reglaSinRueda(game, prizes, orden, stand, !esElMotorAnterior());
  if (sinRueda) return sinRueda;
  const reglaRueda = game === "wheel" && prizes > 1
    ? reglaDeLaRueda(game, people, prizes, false, false, motorNuevoDeLaHerramienta(), true)
    : undefined;
  const varios = prizes > 1 ? (reglaRueda ?? claveVarios(game, prizes >= people)) : undefined;
  return varios ?? claveRegla(game);
}

/**
 * Si la ruleta se juega con el motor nuevo: la misma regla que el resto de la herramienta (`state.ts` y `games/engine.ts`),
 * WebGL y `?motor=clasico`. Sin dirección (pruebas de Node) manda solo WebGL.
 */
const motorNuevoDeLaHerramienta = (): boolean => !esElMotorAnterior() && hasWebGL();
const esElMotorAnterior = (): boolean => typeof location !== "undefined" && motorPedido(new URLSearchParams(location.search), location.hostname) === "clasico";

/**
 * El show de un solo lugar de un sorteo con varios (issue #630): su número de lugar, de cuántos premios es el sorteo y
 * quiénes ganaron los premios que ya se vieron. La tarjeta dice Premio 2 de 3 con el premio, y los nombra en chico.
 */
export interface PlacaDelLugar {
  lugar: number;
  total: number;
  /** Los últimos que ganaron, los que la tarjeta nombra (dos como mucho). */
  yaGanaron: readonly string[];
  /** Cuántos más ganaron antes de esos, que la tarjeta cuenta sin nombrar (y 3 más). */
  masYaGanaron?: number;
  /**
   * El show es de varios premios juntos (#809), y este es el de cada uno que gana, en orden. La tarjeta dice cuántos ganan en este
   * juego y qué se sortea. `lugar` no cuenta.
   */
  premios?: readonly string[];
  /** En este juego no se sortea el primer premio: la regla no lo nombra (`SIN_EL_PRIMERO`). */
  sinElPrimero?: boolean;
}

/** Los premios de un show con varios, cortos para la tarjeta: cada uno una vez, con cuántos hay si son más, y hasta cuatro. */
export function premiosDeLaTarjeta(premios: readonly string[]): { lista: string[]; mas: number } {
  const cuantos = new Map<string, number>();
  for (const p of premios) if (p.trim()) cuantos.set(p.trim(), (cuantos.get(p.trim()) ?? 0) + 1);
  const todos = [...cuantos].map(([p, n]) => (n > 1 && cuantos.size > 1 ? `${p} x${n}` : p)), van = todos.slice(0, todos.length > 4 ? 3 : 4);
  return { lista: van, mas: [...cuantos.values()].slice(van.length).reduce((s, n) => s + n, 0) };
}

/** El contenido de la tarjeta para un juego. */
function caja(game: Game, people: number, prizes: number, premio = "", orden = false, stand = false, motorNuevo = true, encadena = true, placa?: PlacaDelLugar): string {
  const L = T[getLang()];
  // En el stand nadie gana ni hay premios: la regla dice quién sale (un orden de turnos no existe ahí).
  const enElStand = stand && !orden;
  // El lugar del show, con su número (el del comprobante) y el premio. Nunca en un orden ni en el stand.
  const deLugar = placa && placa.total > 1 && !orden && !enElStand ? placa : null;
  const juntos = deLugar?.premios ? premiosDeLaTarjeta(deLugar.premios) : null;
  // La regla es la de este show: con los premios de a uno el show juega un solo lugar, así que manda `prizes` (1) y no
  // el total del sorteo. El rótulo de abajo dice de cuántos premios es el sorteo y cuál es este lugar.
  const varios = !orden && prizes > 1
    ? enElStand
      ? VARIOS_STAND[game]
      : reglaSinRueda(game, prizes, orden, stand, !esElMotorAnterior()) ?? reglaDeLaRueda(game, people, prizes, orden, stand, motorNuevo, encadena) ?? claveVarios(game, prizes >= people)
    : undefined;
  // Lo único que la tarjeta suma a la regla: con varios premios, en un juego que cuenta solo el primero, que el
  // cartel del final los muestra a todos. El pelotón, las tandas, la clasificatoria y cuántas personas y premios son
  // se fueron (regla de letra, 26 de octubre de 2026): la sala los ve en el juego, y la tarjeta se lee en tres segundos.
  const nota = enElStand ? L.gcStandNota : L.gcPrizesNote;
  // Con varios premios juntos, cuántos ganan ya lo dice el renglón de los premios.
  const extras = [!orden && prizes > 1 && !varios && !juntos ? nota(prizes) : ""].filter(Boolean);
  const regla = orden ? REGLA_ORDEN[game] ?? "gcOrdenGeneral" : varios ?? reglaSinRueda(game, prizes, orden, stand, !esElMotorAnterior()) ?? (enElStand ? REGLA_STAND[game] ?? "gcStandGeneral" : claveRegla(game));
  const dicha = deLugar?.sinElPrimero ? SIN_EL_PRIMERO[regla] ?? regla : regla;
  // La línea de abajo no se ve (styles.css) pero la lee el lector de pantalla: en el stand no hay número público.
  const honesta = orden ? "gcHonestOrden" : enElStand ? "standBanda" : "gcHonest";
  if (juntos) premio = L.losPremios(juntos.lista, juntos.mas);
  const rotuloPremio = juntos ? L.gananEnEsteJuego(deLugar?.premios?.length ?? prizes) : deLugar ? L.premioDeTotal(deLugar.lugar, deLugar.total) : t("cortinaSe");
  const ya = deLugar && deLugar.yaGanaron.length ? `<p class="gc-ya">${esc(L.yaGanaron(deLugar.yaGanaron, deLugar.masYaGanaron ?? 0))}</p>` : "";
  return (
    `<p class="gc-kicker">${esc(t("gcKicker"))}</p>` +
    `<h2 class="gc-nombre" id="gc-nombre"><span>${esc(t(claveNombre(game)))}</span></h2>` +
    `<p class="gc-regla" id="gc-regla">${esc(t(dicha))}</p>` +
    extras.map((x) => `<p class="gc-extra">${esc(x)}</p>`).join("") +
    // Qué se sortea, con el nombre que le puso quien organiza: la tarjeta decía
    // "1 premio" sin decir cuál (revisión del experto en sorteos).
    (premio || deLugar
      ? orden
        ? `<p class="gc-premio gc-orden"><span>${esc(t("cortinaSeOrden"))}</span></p>`
        : `<p class="gc-premio"><span>${esc(rotuloPremio)}</span>${premio ? ` ${esc(premio)}` : ""}</p>`
      : "") +
    ya +
    `<p class="gc-honesta" id="gc-honesta">${esc(t(honesta))}</p>`
  );
}

/**
 * Muestra la tarjeta. Queda arriba hasta que aparece el estadio, para que entre
 * la tarjeta y el primer cuadro no se vea la página.
 */
/**
 * `cuenta` son los segundos de "¡Cuenten conmigo!" (cero, sin cuenta) y `sonar`
 * suena en cada número: los decide quien llama, así la tarjeta no depende del
 * estado ni del sonido y se puede probar sola.
 *
 * `espera`: la tarjeta sale antes de que el sorteo quede grabado, mientras se
 * graba (con cuenta, unos siete segundos). Hasta el 21 de octubre de 2026 la
 * sala miraba primero la cortina de "Grabando el sorteo…" y recién después la
 * tarjeta, una cosa detrás de la otra: unos quince segundos de "Lanzar el
 * sorteo" al juego, en cada premio (evaluación crítica de experiencia,
 * hallazgo 3). Ahora la tarjeta se lee mientras tanto, con esa línea arriba;
 * la cuenta de la sala y el juego esperan a que la promesa se cumpla, y la
 * barra se detiene mientras. La tarjeta no dice quién ganó: el ganador se
 * sigue mostrando después de grabarlo. Si grabar falla, quien llama la cierra.
 */
export function showGameCard(
  game: Game,
  people: number,
  prizes: number,
  cuenta = 0,
  sonar?: (n: number) => void,
  premio = "",
  espera?: Promise<unknown>,
  orden = false,
  /** La línea de arriba mientras tanto: desde que el juego no espera la grabación, la del número que llega. */
  textoDeEspera = "cortinaNumero",
  /** Una ronda del stand: la regla dice quién sale, no quién gana (`REGLA_STAND`). */
  stand = false,
  /** Si lo juega el motor nuevo: con el de antes, la ruleta gira una sola vez aunque haya varios premios. */
  motorNuevo = true,
  /** Si el show da todos los premios juntos (`hayCadenaEnElShow`): el celular de quien mira en el sorteo normal, no. */
  encadena = true,
  /** El show de un solo lugar de un sorteo con varios (issue #630): Premio 2 de 3 y quienes ya ganaron. */
  placa?: PlacaDelLugar,
): GameCard {
  let motor = motorNuevo;
  const el = document.createElement("div");
  el.className = "game-card";
  // Un diálogo de verdad para el lector de pantalla: se anuncia porque el foco
  // entra, con su título y su regla.
  el.setAttribute("role", "dialog");
  // En la repetición la equis va afuera de la tarjeta, y lo de atrás ya no se lee.
  if (document.body.dataset.repitiendo === undefined) el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-labelledby", "gc-nombre");
  el.setAttribute("aria-describedby", "gc-regla gc-honesta");
  const total = CARD_SECONDS + cuenta;
  el.style.setProperty("--gc-ms", `${total * 1000}ms`);
  const fondo = (g: Game): void => {
    el.dataset.juego = g;
    if (tieneCaptura(g)) el.style.setProperty("--gc-img", `url("${fondoDe(g)}")`);
    else el.style.removeProperty("--gc-img");
  };
  fondo(game);
  el.innerHTML =
    `<div class="gc-fondo" aria-hidden="true"></div>` +
    (espera
      ? `<p class="gc-graba" role="status"><span>${esc(t(textoDeEspera))}</span>${puntosDeEspera(game)}</p>`
      : "") +
    `<div class="gc-caja">${caja(game, people, prizes, premio, orden, stand, motor, encadena, placa)}</div>` +
    // En la vista de espectador no hay Saltar: saltada mientras se graba, largaba sin la cuenta y antes que la sala.
    (esSoloMirar() ? "" : `<button class="gc-saltar" type="button">${esc(t("skip"))}</button>`) +
    `<div class="gc-barra" aria-hidden="true"><i></i></div>`;
  document.body.appendChild(el);
  /** Las tres imágenes del principio, si el juego las tiene. Bajan con él: si no llegan a tiempo, queda la regla en grande. */
  const conImagenes = (g: Game): void => {
    const c = el.querySelector(".gc-caja");
    // La marca es de este contenido: con otro juego puesto encima, las de antes ya no sirven.
    const suya = c?.firstElementChild;
    if (c) void cargaOpcional(import("../games/vineta/principio-vista").then((m) => m.ponerPrincipio(c, { juego: g, premios: Math.max(prizes, placa?.total ?? 1), orden, stand }, showDeNoche(), () => c.firstElementChild === suya)));
  };
  conImagenes(game);
  // Con la pantalla del mundo (`show/`), la misma tarjeta con la cara nueva. Sus tiempos no cambian.
  pantallaDelShow()?.tarjeta(el, premio, placa?.premios);
  // Si la espera era el viaje en micro, el micro se va y deja ver la tarjeta, que ya está puesta y contando.
  llegarAlJuego();
  // El foco a la tarjeta: con el foco en un botón de atrás, Enter o espacio
  // para saltarla también lo apretaban.
  el.querySelector<HTMLButtonElement>(".gc-saltar")?.focus({ preventScroll: true });
  // Sin la barra de la página asomando al costado, como en el estadio.
  const overflowAntes = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  /** Cuándo abrió, en el reloj monótono: la hora fija del ancla se mide contra esto. */
  const abierta = performance.now();
  let resolver: () => void = () => {};
  const ready = new Promise<void>((r) => (resolver = r));
  let listo = false;
  const pasos: number[] = [];
  let reloj = 0;
  const terminar = (): void => {
    if (listo) return;
    listo = true;
    clearTimeout(reloj);
    for (const p of pasos) clearTimeout(p);
    resolver();
  };

  // "¡Cuenten conmigo!": la regla se apaga y la sala cuenta 3, 2, 1 en voz alta.
  // `desde` es cuándo sale el primer número, en milisegundos desde ahora.
  const numero = ((): HTMLElement | null => {
    if (cuenta <= 0) return null;
    const nodo = document.createElement("div");
    nodo.className = "gc-cuenta";
    nodo.setAttribute("aria-live", "assertive");
    nodo.innerHTML = `<p class="gc-cuenta-t">${esc(t("gcCuenta"))}</p><p class="gc-cuenta-n"></p>`;
    el.appendChild(nodo);
    return nodo.querySelector<HTMLElement>(".gc-cuenta-n");
  })();
  const contar = (desde: number): void => {
    for (let i = 0; i < cuenta; i++) {
      pasos.push(window.setTimeout(() => {
        if (listo || !numero) return;
        el.classList.add("gc-contando");
        numero.textContent = String(cuenta - i);
        numero.classList.remove("gc-pum");
        void numero.offsetWidth; // para que la animación vuelva a empezar
        numero.classList.add("gc-pum");
        sonar?.(cuenta - i);
      }, desde + i * 1000));
    }
  };

  // Sin espera, todo cuenta desde ya: la lectura y después la cuenta. Con
  // espera, la cuenta arranca cuando pasaron la lectura y la espera; saltarla
  // mientras se graba va directo al juego apenas queda grabado.
  let saltada = false;
  let grabado = !espera;
  let tope = 0;
  const saltar = (): void => {
    if (esSoloMirar()) return;
    if (grabado) terminar();
    else saltada = true;
  };
  if (!espera) {
    reloj = window.setTimeout(terminar, total * 1000);
    contar(CARD_SECONDS * 1000);
  } else {
    let leida = false;
    /** La hora fija (reloj monótono, ms) en que termina la tarjeta, si la sala va con horario y alcanza para leer. */
    let fin: number | null = null;
    const seguir = (): void => {
      if (listo || !leida || !grabado) return;
      if (saltada) {
        terminar();
        return;
      }
      // Con hora fija la cuenta cae justo antes de ella; sin hora, 3, 2, 1 desde ahora.
      const falta = fin !== null ? Math.max(0, fin - performance.now()) : cuenta * 1000;
      reloj = window.setTimeout(terminar, falta);
      contar(Math.max(0, falta - cuenta * 1000));
      clearTimeout(tope);
      tope = window.setTimeout(hide, falta + SIN_JUEGO_MS);
    };
    const lectura = window.setTimeout(() => {
      leida = true;
      // La barra se detiene donde termina la lectura hasta que quede grabado.
      if (!grabado) el.classList.add("gc-esperando");
      seguir();
    }, CARD_SECONDS * 1000);
    pasos.push(lectura);
    void espera.then(
      (valor) => {
        grabado = true;
        el.querySelector(".gc-graba")?.remove();
        el.classList.remove("gc-esperando");
        // La sala con horario (`arranque-del-show.ts`): el resultado trae la hora en que arranca el juego. Si deja
        // lectura de sobra y la cuenta todavía no tenía que empezar, la tarjeta termina a esa hora: la lectura dura hasta
        // la cuenta. Si abrió con poca lectura por delante o el resultado llegó tarde, lee y cuenta como siempre.
        const pedida = (valor as { terminaEn?: unknown } | undefined)?.terminaEn;
        if (typeof pedida === "number" && !saltada) {
          const cuentaEn = pedida - cuenta * 1000;
          if (cuentaEn - abierta >= lecturaMinimaS() * 1000 && cuentaEn >= performance.now()) {
            fin = pedida;
            clearTimeout(lectura);
            leida = false;
            pasos.push(window.setTimeout(() => {
              leida = true;
              seguir();
            }, cuentaEn - performance.now()));
            return;
          }
        }
        // Saltada mientras se grababa: ya no hace falta esperar la lectura.
        if (saltada) leida = true;
        seguir();
      },
      () => undefined,
    );
  }

  let ido = false;
  function hide(): void {
    if (ido) return;
    ido = true;
    terminar();
    obs.disconnect();
    clearTimeout(tope);
    removeEventListener("keydown", tecla, true);
    // Fuera del árbol de accesibilidad durante el fundido: si no, el diálogo
    // le tapa al lector las primeras frases del juego.
    el.inert = true;
    // Si el estadio ya está arriba, la barra la maneja él.
    if (stadium?.style.display !== "block") document.body.style.overflow = overflowAntes;
    el.classList.add("gc-fuera");
    setTimeout(() => el.remove(), 220);
  }

  // Se va sola cuando aparece el estadio, y como mucho lo que se espera a un
  // juego después de su tiempo, por si no llegara a mostrarse.
  const stadium = document.getElementById("stadium");
  const obs = new MutationObserver(() => {
    if (listo && stadium?.style.display === "block") hide();
  });
  if (stadium) obs.observe(stadium, { attributes: true, attributeFilter: ["style"] });
  void ready.then(() => {
    if (stadium?.style.display === "block") hide();
    // El juego todavía baja (internet lento): la cuenta ya terminó, y en lugar de un 1 quieto se lee que falta poco.
    else window.setTimeout(() => {
      if (ido || el.querySelector(".gc-graba")) return;
      el.classList.remove("gc-contando");
      // Ya no hay nada que saltar.
      el.querySelector(".gc-saltar")?.remove();
      el.insertAdjacentHTML("beforeend", `<p class="gc-graba" role="status"><span>${esc(t("cortinaNumero"))}</span>${puntosDeEspera(game)}</p>`);
    }, YA_CASI_MS);
  });
  // Con espera, el tope corre recién con la cuenta (`seguir`); mientras tanto,
  // uno largo, más que lo que se insiste en grabar, por si nadie la cerrara.
  tope = window.setTimeout(hide, total * 1000 + (espera ? 120_000 : SIN_JUEGO_MS));

  // Saltarla: el botón, un toque en la tarjeta o Enter, espacio o Escape. La
  // tecla no sigue de largo: ni hace scroll ni aprieta otra cosa, ni cierra la
  // espera en grande que queda debajo mientras se graba.
  const tecla = (e: KeyboardEvent): void => {
    // Con el show en chico (`show-en-chico.ts`) el teclado es de la página.
    if ((e.key !== "Enter" && e.key !== " " && e.key !== "Escape") || document.body.dataset.showChico) return;
    // El botón del sonido está adentro de la tarjeta: con el foco en él, Enter y espacio lo aprietan a él.
    if (e.key !== "Escape" && e.target instanceof Element && e.target.closest("#st-sound")) return;
    e.preventDefault();
    e.stopPropagation();
    saltar();
  };
  addEventListener("keydown", tecla, true);
  el.addEventListener("click", saltar);
  // Quien vuelve a la página puede recorrerla y usar el teclado aunque el número todavía no haya llegado. La tarjeta sigue, sin verse, hasta que la saque el juego.
  el.addEventListener(APARTAR, () => {
    el.style.display = "none";
    removeEventListener("keydown", tecla, true);
    if (stadium?.style.display !== "block") document.body.style.overflow = overflowAntes;
    saltar();
  });
  // Volvió a pedir la espera antes de que llegara el número: la tarjeta sigue como si no se hubiera ido, con su cuenta.
  el.addEventListener(REPONER, () => {
    if (ido || listo) return;
    saltada = false;
    el.style.display = "";
    document.body.style.overflow = "hidden";
    addEventListener("keydown", tecla, true);
  });

  const update = (g: Game, motorNuevo = motor): void => {
    motor = motorNuevo;
    const c = el.querySelector(".gc-caja");
    // Las medidas de la tarjeta con imágenes son de las suyas: el otro juego puede no tenerlas.
    c?.classList.remove("gc-con-principio");
    if (c) c.innerHTML = caja(g, people, prizes, premio, orden, stand, motor, encadena, placa);
    fondo(g);
    conImagenes(g);
    pantallaDelShow()?.tarjeta(el, premio, placa?.premios);
  };
  return { ready, hide, update };
}
