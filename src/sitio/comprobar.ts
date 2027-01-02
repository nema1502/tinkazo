/**
 * La cara de la página de comprobar. No comprueba nada: mira lo que `src/verify.ts` va escribiendo (el veredicto, cada comprobación y
 * quién ganó) y lo dibuja. Una marca sale recién cuando la comprobación de verdad terminó, y con un problema no hay fiesta.
 */
import { texto } from "../idioma";
import "./movimiento";
import { anunciarVeredicto, decirEstado } from "./lector";
import { SE_VEN } from "./cuantos-se-ven";
import { ofrecerPegarOtro } from "./pegar-otro";
import { laListaCerrada } from "../lista-cerrada";
import { sinFlecha } from "./textos";
import { recargarPagina } from "../se-va";

type Estado = "ok" | "bad" | "pending" | "working";
const $ = (id: string): HTMLElement | null => document.getElementById(id);

/** Los dibujos bajan recién cuando hay a quién dibujar. Si no bajan, la página dice todo igual, sin las figuras. */
let bajando: Promise<typeof import("./figuras") | null> | undefined;
const conFiguras = (dibujar: (f: typeof import("./figuras")) => void, sin?: () => void): void => {
  bajando ??= import("./figuras").catch(() => null);
  void bajando.then((f) => (f ? dibujar(f) : sin?.()));
};

/**
 * Qué comprobaciones sostienen cada una de las tres. Si a una le falta algo o algo no cuadra, lo dice la peor. La lista vale como
 * cerrada antes solo si alguien de afuera lo atestigua: sin sello, queda en duda.
 */
const TRES: readonly { id: string; aun: string; bien: string; mal: string; roto: string; de: readonly string[] }[] = [
  { id: "s-p1", aun: "sP1Aun", bien: "sP1", mal: "sP1Mal", roto: "sP1Ajena", de: ["vCheckList", "vCheckOfficial", "vCheckChain", "vCheckSealedFirst", "vCheckWitness"] },
  { id: "s-p2", aun: "sP2Aun", bien: "sP2", mal: "sP2Mal", roto: "sP2Roto", de: ["vCheckRound", "vCheckSeed"] },
  { id: "s-p3", aun: "sP3Aun", bien: "sP3", mal: "sP3Mal", roto: "sP3Roto", de: ["vCheckWinner", "vCheckOrden"] },
];
/** Qué le pasó a la lista cuando el veredicto es rojo: que no se pudo comprobar es otra cosa, y es de cuando falla la conexión. */
const LISTA_ROTA: readonly (readonly [string, string])[] = [["vCheckList", "sP1Cambio"], ["vCheckSealedFirst", "sP1Tarde"]];
/** El registro no coincide por lo que cuentan las otras dos (otro número, otro ganador): la lista que sí es la sellada no carga con la culpa. */
const laListaEstaBien = (leidas: ReadonlyMap<string, Estado>): boolean =>
  ["vCheckList", "vCheckOfficial", "vCheckSealedFirst"].every((k) => leidas.get(texto(k)) === "ok") && ["vCheckRound", "vCheckSeed", "vCheckWinner", "vCheckOrden"].some((k) => leidas.get(texto(k)) === "bad");
/**
 * Un veredicto en amarillo no es una prueba que falló: la cuenta cierra y falta algo. Qué falta lo dice su titular, y acá, cuál de las
 * tres lo cuenta y con qué palabras. Las que esperan su resultado no dudan de la lista, que ya quedó cerrada.
 */
const A_MEDIAS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  vVerdictSealedAgain: { "s-p1": "sP1Otra" },
  otraRedOficial: { "s-p1": "sP1Otra" },
  // Uno sin guardar, ya visto: el azar es el público, y ni la lista ni quién ganó se pueden comprobar.
  vVerdictPartial: { "s-p1": "sP1Nadie", "s-p3": "sP3Mal" },
  otroNoEsElPrimero: { "s-p1": "sP1Antes" },
  vVerdictPending: { "s-p3": "sP3Falta" },
  vVerdictWaiting: { "s-p2": "sP2Falta", "s-p3": "sP3Espera" },
  // El mismo sorteo, cuando ya falta poco y la página lo espera (`src/mirar-sorteo.ts`).
  espMomento: { "s-p2": "sP2Falta", "s-p3": "sP3Espera" },
  cortinaNumero: { "s-p2": "sP2Falta", "s-p3": "sP3Espera" },
};
const SIN_TESTIGO: Readonly<Record<string, string>> = { "s-p1": "sP1Nadie" };
/**
 * Un evento con varios sorteos dice en su veredicto lo que sus comprobaciones no cuentan: un número que todavía no salió, la misma lista
 * en otro evento, y un final que no cuadra, que pone en duda el resultado aunque lo demás dé bien.
 */
