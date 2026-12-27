# PABE OS

Sistema operativo personal de Patrick, organizado por módulos. Web estática (GitHub Pages) que se instala en el iPad y el ordenador como una app.

- **Datos**: en el Drive personal, carpeta «06 PABE OS» (una subcarpeta por módulo; los datos de la app en `<Módulo>/_datos`). Copia local en el dispositivo para funcionar sin conexión.
- **Acceso**: inicio de sesión con la cuenta personal de Google (ID de cliente en `js/config.js`).
- **Tabla PABE** (`js/tabla.js`): tabla tipo Notion compartida por todos los módulos. Un cambio aquí cambia la tabla en todos.
- **Módulos**: `js/modules/` (Notas, Finanzas, Calendario, Orden del día, Método Natural y Viajes).
- **Viajes** (`js/modules/viajes.js`): lista de viajes y, dentro de cada uno, su plan (vuelos, alojamiento, coche, transporte, citas, documentos, cosas que hacer y pendientes) con vistas Reservas, Documentos, Qué hacer, Pendientes y NordPass. Nada delicado en PABE: localizadores, pasaportes, ESTA, pólizas y cuentas van a NordPass (casillas «Va en NordPass» / «Ya en NordPass»).
- **Espectáculos** (`js/espectaculos.js`): pestaña dentro de Viajes (Año y Tabla PABE), filas `kind: 'esp'` de la colección `viajes`. En Calendario → Año se ven encima con el interruptor «Espectáculos» (apagado por defecto).
- **Método Natural** (`js/modules/natural.js` + `js/mn-plantilla.js`): gráficas sintotérmicas de Berna y Patrick, una por ciclo. La hoja se escribe en el lienzo de Notas (sin puntos) con la gráfica de fondo; «Pasar a limpio» lee temperaturas (por su casilla), franja, días remarcados y, con Claude, horas y moco. Histórico por años y Normas. Datos en la colección `natural` (compartida con Berna); nada personal en este repositorio.
- **Calendario (en pruebas)**: `calendario.html` — conectado a Google Calendar de la cuenta personal (`js/gcal.js`), vistas día/semana/mes y Tabla PABE.

Reglas completas: documento «PABE_OS_reglas_y_arquitectura» del proyecto PABE OS en Claude.
- **Compartir a PABE** desde cualquier app → nota nueva (área «Compartido»). Android/Windows: `share_target` del manifest + `sw.js`. iPad/iPhone/Mac: atajo que guarda en Drive «06 PABE OS/Notas/Compartir con PABE/». Guía: `COMPARTIR.md`.
- **Constructor de Pedro** (`constructor/`): app aparte para Pedro con instrucciones de construcción con ladrillos tipo Lego. Web instalable (manifest y `sw.js` propios, sin conexión); no usa nada de PABE.
