import { $, esc } from "../dom";
import { SAMPLE, app } from "../state";
import { dibujoDeLaHoja, caraHtml, vestirCaras } from "./cara-de-persona";
import { anchoringAvailable, topeDeGanadores } from "../stellar/config";
import { enEnsayo, enPractica, enStand, sinGrabar } from "../ensayo-modo";
import { canonicalList } from "../protocol/canonical";
import { MAX_WINNERS } from "../protocol/select";
import { type Dict, T, getLang, onLangChange, t } from "../i18n";
import { proponerEvento } from "../evento-ahora/luma";
import { esListaPreparada, textoDelArchivo } from "./archivo-de-lista";
import { type Table, dropListHeader, esEncabezado, parseTable, quitarNumeracion, textoDeParticipaciones } from "./csv";
import { conCeros, conTextoTrasLaComa, conVariasComas, moverCursor, muyCortos, nombresIguales, nombresSinJuntar, repetidosDeLaLista } from "./cuidado-lista";
import { amigoRepetidoEnElCuadro } from "./turnos";
import { comasPorJuntar } from "../comas";
import { PREGUNTAR_POR_LAS_COMAS, dejarLasComas, faltaResponderLasComas, preguntaDeComas, sinLosDejados, variasPorResponder } from "./pregunta-comas";
import { type ImportResult, type PorElegir, abrirVentana, esperaLaVentana, olvidarLaDeAntes, quedoOtraAfuera } from "./importer-estado";
import { quitarLoQueNoFrena } from "./aviso-no-cargo";
import { stripInvisibles, stripInvisiblesByLine } from "../invisibles";
import { filtroDeBusqueda, parecidos } from "../buscar";
import { ponerPremio, premiosDeLaReserva, reponerLugares, sincronizarPremios } from "./premios";
import { premioDelResumen } from "./premios-escritos";
import { mirarPremioPronto } from "./premio-publico";
import { isTurnOrder } from "../modos/turnos";
import { isSecretSanta } from "../modos/amigo";
import { modesVisible, modoVigente, recordarModo } from "../modos/bandera";
import { TOPE_POR_PERSONA, ajustarAlTope, contar, cuentaParaMostrar as cuentaParaMostrarSinSellar, nombreDePersona, personasDelCuadro, ponerParticipaciones, repartir, seCuentaPorPersona, terminaEnNumero } from "../participaciones";
import { CAMPANA_FIJA, bloquearGanadores, fijoPorCampana, ganadoresPedidos, lineasDeLaLista, ponerGanadores } from "./ganadores";
import { comoEntra, enRenglones, leerLista, paraElegir, puedenSerVarias, rotuloSacado, separarPersonas, sinDibujos, unRenglonDeVarias } from "./lista-pegada";
import { textosDeListaPegada } from "./lista-pegada-textos";
import { AVISO_ALCANZAN, anotarLaCuenta, claveDeLoQueFalta, diceLoQueFalta, textoDeLaTecla } from "./boton-de-sellar";
import { laCuentaEstaTapada } from "./cuenta-tapada";
import { amigoRepetido, bloquearTurnos, modoAmigoActivo, modoTurnosActivo, ordenNoCabe, ponerModoAmigo, ponerModoTurnos, seguirLaLista } from "./turnos";
import { contarUnaVez } from "../contar";
import { cuadroEsDeEquipos, etiquetaDe } from "../equipos/etiquetas";
import { alTocarColumnas, pintarColumnas } from "./columnas";
import { tamanoDe } from "../../workers/enlaces/src/conteo";
import { avisarError } from "../errores/aviso";
import { cargaQueSuma, cifrasSueltas, claveDelRenglon, clavesDeLaLista, nuevosPara, quitarCifras, quitarDeLaLista, sumarALaLista } from "./momentos/sumar-lista";
import { enfocarLaTecla, pegarSigueConUno } from "./momentos/foco";
import { conLaBandera, laMesaManda } from "./momentos/en-la-mesa";
import { anotarRecorte, ganabanAntes } from "./momentos/recorte";
import { juegoParaGuardar, reponerJuego } from "./juego-del-borrador";
import { anunciarQueSalieron, ganaronYEstan, pintarYaGanaron, sinQuienesGanaron } from "./ya-ganaron";
import { apartarLaDeCambiar, listaNuevaALaVista, mostrarListaNueva, quedaAlguienDeCambiar, quedoDeOtroSorteo, reemplazaLaLista, sigueComoLoDejoCambiar, sinSoltarElCambio, soltarElCambio } from "./lista-nueva";
import { callarElCambio, soltarLaNota } from "./tras-cambiar";
import { hayNocheGuardada } from "../juntos/carga";
import { darPorVista, mirarLaLinea, seVioLaLinea } from "./ya-ganaron-vista";

/** Lista canónica a partir del textarea (protocolo §1). */
export function parseNames(): string[] {
  return canonicalList($<HTMLTextAreaElement>("ta").value);
}

/** La lista se está sellando: lo que se sella ya se tomó del cuadro (ver `cerrarLista`). */
let cerrada = false;

/** La lista no se puede tocar: se está sellando o ya está sellada. */
const listaCerrada = (): boolean => cerrada || !!app.frozen;

/** Lo mismo, para quien la cambia desde afuera: el panel de equipos mira esto antes de tocar los nombres que se muestran. */
export const listaBloqueada = (): boolean => listaCerrada();

/**
 * "20 nombres", junto a La lista. Con varias participaciones por persona, dice las dos cuentas; en un
 * orden de turnos repartido, personas y turnos, como el resumen y la barra.
 */
const cuentaDeLista = (n: number, k = n): string =>
  k === n
    ? n === 1
      ? t("listaCuentaUna")
      : t("listaCuenta").replace("{n}", String(n))
    : modoTurnosActivo()
      ? T[getLang()].listaCuentaTurnos(n, k)
      : T[getLang()].listaCuentaPart(n, k);

/**
 * Escribe la cuenta de junto a La lista con el número en negrita: en 18 nombres el 18 se lee de un vistazo. Solo el primer
 * grupo de cifras. El texto no cambia: lo leen las pruebas y la lista en grande.
 */
function pintarCuenta(el: HTMLElement, texto: string): void {
  const cifras = /\d+/.exec(texto);
  if (!cifras) {
    el.textContent = texto;
    return;
  }
  const numero = document.createElement("b");
  numero.className = "cuenta-num";
  numero.textContent = cifras[0];
  el.replaceChildren(texto.slice(0, cifras.index), numero, texto.slice(cifras.index + cifras[0].length));
}

/**
 * Cierra la lista a los cambios, o la vuelve a abrir.
 *
 * El sello fija lo que dice el cuadro al apretar "Sellar". Hasta el 21 de
 * octubre de 2026, con la lista ya sellada, "Cargar ejemplo", "Editar
 * selección" y los botones de origen seguían andando: un toque cambiaba el
 * cuadro y los nombres de abajo, y la pantalla decía "Lista sellada ✓" con otra
 * lista, en la que a veces no estaba quien ganó (buscador de detalles, D01). Y
 * mientras se sellaba con cuenta, unos doce segundos, el cuadro, el premio y
 * "Cuántos ganan" seguían editables, cuando lo que se sella ya estaba tomado.
 *
 * Lo llama `freeze.ts`: al empezar a sellar con cuenta, al sellar, si el sello
 * falla y al soltar el sello para otro sorteo.
 */
export function cerrarLista(si: boolean): void {
  cerrada = si;
  if (si) quitarLoQueNoFrena();
  $<HTMLTextAreaElement>("ta").disabled = si;
  $<HTMLInputElement>("prize").disabled = si;
  bloquearGanadores(si);
  bloquearTurnos(si);
  // Más formas también: mientras se guarda el sello no abre nada que cambie la lista.
  for (const id of ["csv", "csv-luma", "btn-pegar", "btn-mas-formas"]) $<HTMLInputElement>(id).disabled = si;
  $<HTMLButtonElement>("btn-recuperar").disabled = si;
  // Devolver a la lista, Empezar con otra lista y Recuperar la anterior (issue 624) tampoco cambian nada mientras se sella.
  for (const id of ["btn-devolver", "btn-otra-lista", "btn-recuperar-anterior"]) {
    const boton = document.getElementById(id);
    if (boton instanceof HTMLButtonElement) boton.disabled = si;
  }
  $<HTMLButtonElement>("btn-varias").disabled = si;
  // Los orígenes se ven apagados: ya no cargan nada (styles.css).
  $("sec-participants").classList.toggle("lista-cerrada", si);
  // Los botones de premios escriben en el cuadro: se apagan con él.
  sincronizarPremios();
  renderNames();
}

/**
 * Lo que dice la cuenta de la lista antes de sellar. Con los modos a la vista, por persona, como siempre (una marca
 * que todavía no cierra se renumera al sellar). Sin ellos, por persona solo si la lista es un reparto entero
 * (`seCuentaPorPersona` sin modos): la cabecera del selector y el resultado después de sellar leen así una lista
 * hecha toda de marcas que cierran («Mesa 1 (1/3)» a «Mesa 2 (2/2)»), y antes decía «5 personas» y después
 * «2 personas, 5 participaciones». Para habilitar «Sellar» se sigue contando como siempre.
 */
const cuentaParaMostrar = (names: readonly string[]): { personas: number; participaciones: number } =>
  cuentaParaMostrarSinSellar(names, modesVisible());

export function renderNames(): void {
  const names = parseNames();
  // Para sellar hacen falta dos personas distintas: una lista repartida puede tener muchas líneas de una sola.
  // Sin la bandera de los modos ni `?modo=`, la lista es la de siempre: cada línea, una persona.
  const personas = contar(names, modesVisible()).personas;
  $("names").innerHTML = names
    .map((n) => `<i>${caraHtml(etiquetaDe(n), 44, ' loading="lazy" /')}${esc(etiquetaDe(n))}</i>`)
    .join("");
  vestirCaras($("names"), () => names.map(etiquetaDe));
  // En el modo «Orden de turnos» la cantidad sigue a la lista, y si la lista pasa de lo que admite la red no se sella.
  seguirLaLista(names.length);
  // En el stand, Cuántos salen tiene de tope la lista de la ronda (`ganadores.ts`).
  lineasDeLaLista(names.length);
  // En un Amigo secreto, alguien dos veces en la lista se podría regalar a sí mismo: no se sella (`amigoRepetido`).
  $<HTMLButtonElement>("btn-freeze").disabled = personas < 2 || listaCerrada() || ordenNoCabe(names.length) || !!amigoRepetido(names);
  const equipos = cuadroEsDeEquipos();
  anotarLaCuenta(names.length, equipos ? "equipos" : modoAmigoActivo() ? "amigos" : modoTurnosActivo() ? "turnos" : cuentaParaMostrar(names).personas === names.length ? "nombres" : "participaciones");
  // Un botón apagado sin explicación es lo que más frena a quien recién llega: el propio botón dice qué falta.
  const boton = $("btn-freeze");
  if (personas < 2 && !listaCerrada()) {
    // Tres participaciones de Ana son tres renglones y una persona: ahí falta otra persona, no un nombre.
    const falta = claveDeLoQueFalta(names.length);
    boton.dataset.i = falta;
    const texto = t(falta);
    if (boton.textContent !== texto) boton.textContent = texto;
  } else if (diceLoQueFalta(boton)) {
    boton.dataset.i = "freeze";
    boton.textContent = textoDeLaTecla("freeze");
    document.dispatchEvent(new CustomEvent(AVISO_ALCANZAN));
  } else if (boton.dataset.i === "freeze" || boton.dataset.i === "sigEntrarSellar") {
    // La tecla dice cuántos: sigue a la lista. Con otra cosa escrita (un paso del sello, la acción de la red) no se toca.
    // Con el ingreso propio, tampoco cuando dice lo que hará su toque (Preparar esta compu, Sumar sorteos): la escribe `tecla.ts` (#656).
    if (!((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && boton.dataset.momento)) boton.textContent = textoDeLaTecla(boton.dataset.i);
  }
  // Las bases de antes de sellar: con lista y sin sellar. Después las reemplazan las de siempre.
  $("rules-pre-row").style.display = personas >= 2 && !listaCerrada() ? "" : "none";
  const vacia = names.length === 0 && !listaCerrada();
  // Con la lista cerrada, nada la reemplaza: ni el ejemplo ni la selección del archivo.
  // Y "Cargar ejemplo" es para quien llega sin lista: con nombres en el cuadro,
  // un toque pisaba la lista (la de Luma ya filtrada, también) y Ctrl+Z no la
  // devolvía, porque el cambio no es del teclado (buscador de detalles, D08).
  // Se esconde y no se quita: los auditores lo aprietan con el cuadro vacío.
  // En una red con contrato no se ve nunca: con una cuenta abierta, sellar el
  // ejemplo grababa en la cadena un sorteo de nombres inventados, con comisión.
  // En su lugar está el ensayo, que no graba nada (`#btn-ensayo`, ensayo.ts).
  $("btn-sample").style.display = anchoringAvailable || !vacia ? "none" : "";
  const ensayo = document.getElementById("btn-ensayo");
  if (ensayo) ensayo.style.display = anchoringAvailable && vacia && !enPractica() ? "" : "none";
  // Con la lista vacía, lo único de color es "Pegar lista": es lo que toca. Con
  // la lista ya cargada vuelve a ser un origen más y lo de color es "Sellar",
  // que mientras falten nombres queda apagado y sin color (diseño del onboarding).
  $("btn-pegar").classList.toggle("primary", vacia && !enEnsayo());
  // En la mesa por momentos (#626) Pegar lista sigue siendo la principal con un solo nombre: la mesa todavía no está.
  if (pegarSigueConUno(personas, listaCerrada() || enEnsayo())) $("btn-pegar").classList.add("primary");
  const sellar = $("btn-freeze");
  const alcanza = personas >= 2 || listaCerrada();
  sellar.classList.toggle("primary", alcanza);
  sellar.classList.toggle("ghost", !alcanza);
  // Verla en grande, junto a La lista: sin nombres no hay nada que mostrar.
  $("btn-sala").hidden = names.length === 0;
  pintarInvitar(names.length);
  // Otro nombre, debajo del cuadro: desde el primer nombre y mientras el cuadro se pueda escribir. Con la lista cerrada,
  // en el ensayo (el cuadro es de solo lectura) o con una lista de equipos (cada renglón es una cuenta), no hay nombre que sumar.
  const otro = document.getElementById("btn-otro-nombre");
  if (otro) {
    const cuadro = $<HTMLTextAreaElement>("ta");
    otro.hidden = names.length === 0 || cuadro.disabled || cuadro.readOnly || listaCerrada() || cuadroEsDeEquipos();
  }
  // "20 personas", en grande junto al cuadro: que pegó se ve de un vistazo.
  const cuenta = document.getElementById("lista-cuenta");
  if (cuenta) {
    pintarCuenta(cuenta, names.length ? cuentaDeLista(cuentaParaMostrar(names).personas, names.length) : "");
    cuenta.style.display = names.length ? "" : "none";
  }
  // "Ya entraste. Sellá tu lista…" vale para la lista con que se entró: si cambia, o al sellarla, se va.
  const ya = document.getElementById("ya-entraste");
  if (ya && (ya.dataset.n !== String(names.length) || listaCerrada())) ya.style.display = "none";
  $("csv-edit").style.display = listaCerrada() ? "none" : "";
  pintarResumen();
  pintarVarias();
  pintarListaDeEquipos();
  pintarColumnas($<HTMLTextAreaElement>("ta"), equipos ? [] : names);
  // Dos nombres escritos exactamente igual, que la lista canónica ya juntó: en un Amigo secreto tampoco se sella.
  if (amigoRepetidoEnElCuadro()) $<HTMLButtonElement>("btn-freeze").disabled = true;
  // Con la cuenta de quien ya salió en otra pestaña, la tecla ofrece guardar el sorteo anterior solo si se la puede tocar (#718).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && laCuentaEstaTapada()) document.dispatchEvent(new CustomEvent(AVISO_ALCANZAN));
  pintarCuidado();
  // Issue 624: quien ya ganó en un sorteo anterior y está en la lista, junto al cuadro y antes del toque. Mientras se teclea
  // solo se va: aparece al dejar de teclear (`mirarAlDejarDeTeclear`).
  pintarLineaDeGanadores(names, alTeclear);
  // Si el premio nombra a alguien de la lista, depende de las dos cosas.
  mirarPremioPronto();
}

/**
 * La línea de quienes ya ganaron (`ya-ganaron.ts`). No se dice con la lista cerrada, en una ronda de stand (la gente vuelve
 * a pasar), en un orden de turnos o un Amigo secreto (tienen que estar todos) ni con la cantidad fijada por una campaña (la
 * lista es la de la sala: sacar a alguien cambia su huella).
 */
const lineaCallada = (): boolean => listaCerrada() || enStand() || modoAmigoActivo() || modoTurnosActivo() || fijoPorCampana();

function pintarLineaDeGanadores(names: readonly string[] = parseNames(), soloQuitar = false): void {
  pintarYaGanaron(names, lineaCallada(), soloQuitar);
  // Issue 644: desde cuándo se ve, para saber si se vio antes de que la herramienta por momentos escondiera la lista.
  mirarLaLinea();
}

/**
 * Al tocar Sellar (main.ts): si la línea de quienes ya ganaron tenía algo que decir y todavía no se veía (se tocó antes de
 * dejar de teclear), se dice ahora y ese toque no sella. Así se ve antes del sello, nunca después. Con la línea ya a la
 * vista el toque sella: volver a meter a alguien puede ser a propósito. Devuelve si la dijo.
 */
export function faltaDecirQuienesYaGanaron(): boolean {
  if (typeof document === "undefined") return false;
  const caja = document.getElementById("ya-ganaron");
  if (!caja) return false;
  const pintada = (): boolean => caja.style.display !== "none";
  // Con la herramienta por momentos la línea vive en la lista, que se esconde en Todo listo: pintada no es vista.
  const escondida = (): boolean => caja.closest("[hidden]") !== null;
  const texto = (): string => document.getElementById("ya-ganaron-texto")?.textContent ?? "";
  // Escondida, cuenta como vista si se vio en la lista antes de seguir (`ya-ganaron-vista.ts`).
  const seVeia = pintada() && (!escondida() || seVioLaLinea(texto()));
  pintarLineaDeGanadores();
  const dijo = !seVeia && pintada();
  if (!dijo) return false;
  if (escondida()) {
    // Issue 644: la herramienta por momentos lleva a la lista (`momentos.ts`), y el lector de pantalla oye la línea al llegar.
    // Lo que se mostró así ya se vio: el toque de Sellar que sigue, con la misma línea, sella.
    darPorVista(texto());
    document.dispatchEvent(new CustomEvent("tinkazo:ya-ganaron-escondida", { detail: { texto: texto() } }));
  }
  llevarALaVista(caja);
  return true;
}

/**
 * Issue 644: la línea que dijo el toque de Sellar va a la vista. Con la tecla pegada abajo en el celular, o una lista larga,
 * podía quedar fuera de la pantalla y el toque parecía no hacer nada.
 */
function llevarALaVista(el: HTMLElement): void {
  const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ behavior: quieto ? "auto" : "smooth", block: "center" });
}

