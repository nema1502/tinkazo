import { achicarLogo, blobDeLogo, depsDelNavegador } from "../campana/crear/logo";
import type { Campana } from "../campana/modelo";
import { validarLogo } from "../logo";
import { guardarParaUnSorteo } from "../logo-guardado";

/**
 * Deja listo el logo de la empresa para el sorteo de su campaña y devuelve su huella, o nada si no tiene o no se puede abrir: el sorteo
 * sigue igual, sin logo. Se hace al pasar la lista, con tiempo, y no al sellar.
 *
 * Uno claro viaja en la campaña sobre su placa de noche, que lo hace más grande que lo que entra en el sorteo: ese se achica.
 */
export async function logoParaElSorteo(c: Campana): Promise<string | undefined> {
  try {
    const suyo = c.empresa.logo;
    if (!suyo) return undefined;
    let leido = validarLogo({ t: suyo.tipo, b: suyo.datos });
    if (!leido) {
      const archivo = blobDeLogo(suyo as Parameters<typeof blobDeLogo>[0]), chico = archivo && (await achicarLogo(archivo, depsDelNavegador()));
      leido = chico && validarLogo({ t: chico.tipo, b: chico.datos });
    }
    return leido ? guardarParaUnSorteo(leido) : undefined;
  } catch {
    return undefined;
  }
}
