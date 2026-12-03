/** Size limits of the review API (M7), shared by client and server without pulling in zod. */

/** bytes. The derived summary is a few KB; anything bigger is not a summary. */
export const MAX_REVIEW_BODY_BYTES = 64 * 1024;
/** bytes. Opt-in copy of the original .FIT file (a full-distance race at 1 s is ~2–5 MB). */
export const MAX_FIT_UPLOAD_BYTES = 10 * 1024 * 1024;
/** bytes. Larger files are not decoded in the browser. */
export const MAX_FIT_DECODE_BYTES = 50 * 1024 * 1024;
/** count. Opt-in originals kept per race (one triathlon file, or separate swim/bike/run files). */
export const MAX_FIT_FILES = 3;
