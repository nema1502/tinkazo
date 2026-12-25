/**
 * Los cupones del portero de mainnet: cómo se lee un código, su huella, los lotes y el canje.
 *
 * Un cupón son 12 caracteres del alfabeto de Crockford (60 bits). En el servidor queda solo su
 * huella, HMAC-SHA256 del código normalizado con `CUPON_SECRETO`: ni el código en claro ni el
 * secreto se guardan ni se anotan. Rotar el secreto anula todos los cupones vivos.
 *
 * Canjear es una sola jugada síncrona, adentro de una transacción: comprobar y gastar sin un
 * `await` en el medio. La huella se calcula antes (es asíncrona) y la sesión de Pollar se
 * verifica antes; acá ya no se espera a nadie. El reloj entra como argumento (`ahora`, en ms).
 *
 * `normalizar` vive en `cupon-codigo.ts`, que no depende de nada: la pueden importar el sitio
 * y la herramienta, y las tres pasan el mismo vector (`cupon-vectores.json`).
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { DIA_MS, inicioDelMesQueVieneBolivia, instanteDelGratisMes, mesBolivia } from "./config";
import { MAX_SORTEOS_POR_CUPON, normalizar } from "./cupon-codigo";
import { type Cupos, type Sql, entre, texto } from "./cupos";
import { CAMINO_SIN_CORREO, empezoConLaLlave, ponerAlDia } from "./llave/conciliacion";
import { MARCAR_CORREO } from "./llave/correo-probado";
import { REF_DEL_REGALO_DE_LA_LLAVE, algunoCanjeoElLote, anotarCorreoDelCanje, delMismoCorreo } from "./llave/mismo-correo";

export { ALFABETO, LARGO_CUPON, MAX_SORTEOS_POR_CUPON, mostrar, normalizar } from "./cupon-codigo";

/** Lo más corto que se acepta de `CUPON_SECRETO`: 32 bytes al azar. */
export const SECRETO_MINIMO = 32;
const HUELLA = /^[0-9a-f]{64}$/;

