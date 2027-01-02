import { mantenerDespierta, soltarDespierta } from "../../ui/despierta";
import "../../premios-vivos/premios-vivos.css";
import "./pantalla.css";
import { nombresDeLosEquipos, paraMostrar } from "../../equipos/etiquetas";
import { nombreDelEvento } from "../../evento-ahora/cual";
import { getLang, t } from "../../i18n";
import { isTurnOrder } from "../../modos/turnos";
import { clave } from "../../personajes/clave";
import { quienEsQuien } from "../../quien-es-quien";
import { premioSvg } from "../../premios-vivos/svg";
import { listHash } from "../../protocol/canonical";
import { bytesToHex } from "../../protocol/quicknet";
import { app } from "../../state";
import { CAMBIO_EL_NOMBRE, nombresActivo } from "../../nombre/bandera";
import { logoDeLaLista, piezaEnGrande } from "../../ui/logo-sorteo";
import { copiarTexto, mandarTexto } from "../../ui/mandar";
import { leerPersonas } from "../../ui/mundo/lista";
import { animar, boton, dibujar, nodo, nombrar, pum } from "../../ui/mundo/piezas";
import { parseNames } from "../../ui/participants";
import { premioActual } from "../../ui/premios";
import { pintarQr } from "../../ui/qr";
import { seAgranda } from "../../ui/qr-tocar";
import { pasarEnCuadritos } from "../../ui/show/cuadritos";
import { mismoSorteo, yaSeTocoSortear } from "../a-tiempo";
import { loQueHayQueDecir } from "../invitar";
import { abrirLaMia, CAMBIO_EL_AVISO, CAMBIO_EL_ENLACE, enlaceDeLaNoche, esLaDeOtraCuenta, invitarALaNoche, pedirElEnlace, sePuedeSeguir, terminarLaNoche, VIVE_MS, yaSeMando } from "../sala";
import { deNoche, fotoDelLugar } from "./fondo";
import { crearGrupo, type Persona } from "./grupo";
import { crearLaLista, enlaceDeLaLista } from "./la-lista";
import { cuantosMas, premiosALaVista } from "./premios";

/**
 * La pantalla grande, antes de empezar (#775): el evento, lo que se sortea, el QR para mirarlo en el celular y la gente, que cae y
 * se acomoda a medida que entra. Con la pantalla del mundo reemplaza a Miralo en tu celular (`../invitar.ts`). Ver la lista en grande
 * (`ui/sala.ts`) abre esta misma, con los nombres en lugar de los premios (`la-lista.ts`): es para que cada quien se encuentre.
 *
 * Es para proyectar: lo que se toca (Mandar al grupo, terminar el en vivo y cerrar) se esconde solo, y vuelve al mover el mouse, al
 * tocar o con el teclado. En un celular queda siempre: ahí nadie proyecta, y es desde donde se manda el enlace.
 *
 * El enlace se pide al abrir y no al tocar Mandar, porque el teléfono solo abre su menú si el toque no tuvo que esperar nada. No
 * dice los nombres de la lista, tampoco adentro del QR, salvo que se la abra para verla: ahí va el de la lista, que se arma acá y no
 * necesita internet, o el de la noche si ya hay una. Ver la lista no abre ninguna: eso lo hace Que lo vean en su celular, que está ahí
 * mismo antes de sellar y cambia el QR, así la sala escanea una sola vez. Un sorteo que no se puede seguir en vivo lo dice.
 * Si sale la espera en grande, la tarjeta o el juego, se va sola, y con eso a la vista no se abre, aunque haya bajado tarde.
 */

/** Dónde queda el nombre del evento: en este navegador y en ningún otro lado. */
const EVENTO = "tinkazo.evento";
const EVENTO_LARGO = 60;
/** Lo que tarda en esconderse lo que se toca, sin mover nada. */
export const ESCONDER_MS = 3_500;
/** Cuánto espera la pregunta de terminar el en vivo. Después vuelve a como estaba: nadie la contesta por error. */
export const PREGUNTA_MS = 10_000;
/** Cuántos premios se ven. Los demás se cuentan. */
const PREMIOS = 6;
/** En una pantalla parada van en un solo renglón: debajo está el QR. */
const PREMIOS_PARADA = 3;

/** Qué noche en vivo es la de ahora, si hay. */
const laNoche = (): string | null => {
  const enlace = enlaceDeLaNoche();
  return enlace === null ? null : new URL(enlace).pathname;
};
/**
 * El nombre del evento, si es de esta noche o de hace un rato: el de otro día no se proyecta delante de otra gente. Sin uno, el que se puso
 * arriba de la herramienta (#854). El que se borró acá no vuelve solo, pase el tiempo que pase: queda dicho cuál era, y uno distinto sí se
 * propone. Con ese evento en pausa no hay ninguno arriba, y se sigue sabiendo.
 */
