# Bosque de Abetos – Etapa 1 (mapa fiel con imágenes de Maps) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visor three.js del recorte del barrio (cuadrilátero medido con la regla de Google Maps, ~920,85 m de perímetro) con la imagen satelital texturizada a escala real en metros.

**Architecture:** Una imagen satelital limpia (sin regla/pin/avatar) + un `calibration.json` con las 4 esquinas en píxeles y la escala px/m. Un módulo puro convierte píxeles → metros locales (x=este, z=sur, y=arriba) y construye una geometría de 4 vértices con UV = píxeles de las esquinas, así no hace falta re-muestrear ni rotar la imagen: el norte queda en -z. La escena es un plano con esa textura, OrbitControls y una grilla de referencia.

**Tech Stack:** Vite, three (+ `three/examples/jsm/controls/OrbitControls`), TypeScript, Vitest.

**Spec:** Pedido del usuario en la conversación (2026-11-30); captura de referencia `/private/tmp/claude-501/-Users-ezequieldevalais-src-bosque/5768deda-e3bd-4928-a744-408e6c4fdce5/images/1.png` (1126×893 px). Vista de Maps: https://www.google.com/maps/@-41.1499781,-71.32661,589m/data=!3m1!1e3

## Global Constraints

- Unidades: 1 unidad three = 1 metro. Ejes: +x este, -z norte, +y arriba.
- Solo imágenes de Maps en esta etapa (nada generado, nada de otras fuentes de imagen).
- Imágenes capturadas a mano desde Maps (captura de pantalla); NO scrapear tiles ni usar la API de tiles fuera de Google Maps (ToS). El uso es personal/no comercial.
- Esquinas de la regla en la captura de referencia (px, origen arriba-izquierda), sentido horario: W=(211,399), N=(598,66), E=(945,462), S=(545,786). Perímetro real 920,85 m ⇒ escala ≈ 2,239 px/m (estimación; se recalcula con la imagen limpia).
- Colorspace: textura `SRGBColorSpace`.

## Review Focus

- Imagen limpia con encuadre distinto al de la captura anotada → las esquinas en px no coinciden: `calibration.json` debe referirse siempre a la imagen que se carga (test: UV derivados de `imageSize` del JSON, no hardcodeados).
- Esquinas en sentido antihorario o mal ordenadas → triángulos invertidos (cara oculta): test de orientación de normales hacia +y.
- Textura sin `colorSpace` sRGB → se ve lavada/oscura: assert en el factory de textura.
- Imagen no potencia de 2 o enorme (>8192) → fallo/blur: se valida tamaño al cargar y se usa `anisotropy` máxima.
- Ventana redimensionada → canvas/cámara deformados: test manual en paso de verificación de Task 5.

---

### Task 1: Scaffold

**Files:**
- Create: `package.json`, `index.html`, `src/main.ts`, `tsconfig.json`, `vite.config.ts`, `.gitignore`

- [ ] **Step 1:** `git init && npm create vite@latest . -- --template vanilla-ts`, luego `npm i three && npm i -D @types/three vitest`.
- [ ] **Step 2:** Agregar script `"test": "vitest run"` a `package.json`.
- [ ] **Step 3:** Run `npm run build` — Expected: build OK.
- [ ] **Step 4:** Commit `chore: scaffold vite + three + vitest`.

### Task 2: Imagen limpia + calibración (datos)

**Files:**
- Create: `public/imagery/bosque.png`, `public/imagery/calibration.json`

**Interfaces:**
- Produces: `calibration.json` = `{ "image": "bosque.png", "imageSize": [w, h], "cornersPx": [[x,y],[x,y],[x,y],[x,y]], "perimeterM": 920.85 }` (esquinas horarias empezando por W).

- [ ] **Step 1:** En Maps (satélite, misma vista del link), con la regla puesta anotar las 4 esquinas en px. Sin cambiar zoom ni mover el mapa, borrar la regla y ocultar pin/avatar/etiquetas (capa "Etiquetas" off) y capturar a máxima resolución (pantalla Retina, ventana grande). Guardar como `bosque.png`.
- [ ] **Step 2:** (Mejora de nitidez) Si 2,2 px/m es poco, repetir con zoom mayor en 4 capturas solapadas y unirlas en una sola imagen; recalcular esquinas sobre la imagen unida usando referencias visibles (esquinas de calles/lotes).
- [ ] **Step 3:** Escribir `calibration.json` con los valores medidos sobre la imagen final.
- [ ] **Step 4:** Abrir `bosque.png` y verificar visualmente que no quedan overlays dentro del cuadrilátero.
- [ ] **Step 5:** Commit `data: clean satellite capture + calibration`.

### Task 3: Módulo geo (px → metros)

**Files:**
- Create: `src/geo.ts`
- Test: `src/geo.test.ts`

**Interfaces:**
- Produces:
  - `type Calibration = { imageSize: [number, number]; cornersPx: [number, number][]; perimeterM: number }`
  - `pxPerMeter(c: Calibration): number` — perímetro en px de los 4 lados / `perimeterM`.
  - `pxToLocal(c: Calibration, p: [number, number]): [number, number]` — devuelve `[x, z]` en metros, centrado en el centroide de las 4 esquinas; x=(px-cx)/s, z=(py-cy)/s.

