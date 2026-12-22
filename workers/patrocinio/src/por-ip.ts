/**
 * Pedidos por dirección y por hora, en memoria y sin guardar la dirección tal cual: en IPv6 se
 * agrupa por su bloque /64 (ver `grupoDeIp`). Si el Worker se reinicia, vuelve todo a cero, y
 * cada nodo de Cloudflare tiene el suyo: no es la defensa del dinero (esa es el tope en XLM y la
 * regla de límite de Cloudflare delante del Worker, ver README.md), sino una molestia para el script torpe.
 *
 * Cada ruta usa su propio contador: consultar el cupo mucho no le gasta pedidos a quien paga.
 */
import { grupoDeIp } from "./config";

const HORA_MS = 3_600_000;
/**
 * Lo más que se recuerda a la vez. Pasado esto se saca lo más viejo (un Map recuerda el orden en que se agregó cada una): el
 * contador no crece sin fin ni recorre el mapa entero por cada dirección nueva.
 */
export const POR_IP_MAX = 5000;

export class PorIp {
  private readonly cuentas = new Map<string, { n: number; vence: number }>();

  constructor(private readonly reloj: () => number = () => Date.now()) {}

  /** Anota un pedido de `ip`; false si ya pasó de `tope` en la hora. */
  toca(ip: string, tope: number): boolean {
    const ahora = this.reloj();
    const clave = grupoDeIp(ip);
    const f = this.cuentas.get(clave);
    if (!f || f.vence < ahora) {
      // Una ventana renovada vuelve al final del Map: así el orden de inserción sigue siendo el de vencimiento.
      if (f) this.cuentas.delete(clave);
      // Primero se sacan las ventanas vencidas desde el principio, para no expulsar filas vivas si hay lugar vencido.
      for (const [k, v] of this.cuentas) {
        if (v.vence >= ahora) break;
        this.cuentas.delete(k);
      }
      while (this.cuentas.size >= POR_IP_MAX) {
        const masVieja = this.cuentas.keys().next();
        if (masVieja.done) break;
        this.cuentas.delete(masVieja.value);
      }
      this.cuentas.set(clave, { n: 1, vence: ahora + HORA_MS });
      return true;
    }
    f.n += 1;
    return f.n <= tope;
  }
}

/**
 * Consultas de `GET /v1/patrocinio/cupo` por dirección y por hora. En mainnet, 20.000, el mismo número que las altas (que
 * tienen su propio contador, `ALTAS_POR_IP_HORA`): una sala entera sale por la misma wifi, y el sitio pregunta el cupo antes
 * de cada sello y cada sorteo; con 3.000, 150 personas se quedaban sin patrocinio a las 20 consultas cada una, y un 429 el
 * sitio lo lee como el patrocinio cerrado. La ruta es de solo lectura. A
 * `/cupo` no lo cubre la regla de límite de Cloudflare: lo limita solo este contador, que vive en memoria y es de cada
 * nodo. En testnet, 600, como siempre.
 */
export function cupoPorHora(red: string): number {
  return red === "mainnet" ? 20000 : 600;
}
