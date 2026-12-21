import { esc } from "../dom";
import { getLang, onLangChange, t, T } from "../i18n";
import { CAMBIO_MOSTRADO, fijoPorCampana, ganadoresMostrados, ganadoresPedidos } from "./ganadores";
import { describirCon } from "./describir";
import { lugaresDeMeta, pareceRotulo } from "./lugares-de-meta";
import { refrescarAvisoDePlata } from "./premio-plata";
import { lineaDelCampo, mirarPremioPronto } from "./premio-publico";

/**
 * "¿Qué sorteás?", con opciones.
 *
 * Quien organiza un evento rara vez sortea algo raro: una polera, un libro, una
 * entrada. Escribirlo cada vez, con el teclado del celular y frente a la sala,
 * era lo que más se repetía. Al tocar el campo vacío salen botones con lo que
 * más se sortea, y primero los últimos premios que esta persona usó; tocar uno
 * lo pone en el cuadro y se van. El cuadro sigue ahí para escribir el que sea.
 *
 * El cuadro (`#prize`) sigue siendo la única fuente de verdad: el sello, la
 * imagen y las bases lo leen de ahí, como siempre. Los botones solo lo escriben
 * y reflejan lo que dice.
 *
 * La lógica que decide qué se muestra y qué se marca está aparte y sin DOM
 * (las funciones de arriba), para probarla.
 */

/** Cuántos de los últimos premios se recuerdan y se ofrecen. */
export const MAX_RECIENTES = 4;

/** Un premio como texto de comparación: sin mayúsculas, sin espacios de más. */
const clave = (s: string): string => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** Un premio como se guarda: sin espacios de más. */
const limpio = (s: string): string => s.normalize("NFKC").trim().replace(/\s+/g, " ");

/**
 * Un reciente como se guarda y se muestra. El armado por lugares queda con sus signos («2.º premio», «Nº 5»): NFKC cambia
 * la «º» por una «o», y con eso el 2.º lugar deja de leerse como lugar y su premio se pega al del 1.º.
 */
const limpioDeReciente = (s: string): string => {
  const suelto = s.trim().replace(/\s+/g, " ");
  return (lugaresDeMeta(suelto)?.length ?? 0) > 1 ? suelto : limpio(s);
};

/**
 * Un reciente que se guardó antes con la «º» de sus lugares cambiada por una «o» («2.o premio»): vuelve con su marca si
 * así se lee como lo armó `armarMeta`, con los lugares en orden. Cualquier otro queda tal cual.
 */
function conSusMarcas(r: string): string {
  if (!/\d\.o\s+premio\s*:/.test(r)) return r;
  const marcado = r.replace(/(\d{1,3})\.o(\s+premio\s*:)/g, "$1.º$2");
  const lugares = lugaresDeMeta(marcado);
  // Con la marca de vuelta se leen más lugares que antes, y en orden, como los arma `armarMeta`.
  const enOrden = lugares !== null && lugares.every((l, i) => i === 0 || l.lugar > (lugares[i - 1]?.lugar ?? 0));
  return enOrden && lugares.length > (lugaresDeMeta(r)?.length ?? 1) ? marcado : r;
}

/**
 * Suma un premio a los recientes: primero, sin repetir (aunque cambie la
 * mayúscula) y sin pasar del máximo. Uno vacío no cambia nada.
 */
export function agregarReciente(lista: readonly string[], nuevo: string, max = MAX_RECIENTES): string[] {
  const premio = limpioDeReciente(nuevo);
  if (!premio) return lista.slice(0, max);
  return [premio, ...lista.filter((p) => clave(p) !== clave(premio))].slice(0, max);
}

export interface Opcion {
  texto: string;
  /** Lo usó esta persona antes (va primero, marcado). */
  reciente: boolean;
}

/**
 * Lo que se ofrece: primero los recientes, después los sugeridos, sin repetir
 * ninguno. Si un reciente coincide con un sugerido queda una sola vez, como
 * reciente: lo que más se usa sube.
 */
export function opciones(sugeridos: readonly string[], recientes: readonly string[]): Opcion[] {
  const vistos = new Set<string>();
  const out: Opcion[] = [];
  for (const [lista, reciente] of [[recientes, true], [sugeridos, false]] as const) {
    for (const crudo of lista) {
      const texto = limpioDeReciente(crudo);
      const k = clave(texto);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      out.push({ texto, reciente });
    }
  }
  return out;
}

/** El cuadro dice exactamente este premio (sin importar mayúsculas ni espacios de más). */
export const esElegido = (valor: string, texto: string): boolean => clave(valor) !== "" && clave(valor) === clave(texto);

/** Tocar un premio lo pone en el cuadro; tocarlo otra vez lo saca. */
export const alternar = (valor: string, texto: string): string => (esElegido(valor, texto) ? "" : texto);

/** Lo que el cuadro tiene que decir al elegir: el premio, tal cual, cortado al largo que admite. */
export const recortar = (texto: string, largoMax = 60): string => Array.from(texto).slice(0, largoMax).join("");

/* --------------------------------------------------------- un premio por lugar */

/**
 * Con más de un ganador hay un campo por lugar: el cuadro `#prize` es el del 1.er premio y los demás se arman acá
 * (`actualizarLugares`). Al sellar, los campos se arman en un solo texto para `meta` (`armarMeta`), con un formato
 * que el sitio sabe leer de vuelta (`lugaresDeMeta`): un `meta` que no lo siga se muestra tal cual, así los sorteos
 * de antes se ven igual. Todo el texto es el que ya lee el resultado, la pantalla grande, el comprobante y la
 * verificación: cada lugar va con su rótulo adentro.
 */

/** Lo que admite el texto del sello (`meta`): 160 bytes de UTF-8, el `MAX_META_LEN` del contrato. */
export const MAX_META = 160;

/** Un lugar de los premios, como lo devuelve la lectura del texto armado. */
export type { LugarDePremio } from "./lugares-de-meta";

