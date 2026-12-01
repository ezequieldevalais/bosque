# Detalle de elementos y render fiel – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Describir con precisión cada tipo de elemento del barrio a partir de las fotos (estructura, dimensiones, colores, posición, especie) y renderizarlos en three.js con alta fidelidad.

**Architecture:** Dos agentes encadenados por un contrato de datos. `detallista-elementos` escribe `library/specs/<tipo>/<id>.json` (formato en `library/specs/SCHEMA.md`); `constructor-escena-three` lee esos specs y genera módulos `src/elements/*` instanciados, comparando cada tipo contra las fotos desde su punto de toma.

**Tech Stack:** three, TypeScript, Vite, Vitest; agentes en `.claude/agents/`.

**Spec:** pedido del usuario (2026-11-30) y `library/specs/SCHEMA.md`.

## Global Constraints
- 1 unidad = 1 m; norte = −z; base `public/imagery/bosque.png` (~5,3 px/m).
- Nada inventado: lo desconocido va en `unknown`; especies con `alternatives`.
- Hechos del usuario: S1 verde, S2 rojo oscuro, S3 naranja claro, S4 amarillo (el suyo), S5 verde oscuro y S6 azul (provisorios), casa de tejas = 7.º módulo. Los círculos de casas no son de un solo color.
- Fotos y biblioteca no se versionan; el repo es público (sin coordenadas exactas de viviendas ni patentes).
- Presupuesto de render: ≤ 1,5 M triángulos, ≤ 200 draw calls.

## Review Focus
- Casa sin módulo confirmado pintada de un color: debe quedar `sin asignar`/neutra.
- Especie dudosa presentada como certera: el spec trae `confidence` y `alternatives`.
- Polilínea de piedras/camino fuera del terreno o mal orientada: test de bounds contra el recorte.
- Árboles instanciados sobre casas o camino: test de exclusión.
- Escena que supera el presupuesto: reporte de `renderer.info` en cada tipo.

---

### Task 1: Esquema y agentes
**Files:** `library/specs/SCHEMA.md`, `.claude/agents/detallista-elementos.md`, `.claude/agents/constructor-escena-three.md` (ya creados)
- [x] Esquema por tipo, agentes definidos, commit.

### Task 2: Specs de casas (agente detallista)
**Files:** `library/specs/casas/*.json`
- [ ] Lanzar `detallista-elementos` con: "tipo = casas; fotos 003, 004, 007 y aéreas". Una spec por casa visible + casa de tejas.
- [ ] Revisar con el usuario la lista de preguntas (módulo/color de cada casa 1, 2, 3, 5, 6).
- [ ] Verificar que cada spec valida contra `SCHEMA.md` (campos comunes presentes, `px` dentro de la imagen).

### Task 3: Specs de árboles y plantas
**Files:** `library/specs/arboles/*.json`, `library/specs/arbustos-plantas/*.json`
- [ ] Lanzar el detallista: abeto azul, coníferas oscuras, caducifolio grande, espino rojo, retama, conífera dorada, árbol delgado de tronco claro, hileras de abetos del borde este (polilínea).
- [ ] Confirmar con el usuario las especies dudosas (`status: tentative`).

### Task 4: Specs de suelo
**Files:** `library/specs/piedras-borde/`, `camino-terreno/`, `pasto-suelo/`, `mobiliario/`
- [ ] Lanzar el detallista: canto rodado (tamaños, colores, separación), ripio del camino (ancho, color, charcos), polilíneas de Campichuelo y caminos internos, pasto con diente de león, poste con luz.

### Task 5: Construcción (agente constructor), un tipo por vez
**Files:** `src/elements/{house,tree,stones,road,grass,furniture}.ts` + tests, `src/scene.ts` (modo `P` de fotos)
**Interfaces:** cada módulo exporta `build<Tipo>(spec, ctx: {calibration, ground(x,z)}) : Object3D` (puro y testeable).
- [ ] Test que falla por tipo (dimensiones, conteos, bounds) → implementar → test verde.
- [ ] Atajo `P`: cámara en la ubicación/rumbo/altura de cada foto; captura y comparación con la foto real.
- [ ] Ajustar hasta que escala y color coincidan; anotar diferencias restantes.
- [ ] Reportar `renderer.info` (triángulos, draw calls).
- [ ] Commit por tipo.

### Task 6: Revisión final
- [ ] Recorrido en primera persona; lista de lo que queda para la segunda pasada (texturas fotográficas, detalles finos, imágenes generadas).

## Self-review
- Cubre: elementos por tipo, especies, casas, piedras, camino, pasto; agente detallista y agente constructor acotado a una sesión (presupuesto, un módulo por tipo, verificación contra fotos).
