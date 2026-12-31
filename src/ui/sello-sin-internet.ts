import { t } from "../i18n";
import { type Internet, comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";

/**
 * Internet se corta con el sello en camino.
 *
 * Los pedidos del sello tienen sus propios plazos y juntos pasaban de los cuarenta segundos: mientras tanto la tecla decía que estaba
 * guardando, y quien organiza no se enteraba de que se había quedado sin internet. Acá se mira aparte, y se dice en la línea de la tecla,
 * que es donde está mirando. Cuando vuelve, la línea se va sola.
 */

/** Cada cuánto se mira. */
export const CADA_MIRADA_MS = 1_000;
/** Cuánto puede pasar sin que el sello avance antes de preguntarle al propio sitio: un wifi sin internet figura conectado. */
export const QUIETO_MS = 2_000;
/**
 * Cuánto sin avanzar, y sin que nadie conteste, hasta dejar un intento que todavía no pidió la firma. Que nadie conteste a tiempo también
 * le pasa a una conexión muy lenta, y ahí los pedidos del sello siguen llegando: se dice enseguida, y al sello se lo deja terminar.
 */
export const SIN_AVANZAR_MS = 30_000;
/**
 * Cuánto vale un toque de Sellar que se quedó esperando a la red (acá y en la caja de la red, `red.ts`). Hasta ahí se sigue solo. Después
 * hace falta otro toque: el sello es público y no se deshace, y no puede salir cuando quien organiza ya lo dio por perdido.
 */
export const VIDA_DEL_TOQUE_MS = 120_000;

export const ID_DE_LA_LINEA = "sello-sin-internet";

/**
 * Cómo terminó la espera: volvió internet, la persona dejó de esperar, o pasó demasiado y hace falta otro toque. `volvio-tarde`: también
 * hace falta otro toque, pero internet ya anda.
 */
export type Vuelta = "volvio" | "lo-dejo" | "tarde" | "volvio-tarde";

export interface Vigia {
  /** El sello avanzó un paso: hay internet, y vuelve a contar. */
  paso(): void;
  /** Se cortó en algún momento de este intento, o está cortado ahora. */
  seCorto(): Promise<boolean>;
  /** Ahora no vale la pena insistir, por lo último que se vio. Con internet lento sí: otro intento puede entrar. */
  sinAhora(): boolean;
  /** Avisa cuando ya no vale la pena esperar ese intento, o ya si es ahora: no hay internet, o nadie contesta hace rato. Devuelve con qué dejar de oír. */
  alCortarse(fn: () => void): () => void;
  /** Espera a que vuelva, hasta esa hora, con No sortear ahora a la vista. Si no está cortado, enseguida. */
  cuandoVuelva(hasta: number): Promise<Vuelta>;
  soltar(): void;
}

/** `sigueSolo`: cuando vuelva no hace falta otro toque, y la línea lo dice. Se pregunta al decirlo. */
export function vigilarInternet(sigueSolo: () => boolean, mirar: typeof comoEstaInternet = comoEstaInternet): Vigia {
  let como: Internet = "bien", corto = false, mirando: Promise<void> | null = null, ultimo = Date.now(), suelta = false;
  /** Termina la espera de `cuandoVuelva`, si hay una. */
  let terminar: ((como: Vuelta) => void) | null = null;
  const oyen = new Set<() => void>();
  const sin = (): boolean => sinSalida(como);
  const perdido = (): boolean => como === "sin" || (como === "mudo" && Date.now() - ultimo >= SIN_AVANZAR_MS);
  /** Que nadie conteste no es lo mismo que no tener internet: se dice lo que se sabe. */
  let sesionCerrada = false;
  const queDecir = (): string => {
    const sigue = !sesionCerrada && sigueSolo();
    if (como === "mudo") return sigue ? "selloInternetMudoSolo" : "selloInternetMudo";
    return sigue ? "selloSinInternetSolo" : "selloSinInternet";
  };
  const boton = (): HTMLElement | null => document.getElementById(`${ID_DE_LA_LINEA}-no`);
  const linea = (): void => {
    const ya = document.getElementById(ID_DE_LA_LINEA);
    if (!sin()) {
      ya?.remove();
      boton()?.remove();
      return;
    }
    let p = ya;
    if (!p) {
      p = document.createElement("p");
      p.id = ID_DE_LA_LINEA;
      p.className = "txstatus bad";
      p.setAttribute("role", "alert");
      document.getElementById("seal-status")?.after(p);
    }
    const dice = queDecir();
    if (p.dataset.i !== dice) {
      p.dataset.i = dice;
      p.textContent = t(dice);
    }
    // Con el sello en camino no se puede dejar: recién cuando solo queda esperar.
    if (!terminar || boton()) return;
    const b = document.createElement("button");
    b.type = "button";
    b.id = `${ID_DE_LA_LINEA}-no`;
    b.className = "ghost mini";
    b.dataset.i = "selloNoAhora";
    b.textContent = t("selloNoAhora");
    b.addEventListener("click", () => terminar?.("lo-dejo"));
    p.after(b);
  };
  const unaVez = (): Promise<Internet> => mirar().catch(() => "bien" as const);
  /** Un pedido que falla en el acto puede ser el wifi que cambió de antena: con el aparato conectado se confirma con otro, que tarda nada. */
  const mirarBien = async (): Promise<Internet> => {
    const ahora = await unaVez();
    return ahora === "sin" && como !== "sin" && navigator.onLine !== false ? unaVez() : ahora;
  };
  const preguntar = (): Promise<void> =>
    (mirando ??= mirarBien().then((ahora) => {
      mirando = null;
      if (suelta) return;
      como = ahora;
      corto ||= sin();
      linea();
      if (sin()) {
        if (perdido()) for (const fn of [...oyen]) fn();
        return;
      }
      ultimo = Date.now();
      terminar?.("volvio");
    }));
  const reloj = setInterval(() => {
    if (sin() || navigator.onLine === false || Date.now() - ultimo >= QUIETO_MS) void preguntar();
  }, CADA_MIRADA_MS);
  const cambio = (): void => void preguntar();
  // El sello pendiente sigue siendo de la cuenta anterior. No prometer que se va a retomar al volver la red.
  const alCambiarSesion = (e: Event): void => {
    if ((e as CustomEvent<string | null>).detail !== null) return;
    sesionCerrada = true;
    if (sin()) linea();
  };
  document.addEventListener("tinkazo:sesion", alCambiarSesion);
  addEventListener("online", cambio);
  addEventListener("offline", cambio);
  return {
    paso: () => void (ultimo = Date.now()),
    async seCorto() {
      if (!corto) await preguntar();
      return corto;
    },
    sinAhora: perdido,
    alCortarse(fn) {
      oyen.add(fn);
      if (perdido()) fn();
      return () => void oyen.delete(fn);
    },
    async cuandoVuelva(hasta) {
      // Con el aparato dormido el reloj no corre: la hora se mira también al volver.
      const aTiempo = (vuelta: Vuelta): Vuelta => (vuelta === "volvio" && Date.now() > hasta ? "volvio-tarde" : vuelta);
      await preguntar();
      if (!sin() || suelta) return aTiempo("volvio");
      const vuelta = await new Promise<Vuelta>((r) => {
        const tope = setTimeout(() => terminar?.("tarde"), Math.max(0, hasta - Date.now()));
        terminar = (c) => {
          clearTimeout(tope);
          terminar = null;
          r(c);
        };
        linea();
      });
      return aTiempo(vuelta);
    },
    soltar() {
      suelta = true;
      como = "bien";
      clearInterval(reloj);
      document.removeEventListener("tinkazo:sesion", alCambiarSesion);
      removeEventListener("online", cambio);
      removeEventListener("offline", cambio);
      linea();
      terminar?.("lo-dejo");
    },
  };
}

/** Los pasos del sello, como los cuenta `anchor.ts`. */
type Paso<P> = (paso: P, detalle?: string) => void;

/**
 * Arma y manda un sello, y si internet se corta mientras se arma no espera a los pedidos que quedaron colgados: con un wifi que no contesta,
 * el navegador tarda minutos en darse por vencido. Una conexión lenta no es un corte: mientras el sello avance se lo deja (`SIN_AVANZAR_MS`). Hasta que se pide la firma no salió nada, así que ese intento se deja ahí: aunque sus
 * pedidos contesten después, no llega a pedir ninguna firma. Desde la firma ya no se corta, porque puede haber entrado.
 */
export function dejarloSiSeCorta<P extends string, R>(internet: Vigia, onStep: Paso<P | "signing">, sellar: (onStep: Paso<P | "signing">) => Promise<R>): Promise<R> {
  let dejado = false, firmando = false;
  return new Promise<R>((si, no) => {
    const dejarDeOir = internet.alCortarse(() => {
      if (firmando) return;
      dejado = true;
      no(new TypeError("Failed to fetch"));
    });
    // Un turno después: si ya estaba cortado, no se arma nada.
    void Promise.resolve()
      .then(() => (dejado ? undefined : sellar((paso, detalle) => {
        if (dejado) throw new Error("sin-conexion");
        firmando ||= paso === "signing";
        onStep(paso, detalle);
      }).then(si)))
      .catch(no)
      .finally(dejarDeOir);
  });
}
