# Pollos Tello’s – Frontend

Aplicación web (React + Vite) que combina catálogo digital, checkout asistido por WhatsApp y fidelización. Este README documenta el estado final del proyecto antes de iniciar nuevas migraciones.

---

## Stack Principal

- React 18 + TypeScript + Vite 7  
- Zustand para carrito y estado persistente (`src/store/cart.ts`)  
- Firebase Auth (Google) + API propia (NestJS) para sesión e identificación (`src/hooks/useAuth.tsx`, `src/utils/api.ts`)  
- Vite PWA (`vite.config.ts`) con service worker gestionado por Workbox  
- CSS modularizado (`src/styles/*.css`) + componentes reutilizables (`src/components/…`)

---

## Estructura Relevante

| Ruta | Descripción |
|------|-------------|
| `src/pages/Home.tsx` | Dashboard público: progreso de usuario, acceso a descuentos. |
| `src/pages/Menu.tsx` | Renderiza secciones dinámicas del menú (combos, individuales, extras). |
| `src/pages/Checkout.tsx` | Formulario mixto (invitado/registrado) y disparo a WhatsApp + API `/orders`. |
| `src/components/admin/AdminPublishSection.tsx` | Gestor de secciones y productos (optimiza imágenes, audiencias). |
| `src/components/orders/*` | Modales operativos del panel (timeline, chat interno, gestión de estados). |
| `src/utils/api.ts` | Cliente REST centralizado, añade `Authorization` + `x-api-key`. |
| `src/utils/firebase.ts` | Inicializa Firebase (lazy) con credenciales de entorno. |
| `src/styles/admin.css`, `src/styles/base.css` | Layout base y estilos granulares del admin y front. |

---

## Variables de Entorno

Crear un archivo `.env` (no se versiona) con las siguientes claves:

```bash
VITE_API_URL=https://pollos-tellos-api.onrender.com    # Endpoint del backend NestJS
VITE_API_KEY=xxx                                       # Mismo valor que API_KEY en Render
VITE_ADMIN_EMAIL=admin@pollostellos.com                # Email habilitado para /admin

# Firebase Auth
VITE_FIREBASE_API_KEY=…
VITE_FIREBASE_AUTH_DOMAIN=…
VITE_FIREBASE_PROJECT_ID=…
VITE_FIREBASE_STORAGE_BUCKET=…
VITE_FIREBASE_MESSAGING_SENDER_ID=…
VITE_FIREBASE_APP_ID=…
```

> **Nota**: al migrar a una nueva marca, duplicar este archivo y reemplazar los valores por el nuevo proyecto Firebase / backend.

---

## Instalación y Desarrollo Local

```bash
npm install
npm run dev         # servidor en http://localhost:5173
```

Requisitos: Node.js 18+ y backend en ejecución (ver README del API). Los endpoints esperan autenticación Firebase; para testing rápido se puede iniciar sesión con Google en el entorno local.

---

## Builds y Deploy (Firebase Hosting)

```bash
npm run build
firebase deploy --only hosting
```

La build genera los artefactos en `dist/` y actualiza el service worker. Tras desplegar **limpiar el cache en el navegador**:

1. DevTools → Application → Storage → `Clear site data`.  
2. Application → Service Workers → `Unregister`.  
3. Recargar la página (se fuerza la descarga del CSS/JS nuevo).

> Para evitar limpiezas manuales se recomienda, en futuras iteraciones, agregar versión/hash al SW.

---

## Integración con el Backend

- Los métodos en `src/utils/api.ts` llaman a la API NestJS desplegada en Render.  
- `VITE_API_KEY` debe coincidir con la env del backend (`API_KEY`).  
- `useAuth` sincroniza Firebase Auth con la API (crea/actualiza usuario).  
- El admin se habilita comparando el email autenticado contra `VITE_ADMIN_EMAIL`. El backend también valida permisos mediante guardias JWT.

---

## Funcionalidades Clave

- **Catálogo dinámico**: las secciones creadas en admin aparecen automáticamente en `Menu.tsx`. Secciones incluyen títulos/hero y se ordenan por `sortOrder`.  
- **Checkout asistido**: invitado/registrado completan datos; la app guarda la compra en Supabase y abre WhatsApp con mensaje preformateado. Invitados dependen menos de la latencia del backend.  
- **Fidelización**: `Home.tsx` y `DiscountsModal` gestionan descuentos propios, referidos y estadísticas de ahorro.  
- **Panel operativo**: `AdminPanel` ofrece pipeline de pedidos, detalles con timeline horizontal, chat interno y acciones rápidas.  
- **Publicación de productos**: `AdminPublishSection` optimiza imágenes (WebP ~65 KB), define audiencias, visibilidad y opciones. Se agregó eliminación de secciones y productos con confirmaciones.  
- **PWA**: instalación en dispositivos móviles, cache controlado para la API (`NetworkFirst`).

---

## Scripts Útiles

| Script | Descripción |
|--------|-------------|
| `npm run dev` | Ambiente local con HMR. |
| `npm run build` | Build de producción + SW. |
| `npm run preview` | Sirve la build localmente. |
| `npm run lint` / `npm run test` | Configurados para ESLint/Vitest (añadir según necesidad). |

---

## Migración a Nuevos Proyectos

1. Clonar este repo en una carpeta nueva (p. ej. `moda-front`).  
2. Actualizar assets, tokens de estilo, textos (`DEFAULT_TITLES` / `DEFAULT_EYEBROWS` en `Menu.tsx`).  
3. Definir nuevo `.env` con credenciales del proyecto de moda.  
4. Ajustar copy de checkout/fidelización y crear secciones/productos desde el admin.  
5. Seguir el README del backend para replicar la API y conectar ambos proyectos.

Este documento cierra la versión Pollos Tello’s y deja listo el código para futuras adaptaciones privadas.
