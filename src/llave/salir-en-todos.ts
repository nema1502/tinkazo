/**
 * Salir en todos (#754), al final de Tus aparatos: cierra las sesiones de la persona en todos lados, también la de acá. Pregunta una vez, y
 * recién cuando el servicio contestó que sí sale de esta página por el mismo camino del Salir de siempre: si no contestó, acá no cambia
 * nada, lo dice y deja probar de nuevo. No saca ninguna llave: un aparato perdido se saca de la lista, y la línea lo dice. Tampoco cierra la
 * cuenta de los dólares de los otros aparatos, ni las sesiones del otro modo, y por eso nombra el modo y no promete más.
 */
import { avisarError } from "../errores/aviso";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { CODIGO_DEL_FALLO } from "./fallos";
import type { RespuestaDelPortero } from "./portero-llave";
import type { ClaveDeLaLlave } from "./textos";

export interface LoDeSalirEnTodos {
  tx: (clave: ClaveDeLaLlave) => string;
  /** Oficial o Prueba: las sesiones que se cierran son las de este modo. */
  modo: string;
  /** La sesión del servicio en esta pestaña, o null. */
  sesion: () => string | null;
  /** Quién está adentro. */
  persona: () => string | null;
  cerrar: (sesion: string) => Promise<RespuestaDelPortero<"cerrar-sesiones">>;
  enElMomento: () => boolean;
  /** El Salir de siempre, sin volver a preguntar. */
  salir: () => void;
  /** Con eso se borra de este aparato una lista que se estaba armando (#744): lo dice esta pregunta, que es la única. */
  borraLista: () => boolean;
  /** Ya no se puede desde acá (el sorteo empezó, o la sesión se cortó desde otro lado): la lista se vuelve a leer. */
  releer: () => void;
}

/** Lo pone al final de `lugar`, escondido. Devuelve cómo mostrarlo cuando se sabe que se puede. */
export function ponerSalirEnTodos(lugar: HTMLElement, o: LoDeSalirEnTodos): (seVe: boolean) => void {
  const doc = lugar.ownerDocument;
  const boton = (clase: string, alTocar: () => void): HTMLButtonElement => {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = clase;
    b.addEventListener("click", alTocar);
    return b;
  };
  const caja = doc.createElement("div");
  caja.className = "ll-salir-todos";
  caja.hidden = true;
  const linea = doc.createElement("p");
  linea.tabIndex = -1;
  const no = boton("mini ghost ll-salir-no", () => {
    pintar("quieto");
    abrir.focus({ preventScroll: true });
  });
  const si = boton("mini solid ll-salir-si", () => void salir());
  const abrir = boton("ll-salir-abrir", () => {
    if (o.enElMomento()) return o.releer();
    pintar("pregunta");
    mostrar();
  });
  caja.append(linea, no, si, abrir);
  lugar.append(caja);

  /** La sesión con que se pidió y no se supo si salió: al repetir, que ya esté cortada es que sí había salido. */
  let sinSaber: string | null = null;
  let corriendo = false;

  function pintar(que: "quieto" | "pregunta" | "corre" | "fallo"): void {
    corriendo = que === "corre";
    abrir.hidden = que !== "quieto";
    for (const x of [linea, si]) x.hidden = que === "quieto";
    no.hidden = que === "quieto" || corriendo;
    abrir.textContent = o.tx("llSalirTodos");
    no.textContent = o.tx("llAhoraNo");
    si.textContent = o.tx(corriendo ? "llP0aEspera" : que === "fallo" ? "llProbarDeNuevo" : "llSalirTodos");
    // Ocupado y no apagado: apagado perdería el foco de quien usa el teclado.
    si.setAttribute("aria-busy", String(corriendo));
    si.setAttribute("aria-disabled", String(corriendo));
    if (!corriendo) linea.textContent = que === "fallo" ? `${o.tx("llF3Titulo")}. ${o.tx("llF3Linea")}` : o.tx("llSalirTodosLinea").replace("{modo}", o.modo).replace("{lista}", o.borraLista() ? ` ${o.tx("llSalirTodosLista")}` : "");
  }

  /** La línea se oye, y con sus botones queda a la vista entera: en un celular chico nacen debajo del borde de la lista. */
  function mostrar(): void {
    linea.focus({ preventScroll: true });
    traer();
  }
  function traer(): void {
    if (!linea.hidden) caja.scrollIntoView?.({ block: "nearest" });
  }
  // El código del error se agrega solo un momento después (`avisarError`) y empuja los botones.
  const Medidor = doc.defaultView?.ResizeObserver;
  if (Medidor) new Medidor(traer).observe(caja);

  async function salir(): Promise<void> {
    if (corriendo) return;
    const sesion = o.sesion() ?? sinSaber;
    if (o.enElMomento() || sesion === null) {
      pintar("quieto");
      return o.releer();
    }
    const quien = o.persona();
    pintar("corre");
    const r = await o.cerrar(sesion).catch((): null => null);
    // Mientras tanto salió, o entró otra persona: lo de acá ya no es de quien lo pidió.
    if (o.persona() !== quien) return;
    const cortada = r?.tipo === "error" && r.motivo === "sesion";
    if (r?.tipo === "ok" || (cortada && sinSaber === sesion)) {
      if (!o.enElMomento()) return o.salir();
      // Cerró Tu cuenta y tocó Sellar con el pedido en camino: salir ahora soltaría su sorteo. Sale cuando termine, si sigue siendo la misma.
      alSalirDelMomento(o.enElMomento, () => {
        if (o.persona() === quien) o.salir();
      });
      return;
    }
    if (cortada) {
      pintar("quieto");
      return o.releer();
    }
    sinSaber = sesion;
    pintar("fallo");
    if (CODIGO_DEL_FALLO.F3) avisarError(CODIGO_DEL_FALLO.F3, "cuenta", undefined, linea);
    mostrar();
  }

  pintar("quieto");
  return (seVe) => {
    if (corriendo) return;
    // Se va con el foco adentro: queda en la lista.
    if (!seVe && caja.contains(doc.activeElement)) lugar.querySelector<HTMLElement>(".ll-aparatos")?.focus({ preventScroll: true });
    caja.hidden = !seVe;
  };
}
