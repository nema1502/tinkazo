import { esc } from "../dom";
import { LEGIBLE } from "../games/pixi/letra";
import { T, getLang, t } from "../i18n";
import { modesVisible } from "../modos/bandera";
import { isTurnOrder, turnOrder } from "../modos/turnos";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { esListaDeEquipos, etiquetaDe } from "../equipos/etiquetas";
import { app, avatar, currentPace, type Frozen } from "../state";
import { sinGrabar } from "../ensayo-modo";
import { acortar, acortarEspectador, enlaceParaElQr, type Corto } from "../enlace-corto";
import { REESCRIBIR_HASTA_MS, anotarQrMostrado, delSello, escriturasQueQuedan, type EnlaceMostrado } from "./espectadores-de-la-sala";
import { pintarQrDelComprobante } from "./qr";
import { claveDelSello, sinSelloAhora } from "./sin-sello-textos";
// El enlace del espectador exige un sorteo sellado en un contrato oficial (espectador-enlace.ts): se arma con datosDeLaEspera.
import { datosDeLaEspera, versionDe, type DatosEspectador } from "./espectador-enlace";
import { sorteoDeCampana } from "./sorteo-de-campana";
import { network } from "../stellar/config";
import { hechoConTinkazo, piezaEnGrande } from "./logo-sorteo";
import { LOGO_EN_TARJETA, PISO_EN_TARJETA } from "../logo-lugares";
import { premioDeLugarEn } from "./lugares-de-meta";
import { lugaresVistos } from "./orden-de-premios";
import { marcarSiguienteEnGrande } from "./siguiente-en-grande";

/**
 * Lo que el QR espera al enlace corto antes de salir con el largo. Si el corto
 * llega después, el QR cambia a él: es el que se lee desde el fondo.
 */
const ESPERA_CORTO_MS = 2_000;

/** Hasta cuántos ganadores salen cada uno con su cara; con más, una lista de renglones cortos (ver `mostrarResultado`). */
export const MAX_CON_CARA = 12;

/**
 * El resultado en grande, para el proyector: quién salió, qué se lleva, y el
 * QR del comprobante para que la sala lo compruebe desde el celular. Sin el
 * resto de la página alrededor, en pantalla completa si el navegador deja.
 *
 * Es el momento en que la sala saca el celular: el QR tiene que leerse desde
 * el fondo, así que es lo segundo más grande después del nombre. Con
 * `corto`, el QR lleva el enlace corto (enlace-corto.ts): de menos de cuarenta módulos por
 * lado y no de más de cien, se lee desde las sillas. El QR no lo espera más de
 * dos segundos (`ESPERA_CORTO_MS`): si no llegó, sale con el largo de siempre y
 * cambia al corto cuando llega; si el servicio no contesta, queda el largo.
 *
 * La abre el botón "Mostrar en grande" y, desde el 21 de octubre de 2026, el
 * final del show cuando el sorteo arrancó desde la espera en grande (`draw.ts`):
 * ahí el enlace llega después (el comprobante se arma aparte) y el QR aparece
 * cuando está. Las dos con el enlace corto, salvo en la demo: desde ese día
 * mostrar en grande arme el corto, y el final del show desde la
 * espera es mostrarlo en grande. `volverA` es lo que queda con el foco
 * al cerrar, que es lo que sigue en la página: "Siguiente premio" si quedan
 * lugares de este sorteo o, si ya salieron todos, "Compartir el resultado", con
 * "Otro premio" al lado. Acá van los mismos botones. Salir de la pantalla
 * completa también la cierra, como a la espera: Escape la suelta el navegador
 * sin avisarle a la página, y quedaba la vista en grande dentro de la ventana.
 */
