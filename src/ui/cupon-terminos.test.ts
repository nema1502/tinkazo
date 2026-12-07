import { expect, it } from "vitest";
import { T } from "../i18n";

/**
 * Lo que los Términos dicen de los conteos del cupón, en los dos idiomas. Que terminos.html lleve el mismo texto que el
 * diccionario en español lo vigila `src/contar.test.ts`, con los espacios normalizados.
 */

it("los términos describen la llegada, el canje y el paso a Prueba tal como se cuentan, sin cambiar la privacidad del conteo", () => {
  const disclosures = {
    es: [
      "abrir el enlace de un cupón",
      "si el enlace del cupón se abrió en un navegador común o en el de una aplicación (una red social, por ejemplo)",
      "abrirlo, canjear un cupón, activar la cuenta, protegerla, dejarla lista y pasar a Prueba",
      "Canjear dos veces el mismo cupón cuenta una sola vez.",
      "con unos pocos datos de una lista cerrada",
      "Nunca nombres, la lista, tu cuenta ni la hora: se guarda solo el total de cada día, y esos totales son públicos.",
      "Esto también pasa por Cloudflare, y la dirección IP solo sirve para el mismo tope por hora, sin guardarse.",
      "Si tu navegador pide que no te sigan, tampoco lo contamos.",
    ],
    en: [
      "opening a coupon link",
      "whether the coupon link was opened in a regular browser or in an app's built-in browser (a social network, for example)",
      "opening it, redeeming a coupon, activating the account, protecting it, getting it ready and switching to Test",
      "Redeeming the same coupon twice counts once.",
      "with a few details from a closed list",
      "Never names, the list, your account or the time: only each day's total is kept, and those totals are public.",
      "This also goes through Cloudflare, and the IP address is only used for the same hourly cap, without being stored.",
      "If your browser asks not to be tracked, we don't count this either.",
    ],
  };
  for (const language of ["es", "en"] as const) {
    for (const disclosure of disclosures[language]) {
      expect.soft(T[language].tmMore2, `${language}: ${disclosure}`).toContain(disclosure);
    }
  }
  // Lo de antes mezclaba el modo Oficial con el lugar, y decía aceptado también para un cupón repetido.
  expect(T.es.tmMore2).not.toMatch(/llegó en Oficial|que se acepte el canje/);
  expect(T.en.tmMore2).not.toMatch(/arrived in Live mode|redemption accepted/);
});
