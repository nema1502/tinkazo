/**
 * La cara nueva del registro de equipos y de su pantalla del stand: cada equipo con su gente, dibujada a color, y un solo botón en color,
 * que es lo que sigue. Baja solo con el mundo prendido (`equipos-arranque.ts`) y no cambia nada de lo que el registro dice o hace: agrega
 * dibujos, escondidos para el lector de pantalla, y su hoja de estilos.
 */
import "../sitio/piezas.css";
import "../equipos/equipos-vestida.css";
import { type CaraDelRegistro, caraDelRegistro, ponerCaraDelRegistro } from "../equipos/cara-del-registro";
import type { Equipo } from "../equipos/modelo";
import { clave } from "../personajes/clave";
import { hayRetratos, prepararRetratosDe } from "../personajes/retrato";
import { conPremio } from "../sitio/piezas";
import { clavesSinGuardar } from "./mundo/claves";
import { ponerPersona, prepararRetratos } from "./mundo/retratos";

/** Hasta este ancho es un celular: ahí el enlace se manda, y en la compu el QR se muestra en grande. */
const CELULAR = "(max-width: 699px)";
/** Cuánto antes de verse se dibuja la gente de un equipo: con cien equipos, la que no se mira no cuesta nada. */
const ANTES = "300px";

function dibujo(clase: string): HTMLElement {
  const e = document.createElement("span");
  e.className = clase;
  e.setAttribute("aria-hidden", "true");
  return e;
}

/** El mundo puede no llegar, o llegar tarde (`mundo/bandera.ts`): ahí se ve la mesa, y el registro sale como siempre. */
const conMundo = (): boolean => document.body.dataset.mundo === "1";

/* ---------- La gente de un equipo ---------- */

/** De quién es cada lugar que todavía no se dibujó. */
const porDibujar = new WeakMap<Element, () => void>();
let ojo: IntersectionObserver | null = null;
function alVerse(caja: HTMLElement, f: () => void): void {
  if (typeof IntersectionObserver !== "function") return f();
  porDibujar.set(caja, f);
  ojo ??= new IntersectionObserver((vistas) => {
    for (const v of vistas) {
      if (!v.isIntersecting) continue;
      ojo?.unobserve(v.target);
      porDibujar.get(v.target)?.();
      porDibujar.delete(v.target);
    }
  }, { rootMargin: ANTES });
  ojo.observe(caja);
}

/** Quien organiza todavía no miró los nombres de ese equipo: se ve cuántos son, sin una cara que salga de ellos. */
const quienesSon = (e: Equipo): readonly (string | null)[] => e.integrantes.map((nombre) => (e.revisar ? null : nombre));

/** Los lugares de un equipo, vacíos y con su tamaño. */
function lugares(clase: string, cuantos: number): HTMLElement {
  const caja = dibujo(clase);
  for (let i = 0; i < cuantos; i++) caja.append(dibujo("eqv-p"));
  return caja;
}
const llenar = (caja: HTMLElement, quienes: readonly (string | null)[], lado: number): void =>
  [...caja.children].forEach((p, i) => ponerPersona(p as HTMLElement, clave(quienes[i]), { lado }));

/** La gente de cada fila, ya armada: el registro rehace la lista entera con cada cambio, y mover un dibujo no lo vuelve a armar. */
const deCadaFila = new Map<string, { readonly firma: string; readonly gente: HTMLElement }>();
function genteDeLaFila(e: Equipo): HTMLElement {
  const n = String(e.n), quienes = quienesSon(e), firma = JSON.stringify(quienes), hay = deCadaFila.get(n);
  if (hay?.firma === firma) return hay.gente;
  const gente = lugares("eqv-gente", quienes.length);
  alVerse(gente, () => llenar(gente, quienes, 92));
  deCadaFila.set(n, { firma, gente });
  return gente;
}

/* ---------- Lo que sigue ---------- */

/**
 * El único botón que va en color. Es el que el registro ya marca como lo que conviene hacer; si esta cuenta no puede con ese, es la salida
 * que el mismo registro ofrece al lado. Sin equipos todavía, lo que sigue es que se anoten: el QR en grande o, en un celular, mandar el enlace.
 */
