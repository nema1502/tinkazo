import { buscar, claveDeBusqueda } from "../buscar";
import { esc } from "../dom";
import { t } from "../i18n";
import { mensajeDeAusencia } from "../lista-avisar";
import { mandarTexto } from "../ui/mandar";
import { nombreDePersona } from "../participaciones";
import type { Salio } from "./pizarra";
import { sinNumero, tocayos } from "./tocayos";

/**
 * ¿Sos vos?: quien mira le dice a su celular cuál de la lista es, y si sale, su celular festeja.
 *
 * Se busca escribiendo, nunca bajando por la lista. Queda guardado solo en este celular: no se le manda a nadie, la sala no
 * lo ve y no agrega a nadie al sorteo. Se olvida cuando la noche termina, al abrir otra, o pasadas `DURA_MS`. Tampoco prueba nada, porque cualquiera puede elegir cualquier nombre: por eso no hay
 * un botón de reclamar ni un código, y el festejo manda a hablar con quien organiza. Se puede saltear.
 */

const GUARDADO = "tinkazo.juntos.soy";
/** Cuántos nombres se ofrecen como mucho: con más, se pide escribir un poco más. */
export const OFRECER = 5;
/** Lo que dura una noche (`sala.ts`, `VIVE_MS`). */
const DURA_MS = 12 * 60 * 60_000;

/** Lo que recuerda este celular: quién es, o que solo quiere mirar (null). Es de esa noche: en otro enlace se pregunta de nuevo. */
export interface Recuerdo {
  noche: string;
  nombre: string | null;
  /** Ese nombre ya salió en un sorteo de esta noche, y lo que se llevó. */
  salio?: true;
  premio?: string;
  /** Que ese premio sea suyo hay que preguntarlo, y por qué: cuántas personas de esa lista se llaman así, o 1 si salió en una lista anterior. */
  duda?: number;
  /** La ronda del sorteo en que salió. */
  ronda?: number;
  /** De qué lugares es `premio`, desde el 0, y los premios de ese sorteo como se sellaron: si uno se sortea de nuevo, se le va solo ese (#744). */
  lugares?: number[];
  sellado?: string;
  /** Las rondas en que ganó alguien de su mismo nombre, y ya lo sabe. */
  dichos?: number[];
  /** Lo que ganó en sorteos que acá no se vieron, hasta que se lo diga (#955). Solo lo suyo. */
  porContar?: PorContar[];
}
/** `era`: ya tenía ese nombre cuando salió. Sin eso, puede ser de otra persona, y al recargar se lo sigue mandando a preguntar. */
export type PorContar = Salio & { era?: boolean };
/** Los lugares que ganó alguien en un sorteo, y los premios de ese sorteo como se sellaron. */
export type SusLugares = Required<Pick<Recuerdo, "lugares" | "sellado">>;
const lugaresDe = (r: Recuerdo): Partial<SusLugares> => (typeof r.sellado === "string" && Array.isArray(r.lugares) && r.lugares.length && r.lugares.every((k) => Number.isSafeInteger(k) && k >= 0) ? { lugares: r.lugares, sellado: r.sellado } : {});

export function recordado(noche: string): Recuerdo | null {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as (Recuerdo & { t?: number }) | null;
    if (!r) return null;
    if (r.noche === noche && typeof r.t === "number" && Date.now() - r.t <= DURA_MS && (r.nombre === null || typeof r.nombre === "string")) return { noche, nombre: r.nombre, ...(r.salio ? { salio: true, premio: typeof r.premio === "string" ? r.premio : "", ...(typeof r.duda === "number" && r.duda > 0 ? { duda: r.duda } : {}), ...(typeof r.ronda === "number" ? { ronda: r.ronda } : {}), ...lugaresDe(r) } : {}) };
    olvidarQuienSoy();
    return null;
  } catch {
    return null;
  }
}

/** Cuándo eligió ese nombre en esta noche, en el reloj de este celular. Null si no eligió, o si no quedó guardado. */
export function cuandoEligio(noche: string): number | null {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as (Recuerdo & { t?: number }) | null;
    return r?.noche === noche && r.nombre !== null && typeof r.t === "number" ? r.t : null;
  } catch {
    return null;
  }
}

/** Borra de este celular el nombre elegido. */
export function olvidarQuienSoy(): void {
  try {
    localStorage.removeItem(GUARDADO);
  } catch {
    /* sin almacenamiento, no quedó nada */
  }
}

