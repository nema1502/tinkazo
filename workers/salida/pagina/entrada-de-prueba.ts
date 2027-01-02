/** La página con la red de prueba. Quién crea las cuentas lo pone el armado (`armar.mjs`). */
import { arrancar } from "./arrancar";
import { lugarDePrueba } from "./lugares";

declare const DESPLEGADOR_DE_PRUEBA: string;

arrancar(lugarDePrueba(DESPLEGADOR_DE_PRUEBA, location.origin));