/** El cambio del cuadro que se está pintando es una tecla (no un pegado ni algo que puso el código). */
let alTeclear = false;

/**
 * Lo que cambia en la pantalla cuando la lista del cuadro es de equipos con cupón (cada línea, la cuenta de un equipo):
 * - cada cuenta, de 56 letras, ocupa un solo renglón del cuadro. Partidas en dos, en el celular se veían diez renglones
 *   de letras sueltas para cinco equipos, y el cuadro no decía que eran los equipos;
 * - una nota junto a la cuenta dice qué es cada renglón y dónde están los nombres;
 * - las fichas de abajo se ven, que es donde están esos nombres. Con otra lista repiten lo que ya dice el cuadro y no se ven.
 * Con otra lista, todo queda como siempre. Se decide por lo que hay en el cuadro, no por la memoria.
 */
function pintarListaDeEquipos(): void {
  const equipos = cuadroEsDeEquipos();
  const cuadro = document.getElementById("ta");
  if (cuadro) {
    if (equipos) cuadro.setAttribute("wrap", "off");
    else cuadro.removeAttribute("wrap");
  }
  const nota = document.getElementById("lista-cuenta-nota");
  if (nota) {
    nota.textContent = equipos ? t("listaCuentaNotaEquipos") : "";
    nota.style.display = equipos ? "" : "none";
  }
  document.getElementById("sec-participants")?.classList.toggle("con-equipos", equipos);
}

/**
 * Lo que se va a sellar, atado a la tecla para el lector de pantalla: "20 personas, 1 ganador, Termo. Al sellar, la lista
 * queda cerrada." En la pantalla eso ya se ve (la cuenta, el premio, cuántos ganan), así que la línea no se muestra. Solo
 * cuando dice por qué no se puede sellar un Amigo secreto (alguien está dos veces) sale a la vista. La vuelven a escribir el premio, "Cuántos ganan" y el idioma.
 */
/**
 * Que lo vean en su celular (`juntos/invitar.ts`), al lado de La lista: desde dos personas. En la demo, el ensayo y el stand no, y
 * tampoco donde no hay nada que seguir en vivo: un Amigo secreto, un sorteo cerrado sin sello o un sitio sin contrato. Con el
 * enlace del evento ya abierto queda igual: desde ahí se termina.
 */
function pintarInvitar(personas: number): void {
  const boton = document.getElementById("btn-invitar");
  if (!boton) return;
  const f = app.frozen;
  const campo = (id: string): string => (document.getElementById(id) as HTMLInputElement | null)?.value ?? "";
  const secreto = f ? isSecretSanta(f.names.length, f.numWinners ?? 1, f.prize) : isSecretSanta(personas, Number(campo("nw")), campo("prize"));
  const seSigue = anchoringAvailable && !secreto && (!f || f.raffleId !== undefined);
  boton.hidden = personas < 2 || sinGrabar() || (!seSigue && !hayNocheGuardada());
}

function pintarResumen(): void {
  const el = document.getElementById("sellar-resumen");
  if (!el) return;
  // Se muestra cuando se puede sellar (la cuenta de siempre) y dice las personas con la regla de la cuenta.
  const nombres = parseNames();
  const n = cuentaParaMostrar(nombres).personas;
  el.classList.add("sr-only");
  // En el stand no hay sello, premio ni ganador: la cuenta de esta ronda y cuántas personas salen. Salen las que se
  // pidieron sin pasar de la lista: la misma cuenta del sello (`freeze.ts`).
  if (enStand()) {
    if (!n || listaCerrada()) {
      el.style.display = "none";
      return;
    }
    const salen = Math.min(ganadoresPedidos(), nombres.length);
    el.textContent = T[getLang()].standResumen(n, salen, salen >= nombres.length);
    el.style.display = "";
    return;
  }
  if (contar(nombres, modesVisible()).personas < 2 || listaCerrada()) {
    el.style.display = "none";
    return;
  }
  const L = T[getLang()];
  // Cuántos ganan se corta con las participaciones (las líneas de la lista), no con las personas.
  const entradas = parseNames().length;
  const k = Math.min(ganadoresPedidos(), entradas);
  const premio = $<HTMLInputElement>("prize").value.trim().replace(/\s+/g, " ");
  // Lo que se nombra: con varios premios escritos (uno por lugar), cuántos son, y no solo el primero.
  const escrito = premioDelResumen();
  // En el ensayo no se nombra el premio que falta: nada se sella de verdad.
  // Un orden de turnos dice «12 personas, turnos del 1 al 12», no cuántos ganan. Se decide por las líneas
  // de la lista (lo que se sella: cada línea, un turno), no por las personas: una lista repartida de 2
  // personas y 4 líneas es un orden de 4. Y si la lista no entra en lo que la red admite, no se promete
  // el sello: no se va a poder sellar (`ordenNoCabe`).
  // Una lista de más de 300 líneas no entra en ninguna red: «Cuántos ganan» se recorta a 300 y `k` ya no es igual a
  // las líneas. Con el modo prendido eso se decide por el modo (`ordenNoCabe`) y no por el recorte: sigue siendo un
  // orden que no se puede sellar, y no un sorteo común con ganadores.
  // En un Amigo secreto con alguien dos veces, esta línea pegada a Sellar dice por qué no se puede sellar y cómo seguir.
  // Sin repetidos, un Amigo secreto dice cuántas personas y que la lista se cierra: nadie gana nada. El nombre entra como
  // función para que un $$ o un $& escrito en la lista no se lea como patrón del reemplazo.
  const repetido = amigoRepetidoEnElCuadro();
  // El tope lo dice a la vista la nota del modo (`turnos.ts`): acá no se repite. Cuando la línea de debajo del cuadro ya dice
  // que alguien está dos veces en el Amigo secreto, al lado de la lista (`pintarCuidado`), esta queda para el lector de
  // pantalla, atada al botón. Mientras esa línea todavía no lo dice, se ve esta: Sellar nunca queda apagado sin su motivo.
  el.classList.toggle("sr-only", !repetido || loDiceElCuadro(repetido));
  el.textContent = repetido
    ? t("amigoRepetido").replace("{nombre}", () => repetido)
    : ordenNoCabe(entradas)
      ? L.turnsSellarTope(entradas, n, topeDeGanadores())
      : isSecretSanta(entradas, k, premio)
        ? t("amigoSellarResumen").replace("{n}", String(n))
        : isTurnOrder(entradas, k, premio)
          ? L.turnsSellarResumen(entradas, n)
          : L.sellarResumen(n, k, enEnsayo() && !escrito ? null : escrito, entradas);
  el.style.display = "";
}

/**
 * Otro nombre, debajo del cuadro: deja el cuadro listo para el nombre siguiente, en un renglón nuevo. Mucha gente no sabe
 * que para separar los nombres hay que bajar de renglón con Enter. Si el último renglón ya está en blanco no suma otro:
 * dos toques seguidos no dejan dos renglones vacíos. La lista no cambia, porque un renglón vacío no es nadie.
 * El foco va dentro del clic, que es lo que el teléfono acepta para abrir el teclado, y el cursor queda al final.
 */
function otroNombre(ta: HTMLTextAreaElement): void {
  if (ta.disabled || ta.readOnly || listaCerrada()) return;
  const sumar = !/(?:^|\n)[^\S\n]*$/.test(ta.value);
  if (sumar) ta.value += "\n";
  ta.focus();
  const fin = ta.value.length;
  ta.setSelectionRange(fin, fin);
  ta.scrollTop = ta.scrollHeight;
  // El aviso de siempre, como al escribir: siguen el borrador, la cuenta y el resumen de junto a Sellar.
  if (sumar) ta.dispatchEvent(new Event("input", { bubbles: true }));
}

export function loadSample(): void {
  if (listaCerrada()) return;
  setList(SAMPLE.join("\n"));
}

/**
 * El último archivo importado, con lo que se eligió en la ventana: así
 * "Editar selección" la vuelve a abrir como quedó.
 */
let imported: (PorElegir & { alAceptar: () => void }) | null = null;
let lastResult: ImportResult | null = null;

