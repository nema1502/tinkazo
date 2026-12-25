import { t } from "../i18n";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { accesosQueVuelven, borrarLasCampanas, borrarLosViejos, lasCampanasAlSalir } from "../sala/campana-al-salir";
import { AVISO_BORRADA, PLAZO_AL_SALIR_MS, ponerAlFrente, puedeIrAlFrente, salaDevuelveCampanas } from "../sala/campana-org";
import { sacarDelCuadro } from "./cuadro-al-salir";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import type { ComoSeSale } from "./salir-campana-carga";

/**
 * Después de Salir, si este navegador guarda una campaña viva de quien salió (#845): la que se puede retomar con la cuenta se ofrece
 * borrar, y la que no, queda y se dice, con un botón para ir a ella. Qué es cada cosa lo decide `sala/campana-al-salir.ts`.
 *
 * Antes de ofrecerlo se le pregunta a la sala si la devuelve: sin un sí claro, la campaña queda y se dice.
 *
 * No se borra sola: con una campaña en curso, quien organiza se quedaría sin manejarla acá. Cerrar la pregunta es dejarla. Salir ya
 * terminó cuando aparece, así que esperar la respuesta no frena a nadie.
 *
 * La de una cuenta que se cambió antes en esta pestaña se pregunta aparte y dice de qué cuenta es: quien sale puede ser otra persona.
 */

