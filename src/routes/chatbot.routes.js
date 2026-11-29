const express = require("express");
const router = express.Router();
const { handleChat } = require("../controllers/chatbot.controller");

// Public rate-limited institutional AI chatbot endpoint
router.post("/", handleChat);

module.exports = router;
