# KUZUSHI

Tus instruccionales de BJJ como mapas mentales holográficos: **Guardia**, **Pasajes** y **Derribos**.
Next.js 15 · React Three Fiber · React Flow · Supabase · Vercel.

## Arrancar en local

```bash
npm install
npm run dev        # http://localhost:3000
```

Sin variables de entorno funciona en **modo local** (guarda en el navegador). Para la nube:

## Supabase

1. Crea un proyecto en supabase.com.
2. SQL Editor → pega y ejecuta `supabase/schema.sql` (tabla `schemas` con RLS: cada usuario solo ve lo suyo).
3. Project Settings → API → copia `URL` y `anon key` a `.env.local` (mira `.env.example`).
4. Entra en la app y crea tu cuenta. Después, en Authentication → Sign In / Providers, desactiva
   "Allow new users to sign up" para que nadie más pueda registrarse.

## Vercel

1. Sube el proyecto a GitHub e impórtalo en Vercel (detecta Next.js solo).
2. Añade `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en Environment Variables.
3. Deploy.

## Editor: atajos

| Tecla | Acción |
| --- | --- |
| `Tab` | Nodo hijo |
| `Enter` | Nodo hermano (si estás escribiendo, confirma) |
| Escribir con un nodo seleccionado | Reemplaza su título |
| `F2` / doble clic | Editar título |
| Flechas | Moverte por el árbol |
| `Espacio` | Plegar / desplegar rama |
| `Supr` / `Retroceso` | Borrar rama |
| `Ctrl/Cmd + Z` · `Ctrl/Cmd + Shift + Z` | Deshacer · Rehacer |
| Arrastrar un nodo sobre otro | Cambiarlo de padre |
| Arrastrar arriba/abajo | Reordenar entre hermanos |

Vídeos: YouTube, Bilibili (incluye `?p=` de cada parte), Vimeo y .mp4. El minuto se lee del enlace (`?t=`)
o lo pones a mano; el reproductor abre justo ahí.

## Importar desde XMind

En cada categoría → **Importar .md** (admite varios archivos a la vez). Reglas:
`#` raíz, `##`/`###` ramas, listas con sangría = sub-ramas, `1.` = Paso,
`⚠️`/`Error:` = Error común, `🔑`/`Clave:` = Detalle clave, `🔁`/`Contra:` = Contra,
`[texto](url) (12:30)` = vídeo con minuto. **Descargar .md** en el editor exporta en el mismo formato.

## Skills de Three.js

`.claude/skills/` incluye las skills de [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills) (MIT):
R3F, rendimiento, postprocesado, interacción, animación y fundamentos. Claude Code las carga solas al trabajar en este repo.
