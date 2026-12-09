# FSM Studio

Diseñá, validá y simulá máquinas de Moore en un editor visual, directamente desde el navegador.

**[Abrir MooreStudio](https://moore-studio.pages.dev/)** · [Guía técnica y de desarrollo](editor/README.md)

## Qué podés hacer

- Crear diagramas con estados, transiciones, salidas, anotaciones y subdiagramas.
- Organizar el lienzo con zoom, minimapa, guías inteligentes, cuadrícula y modo presentación.
- Definir el alfabeto Σ; escribir etiquetas con símbolos individuales o rangos como `0-9` y `a-c`.
- Validar determinismo, estado inicial, transiciones faltantes, alcanzabilidad y referencias.
- Simular palabras y revisar la secuencia de estados y salidas.
- Minimizar máquinas de Moore deterministas.
- Importar proyectos `.moore.json` y exportar diagramas o tablas en varios formatos.

## Probar en línea

La aplicación está desplegada en **[moore-studio.pages.dev](https://moore-studio.pages.dev/)**. No necesitás instalar nada para usarla.

## Ejecutar localmente

Requiere [Bun](https://bun.sh/) 1.2 o superior.

```powershell
cd editor
bun install
bun run dev
```

Abrí la dirección local que muestra el servidor. El editor usa módulos ES; no abras `editor/index.html` directamente como `file://`.

## Desarrollar y verificar

Desde `editor/`:

| Comando | Uso |
|---|---|
| `bun run verify` | Formato, lint, build, pruebas unitarias y E2E |
| `bun run test` | Pruebas unitarias de la lógica |
| `bun run test:e2e` | Pruebas de navegador con Microsoft Edge |
| `bun run build` | Genera las versiones listas para distribuir |
| `bun run lint` | Analiza errores y patrones sospechosos |
| `bun run format` | Aplica el formato de Biome |

El build genera en `editor/dist/` una versión legible, una minificada y otra offline. La versión offline incluye las dependencias vendorizadas y puede abrirse sin conexión; los artefactos generados no se versionan.

## Estructura

| Ruta | Contenido |
|---|---|
| `editor/js/core/` | Lógica de dominio: importación, validación, simulación, minimización y serialización |
| `editor/js/state/` | Estado, almacenamiento y deshacer/rehacer |
| `editor/js/diagram/` | Geometría, renderizado SVG, guías y minimapa |
| `editor/js/interaction/` | Puntero, teclado y menú contextual |
| `editor/js/ui/` | Inspector, modales, alfabeto, colores y exportación |
| `editor/tests/` | Pruebas unitarias y de integración de navegador |
| `editor/vendor/` | Dependencias locales usadas por el build offline |
| `Editor_de_Diagramas_de_Moore_v3.4.html` | Versión anterior, conservada como referencia |

La [guía técnica](editor/README.md) explica los comandos, el formato `.moore.json`, la arquitectura y el proceso de build con más detalle.

## Licencia

Este repositorio todavía no incluye un archivo de licencia. Que el código sea público en GitHub no concede por sí solo permisos adicionales de reutilización o redistribución.
