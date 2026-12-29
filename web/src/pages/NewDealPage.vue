<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { createDeal } from "../api.ts";

const router = useRouter();
const product = ref(""), quantity = ref(100), price = ref(10), days = ref(14);
const error = ref(""), busy = ref(false);

async function submit() {
  busy.value = true; // turns the button off, so a double click can't make two deals
  error.value = "";
  try {
    const deal = await createDeal({ product: product.value, quantity: quantity.value, amountXrp: String(price.value), deliveryDays: days.value });
    router.push(`/deal/${deal.id}`); // so she can copy the invite link
  } catch (err) {
    error.value = (err as Error).message;
    busy.value = false;
  }
}
</script>

<template>
  <div class="narrow">
    <h1>Create a deal</h1>
    <p class="quiet">You're the buyer. No money moves yet.</p>

    <form class="card" @submit.prevent="submit">
      <label>What are you buying?<input v-model="product" required maxlength="200" placeholder="Bags of peanuts" /></label>
      <div class="pair">
        <label>Quantity<input v-model.number="quantity" type="number" required min="1" max="1000000" step="1" /></label>
        <label>Total price (test XRP)<input v-model.number="price" type="number" required min="0.000001" max="999999999" step="any" /></label>
      </div>
      <label>
        Deliver within (days)
        <input v-model.number="days" type="number" required min="1" max="365" step="1" />
        <small>If nothing is delivered, you can be refunded 10 days after this.</small>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy">{{ busy ? "Creating..." : "Create deal" }}</button>
      <RouterLink to="/" class="link">Cancel</RouterLink>
    </form>
  </div>
</template>
