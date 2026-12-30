// The API: every address the website can call. Each one hands the work to another file.
import express from "express";
import multer from "multer";
import type { Db } from "./db.ts";
import type { Ledger } from "./ledger.ts";
import type { PhotoChecker } from "./photoCheck.ts";
import { type User, cookieSettings, endSession, guards, logIn, loginLimiter, readToken, roleIn, signUp, startSession, whoIs } from "./auth.ts";
import { DealError, acceptDeal, basicDeal, createDeal, getDeal, listDeals, lockMoney, publicDeal } from "./deals.ts";
import { reviewProof, sendProof } from "./proof.ts";
import { confirmDelivery, decideDispute, refund, reportProblem } from "./payout.ts";

/** `website` is the folder with the built Vue files. Tests leave it out. */
export function makeApp(db: Db, ledger: Ledger, checkPhoto: PhotoChecker, website?: string) {
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  app.use(express.json());

  /** Send the deal back. 202 means "still working on it, check again soon". */
  const reply = (res: express.Response, deal: any) => {
    const busy = ["LOCKING", "CHECKING", "PAYING", "REFUNDING"].includes(deal.status);
    res.status(busy ? 202 : 200).json(publicDeal(deal));
  };

  const { mustBeLoggedIn, mustBe } = guards(db);
  const limiter = loginLimiter();
  const publicUser = (user: User) => ({ id: user.id, name: user.name, email: user.email, isReviewer: user.is_reviewer });
  const giveCookie = async (res: express.Response, user: User) => {
    res.cookie("session", await startSession(db, user.id), cookieSettings);
    return publicUser(user);
  };

  // ---------- Accounts ----------

  app.post("/signup", async (req, res) => { res.status(201).json(await giveCookie(res, await signUp(db, req.body))); });

  app.post("/login", async (req, res) => {
    limiter.start(req);
    const user = await logIn(db, req.body);
    limiter.success(req);
    res.json(await giveCookie(res, user));
  });

  app.post("/logout", async (req, res) => {
    const token = readToken(req);
    if (token) await endSession(db, token);
    const { maxAge: _, ...settings } = cookieSettings;
    res.clearCookie("session", settings).status(204).end();
  });

  // The website asks this when it opens, because its own code cannot read the cookie
  app.get("/me", mustBeLoggedIn, (_req, res) => { res.json(publicUser(res.locals.user)); });

  // ---------- Deals ----------
  // mustBe(...) is the guard: 401 if you are not logged in, 403 if this is not yours to do

  // Whoever creates a deal is its buyer
  app.post("/deals", mustBeLoggedIn, async (req, res) => { res.status(201).json(publicDeal(await createDeal(db, req.body, res.locals.user.id))); });

  // My deals, plus the ones waiting for me if I am a reviewer
  app.get("/deals", mustBeLoggedIn, async (_req, res) => {
    const { user } = res.locals;
    const deals = await listDeals(db, user.id, user.is_reviewer);
    res.json(deals.map((deal) => ({ ...publicDeal(deal), yourRole: roleIn(deal, user) })));
  });

  // Anyone with the link sees the basics. The people in the deal see everything.
  app.get("/deals/:id", async (req, res) => {
    const deal = await getDeal(db, req.params.id);
    const yourRole = roleIn(deal, await whoIs(db, req));
    res.json({ ...(yourRole ? publicDeal(deal) : basicDeal(deal)), yourRole });
  });

  // The delivery photo, which may show a home address
  app.get("/deals/:id/photo", mustBe("buyer", "supplier", "reviewer"), async (req, res) => {
    const deal = await getDeal(db, String(req.params.id));
    if (!deal.photo) throw new DealError(404, "there is no photo yet");
    res.set({ "Content-Type": deal.photo_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(Buffer.from(deal.photo));
  });

  // Whoever accepts first becomes the supplier. acceptDeal stops the buyer from accepting.
  app.post("/deals/:id/accept", mustBeLoggedIn, async (req, res) => {
    reply(res, await acceptDeal(db, String(req.params.id), req.body?.supplierAddress, res.locals.user.id));
  });

  app.post("/deals/:id/lock", mustBe("buyer"), async (req, res) => { reply(res, await lockMoney(db, ledger, String(req.params.id))); });

  // The guard runs before the upload, so strangers cannot send us files
  app.post("/deals/:id/proof", mustBe("supplier"), upload.single("photo"), async (req, res) => {
    const { courier, tracking, askPerson } = req.body ?? {};
    reply(res, await sendProof(db, checkPhoto, String(req.params.id), { courier, tracking, photo: req.file?.buffer, askPerson: askPerson === "true" }));
  });

  app.post("/deals/:id/confirm", mustBe("buyer"), async (req, res) => { reply(res, await confirmDelivery(db, ledger, String(req.params.id))); });

  app.post("/deals/:id/dispute", mustBe("buyer"), async (req, res) => { reply(res, await reportProblem(db, String(req.params.id), req.body?.reason)); });

  app.post("/deals/:id/decision", mustBe("reviewer"), async (req, res) => {
    const outcome = req.body?.outcome, id = String(req.params.id);
    if (outcome === "accept_proof" || outcome === "reject_proof") return reply(res, await reviewProof(db, id, outcome, req.body.reason));
    if (outcome === "pay_supplier" || outcome === "refund_buyer") return reply(res, await decideDispute(db, ledger, id, outcome));
    throw new DealError(400, "outcome must be accept_proof, reject_proof, pay_supplier or refund_buyer");
  });

  app.post("/deals/:id/refund", mustBe("buyer"), async (req, res) => { reply(res, await refund(db, ledger, String(req.params.id))); });

  // ---------- The website ----------
  // Anything that is not an API address gets the Vue app, which then shows the right page
  if (website) {
    app.use(express.static(website));
    app.get("/{*page}", (_req, res) => { res.sendFile("index.html", { root: website }); });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof DealError) return void res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) return void res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "the photo must be under 5 MB" : "send one file, called photo" });
    if (err?.type === "entity.parse.failed") return void res.status(400).json({ error: "that is not valid JSON" });
    console.error(err);
    res.status(500).json({ error: "something went wrong on our side" });
  });
  return app;
}
