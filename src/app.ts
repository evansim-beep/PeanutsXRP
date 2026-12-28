// The API: every address the website can call. Each one hands the work to another file.
import express from "express";
import multer from "multer";
import type { Db } from "./db.ts";
import type { Ledger } from "./ledger.ts";
import type { PhotoChecker } from "./photoCheck.ts";
import { DealError, acceptDeal, createDeal, getDeal, lockMoney, publicDeal } from "./deals.ts";
import { reviewProof, sendProof } from "./proof.ts";
import { confirmDelivery, decideDispute, refund, reportProblem } from "./payout.ts";

export function makeApp(db: Db, ledger: Ledger, checkPhoto: PhotoChecker) {
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  app.use(express.json());

  /** Send the deal back. 202 means "still working on it, check again soon". */
  const reply = (res: express.Response, deal: any) => {
    const busy = ["LOCKING", "CHECKING", "PAYING", "REFUNDING"].includes(deal.status);
    res.status(busy ? 202 : 200).json(publicDeal(deal));
  };

  // 1. Mei creates a deal
  app.post("/deals", async (req, res) => { res.status(201).json(publicDeal(await createDeal(db, req.body))); });

  // 2. Anyone with the link looks at the deal
  app.get("/deals/:id", async (req, res) => { res.json(publicDeal(await getDeal(db, req.params.id))); });

  // 3. The supplier accepts
  app.post("/deals/:id/accept", async (req, res) => { reply(res, await acceptDeal(db, req.params.id, req.body?.supplierAddress)); });

  // 4. Mei locks the money
  app.post("/deals/:id/lock", async (req, res) => { reply(res, await lockMoney(db, ledger, req.params.id)); });

  // 5. The supplier sends a tracking number and a photo
  app.post("/deals/:id/proof", upload.single("photo"), async (req, res) => {
    const { tracking, askPerson } = req.body ?? {};
    reply(res, await sendProof(db, checkPhoto, String(req.params.id), { tracking, photo: req.file?.buffer, askPerson: askPerson === "true" }));
  });

  // 6. Mei confirms it arrived, so the supplier is paid
  app.post("/deals/:id/confirm", async (req, res) => { reply(res, await confirmDelivery(db, ledger, req.params.id)); });

  // 7. Mei reports a problem
  app.post("/deals/:id/dispute", async (req, res) => { reply(res, await reportProblem(db, req.params.id, req.body?.reason)); });

  // 8. A reviewer decides
  app.post("/deals/:id/decision", async (req, res) => {
    const outcome = req.body?.outcome;
    if (outcome === "accept_proof" || outcome === "reject_proof") return reply(res, await reviewProof(db, req.params.id, outcome));
    if (outcome === "pay_supplier" || outcome === "refund_buyer") return reply(res, await decideDispute(db, ledger, req.params.id, outcome));
    throw new DealError(400, "outcome must be accept_proof, reject_proof, pay_supplier or refund_buyer");
  });

  // 9. Refund Mei once the deadline has passed
  app.post("/deals/:id/refund", async (req, res) => { reply(res, await refund(db, ledger, req.params.id)); });

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof DealError) return void res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) return void res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "the photo must be under 5 MB" : "send one file, called photo" });
    if (err?.type === "entity.parse.failed") return void res.status(400).json({ error: "that is not valid JSON" });
    console.error(err);
    res.status(500).json({ error: "something went wrong on our side" });
  });
  return app;
}