export function bindParticipants(): void {
  const ta = $<HTMLTextAreaElement>("ta");
  refreshPlaceholder();
  ta.addEventListener("input", (e) => {
    // Un arreglo de lo mismo que ya estaba (`corregirCuadro`): no es otra lista, y los avisos se quedan.
    if (corrigiendo) {
      renderNames();
      guardarPronto();
      return;
    }
    tecleando = true;
    const tipo = (e as InputEvent).inputType;
    const pegado = tipo === "insertFromPaste";
    if (typeof tipo === "string") olvidarLaDeAntes();
    // Si edita a mano, manda lo que escribió: el resumen del archivo ya no aplica.
    hideSummary();
    // Con Cambiar lista, escribir o pegar suma o saca nombres: la nota de quiénes salieron y sus botones se quedan.
    quitarAvisos(true);
    // Una tecla (el navegador dice qué tipo de cambio fue): la línea de quienes ya ganaron espera a que se deje de teclear.
    alTeclear = typeof tipo === "string" && !pegado && tipo !== "insertFromDrop";
    try {
      renderNames();
    } finally {
      alTeclear = false;
    }
    guardarPronto();
    mirarAlDejarDeTeclear();
    // Lo que se pegó tal cual (sin nada que limpiar): si trajo repetidos, se dice.
    if (pegado) avisarCarga([]);
    // Para el contador, solo lo que hizo la persona: una lista puesta por el código (el ejemplo, el borrador, la demo) no cuenta.
    if (e.isTrusted) anotarOrigen(pegado ? "paste" : "typed", pegado);
  });
  alTocarColumnas(ta);
  ta.addEventListener("blur", () => window.setTimeout(alSalirDelCuadro, TRAS_SALIR_MS));
  $("lista-cuidado-ceros").addEventListener("click", () => corregirCuadro(conCeros(ta.value)));
  // Sí y No valen para los renglones por los que se preguntó, y no para uno que se escribió después.
  $("lista-cuidado-si").addEventListener("click", () => corregirCuadro(comasPorJuntar(ta.value, (r) => !preguntados.includes(r)).texto));
  // En un celular no hay Ctrl+Z: el mismo lugar ofrece volver a lo de antes.
  $("lista-cuidado-deshacer").addEventListener("click", () => corregirCuadro(deshacer ?? ta.value, true));
  // Varias personas en un renglón: cada una pasa al suyo solo con este toque.
  $("lista-cuidado-varias").addEventListener("click", () => corregirCuadro(separado(ta.value)));
  $("lista-cuidado-no").addEventListener("click", () => {
    dejarLasComas(preguntados);
    tecleando = false;
    pintarCuidado("nuevo");
    // El botón se fue: con teclado, el foco vuelve a la lista. En el celular no, que abriría el teclado.
    if (!tactil()) ta.focus({ preventScroll: true });
  });
  // Se tocó Sellar la lista sin responder la pregunta de la coma, y alguien quedaría afuera: la pregunta toma el foco.
  ta.addEventListener(PREGUNTAR_POR_LAS_COMAS, () => {
    tecleando = false;
    pintarCuidado("nuevo");
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("lista-cuidado").focus({ preventScroll: true });
    $("lista-cuidado").scrollIntoView?.({ behavior: quieto ? "auto" : "smooth", block: "center" });
    // Si ya estaba a la vista no cambiaba nada, y el toque parecía perdido: se mueve un instante. Sin movimiento queda su borde (ficha.css).
    if (!quieto) $("lista-cuidado").animate?.([0, -6, 6, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), 420);
  });
  // Issue 624: junto al cuadro, saca de la lista a quienes ya ganaron. Con una lista de campaña no: es la de la sala. Un
  // toque equivocado se deshace con el Deshacer de debajo del cuadro, que en el celular es la única vuelta atrás. El foco
  // va a Sellar si se puede sellar. Si no, al cuadro, y el lector de pantalla oye a quiénes se sacó y por qué no se puede
  // sellar: la tecla apagada lo dice, pero no recibe el foco.
  document.getElementById("ya-ganaron-sacar")?.addEventListener("click", () => {
    if (lineaCallada()) return;
    const antes = ta.value;
    const salen = ganaronYEstan(parseNames());
    // Como sacarlos a mano: la nota de Cambiar lista con Devolver a la lista, o Se usó la lista nueva, siguen.
    setList(sinQuienesGanaron(antes), false, true);
    if (ta.value !== antes) {
      deshacer = antes;
      pintarCuidado("nuevo");
    }
    const tecla = $<HTMLButtonElement>("btn-freeze");
    if (!tecla.disabled) {
      anunciarQueSalieron(salen);
      tecla.focus({ preventScroll: true });
      return;
    }
    const porQue = document.getElementById("sellar-resumen");
    const lineaALaVista = !!porQue?.textContent && porQue.style.display !== "none" && !porQue.classList.contains("sr-only");
    anunciarQueSalieron(salen, (lineaALaVista ? porQue?.textContent : tecla.textContent) ?? "");
    if (porQue && lineaALaVista) {
      porQue.tabIndex = -1;
      porQue.focus({ preventScroll: true });
    } else ta.focus({ preventScroll: true });
  });
  // Una lista de campaña fija la cantidad sin repintar la lista (`fijarPorCampana`, ganadores.ts): la línea se calla en el acto.
  $("nw").addEventListener(CAMPANA_FIJA, () => renderNames());
  // Lo anotado es de una cuenta (`ya-ganaron.ts`): después de recargar, la cuenta vuelve un rato después que la lista. Cuando
  // termina de volver, o cambia, la línea de quienes ya ganaron se pinta de nuevo con lo anotado para ella.
  for (const evento of ["tinkazo:sesion", "tinkazo:cuenta"]) document.addEventListener(evento, () => pintarLineaDeGanadores());
  // Otro nombre, debajo del cuadro: un renglón nuevo y el cursor listo para escribir (`otroNombre`).
  document.getElementById("btn-otro-nombre")?.addEventListener("click", () => otroNombre(ta));
  // Una lista escrita a mano se cuenta cuando se deja de escribir; si la página se va antes (el viaje a Google), en ese momento.
  addEventListener("pagehide", contarLista);
  // El borrador sigue al premio y a la cantidad de ganadores, y se escribe del
  // todo al irse de la página: una recarga, o el viaje a Google para entrar.
  $("prize").addEventListener("input", guardarPronto);
  $("prize-chips").addEventListener("click", guardarPronto);
  // Los botones del contador y los atajos confirman la cantidad con `change`. También se escuchan los valores que otro código pone.
  for (const evento of ["input", "change"]) $("nw").addEventListener(evento, guardarPronto);
  // El resumen de junto a "Sellar la lista" sigue al premio y a la cantidad de ganadores.
  $("prize").addEventListener("input", () => pintarResumen());
  $("prize").addEventListener("tinkazo:premio", () => pintarResumen());
  // Y a los campos de cada lugar: con varios premios escritos, el resumen dice cuántos son (`premioDelResumen`).
  document.getElementById("prize-lugares")?.addEventListener("input", () => pintarResumen());
  $("prize-chips").addEventListener("click", () => queueMicrotask(() => pintarResumen()));
  for (const evento of ["input", "change"]) $("nw").addEventListener(evento, () => pintarResumen());
  // El premio y la cantidad también dicen si es un Amigo secreto, que no se mira desde el celular.
  for (const [id, evento] of [["prize", "input"], ["prize", "tinkazo:premio"], ["nw", "input"], ["nw", "change"]] as const) $(id).addEventListener(evento, () => pintarInvitar(parseNames().length));
  // Prender o apagar «Orden de turnos» cambia la cantidad y si se puede sellar: la lista se vuelve a pintar y se guarda el borrador.
  // El panel de contadores sigue a la vista y pasa a hablar de turnos.
  document.getElementById("turnos-opcion")?.addEventListener("tinkazo:modo", () => {
    renderNames();
    guardarPronto();
    refreshPlaceholder();
    // En un Amigo secreto no vale el aviso de que un repetido entra una sola vez: ahí frena el sello, y se dice otra cosa.
    pintarCuidado("nuevo");
  });
  // El botón que abre el panel de contadores, el «Listo» que lo pliega, la pregunta por los números que ya
  // trae una lista pegada y el buscador del panel. Todo se pinta en `pintarVarias`, al cambiar la lista.
  const botonVarias = document.getElementById("btn-varias");
  if (botonVarias) {
    botonVarias.addEventListener("click", () => {
      panelAbierto = !panelAbierto;
      pintarVarias();
      // Abierto, ocupa el lugar de la lista: Más opciones se cierra y el foco va al panel.
      const opciones = document.getElementById("mas-opciones");
      if (panelAbierto && opciones instanceof HTMLDetailsElement) {
        opciones.open = false;
        $("btn-varias-listo").focus({ preventScroll: true });
      }
    });
    $("btn-varias-listo").addEventListener("click", () => {
      panelAbierto = false;
      pintarVarias();
      // El botón quedó adentro de Más opciones, cerrado: el foco va a su renglón.
      if (botonVarias.offsetParent !== null) (botonVarias as HTMLButtonElement).focus();
      else document.querySelector<HTMLElement>("#mas-opciones > summary")?.focus();
    });
    $("btn-part-si").addEventListener("click", usarNumerosDeLaLista);
    $("btn-part-no").addEventListener("click", () => {
      listaSinUsarNumeros = $<HTMLTextAreaElement>("ta").value;
      pintarVarias();
      tecleando = false;
      pintarCuidado("nuevo");
    });
    $("varias-buscar").addEventListener("input", () => pintarFilasDelPanel());
  }
  onLangChange(() => {
    refreshPlaceholder();
    pintarResumen();
    pintarVarias();
    pintarListaDeEquipos();
    // El cambio de idioma escribe la clave tal cual: la tecla vuelve a decir cuántos.
    const tecla = document.getElementById("btn-freeze");
    if (tecla?.dataset.i === "freeze" || tecla?.dataset.i === "sigEntrarSellar") tecla.textContent = textoDeLaTecla(tecla.dataset.i);
    const cuenta = document.getElementById("lista-cuenta");
    const { personas, participaciones } = cuentaParaMostrar(parseNames());
    if (cuenta && participaciones) pintarCuenta(cuenta, cuentaDeLista(personas, participaciones));
  });
  addEventListener("pagehide", guardarBorrador);
  // Pegar una tabla entera es lo mismo que subirla: abre la ventana de
  // importar. Y una columna copiada de una planilla con su encabezado entra
  // sin el encabezado. Solo cuando lo pegado es toda la lista: con algo ya
  // escrito, pegar agrega como siempre, y una lista suelta se pega igual que
  // antes, y se puede deshacer. Lo que se pega como siempre entra sin los
  // caracteres que no se ven y sin la numeración de una lista de WhatsApp
  // (`quitarNumeracion`), y si traía algo de eso, o repetidos, lo dice.
  ta.addEventListener("paste", (e) => {
    const crudo = e.clipboardData?.getData("text/plain") ?? "";
    if (listaCerrada() || !crudo.trim()) return;
    const text = enSusRenglones(ta, crudo);
    if (pegarComoOtraLista(ta, text)) {
      e.preventDefault();
      return;
    }
    if (pegarTabla(ta, text)) {
      e.preventDefault();
      return;
    }
    const { pegar, avisos } = limpiarPegado(ta, text);
    // Issue 644: si se suma a la lista que dejó Cambiar lista, se pega por acá para poder decirlo.
    const suma = avisoSiSumaALaQueQuedo(ta, pegar);
    if (pegar === crudo && !suma) return;
    e.preventDefault();
    insertar(ta, pegar);
    // Lo pegado no es una tecla: la línea de quienes ya ganaron se dice ya.
    pintarLineaDeGanadores();
    avisarPegado(avisos, suma);
    anotarOrigen("paste", true);
  });
  // "Pegar lista" pega. Hasta el 21 de octubre de 2026 solo llevaba al cuadro
  // (D18), y en el celular había que mantener apretado y tocar "Pegar": dos
  // toques más en la acción del paso 1, y el nombre prometía otra cosa
  // (evaluación crítica de experiencia, hallazgo 6). Ahora lee el portapapeles
  // en el mismo toque (en iOS sale la burbuja "Pegar" del sistema; en Android y
  // en Chrome de escritorio, el permiso una sola vez) y lo pasa por el mismo
  // camino que un pegado. Si no hay permiso, no hay portapapeles o está vacío,
  // queda como antes: el cuadro con el foco y el cursor al final, listo para
  // pegar a mano.
  //
  // Si pegó, el cuadro no se queda con el foco en una pantalla táctil: el
  // teclado del celular tapaba el premio y "Sellar la lista", que es lo que
  // sigue (diseño del onboarding, 22 de octubre de 2026). El foco va al cuadro
  // solo si no pegó, para pegar a mano.
  $("btn-pegar").addEventListener("click", () => {
    if (listaCerrada() || enEnsayo()) return;
    const reducido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const donde = (): void => ta.setSelectionRange(ta.value.length, ta.value.length);
    const aMano = (): void => {
      ta.focus({ preventScroll: true });
      donde();
      ta.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "center" });
    };
    // En escritorio el foco no abre ningún teclado: va enseguida, como siempre, y Ctrl+V anda mientras se pide el permiso.
    if (!tactil()) aMano();
    const antes = ta.value;
    void leerPortapapeles().then((crudo) => {
      // Si mientras tanto se pegó a mano (el permiso tarda lo que tarde la persona), no se pega dos veces.
      if (listaCerrada() || ta.value !== antes) return;
      if (!crudo?.trim()) {
        if (tactil()) aMano();
        return;
      }
      donde();
      const text = enSusRenglones(ta, crudo);
      if (pegarComoOtraLista(ta, text)) return;
      if (pegarTabla(ta, text)) return;
      const { pegar, avisos } = limpiarPegado(ta, text);
      const suma = avisoSiSumaALaQueQuedo(ta, pegar);
      insertar(ta, pegar, !tactil());
      pintarLineaDeGanadores();
      avisarPegado(avisos, suma);
      anotarOrigen("paste", true);
      // En el celular, lo que sigue a la vista: cuántas personas, el premio y "Sellar la lista".
      if (tactil()) document.getElementById("lista-cuenta")?.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
    });
  });
  // El aviso vive desde el principio, vacío: un lector de pantalla anuncia los
  // cambios de una región que ya estaba, no de una que aparece con el texto.
  const nota = document.createElement("p");
  nota.id = "csv-aviso";
  // El mismo recuadro con que "otro premio" dice quién salió de la lista.
  nota.className = "again-note";
  nota.dataset.ico = "info";
  nota.setAttribute("role", "status");
  nota.style.display = "none";
  $("again-note").before(nota);

  const onFile = async (file: File | undefined, origen: "csv" | "luma"): Promise<void> => {
    if (!file || listaCerrada()) return;
    // Los bytes y no `file.text()`, que lee todo como UTF-8: un CSV de Excel
    // en Windows llegaba con "Mar�a".
    // Una imagen tampoco es una lista: un SVG es texto y se leía como si fueran nombres.
    const text = /^image\//.test(file.type) ? null : await textoDelArchivo(new Uint8Array(await file.arrayBuffer()));
    if (text === null) {
      avisarFalla((L) => L.impNotText(file.name));
      // Nunca el archivo ni su nombre: solo que hubo uno que no supimos leer.
      avisarError("impNotText", "lista", undefined, nota);
    }
    else {
      origenArchivo = origen;
      loadFile(text, file.name);
    }
  };
  for (const id of ["csv", "csv-luma"]) {
    $<HTMLInputElement>(id).addEventListener("change", async (e) => {
      const input = e.target as HTMLInputElement;
      await onFile(input.files?.[0], id === "csv-luma" ? "luma" : "csv");
      // Permite volver a subir el mismo archivo después de corregirlo.
      input.value = "";
    });
  }
  $("csv-edit").addEventListener("click", () => {
    const { alAceptar } = imported ?? {};
    if (imported && !listaCerrada()) abrir(imported, (r) => {
      alAceptar?.();
      apply(r, true);
    });
  });

  // Soltar el archivo sobre la sección, que es lo primero que se intenta.
  const zone = $("sec-participants");
  let depth = 0;
  // Lo que trae solo imágenes no marca la lista: es para Tu logo (logo-soltar.ts), que la toma antes.
  const soloImagenes = (dt: DataTransfer | null): boolean => {
    const it = [...(dt?.items ?? [])].filter((i) => i.kind === "file");
    return it.length > 0 && it.every((i) => /^image\//.test(i.type));
  };
  const apagar = (): void => {
    depth = 0;
    zone.classList.remove("drop-on");
  };
  zone.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types.includes("Files") || soloImagenes(e.dataTransfer)) return;
    depth++;
    zone.classList.add("drop-on");
  });
  zone.addEventListener("dragleave", (e) => {
    if (soloImagenes(e.dataTransfer)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) zone.classList.remove("drop-on");
  });
  // Cualquier soltar en la página la apaga, lo atienda quien lo atienda: si Tu logo toma la imagen en la captura, el soltar
  // de la zona no corre y su dragleave no llega, y la zona quedaba marcada para siempre.
  addEventListener("drop", apagar, true);
  addEventListener("dragend", apagar, true);
  zone.addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  zone.addEventListener("drop", (e) => {
    // Con una imagen y una lista juntas (elegir todo en una carpeta), la lista: la imagen no se lee como CSV.
    const todos = [...(e.dataTransfer?.files ?? [])];
    const file = todos.find((f) => !/^image\//.test(f.type)) ?? todos[0];
    if (!file) return;
    e.preventDefault();
    depth = 0;
    zone.classList.remove("drop-on");
    void onFile(file, "csv");
  });
}

