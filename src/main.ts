import { alAbrir } from "./portada-carga";
import { TEXTOS_DE_LA_PORTADA } from "./sitio/textos";
import { cargaOpcional, installVersionNotice } from "./version-nueva";
import { traerLoDelEnlace } from "./cura-de-la-carga";
import { adelantarLaCarga, cargarEstilosDeLaHerramienta, entraDirecto } from "./herramienta-carga";
import { $ } from "./dom";
import { getLang, onLangChange, t, T } from "./i18n";
import { arrancarIdioma } from "./idiomas/portada";
import { SAMPLE, app, cantidadDeLaDemo, currentPace, motorNuevo, nombresDeEjemplo, paraCompartir, params, setPace, setParaCompartir, type Game, type Pace } from "./state";
import { soundLabel, toggleSound, unlockAudioOnGesture } from "./sound";
import { bindParticipants, faltaDecirQuienesYaGanaron, guardarBorrador, loadSample, parseNames, recuperarLaPisada, renderNames, reponerBorrador, setList } from "./ui/participants";
import { pintarRitmos } from "./ui/duracion";
import { algoDeLaListaSinResolver, GAME_BUTTONS, cambiarJuego, copyRules, copyRulesPre, elegirJuego, elegirJuegoSinMas, firmaSola, freeze, premiosElegidos, queHariaElSello, refreshFreezeLabel, refrescarRecomendacion, secondsToRound, setGame, soltarElElegido } from "./ui/freeze";
import { avisarCambioConQr } from "./ui/espectadores-de-la-sala";
import { faltaResponderLasComas } from "./ui/pregunta-comas";
import { initSiguiente, pasoActual } from "./ui/siguiente";
import { laBarraDespues } from "./ui/barra-despues";
import { crearBotonesDelKit } from "./ui/botones-kit";
import { demoQueAbre } from "./games/permite3d";
import { JUEGOS } from "./games/pixi/kit/catalogo";
import { initPlegables } from "./ui/plegable";
import { iniciarCupo } from "./ui/cupo-patrocinio";
import { iniciarCupon } from "./ui/cupon-enlace-entorno";
import { alApretarSellar, iniciarRed } from "./ui/red";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./ui/logo-a-tiempo";
import { hayToqueQueEspera } from "./ui/toque-que-espera";
import { iniciarElMomento, tuListaSigue } from "./ui/momento-en-la-pagina";
import { montarPremios } from "./ui/premios";
import { montarAvisoDePlata } from "./ui/premio-plata";
import { elegirComoSalen } from "./ui/como-salen";
import { montarGanadores, ponerGanadores } from "./ui/ganadores";
import { abrirConElModoPedido, montarTurnos } from "./ui/turnos";
import { MAX_WINNERS } from "./protocol/select";
import { network } from "./stellar/config";
import { enElMomento, ingresoPropioEn } from "./ingreso/tecla";
import { portadaSinTerminos } from "./ingreso/portada";
import { limpiarPasoDelCupon } from "./stellar/cupon-paso-guardado";
import { adelantarCorto, alTocarGanadores, contarCompartido, copySummary, devolverALaLista, draw, elegirOtroJuegoParaVer, empezarConOtraLista, guardarAntesDeIrse, mostrarGrande, newDraw, recuperarLista, replayAnimation, reverify, sePuedeVerConOtro, shareProof, siguientePremio } from "./ui/draw";
import { contarPractica, recordarOrigen } from "./contar";
import { skipGame } from "./games/overlay";
import { precargarConLista, usePixi } from "./games/engine";
import { hasWebGL } from "./games/webgl";
import { tomarLoQuePedia } from "./ui/entrar-de-nuevo";
import { MARCA_INGRESAR, billeteraEnOtraRed, cerrarSesion, currentSession, entrar, estadoDeLaCuenta, initWalletUI, openPicker, pedirEntrar, recargarEnSuLugar } from "./ui/wallet-ui";
import { iniciarTerminosAlSellar } from "./ui/terminos-al-sellar";
import { conectarVitrina, iniciarFicha } from "./ui/ficha";
import { losAbreLaCuenta, verUnJuego } from "./ui/ver-un-juego";
import { initLumaAyuda } from "./ui/luma-ayuda";
import { initEnsayo, salirDelEnsayo } from "./ui/ensayo";
import { initStand, salirDelStand } from "./ui/stand";
import { haySalaGuardada, initStandSala } from "./ui/stand-sala";
import { initOrganizadorInteractivo } from "./sala/organizador";
import { equiposActivo } from "./equipos/bandera";
import { abreLaHerramienta } from "./modos/bandera";
import { reponerEtiquetas } from "./equipos/etiquetas";
import { arrancarEquipos } from "./ui/equipos-arranque";
import { abrirAlParticipante, correrLaPagina } from "./ui/participante-arranque";
import { fijarElTema } from "./tema-forzado";
import { precargarLlave } from "./llave/carga";
import { precargarEsperaViva } from "./ui/espera-viva/index";
import { cerrarSalidaDelStand, enEnsayo, enPractica, enStand } from "./ensayo-modo";
import { musicOn, toggleMusic } from "./music";
import { rotateWords } from "./ui/rotar";
import { iniciarFeedback, origenDelResultado } from "./feedback";
import { destrabarCtas, iniciarDestelloPie, iniciarHoverVivo } from "./estilos-atencion";
import { iniciarControlesDelEstadio } from "./ui/estadio-controles";
import { logoParaSellar } from "./logo-guardado";
import { iniciarLaMarcaSiHay } from "./marca-de-empresa/traer";
import { iniciarLogoEnElEstadio } from "./ui/logo-sorteo";
import { setVibracion, vibracionDisponible, vibracionOn, vibrar } from "./vibrar";
import { campanasActivo } from "./campana/bandera";
import { aplicarFichaMomentos } from "./ui/momentos/bandera";
import { ponerPaginaDeLaMesa } from "./ui/momentos/en-la-mesa";
import { llevarATodoListo, momentoDelHash, montarMomentos, refrescarMomentos } from "./ui/momentos/momentos";
import { adelantarElMundo, alAbrirse, aplicarMundo, conLoDeAlSellar, conLoDeLaChica, cuandoVaElMundo, mundoListo, pedirElMundo, quedaLaMesa, SIN_EL_MUNDO } from "./ui/mundo/bandera";
import { cuandoVanLasVentanas } from "./ui/ventanas/enganche";
import { cuidarElPersonaje, DE_LA_LISTA } from "./vestidor/puesto";
import { laTeclaSePrepara } from "./ui/tecla-del-ejemplo";
import { ofrecerEnElShow } from "./ui/video/en-el-show";
import { ESCENA_LISTA, ESPERA_DE_LA_GENTE_MS, aLoSumo, esperarALaGente, esperarElShow, pantallaDelShow, precargarElShow } from "./ui/show/enganche";
import { iniciarMovimiento } from "./ui/movimiento";
import { avisarQueNoCargo } from "./ui/aviso-no-cargo";
import { empezoMientrasBajaba, ocupadoMientras } from "./ui/empezo-mientras-bajaba";
import { enPlenoSorteo as hayShow } from "./ui/show/en-pleno-sorteo";
import { textosDeListaPegada } from "./ui/lista-pegada-textos";
import { conSalida } from "./carga-con-salida";
import { esperarAlAviso } from "./ui/aviso-anterior-a-la-vista";
import { hayNocheGuardada } from "./juntos/carga";
import { aSuPagina } from "./juntos/mundo/camino";
import { irSolo } from "./sin-vueltas";
import { DEJO_DE_MIRAR } from "./solo-mirar";
/** La marca que deja "Entrar y sortear" al final de la demo, sin cuenta: la herramienta abre con la ventana de ingreso. */
const INGRESAR = MARCA_INGRESAR;
// La portada ya puso su tema, su idioma y su conteo, y no se repiten. No alcanza con mirar qué está a la vista: si la dirección cambió
// sin un toque, la portada pasó a Cargando antes de que esto llegue.
const desdePortada = alAbrir.portada === true;
if (import.meta.env.VITE_SITIO_NUEVO === "1") {
  for (const idioma of ["es", "en"] as const) Object.assign(T[idioma], TEXTOS_DE_LA_PORTADA[idioma]);
}

