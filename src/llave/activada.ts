/**
 * Quién ya tiene activada su cuenta del proveedor, según una lectura de antes en este navegador. La activación no se deshace: a quien
 * la tiene anotada no se le ofrece preparar el aparato, y su primer toque de Sellar la lista no espera la lectura con red, que puede
 * tardar o no contestar (`llave-sello.ts` y `llave-temprana.ts`). Lo de otra persona de este navegador no cuenta.
 *
 * Se guarda con la marca de la persona (`dueno.ts`), nunca con su dirección. Archivo chico y sin más dependencias. Nunca lanza.
 */
import { esDe, esMarca, marcaPara } from "./dueno";

interface SoloLeer {
  getItem(clave: string): string | null;
}
interface LeerYEscribir extends SoloLeer {
  setItem(clave: string, valor: string): void;
}

/** La clave de quienes ya activaron su cuenta del proveedor en esa red. */
export const claveDeActivadas = (red: string): string => `tinkazo.llave.${red}.activada`;

/** Cuántas personas de un mismo navegador se recuerdan: como las demás listas de la llave. */
const MAX_PERSONAS = 12;

function marcas(almacen: SoloLeer | null, red: string): string[] {
  try {
    const texto = almacen?.getItem(claveDeActivadas(red));
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? lista.filter(esMarca) : [];
  } catch {
    return [];
  }
}

/** Si en este navegador ya se supo que la cuenta del proveedor de `persona` está activada. */
export function activadaAntes(red: string, persona: string | null, almacen: SoloLeer | null): boolean {
  if (!persona) return false;
  return marcas(almacen, red).some((m) => esDe(m, persona));
}

/** Anota que la cuenta del proveedor de `persona` está activada (lo dijo una lectura). Sin nadie adentro no se anota nada. */
export function anotarActivada(red: string, persona: string | null, almacen: LeerYEscribir | null): void {
  const dueno = marcaPara(persona);
  if (!dueno || !almacen || activadaAntes(red, persona ?? null, almacen)) return;
  try {
    almacen.setItem(claveDeActivadas(red), JSON.stringify([...marcas(almacen, red), dueno].slice(-MAX_PERSONAS)));
  } catch {
    /* sin almacén o lleno: la lectura con red lo vuelve a decir */
  }
}