/* ------------------------------------------------------------ el contador */

type OrigenLista = "paste" | "csv" | "luma" | "typed";

/** De dónde vino lo último que cambió la lista a mano (`list_ready` del contador, src/contar.ts). */
let origenLista: OrigenLista | null = null;
/** De dónde viene el archivo o la tabla que se está cargando: la ventana de importar no lo sabe. */
let origenArchivo: "paste" | "csv" | "luma" = "csv";
let contarLuego = 0;
/** Si la lista que se está sorteando vino de Luma: el resultado le dice qué sigue en Luma (draw.ts, showAgain). */
let vinoDeLuma = false;
export const listaVinoDeLuma = (): boolean => vinoDeLuma;

/**
 * Anota de dónde vino el último cambio de la lista. Una lista pegada o
 * subida llega entera y se cuenta ya; una escrita a mano, cuando se deja de
 * escribir, para contarla con su tamaño y no con los primeros dos nombres.
 */
function anotarOrigen(origen: OrigenLista, ya: boolean): void {
  origenLista = origen;
  vinoDeLuma = origen === "luma";
  window.clearTimeout(contarLuego);
  if (ya) contarLista();
  else contarLuego = window.setTimeout(contarLista, 3000);
}

/**
 * La primera lista de dos o más de la pestaña, por su origen y en tramos de
 * tamaño. Nada de la lista sale: ni los nombres, ni su huella, ni cuántos son
 * exactamente.
 */
function contarLista(): void {
  window.clearTimeout(contarLuego);
  const origen = origenLista;
  const size = origen ? tamanoDe(parseNames().length) : null;
  if (!origen || !size) return;
  origenLista = null;
  contarUnaVez("list_ready", "list_ready", { source: origen, size });
}

/**
 * Carga el contenido de un archivo, que rara vez es una lista limpia.
 *
 * Una tabla (Luma, Meetup, Eventbrite, una planilla) abre la ventana de
 * importar: ahí se elige la columna, quiénes entran y se marca a mano. Una
 * lista suelta, de un nombre por línea, va directo al texto como siempre, sin
 * el encabezado de la columna si lo trae. La lista canónica no cambia: sigue
 * recibiendo un nombre por línea.
 *
 * Un archivo sin nombres (vacío, o solo el encabezado) no toca la lista que
 * había: la borraba sin decir nada.
 *
 * `fileName` vacío es texto pegado. Con `suma`, lo que entra se agrega a quienes ya están.
 */
export function loadFile(crudo: string, fileName = "lista.csv", suma = false): void {
  if (listaCerrada()) return;
  callarAviso();
  olvidarLaDeAntes();
  // Los nombres en un renglón, un chat o el texto de una página no vienen acomodados: se entienden acá (`lista-pegada.ts`).
  const preparada = esListaPreparada(fileName), { texto: raw, tabla } = preparada ? { texto: crudo, tabla: null } : leerLista(crudo);
  const sacado = elSacado() || rotuloSacado(crudo, raw);
  if (tabla?.suelta) {
    elegir(tabla, fileName, suma);
    return;
  }
  const parsed = tabla ?? parseTable(raw);
  if (parsed && (tabla || paraElegir(parsed, raw, fileName !== "" && !/\.txt$/i.test(fileName)))) {
    if (parsed.rows.length === 0) {
      avisarFalla((L) => L.impNoNames(fileName));
      return;
    }
    // La tabla de dos columnas con números enteros al final es una oferta, no un cambio: la persona decide con el
    // botón del aviso. Sin repartir, lo que se sella es la lista de siempre (el nombre, sin el número). Sin los modos a la
    // vista no se mira: la ventana de importar, como siempre.
    const participaciones = variasALaVista() ? textoDeParticipaciones(parsed) : null;
    if (participaciones !== null) {
      sumaLoPegado = suma;
      setListGuardando(participaciones);
      anotarOrigen(origenArchivo, true);
      // El total y el título de la planilla no son de nadie: no entran, y se dice.
      avisarCarga([...(parsed.aparte?.keys() ?? [])].flatMap((i) => loSacado(parsed.rows[i]?.[parsed.suggested] ?? "")));
      return;
    }
    elegir(parsed, fileName, suma);
    return;
  }
  // Los caracteres que no se ven salen antes de sellar (src/invisibles.ts), y la numeración de una lista de WhatsApp también.
  const { van, header, limpio, num } = comoEntra(raw, suma || cargaQueSuma() ? $<HTMLTextAreaElement>("ta").value : "");
  // Los números del 1 al 9, solos, son una lista: todavía no entran, y el aviso de debajo del cuadro ofrece el arreglo.
  if (canonicalList(num.text).length === 0 && !muyCortos(num.text).n) {
    avisarFalla((L) => L.impNoNames(fileName));
    return;
  }
  sumaLoPegado = suma;
  setListGuardando(preparada ? num.text : van);
  anotarOrigen(origenArchivo, true);
  avisarCarga([
    ...loSacado(sacado),
    ...(header ? [(L: Dict) => L.impHeaderOut(stripInvisibles(header))] : []),
    ...(limpio.lines ? [(L: Dict) => L.impInvisibles(limpio.lines)] : []),
    ...avisosDeNumeracion(num),
  ]);
}

/**
 * Abre la ventana de importar. Recién con Usar pasa a ser la carga que se puede volver a editar, con su manera de entrar a la lista:
 * si se cancela, Editar selección sigue siendo de la de antes.
 */
function elegir(tabla: Table, fileName: string, suma: boolean): void {
  const origen = origenArchivo, ta = $<HTMLTextAreaElement>("ta"), habia = ta.value;
  // Lo que se escribió mientras la ventana bajaba no se pisa: lo elegido se le suma.
  const seSuma = (): boolean => suma || (ta.value !== habia && ta.value.trim() !== "");
  let sumo = suma;
  const alAceptar = (): void => {
    sumaLoPegado = sumo;
    origenArchivo = origen;
  };
  const estado: NonNullable<typeof imported> = { table: tabla, fileName, alAceptar, suman: (names) => cuantosSuma(names.join("\n"), seSuma() || (cargaQueSuma() && origen !== "paste")) };
  abrir(estado, (r) => {
    sumo = seSuma();
    imported = estado;
    // Al volver a editar la selección ya no suma: cambia lo que trajo.
    delete estado.suman;
    alAceptar();
    apply(r);
  });
}
/** A cuántos nombres suma lo que se elige sobre los que ya hay, como lo cuenta el aviso de después (`setListGuardando`). Cero si ya están todos, y null si el cuadro está vacío o si lo elegido queda en su lugar. */
function cuantosSuma(elegidos: string, suma: boolean): number | null {
  const hay = $<HTMLTextAreaElement>("ta").value, cambiada = sigueComoLoDejoCambiar(hay);
  if (!hay.trim() || (cambiada ? reemplazaLaLista(hay, elegidos) : !suma)) return null;
  const { texto, sumados } = sumarALaLista(hay, elegidos);
  // «Mamani, Rosa» entra debajo de «Mamani, Juan» aunque todavía no se cuente como otra: falta que se responda por la coma.
  return sumados || (texto === hay ? 0 : texto.split("\n").length - hay.trimEnd().split("\n").length);
}
/** La ventana, y debajo del cuadro que se está abriendo si todavía no bajó. */
const abrir = (estado: PorElegir, onApply: (r: ImportResult) => void): void => abrirVentana(estado, onApply, () => !listaCerrada(), () => pintarCuidado("nuevo"));

/** Lo que se le sacó a lo último que se pegó, hasta que se avisa. */
let sacadoAlPegar = "";
const elSacado = (): string => [sacadoAlPegar, (sacadoAlPegar = "")][0] ?? "";
/** Se sacó algo que no es de nadie, o eso parece: se dice qué, para que nadie cambie de nombre callado. */
const loSacado = (que: string): Array<(L: Dict) => string> => (que ? [() => textosDeListaPegada().sacamos(corto(que))] : []);

/** Lo que dice el aviso de una lista que llegó numerada: cuántas líneas, cómo quedó la primera y las que no tenían número. */
function avisosDeNumeracion(num: ReturnType<typeof quitarNumeracion>): Array<(L: Dict) => string> {
  // Sin ningún nombre (solo lugares libres, "1.", "2."), no hay qué contar: el cuadro queda sin nombres y lo dice el paso.
  if (!num.lineas || !num.despues) return [];
  const quedo = sinDibujos(num.text).split("\n")[num.text.split("\n").indexOf(num.despues)] ?? num.despues;
  const partes: Array<(L: Dict) => string> = [(L) => L.pegNumeracion(num.lineas, num.antes, quedo)];
  const [primera] = num.sueltas;
  if (primera) partes.push((L) => L.pegSueltas(num.sueltas.length, primera));
  return partes;
}

/**
 * Avisa lo que pasó con lo último que se cargó o se pegó (`partes`), y lo que
 * la lista canónica hace en silencio: un nombre escrito dos veces igual entra
 * una sola vez, y dos que parecen la misma persona escrita distinto ("Ana
 * Quispe" y "ana quispe") entran los dos. Hasta el 21 de octubre de 2026 eso
 * solo se veía en "Mostrar la lista en grande" (buscador de detalles, D09). No
 * frena el sello: avisa.
 */
function avisarCarga(partes: Array<(L: Dict) => string>): void {
  const todo = [...avisoDeSumados(), ...partes, ...avisosDeRepetidos($<HTMLTextAreaElement>("ta").value)];
  tecleando = false;
  if (todo.length) avisar((L) => juntar(todo, L));
  pintarCuidado("nuevo");
  // Si alguien puede quedar afuera por una coma, lo que hay que tocar queda a la vista.
  if (!$("lista-cuidado-varias").hidden || preguntados.length) acercarLaPregunta();
}

/** Varios avisos en un solo texto. El que no tiene nada que decir ahora (un repetido, en un Amigo secreto) no deja hueco. */
const juntar = (partes: ReadonlyArray<(L: Dict) => string>, L: Dict): string =>
  partes.map((p) => p(L)).filter(Boolean).join(" ");

/** Un nombre largo, en un aviso: el principio alcanza para reconocerlo. */
const corto = (s: string): string => (Array.from(s).length > 48 ? `${Array.from(s).slice(0, 47).join("").trimEnd()}…` : s);

/**
 * Los nombres que la lista junta porque estaban escritos igual, y los que parecen la misma persona escrita distinto. La
 * nota de arriba del cuadro dice los dos. Con `deAUno`, para la línea de debajo del cuadro, uno solo: primero los que
 * parecen la misma persona, que entran dos veces, y cuando se resuelve, los iguales, que la lista ya junta sola. Los
 * iguales callan en un Amigo secreto que por eso no se sella: `loQueQuedaAfuera` ya dice quién es.
 */
function avisosDeRepetidos(texto: string, deAUno = false): Array<(L: Dict) => string> {
  const { iguales } = repetidosDeLaLista(texto);
  const [par] = parecidos(canonicalList(texto));
  // Con un solo nombre repetido, se dice cuál: así se sabe qué se juntó sin tener que buscarlo en la lista.
  const [solo, otro] = iguales ? nombresIguales(texto) : [];
  const cual = solo && !otro ? corto(solo) : undefined;
  const losIguales = iguales ? (L: Dict) => (modoAmigoActivo() && amigoRepetidoEnElCuadro() ? "" : L.pegIguales(iguales, cual)) : null;
  const losParecidos = par ? (L: Dict) => L.pegParecidos(corto(par[0]), corto(par[1])) : null;
  return (deAUno ? [losParecidos ?? losIguales] : [losIguales, losParecidos]).filter((a): a is (L: Dict) => string => a !== null);
}

/** La línea de debajo del cuadro está a la vista y dice que en el Amigo secreto `repetido` está dos veces. */
function loDiceElCuadro(repetido: string): boolean {
  const caja = document.getElementById("lista-cuidado");
  const linea = document.getElementById("lista-cuidado-texto");
  return !!caja && !caja.hidden && linea?.textContent === t("amigoRepetido").replace("{nombre}", () => corto(repetido));
}

/**
 * Lo que hay que arreglar, de a una cosa: alguien dos veces en un Amigo secreto, que no se puede sellar, los renglones de un
 * solo carácter, dos renglones distintos con el mismo nombre antes de la coma y los que tienen varias comas.
 */
function loQueQuedaAfuera(texto: string, L: Dict, varios: readonly string[]): string {
  const repetido = amigoRepetido(nombresSinJuntar(texto));
  // Como función: un $$ o un $& escrito en la lista no se lee como patrón del reemplazo.
  if (repetido) return t("amigoRepetido").replace("{nombre}", () => corto(repetido));
  // Varias personas en un renglón frenan el sello: va antes que lo que solo avisa.
  if (varios.length) return losQueQuedan(texto, varios);
  const cortos = muyCortos(texto);
  if (cortos.n) return L.pegCortas(cortos.n, listaDeNombres(cortos.cuales));
  const [d] = repetidosDeLaLista(texto).distintos;
  if (d) return L.pegDistintos(corto(d.nombre), d.renglones);
  const [primera] = conVariasComas(sinLosDejados(texto));
  return primera ? L.pegVariasComas(corto(primera)) : "";
}

/** Los renglones con comas del cuadro, cada persona en el suyo, menos los que ya se dijo que no. */
const separado = (texto: string): string => separarPersonas(texto, (r) => !sinLosDejados(r));

/** «Entra solo Ana. Quedan 2 afuera.», o cuántos entran y cuántos no si son varios renglones. */
function losQueQuedan(texto: string, varios: readonly string[]): string {
  const entran = canonicalList(texto).length, [nombre = ""] = varios.length === 1 ? nombresSinJuntar(varios[0] ?? "") : [];
  return textosDeListaPegada().quedan(corto(nombre), entran, Math.max(1, canonicalList(separado(texto)).length - entran));
}

/* ------------------------------------------------ el aviso de debajo del cuadro */

