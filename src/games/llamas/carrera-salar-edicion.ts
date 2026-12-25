import "../../sonidos/noche-del-salar";
import { abrigado } from "../tres/gente/abrigo";
import type { Edicion } from "./carrera-edicion";
import { LUZ_SALAR, TEXTOS_SALAR } from "./carrera-salar";
import { crearSalar2D } from "./carrera-salar-2d";
import { crearMundoDelSalar } from "./carrera-salar-3d";

/** La carrera de noche: la edición del Salar de Uyuni. */
export const EDICION_SALAR: Edicion = {
  luz: LUZ_SALAR,
  textos: TEXTOS_SALAR,
  vestuario: abrigado,
  mundo3D: crearMundoDelSalar,
  mundo2D: crearSalar2D,
};
