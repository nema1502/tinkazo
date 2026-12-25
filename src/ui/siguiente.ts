import { $ } from "../dom";
import { eventoError, type AccionError } from "./error-accion";
import { enEnsayo, enStand } from "../ensayo-modo";
import { getLang, onLangChange, t } from "../i18n";
import { premioDelCuadroEnIdioma } from "../campana/formato";
import { fijoPorCampana } from "./ganadores";
import { app } from "../state";
import { mantenerDespierta, soltarDespierta } from "./despierta";
import { type Paso, acortarPremio, claveDelPaso, claveEnElStand, detalleDeLista, lineaDelPaso, pasoDe, premioLimpio, premioQueEntra, unirDetalle } from "./pasos";
import { esResultadoDeTurnos } from "../modos/turnos";
import { esAmigoSecreto } from "../modos/amigo";
import { esDeUnEvento } from "../sorteo-clave";
import { modesVisible } from "../modos/bandera";
import { contar, seCuentaPorPersona } from "../participaciones";
import { canonicalList } from "../protocol/canonical";
import { topeDeGanadores } from "../stellar/config";
import { amigoRepetidoEnElCuadro, ordenNoCabe } from "./turnos";
import { premioDelResumen, premiosEscritos } from "./premios-escritos";
import { botonDelMomento, loQueFaltaEnLaMesa, modoEnLaBarra, momentoActual } from "./momentos/momentos";
import { numeroDe, TITULO_DE } from "./momentos/regla";
import { lugarRecienVisto, numeroDelPremio } from "./orden-de-premios";
import { avisoDeLaHuellaEnLaBarra } from "./siguiente-huella";
import { SALA_EN_CAMINO, TAPA_LA_SALA } from "./tapa-la-sala";
import { apagar, ponerAtributo, ponerTexto } from "./solo-si-cambia";

/**
 * Lo que sigue: que en cada paso se vea cuál es la acción principal.
 *
 * Una prueba con alguien que usaba la herramienta por primera vez (19 de
 * octubre de 2026), mirando la espera de la ronda: "me cuesta encontrar el
 * botón del siguiente [...] no sé cuál es el siguiente". El botón de sortear
 * quedaba a pantalla y media de la caja de la espera, y el de otro premio a más
 * de una pantalla del ganador. El orden de la página (index.html) lo arregla en
 * parte; esto es lo demás:
 *
 * - El indicador de pasos de arriba: 1 Lista, 2 Sellar, 3 Sortear, 4
 *   Compartir, como una barra de progreso en cuatro tramos y no como cuatro
 *   cajitas: no es nada para apretar. El actual resaltado y los hechos con ✓.
 * - Una barra fija abajo con la acción del paso. Es la red de seguridad: sale
 *   solo cuando el botón de verdad queda fuera de la pantalla, así nunca hay
 *   dos botones iguales a la vista, y su clic es un clic en el de verdad, así
 *   que la lógica no se repite en ningún lado.
 *
 * Nada de esto decide ni cambia el sorteo: mira qué paso toca y lo señala.
 * Tampoco depende de `freeze.ts` ni de `draw.ts`: ellos le avisan cuando algo
 * cambia (`actualizarPaso`), y la cuenta regresiva se la pasa `main.ts`.
 */

/** Qué toca ahora y con qué botón se hace. */
interface Toca {
  paso: Paso;
  /** El botón de verdad. Sin botón (la lista todavía no alcanza, o falta la cuenta) no hay barra. */
  boton: HTMLButtonElement | null;
  /** De qué se trata el paso: es lo que se anuncia. */
  clave: string;
  detalle: string;
  /** La línea lleva las dos cuentas (personas y participaciones o turnos): en el celular vale hasta dos renglones. */
  doble: boolean;
  /**
   * Solo en el paso 2 y con premio: el premio entero y cómo queda el detalle con otra versión suya (cortada, o vacía
   * para dejar solo la lista). La barra mide cuál entra en su renglón (`lineaQueEntra`). `detalle` lleva el entero.
   */
  premio: { texto: string; detalleCon: (premio: string) => string } | null;
}

/** Lo que tapa toda la página: lo que tapa la sala (`TAPA_LA_SALA`, también con la pantalla grande en camino) y lo suyo. */
const SUPERPUESTOS = `${TAPA_LA_SALA}, .modal-back, .ent-velo, .cuenta-lista`;

let segundos: () => number = () => 0;
let listo = false;

/** El botón de verdad que se vigila, y si se ve entero. Mientras no se sabe, se supone que sí: la barra no parpadea. */
let observado: HTMLButtonElement | null = null;
let alVista = true;
let io: IntersectionObserver | null = null;
let moBoton: MutationObserver | null = null;
/** El botón de la lista de equipos con cupón y sus contenedores: si aparece, desaparece o se esconde, la barra se recalcula. */
let moLista: MutationObserver | null = null;
let listaObservada: Element | null = null;

