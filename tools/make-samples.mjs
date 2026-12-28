// Makes the sample files in data/samples. Run: node tools/make-samples.mjs
// The numbers come from a fixed seed, so the files are the same every time.
import { writeFileSync } from 'node:fs';

let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const out = (name, data) => writeFileSync(new URL(`../data/samples/${name}`, import.meta.url), typeof data === 'string' ? data : JSON.stringify(data, null, 1) + '\n');
const note = 'This company and every figure are made up.';

const first = ['Asha', 'Bharat', 'Chitra', 'Dev', 'Esha', 'Farhan', 'Gauri', 'Harish', 'Ila', 'Jatin', 'Kavya', 'Lalit', 'Mira', 'Nikhil'];
const family = ['Menon', 'Shah', 'Bose', 'Reddy', 'Gill', 'Dutta', 'Pillai', 'Kulkarni', 'Sheikh', 'Nair'];
const person = () => `${pick(first)} ${pick(family)}`;
const long = { note, company: 'Shri Vindhyachal Agricultural Implements, Corrugated Packaging, Cold Storage and General Trading Company (Madhya Pradesh and Chhattisgarh) Private Limited', filings: [] };
let id = 1;
const push = (o) => long.filings.push({ id: `L${String(id++).padStart(5, '0')}`, ...o });
const fy = (y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
push({ form: 'Incorporation', filed: '1980-05-14', financial_year: null, directors: [person(), person()], capital_inr: 50000 });
let revenue = 3.2;
for (let y = 1980; y < 2025; y++) {
  revenue *= 1 + (rnd() * 0.42 - 0.07);
  for (let i = 0; i < 24; i++) {
    const m = 4 + Math.floor((i / 24) * 9);
    const filed = `${y}-${String(m).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`;
    push(pick([
      () => ({ form: 'Director joined', filed, financial_year: null, name: person() }),
      () => ({ form: 'Change of registered office', filed, financial_year: null }),
      () => ({ form: 'Share allotment', filed, financial_year: null, shares: 100 * (1 + Math.floor(rnd() * 90)), raised_inr: 50000 * (1 + Math.floor(rnd() * 60)) }),
      () => ({ form: 'Loan registered', filed, financial_year: null, lender: 'Sample Bank', amount_inr: 100000 * (1 + Math.floor(rnd() * 90)) }),
      () => ({ form: 'Auditor appointed', filed, financial_year: null }),
    ])());
  }
  const margin = rnd() * 0.16 - 0.03;
  push({ form: 'Accounts', filed: `${y + 1}-10-${10 + Math.floor(rnd() * 20)}`, financial_year: fy(y), unit: 'lakhs', revenue: +revenue.toFixed(1), profit: +(revenue * margin).toFixed(1) });
  push({ form: 'Annual return', filed: `${y + 1}-11-${10 + Math.floor(rnd() * 18)}`, financial_year: fy(y), shareholders: 2 + Math.floor((y - 1980) / 3) });
}
out('long.json', long);

out('messy.json', {
  note, company: '<b>Kaveri & Sons</b> "Traders"',
  filings: [
    { id: 'M1', form: 'Incorporation', filed: '2018-06-04', financial_year: null, directors: ['Ravi Iyer', 42, null], capital_inr: 'one lakh' },
    { id: 'M2', form: 'Accounts', filed: '31/02/2019', financial_year: '2018-19', unit: 'lakhs', revenue: 22.5, profit: 1.1 },
    { id: 'M3', form: 'Accounts', filed: '05/10/2020', financial_year: '2019-20', revenue: 31.4, profit: 2.6 },
    { id: 'M4', form: 'Accounts', filed: '2021-10-20', financial_year: '2020-21', unit: 'lakhs', revenue: 'n/a', profit: null },
    { id: 'M5', form: 'Accounts', filed: '2022-10-21', financial_year: '2021-22', unit: 'Lakhs', revenue: 40.2, profit: 55 },
    { id: 'M5', form: 'Loan repaid', filed: '2022-11-02', financial_year: null, lender: 'Sample Bank', amount_inr: 900000 },
    { id: 'M6', form: 'Director left', filed: '2016-01-01', financial_year: null, name: 'Nobody Known' },
    { form: 'Something new', filed: null },
    'this row is only text',
    null,
    { id: 'M9', form: 'Accounts', filed: '2023-10-19', financial_year: '2022-23', unit: 'lakhs', revenue: 47.8, profit: -3.9 },
  ],
});
out('empty.json', { note, company: 'Nayi Shuruaat Foods Private Limited', filings: [] });
out('broken.json', '{\n "company": "Half Written Private Limited",\n "filings": [\n  {\n   "id": "B1",\n   "form": "Accounts",\n   "filed": "2024-10-');
