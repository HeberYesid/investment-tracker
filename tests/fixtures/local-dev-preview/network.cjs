const page = /^\/(?:trades(?:\/new|\/[0-9a-f-]{36}\/edit)?|import|avanzado|settings\/members|login|auth\/error)?\/?$/i;
const asset = /^\/(?:_next\/static\/(?:[\w./\[\]()+@-]|%5[bd])+|__nextjs_font\/geist(?:-mono)?-latin(?:-ext)?\.woff2|favicon\.ico)$/i;
const api = /^\/api\/v1\/(?:dashboard\/(?:aggregate|summary|snapshot|distribution|returns|evolution)|trades|imports\/history|portfolio\/members|fx\/latest|market-data\/sync-status)$/;

function appMayRead(method, pathname) {
  return (method === "GET" || method === "HEAD") && !pathname.split("/").some((part) => part === ".." || part === ".")
    && (page.test(pathname) || asset.test(pathname) || api.test(pathname));
}

function appMayUpgrade(pathname) {
  return pathname === "/_next/hmr";
}

module.exports = { appMayRead, appMayUpgrade };
