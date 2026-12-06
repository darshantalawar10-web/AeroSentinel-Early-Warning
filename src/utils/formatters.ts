const IST_TIME_ZONE = 'Asia/Kolkata';

function parseTimestamp(timestamp: string | number | null | undefined): Date | null {
  if (timestamp === null || timestamp === undefined || timestamp === '') return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatIstTime(timestamp: string | number | null | undefined): string {
  const date = parseTimestamp(timestamp);
  if (!date) return 'Time unavailable';
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: IST_TIME_ZONE,
  }).format(date);
  return `${time} IST`;
}

export function formatIstDateTime(timestamp: string | number | null | undefined): string {
  const date = parseTimestamp(timestamp);
  if (!date) return 'Time unavailable';
  const day = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    timeZone: IST_TIME_ZONE,
  }).format(date);
  return `${day} · ${formatIstTime(date.getTime())}`;
}

export function formatMinutesDelta(minutes: number): string {
  if (minutes <= 0) return 'On time';
  return `+${minutes}m`;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
