// Integration Tests for localStorage and DOM interactions (run against the real script.js)

QUnit.module('LocalStorage Integration', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    // Load `saved` into a pristine config as though the app were opened at noon on `todayIndex`
    const loadAsOf = (todayIndex, saved) => {
        if (saved !== undefined) {
            localStorage.setItem(DB.DBName, typeof saved === 'string' ? saved : JSON.stringify(saved));
        }
        const fresh = TestUtils.createFreshConfig();
        TestUtils.withFakeNow(TestUtils.noonOfDay(todayIndex), () => DB.loadConfig(fresh));
        return fresh;
    };

    QUnit.test('Database is named for the year of Easter', function(assert) {
        assert.equal(DB.DBName, Easter.getFullYear() + 'reditusmen', 'DB name is the Easter year plus reditusmen');
    });

    QUnit.test('DB saves configuration to localStorage', function(assert) {
        config.curIndex = 5;
        config.days[5].results.sl = true;
        DB.saveConfig(config);

        const saved = TestUtils.getSaved();
        assert.ok(saved, 'Configuration saved to localStorage');
        assert.equal(saved.curIndex, 5, 'curIndex saved correctly');
        assert.equal(saved.startDate, config.startDate, 'startDate saved correctly');
        assert.equal(saved.days.length, 90, 'All 90 days saved');
        assert.strictEqual(saved.days[5].results.sl, true, 'Checked practice saved');
        assert.strictEqual(saved.days[5].results.cs, false, 'Unchecked practice saved');
    });

    QUnit.test('DB loads checkmarks from localStorage', function(assert) {
        const saved = TestUtils.createFreshConfig();
        saved.days[0].results.sl = true;
        saved.days[5].results.cs = true;
        saved.days[5].results.ex = true;

        const loaded = loadAsOf(20, saved);
        assert.strictEqual(loaded.days[0].results.sl, true, 'Day 1 checkmark loaded');
        assert.strictEqual(loaded.days[5].results.cs, true, 'Day 6 checkmark loaded');
        assert.strictEqual(loaded.days[5].results.ex, true, 'Second day 6 checkmark loaded');
        assert.strictEqual(loaded.days[5].results.sl, false, 'Unchecked practices stay unchecked');
        assert.strictEqual(loaded.days[6].results.cs, false, 'Other days stay unchecked');
    });

    QUnit.test('Nothing saved leaves the defaults', function(assert) {
        const loaded = loadAsOf(20);
        assert.deepEqual(loaded, TestUtils.createFreshConfig(), 'Config is unchanged');
    });

    QUnit.test('Unreadable saved data leaves the defaults', function(assert) {
        assert.deepEqual(loadAsOf(20, '{not valid json'), TestUtils.createFreshConfig(), 'Corrupt JSON is ignored');
        assert.deepEqual(loadAsOf(20, { curIndex: 3 }), TestUtils.createFreshConfig(), 'Saved data without days is ignored');
        assert.deepEqual(loadAsOf(20, { days: 'nope' }), TestUtils.createFreshConfig(), 'Saved data with invalid days is ignored');
    });

    QUnit.test('Future dates are reset to default values', function(assert) {
        const saved = TestUtils.createFreshConfig();
        saved.days[19].results.sl = true; // yesterday
        saved.days[20].results.sl = true; // today
        saved.days[21].results.sl = true; // tomorrow
        saved.days[60].results.cs = true; // far future

        const loaded = loadAsOf(20, saved);
        assert.strictEqual(loaded.days[19].results.sl, true, 'Yesterday is kept');
        assert.strictEqual(loaded.days[20].results.sl, true, 'Today is kept');
        assert.strictEqual(loaded.days[21].results.sl, false, 'Tomorrow is reset');
        assert.strictEqual(loaded.days[60].results.cs, false, 'Far future is reset');
    });

    QUnit.test('Data saved by the previous version is repaired', function(assert) {
        // Previous versions saved days 24 hours apart (drifting after daylight saving),
        // year-based week names, and on day 90 an object instead of a number for curIndex
        const legacy = {
            curIndex: { date: 1, week: 'week12', results: {} },
            startDate: config.startDate,
            days: config.days.map((d, k) => ({
                date: config.startDate + k * 24 * TestUtils.HOUR_MS + 5 * TestUtils.HOUR_MS,
                week: k < 6 ? 'week52' : 'week' + Math.ceil(k / 7),
                results: Object.assign({}, results, { sl: k < 3, ex: k === 6 })
            }))
        };

        const loaded = loadAsOf(30, legacy);
        const fresh = TestUtils.createFreshConfig();
        assert.strictEqual(loaded.curIndex, 0, 'Bad curIndex is not loaded');
        assert.deepEqual(loaded.days.map(d => d.date), fresh.days.map(d => d.date), 'Dates are rebuilt at local midnight');
        assert.deepEqual(loaded.days.map(d => d.week), fresh.days.map(d => d.week), 'Weeks are rebuilt as program weeks');
        assert.deepEqual(loaded.days.slice(0, 4).map(d => d.results.sl), [true, true, true, false], 'Checkmarks are kept by day number');
        assert.strictEqual(loaded.days[6].results.ex, true, 'Sunday workout is kept');
        assert.equal(loaded.days[6].week, loaded.days[0].week, 'Sunday workout now counts toward the first week');
    });

    QUnit.test('Saved data with missing or odd values loads safely', function(assert) {
        const saved = TestUtils.createFreshConfig();
        saved.days[0].results = { sl: true };                 // other practices missing
        saved.days[1].results = { sl: 'yes', cs: 1, ex: true, bogus: true }; // only real true counts
        delete saved.days[2].results;                         // no results at all
        saved.days.length = 10;                               // fewer than 90 days saved

        const loaded = loadAsOf(20, saved);
        assert.strictEqual(loaded.days[0].results.sl, true, 'Present practice is loaded');
        assert.strictEqual(loaded.days[0].results.cs, false, 'Missing practice defaults to false');
        assert.deepEqual(Object.keys(loaded.days[0].results).sort(), TestUtils.PRACTICE_IDS.slice().sort(), 'Day still has all 15 practices');
        assert.strictEqual(loaded.days[1].results.sl, false, 'Non-boolean value is not checked');
        assert.strictEqual(loaded.days[1].results.cs, false, 'Number value is not checked');
        assert.strictEqual(loaded.days[1].results.ex, true, 'Real true is checked');
        assert.notOk('bogus' in loaded.days[1].results, 'Unknown practices are not loaded');
        assert.deepEqual(loaded.days[2].results, results, 'Day without results stays at defaults');
        assert.deepEqual(loaded.days[15].results, results, 'Days missing from saved data stay at defaults');
        assert.equal(loaded.days.length, 90, 'Config still has 90 days');
    });
});

