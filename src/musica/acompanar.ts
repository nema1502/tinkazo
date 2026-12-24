import { musicaRetenida, musicOn, ponerAcompanante, suenaLaDelJuego, type AcompananteDeLaMusica } from "../music";
import { roundTime } from "../protocol/quicknet-hora";
import { audio, destinoDeMezcla, hacePocoGanaron, isMuted, alCambiarElSonido, yaTocaron } from "../sound";
import { app } from "../state";
import { compas, ponerElCompas } from "../ui/espera-viva/compas";
import { alCambiarElToqueDeSellar, seTocoSellar } from "../ui/logo-a-tiempo";
import { seEstaSellando } from "../ui/modo-ui";
import type { AvisoDelShow, MomentoDelShow } from "../ui/show/momentos";
import { alCambiarLaMarcha, sorteoEnMarcha } from "../ui/sorteo-en-marcha";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "../ui/toque-que-espera";
import { llevarAlCompas, VIAJE } from "./al-compas";
import { seEstaMirando } from "./al-tocar";
import { Cama, type EstadoDeLaCama } from "./cama";
import { armarParte, armarSuelto, grabarPaleta } from "./grabar";
import { FRASES_SUAVES, GOLPE, GOLPE_SECO, golpeDe, golpesQueHay, gradosDe, HILO, PARTES, PULSO, toquecito, type NombreDeParte, type Toquecito } from "./pieza";

/**
 * La música que acompaña de punta a punta (#852): mira en qué momento está la persona y le dice a la cama (`cama.ts`) qué toca.
 *
 * Suena suave en la herramienta desde el primer toque, sube en la espera, le pasa el compás a la música del juego, y desde el golpe de
 * quien gana hasta cerrar el resultado festeja. No decide nada del sorteo ni muestra nada. Con el sonido apagado no graba ni arma nada.
 * Baja aparte y se graba de a poco mientras se arma la lista, para que en el sorteo esté lista.
 */

/** Lo que hay que saber para elegir qué suena. */
export interface Situacion {
  readonly momento: MomentoDelShow;
  /** Se tocó Sellar o Sortear y el juego todavía no salió. */
  readonly esperando: boolean;
  /** Hace cuánto, en segundos. */
  readonly haceQueEspera: number;
  /** La herramienta está a la vista. */
  readonly enLaHerramienta: boolean;
  /** Quién toca la música del juego: `suya` si es la de siempre, `mia` si la lleva la cama. */
  readonly juego: "no" | "suya" | "mia";
  /** Ya sonó el golpe de este juego. */
  readonly gano: boolean;
}

/** Una espera tan larga ya no es una espera: alguien dejó la lista sellada para después. */
export const ESPERA_LARGA_S = 240;

/** Qué toca la cama ahora. `null`: lo que venga sonando, sin tocarlo. */
export function queToca(s: Situacion): EstadoDeLaCama | null {
  if (s.gano) return "fiesta";
  if (s.juego === "suya") return null;
  if (s.momento === "corre" || s.juego === "mia") return "juego";
  if (s.momento === "entra" || s.momento === "sigue") return "espera";
  if (s.esperando) return s.haceQueEspera > ESPERA_LARGA_S ? "suave" : "espera";
  return s.enLaHerramienta ? "suave" : "nada";
}

/** Pasado esto, en segundos, el número ya nació y nadie siguió solo: se espera el toque de Sortear. */
const NACIO_HACE_S = 3;
/**
 * La tensión de la espera, de 0 a 1. Respira sola cada medio minuto, para que una espera larga no sea siempre igual, y sube cuando
 * falta poco para el número. Con el número ya nacido y nadie que toque Sortear, afloja: quien organiza le está hablando a la sala, y al
 * tocar tiene que quedar algo por subir.
 */
export function tensionDeLaEspera(hace: number, faltan: number | null, encadena: boolean): number {
  if (encadena) return 0.85;
  const lista = faltan !== null && faltan < -NACIO_HACE_S;
  const falta = faltan === null || lista ? 0 : faltan <= 4 ? 0.85 : faltan <= 14 ? 0.35 + (14 - faltan) * 0.05 : 0;
  const vuelta = hace % 35, respira = hace > 17 && vuelta > 17 ? 0.5 : lista ? 0.35 : 0.1;
  return Math.max(falta, respira);
}

/** Los golpes de una vez, como mucho. */
const MAS_GOLPES = 10;

