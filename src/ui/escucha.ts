import "../version-nueva";
import {
  CAPAS_SHOW,
  IDENTIDADES,
  IDENTIDADES_DEL_SELECTOR,
  MOVIMIENTO_DEL_SHOW,
  SEGUNDO_DEL_GOLPE,
  SEMILLA_DE_LA_ESCUCHA,
  HORA_DEL_SOLO_BOMBO,
  armarBanda,
  nivelDelShow,
  perfilDeIdentidad,
  rematDeHoyEn,
  tocarMusicaEn,
  type CapaShow,
  type IdentidadDelJuego,
} from "../music";
import { reanudarSiHaceFalta } from "../sound";
import type { RitmoId } from "../ritmos/elegidos";
import { compasQueVa, tocarEnVivo } from "../ritmos/en-vivo";
import { estiloDeLaDireccion, LOS_ESTILOS, type Estilo } from "../ritmos/estilo";
import { muestraDe } from "../ritmos/estilos";
import { sonarAunEnSilencio } from "../ritmos/silencio";
import { seccionDeRitmos } from "./escucha-ritmos";
import { conMotivo, conVoto, esDe, guardarRegistro, leerRegistro, porVolverAVotar, registroEnTexto, votoNuevo, type VotoDeRitmo } from "./escucha-registro";
import { mandarTexto } from "./mandar";
import "../sonidos/noche-del-salar";
import { idiomaDeLaEscucha, nombreDeEtiqueta, nombreDeJuego, ritmoConEstilo, texto, type IdiomaEscucha } from "./escucha-textos";

/**
 * La página de escucha: los ocho ritmos para escuchar y votar, sin prender nada en el sitio: ninguna música nueva suena en
 * producción hasta que alguien la escuche y la elija acá. Con `&mesa=1` suma, para quien trabaja en la música, la mesa por juego:
 * las candidatas de cada uno, armadas con el secuenciador de `src/music.ts` (síntesis, sin samples), con su ruleta de votos manual.
 *
 * Está aparte del selector y de cualquier enlace del sitio: solo abre con `?escucha=1`, como la bandera
 * de `videoDescarga` en `src/flags.ts`. Va en el build (`escucha.html` está en `rollupOptions.input` de
 * `vite.config.ts`), sin enlaces desde ninguna página, fuera del mapa del sitio y con noindex, para abrirla en el
 * celular, en la tablet y en el parlante del proyector.
 *
 * El enlace de prueba del adelgazado abre un show con `?musicagracia=1`. La bandera se lee una sola vez, al armar
 * la sesión de música: una sesión armada con ella sigue con el adelgazado prendido hasta recargar la página.
 */

/** Qué fase (o el show entero) se toca, con desde cuándo y cuánto dura, en segundos desde el inicio del show. */
export type FaseDeEscucha = CapaShow | "todo";

/** Cuánto sigue sonando el golpe de quien gana: sin esto quedaba afuera de lo que se graba y no se oía. */
export const COLA_DEL_GOLPE = 2.5;

export function tramoDeFase(fase: FaseDeEscucha): { desde: number; dura: number } {
  const { espera, tension, remate, festejo } = MOVIMIENTO_DEL_SHOW;
  if (fase === "espera") return { desde: 0, dura: espera };
  if (fase === "tension") return { desde: espera, dura: tension };
  // El momento del ganador termina con el golpe y su cola.
  if (fase === "remate") return { desde: espera + tension, dura: remate + COLA_DEL_GOLPE };
  if (fase === "festejo") return { desde: SEGUNDO_DEL_GOLPE, dura: festejo };
  return { desde: 0, dura: SEGUNDO_DEL_GOLPE + festejo };
}

/** La bandera de la página: sin `?escucha=1` se ve solo la nota de que está apagada. */
export function escuchaPrendida(busqueda: string = typeof location === "undefined" ? "" : location.search): boolean {
  return new URLSearchParams(busqueda).get("escucha") === "1";
}

/** La mesa por juego se suma solo con `&mesa=1`: quien vino a votar los ritmos no la ve. */
export function mesaPrendida(busqueda: string = typeof location === "undefined" ? "" : location.search): boolean {
  return new URLSearchParams(busqueda).get("mesa") === "1";
}