/**
 * La página ya no existe: el ambiente de una prueba se desarmó (sin `document`) y los observadores de la barra, que siguen
 * vivos, avisaron igual. Sin nada que mirar no hay nada que hacer. En el navegador `document` siempre está: nunca corta.
 */
const sinPagina = (): boolean => typeof document === "undefined";

function vigilarListaDeCupones(): void {
  const b = document.getElementById("eq-lista");
  if (b === listaObservada) return;
  moLista?.disconnect();
  listaObservada = b;
  if (!b) return;
  moLista ??= new MutationObserver(render);
  // Hasta el cuerpo no: la propia barra cambia sus clases, y eso no tiene que volver a despertar este cálculo.
  for (let el: HTMLElement | null = b; el && el !== document.body; el = el.parentElement) moLista.observe(el, { attributes: true, attributeFilter: ["hidden", "style", "class"] });
}

/** Alto de la barra, medido: cambia según el ancho. Lo usan el relleno de la página y el aviso flotante. */
let alto = 0;
let ultimaClave = "";

/**
 * Mide la barra y deja su alto en `--sig-alto`: de ahí salen el aire de abajo
 * de la página y el lugar del aviso flotante. Se vuelve a medir al ponerla,
 * con su texto ya escrito: vacía mide menos (en el celular la línea del paso
 * queda sobre el botón) y el pie de la página quedaba a medias detrás de ella.
 */
function medirBarra(): void {
  const h = Math.ceil($("siguiente").offsetHeight);
  if (h === alto) return;
  alto = h;
  document.documentElement.style.setProperty("--sig-alto", `${h}px`);
}

/** Cuánto tiene que llevar el botón fuera de la pantalla, y la pantalla quieta, para que entre la barra (ms). */
const DEMORA = 250;
const QUIETO = 150;
let quiereDesde = 0;
let ultimoScroll = 0;
let reintento = 0;

/** Cuántos nombres hay en la lista: los que dibuja `renderNames`, sin pedirle nada a `participants.ts`. */
const nombres = (): number => document.getElementById("names")?.childElementCount ?? 0;

/**
 * La barra solo existe en la herramienta, en la pestaña del sorteo nuevo y fuera
 * de la demo, que se hace sola. En el modo stand sale solo antes de empezar la
 * ronda (con la lista escrita, "Empezar la ronda" queda más abajo en el celular):
 * después la ronda corre sola y la barra hablaría de sellos, números y
 * comprobantes que ahí no hay.
 */
function activa(): boolean {
  const d = document.body.dataset;
  return d.vista === "app" && d.tab === "nuevo" && d.demo !== "1";
}

/** Estadio, tarjeta del juego, cortina, ventanas y la espera en grande: nada de esto va con la barra encima. */
function ocupado(): boolean {
  return document.querySelector(SUPERPUESTOS) !== null || $("stadium").style.display === "block";
}

/** La barra se va a encender si hace falta: `freeze.ts` no mueve la pantalla por su cuenta cuando sí. */
export const barraActiva = (): boolean => listo && activa();

/**
 * El botón de verdad que hace avanzar cada paso. En el 1, "Pegar lista". En el
 * 4, "Siguiente premio" si quedan lugares de este sorteo y, si no, "Otro
 * sorteo" (`draw.ts` le pone a uno el color de la principal); en el ensayo, "Probar otro juego",
 * que es su final.
 *
 * Sin cuenta también: "Sellar la lista" abre la ventana para entrar, con su
 * motivo (`main.ts`), y eso es lo que sigue. Hasta el 22 de octubre de 2026 la
 * barra no salía sin cuenta, y en el celular "Sellar" quedaba una pantalla más
 * abajo sin que nada lo ofreciera (diseño del onboarding).
 */