// `?theme=light|dark` fuerza el tema (capturas), también en la captura de la portada (`tema-forzado.ts`).
const themeParam = params.get("theme");
if (!desdePortada) fijarElTema(themeParam);

// `?lavado=1`: solo para auditar. El estadio se ve como en un proyector pobre, con luz en la sala (menos contraste, negros grises y más brillo).
// Lo mide `scripts/audit-lavado.mjs`; ninguna persona lo ve si no lo pide en la dirección.
if (params.get("lavado") === "1") document.documentElement.dataset.lavado = "1";

// La herramienta por momentos (#626): con `?ficha=momentos`, recordado en la pestaña, o con `VITE_FICHA_MOMENTOS=1`
// al construir, la página lleva `data-ficha="momentos"`. Apagada por defecto: sin el parámetro no toca nada.
// El movimiento de la herramienta (#626): las escuchas del toque y del corte, solo con la bandera, así sin ella la página no
// suma ninguna escucha. Con `?instant=1` o `?movimiento=0`, nada se mueve.
// La pantalla del mundo (#773): con `?mundo=1` o `VITE_MUNDO=1`. Se arma encima de la mesa por momentos, así que la prende también.
const conMundo = aplicarMundo();
if (aplicarFichaMomentos() || conMundo) iniciarMovimiento();
// Quien juega desde su celular ve solo lo suyo, desde el primer momento.
const juegaDesdeSuCelular = conMundo && location.hash.startsWith("#participante=");
if (juegaDesdeSuCelular) correrLaPagina();
// Baja aparte, solo con su bandera y al abrirse la herramienta: se arma más abajo, con la mesa lista.
const elMundo = conMundo ? pedirElMundo(() => conLoDeLaChica(conLoDeAlSellar(import("./ui/mundo/mundo"), () => import("./ui/mundo/al-sellar")), () => import("./ui/mundo/despues-chica.css")), entraDirecto(location.search, location.hash)) : null;
// El botón del sonido va adonde está la persona (#852). Viene con el mundo: no hay herramienta con música y sin dónde apagarla.
if (elMundo) void elMundo.then((m) => m.sonidoAMano()).catch(() => undefined);
// Desde el toque de Sellar hasta la lista siguiente, lo que está a la vista no cambia de cara ni aparece nada nuevo (docs/ux.md, principio 9).
const enPlenoSorteo = (): boolean => app.frozen !== null || seTocoSellar() || hayToqueQueEspera() || ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && enElMomento());
// Las ventanas con la cara nueva (#773): con el mundo, o con la portada nueva (`src/sitio/paginas/portada.ts`). En la portada también se
// abre Entrar, así que bajan apenas la página queda en calma. Si no llegan, son las de siempre.
if (conMundo || document.querySelector(".s-portada")) {
  // Quien eligió su personaje lo ve en todos lados (#849).
  cuidarElPersonaje(currentSession, enPlenoSorteo);
  // Cambiar mi personaje baja recién con Tu cuenta abierta. Si no llega, Tu cuenta es la de siempre.
  const tuCuenta = (card: Element): void => void import("./vestidor/entrada").then((m) => m.ponerLaEntrada(card, currentSession)).catch(() => undefined);
  cuandoVanLasVentanas(() => import("./ui/ventanas/vestir").then((m) => m.vestirVentanas({ cuenta: currentSession, enElMomento: enPlenoSorteo, tuCuenta })), alAbrir.entrando === true || entraDirecto(location.search, location.hash));
  // Los personajes de quienes se anotaron a una campaña, si la pestaña se recargó con su lista puesta.
  try {
    if (sessionStorage.getItem(DE_LA_LISTA)) void import("./vestidor/en-la-pantalla").then((m) => m.reponerlos(parseNames)).catch(() => undefined);
  } catch {
    /* sin almacenamiento no hay nada que reponer */
  }
}

// De qué enlace se llegó (`?o=aula`, `?o=video`…), para el contador del embudo (src/contar.ts).
if (!desdePortada) recordarOrigen();

// Textos que no viven en atributos data-i.
onLangChange(() => {
  $<HTMLTextAreaElement>("ta").placeholder = t("placeholder");
  $("src-label").textContent = t("src");
  const dl = $<HTMLAnchorElement>("drand-link");
  if (dl.href) dl.textContent = t("drandLink");
  if (app.frozen) $("frozen-ts").textContent = t("frozenAt") + " " + app.frozen.at;
  soundLabel();
});

// Controles
$("btn-sample").addEventListener("click", loadSample);
// Sin cuenta, el botón de sellar queda con aria-disabled (lo pone `applyGate`) y
// el clic abre la ventana para elegir una, que es lo que falta. Antes no hacía
// nada, y parecía un botón roto (revisión visual, 21 de octubre de 2026).
$("btn-freeze").addEventListener("click", () => {
  // Antes que la ventana para entrar: cuánta gente hay depende de esta respuesta (src/ui/pregunta-comas.ts).
  if (faltaResponderLasComas()) return;
  // Quien ya ganó y volvió a la lista se dice antes del sello: si la línea no se veía todavía, este toque la muestra (issue 624).
  if (faltaDecirQuienesYaGanaron()) return;
  if ($("btn-freeze").getAttribute("aria-disabled") === "true") {
    // La ventana dice para qué: sellar esta lista, que la espera acá. Al entrar, el foco vuelve a "Sellar la lista".
    void openPicker({ motivo: t("loginParaSellar"), volverA: $("btn-freeze") });
    return;
  }
  // Si la red no deja sellar, la acción del caso reemplaza a "Sellar la lista" y este clic es de ella.
  if (alApretarSellar()) return;
  void freeze();
});
// El ritmo del show. Se guarda, porque quien organiza suele querer siempre el
// mismo, y no cambia el resultado: el ganador ya estaba decidido.
const paceSel = $<HTMLSelectElement>("pace");
paceSel.value = currentPace();
// Las opciones llevan la duración, "Normal, 41 s" (`ui/duracion.ts`). Al sellar y al elegir otro juego las rehace `pintarJuego` (`ui/freeze.ts`).
onLangChange(pintarRitmos);
paceSel.addEventListener("change", () => {
  setPace(paceSel.value as Pace);
  // Con el QR de espectadores ya visto, el cambio se anota y se publica (`ui/espectadores-de-la-sala.ts`); la espera,
  // si está abierta, rehace su QR con la duración nueva.
  if (!app.drawn) avisarCambioConQr(app.frozen, app.game, currentPace());
  document.dispatchEvent(new CustomEvent("tinkazo:ritmo"));
  // La línea del selector muestra la duración: se rehace con el ritmo nuevo.
  refrescarRecomendacion();
});


$("btn-hist-csv").addEventListener("click", () => {
  void import("./ui/history").then(async (h) => {
    const { currentSession } = await import("./ui/wallet-ui");
    const a = currentSession()?.address;
    if (a) h.downloadCsv(a);
  });
});
$("btn-hist-clear").addEventListener("click", () => {
  void import("./ui/history").then(async (h) => {
    const { currentSession } = await import("./ui/wallet-ui");
    const a = currentSession()?.address;
    if (!a) return;
    const deja = await h.queDejaDeAbrir(a);
    if (!confirm(`${deja} ${t("histConfirm")}`.trim())) return;
    h.forget(a);
    h.renderHistory(a);
  });
});

