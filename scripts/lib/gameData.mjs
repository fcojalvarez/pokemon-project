/**
 * Escribir una fila de `game_data`. Lo usan todos los scripts que suben datos.
 *
 * `updated_at` solo cambia si cambia el contenido: es la versión que mira la
 * app (src/lib/filasDeDatos.js) para saber si tiene que volver a bajar la
 * fila. Antes se ponía a now() en cada pasada, así que aunque los datos fueran
 * idénticos todos los dispositivos bajaban otra vez el roster, los rankings y
 * los textos (unos 470 KB comprimidos) cada día. `generated_at` sí se renueva
 * siempre: dice cuándo pasó el script por última vez.
 *
 * @param {import('pg').Client} client
 * @param {string} name
 * @param {unknown} payload
 * @param {{ sinContar?: string[] }} opciones `sinContar`: campos de primer
 *        nivel que no cuentan como cambio (la fecha de la pasada)
 * @returns {Promise<number>} los bytes del JSON
 */
export async function guardarFila(client, name, payload, { sinContar = [] } = {}) {
  const json = JSON.stringify(payload)
  // `jsonb - text[]` solo vale para objetos y listas de textos; con la lista
  // vacía no quita nada, pero se evita la resta para no depender de eso.
  const comparar = (campo) => (sinContar.length ? `(${campo} - $4::text[])` : campo)
  await client.query(
    `INSERT INTO public.game_data AS g (name, payload, bytes, generated_at, updated_at)
          VALUES ($1, $2::jsonb, $3, now(), now())
     ON CONFLICT (name) DO UPDATE
            SET payload = EXCLUDED.payload,
                bytes = EXCLUDED.bytes,
                generated_at = EXCLUDED.generated_at,
                updated_at = CASE
                  WHEN ${comparar('g.payload')} IS DISTINCT FROM ${comparar('EXCLUDED.payload')} THEN now()
                  ELSE g.updated_at
                END`,
    sinContar.length ? [name, json, json.length, sinContar] : [name, json, json.length]
  )
  return json.length
}
