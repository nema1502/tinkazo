import "./comprobar-v3/estilos.css";
import { buscar } from "./buscar";
import { FUENTES, buscarSala, haySalas, type SalaBuscada } from "./comprobar-v3/fuentes";
import { comprobar, type Comprobado, type LoDeAntes } from "./comprobar-v3/juntar";
import {
  DE_LA_RED,
  contar,
  cuantasPersonas,
  dondeEntro,
  esLaQueSeCerro,
  limitesDe,
  loQueFalta,
  renglonesDelEvento,
  resumenDe,
  tarjetasDe,
  titularDe,
  type ParaLeer,
  type TarjetaDeSorteo,
  type Titular,
} from "./comprobar-v3/leer";
import { boton, enlace, nodo, premio, type Hijo } from "./comprobar-v3/nodos";
import type { OtroEvento } from "./comprobar-v3/otros";
import { $ } from "./dom";
import { acortar, cortoGuardado, enlaceParaElQr } from "./enlace-corto";
import { decirEn, type ClaveV3, type Decir } from "./i18n-v3/verificar";
import { getLang, onLangChange, texto } from "./idioma";
import { contarLaListaCerrada } from "./lista-cerrada";
import { prepararFirma } from "./protocol/firma";
import { roundUrl } from "./protocol/quicknet";
import { leerEnlace } from "./recibo-v3/enlace";
import type { ReciboLeido } from "./recibo-v3/recibo";
import type { Falta, Problema, Revision } from "./recibo-v3/tipos";
import { avatar } from "./state";
import { hayModoOficial, network, txUrl } from "./stellar/config";
import { copiarTexto, dejarElegido } from "./ui/copiar-texto";
import { filaVisible } from "./ui/ganadores-de-la-verificacion";
import { fechaLarga } from "./ui/agrupar";
import { esCelular, mandarTexto } from "./ui/mandar";
import { recargarPagina } from "./se-va";

/**
 * La página que comprueba un evento con varios sorteos (docs/recibo-v3.md, docs/protocolo-v3.md §13).
 *
 * La baja `verify.ts` con `import()` cuando el enlace trae `v: 3`: quien abre el comprobante de un sorteo suelto no la baja. Ocupa los
 * mismos lugares de la página (el veredicto, la lista con su buscador y las comprobaciones), así vale con la cara de siempre y con la
 * nueva, y suma las tarjetas de los sorteos. Lo que se comprueba y su color salen de `src/recibo-v3`: acá solo se cuenta.
 *
 * Todo pasa en el navegador de quien abre el enlace. Los nombres no viajan a ningún lado donde alguien los pueda leer: el enlace corto
 * se guarda cifrado, y su clave va solo en el enlace (`enlace-corto.ts`).
 */

type Leido = Extract<ReciboLeido, { ok: true }>;
type NoLeido = Extract<ReciboLeido, { ok: false }>;

/** Lo que se está mostrando, para volver a escribirlo en otro idioma. */
let vista: { que: "mirando" } | { que: "fallo" } | { que: "no-se-lee"; porque: NoLeido["porque"] } | { que: "evento"; c: Comprobado; antes: LoDeAntes | null | "mirando" } = { que: "mirando" };
let elEnlace = "";

const decir: Decir = (clave, con) => decirEn(getLang())(clave, con);
const enSuIdioma = (): string => (getLang() === "es" ? "es-BO" : "en-US");
const hora = (s: bigint, conSegundos = false): string =>
  new Date(Number(s) * 1000).toLocaleTimeString(enSuIdioma(), { hour: "2-digit", minute: "2-digit", ...(conSegundos ? { second: "2-digit" } : {}) });
const fechaYHora = (s: bigint): string => decir("fechaYHora", { f: fechaLarga(Number(s), getLang()), h: hora(s) });
const laCaraNueva = (): HTMLElement | null => document.getElementById("s-escena");

/** Abre el evento del enlace. `fragmento` es lo que viene después del numeral. */
export async function abrirEvento(fragmento: string, direccion: string): Promise<void> {
  elEnlace = direccion;
  // La curva de la firma baja en su propio hilo mientras se lee la red: comprobar no traba la página.
  prepararFirma();
  hacerLugar();
  onLangChange(() => sinCerrarNada(pintar));
  pintar();
  const leido = await leerEnlace(fragmento);
  if (!leido.ok) {
    vista = { que: "no-se-lee", porque: leido.porque };
    return pintar();
  }
  await comprobarlo(leido);
}

