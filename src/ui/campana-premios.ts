/**
 * Los premios en dólares en el panel de una campaña de personas (issue 584): qué dice la fila de cada persona que ganó y si se puede
 * mandar su premio. Todo sale de lo que contesta la sala, que es la única que decide (`workers/sala/src/premios.ts`): acá no se
 * recuerda ni se supone nada. Solo un premio libre lleva Mandar. Uno en camino dice cómo comprobarlo y no se vuelve a ofrecer hasta que
 * la sala, que mira la red, contesta que ese pago no salió ni puede salir (issue 804). Si la sala tiene la prueba pero le falta una, la
 * fila ofrece además No le llegó, y quien organiza lo confirma después de fijarse con quien ganó. Con una sala de antes, que no la mira, la mira el
 * panel, y ahí que no aparezca nunca lo deja libre.
 *
 * Con la bandera del sitio apagada (`soloDecide`) la sala decide igual: un premio que otro aparato apartó o mandó no se paga de nuevo. La
 * fila queda como siempre y solo suma lo que la sala sabe. Con una sala de antes, que no lleva los premios, se manda como siempre.
 */
import { VIDA_CAMPANA_MS } from "../campana/en-curso";
import type { Apartado, CodigoProbado, Comprobado, PagoArmadoDelPremio, PlazoDeLosPremios, PremioEnSala } from "../sala/campana-premios";
import type { SalaDeCampana } from "../sala/campana-org";

/** Lo de afuera: la sala y la red. */
export interface PremiosEnSala {
  /** La bandera del sitio está apagada: la fila no pide ni promete la cuenta de quien ganó, y la sala decide igual. */
  soloDecide?: boolean;
  leer: (s: SalaDeCampana, alSaber: (plazo: PlazoDeLosPremios) => void) => Promise<PremioEnSala[] | "red" | "sin-ruta">;
  apartar: (s: SalaDeCampana, puesto: number, p: PagoArmadoDelPremio) => Promise<Apartado>;
  anotar: (s: SalaDeCampana, puesto: number, pago: { destino: string; tx: string } | null) => Promise<Apartado>;
  descartar: (s: SalaDeCampana, puesto: number, cuenta: string) => Promise<Apartado>;
  /** Las cuatro cifras que muestra quien ganó: la sala contesta de qué puesto son (issue 848). */
  codigo?: (s: SalaDeCampana, codigo: string) => Promise<CodigoProbado>;
  mandado: (s: SalaDeCampana, puesto: number, tx: string) => Promise<boolean>;
  soltar: (s: SalaDeCampana, puesto: number, p: { tx: string; quien: string }) => Promise<boolean>;
  fallo: (s: SalaDeCampana, puesto: number, tx: string) => Promise<boolean>;
  /**
   * La sala mira en la red ese pago y dice cómo quedó el premio. `confirma`: quien organiza dice que a quien ganó no le llegó. `sin-paso`:
   * una sala de antes, que no lo hace.
   */
  comprobar: (s: SalaDeCampana, puesto: number, tx: string, confirma: boolean) => Promise<Comprobado>;
  /** Con una sala de antes: cómo terminó ese pago, y ningún otro, según la red. Que no aparezca es `duda`. */
  enLaRed: (tx: string) => Promise<"entro" | "fallo" | "duda">;
  /** El enlace que abre un correo a la casilla de ayuda con ese asunto. */
  ayuda: (asunto: string) => string;
}

/** La cuenta que dejó quien ganó, y la línea que dice de dónde vino y con qué letras compararla. */
export interface CuentaDejada {
  destino?: string;
  deDonde?: string;
}

