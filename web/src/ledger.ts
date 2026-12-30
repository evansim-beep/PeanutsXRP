// Reads one transaction straight from the public XRP test ledger. It does not go through our server.
const TESTNET = "wss://s.altnet.rippletest.net:51233";
const RIPPLE_EPOCH = 946_684_800; // the ledger counts seconds from the year 2000, computers count from 1970

export interface LedgerRecord { amountXrp: number; paidTo: string; refundableAfter: Date; lockedAt: Date | null }

export function readEscrow(txHash: string): Promise<LedgerRecord> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(TESTNET);
    const finish = (done: () => void) => { clearTimeout(timer); socket.close(); done(); };
    const fail = () => finish(() => reject(new Error("Couldn't read the ledger just now.")));
    const timer = setTimeout(fail, 10_000);

    socket.onerror = fail;
    socket.onopen = () => socket.send(JSON.stringify({ command: "tx", transaction: txHash, api_version: 2 }));
    socket.onmessage = (event) => {
      try {
        const { result } = JSON.parse(event.data);
        const tx = result.tx_json;
        // Only trust a final record of an escrow that really worked
        if (!result.validated || result.meta.TransactionResult !== "tesSUCCESS" || tx.TransactionType !== "EscrowCreate") return fail();
        finish(() => resolve({
          amountXrp: Number(tx.Amount) / 1_000_000, // the ledger counts in drops: 1 XRP = 1,000,000 drops
          paidTo: tx.Destination,
          refundableAfter: new Date((tx.CancelAfter + RIPPLE_EPOCH) * 1000),
          lockedAt: result.close_time_iso ? new Date(result.close_time_iso) : null,
        }));
      } catch { fail(); }
    };
  });
}
