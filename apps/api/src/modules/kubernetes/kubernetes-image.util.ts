/**
 * Extracts the image tag from a container image reference.
 * Handles registry ports (e.g. `registry:5000/image:tag`) and digest
 * references (`image@sha256:...`). Returns the tag portion after the last
 * `:` that follows the last `/`, or `"unknown"` when no tag is present.
 */
export function extractImageTag(imageRef: string): string {
  // Strip any digest suffix (e.g. @sha256:..., @sha384:..., @sha512:...)
  const withoutDigest = imageRef.split("@")[0];
  // The tag is after the last ":" that comes after the last "/"
  const lastSlash = withoutDigest.lastIndexOf("/");
  const tagPortion =
    lastSlash >= 0 ? withoutDigest.substring(lastSlash) : withoutDigest;
  const colonIdx = tagPortion.lastIndexOf(":");
  if (colonIdx < 0) return "unknown";
  return tagPortion.substring(colonIdx + 1) || "unknown";
}
