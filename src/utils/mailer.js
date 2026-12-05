const nodemailer = require("nodemailer");
const { BRANDING } = require("../config/branding");

const INSTITUTE_NAME_BN = BRANDING.nameBn;
const INSTITUTE_NAME_EN = BRANDING.nameEn;
const INSTITUTE_SHORT_BN = BRANDING.shortBn;
const CONTACT_EMAIL = BRANDING.contactEmail;
const CONTACT_WHATSAPP = BRANDING.contactWhatsapp;

function getSmtpConfig() {
  const host = String(process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT) || 465;
  const user = String(process.env.SMTP_USER || "").trim();
  // Strip accidental spaces copied from Google App Passwords (e.g., "abcd efgh ijkl mnop")
  const pass = String(process.env.SMTP_PASS || "").replace(/\s+/g, "").trim();
  const fromAddress =
    String(process.env.SMTP_FROM || "").trim() ||
    (user ? `"${INSTITUTE_NAME_EN}" <${user}>` : `"${INSTITUTE_NAME_EN}" <${CONTACT_EMAIL}>`);

  return { host, port, user, pass, fromAddress };
}

function createTransporter() {
  const { host, port, user, pass } = getSmtpConfig();

  if (!user || !pass) {
    const err = new Error(
      "ইমেইল সার্ভার (SMTP_USER / SMTP_PASS) কনফিগার করা হয়নি। অনুগ্রহ করে সার্ভারের .env ফাইল যাচাই করুন।"
    );
    err.code = "SMTP_NOT_CONFIGURED";
    throw err;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

async function verifySmtpConnection() {
  const transporter = createTransporter();
  await transporter.verify();
  return { success: true };
}

function buildOtpHtml({ title, greeting, bodyText, otp, expiryText }) {
  return `
    <!DOCTYPE html>
    <html lang="bn">
    <head>
      <meta charset="utf-8">
      <title>${title}</title>
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f9; margin: 0; padding: 20px; color: #1e293b; }
        .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #90CAF9; box-shadow: 0 4px 12px rgba(13, 71, 161, 0.08); }
        .header { background: #0D47A1; color: #ffffff; padding: 28px 24px; text-align: center; }
        .header h1 { margin: 0; font-size: 19px; font-weight: 800; }
        .header p { margin: 6px 0 0 0; font-size: 12px; color: #90CAF9; }
        .content { padding: 28px 24px; }
        .otp-box { background: #E3F2FD; border: 2px dashed #2196F3; border-radius: 12px; padding: 18px; text-align: center; margin: 20px 0; }
        .otp-code { font-size: 34px; font-weight: 900; letter-spacing: 8px; color: #0D47A1; margin: 0; }
        .otp-sub { font-size: 12px; color: #1976D2; font-weight: 600; margin-top: 8px; }
        .footer { background: #F8FAFC; padding: 16px 24px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>${INSTITUTE_NAME_BN}</h1>
          <p>${INSTITUTE_NAME_EN}</p>
        </div>
        <div class="content">
          <p style="font-size:15px; font-weight:600; margin-bottom:12px;">${greeting}</p>
          <p style="font-size:14px; line-height:1.6; color:#475569;">${bodyText}</p>
          <div class="otp-box">
            <p class="otp-code">${otp}</p>
            <p class="otp-sub">${expiryText}</p>
          </div>
          <p style="font-size:12px; color:#64748b;">এই কোডটি কারও সাথে শেয়ার করবেন না।</p>
        </div>
        <div class="footer">
          <p>© ${new Date().getFullYear()} ${INSTITUTE_NAME_BN}। সর্বস্বত্ব সংরক্ষিত।</p>
          <p>ইমেইল: ${CONTACT_EMAIL} | হোয়াটসঅ্যাপ: ${CONTACT_WHATSAPP}</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

async function sendRealMail({ toEmail, subject, html, text, label }) {
  const { fromAddress } = getSmtpConfig();
  const transporter = createTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      html,
      text,
    });
    return { success: true, simulated: false, messageId: info.messageId };
  } catch (error) {
    console.error(`[EXPRESS MAILER ERROR] (${label}) to ${toEmail}:`, {
      code: error?.code,
      responseCode: error?.responseCode,
      command: error?.command,
      response: error?.response,
      message: error?.message,
    });
    throw error;
  }
}

async function sendOtpEmail({ toEmail, otp, userName }) {
  const html = buildOtpHtml({
    title: "ইমেইল পরিবর্তনের ভেরিফিকেশন কোড",
    greeting: `আসসালামু আলাইকুম ${userName || "সম্মানিত ব্যবহারকারী"},`,
    bodyText:
      "আপনার অ্যাকাউন্টের ইমেইল ঠিকানা পরিবর্তনের জন্য একটি অনুরোধ গ্রহণ করা হয়েছে। ইমেইল পরিবর্তন নিশ্চিত করতে নিচের ৬ ডিজিটের ওটিপি (OTP) কোডটি ব্যবহার করুন:",
    otp,
    expiryText: "এই কোডটি পরবর্তী ১৫ মিনিটের জন্য কার্যকর থাকবে",
  });
  return sendRealMail({
    toEmail,
    subject: `[${INSTITUTE_SHORT_BN}] আপনার ভেরিফিকেশন কোড: ${otp}`,
    html,
    text: `[${INSTITUTE_NAME_EN} / ${INSTITUTE_NAME_BN}] আপনার ইমেইল পরিবর্তনের ভেরিফিকেশন কোড (OTP): ${otp} (মেয়াদ: ১৫ মিনিট)। যোগাযোগ: ${CONTACT_EMAIL}`,
    label: "Email Change OTP",
  });
}

async function sendPasswordResetEmail({ toEmail, otp, userName }) {
  const html = buildOtpHtml({
    title: "পাসওয়ার্ড রিসেট ভেরিফিকেশন কোড",
    greeting: `আসসালামু আলাইকুম ${userName || "সম্মানিত ব্যবহারকারী"},`,
    bodyText:
      "আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার জন্য অনুরোধ করা হয়েছে। নিচের ৬ ডিজিটের কোডটি ব্যবহার করে নতুন পাসওয়ার্ড সেট করুন:",
    otp,
    expiryText: "মেয়াদ: ১৫ মিনিট",
  });
  return sendRealMail({
    toEmail,
    subject: `[${INSTITUTE_SHORT_BN}] পাসওয়ার্ড রিসেট কোড: ${otp}`,
    html,
    text: `[${INSTITUTE_NAME_EN} / ${INSTITUTE_NAME_BN}] আপনার পাসওয়ার্ড রিসেট ভেরিফিকেশন কোড (OTP): ${otp} (মেয়াদ: ১৫ মিনিট)। যোগাযোগ: ${CONTACT_EMAIL}`,
    label: "Password Reset OTP",
  });
}

async function sendEnrollmentOtpEmail({ toEmail, otp, userName, courseTitle }) {
  const html = buildOtpHtml({
    title: "কোর্স ভর্তি ইমেইল যাচাইকরণ কোড",
    greeting: `আসসালামু আলাইকুম ${userName || "সম্মানিত শিক্ষার্থী"},`,
    bodyText: `${
      courseTitle ? `<strong>${courseTitle}</strong> কোর্সে ` : ""
    }ভর্তি আবেদন সম্পন্ন করতে আপনার ইমেইল যাচাইয়ের জন্য নিচের ৬ ডিজিটের ওটিপি (OTP) কোডটি ব্যবহার করুন:`,
    otp,
    expiryText: "এই কোডটি পরবর্তী ১০ মিনিটের জন্য কার্যকর থাকবে",
  });
  return sendRealMail({
    toEmail,
    subject: `[${INSTITUTE_SHORT_BN}] কোর্স ভর্তি যাচাইকরণ কোড: ${otp}`,
    html,
    text: `[${INSTITUTE_NAME_EN} / ${INSTITUTE_NAME_BN}] আপনার কোর্স ভর্তি যাচাইকরণ কোড (OTP): ${otp} (মেয়াদ: ১০ মিনিট)। যোগাযোগ: ${CONTACT_EMAIL}`,
    label: "Enrollment OTP",
  });
}

async function sendRegisterOtpEmail({ toEmail, otp, userName }) {
  const html = buildOtpHtml({
    title: "নতুন অ্যাকাউন্ট নিবন্ধন যাচাইকরণ কোড",
    greeting: `আসসালামু আলাইকুম ${userName || "সম্মানিত শিক্ষার্থী"},`,
    bodyText:
      "নতুন অ্যাকাউন্ট নিবন্ধন সম্পন্ন করতে আপনার ইমেইল যাচাইয়ের জন্য নিচের ৬ ডিজিটের ওটিপি (OTP) কোডটি ব্যবহার করুন:",
    otp,
    expiryText: "এই কোডটি পরবর্তী ১০ মিনিটের জন্য কার্যকর থাকবে",
  });
  return sendRealMail({
    toEmail,
    subject: `[${INSTITUTE_SHORT_BN}] নিবন্ধন যাচাইকরণ কোড: ${otp}`,
    html,
    text: `[${INSTITUTE_NAME_EN} / ${INSTITUTE_NAME_BN}] আপনার নতুন অ্যাকাউন্ট নিবন্ধন যাচাইকরণ কোড (OTP): ${otp} (মেয়াদ: ১০ মিনিট)। যোগাযোগ: ${CONTACT_EMAIL}`,
    label: "Register OTP",
  });
}

async function sendTeacherApplicationOtpEmail({ toEmail, otp, userName }) {
  const html = buildOtpHtml({
    title: "শিক্ষক নিয়োগ আবেদন ইমেইল যাচাইকরণ কোড",
    greeting: `আসসালামু আলাইকুম ${userName || "সম্মানিত আবেদনকারী"},`,
    bodyText:
      "শিক্ষক নিয়োগ আবেদন সম্পন্ন করতে আপনার ইমেইল ঠিকানা যাচাইয়ের জন্য নিচের ৬ ডিজিটের ওটিপি (OTP) কোডটি ব্যবহার করুন:",
    otp,
    expiryText: "এই কোডটি পরবর্তী ১০ মিনিটের জন্য কার্যকর থাকবে",
  });
  return sendRealMail({
    toEmail,
    subject: `[${INSTITUTE_SHORT_BN}] শিক্ষক আবেদন যাচাইকরণ কোড: ${otp}`,
    html,
    text: `[${INSTITUTE_NAME_EN} / ${INSTITUTE_NAME_BN}] আপনার শিক্ষক আবেদন যাচাইকরণ কোড (OTP): ${otp} (মেয়াদ: ১০ মিনিট)। যোগাযোগ: ${CONTACT_EMAIL}`,
    label: "Teacher Application OTP",
  });
}

module.exports = {
  verifySmtpConnection,
  sendOtpEmail,
  sendPasswordResetEmail,
  sendEnrollmentOtpEmail,
  sendRegisterOtpEmail,
  sendTeacherApplicationOtpEmail,
};
