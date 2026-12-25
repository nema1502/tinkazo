/**
 * La cara nueva del panel de una campaña y de su pantalla grande: la gente que se anota, dibujada a color, el premio en alto y quienes
 * ganaron. Baja solo con el mundo prendido (`campana-arranque.ts`) y no cambia nada de lo que el panel dice o hace: agrega dibujos,
 * escondidos para el lector de pantalla, y su hoja de estilos.
 */
import "../sitio/piezas.css";
import "../campana/campana-vestida.css";
import { type CaraDelPanel, type DeLaLista, type LoDelPanel, caraDelPanel, ponerCaraDelPanel } from "../campana/cara-del-panel";
import { listaYEtiquetas } from "../campana/lista";
import type { Campana } from "../campana/modelo";
import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import { getLang } from "../i18n";
import { laListaCerrada } from "../lista-cerrada";
import { clave, type Clave } from "../personajes/clave";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { alistarLaGente, estaAlistada, quienEsQuien, versionDeLaGente, type QuienEsQuien } from "../quien-es-quien";
import { ganan, papelitos } from "../sitio/piezas";
import { conSombra } from "../sitio/sombra";
import { ponerEntero, ponerPersona, prepararRetratos } from "./mundo/retratos";

/** Cuánta gente se dibuja junta, como mucho. En la lista está cada persona, con su dibujo al lado de su nombre. */
const JUNTA = 60;

interface Leida {
  /** Cómo se llama en el sorteo quien está en esa línea. Sin nombre va su número: es alguien distinto de los demás, y no dice quién. */
  readonly de: (p: DeLaLista) => string;
  /** Su personaje. `undefined` mientras se arma: va su sombra, y no la cara de otro. */
  readonly clave: (nombre: string) => Clave | null | undefined;
}
/** La lista como la va a leer el sorteo, en su mismo orden y con sus mismos nombres (`campana-pasar.ts`), y la que ya se cerró. */
function comoEnElSorteo(lista: readonly DeLaLista[]): { de: Leida["de"]; listas: readonly (readonly string[])[] } {
  const persona = (n: number): string => (TEXTOS_SALA_CAMPANA[getLang()].cpoPersona ?? "").replace("{n}", String(n));
  const armada = listaYEtiquetas(lista.map((p) => p.cuenta), new Map(lista.map((p) => [p.cuenta, { n: p.n, nombre: p.nombre ?? "", revisar: false, mostrar: true }])), persona);
  const de = (p: DeLaLista): string => armada?.etiquetas.get(p.cuenta) ?? p.nombre ?? persona(p.n);
  return { de, listas: [armada ? armada.lineas.map((l) => armada.etiquetas.get(l) ?? l) : [...lista].reverse().map(de), laListaCerrada() ?? []] };
}
/** La última que se leyó: el panel se pinta seguido, y casi siempre con la misma gente. */
let leidaAntes: { readonly cual: string; readonly de: Leida["de"]; readonly listas: readonly (readonly string[])[] } | null = null;
/** Quién es quién en la última lista que se terminó de armar, y cuál era. */
let hecha: { readonly listas: readonly (readonly string[])[]; readonly quienes: readonly QuienEsQuien[] } | null = null;
let armando = false;
/**
 * El personaje de cada persona sale de la lista entera, así quien se ve en el panel es quien después juega y gana. Con cientos de personas
 * se arma de a tramos (`alistarLaGente`): cada alta la cambia, y de una sola vez trabaría los botones de quien organiza. Mientras tanto
 * siguen las caras que estaban. Si llega alguien más en el medio se termina la que va y después se arma la nueva: así, con la gente
 * entrando sin parar, las caras igual llegan.
 */
