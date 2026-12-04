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
  "gmail.cmo": "gmail.com",
  "gmail.ocm": "gmail.com",
  "gmail.org": "gmail.com",
  "gmail.net": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "yaoo.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outllook.com": "outlook.com",
  "outlook.con": "outlook.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
};

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "sharklasers.com",
  "10minutemail.com",
  "10minutemail.net",
  "yopmail.com",
  "yopmail.fr",
  "throwawaymail.com",
  "trashmail.com",
  "trashmail.net",
  "fakeinbox.com",
  "getnada.com",
  "nada.email",
  "maildrop.cc",
  "dispostable.com",
  "mintemail.com",
  "mohmal.com",
  "emailondeck.com",
  "burnermail.io",
  "mailnesia.com",
  "example.com",
  "example.org",
  "example.net",
  "invalid.com",
]);

const KNOWN_VALID_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "aol.com",
  "gmx.com",
  "yandex.com",
  "mail.com",
]);

// Standard RFC-compliant email format (allows 1+ valid chars before '@' and valid domain + TLD after '@')
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const MX_CACHE = new Map();
const MX_CACHE_TTL_MS = 10 * 60 * 1000;
const DNS_TIMEOUT_MS = 4000;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      const err = new Error("DNS_TIMEOUT");
      err.code = "ETIMEOUT";
      setTimeout(() => reject(err), ms);
    }),
  ]);
}

/**
 * Synchronous RFC-compliant email syntax, typo, and disposable domain check.
 * Allows any local part of 1–64 valid characters (no arbitrary minimum length).
 */
