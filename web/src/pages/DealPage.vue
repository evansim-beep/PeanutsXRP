<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { type Deal, acceptDeal, confirmDelivery, getDeal, lockMoney, user } from "../api.ts";
import DeliveryProof from "../parts/DeliveryProof.vue";
import LedgerProof from "../parts/LedgerProof.vue";
import ProofForm from "../parts/ProofForm.vue";
import ReviewPhoto from "../parts/ReviewPhoto.vue";
import { dateText, dayCount, explorerLink, isDone, price, roleText, statusText } from "../words.ts";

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

// ---------- Mei: locking the money ----------

const lockError = ref(""), locking = ref(false);

// The server sets the exact date when it locks: delivery days + 10
const refundFrom = computed(() => new Date(Date.now() + ((deal.value?.deliveryDays ?? 0) + 10) * 86_400_000));

async function lock() {
  locking.value = true; // turns the button off. The server also stops double clicks, in case this is skipped
  lockError.value = "";
  try {
    const result = await lockMoney(id);
    // Still ACCEPTED means the ledger said no, so the server put the deal back
    if (result.status === "ACCEPTED") lockError.value = "The ledger refused the payment, so no money was locked. Check that the supplier's wallet exists on Testnet, then try again.";
  } catch (err) {
    lockError.value = (err as Error).message;
  }
  await load();
  locking.value = false;
}

// ---------- After delivery ----------

const hasProof = computed(() => !["CREATED", "ACCEPTED", "LOCKING", "LOCKED"].includes(deal.value?.status ?? "CREATED") && !!(deal.value?.courier || deal.value?.tracking));

// Mei's 3 days start when the proof is accepted
const autoPayDate = computed(() => new Date(new Date(deal.value?.proofOkAt ?? Date.now()).getTime() + 3 * 86_400_000));

const payError = ref(""), paying = ref(false);

async function pay() {
  paying.value = true; // turns the button off. The server also makes sure the money only moves once
  payError.value = "";
  try {
    const result = await confirmDelivery(id);
    // Still PROOF_OK means the ledger said no, so the server put the deal back
    if (result.status === "PROOF_OK") payError.value = "The ledger refused the payment, so nothing was paid. Please try again.";
  } catch (err) {
    payError.value = (err as Error).message;
  }
  await load();
  paying.value = false;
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
          <h2>Lock your payment</h2>
          <p>Your supplier accepted. Lock {{ price(deal.amountXrp) }} now so they know it's safe to ship.</p>
          <ul class="points">
            <li>It can only go to the supplier's wallet above, or back to you.</li>
            <li>If nothing is delivered, you're refunded after {{ dateText(refundFrom) }}.</li>
            <li>Once it's locked, you can't cancel.</li>
          </ul>
          <small>This test version pays from a shared test wallet, not your own.</small>
          <p v-if="lockError" class="error" role="alert">{{ lockError }}</p>
          <button type="button" :disabled="locking" @click="lock">{{ locking ? "Locking..." : `Lock ${price(deal.amountXrp)}` }}</button>
        </template>
        <template v-else>
          <h2>You accepted this deal</h2>
          <p>Don't ship yet. Wait until this page says the money is locked.</p>
        </template>
      </section>

      <!-- Waiting for the ledger -->
      <section v-else-if="deal.status === 'LOCKING' && isParty" class="card">
        <h2>Locking the money</h2>
        <p>This usually takes a few seconds. You can leave this page and come back.</p>
      </section>

      <!-- Locked -->
      <section v-else-if="deal.status === 'LOCKED' && deal.yourRole === 'buyer'" class="card">
        <h2>Your money is locked</h2>
        <p>Your supplier can ship now. If nothing is delivered, you're refunded after {{ dateText(deal.refundableAfter!) }}.</p>
      </section>
      <ProofForm v-else-if="deal.status === 'LOCKED' && deal.yourRole === 'supplier'" :deal="deal" @sent="load" />

      <!-- The photo is being checked -->
      <section v-else-if="deal.status === 'CHECKING' && isParty" class="card">
        <h2>Checking the delivery photo</h2>
        <p>This can take up to a minute. You can leave this page and come back.</p>
      </section>
      <section v-else-if="deal.status === 'PROOF_REVIEW' && isParty" class="card">
        <h2>A person will check the photo</h2>
        <p>There's nothing to do for now. The money stays locked, and this page will update by itself.</p>
      </section>

      <!-- The proof was accepted -->
      <section v-else-if="deal.status === 'PROOF_OK' && isParty" class="card">
        <template v-if="deal.yourRole === 'buyer'">
          <h2>Did everything arrive?</h2>
          <p>Check your goods first. Paying your supplier can't be undone.</p>
          <p>If you do nothing, they're paid automatically on {{ dateText(autoPayDate) }}. You can't report a problem on this page yet.</p>
          <p v-if="payError" class="error" role="alert">{{ payError }}</p>
          <button type="button" :disabled="paying" @click="pay">{{ paying ? "Paying..." : `Yes, pay ${price(deal.amountXrp)}` }}</button>
        </template>
        <template v-else>
          <h2>Your proof was accepted</h2>
          <p>You're paid when the buyer confirms, or automatically on {{ dateText(autoPayDate) }} if they say nothing.</p>
        </template>
      </section>

      <!-- The money is moving, or has moved -->
      <section v-else-if="deal.status === 'PAYING' && isParty" class="card">
        <h2>Paying the supplier</h2>
        <p>This usually takes a few seconds. You can leave this page and come back.</p>
      </section>
      <section v-else-if="deal.status === 'PAID' && isParty" class="card">
        <h2>{{ deal.yourRole === "supplier" ? "You've been paid" : "Deal done" }}</h2>
        <p class="good">{{ price(deal.amountXrp) }} went from the lock to {{ deal.yourRole === "supplier" ? "your" : "your supplier's" }} wallet.</p>
        <a v-if="deal.payoutTxHash" :href="explorerLink(deal.payoutTxHash)" target="_blank" rel="noopener" class="button second">See the payment on the XRP test ledger</a>
      </section>

      <p v-else-if="!deal.yourRole" class="card">This deal already has a supplier.</p>

      <DeliveryProof v-if="hasProof" :deal="deal" />

      <!-- The reviewer looks at the photo first, then decides -->
      <ReviewPhoto v-if="deal.status === 'PROOF_REVIEW' && deal.yourRole === 'reviewer'" :deal="deal" @decided="load" />
      <p v-else-if="deal.yourRole === 'reviewer' && deal.status !== 'DISPUTED'" class="card">There's nothing for you to decide on this deal right now.</p>
      <p v-else-if="deal.yourRole === 'reviewer'" class="card">You can't settle disputes on this page yet.</p>

      <LedgerProof v-if="deal.txHash && !['ACCEPTED', 'LOCKING'].includes(deal.status)" :key="deal.txHash" :deal="deal" />

      <p v-if="error" class="error" role="alert">{{ error }} We'll keep trying.</p>
    </template>

    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else class="quiet">Loading the deal...</p>
  </div>
</template>