function leerElEvento(): string {
  const deArriba = nombreDelEvento().slice(0, EVENTO_LARGO);
  try {
    const g = JSON.parse(localStorage.getItem(EVENTO) ?? "null") as { nombre?: unknown; noche?: unknown; t?: unknown; borrado?: unknown } | null, noche = laNoche();
    if (g?.nombre === "" && typeof g.borrado === "string" && (!deArriba || g.borrado === deArriba)) return "";
    if (typeof g?.nombre === "string" && g.nombre && ((noche !== null && g.noche === noche) || (typeof g.t === "number" && Math.abs(Date.now() - g.t) < VIVE_MS))) return g.nombre.slice(0, EVENTO_LARGO);
  } catch {
    // Lo que no se entiende, o lo que guardaba antes sin fecha: no se sabe de cuándo es.
  }
  olvidarElEvento();
  return deArriba;
}
function olvidarElEvento(): void {
  try {
    localStorage.removeItem(EVENTO);
  } catch {
    /* sin almacenamiento, no quedó nada */
  }
}
function guardarElEvento(nombre: string): void {
  try {
    const borrado = nombre.trim() ? "" : nombreDelEvento().slice(0, EVENTO_LARGO);
    if (nombre.trim() || borrado) localStorage.setItem(EVENTO, JSON.stringify({ nombre: nombre.trim(), noche: laNoche(), t: Date.now(), ...(borrado ? { borrado } : {}) }));
    else localStorage.removeItem(EVENTO);
  } catch {
    /* sin almacenamiento, dura lo que la pantalla */
  }
}

/** El lado del QR en píxeles: en una pantalla ancha, cerca de la mitad del alto. En una parada, lo que deja la gente. */
export function ladoDelQrDeLaPantalla(ancho: number, alto: number): number {
  const lado = ancho > alto ? Math.min(alto * (alto < 520 ? 0.52 : 0.46), ancho * 0.34) : Math.min(ancho - 112, alto * 0.31);
  return Math.max(150, Math.floor(lado));
}

/** En una pantalla parada: más ancha que alta va de costado, con el QR al lado (pantalla.css). */
const parada = (): boolean => innerWidth <= innerHeight;
const QR_CHICO = 150, QR_MINIMO = 110;
/** Desde acá cada cuadrito del QR mide tres puntos, que es lo que lee cualquier celular. */
const QR_SE_LEE = 135;
/**
 * En una pantalla parada, el QR va entre lo que se lee arriba, que termina en `desde`, y la gente, que empieza en `hasta`. `textos`:
 * lo que ocupan los suyos. Si no entra se achica, y si queda muy chico el enlace escrito le deja su lugar (`justo`).
 */
export function lugarDelQr(o: { desde: number; hasta: number; lado: number; textos: number; enlace: number }): { arriba: number; lado: number; justo: boolean } {
  const desde = o.desde + 14, hay = o.hasta - 10 - desde, justo = hay - o.textos - o.enlace < QR_CHICO, textos = o.textos + (justo ? 0 : o.enlace);
  const lado = Math.max(QR_MINIMO, Math.min(o.lado, Math.floor(hay - textos)));
  return { arriba: Math.round(desde + Math.max(0, hay - textos - lado) / 2), lado, justo };
}

const valor = (id: string): string => (document.getElementById(id) as HTMLInputElement | null)?.value.trim() ?? "";

/** La gente de ahora: la de la lista cerrada, o la del cuadro. */
function laGente(): Persona[] {
  if (!app.frozen) return leerPersonas().map((p) => ({ nombre: p.nombre, clave: p.clave }));
  return [...quienEsQuien(paraMostrar(app.frozen.names)).todos];
}

let cerrarLaDeAntes: (() => void) | null = null;
const elJuegoALaVista = (): boolean => document.getElementById("stadium")?.style.display === "block";
/** Ya sale lo del sorteo (la espera en grande, la tarjeta, la cortina o el juego): esta pantalla no va, ni encima ni abajo. */
const yaSaleElSorteo = (): boolean => elJuegoALaVista() || document.querySelector(".espera, .game-card, .cortina") !== null;

