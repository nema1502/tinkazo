/**
 * Cuántas veces en la última hora, o en el último día, pidió algo cada conexión, en memoria: si el objeto se duerme, vuelve a cero. La
 * clave la elige quien llama: la dirección, `grupoDeIp` (`conteo.ts`, en IPv6 el /64) o `conexionDe` (`libro-errores.ts`, el /48).
 *
 * Se recuerdan hasta `lugares` conexiones. Con el mapa lleno sale la que empezó su hora primero, que es la que antes iba a vencer:
 * las demás siguen contadas.
 */
const HORA_MS = 3_600_000;
export const DIA_MS = 24 * HORA_MS;

export class PorConexion {
  private readonly horas = new Map<string, { n: number; vence: number }>();

  constructor(
    private readonly max: number,
    private readonly lugares = 10_000,
    private readonly dura = HORA_MS,
  ) {}

  /** Si a esa conexión le queda lugar. No cuenta nada. */
  cabe(conexion: string, ahora: number): boolean {
    const c = this.horas.get(conexion);
    return !c || c.vence <= ahora || c.n < this.max;
  }

  /** Cuenta una más. */
  sumar(conexion: string, ahora: number): void {
    const c = this.horas.get(conexion);
    if (c && c.vence > ahora) {
      c.n += 1;
      return;
    }
    // Se saca antes de volver a ponerla: el mapa queda en el orden en que empezó cada hora.
    this.horas.delete(conexion);
    this.horas.set(conexion, { n: 1, vence: ahora + this.dura });
    if (this.horas.size <= this.lugares) return;
    const [primera] = this.horas.keys();
    if (primera !== undefined) this.horas.delete(primera);
  }

  /** Saca una que al final no se usó. */
  devolver(conexion: string): void {
    const c = this.horas.get(conexion);
    if (c && c.n > 0) c.n -= 1;
  }
}

/** Devolver un lugar que no se usó. Si falla, queda gastado, y se contesta lo que ya se sabía. */
export async function sinCortar(devolver: Promise<void>): Promise<void> {
  try {
    await devolver;
  } catch (e) {
    console.error("enlaces: no se pudo devolver una reescritura", e);
  }
}
