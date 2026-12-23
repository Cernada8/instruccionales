# Laboratorio

Tus instruccionales de BJJ como esquemas: **Guardia**, **Pasajes** y **Derribos**.
Next.js 15 · React Three Fiber · React Flow · Supabase · Vercel. En producción: https://instruccionales.vercel.app

## Para tus amigos

Pásales el enlace. Cada uno pulsa **Crear cuenta nueva**, confirma el email y tiene su propio laboratorio:
nadie ve los esquemas de nadie (Row Level Security en Supabase). Si olvidan la contraseña, hay "He olvidado mi contraseña".

## Importar desde XMind

En cada categoría → **Importar .xmind** (admite varios archivos a la vez, y también .md).
- Cada tema es un nodo; los temas llamados "VIDEO" con enlace se pegan como vídeo a su técnica.
- Los temas escritos como lista ("- paso") se convierten en "Opción N" con los pasos numerados.

## Qué más hace

- **Repasar**: te pregunta cada técnica paso a paso y la vuelve a sacar justo antes de que se te olvide (1, 3, 7, 16, 35, 80 y 180 días).
- **Buscar** (`Ctrl/Cmd+K`): en títulos, notas y vídeos de todos los esquemas.
- **Conecta con**: enlaza una técnica con la que sigue, aunque esté en otro esquema.
- **Compartir**: enlace de solo lectura; quien lo abra puede copiárselo a su laboratorio.
- **Versiones anteriores**, **papelera** de 30 días y **copia de seguridad** en un archivo (en Tu cuenta).
- **Sin conexión**: se abre y se edita lo que ya estaba en el dispositivo; los cambios se suben al volver internet. Si editas en dos dispositivos se juntan solos; solo pregunta si cambiaste lo mismo en los dos.
- Se puede instalar como app desde el menú del navegador.

## Editor

| Acción | Cómo |
| --- | --- |
| Nodo dentro | `Tab` o el **+** de la derecha |
| Nodo debajo | `Enter` o el **+** de abajo |
| Editar | escribir con el nodo seleccionado, `F2` o doble clic |
| Moverse | flechas |
| Plegar rama | `Espacio` o el botón **–** |
| Borrar rama | `Supr` |
| Deshacer / rehacer | `Ctrl/Cmd+Z` · `Ctrl/Cmd+Shift+Z` |
| Mover nodos | soltar en el centro de otro (dentro) o entre dos (ordena); en el móvil, tocar antes para seleccionar |
| Subir o bajar un nodo | `Alt+↑` / `Alt+↓` |
| Copiar, cortar, pegar, duplicar ramas | `Ctrl/Cmd+C`, `X`, `V`, `D` |
| Ayuda | `?` |

Vídeos: YouTube, Bilibili (incluida la parte `?p=`), Vimeo, Streamable y .mp4, con minuto de inicio y de fin (se repite en bucle). En YouTube, además, cámara lenta y crear un nodo en el momento exacto.

## Desarrollo

```bash
npm install
npm run dev   # usa .env.local; sin él funciona en modo local (localStorage)
npm test      # con TEST_DATABASE_URL=postgres://… (base vacía) prueba también el SQL y los permisos
```

Base de datos nueva: ejecuta `supabase/schema.sql` y después `supabase/migrations/002_v2.sql`.

## Seguridad

- Supabase: RLS en `schemas` (solo el dueño lee/escribe), sin acceso `anon`, límites de tamaño, máximo 500 esquemas por usuario,
  dueño inmutable, funciones sin `EXECUTE` público. Contraseñas: mínimo 8 con letras y números; confirmación por email.
- Web: CSP estricta, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
  Solo se aceptan enlaces `http(s)`; los reproductores van en iframes con `sandbox`.
- `get_shared_schema` es la única puerta sin sesión: exige el identificador secreto del enlace y no devuelve quién es el dueño.
- `delete_my_account` solo puede borrar la cuenta de quien la llama.
- Esquema SQL en `supabase/schema.sql` y `supabase/migrations/`.

## Que Supabase no se pause

El plan gratis pausa el proyecto tras 7 días sin actividad. `vercel.json` programa un Cron que cada 5 días
(días 1, 6, 11, 16, 21, 26 y 31 de cada mes, 07:17 UTC) llama a `/api/keepalive`, que ejecuta `public.ping()`
(solo devuelve la hora). La ruta está protegida con la variable `CRON_SECRET` de Vercel.

## Skills de Three.js

`.claude/skills/` incluye las skills de [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills) (MIT).