/** El rótulo de un lugar, en el idioma dado: «1.er premio», «2.º premio» / «1st prize», «2nd prize». */
export const etiquetaDeLugar = (lugar: number, lang: "es" | "en"): string => T[lang].prizeLugar(lugar);

/**
 * Cuánto pesa un texto en el sello: el contrato mide `meta` en bytes de UTF-8, no en letras. Una tilde, una eñe o la
 * marca de «2.º» pesan dos, y un emoji cuatro: 156 letras con tildes pueden pasar de 160 y el sello falla.
 */
const largoDe = (s: string): number => new TextEncoder().encode(s).length;

/** Un texto cortado para que pese `max` como mucho en el sello, sin partir una letra. */
function recortarA(s: string, max: number): string {
  let out = "";
  for (const letra of Array.from(s)) {
    if (largoDe(out + letra) > max) break;
    out += letra;
  }
  return out;
}

/** El texto armado para el sello, el primer lugar que se quedó fuera de él (`null` si entran todos) y cuánto sobra. */
interface Armado {
  texto: string;
  fuera: number | null;
  /** Letras que hay que borrar del final del campo marcado para que todo entre. */
  sobra: number;
  /** Ni vaciando el campo marcado entra todo: hay que acortar los otros premios. */
  sobraOtros: boolean;
}

/**
 * Cuántas letras del final del campo marcado hay que quitar para que el texto armado pese `max` como mucho en el sello.
 * Quita caracteres de verdad (`Array.from`) y vuelve a medir el texto unido cada vez, así el número sirve para lo que
 * la persona hace: borrar desde el final de lo que escribe. Devuelve `null` si acortándolo no entra todo: si solo entra
 * vaciándolo, el número sería su largo entero, y seguirlo borraría el premio en lugar de acortarlo.
 */
function sobraEnLetras(lugares: readonly string[], lang: "es" | "en", max: number, fuera: number): number | null {
  const letras = Array.from(lugares[fuera - 1] ?? "");
  for (let quitar = 0; quitar < letras.length; quitar++) {
    const prueba = [...lugares];
    prueba[fuera - 1] = letras.slice(0, letras.length - quitar).join("");
    if (armarBase(prueba, lang, max).fuera === null) return quitar;
  }
  return null;
}

/**
 * El premio de un lugar como va al sello cuando hay varios: sin espacios de más y con sus signos como se escribieron
 * («Nº 5», «m²», «½»). Solo el que trae algo con forma de rótulo pasa además por NFKC, que cambia la «º» escrita a
 * mano por una «o»: así «Termo 3º premio: x» no se lee después como otro lugar.
 */
const premioDeVarios = (escrito: string): string => (pareceRotulo(escrito) ? limpio(escrito) : escrito.trim().replace(/\s+/g, " "));

/** Arma los lugares en un solo texto dentro de `max` y anota cuál no entró: lo comparten `armar` y el aviso. */
interface Base {
  texto: string;
  fuera: number | null;
}

function armarBase(lugares: readonly string[], lang: "es" | "en", max: number): Base {
  const conTexto = lugares
    .map((escrito, i) => ({ lugar: i + 1, premio: premioDeVarios(escrito), escrito: escrito.trim() }))
    .filter((x) => x.premio !== "");
  const [primero] = conTexto;
  if (!primero) return { texto: "", fuera: null };
  // Un solo premio se sella como se escribió, solo sin los espacios de las puntas, igual que el campo único de antes:
  // sin pasar por `limpio`, que juntaba los espacios de adentro y cambiaba signos como el de «Nº 5» por «No 5».
  if (conTexto.length === 1) {
    const peso = largoDe(primero.escrito);
    return { texto: recortarA(primero.escrito, max), fuera: peso > max ? primero.lugar : null };
  }
  const todas = conTexto.map(({ lugar, premio }) => ({ lugar, parte: `${etiquetaDeLugar(lugar, lang)}: ${premio}` }));
  const partes: string[] = [];
  for (const { lugar, parte } of todas) {
    // El que no entra no se corta a la mitad: se deja fuera, con su lugar completo, y queda anotado para avisar.
    if (partes.length > 0 && largoDe([...partes, parte].join(", ")) > max) {
      return { texto: recortarA(partes.join(", "), max), fuera: lugar };
    }
    partes.push(parte);
  }
  const texto = partes.join(", ");
  const peso = largoDe(texto);
  // Solo puede pasar si el 1.er lugar con texto no entra ni solo: se corta, y tampoco se sella.
  return { texto: recortarA(texto, max), fuera: peso > max ? primero.lugar : null };
}

function armar(lugares: readonly string[], lang: "es" | "en", max: number): Armado {
  const base = armarBase(lugares, lang, max);
  if (base.fuera === null) return { ...base, sobra: 0, sobraOtros: false };
  const sobra = sobraEnLetras(lugares, lang, max, base.fuera);
  return { ...base, sobra: sobra ?? 0, sobraOtros: sobra === null };
}

/**
 * Arma el texto que va al sello con el premio de cada lugar. Con un solo lugar con texto queda tal cual: es el sello
 * de siempre y un `meta` viejo no se distingue de uno nuevo con un solo premio. Con varios, cada uno con su rótulo
 * («1.er premio: Bici, 2.º premio: Termo»), dentro de los 160 bytes que admite `meta`: el lugar que no entra se
 * queda fuera, y `primerLugarQueNoEntra` lo dice para que no se selle así.
 */
export function armarMeta(lugares: readonly string[], lang: "es" | "en", max = MAX_META): string {
  return armar(lugares, lang, max).texto;
}

/**
 * El primer lugar cuyo premio no entra en el texto del sello, contando desde el 1, o `null` si entran todos. Con un
 * lugar fuera no se sella (`freeze.ts`): se avisa debajo de los campos hasta que se acorte.
 */
export function primerLugarQueNoEntra(lugares: readonly string[], lang: "es" | "en", max = MAX_META): number | null {
  return armar(lugares, lang, max).fuera;
}

/** Cuántas letras sobran de lo escrito, para que el aviso diga cuánto acortar; 0 si entra. */
export function cuantoSobra(lugares: readonly string[], lang: "es" | "en", max = MAX_META): number {
  return armar(lugares, lang, max).sobra;
}

