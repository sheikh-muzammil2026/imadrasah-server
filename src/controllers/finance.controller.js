const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const getCategoriesCollection = () => getDB().collection("finance_categories");
const getTransactionsCollection = () => getDB().collection("finance_transactions");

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
    const result = await getCategoriesCollection().updateOne(filter, { $set: updateFields });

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

// List Transactions
async function getTransactions(req, res) {
  try {
    const { type, categoryId, search, month, startDate, endDate } = req.query;
    const query = {};
    if (type && (type === "income" || type === "expense")) query.type = type;
    if (categoryId) query.categoryId = categoryId;
    if (month) {
      query.date = { $regex: `^${month}` };
    } else if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = startDate;
      if (endDate) query.date.$lte = endDate;
    }
    if (search) {
      query.$or = [
        { voucherNo: { $regex: search, $options: "i" } },
        { note: { $regex: search, $options: "i" } },
        { reference: { $regex: search, $options: "i" } },
        { categoryName: { $regex: search, $options: "i" } },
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
      transactions,
    });
  } catch (err) {
    console.error("getTransactions error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
  }
}

// Create Transaction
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
    } = req.body;

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ success: false, message: "সঠিক টাকার পরিমাণ দিন।" });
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
      currency,
      date: date || new Date().toISOString().split("T")[0],
      paymentMethod,
      reference: reference.trim(),
      note: note.trim(),
      paidTo: paidTo.trim(),
      receivedFrom: receivedFrom.trim(),
      createdBy: req.user?.name || req.user?.email || "অ্যাকাউন্ট্যান্ট",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await col.insertOne(newTx);
    res.json({
      success: true,
      message: `লেনদেন সফলভাবে সংরক্ষণ করা হয়েছে! ভাউচার নং: ${voucherNo}`,
      transaction: { ...newTx, _id: result.insertedId },
    });
  } catch (err) {
    console.error("createTransaction error:", err);
    res.status(500).json({ success: false, message: "সার্ভার এরর", error: err.message });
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
  getTransactions,
  createTransaction,
  deleteTransaction,
};
