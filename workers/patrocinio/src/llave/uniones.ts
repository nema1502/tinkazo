/**
 * Las cuentas de antes: las del proveedor de cuentas, con algo en el libro de Tinkazo (altas, derechos, canjes, órdenes y compras
 * con QR), unidas a la persona de la llave que entra con el Google de Tinkazo. Dos tablas aparte (`tablas-llave.ts`), que no
 * mueven nada de lo de antes: borrarlas, o volver a la versión anterior del portero, deja todo como estaba.
 *
 *  - `huellas_del_libro (huella, usuario, cuenta, creado)`: la huella `c1:` del correo de cada usuario del libro, la que deja el
 *    relleno del libro (`relleno-libro.ts`), o la marca `sin-correo` de uno que no tiene un correo que leer. Junto con las filas
 *    del proveedor de `regalos_unicos` (las de camino `proveedor` y `proveedor-repetido`, que no se tocan) es el índice del libro.
 *  - `uniones (usuario PRIMARY KEY, persona, cuenta, via, creado)`: cada usuario del libro (el id del proveedor, o `cuenta:G`)
 *    unido a una persona, una sola. `via`: `correo` (la unión sola), `dos-sesiones` (`/v1/llave/unir`) o `a-mano`.
 *
 * La unión sola (`unirSola`) se hace al entrar y al crear con un token de Google, en el mismo tramo sin esperas que gasta el
 * desafío y anota a la persona, y solo si el correo es de Gmail: solo ahí Google se declara dueño del correo. Une todos los
 * usuarios del índice con la huella de su correo que todavía no tienen unión; si alguno ya está unido a otra persona, no une
 * ninguno. Nunca se le pregunta nada al proveedor. Nada de esto guarda el correo, el nombre ni el identificador de Google.
 *
 * Todo lo que escribe es síncrono: los HMAC se calculan antes.
 */
import type { Sql } from "../cupos";
import { normalizarCorreo } from "./personas";

/** La marca de un usuario del libro que no tiene un correo que leer: se guarda en `huella`, así el relleno no lo vuelve a preguntar. */
export const SIN_CORREO = "sin-correo";
/** Cómo se unió una cuenta de antes. */
export type Via = "correo" | "dos-sesiones" | "a-mano";
export const VIAS: readonly Via[] = ["correo", "dos-sesiones", "a-mano"];

/** Las tablas de las uniones, con sus índices: si alguna no se pudo crear, las uniones se apagan y lo demás de la llave sigue. */
export const TABLAS_DE_UNIONES: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["huellas_del_libro", "CREATE TABLE IF NOT EXISTS huellas_del_libro (huella TEXT NOT NULL, usuario TEXT NOT NULL, cuenta TEXT, creado INTEGER NOT NULL, PRIMARY KEY (huella, usuario))"],
  ["huellas_del_libro_usuario", "CREATE INDEX IF NOT EXISTS huellas_del_libro_usuario ON huellas_del_libro (usuario)"],
  ["uniones", "CREATE TABLE IF NOT EXISTS uniones (usuario TEXT PRIMARY KEY, persona TEXT NOT NULL, cuenta TEXT, via TEXT NOT NULL, creado INTEGER NOT NULL)"],
  ["uniones_persona", "CREATE INDEX IF NOT EXISTS uniones_persona ON uniones (persona)"],
];
export const NOMBRES_DE_UNIONES: readonly string[] = TABLAS_DE_UNIONES.map(([n]) => n);

/** Si el correo es de Gmail (gmail.com o googlemail.com, normalizado): el único con el que se une solo. */
export function esGmail(correo: string): boolean {
  return normalizarCorreo(correo)?.endsWith("@gmail.com") ?? false;
}

/**
 * Los usuarios del libro: los que tienen algo a su nombre en las tablas de hoy, sin las personas de la llave (`v1:`). Un usuario
 * es el id del proveedor o `cuenta:G` (las altas a mano, de campañas y de premios).
 */
