# Red de caminos de ripio (px sobre public/imagery/bosque.png, norte arriba, ~5,3 px/m)

Trazado verificado en library/aerial/caminos-overlay.png (no versionado; se regenera con el script de verificación). Error ~5 px donde el camino se ve.

```
N ^                                  campichuelo (tramo norte, 8-9 m)
                                          |  (2835,0) ... (2545,1000)
        S2 (arco abierto)                 |
        S1 (óvalo)   S3 (ramal)           |
          \  |  /                         |
   (1515,470)  <-- fin norte del tronco   |
   (1600,583)  <-- empalme S1 / ramal S3  |
        |                                 |
   TRONCO camino-interno-ripio            |
        |                                 |
   (1700,740) --- anillo S4 (círculo; lado oeste = tronco)
   (1700,845)
        |
   (1695,1115)     S5: ramal oeste de la casa 5 (1740,960)-(1760,1160)
        |          S6: ramas (1807,1144)->(1895,1110)->(2050,1200)
   lote/estacionamiento (1595,990) ----------- camino-casa-de-tejas ---> oeste (1190,1050)
        |
   (1838,1275)  <-- codo (empalme tronco / entrada)
        |
   camino-entrada  (1838,1275) -> (1950,1318) -> (2100,1270) -> (2300,1190) -> (2490,1140)
                                                                         |
                                                       INTERSECCION entrada/campichuelo-norte ~(2490,1140)
                                                                         |
   campichuelo (tramo SO) (2495,1150) -> (2200,1310) -> (1950,1395) -> (1669,1643) -> (1353,2090)
                                       (paralelo a la entrada, 10-15 m al sur, cerco vivo en medio)
        bifurcación sur: (1845,1555) -> camino-sur-rama -> (2120,2090)
   camino-oeste: (1180,0) -> (1160,430) -> (1000,680) -> (735,920) -> (430,1180) -> (0,1575)   [sin conexión confirmada con el barrio]
```

## Intersecciones / nodos
| Nodo | px | Conecta |
|---|---|---|
| I0 intersección con calle | (2490,1140) | campichuelo (norte y SO), camino-entrada |
| I1 codo | (1838,1275) | camino-entrada, camino-interno-ripio |
| I2 lote de estacionamiento | (1595,990) | tronco, camino-casa-de-tejas, ramal S5 (~(1740,960)) |
| I3 S4 | (1700,740) y (1700,845) | tronco, camino-anillo-S4 |
| I4 S6/S5 | (1760,1160)/(1807,1144) | tronco, camino-anillo-S5, camino-anillo-S6 (tentativo) |
| I5 S1 | (1600,583) | tronco, camino-anillo-S1, camino-anillo-S3 |
| I6 S2 | (1515,470) | tronco (fin), camino-anillo-S1, camino-anillo-S2 |
| I7 bifurcación sur | (1845,1555) | campichuelo, camino-sur-rama |

## Tramos (ids)
camino-entrada, camino-interno-ripio (tronco), camino-anillo-S1..S6, camino-casa-de-tejas, campichuelo (2 tramos), camino-oeste, camino-sur-rama.

Notas: S3, S5, S6 y el lado este de S4 están parcialmente tapados por árboles/sombras (tentativos). Hay otras pistas visibles fuera de la red (camino rojizo paralelo al noreste, calle LOS MOLLES al este, pista angosta al SE de la casa de tejas) que no se trazaron.
