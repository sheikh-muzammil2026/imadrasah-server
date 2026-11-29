const crypto = require("crypto");

function getCloudinaryConfig() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();
  return {
    cloudName,
    apiKey,
    apiSecret,
    isConfigured: Boolean(cloudName && apiKey && apiSecret),
  };
}

/**
 * Generate a Cloudinary SHA-1 signature for signed REST API calls
 */
function signCloudinaryParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== "")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return crypto
    .createHash("sha1")
    .update(`${toSign}${apiSecret}`)
    .digest("hex");
}

/**
 * Upload a data URI or Buffer to Cloudinary
 * @param {object} options
 * @param {string} options.file - Data URI (e.g. data:image/jpeg;base64,...) or remote URL
 * @param {string} [options.folder="imadrasah/gallery"]
 * @param {"image"|"raw"|"auto"} [options.resourceType="image"]
 * @param {string} [options.publicId]
 */
async function uploadToCloudinary({
  file,
  folder = "imadrasah/gallery",
  resourceType = "image",
  publicId,
  accessMode,
}) {
  const { cloudName, apiKey, apiSecret, isConfigured } = getCloudinaryConfig();

  if (!isConfigured) {
    throw new Error(
      "Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured."
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signParams = { folder, timestamp };
  if (publicId) signParams.public_id = publicId;
  if (accessMode) signParams.access_mode = accessMode;

  const signature = signCloudinaryParams(signParams, apiSecret);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", apiKey);
  formData.append("timestamp", String(timestamp));
  formData.append("folder", folder);
  formData.append("signature", signature);
  if (publicId) formData.append("public_id", publicId);
  if (accessMode) formData.append("access_mode", accessMode);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName
  )}/${encodeURIComponent(resourceType)}/upload`;

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new Error(data?.error?.message || "Cloudinary upload failed.");
  }

  return {
    url: data.secure_url || data.url,
    publicId: data.public_id,
    width: data.width || null,
    height: data.height || null,
    format: data.format || null,
    bytes: data.bytes || null,
    resourceType: data.resource_type || resourceType,
  };
}

/**
 * Destroy an uploaded Cloudinary asset by publicId
 */
async function destroyFromCloudinary(publicId, resourceType = "image") {
  const { cloudName, apiKey, apiSecret, isConfigured } = getCloudinaryConfig();

  if (!isConfigured || !publicId) {
    return { skipped: true };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams(
    { public_id: publicId, timestamp },
    apiSecret
  );

  const formData = new FormData();
  formData.append("public_id", publicId);
  formData.append("api_key", apiKey);
  formData.append("timestamp", String(timestamp));
  formData.append("signature", signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName
  )}/${encodeURIComponent(resourceType)}/destroy`;

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  return data;
}

module.exports = {
  getCloudinaryConfig,
  signCloudinaryParams,
  uploadToCloudinary,
  destroyFromCloudinary,
};
