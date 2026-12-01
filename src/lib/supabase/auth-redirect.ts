const INTERNAL_ORIGIN = "https://internal.invalid";
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
const PATH_SEPARATOR = /[\\?#]/u;
const ENCODED_BYTE = /%[0-9a-f]{2}/iu;

export function safeRedirectPath(next: string | null): string {
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("#") || CONTROL.test(next)) {
    return "/";
  }

  const pathname = next.split("?", 1)[0];
  try {
    const url = new URL(next, INTERNAL_ORIGIN);
    if (url.origin !== INTERNAL_ORIGIN || url.pathname !== pathname) return "/";

    for (const segment of pathname.split("/")) {
      let decoded = segment;
      while (true) {
        if (decoded === "." || decoded === ".." || decoded.includes("/") || PATH_SEPARATOR.test(decoded) || CONTROL.test(decoded)) {
          return "/";
        }
        if (!ENCODED_BYTE.test(decoded)) break;
        decoded = decodeURIComponent(decoded);
      }
    }
    return next;
  } catch {
    return "/";
  }
}
