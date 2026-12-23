/**
 * La cara de la página de comprobar. No comprueba nada: mira lo que `src/verify.ts` va escribiendo (el veredicto, cada comprobación y
 * quién ganó) y lo dibuja. Una marca sale recién cuando la comprobación de verdad terminó, y con un problema no hay fiesta.
 */
import { texto } from "../idioma";
import "./movimiento";

type Estado = "ok" | "bad" | "pending" | "working";
const $ = (id: string): HTMLElement | null => document.getElementById(id);

/** Los dibujos bajan recién cuando hay a quién dibujar. Si no bajan, la página dice todo igual, sin las figuras. */
let bajando: Promise<typeof import("./figuras") | null> | undefined;
const conFiguras = (dibujar: (f: typeof import("./figuras")) => void): void => {
  bajando ??= import("./figuras").catch(() => null);
  void bajando.then((f) => f && dibujar(f));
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
  escena.dataset.estado = estado === "working" && termino ? "duda" : estado;
  escena.classList.toggle("s-de-prueba", $("v-net")?.classList.contains("marca-prueba") ?? false);
  // Un enlace que no trae ningún sorteo no tiene lista donde buscarse ni nada que marcar: queda lo que pasó y por dónde seguir.
  document.body.classList.toggle("s-sin-sorteo", termino && estado === "bad" && !$("v-names")?.childElementCount && !leidas.size);
  for (const { id, bien, mal, de } of TRES) {
    const fila = $(id), b = fila?.querySelector("b"), suyo = estadoDeTres(leidas, de, texto, termino);
    if (!fila || !b) continue;
    fila.dataset.estado = suyo;
    const k = suyo === "bad" || suyo === "pending" ? mal : bien;
    if (b.dataset.i !== k) b.dataset.i = k;
    if (b.textContent !== texto(k)) b.textContent = texto(k);
  }
  pintarGanadores(estado === "ok");
}

function pintarGanadores(oro: boolean): void {
  const lugar = $("s-ganadores"), caja = $("v-winners");
  if (!lugar || !caja) return;
  const nombres = [...caja.querySelectorAll(".winner-name")].map((n) => n.textContent ?? ""), renglon = caja.querySelector(".winner-prize")?.textContent ?? "";
  const esto = JSON.stringify([nombres.slice(0, 3), renglon, oro]);
  if (esto === lugar.dataset.quienes) return;
  lugar.dataset.quienes = esto;
  lugar.dataset.cuantos = String(Math.min(3, nombres.length));
  lugar.replaceChildren();
  if (!nombres.length) return;
  conFiguras((f) => {
    // Mientras bajaban pudo cambiar lo comprobado: se dibuja solo si sigue siendo lo mismo.
    if (lugar.dataset.quienes !== esto) return;
    // Todo sale de los dibujos de la casa: el nombre solo elige la figura y no viaja adentro.
    lugar.innerHTML = f.ganadores(nombres, f.dibujoDelPremio(renglon), oro);
  });
}

/** La lista con su personaje al lado de cada nombre. Con mucha gente, solo los primeros: los demás van con su nombre. */
const CON_FIGURA = 200;
function vestirLaLista(): void {
  const filas = [...document.querySelectorAll("#v-names > i")].slice(0, CON_FIGURA);
  if (filas.length) conFiguras((f) => filas.forEach((fila) => {
    const vieja = fila.querySelector("img");
    if (!vieja) return;
    const cara = document.createElement("span");
    cara.className = "s-carita";
    cara.innerHTML = f.figuraChica([...fila.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join(""));
    vieja.replaceWith(cara);
  }));
}

function buscando(): void {
  const campo = $("v-buscar") as HTMLInputElement | null, cara = $("s-buscado");
  if (!campo || !cara) return;
  const poner = (): void => {
    conFiguras((f) => void (cara.innerHTML = f.figuraChica(campo.value)));
    cara.classList.toggle("vacia", !campo.value.trim());
    // Lo encontrado se trae a la vista adentro de la lista, sin mover la página.
    const hallado = document.querySelector<HTMLElement>("#v-names i.match"), lista = $("v-names");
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
mirar("v-net", pintar, { attributes: true, attributeFilter: ["class"] });
mirar("v-names", () => {
  vestirLaLista();
  pintar();
}, { childList: true });
// Ver el detalle abre lo plegado antes de bajar hasta ahí.
$("btn-comprobar")?.addEventListener("click", () => $("s-tecnico")?.setAttribute("open", ""), { capture: true });
$("s-rehacer")?.addEventListener("click", () => location.reload());
buscando();
vestirLaLista();
pintar();
