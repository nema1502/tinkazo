import { sinGrabar } from "../../ensayo-modo";
import { getLang, t } from "../../i18n";
import { figuraSvg } from "../../personajes/svg";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { comprobanteDeAhora, habraNoEsta, newDraw, quedanSinMostrar, verDeNuevoElLugar } from "../draw";
import { alTocarAusente, botonAusente } from "../resultado-ganadores";
import { ts } from "../show/textos";
import { quienPuedeVolver, volvio, type Salida } from "./noche";
import { boton, dibujar, nodo } from "./piezas";
import { ponerEntero } from "./retratos";
import { tx } from "./textos";
import { crearVentana, type Ventana } from "./ventana";

/**
 * A quién le tocó (#773): la persona con su premio en alto y lo que se puede hacer con ella. Verlo de nuevo, Mandar, Comprobar, No
 * está y, si fue reemplazada, Volvió, que pregunta antes porque le saca el premio a quien lo tiene. Cada cosa la hace lo que ya existe: el juego de siempre, Compartir, el comprobante y No está,
 * con su misma pregunta en el mismo lugar. Cómo va el guardado se lee acá, corto, de la misma línea de la página (`#grab-estado`).
 */
export interface Persona {
  ventana: Ventana;
  abrir(s: Salida): void;
  /** Vuelve a mirar lo que cambió con la ventana abierta. */
  pintar(todas: readonly Salida[]): void;
  soltar(): void;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
/**
 * Con su premio en alto. Mientras llega su muñeco dorado, y donde no hay 3D, su premio va solo y en grande: a quien ganó no se lo ve
 * primero dibujado de otra manera. En el stand no hay premio, y ahí sí va su figura.
 */
export function conSuPremio(s: Salida, nivel: "chico" | "grande", clase: string): HTMLElement {
  const caja = nodo("span", `${clase} mu-${nivel}`), figura = nodo("span", "mu-fig"), cosa = nodo("span", "mu-cosa");
  caja.setAttribute("aria-hidden", "true");
  if (document.body.dataset.stand === "1") dibujar(figura, figuraSvg(s.quien?.clave ?? null, nivel, "gana"));
  ponerEntero(figura, s.quien?.clave ?? null, { pose: "gana", lado: nivel === "grande" ? 330 : 168, oro: true, recien: true });
  dibujar(cosa, premioSvg(s.premio.trim() ? cualPremio(s.premio, getLang()) : "sorpresa"));
  caja.append(figura, cosa);
  return caja;
}

/** Una pregunta en el lugar del botón que la abre (`caja` lo tiene adentro), con el foco en Cancelar: dos toques seguidos no pierden nada. */
export function preguntarAca(caja: HTMLElement, b: HTMLButtonElement, dice: string, alSi: () => void): void {
  const si = boton("ausente-btn si", "", `${b.id}-si`), no = boton("ausente-btn");
  si.textContent = tx("volvioSi");
  no.textContent = t("ausenteNo");
  si.addEventListener("click", alSi);
  no.addEventListener("click", () => {
    caja.classList.remove("mu-pregunta");
    caja.replaceChildren(b);
    b.focus({ preventScroll: true });
  });
  caja.classList.add("mu-pregunta");
  caja.replaceChildren(nodo("p", "ausente-q", dice), si, no);
  no.focus({ preventScroll: true });
  caja.scrollIntoView?.({ block: "nearest" });
}

/** El panel para pagar los premios está puesto (`../pagos-resultado.ts`). */
const hayPagos = (): boolean => {
  const caja = $("pagos-box");
  return caja !== null && caja.style.display !== "none";
};

/** Lo que se dice corto del guardado, por cómo va. Lo que falta hacer se dice al lado de la tecla. */
const cortos: Readonly<Record<string, string>> = { guardando: "grabGuardando", guardado: "grabGuardado" };

export function montarPersona(hoja: HTMLElement, op: { mandar: () => void }): Persona {
  const ventana = crearVentana("mundo-persona", "imgGano", { vuelve: "mundo-sigue" });
  const quien = nodo("div", "mu-quien"), nombre = nodo("p", "mu-quien-n"), premio = nodo("p", "mu-quien-p"), nota = nodo("p", "mu-quien-e"), hacer = nodo("div", "mu-azulejos");
  nota.setAttribute("role", "status");
  ventana.cuerpo.append(quien, nombre, premio, nota, hacer);
  hoja.append(ventana.caja);
  let esta: Salida | null = null, pintada = "";

  const azulejo = (id: string, ico: string, dice: string, alTocar: () => void): HTMLButtonElement => {
    const b = boton("mu-azulejo", ico, id);
    b.append(nodo("b", "", dice));
    b.addEventListener("click", alTocar);
    return b;
  };
  /** Cierra y sigue en el mismo toque: lo que se abre después pide la pantalla completa o una ventana. */
  const cerrarY = (f: () => void) => (): void => {
    void ventana.cerrar(true);
    f();
  };

  function pintar(): void {
    const s = esta;
    if (!s?.quien) return;
    // Un ejemplo no se guarda: no hay nada que comprobar ni que mandar.
    const { lugar } = s, ejemplo = sinGrabar(), enlace = ejemplo ? "" : s.anterior ? s.enlace : comprobanteDeAhora();
    const sePuedeMandar = !ejemplo && !s.anterior && $("btn-proof")?.style.display !== "none" && !($("btn-proof") as HTMLButtonElement | null)?.disabled;
    const seFue = !ejemplo && !s.anterior && document.querySelector(`#winner-cards .ausente[data-k="${lugar}"]`) !== null;
    // Con un premio que se paga desde acá no se ofrece: a quien reemplazó ya se le pudo haber pagado, y se pagaría dos veces. Con
    // premios del reemplazo por salir tampoco: hasta mostrarlos su resultado no se suelta (`newDraw`).
    const vuelve = !hayPagos() && !quedanSinMostrar() && !s.anterior && s.enLugarDe && s.enLugarDe === quienPuedeVolver() ? s.enLugarDe : "";
    const estado = s.anterior ? "" : ($("grab-estado")?.style.display !== "none" && cortos[$("grab-estado")?.dataset.grabacion ?? ""]) || "";
    const faltan = !ejemplo && !s.anterior && !sePuedeMandar && $("btn-again-sin")?.classList.contains("primary") === true;
    const dice = [estado ? tx(estado) : "", faltan ? tx(habraNoEsta() ? "todosSalenNoEsta" : "todosSalen") : ""].filter(Boolean).join(". ");
    if (nota.textContent !== dice) nota.textContent = dice;
    // Lo que se guarda cambia solo: los botones no se tocan por eso, ni pierden el foco.
    const ahora = JSON.stringify([getLang(), s.quien.nombre, s.premio, lugar, s.anterior, enlace, sePuedeMandar, seFue, vuelve]);
    if (ahora === pintada) return;
    pintada = ahora;
    quien.replaceChildren(conSuPremio(s, "grande", "mu-levanta"));
    nombre.textContent = s.quien.nombre;
    const cual = [s.premio, s.de > 1 && !s.anterior ? ts("cual", { n: s.va, total: s.de }) : ""].filter(Boolean).join(", ");
    premio.textContent = [cual, s.enLugarDe ? ts("enLugarDe", { nombre: s.enLugarDe }) : ""].filter(Boolean).join(". ");
    hacer.replaceChildren();
    if (!s.anterior) hacer.append(azulejo("mundo-de-nuevo", "ver", tx("deNuevo"), cerrarY(() => verDeNuevoElLugar(lugar))));
    if (sePuedeMandar) hacer.append(azulejo("mundo-persona-mandar", "compartir", t("cmpMandar"), cerrarY(op.mandar)));
    if (enlace) {
      const a = nodo("a", "mu-azulejo");
      a.id = "mundo-comprobar";
      a.dataset.ico = "registro";
      a.href = enlace;
      a.target = "_blank";
      a.rel = "noopener";
      a.append(nodo("b", "", tx("comprobar")));
      hacer.append(a);
    }
    if (vuelve) hacer.append(siVolvio(vuelve, s.quien.nombre));
    if (seFue) hacer.append(noEsta(lugar));
  }

  /** Volvió, con su pregunta en el mismo lugar: quien está a la vista se queda sin el premio. */
  function siVolvio(nombre: string, tiene: string): HTMLElement {
    const caja = nodo("div", "mu-ausente"), b = azulejo("mundo-volvio", "volver", tx("volvio", { nombre }), () => {
      preguntarAca(caja, b, tx("volvioPregunta", { nombre, otro: tiene }), cerrarY(() => { if (!hayPagos()) volvio(); }));
    });
    caja.append(b);
    return caja;
  }

  /** No está, con su pregunta en el mismo lugar, como en la página y en la escena de quien ganó. */
  function noEsta(k: number): HTMLElement {
    const caja = nodo("div", "ausente mu-ausente");
    caja.dataset.k = String(k);
    const poner = (): void => {
      dibujar(caja, botonAusente(k, true));
      const b = caja.querySelector("button");
      if (b) b.dataset.ico = "persona";
    };
    poner();
    caja.addEventListener("click", (e) => {
      alTocarAusente(e, (cual) => {
        void ventana.cerrar(true);
        newDraw("ausente", cual);
      });
      const pregunta = caja.querySelector("[data-ausente-si]") !== null;
      caja.classList.toggle("mu-pregunta", pregunta);
      if (!pregunta && caja.isConnected) {
        poner();
        caja.querySelector("button")?.focus({ preventScroll: true });
      }
      // La pregunta ocupa más que el botón: que se vea entera, con sus dos respuestas.
      if (pregunta) caja.scrollIntoView?.({ block: "nearest" });
    });
    return caja;
  }

  return {
    ventana,
    abrir(s) {
      esta = s;
      pintada = "";
      pintar();
      ventana.abrir();
    },
    pintar(todas) {
      if (!ventana.abierta() || !esta) return;
      const sigue = todas.find((x) => x.lugar === esta?.lugar && x.anterior === esta.anterior && x.quien?.nombre === esta.quien?.nombre);
      if (!sigue) return void ventana.cerrar(true);
      esta = sigue;
      pintar();
    },
    soltar: () => ventana.caja.remove(),
  };
}
