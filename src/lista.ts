import "./pagina";
import "./version-nueva";
import { ofrecerOtroNavegador } from "./enlace-en-otro-navegador";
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
import { leerListaCorta, losSinNombre } from "./ui/lugares-de-meta";
import { recargarSolo } from "./sin-vueltas";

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

/** `termino`: la persona ya no está escribiendo. Recién ahí la vista va hasta su renglón, esté donde esté. */
function buscarAhora(termino = false): void {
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
  llevarA(document.querySelector(`#l-lista li[data-p="${puestos[0]}"]`), termino);
}

/**
 * Lleva la vista hasta el renglón hallado. Mientras la persona escribe no se van de la pantalla el campo ni su muñeco, que va encima: con
 * una lista larga la página bajaba de golpe con la primera letra. Al terminar llega hasta el renglón, para ver cómo está escrito su nombre.
 */
function llevarA(renglon: Element | null, termino: boolean): void {
  if (!renglon) return;
  const r = renglon.getBoundingClientRect(), suyo = (document.querySelector(".lst-yo") ?? $("l-buscar")).getBoundingClientRect();
  const centrado = r.top - (innerHeight - r.height) / 2;
  scrollBy({ top: termino ? centrado : Math.min(centrado, suyo.top - 8), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/**
 * En Android, el botón de atrás cierra el teclado y el campo no se entera: sigue activo y no avisa nada. Lo que se ve de la página crece de
 * golpe, más de lo que crece cuando se esconde la barra del navegador. Con dos dedos también crece, y por eso cuenta el acercamiento.
 */
function alCerrarElTeclado(f: () => void): void {
  const v = window.visualViewport;
  if (!v) return;
  const alto = (): number => v.height * v.scale;
  let menos = alto();
  v.addEventListener("resize", () => {
    const hay = alto(), cerro = hay > menos + 120;
    menos = cerro ? hay : Math.min(menos, hay);
    if (cerro) f();
  });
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
  const lugares = leerListaCorta(premio), faltan = losSinNombre(premio), en = getLang() === "en";
  if (!lugares) return premio;
  const cuantos = new Map<string, number>();
  for (const l of lugares) cuantos.set(l.premio, (cuantos.get(l.premio) ?? 0) + 1);
  const dice = [...cuantos].map(([p, n]) => (n > 1 ? `${p} x${n}` : p));
  if (faltan) dice.push(en ? `${faltan} without a name` : `${faltan} sin nombre`);
  return `${lugares.length + faltan} ${en ? "prizes" : "premios"}: ${dice.join(", ")}`;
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
    const campo = $<HTMLInputElement>("l-buscar");
    // Quien ya recorrió la lista por su cuenta después de escribir se queda donde está. Buscar, en el teclado, siempre lleva.
    let recorrio = false;
    for (const e of ["touchmove", "wheel"]) document.addEventListener(e, () => (recorrio = true), { passive: true });
    campo.addEventListener("input", () => {
      recorrio = false;
      buscarAhora();
    });
    // Terminó: cerró el teclado, salió del campo o tocó Buscar en el teclado, que también lo cierra.
    campo.addEventListener("change", () => recorrio || buscarAhora(true));
    const termino = (): void => {
      recorrio = false;
      buscarAhora(true);
      campo.blur();
    };
    campo.addEventListener("keydown", (e) => void (e.key === "Enter" && !e.isComposing && termino()));
    alCerrarElTeclado(() => document.activeElement === campo && campo.value.trim() && !recorrio && termino());
    const avisar = document.getElementById("l-avisar");
    const aMano = document.getElementById("l-avisar-a-mano");
    if (avisar instanceof HTMLButtonElement && aMano) enlazarAvisar(avisar, () => $<HTMLInputElement>("l-buscar").value, aMano);
    onLangChange(pintar);
  } catch {
    document.querySelector("main .hero")?.remove();
    const error = $("l-error");
    ofrecerOtroNavegador(error);
    error.style.display = "block";
  }
}

// También si la primera lectura falla o sigue pendiente cuando llega otro enlace.
window.addEventListener("hashchange", recargarSolo);
void main();