/* ------------------------------------------------------- la ruleta de votos */

const CLAVE_VOTOS = "tinkazo.escucha.votos";
export type Votos = Record<string, number>;

/** El almacén donde viven los votos, o null en pruebas: cada votación se anota en este navegador, a mano. */
export const almacenDeVotos = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** Una cuenta de votos válida: un entero de cero para arriba (ni infinitos, ni decimales, ni texto). */
const esCuenta = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

/** Los votos de este navegador: {juego: cuenta}. Lo guardado que no tiene forma de cuenta de votos se ignora. */
export function votosDe(almacen: Storage | null = almacenDeVotos()): Votos {
  if (!almacen) return {};
  try {
    const crudo = almacen.getItem(CLAVE_VOTOS);
    if (!crudo) return {};
    const datos = JSON.parse(crudo) as unknown;
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) return {};
    const votos: Votos = {};
    for (const [juego, n] of Object.entries(datos)) if (esCuenta(n)) votos[juego] = n;
    return votos;
  } catch {
    return {};
  }
}

/** Un voto anotado: la cuenta de después y si quedó guardada en el almacén del navegador. */
export interface ResultadoDeVoto {
  votos: Votos;
  guardado: boolean;
}

/**
 * Los votos de esta sesión que el almacén no aceptó (cuota llena, modo privado, sin almacén). Sin esto, el
 * siguiente voto leía otra vez un almacén vacío y la cuenta se quedaba en 1. Se vacía cuando un voto se guarda.
 */
const respaldoPorAlmacen = new WeakMap<Storage, Votos>();
let respaldoSinAlmacen: Votos | null = null;

const respaldoDe = (almacen: Storage | null): Votos | null => (almacen ? (respaldoPorAlmacen.get(almacen) ?? null) : respaldoSinAlmacen);

function guardarRespaldo(almacen: Storage | null, votos: Votos | null): void {
  if (!almacen) respaldoSinAlmacen = votos;
  else if (votos) respaldoPorAlmacen.set(almacen, votos);
  else respaldoPorAlmacen.delete(almacen);
}

/** Para las pruebas: olvida los votos de la sesión que no se pudieron guardar. */
export function olvidarRespaldoDeVotos(): void {
  respaldoSinAlmacen = null;
}

/** Un voto más (o menos) para un juego. Si el almacén no lo acepta, la cuenta sigue en memoria y `guardado` es falso. */
export function anotarVoto(juego: string, delta: 1 | -1, almacen: Storage | null = almacenDeVotos()): ResultadoDeVoto {
  const votos = { ...(respaldoDe(almacen) ?? votosDe(almacen)) };
  const n = Math.max(0, (votos[juego] ?? 0) + delta);
  if (n === 0) delete votos[juego];
  else votos[juego] = n;
  let guardado = false;
  try {
    if (almacen) {
      almacen.setItem(CLAVE_VOTOS, JSON.stringify(votos));
      guardado = true;
    }
  } catch {
    /* que no se guarde no rompe la escucha: la cuenta sigue en memoria y la página lo avisa */
  }
  guardarRespaldo(almacen, guardado ? null : votos);
  return { votos, guardado };
}

/** Un voto más (o menos) para un juego, anotado en el almacén. Devuelve los votos de después. */
export function votar(juego: string, delta: 1 | -1, almacen: Storage | null = almacenDeVotos()): Votos {
  return anotarVoto(juego, delta, almacen).votos;
}

/* --------------------------------------------------------------- el audio */

/**
 * Renderiza el tramo de una fase con la identidad del juego, en un contexto sin conexión: la misma banda y el
 * mismo secuenciador que la página (`tocarMusicaEn`), con el remate del ganador en el golpe cuando el tramo lo
 * toca. Devuelve null si este navegador no sabe renderizar (las pruebas corren sin audio).
 */
