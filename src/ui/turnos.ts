import { onLangChange, t } from "../i18n";
import { modesVisible, requestedMode } from "../modos/bandera";
import { isSecretSantaPrize, noHaySecreto, premioDelAmigo } from "../modos/amigo";
import { isTurnPrize, turnPrize } from "../modos/turnos";
import { repetidos } from "../buscar";
import { nombresSinJuntar } from "./cuidado-lista";
import { nombreDePersona } from "../participaciones";
import { topeDeGanadores } from "../stellar/config";
import { fijarGanadores, ponerGanadores } from "./ganadores";
import { actualizarLugares, bloquearLugares, paraElSello, ponerPremio, premiosDeLosCampos, reponerLugares } from "./premios";

/**
 * El modo del sorteo, elegido a la vista: las tres pestañas de arriba de la ficha (`#turnos-opcion` de `index.html`), con un
 * ícono y una palabra: Premios (`#btn-modo-sorteo`), Turnos (`#btn-turnos`) y Amigo secreto (`#btn-amigo`, armado acá, issue
 * #99). Es una elección previa: no lleva el color de las acciones y no compite con Pegar lista ni con la tecla.
 *
 * El orden y el Amigo secreto usan el mismo sorteo: ganan todas las personas y el resultado es una permutación completa
 * de la lista. No hay un sorteo distinto por debajo: es el de siempre con tantos premios como personas, así que el sello,
 * el contrato y el comprobante quedan como están (ver `src/modos/turnos.ts` y `src/modos/amigo.ts`). Lo que cambia es
 * cómo se elige y cómo se muestra:
 *
 * - La cantidad es la de la lista y no se toca: sigue a la lista mientras se agrega o se saca gente (`seguirLaLista`).
 * - El nombre queda en «Turnos» o en «Amigo secreto», editable. Tiene que empezar con la frase de su modo para que el
 *   resultado se reconozca; si la persona lo cambia por otra cosa, la frase se le pone por delante y se ve en el cuadro.
 * - Si la lista pasa de lo que admite el contrato de esta red, no se puede sellar: un orden incompleto nunca se presenta
 *   como un orden, ni un Amigo secreto a medias como un Amigo secreto. No es un aviso, es que el botón de sellar queda
 *   apagado (`ordenNoCabe`).
 * - Lo que hace el modo no se escribe en la pantalla: lo dice la ayuda de su pestaña (`title`) al pasar el mouse, y el lector
 *   de pantalla la lee como descripción de esa pestaña al llegar a ella. Ninguna apunta a `#turnos-ayuda`, que dice lo del modo
 *   elegido: Turnos leía la ayuda del Amigo secreto. La del Amigo secreto dice además que quien organiza ve el reparto. Con el
 *   dedo no hay mouse: con el modo elegido, un botón con ícono (Qué hace) despliega `#turnos-ayuda`.
 * - El tope de la red no se adelanta: cuando la lista lo pasa, la nota (`#turnos-nota`) dice por qué no se puede sellar. Lo
 *   mismo con un Amigo secreto de 2 o 3 personas, donde no hay secreto: sale cuando pasa.
 *
 * El botón del Amigo secreto se arma acá y no en el HTML porque el selector vive en `index.html`, que es de producción:
 * así el markup de siempre no cambia y el modo entra con su propia pieza.
 *
 * Está escondido salvo con la bandera `VITE_MODOS` o con `?modo=turnos` en la dirección (`src/modos/bandera.ts`). Sin
 * ninguna de las dos, la herramienta es la de siempre: nada de esto se ve ni cambia.
 *
 * El estado vive acá y no en el campo: el campo sigue siendo la fuente de verdad de la cantidad (`ganadoresPedidos`) y
 * el del nombre (`#prize`), como siempre. Este módulo solo los escribe. Cuando cambia el modo avisa con `tinkazo:modo`,
 * en el propio selector (`#turnos-opcion`), para que la lista (`participants.ts`) vuelva a pintarse y guarde el borrador.
 */

let encendido = false;
/** El sub-modo elegido con la lista que sigue: un orden de turnos o un Amigo secreto. Solo importa con `encendido`. */
let amigo = false;
/** Cuántas personas hay en la lista, la última vez que se miró. */
let personas = 0;
/** La lista está cerrada (sellando o ya sellada, `bloquearTurnos`): la cantidad es la sellada y ya no sigue a la lista. */
let cerrada = false;
/** Lo que decían el campo de la cantidad y el nombre antes de prender el modo, para devolverlos al apagarlo. */
let cantidadAntes = "";
let premioAntes = "";
/** Los premios del 2.º lugar en adelante antes de prender el modo: el modo saca sus campos, y al apagarlo vuelven. */
let lugaresAntes: string[] = [];

