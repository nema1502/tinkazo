/**
 * El servicio de la venta con QR para un navegador de verdad: el motor con el proveedor y la red de mentira, las rutas que usa la página y un reloj
 * que corre solo. Lo usa `scripts/recorrido-packs.mjs`. No toca la red y no entra en el Worker.
 */
import { PorIp } from "../por-ip";
import { atenderAlta } from "../rutas-altas";
import { OTRAS_REDES } from "./ajenas";
import type { EnvDeposito } from "./config-deposito";
import type { EnvQrPack } from "./config-qr-pack";
import { enlaceDePago, memoIdDe, usdcTexto } from "../cobros";
import { ENV_DEPOSITO, FONDO, type Montaje, montarPacks, personaDe } from "./montaje-prueba";
import { COBROS } from "./redes-cobro";

const nada = async () => ({ estado: 500, cuerpo: {} });

export interface ServicioDePrueba {
  m: Montaje;
  /** Lo que contesta el servicio a la página, o null si esa ruta no es de la venta. */
  atender: (pedido: Request) => Promise<Response | null>;
  /** Pone el reloj del servicio en la hora de ahora y corre la alarma todo ese rato. Con `mas`, adelanta esos milisegundos. */
  alDia: (mas?: number) => Promise<void>;
}

/** Lo que alguien manda por error, para el recorrido: otro dólar de Base, o el de Circle por otra red. */
export function mandarOtraCosa(m: Montaje, que: "otra-moneda" | "otra-red"): void {
  if (que === "otra-moneda") return m.base.entrarOtra(COBROS.base.otras[0]?.contrato as string, m.suDeposito("ana"), 4_490_000n);
  const [bnb] = OTRAS_REDES;
  m.otrasRedes.get(bnb?.nombre as string)?.entrarOtra(bnb?.monedas[0]?.contrato as string, m.suDeposito("ana"), 4_490_000_000_000_000_000n);
}

/** La orden para pagar ese pack por Stellar, como la arma el servicio. */
export function ordenPorStellar(m: Montaje, producto: string, destino: string): Record<string, unknown> {
  const pack = m.cfg.packs.find((p) => p.id === producto);
  const r = pack ? m.cobros.crearOrden({ usuario: personaDe("ana"), producto: pack }, m.hora()) : null;
  if (!r?.ok) throw new Error("orden");
  const { id, sorteos, vence } = r.orden;
  const [usdc, nota] = [usdcTexto(r.orden.monto), `tk:o:${id}`];
  return { id, producto, usdc, sorteos, destino, nota, memoId: memoIdDe(id), enlace: enlaceDePago({ destino, usdc, nota }), vence };
}

/** `packs` y `precios` como en las variables del servicio. `deposito`: recibe dólares digitales, con algo en el fondo que completa si no se dice que no. */
export function servicioDePrueba(o: { packs: string; precios: string; env?: Partial<EnvQrPack & EnvDeposito>; deposito?: boolean; sinFondo?: boolean }): ServicioDePrueba {
  const guardar = o.packs.split(",").map((p) => `${p.split(":")[0]}:3`).join(",");
  const m = montarPacks({ PACKS_QR_PRECIOS: o.precios, PACKS_XLM_GUARDAR: guardar, ...(o.deposito ? ENV_DEPOSITO : {}), ...o.env }, { delPortero: { PACKS: o.packs } });
  m.mover(Date.now() - m.hora());
  if (o.deposito && !o.sinFondo) for (const red of [m.base, m.red]) red.entrar(FONDO, 5_000_000);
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
      if (new URL(pedido.url).pathname === "/v1/alta/precios") return atenderAlta(pedido, m.cfgLlave, nada, new PorIp(), nada, nada, undefined, undefined, (t, ip) => m.esta.venta.oferta(t, ip));
      return m.ruta(pedido);
    },
  };
}
