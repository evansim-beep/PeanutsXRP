<script setup lang="ts">
// The first page a visitor sees. It plays a pretend deal by itself on two phones, and nothing here calls our server.
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import DemoPhone, { type Screen, type Transaction } from "../parts/DemoPhone.vue";
import { explorerLink } from "../words.ts";

// The deal, one turn at a time. Mei and Minh take turns, so only one phone changes at once.
interface Turn { step: string; screen: Screen }
const PRODUCT = "Canvas tote bags";
const TURNS: Turn[] = [
  {
    step: "Mei creates a deal",
    screen: {
      title: "Create a deal", sub: "You're the buyer. No money moves yet.",
      fields: [["What are you buying?", PRODUCT], ["Quantity", "200"], ["Total price (test XRP)", "25"], ["Deliver within (days)", "14"]],
      button: "Create deal", after: "Created",
    },
  },
  {
    step: "Minh accepts",
    screen: {
      title: PRODUCT, status: "Waiting for a supplier", heading: "Accept this deal",
      fields: [["Your XRP wallet address", "rsYxPVQ8Q9ETGX5CnK5w58e3E73DK1fkCE"]], button: "Accept deal", after: "Accepted",
    },
  },
  {
    step: "Mei locks the payment",
    screen: {
      title: PRODUCT, sub: "You're buying", status: "Accepted, not paid yet", heading: "Lock your payment",
      text: "It can only go to the supplier's wallet, or back to you.", button: "Lock 25 test XRP", after: "Locked",
    },
  },
  {
    step: "Minh delivers",
    screen: {
      title: PRODUCT, sub: "You're supplying", status: "Money locked, waiting for delivery", heading: "You can ship now",
      photo: true, button: "Send proof", after: "Proof sent",
    },
  },
  {
    step: "Mei confirms",
    screen: {
      title: PRODUCT, sub: "You're buying", status: "Delivered, waiting for the buyer", heading: "Did everything arrive?",
      photo: true, button: "Yes, pay 25 test XRP", after: "Confirmed",
    },
  },
  {
    step: "Minh is paid",
    screen: {
      title: PRODUCT, status: "Supplier paid", done: true, heading: "You've been paid",
      good: "25 test XRP went from the lock to your wallet.",
    },
  },
];

// The two transactions this app really sent for this deal, on 30 Dec 2026. Anyone can look them up.
const LOCKED: Transaction = { type: "EscrowCreate", text: "25 XRP locked in escrow", hash: "383772CCE9448E0E69F281C915AB5255D4268302C09EECA2599A9ABEF5A49F9F" };
const PAID: Transaction = { type: "EscrowFinish", text: "25 XRP released to Minh", hash: "94B88BE7EEEDF20BD57E49747F196A768B9D1DB44E328283DE1C90269BF9A6B3" };
const LOCK_TURN = 2;

const NOTHING_YET: Screen = { title: "My deals", heading: "No deals yet", text: "When a buyer sends you a link, open it to see the deal." };
const LAST = TURNS.length - 1;

const at = ref(0); // whose turn it is: 0, 2 and 4 are Mei's, and 1, 3 and 5 are Minh's
const press = ref<"no" | "down" | "done">("no"); // the button on the lit phone
const playing = ref(true);
const meisTurn = computed(() => at.value % 2 === 0);
// The phone that's waiting keeps showing its last turn
const meiScreen = computed(() => TURNS[meisTurn.value ? at.value : at.value - 1]!.screen);
const minhScreen = computed(() => (at.value === 0 ? NOTHING_YET : TURNS[meisTurn.value ? at.value - 1 : at.value]!.screen));

// The ledger pop-up appears twice: on Mei's phone when the escrow is created, and on Minh's when he's paid
const paidPopup = ref(false);
const meiPopup = computed(() => ((at.value === LOCK_TURN && press.value === "done") || at.value === LOCK_TURN + 1 ? LOCKED : undefined));
const minhPopup = computed(() => (paidPopup.value ? PAID : undefined));

const demo = ref<HTMLElement | null>(null);
const cursor = ref({ x: 0, y: 0, show: false });

