# Funciones

[[INICIO|Volver a Inicio]]

| Función actual | Dónde mirar en el repositorio |
| --- | --- |
| Configurar modalidad y ritmo, gestionar el reloj y la revancha | `lib/modes.ts`, `lib/rooms.ts` y `lib/rooms.test.ts` |
| Cambiar el volumen de la música, los efectos y las voces | `components/VolumeControl.tsx` y `components/fx/` |
| Enviar mensajes y flechas a la pareja | Acción `team` en la API de la sala |
| Crear una sala, elegir asiento, empezar y pedir revancha | `lib/rooms.ts` y `app/api/rooms/` |
| Validar movimientos, jaques, promociones, eliminaciones y victoria | `lib/chess4.ts` |
| Comprobar el motor con posiciones reproducibles | `lib/chess4.test.ts` |
| Mostrar los movimientos legales y elegir la promoción | `components/RoomClient.tsx` |
| Jugar en el tablero 3D y cambiar la cámara | `components/board3d/` |
| Guardar las salas en memoria en local y usar Redis en producción | `lib/store.ts` |

Las funciones propuestas van en [[Ideas]]. Añade aquí cada función cuando esté implementada e indica cómo probarla.