async function comprobarlo({ recibo }: Leido): Promise<void> {
  const c = await comprobar(recibo, FUENTES).catch(() => null);
  if (c === null) {
    // Nada de esto debería fallar. Si falla, la página lo dice y no queda mirando para siempre.
    vista = { que: "fallo" };
    return pintar();
  }
  const seBusca = c.revision.color !== "rojo" && c.revision.evento !== null;
  vista = { que: "evento", c, antes: seBusca ? "mirando" : null };
  pintar();
  if (!seBusca) return;
  const antes = await c.mirarAntes().catch(() => null);
  vista = { que: "evento", c, antes };
  pintarEvento(vista, false);
}

/* --------------------------------------------------------------- la página */

/** Saca de la vista lo que es de un sorteo suelto y pone los lugares de un evento. */
function hacerLugar(): void {
  document.body.classList.add("es-evento");
  document.body.dataset.evento = "mirando";
  if (!document.getElementById("s-anuncio")) $("verdict").setAttribute("aria-live", "polite");
  const quitar = [$("v-steps").closest("section"), $("sec-seals"), $("v-proof").closest(".s-tecnico"), document.getElementById("s-avanzado"), document.getElementById("v-noche"), document.getElementById("confianza")];
  for (const el of quitar) if (el instanceof HTMLElement) el.hidden = true;

  const escena = laCaraNueva();
  const sorteos = nodo("section", { id: "ev3", class: "ev3" });
  if (escena) $("sec-result").before(sorteos);
  else $("verdict").after(sorteos);
  $("sec-result").hidden = true;
  $("v-names").closest("section")?.after(nodo("section", { id: "ev3-mas", class: "ev3 ev3-mas" }));
  // En la cara de siempre, Compartir vive con el resultado de un sorteo: acá va con los del evento.
  if (!escena) {
    const mandar = $("btn-compartir");
    delete mandar.dataset.i;
    mandar.className = "primary";
  }
  const mandar = $("btn-compartir");
  mandar.onclick = () => void mandarElEnlace();
  // El corto se pide cuando alguien va a mandarlo, y no al abrir la página: una sala entera mirando gastaría los del día.
  mandar.onpointerenter = mandar.onfocus = () => void acortar(elEnlace);
  $("v-buscar").oninput = buscarse;
  const nombres = $("v-names");
  window.addEventListener("beforeprint", () => {
    if (!nombres.isConnected || vista.que !== "evento") return;
    const aviso = nombres.querySelector("p.note");
    if (!aviso) return;
    // En papel no se puede buscar. Sin dibujar más caras ni revelar los datos de las filas privadas.
    const resto = vista.c.recibo.lista.slice(NOMBRES_A_LA_VISTA);
    const papel = nodo("p", {}, resto.map((n, i) => filaVisible(n, NOMBRES_A_LA_VISTA + i)).join(", "));
    aviso.replaceWith(papel);
    window.addEventListener("afterprint", () => papel.replaceWith(aviso), { once: true });
  });
}

function pintar(): void {
  if (vista.que === "mirando") {
    escribirVeredicto("working", texto("vWorkingKicker"), decir("revisando"), []);
    return;
  }
  if (vista.que === "evento") return pintarEvento(vista, true);
  document.body.dataset.evento = "listo";
  // Lo que se arregla volviendo a abrir lleva su botón, al lado de lo que pasó. La cara nueva ya trae uno, y lo esconde si el enlace no se
  // pudo leer.
  const conBoton = vista.que === "fallo" ? !laCaraNueva() : vista.porque === "mas-nuevo";
  document.getElementById("ev3-otra-vez")?.remove();
  if (conBoton) $("verdict-detail").after(nodo("div", { id: "ev3-otra-vez", class: "ev3-acciones" }, boton(decir("volver"), "primary", recargarPagina)));
  // Este navegador no lo puede abrir: queda el aviso y copiar el enlace para otro. No se miró nada, así que no hay marcas, ni dónde
  // buscarse, ni detalle (`sitio/comprobar.ts` mira esta señal).
  const viejo = vista.que === "no-se-lee" && vista.porque === "navegador-viejo";
  $("verdict").toggleAttribute("data-otro-navegador", viejo);
  if (viejo) {
    $("verdict-detail").after(nodo("div", { id: "ev3-otra-vez", class: "ev3-acciones" }, boton(decir("copiar"), "primary", copiarElEnlace)));
    document.getElementById("s-tecnico")?.parentElement?.setAttribute("hidden", "");
  }
  if (vista.que === "fallo") return escribirVeredicto("partial", decir("kFalta"), decir("sinMirarT"), [decir("sinMirarD")]);
  const titulo = ({ "no-es": "cortado", campo: "cortado", "mas-nuevo": "nuevo", "muy-grande": "grande", "navegador-viejo": "viejo" } as const)[vista.porque];
  escribirVeredicto(viejo ? "partial" : "bad", texto("vCannotFinish"), decir(`${titulo}T`), [decir(`${titulo}D`)]);
  for (const id of ["v-names", "sec-checks"]) $(id).closest("section")?.setAttribute("hidden", "");
}

