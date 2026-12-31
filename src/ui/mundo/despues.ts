import "./despues.css";
import { enEnsayo, enStand } from "../../ensayo-modo";
import { getLang, t } from "../../i18n";
import { isSecretSanta } from "../../modos/amigo";
import { isTurnOrder } from "../../modos/turnos";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { app } from "../../state";
import { abrirLaDeSiempre, comprobanteDeAhora, vaPrimeroCompartir, verATodos } from "../draw";
import { enfocarElPrimeroQueSeVe, LAS_DEL_MUNDO } from "../foco-a-la-vista";
import { secondsToRound } from "../freeze";
import { CAMBIO_EL_DE_TODOS } from "../juego-por-premio";
import { faltaPagarPremios, quedanPremios } from "../lo-que-sigue";
import { enEsteAparato } from "../lo-de-este-aparato";
import { listaBloqueada, parseNames } from "../participants";
import { AVISO_SIN_CUENTA, sinCuentaElegido } from "../sin-cuenta";
import { sinSelloAhora } from "../sin-sello-textos";
import { pantallaDelShow, precargarElShow } from "../show/enganche";
import { aQuienesSeReemplaza, avisoDeLaMesa, avisoDelReemplazo, botonDeSortearDeNuevo, CAMBIO_QUIEN_NO_ESTA } from "../quien-no-esta";
import { montarQuienVuelve } from "../quien-vuelve";
import { ts } from "../show/textos";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { laSalaMira } from "../tapa-la-sala";
import { estadoDeLaCuenta } from "../wallet-ui";
import { montarSalieron } from "./al-llegar";
import { faltaComprobar, loQueSale, oirLaNoche, quienesPuedenVolver, recordarLaNoche, seEstaReponiendo } from "./noche";
import { anunciar, boton, dibujar, enLaCompu, nodo, pum } from "./piezas";
import { queToca, queVaAlLado, type AlLado, type Hace, type Lectura, type Toca } from "./toca";
import { tx } from "./textos";
import { crearVentana, hayVentana, type Ventana } from "./ventana";

/**
 * Después de sellar (#773): la página del mundo no se va. Es la misma escena, con la misma gente y los mismos premios, en otro
 * estado. La tecla dice la verdad y toca el botón de siempre que hace falta (`toca.ts`), cada premio que salió muestra a quién le
 * tocó, y lo que falló se lee al lado de la tecla con las palabras que ya existen. Lo demás vive en Detalles.
 *
 * Lo de antes sigue en la página, escondido y con sus ids: la caja de la espera, los botones del resultado, Compartir. Acá no hay
 * otra manera de hacer nada, ni otra cuenta de quién ganó. La fila de quienes ya salieron llega aparte
 * (`al-llegar.ts`): sin ella, a quién le tocó se ve en Ver a todos. Sin la bandera este archivo no baja.
 */
