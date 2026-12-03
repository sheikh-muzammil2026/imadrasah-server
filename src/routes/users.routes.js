const express = require("express");
const router = express.Router();
const {
  getDashboardStats,
  getAllUsers,
  updateUserRole,
  toggleUserStatus,
  deleteUser,
  fetchAuditLogs,
  uploadUserAvatar,
} = require("../controllers/users.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin, requireSuperAdmin } = require("../middleware/rbac.middleware");
const authRoutes = require("./auth.routes");

// Public avatar upload (for both Sign-Up registration and Profile updates)
router.post("/upload-avatar", uploadUserAvatar);

router.get("/stats", getDashboardStats);
router.get("/users", authenticate, requireAdmin, getAllUsers);
router.patch("/users/:id/role", authenticate, requireAdmin, updateUserRole);
router.patch("/users/:id/status", authenticate, requireAdmin, toggleUserStatus);
router.delete("/users/:id", authenticate, requireAdmin, deleteUser);
router.get("/audit-logs", authenticate, requireSuperAdmin, fetchAuditLogs);

// Forward /api/users/register and /api/users/login to auth router
router.use("/", authRoutes);

module.exports = router;