/**
 * La lectura de vuelta del texto armado (`lugaresDeMeta`) vive en `lugares-de-meta.ts`, sin página ni idioma, para que
 * el resultado, el pago y «No está» la lean aunque las pruebas reemplacen este módulo. Se exporta también desde acá.
 */
export { lugaresDeMeta };


/* -------------------------------------------------------------- recuerdo */

const CLAVE = "tinkazo.premios";

export function leerRecientes(): string[] {
  try {
    const crudo = localStorage.getItem(CLAVE);
    const lista = crudo ? (JSON.parse(crudo) as unknown) : [];
    return Array.isArray(lista)
      ? lista
          .filter((p): p is string => typeof p === "string")
          .slice(0, MAX_RECIENTES)
          .map(conSusMarcas)
      : [];
  } catch {
    // Sin almacenamiento o con datos rotos: simplemente no hay recientes.
    return [];
  }
}

function guardarRecientes(lista: string[]): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* que no se pueda recordar no frena el sorteo */
  }
}

/* ---------------------------------------------------------------- pantalla */

/** Los campos por lugar no se ofrecen en el modo Orden de turnos (lo pone `src/ui/turnos.ts`, que no se puede importar acá). */
let lugaresApagados = false;

/** El modo de turnos prende o apaga la oferta de campos por lugar: un orden no tiene premios. */
export const bloquearLugares = (si: boolean): void => {
  lugaresApagados = si;
};

const cajaLugares = (): HTMLElement | null => document.getElementById("prize-lugares");

/** Los campos por lugar que hay ahora, con lo que cada uno dice. */
const camposDeLugares = (): HTMLInputElement[] => [...(cajaLugares()?.querySelectorAll<HTMLInputElement>("input[data-lugar]") ?? [])];

/** El rótulo de un lugar a la vista, a la izquierda de su campo: no se va al escribir, como el texto de ayuda. */
function rotuloDeLugar(lugar: number): HTMLSpanElement {
  const rotulo = document.createElement("span");
  rotulo.className = "premio-lugar-n";
  // El campo ya lo dice con su nombre accesible: el lector de pantalla no lo lee dos veces.
  rotulo.setAttribute("aria-hidden", "true");
  rotulo.textContent = etiquetaDeLugar(lugar, getLang());
  return rotulo;
}

/** El cuadro de arriba lleva el nombre de 1.er premio: ganan varios y hay premio escrito en otro lugar. */
function primeroLlevaLugar(): boolean {
  const caja = cajaLugares();
  return !!caja && !caja.hidden && camposDeLugares().some((i) => i.value.trim() !== "");
}

/**
 * El cuadro de siempre es el del 1.er premio cuando ganan varios y hay premio escrito en otro lugar: lleva su rótulo a
 * la vista (`#prize-n1`) y ese nombre. Con un solo ganador, o con los demás lugares vacíos, ni rótulo ni nombre de
 * lugar, como siempre: lo escrito ahí se lo llevan todos, y «1.er premio» decía que era solo del primero.
 */
function rotularElPrimero(): void {
  const varios = primeroLlevaLugar();
  if (varios) lugaresAbiertos = true;
  mostrarLugares();
  const rotulo = document.getElementById("prize-n1");
  if (rotulo) {
    rotulo.hidden = !varios;
    rotulo.textContent = varios ? etiquetaDeLugar(1, getLang()) : "";
  }
  const campo = document.getElementById("prize");
  if (!campo) return;
  if (varios) campo.setAttribute("aria-label", etiquetaDeLugar(1, getLang()));
  else campo.removeAttribute("aria-label");
}

/** Los campos por lugar están a la vista: se tocó Premios distintos, o alguno ya tiene algo escrito. */
let lugaresAbiertos = false;

/**
 * Con más de un ganador, los campos por lugar no salen solos: se ofrecen con el botón Premios distintos, porque casi siempre
 * todos se llevan lo mismo. Abiertos, el botón se va. Lo escrito nunca queda escondido.
 */
function mostrarLugares(): void {
  const caja = cajaLugares();
  const boton = document.getElementById("btn-premios-lugar");
  if (!caja || !boton) return;
  const hay = !caja.hidden;
  if (!hay) lugaresAbiertos = false;
  caja.classList.toggle("plegados", hay && !lugaresAbiertos);
  boton.hidden = !hay || lugaresAbiertos;
  boton.setAttribute("aria-expanded", String(lugaresAbiertos));
}

/** Las sugerencias salen con el campo vacío y enfocado, y se van al escribir, al elegir o al salir de él. */
function sugerir(si: boolean): void {
  document.getElementById("premio-campo")?.classList.toggle("sugiere", si);
  document.getElementById("prize-chips")?.classList.toggle("sugiere", si);
}

/**
 * Lo escrito en cada lugar del 2.º en adelante cuando solo la lista los sacó de la vista: si la lista se achica un momento
 * (se está pegando o corrigiendo), el premio del 4.º lugar vuelve a su campo cuando la lista vuelve a alcanzar. Cualquier
 * otro cambio (la cantidad, el modo, una campaña) arma los campos con lo que se ve y la olvida, como siempre. El cambio de
 * idioma no cuenta: solo cambian los rótulos. Va al borrador de la pestaña (`premiosDeLaReserva`) y vuelve con él.
 */
let reserva: string[] = [];

/**
 * Arma `cuantos - 1` campos por lugar, conservando lo que ya estaba escrito. `porLaLista`: el cambio vino de la lista
 * (`CAMBIO_MOSTRADO`), y lo de los lugares que se van queda en la reserva.
 */
