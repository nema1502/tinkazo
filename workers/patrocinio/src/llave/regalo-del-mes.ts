/**
 * Las reglas del regalo de la llave que valen ahora, para las rutas que lo dan o lo ofrecen (`rutas-identidad.ts`) y para el
 * sello, que le dice a quien se quedó sin sorteos oficiales si tiene los gratis para pedir (`sellar.ts`). Lo que decide está en
 * `Personas.darRegalo` y `Personas.estadoDelRegalo`: acá solo se leen la configuración, los ajustes y la conexión.
 */
import { grupoDeFreno } from "./freno-de-grupo";
import type { ContextoLlave } from "./index-llave";
import { Personas, type ReglasDelRegalo } from "./personas";
import { frenosDelRegaloDeLlave, regaloDeLlaveCerrado, regalosPorGrupoDia, topeDelGratisMes } from "./topes-llave";

/** Las reglas de ahora para quien pide desde `grupo` (el de `grupoDeFreno`, nunca la dirección). Síncrona. */
export function reglasDelRegalo(c: Pick<ContextoLlave, "cfg" | "cupos">, grupo: string): ReglasDelRegalo {
  const ajuste = (clave: string) => c.cupos.ajuste(clave);
  return {
    frenos: frenosDelRegaloDeLlave(ajuste),
    cerrado: regaloDeLlaveCerrado(c.cfg, ajuste),
    conexion: { grupo, max: regalosPorGrupoDia(ajuste) },
    topeDelMes: topeDelGratisMes(c.cfg, ajuste),
  };
}

/**
 * Lo que el rechazo `sin-sorteos` de un sello suma: `{regalo: true}` si a esa persona los gratis le están para pedir ahora. Solo
 * con el gratis por mes prendido: sin él, el rechazo es el de siempre. No da ni cambia nada, y nunca lanza: lo que no se pudo
 * mirar no se ofrece.
 */
export async function regaloParaElSello(c: Pick<ContextoLlave, "cfg" | "cupos" | "sql" | "claves" | "reloj">, persona: string, ip: string): Promise<{ regalo?: true }> {
  if (!c.cfg.gratisMes) return {};
  try {
    const grupo = await grupoDeFreno(ip, c.claves.sesion);
    const personas = new Personas(c.sql, c.cupos);
    const fila = personas.leer(persona);
    if (!fila || fila.bloqueada !== 0) return {};
    const estado = personas.estadoDelRegalo({ persona, huella: fila.huella_correo, ...reglasDelRegalo(c, grupo) }, c.reloj());
    return estado === "disponible" ? { regalo: true } : {};
  } catch {
    return {};
  }
}