/** Copia el enlace, en el mismo toque, y lo dice en el botón. Si el navegador no deja, queda a la vista y ya elegido. */
function copiarElEnlace(ev: Event): void {
  const b = ev.currentTarget as HTMLButtonElement, direccion = cortoGuardado(elEnlace)?.corto ?? elEnlace;
  void copiarTexto(direccion).then((bien) => {
    if (bien) return void (b.textContent = decir("yaCopiado"));
    b.parentElement?.querySelector("input")?.remove();
    dejarElegido(direccion, decir("copiar"), b);
  });
}

/** Vuelve a escribir la página dejando abierto lo que estaba abierto, y la lista donde estaba. */
function sinCerrarNada(escribir: () => void): void {
  const plegados = (): HTMLDetailsElement[] => [...document.querySelectorAll<HTMLDetailsElement>(".ev3 details")];
  const abiertos = plegados().map((d) => d.open);
  const bajo = $("v-names").scrollTop;
  escribir();
  plegados().forEach((d, i) => (d.open = abiertos[i] ?? false));
  $("v-names").scrollTop = bajo;
}

/**
 * Escribe un evento. `entero` es falso cuando terminó la búsqueda de otros eventos, que llega después: cambian el veredicto y lo que se
 * encontró, y lo demás no se toca, porque alguien ya puede estar leyendo un paso o escribiendo un número.
 */
function pintarEvento({ c, antes }: Extract<typeof vista, { que: "evento" }>, entero: boolean): void {
  const { revision, recibo } = c;
  // Sin una lista que buscar, lo que falta mirar no cambia el veredicto: no se hace esperar por eso, ni acá ni en la cara nueva.
  const faltaMirar = antes === "mirando" && c.sinBuscar === null;
  document.body.dataset.evento = faltaMirar ? "mirando" : "listo";
  const deAntes = antes === "mirando" ? null : antes;
  const otros = [...(deAntes?.otros ?? []), ...(c.otros ?? [])];
  const seMiro = antes !== null && c.otros !== null && c.busqueda !== "cortada" && c.busqueda !== "demasiados" && deAntes?.sinSaber !== true;
  // Sin una lista que buscar no falta mirar nada.
  const repetida = otros.length > 0 ? true : seMiro || c.sinBuscar !== null ? false : null;
  const p: ParaLeer = { revision, lista: recibo.lista, repetida, tarde: c.busqueda === "tarde" && c.sinBuscar === null, demasiados: c.busqueda === "demasiados", decir, hora };
  const titular = titularDe(p);

  if (entero) {
    $("ev3").replaceChildren(...losSorteos(p, c));
    pintarLista(p);
    pintarComprobaciones(revision);
    $("ev3-mas").replaceChildren(...loDemas(p, c));
  }
  const renglones = renglonesDelEvento(p, c.cierreHallado, deAntes?.otraApertura === true);
  document.getElementById("ev3-dice")?.replaceChildren(...(renglones.length > 0 ? [nodo("ul", { class: "ev3-renglones" }, ...renglones.map((r) => nodo("li", { class: "ev3-renglon" }, r)))] : []));
  document.getElementById("ev3-otros")?.replaceChildren(...losOtros(c, antes, otros));
  // Al final: la cara nueva mira el veredicto y dibuja con todo lo demás ya escrito.
  if (faltaMirar && revision.color === "verde") escribirVeredicto("working", texto("vWorkingKicker"), decir("mirandoT"), [decir("mirandoD")], esDePrueba(recibo.red, revision), [], resumenDe(p));
  else pintarTitular(p, titular, esDePrueba(recibo.red, revision));
  $("btn-compartir").style.display = titular.estado === "bad" ? "none" : "";
  if (!laCaraNueva()) $("btn-compartir").textContent = decir("mandar");
}

