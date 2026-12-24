# Política de privacidad de RoadTo

**Responsable:** Diego Molina · Contacto: [diegomolinacatala@gmail.com](mailto:diegomolinacatala@gmail.com) · Última actualización: 24 de diciembre de 2026

## Qué datos tratamos y para qué

| Datos | Origen | Para qué |
|---|---|---|
| Email y nombre (o Apple ID anónimo) | Tú, al crear la cuenta | Iniciar sesión e identificarte ante tus amigos |
| **Foto de perfil** (opcional, reducida a una miniatura) | Tú, en *Tú* | Que te reconozcan tus amigos y quien te busque por tu @usuario. La quitas cuando quieras y se borra con tu cuenta |
| Perfil deportivo: deportes, nivel, umbrales, disponibilidad, notas para el coach | Tú | Planificar tus entrenos |
| Entrenos planificados y realizados, carreras, imprevistos, check-in diario, nutrición | Tú, tu Claude (si lo conectas) | Tu calendario, tu carga y las propuestas de cambios |
| Datos de salud de **Apple Salud** (entrenos, sueño, frecuencia cardiaca, respiración durante el sueño, VFC, pasos) | Apple Salud, solo con tu permiso | Marcar entrenos como hechos, estimar tu recuperación y avisarte si la noche apunta a que te estás poniendo malo |
| Métricas de **Garmin** (sueño, VFC, respiración y pulso durante el sueño, Body Battery, actividades) | Tu clave personal de Garmin, solo si la conectas | Lo mismo que el anterior |
| Horas ocupadas de tu **calendario** (inicio y fin; el título solo lo ves tú) | Calendario del iPhone, solo con tu permiso | Encontrar huecos para entrenar |
| Tus entrenos, escritos en un calendario «RoadTo» de tu iPhone | La app, solo si lo activas | Que veas tus sesiones en tu calendario con un aviso antes |
| Lo que le dices o escribes a tu coach (la voz se convierte en texto **en el iPhone**) | Tú | Entender lesiones, cambios de planes y preferencias, y ajustar tu plan |
| Fotos de tus comidas (se guardan **solo en tu iPhone**) y lo que apuntas que comes | Tú | Estimar lo que comes y darte consejos para entrenar |
| Tu alimentación, si la rellenas: peso, dieta, **alergias e intolerancias**, lo que no te gusta, tu menú de la semana y tu lista de la compra | Tú | Calcular cuánto comer según lo que entrenas y proponerte recetas y menús que encajen contigo |
| Informe de cada mañana (texto generado con tu sueño y tu plan del día) | La app | Contarte cómo has dormido y qué te toca; se lee en voz alta en el iPhone |
| **Recorrido GPS** de tus entrenos al aire libre (solo los que grabas con un reloj Garmin conectado) | Tu clave personal de Garmin, solo si la conectas | Enseñarte el mapa del recorrido. Tus amigos lo ven sin la salida ni la llegada, y solo si compartes «todo» |
| **Tu ciudad para el tiempo** (nombre y coordenadas de la ciudad que eliges; nunca la ubicación del iPhone) | Tú, solo si la añades en *Tú › Sitios y tiempo* | Mirar la previsión y proponerte entrenar en un hueco seco o a cubierto |
| Mensajes en las quedadas, comentarios, me gusta, reacciones y tu @usuario | Tú | Que tus amigos te encuentren, os organicéis y os animéis |
| **Fotos de tu cara** para reaccionar (opcionales): las que guardas para reutilizar y las que haces en el momento | Tú, con la cámara | Enseñarlas a tus amigos como reacción. No hacemos reconocimiento facial ni las analizamos |
| **Foto de un entreno** (opcional, sin la ubicación que guarda la cámara) | Tú | Enseñarla a tus amigos junto a ese entreno |
| Denuncias que envías (motivo, a quién y el mensaje, la publicación o la foto) y bloqueos | Tú | Revisar abusos y que no te contacte quien bloqueas |
| Token de notificaciones | Tu iPhone | Enviarte avisos |

**No** vendemos datos, **no** hay publicidad y **no** usamos tus datos de salud para marketing.

## Con quién se comparten

