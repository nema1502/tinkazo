/**
 * Los packs en la página de precios (#486), leídos del servicio y dichos con las mismas cuentas que la ventana de comprar. Se ven en la moneda que le
 * toca a cada uno, con la misma regla y lo mismo que recuerda el aparato. Acá se informa y no se paga: los dólares cuentan siempre como abiertos,
 * así quien mira desde afuera nunca ve solo bolivianos. Sin respuesta, esta parte no aparece.
 */
import { getLang, onLangChange } from "../idioma";
import { queSeVe } from "../precios/primera-forma";
import { senalesDeAca } from "../precios/senales";
import { type OfertaDePacks, precioEn } from "./contrato";
import { packsALaVista } from "./bandera";
import { servicioDePacks } from "./servicio";
import { type Idioma, textoDePacks } from "./textos";
import { tarjetasDe } from "./vista";

const nodo = (etiqueta: string, texto: string): HTMLElement => {
  const x = document.createElement(etiqueta);
  x.textContent = texto;
  return x;
};

/** Pinta los packs en su lugar, o deja esa parte escondida si no hay nada que decir. */
export function pintarLosPacks(lugar: HTMLElement, o: OfertaDePacks, idioma: Idioma): void {
  const formas = o.formas.map((f) => ({ ...f, abierta: (f.abierta || f.id === "dolares") && o.packs.some((p) => precioEn(p, f.id) !== null) }));
  const forma = queSeVe(formas, senalesDeAca(o.desde, null)).primera;
  const lista = lugar.querySelector("[data-packs-lista]");
  const linea = lugar.querySelector("[data-packs-linea]");
  const tarjetas = forma === null ? [] : tarjetasDe(o.packs, forma, idioma);
  lugar.hidden = tarjetas.length === 0;
  if (!lista || !linea || !tarjetas.length) return;
  lista.replaceChildren(
    ...tarjetas.map((t) => {
      const li = nodo("li", "");
      li.append(nodo("b", t.titulo), nodo("strong", t.precio), nodo("span", t.cadaUno), nodo("span", t.tope), ...(t.ahorro ? [nodo("i", t.ahorro)] : []));
      return li;
    }),
  );
  linea.textContent = textoDePacks(!o.packs.every((p) => p.dias === 0) ? "unaVez" : forma === "dolares" ? "sonDolares" : "sinVencer", idioma);
}

const lugar = document.querySelector<HTMLElement>("[data-packs]");
const url = (import.meta.env.VITE_PATROCINIO_URL_MAINNET ?? "").trim();
if (lugar && url && packsALaVista()) {
  void servicioDePacks(url)
    .oferta(null)
    .then((r) => {
      if (!r.ok) return;
      const pintar = (): void => pintarLosPacks(lugar, r.datos, getLang() === "en" ? "en" : "es");
      pintar();
      onLangChange(pintar);
    });
}