function elAlmacen(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Si algo de esas cuentas vuelve desde Tus campañas: sin eso no hay nada que preguntarle a la sala. */
const algoVuelve = (almacen: Storage | null, cuentas: readonly string[]): boolean =>
  lasCampanasAlSalir(almacen, cuentas, Date.now()).seRetoman.length > 0 || accesosQueVuelven(almacen, cuentas, Date.now());

/** Cuánto vale la respuesta que se pidió al abrir Tu cuenta. */
const VALE_LA_ADELANTADA_MS = 5 * 60_000;
let adelantada: { hora: number; respuesta: Promise<boolean | null> } | null = null;

/** Le pregunta a la sala antes de Salir, al abrir Tu cuenta: quien se va de una compu prestada no espera la red para leer la pregunta. */
export function adelantarLaRespuesta(cuentas: readonly string[]): void {
  if (adelantada !== null && Date.now() - adelantada.hora < VALE_LA_ADELANTADA_MS) return;
  if (algoVuelve(elAlmacen(), cuentas)) adelantada = { hora: Date.now(), respuesta: salaDevuelveCampanas().catch(() => null) };
}

/** La respuesta que se adelantó, o una nueva. La que no fue un sí se vuelve a pedir, salvo que sea de recién: no se espera dos veces. */
async function siLasDevuelve(): Promise<boolean | null> {
  const antes = adelantada;
  adelantada = null;
  const edad = antes === null ? Infinity : Date.now() - antes.hora;
  if (antes !== null && edad < VALE_LA_ADELANTADA_MS) {
    const r = await antes.respuesta;
    if (r === true || edad < PLAZO_AL_SALIR_MS) return r;
  }
  return salaDevuelveCampanas();
}

/** Los textos de la pregunta: por una campaña o por varias, de quien sale o de otra cuenta. */
const TEXTOS = {
  suya: { una: ["salirCampanaT", "salirCampanaTexto"], varias: ["salirCampanaTVarias", "salirCampanaTextoVarias"] },
  ajena: { una: ["salirCampanaOtraT", "salirCampanaOtraTexto"], varias: ["salirCampanaOtraTVarias", "salirCampanaOtraTextoVarias"] },
} as const;

/** Las cuentas por las que se hace una sola pregunta. `ajena`: es una de antes. */
interface Grupo {
  cuentas: readonly string[];
  ajena?: string;
}

/** `vuelven`: si la sala devuelve hoy las campañas de una cuenta. Solo `true` es un sí. */
export async function mirarLaCampanaAlSalir(suyas: readonly string[], como: ComoSeSale, vuelven: () => Promise<boolean | null> = siLasDevuelve): Promise<void> {
  const almacen = elAlmacen();
  const deAntes = (como.deAntes ?? []).filter((c) => !suyas.includes(c));
  const cuentas = [...suyas, ...deAntes];
  /** Una pregunta por quien sale, y otra por cada cuenta de antes. */
  const grupos: Grupo[] = [{ cuentas: suyas }, ...deAntes.map((c) => ({ cuentas: [c], ajena: c }))];
  const seRetoman = (de: readonly string[]): number => lasCampanasAlSalir(almacen, de, Date.now()).seRetoman.length;
  /** Las que se borraron en estas preguntas. */
  const borradas = { suyas: 0, ajenas: 0 };

  /** Dice lo que se borró y lo que queda, con el botón que lleva a su panel, en el modo de esa campaña. */
  const decirQueQueda = (): void => {
    const cuantas = borradas.suyas + borradas.ajenas;
    const seBorro = cuantas === 0 ? "" : t(cuantas > 1 ? "salirCampanaBorradas" : borradas.suyas > 0 ? "salirCampanaBorrada" : "salirCampanaBorradaOtra");
    const siguen = lasCampanasAlSalir(almacen, cuentas, Date.now());
    const vivas = [...siguen.quedan, ...siguen.seRetoman];
    if (vivas.length === 0) {
      // En Tus campañas de quien salió están las suyas, y no las de otra cuenta.
      const va = borradas.suyas > 0 ? { rotulo: t("salirCampanaTus"), direccion: direccionDelPanel(location.search) } : undefined;
      return seBorro === "" ? undefined : como.decir(seBorro, va, true);
    }
    // Sin cuenta el panel abre la del lugar principal, que puede ser de otra persona: sin poder traer una de estas, no se ofrece ir.
    const una = vivas.find((m) => puedeIrAlFrente(almacen, m.sala.id, Date.now()));
    como.decir(
      seBorro === "" ? t("salirCampanaQueda") : `${seBorro} ${t("salirCampanaOtra")}`,
      una && {
        rotulo: t("salirCampanaVer"),
        direccion: direccionDelPanel(location.search, una.sala.red === "testnet"),
        antes: () => {
          if (ponerAlFrente(almacen, una.sala.id, Date.now())) return true;
          // Dejó de poderse después de decirlo: se dice de nuevo, con lo que hay ahora.
          decirQueQueda();
          return false;
        },
      },
    );
  };
  // Otra pestaña está sorteando con esa cuenta: necesita todo lo guardado. Acá solo se dice que la campaña queda.
  if (como.ocupada()) return como.cuandoSePueda(decirQueQueda);
  borrarLosViejos(almacen, cuentas, Date.now());
  const vuelve = algoVuelve(almacen, cuentas) && (await vuelven().catch(() => null)) === true;
  if (vuelve && !como.ocupada()) accesosQueVuelven(almacen, cuentas, Date.now(), true);
  como.cuandoSePueda(() => {
    const primera = laQueSigue(0);
    if (vuelve && !como.ocupada() && primera) preguntar(primera);
    else decirQueQueda();
  });

  /** El primer grupo, desde ese lugar, con algo que preguntar. */
  function laQueSigue(desde: number): Grupo | undefined {
    return grupos.slice(desde).find((g) => seRetoman(g.cuentas) > 0);
  }

  /** Después de contestar una pregunta: la que sigue o, si se borró algo, qué pasó. */
  function seguirDespuesDe(g: Grupo): void {
    const otra = laQueSigue(grupos.indexOf(g) + 1);
    if (otra) return como.cuandoSePueda(() => (como.ocupada() ? decirQueQueda() : preguntar(otra)));
    if (borradas.suyas + borradas.ajenas > 0) decirQueQueda();
  }

  function preguntar(g: Grupo): void {
    const { cuentas: de, ajena } = g;
    const varias = seRetoman(de) > 1;
    const [titulo, explica] = TEXTOS[ajena === undefined ? "suya" : "ajena"][varias ? "varias" : "una"];
    /** Cerrarla sin tocar Borrarla es dejarla. */
    let seDejo = true;
    const dlg = abrirDialogo({
      titulo: t(titulo),
      onCerrar: () => {
        document.removeEventListener("tinkazo:sesion", alEntrarAlguien);
        // Después de que esta ventana devuelve el foco: si no, se lo sacaría a la que sigue.
        if (seDejo) queueMicrotask(() => seguirDespuesDe(g));
      },
    });
    // Entró alguien con la pregunta abierta: ya no es para esa persona.
    function alEntrarAlguien(e: Event): void {
      if (!(e as CustomEvent<string | null>).detail) return;
      seDejo = false;
      dlg.cerrar();
    }
    document.addEventListener("tinkazo:sesion", alEntrarAlguien);
    dlg.card.classList.add("salir-campana");
    const texto = document.createElement("p");
    texto.id = "salir-campana-texto";
    texto.textContent = t(explica).replace("{fin}", ajena?.slice(-4) ?? "");
    dlg.card.setAttribute("aria-describedby", texto.id);
    dlg.cuerpo.append(texto);
    const dejar = botonPrincipal(t(varias ? "salirCampanaDejarVarias" : "salirCampanaDejar"));
    dejar.addEventListener("click", () => dlg.cerrar());
    const borrar = document.createElement("button");
    borrar.type = "button";
    borrar.className = "mini ghost";
    borrar.textContent = t(varias ? "salirCampanaBorrarVarias" : "salirCampanaBorrar");
    borrar.addEventListener("click", () => {
      seDejo = false;
      dlg.cerrar();
      // Mientras se preguntaba, otra pestaña pudo sellar la lista o empezar a sortear: entonces ya no se puede retomar, y queda.
      const cuantas = seRetoman(de);
      if (como.ocupada() || cuantas === 0) return decirQueQueda();
      borrarLasCampanas(almacen, de, Date.now(), (huellas) => {
        sacarDelCuadro(huellas);
        document.dispatchEvent(new Event(AVISO_BORRADA));
      });
      borradas[ajena === undefined ? "suyas" : "ajenas"] += cuantas;
      seguirDespuesDe(g);
    });
    dlg.pie.append(dejar, borrar);
  }
}
