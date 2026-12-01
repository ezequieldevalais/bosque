# Especificaciones de elementos (`library/specs/<tipo>/<id>.json`)

Contrato entre el agente **detallista** (escribe) y el agente **constructor** (lee). Un archivo por elemento o por especie/variante.

## Tipos (carpetas)
`construcciones/` · `arboles/` · `arbustos-plantas/` · `casas/` · `piedras-borde/` · `camino-terreno/` · `pasto-suelo/` · `mobiliario/`

## Campos comunes (obligatorios)
| campo | contenido |
|---|---|
| `id` | kebab-case, igual al nombre del archivo |
| `type` | una de las carpetas de arriba |
| `name` | nombre en castellano |
| `status` | `confirmed` (lo confirmó el usuario) o `tentative` |
| `confidence` | 0–1 de TODO el spec |
| `sources` | `[{photo: "<id de photos.json>", region: "texto o [x0,y0,x1,y1] en px", note}]` |
| `unknown` | lista de lo que NO se pudo determinar (nunca rellenar con inventos) |
| `placement` | dónde va en el mapa (ver abajo) |
| `render_hints` | indicaciones para el constructor (ver abajo) |

Todo número va con rango y su método: `{"value": 12, "range": [9, 15], "unit": "m", "how": "comparado con el auto (4 m) en foto-004"}`.

## `placement`
- puntual: `{"px": [x, y]}` sobre `public/imagery/bosque.png`, más `rot_deg` (horario en la imagen).
- lineal: `{"polyline_px": [[x,y],...]}` (caminos, hileras de piedras/abetos).
- área: `{"polygon_px": [[x,y],...]}` (pasto, bosque).
- por densidad: `{"area_ref": "<id>", "density_per_100m2": n, "rule": "texto"}`.

## Por tipo (campos extra)
- **construcciones**: `kind` (trailer, choza, cabana, invernadero, cancha, gimnasio, tanque, pozo…), `placement {center_px,w_m,d_m,rot_deg}` (w_m a lo largo de rot_deg; px con y hacia abajo), medidas y alturas con rango, `user_facts`, `unknown`.
- **arboles / arbustos-plantas**: `species {common, scientific, confidence, alternatives[], distinguishing_features[]}`, `form` (cónico, columnar, redondo…), `dimensions {height_m, crown_diameter_m, trunk_diameter_m}`, `foliage {colors_hex[], texture, density, season}`, `trunk {color_hex, bark}`, `branching`, `flowers_fruits`.
- **casas**: `module` (S1–S6 / tejas), `footprint_m` (polígono en metros locales o `{w,d}` por ala), `wings[]`, `walls {material, color_hex, texture}`, `roof {type, pitch_deg, material, color_hex, overhang_m, eave_height_m, ridge_height_m}`, `gables {style, timber_color_hex}`, `base {material, height_m, color_hex}`, `openings[] {kind, w_m, h_m, count, frame_color_hex}`, `chimney`, `extras[]`.
- **piedras-borde**: `size_cm {min, typical, max}`, `shape`, `colors_hex[]`, `spacing_m`, `along` (id de camino), `side` (izq/der), `embed_depth`.
- **camino-terreno**: `material` (ripio…), `width_m`, `colors_hex[]`, `crown_cm`, `edge`, `features[]` (charcos, baches), `texture_ref`.
- **pasto-suelo**: `height_cm`, `colors_hex[]`, `density`, `species_mix[]` (p. ej. diente de león), `bare_patches`.
- **mobiliario**: `dimensions_m`, `materials`, `colors_hex[]`, `parts[]`.

## `render_hints`
`{"technique": "instanced | mesh | texture | decal", "lod": [...], "triangle_budget": n, "variations": n}`

## Reglas
- Escala: 1 unidad = 1 m. Referencias: auto Ford Fiesta ≈ 4,0 m de largo; puerta ≈ 2,0 m; persona ≈ 1,7 m.
- Si no se sabe, va en `unknown` y `confidence` baja. No inventar especies: ofrecer `alternatives` y las marcas visibles que las distinguen.
