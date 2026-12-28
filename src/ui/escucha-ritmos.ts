import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import type { Mandado } from "./mandar";
import { MOTIVOS, type Motivo, type VotoDeRitmo } from "./escucha-registro";
import { RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * Los ocho ritmos arriba de todo en la página de escucha: cada uno con su botón para oírlo, el voto a favor o en contra de un toque, el
 * motivo si alguien lo quiere decir, y al final un botón que manda los votos.
 */

export interface OpcionesDeRitmos {
  lang: IdiomaEscucha;
  votos: readonly VotoDeRitmo[];
  /** Los que esta persona votó antes de que se hicieran de nuevo. */
  otraVez?: readonly RitmoId[];
  escuchar: (r: RitmoId) => void;
  /** Vota un ritmo, en lugar de lo que había votado, y devuelve todos los votos, con si quedaron guardados. */
  votar: (r: RitmoId, va: boolean) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
  /** Le suma el motivo al voto de ese ritmo. */
  decirPorQue: (r: RitmoId, motivo: Motivo) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
  /** Saca el voto de ese ritmo. */
  deshacer: (r: RitmoId) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
  /** Manda los votos, y los devuelve con lo que ya salió. Corre dentro del toque: el navegador no deja abrir nada después. */
  mandar: () => Promise<{ como: Mandado; votos: readonly VotoDeRitmo[] }>;
}

export function seccionDeRitmos(doc: Document, o: OpcionesDeRitmos): HTMLElement {
  const t = (c: ClaveEscucha): string => texto(o.lang, c);
  const nuevo = <K extends keyof HTMLElementTagNameMap>(que: K, clase = "", dice = ""): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(que);
    if (clase) e.className = clase;
    if (dice) e.textContent = dice;
    return e;
  };
  const boton = (clase: string, dice: string, alTocar: () => void): HTMLButtonElement => {
    const b = nuevo("button", clase, dice);
    b.type = "button";
    b.addEventListener("click", alTocar);
    return b;
  };

  const seccion = nuevo("section", "ritmos");
  const pie = nuevo("div", "ritmos-pie"), aviso = nuevo("p", "aviso-registro");
  aviso.setAttribute("role", "status");
  const mandar = boton("mandar", t("mandarRegistro"), () => {
    // Si se abrió el teléfono o WhatsApp no se dice nada: desde acá no se sabe si la persona llegó a mandarlo.
    void o.mandar().then(({ como, votos }) => {
      for (const pintar of cajas) pintar(votos);
      aviso.textContent = como === "copy" ? t("registroCopiado") : como === null ? t("registroNoSalio") : "";
    });
  });
  const cajas: ((votos: readonly VotoDeRitmo[]) => void)[] = [];
  const alDia = (votos: readonly VotoDeRitmo[], guardado = true): void => {
    mandar.disabled = votos.length === 0;
    aviso.textContent = guardado ? "" : t("votosSinGuardar");
  };

  for (const r of RITMOS) {
    const { nombre, es, en } = RITMOS_ESCUCHA[r], caja = nuevo("article", "ritmo"), titulo = nuevo("h2", "", nombre);
    caja.dataset.ritmo = r;
    titulo.id = `ritmo-${r}`;
    caja.setAttribute("aria-labelledby", titulo.id);
    const escuchar = boton("escuchar", t("ritmoEscuchar"), () => o.escuchar(r));
    escuchar.setAttribute("aria-label", `${t("ritmoEscuchar")} ${nombre}`);
    // Un sorteo de demostración con este ritmo, para oírlo donde va a sonar.
    const juego = nuevo("a", "en-juego", t("ritmoEnJuego"));
    juego.href = `/?demo=race&lead=3&ritmo=${r}${o.lang === "en" ? "&lang=en" : ""}`;
    const cuenta = nuevo("p", "cuenta");
    cuenta.setAttribute("role", "status");
    const motivos = nuevo("div", "motivos");
    motivos.setAttribute("role", "group");
    motivos.setAttribute("aria-label", t("ritmoPorQue"));
    motivos.hidden = true;
    const va = boton("va", t("ritmoVa"), () => mostrar(o.votar(r, true)));
    // El voto queda anotado con este toque. El motivo aparece abajo, para quien lo quiera decir.
    const no = boton("no-va", t("ritmoNoVa"), () => {
      mostrar(o.votar(r, false));
      motivos.hidden = false;
    });
    va.setAttribute("aria-label", `${nombre}: ${t("ritmoVa")}`);
    no.setAttribute("aria-label", `${nombre}: ${t("ritmoNoVa")}`);
    const deshacer = boton("deshacer", t("ritmoDeshacer"), () => {
      mostrar(o.deshacer(r));
      va.focus();
    });
    motivos.append(nuevo("p", "", t("ritmoPorQue")), ...(Object.keys(MOTIVOS) as Motivo[]).map((m) => boton("motivo", t(MOTIVOS[m]), () => {
      mostrar(o.decirPorQue(r, m));
      no.focus();
    })));

    const pintar = (votos: readonly VotoDeRitmo[]): void => {
      const mio = votos.find((v) => v.ritmo === r);
      cuenta.textContent = !mio ? t(o.otraVez?.includes(r) ? "ritmoOtraVez" : "ritmoSinVoto") : `${t(mio.va ? "ritmoVotoVa" : "ritmoVotoNo")}${mio.mandado ? "" : ` ${t("ritmoFalta")}`}`;
      caja.classList.toggle("con-un-no", mio?.va === false);
      deshacer.hidden = !mio;
      motivos.hidden = true;
    };
    const mostrar = ({ votos, guardado }: { votos: readonly VotoDeRitmo[]; guardado: boolean }): void => {
      pintar(votos);
      alDia(votos, guardado);
    };
    pintar(o.votos);
    cajas.push(pintar);
    const oir = nuevo("div", "fila"), votar = nuevo("div", "fila");
    oir.append(escuchar, juego);
    votar.append(va, no, deshacer);
    caja.append(titulo, nuevo("p", "datos", o.lang === "en" ? en : es), oir, votar, motivos, cuenta);
    seccion.append(caja);
  }
  alDia(o.votos);
  pie.append(nuevo("p", "", t("mandarA")), mandar, aviso);
  seccion.append(pie);
  return seccion;
}
