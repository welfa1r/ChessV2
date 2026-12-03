# ChessV2 · Chess 2

Ajedrez para **4 jugadores en línea**. Se crea una sala, se comparte el enlace y cada persona elige color: Rojo, Azul, Amarillo o Verde.

Hecho con **Next.js 16 + TypeScript**, listo para desplegar en **Vercel**.

## Cómo se juega

- Tablero en cruz de 14×14 (160 casillas). Cada jugador empieza en un lado.
- Turnos en sentido horario: Rojo → Azul → Amarillo → Verde.
- El rey puede enrocar por ambos lados con una torre original si ninguno de los dos se ha movido. Las casillas intermedias deben estar libres y el rey no puede estar en jaque, pasar por jaque ni acabar en jaque.
- Si un peón avanza dos casillas, un peón rival puede capturarlo al paso moviéndose en diagonal a la casilla que saltó, si sigue vacía. En esta modalidad cada rival tiene la oportunidad en su turno, hasta que vuelva a tocarle al dueño del peón.
- Los peones avanzan hacia el lado contrario y, al llegar a la fila central (la 8ª desde su lado), coronan: el jugador elige dama, torre, alfil o caballo.
- No puedes hacer una jugada que deje a tu rey en jaque.
- Jaque mate o ahogado en tu turno: quedas eliminado y tus piezas desaparecen.
- Si alguien te captura el rey antes de tu turno, también quedas eliminado.
- Gana el último jugador que quede. Esta modalidad de eliminación conserva la promoción en la octava fila del [ajedrez a cuatro de Chess.com](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) y prescinde de su sistema de puntos.
- El anfitrión (el primero que se sienta) puede empezar con 2, 3 o 4 jugadores. Los puestos vacíos no juegan.

## Menú, sonido y voces

- La portada (`app/page.tsx`) tiene una intro animada: "Pulsa para entrar", título que cae con el locutor y después el menú. Se ve una vez por pestaña; luego entra directa al menú.
- Efectos de sonido sintetizados en `components/fx/sfx.ts` y voces del locutor en `components/fx/voice.ts`.
- Las voces son MP3 generados con ElevenLabs (voz "Rogelio") y están en `public/voices/`: `welcome`, `start`, `check`, `promote`, `eliminated`, `win`. Para cambiar una, sustituye el archivo con el mismo nombre.

## Piezas 3D y cinemáticas (Blender)

- La partida se juega en un **tablero 3D en tiempo real** (three.js, `components/board3d/Board3D.tsx`): marco lacado, casillas en relieve, borde y aura del color del turno, piezas 3D de `public/models/pieces.glb` (exportadas con `scripts/blender/export_pieces_glb.py`), movimiento con salto en arco y capturas que salen despedidas.
- Vista **Fija** (detrás de tu lado) o **Libre 3D** (arrastra para girar, rueda para zoom). Si el navegador no tiene WebGL, o con `?plano` en la URL, se usa el tablero plano.

- Las piezas del tablero son renders de Blender en `public/pieces/<color>-<tipo>.webp`. Scripts para volver a generarlas en `scripts/blender/`.
- Al coronar o ganar sale una cinemática de "invocación" (`components/fx/cinematics/Summon.tsx`): la pieza cae girando, rebota y estalla un anillo de energía. El anillo es una tira de 18 fotogramas renderizada con Blender (`scripts/blender/render_ring.py` → `public/fx/ring-sheet.webp`).
- Para volver a renderizar el anillo: `blender -b -P scripts/blender/render_ring.py -- salida 18 384` y unir los fotogramas en una tira horizontal.

## Créditos