/** `desde`: a dónde vuelve el foco al cerrar. `lista`: con los nombres a la vista. */
export async function abrirPantalla(desde: HTMLElement | null = null, op: { lista?: boolean } = {}): Promise<void> {
  if (cerrarLaDeAntes || yaSeTocoSortear() || yaSaleElSorteo()) return;
  const igual = mismoSorteo();
  const abrio = desde ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  const fuera = new AbortController(), en = { signal: fuera.signal };
  const laLista = op.lista ? crearLaLista(fuera.signal) : null;
  const capa = nodo("div", "vp");
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-labelledby", "vp-t");

  const fondo = nodo("div", "vp-fondo"), foto = nodo("img");
  fondo.setAttribute("aria-hidden", "true");
  foto.alt = "";
  fondo.append(foto);

  const dice = nodo("div", "vp-dice"), arriba = nodo("div", "vp-evento"), evento = nodo("input"), titulo = nodo("h2"), premios = nodo("ul", "vp-premios");
  titulo.id = "vp-t";
  evento.type = "text";
  evento.maxLength = EVENTO_LARGO;
  evento.autocomplete = "off";
  evento.spellcheck = false;
  evento.setAttribute("enterkeyhint", "done");
  evento.value = leerElEvento();
  arriba.append(evento);
  const nota = nodo("p", "vp-nota");
  dice.append(nota, arriba, titulo, laLista?.el ?? premios);
  capa.toggleAttribute("data-lista", laLista !== null);

  const lado = nodo("div", "vp-qr"), qr = nodo("img", "vp-codigo"), pie = nodo("p", "vp-lema"), escrito = boton("vp-enlace"), estado = nodo("p", "vp-estado");
  qr.hidden = true;
  escrito.hidden = true;
  estado.setAttribute("role", "status");
  // Con `VITE_NOMBRES`, la dirección con nombre y cuántos ya entraron van debajo del QR (`nombre/en-la-noche.ts`).
  const conNombres = nombresActivo() ? nodo("div", "sala-nom vp-nom") : null;
  lado.append(qr, pie, escrito, ...(conNombres ? [conNombres] : []), estado);

  const gente = nodo("div", "vp-gente"), cuantos = nodo("p", "vp-cuantos"), numero = nodo("b"), palabra = nodo("span"), caja = nodo("div", "vp-grupo");
  caja.setAttribute("aria-hidden", "true");
  cuantos.append(numero, " ", palabra);
  gente.append(cuantos, caja);

  const mandos = nodo("div", "vp-mandos"), terminar = boton("vp-boton"), dejarlo = boton("vp-boton"), salir = boton("vp-boton vp-x", "cerrar");
  salir.dataset.cerrar = "";
  terminar.dataset.terminar = "";
  const yaEstaba = enlaceDeLaNoche() !== null;
  dejarlo.dataset.dejarlo = "";
  const mandar = boton("vp-tecla", "compartir");
  mandar.dataset.mandar = "";
  mandar.disabled = true;
  const invitar = boton("vp-tecla", "celular"), copiar = boton("vp-boton", "copiar");
  invitar.dataset.invitar = "";
  copiar.dataset.copiar = "";

  // En una fila, y no cada uno en su lugar medido a ojo: ninguno pisa a otro, diga lo que diga y en el idioma que sea.
  mandos.append(terminar, dejarlo, mandar, invitar, copiar, salir);

  capa.append(fondo, dice, lado, gente, mandos);

  /* ------------------------------------------------------------------ lo que se lee */
  let seguro = false, enviado = "";
  /** El enlace que se muestra, y si es el de la noche o el de la lista. */
  let url: string | null = null, deLaNoche = true;
  /** La dirección con nombre del enlace de la noche: se lee y se manda en lugar del enlace entero. El QR sigue con el enlace. */
  let conNombre: string | null = null;
  const loQueSeManda = (): string | null => (deLaNoche ? (conNombre ?? url) : url);
  /** Este sorteo no se puede seguir en el celular: se dice, y no hay nada que mandar. */
  let acaNo = false;
  /** Con la lista a la vista: se está abriendo el en vivo, o no se pudo. */
  let abriendo = false, noAbrio = false;

  const escribir = (): void => {
    const n = numero.textContent;
    evento.placeholder = t("vvEvento");
    evento.setAttribute("aria-label", t("vvEvento"));
    palabra.textContent = t(n === "1" ? "vvPersona1" : "vvPersonasS");
    qr.alt = t("jvInvitarT");
    pie.textContent = url ? t(deLaNoche ? "vvEscanea" : "salaQr") : "";
    // Con la lista a la vista el en vivo se abre desde acá, mientras no se cierre y si este sorteo se puede seguir en el celular.
    const invita = laLista !== null && !deLaNoche && !app.frozen && sePuedeSeguir();
    // El enlace que ya se mandó es de otra cuenta: abrir otro lo termina, y se pregunta con los mismos dos toques.
    const ajena = !acaNo && esLaDeOtraCuenta();
    invitar.hidden = !invita || seguro;
    invitar.disabled = abriendo;
    invitar.textContent = t(abriendo ? "espQrPreparando" : "jvInvitar");
    if (!enviado) mandar.textContent = t("jvMandar");
    // Una pregunta a la vez.
    mandar.hidden = seguro || acaNo || (ajena && !url);
    // Una sola acción principal.
    mandar.classList.toggle("vp-tecla", !invita);
    mandar.classList.toggle("vp-boton", invita);
    // El enlace entero escrito le deja su lugar al nombre: copiar queda a la vista.
    copiar.hidden = (laLista === null && !conNombres?.childElementCount) || !url || seguro;
    copiar.textContent = t("salaCopiarEnlace");
    // Quien mira la lista, o la cerró y todavía no sorteó, está en el medio: terminar va antes o después.
    terminar.hidden = !seguro && (laLista !== null || (!ajena && (!yaEstaba || (app.frozen !== null && app.drawn === null))));
    nombrar(salir, t("vvCerrarPantalla"));
    terminar.textContent = t(ajena ? (seguro ? "jvDeOtraSi" : "jvDeOtraAbrir") : seguro ? "jvTerminarSi" : "jvTerminar");
    // Con el de otra cuenta en pausa, abrir uno nuevo es lo que se hace acá: es la tecla, y no se esconde.
    const tecla = ajena && !seguro;
    terminar.classList.toggle("vp-tecla", tecla);
    terminar.classList.toggle("vp-boton", !tecla);
    dejarlo.textContent = t("vvNoTerminar");
    dejarlo.hidden = !seguro;
    capa.toggleAttribute("data-seguro", seguro);
    escrito.setAttribute("aria-label", t("salaCopiarEnlace"));
    // Lo que hay que saber: que los celulares van atrasados o que hay que mandarlo otra vez. Si no, que esta página queda abierta.
    const que = loQueHayQueDecir(), aviso = invita && noAbrio ? "jvFallo" : acaNo && que === "jvDeOtra" ? null : que;
    if (seguro || aviso) nota.textContent = t(seguro ? (ajena ? "jvDeOtraB" : "jvTerminarB") : (aviso as string));
    else nota.replaceChildren(t("jvPrendido"), " ", nodo("span", "", t(conNombre && deLaNoche ? "jvVenConNombre" : "jvVenLaLista")));
    nota.hidden = !seguro && !(deLaNoche ? url || aviso : aviso === "jvFallo");
    nota.toggleAttribute("data-aviso", aviso !== null || seguro);
  };

  let queHay = "";
  const pintar = (): void => {
    const f = app.frozen, renglones = f ? f.names : parseNames(), premio = f ? f.prize : premioActual();
    const w = Math.max(1, Math.min(f?.numWinners ?? (Math.floor(Number(valor("nw"))) || 1), Math.max(1, renglones.length)));
    const turnos = isTurnOrder(renglones.length, w, premio), lista = turnos || app.drawn ? [] : premiosALaVista(premio, w, getLang()), entran = parada() ? PREMIOS_PARADA : PREMIOS, mas = cuantosMas(lista, entran, premio);
    // Con el sorteo ya hecho (se abre también desde el resultado) no se anuncia: solo se invita a mirarlo.
    titulo.textContent = laLista ? laLista.titulo() : t(app.drawn ? "jvInvitarT" : turnos ? "cortinaSeOrden" : lista.length ? "vvHoySeSortea" : "jvInvitarT");
    const ahora = JSON.stringify([lista, getLang(), entran, mas]);
    if (ahora !== queHay) {
      queHay = ahora;
      premios.replaceChildren(
        ...lista.slice(0, entran).map((p, i) => {
          const li = nodo("li"), cosa = nodo("span", "vp-cosa");
          cosa.style.setProperty("--pv-pausa", `${-i * 0.9}s`);
          dibujar(cosa, premioSvg(p.dibujo));
          li.append(cosa);
          if (p.cuantos > 1) li.append(nodo("em", "", `x${p.cuantos}`));
          li.append(nodo("span", "vp-premio-n", p.nombre));
          return li;
        }),
        ...(mas ? [nodo("li", "vp-mas", t("vvMasPremios").replace("{n}", String(mas)))] : []),
      );
      premios.dataset.n = String(Math.min(lista.length, entran));
    }
    const src = fotoDelLugar(app.game, deNoche());
    if (!foto.src.endsWith(src)) foto.src = src;
    capa.toggleAttribute("data-noche", deNoche());
    const todas = laGente(), n = String(todas.length);
    if (numero.textContent !== n) {
      if (numero.textContent) pum(numero);
      numero.textContent = n;
    }
    if (laLista) laLista.poner();
    else grupo.poner(todas);
    escribir();
  };
  const grupo = crearGrupo(caja, { noche: deNoche });

  /* ------------------------------------------------------------------ el enlace */
  let altoDeLaGente = 0;
  /**
   * El lado del QR, con su lugar hecho. En una pantalla parada con lo del nombre debajo, si no alcanza se hace lugar de a un paso
   * (`data-apretada`, pantalla.css): primero los textos, después el premio y al final la gente. Alcanza cuando el QR se lee y, sin una
   * dirección puesta, cuando nada se encima: ahí debajo del QR hay solo un botón, y por eso no se achica a nadie. Los muñecos se van solo si
   * algo les caería encima. Las marcas se sacan y se ponen en la misma pasada: al girar, o sin el nombre, vuelve todo.
   */
  const acomodarElQr = (): number => {
    capa.removeAttribute("data-apretada");
    for (const de of ["gente", "premio"]) capa.style.removeProperty(`--vp-sobra-${de}`);
    capa.style.setProperty("--vp-nota-alto", `${nota.offsetHeight}px`);
    const alcanza = conNombres?.querySelector('[data-paso="puesto"]') ? QR_SE_LEE : QR_MINIMO + 1;
    let mide = medirElQr(), pasos = 0;
    while (!laLista && parada() && conNombres?.offsetHeight && pasos < 5 && mide < (pasos < 4 ? alcanza : QR_MINIMO + 1)) {
      capa.dataset.apretada = [1, 2, 3, 4, 5].slice(0, ++pasos).join(" ");
      mide = medirElQr();
    }
    // Un paso suele hacer más lugar del que faltaba: lo que sobra vuelve a la gente y, si queda, al premio.
    if (pasos > 2) for (const de of ["gente", "premio"]) {
      capa.style.setProperty(`--vp-sobra-${de}`, `${Math.max(0, mide - alcanza - 1)}px`);
      mide = medirElQr();
    }
    // La gente se acomoda al lugar que le quedó. Sin lugar, quien llega no se dibuja: se dibuja al volver a tenerlo.
    const alto = caja.clientHeight;
    if (alto !== altoDeLaGente) grupo.medir();
    altoDeLaGente = alto;
    return mide;
  };
  /** El lado del QR y, en una pantalla parada, dónde va: lo de arriba crece con el nombre del evento, el logo y los premios. */
  const medirElQr = (): number => {
    const mide = ladoDelQrDeLaPantalla(innerWidth, innerHeight);
    lado.style.removeProperty("--vp-qr-arriba");
    lado.removeAttribute("data-justo");
    const conLugar = !!conNombres?.offsetHeight;
    if ((!parada() && !conLugar) || ((laLista || !dice.offsetHeight) && parada())) return mide;
    const entre = innerHeight * 0.02, alto = (e: Element): number => ((e as HTMLElement).offsetHeight ? (e as HTMLElement).offsetHeight + entre : 0);
    const textos = [...lado.children].reduce((s, e) => s + (e === qr || e === escrito ? 0 : alto(e)), 0);
    // Acostada, el nombre y el número van debajo del QR: el QR les deja el lugar, y nada queda encima de la gente. En la lista no hay
    // gente debajo, y el lugar llega hasta el borde de la pantalla.
    const hasta = gente.offsetHeight ? gente.offsetTop + entre : innerHeight - entre;
    if (!parada()) return Math.max(180, Math.min(mide, Math.floor(hasta - lado.offsetTop - textos)));
    const r = lugarDelQr({ desde: dice.offsetTop + dice.offsetHeight, hasta: gente.offsetTop, lado: mide, textos, enlace: alto(escrito) });
    lado.style.setProperty("--vp-qr-arriba", `${r.arriba}px`);
    lado.toggleAttribute("data-justo", r.justo);
    return r.lado;
  };
  const ponerElQr = async (): Promise<void> => {
    if (!capa.isConnected) return;
    if (!url) return void acomodarElQr();
    // Entero, así también sirve escrito: la parte de después del numeral es la llave de la noche. El de la lista no se lee.
    escrito.hidden = !deLaNoche || !!conNombres?.childElementCount;
    const [antes = "", llave = ""] = url.replace(/^https?:\/\//, "").split("#");
    escrito.replaceChildren(nodo("span", "", antes), nodo("span", "", `#${llave}`));
    escribir();
    const mide = acomodarElQr();
    // Una lista muy larga no entra en un QR: Mandar al grupo se queda, que es la otra forma de llegar.
    qr.hidden = !(await pintarQr(qr, url, laLista ? Math.max(150, Math.min(mide, Math.floor(innerWidth * 0.24))) : mide));
    seAgranda(qr, deLaNoche ? "seguir" : "lista");
    lado.toggleAttribute("data-sin-qr", qr.hidden);
    mandar.disabled = false;
  };
  /** El de la noche o, si no está, el de la lista. */
  let vez = 0;
  const poner = async (noche: string | null): Promise<void> => {
    const esta = ++vez, cual = noche ?? (await enlaceDeLaLista().catch(() => null));
    // Mientras se armaba llegó otro: vale el último.
    if (!cual || esta !== vez || !capa.isConnected) return;
    url = cual;
    deLaNoche = noche !== null;
    await ponerElQr();
    if (deLaNoche) void ponerElNombre();
  };
  /** El nombre y cuántos entraron bajan aparte, con el enlace de la noche ya a la vista. Si no bajan, queda el enlace. */
  const ponerElNombre = async (): Promise<void> => {
    if (!conNombres) return;
    const m = await import("../../nombre/en-la-noche").catch(() => null);
    if (!m || !capa.isConnected) return;
    m.ponerEnLaLista(conNombres, () => capa.isConnected, (dir) => {
      conNombre = dir;
      escribir();
      void ponerElQr();
    });
  };
  const preparar = async (pedir = pedirElEnlace): Promise<void> => {
    estado.textContent = t("espQrPreparando");
    if (laLista) {
      // Quien mira la lista no pidió un en vivo, y acá no nace ninguno. Si ya hay, también en otra pestaña, el QR es ese, salvo que
      // este sorteo no se siga en vivo: ahí el celular no lo mostraría.
      await poner(sePuedeSeguir() ? invitarALaNoche() : null);
      estado.textContent = "";
      return;
    }
    const noche = await pedir();
    if (!capa.isConnected) return;
    estado.textContent = "";
    if (noche) await poner(noche);
    if (noche || !capa.isConnected) return;
    // Un Amigo secreto, una campaña u otra red: no es la conexión, y probar de nuevo no lo arregla.
    acaNo = !sePuedeSeguir();
    if (!acaNo && esLaDeOtraCuenta()) {
      // Lo dice la nota, y el botón de abrir otro ya está a la vista.
      escribir();
      return void acomodarElQr();
    }
    estado.textContent = t(acaNo ? "jvAcaNo" : "jvFallo");
    escribir();
    acomodarElQr();
    if (acaNo) return;
    const otra = boton("vp-boton", "otra");
    otra.textContent = t("espProbar");
    otra.addEventListener("click", () => {
      otra.remove();
      void preparar();
    });
    estado.after(otra);
    acomodarElQr();
  };

  const aMano = (enlace: string): void => {
    let campo = capa.querySelector<HTMLInputElement>(".vp-a-mano");
    if (!campo) {
      campo = nodo("input", "vp-a-mano");
      campo.readOnly = true;
      campo.setAttribute("aria-label", t("salaCopiarEnlace"));
      (laLista ? dice : lado).append(campo);
    }
    campo.value = enlace;
    campo.focus();
    campo.select();
    if (parada()) void ponerElQr();
  };
  let relojDelDicho = 0;
  /** El botón dice lo que pasó un momento, y vuelve a decir lo suyo. */
  const dicho = (clave: string): void => {
    enviado = clave;
    mandar.textContent = t(clave);
    clearTimeout(relojDelDicho);
    relojDelDicho = window.setTimeout(() => {
      enviado = "";
      escribir();
    }, 2_600);
  };
  mandar.addEventListener("click", () => {
    const enlace = loQueSeManda();
    if (!enlace) return;
    yaSeMando();
    void mandarTexto(t(deLaNoche ? "jvMandarMsg" : "salaMandarMsg").replace("{enlace}", () => enlace)).then((r) => {
      if (r === null) aMano(enlace);
      else if (r === "native" || r === "whatsapp" || r === "copy") dicho(r === "copy" ? "salaCopiado" : "salaEnviado");
    });
  }, en);
  const copiarlo = (): void => {
    const enlace = loQueSeManda();
    if (!enlace) return;
    if (deLaNoche) yaSeMando();
    void copiarTexto(enlace).then((bien) => (bien ? dicho("salaCopiado") : aMano(enlace)));
  };
  escrito.addEventListener("click", copiarlo, en);
  copiar.addEventListener("click", copiarlo, en);
  /** El en vivo, abierto desde la lista a la vista. */
  const abrirElEnVivo = (pedir = pedirElEnlace): void => {
    abriendo = true;
    noAbrio = false;
    escribir();
    void pedir().catch(() => null).then(async (noche) => {
      abriendo = false;
      // La de otra cuenta, que abrió otra pestaña: también se pregunta.
      const ajena = noche === null && sePuedeSeguir() && esLaDeOtraCuenta();
      noAbrio = noche === null && !ajena;
      if (ajena && capa.isConnected) preguntar(true);
      if (noche) await poner(noche);
      if (!capa.isConnected) return;
      escribir();
      // El botón que se tocó ya no está: el teclado sigue en lo que toca ahora.
      if (noche) mandar.focus({ preventScroll: true });
    });
  };
  let relojDeLaPregunta = 0;
  /** Antes del segundo toque se dice qué pasa, y se puede decir que no. Sin respuesta, la pregunta se va sola. */
  const preguntar = (si: boolean): void => {
    const conElFoco = document.activeElement === dejarlo;
    clearTimeout(relojDeLaPregunta);
    seguro = si;
    if (si) relojDeLaPregunta = window.setTimeout(() => preguntar(false), PREGUNTA_MS);
    escribir();
    if (!si && conElFoco) (terminar.hidden ? invitar : terminar).focus({ preventScroll: true });
  };
  invitar.addEventListener("click", () => {
    if (!esLaDeOtraCuenta()) return abrirElEnVivo();
    preguntar(true);
    // El botón que se tocó ya no está.
    dejarlo.focus({ preventScroll: true });
  }, en);
  terminar.addEventListener("click", () => {
    if (!seguro) return preguntar(true);
    if (esLaDeOtraCuenta()) {
      preguntar(false);
      return laLista ? abrirElEnVivo(abrirLaMia) : void preparar(abrirLaMia);
    }
    void terminarLaNoche();
    // El evento terminó: el nombre escrito acá no aparece en el que sigue. Si se había borrado el de arriba de la herramienta, sigue borrado.
    if (evento.value.trim()) olvidarElEvento();
    cerrar();
  }, en);
  dejarlo.addEventListener("click", () => preguntar(false), en);

  /** Mientras se elige el nombre hay una sola cosa para hacer (`pantalla.css`). */
  const eligiendoNombre = (): boolean => !!conNombres?.querySelector('[data-paso="elige"]');

  /* ------------------------------------------------------------------ esconder lo que se toca */
  let relojQuieta = 0;
  const despertar = (): void => {
    capa.removeAttribute("data-quieta");
    clearTimeout(relojQuieta);
    relojQuieta = window.setTimeout(() => {
      // Con el teclado en algo que no es cerrar, o a medio terminar, no se va nada de abajo de los dedos. Cualquier tecla lo trae.
      if (seguro || eligiendoNombre() || (terminar.classList.contains("vp-tecla") && !terminar.hidden) || document.activeElement === evento || capa.querySelector(":focus-visible:not([data-cerrar])")) return despertar();
      capa.setAttribute("data-quieta", "");
    }, ESCONDER_MS);
  };
  for (const e of ["pointermove", "pointerdown", "focusin"]) capa.addEventListener(e, despertar, en);

  /* ------------------------------------------------------------------ cerrar */
  let abierta = false;
  const cerrar = (): void => {
    if (!cerrarLaDeAntes) return;
    cerrarLaDeAntes = null;
    soltarDespierta("pantalla-mundo");
    clearTimeout(relojQuieta);
    clearTimeout(relojDelDicho);
    clearTimeout(relojDeLaPregunta);
    fuera.abort();
    dejarDeMirar.forEach((f) => f());
    capa.remove();
    // A quien la abrió, si se ve. En un celular fue un cuadro de Detalles, que ya se cerró: vuelve a su botón.
    [abrio, ...["mundo-pantalla", "mundo-cuantas", "mundo-abrir-detalles"].map((id) => document.getElementById(id))].find((b) => b?.isConnected && b.getClientRects().length > 0)?.focus({ preventScroll: true });
  };
  cerrarLaDeAntes = cerrar;
  salir.addEventListener("click", cerrar, en);
  addEventListener("keydown", (e) => {
    // Todavía está entrando, detrás de los cuadritos: esa tecla no es para ella.
    if (!abierta) return;
    // Alguien sacó la pantalla sin cerrarla: sus teclas no son de nadie.
    if (!capa.isConnected) return cerrar();
    despertar();
    if (e.key === "Escape") {
      e.stopImmediatePropagation();
      return cerrar();
    }
    if (e.key === "Enter" && e.target === evento) evento.blur();
    if (e.key !== "Tab") return;
    // El foco recorre solo lo de esta pantalla: detrás está la herramienta.
    const dentro = eligiendoNombre() ? (conNombres as HTMLElement) : capa;
    const paradas = [...dentro.querySelectorAll<HTMLElement>('input, button, a[href], [tabindex="0"]')].filter((b) => !b.hidden && !(b as HTMLButtonElement).disabled), i = paradas.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    e.stopImmediatePropagation();
    paradas[(i + (e.shiftKey ? -1 : 1) + paradas.length) % paradas.length]?.focus();
  }, { ...en, capture: true });
  evento.addEventListener("input", () => {
    guardarElEvento(evento.value);
    arriba.toggleAttribute("data-vacio", evento.value.trim() === "");
  }, en);
  arriba.toggleAttribute("data-vacio", evento.value.trim() === "");

  /* ------------------------------------------------------------------ lo que cambia mientras está abierta */
  const dejarDeMirar: Array<() => void> = [];
  const seguir = (el: Node | null, que: MutationObserverInit, hacer: () => void): void => {
    if (!el) return;
    const mo = new MutationObserver(hacer);
    mo.observe(el, que);
    dejarDeMirar.push(() => mo.disconnect());
  };
  let pedida = false;
  const pedir = (): void => {
    if (pedida) return;
    pedida = true;
    queueMicrotask(() => {
      pedida = false;
      if (!capa.isConnected) return;
      pintar();
      // El enlace de la lista lleva los nombres adentro: si cambian, cambia.
      if (url && !deLaNoche) void poner(null);
      // Era un Amigo secreto y ya no: ahora sí se puede.
      if (acaNo && sePuedeSeguir()) {
        acaNo = false;
        void preparar();
      }
    });
  };
  seguir(document.getElementById("names"), { childList: true }, pedir);
  seguir(document.documentElement, { attributeFilter: ["data-theme"] }, pedir);
  // El premio de cada lugar tiene su campo: cambiar cualquiera cambia lo que se sortea.
  for (const e of ["input", "change", "tinkazo:premio"]) for (const id of ["prize", "prize-lugares"]) document.getElementById(id)?.addEventListener(e, pedir, en);
  document.getElementById("nw")?.addEventListener("change", pedir, en);
  for (const e of ["tinkazo:juego", "tinkazo:sellado"]) document.addEventListener(e, pedir, en);
  document.addEventListener(CAMBIO_EL_AVISO, escribir, en);
  document.addEventListener(CAMBIO_EL_ENLACE, () => {
    const noche = enlaceDeLaNoche();
    if (noche) void poner(noche);
  }, en);
  // Sale el juego: esta pantalla nunca queda encima.
  document.addEventListener("tinkazo:show", cerrar, en);
  seguir(document.getElementById("stadium"), { attributes: true, attributeFilter: ["style"] }, () => void (elJuegoALaVista() && cerrar()));
  seguir(document.body, { childList: true }, () => void (yaSaleElSorteo() && cerrar()));
  // El nombre del evento, el logo o los premios le cambian el lugar al QR.
  if (typeof ResizeObserver === "function") {
    const mira = new ResizeObserver(() => void (parada() && ponerElQr()));
    mira.observe(dice);
    dejarDeMirar.push(() => mira.disconnect());
    if (conNombres) {
      const delNombre = new ResizeObserver(() => void ponerElQr());
      delNombre.observe(conNombres);
      dejarDeMirar.push(() => delNombre.disconnect());
    }
  }
  document.addEventListener(CAMBIO_EL_NOMBRE, escribir, en);
  addEventListener("resize", () => {
    // Al girar el teléfono entran más premios, o menos.
    pintar();
    if (laLista) laLista.medir();
    else grupo.medir();
    void ponerElQr();
  }, en);

  const abrir = (): void => {
    // Mientras entraba se tocó Sellar, también si ya terminó, o salió el juego: esta pantalla ya no va.
    if (fuera.signal.aborted) return;
    if (!igual() || yaSaleElSorteo()) return cerrar();
    document.body.append(capa);
    mantenerDespierta("pantalla-mundo");
    abierta = true;
    const hash = app.frozen?.listHash ?? bytesToHex(listHash(parseNames())), logo = piezaEnGrande("lista", () => undefined, { logo: logoDeLaLista(hash) });
    if (logo) arriba.prepend(logo);
    pintar();
    salir.focus({ preventScroll: true });
    despertar();
    void animar(titulo, [{ opacity: 0, transform: "translateY(26px)" }, { opacity: 1, transform: "none" }], 420, { delay: 180 });
    [...premios.children].forEach((x, i) => void animar(x, [{ opacity: 0, transform: "translateY(40px) scale(.6)" }, { opacity: 1, transform: "none" }], 420, { delay: 300 + i * 80 }));
    void animar(lado, [{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], 420, { delay: 240 });
  };
  // Entra con la pantalla tapada, tarde lo que tarde, o ya no va porque salió el juego.
  await new Promise<void>((listo) => {
    fuera.signal.addEventListener("abort", () => listo());
    void pasarEnCuadritos(() => {
      try {
        abrir();
      } finally {
        listo();
      }
    });
  });
  if (!abierta || fuera.signal.aborted) return;
  await preparar();
}
