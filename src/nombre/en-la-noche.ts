import { enPausa, eventoEnUso, loAnotado } from "../evento-ahora/cual";
import { getLang, t } from "../i18n";
import { hojaDelEnlace, pizarraDeAhora } from "../juntos/sala";
import { network } from "../stellar/config";
import { aSorteoDelEvento, leerEventos } from "../ui/eventos";
import { CAMBIO_EL_NOMBRE } from "./bandera";
import { type ControlDeNombre, crearNombre } from "./campo";
import { cartelDeCuantos } from "./cuantos";
import { anotado, deQueEs, direccion, llevarSinFalta, nombreDe, seguir } from "./mio";
import { enElMomento } from "./momento";
import { placaDe } from "./pieza";
import { proponer } from "./reglas";

/** El nombre y cuántos ya entraron, en las dos pantallas de la noche que se proyectan antes de sortear: invitar y la lista en grande. */
const NOCHE = "noche";

/** Lo que dura una noche. Un evento con su último sorteo de antes es otro, y su nombre no se propone para este. */
const DURA_S = 12 * 60 * 60;
let deHoy = "";
/** Si la dirección de ese nombre ya abre los sorteos del evento (#854), la del vivo se propone distinta: una no le saca la suya a la otra. */
const paraElVivo = (nombre: string): string => (deQueEs(proponer(nombre))?.startsWith("evento:") ? `${nombre} ${getLang() === "es" ? "en vivo" : "live"}` : nombre);
/**
 * Cómo se llama lo de hoy: el evento que se está usando en la herramienta o, sin uno, el último de Mis sorteos, si todavía no tiene sorteos o
 * si el último es de hoy. El que se empezó en la herramienta otro día y quedó vacío no se propone.
 */
async function buscarElDeHoy(): Promise<void> {
  const enUso = eventoEnUso(), { ahora, antes } = loAnotado(), deOtroDia = [ahora, antes].filter((e) => e && enPausa(e)).map((e) => e?.id);
  if (enUso) return void (deHoy = paraElVivo(enUso.nombre));
  const ev = leerEventos(network.name).filter((e) => e.sorteos.length > 0 || !deOtroDia.includes(e.id)).at(-1);
  const ultimo = ev?.sorteos.at(-1);
  const sorteo = ultimo ? await aSorteoDelEvento(ultimo.enlace, ultimo.ganadores) : null;
  deHoy = ev && (!ultimo || Math.abs(Date.now() / 1000 - (sorteo?.sealedAt ?? 0)) < DURA_S) ? paraElVivo(ev.nombre) : "";
}
const nombreDelEvento = (): string => deHoy;

/** La dirección con nombre del enlace de la noche, o null. */
export function direccionDeLaNoche(): string | null {
  const m = nombreDe(NOCHE, hojaDelEnlace()?.id);
  return m ? direccion(m.dir) : null;
}

/** Cada cuánto se afirma el nombre con la pantalla abierta: lo que el servicio recuerda de cada conexión dura una hora. */
export const AFIRMAR_CADA_MS = 10 * 60_000;
/**
 * Al abrir una de las dos pantallas, y cada tanto mientras sigue abierta, se le dice al servicio que el nombre lleva a esta noche. Si había
 * quedado sin llegar, llega. Si ya no es suyo, se sabe antes de mandarlo. Y como esta pantalla está en el mismo wifi que la sala, desde ahí
 * va a seguir abriendo aunque alguien gaste los intentos de esa conexión probando nombres. En la pantalla no se nota.
 */
function afirmarElNombre(sigue: () => boolean): () => void {
  let reloj = 0;
  const ir = (): void => {
    if (!sigue()) return window.clearInterval(reloj);
    const e = hojaDelEnlace();
    const m = anotado(NOCHE);
    if (e && m && (m.enlace === e.id || m.falta === e.id)) void seguir(NOCHE, e);
  };
  reloj = window.setInterval(ir, AFIRMAR_CADA_MS);
  ir();
  return () => window.clearInterval(reloj);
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
  const parar = afirmarElNombre(() => true);
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    if (dir) lugar.append(placaDe(dir, t("nomEntra")));
    return { url: direccionDeLaNoche, controles: () => [], eligiendo: () => false, quitar: parar };
  }
  void buscarElDeHoy();
  const cuantos = cartelDeCuantos(t, pizarraDeAhora);
  const nombre: ControlDeNombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento });
  lugar.append(cuantos.el, nombre.el);
  return {
    url: nombre.url,
    eligiendo: nombre.eligiendo,
    controles: () => [...nombre.el.querySelectorAll<HTMLElement>("button:not(:disabled), input, a[href]")],
    quitar: () => {
      parar();
      cuantos.quitar();
      nombre.quitar();
    },
  };
}

/**
 * En la lista en grande, arriba y al costado del título: lo mismo que en la invitación, sin sacarle lugar al QR, que se escanea desde las
 * sillas. En la pantalla del mundo se llega a mandar por acá. `sigue`: si esa pantalla está abierta. `alCambiar`: la dirección que hay que
 * mandar desde ahora, o null si no lleva nombre.
 */
export function ponerEnLaLista(caja: Element, sigue: () => boolean, alCambiar: (url: string | null) => void): void {
  // El enlace de la noche cambió con la lista abierta: esto ya está puesto, y se pone al día solo (`seguirElEnlace`).
  if (caja.querySelector(".nom-cuantos, .nom-placa")) return;
  afirmarElNombre(sigue);
  if (enElMomento()) {
    const dir = nombreDe(NOCHE, hojaDelEnlace()?.id)?.dir;
    if (dir) caja.append(placaDe(dir, t("nomEntra")));
  } else {
    void buscarElDeHoy();
    const nombre = crearNombre({ de: NOCHE, tx: t, enlace: async () => hojaDelEnlace(), id: () => hojaDelEnlace()?.id, sugerido: nombreDelEvento, alCambiar: () => sigue() && alCambiar(direccionDeLaNoche()) });
    const cuantos = cartelDeCuantos(t, () => {
      if (sigue()) return pizarraDeAhora();
      cuantos.quitar();
      nombre.quitar();
      return null;
    });
    caja.append(nombre.el, cuantos.el);
  }
  alCambiar(direccionDeLaNoche());
}

/**
 * El enlace de la noche es otro (el de antes ya no se podía escribir): el nombre va con él, y quien lo escribe no se entera. Mientras no
 * llega, la pantalla no muestra una dirección que todavía no es de este enlace. Si no hay red, prueba otra vez sola.
 */
export async function seguirElEnlace(): Promise<void> {
  const e = hojaDelEnlace();
  document.dispatchEvent(new CustomEvent(CAMBIO_EL_NOMBRE));
  if (e) await llevarSinFalta(NOCHE, e);
}
