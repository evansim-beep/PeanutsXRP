<script setup lang="ts">
// The photo, the tracking number and what the check said. Only people in the deal and reviewers can load the photo.
import { ref } from "vue";
import { type Deal, photoAddress } from "../api.ts";
import { IN_PERSON, trackingLink } from "../words.ts";

defineProps<{ deal: Deal }>();
const failed = ref(false);
</script>

<template>
  <section class="card">
    <h2>Delivery proof</h2>
    <a v-if="!failed" :href="photoAddress(deal.id)" target="_blank" rel="noopener" aria-label="Open the delivery photo full size">
      <img :src="photoAddress(deal.id)" alt="Delivery photo sent by the supplier" class="photo" @error="failed = true" />
    </a>
    <p v-else class="quiet">The photo couldn't be loaded. Refresh the page to try again.</p>
    <dl>
      <div v-if="deal.courier"><dt>Delivered</dt><dd>{{ deal.courier === IN_PERSON ? "In person" : `By ${deal.courier === "Other" ? "another courier" : deal.courier}` }}</dd></div>
      <div v-if="deal.tracking"><dt>Tracking number</dt><dd>{{ deal.tracking }}</dd></div>
    </dl>
    <template v-if="deal.tracking">
      <a :href="trackingLink(deal.tracking)" target="_blank" rel="noopener noreferrer" class="button second">Track this parcel</a>
      <small>Opens 17TRACK, a separate site. The supplier typed this number, and we haven't checked it.</small>
    </template>
    <p v-if="deal.proofNote" class="note">{{ deal.proofNote }}</p>
  </section>
</template>
