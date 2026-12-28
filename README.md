# Peanuts Escrow

The safe way to pay a supplier you've never met. The buyer's money is locked on the XRP Ledger until delivery is proven. **Test money only.**

This is my own rebuild of a SingHacks 2026 team project, built with AI help.

## Try it
```bash
npm install
npm test        # checks the rules, no internet needed
npm run demo    # locks real test money on the XRP test ledger
```

To run the API: `npm start`, then use `http://localhost:3000`. For real photo checks, copy `.env.example` to `.env` and add a Claude API key. Without one, every photo goes to a person.

## The API
| | Endpoint | Who | What it does |
|---|---|---|---|
| 1 | `POST /deals` | Buyer | Create a deal |
| 2 | `GET /deals/:id` | Anyone with the link | See a deal |
| 3 | `POST /deals/:id/accept` | Supplier | Agree to the terms |
| 4 | `POST /deals/:id/lock` | Buyer | Lock the money |
| 5 | `POST /deals/:id/proof` | Supplier | Send tracking and a photo |
| 6 | `POST /deals/:id/confirm` | Buyer | It arrived, so pay the supplier |
| 7 | `POST /deals/:id/dispute` | Buyer | Report a problem |
| 8 | `POST /deals/:id/decision` | Reviewer | Judge a proof or a dispute |
| 9 | `POST /deals/:id/refund` | Buyer | Get the money back after the deadline |

## Where things are
| File | What it does |
|---|---|
| `src/app.ts` | The API endpoints |
| `src/deals.ts` | Create, accept, lock, reconcile |
| `src/proof.ts` | Delivery proof and reviewing it |
| `src/photoCheck.ts` | Asks Claude about the photo |
| `src/payout.ts` | Pay, dispute, refund, and the background jobs |
| `src/ledger.ts` | Everything that talks to the XRP Ledger |
| `src/db.ts` | The deals table |
| `src/demo.ts` | A walk-through on the real test ledger |

## Not built yet
- Login: anyone who can reach the API can do anything, so do not put it online yet
- Approving with your own wallet: for now the server holds a test wallet for the buyer
- Checking tracking numbers with the courier
- The website
