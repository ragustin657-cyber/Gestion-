# Entrega 155 — Pulido: Ganancias abierto en la liquidación y menores de E154

## Intención
- §3.7 (E122): el cálculo de Ganancias abierto no se cerraba al pasar a otra liquidación con el mismo empleado.
- Menores diferidos de E154 en el F.572.

## Qué cambia
- Web: hook `useVerGanancias(id, elegido)` en `LiquidacionPage.tsx`; se cierra al cambiar la liquidación (`id`) o el empleado.
- API `f572.service.ts`: la omisión por orden solo aplica si el XML trae número de presentación (> 0); sin número sigue la regla de confirmación.
- API `f572-xml.ts`: avisos con «sin nombre» (carga sin apellido ni nombre) y «sin CUIT» (otro empleador sin CUIT).
- Prueba nueva: reimportar el mismo número sobre una corrección manual pide confirmación y, confirmado, reemplaza.

## Enfoques
1. Hook exportado y probado con `renderHook` (elegido): prueba liviana sin montar la página entera.
2. Prueba de la página completa: requiere simular muchas consultas.

## No objetivos
«hasta» 0 en períodos de deducción (queda diferido).
