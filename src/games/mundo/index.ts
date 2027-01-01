import { $ } from "../../dom";
import { getLang, setPickSeed, T, t as frase } from "../../i18n";
import { musicBreath, musicCue, startMusic, stopMusic } from "../../music";
import { beep, callarEfectos, fanfare, note, sonidoDelJuego } from "../../sound";
import { avisarMomento } from "../../ui/show/momentos";
import { paceFactor, setGameLength, skipMotion, takeShowGate, type Beacon, type Game } from "../../state";
import { caraDelShow } from "../cara";
import { darLosPasos, Repartidor } from "../cuadros-parejos";
import { PASO_S, anotarCierre, avisarCorona, horarioPedido, relojDelShow, tomarHorario } from "../en-hora";
import { registerSkip, releaseScreen, takeOverScreen, WINNER_HOLD, winnersLabel } from "../overlay";
import { sembrar, semillaDe } from "../pixi/kit/azar";
import { ANTES_DE_GANAR } from "../pixi/kit/guion";
import { cuadroOCierre } from "../pixi/cuadro-seguro";
import { tiemposDelGolpe } from "../pixi/foco";
import { showDeNoche } from "../tema-del-show";
import { topeDelPlan } from "../tope-del-3d";
import { precargarRonda, rondaDelJuego } from "./de-los-juegos";
import { dudanEn } from "./ronda";
import { crearMundo, precargarImagen } from "./vista";

/** Baja lo que el mundo de este juego necesita, antes de que haga falta: su imagen y su plan, si lo tiene aparte. */
export function precargarMundo(juego: Game, oscuro: boolean): void {
  precargarImagen(juego, oscuro);
  void precargarRonda(juego);
}

/**
 * El show en un navegador sin WebGL, o donde el 3D no llegó a bajar: el mundo del juego en una imagen, con las personas de la
 * lista adentro, hasta que queda quien ganó (`vista.ts`). Cumple el contrato de `docs/juegos.md` como cualquier juego: recibe a
 * quien ganó ya elegido, llama a `done` siempre, sale todo de la ronda (nada de `Math.random`), respeta el mudo, el movimiento
 * reducido, la duración elegida, la tarjeta de cómo se juega y la hora fija de la sala (`en-hora.ts`), así también se ve en el
 * celular de quien mira.
 *
 * `dura`: lo que dura el juego de la sala, con quien ganó a la vista, en segundos, si la sala lo está jugando. Los juegos sin su plan
 * aparte llevan acá una ronda que con poca gente es mucho más corta: va más despacio, y corona a la vez que la sala y no antes.
 */
