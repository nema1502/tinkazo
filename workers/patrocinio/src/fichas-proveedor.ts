/**
 * El turno de las fichas del proveedor para la huella del correo (`Pollar.fichaDelRegalo`, un `GET /v3/users`). Lo comparten
 * el regalo de las altas (`/v1/alta/gratis`, en `PuertaAltas`), el relleno de las huellas (`llave/relleno-huellas.ts`) y el
 * conciliador de fondo (`llave/conciliacion.ts`), y quien espera que se guarde su correo (`llave/contactos-pendientes.ts`), que va detrás de los regalos: todos le piden al mismo proveedor. Vive en la memoria del objeto: un
 * reinicio lo vacía.
 *
 *  - La ficha de una persona que ya está en vuelo se comparte: dos pedidos a la vez de la misma persona piden una sola.
 *  - Nunca espera un lugar: si ahora no hay, `ficha` da null y quien llama sigue sin ella. El regalo de las altas sale igual y
 *    queda pendiente de conciliar; el relleno y el conciliador cortan y vuelven después.
 *  - A lo sumo `FICHAS_EN_VUELO_MAX` en vuelo a la vez, y de esas, a lo sumo `FICHAS_DE_FONDO_EN_VUELO_MAX` del relleno y el
 *    conciliador juntos (`fondo`): las otras quedan siempre para las altas.
 *  - A lo sumo `FICHAS_POR_MINUTO` lanzadas en el último minuto entre todas, y de esas a lo sumo `FICHAS_DE_FONDO_POR_MINUTO`
 *    de fondo. El proveedor tiene un tope de unos 20 pedidos por minuto por dirección que comparten los ingresos: estas
 *    diez usan la mitad, y el fondo nunca deja a las altas sin su parte del minuto.
 *  - Quien espera que se guarde su correo (`contacto`) va detrás de todos: sale solo si hay lugar en el minuto y en vuelo, de a una y a lo
 *    sumo `FICHAS_DE_CONTACTO_POR_MINUTO`. Las demás no la cuentan, ni en el minuto ni en vuelo: con las suyas salen como mucho 12 por
 *    minuto. Si el proveedor no la da, la pausa frena solo a las suyas.
 *  - Tras una ficha que el proveedor no pudo dar (429, lenta, 5xx o una respuesta que no se entiende), nadie lanza otra hasta
 *    `PAUSA_FICHA_MS` después de que se lanzó esa ficha: la pausa se cuenta desde que salió, no desde que volvió.
 *  - Un solo relleno a la vez (`tomarRelleno` y `soltarRelleno`).
 */
import type { FichaDelRegalo } from "./pollar";

/** Tras una ficha que el proveedor no pudo dar, durante cuánto no se lanza otra, contado desde que se lanzó esa. */
export const PAUSA_FICHA_MS = 30_000;
/** Cuántas fichas puede haber en vuelo a la vez, entre todas las personas. */
export const FICHAS_EN_VUELO_MAX = 3;
/** De esas, cuántas pueden ser del relleno y el conciliador juntos. */
export const FICHAS_DE_FONDO_EN_VUELO_MAX = 1;
/** Cuántas fichas pueden salir en un minuto, entre todas menos las de quienes esperan que se guarde su correo. */
export const FICHAS_POR_MINUTO = 10;
/** De esas, cuántas pueden ser del relleno y el conciliador juntos. */
export const FICHAS_DE_FONDO_POR_MINUTO = 4;
/** Aparte, cuántas de quienes esperan que se guarde su correo: ninguna de las otras las cuenta. */
export const FICHAS_DE_CONTACTO_POR_MINUTO = 2;
const MINUTO_MS = 60_000;

/**
 * Quién pide la ficha: el regalo de las altas, el relleno y el conciliador (`fondo`), que nunca ocupan el lugar de las altas, o quien espera
 * que se guarde su correo (`contacto`), que nunca ocupa el de ninguno.
 */
export type ClaseDeFicha = "alta" | "fondo" | "contacto";

export interface TopesDelTurno {
  enVuelo: number;
  fondoEnVuelo: number;
  porMinuto: number;
  fondoPorMinuto: number;
  contactoPorMinuto: number;
  pausaMs: number;
}

const TOPES: TopesDelTurno = {
  enVuelo: FICHAS_EN_VUELO_MAX,
  fondoEnVuelo: FICHAS_DE_FONDO_EN_VUELO_MAX,
  porMinuto: FICHAS_POR_MINUTO,
  fondoPorMinuto: FICHAS_DE_FONDO_POR_MINUTO,
  contactoPorMinuto: FICHAS_DE_CONTACTO_POR_MINUTO,
  pausaMs: PAUSA_FICHA_MS,
};

export class TurnoDeFichas {
  private pausaHasta = 0;
  /** La de quienes esperan que se guarde su correo, que no frena a nadie más. */
  private pausaDeContactoHasta = 0;
  private enVuelo = 0;
  private fondoEnVuelo = 0;
  private contactoEnVuelo = false;
  /** Cuándo salió cada ficha del último minuto, y de qué clase, de la más vieja a la más nueva. */
  private lanzadas: Array<{ cuando: number; clase: ClaseDeFicha }> = [];
  private readonly porPersona = new Map<string, Promise<FichaDelRegalo>>();
  private rellenando = false;
  private readonly topes: TopesDelTurno;

