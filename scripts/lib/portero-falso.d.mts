/** Tipos de scripts/lib/portero-falso.mjs, el portero de mentira de la llave. Lo importan las pruebas del contrato. */
import type { RutaLlave } from "../../src/llave/contrato-portero";

/** La cabecera que elige el caso guionado. Solo la lee el falso. */
export declare const CABECERA_CASO: "x-caso-prueba";

/** Los orígenes que acepta: los mismos que el portero. */
export declare function origenPermitido(origen: string | null): boolean;

/** Todos los casos de una ruta: sus éxitos con nombre y cada motivo de error con cada variante (`token:viejo`). */
export declare function casosDe(ruta: RutaLlave): string[];

export interface Llamada {
  ruta: RutaLlave;
  caso: string;
  estado: number;
}

export interface PorteroFalso {
  /** Atiende un pedido como el portero. Rechaza si el caso de la cabecera no es de la ruta. */
  atender(pedido: Request): Promise<Response>;
  /** Cada pedido que llegó a una ruta, con su caso y el estado con que salió. */
  llamadas: Llamada[];
  /** Las cuentas creadas, por el par `credentialId|publicKey`. */
  cuentas: Map<string, { credentialId: string; cuenta: string; publicKey: string; estado: string }>;
}

export interface OpcionesDelFalso {
  /** El reloj, en milisegundos. */
  ahora?: () => number;
  /** Todo contesta 404, y 204 con el CORS de hoy al preflight, como el portero con la llave apagada. */
  apagado?: boolean;
}

export declare function crearPorteroFalso(opciones?: OpcionesDelFalso): PorteroFalso;

export declare function servirPorteroFalso(opciones?: OpcionesDelFalso & { puerto?: number }): Promise<{ url: string; falso: PorteroFalso; cerrar(): Promise<void> }>;
