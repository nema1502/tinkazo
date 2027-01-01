import type { Texture } from "pixi.js";
import { writeStory } from "../../drama";
import { tiemposDelGolpe, trasLaCorona } from "../foco";
import { CHIP_SCALE, anfitrionTinkazo, type Anfitrion, type Enfoque } from "./anfitrion";
import { azarDe } from "./azar";
import { crearDirector, type Pantalla } from "./director";
import { figurasDe, tamanoMinimoFigura } from "./figuras";
import { crearGuion, type EjecutorGuion } from "./guion";
import { anotarMarcas } from "./marcas";
import { crearMarcadorVista } from "./marcador-vista";
import { tamanoLetra } from "./nombres";
import { entradaDe } from "./catalogo";
import { lugarDe, verdadDelNino, type Respuestas } from "./respuestas";
import { crearSonido } from "./sonido";
import type { Contexto, DefJuego, Kit, Lanzador, Plan } from "./tipos";

/**
 * `crearJuego`: el pegamento que cada juego repetía a mano.
 *
 * Un juego escribe su plan (puro), su escena y su cuadro. Esto escribe una vez:
 *
 * - **montar**, y con `?instant=1` o movimiento reducido, cerrar sin dibujar
 *   (`done()` siempre llega);
 * - **la historia y el azar**: el plan pide la historia cuando le toca, así
 *   `rng` se gasta en el mismo orden que antes. El kit nunca llama a `rng`;
 * - **la duración**, con lo que se sostiene el foco, para el selector;
 * - **el guion**, con su cola, y la cámara con los cinco arcos;
 * - **la coronación con foco**: la música se corta, el silencio, el golpe a la
 *   hora del foco, el cartel después; **saltar** va directo al golpe;
 * - **el bucle** y el cierre, y volver a armar la escena si cambia el tamaño.
 *
 * La coronación es la de `sapo.ts`, `oruro.ts` y `chovena.ts`: ver
 * `foco-juegos.test.ts`. Todo sale de la hora del juego (`dt`).
 */
