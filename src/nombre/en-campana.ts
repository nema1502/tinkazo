import { crearNombre } from "./campo";
import { anotado, direccion, nombreDe, porta, seguir } from "./mio";
import { type Enlace, type Red, crearPorta } from "./red";

/**
 * El nombre de una campaña, al lado del enlace que se manda (`ui/campana-enlace-qr.ts`). **Hoy no se ofrece en ninguna pantalla.** Esa
 * dirección trae la clave que abre los nombres de quienes se anotan. Detrás de un nombre quedaría en el servicio, protegida solo por el
 * nombre de la marca, que se adivina, y los términos prometen que no llega a ningún servidor.
 *
 * El enlace de una campaña trae el pase del QR, que vence a los pocos minutos: así se anota quien está en el lugar. El nombre no cambia
 * esa regla, y por eso no se renueva solo mientras el QR de la pantalla rota: guarda el enlace de la última vez que quien organiza lo
 * puso, lo mandó o lo renovó, y vence con él. La pantalla dice hasta qué hora abre y, pasada esa hora, que ya no. Se manda solo si le
 * queda un buen rato, con su propia hora. Si no, va el enlace entero, que lleva el pase de ahora.
 */
export interface EnlaceDeAhora {
  url: string;
  empresa: string;
  hora: string;
  /** Lo que le queda a ese enlace, en ms. */
  queda?: number;
}
export interface NombreDeCampana {
  /** La dirección para mandar y hasta qué hora abre, o null si hay que mandar el enlace entero. */
  vigente: () => { url: string; hora: string } | null;
  /** Se está mandando: el nombre pasa al enlace de este momento. No hace esperar al toque. */
  alMandar: (e: EnlaceDeAhora) => void;
  /** Pasó un rato: si ya no abre, la pantalla lo dice. */
  mirar: () => void;
}

/** Con menos que esto por delante no se manda: quien lo recibe por el grupo tarda en abrirlo. */
export const ALCANZA_MS = 5 * 60_000;

const rutaDe = (url: string): string => {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
};
const claveDe = (url: string): string => `campana:${new URL(url).searchParams.get("s") ?? ""}`;

export function ponerEnCampana(bloque: Element, tx: (clave: string) => string, deAhora: () => EnlaceDeAhora | null, alCambiar: () => void, red: Red = {}): NombreDeCampana | null {
  const primero = deAhora();
  if (!primero) return null;
  const de = claveDe(primero.url);
  const con = (p: Enlace, e: EnlaceDeAhora): Enlace => ({ ...p, campana: rutaDe(e.url), vence: { ms: Date.now() + (e.queda ?? 0), hora: e.hora } });
  const enlace = async (): Promise<Enlace | null> => {
    // El nombre es de quien tiene el permiso de un enlace, y el de una campaña no pasa por ese servicio: se crea uno que lo sostiene.
    const p = porta(de) ?? (await crearPorta(red));
    const e = deAhora();
    if (!e || !p) return null;
    porta(de, p);
    return con(p, e);
  };
  /** El nombre de esta campaña, si le queda más que `ms`. */
  const leQueda = (ms: number) => {
    const m = nombreDe(de, porta(de)?.id);
    return m?.vence && m.vence.ms - Date.now() > ms ? { url: direccion(m.dir), hora: m.vence.hora } : null;
  };
  const c = crearNombre({
    de,
    tx,
    enlace,
    id: () => porta(de)?.id,
    sugerido: () => deAhora()?.empresa ?? primero.empresa,
    etiqueta: tx("nomEtiquetaMarca"),
    sabe: tx("nomSabeMarca"),
    hasta: () => leQueda(0)?.hora ?? null,
    renovar: async () => {
      const e = await enlace();
      return !!e && (await seguir(de, e, red)) === "listo";
    },
    alCambiar,
    red,
  });
  // Adentro del bloque del enlace: si el enlace se va (se cerró la lista), el nombre se va con él.
  bloque.append(c.el);
  return {
    vigente: () => leQueda(ALCANZA_MS),
    mirar: c.mirarLaHora,
    alMandar: (e) => {
      const p = porta(de);
      if (p && anotado(de) && nombreDe(de, p.id)) void seguir(de, con(p, e), red);
    },
  };
}
