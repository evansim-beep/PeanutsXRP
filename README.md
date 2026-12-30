# Peanuts Escrow

The safe way to pay a supplier you've never met. The buyer's money is locked on the XRP Ledger until delivery is proven. **Test money only.**

This is my own rebuild of a SingHacks 2026 team project, built with AI help.

## Try it
```bash
npm install
npm test        # checks the rules, no internet needed
npm run demo    # locks real test money on the XRP test ledger
```

To run the website: `npm start`, then open `http://localhost:3000`. So far you can sign up, create a deal, and invite a supplier who accepts it, lock the money on the XRP test ledger, and send proof of delivery, which a reviewer can check, and then pay the supplier.

While changing the website, use `npm run dev` and open `http://localhost:5173`. Pages update as soon as you save. For real photo checks, copy `.env.example` to `.env` and add a Claude API key. Without one, every photo goes to a person.

## The API
Sign up or log in first. The browser then sends a login cookie with every request.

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

To make someone a reviewer, stop the server and run `npm run reviewer -- their@email.com`.

## Where things are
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

## Not built yet
- Password reset, and checking that an email is real
- Approving with your own wallet: for now the server holds a test wallet for the buyer
- Checking tracking numbers with the courier
- The rest of the website: reporting a problem and settling disputes
