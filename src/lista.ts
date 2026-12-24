import "./pagina";
import "./version-nueva";
import { $, esc } from "./dom";
import { getLang, onLangChange, texto as t } from "./idioma";
import { GRUPOS, grupoDe } from "./games/grupos";
import { canonicalList, listHash } from "./protocol/canonical";
import { bytesToHex } from "./protocol/quicknet";
import { decodePreview } from "./protocol/proof";
import { buscar, repetidos, vecesExacto } from "./buscar";
import { contar, seCuentaPorPersona } from "./participaciones";
import { modesFlagOn, requestedMode } from "./modos/bandera";
import { esLineaDePersona } from "./campana/forma-persona";
import { enlazarAvisar, mostrarAvisar } from "./lista-avisar";
import { leerListaCorta } from "./ui/lugares-de-meta";

/**
 * La lista para revisar antes de sellar, en el celular de cada participante.
 *
 * Llega desde el QR que el proyector muestra con "Mostrar la lista en grande".
 * La lista viaja en el fragmento del enlace, así que no pasa por ningún
 * servidor. Cada uno se busca: si falta o está dos veces, lo dice antes del
 * sello, que es cuando todavía se puede arreglar.
 */
let names: string[] = [];

/**
 * La cabina de cada uno en el teleférico: su grupo automático y el color de su
 * línea (sección 7.7 del plan de juegos). Sale del orden de la lista, así que
 * no cambia el sello.
 */
/** Los nombres de las diez líneas. Las claves van entre comillas para que el build las lleve a esta página. */
const LINEAS = ["teleLinea0", "teleLinea1", "teleLinea2", "teleLinea3", "teleLinea4", "teleLinea5", "teleLinea6", "teleLinea7", "teleLinea8", "teleLinea9"];

function cabinaDe(i: number): string {
  const g = grupoDe(i, names.length);
  return t("listaCabina").replace("{g}", GRUPOS[g]?.nombre ?? "").replace("{l}", t(LINEAS[g] ?? "teleLinea0"));
}

/**
 * Una línea de persona no nombra a nadie y nunca se muestra tal cual: se ve su lugar en la lista («Lugar 3»). Es la regla
 * de `filaVisible` (`ui/ganadores-de-la-verificacion.ts`), copiada acá para que esta página no cargue el resto de ese archivo.
 */
function filaDeLaLista(fila: string, i: number): string {
  return esLineaDePersona(fila) ? t("vLugar").replace("{n}", String(i + 1)) : fila;
}

/**
 * Con alguna línea de persona no hay nombres que buscar: el buscador no se muestra. Con una lista sin líneas la página no
 * toca nada y queda como siempre. Va con `display` además de `hidden` porque la hoja de estilos le da `display: block` a
 * la etiqueta (`.portada-sec > .kicker`).
 */
function sinBuscador(): void {
  for (const el of document.querySelectorAll<HTMLElement>('#l-buscar, #l-buscar-out, label[for="l-buscar"]')) {
    el.hidden = true;
    el.style.display = "none";
  }
}

