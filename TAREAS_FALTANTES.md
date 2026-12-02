# Tareas faltantes

Estado al 2 de diciembre de 2026 (último commit revisado: 93aed0f, rama `feature/frontend`). Solo frontend.

## Hecho hasta ahora

- Menú de bienvenida con intro del tablero en cruz, voz del narrador y menú dorado.
- Tablero 3D en tiempo real (three.js) con vista Fija y Libre 3D, piezas del modelo de AlexEsfell y movimiento en arco.
- Efectos 3D al capturar dama o torre y al coronar en dama: partículas en GPU, piezas que se rompen y cámara de cinemática.
- Cinemáticas 2D (Ascensión, Caída de la Dama/Torre, Invocación) para el tablero plano.
- Música de fondo (menú y partida), voces del locutor y panel de pruebas en la sala.
- Recursos 3D ya preparados en `public/models/` pero **todavía sin usar** en el tablero: `explosion.glb`, `tomes.glb`, `magic-ring-red.glb` y `aperture.glb`.

## Pendiente, por prioridad

### 1. Momentos importantes (efectos grandes)

- [ ] **Cae un reino** (jaque mate, rey capturado o ahogado): círculo mágico bajo su rey y explosión con `explosion.glb`, reproducido a ×2–2,5 (unos 3,5 s). Su ejército se desintegra. Voz `fallen` ("¡Un reino ha caído!").
- [ ] **Victoria**: cámara que gira alrededor del rey ganador, su tomo se abre y brilla, y confeti dorado. Voz `win`.
- [ ] **Duelo final** (quedan 2 reinos): aviso épico, voz `duel` y `setMusicIntensity(true)` (ya existe en `components/fx/music.ts`).
- [ ] **Jaque**: `magic-ring-red.glb` bajo el rey amenazado, girando y latiendo mientras dure el jaque.

### 2. Recomendables

- [ ] **Doble jaque** (o dos reyes en jaque a la vez): rayo que se divide. Voz `doublecheck`.
- [ ] **Racha**: el mismo jugador captura en 3 turnos seguidos. Aura de su color en sus piezas. Voz `streak` ("¡Imparable!").
- [ ] **Inicio de partida**: `aperture.glb` se abre en el trono central y aparecen los 4 ejércitos.

### 3. Detalles que dan vida al tablero

- [ ] Un tomo de `tomes.glb` flotando en la esquina vacía de cada reino (Knight→Azul, Warlock→Rojo, Arcanist→Verde, Blacksmith→Amarillo). Su círculo brilla más en el turno de ese reino.
- [ ] Selección de pieza: `aperture.glb` pequeño bajo la pieza elegida.
- [ ] Abandono: las piezas del reino se vuelven grises y caen.
- [ ] Coronación a caballo con un efecto propio, distinto del de la dama.

### 4. Para que funcionen los eventos nuevos

- [ ] Detectar en `components/fx/useGameFx.ts` los eventos nuevos: `duel` (quedan 2 vivos), `doublecheck` y `streak`. Llamar a `speak(...)` y a `setMusicIntensity(...)`.
- [ ] Añadir sus botones en `components/TestPanel.tsx`: Cae un reino, Duelo final, Doble jaque, Racha y Selección.

### 5. Rendimiento y pruebas

- [ ] **Victoria** va a unos 49 fps de media, con tirones de hasta 0,5 s. Revisar el confeti y los efectos 3D a la vez.
- [ ] **Jaque** tiene un tirón de unos 0,4 s al empezar.
- [ ] Probar todo en Chrome con GPU y medir FPS (objetivo: 60 o más). Hacer capturas en el momento del impacto de cada efecto.

### 6. Otros

- [ ] Las escenas de Blender de demostración se perdieron cuando Blender se cerró solo. Si se quieren, se pueden volver a montar con los scripts de `scripts/blender/`.
- [ ] `magic-ring-red.glb` se parece al círculo de transmutación de Fullmetal Alchemist. Si el juego se publica, cambiarlo por un círculo propio hecho en Blender.
- [ ] `.env.example` desapareció de la copia local (lo convirtió en `.env` el entorno). No borrarlo en el repo.
- [ ] Enroque, captura al paso, sistema de puntos y reloj por jugador (pendientes del README; son de reglas y del backend, no de este frontend).

## Cómo probar

1. `npm install` y `npm run dev -- -p 3001`.
2. Entra en http://localhost:3001 → "Crear partida", siéntate, abre "🧪 Pruebas", pulsa "Rellenar sala" y luego "Empezar partida".
3. Usa los botones del panel para lanzar cada efecto.
