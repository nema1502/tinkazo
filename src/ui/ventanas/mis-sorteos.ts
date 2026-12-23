import { getLang } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { nombreDePersona, unaVezCadaUno } from "../../participaciones";
import { clave, type Clave } from "../../personajes/clave";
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
  dibujar({ premio, ganaron, suGente }) {
    const cosa = premioSvg(cualPremio(premio, getLang())), juntas = modesVisible(), van = unaVezCadaUno(ganaron, juntas).slice(0, ENTRAN).map((k) => ganaron[k] ?? "");
    const gente = (claves: readonly (Clave | null)[]): string => claves.map((k) => alguien(k, { cosa, oro: true })).join("");
    const escena = (adentro: string, falta = ""): string => `<div class="vn-escena" data-vn="${van.length ? "gano" : "premio"}" data-cuantos="${van.length}"${falta} aria-hidden="true">${adentro}</div>`;
    if (!van.length) return escena(cosa);
    const suya = suGente ? suGente(van.length, gente) : gente(van.map((n) => clave(juntas ? nombreDePersona(n) : n)));
    // Si todavía no se sabe quiénes son, el lugar queda guardado: nada se mueve cuando llegan.
    return typeof suya === "string" ? escena(suya) : escena("", ` data-falta="${suya}"`);
  },
  ordenar(lista) {
    // Los de las tarjetas que faltan se ponen cuando llegan (`../gente-de-las-tarjetas.ts`).
    ponerMunecos(lista);
    const primero = [...lista.querySelectorAll<HTMLElement>(".hist-card")].filter((c) => c.querySelector(FALTA));
    for (const c of primero) c.classList.add("vn-falta");
    // Con su grupo entero, si está en uno: una cabecera sin sus sorteos no dice nada.
    lista.prepend(...new Set(primero.map((c) => c.closest(".hist-grupo") ?? c)));
  },
};
