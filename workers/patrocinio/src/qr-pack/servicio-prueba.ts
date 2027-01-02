/**
 * El servicio de la venta con QR para un navegador de verdad: el motor con el proveedor y la red de mentira, las rutas que usa la página y un reloj
 * que corre solo. Lo usa `scripts/recorrido-packs.mjs`. No toca la red y no entra en el Worker.
 */
import { PorIp } from "../por-ip";
import { atenderAlta } from "../rutas-altas";
import type { EnvQrPack } from "./config-qr-pack";
import { type Montaje, montarPacks } from "./montaje-prueba";

const nada = async () => ({ estado: 500, cuerpo: {} });

export interface ServicioDePrueba {
  m: Montaje;
  /** Lo que contesta el servicio a la página, o null si esa ruta no es de la venta. */
  atender: (pedido: Request) => Promise<Response | null>;
  /** Pone el reloj del servicio en la hora de ahora y corre la alarma todo ese rato. Con `mas`, adelanta esos milisegundos. */
  alDia: (mas?: number) => Promise<void>;
}

/** `packs` y `precios` como en las variables del servicio. `vieja`: ver `montarPacks`. */
export function servicioDePrueba(o: { packs: string; precios: string; env?: Partial<EnvQrPack>; vieja?: boolean }): ServicioDePrueba {
  const guardar = o.packs.split(",").map((p) => `${p.split(":")[0]}:3`).join(",");
  const m = montarPacks({ PACKS_QR_PRECIOS: o.precios, PACKS_XLM_GUARDAR: guardar, ...o.env }, { delPortero: { PACKS: o.packs }, ...(o.vieja ? { vieja: true } : {}) });
  m.mover(Date.now() - m.hora());
  let adelantado = 0;
  let cola: Promise<void> = Promise.resolve();
  const alDia = (mas = 0): Promise<void> => {
    adelantado += mas;
    cola = cola.then(async () => {
      const falta = Date.now() + adelantado - m.hora();
      if (falta > 0) await m.pasan(falta);
    });
    return cola;
  };
  return {
    m,
    alDia,
    async atender(pedido) {
      await alDia();
      if (new URL(pedido.url).pathname === "/v1/alta/precios") return atenderAlta(pedido, m.cfgLlave, nada, new PorIp(), nada, nada, undefined, undefined, async (t, ip) => ({ ...(await m.esta.venta.oferta(t, ip)), topes: { dia: 12, mes: 60 } }));
      return m.ruta(pedido);
    },
  };
}
