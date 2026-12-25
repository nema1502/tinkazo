/**
 * Unir y deshacer a mano una cuenta de antes (18-dic), para quien escribe a hola@tinkazo.app desde su correo: con la clave de
 * operar, solo en la red principal y con la llave prendida.
 *
 *   POST /v1/admin/llave/unir     {correo | huella, usuario, forzar?}   200 {ok, repetido}   404 persona | usuario
 *                                                                       409 personas | union-ocupada | otro-correo
 *   POST /v1/admin/llave/desunir  {usuario}                             200 {ok}             404 sin-union
 *        las dos: 400 cuerpo   503 apagado {detalle: "tablas-llave"}
 *
 * `correo` es desde el que escribió la persona (o `huella`, la de ese correo): se une con la persona de la llave que tiene esa
 * huella, una sola (si hay dos, 409 `personas` y no se toca nada). `usuario` es el id del proveedor o `cuenta:G`, nunca una
 * persona. Quien opera mira antes que los dos correos sean el mismo, y acá se comprueba lo que el servicio sabe, en la misma
 * transacción que une:
 *
 *  - que el usuario esté en el libro (404 `usuario`);
 *  - que su cuenta no sea ya de otra persona, tampoco por otro de sus nombres (409 `union-ocupada`);
 *  - que el índice no le conozca un correo distinto del que escribió (409 `otro-correo`). Es lo único que se pasa con `forzar: true`,
 *    para quien de verdad tenía dos correos, y queda dicho en el registro. De una cuenta que el índice todavía no leyó no sabe nada.
 *
 * Deshacer borra solo la fila de la unión: nada más se movió.
 * El correo no se guarda ni se anota, y el registro lleva solo el resultado.
 */
import { esCorreo } from "../correo-bienvenida";
import type { Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import { huellaDeCorreo } from "./personas";
import { Uniones } from "./uniones";

export interface DependenciasDeUnirAMano {
  sql: Sql;
  /** `CORREO_SECRETO_V1`, con el que se hicieron las huellas de los correos. */
  secretoDelCorreo: string;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
const ES_HUELLA = /^c1:[0-9a-f]{64}$/;
/** Un usuario del libro: el id del proveedor o `cuenta:G`. Nunca una persona de la llave. */
const esUsuario = (u: unknown): u is string => typeof u === "string" && /^[A-Za-z0-9_\-.:|@]{1,200}$/.test(u) && !u.startsWith("v1:");

function objeto(datos: unknown, claves: readonly string[]): Record<string, unknown> | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  return Object.keys(o).every((k) => claves.includes(k)) ? o : null;
}

/** Une a mano el usuario con la persona de ese correo. */
export async function unirAMano(d: DependenciasDeUnirAMano, datos: unknown): Promise<Respuesta> {
  const o = objeto(datos, ["correo", "huella", "usuario", "forzar"]);
  if (!o || !esUsuario(o.usuario) || (o.forzar !== undefined && typeof o.forzar !== "boolean") || (o.correo === undefined) === (o.huella === undefined)) return r(400, { motivo: "cuerpo" });
  let huella: string | null = null;
  if (o.huella !== undefined) huella = typeof o.huella === "string" && ES_HUELLA.test(o.huella) ? o.huella : null;
  else if (typeof o.correo === "string" && esCorreo(o.correo.trim())) huella = await huellaDeCorreo(o.correo.trim(), d.secretoDelCorreo);
  if (!huella) return r(400, { motivo: "cuerpo" });
  const usuario = o.usuario;
  const forzar = o.forzar === true;
  let forzada = false;
  const ahora = (d.reloj ?? (() => Date.now()))();
  const resultado = d.sql.transaccion(() => {
    const personas = d.sql.exec("SELECT persona FROM personas WHERE huella_correo = ? LIMIT 2", huella).toArray();
    if (personas.length === 0) return "persona" as const;
    if (personas.length > 1) return "personas" as const;
    const persona = String(personas[0]?.persona);
    const uniones = new Uniones(d.sql);
    if (!uniones.estaEnElLibro(usuario)) return "usuario" as const;
    if (uniones.personaDe(usuario) === null) {
      const nombres = uniones.nombresDe(usuario);
      if (nombres.some((n) => ![null, persona].includes(uniones.personaDe(n)))) return "ocupada" as const;
      const deOtroCorreo = nombres.some((n) => uniones.huellasDelUsuario(n).some((h) => h !== huella));
      if (deOtroCorreo && !forzar) return "otro-correo" as const;
      forzada = deOtroCorreo;
    }
    return uniones.unir(usuario, persona, "a-mano", ahora);
  });
  d.registrar?.("llave-union", { via: "a-mano", resultado, ...(forzada ? { forzada: 1 } : {}) });
  if (resultado === "persona") return r(404, { motivo: "persona" });
  if (resultado === "usuario") return r(404, { motivo: "usuario" });
  if (resultado === "personas") return r(409, { motivo: "personas" });
  if (resultado === "otro-correo") return r(409, { motivo: "otro-correo" });
  if (resultado === "ocupada") return r(409, { motivo: "union-ocupada" });
  return r(200, { ok: true, repetido: resultado === "repetida" });
}

/** Deshace a mano la unión de un usuario. */
export async function desunirAMano(d: DependenciasDeUnirAMano, datos: unknown): Promise<Respuesta> {
  const o = objeto(datos, ["usuario"]);
  if (!o || !esUsuario(o.usuario)) return r(400, { motivo: "cuerpo" });
  const usuario = o.usuario;
  const habia = d.sql.transaccion(() => new Uniones(d.sql).desunir(usuario));
  d.registrar?.("llave-union", { via: "a-mano", resultado: habia ? "deshecha" : "sin-union" });
  return habia ? r(200, { ok: true }) : r(404, { motivo: "sin-union" });
}
