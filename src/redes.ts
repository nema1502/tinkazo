import { cercanosParaAvisar } from "./cercanos";
import { isSecretSanta } from "./modos/amigo";
import { isTurnOrder } from "./modos/turnos";
import { getLang, onLangChange, texto } from "./idioma";
import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { anclaDe, MIN_LEAD_SECS, type Ancla, type Registro } from "./protocol/verificacion";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "./protocol/quicknet";
import { verifyRoundAsync } from "./protocol/firma";
import { MAX_WINNERS, select } from "./protocol/select";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { recargarPagina } from "./se-va";
import { laPersonaLoPidio } from "./sin-vueltas";
import { sorteoQueDiceSer } from "./sorteo-que-dice-ser";
import { hayModoOficial } from "./stellar/config";
import { detalleDeLaRed } from "./verificacion-modo";
import { conSalida } from "./carga-con-salida";
import { mandarUnMensaje } from "./ui/compartir";
import { dejarElegido } from "./ui/copiar-texto";
import { premioDeLugarEn } from "./ui/lugares-de-meta";
import { repartir } from "./suplentes";

type Oficial = Extract<Ancla, { tipo: "oficial" }>;
type Sello = NonNullable<Registro["sello"]>;
const decir = (es: string, en: string): string => getLang() === "en" ? en : es;

/** Hasta cuántos lugares entran en el título. Con más, el título dice cuántos y la lista va en la placa. */
const EN_EL_TITULO = 6;

/** Qué lugares salieron, en su orden y sin que se lea como cuántas personas ganaron. */
export function queSalio(lugares: readonly number[], total: number): string {
  if (lugares.length > EN_EL_TITULO) return decir(`Salieron ${lugares.length} lugares de ${total}`, `${lugares.length} numbers of ${total} came out`);
  const es = getLang() !== "en", todos = new Intl.ListFormat(es ? "es" : "en-GB", { type: "conjunction" }).format(lugares.map(String));
  if (lugares.length === 1) return es ? `Salió el lugar ${todos} de ${total}` : `Number ${todos} of ${total} came out`;
  return es ? `Salieron los lugares ${todos} de ${total}` : `Numbers ${todos} of ${total} came out`;
}

/** Los suplentes se dicen aparte, así nadie los cuenta entre los que ganaron. Vacío si no hay. */
const queQuedo = (suplentes: readonly number[]): string =>
  suplentes.length ? `${texto(suplentes.length === 1 ? "vSuplente" : "vSuplentes")}: ${suplentes.join(", ")}. ` : "";

/**
 * El enlace sin nombres, para mandar o publicar. Va en el renglón de abajo de la escena (`ui/video/lugar.ts`), después de Ver el video.
 * El mensaje invita y no dice qué lugar salió (`_salio`, que quien llama ya sabe): eso lo cuenta la página, después de abrirla.
 */
export function ofrecerRedes(caja: HTMLElement, { contrato, id }: Oficial, _salio?: unknown): void {
  // Nunca partir de la URL del comprobante: lleva los nombres y puede traer otros datos.
  const enlace = location.origin + "/verificar.html#publico/" + contrato.red + "/" + contrato.contractId + "/" + id;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "ghost s-boton";
  boton.dataset.sinNombres = "";
  const estado = document.createElement("p");
  estado.className = "s-demas-dice";
  estado.setAttribute("role", "status");
  const pintar = (): void => {
    boton.textContent = decir("Enlace sin nombres", "Link without names");
    estado.textContent = "";
  };
  pintar();
  onLangChange(pintar);
  caja.append(boton, estado);
  let campo: HTMLInputElement | undefined;
  boton.onclick = async () => {
    campo?.remove();
    estado.textContent = "";
    const { como, copiado } = await mandarUnMensaje(`${decir("Mirá cómo salió el sorteo, sin los nombres:", "See how the draw turned out, without the names:")} ${enlace}`);
    if (copiado) estado.textContent = decir("También quedó copiado", "It is copied too");
    else if (como === null) {
      estado.textContent = decir("Copiá este enlace", "Copy this link");
      campo = dejarElegido(enlace, boton.textContent ?? "", estado);
    }
  };
}

