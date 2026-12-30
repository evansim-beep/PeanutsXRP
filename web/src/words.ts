// The server's status and role names, in words people understand. Used by more than one page.
export const roleText = { buyer: "You're buying", supplier: "You're supplying", reviewer: "You're the reviewer" };

const statuses: Record<string, string> = {
  CREATED: "Waiting for a supplier",
  ACCEPTED: "Accepted, not paid yet",
  LOCKING: "Locking the money",
  LOCKED: "Money locked, waiting for delivery",
  CHECKING: "Checking the delivery photo",
  PROOF_REVIEW: "A person is checking the photo",
  PROOF_OK: "Delivered, waiting for the buyer",
  DISPUTED: "Problem reported",
  REFUND_APPROVED: "Refund approved",
  PAYING: "Paying the supplier",
  PAID: "Supplier paid",
  REFUNDING: "Refunding the buyer",
  REFUNDED: "Buyer refunded",
};
export const statusText = (status: string) => statuses[status] ?? status;
export const isDone = (status: string) => status === "PAID" || status === "REFUNDED";
export const price = (xrp: string) => `${Number(xrp)} test XRP`;
export const dayCount = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;
export const dateText = (date: string | Date) => new Date(date).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });

/** Anyone can check a transaction on the public test explorer. */
export const explorerLink = (txHash: string) => `https://testnet.xrpl.org/transactions/${txHash}`;
export const timeText = (date: Date) => date.toLocaleString("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** What this person should do now, or nothing if they are waiting for someone else. */
export function nextStep(deal: { status: string; yourRole: string | null }): string | undefined {
  const steps: Record<string, string> = {
    "buyer CREATED": "Invite your supplier",
    "buyer ACCEPTED": "Lock the payment",
    "supplier LOCKED": "Send delivery proof",
    "reviewer PROOF_REVIEW": "Review the photo",
    "buyer PROOF_OK": "Check your delivery",
  };
  return steps[`${deal.yourRole} ${deal.status}`];
}

/** The server has the same list, in src/proof.ts. */
export const COURIERS = ["SingPost", "Ninja Van", "J&T Express", "DHL", "FedEx", "Other"];
export const IN_PERSON = "IN_PERSON";

/** 17TRACK looks up parcels from thousands of couriers, so one link works for all of them. */
export const trackingLink = (tracking: string) => `https://t.17track.net/en#nums=${encodeURIComponent(tracking.replaceAll(" ", ""))}`;
