/**
 * Video URL Validator & Embed Normalizer (YouTube + Facebook)
 */

function parseYouTubeVideoId(rawUrl) {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[A-Za-z0-9_-]{6,20}$/.test(vParam)) {
        return vParam;
      }

      const segments = parsed.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        ["embed", "shorts", "live", "v"].includes(segments[0])
      ) {
        const id = segments[1];
        return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function isFacebookVideoUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "fb.watch") {
      return parsed.pathname.split("/").filter(Boolean).length >= 1;
    }

    if (
      host === "facebook.com" ||
      host === "m.facebook.com" ||
      host === "web.facebook.com"
    ) {
      const pathLower = parsed.pathname.toLowerCase();
      if (
        pathLower.includes("/videos/") ||
        pathLower.includes("/reel/") ||
        pathLower.includes("/watch") ||
        pathLower.includes("/share/v/") ||
        pathLower.includes("/share/r/") ||
        pathLower.includes("/plugins/video.php") ||
        parsed.searchParams.has("v")
      ) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

function normalizeVideoUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, message: "ভিডিওর লিংক প্রদান করুন।" };
  }

  // 1. Check YouTube
  const ytId = parseYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      valid: true,
      provider: "youtube",
      sourceUrl: `https://www.youtube.com/watch?v=${ytId}`,
      embedUrl: `https://www.youtube.com/embed/${ytId}?rel=0`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      videoId: ytId,
    };
  }

  // 2. Check Facebook
  if (isFacebookVideoUrl(trimmed)) {
    let canonicalSource = trimmed;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.pathname.toLowerCase().includes("/plugins/video.php") &&
        parsed.searchParams.get("href")
      ) {
        canonicalSource = parsed.searchParams.get("href");
      }
    } catch {
      // Keep trimmed
    }

    return {
      valid: true,
      provider: "facebook",
      sourceUrl: canonicalSource,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
        canonicalSource
      )}&show_text=false&width=560`,
      thumbnailUrl: "",
      videoId: null,
    };
  }

  return {
    valid: false,
    message:
      "শুধুমাত্র বৈধ YouTube (youtube.com / youtu.be) অথবা Facebook ভিডিও লিংক গ্রহণযোগ্য।",
  };
}

module.exports = {
  parseYouTubeVideoId,
  isFacebookVideoUrl,
  normalizeVideoUrl,
};
