import { createMenuStore, needsSelection, initialSelection, toggleModifier, validateSelection, ruleLabel, itemPrice,
  getOrderCartState, subscribeOrderCart, addOrderLine as wixAddOrderLine, updateOrderLineQuantity, removeLineFromOrder,
  chooseFulfillment, goToOrderCheckout, loadFulfillmentTimes, setCartNote } from "/js/tsk-wix.js?v=20261219t";
import { sendIdea } from "/js/tsk-feedback.js";

/* ---------- design tokens (Order App v3) ---------- */
var INK = "#141210", YEL = "#FFD400", RED = "#D92F25", GREY = "#5f5a52";
var SALAD_DOTS = { "lettuce": "#7cc35a", "carrot": "#f08a24", "red cabbage": "#8a3b8f", "tabouli": "#4f9a3a", "red onion": "#c45a9a" };
var SAUCE_DOTS = { "mint": "#9fd88f", "satay": "#b77a3c", "bbq": "#6b2414", "mayo": "#fff3c4", "avocado": "#a8c94a", "avocado mayo": "#a8c94a",
  "garlic yoghurt": "#ffffff", "yoghurt garlic": "#ffffff", "aioli": "#f7e08a", "garlic aioli": "#f7e08a", "sweet chilli": "#ff7a3d", "hot chilli": "#d81e10", "tomato": "#e0402a" };
var PIZZA_DESC = { "meat-lovers": "Turkish pepperoni, salami, chicken, lamb, red onion, capsicum", "special star": "Chicken, lamb, capsicum, mushroom, feta",
  "chicken mushroom": "Chicken, mushroom, red onion, capsicum", "chicken banana": "Chicken, banana, mozzarella, mango chutney",
  "chicken avocado": "Chicken, red onion, avocado, mozzarella", "bbq chicken": "Chicken, red onion, mozzarella, BBQ base",
  "lamb": "Red onion, capsicum, lamb, feta", "salami": "Mozzarella, salami, olives, capsicum, mushroom",
  "vegetarian": "Spinach, olive, mushroom, onion, capsicum, feta", "mixed veggie": "Falafel, veggie fritter, capsicum, mushroom, feta",
  "margarita": "Mozzarella, tomato, fresh basil", "garlic bread": "Garlic & mozzarella" };
var MEAT_SUB = { "chicken": "Marinated, carved to order", "lamb": "Slow-roasted lamb", "mixed": "Lamb & chicken", "combination": "Chicken, lamb, falafel & veggie fritter",
  "veggie fritter": "Vegetarian", "falafel": "Vegan", "mixed veggie": "Falafel & veggie fritter" };
var TILES = [
  { key: "kebab", name: "Kebab", sub: "Meat · Salad · Sauce", match: [/^kebab$/i] },
  { key: "bowl", name: "Chips or Rice", sub: "Base · Meat · Sauce", match: [/meat on chips/i, /meat on rice/i], baseLabels: ["Chips", "Rice"] },
  { key: "salad", name: "Meat on Salad", sub: "Meat · Salad · Dressing", match: [/^salad$/i] },
  { key: "pasta", name: "Meat on Pasta", sub: "Meat · Salad · Sauce", match: [/meat on pasta/i] },
  { key: "pizza", name: "Pizza", sub: "10\" or 12\"", match: [/^pizza$/i], mode: "pizza" },
  { key: "calzone", name: "Calzone", sub: "Folded & baked", match: [/calzone/i], mode: "pick1" },
  { key: "kids", name: "Kids Meal", sub: "Rice or chips", match: [/kids/i] }
];
var FREE_AT = 60; // owner's deal: free garlic bread on $60+, optional (customer adds it)
var GB_RE = /free garlic bread/i; // the $0 Wix item "Free Garlic Bread ($60+ online orders)"
function gbEntry() { return findRe(GB_RE); }
function gbLine(c) { return c && c.lines ? c.lines.find(function (l) { return GB_RE.test(l.itemName); }) : null; }

/* ---------- helpers ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function clean(s) {
  s = String(s || "").replace(/\s+/g, " ").trim();
  var i = s.indexOf("(");
  if (i >= 0 && s.indexOf(")", i) < 0) { if (i === 0) return s.slice(1).trim() + "…"; s = s.slice(0, i).trim(); }
  return s;
}
function title(s) { return clean(s).toLowerCase().replace(/(^|[\s-])\S/g, function (m) { return m.toUpperCase(); }); }
function low(s) { return clean(s).toLowerCase(); }
function num(s) { var n = Number(String(s || "").replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; }
function money(n) { return "$" + (n % 1 === 0 ? n : n.toFixed(2)); }
function plainCharge(md) { return md.additionalCharge ? "+" + money(Number(md.additionalChargeAmount)) : ""; }

/* ---------- state ---------- */
var menus = createMenuStore();
// Returning visitors: show the menu saved from their last visit at once, then swap in the live menu when Wix answers
var MENU_CACHE_KEY = "tsk-menu-cache-v1", cachedMenus = null;
try { var mc0 = JSON.parse(localStorage.getItem(MENU_CACHE_KEY) || "null"); if (mc0 && mc0.m && mc0.m.length && Date.now() - mc0.t < 7 * 86400000) cachedMenus = mc0.m; } catch (e) {}
function menuState() { var s = menus.getState(); if (s.menus === null && !s.error && cachedMenus) return { menus: cachedMenus, error: null, cached: true }; return s; }
var S = { screen: "home", b: null, combo: false, timeCode: "", err: "", idea: "", ideaSent: false, ideaBusy: false, ideaErr: "", note: "", noteSaved: false, paying: false };
try { S.note = sessionStorage.getItem("tsk-note") || ""; } catch (e) {}
var app = $("#app");
var placed = /[?&]placed=1/.test(location.search);
if (placed) S.screen = "done";
else if (/[?&]cart=1/.test(location.search)) S.screen = "cart";
function track(name, d) { try { if (window.tskTrack) window.tskTrack(name, d); } catch (e) {} }
track(placed ? "purchase" : "view_menu");
function addOrderLine(item, ctx, qty, sel) {
  return wixAddOrderLine(item, ctx, qty, sel).then(function (r) { track("add_to_cart", { name: clean(item && item.name), value: num(fromPrice(item)), qty: qty || 1 }); return r; });
}

