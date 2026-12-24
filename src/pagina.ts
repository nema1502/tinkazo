import "./styles.css";
import { cargaOpcional } from "./version-nueva";
import { iniciarSelector, initialLang, onLangChange, setLang, texto, textosDeLaPagina } from "./idioma";
import { pintarElCostoDelRetiro } from "./costo-del-retiro";
import { pintarLaComision } from "./comision-texto";
import { cargaElEvento } from "./evento-en-la-pagina";
import { contractUrl, network } from "./stellar/config";
import { enlazarContrato } from "./enlace-contrato";
import { hasPollarKey, leerMarcaPollar } from "./stellar/pollar-config";
import { enNavegadorDeApp } from "./navegador";
import { claveDeLaCta, pintarLaCtaDeLaPagina } from "./cta-de-la-pagina";
import { loadSessionKind } from "./stellar/session-store";
import { crearChip } from "./ui/cuenta-chip";
import { MARCA_INGRESAR, viaDeLaSesionGuardada } from "./ui/cuenta-estado";
import { iniciarFeedback } from "./feedback";
import { initMenuMas } from "./ui/menu";
import { banderasDeAlta } from "./stellar/alta-config";
import { cargaElCobro } from "./cobro-en-la-pagina";
import { fijarElTema } from "./tema-forzado";
import { esconderLaEntradaDeEquipos } from "./equipos/entrada-en-pagina";
import { claveSinPrometerGoogle, hayIngresoPropioGuardado, ingresoPropioEnLaPagina } from "./ui/ingreso-guardado";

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
  const via = viaGuardada();
  const chip = via
    ? crearChip({ estado: "dentro", via, nombre: "", inicial: "", foto: "", direccion: "" }, { tx: texto, enlace: "/#mis-sorteos", titulo: texto("navCuenta") })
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
  }
  lado.appendChild(chip);
}
initMenuMas();
// Con el registro de equipos apagado, Sorteo para eventos no ofrece su botón.
esconderLaEntradaDeEquipos(document);
iniciarFeedback();
// El costo de retirar va en precios y en términos, dentro de un molde que solo se abre con el costo configurado (hoy no
// lo está, y la página queda como estaba). Se pone después de cada `setLang`, que escribe el texto con su marcador.
onLangChange(() => pintarElCostoDelRetiro(document));
// Lo que cobra Tinkazo a una campaña de empresa, igual: dentro de un molde que solo se abre con la comisión configurada (src/comision-texto.ts).
onLangChange(() => pintarLaComision(document));
// La inscripción en tu evento, igual y después de la comisión: solo con el cobro del evento prendido (src/evento-texto.ts). Se baja
// con import() y solo en las páginas que traen su bloque (precios y términos): la del celular de quien se anota, que también
// importa este archivo, no carga nada del cobro del evento. Sin el archivo (falla la carga) la página queda como estaba.
if (cargaElEvento(document)) {
  const evento = cargaOpcional(import("./evento-texto"));
  onLangChange(() => void evento.then((m) => m?.pintarElEvento(document)));
}
setLang(initialLang());
// El botón de entrar del final dice lo mismo que el de la portada (`cta-de-la-pagina.ts`).
pintarLaCtaDeLaPagina(
  document,
  claveDeLaCta({ conSesion: viaGuardada() !== null, conGoogle: hasPollarKey(network.name) && !enNavegadorDeApp(navigator.userAgent) }),
  texto,
);
// Con el ingreso propio (#557), el botón abre la ventana de entrar de Tinkazo, como el de la portada: no promete Google ni lleva la G.
if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) pintarLaCtaDeLaPagina(document, claveSinPrometerGoogle(network.name, claveDeLaCta({ conSesion: viaGuardada() !== null, conGoogle: hasPollarKey(network.name) && !enNavegadorDeApp(navigator.userAgent) })), texto);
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