QUnit.module('Checklist', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    QUnit.test('All discipline checklist items exist and are accessible', function(assert) {
        TestUtils.PRACTICE_IDS.forEach(id => {
            const item = document.getElementById(id);
            assert.ok(item, `Item ${id} exists`);
            assert.equal(item.getAttribute('role'), 'checkbox', `${id} is announced as a checkbox`);
            assert.equal(item.getAttribute('tabindex'), '0', `${id} can be reached with the keyboard`);
            assert.equal(item.getAttribute('aria-checked'), 'false', `${id} starts unchecked`);
        });
    });

    QUnit.test('Clicking an item checks it and saves it', function(assert) {
        const item = document.getElementById('sl');
        item.click();

        assert.ok(item.classList.contains('checked'), 'Item has checked class');
        assert.equal(item.getAttribute('aria-checked'), 'true', 'Item is announced as checked');
        assert.strictEqual(config.days[0].results.sl, true, 'Config is updated');
        assert.strictEqual(TestUtils.getSaved().days[0].results.sl, true, 'Change is saved to localStorage');
        assert.strictEqual(config.days[0].results.cs, false, 'Other practices are untouched');
        assert.strictEqual(config.days[1].results.sl, false, 'Other days are untouched');
    });

    QUnit.test('Clicking a checked item unchecks it', function(assert) {
        const item = document.getElementById('cs');
        item.click();
        item.click();

        assert.notOk(item.classList.contains('checked'), 'Item no longer has checked class');
        assert.equal(item.getAttribute('aria-checked'), 'false', 'Item is announced as unchecked');
        assert.strictEqual(config.days[0].results.cs, false, 'Config is updated');
        assert.strictEqual(TestUtils.getSaved().days[0].results.cs, false, 'Change is saved to localStorage');
    });

    QUnit.test('Clicking text inside an item checks the item', function(assert) {
        document.getElementById('reading').click();
        assert.strictEqual(config.days[0].results.re, true, 'Clicking the reading name checks Daily Reading');

        document.getElementById('exDays').click();
        assert.strictEqual(config.days[0].results.ex, true, 'Clicking the workout count checks Exercise');
    });

    QUnit.test('Space and Enter check the focused item', function(assert) {
        const item = document.getElementById('mo');

        const space = TestUtils.pressKey(item, ' ');
        assert.strictEqual(config.days[0].results.mo, true, 'Space checks the item');
        assert.ok(space.defaultPrevented, 'Space does not scroll the page');

        TestUtils.pressKey(item, 'Enter');
        assert.strictEqual(config.days[0].results.mo, false, 'Enter unchecks the item');

        const other = TestUtils.pressKey(item, 'a');
        assert.strictEqual(config.days[0].results.mo, false, 'Other keys do nothing');
        assert.notOk(other.defaultPrevented, 'Other keys are left alone');
    });

    QUnit.test('Checklist shows the selected day', function(assert) {
        config.days[3].results.hh = true;
        config.days[3].results.pu = true;

        TestUtils.showDay(3);
        assert.ok(document.getElementById('hh').classList.contains('checked'), 'Day 4 shows its checked practice');
        assert.ok(document.getElementById('pu').classList.contains('checked'), 'Day 4 shows its second checked practice');
        assert.notOk(document.getElementById('sl').classList.contains('checked'), 'Day 4 shows unchecked practices unchecked');

        TestUtils.showDay(4);
        assert.notOk(document.getElementById('hh').classList.contains('checked'), 'Day 5 does not show day 4 checkmarks');
        assert.equal(document.getElementById('hh').getAttribute('aria-checked'), 'false', 'Day 5 announces it as unchecked');
    });

    QUnit.test('Checking an item only changes the selected day', function(assert) {
        TestUtils.showDay(10);
        document.getElementById('tv').click();

        assert.strictEqual(config.days[10].results.tv, true, 'Selected day is checked');
        assert.equal(config.days.filter(d => d.results.tv).length, 1, 'No other day is checked');
    });

    QUnit.test('Fasting item only shows on Wednesdays and Fridays', function(assert) {
        const fa = document.getElementById('fa');

        TestUtils.showDay(TestUtils.MONDAY);
        assert.ok(fa.hidden, 'Hidden on Monday');
        TestUtils.showDay(TestUtils.WEDNESDAY);
        assert.notOk(fa.hidden, 'Shown on Wednesday');
        TestUtils.showDay(TestUtils.THURSDAY);
        assert.ok(fa.hidden, 'Hidden on Thursday');
        TestUtils.showDay(TestUtils.FRIDAY);
        assert.notOk(fa.hidden, 'Shown on Friday');
        TestUtils.showDay(TestUtils.SUNDAY);
        assert.ok(fa.hidden, 'Hidden on Sunday');
    });

    QUnit.test('Fasting item is hidden on feast days', function(assert) {
        const feasts = TestUtils.wedFriFeastDays();
        if (feasts.length === 0) {
            assert.ok(true, 'No feast days fall on a Wednesday or Friday this year');
            return;
        }
        const fa = document.getElementById('fa');
        feasts.forEach(index => {
            TestUtils.showDay(index);
            assert.ok(fa.hidden, `Hidden on ${new Date(config.days[index].date).toDateString()}`);
        });
        TestUtils.showDay(TestUtils.wedFriFastDays()[0]);
        assert.notOk(fa.hidden, 'Shown on the first fast day');
        TestUtils.showDay(feasts[0]);
        assert.ok(fa.hidden, 'Hidden again when going back to a feast day');
    });
});

