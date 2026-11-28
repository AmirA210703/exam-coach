// The skills a student must be able to show at the exam. These are the rows of the scorecard.
// Every question in the bank trains one primary skill (and sometimes a second one).

export const AREAS = [
  { id: 'excel', name: 'Excel', exam: 'Data manipulation' },
  { id: 'sql', name: 'SQL', exam: 'Data manipulation' },
  { id: 'interp', name: 'Regression', exam: 'Data interpretation' },
];

export const SKILLS = [
  { id: 'xl-import', area: 'excel', name: 'Importing data', what: 'Delimiters, text qualifiers, data types, locale settings for dates and numbers.' },
  { id: 'xl-count', area: 'excel', name: 'Counting and profiling', what: 'COUNTA, COUNTBLANK, MIN/MAX, distinct values, checking what is in a table.' },
  { id: 'xl-cond', area: 'excel', name: 'Conditional formulas', what: 'COUNTIFS, SUMIFS, AVERAGEIFS, IF and wildcards.' },
  { id: 'xl-pivot', area: 'excel', name: 'Pivot tables', what: 'Grouping, counting and summing by one or two fields; sorting a pivot.' },
  { id: 'xl-dates', area: 'excel', name: 'Dates and times', what: 'YEAR, MONTH, WEEKDAY, TEXT, durations and differences between timestamps.' },
  { id: 'xl-text', area: 'excel', name: 'Text extraction', what: 'LEFT, RIGHT, MID, FIND, LEN, concatenation, splitting a code into fields.' },
  { id: 'xl-lookup', area: 'excel', name: 'Lookups and joins', what: 'VLOOKUP, INDEX/MATCH, XLOOKUP, composite keys, joining tabs into a flat file.' },
  { id: 'xl-quality', area: 'excel', name: 'Data quality and ETL judgement', what: 'Spotting messy data, unique identifiers, choosing a join, aggregation levels.' },

  { id: 'sql-select', area: 'sql', name: 'SELECT, WHERE, ORDER BY', what: 'Filtering rows, IN, LIKE, BETWEEN, sorting and LIMIT.' },
  { id: 'sql-agg', area: 'sql', name: 'Aggregates', what: 'COUNT, SUM, AVG, MIN, MAX, DISTINCT, counting non-null values.' },
  { id: 'sql-group', area: 'sql', name: 'GROUP BY and HAVING', what: 'One row per group, filtering groups, sorting by an aggregate.' },
  { id: 'sql-join', area: 'sql', name: 'Joins', what: 'Joining two or three tables on their keys, with filters and aggregates on top.' },
  { id: 'sql-sub', area: 'sql', name: 'Subqueries and multi-step queries', what: 'A query inside a query: comparing to an average, IN / NOT IN, derived tables.' },
  { id: 'sql-func', area: 'sql', name: 'Calculated fields', what: 'CASE, arithmetic, ROUND, string functions and date functions.' },
  { id: 'sql-audit', area: 'sql', name: 'Audit tests on P-card data', what: 'Turning an internal control into a query: limits, split purchases, prohibited spend.' },

  { id: 'reg-coef', area: 'interp', name: 'Interpreting a slope', what: 'Saying what a coefficient means in the units of the case.' },
  { id: 'reg-dummy', area: 'interp', name: 'Dummy variables', what: 'Reference group, comparison group and what the intercept means.' },
  { id: 'reg-predict', area: 'interp', name: 'Making a prediction', what: 'Plugging values into the regression equation.' },
  { id: 'reg-sig', area: 'interp', name: 'Significance', what: 'Reading p-values and t-statistics and saying what they do and do not show.' },
  { id: 'reg-fit', area: 'interp', name: 'Model fit', what: 'R-squared, adjusted R-squared, standard error and how much to trust a prediction.' },
  { id: 'reg-multi', area: 'interp', name: 'Several predictors and interactions', what: 'Holding other variables constant; reading an interaction term.' },
  { id: 'reg-build', area: 'interp', name: 'Building the regression data', what: 'Aggregating, merging sheets and running the regression in Excel.' },
];

export const SKILL_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

// Data files. `file` is what the student downloads; `db` marks a database that also runs in the browser.
// `reduced` marks a database that is smaller than the course file and says how; the site shows it as a notice.
export const DATASETS = {
  nyc: { area: 'excel', name: 'NYC film permits', file: 'NYC_Film_Permits.xlsx', note: '33,502 film permits issued in New York City (PwC Excel assignment).', also: ['NYC_Film_Permits.txt'] },
  etl1: { area: 'excel', name: 'ETL case 1: balance sheet extract', file: 'ETL_Case1.csv', note: 'A small, deliberately messy comma-separated balance sheet extract.' },
  etl2: { area: 'excel', name: 'ETL case 2: employee codes', file: 'ETL_Case2.xlsx', note: '597 employee codes that pack four fields into one cell.' },
  etl3: { area: 'excel', name: 'ETL case 3: messy employee codes', file: 'ETL_Case3.xlsx', note: 'The same 597 employees with codes of varying length.' },
  etl4: { area: 'excel', name: 'ETL case 4: journal entries', file: 'ETL_Case4.xlsx', note: '789 journal entry lines from a hotel, plus four lookup tabs.' },
  etl: { area: 'excel', name: 'ETL overview', file: null, note: 'Concept questions from the ETL overview case. No data file.' },
  integrateco: { area: 'excel', name: 'IntegrateCo payroll', file: 'IntegrateCo_2015payroll.csv', note: 'Payroll from two systems: pipe-delimited files for 2015 and 2016, job codes and locations.', also: ['IntegrateCo_2016payroll.csv', 'IntegrateCo_jobcodes.csv', 'IntegrateCo_locations.csv'] },
  chinook: { area: 'sql', name: 'Chinook music store', file: 'chinook.db', db: 'chinook.db', note: 'The Chinook database from the PwC SQL assignment, unchanged.' },
  songs: { area: 'sql', name: 'Songs (CS50)', file: 'songs.db', db: 'songs.db', note: 'The CS50 songs database, unchanged: 100 songs and their artists.' },
  movies: { area: 'sql', name: 'Movies (CS50, practice copy)', file: 'movies_practice.db', db: 'movies_practice.db', note: 'A practice copy of the CS50 movies database.', reduced: 'It holds the 4,886 movies with at least 25,000 IMDb votes, instead of all 355,672 movies in the course file (69 MB).' },
  pcards: { area: 'sql', name: 'P-cards (practice copy)', file: 'pcards_practice.db', db: 'pcards_practice.db', note: 'A practice copy of the OSU P-card database.', reduced: 'It holds every transaction of one cardholder in ten: 47,478 rows instead of the 489,178 in the course file (94 MB).' },
  restaurant: { area: 'interp', name: 'Restaurant sales', file: 'Restaurant_data.xlsm', note: "Daily sales for Larry's Commissary in 2018, with weather and football game data." },
};
