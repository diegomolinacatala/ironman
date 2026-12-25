# 07 — La parte social de las apps deportivas: qué entra en RoadTo y qué no

> Investigación del **23-12-2026** para el feed de Juntos (`docs/ARCHITECTURE.md` §38).
> **[A]** = página abierta y leída. **[F]** = visto solo en el fragmento de un buscador, porque la web no deja leerla: evidencia más débil.
> Los votos de tableros distintos no se comparan entre sí. Referencia, la idea más votada de cada uno: Bevel 3.400, Zwift 1.358, Strava 1.210 [F], TrainingPeaks 460.

## 1. En una línea

Lo que más piden quienes entrenan con amigos es un espacio solo para amigos, un feed completo y ordenado por fecha, un me gusta que se pueda quitar y devolver, y que no les lluevan avisos. **Nadie pide en esos foros reacciones con foto**: son una apuesta nuestra, a propósito, porque es lo que hizo querida a BeReal.

## 2. Qué entra

| Función | Quién la pide o la tiene | En RoadTo |
|---|---|---|
| Espacio solo entre amigos | Bevel, **958 votos** [[A]](https://feedback.bevel.health/feature-requests/p/community-section-share-with-friends-family) | Ya era así: no hay perfiles públicos |
| Feed completo y por fecha | Strava lo recuperó en 2020 tras ser de lo más pedido [[A]](https://www.dcrainmaker.com/2020/03/strava-brings-back-chronological-ordering-adds-athlete-favoriting.html). Peloton deshizo en mayo de 2026 su feed «escogido» [[A]](https://www.pelobuddy.com/feed-milestones-badges/) | Lo más nuevo arriba, sin algoritmo, y con final |
| Un triatlón en una sola tarjeta | Strava, **519** [[F]](https://communityhub.strava.com/t5/ideas/add-more-support-for-multisport-activities-for-example-triathlon/idi-p/926) | Un brick es una sesión: una tarjeta |
| Filtrar por deporte | Strava, **451** [[F]](https://communityhub.strava.com/t5/ideas/filter-the-type-of-activities-that-are-shown-in-my-feed-ability/idi-p/1303) | Todo, Natación, Bici, Carrera, Fuerza |
| Decidir qué deportes se publican | Strava, **390** [[F]](https://communityhub.strava.com/t5/ideas/ability-to-set-default-privacy-settings-by-activity-type/idi-p/4409) y **173** [[F]](https://communityhub.strava.com/t5/ideas/add-ability-to-mute-activities-by-default/idi-p/4234) | Tú › Perfil y zonas › Qué se publica en Juntos |
| Un me gusta para todo el grupo | Zwift, **280** [[A]](https://forums.zwift.com/t/17013) y **108** | La quedada es una tarjeta; el me gusta avisa a todos |
| Una tarjeta por salida juntos | Strava la tiene [[A]](https://support.strava.com/en-us/articles/15401890-group-activities) | Sí, con los números de cada uno |
| Quitar un me gusta | Strava, **183** [[F]](https://communityhub.strava.com/t5/ideas/add-the-ability-to-undo-kudos-you-have-given/idi-p/2966); allí no se puede [[A]](https://support.strava.com/en-us/articles/15402054-what-is-kudos) | Un toque pone, otro quita |
| Devolver el me gusta de un toque | Zwift, **111** [[A]](https://forums.zwift.com/t/52818), 107, 47 y 26 | «Devolver» en Avisos |
| Menos avisos de amigos | Fitbit, **153** [[F]](https://community.fitbit.com/t5/Product-Feedback/Post-Notifications-on-off-option/idi-p/2358330?nobounce); en Strava solo sales de una conversación borrando tu comentario [[A]](https://support.strava.com/en-us/articles/15402008-how-do-i-give-and-receive-comments-on-strava) | Un aviso por publicación mientras no lo leas; «No recibir avisos» en cada una |
| Fotos entre amigos | Fitbit, **129** [[F]](https://community.fitbit.com/t5/Product-Feedback/Photo-Sharing-for-Challenges/idi-p/634090?nobounce). En Strava, los entrenos con foto reciben 3,5 veces más kudos, según Strava [[A]](https://www.webull.com/news/16017330103133184) | Foto del entreno: una por persona, 30 días |
| Imagen para compartir fuera | Bevel, **76** [[A]](https://feedback.bevel.health/feature-requests/p/social-sharing) | PNG con el recorrido y tres datos: con fondo del color del deporte, o sin fondo para ponerlo sobre tu foto |
| Avisar de respuestas y mencionar | Zwift, **34** [[A]](https://forums.zwift.com/t/506149) | «Responder» pone el @usuario y le avisa |
| Me gusta y emoji por separado | Peloton: choque de manos y emojis [[A]](https://theclipout.com/feed-and-teams-photos-appear-in-app/). En un estudio, sumar reacciones no quitó comentarios | El corazón y las seis reacciones son botones distintos |
| Tu cara como reacción | BeReal: una reacción por persona, con tu selfie guardado o uno del momento con un rayo [[F]](https://help.bereal.com/hc/en-us/articles/7536240858653-RealMojis) [[F]](https://help.bereal.com/hc/en-us/articles/17845941900445-Instant-RealMoji) | Igual, con las seis pegatinas de la app |
| Meta común, no solo competir | Sin votos visibles, pero la piden en WHOOP [[A]](https://www.community.whoop.com/t/feature-request-cooperative-teams-not-just-competitive/14392) y Garmin [[A]](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/62247/group-goals) | «Esta semana, entre todos: 14 de 18 sesiones», en Agenda. Lesión y enfermedad no cuentan en contra |
| Comentarios | Peloton los añadió en 2026 [[A]](https://www.pelobuddy.com/comments-feed/). Los de amigos cercanos se asocian a mayor bienestar; los me gusta sueltos, no (Burke y Kraut 2016, 1.910 personas) [[A]](https://www.cmu.edu/news/stories/archives/2016/september/feeling-better-on-facebook.html) | Lista plana, con me gusta, borrar y denunciar |

## 3. Qué hacemos distinto y por qué

| Lo que se sabe | Decisión |
|---|---|
| En Strava, si tú escondes tu salida y tu compañero no, el mapa conjunto la enseña [[A]](https://support.strava.com/en-us/articles/15401890-group-activities) | El mapa de una quedada solo sale si **todos** comparten «todo», y siempre sin los 200 m de salida y llegada |
| Instants de Instagram (mayo de 2026) mandaba la foto al disparar: la gente envió fotos sin querer [[A]](https://techcrunch.com/2026/05/14/how-to-turn-of-instagrams-new-instants-feature-and-retract-photos-you-accidentally-shared/) | La cámara del iPhone enseña la foto y pide confirmarla. Después se puede quitar |
| Garmin: quejas por mapas y tarjetas enormes [[A]](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-mobile-ios/269444/newsfeed-is-no-longer-a-summary) | Mapa apaisado (16:9), nunca a pantalla completa. David lo pidió visible desde fuera |
| Recibir kudos va con correr más y más veces (329 corredores, 5 clubes; solo leído el resumen) [[A]](https://api.openalex.org/works/doi:10.1016/j.socnet.2022.10.001) | El me gusta, a un toque |
| Elogios escritos por la app: hilo largo de quejas en Strava [[F]](https://communityhub.strava.com/strava-features-chat-5/how-to-remove-mute-motivational-messages-from-strava-502) | En el feed solo escriben personas |

## 4. Qué se queda fuera

| Función | Apoyo | Motivo |
|---|---|---|
| Ver quién entrena ahora | En contra: 213 votos en Zwift piden poder esconderlo [[A]](https://forums.zwift.com/t/19226) | Dice dónde estás y cuándo no estás en casa |
| Esconder solo ritmo, pulso o potencia | Strava, 142 [F] | La tarjeta no enseña pulso ni potencia. Para el resto está la visibilidad «Resumen» |
| Chat | TrainingPeaks, 151, entre entrenador y deportista [A] | Las quedadas ya tienen mensajes; el resto lo hace WhatsApp. Runna cerró su comunidad en 2026 [[A]](https://support.runna.com/en/articles/16595772-in-app-community) |
| Notas de voz | TrainingPeaks, 65 | No se pueden filtrar ni moderar sin pagar una transcripción |
| GIF | Strava, no previsto | Hace falta un servicio externo que vería a quién respondes |
| Respuestas en árbol | Opiniones divididas | Con 2 a 30 amigos basta la lista plana |
| Editar un comentario | Sin votos visibles | Se borra y se vuelve a escribir |
| Grupos abiertos, segmentos, clasificaciones públicas | Fitbit, 122 | Obligan a perfiles públicos |
| Vídeo, mapa animado | Strava los tiene | Alojar vídeo cuesta dinero |
| Doble toque para el me gusta | Hevy lo tiene | El corazón ya es un toque, y el doble toque retrasaría abrir la tarjeta |
| Detección de desnudos en el iPhone (Sensitive Content Analysis) | — | Pide código nativo propio y un permiso de Apple. En su lugar: denuncia que esconde la foto al momento |

**Nada de lo incluido cuesta dinero.** Límite a vigilar: las fotos viven en la base de datos, y Supabase gratis da 500 MB (§38 dice cuándo moverlas).

## 5. Normas

| Norma | Qué exige | Cómo se cumple |
|---|---|---|
| Apple 1.2 | Filtrar, denunciar, bloquear y un contacto; no hay excepción para apps solo entre amigos | Filtro de insultos al escribir, denuncia en cada publicación, comentario y foto, bloqueo, contacto en Ajustes |
| UE, DSA arts. 16 y 17 | Canal de denuncia y explicar la retirada, también a servicios pequeños | Denuncia dentro de la app. **Que nos aplique del todo debe mirarlo un abogado** |
| España, RGPD | Consentimiento propio desde los 14 años | La app pide 16 |
| UE, «KIDS Act» | Solo es una propuesta (17-09-2026) | Vigilar |

## 6. Lo que no se ha podido comprobar

- **Reddit**, la ayuda de **BeReal** y **TikTok** no dejan leer sus páginas: no hay votos de Reddit aquí.
- El tablero de ideas de **Strava** está cerrado y devuelve error: sus cifras son de fragmentos, sin fecha exacta.
- Ningún estudio encontrado compara reaccionar con tu cara y reaccionar con un emoji.
- «Nadie lo pide» significa que no aparece en lo que se pudo leer.