export async function mostrarResultado(enlace: string | Promise<string>, op: { corto?: boolean; volverA?: HTMLElement } = {}): Promise<void> {
  const { frozen, drawn } = app;
  if (!frozen || !drawn || document.querySelector(".pantalla")) return;
  const premio = frozen.prize;
  // Lo que se lleva el ganador `k`: con un premio por lugar, el de su lugar, como en la página (`resultado-ganadores.ts`).
  // Sin lugares (un premio único, un sorteo de antes), el sellado entero, el mismo para todos, como siempre.
  const premioDe = (k: number): string => premioDeLugarEn(premio, k + 1) ?? premio;
  // Con lugares no hay un premio para todos: «Se llevan» de arriba anunciaba los de los lugares que todavía no se jugaron.
  const porLugar = premioDeLugarEn(premio, 1) !== null;
  // Con los lugares de a uno (`revelados`, draw.ts), solo los que la sala ya vio en su show: los que siguen tienen el
  // suyo con Siguiente premio, y mostrarlos acá contaba el final antes de jugarlo. Sin progresión, todos. Con premios
  // distintos se ven del último al primero (issue #630): `lugares` dice el lugar de verdad de cada uno.
  const lugares = lugaresVistos(drawn.winners.length, drawn.revelados, premio);
  const ganadores = lugares.map((k) => drawn.winners[k] as number);
  /** El lugar (desde cero) del renglón o la tarjeta `j` de esta pantalla. */
  const lugarDe = (j: number): number => lugares[j] ?? j;
  const n = ganadores.length;
  const faltan = n < drawn.winners.length;
  const varios = n > 1;
  // Con varios, el premio va una vez, arriba de las tarjetas, y cada tarjeta
  // lleva su número: repetido en cada una, partía los nombres y no entraban
  // todos (revisiones del 16 de octubre de 2026). Con más de cinco, en dos
  // columnas. Hasta el 22 de octubre de 2026 ese premio iba solo en la
  // calcomanía de arriba, en 11 px, y desde el fondo de la sala se leían los
  // nombres pero no qué se llevaban (evaluación de la subida 2, hallazgo 7):
  // ahora va en su propia línea, "Se llevan: …", con la letra de los nombres. Con un premio por lugar no hay uno para
  // todos: cada tarjeta lleva el de su lugar y esa línea no va.
  const muchos = n > 5;
  // Con más de doce, las tarjetas con cara no entran ni en dos columnas (cien tarjetas son diez pantallas): una lista
  // de renglones cortos, número y nombre, en tantas columnas como entren, con la letra más grande que deje todos a la vista.
  // Un orden de turnos (`isTurnOrder`) va siempre en lista, con «Turno 1 ... Turno N» desde el primero, sin «Se llevan» ni
  // caras: lo que se lee desde el fondo es el orden.
  const turnos = isTurnOrder(frozen.names.length, n, premio);
  const lista = n > MAX_CON_CARA || turnos;
  // Un sorteo que se cuenta por persona muestra a la persona, sin el sufijo de la línea sellada, como el
  // resultado: la misma lectura que la cuenta (`seCuentaPorPersona`). Sin ella, cada línea tal cual se selló.
  const mostrar = (linea: string): string => (seCuentaPorPersona(frozen.names, modesVisible()) ? nombreDePersona(linea) : linea);
  // Los nombres en el orden del sorteo, tal cual salieron (`turnOrder`): la sala lee este arreglo, y cada renglón
  // pasa una sola vez por `mostrar`. Sin la lectura por persona (`seCuentaPorPersona`) cada línea queda tal cual se
  // selló, como en el resultado y la verificación.
  const orden = turnOrder(frozen.names, ganadores);
  // Un sorteo que se siguió sin sello no promete lo que no se puede comprobar: ni "comprobalo vos" ni "nadie eligió".
  const sinSello = sinSelloAhora(frozen);
  // Entre cuántos salió, en una línea chica debajo de los nombres: la misma cuenta y la misma palabra que la foto
  // (`compartir.ts`): personas, equipos o participaciones. Un orden de turnos no la lleva, como tampoco la lleva su foto.
  const entre = turnos ? "" : entreCuantos(frozen.names, ganadores.map((i) => frozen.names[i] ?? ""));

  // Lo que sigue, con los mismos botones de la página y su texto: Siguiente premio, o Compartir con Otro premio al lado.
  const aLaVista = (el: HTMLElement | null | undefined): HTMLElement | null => (el && el.offsetParent !== null ? el : null);
  const textoDe = (el: HTMLElement | null): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const compartir = op.volverA?.id === "btn-proof" ? aLaVista(op.volverA) : null;
  const sig = op.volverA?.id === "btn-again-sin" ? aLaVista(op.volverA) : compartir ? aLaVista(document.getElementById("btn-again-sin")) : null;
  const siguiente = textoDe(sig);

  const back = document.createElement("div");
  back.className = `sala pantalla${varios ? " varios" : ""}${muchos ? " muchos" : ""}${lista ? " lista" : ""}${turnos ? " turnos" : ""}`;
  back.setAttribute("role", "dialog");
  back.setAttribute("aria-modal", "true");
  back.setAttribute("aria-label", t("pantallaT"));
  back.tabIndex = -1;
  back.innerHTML =
    `<div class="sala-top"><span class="sticker">${esc(t("pantallaT"))}</span>` +
    // El QR del espectador (ui/espectador.ts): quien llegó tarde escanea y ve el mismo show.
    // Solo en un sorteo real, como el QR de la espera: la demo y el ensayo no comparten nada.
    // Con el último lugar ya a la vista no queda nada que ver en vivo: un solo QR, el de comprobar, y este va a Más (draw.ts).
    (!sinGrabar() && faltan ? `<button class="ghost" type="button" data-espectador data-ico="celular">${esc(t("espQrBoton"))}</button>` : "") +
    // Lo que sigue, a un toque desde la sala. Uno solo es el grande.
    (compartir ? `<button class="primary pantalla-sig" type="button" data-compartir data-ico="compartir">${esc(textoDe(compartir))}</button>` : "") +
    (siguiente ? `<button class="${compartir ? "ghost" : "primary pantalla-sig"}" type="button" data-siguiente data-ico="regalo">${esc(siguiente)}</button>` : "") +
    `<button class="ghost" type="button" data-cerrar data-ico="cerrar">${esc(t("salaCerrar"))}</button></div>` +
    `<div class="pantalla-body">` +
    `<div class="pantalla-ganadores">` +
    (turnos
      ? `<p class="pantalla-llevan" data-i="turnsResultTitle">${esc(t("turnsResultTitle"))}</p>`
      : varios && premio && !porLugar
        ? `<p class="pantalla-llevan">${esc(t("pantallaLlevan"))} <b>${esc(premio)}</b></p>`
        : "") +
    (lista
      ? `<ol class="pantalla-lista">${orden
          .map((nombre, j) => {
            const k = lugarDe(j);
            const num = turnos ? `<span data-i="turnsWord">${esc(t("turnsWord"))}</span> ${k + 1}` : `#${k + 1}`;
            // Con un premio por lugar, el de cada renglón va al lado del nombre, en su propio elemento.
            const suyo = porLugar && !turnos ? premioDe(k) : "";
            const lleva = suyo ? `<span class="pantalla-fila-premio">${esc(suyo)}</span>` : "";
            return (
              `<li class="pantalla-fila"><span class="pantalla-num" aria-hidden="true">${num}</span>` +
              `<span class="pantalla-nombre">${esc(mostrar(etiquetaDe(nombre)))}</span>${lleva}</li>`
            );
          })
          .join("")}</ol>`
      : ganadores
          .map((i, j) => {
            const k = lugarDe(j);
            // Con equipos con cupón, la sala lee el nombre del equipo y no 56 letras de una cuenta.
            const nombre = mostrar(etiquetaDe(frozen.names[i] ?? ""));
            const suyo = premioDe(k);
            // Con varios y un premio por lugar, cada tarjeta dice su lugar y lo que se lleva («2.º premio: Termo»). Con un premio
            // para todos, o en un lugar sin premio escrito, solo su número, como siempre.
            const lugar = varios && porLugar && suyo ? `${esc(T[getLang()].prizeLugar(k + 1))}: ${esc(suyo)}` : "";
            const pie = lugar || (varios ? `#${k + 1}` : suyo ? `${esc(t("winsPrize"))} ${esc(suyo)}` : "");
            // El pie del lugar se lee como texto, con la letra del premio de un solo ganador: la de máquina es para «#1».
            const clase = lugar ? "pantalla-premio por-lugar" : "pantalla-premio";
            return (
              `<div class="pantalla-ganador"><img src="${avatar(nombre, 160)}" alt="" />` +
              `<div><p class="pantalla-nombre">${esc(nombre)}</p>${pie ? `<p class="${clase}">${pie}</p>` : ""}</div></div>`
            );
          })
          .join("")) +
    (entre ? `<p class="pantalla-entre">${esc(entre)}</p>` : "") +
    `</div>` +
    qrDeComprobar(faltan, sinSello) +
    `</div>` +
    `<p class="sala-pie${sinSello ? " sin-sello" : ""}">${esc(t(sinSello ? "redSinSelloEtiqueta" : turnos ? "turnsPie" : varios ? "imgPieVarios" : "pantallaPie"))}</p>` +
    `<p class="pantalla-grab" hidden></p>`;
  document.body.appendChild(back);

  const img = back.querySelector<HTMLImageElement>(".pantalla-qr img");
  // El lugar del QR sale del tamaño de ahora: al enchufar un proyector o salir de la pantalla completa, primero cede él y
  // después se busca la letra. Calculado una sola vez al abrir, en una ventana más baja el QR no entraba y el nombre de quien
  // ganó caía a la letra mínima.
  let lado = 0;
  let ultimo = "";
  // El logo de la comunidad. Con un solo ganador va adentro de su tarjeta amarilla, en su propio renglón arriba del nombre:
  // es el momento que se fotografía, y ahí lo ve la foto de cada uno (docs/ux.md, "Dónde va"). Hecho con Tinkazo queda solo
  // arriba a la izquierda, con la llama. Con varios, el logo va arriba a la izquierda con su Hecho con, como en el show: una
  // tarjeta por persona no lo repite. Va por DOM y no por `innerHTML`, y al abrirse vuelve a medir. En la tarjeta un cuadrado
  // mide 0,9 de la letra del nombre (`LOGO_EN_TARJETA`), con un piso de 96 a 1920 x 1080 (`PISO_EN_TARJETA`). Afuera, 0,8.
  const tarjeta = !lista && !varios ? back.querySelector<HTMLElement>(".pantalla-ganador > div") : null;
  const nombre = (): Element => back.querySelector(".pantalla-nombre") ?? back.querySelector(".pantalla-ganadores") ?? back;
  const letraDelNombre = (): number => parseFloat(getComputedStyle(nombre()).fontSize) || 64;
  // En un celular, el logo usa el lugar de Ganó en el celular: medido a 390 de ancho y no achicado desde 1920. Con un ganador
  // va en su tarjeta, y con varios arriba con su Hecho con: achicado desde 1920 un cuadrado quedaba de 24 px y la firma, con
  // su piso de 14 px, salía más grande que el logo.
  // Si el logo no se puede abrir (un archivo que este navegador ya no decodifica), la pieza se quita sola y con ella se van
  // su renglón de la tarjeta y Hecho con suelto: la pantalla queda como sin logo, nunca con un hueco ni una firma sola.
  const alrededor: Element[] = [];
  const logo = piezaEnGrande(innerWidth <= 700 ? "ganoCel" : "gano", () => requestAnimationFrame(ajustar), {
    tope: () =>
      tarjeta
        ? Math.max(28, innerWidth <= 700 ? 0 : PISO_EN_TARJETA * Math.min(innerWidth / 1920, innerHeight / 1080), LOGO_EN_TARJETA * letraDelNombre())
        : Math.max(32, 0.8 * letraDelNombre()),
    enTarjeta: !!tarjeta,
    alFallar: () => {
      for (const e of alrededor.splice(0)) e.remove();
      requestAnimationFrame(ajustar);
    },
  });
  if (logo && tarjeta) {
    const marca = document.createElement("div");
    marca.className = "pantalla-marca";
    marca.append(logo);
    tarjeta.prepend(marca);
    const firma = hechoConTinkazo();
    back.querySelector(".sala-top")?.prepend(firma);
    alrededor.push(marca, firma);
  } else if (logo) back.querySelector(".sala-top")?.prepend(logo);
  const ajustar = (): void => {
    const antes = lado;
    lado = ladoDelQr(n, innerWidth, innerHeight);
    back.style.setProperty("--qr-lado", `${lado}px`);
    encajar(back, n);
    // El logo se mide con la letra del nombre, y al medirse cambia el alto de su renglón: la letra se vuelve a buscar con el
    // logo ya puesto, y el logo se mide otra vez con esa letra.
    if (logo?.medir) {
      logo.medir();
      encajar(back, n);
      logo.medir();
    }
    // Se vuelve a dibujar a su medida, con módulos enteros: achicado por el navegador se lee peor.
    if (ultimo && img && lado !== antes) void pintarQrDelComprobante(img, ultimo, lado).then(() => back.isConnected && encajar(back, n));
  };
  ajustar();
  // Al pasar a pantalla completa cambia el tamaño: se vuelve a medir.
  addEventListener("resize", ajustar);

  let cerrada = false;
  const grabacion = seguirLaGrabacion(back, ajustar);
  /** `soltar`: sale de la pantalla completa. Siguiente premio la deja puesta para el show que sigue. */
  const cerrar = (soltar = true): void => {
    if (cerrada) return;
    cerrada = true;
    back.remove();
    grabacion.soltar();
    document.removeEventListener("tinkazo:comprobante", alComprobante);
    removeEventListener("keydown", tecla);
    removeEventListener("resize", ajustar);
    document.removeEventListener("fullscreenchange", pantalla);
    if (soltar && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    // A lo que sigue, a la vista si hacía falta; sin eso, al botón que la abrió.
    if (op.volverA && op.volverA.offsetParent !== null) op.volverA.focus();
    else document.getElementById("btn-grande")?.focus({ preventScroll: true });
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape") cerrar();
  };
  let estuvo = !!document.fullscreenElement;
  const pantalla = (): void => {
    if (document.fullscreenElement) estuvo = true;
    else if (estuvo) cerrar();
  };
  addEventListener("keydown", tecla);
  document.addEventListener("fullscreenchange", pantalla);
  back.querySelector<HTMLButtonElement>("[data-cerrar]")?.addEventListener("click", () => cerrar());
  for (const [marca, real] of [["[data-siguiente]", sig], ["[data-compartir]", compartir]] as const) {
    back.querySelector<HTMLButtonElement>(marca)?.addEventListener("click", () => {
      // Siguiente premio con lugares por mostrar: el show que sigue termina otra vez en grande y la pantalla completa no se
      // suelta entre uno y otro (issue #630).
      const otroEnGrande = marca === "[data-siguiente]" && faltan && !!real;
      if (otroEnGrande) marcarSiguienteEnGrande();
      cerrar(!otroEnGrande);
      real?.click();
    });
  }
  // El mismo panel de QR que la espera: con la ronda ya nacida, el espectador arranca el show enseguida.
  // TODO(merge-115): en guido/final este botón armaba el enlace con la ronda y la lista; al integrar el
  // espectador de origin/main, el enlace exige un sorteo sellado en un contrato oficial (datosDelEnlace lo
  // rechaza sin eso), así que se arma con datosDeLaEspera: sin sello no hay QR, como en la espera.
  back.querySelector<HTMLButtonElement>("[data-espectador]")?.addEventListener("click", abrirQrDelEspectador);
  // El foco va a la ventana y no a Cerrar: con el marco del foco, Cerrar pesaba más que quien ganó. El teclado sigue desde acá.
  back.focus({ preventScroll: true });
  // Se pide con el clic todavía fresco: pasado ese momento, el navegador la niega.
  // Desde el show ya está puesta (la heredó de la espera) y no se pide.
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => undefined);

  // El comprobante se arma aparte después del sorteo: si todavía no está, el
  // cartel sale sin QR y no se queda esperando. Su lado lo da `ladoDelQr`:
  // grande, pero después del nombre de quien ganó.
  /** Cada QR que se pinta lleva su vuelta: si llega otro comprobante mientras tanto, el viejo ya no se pinta encima. */
  let vuelta = 0;
  const sigue = (mia: number): boolean => mia === vuelta && !cerrada && back.isConnected && !grabacion.enDuda();
  const pintarQr = async (link: string, primero: boolean): Promise<void> => {
    const mia = ++vuelta;
    const { ahora, despues } = await enlaceParaElQr(link, link && op.corto && !cerrada ? acortar(link) : null, ESPERA_CORTO_MS);
    // Si se cerró mientras llegaba el comprobante o salía el corto, no hay nada que pintar.
    if (!sigue(mia)) return;
    const listo = ahora && img ? await pintarQrDelComprobante(img, ahora, lado) : false;
    if (listo) ultimo = ahora;
    if (!listo && primero) back.querySelector(".pantalla-qr")?.remove();
    ajustar();
    if (!listo || !img) return;
    // El corto que llegó tarde reemplaza al largo.
    const corto = await despues;
    if (corto && sigue(mia) && (await pintarQrDelComprobante(img, corto, lado))) {
      ultimo = corto;
      ajustar();
    }
  };
  // Cuando el sorteo termina de guardarse, el comprobante suma el enlace del sorteo grabado (`draw.ts`): el QR pasa a
  // ese. Hasta el 16 de noviembre de 2026 la pantalla grande se quedaba con el de antes de guardar.
  alComprobante = (e: Event): void => {
    const nuevo = (e as CustomEvent<string>).detail;
    if (nuevo && img?.isConnected && !cerrada) void pintarQr(nuevo, false);
    // Sin el lugar del QR, el corto del comprobante nuevo se prepara igual: el último lugar lo encuentra listo.
    else if (nuevo && !img && faltan && op.corto && !cerrada && back.isConnected) void acortar(nuevo);
  };
  document.addEventListener("tinkazo:comprobante", alComprobante);
  const link = await Promise.resolve(enlace).catch(() => "");
  // Sin el lugar del QR (quedan lugares por mostrar) no hay nada que pintar, pero el corto se pide igual: el comprobante
  // es el mismo en todos los lugares, y la pantalla del último lo encuentra ya hecho (`enlaceParaElQr`). Sin pedirlo acá,
  // con el wifi lento el QR del premio mayor salía tarde y con el enlace largo, que no se lee desde las sillas (issue #641).
  if (vuelta === 0 && img) await pintarQr(link, true);
  else if (!img && faltan && link && op.corto && !cerrada) void acortar(link);
}

