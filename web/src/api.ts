// The only file that talks to our server. Every page uses these functions.
import { ref } from "vue";

export interface User { id: string; name: string; email: string; isReviewer: boolean }
export interface Deal { id: string; product: string; quantity: number; amountXrp: string; deliveryDays: number; status: string; supplierAddress?: string | null; txHash?: string | null; refundableAfter?: string | null; courier?: string | null; tracking?: string | null; proofNote?: string | null; proofOkAt?: string | null; payoutTxHash?: string | null; yourRole: "buyer" | "supplier" | "reviewer" | null }

/** Who is logged in. Pages update by themselves when this changes. */
export const user = ref<User | null>(null);

async function call(method: string, path: string, body?: unknown) {
  let res: Response;
  try {
    // The browser adds the login cookie by itself. A form with a photo is sent as it is, and everything else as JSON.
    const isForm = body instanceof FormData;
    res = await fetch(path, { method, headers: isForm ? {} : { "Content-Type": "application/json" }, body: isForm ? body : body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return data;
  if (res.status === 401) user.value = null; // the login ran out
  const message: string = data?.error ?? "Something went wrong. Please try again";
  throw new Error(message.charAt(0).toUpperCase() + message.slice(1) + "."); // the server's messages have no capital or full stop
}

export async function signUp(name: string, email: string, password: string) { user.value = await call("POST", "/signup", { name, email, password }); }
export async function logIn(email: string, password: string) { user.value = await call("POST", "/login", { email, password }); }
export async function logOut() { await call("POST", "/logout"); user.value = null; }

/** Ask the server who we are. Used once, when the page first opens. */
export async function loadUser() { user.value = await call("GET", "/me").catch(() => null); }

export const listDeals = (): Promise<Deal[]> => call("GET", "/deals");
export const getDeal = (id: string): Promise<Deal> => call("GET", `/deals/${encodeURIComponent(id)}`);
export const createDeal = (deal: { product: string; quantity: number; amountXrp: string; deliveryDays: number }): Promise<Deal> => call("POST", "/deals", deal);
export const acceptDeal = (id: string, supplierAddress: string): Promise<Deal> => call("POST", `/deals/${encodeURIComponent(id)}/accept`, { supplierAddress });
export const lockMoney = (id: string): Promise<Deal> => call("POST", `/deals/${encodeURIComponent(id)}/lock`);

export function sendProof(id: string, courier: string, tracking: string, photo: Blob, askPerson: boolean): Promise<Deal> {
  const form = new FormData();
  form.set("courier", courier);
  form.set("tracking", tracking);
  form.set("askPerson", String(askPerson));
  form.set("photo", photo, "delivery.jpg");
  return call("POST", `/deals/${encodeURIComponent(id)}/proof`, form);
}
export const photoAddress = (id: string) => `/deals/${encodeURIComponent(id)}/photo`;
export const decidePhoto = (id: string, outcome: "accept_proof" | "reject_proof", reason: string): Promise<Deal> => call("POST", `/deals/${encodeURIComponent(id)}/decision`, { outcome, reason });
export const confirmDelivery = (id: string): Promise<Deal> => call("POST", `/deals/${encodeURIComponent(id)}/confirm`);
