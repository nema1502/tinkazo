import { t } from "../../i18n";
import { mensajeDeAusencia } from "../../lista-avisar";
import { clave, type Clave } from "../../personajes/clave";
import { mandarTexto } from "../../ui/mandar";
import { animar, nodo } from "../../ui/mundo/piezas";
import { ponerPersona } from "../../ui/mundo/retratos";
import { coincidencias, escribioEntero, OFRECER, porNombreEntero, recordado, recordar, type CajaDeSoy, type Encontrados } from "../soy";
import { tocayos } from "../tocayos";
import type { Vestibulo } from "./vestibulo";

/**
 * ¿Quién sos?, con la cara del mundo (#775). Hace lo mismo que `../soy.ts`: se busca escribiendo, aparece solo quien coincide, queda
 * guardado en este celular y se puede saltear. Sigue en el campo de la entrada (`vestibulo.ts`), con lo que la persona ya escribió.
 */
export interface SoyDelMundo extends CajaDeSoy {
  /** El nombre que eligió, si está en la lista. */
  yo: () => string | null;
  clave: (nombre: string) => Clave | null;
  /** El nombre que eligió, esté o no en la lista de ahora: a quien ganó la suelen sacar de la que sigue. */
  elegido: () => string | null;
  /** Algo se movió sin que la persona lo pidiera: un toque de ese instante iba a otra cosa, y no elige nada. */
  seMovio: () => void;
  /** Cuántas personas de la lista se llaman igual que quien eligió, contándola. */
  iguales: () => number;
  /** `pregunta`: el campo a la vista. `hola`: ya se encontró. `mira`: solo mira, o no lo buscó. */
  estado: () => "pregunta" | "hola" | "mira";
  abrir: () => void;
  /** Ese nombre no es el suyo: se olvida en el toque, y se busca de nuevo. Si no elige otro, no vuelve solo. */
  noSoy: () => void;
  /** Deja de buscarse sin elegir: hay otra cosa que ver. */
  dejar: () => void;
  /** Si acá se pregunta sin que la persona lo pida: antes de que se cierre la lista. */
  preguntar: (si: boolean) => void;
  /** La lista ya llegó, o todavía no. */
  hayLista: (si: boolean) => void;
}

/** Lo que tarda en no valer un toque que ya venía en camino cuando algo se movió. */
const TOQUE_EN_CAMINO_MS = 350;