- [ ] **Step 1: Failing tests** en `src/geo.test.ts`: (a) cuadrado de lado 100 px con `perimeterM=40` ⇒ `pxPerMeter == 10`; (b) en ese cuadrado el centroide mapea a `[0,0]` y la esquina superior-izquierda a `[-5,-5]`; (c) un punto con py menor que el centroide da z negativo (norte).
- [ ] **Step 2:** `npx vitest run src/geo.test.ts` — Expected: FAIL (no existe el módulo).
- [ ] **Step 3:** Implementar `pxPerMeter` y `pxToLocal` en `src/geo.ts`.
- [ ] **Step 4:** Run — Expected: PASS.
- [ ] **Step 5:** Commit `feat: px to local meters`.

### Task 4: Geometría del recorte

**Files:**
- Create: `src/parcel.ts`
- Test: `src/parcel.test.ts`

**Interfaces:**
- Consumes: `Calibration`, `pxToLocal` de `geo.ts`.
- Produces: `buildParcelGeometry(c: Calibration): THREE.BufferGeometry` — 4 vértices (y=0), 2 triángulos, atributo `uv` = `(px/w, 1 - py/h)`, normales +y.

- [ ] **Step 1: Failing tests:** con una calibración de cuadrado conocido: (a) `position.count === 4`; (b) UV de la esquina W igual a `(x/w, 1-y/h)` calculado a mano; (c) normal calculada del primer triángulo tiene `y > 0` (orientación correcta, Review Focus 2).
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Implementar con `BufferGeometry` + `setIndex`; orden de índices elegido para que la normal apunte a +y (con z=sur hacia el espectador, el orden horario visto desde arriba W,N,E,S es el correcto; verificar con el test).
- [ ] **Step 4:** Run — Expected: PASS.
- [ ] **Step 5:** Commit `feat: parcel geometry with image UVs`.

### Task 5: Escena, textura y controles

**Files:**
- Modify: `src/main.ts`, `index.html` (canvas a pantalla completa)
- Create: `src/scene.ts`

**Interfaces:**
- Consumes: `buildParcelGeometry`, `calibration.json`.
- Produces: `startScene(container: HTMLElement, c: Calibration, textureUrl: string): void`.

- [ ] **Step 1:** Implementar `startScene`: `WebGLRenderer` (antialias, `setPixelRatio(min(dpr,2))`), `PerspectiveCamera` inicial ~200 m sobre el centro mirando hacia abajo inclinado 55°, `OrbitControls` con `maxPolarAngle = π/2 - 0.05` y `minDistance 5`, `maxDistance 800`; `MeshBasicMaterial({ map })` (sin luces: la foto ya trae sombras), `texture.colorSpace = SRGBColorSpace`, `texture.anisotropy = renderer.capabilities.getMaxAnisotropy()`, `GridHelper` 50 m al lado del plano (y=0.05), `AxesHelper`/flecha "N" en -z. Listener `resize` que actualiza cámara y renderer.
- [ ] **Step 2:** En `main.ts`, `fetch('/imagery/calibration.json')` y llamar `startScene`.
- [ ] **Step 3:** `npm run dev` y verificar en el navegador: la imagen se ve nítida, la vía "Campichuelo" y las casas coinciden con la captura de Maps, sin overlays; orbitar/zoom funciona; redimensionar la ventana no deforma.
- [ ] **Step 4:** Verificación de escala: medir en la escena (distancia entre dos esquinas adyacentes, loggeada en consola) y comparar con los 230 m aprox. por lado de la regla (tolerancia ±3 %).
- [ ] **Step 5:** Commit `feat: scene with calibrated satellite texture`.

### Task 6: Pasada de fidelidad

**Files:**
- Modify: `src/scene.ts`

- [ ] **Step 1:** Comparar lado a lado con Maps: si se ve borroso, volver a Task 2 Step 2 (más resolución); si el color difiere, confirmar `colorSpace` y `toneMapped=false` en el material.
- [ ] **Step 2:** Agregar tecla `T` para vista cenital ortográfica (comparar 1:1 con Maps) y tecla `G` para ocultar la grilla.
- [ ] **Step 3:** Commit `feat: top-down compare view`.

### Task 7 (opcional, "Etapa 1.5"): Relieve

Maps satelital no trae altura. Decidir tras ver Task 6 si hace falta un DEM abierto (p. ej. Terrarium/Copernicus 30 m, resolución muy gruesa para 230 m) y subdividir el plano con desplazamiento. Fuera del alcance mientras el plano plano sea aceptable.

---

## Self-review

- Cobertura: recorte con regla (T2-T4), fidelidad (T2, T5, T6), escala real (T3, T5 step 4). El uso de imágenes generadas queda explícitamente para etapa 2.
- Tipos consistentes: `Calibration`, `pxToLocal`, `buildParcelGeometry`, `startScene` coinciden entre tareas.
- Proporción: plan corto, sin cuerpos de código.
