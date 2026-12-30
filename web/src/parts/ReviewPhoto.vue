<script setup lang="ts">
// A reviewer accepts or rejects a delivery photo. This never moves money: accepting only starts Mei's 3 days.
import { ref } from "vue";
import { type Deal, decidePhoto } from "../api.ts";
import { IN_PERSON } from "../words.ts";

const props = defineProps<{ deal: Deal }>();
const emit = defineEmits<{ decided: [] }>();

const rejecting = ref(false), reason = ref("");
const error = ref(""), busy = ref(false);

async function decide(outcome: "accept_proof" | "reject_proof") {
  busy.value = true;
  error.value = "";
  try {
    await decidePhoto(props.deal.id, outcome, reason.value.trim());
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
  if (!error.value) emit("decided");
}
</script>

<template>
  <section class="card">
    <h2>Does this photo prove the delivery?</h2>
    <ul class="points">
      <li>The parcel looks like {{ deal.quantity }} × {{ deal.product }}</li>
      <li v-if="deal.courier === IN_PERSON">It shows the goods where they were delivered</li>
      <template v-else>
        <li>Its label matches the tracking number</li>
        <li>The tracking page says it was delivered</li>
      </template>
      <li>There's no clear damage</li>
    </ul>

    <template v-if="!rejecting">
      <p>If you accept, the buyer gets 3 days to report a problem. Then the supplier is paid.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="pair">
        <button type="button" class="second" :disabled="busy" @click="rejecting = true; error = ''">Reject</button>
        <button type="button" :disabled="busy" @click="decide('accept_proof')">{{ busy ? "Saving..." : "Accept" }}</button>
      </div>
    </template>

    <form v-else class="field" @submit.prevent="decide('reject_proof')">
      <label>
        What's wrong with it?
        <textarea v-model="reason" required maxlength="300" rows="3"></textarea>
        <small>The supplier will see this, so they know what to fix.</small>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="pair">
        <button type="button" class="second" :disabled="busy" @click="rejecting = false; error = ''">Go back</button>
        <button type="submit" :disabled="busy">{{ busy ? "Saving..." : "Reject photo" }}</button>
      </div>
    </form>
  </section>
</template>