export interface Despues {
  ventanas: Ventana[];
  /** Hay una lista sellada. */
  sellado(): boolean;
  /** El resultado ya se vio. */
  revelado(): boolean;
  pintar(): void;
  soltar(): void;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const seOfrece = (el: HTMLElement | null): el is HTMLElement => el !== null && el.style.display !== "none" && !el.hidden;
const revelado = (): boolean => app.drawn !== null && $("winner-box")?.style.display === "block";
/** Lo que hay que tocar para guardar el sorteo: lo demás se guarda solo. */
const FALTA_TOCAR = new Set(["aprobar", "error", "recuperar"]);
/** Lo más que un toque espera a la escena de quien ganó, si todavía no bajó. Una red lenta llega: solo si no baja, o si no contesta nunca, lo muestra la página de siempre. */
export const TOPE_DE_LA_ESCENA_MS = 20_000;
/** Cuántos de los que ya salieron se nombran en la nota, si su fila no llegó: con más taparía a la gente. */
const ULTIMOS_EN_LA_NOTA = 4;

/** En el stand, Otra ronda ya se tocó y la que sigue está por arrancar: para la escena es una ronda en marcha. */
const cerrada = (): boolean => app.frozen !== null || document.body.dataset.standArrancando === "1";

function claseDelSorteo(): Lectura["clase"] {
  const f = app.frozen;
  if (document.body.dataset.demo === "1") return "demo";
  if (enStand()) return "stand";
  if (enEnsayo()) return "ensayo";
  if (!f) return "sorteo";
  const ganan = app.drawn?.winners.length ?? f.numWinners ?? 1;
  return isSecretSanta(f.names.length, ganan, f.prize) ? "amigo" : isTurnOrder(f.names.length, ganan, f.prize) ? "turnos" : "sorteo";
}

const pagosEn = (estado: string): boolean => seOfrece($("pagos-box")) && document.querySelector(`#pagos-box .gan-est${estado}`) !== null;

export function leerElSorteo(): Lectura {
  const lanzar = $("btn-draw") as HTMLButtonElement | null, sin = $("btn-again-sin"), clase = claseDelSorteo(), grabacion = $("grab-estado")?.dataset.grabacion ?? "";
  const salidas = clase !== "amigo" && app.drawn ? loQueSale(true) : [], faltan = salidas.filter((s) => !s.anterior && !s.quien);
  return {
    revelado: revelado(),
    clase,
    varios: salidas.length > 1 || (app.drawn?.winners.length ?? 0) > 1,
    lanzar: { texto: lanzar?.textContent?.trim() ?? "", apagado: lanzar?.disabled !== false, deSiempre: lanzar?.dataset.i === "draw" && lanzar.textContent?.trim() === t("draw") },
    falta: secondsToRound() > 0 && lanzar?.disabled !== false,
    reponiendo: seEstaReponiendo(),
    volviendo: app.frozen?.raffleId !== undefined && estadoDeLaCuenta().estado === "retomando",
    sigue: revelado() && quedanPremios() ? (faltan[0]?.premio ?? "") : null,
    faltaGuardar: FALTA_TOCAR.has(grabacion) && lanzar?.disabled === false,
    guardaSolo: grabacion === "pendiente" && lanzar?.disabled === false,
    enDuda: app.drawn?.noCoincide === true,
    // Lo dice el panel de siempre, que lo lee de la red (`../panel-ganadores.ts`). Lo que no se pudo mirar no invita a pagar de nuevo.
    faltaPagar: faltaPagarPremios(),
    // Sin Compartir en la página no hay a quién dejarle el lugar.
    compartirPrimero: seOfrece($("btn-proof")) && vaPrimeroCompartir(),
    conPagos: pagosEn(":not(.cargando)"),
    alcanza: seOfrece(sin),
    conRecibo: comprobanteDeAhora() !== "",
  };
}

export interface BotonDelLado {
  id: string;
  ico: string;
  dice: string;
  /** Lo que oye el lector de pantalla, si es más que lo que se lee. */
  oye?: string | null | undefined;
  toca: () => void;
}
/** Lo que el stand cambia de esta escena (`stand.ts`). */
export interface DespuesEnElStand {
  toca: (l: Lectura) => Toca;
  alLado: (l: Lectura) => BotonDelLado[];
  /** Qué dice debajo de quien salió: no hay premios. */
  enVezDelPremio: () => string;
  /** Que es una ronda de ejemplo. */
  nota: () => string;
}

export function montarDespues(op: {
  hoja: HTMLElement;
  escena: HTMLElement;
  repisa: HTMLElement;
  tecla: HTMLElement;
  mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void;
  /** Los juegos, para verlo con otro. */
  otroJuego: () => void;
  /** Hubo un cambio: la gente lo festeja. */
  festejar: () => void;
  /** La escena de quien ganó no llegó: queda la página de siempre, con todo lo que sabe hacer. */
  sinEscena: () => void;
  pedir: () => void;
  /** Una ventana que llegó con el lugar ya armado. */
  sumar: (suya: Ventana) => void;
  stand?: DespuesEnElStand | undefined;
}): Despues {
  const { hoja, escena, repisa, tecla, mover } = op;
  const fuera = new AbortController(), en = { signal: fuera.signal };

  /* ------------------------------------------------------------------ la tecla */
  // Lo que falló, con sus botones, va arriba de la tecla: son las mismas líneas de la página.
  const antesDe = tecla.querySelector(".sellar-acciones");
  for (const id of ["draw-status", "grab-estado"]) mover($(id), tecla, antesDe);
  const nota = nodo("p", "mu-nota"), lado = nodo("div", "mu-lado"), sigue = boton("mu-tecla mu-sigue", "", "mundo-sigue"), dibujo = nodo("span", "mu-cosa"), dice = nodo("span", "mu-sigue-t");
  lado.id = "mundo-lado";
  dibujo.setAttribute("aria-hidden", "true");
  sigue.append(dibujo, dice);
  for (const x of [nota, lado]) tecla.insertBefore(x, antesDe);
  tecla.append(sigue);
  let hace: Hace = null;
  /** Lo que dice el botón del final de la demo: por dónde se entra lo sabe la página (`main.ts`). */
  const loDeLaDemo = (): string => document.querySelector(".demo-fin .cta-t")?.textContent?.trim() ?? "";

  let bajando = false, noAbrio: typeof app.drawn = null;
  /** Lo que dice Ver a todos si no es lo suyo: está abriendo, o no se pudo y se toca otra vez. */
  const comoVa = (): string | null => (bajando ? tx("abriendo") : noAbrio !== null && noAbrio === app.drawn ? tx("noAbrio") : null);
  /**
   * Todos juntos, en su escena. Baja sola con la página quieta: si no llegó se la vuelve a pedir, y se abre en ese mismo toque.
   * Mientras tanto el botón que se tocó dice que está abriendo, y lo demás sigue como estaba. Si la escena está y le falta solo lo de
   * varios ganadores, van en el resultado en grande de siempre, y el lugar no se toca.
   */
  const todos = (): void => {
    if (pantallaDelShow() && verATodos() !== false) return;
    if (bajando) return;
    const { drawn } = app;
    bajando = true;
    noAbrio = null;
    anunciar(tx("abriendo"));
    op.pedir();
    void Promise.race([precargarElShow().then(() => pantallaDelShow()?.loQueFalta?.()), new Promise<void>((r) => setTimeout(r, TOPE_DE_LA_ESCENA_MS))]).then(() => {
      bajando = false;
      if (fuera.signal.aborted) return;
      op.pedir();
      // Mientras bajaba se hizo otra cosa: ese toque ya no vale.
      if (app.drawn !== drawn || !revelado() || laSalaMira() || hayVentana()) return;
      if (!pantallaDelShow()) return op.sinEscena();
      if (verATodos() === false) abrirLaDeSiempre(() => {
        noAbrio = drawn;
        anunciar(tx("noAbrio"));
        op.pedir();
      });
    });
  };

  const tocar = (id: Exclude<Hace, null>): void => {
    if (id === "demo") return document.querySelector<HTMLElement>(".demo-fin .cta")?.click();
    if (id === "todos") return todos();
    if (id === "pagos") return pagos.abrir();
    if (id === "ens-otro") return op.otroJuego();
    $(id)?.click();
  };
  sigue.addEventListener("click", () => { if (hace) tocar(hace); }, en);

  /** La lista que esperaba a que termine el sorteo retomado (`../lista-apartada.ts`) va primero, y ahí mismo se deshace ese toque. */
  const devolver = (): HTMLElement | null => {
    const armada = $("btn-recuperar");
    return seOfrece(armada) && (armada.dataset.i === "recuperarArmada" || enEsteAparato()?.seDeshaceLaVuelta()) ? armada : $("btn-devolver");
  };
  /** Lo que va al lado de la tecla: su dibujo, lo que dice y lo que hace. Guardar, Ver a todos y volver a una lista dicen lo suyo según cómo va (`queDice`). */
  const alLado: Record<AlLado | "devolver", readonly [ico: string, dice: string, toca: () => void]> = {
    pagar: ["regalo", "plBoton", () => pagos.abrir()],
    verPagos: ["regalo", "pagos", () => pagos.abrir()],
    guardar: ["descargar", "", () => $("btn-draw")?.click()],
    todos: ["equipos", "pantallaBtn", todos],
    mandar: ["compartir", "cmpMandar", () => $("btn-proof")?.click()],
    // Con el toque recién dado: el navegador no frena la pestaña nueva.
    comprobar: ["registro", "comprobar", () => void window.open(comprobanteDeAhora(), "_blank", "noopener")],
    otro: ["otra", "againSin", () => $(leerElSorteo().alcanza ? "btn-again-sin" : "btn-again-nueva")?.click()],
    otroJuego: ["juego", "ensOtroJuego", op.otroJuego],
    salir: ["cerrar", "ensSalirBanda", () => $("ens-salir")?.click()],
    deNuevo: ["ver", "deNuevo", () => $("btn-replay")?.click()],
    devolver: ["volver", "", () => devolver()?.click()],
  };
  const queDice = (que: keyof typeof alLado, l: Lectura): string =>
    (que === "otro" && botonDeSortearDeNuevo()) || (que === "devolver" ? (devolver()?.textContent ?? "") : que === "guardar" ? l.lanzar.texto : que === "todos" && comoVa() !== null ? (comoVa() as string) : que === "todos" && l.varios ? l.clase === "turnos" ? tx("verElOrden") : ts("verTodos") : tx(alLado[que][1]));
  const vuelve = montarQuienVuelve(hoja);
  let ladoPintado = "";
  function pintarElLado(l: Lectura, vuelven: readonly string[]): void {
    // Quienes salieron vuelven con un toque también en el celular, donde Devolver a la lista queda en Tu gente, cerrada.
    const van = (cerrada() && op.stand?.alLado(l)) || (cerrada() ? queVaAlLado(l) : !op.stand && !enLaCompu() && !listaBloqueada() && seOfrece(devolver()) ? ["devolver" as const] : [])
      .map((q): BotonDelLado => ({ id: `mundo-lado-${q.toLowerCase()}`, ico: alLado[q][0], dice: queDice(q, l), oye: q === "devolver" ? devolver()?.getAttribute("aria-label") : q === "comprobar" ? tx("comprobarAria") : null, toca: alLado[q][2] }));
    const ahora = JSON.stringify([getLang(), vuelven, van.map((q) => [q.dice, q.oye])]);
    if (ahora === ladoPintado) return;
    ladoPintado = ahora;
    const foco = lado.contains(document.activeElement) ? document.activeElement?.id : undefined;
    lado.replaceChildren(
      ...van.map((q) => {
        const b = boton("mu-chip", q.ico, q.id);
        b.append(nodo("span", "", q.dice));
        if (q.oye) b.setAttribute("aria-label", q.oye);
        b.addEventListener("click", q.toca);
        return b;
      }),
      ...vuelve.botones(vuelven),
    );
    // El foco sigue en el mismo botón, aunque ahora diga otra cosa. Mandar puede haber subido a la tecla.
    if (foco === "mundo-lado-mandar" && hace === "btn-proof") sigue.focus({ preventScroll: true });
    else if (foco !== undefined) ([...lado.querySelectorAll("button")].find((b) => foco !== "" && b.id === foco) ?? lado.querySelector("button") ?? sigue).focus({ preventScroll: true });
  }

  let teclaPintada = "";
  function pintarLaTecla(l: Lectura): void {
    const q: Toca = op.stand?.toca(l) ?? queToca(l), texto = q.hace === "todos" && comoVa() !== null ? (comoVa() as string) : q.hace === "btn-again-sin" && botonDeSortearDeNuevo() ? botonDeSortearDeNuevo() : "texto" in q.dice ? q.dice.texto : (q.hace === "demo" && loDeLaDemo()) || tx(q.dice.clave, { premio: q.dice.premio ?? "" });
    hace = q.hace;
    const ahora = JSON.stringify([texto, hace, q.tambien, l.sigue, getLang()]);
    if (ahora === teclaPintada) return;
    const cambio = teclaPintada !== "";
    teclaPintada = ahora;
    dice.textContent = texto;
    sigue.disabled = hace === null;
    if (q.tambien) sigue.setAttribute("aria-label", `${texto}. ${tx(q.tambien)}`);
    else sigue.removeAttribute("aria-label");
    sigue.toggleAttribute("data-sigue", l.revelado && l.sigue !== null);
    // Suelta este sorteo: ahí no cae el foco solo (`../foco-a-la-vista.ts`).
    sigue.toggleAttribute("data-otro", l.sigue === null && (hace === "btn-again-sin" || hace === "btn-again-nueva"));
    if (hace === "btn-espera") sigue.dataset.ico = "ampliar";
    else delete sigue.dataset.ico;
    dibujo.hidden = !l.sigue;
    if (l.sigue) dibujar(dibujo, premioSvg(cualPremio(l.sigue, getLang())));
    sigue.classList.toggle("lista", hace !== null && hace !== "btn-espera");
    if (cambio) pum(dice);
  }

  /* ------------------------------------------------------------- lo que ya salió */
  const salieron = montarSalieron({
    hoja, repisa, clase: claseDelSorteo, pedir: op.pedir, festejar: op.festejar,
    mandar: () => $("btn-proof")?.click(),
    enVezDelPremio: () => op.stand?.enVezDelPremio(),
  }, op.sumar);

  /* ------------------------------------------------------- los premios pagados */
  // El panel de siempre (`../pagos-resultado.ts`), en su ventana. Sale solo si el sorteo tiene un premio de dinero que pagar.
  // Al cerrarla el foco vuelve a la tecla que la abrió: si ya se pagó, ahora dice Otro sorteo, y un Enter de más no lo empieza.
  const pagos = crearVentana("mundo-pagos", "pagos", { vuelve: "mundo-abrir-detalles", alCerrar: () => queueMicrotask(() => {
    if (document.activeElement === sigue && sigue.hasAttribute("data-otro")) enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
  }) });
  hoja.append(pagos.caja);
  // Desde la escena de quien ganó también se llega (`../show/pagar.ts`).
  document.addEventListener("tinkazo:ver-pagos", () => pagos.abrir(), en);
  mover($("pagos-box"), pagos.cuerpo);

  /* ------------------------------------------------------------------- pintar */
  /**
   * Con un premio por juego y otros por salir no hay Ver a todos: si la fila no llegó, los últimos que salieron se leen en la nota.
   * Con la fila puesta no hace falta.
   */
  const losQueYaSalieron = (l: Lectura): string => {
    if ($("mundo-salieron") || !l.revelado || l.sigue === null || l.clase !== "sorteo") return "";
    const van = loQueSale(true).flatMap((s) => (s.quien ? [[s.premio.trim(), s.quien.nombre].filter(Boolean).join(", ")] : [])).slice(-ULTIMOS_EN_LA_NOTA);
    return [avisoDeLaMesa(), `${tx("yaSalieron")}: ${van.join(". ")}`].filter(Boolean).join(". ");
  };
  function pintar(): void {
    const sellado = cerrada(), ya = revelado(), vuelven = !sellado && !listaBloqueada() ? quienesPuedenVolver() : [];
    document.body.toggleAttribute("data-mundo-despues", sellado);
    document.body.toggleAttribute("data-mundo-salio", ya);
    const haySalidas = salieron.pintar(ya) > 0;
    sigue.hidden = !sellado;
    const l = leerElSorteo();
    // En duda hasta revisarlo: el lugar no lo festeja.
    document.body.toggleAttribute("data-mundo-gano", ya && haySalidas && !l.enDuda);
    const enLaTecla = document.activeElement === sigue && !sigue.hasAttribute("data-otro");
    if (sellado) pintarLaTecla(l);
    else teclaPintada = "";
    pintarElLado(l, vuelven);
    lado.hidden = !lado.childElementCount;
    // Antes de sellar, la nota y la vuelta atrás van al final de la escena: abajo queda pegada solo la tecla, y en una pantalla chica no tapan
    // cómo salen los premios. También con menos de dos para el que sigue, cuando la mesa se va con su tecla. La lista vacía no las lleva.
    // En la compu Volvió va con la tecla: ahí la escena llega hasta abajo, y la tecla lo tapaba.
    const seVe = !tecla.closest("[hidden]"), casa = sellado || (lado.hidden ? !seVe : seVe && enLaCompu()) ? tecla : escena;
    if (nota.parentElement !== casa) {
      const foco = document.activeElement;
      for (const x of [nota, lado]) casa.insertBefore(x, casa === tecla ? antesDe : null);
      // Al mudarse, el botón que lo tenía lo pierde.
      if (lado.contains(foco)) (foco as HTMLElement).focus({ preventScroll: true });
    }
    // Se tocó Guardar, por ejemplo, y ahora ahí dice Otro sorteo: un Enter de más no lo empieza.
    if (enLaTecla && sigue.hasAttribute("data-otro")) enfocarElPrimeroQueSeVe(LAS_DEL_MUNDO);
    // Lo que hay que saber de este sorteo, en una línea: es un ejemplo, o quedó sin sello. Mientras la caja de la red lo está contando, no se repite.
    // Sin cuenta, la franja de la página queda detrás del lugar (mundo.css la saca): lo que decía se lee acá, y para entrar está el
    // botón de la cabecera.
    // Otro sorteo saca a quienes ya ganaron: en el celular la nota de siempre está en Tu gente, cerrada, y acá solo bajaba la cuenta.
    // Si se sortea de nuevo el premio de quien no estaba, dice eso, corto: los nombres están al lado, en Volvió. Al recargar la nota de la
    // página no vuelve: ahí lo dice esta, también en la compu.
    const enSuNota = $("again-note")?.style.display === "block", armando = !sellado && !op.stand && !(enSuNota && enLaCompu()), reemplaza = armando && vuelven.length > 0 && aQuienesSeReemplaza(parseNames())?.quienes.length;
    const sin = reemplaza ? avisoDelReemplazo(reemplaza) : armando && enSuNota ? t("againSinTip") : faltaComprobar() ? tx("comprobandoLoVisto") : op.stand ? (sellado ? op.stand.nota() : "") : l.clase === "demo" || l.clase === "ensayo" ? t("ensBanda") : losQueYaSalieron(l) || ((ya || !seOfrece($("red-estado"))) && sinSelloAhora(app.frozen) ? t("redSinSelloEtiqueta") : ya ? avisoDeLaMesa() : sinCuentaElegido() ? t("sinCuentaLinea") : "");
    if (nota.textContent !== sin) {
      nota.textContent = sin;
      nota.toggleAttribute("data-sin-cuenta", sin === t("sinCuentaLinea"));
      if (faltaComprobar()) anunciar(sin);
    }
    recordarLaNoche(ya);
  }

  const dejarDeOir = oirLaNoche(op.pedir);
  // Lo que cambia solo en los botones y las líneas de la página, con la lista sellada.
  const ojo = new MutationObserver(op.pedir);
  // El QR sale cuando el resultado ya se puede comprobar.
  for (const id of ["btn-draw", "btn-espera", "btn-again-sin", "btn-proof", "btn-devolver", "btn-recuperar", "qr-box", "grab-estado", "draw-status", "winner-box", "pagos-box"]) {
    const el = $(id);
    if (el) ojo.observe(el, { attributes: true, attributeFilter: ["disabled", "style", "class", "data-grabacion", "hidden"], childList: true, characterData: true, subtree: id !== "winner-box" });
  }
  for (const e of ["tinkazo:show", "tinkazo:cuenta", "tinkazo:comprobante", CAMBIO_QUIEN_NO_ESTA, AVISO_SIN_CUENTA, CAMBIO_EL_DE_TODOS]) document.addEventListener(e, op.pedir, en);

  return {
    ventanas: [pagos, vuelve.ventana],
    sellado: cerrada,
    revelado,
    pintar,
    soltar() {
      fuera.abort();
      ojo.disconnect();
      dejarDeOir();
      salieron.soltar();
      pagos.caja.remove();
      vuelve.ventana.caja.remove();
      // Lo que se dijo de Compartir vivía al lado de la tecla (`../draw.ts`).
      tecla.querySelector("#compartir-aviso")?.remove();
      for (const x of [nota, lado, sigue]) x.remove();
      document.body.removeAttribute("data-mundo-despues");
      document.body.removeAttribute("data-mundo-salio");
      document.body.removeAttribute("data-mundo-gano");
    },
  };
}
