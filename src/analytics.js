// Page-view tracking for my sites. Copy this file into a site (e.g. src/analytics.ts)
// and call `startAnalytics("<site-id>")` once in main.tsx.
//
// Sends to my own Cloudflare Worker. No cookies, no third-party script, no IP stored.
// The site id must be listed in SITES in sites/analytics/collector/wrangler.jsonc.
const ENDPOINT = "https://ahmedk-analytics.ahmedk-site-analytics.workers.dev/collect";
function send(body) {
    const data = JSON.stringify(body);
    // text/plain keeps this a "simple" CORS request: no preflight, works with sendBeacon.
    const blob = new Blob([data], { type: "text/plain" });
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob))
        return;
    fetch(ENDPOINT, { method: "POST", body: data, keepalive: true, mode: "cors", headers: { "Content-Type": "text/plain" } }).catch(() => { });
}
function randomId() {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
export function startAnalytics(site) {
    if (typeof window === "undefined")
        return;
    const host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local"))
        return;
    let viewId = "";
    let visibleSince = 0;
    let visibleMs = 0;
    let lastPath = "";
    const flush = () => {
        if (!viewId)
            return;
        if (visibleSince)
            visibleMs += Date.now() - visibleSince;
        visibleSince = document.visibilityState === "visible" ? Date.now() : 0;
        send({ t: "leave", site, id: viewId, ms: visibleMs });
    };
    const view = () => {
        // Hash routes ("#/about") are pages; plain anchors ("#section") are not.
        const path = location.pathname + (location.hash.startsWith("#/") ? location.hash : "");
        if (path === lastPath)
            return;
        if (viewId)
            flush();
        lastPath = path;
        viewId = randomId();
        visibleMs = 0;
        visibleSince = document.visibilityState === "visible" ? Date.now() : 0;
        const q = new URLSearchParams(location.search);
        send({
            t: "view",
            site,
            id: viewId,
            path,
            title: document.title,
            // Only an external referrer is useful; same-page reloads report nothing.
            ref: document.referrer && !document.referrer.startsWith(location.origin + location.pathname) ? document.referrer : undefined,
            utm: { source: q.get("utm_source") || q.get("ref") || undefined, medium: q.get("utm_medium") || undefined, campaign: q.get("utm_campaign") || undefined },
            lang: navigator.language,
            screen: `${screen.width}x${screen.height}`,
        });
    };
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden")
            flush();
        else
            visibleSince = Date.now();
    });
    window.addEventListener("pagehide", flush);
    // Single-page apps: count route changes as page views.
    const push = history.pushState;
    history.pushState = function (...args) {
        push.apply(this, args);
        view();
    };
    window.addEventListener("popstate", view);
    window.addEventListener("hashchange", view);
    view();
}
