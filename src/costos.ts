import "./pagina";
import "./version-nueva";
import { getLang, onLangChange, texto } from "./idioma";
import datos from "../docs/metricas/costos-mainnet.json";
import {
  claveDelCamino,
  claveDelEstado,
  dolares,
  enlaceDeLaTransaccion,
  fechaLarga,
  leerArchivo,
  listaOrdenada,
  llenar,
  sePuedenMostrar,
  tarjetaDe,
  xlm,
  type Camino,
} from "./costos-vista";

/**
 * La página de costos (costos.html): lo que costó cada sorteo de la red principal, del archivo que genera
 * `scripts/metricas-cadena.mjs --costos`. No pide nada a la red: el archivo viaja con la página, y cada cifra lleva la fecha
 * hasta la que se midió. Se vuelve a pintar al cambiar de idioma.
 *
 * El archivo se lee sin confiar en él (`leerArchivo`): vacío, incompleto o con una fecha que no existe, la página no lanza y
 * cada tarjeta dice que todavía no hay sorteos medidos. Con las comprobaciones en mal, no muestra las cifras como válidas.
 */
const archivo = leerArchivo(datos);
const CAMINOS_DE_LA_PAGINA: Camino[] = ["firma-de-hoy", "passkey"];
const CLAVES_DEL_CAMINO: Record<string, [string, string]> = {
  "firma-de-hoy": ["cosHoyT", "cosHoyB"],
  passkey: ["cosLlaveT", "cosLlaveB"],
};

const crear = <K extends keyof HTMLElementTagNameMap>(tag: K, clase?: string, contenido?: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (contenido !== undefined) el.textContent = contenido;
  return el;
};
const poner = (id: string, contenido: string): void => {
  const el = document.getElementById(id);
  if (el) {
    el.hidden = contenido === "";
    el.textContent = contenido;
  }
};

function pintarTarjetas(): void {
  const lang = getLang();
  const lugar = document.getElementById("cos-caminos");
  if (!lugar) return;
  lugar.replaceChildren();
  // Con las comprobaciones en mal no hay cifras: un solo aviso, y las tarjetas dicen que no hay nada medido.
  poner("cos-no-valido", archivo.comprobacionesOk === false ? texto("cosNoValido") : "");
  for (const camino of CAMINOS_DE_LA_PAGINA) {
    const t = tarjetaDe(camino, archivo, lang);
    const [claveT, claveB] = CLAVES_DEL_CAMINO[camino] as [string, string];
    const tarjeta = crear("article", "nota");
    tarjeta.append(crear("h3", undefined, texto(claveT)), crear("p", undefined, texto(claveB)));
    if (t.filas.length === 0) {
      tarjeta.append(crear("p", "cos-vacio", texto("cosVacio")));
    } else {
      const lista = crear("dl", "cos-dl");
      for (const [clave, valor] of t.filas) lista.append(crear("dt", undefined, texto(clave)), crear("dd", undefined, valor));
      tarjeta.append(lista);
      if (t.periodo) tarjeta.append(crear("p", "cos-aparte", llenar(texto("cosPeriodo"), t.periodo)));
      if (t.sinCreditos) tarjeta.append(crear("p", "cos-aparte", llenar(texto("cosSinCreditos"), t.sinCreditos)));
    }
    if (t.antes) tarjeta.append(crear("p", "cos-aparte", llenar(texto("cosAntes"), { n: t.antes.n, desde: t.antes.desde, hasta: t.antes.hasta, c: t.antes.creditos })));
    lugar.append(tarjeta);
  }
  const sin = sePuedenMostrar(archivo) ? archivo.porCamino["sin-clasificar"].sorteos : 0;
  poner("cos-sin-clasificar", sin === 0 ? "" : llenar(texto(sin === 1 ? "cosSinClasificar1" : "cosSinClasificar"), { n: sin }));
}

function pintarComo(): void {
  const lang = getLang();
  const fecha = fechaLarga(archivo.corte.cerroEn, lang);
  poner("cos-fecha", fecha === null ? "" : llenar(texto("cosFecha"), { fecha }));
  poner("cos-como1", fecha === null ? texto("cosComo1SinFecha") : llenar(texto("cosComo1"), { fecha }));
  const { creditosPorConfirmacionConCofirma: c, creditosPorDolar: d } = archivo.regla;
  poner("cos-como2", c > 0 ? llenar(texto("cosComo2"), { c, d }) : "");
}

function pintarLista(): void {
  const lang = getLang();
  const lugar = document.getElementById("cos-lista");
  if (!lugar) return;
  lugar.replaceChildren();
  // Sin comprobaciones buenas la lista tampoco se muestra: sus cifras tampoco valen.
  if (!sePuedenMostrar(archivo)) return;
  for (const s of listaOrdenada(archivo)) {
    const fila = crear("li");
    const d = crear("details");
    const nombre = s.id === null ? texto("cosSinNumero") : llenar(texto("cosItem"), { n: s.id });
    d.append(crear("summary", undefined, `${nombre}, ${fechaLarga(s.selladoEn, lang) ?? ""}, ${texto(claveDelCamino[s.camino])}`));
    const detalle = crear("div", "cos-detalle");
    detalle.append(crear("p", undefined, `${texto("cosLblSello")}: ${xlm(s.comisionSelloStroops, lang)}`));
    detalle.append(
      crear(
        "p",
        undefined,
        s.comisionSorteoStroops === null
          ? `${texto("cosLblSorteo")}: ${texto(claveDelEstado[s.estadoDelSorteo === "sorteado" ? "sin-dato" : s.estadoDelSorteo])}`
          : `${texto("cosLblSorteo")}: ${xlm(s.comisionSorteoStroops, lang)}`,
      ),
    );
    if (s.creditos.total !== null) {
      detalle.append(crear("p", undefined, `${texto("cosLblCreditos")}: ${s.creditos.total} (${dolares(s.creditos.total / archivo.regla.creditosPorDolar, lang)} USD)`));
    }
    // Los códigos de las dos transacciones, plegados y en letra monoespaciada, cada uno con su enlace al explorador.
    const comprobantes = crear("details", "cos-comprobantes");
    comprobantes.append(crear("summary", undefined, texto("cosLblComprobantes")));
    for (const [rotulo, hash] of [[texto("cosLblSello"), s.selloTx], [texto("cosLblSorteo"), s.sorteoTx]] as Array<[string, string | null]>) {
      if (!hash) continue;
      const linea = crear("p", "cos-hash");
      const enlace = crear("a", undefined, `${rotulo}: ${hash}`);
      enlace.href = enlaceDeLaTransaccion(hash, archivo.red);
      enlace.target = "_blank";
      enlace.rel = "noopener";
      linea.append(enlace);
      comprobantes.append(linea);
    }
    detalle.append(comprobantes);
    d.append(detalle);
    fila.append(d);
    lugar.append(fila);
  }
}

function pintar(): void {
  pintarTarjetas();
  pintarComo();
  pintarLista();
}
// El cambio de idioma se registra antes de pintar: si el primer pintado fallara, el siguiente cambio igual lo reintenta.
onLangChange(pintar);
pintar();
