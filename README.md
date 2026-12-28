# Company story

One company's registrar filings, turned into a story a business owner can read in a minute.
Built for the FileSure take-home project. Tarangini Packaging and every figure are made up.

## What the page does

1. **Says what happened.** A headline and four sentences.
2. **Shows revenue and profit.** Tap a year to read it. "As filed" plots the numbers exactly as typed, which shows why they need cleaning.
3. **Goes year by year.** Every event sits in the financial year it belongs to.
4. **Lists the problems.** What the file said, what we did, and what to check on the original.
5. **Keeps the evidence.** Every filing is there as received. Any filing number opens its original row.

"Open another file" reads any file of the same shape, on the reader's own device.

## Problems found in the data

| # | Problem | Filings | What the page does |
|---|---|---|---|
| 1 | 2023-24 accounts say 8.91 **lakhs**, between years of ₹6.38 and ₹11.25 crore | S1239 | Reads it as crores, stripes the bar, asks for a check |
| 2 | Loan repaid (30 Jun 2019) before it was borrowed (20 Jan 2020) | S1190, S1102 | Does not place the repayment in any year. The filing number suggests Dec 2022 to Oct 2023 |
| 3 | No accounts for 2020-21 | none | Leaves a gap, estimates nothing |
| 4 | Five annual returns missing | none | Lists the years. 2024-25 is not counted: the list ends before it was due |
| 5 | One date is day/month/year | S1081 | Reads it day first |
| 6 | One filing is listed twice | S1081 | Counts it once |
| 7 | 2021-22 accounts filed twice, the second marked "Revised" | S1166, S1171 | Uses the revised one |
| 8 | Rupees, lakhs and crores are mixed | S1014, S1204 | Converts everything to rupees |
| 9 | The list is not in date order | S1129, S1130 | Sorts it |
| 10 | 2019-20 accounts filed in January | S1129 | Notes it is within the longer time allowed that year |
| 11 | The first year is under nine months | S1001 | Gives no growth rate from it |

For #10: the 2019-20 annual meeting deadline moved to 31 December 2020, so accounts could be filed up to 30 January 2021 ([TaxGuru](https://taxguru.in/?p=755882)).

## How the parts connect

```
filings file → parse → normalise → clean → story → page
```

| Step | File | Job |
|---|---|---|
| Read | `src/engine/parse.js` | Text to a list, or one clear reason why not |
| Same shape | `src/engine/normalise.js` | One date format, one money unit. The original row is kept untouched |
| Check | `src/engine/clean.js` | 19 small checks. Each records what it found and what it did |
| Tell | `src/engine/story.js` | Headline, short version, one entry per year |
| Draw | `src/ui/` | Chart, sections, messages |

The engine has no page code, so it could run on a server. The checks contain no filing numbers, so they work on other companies.

**One filing, start to end.** S1239 says `8.91`, `lakhs`. It becomes ₹8,91,000. The check sees that this is more than 20 times smaller than the years on both sides. It tries the same digits in other units. Crores fits both neighbours, so the figure becomes ₹8.91 crore and problem 1 is recorded. The chart stripes the bar and numbers it 1.

## Choices

- **Two charts, one set of years.** Revenue is about ten times profit. Two scales on one chart would mislead.
- **A gap stays a gap.** 2020-21 is not estimated, and 2021-22 is compared with 2019-20 by name.
- **Guesses are marked.** The one changed figure looks different on the chart.
- **No framework and no build step.** Plain modules and one stylesheet.
- **Text from a file is always text.** It can never run as code on the page.

## Empty, wrong or very long input

Add these to the end of the page address:

| Link | Shows |
|---|---|
| `#sample-empty` | A company with no filings |
| `#sample-broken` | A file cut off half way, with the line number |
| `#sample-messy` | Bad dates, missing units, odd text, a reused number |
| `#sample-long` | 45 years, over 1,000 filings, a very long name |

## Run it

```
npm start     # opens a local server (needs Node 20 or later)
npm test      # 23 tests
```

Opening `index.html` straight from a folder does not work, because browsers block modules there.

## Limits

- The unit check needs a year on each side. A first or last year that is far out of line is flagged, not corrected.
- A wrong unit is only caught when it is far out of line (20 times or more).
- Filing dates are not event dates. A director may have left before the form was filed.

## Folders

`ai-chats/` holds the AI chats for this project. `video/` holds the C++ animation. `tools/` makes the sample files and the video's data. The Geist font is under the SIL Open Font License.
