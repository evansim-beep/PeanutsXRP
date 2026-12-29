<script setup lang="ts">
import { logOut, user } from "./api.ts";
</script>

<template>
  <header>
    <RouterLink to="/" class="brand">Peanuts</RouterLink>
    <div v-if="user" class="account">
      <span>{{ user.name }}</span>
      <button type="button" class="second" @click="logOut().catch(() => {})">Log out</button>
    </div>
  </header>
  <main><RouterView /></main>
  <footer>Test money only. No real money is used on this site.</footer>
</template>
