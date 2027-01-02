import { claveDeCobrar, cuentaDelPremioActiva, salaDeCobrar } from "../campana/cuenta-del-premio";
import { tomarElCodigoDeSeguir } from "../campana/con-su-cuenta";
import { cuentaConectada, hayCampanaActiva } from "../campana/en-curso";
import { faseEnCurso, laSinTerminar, lasQueEsperan, plegarLasQueEsperan, volverALaSinTerminar } from "../campana/premios-aparte";
import { cargaOpcional } from "../carga-opcional";
import { t } from "../i18n";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { hayBorrador } from "./campana-borrador-aqui";
import { atenderVentanaDeGoogle, cerrarVentana, pintarCapa } from "./campana-ventana";
import { callarPasoEnEstaCarga, esperarAQuienGano, nadaSeAbreSolo, permitirPasoDelPremio } from "./cuenta-lista-flujo";
import { type DepsDelPremio, arrancarPremio } from "./premio-entrada";
import { pideElPremioAqui } from "./premio-pide";
import { hayModoOficial, network } from "../stellar/config";
import { currentSession, entrar, trasLaRetoma } from "./wallet-ui";

/** Quien entra desde la portada marca que va a sortear (`wallet-ui.ts`): quien ganó no, así que se borra esa marca. */
function olvidarQueVaASortear(): void {
  try {
    sessionStorage.removeItem("tinkazo.abrir");
  } catch {
    /* sin almacenamiento, no hay marca */
  }
}

/** Cuánto espera el panel a su cara nueva, como mucho. Son dibujos: con la red lenta del evento, el panel sale igual y ella se pone al llegar. */
const TOPE_DE_LA_CARA_MS = 1_500;
const conTope = (carga: Promise<unknown>): Promise<unknown> => Promise.race([carga, new Promise((r) => setTimeout(r, TOPE_DE_LA_CARA_MS))]);

/** Lo que la entrada del premio le pide a la página. */
function depsReales(): DepsDelPremio {
  // Recibir mi premio de una campaña de personas (issue 584): antes de abrir el saldo, su cuenta queda en su fila de la sala.
  const cobrar = cuentaDelPremioActiva() ? salaDeCobrar(location.search) : null;
  // Se lee ya: entrar con Google puede cambiar el fragmento.
  const clave = claveDeCobrar(location.hash);
  return {
    pideElPremio: pideElPremioAqui,
    cuentaDeLaSesion: () => currentSession()?.address ?? null,
    // Con `capture`, esta escucha corre antes que la de `main.ts`: la portada se queda, con la ventana del saldo encima.
    alEntrar: (f) => {
      const alCambiar = (ev: Event): void => {
        const cuenta = (ev as CustomEvent<string | null>).detail ?? null;
        if (cuenta) olvidarQueVaASortear();
        f(cuenta);
      };
      document.addEventListener("tinkazo:sesion", alCambiar, { capture: true });
    },
    entrar: () => void entrar({ conTerminos: true }),
    retoma: () => trasLaRetoma(),
    nadaSeAbreSolo,
    esperarla: esperarAQuienGano,
    permitir: permitirPasoDelPremio,
    abrir: (cuenta) =>
      void (cobrar === null ? import("./saldo").then((m) => m.abrirSaldo({ address: cuenta })) : import("./cobro").then((m) => m.cobrarElPremio(cobrar, cuenta, clave))).catch(() =>
        avisarQueNoCargo(),
      ),
    quitarDeLaDireccion: () => {
      // La limpia el cobro al terminar: una recarga en el medio lo retoma.
      if (cobrar !== null) return;
      try {
        const u = new URL(location.href);
        u.searchParams.delete("premio");
        history.replaceState(history.state, "", u.toString());
      } catch {
        /* sin historial, la dirección queda como está */
      }
    },
  };
}

/**
 * Lo que la herramienta hace con las campañas, detrás de su bandera (`main.ts`): la pestaña que deja la ventana de Google,
 * la entrada de quien ganó y el sorteo de una empresa. Esto último no depende de `?campana`: el aviso de un sello pendiente
 * se retoma al cargar la página (también después de volver de la ventana de Google, que recarga la página sin ese
 * parámetro), y el panel de quien organiza se monta con `?campana`, cuando esta compu tiene una sala de campaña activa o
 * cuando este navegador guarda una campaña por activar (`borrador.ts`). Sin ninguna de las tres, la herramienta es la de siempre.
 *
 * La campaña por activar se ve hasta que se activa o se deja: en el modo oficial, la página abre la herramienta con el
 * panel y nada más, con o sin sesión, al recargar, al tocar Sortear y al volver mañana. Al entrar con Google la página
 * queda abierta y recibe la sesión (la ventana de Google es otra pestaña), y si se recarga el borrador sigue guardado: los
 * dos casos caen acá. En Prueba no se activa: un aviso lleva a la campaña en el modo oficial (`campana-pendiente.ts`).
 */
