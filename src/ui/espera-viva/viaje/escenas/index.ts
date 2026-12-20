/**
 * Las escenas hechas del viaje (#626). En la tanda 1 van todas en el mismo trozo: se usan las seis (el lazo de cinco más
 * la llegada) y juntas comprimen mejor. Para sumar una, alcanza con su archivo, su línea acá y su id en `HECHAS`.
 */

import type { EscenaId } from "../ruta";
import { CARRETON } from "./carreton";
import { COMPARSA } from "./comparsa";
import { CORDILLERA } from "./cordillera";
import { FIESTA } from "./fiesta";
import type { Escena } from "./kit";
import { PATIO } from "./patio";
import { TOBOROCHI } from "./toborochi";

export type { Escena } from "./kit";

export const ESCENAS: Readonly<Partial<Record<EscenaId, Escena>>> = {
  carreton: CARRETON,
  toborochi: TOBOROCHI,
  comparsa: COMPARSA,
  cordillera: CORDILLERA,
  patio: PATIO,
  fiesta: FIESTA,
};
