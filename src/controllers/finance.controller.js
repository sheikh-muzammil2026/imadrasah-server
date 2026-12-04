const { ObjectId } = require("mongodb");
const {
  getDB,
  getUsersCollection,
  getCourseEnrollmentsCollection,
} = require("../config/db");

const getCategoriesCollection = () => getDB().collection("finance_categories");
const getTransactionsCollection = () => getDB().collection("finance_transactions");

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getCurrentMonthKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

// List Categories
async function getCategories(req, res) {
  try {
    const { type } = req.query;
    const query = {};
    if (type && (type === "income" || type === "expense")) {
      query.type = type;
    }
    const categories = await getCategoriesCollection()
      .find(query)
      .sort({ type: 1, name: 1 })
      .toArray();

    res.json({
      success: true,
      count: categories.length,
      categories,
    });
  } catch (err) {
    console.error("getCategories error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Create Category
async function createCategory(req, res) {
  try {
    const { name, type, description = "" } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: "ক্যাটাগরির নাম আবশ্যক।" });
    }
    if (!type || (type !== "income" && type !== "expense")) {
      return res.status(400).json({ success: false, message: "সঠিক ক্যাটাগরি ধরণ নির্বাচন করুন।" });
    }

    const col = getCategoriesCollection();
    const existing = await col.findOne({ name: name.trim(), type });
    if (existing) {
      return res.status(409).json({ success: false, message: "এই নামে ক্যাটাগরি রয়েছে।" });
    }

    const newDoc = {
      name: name.trim(),
      type,
      description: description.trim(),
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: req.user?.name || req.user?.email || "অ্যাডমিন",
    };

    const result = await col.insertOne(newDoc);
    res.json({
      success: true,
      message: "ক্যাটাগরি সফলভাবে তৈরি করা হয়েছে।",
      category: { ...newDoc, _id: result.insertedId },
    });
  } catch (err) {
    console.error("createCategory error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Update Category
async function updateCategory(req, res) {
  try {
    const { id } = req.params;
    const { name, type, description, isActive } = req.body;

    const updateFields = { updatedAt: new Date() };
    if (typeof name === "string" && name.trim()) updateFields.name = name.trim();
    if (type === "income" || type === "expense") updateFields.type = type;
    if (typeof description === "string") updateFields.description = description.trim();
    if (typeof isActive === "boolean") updateFields.isActive = isActive;

    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    await getCategoriesCollection().updateOne(filter, { $set: updateFields });

    res.json({ success: true, message: "ক্যাটাগরি আপডেট হয়েছে।" });
  } catch (err) {
    console.error("updateCategory error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Delete Category
async function deleteCategory(req, res) {
  try {
    const { id } = req.params;
    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    await getCategoriesCollection().deleteOne(filter);
    res.json({ success: true, message: "ক্যাটাগরি মুছে ফেলা হয়েছে।" });
  } catch (err) {
    console.error("deleteCategory error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Teacher Auto-Lookup for Admin Expense Voucher (GET /api/finance/lookup-teacher?q=...)
async function lookupTeacher(req, res) {
  try {
    const q = String(req.query?.q || "").trim();
    const usersCol = getUsersCollection();

    const query = { role: "teacher" };
    if (q) {
      const rx = { $regex: escapeRegex(q), $options: "i" };
      query.$or = [
        { teacherId: rx },
        { email: rx },
        { name: rx },
        { phone: rx },
      ];
    }

    const teachers = await usersCol
      .find(query, {
        projection: {
          name: 1,
          email: 1,
          teacherId: 1,
          phone: 1,
          department: 1,
          designation: 1,
          status: 1,
        },
      })
      .sort({ teacherId: 1, name: 1 })
      .limit(20)
      .toArray();

    return res.json({
      success: true,
      count: teachers.length,
      teachers: teachers.map((t) => ({
        _id: String(t._id),
        id: String(t._id),
        teacherId: t.teacherId || "",
        name: t.name || "",
        email: t.email || "",
        phone: t.phone || "",
        department: t.department || "",
        designation: t.designation || "",
        status: t.status || "active",
      })),
    });
  } catch (err) {
    console.error("lookupTeacher error:", err);
    return res.status(500).json({
      success: false,
      message: "শিক্ষকের তথ্য খুঁজতে সমস্যা হয়েছে।",
      teachers: [],
    });
  }
}

// List Transactions
async function getTransactions(req, res) {
  try {
    const { type, categoryId, search, month, startDate, endDate } = req.query;
    const query = {};
    if (type && (type === "income" || type === "expense")) query.type = type;
    if (categoryId) query.categoryId = categoryId;
    if (month) {
      query.date = { $regex: `^${escapeRegex(month)}` };
    } else if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = startDate;
      if (endDate) query.date.$lte = endDate;
    }
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: "i" };
      query.$or = [
        { voucherNo: rx },
        { note: rx },
        { reference: rx },
        { transactionId: rx },
        { categoryName: rx },
        { paidTo: rx },
        { receivedFrom: rx },
        { teacherId: rx },
        { studentId: rx },
        { recipientEmail: rx },
      ];
    }

    const col = getTransactionsCollection();
    const transactions = await col.find(query).sort({ date: -1, createdAt: -1 }).toArray();

    let totalIncome = 0;
    let totalExpense = 0;
    transactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") totalIncome += amt;
      else if (tx.type === "expense") totalExpense += amt;
    });

    res.json({
      success: true,
      count: transactions.length,
      metrics: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
      },
      transactions: transactions.map((tx) => ({ ...tx, _id: String(tx._id) })),
    });
  } catch (err) {
    console.error("getTransactions error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Create Transaction (supports teacher/student recipient linking)
async function createTransaction(req, res) {
  try {
    const {
      type,
      categoryId,
      categoryName,
      amount,
      currency = "BDT",
      date,
      paymentMethod = "ক্যাশ",
      reference = "",
      note = "",
      paidTo = "",
      receivedFrom = "",
      recipientUserId = "",
      recipientRole = "",
      recipientEmail = "",
      teacherId = "",
      studentId = "",
      recipientDepartment = "",
      recipientDesignation = "",
      salaryMonth = "",
      transactionId = "",
      senderNumber = "",
      courseTitle = "",
    } = req.body || {};

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: "সঠিক টাকার পরিমাণ দিন।" });
    }

    // Auto-resolve linked teacher if teacherId or recipientEmail was supplied without recipientUserId
    let resolvedRecipientUserId = String(recipientUserId || "").trim();
    let resolvedRecipientRole = String(recipientRole || "").trim().toLowerCase();
    let resolvedRecipientEmail = String(recipientEmail || "").trim().toLowerCase();
    let resolvedTeacherId = String(teacherId || "").trim();
    let resolvedPaidTo = String(paidTo || "").trim();
    let resolvedDepartment = String(recipientDepartment || "").trim();
    let resolvedDesignation = String(recipientDesignation || "").trim();

    if (type === "expense" && !resolvedRecipientUserId && (resolvedTeacherId || resolvedRecipientEmail)) {
      const lookupOr = [];
      if (resolvedTeacherId) lookupOr.push({ teacherId: resolvedTeacherId });
      if (resolvedRecipientEmail) lookupOr.push({ email: resolvedRecipientEmail });
      const matchedTeacher = await getUsersCollection()
        .findOne({ role: "teacher", $or: lookupOr })
        .catch(() => null);
      if (matchedTeacher) {
        resolvedRecipientUserId = String(matchedTeacher._id);
        resolvedRecipientRole = "teacher";
        resolvedRecipientEmail = matchedTeacher.email || resolvedRecipientEmail;
        resolvedTeacherId = matchedTeacher.teacherId || resolvedTeacherId;
        resolvedPaidTo = resolvedPaidTo || matchedTeacher.name || "";
        resolvedDepartment = resolvedDepartment || matchedTeacher.department || "";
        resolvedDesignation = resolvedDesignation || matchedTeacher.designation || "";
      }
    }

    const col = getTransactionsCollection();
    const count = await col.countDocuments();
    const year = new Date().getFullYear();
    const seqStr = String(count + 1).padStart(4, "0");
    const voucherNo = `VCH-${year}-${seqStr}`;

    const newTx = {
      voucherNo,
      type,
      categoryId: categoryId || "",
      categoryName: categoryName || "সাধারণ",
      amount: numericAmount,
      currency: String(currency || "BDT").toUpperCase(),
      date: date || new Date().toISOString().split("T")[0],
      paymentMethod,
      reference: String(reference || transactionId || "").trim(),
      transactionId: String(transactionId || reference || "").trim(),
      senderNumber: String(senderNumber || "").trim(),
      note: String(note || "").trim(),
      paidTo: resolvedPaidTo,
      receivedFrom: String(receivedFrom || "").trim(),
      recipientUserId: resolvedRecipientUserId,
      recipientRole: resolvedRecipientRole,
      recipientEmail: resolvedRecipientEmail,
      teacherId: resolvedTeacherId,
      studentId: String(studentId || "").trim(),
      recipientDepartment: resolvedDepartment,
      recipientDesignation: resolvedDesignation,
      salaryMonth: String(salaryMonth || "").trim(),
      courseTitle: String(courseTitle || "").trim(),
      createdBy: req.user?.name || req.user?.email || "অ্যাকাউন্ট্যান্ট",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await col.insertOne(newTx);
    res.json({
      success: true,
      message: `লেনদেন সফলভাবে সংরক্ষণ করা হয়েছে! ভাউচার নং: ${voucherNo}`,
      transaction: { ...newTx, _id: String(result.insertedId) },
    });
  } catch (err) {
    console.error("createTransaction error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Monthly Income & Expense Report (GET /api/finance/monthly-report?month=YYYY-MM)
async function getMonthlyReport(req, res) {
  try {
    const requestedMonth = String(req.query?.month || "").trim();
    const month = /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : getCurrentMonthKey();

    const col = getTransactionsCollection();
    const transactions = await col
      .find({ date: { $regex: `^${escapeRegex(month)}` } })
      .sort({ date: -1, createdAt: -1 })
      .toArray();

    let totalIncome = 0;
    let totalExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    const incomeCatMap = new Map();
    const expenseCatMap = new Map();

    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      const cat = String(tx.categoryName || "সাধারণ").trim();
      if (tx.type === "income") {
        totalIncome += amt;
        incomeCount += 1;
        const prev = incomeCatMap.get(cat) || { categoryName: cat, amount: 0, count: 0 };
        prev.amount += amt;
        prev.count += 1;
        incomeCatMap.set(cat, prev);
      } else if (tx.type === "expense") {
        totalExpense += amt;
        expenseCount += 1;
        const prev = expenseCatMap.get(cat) || { categoryName: cat, amount: 0, count: 0 };
        prev.amount += amt;
        prev.count += 1;
        expenseCatMap.set(cat, prev);
      }
    }

    const incomeByCategory = Array.from(incomeCatMap.values()).sort((a, b) => b.amount - a.amount);
    const expenseByCategory = Array.from(expenseCatMap.values()).sort((a, b) => b.amount - a.amount);

    return res.json({
      success: true,
      month,
      summary: {
        totalIncome,
        totalExpense,
        netBalance: totalIncome - totalExpense,
        incomeCount,
        expenseCount,
        totalCount: transactions.length,
      },
      incomeByCategory,
      expenseByCategory,
      transactions: transactions.map((tx) => ({ ...tx, _id: String(tx._id) })),
    });
  } catch (err) {
    console.error("getMonthlyReport error:", err);
    return res.status(500).json({
      success: false,
      message: "মাসিক আর্থিক রিপোর্ট লোড করতে সমস্যা হয়েছে।",
    });
  }
}

// Helper: build query matching all finance transactions linked to a given user profile
function buildUserFinanceQuery({ userId, email, teacherId, studentId }) {
  const orConditions = [];
  if (userId) {
    orConditions.push({ recipientUserId: String(userId) });
  }
  if (email) {
    const cleanEmail = String(email).toLowerCase().trim();
    orConditions.push({ recipientEmail: cleanEmail });
    orConditions.push({
      recipientEmail: { $regex: `^${escapeRegex(cleanEmail)}$`, $options: "i" },
    });
  }
  if (teacherId) {
    orConditions.push({ teacherId: String(teacherId).trim() });
  }
  if (studentId) {
    orConditions.push({ studentId: String(studentId).trim() });
  }
  return orConditions;
}

// Authenticated Teacher / Student own Finance History (GET /api/finance/my-history)
async function getMyFinanceHistory(req, res) {
  try {
    const actorId = req.user?.id ? String(req.user.id) : "";
    const actorEmail = req.user?.email ? String(req.user.email).toLowerCase().trim() : "";
    const actorRole = String(req.user?.role || "student").toLowerCase();

    const usersCol = getUsersCollection();
    const userOr = [];
    if (actorId && ObjectId.isValid(actorId)) userOr.push({ _id: new ObjectId(actorId) });
    if (actorEmail) userOr.push({ email: actorEmail });

    const userDoc =
      userOr.length > 0
        ? await usersCol.findOne(
            { $or: userOr },
            { projection: { password: 0, passwordHash: 0 } }
          )
        : null;

    const resolvedId = userDoc ? String(userDoc._id) : actorId;
    const resolvedEmail = userDoc?.email ? String(userDoc.email).toLowerCase().trim() : actorEmail;
    const resolvedRole = String(userDoc?.role || actorRole).toLowerCase();
    const teacherId = userDoc?.teacherId || "";
    const studentId = userDoc?.studentId || "";

    const orConditions = buildUserFinanceQuery({
      userId: resolvedId,
      email: resolvedEmail,
      teacherId,
      studentId,
    });

    let transactions = [];
    if (orConditions.length > 0) {
      const txCol = getTransactionsCollection();
      transactions = await txCol
        .find({ $or: orConditions })
        .sort({ date: -1, createdAt: -1 })
        .toArray();
    }

    // For students: also include any approved enrollments with paidAmount not yet present in finance_transactions
    if (resolvedRole === "student" && (resolvedId || resolvedEmail)) {
      try {
        const enrollOr = [];
        if (resolvedId) enrollOr.push({ userId: resolvedId });
        if (resolvedEmail) enrollOr.push({ userEmail: resolvedEmail });
        const paidEnrollments = await getCourseEnrollmentsCollection()
          .find(
            { $or: enrollOr, paidAmount: { $gt: 0 } },
            { projection: { passwordHash: 0 } }
          )
          .sort({ appliedAt: -1 })
          .toArray();

        const existingEnrollmentIds = new Set(
          transactions.map((t) => String(t.enrollmentId || "")).filter(Boolean)
        );
        const existingTxns = new Set(
          transactions.map((t) => String(t.transactionId || t.reference || "").toLowerCase()).filter(Boolean)
        );

        for (const enr of paidEnrollments) {
          const enrIdStr = String(enr._id);
          const txnLower = String(enr.transactionId || "").toLowerCase();
          if (existingEnrollmentIds.has(enrIdStr) || (txnLower && existingTxns.has(txnLower))) {
            continue;
          }
          transactions.push({
            _id: `enr-${enrIdStr}`,
            voucherNo: enr.status === "approved" ? `ENR-${enr.studentId || "STD"}` : "অপেক্ষমাণ",
            type: "income",
            categoryName: "কোর্স ভর্তি ফি (Course Enrollment)",
            amount: Number(enr.paidAmount) || 0,
            currency: enr.currency || "BDT",
            date: enr.paymentDate || (enr.appliedAt ? new Date(enr.appliedAt).toISOString().split("T")[0] : ""),
            paymentMethod: enr.paymentMethod || "ম্যানুয়াল পেমেন্ট",
            reference: enr.transactionId || "",
            transactionId: enr.transactionId || "",
            senderNumber: enr.senderNumber || "",
            courseTitle: enr.courseTitle || "",
            status: enr.status || "pending",
            note: `${enr.courseTitle || "কোর্স"} — ভর্তি আবেদন (${enr.status === "approved" ? "অনুমোদিত" : enr.status === "rejected" ? "বাতিল" : "অনুমোদনের অপেক্ষায়"})`,
            createdAt: enr.appliedAt || new Date(),
          });
        }
      } catch (enrErr) {
        console.warn("Student enrollment finance merge warning:", enrErr?.message || enrErr);
      }
    }

    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") totalIncome += amt;
      else if (tx.type === "expense") totalExpense += amt;
    }

    return res.json({
      success: true,
      role: resolvedRole,
      user: userDoc
        ? {
            _id: String(userDoc._id),
            name: userDoc.name,
            email: userDoc.email,
            role: resolvedRole,
            teacherId: teacherId || null,
            studentId: studentId || null,
            department: userDoc.department || "",
          }
        : null,
      summary: {
        totalIncome,
        totalExpense,
        totalAmount: resolvedRole === "teacher" ? totalExpense : totalIncome,
        count: transactions.length,
      },
      transactions: transactions.map((tx) => ({ ...tx, _id: String(tx._id) })),
    });
  } catch (err) {
    console.error("getMyFinanceHistory error:", err);
    return res.status(500).json({
      success: false,
      message: "আর্থিক ইতিহাস লোড করতে সমস্যা হয়েছে।",
      transactions: [],
    });
  }
}

// Admin lookup of a specific Teacher or Student's Finance History (GET /api/finance/user-history/:userId)
async function getUserFinanceHistory(req, res) {
  try {
    const rawId = decodeURIComponent(String(req.params?.userId || "")).trim();
    const qEmail = String(req.query?.email || "").toLowerCase().trim();
    const qTeacherId = String(req.query?.teacherId || "").trim();
    const qStudentId = String(req.query?.studentId || "").trim();

    const usersCol = getUsersCollection();
    const findUserOr = [];
    if (rawId && rawId !== "lookup") {
      if (ObjectId.isValid(rawId)) findUserOr.push({ _id: new ObjectId(rawId) });
      if (rawId.includes("@")) findUserOr.push({ email: rawId.toLowerCase() });
      findUserOr.push({ teacherId: rawId });
      findUserOr.push({ studentId: rawId });
    }
    if (qEmail) findUserOr.push({ email: qEmail });
    if (qTeacherId) findUserOr.push({ teacherId: qTeacherId });
    if (qStudentId) findUserOr.push({ studentId: qStudentId });

    const userDoc =
      findUserOr.length > 0
        ? await usersCol.findOne(
            { $or: findUserOr },
            { projection: { password: 0, passwordHash: 0 } }
          )
        : null;

    const resolvedId = userDoc ? String(userDoc._id) : rawId !== "lookup" ? rawId : "";
    const resolvedEmail = userDoc?.email ? String(userDoc.email).toLowerCase().trim() : qEmail;
    const resolvedTeacherId = userDoc?.teacherId || qTeacherId;
    const resolvedStudentId = userDoc?.studentId || qStudentId;

    const orConditions = buildUserFinanceQuery({
      userId: resolvedId,
      email: resolvedEmail,
      teacherId: resolvedTeacherId,
      studentId: resolvedStudentId,
    });

    let transactions = [];
    if (orConditions.length > 0) {
      transactions = await getTransactionsCollection()
        .find({ $or: orConditions })
        .sort({ date: -1, createdAt: -1 })
        .toArray();
    }

    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") totalIncome += amt;
      else if (tx.type === "expense") totalExpense += amt;
    }

    return res.json({
      success: true,
      user: userDoc
        ? {
            _id: String(userDoc._id),
            name: userDoc.name,
            email: userDoc.email,
            role: userDoc.role,
            teacherId: userDoc.teacherId || null,
            studentId: userDoc.studentId || null,
          }
        : null,
      summary: {
        totalIncome,
        totalExpense,
        count: transactions.length,
      },
      transactions: transactions.map((tx) => ({ ...tx, _id: String(tx._id) })),
    });
  } catch (err) {
    console.error("getUserFinanceHistory error:", err);
    return res.status(500).json({
      success: false,
      message: "ব্যবহারকারীর আর্থিক ইতিহাস লোড করতে সমস্যা হয়েছে।",
      transactions: [],
    });
  }
}

// Delete Transaction
async function deleteTransaction(req, res) {
  try {
    const { id } = req.params;
    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    await getTransactionsCollection().deleteOne(filter);
    res.json({ success: true, message: "লেনদেন মুছে ফেলা হয়েছে।" });
  } catch (err) {
    console.error("deleteTransaction error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  lookupTeacher,
  getTransactions,
  createTransaction,
  getMonthlyReport,
  getMyFinanceHistory,
  getUserFinanceHistory,
  deleteTransaction,
};
