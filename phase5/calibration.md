# Calibración — plan de medición (sin valores inventados)

**Regla:** no se inventan valores de Argon2id, cuota diaria de jobs del agente ni
mediciones de dispositivos. Se miden en hardware objetivo y se registran aquí antes de
activar `AGENT_READER_ENABLED`.

## 1. Argon2id (bóveda del agente)

Objetivo: elegir parámetros (memoria, iteraciones, paralelismo) que den un tiempo de
derivación aceptable en el hardware objetivo (PC del fundador y dispositivos beta).

Procedimiento:

1. Ejecutar el derivador Argon2id del `vault-core` (Rust) con varios conjuntos de
   parámetros en el hardware objetivo.
2. Medir tiempo de derivación (objetivo: entre 250 ms y 1000 ms por desbloqueo).
3. Registrar parámetros, tiempo medido, hardware (CPU, RAM) y fecha.
4. Actualizar la constante en `vault-core` y documentar aquí.

Estado: pendiente de medición. No se fija valor hasta tener datos.

## 2. Cuota diaria de jobs del agente

Objetivo: definir cuántos jobs por día puede procesar un dispositivo sin exceder los
límites de D1 (escrituras/día) ni degradar el servicio.

Procedimiento:

1. Medir escrituras D1 por job (lease, complete, snapshot, heartbeat).
2. Estimar con 1, 10 y 100 dispositivos activos.
3. Calcular la cuota diaria máxima por dispositivo que mantiene el uso dentro del plan
   gratuito de D1 (o documentar la decisión de activar Workers Paid).
4. Registrar la cuota en `wrangler.toml` / código y aquí.

Estado: pendiente de medición.

## 3. Medición de 1 / 10 / 100 dispositivos

Objetivo: validar el polling (60 s reposo, 10–15 s con lease), el throttle de
`last_seen_at` (5 min) y el costo D1.

Procedimiento:

1. Simular N dispositivos con el cliente de prueba (heartbeat + poll).
2. Medir: requests/min, escrituras D1/día, latencia p95, errores.
3. Comparar con los presupuestos de `docs/ops/slo.md`.
4. Registrar resultados por N (1, 10, 100) con fecha y commit.

Estado: pendiente. No se extrapolan valores sin medición.

## 4. Registro de resultados

| Fecha | Parámetro / métrica | Valor medido | Hardware | Commit | Notas     |
| ----- | ------------------- | ------------ | -------- | ------ | --------- |
| —     | —                   | —            | —        | —      | Pendiente |

Actualizar esta tabla cuando se ejecuten las mediciones. No inventar filas.
