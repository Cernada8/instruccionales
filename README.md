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
| Mover nodos | arrastrar sobre otro (cambia de padre) o arriba/abajo (reordena) |
| Ayuda | `?` |

Vídeos: YouTube, Bilibili (incluida la parte `?p=`), Vimeo y .mp4, con minuto de inicio.

## Desarrollo

```bash
npm install
npm run dev   # usa .env.local; sin él funciona en modo local (localStorage)
```

## Seguridad

- Supabase: RLS en `schemas` (solo el dueño lee/escribe), sin acceso `anon`, límites de tamaño, máximo 500 esquemas por usuario,
  dueño inmutable, funciones sin `EXECUTE` público. Contraseñas: mínimo 8 con letras y números; confirmación por email.
- Web: CSP estricta, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
  Solo se aceptan enlaces `http(s)`; los reproductores van en iframes con `sandbox`.
- Esquema SQL completo en `supabase/schema.sql`.

## Que Supabase no se pause

El plan gratis pausa el proyecto tras 7 días sin actividad. `vercel.json` programa un Cron que cada 5 días
(días 1, 6, 11, 16, 21, 26 y 31 de cada mes, 07:17 UTC) llama a `/api/keepalive`, que ejecuta `public.ping()`
(solo devuelve la hora). La ruta está protegida con la variable `CRON_SECRET` de Vercel.

## Skills de Three.js

`.claude/skills/` incluye las skills de [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills) (MIT).
