import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runtimeFixture } from "../helpers/runtime.js";
import { createAccessToken } from "../../src/auth/tokens.js";
import { DailyScheduler } from "../../src/runtime/scheduler.js";
import { day, monday, type Row } from "../../src/business/store.js";
import { approvalKey, freezeKey } from "../../src/business/progressState.js";
import { deleteState, getState } from "../../src/runtime/state.js";
import { createBusinessRouter } from "../../src/business/index.js";
import { createApp } from "../../src/app.js";
import { UploadStorage } from "../../src/business/uploads.js";
import type { PushSender } from "../../src/runtime/push.js";

let f: Awaited<ReturnType<typeof runtimeFixture>>;
const execute = promisify(execFile), root = fileURLToPath(new URL("../../", import.meta.url));
const sender = vi.fn<PushSender>(async () => undefined);
beforeEach(async () => {
  vi.stubEnv("TZ", "America/Chicago");
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-03-02T18:00:00Z"));
  vi.spyOn(Math, "random").mockReturnValue(.99);
  sender.mockClear(); f = await runtimeFixture(sender);
});
afterEach(async () => { await f?.dispose(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
async function at(instant: string) {
  vi.setSystemTime(new Date(instant));
  for (let i = 0; i < f.users.length; i++) f.tokens[i] = await createAccessToken(f.users[i].id, f.users[i].role, f.config);
}
async function json(path: string, method = "GET", user = 1, body?: unknown, status = 200): Promise<Row> {
  const response = await f.http(path, method, user, body); expect(response.status, `${method} ${path}`).toBe(status); return response.json();
}
async function chore(extra: Row = {}) {
  return json("/api/chores", "POST", 1, { title: "Synthetic quest", points: 10, difficulty: "easy", category_id: f.category.id, recurrence: "daily", assigned_user_ids: [f.users[2].id], ...extra }, 201);
}
async function approve(c: Row) {
  const completed = await json(`/api/chores/${c.id}/complete`, "POST", 2);
  return json(`/api/chores/assignments/${completed.id}/verify`, "POST");
}
const undo = (id: unknown) => f.http(`/api/chores/assignments/${id}/uncomplete`, "POST", 1);
const account = () => f.store.one("users", f.users[2].id, "Kid");
async function badge(criteria: Row, reward = 3, key = "fixture") {
  return f.store.insert("achievements", { key, title: key, description: "Synthetic", icon: "star", criteria, points_reward: reward, tier: null, group_key: null, sort_order: 1 });
}
async function snapshot() {
  const result: Record<string, Row[]> = {};
  for (const table of ["users", "chore_assignments", "point_transactions", "user_achievements", "notifications", "app_settings"] as const) result[table] = await f.store.rows(table);
  return result;
}

describe("partial weeks and local midnight", () => {
  it.each(["2026-03-02", "2026-03-05", "2026-03-08"])("starts a newly created daily quest on %s without backfill", async date => {
    await at(date + "T18:00:00Z"); const c = await chore();
    const start = monday(date), calendar = await json(`/api/calendar?week_start=${start}`);
    const assignments = (await f.store.rows("chore_assignments")).filter(a => a.chore_id === c.id);
    expect(assignments.every(a => String(a.date) >= date)).toBe(true);
    expect(assignments.filter(a => a.date === date)).toHaveLength(1);
    expect(assignments).toHaveLength(date.endsWith("02") ? 7 : date.endsWith("05") ? 4 : 1);
    expect(calendar.week_start).toBe(start);
    const original = await f.store.rows("chore_assignments");
    await json(`/api/calendar?week_start=${start}`); expect(await f.store.rows("chore_assignments")).toEqual(original);
    await json(`/api/calendar?week_start=${date === start ? "2026-03-03" : date}`, "GET", 1, undefined, 400);
  });
  it("does not backdate an additional child's assignment or a reactivated rule", async () => {
    const c = await chore(); await json("/api/calendar?week_start=2026-03-02");
    await at("2026-03-05T18:00:00Z");
    await json(`/api/chores/${c.id}/assign`, "POST", 1, { assignments: f.users.slice(2).map(u => ({ user_id: u.id, recurrence: "daily" })) }, 201);
    await json("/api/calendar?week_start=2026-03-02");
    const other = (await f.store.rows("chore_assignments")).filter(a => a.user_id === f.users[3].id);
    expect(other.map(a => a.date)).toEqual(["2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08"]);
    const rule = (await f.store.rows("chore_assignment_rules")).find(r => r.user_id === f.users[3].id)!;
    await f.http(`/api/chores/rules/${rule.id}`, "DELETE", 1);
    await at("2026-03-08T18:00:00Z"); await json(`/api/chores/rules/${rule.id}`, "PUT", 1, { is_active: true });
    expect(await getState(f.db.prisma, `__runtime_rule_start.${rule.id}`)).toBe("2026-03-08");
    await json("/api/calendar?week_start=2026-03-09");
    expect(await f.db.prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
  });
  it("preserves completed/verified work, exclusions, vacations and rotation state on repeated views", async () => {
    const c = await chore(), a = await approve(c);
    await json(`/api/chores/${c.id}/assign`, "POST", 1, { assignments: f.users.slice(2).map(u => ({ user_id: u.id, recurrence: "daily" })), rotation: { enabled: true, cadence: "daily" } }, 201);
    await f.store.insert("chore_exclusions", { chore_id: c.id, user_id: f.users[2].id, date: "2026-03-04" });
    await f.store.insert("vacation_periods", { start_date: "2026-03-06", end_date: "2026-03-07", is_active: true, created_by: f.users[1].id });
    const rotation = await f.store.rows("chore_rotations");
    await json("/api/calendar?week_start=2026-03-02"); await json("/api/calendar?week_start=2026-03-02");
    expect(await f.store.rows("chore_rotations")).toEqual(rotation);
    expect((await f.store.one("chore_assignments", Number(a.id), "Assignment")).status).toBe("verified");
    const rows = await f.store.rows("chore_assignments");
    expect(rows.some(r => ["2026-03-06", "2026-03-07"].includes(String(r.date)))).toBe(false);
    expect(rows.some(r => r.user_id === f.users[2].id && r.date === "2026-03-04")).toBe(false);
  });
  it.each([["weekly", null, 1], ["fortnightly", null, 1], ["custom", [0, 3], 2], ["once", null, 1]])("preserves %s recurrence and Monday navigation", async (recurrence, custom_days, count) => {
    const c = await chore({ recurrence, custom_days });
    await json("/api/calendar?week_start=2026-03-02");
    expect((await f.store.rows("chore_assignments")).filter(a => a.chore_id === c.id)).toHaveLength(Number(count));
    await json("/api/calendar?week_start=2026-03-09");
    if (recurrence === "fortnightly" || recurrence === "once") expect((await f.store.rows("chore_assignments")).filter(a => a.chore_id === c.id)).toHaveLength(1);
  });
  it("keeps the selected rotation owner when the local day differs from UTC", async () => {
    await at("2026-03-06T05:30:00Z"); const c = await chore();
    await json(`/api/chores/${c.id}/assign`, "POST", 1, { assignments: f.users.slice(2).map(u => ({ user_id: u.id, recurrence: "daily" })), rotation: { enabled: true, cadence: "daily" } }, 201);
    const today = (await f.store.rows("chore_assignments")).find(a => a.date === "2026-03-05")!;
    await json("/api/calendar?week_start=2026-03-02");
    expect(await f.store.one("chore_assignments", Number(today.id), "Assignment")).toMatchObject({ user_id: f.users[2].id, date: "2026-03-05" });
  });
  it("rolls over at local midnight on ordinary ticks and reconciles only today after downtime", async () => {
    await at("2026-03-06T05:59:59Z"); const c = await chore();
    const scheduler = new DailyScheduler(f.db.prisma, 23);
    expect(await scheduler.run(new Date())).toBe(true);
    expect(await scheduler.run(new Date())).toBe(false);
    await at("2026-03-06T06:00:00Z"); expect(await scheduler.run(new Date())).toBe(true);
    expect(await new DailyScheduler(f.db.prisma, 23).run(new Date(), true)).toBe(false);
    await at("2026-03-10T18:00:00Z"); expect(await new DailyScheduler(f.db.prisma, 0).run(new Date(), true)).toBe(true);
    expect((await f.store.rows("chore_assignments")).filter(a => a.chore_id === c.id).map(a => a.date)).toEqual(["2026-03-05", "2026-03-06", "2026-03-10"]);
  });
  it("retains a schedule created during vacation and generates only the next eligible day", async () => {
    await f.store.insert("vacation_periods", { start_date: "2026-03-02", end_date: "2026-03-02", is_active: true, created_by: f.users[1].id });
    const c = await chore(); expect(await f.db.prisma.chore_assignments.count()).toBe(0);
    await at("2026-03-03T18:00:00Z"); await new DailyScheduler(f.db.prisma, 0).run(new Date());
    expect((await f.store.rows("chore_assignments")).filter(a => a.chore_id === c.id).map(a => a.date)).toEqual(["2026-03-03"]);
  });
  it("invalidates connected dashboards only after local-day assignment commit", async () => {
    await chore(); await at("2026-03-03T06:00:00Z"); const client = await f.socket();
    expect(await f.runtime.scheduler.run(new Date())).toBe(true);
    await vi.waitFor(() => expect(client.messages.some(m => m.type === "data_changed" && m.data.entity === "assignment")).toBe(true));
    expect((await f.store.rows("chore_assignments")).some(a => a.date === "2026-03-03")).toBe(true);
    const publish = vi.spyOn(f.runtime.hub, "publish"); expect(await f.runtime.scheduler.run(new Date())).toBe(false); expect(publish).not.toHaveBeenCalled();
    client.ws.close();
  });
  it("does not replay committed maintenance when post-commit transport fails", async () => {
    await chore(); await at("2026-03-03T18:00:00Z");
    const delivered = vi.fn(async () => { throw new Error("synthetic transport failure"); });
    const scheduler = new DailyScheduler(f.db.prisma, 0, undefined, delivered);
    expect(await scheduler.run(new Date())).toBe(true); expect(await scheduler.run(new Date())).toBe(false);
    expect(delivered).toHaveBeenCalledOnce();
    expect((await f.store.rows("chore_assignments")).filter(a => a.date === "2026-03-03")).toHaveLength(1);
  });
  it.each([
    ["2026-03-08T05:59:59Z", "2026-03-08T06:00:00Z", "2026-03-08T08:00:00Z", "2026-03-09T05:00:00Z"],
    ["2026-11-01T04:59:59Z", "2026-11-01T05:00:00Z", "2026-11-01T07:30:00Z", "2026-11-02T06:00:00Z"],
  ])("coordinates process restarts through Chicago DST around %s", async (...instants) => {
    await chore();
    const worker = async (instant: string) => JSON.parse((await execute(process.execPath, ["--import", "tsx", fileURLToPath(new URL("../helpers/scheduler-worker.ts", import.meta.url)), `file:${f.db.databasePath.replaceAll("\\", "/")}?connection_limit=1`, instant, "23"], { cwd: root, timeout: 20000, windowsHide: true, env: { ...process.env, TZ: "America/Chicago" } })).stdout);
    const first = await worker(instants[0]), midnight = await worker(instants[1]), repeated = await worker(instants[2]), next = await worker(instants[3]);
    expect(first.ran).toBe(true); expect(midnight.ran).toBe(true); expect(repeated.ran).toBe(false); expect(next.ran).toBe(true);
    expect(midnight.today).toBe(repeated.today); expect(midnight.slot).toBe(repeated.slot);
    const rows = await f.store.rows("chore_assignments"); expect(new Set(rows.map(a => a.date)).size).toBe(rows.length);
  }, 30000);
});

describe("atomic attributed quest reversal", () => {
  it("undoes unverified completion without deducting XP and supersedes awaiting-approval notices", async () => {
    const c = await chore(), completed = await json(`/api/chores/${c.id}/complete`, "POST", 2);
    expect((await undo(completed.id)).status).toBe(200);
    expect(await account()).toMatchObject({ points_balance: 0, total_points_earned: 0, current_streak: 0 });
    expect((await f.store.rows("notifications")).filter(n => n.type === "chore_completed")).toHaveLength(0);
    expect((await f.store.rows("notifications")).filter(n => n.type === "chore_reversed")).toHaveLength(1);
  });
  it("reverses the original base/event award after price edits and preserves a manual bonus", async () => {
    const c = await chore();
    await json("/api/events", "POST", 1, { title: "Double", multiplier: 2, start_date: "2026-03-01T00:00:00Z", end_date: "2026-03-03T00:00:00Z" }, 201);
    const a = await approve(c);
    await json(`/api/chores/${c.id}`, "PUT", 1, { points: 99 });
    await json(`/api/points/${f.users[2].id}/bonus`, "POST", 1, { amount: 7, description: "Independent" });
    expect((await undo(a.id)).status).toBe(200);
    expect(await account()).toMatchObject({ points_balance: 7, total_points_earned: 7, current_streak: 0, longest_streak: 0, last_streak_date: null });
    const txs = await f.store.rows("point_transactions");
    expect(txs.reduce((n, t) => n + Number(t.amount), 0)).toBe(7);
    expect(txs.filter(t => t.type === "chore_reversal").map(t => t.amount)).toEqual([-10, -10]);
    expect(txs.filter(t => t.type === "chore_complete")).toHaveLength(1);
  });
  it("preserves another child's assignment and rejects a Kid's undo", async () => {
    const c = await chore({ assigned_user_ids: [f.users[2].id, f.users[3].id] }), a = await approve(c);
    const response = await f.http(`/api/chores/assignments/${a.id}/uncomplete`, "POST", 2); expect(response.status).toBe(403);
    expect((await undo(a.id)).status).toBe(200);
    const other = (await f.store.rows("chore_assignments")).find(a => a.user_id === f.users[3].id)!;
    expect(other.status).toBe("pending"); expect((await f.store.one("users", f.users[3].id, "Other")).points_balance).toBe(0);
  });
  it("retains a day's streak when another approved quest still qualifies", async () => {
    const first = await approve(await chore()); await approve(await chore());
    expect((await undo(first.id)).status).toBe(200);
    expect(await account()).toMatchObject({ current_streak: 1, longest_streak: 1, last_streak_date: "2026-03-02", points_balance: 10 });
  });
  it("recomputes a broken middle qualifying day instead of decrementing the streak", async () => {
    await approve(await chore());
    await at("2026-03-03T18:00:00Z"); const middle = await approve(await chore());
    await at("2026-03-04T18:00:00Z"); await approve(await chore());
    expect((await undo(middle.id)).status).toBe(200);
    expect(await account()).toMatchObject({ current_streak: 1, longest_streak: 1, last_streak_date: "2026-03-04", points_balance: 20 });
  });
  it.each([false, true])("preserves documented vacation/freeze bridges (vacation=%s)", async vacation => {
    await approve(await chore());
    if (vacation) await f.store.insert("vacation_periods", { start_date: "2026-03-03", end_date: "2026-03-04", is_active: true, created_by: f.users[1].id });
    await at("2026-03-05T18:00:00Z"); await approve(await chore());
    await at("2026-03-06T18:00:00Z"); const last = await approve(await chore());
    expect((await undo(last.id)).status).toBe(200);
    expect(await account()).toMatchObject({ current_streak: 2, longest_streak: 2, last_streak_date: "2026-03-05", streak_freezes_used: vacation ? 0 : 1 });
  });
  it("retains a still-supported achievement and revokes only an invalidated one", async () => {
    const one = await badge({ type: "total_completions", count: 1 }, 3, "one"), two = await badge({ type: "total_completions", count: 2 }, 5, "two");
    const first = await approve(await chore()); await approve(await chore());
    expect((await undo(first.id)).status).toBe(200);
    expect((await f.store.rows("user_achievements")).map(a => a.achievement_id)).toEqual([one.id]);
    expect(await account()).toMatchObject({ points_balance: 13, total_points_earned: 13 });
    const transactions = await f.store.rows("point_transactions");
    const original = transactions.find(t => t.type === "achievement" && t.reference_id === two.id)!;
    expect(transactions.filter(t => t.type === "achievement_reversal").map(t => t.reference_id)).toEqual([original.id]);
  });
  it("revokes dependent XP badges without allowing their own reward to support them", async () => {
    await badge({ type: "total_points_earned", amount: 10 }, 5, "base");
    await badge({ type: "total_points_earned", amount: 15 }, 4, "chain");
    const a = await approve(await chore()); expect((await account()).points_balance).toBe(19);
    expect((await undo(a.id)).status).toBe(200);
    expect(await account()).toMatchObject({ points_balance: 0, total_points_earned: 0 }); expect(await f.db.prisma.user_achievements.count()).toBe(0);
  });
  it("reconciles pet XP and level for the awarded pet after changing the equipped pet", async () => {
    await f.store.update("users", f.users[2].id, { avatar_config: { pet: "cat", pet_xp: 45, pet_xp_map: { cat: 45, dog: 11 } } });
    await badge({ type: "total_completions", count: 1 }, 3);
    const a = await approve(await chore());
    await json("/api/avatar", "PUT", 2, { config: { pet: "dog" } });
    expect((await undo(a.id)).status).toBe(200);
    expect((await account()).avatar_config).toMatchObject({ pet: "dog", pet_xp: 11, pet_xp_map: { cat: 45, dog: 11 } });
  });
  it("rejects spent-point undo without touching rewards, ledger or progress", async () => {
    const a = await approve(await chore()), reward = await json("/api/rewards", "POST", 1, { title: "Synthetic purchase", point_cost: 5 }, 201);
    await json(`/api/rewards/${reward.id}/redeem`, "POST", 2);
    const before = await snapshot(); expect((await undo(a.id)).status).toBe(409); expect(await snapshot()).toEqual(before);
    expect(await f.db.prisma.reward_redemptions.count()).toBe(1);
  });
  it("corrects charts on the original earning date without deducting a later week's unrelated XP", async () => {
    const old = await approve(await chore()); await at("2026-03-09T18:00:00Z"); await approve(await chore());
    expect((await undo(old.id)).status).toBe(200);
    const progress = await json("/api/progress", "GET", 2);
    expect((progress.days as Row[]).find(d => d.date === "2026-03-02")?.xp).toBe(0);
    expect((progress.days as Row[]).find(d => d.date === "2026-03-09")?.xp).toBe(10);
    const leaderboard = await (await f.http("/api/stats/leaderboard", "GET", 2)).json();
    expect(leaderboard.find((r: Row) => r.id === f.users[2].id).weekly_xp).toBe(10);
  });
  it("retries and concurrent requests deduct and notify exactly once, then allow reapproval", async () => {
    await badge({ type: "total_completions", count: 1 }, 3);
    const c = await chore(), a = await approve(c);
    const second = new PrismaClient({ datasources: { db: { url: `file:${f.db.databasePath.replaceAll("\\", "/")}?connection_limit=1` } } });
    try {
      const business = await createBusinessRouter(second, f.config, new UploadStorage(resolve(f.db.directory, "uploads")));
      const app = createApp(undefined, f.config, undefined, business.router);
      const responses = await Promise.all([undo(a.id), request(app).post(`/api/chores/assignments/${a.id}/uncomplete`).set("Authorization", `Bearer ${f.tokens[1]}`)]);
      expect(responses.map(r => r.status)).toEqual([200, 200]);
    } finally { await second.$disconnect(); }
    expect((await undo(a.id)).status).toBe(200);
    expect((await f.store.rows("notifications")).filter(n => n.type === "chore_reversed")).toHaveLength(1);
    expect((await account()).points_balance).toBe(0);
    await approve(c); expect(await account()).toMatchObject({ points_balance: 13, total_points_earned: 13 });
    expect(await f.db.prisma.user_achievements.count()).toBe(1);
    expect((await f.store.rows("point_transactions")).reduce((n, t) => n + Number(t.amount), 0)).toBe(13);
  });
  it("retains owned collectibles and never rerolls the same assignment's quest drop", async () => {
    vi.mocked(Math.random).mockReturnValue(0);
    for (const item_id of ["first", "second"]) await f.store.insert("avatar_items", { category: "hat", item_id, display_name: item_id, rarity: "common", unlock_method: "quest_drop", unlock_value: null, is_default: false });
    const c = await chore(), a = await approve(c);
    const owned = await f.store.rows("user_avatar_items"); expect(owned).toHaveLength(1);
    expect((await undo(a.id)).status).toBe(200);
    expect(await f.store.rows("user_avatar_items")).toEqual(owned);
    await approve(c); expect(await f.store.rows("user_avatar_items")).toEqual(owned);
  });
  it("notifies only the affected child after commit and queues push without provider delivery", async () => {
    const child = await f.socket(), other = await f.socket(3);
    const c = await chore();
    await json("/api/push/subscribe", "POST", 2, { endpoint: "https://fcm.googleapis.com/phase8a-synthetic", keys: { p256dh: "fixture", auth: "fixture" } });
    const a = await approve(c);
    child.messages.length = other.messages.length = 0;
    expect((await undo(a.id)).status).toBe(200);
    await vi.waitFor(() => expect(child.messages.some(m => m.type === "data_changed" && m.data.entity === "points")).toBe(true));
    expect(other.messages.some(m => m.data.entity === "points" || m.data.entity === "notification")).toBe(false);
    expect((await f.store.rows("notifications")).filter(n => n.type === "chore_verified")).toHaveLength(0);
    expect(sender).not.toHaveBeenCalled();
    await f.runtime.push.processBatch();
    expect(sender).toHaveBeenCalledOnce();
    expect(sender.mock.calls[0][1].body).toContain("reversed");
    child.ws.close(); other.ws.close();
  });
  it("rolls back all domain, attribution, ledger, notification and push writes on failure", async () => {
    await badge({ type: "total_completions", count: 1 }, 3); const a = await approve(await chore());
    const before = await snapshot();
    await f.db.prisma.$executeRawUnsafe("CREATE TRIGGER fail_reversal BEFORE INSERT ON notifications WHEN NEW.type='chore_reversed' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
    expect((await undo(a.id)).status).toBe(500); expect(await snapshot()).toEqual(before);
  });
  it.each(["approval", "freeze", "achievement", "achievement-award"])("rejects ambiguous legacy %s provenance atomically", async kind => {
    if (kind.startsWith("achievement")) await badge({ type: "total_completions", count: 1 }, 3);
    const a = await approve(await chore());
    if (kind === "approval") await deleteState(f.db.prisma, approvalKey(Number(a.id)));
    if (kind === "freeze") { await f.store.update("users", f.users[2].id, { streak_freezes_used: 1 }); await deleteState(f.db.prisma, freezeKey(f.users[2].id)); }
    if (kind === "achievement") await f.db.prisma.$executeRawUnsafe("DELETE FROM app_settings WHERE key GLOB '__runtime_achievement.*'");
    if (kind === "achievement-award") await f.db.prisma.$executeRawUnsafe("DELETE FROM point_transactions WHERE type='achievement'");
    const before = await snapshot(); expect((await undo(a.id)).status).toBe(409); expect(await snapshot()).toEqual(before);
  });
});
