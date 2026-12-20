/**
 * Con el ingreso propio (#557): quien está adentro entró con el Google de Tinkazo, sin billetera. Su sesión es una clave (`tk:`), no
 * una cuenta de la red, y no firma nada: lo que la cuenta del proveedor firmaría y pagaría (grabar el sorteo) lo hace solo el servicio.
 *
 * Lo leen, detrás del literal de `VITE_INGRESO_PROPIO`, los lugares que deciden quién graba el sorteo (`llave-grabar.ts`,
 * `grabar-sorteo.ts`, `sorteo-del-servicio.ts` y `draw.ts`): sin la bandera nadie lo usa y el armado no lo lleva. No importa la página
 * (`wallet-ui.ts` le pasa cómo leer la sesión y la billetera al bajar) ni nada de `src/ingreso/`, que solo viaja con la herramienta.
 *
 * Sin imports: con uno a la billetera (`wallet-lite.ts`), que el armado no puede dar por quieto, este archivo quedaba como un trozo
 * propio también sin la bandera, y la herramienta lo precargaba.
 */

type SesionDeLaPagina = { label: string; address: string } | null;

let laSesion: () => SesionDeLaPagina = () => null;
let laBilletera: () => unknown = () => null;

/** Cómo leer la sesión de la página y la billetera activa. Lo pone `wallet-ui.ts` al bajar. */
export function mirarLaSesionCon(f: () => SesionDeLaPagina, billetera: () => unknown = () => null): void {
  laSesion = f;
  laBilletera = billetera;
}

/** Si quien está adentro es la sesión del ingreso propio, sin ninguna billetera que firme. Nunca lanza. */
export function conLaSesionPropiaSinBilletera(): boolean {
  try {
    if (laBilletera()) return false;
    const s = laSesion();
    return !!s && s.label === "Tinkazo" && /^tk:[0-9a-f]{64}$/.test(s.address);
  } catch {
    return false;
  }
}