function armarCampos(cuantos: number, porLaLista = false): void {
  const caja = cajaLugares();
  if (!caja) return;
  // Las sugerencias pueden estar junto a un campo de lugar: vuelven a su sitio antes de vaciar la caja, que se las llevaría.
  devolverSugerencias();
  const campo = document.getElementById("prize");
  const ahora = camposDeLugares().map((i) => i.value);
  if (porLaLista) ahora.forEach((v, i) => (reserva[i] = v));
  else reserva = [];
  const valores = porLaLista ? reserva : ahora;
  caja.hidden = cuantos <= 1;
  if (caja.hidden) {
    caja.replaceChildren();
    pintarLargo();
    return;
  }
  caja.replaceChildren(
    ...Array.from({ length: cuantos - 1 }, (_, i) => i).flatMap((i) => {
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 60;
      input.autocomplete = "off";
      input.dataset.lugar = String(i + 2);
      // Su rótulo de la izquierda ya dice qué va: el campo vacío no repite una frase en cada lugar.
      input.placeholder = "";
      input.setAttribute("aria-label", etiquetaDeLugar(i + 2, getLang()));
      input.value = valores[i] ?? "";
      input.disabled = campo instanceof HTMLInputElement ? campo.disabled : false;
      // Cada lugar en su renglón, con su rótulo a la izquierda, como el cuadro de arriba.
      const fila = document.createElement("div");
      fila.className = "premio-fila";
      // El mismo regalo que el campo de arriba: los campos de cada lugar son iguales (ficha.css).
      fila.dataset.ico = "regalo";
      fila.append(rotuloDeLugar(i + 2), input);
      return [fila, lineaDelCampo(input)];
    }),
  );
  pintarLargo();
}

/**
 * Los campos por lugar que se ofrecen ahora: con más de un ganador y fuera del modo de turnos. Lo llaman el cambio
 * de la cantidad (`#nw`), el cambio de idioma y el modo de turnos.
 * Con la cantidad fija por una campaña de empresa tampoco: lo que se sella es el premio de la campaña, el que firmó
 * la sala, y un premio de otro lugar escrito antes se colaba en ese texto.
 */
export function actualizarLugares(): void {
  armarCampos(lugaresApagados || fijoPorCampana() ? 1 : ganadoresMostrados());
}

/** La lista creció o se achicó y el contador dice otra cantidad: los campos lo siguen, sin perder lo escrito. */
const seguirALaLista = (): void => armarCampos(lugaresApagados || fijoPorCampana() ? 1 : ganadoresMostrados(), true);

/**
 * Los premios del 2.º lugar en adelante que hay que guardar: lo que está en los campos y, después, lo que la lista sacó de
 * la vista y espera en la reserva. Al recargar o al volver de entrar con Google vuelven todos (`reponerLugares`).
 */
export const premiosDeLaReserva = (): string[] => {
  const campos = camposDeLugares().map((i) => i.value);
  return Array.from({ length: Math.max(campos.length, reserva.length) }, (_, i) => (i < campos.length ? campos[i] : reserva[i]) ?? "");
};

/** El premio de cada lugar tal como está en los campos: el cuadro de siempre es el del 1.er. */
export const premiosDeLosCampos = (): string[] => {
  const campo = document.getElementById("prize");
  return [campo instanceof HTMLInputElement ? campo.value : "", ...camposDeLugares().map((i) => i.value)];
};

/**
 * Vacía los campos de los lugares 2 en adelante. El cuadro de siempre (`#prize`, el 1.er premio) no se toca: lo
 * maneja quien llama, con `ponerPremio`. Sirve para que un sorteo nuevo no herede los premios del anterior.
 */
export function vaciarLugares(): void {
  reserva = [];
  for (const input of camposDeLugares()) input.value = "";
  pintarLargo();
}

/**
 * Vuelve a escribir en los campos de los lugares 2 en adelante lo que se guardó de ellos tal como estaba (el borrador de
 * la pestaña, el modo de turnos). Los campos siguen la cantidad de ganadores de ahora: lo que no tiene campo no se
 * escribe. Va aparte del texto que se sella para no perder el premio que no entraba ni mover uno de lugar.
 */
export function reponerLugares(valores: readonly unknown[]): void {
  actualizarLugares();
  camposDeLugares().forEach((input, i) => {
    const valor = valores[i];
    if (typeof valor === "string") input.value = recortar(valor);
  });
  // Lo que no tiene campo porque la lista todavía no alcanza espera en la reserva, como si la lista lo hubiera sacado.
  reserva = valores.map((v) => (typeof v === "string" ? recortar(v) : ""));
  pintarLargo();
}

/** El premio que se sella: los lugares armados en un solo texto; con el campo único queda tal cual. */
export const premioActual = (): string => armarMeta(premiosDeLosCampos(), getLang());

/** El primer lugar de los campos que no entra en lo que se sella, o `null` si entran todos. */
const armadoDeLosCampos = (): Armado => armar(premiosDeLosCampos(), getLang(), MAX_META);
const lugarQueNoEntra = (): number | null => armadoDeLosCampos().fuera;

/** Lo escrito en los campos no entra entero en lo que se sella: Sellar la lista se frena (`freeze.ts`) hasta que se acorte. */
export const premiosNoEntran = (): boolean => lugarQueNoEntra() !== null;

/**
 * Cómo se nombra en el aviso de largo el premio que no entra. Sin nada, por su lugar. La mesa por momentos muestra renglones
 * (tres termos son un renglón con Ganan 3) y nombra el renglón, el mismo número que se ve y que dice su freno.
 */
let numeroDelAviso: ((lugar: number) => number) | null = null;

/** La mesa por momentos pone acá cómo pasar de un lugar a su renglón, y lo saca al desmontarse. */
export function nombrarElAvisoCon(numero: ((lugar: number) => number) | null): void {
  numeroDelAviso = numero;
}

/**
 * La línea de debajo de los campos (`#prize-largo`): dice que los premios no entran y que hay que acortar. La llaman
 * cada letra que se escribe, el cambio de la cantidad y del idioma (los rótulos cambian de largo) y `ponerPremio`.
 * De paso pone o saca el rótulo del cuadro de arriba, que depende de lo mismo: si hay premio en otro lugar.
 */
