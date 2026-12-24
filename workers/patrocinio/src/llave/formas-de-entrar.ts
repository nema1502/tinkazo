/**
 * Qué forma de entrar abre qué cuenta (issue 854): Google, o el correo con un código. Cada forma tiene su propia persona, calculada
 * (`personaDe` y `personaDelCorreo`), y mientras nadie una nada es la que abre, como siempre. La tabla guarda solo las uniones: una
 * forma que nunca tuvo cuenta y la cuenta que abre desde entonces. Sin fila, no cambia nada, y borrar la fila deshace la unión.
 *
 * Una cuenta que ya existe se abre siempre con su propia forma, sin pedir otra cosa. Las dos pruebas se piden solo cuando iba a nacer
 * una segunda cuenta para el mismo correo, y una sola vez. Que el texto del correo coincida no alcanza: el buzón de una empresa pasa
 * de una persona a otra.
 *
 * Lo que ya se unió se respeta también con el correo propio apagado: si no, quien entra con Google perdería de vista su cuenta.
 */
import type { Sql } from "../cupos";
import { PREFIJO_PERSONA, hmacHex, normalizarCorreo } from "./personas";

const TABLA = [
  "CREATE TABLE IF NOT EXISTS formas_de_entrar (forma TEXT PRIMARY KEY, persona TEXT NOT NULL, sujeto TEXT NOT NULL, creado INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS formas_de_entrar_persona ON formas_de_entrar (persona)",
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
    const conCodigo = delCorreo && this.cuentaDe(delCorreo);
    if (!conCodigo) return { abre: google };
    return { falta: this.bloqueada(conCodigo.persona) ? "bloqueada" : "falta-codigo" };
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

  /** Cuántas formas están unidas a una cuenta. */
  get cuantas(): number {
    return this.hayTabla ? Number(this.filas("SELECT COUNT(*) AS n FROM formas_de_entrar")[0]?.n ?? 0) : 0;
  }
}

/** Las uniones para el exporte semanal, solo si hay alguna. Los códigos no van: son de paso. */
export function exportarFormas(sql: Sql): Record<string, Array<Record<string, unknown>>> {
  return new Formas(sql).cuantas === 0 ? {} : { formas_de_entrar: sql.exec("SELECT * FROM formas_de_entrar ORDER BY creado, forma").toArray() };
}
