const express = require("express");
const router = express.Router();
const {
  getAllCourses,
  getAvailableCourses,
  getManagedCourses,
  getCourseById,
  createCourse,
  reviewCourse,
  updateCourse,
  deleteCourse,
  uploadCourseThumbnail,
  enrollCourse,
  getEnrolledCoursesByUser,
  deleteEnrolledCourse,
} = require("../controllers/courses.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin, requireTeacher } = require("../middleware/rbac.middleware");

// Public Published Courses
router.get("/", getAllCourses);
router.get("/available", getAvailableCourses);

// Authenticated Management Queue (Placed strictly BEFORE dynamic /:id)
router.get("/manage", authenticate, requireTeacher, getManagedCourses);
router.get("/admin/all", authenticate, requireAdmin, getManagedCourses);
router.post("/upload-thumbnail", authenticate, requireTeacher, uploadCourseThumbnail);

// Enrollment routes (Placed BEFORE dynamic /:id)
router.post("/enroll", enrollCourse);
router.get("/enrolled/:userId", getEnrolledCoursesByUser);
router.delete("/enrolled/:id", deleteEnrolledCourse);

// Public Single Course Lookup (by ObjectId or slug)
router.get("/:id", getCourseById);

// Authenticated Course Mutations (Role-Based Workflow)
router.post("/", authenticate, requireTeacher, createCourse);
router.patch("/:id/review", authenticate, requireAdmin, reviewCourse);
router.put("/:id", authenticate, requireTeacher, updateCourse);
router.patch("/:id", authenticate, requireTeacher, updateCourse);
router.delete("/:id", authenticate, requireTeacher, deleteCourse);

module.exports = router;