function pintarLargo(): void {
  rotularElPrimero();
  refrescarAvisoDePlata();
  mirarPremioPronto();
  const linea = document.getElementById("prize-largo");
  if (!linea) return;
  const { fuera, sobra, sobraOtros } = armadoDeLosCampos();
  const noEntra = fuera !== null;
  const varios = premiosDeLosCampos().filter((p) => p.trim() !== "").length > 1;
  const L = T[getLang()];
  const numero = fuera === null ? 1 : (numeroDelAviso?.(fuera) ?? fuera);
  // Lo que se anuncia no cambia con cada letra: dice qué premio no entra y qué hacer. Con un solo premio no habla de lugares.
  const texto = noEntra ? (sobraOtros ? L.prizeNoEntranOtros(varios, numero) : L.prizeNoEntran(varios, numero)) : "";
  if (linea.textContent !== texto) linea.textContent = texto;
  linea.hidden = !noEntra;
  // La cuenta de letras, que sí cambia con cada tecla, va aparte y sin anunciarse: el campo marcado la lee como su
  // descripción al recibir el foco.
  const cuenta = lineaDeLaCuenta(linea);
  const deCuenta = noEntra && !sobraOtros && sobra > 0 ? L.prizeSobran(sobra, varios, numero) : "";
  if (cuenta.textContent !== deCuenta) cuenta.textContent = deCuenta;
  cuenta.hidden = !deCuenta;
  // El campo que no entra queda marcado (`aria-invalid`, con su borde en styles.css): se ve cuál acortar sin leer el aviso.
  for (const campo of campoDeCadaLugar()) {
    const marcado = campo.lugar === fuera;
    if (marcado) campo.input.setAttribute("aria-invalid", "true");
    else campo.input.removeAttribute("aria-invalid");
    describirConLaCuenta(campo.input, marcado && !!deCuenta);
  }
}

/** El id de la línea con la cuenta de letras que sobran. */
const CUENTA = "prize-sobra";

/** La línea de la cuenta, justo después del aviso, donde esté (la herramienta por momentos lo muda). Se arma la primera vez. */
function lineaDeLaCuenta(linea: HTMLElement): HTMLElement {
  let cuenta = document.getElementById(CUENTA);
  if (!cuenta) {
    cuenta = document.createElement("p");
    cuenta.id = CUENTA;
    cuenta.className = "note aviso-premio-cuenta";
    cuenta.hidden = true;
  }
  if (linea.nextElementSibling !== cuenta) linea.after(cuenta);
  return cuenta;
}

/** Suma o saca la cuenta de la descripción del campo, sin tocar lo demás que la describa (como la línea de premio-publico.ts). */
const describirConLaCuenta = (campo: HTMLInputElement, si: boolean): void => describirCon(campo, CUENTA, si);

/** El campo de cada lugar con su número: el cuadro de siempre es el 1 y los demás dicen el suyo en `data-lugar`. */
function campoDeCadaLugar(): { lugar: number; input: HTMLInputElement }[] {
  const primero = document.getElementById("prize");
  const resto = camposDeLugares().map((input) => ({ lugar: Number(input.dataset.lugar), input }));
  return primero instanceof HTMLInputElement ? [{ lugar: 1, input: primero }, ...resto] : resto;
}

/**
 * Al tocar Sellar la lista con premios que no entran: la línea a la vista, con el pliegue abierto, y el cursor en el
 * campo del primer lugar que no entra, para acortarlo ahí. Se encuadra la línea, no el campo: el foco solo dejaba el
 * campo justo encima de la barra de abajo, y la línea quedaba tapada por ella en el celular.
 */
export function mostrarQueNoEntran(): void {
  pintarLargo();
  const fuera = lugarQueNoEntra();
  if (fuera === null) return;
  const linea = document.getElementById("prize-largo");
  const pliegue = linea?.closest("details");
  if (pliegue) pliegue.open = true;
  const campo = fuera === 1 ? document.getElementById("prize") : cajaLugares()?.querySelector(`input[data-lugar="${fuera}"]`);
  if (campo instanceof HTMLInputElement) campo.focus({ preventScroll: true });
  linea?.scrollIntoView?.({ block: "center" });
  // Con la herramienta por momentos estos campos están escondidos: el momento de los premios lleva al renglón que no entra.
  document.dispatchEvent(new CustomEvent("tinkazo:premios-no-entran", { detail: { lugar: fuera } }));
}

/** Los premios que ya salieron en esta sentada: se marcan para no repetir sin querer. */
let salieron: string[] = [];
let montado = false;

/** Los premios que ya salieron en esta sentada, para que los renglones de la herramienta por momentos los marquen igual. */
export const premiosQueSalieron = (): readonly string[] => salieron;

/** Dónde está el cuadro y los botones, o null si la página no los tiene (no es la herramienta). */
function partes(): { campo: HTMLInputElement; caja: HTMLElement } | null {
  const campo = document.getElementById("prize");
  const caja = document.getElementById("prize-chips");
  return campo instanceof HTMLInputElement && caja ? { campo, caja } : null;
}

/** El último campo de lugar que tuvo el foco: los botones de sugerencias lo usan aunque el foco esté en un botón. */
let ultimoCampoDeLugar: HTMLInputElement | null = null;

/**
 * El campo en el que Escape cerró las sugerencias: ahí no se reabren hasta la próxima tecla que escriba o hasta que el foco
 * salga de los premios. Es el campo y no un sí o no: volver del botón al campo con Escape no las reabre, y pasar a otro sí.
 */
let cerradasEn: HTMLInputElement | null = null;

/** Dónde vivían las sugerencias al montar, para devolverlas ahí cuando el foco vuelve al 1.er premio. */
let sitioDeSugerencias: { padre: Node; siguiente: Node | null } | null = null;

/** El campo de premio que tiene el foco, o el primero si ninguno lo tiene: las sugerencias hablan de ese. */
function campoConFoco(): HTMLInputElement | null {
  const p = partes();
  if (!p) return null;
  const activo = document.activeElement;
  if (activo instanceof HTMLInputElement && (activo === p.campo || camposDeLugares().includes(activo))) return activo;
  // Con el foco en una sugerencia, seguir hablando del último lugar que se escribió y no del 1.er premio.
  if (activo instanceof Node && p.caja.contains(activo)) {
    if (ultimoCampoDeLugar?.isConnected && camposDeLugares().includes(ultimoCampoDeLugar)) return ultimoCampoDeLugar;
  }
  return p.campo;
}