/**
 * Lo que se sabe de otros sorteos con la misma lista. `parecido`: hay otro con la misma cantidad de personas, que puede ser la misma lista
 * en otro orden. `sin-mirar`: no se pudo leer, y se dice.
 */
type Otros = "ninguno" | "ninguno-cerca" | "parecido" | "hay" | "ejemplo" | "sin-mirar";
/** Lo más que se los espera, en ms: con la red floja el resultado sale igual, y dice que eso no se miró. */
const TOPE_DE_LOS_OTROS_MS = 10_000;
type Leido =
  | { que: "salio"; sello: Sello; lugares: number[]; suplentes: number[]; otros: Otros }
  /**
   * La red no contestó, el sorteo está cerrado y todavía no salió, el enlace no es de los contratos de Tinkazo, ese número nunca se dio, o lo
   * que hay no se confirma. En `no` entra también un sorteo que el contrato ya no guarda.
   */
  | { que: "sin-red" | "sin-resultado" | "ajeno" | "sin-numero" | "no" };

/**
 * Los otros sellos con la misma lista, como en Comprobar: de la misma cuenta, o anteriores de otra. Sin los nombres nadie más lo puede
 * notar, y sellar varias veces para mandar solo el que conviene se vería limpio. La lista de ejemplo la sella cualquiera que prueba.
 */
async function otrosConLaLista({ contrato, id }: Oficial, sello: Sello): Promise<Otros> {
  if (HUELLAS_DE_EJEMPLO.has(sello.listHash)) return "ejemplo";
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const leer = import("./stellar/seals").then((m) => m.sealsOnChain(sello.organizer, contrato.contractId, contrato.rpcUrl, sello, false));
    const hay = await Promise.race([leer, new Promise<null>((ya) => (reloj = setTimeout(ya, TOPE_DE_LOS_OTROS_MS, null)))]);
    if (!hay) return "sin-mirar";
    if (hay.elsewhere?.length || hay.raffles.some((r) => r.id !== id && r.listHash === sello.listHash)) return "hay";
    // Las mismas dos señales que Comprobar deja a la vista sin bajar el verde.
    if (hay.raffles.some((r) => r.id !== id && r.count === sello.count) || cercanosParaAvisar(hay.cercanos ?? []).length) return "parecido";
    return hay.truncated ? "ninguno-cerca" : "ninguno";
  } catch {
    return "sin-mirar";
  } finally {
    clearTimeout(reloj);
  }
}

// No es un comprobante: solo se pueden contrastar los puestos contra la huella registrada.
async function leerLosPuestos(ancla: Oficial): Promise<Leido> {
  const { contrato, id } = ancla, no: Leido = { que: "no" };
  // Lo que se selló en un contrato después de que Tinkazo lo dejó.
  if (contrato.ultimoId !== undefined && BigInt(id) > BigInt(contrato.ultimoId)) return { que: "ajeno" };
  let registro: Registro;
  try {
    registro = await leerRegistroConRespaldo(contrato, id);
  } catch {
    return { que: "sin-red" };
  }
  const { wasm, siguiente, sello: s, resultado: r } = registro;
  if (wasm !== contrato.wasmSha256) return no;
  if (!s && siguiente !== null && BigInt(id) >= BigInt(siguiente)) return { que: "sin-numero" };
  if (!s || s.id !== id) return no;
  if (!s.drawn && !r) return { que: "sin-resultado" };
  try {
    if (!s.drawn || !r || r.raffleId !== id ||
        s.round !== r.round || s.round < 1 || roundTime(s.round) < s.sealedAt + MIN_LEAD_SECS ||
        s.count < 2 || s.numWinners < 1 || s.numWinners > Math.min(s.count, MAX_WINNERS) ||
        isSecretSanta(s.count, s.numWinners, s.meta) || isTurnOrder(s.count, s.numWinners, s.meta) || r.winners.length !== s.numWinners || !await verifyRoundAsync(s.round, r.signature)) return no;
    const semilla = randomnessOf(r.signature);
    if (bytesToHex(semilla) !== r.randomness) return no;
    const indices = select(semilla, hexToBytes(s.listHash), s.count, s.numWinners);
    if (indices.some((n, i) => n !== r.winners[i])) return no;
    const { ganan, suplentes } = repartir(s.meta, indices.map(i => i + 1));
    return { que: "salio", sello: s, lugares: ganan, suplentes, otros: await otrosConLaLista(ancla, s) };
  } catch {
    return no;
  }
}