/**
 * El lugar del QR de comprobar en la pantalla grande. El comprobante nombra a todos los ganadores: mientras quedan lugares
 * que la sala no vio (`faltan`), no va (issue #641), como el QR de la página y Compartir (`draw.ts`). Vuelve con el último
 * lugar, que abre la pantalla grande otra vez.
 */
function qrDeComprobar(faltan: boolean, sinSello: boolean): string {
  if (faltan) return "";
  return `<aside class="pantalla-qr"><img alt="" /><p>${esc(t(claveDelSello("qrEnGrande", sinSello)))}</p><p class="mono">tinkazo.app</p></aside>`;
}

/**
 * El lado del QR de comprobar, en px. En el celular parado es el 70 % del ancho: es el QR con el que la sala comprueba el
 * sorteo, y con un comprobante de muchos nombres (más de cien módulos por lado) achicarlo deja módulos que la cámara no
 * separa. En el celular acostado y en el proyector el nombre es lo primero: el QR queda en un tercio del alto o menos de la
 * mitad, para que la letra la decida el nombre y no él.
 */
export function ladoDelQr(ganadores: number, ancho: number, alto: number): number {
  if (ancho <= 700 && alto >= ancho) return Math.round(ancho * 0.7);
  // El marco y la línea de debajo suman unos 70 px: el QR entero queda en un tercio del alto.
  if (ancho <= 700) return Math.round(Math.max(110, Math.min(ancho * 0.56, alto / 3 - 70)));
  const parte = ganadores > 5 ? 0.4 : ganadores > 1 ? 0.43 : 0.46;
  return Math.round(Math.min(alto * parte, ancho * 0.28));
}

