/** 빈 제목은 "제목 없음"으로 표시 */
export function displayTitle(title: string): string {
  return title.trim() || "제목 없음";
}

/** 바이트를 읽기 쉬운 단위로 (예: 1,234.5 KB) */
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD HH:mm:ss (24시간제) */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}
