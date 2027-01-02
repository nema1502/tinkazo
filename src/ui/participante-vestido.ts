/**
 * El celular de quien juega en la sala (`#participante=`), con la pantalla del mundo (#773): anotarse con su nombre y su personaje, esperar
 * viendo a la gente que llega y enterarse de cómo le fue. Es la cara de quien sigue un sorteo en vivo (`juntos/mundo`), con sus mismas
 * piezas. Lo que pasa es lo de siempre (`espectador.ts`, `abrirParticipante`): se lee la sala, se manda el nombre cifrado y el resultado
 * sale de la lista de este celular. Si esa lista no es la que se cerró, no se afirma nada.
 *
 * Es una ronda de ejemplo, y se dice al anotarse y al lado del resultado.
 */
import "../juntos/mundo/vivo.css";
import "../juntos/mundo/noche.css";
import "./participante-vestido.css";
import { t } from "../i18n";
import { crearGrupo, type Grupo } from "../juntos/mundo/grupo";
import { type LoQueSalio, pintarAQuienGano } from "../juntos/mundo/gano";
import { abrirVestibulo, type Vestibulo } from "../juntos/mundo/vestibulo";
import { nombreDePersona } from "../participaciones";
import type { Clave } from "../personajes/clave";
import { despierta } from "../personajes/despierta";
import { prepararRetratosDe } from "../personajes/retrato";
import { figuraSvg } from "../personajes/svg";
import { alistarLaGente, quienEsQuien, quienEsQuienDeATramos } from "../quien-es-quien";
import { servicioDeSala } from "../sala/cliente";
import { nombreLimpio, comprobarNombre } from "../sala/filtro";
import { dijeronQueNo, guardarMiLugar, guardarQueNo, miLugarEn } from "../sala/mi-lugar";
import { acortarSinCortarPalabras, entraEnLaSala, pasaDeLetras, sinSeparadores } from "../sala/nombre-de-sala";
import { anotarseEnSala, type DatosParticipante, ganadoresDe, listaEnOrden, resultadoPersonal, type RondaViva, seguirVivo, yaMandoSuNombre } from "../sala/participante";
import { boton, dibujar, nodo, pum } from "./mundo/piezas";
import { ponerEntero, ponerPersona, prepararRetratos } from "./mundo/retratos";
import { pasarEnCuadritos } from "./show/cuadritos";
import { decirQuienMira } from "./show/enganche";

/** Un nombre con una palabra así, como Montenegro, va más chico: en grande no entra a lo ancho y se partía al medio. */
const LARGA = /[^\s-]{10}/u;
/** Los nombres de una misma consulta llegan de a uno, muy seguidos: se dibujan juntos cuando pasa esto sin que llegue otro. */
const JUNTOS_MS = 80;

type Cara = "quien" | "hola" | "mira" | "gano" | "todos" | "aviso";

/** Todo lo que sale de afuera se escribe con `textContent`. Acá solo van las piezas, con sus textos después. */
const PAGINA =
  `<div class="vv-fondo" aria-hidden="true"><picture><source srcset="/juegos/portada/race-360-light.webp"><img class="vv-foto" src="/juegos/portada/race-360.webp" alt=""></picture></div>` +
  `<div class="espera-top"><span class="en-vivo" data-de="espVistaEspectador"></span><p class="jv-red" role="status" hidden></p></div>` +
  `<div class="jv-cuerpo"><h1 class="vv-t" data-de="vvQuien"></h1><div class="vv-escena"></div>` +
  `<div class="jv-soy-lugar"><form class="jv-soy" data-estado="pregunta" novalidate>` +
  `<label class="vv-campo"><span class="vv-fig vv-nadie" aria-hidden="true"></span><span class="sr-only" data-de="jiPNombreEt"></span><input id="jv-soy-q" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="go" aria-describedby="pv-quien-ve" /></label>` +
  `<p class="jv-soy-linea" role="alert"></p>` +
  `<span class="jv-abriendo" data-de="jiPEstadoEntra" hidden></span>` +
  `<p class="vv-nota pv-quien-ve" id="pv-quien-ve" data-de="jiPQuienVe"></p>` +
  `<button class="vv-tecla pv-entrar" type="submit" data-de="jiPNombreBtn"></button>` +
  `<button type="button" data-mirar hidden></button>` +
  `<p class="vv-nota pv-ejemplo" data-de="jiPEjemplo"></p>` +
  `</form></div></div>` +
  `<p class="sr-only pv-oir" role="status"></p>`;