/**
 * El QR del espectador, con la ronda ya nacida: quien llegó tarde escanea y ve el mismo show. Solo con un sorteo sellado en un
 * contrato oficial (`datosDeLaEspera`): sin eso no hay enlace. Lo abren la pantalla grande, mientras faltan lugares, y Más,
 * siempre con el resultado ya a la vista.
 */
export function abrirQrDelEspectador(): void {
  // El de la noche (`juntos/`), si ya está: el mismo que se mandó y que se mostró al principio. Acá no nace: el sorteo ya salió,
  // el QR de este sorteo lo trae hecho, y el panel abre en el acto sin esperar al servicio. Tampoco va si quedó atrasado: el
  // de este sorteo trae el resultado adentro, y abre aunque la sala no haya podido escribir.
  void import("../juntos/sala")
    .then(async (m) => (m.sePuedeSeguir() && m.enlaceDeLaNoche() && m.cuentaLoDeAhora() ? (await import("../juntos/invitar")).invitarAMirar() : abrirQrDelSorteo()))
    .catch(() => abrirQrDelSorteo());
}

/** El QR de este sorteo solo: el de siempre, cuando no hay enlace de la noche. */
export function abrirQrDelSorteo(): void {
  const f = app.frozen;
  const d = app.drawn;
  if (!f || !d) return;
  const datos = datosDeLaEspera(f, {
    juego: d.juego ?? app.game,
    ritmo: currentPace(),
    premios: d.winners.length,
    red: network.name,
    contrato: network.contractId,
    // Una campaña muestra todos sus premios en un solo show: el celular también los encadena (como en la espera).
    unShow: sorteoDeCampana(f.raffleId, f.listHash),
  });
  if (!datos) return;
  // Este QR sale del resultado: la sala ya mostró quién gana. Si el sorteo todavía no quedó guardado (con la billetera propia
  // espera el toque de Guardar el sorteo), lleva la marca de la sala (`corona-de-la-sala.ts`): el celular que lo escanea
  // suelta su final al ver el sello de esta lista, sin esperar ese toque sin tope (issue 573).
  if (d.guardado !== true) datos.f = 1;
  // Con los premios de a uno, los lugares que la sala ya mostró: el celular no muestra ninguno más (issue 627).
  // Sin la progresión de a uno, la sala ya mostró todos: sin la marca, el celular también los muestra.
  if (d.revelados !== undefined) datos.l = Math.min(Math.max(1, d.revelados), datos.w);
  else delete datos.l;
  // Mientras falten lugares, el QR lleva un enlace que la sala reescribe con cada lugar (`seguirLosLugares`): así quien
  // llega tarde también ve los que siguen. Con todos a la vista, el corto de siempre.
  const faltan = d.revelados !== undefined && d.revelados < d.winners.length;
  void import("./espectador").then((m) => {
    const enlace = m.enlaceEspectador(datos);
    m.abrirPanelQrEspectador(enlace, faltan ? enlaceQueSigueALaSala(f, datos, enlace) : undefined);
  });
}

