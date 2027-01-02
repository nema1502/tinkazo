/**
 * El servicio del puente, sin nada de Cloudflare: junta la configuración, el libro y la máquina, y contesta lo que se ve y lo que
 * se puede pedir. `index.ts` lo enchufa al objeto y a las rutas.
 *
 * Lo que una persona puede pedir es una lista cerrada de palabras. Ninguna lleva un destino, un monto, una transacción ni una
 * llave: el dinero va siempre a la cuenta escrita en la configuración, con los mismos topes.
 */
import { CirclePorHttp } from "./circle";
import { type EntornoDelPuente, HORA_MS, type Lectura, leerPuente, origenesDe } from "./config";
import { Libro, type Movimiento, type Sql } from "./libro";
import { type Cierre, type Dicho, MIRAR_CADA_MS, Maquina, avisosDelLibro, type Modo, type Mundo } from "./maquina";
import { DOLAR } from "./montos";
import { OrigenPorRpc } from "./origen";
import type { Etapa } from "./redes";
import { StellarPorRpc } from "./stellar";

export const ACCIONES = ["pasar", "pausar", "seguir", "cortar", "reintentar", "cerrar", "visto"] as const;
export type Accion = (typeof ACCIONES)[number];

/** Cuántos movimientos y cuántos sucesos muestra el estado. */
const ULTIMOS = 20;
/** Y cuántos de las cuentas de paso de antes. */
const DE_ANTES = 5;

export interface Respuesta {
  /** Si hizo lo que se le pidió. */
  ok: boolean;
  /** Qué pasó, en una palabra fija. */
  dice: string;
  /** Y en una frase, con qué hacer ahora. */
  frase: string;
}

/** Lo que se le contesta a quien pide pasar ahora. Lo que no está acá se arregla solo o lo explica el estado. */
const FRASES: Partial<Record<Dicho, string>> = {
  salio: "Salió un pase. Suele llegar en menos de un minuto: mirá el estado.",
  permiso: "Primero sale el permiso que pide Circle, y enseguida el pase, solo.",
  "ya-hay-uno": "Ya hay un pase en camino. El próximo sale solo cuando este termine.",
  "termina-y-para": "Hay un pase en camino y va a terminar. Después no sale otro: el puente está apagado o en pausa.",
  "no-se-mueve": "Hay un pase a la mitad y no se mueve: el puente está cortado o en ensayo. Pedí seguir, o sacá el corte o el ensayo de las variables.",
  "espera-a-una-persona": "Hay un pase que espera a una persona y nada más sale hasta resolverlo. Mirá el motivo en el estado y pedí reintentar o cerrar.",
  "no-hay": "No hay nada para pasar.",
  "junta-poco": "Hay menos que el mínimo de un pase.",
  "tope-del-dia": "Ya salió el tope de hoy. Lo que falta sale mañana solo.",
  "saldo-mas-bajo": "La cuenta tiene menos que la última vez. Se vuelve a mirar en un minuto.",
  "sin-respuesta": "La red no contestó. Probá de nuevo en un minuto.",
  "pendiente-de-afuera": "Otra transacción que no es del puente está usando la cuenta. No insistas: si no la mandaste vos, cambiá la cuenta de paso.",
  "sin-comision-origen": "No alcanza para la comisión. No insistas: si no la gastaste vos, cambiá la cuenta de paso. Si solo se acabó, cargala.",
  "sin-comision-stellar": "La cuenta que paga la llegada se quedó sin XLM. Cargala y sale solo.",
  "sin-pagadora": "La cuenta que paga la llegada no existe todavía en Stellar.",
  "cuenta-anterior": "Quedó un pase a la mitad con la cuenta de paso anterior. Si ya salió de esa cuenta, termina solo, o con reintentar si quedó a mano. Si no salió, volvé a poner esa cuenta o pedí cerrar.",
  "pocos-servidores": "Contesta un solo servidor de Polygon, y con uno no alcanza para mover dinero. Sale solo cuando vuelva otro.",
  "circle-en-pausa": "Circle puso sus contratos en pausa. Sale solo cuando vuelvan.",
};
const SIN_MAS = "No salió nada. El estado dice por qué.";

