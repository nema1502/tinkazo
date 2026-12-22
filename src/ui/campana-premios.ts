/**
 * Los premios en dólares en el panel de una campaña de personas (issue 584): qué dice la fila de cada persona que ganó y si se puede
 * mandar su premio. Todo sale de lo que contesta la sala, que es la única que decide (`workers/sala/src/premios.ts`): acá no se
 * recuerda ni se supone nada. Solo un premio libre lleva Mandar. Uno en camino dice cómo comprobarlo y no se vuelve a ofrecer.
 *
 * Con la bandera del sitio apagada (`soloDecide`) la sala decide igual: un premio que otro aparato apartó o mandó no se paga de nuevo. La
 * fila queda como siempre y solo suma lo que la sala sabe. Con una sala de antes, que no lleva los premios, se manda como siempre.
 */
import { VIDA_CAMPANA_MS } from "../campana/en-curso";
import type { Apartado, PagoArmadoDelPremio, PremioEnSala } from "../sala/campana-premios";
import type { SalaDeCampana } from "../sala/campana-org";

/** Lo de afuera: la sala y la red. */
export interface PremiosEnSala {
  /** La bandera del sitio está apagada: la fila no pide ni promete la cuenta de quien ganó, y la sala decide igual. */
  soloDecide?: boolean;
  leer: (s: SalaDeCampana) => Promise<PremioEnSala[] | "red" | "sin-ruta">;
  apartar: (s: SalaDeCampana, puesto: number, p: PagoArmadoDelPremio) => Promise<Apartado>;
  anotar: (s: SalaDeCampana, puesto: number, pago: { destino: string; tx: string } | null) => Promise<Apartado>;
  descartar: (s: SalaDeCampana, puesto: number, cuenta: string) => Promise<Apartado>;
  mandado: (s: SalaDeCampana, puesto: number, tx: string) => Promise<boolean>;
  soltar: (s: SalaDeCampana, puesto: number, p: { tx: string; quien: string }) => Promise<boolean>;
  fallo: (s: SalaDeCampana, puesto: number, tx: string) => Promise<boolean>;
  /** Cómo terminó ese pago, y ningún otro, según la red: entró bien, o entró y falló. Que no aparezca es `duda`. */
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
   * ventana, o `null`: si ya no es esa, contesta `cambio`.
   */
  apartar: (p: { destino: string; tx: string; cuenta: string | null }) => Promise<Apartado>;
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
  /** Las huellas de los pagos que la sala ya tiene anotados, de todos los premios. */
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
}

