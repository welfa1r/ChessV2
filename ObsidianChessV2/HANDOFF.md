# Handoff de backend

[[INICIO|Volver a Inicio]]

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