- **Tus amigos en RoadTo**, solo lo que elijas en *Privacidad* (todo, resumen sin títulos o solo
  ocupado). Nunca ven tus datos de salud, tus lesiones, tu alimentación ni los títulos de tus eventos de calendario.
  Tus entrenos hechos salen en *Juntos* al completarlos; en *Tú › Perfil y zonas › Qué se publica en Juntos* eliges
  los deportes que no quieres publicar, y puedes quitar cualquier publicación. Tu nombre, tu
  @usuario y tus me gusta, reacciones y comentarios los ven quienes pueden ver esa publicación, aunque no sean amigos
  tuyos; tus fotos, solo tus amigos. En una quedada, el mapa solo se enseña si todos los que fuisteis compartís «todo», y
  la publicación conjunta sale con el nombre de todos y solo puede quitarla quien la organizó. Al dejar de ser amigos o
  bloquear a alguien se borra lo que cada uno dejó en las publicaciones del otro.
- **Encargados del tratamiento** que hacen funcionar el servicio:
  - Supabase (base de datos y autenticación, servidores en la UE).
  - Apple (envío de notificaciones push).
  - **Cloudflare (Workers AI)**, solo si das tu permiso a la IA del coach: recibe un resumen de tu plan,
    tu sueño y tus métricas, lo que le cuentas al coach y, cuando analizas una comida o importas un plan, la foto o el documento. También tu dieta y tus
    alergias, para que nunca te recomiende algo que no puedes tomar, y, si le preguntas por comida, tu objetivo
    del día y lo que has apuntado. Lo usa
    solo para generar la respuesta: según Cloudflare, no guarda esas entradas ni salidas y no las usa
    para entrenar modelos. Nunca le enviamos los títulos de tus eventos del calendario. Puedes retirar el
    permiso en *Tú › Privacidad* y la app sigue funcionando con reglas automáticas.
- **Servicios del tiempo**, solo si añades tu ciudad, y siempre desde nuestro servidor (no reciben tu
  dirección IP, tu nombre ni tu cuenta):
  - **MET Norway** (Instituto Meteorológico de Noruega) recibe las coordenadas de tu ciudad redondeadas
    a unos 1 km para devolver la previsión. Los datos del tiempo son suyos (licencia CC BY 4.0).
  - **Nominatim (OpenStreetMap)** recibe el texto que escribes al buscar tu ciudad. Guardamos las
    búsquedas (sin saber quién las hizo) 30 días para no repetirlas.
  Puedes quitar tu ciudad cuando quieras en *Tú › Entrenamiento › Tu ciudad para el tiempo*.
- **Mapa del recorrido.** Al abrir una sesión con recorrido o al pasar por ella en *Juntos*, el mapa de esa zona se pide desde tu
  dispositivo. Quien lo sirve recibe tu dirección IP y qué zona del mapa se pide, nunca el recorrido,
  tu nombre ni tu cuenta. La app no usa ni pide tu ubicación:
  - **Apple (Apple Maps)**, en el iPhone con iOS 17 o posterior.
  - **OpenStreetMap** (Fundación OpenStreetMap), en la versión web y en iPhone con iOS anterior. Los
    datos del mapa son © colaboradores de OpenStreetMap (licencia ODbL).
- **Tu propio Claude**, solo si tú creas el conector: lo que tu Claude lea o escriba en la app queda
  sujeto también a tu relación con Anthropic. La app no envía nada a Anthropic por su cuenta.

## Datos de salud (HealthKit)

Los datos de Apple Salud solo se leen con tu permiso y se usan exclusivamente para las funciones de
entrenamiento descritas. No se usan para publicidad ni se venden ni se comparten con terceros salvo
los encargados anteriores para prestarte el servicio. Puedes retirar el permiso en *Ajustes > Salud*.

## Conservación y borrado

Conservamos tus datos mientras tengas cuenta. En **Tú > Cuenta > Eliminar cuenta** eliminas tu cuenta y todos tus
datos de forma inmediata e irreversible (si entraste con Apple, también revocamos el acceso de la app a
tu Apple ID). Las claves de Garmin se guardan cifradas y se borran al desconectar.

Las **fotos de los entrenos** y las **hechas en el momento** para reaccionar se borran solas a los 30 días. Las de tu cara que
guardas para reutilizar duran hasta que las cambias o las borras en *Juntos › Reaccionar › Mis caras*: al hacerlo
desaparecen también de las reacciones donde las usaste. Una foto denunciada se oculta a todos al momento y la conservamos
hasta revisar la denuncia, aunque se borre la publicación. De una publicación o un comentario
denunciado guardamos una copia con la denuncia, que se borra 90 días después de revisarla.

## Tus derechos

Puedes acceder, rectificar, exportar u oponerte al tratamiento escribiendo a [diegomolinacatala@gmail.com](mailto:diegomolinacatala@gmail.com).
Si no estás conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).

## Menores

RoadTo no está dirigida a menores de 16 años.
