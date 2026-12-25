/**
 * A qué pantalla de la ventana va cada respuesta del servicio (#849). Puro, como `estado.ts`, y aparte porque Tu cuenta no lo necesita: baja
 * con la ventana.
 */
import { loQueSigue, type Motivo, type Visto } from "./estado";

export type Pantalla =
  | "que" | "nombre" | "vuelta" | "espera" | "compuespera" | "celfin" | "volver" | "otracuenta" | "fuiyo" | "anulada" | "momento" | "mostrar" | "borrar" | "borrartodo" | "enapp"
  | "noseleyo" | "movida" | "otrodoc" | "cara" | "nofue" | "otronombre" | "vencido" | "menor" | "mitad" | "hoy" | "lleno" | "sinred" | "nosalio" | "entrar";

/** Lo que sabe este aparato, además de lo que dice el servicio. */
export interface DeEsteAparato {
  /** Fue a la página de Didit y ya volvió: lo que falta es el resultado. */
  volvio: boolean;
  /** Ya vio la fiesta. */
  fiesta: boolean;
  /** Es una compu: las fotos se sacan en el celular. */
  compu: boolean;
}

/** Los que no están hicieron todo bien y les faltó un paso, o son de los que no se conocen: `nofue` lo dice con las palabras del servicio. */
const DE_CADA_NO: Readonly<Partial<Record<Motivo, Pantalla>>> = { menor: "menor", vencido: "vencido", "otro-nombre": "otronombre", cara: "cara", "no-se-leyo": "noseleyo", movida: "movida", "otro-documento": "otrodoc" };

/** A qué pantalla va lo que contestó el servicio. */
export function pantallaDe(v: Visto, a: DeEsteAparato): Pantalla {
  // Quien ya eligió cómo se ve su nombre tuvo su fiesta, quizá en otro aparato: acá no se le cambia lo que eligió.
  if (v.estado === "lista" && v.nombre) return a.fiesta || v.mostrar !== null ? "mostrar" : "momento";
  const s = loQueSigue(v), aMedias = v.frenado ? "hoy" : "mitad";
  if (s?.estado === "esperando") return a.volvio ? "espera" : a.compu && s.enlace ? "compuespera" : aMedias;
  if (s?.estado === "volver") return "volver";
  if (s?.estado === "no") return s.motivo === "abandono" ? aMedias : (DE_CADA_NO[s.motivo] ?? "nofue");
  return v.frenado ? "hoy" : v.hay ? "que" : "lleno";
}
