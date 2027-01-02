import "./styles.css";
import { cargaOpcional } from "./version-nueva";
import { iniciarSelector, initialLang, onLangChange, setLang, texto, textosDeLaPagina } from "./idioma";
import { cargaLaPlata, ponerLaPlata } from "./plata-en-la-pagina";
import { contractUrl, network } from "./stellar/config";
import { enlazarContrato } from "./enlace-contrato";
import { leerMarcaPollar } from "./stellar/pollar-config";
import { claveDeLaCta, pintarLaCtaDeLaPagina } from "./cta-de-la-pagina";
import { loadBilletera, loadSessionKind } from "./stellar/session-store";
import { crearChip } from "./ui/cuenta-chip";
import { MARCA_INGRESAR, viaDeLaSesionGuardada } from "./ui/cuenta-estado";
import { iniciarFeedback } from "./feedback";
import { initMenuMas } from "./ui/menu";
import { banderasDeAlta } from "./stellar/alta-config";
import { cargaElCobro } from "./cobro-en-la-pagina";
import { fijarElTema } from "./tema-forzado";
import { esconderLaEntradaDeEquipos } from "./equipos/entrada-en-pagina";
import { hayIngresoPropioGuardado, ingresoPropioEnLaPagina, laAbrioLaHuella } from "./ui/ingreso-guardado";
import { irAPagina } from "./se-va";
import { CLAVE_DEL_NO, CLAVE_DEL_PILOTO_DE_LA_HUELLA, hayLlaveAnotada } from "./entrar-con-la-huella/bandera";
import { TOPE_DE_BAJARLA_MS, aTiempo, latir } from "./entrar-con-la-huella/quieta";

/**
 * Las páginas de lectura: precios, juegos, historia y seguridad.
 *
 * Viven aparte de la herramienta a propósito. Quien entra a sortear no tiene
 * que pasar por una página de presentación antes de poder pegar su lista, y
 * quien quiere entender el proyecto no tiene que aprender a usarlo primero.
 *
 * Todas cargan lo mismo: el idioma, su botón en la cabecera y la cuenta. No hay
 * nada de red acá. Los textos vienen en el HTML de cada página, solo los que
 * esa página usa (ver `idioma.ts`): el diccionario entero es de la herramienta.
 */
textosDeLaPagina();
// `?theme=light|dark` fuerza el tema, igual que en la página principal: sirve
// para las capturas y para mirar las dos versiones sin tocar el sistema. Se
// lee acá y no de `state`, que es de la herramienta y arrastra a los juegos.
const tema = new URLSearchParams(location.search).get("theme");

// Fijar el tema y las capturas vive en `tema-forzado.ts`, que también usa la portada.
export { fijarElTema };
fijarElTema(tema);

/** La vía de la sesión guardada en esta red, o null sin ella: sin cargar ninguna billetera. */
function viaGuardada(): ReturnType<typeof viaDeLaSesionGuardada> {
  // Con el ingreso propio (#557), su sesión guardada también es estar adentro: entró con su cuenta de Google.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && hayIngresoPropioGuardado(network.name)) return "google";
  let marcaPollar: string | null = null;
  try {
    marcaPollar = leerMarcaPollar(localStorage, network.name);
  } catch {
    /* sin almacenamiento no hay marca */
  }
  // Con el ingreso propio, la sesión de Google del proveedor que quedó en el navegador no es estar adentro: la herramienta no entra con ella.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEnLaPagina(network.name) && viaDeLaSesionGuardada(loadSessionKind(network.name), marcaPollar) === "google") return null;
  return viaDeLaSesionGuardada(loadSessionKind(network.name), marcaPollar);
}

