const express = require("express");
const router = express.Router();
const teacherLeavesController = require("../controllers/teacherLeaves.controller");

router.get("/", teacherLeavesController.getLeaves);
router.post("/", teacherLeavesController.submitLeave);
router.patch("/:id", teacherLeavesController.reviewLeave);

module.exports = router;
