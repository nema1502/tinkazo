import { getLang } from "../i18n";

/** 51 s, 3 min, 3,5 min. Desde un minuto y medio va al medio minuto más cercano: así se ve cuánto se gana con cada forma. */
export function enMinutos(segundos: number): string {
  if (segundos < 90) return `${Math.round(segundos)} s`;
  const m = String(Math.round(segundos / 30) / 2);
  return `${getLang() === "es" ? m.replace(".", ",") : m} min`;
}