/** Lo que le tiene que quedar de vida a un enlace del QR tardío para volver a usarlo: rato para escribir los lugares que faltan. */
const VIDA_QUE_QUEDA_MS = 60 * 60_000;

/** Un enlace que armó este QR y que la sala todavía puede reescribir con los lugares que faltan. */
const sigueVigente = (e: EnlaceMostrado, ahora: number): boolean =>
  e.cambia && escriturasQueQuedan(e) > 0 && e.desde !== undefined && ahora - e.desde < REESCRIBIR_HASTA_MS - VIDA_QUE_QUEDA_MS;

/**
 * El enlace corto que la sala reescribe con cada lugar, para el QR de quien llega tarde con lugares por mostrar. Si este
 * QR ya armó uno para este sello, que se puede reescribir, al que le quedan escrituras y que el servicio todavía deja
 * cambiar un buen rato, ese: nació con la marca de que la sala ya mostró quién gana si hacía falta, y lleva los lugares
 * que la sala escribió después. Los de la espera no se usan: no se sabe cuándo nacieron ni si la sala pudo marcarlos. Si
 * no, uno nuevo que pueda cambiar, con los datos de ahora, anotado con los demás (`anotarQrMostrado`), así
 * `seguirLosLugares` también lo reescribe. Si el servicio no lo deja cambiar, el celular que lo escanea se queda con los
 * lugares de ahora y ofrece verlos todos (`espectador.ts`). Nunca lanza.
 */
