/**
 * La vigencia de un intento de activar la cuenta de la red principal (issue 295): cuánto puede esperar cada paso antes
 * del voto, hasta cuándo puede salir el voto, cuánto se mira después y cuánto se retiene el candado entre pestañas.
 * Todo se mide con la hora de pared, no con el temporizador: un celular que congela los temporizadores en segundo plano
 * no estira el intento. Un intento que se pasó de su hora no vota nunca más, aunque la espera que lo trabó vuelva
 * después. Lo que se retiene el candado después de un voto, en cambio, se mide con un reloj que solo avanza: ahí vencer
 * tarde es seguro y vencer antes no.
 *
 * Es puro: no conoce el kit ni la billetera, y el reloj se inyecta (la página usa el del navegador, las pruebas uno de
 * mentira). La billetera lo usa así: cada espera previa al voto pasa por `paso`, el voto sale solo después de `votar`
 * (que se niega si ya no hay tiempo), `correr` corre el trabajo en carrera con el tope y `sostener` dice hasta cuándo se
 * retiene el candado.
 */

/** Lo más que se espera un paso antes del voto sin que nada avance. */
export const SIN_AVANCE_MS = 20_000;
/** Lo más que puede tardar todo lo previo al voto, desde que empieza el intento. */
export const ANTES_DEL_VOTO_MS = 40_000;
/** Lo que se mira cómo termina el pedido después del voto (o de encontrarlo ya votado), sin votar otra vez. */
export const TRAS_EL_VOTO_MS = 20_000;
/** Lo más que se espera el candado de otra pestaña antes de pasar a mirar la cuenta. */
export const ESPERA_DEL_CANDADO_MS = 8_000;
/**
 * Con el voto en vuelo (sin respuesta del proveedor), hasta cuándo se retiene el candado, desde el voto, aunque el
 * intento o su trabajo ya hayan terminado: el voto del kit tiene un minuto de reloj y otra pestaña no debe votar el mismo
 * pedido mientras tanto. Es también lo que esta página espera antes de dar por no entrado un voto sin respuesta. La firma
 * de este navegador se prueba antes del voto (el paso `firma`), y el voto la vuelve a hacer adentro antes de mandar el
 * pedido. Un límite conocido: el minuto del kit cuenta desde que sale el pedido, así que si esa segunda firma tarda más
 * de 5 segundos, el candado queda corto.
 */
export const VOTO_EN_VUELO_MS = 65_000;
/** El error de un intento que se quedó sin tiempo antes del voto: nada se votó. */
export const ACTIVACION_TARDA = "pollar-activacion-tarda";

/** El reloj del intento: la hora de pared, un temporizador y el aviso de que la pestaña volvió a la vista. */
export interface RelojDeLaActivacion {
  /** La hora de pared, en milisegundos. */
  ahora(): number;
  /** Un reloj que solo avanza, en milisegundos: no salta cuando el celular corrige su hora. Sin él, solo la hora de pared. */
  monotono?(): number;
  /** Corre `f` dentro de `ms` milisegundos. Devuelve cómo cancelarlo. */
  programar(f: () => void, ms: number): () => void;
  /** Corre `f` cada vez que la pestaña vuelve a la vista. Devuelve cómo dejar de escuchar. */
  alVolver(f: () => void): () => void;
}

/**
 * El reloj del navegador: `Date.now`, `setTimeout`, y la vuelta a la pestaña por `visibilitychange` (cuando queda a la
 * vista) y por `pageshow` (una página que el navegador restaura de su memoria). Lee `document` y `window` recién al
 * usarse, así sirve fuera del navegador.
 */
export function relojDelNavegador(): RelojDeLaActivacion {
  return {
    ahora: () => Date.now(),
    monotono: () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now()),
    programar: (f, ms) => {
      const t = setTimeout(f, Math.max(0, ms));
      return () => clearTimeout(t);
    },
    alVolver: (f) => {
      const sueltas: Array<() => void> = [];
      if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        const alCambiar = (): void => {
          if (document.visibilityState !== "hidden") f();
        };
        document.addEventListener("visibilitychange", alCambiar);
        sueltas.push(() => document.removeEventListener("visibilitychange", alCambiar));
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        const alMostrar = (): void => f();
        window.addEventListener("pageshow", alMostrar);
        sueltas.push(() => window.removeEventListener("pageshow", alMostrar));
      }
      return () => {
        for (const soltar of sueltas.splice(0)) soltar();
      };
    },
  };
}

