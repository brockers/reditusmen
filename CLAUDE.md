# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

"Reditus Men Daily Checklist" is a Progressive Web Application (PWA) for tracking spiritual disciplines during the 90-day Exodus 90 program leading to Easter. It's a pure client-side web application with no build process required.

## Development Commands

**Running the application:**
```bash
# Option 1: Open directly in browser
open index.html  # macOS
xdg-open index.html  # Linux

# Option 2: Serve with any static web server
python3 -m http.server 8000  # then visit localhost:8000
npx http-server  # if Node.js is available
```

**Version updates:**
- Run `./deploy.sh --bump` (or `--bump minor`, `--bump major`, `--bump X.Y.Z`); it updates everything below in one step
- The version lives in index.html: the meta tag with name="version" (script.js copies it into the footer), the footer text, and the `?v=` query strings on style.css, script.js and manifest.json, which must all match so browsers and CloudFront pick up the new files
- Current version: 4.0.0
- There is intentionally no service worker: the app is a local-only PWA using only localStorage

**Deploying:**
```bash
./deploy.sh --help           # show help and the live vs local version (no arguments does the same)
./deploy.sh --dry-run        # show what would be uploaded, change nothing
./deploy.sh --deploy         # upload to S3, then refresh CloudFront
./deploy.sh --bump           # bump the version (patch by default; also minor, major or X.Y.Z)
./deploy.sh --bump --deploy  # bump, then deploy
```
- The bucket and CloudFront distribution ID live in `.env.deploy-aws` (gitignored); copy `.env.deploy-aws.example` to create it. Keep those values out of committed files
- Only the site files listed in `deploy.sh` are uploaded (add new site files to that list); tests and docs are not
- Nothing is deleted from the bucket: it holds a few images that are not in this repo (e.g. `images/icon-512.png`, used by manifest.json)
- The script refuses to deploy if the `?v=` values in index.html do not match the version meta tag

## Architecture & Key Components

**Core Files:**
- `index.html` - Application structure and UI (contains version number)
- `feastDays.js` - The list of feast days (no fasting or abstaining), edited each year
- `script.js` - All application logic including:
  - Easter date calculation and 90-day program setup
  - LocalStorage management (key: "2025disciple90")
  - Daily checklist functionality
  - Calendar heatmap generation
- `style.css` - All styling and animations
- `manifest.json` - PWA configuration

**Data Structure:**
The app tracks 15 daily practices for 90 days. Data is stored in localStorage as a JSON object with:
- Days keyed by date strings
- Each day contains boolean flags for 15 practices
- Weekly workout data stored separately

**Feast days:** `feastDays.js` lists the days with no fasting or abstaining, grouped by program year as `YYYYMMDD` numbers: a single day (`20270319`) or a `[from, to]` range. On those days the "Fast & Abstain" item is hidden even on a Wednesday or Friday. Add each year's feast days when updating the Easter date, and never remove earlier years (that keeps saved data for those years correct). It is a `.js` file loaded by a script tag rather than `.json`, so the app starts without waiting on a network request. For 2027 the Christmas feast days overlap the 90 days, so there is no fasting until Jan 11.

**Key Date:** Easter is hardcoded in script.js:712 as `new Date('2026-04-05')`. Update this annually.

**External Dependencies (all minified, no npm):**
- D3.js v7 - Data visualization
- Cal-Heatmap - Calendar heatmap display
- Flatpickr - Date picker
- Popper.js & Tooltip.js - UI positioning

## Important Development Notes

1. **No build process** - Edit files directly, refresh browser to test
2. **localStorage persistence** - Data survives page refreshes but not cache clears
3. **PWA features** - Test offline functionality and installation prompts
4. **Mobile-first design** - Always test responsive behavior
5. **90-day calculation** - Program starts 90 days before Easter (inclusive)

## Testing

**Running tests:**
```bash
# Open test runner in browser
open tests/test-runner.html  # macOS
xdg-open tests/test-runner.html  # Linux

# Or serve with any static web server and navigate to /tests/test-runner.html
python3 -m http.server 8000  # then visit localhost:8000/tests/test-runner.html
```

The tests load the real `script.js` against a copy of the app markup in `test-runner.html` (keep that markup in sync with `index.html`). localStorage is replaced with an in-memory copy before the app loads, so the tests never touch real saved data. Nothing is tied to a year: expectations are derived from the Easter date in `script.js`. QUnit itself loads from a CDN, so the runner needs a network connection.

**Test Structure:**
- `tests/test-runner.html` - QUnit test runner page
- `tests/test-utils.js` - Testing utilities and mock helpers
- `tests/unit-tests.js` - Unit tests for core functions (dates, weeks, data structures)
- `tests/integration-tests.js` - Integration tests for localStorage and DOM interactions

**Test Coverage:**
- Date calculations (Easter date, 90-day period)
- Week number calculations
- Data structure validation
- localStorage persistence
- DOM element existence
- Checkbox state management
- Reading calculations

## Common Tasks

**Change Easter date:**
Edit script.js:3 to update the Easter date, which automatically recalculates the entire 90-day period.

**Modify daily practices:**
The 15 practices are defined in the HTML checkboxes and referenced throughout script.js.

**Debug data issues:**
Check localStorage with: `JSON.parse(localStorage.getItem('2026reditusmen'))`

**Test calendar heatmap:**
The heatmap requires actual usage data. Use browser DevTools to inject test data into localStorage.