export function recordar(r: Recuerdo): void {
  try {
    localStorage.setItem(GUARDADO, JSON.stringify({ ...r, t: Date.now() }));
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}

/** Quien eligió ese nombre ya salió: si después lo sacan de la lista, se le dice eso aunque haya recargado la página. */
export function anotarQueSalio(noche: string, nombre: string, premio = "", duda = 0, ronda?: number, suyos?: SusLugares): void {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Recuerdo | null;
    if (r?.noche === noche && r.nombre === nombre && !(r.salio && r.premio === premio && (r.duda ?? 0) === duda && r.ronda === ronda && String(r.lugares) === String(suyos?.lugares))) localStorage.setItem(GUARDADO, JSON.stringify({ ...r, salio: true, premio, duda, ronda, lugares: suyos?.lugares, sellado: suyos?.sellado }));
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}

/** De ese sorteo ya sabe que ganó alguien de su mismo nombre: al recargar no se le repite. Vale para el nombre que eligió ahora. */
export function yaSeLeDijo(noche: string, ronda: number): boolean {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Recuerdo | null;
    return r?.noche === noche && Array.isArray(r.dichos) && r.dichos.includes(ronda);
  } catch {
    return false;
  }
}
export function anotarQueSeLeDijo(noche: string, ronda: number): void {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Recuerdo | null;
    if (r?.noche === noche && !yaSeLeDijo(noche, ronda)) localStorage.setItem(GUARDADO, JSON.stringify({ ...r, dichos: [...(Array.isArray(r.dichos) ? r.dichos : []), ronda] }));
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}