function loQueSigue(raiz: HTMLElement, enMarcha: string | null): HTMLButtonElement | null {
  const b = (id: string): HTMLButtonElement | null => raiz.querySelector<HTMLButtonElement>(`#${id}`);
  // Lo que cuenta es lo que el registro esconde adentro: él mismo, o la hoja donde va, pueden estar por mostrarse.
  const seVe = (x: HTMLElement): boolean => {
    const tapa = x.closest<HTMLElement>("[hidden]");
    return tapa === null || tapa === raiz || !raiz.contains(tapa);
  };
  const primero = (...ids: string[]): HTMLButtonElement | null => ids.map(b).find((x) => x !== null && !x.disabled && seVe(x)) ?? null;
  if (raiz.querySelector<HTMLElement>("#eq-sala")?.hidden !== false) return primero("eq-abrir");
  // Mientras algo está en marcha ningún botón cambia de lugar ni de tamaño: el segundo toque de un toque doble cae en el mismo, apagado.
  // Con la revisión, que también corre sola, eso vale solo si el que se tocó es el de revisar.
  const estaba = raiz.querySelector<HTMLButtonElement>("button[data-sigue]");
  if (enMarcha && estaba && seVe(estaba) && (enMarcha !== "eq-revisar" || estaba.id === enMarcha)) return estaba;
  const sugerido = raiz.querySelector<HTMLButtonElement>('.eq-acciones button[data-sugerida="1"]');
  if (sugerido && seVe(sugerido)) {
    // La cuenta abierta no es la del evento: antes de dar cupones se entra con ella.
    const antes = sugerido.id === "eq-dar" ? primero("eq-entrar") : null;
    // Si la red no se pudo leer, dar cupones y la lista quedan apagados hasta mirarla de nuevo.
    return antes ?? primero(sugerido.id) ?? (b("eq-dar")?.disabled ? primero("eq-billetera", "eq-prueba", "eq-revisar") : null);
  }
  // Todos con su cupón: la lista. Al volver a abrir, la sala ya lo dice mientras la red todavía se lee, y tocarla espera esa lectura. Si no
  // se pudo leer, mirarla de nuevo.
  const filas = [...raiz.querySelectorAll<HTMLElement>("#eq-equipos > .eq-equipo")];
  if (filas.length > 1 && filas.every((f) => f.dataset.estado === "cupon")) return primero("eq-lista", "eq-revisar");
  const enElCelular = typeof matchMedia === "function" && matchMedia(CELULAR).matches;
  return enElCelular ? primero("eq-mandar", "eq-copiar", "eq-pantalla") : primero("eq-pantalla", "eq-mandar", "eq-copiar");
}

/** Lo que el registro está haciendo, según su última pintada. */
let haciendo: string | null = null;
function marcarLoQueSigue(raiz: HTMLElement): void {
  const va = loQueSigue(raiz, haciendo);
  for (const antes of raiz.querySelectorAll("[data-sigue]")) if (antes !== va) antes.removeAttribute("data-sigue");
  va?.setAttribute("data-sigue", "");
}

/* ---------- El registro ---------- */

const sinDibujos = (raiz: HTMLElement): void => {
  raiz.querySelectorAll(".eqv-escena, .eqv-gente, .eqv-esperan").forEach((e) => e.remove());
  raiz.querySelectorAll("[data-sigue]").forEach((e) => e.removeAttribute("data-sigue"));
  delete raiz.dataset.equipos;
  raiz.removeAttribute("data-vienen");
};

/** Cinco lugares en sombra: el equipo que todavía no llegó. */
function losQueFaltan(): HTMLElement {
  const caja = lugares("eqv-esperan", 5);
  llenar(caja, [null, null, null, null, null], 92);
  return caja;
}

