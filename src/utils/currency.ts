const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(amountInRupees: number): string {
  const safe = Number.isFinite(amountInRupees) ? amountInRupees : 0;
  if (Math.abs(safe - Math.round(safe)) < 0.005) {
    return inrWholeFormatter.format(Math.round(safe));
  }
  return inrFormatter.format(safe);
}

export function formatINRFromPaise(amountInPaise: number): string {
  return formatINR((Number.isFinite(amountInPaise) ? amountInPaise : 0) / 100);
}

export function rupeesToPaise(amountInRupees: number): number {
  return Math.max(0, Math.round((Number.isFinite(amountInRupees) ? amountInRupees : 0) * 100));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
