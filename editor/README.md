# Guía técnica de MooreStudio

MooreStudio es el editor modular de FSM Studio para diseñar máquinas de Moore en el navegador. La aplicación publicada está en [moore-studio.pages.dev](https://moore-studio.pages.dev/).

## Desarrollo local

Requiere Bun 1.2 o superior y un navegador moderno. Desde este directorio:

```powershell
bun install
bun run dev
```

El servidor local escucha en `http://localhost:4173`. Se necesita HTTP en desarrollo porque el navegador bloquea módulos ES cargados desde `file://`.

### Comandos

| Comando | Descripción |
|---|---|
| `bun run verify` | Ejecuta formato, lint, build, pruebas unitarias y ambas suites E2E |
| `bun run format` | Aplica el formato definido en `biome.json` |
| `bun run format:check` | Comprueba el formato sin modificar archivos |
| `bun run lint` | Ejecuta Biome |
| `bun test` | Ejecuta las pruebas de lógica, sin navegador |
| `bun run test:e2e` | Ejecuta E2E contra el build minificado usando Microsoft Edge |
| `bun run test:offline` | Ejecuta E2E contra el build offline y sin red |
| `bun run build` | Genera las tres versiones de distribución |

Para probar otra salida E2E:

```powershell
bun run build
bun run test:e2e -- MooreStudio.html
bun run test:e2e -- MooreStudio.offline.html
```

Las pruebas E2E requieren Microsoft Edge instalado. El ejecutable se busca en las rutas de instalación habituales de Windows; la lista puede ajustarse en `tests/e2e.mjs`.

## Arquitectura

`js/main.js` inicia la aplicación y conecta sus módulos. El código está organizado por responsabilidad:

| Módulo | Responsabilidad |
|---|---|
| `js/core/` | Funciones de dominio sin DOM: sanitización, esquema, alfabeto, importación, validación, simulación y minimización |
| `js/state/` | Estado de la aplicación, persistencia e historial |
| `js/diagram/` | Geometría, renderizado SVG, guías inteligentes y minimapa |
| `js/interaction/` | Eventos de puntero, atajos y menús contextuales |
| `js/ui/` | Inspector, modales, alfabeto, controles, colores y exportación |
| `js/app.js` | Inicialización del editor |
| `js/features.js` | Importación y flujos de validación, simulación, minimización y anotaciones |
| `tests/` | Pruebas unitarias y de integración |
| `vendor/` | Copias locales de Tailwind, Lucide y jsPDF para la salida offline |

`js/core/index.js` es la superficie pública de la lógica de dominio. El script de build comprueba que todos los módulos JavaScript estén conectados a `js/main.js`.

## Builds de distribución

`bun run build` genera archivos en `dist/`:

- `MooreStudio.html`: build legible, útil para depuración.
- `MooreStudio.min.html`: build minificado, con dependencias principales cargadas desde CDN.
- `MooreStudio.offline.html`: build autocontenido, con dependencias locales incluidas; puede abrirse desde `file://`.

`dist/` es contenido generado y está excluido de Git. La aplicación desplegada en Cloudflare Pages se puede abrir en [moore-studio.pages.dev](https://moore-studio.pages.dev/).

## Archivos de proyecto

Los proyectos se exportan como `.moore.json` e incluyen identificadores de aplicación y formato, `schemaVersion`, versión, alfabeto y arreglos de estados, transiciones, anotaciones y vistas guardadas.

- El esquema actual es la versión `2`; incluye el alfabeto Σ declarado.
- Los proyectos anteriores sin `schemaVersion` se normalizan durante la importación.
- Los esquemas más recientes que el editor no soporta se rechazan para evitar una modificación silenciosa.
- Si un archivo de esquema 1 no declara Σ, el alfabeto se deriva de las etiquetas.

### Alfabeto y etiquetas

Σ define las columnas de tablas, la comprobación de transiciones completas y los símbolos sugeridos en el inspector.

Las etiquetas aceptan símbolos separados por coma o `/`, además de rangos inclusivos:

```text
2-9       → 2, 3, 4, 5, 6, 7, 8, 9
a-c, x    → a, b, c, x
0/1       → 0, 1
```

Solo se expanden rangos numéricos o de letras de una misma mayúscula/minúscula. Los rangos inválidos se conservan como símbolos literales. La expansión se limita a 512 símbolos y Σ a 64; las etiquetas mantienen su forma compacta en el lienzo.

Para conocer las funciones disponibles, abrir la aplicación o ver la estructura del repositorio, consultá el [README principal](../README.md).