/** El título y la línea de cuando no hay nada que mostrar. */
const SIN_NADA: Record<Exclude<Leido["que"], "salio">, () => [string, string]> = {
  "sin-red": () => [decir("No pudimos mirar el sorteo", "We couldn't check the draw"), decir("Fijate si tenés internet.", "Check your internet connection.")],
  "sin-resultado": () => [decir("Este sorteo todavía no salió", "This draw has no result yet"), decir("Cuando salga, lo ves acá.", "You'll see it here when it does.")],
  ajeno: () => [decir("Este enlace no es de un sorteo de Tinkazo", "This link is not from a Tinkazo draw"), decir("Pedile el enlace del sorteo a quien organizó.", "Ask the organizer for the draw's link.")],
  "sin-numero": () => [decir("No encontramos un sorteo con este número", "We couldn't find a draw with this number"), decir("Pedile el enlace del sorteo a quien organizó.", "Ask the organizer for the draw's link.")],
  no: () => [decir("No se pudo confirmar el resultado", "Could not confirm the result"), decir("Pedí el comprobante completo.", "Ask for the full receipt.")],
};

/** Qué son esos números y cómo se sigue, en una línea. Con otro sorteo de la misma lista, eso es lo que hay que saber. */
function laLinea({ sello, lugares, otros }: Extract<Leido, { que: "salio" }>): string {
  if (otros === "hay") return decir("Con esta lista hay otro sorteo. Preguntá cuál vale a quien organizó.", "This list is in another draw. Ask the organizer which one counts.");
  if (sorteoQueDiceSer(sello.meta) !== null) return decir("No es el primer sorteo de este grupo. Preguntá cuál vale a quien organizó.", "It is not the first draw for this group. Ask the organizer which one counts.");
  if (otros === "sin-mirar") return decir("No pudimos mirar si hay otro sorteo con esta lista.", "We couldn't check if this list is in another draw.");
  return lugares.length === 1
    ? decir("Es el número en la lista. Preguntá el nombre a quien organizó.", "It's the number on the list. Ask the organizer for the name.")
    : decir("Son los números en la lista. Preguntá los nombres a quien organizó.", "They are the numbers on the list. Ask the organizer for the names.");
}

const LOS_OTROS: Record<Otros, () => string> = {
  ninguno: () => decir("Ninguno con esta misma huella", "None with this same fingerprint"),
  "ninguno-cerca": () => decir("Ninguno entre los últimos", "None among the latest"),
  parecido: () => decir("Hay otro con la misma cantidad de personas", "There is another with the same number of people"),
  hay: () => decir("Hay otro", "There is another"),
  ejemplo: () => decir("Es la lista de ejemplo", "It is the example list"),
  "sin-mirar": () => decir("No se pudo mirar", "Could not check"),
};

function nodo<K extends keyof HTMLElementTagNameMap>(que: K, clase = "", dice = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(que);
  if (clase) e.className = clase;
  if (dice) e.textContent = dice;
  return e;
}

/**
 * La página de ese enlace, con la cara de Comprobar: la misma escena y la misma tarjeta. No lleva el verde de comprobado, porque sin la lista no
 * se sabe de quién es cada lugar, ni el texto del premio, que puede nombrar a alguien: solo su dibujo. Mientras se consulta queda el cartel de
 * Comprobar, que ya dice que se está revisando.
 */
