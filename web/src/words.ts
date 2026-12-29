// The server's status and role names, in words people understand. Used by more than one page.
export const roleText = { buyer: "You're buying", supplier: "You're supplying", reviewer: "Needs your review" };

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
