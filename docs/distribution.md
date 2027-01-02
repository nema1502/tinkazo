# Distribución del SDK y Comprobalo

El SDK se publica en npm con el nombre `tinkazo`, desde la cuenta `tinkazo`, que es del proyecto. Lo aprobó la dirección el 1 de enero de 2027. Comprobalo (`tinkazo-check`) y el asistente (`tinkazo-mcp`) siguen privados: sus nombres son locales. Antes de quitarles `private` o recomendar una instalación, la dirección debe aprobar el nombre, el titular y el dominio de distribución, comprobar el control de cada uno y registrar quién puede publicar y retirar versiones. Que un nombre esté libre no alcanza.

## Comprobar la entrega

Partí de una copia limpia con las dependencias del archivo de bloqueo instaladas, Node 24, pnpm 11, npm y Chrome o Chromium. Si hace falta, indicá el ejecutable con `CHROME`. Desde la raíz:

```sh
pnpm --dir packages/sdk build
pnpm --dir packages/check build
node packages/distribution/test.mjs
```

La prueba crea dos `.tgz` con `npm pack --offline` y los instala juntos con `npm install --ignore-scripts --no-audit --no-fund` en un proyecto temporal vacío fuera del repositorio. Necesita acceso al registro público de npm para resolver las dependencias. Anda en Linux y en Windows, y la revisión automática la corre en cada pedido. Comprueba la integridad de ambos archivos contra el `package-lock.json` generado. Compila un consumidor TypeScript con resolución NodeNext y sortea con ambas entradas del SDK en una red simulada. Sirve los archivos desde dos orígenes locales y comprueba en Chrome que la versión nueva carga su propio verificador al tocar el botón aunque siga en caché otra versión simulada. Para conservar los archivos, repetí `npm pack --offline --ignore-scripts ./packages/sdk` y lo mismo con `./packages/check` en un directorio de trabajo limpio. Verificá que la integridad SHA-512 de cada paquete coincida con la salida de la prueba.

En Node usá la entrada principal del SDK (ESM, Node 22.12 o posterior según el manifiesto). Con un empaquetador web elegí el subcamino `./browser`. Importar la entrada del botón registra el elemento y requiere DOM. Para HTML sin herramientas, el objetivo de soporte es Chrome y Edge 120+, Firefox 120+ y Safari 17.4+ en contexto seguro, con módulos ES2022, Web Crypto, compresión y elementos personalizados. Antes de publicar, probá esas versiones mínimas. La prueba automática cubre solo el Chromium local y Node instalado.

## Copiar a un sitio propio o a otro origen

La prueba imprime por archivo su ruta **local**, bytes, gzip a nivel 9 y huella SHA-384. Copiá de `dist` solo el módulo web del SDK si vas a sortear, solo la pareja de Comprobalo si vas a verificar, o ambos. Conservá los avisos de licencia. Ejemplo de rutas propias para la versión de preparación, no de un servicio público. Reemplazá cada marcador por la huella completa `sha384-…` de ese archivo en la salida de tu armado:

```html
<script type="module" src="/sdk/0.1.0/tinkazo.browser.js" crossorigin="anonymous" integrity="HUELLA_SDK"></script>
<script type="module" src="/check/0.1.0/tinkazo-check.js" crossorigin="anonymous" integrity="HUELLA_BOTÓN"></script>
```

El SDK no crea una variable global. En un módulo propio importá `Tinkazo` de la misma URL. Dejá `tinkazo-check-more.js` al lado del botón, sin renombrar. Antes de alojarlo, compará también su huella con la que imprimió la prueba para el archivo diferido. La integridad del primer archivo no se extiende al `import()` diferido. El sufijo que agrega el botón evita mezclar cachés, no autentica el contenido. Si no controlás el otro origen, preferí alojamiento propio.

Serví JavaScript con el tipo correcto, HTTPS y `Cache-Control: public, max-age=31536000, immutable` solo en rutas versionadas. No sobrescribas una versión. Subí los archivos juntos antes de cambiar el HTML y sus huellas, revalidá el HTML y conservá la carpeta anterior para pestañas abiertas. La caché debe respetar ruta y consulta. No mezcles dos versiones del botón en la misma página.

Para probar la carga sin red externa usá `default-src 'none'` y `script-src 'self'` en la política de contenido. Si alojás fuera, agregá el origen exacto a `script-src` y habilitá CORS para los módulos sin credenciales. Para comprobar de verdad agregá el [connect-src del botón](../packages/check/README.es.md#si-tu-página-tiene-una-política-de-contenido). Para crear sorteos revisá además los servicios de la red de prueba y del firmante que uses. No habilites código en línea.

## Actualizar y retirar

- Propuesta de versiones: parche para correcciones compatibles, menor para agregados y mayor para roturas. Antes de 1.0 reservá los cambios incompatibles para una menor y documentá cómo migrar. Fijá versiones exactas. No uses `latest` en la página.
- Cada entrega debe identificar el commit y los contratos por red de `src/stellar/deployments.json`. El SDK sella solo en Testnet. Ambos verifican sorteos de las dos redes, no eventos v3. Al cambiar los contratos reconstruí y probá ambos paquetes, incluidos recibos históricos. Un verificador viejo puede desconocer el contrato nuevo o seguir confiando en uno retirado.
- Solo tras autorización y revisión independiente, compará los paquetes con un segundo armado limpio, publicá las huellas junto a la versión y comprobá la procedencia. Preferí [publicación de confianza](https://docs.npmjs.com/trusted-publishers/) ligada al repositorio, flujo y entorno aprobados, con lectura del código y permiso de identidad solo para publicar. Sin token permanente. Exigí doble factor a quienes administran los paquetes.
- Si falla una versión, frená la distribución, marcala como obsoleta en npm con el motivo y la alternativa, avisá a quienes la usan y volvé a fijar el HTML, las huellas y los paquetes en la última versión segura compatible. Si ya no es confiable su contrato, suspendé la comprobación hasta corregir. Nunca reutilices la versión. Una copia en caché o alojada por terceros no se puede retirar a distancia.