/** Slide the cursor onto the lit phone's button. */
async function pointAtButton() {
  await nextTick();
  const button = demo.value?.querySelector(".lit .fake")?.getBoundingClientRect();
  const box = demo.value?.getBoundingClientRect();
  if (button && box) cursor.value = { x: button.left - box.left + button.width * 0.62, y: button.top - box.top + button.height * 0.55, show: true };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let round = 0; // goes up when we pause or leave, which tells an older loop to stop

async function play() {
  const mine = ++round;
  while (mine === round) {
    if (document.hidden) { await wait(500); continue; } // they're on another tab, so wait for them to come back
    press.value = "no";
    if (at.value === LAST) {
      cursor.value.show = false;
      await wait(900);
      if (mine !== round) return;
      paidPopup.value = true;
      await wait(3400);
      if (mine === round) paidPopup.value = false;
    } else {
      await wait(900); // time to read
      if (mine !== round) return;
      await pointAtButton();
      await wait(950); // the cursor is moving
      if (mine !== round) return;
      press.value = "down";
      await wait(220);
      if (mine !== round) return;
      press.value = "done";
      if (at.value === LOCK_TURN) cursor.value.show = false; // out of the way of the pop-up
      await wait(at.value === LOCK_TURN ? 2400 : 650);
    }
    if (mine === round) at.value = at.value === LAST ? 0 : at.value + 1;
  }
}

function toggle() {
  playing.value = !playing.value;
  if (playing.value) play();
  else round++;
}

onMounted(() => {
  if (demo.value) cursor.value = { x: demo.value.clientWidth / 2, y: demo.value.clientHeight * 0.8, show: false }; // start in the middle
  // Some people turn animations off on their device, so wait for them to press Play
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) playing.value = false;
  else play();
});
onUnmounted(() => round++);
</script>

<template>
  <div class="landing">
    <header class="bar wide">
      <span class="name">PeanutsXRP</span>
      <nav>
        <RouterLink to="/login" class="plain">Log in</RouterLink>
        <RouterLink to="/login?new" class="button">Create a deal</RouterLink>
      </nav>
    </header>

    <div class="hero">
      <main class="wide stage">
        <h1>Pay a supplier you've never met</h1>
        <p class="lead">Your payment is locked on the XRP Ledger before they ship. They're paid once it arrives, and you're refunded if it doesn't.</p>

        <!-- The phones are moving pictures, so screen readers skip them and read the steps instead -->
        <div ref="demo" class="demo">
          <DemoPhone class="mei" who="Mei" label="Mei, the buyer" :screen="meiScreen" :lit="meisTurn" :press="meisTurn ? press : 'done'" :popup="meiPopup" />

          <div class="middle">
            <ol class="steps" aria-label="How a deal works">
              <li v-for="(turn, i) in TURNS" :key="turn.step" :class="{ done: i < at || at === LAST, current: i === at && at !== LAST }">
                <span class="number" aria-hidden="true">{{ i < at || at === LAST ? "✓" : i + 1 }}</span>{{ turn.step }}
              </li>
            </ol>
            <button type="button" class="link pause" @click="toggle">{{ playing ? "Pause" : "Play" }}</button>
          </div>

          <DemoPhone class="minh" who="Minh" label="Minh, the supplier" :screen="minhScreen" :lit="!meisTurn" :press="meisTurn ? 'done' : press" :popup="minhPopup" />

          <svg class="cursor" :class="{ show: cursor.show, down: press === 'down' }" :style="{ left: `${cursor.x}px`, top: `${cursor.y}px` }" width="30" height="34" viewBox="0 0 30 34" aria-hidden="true">
            <path d="M3 2l22 17-10.500 1.500L21 31l-5 2-5.500-11L3 29z" fill="#111827" stroke="#fff" stroke-width="2.200" stroke-linejoin="round" />
          </svg>
        </div>
      </main>
    </div>

    <section class="wide unfair">
      <h2>And if one of them doesn't play fair?</h2>
      <div>
        <p><strong>Minh never delivers.</strong> Mei is refunded after the deadline.</p>
        <p><strong>Mei goes quiet after delivery.</strong> Minh is paid after 3 days.</p>
        <p><strong>They disagree.</strong> The money stays locked while a person decides.</p>
        <p><strong>You don't trust us.</strong> Every payment is on the public XRP Ledger, so you can check it yourself. The deal above is real: see it <a :href="explorerLink(LOCKED.hash)" target="_blank" rel="noopener">locked</a> and <a :href="explorerLink(PAID.hash)" target="_blank" rel="noopener">paid</a>.</p>
      </div>
    </section>

    <section class="start">
      <div class="wide">
        <h2>Now do it with your own supplier.</h2>
        <RouterLink to="/login?new" class="white">Create a deal</RouterLink>
      </div>
    </section>
  </div>
