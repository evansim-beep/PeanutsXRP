# PeanutsXRP

PeanutsXRP is an escrow platform for small businesses paying overseas suppliers for the first time. Funds are locked on the XRP Ledger and released once delivery is confirmed.

It runs on the XRP Ledger Testnet, which simulates real transactions using test XRP with no monetary value.

![A deal from start to finish: the buyer locks the payment on the XRP Ledger, the supplier delivers, and the payment is released](docs/images/demo.gif)

## Screenshots
**The buyer locks the payment.** The browser reads the ledger directly and checks that it matches the deal.

![A deal with 25 test XRP locked, beside the matching record from the XRP Ledger](docs/images/payment-locked.png)

**The same escrow on the public XRP Ledger explorer.**

![The EscrowCreate transaction on the XRP Ledger Testnet explorer](docs/images/ledger-explorer.png)

**The buyer reviews the delivery and releases the payment.**

![The buyer's option to pay, beside the supplier's delivery proof](docs/images/delivery-review.png)

View a completed deal on the public ledger: [funds locked](https://testnet.xrpl.org/transactions/383772CCE9448E0E69F281C915AB5255D4268302C09EECA2599A9ABEF5A49F9F) · [funds released](https://testnet.xrpl.org/transactions/94B88BE7EEEDF20BD57E49747F196A768B9D1DB44E328283DE1C90269BF9A6B3)

<sub>Cards are arranged side by side for readability. Sample delivery photo: Polina Tankilevitch, [Pexels](https://www.pexels.com/photo/a-close-up-shot-of-a-package-4440891/).</sub>

## How It Works
1. The buyer creates a deal and sends the supplier a link.
2. The supplier accepts the terms and provides a wallet address.
3. The buyer locks the payment in escrow on the XRP Ledger.
4. The supplier submits proof of delivery: a photo, plus the courier and tracking number if there is one.
5. The proof is reviewed. Claude can check the photo, and a human reviewer handles the rest.
6. The buyer confirms delivery and the supplier is paid. If the buyer does not respond within 3 days of the proof being accepted, the payment is released automatically.

If no proof is accepted by the refund deadline, the funds are returned to the buyer automatically.

## Why the XRP Ledger?
The XRP Ledger is a public, decentralised blockchain maintained by a network of independent validators. Its built-in escrow feature locks funds under fixed conditions, including the recipient and refund deadline. It is the single source of truth for payments, so either party can verify them independently of PeanutsXRP.

## Tech Stack
| Layer | Technology |
|---|---|
| Frontend | Vue 3, Vite, TypeScript |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (PGlite for local development) |
| Payments | XRP Ledger Testnet |
| Photo review | Claude API |

## Key Engineering Decisions
- **Payments are sent once.** A deal is claimed with a single conditional SQL update, so a double click or two open tabs cannot trigger two payments.
- **Crashes are recoverable.** The transaction ID is saved before the transaction is sent. After a restart, the server checks the ledger to see what happened.
- **AI does not move money.** Claude only gives an opinion on the photo. If it is unavailable, a human reviewer takes over.
- **Permissions are enforced on the server.** Each action is limited to the buyer, supplier or reviewer it belongs to.

## Getting Started
```bash
npm install
npm start
```

Open `http://localhost:3000`. An internet connection is required to reach the XRP Ledger Testnet.

| Command | Purpose |
|---|---|
| `npm run dev` | Development mode at `http://localhost:5173`, with live page updates |
| `npm test` | Run the automated tests (works offline) |
| `npm run typecheck` | Check the TypeScript types |
| `npm run demo` | Run a sample deal on the Testnet from the terminal |
| `npm run reviewer -- user@example.com` | Give an account the reviewer role (stop the server first) |

To enable AI photo review, copy `.env.example` to `.env` and add a Claude API key. Without one, photos are sent to a human reviewer.

## API Reference
Requests are authenticated with a session cookie, which is set at login.

| Endpoint | Who | What it does |
|---|---|---|
| `POST /signup` | Anyone | Create an account |
| `POST /login` | Anyone | Log in |
| `POST /logout` | Anyone | Log out |
| `GET /me` | Anyone logged in | Who am I? |
| `POST /deals` | Anyone logged in | Create a deal and become its buyer |
| `GET /deals` | Anyone logged in | My deals. Reviewers also see deals waiting for a decision |
| `GET /deals/:id` | Anyone with the link | The basics. People in the deal see everything |
| `GET /deals/:id/photo` | Buyer, supplier, reviewer | See the delivery photo |
| `POST /deals/:id/accept` | Anyone logged in except the buyer | Agree to the terms and become its supplier |
| `POST /deals/:id/lock` | Buyer | Lock the money |
| `POST /deals/:id/proof` | Supplier | Send a photo, plus the courier and tracking number if there is one |
| `POST /deals/:id/confirm` | Buyer | It arrived, so pay the supplier |
| `POST /deals/:id/dispute` | Buyer | Report a problem |
| `POST /deals/:id/decision` | Reviewer | Judge a proof or a dispute |
| `POST /deals/:id/refund` | Buyer | Get the money back after the deadline |

## Project Structure
| File | What it does |
|---|---|
| `web/src/pages/` | The website's pages, in Vue |
| `web/src/api.ts` | How the website talks to the API |
| `src/app.ts` | The API endpoints |
| `src/auth.ts` | Sign up, log in, and who may do what |
| `src/deals.ts` | Create, accept, lock, reconcile |
| `src/proof.ts` | Delivery proof and reviewing it |
| `src/photoCheck.ts` | Asks Claude about the photo |
| `src/payout.ts` | Pay, dispute, refund, and the background jobs |
| `src/ledger.ts` | Everything that talks to the XRP Ledger |
| `src/db.ts` | The tables: users, sessions, deals |
| `src/demo.ts` | A walk-through on the real test ledger |

## Limitations
- PeanutsXRP holds the escrow release secret, so it controls when funds are released. The recipient and refund deadline are fixed on the ledger.
- The server holds a test wallet on the buyer's behalf. Approving payments from the buyer's own wallet is planned.
- Tracking numbers are not yet verified with the courier.
- Disputes are supported by the API but not yet by the website.
- Email verification and password reset are not yet available.

---
Originally conceived as a team project at SingHacks 2026.
