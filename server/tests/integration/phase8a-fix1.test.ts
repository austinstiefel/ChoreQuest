import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runtimeFixture } from "../helpers/runtime.js";
import { createAccessToken } from "../../src/auth/tokens.js";
import { day, monday, addDays, object, type Row } from "../../src/business/store.js";
import { occurs, activeWeekdays, scheduleDate } from "../../src/business/scheduling.js";

let f: Awaited<ReturnType<typeof runtimeFixture>>;
beforeEach(async () => {
  vi.stubEnv("TZ", "America/Chicago"); vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-02T18:00:00Z")); vi.spyOn(Math, "random").mockReturnValue(.99);
  f = await runtimeFixture();
});
afterEach(async () => { await f?.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
async function at(instant: string) {
  vi.setSystemTime(new Date(instant));
  for (let i = 0; i < f.users.length; i++) f.tokens[i] = await createAccessToken(f.users[i].id, f.users[i].role, f.config);
}
async function http(path: string, method = "GET", body?: unknown, user = 1, status = 200): Promise<any> {
  const response = await f.http(path, method, user, body); expect(response.status, `${method} ${path}`).toBe(status);
  return response.status === 204 ? null : response.json();
}
const make = (extra: Row = {}) => http("/api/chores", "POST", { title: "Review fixture", points: 10, difficulty: "easy", category_id: f.category.id, recurrence: "daily", assigned_user_ids: [f.users[2].id], ...extra }, 1, 201);
const assign = (c: Row, assignments: Row[], rotation?: Row) => http(`/api/chores/${c.id}/assign`, "POST", { assignments, ...(rotation ? { rotation } : {}) }, 1, 201);
const rule = (user = 2, recurrence = "daily", custom_days: number[] | null = null): Row => ({ user_id: f.users[user].id, recurrence, custom_days, requires_photo: true });
const calendar = (start = monday(day())) => http(`/api/calendar?week_start=${start}`);
const rows = (c: Row) => f.store.rows("chore_assignments").then(rows => rows.filter(a => a.chore_id === c.id));
async function approve(c: Row, user = 2) {
  const completed = await http(`/api/chores/${c.id}/complete`, "POST", undefined, user);
  return http(`/api/chores/assignments/${completed.id}/verify`, "POST");
}
const undo = (id: unknown) => http(`/api/chores/assignments/${id}/uncomplete`, "POST");

describe("metadata edits preserve explicit assignment decisions", () => {
  it.each(["daily", "weekly", "custom", "once"])("preserves %s rules and history for both legacy and metadata-only editor bodies", async recurrence => {
    const c = await make({ recurrence }), custom_days = recurrence === "custom" ? [0, 3] : null;
    // This is the dedicated assignment-modal contract, including its photo flag.
    await assign(c, [{ ...rule(2, recurrence, custom_days), requires_photo: false }]);
    const approved = await approve(c); await calendar(); await calendar("2026-03-09");
    const beforeRules = await f.store.rows("chore_assignment_rules"), before = await rows(c);
    const prior = await f.store.one("chores", Number(c.id), "Chore");
    await http(`/api/chores/${c.id}`, "PUT", { title: "Metadata edited", description: "No schedule change", points: 17, icon: "star", difficulty: "medium", category_id: f.category.id, recurrence: "once", requires_photo: false, assigned_user_ids: [] });
    await http(`/api/chores/${c.id}`, "PUT", { title: "Second edit", points: 19 });
    expect(await f.store.rows("chore_assignment_rules")).toEqual(beforeRules);
    expect(await rows(c)).toEqual(before);
    expect(await f.store.one("chores", Number(c.id), "Chore")).toMatchObject({ recurrence: prior.recurrence, created_at: prior.created_at, requires_photo: prior.requires_photo });
    await calendar(); await calendar("2026-03-09"); expect(await rows(c)).toEqual(before);
    await assign(c, []); // Explicit unassignment, never a metadata save.
    expect((await rows(c)).filter(a => a.status === "pending" && String(a.date) >= day())).toHaveLength(0);
    expect((await f.store.one("chore_assignments", Number(approved.id), "Assignment")).status).toBe("verified");
    expect((await f.store.rows("chore_assignment_rules")).every(r => !r.is_active)).toBe(true);
    await calendar("2026-03-09"); expect((await rows(c)).filter(a => a.date === "2026-03-09")).toHaveLength(0);
  });
  it("requires an explicit assignment list on the assignment endpoint", async () => {
    const c = await make(), before = await f.store.rows("chore_assignment_rules");
    await http(`/api/chores/${c.id}/assign`, "POST", {}, 1, 422);
    expect(await f.store.rows("chore_assignment_rules")).toEqual(before);
  });
  it("applies the same safe unassignment policy to explicit rule deletion", async () => {
    const c = await make(); await calendar(); await at("2026-03-05T18:00:00Z");
    const prior = (await rows(c)).filter(a => String(a.date) < day()), r = (await f.store.rows("chore_assignment_rules"))[0];
    await http(`/api/chores/rules/${r.id}`, "DELETE", undefined, 1, 204);
    expect(await rows(c)).toEqual(prior);
    await at("2026-03-08T18:00:00Z"); await http(`/api/chores/rules/${r.id}`, "PUT", { is_active: true }); await calendar();
    expect((await rows(c)).map(a => a.date)).toEqual([...prior.map(a => a.date), "2026-03-08"]);
  });
  it("applies explicit future schedule changes without reopening verified work", async () => {
    const c = await make(), approved = await approve(c); await calendar(); await calendar("2026-03-09");
    await assign(c, [{ ...rule(2, "custom", [0, 3]), requires_photo: false }]);
    await calendar(); await calendar("2026-03-09");
    expect((await rows(c)).map(a => a.date).sort()).toEqual(["2026-03-02", "2026-03-05", "2026-03-09", "2026-03-12"]);
    await assign(c, [{ ...rule(2, "once"), requires_photo: false }]); await calendar("2026-03-09");
    expect(await rows(c)).toHaveLength(1);
    expect((await rows(c))[0]).toMatchObject({ id: approved.id, status: "verified" });
  });
});

describe("local recurrence anchors, activation and persistent future slots", () => {
  it.each([
    ["weekly", "2026-03-03T05:30:00Z", "2026-03-02"],
    ["fortnightly", "2026-03-03T05:30:00Z", "2026-03-02"],
    ["weekly", "2026-10-27T04:30:00Z", "2026-10-26"],
    ["fortnightly", "2026-10-27T04:30:00Z", "2026-10-26"],
  ])("keeps %s on local Monday across DST after creation at %s", async (recurrence, instant, date) => {
    await at(instant); const c = await make({ recurrence });
    expect(String(c.created_at).slice(0, 10)).not.toBe(date);
    await calendar(date); expect((await rows(c)).map(a => a.date)).toEqual([date]);
    const next = addDays(date, 7), following = addDays(date, 14);
    await calendar(next); expect((await rows(c)).some(a => a.date === next)).toBe(recurrence === "weekly");
    await calendar(following); expect((await rows(c)).some(a => a.date === following)).toBe(true);
    const before = await rows(c); await calendar(following); expect(await rows(c)).toEqual(before);
    await at(new Date(`${following}T00:00:00`).toISOString());
    expect(await f.runtime.scheduler.run(new Date())).toBe(true);
    expect(await f.runtime.scheduler.run(new Date(), true)).toBe(false);
    expect(await rows(c)).toEqual(before);
  });
  it("distinguishes date-only anchors from UTC, offset and naive SQLite timestamps", () => {
    for (const anchor of ["2026-03-02", "2026-03-03T05:30:00Z", "2026-03-03 05:30:00.123456", "2026-03-02T23:30:00-06:00"]) {
      expect(scheduleDate(anchor)).toBe("2026-03-02");
      expect(occurs("weekly", "2026-03-09", anchor, null)).toBe(true);
      expect(occurs("weekly", "2026-03-10", anchor, null)).toBe(false);
      expect(occurs("fortnightly", "2026-03-09", anchor, null)).toBe(false);
      expect(occurs("fortnightly", "2026-03-16", anchor, null)).toBe(true);
      expect(activeWeekdays([{ recurrence: "weekly" }], { created_at: anchor })).toEqual([0]);
    }
  });
  it.each(["2026-03-02", "2026-10-26"])("aligns custom-weekday rotations across DST from %s", async date => {
    await at(new Date(`${date}T23:30:00`).toISOString()); const c = await make({ assigned_user_ids: [] });
    await assign(c, [{ ...rule(2, "custom", [0, 3]), requires_photo: false }, { ...rule(3, "custom", [0, 3]), requires_photo: false }], { enabled: true, cadence: "daily" });
    await calendar(date); const thursday = addDays(date, 3), next = addDays(date, 7);
    await calendar(next);
    expect((await rows(c)).find(a => a.date === thursday)?.user_id).toBe(f.users[3].id);
    expect((await rows(c)).find(a => a.date === next)?.user_id).toBe(f.users[2].id);
    const before = await rows(c);
    await at(new Date(`${thursday}T00:00:00`).toISOString()); await f.runtime.scheduler.run(new Date());
    await at(new Date(`${next}T00:00:00`).toISOString()); await f.runtime.scheduler.run(new Date());
    await calendar(next); expect(await rows(c)).toEqual(before);
  });
  it.each(["2026-03-05", "2026-03-08"])("persists upcoming daily assignments without pre-activation History on %s", async date => {
    await at(date + "T18:00:00Z"); const c = await make(); await calendar();
    const assignments = await rows(c);
    expect(assignments.every(a => String(a.date) >= date)).toBe(true);
    expect(assignments).toHaveLength(date.endsWith("05") ? 4 : 1);
    await calendar(addDays(monday(date), 7));
    const future = (await rows(c)).find(a => String(a.date) > date)!;
    expect(future.status).toBe("pending");
    await http(`/api/chores/${c.id}/complete?assignment_id=${future.id}`, "POST", undefined, 2, 404);
    await http(`/api/chores/assignments/${future.id}/verify`, "POST", undefined, 1, 404);
    const detail = await http(`/api/chores/${c.id}`), history = await http(`/api/stats/history/${f.users[2].id}`, "GET", undefined, 2);
    expect(detail.assignments.map((a: Row) => a.date)).toEqual([date]);
    expect(history.last_7_days).toEqual({ completed: 0, total: 1 });
    await calendar(monday(date)); const before = await rows(c); await calendar(monday(date)); expect(await rows(c)).toEqual(before);
  });
  it("retains distinct child activation dates through metadata edits, unassignment and reactivation", async () => {
    const c = await make(); const verified = await approve(c); await calendar();
    const first = await rows(c); await at("2026-03-05T18:00:00Z");
    await assign(c, [{ ...rule(), requires_photo: false }, { ...rule(3), requires_photo: false }]); await calendar();
    expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(first);
    expect((await rows(c)).filter(a => a.user_id === f.users[3].id).map(a => a.date)).toEqual(["2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08"]);
    const originalRule = (await f.store.rows("chore_assignment_rules")).find(r => r.user_id === f.users[3].id)!;
    await at("2026-03-06T18:00:00Z"); await assign(c, [{ ...rule(), requires_photo: false }]);
    await at("2026-03-08T18:00:00Z"); await assign(c, [{ ...rule(), requires_photo: false }, { ...rule(3), requires_photo: false }]); await calendar();
    const secondDates = (await rows(c)).filter(a => a.user_id === f.users[3].id).map(a => a.date);
    expect(secondDates).toEqual(["2026-03-05", "2026-03-08"]);
    expect((await f.store.one("chore_assignment_rules", Number(originalRule.id), "Rule")).created_at).toBe(originalRule.created_at);
    expect((await f.store.one("chore_assignments", Number(verified.id), "Assignment")).status).toBe("verified");
    const before = await rows(c); await calendar("2026-02-23"); expect(await rows(c)).toEqual(before);
  });
  it.each([false, true])("preserves accepted future trades through viewing and restart (rotation=%s)", async rotation => {
    const c = await make();
    if (rotation) await assign(c, [{ ...rule(), requires_photo: false }, { ...rule(3), requires_photo: false }], { enabled: true, cadence: "daily" });
    await calendar();
    const future = (await rows(c)).find(a => a.date === "2026-03-06" && a.user_id === f.users[2].id)!;
    const trade = await http("/api/calendar/trade", "POST", { assignment_id: future.id, target_user_id: f.users[3].id }, 2);
    await http(`/api/calendar/trade/${trade.notification_id}/accept`, "POST", undefined, 3);
    // Durable original-owner exclusion still works after the notice is removed.
    for (const n of await f.store.rows("notifications")) if (n.type === "trade_accepted") await f.store.remove("notifications", Number(n.id));
    await assign(c, rotation ? [{ ...rule(), requires_photo: false }, { ...rule(3), requires_photo: false }] : [{ ...rule(), requires_photo: false }], rotation ? { enabled: true, cadence: "daily" } : undefined);
    const rotationBefore = await f.store.rows("chore_rotations"); await calendar(); await calendar();
    expect(await f.store.rows("chore_rotations")).toEqual(rotationBefore);
    expect((await rows(c)).filter(a => a.date === future.date)).toEqual([expect.objectContaining({ id: future.id, user_id: f.users[3].id, status: "pending" })]);
    await at("2026-03-06T18:00:00Z"); await f.runtime.scheduler.run(new Date(), true); await calendar();
    expect((await rows(c)).filter(a => a.date === future.date)).toHaveLength(1);
    const approved = await approve(c, 3); expect(approved.id).toBe(future.id);
  });
  it("preserves exclusions and vacation decisions through explicit rotation assignment", async () => {
    const c = await make(); await calendar();
    const removed = (await rows(c)).find(a => a.date === "2026-03-04")!;
    await http(`/api/calendar/assignments/${removed.id}`, "DELETE", undefined, 1, 204);
    await f.store.insert("vacation_periods", { start_date: "2026-03-09", end_date: "2026-03-15", created_by: f.users[1].id, is_active: true });
    const exclusion = await f.store.rows("chore_exclusions");
    await assign(c, [{ ...rule(), requires_photo: false }, { ...rule(3), requires_photo: false }], { enabled: true, cadence: "daily" });
    await calendar(); await calendar("2026-03-09");
    expect(await f.store.rows("chore_exclusions")).toEqual(exclusion);
    expect((await rows(c)).some(a => String(a.date) >= "2026-03-09")).toBe(false);
    expect((await rows(c)).some(a => a.date === "2026-03-04" && a.user_id === f.users[2].id)).toBe(false);
  });
});

describe("Party and milestone correction reporting", () => {
  async function checkReports(expected: number) {
    const party = await http("/api/stats/party"), leaderboard = await http("/api/stats/leaderboard"), progress = await http("/api/progress", "GET", undefined, 2);
    expect(party.activity.filter((a: Row) => a.type === "xp" && a.user_id === f.users[2].id).reduce((n: number, a: Row) => n + Number(a.xp), 0)).toBe(expected);
    expect(leaderboard.find((u: Row) => u.id === f.users[2].id).weekly_xp).toBe(expected);
    expect(progress.summary.total_xp).toBe(expected);
    expect((await f.store.rows("point_transactions")).filter(t => t.user_id === f.users[2].id).reduce((n, t) => n + Number(t.amount), 0)).toBe(expected);
  }
  it("shows active independent awards, cancels reversed ones and counts reapproval once", async () => {
    const a = await make({ title: "First" }), b = await make({ title: "Independent", points: 20 });
    const approved = await approve(a); await approve(b); await checkReports(30);
    const original = await f.store.rows("point_transactions"); await undo(approved.id); await checkReports(20);
    for (const transaction of original) expect(await f.store.one("point_transactions", Number(transaction.id), "Original transaction")).toEqual(transaction);
    await approve(a); await checkReports(30);
  });
  it("removes reversed achievement bonuses from Party while retaining immutable ledger history", async () => {
    await f.store.insert("achievements", { key: "first", title: "First", description: "Synthetic", icon: "star", criteria: { type: "total_completions", count: 1 }, points_reward: 3, tier: null, group_key: null, sort_order: 1 });
    const c = await make(), approved = await approve(c); await checkReports(13);
    await undo(approved.id); await checkReports(0);
    expect((await f.store.rows("notifications")).filter(n => n.type === "achievement_unlocked")).toHaveLength(0);
    await approve(c); await checkReports(13);
  });
  it("corrects a Sunday award undone on Monday without subtracting Monday's independent earnings", async () => {
    await at("2026-11-01T18:00:00Z"); const c = await make(), old = await approve(c);
    await at("2026-11-02T18:00:00Z"); await approve(await make({ title: "Monday", points: 20 }));
    await undo(old.id); await checkReports(20);
    const progress = await http("/api/progress", "GET", undefined, 2);
    expect(progress.days.find((d: Row) => d.date === "2026-11-01").xp).toBe(0);
    expect(progress.days.find((d: Row) => d.date === "2026-11-02").xp).toBe(20);
  });
  it("supersedes only proven invalid streak milestones and retains legacy/valid notices", async () => {
    const c = await make(); let first: Row | undefined;
    for (let i = 0; i < 7; i++) {
      await at(`${addDays("2026-03-02", i)}T18:00:00Z`); await f.runtime.scheduler.run(new Date());
      const approved = await approve(c); first ??= approved;
    }
    const notice = (await f.store.rows("notifications")).find(n => n.type === "streak_milestone")!;
    expect(notice.reference_id).toBe(7);
    const legacy = await f.store.insert("notifications", { user_id: f.users[2].id, type: "streak_milestone", title: "Historical", message: "Unattributed legacy milestone", reference_type: "streak", reference_id: null, is_read: false });
    const extra = await approve(await make()); await undo(extra.id);
    expect((await f.store.one("notifications", Number(notice.id), "Milestone")).type).toBe("streak_milestone");
    await undo(first!.id);
    expect(await f.store.one("notifications", Number(notice.id), "Milestone")).toMatchObject({ type: "streak_milestone_reversed", is_read: true });
    expect((await f.store.one("notifications", Number(legacy.id), "Legacy milestone")).type).toBe("streak_milestone");
    expect(object((await f.store.one("users", f.users[2].id, "Kid"))).longest_streak).toBe(6);
    expect(await f.db.prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
  });
});
