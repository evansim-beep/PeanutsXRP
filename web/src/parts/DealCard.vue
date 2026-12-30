<script setup lang="ts">
// One deal in the list. Clicking anywhere on the card opens the deal.
import { computed } from "vue";
import type { Deal } from "../api.ts";
import { dayCount, isDone, nextStep, price, statusText } from "../words.ts";

const props = defineProps<{ deal: Deal; role: string }>();
const yourTurn = computed(() => nextStep(props.deal)); // undefined when they're waiting for someone else
</script>

<template>
  <li class="card deal-card">
    <div class="heading">
      <h2>{{ deal.product }}</h2>
      <span class="status" :class="{ done: isDone(deal.status) }">{{ statusText(deal.status) }}</span>
    </div>
    <p>{{ deal.quantity }} for {{ price(deal.amountXrp) }}, delivered within {{ dayCount(deal.deliveryDays) }}</p>
    <p class="quiet">{{ role }}</p>
    <RouterLink :to="`/deal/${deal.id}`" class="button open" :class="{ second: !yourTurn }" :aria-label="`${yourTurn ?? 'View deal'}: ${deal.product}`">
      {{ yourTurn ?? "View deal" }}
    </RouterLink>
  </li>
</template>
