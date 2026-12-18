# Las ramas

Cómo se nombra, se trabaja y se sube una rama en Tinkazo. Lo demás del pedido (qué trae, cómo se revisa y quién une) y el reparto de zonas están en [CONTRIBUTING.md](../../CONTRIBUTING.md#las-zonas).

Lo esencial: una rama por issue, que nace de `main` al día, y un pedido que apunta a `main`. Nada se sube directo a `main`, y unir un pedido a `main` publica tinkazo.app de inmediato.

## El nombre

```
<tipo>/issue-<número>-<de-qué-se-trata>
```

Por ejemplo, `fix/issue-123-cierre-de-sala`. El número de los ejemplos de esta guía es inventado: en tu rama va el de tu issue.

- El tipo va en inglés, como en la convención más usada para nombrar ramas. Lo que sigue va en español, como el resto del repositorio.
- Minúsculas, palabras separadas con guiones, sin tildes ni eñes, y corto: de tres a cinco palabras después del número.
- El número es el del issue. Si el cambio no tiene issue, primero se abre uno con el formulario que corresponda.

## Los tipos

| Tipo | Cuándo se usa | Ejemplo |
|---|---|---|
| `feature/` | Algo nuevo para quien usa Tinkazo: una pantalla, un juego, una opción | `feature/issue-123-nombres-de-juegos` |
| `fix/` | Algo que anda mal y puede esperar el ciclo normal de revisión | `fix/issue-123-cierre-de-sala` |
| `hotfix/` | Algo roto en producción (tinkazo.app, la red principal, un servicio desplegado) o en la semana de un evento, que no puede esperar | `hotfix/issue-123-sello-no-entra` |
| `refactor/` | Cambia cómo está escrito el código sin cambiar lo que hace: las mismas pruebas pasan y no hay texto visible nuevo | `refactor/issue-123-partir-campana-sala` |
| `docs/` | Solo documentos, guías o comentarios | `docs/issue-123-guia-de-ramas` |
| `chore/` | Dependencias, integración continua, guiones y configuración | `chore/issue-123-subir-version-de-vitest` |

Un `hotfix/` lleva el cambio más chico que arregla el problema y nada más. Sigue el mismo camino que cualquier rama (nace de `main`, pedido contra `main`, revisión de la dirección), y se avisa en el issue que es urgente. Lo que haga falta ordenar después va en otro issue con su propia rama.

## Paso a paso

Estos pasos son para quien trabaja en el repositorio original. Desde una copia propia, `origin` es tu copia y su `main` puede estar viejo. Agregá una vez el repositorio original con `git remote add upstream https://github.com/nema1502/tinkazo.git`. Después, en todo lo que sigue, `main` se trae de ahí, con tres reemplazos:

- Donde dice `git fetch origin`, va `git fetch upstream`.
- Donde dice `origin/main`, va `upstream/main`.
- Donde dice `git pull --ff-only` sobre `main`, va `git pull --ff-only upstream main`.

La rama se sube siempre a `origin`, la primera vez con `-u` como en el paso 3. Si no querés poner al día tu `main` local, el paso 1 también se cumple con `git fetch upstream` y `git switch -c <rama> upstream/main`, que hace nacer la rama directo del original.

1. Partir de `main` al día. Con `--ff-only`, tu `main` solo avanza: si tiene algo propio, la orden se niega y no mezcla nada.

   ```bash
   git switch main
   git pull --ff-only
   git switch -c fix/issue-123-cierre-de-sala
   ```

2. Trabajar con commits chicos, una idea por commit y el mensaje en español (la forma está en [CONTRIBUTING.md](../../CONTRIBUTING.md#commits)). Antes de cada commit, mirar `git status` y `git diff --staged`, y agregar los archivos por su nombre, nunca con `git add .`.

3. La primera vez, subir la rama. Las veces siguientes alcanza con `git push`.

   ```bash
   git push -u origin fix/issue-123-cierre-de-sala
   ```

4. Abrir el pedido contra `main`, en borrador mientras se trabaja, con la plantilla completa (ver [El pedido](#el-pedido)).

5. Antes de pedir la revisión, poner la rama al día. Primero se trae lo que haya llegado a tu rama en GitHub, porque la dirección a veces suma un arreglo en un commit aparte. Después se trae lo nuevo de `main` con rebase, que deja tus commits encima de lo último de `main`. Nunca con merge.

   ```bash
   git pull --rebase
   git fetch origin
   git rebase origin/main
   ```

   Si el rebase se frena por un conflicto, git dice en qué archivos. Se resuelven, se agregan con `git add` y se sigue con `git rebase --continue`. Con `git rebase --abort` la rama vuelve a como estaba antes de empezar.

6. Correr de nuevo lo que pide [CONTRIBUTING.md](../../CONTRIBUTING.md) en la sección Qué se corre antes de pedir la revisión. Un rebase puede romper lo que antes pasaba.

7. Subir la rama como dice [Subir después de un rebase](#subir-después-de-un-rebase) y pasar el pedido a listo.

## El pedido

Con la rama subida, el pedido se abre contra `main` con tres cosas:

- **El título:** la primera línea del commit, o la frase que resume la rama si tiene varios. En español, de 72 caracteres o menos, desde quien usa lo que cambia.
- **El cuerpo:** la plantilla de [.github/pull_request_template.md](../../.github/pull_request_template.md) completa, sin sus comentarios. Se marca solo lo que de verdad se comprobó. `Closes #N` va solo si el issue queda hecho entero. Si queda algo, va `Refs #N`.
- **El enlace:** `https://github.com/nema1502/tinkazo/compare/main...<rama>?expand=1`. Si se le suman `&title=` y `&body=`, con el texto codificado para una dirección, el formulario de GitHub abre ya completo. Desde una copia propia, la rama va con tu usuario delante: `main...<usuario>:<rama>`.

## Subir después de un rebase

El rebase reescribe los commits de la rama, así que la rama que ya está en GitHub no se puede actualizar con un `git push` común. Se sube así, y solo así:

```bash
git push --force-with-lease --force-if-includes
```

- `--force-with-lease` primero comprueba que la rama en GitHub siga como estaba cuando la trajiste por última vez. Si alguien subió algo mientras tanto, se niega y no pisa nada.
- `--force-if-includes` cubre el caso que el anterior deja pasar: si hiciste `git fetch` y no trajiste a tu rama lo que llegó, también se niega. Pide git 2.30 o más nuevo.

Reglas que no cambian:

- Nunca `git push --force` a secas: pisa lo que haya sin mirar.
- Nunca en `main` (GitHub además lo bloquea) y nunca en la rama de otra persona.
- La rama se pone al día antes de pedir la revisión. Si el pedido ya estaba aprobado, cualquier subida nueva descarta la aprobación y hay que pedirla otra vez: avisá en el pedido.
- Si el issue lleva la etiqueta `en integración`, la rama queda quieta: la está integrando la dirección.
- Otra forma, sin forzar desde tu máquina: el botón *Update branch* del pedido en GitHub, con la opción de rebase. Después, antes de seguir trabajando, traé la rama con `git pull --rebase`.

### Si la subida se niega

No la destrabes con `--force`. Quiere decir que en GitHub hay commits que tu rama no tiene, casi siempre un arreglo que la dirección sumó a tu pedido. Traelos, volvé a poner la rama al día y repetí la subida:

```bash
git pull --rebase
git rebase origin/main
```

Desde una copia propia, entre las dos órdenes va `git fetch upstream` y el rebase es sobre `upstream/main`.

Después corré otra vez las pruebas y la misma orden de subida.

Si tu rebase anterior tuvo un conflicto que resolviste a mano, esta receta puede volver a pedirlo, a veces en un commit que no es tuyo. En ese caso, o si no queda claro por qué se niega, `git rebase --abort` deja la rama como estaba. No fuerces: pedí ayuda en el pedido.

## Cuando el pedido se une

La dirección une con squash, que deja todos los commits del pedido en uno solo en `main`, o con rebase.

Si la dirección unió tu pedido dentro de un paquete con otros, el tuyo figura como cerrado y no como unido. En ese caso todavía no sigas con lo de abajo: esperá a que la dirección confirme en el issue que tu cambio ya está en `main`, y recién entonces borrá la rama, la local y la de GitHub.

Cuando tu pedido figura como unido, o la dirección ya confirmó el paquete en el issue:

```bash
git switch main
git pull --ff-only
git branch -d fix/issue-123-cierre-de-sala
```

Desde una copia propia, la segunda orden es `git pull --ff-only upstream main`.

`git branch -d` borra la rama solo si todo lo que tiene ya está en GitHub, y avisa que todavía no la ve unida a `main`: con squash o con rebase los commits de `main` son otros, así que ese aviso es normal.

Si se niega, no la fuerces sin mirar. Puede ser que te quede un commit sin subir, o que la rama de GitHub ya se haya borrado y git no tenga con qué comparar. Comprobá en GitHub que el pedido figura como unido y que el último commit de tu rama, el que muestra `git log -1 fix/issue-123-cierre-de-sala`, está entre los commits del pedido. Compará por el mensaje, porque una puesta al día les cambia el identificador. Si está, no te queda nada sin subir, aunque después del tuyo haya commits de la dirección. Si tu pedido figura cerrado dentro de un paquete y no unido, la comprobación del último commit es la misma, y en lugar de que figure como unido alcanza con que la dirección haya confirmado en el issue que tu cambio ya está en `main`. Recién entonces va `git branch -D`, que borra sin comprobar nada.

La rama de GitHub se borra sola cuando el pedido se une: es un ajuste del repositorio. Si hace falta, el pedido conserva el botón *Restore branch* para recuperarla. Si el pedido no se unió solo, la borra quien lo abrió, con el botón *Delete branch* del pedido cerrado y confirmado en el issue.

## Las ramas de antes

Las ramas abiertas antes de esta guía no siguen este formato y no se renombran: un pedido abierto se cerraría. Cada quien decide si borra las suyas. Las nuevas siguen esta guía.
