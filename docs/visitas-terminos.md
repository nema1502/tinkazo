# Visitas en el contador propio (Refs #855)

Borrador local. **Fecha pendiente de la dirección**: no publicar los marcadores. El contador de Vercel sigue igual. El envío propio está apagado.

1. Servicio: desplegar primero el de enlaces con las páginas permitidas y el cupo separado de visitas (#932). Confirmar la protección de cuota y la exclusión del equipo (#931).
2. Términos: con el envío todavía apagado, publicar los cambios de abajo con la fecha aprobada. Comprobar el texto servido en español e inglés y el respaldo sin JavaScript.
3. Sitio: solo entonces cambiar `ENABLED` en `src/visitas.ts`. Para detener el envío volver a `false`. No hace falta desactivar los demás conteos.

## tmMore2

En `src/i18n.ts`, justo antes de `Desde el 4 de noviembre de 2026` y `Since November 4, 2026`, respectivamente, insertar estos textos separados del resto por un espacio. Repetir el español en `<li data-i="tmMore2">` de `terminos.html`.

**ES**

También usamos nuestro propio contador para saber cuántas visitas recibimos y desde cuántos navegadores. Contamos navegadores, no personas. Para este conteo tu navegador guarda solo la fecha de tu última visita en horario universal (UTC). No manda esa fecha. Manda qué página abriste, sin la dirección, el código del enlace ni el nombre del evento, y una sola marca: si no había fecha guardada, si es la primera visita del mes, de la semana o del día, o si es otra del mismo día. La semana empieza el lunes. No usamos cookies ni un código que te identifique. Si tu navegador pide que no te sigan o no puede guardar la fecha, no contamos la visita. Cloudflare recibe el aviso y solo guardamos los totales diarios, sin tu dirección IP.

**EN**

We also use our own counter to see how many visits we get and from how many browsers. We count browsers, not people. For this count your browser saves only the date of your last visit in Coordinated Universal Time (UTC). It never sends that date. It sends which page you opened, without the address, link code or event name, and one detail: whether there was no saved date, this was the first visit of the month, week or day, or it was another visit that day. The week starts on Monday. We use no cookies or code to identify you. If your browser asks not to be tracked or cannot save the date, we skip the visit. Cloudflare receives the report and we keep only daily totals, without your IP address.

## tmMore4

Reemplazar solo la primera oración en `src/i18n.ts` y `src/i18n-modo-oficial.ts`. Mantener el resto del historial. En `terminos.html`, el inicio de `<li data-i="tmMore4">` queda igual al español de abajo. En TypeScript usar las fechas traducidas, incluida `LOS_NOMBRES_DESDE` para el 25.

**ES**

Vigentes desde el [FECHA PENDIENTE], cuando sumamos el conteo propio de visitas y la fecha de la última visita en tu navegador. El 25 de diciembre de 2026 habíamos sumado que tu navegador recuerde los nombres completos de los premios.

**EN**

In effect since [DATE PENDING], when we added our own visit count and the date of your last visit in your browser. On December 25, 2026 we had added having your browser remember the full names of the prizes.

### Variantes de la vigencia (para coordinar con dirección)

Usar una sola fecha aprobada en formato `AAAA-MM-DD`, traducida para cada idioma. Si hay una novedad posterior, no cambiar su encabezado. Insertar en el historial, por fecha:

- ES: El [FECHA PENDIENTE] habíamos sumado el conteo propio de visitas y la fecha de la última visita en tu navegador.
- EN: On [DATE PENDING] we had added our own visit count and the date of your last visit in your browser.

En `src/alta-textos-con-cobro.ts`, registrar `visitas` en `Sumado` y `ORDEN_EN_UN_MISMO_DIA`. En `SUMADO` usar `el conteo propio de visitas y la fecha de la última visita en tu navegador` y `our own visit count and the date of your last visit in your browser`, sin punto. No hace falta activar compras ni cambiar precios.

| Variante | Qué comprobar en español e inglés |
| --- | --- |
| Base y modo Oficial | Misma fecha y texto en `tmMore4`. `tmMore2` describe la fecha local y no sustituye el aviso de Vercel. |
| Compra con fecha | Incluir `{ sumado: "visitas", fecha: DIA_DE_LAS_VISITAS }` en los hechos de `textosConCobro`. Sin fecha de compra sigue vigente el texto base. |
| Gratis del mes | `conGratisMes` reconoce la nueva oración en los textos y el HTML. Si la fecha del gratis es posterior, visitas pasa al historial. |
| Compra y gratis del mes | Aplicar `conGratisMes` al resultado de `textosConCobro`. Deben figurar los tres cambios una sola vez, del más nuevo al más antiguo, incluso si coinciden dos fechas. |

### Pruebas antes de habilitar

Con fecha aprobada, actualizar las expectativas del encabezado en `src/evento-desde.test.ts` y `src/alta-textos-con-cobro.test.ts` sin perder las fechas anteriores. En `src/contar.test.ts` comparar también el aviso de visitas en los dos idiomas y el respaldo español sin JavaScript. Probar las variantes con fechas de prueba, sin cambiar la configuración del sitio.

```sh
pnpm exec vitest run src/visitas.test.ts src/analytics.test.ts src/no-contar.test.ts src/contar.test.ts src/evento-desde.test.ts src/alta-textos-con-cobro.test.ts
pnpm check:escritura
pnpm check:glosario
pnpm audit:palabras
pnpm typecheck
```

Mientras esté apagado, la prueba por defecto debe llamar solo a Vercel, sin leer ni escribir `tinkazo.visita` ni mandar `visita`. Al habilitarlo, conservar ese caso con `false` explícito y comprobar el nuevo valor por defecto. Con el reloj de prueba y el envío simulado, verificar que solo salen `pagina` y `navegador`, nunca la fecha, el enlace ni el fragmento.

## Al mostrar las cifras

Son navegadores, no personas. El celular y la computadora cuentan por separado. Una ventana privada puede parecer nueva y Safari puede borrar la fecha tras siete días de uso sin visitar el sitio. Quien pide que no lo sigan no aparece. Si una semana cruza dos meses, el cambio de mes puede contar dos veces al mismo navegador en el total semanal.

We count browsers, not people. A phone and a computer count separately. A private window can look like a new browser. Safari may clear the date after seven days of use without a visit to the site. Browsers that ask not to be tracked are left out. If a week spans two months, the weekly total may count the same browser twice.
