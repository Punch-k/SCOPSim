/* SCOPSim cookie consent. Google Analytics runs in Consent Mode: analytics cookies start "denied" for visitors in
   the EEA, the UK and Switzerland (set in each page's gtag snippet) and "granted" elsewhere; ad storage is always
   denied. Visitors whose time zone is in Europe see this banner once; everyone can reopen it with
   window.scopsimCookies() (the "Cookie settings" link). The choice is kept in localStorage. */
(function () {
  var KEY = "scopsimConsent";
  function set(v) {
    try { localStorage.setItem(KEY, v); } catch (e) {}
    if (window.gtag) window.gtag("consent", "update", { analytics_storage: v });
    var b = document.getElementById("sc-consent"); if (b) b.remove();
  }
  function show() {
    if (document.getElementById("sc-consent")) return;
    var cur = null; try { cur = localStorage.getItem(KEY); } catch (e) {}
    var d = document.createElement("div");
    d.id = "sc-consent"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Cookie settings");
    d.style.cssText = "position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:760px;margin:0 auto;background:#0B1020;color:#E2E8F0;" +
      "border-radius:12px;padding:14px 18px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;font:14px/1.5 Inter,system-ui,sans-serif;box-shadow:0 20px 50px -20px rgba(0,0,0,.6)";
    var base = location.pathname.indexOf("/play/") >= 0 ? "../" : "";
    d.innerHTML = '<span style="flex:1 1 320px">SCOPSim uses Google Analytics cookies to understand how the site is used. No ads, and nothing is sold. ' +
      '<a href="' + base + 'privacy.html#analytics" style="color:#FDE047">Privacy policy</a>' + (cur ? ' <span style="color:#94A3B8">· current choice: ' + (cur === "granted" ? "accepted" : "declined") + '</span>' : "") + '</span>' +
      '<button type="button" data-c="denied" style="font:600 14px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:8px;border:1px solid #475569;background:transparent;color:#fff;cursor:pointer">Decline</button>' +
      '<button type="button" data-c="granted" style="font:600 14px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:8px;border:1px solid #163C8C;background:#163C8C;color:#fff;cursor:pointer">Accept</button>';
    d.addEventListener("click", function (e) { var c = e.target.getAttribute && e.target.getAttribute("data-c"); if (c) set(c); });
    document.body.appendChild(d);
  }
  window.scopsimCookies = show;
  function init() {
    var cur = null; try { cur = localStorage.getItem(KEY); } catch (e) {}
    var tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (!cur && /^(Europe|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe))/.test(tz)) show();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
