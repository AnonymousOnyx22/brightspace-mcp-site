// Privacy-light analytics hook. Cookie-free, no identifiers, no personal data.
// Sends only an event name, the page path (no query string) and a short label
// to /api/event. Honors Do Not Track and Global Privacy Control.
// Events: page_view, install_copy, install_download, pro_click, pro_waitlist, pro_checkout.
(function () {
  var dnt = navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true;
  function send(event, label) {
    if (dnt) return;
    try {
      var body = JSON.stringify({ event: event, path: location.pathname, label: label || "" });
      if (navigator.sendBeacon) navigator.sendBeacon("/api/event", new Blob([body], { type: "application/json" }));
      else fetch("/api/event", { method: "POST", body: body, headers: { "content-type": "application/json" }, keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  window.smAnalytics = { track: send };
  send("page_view");

  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-copy], a[download], a[href$='.cmd'], a[href='/install.sh'], [data-track]") : null;
    if (!el) return;
    if (el.hasAttribute("data-track")) { send(el.getAttribute("data-track"), el.getAttribute("data-track-label") || ""); return; }
    if (el.hasAttribute("data-copy")) {
      var cmd = el.getAttribute("data-copy") || "";
      var pkg = (cmd.match(/([a-z0-9-]+-mcp)\b/) || [])[1] || (cmd.indexOf("install.sh") >= 0 ? "install.sh" : "copy");
      send("install_copy", pkg);
      return;
    }
    send("install_download", (el.getAttribute("href") || "").split("/").pop());
  }, true);

  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f || !f.getAttribute) return;
    if (f.getAttribute("name") === "pro-waitlist") send("pro_waitlist", (f.querySelector("[name=plan]") || {}).value || "");
    if ((f.getAttribute("action") || "") === "/api/checkout") send("pro_checkout", (f.querySelector("[name=plan]") || {}).value || "");
  }, true);
})();
