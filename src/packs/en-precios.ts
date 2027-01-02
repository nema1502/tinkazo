/**
 * Los packs en la página de precios (#486), leídos del servicio y dichos con las mismas cuentas que la ventana de comprar. Se ven en la moneda que le
 * toca a cada uno, con la misma regla y lo mismo que recuerda el aparato. Acá se informa y no se paga, pero el botón lleva a pagar: una forma que hoy
 * no se atiende no cuenta, tampoco el QR para quien dejó abierta su cuenta de siempre, que no lo ve. Si no hay ninguna, o no hubo respuesta, esta parte
 * no aparece.
 */
import { getLang, onLangChange } from "../idioma";
import { queSeVe } from "../precios/primera-forma";
import { senalesDeAca } from "../precios/senales";
import { svgDeLlama } from "../ui/llama-lanuda";
import { type OfertaDePacks, precioEn, sonSueltos } from "./contrato";
import { packsALaVista } from "./bandera";
import { servicioDePacks } from "./servicio";
import { type Idioma, TEXTOS_DE_PACKS, enSorteos, textoDePacks } from "./textos";
import { tarjetasDe } from "./vista";

const nodo = (etiqueta: string, texto: string): HTMLElement => {
  const x = document.createElement(etiqueta);
  x.textContent = texto;
  return x;
};

/** Pinta los packs en su lugar, o deja esa parte escondida si no hay nada que decir. `dolares`: si hoy se atiende a quien paga con ellos. `conQr`: si acá puede verlo. */
export function pintarLosPacks(lugar: HTMLElement, o: OfertaDePacks, idioma: Idioma, dolares: boolean, conQr = true): void {
  const formas = o.formas.map((f) => ({ ...f, abierta: ((f.abierta && (f.id !== "qr-bo" || conQr)) || (f.id === "dolares" && dolares)) && o.packs.some((p) => precioEn(p, f.id) !== null) }));
  const ve = queSeVe(formas, senalesDeAca(o.desde, null));
  const forma = ve.primera;
  const lista = lugar.querySelector("[data-packs-lista]");
  const linea = lugar.querySelector("[data-packs-linea]");
  const tarjetas = forma === null ? [] : tarjetasDe(o.packs, forma, idioma);
  lugar.hidden = tarjetas.length === 0;
  if (!lista || !linea || !tarjetas.length) return;
  lista.replaceChildren(
    ...tarjetas.map((t) => {
      const li = nodo("li", "");
      // El mismo que en la ventana de comprar, con su color y su etiqueta.
      if (t.recomendado) {
        li.className = "packs-recomendado";
        li.append(nodo("em", TEXTOS_DE_PACKS[idioma].recomendado));
      }
      li.append(nodo("b", t.titulo), nodo("strong", t.precio), nodo("span", t.cadaUno), ...(t.tope ? [nodo("span", t.tope)] : []), ...(t.ahorro ? [nodo("i", t.ahorro)] : []));
      return li;
    }),
  );
  if (!lugar.querySelector(".packs-llama")) {
    const llama = nodo("div", "");
    llama.className = "packs-llama";
    llama.setAttribute("aria-hidden", "true");
    llama.innerHTML = svgDeLlama("saluda", "grande");
    lista.before(llama);
  }
  if (o.packs.every(sonSueltos)) for (const x of lugar.querySelectorAll<HTMLElement>("[data-i]")) x.textContent = enSorteos(x.textContent ?? "", idioma);
  linea.textContent = textoDePacks(ve.deOtroPais ? "bancoDeBo" : !o.packs.every((p) => p.dias === 0) ? "unaVez" : forma === "dolares" ? "sonDolares" : "sinVencer", idioma);
}

/** En este navegador quedó abierta la cuenta de Google o de correo de siempre, y no la de Tinkazo: con esa no hay QR. */
export function conLaCuentaDeSiempre(a: Pick<Storage, "length" | "key" | "getItem"> | null = almacen()): boolean {
  try {
    if (!a || a.getItem("tinkazo.ingreso.sesion.mainnet") !== null) return false;
    return Array.from({ length: a.length }, (_, i) => a.key(i) ?? "").some((k) => k.startsWith("pollar:") && k.endsWith(":session") && (a.getItem(k) ?? "null") !== "null");
  } catch {
    return false;
  }
}
function almacen(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const lugar = document.querySelector<HTMLElement>("[data-packs]");
const url = (import.meta.env.VITE_PATROCINIO_URL_MAINNET ?? "").trim();
if (lugar && url && packsALaVista()) {
  const deSiempre = conLaCuentaDeSiempre();
  void Promise.all([
    servicioDePacks(url).oferta(null),
    import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? import("./dolares-atendidos").then((m) => m.losDolaresSeAtienden(url, !deSiempre)).catch(() => false) : false,
  ])
    .then(([r, dolares]) => {
      if (!r.ok) return;
      const pintar = (): void => pintarLosPacks(lugar, r.datos, getLang() === "en" ? "en" : "es", dolares, !deSiempre);
      pintar();
      onLangChange(pintar);
    });
}
