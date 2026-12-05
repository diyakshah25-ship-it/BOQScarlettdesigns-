const formatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInr(amount: number): string {
  return `₹ ${formatter.format(amount)}`;
}

export function formatAmountCell(amount: number): string {
  return amount === 0 ? '–' : formatInr(amount);
}