const $id = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

/** ¿Está prendido el modo de la lista que sigue (orden o Amigo secreto)? La usa la lista y el borrador. */
export const modoTurnosActivo = (): boolean => encendido;

/** ¿Está prendido el Amigo secreto? La usan el resultado y el mensaje (`draw.ts`). */
export const modoAmigoActivo = (): boolean => encendido && amigo;

/** ¿La lista pasa de lo que esta red admite en un orden o un Amigo secreto? Con el modo apagado nunca: ahí manda el tope de siempre. */
export const ordenNoCabe = (n: number = personas): boolean => encendido && n > topeDeGanadores();

/**
 * En un Amigo secreto, la primera persona que está dos veces en la lista, o null. El reparto va de renglón en renglón:
 * con dos renglones de la misma persona, uno puede caer justo antes del otro y esa persona se regala a sí misma. Se
 * compara sin tildes ni mayúsculas y sin la marca de una participación («Ana (1/2)» es Ana). Con una, no se sella
 * (`participants.ts` y `freeze.ts`) y la línea de debajo del cuadro dice cuál. En los otros modos nunca.
 */
export function amigoRepetido(names: readonly string[]): string | null {
  if (!encendido || !amigo) return null;
  const deCadaUno = names.map(nombreDePersona);
  const dobles = repetidos(deCadaUno);
  return dobles.size ? (deCadaUno[Math.min(...dobles)] ?? null) : null;
}

/**
 * El repetido de la lista que está ahora en el cuadro (`#ta`), para quien no tiene la lista a mano: la red, al repintar
 * Sellar (`red.ts`), lo volvía a prender con un repetido y el toque no hacía nada.
 */
export function amigoRepetidoEnElCuadro(): string | null {
  const cuadro = $id<HTMLTextAreaElement>("ta");
  // Sin juntar los que están escritos exactamente igual: la lista canónica deja uno solo, y la otra persona se quedaba sin
  // enlace y sin quien le regale.
  return cuadro ? amigoRepetido(nombresSinJuntar(cuadro.value)) : null;
}

/** El nombre por defecto del modo elegido, en el idioma de ahora. */
const premioPorDefecto = (): string => t(amigo ? "amigoPrize" : "turnsPrize");

/** ¿El nombre es justo el de por siempre de alguno de los dos modos, en cualquiera de los dos idiomas? */
const esElDeSiempre = (premio: string): boolean =>
  ["Turnos", "Turns", "Amigo secreto", "Secret Santa"].includes(premio.trim());

/** ¿El nombre ya empieza con la frase de alguno de los dos modos? */
const esDeAlgunModo = (premio: string): boolean => isTurnPrize(premio) || isSecretSantaPrize(premio);

/** El nombre que queda en el modo elegido: el que escribió la persona si ya empieza con la frase, la frase sola si no escribió nada, y la frase por delante si no. */
const nombreDelModo = (texto: string): string => (amigo ? premioDelAmigo(texto, t("amigoPrize")) : turnPrize(texto, t("turnsPrize")));

/**
 * Los rótulos que cambian con el modo: se cambia la clave (`data-i`) y el cambio de idioma los sigue traduciendo. El
 * título del paso dice lo que va a pasar. [selector, apagado, turnos, amigo].
 */
const ROTULOS: ReadonlyArray<readonly [selector: string, apagado: string, turnos: string, amigo: string]> = [
  ["#prize-etiqueta", "prizeLabel", "turnsPrizeLabel", "amigoPrizeLabel"],
  ["#p1-titulo", "p1", "turnsTitulo", "amigoTitulo"],
];

/** El texto flotante de «Copiar las bases», que no dice quién gana en ninguno de los tres modos. */
const claveDeLasBases = (): string => (!encendido ? "rulesNote" : amigo ? "amigoRulesNote" : "turnsRulesNote");
/** El de Mandar las bases, que tampoco. */
const claveDeMandarLasBases = (): string => (!encendido ? "rulesNoteMandar" : amigo ? "amigoRulesNoteMandar" : "turnsRulesNoteMandar");

/**
 * El tercer botón del selector, Amigo secreto. Se arma acá la primera vez que los modos están a la vista: el markup de
 * `index.html` no cambia, y sin la bandera ni el parámetro no existe.
 */