export async function renderizarFase(fase: FaseDeEscucha, id: IdentidadDelJuego): Promise<AudioBuffer | null> {
  const Offline = (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Offline) return null;
  const { desde, dura } = tramoDeFase(fase);
  try {
    const ctx = new Offline(2, Math.ceil(44100 * dura), 44100);
    tocarMusicaEn(ctx, ctx.destination, {
      seed: SEMILLA_DE_LA_ESCUCHA,
      perfil: perfilDeIdentidad(id),
      segundos: dura,
      nivel: (t: number): number => nivelDelShow(t + desde),
      // Los últimos tres segundos del ganador son solo el bombo, como en el show (`musicFinal`).
      soloBomboDesde: HORA_DEL_SOLO_BOMBO >= desde ? HORA_DEL_SOLO_BOMBO - desde : undefined,
      // En el show en vivo la música calla en el golpe: lo que sigue es el remate y el festejo, aparte.
      hastaGolpe: SEGUNDO_DEL_GOLPE - desde,
    });
    if (fase !== "espera" && fase !== "tension") rematDeHoyEn(armarBanda(ctx, ctx.destination, SEMILLA_DE_LA_ESCUCHA, perfilDeIdentidad(id).trim, true), SEGUNDO_DEL_GOLPE - desde);
    return await ctx.startRendering();
  } catch {
    return null;
  }
}

let suenaAhora: AudioBufferSourceNode | null = null;
/** El ritmo que suena en vivo, en su propio contexto, y cómo cortarlo. */
let enVivo: { ctx: AudioContext; cortar: () => void; ritmo: RitmoId; desde: number } | null = null;
/** Qué hacer cuando la pieza que suena termina sola. */
let alCallar: (() => void) | null = null;

let contextoDeEscucha: AudioContext | null = null;

/**
 * El contexto de audio de la página, creado y reanudado en el mismo toque. En iPhone y Safari un contexto que nace
 * después de un render asíncrono nace suspendido (el gesto ya pasó) y la pieza no suena: por eso se pide desde el
 * manejador del clic, antes de esperar nada, y `hacerSonar` reutiliza el mismo. Devuelve null si el navegador no
 * sabe de audio.
 */
export function prepararContextoDeEscucha(): AudioContext | null {
  return (contextoDeEscucha = contextoListo(contextoDeEscucha));
}

/** Ese contexto, o uno nuevo si no hay, sonando desde este toque. */
function contextoListo(ctx: AudioContext | null): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    sonarAunEnSilencio();
    // Acá se escucha y nada más: con más margen, un celular cargado no cruje.
    const listo = ctx ?? new Ctor({ latencyHint: "playback" });
    reanudarSiHaceFalta(listo);
    return listo;
  } catch {
    return null;
  }
}

/** Corta la pieza que suena y suelta su nodo. */
export function pararSonido(): void {
  enVivo?.cortar();
  enVivo = null;
  const src = suenaAhora;
  suenaAhora = null;
  if (!src) return;
  src.onended = null;
  try {
    src.stop();
  } catch {
    /* ya había terminado */
  }
  try {
    src.disconnect();
  } catch {
    /* ya estaba suelto */
  }
}

/** Hace sonar un buffer ya renderizado, parando el anterior: una pieza a la vez, como en el parlante del stand. */
export function hacerSonar(buffer: AudioBuffer): boolean {
  try {
    const ctx = prepararContextoDeEscucha();
    if (!ctx) return false;
    pararSonido();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    // Al terminar solo, el nodo se suelta y deja de contar como la pieza que suena.
    src.onended = (): void => {
      if (suenaAhora === src) {
        suenaAhora = null;
        alCallar?.();
      }
      try {
        src.disconnect();
      } catch {
        /* ya estaba suelto */
      }
    };
    src.start();
    suenaAhora = src;
    return true;
  } catch {
    return false;
  }
}

/** El número del último pedido de pieza: una pieza que termina de armarse después de otro toque ya no suena. */
let ultimaPeticion = 0;

/** Cómo anda el pedido: armando la pieza, nada pendiente (suena o se canceló), o no se pudo. */
export type EstadoDelPedido = "preparando" | "listo" | "fallo";

interface DependenciasDelPedido {
  render: (fase: FaseDeEscucha, id: IdentidadDelJuego) => Promise<AudioBuffer | null>;
  sonar: (buffer: AudioBuffer) => boolean;
}

