/**
 * Quien entró con el código del proveedor de cuentas y todavía no tiene su correo guardado (issue 861). Al proveedor se le pueden pedir pocas
 * fichas por minuto: con mucha gente entrando junta, lo que cada persona leyó queda anotado acá con el identificador de su cuenta, sin su
 * correo, y la alarma del objeto lo completa cuando hay lugar. El sitio no tiene que volver a pedir nada.
 *
 *  - Va detrás de todo lo demás (la clase `contacto` de `fichas-proveedor.ts`): pocas por minuto, para que el correo de un canje siempre
 *    tenga lugar, y nunca antes que un regalo sin conciliar que ya toca. Si justo se lee la ficha de esa persona por su regalo, sirve también
 *    para esto.
 *  - Mientras espera, la persona ve sus novedades en Tu cuenta y las cambia ahí (`novedadesDe`): lo último que dijo es lo que queda.
 *  - Lo que se guarda lleva la hora en que lo leyó y la hora en que dijo que sí, no la de la vuelta que lo completó. Un sí de antes de la
 *    última vez que las apagó, o de antes de pedir que se borre, no vale.
 *  - Una ficha que no se pudo leer se vuelve a pedir, cada vez más tarde. Pasados `ESPERA_MAXIMA_MS`, se deja: la próxima entrada lo anota.
 *
 * La fila es de paso y no va al exporte.
 */
import type { RenglonLeido } from "../../../../src/contrato-contacto";
import type { Sql } from "../cupos";
import type { TurnoDeFichas } from "../fichas-proveedor";
import { type FichaDelRegalo, correoQueReconoce } from "../pollar";
import { PASO_CONCILIADOR_MS, REINTENTO_PENDIENTE_MAX_MS, REINTENTO_PENDIENTE_MS, siguientePendiente } from "./conciliacion";
import { type AltaNueva, type DependenciasDeContactos, guardarContacto, juntarNovedades, novedadesDeLaFila, novedadesDeLoLeido } from "./contactos";
import { huellaDeCorreo } from "./personas";

/** Desde que lo leyó, hasta cuándo se le sigue pidiendo su ficha a un proveedor que no la da. */
export const ESPERA_MAXIMA_MS = 30 * 86_400_000;

const leer = (sql: Sql, usuario: string): Record<string, unknown> | undefined => sql.exec("SELECT * FROM contactos_pendientes WHERE usuario = ?", usuario).toArray()[0];
const sacar = (sql: Sql, usuario: string): void => void sql.exec("DELETE FROM contactos_pendientes WHERE usuario = ?", usuario);

/**
 * Anota lo que leyó, con la hora en que lo leyó. Si ya esperaba, vale lo que llega, y un sí de antes no se pierde por entrar sin marcar.
 * Síncrono.
 */
export function anotarPendiente(sql: Sql, usuario: string, l: RenglonLeido, leyo: number): void {
  const queda = juntarNovedades(novedadesDeLaFila(leer(sql, usuario)), novedadesDeLoLeido(l, leyo));
  sql.exec(
    "INSERT INTO contactos_pendientes (usuario, renglon, idioma, aparato, novedades, frase, apagado, leido) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(usuario) DO UPDATE SET renglon = excluded.renglon, idioma = excluded.idioma, aparato = excluded.aparato, novedades = excluded.novedades, frase = excluded.frase, apagado = excluded.apagado, leido = MAX(leido, excluded.leido)",
    usuario, l.version, l.idioma, l.aparato, queda.novedades, queda.frase, queda.apagado, leyo,
  );
}

/** Cuántas personas esperan. */
export const cuantosPendientes = (sql: Sql): number => Number(sql.exec("SELECT COUNT(*) AS n FROM contactos_pendientes").toArray()[0]?.n ?? 0);
/** Cuándo toca la que espera menos, o null si no espera nadie. */
export function proximoContacto(sql: Sql): number | null {
  const m = sql.exec("SELECT MIN(proximo) AS m FROM contactos_pendientes").toArray()[0]?.m;
  return m === null || m === undefined ? null : Number(m);
}