export async function mundoShow(game: Game, nombres: string[], ganadores: readonly number[], beacon: Beacon, done: () => void, dura = 0): Promise<void> {
  if (skipMotion()) {
    done();
    return;
  }
  const semilla = semillaDe(beacon.randomness);
  const rng = sembrar(semilla);
  setPickSeed(rng);
  // Lo que se espera el plan sale de lo que falta para la hora de la sala. El horario se toma recién después: la hora que se
  // corrige o el cierre que se pide en esa espera (`en-hora.ts`) no se pierden.
  const ronda = await rondaDelJuego(game, nombres, ganadores, beacon, rng, topeDelPlan(horarioPedido()));
  const conHora = tomarHorario();
  const F = tiemposDelGolpe(ronda.arco, ronda.golpeEn);
  setGameLength(ronda.duracion, WINNER_HOLD + F.placa, ronda.normal);
  const ritmo = Math.max(paceFactor(), (dura - WINNER_HOLD - F.placa) / ronda.duracion);

  const estadio = $("stadium"), lienzo = $("race-canvas"), relator = $("commentary"), lector = $("commentary-sr");
  const oscuro = showDeNoche();
  relator.textContent = lector.textContent = "";
  relator.classList.remove("grito");
  $("st-round").textContent = `${frase("seed")} ${beacon.round}`;
  lienzo.style.visibility = "hidden";
  for (const k of ["cartel", "mitad", "arranco", "corona", "retenido"]) delete lienzo.dataset[k];
  estadio.dataset.motor = "mundo";
  estadio.dataset.juego = game;
  const mundo = crearMundo(estadio, { juego: game, nombres, ganadores, oscuro, semilla, ...(ronda.pinta ? { pinta: ronda.pinta } : {}), ...(ronda.duermen ? { duermen: true } : {}) });
  mundo.poner({ siguen: ronda.siguen(0) });
  startMusic(parseInt(beacon.randomness.slice(8, 16), 16));
  sonidoDelJuego(game, false);

  let t = 0, espera = 0, linea = 0, quedaban = ronda.siguen(0).length;
  let coronado = false, respiro = false, muerto = false, raf = 0;
  const alCerrar: (() => void)[] = [];
  const cerrar = (): void => {
    if (muerto) return;
    muerto = true;
    cancelAnimationFrame(raf);
    for (const f of alCerrar) f();
    mundo.soltar();
    lienzo.style.visibility = "";
    delete estadio.dataset.motor;
    releaseScreen();
    estadio.style.display = "none";
    document.body.style.overflow = "";
    registerSkip(null);
    setPickSeed(null);
    stopMusic();
    $("sec-draw").scrollIntoView({ behavior: "smooth", block: "start" });
    done();
  };
  const decir = (texto: string, pide: number, palabra = false): void => {
    // El golpe de la música es solo de la corona, como en el guion de los juegos en 3D.
    const calor = coronado ? pide : Math.min(ANTES_DE_GANAR, pide);
    relator.textContent = palabra ? "" : texto;
    if (palabra) {
      // La palabra de la sala: grande en la escena, y dicha al lector de pantalla, que no ve la escena.
      mundo.palabra(texto);
      lector.textContent = texto;
      musicCue(calor);
      return;
    }
    relator.animate?.([{ transform: "translateX(-50%) scale(0.8)" }, { transform: "translateX(-50%) scale(1)" }], { duration: 240, easing: "ease-out" });
    musicCue(calor);
  };
  const coronar = (): void => {
    if (coronado) return;
    coronado = true;
    decir(T[getLang()].cWin(winnersLabel(nombres, ganadores), ganadores.length > 1), 1);
    mundo.coronar();
    fanfare();
    lienzo.dataset.corona = String(Date.now());
    avisarCorona();
    // Quienes acompañan el show (la música, el celular de quien mira) se enteran acá, con todos los nombres, igual que con los juegos en 3D.
    if (caraDelShow()) avisarMomento("golpe", { nombres: ganadores.map((i) => nombres[i] ?? "") });
  };
  /** Un paso del juego. Lo que se ve es función de `t`: saltar da lo mismo que llegar mirando. */
  const paso = (dt: number): void => {
    if (muerto) return;
    t += dt;
    if (!respiro && t >= ronda.duracion - 0.4 / ritmo) {
      respiro = true;
      musicBreath();
    }
    // Si se acumulan (el show se pone al día), se dice la última.
    let decirla: (typeof ronda.lineas)[number] | null = null;
    for (let l = ronda.lineas[linea]; l && l.t <= t; l = ronda.lineas[++linea]) decirla = l;
    if (t < ronda.duracion) {
      if (decirla) decir(typeof decirla.texto === "function" ? decirla.texto() : decirla.texto, decirla.calor, decirla.palabra);
      const quedan = ronda.siguen(t).length;
      // Salir suena igual para todos: un solo tono suave que baja.
      if (quedan < quedaban) beep(note(4), 0.16, "sine", 0.05);
      quedaban = quedan;
      return;
    }
    if (!espera && ronda.espera) decir(ronda.espera, 0.3);
    espera += dt * ritmo;
    if (espera >= F.golpe) coronar();
    if (espera >= WINNER_HOLD + F.placa) cerrar();
  };
  const saltar = (): void => {
    if (coronado || muerto) return;
    t = ronda.duracion;
    espera = F.golpe;
    linea = ronda.lineas.length;
    coronar();
  };

  const reloj = conHora ? relojDelShow(conHora.horario, { ritmo, avisos: conHora.avisos, callar: callarEfectos, aSuTiempo: true }) : null;
  if (reloj) {
    const visible = (): void => (document.hidden ? reloj.esconder(performance.now()) : reloj.mostrar(performance.now()));
    document.addEventListener("visibilitychange", visible);
    alCerrar.push(() => document.removeEventListener("visibilitychange", visible));
  }
  anotarCierre(cerrar);
  alCerrar.push(() => anotarCierre(null));
  /** Segundos de juego hasta el golpe. La ronda de acá puede durar otra cosa que la del 3D, y el celular que se quedó atrás lo necesita (#955). */
  const faltaParaElGolpe = (): number => Math.max(0, ronda.duracion - t) + (F.golpe - espera) / ritmo;
  /** Y para que se vea quién gana, que es antes si quedan solos a la vista. */
  const faltaParaVerse = (): number => (ronda.quedanSolos !== undefined ? ronda.quedanSolos - t : faltaParaElGolpe());
  let antes = 0;
  const repartidor = new Repartidor();
  const cuadro = (now: number): void => {
    if (reloj) {
      const primero = !reloj.estado.arranco;
      reloj.cuadro(now, (d) => {
        paso(d);
        return !muerto;
      }, () => t >= ronda.decisivo, faltaParaElGolpe, (antes = 0) => (ronda.seVe ?? ronda.duracion) - t <= (PASO_S + 0.01 + antes) / ritmo, faltaParaVerse);
      if (primero) lienzo.dataset.arranco = String(Math.round(Date.now() - (performance.now() - reloj.inicioDelJuego())));
      if (reloj.estado.retenidoS > 0) lienzo.dataset.retenido = reloj.estado.retenidoS.toFixed(2);
    } else {
      if (!antes) lienzo.dataset.arranco = String(Date.now());
      darLosPasos(antes ? repartidor.pasos(now - antes, document.hidden) : [0], (d) => paso(d / ritmo));
    }
    antes = now;
    if (!muerto && t < ronda.duracion) mundo.poner({ siguen: ronda.siguen(t), adelante: ronda.adelante(t), dudan: dudanEn(ronda, t, semilla), sinContador: t >= (ronda.sinContador ?? Infinity) });
  };
  const vuelta = (now: number): void => {
    if (!muerto && cuadroOCierre(cuadro, now, cerrar) && !muerto) raf = requestAnimationFrame(vuelta);
  };
  const arrancar = (): void => {
    if (muerto) return;
    estadio.style.display = "block";
    document.body.style.overflow = "hidden";
    takeOverScreen(estadio);
    registerSkip(saltar);
    if (caraDelShow()) avisarMomento("corre");
    raf = requestAnimationFrame(vuelta);
  };
  const compuerta = takeShowGate();
  if (compuerta) void compuerta.then(arrancar);
  else arrancar();
}