QUnit.module('Workout Tracking', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    const exDays = () => document.getElementById('exDays');

    QUnit.test('Counter starts at zero with a warning', function(assert) {
        assert.equal(exDays().innerText, '0', 'No workouts shows 0');
        assert.ok(exDays().classList.contains('warning'), 'Fewer than 3 is a warning');
        assert.notOk(exDays().classList.contains('success'), 'Fewer than 3 is not a success');
    });

    QUnit.test('Counter counts workouts in the selected week', function(assert) {
        document.getElementById('ex').click();
        assert.equal(exDays().innerText, '1', 'One workout shows 1');

        config.days[2].results.ex = true;
        TestUtils.showDay(1);
        assert.equal(exDays().innerText, '2', 'Two workouts shows 2 from another day that week');
        assert.ok(exDays().classList.contains('warning'), 'Two workouts is still a warning');
    });

    QUnit.test('Three workouts in a week is a success', function(assert) {
        [0, 2, 4].forEach(i => { config.days[i].results.ex = true; });
        TestUtils.showDay(5);

        assert.equal(exDays().innerText, '3', 'Three workouts shows 3');
        assert.ok(exDays().classList.contains('success'), 'Three workouts is a success');
        assert.notOk(exDays().classList.contains('warning'), 'Three workouts is not a warning');

        config.days[5].results.ex = true;
        TestUtils.showDay(5);
        assert.equal(exDays().innerText, '4', 'A fourth workout shows 4');
        assert.ok(exDays().classList.contains('success'), 'More than three is still a success');
    });

    QUnit.test('Weeks run Monday through Sunday', function(assert) {
        config.days[6].results.ex = true;

        TestUtils.showDay(0);
        assert.equal(exDays().innerText, '1', 'Sunday workout counts for that week\'s Monday');
        TestUtils.showDay(7);
        assert.equal(exDays().innerText, '0', 'Sunday workout does not count for the next Monday');
    });

    QUnit.test('Workouts in other weeks are not counted', function(assert) {
        [0, 1, 2].forEach(i => { config.days[i].results.ex = true; });
        config.days[84].results.ex = true;

        TestUtils.showDay(10);
        assert.equal(exDays().innerText, '0', 'Second week has no workouts');
        TestUtils.showDay(89);
        assert.equal(exDays().innerText, '1', 'Final (6 day) week counts its own workout');
    });
});

