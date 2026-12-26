# Repositorio de vídeos: ordenado, fábrica propia y 154 vídeos

**Autor:** David con Claude Code · 23-12-2026 · repo [RoadTo-reels](https://github.com/diegomolinacatala/RoadTo-reels), rama `feat/fabrica-de-videos` desde `main` (`7fd5769`), [PR 1](https://github.com/diegomolinacatala/RoadTo-reels/pull/1) y [Release con los vídeos](https://github.com/diegomolinacatala/RoadTo-reels/releases/tag/videos-2026-12). En este repositorio solo cambia esta nota.

**Petición de David.** Ordenar el repositorio de vídeos que preparó Diego, estudiar los 150 vídeos de deporte más populares de Instagram y YouTube y producir con todo eso vídeos con IA que atraigan visitas, fidelicen y promocionen RoadTo en algunos, de forma autónoma.

**Cambios.**
- **Repositorio en cuatro carpetas**: `marca/`, `investigacion/`, `videos/` (un archivo por vídeo) y `fabrica/`. El README dice para qué sirve cada una.
- **Investigación**: 150 vídeos populares en `investigacion/videos.csv` y 119 datos deportivos con fuente en `investigacion/datos-deporte.md`.
- **154 vídeos** con guion, voz, animación, portada y texto. 109 no nombran RoadTo, 25 la mencionan y 20 enseñan una pantalla.
- **Fábrica**: programa propio que convierte cada guion en un MP4. Los 154 salen en 35 minutos en un portátil.

**Decisiones y por qué.**
- **No se copia ningún guion ajeno** (cambió por la tarde, ver abajo), aunque la petición hablaba de copiarlos con cambios: de los vídeos populares solo se aprende el tema, el gancho y la duración. Evita retiradas y bloqueos de cuenta, y deja una voz propia.
- **El muñeco del coach es el protagonista** y se viste según el deporte, igual que en la app.
- **Voz de ElevenLabs** (plan Starter, permite uso comercial). Cada voz se guarda y no se paga dos veces.
- **Sin nube**: la captura propia es unas siete veces más rápida que la de HyperFrames, y con eso basta un portátil.
- **Solo se enseña lo que la app hace hoy.** Lo contrastado en el código (privacidad, nota, quedadas, días duros) está apuntado en `marca/producto.md` de aquel repositorio: si cambia aquí, hay que revisarlo allí.

**Comprobaciones.** `npm test` de RoadTo-reels, 161 de 161. Los 154 MP4 revisados con un programa (medidas, volumen, negros, silencios) y sin desfase entre voz e imagen en sus 751 escenas. Voces transcritas y comparadas con su guion. Capturas de todas las escenas miradas una a una. **Sin comprobar:** nadie ha visto los vídeos enteros con sonido.

**Pendiente.**
- Que alguien del equipo escuche los vídeos antes de publicarlos. Publicar se hace a mano.
- Confirmar si RoadTo está ya en el App Store: hasta entonces ningún vídeo dice que se puede descargar.
- Ponerle nombre al muñeco: el vídeo 086 se lo pregunta a la gente.

## Por la tarde: embudo y siete vídeos de muestra

Diego fusionó la PR 1. David corrigió el enfoque y hay una muestra en la [PR 2](https://github.com/diegomolinacatala/RoadTo-reels/pull/2), en borrador.

**Qué cambió David.**
- **Copiar la estructura** de vídeos populares vistos enteros (gancho, orden, ritmo y duración), con un guion parecido. Las frases, los chistes y las imágenes siguen siendo nuestros.
- **Solo triatlón, correr, nadar y bici**, sobre entrenar, rendir, organizarse o quedar. Los retos quedan fuera porque no llevan a la app.
- **Tres fases de embudo**: atraer (la app no se nombra), acercar (empieza como curiosidad y acaba pidiendo instalarla) y convencer (cómo funciona, casos y experiencias).
- **Primero con voz gratuita**, que solo vale para borradores. La de ElevenLabs, para los que gusten.

**Qué hay.** Siete vídeos (201-207), un formato nuevo con planos animados y pantallas reales de la app, las fichas de los originales vistos y un orden de subida: cada semana, 4 de atraer, 2 de acercar y 1 de convencer.

**Las pantallas salen del modo demo**, con datos inventados. Si cambia el diseño de Hoy, Plan, Juntos, Progreso, el entreno o el coach, hay que repetir las capturas de `marca/pantallas/` de aquel repositorio.

**Comprobaciones.** `npm test`, 170 de 170. Los siete MP4 revisados fotograma a fotograma y con el sonido medido. **Sin comprobar:** nadie los ha escuchado.

**Pendiente.**
- Un enlace para instalar la app en el perfil de Instagram: sin él solo se publican los de atraer.
- Experiencias reales de quien la usa, con su permiso. No se inventan.

## 24-12: películas 3D y nueve muestras

A David no le gustó la muestra de siete. «El quinto del grupo», en 3D, con giros y voces actuadas, sí: pidió nueve más con ese estilo, casi todas de 30-40 s y con humor. Están hechas, en la rama `feat/muestra-3d` de aquel repositorio.

- **Qué se enseña de la app** (David): entrenador y nutricionista en el bolsillo; llegar a metas que parecían lejanas; quedar y cuadrar horarios; y los avisos de lluvia y viento.
- **Nombre y logo definitivos:** RoadTo y la T de tres calles.
- **Si cambian en la app** los avisos del tiempo, la comparación de semanas, el podio, la foto del plato o Temporada, hay que repetir sus capturas y esos vídeos.
- **Comprobaciones:** `npm test`, 170 de 170, y cada vídeo revisado con un programa y mirado en una hoja de fotogramas. **Sin comprobar:** nadie los ha escuchado enteros.
- **Por la tarde, diez más.** A David le gustaron las nueve. Pidió alternar historias para todo el público con vídeos técnicos, y varias de Navidad y enero. Son la 10 a la 19, en la misma rama. Solo dos enseñan la app: «Propósitos anónimos» y «Dos de enero».
- **Pendiente:** el enlace para instalar la app tiene que estar en el perfil antes de subir las que la enseñan.

## 25-12: veinte más y plan de subida

A David le gustaron las diez anteriores. Su favorita es «Dos en un bolsillo», así que pidió diez más que hablen de la app, varias con ese estilo, y otras diez que enseñen que no es solo para triatletas. Con estas son 40, en la misma rama ([PR 3](https://github.com/diegomolinacatala/RoadTo-reels/pull/3)).

- **20 a 29, la app:** quedadas, plan según el sueño, nota de cada entreno, imprevistos, coach y ánimos de los amigos.
- **30 a 39, para todos:** correr, nadar, bici, movilidad, fuerza y tres tablas de ejercicios para casa.
- **Plan de subida** en `videos/plan-de-subida.md` de aquel repositorio: del 27 de diciembre al 27 de enero, uno al día y ocho días con dos. Al principio van los de la app y los de nicho.
- **Las tablas en casa** se enseñan en el vídeo y la app solo guarda la sesión. Ponerlas dentro de la app es la [PR 41](https://github.com/diegomolinacatala/ironman/pull/41), en borrador. Si sale, se pueden actualizar los vídeos 35 y 37.
- **Comprobaciones:** `npm test`, 170 de 170, y cada vídeo medido con un programa y mirado en fotogramas. **Sin comprobar:** nadie los ha escuchado enteros.
- **Pendiente:** el visto bueno de David para ponerles la voz de ElevenLabs, y el enlace para instalar la app en el perfil: lo piden 26 de los 40.

**Por la tarde, diez técnicos con humor (40 a 49).** David los pidió para explicar qué es cada cosa y para qué sirve cada entreno: FTP, VO₂ máx. y series, rodaje suave, umbral, tirada larga, cuestas, zonas, técnica de natación, deriva cardiaca y semana de descarga. Con estos son 50.

- **Enseñan la app cuatro** (40, 44, 46 y 49): los vatios de cada serie, para qué sirve cada sesión, la zona de cada parte y la semana de descarga en Temporada. Si cambian esas pantallas, hay que repetirlos.
- **Ocho datos nuevos con fuente** en `investigacion/datos-deporte.md` de aquel repositorio.
- **El plan de subida** llega ahora al 1 de febrero, con trece días de dos vídeos. El enlace del perfil lo piden 30 de los 50.
- **Comprobaciones:** las mismas, `npm test` 170 de 170. **Sin comprobar:** nadie los ha escuchado enteros.

## 26-12: cinco de intriga (50 a 54)

David mandó un [reel sobre contar historias](https://www.instagram.com/reel/Dgh0T2_KxNa/) y pidió cinco vídeos con esa técnica: algo en juego, una pregunta, un amago y la siguiente pregunta antes de cerrar la anterior. Con estos son 55.

- **Enseñan cinco funciones que no habían salido:** plan del día de la carrera, hábitos que te afectan, importar un plan, «Más fácil» y la comparación con sesiones parecidas. Si cambian esas pantallas, hay que repetirlos.
- **Nunca se menciona el enlace del perfil** (David), ni en voz ni escrito. La app se promociona resolviendo la historia. El enlace tiene que estar en el perfil igualmente, para quien entre a buscarla.
- **El plan de subida** sigue acabando el 1 de febrero, ahora con dieciocho días de dos vídeos.
- **Comprobaciones:** las mismas, `npm test` 170 de 170. **Sin comprobar:** nadie los ha escuchado enteros.