function escribirVeredicto(estado: Titular["estado"] | "working", kicker: string, titulo: string, detalle: readonly string[], prueba = false, faltas: readonly string[] = [], resumen = ""): void {
  $("verdict-kicker").textContent = prueba ? `${texto("netTest")}, ${kicker}` : kicker;
  $("verdict-kicker").classList.toggle("marca-prueba", prueba);
  $("verdict-title").textContent = titulo;
  $("verdict-detail").replaceChildren(...(resumen ? [nodo("strong", { class: "ev3-resumen" }, resumen), " "] : []), detalle.join(" "));
  document.getElementById("ev3-falta")?.remove();
  if (faltas.length > 0) {
    $("verdict-detail").after(nodo("div", { id: "ev3-falta", class: "ev3-falta" }, nodo("h2", {}, decir("faltaLista")), nodo("ul", {}, ...faltas.map((f) => nodo("li", {}, f)))));
  }
  $("verdict").className = `verdict ${estado}`;
}

/** El modo sale de la red del contrato oficial, y no de lo que dice el enlace: con uno ajeno no hay modo que nombrar. */
const esDePrueba = (red: string, { problemas }: Revision): boolean => hayModoOficial && red === "testnet" && !problemas.some((x) => x.tipo === "contrato-ajeno");

function pintarTitular(p: ParaLeer, t: Titular, prueba: boolean): void {
  const { revision } = p;
  const kicker = { ok: texto("vVerdictOkKicker"), mal: texto("vVerdictBadKicker"), sigue: decir("kSigue"), ojo: decir("kOjo"), falta: decir("kFalta"), viejo: decir("cViejo") }[t.kicker];
  const conResumen = t.estado !== "bad" && revision.evento !== null;
  // Lo que ninguna comprobación de las tres marcas de la cara nueva cuenta sola (`src/sitio/comprobar.ts`).
  const espera = revision.faltas.some((f) => f.tipo === "esperando");
  const yaHubo = revision.tandas.some((x) => x.elegidas !== null);
  const paraLasMarcas = { esperando: espera && !yaHubo, "espera-uno": espera && yaHubo, otra: p.repetida === true, final: revision.problemas.some((x) => x.paso === 9) };
  $("verdict").dataset.falta = Object.entries(paraLasMarcas).flatMap(([que, si]) => (si ? [que] : [])).join(" ");
  escribirVeredicto(t.estado, kicker, decir(t.titulo), t.detalle, prueba, t.estado === "bad" ? [] : loQueFalta(p), conResumen ? resumenDe(p) : "");
}

/* ------------------------------------------------------------- los sorteos */

/** ¿Alguna tarjeta nombra a quien ganó? Lo dicen el título y el mensaje que se manda. */
let seVeQuienGano = false;

function losSorteos(p: ParaLeer, c: Comprobado): Node[] {
  const tarjetas = tarjetasDe(p);
  seVeQuienGano = tarjetas.some((t) => t.orden !== null || t.premios.some((x) => x.quien !== null));
  const acciones = laCaraNueva() ? [] : [nodo("div", { class: "ev3-acciones" }, $("btn-compartir"), boton(decir("volver"), "ghost", recargarPagina))];
  if (tarjetas.length === 0) return acciones;
  // El día, una sola vez y si alguien de afuera lo confirma: un enlace reenviado puede ser de hace semanas.
  const dia = tarjetas[0]?.sellada ?? null;
  return [
    nodo("h2", { class: "ev3-t" }, decir(seVeQuienGano ? "tGano" : "tTitulo")),
    ...(dia === null ? [] : [nodo("p", { class: "ev3-dia" }, fechaLarga(Number(dia), getLang()))]),
    nodo("ol", { class: "ev3-lista" }, ...tarjetas.map((t) => laTarjeta(t, c))),
    // Lo que es del evento entero. Se escribe aparte porque puede llegar después.
    nodo("div", { id: "ev3-dice" }),
    ...acciones,
  ];
}

/** Cuántas personas de un orden completo se escriben. El puesto de las demás sale al buscarlas en la lista. */
const DEL_ORDEN = 300;

