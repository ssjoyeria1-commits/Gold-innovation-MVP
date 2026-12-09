# Gold Innovation · Panel administrativo (MVP)

Panel para gestionar la mano de obra en oro (recepciones, compromisos, pedidos, entregas y saldos en gramos) y las ventas a mayoristas de Gold Innovation. Demostración con datos ficticios; no está lista para producción.

- Contexto y reglas: [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md)
- Decisiones aprobadas: [DECISIONS.md](DECISIONS.md)
- Estado por fase: [PROGRESS.md](PROGRESS.md)

## Requisitos

- Node.js 22 o superior
- npm 10 o superior

## Instalación y ejecución

```bash
npm install                 # instala dependencias y genera el cliente de Prisma
cp .env.example .env        # base de datos SQLite local (dev.db)
npm run demo:setup          # crea las tablas y carga los datos ficticios
npm run dev                 # abre http://localhost:3000
```

Para una versión optimizada: `npm run build && npm start`.

`npm run demo:setup` se puede repetir: no duplica datos ni borra los existentes.

### Empezar la demo desde cero

Detenga la aplicación, borre el archivo `dev.db` y vuelva a ejecutar `npm run demo:setup`. Esto elimina todos los datos de esa base local; no lo haga con datos reales.

## Pruebas

```bash
npm test                    # pruebas unitarias de reglas (Vitest)
npm run typecheck           # tipos de TypeScript
npm run test:e2e            # recorridos en navegador (Playwright), usa su propia base e2e.db
```

Para los recorridos instale el navegador una vez con `npx playwright install chromium`, o indique uno existente con `CHROME_PATH=/ruta/a/chrome`.

## Estructura

```
prisma/              esquema, migraciones y datos semilla
src/domain/          reglas de negocio puras (gramos, clientes) con sus pruebas
src/server/          acceso a datos (solo servidor)
src/app/             pantallas y acciones de servidor
src/components/      componentes de interfaz y navegación
e2e/                 recorridos de Playwright y capturas
```

## Pasar a PostgreSQL

Cambie `provider` en `prisma/schema.prisma` a `postgresql`, use el adaptador `@prisma/adapter-pg` en `src/lib/db.ts`, ponga la URL en `DATABASE_URL` y ejecute `npx prisma migrate dev`.

## Seguridad

La demo local no tiene inicio de sesión. Antes de publicarla en Internet hay que activar autenticación y verificar el rol en cada acción del servidor (DECISIONS.md, D-07). Use solo datos ficticios en demos públicas.
