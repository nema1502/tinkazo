import { t } from "../i18n";
import { hojaDelEnlace, pizarraDeAhora } from "../juntos/sala";
import { app } from "../state";
import { network } from "../stellar/config";
import { leerEventos } from "../ui/eventos";
import { type ControlDeNombre, crearNombre } from "./campo";
import { cartelDeCuantos } from "./cuantos";
import { CAMBIO_EL_NOMBRE, direccion, nombreDe, seguir } from "./mio";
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

/**
 * Desde que se sella hasta que se cierra el resultado en grande no se ofrece nada nuevo (docs/ux.md, principio 9). La invitación también
 * se abre ahí, desde QR en vivo: entonces va la dirección que ya había, y nada para elegir.
 */
const enElMomento = (): boolean => !!document.querySelector(".pantalla, .espera") || (!!app.frozen && !app.drawn);

/** En invitar a mirar: cuántos entraron y el nombre, arriba de los botones. */
export function ponerEnInvitar(antesDe: Element): ParteDeLaNoche {
  const cuantos = cartelDeCuantos(t, pizarraDeAhora);
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    antesDe.before(...(dir ? [placaDe(dir, t("nomEntra"))] : []), cuantos.el);
    return { url: direccionDeLaNoche, controles: () => [], eligiendo: () => false, quitar: cuantos.quitar };
  }
  const nombre: ControlDeNombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento });
  antesDe.before(cuantos.el, nombre.el);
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
  if (caja.querySelector(".nom-cuantos")) return;
  let nombre: ControlDeNombre | null = null;
  const quitar = (): void => {
    cuantos.quitar();
    nombre?.quitar();
  };
  const cuantos = cartelDeCuantos(t, () => {
    if (sigue()) return pizarraDeAhora();
    quitar();
    return null;
  });
  const donde = caja.querySelector(".sala-qr-acciones");
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    if (dir) caja.insertBefore(placaDe(dir, t("nomEntra")), donde);
  } else {
    nombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento, alCambiar: () => sigue() && alCambiar(direccionDeLaNoche()) });
    caja.insertBefore(nombre.el, donde);
  }
  caja.insertBefore(cuantos.el, donde);
  alCambiar(direccionDeLaNoche());
}

/** El enlace de la noche es otro (el de antes ya no se podía escribir): el nombre va con él, y quien lo escribe no se entera. */
export async function seguirElEnlace(): Promise<void> {
  const e = hojaDelEnlace();
  if (e) await seguir(NOCHE, e);
  // También si no se pudo llevar: la pantalla deja de mostrar una dirección que ya no es de este enlace.
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_NOMBRE));
}