/** Lo que se le contesta a quien pide reintentar. */
const REINTENTOS = {
  sigue: { dice: "reintenta", frase: "Sigue desde donde estaba." },
  mira: { dice: "vuelve-a-mirar", frase: "Ese pase es de la cuenta anterior. Si ya había salido, el puente lo termina. Si no salió, no lo puede mandar: pedí cerrar." },
  nada: { dice: "nada-a-mano", frase: "No hay ningún pase esperando a una persona." },
};

/** Lo que se le contesta a quien pide cerrar. */
const CIERRES: Record<Cierre, string> = {
  cerrado: "Cerrado sin mover nada. El puente sigue con lo que venga.",
  "nada-a-mano": "No hay ningún pase esperando a una persona.",
  "ya-salio": "No se cerró: ese dinero ya salió de la cuenta y todavía no llegó. Terminalo con node scripts/puente.mjs terminar, su número y --si, con PUENTE_LLAVE_LLEGADA en el entorno, y después pedí reintentar. Si vuelve a quedar a mano, pedí cerrar.",
  "puede-entrar": "No se cerró: su envío todavía puede entrar en la red, y el dinero quedaría a la mitad sin que nadie lo termine. Pedí reintentar. Si no alcanza, docs/operacion.md dice cómo cerrarlo.",
  cambio: "No se cerró: ese pase acaba de cambiar. Mirá el estado y pedilo de nuevo si hace falta.",
  "sin-respuesta": "No se cerró: la red no contestó. Probá de nuevo en un minuto.",
};

const conDecimales = (x: bigint, decimales: number, cuantos: number): string => {
  const t = x.toString().padStart(decimales + 1, "0");
  return `${t.slice(0, -decimales)}.${t.slice(-decimales).slice(0, cuantos)}`;
};
const dolares = (x: bigint): string => conDecimales(x, DOLAR.toString().length - 1, 6);
/** Como se escribe en una variable: sin los ceros de atrás. */
const enteros = (x: bigint): string => String(Number(dolares(x)));
const moneda = (x: bigint): string => conDecimales(x, 18, 6);
const xlm = (x: bigint): string => conDecimales(x, 7, 7);
const hora = (ms: number | null | undefined): string | null => (ms ? new Date(ms).toISOString() : null);

/** Lo que se muestra de un movimiento: sus números públicos, nunca lo firmado ni el comprobante. Quien los vea los puede mandar. */
function aLaVista(m: Movimiento): Record<string, unknown> {
  return {
    id: m.id,
    que: m.que,
    estado: m.estado,
    monto: dolares(m.monto),
    creado: hora(m.creado),
    horas: Object.fromEntries(Object.entries(m.horas).map(([k, v]) => [k, hora(v)])),
    lugar: m.nonce,
    envios: m.envios.map((e) => e.numero),
    quema: m.quema,
    llegadas: m.llegadas.map((l) => l.numero),
    llegada: m.llegada,
    deOtro: m.deOtro,
    costo: { origen: moneda(m.costoOrigen), stellar: xlm(BigInt(m.costoStellar)) },
    motivo: m.motivo ?? m.duda,
    detalle: m.detalle,
  };
}

export interface Afuera {
  /** Las redes. Sin esto, las de verdad: lo cambian solo las pruebas. */
  puertos?: Pick<Mundo, "origen" | "circle" | "stellar">;
  ahora(): number;
}

export class Servicio {
  readonly config: Lectura;
  readonly libro: Libro;
  private readonly topeGwei: string;
  private readonly maquina: Maquina | null;

