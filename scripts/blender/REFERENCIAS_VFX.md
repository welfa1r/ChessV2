# Desglose de las referencias de efectos (solo estudio)

Las referencias son fotogramas de un juego con copyright (Master Duel). Están en `REFERECIAS/`, que **no se sube al repo**.
De ellas solo tomamos ritmo, paleta y orden de las capas. Todo el arte de Chess V2 (piezas, anillo, rayos, esquirlas, grietas, textos) es propio y se genera con los scripts de esta carpeta.

## Referencia 1: aparición de Ra (`00_Ra_MASTER_60fps_recorte/frames`, 60 fps)

Cámara cenital fija sobre el tablero, sin cortes. Duración del evento: unos 2,4 s.

| Tiempo (desde que aparece la carta) | Fase | Capas |
|---|---|---|
| 0,00–0,15 s | Entrada | Carta grande (≈2,3×) con fundido |
| 0,20–0,55 s | Caída con giro | La carta encoge hasta su tamaño y gira (18°, 12°, 38°, 52°, 8°, 0°) |
| 0,55–1,00 s | Asiento | Pequeño rebote (0,93 → 1,0) y sombra oscura en la casilla |
| 1,05 s | Carga | Disco rojo bajo la carta |
| 1,05–1,20 s | Estallido | Anillos crema, halo salmón, ~30 espinas y **rayos radiales blancos** (líneas de velocidad) que salen del centro |
| 1,20 s | Pico | Radio ≈ 2,5 casillas; el resplandor tiñe todo el tablero de rosa |
| 1,20–1,65 s | Disipación | Anillos +25 % y fundido; chispas blancas sueltas |
| 2,15–2,35 s | Secuela | Grietas oscuras en el tablero alrededor de la casilla |

Colores medidos: disco `#D6573F`–`#F06251`, halo `#F2886D`, anillos y espinas `#FDF0DB`, rayos `#FFFFFF`/`#FDF4DF`, sombra `#6B5426`, grietas `#3B2A12`.

## Referencia 2: segunda aparición de Slifer (`06_Slifer2_Aparicion/resumen_evento.jpg`, 30 fps)

Mismo esquema que Ra, con un **plano previo a pantalla completa** de la criatura (37,10 s) antes de volver al tablero. Orden: plano de presentación → carta cae (37,27–38,10 s) → disco rojo (38,27 s) → estallido con rayos y flash blanco (38,43–38,60 s) → el destello se reduce a un aura sobre la carta (38,77–38,93 s) → marcador de estadísticas y vuelta a la calma (39,10–39,60 s).

## Lo que se repite (y aplicamos)

1. **Encadenado por fases**: entrada → carga → estallido → disipación → secuela. Cada fase arranca cuando la anterior llega a su pico, nunca a la vez.
2. **Carga corta y estallido muy rápido**: unos 0,15 s del disco al pico. La disipación dura el triple.
3. **Capas del estallido**, de abajo arriba: disco de color, halo, anillos claros, espinas, rayos radiales blancos, flash.
4. **Paleta**: un color fuerte del protagonista + crema/blanco para la energía. Nunca negro.
5. **Secuela** que deja marca (grietas) para que el golpe se recuerde.
6. **Cámara**: fija; el impacto se vende con flash y temblor, no con cortes.

## Cómo lo trasladamos a Chess V2

| Cinemática | Evento | Fases |
|---|---|---|
| Ascensión | Peón corona en Dama | Peón aparece → carga (rayos que convergen, chispas, temblor) → columna de luz → flash y aparece la Dama → onda (anillo propio) + rayos hacia fuera + temblor → texto "¡Ascensión!" |
| Caída de la Dama | Se captura una Dama | Dama en el centro → embiste el atacante → impacto (flash y rayos del color del atacante, temblor) → grietas que crecen en la Dama → estalla en esquirlas del color de la víctima → texto "¡Dama derribada!" |
| Caída de la Torre | Se captura una Torre | La misma, más corta |

Elementos renderizados con Blender (`render_vfx.py`) como tiras de fotogramas en blanco con transparencia, que el CSS usa como máscara para teñirlas del color de cada jugador:

- `public/fx/rays-sheet.webp`: rayos radiales (líneas de velocidad) que salen del centro.
- `public/fx/shards-sheet.webp`: esquirlas que saltan desde el centro y caen.
- `public/fx/cracks-sheet.webp`: grietas que crecen desde el centro.