async function armar(): Promise<void> {
  if (armando) return;
  armando = true;
  let tardo = false;
  try {
    while (leidaAntes && hecha?.listas !== leidaAntes.listas) {
      const { listas } = leidaAntes;
      for (const l of listas) {
        const lista = alistarLaGente(l);
        if (estaAlistada(l)) continue;
        tardo = true;
        await lista;
      }
      hecha = { listas, quienes: listas.map((l) => quienEsQuien(l)) };
      if (tardo && ultimo && caraDelPanel() === vestida) vestida.panel(ultimo.raiz, ultimo.d);
    }
  } finally {
    armando = false;
  }
}
function leerla(lista: readonly DeLaLista[]): Leida {
  const cual = JSON.stringify([getLang(), laListaCerrada()?.length ?? 0, versionDeLaGente(), lista]);
  if (leidaAntes?.cual !== cual) leidaAntes = { cual, ...comoEnElSorteo(lista) };
  const { de, listas } = leidaAntes;
  // Una lista corta queda armada acá mismo.
  void armar();
  const suya = hecha, falta = suya?.listas !== listas;
  return { de, clave: (nombre) => suya?.quienes.find((q) => q.esta(nombre))?.clave(nombre) ?? (falta ? undefined : clave(nombre)) };
}
function dibujo(clase: string): HTMLElement {
  const e = document.createElement("span");
  e.className = clase;
  e.setAttribute("aria-hidden", "true");
  return e;
}
/** De quién es cada dibujo. Con alguien más en la lista, a otra persona le puede tocar otro gorro: cambia ahí mismo, sin entrar de nuevo. */
const suyo = new WeakMap<HTMLElement, Clave | null | undefined>();
function vestirDe(e: HTMLElement, quien: Clave | null | undefined): void {
  if (suyo.has(e) && suyo.get(e) === quien) return;
  suyo.set(e, quien);
  ponerPersona(e, quien === null ? clave("Persona") : (quien ?? null), { lado: 92 });
}
/** Alguien, con la cara de su muñeco. */
function persona(clase: string, quien: Clave | null | undefined): HTMLElement {
  const e = dibujo(clase);
  vestirDe(e, quien);
  return e;
}

