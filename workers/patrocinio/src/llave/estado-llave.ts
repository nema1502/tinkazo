/**
 * El bloque `passkey` de `GET /v1/patrocinio/estado` (contrato de las rutas, ruta 13): las cifras de la llave de quien organiza,
 * sin ninguna persona, cuenta ni hash. Se llama `passkey` y no `llave` porque `llave` ya es la llave con la que firma el portero, y
 * la leen la revisión del portero y el vigilante.
 *
 * Lleva lo que pide el contrato: las personas, las cuentas por estado, los sorteos prometidos del portero, los regalos por camino y
 * los del proveedor sin huella (`Personas.resumen`), lo gastado de cada bolsa en 24 horas con su tope de ahora, las selladoras
 * libres y tomadas, las cuentas alteradas, las devoluciones de sellos tardíos de las personas separadas de las de las demás cuentas
 * (`Cupos.resumenDeDevoluciones`: los `devueltos24h` y `porDevolver24h` de siempre son el total), lo archivado (las cuentas que la
 * renta vio archivadas y todavía no restauró, sin las que pasan su tope ni las que no tienen nada que restaurar, que van aparte en
 * la renta) y el bloque de la renta (`resumenDeRenta`). Si
 * la renta no puede pagar nada, su bloque lo dice con `apagada`: `tabla` (sin su tabla), `error` (su resumen no se pudo leer), el
 * motivo que da el objeto (`sin-cuenta`, `sin-patrocinadora`, `sin-firmante` o `firmante-renta`) o `cuenta-inexistente` (la red
 * dice que la cuenta de la renta no está). Nunca queda apagada en silencio. Sale solo con la llave prendida: apagada, el estado es
 * el de siempre (y sin las tablas de la llave, el objeto da solo `{ renta: { apagada: "tablas" } }`).
 *
 * Suma `uniones` (18-dic), las cuentas de antes: las uniones por vía, las personas con una cuenta de su correo unida a otra
 * (`ocupadas`), las que tienen alguna sin unir (`porUnir`) y los usuarios del libro que el relleno todavía no leyó
 * (`faltanDelLibro`). Sin nombres, cuentas ni personas.
 *
 * Suma `volvieron`, cuántas personas sellaron otra vez pasadas 12 horas, y `copias`, cuántas llaves se copian a otros equipos y qué
 * administrador de contraseñas las guarda (`copia-de-la-llave.ts`): con `personas`, dicen cuánta gente entra, cuánta vuelve y cuánta
 * perdería su cuenta con el aparato.
 *
 * Con el gratis por mes prendido suma `gratisMes`: el mes, cuántas personas renovaron con la llave y cuántos de esos sorteos se
 * usaron, cuántas entre los dos caminos (lo que cuenta el tope) y el tope.
 *
 * Cada parte con su try/catch: una que falla sale en null y queda en la bitácora, y nunca tumba el estado entero.
 */
import type { Config } from "../config";
import type { Cupos, Sql } from "../cupos";
import { cuantasVolvieron, resumenDeCopias } from "./copia-de-la-llave";
import { Personas } from "./personas";
import { resumenDeRenta } from "./renta";
import { selladorasTomadas } from "./selladoras";
import { llaveEnPausa, topeDeBolsa, topeDelGratisMes } from "./topes-llave";
import { Uniones } from "./uniones";

export interface OpcionesDelEstado {
  sql: Sql;
  cupos: Cupos;
  cfg: Pick<Config, "gratisMes" | "gratisMesTope" | "llave">;
  ahora: number;
  /** Si la tabla de la renta está (`crearTablaDeRenta`): sin ella, la renta sale como `{ apagada: "tabla" }`. */
  rentaLista: boolean;
  /**
   * Por qué la renta no puede mandar nada aunque su tabla esté (sin su cuenta en la configuración, sin la patrocinadora, sin el
   * firmante del Worker o con la semilla de la renta que no se pudo leer), o null si puede: va como `apagada` en su bloque.
   */
  rentaApagada: string | null;
  /**
   * Cuántas selladoras tiene la configuración (`CUENTAS_SELLADORAS`): las libres son estas menos las tomadas. La tabla
   * `selladoras` se llena recién con el primer sello, así que contarla daría cero libres antes de sellar.
   */
  selladorasConfiguradas: number;
  registrar?: (evento: string, datos: Record<string, string | number>) => void;
}

export function estadoDeLaLlave(o: OpcionesDelEstado): Record<string, unknown> {
  const parte = <T>(nombre: string, fn: () => T): T | null => {
    try {
      return fn();
    } catch (e) {
      o.registrar?.("error-interno", { donde: `estado-passkey-${nombre}`, error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  };
  const ajuste = (k: string) => o.cupos.ajuste(k);
  const personas = parte("personas", () => new Personas(o.sql, o.cupos).resumen(o.ahora));
  const llaves = (personas?.llaves ?? null) as Record<string, number> | null;
  const resumen = o.rentaLista ? parte("renta", () => resumenDeRenta(o.sql, o.cupos, o.ahora)) : null;
  const renta = !o.rentaLista
    ? { apagada: "tabla" }
    : !resumen
      ? { apagada: "error" }
      : o.rentaApagada
        ? { ...resumen, apagada: o.rentaApagada }
        : Number(resumen.sinCuentaEnLaRed) > 0
          ? { ...resumen, apagada: "cuenta-inexistente" }
          : resumen;
  const topeDelMes = topeDelGratisMes(o.cfg, ajuste);
  return {
    ...(personas ?? {}),
    ...(topeDelMes === null ? {} : { gratisMes: parte("gratis-mes", () => new Personas(o.sql, o.cupos).resumenDelMes(topeDelMes, o.ahora)) }),
    volvieron: parte("volvieron", () => cuantasVolvieron(o.sql)),
    copias: parte("copias", () => resumenDeCopias(o.sql)),
    pausa: parte("pausa", () => llaveEnPausa(ajuste)),
    gasto24h: parte("gasto", () => ({ crear: o.cupos.gastoDeBolsa("crear", o.ahora), sello: o.cupos.gastoDeBolsa("sello", o.ahora), renta: o.cupos.gastoDeBolsa("renta", o.ahora), ...(o.cfg.llave.permiso ? { permiso: o.cupos.gastoDeBolsa("permiso", o.ahora) } : {}) })),
    bolsas: parte("bolsas", () => ({ crear: topeDeBolsa("crear", ajuste), sello: topeDeBolsa("sello", ajuste), renta: topeDeBolsa("renta", ajuste), ...(o.cfg.llave.permiso ? { permiso: topeDeBolsa("permiso", ajuste) } : {}) })),
    selladoras: parte("selladoras", () => {
      const tomadas = selladorasTomadas(o.sql, o.ahora);
      return { libres: Math.max(0, o.selladorasConfiguradas - tomadas), tomadas };
    }),
    alteradas: llaves ? (llaves.alterada ?? 0) : null,
    devoluciones: parte("devoluciones", () => o.cupos.resumenDeDevoluciones(o.ahora)),
    archivado: resumen ? { cuentas: resumen.archivadas } : null,
    renta,
    uniones: parte("uniones", () => new Uniones(o.sql).resumen()),
  };
}