function laTarjeta(t: TarjetaDeSorteo, { recibo }: Comprobado): HTMLElement {
  const sello = recibo.tandas[t.tanda - 1]?.sello ?? recibo.apertura;
  const orden = t.orden === null ? [] : [
    nodo("h4", { class: "ev3-orden-t" }, decir("orden")),
    nodo("ol", { class: "ev3-orden" }, ...t.orden.slice(0, DEL_ORDEN).map((quien, i) => nodo("li", {}, nodo("b", {}, String(i + 1)), " ", quien))),
    ...(t.orden.length > DEL_ORDEN ? [nodo("p", { class: "ev3-nota" }, decir("ordenMas", { n: t.orden.length - DEL_ORDEN }))] : []),
  ];
  const aclara = [decir("sorteo", { n: t.tanda }), decir("aparte")].join(", ");
  const premios = t.premios.map(({ nombre, quien }) =>
    nodo("li", { class: "ev3-premio" }, premio(nombre, getLang()), nodo("span", { class: quien === null ? "ev3-quien nadie" : "ev3-quien" }, quien ?? decir("sinDueno")), nodo("span", { class: "ev3-que" }, nombre)),
  );
  const renglones = t.renglones.map(({ texto: dice, loDijo }) => nodo("li", { class: "ev3-renglon" }, dice, ...(loDijo ? [" ", nodo("small", {}, decir("loDijo"))] : [])));
  const pasos = t.pasos.length === 0 ? [] : [
    nodo("details", { class: "ev3-pasos" },
      nodo("summary", {}, decir("pasos"), nodo("span", { class: "sr-only" }, `, ${decir("sorteo", { n: t.tanda })}`)),
      nodo("ol", {}, ...t.pasos.map((x) => nodo("li", {}, x))),
      nodo("div", { class: "row" },
        ...(t.ronda !== null && t.pasos.length > 1 ? [enlace(decir("verNumero"), roundUrl(Number(t.ronda)), aclara)] : []),
        ...(recibo.red === "testnet" || recibo.red === "mainnet" ? [enlace(decir("verRegistro"), txUrl(sello.hash, recibo.red), aclara)] : []))),
  ];
  return nodo("li", { class: "ev3-sorteo", "data-estado": t.estado },
    nodo("div", { class: "ev3-cab" },
      nodo("h3", {}, decir("sorteo", { n: t.tanda }), ...(t.sellada === null ? [] : [" ", nodo("small", {}, hora(t.sellada))])),
      nodo("p", { class: "ev3-marca" }, decir(t.rotulo))),
    ...(premios.length > 0 ? [nodo("ul", { class: "ev3-premios" }, ...premios)] : []),
    ...orden,
    ...(t.nota === null ? [] : [nodo("p", { class: "ev3-nota" }, t.nota)]),
    ...(renglones.length > 0 ? [nodo("ul", { class: "ev3-renglones" }, ...renglones)] : []),
    ...pasos);
}

/* ---------------------------------------------------------- buscarse en la lista */

/** Cuántos nombres se escriben de entrada. Los demás se encuentran al buscarlos: miles de una vez traban un celular. */
const NOMBRES_A_LA_VISTA = 500;

function pintarLista({ lista, revision }: ParaLeer): void {
  const cabeza = $("v-list-h");
  delete cabeza.dataset.i;
  cabeza.textContent = decir(esLaQueSeCerro(revision) ? "listaBuena" : "listaDelEnlace");
  $("v-count").textContent = contar(cuantasPersonas(lista), "personas", decir);
  // Con la cara nueva, el lugar de su personaje: lo dibuja `sitio/comprobar.ts`, que lo saca de la lista tal como se selló.
  contarLaListaCerrada(() => lista);
  const filas = lista.slice(0, NOMBRES_A_LA_VISTA).map((n, i) => {
    const visible = filaVisible(n, i);
    const cara = laCaraNueva() ? nodo("span", { class: "s-carita", "aria-hidden": "true" }) : nodo("img", { alt: "", loading: "lazy", src: avatar(visible, 44) });
    return nodo("i", { "data-p": String(i + 1) }, cara, visible);
  });
  $("v-names").replaceChildren(...filas, ...(lista.length > filas.length ? [nodo("p", { class: "note" }, decir("masNombres", { n: lista.length - filas.length }))] : []));
  buscarse();
}