  constructor(
    env: EntornoDelPuente,
    private readonly sql: Sql,
    private readonly afuera: Afuera,
  ) {
    sql.transaccion(() => sql.exec("CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor INTEGER NOT NULL)"));
    this.config = leerPuente(env, origenesDe((env.RED ?? "").trim() as Etapa)[0]);
    this.topeGwei = (env.PUENTE_TOPE_GWEI ?? "").trim();
    const { puente } = this.config;
    this.libro = new Libro(sql, puente?.origen.cuenta ?? (env.PUENTE_CUENTA ?? "").trim().toLowerCase());
    this.maquina =
      puente &&
      new Maquina({
        puente,
        modo: () => this.modo(),
        libro: this.libro,
        origen: new OrigenPorRpc(puente.origen.red, puente.origen.cuenta),
        circle: new CirclePorHttp(puente.origen.red, puente.origen.llegada),
        stellar: new StellarPorRpc(puente.origen.llegada, puente.llegada.cuenta, puente.origen.destino, undefined, () => afuera.ahora()),
        ...afuera.puertos,
        ahora: () => afuera.ahora(),
      });
  }

  private ajuste(clave: "pausa" | "corte" | "vuelta"): number | null {
    const f = this.sql.exec("SELECT valor FROM ajustes WHERE clave = ?", clave).toArray()[0];
    return f ? Number(f.valor) : null;
  }

  private ajustar(clave: "pausa" | "corte" | "vuelta", valor: number | null): void {
    this.sql.transaccion(() => {
      if (valor === null) this.sql.exec("DELETE FROM ajustes WHERE clave = ?", clave);
      else this.sql.exec("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor", clave, valor);
    });
  }

  private modo(): Modo {
    const cortado = this.config.corte || this.ajuste("corte") !== null;
    return { empieza: this.config.prendido && !cortado && this.ajuste("pausa") === null, sigue: !cortado, ensayo: this.config.ensayo };
  }

  /** Qué hay que cambiar en las variables para que mande, o vacío si no lo frenan ellas. Ningún pedido lo puede hacer. */
  private variablesQueFrenan(): string {
    const { prendido, ensayo, corte } = this.config;
    const poner = [...(prendido ? [] : ['PUENTE en "1"']), ...(ensayo ? ['PUENTE_ENSAYO en "0"'] : []), ...(corte ? ['PUENTE_CORTE en "0"'] : [])];
    return poner.length ? `En workers/puente/wrangler.toml hay que poner ${poner.join(" y ")}, y desplegar.` : "";
  }

  /** Por qué no salió nada al pedir pasar, y qué hacer, en orden. */
  private comoDestrabar(dice: "no-empieza" | "ensayo"): string {
    const variables = this.variablesQueFrenan();
    const aMano = this.ajuste("pausa") !== null || this.ajuste("corte") !== null;
    const que = dice === "ensayo" ? "Es un ensayo: no se mandó nada, y en el estado está lo que haría." : "No salió nada y el pedido no quedó anotado.";
    return [que, ...(aMano ? ["Está en pausa o cortado a mano: pedí seguir."] : []), ...(variables ? [variables] : []), dice === "ensayo" ? "Después pedí pasar." : "Recién después pedí pasar otra vez."].join(" ");
  }

  /** Cómo está, en una palabra. */
  private como(): "mal-configurado" | "cortado" | "apagado" | "en-pausa" | "ensayo" | "prendido" {
    if (!this.maquina) return this.config.mal.length || this.config.prendido ? "mal-configurado" : "apagado";
    if (!this.modo().sigue) return "cortado";
    if (!this.config.prendido) return "apagado";
    if (this.ajuste("pausa") !== null) return "en-pausa";
    return this.config.ensayo ? "ensayo" : "prendido";
  }