/** Arma algo y, solo si sigue siendo lo último que se pidió, lo hace sonar. Si no se pudo, lo dice. */
export async function pedirSonido(armar: () => Promise<AudioBuffer | null>, alEstado: (e: EstadoDelPedido) => void, sonar: (buffer: AudioBuffer) => boolean = hacerSonar): Promise<void> {
  const mia = ++ultimaPeticion;
  pararSonido();
  alEstado("preparando");
  let buffer: AudioBuffer | null = null;
  try {
    buffer = await armar();
  } catch {
    /* no se pudo armar: se avisa abajo */
  }
  if (mia !== ultimaPeticion) return;
  alEstado(buffer && sonar(buffer) ? "listo" : "fallo");
}

/**
 * Pide una pieza: la arma y, solo si sigue siendo el último pedido, la hace sonar. Una pieza larga (el show entero
 * tarda en armarse, sobre todo en un celular) no le gana a otra que se tocó después: manda el último toque, no el
 * último render en terminar. `alEstado` avisa cuando empieza y cuando termina el armado.
 */
export async function pedirPieza(
  fase: FaseDeEscucha,
  id: IdentidadDelJuego,
  alEstado: (e: EstadoDelPedido) => void = () => undefined,
  dep: DependenciasDelPedido = { render: renderizarFase, sonar: hacerSonar },
): Promise<void> {
  await pedirSonido(() => dep.render(fase, id), alEstado, dep.sonar);
}

/** Toca un ritmo en un estilo desde el mismo toque, sin armar nada antes, desde el principio o desde un compás. Corta lo que sonaba y cancela lo que se estaba armando. */
export function tocarRitmo(r: RitmoId, alEstado: (e: EstadoDelPedido) => void, estilo: Estilo = "tambores", desde = 0): void {
  const mia = ++ultimaPeticion;
  pararSonido();
  alEstado("preparando");
  const ctx = contextoListo(null);
  if (!ctx) return alEstado("fallo");
  try {
    const cortar = tocarEnVivo(ctx, r, (aviso) => {
      if (mia !== ultimaPeticion) return;
      if (aviso !== "suena") enVivo = null;
      alEstado(aviso === "mudo" ? "fallo" : "listo");
    }, { ...muestraDe(estilo, r), desde });
    enVivo = { ctx, cortar, ritmo: r, desde };
  } catch {
    void ctx.close()?.catch(() => undefined);
    alEstado("fallo");
  }
}

/** El ritmo que suena pasa a otro estilo y sigue en el mismo compás. Sin ninguno sonando no hace nada. */
export function cambiarDeEstilo(estilo: Estilo, alEstado: (e: EstadoDelPedido) => void): void {
  if (enVivo) tocarRitmo(enVivo.ritmo, alEstado, estilo, compasQueVa(enVivo.ritmo, enVivo.ctx.currentTime, enVivo.desde));
}

/** Corta lo que suena y cancela lo que todavía se está armando. */
export function pararPieza(alEstado: (e: EstadoDelPedido) => void = () => undefined): void {
  ultimaPeticion++;
  pararSonido();
  alEstado("listo");
}

/* ---------------------------------------------------------------- la página */

/** La cuenta de votos, con su nombre en singular cuando es uno solo. */
export const cuantosVotos = (n: number, lang: IdiomaEscucha): string => `${n} ${texto(lang, n === 1 ? "voto" : "votos")}`;

/** Calcula los votos de un juego con una orden de votación, para la tarjeta y para la prueba. */
export const votosDelJuego = (votos: Votos, juego: string): number => votos[juego] ?? 0;

export interface OpcionesEscucha {
  lang: IdiomaEscucha;
  prendida: boolean;
  /** Suma la mesa por juego. */
  mesa?: boolean;
  votos: Votos;
  /** Anota un voto más y devuelve los votos nuevos, con si quedaron guardados. */
  votarMas: (juego: string) => ResultadoDeVoto;
  /** Anota un voto menos y devuelve los votos nuevos, con si quedaron guardados. */
  votarMenos: (juego: string) => ResultadoDeVoto;
  /** Renderiza y hace sonar una pieza (la página real); en pruebas siembra un aviso al llamar. */
  reproducir: (fase: FaseDeEscucha, juego: string) => void;
  /** Corta lo que suena y lo que se está armando. */
  parar?: () => void;
  /** Los ocho ritmos: hace sonar uno, y su registro de votos. */
  ritmos?: Omit<Parameters<typeof seccionDeRitmos>[1], "lang">;
}

