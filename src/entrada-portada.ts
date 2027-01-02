import "./styles.css";
import "./iconos.css";
import { cargaOpcional } from "./version-nueva";
import { iniciarSelector, onLangChange, texto } from "./idioma";
import { alPintarLaPortada, arrancarIdioma, deEncima, elegirIdioma } from "./idiomas/portada";
import { fijarElTema } from "./tema-forzado";
import { conservarVistaEnLaCabecera } from "./ui/enlaces-cabecera";
import { initMenuMas } from "./ui/menu";
import { crearChip } from "./ui/cuenta-chip";
import { anchoringAvailable, hayModoOficial, modeNameKey, network } from "./stellar/config";
import { grifoApagado } from "./stellar/grifo";
import { ingresoPropioEn } from "./ingreso/tecla";
import { portadaSinTerminos } from "./ingreso/portada";
import { destrabarCtas, iniciarDestelloPie, iniciarHoverVivo } from "./estilos-atencion";
import { iniciarTemblorHero } from "./estilos-atencion-temblor";
import { rotateWords } from "./ui/rotar";
import { recordarOrigen } from "./contar";
import { enlaceDeFeedback } from "./feedback";
import { adelantarHerramienta } from "./portada-adelanta";
import { alAbrir, avisarSiSeRompio, esperarHerramienta } from "./portada-carga";
import { vuelveSola } from "./portada-guardada";
import { hayQuePedir, huellaALaVista, redDeLaHuella } from "./entrar-con-la-huella/bandera";
import { conLaPaginaQuieta } from "./entrar-con-la-huella/quieta";

alAbrir.temblor = iniciarTemblorHero;
const abrir = () => import("./main");
const propio = import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto";
/** Quien ya entró: su cuenta vuelve con la herramienta, que baja por detrás. Si no llega, la portada queda como sin cuenta. */
let sinLaHerramienta = false;
/** La herramienta en camino, desde que se pide. */
let herramienta: Promise<unknown> | undefined;
/** Lo más que se esperan los textos de un idioma, como la lista para elegirlo. */
const TOPE_DE_LOS_TEXTOS_MS = 8_000;
const guardada = () => vuelveSola(network.name);

/** Hasta abrir la herramienta, la cabecera usa el mismo botón que las páginas de lectura. Con una sesión guardada dice lo mismo que va a decir ella al llegar. */
function cabecera(): void {
  const box = document.getElementById("wallet-box");
  if (!box || (!anchoringAvailable && !hayModoOficial)) return;
  const tx = (k: string): string => deEncima(k, box) ?? texto(k);
  box.replaceChildren();
  if (hayModoOficial) {
    const oficial = network.name === "mainnet";
    const sinGrifo = !oficial && grifoApagado;
    const modo = document.createElement("button");
    modo.type = "button";
    modo.className = oficial ? "netbadge main" : sinGrifo ? "netbadge sin-grifo" : "netbadge";
    modo.textContent = tx(modeNameKey(network.name)) + (sinGrifo ? `, ${tx("grifoOffTag")}` : "");
    modo.title = tx(oficial ? "netMainHint" : "netTestHint") + (sinGrifo ? ` ${tx("grifoOffHint")}` : "");
    box.append(modo);
  }
  const vuelve = guardada() && !sinLaHerramienta;
  box.append(crearChip({ estado: vuelve ? "retomando" : "fuera" }, { tx }));
  for (const boton of document.querySelectorAll<HTMLElement>("[data-cta-entrar]:not([data-cta-corto])")) {
    const letra = boton.querySelector<HTMLElement>(".cta-t");
    if (!letra) continue;
    const clave = vuelve ? "gateRetomando" : "ctaHero";
    letra.dataset.i = clave;
    letra.textContent = deEncima(clave, letra) ?? texto(clave);
    if (vuelve) boton.setAttribute("aria-busy", "true");
    else boton.removeAttribute("aria-busy");
  }
  alAbrir.pintada?.();
}
const pintar = (): void => {
  if (alAbrir.escuchando) cabecera();
};

