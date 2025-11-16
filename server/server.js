const path = require("path");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, ".env") });

defineGlobals();

const { initDb } = require("./db");
const summarizeRouter = require("./routes/summarize");
const userRouter = require("./routes/user");
const { billingRouter, handleStripeWebhook } = require("./routes/billing");

initDb();

const app = express();
app.use(cors());

app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), handleStripeWebhook);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.use("/api", userRouter);
app.use("/api", summarizeRouter);
app.use("/api/billing", billingRouter);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`ThreadSlicer server listening on ${PORT}`));

function defineGlobals() {
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection", reason);
  });
}