/** Arma la página entera en el documento. Es lo único que hace `escucha.ts` al cargar. */
export function armarEscucha(doc: Document, o: OpcionesEscucha): void {
  doc.title = texto(o.lang, "titulo");
  doc.documentElement.lang = o.lang;
  const raiz = doc.getElementById("escucha");
  if (!raiz) return;
  const t = (clave: Parameters<typeof texto>[1]): string => texto(o.lang, clave);

  if (!o.prendida) {
    raiz.innerHTML = `<p class="apagada">${t("apagada")}</p>`;
    return;
  }

  const encabezado = doc.createElement("header");
  const w = (doc.defaultView ?? window) as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown; OfflineAudioContext?: unknown };
  // El aviso sale solo cuando este navegador de verdad no puede tocar: sin contexto de audio o, en la mesa por juego, sin cómo armar la pieza.
  const hayAudio = !!(w.AudioContext || w.webkitAudioContext) && (!o.mesa || !!w.OfflineAudioContext);
  const otro: IdiomaEscucha = o.lang === "en" ? "es" : "en";
  encabezado.innerHTML = `<h1>${t("titulo")}</h1><p class="para">${t("ritmosPara")}</p><p class="nota"><a class="idioma" href="?escucha=1${o.mesa ? "&amp;mesa=1" : ""}&amp;lang=${otro}" lang="${otro}">${t("otroIdioma")}</a></p>${hayAudio ? "" : `<p class="aviso-sin-audio">${t("sinAudio")}</p>`}`;
  raiz.append(encabezado);
  if (o.ritmos) {
    // Quien cambia de idioma sigue en el estilo que eligió.
    const { estilo, cambiar } = o.ritmos, enlace = encabezado.querySelector<HTMLAnchorElement>(".idioma");
    const seguir = (e: Estilo): void => enlace?.setAttribute("href", `?escucha=1${o.mesa ? "&mesa=1" : ""}&lang=${otro}${e === "tambores" ? "" : `&estilo=${e}`}`);
    seguir(estilo);
    raiz.append(seccionDeRitmos(doc, { lang: o.lang, ...o.ritmos, cambiar: (e) => (seguir(e), cambiar(e)) }));
  }
  // Lo que pasa con la pieza (armándose, sonando o que no se pudo) y cómo cortarla. Va pegado abajo de la pantalla: arriba de la
  // página, en un celular, quien tocaba un juego del medio no lo veía.
  const estado = doc.createElement("p");
  estado.className = "estado";
  estado.id = "estado-escucha";
  estado.setAttribute("role", "status");
  estado.setAttribute("aria-live", "polite");
  const parar = doc.createElement("button");
  parar.type = "button";
  parar.className = "parar";
  parar.textContent = `■ ${t("parar")}`;
  parar.addEventListener("click", () => o.parar?.());
  parar.disabled = true;
  const barra = doc.createElement("div");
  barra.className = "barra";
  barra.append(estado, parar);
  raiz.after(barra);
  if (o.mesa) mesaPorJuego(doc, raiz, o);
}

