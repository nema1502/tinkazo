/**
 * La ruta 10 de la llave (18-dic): unir una cuenta de antes, la del proveedor de cuentas, con las dos sesiones abiertas a la vez.
 *
 *   POST /v1/llave/unir  (sesión) {pollar}   200 {cuentas}   401 sesion {razon}   409 otra-cuenta | union-ocupada
 *        502 pollar {razon}   429 freno {que: hora | ip}   503 apagado {detalle: pausa | pollar | tablas-llave}
 *
 * Es para quien entra con un correo que no es de Gmail (la unión sola no lo une) o cuya cuenta de antes no estaba en el índice
 * del libro. La sesión propia dice quién es la persona; el token del proveedor, en el cuerpo, se lo pregunta el portero al
 * proveedor (`Pollar.verificar`), que dice qué usuario es. Se une solo si la huella del correo de ese usuario es la misma que la
 * del correo de la persona: primero en el índice del libro y, si no está, leyendo su ficha por el turno de las fichas (el correo
 * vive solo en memoria). Con otra huella, o sin correo que leer, 409 `otra-cuenta` y no se une nada. Un usuario ya unido a otra
 * persona, 409 `union-ocupada`.
 *
 * Con freno de intentos por persona y por conexión, en la memoria del objeto. La sesión propia nunca sale hacia el proveedor: el
 * contrato no acepta una en el cuerpo y `pollar.ts` no le pregunta por nada que empiece como ella. La pausa `llave_union` la
 * apaga sin apagar la entrada.
 */
import { ERRORES, type Motivo, type PedidoUnir } from "../../../../src/llave/contrato-portero";
import type { TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo, Sesion } from "../pollar";
import type { Respuesta } from "../servicio";
import type { FrenoDeSellar } from "./freno-por-hora";
import type { ManejadorLlave } from "./index-llave";
import { Personas, huellaDeCorreo } from "./personas";
import { leerSesion, vigente } from "./sesion";
import { unionesListas } from "./tablas-llave";
import { unionEnPausa } from "./topes-llave";
import { Uniones } from "./uniones";

/** Intentos de unir por hora: por persona y por grupo de dirección. */
export const UNIR_POR_PERSONA_HORA = 10;
export const UNIR_POR_GRUPO_HORA = 60;

/** Lo que unir necesita del objeto: el proveedor (su verificación y la ficha de un usuario), el turno de las fichas y el freno. */
export interface DependenciasDeUnir {
  verificar(token: string): Promise<Sesion>;
  ficha(usuario: string): Promise<FichaDelRegalo>;
  turno: TurnoDeFichas;
  freno: FrenoDeSellar;
}

const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });

/**
 * Por qué unir no puede salir hoy en este portero, o null si puede: faltan las tablas de las uniones, las uniones están en pausa o
 * no hay proveedor con quien verificar. Lo mira también lo comprado (ruta 13) antes de avisar la bolsa única: así el sitio no ofrece
 * preparar el aparato a quien después no se puede unir. Solo lee.
 */
export function porQueNoSeUne(c: Pick<Parameters<ManejadorLlave>[1], "tablas" | "cupos" | "unir">): "tablas-llave" | "pausa" | "pollar" | null {
  if (!unionesListas(c.tablas)) return "tablas-llave";
  if (unionEnPausa((k) => c.cupos.ajuste(k))) return "pausa";
  return c.unir ? null : "pollar";
}

/** 10. Unir una cuenta de antes con la persona de la sesión (ver el comentario del archivo). */
export const unir: ManejadorLlave = async (p, c) => {
  const anotar = (resultado: string): void => c.registrar?.("llave-union", { via: "dos-sesiones", resultado });
  if (p.sesion === null) return error("sesion", { razon: "forma" });
  const s = await leerSesion(p.sesion, c.claves.sesion);
  if (!s.ok) return error("sesion", { razon: s.razon });
  const personas = new Personas(c.sql, c.cupos);
  const ahora = c.reloj();
  const fila = personas.leer(s.carga.p);
  const v = vigente(s.carga, fila, ahora);
  if (!v.ok || !fila) return error("sesion", { razon: v.ok ? "cortada" : v.razon });
  const no = porQueNoSeUne(c);
  if (no !== null) return error("apagado", { detalle: no });
  const d = c.unir;
  if (!d) return error("apagado", { detalle: "pollar" });
  const frenado = d.freno.toca({ persona: fila.persona, ip: p.ip }, { persona: UNIR_POR_PERSONA_HORA, grupo: UNIR_POR_GRUPO_HORA }, ahora);
  if (frenado) {
    anotar(`freno-${frenado.que}`);
    return error("freno", { que: frenado.que === "persona" ? "hora" : "ip" });
  }
  // Quién es en el proveedor.
  const { pollar } = p.pedido as PedidoUnir;
  const sesion = await d.verificar(pollar);
  if (!sesion.ok) {
    anotar(`pollar-${sesion.motivo}`);
    return error("pollar", { razon: sesion.motivo === "pollar" ? "caido" : sesion.motivo });
  }
  const usuario = sesion.usuario;
  const uniones = new Uniones(c.sql);
  // La huella de su correo: la del índice del libro o, si no está, la de su ficha (el correo solo en memoria).
  let huellas = uniones.huellasDelUsuario(usuario);
  if (huellas.length === 0) {
    const enVuelo = d.turno.ficha(usuario, () => d.ficha(usuario), "alta");
    if (!enVuelo) {
      anotar("sin-lugar");
      return error("pollar", { razon: "caido" });
    }
    const ficha = await enVuelo;
    if (!ficha.ok && ficha.falla !== "definitiva") {
      anotar("ficha-pasajera");
      return error("pollar", { razon: "caido" });
    }
    const h = ficha.ok ? await huellaDeCorreo(ficha.correo, c.claves.correo) : null;
    huellas = h === null ? [] : [h];
  }
  // Desde acá, sin esperas: la sesión y la persona otra vez, y la unión en el mismo tramo.
  const despues = c.reloj();
  const r = c.sql.transaccion(() => {
    const quien = personas.leer(s.carga.p);
    const sigue = vigente(s.carga, quien, despues);
    if (!sigue.ok || !quien) return { sesion: sigue.ok ? ("cortada" as const) : sigue.razon };
    if (quien.huella_correo === null || !huellas.includes(quien.huella_correo)) return "otra-cuenta" as const;
    return uniones.unir(usuario, quien.persona, "dos-sesiones", despues);
  });
  if (typeof r === "object") return error("sesion", { razon: r.sesion });
  anotar(r);
  if (r === "otra-cuenta") return error("otra-cuenta");
  if (r === "ocupada") return error("union-ocupada");
  return { estado: 200, cuerpo: { cuentas: uniones.antesDe(fila.persona, null)?.cuentas ?? [] } };
};
