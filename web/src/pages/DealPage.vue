<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { type Deal, acceptDeal, getDeal, user } from "../api.ts";
import { dayCount, isDone, price, roleText, statusText } from "../words.ts";

const id = String(useRoute().params.id);
const deal = ref<Deal | null>(null);
const error = ref("");

// ---------- Polling: ask the server for the deal every 5 seconds while this page is open ----------

let latest = 0; // counts our requests, so a slow old answer can't replace a newer one

async function load() {
  const mine = ++latest;
  try {
    const fresh = await getDeal(id);
    if (mine !== latest) return;
    deal.value = fresh; // Vue updates the page if anything changed
    error.value = "";
  } catch (err) {
    if (mine === latest) error.value = (err as Error).message;
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { load(); timer = setInterval(load, 5000); });
onUnmounted(() => { latest++; clearInterval(timer); }); // stop asking when they leave the page

// After logging out, hide the private details straight away
watch(user, () => { deal.value = null; load(); });

// ---------- Mei: the invite link ----------

const link = window.location.origin + "/deal/" + id;
const linkBox = ref<HTMLInputElement>();
const copied = ref(false);

async function copyLink() {
  linkBox.value?.select(); // so she can still copy it by hand if the next line isn't allowed
  try {
    await navigator.clipboard.writeText(link);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 2000);
  } catch { /* the link is selected, so she can copy it herself */ }
}

// ---------- Minh: accepting ----------

const address = ref(""), acceptError = ref(""), busy = ref(false);
const isParty = computed(() => ["buyer", "supplier"].includes(deal.value?.yourRole ?? ""));

async function accept() {
  busy.value = true;
  acceptError.value = "";
  try {
    await acceptDeal(id, address.value.trim());
    await load(); // show the new status straight away
  } catch (err) {
    acceptError.value = (err as Error).message;
    load(); // perhaps someone else accepted first
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="narrow">
    <RouterLink v-if="user" to="/" class="back">Back to My deals</RouterLink>

    <template v-if="deal">
      <h1>{{ deal.product }}</h1>
      <p v-if="deal.yourRole" class="quiet">{{ roleText[deal.yourRole] }}</p>

      <section class="card">
        <span class="status" :class="{ done: isDone(deal.status) }" role="status">{{ statusText(deal.status) }}</span>
        <dl>
          <div><dt>Quantity</dt><dd>{{ deal.quantity }}</dd></div>
          <div><dt>Total price</dt><dd>{{ price(deal.amountXrp) }}</dd></div>
          <div><dt>Deliver within</dt><dd>{{ dayCount(deal.deliveryDays) }}</dd></div>
          <div v-if="deal.supplierAddress"><dt>Supplier's wallet</dt><dd>{{ deal.supplierAddress }}</dd></div>
        </dl>
      </section>

      <!-- Nobody has accepted yet -->
      <template v-if="deal.status === 'CREATED'">
        <section v-if="deal.yourRole === 'buyer'" class="card">
          <h2>Invite your supplier</h2>
          <p>Send them this link. The first person to accept becomes the supplier, so only share it with them.</p>
          <label>Invite link<input ref="linkBox" :value="link" readonly @focus="linkBox?.select()" /></label>
          <button type="button" @click="copyLink">{{ copied ? "Copied" : "Copy link" }}</button>
        </section>

        <section v-else-if="!user" class="card">
          <h2>You're invited to supply this order</h2>
          <p>Log in or create an account to accept it.</p>
          <RouterLink :to="{ path: '/login', query: { next: `/deal/${id}` } }" class="button">Log in to accept</RouterLink>
        </section>

        <form v-else class="card" @submit.prevent="accept">
          <h2>Accept this deal</h2>
          <p>By accepting, you agree to deliver this order on these terms. Don't ship until the buyer's money is locked.</p>
          <label>
            Your XRP wallet address
            <input v-model="address" required maxlength="100" placeholder="Starts with r" autocomplete="off" autocapitalize="off" spellcheck="false" />
            <small>Your payment goes here, and it can't be changed later. Never enter your secret.</small>
          </label>
          <small>No wallet yet? <a href="https://xrpl.org/resources/dev-tools/xrp-faucets" target="_blank" rel="noopener">Get a free Testnet wallet</a> and copy its address.</small>
          <p v-if="acceptError" class="error" role="alert">{{ acceptError }}</p>
          <button type="submit" :disabled="busy">{{ busy ? "Accepting..." : "Accept deal" }}</button>
        </form>
      </template>

      <!-- Accepted: what happens next -->
      <section v-else-if="deal.status === 'ACCEPTED' && isParty" class="card">
        <template v-if="deal.yourRole === 'buyer'">
          <h2>Your supplier accepted</h2>
          <p>Next, you lock the money. This page can't do that yet.</p>
        </template>
        <template v-else>
          <h2>You accepted this deal</h2>
          <p>Don't ship yet. Wait until this page says the money is locked.</p>
        </template>
      </section>

      <p v-else-if="!deal.yourRole" class="card">This deal already has a supplier.</p>

      <p v-if="error" class="error" role="alert">{{ error }} We'll keep trying.</p>
    </template>

    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else class="quiet">Loading the deal...</p>
  </div>
</template>
