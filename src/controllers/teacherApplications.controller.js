const { ObjectId } = require("mongodb");
const {
  getTeacherApplicationsCollection,
  getUsersCollection,
  getDB,
} = require("../config/db");
const { recordAuditLog } = require("../services/auditLog.service");
const {
  getCloudinaryConfig,
  uploadToCloudinary,
  destroyFromCloudinary,
} = require("../utils/cloudinary");

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_PDF_DATA_URI_LENGTH = 7.2 * 1024 * 1024; // ~5MB binary in base64

function sanitizePdfBaseName(name) {
  const base = String(name || "teacher-cv")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 48);
  return `${base || "teacher_cv"}_${Date.now()}.pdf`;
}

// 0. Upload Teacher CV PDF to Cloudinary raw storage (Public)
async function uploadTeacherCv(req, res) {
  try {
    const { fileData, fileName, fileSize, folder } = req.body || {};

    if (!fileData || typeof fileData !== "string") {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে একটি পিডিএফ (.pdf) ফাইল নির্বাচন করুন।",
      });
    }

    if (!fileData.startsWith("data:application/pdf;base64,")) {
      return res.status(400).json({
        success: false,
        message: "শুধুমাত্র পিডিএফ (.pdf) ফাইল আপলোড করা যাবে।",
      });
    }

    if (
      fileData.length > MAX_PDF_DATA_URI_LENGTH ||
      (typeof fileSize === "number" && fileSize > MAX_PDF_BYTES)
    ) {
      return res.status(400).json({
        success: false,
        message: "পিডিএফ ফাইলের আকার সর্বোচ্চ ৫ মেগাবাইটের মধ্যে হতে হবে।",
      });
    }

    if (!getCloudinaryConfig().isConfigured) {
      return res.status(503).json({
        success: false,
        message: "Cloudinary কনফিগারেশন পাওয়া যায়নি। সার্ভারের .env ফাইল পরীক্ষা করুন।",
      });
    }

    const cleanPublicId = sanitizePdfBaseName(fileName);
    const uploaded = await uploadToCloudinary({
      file: fileData,
      folder: folder || "imadrasah/teacher-cvs",
      resourceType: "raw",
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
    console.error("Teacher CV upload error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "সিভি পিডিএফ আপলোড করতে সমস্যা হয়েছে।",
    });
  }
}

// Upload Teacher Profile Photo to Cloudinary (Public)
async function uploadTeacherPhoto(req, res) {
  try {
    const { fileData, fileName, fileSize, folder } = req.body || {};

    if (!fileData || typeof fileData !== "string") {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে একটি ছবি (.jpg, .jpeg, .png, .webp) নির্বাচন করুন।",
      });
    }

    if (!getCloudinaryConfig().isConfigured) {
      return res.status(503).json({
        success: false,
        message: "Cloudinary কনফিগারেশন পাওয়া যায়নি। সার্ভারের .env ফাইল পরীক্ষা করুন।",
      });
    }

    const cleanPublicId = `photo_${Date.now()}`;
    const uploaded = await uploadToCloudinary({
      file: fileData,
      folder: folder || "imadrasah/teacher-photos",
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
    console.error("Teacher photo upload error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "প্রোফাইল ছবি আপলোড করতে সমস্যা হয়েছে।",
    });
  }
}

// Upload Teacher Certificate / Ijazah Document (Public)
async function uploadTeacherCertificate(req, res) {
  try {
    const { fileData, fileName, fileSize, folder } = req.body || {};

    if (!fileData || typeof fileData !== "string") {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে একটি সনদপত্র বা ইজাযত ফাইল (.pdf, .jpg, .png) নির্বাচন করুন।",
      });
    }

    if (!getCloudinaryConfig().isConfigured) {
      return res.status(503).json({
        success: false,
        message: "Cloudinary কনফিগারেশন পাওয়া যায়নি। সার্ভারের .env ফাইল পরীক্ষা করুন।",
      });
    }

    const isPdf =
      fileData.startsWith("data:application/pdf;base64,") ||
      String(fileName).toLowerCase().endsWith(".pdf");

    const cleanPublicId = `cert_${Date.now()}${isPdf ? ".pdf" : ""}`;
    const uploaded = await uploadToCloudinary({
      file: fileData,
      folder: folder || "imadrasah/teacher-certificates",
      resourceType: isPdf ? "raw" : "image",
      accessMode: isPdf ? "public" : undefined,
      publicId: cleanPublicId,
    });

    return res.status(200).json({
      success: true,
      url: uploaded.url,
      publicId: uploaded.publicId,
      fileName: fileName || cleanPublicId,
      fileSize: uploaded.bytes || fileSize || null,
      resourceType: isPdf ? "raw" : "image",
    });
  } catch (error) {
    console.error("Teacher certificate upload error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "সনদপত্র আপলোড করতে সমস্যা হয়েছে।",
    });
  }
}

