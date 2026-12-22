import { crearNombre } from "./campo";
import { anotado, nombreDe, porta, seguir } from "./mio";
import { type Enlace, type Red, crearPorta } from "./red";

/**
 * El nombre de una campaña, al lado del enlace que se manda (`ui/campana-enlace-qr.ts`).
 *
 * El enlace de una campaña trae el pase del QR, que vence a los pocos minutos: así se anota quien está en el lugar. El nombre no cambia
 * esa regla. Guarda el enlace de la última vez que quien organiza lo puso, lo mandó o lo copió, con su pase, y vence con él: pasada la
 * hora que dice el mensaje, esa dirección abre la campaña y pide escanear el QR de la pantalla.
 */
export interface NombreDeCampana {
  url: () => string | null;
  /** Se está mandando: el nombre lleva desde ahora el enlace de este momento. No hace esperar al toque. */
  alMandar: (url: string) => void;
}

const rutaDe = (url: string): string => {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
};
const claveDe = (url: string): string => `campana:${new URL(url).searchParams.get("s") ?? ""}`;

export function ponerEnCampana(bloque: Element, tx: (clave: string) => string, deAhora: () => { url: string; empresa: string } | null, alCambiar: () => void, red: Red = {}): NombreDeCampana | null {
  const primero = deAhora();
  if (!primero) return null;
  const de = claveDe(primero.url);
  const enlace = async (): Promise<Enlace | null> => {
    const e = deAhora();
    // El nombre es de quien tiene el permiso de un enlace, y el de una campaña no pasa por ese servicio: se crea uno que lo sostiene.
    const p = porta(de) ?? (await crearPorta(red));
    if (!e || !p) return null;
    porta(de, p);
    return { ...p, campana: rutaDe(e.url) };
  };
  const c = crearNombre({ de, tx, enlace, id: () => porta(de)?.id, sugerido: () => deAhora()?.empresa ?? primero.empresa, etiqueta: tx("nomEtiquetaMarca"), alCambiar, red });
  // Adentro del bloque del enlace: si el enlace se va (se cerró la lista), el nombre se va con él.
  bloque.append(c.el);
  return {
    url: c.url,
    alMandar: (url) => {
      const p = porta(de);
      if (p && anotado(de) && nombreDe(de, p.id)) void seguir(de, { ...p, campana: rutaDe(url) }, red);
    },
  };
}
