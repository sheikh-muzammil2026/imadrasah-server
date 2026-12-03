const express = require("express");
const router = express.Router();
const { getUsersCollection } = require("../config/db");
const { hashPassword, verifyPassword } = require("../utils/auth");
const { verifyEmailWithMx } = require("../utils/emailVerify");
const { ObjectId } = require("mongodb");

/**
 * POST /api/auth/register
 * Registers user into MongoDB 'users' collection with hashed password
 */
router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role, image } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "নাম, ইমেইল এবং পাসওয়ার্ড আবশ্যক।",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।",
      });
    }

    const usersCollection = getUsersCollection();
    const normalizedEmail = email.toLowerCase().trim();

    // Check duplicate email
    const existingUser = await usersCollection.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "এই ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি করা আছে।",
      });
    }

    // Hash password & insert into 'users' collection
    const hashedPassword = hashPassword(password);
    const newUser = {
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: role || "student",
      image: image ? String(image).trim() : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await usersCollection.insertOne(newUser);

    return res.status(201).json({
      success: true,
      message: "নিবন্ধন সফলভাবে সম্পন্ন হয়েছে!",
      user: {
        id: result.insertedId,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        image: newUser.image,
      },
    });
  } catch (error) {
    console.error("Registration error:", error);
    return res.status(500).json({
      success: false,
      message: "নিবন্ধন সম্পন্ন করতে ব্যর্থ হয়েছে। দয়া করে আবার চেষ্টা করুন।",
      error: error.message,
    });
  }
});

/**
 * POST /api/auth/login
 * Authenticates user from MongoDB 'users' collection
 */
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "দয়া করে ইমেইল ও পাসওয়ার্ড প্রদান করুন।",
      });
    }

    const emailCheck = await verifyEmailWithMx(email);
    if (!emailCheck.isValid) {
      return res.status(400).json({
        success: false,
        message:
          emailCheck.message ||
          "অনুগ্রহ করে একটি সঠিক ও বৈধ জিমেইল/ইমেইল ঠিকানা দিন।",
      });
    }

    const usersCollection = getUsersCollection();
    const normalizedEmail = emailCheck.normalized;

    const user = await usersCollection.findOne({ email: normalizedEmail });
    if (!user || !verifyPassword(password, user.password)) {
      return res.status(401).json({
        success: false,
        message: "ভুল ইমেইল বা পাসওয়ার্ড। দয়া করে আবার চেষ্টা করুন।",
      });
    }

    return res.status(200).json({
      success: true,
      message: "লগইন সফল হয়েছে!",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || "student",
        studentId: user.studentId || null,
        teacherId: user.teacherId || null,
        image: user.image || null,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      success: false,
      message: "লগইন করতে ব্যর্থ হয়েছে। সার্ভার এরর।",
      error: error.message,
    });
  }
});

// Role verification endpoint
router.get("/me/:email", async (req, res) => {
  try {
    const usersCollection = getUsersCollection();
    const { email } = req.params;
    const user = await usersCollection.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || "student",
        studentId: user.studentId || null,
        teacherId: user.teacherId || null,
        image: user.image || null,
      },
    });
  } catch (error) {
    console.error("Error fetching user:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
});

// Profile endpoints
router.get("/profile", async (req, res) => {
  try {
    const usersCollection = getUsersCollection();
    const { email } = req.query;
    if (!email) {
      return res.status(400).json({ success: false, message: "Email required" });
    }
    const user = await usersCollection.findOne(
      { email: email.toLowerCase().trim() },
      { projection: { password: 0 } }
    );
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    return res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || "student",
        studentId: user.studentId || null,
        teacherId: user.teacherId || null,
        image: user.image || null,
        phone: user.phone || "",
        bio: user.bio || "",
        designation: user.designation || "",
        address: user.address || "",
        gender: user.gender || "",
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    console.error("GET /profile error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put("/profile", async (req, res) => {
  try {
    const usersCollection = getUsersCollection();
    const { email, name, phone, bio, designation, address, gender, image } = req.body || {};
    if (!email) {
      return res.status(400).json({ success: false, message: "Email required" });
    }
    const normalizedEmail = email.toLowerCase().trim();
    const updateFields = { updatedAt: new Date() };
    if (name !== undefined) updateFields.name = String(name).trim();
    if (phone !== undefined) updateFields.phone = String(phone).trim();
    if (bio !== undefined) updateFields.bio = String(bio).trim();
    if (designation !== undefined) updateFields.designation = String(designation).trim();
    if (address !== undefined) updateFields.address = String(address).trim();
    if (gender !== undefined) updateFields.gender = String(gender).trim();
    if (image !== undefined) updateFields.image = image ? String(image).trim() : null;

    await usersCollection.updateOne({ email: normalizedEmail }, { $set: updateFields });
    const updated = await usersCollection.findOne(
      { email: normalizedEmail },
      { projection: { password: 0 } }
    );
    return res.json({
      success: true,
      message: "Profile updated successfully",
      user: {
        id: updated._id,
        name: updated.name,
        email: updated.email,
        role: updated.role || "student",
        studentId: updated.studentId || null,
        teacherId: updated.teacherId || null,
        image: updated.image || null,
        phone: updated.phone || "",
        bio: updated.bio || "",
        designation: updated.designation || "",
        address: updated.address || "",
        gender: updated.gender || "",
      },
    });
  } catch (error) {
    console.error("PUT /profile error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post("/change-password", async (req, res) => {
  try {
    const usersCollection = getUsersCollection();
    const { email, currentPassword, newPassword } = req.body || {};
    if (!email || !currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: "সকল তথ্য আবশ্যক।" });
    }
    const normalizedEmail = email.toLowerCase().trim();
    const user = await usersCollection.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: "ব্যবহারকারী পাওয়া যায়নি।" });
    }
    if (!verifyPassword(currentPassword, user.password)) {
      return res.status(400).json({ success: false, message: "বর্তমান পাসওয়ার্ডটি সঠিক নয়।" });
    }
    const hashed = hashPassword(newPassword);
    await usersCollection.updateOne(
      { email: normalizedEmail },
      { $set: { password: hashed, updatedAt: new Date() } }
    );
    return res.json({ success: true, message: "পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে!" });
  } catch (error) {
    console.error("POST /change-password error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
