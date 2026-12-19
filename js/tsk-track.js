/* Turkish Stars Kebab — site-wide tracking (8 Dec 2026).
   Google Ads AW-658839925 (same tag as the Wix site) and Meta Pixel 537420637930799 (same pixel as the Wix site).
   Conversions:
     - TSK - Online order placed  -> AW-658839925/6M_uCNTgu-8cEPWylLoC  (fired once per checkout on /order?placed=1)
     - TSK - Enquiry (contact form) -> AW-658839925/TILeCMm0vO8cEPWylLoC (fired on phone taps on /catering)
   Google Analytics 4: G-KH8EEYJ7GN (account Mustafa 103800233). Klaviyo on-site: PUi3Kv. */
/* Privacy (19 Dec 2026): Wix can append order, cart or checkout handles to the return URLs (/order?placed=1 etc.).
   Drop every query parameter that isn't on this list before Google, Meta or Klaviyo read the page address,
   so no order handle is ever sent to a third party or kept in history. */
(function () {
  try {
    // placed/cart may only be "1" and start a short word, so an ID can't ride along in them.
    var exact = { placed: /^1$/, cart: /^1$/, start: /^[a-z]{1,20}$/ };
    var keep = /^(utm_[a-z_]+|gclid|gbraid|wbraid|gad_source|gad_campaignid|fbclid|msclkid|ttclid)$/i;
    var uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    var src = new URLSearchParams(location.search), out = new URLSearchParams(), dropped = false;
    src.forEach(function (v, k) {
      var ok = exact[k] ? exact[k].test(v) : (keep.test(k) && !uuid.test(v));
      if (ok) out.append(k, v); else dropped = true;
    });
    if (dropped) {
      var q = out.toString();
      history.replaceState(history.state, "", location.pathname + (q ? "?" + q : "") + location.hash);
    }
  } catch (e) {}
})();

/* Clickjacking guard (scan #22, 19 Dec 2026): GitHub Pages can't send X-Frame-Options or CSP frame-ancestors,
   so if another site puts our page in a frame, hide it and try to break out to the real page. */
(function () {
  try {
    if (window.top !== window.self) {
      document.documentElement.style.visibility = "hidden";
      window.top.location.replace(window.self.location.href);
    }
  } catch (e) {
    document.documentElement.style.visibility = "hidden";
  }
})();

