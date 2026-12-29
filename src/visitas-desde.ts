/** Vigencia del aviso, no del envío. Al moverla, correr node scripts/fechas-del-mapa.mjs. */
export const DIA_DE_LAS_VISITAS = "2027-01-04";

const fecha = new Date(DIA_DE_LAS_VISITAS);
const formato = { dateStyle: "long", timeZone: "UTC" } as const;
export const LAS_VISITAS_DESDE = {
  es: fecha.toLocaleDateString("es", formato),
  en: fecha.toLocaleDateString("en-US", formato),
};