/** La mesa donde se elige la música juego por juego, para quien trabaja en ella. */
function mesaPorJuego(doc: Document, raiz: HTMLElement, o: OpcionesEscucha): void {
  const t = (clave: Parameters<typeof texto>[1]): string => texto(o.lang, clave);
  const porJuego = doc.createElement("div");
  porJuego.className = "por-juego";
  porJuego.innerHTML = `<h2>${t("porJuego")}</h2><p>${t("subtitulo")}</p><p class="nota">${t("notaSemilla")}</p><p class="nota">${t("etiquetaTexto")}</p>`;
  raiz.append(porJuego);
  // El adelgazado de capas nace apagado: desde acá se abre un show de prueba con él prendido para escucharlo.
  const prueba = doc.createElement("p");
  prueba.className = "nota";
  const enlace = doc.createElement("a");
  enlace.className = "prueba-adelgazado";
  enlace.href = `/?demo=race&lead=3&musicagracia=1${o.lang === "en" ? "&lang=en" : ""}`;
  enlace.textContent = t("probarAdelgazado");
  prueba.append(enlace);
  porJuego.append(prueba);

  // Si el navegador no deja guardar un voto, se dice acá: la cuenta sigue mientras la página siga abierta.
  const avisoDeVotos = doc.createElement("p");
  avisoDeVotos.className = "aviso-votos";
  avisoDeVotos.setAttribute("role", "status");
  avisoDeVotos.setAttribute("aria-live", "polite");
  porJuego.append(avisoDeVotos);

  let ponerTitulo = true;
  for (const id of Object.values(IDENTIDADES)) {
    // Los ocho del selector van primero. Los que salieron de él, abajo y con su título.
    if (ponerTitulo && !IDENTIDADES_DEL_SELECTOR.includes(id.juego)) {
      ponerTitulo = false;
      const titulo = doc.createElement("p");
      titulo.className = "grupo";
      titulo.textContent = t("fueraDelSelector");
      raiz.append(titulo);
    }
    const nombre = nombreDeJuego(id.juego, o.lang);
    const tarjeta = doc.createElement("section");
    tarjeta.className = "tarjeta";
    tarjeta.dataset.juego = id.juego;

    const cabeza = doc.createElement("h2");
    cabeza.textContent = nombre;
    tarjeta.append(cabeza);

    const [largada, grupo, recta] = id.bpm;
    const datos = doc.createElement("p");
    datos.className = "datos";
    datos.textContent = `${t("tempo")}: ${largada} / ${grupo} / ${recta}`;
    tarjeta.append(datos);

    const etiquetas = doc.createElement("p");
    etiquetas.className = "etiquetas";
    etiquetas.innerHTML = `${t("ritmos")}: ${id.ritmos.map((r) => `<span class="chip">${nombreDeEtiqueta(r, o.lang)}</span>`).join(" ")}. ${t("instrumentos")}: ${id.instrumentos.map((d) => `<span class="chip">${nombreDeEtiqueta(d, o.lang)}</span>`).join(" ")}`;
    tarjeta.append(etiquetas);

    const capas = doc.createElement("div");
    capas.className = "capas";
    const capaTexto: Record<Exclude<FaseDeEscucha, "todo">, Parameters<typeof texto>[1]> = {
      espera: "capaEspera",
      tension: "capaTension",
      remate: "capaGanador",
      festejo: "capaFestejo",
    };
    for (const fase of [...CAPAS_SHOW, "todo"] as FaseDeEscucha[]) {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "tocar";
      b.dataset.fase = fase;
      b.textContent = fase === "todo" ? `▶ ${t("btnTodo")}` : `▶ ${t(capaTexto[fase])}`;
      b.addEventListener("click", () => o.reproducir(fase, id.juego));
      capas.append(b);
    }
    tarjeta.append(capas);

    const ruleta = doc.createElement("div");
    ruleta.className = "ruleta";
    const cuenta = doc.createElement("span");
    cuenta.className = "votos";
    cuenta.textContent = cuantosVotos(votosDelJuego(o.votos, id.juego), o.lang);
    const mas = doc.createElement("button");
    mas.type = "button";
    mas.className = "voto-mas";
    mas.textContent = t("votar");
    const menos = doc.createElement("button");
    menos.type = "button";
    menos.className = "voto-menos";
    menos.textContent = t("quitar");
    const alVotar = (f: (juego: string) => ResultadoDeVoto): void => {
      const { votos: nuevos, guardado } = f(id.juego);
      cuenta.textContent = cuantosVotos(votosDelJuego(nuevos, id.juego), o.lang);
      avisoDeVotos.textContent = guardado ? "" : t("votosSinGuardar");
    };
    mas.addEventListener("click", () => alVotar(o.votarMas));
    menos.addEventListener("click", () => alVotar(o.votarMenos));
    ruleta.append(mas, cuenta, menos);
    tarjeta.append(ruleta);

    raiz.append(tarjeta);
  }
}

