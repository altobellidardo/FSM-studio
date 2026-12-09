# FSM Studio

Editor visual para diseñar, validar y simular máquinas de Moore. La versión modular actual está en `editor/`; el archivo `Editor_de_Diagramas_de_Moore_v3.4.html` se conserva como referencia de la versión anterior.

## Empezar

Requiere [Bun](https://bun.sh/) 1.2 o superior.

```powershell
cd editor
bun install
bun run dev
```

El servidor local muestra la dirección para abrir el editor. Para generar las versiones independientes, incluida la versión offline:

```powershell
bun run build
```

## Documentación y verificación

Consulta [`editor/README.md`](editor/README.md) para conocer las funciones, el formato de proyecto y los comandos disponibles. Para ejecutar la verificación completa:

```powershell
bun run verify
```