/** Lo que la ventana de Mandar usa de un premio de la sala. Sin `destino`, quien organiza pega una dirección, como siempre. */
export interface PremioParaMandar extends CuentaDejada {
  /**
   * Aparta el premio para el pago `tx`, justo antes de firmarlo. Sin `ok` no se firma. `cuenta` es la que dejó quien ganó según esta
   * ventana, o `null`: si ya no es esa, contesta `cambio`. `sobre` es el pago armado, sin firmar.
   */
  apartar: (p: { destino: string; tx: string; cuenta: string | null; sobre: string }) => Promise<Apartado>;
  /** La cuenta que hay ahora, después de un `cambio`. */
  releer: () => Promise<CuentaDejada | "no-libre" | "red">;
  /** Saca esa cuenta: quien ganó puede dejar otra. */
  descartar: (cuenta: string) => Promise<Apartado>;
  /** Ese pago salió. */
  salio: (tx: string) => Promise<void>;
  /** Se sabe que ese pago no salió ni puede salir. Con cualquier duda no se llama. */
  noSalio: (tx: string) => Promise<void>;
  /** Desde cuándo existe la sala (Unix, segundos): un pago de antes no puede ser el de este premio. */
  desde: number;
  /** Las huellas de los pagos que ya son de otro premio: los que tiene anotados la sala, y los de las otras campañas de este navegador. */
  sabidos: () => string[];
  /** Quien organiza dijo que ya lo pagó por fuera de la sala: queda anotado como mandado. `null` si no se sabe cuál fue el pago. */
  yaEsta: (p: { destino: string; tx: string } | null) => Promise<Apartado>;
}

export interface DepsDeLosPremios {
  sala: PremiosEnSala;
  tx: (clave: string) => string;
  fmt: (clave: string, valores: Record<string, string | number>) => string;
  boton: (texto: string, alTocar: () => void) => HTMLButtonElement;
  ahora: () => number;
  /** Una hora del reloj, en la zona de la campaña. */
  hora: (ms: number) => string;
  esperar: (f: () => void, ms: number) => () => void;
  /** Hay que dibujar de nuevo la lista: cambió lo que dice la sala. */
  alCambiar: () => void;
  /** La sala dijo hasta cuándo esperan los premios que faltan (Unix, milisegundos), más que la lista, y desde cuándo existe. Una vez por sala. */
  alEsperarMas?: (hasta: number, desde?: number) => void;
  /** Una lectura buena donde ningún premio pide su código. Puede repetirse: el panel mira si él todavía lo está pidiendo. */
  sinCodigo?: () => void;
  /** Una lectura buena donde los premios se abren con su código. Se repite igual: el panel mira si él ya lo está pidiendo. */
  conCodigo?: () => void;
  /** Los pagos de cada campaña que recuerda este navegador (`campana/pagos-de-campanas.ts`): los de otra no pueden ser los de este premio. */
  pagos?: { anotar: (sala: string, pagos: readonly string[]) => void; deOtras: (sala: string) => string[] };
  /** La sala contestó y ya no espera ningún premio más que la lista: vuelve el día de siempre. */
  alNoEsperarMas?: () => void;
}

export interface PremiosDelPanel {
  /** El resultado de esa sala está a la vista: la lee, y la sigue leyendo mientras quede un premio sin mandar. */
  mirar: (s: SalaDeCampana) => void;
  /** Cómo va el premio de ese puesto, con la misma cuenta que hace su fila: solo uno `libre` se puede mandar. */
  estado: (puesto: number) => "libre" | "en-camino" | "mandado" | "sin-saber";
  /**
   * El premio de ese puesto está en camino, ya se lo comprobó y no llegó: lo que sigue lo decide quien tiene la cuenta que paga
   * (anotarlo como pagado, o soltarlo para mandarlo de nuevo).
   */
  faltaDecidir: (puesto: number) => boolean;
  /**
   * Donde el código abre el premio (issue 848): si ya se escribió el de ese puesto. `undefined` si la sala todavía no contestó, o si en
   * esta campaña no se escribe ninguno.
   */
  abierta: (puesto: number) => boolean | undefined;
  /** La sala acaba de abrir ese puesto: vale ya, sin esperar la próxima lectura. */
  abrio: (puesto: number) => void;
  /** Quien ganó ese puesto ya dejó la cuenta donde lo recibe. */
  conCuenta: (puesto: number) => boolean;
  /**
   * Lo que suma la fila de ese puesto, y si puede llevar Mandar. `conLaCuenta`: la cuenta que paga está en la página. Sin ella la fila
   * dice cómo va el premio y, si está en camino, deja comprobarlo. Anotarlo como pagado o soltarlo es solo de quien paga.
   */
  fila: (puesto: number, nombre: string, conLaCuenta: boolean) => { partes: HTMLElement[]; libre: boolean };
  /**
   * Lee de nuevo la sala y, con el premio libre, da lo que la ventana necesita. `no-libre`: ya se está mandando o ya salió. `sin-sala`:
   * una sala de antes no lleva los premios, y con la bandera apagada se manda como siempre.
   */
  paraMandar: (puesto: number) => Promise<PremioParaMandar | "no-libre" | "red" | "sin-sala">;
  detener: () => void;
}

