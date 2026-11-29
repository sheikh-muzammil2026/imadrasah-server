const express = require("express");
const router = express.Router();
const {
  getGalleryItems,
  uploadGalleryImage,
  destroyCloudinaryMedia,
  createGalleryItem,
  deleteGalleryItem,
} = require("../controllers/gallery.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { requireAdmin } = require("../middleware/rbac.middleware");

// Public list endpoint
router.get("/", getGalleryItems);

// Admin & Super Admin protected endpoints
router.post("/upload", authenticate, requireAdmin, uploadGalleryImage);
router.post("/cloudinary-destroy", authenticate, requireAdmin, destroyCloudinaryMedia);
router.post("/", authenticate, requireAdmin, createGalleryItem);
router.delete("/:id", authenticate, requireAdmin, deleteGalleryItem);

module.exports = router;
