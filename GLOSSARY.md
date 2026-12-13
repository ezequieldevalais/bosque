# Glosario

**Base**: La casa donde empieza y termina el juego. No es una de las "casas" del mapa en general (casa 4, etc.), sino la de partida y llegada. _Evitar_: "casa principal".

**Lugar**: Uno de los 5 sitios fijos del juego. Todos los Equipos pasan por los mismos 5 Lugares, en distinto orden. Nombres: 1 Cancha de fútbol, 2 Tanque de agua, 3 Casa del árbol abandonada, 4 Arena de gladiadores, 5 Pasillo de abetos secreto (`LUGAR_NOMBRES` en `src/race/lugares.ts`).

**Equipo**: Uno de los 3 grupos predefinidos con color, de hasta 4 personas, cada una con su teléfono. Con que una sola persona escanee, todo el Equipo avanza.

**Recorrido**: El orden en que un Equipo visita los 5 Lugares. Distinto para cada Equipo. El último Lugar de cada Recorrido es distinto del de los otros Equipos, y dos Equipos nunca tienen el mismo Lugar en el mismo número de Pista. Un Equipo va en sentido contrario a los otros dos para que no se acompañen.

**Vista cenital**: La vista desde arriba del mapa. Aparece de nuevo con cada Pista nueva.

**Pista**: La indicación del próximo Lugar al que ir, marcada en el mapa. Un Equipo ve una sola Pista a la vez, y nunca las de otros Equipos. Se muestra como **Baliza** en los primeros Lugares y como **Cofre** en el último.

**Baliza**: Marcador de una Pista intermedia (Lugares 1 a 4 del Recorrido).

**Cofre**: Marcador de la Pista final (Lugar 5 del Recorrido). Ahí están los caramelos.

**Código QR**: Cartel impreso, uno por Equipo en cada Lugar, con un código único y corto. Al escanearlo, el Equipo avanza a la próxima Pista. El del Lugar 5 indica volver a la Base.

**Administrador**: Perfil con contraseña, elegible desde el selector de Equipos. Arranca el juego para todos a la vez.

**Carrera**: El juego completo: de la Base, por los 5 Lugares del Recorrido, y de vuelta a la Base. Se mide con un temporizador por Pista.
