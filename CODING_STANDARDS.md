# Coding standards

Las lee quien revisa, no quien implementa. Solo criterios de juicio; lo mecánico lo cubre `npm run check`.

- Commits en español, sin tildes, con `Refs #N` del issue.
- Un script que genera artefactos (códigos, QR) no pisa salidas existentes sin una bandera explícita (`--force`): lo ya impreso o desplegado deja de servir.
- Los Lugares se numeran 1..5 en todo el código (rutas, códigos, UI). Un índice 0-based es un bug.
- Lo que un script de `scripts/` importa de `src/` lleva extensión `.ts`; `src/race/scripts.test.ts` lo verifica.
