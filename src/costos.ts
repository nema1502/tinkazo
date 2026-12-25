import "./pagina";
import "./version-nueva";
import { getLang, onLangChange, texto } from "./idioma";
import datos from "../docs/metricas/costos-mainnet.json";
import lineaDeBase from "../docs/metricas/linea-de-base-mainnet.json";
import datosDeLaMedicion from "../docs/metricas/medicion.json";
import {
  claveDelCamino,
  claveDelEstado,
  comparar,
  diferencia,
  dolares,
  enlaceDeLaTransaccion,
  fechaLarga,
  filasDe,
  leerArchivo,
  leerMedicion,
  listaOrdenada,
  llenar,
  porcentaje,
  resumenDeLasCuentas,
  sePuedenMostrar,
  todaviaNoLlega,
  xlm,
  type CuentaCreada,
  type Medida,
} from "./costos-vista";

/**
 * La página de costos (costos.html): lo que costaba un sorteo antes de la llave, al lado de lo que cuesta ahora por cada camino, y
 * los sorteos uno por uno. No pide nada a la red: los tres archivos viajan con la página, y cada cifra lleva su fecha. Se vuelve a
 * pintar al cambiar de idioma.
 *
 * Los archivos se leen sin confiar en ellos (`costos-vista.ts`): vacíos, incompletos o con una fecha que no existe, la página no
 * lanza. Con las comprobaciones en mal queda solo la línea de base, que se comprueba por su cuenta.
 */
const archivo = leerArchivo(datos);
const medicion = leerMedicion(datosDeLaMedicion);
const cuentas = comparar(archivo, medicion, lineaDeBase);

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

/** Entre qué días fue algo: uno solo si empieza y termina el mismo. */
function entreQueDias(m: { desde: string; hasta: string }): HTMLElement {
  const desde = fechaLarga(m.desde, getLang()) as string;
  const hasta = fechaLarga(m.hasta, getLang()) as string;
  return crear("p", "cos-aparte", llenar(texto(desde === hasta ? "cosUnDia" : "cosPeriodo"), { desde, hasta }));
}

/** La tarjeta de una medida: su título, sus filas y su fecha. Sin medida, dice que de esos días no hay, y si hay de `otras` fechas, que van abajo. */
function tarjeta(claveTitulo: string, claveTexto: string | null, m: Medida | null, otras: Medida | null = null): HTMLElement {
  const lang = getLang();
  const nota = crear("article", "nota");
  nota.append(crear("h3", undefined, texto(claveTitulo)));
  if (claveTexto) nota.append(crear("p", undefined, texto(claveTexto)));
  if (m === null) {
    nota.append(crear("p", "cos-vacio", otras ? `${texto("cosVacio")} ${texto("cosVacioOtras")}` : texto("cosVacio")));
    return nota;
  }
  nota.append(filas(filasDe(m, lang).map(([clave, valor]) => [texto(clave), valor])));
  nota.append(entreQueDias(m));
  if (m.sorteos === 1) nota.append(crear("p", "cos-aparte", texto("cosUnoSolo")));
  return nota;
}

function filas(pares: Array<[string, string]>): HTMLElement {
  const dl = crear("dl", "cos-dl");
  for (const [rotulo, valor] of pares) dl.append(crear("dt", undefined, rotulo), crear("dd", undefined, valor));
  return dl;
}

/** El botón al comprobante de una cuenta creada, en su renglón. */
function comprobanteDeLaCuenta(c: CuentaCreada, rotulo: string): HTMLElement {
  const ver = crear("a", "mini", rotulo);
  ver.href = enlaceDeLaTransaccion(c.tx, archivo.red);
  ver.target = "_blank";
  ver.rel = "noopener";
  const fila = crear("p", "row");
  fila.append(ver);
  return fila;
}

/** Crear las cuentas de la llave, todas en una tarjeta: cuántas, la mediana, sus días y sus comprobantes, sin decir de quién son. */
function tarjetaDeLasCuentas(creadas: CuentaCreada[]): HTMLElement[] {
  const lang = getLang();
  const r = resumenDeLasCuentas(creadas, medicion.precio);
  if (r === null) return [];
  const nota = crear("article", "nota");
  const pares: Array<[string, string]> = [[texto("cosCuentas"), String(r.cuantas)], [texto("cosRedCrear"), xlm(r.comisionStroops, lang)]];
  if (r.dolares !== null) pares.push([texto("cosTotal"), `${dolares(r.dolares, lang, 3)} USD`]);
  nota.append(crear("h3", undefined, texto("cosCrearT")), crear("p", undefined, texto("cosCrearB")), filas(pares), entreQueDias(r));
  if (r.cuantas === 1) nota.append(comprobanteDeLaCuenta(creadas[0] as CuentaCreada, texto("cosCrearVer")));
  else {
    const todos = crear("details", "tecnico s-panel");
    todos.append(crear("summary", undefined, texto("cosCrearVerTodos")));
    creadas.forEach((c, i) => todos.append(comprobanteDeLaCuenta(c, llenar(texto("cosCrearUna"), { n: i + 1, fecha: fechaLarga(c.creadaEn, lang) as string }))));
    nota.append(crear("p", "cos-aparte", texto("cosCrearMediana")), todos);
  }
  return [nota];
}

