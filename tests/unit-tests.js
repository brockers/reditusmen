// Unit Tests for Core Functions (run against the real script.js)

QUnit.module('Program Dates', function() {
    QUnit.test('Easter is a Sunday', function(assert) {
        assert.equal(Easter.getDay(), 0, 'Easter date in script.js falls on a Sunday');
    });

    QUnit.test('Program starts 90 days before Easter, on a Monday', function(assert) {
        const expectedStart = new Date(Easter.getFullYear(), Easter.getMonth(), Easter.getDate() - 90);

        assert.equal(start.getTime(), expectedStart.getTime(), 'Start date is 90 calendar days before Easter');
        assert.equal(start.getDay(), 1, 'Start date is a Monday');
        assert.equal(config.startDate, start.getTime(), 'Config records the start date');
        assert.equal(config.days[0].date, start.getTime(), 'Day 1 is the start date');
    });

    QUnit.test('Program has exactly 90 days and ends on Holy Saturday', function(assert) {
        const holySaturday = new Date(Easter.getFullYear(), Easter.getMonth(), Easter.getDate() - 1);

        assert.equal(config.days.length, 90, 'Configuration has 90 days');
        assert.equal(config.days[89].date, holySaturday.getTime(), 'Day 90 is the day before Easter');
        assert.equal(new Date(config.days[89].date).getDay(), 6, 'Day 90 is a Saturday');
    });

    QUnit.test('Every day is local midnight of the next calendar day', function(assert) {
        assert.expect(180);
        config.days.forEach((day, index) => {
            const date = new Date(day.date);
            const expected = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);

            // Guards against daylight saving shifting later days off midnight
            assert.equal(date.getHours() * 60 + date.getMinutes(), 0, `Day ${index + 1} is at local midnight`);
            assert.equal(date.toDateString(), expected.toDateString(), `Day ${index + 1} is ${expected.toDateString()}`);
        });
    });
});

QUnit.module('Week Calculations', function() {
    QUnit.test('Weeks are program weeks counted from day 1', function(assert) {
        assert.expect(90);
        config.days.forEach((day, index) => {
            assert.equal(day.week, 'week' + (Math.floor(index / 7) + 1), `Day ${index + 1} is in ${day.week}`);
        });
    });

    QUnit.test('Every week runs Monday through Sunday', function(assert) {
        const weeks = {};
        config.days.forEach(day => {
            (weeks[day.week] = weeks[day.week] || []).push(new Date(day.date));
        });

        assert.equal(Object.keys(weeks).length, 13, 'The program has 13 weeks');
        Object.entries(weeks).forEach(([week, dates]) => {
            assert.equal(dates[0].getDay(), 1, `${week} starts on a Monday`);
            if (week === 'week13') {
                assert.equal(dates.length, 6, 'week13 has 6 days (ends on Holy Saturday)');
            } else {
                assert.equal(dates.length, 7, `${week} has 7 days`);
                assert.equal(dates[6].getDay(), 0, `${week} ends on a Sunday`);
            }
        });
    });

    QUnit.test('The first Sunday belongs to the first week', function(assert) {
        // The old year-based weeks split the week containing New Year's Day
        assert.equal(config.days[6].week, config.days[0].week, 'Day 7 (Sunday) is in the same week as day 1 (Monday)');
        assert.notEqual(config.days[7].week, config.days[6].week, 'Day 8 (Monday) starts a new week');
    });
});