  constructor(
    private readonly reloj: () => number,
    topes: Partial<TopesDelTurno> = {},
  ) {
    this.topes = { ...TOPES, ...topes };
  }

  /** Si ahora no se lanza ninguna ficha, por la pausa tras una que el proveedor no pudo dar. */
  pausado(): boolean {
    return this.reloj() < this.pausaHasta;
  }

  /** Cuántas fichas hay en vuelo ahora, sin contar la de quien espera que se guarde su correo. */
  get volando(): number {
    return this.enVuelo;
  }

  /** Las fichas del último minuto antes de `ahora` que cuentan para esa clase: las de `contacto` cuentan solo para otra de `contacto`. */
  private delMinuto(clase: ClaseDeFicha, ahora: number): Array<{ cuando: number; clase: ClaseDeFicha }> {
    this.lanzadas = this.lanzadas.filter((l) => l.cuando > ahora - MINUTO_MS);
    return clase === "contacto" ? this.lanzadas : this.lanzadas.filter((l) => l.clase !== "contacto");
  }

  /** Si ahora una ficha de esta clase podría salir: sin pausa, con lugar en vuelo y con lugar en el minuto. */
  hayLugar(clase: ClaseDeFicha, ahora = this.reloj()): boolean {
    if (ahora < this.pausaHasta || this.enVuelo >= this.topes.enVuelo) return false;
    const minuto = this.delMinuto(clase, ahora);
    if (minuto.length >= this.topes.porMinuto) return false;
    if (clase === "alta") return true;
    if (minuto.filter((l) => l.clase !== "alta").length >= this.topes.fondoPorMinuto) return false;
    if (clase === "fondo") return this.fondoEnVuelo < this.topes.fondoEnVuelo;
    return !this.contactoEnVuelo && ahora >= this.pausaDeContactoHasta && minuto.filter((l) => l.clase === "contacto").length < this.topes.contactoPorMinuto;
  }

  /**
   * Cuándo podría volver a haber lugar para una ficha de esa clase, si ahora no lo hay: el fin de la pausa o cuando sale del minuto
   * la ficha que deja un lugar. Una ficha en vuelo no tiene hora de vuelta: entonces es ahora mismo y quien llama vuelve a mirar.
   */
  proximoLugar(clase: ClaseDeFicha, ahora = this.reloj()): number {
    if (this.hayLugar(clase, ahora)) return ahora;
    const minuto = this.delMinuto(clase, ahora);
    // Con `max` lugares en el minuto y llenos, se libera uno cuando sale del minuto la que lo ocupa.
    const libera = (lista: Array<{ cuando: number }>, max: number): number => (lista.length >= max ? (lista[lista.length - max]?.cuando ?? ahora) + MINUTO_MS : 0);
    const deFondo = clase === "alta" ? 0 : libera(minuto.filter((l) => l.clase !== "alta"), this.topes.fondoPorMinuto);
    const deContacto = clase === "contacto" ? Math.max(this.pausaDeContactoHasta, libera(minuto.filter((l) => l.clase === "contacto"), this.topes.contactoPorMinuto)) : 0;
    return Math.max(ahora, this.pausaHasta, libera(minuto, this.topes.porMinuto), deFondo, deContacto);
  }

  /**
   * La ficha de `usuario`, pedida con `pedir`: la que ya está en vuelo para esa persona, o una nueva si ahora hay lugar para su
   * clase (`hayLugar`). null si no lo hay: nunca espera. Si el proveedor no la pudo dar, arma la pausa desde el momento en que
   * se lanzó. Una falla de `pedir` (que no debería lanzar) también la arma.
   */
  ficha(usuario: string, pedir: () => Promise<FichaDelRegalo>, clase: ClaseDeFicha = "alta"): Promise<FichaDelRegalo> | null {
    const enCurso = this.porPersona.get(usuario);
    if (enCurso) return enCurso;
    const lanzada = this.reloj();
    if (!this.hayLugar(clase, lanzada)) return null;
    const fondo = clase === "fondo", contacto = clase === "contacto";
    if (contacto) this.contactoEnVuelo = true;
    else this.enVuelo++;
    if (fondo) this.fondoEnVuelo++;
    this.lanzadas.push({ cuando: lanzada, clase });
    const promesa = (async (): Promise<FichaDelRegalo> => {
      try {
        const f = await pedir();
        if (!f.ok && f.falla !== "definitiva") this.pausar(lanzada, clase);
        return f;
      } catch (e) {
        this.pausar(lanzada, clase);
        throw e;
      } finally {
        if (contacto) this.contactoEnVuelo = false;
        else this.enVuelo--;
        if (fondo) this.fondoEnVuelo--;
        this.porPersona.delete(usuario);
      }
    })();
    this.porPersona.set(usuario, promesa);
    return promesa;
  }

  private pausar(lanzada: number, clase: ClaseDeFicha): void {
    const hasta = lanzada + this.topes.pausaMs;
    if (clase === "contacto") this.pausaDeContactoHasta = Math.max(this.pausaDeContactoHasta, hasta);
    else this.pausaHasta = Math.max(this.pausaHasta, hasta);
  }

  /** Toma el lugar del relleno de las huellas: false si ya hay uno corriendo. */
  tomarRelleno(): boolean {
    if (this.rellenando) return false;
    this.rellenando = true;
    return true;
  }

  soltarRelleno(): void {
    this.rellenando = false;
  }
}