/** Cuánto después de la última tecla se dice lo que hay que mirar. */
const DEJO_DE_TECLEAR_MS = 1200;
/** Cuánto después de salir del cuadro se dice: lo que tarda el clic que lo sacó de ahí, para no correrle el botón de abajo del dedo. */
const TRAS_SALIR_MS = 350;
let mirarLuego = 0;
/** Lo último que pasó en el cuadro fue una tecla, y no una lista pegada o cargada entera. */
let tecleando = false;
/** El cambio que está entrando al cuadro es un arreglo nuestro, no otra lista. */
let corrigiendo = false;
/** Los renglones de la pregunta por la coma que está a la vista. Vacío si no hay pregunta. */
let preguntados: string[] = [];
/** Cómo estaba la lista antes del último arreglo de un toque, hasta que cambia. */
let deshacer: string | null = null;
/** Un archivo no se pudo leer: eso se dice solo, hasta que pase algo más. */
let falla = false;
/** Lo de debajo del cuadro puede dejar a alguien afuera: la nota de arriba espera a que se resuelva. */
let urge = false;

/** Al escribir a mano: cuando se deja de teclear. */
function mirarAlDejarDeTeclear(): void {
  window.clearTimeout(mirarLuego);
  mirarLuego = window.setTimeout(() => {
    if (typeof document === "undefined" || !document.getElementById("ta")) return;
    pintarCuidado("nuevo");
    pintarLineaDeGanadores();
  }, DEJO_DE_TECLEAR_MS);
}

/** Al salir del cuadro, si no volvió a escribir. El texto no se toca. */
function alSalirDelCuadro(): void {
  if (typeof document === "undefined") return;
  const ta = document.getElementById("ta");
  if (!ta || document.activeElement === ta) return;
  pintarCuidado("nuevo");
  pintarLineaDeGanadores();
}

/**
 * Un toque en el aviso: escribe en el cuadro un arreglo de lo mismo que ya estaba (los ceros de 01 y 02, o la coma de
 * «Apellido, Nombre»). No es otra lista: no se va la nota de arriba ni la oferta de recuperar la anterior. Con `volver` se
 * deshace el último.
 */
function corregirCuadro(nuevo: string, volver = false): void {
  if (listaCerrada()) return;
  tecleando = false;
  const ta = $<HTMLTextAreaElement>("ta");
  const antes = ta.value;
  const arriba = ta.scrollTop;
  if (tactil()) {
    ta.value = nuevo;
    renderNames();
    guardarPronto();
  } else if (nuevo !== antes) {
    // El botón se va: con teclado el foco sigue en la lista, en la misma letra, y Ctrl+Z devuelve lo de antes. En el
    // celular no, que abriría el teclado.
    const [desde, hasta] = [ta.selectionStart, ta.selectionEnd];
    ta.focus({ preventScroll: true });
    corrigiendo = true;
    try {
      reemplazar(ta, nuevo);
    } finally {
      corrigiendo = false;
    }
    ta.setSelectionRange(moverCursor(antes, nuevo, desde), moverCursor(antes, nuevo, hasta));
  }
  ta.scrollTop = arriba;
  deshacer = volver || nuevo === antes ? null : antes;
  // Lo que vino de un texto o de un chat ya no dice lo mismo: volver a editar su selección traería a esas personas otra vez.
  if (nuevo !== antes && imported?.table.suelta) hideSummary();
  pintarCuidado("nuevo");
}

/**
 * El aviso de debajo del cuadro: una línea corta, y nunca dos a la vez. Primero la pregunta por la coma de «Apellido,
 * Nombre» (`pregunta-comas.ts`), después lo que deja a alguien afuera y al final lo que no cambia quién entra, que calla si
 * la nota de arriba del cuadro ya dice algo.
 * Aparece y cambia solo con algo `nuevo` (dejó de teclear, salió del cuadro o cargó algo). Con cada `tecla` únicamente se va
 * si ya no vale: es una región que el lector de pantalla lee entera cada vez que cambia, y el cuadro no se le corre a quien
 * escribe. Con otras `palabras` (el idioma, el modo) se vuelve a escribir.
 */
function pintarCuidado(por: "tecla" | "nuevo" | "palabras" = "tecla"): void {
  const caja = document.getElementById("lista-cuidado");
  const linea = document.getElementById("lista-cuidado-texto");
  if (!caja || !linea) return;
  if (por === "nuevo") falla = false;
  if (por !== "nuevo" && caja.hidden) return;
  const ta = $<HTMLTextAreaElement>("ta");
  const L = T[getLang()];
  if (listaCerrada()) {
    deshacer = null;
    olvidarLaDeAntes();
  }
  $("lista-cuidado-deshacer").hidden = deshacer === null;
  // El renglón que se está escribiendo espera: un nombre a medias no es uno repetido, ni uno corto, ni uno con coma. Salvo
  // en un Amigo secreto que por un repetido ya no se puede sellar: Sellar se apagó en el acto, y el motivo no espera.
  const renglones = ta.value.split("\n");
  if (tecleando && document.activeElement === ta && !amigoRepetidoEnElCuadro()) renglones[ta.value.slice(0, ta.selectionStart).split("\n").length - 1] = "";
  // Lo recién pegado todavía se está abriendo: se dice, y lo demás espera.
  const abriendo = esperaLaVentana() && !listaCerrada() ? textosDeListaPegada()[quedoOtraAfuera() ? "abriendoOtra" : "abriendo"] : "";
  // Con la ventana ya cerrada se puede volver a pegar la que quedó afuera: recién ahí se pide.
  const falta = !abriendo && !falla && quedoOtraAfuera() ? textosDeListaPegada().faltaLaOtra : "";
  const texto = listaCerrada() || falla || abriendo ? "" : renglones.join("\n");
  const pregunta = preguntaDeComas(texto);
  const cuantos = pregunta?.renglones.length ?? 0;
  const si = !pregunta ? "" : cuantos > 2 ? t("pegSiVarios").replace("{n}", String(cuantos)) : t(cuantos === 2 ? "pegSiDos" : "pegSi");
  const numeros = document.getElementById("participaciones-aviso");
  const botonSi = $("lista-cuidado-si");
  // Con varias personas en un renglón también hay que responder: son varias, o entra solo la primera.
  const varios = pregunta || amigoRepetido(nombresSinJuntar(texto)) ? [] : variasPorResponder(texto);
  const afuera = pregunta ? "" : loQueQuedaAfuera(texto, L, varios);
  let dice = pregunta ? L.pegPregunta(corto(pregunta.despues), corto(pregunta.antes)) : abriendo || afuera || falta || loDemas(texto, L);
  if (por === "tecla") {
    // La pregunta se queda solo si sigue siendo esa: con el ejemplo o la cuenta de antes, el toque respondería otra cosa.
    const sigue = preguntados.length ? dice === linea.textContent && si === botonSi.textContent : linea.textContent && dice && numeros?.style.display === "none";
    if (sigue) return;
    dice = "";
  }
  preguntados = !dice ? [] : pregunta ? pregunta.renglones : varios;
  // Mientras se pregunta por la coma, la pregunta por los números espera. Con esa a la vista, espera lo demás.
  pintarPreguntaDeNumeros();
  if (!abriendo && !preguntados.length && numeros && numeros.style.display !== "none") dice = "";
  urge = !!dice && (!!pregunta || !!afuera);
  // Sin nada que separar no se ofrece: el toque no haría nada.
  const separa = (): boolean => separado(ta.value) !== ta.value;
  // «Flores - Paz - Asociados»: el botón solo no se entiende, y se dice cómo entra.
  const junto = por !== "tecla" && !dice && unRenglonDeVarias(texto) && separa();
  if (junto) dice = textosDeListaPegada().unaSola;
  if (linea.textContent !== dice) linea.textContent = dice;
  const varias = $("lista-cuidado-varias");
  const [conComas] = dice ? conVariasComas(sinLosDejados(texto)) : [];
  varias.hidden = !(junto || ((dice && varios.length > 0) || (pregunta && puedenSerVarias(preguntados, texto)) || (conComas && dice === L.pegVariasComas(corto(conComas)))) && separa());
  varias.textContent = varias.hidden ? "" : textosDeListaPegada().varias;
  caja.hidden = !dice && deshacer === null && varias.hidden;
  $("lista-cuidado-no").hidden = !preguntados.length;
  botonSi.hidden = !preguntados.length || !pregunta;
  // Los botones escondidos quedan sin texto: la región se lee entera.
  botonSi.textContent = botonSi.hidden ? "" : si;
  // Al lado de Son varias personas, un No solo parecía decir «son dos»: dice quién queda.
  const de = textosDeListaPegada();
  $("lista-cuidado-no").textContent = varias.hidden || !preguntados.length ? t("pegNo") : preguntados.length > 1 ? de.soloLosPrimeros : de.soloAntes(corto(pregunta?.antes ?? nombresSinJuntar(varios[0] ?? "")[0] ?? ""));
  const cifras = dice && dice === afuera && !amigoRepetido(nombresSinJuntar(texto)) ? muyCortos(texto).cuales.filter((c) => /^\d$/.test(c)) : [];
  const ceros = $("lista-cuidado-ceros");
  ceros.hidden = !cifras.length;
  ceros.textContent = ceros.hidden ? "" : t("pegCeros").replace("{n}", listaDeNombres(cifras.slice(0, 3).map((c) => `0${c}`)));
  ponerAviso();
  pintarResumen();
}

/** Lo que no cambia quién entra: un repetido o, si no hay, lo que sigue a una coma. Calla si la nota de arriba ya dice algo. */
function loDemas(texto: string, L: Dict): string {
  if (aviso?.(L)) return "";
  return juntar(avisosDeRepetidos(texto, true), L) || (conTextoTrasLaComa(sinLosDejados(texto)).length ? t("pegTrasComa") : "");
}

/** La carga en curso se agrega a quienes ya están: se pegó con la lista empezada. */
let sumaLoPegado = false;

/**
 * Lo pegado, con cada nombre en su renglón si venían varios en uno (`lista-pegada.ts`). En medio de un renglón ya escrito queda
 * tal cual: ahí se está corrigiendo un nombre.
 */
function enSusRenglones(ta: HTMLTextAreaElement, crudo: string): string {
  const antes = ta.value[ta.selectionStart - 1] ?? "\n", despues = ta.value[ta.selectionEnd] ?? "\n";
  const van = antes !== "\n" && despues !== "\n" ? crudo : enRenglones(crudo);
  sacadoAlPegar = rotuloSacado(crudo, van);
  return van;
}

/** ¿Lo pegado se muestra en la ventana de importar antes de sumarlo? Una tabla, un chat, o un texto con algo que no parece un nombre. */
function seMuestraAntes(text: string): boolean {
  const { texto, tabla } = leerLista(text);
  return tabla !== null || paraElegir(parseTable(texto), texto);
}

