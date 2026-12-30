/**
 * Lo que esta carpeta hace sola en la herramienta (#849), con la llave prendida y con alguien adentro: recibir a quien vuelve de Didit,
 * seguir esperando el resultado de quien recargó, y ofrecer el renglón cuando se cierra un resultado. Lo baja `main.ts`, y solo entonces.
 *
 * Lo baja toda persona que entra, también la que nunca va a usar esto: acá va lo justo para saber si hay algo que hacer, y el resto (preguntarle
 * al servicio, las pantallas) baja recién si lo hay. Lo cuida `peso.test.ts`.
 */
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { AVISO_MOMENTO, ETIQUETA_PROPIA, mirarLaListaCon } from "../ingreso/tecla";
import { app } from "../state";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { ponerComoSeAbre } from "./enganche";
import { marcasDe, tomarLaQueFalta, vaElRenglon, VALE_MS } from "./marcas";
import { laPagina, ponerLaPagina, quienEstaAdentro, type Pagina } from "./pagina";
import type { Quien } from "./servicio";

let seguir: typeof import("./seguir") | null = null;
const traerSeguir = async (): Promise<typeof import("./seguir")> => (seguir ??= await import("./seguir"));

/** Cambió lo que se le ofrece: la fila de los juegos se vuelve a dibujar. Es el aviso de `seguir.ts`, que acá todavía puede no haber bajado. */
const avisar = (): void => void document.dispatchEvent(new Event("tinkazo:confirmado"));

/** Por quiénes ya se preguntó, en esta carga, para la fila de los juegos. */
const preguntados = new Set<string>();
/**
 * Si a quien está adentro ya se le abrieron los juegos: para la fila de los juegos, que lo une `main.ts`. Contesta en el acto, con lo que se
 * sabe. Si todavía no se sabe nada, vale lo que recuerda este aparato (ya vio la fiesta) y se pregunta una vez: al contestar avisa.
 */
export function tieneLosDePremio(): boolean {
  const q = quienEstaAdentro(), sabe = q && seguir?.loUltimo(q.persona);
  if (!q || sabe) return sabe?.estado === "lista";
  if (!preguntados.has(q.persona) && !enPlenoMomento()) {
    preguntados.add(q.persona);
    void traerSeguir().then((m) => m.preguntar(q)).then((r) => void (r.tipo === "apagado" && avisar())).catch(() => undefined);
  }
  return marcasDe(q.persona).fiesta === true;
}
/**
 * Si tocar Abrirla lleva a algún lado. Con el servicio apagado, no. A quien entró solo con una billetera el servicio no la reconoce, y entrar
 * otra vez con lo mismo la dejaría en el mismo lugar. Si su sesión de Tinkazo venció, sí: entra de nuevo y sigue.
 */
export function sePuedenAbrirLosDePremio(): boolean {
  const s = laPagina()?.sesion(), q = quienEstaAdentro();
  return !seguir?.estaApagado(q?.persona ?? null) && (!s || s.label === ETIQUETA_PROPIA || q !== null);
}
/** Lo que hace la tarjeta de un juego cerrado: la pantalla que va según cómo está la persona. Sin nadie adentro, primero se entra. */
export async function abrirLosDePremio(): Promise<void> {
  const q = quienEstaAdentro(), p = laPagina();
  if (!q && !p?.sesion()) return p?.entrar();
  if (!q) return sePuedenAbrirLosDePremio() ? (await import("./ventana")).abrirVentana(null, "entrar", { red: p?.red }) : undefined;
  const [m, r] = await Promise.all([import("./ventana"), traerSeguir().then((x) => x.preguntar(q))]);
  if (r.tipo === "visto") return m.abrirLoQueToca(q);
  if (r.tipo !== "apagado") m.abrirVentana(q, r.tipo === "sesion" ? "entrar" : r.tipo === "sin-red" ? "sinred" : "nosalio", { otraVez: abrirLosDePremio });
}

/** Volvió de Didit sin su cuenta y recién entra: se sigue desde ahí. */
async function seguirLaQueFalta(): Promise<boolean> {
  const revision = tomarLaQueFalta();
  if (revision) await (await import("./vuelta")).alVolver(revision);
  return revision !== null;
}

/** Esta carga es por el botón de atrás del navegador. */
const conElDeAtras = (): boolean => (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "back_forward";

let arrancado = false;
export async function arrancar(p: Pagina): Promise<void> {
  ponerLaPagina(p);
  ponerComoSeAbre(p.abrirJuego ?? null, p.sePuedeVer);
  avisar();
  if (arrancado) return;
  arrancado = true;
  mirarLaListaCon(() => !!app.frozen);

  let dejarDeMirar: (() => void) | null = null;
  document.addEventListener(AVISO_MOMENTO, () => {
    // Empezó otro sorteo: lo del anterior se va, y se vuelve a mirar cuando se cierre su resultado.
    document.getElementById("cf-renglon")?.remove();
    dejarDeMirar?.();
    dejarDeMirar = alSalirDelMomento(enPlenoMomento, () => {
      dejarDeMirar = null;
      const q = quienEstaAdentro();
      // A quien ya no le toca no se le baja nada ni se le pregunta nada después de cada sorteo.
      if (q && seguir?.loUltimo(q.persona)?.estado !== "lista" && vaElRenglon(q.persona)) void import("./renglon").then((m) => m.ofrecerElRenglon(q)).catch(() => undefined);
    }, 1500, 4800);
  });
  document.addEventListener("tinkazo:sesion", () => {
    const q = quienEstaAdentro();
    seguir?.olvidar(q?.persona ?? null);
    avisar();
    if (q) void seguirLaQueFalta().catch(() => undefined);
    else seguir?.dejarDeSeguir();
  });

  if (new URLSearchParams(location.search).has("verificationSessionId")) {
    const m = await import("./vuelta"), revision = m.tomarLaRevision();
    if (revision) return m.alVolver(revision);
  }
  const q = quienEstaAdentro();
  if (!q || (await seguirLaQueFalta())) return;
  const { fue, volvio, avisado } = marcasDe(q.persona);
  if (volvio) return void (await import("./ventana")).esperarElResultado(q);
  // En la compu, quien dejó la página del código sigue en su celular: acá se lo espera, en silencio. Al entrar no se abre nada: está en Tu
  // cuenta. Solo si volvió recién, con el botón de atrás, se le dice dónde seguir, y una vez.
  if (fue === undefined || Date.now() - fue > VALE_MS) return;
  await enLaCompuEsperando(q, avisado === true);
}

async function enLaCompuEsperando(q: Quien, avisado: boolean): Promise<void> {
  const se = await traerSeguir();
  if (!se.enCompu()) return;
  const r = await se.preguntar(q);
  if (r.tipo !== "visto" || r.visto.estado === "nada") return;
  const [m, { esFinal }, { pantallaDe }] = await Promise.all([import("./ventana"), import("./estado"), import("./pantalla")]);
  if (esFinal(r.visto)) return m.abrirSolo(q);
  m.esperarElResultado(q);
  if (conElDeAtras() && !avisado && pantallaDe(r.visto, se.deEsteAparato(q.persona)) === "compuespera") se.cuandoSePueda(() => m.abrirLoQueToca(q), true);
}
