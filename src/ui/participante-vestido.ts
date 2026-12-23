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
import { clave } from "../personajes/clave";
import { hayRetratos, prepararRetratosDe } from "../personajes/retrato";
import { figuraSvg } from "../personajes/svg";
import { quienEsQuien } from "../quien-es-quien";
import { servicioDeSala } from "../sala/cliente";
import { nombreLimpio, revisarNombre } from "../sala/filtro";
import { acortarSinCortarPalabras, entraEnLaSala, pasaDeLetras, sinSeparadores } from "../sala/nombre-de-sala";
import { anotarseEnSala, type DatosParticipante, ganadoresDe, listaEnOrden, resultadoPersonal, type RondaViva, seguirVivo } from "../sala/participante";
import { boton, dibujar, nodo, pum } from "./mundo/piezas";
import { ponerEntero, ponerPersona, prepararRetratos } from "./mundo/retratos";
import { pasarEnCuadritos } from "./show/cuadritos";
import { decirQuienMira } from "./show/enganche";

/** Cuándo se vuelve a mirar si los muñecos van en este aparato: recién dibujando se sabe. */
const UN_RATO = 9000;

type Cara = "quien" | "hola" | "mira" | "gano" | "todos" | "aviso";

/** Todo lo que sale de afuera se escribe con `textContent`. Acá solo van las piezas, con sus textos después. */
const PAGINA =
  `<div class="vv-fondo" aria-hidden="true"><picture><source srcset="/juegos/portada/race-360-light.webp"><img class="vv-foto" src="/juegos/portada/race-360.webp" alt=""></picture></div>` +
  `<div class="espera-top"><span class="en-vivo" data-de="espVistaEspectador"></span><p class="jv-red" role="status" hidden></p></div>` +
  `<div class="jv-cuerpo"><h1 class="vv-t" data-de="vvQuien"></h1><div class="vv-escena"></div>` +
  `<div class="jv-soy-lugar"><form class="jv-soy" data-estado="pregunta" novalidate>` +
  `<label class="vv-campo"><span class="vv-fig vv-nadie" aria-hidden="true"></span><span class="sr-only" data-de="jiPNombreEt"></span><input id="jv-soy-q" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="go" /></label>` +
  `<p class="jv-soy-linea" role="alert"></p>` +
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
  let cerrada = false, ronda: RondaViva | null = null, vencida = false, reconectando = false, mandando = false;
  let grupo: Grupo | null = null, puesta = "quien:", cambio = 0;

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
      escena.replaceChildren();
      armar();
      ponerLaGente();
      siVienen();
      setTimeout(siVienen, UN_RATO);
    });
  }

  /** Los muñecos están por llegar: mientras tanto cada lugar es una silueta (la hoja). En un aparato donde no van, se ve la figura. */
  function siVienen(): void {
    capa.toggleAttribute("data-vienen", hayRetratos());
  }

  /* ---------------------------------------------------------------- la espera */

  /** Uno que llegó con coma de una página de antes se lee como en la pantalla. */
  const gente = (): string[] => listaEnOrden(nombres).map(sinSeparadores);

  /** Personas en renglones, cada quien con su personaje y su nombre entero. `dibuja`: con la lista cerrada no se dibuja a nadie. */
  function renglones(quienes: readonly string[], lado: number, dibuja: boolean): HTMLElement[] {
    const quien = quienEsQuien(gente());
    return quienes.map((x) => {
      const li = nodo("li", miNombre !== null && x === sinSeparadores(miNombre) ? "soy" : ""), cara = nodo("span", "vv-fig");
      cara.setAttribute("aria-hidden", "true");
      if (dibuja) ponerPersona(cara, quien.clave(x), { lado });
      li.append(cara, nodo("b", "", x));
      return li;
    });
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
    escena.querySelector(".pv-lista ol")?.replaceChildren(...renglones(gente(), 48, escena.querySelector<HTMLDetailsElement>(".pv-lista")?.open === true));
  }
  addEventListener("resize", () => grupo?.medir());

  /** Lo que se ve mientras se espera: el saludo, la gente y abajo cuánta hay. */
  function armarEspera(titulo: HTMLElement, dice: string): void {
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
    arriba.append(titulo, nota, quienes);
    barra.append(cuantos, nodo("strong", "", t(miNombre !== null && !cerrada ? "vvAdentro" : "vvYaVamos")));
    escena.append(arriba, g, barra);
    if (miNombre !== null) {
      const yo = nodo("div", "vv-yo"), k = quienEsQuien(gente()).clave(sinSeparadores(miNombre));
      yo.setAttribute("aria-hidden", "true");
      dibujar(yo, figuraSvg(k, "grande", "saluda"));
      escena.insertBefore(yo, barra);
      ponerEntero(yo, k, { pose: "saluda", lado: yo.clientHeight || 260 });
    }
    // El lugar de atrás va oscuro en los dos temas.
    grupo = crearGrupo(g, { noche: () => true });
  }

  function verEspera(): void {
    const yo = miNombre;
    if (yo !== null) {
      const dice = t(cerrada ? "jiPCerrada" : "jiPListo");
      poner("hola", `${yo}:${cerrada}`, () => {
        const h = nodo("h1", `jv-soy-hola${yo.length > 22 ? " pv-largo" : ""}`);
        h.append(nodo("small", "", t("vvHola")), " ", nodo("b", "", yo));
        armarEspera(h, dice);
      });
      decir(dice);
      return;
    }
    // La lista se cerró antes de que se anote. Con su nombre en camino se espera la respuesta: puede haber entrado.
    if (cerrada && !mandando) {
      poner("mira", "", () => armarEspera(nodo("h1", "pv-tarde", t("jiPTarde")), t("jiPCerrada")));
      decir(t("jiPTarde"));
      return;
    }
    poner("quien", "", () => undefined);
  }

  /* ---------------------------------------------------------------- cómo le fue */

  /** Nada termina sin algo para hacer: hacer el suyo, o ir a la página. */
  function seguir(clave: string): HTMLElement {
    const a = nodo("a", "vv-tecla", t(clave));
    a.href = "/";
    return a;
  }
  const deEjemplo = (): HTMLElement => nodo("span", "pv-marca", t("jiPMarcaEjemplo"));

  function verResultado(r: RondaViva): void {
    // Por número, como lo cierra la pantalla: el propio nombre entra al mapa antes que los que llegaron un instante antes.
    const lista = listaEnOrden(nombres), salieron = ganadoresDe(lista, r);
    if (!salieron) return verAviso("jiPNoSePudo", null, "espIrALaPagina");
    const leidos = lista.map(sinSeparadores), mio = miNombre === null ? null : sinSeparadores(miNombre), gano = miNombre !== null && resultadoPersonal(lista, r, miNombre) === "te-toco";
    // En el orden en que salieron, que es el de la pantalla de la sala.
    const quienes = salieron.map((g) => leidos.indexOf(sinSeparadores(g))).filter((i) => i >= 0);
    const s: LoQueSalio = { nombres: leidos, ganadores: quienes, vistos: quienes.map((_, i) => i), recien: quienes.length === 1 ? 0 : null, total: quienes.length, turnos: false, premio: "" };
    const titulo = t(gano ? "jiPTeToco" : miNombre === null ? "jiPTarde" : "jiPNoGano"), id = `${r.r}:${r.randomness}`;

    const verTodos = (): void =>
      poner("todos", id, () => {
        const donde = nodo("div", "vv-tabla"), acciones = nodo("div", "vv-acciones"), h = nodo("h1", "vv-t", titulo), lista = nodo("ol", "pv-gente");
        donde.tabIndex = 0;
        lista.append(...renglones(quienes.map((i) => leidos[i] ?? ""), 72, true));
        donde.append(lista);
        acciones.append(seguir("espHacerElTuyo"));
        escena.append(deEjemplo(), h, nodo("p", "vv-nota pv-salieron", t("jiPGanadores")), donde, acciones);
      });

    decir(`${titulo} ${t("jiPMarcaEjemplo")}. ${t("jiPGanadores")} ${quienes.map((i) => leidos[i]).join(", ")}`);
    const k = mio === null ? -1 : quienes.indexOf(leidos.indexOf(mio));
    if (!gano || k < 0) return verTodos();
    decirQuienMira(() => mio);
    poner("gano", id, () => {
      const acciones = nodo("div", "vv-acciones");
      acciones.append(seguir("espHacerElTuyo"));
      if (s.total > 1) {
        const ver = boton("vv-boton vv-ver-todos", "equipos");
        ver.textContent = t("vvVerTodos");
        ver.addEventListener("click", verTodos);
        acciones.append(ver);
      }
      escena.append(deEjemplo(), nodo("h1", "sr-only", titulo), acciones);
      // La misma fiesta que en la sala. Si no baja, los nombres escritos dicen lo mismo. Si para entonces se ve otra cosa, ni la tapa ni la cambia.
      const sigue = (): boolean => acciones.isConnected;
      void pintarAQuienGano(escena, s, k, null, sigue).catch(() => sigue() && verTodos());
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
    red.hidden = !reconectando || vencida || ronda !== null;
    if (!red.hidden && red.textContent !== t("jiPReconectando")) red.textContent = t("jiPReconectando");
    if (ronda) return verResultado(ronda);
    if (vencida) return verAviso("jiPFin", null, "espHacerElTuyo");
    verEspera();
    ponerLaGente();
  }

  if (!d) {
    // El QR llegó roto: se dice, con la acción para seguir.
    verAviso("espEnlaceRoto", null, "espIrALaPagina");
    return false;
  }

  const v: Vestibulo = abrirVestibulo(capa), servicio = servicioDeSala();
  v.campo.placeholder = t("vvTuNombre");
  // El campo no corta nada por su cuenta: contar letras de las que se ven y avisar es cosa de acá abajo. Con el enlace de una pantalla
  // anterior (sin la marca), esa pantalla borra de la sala lo de más de 40: el campo corta ahí, como siempre.
  v.campo.maxLength = d.largos ? 200 : 40;
  pieza<HTMLFormElement>("form.jv-soy").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (mandando) return;
    const revisado = revisarNombre(v.campo.value);
    if (revisado.estado === "descartar") {
      if (revisado.motivo === "largo") {
        // No se corta en silencio: queda lo que entra, sin partir una palabra, y se dice. El segundo toque lo manda.
        v.campo.value = acortarSinCortarPalabras(nombreLimpio(v.campo.value));
        v.dibujar();
        linea.textContent = t("jiPNombreAcortado");
      } else linea.textContent = t("jiPNombreMalo");
      v.campo.focus();
      return;
    }
    mandando = true;
    entrar.disabled = true;
    linea.textContent = t("jiPEstadoEntra");
    void anotarseEnSala(d.id, d.clave, revisado.nombre, servicio).then((r) => {
      mandando = false;
      entrar.disabled = false;
      if (r.ok) {
        miNombre = revisado.nombre;
        miNumero = r.n;
        nombres.set(r.n, miNombre);
        linea.textContent = "";
        v.campo.blur();
        return pintar();
      }
      // Un nombre que ya está en la sala no entra dos veces: se dice, para que pruebe con otro y no reintente igual.
      const motivos = new Map([["cerrada", "jiPTarde"], ["llena", "jiPErrLlena"], ["red", "jiPErrRed"], ["repetido", "jiPErrRepetido"]]);
      linea.textContent = t(motivos.get(r.motivo) ?? "jiPErrOtro");
      if (cerrada) return pintar();
      v.campo.focus();
    });
  });
  // Su muñeco, cuando deja de escribir: mientras tanto va la figura, que sale al instante con cada letra.
  const figura = pieza(".vv-campo .vv-fig");
  let relojDeSuMuneco: ReturnType<typeof setTimeout> | undefined;
  const suMuneco = (): void => {
    const limpio = nombreLimpio(v.campo.value);
    ponerPersona(figura, limpio === "" ? null : clave(limpio), { lado: 72 });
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

  const vivo = seguirVivo(d.id, d.clave, servicio, {
    alNombre: (n, nombre) => {
      nombres.set(n, nombre);
      pintar();
    },
    alQuitado: (n) => {
      nombres.delete(n);
      if (n === miNumero) {
        // La pantalla revisó su nombre y no pasó: vuelve al campo, con lo que puede probar.
        miNombre = null;
        miNumero = null;
        linea.textContent = t("jiPNombreMalo");
      }
      pintar();
    },
    alCierre: () => {
      cerrada = true;
      pintar();
    },
    alRonda: (r) => {
      ronda = r;
      pintar();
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
