import { nombresDeLosEquipos, paraMostrar } from "../../equipos/etiquetas";
import { getLang, t } from "../../i18n";
import { formasDeNombres } from "../../games/formas-de-nombre";
import { isTurnOrder } from "../../modos/turnos";
import { nombreDePersona } from "../../participaciones";
import type { Clave } from "../../personajes/clave";
import { despierta } from "../../personajes/despierta";
import { figuraSvg } from "../../personajes/svg";
import { premioSvg } from "../../premios-vivos/svg";
import { quienEsQuien } from "../../quien-es-quien";
import { app } from "../../state";
import { compas } from "../../ui/espera-viva/compas";
import { esperaElegida, llegarAlJuego, pintarEspera, vestirEspera } from "../../ui/espera-viva/index";
import { caravanaDe, cualMicro, pasajerosDe } from "../../ui/espera-viva/micro/ruta";
import { loQueSeLleva } from "../../ui/lugares-de-meta";
import { claveDeLaEspera } from "../../ui/pasos";
import { animar, boton, dibujar, nodo, pum, REBOTE } from "../../ui/mundo/piezas";
import { ponerEntero, ponerPersona, prepararRetratos } from "../../ui/mundo/retratos";
import { pasarEnCuadritos } from "../../ui/show/cuadritos";
import { decirQuienMira } from "../../ui/show/enganche";
import type { AvisoDelShow } from "../../ui/show/momentos";
import { ts } from "../../ui/show/textos";
import { vibrar } from "../../vibrar";
import type { Caras } from "../caras";
import type { PorQueNoAbre, Vestido } from "../celular";
import { comoSeLoQuitaron, type Pizarra, type Salio } from "../pizarra";
import { anotarQueVi, loQueVi } from "../../lo-que-vi";
import { anotarPorContar, anotarQueSalio, anotarQueSeLeDijo, porContar, recordado, yaSeLeDijo } from "../soy";
import { deSinVer } from "../sin-ver";
import { seCuenta, tresDosUno } from "../tres-dos-uno";
import { dudaDe, queHacer } from "../tocayos";
import { ponerElLugar } from "./fondo";
import { bajarLaEscena, conPaciencia, listaDeTexto, loQueSalio, loDeAntes, mandarMiFoto, pintarAQuienGano, premioDe, tablaDeTodos, type LoQueSalio } from "./gano";
import { crearGrupo, type Grupo } from "./grupo";
import { crearMiPremio, noSoyYo, type Gano, type MiPremio } from "./mi-premio";
import { cuantosMas, premiosALaVista } from "./premios";
import { crearSoy, type SoyDelMundo } from "./soy";
import type { Vestibulo } from "./vestibulo";

/**
 * El celular de cada persona, dentro del mundo (#773, #775): quién sos, tu personaje que te saluda, el viaje en el mismo micro que la
 * sala con tu ventanilla marcada, el juego con tu nombre siempre abajo, y tu fiesta si te tocó.
 *
 * Es solo cómo se ve. Qué pasa, y a qué hora, lo decide `../celular.ts`, que llama a estas caras igual que a las de siempre
 * (`../caras.ts`). Acá no se calcula ninguna hora ni se sabe quién gana antes de que la sala lo haya mostrado: el golpe lo avisa el
 * show cuando ya coronó, y lo demás sale de lo ya mostrado (`gano.ts`). Lo que la sala mostró y acá no se vio queda cerrado, sin nombrar a
 * nadie (#955): los lugares de este sorteo con Ver el show, y el sorteo de antes solo para quien ganó, después de contar tres.
 *
 * `#vivo[data-cara]` dice qué se ve: quien, hola, mira, viaje, linea, gano, todos y aviso.
 */

/** Con el último premio de varios a la vista, cuánto se queda antes de que se vean todos juntos. */
const TODOS_TRAS_MS = 7_500;
/** Si el golpe fue hace menos que esto, la escena sigue desde donde el show la dejó. */
const RECIEN_MS = 30_000;
const PREMIOS_A_LA_VISTA = 4;
/** Lo que el pie ocupa con la letra de siempre, y lo que lo separa de abajo con su canto (vivo.css). */
const PIE = 84, BAJO_EL_PIE = 18;

/** Qué se dice cuando el enlace no abre, y cómo seguir. Que ya terminó, solo si el servicio dijo que no está. */
const NO_ABRE: Readonly<Record<PorQueNoAbre, readonly [string, string?]>> = {
  incompleto: ["espEnlaceRoto"],
  "no-esta": ["vvYaFue", "vvYaFueB"],
  "no-se-entiende": ["vvNoAbre", "vvNoAbreB"],
};

/** Un sorteo que la sala ya mostró y acá no se vio. `era`: el nombre elegido cuando salió. */
interface Pendiente { d: Salio; s: LoQueSalio; era: string | null; sinVer: readonly number[] }

type Cara = "quien" | "hola" | "mira" | "viaje" | "linea" | "gano" | "todos" | "aviso";