/** Lo que ganó y acá todavía no vio: si recarga, o si la sala ya va dos sorteos más adelante, igual se entera. */
export function porContar(noche: string): PorContar[] {
  try {
    const r = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Recuerdo | null;
    return r?.noche === noche && Array.isArray(r.porContar) ? r.porContar.filter((d) => Array.isArray(d?.g) && typeof d.r === "number") : [];
  } catch {
    return [];
  }
}
/** De cada uno queda lo que salió con ese nombre, y con ninguno más. */
export function anotarPorContar(noche: string, nombre: string, ds: readonly PorContar[]): void {
  const suyo = (n: string): boolean => sinNumero(nombreDePersona(n)) === sinNumero(nombreDePersona(nombre));
  try {
    const { porContar: antes, ...r } = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Recuerdo;
    if (r.noche !== noche || r.nombre !== nombre || (!ds.length && !antes)) return;
    const quedan = ds.map((d) => ({ ...d, g: d.g.filter(([, n]) => suyo(n)), n: (d.n ?? []).filter(suyo) }));
    localStorage.setItem(GUARDADO, JSON.stringify({ ...r, ...(quedan.length ? { porContar: quedan } : {}) }));
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
}

/** No estaba, y su premio se sortea de nuevo (#744): ya no se le dice que ganó. El nombre que eligió queda. */
export function olvidarQueSalio(noche: string): void {
  const r = recordado(noche);
  if (!r?.salio) return;
  try {
    const { salio: _, premio: _p, duda: _d, ronda: _r, lugares: _l, sellado: _s, ...resto } = JSON.parse(localStorage.getItem(GUARDADO) ?? "{}") as Recuerdo;
    localStorage.setItem(GUARDADO, JSON.stringify(resto));
  } catch {
    /* sin almacenamiento, no quedó nada */
  }
}

export interface Encontrados {
  ofrecer: string[];
  total: number;
  /** Se parecen, y pueden ser de otra persona: no se elige solo, y se puede avisar igual que no está. */
  casi?: boolean;
}

/** Los nombres distintos que coinciden con lo escrito, y cuántos son en total. */
export function coincidencias(nombres: readonly string[], escrito: string): Encontrados {
  if (escrito.trim().length < 2) return { ofrecer: [], total: 0 };
  const unicos = [...new Set(buscar(nombres, escrito).map((p) => nombres[p - 1] as string))];
  return { ofrecer: unicos.slice(0, OFRECER), total: unicos.length };
}

/** Las palabras que no dicen de quién es un nombre: Ana de la Cruz es Ana y Cruz. */
const DE_UNION = new Set(["de", "del", "la", "las", "los", "y", "da", "das", "do", "dos"]);
/** Las palabras de un nombre, cada una una vez. */
function palabrasDe(nombre: string): string[] {
  const todas = [...new Set(claveDeBusqueda(nombre).split(" ").filter(Boolean))];
  const suyas = todas.filter((x) => !DE_UNION.has(x));
  return suyas.length ? suyas : todas;
}
/** Lo que puede sobrar de lo escrito: un segundo nombre, un segundo apellido y uno más. Con lo que sobre sin tope se barre la lista. */
const PUEDEN_SOBRAR = 3;

/**
 * Lo mismo para quien entró por el nombre del enlace, que lo adivina cualquiera: hay que saber a quién se busca. Vale con dos palabras
 * distintas de su nombre, en cualquier orden, o con el nombre si es de una sola. La lista puede tener menos que lo que la persona escribe
 * (su segundo nombre, su segundo apellido) o traer una inicial. Primero van los que son lo mismo con algo de más o de menos. Si no hay
 * ninguno, los que comparten dos palabras. Es una cortesía de la pantalla y no un candado: la lista está en este celular.
 */
export function porNombreEntero(nombres: readonly string[], escrito: string): Encontrados {
  const escritas = palabrasDe(escrito);
  const mismos: string[] = [];
  const parecidos: string[] = [];
  for (const n of new Set(nombres)) {
    const suyas = palabrasDe(sinNumero(n));
    // Cada palabra escrita sirve para una sola del nombre.
    const sobran = new Set(escritas);
    const faltan = suyas.filter((x) => !sobran.delete(x)).filter((x) => {
      const entera = x.length === 1 ? [...sobran].find((y) => y.length > 1 && y.startsWith(x)) : undefined;
      return entera === undefined || !sobran.delete(entera);
    });
    const hay = suyas.length - faltan.length;
    if (!hay || hay < Math.min(2, suyas.length) || sobran.size > PUEDEN_SOBRAR) continue;
    (faltan.length && sobran.size ? parecidos : mismos).push(n);
  }
  const casi = !mismos.length && parecidos.length > 0;
  const van = casi ? parecidos : mismos;
  return { ofrecer: van.slice(0, OFRECER), total: van.length, casi };
}

/** Si ya escribió con qué buscarlo entre quienes entraron por el nombre del enlace: dos palabras. */
export const escribioEntero = (escrito: string): boolean => palabrasDe(escrito).length >= 2;

/* ------------------------------------------------------------------ lo que se ve */

export interface CajaDeSoy {
  el: HTMLElement;
  /** Vuelve a pintar con la lista de ahora. `sinLista`: todavía no llegó, y son solo quienes ganaron el sorteo de antes. */
  poner: (nombres: readonly string[], sinLista?: boolean) => void;
  /** Ya eligió quién es, y está en esta lista. */
  encontrado: () => boolean;
  /** Está escribiendo su nombre, o lo dejó escrito a medias. */
  escribiendo: () => boolean;
  /** Tiene la pregunta a la vista y todavía no contestó. Sin esto, acá no se sabe. */
  preguntando?: () => boolean;
  /** Abre el buscador y deja listo para escribir. */
  buscar: () => void;
  /** Durante la cuenta queda solo el saludo, sin ningún botón. */
  soloSaludo: (si: boolean) => void;
}

/**
 * La caja de la espera. Tres estados: preguntar, ya me encontré y solo miro. `alElegir` avisa cada cambio. Mientras alguien
 * escribe no se rehace aunque la lista cambie: no se pierde lo escrito ni se cierra el teclado. `sePuedeArreglar`: la lista
 * todavía está abierta, así que quien no aparece le puede avisar a quien organiza, en un toque y con el mensaje escrito. `entero`: entró
 * por el nombre del enlace, y se busca con `porNombreEntero`.
 */
export function cajaDeSoy(noche: string, alElegir: (nombre: string | null) => void, sePuedeArreglar: () => boolean = () => false, entero = false): CajaDeSoy {
  const busca = entero ? porNombreEntero : coincidencias;
  const el = document.createElement("div");
  el.className = "jv-soy";
  let nombres: readonly string[] = [];
  let r = recordado(noche);
  let abierta = false;
  let pintado = "";
  let quieta = false, armando = false;

  const elegir = (nombre: string | null): void => {
    r = { noche, nombre };
    recordar(r);
    abierta = false;
    alElegir(nombre);
    pintar();
    el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };
  /** Pone el contenido solo si cambió: el lector de pantalla no lo vuelve a leer y el foco no se pierde. */
  const poner = (html: string): boolean => {
    if (pintado === html) return false;
    pintado = html;
    el.innerHTML = html;
    return true;
  };
  const ofrecer = (escrito: string): void => {
    const caja = el.querySelector<HTMLElement>(".jv-soy-ops");
    const linea = el.querySelector<HTMLElement>(".jv-soy-linea");
    if (!caja || !linea) return;
    const c = busca(nombres, escrito);
    const completo = !entero || escribioEntero(escrito);
    // Durante la cuenta se vuelve a pintar varias veces por segundo: con lo mismo, los botones no se rehacen, y el toque que ya empezó llega.
    const que = JSON.stringify([escrito, c, armando, sePuedeArreglar()]);
    if (caja.dataset.que === que) return;
    caja.dataset.que = que;
    caja.replaceChildren(
      ...c.ofrecer.map((n) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "jv-soy-op";
        b.textContent = t("jvEsteSoyYo").replace("{nombre}", () => n);
        b.addEventListener("click", () => elegir(n));
        return b;
      }),
    );
    if ((c.total === 0 || c.casi) && completo && escrito.trim().length >= 3 && sePuedeArreglar()) {
      const avisar = document.createElement("button");
      avisar.type = "button";
      avisar.className = "ghost";
      avisar.dataset.avisar = "";
      avisar.textContent = t("listaAvisar");
      avisar.addEventListener("click", () => {
        void mandarTexto(mensajeDeAusencia(escrito)).then((r) => {
          if (r === "copy") linea.textContent = t("listaAvisarCopiado");
        });
      });
      caja.append(avisar);
    }
    linea.textContent = escrito.trim().length < 2 ? "" : c.total === 0 ? t(!completo ? "jvCompleto" : armando ? "vvArmando" : entero ? "jvNoAsi" : "jvNadie") : c.total > OFRECER ? t("jvMuchos").replace("{n}", String(c.total)) : "";
  };
  const elMio = (): string | null => (r?.nombre != null && nombres.includes(r.nombre) ? r.nombre : null);
  function pintar(): void {
    el.hidden = nombres.length === 0;
    const encontrado = elMio();
    if (encontrado !== null && !abierta) {
      const iguales = tocayos(nombres, encontrado);
      const puesto = poner(
        `<p class="jv-soy-hola"></p>` +
          `<p class="jv-soy-linea">${esc(iguales > 1 ? t("jvDosIguales").replace("{n}", String(iguales)) : t("jvHolaB"))}</p>` +
          (quieta ? "" : `<button type="button" class="ghost" data-otro>${esc(t("jvNoSoyYo"))}</button>`),
      );
      // El nombre viene de la lista de la sala: entra siempre como texto.
      const hola = el.querySelector<HTMLElement>(".jv-soy-hola");
      const saludo = t("jvHola").replace("{nombre}", () => encontrado);
      if (hola && hola.textContent !== saludo) hola.textContent = saludo;
      if (puesto) el.querySelector("[data-otro]")?.addEventListener("click", abrir);
      return;
    }
    if (r && !abierta) {
      // Solo mira, o su nombre ya no está en la lista (ya ganó): puede buscarse cuando quiera.
      if (poner(`<button type="button" class="ghost" data-buscar data-ico="lupa">${esc(t("jvBuscarme"))}</button>`)) el.querySelector("[data-buscar]")?.addEventListener("click", abrir);
      return;
    }
    const puesto = poner(
      `<label class="jv-soy-t" for="jv-soy-q">${esc(t("jvSosVos"))}</label>` +
        `<input id="jv-soy-q" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="search" maxlength="80" placeholder="${esc(t(entero ? "jvCompletoPh" : "jvSosVosPh"))}" />` +
        `<div class="jv-soy-ops"></div>` +
        `<p class="jv-soy-linea" role="status"></p>` +
        `<button type="button" class="ghost" data-mirar>${esc(t("jvSoloMirar"))}</button>`,
    );
    const q = el.querySelector<HTMLInputElement>("input");
    if (!puesto) {
      if (q?.value) ofrecer(q.value);
      return;
    }
    q?.addEventListener("input", () => ofrecer(q.value));
    // Con un solo nombre que coincide, la tecla de buscar del teclado lo elige.
    q?.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const c = busca(nombres, q.value);
      if (c.total === 1 && !c.casi) elegir(c.ofrecer[0] as string);
    });
    el.querySelector("[data-mirar]")?.addEventListener("click", () => elegir(null));
  }
  function abrir(): void {
    abierta = true;
    pintar();
    el.querySelector<HTMLElement>("input")?.focus();
  }
  return {
    el,
    poner: (n, sinLista = false) => {
      nombres = n;
      armando = sinLista;
      pintar();
    },
    encontrado: () => elMio() !== null && !abierta,
    escribiendo: () => {
      const q = el.querySelector<HTMLInputElement>("input");
      return !!q && el.isConnected && (q.value.trim() !== "" || document.activeElement === q);
    },
    buscar: abrir,
    soloSaludo: (si) => (quieta = si),
  };
}
