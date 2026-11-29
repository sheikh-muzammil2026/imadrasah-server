const { ObjectId } = require("mongodb");
const { getGalleryCollection } = require("../config/db");
const {
  getCloudinaryConfig,
  uploadToCloudinary,
  destroyFromCloudinary,
} = require("../utils/cloudinary");
const { normalizeVideoUrl } = require("../utils/media");
const { recordAuditLog } = require("../services/auditLog.service");

const MAX_IMAGE_DATA_URI_LENGTH = 11 * 1024 * 1024; // ~8MB binary base64

// 1. GET /api/gallery (Public)
async function getGalleryItems(req, res) {
  try {
    const collection = getGalleryCollection();
    const { type, category } = req.query;

    const query = {};
    if (type && ["image", "video"].includes(type)) {
      query.type = type;
    }
    if (category && category !== "all") {
      query.category = category;
    }

    const items = await collection.find(query).sort({ createdAt: -1 }).toArray();
    return res.json({
      success: true,
      count: items.length,
      items,
    });
  } catch (error) {
    console.error("Error fetching gallery items:", error);
    return res.status(500).json({
      success: false,
      message: "গ্যালারি তথ্য লোড করতে সমস্যা হয়েছে।",
    });
  }
}

// 2. POST /api/gallery/upload (Admin/Super Admin) — Server-side Cloudinary image upload
async function uploadGalleryImage(req, res) {
  try {
    const { fileData, folder } = req.body || {};

    if (!fileData || typeof fileData !== "string") {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে একটি বৈধ ছবি নির্বাচন করুন।",
      });
    }

    if (!fileData.startsWith("data:image/")) {
      return res.status(400).json({
        success: false,
        message: "শুধুমাত্র ছবির ফাইল (JPG, PNG, WEBP, GIF) আপলোড করা যাবে।",
      });
    }

    if (fileData.length > MAX_IMAGE_DATA_URI_LENGTH) {
      return res.status(400).json({
        success: false,
        message: "ছবির আকার সর্বোচ্চ ৮ মেগাবাইটের মধ্যে হতে হবে।",
      });
    }

    if (!getCloudinaryConfig().isConfigured) {
      return res.status(503).json({
        success: false,
        message: "Cloudinary কনফিগারেশন পাওয়া যায়নি। সার্ভারের .env ফাইল পরীক্ষা করুন।",
      });
    }

    const uploaded = await uploadToCloudinary({
      file: fileData,
      folder: folder || "imadrasah/gallery",
      resourceType: "image",
    });

    return res.status(200).json({
      success: true,
      url: uploaded.url,
      publicId: uploaded.publicId,
      width: uploaded.width,
      height: uploaded.height,
    });
  } catch (error) {
    console.error("Cloudinary gallery upload error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "ছবি আপলোড করতে ব্যর্থ হয়েছে।",
    });
  }
}

// 3. POST /api/gallery/cloudinary-destroy (Admin/Super Admin) — Utility endpoint for cleanup
async function destroyCloudinaryMedia(req, res) {
  try {
    const { publicId, resourceType } = req.body || {};
    if (!publicId || typeof publicId !== "string") {
      return res.status(400).json({ success: false, message: "publicId is required" });
    }

    const result = await destroyFromCloudinary(
      publicId.trim(),
      resourceType === "raw" ? "raw" : "image"
    );

    return res.json({ success: true, result });
  } catch (error) {
    console.error("Cloudinary destroy error:", error);
    return res.status(500).json({
      success: false,
      message: "Cloudinary ফাইল মুছতে সমস্যা হয়েছে।",
    });
  }
}