export function crearSoy(v: Vestibulo, noche: string, o: { alElegir: (nombre: string | null) => void; sePuedeArreglar: () => boolean; alCambiar: () => void; claves: (nombres: readonly string[]) => (nombre: string) => Clave | null; tambien?: () => ReadonlyMap<string, Clave | null>; entero?: boolean; yaGano?: () => boolean }): SoyDelMundo {
  // Quien entró por el nombre del enlace, que lo adivina cualquiera, tiene que saber a quién busca (`../soy.ts`). Y sin la lista quedan solo
  // quienes ganaron: con una parte del nombre se vería quiénes son (#955).
  const porEntero = (): boolean => !!o.entero || (!nombres.length && !!o.tambien?.().size);
  const busca = (todos: readonly string[], escrito: string): Encontrados => (porEntero() ? porNombreEntero : coincidencias)(todos, escrito);
  if (o.entero) v.campo.placeholder = t("jvCompletoPh");
  const el = v.capa.querySelector<HTMLElement>(".jv-soy") as HTMLElement;
  const ops = el.querySelector<HTMLElement>(".jv-soy-ops") as HTMLElement, linea = el.querySelector<HTMLElement>(".jv-soy-linea") as HTMLElement;
  const boton = (cual: string): HTMLButtonElement => el.querySelector<HTMLButtonElement>(`[data-${cual}]`) as HTMLButtonElement;
  let nombres: readonly string[] = [], r = recordado(noche), abierta = false, quieta = false, pregunta = true, hay = false, llego = false;
  let deQuien: (nombre: string) => Clave | null = () => null;
  let movido = Number.NEGATIVE_INFINITY;
  const seMovio = (): void => void (movido = performance.now());
  /** Hace lo que pide un toque, si lo que se tocó ya estaba ahí. */
  const firme = (hacer: () => void) => (): void => {
    if (performance.now() - movido >= TOQUE_EN_CAMINO_MS) hacer();
  };
  /** Entre quiénes se busca: la lista, y quienes no están en ella y también se pueden buscar (`tambien`), como quien ya ganó. */
  const entre = (): readonly string[] => [...new Set([...nombres, ...(o.tambien?.().keys() ?? [])])];
  const claveDe = (n: string): Clave | null => deQuien(n) ?? o.tambien?.().get(n) ?? null;

  // Mientras la lista no llega vale lo que este celular recuerda: quien vuelve a entrar ve su nombre desde el principio. Con la lista ya
  // acá, quien no está en ella solo mira.
  const mio = (): string | null => (r?.nombre != null && (!llego || nombres.includes(r.nombre)) ? r.nombre : null);
  const estado = (): "pregunta" | "hola" | "mira" => (abierta ? "pregunta" : mio() !== null ? "hola" : r || !pregunta ? "mira" : "pregunta");
  const pintar = (): void => {
    // Quien ya ganó no está en la lista que sigue: en lugar de Buscarme tiene No soy yo, por si ese nombre no era el suyo. También con el
    // sorteo cortado, donde Buscarme queda a mano.
    const suyo = estado(), gano = suyo === "mira" && !!o.yaGano?.(), e = gano ? "hola" : suyo;
    if (el.dataset.estado !== e) el.dataset.estado = e;
    el.toggleAttribute("data-quieta", quieta && !gano);
  };
  const elegir = (nombre: string | null): void => {
    r = { noche, nombre };
    recordar(r);
    abierta = false;
    v.campo.value = "";
    v.campo.blur();
    v.dibujar();
    ofrecer();
    pintar();
    o.alElegir(nombre);
    o.alCambiar();
  };

  /** Quienes coinciden con lo escrito. Se arma de nuevo solo si cambió: el lector no lo vuelve a oír. */
  let ofrecido = "";
  function ofrecer(): void {
    const todos = entre(), escrito = v.campo.value.trim(), c = busca(todos, escrito), entero = porEntero(), completo = !entero || escribioEntero(escrito);
    // Sin la lista, entre quienes se busca son solo quienes ganaron: que no esté entre ellos no dice que falte en ella.
    const nadie = hay && nombres.length > 0 && (c.total === 0 || c.casi === true) && completo && escrito.length >= 3;
    const que = JSON.stringify([c.ofrecer, nadie && o.sePuedeArreglar() ? escrito : ""]);
    if (que !== ofrecido) {
      ofrecido = que;
      ops.replaceChildren(
        ...c.ofrecer.map((n) => {
          const b = nodo("button", "jv-soy-op"), fig = nodo("span", "vv-fig");
          b.type = "button";
          b.setAttribute("aria-label", t("jvEsteSoyYo").replace("{nombre}", () => n));
          ponerPersona(fig, claveDe(n), { lado: 69 });
          b.append(fig, nodo("b", "", n));
          b.addEventListener("click", firme(() => elegir(n)));
          return b;
        }),
      );
      if (nadie && o.sePuedeArreglar()) {
        const avisar = nodo("button", "vv-boton", t("listaAvisar"));
        avisar.type = "button";
        avisar.dataset.avisar = "";
        avisar.addEventListener("click", () => {
          void mandarTexto(mensajeDeAusencia(v.campo.value.trim())).then((como) => {
            if (como === "copy") linea.textContent = t("listaAvisarCopiado");
          });
        });
        ops.append(avisar);
      }
      for (const [i, x] of [...ops.children].entries()) void animar(x, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], 180, { delay: i * 40 });
    }
    const dice = escrito.length < 2 ? "" : !hay ? t("jvAbriendo") : !todos.length || (completo && !nombres.length && c.total === 0) ? t("vvArmando") : c.total === 0 ? t(!entero ? "jvNadie" : completo ? "jvNoAsi" : "jvCompleto") : c.total > OFRECER ? t("jvMuchos").replace("{n}", String(c.total)) : "";
    if (linea.textContent !== dice) linea.textContent = dice;
  }

  v.campo.addEventListener("input", ofrecer);
  // Con un solo nombre que coincide, la tecla de buscar del teclado lo elige.
  v.campo.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const c = busca(entre(), v.campo.value);
    if (c.total === 1 && !c.casi) elegir(c.ofrecer[0] as string);
  });
  boton("mirar").addEventListener("click", firme(() => elegir(null)));
  const abrir = (): void => {
    abierta = true;
    pintar();
    o.alCambiar();
    v.campo.focus();
  };
  const noSoy = (): void => {
    r = { noche, nombre: null };
    recordar(r);
    o.alElegir(null);
    abrir();
  };
  boton("otro").addEventListener("click", firme(noSoy));
  boton("buscar").addEventListener("click", firme(abrir));
  // Lo tocó antes de que esto bajara.
  if (v.quiereMirar() && !r) queueMicrotask(() => elegir(null));
  ofrecer();
  pintar();

  return {
    el,
    poner(n) {
      llego = true;
      if (n === nombres || (n.length === nombres.length && n.every((x, i) => x === nombres[i]))) return pintar();
      nombres = n;
      deQuien = o.claves(n);
      let puesta: string | null = "";
      v.dibujar((figura, escrito) => {
        // Con uno solo que coincide ya se sabe quién es.
        const c = busca(entre(), escrito), quien = c.total === 1 && !c.casi ? (c.ofrecer[0] ?? null) : null;
        if (quien !== puesta) ponerPersona(figura, (puesta = quien) === null ? null : claveDe(quien as string), { lado: 78 });
      });
      const antes = ofrecido, habia = ops.childElementCount;
      ofrecer();
      if (habia && antes !== ofrecido) seMovio();
      pintar();
    },
    encontrado: () => mio() !== null && !abierta,
    escribiendo: () => estado() === "pregunta" && (v.campo.value.trim() !== "" || document.activeElement === v.campo),
    preguntando: () => estado() === "pregunta" && v.capa.dataset.cara === "quien",
    soloSaludo(si) {
      quieta = si;
      pintar();
    },
    yo: mio,
    elegido: () => r?.nombre ?? null,
    seMovio,
    clave: (n) => deQuien(n) ?? clave(n),
    iguales: () => (mio() === null ? 0 : tocayos(nombres, mio() as string)),
    estado,
    abrir,
    noSoy,
    buscar: abrir,
    dejar() {
      abierta = false;
      pintar();
    },
    preguntar(si) {
      pregunta = si;
      pintar();
    },
    hayLista(si) {
      hay = si;
      ofrecer();
    },
  };
}
