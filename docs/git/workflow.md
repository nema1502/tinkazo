# Las ramas

Cómo se nombra, se trabaja y se sube una rama en Tinkazo. Lo demás del pedido (qué trae, cómo se revisa y quién une) está en [CONTRIBUTING.md](../../CONTRIBUTING.md), y el reparto de zonas en el [issue 277](https://github.com/nema1502/tinkazo/issues/277).

Lo esencial: una rama por issue que cambia código, que nace de `main` al día, y un pedido que apunta a `main`. Nada se sube directo a `main`, y unir un pedido a `main` publica tinkazo.app de inmediato.

## El nombre

```
<tipo>/issue-<número>-<de-qué-se-trata>
```

Por ejemplo, `fix/issue-231-cierre-de-sala` o `feature/issue-258-nombres-de-juegos`.

- El tipo va en inglés, porque es la convención que reconocen GitHub y las herramientas. Lo que sigue va en español, como el resto del repositorio.
- Minúsculas, palabras separadas con guiones, sin tildes ni eñes, y corto: de tres a cinco palabras después del número.
- El número es el del issue. Si el cambio no tiene issue, primero se abre uno con el formulario que corresponda.

## Los tipos

| Tipo | Cuándo se usa | Ejemplo |
|---|---|---|
| `feature/` | Algo nuevo para quien usa Tinkazo: una pantalla, un juego, una opción | `feature/issue-258-nombres-de-juegos` |
| `fix/` | Algo que anda mal y puede esperar el ciclo normal de revisión | `fix/issue-231-cierre-de-sala` |
| `hotfix/` | Algo roto en producción (tinkazo.app, la red principal, un servicio desplegado) o en la semana de un evento, que no puede esperar | `hotfix/issue-301-sello-no-entra` |
| `refactor/` | Cambia cómo está escrito el código sin cambiar lo que hace: las mismas pruebas pasan y no hay texto visible nuevo | `refactor/issue-290-partir-campana-sala` |
| `docs/` | Solo documentos, guías o comentarios | `docs/issue-277-guia-de-ramas` |
| `chore/` | Dependencias, integración continua, guiones y configuración | `chore/issue-280-vitest-5-1` |

Un `hotfix/` lleva el cambio más chico que arregla el problema y nada más. Sigue el mismo camino que cualquier rama (nace de `main`, pedido contra `main`, revisión de la dirección), y se avisa en el issue que es urgente. Lo que haga falta ordenar después va en otro issue con su propia rama.

## Paso a paso

1. Partir de `main` al día:

   ```bash
   git switch main
   git pull --ff-only
   git switch -c fix/issue-231-cierre-de-sala
   ```

2. Trabajar con commits chicos, una idea por commit y el mensaje en español (la forma está en [CONTRIBUTING.md](../../CONTRIBUTING.md#commits)). Antes de cada commit, mirar `git status` y `git diff --staged`, y agregar los archivos por su nombre, nunca con `git add .`.

3. La primera vez, subir la rama:

   ```bash
   git push -u origin fix/issue-231-cierre-de-sala
   ```

4. Si `main` avanzó, traer los cambios con rebase, nunca con merge: `main` exige historia lineal y no acepta commits de unión.

   ```bash
   git fetch origin
   git rebase origin/main
   ```

5. Abrir el pedido contra `main`, en borrador mientras se trabaja, con la plantilla completa (ver [El pedido](#el-pedido)).

## El pedido

Con la rama subida, el pedido se abre contra `main` con tres cosas:

- **El título:** la primera línea del commit, o la frase que resume la rama si tiene varios. En español, de 72 caracteres o menos, desde quien usa lo que cambia.
- **El cuerpo:** la plantilla de [.github/pull_request_template.md](../../.github/pull_request_template.md) completa, sin sus comentarios. Se marca solo lo que de verdad se comprobó. `Closes #N` va solo si el issue queda hecho entero; si queda algo, `Refs #N`.
- **El enlace:** `https://github.com/nema1502/tinkazo/compare/main...<rama>?expand=1`. Si se le suman `&title=` y `&body=`, con el texto codificado para una dirección, el formulario de GitHub abre ya completo.

Con Claude Code y el skill `pedido` instalado, `/pedido` arma las tres cosas a partir de la rama y sus commits.

## Subir después de un rebase

El rebase reescribe los commits de la rama, así que la rama que ya está en GitHub no se puede actualizar con un `git push` común. Se sube así, y solo así:

```bash
git push --force-with-lease --force-if-includes
```

- `--force-with-lease` primero comprueba que la rama en GitHub siga como estaba cuando la trajiste por última vez. Si alguien subió algo mientras tanto, se niega y no pisa nada.
- `--force-if-includes` cubre el caso que el anterior deja pasar: si hiciste `git fetch` y no trajiste a tu rama lo que llegó, también se niega.

Reglas que no cambian:

- Nunca `git push --force` a secas: pisa lo que haya sin mirar.
- Nunca en `main` (GitHub además lo bloquea) y nunca en la rama de otra persona.
- Si no querés reescribir nada, el botón *Update branch* del pedido en GitHub, con la opción de rebase, trae `main` a la rama sin forzar desde tu máquina. Después, antes de seguir trabajando, traé la rama con `git pull --rebase`.

## Cuando el pedido se une

La dirección une con squash o con rebase. Después:

```bash
git switch main
git pull --ff-only
git branch -D fix/issue-231-cierre-de-sala
```

Con squash, git no reconoce la rama como unida y `git branch -d` se niega: por eso va `-D`, recién después de comprobar en GitHub que el pedido quedó unido. La rama de GitHub se borra desde el pedido.

## Las ramas de antes

Las ramas abiertas antes de esta guía (las `candidata-…`, `guido/…`, `subida-…` y otras) no siguen este formato y no se renombran: un pedido abierto se cerraría. Cada quien decide si borra las suyas. Las nuevas siguen esta guía.
