# data/

`user-edits.json` is written by the builder mode (key `B` in the scene) when the dev server runs (`npx vite`): `POST /__builder/save`, `GET /__builder/load` (see `vite.config.ts`, dev only). The scene loads it on start (the newer of this file and `localStorage` wins; the panel says which). Local metres (x east, z south, north = -z) and px over `bosque.png`; no GPS.

```json
{
  "version": 1,
  "saved_at": "2026-12-01T22:31:00.000Z",
  "ops": [
    { "op": "move",   "id": "abeto-azul-ejemplar:25", "x": 43.429, "z": -92.957, "px": [1803.3, 522.8], "g": 1 },
    { "op": "rotate", "id": "mi-casa", "rot_deg": 20, "g": 2 },
    { "op": "scale",  "id": "poste-baliza-luz:3", "scale": 1.2, "g": 3 },
    { "op": "delete", "id": "mesa-madera-s2-s3", "g": 4 },
    { "op": "add", "id": "add-1", "category": "arboles", "species": "laburno", "x": 1, "z": 2, "px": [1500, 800], "rot_deg": 10, "scale": 1, "seed": 123456, "g": 5 }
  ]
}
```

- Ops are absolute and replayed in order over what the specs generate (the specs are never modified); `g` groups the ops of one undo step. Either `x,z` or `px` is enough when writing by hand.
- `rot_deg` = rotation.y in degrees (counter-clockwise from above); for `casas` it is relative to the original. `scale` = factor over the generated size (for added plants, over the spec's typical height).
- Ids: plants `<species>:<n>` (n = order inside the species in the deterministic planting), stones `piedra-borde:<n>` / `piedra-isla:<n>`, posts `poste-baliza-luz:<n>`, props / constructions / houses = spec ids, added = `add-<n>`. Changing specs can shift the plant / stone indices.
- `add.category`: arboles, arbustos, piedras (`canto-rodado-20|35|55|70`, `piedra-suelta`), pasto (`parche-<spec>`), mobiliario, construcciones. `seed` fixes the variant.
- Files with a higher `version` are refused; older ones are migrated on load.