export function crearJuego<P, E>(def: DefJuego<P, E>, anf: Anfitrion = anfitrionTinkazo): Lanzador {
  return async (nombres, ganadores, baliza, listo) => {
    let saltarFn = (): void => {};
    const S = await anf.montar(baliza, listo, () => saltarFn(), { musica: def.musica });
    if (!S) {
      listo();
      return;
    }

    /* ----------------------------------------------------------- el contexto */
    const idioma = anf.idioma();
    const txt = (clave: string, ...args: readonly unknown[]): string => {
      const v = def.textos?.[idioma][clave];
      if (typeof v === "function") return v(...args);
      if (typeof v === "string") return v;
      return anf.frase(clave, args) ?? clave;
    };
    const azar = (etiqueta: string): number => azarDe(baliza.randomness, `${def.id}:${etiqueta}`);
    const ctx: Contexto = {
      nombres, ganadores, ronda: baliza.randomness, rng: S.rng, idioma, txt, azar,
      historia: (actores, ganador) => writeStory(S.rng, actores, ganador),
    };

    /* -------------------------------------------------------------- el plan */
    let plan: Plan<P>;
    try {
      plan = def.plan(ctx);
    } catch {
      S.cleanup();
      return;
    }
    anotarMarcas(anf.auditar(), plan, (clave, valor) => S.mark(clave, valor));
    const conFoco = def.foco !== false;
    const golpeEn = plan.alCoronar?.golpeEn;
    const F = conFoco ? tiemposDelGolpe(plan.arco, golpeEn) : { golpe: golpeEn ?? 0, placa: golpeEn ?? 0 };
    anf.duracion(plan.duracion, anf.espera + F.placa, plan.normal ?? null);

    /* ----------------------------------------------------------- las figuras */
    // La hoja de emblemas viaja aparte: se espera un momento y, si no llegó, todos con su cara.
    if (def.figuras === "emblemas") await Promise.race([anf.emblemas.cargar().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 1500))]);
    const figuras = figurasDe(nombres, baliza.randomness, def.figuras ?? "caras", anf.emblemas.lista());
    const propias: Texture[] = [];
    const memoFigura = new Map<number, Texture>();
    S.onCleanup(() => {
      for (const tx of propias) tx.destroy(true);
      propias.length = 0;
    });
    const figura = (i: number): Texture => {
      let tx = memoFigura.get(i);
      if (!tx) {
        const f = figuras[i];
        if (f?.tipo === "emblema") {
          tx = anf.emblemas.textura(anf.emblemas.lienzo(f.emblema, 128));
          propias.push(tx);
        } else tx = S.face(nombres[i] ?? "");
        memoFigura.set(i, tx);
      }
      return tx;
    };

    /* ---------------------------------------------------------------- el kit */
    let t = 0;
    let tHold = 0;
    let coronado = false;
    let muerto = false;
    let escena: E | undefined;
    // El momento decisivo del plan, en la hora del juego: el celular de quien mira no pasa de ahí sin soltarlo (`en-hora.ts`).
    if (plan.decisivo !== undefined) S.decisivoEn?.(() => t, plan.decisivo, plan.video);
    S.coronaEn?.(() => plan.seVe ?? plan.duracion);
    // `?auditar=nino`: la verdad del plan en cada instante, para la prueba del niño (`audit-nino`).
    // `duracion` es la hora del golpe (el 100 %): `audit-nino` para al 25 % y al 60 % de ella.
    // Si la escena sabe dónde cae en la pantalla quien va adelante (`puntoDelFrente`), la zona de la verdad es esa y no una que declaró el plan.
    const verdadEnPantalla = (r: Respuestas): Respuestas => {
      const p = (escena as { puntoDelFrente?: (hora: number) => { x: number; y: number } | null } | undefined)?.puntoDelFrente?.(t);
      const forma = entradaDe(def.id)?.forma ?? "de-pie";
      const completa = verdadDelNino(forma, r, { n: nombres.length, ganadores: ganadores.length });
      return p ? { ...completa, adelante: { ...completa.adelante, lugar: lugarDe(p.x, p.y, S.sw(), S.sh()) } } : completa;
    };
    // `forma` sale del catálogo: el auditor arma la pregunta propia con ella (carrera, de pie, rueda o acumulación).
    if ((anf.auditar() ?? "").split(",").includes("nino")) (window as unknown as { __nino: unknown }).__nino = { sinLetras: false, forma: entradaDe(def.id)?.forma, duracion: plan.duracion + F.golpe / anf.ritmo(), t: () => t, verdad: () => verdadEnPantalla(plan.respuestas(t)) };
    // La misma verdad, para el mundo sin WebGL si tiene que seguir el show a la mitad (`mundo/relevo.ts`).
    const pinta = def.pinta?.(plan.datos);
    S.siguen?.(() => ({ ...(pinta ? { pinta } : {}), forma: entradaDe(def.id)?.forma ?? "de-pie", quienes: plan.respuestas(t).adelante.quienes, siguen: plan.siguen?.(t), sinContador: t >= (plan.marcadorApagado ?? Infinity), faltan: plan.duracion - t }));
    const sonido = crearSonido(anf.voz);
    const k: Kit = {
      S, cam: S.cam, nombres, ganadores, ronda: baliza.randomness, idioma,
      get t() { return t; },
      get coronado() { return coronado; },
      get escena() { return escena; },
      txt, azar, sonido, figuras, figura,
      calor: (c) => anf.calor(c),
      // La cara de un chip mide 16 px de diseño por la escala del estadio: la escala que la deja en el tamaño de una figura.
      escalaDeFigura: () => tamanoMinimoFigura(S.u(), S.compartir) / (16 * CHIP_SCALE * S.u() * (S.compartir ? 1.2 : 1)),
      letra: (rol) => tamanoLetra(rol, S.u(), S.compartir),
      pantalla: () => ({ w: S.sw(), h: S.sh(), k: S.u(), top: S.top(), bottom: S.sh() - S.bottom(), retrato: S.portrait() }),
    };
    const pantalla = (): Pantalla => {
      const p = k.pantalla();
      return { w: p.w, h: p.h, k: p.k, zona: { x0: 0, y0: p.top, x1: p.w, y1: p.bottom }, placaBajo: S.placaBajo(ganadores.length) };
    };

    const guion = crearGuion<Kit>(plan.guion, def.calla ? (quien, hora) => def.calla?.(k, plan, escena as E, quien, hora) === true : undefined);
    // Con `sinAnuncio` y un solo premio, la caja del relator se vacía al coronar y queda vacía hasta el final: el cartel dice quién
    // gana. Una línea que esperaba en la cola ya no sale. Con varios, lo mismo si el cartel los escribe a todos juntos
    // (`renglonesJuntos`): repetirlos abajo tapaba la escena.
    const callaAlCoronar = !!plan.alCoronar?.sinAnuncio && (ganadores.length === 1 || !!plan.alCoronar.renglonesJuntos);
    // Con el golpe a su hora propia hay una foto entre la corona y él (la carrera), y la última línea del relator la tapaba: calla también con varios.
    const callaHastaElGolpe = callaAlCoronar || (!!plan.alCoronar?.sinAnuncio && golpeEn !== undefined);
    let callado = false;
    const ejecutor: EjecutorGuion<Kit> = {
      decir: (texto, calor, grito, palabra) => {
        if (callado) return;
        // La palabra de la sala va grande en la escena, en lugar de la línea del relator (`PixiStage.palabra`).
        if (palabra && S.palabra) S.palabra.decir(texto, t, calor);
        else S.say(texto, calor, grito);
      },
      hacer: (fn) => fn(k),
      anunciar: (texto) => {
        if (!callado) S.anunciarLector(texto);
      },
    };
    const director = crearDirector(plan, { cam: S.cam, kit: k, pantalla, marcar: (clave, valor) => S.mark(clave, valor), ritmo: () => anf.ritmo() });

    /* --------------------------------------------------------------- la escena */
    // El único contador, arriba a la izquierda: lo dibuja el kit, así ningún juego tiene otro.
    // De pie, el número lleva el total («EN EL MONTE 5 DE 18»): es lo que dice cuánto falta. La carrera ya tiene su meta.
    const deNombres = (entradaDe(def.id)?.forma ?? "de-pie") === "de-pie" ? { de: () => txt("marcadorDe"), cuantos: nombres.length } : undefined;
    let quedaban = -1, bajo = -Infinity;
    const marcadorUI = crearMarcadorVista(S, (n) => txt(n === 1 ? "marcadorQueda" : "marcadorQuedan"), deNombres, () => plan.filaDeMarcas?.(k.pantalla()) ?? null);
    escena = def.arma(k, plan);
    S.onResize(() => {
      escena = def.arma(k, plan, escena);
      marcadorUI.rearmar();
    });
    const crownUI = S.crown(nombres, ganadores, conFoco, undefined, plan.alCoronar);
    const enfoque = (): Enfoque => ({ arco: plan.arco, ...plan.momentos.foco(k) });

    /** El golpe: el anuncio, la fanfarria y el acercamiento. Cae a la hora del foco, nunca antes. */
    const corona = (): void => {
      if (coronado) return;
      coronado = true;
      // Si la caja ya quedó vacía al coronar, el cartel dice solo quién gana: el decir vacío, con
      // calor 1, solo da el remate de la música.
      S.say(callaAlCoronar ? "" : anf.anuncio(nombres, ganadores), 1);
      // La caja visible calla, pero los lectores de pantalla oyen quién gana en el golpe, como antes.
      if (callaAlCoronar) S.anunciarLector(anf.anuncio(nombres, ganadores));
      sonido.fanfarria();
      director.golpe();
      // `?auditar=`: la hora de la página en que cae el acercamiento (`scripts/medir-drama-carrera.mjs`).
      if (anf.auditar()) ((window as unknown as { __golpe?: Record<string, number> }).__golpe ??= {}).zoom ??= performance.now() / 1000;
    };
    // Saltar es ir al golpe: el silencio del foco no se espera, y lo que quedaba por decir se tira.
    saltarFn = (): void => {
      if (coronado || muerto) return;
      guion.saltar();
      t = plan.duracion + F.golpe / anf.ritmo();
      tHold = Math.max(tHold, F.golpe);
      corona();
    };

    /* ---------------------------------------------------------------- el bucle */
    S.run((dt, ahora) => {
      t += dt;
      // El respiro: la música se corta antes del golpe y vuelve con el remate.
      S.breath(t, plan.respiro ?? plan.duracion);
      // Al coronar, en el silencio de antes del golpe, la línea del relator se va. Sin calor: el remate de la música es del golpe.
      if (callaHastaElGolpe && !callado && t >= plan.duracion) {
        callado = true;
        S.say("", 0);
      }
      guion.avanzar(t, ejecutor);
      if (t >= plan.duracion) {
        tHold += trasLaCorona(dt, t - plan.duracion) * anf.ritmo();
        if (tHold >= F.golpe) corona();
      }
      director.cuadro(t);
      S.cam.update(dt);
      S.cam.apply(S.scene, S.sw(), S.sh(), ahora);
      def.cuadro(k, plan, escena as E, t);
      // La palabra de la sala, con la escena ya puesta en este cuadro: lo que no puede tapar lo dice el juego.
      if (S.palabra) {
        const lugar = S.palabra.viva(t) ? def.palabra?.(k, plan, escena as E, t) : undefined;
        S.palabra.cuadro(t, lugar?.duras ?? [], lugar?.centro, t >= (plan.marcadorApagado ?? Infinity) + 0.3);
      }
      if (plan.marcadorSalta && !coronado && !anf.quieto?.()) {
        const quedan = plan.marcador(t);
        if (quedaban > quedan) bajo = t;
        quedaban = quedan;
        marcadorUI.salto(1 - Math.min(1, (t - bajo) / 0.5));
      }
      marcadorUI.pintar(coronado ? (plan.quedanAlFinal ?? 1) : Math.max(1, Math.round(plan.marcador(t))));
      // Con el golpe sale el cartel de quien gana, y el contador ya no dice nada: se va en ese cuadro, antes de que el cartel le caiga
      // encima. En una pantalla ancha asomaba cortado por los costados.
      marcadorUI.ocultar(coronado);
      // Si el juego lo pide, el contador se apaga antes, en 0,3 s desde `marcadorApagado`.
      if (plan.marcadorApagado !== undefined) marcadorUI.alfa(1 - Math.max(0, Math.min(1, (t - plan.marcadorApagado) / 0.3)));
      if (t >= plan.duracion) {
        crownUI.at(t - plan.duracion, true, conFoco ? enfoque() : null);
        def.trasCorona?.(k, plan, escena as E, t);
      }
      if (tHold >= anf.espera + F.placa) {
        muerto = true;
        S.cleanup();
      }
    });
  };
}
