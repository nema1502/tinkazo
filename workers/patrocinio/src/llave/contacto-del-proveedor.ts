/**
 * El nombre y el correo de quien organiza y entró con el código del proveedor de cuentas (issue 861), en `POST /v1/llave/contacto`:
 *
 *   {pollar, leido, hace}   al entrar, con el renglón que leyó y hace cuánto    200 {guardado, novedades}
 *   {pollar, cambio}        las novedades, desde Tu cuenta                      200 {guardado, novedades}
 *   {pollar}                solo mirar                                          200 {guardado, novedades}
 *        401 sesion   429 freno {reintentarEn}   502 pollar   503 apagado {detalle}
 *
 * Quién es lo dice el proveedor con su token, y cuál es su correo, su ficha: nunca lo que mande el navegador, que podría anotar el correo de
 * otra persona. Lo que leyó queda anotado en el acto (`contactos-pendientes.ts`). Si hay lugar, su ficha se lee ahora, y si no, después, de
 * fondo y detrás de los regalos: `guardado` es verdadero en los dos casos. No mira ni cambia nada de su acceso, sus sorteos ni su cuenta.
 */
import type { LoDelProveedor } from "../../../../src/contrato-contacto";
import { grupoDeIp } from "../config";
import type { Respuesta } from "../servicio";
import { type AltaNueva, guardaContactos, novedadesDe, retocarContacto } from "./contactos";
import { anotarPendiente, intentarContacto } from "./contactos-pendientes";
import type { FrenoPorHora } from "./freno-por-hora";
import { type ContextoLlave, llaveAtiende } from "./index-llave";
import type { DependenciasDeUnir } from "./rutas-unir";

/** Tokens que el proveedor rechazó, por conexión y por hora: pasado esto no se le pregunta por otro de ahí. Los buenos no cuentan. */
export const RECHAZOS_POR_GRUPO_HORA = 200;

export interface PedidoDelProveedor {
  pollar: string;
  pide: LoDelProveedor;
  anfitrion: string;
  ip: string;
}

export interface DependenciasDelProveedor extends Pick<ContextoLlave, "sql" | "tablas" | "cfg" | "reloj" | "registrar"> {
  /** `CORREO_SECRETO_V1`. */
  secreto: string;
  proveedor: Pick<DependenciasDeUnir, "verificar" | "ficha" | "turno"> | null;
  rechazos: FrenoPorHora;
  /** Si hay quien concilie los regalos sin conciliar: los que ya tocan van antes. */
  conciliaRegalos?: boolean;
  /** Alguien quedó esperando su correo: la alarma lo completa. */
  alQuedarEsperando?: () => Promise<void>;
  alEntrarAlguienNuevo?: (alta: AltaNueva) => void;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

export async function contactoDelProveedor(p: PedidoDelProveedor, d: DependenciasDelProveedor): Promise<Respuesta> {
  if (!llaveAtiende(d.cfg, p.anfitrion)) return r(404, { motivo: "no-existe" });
  if (d.tablas.sinLlaves) return r(503, { motivo: "apagado", detalle: "tablas-llave" });
  if (!guardaContactos(d)) return r(200, { guardado: false, novedades: false });
  if (!d.proveedor) return r(503, { motivo: "apagado", detalle: "pollar" });
  const grupo = grupoDeIp(p.ip);
  const frenado = d.rechazos.lleno(grupo, RECHAZOS_POR_GRUPO_HORA, d.reloj());
  if (frenado !== null) return r(429, { motivo: "freno", reintentarEn: frenado });
  const s = await d.proveedor.verificar(p.pollar);
  if (!s.ok && s.motivo === "pollar") return r(502, { motivo: "pollar" });
  if (!s.ok) {
    d.rechazos.toca(grupo, RECHAZOS_POR_GRUPO_HORA, d.reloj());
    return r(401, { motivo: "sesion" });
  }
  // Las altas a mano y las personas de la llave tienen su propio prefijo: un usuario del proveedor nunca es una de esas.
  if (s.usuario.startsWith("cuenta:") || s.usuario.startsWith("v1:")) return r(502, { motivo: "pollar" });
  const { usuario } = s, { pide } = p;
  const comoQuedo = (): Respuesta => r(200, { ...novedadesDe(d.sql, usuario, d.reloj(), undefined, "usuario") });
  if ("cambio" in pide) {
    d.registrar?.("novedades", { si: pide.cambio.novedades ? 1 : 0 });
    return r(200, { ...d.sql.transaccion(() => novedadesDe(d.sql, usuario, d.reloj(), pide.cambio, "usuario")) });
  }
  if (!("leido" in pide)) return comoQuedo();
  // Un envío que sale tarde, o por segunda vez, cuenta con la hora en que lo leyó: no es una aceptación de ahora.
  const { leido } = pide, leyo = d.reloj() - pide.hace;
  // Ya se sabe todo, o pidió que se borre y no marcó la casilla: sin pedir su ficha otra vez.
  const listo = d.sql.transaccion(() => {
    if (retocarContacto(d.sql, usuario, leido, leyo)) return true;
    anotarPendiente(d.sql, usuario, leido, leyo);
    return false;
  });
  if (listo) return comoQuedo();
  // La alarma se pide antes de esperar al proveedor: si el objeto se corta en el medio, alguien lo termina.
  await d.alQuedarEsperando?.();
  const { ficha, turno } = d.proveedor;
  const alta = await intentarContacto({ sql: d.sql, secreto: d.secreto, registrar: d.registrar, ficha, turno, reloj: d.reloj, conciliaRegalos: d.conciliaRegalos === true }, usuario);
  if (alta) d.alEntrarAlguienNuevo?.(alta);
  return comoQuedo();
}