const evento = (): string | undefined => document.body.dataset.evento;
const ESPERANDO: Readonly<Record<string, string>> = { "s-p2": "sP2Falta", "s-p3": "sP3Espera" };
/** Falta el número de un sorteo y los otros ya salieron: sus ganadores están a la vista. */
const ESPERA_UNO: Readonly<Record<string, string>> = { "s-p2": "sP2FaltaUno", "s-p3": "sP3EsperaUno" };
const tiene = (que: string): boolean => !!evento() && !!$("verdict")?.dataset.falta?.split(" ").includes(que);
const queLeFalta = (): Readonly<Record<string, string>> => ({ ...(tiene("esperando") ? ESPERANDO : {}), ...(tiene("espera-uno") ? ESPERA_UNO : {}), ...(tiene("otra") ? A_MEDIAS.vVerdictSealedAgain : {}) });
const queFalta = (): Readonly<Record<string, string>> => evento() ? queLeFalta() : A_MEDIAS[Object.keys(A_MEDIAS).find((k) => texto(k) === $("verdict-title")?.textContent) ?? ""] ?? SIN_TESTIGO;

/**
 * Los otros sellos de la misma lista pueden bajar el verde a amarillo. La fiesta y el oro los esperan lo que tarden: quien mira un
 * segundo y se va se queda con lo que vio. Apenas se terminó de mirar, haya otros o no, o no se haya podido, ya no se espera.
 */
function yaSePuedeFestejar(): boolean {
  // Un evento avisa solo cuándo terminó de mirar (`src/verify-v3.ts`).
  if (evento()) return evento() !== "mirando";
  return document.body.dataset.sellos === "mirados" || $("sec-seals")?.style.display === "block";
}

const PEOR: readonly Estado[] = ["bad", "pending", "working", "ok"];

/** El estado de cada comprobación escrita en la lista, por su rótulo. */
function leerComprobaciones(): Map<string, Estado> {
  const leidas = new Map<string, Estado>();
  for (const li of document.querySelectorAll("#checks > .check")) {
    const estado = PEOR.find((e) => li.classList.contains(e)), rotulo = li.querySelector("b")?.textContent ?? "";
    if (estado) {
      leidas.set(rotulo, estado);
      decirEstado(li, estado);
    }
  }
  return leidas;
}

export function estadoDeTres(leidas: ReadonlyMap<string, Estado>, claves: readonly string[], t: (k: string) => string, termino: boolean): Estado {
  const suyas = claves.map((k) => leidas.get(t(k))).filter((e): e is Estado => e !== undefined);
  // Todavía sin nada: se está mirando o, si ya terminó, no se llegó a mirar.
  if (!suyas.length) return termino ? "pending" : "working";
  return PEOR.find((e) => suyas.includes(e)) ?? "working";
}

const veredicto = (): string => ["ok", "partial", "bad"].find((e) => $("verdict")?.classList.contains(e)) ?? "working";