/** El número de lugar de un campo de premio: el cuadro de siempre es el 1 y los demás dicen el suyo en `data-lugar`. */
function lugarDelCampo(campo: HTMLInputElement): number {
  if (campo === document.getElementById("prize")) return 1;
  const n = Number(campo.dataset.lugar);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * El grupo de sugerencias dice para qué lugar son: el lector lo nombra con el campo que tiene el foco. Para el cuadro de
 * arriba, solo cuando ese cuadro dice 1.er premio (`primeroLlevaLugar`, el criterio de `rotularElPrimero`): con un solo
 * ganador, o sin premio en otro lugar, lo escrito se lo llevan todos y el grupo se llama como el cuadro, ¿Qué se sortea?
 */
function rotularSugerencias(caja: HTMLElement, campo: HTMLInputElement): void {
  if (campo === document.getElementById("prize") && !primeroLlevaLugar()) {
    caja.removeAttribute("aria-label");
    caja.setAttribute("aria-labelledby", "prize-etiqueta");
    return;
  }
  caja.removeAttribute("aria-labelledby");
  caja.setAttribute("aria-label", T[getLang()].prizeSugerencias(lugarDelCampo(campo)));
}

/** Enfoca algo dentro de una caja que se recorre y lo lleva a la vista, sin mover la página más de lo necesario. */
function enfocarALaVista(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ block: "nearest" });
}

/**
 * Los recientes que se ofrecen en un campo. Un reciente sellado con premios distintos es el texto armado (1.er premio:
 * Termo, 2.º premio: Bici): en el cuadro de arriba se ofrece entero, porque `ponerPremio` lo vuelve a repartir en sus
 * campos, y en el campo de un lugar se ofrece cada premio por separado, que es lo que ese campo lleva.
 */
function recientesDelCampo(campo: HTMLInputElement): string[] {
  const recientes = leerRecientes();
  if (campo === document.getElementById("prize")) return recientes;
  return recientes.flatMap((r) => {
    const lugares = lugaresDeMeta(r);
    return lugares && lugares.length > 1 ? lugares.map((l) => l.premio) : [r];
  });
}

/**
 * Mueve la caja de sugerencias justo después del campo que tiene el foco. Con el 1.er premio vuelve a su sitio. Si ya está
 * ahí no se toca: sacarla y volver a ponerla le quitaría el foco a la sugerencia que lo tenga.
 */
function ubicarSugerencias(caja: HTMLElement, campo: HTMLInputElement): void {
  if (campo !== document.getElementById("prize")) {
    if (campo.isConnected && campo.nextSibling !== caja) campo.insertAdjacentElement("afterend", caja);
    return;
  }
  const sitio = sitioDeSugerencias;
  if (sitio?.padre.isConnected && (sitio.siguiente === null || sitio.siguiente.parentNode === sitio.padre)) {
    if (caja.parentNode !== sitio.padre || caja.nextSibling !== sitio.siguiente) sitio.padre.insertBefore(caja, sitio.siguiente);
    return;
  }
  const fila = campo.closest(".premio-fila") ?? campo;
  if (fila.nextSibling !== caja) fila.insertAdjacentElement("afterend", caja);
}

/**
 * Las sugerencias vuelven a su sitio de siempre, debajo del 1.er premio, si están junto a un campo de lugar. Esos campos
 * viven en una caja que se vacía y se rearma (`armarCampos`), y vaciarla con ellas adentro las sacaba de la página para
 * siempre. Se esconden: el campo del que hablaban se va o ya no tiene el foco.
 */
function devolverSugerencias(): void {
  const p = partes();
  if (!p || !cajaLugares()?.contains(p.caja)) return;
  ubicarSugerencias(p.caja, p.campo);
  cerradasEn = null;
  ultimoCampoDeLugar = null;
  sugerir(false);
}

/**
 * Muestra u oculta las sugerencias según el campo: salen vacío y enfocado, y se van al escribir, elegir o salir. Solo se
 * mudan junto al campo que tiene el foco: un premio escrito por código en otro campo no se las lleva.
 */
function mirarSugerencias(campo: HTMLInputElement): void {
  const p = partes();
  // Si ya se veían debajo de este mismo campo: entonces no hay nada que acercar.
  const yaSeVeian = !!p && p.caja.classList.contains("sugiere") && p.caja.previousElementSibling === campo;
  if (p && document.activeElement === campo) ubicarSugerencias(p.caja, campo);
  // Escape las cerró en otro campo: en este salen como siempre.
  if (cerradasEn !== campo) cerradasEn = null;
  // Los botones se arman para el cuadro de arriba o para un lugar (`recientesDelCampo`): al pasar de uno al otro, se rearman.
  if (p && document.activeElement === campo && pintadoParaUnLugar !== (campo !== p.campo)) pintar();
  const salen = !cerradasEn && document.activeElement === campo && !campo.value.trim() && !campo.disabled;
  sugerir(salen);
  // Debajo de un lugar al fondo de la columna, con el teclado del celular abierto o con zoom, se abrirían fuera de la vista: se
  // acercan una vez, al abrirse junto a ese campo. El foco se queda en el campo, para seguir escribiendo.
  if (p && salen && !yaSeVeian && campo !== p.campo) p.caja.scrollIntoView?.({ block: "nearest" });
  sincronizarPremios();
}

/** Si los botones se armaron por última vez para el campo de un lugar y no para el cuadro de arriba. */
let pintadoParaUnLugar = false;

export const sugeridos = (): string[] => {
  const v = T[getLang()].prizeSugeridos;
  return Array.isArray(v) ? v : [];
};

