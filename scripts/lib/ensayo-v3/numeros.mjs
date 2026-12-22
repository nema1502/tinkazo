/**
 * Los números de cada transacción que entró: cuánto cobró la red, cuánto de eso es alquiler, qué usó y cuánto tardó. Salen de lo que
 * contesta la red, nunca de la simulación, salvo donde lo dice.
 */
const TAMANOS = [
  [20, "hasta 20"],
  [100, "de 21 a 100"],
  [400, "de 101 a 400"],
  [Infinity, "más de 400"],
];
const PASOS = { open: "Abrir", "open con tanda": "Abrir con la tanda 1", seal: "Sellar", draw: "Grabar", close: "Cerrar" };

export const medio = (xs) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? o[Math.floor((o.length - 1) / 2)] : null;
};
const mayor = (xs) => (xs.length ? Math.max(...xs) : null);
const entero = (n) => (n === null ? "" : String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, "."));
const xlm = (stroops) => (stroops === null ? "" : (stroops / 1e7).toFixed(4).replace(".", ","));
const segundos = (ms) => (ms === null ? "" : (ms / 1000).toFixed(1).replace(".", ","));

export function crearNumeros(S) {
  const filas = [];
  return {
    filas,
    /** Lo llama cada evento con cada transacción suya que pasó (evento.mjs). */
    anotar({ evento, metodo, conTanda, r, lugares, referencia, cuando }) {
      const c = S.leerCobro(r.cruda);
      const tanda = metodo === "open" ? referencia.first : metodo === "seal" ? referencia : null;
      filas.push({
        evento: evento.nombre,
        paso: conTanda ? "open con tanda" : metodo,
        personas: evento.personas,
        lugares,
        cobrado: c.totalStroops,
        alquiler: c.alquiler,
        instrucciones: c.medido?.cpu_insn ?? c.declarado.instrucciones,
        medido: c.medido !== null,
        escritos: c.declarado.bytesEscritos,
        leidos: c.declarado.bytesLeidosDisco,
        entradas: c.declarado.entradasSoloLectura + c.declarado.entradasLecturaEscritura,
        alBloque: r.tardo,
        alNumero: tanda ? (Number(S.roundTimeOf(tanda.round)) - r.hora) * 1000 : null,
        bloque: r.bloque,
        hora: r.hora,
        ronda: tanda ? Number(tanda.round) : null,
        margen: cuando?.now ?? null,
        hash: r.hash,
      });
    },
    /** Una fila por paso y tamaño de noche. `conTiempos`: si los bloques iban con la hora de verdad. */
    tabla({ conTiempos }) {
      const cabeza = ["Paso", "Personas", "Veces", "XLM (medio)", "XLM (mayor)", "De eso, alquiler", "Instrucciones (medio)", "Instrucciones (mayor)", "Bytes escritos", "Bytes leídos", "Entradas", ...(conTiempos ? ["Del envío al bloque (s)", "Del bloque al número (s)"] : [])];
      const renglones = [];
      for (const [paso, nombre] of Object.entries(PASOS)) {
        let desde = -1;
        for (const [hasta, tamano] of TAMANOS) {
          const suyas = filas.filter((f) => f.paso === paso && f.personas > desde && f.personas <= hasta);
          desde = hasta;
          if (!suyas.length) continue;
          const de = (campo) => suyas.map((f) => f[campo]).filter((x) => x !== null);
          const m = (campo) => medio(de(campo));
          renglones.push([nombre, tamano, String(suyas.length), xlm(m("cobrado")), xlm(mayor(de("cobrado"))), xlm(m("alquiler")), entero(m("instrucciones")), entero(mayor(de("instrucciones"))), entero(m("escritos")), entero(m("leidos")), entero(m("entradas")), ...(conTiempos ? [segundos(m("alBloque")), segundos(m("alNumero"))] : [])]);
        }
      }
      return enTabla(cabeza, renglones);
    },
  };
}

export const enTabla = (cabeza, renglones) => [cabeza, cabeza.map((_, i) => (i === 0 ? "---" : "---:")), ...renglones].map((r) => `| ${r.join(" | ")} |`).join("\n");
export const enTablaDeTexto = (cabeza, renglones) => [cabeza, cabeza.map(() => "---"), ...renglones].map((r) => `| ${r.join(" | ")} |`).join("\n");
export const QUE_NO_ES_EL_ALQUILER = "El alquiler de esta red no es el de la principal: la tarifa depende de qué tan lleno está el estado de cada red, y esta está vacía. Lo que sí se compara es lo que no depende de eso: las instrucciones, las entradas y los bytes.";
export { entero, xlm, segundos };
