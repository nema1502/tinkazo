import type { PerfilMusica } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import { perfilDeRitmo } from "./partitura";
import { TABLAS } from "./tablas";

/** Los ocho ritmos, listos para el secuenciador. Baja con `import()` desde `eleccion.ts`, y con la página de escucha. */
export const PERFILES = Object.fromEntries(RITMOS.map((r) => [r, perfilDeRitmo(TABLAS[r])])) as Readonly<Record<RitmoId, PerfilMusica>>;
