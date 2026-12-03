const dns = require("node:dns/promises");

const EMAIL_DOMAIN_TYPOS = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmali.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gimail.com": "gmail.com",
  "gemail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.om": "gmail.com",
  "gmail.org": "gmail.com",
  "gmail.net": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "hotmial.com": "hotmail.com",
  "outlok.com": "outlook.com",
};

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "10minutemail.com",
  "yopmail.com",
  "throwawaymail.com",
  "trashmail.com",
  "fakeinbox.com",
  "getnada.com",
  "maildrop.cc",
  "example.com",
  "test.com",
  "invalid.com",
  "fake.com",
]);

const KNOWN_VALID_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
]);

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const MX_CACHE = new Map();
const MX_CACHE_TTL_MS = 10 * 60 * 1000;

async function verifyEmailWithMx(rawEmail) {
  const normalized = String(rawEmail || "").trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return {
      isValid: false,
      normalized,
      message: "অনুগ্রহ করে একটি সঠিক ও বৈধ জিমেইল বা ইমেইল ঠিকানা দিন।",
    };
  }

  const [localPart, domain] = normalized.split("@");
  if (!localPart || !domain || localPart.includes("..") || domain.includes("..")) {
    return {
      isValid: false,
      normalized,
      message: "অনুগ্রহ করে একটি সঠিক ও বৈধ জিমেইল বা ইমেইল ঠিকানা দিন।",
    };
  }

  if (EMAIL_DOMAIN_TYPOS[domain]) {
    const suggestion = `${localPart}@${EMAIL_DOMAIN_TYPOS[domain]}`;
    return {
      isValid: false,
      normalized,
      message: `ইমেইল ডোমেইনে বানান ভুল আছে। আপনি কি "${suggestion}" লিখতে চেয়েছেন?`,
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      isValid: false,
      normalized,
      message: "অস্থায়ী বা ভুয়া ইমেইল গ্রহণযোগ্য নয়। অনুগ্রহ করে একটি বৈধ জিমেইল বা ইমেইল ঠিকানা দিন।",
    };
  }

  const cached = MX_CACHE.get(domain);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.hasMx
      ? { isValid: true, normalized, message: "বৈধ ডোমেইন হিসেবে নিশ্চিত করা হয়েছে" }
      : {
        isValid: false,
        normalized,
        message: "এই ইমেইল ডোমেইনটির কোনো বৈধ মেইল সার্ভার পাওয়া যায়নি।",
      };
  }

  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("TIMEOUT"), { code: "ETIMEOUT" })), 3500)),
    ]);
    const hasMx =
      Array.isArray(records) &&
      records.some((r) => r && typeof r.exchange === "string" && r.exchange.trim() !== "" && r.exchange.trim() !== ".");

    MX_CACHE.set(domain, { hasMx, expiresAt: Date.now() + MX_CACHE_TTL_MS });
    if (!hasMx) {
      return {
        isValid: false,
        normalized,
        message: "এই ইমেইল ডোমেইনটির কোনো বৈধ মেইল সার্ভার পাওয়া যায়নি।",
      };
    }
    return { isValid: true, normalized, message: "বৈধ ইমেইল ঠিকানা নিশ্চিত করা হয়েছে" };
  } catch (err) {
    const code = err && err.code;
    if (["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA", "NXDOMAIN"].includes(code)) {
      MX_CACHE.set(domain, { hasMx: false, expiresAt: Date.now() + MX_CACHE_TTL_MS });
      return {
        isValid: false,
        normalized,
        message: "এই ইমেইল ডোমেইনটির কোনো বৈধ মেইল সার্ভার পাওয়া যায়নি।",
      };
    }
    if (KNOWN_VALID_MAIL_DOMAINS.has(domain)) {
      return { isValid: true, normalized, message: "বৈধ ইমেইল ঠিকানা নিশ্চিত করা হয়েছে" };
    }
    return {
      isValid: false,
      normalized,
      message: "ইমেইল ডোমেইন যাচাই করা যায়নি। অনুগ্রহ করে একটি সক্রিয় জিমেইল/ইমেইল দিন।",
    };
  }
}

module.exports = { verifyEmailWithMx };
