
# 🎄 Navireads

Tu pequeño refugio de lectura navideña.

Una aplicación web progresiva (PWA) para organizar tu reto lector del 19 al 31 de diciembre de 2026.

## Características

- Biblioteca de 31 libros.
- Búsqueda de portadas mediante Open Library.
- Búsqueda por título, autor y género.
- Filtros por estado de lectura.
- Un libro activo a la vez.
- Marcar libros como terminados o DNF.
- Valoraciones de 1 a 5 estrellas.
- Notas personales por libro.
- Estadísticas y metas de 7, 9 y 13 libros.
- Celebraciones al alcanzar cada hito.
- Exportación del progreso a JSON.
- Guardado local en el dispositivo.
- Diseño adaptable a móvil y ordenador.
- Caché offline mediante Service Worker.

## Publicar en GitHub Pages

1. Crea un repositorio nuevo llamado `navireads`.
2. Sube todos los archivos de esta carpeta a la raíz del repositorio.
3. Entra en **Settings → Pages**.
4. En "Build and deployment", selecciona **Deploy from a branch**.
5. Selecciona la rama `main` y la carpeta `/ (root)`.
6. Pulsa **Save**.
7. Espera a que GitHub Pages publique la web.

La dirección tendrá este formato:

`https://TU-USUARIO.github.io/navireads/`

Sustituye `TU-USUARIO` por tu nombre de usuario de GitHub.

## Instalar en Android

1. Abre la dirección publicada en Chrome.
2. Pulsa el menú de los tres puntos.
3. Selecciona **Instalar aplicación** o **Añadir a pantalla de inicio**.
4. Confirma la instalación.

## Portadas

Navireads utiliza la API de búsqueda de Open Library y su servicio de portadas.

Las portadas dependen de que Open Library encuentre una edición coincidente y de que haya conexión a Internet. Algunos libros pueden no tener cubierta disponible.

Documentación:
https://openlibrary.org/dev/docs/api/search

https://openlibrary.org/dev/docs/api/covers

## Datos y privacidad

El progreso se guarda en el almacenamiento local del navegador (`localStorage`).

Esto significa que:
- No se envían tus valoraciones ni notas a un servidor de Navireads.
- Los datos no se sincronizan automáticamente entre dispositivos.
- Si borras los datos del navegador, podrías perder tu progreso.
- Usa el botón de exportar para guardar una copia JSON de vez en cuando.

## Personalización

Puedes modificar:
- El catálogo: `app.js`
- Los colores y estilos: `styles.css`
- El nombre y los metadatos: `index.html` y `manifest.webmanifest`
- El comportamiento offline: `sw.js`

¡Feliz Navireads! ☕📚
