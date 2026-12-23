/**
 * La cara nueva del panel de una campaña y de su pantalla grande: la gente que se anota, dibujada a color, el premio en alto y quienes
 * ganaron. Baja solo con el mundo prendido (`campana-arranque.ts`) y no cambia nada de lo que el panel dice o hace: agrega dibujos,
 * escondidos para el lector de pantalla, y su hoja de estilos.
 */
import "../sitio/piezas.css";
import "../campana/campana-vestida.css";
import { type CaraDelPanel, type DeLaLista, type LoDelPanel, caraDelPanel, ponerCaraDelPanel } from "../campana/cara-del-panel";
import type { Campana } from "../campana/modelo";
import { getLang } from "../i18n";
import { clave } from "../personajes/clave";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { ganan, papelitos } from "../sitio/piezas";
import { ponerPersona } from "./mundo/retratos";

/** Cuánta gente se dibuja junta, como mucho. En la lista está cada persona, con su dibujo al lado de su nombre. */
const JUNTA = 60;

/** Sin nombre, el dibujo sale del número: es alguien distinto de los demás, y no dice quién. */
const deQuien = (p: DeLaLista): string => p.nombre ?? `Persona ${p.n}`;
function dibujo(clase: string): HTMLElement {
  const e = document.createElement("span");
  e.className = clase;
  e.setAttribute("aria-hidden", "true");
  return e;
}
/** Alguien, con la cara de su muñeco. */
function persona(clase: string, de: string): HTMLElement {
  const e = dibujo(clase);
  ponerPersona(e, clave(de) ?? clave("Persona"), { lado: 92 });
  return e;
}

interface Dibujada {
  readonly n: number;
  readonly de: string;
}

/**
 * La gente junta, de la más nueva a la más vieja: la caja muestra una o dos filas, y así quien llega siempre se ve. Entra de un salto,
 * y quien ya estaba es el mismo dibujo, sin moverlo de su orden ni volver a animarlo.
 */
function juntar(caja: HTMLElement, quienes: readonly Dibujada[]): void {
  const antes = new Map(([...caja.children] as HTMLElement[]).map((e) => [e.dataset.n ?? "", e])), van = quienes.slice(0, JUNTA);
  const quedan = new Set(van.map((q) => String(q.n)));
  for (const [n, e] of antes) if (!quedan.has(n)) e.remove();
  let lugar = caja.firstElementChild, llegando = antes.size > 0;
  for (const { n, de } of van) {
    const estaba = antes.get(String(n));
    if (estaba) llegando = false;
    if (estaba?.dataset.de === de) {
      if (estaba === lugar) lugar = lugar.nextElementSibling;
      else caja.insertBefore(estaba, lugar);
      continue;
    }
    const p = persona(`cv-p${llegando ? " cv-llega" : ""}`, de);
    p.dataset.n = String(n);
    p.dataset.de = de;
    p.style.setProperty("--n", String(n % 7));
    // Después del salto respira como las demás.
    if (llegando) p.addEventListener("animationend", () => p.classList.remove("cv-llega"), { once: true });
    if (estaba && estaba === lugar) lugar = lugar.nextElementSibling;
    estaba?.remove();
    caja.insertBefore(p, lugar);
  }
}

const premioDe = (c: Campana): Dibujo => (c.premioEnMano === undefined ? "usdc" : cualPremio(c.premioEnMano[getLang()], getLang()));

/** Lo que se dibuja arriba en cada vista, con una firma para no rehacerlo si no cambió. */
function escenaDe(vista: string, d: LoDelPanel): { firma: string; html: string } | null {
  if (vista === "elegir") return { firma: "elegir", html: ganan(1, "sorpresa") };
  if (vista === "previa" && d.campana) {
    const premio = premioDe(d.campana), n = d.campana.premios.length;
    return { firma: `previa ${n} ${premio}`, html: ganan(n, premio) };
  }
  if (vista === "sorteada") {
    const quienes = d.ganadoras(), premio = d.campana ? premioDe(d.campana) : "sorpresa";
    if (quienes.length) return { firma: `ganaron ${premio} ${quienes.join("\n")}`, html: papelitos(18) + ganan(quienes.length, premio, { quienes, oro: true }) };
  }
  return null;
}