/** Cada cuánto se lee la sala la primera media hora, y después. */
const CADA_MS = 10_000;
const DESPACIO_MS = 60_000;
const SEGUIDO_DURANTE_MS = 30 * 60_000;
/** Cuánto se la sigue leyendo sola desde que se miró. Después se lee al volver a la pestaña y al tocar Mandar. */
const COMO_MUCHO_MS = 2 * 60 * 60_000;

/** Si la sala todavía espera lo que contesta la red, cada cuánto y cuántas veces se le pregunta de nuevo. La red tiene 5 segundos. */
const MIRANDO_CADA_MS = 2_000;
const MIRANDO_VECES = 3;

/** El valor al azar de una ventana (`quien` en `workers/sala/src/premios.ts`). */
const ventanaNueva = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function crearPremiosDelPanel(deps: DepsDeLosPremios): PremiosDelPanel {
  let sala: SalaDeCampana | null = null;
  /** Lo último que contestó la sala, o `null` si todavía no contestó. */
  let leidos: PremioEnSala[] | null = null;
  /** Cuándo empezó la campaña según la sala. Una sala de antes no lo dice: se saca de cuándo vence. */
  let empezo: number | undefined;
  /** Hasta cuándo dijo la sala que esperan los premios, si ya se avisó. */
  let esperan: number | undefined;
  let fallo = false;
  /** La sala es de antes y no lleva los premios. Solo se sabe con la bandera apagada: con ella prendida es no saber. */
  let sinRuta = false;
  let desde = 0;
  let parar: (() => void) | null = null;
  /**
   * Los pagos que se comprobaron con un toque y no se sabe cómo terminaron: su fila dice qué hacer. Lo que dice se pone al día solo cuando
   * deja de ser cierto. Con la hora (Unix, milisegundos) a la
   * que conviene volver a probar, `ya` si esa hora pasó, con `sin-ver` si no se puede prometer ninguna, o `red` si no se pudo preguntar.
   */
  const sinSaber = new Map<string, number | "ya" | "sin-ver" | "red">();
  /** Los puestos que se están comprobando con un toque. */
  const comprobando = new Set<number>();
  /** Los puestos cuyo envío no movió plata y quedaron libres de nuevo, con el texto que lo dice en su fila. */
  const fallaron = new Map<number, "cpoPremioFallo" | "cpoPremioNoSalio">();
  /** Los pagos que según la sala no salieron, y falta que quien organiza lo confirme. */
  const confirmables = new Set<string>();
  /** Los puestos que abrió un código recién escrito: una lectura pedida antes no los vuelve a cerrar. */
  const abiertos = new Set<number>();
  /** Los puestos donde se está preguntando algo antes de hacerlo: si ya se pagó por otro lado, o si a quien ganó no le llegó. */
  const confirmando = new Map<number, "pagado" | "no-llego">();
  /** Las lecturas se numeran al pedirlas: una más vieja que contesta después no pisa a la más nueva que ya contestó. */
  let turno = 0;
  let aplicado = 0;

  function detener(): void {
    parar?.();
    parar = null;
    document.removeEventListener("visibilitychange", alVolver);
    sala = null;
    leidos = null;
    empezo = undefined;
    esperan = undefined;
    fallo = false;
    sinRuta = false;
    sinSaber.clear();
    comprobando.clear();
    confirmables.clear();
    confirmando.clear();
    fallaron.clear();
    abiertos.clear();
  }

  const losDeLaSala = (): string[] => (leidos ?? []).flatMap((x) => x.tx ?? []);

  /** Lee la sala y dibuja si algo cambió. Lo último que se supo queda si la lectura falla. */
  async function leer(): Promise<boolean> {
    const s = sala;
    if (!s) return false;
    const mio = ++turno;
    let plazo: PlazoDeLosPremios = {};
    const contesto = await deps.sala.leer(s, (x) => (plazo = x)).catch((): "red" => "red");
    if (sala !== s) return false;
    const r = contesto === "sin-ruta" ? "red" : contesto;
    if (mio < aplicado) return r !== "red";
    aplicado = mio;
    sinRuta = contesto === "sin-ruta" && deps.sala.soloDecide === true;
    const antes = JSON.stringify([leidos, fallo]);
    fallo = r === "red";
    empezo = plazo.desde ?? empezo;
    // El premio espera a su persona más que la sala: este navegador la recuerda hasta ese día.
    if (plazo.hasta !== undefined && plazo.hasta !== esperan) {
      esperan = plazo.hasta;
      deps.alEsperarMas?.(plazo.hasta, plazo.desde);
    } else if (plazo.hasta === undefined && r !== "red" && s.venceSinEspera !== undefined) {
      esperan = undefined;
      deps.alNoEsperarMas?.();
    }
    if (r !== "red") leidos = r.map((p, i) => (p.abierta === false && abiertos.has(i) ? { ...p, abierta: true } : p));
    if (r !== "red") deps.pagos?.anotar(s.id, losDeLaSala());
    if (JSON.stringify([leidos, fallo]) !== antes) deps.alCambiar();
    if (r !== "red" && r.length > 0) {
      if (r.every((p) => p.abierta === undefined)) deps.sinCodigo?.();
      else deps.conCodigo?.();
    }
    return r !== "red";
  }

  /** Con una sala de antes, que no mira la red: la mira el panel. Si el pago no aparece no se sabe nada, y el premio sigue en camino. */
  async function comprobarDesdeAca(s: SalaDeCampana, puesto: number, tx: string): Promise<Comprobado> {
    const e = await deps.sala.enLaRed(tx).catch(() => "duda" as const);
    if (e === "duda") return { como: "en-camino" };
    const movio = await (e === "entro" ? deps.sala.mandado(s, puesto, tx) : deps.sala.fallo(s, puesto, tx)).catch(() => false);
    return { como: !movio ? "en-camino" : e === "entro" ? "mandado" : "fallo" };
  }

  /**
   * Le pide a la sala que mire en la red el pago de ese puesto. Si entró, queda mandado. Si no movió plata ni puede entrar, queda libre y su
   * fila lo dice. `tocado`: lo pidió una persona, y si no se sabe la fila le dice qué hacer. Si la sala justo está esperando a la red se le
   * pregunta de nuevo enseguida, para no decir algo que todavía no se miró. `confirma`: esa persona dice además que a quien ganó no le llegó.
   * `false` si el premio no cambió.
   */
  async function comprobar(puesto: number, tocado = false, confirma = false): Promise<boolean> {
    const s = sala;
    const p = leidos?.[puesto];
    if (!s || p?.estado !== "apartado" || p.tx === undefined) return false;
    const { tx } = p;
    let r: Comprobado = "red";
    for (let vez = 0; vez <= MIRANDO_VECES; vez++) {
      if (vez > 0) await new Promise<void>((listo) => void deps.esperar(listo, MIRANDO_CADA_MS));
      if (sala !== s) return false;
      r = await deps.sala.comprobar(s, puesto, tx, confirma).catch((): Comprobado => "red");
      if (!tocado || typeof r === "string" || r.como !== "en-camino" || !r.mirando) break;
    }
    if (r === "sin-paso") r = await comprobarDesdeAca(s, puesto, tx);
    if (sala !== s) return false;
    if (typeof r === "string" || r.como === "en-camino") {
      // Lo que se puede confirmar cambia con cada mirada que sí llegó a la red, la haya pedido alguien o no.
      if (typeof r !== "string" && !r.mirando && confirmables.has(tx) !== (r.confirmable === true)) {
        if (r.confirmable) confirmables.add(tx);
        else confirmables.delete(tx);
        if (!tocado) deps.alCambiar();
      }
      const antes = sinSaber.get(tx);
      // Sin un toque no se suma nada. Lo que ya decía cambia solo si dejó de ser cierto: pasó la hora, o volvió la conexión.
      const viejo = antes === "red" || antes === "ya" || (typeof antes === "number" && antes <= deps.ahora());
      if (!tocado && (!viejo || (typeof r !== "string" && r.mirando))) return false;
      const ahora = typeof r === "string" ? "red" : r.en === undefined ? "sin-ver" : deps.ahora() + r.en * 1000;
      sinSaber.set(tx, ahora);
      if (!tocado && ahora !== antes) deps.alCambiar();
      return false;
    }
    if (r.como === "fallo") fallaron.set(puesto, "cpoPremioFallo");
    if (r.como === "no-salio") fallaron.set(puesto, "cpoPremioNoSalio");
    return true;
  }

  /** Una hora de volver a probar que ya pasó deja de ser una hora: la fila dice que ya se puede. `true` si alguna cambió. */
  function pasoLaHora(): boolean {
    let cambio = false;
    for (const [tx, que] of sinSaber) {
      if (typeof que !== "number" || que > deps.ahora()) continue;
      sinSaber.set(tx, "ya");
      cambio = true;
    }
    return cambio;
  }

  /** Una vuelta: leer, y preguntar por cada premio en camino. Si no se pudo, la fila no queda con una hora que ya pasó. */
  async function vuelta(): Promise<void> {
    const s = sala;
    await leerYPreguntar();
    if (sala === s && pasoLaHora()) deps.alCambiar();
  }

  async function leerYPreguntar(): Promise<void> {
    if (!(await leer())) return;
    let llego = false;
    for (let i = 0; i < (leidos?.length ?? 0); i++) if (leidos?.[i]?.estado === "apartado" && (await comprobar(i))) llego = true;
    if (llego) await leer();
  }

  /** Si ya no hay nada que mirar solo. Con la bandera apagada solo se sigue un premio en camino: las cuentas no se esperan. */
  function nadaQueMirar(): boolean {
    if (sinRuta) return true;
    return leidos !== null && (deps.sala.soloDecide ? !leidos.some((p) => p.estado === "apartado") : leidos.every((p) => p.estado === "mandado"));
  }

  function seguir(): void {
    const s = sala;
    parar?.();
    parar = null;
    if (!s || nadaQueMirar() || deps.ahora() - desde >= COMO_MUCHO_MS || deps.ahora() >= s.vence) return;
    parar = deps.esperar(
      () => {
        // Con la pestaña escondida no se pregunta: se mira al volver.
        const mirada = document.visibilityState === "hidden" ? Promise.resolve() : vuelta();
        void mirada.finally(() => {
          if (sala === s) seguir();
        });
      },
      deps.ahora() - desde < SEGUIDO_DURANTE_MS ? CADA_MS : DESPACIO_MS,
    );
  }

  /** Al volver a la pestaña se lee enseguida, también si ya se había dejado de seguir. */
  function alVolver(): void {
    const s = sala;
    if (!s || document.visibilityState === "hidden" || nadaQueMirar()) return;
    parar?.();
    parar = null;
    desde = deps.ahora();
    void vuelta().finally(() => {
      if (sala === s) seguir();
    });
  }

  /** Lee de nuevo después de un paso y sigue mirando: puede haber quedado un premio en camino. */
  const leerYSeguir = (): void => void leer().then(() => parar === null && seguir());

  /** La cuenta que dejó quien ganó, con su línea: la hora y las letras que también ve en su celular. */
  function cuentaDejada(p: PremioEnSala): CuentaDejada {
    if (p.cuenta === undefined) return {};
    const completa = p.dejada !== undefined && p.letras !== undefined;
    return { destino: p.cuenta, ...(completa ? { deDonde: deps.fmt("cpoCuentaDeDonde", { hora: deps.hora(p.dejada as number), letras: p.letras as string }) } : {}) };
  }

  const marca = (texto: string): HTMLElement => {
    const m = document.createElement("span");
    m.className = "cpo-marca";
    m.textContent = texto;
    return m;
  };

  /** Una marca que dice además de qué cuenta habla, para compararla con la que ve quien ganó en su celular. */
  const marcaCon = (clave: string, cuenta: string | undefined): HTMLElement =>
    marca(cuenta === undefined ? deps.tx(clave) : `${deps.tx(clave)}: ${cuenta.slice(0, 4)}…${cuenta.slice(-4)}`);

  /** Una línea entera debajo de la marca. */
  const linea = (texto: string, seAnuncia = true): HTMLElement => {
    const p = document.createElement("p");
    p.className = "cpo-salio";
    if (seAnuncia) p.setAttribute("role", "status");
    p.textContent = texto;
    return p;
  };

  /** Un botón de la fila. `foco` es lo que el panel usa para devolverle el foco al dibujar de nuevo: a él, o al que quedó en su lugar. */
  function botonDe(clave: string, foco: string, alTocar: () => void): HTMLElement {
    const b = deps.boton(deps.tx(clave), alTocar);
    b.dataset.mandarDe = foco;
    return b;
  }

  /** Hace algo con el premio de ese puesto, una sola cosa a la vez. Mientras dura, su botón lo dice, y al final se lee la sala de nuevo. */
  function trabajar(puesto: number, hacer: () => Promise<unknown>): void {
    if (comprobando.has(puesto)) return;
    const s = sala;
    comprobando.add(puesto);
    deps.alCambiar();
    void hacer()
      .then(leer)
      .finally(() => {
        // Con otra campaña a la vista, ese puesto ya es de otro premio.
        if (sala !== s) return;
        comprobando.delete(puesto);
        deps.alCambiar();
        // Alguien está mirando: se sigue leyendo, también si ya se había dejado. Si no, lo que se acaba de decir envejecería solo.
        desde = deps.ahora();
        if (parar === null) seguir();
      });
  }

  /**
   * Quien organiza dice que ya lo pagó por otro lado. La sala lo acepta solo si el pago en camino ya venció. Antes se mira ese pago una vez
   * más: si al final entró, el premio queda mandado con él y no hay nada que anotar.
   */
  async function yaLoPague(puesto: number, tx: string | undefined): Promise<void> {
    const s = sala;
    if (!s) return;
    if (await comprobar(puesto)) {
      fallaron.delete(puesto);
      if ((await leer()) && leidos?.[puesto]?.estado === "mandado") return;
    }
    if (sala !== s) return;
    const r = await deps.sala.anotar(s, puesto, null).catch((): Apartado => "red");
    if (sala === s && r === "red" && tx !== undefined) sinSaber.set(tx, "red");
  }

  /** Lo que se pregunta antes de anotar o soltar un premio en camino: el texto, el botón que confirma y lo que hace. */
  const PREGUNTAS = {
    pagado: { texto: "cpoPremioPagadoT", si: "cpoPremioPagadoSi", hacer: (puesto: number, tx: string | undefined) => yaLoPague(puesto, tx) },
    "no-llego": { texto: "cpoPremioNoLlegoT", si: "cpoPremioNoLlegoSi", hacer: (puesto: number) => comprobar(puesto, true, true) },
  } as const;

  /** Las líneas de esa pregunta. El foco queda en Volver: con dos toques seguidos no se confirma. */
  function preguntar(cual: keyof typeof PREGUNTAS, puesto: number, nombre: string, { tx, destino }: PremioEnSala): HTMLElement[] {
    const { texto, si, hacer } = PREGUNTAS[cual];
    return [
      marcaCon("cpoPremioEnCamino", destino),
      linea(deps.fmt(texto, { nombre })),
      botonDe(si, `premio-${puesto}`, () => {
        confirmando.delete(puesto);
        trabajar(puesto, () => hacer(puesto, tx));
      }),
      botonDe("cpoVolver", `${cual}-${puesto}`, () => {
        confirmando.delete(puesto);
        deps.alCambiar();
      }),
    ];
  }

  /** El botón que lleva a esa pregunta. */
  const botonDePregunta = (clave: string, cual: keyof typeof PREGUNTAS, puesto: number): HTMLElement =>
    botonDe(clave, `${cual}-${puesto}`, () => {
      confirmando.set(puesto, cual);
      deps.alCambiar();
    });

  /** La sala dice que ese pago no salió ni puede salir: falta que quien organiza lo confirme. */
  const sePuedeConfirmar = ({ tx, vencio }: PremioEnSala): boolean => tx !== undefined && vencio === true && confirmables.has(tx);

  function enCamino(puesto: number, nombre: string, p: PremioEnSala, conLaCuenta: boolean): HTMLElement[] {
    const { tx, destino, vencio } = p;
    const confirmable = sePuedeConfirmar(p);
    const pregunta = conLaCuenta ? confirmando.get(puesto) : undefined;
    if (pregunta !== undefined && (pregunta === "pagado" ? vencio : confirmable)) return preguntar(pregunta, puesto, nombre, p);
    // Lo que se preguntaba ya no corresponde: no vuelve a salir solo más tarde.
    confirmando.delete(puesto);
    const ocupado = comprobando.has(puesto);
    pasoLaHora();
    const partes = [marcaCon("cpoPremioEnCamino", destino), botonDe(ocupado ? "cpoCargando" : "cpoComprobarPremio", `premio-${puesto}`, () => trabajar(puesto, () => comprobar(puesto, true)))];
    const que = tx === undefined ? undefined : sinSaber.get(tx);
    if (!conLaCuenta) {
      // Lo que se dice no nombra botones que acá no están.
      if (confirmable && que !== "red") partes.push(linea(deps.tx("cpoMandarFaltaCuenta")));
      else if (que !== undefined) partes.push(linea(loQueSigue(que === "sin-ver" ? "ya" : que, nombre, vencio === true)));
      return partes;
    }
    // Con la prueba de que no salió, lo que hay que hacer no es esperar.
    if (confirmable && que !== "red") partes.push(linea(deps.fmt("cpoPremioCasi", { nombre })));
    else if (que !== undefined) partes.push(linea(loQueSigue(que, nombre, vencio === true)));
    if (vencio && !ocupado) {
      if (confirmable) partes.push(botonDePregunta("cpoPremioNoLlego", "no-llego", puesto));
      partes.push(botonDePregunta("cpoPremioPagado", "pagado", puesto));
    }
    // Mientras ese pago todavía puede entrar alcanza con esperar. Si pasó su hora y no se llega a saber, se puede pedir ayuda.
    if (tx !== undefined && !confirmable && (que === "sin-ver" || (que !== undefined && que !== "red" && vencio))) partes.push(pedirAyuda(puesto, tx));
    return partes;
  }

  /** Qué hacer con un premio en camino que se comprobó y no se sabe cómo terminó. */
  function loQueSigue(que: number | "ya" | "sin-ver" | "red", nombre: string, vencio: boolean): string {
    if (que === "red") return deps.tx("cpoSinConexion");
    if (que === "sin-ver") return deps.fmt(vencio ? "cpoPremioSinVerYa" : "cpoPremioSinVer", { nombre });
    if (que === "ya") return deps.tx("cpoPremioProbarYa");
    // La hora de volver a probar se redondea para arriba: antes todavía no se sabría.
    return deps.fmt("cpoPremioEsperar", { hora: deps.hora(Math.ceil(que / 60_000) * 60_000) });
  }

  /** El botón que abre un correo con el lugar, la sala y la huella del pago. */
  function pedirAyuda(puesto: number, tx: string): HTMLElement {
    return deps.boton(deps.tx("cpoPremioEscribir"), () => {
      const a = document.createElement("a");
      a.href = deps.sala.ayuda(deps.fmt("cpoPremioAsunto", { n: puesto + 1, sala: sala?.id ?? "", pago: tx }));
      a.click();
    });
  }

  /** La línea de un premio que quedó libre porque su envío no movió plata. */
  function sinPlata(puesto: number): HTMLElement[] {
    const clave = fallaron.get(puesto);
    return clave === undefined ? [] : [linea(deps.tx(clave))];
  }

  return {
    mirar(s) {
      if (sala?.id === s.id && sala.token === s.token) return;
      detener();
      sala = s;
      desde = deps.ahora();
      document.addEventListener("visibilitychange", alVolver);
      void vuelta().finally(() => {
        if (sala === s) seguir();
      });
    },
    estado(puesto) {
      const p = leidos?.[puesto];
      if (p?.estado === undefined) return p || deps.sala.soloDecide ? "libre" : "sin-saber";
      return p.estado === "mandado" ? "mandado" : "en-camino";
    },
    abierta: (puesto) => leidos?.[puesto]?.abierta,
    abrio(puesto) {
      abiertos.add(puesto);
      const p = leidos?.[puesto];
      if (p) p.abierta = true;
      // Alguien está adelante: se lo sigue mirando desde ahora, también si pasaron horas desde el sorteo.
      desde = deps.ahora();
      // La cuenta de quien ganó puede haber llegado recién: se lee en el momento.
      void leer().then(seguir);
    },
    conCuenta: (puesto) => leidos?.[puesto]?.cuenta !== undefined,
    faltaDecidir(puesto) {
      const p = leidos?.[puesto];
      if (p?.estado !== "apartado" || p.tx === undefined || p.vencio !== true || comprobando.has(puesto)) return false;
      const que = sinSaber.get(p.tx);
      return que !== "red" && (que !== undefined || sePuedeConfirmar(p));
    },
    fila(puesto, nombre, conLaCuenta) {
      const p = leidos?.[puesto];
      if (p?.estado !== "apartado") confirmando.delete(puesto);
      // Con la bandera apagada la fila es la de siempre, salvo que la sala sepa algo de este premio.
      if (deps.sala.soloDecide && p?.estado === undefined && p?.cuenta === undefined) return { partes: sinPlata(puesto), libre: true };
      if (!p) {
        if (!fallo) return { partes: [marca(deps.tx("cpoCargando"))], libre: false };
        return { partes: [marca(deps.tx("cpoPremioSinLeer")), deps.boton(deps.tx("cpoReintentar"), () => void leer())], libre: false };
      }
      if (p.estado === "mandado") return { partes: [marcaCon("cpoPremioMandado", p.destino)], libre: false };
      if (p.estado === "apartado") return { partes: enCamino(puesto, nombre, p, conLaCuenta), libre: false };
      const partes = [marcaCon(p.cuenta === undefined ? "cpoCuentaFalta" : "cpoCuentaLista", p.cuenta)];
      const { deDonde } = cuentaDejada(p);
      if (deDonde !== undefined) partes.push(linea(deDonde, false));
      return { partes: [...partes, ...sinPlata(puesto)], libre: true };
    },
    async paraMandar(puesto) {
      const s = sala;
      if (!s) return "red";
      if (!(await leer())) return sinRuta ? "sin-sala" : "red";
      const p = leidos?.[puesto];
      if (!p || p.estado !== undefined) return "no-libre";
      const quien = ventanaNueva();
      return {
        ...cuentaDejada(p),
        desde: Math.floor((empezo ?? (s.venceSinEspera ?? s.vence) - VIDA_CAMPANA_MS) / 1000),
        sabidos: () => [...losDeLaSala(), ...(deps.pagos?.deOtras(s.id) ?? [])],
        apartar: async (x) => {
          const r = await deps.sala.apartar(s, puesto, { ...x, quien });
          if (r === "ok") fallaron.delete(puesto);
          leerYSeguir();
          return r;
        },
        releer: async () => {
          if (sala !== s || !(await leer())) return "red";
          const ahora = leidos?.[puesto];
          return !ahora || ahora.estado !== undefined ? "no-libre" : cuentaDejada(ahora);
        },
        descartar: async (cuenta) => {
          const r = await deps.sala.descartar(s, puesto, cuenta);
          leerYSeguir();
          return r;
        },
        yaEsta: async (pago) => {
          const r = await deps.sala.anotar(s, puesto, pago);
          leerYSeguir();
          return r;
        },
        salio: async (tx) => {
          await deps.sala.mandado(s, puesto, tx);
          leerYSeguir();
        },
        noSalio: async (tx) => {
          await deps.sala.soltar(s, puesto, { tx, quien });
          leerYSeguir();
        },
      };
    },
    detener,
  };
}
