// Enter Easter and calculate backwards
// MUST BE IN MM/DD/YYYY format to account for timezone issues
const Easter = new Date('03/28/2027');
const year = Easter.getFullYear();
const DAY_MS = 24 * 60 * 60 * 1000;
const TOTAL_DAYS = 90;
// Get our Easter date and set start to 90 days earlier
const start = new Date(Easter);
start.setDate(start.getDate() - TOTAL_DAYS);
console.log("Start Date of Exodus 90 is: " + start.toDateString());
// Default everything to unchecked for all days
const results = {
  "sl": false, "cs": false, "ex": false,
  "pc": false, "tv": false, "al": false,
  "sn": false, "mu": false, "pu": false,
  "fa": false, "hh": false, "mo": false,
  "ne": false, "re": false, "ci": false
};
// Setup our primary localstorage data structure
// Each day is built from calendar dates (not start + n * 24h) so every day
// lands on local midnight, even across daylight saving changes.
// Easter is a Sunday, so day 1 is always a Monday and the program weeks
// (used for the workout counter) run Monday through Sunday.
const ninetyDays = Array.from({ length: TOTAL_DAYS }, (v, k) => {
  const newDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k);
  return {
    "date": newDay.getTime(),
    "week": "week" + (Math.floor(k / 7) + 1),
    "results": Object.assign({}, results)
  }
});
// Default Configuration for all 90 days
const config = {
  "curIndex": 0,
  "startDate": start.getTime(),
  "days": ninetyDays,
}

// Readings
const books = {
  "Matthew": 28,
  "Mark": 16,
  "Luke": 24,
  "John": 21
}
const readings = Object.entries(books).flatMap((b) => {
  const chapters = [];
  for (var i = 1; i <= b[1]; i++) {
    chapters.push(b[0] + " Chapter " + i);
  };
  return chapters;
});
// The four Gospels are 89 chapters... day 90 (Holy Saturday) finishes with the Resurrection chapter
readings.push("1 Corinthians Chapter 15");

// Storage
const DB = {
  "DBName": year + "reditusmen",
  "saveConfig": function (c) {
    localStorage.setItem(this.DBName, JSON.stringify(c));
  },
  "loadConfig": function (c) {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(this.DBName));
    } catch (e) {
      console.log("Saved values in localStorage could not be read... using defaults.");
    }
    if (!saved || !Array.isArray(saved.days)) {
      console.log("No existing saved values from localStorage... using defaults.");
      return;
    }
    // Only the checkmarks are taken from saved data, matched by day number.
    // Dates and weeks are always rebuilt above, which repairs anything saved
    // by an earlier version or in a different timezone.
    const now = Date.now();
    c.days.forEach((d, i) => {
      const s = saved.days[i];
      // Ealier bug means days in the future always stay at the default... even on saved data
      if (!s || !s.results || d.date > now) { return; }
      Object.keys(results).forEach((k) => { d.results[k] = s.results[k] === true; });
    });
  }
}

// intialize our heatmap
const cal = new CalHeatmap();

