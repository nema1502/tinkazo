import { t } from "../../i18n";
import { nombreDePersona } from "../../participaciones";
import type { Clave } from "../../personajes/clave";
import { quienEsQuien } from "../../quien-es-quien";
import { loQueSeLleva } from "../../ui/lugares-de-meta";
import { boton, nodo } from "../../ui/mundo/piezas";
import { ts } from "../../ui/show/textos";
import { marcaDeQuitado } from "../pizarra";
import { olvidarQueSalio, recordado } from "../soy";
import { dudaDe, queHacer } from "../tocayos";
import { pintarAQuienGano, premioDe, type LoQueSalio } from "./gano";

/**
 * Lo que ganó quien mira, a mano toda la noche (#593). La fiesta queda hasta que la persona la cierra o empieza otro sorteo, y después
 * una marca chica arriba la recuerda y la vuelve a abrir. También la abre quien se busca tarde y descubre que ya había salido, aunque la
 * sala ya lo haya sacado de la lista que sigue.
 *
 * Sale solo de lo que este celular ya mostró. Si se recargó la página queda el nombre y el premio, sin la escena.
 *
 * Que el premio sea suyo no se da por hecho si en esa lista hay varias personas con ese nombre, ni si el nombre salió en una lista anterior
 * antes de que lo eligiera y también está en la de ahora: ahí se le pide que lo pregunte (`queHacer`).
 */
export interface Gano {
  readonly nombre: string;
  readonly premio: string;
  /** El resultado de donde sale y su lugar en él. Sin él, la página se recargó. */
  readonly de: { readonly s: LoQueSalio; readonly k: number; readonly red: string | undefined } | null;
  /** Por qué hay que preguntar si es suyo (`Recuerdo.duda`), o cero. */
  readonly duda: number;
  /** La ronda de ese sorteo. */
  readonly ronda?: number | undefined;
}

export interface MiPremio {
  /**
   * Un resultado que ya se ve acá, o uno anterior que se averiguó después. El mismo, por su ronda, reemplaza al de antes: con un premio más, o sin quien no estaba. `era`: el nombre
   * elegido cuando salió, si no es el de ahora.
   */
  anotar: (s: LoQueSalio, red: string | undefined, ronda: number, era?: string | null) => void;
  /** Acaba de elegir su nombre: lo que ya salió de la lista en la que se encontró es suyo, aunque después la lista cambie. */
  seEligio: () => void;
  /** Los premios que ya no son de quien los ganó, porque no estaba (`Pizarra.f`). No cuentan más, se hayan visto acá o hayan quedado anotados. */
  quitar: (quitados: readonly string[]) => void;
  /** Lo último que ganó quien eligió su nombre en este celular. Con varios lugares en ese sorteo, todos sus premios. */
  mio: () => Gano | null;
  /** Por qué hay que preguntar si lo que ganó en ese resultado es suyo, o cero: lo mismo en la ventana, en el pie y al lado de los botones. */
  duda: (s: LoQueSalio) => number;
  /** Quienes ya ganaron en los resultados que se vieron, con su personaje. */
  quienes: () => ReadonlyMap<string, Clave | null>;
  /** Pone o saca la marca. */
  marcar: (si: boolean) => void;
  abrir: () => void;
}

/** Un nombre tocado por error se corrige acá mismo. Null si ya no hay dónde buscarse. `antes`: lo que se cierra primero. */
export function noSoyYo(corregir: (() => void) | null, antes?: () => void): HTMLButtonElement | null {
  if (!corregir) return null;
  const no = boton("vv-boton");
  no.dataset.noSoy = "";
  no.textContent = t("jvNoSoyYo");
  no.addEventListener("click", () => {
    antes?.();
    corregir();
  });
  return no;
}