/** Cada persona que gana tiene su golpe: a cuántos pulsos del primero cae el de cada una, y en cuál entra el festejo. */
export function golpesDe(cuantos: number): { pulsos: readonly number[]; festejo: number } {
  const n = Math.max(1, Math.min(MAS_GOLPES, cuantos)), cada = n <= 4 ? 1 : 0.5, pulsos = Array.from({ length: n }, (_, i) => i * cada);
  return { pulsos, festejo: n === 1 ? 3 : Math.ceil((n - 1) * cada) + 1 };
}

/** Lo que se espera, en ms, a que la música del juego diga a qué hora cae el golpe. */
const A_QUE_HORA_MS = 260;
const TENSION_AL_ENTRAR = 0.42;
/** El golpe de la banda que cayó hace más que esto, en segundos, ya no es el de quien se acaba de ver. */
const YA_PASO_S = 0.6;
/** Lo que sigue el festejo cuando no queda ningún resultado a la vista, en ms. */
const FESTEJO_SOLO_MS = 9000;
/** Con el resultado a la vista. */
const CON_RESULTADO: readonly MomentoDelShow[] = ["golpe", "gano", "ganaron"];

/**
 * Un cronómetro que no se deja engañar: si la página se escondió, perdió el foco (la ventana de la huella) o estaba en pleno sorteo
 * mientras medía, devuelve `null`.
 */
function medirSinInterrupciones(): () => number | null {
  const t0 = performance.now(), tranquila = (): boolean => !document.hidden && !seTocoSellar() && !sorteoEnMarcha();
  let vale = tranquila();
  const corta = (): void => void (vale = false);
  document.addEventListener("visibilitychange", corta);
  addEventListener("blur", corta);
  return () => {
    document.removeEventListener("visibilitychange", corta);
    removeEventListener("blur", corta);
    return vale && tranquila() ? performance.now() - t0 : null;
  };
}