(function () {
  var AW = "AW-658839925";
  var ORDER_LABEL = "6M_uCNTgu-8cEPWylLoC";
  var LEAD_LABEL = "TILeCMm0vO8cEPWylLoC";
  var GA4 = "G-KH8EEYJ7GN"; // GA4 property "Turkish Stars Kebab - Website", stream "TSK website" (8 Dec 2026)
  var PIXEL = "537420637930799";

  /* Google tag */
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  window.gtag("js", new Date());
  window.gtag("config", AW);
  if (GA4) window.gtag("config", GA4);
  var gs = document.createElement("script");
  gs.async = true;
  gs.src = "https://www.googletagmanager.com/gtag/js?id=" + AW;
  document.head.appendChild(gs);

  /* Meta Pixel */
  if (!window.fbq) {
    var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!window._fbq) window._fbq = n;
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
    var fs = document.createElement("script");
    fs.async = true;
    fs.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(fs);
  }
  window.fbq("init", PIXEL);
  window.fbq("track", "PageView");

  /* Klaviyo on-site (company PUi3Kv, same account as the Wix site). Placed Order comes from the Wix–Klaviyo integration, not from here. */
  var KLAVIYO = "PUi3Kv";
  if (!window.klaviyo) {
    window._klOnsite = window._klOnsite || [];
    try {
      window.klaviyo = new Proxy({}, { get: function (n, i) {
        if (i === "push") return function () { window._klOnsite.push.apply(window._klOnsite, arguments); };
        return function () {
          var a = Array.prototype.slice.call(arguments), cb = typeof a[a.length - 1] === "function" ? a.pop() : undefined;
          return new Promise(function (res) { window._klOnsite.push([i].concat(a, [function (r) { if (cb) cb(r); res(r); }])); });
        };
      } });
    } catch (e) { window.klaviyo = []; window.klaviyo.push = function () { window._klOnsite.push.apply(window._klOnsite, arguments); }; }
  }
  var ks = document.createElement("script");
  ks.async = true;
  ks.src = "https://static.klaviyo.com/onsite/js/klaviyo.js?company_id=" + KLAVIYO;
  document.head.appendChild(ks);
  function k(ev, props) { try { window.klaviyo.push(["track", ev, props]); } catch (e) {} }

  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function g() { try { window.gtag.apply(null, arguments); } catch (e) {} }
  function f() { try { window.fbq.apply(null, arguments); } catch (e) {} }

  /* Events the pages call: tskTrack(name, data) */
  window.tskTrack = function (name, d) {
    d = d || {};
    if (name === "view_menu") {
      g("event", "view_item_list", { item_list_name: "Menu" });
      f("track", "ViewContent", { content_name: "Menu", content_type: "product_group" });
    } else if (name === "add_to_cart") {
      g("event", "add_to_cart", { currency: "NZD", value: d.value || 0, items: [{ item_name: d.name || "", price: d.value || 0, quantity: d.qty || 1 }] });
      f("track", "AddToCart", { content_name: d.name || "", value: d.value || 0, currency: "NZD" });
      k("Added to Cart", { $value: d.value || 0, AddedItemProductName: d.name || "", AddedItemQuantity: d.qty || 1 });
    } else if (name === "begin_checkout") {
      var id = "tsk-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
      store("tsk-pending-order", { id: id, value: d.value || 0, items: d.items || 0, ts: Date.now() });
      g("event", "begin_checkout", { currency: "NZD", value: d.value || 0 });
      f("track", "InitiateCheckout", { value: d.value || 0, currency: "NZD", num_items: d.items || 0 }, { eventID: id + "-ic" });
      k("Started Checkout", { $event_id: id, $value: d.value || 0, ItemCount: d.items || 0, CheckoutURL: "https://www.turkishstarskebab.nz/order" });
    } else if (name === "purchase") {
      var p = store("tsk-pending-order");
      var fresh = p && p.id && Date.now() - (p.ts || 0) < 6 * 3600 * 1000;
      var last = store("tsk-last-order-ts") || 0;
      // No checkout started on this browser since the last counted order: this is a reload of the confirmation page.
      if (!fresh && Date.now() - last < 6 * 3600 * 1000) return;
      var tid = fresh ? p.id : "tsk-nostore-" + new Date().toISOString().slice(0, 16);
      var done = store("tsk-orders-counted") || [];
      if (done.indexOf(tid) >= 0) return;
      store("tsk-last-order-ts", Date.now());
      var value = fresh ? p.value : 0;
      var conv = { send_to: AW + "/" + ORDER_LABEL, currency: "NZD", transaction_id: tid };
      if (value > 0) conv.value = value;
      g("event", "conversion", conv);
      g("event", "purchase", { transaction_id: tid, currency: "NZD", value: value });
      f("track", "Purchase", { value: value, currency: "NZD" }, { eventID: tid });
      done.push(tid); store("tsk-orders-counted", done.slice(-20));
      store("tsk-pending-order", null);
    } else if (name === "phone") {
      g("event", "phone_click", { page_path: location.pathname });
      f("track", "Contact", { content_name: location.pathname });
      if (/^\/catering/.test(location.pathname)) {
        g("event", "conversion", { send_to: AW + "/" + LEAD_LABEL, value: 25, currency: "NZD" });
        f("track", "Lead", { content_name: "Catering call", value: 25, currency: "NZD" });
      }
    } else if (name === "idea") {
      g("event", "feedback_submitted", { page_path: location.pathname, source: d.where || "" });
      f("trackCustom", "FeedbackSubmitted", { source: d.where || "" });
    } else if (name === "directions") {
      g("event", "get_directions", { page_path: location.pathname });
      f("track", "FindLocation");
    }
  };

  /* Phone taps and map taps anywhere on the site */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (/^tel:/i.test(href)) window.tskTrack("phone");
    else if (/maps\.google\.|google\.[a-z.]+\/maps|goo\.gl\/maps/i.test(href)) window.tskTrack("directions");
  }, true);
})();
