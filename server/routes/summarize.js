const express = require("express");
const { summarizeThread } = require("../openaiClient");
const { getOrCreateUser, resetPeriodIfNeeded, updateUsage, logSummary } = require("../db");

const router = express.Router();
const FREE_LIMIT = Number(process.env.FREE_LIMIT || 20);
const PRO_LIMIT = Number(process.env.PRO_LIMIT || 1000);
const TRUNCATION_LIMIT = 16000;
const TRUNCATION_HEADER =
  "NOTE: This email thread was very long. The following summary reflects the most recent portion of the conversation.";

router.post("/summarize-thread", async (req, res) => {
  try {
    const { deviceId, threadText } = req.body || {};
    if (!deviceId) {
      return res.status(400).json({ ok: false, message: "deviceId is required" });
    }
    if (!threadText || typeof threadText !== "string") {
      return res.status(400).json({ ok: false, message: "threadText is required" });
    }

    let user = getOrCreateUser(deviceId);
    user = resetPeriodIfNeeded(user);
    const limit = user.plan === "pro" ? PRO_LIMIT : FREE_LIMIT;
    if (user.usage_count >= limit) {
      return res.status(402).json({
        ok: false,
        code: "LIMIT_REACHED",
        message: "Free limit reached, upgrade to continue.",
        usage: { plan: user.plan, usage_count: user.usage_count, limit },
      });
    }

    const preparedText = prepareThreadText(threadText);
    const result = await summarizeThread(preparedText);
    updateUsage(user.id, 1);
    logSummary(user.id, { success: true, model: result.model });
    user = getOrCreateUser(deviceId);

    return res.json({
      ok: true,
      result: {
        summary: result.summary,
        actions: result.actions,
        deadlines: result.deadlines,
        decisions: result.decisions,
        open_questions: result.open_questions,
      },
      usage: { plan: user.plan, usage_count: user.usage_count, limit },
    });
  } catch (err) {
    console.error("summarize-thread error", err);
    return res.status(500).json({ ok: false, code: "SERVER_ERROR", message: "Failed to summarize thread." });
  }
});

module.exports = router;

function prepareThreadText(text) {
  if (!text) return "";
  if (text.length <= TRUNCATION_LIMIT) {
    return text;
  }
  const recent = text.slice(-TRUNCATION_LIMIT);
  return `${TRUNCATION_HEADER}\n\n${recent}`;
}
