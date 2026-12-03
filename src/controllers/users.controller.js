const { ObjectId } = require("mongodb");
const {
  getUsersCollection,
  getCoursesCollection,
  getEnrolledCollection,
  getEbooksCollection,
  getCourseEnrollmentsCollection,
  getTeacherApplicationsCollection,
} = require("../config/db");
const { recordAuditLog, getAuditLogs } = require("../services/auditLog.service");
const { getCloudinaryConfig, uploadToCloudinary } = require("../utils/cloudinary");

const ALLOWED_AVATAR_MIMES = [
  "data:image/jpeg;base64,",
  "data:image/jpg;base64,",
  "data:image/png;base64,",
  "data:image/webp;base64,",
];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_AVATAR_DATA_URI_LENGTH = 7.5 * 1024 * 1024;

// Get overview stats for Admin Dashboard & Public stats
async function getDashboardStats(req, res) {
  try {
    const usersCollection = getUsersCollection();
    const coursesCollection = getCoursesCollection();
    const enrolledCollection = getEnrolledCollection();
    const ebooksCollection = getEbooksCollection();
    const courseEnrollmentsCollection = getCourseEnrollmentsCollection ? getCourseEnrollmentsCollection() : null;
    const teacherApplicationsCollection = getTeacherApplicationsCollection ? getTeacherApplicationsCollection() : null;

    const [
      totalStudents,
      totalTeachers,
      totalCourses,
      totalEnrolled,
      totalEbooks,
      totalAdmins,
      totalSuperAdmins,
      pendingEnrollments,
      pendingApps,
    ] = await Promise.all([
      usersCollection.countDocuments({ role: "student" }).catch(() => 0),
      usersCollection.countDocuments({ role: "teacher" }).catch(() => 0),
      coursesCollection
        .countDocuments({
          $or: [
            { status: "approved", isPublished: true },
            { status: { $exists: false }, isPublished: { $ne: false } },
          ],
        })
        .catch(() => 0),
      (courseEnrollmentsCollection
        ? courseEnrollmentsCollection.countDocuments({ status: "approved" })
        : enrolledCollection.countDocuments()
      ).catch(() => 0),
      ebooksCollection.countDocuments().catch(() => 0),
      usersCollection.countDocuments({ role: "admin" }).catch(() => 0),
      usersCollection.countDocuments({ role: "super_admin" }).catch(() => 0),
      (courseEnrollmentsCollection
        ? courseEnrollmentsCollection.countDocuments({ status: "pending" })
        : Promise.resolve(0)
      ).catch(() => 0),
      (teacherApplicationsCollection
        ? teacherApplicationsCollection.countDocuments({ status: "pending" })
        : Promise.resolve(0)
      ).catch(() => 0),
    ]);

    res.json({
      success: true,
      stats: {
        registeredStudents: totalStudents || 0,
        runningCourses: totalCourses || 0,
        experiencedTeachers: totalTeachers || 0,
        certifiedStudents: 0,
        totalEnrolled: totalEnrolled || 0,
        totalEbooks: totalEbooks || 0,
        totalAdmins: totalAdmins || 0,
        totalSuperAdmins: totalSuperAdmins || 0,
        pendingEnrollments: pendingEnrollments || 0,
        pendingTeacherApplications: pendingApps || 0,
      },
    });
  } catch (error) {
    console.error("Error fetching stats:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// Get all users (Admin)
async function getAllUsers(req, res) {
  try {
    const usersCollection = getUsersCollection();
    const { role, search } = req.query;
    const query = {};
    if (role) query.role = role;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }
    const users = await usersCollection.find(query, { projection: { password: 0 } }).toArray();
    res.json(users);
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// Update user role (Admin / Super Admin)
async function updateUserRole(req, res) {
  try {
    const usersCollection = getUsersCollection();
    const { id } = req.params;
    const { role } = req.body;
    const validRoles = ["super_admin", "admin", "teacher", "student"];

    if (!validRoles.includes(role)) {
      return res.status(400).json({ success: false, message: "অকার্যকর রোল নির্দেশ করা হয়েছে।" });
    }

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const targetUser = await usersCollection.findOne(query);

    if (!targetUser) {
      return res.status(404).json({ success: false, message: "ব্যবহারকারী পাওয়া যায়নি।" });
    }

    // Role Escalation Protection: Only super_admin can assign or modify a super_admin
    const currentActorRole = req.user?.role || "admin";
    if ((role === "super_admin" || targetUser.role === "super_admin") && currentActorRole !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "কেবলমাত্র সুপার অ্যাডমিন এই রোলটি পরিবর্তন করতে পারেন।",
      });
    }

    const result = await usersCollection.updateOne(query, {
      $set: { role, updatedAt: new Date() },
    });

    // Record audit log
    await recordAuditLog({
      actor: req.user,
      action: "USER_ROLE_UPDATED",
      target: {
        type: "user",
        id: targetUser._id.toString(),
        name: targetUser.name,
      },
      details: {
        previousRole: targetUser.role,
        newRole: role,
        userEmail: targetUser.email,
      },
      ip: req.ip,
    });

    res.json({ success: true, message: `রোল সফলভাবে ${role} এ আপডেট করা হয়েছে।`, result });
  } catch (error) {
    console.error("Error updating user role:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// Toggle user status between "active" and "suspended" (Admin / Super Admin)
async function toggleUserStatus(req, res) {
  try {
    const usersCollection = getUsersCollection();
    const { id } = req.params;
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const targetUser = await usersCollection.findOne(query);

    if (!targetUser) {
      return res.status(404).json({ success: false, message: "ব্যবহারকারী পাওয়া যায়নি।" });
    }

    // Cannot suspend yourself
    if (req.user?.id && targetUser._id.toString() === req.user.id.toString()) {
      return res.status(400).json({ success: false, message: "আপনি নিজের অ্যাকাউন্ট স্থগিত করতে পারবেন না।" });
    }

    // Non-superadmin cannot suspend a superadmin
    if (targetUser.role === "super_admin" && req.user?.role !== "super_admin") {
      return res.status(403).json({ success: false, message: "সুপার অ্যাডমিন অ্যাকাউন্ট স্থগিত করার অনুমতি নেই।" });
    }

    const newStatus = targetUser.status === "suspended" ? "active" : "suspended";

    await usersCollection.updateOne(query, {
      $set: { status: newStatus, updatedAt: new Date() },
    });

    // Record audit log
    await recordAuditLog({
      actor: req.user,
      action: "USER_STATUS_TOGGLED",
      target: {
        type: "user",
        id: targetUser._id.toString(),
        name: targetUser.name,
      },
      details: {
        previousStatus: targetUser.status || "active",
        newStatus,
        userEmail: targetUser.email,
      },
      ip: req.ip,
    });

    res.json({
      success: true,
      message: `ব্যবহারকারী অ্যাকাউন্ট সফলভাবে ${newStatus === "active" ? "সক্রিয়" : "স্থগিত"} করা হয়েছে।`,
      status: newStatus,
    });
  } catch (error) {
    console.error("Error toggling user status:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// Permanently delete a user from MongoDB users collection (Admin / Super Admin)
async function deleteUser(req, res) {
  try {
    const usersCollection = getUsersCollection();
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ success: false, message: "ব্যবহারকারী আইডি আবশ্যক।" });
    }

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const targetUser = await usersCollection.findOne(query);

    if (!targetUser) {
      return res.status(404).json({ success: false, message: "ব্যবহারকারী পাওয়া যায়নি।" });
    }

    // Self-deletion protection: Active Admin / Super Admin cannot delete their own account
    const actorId = req.user?.id ? String(req.user.id) : "";
    const actorEmail = (req.user?.email || "").toLowerCase().trim();
    const targetId = targetUser._id ? targetUser._id.toString() : String(targetUser.id || "");
    const targetEmail = (targetUser.email || "").toLowerCase().trim();

    if ((actorId && actorId === targetId) || (actorEmail && targetEmail && actorEmail === targetEmail)) {
      return res.status(400).json({
        success: false,
        message: "আপনি নিজের অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলতে পারবেন না।",
      });
    }

    // Role hierarchy protection
    const actorRole = (req.user?.role || "admin").toLowerCase();
    const targetRole = (targetUser.role || "student").toLowerCase();

    if (targetRole === "super_admin") {
      return res.status(403).json({
        success: false,
        message: "সুপার অ্যাডমিন অ্যাকাউন্ট মুছে ফেলার অনুমতি নেই।",
      });
    }

    if (targetRole === "admin" && actorRole !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "অ্যাডমিন অ্যাকাউন্ট মুছে ফেলতে কেবলমাত্র সুপার অ্যাডমিনের অনুমতি প্রয়োজন।",
      });
    }

    const result = await usersCollection.deleteOne({ _id: targetUser._id });
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: "ব্যবহারকারী মুছে ফেলা সম্ভব হয়নি।" });
    }

    await recordAuditLog({
      actor: req.user,
      action: "USER_DELETED",
      target: {
        type: "user",
        id: targetId,
        name: targetUser.name || targetEmail,
      },
      details: {
        deletedEmail: targetUser.email,
        deletedRole: targetUser.role,
      },
      ip: req.ip,
    }).catch(() => {});

    return res.json({
      success: true,
      message: `ব্যবহারকারী "${targetUser.name || targetUser.email}" এর অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
      deletedUserId: targetId,
    });
  } catch (error) {
    console.error("Error deleting user:", error);
    return res.status(500).json({
      success: false,
      message: "ব্যবহারকারী মুছে ফেলতে অভ্যন্তরীণ সার্ভার ত্রুটি হয়েছে।",
    });
  }
}

// Get Audit Logs (Super Admin only)
async function fetchAuditLogs(req, res) {
  try {
    const { limit, skip, action, actorEmail } = req.query;
    const data = await getAuditLogs({ limit, skip, action, actorEmail });
    res.json(data);
  } catch (error) {
    console.error("Error fetching audit logs:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// Upload User Avatar to Cloudinary (Public / Authenticated - No admin gate)
async function uploadUserAvatar(req, res) {
  try {
    const { fileData, fileName, fileSize } = req.body || {};

    if (!fileData || typeof fileData !== "string") {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে একটি ছবি (.jpg, .jpeg, .png, .webp) নির্বাচন করুন।",
      });
    }

    const isValidMime = ALLOWED_AVATAR_MIMES.some((mime) => fileData.startsWith(mime));
    if (!isValidMime) {
      return res.status(400).json({
        success: false,
        message: "শুধুমাত্র .jpg, .jpeg, .png অথবা .webp ফরম্যাটের ছবি আপলোড করা যাবে।",
      });
    }

    if (
      fileData.length > MAX_AVATAR_DATA_URI_LENGTH ||
      (typeof fileSize === "number" && fileSize > MAX_AVATAR_BYTES)
    ) {
      return res.status(400).json({
        success: false,
        message: "ছবির আকার সর্বোচ্চ ৫ মেগাবাইটের মধ্যে হতে হবে।",
      });
    }

    if (!getCloudinaryConfig().isConfigured) {
      return res.status(503).json({
        success: false,
        message: "Cloudinary কনফিগারেশন পাওয়া যায়নি। সার্ভারের .env ফাইল পরীক্ষা করুন।",
      });
    }

    const cleanPublicId = `avatar_${Date.now()}`;
    const uploaded = await uploadToCloudinary({
      file: fileData,
      folder: "imadrasah/avatars",
      resourceType: "image",
      publicId: cleanPublicId,
    });

    return res.status(200).json({
      success: true,
      url: uploaded.url,
      publicId: uploaded.publicId,
      fileName: fileName || cleanPublicId,
      fileSize: uploaded.bytes || fileSize || null,
    });
  } catch (error) {
    console.error("Avatar upload error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "প্রোফাইল ছবি আপলোড করতে সমস্যা হয়েছে।",
    });
  }
}

module.exports = {
  getDashboardStats,
  getAllUsers,
  updateUserRole,
  toggleUserStatus,
  deleteUser,
  fetchAuditLogs,
  uploadUserAvatar,
};
