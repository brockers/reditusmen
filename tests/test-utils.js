// Test utilities and helpers
//
// The tests run against the real script.js. Nothing in here is tied to a
// particular year: everything is derived from the Easter date in script.js,
// so the suite keeps working when that date is updated.
const TestUtils = {
    PRACTICE_IDS: ['sl', 'cs', 'ex', 'pc', 'tv', 'al', 'sn', 'mu', 'pu', 'fa', 'hh', 'mo', 'ne', 're', 'ci'],
    HOUR_MS: 60 * 60 * 1000,

    // Day indexes (0 = day 1) for one ordinary week: the first week with no feast
    // day on its Wednesday or Friday. Day 1 is always a Monday, so every 7th day is a Monday.
    // These are getters because script.js has not loaded yet when this file runs.
    get MONDAY() {
        const feast = i => config.days[i] && isFeastDay(new Date(config.days[i].date));
        const first = config.days.findIndex((d, i) => i % 7 === 0 && i + 6 < config.days.length && !feast(i + 2) && !feast(i + 4));
        return first === -1 ? 0 : first;
    },
    get WEDNESDAY() { return this.MONDAY + 2; },
    get THURSDAY() { return this.MONDAY + 3; },
    get FRIDAY() { return this.MONDAY + 4; },
    get SUNDAY() { return this.MONDAY + 6; },

    // Indexes of every Wednesday and Friday in the program
    wednesdaysAndFridays: function() {
        return config.days.map((d, i) => i).filter(i => [3, 5].includes(new Date(config.days[i].date).getDay()));
    },

    // Indexes of the Wednesdays and Fridays that are feast days (no fasting)
    wedFriFeastDays: function() {
        return this.wednesdaysAndFridays().filter(i => isFeastDay(new Date(config.days[i].date)));
    },

    // Indexes of the Wednesdays and Fridays on which fasting applies
    wedFriFastDays: function() {
        return this.wednesdaysAndFridays().filter(i => !isFeastDay(new Date(config.days[i].date)));
    },

    // Replace localStorage with an in-memory copy so the tests never touch real saved data
    mockLocalStorage: function() {
        const storage = {};
        const mockStorage = {
            getItem: function(key) {
                return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
            },
            setItem: function(key, value) {
                storage[key] = String(value);
            },
            removeItem: function(key) {
                delete storage[key];
            },
            clear: function() {
                Object.keys(storage).forEach(key => delete storage[key]);
            }
        };

        Object.defineProperty(window, 'localStorage', {
            value: mockStorage,
            writable: true,
            configurable: true
        });

        return mockStorage;
    },

    // What is currently saved under the app's key (null if nothing)
    getSaved: function() {
        return JSON.parse(localStorage.getItem(DB.DBName));
    },

    // A pristine config in the same shape script.js builds, for testing DB.loadConfig
    createFreshConfig: function() {
        return {
            curIndex: 0,
            startDate: config.startDate,
            days: config.days.map(d => ({
                date: d.date,
                week: d.week,
                results: Object.assign({}, results)
            }))
        };
    },

    // Noon on a given program day (0 = day 1)... a safe "now" for that day
    noonOfDay: function(index) {
        return config.days[index].date + 12 * this.HOUR_MS;
    },

    // Run fn as though the current time were `ms`. Explicit dates still work normally.
    withFakeNow: function(ms, fn) {
        const RealDate = Date;
        class FakeDate extends RealDate {
            constructor(...args) {
                if (args.length === 0) {
                    super(ms);
                } else {
                    super(...args);
                }
            }
            static now() {
                return ms;
            }
        }
        window.Date = FakeDate;
        try {
            return fn();
        } finally {
            window.Date = RealDate;
        }
    },

    // Put the app back to a known state: nothing checked, day 1, checklist showing, nothing saved
    resetApp: function() {
        localStorage.clear();
        config.days.forEach(d => {
            Object.keys(results).forEach(k => { d.results[k] = false; });
        });
        const reportToggle = document.getElementById('reportOn');
        if (reportToggle.checked) {
            reportToggle.click();
        }
        this.showDay(0);
        lastSeenDay = new Date().toDateString();
    },

    // Show a program day (0 = day 1) the same way picking it in the date picker would
    showDay: function(index) {
        getValidDateAndSetIndex(config, new Date(config.days[index].date));
        setTitle(config);
        setResults(config);
    },

    // Press a key on an element the way a keyboard user would
    pressKey: function(element, key) {
        const event = new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
        element.dispatchEvent(event);
        return event;
    },

    // Wait until check() returns something truthy (the heatmap draws asynchronously)
    waitFor: function(check, timeoutMs = 3000) {
        return new Promise((resolve, reject) => {
            const started = Date.now();
            const poll = () => {
                const value = check();
                if (value) {
                    resolve(value);
                } else if (Date.now() - started > timeoutMs) {
                    reject(new Error('Timed out waiting for condition'));
                } else {
                    setTimeout(poll, 25);
                }
            };
            poll();
        });
    }
};

// Must happen before script.js loads (it reads and writes saved data as soon as it runs)
TestUtils.mockLocalStorage();
