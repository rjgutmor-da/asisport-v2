---
name: antigravity-performance
description: >
  Diagnosticar carga lenta, consultas repetidas a Supabase y problemas de caché,
  precarga o invalidación en las pantallas de AsiSportv2 con TanStack Query.
---

# Rendimiento en AsiSportv2

## Grupos de entrenamiento

SaaSport y AsiSportv2 organizan a los alumnos por **grupo de entrenamiento**. En AsiSportv2, algunos identificadores históricos contienen la palabra `cancha`. En el flujo de asistencia esos identificadores representan el grupo del alumno.

| Para revisar | Implementación en AsiSportv2 |
| --- | --- |
| Qué ve el entrenador | `src/pages/Asistencia.jsx` muestra «Elige tu grupo». |
| Qué opciones aparecen | `src/features/asistencias/hooks/useAsistencias.js` combina los datos de `useMasterData` con las asignaciones de alumnos según el rol y el entrenador seleccionado. |
| Cómo se obtienen los grupos | `getCanchas`, en `src/services/maestros.js`, llama a `rpc_obtener_grupos_con_entrenador` con la escuela actual, reúne los horarios por grupo activo y devuelve los grupos ordenados por nombre. |
| Cómo se comparten los resultados | `src/hooks/useMasterData.js` usa `queryKeys.canchas` y `getCanchas` tanto en `useCanchas` como en `useMasterData`. La precarga de `src/context/AuthContext.jsx` usa esa misma clave y ese mismo servicio. |

En instrucciones funcionales y textos para la escuela, usá **grupo**. Para cambios de rendimiento, conservá los nombres de campos, funciones y claves que esperan los consumidores actuales. Reutilizá el servicio y los filtros del flujo que estás optimizando. Consultar una supuesta tabla `canchas` a partir del nombre de la clave omitiría la lógica de grupos del servicio.

## Diagnóstico y verificación

1. Reproducí la demora con la escuela, el rol y los filtros del caso. En la pestaña Red del navegador, compará la primera carga con la vuelta a la misma pantalla. Identificá qué consulta se repite, sus parámetros y cuánto tarda.
2. Seguí la petición desde la pantalla hasta el hook y el servicio. Revisá las opciones de TanStack Query en `src/main.jsx`, los tiempos de cada hook y, para grupos, la caché adicional de `getCanchas`. Distinguí una consulta duplicada de una consulta necesaria al cambiar de escuela, entrenador o filtros.
3. Reutilizá las claves y servicios existentes para la lectura y la precarga. Mantené la nómina completa fuera de la precarga de datos maestros. En listas y estadísticas conservá el rango, la paginación y los filtros que determinan el resultado.
4. Después de guardar un cambio, verificá qué familias de consultas dependen de él y si el servicio conserva otra copia. Para eventos de alumnos, revisá `src/hooks/useAlumnosRealtime.js` y dónde se monta antes de agregar suscripciones.
5. Repetí el recorrido con los mismos filtros y compará las peticiones. En asistencia, comprobá que el entrenador conserva sus grupos y horarios, que el administrador puede filtrar por entrenador y que un cambio de asignación se refleja al volver a consultar.
