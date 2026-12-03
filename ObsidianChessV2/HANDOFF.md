# Handoff de backend

[[INICIO|Volver a Inicio]]

## Modalidades x4, ritmos y volumen · 3 de diciembre de 2026

**Rama:** `feature/backend`. Las modalidades y los seis ritmos están disponibles en Crear partida. Las salas antiguas conservan el modo de eliminación. El menú propone FFA y diez minutos para salas nuevas.

- `POST /api/rooms` acepta `name`, `mode` (`ffa`, `teams`, `classic`) y `rhythm` (claves de `lib/modes.ts`). Los clientes antiguos que omiten los ajustes reciben eliminación y diez minutos.
- La sala pública expone `mode`, `rhythm`, `timeControlMs` y `clock`. No se envía el historial interno de repetición. Usar `status === "finished"` y `game.outcome.winners` para equipos, tablas y empates por puntos. El campo antiguo `winner` sigue representando una victoria individual.
- Las acciones `claim` y `team` validan el estado de la partida. Un mensaje de equipo admite texto y una flecha opcional entre dos casillas. El servidor filtra ambos por pareja, también al consultar como espectador.
- Pasaron las 24 pruebas y la compilación de producción. Se verificaron la privacidad entre rivales, los selectores y la creación de sala, el dibujo de flechas en vista plana y la persistencia del volumen al recargar en Chrome. Para repetir las pruebas del motor y los relojes: `npm test`. Para comprobar tipos y compilación: `npm run build`.
- Queda pendiente una sesión manual con cuatro dispositivos y una prueba con Redis de producción. Las verificaciones de sala se realizaron con el almacenamiento local.

Ver [[Juego y reglas]] y [[Funciones]].

## Sesión anterior · Creación de partidas de diez minutos

1. Al pulsar **Crear partida**, se pide el nombre del anfitrión (1–20 caracteres tras quitar espacios exteriores). El navegador envía `POST /api/rooms` con `{"name":"Ana"}` y la cabecera `x-player-token`. HTTP 201 devuelve la sala pública con su código en `id`. El anfitrión ya está sentado.
2. El código tiene seis caracteres de letras mayúsculas y números. El invitado escribe el código, pulsa **Unirse**, introduce su nombre y confirma. Antes de esa confirmación sigue libre el asiento. El cliente envía la acción `join` y la sala de espera muestra los nombres.
3. El anfitrión empieza cuando hay entre dos y cuatro participantes. Cada uno tiene diez minutos sin incremento. Solo corre el reloj del turno actual. Si se agota, ese jugador queda eliminado. La sala de espera y las revanchas empiezan con el reloj parado.
4. Para frontend: el código que se copiará al pulsarlo es `room.id`. El reloj del servidor expone `remainingMs` por asiento y `turnStartedAt` en milisegundos Unix. Las partidas anteriores ya empezadas sin reloj mantienen su comportamiento.

## Nombre del juego · 3 de diciembre de 2026

El nombre del juego es **Chess V2** en la portada, la pestaña del navegador, las salas y la documentación. Al abrir el juego, el navegador recupera el asiento y las preferencias guardadas con el nombre anterior. Se verificaron la migración del token de jugador, el título de la portada local y los tipos de TypeScript.

## Última sesión de reglas · 3 de diciembre de 2026

Jordi se encarga del backend. La rama de trabajo del backend es `feature/backend`. Incluye el frontend que sirve de base para probar las reglas en el tablero. Se añadió el enroque desde los cuatro lados y la captura al paso durante la vuelta de turnos. Consulta [[Juego y reglas]] para el comportamiento y [[Funciones]] para el código.

**Verificación de esa sesión.** Pasaron 15 pruebas del motor y la comprobación de TypeScript. La prueba local de la API creó una sala con cuatro jugadores, completó una ronda y rechazó un movimiento mal formado.

## Retomar en este PC

1. Desde la carpeta del repositorio, un nivel por encima de esta bóveda, ejecuta `git status -sb`.
2. Para verificar cambios, ejecuta `npm test` y `npx tsc --noEmit`.
3. Si faltan dependencias, ejecuta `npm ci`. Arranca con `npm run dev` y abre la URL que muestre la terminal.
4. Usa una partida nueva para probar el enroque. Las partidas anteriores no registraban si el rey o las torres ya se habían movido.

Para el próximo relevo, anota fecha, rama, qué cambió, qué probaste y qué queda en [[Pendientes]].

## Sala de espera · Contrato para frontend

- La respuesta de sala incluye `hostSeat` (0 rojo, 1 azul, 2 amarillo, 3 verde o `null`). Sirve para mostrar quién organiza la partida. `isHost` indica si ese rol corresponde al navegador actual.
- Para cambiar de color en la sala de espera, el jugador vuelve a enviar `POST /api/rooms/{id}` con su mismo token y `{"action":"join","name":"Ana","seat":2}`. Si el color está ocupado, recibe HTTP 409 y conserva su asiento. Tras empezar, los puestos quedan fijos.
- Para reducir datos, después de la primera carga se puede consultar `GET /api/rooms/{id}?since=12`, donde 12 es la última versión recibida por ese mismo jugador en esa sala. HTTP 204 indica que no hay cambios y no lleva JSON. HTTP 200 devuelve la sala actualizada. Al cambiar de sala o de identidad hay que empezar con una consulta completa.
- La revancha se pide con `{"action":"rematch"}` cuando la partida ha terminado. Solo puede pedirla el anfitrión.
- Para el frontend quedan los controles para cambiar de color, la etiqueta del anfitrión y el uso de la consulta por versión. Las preferencias personales de sonido y vista pueden guardarse en el navegador.
