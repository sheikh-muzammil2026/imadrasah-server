const express = require("express");
const router = express.Router();
const {
  getMonthlyReports,
  getMonthlyReportById,
  createMonthlyReport,
  deleteMonthlyReport,
} = require("../controllers/monthlyReports.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireTeacher, requireAdmin } = require("../middleware/rbac.middleware");

router.get("/", getMonthlyReports);
router.get("/:id", getMonthlyReportById);
router.post("/", authenticate, requireTeacher, createMonthlyReport);
router.delete("/:id", authenticate, requireAdmin, deleteMonthlyReport);

module.exports = router;
