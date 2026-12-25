import { despierta } from "./personajes/despierta";
import { clave } from "./personajes/clave";
import { cuandoSePuede, pedirRetratos } from "./personajes/retrato";
import { archivoDe, ELENCO, LADO_DEL_ELENCO } from "./ingreso/escena/elenco-datos";

/**
 * Hace las imágenes de la gente que se turna en la ventana de entrar (`src/ingreso/escena/elenco-datos.ts`). Solo para desarrollo: el build del
 * sitio no la incluye. La abre `scripts/entrada-a-imagen.mjs`.
 */
cuandoSePuede(() => true, () => true);

async function todos(): Promise<[archivo: string, imagen: string][]> {
  const salida: [string, string][] = [];
  for (const [i, nombre] of ELENCO.entries()) {
    const c = clave(nombre);
    if (!c) throw new Error(`${nombre} no tiene clave`);
    const [r] = await pedirRetratos([c], { vista: "entero", pose: "saluda", hora: despierta(c), lado: LADO_DEL_ELENCO, ya: true });
    if (!r) throw new Error(`no salió ${nombre}`);
    salida.push([archivoDe(i), r.toDataURL("image/webp", 0.8)]);
  }
  return salida;
}
Object.assign(window, { muestraEntrada: { todos } });
