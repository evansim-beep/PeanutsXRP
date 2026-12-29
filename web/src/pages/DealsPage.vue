<script setup lang="ts">
import { onMounted, ref } from "vue";
import { type Deal, listDeals } from "../api.ts";
import { dayCount, isDone, price, roleText, statusText } from "../words.ts";

const deals = ref<Deal[] | null>(null); // null = still loading
const error = ref("");

async function load() {
  error.value = "";
  try {
    deals.value = await listDeals();
  } catch (err) {
    error.value = (err as Error).message;
  }
}
onMounted(load);
</script>

<template>
  <div class="heading">
    <h1>My deals</h1>
    <RouterLink v-if="deals?.length" to="/new" class="button">Create a deal</RouterLink>
  </div>

  <div v-if="error" class="card">
    <p class="error" role="alert">{{ error }}</p>
    <button type="button" class="second" @click="load">Try again</button>
  </div>

  <p v-else-if="!deals" class="quiet">Loading your deals...</p>

  <div v-else-if="!deals.length" class="card">
    <h2>No deals yet</h2>
    <p>Create a deal when you want to buy from a supplier you don't know yet.</p>
    <RouterLink to="/new" class="button">Create a deal</RouterLink>
  </div>

  <ul v-else class="deals">
    <li v-for="deal in deals" :key="deal.id" class="card">
      <div class="heading">
        <h2><RouterLink :to="`/deal/${deal.id}`">{{ deal.product }}</RouterLink></h2>
        <span class="status" :class="{ done: isDone(deal.status) }">{{ statusText(deal.status) }}</span>
      </div>
      <p>{{ deal.quantity }} for {{ price(deal.amountXrp) }}, delivered within {{ dayCount(deal.deliveryDays) }}</p>
      <p class="quiet">{{ deal.yourRole ? roleText[deal.yourRole] : "" }}</p>
    </li>
  </ul>
</template>