/** Lo que la página hace al cargar: medir la bandera, el idioma, los votos, y armar. */
export function montarEscucha(doc: Document): void {
  const lang = idiomaDeLaEscucha();
  const prendida = escuchaPrendida();
  // Cómo se llama lo último que se tocó, para que la barra diga qué se está armando y qué suena.
  let nombre = "";
  const estado = (e: EstadoDelPedido): void => {
    const p = doc.getElementById("estado-escucha"), boton = doc.querySelector<HTMLButtonElement>(".barra .parar"), suena = e === "listo" && (suenaAhora ?? enVivo) !== null;
    if (p) p.textContent = e === "preparando" ? `${texto(lang, "armando")} ${nombre}...` : e === "fallo" ? `${nombre}: ${texto(lang, "escuchaNoArmo")}` : suena ? `${texto(lang, "suena")} ${nombre}. ` : "";
    // Que la página suene no quiere decir que se oiga: con el volumen en cero no hay forma de saberlo desde acá.
    if (p && suena) p.append(Object.assign(doc.createElement("small"), { textContent: texto(lang, "noSeOye") }));
    if (boton) boton.disabled = e !== "preparando" && !suena;
    if (p?.parentElement) p.parentElement.dataset.estado = e === "listo" && !suena ? "nada" : e;
  };
  alCallar = () => estado("listo");
  const almacen = almacenDeVotos();
  let registro: VotoDeRitmo[] = leerRegistro(almacen);
  const anotar = (votos: VotoDeRitmo[]): { votos: VotoDeRitmo[]; guardado: boolean } => ({ votos: (registro = votos), guardado: guardarRegistro(almacen, votos) });
  armarEscucha(doc, {
    lang,
    prendida,
    mesa: mesaPrendida(),
    votos: votosDe(),
    reproducir: (fase, juego) => {
      const id = IDENTIDADES[juego];
      if (!id) return;
      // El contexto nace acá, dentro del toque: después del render ya no hay gesto que lo deje sonar.
      prepararContextoDeEscucha();
      nombre = nombreDeJuego(juego, lang);
      void pedirPieza(fase, id, estado);
    },
    ritmos: {
      votos: registro,
      estilo: estiloDeLaDireccion(),
      otraVez: Object.fromEntries(LOS_ESTILOS.map((e) => [e, porVolverAVotar(almacen, e)])) as Record<Estilo, RitmoId[]>,
      escuchar: (r, e) => {
        nombre = ritmoConEstilo(lang, r, e);
        tocarRitmo(r, estado, e);
      },
      cambiar: (e) => {
        if (enVivo) nombre = ritmoConEstilo(lang, enVivo.ritmo, e);
        cambiarDeEstilo(e, estado);
        // Queda en la dirección: al recargar, o si el teléfono descartó la página, abre en el que eligió. Sin sumar un paso para el botón Atrás.
        const aca = new URL(location.href);
        if (e === "tambores") aca.searchParams.delete("estilo");
        else aca.searchParams.set("estilo", e);
        history.replaceState(history.state, "", aca);
      },
      votar: (ritmo, va, e) => anotar(conVoto(registro, votoNuevo(ritmo, va, new Date().toISOString(), e))),
      decirPorQue: (ritmo, motivo, e) => anotar(conMotivo(registro, ritmo, motivo, e)),
      deshacer: (ritmo, e) => anotar(registro.filter((v) => !esDe(v, ritmo, e))),
      mandar: async () => {
        const van = registro, como = await mandarTexto(registroEnTexto(van, lang, new Date()));
        // Copiado no es mandado. Y lo que se votó mientras se mandaba no fue en ese mensaje.
        if (como === "native" || como === "whatsapp") anotar(registro.map((v) => (van.includes(v) ? { ...v, mandado: true } : v)));
        return { como, votos: registro };
      },
    },
    parar: () => pararPieza(estado),
    votarMas: (juego) => anotarVoto(juego, 1),
    votarMenos: (juego) => anotarVoto(juego, -1),
  });
  if (!prendida || typeof window === "undefined") return;
  // Quien vuelve de escuchar uno en un juego cae en ese ritmo, para votarlo.
  if (location.hash) doc.getElementById(location.hash.slice(1))?.scrollIntoView();
  // Al irse de la página la pieza se corta. Al volver a la vista, el contexto que el teléfono cortó se reanuda.
  window.addEventListener("pagehide", () => pararPieza(estado));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") for (const c of [contextoDeEscucha, enVivo?.ctx]) if (c) reanudarSiHaceFalta(c);
  });
}

if (typeof document !== "undefined" && document.getElementById("escucha")) montarEscucha(document);
