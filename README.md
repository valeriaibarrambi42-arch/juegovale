# Memoria — juego de animales

Web app instalable con un ranking público. Las partidas se guardan en Cloudflare D1; GitHub Pages aloja la interfaz.

## Publicar el ranking compartido gratis

La API debe publicarse antes de activar el ranking en el juego:

1. Crea una cuenta gratuita en Cloudflare y un recurso D1 llamado `memoria-ranking`.
2. Copia el ID de la base D1 en `database_id` de `wrangler.toml`, reemplazando `REEMPLAZAR_CON_EL_ID_DE_D1`.
3. En Cloudflare, crea un API token con permisos para desplegar Workers y administrar D1 en esa cuenta.
4. En la configuración del repositorio de GitHub, agrega:
   - El secreto `CLOUDFLARE_API_TOKEN` con el token de Cloudflare.
   - La variable `CLOUDFLARE_ACCOUNT_ID` con el ID de la cuenta.
5. Ejecuta manualmente la acción **Deploy public ranking API** en la pestaña Actions del repositorio.
6. Copia la URL `*.workers.dev` que se muestra en el despliegue. En `api-config.js`, asígnala a `window.MEMORIA_API_URL`, sin añadir `/api/scores`. Por ejemplo:

   ```js
   window.MEMORIA_API_URL = "https://memoria-ranking.example.workers.dev";
   ```

7. Guarda `api-config.js` y súbelo al repositorio. La acción **Publish game to GitHub Pages** publicará la interfaz actualizada.

Los nombres de secrets y variables son referencias de configuración, no credenciales; nunca escribas el token en `api-config.js` ni en el código público. El ranking muestra apodos, jugadas y tiempo a todas las personas. No solicites nombres reales ni otros datos personales. Los resultados los envía el navegador del jugador y no están protegidos contra trampas.
