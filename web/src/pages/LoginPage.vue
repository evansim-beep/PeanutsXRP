<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { logIn, signUp } from "../api.ts";

const isNew = ref("new" in useRoute().query); // false = log in, true = sign up. The landing page links to /login?new
const name = ref(""), email = ref(""), password = ref("");
const error = ref(""), busy = ref(false);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    if (isNew.value) await signUp(name.value, email.value, password.value);
    else await logIn(email.value, password.value);
    // main.ts sees that someone is logged in now, and opens My deals
  } catch (err) {
    error.value = (err as Error).message;
  } finally {
    busy.value = false;
  }
}

function swap() {
  isNew.value = !isNew.value;
  error.value = "";
}
</script>

<template>
  <div class="narrow">
    <h1>The safe way to pay a supplier you've never met</h1>
    <p class="quiet">Your payment stays locked until delivery is proven.</p>

    <form class="card" @submit.prevent="submit">
      <h2>{{ isNew ? "Create an account" : "Log in" }}</h2>
      <label v-if="isNew">Name<input v-model="name" required maxlength="100" autocomplete="name" /></label>
      <label>Email<input v-model="email" type="email" required autocomplete="email" /></label>
      <label>
        Password
        <input v-model="password" type="password" required :minlength="isNew ? 8 : undefined" :autocomplete="isNew ? 'new-password' : 'current-password'" />
        <small v-if="isNew">At least 8 characters</small>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy">{{ busy ? "Please wait..." : isNew ? "Create account" : "Log in" }}</button>
      <button type="button" class="link" @click="swap">{{ isNew ? "I already have an account" : "I'm new here. Create an account" }}</button>
    </form>
  </div>
</template>
