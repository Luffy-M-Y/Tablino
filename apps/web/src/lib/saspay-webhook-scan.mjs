/** Sessions relues en même temps chez SasPay par le webhook (audit du 09/12, F1). */
export const WEBHOOK_SCAN_BATCH_SIZE = 10;

/**
 * Relit les éléments par paquets et s'arrête au premier qui correspond.
 * `read` renvoie null si la relecture a échoué. « unreachable » : aucun ne correspond et
 * au moins une relecture a échoué (le webhook répond alors 503 pour être renvoyé).
 */
export async function findFirstInBatches(items, read, matches, batchSize = WEBHOOK_SCAN_BATCH_SIZE) {
  const size = Number.isInteger(batchSize) && batchSize > 0 ? batchSize : WEBHOOK_SCAN_BATCH_SIZE;
  let unreachable = false;
  for (let start = 0; start < items.length; start += size) {
    const batch = items.slice(start, start + size);
    const results = await Promise.all(batch.map((item) => read(item)));
    for (let index = 0; index < batch.length; index += 1) {
      const result = results[index];
      if (result === null) {
        unreachable = true;
      } else if (matches(result)) {
        return { found: true, item: batch[index], result };
      }
    }
  }
  return { found: false, unreachable };
}