function allItems() {
  var m = menuState(), out = [];
  (m.menus || []).forEach(function (menu) {
    menu.sections.forEach(function (sec) {
      sec.items.forEach(function (it) { out.push({ item: it, ctx: { menuId: menu.id, sectionId: sec.id }, money: menu.money }); });
    });
  });
  return out;
}
function findRe(re) { var a = allItems(); for (var i = 0; i < a.length; i++) if (re.test(clean(a[i].item.name))) return a[i]; return null; }
function tileEntries(t) { return t.match.map(findRe).filter(Boolean); }
function usedIds() {
  var ids = {};
  TILES.forEach(function (t) { tileEntries(t).forEach(function (e) { ids[e.item.id] = 1; }); });
  var hh = findRe(/happy hour/i); if (hh) ids[hh.item.id] = 1;
  var gb = gbEntry(); if (gb) ids[gb.item.id] = 1;
  return ids;
}
function fromPrice(item) {
  if (item.marketPrice) return "";
  if (item.variants.length) {
    var c = item.variants.reduce(function (a, v) { return Number(v.priceAmount) < Number(a.priceAmount) ? v : a; });
    return (item.variants.length > 1 ? "from " : "") + money(Number(c.priceAmount));
  }
  var base = Number(item.priceAmount || 0);
  if (base > 0) {
    var extra = item.modifierGroups.some(function (g) { return !/add ?ons|sides/i.test(g.name) && g.modifiers.some(function (md) { return Number(md.additionalChargeAmount) > 0; }); });
    return (extra ? "from " : "") + money(base);
  }
  var min = 0;
  item.modifierGroups.forEach(function (g) {
    if (/add ?ons|sides/i.test(g.name)) return;
    g.modifiers.forEach(function (md) { var p = Number(md.additionalChargeAmount); if (p > 0 && (!min || p < min)) min = p; });
  });
  return min ? "from " + money(min) : "";
}
function needsChoice(item) { return item.variants.length > 0 || item.modifierGroups.length > 0; }
function canOrder(e, o) { return o.ordering === true && e.item.orderable && !e.item.marketPrice; }
/* Happy Hour is 11am–5pm only (pickup time; ASAP = now). Mustafa, 20 Dec 2026 */
var HH_FROM = 11 * 60, HH_TO = 17 * 60;
function nzMins(d, tz) {
  try {
    var h = 0, m = 0;
    new Intl.DateTimeFormat("en-NZ", { timeZone: tz || "Pacific/Auckland", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).forEach(function (x) { if (x.type === "hour") h = Number(x.value); if (x.type === "minute") m = Number(x.value); });
    return (h % 24) * 60 + m;
  } catch (e) { return d.getHours() * 60 + d.getMinutes(); }
}
function hhTimeOk(t, tz) { if (!t) return false; var m = nzMins(t.asap ? new Date() : new Date(t.startIso), tz); return m >= HH_FROM && m < HH_TO; }
function hhLine(c) { return c && c.lines ? c.lines.find(function (l) { return /happy hour/i.test(clean(l.itemName || "")); }) : null; }
function hhTimes(o) { var tz = o.orderingStatus && o.orderingStatus.timeZone; return pickupTimes(o).filter(function (t) { return hhTimeOk(t, tz); }); }
function ckTimes(o) { return hhLine(o.cart) ? hhTimes(o) : pickupTimes(o); }
function pickupTimes(o) { var seen = {}; return (o.fulfillmentTimes || []).filter(function (t) { if (t.type !== "PICKUP" || seen[t.code]) return false; seen[t.code] = 1; return true; }); }
function statusInfo(o) {
  if (o.ordering === null || (o.ordering && o.fulfillmentTimes === null)) return { dot: "#9a948a", line: "Checking pickup times…" };
  if (o.ordering !== true) return { dot: RED, line: "Online ordering is paused right now" };
  var pt = pickupTimes(o);
  if (pt.length && pt[0].asap) return { dot: "#3fbf62", line: "Open · ready in 15–20 min · online orders until 8:45pm" };
  if (pt.length) return { dot: RED, line: "Closed now · order ahead from " + timeLabel(pt[0], o.orderingStatus && o.orderingStatus.timeZone) };
  return { dot: RED, line: "Closed · online orders Tue–Sun 11am–8:45pm" };
}
function greet() { var h = new Date().getHours(); return h < 12 ? "Good morning!" : h < 17 ? "Good afternoon!" : "Good evening!"; }

/* ---------- builder model ---------- */
function isAddonGroup(g) { return /add ?ons|sides|^add$/i.test(clean(g.name)); }
function isChipGroup(g) { return /salad|sauce/i.test(g.name) && g.modifiers.every(function (m) { return !Number(m.additionalChargeAmount); }); }
function variantParts(item) {
  var vs = item.variants.map(function (v) {
    var m = v.name.match(/\b(LARGE|SMALL)\b/i);
    return { v: v, size: m ? (m[1].toUpperCase() === "LARGE" ? "Large" : "Small") : "", base: clean(v.name.replace(/\b(LARGE|SMALL)\b/i, " ")) };
  });
  var bases = [];
  vs.forEach(function (x) { if (bases.indexOf(x.base) < 0) bases.push(x.base); });
  return { vs: vs, bases: bases };
}
function buildSteps(b) {
  var it = b.entry.item, steps = [];
  if (b.tile && b.tile.key === "bowl") steps.push({ kind: "bowlbase" });
  if (it.variants.length) { steps.push({ kind: "fill" }); steps.push({ kind: "size" }); }
  var groups = it.modifierGroups;
  if (b.mode === "pizza") {
    var pz = groups.filter(function (g) { return !isAddonGroup(g); });
    if (pz.length) { steps.push({ kind: "pizza", groups: pz }); steps.push({ kind: "psize" }); }
    groups.filter(isAddonGroup).forEach(function (g) { steps.push({ kind: "group", g: g }); });
  } else {
    groups.forEach(function (g, i) { steps.push({ kind: "group", g: g, pick1: b.mode === "pick1" && i === 0 }); });
  }
  return steps;
}
function startBuild(entry, tile) {
  var b = { tile: tile || null, mode: tile && tile.mode || "", entry: entry, sel: initialSelection(entry.item), i: 0, base: null, chosenBase: false, pizzaGroup: null, adding: false, errors: {} };
  b.vp = variantParts(entry.item);
  if (tile && tile.key === "bowl") b.bowl = tileEntries(tile);
  b.steps = buildSteps(b);
  if (!b.steps.length) { addOrderLine(entry.item, entry.ctx, 1).then(function () { go("cart"); }).catch(function () { render(); }); return; }
  S.b = b; S.combo = false; S.screen = "build"; render(true);
}
function setEntry(b, entry) {
  b.entry = entry; b.sel = initialSelection(entry.item); b.vp = variantParts(entry.item); b.base = null; b.chosenBase = false; b.steps = buildSteps(b);
}
function sizesFor(b, base) { return b.vp.vs.filter(function (x) { return x.base === base; }); }
function pizzaSizes(b) { return b.pizzaGroup ? b.pizzaGroup.modifiers.slice().sort(function (x, y) { return Number(x.additionalChargeAmount) - Number(y.additionalChargeAmount); }) : []; }
function activeSteps(b) {
  return b.steps.filter(function (s) {
    if (s.kind === "size") return b.chosenBase && sizesFor(b, b.base).length > 1;
    if (s.kind === "psize") return b.pizzaGroup && b.pizzaGroup.modifiers.length > 1;
    return true;
  });
}
function stepDone(b, s) {
  if (s.kind === "bowlbase") return !!b.bowlChosen;
  if (s.kind === "fill") return b.chosenBase;
  if (s.kind === "size") return !!b.sel.variantId;
  if (s.kind === "pizza") return !!b.pizzaGroup;
  if (s.kind === "psize") return b.pizzaGroup && (b.sel.modifiers[b.pizzaGroup.id] || []).length > 0;
  if (s.kind === "group") { var v = validateSelection(b.entry.item, b.sel); return !v.errors[s.g.id] && (!s.pick1 || (b.sel.modifiers[s.g.id] || []).length > 0); }
  return true;
}
function selected(b, g, key) { return (b.sel.modifiers[g.id] || []).indexOf(key) >= 0; }
function groupTitle(g) {
  var n = low(g.name);
  if (/salad/.test(n)) return "Choose your salads";
  if (/sauce/.test(n)) return "Choose your sauces";
  if (/choose your dip/.test(n)) return "Choose your dip";
  if (/dip/.test(n)) return "Add a dip";
  if (/add ?ons/.test(n)) return "Extras";
  if (/sides/.test(n)) return "Sides & combos";
  if (/meal/.test(n)) return "Pick your meat";
  if (/folded|calzone/.test(n)) return "Pick your calzone";
  if (n === "add") return "Add";
  return title(g.name);
}
function groupHint(g) {
  var r = ruleLabel(g);
  if (/sauce/i.test(g.name) && g.maxSelections) return r + " free";
  if (/salad/i.test(g.name)) return r + " · free";
  return r;
}
function extrasHeader(md) {
  var n = low(md.name);
  if (/combo/.test(n)) return "Make it a combo";
  if (/tzatziki|hummus|beetroot|dip|pita/.test(n)) return "Dips & bread";
  if (/sauce|mayo|aioli|chilli|bbq|satay|mint|yoghurt|garlic/.test(n) && !/bread|pita/.test(n)) return "Extra sauce";
  if (/feta|olive|cheese|jalape/.test(n)) return "Extra toppings";
  if (/baklava|delight/.test(n)) return "Something sweet";
  if (/meat|falafel|fritter/.test(n)) return "Add-ons";
  return "Sides";
}
// paid extra sauces (Add Ons, +$1) offered on the sauce step instead of in Extras
function extraSauces(item) {
  var sg = item.modifierGroups.find(function (g) { return /sauce/i.test(g.name) && isChipGroup(g); });
  var ag = item.modifierGroups.find(function (g) { return /add ?ons/i.test(g.name); });
  if (!sg || !ag) return null;
  var mods = ag.modifiers.filter(function (md) { return md.additionalCharge && extrasHeader(md) === "Extra sauce"; });
  return mods.length ? { g: ag, mods: mods } : null;
}

/* ---------- views ---------- */
function headerBar(backAct, titleHtml, right) {
  return '<div style="background:' + INK + ';padding:16px clamp(14px,4vw,32px);flex:none;display:flex;align-items:center;gap:10px">' +
    '<button data-act="' + backAct + '" aria-label="Back" style="cursor:pointer;width:38px;height:38px;flex:none;background:transparent;border:2px solid rgba(255,255,255,.35);color:#fff;font-size:20px;font-weight:900;font-family:inherit">‹</button>' +
    titleHtml + (right || "") + '</div>';
}
function cartPill(o) {
  var n = o.cart && o.cart.itemCount || 0;
  if (!n) return "";
  return '<button data-act="cart" style="cursor:pointer;display:flex;align-items:center;gap:6px;background:' + YEL + ';border:2px solid #000;color:' + INK + ';font-family:inherit;font-weight:900;font-size:12px;padding:6px 10px;box-shadow:2px 2px 0 ' + RED + '">🛒 ' + n + ' · ' + esc(o.cart.subtotal || "") + '</button>';
}
var STOCK_IMG = [[/mezze/i, "https://images.unsplash.com/photo-1788795567489-22430aa94402?w=480&h=240&fit=crop&auto=format&q=75"], [/wedges/i, "https://images.unsplash.com/photo-1565310022184-f23a884f29da?w=480&h=240&fit=crop&auto=format&q=75"], [/spring ?roll/i, "https://images.unsplash.com/photo-1695712641569-05eee7b37b6d?w=480&h=240&fit=crop&auto=format&q=75"], [/dip pot/i, "https://images.unsplash.com/photo-1591299177061-2151e53fcaea?w=480&h=240&fit=crop&auto=format&crop=focalpoint&fp-x=0.56&fp-y=0.42&fp-z=1.5&q=75"], [/baklava/i, "https://images.unsplash.com/photo-1772729294786-7a264601887b?w=480&h=240&fit=crop&auto=format&q=75"], [/turkish delight/i, "https://images.unsplash.com/photo-1757079649052-a24c6ab32c64?w=480&h=240&fit=crop&auto=format&q=75"], [/^falafel/i, "https://images.unsplash.com/photo-1593001872095-7d5b3868fb1d?w=480&h=240&fit=crop&auto=format&q=75"], [/side chips/i, "https://images.unsplash.com/photo-1630384060421-cb20d0e0649d?w=480&h=240&fit=crop&auto=format&q=75"], [/side salad/i, "https://images.unsplash.com/photo-1764756994960-57db7faa6cc8?w=480&h=240&fit=crop&auto=format&q=75"], [/veggie fritter/i, "https://images.unsplash.com/photo-1741791415742-61aa540b4d86?w=480&h=240&fit=crop&auto=format&q=75"]];
function isPlatter(item) { return /mezze/i.test(item && item.name || ""); }
function isDipPot(item) { return /dip pot/i.test(item && item.name || "") && item.modifierGroups.length > 0; }
function showsDesc(item) { return isPlatter(item) || isDipPot(item); }
function fallbackImg(item) { var n = item && item.name || ""; for (var i = 0; i < STOCK_IMG.length; i++) if (STOCK_IMG[i][0].test(n)) return STOCK_IMG[i][1]; return ""; }
function itemDesc(item) { return clean(item && item.description || "").replace(/^\(\s*/, "").replace(/\s*\)$/, ""); }
// Ask Wix for a small, modern-format copy of menu photos (was 800x800, one PNG was 1.6 MB)
function wsz(u, w, h) {
  if (typeof u !== 'string' || u.indexOf('static.wixstatic.com/media/') < 0) return u;
  var f = '/v1/fill/w_' + w + ',h_' + h + ',al_c,q_80,enc_auto/';
  if (/\/v1\/(fill|fit)\/[^/]+\//.test(u)) return u.replace(/\/v1\/(fill|fit)\/[^/]+\//, f);
  var m = u.match(/\/media\/([^/?#]+)$/); return m ? u + f + m[1] : u;
}
function tileCard(act, img, name, sub, price, disabled) {
  return '<button data-act="' + act + '"' + (disabled ? " disabled" : "") + ' style="cursor:pointer;text-align:left;padding:0;background:#fff;border:3px solid #000;box-shadow:4px 4px 0 #000;font-family:inherit;color:' + INK + ';overflow:hidden;display:flex;flex-direction:column' + (disabled ? ";opacity:.5;cursor:not-allowed" : "") + '">' +
    '<div style="height:84px;width:100%;background:#7a4a26;border-bottom:3px solid #000;overflow:hidden">' + (img ? '<img src="' + esc(wsz(img, 480, 270)) + '" alt="' + esc(name) + '" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">' : "") + '</div>' +
    '<div style="padding:9px 10px 11px"><div style="font-family:Anton,sans-serif;font-size:16px;text-transform:uppercase;line-height:1">' + esc(name) + '</div><div style="font-size:11px;font-weight:700;color:' + GREY + ';margin-top:4px">' + esc(sub) + '</div>' +
    (price ? '<div style="font-size:12px;font-weight:900;color:' + RED + ';margin-top:5px">' + esc(price) + '</div>' : "") + '</div></button>';
}
function homeView(o) {
  var m = menuState(), st = statusInfo(o), h = "";
  h += '<div class="scroll" style="flex:1;overflow-y:auto;overflow-x:hidden">';
  h += '<div style="background:' + INK + ';padding:22px clamp(18px,4vw,40px) 26px;position:relative;overflow:hidden"><div style="position:absolute;inset:0;background:radial-gradient(circle at 92% 8%,rgba(229,52,42,.55),transparent 55%)"></div>' +
    '<div style="position:relative;display:flex;align-items:center;justify-content:space-between;gap:10px"><a href="/" style="display:flex;align-items:center;gap:8px"><img src="https://static.wixstatic.com/media/65fc69_0b033f8136574e67a63041bafe9e9be5~mv2.png" alt="Turkish Stars Kebab" width="96" height="40" style="height:40px;width:auto;display:block"><span style="border:2px solid ' + YEL + ';color:' + YEL + ';font-weight:900;font-size:10.5px;letter-spacing:.06em;padding:3px 7px;text-transform:uppercase">100% Halal</span></a>' + cartPill(o) + '</div>' +
    '<div style="position:relative;font-family:\'Permanent Marker\',cursive;color:' + YEL + ';font-size:18px;margin-top:20px">' + greet() + '</div>' +
    '<h1 style="position:relative;font-family:Anton,sans-serif;color:#fff;font-size:42px;line-height:.92;text-transform:uppercase;margin:6px 0 0">What are we<br><span style="display:inline-block;background:' + YEL + ';color:' + INK + ';padding:0 .1em;transform:rotate(-1.5deg)">eating</span> today?</h1>' +
    '<div style="position:relative;display:flex;align-items:center;gap:8px;margin-top:14px;font-size:12.5px;font-weight:700;color:#cfc9bf"><span style="width:8px;height:8px;border-radius:50%;background:' + st.dot + ';flex:none"></span>' + esc(st.line) + ' · 261d Fraser St</div></div>';
  if (m.menus === null) return h + '<p style="padding:40px 16px;text-align:center;font-weight:800">Loading the menu…</p></div>';
  if (m.error || !m.menus.length) return h + '<p style="padding:40px 16px;text-align:center;font-weight:800">The menu didn\'t load. Please refresh, or call us on 07 579 6390.</p></div>';
  var hh = findRe(/happy hour/i);
  if (hh) {
    var hhOk = canOrder(hh, o) && hhTimes(o).length > 0;
    h += '<div style="margin:18px 16px 0;background:' + RED + ';color:#fff;border:3px solid #000;box-shadow:5px 5px 0 #000;padding:14px;display:flex;align-items:center;gap:12px">' +
      '<div style="width:84px;height:84px;flex:none;background:#000;border:2.5px solid #000;overflow:hidden">' + (hh.item.imageUrl ? '<img src="' + esc(wsz(hh.item.imageUrl, 200, 200)) + '" alt="Kebab, chips and a drink" style="width:100%;height:100%;object-fit:cover;display:block">' : "") + '</div>' +
      '<div style="flex:1;min-width:0"><div style="display:inline-block;background:' + YEL + ';color:' + INK + ';font-family:Anton,sans-serif;font-size:12px;padding:3px 8px;transform:rotate(-2deg)">11AM – 5PM</div>' +
      '<div style="font-family:Anton,sans-serif;font-size:24px;text-transform:uppercase;line-height:1;margin-top:7px">Happy Hour · ' + esc(fromPrice(hh.item).replace("from ", "")) + '</div>' +
      '<div style="font-size:12.5px;font-weight:700;margin-top:5px;line-height:1.35">Small kebab + chips + small drink' + (hhOk ? "" : " · pickup 11am–5pm only") + '</div></div>' +
      '<button type="button" data-act="happy"' + (hhOk ? "" : " disabled") + ' style="cursor:pointer;flex:none;background:' + YEL + ';color:' + INK + ';border:2.5px solid #000;font-family:inherit;font-weight:900;font-size:13px;text-transform:uppercase;padding:11px 14px' + (hhOk ? "" : ";opacity:.5") + '">' + (hhOk ? "Grab it" : "11am–5pm") + '</button></div>';
  }
  h += '<div style="padding:22px 16px 0;display:flex;align-items:baseline;justify-content:space-between"><div style="display:inline-block;background:' + YEL + ';transform:rotate(-1.5deg);padding:5px 14px 7px;box-shadow:4px 4px 0 #000"><h2 style="font-family:\'Permanent Marker\',cursive;color:' + INK + ';font-size:20px;margin:0">Online deals</h2></div><span style="font-size:11.5px;font-weight:800;color:' + GREY + '">Website orders only</span></div>' +
    '<div style="display:flex;gap:11px;overflow-x:auto;padding:16px 16px 8px">' +
    '<div style="flex:none;width:176px;background:' + YEL + ';border:2.5px solid #000;box-shadow:3px 3px 0 #000;padding:10px 11px"><div style="font-size:20px" aria-hidden="true">🧄</div><div style="font-family:Anton,sans-serif;font-size:15px;text-transform:uppercase;line-height:1.05;margin-top:4px">Spend $60</div><div style="font-size:11.5px;font-weight:700;color:' + GREY + ';margin-top:4px;line-height:1.35">Free garlic bread on orders of $60 or more</div></div>' +
    '<div style="flex:none;width:176px;background:' + INK + ';color:#fff;border:2.5px solid #000;box-shadow:3px 3px 0 ' + YEL + ';padding:10px 11px"><div style="font-size:20px" aria-hidden="true">⏱️</div><div style="font-family:Anton,sans-serif;font-size:15px;text-transform:uppercase;line-height:1.05;margin-top:4px;color:' + YEL + '">Skip the queue</div><div style="font-size:11.5px;font-weight:700;color:#cfc9bf;margin-top:4px;line-height:1.35">Order ahead, pay online, pick it up hot</div></div></div>';
  h += '<div style="padding:22px 16px 0"><div style="display:inline-block;background:' + INK + ';transform:rotate(-1.5deg);padding:5px 14px 7px;box-shadow:4px 4px 0 ' + YEL + '"><h2 style="font-family:\'Permanent Marker\',cursive;color:#fff;font-size:20px;margin:0">Build your own</h2></div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:12px;margin-top:16px">';
  TILES.forEach(function (t, i) {
    var es = tileEntries(t); if (!es.length) return;
    var e = es[0];
    var price = es.length > 1 ? es.map(function (x) { return fromPrice(x.item); }).sort()[0] : fromPrice(e.item);
    var ok = es.some(function (x) { return canOrder(x, o); });
    h += tileCard("tile:" + i, e.item.imageUrl, t.name, t.sub, price, !ok);
  });
  h += '</div></div>';
  var used = usedIds(), more = allItems().filter(function (e) { return !used[e.item.id]; });
  if (more.length) {
    h += '<div style="padding:26px 16px 28px"><div style="display:inline-block;background:' + YEL + ';transform:rotate(-1.5deg);padding:5px 14px 7px;box-shadow:4px 4px 0 #000"><h2 style="font-family:\'Permanent Marker\',cursive;color:' + INK + ';font-size:20px;margin:0">Sides &amp; snacks</h2></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:12px;margin-top:16px">';
    more.forEach(function (e) {
      var sub = e.item.soldOut ? "Sold out" : showsDesc(e.item) && itemDesc(e.item) ? itemDesc(e.item) : needsChoice(e.item) ? "Choose options" : "Tap to add";
      h += tileCard("item:" + e.item.id, e.item.imageUrl || fallbackImg(e.item), clean(e.item.name), sub, fromPrice(e.item), !canOrder(e, o) || o.pendingItemId === e.item.id);
    });
    h += '</div></div>';
  } else h += '<div style="height:28px"></div>';
  if (o.error && !S.b) h += '<div style="margin:0 16px 24px;background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">' + esc(o.error) + '</div>';
  return h + '</div>';
}
function optButton(act, on, multi, label, sub, price) {
  return '<button data-act="' + esc(act) + '" aria-pressed="' + on + '" style="cursor:pointer;display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:13px 14px;border:3px solid #000;background:' + (on ? YEL : "#fff") + ';box-shadow:' + (on ? "4px 4px 0 #000" : "0 0 0 #000") + ';font-family:inherit;color:' + INK + '">' +
    '<span style="width:24px;height:24px;flex:none;border:2.5px solid #000;border-radius:' + (multi ? "0" : "50%") + ';background:' + (on ? INK : "#fff") + ';display:flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;color:' + YEL + '">' + (on && multi ? "✓" : "") + '</span>' +
    '<span style="flex:1;min-width:0"><span style="display:block;font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase;line-height:1.05">' + esc(label) + '</span>' + (sub ? '<span style="display:block;font-size:12px;color:' + GREY + ';font-weight:600;margin-top:3px;line-height:1.35">' + esc(sub) + '</span>' : "") + '</span>' +
    '<span style="font-weight:900;font-size:14px;color:' + RED + ';white-space:nowrap">' + esc(price || "") + '</span></button>';
}
function chipButton(act, on, dot, label, mark, dim) {
  return '<button data-act="' + esc(act) + '" aria-pressed="' + on + '"' + (dim ? " disabled" : "") + ' style="cursor:pointer;display:flex;align-items:center;gap:9px;text-align:left;padding:12px 11px;border:3px solid #000;background:' + (on ? YEL : "#fff") + ';box-shadow:' + (on ? "3px 3px 0 #000" : "0 0 0 #000") + ';opacity:' + (dim ? ".45" : "1") + ';font-family:inherit;color:' + INK + '">' +
    '<span style="width:16px;height:16px;flex:none;border-radius:50%;border:2px solid #000;background:' + dot + '"></span><span style="flex:1;min-width:0;font-weight:800;font-size:13.5px;line-height:1.15">' + esc(label) + '</span><span style="font-weight:900;font-size:13px">' + esc(mark) + '</span></button>';
}
function summaryPills(b, steps) {
  var pills = [], it = b.entry.item;
  steps.forEach(function (s, idx) {
    if (idx >= b.i) return;
    var t = "";
    if (s.kind === "bowlbase") t = b.bowlChosen;
    else if (s.kind === "fill") t = b.base;
    else if (s.kind === "size") { var x = b.vp.vs.find(function (q) { return q.v.variantId === b.sel.variantId; }); t = x ? (x.size || clean(x.v.name)) : ""; }
    else if (s.kind === "pizza") t = b.pizzaGroup ? title(b.pizzaGroup.name) : "";
    else if (s.kind === "psize") t = "Size picked";
    else if (s.kind === "group") { var n = (b.sel.modifiers[s.g.id] || []).length; t = n ? (n === 1 ? clean((s.g.modifiers.find(function (md) { return md.key === b.sel.modifiers[s.g.id][0]; }) || {}).name) : n + " " + groupTitle(s.g).replace(/^(Choose your|Add a|Pick your) /i, "").toLowerCase()) : ""; }
    if (t) pills.push('<button data-act="goto:' + idx + '" style="cursor:pointer;display:flex;align-items:center;gap:5px;background:#FFF8E2;border:2px solid #000;font-family:inherit;font-size:11.5px;font-weight:800;padding:4px 8px;color:' + INK + '">' + esc(t) + '<span style="font-size:10px;color:' + RED + '">✎</span></button>');
  });
  return pills.length ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px">' + pills.join("") + '</div>' : "";
}
function buildView(o) {
  var b = S.b, it = b.entry.item, steps = activeSteps(b);
  if (b.i > steps.length - 1) b.i = steps.length - 1;
  var st = steps[b.i], last = b.i === steps.length - 1;
  var stTitle = "", hint = "", body = "", selAll = "";
  if (st.kind === "bowlbase") {
    stTitle = "Chips or rice?"; hint = "Choose your base";
    body = b.bowl.map(function (e, i) { var lbl = b.tile.baseLabels[i] || clean(e.item.name); return optButton("bowl:" + i, b.bowlChosen === lbl, false, lbl, i === 0 ? "Golden hot chips" : "Turkish-style rice", fromPrice(e.item)); }).join("");
  } else if (st.kind === "fill") {
    stTitle = /kids/i.test(it.name) ? "Rice or chips?" : "Pick your meat"; hint = "Choose 1";
    body = b.vp.bases.map(function (base) {
      var sz = sizesFor(b, base), c = sz.reduce(function (a, x) { return Number(x.v.priceAmount) < Number(a.v.priceAmount) ? x : a; });
      return optButton("fill:" + base, b.chosenBase && b.base === base, false, base, MEAT_SUB[base.toLowerCase()] || "", (sz.length > 1 ? "from " : "") + money(Number(c.v.priceAmount)));
    }).join("");
  } else if (st.kind === "size") {
    stTitle = "Small or large?"; hint = "Choose 1";
    body = sizesFor(b, b.base).map(function (x) { return optButton("var:" + x.v.variantId, b.sel.variantId === x.v.variantId, false, x.size || clean(x.v.name), "", money(Number(x.v.priceAmount))); }).join("");
  } else if (st.kind === "pizza") {
    stTitle = "Pick your pizza"; hint = "Choose 1";
    body = st.groups.map(function (g) {
      var min = g.modifiers.reduce(function (a, md) { var p = Number(md.additionalChargeAmount); return !a || p < a ? p : a; }, 0);
      return optButton("pz:" + g.id, b.pizzaGroup && b.pizzaGroup.id === g.id, false, title(g.name), PIZZA_DESC[low(g.name)] || clean(g.modifiers[0] && g.modifiers[0].name), (g.modifiers.length > 1 ? "from " : "") + money(Number(it.priceAmount || 0) + min));
    }).join("");
  } else if (st.kind === "psize") {
    stTitle = "Pick a size"; hint = "Choose 1";
    var ps = pizzaSizes(b);
    body = ps.map(function (md, i) {
      var lbl = ps.length === 2 ? (i === 0 ? "Small 10\"" : "Large 12\"") : clean(md.name);
      return optButton("pzs:" + md.key, selected(b, b.pizzaGroup, md.key), false, lbl, "", money(Number(it.priceAmount || 0) + Number(md.additionalChargeAmount)));
    }).join("");
  } else {
    var g = st.g, chip = isChipGroup(g), max = g.maxSelections, count = (b.sel.modifiers[g.id] || []).length;
    stTitle = groupTitle(g); hint = st.pick1 ? "Choose 1" : groupHint(g);
    if (chip) {
      var dots = /sauce/i.test(g.name) ? SAUCE_DOTS : SALAD_DOTS;
      var all = /salad/i.test(g.name) && !g.singleSelect && (!max || max >= g.modifiers.length) && g.modifiers.every(function (md) { return SALAD_DOTS[low(md.name)]; });
      if (all) selAll = '<button data-act="selall:' + g.id + '" style="cursor:pointer;background:none;border:0;border-bottom:2px solid ' + RED + ';padding:0 0 1px;font-family:inherit;font-weight:900;font-size:12px;text-transform:uppercase;color:' + RED + '">' + (count === g.modifiers.length ? "Clear all" : "Add all") + '</button>';
      body = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">' + g.modifiers.map(function (md) {
        var on = selected(b, g, md.key), full = !on && !g.singleSelect && max && count >= max;
        var dot = dots[low(md.name)] || (/^no /i.test(clean(md.name)) ? "#d9d4cc" : /all/i.test(md.name) ? "linear-gradient(90deg,#7cc35a,#f08a24,#8a3b8f)" : "#fff");
        return chipButton("mod:" + g.id + ":" + md.key, on, dot, clean(md.name) + (md.inStock ? "" : " · sold out"), on ? "✓" : "+", full || !md.inStock);
      }).join("") + '</div>';
      if (/salad/i.test(g.name)) body = '<div style="font-size:13px;font-weight:800;color:' + INK + ';background:#FFF3B0;border:2px solid ' + INK + ';padding:8px 11px;margin:0 0 12px">Don\'t pick any and we\'ll add all salads.</div>' + body;
      var xs = /sauce/i.test(g.name) ? extraSauces(it) : null;
      if (xs) {
        var xsel = b.sel.modifiers[xs.g.id] || [], xOn = xs.mods.some(function (md) { return xsel.indexOf(md.key) >= 0; });
        if (max) hint += " · extra sauce +$1 each";
        if ((max && count >= max) || xOn) {
          body += '<div style="margin-top:20px;display:flex;align-items:center;gap:8px"><span style="font-family:\'Permanent Marker\',cursive;font-size:19px;color:' + RED + '">Want extra sauce?</span><span style="flex:1;height:2px;background:' + INK + '"></span><span style="font-size:12px;font-weight:900">+$1 each</span></div>' +
            '<div style="font-size:12px;font-weight:700;color:' + GREY + ';margin:5px 0 10px">You\'ve got your ' + max + ' free. Tap any to add more.</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">' + xs.mods.map(function (md) {
              var on = xsel.indexOf(md.key) >= 0;
              return chipButton("xs:" + xs.g.id + ":" + md.key, on, SAUCE_DOTS[low(md.name)] || "#fff", clean(md.name) + (md.inStock ? "" : " · sold out"), on ? "✓" : plainCharge(md), !md.inStock && !on);
            }).join("") + '</div>';
        }
      }
    } else {
      var lastHeader = "", list = "", headed = /add ?ons|sides/i.test(g.name);
      var mods = g.modifiers.slice(), xsG = extraSauces(it);
      if (xsG && xsG.g.id === g.id) mods = mods.filter(function (md) { return xsG.mods.indexOf(md) < 0; });
      if (headed) { var order = ["Make it a combo", "Add-ons", "Extra toppings", "Extra sauce", "Dips & bread", "Sides", "Something sweet"]; mods.sort(function (x, y) { return order.indexOf(extrasHeader(x)) - order.indexOf(extrasHeader(y)); }); }
      mods.forEach(function (md) {
        if (headed) { var hd = extrasHeader(md); if (hd !== lastHeader) { lastHeader = hd; list += '<div style="display:flex;align-items:center;gap:8px;margin-top:10px"><span style="font-family:\'Permanent Marker\',cursive;font-size:18px;color:' + RED + '">' + esc(hd) + '</span><span style="flex:1;height:2px;background:' + INK + '"></span></div>'; } }
        var on = selected(b, g, md.key), full = !on && !g.singleSelect && max && count >= max;
        var baseP = Number(it.priceAmount || 0), fullP = baseP + Number(md.additionalChargeAmount || 0);
        var priceTxt = (st.pick1 || (!baseP && !it.variants.length && !isAddonGroup(g))) && fullP > 0 ? money(fullP) : plainCharge(md);
        var btn = optButton("mod:" + g.id + ":" + md.key, on, !g.singleSelect && !st.pick1, clean(md.name), md.inStock ? "" : "Sold out", priceTxt);
        if (full || !md.inStock) btn = btn.replace("<button ", "<button disabled ").replace("cursor:pointer;", "cursor:not-allowed;opacity:.45;");
        list += btn;
      });
      body = list;
    }
    if (b.errors[g.id]) body += '<div style="margin-top:12px;background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">' + esc(b.errors[g.id]) + '</div>';
  }
  var ok = stepDone(b, st);
  var nextLabel = last ? (b.adding ? "Adding…" : "Add to order") : (st.kind === "group" && !(b.sel.modifiers[st.g.id] || []).length && !st.pick1 && !st.g.required ? "Skip" : "Next");
  var total = itemPrice(it, b.sel, 1, b.entry.money).formatted || "";
  var segs = steps.map(function (x, i) { return '<div style="flex:1;height:6px;background:' + (i < b.i ? RED : i === b.i ? YEL : "rgba(255,255,255,.18)") + '"></div>'; }).join("");
  var h = '<div style="background:' + INK + ';padding:16px clamp(14px,4vw,32px) 14px;flex:none"><div style="display:flex;align-items:center;gap:10px">' +
    '<button data-act="bback" aria-label="Back" style="cursor:pointer;width:38px;height:38px;flex:none;background:transparent;border:2px solid rgba(255,255,255,.35);color:#fff;font-size:20px;font-weight:900;font-family:inherit">‹</button>' +
    '<div style="flex:1;min-width:0"><div style="font-family:Anton,sans-serif;color:#fff;font-size:20px;text-transform:uppercase;line-height:1">' + esc(b.tile ? b.tile.name : clean(it.name)) + '</div><div style="font-size:11.5px;font-weight:800;color:' + YEL + ';text-transform:uppercase;letter-spacing:.06em;margin-top:4px">Step ' + (b.i + 1) + ' of ' + steps.length + '</div></div>' +
    '<button data-act="home" aria-label="Close" style="cursor:pointer;width:38px;height:38px;flex:none;background:transparent;border:2px solid rgba(255,255,255,.35);color:#fff;font-size:15px;font-weight:900;font-family:inherit">✕</button></div>' +
    '<div style="display:flex;gap:5px;margin-top:14px">' + segs + '</div></div>';
  h += '<div class="scroll" style="flex:1;overflow-y:auto;overflow-x:hidden;padding:16px max(16px,calc((100% - 720px)/2)) 22px">' + summaryPills(b, steps) +
    '<h2 style="font-family:Anton,sans-serif;font-size:30px;line-height:1;text-transform:uppercase;margin:0">' + esc(stTitle) + '</h2>' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:7px 0 14px"><span style="font-size:13px;font-weight:700;color:' + GREY + '">' + esc(hint) + '</span>' + selAll + '</div>' +
    (body.lastIndexOf('<div style="display:grid', 0) === 0 ? body : '<div style="display:flex;flex-direction:column;gap:10px">' + body + '</div>') +
    (last && o.error && b.tried ? '<div style="margin-top:14px;background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">' + esc(o.error) + '</div>' : "") + '</div>';
  h += '<div style="flex:none;background:#fff;border-top:3px solid #000;padding:12px clamp(14px,4vw,32px) max(14px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:12px">' +
    '<div style="flex:none"><div style="font-size:10.5px;font-weight:900;text-transform:uppercase;letter-spacing:.08em;color:' + GREY + '">Total</div><div style="font-family:Anton,sans-serif;font-size:25px;line-height:1">' + esc(total) + '</div></div>' +
    '<button data-act="bnext"' + (ok && !b.adding ? "" : " disabled") + ' style="cursor:pointer;flex:1;border:3px solid #000;background:' + (ok ? (last ? RED : YEL) : "#e4e0d8") + ';color:' + (ok ? (last ? "#fff" : INK) : "#8a857c") + ';box-shadow:' + (ok ? "4px 4px 0 #000" : "none") + ';font-family:inherit;font-weight:900;font-size:14.5px;text-transform:uppercase;letter-spacing:.03em;padding:14px 12px">' + esc(nextLabel) + '</button></div>';
  if (S.combo) h += comboSheet();
  return h;
}
function comboMods() {
  var b = S.b, out = [];
  b.entry.item.modifierGroups.forEach(function (g) { g.modifiers.forEach(function (md) { if (/combo/i.test(md.name) && md.inStock) out.push({ g: g, md: md }); }); });
  return out;
}
function comboSheet() {
  var cm = comboMods(), btns = cm.map(function (c, i) {
    var sub = (c.md.name.match(/\(([^)]*)\)/) || [])[1] || "";
    return '<button data-act="combo:' + i + '" style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;background:' + (i === 0 ? YEL : "#fff") + ';border:3px solid #000;box-shadow:4px 4px 0 #000;padding:14px;font-family:inherit;color:' + INK + '"><span style="text-align:left"><span style="display:block;font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase">' + esc(clean(c.md.name)) + '</span><span style="display:block;font-size:12px;font-weight:600">' + esc(sub.trim()) + '</span></span><span style="font-weight:900">' + esc(plainCharge(c.md)) + '</span></button>';
  }).join("");
  return '<div style="position:absolute;inset:0;z-index:30;background:rgba(20,18,16,.6);display:flex;flex-direction:column;justify-content:flex-end"><div role="dialog" aria-label="Make it a combo?" style="background:#FFFDF4;border-top:4px solid #000;padding:20px 16px max(24px,env(safe-area-inset-bottom));width:100%;max-width:560px;margin:0 auto">' +
    '<div style="font-family:\'Permanent Marker\',cursive;color:' + RED + ';font-size:18px">Make it a combo?</div><div style="font-family:Anton,sans-serif;font-size:28px;text-transform:uppercase;line-height:1;margin-top:4px">Chips + a drink</div>' +
    '<div style="font-size:12px;font-weight:700;color:' + GREY + ';margin-top:6px">Tell us your drink when you pick up.</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:16px">' + btns + '<button data-act="combo:no" style="cursor:pointer;background:none;border:0;font-family:inherit;font-weight:800;font-size:13px;color:' + GREY + ';text-decoration:underline;padding:8px">No thanks, just the meal</button></div></div></div>';
}
function cartView(o) {
  var c = o.cart, n = c && c.itemCount || 0, lines = c ? c.lines : [];
  var h = headerBar("home", '<div style="font-family:\'Permanent Marker\',cursive;color:' + YEL + ';font-size:24px;flex:1">Your order</div>', '<span style="font-size:11.5px;font-weight:900;color:#fff;background:' + RED + ';border:2px solid #fff;padding:4px 9px">' + n + " " + (n === 1 ? "item" : "items") + '</span>');
  h += '<div class="scroll" style="flex:1;overflow-y:auto;padding:16px max(16px,calc((100% - 720px)/2)) 22px">';
  if (!c) h += '<p style="text-align:center;font-weight:800;padding:40px">Loading your order…</p>';
  else if (!lines.length) h += '<div style="text-align:center;padding:60px 20px"><div style="font-size:44px">🥙</div><div style="font-family:Anton,sans-serif;font-size:24px;text-transform:uppercase;margin-top:10px">Nothing here yet</div><button data-act="home" style="cursor:pointer;margin-top:20px;background:' + YEL + ';border:3px solid #000;box-shadow:4px 4px 0 #000;font-family:inherit;font-weight:900;font-size:14px;text-transform:uppercase;padding:13px 22px;color:' + INK + '">Start an order</button></div>';
  else {
    h += '<div style="display:flex;flex-direction:column;gap:11px">';
    var gbl = gbLine(c), gbe = gbEntry(), hhl = hhLine(c), hhBlocked = !!hhl && o.fulfillmentTimes !== null && pickupTimes(o).length > 0 && !hhTimes(o).length;
    lines.forEach(function (l) {
      if (gbl && l.lineItemId === gbl.lineItemId) return;
      h += '<div style="background:#fff;border:3px solid #000;box-shadow:4px 4px 0 #000;padding:12px 13px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline"><span style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase;line-height:1.05">' + esc(clean(l.itemName)) + '</span><span style="font-weight:900;font-size:14px;white-space:nowrap">' + esc(l.linePrice) + '</span></div>' +
        '<div style="font-size:12px;font-weight:600;color:' + GREY + ';line-height:1.45;margin-top:5px">' + esc(l.descriptionLines.map(clean).join(" · ")) + '</div>' +
        (l.status !== "IN_STOCK" ? '<div style="font-size:12px;font-weight:800;color:' + RED + ';margin-top:5px">Not available right now. Please remove it.</div>' : "") +
        (hhBlocked && l.lineItemId === hhl.lineItemId ? '<div style="font-size:12px;font-weight:800;color:' + RED + ';margin-top:5px">Happy Hour is for pickup 11am–5pm only. Please remove it to check out.</div>' : "") +
        '<div style="display:flex;justify-content:flex-end;margin-top:9px"><div style="display:flex;align-items:center;border:2px solid #000">' +
        '<button data-act="dec:' + l.lineItemId + ':' + l.quantity + '"' + (o.busy ? " disabled" : "") + ' aria-label="' + (l.quantity > 1 ? "One less" : "Remove") + '" style="cursor:pointer;width:32px;height:30px;border:0;border-right:2px solid #000;background:#FFF8E2;font-size:17px;font-weight:900;font-family:inherit;color:' + INK + '">' + (l.quantity > 1 ? "−" : "🗑") + '</button>' +
        '<span style="min-width:30px;text-align:center;font-weight:900;font-size:14px">' + l.quantity + '</span>' +
        '<button data-act="inc:' + l.lineItemId + ':' + l.quantity + '"' + (o.busy ? " disabled" : "") + ' aria-label="One more" style="cursor:pointer;width:32px;height:30px;border:0;border-left:2px solid #000;background:#FFF8E2;font-size:16px;font-weight:900;font-family:inherit;color:' + INK + '">+</button></div></div></div>';
    });
    var sub = num(c.subtotal);
    if (sub >= FREE_AT) {
      var gbBtn = 'cursor:pointer;flex:none;border:2.5px solid #000;font-family:inherit;font-weight:900;font-size:12px;text-transform:uppercase;padding:9px 11px;';
      var gbSub, gbAct = "";
      if (gbl) { gbSub = "Added to your order. Free with $60+."; gbAct = '<button data-act="dec:' + gbl.lineItemId + ':1"' + (o.busy ? " disabled" : "") + ' style="' + gbBtn + 'background:#fff;color:' + INK + '">Remove</button>'; }
      else if (gbe && canOrder(gbe, o)) { gbSub = "Unlocked: you spent $60+. Want one?"; gbAct = '<button data-act="gbadd"' + (o.busy || o.pendingItemId === gbe.item.id ? " disabled" : "") + ' style="' + gbBtn + 'background:' + RED + ';color:#fff;box-shadow:3px 3px 0 #000">Add it · free</button>'; }
      else gbSub = "Unlocked: you spent $60+. Ask for it when you pick up.";
      h += '<div style="display:flex;align-items:center;gap:11px;background:' + YEL + ';border:3px solid #000;padding:11px 13px"><span style="font-size:22px">🧄</span><div style="flex:1;min-width:0"><div style="font-family:Anton,sans-serif;font-size:15px;text-transform:uppercase">Free Garlic Bread' + (gbl ? " ✓" : "") + '</div><div style="font-size:11.5px;font-weight:700">' + esc(gbSub) + '</div></div>' + gbAct + '</div>';
    }
    h += '</div>';
    if (sub > 0 && sub < FREE_AT) h += '<div style="margin-top:14px;background:#FFF8E2;border:2px solid #000;padding:11px 12px"><div style="font-size:12.5px;font-weight:800">Add ' + money(Math.round((FREE_AT - sub) * 100) / 100) + ' more for FREE garlic bread 🧄</div><div style="height:10px;background:#fff;border:2px solid #000;margin-top:7px;overflow:hidden"><div style="height:100%;width:' + Math.min(100, Math.round(sub / FREE_AT * 100)) + '%;background:' + RED + '"></div></div></div>';
    var inCart = {}; lines.forEach(function (l) { inCart[clean(l.itemName).toLowerCase()] = 1; });
    var ups = allItems().filter(function (e) { return !usedIds()[e.item.id] && !inCart[clean(e.item.name).toLowerCase()] && (!needsChoice(e.item) || isDipPot(e.item)) && canOrder(e, o); });
    if (ups.length) {
      h += '<div style="margin-top:20px"><div style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase">Goes great with your order</div><div style="font-size:12px;font-weight:600;color:' + GREY + ';margin-top:2px">Tap to add</div><div style="display:flex;gap:10px;overflow-x:auto;margin-top:9px;padding-bottom:6px">' +
        ups.map(function (e) { return '<button data-act="item:' + e.item.id + '"' + (o.pendingItemId === e.item.id || o.busy ? " disabled" : "") + ' style="cursor:pointer;flex:none;width:150px;text-align:left;background:#fff;border:2.5px solid #000;box-shadow:3px 3px 0 #000;padding:0;font-family:inherit;color:' + INK + '">' + ((e.item.imageUrl || fallbackImg(e.item)) ? '<img src="' + esc(wsz(e.item.imageUrl || fallbackImg(e.item), 240, 240)) + '" alt="" loading="lazy" style="display:block;width:100%;height:84px;object-fit:cover;border-bottom:2.5px solid #000"/>' : "") + '<div style="padding:8px 10px 10px"><div style="font-weight:900;font-size:12.5px">' + esc(clean(e.item.name)) + '</div>' + (showsDesc(e.item) && itemDesc(e.item) ? '<div style="font-size:10.5px;font-weight:600;color:' + GREY + ';margin-top:3px;white-space:normal;line-height:1.3">' + esc(itemDesc(e.item)) + '</div>' : "") + '<div style="font-weight:900;font-size:12.5px;color:' + RED + ';margin-top:5px">+ ' + esc(fromPrice(e.item)) + '</div></div></button>'; }).join("") + '</div></div>';
    }
    h += '<div style="margin-top:20px;border-top:3px solid #000;padding-top:12px;display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:' + GREY + '"><span>Subtotal</span><span>' + esc(c.subtotal) + '</span></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:' + GREY + '"><span>Pickup</span><span>$0</span></div>' +
      '<div style="display:flex;justify-content:space-between;font-family:Anton,sans-serif;font-size:24px;margin-top:2px"><span>Total</span><span style="color:' + RED + '">' + esc(c.subtotal) + '</span></div>' +
      '<div style="font-size:11.5px;font-weight:600;color:' + GREY + '">The final total, including any tax, is shown on the payment page.</div></div>';
    if (o.error) h += '<div style="margin-top:14px;background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">' + esc(o.error) + '</div>';
  }
  h += '</div>';
  if (lines.length) h += '<div style="flex:none;background:#fff;border-top:3px solid #000;padding:12px clamp(14px,4vw,32px) max(14px,env(safe-area-inset-bottom))"><button data-act="checkout"' + (o.busy ? " disabled" : "") + ' style="cursor:pointer;width:100%;border:3px solid #000;background:' + RED + ';color:#fff;box-shadow:4px 4px 0 #000;font-family:inherit;font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.03em;padding:15px">Checkout · ' + esc(c.subtotal) + '</button></div>';
  return h;
}
function timeLabel(t, tz) {
  if (t.asap) return "ASAP · 15–20 min";
  try { return new Intl.DateTimeFormat("en-NZ", { timeZone: tz || undefined, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(t.startIso)); }
  catch (e) { return new Date(t.startIso).toLocaleTimeString(); }
}
function checkoutView(o) {
  var c = o.cart, n = c && c.itemCount || 0, times = ckTimes(o), hhIn = !!hhLine(c), tz = o.orderingStatus ? o.orderingStatus.timeZone : "";
  if (times.length && !times.some(function (t) { return t.code === S.timeCode; })) S.timeCode = times[0].code;
  var h = headerBar("cart", '<div style="font-family:\'Permanent Marker\',cursive;color:' + YEL + ';font-size:24px">Checkout</div>');
  h += '<div class="scroll" style="flex:1;overflow-y:auto;padding:18px max(16px,calc((100% - 720px)/2)) 22px;display:flex;flex-direction:column;gap:20px">';
  h += '<div><div style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase;margin-bottom:9px">Pickup time</div>';
  if (o.fulfillmentTimes === null && o.ordering) h += '<div style="font-size:13px;font-weight:700">Checking pickup times…</div>';
  else if (!times.length && hhIn && pickupTimes(o).length) h += '<div style="background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">Happy Hour is for pickup between 11am and 5pm only. Please go back to your order and remove it to check out.</div>';
  else if (!times.length) h += '<div style="background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">We\'re closed for online orders right now. Online orders run Tue–Sun, 11am–8:45pm. Your order is saved here for when we open.</div>';
  else if (times.length > 8) h += '<select data-time="1" aria-label="Pickup time" style="width:100%;border:2.5px solid #000;background:#fff;color:' + INK + ';font-family:inherit;font-weight:800;font-size:15px;padding:12px 10px">' + times.map(function (t) { return '<option value="' + esc(t.code) + '"' + (t.code === S.timeCode ? " selected" : "") + '>' + esc(timeLabel(t, tz)) + '</option>'; }).join("") + '</select>';
  else h += '<div style="display:flex;flex-wrap:wrap;gap:8px">' + times.map(function (t) { var on = t.code === S.timeCode; return '<button data-act="time:' + esc(t.code) + '" style="cursor:pointer;border:2.5px solid #000;background:' + (on ? INK : "#fff") + ';color:' + (on ? YEL : INK) + ';font-family:inherit;font-weight:800;font-size:13px;padding:9px 12px">' + esc(timeLabel(t, tz)) + '</button>'; }).join("") + '</div>';
  if (hhIn && times.length) h += '<div style="font-size:12px;font-weight:700;color:' + GREY + ';margin-top:8px">Happy Hour pickup times are 11am–5pm.</div>';
  h += '</div>';
  h += '<div><div style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase;margin-bottom:9px">Pick up from</div>' +
    '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;border:2.5px solid #000;background:#fff;box-shadow:3px 3px 0 #000;padding:12px 13px"><span aria-hidden="true" style="font-size:24px">📍</span><div style="flex:1;min-width:170px"><div style="font-weight:900;font-size:15px">Turkish Stars Kebab</div><div style="font-weight:700;font-size:13.5px;margin-top:2px">261d Fraser Street, Fraser Cove, Tauranga</div><div style="font-size:12px;font-weight:600;color:' + GREY + ';margin-top:3px">Pickup only. Come to the counter and give your name.</div></div>' +
    '<a href="https://maps.google.com/?q=261d+Fraser+Street+Tauranga" target="_blank" rel="noopener" style="flex:none;background:' + YEL + ';color:' + INK + ';border:2.5px solid #000;font-weight:900;font-size:12.5px;text-transform:uppercase;padding:9px 12px;text-decoration:none">Get directions</a></div></div>';
  h += '<div><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:9px"><span style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase">Special requests</span><span style="font-size:11.5px;font-weight:700;color:' + GREY + '">Optional</span></div>' +
    '<textarea data-note="1" maxlength="500" rows="3" aria-label="Special requests" placeholder="Anything you\'d like us to know. No onions, extra sauce, cut in half, extra napkins…" style="width:100%;box-sizing:border-box;border:2.5px solid #000;background:#fff;color:' + INK + ';font-family:inherit;font-weight:600;font-size:15px;line-height:1.4;padding:11px 12px;resize:vertical">' + esc(S.note) + '</textarea>' +
    '<div style="font-size:12px;font-weight:600;color:' + GREY + ';margin-top:7px;line-height:1.45">Allergies? Please also call us on <a href="tel:075796390" style="color:' + INK + ';font-weight:800;text-decoration:underline">07 579 6390</a>.</div></div>';
  h += '<div><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:9px"><span style="font-family:Anton,sans-serif;font-size:17px;text-transform:uppercase">Your details &amp; payment</span><span style="font-size:11.5px;font-weight:700;color:' + GREY + '">No account needed</span></div>' +
    '<div style="display:flex;align-items:center;gap:11px;border:2.5px solid #000;background:#FFF8E2;padding:12px 13px"><span style="width:20px;height:20px;flex:none;border-radius:50%;border:2.5px solid #000;background:' + RED + '"></span><span style="flex:1;font-weight:800;font-size:14px">Card</span><span style="font-size:11.5px;font-weight:700;color:' + GREY + '">Visa · Mastercard</span></div>' +
    '<div style="font-size:12px;font-weight:600;color:' + GREY + ';margin-top:9px;line-height:1.45">Next you\'ll enter your name, mobile and card on our secure payment page.</div></div>';
  h += '<div style="background:#FFF8E2;border:2px solid #000;padding:11px 12px;display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:700"><div style="display:flex;justify-content:space-between"><span>' + n + " " + (n === 1 ? "item" : "items") + '</span><span>' + esc(c && c.subtotal || "") + '</span></div></div>';
  if (o.error) h += '<div style="background:#FBE3DC;border:2.5px solid ' + RED + ';color:#A6331E;font-weight:800;font-size:13px;padding:10px 12px">' + esc(o.error) + '</div>';
  h += '</div>';
  var can = n > 0 && times.length > 0 && !o.busy && o.ordering === true;
  h += '<div style="flex:none;background:#fff;border-top:3px solid #000;padding:12px clamp(14px,4vw,32px) max(14px,env(safe-area-inset-bottom))"><button data-act="pay"' + (can ? "" : " disabled") + ' style="cursor:' + (can ? "pointer" : "not-allowed") + ';width:100%;border:3px solid #000;background:' + (can ? RED : "#e4e0d8") + ';color:' + (can ? "#fff" : "#8a857c") + ';box-shadow:4px 4px 0 ' + (can ? "#000" : "transparent") + ';font-family:inherit;font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.03em;padding:15px">' + (o.busy ? "One moment…" : "Continue to payment · " + esc(c && c.subtotal || "")) + '</button></div>';
  return h;
}
function doneView() {
  var when = ""; try { when = sessionStorage.getItem("tsk-pickup") || ""; } catch (e) {}
  return '<div class="scroll" style="flex:1;overflow-y:auto;background:' + INK + ';padding:28px clamp(18px,4vw,40px) 28px;color:#fff">' +
    '<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-family:\'Permanent Marker\',cursive;color:' + YEL + ';font-size:18px">Order placed</span><span style="font-size:11.5px;font-weight:800;background:' + RED + ';border:2px solid #fff;padding:4px 9px;text-transform:uppercase">Thank you!</span></div>' +
    '<div style="margin-top:18px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:#9a948a">Pickup</div>' +
    '<div style="font-family:Anton,sans-serif;font-size:56px;line-height:.95;color:' + YEL + '">' + esc(when || "In 15–20 min") + '</div>' +
    '<div style="font-size:13px;font-weight:600;color:#cfc9bf;margin-top:8px;line-height:1.45">We\'ve got your order. Your confirmation is on its way by email. Pick it up at 261d Fraser Street.</div>' +
    '<div style="margin-top:20px;display:flex;gap:10px"><a href="tel:075796390" style="flex:1;text-align:center;border:2.5px solid #fff;color:#fff;font-weight:900;font-size:13px;text-transform:uppercase;padding:13px 8px">Call shop</a>' +
    '<a href="https://maps.google.com/?q=261d+Fraser+Street+Tauranga" target="_blank" rel="noopener" style="flex:1;text-align:center;background:' + YEL + ';border:2.5px solid #000;color:' + INK + ';font-weight:900;font-size:13px;text-transform:uppercase;padding:13px 8px">Directions</a></div>' +
    '<a href="https://search.google.com/local/writereview?placeid=ChIJt-bOIUbabW0RN2e8F0vJFpI" target="_blank" rel="noopener" style="display:block;margin-top:22px;background:#fff;color:' + INK + ';border:3px solid #000;box-shadow:5px 5px 0 ' + RED + ';padding:14px 16px;text-decoration:none">' +
    '<div style="font-family:Anton,sans-serif;font-size:22px;text-transform:uppercase;line-height:1.05">Enjoyed Turkish Stars before?</div>' +
    '<div style="font-size:13px;font-weight:700;color:' + GREY + ';margin-top:4px;line-height:1.45">A quick Google review helps other people in Tauranga find us. Thank you!</div>' +
    '<div style="margin-top:10px;font-weight:900;font-size:13px;text-transform:uppercase;color:' + RED + '">Leave a Google review &rarr;</div></a>' +
    ideaCard() +
    '<button data-act="neworder" style="cursor:pointer;width:100%;margin-top:12px;background:none;border:0;color:#cfc9bf;font-family:inherit;font-weight:800;font-size:13px;text-decoration:underline;padding:10px">Back to home</button></div>';
}
function ideaCard() {
  var h = '<div style="margin-top:24px;background:#fff;color:' + INK + ';border:3px solid #000;box-shadow:5px 5px 0 ' + YEL + ';padding:16px 16px 14px">' +
    '<div style="display:inline-block;background:' + RED + ';transform:rotate(-1.5deg);padding:3px 10px 5px;box-shadow:3px 3px 0 #000"><span style="font-family:\'Permanent Marker\',cursive;color:#fff;font-size:17px">Help us get better</span></div>';
  if (S.ideaSent) return h + '<div style="font-family:Anton,sans-serif;font-size:24px;text-transform:uppercase;line-height:1.05;margin-top:12px">Thank you!</div><div style="font-size:13px;font-weight:600;color:' + GREY + ';margin-top:4px;line-height:1.45">We read every answer. Your idea helps us decide what to cook next.</div></div>';
  return h + '<div style="font-weight:900;font-size:15px;margin-top:12px;line-height:1.3">What\'s one thing you\'d love us to add or do better?</div>' +
    '<textarea data-idea rows="3" maxlength="1000" placeholder="A dish, a deal, a time, anything…" style="display:block;width:100%;margin-top:10px;border:2.5px solid #000;padding:10px;font-family:inherit;font-size:14px;font-weight:600;resize:vertical;box-sizing:border-box;background:#FFFDF4;color:' + INK + '">' + esc(S.idea) + '</textarea>' +
    (S.ideaErr ? '<div style="font-size:12px;font-weight:800;color:' + RED + ';margin-top:6px">' + esc(S.ideaErr) + '</div>' : '') +
    '<button data-act="idea"' + (S.ideaBusy ? " disabled" : "") + ' style="cursor:pointer;width:100%;margin-top:10px;border:3px solid #000;background:' + YEL + ';color:' + INK + ';box-shadow:4px 4px 0 #000;font-family:inherit;font-weight:900;font-size:14px;text-transform:uppercase;padding:12px">' + (S.ideaBusy ? "Sending…" : "Send my idea") + '</button>' +
    '<div style="font-size:11px;font-weight:600;color:' + GREY + ';margin-top:8px">Anonymous. Please don\'t include personal details.</div></div>';
}
function bottomBar(o) {
  var n = o.cart && o.cart.itemCount || 0;
  if (S.screen !== "home" || !n) return "";
  return '<div style="flex:none;background:#fff;border-top:3px solid #000;padding:12px clamp(14px,4vw,32px) max(14px,env(safe-area-inset-bottom))"><button data-act="cart" style="cursor:pointer;width:100%;border:3px solid #000;background:' + RED + ';color:#fff;box-shadow:4px 4px 0 #000;font-family:inherit;font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.03em;padding:15px">View order · ' + n + " " + (n === 1 ? "item" : "items") + " · " + esc(o.cart.subtotal || "") + '</button></div>';
}

/* ---------- render ---------- */
var lastKey = "";
function render(resetScroll) {
  var o = getOrderCartState(), html;
  if (S.screen === "build" && S.b) html = buildView(o);
  else if (S.screen === "cart") html = cartView(o);
  else if (S.screen === "checkout") html = checkoutView(o);
  else if (S.screen === "done") html = doneView();
  else html = homeView(o) + bottomBar(o);
  var sc = app.querySelector(".scroll"), top = sc ? sc.scrollTop : 0;
  var key = S.screen + (S.b ? ":" + S.b.i : "");
  var ae = document.activeElement, fk = ae && ae.hasAttribute ? (ae.hasAttribute("data-note") ? "data-note" : ae.hasAttribute("data-idea") ? "data-idea" : "") : "", ss = fk ? ae.selectionStart : 0, se = fk ? ae.selectionEnd : 0;
  app.innerHTML = html;
  if (fk) { var ne = app.querySelector("[" + fk + "]"); if (ne) { try { ne.focus({ preventScroll: true }); ne.setSelectionRange(ss, se); } catch (e) {} } }
  var sc2 = app.querySelector(".scroll");
  if (sc2) sc2.scrollTop = (resetScroll || key !== lastKey) ? 0 : top;
  lastKey = key;
}
var startKey = (location.search.match(/[?&]start=([a-z]+)/) || [])[1] || "";
function tryStart() {
  if (!startKey || S.screen !== "home" || S.b) return;
  var ms = menus.getState(); if (!ms.menus || !ms.menus.length) return;
  var k = startKey; startKey = "";
  history.replaceState(null, "", "/order");
  if (k === "happy") return onAct("happy");
  for (var i = 0; i < TILES.length; i++) if (TILES[i].key === k) return onAct("tile:" + i);
}
menus.subscribe(function () {
  var ls = menus.getState();
  if (ls.menus && ls.menus.length) { cachedMenus = null; try { localStorage.setItem(MENU_CACHE_KEY, JSON.stringify({ t: Date.now(), m: ls.menus })); } catch (e) {} }
  render(); tryStart();
});
var dayTries = 0, gbFixing = false, slotDay = "";
function dayKey(n, tz) {
  var d = new Date(Date.now() + n * 86400000);
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); }
  catch (e) { return d.toISOString().slice(0, 10); }
}
function isoDay(iso, tz) {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)); }
  catch (e) { return ""; }
}
subscribeOrderCart(function (o) {
  var tz = o.orderingStatus && o.orderingStatus.timeZone, ft = o.fulfillmentTimes;
  if (o.ordering === true && ft && !ft.length && dayTries < 6) {
    dayTries++; loadFulfillmentTimes(dayKey(dayTries, tz));
  } else if (o.ordering === true && ft && ft.length && !ft.some(function (t) { return t.asap; })) {
    // closed now: load every pickup slot of the next open day, not only the first one
    var d0 = isoDay(ft[0].startIso, tz);
    if (d0 && d0 !== slotDay) { slotDay = d0; loadFulfillmentTimes(d0); }
  }
  // free garlic bread: only with $60+, only one
  var gbl = gbLine(o.cart);
  if (gbl && !o.busy && !gbFixing) {
    if (num(o.cart.subtotal) < FREE_AT) { gbFixing = true; removeLineFromOrder(gbl.lineItemId).catch(function () {}).then(function () { gbFixing = false; }); }
    else if (gbl.quantity > 1) { gbFixing = true; updateOrderLineQuantity(gbl.lineItemId, 1).catch(function () {}).then(function () { gbFixing = false; }); }
  }
  render();
});