const vestida: CaraDelRegistro = {
  panel(raiz, equipos, enMarcha = null) {
    haciendo = enMarcha;
    if (!conMundo()) return sinDibujos(raiz);
    prepararRetratos();
    raiz.dataset.equipos = String(equipos.length);
    raiz.toggleAttribute("data-vienen", hayRetratos());
    const config = raiz.querySelector<HTMLElement>("#eq-config"), lista = raiz.querySelector<HTMLElement>("#eq-equipos");
    if (config && !config.querySelector(".eqv-escena")) {
      const escena = dibujo("eqv-escena");
      // Tres muñecos de muestra, ya hechos imagen: están desde el primer momento, también donde no hay 3D.
      escena.innerHTML = `<div class="s-ganan" style="--n:3">${["Lucía Paredes", "Omar Ortiz", "Rosa Poma"].map((quien) => conPremio(quien, "vale", { muestra: "a la vista" })).join("")}</div>`;
      config.append(escena);
    }
    // Antes del primero, dónde va a aparecer: después la lista lo dice sola.
    const esperan = raiz.querySelector(".eqv-esperan");
    if (equipos.length > 0) esperan?.remove();
    else if (!esperan) lista?.before(losQueFaltan());
    const porNumero = new Map(equipos.map((e) => [String(e.n), e]));
    for (const n of deCadaFila.keys()) if (!porNumero.has(n)) deCadaFila.delete(n);
    for (const fila of raiz.querySelectorAll<HTMLElement>(".eq-equipos > .eq-equipo")) {
      const e = porNumero.get(fila.dataset.n ?? "");
      if (e && !fila.querySelector(".eqv-gente")) fila.prepend(genteDeLaFila(e));
    }
    marcarLoQueSigue(raiz);
    // Con la lista lista para sortear, los equipos se dibujan mientras tanto: en el mundo aparecen con su muñeco desde el principio.
    const usar = raiz.querySelector<HTMLButtonElement>("#eq-lista");
    if (usar && !usar.hidden && !usar.disabled) {
      const van = [...raiz.querySelectorAll<HTMLElement>('#eq-equipos > .eq-equipo[data-estado="cupon"]')].map((f) => porNumero.get(f.dataset.n ?? "")?.nombre ?? "");
      prepararRetratosDe(clavesSinGuardar(van.filter(Boolean)));
    }
  },
  tarjeta(li, equipo) {
    if (!conMundo() || !equipo) return;
    // El estado y la gente comparten renglón: la tarjeta mide lo mismo que sin ella y entran los mismos equipos.
    const pie = document.createElement("span");
    pie.className = "eqv-pie";
    // Lo que se dice además, como que el nombre se repite, va en su renglón: con el estado y la gente no entraría a lo ancho.
    const [estado, ...ademas] = li.querySelectorAll(".stp-chip");
    if (estado) pie.append(estado);
    const gente = lugares("eqv-stp-gente", equipo.integrantes.length);
    gente.dataset.n = String(equipo.n);
    pie.append(gente);
    li.append(pie, ...ademas);
  },
  pagina(capa, equipos) {
    if (!conMundo()) return;
    prepararRetratos();
    const porNumero = new Map(equipos.map((e) => [String(e.n), e]));
    for (const gente of capa.querySelectorAll<HTMLElement>(".eqv-stp-gente")) {
      const e = porNumero.get(gente.dataset.n ?? "");
      if (e) llenar(gente, quienesSon(e), 120);
    }
    capa.toggleAttribute("data-vienen", hayRetratos());
    // La gente de las otras páginas, para que al pasar ya esté.
    prepararRetratosDe(equipos.flatMap((e) => quienesSon(e).map((nombre) => (nombre === null ? null : clave(nombre)))));
  },
};
ponerCaraDelRegistro(vestida);
// El mundo se fue o volvió con el registro a la vista: se pinta de nuevo, sin los dibujos o con ellos.
new MutationObserver(() => {
  if (caraDelRegistro() === vestida) ponerCaraDelRegistro(vestida);
}).observe(document.body, { attributeFilter: ["data-mundo"] });
// Al girar el celular o achicar la ventana, lo que sigue puede ser otro botón.
if (typeof matchMedia === "function") matchMedia(CELULAR).addEventListener?.("change", () => {
  const raiz = document.getElementById("equipos-panel");
  if (raiz && conMundo() && caraDelRegistro() === vestida) marcarLoQueSigue(raiz);
});