/** Las esperas previas al voto, con nombres fijos: el que se quedó esperando va a la consola. */
export type PasoDeLaActivacion = "cliente" | "billetera" | "pendientes" | "pedido" | "transaccion" | "kit" | "verificacion" | "firma";

/** Cómo terminó un intento que no terminó su trabajo: antes o después del voto, y por la hora o porque se lo dejó. */
export interface FinDelIntento {
  fase: "antes" | "despues";
  por: "tiempo" | "abandono";
  /** La espera previa al voto en la que estaba, o null si no estaba en ninguna (o si ya era después del voto). */
  paso: PasoDeLaActivacion | null;
}

/**
 * Un intento de activar, con su vigencia. Antes del voto, el límite es el menor entre `votarAntesDe` y el último avance
 * más `SIN_AVANCE_MS`, con `votarAntesDe` el menor entre el inicio más `ANTES_DEL_VOTO_MS` y `hasta` menos
 * `TRAS_EL_VOTO_MS`. Después del voto (o de `mirar`), el límite es el menor entre ese momento más `TRAS_EL_VOTO_MS` y
 * `hasta`. Sin `hasta` valen los topes propios. Un `hasta` que no es un número deja el intento sin tiempo: no vota.
 */
export class IntentoDeActivar {
  readonly #reloj: RelojDeLaActivacion;
  readonly #hasta: number;
  readonly #votarAntesDe: number;
  #ultimoAvance: number;
  #fase: "antes" | "despues" = "antes";
  /** Desde cuándo es después del voto (el voto o `mirar`). */
  #desde = 0;
  /** Cuándo salió el voto de este intento, o null si no votó. */
  #votoEn: number | null = null;
  /** El mismo momento en el reloj que solo avanza, si el reloj lo tiene. */
  #votoEnMonotono: number | null = null;
  #votoEnVuelo = false;
  #pasoEnCurso: PasoDeLaActivacion | null = null;
  #terminado = false;
  #fin: FinDelIntento | null = null;
  #corriendo = false;
  #alFin: ((f: FinDelIntento) => void) | null = null;
  #cancelarReloj: (() => void) | null = null;
  #dejarDeOir: (() => void) | null = null;
  #cancelarElVuelo: (() => void) | null = null;
  readonly #alTerminarEl = new Set<() => void>();
  /** Cada `sostener` en curso, con cómo soltarlo y si su trabajo ya terminó. */
  readonly #sostenidos = new Map<() => void, { trabajoListo: boolean }>();

  constructor(reloj: RelojDeLaActivacion = relojDelNavegador(), o: { hasta?: number } = {}) {
    this.#reloj = reloj;
    const inicio = reloj.ahora();
    this.#hasta = o.hasta === undefined ? Infinity : o.hasta;
    this.#votarAntesDe = Math.min(inicio + ANTES_DEL_VOTO_MS, this.#hasta - TRAS_EL_VOTO_MS);
    this.#ultimoAvance = inicio;
  }