function botonDe(paso: Paso): HTMLButtonElement | null {
  switch (paso) {
    case 4: {
      // Eligiendo otro juego para volver a verlo, la acción es tocar uno (`ficha.ts`, la hoja de los juegos).
      if (document.getElementById("juegos-cab")?.hidden === false) return null;
      const fin = document.body.dataset.ensayo === "1" ? document.getElementById("ens-otro") : null;
      if (fin instanceof HTMLButtonElement) return fin;
      // En un Amigo secreto no hay una acción que la barra pueda repetir: lo que sigue es Copiar enlace en cada fila, y
      // «Compartir el resultado» no va (llevaría el reparto). Se decide por lo sellado y no por lo que se ve.
      const f = app.frozen;
      if (f && app.drawn && esAmigoSecreto(f, f.names.length, app.drawn.winners.length)) return null;
      // Siguiente premio u Otro sorteo: `draw.ts` (`showAgain`) le pone el color de la principal a uno. Sin gente para otro premio, Otro
      // sorteo es el que vuelve a la lista.
      const principal = [$<HTMLButtonElement>("btn-again-sin"), document.getElementById("btn-again-nueva") as HTMLButtonElement | null].find((b) => b?.classList.contains("primary") && b.style.display !== "none");
      if (principal && $("again-row").style.display !== "none") return principal;
      // Una tanda de un evento de la v3 todavía no se comparte.
      return $<HTMLButtonElement>(esDeUnEvento(f) ? "btn-grande" : "btn-proof");
    }
    case 3:
      return $<HTMLButtonElement>("btn-draw");
    case 2: {
      // Con la herramienta por momentos, en la hoja del celular lo que sigue es Seguir: la tecla de sellar todavía no está a
      // la vista (`momentos/momentos.ts`). En la mesa, y sin la bandera, la tecla de siempre.
      const delMomento = botonDelMomento();
      if (delMomento !== undefined) return delMomento;
      return $<HTMLButtonElement>("btn-freeze");
    }
    default: {
      // Con el registro de equipos a la vista, lo que sigue está en ese panel: no se ofrece pegar una lista.
      if (document.getElementById("equipos-panel")?.hidden === false) return null;
      // Con los pasos de Luma a la vista, la acción es Elegir el archivo, que va con ellos: la barra no ofrece otra cosa.
      if (document.getElementById("luma-ayuda")?.closest("[hidden]") === null) return null;
      const pegar = $<HTMLButtonElement>("btn-pegar");
      return pegar.disabled ? null : pegar;
    }
  }
}

/** El paso en que está el sorteo ahora (lo usa el tutorial para abrir en su tarjeta). */
export function pasoActual(): Paso {
  if (!listo) return 1;
  return calcular().paso;
}

/**
 * Si el panel de equipos ya ofrece usar los que tienen cupón como lista, manda esa: la barra no propone "Pegar
 * lista" a la vez (una sola acción principal por paso, docs/ux.md). El botón se ve cuando la sala está abierta y
 * hay al menos un equipo con cupón.
 */
export function mandaListaDeCupones(): boolean {
  const b = document.getElementById("eq-lista");
  if (!(b instanceof HTMLButtonElement)) return false;
  // No alcanza con que el botón no esté escondido: si un contenedor suyo lo está (el panel plegado o la sala cerrada), nadie lo ve.
  for (let el: HTMLElement | null = b; el; el = el.parentElement) if (el.hidden) return false;
  return typeof b.checkVisibility === "function" ? b.checkVisibility() : true;
}

/**
 * En qué paso está el sorteo y qué botón lo hace avanzar.
 *
 * El paso 4 empieza cuando el resultado ya se ve, no cuando se sabe: mientras
 * corre el juego, `app.drawn` está puesto pero la sala todavía no vio al
 * ganador.
 */
