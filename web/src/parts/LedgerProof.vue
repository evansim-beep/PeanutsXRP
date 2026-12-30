<script setup lang="ts">
// Shows what the public ledger says about the locked money, and checks it against this deal.
import { computed, onMounted, ref } from "vue";
import type { Deal } from "../api.ts";
import { type LedgerRecord, readEscrow } from "../ledger.ts";
import { explorerLink, timeText } from "../words.ts";

const props = defineProps<{ deal: Deal }>();
const record = ref<LedgerRecord | null>(null);
const error = ref("");

async function load() {
  error.value = "";
  try {
    record.value = await readEscrow(props.deal.txHash!);
  } catch (err) {
    error.value = (err as Error).message;
  }
}
onMounted(load); // once is enough, because a final record on the ledger never changes

const matches = computed(() => record.value?.paidTo === props.deal.supplierAddress && record.value?.amountXrp === Number(props.deal.amountXrp));
</script>

<template>
  <section class="card">
    <h2>What the public ledger says</h2>

    <template v-if="record">
      <p v-if="matches" class="good">The ledger's record matches this deal.</p>
      <p v-else class="error" role="alert">The ledger's record does not match this deal. Don't ship or pay until this is sorted out.</p>
      <dl>
        <div><dt>Amount locked</dt><dd>{{ record.amountXrp }} test XRP</dd></div>
        <div><dt>Can only be paid to</dt><dd>{{ record.paidTo }}</dd></div>
        <div v-if="record.lockedAt"><dt>Locked on</dt><dd>{{ timeText(record.lockedAt) }}</dd></div>
        <div v-if="deal.status !== 'PAID'"><dt>Refund deadline</dt><dd>{{ timeText(record.refundableAfter) }}</dd></div>
      </dl>
    </template>
    <p v-else-if="!error" class="quiet">Reading the ledger...</p>
    <template v-else>
      <p>{{ error }} This doesn't affect the locked money.</p>
      <button type="button" class="second" @click="load">Try again</button>
    </template>

    <small>Your browser reads this from the XRP test ledger, not from our server. <a :href="explorerLink(deal.txHash!)" target="_blank" rel="noopener">Check it on the public explorer</a></small>
  </section>
</template>