/** Con gente ya cargada, «Apellido, Nombre» y «Nombre, 3» entran al cuadro como están: lo que falta saber se pregunta debajo. Solo con comas: con tabuladores, punto y coma o comillas es una planilla, y entra por donde entra un archivo. */
function sePreguntaDebajo(crudo: string): boolean {
  if (/[\t;"]/.test(crudo)) return false;
  const { texto, tabla } = leerLista(crudo), t = parseTable(texto);
  if (!t || tabla) return false;
  if (textoDeParticipaciones(t) !== null) return true;
  // «Paz, Ana» encima de «Los Tigres, 5to» no es un encabezado.
  if ((t.headerDetected && t.columns.some(esEncabezado)) || t.columns.length !== (t.partes ? 3 : 2)) return false;
  // Se pregunta por todos, o por alguno si la ventana no preguntaría: «de la Cruz, Juan» también es un apellido con su nombre.
  const preguntan = comasPorJuntar(texto).renglones.length, conDos = t.rows.filter((r) => (r[0] ?? "").trim() && (r[1] ?? "").trim()).length;
  return t.partes ? preguntan >= conDos : preguntan > 0 && t.rows.filter((r) => /\p{L}/u.test(r[0] ?? "")).length * 2 > t.rows.length;
}

/**
 * Issue 624: después de Cambiar lista, con el cuadro como lo dejó y dos nombres o más, lo pegado es otra lista. Se carga como
 * un archivo (`loadFile`, con la ventana de importar si es una tabla), y `setListGuardando` la pone en lugar de la de quienes
 * quedaban, con la vuelta atrás a la vista (`lista-nueva.ts`). Devuelve si la tomó.
 */
function pegarComoOtraLista(ta: HTMLTextAreaElement, text: string): boolean {
  if (!reemplazaLaLista(ta.value, text)) return false;
  origenArchivo = "paste";
  loadFile(text, "");
  return true;
}

/**
 * Issue 644: después de Cambiar lista, con el cuadro ya tocado (una letra, un nombre suelto), una lista de dos nombres o más
 * se suma a la de quienes quedaban. Puede ser a propósito y no se cambia, pero no pasa callado: el aviso de arriba del cuadro
 * lo dice, con cómo usar solo la lista nueva. Se mira antes de pegar. Devuelve ese aviso, o null si no hace falta: sin la nota
 * de Cambiar lista, sin nadie de los que quedaban en el cuadro, con algo marcado (lo pegado reemplaza lo marcado) o con menos
 * de dos nombres que de verdad entran: quien ya estaba en el cuadro no se suma, y eso lo dice el aviso de repetidos.
 */
function avisoSiSumaALaQueQuedo(ta: HTMLTextAreaElement, pegar: string): ((L: Dict) => string) | null {
  const otra = document.getElementById("btn-otra-lista");
  if (!otra || otra.style.display === "none" || !quedaAlguienDeCambiar(ta.value)) return null;
  if (ta.selectionStart !== ta.selectionEnd) return null;
  const n = sumarALaLista(ta.value, pegar).sumados;
  return n >= 2 ? (L: Dict) => L.sumadosALaQueQuedo(n) : null;
}

/**
 * Pegar una tabla entera es lo mismo que subirla: abre la ventana de importar.
 * Si es toda la lista (el cuadro vacío, o todo marcado), queda en su lugar. Con la lista empezada se suma al final. Devuelve si
 * la tomó.
 */
function pegarTabla(ta: HTMLTextAreaElement, text: string): boolean {
  const toda = !ta.value.trim() || (ta.selectionStart === 0 && ta.selectionEnd === ta.value.length);
  if (toda ? !seMuestraAntes(text) && dropListHeader(text).header === null : ta.selectionStart !== ta.selectionEnd || !seMuestraAntes(text) || sePreguntaDebajo(text)) return false;
  origenArchivo = "paste";
  loadFile(text, "", !toda);
  return true;
}

/**
 * Lo pegado, sin los caracteres que no se ven ni la numeración de una lista de
 * WhatsApp, y lo que hay que avisar de eso. Una lista pegada al final de otra
 * empieza en un renglón nuevo: si no, el primer nombre se pegaba al último
 * ("Luis MamaniCarla Flores").
 */
function limpiarPegado(ta: HTMLTextAreaElement, text: string): { pegar: string; avisos: Array<(L: Dict) => string> } {
  olvidarLaDeAntes();
  // El encabezado de una columna copiada no es una persona, tampoco con la lista empezada.
  const columna = dropListHeader(text), header = columna.text.trim() ? columna.header : null;
  const limpio = stripInvisiblesByLine(header === null ? text : columna.text);
  const num = quitarNumeracion(limpio.text);
  // Al final de un renglón con alguien escrito, lo pegado empieza en el siguiente. Y delante de alguien, termina en el suyo.
  const van = sinDibujos(num.text, ta.value.slice(0, ta.selectionStart) + ta.value.slice(ta.selectionEnd)), varios = /\n/.test(van.trim());
  const renglon = ta.value.slice(ta.value.lastIndexOf("\n", ta.selectionStart - 1) + 1, ta.selectionStart);
  const resto = ta.value[ta.selectionEnd] ?? "\n";
  const pegar = !varios ? van : resto === "\n" && renglon.trim() ? `\n${van}` : resto !== "\n" && !renglon.trim() && !van.endsWith("\n") ? `${van}\n` : van;
  return { pegar, avisos: [...loSacado(elSacado()), ...(header === null ? [] : [(L: Dict) => L.impHeaderOut(stripInvisibles(header))]), ...(limpio.lines ? [(L: Dict) => L.impInvisibles(limpio.lines)] : []), ...avisosDeNumeracion(num)] };
}

/** El texto del portapapeles, si el navegador lo da. Sin permiso, sin portapapeles o con un error: null. */
async function leerPortapapeles(): Promise<string | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) return null;
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/**
 * Escribe lo pegado, ya limpio, donde estaba el cursor. Con `execCommand`
 * queda en el historial del cuadro y se deshace con Ctrl+Z, como cualquier
 * pegar; donde no existe, se escribe a mano y se avisa del cambio igual.
 */
function insertar(ta: HTMLTextAreaElement, text: string, conFoco = true): void {
  const plano = text.replace(/\r\n?/g, "\n");
  if (conFoco) {
    ta.focus();
    // Solo con el foco en el cuadro: si no lo tomó (un toque que ya pasó), `execCommand` escribiría en otro lado.
    if (document.activeElement === ta && document.execCommand("insertText", false, plano)) return;
  }
  ta.setRangeText(plano, ta.selectionStart, ta.selectionEnd, "end");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Una pantalla táctil: el foco en un cuadro de texto abre el teclado. */
const tactil = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/* ------------------------------------------------ varias participaciones */

/**
 * ¿Los modos están a la vista? Con la bandera de construcción o con `?modo=` en la dirección. Sin las dos
 * cosas no hay botón, ni panel, ni pregunta: la herramienta de siempre.
 */
const variasALaVista = (): boolean => modesVisible();

/** El texto gris del cuadro vacío: tres nombres de ejemplo, uno por renglón. Las veces se eligen tocando. */
const refreshPlaceholder = (): void => {
  const ta = document.getElementById("ta") as HTMLTextAreaElement | null;
  // Con la mesa por momentos armada, uno corto. Al armarla y al desarmarla lo pone ella (`momentos/momentos.ts`).
  if (ta) ta.placeholder = t(laMesaManda() ? "momCuadroVacio" : "placeholder");
};

/** ¿El panel de contadores está abierto? Lo abren el botón de debajo de la cuenta y el «Sí» de la pregunta. */
let panelAbierto = false;

/** La lista exacta a la que ya se le dijo que no a usar sus números: por esa lista no se pregunta de nuevo. */
let listaSinUsarNumeros = "";

/** Quiénes pasaron del máximo al usar los números de una lista pegada, para decirlo en una línea del panel. */
let quedaronEnElTope: string[] = [];

/** Una lista de nombres en palabras: los primeros y cuántos más. La «y» la pone la propia lista. */
const listaDeNombres = (nombres: readonly string[]): string => {
  const mas = nombres.length - 3;
  return new Intl.ListFormat(getLang() === "es" ? "es" : "en", { type: "conjunction" }).format(
    mas > 0 ? [...nombres.slice(0, 3), t("fotoMasNombres").replace("{n}", String(mas))] : [...nombres],
  );
};

/** Los números que una lista ya trae al lado de los nombres: una sola coma y un entero de 1 en adelante. */
function numerosDeLaLista(texto: string): Array<{ nombre: string; n: number }> {
  const salida: Array<{ nombre: string; n: number }> = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (!terminaEnNumero(linea)) continue;
    const nombre = (linea.split(",")[0] ?? "").trim();
    const n = Number(linea.slice(linea.lastIndexOf(",") + 1).trim());
    if (nombre.length >= 2 && Number.isInteger(n) && n >= 1) salida.push({ nombre, n });
  }
  return salida;
}

/**
 * ¿Esos números pueden ser las veces que participa cada uno? Solo si todos los números pegados están entre 1 y el máximo
 * por persona (10). Una lista con edades, mesas o números de socio trae alguno más grande, y ahí no se pregunta nada: la
 * pregunta es para quien de verdad pegó las veces que participa cada uno.
 */
function sonVecesQueParticipa(texto: string): boolean {
  const pegados = texto
    .split(/\r?\n/)
    .filter(terminaEnNumero)
    .map((linea) => Number(linea.slice(linea.lastIndexOf(",") + 1).trim()));
  return pegados.length > 0 && pegados.every((n) => Number.isInteger(n) && n >= 1 && n <= TOPE_POR_PERSONA);
}

/**
 * Pinta todo lo del modo: la pregunta por los números que ya trae la lista, el botón que abre el panel y,
 * si está abierto, el panel entero. Lo llama `renderNames`, así que cualquier cambio del cuadro (tocar un
 * contador, editar a mano, cambiar de idioma o de modo) lo deja al día.
 */
function pintarVarias(): void {
  pintarPreguntaDeNumeros();
  const boton = document.getElementById("btn-varias") as HTMLButtonElement | null;
  const panel = document.getElementById("varias-panel");
  if (!boton || !panel) return;
  // En un Amigo secreto cada persona va una vez: varias participaciones harían que alguien se regale a sí mismo.
  const puede = variasALaVista() && !listaCerrada() && parseNames().length >= 2 && !modoAmigoActivo();
  const turnos = modoTurnosActivo();
  boton.hidden = !puede;
  boton.textContent = t(turnos ? "partAbrirTurnos" : "partAbrir");
  boton.setAttribute("aria-expanded", String(puede && panelAbierto));
  panel.hidden = !(puede && panelAbierto);
  // Mientras está abierto ocupa el lugar de la lista (ficha.css).
  document.getElementById("sec-participants")?.classList.toggle("viendo-veces", puede && panelAbierto);
  if (!puede || !panelAbierto) return;
  const titulo = document.getElementById("varias-titulo");
  if (titulo) titulo.textContent = t(turnos ? "partTituloTurnos" : "partTitulo");
  const personas = personasDelCuadro($<HTMLTextAreaElement>("ta").value);
  const cuenta = contar(parseNames());
  const elCuenta = document.getElementById("varias-cuenta");
  // Con todos en una, los dos números son iguales y no dicen nada: la cuenta sale cuando alguien tiene más.
  if (elCuenta) elCuenta.hidden = cuenta.participaciones <= cuenta.personas;
  if (elCuenta) elCuenta.textContent = cuenta.participaciones <= cuenta.personas ? "" : turnos ? T[getLang()].partCuentaTurnos(cuenta.personas, cuenta.participaciones) : T[getLang()].partCuenta(cuenta.personas, cuenta.participaciones);
  const elTope = document.getElementById("varias-tope");
  if (elTope) {
    const enElTope = quedaronEnElTope.filter((nombre) => personas.some((p) => p.nombre === nombre && p.veces >= TOPE_POR_PERSONA));
    elTope.textContent = enElTope.length ? T[getLang()].partTopeAviso(listaDeNombres(enElTope), enElTope.length > 1) : "";
    elTope.hidden = !enElTope.length;
  }
  const buscar = document.getElementById("varias-buscar-fila");
  if (buscar) buscar.hidden = personas.length <= 10;
  pintarFilasDelPanel(personas);
}

/**
 * Las filas del panel: una por persona, con su contador para tocar. Con más de diez personas el buscador
 * filtra por lo que se escribe, sin tocar el cuadro.
 */
function pintarFilasDelPanel(personas = personasDelCuadro($<HTMLTextAreaElement>("ta").value)): void {
  const lista = document.getElementById("varias-lista");
  if (!lista) return;
  const buscado = filtroDeBusqueda($<HTMLInputElement>("varias-buscar").value ?? "");
  const visibles = buscado ? personas.filter((p) => buscado(p.nombre)) : personas;
  const turnos = modoTurnosActivo();
  lista.textContent = "";
  for (const p of visibles) {
    const fila = document.createElement("div");
    fila.className = "varias-fila";
    const nombre = document.createElement("span");
    nombre.className = "varias-nombre";
    nombre.textContent = p.nombre;
    if (conLaBandera()) {
      // En la ventana de la mesa por momentos, cada persona con el mismo dibujo que en la hoja.
      nombre.prepend(dibujoDeLaHoja(p.nombre));
    }
    const control = document.createElement("span");
    control.className = "varias-control";
    const menos = document.createElement("button");
    menos.type = "button";
    menos.className = "varias-menos";
    menos.dataset.ico = "menos";
    menos.dataset.persona = p.nombre;
    menos.setAttribute("aria-label", t(turnos ? "partQuitarTurno" : "partQuitar").replace("{nombre}", p.nombre));
    menos.disabled = p.veces <= 1 || listaCerrada();
    menos.addEventListener("click", () => cambiarVeces(p.nombre, p.veces - 1, "menos"));
    const numero = document.createElement("span");
    numero.className = p.veces > 1 ? "varias-num varias" : "varias-num";
    const cifra = document.createElement("b");
    cifra.textContent = String(p.veces);
    numero.append(cifra);
    if (p.veces >= TOPE_POR_PERSONA) {
      const maximo = document.createElement("small");
      maximo.textContent = t("partMax");
      numero.append(maximo);
    }
    const mas = document.createElement("button");
    mas.type = "button";
    mas.className = "varias-mas";
    mas.dataset.ico = "mas";
    mas.dataset.persona = p.nombre;
    mas.setAttribute("aria-label", t(turnos ? "partSumarTurno" : "partSumar").replace("{nombre}", p.nombre));
    mas.disabled = p.veces >= TOPE_POR_PERSONA || listaCerrada();
    mas.addEventListener("click", () => cambiarVeces(p.nombre, p.veces + 1, "mas"));
    control.append(menos, numero, mas);
    fila.append(nombre, control);
    lista.append(fila);
  }
  vestirCaras(lista, () => personas.map((p) => p.nombre));
  const sin = document.getElementById("varias-sin");
  if (sin) sin.hidden = visibles.length > 0;
}

/** Un toque en el contador: reescribe el cuadro en el acto y el foco vuelve al mismo botón. */
function cambiarVeces(persona: string, veces: number, lado: "mas" | "menos"): void {
  // Reescribir los renglones junta a quienes comparten lo de antes de la coma: primero se responde esa pregunta.
  if (listaCerrada() || faltaResponderLasComas()) return;
  const ta = $<HTMLTextAreaElement>("ta");
  const nuevo = ponerParticipaciones(ta.value, persona, veces);
  if (nuevo === ta.value) return;
  reemplazar(ta, nuevo);
  // El panel se repintó con el cuadro nuevo: el botón tocado es otro elemento, y el foco vuelve a él.
  const botones = [...document.querySelectorAll<HTMLButtonElement>("#varias-lista button")];
  const mismo = botones.find((b) => b.dataset.persona === persona && b.classList.contains(lado === "mas" ? "varias-mas" : "varias-menos"));
  const otro = botones.find((b) => b.dataset.persona === persona);
  (mismo && !mismo.disabled ? mismo : otro)?.focus();
}

/**
 * La pregunta de debajo del cuadro: una lista pegada que ya trae un número al lado de los nombres puede ser
 * las veces que participa cada uno, o la edad o la mesa. Por eso se pregunta y no se cambia nada hasta que
 * la persona responde. Con «No» no se pregunta de nuevo por esa misma lista.
 */
function pintarPreguntaDeNumeros(): void {
  const aviso = document.getElementById("participaciones-aviso");
  if (!aviso) return;
  const texto = $<HTMLTextAreaElement>("ta").value;
  // Mientras se pregunta por la coma tampoco: se responde de a una.
  // En un Amigo secreto tampoco se pregunta: un número al lado del nombre no puede ser cuántas veces participa.
  const sePregunta = !preguntados.length && variasALaVista() && !listaCerrada() && !modoAmigoActivo() && texto !== listaSinUsarNumeros;
  const numeros = sePregunta && sonVecesQueParticipa(texto) ? numerosDeLaLista(texto) : [];
  aviso.style.display = numeros.length ? "" : "none";
  if (!numeros.length) return;
  const pregunta = document.getElementById("part-pregunta-texto");
  if (pregunta) pregunta.textContent = T[getLang()].partPregunta(numeros.length);
}

/**
 * «Sí, usarlos»: los números de la lista pasan a ser una línea por participación, con el máximo de siempre
 * por persona, y el panel se abre para que se vea cómo quedó. Quién pasó del máximo queda dicho arriba del
 * panel, en una sola línea.
 */
function usarNumerosDeLaLista(): void {
  if (listaCerrada() || faltaResponderLasComas()) return;
  const ta = $<HTMLTextAreaElement>("ta");
  const numeros = numerosDeLaLista(ta.value);
  if (!numeros.length) return;
  const totales = new Map<string, number>();
  for (const { nombre, n } of numeros) totales.set(nombre, (totales.get(nombre) ?? 0) + n);
  quedaronEnElTope = [...totales.entries()].filter(([, total]) => total > TOPE_POR_PERSONA).map(([nombre]) => nombre);
  // Cada número se corta al máximo antes de repartir: `repartir` suma los repetidos y vuelve a cortar por persona.
  const repartido = repartir(ajustarAlTope(ta.value));
  panelAbierto = true;
  // El panel vive en Más opciones: se abre para que se vea cómo quedó.
  const opciones = document.getElementById("mas-opciones");
  if (opciones instanceof HTMLDetailsElement) opciones.open = true;
  if (repartido !== null && repartido !== ta.value) reemplazar(ta, repartido);
  else pintarVarias();
  // Aplicados, los parecidos se siguen diciendo: «ana quispe» y «Ana Quispe» quedan como dos personas.
  const [par] = parecidos([...new Set(parseNames().map(nombreDePersona))]);
  if (par) avisar((L) => L.pegParecidos(par[0], par[1]));
}

/**
 * Reemplaza todo el texto del cuadro, deshacible con Ctrl+Z como cualquier pegar (ver `insertar`): se marca todo
 * y se escribe encima con `execCommand`, que lo deja en el historial del cuadro.
 */
function reemplazar(ta: HTMLTextAreaElement, text: string): void {
  const plano = text.replace(/\r\n?/g, "\n");
  ta.focus();
  ta.setSelectionRange(0, ta.value.length);
  // Solo con el foco en el cuadro: si no lo tomó, `execCommand` escribiría en otro lado. Donde no existe, se escribe a mano.
  if (document.activeElement === ta && typeof document.execCommand === "function" && document.execCommand("insertText", false, plano)) return;
  ta.setRangeText(plano, 0, ta.value.length, "end");
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Lo que eligió en la ventana, al texto, con un resumen para volver a abrirla. Con `otraVez` se editó la selección del
 * mismo archivo: la lista que se puede recuperar sigue siendo la de antes del archivo.
 */
function apply(r: ImportResult, otraVez = false): void {
  if (listaCerrada()) return;
  lastResult = r;
  setListGuardando(r.names.join("\n"), false, otraVez);
  // Un archivo de Luma se reconoce aunque se haya subido o pegado por otro lado.
  anotarOrigen(r.source === "luma" ? "luma" : origenArchivo, true);
  proponerEvento(r.source === "luma" ? imported?.table : undefined);
  showSummary();
  // `setList` calla los avisos: cuántos se sumaron y el de los invisibles van después.
  const partes = [...avisoDeSumados(), ...(r.invisibles ? [(L: Dict) => L.impInvisibles(r.invisibles)] : [])];
  if (partes.length) avisar((L) => juntar(partes, L));
  // Lo que vino de un texto trae sus comas, y por ellas se pregunta como con cualquier lista pegada.
  if (r.names.some((n) => n.includes(","))) {
    tecleando = false;
    pintarCuidado("nuevo");
    acercarLaPregunta();
  }
}

/** En un celular la pregunta de debajo del cuadro queda más abajo que la pantalla. Después de que la ventana devuelva el foco. */
function acercarLaPregunta(): void {
  window.setTimeout(() => {
    const caja = typeof document === "undefined" ? null : document.getElementById("lista-cuidado");
    if (caja && !caja.hidden) caja.scrollIntoView?.({ block: "center" });
  });
}

/**
 * Cuántos nombres sumó el último archivo a la lista que había (`sumarALaLista`), o `null` si la reemplazó. Lo dice el aviso de
 * arriba del cuadro una sola vez: "Se sumaron 12 nombres".
 */
let sumados: number | null = null;
/** Cuántos nombres sacó de la lista editar la selección del mismo archivo (los que se destildaron), o `null`. */
let sacados: number | null = null;
/** Quiénes de lo que se pegó ya estaban en la lista: entran una vez, y se dice. */
let estaban: string[] = [];
/** A quiénes sumó a la lista la última carga de un archivo con la herramienta por momentos: es lo que cambia al editar su selección. */
let traidos: Set<string> = new Set();
/** Los números de una sola cifra que trajo esa carga: no cuentan como nombres, pero al destildarlos también salen de la hoja. */
let cifrasTraidas: Set<string> = new Set();

function avisoDeSumados(): Array<(L: Dict) => string> {
  const n = sumados;
  const s = sacados;
  const ya = estaban;
  sumados = null;
  sacados = null;
  estaban = [];
  const partes: Array<(L: Dict) => string> = [];
  // Quien ya estaba se nombra. Si no se sumó nadie, eso ya lo dice.
  const repite = (L: Dict): string => (n && ya.length ? `. ${L.pegIguales(ya.length, ya.length === 1 ? corto(ya[0] ?? "") : undefined)}` : "");
  if (n !== null) partes.push((L) => (n === 0 ? String(L.momSumadosNinguno) : n === 1 ? String(L.momSumadoUno) : String(L.momSumados).replace("{n}", String(n))) + repite(L));
  if (s !== null && s > 0) partes.push((L) => (s === 1 ? String(L.momSacadoUno) : String(L.momSacados).replace("{n}", String(s))));
  return partes;
}

/** La lista que había en el cuadro antes de que un archivo la reemplazara, o null si no hay ninguna que devolver. */
let pisada: string | null = null;

/**
 * Pone en el cuadro lo que trajo un archivo (o una tabla pegada sobre toda la lista), y si había otra lista escrita deja a
 * la vista Recuperar la lista anterior. El texto lo pone el código: Ctrl+Z no lo devolvía, y en el celular no hay.
 */
function setListGuardando(text: string, clearSummary = true, mismaAnterior = false): void {
  const ta = $<HTMLTextAreaElement>("ta");
  // Una carga nueva (no la edición de la anterior) empieza su cuenta de a quiénes trajo: es lo que editar su selección saca.
  if (!mismaAnterior) traidos = new Set();
  const cifrasDeAntes = mismaAnterior ? cifrasTraidas : new Set<string>();
  cifrasTraidas = new Set();
  if (!mismaAnterior) sumoALaQueQuedo = false;
  // Issue 644: la carga anterior se sumó a la lista que dejó Cambiar lista. Editar su selección cambia solo lo que trajo.
  if (mismaAnterior && sumoALaQueQuedo && !listaCerrada()) {
    cambiarLoQueSumo(ta, text, clearSummary);
    return;
  }
  // Issue 624: con el cuadro como lo dejó Cambiar lista, una lista de dos nombres o más (pegada o subida) reemplaza a la de
  // quienes quedaban, y la línea de junto al cuadro lo dice con Recuperar la anterior. Un solo nombre se suma al final, como
  // si se lo pegara, y la nota de Cambiar lista sigue. Va antes que la suma de los momentos: es el caso de una lista nueva.
  if (!mismaAnterior && !listaCerrada() && sigueComoLoDejoCambiar(ta.value)) {
    // Con la herramienta por momentos, lo que trajo esta carga: así editar su selección después saca a quien se destilda.
    if (cargaQueSuma() && origenArchivo !== "paste") {
      traidos = clavesDeLaLista(text);
      cifrasTraidas = new Set(cifrasSueltas("", text));
    }
    if (reemplazaLaLista(ta.value, text)) {
      apartarLaDeCambiar();
      // Lo apartado se queda para Recuperar la anterior.
      sinSoltarElCambio(() => setList(text, clearSummary));
      mostrarListaNueva(true);
    } else if (!ta.value.trim()) {
      // Ganaron todos y el cuadro quedó vacío: la lista entra como cualquier otra, y la nota con Devolver a la lista sigue.
      traidos = clavesDeLaLista(text);
      sumoALaQueQuedo = true;
      setList(text, clearSummary, true);
    } else {
      // Lo que trae esta carga, antes de sumarlo: editar su selección cambia eso y nada más (`cambiarLoQueSumo`).
      traidos = nuevosPara(ta.value, text);
      sumoALaQueQuedo = true;
      ta.setSelectionRange(ta.value.length, ta.value.length);
      insertar(ta, ta.value && !ta.value.endsWith("\n") ? `\n${text}` : text, false);
    }
    return;
  }
  // Editar la selección del mismo archivo sigue siendo la lista nueva: la vuelta atrás queda a la vista.
  const seguiaLaNueva = mismaAnterior && listaNuevaALaVista();
  // Con la herramienta por momentos, Agregar más suma y nunca pisa: el archivo se agrega a los nombres que ya había, sin
  // repetir a nadie (`momentos/sumar-lista.ts`). Recuperar la lista anterior sigue sirviendo para deshacerlo. Una tabla pegada
  // sobre toda la lista marcada no es un archivo: quien la pegó eligió reemplazar. Sin la bandera, `suma` es siempre falso.
  const suma = sumaLoPegado || (cargaQueSuma() && origenArchivo !== "paste");
  // Volver a editar la selección del mismo archivo trabaja sobre lo que hay ahora en el cuadro: sale lo que esa carga había
  // sumado y entra la selección nueva. Así destildar a alguien lo saca, y nunca se borra a quien estaba antes del archivo ni lo
  // que se escribió a mano después (#626, partes 7 y 8).
  const antes = mismaAnterior && !suma ? pisada : ta.value;
  // La lista que se puede recuperar es la de antes del archivo: editar la selección no la cambia. `setList` la olvida.
  const deAntesDelArchivo = mismaAnterior && suma ? pisada : null;
  sumados = null;
  sacados = null;
  estaban = [];
  let poner = text;
  if (suma) {
    // Sale solo quien trajo esa carga y ya no está elegido: quien sigue elegido queda en su lugar.
    const previos = mismaAnterior ? traidos : new Set<string>();
    const elegidos = clavesDeLaLista(text);
    const sacada = quitarDeLaLista(antes ?? "", new Set([...previos].filter((n) => !elegidos.has(n))));
    const cifrasElegidas = new Set(cifrasSueltas("", text));
    const sinCifras = quitarCifras(sacada.texto, new Set([...cifrasDeAntes].filter((c) => !cifrasElegidas.has(c))));
    const base = sinCifras.texto;
    const nuevos = nuevosPara(base, text);
    traidos = new Set([...[...previos].filter((n) => elegidos.has(n)), ...nuevos]);
    // Los números del 1 al 9, solos, todavía no entran como nombres: van igual a la hoja, y el aviso de debajo ofrece el arreglo.
    const sueltas = cifrasSueltas(base, text);
    cifrasTraidas = new Set([...[...cifrasDeAntes].filter((c) => cifrasElegidas.has(c)), ...sueltas]);
    if (base.trim()) {
      poner = sumarALaLista(base, text).texto;
      const ya = new Set(canonicalList(base)), entraron = new Set(canonicalList(poner.slice(base.trimEnd().length)));
      // Quien ya vino en esta misma carga y sigue elegido no es un repetido.
      const deEstaCarga = new Set(canonicalList([...previos].join("\n")));
      if (sumaLoPegado) estaban = canonicalList(text).filter((n) => ya.has(n) && !entraron.has(n) && !deEstaCarga.has(n));
    }
    if (base.trim() && sueltas.length > 0) poner = `${poner.trimEnd()}\n${sueltas.join("\n")}`;
    if (antes?.trim()) {
      // Lo que cambió de verdad: quien entra y no estaba, y quien se destildó.
      const entran = [...nuevos].filter((n) => !previos.has(n)).length;
      // Como los cuenta la lista que se sella: por «Mamani, Rosa», con «Mamani, Juan» ya adentro, todavía se está preguntando.
      sumados = Math.min(entran, canonicalList(poner).length - canonicalList(base).length);
      const salieron = sacada.quitados + sinCifras.quitados;
      if (salieron > 0) sacados = salieron;
      if (sumados === 0 && (sacados !== null || sueltas.length > 0 || entran > 0)) sumados = null;
    }
  }
  if (seguiaLaNueva) sinSoltarElCambio(() => setList(poner, clearSummary));
  else setList(poner, clearSummary);
  if (seguiaLaNueva) mostrarListaNueva(true);
  if (listaCerrada() || !antes?.trim()) return;
  // Editar la selección de un archivo que entró en un cuadro vacío: antes del archivo no había ninguna lista que recuperar.
  if (mismaAnterior && suma && deAntesDelArchivo === null) return;
  if (antes === ta.value && deAntesDelArchivo === null) return;
  pisada = deAntesDelArchivo ?? antes;
  const boton = $("btn-recuperar");
  boton.style.display = "";
  // Subir CSV está más abajo que el cuadro: sin acercarlo, ni el botón ni la lista nueva quedaban a la vista. Después de
  // que la ventana de importar devuelva el foco, que también mueve la página.
  window.setTimeout(() => {
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    boton.scrollIntoView?.({ behavior: quieto ? "auto" : "smooth", block: "center" });
  });
}

/** Issue 644: la última carga se sumó a la lista que dejó Cambiar lista (`setListGuardando`), con lo que trajo en `traidos`. */
let sumoALaQueQuedo = false;

/**
 * Issue 644: volver a editar la selección de una carga que se sumó a la lista que dejó Cambiar lista. Antes ponía la selección
 * sola en el cuadro: borraba a quienes quedaban y la nota con Devolver a la lista, sin Recuperar. Ahora sale solo quien trajo esa
 * carga y ya no está elegido, entra la selección nueva al final, y lo demás queda: quienes quedaban, lo escrito a mano y la nota.
 */
function cambiarLoQueSumo(ta: HTMLTextAreaElement, textoElegido: string, clearSummary: boolean): void {
  const text = sinLosQueSacaron(ta.value, textoElegido);
  const previos = traidos;
  const elegidos = clavesDeLaLista(text);
  const sacada = quitarDeLaLista(ta.value, new Set([...previos].filter((n) => !elegidos.has(n))));
  const nuevos = nuevosPara(sacada.texto, text);
  traidos = new Set([...[...previos].filter((n) => elegidos.has(n)), ...nuevos]);
  const entran = [...nuevos].filter((n) => !previos.has(n)).length;
  const queda = sumarALaLista(sacada.texto, text);
  sumados = Math.min(entran, queda.sumados) || null;
  sacados = sacada.quitados > 0 ? sacada.quitados : null;
  // Como escribirlo a mano: la nota de Cambiar lista con Devolver a la lista sigue.
  setList(sacada.texto.trim() ? queda.texto : text, clearSummary, true);
}

/**
 * Issue 644: la selección sin quien ya ganó, lo trajo esta carga y ya no está en el cuadro: se sacó con Sacar de la lista (o a
 * mano). Volver a confirmar la selección no lo vuelve a meter sin aviso. Quien ganó y la carga no había traído entra como siempre,
 * y la línea de quienes ya ganaron lo dice con Sacar de la lista.
 */
function sinLosQueSacaron(cuadro: string, seleccion: string): string {
  const estan = clavesDeLaLista(cuadro);
  const fuera = new Set([...traidos].filter((n) => !estan.has(n) && ganaronYEstan(canonicalList(n)).length > 0));
  if (!fuera.size) return seleccion;
  return seleccion
    .split(/\r?\n/)
    .filter((renglon) => {
      const clave = claveDelRenglon(renglon);
      return clave === undefined || !fuera.has(clave);
    })
    .join("\n");
}

/** Vuelve a la lista que pisó un archivo. Devuelve si había una: si no, el botón es el de la lista del sorteo anterior (`draw.ts`). */
export function recuperarLaPisada(): boolean {
  if (pisada === null || listaCerrada()) return false;
  setList(pisada);
  enfocarLaTecla();
  return true;
}

function showSummary(): void {
  if (!lastResult) return;
  const L = T[getLang()];
  const r = lastResult;
  // Las filas que no se pudieron leer siguen a la vista después de cerrar la ventana.
  $("csv-note").textContent = L.impSummary(r.source ?? (r.pegado ? "pegado" : "archivo"), r.picked, r.total, r.mode, r.hand) +
    (r.skipped ? `, ${L.impSkippedShort(r.skipped)}` : "");
  $("csv-pick").style.display = "";
}

/**
 * Lo que pasó con lo último que se cargó y no se ve en la lista: un archivo
 * sin nombres que no se usó, o el encabezado que quedó afuera. Se guarda como
 * función del idioma para volver a escribirlo si cambia.
 */
let aviso: ((L: Dict) => string) | null = null;

function avisar(texto: (L: Dict) => string): void {
  aviso = texto;
  avisoFirme = false;
  ponerAviso();
}

/**
 * Issue 644: el aviso de que lo pegado se sumó a la lista que dejó Cambiar lista sale aunque lo de debajo del cuadro urja (una
 * letra suelta que no entra): si no, la suma volvía a pasar callada. Vale hasta el próximo aviso o hasta que se calle.
 */
let avisoFirme = false;

/** Lo pegado, con el aviso de la suma si la hubo (`avisoSiSumaALaQueQuedo`). */
function avisarPegado(avisos: Array<(L: Dict) => string>, suma: ((L: Dict) => string) | null): void {
  avisarCarga(suma ? [...avisos, suma] : avisos);
  if (!suma) return;
  avisoFirme = true;
  ponerAviso();
}

/** Lo que se quiso cargar no entró, y la lista es la de antes: lo de debajo del cuadro calla para que se lea esto. */
function avisarFalla(texto: (L: Dict) => string): void {
  aviso = texto;
  avisoFirme = false;
  falla = true;
  urge = false;
  pintarCuidado("palabras");
  ponerAviso();
}

/** Escribe el aviso de arriba del cuadro con las palabras de ahora. No sale si no dice nada o si lo de debajo urge. */
function ponerAviso(): void {
  const el = document.getElementById("csv-aviso");
  if (!el || !aviso) return;
  const dice = aviso(T[getLang()]);
  if (el.textContent !== dice) el.textContent = dice;
  el.style.display = dice && (!urge || avisoFirme) ? "" : "none";
}

function callarAviso(): void {
  aviso = null;
  avisoFirme = false;
  const el = document.getElementById("csv-aviso");
  if (el) el.style.display = "none";
}

/** Cambió el idioma o el modo: los avisos, con las palabras de ahora. */
function reescribirAviso(): void {
  ponerAviso();
  pintarCuidado("palabras");
}

// El resumen y el aviso se vuelven a escribir al cambiar de idioma.
onLangChange(() => {
  if (lastResult) showSummary();
  reescribirAviso();
});

/**
 * Lo que deja "otro premio" arriba del cuadro (quién salió de la lista y
 * "Recuperar la lista anterior") y el aviso del último archivo valen hasta
 * que la lista cambia.
 */
function quitarAvisos(alEscribir = false): void {
  callarAviso();
  pisada = null;
  deshacer = null;
  // Issue 624: lo que dejó Cambiar lista (`newDraw`), la nota de quiénes salieron con Devolver a la lista y Empezar con
  // otra lista, sigue mientras se escribe o se pega en el cuadro: sumar o sacar nombres no cambia quiénes salieron, y
  // Devolver a la lista los vuelve a poner igual. Se va cuando el código pone otra lista (un archivo, Sacar de la lista).
  const seOfrece = (id: string): boolean => (document.getElementById(id)?.style.display ?? "none") !== "none";
  // Después de Otro sorteo la nota dice cuántos quedan: al escribir ya no es cierto, y se va sola ella.
  const sigueElCambio = alEscribir && (seOfrece("btn-otra-lista") || seOfrece("btn-devolver"));
  const sigueLaNota = sigueElCambio && !quedoDeOtroSorteo();
  for (const id of sigueLaNota ? ["btn-recuperar"] : sigueElCambio ? ["btn-recuperar", "again-note"] : ["again-note", "btn-recuperar", "btn-devolver", "btn-otra-lista"]) {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  }
  // Se usó la lista nueva (`lista-nueva.ts`) sigue mientras se escribe en ella: la vuelta atrás no se va sin aviso. Se va
  // cuando el código pone otra lista, y con ella lo que Cambiar lista guardaba para volver atrás: nada queda escondido.
  if (!alEscribir) {
    mostrarListaNueva(false);
    soltarElCambio();
  }
  // La nota atada al cuadro para el lector de pantalla, mientras se ve.
  const cuadro = document.getElementById("ta");
  if (cuadro && !sigueLaNota && cuadro.getAttribute("aria-describedby") === "again-note") cuadro.removeAttribute("aria-describedby");
  // Issue 644: con la nota escondida, los botones que la llevaban atada en el celular la sueltan.
  if (!sigueLaNota) soltarLaNota();
  // Lo que se le dijo al lector de pantalla sobre la lista de antes ya no vale (`tras-cambiar.ts`).
  callarElCambio();
}

/** Pone una lista en el cuadro. Con la lista cerrada no hace nada: lo que se ve tiene que ser lo que se selló. */
export function setList(text: string, clearSummary = true, comoAMano = false): void {
  if (listaCerrada()) return;
  if (clearSummary) hideSummary();
  // `comoAMano`: el cambio lo pidió la persona sobre esta misma lista (Sacar de la lista, issue 624), y lo de Cambiar lista
  // sigue como si lo hubiera escrito.
  quitarAvisos(comoAMano);
  tecleando = false;
  $<HTMLTextAreaElement>("ta").value = text;
  renderNames();
  guardarPronto();
  pintarCuidado("nuevo");
}

/* ------------------------------------------------------------ el borrador */

/**
 * La lista que se está armando, guardada en esta pestaña hasta que se sella.
 *
 * Entrar con Google es irse del sitio y volver: Pollar hace un redirect de
 * página entera. Y desde el 21 de octubre de 2026 "Sellar" sin cuenta abre la
 * ventana para entrar, así que el camino de la primera vez es pegar la lista,
 * tocar "Sellar", entrar con Google y volver... con el cuadro vacío. Una
 * recarga hacía lo mismo, y con un CSV de Luma había que volver a bajarlo y a
 * elegir "los que vinieron" (buscador de detalles, D03).
 *
 * Se guarda en `sessionStorage`, como `tinkazo.abrir`: vive en esta pestaña,
 * no sale del navegador y se borra al sellar (`freeze.ts`). Lo que se recupera
 * es el texto, el premio y la cantidad de ganadores; la selección del
 * importador no. La demo no guarda ni repone nada.
 */
const BORRADOR = "tinkazo.borrador";
/** La lista que quien atiende elige llevar del stand a la página nueva. Se borra al leerla. */
export const CLAVE_LISTA_STAND = "tinkazo.stand-lista";
let guardarLuego = 0;

/** Si entrar al stand dejó un borrador con nombres, o hay uno que no se puede leer: llevar la lista nueva lo reemplaza y hay que avisarlo. */
export function borradorConNombres(): boolean {
  let guardado: string | null;
  try {
    guardado = sessionStorage.getItem(BORRADOR);
  } catch {
    return false;
  }
  if (guardado === null) return false;
  try {
    const b = JSON.parse(guardado) as { texto?: unknown } | null;
    const texto = b?.texto;
    return typeof texto === "string" && canonicalList(texto).length > 0;
  } catch {
    // Había algo guardado: aunque esté dañado, la lista nueva va a ocupar su lugar.
    return true;
  }
}

/** Guarda ya lo que hay en el cuadro, el premio y la cantidad. Lo llama también la ventana de ingreso, antes de irse a Google. */
export function guardarBorrador(): void {
  escribirBorrador(false);
}

/** Al irse a otra página con un resultado a la vista: vuelven quienes quedan, como con Cambiar la lista. Ni quien ya ganó, ni los premios de ese sorteo. */
export function guardarLosQueQuedan(quedan: readonly string[]): void {
  escribirBorrador(false, quedan);
}

/**
 * Al entrar al stand: lo mismo, también con el cuadro y el premio vacíos. Sin esto, un Cuántos ganan o un modo elegidos
 * antes de pegar la lista se perdían al salir del stand.
 */
export function guardarAntesDelStand(): void {
  escribirBorrador(true);
}

function escribirBorrador(aunVacio: boolean, quedan?: readonly string[]): void {
  window.clearTimeout(guardarLuego);
  // La lista del ensayo no pisa la que se estaba armando: al salir, vuelve esa.
  if (sinGrabar() || (listaCerrada() && !quedan)) return;
  try {
    const texto = quedan ? quedan.join("\n") : $<HTMLTextAreaElement>("ta").value;
    const premio = quedan ? "" : $<HTMLInputElement>("prize").value;
    // Los premios del 2.º lugar en adelante van con el del 1.º, tal como se escribieron: al volver de Google o al recargar
    // se perdían. Solo si hay alguno escrito, así el borrador de siempre no cambia. También los que la lista sacó de la vista.
    const otros = quedan ? [] : premiosDeLaReserva();
    const lugares = otros.some((p) => p.trim()) ? { lugares: otros } : {};
    const modo = modoTurnosActivo() ? { modo: "turnos" } : modoVigente() === "varias" ? { modo: "varias" } : {};
    // Con la mesa por momentos (#626) vuelven también el Amigo secreto, con cualquier nombre, y el juego: así pasar de Oficial a
    // Prueba no cambia lo que se sella. Sin la bandera el borrador es el de siempre.
    const juego = conLaBandera() ? juegoParaGuardar() : null;
    // Los ganadores que la mesa recortó porque la lista se achicó también se anotan, aparte de los que se sellan: vuelven con la gente.
    const antes = conLaBandera() && !modoTurnosActivo() ? ganabanAntes(ganadoresPedidos()) : null;
    const deLaMesa = conLaBandera() ? { ...(modoAmigoActivo() ? { amigo: true } : {}), ...(juego ? { juego } : {}), ...(antes === null ? {} : { ganaban: antes }) } : {};
    if (!aunVacio && !texto.trim() && !premio.trim()) sessionStorage.removeItem(BORRADOR);
    else sessionStorage.setItem(BORRADOR, JSON.stringify({ texto, premio, ...lugares, nw: quedan ? Math.min(ganadoresPedidos(), Math.max(1, quedan.length - 1)) : ganadoresPedidos(), ...modo, ...deLaMesa }));
  } catch {
    /* sin almacenamiento, no se recupera: nada más */
  }
}

/**
 * Al escribir no se guarda en cada tecla: un momento después. Si para entonces la página ya no está (se cerró, o una prueba
 * terminó y desmontó su documento), no queda nada que guardar: sin esa mirada, el guardado tardío tiraba un error suelto.
 */
function guardarPronto(): void {
  window.clearTimeout(guardarLuego);
  guardarLuego = window.setTimeout(() => {
    if (typeof window !== "undefined" && typeof document !== "undefined") guardarBorrador();
  }, 400);
}

/** Se selló (o se retomó un sorteo sellado): no queda nada por recuperar. La demo y el ensayo no lo tocan: son otra lista. */
export function olvidarBorrador(): void {
  window.clearTimeout(guardarLuego);
  if (sinGrabar()) return;
  try {
    sessionStorage.removeItem(BORRADOR);
  } catch {
    /* sin almacenamiento, no había nada */
  }
}

/**
 * Al abrir la herramienta, si el cuadro está vacío, repone lo que se estaba
 * armando en esta pestaña, y lo dice. Nunca encima de una lista ni de un sello.
 */
export function reponerBorrador(): void {
  if (sinGrabar() || listaCerrada() || $<HTMLTextAreaElement>("ta").value.trim()) return;
  // La lista elegida al salir del stand manda sobre el borrador anterior. Es de un solo uso, aunque esté vacía.
  let listaStand: string | null = null;
  try {
    listaStand = sessionStorage.getItem(CLAVE_LISTA_STAND);
    sessionStorage.removeItem(CLAVE_LISTA_STAND);
  } catch {
    /* sin almacenamiento, se repone el borrador como siempre */
  }
  const llevada = listaStand?.trim() ? listaStand : null;
  type Guardado = { texto?: unknown; premio?: unknown; lugares?: unknown; nw?: unknown; modo?: unknown; amigo?: unknown; juego?: unknown; ganaban?: unknown } | null;
  let b: Guardado = null;
  try {
    b = JSON.parse(sessionStorage.getItem(BORRADOR) ?? "null") as Guardado;
  } catch {
    // Un borrador que no se puede leer no repone nada. La lista llevada del stand entra igual, sola.
    b = null;
  }
  const texto = llevada ?? (b && typeof b.texto === "string" ? b.texto : null);
  if (texto === null) return;
  // La lista del stand reemplaza solo a la lista: el modo, el premio y Cuántos ganan del sorteo de verdad vuelven igual.
  // El modo de varias participaciones vuelve con la lista, antes de pintarla: sin él, la lista repartida se
  // contaría por líneas y «No está» sacaría una línea en vez de a la persona entera.
  if (b?.modo === "varias") recordarModo("varias");
  // El orden de turnos también vuelve antes que la lista, y sin la cantidad guardada: en un orden la cantidad es la de la
  // lista. Prendido después de poner la cantidad, el modo la tomaba como la de antes del orden, y volver a Sortear premios
  // dejaba a todos como ganadores.
  const enTurnos = b?.modo === "turnos";
  // La marca del Amigo secreto la escribe solo la mesa por momentos (#626), pero vale en cualquier carga: sin leerla, abrir después sin
  // la bandera lo volvía un orden de turnos, que se sella con otra regla.
  if (enTurnos && b?.amigo === true) ponerModoAmigo(true);
  else if (enTurnos) ponerModoTurnos(true);
  setList(texto);
  if (typeof b?.premio === "string" && b.premio.trim()) ponerPremio(b.premio);
  const nw = Number(b?.nw);
  // Un borrador torcido (más que el protocolo) no se repone; y uno de más que lo que esta red admite baja a lo que admite.
  if (!enTurnos && Number.isInteger(nw) && nw >= 1 && nw <= MAX_WINNERS) ponerGanadores(Math.min(nw, topeDeGanadores()));
  // Con la cantidad ya puesta (no avisa con un evento), los premios del 2.º lugar en adelante vuelven a sus campos.
  const lugares: unknown = b?.lugares;
  if (Array.isArray(lugares)) reponerLugares(lugares as readonly unknown[]);
  if (conLaBandera()) {
    reponerJuego(b?.juego);
    // Al final: poner el premio y la cantidad por código olvida lo recortado.
    const ganaban = Number(b?.ganaban);
    const puestos = ganadoresPedidos();
    if (!enTurnos && Number.isInteger(ganaban) && ganaban > puestos && ganaban <= MAX_WINNERS) anotarRecorte({ pedidos: ganaban, puestos });
  }
  // La lista llevada del stand no se avisa como recuperada: la eligió quien atiende.
  if (!llevada && canonicalList(texto).length) avisar(() => t("borradorRepuesto"));
}

function hideSummary(): void {
  if (lastResult?.source === "luma") proponerEvento();
  lastResult = null;
  $("csv-pick").style.display = "none";
}