  /** Una vuelta. Devuelve qué pasó y en cuánto hay que dar la siguiente. */
  async vuelta(ya = false): Promise<{ enMs: number; dice: Dicho | null }> {
    const p = this.maquina ? await this.maquina.vuelta(ya) : null;
    this.ajustar("vuelta", this.afuera.ahora());
    return { enMs: p?.enMs ?? MIRAR_CADA_MS, dice: p?.dice ?? null };
  }

  /**
   * Lo que puede ver cualquiera: que vive, cuándo fue la última vuelta y si conviene seguir cobrando hacia la cuenta de paso.
   * `cobrar` es falso solo si salió dinero que no sacó el puente y nadie lo dio por visto. Es un dato: no cierra ningún cobro.
   */
  publico(): { servicio: "puente"; ultimaVuelta: string | null; cobrar: boolean } {
    return { servicio: "puente", ultimaVuelta: hora(this.ajuste("vuelta")), cobrar: this.libro.salida() === null };
  }

  /** Todo lo que hace falta para saber si anda. Con cuentas y montos, sin ninguna llave ni nada firmado. */
  estado(): Record<string, unknown> {
    const { puente, mal, falta } = this.config;
    const foto = this.libro.foto();
    const ensayo = this.libro.ensayo();
    const vivo = this.libro.vivo();
    const llegaron = this.libro.llegaron();
    /** Qué traba a cada uno de otra cuenta. El freno de arriba es el de la cuenta de ahora. */
    const frenos = new Map(this.libro.deOtrasCuentas().map((o) => [o.mov.id, this.libro.de(o.cuenta).freno()?.motivo]));
    return {
      ...this.publico(),
      como: this.como(),
      mal,
      // Apagado y sin terminar de configurar no es un problema.
      falta,
      red: puente ? { etapa: puente.origen.red.etapa, origen: puente.origen.red.nombre } : null,
      cuentas: puente ? { paso: puente.origen.cuenta, destino: puente.origen.destino, pagadora: puente.llegada.cuenta } : null,
      hay: foto && {
        cuando: hora(foto.cuando),
        dolares: dolares(foto.saldo),
        comision: {
          origen: { tiene: moneda(foto.fondos), pases: foto.pasesOrigen },
          stellar: { libres: foto.libre === null ? null : xlm(foto.libre), pases: foto.pasesStellar },
        },
        // Cuántos contestan desde donde corre el puente, que no es lo mismo que desde una compu.
        servidores: foto.servidores,
      },
      salioHoy: dolares(this.libro.salidoEnElDia(this.afuera.ahora())),
      // Con esto se concilia la cuenta de cobros: lo cobrado, más esto, menos lo que salió de ella.
      llegaron: { pases: llegaron.pases, dolares: dolares(llegaron.dolares) },
      pase: vivo && aLaVista(vivo),
      // Mal configurado no se mira la red, pero lo que ya se sabía de la cuenta sigue a la vista.
      // La cuenta de todas las salidas ajenas, también las dadas por vistas: quien tenga la clave de operar no puede bajarla.
      salidas: this.libro.salidas(),
      atencion: (this.maquina?.avisos() ?? avisosDelLibro(this.libro, this.afuera.ahora())).map((a) => ({ motivo: a.motivo, desde: hora(a.desde), ...(a.salida ? { numero: a.salida.numero, cuantas: a.salida.cuantas } : a.numero ? { numero: a.numero } : {}) })),
      freno: this.libro.freno()?.motivo ?? null,
      ensayo: ensayo && { cuando: hora(ensayo.cuando), que: ensayo.que, monto: dolares(ensayo.monto), despues: ensayo.despues === null ? null : dolares(ensayo.despues), destino: ensayo.destino, comisionDeCircle: "0", costoComoMucho: moneda(ensayo.costo) },
      ultimos: this.libro.ultimos(ULTIMOS).map(aLaVista),
      // Los de otra cuenta de paso, con los que no terminaron primero.
      anteriores: this.libro.anteriores(DE_ANTES).map((m) => ({ ...aLaVista(m), freno: frenos.get(m.id) ?? null })),
      // Lo que está vivo, para compararlo con wrangler.toml antes de volver a desplegar.
      variables: {
        PUENTE: this.config.prendido ? "1" : "0",
        PUENTE_ENSAYO: this.config.ensayo ? "1" : "0",
        PUENTE_CORTE: this.config.corte ? "1" : "0",
        ...(puente && {
          PUENTE_JUNTA: enteros(puente.reglas.junta),
          PUENTE_HORAS: String(puente.reglas.horasMs / HORA_MS),
          PUENTE_MINIMO: enteros(puente.reglas.minimo),
          PUENTE_TOPE: enteros(puente.reglas.tope),
          PUENTE_TOPE_DIA: enteros(puente.reglas.topeDia),
          PUENTE_TOPE_GWEI: this.topeGwei,
        }),
      },
      registro: this.libro.sucesos(ULTIMOS * 2).map((s) => ({ cuando: hora(s.cuando), palabra: s.palabra, pase: s.movimiento })),
    };
  }