/** La huella de un código ya normalizado: HMAC-SHA256 con el secreto, en hexadecimal. Sin secreto (o corto) no hay huella. */
export async function huella(codigo: string, secreto: string): Promise<string> {
  if (normalizar(codigo) !== codigo) throw new Error("cupon-forma");
  if (typeof secreto !== "string" || secreto.length < SECRETO_MINIMO) throw new Error("cupon-secreto");
  const enc = new TextEncoder();
  const clave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", clave, enc.encode(codigo)));
  return Array.from(firma, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Techo en el código: cuántos usos de cupones nuevos se crean por día (UTC), aunque se filtre la clave de cupones. */
export const TECHO_CUPONES_DIA = 500;
/**
 * Techo en el código: cuántos sorteos oficiales prometen los cupones nuevos de un día (UTC), contando usos por sorteos,
 * aunque se filtre la clave de cupones. Sin esto, 500 cupones de un uso y 50 sorteos, cada uno en su lote, prometían
 * 25.000 sorteos en un día. Va en su propio ajuste (`cupones_sorteos_dia:`), aparte de los sorteos dados a mano.
 */
export const TECHO_SORTEOS_CUPONES_DIA = 500;
/** Cuántos códigos entran en un pedido. */
export const MAX_CODIGOS_POR_PEDIDO = 500;
/** El nombre de un lote: minúsculas, números y guiones, hasta 64 (`space-apps-14nov`). */
export const FORMA_LOTE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const LOTE = FORMA_LOTE;

export interface LoteNuevo {
  lote: string;
  /** Las huellas de los códigos (ver `huella`), nunca los códigos. */
  huellas: string[];
  /** Los sorteos oficiales que trae cada canje. */
  sorteos: number;
  /** Cuántos días valen esos sorteos desde el canje. */
  dias: number;
  /** Hasta cuándo se canjea, en ms (inclusive). */
  vence: number;
  /** Cuántas personas pueden usar cada código. */
  usos: number;
}

export type Creados = { ok: true; creados: number; repetidos: number } | { ok: false; motivo: "cuerpo" | "techo" };

/** Cómo terminó un alta a mano. */
export type AltaAMano = { ok: true; repetido: boolean; altaNueva: boolean } | { ok: false; motivo: "ref-usado" | "techo-altas" | "techo-sorteos" };

/** Cómo terminó dar sorteos a mano a una cuenta del libro. */
export type DadoAMano = { ok: true; repetido: boolean } | { ok: false; motivo: "fuera-del-libro" | "ref-usado" | "techo-sorteos" };

/** Cómo terminó el acceso de quien organiza una campaña. `liberaEn` es cuándo se libera el lugar más viejo del tope del día. */
export type AccesoOrganizadora =
  | { ok: true; ya: boolean; altaNueva: boolean }
  | { ok: false; motivo: "evento-usado" | "evento-devuelto" | MotivoFreno }
  | { ok: false; motivo: "cupo"; liberaEn: number };

/** El prefijo del `ref` de los sorteos de quien organiza: `campana:<evento>`. Con el evento, cada campaña da sus sorteos una sola vez. */
export const REF_CAMPANA = "campana:";

/**
 * Lo que queda de la inscripción de una campaña que Tinkazo devuelve (`devolverOrganizadora`): los sorteos que dio (`dados`, cero si
 * la sala nunca le dio el acceso), los que ya se usaron y los que se quitaron. `repetido` si ese evento ya se había devuelto: los
 * números son los de la primera vez.
 */
export type CampanaDevuelta =
  | { ok: true; repetido: boolean; dados: number; usados: number; quitados: number }
  | { ok: false; motivo: "otra-cuenta" };

/** El día UTC de un instante, `AAAA-MM-DD`: la clave de los techos diarios. */
const diaUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Lo que puede frenar un canje que por lo demás vale (el piso de créditos, la pausa a mano). No gasta el cupón. */
export type MotivoFreno = "altas-pausadas";

export type Canje =
  | { ok: true; repetido: boolean; sorteosSumados: number; lote: string; altaNueva: boolean }
  | { ok: false; motivo: "cupon-no-existe" | "cupon-anulado" | "cupon-usado" | "lote-usado" | "cuenta-de-otro" | MotivoFreno }
  | { ok: false; motivo: "cupon-vencido"; vence: number };

/**
 * Por qué no se dio el regalo de bienvenida aunque la cuenta quedó activada: un freno puesto a mano, el piso, el margen del
 * regalo por encima del piso o Pollar sin saldo. `sin-alta`: una renovación del gratis por mes sin un alta donde ponerla (ni la
 * suya, ni la de su cuenta, ni la que recibió su primer regalo): la renovación nunca crea un alta. `otro-camino`: el correo de
 * la persona ya tuvo su regalo por la llave de quien organiza, o con otra cuenta (`regalos_unicos`), o es una renovación de
 * quien empezó con la llave, que los renueva solo por ella.
 */
export type CausaRegalo = "cerrado" | "dia" | "hora" | "conexion" | "mes" | "piso" | "margen" | "creditos" | "sin-alta" | "otro-camino";

/**
 * Lo que se sabe del correo de la persona para su primer regalo, con la llave de quien organiza prendida: su huella;
 * `sin-correo` si su ficha no tiene un correo que leer (el regalo sale sin huella, con una fila de marca en `regalos_unicos`:
 * es el límite del diseño); o `pendiente` si ahora no se pudo leer sin esperar (el turno de las fichas sin lugar, o una ficha
 * que el proveedor no pudo dar) o no se pidió porque el regalo no saldría igual. Con `pendiente` el regalo sale como sin la
 * llave, sin fila, y queda pendiente de conciliar (`llave/conciliacion.ts`): nunca se pierde ni espera por la ficha.
 */
export type CorreoDelRegalo = { huella: string } | "sin-correo" | "pendiente";
export { CAMINO_SIN_CORREO };

/**
 * Cómo terminó la bienvenida: `dado` (se sumaron los sorteos), `lleno` (activada, sin regalo) o `ya` (ya los había recibido).
 * `renovado` dice si es el gratis de un mes siguiente (la persona ya lo había recibido alguna vez): solo con el gratis por mes.
 */
export type Bienvenida =
  | { ok: true; regalo: "dado" | "lleno" | "ya"; sorteosSumados: number; altaNueva: boolean; causa: CausaRegalo | null; renovado?: boolean }
  | { ok: false; motivo: "cuenta-de-otro" | "altas-pausadas" | "bienvenida-llena" };

/**
 * La referencia del regalo de una persona: la del derecho (única, así el regalo es uno por persona) y la del alta que nace por
 * este camino. Nunca se anota: lleva el id de la persona.
 */
const PREFIJO_BIENVENIDA = "gratis:";
/** La referencia del alta de quien ganó en un evento pagado empieza así, y el tope de la puerta general cuenta solo las `gratis:` (`ganadoras.ts`). */
export const ALTA_DE_QUIEN_GANO = "gano:";
export const refDeBienvenida = (usuario: string): string => `${PREFIJO_BIENVENIDA}${usuario}`;
/**
 * La referencia del gratis de un mes siguiente, con el gratis por mes: `mes:<AAAA-MM>:<persona>`, con el mes de Bolivia. La
 * primera vez sigue siendo `gratis:<persona>`, así los frenos por día, hora y conexión y el correo cuentan solo personas nuevas,
 * y el código de antes ve `gratis:` y contesta `ya`. Única: uno por persona y por mes. Nunca se anota.
 */
export const refDelMes = (usuario: string, mes: string): string => `mes:${mes}:${usuario}`;

/** Lo que mira el tope del gratis por mes: cuántas personas lo renovaron en el mes y cuántos de esos sorteos se usaron. */
export interface GratisDelMes {
  mes: string;
  dados: number;
  usados: number;
}

/** Un regalo de bienvenida, como lo mira el correo: nunca se anota, lleva el id de la persona. */
export interface RegaloParaCorreo {
  id: number;
  usuario: string;
  sorteos: number;
  vence: number;
  creado: number;
}

export interface EstadoLote {
  lote: string;
  creados: number;
  /** Canjes hechos (personas). */
  canjeados: number;
  /** Cuentas que ya tienen atados los sorteos de un cupón del lote. */
  cuentas: number;
  sorteosUsados: number;
  /** El vencimiento más tardío del lote, en ms. */
  vence: number;
  /** Si está anulado entero. */
  anulado: boolean;
  anulados: number;
}

export class Altas {
  /** `sql` es el mismo SQLite de `cupos`, que ya creó las tablas. */
  constructor(
    private readonly sql: Sql,
    private readonly cupos: Cupos,
  ) {}

  private filas(consulta: string, ...enlaces: unknown[]): Array<Record<string, unknown>> {
    return this.sql.exec(consulta, ...enlaces).toArray();
  }

  /**
   * Crea los cupones de un lote, de una vez. Una huella que ya existe no se toca y cuenta como repetida. Si los usos
   * nuevos del día pasan `TECHO_CUPONES_DIA`, o los sorteos que prometen (usos por sorteos) pasan
   * `TECHO_SORTEOS_CUPONES_DIA`, no se crea ninguno (`techo`). Lo mal escrito da `cuerpo` sin escribir nada.
   */
  crearCupones(p: LoteNuevo, ahora: number): Creados {
    if (!p || typeof p.lote !== "string" || !LOTE.test(p.lote) || !Array.isArray(p.huellas)) return { ok: false, motivo: "cuerpo" };
    if (p.huellas.length < 1 || p.huellas.length > MAX_CODIGOS_POR_PEDIDO || !p.huellas.every((h) => typeof h === "string" && HUELLA.test(h))) return { ok: false, motivo: "cuerpo" };
    if (!entre(p.sorteos, 1, MAX_SORTEOS_POR_CUPON) || !entre(p.dias, 1, 365) || !entre(p.usos, 1, TECHO_CUPONES_DIA)) return { ok: false, motivo: "cuerpo" };
    if (!entre(p.vence, ahora + 1, ahora + 3650 * DIA_MS)) return { ok: false, motivo: "cuerpo" };
    const pedidas = [...new Set(p.huellas)];
    return this.cupos.transaccion((): Creados => {
      const nuevas = pedidas.filter((h) => this.filas("SELECT 1 AS n FROM cupones WHERE huella = ?", h).length === 0);
      const dia = diaUtc(ahora);
      const clave = `cupones_dia:${dia}`;
      const claveSorteos = `cupones_sorteos_dia:${dia}`;
      const hoy = Number(this.cupos.ajuste(clave) ?? 0);
      const sorteosHoy = Number(this.cupos.ajuste(claveSorteos) ?? 0);
      const carga = nuevas.length * p.usos;
      const sorteosNuevos = carga * p.sorteos;
      if (hoy + carga > TECHO_CUPONES_DIA || sorteosHoy + sorteosNuevos > TECHO_SORTEOS_CUPONES_DIA) return { ok: false, motivo: "techo" };
      for (const h of nuevas) {
        this.sql.exec("INSERT INTO cupones (huella, lote, creado, vence, usos_max, usos, sorteos, dias, anulado) VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0)", h, p.lote, ahora, p.vence, p.usos, p.sorteos, p.dias);
      }
      if (carga > 0) {
        this.cupos.fijarAjuste(clave, String(hoy + carga), ahora);
        this.cupos.fijarAjuste(claveSorteos, String(sorteosHoy + sorteosNuevos), ahora);
      }
      return { ok: true, creados: nuevas.length, repetidos: p.huellas.length - nuevas.length };
    });
  }

  /**
   * Canjea un cupón para una persona (`usuario`, el id que dio Pollar al verificar la sesión, nunca lo que diga el
   * navegador), con su cuenta si ya se sabe. Todo en una transacción y sin esperar a nadie:
   *
   * - La misma persona con el mismo cupón otra vez: lo mismo (`repetido`), sin gastar otro uso.
   * - Si no: que exista, que no esté anulado ni vencido, que le queden usos y que la persona no tenga otro del mismo lote. Con
   *   `conLaLlave` (la llave de quien organiza prendida, con sus tablas), tampoco con la llave: la persona de la llave con el
   *   mismo correo (`llave/mismo-correo.ts`), también por la huella de su ficha (`correo`), que queda anotada con el lote.
   * - `freno` (el piso de créditos, la pausa) puede pararlo antes de escribir: el cupón no se gasta.
   * - Si pasa: un uso más, el canje, el alta si la persona no tenía (el cupón cubre la activación), sus sorteos con
   *   `ref` `cupon:<huella>:<usuario>` y, con la cuenta, la cuenta atada y en el libro.
   */
  canjear(
    p: {
      huella: string;
      usuario: string;
      cuenta: string | null;
      freno?: (c: { sorteos: number; altaNueva: boolean }) => MotivoFreno | null;
      conLaLlave?: boolean;
      /** Con la llave: la huella del correo de la persona, de su ficha (null si no se pudo leer). Ata y queda anotada con el lote. */
      correo?: string | null;
    },
    ahora: number,
  ): Canje {
    if (typeof p.huella !== "string" || !HUELLA.test(p.huella)) throw new Error("canje-huella");
    if (!texto(p.usuario, 200) || p.usuario.startsWith("cuenta:")) throw new Error("canje-usuario");
    if (p.cuenta !== null && !StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("canje-cuenta");
    const { huella: h, usuario, cuenta } = p;
    return this.cupos.transaccion((): Canje => {
      const previo = this.filas("SELECT lote FROM canjes WHERE huella = ? AND usuario = ?", h, usuario)[0];
      if (previo) {
        if (cuenta && this.cupos.atar(usuario, cuenta, ahora) === "cuenta-de-otro") return { ok: false, motivo: "cuenta-de-otro" };
        // Un canje de antes de la llave (o sin la ficha leída) también queda atado a su correo.
        if (p.conLaLlave && p.correo) anotarCorreoDelCanje(this.sql, { lote: String(previo.lote), usuario, huella: p.correo }, ahora);
        return { ok: true, repetido: true, sorteosSumados: 0, lote: String(previo.lote), altaNueva: false };
      }
      const c = this.filas("SELECT lote, vence, usos_max, usos, sorteos, dias, anulado FROM cupones WHERE huella = ?", h)[0];
      if (!c) return { ok: false, motivo: "cupon-no-existe" };
      if (Number(c.anulado)) return { ok: false, motivo: "cupon-anulado" };
      if (ahora > Number(c.vence)) return { ok: false, motivo: "cupon-vencido", vence: Number(c.vence) };
      if (Number(c.usos) >= Number(c.usos_max)) return { ok: false, motivo: "cupon-usado" };
      const lote = String(c.lote);
      if (this.filas("SELECT 1 AS n FROM canjes WHERE lote = ? AND usuario = ?", lote, usuario).length) return { ok: false, motivo: "lote-usado" };
      const correo = p.conLaLlave && p.correo ? p.correo : null;
      if (p.conLaLlave && algunoCanjeoElLote(this.sql, lote, delMismoCorreo(this.sql, usuario, correo ? [correo] : []))) return { ok: false, motivo: "lote-usado" };
      if (cuenta && this.cupos.cuentaDeOtro(usuario, cuenta)) return { ok: false, motivo: "cuenta-de-otro" };
      const sorteos = Number(c.sorteos);
      const altaNueva = this.filas("SELECT 1 AS n FROM altas WHERE usuario = ?", usuario).length === 0;
      const frenado = p.freno?.({ sorteos, altaNueva }) ?? null;
      if (frenado) return { ok: false, motivo: frenado };

      this.sql.exec("UPDATE cupones SET usos = usos + 1 WHERE huella = ?", h);
      this.sql.exec("INSERT INTO canjes (huella, usuario, lote, creado) VALUES (?, ?, ?, ?)", h, usuario, lote, ahora);
      if (altaNueva) this.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES (?, 'cupon', ?, NULL, NULL, 'autorizada', ?, ?)", usuario, `cupon:${h}`, ahora, ahora);
      this.cupos.otorgar({ usuario, cuenta: null, origen: "cupon", ref: `cupon:${h}:${usuario}`, sorteos, dias: Number(c.dias) }, ahora);
      // Con la llave, su correo queda atado a este lote: la misma persona con la llave ya no lo canjea otra vez.
      if (correo) anotarCorreoDelCanje(this.sql, { lote, usuario, huella: correo }, ahora);
      // Ya se comprobó que no choca: si igual no ata, se deshace todo.
      if (cuenta && this.cupos.atar(usuario, cuenta, ahora) !== "ok") throw new Error("canje-atar");
      return { ok: true, repetido: false, sorteosSumados: sorteos, lote, altaNueva };
    });
  }

  /**
   * Con la llave: si para canjear este cupón hay que saber ya el correo de la persona (su ficha). Solo si el código existe, vale
   * (sin anular, sin vencer, con usos), no es repetido, la persona no tiene otro del lote, alguna persona de la llave ya canjeó
   * ese lote y lo que el portero ya sabe (`delMismoCorreo`) no la ata a ninguna. En todo lo demás, el canje no necesita la
   * ficha: un código que no sirve o uno repetido no la pide, y el correo de un canje bueno se anota después, de fondo
   * (`anotarCorreoDeUnCanje`). Solo lee, sin esperas.
   */
  pideElCorreoParaCanjear(huella: string, usuario: string, ahora: number): boolean {
    if (this.filas("SELECT 1 AS n FROM canjes WHERE huella = ? AND usuario = ?", huella, usuario).length) return false;
    const c = this.filas("SELECT lote, vence, usos_max, usos, anulado FROM cupones WHERE huella = ?", huella)[0];
    if (!c || Number(c.anulado) || ahora > Number(c.vence) || Number(c.usos) >= Number(c.usos_max)) return false;
    const lote = String(c.lote);
    if (this.filas("SELECT 1 AS n FROM canjes WHERE lote = ? AND usuario = ?", lote, usuario).length) return false;
    if (this.filas("SELECT 1 AS n FROM canjes WHERE lote = ? AND substr(usuario, 1, 3) = 'v1:' LIMIT 1", lote).length === 0) return false;
    return !algunoCanjeoElLote(this.sql, lote, delMismoCorreo(this.sql, usuario));
  }

  /** Anota, después del canje, la huella del correo de quien canjeó `lote` con su cuenta del proveedor (`anotarCorreoDelCanje`). */
  anotarCorreoDeUnCanje(p: { lote: string; usuario: string; huella: string }, ahora: number): void {
    anotarCorreoDelCanje(this.sql, p, ahora);
  }

  /**
   * La bienvenida de una persona que entró con su cuenta (`usuario`, el id que dio Pollar), con su cuenta si ya se sabe. Activar
   * y regalar van separados, todo en una transacción y sin esperar a nadie:
   *
   * - Si ya recibió el regalo (existe el derecho `gratis:<usuario>`): `ya`, sin sumar nada; ata la cuenta si hace falta.
   * - Con la pausa a mano, nada nuevo: `altas-pausadas`.
   * - Activar: si no tiene alta (ni la suya ni la de su cuenta, `cuenta:G…`, la de un premio o un alta a mano), nace una con
   *   el motivo de las altas a mano (`admin`, que el código de antes ya conoce) y la referencia `gratis:<usuario>`, que dice
   *   que nació por acá. `activar` puede frenarla (el piso de créditos): `bienvenida-llena` sin escribir nada.
   * - Regalar: `regalar` dice si el regalo no entra ahora (un freno o el piso, que ya cuenta el alta recién creada). Si entra,
   *   los sorteos van al alta que vale (la nueva, la suya de antes o la de su cuenta) con la referencia `gratis:<usuario>`;
   *   si no, `lleno` y la cuenta queda activada igual. No mira si tuvo sorteos de otro origen: es uno por persona.
   * - La cuenta se ata al alta de la persona y entra al libro. Una cuenta que es de otra persona: `cuenta-de-otro`.
   *
   * Con `mensual` (el gratis por mes), `ya` es haberlo recibido este mes de Bolivia (`recibioEsteMes`), y la referencia es
   * `gratis:<usuario>` la primera vez y `mes:<AAAA-MM>:<usuario>` los meses siguientes. La primera vez vale `dias`, como siempre,
   * así el sitio nunca promete menos de lo que se da. Cada renovación vale hasta el último instante de su mes; en las últimas
   * 24 horas del mes la renovación ya es la del mes que empieza y vence al final de ese (`instanteDelGratisMes`). `regalar`
   * recibe si es una renovación: los frenos de personas nuevas no la cuentan, y el tope del mes cuenta y frena solo a ellas.
   *
   * Una renovación nunca crea un alta (que cuesta créditos): va a la suya, a la de su cuenta o, si no tiene ninguna de las dos
   * (su primer regalo fue al alta `cuenta:G…` y hoy llega sin cuenta o con esa misma), a la que recibió su primer regalo. Si hoy
   * llega con otra cuenta, esa alta no sirve: los sorteos irían a una cuenta que ya no usa y no los vería al sellar. Sin
   * ninguna, `lleno` con la causa `sin-alta`, sin escribir nada.
   *
   * Con `correo` (solo con la llave de quien organiza prendida, `CorreoDelRegalo`), el primer regalo es uno por correo entre los
   * dos caminos: si su huella ya tuvo su regalo (por la llave, o con otra persona del proveedor), se activa igual y el regalo sale
   * `lleno` con la causa `otro-camino`; si se da, la huella queda en `regalos_unicos` en la misma transacción. Sin la ficha leída
   * (`pendiente`), el regalo sale como sin la llave (con la causa de `regalar` si no sale) y queda pendiente de conciliar: nunca
   * se pierde ni espera por la ficha. Sin correo que leer (`sin-correo`), sale sin huella y deja su fila de marca. En los tres,
   * la cuenta de los regalos sin conciliar queda al día en la misma transacción (`ponerAlDia`). Una renovación no mira nada de
   * esto. Sin `correo`, como siempre.
   *
   * Con `conLlave` (la llave prendida), una renovación de quien empezó con la llave y recibió acá uno de más sale `lleno` con la
   * causa `otro-camino`: los de cada mes salen por un solo camino, el de la llave (`renuevaConLaLlave`).
   */
  darBienvenida(
    p: {
      usuario: string;
      cuenta: string | null;
      sorteos: number;
      dias: number;
      pausada: boolean;
      mensual?: boolean;
      activar: () => boolean;
      /** Ganó en un evento pagado (`ganadoras.ts`): si le nace un alta, no cuenta para el tope de la puerta general. */
      gano?: boolean;
      regalar: (c: { renovado: boolean }) => CausaRegalo | null;
      correo?: CorreoDelRegalo;
      conLlave?: boolean;
      /**
       * La persona de la llave a la que está unida esta cuenta de antes (#570), si lo está: el gratis es de la persona, uno por mes
       * entre los dos caminos. Ver `darBienvenida`.
       */
      persona?: string | null;
    },
    ahora: number,
  ): Bienvenida {
    if (!texto(p.usuario, 200) || p.usuario.startsWith("cuenta:")) throw new Error("bienvenida-usuario");
    if (p.cuenta !== null && !StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("bienvenida-cuenta");
    if (!entre(p.sorteos, 1, 1000) || !entre(p.dias, 1, 3650)) throw new Error("bienvenida-forma");
    const { usuario, cuenta } = p;
    const mensual = p.mensual === true;
    // El alta que nace por acá lleva `gratis:<usuario>`, que dice que nació por la bienvenida. La de quien ganó, otra por un día.
    const refAlta = refDeBienvenida(usuario);
    return this.cupos.transaccion((): Bienvenida => {
      if (cuenta && this.cupos.cuentaDeOtro(usuario, cuenta)) return { ok: false, motivo: "cuenta-de-otro" };
      const suya = this.cupos.altaDe(usuario);
      // Sin alta propia, la de su cuenta: la que le dio quien organizó un sorteo que ganó, o un alta a mano.
      const deSuCuenta = !suya && cuenta ? this.cupos.altaDe(`cuenta:${cuenta}`) : null;
      const persona = p.persona ?? null;
      const ya = persona !== null ? this.laPersonaYaRecibio(persona, mensual, ahora, usuario) : mensual ? this.recibioEsteMes(usuario, ahora) : this.recibioBienvenida(usuario);
      if (ya) {
        if (suya && cuenta && this.cupos.atar(usuario, cuenta, ahora) !== "ok") return { ok: false, motivo: "cuenta-de-otro" };
        return { ok: true, regalo: "ya", sorteosSumados: 0, altaNueva: false, causa: null, ...(mensual ? { renovado: false } : {}) };
      }
      const renovado = mensual && (persona !== null ? this.laPersonaRecibioAlguna(persona, usuario) : this.recibioBienvenida(usuario));
      const delMes = instanteDelGratisMes(ahora);
      if (p.pausada) return { ok: false, motivo: "altas-pausadas" };
      // La renovación de una cuenta de antes unida es de su persona (#570): va a la persona, del portero y sin cuenta, como la que
      // da la llave (`refDelMes` con la persona). No necesita un alta, no crea ninguna y no mira por qué camino empezó.
      if (renovado && persona !== null) {
        const causa = p.regalar({ renovado });
        if (causa === null) {
          this.cupos.otorgar(
            { usuario: persona, cuenta: null, origen: "gratis", ref: refDelMes(persona, mesBolivia(delMes)), sorteos: p.sorteos, dias: p.dias, vence: inicioDelMesQueVieneBolivia(delMes) - 1, pagador: "portero" },
            ahora,
          );
        }
        if (suya && cuenta && this.cupos.atar(usuario, cuenta, ahora) !== "ok") throw new Error("bienvenida-atar");
        if (causa !== null) return { ok: true, regalo: "lleno", sorteosSumados: 0, altaNueva: false, causa, renovado: true };
        return { ok: true, regalo: "dado", sorteosSumados: p.sorteos, altaNueva: false, causa: null, renovado: true };
      }
      const ref = renovado ? refDelMes(usuario, mesBolivia(delMes)) : refAlta;
      // La renovación no crea un alta: sin la suya ni la de su cuenta, la que recibió su primer regalo, si es la de su cuenta de hoy.
      const delPrimero = renovado && !suya && !deSuCuenta ? this.altaParaRenovar(usuario, cuenta) : null;
      if (renovado && !suya && !deSuCuenta && !delPrimero) {
        return { ok: true, regalo: "lleno", sorteosSumados: 0, altaNueva: false, causa: "sin-alta", renovado: true };
      }
      // El alta de otra persona (`cuenta:G…`) donde van los sorteos: la de su cuenta o la de su primer regalo.
      const ajena = deSuCuenta ?? delPrimero;
      const altaNueva = !suya && !ajena;
      if (altaNueva) {
        if (!p.activar()) return { ok: false, motivo: "bienvenida-llena" };
        this.sql.exec(
          "INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) " +
            "VALUES (?, 'admin', ?, NULL, NULL, 'autorizada', ?, ?)",
          usuario,
          p.gano === true ? `${ALTA_DE_QUIEN_GANO}${usuario}` : refAlta,
          ahora,
          ahora,
        );
      }
      // El primer regalo es uno por correo entre los dos caminos: con la huella de un correo que ya lo tuvo, no se da.
      const correo = renovado ? undefined : p.correo;
      const huella = typeof correo === "object" ? correo.huella : null;
      const porElOtro = renovado ? p.conLlave === true && this.renuevaConLaLlave(usuario) : huella !== null && this.huellaDeOtro(huella, usuario);
      const causa: CausaRegalo | null = porElOtro ? "otro-camino" : p.regalar({ renovado });
      if (causa === null) {
        // A la de su cuenta (o la de su primer regalo), con esa cuenta (como el alta a mano); a la suya, sin cuenta: la pone
        // `atar`, enseguida.
        const dueno = ajena ? { usuario: ajena.usuario, cuenta: ajena.cuenta ?? cuenta } : { usuario, cuenta: null };
        // La renovación del mes vale hasta el último instante de su mes de Bolivia (`quedan` la cuenta mientras `vence > ahora`).
        // La primera vez, `dias`, también con el gratis por mes.
        const vence = renovado ? { vence: inicioDelMesQueVieneBolivia(delMes) - 1 } : {};
        this.cupos.otorgar({ ...dueno, origen: "gratis", ref, sorteos: p.sorteos, dias: p.dias, ...vence }, ahora);
        if (huella !== null) this.sql.exec("INSERT OR IGNORE INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', ?, ?, ?)", huella, usuario, ref, ahora);
        // Sin correo que leer, su fila de marca: así la cuenta de los regalos sin huella llega a cero sin volver a preguntar.
        if (correo === "sin-correo") this.sql.exec("INSERT OR IGNORE INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, ?, ?, ?, ?)", `sin-correo|${ref}`, CAMINO_SIN_CORREO, usuario, ref, ahora);
        // Con la llave prendida, la cuenta de los regalos sin conciliar queda al día en la misma jugada: un regalo `pendiente`
        // (sin su fila) entra a la lista que concilia el conciliador de fondo, y uno con su fila solo mueve hasta dónde se miró.
        if (correo !== undefined) ponerAlDia(this.sql);
      }
      // Ya se comprobó que no choca: si igual no ata, se deshace todo.
      if (!ajena && cuenta && this.cupos.atar(usuario, cuenta, ahora) !== "ok") throw new Error("bienvenida-atar");
      const extra = mensual ? { renovado } : {};
      if (causa !== null) return { ok: true, regalo: "lleno", sorteosSumados: 0, altaNueva, causa, ...extra };
      return { ok: true, regalo: "dado", sorteosSumados: p.sorteos, altaNueva, causa: null, ...extra };
    });
  }

  /**
   * Anota que el proveedor comprobó el correo de esta cuenta (`sesionPruebaElCorreo`): solo con eso se une sola al entrar la persona
   * con el Google de Tinkazo (`uniones.ts`). Repetirlo no cambia nada, y a una que el relleno había dejado sin probar la marca. Sin
   * la tabla no hace nada. Devuelve si la marca quedó escrita (o ya estaba), para que quien llama la recuerde solo si es así.
   */
  marcarCorreoProbado(usuario: string, ahora: number): boolean {
    try {
      this.sql.exec(MARCAR_CORREO, usuario, 1, ahora);
      return true;
    } catch {
      // Sin la tabla (una base de antes, o una instalación sin las uniones) no se anota: queda el camino de las dos sesiones.
      return false;
    }
  }

  /**
   * Si la huella de este correo ya tuvo su regalo por otro lado (`regalos_unicos`): por la llave de quien organiza, o con otra
   * persona del proveedor. La fila de esta misma persona del proveedor no cuenta. Solo lee: la usa también `/v1/alta/estado`.
   */
  huellaDeOtro(huella: string, usuario: string): boolean {
    const f = this.filas("SELECT camino, quien FROM regalos_unicos WHERE huella = ?", huella)[0];
    return f !== undefined && !(f.camino === "proveedor" && f.quien === usuario);
  }

  /**
   * Si la persona de la llave (#570) ya recibió lo que le toca, por cualquiera de los dos caminos: con el gratis por mes, lo de este
   * mes (su renovación, su primer regalo de la llave dado este mes, o lo de este mes de alguna de sus cuentas de antes); sin él,
   * alguna vez. Sus cuentas de antes son las de `uniones`, el `usuario` que pregunta (el que llegó a la persona, también solo por su
   * cuenta G) y los regalos del proveedor que caen en su bolsa (`regalosDeAntes`): la misma regla que la bolsa. Solo lee.
   */
  laPersonaYaRecibio(persona: string, mensual: boolean, ahora: number, usuario: string | null = null): boolean {
    if (!mensual) return this.laPersonaRecibioAlguna(persona, usuario);
    const mes = mesBolivia(instanteDelGratisMes(ahora));
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", refDelMes(persona, mes)).length > 0) return true;
    const primero = this.filas("SELECT creado FROM derechos WHERE ref = ?", `${REF_DEL_REGALO_DE_LA_LLAVE}${persona}`)[0];
    if (primero !== undefined && mesBolivia(instanteDelGratisMes(Number(primero.creado))) === mes) return true;
    if (this.cuentasDeAntes(persona, usuario).some((u) => this.recibioEsteMes(u, ahora))) return true;
    return this.cupos.regalosDeAntes(persona).some((r) => r.ref.startsWith(`mes:${mes}:`) || (r.ref.startsWith(PREFIJO_BIENVENIDA) && mesBolivia(instanteDelGratisMes(r.creado)) === mes));
  }

  /**
   * Si la persona de la llave (#570) recibió alguna vez su primer regalo, por la llave o con alguna de sus cuentas de antes (las de
   * `laPersonaYaRecibio`). Solo lee.
   */
  laPersonaRecibioAlguna(persona: string, usuario: string | null = null): boolean {
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", `${REF_DEL_REGALO_DE_LA_LLAVE}${persona}`).length > 0) return true;
    if (this.cuentasDeAntes(persona, usuario).some((u) => this.recibioBienvenida(u))) return true;
    return this.cupos.regalosDeAntes(persona).length > 0;
  }

  /** Los usuarios del proveedor unidos a la persona y el que pregunta, sin repetir. Solo lee. */
  private cuentasDeAntes(persona: string, usuario: string | null): string[] {
    return [...new Set([...(usuario !== null ? [usuario] : []), ...this.cupos.usuariosDeAntes(persona)])];
  }

  /** Si los gratis de cada mes de esta persona del proveedor salen solo por la llave: empezó con ella (`empezoConLaLlave`). Solo lee. */
  renuevaConLaLlave(usuario: string): boolean {
    return empezoConLaLlave(this.sql, usuario);
  }

  /** Si la persona ya recibió el regalo de bienvenida alguna vez. Solo lee. */
  recibioBienvenida(usuario: string): boolean {
    return this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", refDeBienvenida(usuario)).length > 0;
  }

  /**
   * El alta donde quedó el primer regalo de la persona (`gratis:<persona>`): la suya o la de la cuenta con que lo recibió
   * (`cuenta:G…`). `null` si nunca lo recibió o esa alta ya no está. Solo lee.
   */
  private altaDelPrimerRegalo(usuario: string): ReturnType<Cupos["altaDe"]> {
    const d = this.filas("SELECT usuario FROM derechos WHERE ref = ?", refDeBienvenida(usuario))[0];
    return d ? this.cupos.altaDe(String(d.usuario)) : null;
  }

  /**
   * El alta del primer regalo, solo si sirve para la renovación de hoy: la sesión llega sin cuenta o con la misma cuenta de esa
   * alta. Con otra cuenta, `null`: los sorteos quedarían en una cuenta que la persona ya no usa. Solo lee.
   */
  private altaParaRenovar(usuario: string, cuenta: string | null): ReturnType<Cupos["altaDe"]> {
    const primera = this.altaDelPrimerRegalo(usuario);
    if (!primera || cuenta === null) return primera;
    const suCuenta = primera.cuenta ?? (primera.usuario.startsWith("cuenta:") ? primera.usuario.slice("cuenta:".length) : null);
    return suCuenta === cuenta ? primera : null;
  }

  /**
   * Si una renovación del gratis por mes de esta persona, con esta cuenta, no tendría un alta donde ir (`darBienvenida` la
   * contestaría `lleno` con la causa `sin-alta`): ni la suya, ni la de su cuenta, ni la de su primer regalo que sirva. Lo mira
   * el estado, para no ofrecer lo que no se puede dar. Solo lee.
   */
  renovacionSinAlta(usuario: string, cuenta: string | null): boolean {
    if (this.cupos.altaDe(usuario)) return false;
    if (cuenta && this.cupos.altaDe(`cuenta:${cuenta}`)) return false;
    return this.altaParaRenovar(usuario, cuenta) === null;
  }

  /**
   * Si la persona ya recibió el gratis del mes de Bolivia de `ahora`: su `mes:<AAAA-MM>:<persona>`, o su primer regalo
   * (`gratis:<persona>`) dado en este mismo mes. Así el regalo de antes cuenta como el gratis del mes en que se dio. El mes del
   * primer regalo se cuenta con el mismo reloj que el de ahora (`instanteDelGratisMes`): uno dado en las últimas 24 horas del
   * mes es del mes que empieza, como la renovación y el tope. Solo lee.
   */
  recibioEsteMes(usuario: string, ahora: number): boolean {
    const mes = mesBolivia(instanteDelGratisMes(ahora));
    if (this.filas("SELECT 1 AS n FROM derechos WHERE ref = ?", refDelMes(usuario, mes)).length > 0) return true;
    const primero = this.filas("SELECT creado FROM derechos WHERE ref = ?", refDeBienvenida(usuario))[0];
    return primero !== undefined && mesBolivia(instanteDelGratisMes(Number(primero.creado))) === mes;
  }

  /**
   * Las renovaciones del gratis del mes de Bolivia de `ahora` (con el reloj de `instanteDelGratisMes`), entre todas las
   * personas de los dos caminos (las de la llave llevan la misma referencia, `refDelMes`, con su persona `v1:…`): cuántas se
   * dieron (`mes:<mes>:`) y cuántos de esos sorteos se usaron. Lo que mira el tope del mes, que acota
   * solo lo que se repite cada mes: los primeros regalos (`gratis:`) no cuentan, tienen sus frenos de siempre. Por el rango de
   * `ref` (el índice de su clave única): se leen solo las filas del mes. Solo lee.
   */
  gratisDelMes(ahora: number): GratisDelMes {
    const mes = mesBolivia(instanteDelGratisMes(ahora));
    const renovados = this.filas(
      "SELECT COUNT(*) AS n, COALESCE(SUM(usados), 0) AS u FROM derechos WHERE ref >= ? AND ref < ?",
      `mes:${mes}:`,
      `mes:${mes};`,
    )[0];
    return { mes, dados: Number(renovados?.n ?? 0), usados: Number(renovados?.u ?? 0) };
  }

  /**
   * Los regalos de bienvenida que siguen al derecho `despuesDe` (su id), en el orden en que se dieron y de a `cuantos`: los que
   * mira el correo de bienvenida. De cada uno, solo lo que el correo necesita: la persona (sale de la referencia
   * `gratis:<persona>`), sus sorteos, su vencimiento y cuándo se dio. Solo lee.
   */
  regalosParaCorreo(despuesDe: number, cuantos: number): RegaloParaCorreo[] {
    const filas = this.filas(
      "SELECT id, ref, sorteos, vence, creado FROM derechos WHERE origen = 'gratis' AND ref LIKE 'gratis:%' AND id > ? ORDER BY id LIMIT ?",
      despuesDe,
      cuantos,
    );
    return filas.map((f) => ({
      id: Number(f.id),
      usuario: String(f.ref).slice(PREFIJO_BIENVENIDA.length),
      sorteos: Number(f.sorteos),
      vence: Number(f.vence),
      creado: Number(f.creado),
    }));
  }

  /** El id del último regalo de bienvenida dado, o 0 si no hay ninguno: desde dónde empieza a mirar el correo al prenderse. */
  ultimoRegalo(): number {
    return Number(this.filas("SELECT COALESCE(MAX(id), 0) AS n FROM derechos WHERE origen = 'gratis' AND ref LIKE 'gratis:%'")[0]?.n ?? 0);
  }

  /** Cuántos regalos de bienvenida se dieron después de `desde` (ms): lo que miran los frenos por día y por hora. */
  regalosDesde(desde: number): number {
    return Number(this.filas("SELECT COUNT(*) AS n FROM derechos WHERE origen = 'gratis' AND ref LIKE 'gratis:%' AND creado > ?", desde)[0]?.n ?? 0);
  }

  /** Cómo va un lote, para el informe. null si no existe. Sin códigos, personas ni cuentas: solo cifras. */
  estadoDelLote(lote: string): EstadoLote | null {
    const f = this.filas("SELECT COUNT(*) AS creados, COALESCE(MAX(vence), 0) AS vence, COALESCE(SUM(anulado), 0) AS anulados FROM cupones WHERE lote = ?", lote)[0];
    const creados = Number(f?.creados ?? 0);
    if (!creados) return null;
    const canjeados = Number(this.filas("SELECT COUNT(*) AS n FROM canjes WHERE lote = ?", lote)[0]?.n ?? 0);
    // Las personas de la llave (`v1:`) canjean sin cuenta: cada una cuenta como la suya. Sin nombrar `derechos.pagador`, que
    // puede faltar.
    const d = this.filas(
      "SELECT COUNT(DISTINCT d.cuenta) + COUNT(DISTINCT CASE WHEN d.cuenta IS NULL AND k.usuario LIKE 'v1:%' THEN k.usuario END) AS cuentas, " +
        "COALESCE(SUM(d.usados), 0) AS usados FROM canjes k JOIN derechos d ON d.ref = 'cupon:' || k.huella || ':' || k.usuario WHERE k.lote = ?",
      lote,
    )[0];
    const anulados = Number(f?.anulados ?? 0);
    return { lote, creados, canjeados, cuentas: Number(d?.cuentas ?? 0), sorteosUsados: Number(d?.usados ?? 0), vence: Number(f?.vence ?? 0), anulado: anulados === creados, anulados };
  }

  /**
   * Un alta a mano: mete en el libro una cuenta que ya existe y le da sus sorteos oficiales con `ref` `admin:<ref>`. Todo
   * en una transacción y sin esperar a nadie.
   *
   * - El mismo `ref` para la misma cuenta: lo mismo (`repetido`), sin sumar. Para otra cuenta: `ref-usado`, sin escribir.
   * - Si la cuenta todavía no estaba en el libro es un alta nueva y cuenta para `techoAltas` del día; los sorteos cuentan
   *   para `techoSorteos`. Pasado un techo, nada se escribe.
   * - Si la cuenta ya es de un alta (de una persona con cupón, o de otra alta a mano), los sorteos van a esa alta. Si
   *   no, nace un alta `cuenta:<G>` con motivo `admin`, `abierta` si la cuenta ya existe en la red.
   */
  admitirAMano(p: { cuenta: string; sorteos: number; dias: number; ref: string; abierta: boolean; techoAltas: number; techoSorteos: number }, ahora: number): AltaAMano {
    if (!StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("alta-cuenta");
    if (!entre(p.sorteos, 1, 1000) || !entre(p.dias, 1, 3650) || !texto(p.ref, 64)) throw new Error("alta-forma");
    const ref = `admin:${p.ref}`;
    return this.cupos.transaccion((): AltaAMano => {
      const previo = this.filas("SELECT cuenta FROM derechos WHERE ref = ?", ref)[0];
      if (previo) {
        if (previo.cuenta !== p.cuenta) return { ok: false, motivo: "ref-usado" };
        this.cupos.admitir(p.cuenta, "admin", ahora);
        return { ok: true, repetido: true, altaNueva: false };
      }
      const altaNueva = !this.cupos.estaEnElLibro(p.cuenta);
      const dia = diaUtc(ahora);
      const altasHoy = Number(this.cupos.ajuste(`altas_dia:${dia}`) ?? 0);
      const sorteosHoy = Number(this.cupos.ajuste(`derechos_dia:${dia}`) ?? 0);
      if (altaNueva && altasHoy + 1 > p.techoAltas) return { ok: false, motivo: "techo-altas" };
      if (sorteosHoy + p.sorteos > p.techoSorteos) return { ok: false, motivo: "techo-sorteos" };

      const duena = this.cupos.altaDeCuenta(p.cuenta);
      const usuario = duena?.usuario ?? `cuenta:${p.cuenta}`;
      if (!duena) {
        this.sql.exec(
          "INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada) VALUES (?, 'admin', ?, ?, NULL, ?, ?, ?) ON CONFLICT(usuario) DO NOTHING",
          usuario,
          ref,
          p.cuenta,
          p.abierta ? "abierta" : "autorizada",
          ahora,
          ahora,
        );
      } else if (p.abierta) this.cupos.marcarAbierta(duena.usuario, ahora);
      this.cupos.admitir(p.cuenta, "admin", ahora);
      this.cupos.otorgar({ usuario, cuenta: p.cuenta, origen: "admin", ref, sorteos: p.sorteos, dias: p.dias }, ahora);
      if (altaNueva) this.cupos.fijarAjuste(`altas_dia:${dia}`, String(altasHoy + 1), ahora);
      this.cupos.fijarAjuste(`derechos_dia:${dia}`, String(sorteosHoy + p.sorteos), ahora);
      return { ok: true, repetido: false, altaNueva };
    });
  }

  /**
   * El acceso de quien organiza una campaña con la comisión pagada (`POST /v1/alta/organizadora`): mete su cuenta en el libro y le da
   * `sorteos` sorteos oficiales por `dias` días, con `ref` `campana:<evento>`. Todo en una transacción y sin esperar a nadie. Es el
   * mismo camino del alta a mano: si la cuenta ya es de un alta (de una persona con cupón, o de otra campaña), los sorteos van a esa
   * alta; si no, nace un alta `cuenta:<G>` con motivo `admin` (el sitio solo entiende ese acceso, con sorteos para organizar), `abierta`
   * si la cuenta ya existe en la red. Lo que distingue estos sorteos es su `ref` y su origen `campana`.
   *
   * - El mismo evento con la misma cuenta otra vez: `ya`, sin sumar nada y sin mirar topes ni freno. Los que le quedan vuelven a valer `dias`
   *   días desde ahora: un evento pagado que no se hizo se pasa a otro día hasta semanas después, y sus sorteos tienen que llegar vivos a ese
   *   día. No lleva un máximo: son los mismos sorteos, ya pagados, y nunca más de los que quedan.
   *   Con otra cuenta: `evento-usado`.
   * - Tope del día: como mucho `topeDia` campañas nuevas en 24 horas entre todas las cuentas (`cupo`, con la hora en que se libera).
   * - `freno` (el piso de créditos, la pausa a mano) puede parar el alta antes de escribir: no queda nada.
   */
  admitirOrganizadora(
    p: {
      cuenta: string;
      evento: string;
      sorteos: number;
      dias: number;
      topeDia: number;
      abierta: boolean;
      freno?: (c: { sorteos: number; altaNueva: boolean }) => MotivoFreno | null;
    },
    ahora: number,
  ): AccesoOrganizadora {
    if (!StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("organizadora-cuenta");
    if (!entre(p.sorteos, 1, 1000) || !entre(p.dias, 1, 3650) || !entre(p.topeDia, 1, 100_000) || !texto(p.evento, 64)) {
      throw new Error("organizadora-forma");
    }
    const ref = `${REF_CAMPANA}${p.evento}`;
    return this.cupos.transaccion((): AccesoOrganizadora => {
      // Una inscripción que Tinkazo devolvió no vuelve a dar acceso: el pago sigue a la vista en la red, y sin esto la sala lo
      // contaría otra vez y firmaría la campaña con sus sorteos.
      if (this.filas("SELECT 1 AS n FROM campanas_devueltas WHERE evento = ?", p.evento).length > 0) return { ok: false, motivo: "evento-devuelto" };
      const previo = this.filas("SELECT cuenta FROM derechos WHERE ref = ?", ref)[0];
      if (previo) {
        if (previo.cuenta !== p.cuenta) return { ok: false, motivo: "evento-usado" };
        this.cupos.admitir(p.cuenta, "admin", ahora);
        this.sql.exec("UPDATE derechos SET vence = MAX(vence, ?) WHERE ref = ?", ahora + p.dias * DIA_MS, ref);
        return { ok: true, ya: true, altaNueva: false };
      }
      // Las campañas de las últimas 24 horas, por el rango de `ref` (`campana:` a `campana;`) para usar el índice de su clave única.
      const hoy = this.filas(
        "SELECT COUNT(*) AS n, MIN(creado) AS vieja FROM derechos WHERE ref >= 'campana:' AND ref < 'campana;' AND creado > ?",
        ahora - DIA_MS,
      )[0];
      if (Number(hoy?.n ?? 0) >= p.topeDia) return { ok: false, motivo: "cupo", liberaEn: Number(hoy?.vieja ?? ahora) + DIA_MS };
      const duena = this.cupos.altaDeCuenta(p.cuenta);
      const altaNueva = duena === null;
      const frenado = p.freno?.({ sorteos: p.sorteos, altaNueva }) ?? null;
      if (frenado) return { ok: false, motivo: frenado };
      const usuario = duena?.usuario ?? `cuenta:${p.cuenta}`;
      if (!duena) {
        this.sql.exec(
          [
            "INSERT INTO altas (usuario, motivo, ref, cuenta, pedido, estado, creada, actualizada)",
            "VALUES (?, 'admin', ?, ?, NULL, ?, ?, ?) ON CONFLICT(usuario) DO NOTHING",
          ].join(" "),
          usuario,
          ref,
          p.cuenta,
          p.abierta ? "abierta" : "autorizada",
          ahora,
          ahora,
        );
      } else if (p.abierta) this.cupos.marcarAbierta(duena.usuario, ahora);
      this.cupos.admitir(p.cuenta, "admin", ahora);
      this.cupos.otorgar({ usuario, cuenta: p.cuenta, origen: "campana", ref, sorteos: p.sorteos, dias: p.dias }, ahora);
      return { ok: true, ya: false, altaNueva };
    });
  }

  /** Si Tinkazo devolvió la inscripción de ese evento (`devolverOrganizadora`). Solo lee. */
  eventoDevuelto(evento: string): boolean {
    return this.filas("SELECT 1 AS n FROM campanas_devueltas WHERE evento = ?", evento).length > 0;
  }

  /**
   * Antes de devolver la inscripción de una campaña (`POST /v1/admin/campanas/devolver`): quita los sorteos sin usar que dio su
   * acceso y deja el evento marcado, así no vuelve a dar acceso aunque su pago siga a la vista en la red. Todo en una transacción.
   *
   * - Los usados quedan como están: quien opera descuenta su parte de lo que devuelve. Lo que queda del derecho vence ahora, así que
   *   un sorteo que vuelva a él ya no se puede usar. Un sello que entró tarde y se devuelve después (`Cupos.devolverSelloTardio`)
   *   no vuelve a ese derecho: su sorteo vuelve en uno nuevo del mismo dueño que dura un día. Un sello que la red rechazó sin entrar
   *   a ningún ledger (`Cupos.devolver`) sí vuelve al derecho vencido y no se puede usar: quien opera lo da a mano.
   * - `usados` cuenta solo los sorteos de ESTE derecho. Un evento que sorteó con sorteos de otro derecho de la cuenta sale con cero
   *   usados: antes de devolver se mira que el evento no haya sorteado (`docs/operacion.md`).
   * - Sin acceso dado (la sala nunca activó ese evento), `dados` es cero y el evento queda marcado igual.
   * - El mismo evento otra vez: `repetido`, con los números de la primera vez y sin tocar nada. Con otra cuenta que la del acceso:
   *   `otra-cuenta`, sin escribir.
   */
  devolverOrganizadora(p: { cuenta: string; evento: string; ref: string }, ahora: number): CampanaDevuelta {
    if (!StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("devolver-cuenta");
    if (!texto(p.evento, 64) || !texto(p.ref, 64)) throw new Error("devolver-forma");
    return this.cupos.transaccion((): CampanaDevuelta => {
      const antes = this.filas("SELECT cuenta, dados, usados FROM campanas_devueltas WHERE evento = ?", p.evento)[0];
      if (antes) {
        if (antes.cuenta !== p.cuenta) return { ok: false, motivo: "otra-cuenta" };
        const dados = Number(antes.dados);
        const usados = Number(antes.usados);
        return { ok: true, repetido: true, dados, usados, quitados: dados - usados };
      }
      const fila = this.filas("SELECT id, cuenta, sorteos, usados FROM derechos WHERE ref = ?", `${REF_CAMPANA}${p.evento}`)[0];
      if (fila && fila.cuenta !== p.cuenta) return { ok: false, motivo: "otra-cuenta" };
      const dados = fila ? Number(fila.sorteos) : 0;
      // Un sorteo de más que se usó (no debería pasar) no da un número negativo.
      const usados = fila ? Math.min(Number(fila.usados), dados) : 0;
      if (fila) this.sql.exec("UPDATE derechos SET sorteos = ?, vence = MIN(vence, ?) WHERE id = ?", usados, ahora, Number(fila.id));
      this.sql.exec(
        "INSERT INTO campanas_devueltas (evento, cuenta, dados, usados, ref, ms) VALUES (?, ?, ?, ?, ?, ?)",
        p.evento,
        p.cuenta,
        dados,
        usados,
        p.ref,
        ahora,
      );
      return { ok: true, repetido: false, dados, usados, quitados: dados - usados };
    });
  }

  /**
   * Sorteos dados a mano a una cuenta que ya está en el libro (una venta por QR a quien ya tiene acceso), con `ref`
   * `admin:<ref>`. Todo en una transacción y sin esperar a nadie.
   *
   * - Fuera del libro, `fuera-del-libro`: unos sorteos sin acceso no sirven (para eso está el alta a mano).
   * - El mismo `ref` para la misma cuenta: `repetido`, sin sumar. Para otra cuenta: `ref-usado`.
   * - Cuenta para el techo de sorteos dados a mano del día, el mismo del alta a mano.
   */
  darAMano(p: { cuenta: string; sorteos: number; dias: number; ref: string; techoSorteos: number }, ahora: number): DadoAMano {
    if (!StrKey.isValidEd25519PublicKey(p.cuenta)) throw new Error("dar-cuenta");
    if (!entre(p.sorteos, 1, 1000) || !entre(p.dias, 1, 3650) || !texto(p.ref, 64)) throw new Error("dar-forma");
    const ref = `admin:${p.ref}`;
    return this.cupos.transaccion((): DadoAMano => {
      const previo = this.filas("SELECT cuenta FROM derechos WHERE ref = ?", ref)[0];
      if (previo) return previo.cuenta === p.cuenta ? { ok: true, repetido: true } : { ok: false, motivo: "ref-usado" };
      if (!this.cupos.estaEnElLibro(p.cuenta)) return { ok: false, motivo: "fuera-del-libro" };
      const dia = diaUtc(ahora);
      const sorteosHoy = Number(this.cupos.ajuste(`derechos_dia:${dia}`) ?? 0);
      if (sorteosHoy + p.sorteos > p.techoSorteos) return { ok: false, motivo: "techo-sorteos" };
      const usuario = this.cupos.altaDeCuenta(p.cuenta)?.usuario ?? `cuenta:${p.cuenta}`;
      this.cupos.otorgar({ usuario, cuenta: p.cuenta, origen: "admin", ref, sorteos: p.sorteos, dias: p.dias }, ahora);
      this.cupos.fijarAjuste(`derechos_dia:${dia}`, String(sorteosHoy + p.sorteos), ahora);
      return { ok: true, repetido: false };
    });
  }

  /** Las cifras del día para `/estado`: altas de las últimas 24 horas, cupones canjeados hoy y usos de cupones creados hoy (UTC). */
  resumen(ahora: number): { altas24h: number; cuponesHoy: number; cuponesCreadosHoy: number } {
    const dia = diaUtc(ahora);
    const inicio = Date.parse(`${dia}T00:00:00.000Z`);
    return {
      altas24h: Number(this.filas("SELECT COUNT(*) AS n FROM altas WHERE creada > ?", ahora - DIA_MS)[0]?.n ?? 0),
      cuponesHoy: Number(this.filas("SELECT COUNT(*) AS n FROM canjes WHERE creado >= ?", inicio)[0]?.n ?? 0),
      cuponesCreadosHoy: Number(this.cupos.ajuste(`cupones_dia:${dia}`) ?? 0),
    };
  }

  /** Anula un lote entero o un cupón (por su huella). Lo ya canjeado no se toca: sus sorteos siguen. */
  anular(p: { lote: string } | { huella: string }): { anulados: number } {
    const [columna, valor] = "lote" in p ? ["lote", p.lote] : ["huella", p.huella];
    if (typeof valor !== "string" || !(columna === "lote" ? LOTE : HUELLA).test(valor)) throw new Error("anular-forma");
    return this.cupos.transaccion(() => {
      const anulados = Number(this.filas(`SELECT COUNT(*) AS n FROM cupones WHERE ${columna} = ? AND anulado = 0`, valor)[0]?.n ?? 0);
      this.sql.exec(`UPDATE cupones SET anulado = 1 WHERE ${columna} = ? AND anulado = 0`, valor);
      return { anulados };
    });
  }
}