function pintar(): void {
  const escena = $("s-escena"), estado = veredicto(), leidas = leerComprobaciones();
  if (!escena) return;
  // Un sorteo que no se pudo mirar también termina, con el color de estar mirando: se distingue porque ya no queda nada en curso.
  // Con todo comprobado, falta saber si con la misma lista se hizo otro sorteo: eso también es estar mirando.
  const esperaLosSellos = estado === "working" && !evento() && document.body.dataset.sellos === "mirando";
  // Si la búsqueda se alarga, el cartel ya dice lo que se sabe: se marca el azar y el resultado, y sigue en espera solo la lista. Un evento
  // escribe todo lo suyo junto y busca los otros después: desde ahí está igual.
  const faltaLaLista = estado === "working" && (evento() ? evento() === "mirando" && leidas.size > 0 : document.body.dataset.sellos === "vencidos");
  const enCurso = esperaLosSellos || faltaLaLista || [...leidas.values()].includes("working") || (leidas.size === 0 && estado === "working");
  const termino = estado !== "working" || !enCurso;
  const festeja = estado === "ok" && yaSePuedeFestejar();
  escena.dataset.estado = estado === "working" && termino ? "duda" : estado === "ok" && !festeja ? "working" : estado;
  if (escena.dataset.estado !== "working" && evento() !== "mirando") anunciarVeredicto();
  // Un enlace que no trae ningún sorteo no tiene lista donde buscarse ni nada que marcar: queda lo que pasó y por dónde seguir.
  // Tampoco uno que este navegador no puede abrir (`verify-v3.ts`): no se miró nada, y su cartel dice cómo seguir.
  // Uno de antes sin guardar está entero: lo que se ofrece es verlo igual. De uno que no es de acá no queda nada que mirar, como de uno cortado.
  const cortado = estado === "partial" && !evento() && document.body.dataset.sinGuardar !== "viejo", otroNavegador = !!$("verdict")?.hasAttribute("data-otro-navegador");
  const sinSorteo = termino && (estado === "bad" || cortado || otroNavegador) && !$("v-names")?.childElementCount && !leidas.size;
  document.body.classList.toggle("s-sin-sorteo", sinSorteo);
  // Un enlace que llegó cortado: se puede pegar otro ahí nomás.
  ofrecerPegarOtro(sinSorteo && cortado);
  rehacerAMano(escena.dataset.estado === "duda");
  const falta = estado === "partial" ? queFalta() : {};
  // El registro que falta grabar no es de la lista: lo cuenta el renglón del resultado.
  if (falta["s-p3"] || (estado === "bad" && laListaEstaBien(leidas))) leidas.delete(texto("vCheckChain"));
  // Una lista que cuadra y que nadie selló no se puede dar por cerrada antes, diga lo que diga el resto.
  const nadieLaSello = !evento() && leidas.get(texto("vCheckList")) === "ok" && leidas.get(texto("vCheckSealedFirst")) !== "ok";
  // Con un número que no es el que salió, quién ganó tampoco vale, aunque la cuenta cierre con ese número.
  const sinSuNumero = !evento() && ["vCheckRound", "vCheckSeed"].some((k) => leidas.get(texto(k)) === "bad");
  for (const { id, aun, bien, mal, roto, de } of TRES) {
    const fila = $(id), b = fila?.querySelector("b"), leido = id === "s-p3" && estado === "bad" && (tiene("final") || sinSuNumero) ? "bad" : estadoDeTres(leidas, de, texto, termino);
    const porque = falta[id] ?? (id === "s-p1" && nadieLaSello && (leido === "ok" || leido === "pending") ? SIN_TESTIGO[id] : undefined);
    // Las tres marcas salen con la fiesta: una puesta antes se podría tener que sacar.
    const suyo = porque ? "pending" : leido === "ok" && (esperaLosSellos || (faltaLaLista && id === "s-p1") || (estado === "ok" && !festeja)) ? "working" : leido;
    if (!fila || !b) continue;
    fila.dataset.estado = suyo;
    // A un enlace que le falta el final del evento no se le dice que su resultado no vale: lo que trae puede estar bien.
    const loQuePaso = id === "s-p1" ? (LISTA_ROTA.find(([c]) => leidas.get(texto(c)) === "bad")?.[1] ?? roto) : tiene("final") ? mal : roto;
    const k = porque ?? (suyo === "bad" && estado === "bad" ? loQuePaso : suyo === "bad" || suyo === "pending" ? mal : suyo === "ok" ? bien : aun);
    if (b.dataset.i !== k) b.dataset.i = k;
    if (b.textContent !== texto(k)) b.textContent = texto(k);
  }
  pintarGanadores(festeja);
  // Los muñecos bajan recién ahora, con todo dicho: lo que se comprueba no espera a nadie. En un verde que espera los otros sellos, con la fiesta.
  // En el enlace de un evento, cuando ya se miraron todos sus sorteos.
  if (bajando && termino && evento() !== "mirando" && (estado !== "ok" || festeja)) conFiguras((f) => f.yaSeVio());
}

/** Si no se pudo terminar de mirar, Rehacer va adentro del cartel que lo dice. Si no, con los otros botones. */
function rehacerAMano(adentro: boolean): void {
  const boton = $("s-rehacer"), cartel = $("verdict"), vecino = $("btn-comprobar");
  if (!boton || !cartel || !vecino || (boton.parentElement === cartel) === adentro) return;
  if (adentro) cartel.append(boton);
  else vecino.before(boton);
  // Al lado de un sorteo que no se pudo mirar, Rehacer se lee como volver a sortear.
  const dice = boton.querySelector<HTMLElement>("[data-i]"), clave = adentro ? "evOtraVez" : "sRehacer";
  if (dice) {
    dice.dataset.i = clave;
    dice.textContent = texto(clave);
  }
  boton.classList.toggle("s-tecla", adentro);
  boton.classList.toggle("s-boton", !adentro);
}

