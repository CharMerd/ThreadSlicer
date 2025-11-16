const express = require("express");
const { getOrCreateUser, resetPeriodIfNeeded } = require("../db");

const router = express.Router();
const FREE_LIMIT = Number(process.env.FREE_LIMIT || 20);
const PRO_LIMIT = Number(process.env.PRO_LIMIT || 1000);

router.get("/me", (req, res) => {
  try {
    const deviceId = req.query.deviceId;
    if (!deviceId) {
      return res.status(400).json({ ok: false, message: "deviceId is required" });
    }
    let user = getOrCreateUser(deviceId);
    user = resetPeriodIfNeeded(user);
    const limit = user.plan === "pro" ? PRO_LIMIT : FREE_LIMIT;
    res.json({
      ok: true,
      user: {
        plan: user.plan,
        usage_count: user.usage_count,
        limit,
        period_end: user.period_end,
      },
    });
  } catch (err) {
    console.error("/api/me error", err);
    res.status(500).json({ ok: false, message: "Failed to load user." });
  }
});

module.exports = router;