/**
 * La cuenta, siempre a la vista también acá (26 de octubre de 2026): "Entrar" si no hay cuenta (un enlace a la
 * herramienta, que al abrirse pide entrar) y, si hay una sesión guardada en esta red, "Mi cuenta · Google" (o la vía
 * que sea), que lleva a sus sorteos. Sin cargar ninguna billetera: solo se lee qué tipo de sesión había, así que no hay
 * nombre ni foto (el perfil vive solo en memoria, en la herramienta) y, con una marca vieja, puede decir "Mi cuenta"
 * hasta que se abra la herramienta, que la limpia.
 */
function montarLaCuenta(): void {
  const cabecera = document.querySelector("header .bar");
  if (!cabecera) return;
  cabecera.querySelector(".pg-auth")?.remove();
  // "es / en" y la cuenta, juntos a la derecha, como en la herramienta: sueltos, con la cabecera de dos filas (de 761 a
  // 1100 px) "es / en" quedaba flotando en el medio, entre el logo y el chip.
  let lado = cabecera.querySelector<HTMLElement>(".pg-lado");
  if (!lado) {
    lado = document.createElement("div");
    lado.className = "pg-lado";
    const idiomas = cabecera.querySelector(".langs");
    if (idiomas) {
      idiomas.before(lado);
      lado.appendChild(idiomas);
    } else cabecera.appendChild(lado);
  }
  // La página para anotar a un equipo ya tiene su Entrar con Google, que deja a la persona en su equipo. Este la llevaba a la herramienta de
  // sortear, y Mi cuenta a sus sorteos. No se crea, en vez de esconderlo: la cabecera de la cara nueva lo muestra con una regla más fuerte.
  if (document.querySelector(".eqp")) return;
  const via = viaGuardada();
  // Con la huella (#557) dice Mi cuenta y nada más, sin nombrar a Google: ahí nadie lo tocó.
  const sinVia = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && laAbrioLaHuella(network.name);
  const chip = via
    ? crearChip({ estado: "dentro", via, nombre: "", inicial: "", foto: "", direccion: "", marca: sinVia ? texto("navCuenta") : loadBilletera(network.name)[0] }, { tx: texto, enlace: "/#mis-sorteos", titulo: texto("navCuenta") })
    : crearChip({ estado: "fuera" }, { tx: texto, enlace: "/#sortear" });
  chip.classList.add("pg-auth");
  // "Entrar": la herramienta se abre en otra página y, sin un toque ahí, el navegador bloquearía la ventana de Google; la marca
  // hace que la herramienta deje a la vista un solo botón para entrar, con el foco.
  if (!via) {
    chip.addEventListener("click", () => {
      try {
        sessionStorage.setItem(MARCA_INGRESAR, "1");
      } catch {
        /* sin almacenamiento, la herramienta tiene su propio "Entrar" */
      }
    });
    if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") chip.addEventListener("click", alEntrarConLaHuella);
  }
  lado.appendChild(chip);
}

/**
 * Con la huella a la vista (#557), se pide en este mismo toque, y después se abre la herramienta (`entrar-con-la-huella/desde-una-pagina.ts`).
 * Solo con una llave anotada en este navegador: a quien no tiene ninguna no se la hace esperar. Tampoco si en esta pestaña ya se dijo que no, o
 * donde la herramienta no entraría así. Ahí, el enlace de siempre.
 */
