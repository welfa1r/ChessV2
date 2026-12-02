# Tareas faltantes

Estado al 2 de diciembre de 2026, 23:50 (rama `feature/frontend`). Solo frontend.

## Hecho hasta ahora

- Menú de bienvenida con intro del tablero en cruz, voz del narrador y menú dorado.
- Tablero 3D en tiempo real (three.js) con vista Fija y Libre 3D, piezas del modelo de AlexEsfell y movimiento en arco.
- Efectos 3D al capturar dama o torre y al coronar en dama: partículas en GPU, piezas que se rompen y cámara de cinemática.
- Cinemáticas 2D (Ascensión, Caída de la Dama/Torre, Invocación) para el tablero plano.
- Música de fondo (menú y partida), voces del locutor y panel de pruebas en la sala.
- Recursos 3D colocados en el tablero (`components/board3d/vfxModels.ts`): `explosion.glb`, `tomes.glb`, `magic-ring-red.glb` y `aperture.glb`.
- Arreglado el fallo de la pantalla blanca: los efectos lanzados desde otro efecto se perdían y la luz del destello se quedaba encendida.

## Pendiente, por prioridad

### 1. Momentos importantes (efectos grandes)

- [x] **Cae un reino**: círculo mágico bajo su rey, explosión con `explosion.glb` (×2,4) y su ejército se rompe en oleada. Título "¡UN REINO HA CAÍDO!".
  - [ ] Falta enganchar la voz `fallen` (ahora suena la de `eliminated`).
- [x] **Victoria**: cámara que gira alrededor del rey ganador, su tomo vuela hasta él y brilla, confeti 3D de su color.
- [ ] **Duelo final** (quedan 2 reinos): aviso épico, voz `duel` y `setMusicIntensity(true)` (ya existe en `components/fx/music.ts`).
- [x] **Jaque**: `magic-ring-red.glb` bajo el rey amenazado, latiendo mientras dure el jaque.
  - [ ] Revisar en una partida real que el círculo se ve bien (en el panel de pruebas el bot azul no tiene rey).

### 2. Recomendables

- [ ] **Doble jaque** (o dos reyes en jaque a la vez): rayo que se divide. Voz `doublecheck`.
- [ ] **Racha**: el mismo jugador captura en 3 turnos seguidos. Aura de su color en sus piezas. Voz `streak` ("¡Imparable!").
- [x] **Inicio de partida**: `aperture.glb` se abre en el centro.

### 3. Detalles que dan vida al tablero

- [x] Un tomo de `tomes.glb` flotando en la esquina de cada reino (Knight→Azul, Warlock→Rojo, Arcanist→Verde, Blacksmith→Amarillo). Brilla y gira más rápido en su turno.
- [x] Selección de pieza: `aperture.glb` pequeño bajo la pieza elegida.
- [ ] Abandono: las piezas del reino se vuelven grises y caen.
- [ ] Coronación a caballo con un efecto propio, distinto del de la dama.

### 4. Para que funcionen los eventos nuevos

- [ ] Detectar en `components/fx/useGameFx.ts` los eventos nuevos: `duel` (quedan 2 vivos), `doublecheck` y `streak`. Llamar a `speak(...)` y a `setMusicIntensity(...)`.
- [ ] Añadir sus botones en `components/TestPanel.tsx`: Cae un reino, Duelo final, Doble jaque, Racha y Selección.

### 5. Rendimiento y pruebas

- [ ] **Victoria**: medir de nuevo. Ya no usa la tormenta de rayos ni el confeti en HTML (ahora es confeti 3D), y los destellos usan un grupo fijo de luces.
- [ ] **Jaque**: medir de nuevo el tirón al empezar (las luces ya no se crean en cada efecto).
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
4. En desarrollo, `?dtmax=0.2` en la URL de la sala hace que los efectos vayan a su ritmo real aunque el ordenador vaya lento.