function buscarse(): void {
  if (vista.que !== "evento") return;
  const { recibo, revision } = vista.c;
  const campo = $<HTMLInputElement>("v-buscar");
  const salida = $("v-buscar-out");
  for (const i of document.querySelectorAll("#v-names i.match")) i.classList.remove("match");
  if (!campo.value.trim()) return salida.replaceChildren();
  const puestos = buscar(recibo.lista, campo.value);
  for (const p of puestos.slice(0, NOMBRES_A_LA_VISTA)) document.querySelector(`#v-names i[data-p="${p}"]`)?.classList.add("match");
  if (puestos.length === 0) return salida.replaceChildren(texto("buscateNada"));
  const dice = dondeEntro(puestos.map((p) => p - 1), { revision, lista: recibo.lista, repetida: false, tarde: false, decir, hora });
  salida.replaceChildren(...dice.map((d) => nodo("span", { class: "ev3-hallado" }, d)));
}

/* ------------------------------------------------------- lo que se comprobó */

type EstadoDeCheck = "ok" | "bad" | "pending";
/**
 * Cada comprobación con lo que la pone en rojo (los pasos de §13.2) y lo que la deja sin terminar. La lista y quién ganó cuentan también lo
 * que nadie de afuera confirmó: un evento inventado se rehace entero, y no hay con qué compararlo.
 */
const CHECKS: readonly { readonly rotulo: string | ClaveV3; readonly pasos: readonly number[]; readonly faltas: readonly Falta["tipo"][] }[] = [
  { rotulo: "vCheckList", pasos: [4], faltas: [...DE_LA_RED] },
  { rotulo: "vCheckOfficial", pasos: [1], faltas: ["codigo-sin-mirar"] },
  { rotulo: "vCheckChain", pasos: [2, 10], faltas: ["sin-sobre", "sin-hora", "por-dentro", "sin-historial", "sin-rehacer"] },
  { rotulo: "vCheckSealedFirst", pasos: [3], faltas: ["sin-sobre", "sin-hora", "por-dentro", "sin-historial", "sin-rehacer"] },
  { rotulo: "vCheckRound", pasos: [5], faltas: ["sin-firma", "firma-sin-mirar", "esperando", "sin-resultado"] },
  { rotulo: "vCheckWinner", pasos: [6, 7, 8], faltas: ["sin-firma", "firma-sin-mirar", "esperando", "sin-resultado", "sin-programa", ...DE_LA_RED] },
  { rotulo: "chFinal", pasos: [9], faltas: ["sin-cierre"] },
];

function pintarComprobaciones({ problemas, faltas, evento, sinRehacer }: Revision): void {
  // Un rojo corta la cuenta: lo que viene después no se llegó a mirar, y no lleva el visto bueno.
  const primero = Math.min(Infinity, ...problemas.map((x) => x.paso));
  const estado = (pasos: readonly number[], cuales: readonly Falta["tipo"][]): EstadoDeCheck => {
    const delFinal = pasos.includes(9);
    if (problemas.some((x) => pasos.includes(x.paso) || (delFinal && x.parte === "cierre"))) return "bad";
    // El final trae las ausencias del último sorteo, y no cambia la lista.
    const pesa = ({ tipo, parte }: Falta): boolean => cuales.includes(tipo) && !(pasos.includes(4) && parte === "cierre");
    if (faltas.some((f) => pesa(f) || (delFinal && f.parte === "cierre"))) return "pending";
    // Si no se llegó hasta el final, lo que quedó sin mirar no lleva el visto bueno. El contrato no depende de eso.
    if (!pasos.includes(1) && (evento === null || sinRehacer.length > 0 || (delFinal && evento.cerrado === null))) return "pending";
    return problemas.length > 0 && (pasos[0] ?? Infinity) > primero ? "pending" : "ok";
  };
  $("checks").replaceChildren(
    ...CHECKS.map(({ rotulo, pasos, faltas: cuales }) => {
      const como = estado(pasos, cuales);
      // El color y el dibujo no los oye nadie: cómo salió va también escrito.
      const dicho = nodo("span", { class: "sr-only" }, `, ${decir(({ ok: "chOk", bad: "chMal", pending: "chFalta" } as const)[como])}`);
      return nodo("li", { class: `check ${como}` }, nodo("b", {}, rotulo === "chFinal" ? decir("chFinal") : texto(rotulo)), dicho);
    }),
  );
  $("v-hash").textContent = "";
  const sala = evento?.salaProbada && evento.sala !== null ? evento.sala : null;
  $("v-net").textContent = sala === null ? "" : `#${sala}`;
}

