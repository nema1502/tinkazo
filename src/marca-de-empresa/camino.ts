import type { ColorDeCampana } from "../campana/modelo";
import type { LogoDelFormulario, NumeroDePaso } from "../campana/crear/estado";

/**
 * El camino de una empresa hasta tener su código: cuatro paradas en lugar de los seis pasos del formulario. Acá solo se decide qué está
 * hecho y qué sigue, sin dibujar nada. Lo hecho no se anota aparte: sale de lo que le falta al formulario guardado, así una fecha que ya
 * pasó vuelve a pedirse sola. Pedir que te sigan y las bases no son paradas: no hacen falta para tener el código y se abren desde la última.
 */
export const ESTACIONES = ["marca", "premio", "cuando", "codigo"] as const;
export type Estacion = (typeof ESTACIONES)[number];

const PASO: Readonly<Record<Estacion, NumeroDePaso>> = { marca: 1, premio: 2, cuando: 3, codigo: 6 };
export const pasoDe = (e: Estacion): NumeroDePaso => PASO[e];
export const estacionDe = (paso: NumeroDePaso): Estacion => ESTACIONES.find((e) => PASO[e] === paso) ?? "codigo";
/** Los dos pasos que se abren desde la última parada y vuelven a ella. */
export const esAparte = (paso: NumeroDePaso): boolean => paso === 4 || paso === 5;

export interface Avance {
  hechas: readonly Estacion[];
  /** La única que se puede hacer ahora. */
  sigue: Estacion;
}

/**
 * Cuánto pone la empresa, ya escrito: lo de organizar (`servicio`), siempre igual, y el `total` desde que se sabe el premio. Antes de
 * elegir de cuánto es un premio en dólares trae `envio`, lo de mandar cada uno.
 */
export interface LoQueCuesta {
  servicio: string;
  total?: string;
  envio?: string;
}

/** Lo que el mapa sabe de la campaña que se arma. */
export interface EstadoDelCamino extends Avance {
  nombre: string;
  logo: LogoDelFormulario | null;
  color: ColorDeCampana | null;
  /** Lo que ya se eligió en cada parada, para leerlo en el mapa. */
  dice: Partial<Record<Estacion, string>>;
  cuesta: LoQueCuesta | null;
  /** La empresa organiza con su cuenta de Tinkazo y el premio en mano: no paga nada, y ninguna parada habla de plata. */
  gratis?: true;
}

/** `falta` dice si a un paso del formulario le falta algo. `abierta`: la campaña ya se abrió y el código existe. */
export function avanceDe(falta: (paso: NumeroDePaso) => boolean, abierta = false): Avance {
  if (abierta) return { hechas: ESTACIONES, sigue: "codigo" };
  const hechas = ESTACIONES.filter((e) => e !== "codigo" && !falta(PASO[e]));
  return { hechas, sigue: ESTACIONES.find((e) => !hechas.includes(e)) ?? "codigo" };
}

/** A una parada hecha se vuelve cuando se quiera, y a la que sigue se entra. Las de más adelante esperan su turno. */
export const sePuedeEntrar = (a: Avance, e: Estacion): boolean => a.hechas.includes(e) || a.sigue === e;
