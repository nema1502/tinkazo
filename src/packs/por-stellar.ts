/**
 * Pagar el pack por Stellar (#486), para quien no tiene Base ni Polygon en su app, para quien no puede confirmar en este aparato y para quien entró
 * con la cuenta de siempre. Es la orden que ya existe, con su panel, su enlace, su QR y sus datos para copiar (`src/ui/pago-panel.ts`). No pide
 * ninguna confirmación.
 */
import { getLang, t } from "../i18n";
import { type OrdenDePago, type PagoDeOrden, type ResultadoDeAlta, orden, pago } from "../stellar/alta-api";
import { type PanelArmado, panelDeLaOrden } from "../ui/pago-panel";
import { comoPagar, panelDe } from "../ui/pago-vista";
import type { QuienCompra } from "./quien";
import { dolaresDichos, textoDePacks } from "./textos";

const SIN_RESPUESTA: ResultadoDeAlta<never> = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
const SIN_SESION: ResultadoDeAlta<never> = { ok: false, clave: "clErrSesion", vars: {}, motivo: "sin-token", estado: 0 };
/** Cada cuánto se mira si llegó. */
export const MIRAR_MS = 5_000;

/** Pedir la orden de un pack y ver cómo va, con la cuenta que está adentro. */
export interface LaOrden {
  orden(producto: string): Promise<ResultadoDeAlta<OrdenDePago>>;
  pago(id: string): Promise<ResultadoDeAlta<PagoDeOrden>>;
}

export function ordenYPago(q: QuienCompra): LaOrden {
  if (q.propia) {
    const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return {
      // Un pack se pide sin cantidad: es una sola cosa.
      orden: async (producto) => (await (await import("../ui/llave-comprado")).loCompradoConLaLlave(volverA, 4_000))?.orden(producto) ?? SIN_RESPUESTA,
      pago: (id) => import("../ui/llave-comprado").then((m) => m.pagoConLaLlave(id, q.persona, q.sigue)),
    };
  }
  const con = async <T>(f: (token: string) => Promise<ResultadoDeAlta<T>>): Promise<ResultadoDeAlta<T>> => {
    const token = await q.token();
    return token ? f(token) : SIN_SESION;
  };
  return {
    orden: (producto) => con<OrdenDePago>((tk) => orden(tk, producto, { idioma: getLang() })),
    pago: (id) => con<PagoDeOrden>((tk) => pago(tk, id, { idioma: getLang() })),
  };
}

export interface PorStellar {
  cerrar(): void;
}

/**
 * Pone el panel adentro de `donde` y mira solo si llegó. `pagar`: el pack ya es suyo. `fallar`: no se pudo pedir la orden. `pedir`: ya hay orden, con su
 * número. Con la página escondida no pregunta, y al volver lo hace en el acto.
 */
export function ponerPorStellar(donde: HTMLElement, producto: string, correo: string, de: LaOrden, al: { pagar: () => void; fallar: () => void; pedir?: (id: string) => void }): PorStellar {
  let sigue = true;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let armado: PanelArmado | null = null;
  let id = "";
  let la: OrdenDePago | null = null;
  const idioma = getLang() === "en" ? "en" : "es";

  function pintar(falta: { recibido: string; total: string } | null): void {
    if (!la) return;
    const p = panelDe(la, correo, idioma, null, false, false, falta);
    armado = panelDeLaOrden(armado, p, idioma, { enHoja: true, alSinForma: () => pintar(falta) });
    const linea = document.createElement("p");
    linea.className = "packs-chico";
    linea.textContent = falta ? t("pagoFalta").replace("{recibido}", falta.recibido).replace("{total}", falta.total) : t(comoPagar(p.enlace).clave);
    const son = document.createElement("p");
    son.className = "packs-son";
    son.textContent = textoDePacks("stellarSon", idioma, { usd: dolaresDichos(la.usdc, idioma) });
    const sola = document.createElement("p");
    sola.className = "packs-chico";
    sola.textContent = textoDePacks("depSola", idioma);
    donde.replaceChildren(...(falta ? [] : [son]), linea, armado.el, sola);
  }
  async function mirar(): Promise<void> {
    if (!sigue || !id) return;
    if (document.visibilityState !== "hidden") {
      const r = await de.pago(id).catch(() => null);
      if (!sigue) return;
      if (r?.ok && r.datos.pagada) {
        cerrar();
        return al.pagar();
      }
      if (r?.ok && !r.datos.pagada) pintar(/[1-9]/.test(r.datos.recibido) ? { recibido: r.datos.recibido, total: r.datos.total } : null);
    }
    reloj = setTimeout(() => void mirar(), MIRAR_MS);
  }
  const alVolver = (): void => {
    if (document.visibilityState !== "visible" || !id) return;
    clearTimeout(reloj);
    void mirar();
  };
  function cerrar(): void {
    sigue = false;
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
  }
  document.addEventListener("visibilitychange", alVolver);
  void de.orden(producto).then(
    (r) => {
      if (!sigue) return;
      if (!r.ok) {
        cerrar();
        return al.fallar();
      }
      la = r.datos;
      id = r.datos.id;
      al.pedir?.(id);
      pintar(null);
      reloj = setTimeout(() => void mirar(), MIRAR_MS);
    },
    () => {
      if (!sigue) return;
      cerrar();
      al.fallar();
    },
  );
  return { cerrar };
}
