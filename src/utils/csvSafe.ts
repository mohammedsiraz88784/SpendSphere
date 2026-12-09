/**
 * RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization.
 * Prevents exported user text (descriptions, merchants) beginning with =, +, -, @,
 * tab, or carriage-return characters from executing as formulas in Excel or Sheets.
 */

const FORMULA_TRIGGER_PATTERN = /^[\s]*[=+\-@\t\r]/;

export function sanitizeCsvCell(
  rawValue: string | number | null | undefined
): string {
  const stringValue =
    rawValue === null || rawValue === undefined
      ? ''
      : String(rawValue).replace(/\0/g, '');

  const neutralized = FORMULA_TRIGGER_PATTERN.test(stringValue)
    ? `'${stringValue}`
    : stringValue;

  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}