function armarBotonAmigo(): HTMLButtonElement | null {
  const ya = $id<HTMLButtonElement>("btn-amigo");
  if (ya) return ya;
  const grupo = $id("modo-botones");
  if (!grupo || !(modesVisible() || encendido)) return null;
  const b = document.createElement("button");
  b.type = "button";
  b.id = "btn-amigo";
  b.className = "modo-op";
  b.dataset.ico = "amigo";
  b.setAttribute("aria-pressed", "false");
  b.dataset.iTitle = "amigoHelp";
  b.title = t("amigoHelp");
  const tit = document.createElement("span");
  tit.className = "modo-tit";
  tit.dataset.i = "amigoOption";
  tit.textContent = t("amigoOption");
  b.append(tit);
  grupo.appendChild(b);
  b.addEventListener("click", () => elegirAmigo(b));
  return b;
}

/**
 * Quien elige otro modo con un toque se queda con ese: la dirección deja de pedir el suyo. Si no, al recargar un sorteo de premios
 * que empezó desde la guía de Amigo secreto volvía a ser un Amigo secreto. Ese parámetro es también el que abre la herramienta: el
 * enlace que se manda a un grupo (`/?modo=turnos`) no trae `#sortear`, y sin ninguno de los dos recargar llevaba a la portada.
 */
function dejarDePedirElModo(): void {
  const pedido = requestedMode();
  if (pedido !== "turnos" && pedido !== "amigo") return;
  const resto = new URLSearchParams(location.search);
  resto.delete("modo");
  const quedan = resto.toString();
  const lugar = location.hash || (document.body.dataset.vista === "app" ? "#sortear" : "");
  history.replaceState(history.state, "", `${location.pathname}${quedan ? `?${quedan}` : ""}${lugar}`);
}

/** Tocar «Amigo secreto»: prende el modo con la lista que sigue, salvo que ya esté elegido. */
function elegirAmigo(desde: HTMLButtonElement): void {
  if (desde.disabled || (encendido && amigo)) return;
  dejarDePedirElModo();
  ponerModoAmigo(true);
}

/** Pone en pantalla lo que depende del modo: los tres botones, los rótulos, lo que sobra, la línea de ayuda y el aviso del tope. */
function pintar(): void {
  armarBotonAmigo();
  $id("btn-turnos")?.setAttribute("aria-pressed", String(encendido && !amigo));
  $id("btn-amigo")?.setAttribute("aria-pressed", String(encendido && amigo));
  $id("btn-modo-sorteo")?.setAttribute("aria-pressed", String(!encendido));
  // La marca del elegido se desliza de un botón al otro (styles.css, `.modo-botones`).
  const grupo = $id("modo-botones");
  if (grupo) grupo.dataset.modo = !encendido ? "sorteo" : amigo ? "amigo" : "turnos";
  // Con el tercer botón armado, tres columnas desde el primer pintado, con cualquier modo elegido (styles.css, `.con-amigo`).
  grupo?.classList.toggle("con-amigo", !!$id("btn-amigo"));
  // La marca del Amigo secreto en la página (styles.css, bloque «Amigo secreto»): en el paso 2 no se ofrecen juegos ni
  // el aviso del volumen, porque en este modo no se juega nada. Se va al cambiar de modo.
  if (encendido && amigo) document.documentElement.dataset.modoLista = "amigo";
  else delete document.documentElement.dataset.modoLista;
  for (const [selector, apagado, turnos, deAmigo] of ROTULOS) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    el.dataset.i = !encendido ? apagado : amigo ? deAmigo : turnos;
    el.textContent = t(el.dataset.i);
  }
  // El texto flotante de «Copiar las bases» no dice quién gana: se cambia la clave y el cambio de idioma la sigue.
  const bases = $id("btn-rules");
  if (bases) {
    bases.dataset.iTitle = claveDeLasBases();
    bases.title = t(bases.dataset.iTitle);
  }
  const mandarBases = $id("btn-rules-mandar");
  if (mandarBases) {
    mandarBases.dataset.iTitle = claveDeMandarLasBases();
    mandarBases.title = t(mandarBases.dataset.iTitle);
  }
  // Los premios sugeridos («Termo», «Polera») y cuántos ganan no tienen sentido cuando salen todos.
  for (const id of ["prize-chips", "ganadores-control"]) {
    const el = $id(id);
    if (el) el.style.display = encendido ? "none" : "";
  }
  pintarNombre();
  pintarPrivacidad();
  // Tampoco los campos por lugar: un orden no tiene premios, y el nombre empieza con «Turnos» en el cuadro de siempre.
  bloquearLugares(encendido);
  actualizarLugares();
  // Con el modo prendido el selector se ve aunque la dirección ya no traiga `?modo=` (volver de entrar con Google).
  const opcion = $id("turnos-opcion");
  if (opcion) opcion.hidden = !(encendido || modesVisible());
  pintarAviso();
}

