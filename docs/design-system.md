# ArtisLeona · Design System (Colores y Botones)

## Paleta base
- `--verde-mural`: #C7EAC2 (fondo suave)
- `--verde-bosque`: #2E4F3A (primario)
- `--verde-neutro`: #8FBF8E (hover/bordes)
- `--terracota`: #D57A66 (acento)
- `--terracota-dark`: #C96D58 (hover acento)
- `--blanco-algodon`: #FAFAF7
- `--gris-grafito`: #333333
- `--gris-papel`: #757575

## Botones
- Primario: bg `--verde-bosque`, texto `--blanco-algodon`, hover oscurecido 8–10%.
  Clase: `.btn-primary` (en `styles/buttons.css`).
- Secundario: bg `--terracota`, texto `--blanco-algodon`, hover `--terracota-dark`.
  Clase: `.btn-secondary`.
- Terciario/outline: borde/texto `--verde-bosque`, hover con fondo `--verde-bosque` al 8%.
  Clase: `.btn-tertiary`.
- Link: color `--verde-bosque`, subrayado en hover. Clase: `.btn-link`.

## Navbar / Nav-sheet
- Fondo: gradient de `--verde-mural` a `--blanco-algodon`.
- Texto/iconos: `--verde-bosque`; acento `--terracota`.
- Chips del menú: fondo blanco, borde sutil, iconos según sección.

## Fondo global
- `body`, `main`, `.container`: gradient `var(--verde-mural)` → `var(--blanco-algodon)`.

## Contraste
- Texto principal: `--verde-bosque` o `--gris-grafito` sobre fondos claros (AA).
- Acentos: `--terracota` sobre blanco (AA para tamaños grandes).

## Próximos pasos
- Extender Tailwind (si se usa) con `primary`, `accent`, `neutral`.
- Aplicar tokens a Footer, tabs, badges y cards pendientes.
