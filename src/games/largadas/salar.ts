import type { Edicion } from "../llamas/carrera-edicion";
import { LUZ_SALAR } from "../llamas/carrera-salar";
import { crearMundoDelSalar } from "../llamas/carrera-salar-3d";
import { abrigado } from "../tres/gente/abrigo";
import * as carrera from "./carrera";
import type { ArmarLargada } from "./tipos";

/**
 * La largada de la carrera de noche: la de la carrera, con las llamas en los mismos lugares, en el Salar. Toma de la edición lo que se ve en 3D y nada
 * más: con la edición entera (`carrera-salar-edicion.ts`) bajaban también su música y su dibujo en dos dimensiones.
 */
const EDICION: Edicion = { luz: LUZ_SALAR, vestuario: abrigado, mundo3D: crearMundoDelSalar };

export const largada: ArmarLargada = carrera.largadaDe(EDICION);
export const antes = (nombres: readonly string[]): Promise<void> => carrera.antes(nombres, abrigado);