const CON_GENTE = new Set(["abierta", "confirmar", "cerrada", "sellada", "sorteada"]);

/** El mundo puede no llegar, o llegar tarde (`mundo/bandera.ts`): ahí se ve la mesa, y el panel sale como siempre, sin dibujos. */
const conMundo = (): boolean => document.body.dataset.mundo === "1";
const sinDibujos = (raiz: HTMLElement): void => raiz.querySelectorAll(".cv-escena, .cv-gente, .cv-cara").forEach((e) => e.remove());

/** El dibujo de cada fila, ya armado: el panel rehace la lista entera con cada alta, y mover un dibujo no lo vuelve a armar. */
const deCadaFila = new Map<string, { readonly de: string; readonly cara: HTMLElement }>();
function caraDeLaFila(p: DeLaLista): HTMLElement {
  const n = String(p.n), de = deQuien(p), hay = deCadaFila.get(n);
  if (hay?.de === de) return hay.cara;
  const cara = persona("cv-cara", de);
  deCadaFila.set(n, { de, cara });
  return cara;
}

const vestida: CaraDelPanel = {
  panel(raiz, d) {
    if (!conMundo()) return sinDibujos(raiz);
    const vista = raiz.dataset.vista ?? "";
    let escena = raiz.querySelector<HTMLElement>(":scope > .cv-escena"), gente = raiz.querySelector<HTMLElement>(":scope > .cv-gente");
    if (!escena || !gente) {
      escena = dibujo("cv-escena");
      gente = dibujo("cv-gente");
    }
    // En la vista previa va primero el premio y si la plata alcanza, que es lo último que se lee antes de abrir. Al preguntar si se cierra
    // la lista la gente se sigue anotando: va después de los botones, y así ninguno se corre bajo el dedo.
    const detras = raiz.querySelector(`:scope > .${vista === "previa" ? "cpo-previa" : vista === "confirmar" ? "cpo-acciones" : "cpo-cab"}`);
    if (detras && escena.previousElementSibling !== detras) detras.after(escena, gente);
    const va = escenaDe(vista, d);
    if (escena.dataset.firma !== (va?.firma ?? "")) {
      escena.dataset.firma = va?.firma ?? "";
      escena.innerHTML = va?.html ?? "";
    }
    escena.hidden = va === null;
    const juntas = CON_GENTE.has(vista) && va === null ? d.lista : [];
    gente.hidden = juntas.length === 0;
    if (juntas.length) juntar(gente, juntas.map((p) => ({ n: p.n, de: deQuien(p) })));

    const porNumero = new Map(d.lista.map((p) => [String(p.n), p]));
    for (const fila of raiz.querySelectorAll<HTMLElement>("#cpo-ul > .cpo-fila")) {
      const p = porNumero.get(fila.dataset.n ?? "");
      if (p && !fila.querySelector(".cv-cara")) fila.prepend(caraDeLaFila(p));
    }
    const ganaron = [...raiz.querySelectorAll<HTMLElement>("#cpo-ganadoras > .cpo-fila")].filter((f) => f.querySelector(".cpo-nombre"));
    if (ganaron.length) {
      const quienes = d.ganadoras();
      ganaron.forEach((fila, i) => {
        if (quienes[i] !== undefined && !fila.querySelector(".cv-cara")) fila.prepend(persona("cv-cara", quienes[i]));
      });
    }
  },
  grande(capa, total) {
    if (!conMundo()) return sinDibujos(capa);
    let gente = capa.querySelector<HTMLElement>(".cv-gente");
    if (!gente) {
      gente = dibujo("cv-gente");
      capa.querySelector(".cg-cuenta")?.after(gente);
    }
    gente.hidden = total === 0;
    juntar(gente, Array.from({ length: Math.min(total, JUNTA) }, (_, i) => ({ n: total - i, de: `Persona ${total - i}` })));
  },
};
ponerCaraDelPanel(vestida);
// El mundo se fue o volvió con el panel a la vista: se pinta de nuevo, sin los dibujos o con ellos.
new MutationObserver(() => {
  if (caraDelPanel() === vestida) ponerCaraDelPanel(vestida);
}).observe(document.body, { attributeFilter: ["data-mundo"] });