function calcular(): Toca {
  const revelado = app.drawn !== null && $("winner-box").style.display === "block";
  const n = nombres();
  const paso = pasoDe({ nombres: n, sellada: app.frozen !== null, revelado });
  // En el stand la barra es solo para empezar la ronda: ni "Pegar lista" ni nada de después.
  const botonReal = enStand() && (paso !== 2 || app.frozen) ? null : botonDe(paso);
  // Con equipos con cupón, manda usar esa lista que ofrece el panel.
  const boton = paso === 1 && mandaListaDeCupones() ? null : botonReal;
  const restan = paso === 3 ? segundos() : 0;
  // En el paso 2 el botón también se apaga cuando falta una segunda persona (participants.ts): eso no es que se esté
  // sellando, y la barra sigue diciendo qué hay en la lista. Se cuenta con la misma regla que apaga el botón.
  const ta2 = paso === 2 ? (document.getElementById("ta") as HTMLTextAreaElement | null) : null;
  const faltaOtraPersona = !!ta2 && contar(canonicalList(ta2.value), modesVisible()).personas < 2;
  // Un orden de turnos más largo de lo que admite la red también deja el botón apagado, y tampoco es sellar: no se puede,
  // y la barra lo dice con el tope. Se cuenta con la misma regla que apaga el botón (`ordenNoCabe`, participants.ts).
  const noCabe = paso === 2 && ordenNoCabe(n);
  // Un Amigo secreto con alguien dos veces tampoco se sella (`amigoRepetidoEnElCuadro`, participants.ts): no es que se esté sellando.
  const repetido = paso === 2 && !!ta2 && !!amigoRepetidoEnElCuadro();
  const apagado = (boton?.disabled ?? false) && !faltaOtraPersona && !noCabe && !repetido;
  // Los lugares de a uno (`revelados`, draw.ts): mientras la sala no vio todos, no salieron los ganadores, salió un lugar.
  const total = app.drawn?.winners.length ?? 1;
  const vistos = app.drawn?.revelados;
  const lugaresPorMostrar = vistos !== undefined && total > 1 && vistos < total;
  // En el resultado de un Amigo secreto la barra no sale, pero el aviso al lector de pantalla sí: sin ganadores.
  const amigo = !!app.frozen && !!app.drawn && esAmigoSecreto(app.frozen, app.frozen.names.length, app.drawn.winners.length);
  const clave = claveDelPaso(paso, {
    segundos: restan,
    apagado,
    ganadores: total,
    turnos: esResultadoDeTurnos(),
    noCabe,
    lugaresPorMostrar,
    repetido,
    amigo,
  });
  // En el stand nadie gana: el aviso del resultado dice quién salió (la clave del paso no cambia, solo el texto).
  const delTexto = enStand() ? claveEnElStand(clave, total) : clave;
  let detalle = delTexto
    ? t(delTexto)
        .replace("{n}", String(n))
        .replace("{tope}", String(topeDeGanadores()))
        .replace("{lugar}", String(numeroDelPremio(app.frozen, vistos ?? 1, (lugarRecienVisto(total, vistos ?? 1, app.frozen?.prize ?? "") ?? 0) + 1)))
        .replace("{total}", String(total))
    : "";
  // La frase del tope es larga: en el celular vale hasta dos renglones, como la de las dos cuentas.
  let doble = clave === "sigTope";
  // Con los modos a la vista, o sin ellos con una lista que es un reparto entero (`seCuentaPorPersona` sin modos, como
  // la cuenta del cuadro y la cabecera después de sellar), la barra cuenta personas y líneas: en un orden de turnos
  // las líneas son turnos, y con varias participaciones son participaciones, no personas.
  const turnosActivo = document.getElementById("btn-turnos")?.getAttribute("aria-pressed") === "true";
  const lineasDelCuadro = clave === "sigLista" ? canonicalList((document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "") : [];
  if (clave === "sigLista" && (turnosActivo || modesVisible() || seCuentaPorPersona(lineasDelCuadro, false))) {
    // Las personas se cuentan con la misma función que el resto, desde el cuadro: leer el texto de las
    // fichas dependía de cómo se pintan y podía contar distinto que el cuadro y el resumen.
    const personas = contar(lineasDelCuadro, true).personas;
    if (personas > 0 && personas < n) {
      doble = true;
      detalle = turnosActivo
        ? t(personas === 1 ? "sigListaTurnosUno" : "sigListaTurnos").replace("{p}", String(personas)).replace("{n}", String(n))
        : t(personas === 1 ? "sigListaPartUno" : "sigListaPart").replace("{p}", String(personas)).replace("{n}", String(n));
    }
  }
  // Antes de sellar, qué se sortea: sellar lo fija, y desde la barra no se ve el campo. En el ensayo no se nombra
  // el premio que falta: nada se sella de verdad. En un orden de turnos no hay premio que nombrar.
  // En el stand no hay premio: la línea dice solo cuántas personas hay.
  // El premio va entero: cuánto de él se ve lo decide el ancho de la barra al pintarla (lineaQueEntra), no un tope fijo.
  let premio: Toca["premio"] = null;
  if (clave === "sigLista" && !enStand() && !turnosActivo) {
    const lista = detalle;
    // Con varios premios escritos (uno por lugar), cuántos son: nombrar solo el primero hacía creer que todos se lo llevaban.
    // Esa cuenta va entera o no va: cortada quedaba «3…».
    const varios = premiosEscritos().length > 1;
    // Con una campaña, el premio del cuadro es el que se sella, en español: la barra lo dice en el idioma de la pantalla.
    const escrito = premioDelResumen();
    const texto = premioLimpio(fijoPorCampana() ? premioDelCuadroEnIdioma(escrito, getLang()) : escrito);
    detalle = detalleDeLista(lista, texto, enEnsayo() ? null : t("sigSinPremio"), Infinity);
    if (texto) premio = { texto, detalleCon: (p) => unirDetalle(lista, varios && p !== texto ? null : p) };
  }
  return { paso, boton, clave, detalle, doble, premio };
}

/**
 * Avisa a la página cuando cambia de qué se trata el paso (`tinkazo:paso`), con
 * el paso y su clave: lo escuchan la línea que guía el ensayo y los números del
 * tutorial. Nunca con cada segundo de la cuenta.
 */
let ultimoAvisado = "";
function avisarPaso(s: Toca): void {
  const clave = `${s.paso}:${s.clave}`;
  if (clave === ultimoAvisado) return;
  ultimoAvisado = clave;
  document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: s.paso, clave: s.clave } }));
}

/**
 * El indicador de arriba: cuatro tramos. El hecho va lleno y con ✓ delante del nombre, el actual lleno de otro color y
 * con el nombre en negrita, y lo que falta apagado. Sin números: la barra de abajo dice "Paso 2 de 4".
 */
function pintarPasos(paso: Paso): void {
  // Al final del ensayo no queda nada por hacer (no hay qué compartir): los cuatro tramos van hechos.
  const final = paso === 4 && enEnsayo();
  for (const li of document.querySelectorAll<HTMLElement>("#pasos li")) {
    const n = Number(li.dataset.paso);
    const estado = final || n < paso ? "hecho" : n === paso ? "actual" : "falta";
    li.classList.toggle("hecho", estado === "hecho");
    li.classList.toggle("actual", estado === "actual");
    ponerAtributo(li, "aria-current", estado === "actual" ? "step" : null);
    ponerTexto(li.querySelector(".p-n"), estado === "hecho" ? "✓" : "");
    ponerTexto(li.querySelector(".p-e"), estado === "hecho" ? t("pasoHecho") : estado === "actual" ? t("pasoActual") : "");
  }
}

