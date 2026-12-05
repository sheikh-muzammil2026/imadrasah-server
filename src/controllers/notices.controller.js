const { ObjectId } = require("mongodb");
const { getNoticesCollection } = require("../config/db");
const { recordAuditLog } = require("../services/auditLog.service");

const VALID_AUDIENCES = ["all", "teachers", "students"];
const VALID_PRIORITIES = ["normal", "urgent"];

function normalizeNotice(doc) {
  if (!doc) return null;
  const id = String(doc._id || doc.id || "");
  return {
    _id: id,
    id,
    title: String(doc.title || "").trim(),
    description: String(doc.description || "").trim(),
    targetAudience: VALID_AUDIENCES.includes(doc.targetAudience) ? doc.targetAudience : "all",
    priority: VALID_PRIORITIES.includes(doc.priority) ? doc.priority : "normal",
    attachmentUrl: String(doc.attachmentUrl || "").trim(),
    publishedBy: doc.publishedBy || "প্রশাসন",
    publishedByEmail: doc.publishedByEmail || "",
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

// GET /api/notices — Role-filtered notices (Authenticated)
async function getNotices(req, res) {
  try {
    const col = getNoticesCollection();
    const role = String(req.user?.role || "").toLowerCase();
    const isAdmin = role === "admin" || role === "super_admin";

    const query = {};
    if (isAdmin) {
      const audienceFilter = String(req.query?.audience || "").toLowerCase().trim();
      if (audienceFilter && audienceFilter !== "all_filter" && VALID_AUDIENCES.includes(audienceFilter)) {
        query.targetAudience = audienceFilter;
      }
    } else if (role === "teacher") {
      query.targetAudience = { $in: ["all", "teachers"] };
    } else {
      query.targetAudience = { $in: ["all", "students"] };
    }

    const priorityFilter = String(req.query?.priority || "").toLowerCase().trim();
    if (priorityFilter && VALID_PRIORITIES.includes(priorityFilter)) {
      query.priority = priorityFilter;
    }

    const search = String(req.query?.search || "").trim();
    if (search) {
      const rx = { $regex: search, $options: "i" };
      query.$or = [{ title: rx }, { description: rx }];
    }

    const docs = await col.find(query).sort({ createdAt: -1 }).toArray();
    const notices = docs.map(normalizeNotice);

    return res.json({
      success: true,
      count: notices.length,
      notices,
    });
  } catch (error) {
    console.error("GET /api/notices error:", error);
    return res.status(500).json({
      success: false,
      count: 0,
      notices: [],
      message: "নোটিশ তালিকা লোড করতে সমস্যা হয়েছে।",
    });
  }
}

// POST /api/notices — Create notice (Admin / Super Admin)
async function createNotice(req, res) {
  try {
    const col = getNoticesCollection();
    const body = req.body || {};

    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const targetAudience = VALID_AUDIENCES.includes(body.targetAudience)
      ? body.targetAudience
      : "all";
    const priority = VALID_PRIORITIES.includes(body.priority) ? body.priority : "normal";
    const attachmentUrl = String(body.attachmentUrl || "").trim();

    if (!title) {
      return res.status(400).json({ success: false, message: "নোটিশের শিরোনাম আবশ্যক।" });
    }
    if (!description) {
      return res.status(400).json({ success: false, message: "নোটিশের বিস্তারিত বিবরণ আবশ্যক।" });
    }

    const now = new Date();
    const noticeDoc = {
      title,
      description,
      targetAudience,
      priority,
      attachmentUrl,
      publishedBy: req.user?.name || req.user?.email || "প্রশাসন",
      publishedByEmail: req.user?.email || "",
      createdAt: now,
      updatedAt: now,
    };

    const result = await col.insertOne(noticeDoc);
    const created = normalizeNotice({ ...noticeDoc, _id: result.insertedId });

    await recordAuditLog({
      actor: req.user,
      action: "NOTICE_PUBLISHED",
      target: { type: "notice", id: created._id, name: created.title },
      details: { targetAudience, priority },
      ip: req.ip,
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: "নোটিশ সফলভাবে প্রকাশিত হয়েছে!",
      notice: created,
    });
  } catch (error) {
    console.error("POST /api/notices error:", error);
    return res.status(500).json({
      success: false,
      message: "নোটিশ প্রকাশ করতে সমস্যা হয়েছে।",
    });
  }
}

// PATCH /api/notices/:id — Update notice (Admin / Super Admin)
async function updateNotice(req, res) {
  try {
    const col = getNoticesCollection();
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "অবৈধ নোটিশ আইডি।" });
    }

    const body = req.body || {};
    const patch = { updatedAt: new Date() };
    if (body.title !== undefined) {
      const t = String(body.title).trim();
      if (!t) return res.status(400).json({ success: false, message: "নোটিশের শিরোনাম খালি রাখা যাবে না।" });
      patch.title = t;
    }
    if (body.description !== undefined) {
      const d = String(body.description).trim();
      if (!d) return res.status(400).json({ success: false, message: "নোটিশের বিবরণ খালি রাখা যাবে না।" });
      patch.description = d;
    }
    if (VALID_AUDIENCES.includes(body.targetAudience)) {
      patch.targetAudience = body.targetAudience;
    }
    if (VALID_PRIORITIES.includes(body.priority)) {
      patch.priority = body.priority;
    }
    if (body.attachmentUrl !== undefined) {
      patch.attachmentUrl = String(body.attachmentUrl || "").trim();
    }

    const filter = { _id: new ObjectId(id) };
    const result = await col.updateOne(filter, { $set: patch });
    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: "নোটিশটি খুঁজে পাওয়া যায়নি।" });
    }

    const updated = await col.findOne(filter);
    return res.json({
      success: true,
      message: "নোটিশ সফলভাবে হালনাগাদ হয়েছে।",
      notice: normalizeNotice(updated),
    });
  } catch (error) {
    console.error("PATCH /api/notices/:id error:", error);
    return res.status(500).json({
      success: false,
      message: "নোটিশ হালনাগাদ করতে সমস্যা হয়েছে।",
    });
  }
}

// DELETE /api/notices/:id — Delete notice (Admin / Super Admin)
async function deleteNotice(req, res) {
  try {
    const col = getNoticesCollection();
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "অবৈধ নোটিশ আইডি।" });
    }

    const filter = { _id: new ObjectId(id) };
    const existing = await col.findOne(filter);
    if (!existing) {
      return res.status(404).json({ success: false, message: "নোটিশটি খুঁজে পাওয়া যায়নি।" });
    }

    await col.deleteOne(filter);

    await recordAuditLog({
      actor: req.user,
      action: "NOTICE_DELETED",
      target: { type: "notice", id, name: existing.title },
      details: { targetAudience: existing.targetAudience },
      ip: req.ip,
    }).catch(() => {});

    return res.json({
      success: true,
      message: "নোটিশটি মুছে ফেলা হয়েছে।",
    });
  } catch (error) {
    console.error("DELETE /api/notices/:id error:", error);
    return res.status(500).json({
      success: false,
      message: "নোটিশ মুছতে সমস্যা হয়েছে।",
    });
  }
}

module.exports = {
  getNotices,
  createNotice,
  updateNotice,
  deleteNotice,
};
