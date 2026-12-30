<script setup lang="ts">
// A phone on the landing page, showing a picture of the real app. It borrows the app's own styles, so the two look the same.
export interface Screen {
  title: string;
  sub?: string;
  status?: string;
  done?: boolean; // makes the status grey, as it is on a finished deal
  fields?: [string, string][]; // boxes in a form
  heading?: string;
  text?: string;
  wallet?: string;
  photo?: boolean;
  good?: string;
  button?: string;
  after?: string; // what the button says once it's been pressed
}
export interface Transaction { type: string; text: string; hash: string }

defineProps<{ who: string; label: string; screen: Screen; lit: boolean; press: "no" | "down" | "done"; popup?: Transaction }>();

const ORDER = [["Quantity", "200"], ["Total price", "25 test XRP"], ["Deliver within", "14 days"]];
</script>

<template>
  <div class="side" :class="{ lit }" aria-hidden="true">
    <p class="who">{{ label }}</p>
    <div class="phone">
      <div class="app">
        <div class="top"><b>PeanutsXRP</b><span>{{ who }}</span></div>
        <Transition name="screen" mode="out-in" :duration="180">
          <div :key="screen.heading ?? screen.title" class="page">
            <div>
              <p class="title">{{ screen.title }}</p>
              <p v-if="screen.sub" class="quiet">{{ screen.sub }}</p>
            </div>

            <div v-if="screen.status" class="card">
              <span class="status" :class="{ done: screen.done }">{{ screen.status }}</span>
              <dl><div v-for="[name, value] in ORDER" :key="name"><dt>{{ name }}</dt><dd>{{ value }}</dd></div></dl>
            </div>

            <div class="card">
              <h2 v-if="screen.heading">{{ screen.heading }}</h2>
              <p v-if="screen.text">{{ screen.text }}</p>
              <div v-for="[name, value] in screen.fields" :key="name" class="field"><span class="field-name">{{ name }}</span><span class="box">{{ value }}</span></div>
              <svg v-if="screen.photo" viewBox="0 0 280 104" class="parcel">
                <rect width="280" height="104" fill="#dde2ea" /><rect y="80" width="280" height="24" fill="#c3cad6" />
                <rect x="94" y="18" width="92" height="72" fill="#c4935a" /><rect x="132" y="18" width="16" height="72" fill="#dcb27c" />
                <rect x="102" y="46" width="42" height="30" fill="#fff" /><path d="M108 54h30M108 61h22M108 68h26" stroke="#6b7280" stroke-width="2" />
              </svg>
              <p v-if="screen.good" class="good">{{ screen.good }}</p>
              <span v-if="screen.button" class="button fake" :class="press">{{ press === "done" ? `✓ ${screen.after}` : screen.button }}</span>
            </div>
          </div>
        </Transition>
      </div>

      <!-- Slides up when a transaction reaches the XRP Ledger -->
      <Transition name="popup" :duration="450">
        <div v-if="popup" class="popup">
          <div class="row"><span>XRP Ledger</span><span class="testnet">Testnet</span></div>
          <div class="row"><b>{{ popup.type }}</b><span class="success">✓ Success</span></div>
          <p>{{ popup.text }}</p>
          <p class="hash">{{ popup.hash.slice(0, 8) }}...{{ popup.hash.slice(-6) }}</p>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.side { opacity: 0.35; transition: opacity 0.4s; pointer-events: none; }
.side.lit { opacity: 1; }
.who { margin-bottom: 10px; text-align: center; font-weight: 600; }
.phone { position: relative; width: 290px; height: 510px; border: 9px solid #14213d; border-radius: 38px; overflow: hidden; background: var(--page); text-align: left; }
.app { width: 340px; height: 615px; padding: 14px 18px; font-size: 16px; transform: scale(0.8); transform-origin: 0 0; } /* the real app at 80% size */
.top { display: flex; justify-content: space-between; align-items: center; min-height: 44px; margin-bottom: 8px; }
.top b { font-size: 20px; font-weight: 600; }
.page { display: flex; flex-direction: column; gap: 12px; }
.title { font-size: 26px; font-weight: 600; line-height: 1.2; }
.card { padding: 16px 18px; gap: 12px; }
.card .status { align-self: flex-start; }
.box { min-height: 44px; display: flex; align-items: center; padding: 0 12px; border: 1px solid var(--edge); border-radius: 6px; overflow: hidden; white-space: nowrap; }
.field { gap: 4px; }
.parcel { width: 100%; border-radius: 6px; }
.card > .fake { align-self: stretch; transition: transform 0.15s, background 0.25s, color 0.25s, border-color 0.25s; }
.fake.down { transform: scale(0.95); background: #1e3a8a; }
.fake.done { color: #14532d; background: #e6f4ea; border-color: #e6f4ea; }
.popup { position: absolute; left: 8px; right: 8px; bottom: 8px; padding: 14px 18px 16px; color: #fff; background: #0b0f1a; border-radius: 22px; box-shadow: 0 -6px 30px #0f172a59; font-size: 14px; line-height: 1.45; }
.popup .row { display: flex; justify-content: space-between; align-items: center; }
.popup b { margin-top: 8px; font-size: 19px; font-weight: 600; }
.popup p { color: #cfd6e6; }
.testnet { padding: 1px 8px; border-radius: 5px; background: #ff7a3d; color: #1c0d04; font-size: 12px; font-weight: 600; }
.success { margin-top: 8px; color: #5ee6a8; font-weight: 500; }
.popup .hash { color: #7fe9b8; font: 13px/1.5 ui-monospace, Menlo, monospace; }
.popup-enter-active, .popup-leave-active { transition: transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1); }
.popup-enter-from, .popup-leave-to { transform: translateY(calc(100% + 20px)); }
.screen-enter-active, .screen-leave-active { transition: opacity 0.18s; }
.screen-enter-from, .screen-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .side, .fake, .screen-enter-active, .screen-leave-active, .popup-enter-active, .popup-leave-active { transition: none; } }
</style>