/**
 * Generate sequential unique Teacher ID starting from "0203"
 * "02" = Teacher prefix code.
 * Sequence starts at 03 ("0203"), then 04 ("0204"), 05 ("0205")...
 */
async function generateNextTeacherId() {
  const usersCollection = getUsersCollection();
  const applicationsCollection = getTeacherApplicationsCollection();

  const [usersWithTid, appsWithTid] = await Promise.all([
    usersCollection
      .find({ teacherId: { $exists: true, $ne: null } }, { projection: { teacherId: 1 } })
      .toArray()
      .catch(() => []),
    applicationsCollection
      .find({ teacherId: { $exists: true, $ne: null } }, { projection: { teacherId: 1 } })
      .toArray()
      .catch(() => []),
  ]);

  let maxSequence = 2; // Default baseline before 03 is 2

  const allTeacherIds = [...usersWithTid, ...appsWithTid].map((doc) =>
    String(doc.teacherId || "").trim()
  );

  for (const tid of allTeacherIds) {
    if (tid.startsWith("02")) {
      const suffix = tid.slice(2);
      const parsedNum = parseInt(suffix, 10);
      if (!isNaN(parsedNum) && parsedNum > maxSequence) {
        maxSequence = parsedNum;
      }
    }
  }

  const nextSeq = maxSequence + 1;
  const formattedSuffix = nextSeq < 10 ? `0${nextSeq}` : `${nextSeq}`;
  return `02${formattedSuffix}`;
}