// Los juegos del kit tienen su botón desde el catálogo (los apagados, ocultos).
crearBotonesDelKit();
for (const [id, game] of GAME_BUTTONS) $(id).addEventListener("click", () => elegirJuego(game));
$("btn-cambiar").addEventListener("click", cambiarJuego);
initPlegables();
$("btn-draw").addEventListener("click", () => void draw());
// La espera en grande lanza el sorteo unos segundos antes de que nazca el número, para leer la tarjeta mientras tanto (freeze.ts).
document.addEventListener("tinkazo:adelantar", () => void draw({ adelantado: true }));
// La lista a la vista de la sala, antes de sellar: el blindaje contra inflarla.
$("btn-ver-en-vivo").addEventListener("click", () => void import("./ui/pantalla").then((m) => m.abrirQrDelEspectador()));
$("btn-sala").addEventListener("click", () => void import("./ui/sala").then((m) => m.mostrarLista()));
// Que lo vean en su celular (`juntos/invitar.ts`): el enlace de todo el evento, en grande y para mandar, antes de sortear.
const invitar = $("btn-invitar");
invitar.addEventListener("click", () => void import("./juntos/invitar").then((m) => m.invitarAMirar(invitar)));
const salaSellada = $("btn-sala-sellada");
salaSellada.addEventListener("click", () => void import("./ui/sala").then((m) => m.mostrarLista(salaSellada)));
// Precargada con la página quieta: si se publica una versión nueva con la
// pestaña abierta, o se corta el wifi, el botón igual abre (QA, 16 de octubre).
setTimeout(() => {
  void import("./ui/sala").catch(() => undefined);
  void import("./juntos/invitar").catch(() => undefined);
  // Con la pantalla del mundo, las dos abren esta.
  if (conMundo) void import("./juntos/mundo/pantalla").catch(() => undefined);
}, 4000);
$("btn-reverify").addEventListener("click", () => void reverify());
$("btn-replay").addEventListener("click", replayAnimation);
$("btn-otro-juego").addEventListener("click", elegirOtroJuegoParaVer);
$("btn-again-sin").addEventListener("click", () => siguientePremio());
// Atrás cierra lo que está abierto encima, y un toque de más no abre otra cosa (#854). Quien mira desde su celular no tiene nada de esto, hasta que pasa a la página.
const cuidarLoAbierto = (): void => void cargaOpcional(import("./ui/lo-de-encima").then((m) => m.cuidarLoDeEncima()));
if (/^#(espectador|participante|juntos)=/.test(location.hash)) document.addEventListener(DEJO_DE_MIRAR, cuidarLoAbierto, { once: true });
else cuidarLoAbierto();
// Siguiente premio también con el control de presentación (la flecha derecha y Avance de página), con el resultado quieto.
void import("./ui/teclas-de-presentacion").then((m) => m.escucharTeclasDePresentacion()).catch(() => undefined);
// Lo que pasa también se oye, y lo que el juego y el resultado tapan no se alcanza con el teclado (#593).
void import("./ui/se-oye").then((m) => m.queSeOiga()).catch(() => undefined);
void import("./ui/lo-tapado").then((m) => m.cuidarLoTapado()).catch(() => undefined);
$("btn-again-nueva").addEventListener("click", () => newDraw("otraLista"));
$("btn-recuperar").addEventListener("click", () => {
  // Primero la lista que pisó un archivo, y si no hay, la del sorteo anterior.
  if (!recuperarLaPisada()) recuperarLista();
});
// Después de Cambiar lista, quienes ganaron vuelven a la lista solo con este toque, y otra lista empieza con el otro (issue 624).
$("btn-devolver").addEventListener("click", devolverALaLista);
$("btn-otra-lista").addEventListener("click", empezarConOtraLista);
$("btn-grande").addEventListener("click", mostrarGrande);
// Al apoyar el dedo o el mouse en compartir o en grande, el enlace corto ya sale: para el clic suele estar listo.
$("btn-grande").addEventListener("pointerdown", adelantarCorto);
$("btn-proof").addEventListener("pointerdown", adelantarCorto);
$("winner-cards").addEventListener("click", alTocarGanadores);
$<HTMLButtonElement>("btn-copy").addEventListener("click", (e) => void copySummary(e.currentTarget as HTMLButtonElement));
$<HTMLButtonElement>("btn-rules").addEventListener("click", (e) => void copyRules(e.currentTarget as HTMLButtonElement));
// Las bases se mandan en un toque (docs/ux.md, principio 10), y Copiar queda al lado para Luma.
$<HTMLButtonElement>("btn-rules-mandar").addEventListener("click", (e) => void copyRules(e.currentTarget as HTMLButtonElement, true));
$<HTMLButtonElement>("btn-rules-pre").addEventListener("click", (e) => void copyRulesPre(e.currentTarget as HTMLButtonElement, true));
$<HTMLButtonElement>("btn-rules-pre-copiar").addEventListener("click", (e) => void copyRulesPre(e.currentTarget as HTMLButtonElement));
$("btn-proof").addEventListener("click", shareProof);
// El contador del embudo (src/contar.ts): avisarle al ganador también es compartir.
$("btn-whatsapp").addEventListener("click", () => contarCompartido("whatsapp"));
$("btn-email").addEventListener("click", () => contarCompartido("email"));
// El ensayo llegó al ganador (lo avisa su final, en draw.ts): es lo único que se cuenta de él.
document.addEventListener("tinkazo:ensayo-fin", () => contarPractica("practice"));
$("st-sound").addEventListener("click", toggleSound);
$("btn-sound").addEventListener("click", toggleSound);
/** El modo con música: andina con beat, que sigue la tensión del relator. */
const musicLabel = (): void => {
  $("btn-music").textContent = t(musicOn() ? "musicYes" : "musicNo");
};
$("btn-music").addEventListener("click", () => {
  toggleMusic();
  musicLabel();
});
musicLabel();
onLangChange(musicLabel);
/** El modo para compartir: más contraste y nombres más grandes en el show, por esta pestaña. */
const compartirLabel = (): void => {
  const on = paraCompartir();
  const b = $("btn-compartir");
  b.textContent = t(on ? "compartirOn" : "compartirOff");
  b.title = t("compartirTip");
  b.setAttribute("aria-pressed", String(on));
};
$("btn-compartir").addEventListener("click", () => {
  setParaCompartir(!paraCompartir());
  compartirLabel();
});
compartirLabel();
onLangChange(compartirLabel);
/** La vibración, solo donde el celular la ofrece: prendida por defecto, apagable. */
const vibrarLabel = (): void => {
  const b = $("btn-vibrar");
  b.textContent = t(vibracionOn() ? "vibOn" : "vibOff");
  b.setAttribute("aria-pressed", String(vibracionOn()));
};
if (vibracionDisponible()) {
  $("btn-vibrar").hidden = false;
  $("btn-vibrar").addEventListener("click", () => {
    setVibracion(!vibracionOn());
    vibrarLabel();
    vibrar("golpe");
  });
  vibrarLabel();
  onLangChange(vibrarLabel);
}
$("st-skip").addEventListener("click", skipGame);
// Los botones del estadio se esconden solos: en el proyector no son parte del juego.
iniciarControlesDelEstadio();
// Tu marca, si hay una, con el cuadro de su logo, y la pieza del estadio (no es parte del sorteo).
iniciarLaMarcaSiHay();
iniciarLogoEnElEstadio();
bindParticipants();
montarPremios();
montarAvisoDePlata();
montarGanadores();
// «Orden de turnos»: a la vista con la bandera VITE_MODOS, prendida por defecto desde el cambio 7e414660, o con ?modo=turnos (src/modos/bandera.ts).
montarTurnos();
// Si la página anterior salió del modo stand, se apaga ahora: el borrador que se repone es el de verdad. La salida dejó
// la página arriba (`scrollRestoration` en manual): desde acá, recargar vuelve a donde se estaba, como siempre.
if (cerrarSalidaDelStand()) history.scrollRestoration = "auto";
// La lista que se estaba armando en esta pestaña, si se recargó o se volvió de entrar con Google.
reponerBorrador();
// Con ?modo=turnos la herramienta abre con «Orden de turnos» ya elegido, y con ?modo=amigo con Amigo secreto, después del borrador: lo que pide la dirección manda.
abrirConElModoPedido();
if (document.body.dataset.vista === "cargando") {
  delete document.body.dataset.esperaDirecta;
  delete document.body.dataset.vista;
}
initVistas();
initWalletUI();
// El cupón que llegó en el enlace (`#cupon=`): se guarda y se saca de la dirección con la sesión. Sin el acceso por cupón a la vista, no hace nada.
iniciarCupon();
// El ensayo, si se recargó en él, después de la cuenta (la puerta) y antes de los pasos.
alAbrir.escuchando?.();
initEnsayo();
// El modo stand, si se recargó en él.
initStandSala();
// Los juegos interactivos (botón de la portada: src/sala/organizador.ts).
initOrganizadorInteractivo();
// Los equipos con cupón (bandera VITE_EQUIPOS, prendida por defecto desde el cambio 7e414660): sin la bandera no se agrega nada.
let losEquipos: Promise<void> | null = null;
if (equiposActivo()) {
  reponerEtiquetas();
  losEquipos = arrancarEquipos(conMundo);
}
initStand(haySalaGuardada);
// La red a la vista antes de sellar: "¿La red está bien?" y el aviso cuando algo anda mal.
iniciarRed({ sellar: (op) => freeze(op), firmaSola, selloEnDuda: algoDeLaListaSinResolver });
// Lo que le queda a la cuenta con el patrocinio, junto a "Sellar la lista". Sin el servicio configurado no hace nada.
iniciarCupo();
// El campo del cupón pertenece a Oficial: al arrancar en Prueba se olvida un pedido que no se llegó a usar.
if (network.name === "testnet") limpiarPasoDelCupon();
ingresarSiLoPidio();
// Sumar eventos, desde la página de precios (`ui/sumar-desde-un-enlace.ts`).
if (import.meta.env.VITE_PRECIO_EMPRESA === "1" && params.has("sumar")) void conSalida(import("./ui/sumar-desde-un-enlace"), (m) => m.sumarDesdeUnEnlace(enPlenoSorteo), () => (enPlenoSorteo() ? undefined : avisarQueNoCargo()));
iniciarFeedback(
  () => app.game,
  () => origenDelResultado(new URLSearchParams(location.search).has("demo"), enEnsayo()),
);
refreshFreezeLabel();
iniciarElMomento();
installVersionNotice({ ademas: tuListaSigue, reload: recargarEnSuLugar });
// Los pasos de arriba y la barra de "lo que sigue", con la herramienta ya armada.
// La llamada de initEnsayo a cumplirElToqueTemprano ya está en la cola. Abrir Entrar antes de medir la barra. Sin un toque
// temprano en cola, la barra espera a que el navegador atienda los botones, y nunca se arma a mitad de un sorteo (#1000).
const iniciarBarra = (): void => initSiguiente({ segundos: secondsToRound });
if (desdePortada && document.querySelector("[data-tocado][data-cta-entrar]")) setTimeout(iniciarBarra);
else laBarraDespues(iniciarBarra, enPlenoSorteo, alCambiarElToqueDeSellar);
// "¿Cómo se usa?", que mira en qué paso se está, y lo que se abre y se cierra en la ficha.
let ayuda: Promise<typeof import("./ui/tutorial")> | null = null;
let ayudaLista = false;
/** La parte de la ayuda, armada una sola vez. Si falló, el toque que sigue la vuelve a pedir. */
const bajarLaAyuda = (): NonNullable<typeof ayuda> =>
  (ayuda ??= conSalida(import("./ui/tutorial"), (m) => {
    m.initTutorial(pasoActual);
    ayudaLista = true;
    return m;
  }, (motivo) => {
    ayuda = null;
    throw motivo;
  }));
// Si el sorteo empezó mientras bajaba, no aparece nada, tampoco el aviso de que falló.
const abrirLaAyuda = (desde: "button" | "menu" | "end"): void => {
  // Entre un premio y otro no hay ningún juego a la vista: el que sigue también empieza.
  const empezo = empezoMientrasBajaba(enPlenoSorteo, () => hayShow(false));
  ocupadoMientras(document.getElementById("btn-como"), conSalida(bajarLaAyuda(), (m) => (empezo() ? undefined : m.abrirTutorial(desde)), () => (empezo() ? undefined : avisarQueNoCargo(undefined, textosDeListaPegada().noAbrioAyuda))));
};
void cargaOpcional(bajarLaAyuda());
// Mientras no llegó, el botón la espera. Después lo atiende ella sola, que también lo cierra.
document.getElementById("btn-como")?.addEventListener("click", () => ayudaLista || abrirLaAyuda("button"));
// La ventana de importar una lista baja sola en un rato libre, antes de que alguien pegue la suya.
const adelantarLaVentana = (): void => void cargaOpcional(import("./ui/importer"));
if (typeof requestIdleCallback === "function") requestIdleCallback(adelantarLaVentana, { timeout: 3000 });
else setTimeout(adelantarLaVentana, 1500);
// La vitrina de juegos (#626), solo con `?vitrina=1`: moverse en ella elige el juego.
/** Lo que verifica la cuenta (#849), una vez que bajó. Se la nombra solo detrás de su llave: apagada, el armado borra todo esto. */
let laCuenta: typeof import("./confirmado/arranque") | null = null;
async function traerLaCuenta(): Promise<typeof import("./confirmado/arranque")> {
  const m = (laCuenta = await import("./confirmado/arranque"));
  void m.arrancar({
    sesion: currentSession,
    retomando: () => estadoDeLaCuenta().estado === "retomando",
    red: network.name,
    guardar: guardarAntesDeIrse,
    entrar: () => void openPicker(),
    cambiarDeCuenta: () => void cerrarSesion({ paraCambiar: true }).catch(() => undefined).then(() => (currentSession() ? undefined : openPicker())),
    elegirJuego: () => document.getElementById("mundo-juego")?.click(),
    // Sin la pantalla del mundo no hay dónde elegir los que se ganan: no se nombran.
    ...(import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" && elMundo ? { abrirJuego: (id: string) => verUnJuego(id as Game, { elegir: elegirJuegoSinMas, verConOtro: elegirOtroJuegoParaVer }), sePuedeVer: sePuedeVerConOtro } : {}),
  }).catch(() => undefined);
  return m;
}
conectarVitrina({ elegir: elegirJuegoSinMas, poner: setGame, alSellar: queHariaElSello, soltar: soltarElElegido });
iniciarFicha();
// La herramienta por momentos (#626): con la bandera, la ficha pasa a ser la lista, los premios y todo listo, moviendo
// las piezas de siempre. Sin la bandera no hace nada.
ponerPaginaDeLaMesa({ cuenta: currentSession, otraRed: billeteraEnOtraRed, guardar: guardarBorrador });
montarMomentos();
if (elMundo) {
  // La pantalla del mundo. Si no llega queda la mesa, que hace todo lo mismo, y si tarda, hasta que la persona salga de ella.
  document.addEventListener(SIN_EL_MUNDO, refrescarMomentos);
  // Con la pantalla del show puesta, Ver el video (#748) oye sus momentos y pone su botón al lado de Compartir. No baja nada.
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0") document.addEventListener(ESCENA_LISTA, () => void ofrecerEnElShow(), { once: true });
  void elMundo
    // Un ejemplo, o un sorteo que vuelve a su lugar: aparece ya con quienes salieron y su micro (`al-llegar.ts`).
    .then((m) => m.conLoQueSeVeYa().then(() => m))
    .then((m) => cuandoVaElMundo(() => {
      m.montarMundo({ elegir: elegirJuegoSinMas, poner: setGame, alSellar: queHariaElSello, soltar: soltarElElegido });
      // La pantalla del show, apenas está el mundo: cuanto antes baja, menos puede quedar bajando cuando alguien toca Sortear. Va acá
      // adentro porque un mundo que llegó tarde se arma recién cuando la persona sale de la mesa, y antes de eso no se pide.
      void precargarElShow();
    }))
    .catch((e: unknown) => {
      console.warn("[mundo] queda la mesa", e);
      quedaLaMesa();
    })
    // Con el registro de equipos por verse, la herramienta aparece cuando ya está puesto: antes se alcanzaba a ver la mesa.
    .finally(() => losEquipos)
    .finally(mundoListo);
  // Los juegos que se abren al verificar la cuenta (#849), en su fila debajo de los ocho. Oye cuando se abre esa ventana, así que no depende
  // de cuándo llegue el mundo. Con su llave apagada, el armado borra esto.
  if (import.meta.env.VITE_JUEGOS_DE_PREMIO === "1") void elMundo.then(() => cargaOpcional(import("./ui/juegos-de-premio/fila").then((f) => f.ponerLaFila(import.meta.env.VITE_IDENTIDAD === "1" ? losAbreLaCuenta(() => laCuenta, traerLaCuenta) : null))), () => undefined);
}
// Verificar la cuenta (#849), con su llave: baja aparte cuando hay alguien adentro, o al volver de Didit. En el celular de quien se anota o mira
// el sorteo de otra persona, nunca.
if (import.meta.env.VITE_IDENTIDAD === "1" && !/^#(juntos|espectador|participante)=/.test(location.hash)) {
  if (currentSession() || params.has("verificationSessionId")) void cargaOpcional(traerLaCuenta());
  document.addEventListener("tinkazo:sesion", (e) => (e as CustomEvent<string | null>).detail && void cargaOpcional(traerLaCuenta()));
}
// Quien mira desde su celular no abre la herramienta: baja solo la pantalla del show, para ver lo mismo que la sala.
if (/^#(juntos|espectador|participante)=/.test(location.hash)) void precargarElShow();
// Los términos junto a la tecla, solo para quien no los aceptó al entrar (una sesión de antes), hasta su primer sello en Oficial.
iniciarTerminosAlSellar(() => !!currentSession());
initLumaAyuda();
// La demo de la compra con QR (`?compra-demo`): solo en la máquina de quien prueba y con VITE_RAMPA_DEMO=1, con datos
// inventados y sin red (`ui/compra-demo.ts`). Se baja aparte, y nada se abre hasta tocar una compra de la lista.
if (params.has("compra-demo")) void import("./ui/compra-demo").then((m) => m.montarDemoDeCompra());

/**
 * Las dos vistas de "/": la portada para quien llega, y la herramienta para
 * quien entra a sortear.
 *
 * Viven en la misma dirección a propósito: Google vuelve a "/" después del
 * login. "/" es siempre la portada, también con la cuenta abierta; la
 * herramienta se abre cuando se pide: "Sortear", "Mis sorteos", el botón
 * grande, o volver de elegir una cuenta (que deja una marca en la sesión del
 * navegador y sobrevive al redirect de Google). Tiene dos vistas, que se
 * eligen desde la cabecera: el sorteo nuevo y los sorteos de esa cuenta, que se
 * traen de la cadena en cualquier equipo. `#sortear`, `#mis-sorteos` y `#portada` eligen a mano.
 */
function initVistas(): void {
  type Tab = "nuevo" | "historial";
  const body = document.body;
  // `?modo=turnos`, `?modo=amigo` y `?modo=varias` abren la herramienta directo: es el enlace que se publica en un grupo (src/modos/bandera.ts).
  // `?equipos` también: es el botón de Para empresas y de Sorteo para eventos (src/ui/equipos-sala.ts).
  const deApp = ["demo", "pose", "instant", "equipos"].some((k) => params.has(k)) || abreLaHerramienta();
  const marcar = (): void => {
    const hist = body.dataset.tab === "historial";
    // En el menú, la página actual: Sortear o Mis sorteos, según la pestaña.
    const app = body.dataset.vista === "app";
    for (const [href, on] of [["/#sortear", app && !hist], ["/#mis-sorteos", app && hist]] as const) {
      const a = document.querySelector(`.topnav a[href="${href}"]`);
      if (on) a?.setAttribute("aria-current", "page");
      else a?.removeAttribute("aria-current");
    }
  };
  const setVista = (v: "portada" | "app", tab?: Tab): void => {
    const antes = body.dataset.vista;
    // Las hojas de la herramienta bajan recién ahora (`herramienta-carga.ts`): la portada no las descarga.
    if (v === "app") void cargarEstilosDeLaHerramienta();
    body.dataset.vista = v;
    if (tab) body.dataset.tab = tab;
    marcar();
    if (antes && antes !== v) scrollTo(0, 0);
  };
  const porHash = (): boolean => {
    const h = location.hash;
    if (h === "#sortear" || h === "#ta") setVista("app", "nuevo");
    // Los momentos de la herramienta (`#lista`, `#premios` y `#listo`), solo con su bandera: también son la herramienta.
    else if (body.dataset.ficha === "momentos" && momentoDelHash(h) !== null) setVista("app", "nuevo");
    else if (h === "#mis-sorteos") setVista("app", "historial");
    // Sin nada, la de siempre: con Atrás hasta la portada, la dirección ya había vuelto y a la vista no cambiaba nada (#854).
    else if (h === "") setVista(deApp ? "app" : "portada", deApp ? "nuevo" : undefined);
    else if (h === "#portada") setVista("portada");
    else if (h === "#como-se-usa" || h === "#como-se-usa-fin") {
      // "Cómo se usa" del menú "Más", desde cualquier página (o del final de la
      // demo o del ensayo, `-fin`): la herramienta con el tutorial abierto. La
      // dirección vuelve a "#sortear": recargar no lo vuelve a abrir solo.
      history.replaceState(null, "", `${location.pathname}${location.search}#sortear`);
      setVista("app", "nuevo");
      // Con la herramienta diferida esta dirección se lee antes de que la ayuda esté armada, más abajo: se pide después.
      queueMicrotask(() => abrirLaAyuda(h === "#como-se-usa-fin" ? "end" : "menu"));
    } else return false;
    return true;
  };
  body.dataset.tab = "nuevo";
  body.dataset.sesion = "no";
  if (params.has("demo")) body.dataset.demo = "1";
  setVista(deApp ? "app" : "portada");
  porHash();
  // Desde la portada, las hojas de la herramienta empiezan a bajar al pasar por un botón que la abre.
  if (body.dataset.vista !== "app") adelantarLaCarga(undefined, adelantarElMundo);
  addEventListener("hashchange", () => void porHash());
  // Si además del ancla cambió otra parte de la dirección (el idioma), el navegador avisa solo con este.
  addEventListener("popstate", () => void porHash());
  $("hist-entrar").addEventListener("click", () => {
    void import("./ui/wallet-ui").then((w) => void w.openPicker());
  });
  // El botón grande: a la herramienta y, si no hay cuenta, la ventana de entrar.
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a.cta[href="#sortear"]')) {
    a.addEventListener("click", (e) => {
      // Desde el ensayo, primero se sale de él: al volver, se sortea con la lista propia.
      if (enEnsayo()) {
        e.preventDefault();
        salirDelEnsayo({ conMiLista: true });
        return;
      }
      if (enStand()) {
        e.preventDefault();
        void salirDelStand();
        return;
      }
      // Con la cuenta adentro, a la herramienta, como siempre.
      if (currentSession()) return;
      // Sin cuenta no se va a la herramienta hasta entrar: el enlace navegaba antes de que Google hiciera nada, y
      // quien tocaba "Entrar con Google" aterrizaba en el sorteo sin que Pollar se hubiera abierto (26 de octubre
      // de 2026). Al entrar, la página abre la herramienta sola (más abajo, `tinkazo:sesion`).
      e.preventDefault();
      void entrar({ conTerminos: true });
    });
  }
  // El mismo botón al final de la demo navega (sale de `?demo=`), y caía en la
  // puerta sin la ventana de ingreso, justo cuando la persona se decidió
  // (buscador de detalles, D17). Se decide acá, en la página de la demo, que
  // ya terminó de retomar la sesión: sin cuenta, una marca en la pestaña, y la
  // página nueva abre la ventana (`ingresarSiLoPidio`). Decidirlo al cargar la
  // nueva no: retomar la cuenta de Google tarda hasta 8 s, y la ventana se
  // abría encima de una sesión que estaba volviendo.
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a.cta[href="/#sortear"]')) {
    a.addEventListener("click", () => {
      if (currentSession()) return;
      try {
        sessionStorage.setItem(INGRESAR, "1");
      } catch {
        /* sin almacenamiento, la puerta tiene su botón */
      }
    });
  }
  // Con el ingreso propio, la única línea de los términos es la de la ventana de entrar.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name)) portadaSinTerminos(document);
  /**
   * El botón grande dice lo que va a pasar: con la cuenta abierta, "Ir a sortear"; sin ella, "Entrar y sortear gratis", que abre la
   * ventana de entrar y por eso no nombra a Google; y mientras Google abre su ventana o la sesión guardada vuelve, "Conectando…" o
   * "Retomando tu cuenta…", sin invitar a tocar otra vez. Lo mismo dice la cabecera.
   */
  const pintarCta = (): void => {
    const cuenta = estadoDeLaCuenta();
    const estado = cuenta.estado;
    const ocupado = estado === "conectando" || estado === "retomando";
    // Con la ventana de Google ya cerrada y la cuenta creándose, dice "Terminando de entrar…", como la cabecera.
    const conectandoDice = cuenta.estado === "conectando" && cuenta.terminando ? "loginTerminando" : "connecting";
    const clave = estado === "conectando" ? conectandoDice : estado === "retomando" ? "gateRetomando" : currentSession() ? "ctaGo" : "ctaHero";
    for (const el of document.querySelectorAll<HTMLElement>("[data-cta-entrar] .cta-t")) {
      const boton = el.closest<HTMLElement>("[data-cta-entrar]");
      // El botón no se achica mientras dice "Conectando…": lo que tiene al lado ("Probar con un ejemplo") no salta de
      // lugar y vuelve a saltar al terminar (en el celular "Entrar y sortear gratis" puede ocupar dos renglones y
      // "Conectando…" uno). Se mide antes de cambiar el texto, con el tamaño de siempre.
      if (boton && ocupado && !boton.style.minWidth) {
        const r = boton.getBoundingClientRect();
        boton.style.minWidth = `${Math.ceil(r.width)}px`;
        boton.style.minHeight = `${Math.ceil(r.height)}px`;
      }
      // En el recuadro del final de la demo, que es angosto, va la versión corta.
      const k = clave === "ctaHero" && boton?.hasAttribute("data-cta-corto") ? "cuentaEntrar" : clave;
      el.dataset.i = k;
      el.textContent = t(k, el);
      if (!boton) continue;
      if (ocupado) boton.setAttribute("aria-busy", "true");
      else {
        boton.removeAttribute("aria-busy");
        boton.style.minWidth = "";
        boton.style.minHeight = "";
      }
    }
    // El estado está pintado: el texto del botón grande puede verse (contra el FOUC de la recarga, estilos-atencion.ts).
    destrabarCtas();
  };
  document.addEventListener("tinkazo:cuenta", pintarCta);
  document.addEventListener("tinkazo:sesion", (e) => {
    const a = (e as CustomEvent<string | null>).detail;
    body.dataset.sesion = a ? "si" : "no";
    pintarCta();
    if (location.hash === "#portada") return;
    let pidio = false;
    try {
      pidio = sessionStorage.getItem("tinkazo.abrir") === "app";
      if (a && pidio) sessionStorage.removeItem("tinkazo.abrir");
    } catch {
      /* sin almacenamiento, la portada */
    }
    // Se entra en la ventana, con la portada debajo: la dirección pasa a la herramienta acá, y recargar no devuelve a la portada.
    if (a && pidio && location.hash === "") history.replaceState(null, "", `${location.pathname}${location.search}#sortear`);
    if (a && pidio) {
      setVista("app");
      avisarQueYaEntro();
    } else if (!a && !deApp && !/^#(sortear|mis-sorteos|ta)$/.test(location.hash) && !(body.dataset.ficha === "momentos" && momentoDelHash(location.hash) !== null)) setVista("portada");
  });
}

/** Llegó desde el final de la demo o del ensayo sin cuenta: la ventana de entrar se abre sola, una sola vez. */
function ingresarSiLoPidio(): void {
  let pidio = false;
  try {
    pidio = sessionStorage.getItem(INGRESAR) === "1";
    sessionStorage.removeItem(INGRESAR);
  } catch {
    return;
  }
  // Volvió de instalar su billetera: la ventana se abre donde estaba, en la parte de la herramienta que sea.
  const sigue = tomarLoQuePedia();
  if (pidio && sigue && !params.has("demo") && !enPractica()) return pedirEntrar(sigue);
  if (pidio && location.hash === "#sortear" && !params.has("demo") && !enPractica() && !currentSession()) pedirEntrar();
}

/**
 * Recién entró (con la ventana o volviendo de Google) y tiene una lista lista:
 * "Ya entraste. Sellá tu lista de 20 personas.", arriba del botón, con el foco
 * en "Sellar la lista". Nunca sella solo: sellar es público y no se deshace.
 */
function avisarQueYaEntro(): void {
  // Entró desde Cambiar de cuenta del aviso del sorteo de antes: entró para guardar ese. La línea no lo manda a sellar otro
  // mientras el aviso está, y sale cuando el aviso se va. Si entró por otro lado, sale como siempre.
  if (esperarAlAviso(avisarQueYaEntro)) return;
  const n = parseNames().length;
  const linea = document.getElementById("ya-entraste");
  if (!linea || n < 2 || app.frozen || enPractica()) return;
  linea.dataset.n = String(n);
  linea.textContent = t("yaEntraste").replace("{n}", String(n));
  linea.style.display = "";
  // Con la herramienta por momentos la tecla vive en todo listo: se va ahí si los premios ya estaban confirmados. Si falta algo,
  // el momento que lo pide ya tiene el foco en su título, y no se lo saca.
  if (!llevarATodoListo()) return;
  const sellar = $<HTMLButtonElement>("btn-freeze");
  // Con la ventana todavía abierta se espera a que cierre: si se abrió desde la
  // línea de la cuenta, el foco volvía a un botón que ya no está.
  const hasta = Date.now() + 60_000;
  const enfocar = (): void => {
    if (document.querySelector(".modal-back, .ent-velo, .cuenta-lista")) {
      if (Date.now() < hasta) setTimeout(enfocar, 200);
      return;
    }
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || a.offsetParent === null || a === sellar) sellar.focus({ preventScroll: true });
  };
  enfocar();
}

/* Modo demo y pose para capturas: `?demo=<juego>`, `?pose=1`, `?instant=1`. */
// Los ocho del selector y los que salieron de él, que siguen abriendo con
// `?demo=` y `?pose=` mientras se decide si se borran: el Cierre de Libro, la
// carrera de cohetes y las balsas de totora (30 de septiembre de 2026), luz
// roja, luz verde (5 de octubre), la tómbola (20 de octubre), el Aguayo y la
// Constelación (21 de octubre), y De pie y El Trueque (26 de octubre).
const GAMES: readonly Game[] = [...new Set<Game>(["race", "chovena", "trompo", "pinata", "oruro", "tombola", "wheel", "teleferico", "pasanaku", "stellar", "sapo", "quien", "luz", "ledger", "rockets", "totora", "trueque", "salar", ...JUEGOS.map((j): Game => j.id)])];

const elDeLaDemo = (mode: string): Game => demoQueAbre(GAMES.find((g) => g === mode) ?? "race", params, location.hostname);

async function autoDemo(mode: string): Promise<void> {
  // Con un ritmo para escuchar, primero un toque: sin él un iPhone no lo deja sonar.
  if (params.has("ritmo")) await cargaOpcional(import("./ritmos/en-el-juego").then((m) => m.esperarElToque()));
  // `?n=N` (de 2 a 2000) arma la lista de ejemplo con esa cantidad de personas, para mirar la espera y los juegos con
  // listas chicas y grandes sin cuenta. Sin `?n=`, o con uno que no sirve, la lista es la de siempre.
  const cantidad = cantidadDeLaDemo(params.get("n"));
  if (cantidad === null) loadSample();
  else setList(nombresDeEjemplo(cantidad).join("\n"));
  // `?nw=N` elige cuántos premios, para poder auditar el caso de varios
  // ganadores: hubo un sorteo de dos en el que el juego anunciaba uno solo.
  const nw = Number(params.get("nw"));
  const sel = document.getElementById("nw");
  if (Number.isInteger(nw) && nw >= 1 && nw <= MAX_WINNERS && sel instanceof HTMLInputElement) ponerGanadores(nw);
  // Con varios, la demostración va de a un premio por juego: cada uno tiene su anuncio, que es lo que miran los auditores.
  if (nw > 1) elegirComoSalen("deAUno");
  // En la pantalla del mundo cada quien levanta lo que ganó: el ejemplo también tiene su premio.
  const premio = document.getElementById("prize");
  if (document.body.dataset.mundo === "1" && premio instanceof HTMLInputElement && !premio.value.trim()) premio.value = t("demoPremio");
  // El ejemplo se sella solo: la tecla dice que se prepara y no ofrece entrar, que acá no hace falta.
  const soltarLaTecla = laTeclaSePrepara();
  // Con internet lento el show tarda en bajar. La demostración no apura a nadie: lo espera, y así no sale con la tarjeta de antes. La
  // lista ya está a la vista: esperarlo antes de ponerla dejaba la herramienta vacía, y pisaba lo que alguien escribía en ese rato.
  await esperarElShow(30_000);
  // Un momento para los muñecos. Los que falten se terminan mientras llega el número. Con `?instant=1` no hay juego que mirar.
  if (!params.has("instant")) await aLoSumo(esperarALaGente(parseNames()), ESPERA_DE_LA_GENTE_MS);
  await freeze();
  soltarLaTecla(refreshFreezeLabel);
  setGame(elDeLaDemo(mode));
  // La ronda objetivo todavía no existe: esperar la cuenta regresiva. Con la espera en grande abierta lo lanza ella, unos segundos
  // antes, y este `draw` no hace nada. Si la cerraron, sale de acá.
  while (secondsToRound() > 0) await new Promise((r) => setTimeout(r, 250));
  await draw();
}

/**
 * Escena del estadio para capturas, sin red.
 *
 * `?pose=<juego>` levanta **ese** juego. Antes cualquier valor que no fuera
 * "stellar" caía en la carrera andina, así que las comprobaciones de tema claro,
 * tema oscuro y celular del auditor estaban mirando la carrera para los seis
 * juegos: nadie había visto nunca la ruleta ni el pasanaku en tema claro.
 *
 * `?ganador=<semilla>` cambia quién gana (src/pose.ts) y `?semilla=` la
 * historia que cuenta el juego; con el mismo valor de 64 hex en los dos, ganan
 * los mismos y se cuenta lo mismo que en un sorteo de verdad con ese número.
 */
async function poseScene(): Promise<void> {
  // Las capturas de la escena fija la quieren con su cara: se le da más tiempo, y si no llega va la de siempre.
  await esperarElShow(10_000);
  const fakeBeacon = { round: 32254977, randomness: "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829", signature: "a77a689daae687c7b16e6f9388d4ebbb7b368d09d7a6c33ad1dfd75d32e4114cfbdcf3e2cc54f4fee659abf2ac7ef9ac" };
  // `?semilla=<64 hex>` cambia la semilla de la escena fija: con una sola, el
  // director de emoción escribía siempre la misma historia y no había forma de
  // mirar los otros arcos. Sigue sin tocar la red ni sortear nada.
  const semilla = params.get("semilla") ?? "";
  if (/^[0-9a-f]{64}$/.test(semilla)) fakeBeacon.randomness = semilla;
  // `?n=<cantidad>` arma una lista de ese largo con los nombres de ejemplo
  // numerados, para medir cada juego con dos personas y con doscientas sin
  // tocar la red. Es solo para la escena fija: no sella ni sortea nada.
  const cantidad = Math.max(0, Math.min(2000, Math.floor(Number(params.get("n")) || 0)));
  // `?nombres=dificiles`: la lista de los cuarenta nombres difíciles (las `n` primeras personas, con `?n=`), para mirar en cada
  // juego cómo queda cada forma. Se carga aparte: quien entra a sortear no la baja.
  const dificiles = params.get("nombres") === "dificiles" ? (await import("./games/nombres-dificiles")).NOMBRES_DIFICILES.map(([nm]) => nm) : null;
  const base = dificiles ? dificiles.slice(0, Math.max(2, cantidad || dificiles.length)) : cantidad ? nombresDeEjemplo(cantidad) : SAMPLE;
  // `?extremos=1`: los nombres difíciles (de 1 y de 40 caracteres, con acentos,
  // con emojis, sin espacios) en lugar de otros tantos de la lista, para ver
  // que se leen enteros sin cortarse. El ganador (el puesto 3) no se toca.
  const L = params.get("extremos") === "1"
    ? base.map((nm, i) => ({ 5: "Ñ", 7: "Alvaro", 8: "Maximiliano_Alexander_Constantino_Rosario", 11: "María Fernanda Guadalupe Quispe Mamani Zu", 14: "🌸 Ana 🌸", 16: "Álvaro" } as Record<number, string>)[i] ?? nm)
    : base;
  // `?nw=N` también acá: la escena fija con varios premios, sin red, para
  // auditar cómo anuncia cada juego a cada ganador.
  const premios = Math.max(1, Math.min(L.length, MAX_WINNERS, Math.floor(Number(params.get("nw")) || 1)));
  // Quiénes ganan: los de siempre, repartidos por la lista, o con
  // `?ganador=<semilla>` los que daría el protocolo con esa semilla, para que
  // el auditor de delatores vea al ganador en cualquier puesto. Solo la escena
  // fija lo lee; un sorteo de verdad no pasa por acá (src/pose.ts). Se carga
  // aparte: quien entra a sortear no lo descarga.
  const W3 = (await import("./pose")).poseWinners(L, premios, params.get("ganador"));
  // Con `?logo=prueba`, la escena fija lleva el logo de prueba: así se mide el estadio con logo.
  const logoPose = logoParaSellar();
  app.frozen = { names: L, listHash: "32e2099c7a8dde7b6892523dc7d3e34ac06a972fd67f142186c58dced51a21ef", ts: 0, at: "-", prize: "", round: 32254977, ...(logoPose ? { logo: logoPose } : {}) };
  app.drawn = { beacon: fakeBeacon, winners: W3 };
  // Para los auditores: la lista y los ganadores de esta escena, tal cual.
  (window as unknown as { __pose?: { names: string[]; winners: number[] } }).__pose = { names: L, winners: W3 };
  if (!params.has("instant")) await esperarALaGente(L);
  const cual = params.get("pose") ?? "1";
  // Al terminar no hay resultado: con la pantalla nueva del show (`ui/show/`), su escena se va con el juego.
  const nada = (): void => pantallaDelShow()?.termina();
  // La escena fija, con lo mismo que ve la gente. El motor anterior, solo con `?motor=clasico`.
  if (motorNuevo()) {
    const juego = (cual === "1" ? "race" : cual) as Game;
    // La pantalla de quien ganó pregunta qué se jugó: cada mundo pone la tarima en su lugar.
    app.game = juego;
    const px = usePixi() ? await import("./games/pixi") : null;
    if (!(await px?.playPixi(juego, L, W3, fakeBeacon, nada))) await (await import("./games/mundo")).mundoShow(juego, L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "wheel") {
    (await import("./games/wheel")).wheelSpin(L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "ledger") {
    (await import("./games/ledger")).ledgerClose(L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "pasanaku") {
    (await import("./games/pasanaku")).pasanaku(L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "teleferico") {
    (await import("./games/cablecar")).cableCar(L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "tombola") {
    (await import("./games/tombola")).tombola(L, W3, fakeBeacon, nada);
    return;
  }
  if (cual === "stellar") {
    (await import("./games/constellation")).stellarConstellation(L, W3, fakeBeacon, nada);
    return;
  }
  // "rockets" es la carrera con la piel espacial; cualquier otro valor, la andina.
  (await import("./games/race")).stadiumRace(L, W3, fakeBeacon, nada, cual === "rockets" ? "stellar" : "andes");
}

// Apenas hay lista, el juego que va a poner el sello se baja con la página quieta (docs/motores.md): entre sellar y el show hay
// cerca de un minuto, y así ni una conexión lenta deja al show sin su 3D. Una vez por juego.
const bajarElJuego = (): void => {
  if (app.frozen || app.drawn) return;
  const n = parseNames().length;
  if (n >= 2) precargarConLista(queHariaElSello(n).juego ?? app.game, n, premiosElegidos(n));
};
new MutationObserver(bajarElJuego).observe($("names"), { childList: true });
document.addEventListener("tinkazo:juego", bajarElJuego);
// Con muchos premios el turno le pasa a otro juego: ese también baja antes del sello.
$("nw").addEventListener("change", bajarElJuego);

renderNames();
unlockAudioOnGesture();
// Aparte, para no pesar al abrir. Si la persona ya tocó algo cuando llega, lo sabe y no le pide otro toque.
const elEnlace = location.hash;
void cargaOpcional(import("./musica/al-tocar").then((m) => m.laMusicaDeLaPagina(elEnlace, conMundo)));
// Siempre se aplica el diccionario al cargar, también en español: si no, el
// texto que se ve sale del markup y los dos archivos se separan sin que se note.
arrancarIdioma();
// La palabra del sticker rota después de traducir: el texto sale del diccionario.
if (!desdePortada) rotateWords();
// Las animaciones de atención (estilos-atencion.ts): el temblor de los botones
// del hero tras ~8 s sin interactuar (pocas veces, solo si se ve y nunca en la
// demo, en estilos-atencion-temblor.ts: es solo de la portada y así no viaja a
// la página del celular), el destello periódico del pie y el hover vivo en las
// capturas de la portada. Ninguna decide nada del sorteo. Cada una tiene su
// interruptor en ATENCION_PRENDIDA: las cuatro piezas corren desde que se
// arreglaron (issues 70 y 71).
if (!desdePortada) {
  alAbrir.temblor?.();
  iniciarDestelloPie();
  iniciarHoverVivo(".portada-juegos a");
}
// El contador va aparte y después: no frena la página y queda en su propio
// archivo, chico, en vez de darle su nombre al código común. Si no baja (un
// bloqueador, el wifi), no pasa nada y no despierta el aviso de versión nueva.
if (!desdePortada) void cargaOpcional(import("./analytics").then((m) => m.countVisits()));
const demoMode = params.get("demo");
// Sin 3D en este navegador, quien organiza lo sabe al abrir la herramienta, con tiempo de cambiar (`ui/sin-3d.ts`). Nunca en el celular de quien mira.
if (conMundo && !demoMode && !params.has("pose") && !/^#(espectador|participante|juntos)=/.test(location.hash)) {
  alAbrirse(() => void (hasWebGL(true) || cargaOpcional(import("./ui/sin-3d").then((m) => m.avisarSin3D(enPlenoSorteo)))));
}
if (demoMode) {
  // El juego que se pidió se ve desde el principio: mientras se preparaba el ejemplo se leía el nombre de otro.
  setGame(elDeLaDemo(demoMode));
  setTimeout(() => void autoDemo(demoMode), 300);
}
if (params.get("pose")) setTimeout(() => void poseScene(), 300);
// El modo espectador (`ui/espectador.ts`): el enlace del QR de la espera llega a esta misma
// página con los datos en el fragmento, y abre la vista de solo-lectura. Se baja aparte:
// quien entra a sortear no lo descarga. Un enlace roto no cae callado en la herramienta: lo dice.
if (location.hash.startsWith("#espectador=")) {
  void traerLoDelEnlace(() => import("./ui/espectador")).then((m) => {
    const datos = m.datosDelEnlace(location.hash);
    if (datos) m.abrirEspectador(datos, getLang(), { vestidos: m.vestirALosDelEnlace(datos) });
    else m.avisarEnlaceRoto(getLang());
  });
}
// La noche en vivo (`juntos/`): el enlace para todo el evento, en el celular de quien mira. Y del lado de la sala, si esta
// página se recargó en pleno evento, retoma la misma pizarra. Se baja aparte y solo cuando hace falta.
if (location.hash.startsWith("#juntos=")) {
  // Con la pantalla del mundo, el celular tiene su página (`vivo.html`).
  const suPagina = conMundo ? aSuPagina(location.hash, location.search) : null;
  if (suPagina) irSolo(suPagina);
  else void traerLoDelEnlace(() => import("./juntos/celular")).then((m) => m.abrirJuntos(m.dondeDelFragmento(location.hash), getLang()));
} else if (hayNocheGuardada() && !location.hash.startsWith("#espectador=") && !location.hash.startsWith("#participante=")) {
  void import("./juntos/sala").then((m) => m.retomarLaNoche()).catch(() => undefined);
}
// La vista del participante (juegos interactivos): el QR de la sala llega a esta misma página con el
// id y la clave en el fragmento, y abre la vista de solo-lectura con su resultado personal. Se baja
// aparte: quien entra a sortear no lo descarga.
if (juegaDesdeSuCelular) void abrirAlParticipante(() => import("./sala/participante").then((p) => p.datosDeParticipante(location.hash)));
else if (location.hash.startsWith("#participante=")) {
  void Promise.all([import("./ui/espectador"), import("./sala/participante")]).then(([m, p]) => {
    // Un QR que llegó roto muestra el mismo aviso que el del espectador (`abrirParticipante`).
    m.abrirParticipante(p.datosDeParticipante(location.hash), getLang());
  });
}
// La llave de quien organiza (detrás de VITE_LLAVE, apagada): su módulo se baja con la página quieta, porque el toque de
// Sellar no puede esperar a bajarlo, y solo cuando va a hacer falta. Al abrir todavía no se sabe la sesión ni el camino de
// sello, así que esta llamada no baja nada: la pantalla de la cuenta vuelve a llamar con lo que sabe. Apagada, el armado
// borra la llamada y el módulo no viaja (`src/llave/carga.ts`).
precargarLlave();
// Los dibujos de la espera antes del juego, si hay una versión elegida: se adelantan para que la espera no los espere.
void precargarEsperaViva();
// Las campañas de empresas (detrás de VITE_CAMPANAS): la entrada de quien ganó y la pestaña que deja la ventana de Google.
if (campanasActivo()) {
  // Los enlaces a armar la campaña de una empresa los muestra o esconde el atributo data-campanas de html (index.html y styles.css) desde
  // el primer pintado: ningún guion los destapa.
  void import("./ui/campana-arranque").then((m) => m.arrancar()).catch(() => undefined);
}
