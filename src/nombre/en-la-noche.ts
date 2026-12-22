import { t } from "../i18n";
import { hojaDelEnlace, pizarraDeAhora } from "../juntos/sala";
import { network } from "../stellar/config";
import { leerEventos } from "../ui/eventos";
import { type ControlDeNombre, crearNombre } from "./campo";
import { cartelDeCuantos } from "./cuantos";
import { CAMBIO_EL_NOMBRE, direccion, nombreDe, seguir } from "./mio";
import { enElMomento } from "./momento";
import { placaDe } from "./pieza";

/** El nombre y cuántos ya entraron, en las dos pantallas de la noche que se proyectan antes de sortear: invitar y la lista en grande. */
const NOCHE = "noche";

/** Cómo se llama lo de hoy: el último evento de Mis sorteos, si hay alguno. */
const nombreDelEvento = (): string => leerEventos(network.name).at(-1)?.nombre ?? "";

/** La dirección con nombre del enlace de la noche, o null. */
export function direccionDeLaNoche(): string | null {
  const m = nombreDe(NOCHE, hojaDelEnlace()?.id);
  return m ? direccion(m.dir) : null;
}

export interface ParteDeLaNoche {
  url: () => string | null;
  /** Lo que se puede tocar, en orden: la invitación lleva el foco. */
  controles: () => HTMLElement[];
  eligiendo: () => boolean;
  quitar: () => void;
}

/** En invitar a mirar: cuántos entraron y el nombre, en el lugar que esa pantalla les guardó arriba de los botones. */
export function ponerEnInvitar(lugar: Element): ParteDeLaNoche {
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    if (dir) lugar.append(placaDe(dir, t("nomEntra")));
    return { url: direccionDeLaNoche, controles: () => [], eligiendo: () => false, quitar: () => undefined };
  }
  const cuantos = cartelDeCuantos(t, pizarraDeAhora);
  const nombre: ControlDeNombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento });
  lugar.append(cuantos.el, nombre.el);
  return {
    url: nombre.url,
    eligiendo: nombre.eligiendo,
    controles: () => [...nombre.el.querySelectorAll<HTMLElement>("button:not(:disabled), input, a[href]")],
    quitar: () => {
      cuantos.quitar();
      nombre.quitar();
    },
  };
}

/**
 * En la lista en grande, debajo del QR: lo mismo que en la invitación. En la pantalla del mundo se llega a mandar por acá. `sigue`: si
 * esa pantalla está abierta. `alCambiar`: la dirección que hay que mandar desde ahora, o null si no lleva nombre.
 */
export function ponerEnLaLista(caja: Element, sigue: () => boolean, alCambiar: (url: string | null) => void): void {
  // El enlace de la noche cambió con la lista abierta: esto ya está puesto, y se pone al día solo (`seguirElEnlace`).
  if (caja.querySelector(".nom-cuantos, .nom-placa")) return;
  const donde = caja.querySelector(".sala-qr-acciones");
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    if (dir) caja.insertBefore(placaDe(dir, t("nomEntra")), donde);
  } else {
    const nombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento, alCambiar: () => sigue() && alCambiar(direccionDeLaNoche()) });
    const cuantos = cartelDeCuantos(t, () => {
      if (sigue()) return pizarraDeAhora();
      cuantos.quitar();
      nombre.quitar();
      return null;
    });
    caja.insertBefore(nombre.el, donde);
    caja.insertBefore(cuantos.el, donde);
  }
  alCambiar(direccionDeLaNoche());
}

/** El enlace de la noche es otro (el de antes ya no se podía escribir): el nombre va con él, y quien lo escribe no se entera. */
export async function seguirElEnlace(): Promise<void> {
  const e = hojaDelEnlace();
  if (e) await seguir(NOCHE, e);
  // También si no se pudo llevar: la pantalla deja de mostrar una dirección que ya no es de este enlace.
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_NOMBRE));
}
