# Logo nuevo de RoadTo y reenvío a Apple

**Autor.** Diego con Claude Code. **Rama.** `feat/logo-roadto`, desde `main` (`3240a58`).

**Decisión.** Diego y David eligen una T de tres calles con la «r» de Road dentro, en los colores `base` de nadar, bici y correr, sobre blanco. Sustituye a la carretera con el sol sobre azul marino.

**Hecho.**
- `assets/brand/mark.svg` es el original: calle 88, separación 22 y todas las curvas con el mismo centro. `scripts/render-brand-assets.cjs` saca los iconos claro, oscuro y tintado de iOS, la pantalla de carga, el favicon y los de Android.
- `BrandMark.tsx` dibuja la misma marca en la entrada y en el primer paso del alta; `brandMark.test.ts` comprueba que coincide con el SVG. El panel de entrada y la web pasan de azul marino a tinta.
- Notas de revisión: versión muy renovada, cómo se resolvió cada punto y por qué no hay vídeo (la app no se conecta con ningún aparato).

**Decisión de Diego.** Reenviar sin el vídeo que pidió Apple el 22-11. Riesgo: que lo vuelvan a pedir por 2.1.

**Verificado.** Tipos, 3.019 pruebas de la app, 212 de base de datos y 784 de funciones; pantalla de entrada vista en el navegador. Sin comprobar en un iPhone.

**Pendiente.** Buscar marcas registradas parecidas. Tres franjas en una app de deporte pueden recordar a otras marcas.
