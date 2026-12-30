<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { type Deal, listDeals, user } from "../api.ts";
import DealCard from "../parts/DealCard.vue";
import { roleText } from "../words.ts";

const deals = ref<Deal[] | null>(null); // null = still loading
const error = ref("");

// The server only sends a reviewer the deals that are waiting for a decision
const toReview = computed(() => deals.value?.filter((deal) => deal.yourRole === "reviewer") ?? []);
const mine = computed(() => deals.value?.filter((deal) => deal.yourRole !== "reviewer") ?? []);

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
  <div v-if="error" class="card">
    <p class="error" role="alert">{{ error }}</p>
    <button type="button" class="second" @click="load">Try again</button>
  </div>

  <p v-else-if="!deals" class="quiet">Loading your deals...</p>

  <template v-else>
    <section v-if="user?.isReviewer" class="review">
      <h1>Waiting for your review</h1>
      <ul v-if="toReview.length" class="deals">
        <DealCard v-for="deal in toReview" :key="deal.id" :deal="deal" role="Needs your decision" />
      </ul>
      <p v-else class="card">Nothing to review right now.</p>
    </section>

    <div class="heading">
      <h1>My deals</h1>
      <RouterLink v-if="mine.length" to="/new" class="button">Create a deal</RouterLink>
    </div>

    <ul v-if="mine.length" class="deals">
      <DealCard v-for="deal in mine" :key="deal.id" :deal="deal" :role="deal.yourRole ? roleText[deal.yourRole] : ''" />
    </ul>
    <div v-else class="card">
      <h2>No deals yet</h2>
      <p>Create a deal when you want to buy from a supplier you don't know yet.</p>
      <RouterLink to="/new" class="button">Create a deal</RouterLink>
    </div>
  </template>
</template>