/** Arma los botones: los recientes y los sugeridos, marcando el elegido y los que ya salieron. */
function pintar(): void {
  const p = partes();
  if (!p) return;
  const { caja } = p;
  const campo = campoConFoco() ?? p.campo;
  pintadoParaUnLugar = campo !== p.campo;
  rotularSugerencias(caja, campo);
  const usados = new Set(salieron.map(clave));
  caja.innerHTML = opciones(sugeridos(), recientesDelCampo(campo))
    .map((o) => {
      const ya = usados.has(clave(o.texto));
      const texto = esc(o.texto);
      const clases = [o.reciente ? "reciente" : "", ya ? "salio" : ""].filter(Boolean).join(" ");
      const aviso = [o.reciente ? t("prizeRecent") : "", ya ? t("prizeUsed") : ""].filter(Boolean).join(", ");
      return (
        `<button type="button" class="${clases}" data-premio="${texto}" aria-pressed="${esElegido(campo.value, o.texto)}"` +
        `${aviso ? ` title="${aviso}"` : ""}${campo.disabled ? " disabled" : ""}>` +
        `${o.reciente ? '<span aria-hidden="true">↺ </span>' : ""}${ya ? '<span aria-hidden="true">✓ </span>' : ""}${texto}` +
        `${ya ? `<span class="sr-only"> (${t("prizeUsed")})</span>` : ""}</button>`
      );
    })
    .join("");
}

/** Pone lo que dice el cuadro en los botones: cuál está elegido, y si se pueden tocar. */
export function sincronizarPremios(): void {
  const p = partes();
  if (!p) return;
  const campo = campoConFoco() ?? p.campo;
  rotularSugerencias(p.caja, campo);
  for (const b of p.caja.querySelectorAll<HTMLButtonElement>("button[data-premio]")) {
    b.setAttribute("aria-pressed", String(esElegido(campo.value, b.dataset.premio ?? "")));
    b.disabled = campo.disabled;
  }
}

/**
 * Escribe el premio en el cuadro (el sello, la imagen y las bases lo leen de ahí) y refleja el cambio. Un texto
 * armado por lugares vuelve a sus campos: el 1.er al cuadro de siempre y los demás a los suyos, aunque la cantidad
 * de ganadores de ahora no los ofrezca (se restauro un sorteo ya sellado).
 */
export function ponerPremio(valor: string): void {
  const p = partes();
  if (!p) return;
  const lugares = lugaresDeMeta(valor);
  if (lugares && lugares.length > 1) {
    // Cada premio vuelve al campo de su número de lugar, no al de su orden en el texto: si el 1.º quedó vacío, el
    // 2.º no sube al cuadro de arriba. Por eso hacen falta campos hasta el lugar más alto, no tantos como premios.
    armarCampos(Math.max(lugaresApagados ? 1 : ganadoresPedidos(), ...lugares.map((l) => l.lugar)));
    p.campo.value = recortar(lugares.find((l) => l.lugar === 1)?.premio ?? "");
    const caja = cajaLugares();
    for (const { lugar, premio } of lugares) {
      if (lugar === 1) continue;
      const input = caja?.querySelector<HTMLInputElement>(`input[data-lugar="${lugar}"]`);
      if (input) input.value = recortar(premio);
    }
  } else {
    actualizarLugares();
    p.campo.value = recortar(valor);
  }
  sincronizarPremios();
  pintarLargo();
  // Sin `input`, que es del teclado: lo escuchan el resumen de "Sellar la lista" y la barra, que lo muestran.
  p.campo.dispatchEvent(new CustomEvent("tinkazo:premio"));
}

/**
 * Anota un premio como usado en un sello: la próxima vez es uno de los últimos.
 * Se llama solo con sorteos de verdad, no con la demo.
 */
export function recordarPremio(premio: string): void {
  if (!limpio(premio)) return;
  guardarRecientes(agregarReciente(leerRecientes(), premio));
  pintar();
}

/** Un premio ya salió en esta sentada: queda marcado "ya salió" hasta recargar o empezar de nuevo. */
export function marcarSalio(premio: string): void {
  if (!limpio(premio) || salieron.some((p) => clave(p) === clave(premio))) return;
  salieron = [...salieron, limpio(premio)];
  pintar();
}

/** Empieza de nuevo (otra lista, otro evento): ninguno está marcado. */
export function olvidarSalieron(): void {
  if (!salieron.length) return;
  salieron = [];
  pintar();
}