QUnit.module('Day Number Calculation', function() {
    QUnit.test('dayNumber counts calendar days from the start', function(assert) {
        const dayBefore = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);

        assert.equal(dayNumber(start), 0, 'Start date is day number 0');
        assert.equal(dayNumber(dayBefore), -1, 'The day before the start is -1');
        assert.equal(dayNumber(Easter), 90, 'Easter is day number 90 (one past the end)');
    });

    QUnit.test('dayNumber ignores the time of day', function(assert) {
        const y = start.getFullYear(), m = start.getMonth(), d = start.getDate();

        assert.equal(dayNumber(new Date(y, m, d, 0, 0, 1)), 0, 'Just after midnight is still day 1');
        assert.equal(dayNumber(new Date(y, m, d, 12, 0, 0)), 0, 'Noon is still day 1');
        assert.equal(dayNumber(new Date(y, m, d, 23, 59, 59)), 0, 'Just before midnight is still day 1');
        assert.equal(dayNumber(new Date(y, m, d + 1, 0, 0, 0)), 1, 'Midnight starts day 2');
    });

    QUnit.test('dayNumber is right for every day, including across daylight saving', function(assert) {
        assert.expect(180);
        config.days.forEach((day, index) => {
            assert.equal(dayNumber(new Date(day.date)), index, `Day ${index + 1} at midnight`);
            const d = new Date(day.date);
            // Built from calendar parts because the day daylight saving starts is only 23 hours long
            const evening = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 30);
            assert.equal(dayNumber(evening), index, `Day ${index + 1} late in the evening`);
        });
    });
});

QUnit.module('Day Selection', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    QUnit.test('Dates inside the program select that day', function(assert) {
        getValidDateAndSetIndex(config, new Date(config.days[41].date));
        assert.strictEqual(config.curIndex, 41, 'Day 42 selects index 41');

        getValidDateAndSetIndex(config, new Date(config.days[0].date));
        assert.strictEqual(config.curIndex, 0, 'Day 1 selects index 0');
    });

    QUnit.test('Dates before the program select day 1', function(assert) {
        config.curIndex = 30;
        getValidDateAndSetIndex(config, new Date(start.getFullYear(), start.getMonth(), start.getDate() - 45));
        assert.strictEqual(config.curIndex, 0, 'A date before the start selects index 0');
    });

    QUnit.test('Day 90 and later select day 90 as a number', function(assert) {
        // Regression: this used to store the whole day object and crash the app
        getValidDateAndSetIndex(config, new Date(config.days[89].date));
        assert.strictEqual(config.curIndex, 89, 'Holy Saturday selects index 89');

        getValidDateAndSetIndex(config, new Date(Easter));
        assert.strictEqual(config.curIndex, 89, 'Easter selects index 89');

        getValidDateAndSetIndex(config, new Date(Easter.getFullYear(), Easter.getMonth() + 3, 1));
        assert.strictEqual(config.curIndex, 89, 'A date long after Easter selects index 89');
    });

    QUnit.test('Selecting a day saves it', function(assert) {
        getValidDateAndSetIndex(config, new Date(config.days[12].date));
        assert.strictEqual(TestUtils.getSaved().curIndex, 12, 'Selected day is saved to localStorage');
    });

    QUnit.test('getClosestToToday uses the current date', function(assert) {
        TestUtils.withFakeNow(TestUtils.noonOfDay(33), () => getClosestToToday(config));
        assert.strictEqual(config.curIndex, 33, 'During the program it selects today');

        TestUtils.withFakeNow(config.days[0].date - 10 * 24 * TestUtils.HOUR_MS, () => getClosestToToday(config));
        assert.strictEqual(config.curIndex, 0, 'Before the program it selects day 1');

        TestUtils.withFakeNow(config.days[89].date + 10 * 24 * TestUtils.HOUR_MS, () => getClosestToToday(config));
        assert.strictEqual(config.curIndex, 89, 'After the program it selects day 90');
    });
});

