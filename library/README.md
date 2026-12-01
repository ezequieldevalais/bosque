# Biblioteca de referencias

Fotos y datos para reconstruir el barrio a escala. Todo objeto del mapa debería poder rastrearse a una o más fotos.

- `photos/` fotos tomadas en el lugar. `aerial/` capturas de Maps (cenital con regla, oblicua 3D).
- `photos.json` índice: por foto `id`, `file`, `location {lat,lng,confidence}`, `heading_deg` (hacia dónde mira, 0=norte), `camera_height_m`, `subject`, `tags`, `sees` (ids de `catalog.json`), `notes`.
- `catalog.json` objetos identificados: `id`, `category` (suelo, planta, arbol, casa, mobiliario), `name`, `detail`, `photos`, `confirmed`. Lo no confirmado queda en `confirmed:false`.

Agregar una foto: copiarla a `photos/`, sumar su entrada en `photos.json` (con la ubicación: link de Maps `?q=loc:lat,lng`) y referenciar los objetos que muestra.

Privacidad: `photos/`, `aerial/` y `photos.json` NO se versionan (ubicación exacta de una vivienda, patente visible, imágenes de Google). Ver `.gitignore`.
