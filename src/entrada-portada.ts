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
import { hayCuentaGuardada } from "./stellar/cuenta-guardada";
import { ingresoPropioEn } from "./ingreso/tecla";
import { sesionPropia } from "./ingreso/sesion-propia";
import { portadaSinTerminos } from "./ingreso/portada";
import { destrabarCtas, iniciarDestelloPie, iniciarHoverVivo } from "./estilos-atencion";
import { iniciarTemblorHero } from "./estilos-atencion-temblor";
import { rotateWords } from "./ui/rotar";
import { recordarOrigen } from "./contar";
import { enlaceDeFeedback } from "./feedback";
import { alAbrir, esperarHerramienta } from "./portada-carga";

alAbrir.temblor = iniciarTemblorHero;
const abrir = () => import("./main");
const propio = import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto";
const guardada = () => hayCuentaGuardada(network.name) || (propio && !!sesionPropia(network.name, Date.now(), undefined, false));

/** Hasta abrir la herramienta, la cabecera sin sesión usa el mismo botón que las páginas de lectura. */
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
  box.append(crearChip({ estado: "fuera" }, { tx }));
}

async function portada(): Promise<void> {
  fijarElTema(new URLSearchParams(location.search).get("theme"));
  if (propio && ingresoPropioEn(network.name)) portadaSinTerminos(document);
  recordarOrigen();
  document.body.dataset.sesion = "no";
  const pintar = (): void => { if (alAbrir.escuchando) cabecera(); };
  onLangChange(pintar);
  alPintarLaPortada(pintar);
  const pie = (lang: "es" | "en"): void => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('footer a[data-feedback]')) a.href = enlaceDeFeedback(lang, a.dataset.feedback ?? "pie");
  };
  pie(document.documentElement.lang === "en" ? "en" : "es");
  onLangChange(pie);
  await arrancarIdioma(async (l) => {
    try {
      return (l === "en" ? await import("virtual:portada-en") : await import("virtual:portada-es")).default;
    } catch {
      // Si el idioma no llega por separado, la herramienta trae el diccionario completo.
      cargar();
      return undefined;
    }
  });
  destrabarCtas();
  // Separar la lectura de geometría de los cambios de texto.
  await new Promise((listo) => setTimeout(listo));
  rotateWords();
  iniciarTemblorHero();
  iniciarDestelloPie();
  iniciarHoverVivo(".portada-juegos a");
  void cargaOpcional(import("./analytics").then((m) => m.countVisits()));
}

// Todo lo que atiende el primer toque queda conectado en el mismo turno, incluso con un idioma lento.
iniciarSelector(elegirIdioma);
initMenuMas();
conservarVistaEnLaCabecera();
const cargar = esperarHerramienta(() => {
  const armada = abrir();
  alAbrir.juego?.(armada);
  return armada;
}, guardada, () => {
  // La ventana y la cuenta primero, en paralelo. Entrar espera al borrador y la retoma, como siempre.
  void cargaOpcional(import("./ingreso/escena/ventana"));
  void cargaOpcional(import("./ui/wallet-ui"));
});
if (document.body.dataset.vista === "portada") void portada().catch(cargar);