function validateEmailSyntax(rawEmail) {
  const normalized = String(rawEmail || "").trim().toLowerCase();

  if (!normalized) {
    return {
      isValid: false,
      normalized: "",
      domain: "",
      reason: "empty",
      suggestion: null,
      message: "অনুগ্রহ করে আপনার বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return {
      isValid: false,
      normalized,
      domain: "",
      reason: "format",
      suggestion: null,
      message: "অনুগ্রহ করে একটি সঠিক ও বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  const parts = normalized.split("@");
  if (parts.length !== 2) {
    return {
      isValid: false,
      normalized,
      domain: "",
      reason: "format",
      suggestion: null,
      message: "অনুগ্রহ করে একটি সঠিক ও বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  const [localPart, domain] = parts;

  if (
    !localPart ||
    localPart.length > 64 ||
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..") ||
    !domain ||
    domain.length > 253 ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.startsWith("-") ||
    domain.endsWith("-") ||
    domain.includes("..")
  ) {
    return {
      isValid: false,
      normalized,
      domain,
      reason: "format",
      suggestion: null,
      message: "অনুগ্রহ করে একটি সঠিক ও বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  const domainLabels = domain.split(".");
  const tld = domainLabels[domainLabels.length - 1];
  if (
    domainLabels.length < 2 ||
    domainLabels.some((lbl) => !lbl || lbl.length > 63 || lbl.startsWith("-") || lbl.endsWith("-")) ||
    !/^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/.test(tld)
  ) {
    return {
      isValid: false,
      normalized,
      domain,
      reason: "domain",
      suggestion: null,
      message: "ইমেইল ডোমেইনটি সঠিক নয়। অনুগ্রহ করে একটি বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  if (EMAIL_DOMAIN_TYPOS[domain]) {
    const suggestion = `${localPart}@${EMAIL_DOMAIN_TYPOS[domain]}`;
    return {
      isValid: false,
      normalized,
      domain,
      reason: "typo",
      suggestion,
      message: `ইমেইল ডোমেইনে বানান ভুল আছে। আপনি কি "${suggestion}" লিখতে চেয়েছেন?`,
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      isValid: false,
      normalized,
      domain,
      reason: "disposable",
      suggestion: null,
      message: "অস্থায়ী বা ভুয়া ইমেইল গ্রহণযোগ্য নয়। অনুগ্রহ করে একটি বৈধ ইমেইল ঠিকানা দিন।",
    };
  }

  return {
    isValid: true,
    normalized,
    domain,
    reason: "valid",
    suggestion: null,
    message: "বৈধ ইমেইল ঠিকানা নিশ্চিত করা হয়েছে",
  };
}

/**
 * Check whether a domain can accept mail (MX record, or RFC 5321 A/AAAA fallback).
 * Fails open on transient DNS/network errors so genuine custom domains are never falsely rejected.
 */
async function checkDomainDeliverability(domain) {
  if (KNOWN_VALID_MAIL_DOMAINS.has(domain)) {
    return { deliverable: true, code: "KNOWN_PROVIDER" };
  }

  const cached = MX_CACHE.get(domain);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  try {
    const records = await withTimeout(dns.resolveMx(domain), DNS_TIMEOUT_MS);
    const hasMx =
      Array.isArray(records) &&
      records.some(
        (r) => r && typeof r.exchange === "string" && r.exchange.trim() !== "" && r.exchange.trim() !== "."
      );

    if (hasMx) {
      const result = { deliverable: true, code: "MX_OK" };
      MX_CACHE.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
      return result;
    }
  } catch (err) {
    const code = err && err.code;
    // Only treat NXDOMAIN / ENOTFOUND as potentially non-existent; transient errors fail open below
    if (!["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA", "NXDOMAIN"].includes(code)) {
      return { deliverable: true, code: `DNS_FALLBACK_${code || "ERROR"}` };
    }
  }

  // RFC 5321 fallback: domains without explicit MX records may accept mail via A or AAAA records
  try {
    const aRecords = await withTimeout(dns.resolve4(domain), DNS_TIMEOUT_MS);
    if (Array.isArray(aRecords) && aRecords.length > 0) {
      const result = { deliverable: true, code: "A_RECORD_OK" };
      MX_CACHE.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
      return result;
    }
  } catch (err) {
    const code = err && err.code;
    if (!["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA", "NXDOMAIN"].includes(code)) {
      return { deliverable: true, code: `DNS_FALLBACK_${code || "ERROR"}` };
    }
  }

  try {
    const aaaaRecords = await withTimeout(dns.resolve6(domain), DNS_TIMEOUT_MS);
    if (Array.isArray(aaaaRecords) && aaaaRecords.length > 0) {
      const result = { deliverable: true, code: "AAAA_RECORD_OK" };
      MX_CACHE.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
      return result;
    }
  } catch (err) {
    const code = err && err.code;
    if (!["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA", "NXDOMAIN"].includes(code)) {
      return { deliverable: true, code: `DNS_FALLBACK_${code || "ERROR"}` };
    }
  }

  // All three lookups (MX, A, AAAA) definitively reported domain not found / no records
  const result = { deliverable: false, code: "NO_DNS_RECORDS" };
  MX_CACHE.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
  return result;
}

/**
 * Full server-side email verification (RFC syntax + typo/disposable + non-blocking DNS check).
 */
async function verifyEmailWithMx(rawEmail) {
  const syntax = validateEmailSyntax(rawEmail);
  if (!syntax.isValid) {
    return syntax;
  }

  const dnsCheck = await checkDomainDeliverability(syntax.domain);
  if (!dnsCheck.deliverable) {
    return {
      isValid: false,
      normalized: syntax.normalized,
      domain: syntax.domain,
      reason: "mx_invalid",
      suggestion: null,
      message: "এই ইমেইল ডোমেইনটির কোনো সক্রিয় মেইল সার্ভার পাওয়া যায়নি। অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।",
    };
  }

  return {
    isValid: true,
    normalized: syntax.normalized,
    domain: syntax.domain,
    reason: "verified",
    suggestion: null,
    message: "বৈধ ইমেইল ঠিকানা নিশ্চিত করা হয়েছে",
  };
}

module.exports = {
  validateEmailSyntax,
  verifyEmailWithMx,
};
