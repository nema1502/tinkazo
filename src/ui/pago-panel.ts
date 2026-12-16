import { getLang, t } from "../i18n";
import { textoDeSumar } from "../sumar-textos";
import type { Texto } from "./cuenta-lista-estado";
import type { PanelDePago } from "./pago-vista";
import { pintarQr } from "./qr";

/**
 * Los datos para pagar un paquete desde otra app, en pantalla: la moneda como dato (la única pantalla que la nombra,
 * porque con otra el dinero se pierde), el monto, la nota y la cuenta corta, cada uno con su rótulo corto y su Copiar
 * (la cuenta se copia entera). Si quien lo muestra ofrece el QR del banco, Estoy en Bolivia va primero, antes de los
 * datos. Plegado en Más detalles, lo que no hace falta para pagar: el QR del enlace de pago (en el celular nadie escanea
 * su propia pantalla) y Abrir en mi app de pagos, entre otras cosas.
 *
 * Todo sale del panel, que sale de la orden del servidor (`pago-vista.ts`, `panelDe`), tal cual: lo que se copia es
 * exactamente lo que mandó el servidor (el monto, con su punto), y el enlace no se toca. La excepción es un pago a
 * medias: el monto y el enlace son lo que falta, no el total de la orden (quien copia el total paga de más), y si ese
 * enlace no se puede armar comprobado, no hay QR ni Abrir en mi app de pagos. Ningún botón nombra una moneda.
 */

/** Lo que mide el QR, en px de CSS: entra en la caja de un celular de 320 px. */
const LADO_QR = 168;
/** Cuánto dice «Copiado» el botón antes de volver a «Copiar». */
const COPIADO_MS = 2_200;

let n = 0;

/**
 * Reemplaza cada `{clave}` con `split/join`, que inserta el valor tal cual. Con `replaceAll` (que los Safari viejos no
 * traen) un valor con `$&`, `$1` o `$$` se interpretaba como patrón de reemplazo: el cambio es intencional y ahora
 * queda literal, como lo fija la prueba de `pago-panel.test.ts` con `a$&b`.
 */
const poner = (x: Texto): string => Object.entries(x.vars ?? {}).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t(x.clave));

/** Elige el texto del elemento, para copiarlo a mano cuando el navegador no deja copiar. */
function elegir(el: HTMLElement): void {
  try {
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(el);
    sel?.removeAllRanges();
    sel?.addRange(r);
  } catch {
    /* sin selección posible, queda a la vista igual */
  }
}

function dato(contenedor: HTMLElement, o: { dato: string; etiqueta: string; valor: string; copia: string | null }): void {
  const id = `pago-et-${++n}`;
  const fila = document.createElement("div");
  fila.className = "pago-dato";
  const et = document.createElement("p");
  et.className = "pago-et";
  et.id = id;
  et.textContent = o.etiqueta;
  const valor = document.createElement("code");
  valor.className = "pago-valor";
  valor.dataset.dato = o.dato;
  valor.textContent = o.valor;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cl-secundario pago-copiar";
  b.dataset.copiar = o.dato;
  b.setAttribute("aria-describedby", id);
  b.textContent = t("pagoCopiar");
  const copia = o.copia;
  // Un dato que no se copia (la moneda): rótulo y valor, sin botón.
  if (copia === null) {
    fila.append(et, valor);
    contenedor.append(fila);
    return;
  }
  let reloj: ReturnType<typeof setTimeout> | null = null;
  b.addEventListener("click", () => {
    void (async () => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(copia);
        ok = true;
      } catch {
        ok = false;
      }
      if (!ok) {
        elegir(valor);
        return;
      }
      b.textContent = t("pagoCopiado");
      if (reloj) clearTimeout(reloj);
      reloj = setTimeout(() => {
        reloj = null;
        if (b.isConnected) b.textContent = t("pagoCopiar");
      }, COPIADO_MS);
    })();
  });
  fila.append(et, valor, b);
  contenedor.append(fila);
}

/** El QR del enlace de pago y Abrir en mi app de pagos, para plegar en Más detalles. */
function enlaceDePago(enlace: string): HTMLElement[] {
  const caja = document.createElement("div");
  caja.className = "pago-qr-caja";
  const img = document.createElement("img");
  img.className = "pago-qr";
  img.alt = t("pagoQrAlt");
  img.width = LADO_QR;
  img.height = LADO_QR;
  const ayuda = document.createElement("p");
  ayuda.className = "pago-et pago-qr-ayuda";
  ayuda.textContent = t("pagoQrAyuda");
  caja.append(img, ayuda);
  void pintarQr(img, enlace, LADO_QR).then(
    (ok) => ok || caja.remove(),
    () => caja.remove(),
  );

  const app = document.createElement("a");
  app.className = "cl-secundario pago-app";
  app.dataset.pago = "app";
  app.setAttribute("href", enlace);
  app.textContent = t("pagoAbrirApp");
  return [caja, app];
}

/**
 * El panel, armado una vez por orden: quien lo muestra lo vuelve a usar mientras no cambie nada de lo que dice (`panelDeLaOrden`).
 * `alCambiar`: el toque de Estoy en Bolivia, si el panel lo ofrece (sin quien lo atienda, no se pinta). `abierto`: Más
 * detalles se arma abierto, porque quien lo veía lo había abierto. `enHoja`: el panel va dentro de una hoja
 * (`hoja.css`), donde Estoy en Bolivia y Más detalles son botones de tono con ícono. Sin esto, el estilo de siempre de
 * Dejá tu cuenta lista.
 */
