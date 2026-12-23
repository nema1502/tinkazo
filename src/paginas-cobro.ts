import { TEXTOS_ALTA } from "./alta-textos";
import { TEXTOS_COBRO } from "./alta-textos-con-cobro";
import { TEXTOS_ALTA_PAGO } from "./alta-textos-pago";
import { conPalabrasDeEvento } from "./evento-palabras";
import { getLang, onLangChange, textos, type Lang } from "./idioma";
import { type RecargoQr, precios } from "./stellar/alta-api";
import { type Oferta, type ProductoALaVenta, SIN_OFERTA, montoVisible, ofertaDe, recargoQrDe, varsDelProducto } from "./stellar/alta-oferta";
import { configDelPortero } from "./stellar/patrocinio-config";
import { ponerHtml } from "./textos-html";

/**
 * La compra de sorteos oficiales en las páginas públicas (`precios.html` y `terminos.html`). Se baja con `import()`
 * desde `pagina.ts`, solo donde hace falta (`cobro-en-la-pagina.ts`).
 *
 * - Con la compra prendida en el build, cada `<template data-con-cobro>` se cambia por lo que tiene adentro (la lista
 *   de precios, lo que se compra en los términos), pintado en el idioma de la página.
 * - La lista de precios (`data-paquetes`) sale entera de `GET /v1/alta/precios`, leída con lo mismo que usa el panel
 *   de la compra (`precios`, `ofertaDe` y `varsDelProducto`): los mismos productos, los mismos números y la misma forma
 *   de decirlos. El sitio no tiene ningún precio escrito. Lo pausado no se muestra. La venta por unidad es una sola fila:
 *   lo que cuesta cada sorteo que organizás y de cuántos a cuántos se compran, con el mínimo, el máximo y el paso del
 *   servidor.
 * - Lo del QR del banco en los términos (`data-con-qr`) queda escondido salvo con la compra con QR a la vista.
 * - Sin respuesta del servidor, o sin nada a la venta, la lista queda vacía y una sola línea lo dice. Nunca un precio
 *   que no vino del servidor.
 * - Con la compra con QR a la vista (`qr`), debajo de la lista una línea dice lo que se suma pagando con QR, la primera
 *   vez y las siguientes, con los dos montos que da el servidor (`recargoQr`). Sin ellos, la línea no está.
 *
 * El portero es el de la red principal aunque la pestaña esté en Prueba: los precios son del modo Oficial.
 */

export type EstadoDeLaLista = "vendiendo" | "nada" | "sin-respuesta";

export interface OpcionesDelCobro {
  /** La compra prendida en el build (`VITE_ALTA_PAGO`, con el acceso). */
  pago: boolean;
  /** La compra con el QR del banco a la vista (`VITE_COMPRA_QR`, por la puerta del piloto). */
  qr?: boolean;
  /** Las pruebas: el `fetch` y la dirección del portero, si no son los del entorno. */
  fetch?: typeof fetch;
  url?: string | null;
}

/** Pinta en el idioma de la página lo que trae un pedazo nuevo, igual que `setLang` con el resto. */
function pintar(raiz: ParentNode): void {
  const dict = textos(getLang());
  raiz.querySelectorAll<HTMLElement>("[data-i]").forEach((el) => {
    const v = dict[el.dataset.i ?? ""];
    if (typeof v === "string") el.textContent = v;
  });
  raiz.querySelectorAll<HTMLElement>("[data-i-html]").forEach((el) => {
    const v = dict[el.dataset.iHtml ?? ""];
    if (typeof v === "string") ponerHtml(el, v);
  });
}

const poner = (texto: string, vars: Record<string, string>): string => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), texto);

/**
 * Lo que dice la fila de la venta por unidad, con los números del servidor tal cual: el título, el precio de un sorteo en
 * dólares digitales y de cuántos a cuántos se compran (con el paso, si no es de a uno), con los días.
 */
export function textosDeLaFilaPorUnidad(p: ProductoALaVenta, l: Lang, porEvento = false): { titulo: string; precio: string; detalle: string } | null {
  const u = p.unidad;
  if (!u) return null;
  const t = TEXTOS_COBRO[l];
  const monto = montoVisible(p.usdc, l);
  const precio = monto === "1" ? (t.prPaqUnidadPrecio1 as string) : poner(t.prPaqUnidadPrecio as string, { usdc: monto });
  const rango = poner((u.paso === 1 ? t.prPaqRango : t.prPaqRangoPaso) as string, { minimo: String(u.minimo), maximo: String(u.maximo), paso: String(u.paso) });
  const vale = p.dias === 1 ? (t.prPaqDia1 as string) : poner(t.prPaqDias as string, { dias: String(p.dias) });
  return { titulo: (porEvento ? t.prPaqEventoT : t.prPaqUnidadT) as string, precio, detalle: `${rango} ${vale}` };
}

/** Una fila de la lista: para qué es, los sorteos y el precio, y por cuántos días valen. Todo con `textContent`. */
function fila(doc: Document, p: ProductoALaVenta, l: Lang, porEvento: boolean): HTMLLIElement {
  const t = TEXTOS_COBRO[l];
  // Con el evento contado como uno, lo que se compra son eventos, también en un paquete de cantidad fija.
  const decir = (texto: string): string => (porEvento ? conPalabrasDeEvento(texto, l) : texto);
  const unidad = textosDeLaFilaPorUnidad(p, l, porEvento);
  const li = doc.createElement("li");
  li.className = "nota";
  li.dataset.producto = p.id;
  const nombre = doc.createElement("h3");
  nombre.textContent = unidad ? unidad.titulo : p.id === "alta" ? (TEXTOS_ALTA_PAGO[l].pagoTitulo as string) : decir(TEXTOS_ALTA[l].cupoOfSumar as string);
  const precio = doc.createElement("p");
  const fuerte = doc.createElement("strong");
  fuerte.style.color = "var(--ink)";
  fuerte.textContent = unidad ? unidad.precio : decir(poner(t.prPaqPrecio as string, varsDelProducto(p, l)));
  precio.append(fuerte);
  const dias = doc.createElement("p");
  const vale = p.dias === 1 ? (t.prPaqDia1 as string) : poner(t.prPaqDias as string, { dias: String(p.dias) });
  dias.textContent = unidad ? unidad.detalle : p.id === "alta" ? `${vale} ${TEXTOS_ALTA[l].altaPrimerPaqueteNota as string}` : vale;
  li.append(nombre, precio, dias);
  return li;
}