QUnit.module('Daily Practices', function() {
    // Dates for one ordinary week of the program, Monday through Sunday
    const weekDates = () => config.days.slice(TestUtils.MONDAY, TestUtils.MONDAY + 7).map(d => new Date(d.date));

    QUnit.test('Fasting is only on Wednesdays and Fridays', function(assert) {
        const expected = [false, false, true, false, true, false, false];
        const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

        weekDates().forEach((date, i) => {
            assert.strictEqual(isFastDay(date), expected[i], `${names[i]} ${expected[i] ? 'is' : 'is not'} a fast day`);
        });
    });

    QUnit.test('No fasting on Wednesdays and Fridays that are feast days', function(assert) {
        const feasts = TestUtils.wedFriFeastDays();
        if (feasts.length === 0) {
            assert.ok(true, 'No feast days fall on a Wednesday or Friday this year');
            return;
        }
        feasts.forEach(index => {
            const date = new Date(config.days[index].date);
            assert.strictEqual(isFastDay(date), false, `${date.toDateString()} is not a fast day`);
            assert.equal(practicesFor(date).length, 14, `${date.toDateString()} has 14 practices`);
            assert.notOk(practicesFor(date).includes('fa'), `${date.toDateString()} does not include fasting`);
        });
    });

    QUnit.test('Every other Wednesday and Friday is a fast day', function(assert) {
        const fasts = TestUtils.wedFriFastDays();
        assert.ok(fasts.length > 0, 'The program still has fast days');
        fasts.forEach(index => {
            const date = new Date(config.days[index].date);
            assert.strictEqual(isFastDay(date), true, `${date.toDateString()} is a fast day`);
        });
    });

    QUnit.test('A feast day on another weekday changes nothing', function(assert) {
        const index = config.days.findIndex(d => {
            const date = new Date(d.date);
            return isFeastDay(date) && ![3, 5].includes(date.getDay());
        });
        if (index === -1) {
            assert.ok(true, 'Every feast day this year is a Wednesday or Friday');
            return;
        }
        const date = new Date(config.days[index].date);
        assert.strictEqual(isFastDay(date), false, `${date.toDateString()} is not a fast day`);
        assert.equal(practicesFor(date).length, 14, `${date.toDateString()} has the usual 14 practices`);
    });

    QUnit.test('Fast days have all 15 practices', function(assert) {
        [TestUtils.WEDNESDAY, TestUtils.FRIDAY].forEach(index => {
            const practices = practicesFor(new Date(config.days[index].date));
            assert.equal(practices.length, 15, `Day ${index + 1} has 15 practices`);
            assert.ok(practices.includes('fa'), `Day ${index + 1} includes fasting`);
        });
    });

    QUnit.test('Other days, including Sundays, have 14 practices', function(assert) {
        [TestUtils.MONDAY, TestUtils.MONDAY + 1, TestUtils.THURSDAY, TestUtils.MONDAY + 5, TestUtils.SUNDAY].forEach(index => {
            const practices = practicesFor(new Date(config.days[index].date));
            assert.equal(practices.length, 14, `Day ${index + 1} has 14 practices`);
            assert.notOk(practices.includes('fa'), `Day ${index + 1} does not include fasting`);
        });
    });

    QUnit.test('Practices are the 15 known ids', function(assert) {
        const wednesday = practicesFor(new Date(config.days[TestUtils.WEDNESDAY].date));
        assert.deepEqual(wednesday.slice().sort(), TestUtils.PRACTICE_IDS.slice().sort(), 'A fast day lists every practice id');
    });
});

