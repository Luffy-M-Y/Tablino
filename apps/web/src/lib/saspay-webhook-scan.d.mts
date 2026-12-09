export const WEBHOOK_SCAN_BATCH_SIZE: number;
export function findFirstInBatches<T, R>(
  items: readonly T[],
  read: (item: T) => Promise<R | null>,
  matches: (result: R) => boolean,
  batchSize?: number,
): Promise<{ found: true; item: T; result: R } | { found: false; unreachable: boolean }>;
