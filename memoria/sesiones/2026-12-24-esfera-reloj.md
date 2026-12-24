# Esfera de RoadTo para Garmin y fondo para COROS

**Autor.** David con Claude Code. **Rama.** `claude/esfera-reloj-4eda58`, desde `feat/super-mejora` (`f8b2a48`).

**Objetivo.** Ver en el reloj la hora y el entreno de hoy, con pocos datos, y ponerlo desde la app. Lo pidió David.

**Qué hay.**
- **Garmin:** esfera propia (`garmin/face`, Monkey C, 86 modelos redondos). Hora, fecha, próxima sesión con su objetivo, el día en un anillo y los días a la carrera. En descanso, lo de mañana. Sin teléfono sigue con los próximos seis días.
- **Enlace:** el reloj crea su propio secreto y enseña un código de 8 letras que se escribe en la app. Función `watch-face` y tabla `watch_faces` (`20261226000400_watch_face.sql`). Contrato en `docs/ARCHITECTURE.md` §40.
- **COROS:** no admite esferas de otras apps; su ayuda solo describe su biblioteca y «Create Your Own», con foto de fondo ([ayuda](https://support.coros.com/hc/en-us/articles/360040254471-Choosing-and-Exploring-Watch-Face-Options)). La app da esa imagen, y el entreno de hoy sale en su widget del plan de entrenamiento.
- **App:** `settings/watch-face`, con la vista previa, los pasos, el código y los relojes enlazados.

**Decisiones.** Se pide el plan cada 30 min, no cada 5, por batería. El código solo da lectura del plan y se quita desde la app. Letras propias (Barlow) porque las del sistema no cabían en AMOLED.

**Comprobado.** SDK 9.3.1: paquete completo, 5 pruebas en el simulador, petición de principio a fin contra la función real en local, error del servidor, reinicio, pantalla siempre encendida y memoria (peor caso 55 de 124 kB). Pantalla de la app en web, modo demo. Tipos y las 802 pruebas de funciones.

**Sin comprobar.** Reloj real, Bluetooth, legibilidad al sol, guardar la imagen en un iPhone y si la pasarela de Supabase deja pasar `Bearer rb_…` (probarlo una vez tras desplegar).

**En pausa (24-12, lo pidió David).** Falta cerrar la revisión: los tres revisores pidieron cambios en la primera ronda, están corregidos (`3804c02`, `8687c31`) y la segunda ronda se paró sin veredicto. Falta también pasar enteros jest y `test:db`, y repetir la exportación `--release`: la última es anterior al cambio de letra.

**Pendiente.**
1. Diego: desplegar la migración y la función `watch-face`.
2. El equipo: cuenta de desarrollador de Connect IQ y clave de firma, guardada fuera del repositorio. Sin ella no hay actualizaciones.
3. Compilar con `--release` y subir con `garmin/face/store/listing.md`.
4. Poner la dirección en `WATCH_FACE_STORE_URL` y publicar la app.