/** El detalle solo, como frase: con mayúscula al principio. */
const conMayuscula = (detalle: string): string => detalle.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/**
 * La línea de la barra: "Paso 3 de 4: la lista ya está cerrada". Con la herramienta por momentos hay una sola cuenta de pasos,
 * la de los momentos (#626, parte 5): antes de sellar dice el momento con sus palabras ("Paso 2 de 2: Tu sorteo"), y
 * después, el detalle sin número de paso, como en el stand.
 */
const linea = (s: Toca, detalle = s.detalle): string => {
  if (enStand()) return conMayuscula(detalle);
  const m = momentoActual();
  if (m === null) return lineaDelPaso(t("sigPaso").replace("{n}", String(s.paso)), detalle);
  // Con algo que frena en los premios la barra dice qué falta, no solo en qué paso se está (#646).
  const falta = s.paso === 2 ? loQueFaltaEnLaMesa() : null;
  if (falta !== null) return falta.texto;
  return s.paso <= 2 ? lineaDelPaso(t("momPaso").replace("{n}", String(numeroDe(m))), t(TITULO_DE[m])) : conMayuscula(detalle);
};

/** Sin medidas (una prueba sin pantalla, o la barra sin ancho) el premio se corta en las letras que entran en un celular de 320 px. */
const PREMIO_SIN_MEDIDAS = 18;

/** El renglón se pasa de lo que tiene: el texto no entra de ancho o, con las dos cuentas (hasta dos renglones), de alto. */
const desborda = (p: HTMLElement): boolean => p.scrollWidth > p.clientWidth + 1 || (p.classList.contains("doble") && p.scrollHeight > p.clientHeight + 1);

/** La última línea medida y lo que se decidió para ella: mientras nada cambie no se vuelve a medir ni a escribir. */
let ajustada = { clave: "", linea: "" };

/**
 * La línea del paso 2 con el premio que entra: entero si la pantalla tiene lugar, y si no cortado en el último espacio
 * que entra, o ninguno si ni la primera palabra entra. Se mide de verdad (el texto en su propio renglón, con el
 * ancho que tiene ahora), probando unas pocas versiones en el mismo instante, antes de que el navegador dibuje nada:
 * no hay parpadeo. Lo decidido queda guardado según lo que lo determina (ancho de la barra, del botón, renglones y
 * texto), y se vuelve a medir solo si algo de eso cambia: otra ventana, otro idioma, otro premio u otra lista.
 */
function lineaQueEntra(s: Toca & { premio: NonNullable<Toca["premio"]> }, p: HTMLElement, btn: HTMLElement): string {
  const { texto, detalleCon } = s.premio;
  const con = (premio: string): string => linea(s, detalleCon(premio));
  const ancho = $("siguiente").clientWidth;
  if (ancho === 0) return con(acortarPremio(texto, PREMIO_SIN_MEDIDAS));
  const clave = [ancho, btn.offsetWidth, p.classList.contains("doble"), con(texto)].join("|");
  if (clave === ajustada.clave) return ajustada.linea;
  const entra = (premio: string): boolean => {
    p.textContent = con(premio);
    return !desborda(p);
  };
  const l = con(premioQueEntra(texto, entra));
  ajustada = { clave, linea: l };
  return l;
}

/**
 * Que el número ya salió, con el nombre de la tecla que toca ahora: lo que se oye es lo que dice el botón (#593). Con la tecla en
 * otra cosa (Reintentar, Volver a preparar la lista) todavía no se sabe si salió: null, y de lo que pasó habla su motivo (`se-oye.ts`).
 */
function elNumeroYaSalio(): string | null {
  const amigo = !!app.frozen && esAmigoSecreto(app.frozen, app.frozen.names.length, app.frozen.numWinners ?? 1);
  if (document.getElementById("btn-draw")?.textContent?.trim() !== t(amigo ? "amigoHistEnlaces" : "draw")) return null;
  return t(amigo ? "sigAvisoRondaAmigo" : "sigAvisoRonda");
}

/**
 * El cambio de paso, dicho con calma (`role="status"`, polite). Solo cuando
 * cambia de qué se trata, nunca con cada segundo de la cuenta: un lector de
 * pantalla leyendo el reloj cuatro veces por segundo no deja escuchar nada.
 */