function pintarGanadores(oro: boolean): void {
  const lugar = $("s-ganadores"), caja = $("v-winners");
  if (!lugar || !caja) return;
  const nombres = [...caja.querySelectorAll(".winner-name")].map((n) => n.textContent ?? "");
  // Lo que dice la tarjeta de cada quien: con varios premios, cada persona levanta el suyo.
  const renglones = [...caja.querySelectorAll(".winner-card")].slice(0, SE_VEN).map((c) => c.querySelector(".winner-prize")?.textContent ?? "");
  const ellos = JSON.stringify([nombres.slice(0, SE_VEN), renglones]), esto = ellos + oro;
  if (esto === lugar.dataset.quienes) return;
  // Si son los mismos y ahora se festejan, siguen a la vista hasta que llega su dorado. Si dejan de festejarse, el dorado se va ya.
  if (!oro || !lugar.dataset.quienes?.startsWith(ellos)) lugar.replaceChildren();
  lugar.dataset.quienes = esto;
  lugar.dataset.cuantos = String(Math.min(SE_VEN, nombres.length));
  if (!nombres.length) return;
  conFiguras(async (f) => {
    // Mientras tanto puede cambiar lo comprobado: se dibuja solo si sigue siendo lo mismo.
    const de = await f.quienesSon(), sigue = (): boolean => lugar.dataset.quienes === esto;
    // Todo sale de los dibujos de la casa: el nombre solo elige la figura y no viaja adentro.
    if (sigue()) await f.ponerGanadores(lugar, nombres, renglones.map(f.dibujoDelPremio), oro, de, sigue);
  }, () => void (lugar.dataset.cuantos = "0"));
}

/** Quienes esperan a que empiece el show son los de este sorteo. Salen parejo de toda la lista, sin mirar quién ganó. */
function llenarElPublico(): void {
  const lineas = laListaCerrada();
  if (!lineas?.length) return;
  for (const publico of document.querySelectorAll(".s-publico")) {
    const lugares = [...publico.children] as HTMLElement[], n = Math.min(lugares.length, lineas.length);
    for (const de_mas of lugares.splice(n)) de_mas.remove();
    conFiguras(async (f) => {
      // El telón ya se ve: su gente es lo primero que baja del 3D, y es la misma que después juega.
      f.yaSeVio();
      const de = await f.conLaLista(lineas);
      lugares.forEach((lugar, i) => f.ponerCara(lugar, de(lineas[Math.floor((i * lineas.length) / n)] ?? ""), 128));
    });
  }
}

/** La lista con su personaje al lado de cada nombre. */
function vestirLaLista(): void {
  const lista = $("v-names");
  if (lista && (bajando || lista.querySelector(":scope > i"))) conFiguras((f) => f.vestir(lista));
}

function buscando(): void {
  const campo = $("v-buscar") as HTMLInputElement | null, cara = $("s-buscado");
  if (!campo || !cara) return;
  let vez = 0;
  const poner = (): void => {
    const esta = ++vez;
    // Lo encontrado se trae a la vista adentro de la lista, sin mover la página. Al lado de lo que se escribe va su mismo personaje, y si no es nadie, la sombra.
    const hallado = document.querySelector<HTMLElement>("#v-names i.match"), lista = $("v-names");
    conFiguras(async (f) => {
      const quien = hallado && await f.elDelRenglon(hallado);
      // Si mientras tanto se escribió otra letra, vale lo último.
      if (esta === vez) f.ponerCara(cara, quien, 66);
    });
    if (hallado && lista) lista.scrollTo({ top: hallado.offsetTop - lista.clientHeight / 2 });
  };
  campo.addEventListener("input", () => setTimeout(poner));
  campo.addEventListener("focus", poner, { once: true });
}

const mirar = (id: string, hacer: () => void, que: MutationObserverInit): void => {
  const el = $(id);
  if (el) new MutationObserver(hacer).observe(el, que);
};
mirar("verdict", pintar, { attributes: true, attributeFilter: ["class"] });
mirar("checks", pintar, { childList: true });
mirar("v-winners", pintar, { childList: true });
mirar("v-names", () => {
  vestirLaLista();
  llenarElPublico();
  pintar();
}, { childList: true });
mirar("sec-seals", pintar, { attributes: true, attributeFilter: ["style"] });
new MutationObserver(pintar).observe(document.body, { attributes: true, attributeFilter: ["data-sellos"] });
// El panel de los premios pagados trae sus textos aparte, con la flecha que acá no va.
mirar("pagos-cuerpo", () => {
  for (const a of document.querySelectorAll("#pagos-cuerpo .gan-enlace")) if (sinFlecha(a.textContent ?? "") !== a.textContent) a.textContent = sinFlecha(a.textContent ?? "");
}, { childList: true, subtree: true });
// Ver el detalle abre lo plegado antes de bajar hasta ahí.
$("btn-comprobar")?.addEventListener("click", () => $("s-tecnico")?.setAttribute("open", ""), { capture: true });
$("s-rehacer")?.addEventListener("click", recargarPagina);
buscando();
vestirLaLista();
pintar();