QUnit.module('Date Navigation', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    const title = () => document.getElementById('daycount').innerText;
    const reading = () => document.getElementById('reading').innerText;

    QUnit.test('Title and reading follow the selected day', function(assert) {
        assert.equal(title(), 'Day 1 Checklist', 'Day 1 title');
        assert.equal(reading(), 'Matthew Chapter 1', 'Day 1 reading');

        TestUtils.showDay(28);
        assert.equal(title(), 'Day 29 Checklist', 'Day 29 title');
        assert.equal(reading(), 'Mark Chapter 1', 'Day 29 reading');
    });

    QUnit.test('Day 90 displays without errors', function(assert) {
        // Regression: day 90 used to crash and had no reading
        TestUtils.showDay(89);

        assert.equal(title(), 'Day 90 Checklist', 'Day 90 title');
        assert.equal(reading(), '1 Corinthians Chapter 15', 'Day 90 reading');
        document.getElementById('sl').click();
        assert.strictEqual(config.days[89].results.sl, true, 'Day 90 can be checked off');
    });

    QUnit.test('Date picker is limited to the 90 days', function(assert) {
        assert.equal(datePicker.config.minDate.getTime(), config.days[0].date, 'Earliest selectable date is day 1');
        assert.equal(datePicker.config.maxDate.getTime(), config.days[89].date, 'Latest selectable date is day 90');
    });

    QUnit.test('Picking a date shows that day', function(assert) {
        config.days[40].results.ne = true;
        datePicker.setDate(new Date(config.days[40].date), true);

        assert.strictEqual(config.curIndex, 40, 'Picked day is selected');
        assert.equal(title(), 'Day 41 Checklist', 'Title shows the picked day');
        assert.equal(reading(), readings[40], 'Reading shows the picked day');
        assert.ok(document.getElementById('ne').classList.contains('checked'), 'Checklist shows the picked day');
    });

    QUnit.test('Picking a date after daylight saving starts shows the right day', function(assert) {
        // Regression: later days used to be saved an hour off and could fail to match
        [70, 77, 80, 89].forEach(index => {
            datePicker.setDate(new Date(config.days[index].date), true);
            assert.strictEqual(config.curIndex, index, `Picking day ${index + 1} selects it`);
        });
    });

    QUnit.test('Today button goes to today', function(assert) {
        TestUtils.showDay(3);
        TestUtils.withFakeNow(TestUtils.noonOfDay(50), () => document.getElementById('goToToday').click());

        assert.strictEqual(config.curIndex, 50, 'Today is selected');
        assert.equal(title(), 'Day 51 Checklist', 'Title shows today');
        assert.equal(datePicker.selectedDates[0].getTime(), config.days[50].date, 'Date picker shows today');
    });

    QUnit.test('Today button after Easter goes to day 90', function(assert) {
        const afterEaster = config.days[89].date + 5 * 24 * TestUtils.HOUR_MS;
        TestUtils.withFakeNow(afterEaster, () => document.getElementById('goToToday').click());

        assert.strictEqual(config.curIndex, 89, 'Day 90 is selected');
        assert.equal(title(), 'Day 90 Checklist', 'Title shows day 90');
        assert.equal(datePicker.selectedDates[0].getTime(), config.days[89].date, 'Date picker shows day 90');
    });

    QUnit.test('Today button before the program goes to day 1', function(assert) {
        TestUtils.showDay(30);
        const before = config.days[0].date - 5 * 24 * TestUtils.HOUR_MS;
        TestUtils.withFakeNow(before, () => document.getElementById('goToToday').click());

        assert.strictEqual(config.curIndex, 0, 'Day 1 is selected');
        assert.equal(datePicker.selectedDates[0].getTime(), config.days[0].date, 'Date picker shows day 1');
    });
});