/**
 * Lo que el Amigo secreto no protege: quien organiza ve el reparto, y quien tenga la lista y el número del sorteo lo puede
 * calcular. No es una explicación del modo sino su límite, así que no queda en el texto al pasar el mouse ni solo para el
 * lector de pantalla: con el modo elegido hay un botón con ícono que la despliega. Al elegir el modo otra vez arranca plegada.
 */
function pintarPrivacidad(): void {
  const fila = $id("amigo-privacidad-fila");
  const boton = $id<HTMLButtonElement>("btn-amigo-privacidad");
  const linea = $id("amigo-privacidad");
  if (!fila || !boton || !linea) return;
  const conAmigo = encendido && amigo;
  if (!fila.hidden && conAmigo) return;
  fila.hidden = !conAmigo;
  boton.setAttribute("aria-expanded", "false");
  linea.hidden = true;
  if (boton.dataset.atendido) return;
  boton.dataset.atendido = "1";
  boton.addEventListener("click", () => {
    const abrir = linea.hidden;
    linea.hidden = !abrir;
    boton.setAttribute("aria-expanded", String(abrir));
  });
}

/** De qué modo es la ayuda que se armó la última vez: al elegir otro, arranca plegada. */
let ayudaArmada = "";

/**
 * Lo que hace el modo elegido. Al pasar el mouse lo dice la ayuda de su pestaña, pero en una pantalla táctil no hay mouse:
 * con Turnos o Amigo secreto elegido hay un botón con ícono que la despliega, como el de Privacidad. No queda escrita en la
 * pantalla. Con Premios no hay nada que explicar y el botón no está.
 */
function pintarAyudaDelModo(): void {
  const ayuda = $id("turnos-ayuda");
  if (!ayuda) return;
  const fila = $id("modo-ayuda-fila");
  const boton = $id<HTMLButtonElement>("btn-modo-ayuda");
  const clave = !encendido ? "" : amigo ? "amigoHelp" : "turnsHelp";
  if (clave) {
    ayuda.dataset.i = clave;
    ayuda.textContent = t(clave);
  } else {
    delete ayuda.dataset.i;
    ayuda.textContent = "";
  }
  if (fila) fila.hidden = !clave;
  if (clave !== ayudaArmada) {
    ayudaArmada = clave;
    ayuda.hidden = true;
    boton?.setAttribute("aria-expanded", "false");
  }
  if (!boton || boton.dataset.atendido) return;
  boton.dataset.atendido = "1";
  boton.addEventListener("click", () => {
    const abrir = ayuda.hidden;
    ayuda.hidden = !abrir;
    boton.setAttribute("aria-expanded", String(abrir));
  });
}

/**
 * La ayuda y la nota del modo. La ayuda dice lo que hace el modo elegido, detrás de su botón. La nota sale solo cuando pasa
 * lo que avisa, en orden de urgencia: por qué la lista no se puede sellar (el orden y el Amigo secreto llegan hasta N, cuenta
 * las líneas, no las personas), o que con 2 o 3 personas no hay secreto.
 */
function pintarAviso(): void {
  pintarAyudaDelModo();
  const nota = $id("turnos-nota");
  if (nota) {
    const excede = ordenNoCabe();
    const sinSecreto = encendido && amigo && noHaySecreto(personas);
    nota.textContent = excede ? t("turnsLimit").replace("{n}", String(topeDeGanadores())) : sinSecreto ? t("amigoPrivacidadPoca") : "";
    nota.hidden = !excede && !sinSecreto;
  }
}

/**
 * La cantidad sigue a la lista. La llama `renderNames` cada vez que la lista cambia. Con el modo apagado, o con la lista
 * cerrada, solo anota cuántas personas hay: lo sellado no se reescribe (al retomar un sorteo común con el modo prendido,
 * la lista que se vuelve a pintar ponía todos como ganadores).
 */