function pintar(): void {
  const conCabina = new URLSearchParams(location.search).get("juego") === "teleferico";
  const rep = repetidos(names);
  const hash = bytesToHex(listHash(names));
  // Esta página no conoce la bandera de quien organiza: la regla de todos (`seCuentaPorPersona`) con el modo que
  // trae la dirección (la sala agrega `?modo=varias` cuando la lista es un reparto) o la bandera de construcción.
  // Sin ninguno, las dos cuentas solo si la lista entera es un reparto; cualquier otra, una persona por línea.
  const reparto = seCuentaPorPersona(names, requestedMode() === "varias" || modesFlagOn());
  const { personas, participaciones } = contar(names, reparto);
  $("l-count").textContent =
    personas === participaciones
      ? t("salaN").replace("{n}", String(participaciones))
      : t("salaPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));
  $("l-huella").textContent = hash.slice(0, 12) + "…";
  $("l-lista").innerHTML = names
    .map((n, i) => `<li data-p="${i + 1}"${rep.has(i) ? ' class="rep"' : ""}>${esc(filaDeLaLista(n, i))}${rep.has(i) ? ` <em>${esc(t("salaRep"))}</em>` : ""}${conCabina ? `<small class="cabina" style="display:block;opacity:.75">${esc(cabinaDe(i))}</small>` : ""}</li>`)
    .join("");
  buscarAhora();
}

function buscarAhora(): void {
  const q = $<HTMLInputElement>("l-buscar").value;
  const out = $("l-buscar-out");
  const puestos = buscar(names, q);
  // Quien no aparece le avisa a quien organiza en un toque, mientras la lista todavía se puede arreglar. Si la página
  // no trae el botón, el buscador sigue igual.
  const avisar = document.getElementById("l-avisar");
  if (avisar instanceof HTMLButtonElement) mostrarAvisar(avisar, { buscado: q, encontrados: puestos.length, sellada: listaSellada() });
  document.querySelectorAll("#l-lista li.match").forEach((li) => li.classList.remove("match"));
  if (!q.trim()) {
    out.textContent = "";
    return;
  }
  for (const p of puestos) document.querySelector(`#l-lista li[data-p="${p}"]`)?.classList.add("match");
  if (puestos.length === 0) {
    out.textContent = t("buscateNada");
    return;
  }
  let texto =
    puestos.length === 1
      ? t("buscateUno").replace("{p}", String(puestos[0])).replace("{n}", String(names.length))
      : t("buscateVarios").replace("{k}", String(puestos.length)).replace("{p}", puestos.slice(0, 12).join(", "));
  const exacto = vecesExacto(names, q);
  if (exacto > 1) texto += t("buscateDos").replace("{k}", String(exacto));
  out.textContent = texto;
  document.querySelector(`#l-lista li[data-p="${puestos[0]}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/** La lista llegó ya sellada, o cerrada sin sello (`?sellada=1` o `?sellada=sin`): ya no se puede arreglar. */
const listaSellada = (): boolean => ["1", "sin"].includes(new URLSearchParams(location.search).get("sellada") ?? "");

/**
 * Desde la lista ya sellada (`?sellada=1`, lo agrega "Mostrar la lista en
 * grande" durante la espera): es la misma lista, pero "antes de sellar" ya no es
 * cierto. Cada uno se busca igual; lo que cambia es que ya no se puede arreglar.
 */
function sellada(): void {
  const v = new URLSearchParams(location.search).get("sellada");
  if (v !== "1" && v !== "sin") return;
  // "sin": la lista se cerró sin sello (la red no dejó sellar). No dice "sellada" ni "ya no cambia", y
  // avisa que ese sorteo no se puede comprobar (`ui/sin-sello-textos.ts`, `ui/sala.ts`).
  const sin = v === "sin";
  for (const [sel, clave] of [
    [".hero .sticker", sin ? "salaTCerrada" : "salaTSellada"],
    [".hero .lead", sin ? "listaNotaCerrada" : "listaNotaSellada"],
  ] as const) {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    el.dataset.i = clave;
    el.textContent = t(clave);
  }
}

/**
 * Con muchos premios llega la lista corta (docs/premios.md). Se lee como se escribió: cuántos son, cada uno con cuántos hay, y los
 * lugares que quedaron sin nombre. Cualquier otro texto va tal cual.
 */
function losPremios(premio: string): string {
  const lugares = leerListaCorta(premio), total = parseInt(premio, 10), en = getLang() === "en";
  if (!lugares) return premio;
  const cuantos = new Map<string, number>();
  for (const l of lugares) cuantos.set(l.premio, (cuantos.get(l.premio) ?? 0) + 1);
  const dice = [...cuantos].map(([p, n]) => (n > 1 ? `${p} x${n}` : p)), faltan = total - lugares.length;
  if (faltan) dice.push(en ? `${faltan} without a name` : `${faltan} sin nombre`);
  return `${total} ${en ? "prizes" : "premios"}: ${dice.join(", ")}`;
}

async function main(): Promise<void> {
  sellada();
  try {
    const p = await decodePreview(location.hash);
    names = canonicalList(p.names.join("\n"));
    if (p.prize) {
      const premio = p.prize, decir = (): void => void ($("l-premio").textContent = losPremios(premio));
      decir();
      onLangChange(decir);
      $("l-premio-row").style.display = "block";
    }
    $("l-ok").style.display = "block";
    if (names.some((n) => esLineaDePersona(n))) sinBuscador();
    pintar();
    $<HTMLInputElement>("l-buscar").addEventListener("input", buscarAhora);
    const avisar = document.getElementById("l-avisar");
    const aMano = document.getElementById("l-avisar-a-mano");
    if (avisar instanceof HTMLButtonElement && aMano) enlazarAvisar(avisar, () => $<HTMLInputElement>("l-buscar").value, aMano);
    onLangChange(pintar);
  } catch {
    $("l-error").style.display = "block";
  }
}

void main();
