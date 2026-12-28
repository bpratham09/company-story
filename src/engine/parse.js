// Step 1. Text in, a list of raw filings out, or one plain-language reason why not.

export const LIMITS = { bytes: 10 * 1024 * 1024 };

const fail = (code, title, detail) => ({ ok: false, code, title, detail });

export const TOO_BIG = fail('too-big', 'This file is too big to open here', 'The limit is 10 MB. One company’s filings are normally well under 1 MB, so check it is the right file.');

export function parse(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  if (!src.trim()) {
    return fail('empty-file', 'This file is empty', 'There is nothing in it to read. Choose the filings file again, or try the example company.');
  }
  if (src.length > LIMITS.bytes) return TOO_BIG;

  let data;
  try {
    data = JSON.parse(src);
  } catch (err) {
    const line = lineOf(src, err);
    return fail(
      'not-json',
      'This file could not be read',
      `It is not valid JSON${line ? `: something is wrong near line ${line}` : ''}. A missing comma, bracket or quote is the usual cause. Downloading the file again often fixes it.`,
    );
  }

  const filings = Array.isArray(data) ? data : data?.filings;
  if (!Array.isArray(filings)) {
    return fail('no-list', 'No filings in this file', 'It opened, but it has no “filings” list. The page needs a file with a company name and a list of filings.');
  }
  const company = typeof data.company === 'string' && data.company.trim() ? data.company.trim() : null;
  if (filings.length === 0) {
    return { ...fail('no-filings', company ? `No filings yet for ${company}` : 'The filings list is empty', 'The file is fine, but the list has nothing in it. A new company may not have filed anything yet.'), company };
  }
  if (!filings.some((f) => f && typeof f === 'object' && !Array.isArray(f))) {
    return fail('not-filings', 'These don’t look like filings', 'The list has entries, but none of them has a form name or a date.');
  }
  return { ok: true, company, note: typeof data.note === 'string' ? data.note : null, filings };
}

function lineOf(src, err) {
  const m = String(err.message).match(/position (\d+)/);
  if (m) return src.slice(0, Number(m[1])).split('\n').length;
  const l = String(err.message).match(/line (\d+)/);
  if (l) return Number(l[1]);
  return /end of JSON|Unterminated|unexpected end/i.test(err.message) ? src.split('\n').length : null;
}
