import { Socket } from "node:net";

/**
 * Las pruebas no salen a la red (`setupFiles`, en `vite.config.ts`). No viaja en el sitio.
 *
 * Una veintena de archivos le preguntaban de verdad a la red de Stellar, a los servicios de Tinkazo o al proveedor de cuentas, sin que su
 * prueba lo mirara. La respuesta llegaba cuando quería: a veces con la prueba ya cerrada y su página de mentira ya sacada, y la batería
 * entera salía en rojo con "document is not defined" y todas las pruebas en verde. Y cada corrida les sumaba pedidos a los servicios.
 *
 * Acá toda conexión a otra máquina falla en el acto, como sin internet. Un servidor que levanta la propia prueba sigue andando.
 */
const DE_ACA = /^(localhost|127(\.\d+){3}|0\.0\.0\.0|::1?)$/;
type Destino = { host?: string | null; hostname?: string | null };

const conectar = Socket.prototype.connect as (this: Socket, ...a: unknown[]) => Socket;
Socket.prototype.connect = function (this: Socket, ...a: unknown[]): Socket {
  // Adentro de Node los argumentos llegan ya ordenados, en una lista: primero a dónde.
  const primero = Array.isArray(a[0]) ? (a[0] as unknown[])[0] : a[0];
  const host = typeof primero === "object" && primero !== null ? (primero as Destino).host : typeof a[1] === "string" ? a[1] : null;
  if (!host || DE_ACA.test(host)) return conectar.apply(this, a);
  const falla = Object.assign(new Error(`Las pruebas no salen a la red: ${host}`), { code: "ENOTFOUND", syscall: "getaddrinfo", hostname: host });
  process.nextTick(() => this.destroy(falla));
  return this;
} as typeof Socket.prototype.connect;