/* -------------------------------------------------------------- lo demás */

/** Si la misma lista se usó en otro evento. Cambia cuando termina de mirarse lo de antes. */
function losOtros(c: Comprobado, antes: LoDeAntes | null | "mirando", otros: readonly OtroEvento[]): Node[] {
  if (c.sinBuscar === "ejemplo") return [nodo("h2", {}, decir("otrosT")), nodo("p", {}, decir("otrosEjemplo"))];
  const dice = otros.map((o) =>
    nodo("p", { class: "ev3-renglon" }, decir(o.misma === null ? "otraSinSaber" : o.misma ? "otraMisma" : "otraAjena", { f: fechaYHora(o.hora), num: o.sala === null ? "" : decir("conNumero", { n: String(o.sala) }) })));
  if (antes === "mirando") dice.push(nodo("p", {}, decir("otrosMirando")));
  else if (otros.length === 0 && c.busqueda === "tarde") dice.push(nodo("p", { class: "ev3-renglon" }, decir("otrosTarde")));
  else if (c.busqueda === "demasiados") dice.push(nodo("p", { class: "ev3-renglon" }, decir("otrosMuchos")));
  else if (antes === null || antes.sinSaber || c.otros === null || c.busqueda === "cortada") dice.push(nodo("p", { class: "ev3-renglon" }, decir("otrosMal")));
  else if (otros.length === 0) dice.push(nodo("p", {}, decir("otrosNo")));
  return [nodo("h2", {}, decir("otrosT")), ...dice, nodo("p", { class: "note" }, decir("otrosOrden"))];
}

function loDemas(p: ParaLeer, c: Comprobado): Node[] {
  const { revision } = p;
  const { recibo } = c;
  const hijos: Node[] = [];
  if (revision.color !== "rojo" && revision.evento && c.sinBuscar !== "sin-lista") hijos.push(nodo("div", { id: "ev3-otros", class: "ev3-panel", role: "status" }));
  if (haySalas(recibo.red)) hijos.push(buscadorDeSala(recibo.red, revision.evento?.numero ?? null));
  hijos.push(plegado("limitesT", nodo("ul", {}, ...limitesDe(p).map((l) => nodo("li", {}, l)))), plegado("masDetalle", ...elDetalle(c)));
  return hijos;
}

const plegado = (titulo: ClaveV3, ...hijos: Hijo[]): HTMLElement => nodo("details", { class: "ev3-panel ev3-plegado" }, nodo("summary", {}, decir(titulo)), ...hijos);

/** Los datos exactos, para quien los quiera comparar con otra herramienta. */
function elDetalle({ recibo, revision: { evento, problemas } }: Comprobado): Hijo[] {
  const motivo = ({ paso, tipo, parte, detalle }: Problema): string => decir("dMotivo", { n: paso, x: [tipo, parte, detalle].filter((x) => x !== null && x !== undefined).join(", ") });
  const datos = [
    ...problemas.map(motivo),
    ...(evento ? [decir("dNumero", { x: evento.numero })] : []),
    ...(evento?.salaProbada ? [decir("dSala", { x: String(evento.sala) })] : []),
    decir("dOrganiza", { x: recibo.organiza }),
    decir("dContrato", { x: recibo.contrato }),
  ];
  return [...datos.map((d) => nodo("p", { class: "entity" }, d)), nodo("div", { class: "row" }, enlace(decir("verProtocolo"), "https://github.com/nema1502/tinkazo/blob/main/docs/protocolo-v3.md", decir("aparte")))];
}

/* ------------------------------------------------- buscar por el número de sala */

/** Lo último que se buscó, para no perderlo al repintar. */
let sala: { escrito: string; hallado: SalaBuscada | "mirando" | "falta" | null } = { escrito: "", hallado: null };

