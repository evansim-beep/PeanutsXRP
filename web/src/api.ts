// The only file that talks to our server. Every page uses these functions.
import { ref } from "vue";

export interface User { id: string; name: string; email: string; isReviewer: boolean }
export interface Deal { id: string; product: string; quantity: number; amountXrp: string; deliveryDays: number; status: string; supplierAddress?: string | null; yourRole: "buyer" | "supplier" | "reviewer" | null }

/** Who is logged in. Pages update by themselves when this changes. */
export const user = ref<User | null>(null);

async function call(method: string, path: string, body?: unknown) {
  let res: Response;
  try {
    // The browser adds the login cookie by itself
    res = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return data;
  if (res.status === 401) user.value = null; // the login ran out
  throw new Error(data?.error ?? "Something went wrong. Please try again.");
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
