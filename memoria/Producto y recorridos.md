# Producto y recorridos

Road to Ironman se desarrolla para iPhone y la App Store. La demo web permite recorrer el producto desde Windows. El público inicial que describe el proyecto incluye triatletas que ya se conocen, con objetivos, relojes y horarios diferentes.

| Momento | Qué hace el deportista | Superficie que lo sostiene |
| --- | --- | --- |
| Primer acceso | Entra con Apple o código por correo. Indica su objetivo, elige reloj y configura las conexiones que le interesan. Obtiene un primer plan. | Rutas de acceso y verificación, `features/onboarding/steps`. Los pasos de reloj y Claude ofrecen salida. |
| Por la mañana | La primera vez que abre la app (04–14 h) responde unas preguntas de sí o no, una por tarjeta, y ve cómo se arma su día: disposición, noche, sesión e informe. Después consulta la sesión y la actividad social del día. | Ritual de la mañana (`/morning`), Hoy, briefing, check-in y widgets. |
| Organizar la temporada | Añade carreras y prioridades, consulta fases y ajusta semanas. Baja desde la temporada hasta el detalle de una sesión. | Plan → Semana / General, carreras y fichas de entreno. |
| Cuando cambia el día | Se lo cuenta al coach, en el único chat que hay (sin botón aparte de «Imprevisto»), o pide un ajuste. Revisa la propuesta, decide qué aplicar y dispone de una versión suave cuando procede. | Coach, propuestas, imprevistos, detalle de sesión. |
| Entrenar acompañado | Añade un amigo y, al tocarlo, ve su agenda y la suya lado a lado por día. Toca una sesión del amigo y se la propone en un toque (le llega el aviso); después recibe respuesta. Después puede celebrar la sesión. | Juntos, Hoy, notificaciones, feed y kudos. |
| Revisar lo ocurrido | Compara sesión prevista y realizada, esfuerzo y sensaciones. Consulta volumen, cumplimiento y recuperación. | Detalle de actividad y Progreso. |
| Configurar su cuenta | Cambia visibilidad, disponibilidad, umbrales, conexiones, avisos y voz. | Tú y rutas de ajustes. |

**Lenguaje y diseño.** Español de España, trato de tú, texto corto. Mostrar ppm, ritmo, vatios o esfuerzo según los datos disponibles. Los colores de deporte distinguen disciplinas y el cumplimiento lleva texto o icono. Inter, superficies claras y oscuras, objetivos táctiles de 44 pt y una acción principal por pantalla. El rediseño local del 22 de noviembre introduce secciones plegables para reservar el primer plano a lo accionable.

**Qué comprobar con personas.** ¿Puede alguien saltarse las conexiones, explicar qué le toca hoy e invitar a un amigo sin ayuda? ¿Sabe el invitado qué ha confirmado y qué parte de su agenda es visible? Estas preguntas enlazan alta, planificación y privacidad en una sola prueba.
