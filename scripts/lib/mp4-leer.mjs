/**
 * Lee las cajas de un MP4 (ISO/IEC 14496-12) y dice lo que hay que comprobar del video del sorteo: cuánto dura, cuánto mide, qué pistas
 * trae y cuándo termina cada una. Puro: recibe los bytes. Falla con un error claro si algo no cierra.
 */

/** Las cajas que llevan otras cajas adentro. */
const CON_CAJAS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]);

function cajas(d, desde, hasta) {
  const salida = [], v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  for (let i = desde; i < hasta; ) {
    if (i + 8 > hasta) throw new Error(`sobran ${hasta - i} bytes al final de una caja`);
    const largo = v.getUint32(i), tipo = String.fromCharCode(...d.subarray(i + 4, i + 8));
    if (largo < 8 || i + largo > hasta) throw new Error(`la caja ${tipo} dice que mide ${largo} y no entra`);
    salida.push({ tipo, desde: i + 8, hasta: i + largo, hijas: CON_CAJAS.has(tipo) ? cajas(d, i + 8, i + largo) : [] });
    i += largo;
  }
  return salida;
}

/** Busca una caja por su camino, como "mdia/minf/stbl/stsz". */
const buscar = (hijas, camino) => camino.split("/").reduce((c, tipo) => c?.hijas.find((x) => x.tipo === tipo), { hijas });

export function leerMp4(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), todas = cajas(d, 0, d.length), orden = todas.map((c) => c.tipo);
  const moov = todas.find((c) => c.tipo === "moov"), mdat = todas.find((c) => c.tipo === "mdat");
  if (!moov || !mdat) throw new Error("falta el índice o los datos");
  const mvhd = buscar(moov.hijas, "mvhd"), miles = v.getUint32(mvhd.desde + 12);
  const pistas = moov.hijas.filter((c) => c.tipo === "trak").map((trak) => {
    const hdlr = buscar(trak.hijas, "mdia/hdlr"), mdhd = buscar(trak.hijas, "mdia/mdhd"), tkhd = buscar(trak.hijas, "tkhd"), elst = buscar(trak.hijas, "edts/elst"), tabla = buscar(trak.hijas, "mdia/minf/stbl");
    const de = (tipo) => buscar(tabla.hijas, tipo), reloj = v.getUint32(mdhd.desde + 12), stts = de("stts"), stsz = de("stsz"), stsc = de("stsc"), stco = de("stco"), stss = de("stss"), stsd = de("stsd");
    let muestras = 0, dura = 0;
    for (let i = 0, n = v.getUint32(stts.desde + 4); i < n; i++) {
      const cuantas = v.getUint32(stts.desde + 8 + i * 8);
      muestras += cuantas;
      dura += cuantas * v.getUint32(stts.desde + 12 + i * 8);
    }
    const pesos = Array.from({ length: v.getUint32(stsz.desde + 8) }, (_, i) => v.getUint32(stsz.desde + 12 + i * 4));
    if (pesos.length !== muestras) throw new Error(`hay ${muestras} tiempos y ${pesos.length} pesos`);
    // Dónde empieza cada muestra en el archivo, siguiendo los tramos.
    const filas = Array.from({ length: v.getUint32(stsc.desde + 4) }, (_, i) => [v.getUint32(stsc.desde + 8 + i * 12), v.getUint32(stsc.desde + 12 + i * 12)]);
    const lugares = [];
    for (let t = 1, n = v.getUint32(stco.desde + 4), k = 0; t <= n; t++) {
      let aca = v.getUint32(stco.desde + 4 + t * 4);
      const porTramo = filas.filter(([primero]) => primero <= t).pop()[1];
      for (let j = 0; j < porTramo && k < pesos.length; j++, k++) {
        lugares.push([aca, aca + pesos[k]]);
        aca += pesos[k];
      }
    }
    if (lugares.length !== muestras) throw new Error(`los tramos tienen ${lugares.length} muestras de ${muestras}`);
    if (lugares.some(([a, b]) => a < mdat.desde || b > mdat.hasta)) throw new Error("una muestra cae fuera de los datos");
    const saltea = elst ? v.getUint32(elst.desde + 12) / reloj : 0;
    return {
      tipo: String.fromCharCode(...d.subarray(hdlr.desde + 8, hdlr.desde + 12)), codec: String.fromCharCode(...d.subarray(stsd.desde + 12, stsd.desde + 16)), muestras,
      /** Lo que se ve o se oye, en segundos, y hasta dónde alcanzan los datos. */
      segundos: elst ? v.getUint32(elst.desde + 8) / miles : dura / reloj, alcanza: dura / reloj - saltea, saltea,
      ancho: v.getUint32(tkhd.hasta - 8) / 65536, alto: v.getUint32(tkhd.hasta - 4) / 65536, claves: stss ? v.getUint32(stss.desde + 4) : muestras, lugares,
    };
  });
  return { orden, segundos: v.getUint32(mvhd.desde + 16) / miles, pistas };
}