  /** Lo que pide una persona con la clave de operar. Queda anotado antes de hacerlo. */
  async operar(accion: Accion): Promise<Respuesta> {
    const ahora = this.afuera.ahora();
    this.libro.operado(accion, ahora);
    switch (accion) {
      case "pausar":
        this.ajustar("pausa", ahora);
        return { ok: true, dice: "en-pausa", frase: "En pausa. No empieza pases y termina el que esté a la mitad." };
      case "cortar":
        this.ajustar("corte", ahora);
        return { ok: true, dice: "cortado", frase: "Cortado. No manda nada más, tampoco lo que estaba a la mitad." };
      case "seguir": {
        this.ajustar("pausa", null);
        this.ajustar("corte", null);
        if (!this.maquina) return { ok: true, dice: this.como(), frase: "Sin pausa ni corte a mano, pero falta configurar algo y no mueve nada. El estado dice qué." };
        // Lo que dicen las variables sigue valiendo: esto no prende lo que está apagado.
        const variables = this.variablesQueFrenan();
        return { ok: true, dice: this.como(), frase: variables ? `Sin pausa ni corte a mano, pero las variables no lo dejan mandar. ${variables}` : "Sigue andando." };
      }
      case "visto": {
        const habia = this.libro.darPorVista();
        return { ok: habia, dice: habia ? "visto" : "nada-que-ver", frase: habia ? "Dado por visto. Si sale algo más, avisa de nuevo." : "No había ninguna salida sin ver." };
      }
      default:
    }
    if (!this.maquina) return { ok: false, dice: this.como(), frase: "Falta configurar algo. El estado dice qué." };
    switch (accion) {
      case "pasar": {
        const dice = (await this.vuelta(true)).dice ?? "ya-hay-uno";
        return { ok: dice === "salio" || dice === "permiso" || dice === "ensayo", dice, frase: dice === "no-empieza" || dice === "ensayo" ? this.comoDestrabar(dice) : (FRASES[dice] ?? SIN_MAS) };
      }
      case "reintentar": {
        const como = this.maquina.retomar();
        return { ok: como !== null, ...REINTENTOS[como ?? "nada"] };
      }
      case "cerrar": {
        // Uno de una cuenta anterior pudo haber entrado recién: se mira antes de cerrarlo.
        if (this.libro.deOtrasCuentas().length) await this.vuelta();
        const como = await this.maquina.cerrarAMano();
        if (como === "nada-a-mano" && this.maquina.terminaLoAnterior()) return { ok: false, dice: "lo-esta-terminando", frase: "Ese pase ya salió de la cuenta anterior y el puente lo está terminando solo. Su número está en el estado, en anteriores." };
        return { ok: como === "cerrado", dice: como, frase: CIERRES[como] };
      }
    }
  }
}
