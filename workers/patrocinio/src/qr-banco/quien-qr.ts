/**
 * Quién compra con el QR de un banco (#775) cuando entró con su huella: la persona de la sesión propia (`tk1.`), y lo que frena una
 * venta nueva para ella, lo mismo que mira la orden en dólares con la llave (`llave/comprado.ts`). Con el proveedor de cuentas lo dice
 * la puerta de las altas (`PuertaAltas.paraElQr`), que es quien conoce sus sesiones.
 */
import { AJUSTE_VENTA_PAUSADA } from "../cobros";
import { AJUSTE_PAUSA } from "../config";
import type { ContextoLlave } from "../llave/index-llave";
import { Personas } from "../llave/personas";
import { personaVigente, sesionDe } from "../llave/rutas-identidad";
import { limitesDeTitular, llaveEnPausa } from "../llave/topes-llave";
import type { QuienCompra } from "./qr-banco";

export async function quienCompraConLaLlave(sesion: string, c: ContextoLlave, fueraDelPiloto: (persona: string) => boolean): Promise<QuienCompra> {
  if (!c.cfg.llave.activa || c.tablas.sinLlaves || c.cupos.columnasDeLlaveQueFaltan().length > 0) return { ok: false, r: { estado: 503, cuerpo: { motivo: "apagado" } } };
  const s = await sesionDe(sesion, c);
  if (!s.ok) return { ok: false, r: s.respuesta };
  const v = personaVigente(s.carga, new Personas(c.sql, c.cupos), c.reloj());
  if (!v.ok) return { ok: false, r: v.respuesta };
  const usuario = v.fila.persona;
  const ajuste = (clave: string) => c.cupos.ajuste(clave);
  return {
    ok: true,
    usuario,
    freno: async () => ({
      ok: true,
      mirar: (_sorteos, ahora) => {
        if (ajuste(AJUSTE_VENTA_PAUSADA) === "1") return "venta-pausada";
        if (fueraDelPiloto(usuario)) return "fuera-del-piloto";
        if (llaveEnPausa(ajuste) || ajuste(AJUSTE_PAUSA) === "1") return "altas-pausadas";
        return c.cupos.sinLugarParaVender(usuario, ahora, limitesDeTitular(c.cfg, ajuste)) ? "bolsa" : null;
      },
    }),
  };
}