interface Dibujada {
  readonly n: number;
  readonly de: string;
  readonly quien: Clave | null | undefined;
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
  for (const { n, de, quien } of van) {
    const estaba = antes.get(String(n));
    if (estaba) llegando = false;
    if (estaba?.dataset.de === de) {
      vestirDe(estaba, quien);
      if (estaba === lugar) lugar = lugar.nextElementSibling;
      else caja.insertBefore(estaba, lugar);
      continue;
    }
    const p = persona(`cv-p${llegando ? " cv-llega" : ""}`, quien);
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
function escenaDe(vista: string, d: LoDelPanel, leida: () => Leida): { firma: string; html: string; ganaron?: readonly (Clave | null)[] } | null {
  if (vista === "elegir") return { firma: "elegir", html: ganan(1, "sorpresa") };
  if (vista === "previa" && d.campana) {
    const premio = premioDe(d.campana), n = d.campana.premios.length;
    return { firma: `previa ${n} ${premio}`, html: ganan(n, premio) };
  }
  if (vista === "sorteada") {
    const quienes = d.ganadoras(), premio = d.campana ? premioDe(d.campana) : "sorpresa";
    if (quienes.length) {
      const ganaron = quienes.map((q) => leida().clave(q) ?? null);
      return { firma: `ganaron ${premio} ${ganaron.join("\n")}`, html: papelitos(18) + ganan(ganaron.length, premio, ganaron), ganaron };
    }
  }
  return null;
}

const CON_GENTE = new Set(["abierta", "confirmar", "cerrada", "sellada", "sorteada"]);

/** El mundo puede no llegar, o llegar tarde (`mundo/bandera.ts`): ahí se ve la mesa, y el panel sale como siempre, sin dibujos. */
const conMundo = (): boolean => document.body.dataset.mundo === "1";
const sinDibujos = (raiz: HTMLElement): void => raiz.querySelectorAll(".cv-escena, .cv-gente, .cv-cara").forEach((e) => e.remove());

/** El dibujo de cada fila, ya armado: el panel rehace la lista entera con cada alta, y mover un dibujo no lo vuelve a armar. */
const deCadaFila = new Map<string, { readonly de: string; readonly cara: HTMLElement }>();
function caraDeLaFila(p: DeLaLista, leida: Leida): HTMLElement {
  const n = String(p.n), de = leida.de(p), hay = deCadaFila.get(n);
  if (hay?.de === de) {
    vestirDe(hay.cara, leida.clave(de));
    return hay.cara;
  }
  const cara = persona("cv-cara", leida.clave(de));
  deCadaFila.set(n, { de, cara });
  return cara;
}

/** Lo último que se pintó: las caras que se terminan de armar después van ahí. */
let ultimo: { readonly raiz: HTMLElement; readonly d: LoDelPanel } | null = null;

const vestida: CaraDelPanel = {
  panel(raiz, d) {
    ultimo = { raiz, d };
    if (!conMundo()) return sinDibujos(raiz);
    const vista = raiz.dataset.vista ?? "";
    let una: Leida | undefined;
    const leida = (): Leida => (una ??= leerla(d.lista));
    let escena = raiz.querySelector<HTMLElement>(":scope > .cv-escena"), gente = raiz.querySelector<HTMLElement>(":scope > .cv-gente");
    if (!escena || !gente) {
      escena = dibujo("cv-escena");
      gente = dibujo("cv-gente");
    }
    // En la vista previa va primero el premio y si la plata alcanza, que es lo último que se lee antes de abrir. Al preguntar si se cierra
    // la lista la gente se sigue anotando: va después de los botones, y así ninguno se corre bajo el dedo.
    const detras = raiz.querySelector(`:scope > .${vista === "previa" ? "cpo-previa" : vista === "confirmar" ? "cpo-acciones" : "cpo-cab"}`);
    if (detras && escena.previousElementSibling !== detras) detras.after(escena, gente);
    // Mientras falta pagar el servicio no va nadie con el premio en alto: se leería como lo que se paga (`campana-sala.css`).
    const va = raiz.dataset.comision && raiz.dataset.comision !== "pagada" ? null : escenaDe(vista, d, leida);
    if (escena.dataset.firma !== (va?.firma ?? "")) {
      escena.dataset.firma = va?.firma ?? "";
      escena.innerHTML = va?.html ?? "";
      conSombra(escena);
      if (va?.ganaron) escena.querySelectorAll<HTMLElement>(".s-alza").forEach((a, i) => ponerEntero(a, va.ganaron?.[i] ?? null, { pose: "gana", lado: a.clientHeight || 200, oro: true }));
    }
    escena.hidden = va === null;
    const juntas = CON_GENTE.has(vista) && va === null ? d.lista : [];
    gente.hidden = juntas.length === 0;
    if (juntas.length) juntar(gente, juntas.map((p) => ({ n: p.n, de: leida().de(p), quien: leida().clave(leida().de(p)) })));

    const porNumero = new Map(d.lista.map((p) => [String(p.n), p]));
    for (const fila of raiz.querySelectorAll<HTMLElement>("#cpo-ul > .cpo-fila")) {
      const p = porNumero.get(fila.dataset.n ?? "");
      if (!p) continue;
      const cara = caraDeLaFila(p, leida());
      if (!fila.querySelector(".cv-cara")) fila.prepend(cara);
    }
    const ganaron = [...raiz.querySelectorAll<HTMLElement>("#cpo-ganadoras > .cpo-fila")].filter((f) => f.querySelector(".cpo-nombre"));
    if (ganaron.length) {
      const quienes = d.ganadoras();
      ganaron.forEach((fila, orden) => {
        // La fila que se acaba de abrir va primera: su puesto lo dice ella.
        const i = Number(fila.dataset.puesto ?? orden);
        if (quienes[i] === undefined) return;
        const quien = leida().clave(quienes[i]), cara = fila.querySelector<HTMLElement>(".cv-cara");
        if (cara) vestirDe(cara, quien);
        else fila.prepend(persona("cv-cara", quien));
      });
    }
  },
  grande(capa, total, campana) {
    if (!conMundo()) return sinDibujos(capa);
    let gente = capa.querySelector<HTMLElement>(".cv-gente");
    if (!gente) {
      gente = dibujo("cv-gente");
      capa.querySelector(".cg-cuenta")?.after(gente);
    }
    // Alguien levanta lo que se sortea, al lado de cuántos ya están: se ve de lejos qué se gana. La capa es la misma para la campaña que sigue.
    const premio = campana ? premioDe(campana) : "";
    let escena = capa.querySelector<HTMLElement>(".cg-cuenta > .cv-escena");
    if ((escena?.dataset.firma ?? "") !== premio) {
      escena?.remove();
      if (premio) {
        escena = dibujo("cv-escena");
        escena.dataset.firma = premio;
        escena.innerHTML = ganan(1, premio);
        conSombra(escena);
        capa.querySelector(".cg-cuenta")?.append(escena);
      }
    }
    gente.hidden = total === 0;
    juntar(gente, Array.from({ length: Math.min(total, JUNTA) }, (_, i) => ({ n: total - i, de: `Persona ${total - i}`, quien: clave(`Persona ${total - i}`) })));
  },
};
prepararRetratos();
ponerCaraDelPanel(vestida);
// Llegaron los personajes que eligieron en sus celulares, o cambió uno (`CAMBIO`, en `src/vestidor/registro.ts`): las caras de la lista también.
document.addEventListener("tinkazo:personaje", () => {
  if (ultimo?.raiz.isConnected && caraDelPanel() === vestida) vestida.panel(ultimo.raiz, ultimo.d);
});
// El mundo se fue o volvió con el panel a la vista: se pinta de nuevo, sin los dibujos o con ellos.
new MutationObserver(() => {
  if (caraDelPanel() === vestida) ponerCaraDelPanel(vestida);
}).observe(document.body, { attributeFilter: ["data-mundo"] });