export function seguirLaLista(n: number): void {
  personas = n;
  if (!encendido || cerrada) return;
  // El campo es de 1 a 300 (el protocolo): una lista más larga que lo que admite la red se ve entera y no se puede sellar.
  ponerGanadores(n);
  pintarAviso();
}

/** Prende el modo de la lista que sigue: un orden de turnos o un Amigo secreto. Devuelve al campo lo que tenía si se apaga. */
function prender(comoAmigo: boolean): void {
  const campo = $id<HTMLInputElement>("nw");
  const premio = $id<HTMLInputElement>("prize");
  // Lo de antes se guarda al entrar al modo, no al pasar de un modo al otro: para entonces sus campos ya no estaban, y
  // el nombre y la cantidad ya eran los del otro modo. Al apagar vuelve lo del sorteo de premios.
  if (!encendido) {
    lugaresAntes = premiosDeLosCampos().slice(1);
    cantidadAntes = campo?.value ?? "";
    premioAntes = premio?.value ?? "";
  }
  const actual = premio?.value ?? "";
  encendido = true;
  amigo = comoAmigo;
  fijarGanadores(true);
  // El modo elegido se ve en el selector, arriba de la lista: el pliegue de las opciones no se abre para mostrarlo.
  // Un nombre que ya empieza con la frase del modo se queda; el resto lo reemplaza el de por defecto. El nombre por
  // defecto del otro modo cuenta como vacío: de Turnos a Amigo secreto quedaba Amigo secreto: Turnos.
  ponerPremio(nombreDelModo(esDeAlgunModo(actual) && !esElDeSiempre(actual) ? actual : ""));
  ponerGanadores(personas);
  pintar();
  $id("turnos-opcion")?.dispatchEvent(new CustomEvent("tinkazo:modo"));
}

function apagar(): void {
  const campo = $id<HTMLInputElement>("nw");
  encendido = false;
  amigo = false;
  nombreALaVista = false;
  // Primero la cantidad de antes y después se suelta el contador: al soltarlo con la de la lista, se ofrecían los atajos.
  ponerGanadores(Number(cantidadAntes) || 1);
  fijarGanadores(false);
  // El nombre que puso la persona se queda; el de por defecto se va y vuelve lo que había antes.
  const premio = $id<HTMLInputElement>("prize");
  const vuelve = premio !== null && esElDeSiempre(premio.value);
  if (vuelve) ponerPremio(esDeAlgunModo(premioAntes) ? "" : premioAntes);
  pintar();
  // Con el premio de antes vuelven también los de los lugares siguientes, ya con sus campos armados por `pintar`.
  if (vuelve) reponerLugares(lugaresAntes);
  lugaresAntes = [];
  $id("turnos-opcion")?.dispatchEvent(new CustomEvent("tinkazo:modo"));
}

/** Prende o apaga el modo Orden de turnos. */
export function ponerModoTurnos(si: boolean): void {
  if (si) {
    if (encendido && !amigo) return;
    prender(false);
    return;
  }
  if (!encendido) return;
  apagar();
}

/** Prende o apaga el modo Amigo secreto (issue #99). La cantidad sigue a la lista, como en el orden. */
export function ponerModoAmigo(si: boolean): void {
  if (si) {
    if (encendido && amigo) return;
    prender(true);
    return;
  }
  if (!encendido || !amigo) return;
  apagar();
}

/** Se pidió cambiar el nombre de este orden o de este Amigo secreto (`#btn-nombre-sorteo`, en Más opciones). */
let nombreALaVista = false;

/**
 * En estos dos modos no hay premio: el campo lleva el nombre del sorteo, que ya viene puesto, y con el ícono de un regalo
 * parecía que el premio fuera la palabra Turnos. Se ve solo si alguien lo pide en Más opciones o si ya escribió uno suyo.
 */
function pintarNombre(): void {
  const campo = $id("premio-campo");
  const boton = $id("btn-nombre-sorteo");
  const ver = !encendido || nombreALaVista || !esElDeSiempre($id<HTMLInputElement>("prize")?.value ?? "");
  if (campo) campo.hidden = !ver;
  const fila = campo?.querySelector<HTMLElement>(".premio-fila");
  if (fila) fila.dataset.ico = encendido ? "etiqueta" : "regalo";
  if (!boton) return;
  boton.hidden = !encendido;
  boton.setAttribute("aria-expanded", String(encendido && ver));
}

