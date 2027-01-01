/**
 * La cara de la página del evento. No comprueba nada: toma cada tarjeta que escribe `src/evento.ts` y le pone adelante a quien ganó
 * con su premio, o el premio solo en el escenario si esa persona todavía no vio su show. Lo que se comprobó de cada una queda adentro, plegado, y en un toque se abre su comprobante.
 */
import { conSalida } from "../carga-con-salida";
import { texto } from "../idioma";
import { listaDelSorteo } from "../lista-cerrada";
import { icono } from "./iconos";
import "./movimiento";
import { anunciarVeredicto, decirEstado } from "./lector";
import { ofrecerPegarOtro } from "./pegar-otro";
import { sinFlecha } from "./textos";

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const ESTADOS = ["bad", "sin-red", "pending", "working", "ok"] as const;

/** La lista, el número y el resultado se rehacen siempre. La cuarta es la de la cadena, y falta en un sorteo sin sellar. */
const CON_TESTIGO = 4;

/**
 * Lo que dice la peor de sus comprobaciones. Una tarjeta sin ninguna escrita todavía se está mirando. Para estar bien hace falta además
 * que la cadena lo atestigüe y que no lleve ningún aviso: un sorteo sin sellar o repetido en el enlace nunca va en oro.
 */
export function estadoDeLaTarjeta(clases: readonly string[], conAviso: boolean): "ok" | "bad" | "pending" | "working" {
  const peor = ESTADOS.find((e) => clases.some((c) => c.split(/\s+/).includes(e)));
  if (peor === undefined) return "working";
  return peor === "sin-red" || (peor === "ok" && (conAviso || clases.length < CON_TESTIGO)) ? "pending" : peor;
}

/** Los detalles que la persona abrió o cerró, por su lugar en la lista: `src/evento.ts` rehace todas las tarjetas cada vez que termina una. */
const elegidos = new Map<number, boolean>();

function vestir(tarjeta: HTMLElement, lugar: number): void {
  if (tarjeta.dataset.estado) return;
  const cuerpo = tarjeta.querySelector<HTMLElement>(".body"), cabeza = tarjeta.querySelector<HTMLElement>(".head"), gana = tarjeta.querySelector<HTMLElement>(".ev-gana");
  if (!cuerpo || !cabeza) return;
  const lista = cuerpo.querySelector(":scope > .checks"), avisos = [...cuerpo.querySelectorAll(":scope > .note[style]")];
  // El mismo sorteo dos veces en el enlace pone el veredicto en rojo: su tarjeta lo dice igual, así se encuentra cuál es.
  const repetido = avisos.some((a) => a.textContent?.includes(texto("evRepetido")));
  const estado = repetido ? "bad" : estadoDeLaTarjeta([...(lista?.children ?? [])].map((li) => li.className), avisos.length > 0 || cuerpo.querySelector(":scope > .sin-sello") !== null);
  tarjeta.dataset.estado = estado;
  // Se dibujan tres. Con un premio por persona los renglones van del último lugar al primero: los que se ven son los tres primeros lugares.
  // Quien ganó más de uno se dibuja una vez, con el de su lugar más alto, que es su último renglón.
  const todos = [...(gana?.querySelectorAll("b bdi") ?? [])].filter((b) => b.textContent), suUltimo = new Map(todos.map((b) => [b.textContent, b]));
  const seVen = gana?.querySelector(".ev-cada-uno") ? todos.filter((b) => suUltimo.get(b.textContent) === b).slice(-3) : todos.slice(0, 3);
  const nombres = seVen.map((b) => b.textContent ?? "");
  const figuras = document.createElement("div");
  figuras.className = "s-ganadores";
  figuras.setAttribute("aria-hidden", "true");
  // Mientras se mira no hay a quién dibujar: se le guarda el lugar.
  const esperan = JSON.parse(tarjeta.dataset.porVer ?? "[]") as string[];
  figuras.dataset.cuantos = String(Math.min(3, nombres.length || esperan.length || Number(gana?.dataset.van ?? 0)));
  // Los dibujos bajan recién con una tarjeta a la vista. Todo sale de la casa: el nombre y el premio solo eligen cuáles.
  // Con un premio por persona, cada una lleva el que dice su renglón.
  const premio = cabeza.querySelector("h2")?.textContent ?? "";
  const premios = seVen.map((b) => { const suya = b.closest("li"); return suya ? (suya.querySelector(".ev-premio")?.textContent ?? "") : premio; });
  decirEstado(cabeza.querySelector("h2"), estado);
  for (const fila of lista?.children ?? []) {
    const clase = ESTADOS.find((e) => fila.classList.contains(e));
    decirEstado(fila, clase === "sin-red" ? "pending" : clase ?? "working");
  }
  const deLaLista = listaDelSorteo(lugar) ?? nombres;
  if (nombres.length) void conSalida(import("./figuras"), async (f) => {
    const de = await f.conLaLista(deLaLista);
    await f.ponerGanadores(figuras, nombres, premios.map(f.dibujoDelPremio), estado === "ok", de, () => figuras.isConnected);
  }, () => void (figuras.dataset.cuantos = "0"));
  else if (esperan.length) void conSalida(import("./figuras"), (f) => f.ponerLosQueEsperan(figuras, esperan.map(f.dibujoDelPremio)), () => void (figuras.dataset.cuantos = "0"));
  const marca = document.createElement("span");
  marca.className = "s-estado";
  marca.setAttribute("aria-hidden", "true");
  marca.innerHTML = icono(estado === "ok" ? "escudo" : estado === "bad" ? "mal" : estado === "pending" ? "menos" : "otra");
  tarjeta.prepend(figuras, marca);
  if (gana) cabeza.after(gana);
  // El premio es de quien ganó: los suplentes van después, y no en el medio.
  const suplentes = gana?.querySelector(".ev-suplentes");
  if (gana && suplentes) gana.after(suplentes);
  // Ver el comprobante queda a la vista, o Ver el show en el que todavía no se vio. Lo demás se abre si alguien quiere.
  const verificar = cuerpo.querySelector<HTMLElement>(":scope > .row:last-child");
  for (const enlace of cuerpo.querySelectorAll(":scope > .row > a")) {
    enlace.classList.add("s-boton");
    enlace.textContent = sinFlecha(enlace.textContent ?? "");
  }
  const detalle = document.createElement("details"), titulo = document.createElement("summary");
  detalle.className = "s-mas";
  titulo.textContent = texto("vChecks");
  detalle.append(titulo, cuerpo);
  tarjeta.append(detalle);
  if (verificar) detalle.before(verificar);
  // Con algo que no cuadra o con un aviso, el detalle ya viene abierto: es lo que hay que leer.
  if (estado === "bad" || avisos.length) detalle.open = true;
  // Y si la persona ya eligió, queda como lo dejó. El toque llega antes de que cambie: lo elegido es lo contrario de cómo está.
  detalle.open = elegidos.get(lugar) ?? detalle.open;
  titulo.addEventListener("click", () => elegidos.set(lugar, !detalle.open));
}