QUnit.module('New Day Rollover', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    // Pretend the app was last looked at on `seenIndex` and it is now noon on `nowIndex`
    const rollover = (seenIndex, nowIndex, trigger) => {
        lastSeenDay = new Date(config.days[seenIndex].date).toDateString();
        TestUtils.withFakeNow(TestUtils.noonOfDay(nowIndex), trigger || checkForNewDay);
    };

    QUnit.test('App moves to the new day when the date changes', function(assert) {
        TestUtils.showDay(9);
        rollover(9, 10);

        assert.strictEqual(config.curIndex, 10, 'The new day is selected');
        assert.equal(document.getElementById('daycount').innerText, 'Day 11 Checklist', 'Title shows the new day');
        assert.equal(datePicker.selectedDates[0].getTime(), config.days[10].date, 'Date picker shows the new day');
        assert.equal(lastSeenDay, new Date(config.days[10].date).toDateString(), 'The new day is remembered');
    });

    QUnit.test('Checkmarks land on the new day after a rollover', function(assert) {
        TestUtils.showDay(9);
        document.getElementById('sl').click();
        rollover(9, 10);

        assert.notOk(document.getElementById('sl').classList.contains('checked'), 'New day starts unchecked');
        document.getElementById('cs').click();
        assert.strictEqual(config.days[10].results.cs, true, 'Check goes to the new day');
        assert.strictEqual(config.days[9].results.cs, false, 'Yesterday is not changed');
        assert.strictEqual(config.days[9].results.sl, true, 'Yesterday keeps its checkmark');
    });

    QUnit.test('Nothing changes while the date is the same', function(assert) {
        // Viewing an earlier day should not be interrupted during the same day
        TestUtils.showDay(4);
        rollover(10, 10);

        assert.strictEqual(config.curIndex, 4, 'The day being viewed stays selected');
    });

    QUnit.test('Returning to the app triggers the check', function(assert) {
        TestUtils.showDay(9);
        rollover(9, 10, () => window.dispatchEvent(new Event('focus')));
        assert.strictEqual(config.curIndex, 10, 'Window focus moves to the new day');

        rollover(10, 11, () => window.dispatchEvent(new Event('pageshow')));
        assert.strictEqual(config.curIndex, 11, 'Page show moves to the new day');

        rollover(11, 12, () => document.dispatchEvent(new Event('visibilitychange')));
        assert.strictEqual(config.curIndex, 12, 'Becoming visible moves to the new day');
    });
});

QUnit.module('Observance Report', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    const reportToggle = () => document.getElementById('reportOn');

    QUnit.test('Toggle switches between the checklist and the report', function(assert) {
        TestUtils.showDay(6);
        reportToggle().click();

        assert.equal(document.getElementById('daycount').innerText, 'Observance Report', 'Title shows the report');
        assert.ok(document.getElementById('checklistInput').classList.contains('inActive'), 'Checklist is hidden');
        assert.ok(document.getElementById('calendarReport').classList.contains('active'), 'Report is shown');
        assert.ok(document.getElementById('pageLogo').src.endsWith('images/report.png'), 'Logo is the report icon');

        reportToggle().click();
        assert.equal(document.getElementById('daycount').innerText, 'Day 7 Checklist', 'Title returns to the day');
        assert.notOk(document.getElementById('checklistInput').classList.contains('inActive'), 'Checklist is shown again');
        assert.notOk(document.getElementById('calendarReport').classList.contains('active'), 'Report is hidden again');
        assert.ok(document.getElementById('pageLogo').src.endsWith('images/checklist.png'), 'Logo is the checklist icon');
    });

    QUnit.test('Report draws a calendar covering the 90 days', async function(assert) {
        reportToggle().click();
        const cells = await TestUtils.waitFor(() => {
            const found = document.querySelectorAll('#cal-heatmap rect.ch-subdomain-bg');
            return found.length >= 90 ? found : null;
        });

        assert.ok(cells.length >= 90, `Calendar has a cell for each day (${cells.length} drawn)`);
        assert.equal(document.querySelectorAll('#cal-heatmap .ch-domain').length, 4, 'Calendar shows 4 months');
    });
});

QUnit.module('Version', function() {
    QUnit.test('Footer shows the version from the meta tag', function(assert) {
        const version = document.querySelector('meta[name="version"]').content;
        assert.equal(document.getElementById('version').innerText, 'v' + version, 'Footer matches the meta tag');
    });
});