export const LIBRO =
  "SELECT usuario FROM altas UNION SELECT usuario FROM derechos UNION SELECT usuario FROM canjes UNION SELECT usuario FROM ordenes UNION SELECT usuario FROM compras_qr";
const EN_EL_LIBRO = `SELECT usuario FROM (${LIBRO}) WHERE substr(usuario, 1, 3) <> 'v1:'`;

/**
 * El índice del libro, de huella a usuario: el del relleno y las filas del proveedor de `regalos_unicos` (en la repetida, la
 * huella son los 67 caracteres de `c1:` y su HMAC, antes de `|`). Sin las marcas sin correo.
 */
export const INDICE =
  "SELECT huella, usuario FROM huellas_del_libro WHERE huella <> 'sin-correo' " +
  "UNION SELECT huella, quien AS usuario FROM regalos_unicos WHERE camino = 'proveedor' " +
  "UNION SELECT substr(huella, 1, 67) AS huella, quien AS usuario FROM regalos_unicos WHERE camino = 'proveedor-repetido'";

/**
 * Los usuarios del libro que ya tienen lo suyo en el índice: su huella, su marca sin correo, o su fila en los regalos (también la
 * marca sin correo de un regalo). Los que faltan son los que el relleno tiene que preguntar.
 */
export const CON_HUELLA =
  "SELECT usuario FROM huellas_del_libro UNION SELECT quien AS usuario FROM regalos_unicos WHERE camino IN ('proveedor', 'proveedor-repetido', 'proveedor-sin-correo')";

/** Los usuarios del libro sin nada en el índice, en orden, después de `despues`. */
export const SIN_HUELLA = `SELECT usuario FROM (${EN_EL_LIBRO}) WHERE usuario NOT IN (${CON_HUELLA})`;

/** Cómo terminó la unión sola. */
export type UnionSola = { resultado: "unida"; cuantos: number } | { resultado: "ocupada" | "nada" };

export class Uniones {
  constructor(private readonly sql: Sql) {}

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  /** Los usuarios del índice con esta huella, en orden. */
  usuariosDeLaHuella(huella: string): string[] {
    return this.filas(`SELECT DISTINCT usuario FROM (${INDICE}) WHERE huella = ? ORDER BY usuario`, huella).map((f) => String(f.usuario));
  }

  /** Las huellas del índice de este usuario. */
  huellasDelUsuario(usuario: string): string[] {
    return this.filas(`SELECT DISTINCT huella FROM (${INDICE}) WHERE usuario = ?`, usuario).map((f) => String(f.huella));
  }

  /** A quién está unido el usuario, o null. */
  personaDe(usuario: string): string | null {
    const f = this.filas("SELECT persona FROM uniones WHERE usuario = ?", usuario)[0];
    return f ? String(f.persona) : null;
  }

  /**
   * La dirección G de un usuario del libro, la que se guarda con su unión: la de `cuenta:G`, la de su alta o la del último derecho
   * con cuenta. null si todavía no tiene (la del estado se vuelve a mirar al leerlo: `cuentasDe`).
   */
  cuentaDe(usuario: string): string | null {
    return this.cuentasDe(usuario)[0] ?? null;
  }

  /** Todas las direcciones G de un usuario del libro, sin repetir: la de `cuenta:G`, la de su alta y las de sus derechos. */
  cuentasDe(usuario: string): string[] {
    const cuentas: string[] = [];
    if (usuario.startsWith("cuenta:")) cuentas.push(usuario.slice("cuenta:".length));
    for (const f of this.filas("SELECT cuenta FROM altas WHERE usuario = ? AND cuenta IS NOT NULL", usuario)) cuentas.push(String(f.cuenta));
    for (const f of this.filas("SELECT cuenta FROM derechos WHERE usuario = ? AND cuenta IS NOT NULL GROUP BY cuenta ORDER BY MAX(id) DESC LIMIT 20", usuario)) cuentas.push(String(f.cuenta));
    return [...new Set(cuentas.filter((c) => /^G[A-Z2-7]{55}$/.test(c)))];
  }

