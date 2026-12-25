import { getLang } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { nombreDePersona, unaVezCadaUno } from "../../participaciones";
import { clave, type Clave } from "../../personajes/clave";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { premiosDistintos } from "../orden-de-premios";
import { alguien, ponerMunecos } from "./dibujos";
import type { CaraDeMisSorteos } from "./enganche";

/** Hasta cuántas personas entran en el dibujo de una tarjeta. Las demás se leen en su renglón. */
const ENTRAN = 3;

/** Lo que pide terminar algo: guardar el sorteo que ya se vio, o seguir el que quedó sin sortear. Los viejos de otro aparato, en su lugar. */
const FALTA = "[data-grabar], [data-retomar]:not([data-de-antes]), [data-volver-al-sorteo]";

/** Mis sorteos con la cara nueva (#773): cada tarjeta con quien ganó, en dorado y con su premio en alto, y lo que falta terminar, primero. */
export const CARA_DE_MIS_SORTEOS: CaraDeMisSorteos = {
  dibujar({ premio, premios, ganaron, suGente }) {
    const juntas = modesVisible(), lugares = unaVezCadaUno(ganaron, juntas).slice(0, ENTRAN), van = lugares.map((k) => ganaron[k] ?? "");
    const dibujo = (de: string): string => premioSvg(cualPremio(de, getLang())), cosa = dibujo(premio);
    // Cada persona con lo suyo en alto. Con premios distintos van en el orden en que salieron, igual que se leen al lado.
    const cosas = lugares.map((k) => (premios ? dibujo(premios[k] ?? premio) : cosa)), alReves = premiosDistintos(premio);
    const gente = (claves: readonly (Clave | null)[]): string => {
      const ellos = claves.map((k, i) => alguien(k, { cosa: cosas[i] ?? cosa, oro: true }));
      return (alReves ? ellos.reverse() : ellos).join("");
    };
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