/** Los botones de la herramienta: se arman, se tocan, y se vuelven a armar al cambiar de idioma. */
export function montarPremios(): void {
  const p = partes();
  if (!p || montado) return;
  montado = true;
  sitioDeSugerencias = { padre: p.caja.parentNode as Node, siguiente: p.caja.nextSibling };
  // Debajo del cuadro, la línea que dice que lo escrito lo ven todos, si trae un dato de una persona (premio-publico.ts).
  (p.campo.closest(".premio-fila") ?? p.campo).after(lineaDelCampo(p.campo));
  p.caja.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-premio]");
    const campo = campoConFoco();
    if (!b || !campo || campo.disabled) return;
    // Al elegir con el teclado el foco está en la caja; reubicarla puede soltarlo antes de tiempo.
    const desdeSugerencia = document.activeElement instanceof Node && p.caja.contains(document.activeElement);
    const texto = alternar(campo.value, b.dataset.premio ?? "");
    if (campo === p.campo) {
      ponerPremio(texto);
    } else {
      // Un texto armado por lugares no entra en el campo de un lugar: el sello quedaría con un rótulo dentro de otro y no
      // se podría leer por lugares. `recientesDelCampo` ya no los ofrece ahí, y esto frena uno que quedara de antes.
      if ((lugaresDeMeta(texto)?.length ?? 0) > 1) return;
      campo.value = recortar(texto);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      sincronizarPremios();
      pintarLargo();
    }
    sugerir(false);
    // Elegido en el 1.er premio: en un celular el teclado se va, que taparía la tecla. El foco pasa a lo que sigue, cuántos
    // ganan, y no queda en el aire: con el teclado se sigue desde ahí. En el campo de un lugar, ese botón queda arriba y
    // cambiaría cuántos ganan: el foco se queda en el campo. Si se eligió desde una sugerencia, vuelve al campo que escribió.
    if (document.activeElement === campo) {
      if (campo !== p.campo) return;
      const sigue = document.getElementById("nw-mas");
      if (sigue instanceof HTMLButtonElement && !sigue.disabled && !sigue.hidden) sigue.focus({ preventScroll: true });
      else campo.blur();
    } else if (desdeSugerencia || (document.activeElement instanceof Node && p.caja.contains(document.activeElement))) {
      enfocarALaVista(campo);
    }
  });
  // Apretar una sugerencia no le saca el foco al campo: si se lo sacara, se irían antes de recibir el toque.
  p.caja.addEventListener("mousedown", (e) => e.preventDefault());
  const mirar = (e: Event): void => {
    ultimoCampoDeLugar = null;
    if (e.type === "input") cerradasEn = null;
    mirarSugerencias(p.campo);
  };
  p.campo.addEventListener("focus", mirar);
  p.campo.addEventListener("click", mirar);
  p.campo.addEventListener("input", mirar);
  // Los campos de cada lugar se arman y se rearman: los escucha su caja, que no cambia.
  const lugares = cajaLugares();
  const mirarLugar = (e: Event): void => {
    if (e.target instanceof HTMLInputElement) {
      ultimoCampoDeLugar = e.target;
      if (e.type === "input") cerradasEn = null;
      mirarSugerencias(e.target);
    }
  };
  lugares?.addEventListener("focusin", mirarLugar);
  lugares?.addEventListener("click", mirarLugar);
  lugares?.addEventListener("input", mirarLugar);
  /** El foco está en los premios: en un campo de premio o en una sugerencia. */
  const enLosPremios = (nodo: EventTarget | null): boolean =>
    nodo instanceof Node && (nodo === p.campo || p.caja.contains(nodo) || camposDeLugares().some((c) => c === nodo));
  // El foco sale de los premios, de un campo o de una sugerencia a otra parte: se van y la caja vuelve a su sitio, fuera de
  // los campos de lugar que se rearman. Si pasa a otro campo o a una sugerencia, decide lo que lo recibe (`mirarSugerencias`).
  const alSalir = (e: FocusEvent): void => {
    if (enLosPremios(e.relatedTarget)) return;
    cerradasEn = null;
    sugerir(false);
    devolverSugerencias();
  };
  // Escape cierra las sugerencias del campo que tiene el foco y, desde una sugerencia, vuelve a ese campo.
  const alEscape = (e: KeyboardEvent): void => {
    const activo = document.activeElement;
    if (e.key !== "Escape" || !enLosPremios(activo)) return;
    const campo = campoConFoco();
    cerradasEn = campo;
    sugerir(false);
    if (activo instanceof Node && p.caja.contains(activo) && campo) enfocarALaVista(campo);
  };
  // Con la flecha abajo se pasa a las sugerencias del campo que tiene el foco, para alcanzarlas con el teclado.
  const bajarASugerencias = (e: KeyboardEvent): void => {
    if (e.key !== "ArrowDown") return;
    // Con el foco ya en una sugerencia, la flecha abajo pasa a la siguiente y no vuelve a la primera.
    if (e.target instanceof Element && e.target.closest("#prize-chips")) {
      const botones = [...p.caja.querySelectorAll<HTMLButtonElement>("button[data-premio]:not([disabled])")];
      const actual = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      const siguiente = actual ? botones[botones.indexOf(actual) + 1] : undefined;
      if (!siguiente) return;
      e.preventDefault();
      enfocarALaVista(siguiente);
      return;
    }
    if (!document.getElementById("premio-campo")?.classList.contains("sugiere")) return;
    const primera = p.caja.querySelector<HTMLButtonElement>("button[data-premio]:not([disabled])");
    if (!primera) return;
    e.preventDefault();
    enfocarALaVista(primera);
  };
  // Las sugerencias viven en una de estas dos cajas, la del 1.er premio o la de los lugares, que no se tocan entre sí: cada
  // tecla y cada salida de un campo o de una sugerencia llega a una sola.
  for (const contenedor of [document.getElementById("premio-campo"), lugares]) {
    contenedor?.addEventListener("focusout", alSalir);
    contenedor?.addEventListener("keydown", (e) => {
      alEscape(e);
      bajarASugerencias(e);
    });
  }
  // Por si una página no tiene la caja del 1.er premio: Escape y la salida desde una sugerencia las cierran igual. Atender
  // dos veces lo mismo no cambia nada. La flecha abajo no va acá, porque saltaría dos sugerencias.
  p.caja.addEventListener("focusout", alSalir);
  p.caja.addEventListener("keydown", alEscape);
  document.getElementById("btn-premios-lugar")?.addEventListener("click", () => {
    lugaresAbiertos = true;
    mostrarLugares();
    camposDeLugares()[0]?.focus();
  });
  p.campo.addEventListener("input", sincronizarPremios);
  // Al escribir, en el cuadro o en un lugar, se ve enseguida si lo escrito ya no entra en lo que se sella.
  p.campo.addEventListener("input", pintarLargo);
  lugares?.addEventListener("input", pintarLargo);
  // Con más de un ganador, un campo por lugar: sigue la cantidad y, al cambiar de idioma, los rótulos.
  document.getElementById("nw")?.addEventListener("change", actualizarLugares);
  document.getElementById("nw")?.addEventListener("input", actualizarLugares);
  // La lista creció o se achicó y el contador dice otra cantidad: los campos lo siguen.
  document.getElementById("nw")?.addEventListener(CAMBIO_MOSTRADO, seguirALaLista);
  // El idioma cambia los rótulos y no la cantidad: los campos se rearman sin olvidar lo que la lista sacó de la vista.
  onLangChange(() => {
    pintar();
    seguirALaLista();
  });
  actualizarLugares();
  pintar();
}

/** Para las pruebas: vuelve al estado de recién cargada la página. */
export function reiniciarPremios(): void {
  salieron = [];
  montado = false;
  lugaresAbiertos = false;
  ultimoCampoDeLugar = null;
  cerradasEn = null;
  sitioDeSugerencias = null;
}