/** Cuánto menos o más, contra la mitad, si sale de un solo sorteo y si el precio es provisorio. Sin nada medido con la llave no dice nada. */
function laDiferencia(): string {
  const d = diferencia(cuentas.base, cuentas.medido.passkey);
  if (d === null) return "";
  const frase = llenar(texto({ menos: "cosMenos", mas: "cosMas", igual: "cosIgual" }[d.cual]), { p: porcentaje(d.porcentaje, getLang()) });
  const partes = [frase];
  if (d.cual === "menos") partes.push(texto(d.laMitad ? "cosMitad" : "cosNoMitad"));
  if (cuentas.medido.passkey?.sorteos === 1) partes.push(texto("cosUnoSolo"));
  const p = medicion.precio;
  if (p?.provisorio) partes.push(llenar(texto("cosConProvisorio"), { fecha: fechaLarga(p.cuando, getLang()) as string }));
  return partes.join(" ");
}

function pintarTarjetas(): void {
  const lang = getLang();
  const seMuestra = sePuedenMostrar(archivo);
  const lugar = document.getElementById("cos-caminos");
  if (lugar) {
    const tarjetas = cuentas.base ? [tarjeta("cosBaseT", "cosBaseB", cuentas.base)] : [];
    if (cuentas.baseConOtraLista) tarjetas[0]?.append(crear("p", "cos-aparte", texto("cosOtraLista")));
    if (seMuestra) tarjetas.push(tarjeta("cosHoyT", "cosHoyB", cuentas.medido["firma-de-hoy"], cuentas.aparte["firma-de-hoy"]), tarjeta("cosLlaveT", "cosLlaveB", cuentas.medido.passkey, cuentas.aparte.passkey));
    lugar.replaceChildren(...tarjetas);
  }
  poner("cos-no-valido", seMuestra ? "" : texto("cosNoValido"));
  const desde = fechaLarga(medicion.desde, lang);
  const hasta = fechaLarga(medicion.hasta, lang);
  const [sinCierre, conCierre] = todaviaNoLlega(archivo, medicion) ? ["cosDesdeFalta", "cosEntreFalta"] : ["cosDesde", "cosEntre"];
  poner("cos-desde", desde === null ? "" : llenar(texto(hasta === null ? sinCierre : conCierre), { desde, hasta: hasta ?? "" }));
  poner("cos-diferencia", laDiferencia());
  poner("cos-fuera", cuentas.fuera === 0 ? "" : llenar(texto(cuentas.fuera === 1 ? "cosFuera1" : "cosFuera"), { n: cuentas.fuera }));
  const p = medicion.precio;
  const precio = p ? llenar(texto("cosPrecio"), { precio: dolares(p.dolares, lang, 4), fecha: fechaLarga(p.cuando, lang) as string }) : "";
  poner("cos-precio", p?.provisorio ? `${precio} ${texto("cosProvisorio")}` : precio);
}

function pintarAparte(): void {
  const lang = getLang();
  const lugar = document.getElementById("cos-aparte");
  if (lugar) {
    const tarjetas: HTMLElement[] = [];
    if (cuentas.aparte.passkey) tarjetas.push(tarjeta("cosAparteLlaveT", null, cuentas.aparte.passkey));
    if (cuentas.aparte["firma-de-hoy"]) tarjetas.push(tarjeta("cosAparteHoyT", null, cuentas.aparte["firma-de-hoy"]));
    if (sePuedenMostrar(archivo)) tarjetas.push(...tarjetaDeLasCuentas(archivo.cuentasCreadas));
    lugar.replaceChildren(...tarjetas);
  }
  const otros = cuentas.fueraDeOtrasFechas;
  poner("cos-fuera-otras", otros === 0 ? "" : llenar(texto(otros === 1 ? "cosFueraOtras1" : "cosFueraOtras"), { n: otros }));
  const c = medicion.creditosPorCuentaAlMes;
  poner("cos-cuota", c > 0 ? llenar(texto("cosCuota"), { c }) : "");
  const f = cuentas.fallidos;
  poner("cos-fallidos", f ? llenar(texto(f.cuantos === 1 ? "cosFallido1" : "cosFallidos"), { n: f.cuantos, x: xlm(f.comisionStroops, lang), desde: fechaLarga(f.desde, lang) as string }) : "");
  const a = cuentas.deAntes;
  poner("cos-antes", a ? llenar(texto("cosAntes"), { n: a.sorteos, c: a.creditos, desde: fechaLarga(a.desde, lang) as string, hasta: fechaLarga(a.hasta, lang) as string }) : "");
}

function pintarComo(): void {
  const lang = getLang();
  const fecha = fechaLarga(archivo.corte.cerroEn, lang);
  // Al lado del título va solo si ya alcanza a los días que se comparan: una fecha anterior a ellos no se entiende.
  poner("cos-fecha", fecha === null || todaviaNoLlega(archivo, medicion) ? "" : llenar(texto("cosFecha"), { fecha }));
  const { ledger } = archivo.corte;
  poner("cos-como1", fecha === null || ledger === null ? texto("cosComo1SinFecha") : llenar(texto("cosComo1"), { fecha, ledger }));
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
  pintarAparte();
  pintarComo();
  pintarLista();
}
// El cambio de idioma se registra antes de pintar: si el primer pintado fallara, el siguiente cambio igual lo reintenta.
onLangChange(pintar);
pintar();