export function arrancar(): void {
  // El código para seguir en otro aparato trae la clave de los nombres: sale de la dirección antes que nada.
  if ((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto")) tomarElCodigoDeSeguir();
  const premio = new URLSearchParams(location.search).get("premio") === "1";
  let sesion: Storage | null = null;
  try {
    sesion = sessionStorage;
  } catch {
    sesion = null;
  }
  const atendida = atenderVentanaDeGoogle({
    sesion,
    ahora: Date.now(),
    pideElPremio: premio,
    pintar: pintarCapa,
    cerrar: cerrarVentana,
    callar: callarPasoEnEstaCarga,
    tx: t,
  });
  if (atendida) return;
  if (premio) return arrancarPremio(depsReales());
  // A quien entra y tiene un premio esperando de un evento se lo dice una línea (issue 848).
  if (cuentaDelPremioActiva()) void import("./premio-esperando").then((m) => m.mirarSiHayUnPremio()).catch(() => undefined);
  // Las escuchas del sello se registran ya, con el módulo bajado: ninguna se baja recién en el momento del evento.
  void import("./campana-resultado-real").then((m) => m.arrancarElPuente()).catch(() => undefined);
  const params = new URLSearchParams(location.search);
  // Una demostración no es la campaña de nadie: la campaña por activar no se pone encima de ella.
  const porActivar = !sinCampana(params) && hayBorrador();
  const enOficial = network.name === "mainnet";
  const avisa = porActivar && !enOficial && hayModoOficial;
  // Con el mundo y el sitio con la cara nueva, el panel y el aviso llegan vestidos: la cara baja junto con ellos. Si no baja, quedan
  // como siempre, y si tarda no la esperan. Sin la variable, el armado no la trae.
  const vestir = (): Promise<unknown> => (import.meta.env.VITE_SITIO_NUEVO === "1" && document.body.dataset.mundo === "1" ? conTope(cargaOpcional(import("./campana-vestida"))) : Promise.resolve());
  if (avisa) void Promise.all([import("./campana-pendiente"), vestir()]).then(([m]) => m.avisarEnPrueba()).catch(() => undefined);
  const conCampana = params.has("campana");
  // Una campaña de otro día, que solo espera que alguien reciba su premio, deja libre su lugar (issue 848). Quien abre la dirección del panel
  // la quiere ver, salvo que ya tenga otra campaña por activar y no haya pedido los premios. Una línea la trae de vuelta. Si el lugar queda
  // libre, vuelve sola la que se dejó sin terminar para ir a mandarlos. Con una por activar a la vista no: la taparía, y la línea la ofrece.
  if (!sinCampana(params)) {
    if (!conCampana || (porActivar && params.get("campana") !== "premios")) plegarLasQueEsperan(almacenDeAca(), network.name, Date.now());
    if (!(porActivar && enOficial)) volverALaSinTerminar(almacenDeAca(), network.name, Date.now());
  }
  // Quien organiza ve su campaña sin tocar nada, con o sin sesión: la dirección del panel y una campaña por activar abren la
  // herramienta. En Prueba con un borrador no: el aviso de la portada lleva a la campaña en el modo oficial.
  if (!avisa && (conCampana || (porActivar && enOficial))) abrirLaHerramienta();
  if (conCampana || hayCampanaActiva() || (porActivar && enOficial)) {
    // El panel baja aparte y tarda unos cuadros: hasta que existe, la página marca que viene y el editor del sorteo común no se pinta
    // (`campana-sala.css`). La marca se saca en cuanto el panel está o no se pudo montar, para que el editor nunca quede escondido.
    const viene = !params.has("demo");
    if (viene) document.documentElement.dataset.campana = "";
    void Promise.all([import("./campana-sala"), vestir()])
      .then(([m]) => m.montarPanelDeCampana())
      .catch(() => undefined)
      .finally(() => {
        if (viene) delete document.documentElement.dataset.campana;
      });
  }
  if (!sinCampana(params) && hayAlgoAparte(porActivar && enOficial)) {
    void import("./premios-sin-mandar").then((m) => m.avisarLosQueFaltan()).catch(() => undefined);
  }
}

/** Una demostración no es la campaña de nadie. */
const sinCampana = (params: URLSearchParams): boolean => ["demo", "pose", "instant"].some((k) => params.has(k));

/** Si hay una campaña a un costado: con premios sin mandar, sin terminar, o por activar detrás de una ya sorteada. */
function hayAlgoAparte(borrador: boolean): boolean {
  const de = [almacenDeAca(), network.name, Date.now(), null] as const;
  return lasQueEsperan(...de).length > 0 || laSinTerminar(...de) !== undefined || (borrador && faseEnCurso(...de) === "sorteada");
}

function almacenDeAca(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * La página abre la herramienta, donde vive el panel: la portada de siempre competía con él. Es el mismo camino que Sortear
 * del menú (`#sortear`, que `main.ts` atiende con el evento del fragmento). Solo desde la dirección sin fragmento (la que deja
 * crear-campana.html, el logo o el menú): `#mis-sorteos` o `#portada` se respetan.
 */
function abrirLaHerramienta(): void {
  if (location.hash !== "") return;
  try {
    history.replaceState(history.state, "", `${location.pathname}${location.search}#sortear`);
    dispatchEvent(new Event("hashchange"));
  } catch {
    /* sin historial, la portada sigue y el menú lleva a la campaña */
  }
}