QUnit.module('Feast Days', function() {
    const sorted = set => Array.from(set).sort((a, b) => a - b);

    QUnit.test('dateKey writes dates as YYYYMMDD numbers', function(assert) {
        assert.strictEqual(dateKey(new Date(2027, 0, 8)), 20270108, 'January 8, 2027');
        assert.strictEqual(dateKey(new Date(2026, 11, 28, 23, 59)), 20261228, 'December 28, 2026 late in the evening');
        assert.strictEqual(dateKey(new Date(2028, 1, 29)), 20280229, 'Leap day');
    });

    QUnit.test('dateFromKey reads YYYYMMDD numbers and rejects bad ones', function(assert) {
        assert.equal(dateFromKey(20270108).getTime(), new Date(2027, 0, 8).getTime(), '20270108 is January 8, 2027');
        assert.equal(dateFromKey(20280229).getTime(), new Date(2028, 1, 29).getTime(), 'Leap day is a real date');
        assert.strictEqual(dateFromKey(20270230), null, 'February 30 is not a date');
        assert.strictEqual(dateFromKey(20271301), null, 'Month 13 is not a date');
        assert.strictEqual(dateFromKey(20270100), null, 'Day 0 is not a date');
        assert.strictEqual(dateFromKey('20270108'), null, 'Text is not accepted');
        assert.strictEqual(dateFromKey(undefined), null, 'Missing value is not accepted');
    });

    QUnit.test('Single days are listed as they are', function(assert) {
        const days = expandFeastDays({ 2027: [20270108, 20270319] });
        assert.deepEqual(sorted(days), [20270108, 20270319], 'Both days are feast days');
    });

    QUnit.test('A range includes every day from the first through the last', function(assert) {
        const days = expandFeastDays({ 2027: [[20270106, 20270109]] });
        assert.deepEqual(sorted(days), [20270106, 20270107, 20270108, 20270109], 'All four days are feast days');
    });

    QUnit.test('A range can cross from one year into the next', function(assert) {
        const days = expandFeastDays({ 2027: [[20261230, 20270102]] });
        assert.deepEqual(sorted(days), [20261230, 20261231, 20270101, 20270102], 'December into January');
    });

    QUnit.test('Days and ranges can be mixed, and every year is combined', function(assert) {
        const days = expandFeastDays({
            2027: [[20261228, 20261229], 20270319],
            2028: [20280112, [20280301, 20280302]]
        });
        assert.deepEqual(sorted(days), [20261228, 20261229, 20270319, 20280112, 20280301, 20280302], 'All listed days from both years');
    });

    QUnit.test('Adding another year does not change an earlier year', function(assert) {
        const before = expandFeastDays({ 2027: [[20261228, 20270110], 20270319] });
        const after = expandFeastDays({ 2027: [[20261228, 20270110], 20270319], 2028: [20280126, [20280301, 20280305]] });
        assert.ok(sorted(before).every(day => after.has(day)), 'Every 2027 feast day is still a feast day');
        assert.equal(after.size, before.size + 6, 'Only the 2028 days were added');
    });

    QUnit.test('Entries that are not valid dates are skipped', function(assert) {
        const days = expandFeastDays({
            2027: [20270108, 20270230, 'Jan 8', null, [20270110, 20270105], [20270101], [20270101, 20270102, 20270103], [20250101, 20270101]],
            2028: 20280101,
            2029: [20290102]
        });
        assert.deepEqual(sorted(days), [20270108, 20290102], 'Only the valid days are kept');
    });

    QUnit.test('No feast days at all is fine', function(assert) {
        assert.equal(expandFeastDays({}).size, 0, 'Empty list');
        assert.equal(expandFeastDays(undefined).size, 0, 'Missing list');
        assert.equal(expandFeastDays({ 2027: [] }).size, 0, 'Year with nothing listed');
    });

    QUnit.test('feastDays.js is loaded and every entry is a valid date', function(assert) {
        assert.equal(typeof feastDays, 'object', 'feastDays is defined');
        let expected = 0;
        Object.entries(feastDays).forEach(([programYear, entries]) => {
            assert.ok(/^\d{4}$/.test(programYear), `${programYear} is a year`);
            assert.ok(Array.isArray(entries), `${programYear} is a list`);
            entries.forEach(entry => {
                const range = Array.isArray(entry) ? entry : [entry, entry];
                const from = dateFromKey(range[0]);
                const to = dateFromKey(range[1]);
                assert.ok(range.length === 2 && from && to && from <= to, `${JSON.stringify(entry)} is a valid day or range`);
                expected += expandFeastDays({ x: [entry] }).size;
            });
        });
        assert.ok(feastDaySet.size > 0 || expected === 0, 'The listed days are in use');
    });

    QUnit.test('isFeastDay matches feastDays.js for every day of the program', function(assert) {
        const listed = expandFeastDays(feastDays);
        assert.expect(90);
        config.days.forEach((day, index) => {
            const date = new Date(day.date);
            assert.strictEqual(isFeastDay(date), listed.has(dateKey(date)), `Day ${index + 1} (${date.toDateString()})`);
        });
    });
});

