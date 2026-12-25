# Ficha de la tienda Connect IQ

| Campo | Valor |
| --- | --- |
| Tipo | Watch Face |
| Nombre | RoadTo |
| Idioma | Español |
| Categoría | Deportes / fitness, la que ofrezca el formulario |
| Precio | Gratis |
| Paquete | `garmin/face/bin/RoadTo.iq` (`node scripts/garmin/build-face.mjs --release`) |
| Privacidad | La URL de `EXPO_PUBLIC_PRIVACY_URL` (sale de `docs/PRIVACY.md`) |
| Soporte | La página de soporte de `site/` |

## Descripción

La hora y el entreno que te toca hoy.

- Tu próxima sesión: deporte, hora, duración y objetivo.
- El día en un anillo: cada bloque es más largo cuanto más dura y más grueso cuanto más intenso. Lo hecho se apaga.
- Los días que faltan para tu carrera.
- En descanso, lo que toca mañana.

Necesita la app RoadTo para iPhone, gratis, con una cuenta y un plan. Al ponerla enseña un código: escríbelo en RoadTo, en Tú › Esfera del reloj.

Pide tu plan cada media hora a través de Garmin Connect. Sin el teléfono cerca sigue mostrando los próximos seis días.

RoadTo no tiene relación con Garmin.

## Permisos

| Permiso | Para qué |
| --- | --- |
| Background | Pedir el plan sin tener que abrir nada |
| Communications | Descargarlo del servidor de RoadTo a través del teléfono |

## Imágenes

En esta carpeta, del simulador del Forerunner 265: `pendiente.png`, `hecho.png`, `descanso.png` y `codigo.png`.

## Para quien la revise

Sin cuenta enseña el código. Para verla con datos hay que escribir ese código en RoadTo con la cuenta de revisión (`scripts/review-account.mjs`).

## Pasos y quién

1. Crear la cuenta de desarrollador de Connect IQ (mayor de edad, acepta el acuerdo de Garmin): quien decida el equipo.
2. Generar y guardar la clave de firma. Sin ella no hay actualizaciones.
3. Desplegar antes la migración y la función `watch-face` (Diego).
4. Compilar con `--release`, subir el `.iq` con esta ficha y esperar la revisión, que suele tardar hasta 3 días.
5. Poner la dirección de la ficha en `WATCH_FACE_STORE_URL` (`src/features/watchFace/watchFaceModel.ts`) y publicar la app.