/**
 * Con la ficha de `usuario` recién leída, guarda a la persona si esperaba, y devuelve su alta si es nueva en Tinkazo. Sin un correo que el
 * proveedor haya comprobado no hay qué guardar, y deja de esperar. Si la ficha no se pudo leer, vuelve a tocar más tarde.
 */
export async function completarPendiente(d: DependenciasDeContactos, usuario: string, f: FichaDelRegalo, ahora: number): Promise<AltaNueva | null> {
  const p = leer(d.sql, usuario);
  if (!p) return null;
  if (!f.ok && f.falla !== "definitiva") {
    const intentos = Number(p.intentos);
    if (ahora - Number(p.leido) > ESPERA_MAXIMA_MS) {
      sacar(d.sql, usuario);
      d.registrar?.("contacto-sin-ficha", { intentos });
    } else {
      const espera = Math.min(REINTENTO_PENDIENTE_MS * 2 ** Math.min(intentos, 20), REINTENTO_PENDIENTE_MAX_MS);
      d.sql.exec("UPDATE contactos_pendientes SET intentos = intentos + 1, proximo = ? WHERE usuario = ?", ahora + espera, usuario);
    }
    return null;
  }
  const correo = correoQueReconoce(f);
  if (correo === null || (await huellaDeCorreo(correo, d.secreto)) === null) {
    sacar(d.sql, usuario);
    return null;
  }
  const leido = { version: String(p.renglon), idioma: p.idioma, aparato: p.aparato, novedades: p.novedades !== null } as RenglonLeido;
  /** Adentro del tramo que escribe: si mientras se cifraba cambió algo (apagó las novedades), no vale, y lo de ahora queda para la que sigue. */
  const tomar = (): boolean => {
    const hoy = leer(d.sql, usuario);
    if (!hoy || hoy.leido !== p.leido || hoy.novedades !== p.novedades || hoy.apagado !== p.apagado) return false;
    sacar(d.sql, usuario);
    return true;
  };
  return guardarContacto(d, { persona: null, usuario, correo, nombre: null, leido, esperaba: { ...novedadesDeLaFila(p), tomar } }, Number(p.leido));
}

export interface DependenciasDeLaVuelta extends DependenciasDeContactos {
  ficha: (usuario: string) => Promise<FichaDelRegalo>;
  turno: TurnoDeFichas;
  reloj: () => number;
  /** Si hay quien concilie los regalos: entonces los que ya tocan van primero. */
  conciliaRegalos: boolean;
}

/** Si ahora se le puede pedir una ficha para esto: ningún regalo sin conciliar la necesita antes. */
export const leTocaAUnContacto = (d: Pick<DependenciasDeLaVuelta, "sql" | "reloj" | "conciliaRegalos">): boolean => !d.conciliaRegalos || siguientePendiente(d.sql, d.reloj()) === null;

/** Pide la ficha de quien espera, si hay lugar, y lo completa. */
export async function intentarContacto(d: DependenciasDeLaVuelta, usuario: string): Promise<AltaNueva | null> {
  const enVuelo = leTocaAUnContacto(d) ? d.turno.ficha(usuario, () => d.ficha(usuario), "contacto") : null;
  return enVuelo === null ? null : completarPendiente(d, usuario, await enVuelo, d.reloj());
}

/** Una vuelta de la alarma: la que espera desde antes, y cuándo volver, o null si no queda nadie. */
export async function vueltaDeContactos(d: DependenciasDeLaVuelta): Promise<{ alta: AltaNueva | null; vuelve: number | null }> {
  const u = d.sql.exec("SELECT usuario FROM contactos_pendientes WHERE proximo <= ? ORDER BY proximo, leido LIMIT 1", d.reloj()).toArray()[0]?.usuario;
  const alta = u === undefined ? null : await intentarContacto(d, String(u));
  const proximo = proximoContacto(d.sql), ahora = d.reloj();
  return { alta, vuelve: proximo === null ? null : Math.max(ahora + PASO_CONCILIADOR_MS, d.turno.proximoLugar("contacto", ahora), proximo) };
}
