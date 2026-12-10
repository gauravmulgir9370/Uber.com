// Links that come from the database (owner-uploaded document URLs, review photo URLs) are untrusted.
// Only normal web links and site-relative paths may be opened; anything else (javascript:, data:, ...) becomes "#".
export const safeHref = (url) => (/^(https?:\/\/|\/(?!\/))/i.test(String(url || "")) ? url : "#");
