<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { logOut, user } from "./api.ts";

const route = useRoute();
const onLanding = computed(() => route.path === "/" && !user.value); // it has its own header
</script>

<template>
  <RouterView v-if="onLanding" />
  <template v-else>
    <header>
      <RouterLink to="/" class="brand">PeanutsXRP</RouterLink>
      <div v-if="user" class="account">
        <span>{{ user.name }}</span>
        <button type="button" class="second" @click="logOut().catch(() => {})">Log out</button>
      </div>
    </header>
    <main><RouterView /></main>
  </template>
</template>