export function abrirParticipanteVestido(d: DatosParticipante | null): boolean {
  if (document.getElementById("vivo")) return false;
  document.body.classList.add("pagina-viva");
  const capa = document.createElement("div");
  capa.id = "vivo";
  capa.className = "participa";
  capa.setAttribute("role", "main");
  capa.setAttribute("aria-label", t("jiPRotulo"));
  capa.dataset.cara = "quien";
  capa.innerHTML = PAGINA;
  for (const e of capa.querySelectorAll<HTMLElement>("[data-de]")) e.textContent = t(e.dataset.de ?? "");
  // De día la foto es la clara, también si el tema viene en la dirección.
  const luz = document.documentElement.dataset.theme, clara = capa.querySelector("source");
  if (clara) clara.media = luz === "light" ? "all" : luz === "dark" ? "not all" : "(prefers-color-scheme: light)";
  document.body.prepend(capa);
  prepararRetratos();

  const pieza = <T extends HTMLElement>(sel: string): T => capa.querySelector<T>(sel) as T;
  const pregunta = pieza(".jv-cuerpo > .vv-t"), lugar = pieza(".jv-soy-lugar"), escena = pieza(".vv-escena"), linea = pieza(".jv-soy-linea"), entrar = pieza<HTMLButtonElement>(".pv-entrar"), red = pieza(".jv-red"), oir = pieza(".pv-oir");
  const decir = (texto: string): void => {
    if (oir.textContent !== texto) oir.textContent = texto;
  };

  const nombres = new Map<number, string>();
  let miNombre: string | null = null, miNumero: number | null = null;
  let cerrada = false, ronda: RondaViva | null = null, otra = false, vencida = false, reconectando = false, mandando = false;
  let grupo: Grupo | null = null, puesta = "quien:", cambio = 0;
  /** Lo que este celular guardó de esta sala, si ya había entrado, y si la sala dijo que no o sacó su nombre. */
  const sala = d?.id ?? "", guardado = miLugarEn(sala), leDijeron = dijeronQueNo(sala);
  let dijoQueNo = leDijeron !== null, mandoAhora = false;
  /** Se había anotado y la pantalla sacó su nombre, también si fue mientras no miraba: no quedó afuera por llegar tarde. */
  let sacaron = guardado !== null || leDijeron === "sacaron";
  /** Mandó su nombre y no se supo más: la página se recargó o se cortó la señal antes de la respuesta. Puede estar en la lista. */
  const noSeSabe = (): boolean => miNombre === null && !dijoQueNo && (mandoAhora || guardado === null) && yaMandoSuNombre(sala);
  /** Ya estuvo en una ronda con ese nombre: si después lo quitan, no es por cómo lo escribió. */
  let jugo = false;
  /** La sala sabe volver a abrir la lista. Una de antes no, y a quien quedó afuera no se le promete que se va a poder anotar. */
  let reabre = false;
  /** La cara que viene es por un toque de la persona: el foco va a su título. */
  let porSuToque = false;

  /** Pone una cara, si no es la que ya está: con la pantalla cerrada en cuadritos, como en el celular del sorteo en vivo. */
  function poner(cual: Cara, id: string, armar: () => void): void {
    const nueva = `${cual}:${id}`;
    if (puesta === nueva) return;
    puesta = nueva;
    const esta = ++cambio;
    void pasarEnCuadritos(() => {
      // Mientras se cerraba pasó otra cosa: vale la última.
      if (esta !== cambio) return;
      capa.dataset.cara = cual;
      // La pregunta y su campo son de esa cara y de ninguna otra: tampoco los lee el lector de pantalla.
      pregunta.hidden = lugar.hidden = cual !== "quien";
      grupo = null;
      const teniaElFoco = escena.contains(document.activeElement), abierta = escena.querySelector<HTMLDetailsElement>(".pv-lista")?.open === true;
      escena.replaceChildren();
      armar();
      // Quien estaba leyendo los nombres los sigue leyendo.
      const lista = escena.querySelector<HTMLDetailsElement>(".pv-lista");
      if (abierta && lista) lista.open = true;
      ponerLaGente();
      if (porSuToque || teniaElFoco) enfocar(cual === "quien" ? pregunta : escena.querySelector("h1"));
      porSuToque = false;
    });
  }

  /** Al título de lo que se ve: lo que tenía el foco ya no está, y el lector de pantalla sigue desde ahí. */
  function enfocar(titulo: HTMLElement | null): void {
    if (!titulo) return;
    titulo.tabIndex = -1;
    titulo.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- la espera */

  /** Uno que llegó con coma de una página de antes se lee como en la pantalla. */
  const gente = (): string[] => listaEnOrden(nombres).map(sinSeparadores);

  /** Personas en renglones, cada quien con su personaje y su nombre entero. Quien ya estaba conserva su renglón: el que se está leyendo no se va. */
  function ponerRenglones(lista: HTMLElement, quienes: readonly string[], lado: number): void {
    const quien = quienEsQuien(gente()), habia = new Map([...lista.children].map((li) => [li.lastElementChild?.textContent, li as HTMLElement]));
    const van = quienes.map((x) => {
      const suya = quien.clave(x), hay = habia.get(x), li = hay ?? nodo("li"), cara = hay?.querySelector<HTMLElement>(".vv-fig") ?? nodo("span", "vv-fig");
      habia.delete(x);
      if (!hay) {
        cara.setAttribute("aria-hidden", "true");
        li.append(cara, nodo("b", "", x));
      }
      li.classList.toggle("soy", miNombre !== null && x === sinSeparadores(miNombre));
      if (li.dataset.clave !== String(suya)) {
        li.dataset.clave = String(suya);
        ponerPersona(cara, suya, { lado });
      }
      return li;
    });
    const quedan = new Set<Element>(van);
    for (const li of [...lista.children]) if (!quedan.has(li)) li.remove();
    van.forEach((li, i) => lista.children[i] === li || lista.insertBefore(li, lista.children[i] ?? null));
  }

  function ponerLaGente(): void {
    const n = nombres.size, cuantos = escena.querySelector<HTMLElement>(".vv-cuantos"), num = cuantos?.querySelector("b");
    if (!cuantos || !num) return;
    const quien = quienEsQuien(gente());
    // También los que no entran en el dibujo, y quien mira: si sale, la fiesta es con los muñecos de todos.
    prepararRetratosDe(quien.todos.map((p) => p.clave));
    grupo?.poner(quien.todos.filter((p) => miNombre === null || p.nombre !== nombreDePersona(sinSeparadores(miNombre))));
    cuantos.hidden = n < 1;
    if (num.textContent !== String(n)) {
      if (num.textContent) pum(num);
      num.textContent = String(n);
      cuantos.setAttribute("aria-label", n === 1 ? t("vvUnaPersona") : t("vvPersonas").replace("{n}", String(n)));
    }
    // Cerrada no cuesta nada: los renglones se ponen al abrirla.
    const lista = escena.querySelector<HTMLElement>(".pv-lista[open] ol");
    if (lista) ponerRenglones(lista, gente(), 48);
  }
  addEventListener("resize", () => grupo?.medir());

  /** Lo que se ve mientras se espera: el saludo, la gente y abajo cuánta hay. `afuera`: la ronda no es la suya, y «Ya vamos» no es para esa persona. */
  function armarEspera(titulo: HTMLElement, dice: string, afuera = false): void {
    const arriba = nodo("div", "vv-dice-hola"), nota = nodo("p", "vv-nota", dice), g = nodo("div", "vv-grupo"), barra = nodo("div", "vv-barra"), cuantos = nodo("span", "vv-cuantos"), ico = nodo("i");
    g.setAttribute("aria-hidden", "true");
    ico.dataset.ico = "equipos";
    cuantos.setAttribute("role", "img");
    cuantos.append(nodo("b"), ico);
    // Quiénes son, con su nombre, a un toque.
    const quienes = nodo("details", "pv-lista"), abre = nodo("summary", "vv-boton", t("jiPListaAria")), lista = nodo("ol", "pv-gente");
    lista.setAttribute("aria-label", t("jiPListaAria"));
    quienes.append(abre, lista);
    quienes.addEventListener("toggle", ponerLaGente);
    arriba.append(titulo, ...(dice ? [nota] : []), quienes);
    barra.append(cuantos, ...(afuera ? [] : [nodo("strong", "", t("vvYaVamos"))]));
    escena.append(arriba, g, barra);
    if (miNombre !== null) {
      const yo = nodo("div", "vv-yo"), k = quienEsQuien(gente()).clave(sinSeparadores(miNombre));
      yo.setAttribute("aria-hidden", "true");
      dibujar(yo, figuraSvg(k, "grande", "saluda"));
      escena.insertBefore(yo, barra);
      ponerEntero(yo, k, { pose: "saluda", hora: k ? despierta(k) : 0, lado: yo.clientHeight || 260 });
    }
    // El lugar de atrás va oscuro en los dos temas.
    grupo = crearGrupo(g, { noche: () => true });
  }

  function verEspera(): void {
    const yo = miNombre;
    if (yo !== null) {
      const dice = t(cerrada ? "jiPCerrada" : "jiPListo");
      poner("hola", `${yo}:${cerrada}`, () => {
        const h = nodo("h1", `jv-soy-hola${yo.length > 22 || LARGA.test(yo) ? " pv-largo" : ""}`);
        h.append(nodo("small", "", t("vvHola")), " ", nodo("b", "", yo));
        armarEspera(h, dice);
      });
      decir(dice);
      return;
    }
    // La lista se cerró antes de que se anote. Con su nombre en camino se espera la respuesta: puede haber entrado.
    if (cerrada && !mandando) {
      // Si no se sabe si entró, no se le dice que quedó afuera.
      const nada = noSeSabe(), titulo = t(nada ? "jiPCerrada" : sacaron ? "jiPNoEntro" : "jiPTarde");
      if (nada) {
        poner("mira", titulo, () => armarEspera(nodo("h1", "pv-tarde", titulo), ""));
        return decir(titulo);
      }
      return verAfuera(titulo);
    }
    poner("quien", "", () => undefined);
    // Lo que se dijo de la ronda anterior ya no vale con el campo a la vista. Lo que cambió lo dice la línea del campo.
    decir("");
    suMuneco();
  }

  /** No está en esta ronda. Se le dice qué puede hacer, si la sala sabe volver a abrir la lista: que espere el número es para quien está adentro. */
  function verAfuera(titulo: string): void {
    const sigue = reabre ? t("jiPSiOtraSumate") : "", yaSalio = ronda !== null;
    poner("mira", `${titulo}:${sigue}:${yaSalio}`, () => {
      armarEspera(nodo("h1", "pv-tarde", titulo), sigue, true);
      if (!yaSalio) return;
      // La ronda ya salió, y puede que no jueguen otra: que no se quede sin nada para tocar.
      const a = seguir("espHacerElTuyo");
      a.className = "vv-boton pv-salir";
      escena.querySelector(".vv-barra")?.append(a);
    });
    decir(`${titulo} ${sigue}`.trim());
  }

  /* ---------------------------------------------------------------- cómo le fue */

  /** Nada termina sin algo para hacer: hacer el suyo, o ir a la página. */
  function seguir(clave: string): HTMLElement {
    const a = nodo("a", "vv-tecla", t(clave));
    a.href = "/";
    return a;
  }
  /** Lo que sigue, con el resultado a la vista. Se lee en el momento: la sala se puede cerrar mientras lo mira. */
  const loQueSigue = (): string => (vencida ? t("jiPFin") : reconectando ? t("jiPReconectando") : miNombre !== null ? t(otra ? "jiPYaOtra" : "jiPSiOtra") : reabre ? t("jiPSiOtraSumate") : "");
  /** El botón que se va de esta página es el grande recién cuando ya no hay qué esperar: hasta ahí conviene quedarse. */
  const deSalir = (): string => (vencida || (miNombre === null && !reabre) ? "vv-tecla pv-salir" : "vv-boton pv-salir");
  /** Mientras festeja, quien salió está mostrando su celular: el pie solo dice que ya empieza otra. Si no hay señal o la sala se cerró, a esa persona no le cambia nada, y se lee al ver a todos. */
  const enLaFiesta = (dice: string | null): boolean => dice === t("jiPYaOtra");
  const callar = (dice: HTMLElement): void => {
    dice.hidden = !dice.textContent || (dice.dataset.fiesta === "1" && !enLaFiesta(dice.textContent));
  };
  function alPie(fiesta = false): HTMLElement[] {
    const a = seguir("espHacerElTuyo"), dice = nodo("p", "jv-sigue", loQueSigue());
    a.className = deSalir();
    if (fiesta) dice.dataset.fiesta = "1";
    callar(dice);
    return [dice, a];
  }
  /** La sala se cerró con el resultado a la vista: cambia solo el pie, sin volver a empezar la fiesta ni mover a nadie. */
  function ponerAlPie(): void {
    const dice = escena.querySelector<HTMLElement>(".vv-acciones > .jv-sigue"), a = escena.querySelector(".vv-acciones > .pv-salir");
    if (dice && dice.textContent !== loQueSigue()) dice.textContent = loQueSigue();
    if (dice) callar(dice);
    if (a) a.className = deSalir();
  }
  /** Con el resultado ya leído, el lector de pantalla dice solo lo que cambia en el pie: no hay señal, volvió o se cerró la sala. */
  let pieDicho = "", soloElPie = false;
  function decirElPie(): void {
    if (puesta.startsWith("gano:") && !enLaFiesta(loQueSigue())) return;
    if (loQueSigue() !== pieDicho) soloElPie = true;
    pieDicho = loQueSigue();
    if (soloElPie) decir(pieDicho);
  }
  const deEjemplo = (): HTMLElement => nodo("span", "pv-marca", t("jiPMarcaEjemplo"));

  /** La lista con la que salió el resultado que se ve: si van a jugar otra, los nombres de ahora ya son los de esa. */
  let conEsta: string[] = [];

  /** Llegó con la lista ya cerrada, y no estaba. */
  const tarde = (): boolean => miNombre === null && !sacaron && !mandando && !noSeSabe();
  /** No vio la ronda: quién salió no se lo cuenta un cartel. Ve a la gente, y que se puede anotar en la que sigue. */
  function verQueLlegoTarde(): void {
    if (vencida) return verAviso("jiPFin", null, "espHacerElTuyo");
    if (!reabre) return verAviso("jiPTarde", null, "espHacerElTuyo");
    verAfuera(t("jiPTarde"));
  }

  function verResultado(r: RondaViva): void {
    if (tarde()) return verQueLlegoTarde();
    // Por número, como lo cierra la pantalla: el propio nombre entra al mapa antes que los que llegaron un instante antes.
    const lista = otra ? conEsta : listaEnOrden(nombres), salieron = ganadoresDe(lista, r);
    if (!salieron) return verAviso("jiPNoSePudo", null, "espIrALaPagina");
    conEsta = lista;
    const leidos = lista.map(sinSeparadores), mio = miNombre === null ? null : sinSeparadores(miNombre), gano = miNombre !== null && resultadoPersonal(lista, r, miNombre) === "te-toco";
    // En el orden en que salieron, que es el de la pantalla de la sala.
    const quienes = salieron.map((g) => leidos.indexOf(sinSeparadores(g))).filter((i) => i >= 0);
    const s: LoQueSalio = { ronda: r.r, nombres: leidos, ganadores: quienes, vistos: quienes.map((_, i) => i), cerrados: [], recien: quienes.length === 1 ? 0 : null, total: quienes.length, turnos: false, premio: "" };
    // Sin saber si entró se dice quiénes salieron, y nada de esta persona.
    const nada = mandando || noSeSabe(), titulo = t(gano ? "jiPTeToco" : miNombre !== null ? "jiPNoGano" : nada ? "jiPGanadores" : "jiPNoEntro");
    // Con el título: si la sala contesta que entró después de la ronda, lo que se lee se corrige.
    const id = `${r.r}:${r.randomness}`, deTodos = `${id}:${titulo}`;

    const verTodos = (): void =>
      poner("todos", deTodos, () => {
        const donde = nodo("div", "vv-tabla"), acciones = nodo("div", "vv-acciones"), h = nodo("h1", "vv-t", titulo), lista = nodo("ol", "pv-gente");
        donde.tabIndex = 0;
        ponerRenglones(lista, quienes.map((i) => leidos[i] ?? ""), 72);
        donde.append(lista);
        acciones.append(...alPie());
        escena.append(deEjemplo(), h, ...(nada ? [] : [nodo("p", "vv-nota pv-salieron", t("jiPGanadores"))]), donde, acciones);
      });

    const yaSeVe = puesta === `gano:${id}` || puesta === `todos:${deTodos}`;
    if (yaSeVe) decirElPie();
    else {
      soloElPie = false;
      pieDicho = loQueSigue();
      decir(`${nada ? "" : `${titulo} `}${t("jiPMarcaEjemplo")}. ${t("jiPGanadores")} ${quienes.map((i) => leidos[i]).join(", ")}. ${gano && !enLaFiesta(pieDicho) ? "" : pieDicho}`.trim());
    }
    ponerAlPie();
    const k = mio === null ? -1 : quienes.indexOf(leidos.indexOf(mio));
    // Quien ya pasó a ver a todos se queda ahí, aunque la señal vaya y venga.
    if (!gano || k < 0 || puesta === `todos:${deTodos}`) return verTodos();
    decirQuienMira(() => mio);
    poner("gano", id, () => {
      const marco = nodo("div", "pv-marco"), dice = nodo("div", "pv-salio"), acciones = nodo("div", "vv-acciones");
      dice.append(nodo("h1", "", titulo), nodo("p", "", mio ?? ""));
      acciones.append(...alPie(true));
      if (s.total > 1) {
        const ver = boton("vv-boton vv-ver-todos", "equipos");
        ver.textContent = t("vvVerTodos");
        ver.addEventListener("click", () => {
          porSuToque = true;
          verTodos();
        });
        acciones.append(ver);
      }
      marco.append(deEjemplo(), dice, acciones);
      escena.append(marco);
      // La misma fiesta que en la sala. Mientras baja se lee que le tocó y su nombre. Si no baja o no hay dónde dibujarla, los nombres
      // escritos dicen lo mismo. Si llega cuando ya mira a todos, su lugar (`marco`) no está más y no se dibuja ni se cambia nada.
      const sigue = (): boolean => marco.isConnected;
      void pintarAQuienGano(marco, s, k, null, sigue).catch(() => sigue() && verTodos());
    });
  }

  function verAviso(clave: string, resto: string | null, sigue: string): void {
    poner("aviso", clave, () => {
      const dice = nodo("div", "vv-dice-hola");
      dice.append(nodo("h1", "", t(clave)));
      if (resto) dice.append(nodo("p", "vv-nota", t(resto)));
      escena.append(dice, seguir(sigue));
    });
    decir(t(clave));
  }

  /* ---------------------------------------------------------------- lo que pasa en la sala */

  function pintar(): void {
    // Con el resultado a la vista la señal se dice en su pie (`loQueSigue`).
    red.hidden = !reconectando || vencida || (ronda !== null && !tarde());
    if (!red.hidden && red.textContent !== t("jiPReconectando")) red.textContent = t("jiPReconectando");
    // Van a jugar otra: quien ya estaba sigue viendo cómo le fue hasta que salga el que sigue, y quien no estaba se puede anotar.
    if (ronda && otra) {
      if (miNombre === null) ronda = null;
      else if (!vencida) {
        ponerAlPie();
        return decirElPie();
      }
    }
    if (ronda) return verResultado(ronda);
    if (vencida) return verAviso("jiPFin", null, "espHacerElTuyo");
    verEspera();
    ponerLaGente();
  }

  let vuelta = 0, reloj: ReturnType<typeof setTimeout> | undefined;
  /** Con cientos de personas, saber qué personaje tiene cada una traba el celular si se hace de una: primero eso, de a tramos, y después se dibuja. */
  function pintarConTodos(): void {
    clearTimeout(reloj);
    const esta = ++vuelta, sigue = (): boolean => esta === vuelta;
    void alistarLaGente(gente(), sigue).then(() => sigue() && pintar());
  }
  function pintarPronto(): void {
    clearTimeout(reloj);
    reloj = setTimeout(pintarConTodos, JUNTOS_MS);
  }

  if (!d) {
    // El QR llegó roto: se dice, con la acción para seguir.
    verAviso("espEnlaceRoto", null, "espIrALaPagina");
    return false;
  }

  const v: Vestibulo = abrirVestibulo(capa), servicio = servicioDeSala();
  // Esta página llega entera: la entrada no tiene que decir que algo todavía está entrando.
  v.quiereMirar();
  v.campo.placeholder = t("vvTuNombre");
  // El campo no corta nada por su cuenta: contar letras de las que se ven y avisar es cosa de acá abajo. Con el enlace de una pantalla
  // anterior (sin la marca), esa pantalla borra de la sala lo de más de 40: el campo corta ahí, como siempre.
  v.campo.maxLength = d.largos ? 200 : 40;
  pieza<HTMLFormElement>("form.jv-soy").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (mandando) return;
    const revisado = comprobarNombre(v.campo.value);
    if (revisado.estado === "descartar") {
      if (revisado.motivo === "largo") {
        // No se corta en silencio: queda lo que entra, sin partir una palabra, y se dice. El segundo toque lo manda.
        v.campo.value = acortarSinCortarPalabras(nombreLimpio(v.campo.value));
        v.dibujar();
        linea.textContent = t("jiPNombreAcortado");
      } else linea.textContent = t(revisado.motivo === "vacio" ? "jiPNombreCorto" : "jiPNombreMalo");
      v.campo.focus();
      return;
    }
    // Un envío de antes quedó sin respuesta: su nombre puede estar en la lista.
    const quizasEntro = noSeSabe();
    mandando = true;
    mandoAhora = true;
    dijoQueNo = false;
    guardarQueNo(d.id, null);
    entrar.disabled = true;
    linea.textContent = t("jiPEstadoEntra");
    void anotarseEnSala(d.id, d.clave, revisado.nombre, servicio).then((r) => {
      mandando = false;
      entrar.disabled = false;
      if (r.ok) {
        miNombre = revisado.nombre;
        miNumero = r.n;
        sacaron = false;
        nombres.set(r.n, miNombre);
        guardarMiLugar(d.id, { n: r.n, nombre: miNombre });
        linea.textContent = "";
        v.campo.blur();
        porSuToque = true;
        return pintarConTodos();
      }
      // Con la lista cerrada, o con mucha gente a la vez, la sala dice que no sin mirar quién pregunta: a quien quizás entró no se le
      // dice que quedó afuera.
      const seDuda = quizasEntro && (r.motivo === "cerrada" || r.motivo === "rapido");
      dijoQueNo = r.motivo !== "red" && !seDuda;
      // Un error que no se entiende no alcanza para recordarlo.
      if (dijoQueNo && r.motivo !== "otro") guardarQueNo(d.id, sacaron ? "sacaron" : "no-entro");
      // Un nombre que ya está en la sala no entra dos veces: se dice, para que pruebe con otro y no reintente igual.
      const motivos = new Map([["cerrada", seDuda ? "jiPCerrada" : "jiPTarde"], ["llena", "jiPErrLlena"], ["red", "jiPErrRed"], ["repetido", "jiPErrRepetido"]]);
      linea.textContent = t(motivos.get(r.motivo) ?? "jiPErrOtro");
      if (cerrada) return pintar();
      v.campo.focus();
    });
  });
  // Quien vuelve encuentra su nombre escrito. Entra solo apenas la sala dice que sigue en la lista (`alNombre`).
  if (guardado) {
    v.campo.value = guardado.nombre;
    v.dibujar();
  }
  // Su muñeco, cuando deja de escribir: hasta entonces se ve la sombra, o el de lo que ya había escrito. Es el que le toca con los que ya
  // están: si se parece demasiado a otro, el de su nombre solo no es el que después sale en la lista y en el juego. Con cientos de personas
  // se busca de a tramos, para que el campo no se trabe, y solo si cambió lo escrito o la lista: un aviso de la señal no lo busca otra vez.
  const figura = pieza(".vv-campo .vv-fig");
  let relojDeSuMuneco: ReturnType<typeof setTimeout> | undefined, elDelCampo: Clave | null | undefined, buscado = "";
  const suMuneco = (): void => {
    const limpio = nombreLimpio(v.campo.value), con = limpio === "" ? [] : [...gente(), limpio], cual = JSON.stringify(con);
    if (cual === buscado) return;
    buscado = cual;
    const sigue = (): boolean => cual === buscado;
    void quienEsQuienDeATramos(con, sigue).then((quien) => {
      const suya = quien?.clave(limpio) ?? null;
      if (!quien || !sigue() || suya === elDelCampo) return;
      elDelCampo = suya;
      ponerPersona(figura, suya, { lado: 72 });
    });
  };
  suMuneco();
  v.campo.addEventListener("input", () => {
    clearTimeout(relojDeSuMuneco);
    relojDeSuMuneco = setTimeout(suMuneco, 350);
  });
  // Al pasar el tope se dice mientras escribe, y se deja de decir al volver a entrar.
  v.campo.addEventListener("input", () => {
    const limpio = nombreLimpio(v.campo.value);
    if (!entraEnLaSala(limpio)) linea.textContent = t(pasaDeLetras(limpio) ? "jiPNombreTope" : "jiPNombrePesado");
    else if (!mandando) linea.textContent = "";
  });

  /** La lista se abrió otra vez. Que lo habían quitado era de la ronda anterior: si recarga en la que sigue, llegó tarde como cualquiera. */
  const empiezaOtra = (): void => {
    cerrada = sacaron = false;
    if (dijeronQueNo(d.id) === "sacaron") guardarQueNo(d.id, "no-entro");
  };
  const vivo = seguirVivo(d.id, d.clave, servicio, {
    alNombre: (n, nombre) => {
      nombres.set(n, nombre);
      if (miNumero === null && n === guardado?.n) {
        miNombre = nombre;
        miNumero = n;
      }
      pintarPronto();
    },
    alQuitado: (n) => {
      nombres.delete(n);
      if (n === miNumero) {
        // Vuelve al campo. Solo a quien recién entra con un nombre para revisar se le dice que pruebe con otro: a los demás los quitó
        // quien organiza, por ejemplo porque ya habían salido.
        const porElNombre = !jugo && comprobarNombre(miNombre ?? "").estado !== "ok";
        miNombre = null;
        miNumero = null;
        dijoQueNo = sacaron = true;
        guardarQueNo(d.id, "sacaron");
        linea.textContent = t(porElNombre ? "jiPNombreMalo" : "jiPQuitado");
      }
      pintarPronto();
    },
    alCierre: (sabeReabrir) => {
      cerrada = true;
      reabre = sabeReabrir === true;
      pintarConTodos();
    },
    alRonda: (r, sabeReabrir) => {
      otra = false;
      reabre = sabeReabrir === true;
      jugo ||= miNombre !== null;
      ronda = r;
      pintarConTodos();
    },
    alOtra: () => {
      empiezaOtra();
      otra = true;
      // A quien no estaba se le ofrece el campo: lo que decía de la ronda anterior ya no vale.
      if (miNombre === null) linea.textContent = t("jiPOtra");
      pintarConTodos();
    },
    alReabre: () => {
      empiezaOtra();
      if (miNombre === null) linea.textContent = t("jiPReabrio");
      pintarConTodos();
    },
    alVencida: () => {
      vencida = true;
      vivo.parar();
      pintar();
    },
    alReconectando: () => {
      reconectando = true;
      pintar();
    },
    alReconecto: () => {
      reconectando = false;
      pintar();
    },
  });
  return true;
}