// A calendar date as a YYYYMMDD number, the format used in feastDays.js
function dateKey(date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

// The reverse of dateKey... null if the number is not a real calendar date
function dateFromKey(key) {
  if (!Number.isInteger(key)) { return null; }
  const date = new Date(Math.floor(key / 10000), Math.floor(key / 100) % 100 - 1, key % 100);
  return dateKey(date) === key ? date : null;
}

// Turn the lists in feastDays.js into one set of YYYYMMDD numbers. Every year
// is combined (the year a date is listed under is only for keeping the file
// tidy), single days and [from, to] ranges are both allowed, and anything that
// is not a real date is skipped rather than breaking the app.
function expandFeastDays(data) {
  const days = new Set();
  const skip = (entry) => console.log("Ignoring feast day entry that is not a valid date: " + JSON.stringify(entry));
  Object.values(data || {}).forEach((entries) => {
    if (!Array.isArray(entries)) { return skip(entries); }
    entries.forEach((entry) => {
      const range = Array.isArray(entry) ? entry : [entry, entry];
      const from = dateFromKey(range[0]);
      const to = dateFromKey(range[1]);
      // Ranges longer than a year are certainly a typo
      if (range.length !== 2 || !from || !to || to < from || (to - from) > 366 * DAY_MS) { return skip(entry); }
      for (let d = from; d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        days.add(dateKey(d));
      }
    });
  });
  return days;
}

// feastDays comes from feastDays.js... if that file is missing every Wednesday and Friday is a fast day
const feastDaySet = expandFeastDays(typeof feastDays !== "undefined" ? feastDays : {});

// Feast days have no fasting or abstaining
function isFeastDay(date) {
  return feastDaySet.has(dateKey(date));
}

// Fasting is only on Wednesdays and Fridays, and never on a feast day
function isFastDay(date) {
  return (date.getDay() === 3 || date.getDay() === 5) && !isFeastDay(date);
}

// The practices that apply on a given day... the checklist and the report both use this
function practicesFor(date) {
  const fast = isFastDay(date);
  return Object.keys(results).filter((k) => k !== "fa" || fast);
}

// Which day of the program (0 = day 1) a calendar date is, ignoring time of day and timezone shifts
function dayNumber(date) {
  const from = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const to = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((to - from) / DAY_MS);
}

function setResults(c) {
  const day = c.days[c.curIndex];
  Object.entries(day.results).forEach(([n, v]) => {
    const element = document.getElementById(n);
    element.classList.toggle("checked", v);
    element.setAttribute("aria-checked", v ? "true" : "false");
  });
  document.getElementById("fa").hidden = !isFastDay(new Date(day.date));
  // Get weekly workout totals
  const exTotal = c.days.filter((d) => d.week === day.week && d.results.ex).length;
  const ex = document.getElementById("exDays");
  // Set weekly workout totals
  ex.innerText = exTotal;
  ex.classList.toggle("warning", exTotal < 3);
  ex.classList.toggle("success", exTotal >= 3);
  document.getElementById("reading").innerText = readings[c.curIndex];
}

function getClosestToToday(c) {
  getValidDateAndSetIndex(c, new Date());
}

// Days before the program show day 1, days after it show day 90
function getValidDateAndSetIndex(conf, date) {
  conf.curIndex = Math.min(Math.max(dayNumber(date), 0), conf.days.length - 1);
  DB.saveConfig(conf);
}

function setTitle(conf) {
  const checklistInput = document.getElementById("checklistInput");
  const daycount = document.getElementById("daycount");
  const pageLogo = document.getElementById("pageLogo")

  if (checklistInput.classList.contains("inActive")) {
    daycount.innerText = "Observance Report";
    pageLogo.src = "images/report.png";
  } else {
    daycount.innerText = "Day " + (conf.curIndex + 1) + " Checklist";
    pageLogo.src = "images/checklist.png";
  }
};

// Each day is the share of that day's practices completed (0 to 1), so a
// perfect day is the same color whether or not it is a fasting day
function getHeatMapData(conf) {
  return conf.days.map((d) => {
    const practices = practicesFor(new Date(d.date));
    const count = practices.filter((k) => d.results[k] === true).length;
    return { date: d.date, value: count / practices.length };
  });
}

// Tooltip for one day of the report... value is that day's share from getHeatMapData
function getHeatMapTooltip(value, date, label) {
  // Days outside of the 90 have no data
  if (value === null || value === undefined) { return label; }
  const total = practicesFor(date).length;
  return (Math.round(value * total) + " of " + total + " on " + label);
}

function setHeatMap(conf) {
  const dataResults = getHeatMapData(conf);
  // Draw our heatmap
  cal.paint({
    verticalOrientation: true,
    range: 4,
    domain: {
      type: 'month',
      padding: [10, 0, 0, 0],
      label: { position: 'top' }
    },
    subDomain: {
      type: 'xDay',
      radius: 2,
      width: 25,
      height: 25,
      label: 'D'
    },
    date: { start: start },
    highlight: [new Date()],
    theme: 'light',
    data: {
      source: dataResults,
      type: 'json',
      x: 'date',
      y: 'value',
      groupY: 'sum'
    },
    scale: {
      color: {
        type: 'linear',
        range: ['#e8fff0', '#0b3b0b'],
        domain: [0, 1]
      }
    },
  }, [
    [
      Tooltip, {
        text: (d, v, djs) => getHeatMapTooltip(v, djs.toDate(), djs.format('MMM D'))
      }
    ]
  ]);
}

DB.loadConfig(config);
const listContainer = document.getElementById("list-container");

function toggleItem(target) {
  const item = target.closest ? target.closest("li") : null;
  if (!item || !listContainer.contains(item)) { return false; }
  const day = config.days[config.curIndex];
  if (!day.results.hasOwnProperty(item.id)) { return false; }
  day.results[item.id] = !day.results[item.id];
  DB.saveConfig(config);
  setResults(config);
  return true;
}

listContainer.addEventListener("click", (e) => { toggleItem(e.target); });
// Space or Enter checks the focused item, same as a native checkbox
listContainer.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && toggleItem(e.target)) {
    e.preventDefault();
  }
});

const reportToggle = document.getElementById("reportOn");
const calendarReport = document.getElementById("calendarReport");
const checklistInput = document.getElementById("checklistInput");
const ch_containers = document.getElementsByClassName("ch-container");

reportToggle.addEventListener("change", () => {
  // Only draw the report when it is being shown
  if (reportToggle.checked) {
    setHeatMap(config);
  }
  checklistInput.classList.toggle("inActive", reportToggle.checked);
  calendarReport.classList.toggle("active", reportToggle.checked);
  for (var i = 0; i < ch_containers.length; i++) {
    ch_containers[i].classList.toggle("inActive", !reportToggle.checked);
  }
  setTitle(config);
});

const datePicker = document.getElementById("view-date").flatpickr({
  enableTime: false,
  dateFormat: "l M j, Y",
  minDate: ninetyDays[0].date,
  maxDate: ninetyDays[TOTAL_DAYS - 1].date,
  onChange: (date, dString, inst) => {
    if (!date[0]) { return; }
    getValidDateAndSetIndex(config, date[0]);
    setTitle(config);
    setResults(config);
  },
});

function showToday() {
  getClosestToToday(config);
  datePicker.setDate(config.days[config.curIndex].date);
  setTitle(config);
  setResults(config);
}

document.getElementById("goToToday").addEventListener("click", showToday);

// The app is often left open (or installed) for days at a time, so move to
// the new day whenever the calendar date changes
let lastSeenDay = new Date().toDateString();
function checkForNewDay() {
  const now = new Date().toDateString();
  if (now === lastSeenDay) { return; }
  lastSeenDay = now;
  showToday();
  if (reportToggle.checked) {
    setHeatMap(config);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { checkForNewDay(); }
});
window.addEventListener("focus", checkForNewDay);
window.addEventListener("pageshow", checkForNewDay);
setInterval(checkForNewDay, 60 * 1000);

// Show the version from the meta tag in index.html
const versionMeta = document.querySelector('meta[name="version"]');
if (versionMeta) {
  document.getElementById("version").innerText = "v" + versionMeta.content;
}

// Setup Initial Screen view
showToday();
