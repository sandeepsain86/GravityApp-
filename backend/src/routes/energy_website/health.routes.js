const express = require("express");
const router = express.Router();
const { pool } = require("../../config/energy_service/db");

// GET /api/website/health
router.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.json({ success: true, data: { app: "energy_website", status: "running", database: "connected" } });
  } catch (_error) {
    return res.status(503).json({
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "Try again.", requestId: req.requestId },
    });
  }
});

module.exports = router;