function anunciar(s: Toca): void {
  const clave = `${s.paso}:${s.clave}`;
  if (clave === ultimaClave) return;
  const primera = ultimaClave === "";
  ultimaClave = clave;
  // Lo primero que se calcula al abrir la página no es un cambio: nadie lo anuncia.
  if (primera) return;
  // Con la herramienta por momentos, antes de sellar cada momento anuncia el suyo al llegar (`momentos/momentos.ts`): la barra
  // no dice otro paso ni vacía ese anuncio. Después, dice lo que pasa sin número de paso.
  const momento = momentoActual();
  if (momento !== null && s.paso <= 2) return;
  const numero = s.clave === "sigRonda" ? elNumeroYaSalio() : null;
  if (s.clave === "sigRonda" && numero === null && !enStand()) return;
  if (momento !== null && s.clave) {
    // En el ejemplo lo dice su guía (`ensayo.ts`): no se oye dos veces.
    $("sig-aviso").textContent = s.clave === "sigRonda" && enEnsayo() ? "" : (numero ?? `${conMayuscula(s.detalle)}.`);
    return;
  }
  // Sin texto (el paso 1) se vacía el aviso: volver al mismo paso con las mismas palabras tiene que ser un cambio
  // de nuevo, o el lector de pantalla no lo repite.
  if (!s.clave) {
    $("sig-aviso").textContent = "";
    return;
  }
  if (enStand()) {
    $("sig-aviso").textContent = s.detalle;
    return;
  }
  $("sig-aviso").textContent = `${t("sigPaso").replace("{n}", String(s.paso))}. ${numero ?? `${s.detalle}.`}`;
}

function pintarBarra(s: Toca, mostrar: boolean): void {
  const bar = $("siguiente");
  // El paso queda a la vista de la hoja de estilos: con el panel de una campaña en la página, el paso 1 no se ofrece (campana-sala.css).
  ponerAtributo(bar, "data-paso", String(s.paso));
  const btn = $<HTMLButtonElement>("sig-btn");
  if (s.boton) {
    // Sin cuenta, el botón de verdad ya dice "Entrar para sellar" (wallet-ui.ts): la barra copia lo que dice.
    const texto = s.boton.textContent?.trim() ?? "";
    if (btn.textContent !== texto) btn.textContent = texto;
    // La misma tecla, con su mismo ícono (el candado de Sellar): la familia de iconos.css lo dibuja desde data-ico.
    const ico = s.boton.dataset.ico;
    if (ico && btn.dataset.ico !== ico) btn.dataset.ico = ico;
    else if (!ico && btn.dataset.ico) delete btn.dataset.ico;
    // Con algo que frena en los premios, lo que falta se lee arriba de la tecla de la barra y no solo en el lector (src/ficha.css).
    // Si frena, la tecla de la barra se ve apagada. Si lo que faltó fueron sorteos, no: su toque los consigue.
    const falta = s.paso === 2 ? loQueFaltaEnLaMesa() : null;
    ponerAtributo(bar, "data-falta", falta === null ? null : falta.frena ? "1" : "sorteos");
    // Con la mesa por momentos, la barra lleva el modo en que se va a sellar (src/ficha.css): la ficha que lo dice quedó fuera.
    const modo = s.paso === 2 ? modoEnLaBarra() : null;
    ponerAtributo(btn, "data-modo", modo ? modo.texto : null);
    ponerAtributo(btn, "data-modo-es", modo ? (modo.oficial ? "oficial" : "prueba") : null);
    apagar(btn, s.boton.disabled);
    // Si la tecla de verdad avisa que va a pedir la huella, la de la barra también: hace lo mismo (issue 850).
    avisoDeLaHuellaEnLaBarra(s.boton, btn);
    btn.classList.toggle("lista", s.boton.classList.contains("lista"));
    const p = $("sig-paso");
    // Con las dos cuentas, hasta dos renglones en el celular (styles.css): sin reparto, un solo renglón como siempre.
    // Primero la clase y después el texto: lo que entra se mide con los renglones que va a tener.
    p.classList.toggle("doble", s.doble);
    const l = s.premio ? lineaQueEntra({ ...s, premio: s.premio }, p, btn) : linea(s);
    if (p.textContent !== l) p.textContent = l;
  }
  const entra = mostrar && !bar.classList.contains("on");
  // Si la barra se va con el foco adentro (se llegó con el teclado y la rueda llevó el botón de verdad a la
  // vista), el foco pasa al botón de verdad: apagar una región con el foco adentro lo deja en el aire.
  if (!mostrar && s.boton && bar.contains(document.activeElement)) s.boton.focus({ preventScroll: true });
  bar.classList.toggle("on", mostrar);
  // Escondida de verdad: ni el foco ni el lector la encuentran.
  if (bar.inert !== !mostrar) bar.inert = !mostrar;
  document.body.classList.toggle("con-siguiente", mostrar);
  if (entra) medirBarra();
}

