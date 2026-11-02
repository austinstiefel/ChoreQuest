import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runtimeFixture } from "../helpers/runtime.js";
import { createAccessToken } from "../../src/auth/tokens.js";
import { day, type Row } from "../../src/business/store.js";
import { getState } from "../../src/runtime/state.js";
import { tradeKey } from "../../src/business/scheduling.js";

let f: Awaited<ReturnType<typeof runtimeFixture>>;
beforeEach(async () => {
  vi.stubEnv("TZ", "America/Chicago"); vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-01T18:00:00Z")); vi.spyOn(Math, "random").mockReturnValue(.99);
  f = await runtimeFixture();
});
afterEach(async () => { await f?.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
async function at(date: string) {
  vi.setSystemTime(new Date(`${date}T18:00:00Z`));
  for (let i = 0; i < f.users.length; i++) f.tokens[i] = await createAccessToken(f.users[i].id, f.users[i].role, f.config);
}
async function http(path: string, method = "GET", body?: unknown, user = 1, status = 200): Promise<any> {
  const response = await f.http(path, method, user, body); expect(response.status, `${method} ${path}`).toBe(status);
  return response.status === 204 ? null : response.json();
}
const make = (extra: Row = {}) => http("/api/chores", "POST", { title: "FIX 2 fixture", points: 10, difficulty: "easy", category_id: f.category.id, recurrence: "daily", assigned_user_ids: f.users.slice(2).map(u => u.id), ...extra }, 1, 201);
const rows = (c: Row) => f.store.rows("chore_assignments").then(rows => rows.filter(a => a.chore_id === c.id));
const rules = (c: Row) => f.store.rows("chore_assignment_rules").then(rows => rows.filter(r => r.chore_id === c.id));
const calendar = (start = "2026-03-02") => http(`/api/calendar?week_start=${start}`);
const assignment = (user = 2, extra: Row = {}) => ({ user_id: f.users[user].id, recurrence: "daily", requires_photo: false, ...extra });
const assign = (c: Row, assignments: Row[], rotation?: Row) => http(`/api/chores/${c.id}/assign`, "POST", { assignments, ...(rotation ? { rotation } : {}) }, 1, 201);
async function trade(a: Row, from: number, to: number) {
  const proposed = await http("/api/calendar/trade", "POST", { assignment_id: a.id, target_user_id: f.users[to].id }, from);
  await http(`/api/calendar/trade/${proposed.notification_id}/accept`, "POST", undefined, to);
  // A durable decision must survive even after its legacy notice is deleted.
  for (const n of await f.store.rows("notifications")) if (n.type === "trade_accepted") await f.store.remove("notifications", Number(n.id));
  expect(await getState(f.db.prisma, tradeKey(Number(a.id)))).toBe(true);
}

describe("explicit PUT assignment reconciliation", () => {
  it.each(["PUT", "POST"])("reconciles two future weeks through %s without changing other children, history, exclusions or trades", async method => {
    const c = await make();
    const sunday = (await rows(c)).find(a => a.user_id === f.users[3].id)!;
    await http(`/api/chores/assignments/${sunday.id}/skip`, "POST");
    await calendar(); await calendar("2026-03-09");
    await at("2026-03-02");
    const completed = await http(`/api/chores/${c.id}/complete`, "POST", undefined, 3);
    await http(`/api/chores/assignments/${completed.id}/verify`, "POST");
    await at("2026-03-03"); await http(`/api/chores/${c.id}/complete`, "POST", undefined, 3);
    await at("2026-03-05");
    // Trade INTO the child being removed, so cleanup must inspect the marker,
    // not merely assume that every assignment owned by that child is ordinary.
    const target = (await rows(c)).find(a => a.user_id === f.users[3].id && a.date === "2026-03-06")!;
    await http(`/api/calendar/assignments/${target.id}`, "DELETE", undefined, 1, 204);
    const offered = (await rows(c)).find(a => a.user_id === f.users[2].id && a.date === target.date)!;
    await trade(offered, 2, 3);
    const before = await rows(c), remaining = before.filter(a => a.user_id === f.users[2].id);
    const history = before.filter(a => a.user_id === f.users[3].id && String(a.date) < day());
    expect(history.map(a => a.status)).toEqual(expect.arrayContaining(["verified", "completed", "skipped", "pending"]));
    expect(before.filter(a => a.user_id === f.users[3].id && String(a.date) >= day() && a.id !== offered.id).length).toBeGreaterThan(7);
    const beforeRules = await rules(c), exclusions = await f.store.rows("chore_exclusions"), state = await f.store.rows("app_settings");
    await http(`/api/chores/${c.id}`, "PUT", { title: "Metadata only", points: 17 });
    expect(await rows(c)).toEqual(before); expect(await rules(c)).toEqual(beforeRules);
    expect(await f.store.rows("app_settings")).toEqual(state);
    if (method === "PUT") await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: [f.users[2].id] });
    else await assign(c, [assignment()]);
    expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(remaining);
    expect((await rows(c)).filter(a => a.user_id === f.users[3].id)).toEqual(before.filter(a => a.user_id === f.users[3].id && (String(a.date) < day() || a.id === offered.id)));
    expect((await rules(c)).find(r => r.user_id === f.users[3].id)?.is_active).toBe(false);
    expect(await f.store.rows("chore_exclusions")).toEqual(exclusions);
    for (const date of ["2026-03-05", "2026-03-06", "2026-03-09"]) {
      await at(date); await f.runtime.scheduler.run(new Date());
      await calendar(); await calendar("2026-03-09"); await calendar("2026-03-09");
      expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(remaining);
      expect((await rows(c)).filter(a => a.user_id === f.users[3].id && String(a.date) >= "2026-03-05")).toEqual([expect.objectContaining({ id: offered.id })]);
    }
    expect(await getState(f.db.prisma, tradeKey(Number(offered.id)))).toBe(true);
    expect(await f.store.rows("chore_exclusions")).toEqual(exclusions);
    expect(await f.db.prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
  });

  it("protects an accepted trade scheduled today when its recipient is omitted from PUT", async () => {
    const c = await make({ assigned_user_ids: [f.users[2].id] }), offered = (await rows(c))[0];
    await trade(offered, 2, 3);
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: [f.users[2].id] });
    expect(await rows(c)).toEqual([expect.objectContaining({ id: offered.id, user_id: f.users[3].id })]);
    expect(await getState(f.db.prisma, tradeKey(Number(offered.id)))).toBe(true);
  });

  it("also reconciles omitted legacy assignment owners without rule rows", async () => {
    const c = await make(); await calendar(); await calendar("2026-03-09");
    const legacyRule = (await rules(c)).find(r => r.user_id === f.users[3].id)!;
    await f.store.remove("chore_assignment_rules", Number(legacyRule.id));
    const other = (await rows(c)).filter(a => a.user_id === f.users[2].id);
    await at("2026-03-05");
    const past = (await rows(c)).filter(a => a.user_id === f.users[3].id && String(a.date) < day());
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: [f.users[2].id] });
    await calendar(); await calendar("2026-03-09"); await f.runtime.scheduler.run(new Date());
    expect((await rows(c)).filter(a => a.user_id === f.users[3].id)).toEqual(past);
    expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(other);
  });

  it("reactivates from today, keeps exclusions and never backfills the inactive interval", async () => {
    const c = await make(); await calendar(); await calendar("2026-03-09");
    const initialRules = await rules(c), removedRule = initialRules.find(r => r.user_id === f.users[3].id)!;
    await at("2026-03-05");
    const past = (await rows(c)).filter(a => a.user_id === f.users[3].id && String(a.date) < day());
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: [f.users[2].id] });
    const exclusion = await f.store.insert("chore_exclusions", { chore_id: c.id, user_id: f.users[3].id, date: "2026-03-08" });
    await at("2026-03-08");
    const remaining = (await rows(c)).filter(a => a.user_id === f.users[2].id);
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: f.users.slice(2).map(u => u.id) });
    await calendar(); await calendar("2026-03-09");
    expect((await rows(c)).filter(a => a.user_id === f.users[3].id && String(a.date) <= day())).toEqual(past);
    expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(remaining);
    expect(await f.store.one("chore_exclusions", Number(exclusion.id), "Exclusion")).toEqual(exclusion);
    expect(await getState(f.db.prisma, `__runtime_rule_start.${removedRule.id}`)).toBe("2026-03-08");
    expect(await f.store.one("chore_assignment_rules", Number(removedRule.id), "Rule")).toMatchObject({ created_at: removedRule.created_at, is_active: true });
    const before = await rows(c), beforeRules = await rules(c), state = await f.store.rows("app_settings");
    for (const assigned_user_ids of [undefined, [], null]) await http(`/api/chores/${c.id}`, "PUT", { title: "Metadata edit", ...(assigned_user_ids === undefined ? {} : { assigned_user_ids }) });
    expect(await rows(c)).toEqual(before); expect(await rules(c)).toEqual(beforeRules); expect(await f.store.rows("app_settings")).toEqual(state);
    await calendar("2026-03-09"); expect(await rows(c)).toEqual(before);
  });

  it.each([false, true])("starts a newly added PUT child midweek without backfill (vacation=%s)", async vacation => {
    const c = await make({ assigned_user_ids: [f.users[2].id] }); await calendar(); await calendar("2026-03-09");
    const other = await rows(c); await at("2026-03-05");
    if (vacation) await f.store.insert("vacation_periods", { start_date: day(), end_date: day(), created_by: f.users[1].id, is_active: true });
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: f.users.slice(2).map(u => u.id) });
    await calendar(); await calendar("2026-03-09");
    expect((await rows(c)).filter(a => a.user_id === f.users[2].id)).toEqual(other);
    const added = (await rows(c)).filter(a => a.user_id === f.users[3].id);
    expect(added[0].date).toBe(vacation ? "2026-03-06" : "2026-03-05");
    expect(added.every(a => String(a.date) >= day())).toBe(true);
    const before = await rows(c); await calendar(); await calendar("2026-03-09"); expect(await rows(c)).toEqual(before);
  });

  it("does not create duplicate rotation-day slots or rewrite rotation state through legacy PUT", async () => {
    const c = await make({ assigned_user_ids: [] });
    await assign(c, [assignment(), assignment(3)], { enabled: true, cadence: "daily" });
    await calendar(); await calendar("2026-03-09");
    const before = await rows(c), rotation = await f.store.rows("chore_rotations"), beforeRules = await rules(c);
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: f.users.slice(2).map(u => u.id), title: "Same membership" });
    expect(await rows(c)).toEqual(before); expect(await rules(c)).toEqual(beforeRules);
    expect(await f.store.rows("chore_rotations")).toEqual(rotation);
    await http(`/api/chores/${c.id}`, "PUT", { assigned_user_ids: [f.users[2].id] });
    const remaining = before.filter(a => a.user_id === f.users[2].id);
    expect(await rows(c)).toEqual(remaining);
    await calendar(); await calendar("2026-03-09"); await f.runtime.scheduler.run(new Date());
    expect(await rows(c)).toEqual(remaining);
    expect(await f.store.rows("chore_rotations")).toEqual(rotation);
  });

  it("retains each selected child's own recurrence instead of falling back from null custom days", async () => {
    const c = await make({ assigned_user_ids: [], recurrence: "custom", custom_days: [6] });
    await assign(c, [assignment(2, { recurrence: "custom", custom_days: null }), assignment(3)]);
    await calendar(); const before = await rows(c), beforeRules = await rules(c);
    await http(`/api/chores/${c.id}`, "PUT", { recurrence: "custom", custom_days: [6], assigned_user_ids: f.users.slice(2).map(u => u.id) });
    expect(await rows(c)).toEqual(before); expect(await rules(c)).toEqual(beforeRules);
  });

  it("rolls back metadata, rules and assignments if a requested user is invalid", async () => {
    const c = await make(); await calendar(); await calendar("2026-03-09");
    const inactive = (await rules(c)).find(r => r.user_id === f.users[2].id)!;
    await http(`/api/chores/rules/${inactive.id}`, "PUT", { is_active: false });
    const before = await rows(c), beforeRules = await rules(c), chore = await f.store.one("chores", Number(c.id), "Chore"), state = await f.store.rows("app_settings");
    await http(`/api/chores/${c.id}`, "PUT", { title: "Must roll back", assigned_user_ids: [f.users[2].id, 999999] }, 1, 404);
    expect(await rows(c)).toEqual(before); expect(await rules(c)).toEqual(beforeRules);
    expect(await f.store.one("chores", Number(c.id), "Chore")).toEqual(chore);
    expect(await f.store.rows("app_settings")).toEqual(state);
  });
});