/* ---------- actions ---------- */
function go(screen) { S.screen = screen; if (screen !== "build") { S.b = null; S.combo = false; } render(true); }
function advance() { var b = S.b; if (!b) return; var steps = activeSteps(b); if (b.i < steps.length - 1) { b.i++; b.errors = {}; render(true); } }
function addCurrent() {
  var b = S.b, v = validateSelection(b.entry.item, b.sel);
  if (!v.ok) { b.errors = v.errors; var steps = activeSteps(b); for (var i = 0; i < steps.length; i++) if (steps[i].g && v.errors[steps[i].g.id]) { b.i = i; break; } render(true); return; }
  b.adding = true; b.tried = true; render();
  addOrderLine(b.entry.item, b.entry.ctx, 1, b.sel).then(function () { S.b = null; S.combo = false; S.screen = "cart"; render(true); })
    .catch(function () { if (S.b) { S.b.adding = false; render(); } });
}
function isMeaty(b) { return b.tile && /kebab|bowl|salad|pasta/.test(b.tile.key); }
function onAct(act) {
  var o = getOrderCartState(), b = S.b, p = act.split(":"), cmd = p[0];
  if (cmd === "home") return go("home");
  if (cmd === "cart") return go("cart");
  if (cmd === "neworder") { history.replaceState(null, "", "/order"); return go("home"); }
  if (cmd === "tile") {
    var t = TILES[Number(p[1])], es = tileEntries(t);
    if (es.length) startBuild(es[0], t);
    return;
  }
  if (cmd === "happy") { var hh = findRe(/happy hour/i); if (hh && hhTimes(o).length) startBuild(hh, { key: "happy", name: "Happy Hour" }); return; }
  if (cmd === "item") {
    var e = allItems().find(function (x) { return x.item.id === p[1]; });
    if (!e) return;
    if (needsChoice(e.item)) return startBuild(e, null);
    addOrderLine(e.item, e.ctx, 1).then(function () { if (S.screen === "home") go("cart"); }).catch(function () {});
    return;
  }
  if (cmd === "dec") { var q = Number(p[2]); (q > 1 ? updateOrderLineQuantity(p[1], q - 1) : removeLineFromOrder(p[1])).catch(function () {}); return; }
  if (cmd === "inc") { updateOrderLineQuantity(p[1], Number(p[2]) + 1).catch(function () {}); return; }
  if (cmd === "gbadd") { var gbe = gbEntry(); if (gbe && !gbLine(o.cart) && num(o.cart && o.cart.subtotal) >= FREE_AT) addOrderLine(gbe.item, gbe.ctx, 1).catch(function () {}); return; }
  if (cmd === "idea") {
    if (S.idea.trim().length < 2) { S.ideaErr = "Type your idea first."; render(); return; }
    S.ideaBusy = true; S.ideaErr = ""; render();
    sendIdea(S.idea, "order-confirmation").then(function () { S.ideaSent = true; }).catch(function () { S.ideaErr = "Couldn't send. Please try again."; })
      .then(function () { S.ideaBusy = false; render(); });
    return;
  }
  if (cmd === "checkout") return go("checkout");
  if (cmd === "time") { S.timeCode = act.slice(5); render(); return; }
  if (cmd === "pay") {
    var times = ckTimes(o), t = times.find(function (x) { return x.code === S.timeCode; }) || times[0];
    if (!t) return;
    if (hhLine(o.cart) && !hhTimeOk(t, o.orderingStatus && o.orderingStatus.timeZone)) { render(); return; }
    try { sessionStorage.setItem("tsk-pickup", t.asap ? "In 15–20 min" : timeLabel(t, o.orderingStatus && o.orderingStatus.timeZone)); } catch (e) {}
    track("begin_checkout", { value: num(o.cart && o.cart.subtotal), items: (o.cart && o.cart.itemCount) || 0 });
    if (S.paying) return;
    S.paying = true;
    var note = S.note.trim();
    var saveNote = note || S.noteSaved ? setCartNote(note).then(function () { S.noteSaved = !!note; }).catch(function () {}) : Promise.resolve();
    saveNote.then(function () { return chooseFulfillment({ type: "PICKUP", time: t }); }).then(goToOrderCheckout).catch(function () { S.paying = false; render(); });
    return;
  }
  if (!b) return;
  var steps = activeSteps(b), st = steps[b.i];
  if (cmd === "bback") { if (b.i > 0) { b.i--; b.errors = {}; render(true); } else go("home"); return; }
  if (cmd === "goto") { b.i = Number(p[1]); b.errors = {}; render(true); return; }
  if (cmd === "bowl") { var i = Number(p[1]); b.bowlChosen = b.tile.baseLabels[i]; setEntry(b, b.bowl[i]); b.i = 0; render(); setTimeout(advance, 170); return; }
  if (cmd === "fill") {
    var base = act.slice(5); b.base = base; b.chosenBase = true;
    var sz = sizesFor(b, base), keep = sz.find(function (x) { return x.v.variantId === b.sel.variantId; });
    b.sel = Object.assign({}, b.sel, { variantId: (keep || sz[0]).v.variantId });
    render(); setTimeout(advance, 170); return;
  }
  if (cmd === "var") { b.sel = Object.assign({}, b.sel, { variantId: p[1] }); render(); setTimeout(advance, 170); return; }
  if (cmd === "pz") {
    var g = b.entry.item.modifierGroups.find(function (x) { return x.id === p[1]; });
    var mods = Object.assign({}, b.sel.modifiers);
    st.groups.forEach(function (x) { mods[x.id] = []; });
    if (g.modifiers.length === 1) mods[g.id] = [g.modifiers[0].key];
    b.sel = Object.assign({}, b.sel, { modifiers: mods }); b.pizzaGroup = g;
    render(); setTimeout(advance, 170); return;
  }
  if (cmd === "pzs") {
    var m2 = Object.assign({}, b.sel.modifiers); m2[b.pizzaGroup.id] = [act.slice(4)];
    b.sel = Object.assign({}, b.sel, { modifiers: m2 }); render(); setTimeout(advance, 170); return;
  }
  if (cmd === "selall") {
    var gg = b.entry.item.modifierGroups.find(function (x) { return x.id === p[1]; });
    var all = (b.sel.modifiers[gg.id] || []).length === gg.modifiers.length;
    var m3 = Object.assign({}, b.sel.modifiers); m3[gg.id] = all ? [] : gg.modifiers.filter(function (md) { return md.inStock; }).map(function (md) { return md.key; });
    b.sel = Object.assign({}, b.sel, { modifiers: m3 }); render(); return;
  }
  if (cmd === "xs") {
    var xg = p[1], xk = act.slice(4 + xg.length);
    b.sel = toggleModifier(b.entry.item, b.sel, xg, xk); delete b.errors[xg]; render(); return;
  }
  if (cmd === "mod") {
    var gid = p[1], key = act.slice(5 + gid.length);
    var grp = b.entry.item.modifierGroups.find(function (x) { return x.id === gid; });
    if (st.pick1) { var m4 = Object.assign({}, b.sel.modifiers); m4[gid] = [key]; b.sel = Object.assign({}, b.sel, { modifiers: m4 }); render(); setTimeout(advance, 170); return; }
    b.sel = toggleModifier(b.entry.item, b.sel, gid, key); delete b.errors[gid];
    render();
    if (grp.singleSelect && b.i < steps.length - 1) setTimeout(advance, 170);
    return;
  }
  if (cmd === "combo") {
    var cm = comboMods();
    if (p[1] !== "no") { var c = cm[Number(p[1])]; var m5 = Object.assign({}, b.sel.modifiers); m5[c.g.id] = (m5[c.g.id] || []).filter(function (k) { return !/combo/i.test((c.g.modifiers.find(function (md) { return md.key === k; }) || {}).name || ""); }).concat([c.md.key]); b.sel = Object.assign({}, b.sel, { modifiers: m5 }); }
    S.combo = false; b.comboAsked = true; addCurrent(); return;
  }
  if (cmd === "bnext") {
    if (!stepDone(b, st)) return;
    if (st.kind === "group") { var v = validateSelection(b.entry.item, b.sel); if (v.errors[st.g.id]) { b.errors[st.g.id] = v.errors[st.g.id]; render(); return; } }
    if (b.i < steps.length - 1) return advance();
    var hasCombo = comboMods().some(function (x) { return selected(b, x.g, x.md.key); });
    if (isMeaty(b) && !hasCombo && !b.comboAsked && comboMods().length) { S.combo = true; render(); return; }
    addCurrent();
  }
}
app.addEventListener("click", function (e) {
  var el = e.target.closest("[data-act]");
  if (!el || el.disabled || !app.contains(el)) return;
  onAct(el.getAttribute("data-act"));
});
app.addEventListener("input", function (e) {
  var el = e.target;
  if (el && el.matches && el.matches("textarea[data-idea]")) { S.idea = el.value; if (S.ideaErr) S.ideaErr = ""; }
  if (el && el.matches && el.matches("textarea[data-note]")) { S.note = el.value; try { sessionStorage.setItem("tsk-note", el.value); } catch (e2) {} }
});
app.addEventListener("change", function (e) {
  var el = e.target;
  if (el && el.matches && el.matches("select[data-time]")) { S.timeCode = el.value; render(); }
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && S.combo) { S.combo = false; render(); } });
render(true);
menus.start();
