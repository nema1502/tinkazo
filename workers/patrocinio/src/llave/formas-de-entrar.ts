/**
 * Qué forma de entrar abre qué cuenta (issue 854): Google, o el correo con un código. Cada forma tiene su propia persona, calculada
 * (`personaDe` y `personaDelCorreo`), y mientras nadie una nada es la que abre, como siempre. La tabla guarda solo las uniones: una
 * forma que nunca tuvo cuenta y la cuenta que abre desde entonces. Sin fila, no cambia nada, y borrar la fila deshace la unión.
 *
 * Una cuenta que ya existe se abre siempre con su propia forma, sin pedir otra cosa. Las dos pruebas se piden solo cuando iba a nacer
 * una segunda cuenta para el mismo correo, y una sola vez. Que el texto del correo coincida no alcanza: el buzón de una empresa pasa
 * de una persona a otra.
 *
 * `formas_sueltas` recuerda qué cuentas abría un correo antes de soltarlo a mano (`formas-a-mano.ts`): así un Google que se les había sumado
 * se sigue viendo, y se puede soltar también, en cualquier orden.
 *
 * Lo que ya se unió se respeta también con el correo propio apagado: si no, quien entra con Google perdería de vista su cuenta.
 */
import type { Sql } from "../cupos";
import { PREFIJO_PERSONA, hmacHex, normalizarCorreo } from "./personas";

const TABLA = [
  "CREATE TABLE IF NOT EXISTS formas_de_entrar (forma TEXT PRIMARY KEY, persona TEXT NOT NULL, sujeto TEXT NOT NULL, creado INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS formas_de_entrar_persona ON formas_de_entrar (persona)",
  "CREATE TABLE IF NOT EXISTS formas_sueltas (forma TEXT NOT NULL, persona TEXT NOT NULL, creado INTEGER NOT NULL, PRIMARY KEY (forma, persona))",
];
export const crearTablaDeFormas = (sql: Sql): void => TABLA.forEach((t) => void sql.exec(t));

/** La persona de un correo (ya comprobado con su código): con otro prefijo que la de Google, así nunca chocan. */
export async function personaDelCorreo(correo: string, secreto: string): Promise<string> {
  const n = normalizarCorreo(correo);
  if (n === null) throw new Error("correo-forma");
  return `${PREFIJO_PERSONA}${await hmacHex(secreto, `correo:${n}`)}`;
}