export interface PremiosDelPanel {
  /** El resultado de esa sala está a la vista: la lee, y la sigue leyendo mientras quede un premio sin mandar. */
  mirar: (s: SalaDeCampana) => void;
  /** Lo que suma la fila de ese puesto, y si puede llevar Mandar. */
  fila: (puesto: number, nombre: string) => { partes: HTMLElement[]; libre: boolean };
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

/** El valor al azar de una ventana (`quien` en `workers/sala/src/premios.ts`). */
const ventanaNueva = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function crearPremiosDelPanel(deps: DepsDeLosPremios): PremiosDelPanel {
  let sala: SalaDeCampana | null = null;
  /** Lo último que contestó la sala, o `null` si todavía no contestó. */
  let leidos: PremioEnSala[] | null = null;
  let fallo = false;
  /** La sala es de antes y no lleva los premios. Solo se sabe con la bandera apagada: con ella prendida es no saber. */
  let sinRuta = false;
  let desde = 0;
  let parar: (() => void) | null = null;
  /** Los pagos que se comprobaron con un toque y la red todavía no muestra: su fila dice qué hacer. */
  const sinVer = new Set<string>();
  /** Los puestos que se están comprobando con un toque. */
  const comprobando = new Set<number>();
  /** Los puestos cuyo envío entró en la red y falló: con el premio libre de nuevo, su fila lo dice. */
  const fallaron = new Set<number>();
  /** Las lecturas se numeran al pedirlas: una más vieja que contesta después no pisa a la más nueva que ya contestó. */
  let turno = 0;
  let aplicado = 0;

  function detener(): void {
    parar?.();
    parar = null;
    document.removeEventListener("visibilitychange", alVolver);
    sala = null;
    leidos = null;
    fallo = false;
    sinRuta = false;
    sinVer.clear();
    comprobando.clear();
    fallaron.clear();
  }

  /** Lee la sala y dibuja si algo cambió. Lo último que se supo queda si la lectura falla. */
  async function leer(): Promise<boolean> {
    const s = sala;
    if (!s) return false;
    const mio = ++turno;
    const contesto = await deps.sala.leer(s).catch((): "red" => "red");
    if (sala !== s) return false;
    const r = contesto === "sin-ruta" ? "red" : contesto;
    if (mio < aplicado) return r !== "red";
    aplicado = mio;
    sinRuta = contesto === "sin-ruta" && deps.sala.soloDecide === true;
    const antes = JSON.stringify([leidos, fallo]);
    fallo = r === "red";
    if (r !== "red") leidos = r;
    if (JSON.stringify([leidos, fallo]) !== antes) deps.alCambiar();
    return r !== "red";
  }

  /**
   * Le pregunta a la red por el pago de ese puesto. Si entró, la sala lo anota como mandado. Si entró y falló no movió plata ni puede
   * volver a entrar: el premio queda libre. `false` si no se movió nada.
   */
  async function comprobar(puesto: number): Promise<boolean> {
    const s = sala;
    const p = leidos?.[puesto];
    if (!s || p?.estado !== "apartado" || p.tx === undefined) return false;
    const e = await deps.sala.enLaRed(p.tx).catch(() => "duda" as const);
    if (e === "duda") return false;
    if (e === "entro") return deps.sala.mandado(s, puesto, p.tx).catch(() => false);
    const solto = await deps.sala.fallo(s, puesto, p.tx).catch(() => false);
    if (solto && sala === s) fallaron.add(puesto);
    return solto;
  }

  /** Una vuelta: leer, y preguntar por cada premio en camino. */
  async function vuelta(): Promise<void> {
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

  function enCamino(puesto: number, nombre: string, { tx, destino }: PremioEnSala): HTMLElement[] {
    const b = deps.boton(deps.tx(comprobando.has(puesto) ? "cpoCargando" : "cpoComprobarPremio"), () => {
      if (comprobando.has(puesto)) return;
      comprobando.add(puesto);
      deps.alCambiar();
      void comprobar(puesto).then(async (llego) => {
        if (!llego && tx !== undefined) sinVer.add(tx);
        await leer();
        comprobando.delete(puesto);
        deps.alCambiar();
      });
    });
    // `mandarDe` es lo que el panel usa para devolver el foco a este botón al dibujar de nuevo.
    b.dataset.mandarDe = `premio-${puesto}`;
    const partes: HTMLElement[] = [marcaCon("cpoPremioEnCamino", destino), b];
    if (tx === undefined || !sinVer.has(tx)) return partes;
    const duda = linea(deps.fmt("cpoPremioSinVer", { nombre }));
    const ayuda = deps.boton(deps.tx("cpoPremioEscribir"), () => {
      const a = document.createElement("a");
      a.href = deps.sala.ayuda(deps.fmt("cpoPremioAsunto", { n: puesto + 1, sala: sala?.id ?? "", pago: tx }));
      a.click();
    });
    return [...partes, duda, ayuda];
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
    fila(puesto, nombre) {
      const p = leidos?.[puesto];
      // Con la bandera apagada la fila es la de siempre, salvo que la sala sepa algo de este premio.
      if (deps.sala.soloDecide && p?.estado === undefined && p?.cuenta === undefined) return { partes: fallaron.has(puesto) ? [linea(deps.tx("cpoPremioFallo"))] : [], libre: true };
      if (!p) {
        if (!fallo) return { partes: [marca(deps.tx("cpoCargando"))], libre: false };
        return { partes: [marca(deps.tx("cpoPremioSinLeer")), deps.boton(deps.tx("cpoReintentar"), () => void leer())], libre: false };
      }
      if (p.estado === "mandado") return { partes: [marcaCon("cpoPremioMandado", p.destino)], libre: false };
      if (p.estado === "apartado") return { partes: enCamino(puesto, nombre, p), libre: false };
      const partes = [marcaCon(p.cuenta === undefined ? "cpoCuentaFalta" : "cpoCuentaLista", p.cuenta)];
      const { deDonde } = cuentaDejada(p);
      if (deDonde !== undefined) partes.push(linea(deDonde, false));
      if (fallaron.has(puesto)) partes.push(linea(deps.tx("cpoPremioFallo")));
      return { partes, libre: true };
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
        desde: Math.floor((s.vence - VIDA_CAMPANA_MS) / 1000),
        sabidos: () => (leidos ?? []).flatMap((x) => x.tx ?? []),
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
