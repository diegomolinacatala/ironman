# Repositorio de vídeos: ordenado, fábrica propia y 154 vídeos

**Autor:** David con Claude Code · 23-12-2026 · repo [RoadTo-reels](https://github.com/diegomolinacatala/RoadTo-reels), rama `feat/fabrica-de-videos` desde `main` (`7fd5769`), [PR 1](https://github.com/diegomolinacatala/RoadTo-reels/pull/1) y [Release con los vídeos](https://github.com/diegomolinacatala/RoadTo-reels/releases/tag/videos-2026-12). En este repositorio solo cambia esta nota.

**Petición de David.** Ordenar el repositorio de vídeos que preparó Diego, estudiar los 150 vídeos de deporte más populares de Instagram y YouTube y producir con todo eso vídeos con IA que atraigan visitas, fidelicen y promocionen RoadTo en algunos, de forma autónoma.

**Cambios.**
- **Repositorio en cuatro carpetas**: `marca/`, `investigacion/`, `videos/` (un archivo por vídeo) y `fabrica/`. El README dice para qué sirve cada una.
- **Investigación**: 150 vídeos populares en `investigacion/videos.csv` y 119 datos deportivos con fuente en `investigacion/datos-deporte.md`.
- **154 vídeos** con guion, voz, animación, portada y texto. 109 no nombran RoadTo, 25 la mencionan y 20 enseñan una pantalla.
- **Fábrica**: programa propio que convierte cada guion en un MP4. Los 154 salen en 35 minutos en un portátil.

**Decisiones y por qué.**
- **No se copia ningún guion ajeno**, aunque la petición hablaba de copiarlos con cambios: de los vídeos populares solo se aprende el tema, el gancho y la duración. Evita retiradas y bloqueos de cuenta, y deja una voz propia.
- **El muñeco del coach es el protagonista** y se viste según el deporte, igual que en la app.
- **Voz de ElevenLabs** (plan Starter, permite uso comercial). Cada voz se guarda y no se paga dos veces.
- **Sin nube**: la captura propia es unas siete veces más rápida que la de HyperFrames, y con eso basta un portátil.
- **Solo se enseña lo que la app hace hoy.** Lo contrastado en el código (privacidad, nota, quedadas, días duros) está apuntado en `marca/producto.md` de aquel repositorio: si cambia aquí, hay que revisarlo allí.

**Comprobaciones.** `npm test` de RoadTo-reels, 161 de 161. Los 154 MP4 revisados con un programa (medidas, volumen, negros, silencios) y sin desfase entre voz e imagen en sus 751 escenas. Voces transcritas y comparadas con su guion. Capturas de todas las escenas miradas una a una. **Sin comprobar:** nadie ha visto los vídeos enteros con sonido.

**Pendiente.**
- Fusionar la PR 1 de RoadTo-reels.
- Que alguien del equipo escuche los vídeos antes de publicarlos. Publicar se hace a mano.
- Confirmar si RoadTo está ya en el App Store: hasta entonces ningún vídeo dice que se puede descargar.
- Ponerle nombre al muñeco: el vídeo 086 se lo pregunta a la gente.