/** El mismo prefijo que usa el navegador (`PREFIJO_DEL_SUJETO` de `src/llave/aparato.ts`): una prueba mira que den lo mismo. */
const PREFIJO_DEL_SUJETO = "tinkazo.llave.sujeto.v1:";
async function sujeto(de: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${PREFIJO_DEL_SUJETO}${de}`)));
  return Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
}
/** El sujeto de una cuenta de Google, de su usuario `google:<sub>`: el que ya calcula el navegador con el token. */
export const sujetoDeGoogle = (usuario: string): Promise<string> => sujeto(usuario.slice("google:".length));
export const sujetoDelCorreo = (persona: string): Promise<string> => sujeto(`correo:${persona}`);

/** Una forma de entrar ya comprobada: su persona calculada, el sujeto de esa persona y la huella de su correo. */
export interface Forma {
  persona: string;
  sujeto: string;
  huella: string | null;
}
export interface Cuenta {
  persona: string;
  sujeto: string;
}

/** Qué abre lo que se comprobó: una cuenta (y la forma que se le une), o lo que falta. */
export type QueAbre = { abre: Cuenta; unir?: string } | { falta: "falta-google" | "falta-codigo" | "otra-cuenta" | "dos-cuentas" | "bloqueada" };

/** Síncrona: se llama adentro del tramo que escribe. */
export class Formas {
  constructor(private readonly sql: Sql) {}

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  private get hayTabla(): boolean {
    return this.filas("PRAGMA table_info(formas_de_entrar)").length > 0;
  }

  /** La cuenta a la que se unió esta forma, o null si no se unió a ninguna (o si la tabla nunca se creó). */
  unidaA(forma: string): Cuenta | null {
    if (!this.hayTabla) return null;
    const f = this.filas("SELECT persona, sujeto FROM formas_de_entrar WHERE forma = ?", forma)[0];
    return f ? { persona: String(f.persona), sujeto: String(f.sujeto) } : null;
  }

  unir(forma: string, cuenta: Cuenta, ahora: number): void {
    this.sql.exec("INSERT INTO formas_de_entrar (forma, persona, sujeto, creado) VALUES (?, ?, ?, ?)", forma, cuenta.persona, cuenta.sujeto, ahora);
  }

  /** La cuenta que ya abre esta forma: la unida, la suya si existe, o null si todavía no tiene ninguna. */
  private cuentaDe(f: Forma): Cuenta | null {
    return this.unidaA(f.persona) ?? (this.bloqueada(f.persona) === null ? null : { persona: f.persona, sujeto: f.sujeto });
  }

  /** Si con ese correo, comprobado con un código, se abre alguna cuenta, sola o con Google. Solo decide si sale un correo: nunca se contesta. */
  tieneCuenta(correo: Forma): boolean {
    // Las dos consultas siempre: el camino es el mismo con cuenta y sin ella.
    const conGoogle = this.filas("SELECT 1 AS n FROM personas WHERE huella_correo = ? LIMIT 1", correo.huella).length > 0;
    return this.cuentaDe(correo) !== null || conGoogle;
  }

  /** La persona que abre ese correo con un código: la unida o la suya, exista o no. */
  personaQueAbre(correo: string): string {
    return this.unidaA(correo)?.persona ?? correo;
  }

  /**
   * Lo que falta para que un Google sin cuenta abra una, si su correo (`delCorreo`, la persona de ese correo, o null si es de Gmail) ya
   * tiene la suya. Lo miran todas las rutas que podrían crear una segunda: después ya no se juntan.
   */
  faltaParaGoogle(google: string, delCorreo: string | null): "falta-codigo" | "bloqueada" | null {
    if (delCorreo === null || this.unidaA(google) !== null || this.bloqueada(google) !== null) return null;
    const cuenta = this.personaQueAbre(delCorreo);
    const bloqueada = this.bloqueada(cuenta);
    return bloqueada === null ? null : bloqueada ? "bloqueada" : "falta-codigo";
  }

  /** null si esa persona no existe. */
  private bloqueada(persona: string): boolean | null {
    const f = this.filas("SELECT bloqueada FROM personas WHERE persona = ?", persona)[0];
    return f ? Number(f.bloqueada) !== 0 : null;
  }

  /** Con el código solo. */
  conCorreo(correo: Forma): QueAbre {
    const suya = this.cuentaDe(correo);
    if (suya) return { abre: suya };
    // Iba a nacer una cuenta: antes, si ese correo ya entró con Google. Con dos no se elige ninguna: lo dice el Google que muestre.
    const conGoogle = this.filas("SELECT bloqueada FROM personas WHERE huella_correo = ?", correo.huella);
    if (conGoogle.length === 0) return { abre: correo };
    return { falta: conGoogle.some((f) => Number(f.bloqueada) === 0) ? "falta-google" : "bloqueada" };
  }

  /** Con Google solo. `delCorreo` es la forma del correo de ese Google, o null si es de Gmail, que nunca entra con un código. */
  conGoogle(google: Forma, delCorreo: Forma | null): QueAbre {
    const suya = this.cuentaDe(google);
    if (suya) return { abre: suya };
    const falta = this.faltaParaGoogle(google.persona, delCorreo?.persona ?? null);
    return falta ? { falta } : { abre: google };
  }

  /** Con las dos pruebas: la forma que todavía no tiene cuenta se une a la otra. Si las dos ya tienen la suya, no se junta nada. */
  conLosDos(correo: Forma, google: Forma): QueAbre {
    if (correo.huella === null || correo.huella !== google.huella) return { falta: "otra-cuenta" };
    const deCorreo = this.cuentaDe(correo);
    const deGoogle = this.cuentaDe(google);
    if ([deCorreo, deGoogle].some((c) => c !== null && this.bloqueada(c.persona))) return { falta: "bloqueada" };
    if (deCorreo && deGoogle) return deCorreo.persona === deGoogle.persona ? { abre: deGoogle } : { falta: "dos-cuentas" };
    return deCorreo ? { abre: deCorreo, unir: google.persona } : { abre: deGoogle ?? google, unir: correo.persona };
  }

  /** Deshace la unión de una forma. No toca nada más. */
  soltar(forma: string): void {
    this.sql.exec("DELETE FROM formas_de_entrar WHERE forma = ?", forma);
  }

  /** Deja anotado que esta forma abría esa cuenta hasta ahora. */
  recordarSuelta(forma: string, persona: string, ahora: number): void {
    this.sql.exec("INSERT OR IGNORE INTO formas_sueltas (forma, persona, creado) VALUES (?, ?, ?)", forma, persona, ahora);
  }

  /** Si el buzón de este correo cambió de manos alguna vez (`formas-a-mano.ts`): lo que se hizo con él antes puede ser de otra persona. */
  cambioDeManos(correo: string): boolean {
    return this.filas("SELECT 1 AS n FROM formas_sueltas WHERE forma = ? LIMIT 1", correo).length > 0;
  }

  /**
   * Con qué se entra a la cuenta de un correo: el código, si abre alguna o si ese correo ya entró con Google, y cada Google unido a la
   * que abre el código o a alguna de las que abría antes de soltarlo (`deAntes`). Para `formas-a-mano.ts`. Vacío si las tablas nunca se
   * crearon.
   */
  delCorreo(correo: string, huella: string): Array<{ forma: string; desde: number; deAntes?: true }> {
    if (!this.hayTabla) return [];
    const union = this.filas("SELECT persona, creado FROM formas_de_entrar WHERE forma = ?", correo)[0];
    const cuenta = String(union?.persona ?? correo);
    const primera = this.filas("SELECT MIN(creada) AS creada FROM personas WHERE persona = ? OR huella_correo = ?", cuenta, huella)[0]?.creada;
    const desde = union?.creado ?? primera;
    const suya = desde === null || desde === undefined ? [] : [{ forma: correo, desde: Number(desde) }];
    const googles = this.filas("SELECT forma, persona, creado FROM formas_de_entrar WHERE (persona = ? OR persona IN (SELECT persona FROM formas_sueltas WHERE forma = ?)) AND forma <> ? ORDER BY creado, forma", cuenta, correo, correo);
    return [...suya, ...googles.map((f) => ({ forma: String(f.forma), desde: Number(f.creado), ...(f.persona === cuenta ? {} : { deAntes: true as const }) }))];
  }

  /** Cuántas formas están unidas a una cuenta. */
  get cuantas(): number {
    return this.hayTabla ? Number(this.filas("SELECT COUNT(*) AS n FROM formas_de_entrar")[0]?.n ?? 0) : 0;
  }
}

/** Las uniones para el exporte semanal, solo si hay alguna. Los códigos no van: son de paso. */
export function exportarFormas(sql: Sql): Record<string, Array<Record<string, unknown>>> {
  if (new Formas(sql).cuantas === 0) return {};
  const sueltas = sql.exec("SELECT * FROM formas_sueltas ORDER BY creado, forma, persona").toArray();
  return { formas_de_entrar: sql.exec("SELECT * FROM formas_de_entrar ORDER BY creado, forma").toArray(), ...(sueltas.length > 0 ? { formas_sueltas: sueltas } : {}) };
}
