import { t } from "../../i18n";
import { nombreDePersona } from "../../participaciones";
import type { Clave } from "../../personajes/clave";
import { quienEsQuien } from "../../quien-es-quien";
import { loQueSeLleva } from "../../ui/lugares-de-meta";
import { boton, nodo } from "../../ui/mundo/piezas";
import { ts } from "../../ui/show/textos";
import { marcaDeQuitado, MAX_SALIERON, type Pizarra } from "../pizarra";
import { deSinVer } from "../sin-ver";
import { anotarQueSalio, olvidarQueSalio, recordado, type Recuerdo, type SusLugares } from "../soy";
import { dudaDe, queHacer, sinNumero } from "../tocayos";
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
 *
 * Si un premio es de quien mira lo dice una sola función, `suyos`, y la usan la ventana, la marca, la fiesta con sus botones y el pie.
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
  /** De qué lugares es ese premio. Sin ellos, se anotó antes de que se guardaran, o es de otra persona. */
  readonly suyos?: SusLugares | undefined;
}
/** Los lugares que se prueban cuando no se sabe de cuáles es un premio anotado: si se le quitó alguno, no se sabe qué le queda. */
const CUALQUIERA: readonly number[] = Array.from({ length: 100 }, (_, k) => k);

export interface MiPremio {
  /**
   * Un resultado que ya se ve acá, o uno anterior que se averiguó después. El mismo, por su ronda, reemplaza al de antes: con un premio más, o sin quien no estaba. `era`: el nombre
   * elegido cuando salió, si no es el de ahora. Devuelve cómo quedó anotado.
   */
  anotar: (s: LoQueSalio, red: string | undefined, era?: string | null) => LoQueSalio;
  /** Acaba de elegir su nombre: lo que ya salió de la lista en la que se encontró es suyo, aunque después la lista cambie. */
  seEligio: () => void;
  /**
   * A quiénes la sala marcó como que no están (`Pizarra.r` y `v`), y los premios que ya se sortean de nuevo (`f`). No son suyos, se hayan visto
   * acá o hayan quedado anotados. Vale lo último que dijo la sala de cada sorteo, también cuando la noche terminó o cuando ya arma otra lista,
   * que no repite a quién marcó.
   */
  marcas: (p: Pizarra) => void;
  /** La única regla: los lugares que ya se vieron de ese resultado y son de quien mira. */
  suyos: (s: LoQueSalio) => number[];
  /** Los que salieron con su nombre, aunque lo hayan marcado como que no está o su premio ya sea de otra persona. */
  conSuNombre: (s: LoQueSalio) => number[];
  /** Su premio de ese resultado ya se sortea de nuevo. `lugares`: o todos esos, aunque conserve otro. */
  seLoQuitaron: (s: Pick<LoQueSalio, "ronda">, lugares?: readonly number[]) => boolean;
  /** Salió alguien de su mismo nombre con otro número, y puede ser esta persona, que no sabe cuál es el suyo: cuántas se llaman así, o cero. */
  tocayos: (s: LoQueSalio) => number;
  /** El último de esos resultados, o el de esa ronda. */
  elDelTocayo: (ronda?: number) => LoQueSalio | null;
  /** Lo último que ganó quien eligió su nombre en este celular. Con varios lugares en ese sorteo, todos sus premios. */
  mio: () => Gano | null;
  /** Por qué hay que preguntar si lo que ganó en ese resultado es suyo, o cero: lo mismo en la ventana, en el pie y al lado de los botones. */
  duda: (s: LoQueSalio) => number;
  /** Quienes ya ganaron en los resultados que se vieron, con su personaje. */
  quienes: () => ReadonlyMap<string, Clave | null>;
  /** Pone o saca la marca. `ver`: ganó en un sorteo que acá no se vio. No dice qué es, y lo abre con su cuenta de tres. */
  marcar: (si: boolean, ver?: (() => void) | null) => void;
  /** Lo suyo, en grande. Con el resultado de alguien de su mismo nombre, quién ganó y a quién preguntarle, sin decirle que es suyo. `ronda`: lo de ese
   * sorteo, y no lo último que ganó. */
  abrir: (deTocayo?: LoQueSalio, ronda?: number) => void;
  /** La cierra. */
  cerrar: () => void;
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

/** Todos los lugares que la sala mostró, se hayan visto acá o no. */
const mostrados = (s: LoQueSalio): number[] => [...s.vistos, ...s.cerrados];

/** `lista`: la que tiene la sala ahora, aunque se esté mirando el resultado de una anterior. */
export function crearMiPremio(capa: HTMLElement, noche: string, o: { elegido: () => string | null; lista: () => readonly string[]; corregir: () => (() => void) | null; mandar: (g: Gano, aviso: HTMLElement) => void; figura: (nombre: string) => HTMLElement }): MiPremio {
  /** `era`: el nombre elegido cuando salió, o el que se encontró después en esa misma lista. */
  const vistos: { s: LoQueSalio; red: string | undefined; era: string | null }[] = [];
  let antes = recordado(noche), quitados: readonly string[] = [];
  /** Por ronda, quienes ganaron ahí y la sala dice que no están. */
  const noEstan = new Map<number, readonly string[]>();
  /** Por ronda, los premios que se sortean de nuevo de quien conserva otro de ese sorteo, porque ya se le pagó. */
  const perdidos = new Map<number, readonly number[]>();
  const quitado = (ronda: number | undefined, nombre: string, k?: number): boolean => quitados.length > 0 && ronda !== undefined && quitados.includes(marcaDeQuitado(ronda, nombre, k));
  /** Por ronda, los premios que conserva quien no está, porque ya se le pagaron. */
  const conservan = new Map<number, readonly number[]>();
  /** De esos lugares, los que siguen siendo de esa persona según lo último que dijo la sala. */
  const leQuedan = (ronda: number | undefined, nombre: string, ks: readonly number[]): number[] => {
    if (ronda === undefined) return [...ks];
    const falta = noEstan.get(ronda)?.includes(nombre);
    return quitado(ronda, nombre) ? [] : ks.filter((k) => (!falta || conservan.get(ronda)?.includes(k)) && !perdidos.get(ronda)?.includes(k) && !quitado(ronda, nombre, k));
  };
  /** Lo anotado, con los lugares que le quedan. Null si no le queda ninguno, o si perdió uno y no se sabe de cuáles era. */
  const recortado = (r: Recuerdo, quedan: (nombre: string, ks: readonly number[]) => number[]): Recuerdo | null => {
    const de = r.lugares ?? CUALQUIERA, van = quedan(nombreDePersona(r.nombre ?? ""), de);
    if (van.length === de.length) return r;
    return r.lugares && van.length ? { ...r, lugares: van, premio: loQueSeLleva(r.sellado ?? "", van) } : null;
  };
  let todos: Map<string, Clave | null> | null = null;
  const quienGano = (s: LoQueSalio, k: number): string => nombreDePersona(s.nombres[s.ganadores[k] ?? -1] ?? "");
  const marca = boton("vv-gane");
  marca.textContent = ts("ganasteYa");
  marca.setAttribute("aria-haspopup", "dialog");
  marca.hidden = true;
  capa.querySelector(".espera-top")?.insertBefore(marca, capa.querySelector(".jv-sonido"));
  // Un botón que aparece no lo anuncia nadie. Siempre en la página: lo que nace con su texto puesto no siempre se oye.
  const oir = nodo("p", "sr-only");
  oir.setAttribute("role", "status");
  capa.after(oir);

  /** Se eligió después de que saliera, y ese nombre también está en la lista de ahora, que es otra: puede ser de otra persona. */
  const deOtraLista = (s: LoQueSalio, yo: string, era: string | null): boolean => {
    const ahora = o.lista().map(nombreDePersona), suya = s.nombres.map(nombreDePersona);
    return era !== yo && ahora.includes(nombreDePersona(yo)) && (ahora.length !== suya.length || ahora.some((n, i) => n !== suya[i]));
  };

  const duda = (s: LoQueSalio): number => {
    const yo = o.elegido() ?? "", v = vistos.find((x) => x.s.ronda === s.ronda);
    return dudaDe(s.nombres, yo) || (v && deOtraLista(s, yo, v.era) ? 1 : 0);
  };
  const conEseNombre = (s: LoQueSalio, nombre: string): number[] => (s.turnos ? [] : s.vistos.filter((k) => quienGano(s, k) === nombre));
  const conSuNombre = (s: LoQueSalio): number[] => {
    const yo = o.elegido();
    return yo === null ? [] : conEseNombre(s, nombreDePersona(yo));
  };
  const suyos = (s: LoQueSalio): number[] => {
    const yo = nombreDePersona(o.elegido() ?? "");
    return leQuedan(s.ronda, yo, conSuNombre(s));
  };
  /** Quien ganó ahí y se llama igual que quien mira, si quien mira no ganó. */
  const elTocayo = (s: LoQueSalio): string | null => {
    const yo = o.elegido();
    if (yo === null || s.turnos || conSuNombre(s).length) return null;
    const suyo = sinNumero(nombreDePersona(yo));
    return s.vistos.map((k) => quienGano(s, k)).filter((n) => sinNumero(n) === suyo).at(-1) ?? null;
  };
  const tocayos = (s: LoQueSalio): number => (elTocayo(s) === null ? 0 : dudaDe(s.nombres, o.elegido() ?? ""));
  const mio = (ronda?: number): Gano | null => {
    const yo = o.elegido();
    if (yo === null) return null;
    const nombre = nombreDePersona(yo);
    for (const { s, red } of [...vistos].reverse()) {
      if (ronda !== undefined && s.ronda !== ronda) continue;
      const ks = suyos(s), k = ks.at(-1);
      if (k !== undefined) return { nombre, premio: loQueSeLleva(s.premio, ks), de: { s, k, red }, ronda: s.ronda, suyos: { lugares: ks, sellado: s.premio }, get duda() { return duda(s); } };
    }
    const r = antes?.salio && antes.nombre === yo && (ronda === undefined || antes.ronda === ronda) ? recortado(antes, (n, ks) => leQuedan(antes?.ronda, n, ks)) : null;
    return r ? { nombre, premio: r.premio ?? "", de: null, duda: r.duda ?? 0, ronda: r.ronda, suyos: r.lugares && { lugares: r.lugares, sellado: r.sellado ?? "" } } : null;
  };

  const delTocayo = (s: LoQueSalio): Gano | null => {
    const nombre = elTocayo(s), ks = nombre === null ? [] : conEseNombre(s, nombre), k = ks.at(-1), cuantos = tocayos(s);
    return nombre === null || k === undefined || !cuantos ? null : { nombre, premio: loQueSeLleva(s.premio, ks), de: { s, k, red: undefined }, duda: cuantos, ronda: s.ronda };
  };
  const ventana = (): HTMLDialogElement | null => capa.querySelector<HTMLDialogElement>(".vv-premio");
  /** Si lo que dice la ventana abierta sigue siendo así. */
  let vale = (): boolean => true;
  function abrir(deTocayo?: LoQueSalio, ronda?: number): void {
    const busca = (): Gano | null => (deTocayo ? delTocayo(deTocayo) : mio(ronda)), g = busca(), titulo = ts(deTocayo ? "gano" : "ganasteYa");
    if (!g || ventana()) return;
    // Con otro premio suyo de antes, no alcanza con que tenga alguno: tiene que ser el que está escrito.
    // Y todos los escritos: si uno se sortea de nuevo, la ventana ya no dice la verdad.
    const van = g.suyos?.lugares ?? CUALQUIERA, siguenSuyos = (): boolean => {
      const v = g.suyos && vistos.find((x) => x.s.ronda === g.ronda), ahora = v ? suyos(v.s) : leQuedan(g.ronda, g.nombre, van);
      return van.every((k) => ahora.includes(k));
    };
    vale = () => busca() !== null && (!!deTocayo || siguenSuyos());
    const d = nodo("dialog", "vv-premio"), h = nodo("h1", "espectador-ganadores"), cerrar = boton("vv-boton vv-cerrar", "cerrar"), abajo = nodo("div", "vv-acciones"), aviso = nodo("p", "espectador-aviso");
    h.append(`${titulo} `, nodo("span", "", g.nombre), g.premio ? `, ${g.premio}` : "");
    d.setAttribute("aria-label", titulo);
    cerrar.setAttribute("aria-label", t("comoCerrar"));
    cerrar.addEventListener("click", () => d.close());
    abajo.append(nodo("p", "vv-suyo", queHacer(g.duda, "vvTuyo")));
    if (g.de && !deTocayo) {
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
    if (g.de) void pintarAQuienGano(d, premioDe(g.de.s, g.de.k) === g.premio ? g.de.s : { ...g.de.s, premio: g.premio, total: 1 }, g.de.k, null, () => d.isConnected, () => !deTocayo).then(() => h.classList.add("sr-only"), () => undefined);
  }
  let sinVer: (() => void) | null = null;
  marca.addEventListener("click", () => (sinVer ?? abrir)());

  return {
    anotar(s, red, era = o.elegido()) {
      const mismo = vistos.findIndex((x) => x.s.ronda === s.ronda), [ya] = mismo < 0 ? [] : vistos.splice(mismo, 1);
      // Lo que se vio acá trae la lista entera, y con ella el personaje de cada quien. De lo que cuenta después la sala, que nombra solo a quienes
      // ganaron, se toma qué lugares siguen valiendo.
      const queda = ya && ya.s.personas === undefined && s.personas !== undefined ? { ...ya.s, vistos: s.vistos, cerrados: s.cerrados } : s;
      vistos.push({ s: queda, red, era: era ?? ya?.era ?? null });
      // En el orden en que salieron, aunque de uno se haya sabido después: lo último que ganó es lo que se le muestra.
      vistos.sort((a, b) => a.s.ronda - b.s.ronda);
      todos = null;
      return queda;
    },
    seEligio() {
      const yo = o.elegido();
      if (yo !== null) for (const v of vistos) if (!deOtraLista(v.s, yo, v.era)) v.era = yo;
    },
    marcas(p) {
      quitados = p.f ?? [];
      const { r: marcados = [], v = [], t: salio } = p;
      // Con ese resultado a la vista la sala lo dice siempre: si ya no nombra a alguien, apareció.
      if (p.x === "m" && p.d) {
        noEstan.set(p.d.r, marcados);
        conservan.set(p.d.r, p.c ?? []);
        perdidos.delete(p.d.r);
      }
      // Después habla del sorteo de antes. Que no repita a quién marcó no quiere decir que haya aparecido, porque pudo cambiar la lista sin
      // sortear lo suyo de nuevo: eso lo dice quiénes siguen con lo que ganaron ahí, si ya se vieron todos.
      const dice = [...(p.x === "m" ? [] : marcados), ...v], de = salio?.r ?? vistos.filter((x) => x.s.ronda !== p.d?.r).at(-1)?.s.ronda ?? antes?.ronda;
      if (de !== undefined && salio) {
        const s = vistos.find((x) => x.s.ronda === de)?.s, siguen = new Set(salio.g.map(([k]) => k)), nombran = new Set(salio.g.map(([, n]) => nombreDePersona(n)));
        for (const k of s ? mostrados(s) : []) if (s && siguen.has(k)) nombran.add(quienGano(s, k));
        const habia = noEstan.get(de) ?? [], entero = salio.m >= salio.w && salio.g.length < MAX_SALIERON;
        const ganaron = [...habia, ...(s ? mostrados(s).map((k) => quienGano(s, k)) : []), ...(antes?.salio && antes.ronda === de ? [nombreDePersona(antes.nombre ?? "")] : [])];
        const sinLoSuyo = (n: string): boolean => entero || habia.includes(n) || dice.includes(n);
        conservan.delete(de);
        // A quien la sala todavía cuenta entre quienes ganaron ahí le queda algo: se le va solo lo que ya no está en esa lista.
        perdidos.set(de, s ? mostrados(s).filter((k) => !siguen.has(k) && nombran.has(quienGano(s, k)) && sinLoSuyo(quienGano(s, k))) : []);
        noEstan.set(de, [...new Set([...dice.filter((n) => !nombran.has(n)), ...ganaron.filter((n) => !nombran.has(n) && (entero || habia.includes(n)))])]);
      } else if (de !== undefined && dice.length) noEstan.set(de, dice);
      // Lo anotado se recorta solo con lo que ya se sorteó de nuevo, que no vuelve. Quien no estaba todavía puede aparecer.
      const sinLoQuitado = (r: Recuerdo): Recuerdo | null => recortado(r, (n, ks) => (quitado(r.ronda, n) ? [] : ks.filter((k) => !quitado(r.ronda, n, k))));
      const r = recordado(noche), queda = r?.salio ? sinLoQuitado(r) : r;
      if (r && !queda) olvidarQueSalio(noche);
      else if (queda && queda !== r) anotarQueSalio(noche, queda.nombre ?? "", queda.premio, queda.duda, queda.ronda, { lugares: queda.lugares ?? [], sellado: queda.sellado ?? "" });
      if (antes?.salio) antes = sinLoQuitado(antes);
      if (!vale()) ventana()?.close();
    },
    suyos,
    conSuNombre,
    seLoQuitaron({ ronda }, lugares = []) {
      const yo = nombreDePersona(o.elegido() ?? "");
      return quitado(ronda, yo) || (lugares.length > 0 && lugares.every((k) => quitado(ronda, yo, k)));
    },
    tocayos,
    elDelTocayo: (ronda) => vistos.map(({ s }) => s).filter((s) => (ronda === undefined || s.ronda === ronda) && tocayos(s) > 0).at(-1) ?? null,
    mio: () => mio(),
    duda,
    quienes: () =>
      (todos ??= new Map(vistos.filter(({ s }) => !s.turnos).flatMap(({ s }) => {
        const gente = quienEsQuien(s.nombres);
        return mostrados(s).map((k): [string, Clave | null] => [quienGano(s, k), gente.clave(s.nombres[s.ganadores[k] ?? -1] ?? "")]);
      }))),
    marcar(si, ver = null) {
      const dice = ver ? deSinVer("algo") : ts("ganasteYa"), oye = si && ver ? deSinVer("algoAviso") : "";
      sinVer = ver;
      if (marca.textContent !== dice) marca.textContent = dice;
      if (ver) marca.setAttribute("aria-label", deSinVer("algoEntero"));
      else marca.removeAttribute("aria-label");
      if (oir.textContent !== oye) oir.textContent = oye;
      marca.hidden = !si;
    },
    abrir,
    cerrar: () => ventana()?.close(),
  };
}
