const express = require("express");
const router = express.Router();
const {
  getNotices,
  createNotice,
  updateNotice,
  deleteNotice,
} = require("../controllers/notices.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/rbac.middleware");

router.get("/", authenticate, getNotices);
router.post("/", authenticate, requireAdmin, createNotice);
router.patch("/:id", authenticate, requireAdmin, updateNotice);
router.delete("/:id", authenticate, requireAdmin, deleteNotice);

module.exports = router;
