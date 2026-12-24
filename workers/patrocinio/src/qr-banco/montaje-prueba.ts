/**
 * El montaje de las pruebas del cobro con QR (#775): el portero de mentira de los pagos (`cobros-prueba.ts`), con el módulo sobre el
 * mismo SQLite, el servicio falso y un reloj que mueve la prueba. No entra en el Worker.
 */
import { tokenDe } from "../altas-prueba";
import { montarPagos } from "../cobros-prueba";
import { type EnvQrBanco, leerConfigQr } from "./config-qr";
import type { AvisoQr } from "./correo-qr";
import { CLAVE_FALSA, SECRETO_FALSO, ServicioFalso, URL_FALSA } from "./falso";
import { type DependenciasQr, QrBanco } from "./qr-banco";

export const ENV_QR: Required<EnvQrBanco> = {
  QR_BANCO: "1",
  QR_BANCO_PRECIOS: "sorteo:6,p10:60",
  QR_BANCO_DIA: "",
  QR_BANCO_PILOTO: "",
  QR_BANCO_CLAVE: CLAVE_FALSA,
  QR_BANCO_SECRETO: SECRETO_FALSO,
  QR_BANCO_URL: URL_FALSA,
};
export const MIN = 60_000;
export const IP = "190.129.10.20";

export function montarQr(env: Partial<EnvQrBanco> = {}, opciones: Partial<DependenciasQr> = {}) {
  const m = montarPagos({ PRECIOS: "sorteo:1:1:365,p10:5:10:365" }, { porUnidad: true });
  const servicio = new ServicioFalso(m.hora);
  const correos: AvisoQr[] = [];
  const estado = { trabajo: 0, correoFalla: false };
  const armar = (otro: Partial<EnvQrBanco> = {}) => {
    const cfg = leerConfigQr({ ...ENV_QR, ...env, ...otro }, true);
    const banco = new QrBanco({
      cfg,
      venta: m.cfg,
      sql: m.sql,
      cupos: m.cupos,
      cobros: m.cobros,
      quien: (token, ip) => m.puerta.paraElQr(token, ip, cfg.piloto),
      fetch: servicio.fetch,
      reloj: m.hora,
      registrar: (e, d) => void m.anotado.push([e, d]),
      escribir: async (a) => {
        if (estado.correoFalla) return false;
        correos.push(a);
        return true;
      },
      hayTrabajo: () => void estado.trabajo++,
      ...opciones,
    });
    banco.libro.crearTablas();
    return banco;
  };
  const banco = armar();
  /** Una persona con su sesión del proveedor. */
  const persona = (usuario: string) => {
    m.pm.sesiones.set(tokenDe(usuario), { usuario });
    m.pm.billeteras.set(usuario, null);
    return tokenDe(usuario);
  };
  const empezar = (token: string | null, producto: unknown = "sorteo", orden?: string) => banco.atender({ accion: "empezar", token, ip: IP, producto, orden });
  const ver = (token: string | null, orden: unknown) => banco.atender({ accion: "estado", token, ip: IP, orden });
  const avisar = (c: { checkout: string | null; pedido: string | null }) => banco.atender({ accion: "aviso", checkout: c.checkout, pedido: c.pedido });
  const filas = () => m.sql.exec("SELECT * FROM qr_pagos ORDER BY creado, rowid").toArray();
  /** Los sorteos que tiene una persona para usar. */
  const tiene = (usuario: string) => Number(m.sql.exec("SELECT COALESCE(SUM(sorteos - usados), 0) AS n FROM derechos WHERE usuario = ? AND vence > ?", usuario, m.hora()).toArray()[0]?.n);
  /** Corre la alarma cada vez que toca, hasta `hasta`. */
  const correrAlarmaHasta = async (hasta: number) => {
    for (let i = 0; i < 500; i++) {
      const cuando = banco.proxima();
      if (cuando === null || cuando > hasta) break;
      if (cuando > m.hora()) m.mover(cuando - m.hora());
      await banco.vuelta();
    }
    if (hasta > m.hora()) m.mover(hasta - m.hora());
  };
  return { ...m, servicio, correos, estadoDelMontaje: estado, banco, armar, persona, empezar, ver, avisar, filas, tiene, correrAlarmaHasta };
}

/** Lo que contesta `empezar` o `estado`. */
export const cuerpoDe = (r: { cuerpo: Record<string, unknown> }) => r.cuerpo as { estado: string; orden: string; bs: string; vence: number; qr: string; motivo: string; reintentarEn: number };