export async function abrirRedes(fragmento: string): Promise<void> {
  const [, net, contract, id, ...resto] = fragmento.split("/");
  const ancla = anclaDe({ net, contract, id });
  const principal = document.querySelector("main")!, fiesta = principal.querySelector(".s-fiesta"), cara = principal.querySelector(".s-cara");
  const leido: Leido = ancla.tipo === "oficial" && !resto.length ? await leerLosPuestos(ancla) : { que: "ajeno" };
  const salio = leido.que === "salio" ? leido : null;
  // Con otro sorteo de la misma lista, o sin poder mirarlo, se dice qué salió, sin fiesta: puede no ser el que vale.
  const sinMirar = salio?.otros === "sin-mirar", limpio = salio !== null && !sinMirar && salio.otros !== "hay" && sorteoQueDiceSer(salio.sello.meta) === null;
  // Lo que se puede volver a mirar: ahí seguir es mirar de nuevo, y no armar otro sorteo.
  const otraVez = leido.que === "sin-red" || leido.que === "sin-resultado" || sinMirar;
  const conCara = fiesta !== null, escena = nodo("div", "s-esc s-cb s-redes"), dentro = nodo("div", "s-dentro");
  const cartel = nodo("section", "verdict"), rotulo = nodo("p", "kicker marca-prueba"), titulo = nodo("h1"), aviso = nodo("p", "lead");
  const quien = nodo("div", "s-quien"), lado = nodo("div", "s-lado"), acciones = nodo("div", "s-acciones"), tecla = nodo(otraVez ? "button" : "a", conCara ? "s-tecla" : "primary cta");
  escena.dataset.estado = limpio ? "ok" : "partial";
  cartel.setAttribute("role", "status");
  if (tecla instanceof HTMLAnchorElement) tecla.href = "/";
  else {
    tecla.type = "button";
    tecla.addEventListener("click", () => {
      laPersonaLoPidio();
      recargarPagina();
    });
  }
  acciones.append(tecla);
  lado.append(acciones);
  cartel.append(...(hayModoOficial && ancla.tipo === "oficial" && ancla.contrato.red === "testnet" ? [rotulo] : []), titulo, aviso);
  dentro.append(cartel, quien, lado);
  escena.append(...(fiesta ? [fiesta] : []), dentro);
  const placa = nodo("div", "s-placa"), detalle = nodo("details", "s-panel s-tecnico-redes"), resumen = nodo("summary"), datos = nodo("dl", "s-datos");
  const pintar = (): void => {
    rotulo.textContent = texto("netTest");
    tecla.textContent = otraVez ? decir("Probar de nuevo", "Try again") : decir("Sortear con Tinkazo", "Draw with Tinkazo");
    if (leido.que !== "salio") {
      [titulo.textContent, aviso.textContent] = SIN_NADA[leido.que]();
      return;
    }
    const { sello, lugares, suplentes, otros } = leido;
    // Los números no se parten en dos renglones, si entran en uno.
    titulo.textContent = queSalio(lugares, sello.count).replace(/\d.*\d/, (n) => (n.length > 14 ? n : n.replaceAll(" ", "\u00a0")));
    aviso.textContent = queQuedo(suplentes) + laLinea(leido);
    placa.textContent = lugares.join(", ");
    resumen.textContent = decir("Todo lo que se comprobó", "Everything that was checked");
    datos.replaceChildren(...([
      [decir("Sorteo", "Draw"), detalleDeLaRed({ id: sello.id, net }, hayModoOficial, texto)],
      [decir("Ronda", "Round"), String(sello.round)],
      [decir("Huella de la lista", "List fingerprint"), sello.listHash],
      [decir("Contrato", "Contract"), contract ?? ""],
      [decir("Otros sorteos con esta lista", "Other draws with this list"), LOS_OTROS[otros]()],
    ] as const).flatMap(([que, cual]) => [nodo("dt", "", que), nodo("dd", "entity", cual)]));
  };
  pintar();
  onLangChange(pintar);
  principal.replaceChildren(escena);
  if (cara && !limpio) quien.append(cara);
  if (!salio) return;
  const alguien = nodo("div", "s-ganadores");
  alguien.setAttribute("aria-hidden", "true");
  alguien.dataset.cuantos = "1";
  if (conCara && limpio) quien.append(alguien);
  if (salio.lugares.length > EN_EL_TITULO) quien.append(placa);
  detalle.append(resumen, datos);
  const abajo = nodo("div", "s-seccion s-tecnicos");
  abajo.append(detalle);
  principal.append(abajo);
  // Siempre la misma persona, sea cual sea el lugar: a uno que no tiene nombre no se le inventa una cara.
  if (import.meta.env.VITE_SITIO_NUEVO === "1" && conCara && limpio) void conSalida(import("./sitio/figuras"), (f) => f.ponerConSuRegalo(alguien, "Tinkazo", () => alguien.isConnected, f.dibujoDelPremio(premioDeLugarEn(salio.sello.meta, 1) || salio.sello.meta), true), () => void alguien.remove());
}
