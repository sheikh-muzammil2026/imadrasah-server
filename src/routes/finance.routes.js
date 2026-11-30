const express = require("express");
const router = express.Router();
const {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getTransactions,
  createTransaction,
  deleteTransaction,
} = require("../controllers/finance.controller");
const { authenticate } = require("../middleware/auth.middleware");

// Categories
router.get("/categories", getCategories);
router.post("/categories", authenticate, createCategory);
router.patch("/categories/:id", authenticate, updateCategory);
router.delete("/categories/:id", authenticate, deleteCategory);

// Transactions
router.get("/transactions", getTransactions);
router.post("/transactions", authenticate, createTransaction);
router.delete("/transactions/:id", authenticate, deleteTransaction);

module.exports = router;