// 1. Submit teacher application (Public)
async function submitApplication(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const {
      name,
      fatherName,
      dateOfBirth,
      phone,
      email,
      nationality,
      countryOfResidence,
      idType,
      idNumber,
      nidOrBrn,
      qualification,
      fieldOfStudy,
      institutionAttended,
      languages,
      department,
      experience,
      address,
      photoUrl,
      photoType,
      photoPublicId,
      cvUrl,
      cvType,
      cvPublicId,
      cvFileName,
      cvFileSize,
      certificatesUrl,
      certificatesType,
      certificatesPublicId,
      certificatesFileName,
      bioOrCvLink,
      hoursAvailable,
      devices,
      internetQuality,
      environment,
      techSkills,
      specialSkills,
      multiculturalComfort,
    } = req.body;

    if (!name || !phone || !email || !qualification || !department) {
      return res.status(400).json({
        success: false,
        message: "অনুগ্রহ করে সকল আবশ্যক তথ্য (নাম, ফোন, ইমেইল, শিক্ষাগত যোগ্যতা ও বিভাগ) পূরণ করুন।",
      });
    }

    const resolvedCvUrl = String(cvUrl || bioOrCvLink || "").trim();
    const resolvedCvType =
      cvType === "pdf" ? "pdf" : resolvedCvUrl ? "drive" : "drive";

    const applicationDoc = {
      name: name.trim(),
      fatherName: fatherName ? fatherName.trim() : "",
      dateOfBirth: dateOfBirth || "",
      phone: phone.trim(),
      email: email.trim().toLowerCase(),
      nationality: nationality ? nationality.trim() : "বাংলাদেশী",
      countryOfResidence: countryOfResidence ? countryOfResidence.trim() : "বাংলাদেশ",
      idType: idType || "nid",
      idNumber: idNumber ? idNumber.trim() : nidOrBrn ? nidOrBrn.trim() : "",
      nidOrBrn: nidOrBrn ? nidOrBrn.trim() : idNumber ? idNumber.trim() : "",
      qualification: qualification.trim(),
      fieldOfStudy: fieldOfStudy ? fieldOfStudy.trim() : "",
      institutionAttended: institutionAttended ? institutionAttended.trim() : "",
      languages: languages ? languages.trim() : "বাংলা, ইংরেজি",
      department: department.trim(),
      experience: experience ? experience.trim() : "নতুন",
      address: address ? address.trim() : "",
      photoUrl: photoUrl ? photoUrl.trim() : "",
      photoType: photoType || (photoUrl ? "url" : ""),
      photoPublicId: photoPublicId ? String(photoPublicId).trim() : null,
      cvType: resolvedCvType,
      cvUrl: resolvedCvUrl,
      cvPublicId: resolvedCvType === "pdf" && cvPublicId ? String(cvPublicId).trim() : null,
      cvFileName: resolvedCvType === "pdf" && cvFileName ? String(cvFileName).trim() : null,
      cvFileSize: resolvedCvType === "pdf" && cvFileSize ? Number(cvFileSize) : null,
      bioOrCvLink: resolvedCvUrl,
      certificatesUrl: certificatesUrl ? certificatesUrl.trim() : "",
      certificatesType: certificatesType || (certificatesUrl ? "url" : ""),
      certificatesPublicId: certificatesPublicId ? String(certificatesPublicId).trim() : null,
      certificatesFileName: certificatesFileName ? String(certificatesFileName).trim() : null,
      questionnaire: {
        hoursAvailable: hoursAvailable || "১–২ ঘণ্টা",
        devices: Array.isArray(devices) ? devices : [],
        internetQuality: internetQuality || "ভালো",
        environment: environment || "হ্যাঁ, নিরিবিলি পরিবেশ রয়েছে।",
        techSkills: Array.isArray(techSkills) ? techSkills : [],
        specialSkills: Array.isArray(specialSkills) ? specialSkills : [],
        multiculturalComfort: multiculturalComfort || "হ্যাঁ",
      },
      status: "pending",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await applicationsCollection.insertOne(applicationDoc);

    res.status(201).json({
      success: true,
      message: "আপনার শিক্ষক আবেদনটি সফলভাবে গৃহীত হয়েছে। অ্যাডমিন প্যানেল পর্যালোচনা করে দ্রুত যোগাযোগ করবে।",
      applicationId: result.insertedId,
      application: applicationDoc,
    });
  } catch (error) {
    console.error("Error submitting teacher application:", error);
    res.status(500).json({
      success: false,
      message: "আবেদন জমা দিতে সমস্যা হয়েছে। দয়া করে পুনরায় চেষ্টা করুন।",
    });
  }
}

