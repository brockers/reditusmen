// Feast days on which there is NO fasting or abstaining from meat.
//
// On these days the "Fast & Abstain from Meat" item is not shown, even on a
// Wednesday or Friday, and the report counts the day as complete without it.
//
// Dates are grouped by the year of the program (the year Easter falls in) and
// written as YYYYMMDD numbers. Each entry is either:
//   20270319               a single day
//   [20261228, 20270110]   every day from the first date through the second
//
// Only ADD to this list. Leaving earlier years in place keeps the saved
// checklists and reports for those years correct.
const feastDays = {
  2027: [
    // Easter is early, so the Christmas feast days run into the 90 days...
    // no fasting or abstaining until Monday, January 11
    [20261228, 20270110],
  ],
};