- Modelo 3D de las piezas: ["Chess"](https://sketchfab.com/3d-models/chess-3753d6fa947347dd930fa33c038b79b8) de [AlexEsfell](https://sketchfab.com/alexesfell), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Renderizado en 4 colores y recortado para el juego.
- Música de fondo (`public/music/menu.mp3` y `game.mp3`): instrumental original generada con ElevenLabs Music para este proyecto (`scripts/music.mjs`).
- Efecto de explosión (`public/models/explosion.glb`): ["Megumin explosion | VFX test 1"](https://sketchfab.com/3d-models/megumin-explosion-vfx-test-1-oxterium-73de28e7b4364ea69ccd84a92608377c) de [oxterium](https://sketchfab.com/oxterium), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Texturas reducidas a 512 px (`scripts/blender/export_explosion.py`).
- Tomos de los cuatro reinos (`public/models/tomes.glb`): ["Book Set"](https://sketchfab.com/3d-models/book-set-7a473b60447b4ad0a10b7eb26a0d6757) de [Daemon](https://sketchfab.com/daemon), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Texturas reducidas a 512 px (`scripts/blender/export_tomes.py`).
- Círculo mágico rojo (`public/models/magic-ring-red.glb`): ["Magic Ring - Red"](https://sketchfab.com/3d-models/magic-ring-red-08b6d10747ae4319a5d6fb1c2a47be92) de [Noob Model :D](https://sketchfab.com/koontanch), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Texturas en WebP (`scripts/blender/export_tomes.py`).
- Anillo holográfico (`public/models/aperture.glb`): ["科技光圈特效 Technology aperture out"](https://sketchfab.com/3d-models/technology-aperture-out-a47045451f1843bfa69105f84b779717) de [Yuki](https://sketchfab.com/SHLER), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Sin cambios.

## Desarrollo en local

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # pruebas del motor de ajedrez
```

En local las salas se guardan en memoria, así que no hace falta configurar nada. Para probar con varios jugadores, abre la sala en ventanas de incógnito o en navegadores distintos (cada navegador es un jugador).

## Cómo funciona el modo online

- El servidor es quien manda: valida cada jugada en `app/api/rooms/[id]/route.ts` con el motor `lib/chess4.ts`.
- Cada navegador consulta la sala una vez por segundo (polling). Es lo más simple y fiable en Vercel: no necesita servidores siempre encendidos y funciona igual en cualquier red.
- El estado de cada sala se guarda en Redis (Upstash) en producción, porque en Vercel cada petición puede ir a una instancia distinta y la memoria no se comparte. Las salas caducan a las 24 h.
- Cada jugador se identifica con un token aleatorio guardado en su navegador (sin cuentas ni contraseñas).

## Desplegar en Vercel

1. En Vercel, **Add New → Project** e importa `welfa1r/ChessV2` (lo tiene que hacer quien tenga acceso al repo).
2. Framework: Next.js (se detecta solo). No hace falta cambiar nada del build.
3. En el proyecto, ve a **Storage → Create Database → Upstash for Redis** (plan gratuito) y conéctalo al proyecto. Eso crea solas las variables `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
4. Vuelve a desplegar (Deployments → Redeploy).

Sin el paso 3 la web carga, pero las salas no funcionan bien en producción.

## Estructura

```
app/page.tsx                 Inicio: crear o entrar a una sala
app/room/[id]/page.tsx       Página de la sala
components/RoomClient.tsx    Tablero, jugadores y controles
app/api/rooms/route.ts       POST: crear sala
app/api/rooms/[id]/route.ts  GET estado · POST join/leave/start/move/resign/rematch
lib/chess4.ts                Reglas del ajedrez a 4
lib/rooms.ts                 Lógica de salas
lib/store.ts                 Redis (producción) o memoria (local)
```

## Pendiente

  - `types.ts`: los eventos que pueden lanzar una cinemática (inicio, captura, jaque, coronación, eliminación, victoria).
  - `registry.ts`: lista `CINEMATICS` donde registrar cada animación y a qué evento responde (ahora vacía).
  - `CinematicLayer.tsx`: capa a pantalla completa que ya está enganchada a la sala y reproduce la cinemática que toque.
  - Recursos en `public/fx/`. Usar arte y sonido propios: inspirarse en el estilo, no copiar recursos del juego.

- Sistema de puntos como en el modo "todos contra todos".
- Reloj por jugador.