export async function enlaceQueSigueALaSala(f: Frozen, datos: DatosEspectador, largo: string): Promise<Corto | null> {
  const ahora = Date.now();
  const ya = [...(delSello(f)?.enlaces ?? [])].reverse().find((e) => sigueVigente(e, ahora));
  if (ya) return { corto: `${location.origin}/c/${ya.id}#${ya.clave}`, id: ya.id, borrar: ya.permiso };
  const nuevo = await acortarEspectador(largo).catch(() => null);
  if (nuevo?.cambia) {
    anotarQrMostrado(f, datos.g, datos.p, {
      id: nuevo.id,
      clave: nuevo.clave,
      permiso: nuevo.borrar,
      cambia: true,
      version: nuevo.version,
      largo: nuevo.largo,
      n: nuevo.n,
      v: versionDe(datos),
      desde: ahora,
      ...(datos.f === 1 ? { f: 1 as const } : {}),
    });
  }
  return nuevo;
}

/**
 * Los estados de la grabación cuyo motivo y botón van en la página y no en grande (`seguirLaGrabacion`): no se pudo
 * guardar (`error`), lo que sigue no es guardar (`recuperar`), el motivo espera a que se cierre (`en-la-pagina`, `draw.ts`),
 * falta aprobarlo en la billetera propia (`aprobar`) o ahora está entrada otra cuenta que la que sorteó (`otra-cuenta`).
 */
const ESPERAN_A_LA_PAGINA: ReadonlySet<string> = new Set(["error", "recuperar", "en-la-pagina", "aprobar", "otra-cuenta"]);

/** El QR de la pantalla grande que está abierta escucha los comprobantes nuevos (`mostrarResultado`). */
let alComprobante: (e: Event) => void = () => undefined;

/**
 * El sorteo se graba aparte del show (`draw.ts`), y la línea que dice cómo va (`#grab-estado`) queda tapada por la
 * pantalla grande. Esta la repite abajo, discreta: guardando, guardado o por guardar (`pendiente`: el servicio o la red no
 * contestaron y la página vuelve a probar sola). Mientras se guarda, el motivo de cada reintento (la red no contestó, intento
 * i de n) queda en la página: acá sigue diciendo solo que se está guardando.
 *
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9, issue 573): si no se pudo guardar, si lo que sigue no es
 * guardar (el sorteo ya estaba grabado, o hay que volver a preparar la lista), si falta aprobarlo en la billetera propia o
 * si ahora está entrada otra cuenta que la que sorteó, la línea dice con calma que el ganador no cambia y que lo que falta
 * se hace en la página, al cerrar. Sin alerta, sin el motivo y sin Guardar el sorteo encima de quien ganó: eso va en la
 * página. Hasta el 18 de diciembre de 2026 salían acá, con alerta y con el botón.
 *
 * Lo único que sigue como alerta es que lo guardado no coincida con lo que se ve, y el QR se va: ese resultado no se
 * comparte hasta revisarlo. Sin sorteo grabado (sin sello, la demo) no se ve nada.
 */
