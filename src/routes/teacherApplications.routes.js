const express = require("express");
const router = express.Router();
const {
  uploadTeacherCv,
  uploadTeacherPhoto,
  uploadTeacherCertificate,
  sendTeacherApplicationOtp,
  submitApplication,
  getAllApplications,
  getApplicationById,
  approveApplication,
  rejectApplication,
  deleteApplication,
} = require("../controllers/teacherApplications.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/rbac.middleware");

// Public endpoints: Upload CV PDF, Photo, Certificate, Email OTP & Submit application
router.post("/upload-cv", uploadTeacherCv);
router.post("/upload-photo", uploadTeacherPhoto);
router.post("/upload-certificate", uploadTeacherCertificate);
router.post("/send-otp", sendTeacherApplicationOtp);
router.post("/", submitApplication);

// Admin endpoints: List, Details, Approve, Reject, Unified PATCH, Delete (Protected by RBAC)
router.get("/", authenticate, requireAdmin, getAllApplications);
router.get("/:id", authenticate, requireAdmin, getApplicationById);
router.patch("/:id", authenticate, requireAdmin, (req, res, next) => {
  const action = String(req.body?.action || req.body?.status || "").toLowerCase().trim();
  if (action === "approve" || action === "approved") return approveApplication(req, res, next);
  if (action === "reject" || action === "rejected") return rejectApplication(req, res, next);
  return res.status(400).json({ success: false, message: "Invalid action" });
});
router.patch("/:id/approve", authenticate, requireAdmin, approveApplication);
router.post("/:id/approve", authenticate, requireAdmin, approveApplication);
router.patch("/:id/reject", authenticate, requireAdmin, rejectApplication);
router.post("/:id/reject", authenticate, requireAdmin, rejectApplication);
router.delete("/:id", authenticate, requireAdmin, deleteApplication);

module.exports = router;