/** Los muñecos, sin que nadie los espere. */
const traerlos = (): void => void conSalida(import("./figuras"), (f) => f.yaSeVio(), () => undefined);
/** Lo que se espera el veredicto con todos los sorteos ya mirados, en ms: si la red no contesta por otros sellos, la gente aparece igual. */
const TOPE_DEL_VEREDICTO_MS = 5000;
let tope = 0;

function pintar(): void {
  const tarjetas = [...document.querySelectorAll<HTMLElement>("#ev-lista > .ev-sorteo")];
  tarjetas.forEach(vestir);
  const escena = $("s-escena"), caja = $("ev-veredicto"), dicho = ["ok", "partial", "bad"].find((e) => caja?.classList.contains(e));
  if (escena && caja) escena.dataset.estado = dicho ?? "working";
  // El evento sin sorteos conserva «working», pero ya ofrece volver a mirar en la barra.
  if (dicho || document.querySelector(".ev-acciones #ev-mirar")) anunciarVeredicto();
  // Un enlace que no trae ningún sorteo: se puede pegar otro ahí nomás. Si el que no puede es el navegador, pegarlo de nuevo da lo mismo.
  ofrecerPegarOtro(dicho === "partial" && !tarjetas.length && !caja?.hasAttribute("data-otro-navegador"));
  // Una sola tecla. Lo primero es el show que falta ver, después volver a intentar lo que no se comprobó, y al final Mandar, que sigue ahí.
  const mandar = $("ev-compartir"), otraVez = $("ev-otra-vez"), hayShow = $("ev-seguir")?.hidden === false, falta = hayShow || otraVez?.hidden === false;
  otraVez?.classList.toggle("s-tecla", !hayShow);
  otraVez?.classList.toggle("s-boton", hayShow);
  for (const c of ["primary", "s-tecla"]) mandar?.classList.toggle(c, !falta);
  mandar?.classList.toggle("s-boton", falta);
  // Los muñecos bajan recién con el veredicto dicho: lo que se comprueba no espera a nadie.
  // Con un show en marcha tampoco: el aparato es del show.
  if (document.body.dataset.evShow !== undefined) return void barra();
  if (dicho && tarjetas.length) traerlos();
  else if (tarjetas.length && tarjetas.every((x) => x.dataset.estado !== "working")) tope ||= window.setTimeout(traerlos, TOPE_DEL_VEREDICTO_MS);
  barra();
}
/** Si algo no cuadra la página pide no compartirlo: entonces tampoco ofrece mandarlo. */
const barra = (): void => void document.querySelector(".s-barra")?.classList.toggle("s-sin-mandar", $("s-escena")?.dataset.estado === "bad");

const mirar = (id: string, que: MutationObserverInit): void => {
  const el = $(id);
  if (el) new MutationObserver(pintar).observe(el, que);
};
mirar("ev-lista", { childList: true });
mirar("ev-veredicto", { attributes: true, attributeFilter: ["class"] });
pintar();