QUnit.module('Data Structure', function() {
    QUnit.test('Default results object has all required fields', function(assert) {
        assert.deepEqual(Object.keys(results).sort(), TestUtils.PRACTICE_IDS.slice().sort(), 'Results has exactly the 15 practice ids');
        TestUtils.PRACTICE_IDS.forEach(field => {
            assert.strictEqual(results[field], false, `Field ${field} defaults to false`);
        });
    });

    QUnit.test('Each day has required properties', function(assert) {
        const day = config.days[0];

        assert.ok('date' in day, 'Day has date property');
        assert.ok('week' in day, 'Day has week property');
        assert.ok('results' in day, 'Day has results property');
        assert.equal(typeof day.date, 'number', 'Date is stored as timestamp');
        assert.deepEqual(Object.keys(day.results).sort(), TestUtils.PRACTICE_IDS.slice().sort(), 'Day results has the 15 practice ids');
    });

    QUnit.test('Each day has its own results object', function(assert) {
        // Regression: days once shared one results object, so checking one day checked them all
        assert.notStrictEqual(config.days[0].results, config.days[1].results, 'Day 1 and day 2 do not share results');
        assert.notStrictEqual(config.days[0].results, results, 'Days do not share the defaults object');
    });

    QUnit.test('Config object has required properties', function(assert) {
        assert.ok('curIndex' in config, 'Config has curIndex property');
        assert.ok('startDate' in config, 'Config has startDate property');
        assert.ok('days' in config, 'Config has days property');
    });

    QUnit.test('Days are properly ordered by date', function(assert) {
        assert.expect(89);
        for (let i = 1; i < config.days.length; i++) {
            assert.ok(config.days[i].date > config.days[i - 1].date, `Day ${i + 1} comes after day ${i}`);
        }
    });
});

QUnit.module('Reading Calculations', function() {
    QUnit.test('There is a reading for each of the 90 days', function(assert) {
        assert.equal(readings.length, 90, 'Readings array has 90 entries');
        assert.ok(readings.every(r => typeof r === 'string' && r.length > 0), 'Every day has a reading');
    });

    QUnit.test('The four Gospels are read in order over days 1 to 89', function(assert) {
        assert.equal(readings[0], 'Matthew Chapter 1', 'Day 1 is Matthew Chapter 1');
        assert.equal(readings[27], 'Matthew Chapter 28', 'Day 28 is Matthew Chapter 28');
        assert.equal(readings[28], 'Mark Chapter 1', 'Day 29 is Mark Chapter 1');
        assert.equal(readings[43], 'Mark Chapter 16', 'Day 44 is Mark Chapter 16');
        assert.equal(readings[44], 'Luke Chapter 1', 'Day 45 is Luke Chapter 1');
        assert.equal(readings[67], 'Luke Chapter 24', 'Day 68 is Luke Chapter 24');
        assert.equal(readings[68], 'John Chapter 1', 'Day 69 is John Chapter 1');
        assert.equal(readings[88], 'John Chapter 21', 'Day 89 is John Chapter 21');
    });

    QUnit.test('Day 90 is 1 Corinthians 15', function(assert) {
        assert.equal(readings[89], '1 Corinthians Chapter 15', 'Day 90 reading is 1 Corinthians Chapter 15');
    });
});