/** `lista`: la que tiene la sala ahora, aunque se esté mirando el resultado de una anterior. */
export function crearMiPremio(capa: HTMLElement, noche: string, o: { elegido: () => string | null; lista: () => readonly string[]; corregir: () => (() => void) | null; mandar: (g: Gano, aviso: HTMLElement) => void; figura: (nombre: string) => HTMLElement }): MiPremio {
  /** `era`: el nombre elegido cuando salió, o el que se encontró después en esa misma lista. */
  const vistos: { s: LoQueSalio; red: string | undefined; ronda: number; era: string | null }[] = [];
  let antes = recordado(noche), quitados: readonly string[] = [];
  const esSuyo = (ronda: number | undefined, nombre: string): boolean => !quitados.length || ronda === undefined || !quitados.includes(marcaDeQuitado(ronda, nombre));
  let todos: Map<string, Clave | null> | null = null;
  const quienGano = (s: LoQueSalio, k: number): string => nombreDePersona(s.nombres[s.ganadores[k] ?? -1] ?? "");
  const marca = boton("vv-gane");
  marca.textContent = ts("ganasteYa");
  marca.setAttribute("aria-haspopup", "dialog");
  marca.hidden = true;
  capa.querySelector(".espera-top")?.insertBefore(marca, capa.querySelector(".jv-sonido"));

  /** Se eligió después de que saliera, y ese nombre también está en la lista de ahora, que es otra: puede ser de otra persona. */
  const deOtraLista = (s: LoQueSalio, yo: string, era: string | null): boolean => {
    const ahora = o.lista().map(nombreDePersona), suya = s.nombres.map(nombreDePersona);
    return era !== yo && ahora.includes(nombreDePersona(yo)) && (ahora.length !== suya.length || ahora.some((n, i) => n !== suya[i]));
  };

  const duda = (s: LoQueSalio): number => {
    const yo = o.elegido() ?? "", v = vistos.find((x) => x.s === s);
    return dudaDe(s.nombres, yo) || (v && deOtraLista(s, yo, v.era) ? 1 : 0);
  };
  const mio = (): Gano | null => {
    const yo = o.elegido();
    if (yo === null) return null;
    const nombre = nombreDePersona(yo);
    for (const { s, red, ronda } of [...vistos].reverse()) {
      const ks = s.turnos ? [] : s.vistos.filter((x) => quienGano(s, x) === nombre), k = ks.at(-1);
      if (k !== undefined && esSuyo(ronda, nombre)) return { nombre, premio: loQueSeLleva(s.premio, ks), de: { s, k, red }, ronda, get duda() { return duda(s); } };
    }
    return antes?.salio && antes.nombre === yo ? { nombre, premio: antes.premio ?? "", de: null, duda: antes.duda ?? 0, ronda: antes.ronda } : null;
  };

  function abrir(): void {
    const g = mio();
    if (!g || capa.querySelector(".vv-premio")) return;
    const d = nodo("dialog", "vv-premio"), h = nodo("h1", "espectador-ganadores"), cerrar = boton("vv-boton vv-cerrar", "cerrar"), abajo = nodo("div", "vv-acciones"), aviso = nodo("p", "espectador-aviso");
    h.append(`${ts("ganasteYa")} `, nodo("span", "", g.nombre), g.premio ? `, ${g.premio}` : "");
    d.setAttribute("aria-label", ts("ganasteYa"));
    cerrar.setAttribute("aria-label", t("comoCerrar"));
    cerrar.addEventListener("click", () => d.close());
    abajo.append(nodo("p", "vv-suyo", queHacer(g.duda, "vvTuyo")));
    if (g.de) {
      const foto = boton("vv-tecla", "compartir");
      foto.dataset.miFoto = "";
      foto.textContent = t("vvMandarMia");
      foto.addEventListener("click", () => o.mandar(g, aviso));
      abajo.append(foto);
    }
    const no = noSoyYo(o.corregir(), () => d.close());
    if (no) abajo.append(no);
    aviso.setAttribute("role", "alert");
    abajo.append(aviso);
    d.append(cerrar, h, ...(g.de ? [] : [o.figura(g.nombre)]), abajo);
    d.addEventListener("close", () => d.remove());
    capa.append(d);
    d.showModal();
    // Lo escrito queda a la vista hasta que la escena está pintada, y si no baja, siempre.
    // La escena dice el premio de un lugar: con varios, los dice todos.
    if (g.de) void pintarAQuienGano(d, premioDe(g.de.s, g.de.k) === g.premio ? g.de.s : { ...g.de.s, premio: g.premio, total: 1 }, g.de.k, null, () => d.isConnected).then(() => h.classList.add("sr-only"), () => undefined);
  }
  marca.addEventListener("click", abrir);

  return {
    anotar(s, red, ronda, era = o.elegido()) {
      const mismo = vistos.findIndex((x) => x.ronda === ronda), [ya] = mismo < 0 ? [] : vistos.splice(mismo, 1);
      vistos.push({ s, red, ronda, era: era ?? ya?.era ?? null });
      // En el orden en que salieron, aunque de uno se haya sabido después: lo último que ganó es lo que se le muestra.
      vistos.sort((a, b) => a.ronda - b.ronda);
      todos = null;
    },
    seEligio() {
      const yo = o.elegido();
      if (yo !== null) for (const v of vistos) if (!deOtraLista(v.s, yo, v.era)) v.era = yo;
    },
    quitar(van) {
      quitados = van;
      const r = recordado(noche);
      if (r?.salio && !esSuyo(r.ronda, r.nombre ?? "")) olvidarQueSalio(noche);
      if (antes?.salio && !esSuyo(antes.ronda, antes.nombre ?? "")) antes = null;
    },
    mio,
    duda,
    quienes: () =>
      (todos ??= new Map(vistos.filter(({ s }) => !s.turnos).flatMap(({ s }) => {
        const gente = quienEsQuien(s.nombres);
        return s.vistos.map((k): [string, Clave | null] => [quienGano(s, k), gente.clave(s.nombres[s.ganadores[k] ?? -1] ?? "")]);
      }))),
    marcar: (si) => void (marca.hidden = !si),
    abrir,
  };
}
