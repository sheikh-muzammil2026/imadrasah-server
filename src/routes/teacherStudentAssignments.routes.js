const express = require("express");
const router = express.Router();
const {
  listAssignments,
  createAssignment,
  updateAssignment,
  deleteAssignment,
} = require("../controllers/teacherStudentAssignments.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/rbac.middleware");

router.get("/", authenticate, listAssignments);
router.post("/", authenticate, requireAdmin, createAssignment);
router.patch("/:id", authenticate, requireAdmin, updateAssignment);
router.delete("/:id", authenticate, requireAdmin, deleteAssignment);

module.exports = router;
