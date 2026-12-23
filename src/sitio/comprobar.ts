/**
 * La cara de la página de comprobar. No comprueba nada: mira lo que `src/verify.ts` va escribiendo (el veredicto, cada comprobación y
 * quién ganó) y lo dibuja. Una marca sale recién cuando la comprobación de verdad terminó, y con un problema no hay fiesta.
 */
import { texto } from "../idioma";
import { laListaCerrada } from "../lista-cerrada";
import type { Clave } from "../personajes/clave";
import "./movimiento";
import { sinFlecha } from "./textos";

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
const TRES: readonly { id: string; bien: string; mal: string; de: readonly string[] }[] = [
  { id: "s-p1", bien: "sP1", mal: "sP1Mal", de: ["vCheckList", "vCheckOfficial", "vCheckChain", "vCheckSealedFirst", "vCheckWitness"] },
  { id: "s-p2", bien: "sP2", mal: "sP2Mal", de: ["vCheckRound", "vCheckSeed"] },
  { id: "s-p3", bien: "sP3", mal: "sP3Mal", de: ["vCheckWinner", "vCheckOrden"] },
];
/**
 * Un veredicto en amarillo no es una prueba que falló: la cuenta cierra y falta algo. Qué falta lo dice su titular, y acá, cuál de las
 * tres lo cuenta y con qué palabras. Las que esperan su resultado no dudan de la lista, que ya quedó cerrada.
 */
const A_MEDIAS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  vVerdictSealedAgain: { "s-p1": "sP1Otra" },
  vVerdictPending: { "s-p3": "sP3Falta" },
  vVerdictWaiting: { "s-p2": "sP2Falta", "s-p3": "sP3Espera" },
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
 * Los otros sellos de la misma lista llegan un momento después del verde y lo pueden bajar a amarillo. La fiesta y el oro los esperan,
 * con un tope: si no llegan, la página se queda con lo comprobado. Apenas se terminó de mirar, haya otros o no, ya no se espera.
 */
const ESPERA_DE_LOS_SELLOS_MS = 2500;
let sinEsperar = false, esperando = false;
function yaSePuedeFestejar(): boolean {
  // Un evento avisa solo cuándo terminó de mirar (`src/verify-v3.ts`).
  if (evento()) return evento() !== "mirando";
  if (sinEsperar || document.body.dataset.sellos === "mirados" || $("sec-seals")?.style.display === "block") return true;
  if (!esperando) setTimeout(() => {
    sinEsperar = true;
    pintar();
  }, ESPERA_DE_LOS_SELLOS_MS);
  esperando = true;
  return false;
}

const PEOR: readonly Estado[] = ["bad", "pending", "working", "ok"];

