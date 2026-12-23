import { getLang } from "../../i18n";
import { clave } from "../../personajes/clave";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { alguien, ponerMunecos } from "./dibujos";
import type { CaraDeMisSorteos } from "./enganche";

/** Hasta cuántas personas entran en el dibujo de una tarjeta. Las demás se leen en su renglón. */
const ENTRAN = 3;

/** Lo que pide terminar algo: guardar el sorteo que ya se vio, o seguir el que quedó sin sortear. */
const FALTA = "[data-grabar], [data-retomar], [data-traer-lista]";

/** Mis sorteos con la cara nueva (#773): cada tarjeta con quien ganó, en dorado y con su premio en alto, y lo que falta terminar, primero. */
export const CARA_DE_MIS_SORTEOS: CaraDeMisSorteos = {
  dibujar({ premio, ganaron }) {
    const cosa = premioSvg(cualPremio(premio, getLang())), van = ganaron.slice(0, ENTRAN);
    const dibujo = van.length ? van.map((n) => alguien(clave(n), { cosa, oro: true })).join("") : cosa;
    return `<div class="vn-escena" data-vn="${van.length ? "gano" : "premio"}" data-cuantos="${van.length}" aria-hidden="true">${dibujo}</div>`;
  },
  ordenar(lista) {
    ponerMunecos(lista);
    const faltan = [...lista.querySelectorAll<HTMLElement>(".hist-card")].filter((c) => c.querySelector(FALTA));
    for (const c of faltan) c.classList.add("vn-falta");
    // Con su grupo entero, si está en uno: una cabecera sin sus sorteos no dice nada.
    lista.prepend(...new Set(faltan.map((c) => c.closest(".hist-grupo") ?? c)));
  },
};