  /**
   * Une el usuario a la persona: `ok`, `repetida` si ya lo estaba, `ocupada` si lo está a otra (no se toca). Síncrono, para el
   * tramo que escribe.
   */
  unir(usuario: string, persona: string, via: Via, ahora: number): "ok" | "repetida" | "ocupada" {
    const de = this.personaDe(usuario);
    if (de !== null) return de === persona ? "repetida" : "ocupada";
    this.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, ?, ?)", usuario, persona, this.cuentaDe(usuario), via, ahora);
    return "ok";
  }

  /** Deshace la unión de un usuario: verdadero si había una. No toca nada más. */
  desunir(usuario: string): boolean {
    if (this.personaDe(usuario) === null) return false;
    this.sql.exec("DELETE FROM uniones WHERE usuario = ?", usuario);
    return true;
  }

  /**
   * La unión sola de la persona con la huella de su correo de Gmail (quien llama ya miró que lo sea): todos los usuarios del
   * índice con esa huella que todavía no tienen unión. Si alguno está unido a otra persona, ninguno (`ocupada`). Síncrono, en el
   * tramo que escribe la entrada: dos entradas a la vez no unen dos veces.
   */
  unirSola(persona: string, huella: string, ahora: number): UnionSola {
    const usuarios = this.usuariosDeLaHuella(huella);
    if (usuarios.some((u) => {
      const de = this.personaDe(u);
      return de !== null && de !== persona;
    })) return { resultado: "ocupada" };
    let cuantos = 0;
    for (const u of usuarios) if (this.unir(u, persona, "correo", ahora) === "ok") cuantos++;
    return cuantos > 0 ? { resultado: "unida", cuantos } : { resultado: "nada" };
  }

  /**
   * Lo que el estado dice de las cuentas de antes de la persona: sus G unidas, sin repetir (la guardada y las que tiene hoy en el
   * libro), y si el índice tiene algún usuario con la huella de su correo que no está unido a nadie. null si no hay nada que decir.
   */
  antesDe(persona: string, huella: string | null): { cuentas: string[]; porUnir: boolean } | null {
    const unidas = this.filas("SELECT usuario, cuenta FROM uniones WHERE persona = ? ORDER BY creado, usuario", persona);
    const cuentas = new Set<string>();
    for (const f of unidas) {
      if (typeof f.cuenta === "string") cuentas.add(f.cuenta);
      for (const c of this.cuentasDe(String(f.usuario))) cuentas.add(c);
    }
    const porUnir = huella !== null && this.usuariosDeLaHuella(huella).some((u) => this.personaDe(u) === null);
    if (unidas.length === 0 && !porUnir) return null;
    return { cuentas: [...cuentas].slice(0, 50), porUnir };
  }

  /**
   * Para el estado del portero, sin ninguna persona ni cuenta: las uniones por vía, las personas con alguna cuenta de su correo
   * unida a otra (`ocupadas`), las personas con alguna sin unir (`porUnir`) y los usuarios del libro que el relleno todavía no
   * leyó (`faltanDelLibro`).
   */
  resumen(): { porVia: Record<string, number>; ocupadas: number; porUnir: number; faltanDelLibro: number } {
    const porVia: Record<string, number> = {};
    for (const f of this.filas("SELECT via, COUNT(*) AS n FROM uniones GROUP BY via")) porVia[String(f.via)] = Number(f.n);
    const n = (consulta: string): number => Number(this.filas(consulta)[0]?.n ?? 0);
    const cruce = `FROM personas p JOIN (${INDICE}) i ON i.huella = p.huella_correo LEFT JOIN uniones u ON u.usuario = i.usuario`;
    return {
      porVia,
      ocupadas: n(`SELECT COUNT(DISTINCT p.persona) AS n ${cruce} WHERE u.persona IS NOT NULL AND u.persona <> p.persona`),
      porUnir: n(`SELECT COUNT(DISTINCT p.persona) AS n ${cruce} WHERE u.persona IS NULL`),
      faltanDelLibro: n(`SELECT COUNT(*) AS n FROM (${SIN_HUELLA})`),
    };
  }
}