async function portada(): Promise<void> {
  alAbrir.portada = true;
  fijarElTema(new URLSearchParams(location.search).get("theme"));
  if (propio && ingresoPropioEn(network.name)) portadaSinTerminos(document);
  recordarOrigen();
  document.body.dataset.sesion = "no";
  onLangChange(pintar);
  alPintarLaPortada(pintar);
  const pie = (lang: "es" | "en"): void => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('footer a[data-feedback]')) a.href = enlaceDeFeedback(lang, a.dataset.feedback ?? "pie");
  };
  pie(document.documentElement.lang === "en" ? "en" : "es");
  onLangChange(pie);
  await arrancarIdioma(async (l) => {
    // Si el idioma no llega por separado, la herramienta trae el diccionario completo. Si queda colgado, también: se la pide, la cuida el
    // vigía, y vale lo que llegue primero.
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tarda = new Promise<undefined>((listo) => {
      reloj = setTimeout(() => {
        cargar();
        herramienta?.then(() => listo(undefined), () => undefined);
      }, TOPE_DE_LOS_TEXTOS_MS);
    });
    const llega = cargaOpcional(l === "en" ? import("virtual:portada-en") : import("virtual:portada-es")).then((m) => {
      clearTimeout(reloj);
      if (!m) cargar();
      return m?.default;
    });
    return Promise.race([llega, tarda]);
  });
  destrabarCtas();
  // Separar la lectura de geometría de los cambios de texto.
  await new Promise((listo) => setTimeout(listo));
  rotateWords();
  iniciarTemblorHero();
  iniciarDestelloPie();
  iniciarHoverVivo(".portada-juegos a");
  void cargaOpcional(import("./analytics").then((m) => m.countVisits()));
  if (!herramienta) adelantarHerramienta(cargar);
}

// Entrar con la huella (#557): la pieza baja con la página quieta y deja todo a mano, y el toque en Entrar la pide ahí mismo. El segundo
// toque, el que da sola la herramienta al llegar, no es de la persona y con él el navegador no la deja pedir. Sin ninguna llave anotada en este
// navegador no hay nada que pedir, y no baja nada.
if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
  if (huellaALaVista() && hayQuePedir(redDeLaHuella() ?? "")) {
    let pieza: typeof import("./entrar-con-la-huella/pedir") | null = null;
    const bajar = () => cargaOpcional(import("./entrar-con-la-huella/pedir")).then((m) => (pieza = m ?? null));
    alAbrir.alTocarEntrar = () => {
      if (guardada()) return;
      const toque = performance.now();
      if (pieza) pieza.pedirEnLaPortada(toque);
      else void bajar().then((m) => m?.pedirEnLaPortada(toque));
    };
    conLaPaginaQuieta(() => void (guardada() ? undefined : bajar().then((m) => m?.vigilar(() => !guardada()))));
  }
}

// Todo lo que atiende el primer toque queda conectado en el mismo turno, incluso con un idioma lento.
iniciarSelector(elegirIdioma);
initMenuMas();
conservarVistaEnLaCabecera();
const cargar = esperarHerramienta({
  abrir: () => {
    const armada = (herramienta = abrir());
    alAbrir.juego?.(armada);
    return armada;
  },
  guardada,
  prepararIngreso: () => {
    // La cuenta no se pide suelta: ya viene con la herramienta, y un import() propio la parte en dos trozos que se necesitan entre sí.
    void cargaOpcional(import("./ingreso/escena/ventana"));
  },
  // Un turno después: `cargar` ya existe para cuando el idioma lo necesite.
  verPortada: () => {
    if (!alAbrir.portada) queueMicrotask(() => alAbrir.portada || void portada().catch((error: unknown) => {
      avisarSiSeRompio(error);
      cargar();
    }));
  },
  alFallar: () => {
    sinLaHerramienta = true;
    if (alAbrir.portada) pintar();
  },
});