function alEntrarConLaHuella(e: MouseEvent): void {
  const a = e.currentTarget as HTMLAnchorElement;
  if (!(import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") || e.ctrlKey || e.metaKey || e.shiftKey) return;
  // En piloto, solo el navegador que tiene su marca. Si vale todavía lo mira la pieza.
  if (import.meta.env.VITE_HUELLA_ENTRA === "piloto" && !localStorage.getItem(CLAVE_DEL_PILOTO_DE_LA_HUELLA)) return;
  if (!hayLlaveAnotada(network.name) || !ingresoPropioEnLaPagina(network.name) || sessionStorage.getItem(CLAVE_DEL_NO)) return;
  e.preventDefault();
  if (a.ariaBusy) return;
  a.ariaBusy = "true";
  const soltar = latir(a);
  const toque = performance.now();
  const sigue = (): void => {
    a.ariaBusy = null;
    soltar();
    irAPagina(a.href);
  };
  // Con internet lento no se espera a la pieza: se abre la herramienta, y la que llega tarde no pide nada.
  void aTiempo(cargaOpcional(import("./entrar-con-la-huella/desde-una-pagina")), TOPE_DE_BAJARLA_MS.conLlave)
    .then((m) => m?.entrarDesdeUnaPagina(toque))
    .then(sigue, sigue);
}
initMenuMas();
// Con el registro de equipos apagado, Sorteo para eventos no ofrece su botón.
esconderLaEntradaDeEquipos(document);
iniciarFeedback();
// Lo que cuesta retirar, mandar un premio, una campaña de empresa y la inscripción en tu evento va en precios y en términos, dentro de
// un molde que solo se abre con lo suyo configurado. Se baja con import() y solo en las páginas que traen esos bloques: la del celular
// de quien se anota, que también importa este archivo, no carga nada de eso. Sin el archivo (falla la carga) la página queda como estaba.
if (cargaLaPlata(document)) ponerLaPlata(document, cargaOpcional(import("./plata-de-la-pagina")));
setLang(initialLang());
// El botón de entrar del final dice lo mismo que el de la portada (`cta-de-la-pagina.ts`).
pintarLaCtaDeLaPagina(document, claveDeLaCta(viaGuardada() !== null), texto);
// El enlace al contrato sigue el modo de la pestaña (`?red=` o lo guardado): en Prueba es el de siempre, el que trae el
// HTML. Nunca se fija a mano al de la red principal: los sorteos de Prueba siguen comprobándose ahí hasta que esa red se
// borre.
enlazarContrato(document, network.contractId ? contractUrl() : null);
// Las animaciones de atención (estilos-atencion.ts): el destello periódico del
// pie y el hover vivo en las capturas de la página de juegos. Ninguna decide
// nada del sorteo, y las dos corren desde que se arreglaron (issue 70): su
// interruptor está en ATENCION_PRENDIDA. Son adorno y solo con mouse: bajan
// después de la página, y un celular ni las pide.
if (typeof matchMedia !== "function" || matchMedia("(hover: hover)").matches) {
  void cargaOpcional(
    import("./estilos-atencion").then((m) => {
      m.iniciarDestelloPie();
      m.iniciarHoverVivo(".juego");
    }),
  );
}
montarLaCuenta();
onLangChange(montarLaCuenta);
// La compra de sorteos oficiales (precios y términos): entra solo con VITE_ALTA_PAGO en el build y la venta a la vista
// (en piloto, solo en una pestaña con su marca, `stellar/venta-piloto.ts`), y la lista de precios la da el servidor, la
// misma del panel de la compra (`paginas-cobro.ts`). Sin la compra no se baja nada.
const banderasDeLaVenta = banderasDeAlta(undefined, "mainnet");
const conCompra = banderasDeLaVenta.pago;
// Con la compra con QR a la vista, la lista dice también lo que se suma pagando con QR.
if (cargaElCobro(document, conCompra)) void cargaOpcional(import("./paginas-cobro").then((m) => m.montarCobro({ pago: conCompra, qr: banderasDeLaVenta.qr })));
// El contador va aparte y después: no frena la página y queda en su propio
// archivo, chico, en vez de darle su nombre al código común. Si no baja (un
// bloqueador, el wifi), no pasa nada y no despierta el aviso de versión nueva.
void cargaOpcional(import("./analytics").then((m) => m.countVisits()));
// Las tablas que se apilan en el celular llevan el rótulo de su columna en cada celda.
const rotular = (): void => {
  document.querySelectorAll<HTMLElement>("[data-label-i]").forEach((el) => {
    const src = document.querySelector<HTMLElement>(`th[data-i="${el.dataset.labelI}"]`);
    if (src) el.dataset.label = src.textContent ?? "";
  });
};
rotular();
onLangChange(rotular);
iniciarSelector();
