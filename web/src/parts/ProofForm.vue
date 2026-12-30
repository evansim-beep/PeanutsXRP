<script setup lang="ts">
// Minh sends a photo to prove the delivery, and a tracking number if he used a courier.
import { computed, onUnmounted, ref } from "vue";
import { type Deal, sendProof } from "../api.ts";
import { preparePhoto } from "../photo.ts";
import { COURIERS, IN_PERSON } from "../words.ts";

const props = defineProps<{ deal: Deal }>();
const emit = defineEmits<{ sent: [] }>();

// After a rejection, start with what he entered last time
const inPerson = ref(props.deal.courier === IN_PERSON);
const courier = ref(inPerson.value ? "" : props.deal.courier ?? "");
const tracking = ref(props.deal.tracking ?? "");
const photo = ref<Blob | null>(null), preview = ref("");
const askPerson = ref(false);
const photoTip = computed(() => (inPerson.value ? "Show the goods where you delivered them." : "Show the parcel and its label clearly."));
const error = ref(""), busy = ref(false);

function clearPhoto() {
  if (preview.value) URL.revokeObjectURL(preview.value); // free the memory the preview was using
  preview.value = "";
  photo.value = null;
}
onUnmounted(clearPhoto);

async function choose(event: Event) {
  const box = event.target as HTMLInputElement;
  const file = box.files?.[0];
  box.value = ""; // so choosing the same photo again still counts
  if (!file) return;
  error.value = "";
  clearPhoto();
  try {
    photo.value = await preparePhoto(file);
    preview.value = URL.createObjectURL(photo.value);
  } catch (err) {
    error.value = (err as Error).message;
  }
}

async function submit() {
  if (!photo.value) { error.value = "Please add a photo of the delivery."; return; }
  busy.value = true;
  error.value = "";
  try {
    await sendProof(props.deal.id, inPerson.value ? IN_PERSON : courier.value, inPerson.value ? "" : tracking.value.trim(), photo.value, askPerson.value);
    emit("sent");
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="card" @submit.prevent="submit">
    <!-- A note on a LOCKED deal means the last try wasn't accepted -->
    <template v-if="deal.proofNote">
      <h2>Your last proof wasn't accepted</h2>
      <p class="note">{{ deal.proofNote }}</p>
      <p>You can send a new photo, or ask a person to check it.</p>
    </template>
    <template v-else>
      <h2>The money is locked. You can ship now</h2>
      <p>Once it's delivered, send your proof here.</p>
    </template>

    <fieldset>
      <legend>How was it delivered?</legend>
      <label class="tick"><input v-model="inPerson" type="radio" name="method" :value="false" />By courier</label>
      <label class="tick"><input v-model="inPerson" type="radio" name="method" :value="true" />In person</label>
    </fieldset>

    <template v-if="!inPerson">
      <label>
        Courier
        <select v-model="courier" required>
          <option value="" disabled>Choose a courier</option>
          <option v-for="name in COURIERS" :key="name">{{ name }}</option>
        </select>
      </label>
      <label>
        Tracking number
        <input v-model="tracking" required minlength="4" maxlength="60" autocomplete="off" autocapitalize="characters" spellcheck="false" />
        <small>The buyer can use this to look up the parcel.</small>
      </label>
    </template>

    <div class="field">
      <span class="field-name">Delivery photo</span>
      <img v-if="preview" :src="preview" alt="The delivery photo you chose" class="photo" />
      <label class="button second pick">
        {{ preview ? "Choose a different photo" : "Add a photo" }}
        <input type="file" accept="image/*" class="hidden-input" @change="choose" />
      </label>
      <small>{{ photoTip }} The buyer will see this photo.</small>
    </div>

    <p v-if="inPerson" class="note">There's no tracking number, so a person will check your photo.</p>
    <label v-else class="tick"><input v-model="askPerson" type="checkbox" />Ask a person to check it, not AI</label>

    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button type="submit" :disabled="busy">{{ busy ? "Sending..." : "Send proof" }}</button>
  </form>
</template>