export function vestir(v: Vestibulo, op: { irse: () => void; recargar?: () => void }): Vestido {
  const { capa } = v;
  prepararRetratos();
  const pieza = <T extends HTMLElement>(sel: string): T => capa.querySelector<T>(sel) as T;
  const cuerpo = pieza(".jv-cuerpo"), escena = pieza(".vv-escena"), fondo = pieza(".vv-fondo"), lugarDeSoy = pieza(".jv-soy-lugar");
  const pie = pieza(".vv-pie"), pieFig = pie.querySelector(".vv-fig") as HTMLElement, pieNombre = pie.querySelector("b") as HTMLElement, pieDice = pie.querySelector(".vv-dice") as HTMLElement;
  const reloj = nodo("p", "espera-reloj sr-only");
  reloj.setAttribute("role", "status");
  // Lo que el lector oye cuando el pie no está. Siempre en la página: lo que nace con su texto puesto no siempre se oye.
  const oir = nodo("p", "sr-only vv-oir");
  oir.setAttribute("role", "status");
  capa.after(oir);
  // El parlante espera a que haya quien lo oiga (`../celular.ts`): antes, el toque se perdía.
  pieza(".jv-sonido").hidden = false;
  let cara: Cara = "quien", puesta = "", suNoche = "";
  /** El aviso que se ve es que el en vivo terminó, y no que algo está mal: lo que la persona ganó sigue a mano. */
  let fin = false;
  let pizarra: Pizarra | null = null;
  /** Nace con la noche (`soy`, abajo): un enlace incompleto se dice antes de que la haya. */
  let soy: SoyDelMundo, premio: MiPremio | null = null;
  /** La persona acaba de tocar algo suyo: lo que cambia ahora lo pidió ella. */
  let tocando = false;
  /** Acá corre un show o está por salir (`../celular.ts`): nada sale encima. */
  let hayShow = (): boolean => false;
  /** Lo que pide la noche mientras alguien se está buscando: pasa apenas contesta. */
  let despuesDeContestar: (() => void) | null = null;
  let grupo: Grupo | null = null;
  let cambiando = 0;
  /** El último golpe del show: cuándo fue (reloj monótono) y de quiénes. */
  let golpe: { t: number; nombres: readonly string[] } | null = null;
  let salida: { clave: string; s: LoQueSalio; k: number | null; terminado: boolean; sigue: string; falto: string; acciones: HTMLElement | null; suyos: string; tarde?: true; aca?: true } | null = null;
  /** Alguien de su mismo nombre salió en un sorteo que acá no se vio: se le dice cuando no tapa nada. */
  let porDecir: LoQueSalio | null = null;
  /**
   * Los sorteos de antes que acá no se vieron, del más viejo al más nuevo. Quién ganó se le dice solo a quien ganó, y en su momento
   * (`decirLoPendiente`). Es una lista: con dos sorteos seguidos, el segundo no le borra lo del primero.
   */
  let sinVerse: Pendiente[] = [];
  /** La ronda del último por el que vibró: una vez por cada uno. */
  let vibroPor = 0;
  const pendienteDe = (d: Salio, era: string | null, sinVer: readonly number[], s = loDeAntes(d, sinVer)): Pendiente => ({ d, era, sinVer, s: { ...s, vistos: d.g.map(([k]) => k).sort((a, b) => a - b), cerrados: [] } });
  let relojDeTodos = 0;
  /** Lo que salió, si es del sorteo que corre ahora: el que sigue puede empezar con el resultado de antes todavía a la vista. */
  const salidaDeAhora = (): typeof salida => (salida && salida.s.ganadores === app.drawn?.winners ? salida : null);
  /** En un orden de turnos salen todos. Se mira en el sorteo que corre: con el primer juego en marcha todavía no hay `salida`. */
  const enTurnos = (): boolean => !!app.frozen && !!app.drawn && isTurnOrder(app.frozen.names.length, app.drawn.winners.length, app.frozen.prize);
  /** Lo último que pidió la espera, para volver a pintarla cuando la persona elige quién es. */
  let espera: { cortada: boolean; sinLista: boolean; orden: boolean; personas: number } | null = null;
  /** La lista es de cuentas sin nombre: no hay a quién buscar. */
  let sinNadie = false;
  /** Quienes están en la lista que se arma y no en la del sorteo que se mira, y quienes ya ganaron: también se pueden buscar. */
  let otros: { de: readonly string[]; por: Map<string, Clave | null> } = { de: [], por: new Map() };
  const tambien = (): ReadonlyMap<string, Clave | null> => (premio ? new Map([...otros.por, ...premio.quienes()]) : otros.por);
  /** Con un sorteo a medias no se pregunta nada nuevo. Sin la lista de ahora tampoco, salvo a quien ya está escribiendo. */
  const sePregunta = (e: NonNullable<typeof espera>): boolean => !e.cortada && !sinNadie && (!e.sinLista || soy.escribiendo());

  /** El personaje de cada quien, el mismo que en la sala y en el juego. */
  const claves = (nombres: readonly string[]): ((n: string) => Clave | null) => {
    const gente = quienEsQuien(nombres);
    return (n) => gente.clave(n);
  };

  /* ---------------------------------------------------------------- el micro de la espera */

  /** Se terminó la espera: el micro se va, y el lector ya no encuentra que falta un momento. */
  const bajarDelMicro = (): void => {
    llegarAlJuego();
    reloj.textContent = "";
  };

  /* ---------------------------------------------------------------- pasar de una cara a otra */

  /** Pone una cara, si no es la que ya está. `como`: en cuadritos, como al pasar de nivel, o en el acto. */
  function poner(cual: Cara, id: string, armar: () => void, como: "cuadritos" | "ya" = "cuadritos"): boolean {
    const nueva = `${cual}:${id}`;
    if (puesta === nueva) return false;
    puesta = nueva;
    window.clearTimeout(relojDeTodos);
    const esta = ++cambiando, solo = !tocando;
    if (solo) soy?.seMovio();
    const cambiar = (): void => {
      // Mientras se cerraba la pantalla pasó otra cosa: vale la última.
      if (esta !== cambiando) return;
      if (solo) soy?.seMovio();
      if (cara === "viaje") bajarDelMicro();
      if (cual !== "viaje") reloj.remove();
      cara = cual;
      capa.dataset.cara = cual;
      grupo = null;
      escena.replaceChildren();
      armar();
      ponerLoDeLaEspera();
      ponerElPie();
    };
    if (como === "ya" || capa.classList.contains("detras")) cambiar();
    else void pasarEnCuadritos(cambiar);
    return true;
  }

  /* ---------------------------------------------------------------- el pie: siempre se ve quién sos */

  let pieTexto = "", altoDelPie = 0;
  /** La lista entera, y cómo se lee cada persona adentro de ella. Se arma de nuevo cuando la lista cambia. */
  let nombres: readonly string[] = [], formas: { de: readonly string[]; por: Map<string, string> } | null = null;
  /**
   * Cómo se lee uno mismo: el primer nombre y el primer apellido, como en el juego. Con otra persona de la lista que se leería igual,
   * lo que las separa: cada quien tiene que saber que es ella.
   */
  const corto = (yo: string): string => {
    if (formas?.de !== nombres) {
      const personas = [...new Set(nombres.map(nombreDePersona))], equipos = new Set(nombresDeLosEquipos());
      formas = { de: nombres, por: new Map(formasDeNombres(personas, (n) => equipos.has(n)).map((f, i) => [personas[i] as string, f.apellido])) };
    }
    return formas.por.get(nombreDePersona(yo)) ?? formasDeNombres([yo], (n) => nombresDeLosEquipos().includes(n))[0]?.apellido ?? yo;
  };
  let reserva = "";
  /**
   * El juego deja libre este lugar (`games/pixi/stage.ts`), así el nombre no tapa nada. Con la letra grande del teléfono el pie crece:
   * se mide, y si el nombre y lo que hay que hacer no entran al lado van uno debajo del otro.
   */
  function acomodarElPie(): void {
    if (!soy) return;
    pie.classList.toggle("vv-largo", pieTexto.length > 24);
    if (pie.scrollWidth > pie.clientWidth + 1) pie.classList.add("vv-largo");
    if (pie.offsetHeight) altoDelPie = pie.offsetHeight;
    const deja = soy.yo() === null ? "0px" : `${Math.max(PIE, altoDelPie + BAJO_EL_PIE)}px`;
    if (deja === reserva) return;
    reserva = deja;
    document.documentElement.style.setProperty("--reserva-abajo", deja);
    // El juego que ya está andando lo vuelve a leer.
    dispatchEvent(new Event("tinkazo:reserva"));
  }
  if (typeof ResizeObserver === "function") {
    // En el cuadro que sigue: acomodarlo le puede cambiar el tamaño, y el navegador se queja si pasa mientras avisa.
    const mira = new ResizeObserver(() => requestAnimationFrame(acomodarElPie));
    for (const x of [pie, pieNombre, pieDice]) mira.observe(x);
  }
  function ponerElPie(texto = pieTexto): void {
    pieTexto = texto;
    if (!soy) return;
    const yo = soy.yo(), va = cara === "viaje" || cara === "linea" || capa.classList.contains("detras") || (cara === "gano" && !salida?.acciones);
    pie.hidden = !va || (yo === null && !texto);
    pie.classList.toggle("vv-sin-nombre", yo === null);
    if (yo !== null && pieNombre.textContent !== corto(yo)) pieNombre.textContent = corto(yo);
    if (yo !== null && pieNombre.dataset.de !== yo) {
      pieNombre.dataset.de = yo;
      ponerPersona(pieFig, soy.clave(yo), { lado: 66 });
    } else if (yo === null) {
      delete pieNombre.dataset.de;
      pieNombre.textContent = "";
      pieFig.replaceChildren();
    }
    if (pieDice.textContent !== texto) {
      pieDice.textContent = texto;
      if (!pie.hidden) void animar(pieDice, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], 240);
    }
    // En un teléfono, lo largo va en su renglón, debajo del nombre.
    acomodarElPie();
    decirQueEsSuyo();
    // La fiesta ya se cerró, o se ve otra cosa: queda la marca que la vuelve a abrir.
    // Y si ganó en un sorteo que acá no se vio, la que se lo cuenta. Con otro en marcha nada sale solo encima: lo toca cuando quiere.
    const suyo = premio?.mio() ?? null, pendiente = seCuenta() || hayShow() ? null : loPendiente(), porVer = pendiente?.que === "suyo", marca = !festejando() && (cara !== "aviso" || fin) && soy.estado() !== "pregunta" && (suyo !== null || porVer);
    premio?.marcar(marca, porVer ? () => decirLoPendiente(true) : null);
    // Con otro sorteo en marcha queda a mano, y se tiene que dar cuenta. Sin ninguno, o si acaba de decir quién es, sale con su cuenta de tres.
    if (marca && porVer && !tocando && pizarra && pizarra.x !== "e" && vibroPor !== pendiente.p.d.r) {
      vibroPor = pendiente.p.d.r;
      vibrar("cartel");
    }
    capa.toggleAttribute("data-gane", marca);
    // Con lo que salió a la vista, quien no ganó y se eligió mal lo corrige arriba, en el mismo lugar que en la espera. Mientras se ve a quien
    // acaba de ganar, solo si recién tocó ese nombre.
    capa.toggleAttribute("data-corrige", !!salida && !marca && suyo === null && soy.estado() === "hola" && (cara === "todos" || (cara === "gano" && salida.aca === true)));
  }
  /** Lo que se ve ahora es quien mira, con su premio. */
  const festejando = (): boolean => cara === "gano" && salida !== null && salida.k !== null && losMios(salida.s).includes(salida.k);
  /**
   * Con los botones de lo que salió el pie no está: lo suyo va arriba de ellos. Quien ganó sigue leyendo qué hacer. Quien no, se ve
   * con su nombre, y que esta vez no le tocó.
   */
  function decirQueEsSuyo(): void {
    const e = salida, caja = e?.acciones, yo = soy.yo(), gano = !!e && (salioSuNombre(e.s) || miTurno(e.s) !== null), tapado = !!e?.s.cerrados.length;
    // Con algún lugar sin ver todavía no se sabe, y no se le dice que no.
    const no = e && caja && yo !== null && !gano && !e.s.turnos && !e.s.cerrados.length && e.s.nombres.some((n) => nombreDePersona(n) === nombreDePersona(yo)) ? yo : null;
    // Se buscó acá, y va en el sorteo que sigue.
    const sigue = e && caja && yo !== null && !gano && no === null && !e.s.turnos ? yo : null, de = no ?? sigue;
    // Salió alguien de su mismo nombre, con otro número: puede ser esta persona, que no sabe cuál es el suyo.
    const iguales = e && no !== null ? (premio?.tocayos(e.s) ?? 0) : 0;
    // Con uno sin ver queda quién es, sin decirle nada del resultado. Y de a uno, cuántos premios faltan, que ahí no se lee en otro lado.
    const cuantos = e && tapado && cara === "gano" ? loQueQueda(e.s) : "";
    const frase = iguales ? queHacer(iguales, "vvTuyo") : tapado ? cuantos : t(no !== null ? "vvNoTeToco" : "jvHolaB");
    const dice = de !== null ? `${corto(de)}. ${frase}`.trim() : caja && gano ? loQueQueda(e.s) : caja ? cuantos : "";
    const antes = caja?.querySelector<HTMLElement>(".vv-suyo");
    if (caja && (antes?.dataset.dice ?? "") !== dice) {
      antes?.remove();
      const linea = nodo("p", "vv-suyo", de === null ? dice : "");
      linea.dataset.dice = dice;
      if (de !== null) {
        const fig = nodo("span", "vv-fig"), texto = nodo("span");
        linea.classList.add("vv-no");
        fig.setAttribute("aria-hidden", "true");
        ponerPersona(fig, soy.clave(de), { lado: 66 });
        texto.append(nodo("b", "", corto(de)), " ", frase);
        linea.append(fig, texto);
      }
      if (dice) caja.prepend(linea);
    }
    const oye = pie.hidden ? dice : "";
    if (oir.textContent !== oye) oir.textContent = oye;
  }

  /** Cambia cuando el sorteo que sigue ya está en marcha: lo que se pidió antes y llega después no se abre. */
  let marcha = 0;
  /** La ventana para mandar la foto del premio de antes no puede tapar el sorteo que sigue. */
  const cerrarLoDeEncima = (): void => {
    marcha++;
    for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
  };

  /** Lo que se le dice a quien ganó en ese resultado. Con alguna duda no se le asegura que es suyo. */
  const leToco = (s: LoQueSalio, frase: "vvTuyo" | "vvYaGanaste"): string => queHacer(premio?.duda(s) ?? 0, frase);
  const cerrarElPremio = (): void => premio?.cerrar();
  /** El sorteo cuya cuenta se está viendo. */
  let suCuenta = "";
  /** A quien reemplaza el sorteo de ahora, qué pasó con su premio. */
  let suPremio = "";
  /** Lo que gana quien mira en el show que corre ya se sortea de nuevo. `lugar`: el de ese show, contando desde uno. Sin él, todos los suyos. */
  const yaNoEsSuyo = (lugar?: number): boolean => {
    const { frozen, drawn } = app, yo = soy?.elegido() ?? null;
    if (!frozen || !drawn || !premio || yo === null || !pizarra?.f?.length) return false;
    const lista = paraMostrar(frozen.names), suyos = drawn.winners.flatMap((i, k) => (nombreDePersona(lista[i] ?? "") === nombreDePersona(yo) ? [k] : []));
    return premio.seLoQuitaron({ ronda: frozen.round }, lugar === undefined ? suyos : [lugar - 1]);
  };
  /** El show avisa por dónde va. Los nombres llegan recién con el golpe, cuando ya se ven en la escena. */
  const alShow = (e: Event): void => {
    if (!capa.isConnected) return document.removeEventListener("tinkazo:show", alShow);
    const a = (e as CustomEvent<AvisoDelShow>).detail;
    // La escena de quien ganó, a mano antes del golpe: pedida recién ahí, la primera vez deja la pantalla oscura un instante.
    if (a.momento === "entra" || a.momento === "corre") cerrarLoDeEncima();
    if (a.momento === "entra") void bajarLaEscena().catch(() => undefined);
    if (a.momento === "entra" || a.momento === "corre") {
      const s = salidaDeAhora()?.s;
      ponerElPie(soy.yo() === null ? suPremio : !s || !salioSuNombre(s) ? t("vvVamos") : losMios(s).length ? leToco(s, "vvYaGanaste") : t("jvNoEstas"));
    }
    if (a.momento !== "golpe") return;
    golpe = { t: performance.now(), nombres: a.nombres ?? [] };
    const yo = soy.yo(), mio = yo !== null && !!a.nombres?.some((n) => nombreDePersona(n) === nombreDePersona(yo));
    if (mio && !enTurnos() && yaNoEsSuyo(a.lugar)) ponerElPie(t(comoSeLoQuitaron(pizarra, app.frozen?.round ?? 0)));
    else if (mio && !enTurnos()) {
      // El premio le cae en las manos un segundo después del golpe.
      window.setTimeout(() => vibrar("cartel"), 1_250);
      // Lo marcaron como que no está mientras lo miraba: se entera junto con su fiesta, y no antes.
      ponerElPie(pizarra?.r?.some((n) => nombreDePersona(n) === nombreDePersona(yo)) ? t("jvNoEstas") : queHacer(dudaDe(app.frozen ? paraMostrar(app.frozen.names) : nombres, yo), "vvTuyo"));
    } else ponerElPie("");
  };
  document.addEventListener("tinkazo:show", alShow);
  decirQuienMira((lugar) => {
    const yo = soy?.elegido() ?? null;
    // Lo que ya se sortea de nuevo no se le festeja como suyo, aunque conserve otro premio.
    return yo === null || yaNoEsSuyo(lugar) ? null : nombreDePersona(yo);
  });

  /* ---------------------------------------------------------------- la espera */

  const barra = (texto: string): HTMLElement => {
    const b = nodo("div", "vv-barra"), n = nodo("span", "vv-cuantos"), num = nodo("b");
    n.append(num, nodo("i"));
    n.lastElementChild?.setAttribute("data-ico", "equipos");
    b.append(n, nodo("strong", "", texto));
    return b;
  };
  const contarGente = (n: number): void => {
    const caja = escena.querySelector<HTMLElement>(".vv-cuantos"), num = caja?.querySelector("b");
    if (!caja || !num) return;
    caja.hidden = n < 1;
    if (num.textContent === String(n)) return;
    if (num.textContent) pum(num);
    num.textContent = String(n);
    caja.setAttribute("aria-label", n === 1 ? t("vvUnaPersona") : t("vvPersonas").replace("{n}", String(n)));
    caja.setAttribute("role", "img");
  };
  const ponerPremios = (): void => {
    const caja = escena.querySelector<HTMLElement>(".vv-premios");
    if (!caja || !pizarra) return;
    const z = pizarra.z ?? "", que = isTurnOrder(pizarra.q, pizarra.w, z) ? [] : premiosALaVista(z, pizarra.w, getLang());
    const mas = cuantosMas(que, PREMIOS_A_LA_VISTA, z), id = JSON.stringify([que, mas]);
    if (caja.dataset.que === id) return;
    caja.dataset.que = id;
    caja.replaceChildren(
      ...que.slice(0, PREMIOS_A_LA_VISTA).map((p, i) => {
        const li = nodo("li"), cosa = nodo("span", "vv-cosa");
        cosa.style.setProperty("--pv-pausa", `${-i * 0.9}s`);
        dibujar(cosa, premioSvg(p.dibujo));
        li.append(cosa);
        if (p.cuantos > 1) li.append(nodo("em", "", `x${p.cuantos}`));
        li.append(nodo("span", "vv-premio-n", p.nombre));
        return li;
      }),
      ...(mas ? [nodo("li", "vv-mas", t("vvMasPremios").replace("{n}", String(mas)))] : []),
    );
  };
  const nota = (titulo: string, resto: string): HTMLElement => {
    const n = nodo("p", "vv-nota");
    n.setAttribute("role", "status");
    n.append(nodo("b", "", titulo), " ", resto);
    return n;
  };
  /** Quien toca su personaje lo hace saltar. */
  const saltar = (f: HTMLElement): void => {
    void animar(f, [{ transform: "none" }, { transform: "scale(1.06, .92)", offset: 0.2 }, { transform: "translateY(-14%) scale(.95, 1.07)", offset: 0.55 }, { transform: "scale(1.05, .94)", offset: 0.85 }, { transform: "none" }], 480, { easing: "ease-in-out", fill: "none" });
    vibrar([12]);
  };
  const enGrande = (yo: string): HTMLElement => {
    const f = nodo("div", "vv-yo");
    figurar(f, yo);
    return f;
  };
  /** Con la lista a mano su figura puede cambiar, para que no haya dos iguales. */
  function figurar(f: HTMLElement, yo: string): void {
    const suya = soy.clave(yo), k = String(suya);
    if (f.dataset.clave === k) return;
    f.dataset.clave = k;
    dibujar(f, figuraSvg(suya, "grande", "saluda"));
    // Y en cuanto está hecho, su muñeco.
    ponerEntero(f, suya, { pose: "saluda", hora: suya ? despierta(suya) : 0, lado: f.clientHeight || 360 });
  }

  const saludar = (h: HTMLElement, yo: string): void => {
    const dice = corto(yo), [primero = yo, ...resto] = dice.split(" ");
    if (h.dataset.dice === dice) return;
    h.dataset.dice = dice;
    h.replaceChildren(nodo("small", "", t("vvHola")), " ", nodo("b", "", primero), ...(resto.length ? [" ", nodo("span", "", resto.join(" "))] : []));
  };

  const verLaPregunta = (): void => {
    poner("quien", "", () => void escena.append(nodo("ul", "vv-premios")), puesta === "" ? "ya" : "cuadritos");
    ponerPremios();
  };
  /**
   * Quien está escribiendo sigue donde está: al cerrarse la lista nada se mueve debajo del dedo, y lo escrito se sigue leyendo. `despues`:
   * lo que se ve apenas contesta. A los demás no se les pregunta nada: ven la espera entera, con Buscarme en la lista arriba.
   */
  const sigueBuscandose = (despues: () => void): boolean => {
    despuesDeContestar = null;
    if (cara === "viaje") return false;
    delete capa.dataset.busca;
    if (sinNadie || !soy.escribiendo()) {
      soy.dejar();
      soy.preguntar(false);
      return false;
    }
    verLaPregunta();
    despuesDeContestar = despues;
    return true;
  };
  function verEspera(): void {
    if (!espera) return;
    const { cortada } = espera, estado = soy.estado(), yo = soy.yo();
    if (estado === "pregunta") verLaPregunta();
    else if (estado === "hola" && yo !== null) {
      poner("hola", `${yo}:${cortada}`, () => {
        const dice = nodo("div", "vv-dice-hola"), h = nodo("h1", "jv-soy-hola");
        saludar(h, yo);
        dice.append(h);
        const iguales = soy.iguales();
        if (cortada) dice.append(nota(t("jvCorte"), t("jvCorteB")));
        else dice.append(nodo("p", "vv-nota", iguales > 1 ? t("jvDosIguales").replace("{n}", String(iguales)) : t("jvHolaB")));
        const f = enGrande(yo);
        f.addEventListener("click", () => saltar(f));
        escena.append(dice, nodo("ul", "vv-premios"), f, barra(t("vvAdentro")));
        void animar(f, [{ transform: "translateY(100%) scale(.9, 1.12)" }, { transform: "translateY(-5%) scale(.97, 1.04)", offset: 0.55 }, { transform: "scale(1.04, .96)", offset: 0.78 }, { transform: "none" }], 620, { delay: 260, easing: "ease-out" });
      });
    } else {
      poner("mira", String(cortada), () => {
        const dice = nodo("div", "vv-dice-hola"), h = nodo("h1", "", t(cortada ? "jvCorte" : "jvEspera"));
        dice.append(h, nodo("p", "vv-nota", t(cortada ? "jvCorteB" : "jvEsperaB")));
        const g = nodo("div", "vv-grupo");
        g.setAttribute("aria-hidden", "true");
        // Acá llega quien no está en la lista: que está adentro se le dice solo a quien se encontró en ella.
        escena.append(dice, nodo("ul", "vv-premios"), g, barra(t("vvYaVamos")));
        // Está siempre de noche: el lugar de atrás va oscuro en los dos temas.
        grupo = crearGrupo(g, { noche: () => true });
        ponerGrupo();
      });
    }
    ponerLoDeLaEspera();
  }
  /** La gente, los premios y su figura de ahora, en la cara que esté: cambian sin rehacerla. */
  function ponerLoDeLaEspera(): void {
    if (!espera) return;
    contarGente(espera.personas);
    ponerPremios();
    const f = escena.querySelector<HTMLElement>(".vv-yo"), yo = soy.yo();
    if (f && yo !== null) figurar(f, yo);
    const h = escena.querySelector<HTMLElement>(".jv-soy-hola");
    if (h && yo !== null) saludar(h, yo);
  }
  const ponerGrupo = (): void => grupo?.poner(quienEsQuien(nombres).todos);
  addEventListener("resize", () => grupo?.medir());

  /* ---------------------------------------------------------------- lo que salió */

  /** Lo que se puede hacer cuando ya salió todo. Los botones llevan las marcas de siempre: `../celular.ts` les conecta lo suyo. */
  const armarAcciones = (s: LoQueSalio): HTMLElement => {
    const caja = nodo("div", "vv-acciones"), mia = losMios(s).length ? s : null;
    const uno = (clase: string, ico: string, marca: string, texto: string): HTMLButtonElement => {
      const b = boton(clase, ico);
      if (marca) b.setAttribute(marca, "");
      b.textContent = texto;
      caja.append(b);
      return b;
    };
    if (mia) ponerMiFoto(caja, mia);
    // Con algún lugar sin ver, lo que se manda o se comprueba nombra a quien ganó: antes, su show.
    if (s.cerrados.length) {
      uno(mia ? "vv-boton" : "vv-tecla", "ver", "data-otra-vez", deSinVer("ver"));
      return caja;
    }
    uno(mia ? "vv-boton" : "vv-tecla", "compartir", "data-compartir", t("cmpBtn"));
    uno("vv-boton", "ver", "data-otra-vez", t("espVerDeNuevo"));
    uno("vv-boton", "oficial", "data-comprobar", t("jvComprobar"));
    const aviso = nodo("p", "espectador-aviso");
    aviso.setAttribute("role", "alert");
    caja.append(aviso);
    return caja;
  };
  /** Los lugares que ya se vieron y son de quien mira (`mi-premio.ts`, `suyos`). */
  const losMios = (s: LoQueSalio): number[] => premio?.suyos(s) ?? [];
  /** Salió su nombre, aunque ya no sea suyo: a esa persona no se le dice que no le tocó. */
  const salioSuNombre = (s: LoQueSalio): boolean => !!premio?.conSuNombre(s).length;
  /** En un sorteo de turnos nadie gana ni pierde: el lugar de quien mira, contando desde uno. */
  const miTurno = (s: LoQueSalio): number | null => {
    const yo = soy.yo();
    if (!s.turnos || yo === null) return null;
    const k = s.ganadores.findIndex((i) => nombreDePersona(s.nombres[i] ?? "") === nombreDePersona(yo));
    return k < 0 ? null : k + 1;
  };
  function mandarLaFoto({ nombre, premio: lleva, de }: Omit<Gano, "duda">, aviso: Element | null): void {
    const antes = marcha;
    if (de) void mandarMiFoto(de.s, nombre, lleva, de.red, () => antes === marcha).catch(() => void (aviso && (aviso.textContent = t("espCompartirFallo"))));
  }
  function ponerMiFoto(caja: HTMLElement, s: LoQueSalio): void {
    const yo = soy.elegido(), mios = losMios(s), k = mios.at(-1), red = pizarra?.d?.net;
    if (yo === null || k === undefined) return;
    const b = boton("vv-tecla", "compartir");
    b.dataset.miFoto = nombreDePersona(yo);
    b.textContent = t("vvMandarMia");
    b.addEventListener("click", () => mandarLaFoto({ nombre: nombreDePersona(yo), premio: loQueSeLleva(s.premio, mios), de: { s, k, red } }, capa.querySelector(".espectador-aviso")));
    caja.prepend(b);
    // Se acaba de elegir, y pudo tocar el nombre de otra persona: lo corrige acá, sin cerrar nada.
    const no = salida?.tarde && festejando() ? noSoyYo(corregir()) : null;
    if (no) caja.append(no);
  }
  /** Buscarse de nuevo, mientras haya dónde y una pregunta que se pueda ver. */
  const corregir = (): (() => void) | null => (lugarDeSoy.hasAttribute("data-va") && (espera || salida || cara === "viaje") ? () => soy.noSoy() : null);
  /** Cambió quién es con el resultado a la vista: lo que decía del nombre de antes (su fiesta, su foto) se arma de nuevo. */
  function volverADecirQuienGano(): void {
    const e = salida, foto = escena.querySelector<HTMLElement>(".vv-acciones [data-mi-foto]"), yo = soy.elegido();
    if (!e || (cara !== "todos" && cara !== "gano")) return;
    const deOtro = foto !== null && foto.dataset.miFoto !== (yo === null ? "" : nombreDePersona(yo));
    if (deOtro && e.acciones) e.acciones = armarAcciones(e.s);
    if (cara === "gano" && !deOtro) return;
    volverAArmar(e);
  }
  function volverAArmar(e: NonNullable<typeof salida>, como?: "ya"): void {
    puesta = "";
    if (cara === "gano" && e.k !== null) verGano(e, e.k, null, como);
    else verTodos();
  }
  /** La sala lo marcó como que no está, sorteó lo suyo de nuevo o ya apareció: la fiesta y sus botones dicen otra cosa. */
  function siCambioLoSuyo(): void {
    const e = salida, suyos = e ? losMios(e.s).join() : "";
    if (!e || suyos === e.suyos) return;
    e.suyos = suyos;
    if (e.acciones) e.acciones = armarAcciones(e.s);
    volverAArmar(e, "ya");
  }
  /**
   * Quien ganó se queda en su fiesta hasta que la cierra: pasa a ver a todos, y la marca de arriba la vuelve a abrir, con No soy yo adentro. Con
   * Ver a todos abajo la cruz no va. Si detrás no hay nadie más para ver tampoco, siempre que No soy yo ya esté en la fiesta: sin él, la cruz es el
   * único camino de quien se eligió mal. Con el zoom al 200 % No soy yo no entra (noche.css), y ahí la cruz se ve.
   */
  function ponerElCierre(): void {
    const e = salida;
    if (!e || !festejando() || escena.querySelector(".vv-cerrar, .vv-ver-todos")) return;
    const x = boton("vv-boton vv-cerrar", "cerrar");
    x.toggleAttribute("data-angosto", e.s.vistos.length + e.s.cerrados.length < 2 && escena.querySelector("[data-no-soy]") !== null);
    x.setAttribute("aria-label", t("comoCerrar"));
    x.addEventListener("click", verTodos);
    escena.append(x);
  }

  /** Cuándo fue el golpe de esto, si se vio acá recién. El del premio anterior no vale: la sala pudo saltar el show de este. */
  const elGolpeDe = (s: LoQueSalio): number | null => {
    if (!golpe || performance.now() - golpe.t >= RECIEN_MS) return null;
    const son = new Set(golpe.nombres.map(nombreDePersona));
    return (s.recien === null ? s.vistos : [s.recien]).some((k) => son.has(nombreDePersona(s.nombres[s.ganadores[k] ?? -1] ?? ""))) ? golpe.t : null;
  };

  const loQueQueda = (s: LoQueSalio): string => {
    const mios = losMios(s), faltan = s.total - s.vistos.length - s.cerrados.length, turno = miTurno(s);
    if (turno !== null) return t("jvTurno").replace("{n}", String(turno));
    // La sala marcó que no está: la línea de al lado le dice que se acerque ya, y nada le dice que el premio es suyo.
    if (!mios.length && salioSuNombre(s)) return "";
    if (salida?.k !== null && salida?.k !== undefined && mios.includes(salida.k)) return leToco(s, "vvTuyo");
    if (mios.length) return leToco(s, "vvYaGanaste");
    if (s.cerrados.length && (faltan <= 0 || (salida && seCorto(salida)))) return "";
    if (faltan > 0 && salida && seCorto(salida)) return soy.yo() !== null && salida.sigue === t("jvTermino") ? t("vvGracias") : "";
    if (faltan <= 0 || s.turnos) return soy.yo() === null ? "" : t("vvGracias");
    return faltan === 1 ? t("vvQuedaUno") : t("vvQuedan").replace("{n}", String(faltan));
  };

  function verTodos(): void {
    const e = salida;
    if (!e) return;
    poner("todos", e.clave, () => {
      const h = nodo("h1", "vv-t", e.s.turnos ? t("turnsResultTitle") : ts("ganaron")), donde = nodo("div", "vv-tabla"), sigue = nodo("p", "jv-sigue", loQueSigue(e));
      sigue.setAttribute("role", "status");
      donde.tabIndex = 0;
      escena.append(h, donde, sigue);
      e.acciones?.querySelectorAll(".vv-ver-todos, .jv-sigue, [data-no-soy]").forEach((x) => x.remove());
      if (e.acciones) escena.append(e.acciones);
      ponerLaSalida();
      // Si no entran todos en un celular parado, cada uno en un renglón bajo: con cinco, el último nombre quedaba cortado (noche.css).
      const juntarlos = (): void => {
        donde.classList.remove("vv-juntos");
        donde.classList.toggle("vv-juntos", (donde.firstElementChild as HTMLElement).offsetHeight > donde.clientHeight + 1);
      };
      const ponerla = (lista: HTMLElement): void => {
        donde.replaceChildren(lista);
        juntarlos();
        // Lo suyo, desde arriba: en una pantalla muy baja no entra entero, y el nombre va primero. Por su lugar y no por dónde se la
        // ve: la fila todavía está entrando desde abajo.
        const suyo = lista.querySelector<HTMLElement>(".soy");
        if (!suyo) return;
        donde.scrollTop = suyo.offsetTop - lista.offsetTop - 6;
        // En una pantalla baja se desplaza todo, y no la lista (noche.css): lo justo para que lo suyo se vea entero.
        if (donde.scrollHeight <= donde.clientHeight + 1) cuerpo.scrollTop = suyo.offsetTop + suyo.offsetHeight + 12 - cuerpo.clientHeight;
      };
      // Los nombres ya, escritos. Con sus personajes, en cuanto está el show, que casi siempre ya bajó: ni se llega a ver el cambio.
      ponerla(listaDeTexto(e.s, soy.yo()));
      // Al girar el celular entran más o menos.
      if (typeof ResizeObserver === "function") new ResizeObserver(juntarlos).observe(donde);
      void conPaciencia(() => tablaDeTodos(e.s, soy.yo()), () => donde.isConnected).then((tabla) => tabla && donde.isConnected && ponerla(tabla));
    });
    ponerMarca();
  }
  /** Quien se buscó con el resultado a la vista, y ganó, se entera acá. */
  const ponerMarca = (): void => {
    const e = salida;
    // Es su fiesta: ya no pasa sola a ver a todos.
    if (festejando()) window.clearTimeout(relojDeTodos);
    // Mientras se festeja a otra persona, el botón principal no es para mandar la foto de quien mira.
    const caja = e?.acciones ?? (cara === "todos" || festejando() ? escena.querySelector<HTMLElement>(".vv-acciones") : null);
    if (!e || !caja || !losMios(e.s).length || caja.querySelector("[data-mi-foto]")) return;
    const h = escena.querySelector<HTMLElement>("h1.espectador-ganadores");
    if (h && e.k !== null) decirQuienGano(h, e.s, e.k);
    e.tarde = true;
    ponerMiFoto(caja, e.s);
    caja.querySelector(".vv-tecla:is([data-compartir], [data-otra-vez])")?.classList.replace("vv-tecla", "vv-boton");
    ponerElCierre();
  };

  const decirQuienGano = (h: HTMLElement, s: LoQueSalio, k: number): void => {
    const quien = nombreDePersona(s.nombres[s.ganadores[k] ?? -1] ?? ""), premio = premioDe(s, k);
    h.replaceChildren(`${ts(losMios(s).includes(k) ? "ganasteYa" : "gano")} `, nodo("span", "", quien), premio ? `, ${premio}` : "");
  };
  /** La noche terminó, o la página de la sala se recargó a mitad de los premios: los que faltan ya no salen acá. */
  const seCorto = (e: NonNullable<typeof salida>): boolean => e.sigue === t("jvTermino") || e.sigue === t("espFinFaltanSala");
  /**
   * Quién no estaba. A quien mira y ya no tiene lo que salió con su nombre se le dice siempre por qué, y a quién hablarle: también con la noche
   * terminada, o si la sala ya arma otra lista y no lo repite.
   */
  const loQueFalto = ({ s, falto }: NonNullable<typeof salida>): string => falto || (salioSuNombre(s) && !losMios(s).length ? t(premio?.seLoQuitaron(s) ? "jvTuPremioYa" : "jvNoEstas") : "");
  const loQueSigue = (e: NonNullable<typeof salida>): string => [loQueFalto(e), e.sigue].filter(Boolean).join(" ");
  /** Con quien ganó a la vista, lo que sigue lo dice el pie. Que se cortó, o que no estaba, va escrito al lado de los botones. */
  function ponerQueSeCorto(): void {
    const e = salida, caja = cara === "gano" ? escena.querySelector<HTMLElement>(".vv-acciones") : null;
    if (!e || !caja) return;
    let linea = caja.querySelector<HTMLElement>(".jv-sigue");
    const falto = loQueFalto(e), dice = seCorto(e) || (falto && e.sigue === t("jvEmpieza")) ? loQueSigue(e) : falto;
    if (!dice) return linea?.remove();
    if (!linea) {
      linea = nodo("p", "jv-sigue");
      linea.setAttribute("role", "status");
      const suyo = caja.querySelector(".vv-suyo");
      if (suyo) suyo.after(linea);
      else caja.prepend(linea);
    }
    if (linea.textContent !== dice) linea.textContent = dice;
  }

  /**
   * La noche terminó con premios que ya no van a salir acá: no están los botones del final, y hay que poder seguir. El enlace del
   * sorteo no se ofrece, que los abre a todos.
   */
  function ponerLaSalida(): void {
    const e = salida;
    if (!e || e.terminado || (cara !== "gano" && cara !== "todos")) return;
    // Mientras se festeja a quien acaba de ganar, Ver el show es de un premio de antes: va en segundo plano, y no parece la repetición de este.
    const ver = losMios(e.s).length ? null : e.acciones?.querySelector("[data-otra-vez]"), fiesta = cara === "gano" && e.sigue !== t("jvTermino");
    ver?.classList.toggle("vv-tecla", !fiesta);
    ver?.classList.toggle("vv-boton", fiesta);
    const antes = escena.querySelector("[data-irse]");
    if (e.sigue !== t("jvTermino")) return antes?.remove();
    if (antes) return;
    let caja = escena.querySelector<HTMLElement>(".vv-acciones");
    if (!caja) {
      caja = nodo("div", "vv-acciones");
      escena.append(caja);
    }
    // Quien ganó tiene antes la suya: mandar su foto.
    const ir = boton(caja.querySelector(".vv-tecla") ? "vv-boton" : "vv-tecla", "afuera");
    ir.dataset.irse = "";
    ir.textContent = t("espIrALaPagina");
    ir.addEventListener("click", op.irse);
    caja.append(ir);
  }

  const verGano = (e: NonNullable<typeof salida>, k: number, desde: number | null, como: "cuadritos" | "ya" = desde !== null ? "ya" : "cuadritos"): void => {
    const mia = losMios(e.s).includes(k);
    poner("gano", e.clave, () => {
      // A la vista hasta que la escena está pintada: con mala señal tarda, y quién ganó se lee igual.
      const p = nodo("h1", "espectador-ganadores");
      decirQuienGano(p, e.s, k);
      escena.append(p);
      if (e.acciones) {
        escena.append(e.acciones);
        if (e.s.total > 1 && e.terminado) {
          // Los que faltan ver juntos: en unos segundos solos, o con un toque. Con premios por salir, no: ahí va un botón solo.
          const ver = boton("vv-boton vv-ver-todos", "equipos");
          ver.textContent = t("vvVerTodos");
          ver.addEventListener("click", verTodos);
          e.acciones.append(ver);
        }
      } else {
        // Vacía no ocupa nada (noche.css).
        const caja = nodo("div", "vv-acciones vv-sola");
        if (mia) ponerMiFoto(caja, e.s);
        escena.append(caja);
      }
      ponerQueSeCorto();
      ponerLaSalida();
      ponerElCierre();
      // Puede bajar tarde: si para entonces se ve otra cosa, ni la tapa ni la cambia.
      const sigue = (): boolean => p.isConnected;
      void pintarAQuienGano(escena, e.s, k, desde, sigue, () => losMios(e.s).includes(k)).then(() => p.classList.add("sr-only"), () => sigue() && verTodos());
    }, como);
    if (e.terminado && e.s.total > 1 && !mia) relojDeTodos = window.setTimeout(verTodos, TODOS_TRAS_MS);
  };

  /** Su ventanilla del micro, cada vez que pasa. En la espera se mira varias veces por segundo: el micro que recién entra también. */
  function marcarMiVentanilla(lista: readonly string[]): void {
    const yo = soy.yo(), dice = yo === null ? null : nombreDePersona(yo), personas = paraMostrar(lista);
    const caravana = caravanaDe(personas.length);
    for (const m of document.querySelectorAll<HTMLElement>(".mi-micro")) {
      const suben = pasajerosDe(caravana, cualMicro(caravana, Number(m.dataset.n))), asientos = m.querySelectorAll(".mi-gente");
      suben.forEach((quien, i) => asientos[i]?.toggleAttribute("data-yo", dice !== null && nombreDePersona(personas[quien] ?? "") === dice));
    }
  }

  /** Se la manda en cada lectura: la misma lista sigue siendo la misma. Con otra, cómo se lee cada quien puede cambiar. */
  function saberLaLista(ns: readonly string[]): void {
    if (ns.length === nombres.length && ns.every((n, i) => n === nombres[i])) return;
    nombres = ns;
    ponerElPie();
  }

  /** Lo que se está por ver tapa la pregunta abierta encima de otra cosa: se cierra, y lo escrito queda para cuando vuelva a tocar Buscarme. */
  const soltarLaBusqueda = (): void => {
    if (!capa.hasAttribute("data-busca")) return;
    delete capa.dataset.busca;
    soy.dejar();
  };

  const ganoSinVer = (p: Pendiente): boolean => !!premio?.suyos(p.s).some((k) => p.sinVer.includes(k));
  /** Lo primero que esta persona tiene que saber de lo que acá no se vio: que ganó, o que ganó alguien de su mismo nombre. */
  const loPendiente = (): { que: "suyo" | "tocayo"; p: Pendiente } | null => {
    const suyo = sinVerse.find(ganoSinVer);
    if (suyo) return { que: "suyo", p: suyo };
    // Si desde entonces ganó quien mira, lo de quien se llama igual ya es viejo y le haría dudar.
    const tocayo = sinVerse.find(({ s }) => !!premio?.tocayos(s) && !yaSeLeDijo(suNoche, s.ronda) && (premio.mio()?.ronda ?? 0) <= s.ronda);
    return tocayo ? { que: "tocayo", p: tocayo } : null;
  };
  /** Lo que ganó y no vio queda anotado: recargar no se lo hace perder. */
  const guardarLoPendiente = (): void => {
    const yo = soy.elegido();
    if (yo !== null) anotarPorContar(suNoche, yo, sinVerse.filter(ganoSinVer).map(({ d, era }) => ({ ...d, era: era === yo })));
  };
  /**
   * Se lo dice como un momento y no como un cartel: 3, 2, 1 y su fiesta. Con un sorteo en marcha espera a que termine, que nada lo interrumpe.
   * `toco`: acaba de decir quién es, y si ganó, la respuesta es en ese toque. El resultado a la vista puede ser de un sorteo anterior al que la
   * sala ya juega: ahí no terminó nada, y espera.
   */
  function decirLoPendiente(toco = false): void {
    const { que, p } = loPendiente() ?? {};
    if (!que || !p || !premio || seCuenta() || hayShow() || capa.classList.contains("detras") || soy.estado() === "pregunta" || capa.querySelector(".vv-premio")) return;
    /** Nada en marcha. Se mira también al terminar de contar: en el medio la sala pudo sellar otro, y su cuenta no se tapa. */
    const hayCalma = (): boolean => {
      if (toco && que === "suyo") return true;
      const termino = cara === "aviso" ? fin : salida?.sigue === t("jvTermino") || (salida?.terminado === true && (pizarra?.x === "c" || salida.s.ronda === pizarra?.d?.r) && performance.now() - (golpe?.t ?? Number.NEGATIVE_INFINITY) > TODOS_TRAS_MS);
      return !festejando() && (pizarra?.x === "e" || termino);
    };
    if (!hayCalma()) return;
    void tresDosUno(capa).then((entera) => {
      // Se cortó porque empezó un juego, o en el medio dejó de ser suyo: queda para después, o no va.
      if (!entera || loPendiente()?.p !== p || !premio || hayShow() || capa.classList.contains("detras") || !hayCalma()) return;
      const suyos = que === "suyo" ? premio.suyos(p.s) : [...p.s.vistos];
      sinVerse = sinVerse.filter((x) => x !== p);
      premio.anotar({ ...p.s, vistos: suyos, cerrados: p.s.vistos.filter((k) => !suyos.includes(k)) }, p.d.net, p.era);
      if (que === "tocayo") {
        anotarQueSeLeDijo(suNoche, p.s.ronda);
        premio.abrir(p.s);
      } else {
        anotarQueVi(p.d, suyos);
        const g = premio.mio();
        // Si después ganó otro, el que queda anotado es el último.
        if (g?.ronda === p.s.ronda) anotarQueSalio(suNoche, soy.elegido() ?? "", g.premio, g.duda, g.ronda);
        vibrar("cartel");
        premio.abrir(undefined, p.s.ronda);
      }
      guardarLoPendiente();
      ponerElPie();
    });
  }
  /** Lo del sorteo que no vio, donde ganó alguien de su mismo nombre: entre dos sorteos, y nunca encima de uno en marcha. */
  function decirDelTocayo(): void {
    decirLoPendiente();
    // Desde entonces ganó quien mira: esa noticia ya es vieja, y encima de lo suyo le haría dudar.
    if (porDecir && (premio?.mio()?.ronda ?? 0) > porDecir.ronda) porDecir = null;
    const calma = pizarra?.x === "e" || (cara === "aviso" ? fin : salida?.sigue === t("jvTermino"));
    if (!porDecir || !calma || hayShow() || capa.classList.contains("detras") || soy.estado() === "pregunta" || capa.querySelector(".vv-premio")) return;
    premio?.abrir(porDecir);
    anotarQueSeLeDijo(suNoche, porDecir.ronda);
    porDecir = null;
  }

  /* ---------------------------------------------------------------- lo que pide `celular.ts` */

  const caras = (): Caras => ({
    el: cuerpo,
    lugarDeSoy: () => lugarDeSoy,
    linea(clave, texto) {
      // Ya sale otro juego.
      if (texto === t("cortinaNumero")) cerrarLoDeEncima();
      if (texto === t("jvAbriendo") && (cuerpo.dataset.cara === "abriendo" || cara === "quien")) {
        // Lo primero que se ve es la entrada, y ahí se queda hasta saber en qué va la noche.
        cuerpo.dataset.cara = "espera";
        return;
      }
      cuerpo.dataset.cara = "linea";
      // El juego la tapa cuando sale: hasta ahí, quien se está buscando termina.
      if (cara === "quien" && texto === t("cortinaNumero") && sigueBuscandose(() => this.linea(clave, texto, ""))) return;
      despuesDeContestar = null;
      // Sigue el viaje, o el juego que ya está por salir encima. Si el juego terminó sin mostrar a nadie, hay que mirar la sala.
      if (cara === "viaje" && (texto === t("cortinaNumero") || texto === t("jvAbriendo"))) return;
      soltarLaBusqueda();
      poner("linea", texto, () => {
        const yo = soy.yo(), dice = nodo("div", "vv-dice-hola"), h = nodo("h1", "", texto);
        h.setAttribute("role", "status");
        dice.append(h);
        escena.append(dice);
        if (yo !== null) escena.append(enGrande(yo));
      });
      ponerElPie("");
    },
    espera(o) {
      cuerpo.dataset.cara = "espera";
      salida = despuesDeContestar = null;
      suPremio = "";
      espera = { cortada: o.cortada, sinLista: o.sinLista, orden: o.orden, personas: o.personas };
      soy.preguntar(sePregunta(espera));
      verEspera();
      decirDelTocayo();
    },
    cuenta(o) {
      cuerpo.dataset.cara = "cuenta";
      if (cara !== "viaje") marcha++;
      // Se cerró la lista de otro sorteo: la ventana del premio de antes no tapa la cuenta. La que se abre durante la espera queda.
      if (o.clave !== suCuenta) cerrarElPremio();
      suCuenta = o.clave;
      salida = null;
      espera = null;
      suPremio = o.suPremio;
      const casi = o.falta === 0, frase = o.falta === null ? "espMomento" : claveDeLaEspera(o.falta), texto = t(casi && o.loLanzaAMano ? "jvLanza" : frase);
      if (sigueBuscandose(() => this.cuenta(o))) {
        // Mientras escribe no se le mueve nada. Que la lista se cerró y cuánto falta se lee arriba, en el lugar de En vivo (noche.css).
        if (!reloj.isConnected) capa.insertBefore(reloj, pie);
        if (reloj.textContent !== `${t("vvCerrada")} ${t(frase)}`) reloj.replaceChildren(nodo("span", "", t("vvCerrada")), ` ${t(frase)}`);
        return;
      }
      const conMicro = (): boolean => capa.classList.contains("con-micro");
      const abajo = (va = conMicro()): string => (suPremio ? suPremio : !va ? t("vvYaVamos") : casi && o.loLanzaAMano ? t("jvLanza") : frase === "cortinaNumero" ? t("cortinaNumero") : t(soy.yo() !== null ? "vvEnElMicro" : "vvYaVamos"));
      // Sin el micro (todavía baja, no bajó o el teléfono no lo dibuja) no quedaría nada que mirar: la frase se ve en grande (vivo.css).
      const decirLaFrase = (): void => {
        capa.toggleAttribute("data-sin-micro", !conMicro());
        ponerElPie(abajo());
      };
      // Quien entró por el nombre del enlace espera sin ver pasar los de la lista: en el micro va solo, con la figura que tiene en ella.
      const quienes = (): readonly string[] => {
        const yo = soy.yo();
        return o.nombres?.n ?? (yo === null ? [] : [yo]);
      };
      // Quien va solo en el micro sube cuando se encuentra.
      poner("viaje", o.nombres ? o.clave : `${o.clave}:${soy.yo() ?? ""}`, () => {
        capa.insertBefore(reloj, pie);
        reloj.textContent = texto;
        // Antes que el micro: mide lo que queda libre arriba del pie.
        ponerElPie(abajo(esperaElegida() === "micro"));
        vestirEspera(capa, () => ({
          ronda: o.ronda,
          nombres: paraMostrar(quienes()),
          ...(o.nombres ? {} : { caras: quienes().map(soy.clave) }),
          equipos: nombresDeLosEquipos(),
          premio: pizarra?.z ?? "",
          compas,
        }));
        decirLaFrase();
      });
      marcarMiVentanilla(quienes());
      const esta = o.falta === null ? undefined : { s: o.falta, ronda: o.ronda, juego: o.juego };
      if (!pintarEspera(reloj, texto, casi ? "cortinaNumero" : (frase as "espMomento" | "cortinaNumero"), "reloj", esta) && reloj.textContent !== texto) reloj.textContent = texto;
      reloj.dataset.faltan = o.falta === null ? "" : String(o.falta);
      if (cara === "viaje") decirLaFrase();
    },
    salio(o) {
      cuerpo.dataset.cara = "salio";
      espera = despuesDeContestar = null;
      const s = loQueSalio(o.cerrados.map((x) => x.lugar));
      if (!s) return false;
      // Es lo mismo que ya está. Si en el medio pasó otra cosa (un juego que se cortó), se vuelve a mostrar.
      const otraVez = salida?.clave === o.clave;
      if (salida && otraVez && /^(?:gano|todos):/.test(puesta)) {
        salida.sigue = o.sigue;
        salida.falto = o.falto;
        siCambioLoSuyo();
        const linea = cara === "todos" ? escena.querySelector(".jv-sigue") : null, dice = loQueSigue(salida);
        if (linea && linea.textContent !== dice) linea.textContent = dice;
        ponerQueSeCorto();
        ponerLaSalida();
        ponerElPie(loQueQueda(salida.s));
        decirDelTocayo();
        return false;
      }
      soy.preguntar(false);
      // Si estaba buscándose, primero lo que salió: puede volver a buscarse después.
      soy.dejar();
      delete capa.dataset.busca;
      premio?.anotar(s, pizarra?.d?.net);
      if (premio?.tocayos(s)) anotarQueSeLeDijo(suNoche, s.ronda);
      // Salió otro premio: lo de antes no lo tapa.
      cerrarElPremio();
      const recien = elGolpeDe(s);
      const e = (salida = { clave: o.clave, s, k: s.recien, terminado: o.terminado, sigue: o.sigue, falto: o.falto, suyos: losMios(s).join(), acciones: null as HTMLElement | null });
      // Con uno sin ver, también entre un premio y otro, o si la noche se corta antes del último: ahí está Ver el show.
      if (o.terminado || s.cerrados.length) e.acciones = armarAcciones(s);
      // De a uno se ve a quien acaba de ganar. Con todo terminado hace rato, o si salieron juntos, a todos.
      if (s.recien !== null && (s.total === 1 || !o.terminado || recien !== null)) verGano(e, s.recien, recien);
      else verTodos();
      // Sin show (menos movimiento, o la sala lo saltó) el golpe no se vio acá.
      if (!otraVez && recien === null && losMios(s).length && (s.recien === null || losMios(s).includes(s.recien))) vibrar("cartel");
      ponerElPie(loQueQueda(s));
      return true;
    },
    mio() {
      if (salida && (cara === "todos" || cara === "gano")) ponerMarca();
      if (salida) ponerElPie(loQueQueda(salida.s));
    },
    aviso(texto) {
      cuerpo.dataset.cara = "aviso";
      despuesDeContestar = null;
      soy.preguntar(false);
      soltarLaBusqueda();
      fin = texto === t("jvTermino");
      poner("aviso", texto, () => {
        const dice = nodo("div", "vv-dice-hola"), h = nodo("h1", "", texto);
        h.setAttribute("role", "alert");
        dice.append(h);
        escena.append(dice);
      }, "ya");
      decirDelTocayo();
    },
  });

  return {
    capa,
    caras(_, corre) {
      hayShow = corre;
      return caras();
    },
    soy(noche, alElegir, sePuedeArreglar = () => false, entero = false) {
      let eligio = false;
      suNoche = noche;
      premio = crearMiPremio(capa, noche, {
        elegido: () => soy.elegido(),
        // Con un resultado a la vista, `nombres` es la de ese sorteo, y la que se arma va aparte.
        lista: () => (otros.de.length ? otros.de : nombres),
        corregir,
        mandar: mandarLaFoto,
        figura: enGrande,
      });
      soy = crearSoy(v, noche, {
        alElegir(n) {
          eligio = n !== null;
          alElegir(n);
        },
        sePuedeArreglar,
        claves,
        tambien,
        entero,
        // Con lo suyo por ver también: Buscarme le taparía la marca, y no se tiene que buscar.
        yaGano: () => !!soy && (!!premio?.mio() || loPendiente()?.que === "suyo"),
        alCambiar() {
          tocando = true;
          if (eligio) premio?.seEligio();
          const pregunta = soy.estado() === "pregunta", sigue = despuesDeContestar;
          document.documentElement.dataset.yo = soy.yo() === null ? "" : "1";
          // Con otra cosa a la vista la pregunta la tapa entera, y vuelve. Durante el viaje su ventanilla queda marcada desde ahora.
          if (espera) verEspera();
          else if (pregunta && (salida || cara === "viaje")) capa.dataset.busca = "";
          else if (!pregunta && sigue) sigue();
          if (!pregunta) delete capa.dataset.busca;
          if (eligio && salida) salida.aca = true;
          if (salida) salida.suyos = losMios(salida.s).join();
          if (eligio) guardarLoPendiente();
          volverADecirQuienGano();
          ponerElPie(salida ? loQueQueda(salida.s) : pieTexto);
          tocando = false;
          // Se buscó tarde y ya había ganado: se entera en este mismo toque, con su premio y qué hacer.
          const suyo = eligio ? premio?.mio() : null;
          if (suyo) {
            // Queda anotado: si se apaga la pantalla o recarga, la marca vuelve.
            anotarQueSalio(noche, soy.elegido() ?? "", suyo.premio, suyo.duda, suyo.ronda, suyo.suyos);
            vibrar("cartel");
            if (!festejando()) premio?.abrir();
          } else if (eligio && loPendiente()) decirLoPendiente(true);
          else if (eligio) {
            // O ganó alguien de su mismo nombre. Con ese resultado a la vista ya lo dice la línea de abajo. Con el que sigue ya sellado
            // espera a que termine: nada tapa la cuenta.
            const s = premio?.elDelTocayo() ?? null, aLaVista = s !== null && s.ronda === salida?.s.ronda;
            if (aLaVista) anotarQueSeLeDijo(noche, s.ronda);
            porDecir = aLaVista ? null : s;
            decirDelTocayo();
          }
          eligio = false;
        },
      });
      // Quien vuelve a entrar ve su nombre mientras se abre la noche, y si ya ganó, lo suyo: no la pregunta que ya contestó.
      const yo = soy.yo();
      for (const d of yo === null ? [] : porContar(noche)) {
        const vi = loQueVi(d), sinVer = d.g.map(([k]) => k).filter((k) => !vi.has(k));
        const era = d.era ? yo : null;
        if (sinVer.length) sinVerse.push(pendienteDe(d, era, sinVer, premio.anotar(loDeAntes(d, sinVer), d.net, era)));
      }
      if (yo !== null) {
        const h = nodo("h1", "jv-soy-hola");
        saludar(h, yo);
        escena.append(h);
        ponerElPie();
      }
      return soy;
    },
    lista: saberLaLista,
    // Quien entra con la cuenta empezada juega sin la tarjeta, que es la que despide al micro: quedaría encima de todo el juego.
    alVerseElJuego() {
      bajarDelMicro();
      soltarLaBusqueda();
      // El mundo quieto avisa que arrancó antes de que la capa se corra: quién sos va abajo desde ya.
      ponerElPie();
    },
    salioAntes(d, o) {
      if (!premio) return;
      // Lo que acá no se vio no se dice, salvo que ya se lo haya contado antes de recargar.
      const r = recordado(suNoche), yaContados = r?.salio && r.ronda === d.r && r.nombre === soy.elegido() ? (r.lugares ?? o.sinVer) : [], sinVer = o.sinVer.filter((k) => !yaContados.includes(k)), era = o.eligioAntes ? soy.elegido() : null;
      const antes = premio.mio(), yaSabia = premio.elDelTocayo(d.r) !== null, s = premio.anotar(loDeAntes(d, sinVer), d.net, era), g = premio.mio();
      sinVerse = [...sinVerse.filter((p) => p.d.r !== d.r), ...(sinVer.length ? [pendienteDe(d, era, sinVer, s)] : [])];
      guardarLoPendiente();
      if (premio.tocayos(s) && !yaSabia && !yaSeLeDijo(suNoche, d.r)) porDecir = s;
      // Es de este sorteo, y no lo sabía: ni lo vio salir, ni quedó anotado antes de recargar.
      if (g?.de?.s === s) {
        const nuevo = !antes || (antes.ronda ?? d.r) !== d.r || antes.premio !== g.premio;
        anotarQueSalio(suNoche, soy.elegido() ?? "", g.premio, g.duda, d.r, g.suyos);
        if (nuevo && !capa.classList.contains("detras")) vibrar("cartel");
        // Sin ningún sorteo en marcha es su fiesta, ahora, también con el resultado de otro a la vista. Con el que sigue ya sellado le queda
        // la marca, y nada tapa la espera.
        if (nuevo && o.tranquila && soy.estado() !== "pregunta") premio.abrir();
      }
      decirDelTocayo();
      ponerElPie();
    },
    ponerSoy(si, ns, mas = []) {
      if (mas.length !== otros.de.length || mas.some((n, i) => n !== otros.de[i])) {
        const clave = claves(mas);
        otros = { de: mas, por: new Map(mas.map((n) => [n, clave(n)])) };
      }
      const laHay = ns !== null || !pizarra?.l;
      soy.hayLista(laHay);
      if (ns) {
        soy.poner(ns);
        saberLaLista(ns);
        ponerGrupo();
        if (!pie.hidden) ponerElPie();
      }
      sinNadie = ns !== null && ns.length === 0;
      lugarDeSoy.toggleAttribute("data-va", si && !sinNadie);
      if (espera) {
        soy.preguntar(sePregunta(espera));
        verEspera();
      }
    },
    alLeer(p) {
      pizarra = p;
      premio?.marcas(p);
      ponerElLugar(fondo, p.g);
      ponerPremios();
    },
    roto(porque: PorQueNoAbre = "no-esta") {
      document.body.prepend(capa);
      capa.className = "";
      delete capa.dataset.busca;
      puesta = "";
      poner("aviso", "roto", () => {
        const dice = nodo("div", "vv-dice-hola"), h = nodo("h1", "", t(NO_ABRE[porque][0])), ir = boton("vv-tecla"), sinAbrir = porque === "no-se-entiende";
        h.setAttribute("role", "alert");
        ir.textContent = t(sinAbrir ? "espProbar" : "espIrALaPagina");
        ir.addEventListener("click", sinAbrir ? (op.recargar ?? op.irse) : op.irse);
        dice.append(h);
        const [, sigue] = NO_ABRE[porque];
        if (sigue) dice.append(nodo("p", "vv-nota", t(sigue)));
        escena.append(dice, ir);
        void animar(ir, [{ transform: "translateY(90px)" }, { transform: "none" }], 380, { easing: REBOTE });
      }, "ya");
    },
    irse: op.irse,
  };
}