/** Un monto del servidor como se dice: 4 dólares, US$0.50, 1 dólar. */
function enDolares(usdc: string, l: Lang): string {
  const monto = montoVisible(usdc, l);
  return monto === "1" ? (TEXTOS_ALTA_PAGO[l].pagoUnDolar as string) : poner(TEXTOS_ALTA_PAGO[l].pagoDolares as string, { usdc: monto });
}

/** La línea de lo que se suma pagando con QR, debajo de la lista: solo vendiendo y con el recargo del servidor. */
function pintarLineaDelQr(lista: HTMLElement, estado: EstadoDeLaLista, recargo: RecargoQr | null, l: Lang): void {
  let linea = lista.parentElement?.querySelector<HTMLElement>("[data-paquetes-qr]") ?? null;
  if (!recargo || estado !== "vendiendo") {
    if (linea) linea.hidden = true;
    return;
  }
  if (!linea) {
    linea = lista.ownerDocument.createElement("p");
    linea.dataset.paquetesQr = "";
    // La línea usa la clase de la página para no repetir los valores a mano.
    linea.className = "precios-texto";
    lista.after(linea);
  }
  linea.textContent = poner(TEXTOS_COBRO[l].prPaqQr as string, { primera: enDolares(recargo.primera, l), siguientes: enDolares(recargo.siguientes, l) });
  linea.hidden = false;
}

/** La lista y su línea, en el idioma de la página. */
function pintarLista(lista: HTMLElement, estado: EstadoDeLaLista, oferta: Oferta, recargo: RecargoQr | null = null, porEvento = false): void {
  const doc = lista.ownerDocument;
  const l = getLang();
  let linea = lista.parentElement?.querySelector<HTMLElement>("[data-paquetes-nota]") ?? null;
  if (!linea) {
    linea = doc.createElement("p");
    linea.dataset.paquetesNota = "";
    lista.after(linea);
  }
  const productos = [...(oferta.alta ? [oferta.alta] : []), ...oferta.paquetes];
  lista.replaceChildren(...(estado === "vendiendo" ? productos.map((p) => fila(doc, p, l, porEvento)) : []));
  lista.hidden = estado !== "vendiendo";
  const nada = TEXTOS_COBRO[l].prPaqNada as string;
  linea.textContent = estado === "nada" ? (porEvento ? conPalabrasDeEvento(nada, l) : nada) : estado === "sin-respuesta" ? (TEXTOS_COBRO[l].prPaqSinRespuesta as string) : "";
  linea.hidden = estado === "vendiendo";
  // Una sola línea a la vista: sin nada que comprar, la de cómo se compra sobra.
  const ayuda = lista.closest("section")?.querySelector<HTMLElement>('[data-i="prPaqAyuda"]');
  if (ayuda) ayuda.hidden = estado !== "vendiendo";
  pintarLineaDelQr(lista, estado, recargo, l);
}

/**
 * Pone lo de la compra en la página y llena la lista de precios. Devuelve cómo quedó la lista, o `null` si la página no
 * tiene lista (los términos). Nunca lanza.
 */
export async function montarCobro(o: OpcionesDelCobro): Promise<EstadoDeLaLista | null> {
  let puso = false;
  if (o.pago) {
    for (const tpl of document.querySelectorAll<HTMLTemplateElement>("template[data-con-cobro]")) {
      const contenido = tpl.content.cloneNode(true) as DocumentFragment;
      pintar(contenido);
      tpl.replaceWith(contenido);
      puso = true;
    }
  }
  // Lo del QR del banco se ve solo con la compra con QR a la vista. Con la venta abierta ya viene fuera del template.
  for (const el of document.querySelectorAll<HTMLElement>("[data-con-qr]")) el.hidden = !(o.pago && o.qr === true);
  // Quien llega desde un enlace a una parte que recién entró (terminos.html#compras) va ahí.
  if (puso && location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();

  const listas = [...document.querySelectorAll<HTMLElement>("[data-paquetes]")];
  if (!listas.length) return null;
  let estado: EstadoDeLaLista = "nada";
  let oferta: Oferta = SIN_OFERTA;
  let recargo: RecargoQr | null = null;
  // Si el servicio cuenta el evento entero como uno, lo que se compra es un evento (`evento-en-las-paginas.ts` dice el resto).
  let porEvento = false;
  if (o.pago) {
    const r = await precios({ url: o.url !== undefined ? o.url : configDelPortero({ red: "mainnet" }).url, ...(o.fetch ? { fetch: o.fetch } : {}) }).catch(() => null);
    if (!r?.ok) estado = "sin-respuesta";
    else {
      oferta = ofertaDe(r);
      estado = oferta.alta || oferta.paquetes.length ? "vendiendo" : "nada";
      recargo = recargoQrDe(r, o.qr === true);
      porEvento = r.datos.porEvento === true;
    }
  }
  const repintar = (): void => {
    for (const lista of listas) pintarLista(lista, estado, oferta, recargo, porEvento);
  };
  repintar();
  onLangChange(repintar);
  return estado;
}