// 4. POST /api/gallery (Admin/Super Admin) — Add image or video item
async function createGalleryItem(req, res) {
  try {
    const {
      type,
      title,
      category,
      description,
      url,
      publicId,
      videoUrl,
      fileData,
    } = req.body || {};

    if (!type || !["image", "video"].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "মিডিয়ার ধরন অবশ্যই 'image' অথবা 'video' হতে হবে।",
      });
    }

    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanCategory =
      typeof category === "string" && category.trim()
        ? category.trim()
        : "সাধারণ";
    const cleanDescription =
      typeof description === "string" ? description.trim() : "";

    let galleryDoc;

    if (type === "image") {
      let finalUrl = typeof url === "string" ? url.trim() : "";
      let finalPublicId = typeof publicId === "string" ? publicId.trim() : "";

      // Allow single-step base64 image upload directly inside POST /api/gallery
      if (!finalUrl && typeof fileData === "string" && fileData.startsWith("data:image/")) {
        if (fileData.length > MAX_IMAGE_DATA_URI_LENGTH) {
          return res.status(400).json({
            success: false,
            message: "ছবির আকার সর্বোচ্চ ৮ মেগাবাইটের মধ্যে হতে হবে।",
          });
        }
        const uploaded = await uploadToCloudinary({
          file: fileData,
          folder: "imadrasah/gallery",
          resourceType: "image",
        });
        finalUrl = uploaded.url;
        finalPublicId = uploaded.publicId;
      }

      if (!finalUrl) {
        return res.status(400).json({
          success: false,
          message: "অনুগ্রহ করে ছবি আপলোড করুন অথবা বৈধ ছবির লিংক দিন।",
        });
      }

      galleryDoc = {
        type: "image",
        title: cleanTitle || "প্রতিষ্ঠানের ছবি",
        category: cleanCategory,
        description: cleanDescription,
        url: finalUrl,
        publicId: finalPublicId || null,
        createdBy: req.user?.email || "admin",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    } else {
      const normalized = normalizeVideoUrl(videoUrl || url);
      if (!normalized.valid) {
        return res.status(400).json({
          success: false,
          message: normalized.message,
        });
      }

      galleryDoc = {
        type: "video",
        title: cleanTitle || (normalized.provider === "youtube" ? "YouTube ভিডিও" : "Facebook ভিডিও"),
        category: cleanCategory,
        description: cleanDescription,
        provider: normalized.provider,
        url: normalized.sourceUrl,
        embedUrl: normalized.embedUrl,
        thumbnailUrl: normalized.thumbnailUrl || "",
        publicId: null,
        createdBy: req.user?.email || "admin",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    const collection = getGalleryCollection();
    const result = await collection.insertOne(galleryDoc);
    const createdItem = { ...galleryDoc, _id: result.insertedId };

    await recordAuditLog({
      actor: req.user,
      action: "GALLERY_ITEM_ADDED",
      target: {
        type: "gallery",
        id: result.insertedId.toString(),
        name: createdItem.title,
      },
      details: {
        mediaType: createdItem.type,
        category: createdItem.category,
      },
      ip: req.ip,
    });

    return res.status(201).json({
      success: true,
      message:
        type === "image"
          ? "ছবি সফলভাবে গ্যালারিতে যুক্ত হয়েছে!"
          : "ভিডিও সফলভাবে গ্যালারিতে যুক্ত হয়েছে!",
      item: createdItem,
    });
  } catch (error) {
    console.error("Error creating gallery item:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "গ্যালারি আইটেম সংরক্ষণ করতে সমস্যা হয়েছে।",
    });
  }
}

// 5. DELETE /api/gallery/:id (Admin/Super Admin) — Delete item + Cloudinary cleanup
async function deleteGalleryItem(req, res) {
  try {
    const { id } = req.params;
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };

    const collection = getGalleryCollection();
    const existing = await collection.findOne(query);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "গ্যালারি আইটেমটি খুঁজে পাওয়া যায়নি।",
      });
    }

    if (existing.type === "image" && existing.publicId) {
      try {
        await destroyFromCloudinary(existing.publicId, "image");
      } catch (cloudErr) {
        console.warn("Cloudinary cleanup warning:", cloudErr?.message || cloudErr);
      }
    }

    await collection.deleteOne(query);

    await recordAuditLog({
      actor: req.user,
      action: "GALLERY_ITEM_DELETED",
      target: {
        type: "gallery",
        id: String(existing._id),
        name: existing.title || "Gallery Item",
      },
      details: {
        mediaType: existing.type,
        publicId: existing.publicId || null,
      },
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: "গ্যালারি আইটেম সফলভাবে মুছে ফেলা হয়েছে।",
    });
  } catch (error) {
    console.error("Error deleting gallery item:", error);
    return res.status(500).json({
      success: false,
      message: "গ্যালারি আইটেম মুছতে সমস্যা হয়েছে।",
    });
  }
}

module.exports = {
  getGalleryItems,
  uploadGalleryImage,
  destroyCloudinaryMedia,
  createGalleryItem,
  deleteGalleryItem,
};