function buscadorDeSala(red: string, este: string | null): HTMLElement {
  const campo = nodo("input", { id: "ev3-sala", inputmode: "numeric", autocomplete: "off", maxlength: "20" });
  campo.value = sala.escrito;
  campo.oninput = () => void (sala.escrito = campo.value);
  const salida = nodo("p", { class: "ev3-hallada", role: "status" });
  const escribir = (): void => void (salida.textContent = sala.hallado === null ? "" : loHallado(sala.hallado, este));
  const forma = nodo("form", { class: "ev3-buscar" }, nodo("label", { for: "ev3-sala" }, decir("salaL")), campo, nodo("button", { class: "ghost", type: "submit" }, decir("salaB")));
  forma.onsubmit = async (e) => {
    e.preventDefault();
    // Se puede escribir como se lee en la foto, con el numeral y los puntos.
    const limpio = campo.value.replace(/[#.,\s]/g, "");
    if (!/^[1-9][0-9]{0,18}$/.test(limpio)) {
      sala.hallado = "falta";
      return escribir();
    }
    sala.hallado = "mirando";
    escribir();
    const hallado = await buscarSala(red, BigInt(limpio));
    // Si mientras tanto se buscó otro, el que vale es ese.
    if (campo.value.replace(/[#.,\s]/g, "") !== limpio) return;
    sala.hallado = hallado;
    escribir();
    // La página se pudo haber repintado en otro idioma: el que está a la vista es otro.
    const alaVista = document.querySelector(".ev3-hallada");
    if (alaVista && alaVista !== salida) alaVista.textContent = loHallado(hallado, este);
  };
  escribir();
  return nodo("div", { class: "ev3-panel" }, nodo("h2", {}, decir("salaT")), nodo("p", { class: "note" }, decir("salaD")), forma, salida);
}

function loHallado(h: SalaBuscada | "mirando" | "falta", este: string | null): string {
  if (h === "mirando") return decir("salaMirando");
  if (h === "falta") return decir("salaFalta");
  if (h.que !== "esta") return decir(({ "no-esta": "salaNoEsta", "de-antes": "salaDeAntes", "sin-mirar": "salaMal" } as const)[h.que]);
  const e = h.evento;
  if (e.numero === este) return decir("salaEste");
  const f = fechaYHora(e.abierto);
  const abrio =
    e.sorteos === 0
      ? decir("salaSinSorteos", { f })
      : decir("salaEsta", { f, sorteos: contar(e.sorteos, "sorteos", decir), premios: contar(e.premios, "premios", decir), lineas: contar(e.lineas, "lineas", decir) });
  return [abrio, decir(e.cerrado ? "salaTermino" : "salaSigue"), decir("salaNombres")].join(" ");
}

/** La página abierta sin ningún enlace: se puede buscar el evento por el número de la foto, si en esta red hay eventos. */
export function ofrecerLaSala(): void {
  if (!haySalas(network.name) || document.getElementById("ev3-mas")) return;
  const caja = nodo("section", { id: "ev3-mas", class: "ev3 ev3-mas" });
  (laCaraNueva() ?? $("verdict")).after(caja);
  const poner = (): void => caja.replaceChildren(buscadorDeSala(network.name, null));
  poner();
  onLangChange(poner);
}

/* ------------------------------------------------------------------- mandar */

/** Lo que se espera el corto después del toque. El navegador de una compu deja abrir la pestaña un rato después, y no mucho. */
const GRACIA_MS = 800;

/**
 * El corto, si se llegó con uno o si ya se armó. Si no, en la compu se lo espera un momento: ahí el mensaje va en una dirección, y con
 * miles de letras puede no abrir. En el celular no se espera, porque el teléfono solo abre su menú durante el toque.
 */
async function elQueSeManda(): Promise<string> {
  const ya = cortoGuardado(elEnlace);
  if (ya || esCelular()) return ya?.corto ?? elEnlace;
  return (await enlaceParaElQr(elEnlace, acortar(elEnlace), GRACIA_MS)).ahora;
}

async function mandarElEnlace(): Promise<void> {
  const como = await mandarTexto(decir(seVeQuienGano ? "mensaje" : "mensajeSinNadie", { enlace: await elQueSeManda() }));
  if (como !== "copy" && como !== null) return;
  document.getElementById("ev3-aviso")?.remove();
  const aviso = nodo("p", { id: "ev3-aviso", class: "note", role: "status" });
  $("btn-compartir").parentElement?.append(aviso);
  // Un momento después: el lector de pantalla anuncia lo que cambia en una región, y no una que nace escrita.
  setTimeout(() => (aviso.textContent = decir(como === "copy" ? "copiado" : "noSeMando")), 100);
}
