import { RITMOS, type RitmoId } from "../ritmos/elegidos";
import { LOS_ESTILOS, type Estilo } from "../ritmos/estilo";
import type { Mandado } from "./mandar";
import { esDe, MOTIVOS, type Motivo, type VotoDeRitmo } from "./escucha-registro";
import { estiloDicho, ESTILOS_ESCUCHA, ritmoConEstilo, RITMOS_ESCUCHA, texto, type ClaveEscucha, type IdiomaEscucha } from "./escucha-textos";

/**
 * Los ocho ritmos arriba de todo en la página de escucha, con los tres estilos para elegir en cuál suenan: cada uno con su botón para oírlo, el voto a favor o en contra de un toque, el
 * motivo si alguien lo quiere decir, y al final un botón que manda los votos.
 */

export interface OpcionesDeRitmos {
  lang: IdiomaEscucha;
  votos: readonly VotoDeRitmo[];
  /** En qué estilo abre. */
  estilo: Estilo;
  /** Los que esta persona votó en cada estilo antes de que se hicieran de nuevo. */
  otraVez?: Readonly<Record<Estilo, readonly RitmoId[]>>;
  escuchar: (r: RitmoId, e: Estilo) => void;
  /** Se eligió otro estilo: lo que esté sonando pasa a ese. */
  cambiar: (e: Estilo) => void;
  /** Vota un ritmo, en lugar de lo que había votado, y devuelve todos los votos, con si quedaron guardados. */
  votar: (r: RitmoId, va: boolean, e: Estilo) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
  /** Le suma el motivo al voto de ese ritmo. */
  decirPorQue: (r: RitmoId, motivo: Motivo, e: Estilo) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
  /** Saca el voto de ese ritmo. */
  deshacer: (r: RitmoId, e: Estilo) => { votos: readonly VotoDeRitmo[]; guardado: boolean };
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
  let estilo = o.estilo, ultimos = o.votos;
  const estilos = nuevo("div", "estilos");
  estilos.setAttribute("role", "group");
  estilos.setAttribute("aria-label", t("estiloElegir"));
  for (const e of LOS_ESTILOS) {
    const b = boton("estilo", t(ESTILOS_ESCUCHA[e]), () => {
      if (e === estilo) return;
      estilo = e;
      for (const x of estilos.children) x.setAttribute("aria-pressed", String(x === b));
      // Las ocho tarjetas se pintan sin anunciarse: si no, un lector de pantalla las leería todas encima de lo que suena.
      for (const pintar of cajas) pintar(ultimos, true);
      o.cambiar(e);
    });
    b.dataset.estilo = e;
    b.setAttribute("aria-pressed", String(e === estilo));
    estilos.append(b);
  }
  seccion.append(estilos);
  const pie = nuevo("div", "ritmos-pie"), aviso = nuevo("p", "aviso-registro");
  aviso.setAttribute("role", "status");
  const mandar = boton("mandar", t("mandarRegistro"), () => {
    // Si se abrió el teléfono o WhatsApp no se dice nada: desde acá no se sabe si la persona llegó a mandarlo.
    void o.mandar().then(({ como, votos }) => {
      ultimos = votos;
      for (const pintar of cajas) pintar(votos);
      aviso.textContent = como === "copy" ? t("registroCopiado") : como === null ? t("registroNoSalio") : "";
    });
  });
  const cajas: ((votos: readonly VotoDeRitmo[], callada?: boolean) => void)[] = [];
  const alDia = (votos: readonly VotoDeRitmo[], guardado = true): void => {
    ultimos = votos;
    mandar.disabled = votos.length === 0;
    aviso.textContent = guardado ? "" : t("votosSinGuardar");
  };

  for (const r of RITMOS) {
    const { nombre, es, en } = RITMOS_ESCUCHA[r], caja = nuevo("article", "ritmo"), titulo = nuevo("h2", "", nombre);
    caja.dataset.ritmo = r;
    titulo.id = `ritmo-${r}`;
    caja.setAttribute("aria-labelledby", titulo.id);
    const escuchar = boton("escuchar", t("ritmoEscuchar"), () => o.escuchar(r, estilo));
    escuchar.setAttribute("aria-label", `${t("ritmoEscuchar")} ${nombre}`);
    // Un sorteo de demostración con este ritmo, para oírlo donde va a sonar.
    const juego = nuevo("a", "en-juego", t("ritmoEnJuego"));
    const cuenta = nuevo("p", "cuenta");
    cuenta.setAttribute("role", "status");
    const motivos = nuevo("div", "motivos");
    motivos.setAttribute("role", "group");
    motivos.setAttribute("aria-label", t("ritmoPorQue"));
    motivos.hidden = true;
    const va = boton("va", t("ritmoVa"), () => mostrar(o.votar(r, true, estilo)));
    // El voto queda anotado con este toque. El motivo aparece abajo, para quien lo quiera decir.
    const no = boton("no-va", t("ritmoNoVa"), () => {
      mostrar(o.votar(r, false, estilo));
      motivos.hidden = false;
    });
    const deshacer = boton("deshacer", t("ritmoDeshacer"), () => {
      mostrar(o.deshacer(r, estilo));
      va.focus();
    });
    motivos.append(nuevo("p", "", t("ritmoPorQue")), ...(Object.keys(MOTIVOS) as Motivo[]).map((m) => boton("motivo", t(MOTIVOS[m]), () => {
      mostrar(o.decirPorQue(r, m, estilo));
      no.focus();
    })));

    const pintar = (votos: readonly VotoDeRitmo[], callada = false): void => {
      const mio = votos.find((v) => esDe(v, r, estilo)), quien = ritmoConEstilo(o.lang, r, estilo);
      va.setAttribute("aria-label", `${quien}: ${t("ritmoVa")}`);
      no.setAttribute("aria-label", `${quien}: ${t("ritmoNoVa")}`);
      juego.href = `/?demo=race&lead=3&ritmo=${r}${estilo === "tambores" ? "" : `&estilo=${estilo}`}${o.lang === "en" ? "&lang=en" : ""}`;
      const dice = !mio ? t(o.otraVez?.[estilo].includes(r) ? "ritmoOtraVez" : "ritmoSinVoto") : `${t(mio.va ? "ritmoVotoVa" : "ritmoVotoNo").replace("{estilo}", estiloDicho(o.lang, estilo))}${mio.mandado ? "" : ` ${t("ritmoFalta")}`}`;
      cuenta.setAttribute("aria-live", callada ? "off" : "polite");
      if (cuenta.textContent !== dice) cuenta.textContent = dice;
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
