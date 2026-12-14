/* Wall dashboard for iPad 2, iOS 9.3.5 Safari. ES5 only:
   var / function, XMLHttpRequest, no fetch, no Promise, no Intl time zones.
   Reads ./data.json (written server-side by scripts/build-data). No tokens here. */
(function () {
  "use strict";

  var DATA_URL = "data.json";
  var REFRESH_MS = 5 * 60 * 1000;        /* reload data.json every 5 minutes */
  var FULL_RELOAD_MS = 3 * 60 * 60 * 1000; /* full page reload every 3 hours */
  var STALE_MS = 30 * 60 * 1000;          /* warn when data is older than 30 min */
  var MAX_CAL_ROWS = 6;
  var MAX_HOURS = 5;

  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  var MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var lastData = null;
  var lastError = "";

  function $(id) { return document.getElementById(id); }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---- Central time (America/Chicago), computed by hand ----
     US rule since 2007: DST starts 2nd Sunday of March 2:00 local standard (08:00 UTC),
     ends 1st Sunday of November 2:00 local daylight (07:00 UTC). CST = UTC-6, CDT = UTC-5. */
  function nthSundayUtc(year, monthIndex, n, hourUtc) {
    var first = new Date(Date.UTC(year, monthIndex, 1));
    var offset = (7 - first.getUTCDay()) % 7;
    var day = 1 + offset + (n - 1) * 7;
    return Date.UTC(year, monthIndex, day, hourUtc, 0, 0);
  }

  function centralOffsetHours(ms) {
    var y = new Date(ms).getUTCFullYear();
    var start = nthSundayUtc(y, 2, 2, 8);
    var end = nthSundayUtc(y, 10, 1, 7);
    return (ms >= start && ms < end) ? -5 : -6;
  }

  /* Returns a Date whose UTC fields are the Central wall-clock fields. */
  function central(ms) {
    return new Date(ms + centralOffsetHours(ms) * 3600000);
  }

  function hour12(h) {
    var x = h % 12;
    return x === 0 ? 12 : x;
  }

  function fmtTime(ms) {
    var c = central(ms);
    return hour12(c.getUTCHours()) + ":" + pad2(c.getUTCMinutes()) + " " + (c.getUTCHours() < 12 ? "AM" : "PM");
  }

  function fmtHour(ms) {
    var c = central(ms);
    return hour12(c.getUTCHours()) + (c.getUTCHours() < 12 ? "a" : "p");
  }

  function dayKey(c) {
    return c.getUTCFullYear() + "-" + pad2(c.getUTCMonth() + 1) + "-" + pad2(c.getUTCDate());
  }

  /* Parse ISO 8601 with offset, e.g. 2026-12-11T14:40:00+00:00 or ...Z. Returns ms or NaN. */
  function parseIso(s) {
    if (!s) { return NaN; }
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(String(s));
    if (!m) { return NaN; }
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
    var tz = m[7];
    if (tz && tz !== "Z") {
      var sign = tz.charAt(0) === "-" ? -1 : 1;
      var digits = tz.substring(1).replace(":", "");
      var offMin = (+digits.substring(0, 2)) * 60 + (+digits.substring(2, 4));
      ms -= sign * offMin * 60000;
    }
    return ms;
  }

  /* ---- Clock ---- */
  function tickClock() {
    var c = central(new Date().getTime());
    $("clock").innerHTML = hour12(c.getUTCHours()) + ":" + pad2(c.getUTCMinutes()) +
      '<span class="ampm">' + (c.getUTCHours() < 12 ? "AM" : "PM") + "</span>";
    $("date").innerHTML = esc(DAYS[c.getUTCDay()] + ", " + MONTHS[c.getUTCMonth()] + " " + c.getUTCDate());
  }

  /* ---- Rendering ---- */
  function renderWeather(w) {
    if (!w || w.ok === false) {
      $("wx-temp").innerHTML = "--&deg;";
      $("wx-cond").innerHTML = "Weather unavailable";
      $("wx-hilo").innerHTML = "&nbsp;";
      $("wx-hours").innerHTML = "";
      return;
    }
    $("wx-temp").innerHTML = (w.temp_f === null || w.temp_f === undefined) ? "--&deg;" : Math.round(w.temp_f) + "&deg;";
    $("wx-cond").innerHTML = esc(w.conditions || "");
    var hl = [];
    if (w.high_f !== null && w.high_f !== undefined) { hl.push("H " + Math.round(w.high_f) + "&deg;"); }
    if (w.low_f !== null && w.low_f !== undefined) { hl.push("L " + Math.round(w.low_f) + "&deg;"); }
    $("wx-hilo").innerHTML = hl.length ? hl.join("&nbsp;&nbsp;") : "&nbsp;";

    var html = "";
    var hours = w.hourly || [];
    for (var i = 0; i < hours.length && i < MAX_HOURS; i++) {
      var h = hours[i];
      var ms = parseIso(h.time);
      var pop = h.pop;
      html += '<div class="wx-hour"><div class="h">' + (isNaN(ms) ? "" : fmtHour(ms)) + "</div>" +
        '<div class="t">' + Math.round(h.temp_f) + "&deg;</div>" +
        '<div class="p">' + (pop ? pop + "%" : "") + "</div></div>";
    }
    $("wx-hours").innerHTML = html;
  }

  function renderCalendar(d) {
    var list = (d && d.calendar) || [];
    var src = d ? d.calendar_source : "none";
    var now = new Date().getTime();
    var todayKey = dayKey(central(now));
    var gen = d ? parseIso(d.generated_at) : NaN;
    var dataFromToday = !isNaN(gen) && dayKey(central(gen)) === todayKey;
    $("cal-example").style.display = (src === "sample") ? "inline" : "none";
    var html = "";
    var shown = 0;
    for (var i = 0; i < list.length && shown < MAX_CAL_ROWS; i++) {
      var ev = list[i];
      var ms = parseIso(ev.start);
      if (isNaN(ms)) { continue; }
      /* Today only: skip anything that does not belong to today's Central date. */
      if (!ev.started_before && dayKey(central(ms)) !== todayKey) { continue; }
      if (ev.started_before && !dataFromToday) { continue; }
      var timeText;
      if (ev.all_day) {
        timeText = "All day";
      } else if (ev.started_before) {
        timeText = "Ongoing";
      } else {
        timeText = fmtTime(ms);
      }
      html += '<div class="cal-row today">' +
        '<div class="cal-time">' + esc(timeText) + "</div>" +
        '<div class="cal-title">' + esc(ev.title) + "</div></div>";
      shown++;
    }
    if (!shown) {
      var msg = "Nothing scheduled today";
      if (src === "none" || !src) { msg = "Calendar not connected yet"; }
      else if (src === "ics-error") { msg = "Calendar could not be loaded"; }
      html = '<div class="cal-empty">' + msg + "</div>";
    }
    if (list.length > shown && shown >= MAX_CAL_ROWS) {
      html += '<div class="cal-more">+' + (list.length - shown) + " more today</div>";
    }
    $("cal-list").innerHTML = html;
  }

  function renderSites(sites) {
    sites = sites || [];
    var html = "";
    for (var i = 0; i < sites.length; i++) {
      var s = sites[i];
      var state = s.up === true ? "up" : (s.up === false ? "down" : "unknown");
      var word = state === "up" ? "UP" : (state === "down" ? "DOWN" : "?");
      var meta = [];
      if (s.ms !== null && s.ms !== undefined) { meta.push(s.ms + " ms"); }
      if (!s.up && s.status) { meta.push("error " + s.status); }
      var cms = parseIso(s.checked_at);
      if (!isNaN(cms)) { meta.push("checked " + fmtTime(cms)); }
      html += '<div class="site-row"><div class="site-line"><div class="site-name">' + esc(s.name) + "</div>" +
        '<div class="site-state ' + state + '">' + word + "</div></div>" +
        '<div class="site-meta">' + esc(meta.join(" \u00b7 ")) + "</div></div>";
    }
    $("sites-list").innerHTML = html;
  }

  function renderAge() {
    var ageEl = $("data-age");
    var staleEl = $("stale");
    if (!lastData) {
      ageEl.innerHTML = lastError ? "No data yet (" + esc(lastError) + ")" : "Loading data\u2026";
      staleEl.style.display = "none";
      return;
    }
    var gen = parseIso(lastData.generated_at);
    if (isNaN(gen)) {
      ageEl.innerHTML = "Data time unknown";
      staleEl.style.display = "inline";
      staleEl.innerHTML = "STALE?";
      return;
    }
    var ageMs = new Date().getTime() - gen;
    var mins = Math.max(0, Math.floor(ageMs / 60000));
    var txt = "Data is " + (mins < 1 ? "less than 1 min" : mins + " min") + " old (updated " + fmtTime(gen) + ")";
    if (lastError) { txt += " \u00b7 refresh failed: " + lastError; }
    ageEl.innerHTML = esc(txt);
    if (ageMs > STALE_MS || lastError) {
      staleEl.style.display = "inline";
      staleEl.innerHTML = ageMs > STALE_MS ? "STALE DATA" : "NOT REFRESHING";
    } else {
      staleEl.style.display = "none";
    }
  }

  function renderAll() {
    if (lastData) {
      renderWeather(lastData.weather);
      renderCalendar(lastData);
      renderSites(lastData.sites);
    }
    renderAge();
  }

  /* ---- Data loading (XMLHttpRequest only) ---- */
  function loadData() {
    var xhr;
    try {
      xhr = new XMLHttpRequest();
    } catch (e) {
      lastError = "no XHR";
      renderAge();
      return;
    }
    var url = DATA_URL + "?t=" + new Date().getTime();
    xhr.open("GET", url, true);
    xhr.timeout = 20000;
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) { return; }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          var d = JSON.parse(xhr.responseText);
          lastData = d;
          lastError = "";
        } catch (e2) {
          lastError = "bad data";
        }
      } else {
        lastError = xhr.status ? "HTTP " + xhr.status : "network";
      }
      renderAll();
    };
    xhr.ontimeout = function () { lastError = "timeout"; renderAll(); };
    try {
      xhr.send(null);
    } catch (e3) {
      lastError = "send failed";
      renderAll();
    }
  }

  function start() {
    tickClock();
    setInterval(tickClock, 1000);
    loadData();
    setInterval(loadData, REFRESH_MS);
    setInterval(renderAge, 30000);
    setTimeout(function () { window.location.reload(); }, FULL_RELOAD_MS);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") {
    start();
  } else {
    document.addEventListener("DOMContentLoaded", start, false);
  }
})();
