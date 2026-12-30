<script setup lang="ts">
// The "/" address: visitors see the landing page, and people who are logged in see their deals.
import { user } from "../api.ts";
import DealsPage from "./DealsPage.vue";
import LandingPage from "./LandingPage.vue";
</script>

<template>
  <DealsPage v-if="user" />
  <LandingPage v-else />
</template>
