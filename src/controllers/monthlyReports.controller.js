const { ObjectId } = require("mongodb");
const { getMonthlyReportsCollection } = require("../config/db");
const { BRANDING } = require("../config/branding");

const DEFAULT_INSTITUTION_NAME = BRANDING.nameBn;
const DEFAULT_TEACHER_NAME = "শায়েখ তারেক জামিল (হাফি)";

async function getMonthlyReports(req, res) {
  try {
    const { studentEmail, studentId } = req.query || {};
    const query = {};
    if (studentEmail) query.studentEmail = String(studentEmail).toLowerCase().trim();
    if (studentId) query.studentId = String(studentId).trim();

    const collection = getMonthlyReportsCollection();
    const reports = await collection.find(query).sort({ issuedAt: -1, createdAt: -1 }).toArray();
    const serialized = reports.map((r) => ({ ...r, _id: String(r._id) }));

    return res.json({
      success: true,
      count: serialized.length,
      reports: serialized,
    });
  } catch (error) {
    console.error("GET /api/monthly-reports error:", error);
    return res.status(500).json({
      success: false,
      count: 0,
      reports: [],
      message: "মাসিক রিপোর্ট লোড করা যায়নি।",
    });
  }
}

async function getMonthlyReportById(req, res) {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ success: false, message: "রিপোর্ট আইডি আবশ্যক।" });
    }

    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const collection = getMonthlyReportsCollection();
    const report = await collection.findOne(filter);

    if (!report) {
      return res.status(404).json({
        success: false,
        message: "উক্ত আইডির কোনো অফিসিয়াল মাসিক রিপোর্ট পাওয়া যায়নি।",
      });
    }

    return res.json({
      success: true,
      report: { ...report, _id: String(report._id) },
    });
  } catch (error) {
    console.error("GET /api/monthly-reports/:id error:", error);
    return res.status(500).json({
      success: false,
      message: "রিপোর্ট লোড করতে সমস্যা হয়েছে।",
    });
  }
}

async function createMonthlyReport(req, res) {
  try {
    const {
      studentId,
      studentName,
      studentEmail,
      month,
      courseTitle,
      totalClasses,
      attendedClasses,
      attendanceRate,
      tajweedAccuracy,
      hifzRevision,
      homeworkScore,
      overallGrade,
      teacherRemarks,
      teacherName,
    } = req.body || {};

    if (!studentEmail || !courseTitle) {
      return res.status(400).json({
        success: false,
        message: "শিক্ষার্থীর ইমেইল ও কোর্সের নাম আবশ্যক।",
      });
    }

    const reportDoc = {
      studentId: studentId || "0401",
      studentName: studentName || "শিক্ষার্থী",
      studentEmail: String(studentEmail).toLowerCase().trim(),
      month: month || "চলতি মাস",
      courseTitle: String(courseTitle).trim(),
      totalClasses: Number(totalClasses) || 12,
      attendedClasses: Number(attendedClasses) || 11,
      attendanceRate: attendanceRate || "90%",
      punctualityStatus: "সন্তোষজনক",
      tajweedAccuracy: tajweedAccuracy || "উন্নত",
      hifzRevision: hifzRevision || "চলমান",
      homeworkScore: homeworkScore || "A",
      overallGrade: overallGrade || "A",
      teacherRemarks: teacherRemarks || "সন্তোষজনক অগ্রগতি।",
      teacherName: teacherName || req.user?.name || DEFAULT_TEACHER_NAME,
      verifiedBy: "পরীক্ষা ও পাঠদান মনিটরিং সেল",
      institutionName: DEFAULT_INSTITUTION_NAME,
      verificationSeal: true,
      issuedAt: new Date().toISOString().split("T")[0],
      createdAt: new Date(),
    };

    const collection = getMonthlyReportsCollection();
    const result = await collection.insertOne(reportDoc);

    return res.status(201).json({
      success: true,
      message: "অভিভাবক মাসিক অগ্রগতি পত্র সফলভাবে জারি করা হয়েছে!",
      reportId: String(result.insertedId),
      report: { ...reportDoc, _id: String(result.insertedId) },
    });
  } catch (error) {
    console.error("POST /api/monthly-reports error:", error);
    return res.status(500).json({
      success: false,
      message: "রিপোর্ট তৈরি করতে ব্যর্থ হয়েছে।",
    });
  }
}

async function deleteMonthlyReport(req, res) {
  try {
    const { id } = req.params;
    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const collection = getMonthlyReportsCollection();
    const result = await collection.deleteOne(filter);
    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: "রিপোর্ট খুঁজে পাওয়া যায়নি।" });
    }
    return res.json({ success: true, message: "রিপোর্ট মুছে ফেলা হয়েছে।" });
  } catch (error) {
    console.error("DELETE /api/monthly-reports/:id error:", error);
    return res.status(500).json({ success: false, message: "রিপোর্ট মুছে ফেলতে ত্রুটি হয়েছে।" });
  }
}

module.exports = {
  getMonthlyReports,
  getMonthlyReportById,
  createMonthlyReport,
  deleteMonthlyReport,
};