export function armarPanelDePago(p: PanelDePago, o: { alCambiar?: (e: Event) => void; abierto?: boolean; vigencia?: number; enHoja?: boolean } = {}): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "pago-panel";
  el.dataset.pago = "panel";
  const alCambiar = o.alCambiar;
  if (p.cambio && alCambiar) {
    const cambio = document.createElement("button");
    cambio.type = "button";
    cambio.className = o.enHoja ? "hoja-tono pago-cambio" : "cl-texto pago-cambio";
    cambio.dataset.pago = "cambio";
    cambio.textContent = poner(p.cambio);
    cambio.addEventListener("click", (e) => alCambiar(e));
    el.append(cambio);
  }
  // La moneda, como dato y sin Copiar: «Moneda: USDC en Stellar».
  const moneda = t("compraDatoMoneda");
  const dos = moneda.indexOf(": ");
  dato(el, { dato: "moneda", etiqueta: dos >= 0 ? moneda.slice(0, dos) : moneda, valor: dos >= 0 ? moneda.slice(dos + 2) : "", copia: null });
  dato(el, { dato: "monto", etiqueta: t("pagoMonto"), valor: `${p.monto} USDC`, copia: p.usdc });
  dato(el, { dato: "nota", etiqueta: t("compraNotaRotulo"), valor: p.nota, copia: p.nota });
  dato(el, { dato: "destino", etiqueta: t("pagoCuenta"), valor: p.cuentaCorta, copia: p.destino });
  // Cuánto valen los sorteos, con los días del servidor (hoy, un año): el producto por unidad, sin nombrar la moneda.
  if (o.vigencia !== undefined && o.vigencia > 0) {
    const idioma = getLang();
    const valor = o.vigencia === 365 ? textoDeSumar("sumarUnAnio", idioma) : textoDeSumar("sumarDias", idioma, { n: o.vigencia });
    dato(el, { dato: "vigencia", etiqueta: textoDeSumar("sumarValen", idioma), valor, copia: null });
  }

  // Con saldo en la cuenta que no alcanza, al final de los datos (para que no se lea como lo que hay que mandar): cuánto
  // hay y cuánto falta, como dato y sin nada que copiar.
  if (p.saldo) {
    const fila = document.createElement("div");
    fila.className = "pago-dato pago-dato-saldo";
    fila.dataset.pago = "saldo";
    const et = document.createElement("p");
    et.className = "pago-et";
    et.textContent = t("pagoSaldoEt");
    const valor = document.createElement("p");
    valor.className = "pago-valor pago-valor-saldo";
    valor.textContent = poner(p.saldo);
    fila.append(et, valor);
    el.append(fila);
  }

  // Plegado: lo que no hace falta para pagar, el QR del enlace y Abrir en mi app de pagos.
  const mas = document.createElement("details");
  mas.className = "mas pago-mas";
  mas.dataset.pago = "detalles";
  mas.open = o.abierto === true;
  const resumen = document.createElement("summary");
  // En la hoja, un botón de tono con su ícono, nunca un texto subrayado.
  if (o.enHoja) resumen.dataset.ico = "mas";
  resumen.textContent = t("pagoMasDetalles");
  mas.append(resumen);
  for (const x of p.detalles) {
    const parrafo = document.createElement("p");
    parrafo.className = "pago-detalle";
    parrafo.textContent = poner(x);
    mas.append(parrafo);
  }
  // La nota numérica de la orden (`memoId`): para quien paga desde un exchange que solo acepta memos de números. Va
  // plegada porque casi nadie la necesita: la nota de texto es la que vale, y esta no la reemplaza sino que acompaña.
  dato(mas, { dato: "memoId", etiqueta: t("pagoMemoNumRotulo"), valor: p.memoId, copia: p.memoId });
  const usoMemo = document.createElement("p");
  usoMemo.className = "pago-detalle";
  usoMemo.textContent = t("pagoMemoNumUso");
  mas.append(usoMemo);
  // Sin enlace comprobado (con un pago a medias que no se pudo armar), ni el QR ni Abrir: los datos con su Copiar alcanzan.
  if (p.enlace !== null) mas.append(...enlaceDePago(p.enlace));
  el.append(mas);
  return el;
}

/** Un panel ya armado, con lo que lo reconoce: `orden` son los datos de la orden y `clave` es todo lo que muestra. */
export interface PanelArmado {
  orden: string;
  clave: string;
  el: HTMLElement;
}

/**
 * El panel de esta orden: el mismo elemento mientras no cambie nada de lo que muestra (la orden, el idioma, el cambio,
 * el renglón del saldo y lo plegado en Más detalles). Si cambia algo, por ejemplo cuando después de No llegó se suman
 * casos a Más detalles, o cuando llega una parte y el monto pasa a ser lo que falta, se arma de nuevo, y si es la misma
 * orden, Más detalles queda abierto o cerrado como estaba. `previo`: el que ya se armó.
 */
export function panelDeLaOrden(previo: PanelArmado | null, p: PanelDePago, idioma: string, o: { alCambiar?: (e: Event) => void; vigencia?: number; enHoja?: boolean } = {}): PanelArmado {
  const orden = `${p.nota}|${p.destino}|${p.vence}|${p.memoId}`;
  const clave = `${orden}|${p.usdc}|${p.enlace}|${p.correo}|${p.cambio ? "qr" : ""}|${p.detalles.map((x) => x.clave).join(",")}|${JSON.stringify(p.saldo ?? null)}|${idioma}|${o.vigencia ?? ""}`;
  if (previo?.clave === clave) return previo;
  const abierto = previo?.orden === orden && previo.el.querySelector<HTMLDetailsElement>('details[data-pago="detalles"]')?.open === true;
  return { orden, clave, el: armarPanelDePago(p, { ...o, abierto }) };
}