function render(): void {
  if (!listo || sinPagina()) return;
  // Con la lista sellada, la pantalla no se apaga: la espera del número, el juego y el
  // resultado se miran en el celular o se proyectan desde él. Se suelta al pasar a otra lista.
  if (app.frozen) mantenerDespierta("sorteo");
  else soltarDespierta("sorteo");
  const s = calcular();
  // El paso, a la vista de la hoja de estilos: con la lista cerrada la ficha se va, y con el resultado, la espera (ficha.css).
  ponerAtributo(document.body, "data-paso", String(s.paso));
  pintarPasos(s.paso);
  anunciar(s);
  avisarPaso(s);
  vigilar(activa() ? s.boton : null);
  const quiere = activa() && s.boton !== null && !ocupado() && !alVista;
  const puesta = $("siguiente").classList.contains("on");
  let mostrar = quiere && puesta;
  if (!quiere) quiereDesde = 0;
  else if (!puesta) {
    // Para salir se esconde enseguida; para entrar se espera a que el botón
    // lleve un rato fuera y la pantalla esté quieta. Sin esto la barra entraba
    // y salía en medio del desplazamiento con que la página lleva al botón
    // (al sellar), un parpadeo justo en el momento que más se mira.
    const ahora = performance.now();
    if (!quiereDesde) quiereDesde = ahora;
    const falta = Math.max(DEMORA - (ahora - quiereDesde), QUIETO - (ahora - ultimoScroll));
    if (falta <= 0) mostrar = true;
    else {
      clearTimeout(reintento);
      reintento = window.setTimeout(render, falta + 5);
    }
  }
  pintarBarra(s, mostrar);
}

/** Cambia el botón que se vigila: el observador de la vista y el de sus cambios. */
function vigilar(boton: HTMLButtonElement | null): void {
  if (boton === observado) return;
  if (observado) io?.unobserve(observado);
  moBoton?.disconnect();
  observado = boton;
  // Hasta que el observador diga otra cosa se supone lo que ya se veía: sin
  // barra, que el botón nuevo se ve (no entra de golpe); con barra, que sigue
  // fuera (no se va para volver, como cuando el sello pasa a la espera).
  alVista = !$("siguiente").classList.contains("on");
  if (!boton) return;
  io?.observe(boton);
  moBoton?.observe(boton, { attributes: true, attributeFilter: ["disabled", "aria-disabled", "aria-describedby", "class", "style"], childList: true, characterData: true, subtree: true });
}

/**
 * El alto de la cinta de versión nueva cuando va pegada arriba (pantallas
 * angostas, donde la cabecera se queda en su lugar), que la publica en
 * `--cinta-alto` (version-nueva.ts). Sin la cinta, o dentro de la cabecera fija
 * (que ya la cuenta en su alto), vale cero.
 */
function altoCinta(): number {
  return Number.parseFloat(document.documentElement.style.getPropertyValue("--cinta-alto")) || 0;
}

/**
 * Mide la barra y arma el observador: el botón "se ve" si entra entero en la
 * pantalla, sin la cabecera fija (en pantallas anchas) ni la cinta de versión
 * nueva pegada arriba (en las angostas), que le tapan el borde de arriba.
 *
 * El borde de abajo no descuenta el lugar de la barra, y es a propósito: un
 * botón que cabe entero en la pantalla se ve esté donde esté, y la barra se
 * esconde. Si la barra se quedara hasta que el botón saliera de su franja, lo
 * tendría a medio tapar detrás, con los dos botones iguales a la vista. Con
 * esto, la barra solo está cuando el botón de verdad no se ve entero, y nunca
 * lo tapa.
 */
function armar(): void {
  medirBarra();
  // Sin `IntersectionObserver` (un navegador muy viejo) no hay barra: el botón de verdad sigue donde está y el
  // resto del sitio funciona igual. La barra es una red de seguridad, no puede romper lo que protege.
  if (typeof IntersectionObserver === "undefined") return;
  const cab = document.querySelector("header");
  const arriba = (cab && getComputedStyle(cab).position === "sticky" ? Math.ceil(cab.getBoundingClientRect().height) : 0) + altoCinta();
  io?.disconnect();
  io = new IntersectionObserver(
    (entradas) => {
      const e = entradas[entradas.length - 1];
      if (!e) return;
      const entero = e.isIntersecting && e.intersectionRatio >= 0.98;
      if (entero === alVista) return;
      alVista = entero;
      render();
    },
    { rootMargin: `${-arriba}px 0px 0px 0px`, threshold: [0, 0.5, 0.98, 1] },
  );
  if (observado) io.observe(observado);
}

/** Que se vuelva a mirar qué paso toca. Lo llaman `freeze.ts` y `draw.ts` cuando algo cambia. */
export function actualizarPaso(): void {
  render();
}

/**
 * Un error que la herramienta escribe junto al botón de verdad ("No pude
 * hablar con la red de Stellar"). Si la persona apretó el de la barra, ese
 * botón está fuera de la pantalla y el error también: quedaba a la vista un
 * botón que volvía a estar disponible sin decir por qué. Si el mensaje no se ve
 * (sin contar la cabecera fija, la cinta de versión nueva pegada arriba ni la
 * propia barra), se lo lleva a la pantalla;
 * con el movimiento reducido, sin animación.
 *
 * Si el sorteo arrancó desde la espera en grande, la pantalla es ella: se le
 * ofrece el mensaje primero (`tinkazo:error`), y si lo muestra, con la acción
 * para reintentar, la página de atrás no se mueve (espera.ts). Con `sigueSolo`
 * no hay nada que reintentar: la página sigue probando sola, y la espera lo
 * dice sin botón.
 */