QUnit.module('Report Calculations', function(hooks) {
    hooks.beforeEach(function() {
        TestUtils.resetApp();
    });

    const checkAll = (index, ids) => ids.forEach(id => { config.days[index].results[id] = true; });

    QUnit.test('Report has one entry per day', function(assert) {
        const data = getHeatMapData(config);

        assert.equal(data.length, 90, 'Report data has 90 entries');
        assert.ok(data.every((d, i) => d.date === config.days[i].date), 'Entries use each day\'s date');
        assert.ok(data.every(d => d.value === 0), 'Nothing checked is a value of 0');
    });

    QUnit.test('A perfect day is 1 whether or not it is a fast day', function(assert) {
        const withoutFast = TestUtils.PRACTICE_IDS.filter(id => id !== 'fa');
        checkAll(TestUtils.MONDAY, withoutFast);
        checkAll(TestUtils.SUNDAY, withoutFast);
        checkAll(TestUtils.WEDNESDAY, TestUtils.PRACTICE_IDS);
        checkAll(TestUtils.FRIDAY, withoutFast);

        const data = getHeatMapData(config);
        assert.equal(data[TestUtils.MONDAY].value, 1, 'Monday with all 14 checked is 1');
        assert.equal(data[TestUtils.SUNDAY].value, 1, 'Sunday with all 14 checked is 1');
        assert.equal(data[TestUtils.WEDNESDAY].value, 1, 'Wednesday with all 15 checked is 1');
        assert.equal(data[TestUtils.FRIDAY].value, 14 / 15, 'Friday without the fast is 14 of 15');
    });

    QUnit.test('Partial days are the share completed', function(assert) {
        checkAll(TestUtils.MONDAY, ['sl', 'cs', 'ex', 'mo', 'ne', 're', 'ci']);
        checkAll(TestUtils.WEDNESDAY, ['fa', 'sl', 'cs']);

        const data = getHeatMapData(config);
        assert.equal(data[TestUtils.MONDAY].value, 7 / 14, 'Monday with 7 checked is half');
        assert.equal(data[TestUtils.WEDNESDAY].value, 3 / 15, 'Wednesday with 3 checked is 3 of 15');
    });

    QUnit.test('A stray fasting checkmark on a non-fast day is not counted', function(assert) {
        config.days[TestUtils.MONDAY].results.fa = true;
        assert.equal(getHeatMapData(config)[TestUtils.MONDAY].value, 0, 'Fasting does not count on a Monday');
    });

    QUnit.test('Tooltip shows the count out of that day\'s total', function(assert) {
        const monday = new Date(config.days[TestUtils.MONDAY].date);
        const wednesday = new Date(config.days[TestUtils.WEDNESDAY].date);
        const sunday = new Date(config.days[TestUtils.SUNDAY].date);

        assert.equal(getHeatMapTooltip(0, monday, 'Day A'), '0 of 14 on Day A', 'Nothing done on a Monday');
        assert.equal(getHeatMapTooltip(7 / 14, monday, 'Day A'), '7 of 14 on Day A', 'Half of a Monday');
        assert.equal(getHeatMapTooltip(1, wednesday, 'Day B'), '15 of 15 on Day B', 'Perfect Wednesday is out of 15');
        assert.equal(getHeatMapTooltip(14 / 15, wednesday, 'Day B'), '14 of 15 on Day B', 'Wednesday without the fast');
        assert.equal(getHeatMapTooltip(1, sunday, 'Day C'), '14 of 14 on Day C', 'Perfect Sunday is out of 14');
        assert.equal(getHeatMapTooltip(13 / 14, sunday, 'Day C'), '13 of 14 on Day C', 'Sunday missing one');
    });

    QUnit.test('Feast days are out of 14, even on Wednesdays and Fridays', function(assert) {
        const feasts = TestUtils.wedFriFeastDays();
        if (feasts.length === 0) {
            assert.ok(true, 'No feast days fall on a Wednesday or Friday this year');
            return;
        }
        const index = feasts[0];
        const withoutFast = TestUtils.PRACTICE_IDS.filter(id => id !== 'fa');
        checkAll(index, withoutFast);

        assert.equal(getHeatMapData(config)[index].value, 1, 'All 14 checked is a perfect day');
        assert.equal(getHeatMapTooltip(1, new Date(config.days[index].date), 'Day D'), '14 of 14 on Day D', 'Tooltip is out of 14');
    });

    QUnit.test('Tooltip for days outside the program is just the date', function(assert) {
        assert.equal(getHeatMapTooltip(null, new Date(Easter), 'Easter'), 'Easter', 'null value shows only the label');
        assert.equal(getHeatMapTooltip(undefined, new Date(Easter), 'Easter'), 'Easter', 'undefined value shows only the label');
    });
});
