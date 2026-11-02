import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
const execute = promisify(execFile);
const helper = new URL("../../../frontend/src/utils/calendarDates.js", import.meta.url).href;

it.each([
  ["Asia/Tokyo", "2026-03-02T00:30:00+09:00", "2026-03-02", "2026-03-02"],
  ["America/Chicago", "2026-03-02T23:30:00-06:00", "2026-03-02", "2026-03-02"],
  ["America/Chicago", "2026-03-08T12:00:00-05:00", "2026-03-08", "2026-03-02"],
  ["America/Chicago", "2026-11-01T12:00:00-06:00", "2026-11-01", "2026-10-26"],
  ["Pacific/Auckland", "2026-01-01T00:30:00+13:00", "2026-01-01", "2025-12-29"],
])("serializes local dates and Monday API boundaries in %s at %s", async (timezone, instant, today, monday) => {
  const script = `import {localISO,calendarMonday,addCalendarDays} from ${JSON.stringify(helper)};
const date=localISO(new Date(${JSON.stringify(instant)}));
console.log(JSON.stringify({date,monday:calendarMonday(date),next:addCalendarDays(date,1),previous:addCalendarDays(addCalendarDays(date,1),-1)}));`;
  const result = JSON.parse((await execute(process.execPath, ["--input-type=module", "-e", script], { env: { ...process.env, TZ: timezone }, windowsHide: true })).stdout);
  expect(result).toMatchObject({ date: today, monday, previous: today });
  expect(new Date(result.monday + "T00:00:00Z").getUTCDay()).toBe(1);
  expect(result.next > result.date).toBe(true);
});