export function verError(mensaje: HTMLElement, accion?: AccionError, segunda?: AccionError, o: { sigueSolo?: boolean } = {}): void {
  const enGrande = eventoError(mensaje.textContent?.trim() ?? "", accion, segunda, o);
  if (!document.dispatchEvent(enGrande)) return;
  const r = mensaje.getBoundingClientRect();
  const cab = document.querySelector("header");
  const arriba = (cab && getComputedStyle(cab).position === "sticky" ? cab.getBoundingClientRect().height : 0) + altoCinta();
  const abajo = innerHeight - ($("siguiente").classList.contains("on") ? alto : 0);
  if (r.top >= arriba && r.bottom <= abajo) return;
  const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  mensaje.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "center" });
}

/**
 * Se llama una vez, con la herramienta ya armada. `segundos` es la cuenta
 * regresiva de la ronda (la de `freeze.ts`).
 */
export function initSiguiente(opciones: { segundos: () => number }): void {
  segundos = opciones.segundos;
  $("sig-btn").addEventListener("click", () => {
    // Un clic en el de verdad: hace lo mismo, con el mismo permiso del gesto.
    const real = observado;
    if (!real || real.disabled) return;
    const foco = document.activeElement;
    real.click();
    // La barra se va al apretarlo y el foco no puede quedar en el aire: va al botón de verdad, salvo que ese toque ya lo haya llevado a
    // donde sigue la persona.
    const ahora = document.activeElement;
    if (ahora === foco || ahora === document.body || ahora === null) real.focus({ preventScroll: true });
  });
  addEventListener("scroll", () => (ultimoScroll = performance.now()), { passive: true });
  moBoton = new MutationObserver(render);
  const general = new MutationObserver(render);
  // El botón de la lista de equipos vive adentro del panel: hay que descubrirlo cuando el panel aparece y vigilarlo desde ahí.
  vigilarListaDeCupones();
  const descubreLista = new MutationObserver(() => {
    if (sinPagina()) return;
    const antes = listaObservada;
    vigilarListaDeCupones();
    if (listaObservada !== antes) render();
  });
  descubreLista.observe(document.body, { childList: true, subtree: true });
  // Ventanas, tarjeta y cortina se agregan al cuerpo; el estadio es fijo y cambia de estilo.
  general.observe(document.body, { childList: true, attributes: true, attributeFilter: ["data-vista", "data-tab", "data-sesion", "data-ensayo", "data-stand", SALA_EN_CAMINO] });
  general.observe($("stadium"), { attributes: true, attributeFilter: ["style"] });
  // La lista cambia sin que nadie toque el sello: pasar de 1 a 2 nombres es pasar de paso.
  general.observe($("names"), { childList: true });
  // El premio está en la línea del paso 2: se rehace al escribirlo, al tocar uno de los premios o cuando la página lo pone.
  $("prize").addEventListener("input", render);
  $("prize").addEventListener("tinkazo:premio", render);
  // Los campos de cada lugar también: con varios premios escritos, la línea dice cuántos son.
  document.getElementById("prize-lugares")?.addEventListener("input", render);
  $("prize-chips").addEventListener("click", () => queueMicrotask(render));
  // El sello se apaga y se prende sin cambiar de botón; la puerta, al conectar la cuenta.
  general.observe($("sec-participants"), { attributes: true, subtree: true, attributeFilter: ["class"] });
  onLangChange(render);
  // Con la herramienta por momentos, cambiar de momento cambia el botón que sigue.
  document.addEventListener("tinkazo:momento", render);
  let cuadro = 0;
  addEventListener("resize", () => {
    cancelAnimationFrame(cuadro);
    cuadro = requestAnimationFrame(() => {
      armar();
      render();
    });
  });
  // La barra cambia de alto mientras está puesta: el botón pasa de "Sellar la lista" a "Se habilita en 0:25" y la
  // línea del paso se acomoda. Medirla solo al entrar dejaba el aire de abajo de la página en el alto de antes, y el
  // pie quedaba hasta 8 px debajo de la barra (audit-flujo, "sellada y esperando", 26 de octubre de 2026).
  // Si cambia el ancho (una ventana más angosta, la barra de scroll que aparece), el premio que entra puede ser otro.
  let anchoVisto = 0;
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => {
      if (sinPagina()) return;
      medirBarra();
      const ancho = $("siguiente").clientWidth;
      if (ancho === anchoVisto) return;
      anchoVisto = ancho;
      render();
    }).observe($("siguiente"));
  }
  listo = true;
  armar();
  render();
}
