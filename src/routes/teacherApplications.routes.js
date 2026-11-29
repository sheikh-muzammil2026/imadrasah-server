const express = require("express");
const router = express.Router();
const {
  uploadTeacherCv,
  uploadTeacherPhoto,
  uploadTeacherCertificate,
  submitApplication,
  getAllApplications,
  getApplicationById,
  approveApplication,
  rejectApplication,
  deleteApplication,
} = require("../controllers/teacherApplications.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/rbac.middleware");

// Public endpoints: Upload CV PDF, Photo, Certificate & Submit application
router.post("/upload-cv", uploadTeacherCv);
router.post("/upload-photo", uploadTeacherPhoto);
router.post("/upload-certificate", uploadTeacherCertificate);
router.post("/", submitApplication);

// Admin endpoints: List, Details, Approve, Reject, Delete (Protected by RBAC)
router.get("/", authenticate, requireAdmin, getAllApplications);
router.get("/:id", authenticate, requireAdmin, getApplicationById);
router.patch("/:id/approve", authenticate, requireAdmin, approveApplication);
router.post("/:id/approve", authenticate, requireAdmin, approveApplication);
router.patch("/:id/reject", authenticate, requireAdmin, rejectApplication);
router.post("/:id/reject", authenticate, requireAdmin, rejectApplication);
router.delete("/:id", authenticate, requireAdmin, deleteApplication);

module.exports = router;