</template>

<!-- "scoped" keeps these styles on this page only -->
<style scoped>
.landing { background: #fff; font-size: 17px; }
.wide { max-width: 1184px; margin: 0 auto; padding: 0 clamp(20px, 4vw, 48px); }

.bar { flex-wrap: wrap; gap: 12px; padding-top: 16px; padding-bottom: 16px; }
.name { font-size: 22px; font-weight: 700; }
nav { display: flex; gap: 8px; }
nav a { min-height: 44px; }
.plain { display: inline-flex; align-items: center; padding: 0 18px; border-radius: 6px; color: var(--ink); text-decoration: none; font-weight: 500; }
.plain:hover { background: var(--page); }

.hero { background: #eaeef6; }
.stage { padding-top: 26px; padding-bottom: 52px; text-align: center; }
h1 { font-size: clamp(34px, 4.8vw, 56px); font-weight: 700; line-height: 1.05; letter-spacing: -0.025em; }
.lead { margin: 14px auto 0; font-size: 19px; color: var(--quiet); text-wrap: balance; }

.demo { position: relative; margin-top: 22px; display: grid; grid-template-columns: 290px minmax(240px, 280px) 290px; gap: 44px; justify-content: center; align-items: center; }
.unfair a { color: var(--blue); }

.steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; text-align: left; font-size: 16px; }
.steps li { display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 10px; color: var(--quiet); transition: background 0.3s, color 0.3s; }
.steps li.current { background: #fff; color: var(--ink); font-weight: 600; }
.steps li.done { color: var(--ink); }
.number { flex: none; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; background: #d3dae6; color: #3f4753; font-size: 14px; font-weight: 600; transition: background 0.3s, color 0.3s; }
.current .number { background: #14213d; color: #fff; }
.done .number { background: #1f7a4d; color: #fff; }
.pause { margin-top: 4px; color: var(--quiet); font-size: 15px; }

.cursor { position: absolute; opacity: 0; pointer-events: none; transform-origin: 3px 2px; filter: drop-shadow(0 2px 3px #0f172a55); transition: left 0.75s cubic-bezier(0.5, 0, 0.2, 1), top 0.75s cubic-bezier(0.5, 0, 0.2, 1), opacity 0.3s, transform 0.12s; }
.cursor.show { opacity: 1; }
.cursor.down { transform: scale(0.8); }

.unfair { padding-top: 80px; padding-bottom: 80px; display: grid; grid-template-columns: 1fr 1.5fr; gap: 36px 64px; }
.unfair h2 { font-size: clamp(30px, 3.6vw, 44px); font-weight: 700; line-height: 1.1; letter-spacing: -0.02em; }
.unfair div { display: flex; flex-direction: column; gap: 22px; font-size: 19px; }
.unfair strong { font-weight: 600; }

.start { background: #14213d; color: #fff; }
.start .wide { padding-top: 56px; padding-bottom: 56px; display: flex; flex-wrap: wrap; gap: 24px; justify-content: space-between; align-items: center; }
.start h2 { font-size: clamp(28px, 3.4vw, 34px); font-weight: 700; line-height: 1.15; }
.white { display: inline-flex; align-items: center; min-height: 54px; padding: 0 26px; border-radius: 6px; background: #fff; color: #1e3a8a; text-decoration: none; font-weight: 600; }
.white:hover { background: #e3eaff; }
.white:focus-visible { outline-color: #ffd166; }

/* Phones and small tablets: one phone at a time, always the one whose turn it is */
@media (max-width: 960px) {
  .stage { padding-top: 32px; }
  .demo { grid-template-columns: 290px; gap: 18px; }
  .demo > .side:not(.lit) { display: none; }
  .middle { display: contents; }
  .steps, .pause { order: 1; }
  .pause { margin-top: -10px; }
  .lead { font-size: 17px; }
  .unfair { grid-template-columns: 1fr; padding-top: 56px; padding-bottom: 56px; }
}
@media (prefers-reduced-motion: reduce) { .cursor, .steps li, .number { transition: none; } }
</style>