// 2. Get all applications (Admin)
async function getAllApplications(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const { status, department, search } = req.query;

    const query = {};
    if (status) query.status = status;
    if (department) query.department = department;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
        { teacherId: { $regex: search, $options: "i" } },
      ];
    }

    const applications = await applicationsCollection
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    res.json({
      success: true,
      count: applications.length,
      applications,
    });
  } catch (error) {
    console.error("Error fetching teacher applications:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// 3. Get single application by ID
async function getApplicationById(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const { id } = req.params;

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const application = await applicationsCollection.findOne(query);

    if (!application) {
      return res.status(404).json({ success: false, message: "Application not found" });
    }

    res.json({ success: true, application });
  } catch (error) {
    console.error("Error fetching application details:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}

// 4. Approve application: Generate Teacher ID (0203+) and grant role: "teacher"
async function approveApplication(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const usersCollection = getUsersCollection();
    const { id } = req.params;

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const application = await applicationsCollection.findOne(query);

    if (!application) {
      return res.status(404).json({ success: false, message: "আবেদনটি খুঁজে পাওয়া যায়নি।" });
    }

    // If already approved and has teacherId, return existing
    let teacherId = application.teacherId;
    if (!teacherId || application.status !== "approved") {
      teacherId = await generateNextTeacherId();
    }

    // 1. Update Application status
    await applicationsCollection.updateOne(query, {
      $set: {
        status: "approved",
        teacherId,
        approvedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // 2. Link or create user in MongoDB user collection with role: "teacher"
    const userEmail = application.email.toLowerCase().trim();
    const existingUser = await usersCollection.findOne({ email: userEmail });

    if (existingUser) {
      await usersCollection.updateOne(
        { _id: existingUser._id },
        {
          $set: {
            role: "teacher",
            teacherId,
            department: application.department,
            phone: application.phone || existingUser.phone,
            qualification: application.qualification,
            updatedAt: new Date(),
          },
        }
      );
    } else {
      await usersCollection.insertOne({
        name: application.name,
        email: userEmail,
        role: "teacher",
        teacherId,
        department: application.department,
        phone: application.phone,
        qualification: application.qualification,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    // 3. Record audit log
    await recordAuditLog({
      actor: req.user,
      action: "TEACHER_APPLICATION_APPROVED",
      target: {
        type: "teacher_application",
        id: application._id.toString(),
        name: `${application.name} (${application.department})`,
      },
      details: {
        teacherId,
        email: application.email,
        phone: application.phone,
      },
      ip: req.ip,
    });

    res.json({
      success: true,
      message: `শিক্ষক আবেদন সফলভাবে অনুমোদিত হয়েছে। আইডি: ${teacherId}`,
      teacherId,
      status: "approved",
    });
  } catch (error) {
    console.error("Error approving teacher application:", error);
    res.status(500).json({ success: false, message: "আবেদন অনুমোদন করতে ত্রুটি হয়েছে।" });
  }
}

// 5. Reject application
async function rejectApplication(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const { id } = req.params;
    const { rejectionReason, feedback } = req.body || {};
    const reason = rejectionReason || feedback || "অভিজ্ঞতা বা যোগ্যতার শর্ত পূরণ না হওয়ায়";

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const application = await applicationsCollection.findOne(query);

    if (!application) {
      return res.status(404).json({ success: false, message: "আবেদনটি খুঁজে পাওয়া যায়নি।" });
    }

    await applicationsCollection.updateOne(query, {
      $set: {
        status: "rejected",
        rejectionReason: reason,
        rejectedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // Record audit log
    await recordAuditLog({
      actor: req.user,
      action: "TEACHER_APPLICATION_REJECTED",
      target: {
        type: "teacher_application",
        id: application._id.toString(),
        name: application.name,
      },
      details: {
        reason,
        email: application.email,
      },
      ip: req.ip,
    });

    res.json({
      success: true,
      message: "শিক্ষক নিয়োগ আবেদনটি কারণসহ বাতিল করা হয়েছে।",
      status: "rejected",
      rejectionReason: reason,
    });
  } catch (error) {
    console.error("Error rejecting application:", error);
    res.status(500).json({ success: false, message: "আবেদন বাতিল করতে সমস্যা হয়েছে।" });
  }
}

// 6. Delete application
async function deleteApplication(req, res) {
  try {
    const applicationsCollection = getTeacherApplicationsCollection();
    const { id } = req.params;

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const existing = await applicationsCollection.findOne(query);

    if (!existing) {
      return res.status(404).json({ success: false, message: "আবেদনটি খুঁজে পাওয়া যায়নি।" });
    }

    if (existing.cvPublicId) {
      try {
        await destroyFromCloudinary(existing.cvPublicId, "raw");
      } catch (err) {
        console.warn("CV Cloudinary cleanup warning:", err?.message || err);
      }
    }

    await applicationsCollection.deleteOne(query);

    res.json({
      success: true,
      message: "শিক্ষক আবেদন সফলভাবে মুছে ফেলা হয়েছে।",
    });
  } catch (error) {
    console.error("Error deleting application:", error);
    res.status(500).json({ success: false, message: "আবেদন মুছতে সমস্যা হয়েছে।" });
  }
}

module.exports = {
  uploadTeacherCv,
  uploadTeacherPhoto,
  uploadTeacherCertificate,
  submitApplication,
  getAllApplications,
  getApplicationById,
  approveApplication,
  rejectApplication,
  deleteApplication,
  generateNextTeacherId,
};
