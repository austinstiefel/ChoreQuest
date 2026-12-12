import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runtimeFixture } from "../helpers/runtime.js";
import { tables } from "../../src/business/store.js";

let f: Awaited<ReturnType<typeof runtimeFixture>>;
beforeEach(async () => {
  vi.stubEnv("TZ", "America/Chicago"); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-03-02T18:00:00Z"));
  vi.spyOn(Math, "random").mockReturnValue(.99); f = await runtimeFixture();
});
afterEach(async () => { await f?.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it("rejects legacy bulk cleanup without mutating history, future assignments, trade decisions or exclusions", async () => {
  const call = async (path: string, method = "GET", user = 1, body?: unknown, status = 200) => {
    const r = await f.http(path, method, user, body); expect(r.status).toBe(status); return status === 204 ? null : r.json();
  };
  const c = await call("/api/chores", "POST", 1, { title: "Cleanup safety", points: 10, difficulty: "easy", category_id: f.category.id, recurrence: "daily", assigned_user_ids: [f.users[2].id] }, 201);
  const done = await call(`/api/chores/${c.id}/complete`, "POST", 2);
  await call(`/api/chores/assignments/${done.id}/verify`, "POST");
  for (const week of ["2026-03-02", "2026-03-09"]) await call(`/api/calendar?week_start=${week}`);
  const slots = await f.store.rows("chore_assignments"), future = slots.find(a => a.date === "2026-03-10")!, excluded = slots.find(a => a.date === "2026-03-11")!;
  const proposal = await call("/api/calendar/trade", "POST", 2, { assignment_id: future.id, target_user_id: f.users[3].id });
  await call(`/api/calendar/trade/${proposal.notification_id}/accept`, "POST", 3);
  await call(`/api/calendar/assignments/${excluded.id}`, "DELETE", 1, undefined, 204);
  const snapshot = async () => Object.fromEntries(await Promise.all(tables.map(async table => [table, await f.store.rows(table)])));
  const before = await snapshot();
  expect(before.chore_exclusions.length).toBeGreaterThan(0);
  expect(before.app_settings.some((r: any) => r.key === `__runtime_trade.${future.id}`)).toBe(true);
  for (const user of [0, 1, 2]) {
    await call("/api/chores/cleanup-all-stale", "POST", user, undefined, user === 2 ? 403 : 410);
    expect(await snapshot()).toEqual(before);
  }
  expect((await fetch(f.base + "/api/chores/cleanup-all-stale", { method: "POST" })).status).toBe(401);
  for (const week of ["2026-03-02", "2026-03-09"]) await call(`/api/calendar?week_start=${week}`);
  expect(await f.store.rows("chore_assignments")).toEqual(before.chore_assignments);
  expect(await f.db.prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
});
it("removes the unsafe Calendar button, request and success state", async () => {
  const source = await readFile(new URL("../../../frontend/src/pages/Calendar.jsx", import.meta.url), "utf8");
  expect(source).not.toMatch(/cleanup-all-stale|cleanupStale|Clean Up|setCleaning|setCleanMsg/);
});