/** Con la lista cerrada (sellando o ya sellada) el modo no se cambia: los tres botones se apagan y el selector se queda quieto. */
export function bloquearTurnos(si: boolean): void {
  cerrada = si;
  for (const id of ["btn-turnos", "btn-amigo", "btn-modo-sorteo"]) {
    const boton = $id<HTMLButtonElement>(id);
    if (boton) boton.disabled = si;
  }
}

/**
 * Antes de sellar: el nombre tiene que empezar con la frase del modo elegido y entrar en el sello. Devuelve el nombre que queda. La llama
 * el sello (`freeze.ts`) y el campo cuando se sale de él.
 */
export function ajustarPremioDeTurnos(): string {
  const premio = $id<HTMLInputElement>("prize");
  if (!encendido || !premio) return premio?.value.trim() ?? "";
  const queda = paraElSello(nombreDelModo(premio.value)) || nombreDelModo("");
  if (queda !== premio.value) ponerPremio(queda);
  return queda;
}

/**
 * El nombre del campo decide el sub-modo cuando la herramienta abre con un borrador: el borrador guarda el modo de la
 * lista que sigue (`participants.ts`), y si lo guardado era un Amigo secreto, el nombre lo dice. Un nombre escrito por
 * la persona no se toca; solo se alinea el modo.
 */
function sincronizarModo(): void {
  if (!encendido) return;
  const premio = $id<HTMLInputElement>("prize");
  if (!premio) return;
  const valor = premio.value;
  if (amigo && isTurnPrize(valor)) {
    amigo = false;
    pintar();
  } else if (!amigo && isSecretSantaPrize(valor)) {
    amigo = true;
    pintar();
  }
}

let montado = false;

/**
 * Arma el selector: lo muestra si la bandera o la dirección lo piden, escucha los tres botones y vuelve a escribir lo
 * que depende del idioma. Se llama una vez al cargar. No prende nada: eso lo hace `abrirConElModoPedido` o el borrador.
 */
export function montarTurnos(): void {
  const opcion = $id("turnos-opcion");
  const boton = $id<HTMLButtonElement>("btn-turnos");
  if (!opcion || !boton || montado) return;
  montado = true;
  opcion.hidden = !modesVisible();
  // Cada botón elige su modo. Tocar el que ya está elegido no hace nada: no es un interruptor.
  const elegir = (modo: "turnos" | "amigo", desde: HTMLButtonElement): void => {
    if (desde.disabled) return;
    if (modo === "turnos" ? encendido && !amigo : encendido && amigo) return;
    dejarDePedirElModo();
    if (modo === "turnos") ponerModoTurnos(true);
    else ponerModoAmigo(true);
  };
  boton.addEventListener("click", () => elegir("turnos", boton));
  const sorteo = $id<HTMLButtonElement>("btn-modo-sorteo");
  sorteo?.addEventListener("click", () => {
    if (sorteo.disabled || !encendido) return;
    dejarDePedirElModo();
    ponerModoTurnos(false);
  });
  // Al salir del nombre, si no empieza con la frase del modo, se le pone por delante. Y un nombre que empieza con la
  // frase del otro modo alinea el modo (el borrador que vuelve).
  $id("prize")?.addEventListener("change", () => {
    sincronizarModo();
    void ajustarPremioDeTurnos();
  });
  $id("prize")?.addEventListener("tinkazo:premio", () => {
    sincronizarModo();
    pintarNombre();
  });
  $id("btn-nombre-sorteo")?.addEventListener("click", () => {
    nombreALaVista = !nombreALaVista;
    pintarNombre();
    const campo = $id<HTMLInputElement>("prize");
    if (!nombreALaVista || !campo) return;
    campo.focus();
    campo.select();
  });
  // El botón del Amigo secreto y la línea de privacidad se arman desde ya si los modos están a la vista: así el
  // selector tiene sus tres botones aunque todavía no se haya elegido ninguno.
  pintar();
  onLangChange(() => {
    // El nombre por defecto se traduce; uno escrito por la persona no se toca.
    const premio = $id<HTMLInputElement>("prize");
    if (encendido && premio && esElDeSiempre(premio.value)) ponerPremio(premioPorDefecto());
    pintarAviso();
  });
}

/** Si la dirección pide `?modo=turnos` o `?modo=amigo`, la herramienta abre con la opción ya elegida. */
export function abrirConElModoPedido(): void {
  const pedido = requestedMode();
  if (pedido === "turnos") ponerModoTurnos(true);
  else if (pedido === "amigo") ponerModoAmigo(true);
}