export function acompanar(op: { mira?: boolean } = {}): void {
  let cama: Cama | null = null, momento: MomentoDelShow = (document.body.dataset.showMomento as MomentoDelShow | undefined) ?? "fuera";
  let juego: Situacion["juego"] = "no", gano = false, esperaDesde = 0, flojo = false, grabando = false;
  let contexto: AudioContext | null = null, golpe: AudioBuffer | null = null, seco: AudioBuffer | null = null, hilo: AudioBuffer | null = null;
  const golpes = new Map<string, AudioBuffer>();
  const toques = new Map<string, AudioBuffer>();

  const suena = (): boolean => musicOn() && !isMuted();
  /** En el celular de quien mira, la espera es su propia pantalla: la cuenta, o la línea de lo que se está esperando. */
  const miraYEspera = (): boolean => {
    const c = op.mira ? document.querySelector(".espera.espectador") : null;
    return !!c?.querySelector(".espera-reloj:not([hidden]), .espera-sigue .cortina-t");
  };
  const esperando = (): boolean => miraYEspera() || seTocoSellar() || hayToqueQueEspera() || seEstaSellando() || sorteoEnMarcha() || (app.frozen !== null && app.drawn === null);

  /* ------------------------------------------------------------- grabar */
  const respiro = (): Promise<void> => new Promise((r) => void setTimeout(r));
  async function preparar(): Promise<void> {
    if (grabando || !yaTocaron() || isMuted()) return;
    grabando = true;
    const ctx = audio();
    if (!ctx) return;
    contexto = ctx;
    const c = new Cama(ctx, destinoDeMezcla(ctx));
    try {
      const musica = await import("../music"), cuanto = medirSinInterrupciones(), paleta = await grabarPaleta(musica), tardo = cuanto();
      if (!paleta) return;
      // Lo que tardó en tocar unos segundos de instrumentos sin que nada más corra dice si acá alcanza para tocarlos en vivo con el juego.
      // Si algo se metió en el medio, no dice nada: durante el juego lo mira `releva`.
      flojo = tardo !== null && tardo > 2500;
      const parte = async (p: NombreDeParte): Promise<void> => c.poner(p, await armarParte(PARTES[p], paleta, true, respiro));
      const suelto = async (x: typeof GOLPE): Promise<AudioBuffer> => c.aBuffer(await armarParte(x, paleta, false, respiro));
      cama = c;
      ponerElCompas(() => (suena() ? c.compas() : null));
      // Primero lo que hace falta ya.
      const primero: NombreDeParte[] = esperando() || momento !== "fuera" ? ["espera", "arriba"] : ["suave"];
      for (const p of primero) await parte(p);
      actualizar();
      for (const cual of ["persona", "premio", "juego"] as const) for (let i = 0; i < (cual === "persona" ? 6 : 1); i++) toques.set(`${cual}${i}`, c.aBuffer(armarSuelto(toquecito(cual, i), paleta)));
      golpe = await suelto(GOLPE);
      hilo = c.aBuffer(await armarParte(HILO, paleta, true, respiro));
      for (const p of ["espera", "arriba", "fiesta", "suave"] as const) if (!primero.includes(p)) await parte(p);
      seco = await suelto(GOLPE_SECO);
      for (const g of golpesQueHay(MAS_GOLPES)) golpes.set(`${g.grado}${g.platillo}`, await suelto(golpeDe(g)));
      const frases = [];
      for (const f of FRASES_SUAVES) frases.push(await armarParte(f, paleta, false, respiro));
      c.ponerFrases(frases);
      actualizar();
    } catch {
      // Sin esto los juegos suenan como siempre.
    }
  }

  /* ------------------------------------------------------------ qué suena */
  const situacion = (): Situacion => {
    const espera = momento === "fuera" && esperando();
    if (!espera) esperaDesde = 0;
    else if (!esperaDesde) esperaDesde = performance.now();
    return {
      momento, juego, gano, esperando: espera, haceQueEspera: esperaDesde ? (performance.now() - esperaDesde) / 1000 : 0,
      enLaHerramienta: (op.mira === true && seEstaMirando()) || document.body.dataset.vista === "app",
    };
  };
  /** El juego calla la música, o la suelta: queda el hilo. */
  function retener(on: boolean): void {
    if (juego === "mia") cama?.cortar(on);
    cama?.hilar(on && juego !== "no" && !gano && suena() ? hilo : null);
  }
  function actualizar(): void {
    const c = cama;
    if (!c) return;
    if (!suena()) return c.callar(isMuted());
    // Se prendió con el juego ya andando y nadie la lleva: desde acá la lleva la cama, con sus silencios y su subida.
    if (momento === "corre" && juego === "no" && !gano && !suenaLaDelJuego()) juego = "mia";
    const s = situacion(), q = queToca(s);
    // El festejo pasa solo a lo que queda con el resultado a la vista.
    if (q === null || (q === "fiesta" && (c.que === "resultado" || festejoEn !== null))) return;
    if (q !== c.que) c.ir(q);
    // Lo que el juego calló antes de que se prendiera, o de que esto terminara de grabarse, sigue callado.
    if (juego === "mia" && !remate) retener(musicaRetenida());
    if (q === "espera") {
      const faltan = app.frozen && !app.drawn ? roundTime(app.frozen.round) - Date.now() / 1000 : null;
      c.apretar(tensionDeLaEspera(s.haceQueEspera, faltan, momento !== "fuera" || sorteoEnMarcha()));
    }
  }

  /* ------------------------------------------------------- quien gana, siempre */
  let ganaron = 0, remate: { en: number; con: "banda" | "pista" | null } | null = null, reloj = 0, festejoEn: number | null = null;
  /** Llegó el nombre, o la hora del golpe: con las dos cosas se festeja ya, y con una sola se espera un momento a la otra. */
  function festejar(): void {
    if (gano) return;
    // Con la música apagada nadie más que la fanfarria del juego toca el golpe: se le da su tiempo, para que no suenen dos.
    if (ganaron && remate && musicOn()) return ahora();
    if (!reloj) reloj = window.setTimeout(ahora, A_QUE_HORA_MS);
  }
  function ahora(): void {
    clearTimeout(reloj);
    reloj = 0;
    const c = cama;
    if (gano) return;
    // También sin sonido, o si todavía no hay con qué tocar: al prenderlo, o al llegar, lo que va es el festejo.
    gano = true;
    const ctx = c && !isMuted() ? audio() : null;
    if (!c || !ctx) return;
    c.hilar(null);
    const n = ganaron || 1, { pulsos, festejo } = golpesDe(n), grados = gradosDe(pulsos.length), tarde = remate?.con === "banda" && remate.en < ctx.currentTime - YA_PASO_S;
    const con = tarde ? null : remate?.con ?? null, base = Math.max(con && remate ? remate.en : 0, ctx.currentTime + 0.03);
    // La banda o la pista ya tocan el suyo. Si no lo tocó nadie, va este: nunca falta.
    if (!con && golpe && (suena() || hacePocoGanaron() > 1500)) c.tirar(golpe, base);
    // Con la música apagada los demás van sin notas: quien gana se escucha igual, y es un efecto.
    grados.forEach((g, i) => {
      const b = con === "pista" || !musicOn() ? seco : golpes.get(`${g.grado}${g.platillo}`);
      if (i > 0 && b) c.tirar(b, base + (pulsos[i] ?? 0) * PULSO, n > 4 ? 0.7 : 0.9);
    });
    if (juego === "mia") c.ceder(ctx.currentTime);
    juego = "no";
    if (!suena()) return;
    // La pista de archivo trae su festejo: el de acá entra cuando el juego termina (`termina`).
    if (con === "pista") festejoEn = Infinity;
    else c.ir("fiesta", base + festejo * PULSO);
  }

  let cola = 0;
  /** Quedó atrás lo de quien ganó: lo que viene es otro sorteo, o la herramienta. */
  const deNuevo = (): void => {
    clearTimeout(reloj);
    clearTimeout(cola);
    reloj = ganaron = 0;
    remate = festejoEn = null;
    gano = false;
  };
  /** Nadie va a avisar que se cerró el resultado, porque no hay: el festejo queda un rato y vuelve la de la herramienta. */
  const quedaUnRato = (): void => {
    clearTimeout(cola);
    cola = window.setTimeout(() => void (momento === "fuera" && juego === "no" && deNuevo()), FESTEJO_SOLO_MS);
  };
  const alShow = (e: Event): void => {
    const { momento: m, nombres } = (e as CustomEvent<AvisoDelShow>).detail, venia = momento;
    // Ya se había ido: decirlo otra vez no corta el rato que le queda al festejo.
    if (m === "fuera" && venia === m) return;
    momento = m;
    if (m === "fuera" && venia === "golpe") {
      // Ver de nuevo, o el celular de quien mira: el juego se cerró detrás del golpe.
      juego = "no";
      quedaUnRato();
    } else if (m === "corre") deNuevo();
    else if (m === "entra" || m === "sigue" || m === "fuera") {
      deNuevo();
      if (m !== "entra") juego = "no";
    } else if (m === "golpe" || ((m === "gano" || m === "ganaron") && !gano)) {
      // Sin animaciones no hay golpe del juego: el resultado trae el suyo.
      ganaron = Math.max(1, nombres?.length ?? 1);
      festejar();
    }
    void preparar();
    actualizar();
  };

  const acompanante: AcompananteDeLaMusica = {
    uno: (ctx) => Math.max(cama?.proximoUno(0.12) ?? 0, ctx.currentTime + 0.12),
    entra() {
      const c = cama;
      gano = false;
      remate = festejoEn = null;
      ganaron = 0;
      if (c && flojo && c.puede("juego")) {
        juego = "mia";
        c.ir("juego");
        return "yo";
      }
      juego = "suya";
      return c?.suena ? TENSION_AL_ENTRAR : null;
    },
    cede: (en) => cama?.ceder(en),
    tension: (heat) => void (juego === "mia" && cama?.apretar(heat)),
    retiene: retener,
    sorprende: (desde, hasta) => void (hilo && suena() && cama?.tirar(hilo, desde, 1, hasta)),
    remata(en, con) {
      cama?.hilar(null);
      if (gano) return;
      remate = { en, con };
      // Con la pantalla del show, el festejo es del momento en que se ve quién gana (`golpe`), que llega con sus nombres.
      if (momento !== "corre") festejar();
    },
    termina() {
      cama?.hilar(null);
      juego = "no";
      // Ganó alguien y el show no llegó a avisarlo: su golpe ya sonó, y sigue el festejo.
      if (remate && !gano) {
        gano = true;
        festejoEn = Infinity;
      }
      if (momento === "fuera") quedaUnRato();
      const iba = festejoEn !== null;
      festejoEn = null;
      if (!iba || !cama || !suena()) return false;
      cama.ir("fiesta", (audio()?.currentTime ?? 0) + 0.06);
      return true;
    },
    releva(ctx) {
      const c = cama;
      if (!c?.puede("juego")) return null;
      flojo = true;
      juego = "mia";
      c.ir("juego", ctx.currentTime + 0.12);
      return ctx.currentTime + 0.12;
    },
    cambio: () => void cambio(),
    encuentra(yaGano) {
      juego = "suya";
      if (!yaGano) return;
      gano = true;
      festejoEn = Infinity;
    },
  };

  /* -------------------------------------------------- los soniditos de la herramienta */
  const veces: Record<Toquecito, number> = { persona: 0, premio: 0, juego: 0 };
  let ultimoToque = -Infinity;
  const tocar = (cual: Toquecito, cuantos = 1): void => {
    const c = cama, ctx = audio();
    if (!c || !ctx || !suena() || momento !== "fuera" || esperando() || performance.now() - ultimoToque < 90) return;
    ultimoToque = performance.now();
    for (let k = 0; k < Math.min(3, cuantos); k++) {
      const b = toques.get(`${cual}${cual === "persona" ? veces.persona++ % 6 : 0}`);
      if (b) c.tirar(b, ctx.currentTime + 0.01 + (k * PULSO) / 4, cual === "persona" ? 0.5 : 0.35);
    }
  };
  const lista = document.getElementById("names");
  let habia = lista?.childElementCount ?? 0;
  if (lista) new MutationObserver(() => {
    const hay = lista.childElementCount, mas = hay - habia;
    habia = hay;
    if (mas > 0) tocar("persona", mas);
  }).observe(lista, { childList: true });
  document.addEventListener("tinkazo:premio", () => tocar("premio"), true);
  document.addEventListener("tinkazo:juego", () => tocar("juego"), true);

  /* -------------------------------------------------- baja cuando alguien escribe o suena otra cosa */
  let escribe = 0;
  const otros = new Set<HTMLMediaElement>();
  const seOye = (m: HTMLMediaElement): boolean => m.isConnected && !m.paused && !m.ended && !m.muted && m.volume > 0;
  /** Escribir la baja solo en la herramienta. Un video con su sonido, siempre: también el del sorteo, con el festejo de fondo. */
  const volumen = (): void => {
    // El que se sacó de la página sonando no avisa más.
    for (const m of otros) if (!seOye(m)) otros.delete(m);
    cama?.bajar(otros.size > 0 || (cama.que === "suave" && escribe !== 0));
  };
  document.addEventListener("input", () => {
    clearTimeout(escribe);
    escribe = window.setTimeout(() => { escribe = 0; volumen(); }, 1600);
    volumen();
  }, true);
  // `volumechange`: la vista previa del video arranca callada, y su sonido se prende después con su botón.
  for (const ev of ["play", "pause", "ended", "volumechange"]) document.addEventListener(ev, (e) => {
    if (!(e.target instanceof HTMLMediaElement)) return;
    otros.add(e.target);
    volumen();
  }, true);

  /* ------------------------------------------------------------------ a escuchar */
  function cambio(): void {
    // Al apagarla se corta la del juego, y nadie la vuelve a pedir: si se prende antes de que termine, la lleva la cama.
    if (!suena()) {
      if (juego === "suya") juego = "mia";
      festejoEn = null;
    } else if (juego === "mia" && suenaLaDelJuego()) juego = "suya";
    void preparar();
    actualizar();
  }
  // Con la pestaña escondida no suena nada: baja en un suspiro, y al volver sigue donde estaba.
  document.addEventListener("visibilitychange", () => {
    // Sin mirar si el sonido está prendido: puede cambiar mientras tanto, y lo que bajó tiene que volver siempre.
    if (!contexto) return;
    const g = (destinoDeMezcla(contexto) as GainNode).gain, t = contexto.currentTime, no = document.hidden;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(no ? 0 : 1, t + (no ? 0.12 : 0.3));
  });
  // Llegó con el resultado ya a la vista.
  gano = CON_RESULTADO.includes(momento);
  ponerAcompanante(acompanante);
  document.addEventListener("tinkazo:show", alShow);
  alCambiarElSonido(cambio);
  /** Empieza otro sorteo. Si el resultado de antes se fue sin avisar, queda atrás acá: la espera nunca hereda el festejo. */
  const arranca = (si: () => boolean) => (): void => {
    if (si() && (gano || CON_RESULTADO.includes(momento))) {
      deNuevo();
      momento = "fuera";
    }
    actualizar();
  };
  alCambiarElToqueDeSellar(arranca(seTocoSellar));
  alCambiarLaEsperaDelToque(arranca(hayToqueQueEspera));
  alCambiarLaMarcha(arranca(() => sorteoEnMarcha()));
  let latidos = 0;
  setInterval(() => {
    if (!cama) return void preparar();
    actualizar();
    volumen();
    cama.latir();
    if (cama.que === "espera" && ++latidos % 5 === 0) for (const viaje of document.querySelectorAll(VIAJE)) llevarAlCompas(viaje, compas());
  }, 200);
  void preparar();
}