/** El estado de cada comprobación escrita en la lista, por su rótulo. */
function leerComprobaciones(): Map<string, Estado> {
  const leidas = new Map<string, Estado>();
  for (const li of document.querySelectorAll("#checks > .check")) {
    const estado = PEOR.find((e) => li.classList.contains(e)), rotulo = li.querySelector("b")?.textContent ?? "";
    if (estado) leidas.set(rotulo, estado);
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
  const enCurso = [...leidas.values()].includes("working") || (leidas.size === 0 && estado === "working");
  const termino = estado !== "working" || !enCurso;
  const festeja = estado === "ok" && yaSePuedeFestejar();
  escena.dataset.estado = estado === "working" && termino ? "duda" : estado === "ok" && !festeja ? "working" : estado;
  // Un enlace que no trae ningún sorteo no tiene lista donde buscarse ni nada que marcar: queda lo que pasó y por dónde seguir.
  document.body.classList.toggle("s-sin-sorteo", termino && estado === "bad" && !$("v-names")?.childElementCount && !leidas.size);
  const falta = estado === "partial" ? queFalta() : {};
  // El registro que falta grabar no es de la lista: lo cuenta el renglón del resultado.
  if (falta["s-p3"]) leidas.delete(texto("vCheckChain"));
  // Una lista que cuadra y que nadie selló no se puede dar por cerrada antes, diga lo que diga el resto.
  const nadieLaSello = !evento() && leidas.get(texto("vCheckList")) === "ok" && leidas.get(texto("vCheckSealedFirst")) !== "ok";
  for (const { id, bien, mal, de } of TRES) {
    const fila = $(id), b = fila?.querySelector("b"), leido = id === "s-p3" && estado === "bad" && tiene("final") ? "bad" : estadoDeTres(leidas, de, texto, termino);
    const porque = falta[id] ?? (id === "s-p1" && nadieLaSello && (leido === "ok" || leido === "pending") ? SIN_TESTIGO[id] : undefined);
    // Las tres marcas salen con la fiesta: una puesta antes se podría tener que sacar.
    const suyo = porque ? "pending" : leido === "ok" && estado === "ok" && !festeja ? "working" : leido;
    if (!fila || !b) continue;
    fila.dataset.estado = suyo;
    const k = porque ?? (suyo === "bad" || suyo === "pending" ? mal : bien);
    if (b.dataset.i !== k) b.dataset.i = k;
    if (b.textContent !== texto(k)) b.textContent = texto(k);
  }
  pintarGanadores(festeja);
}

function pintarGanadores(oro: boolean): void {
  const lugar = $("s-ganadores"), caja = $("v-winners");
  if (!lugar || !caja) return;
  const nombres = [...caja.querySelectorAll(".winner-name")].map((n) => n.textContent ?? "");
  // Lo que dice la tarjeta de cada quien: con varios premios, cada persona levanta el suyo.
  const renglones = [...caja.querySelectorAll(".winner-card")].slice(0, 3).map((c) => c.querySelector(".winner-prize")?.textContent ?? "");
  const esto = JSON.stringify([nombres.slice(0, 3), renglones, oro]);
  if (esto === lugar.dataset.quienes) return;
  lugar.dataset.quienes = esto;
  lugar.dataset.cuantos = String(Math.min(3, nombres.length));
  lugar.replaceChildren();
  if (!nombres.length) return;
  conFiguras(async (f) => {
    const de = await quienesSon(f);
    // Mientras tanto pudo cambiar lo comprobado: se dibuja solo si sigue siendo lo mismo.
    if (lugar.dataset.quienes !== esto) return;
    // Todo sale de los dibujos de la casa: el nombre solo elige la figura y no viaja adentro.
    lugar.innerHTML = f.ganadores(nombres, renglones.map(f.dibujoDelPremio), oro, de);
  }, () => void (lugar.dataset.cuantos = "0"));
}

/** Lo que dice un renglón de la lista, sin cuántas participaciones tiene. */
const nombreDelRenglon = (fila: Element): string => [...fila.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("").trim();
/** Quién es cada quien en la lista que se está mirando. Se arma una vez, con el primero que se dibuja: sirve para los renglones y para quien ganó. */
let quienes: { de: readonly string[] | null; son: Promise<(dice: string) => Clave | null> } | null = null;
function quienesSon(f: typeof import("./figuras")): Promise<(dice: string) => Clave | null> {
  const de = laListaCerrada();
  if (quienes?.de !== de || !quienes) quienes = { de, son: f.conLaLista(de ?? [...document.querySelectorAll("#v-names > i")].map(nombreDelRenglon)) };
  return quienes.son;
}
const suya = async (f: typeof import("./figuras"), fila: Element): Promise<string> => f.figuraChica((await quienesSon(f))(nombreDelRenglon(fila)));
/** La lista con su personaje al lado de cada nombre. Cada uno se dibuja cuando su renglón está por verse: con miles no espera nadie. */
let ojo: IntersectionObserver | null = null;
function vestirLaLista(): void {
  const lista = $("v-names"), filas = [...(lista?.querySelectorAll(":scope > i") ?? [])];
  // Sin la lista sellada a mano se lee de los renglones, y esos acaban de cambiar.
  if (!laListaCerrada()) quienes = null;
  ojo?.disconnect();
  if (!filas.length) return;
  conFiguras((f) => {
    const poner = (fila: Element): void => {
      const cara = fila.querySelector(".s-carita");
      if (cara && !cara.firstChild) void suya(f, fila).then((dibujo) => void (cara.innerHTML = dibujo));
    };
    if (typeof IntersectionObserver !== "function") return filas.forEach(poner);
    ojo?.disconnect();
    const este = (ojo = new IntersectionObserver((vistas) => {
      for (const v of vistas) {
        if (!v.isIntersecting) continue;
        este.unobserve(v.target);
        poner(v.target);
      }
    }, { root: lista, rootMargin: "300px" }));
    for (const fila of filas) este.observe(fila);
  });
}

function buscando(): void {
  const campo = $("v-buscar") as HTMLInputElement | null, cara = $("s-buscado");
  if (!campo || !cara) return;
  let vez = 0;
  const poner = (): void => {
    const esta = ++vez;
    // Lo encontrado se trae a la vista adentro de la lista, sin mover la página. Al lado de lo que se escribe va su mismo personaje.
    const hallado = document.querySelector<HTMLElement>("#v-names i.match"), lista = $("v-names");
    conFiguras(async (f) => {
      const dibujo = hallado ? await suya(f, hallado) : f.figuraDelNombre(campo.value);
      // Si mientras tanto se escribió otra letra, vale lo último.
      if (esta === vez) cara.innerHTML = dibujo;
    });
    cara.classList.toggle("vacia", !campo.value.trim());
    if (hallado && lista) lista.scrollTo({ top: hallado.offsetTop - lista.clientHeight / 2 });
  };
  campo.addEventListener("input", () => queueMicrotask(poner));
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
$("s-rehacer")?.addEventListener("click", () => location.reload());
buscando();
vestirLaLista();
pintar();
