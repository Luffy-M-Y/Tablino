import assert from "node:assert/strict";
import test from "node:test";
import { findFirstInBatches, WEBHOOK_SCAN_BATCH_SIZE } from "../src/lib/saspay-webhook-scan.mjs";

// Audit du 09/12, F1 : relecture des sessions par paquets, arrêt à la première qui correspond.

test("findFirstInBatches : trouve l'élément et s'arrête au paquet qui le contient", async () => {
  const items = Array.from({ length: 35 }, (_, index) => index);
  const read = [];
  const search = await findFirstInBatches(
    items,
    async (item) => {
      read.push(item);
      return { tx: "tx-" + item };
    },
    (result) => result.tx === "tx-12",
  );
  assert.deepEqual(search, { found: true, item: 12, result: { tx: "tx-12" } });
  assert.equal(WEBHOOK_SCAN_BATCH_SIZE, 10);
  assert.equal(read.length, 20);
});

test("findFirstInBatches : un échec de relecture avant la correspondance ne l'empêche pas", async () => {
  const search = await findFirstInBatches(
    [1, 2, 3],
    async (item) => (item === 1 ? null : { tx: item }),
    (result) => result.tx === 3,
    2,
  );
  assert.deepEqual(search, { found: true, item: 3, result: { tx: 3 } });
});

test("findFirstInBatches : rien trouvé, unreachable seulement si une relecture a échoué", async () => {
  const reached = await findFirstInBatches([1, 2], async (item) => ({ tx: item }), () => false);
  assert.deepEqual(reached, { found: false, unreachable: false });
  const failed = await findFirstInBatches([1, 2], async (item) => (item === 2 ? null : { tx: item }), () => false);
  assert.deepEqual(failed, { found: false, unreachable: true });
  const empty = await findFirstInBatches([], async () => ({ tx: 1 }), () => true);
  assert.deepEqual(empty, { found: false, unreachable: false });
});

test("findFirstInBatches : au plus 10 relectures en même temps, taille invalide ramenée à 10", async () => {
  for (const size of [undefined, 0, -3, 2.5]) {
    let inFlight = 0;
    let peak = 0;
    let calls = 0;
    await findFirstInBatches(Array.from({ length: 25 }, (_, index) => index), async () => {
      calls += 1;
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return null;
    }, () => false, size);
    assert.equal(calls, 25);
    assert.equal(peak, 10);
  }
});