function seguirLaGrabacion(back: HTMLElement, ajustar: () => void): { soltar: () => void; enDuda: () => boolean } {
  const grab = document.getElementById("grab-estado");
  const linea = back.querySelector<HTMLElement>(".pantalla-grab");
  const enDuda = (): boolean => grab?.dataset.grabacion === "no-coincide";
  if (!grab || !linea) return { soltar: () => undefined, enDuda };
  const pintar = (): void => {
    const estado = grab.dataset.grabacion;
    const visible = !!estado && grab.style.display !== "none";
    linea.hidden = !visible;
    if (!visible || !estado) {
      linea.replaceChildren();
      return;
    }
    // Lo que falta se hace en la página, al cerrar: la línea lo dice con calma y sin el motivo.
    const enLaPagina = ESPERAN_A_LA_PAGINA.has(estado);
    linea.dataset.grabacion = enLaPagina ? "en-la-pagina" : estado;
    linea.setAttribute("role", estado === "no-coincide" ? "alert" : "status");
    // El texto de la línea, sin el enlace al registro ni los botones de la página: eso se usa desde la página.
    const texto = enLaPagina
      ? t("grabEnLaPagina")
      : estado === "guardando" && grab.dataset.reintento === "1"
        ? t("grabGuardando")
        : [...grab.childNodes]
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent ?? "")
            .join("")
            .replace(/\s+/g, " ")
            .trim();
    // Lo mismo que ya dice no se vuelve a escribir: un lector de pantalla lo leería otra vez en cada reintento.
    if (linea.textContent !== texto) {
      const parrafo = document.createElement("span");
      parrafo.textContent = texto;
      linea.replaceChildren(parrafo);
    }
    if (estado === "no-coincide") back.querySelector(".pantalla-qr")?.remove();
    ajustar();
  };
  pintar();
  const mira = new MutationObserver(pintar);
  mira.observe(grab, { attributes: true, attributeFilter: ["data-grabacion", "data-reintento", "style"], childList: true, characterData: true, subtree: true });
  return { soltar: () => mira.disconnect(), enDuda };
}

/**
 * «Salió entre 18 personas»: la línea de la foto del sorteo (`fotoDeSorteo`, en `compartir.ts`), con la misma regla.
 * Con varias participaciones por persona dice las dos cuentas; con una lista de equipos, equipos. `nombres` es la lista
 * sellada entera y `salieron`, las líneas de quienes ya salieron (con varias participaciones, una persona cuenta una vez).
 */
export function entreCuantos(nombres: readonly string[], salieron: readonly string[]): string {
  const porPersona = seCuentaPorPersona(nombres, modesVisible());
  const { personas } = contarPersonas(nombres, porPersona);
  const total = nombres.length;
  const part = personas !== total;
  const quienes = part ? new Set(salieron.map(nombreDePersona)).size : salieron.length;
  const varios = quienes > 1;
  const equipos = !part && esListaDeEquipos(nombres);
  const clave = varios
    ? part ? "fotoEntreVariosPart" : equipos ? "fotoEntreVariosEquipos" : "fotoEntreVarios"
    : part ? "fotoEntreUnoPart" : equipos ? "fotoEntreUnoEquipos" : "fotoEntreUno";
  const datos: Record<string, number> = { n: total, k: personas };
  return t(clave).replace(/\{(\w+)\}/g, (marca, k: string) => (k in datos ? String(datos[k]) : marca));
}

/**
 * La letra de los nombres: la más grande con la que entran todos sin partir
 * una palabra a la mitad y sin salirse de la pantalla. Con tamaños fijos, a
 * 1280 × 720 no entraban cuatro ganadores con nombres largos y un apellido
 * se partía en "Gutiérre/z" (revisión del 16 de octubre de 2026). En el
 * celular la pantalla se puede desplazar: ahí solo cuenta que entre a lo ancho.
 */