  #limite(): number {
    if (this.#fase === "antes") return Math.min(this.#votarAntesDe, this.#ultimoAvance + SIN_AVANCE_MS);
    return Math.min(this.#desde + TRAS_EL_VOTO_MS, this.#hasta);
  }

  /** Sigue en pie: no terminó y no se pasó de su límite. Mira la hora de pared, no el temporizador. */
  get vivo(): boolean {
    return !this.#terminado && this.#reloj.ahora() < this.#limite();
  }

  /** Todavía puede salir el voto: es antes del voto y el intento sigue en pie. */
  puedeVotar(): boolean {
    return this.#fase === "antes" && this.vivo;
  }

  /** Cuánto se puede esperar el candado de otra pestaña: `ESPERA_DEL_CANDADO_MS`, o lo que quede para votar si es menos. */
  esperaDelCandado(): number {
    const resta = this.#votarAntesDe - this.#reloj.ahora();
    return Number.isFinite(resta) ? Math.max(0, Math.min(ESPERA_DEL_CANDADO_MS, resta)) : 0;
  }

  /**
   * Una espera del intento. Si al volver el intento ya no está en pie, lanza `ACTIVACION_TARDA` (aunque la espera haya
   * salido bien): lo que sigue no corre. Si sigue en pie, cuenta como avance y el tope se vuelve a armar.
   */
  async paso<T>(p: Promise<T>, que: PasoDeLaActivacion): Promise<T> {
    if (!this.vivo) {
      p.catch(() => undefined);
      this.#terminar("tiempo");
      throw new Error(ACTIVACION_TARDA);
    }
    this.#pasoEnCurso = que;
    let salida: { ok: true; valor: T } | { ok: false; error: unknown };
    try {
      salida = { ok: true, valor: await p };
    } catch (error) {
      salida = { ok: false, error };
    }
    if (!this.vivo) {
      this.#terminar("tiempo");
      throw new Error(ACTIVACION_TARDA);
    }
    if (this.#pasoEnCurso === que) this.#pasoEnCurso = null;
    if (!salida.ok) throw salida.error;
    if (this.#fase === "antes") this.#ultimoAvance = this.#reloj.ahora();
    this.#armar();
    return salida.valor;
  }

  /**
   * Justo antes del voto. Si ya no puede votar, termina el intento y lanza `ACTIVACION_TARDA`: el voto no sale. Si puede,
   * pasa a después del voto, con el voto en vuelo hasta `votoContesto`.
   */
  votar(): void {
    if (!this.puedeVotar()) {
      this.#terminar("tiempo");
      throw new Error(ACTIVACION_TARDA);
    }
    const ahora = this.#reloj.ahora();
    this.#fase = "despues";
    this.#desde = ahora;
    this.#votoEn = ahora;
    this.#votoEnMonotono = this.#reloj.monotono?.() ?? null;
    this.#votoEnVuelo = true;
    this.#pasoEnCurso = null;
    this.#armar();
  }

  /** Un pedido que ya tiene un voto: se mira cómo termina, con el mismo tope que después del voto, sin votar. */
  mirar(): void {
    if (!this.vivo) {
      this.#terminar("tiempo");
      throw new Error(ACTIVACION_TARDA);
    }
    if (this.#fase === "despues") return;
    this.#fase = "despues";
    this.#desde = this.#reloj.ahora();
    this.#pasoEnCurso = null;
    this.#armar();
  }

  /**
   * El voto dejó de estar en vuelo. Se llama cuando el voto salió bien, cuando el pedido ya no está pendiente, o cuando el
   * proveedor rechazó el voto antes de mandarlo (los cuatro códigos de `RECHAZOS_ANTES_DEL_VOTO` en `wallet-pollar.ts`).
   * También cuando, tras un corte, el pedido leído después quedó cerrado (activada o con falla).
   * Con un corte que deja el pedido pendiente, un error del que no se sabe si el voto salió, o cualquier otra respuesta del proveedor con código, no se
   * llama: el voto sigue en vuelo hasta `VOTO_EN_VUELO_MS` desde el voto.
   */
  votoContesto(): void {
    this.#votoEnVuelo = false;
    this.#revisarLoSostenido();
  }

  /** Se deja el intento: no vota más, suelta su temporizador y su oyente, y quien corre recibe su fin. */
  abandonar(): void {
    this.#terminar("abandono");
  }

  /** Corre `f` cuando el intento termina (o enseguida, si ya terminó). Devuelve cómo dejar de esperarlo. */
  cuandoTermine(f: () => void): () => void {
    if (this.#terminado) {
      f();
      return () => undefined;
    }
    this.#alTerminarEl.add(f);
    return () => this.#alTerminarEl.delete(f);
  }

  /**
   * Corre el trabajo en carrera con el tope. Si el trabajo termina primero, su resultado (o su error). Si el intento
   * termina primero, lo que devuelva `alTerminar` con su fin, y el trabajo queda corriendo con su error atendido: lo que
   * le falte no puede votar, porque `paso` y `votar` miran la hora.
   */
  correr<T>(trabajo: () => Promise<T>, alTerminar: (f: FinDelIntento) => T | Promise<T>): Promise<T> {
    return new Promise<T>((resolver, rechazar) => {
      let listo = false;
      const alFin = (f: FinDelIntento): void => {
        if (listo) return;
        listo = true;
        try {
          resolver(alTerminar(f));
        } catch (e) {
          rechazar(e);
        }
      };
      if (this.#corriendo) {
        rechazar(new Error("el intento ya corre"));
        return;
      }
      this.#corriendo = true;
      this.#alFin = alFin;
      if (!this.#terminado && !this.vivo) this.#terminar("tiempo");
      if (this.#fin) {
        alFin(this.#fin);
        return;
      }
      this.#dejarDeOir = this.#reloj.alVolver(() => this.#revisar());
      this.#armar();
      let corrida: Promise<T>;
      try {
        corrida = trabajo();
      } catch (e) {
        corrida = Promise.reject(e);
      }
      corrida.then(
        (valor) => {
          if (listo) return;
          listo = true;
          this.#terminar("trabajo");
          resolver(valor);
        },
        (e: unknown) => {
          if (listo) return;
          listo = true;
          this.#terminar("trabajo");
          rechazar(e);
        },
      );
    });
  }

  /**
   * Lo que retiene el candado entre pestañas: se suelta cuando termina el trabajo o el intento, lo primero, si no hay un
   * voto en vuelo. Con el voto en vuelo, cuando el voto contesta o a los `VOTO_EN_VUELO_MS` del voto, lo que llegue
   * primero, aunque el trabajo ya haya terminado.
   */
  sostener(trabajo: Promise<unknown>): Promise<void> {
    return new Promise<void>((resolver) => {
      let suelto = false;
      const soltar = (): void => {
        if (suelto) return;
        suelto = true;
        this.#sostenidos.delete(soltar);
        if (this.#sostenidos.size === 0) {
          this.#cancelarElVuelo?.();
          this.#cancelarElVuelo = null;
        }
        resolver();
      };
      const estado = { trabajoListo: false };
      this.#sostenidos.set(soltar, estado);
      const alTerminarElTrabajo = (): void => {
        estado.trabajoListo = true;
        this.#revisarLoSostenido();
      };
      trabajo.then(alTerminarElTrabajo, alTerminarElTrabajo);
      this.#revisarLoSostenido();
    });
  }

  #armar(): void {
    this.#cancelarReloj?.();
    this.#cancelarReloj = null;
    if (this.#terminado || !this.#corriendo) return;
    const resta = this.#limite() - this.#reloj.ahora();
    this.#cancelarReloj = this.#reloj.programar(
      () => {
        this.#cancelarReloj = null;
        this.#revisar();
      },
      Number.isFinite(resta) ? Math.max(0, resta) : 0,
    );
  }

  #revisar(): void {
    if (this.#terminado) return;
    if (this.vivo) this.#armar();
    else this.#terminar("tiempo");
  }

  #terminar(por: "tiempo" | "abandono" | "trabajo"): void {
    if (this.#terminado) return;
    this.#terminado = true;
    this.#cancelarReloj?.();
    this.#cancelarReloj = null;
    this.#dejarDeOir?.();
    this.#dejarDeOir = null;
    if (por !== "trabajo") {
      this.#fin = { fase: this.#fase, por, paso: this.#fase === "antes" ? this.#pasoEnCurso : null };
      this.#alFin?.(this.#fin);
    }
    this.#alFin = null;
    for (const f of [...this.#alTerminarEl]) f();
    this.#alTerminarEl.clear();
    this.#revisarLoSostenido();
  }

  #revisarLoSostenido(): void {
    // Los que ya se pueden soltar: con el intento terminado, todos, y si no, los de un trabajo que terminó.
    const listos = [...this.#sostenidos].filter(([, e]) => this.#terminado || e.trabajoListo).map(([soltar]) => soltar);
    if (listos.length === 0) return;
    if (this.#votoEnVuelo && this.#votoEn !== null) {
      // Lo pasado desde el voto se mide con el reloj que solo avanza y con nada más (la hora de pared, solo si el reloj no
      // lo tiene): si la hora del celular se corrige hacia atrás o hacia adelante, el candado se suelta a los 65 segundos
      // de verdad. Ese reloj nunca corre de más: si se frena con el celular dormido, el candado dura más, que es lo seguro.
      const enMonotono = this.#votoEnMonotono;
      const pasado =
        enMonotono !== null && this.#reloj.monotono ? this.#reloj.monotono() - enMonotono : this.#reloj.ahora() - this.#votoEn;
      const resta = VOTO_EN_VUELO_MS - pasado;
      if (resta > 0) {
        this.#cancelarElVuelo ??= this.#reloj.programar(() => {
          this.#cancelarElVuelo = null;
          this.#revisarLoSostenido();
        }, resta);
        return;
      }
    }
    this.#cancelarElVuelo?.();
    this.#cancelarElVuelo = null;
    for (const soltar of listos) soltar();
  }
}