function encajar(back: HTMLElement, n: number): void {
  const caja = back.querySelector<HTMLElement>(".pantalla-ganadores");
  const cuerpo = back.querySelector<HTMLElement>(".pantalla-body");
  if (!caja || !cuerpo) return;
  const celular = innerWidth <= 700;
  const nombres = [...back.querySelectorAll<HTMLElement>(".pantalla-nombre")];
  // En el celular, el orden de turnos se lee en una lista que se desplaza: cada nombre en su renglón. Un nombre
  // partido en dos no desborda a lo ancho, así que el ajuste lo daba por bueno y quedaba partido pudiendo entrar
  // en uno con una letra un poco más chica. Se cuenta en cuántos renglones sale cada nombre; sin medidas (el ensayo)
  // se da por bueno. En el resto la partición vale como siempre y nada cambia.
  const rango = document.createRange();
  const enUnRenglon = (e: HTMLElement): boolean => {
    rango.selectNodeContents(e);
    const renglones = rango.getClientRects().length;
    return renglones <= 1;
  };
  const listaDeTurnos = celular && back.classList.contains("turnos");
  const ponerLetra = (letra: number): void => caja.style.setProperty("--letra", `${letra}px`);
  // Las tarjetas van giradas: una tan ancha como la pantalla asoma un par de píxeles por el costado y eso no es un nombre
  // que no entra. Con un premio largo la tarjeta ocupa siempre todo el ancho y, contado, el nombre bajaba a 14 px.
  const tarjetas = [...back.querySelectorAll<HTMLElement>(".pantalla-ganador")];
  const asomaDelGiro = (): number => Math.max(0, ...tarjetas.map((e) => asomaPorElGiro(e.offsetWidth, e.getBoundingClientRect().width)));
  const cabe = (letra: number, exigidos: readonly HTMLElement[]): boolean => {
    ponerLetra(letra);
    return (
      nombres.every((e) => e.scrollWidth <= e.clientWidth + 1) &&
      exigidos.every(enUnRenglon) &&
      cuerpo.scrollWidth <= cuerpo.clientWidth + 1 + asomaDelGiro() &&
      (celular || cuerpo.scrollHeight <= cuerpo.clientHeight + 1)
    );
  };
  const letra = letraDeLosNombres({
    tope: n === 1 ? 132 : n <= 5 ? 84 : back.classList.contains("lista") ? 40 : 52,
    // Los nombres no bajan de la letra secundaria de la sala (2,6 % del alto) mientras entren; en el celular, que se desplaza, vale el 14 de siempre.
    piso: celular ? 14 : Math.max(14, Math.round(innerHeight * LEGIBLE.fraccionSec)),
    pisoUnRenglon: listaDeTurnos ? PISO_UN_RENGLON : null,
    nombres,
    cabe,
    enUnRenglon: (l, e) => {
      ponerLetra(l);
      return enUnRenglon(e);
    },
  });
  caja.style.setProperty("--letra", `${letra}px`);
}

/**
 * Cuánto asoma por cada costado una tarjeta girada: la mitad de lo que el giro le suma al ancho que ocupa en la
 * pantalla (`anchoGirada`, con el giro) sobre el suyo (`ancho`, sin él). Sin giro, o sin medidas, nada.
 */
export const asomaPorElGiro = (ancho: number, anchoGirada: number): number => Math.max(0, (anchoGirada - ancho) / 2);

/**
 * La letra más chica con la que se busca, en el orden de turnos del celular, que cada nombre entre en un
 * renglón. Por debajo de esto la lista ya no se lee desde lejos: antes que achicar a todos por un nombre
 * largo, ese nombre se parte por sus espacios.
 */
export const PISO_UN_RENGLON = 22;

/**
 * La letra más grande entre `piso` y `tope` con la que `cabe` da verdadero, buscando a la mitad: `cabe`
 * tiene que ser monótona (si entra con una letra, entra con cualquiera más chica). Si no entra ni con el
 * piso, queda el piso.
 */
export function letraQueEntra(tope: number, piso: number, cabe: (letra: number) => boolean): number {
  if (cabe(tope)) return tope;
  let chico = piso;
  let grande = tope;
  while (grande - chico > 1) {
    const medio = Math.floor((chico + grande) / 2);
    if (cabe(medio)) chico = medio;
    else grande = medio;
  }
  return chico;
}

/**
 * La letra de los nombres de la pantalla grande, en dos pasadas cuando hay `pisoUnRenglon` (el orden de
 * turnos en el celular). Primero, con ese piso, exigiendo un renglón por nombre. Si con ese piso no entran
 * todos en un renglón, se exige el renglón solo a los que entran en uno con ese piso, con el piso de siempre:
 * la letra queda grande, los nombres que entraban siguen en un renglón y solo el largo se parte por sus
 * espacios. El conjunto se mide una vez, así que cada pasada es monótona (con una letra más chica nadie sale
 * de su renglón) y la búsqueda a la mitad sirve. Sin `pisoUnRenglon`, la búsqueda de siempre, sin exigirlo.
 * `cabe(letra, exigidos)` mide con esa letra, exigiendo un renglón a `exigidos`; `enUnRenglon(letra, nombre)`
 * dice si ese nombre sale en un renglón con esa letra.
 */
export function letraDeLosNombres<N>(op: {
  tope: number;
  piso: number;
  pisoUnRenglon: number | null;
  nombres: readonly N[];
  cabe: (letra: number, exigidos: readonly N[]) => boolean;
  enUnRenglon: (letra: number, nombre: N) => boolean;
}): number {
  const { tope, piso, pisoUnRenglon, nombres, cabe, enUnRenglon } = op;
  if (pisoUnRenglon !== null && pisoUnRenglon < tope) {
    const exigidos = nombres.filter((n) => enUnRenglon(pisoUnRenglon, n));
    if (exigidos.length === nombres.length && cabe(pisoUnRenglon, nombres)) {
      return letraQueEntra(tope, pisoUnRenglon, (letra) => cabe(letra, nombres));
    }
    if (exigidos.length) return letraQueEntra(tope, piso, (letra) => cabe(letra, exigidos));
  }
  return letraQueEntra(tope, piso, (letra) => cabe(letra, []));
}
