import { Prisma } from "@prisma/client";
import { BusinessError, localDate, object, type Row, type Store } from "./store.js";
import { achievementSatisfied, effectiveStreak, notify, petLevel, points } from "./gamification.js";
import { approvalKey, freezeKey, grantKey, type Approval, type Freeze, type Grant, type PetAward } from "./progressState.js";
import { getState, putState } from "../runtime/state.js";

function conflict(detail: string): never { throw new BusinessError(409, detail); }
function removePetAward(user: Row, grant: PetAward) {
	if (!grant.pet || !grant.amount) return;
	const config = structuredClone(object(user.avatar_config)), map = { ...object(config.pet_xp_map) };
	const current = Number(map[grant.pet] ?? (config.pet === grant.pet ? config.pet_xp ?? 0 : 0));
	if (!Number.isSafeInteger(current) || current < grant.amount) conflict("Pet XP attribution is inconsistent; no progress was changed");
	map[grant.pet] = current - grant.amount;
	config.pet_xp_map = map;
	if (config.pet === grant.pet) config.pet_xp = map[grant.pet];
	user.avatar_config = config;
}
async function deduct(store: Store, user: Row, grant: PetAward, type: string, reference: number, actor: number, transactions?: Row[]) {
	if (!Number.isSafeInteger(grant.amount) || grant.amount < 0) conflict("Award attribution is invalid; no progress was changed");
	if (Number(user.points_balance) < grant.amount) conflict("Awarded points have been spent; restore sufficient points before undoing this quest");
	if (Number(user.total_points_earned) < grant.amount) conflict("Earned XP attribution is inconsistent; no progress was changed");
	user.points_balance = Number(user.points_balance) - grant.amount;
	user.total_points_earned = Number(user.total_points_earned) - grant.amount;
	removePetAward(user, grant);
	if (transactions) {
		for (const transaction of transactions) await points(store, Number(user.id), -Number(transaction.amount), type, "Quest reversal: original XP transaction corrected", Number(transaction.id), actor);
	} else if (grant.amount) await points(store, Number(user.id), -grant.amount, type, "Quest reversal: original XP transaction corrected", reference, actor);
	await store.update("users", Number(user.id), { points_balance: user.points_balance, total_points_earned: user.total_points_earned, avatar_config: user.avatar_config });
}
function streakHistory(assignments: Row[], vacations: Row[], freezes: Freeze[]) {
	const verified = assignments.filter(a => a.status === "verified");
	if (verified.some(a => !a.verified_at)) conflict("Historical streak attribution is missing; no progress was changed");
	const dates = [...new Set(verified.map(a => localDate(String(a.verified_at))))].sort();
	let run = 0, longest = 0, last: string | null = null;
	// Scan qualifying activity, not every elapsed calendar day. Vacations cover
	// a gap only when their inclusive intervals form uninterrupted coverage.
	const covered = (from: string, to: string) => {
		let end = Date.parse(from + "T00:00:00Z") + 86400000;
		const limit = Date.parse(to + "T00:00:00Z");
		for (const v of vacations.filter(v => v.is_active).sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))) {
			const start = Date.parse(String(v.start_date) + "T00:00:00Z"), finish = Date.parse(String(v.end_date) + "T00:00:00Z") + 86400000;
			if (start <= end && finish > end) end = finish;
		}
		return end >= limit;
	};
	for (const date of dates) {
		run = last && (covered(last, date) || freezes.some(f => f.from === last && f.to === date)) ? run + 1 : 1;
		longest = Math.max(longest, run); last = date;
	}
	return { current_streak: run, longest_streak: longest, last_streak_date: last };
}
async function reconcileStreak(store: Store, user: Row, before: Row[], after: Row[]) {
	const vacations = await store.rows("vacation_periods"), freezes = await getState<Freeze[]>(store.db, freezeKey(Number(user.id))) ?? [];
	if (Number(user.streak_freezes_used) !== freezes.length) conflict("Historical streak-freeze attribution is missing; no progress was changed");
	const prior = streakHistory(before, vacations, freezes);
	if (Number(user.longest_streak) > prior.longest_streak) conflict("Historical streak activity is incomplete; no progress was changed");
	Object.assign(user, streakHistory(after, vacations, freezes));
	user.current_streak = effectiveStreak(user, vacations);
	await store.update("users", Number(user.id), { current_streak: user.current_streak, longest_streak: user.longest_streak, last_streak_date: user.last_streak_date });
	// New milestones carry their threshold explicitly. Do not infer a legacy
	// threshold from a human-readable message or revoke still-supported history.
	for (const notice of await store.rows("notifications", Prisma.sql`WHERE user_id=${user.id} AND type='streak_milestone' AND reference_type='streak'`))
		if (Number.isSafeInteger(notice.reference_id) && Number(notice.reference_id) > Number(user.longest_streak)) await supersede(store, Number(notice.id));
}
async function supersede(store: Store, id: number) {
	const notification = (await store.rows("notifications", Prisma.sql`WHERE id=${id}`))[0];
	if (notification && !String(notification.type).endsWith("_reversed"))
		await store.update("notifications", id, { is_read: true, type: `${notification.type}_reversed`, title: "Earlier progress update reversed", message: "This earlier completion or progress award was reversed by a parent.", reference_type: "progress_reversed" });
}
async function reconcileAchievements(store: Store, user: Row, assignments: Row[], actor: number) {
	const owned = await store.rows("user_achievements", Prisma.sql`WHERE user_id=${user.id}`);
	const catalogue = await store.rows("achievements"), redemptions = await store.rows("reward_redemptions", Prisma.sql`WHERE user_id=${user.id} AND status='approved'`);
	const tracked: Array<{ unlock: Row; achievement: Row; grant: Grant }> = [];
	for (const unlock of owned) {
		const achievement = catalogue.find(a => a.id === unlock.achievement_id)!;
		const grant = await getState<Grant>(store.db, grantKey(Number(user.id), Number(achievement.id)));
		if (!grant || grant.unlockId !== unlock.id) {
			// Independent redemption badges are unaffected. Other legacy grants
			// cannot safely be assigned an old reward amount or pet after the fact.
			if (object(achievement.criteria).type !== "total_redemptions") conflict("Historical achievement attribution is missing; no progress was changed");
			continue;
		}
		if (grant.transactionId !== null) {
			const transaction = (await store.rows("point_transactions", Prisma.sql`WHERE id=${grant.transactionId}`))[0];
			if (!transaction || transaction.user_id !== user.id || transaction.reference_id !== achievement.id || transaction.type !== "achievement" || transaction.amount !== grant.amount) conflict("Achievement award attribution is inconsistent; no progress was changed");
		}
		tracked.push({ unlock, achievement, grant });
	}
	// Start without any tracked badge rewards; add only independently justified
	// rewards. This prevents self-supporting XP badges and circular reward chains.
	const supported = new Set<number>(), simulated = structuredClone(user);
	for (const { grant } of tracked) { simulated.total_points_earned = Number(simulated.total_points_earned) - grant.amount; removePetAward(simulated, grant); }
	for (let pass = 0; pass <= tracked.length; pass++) {
		let changed = false;
		for (const { unlock, achievement, grant } of tracked) {
			if (supported.has(Number(unlock.id))) continue;
			const view: Row = { ...simulated, current_streak: user.longest_streak };
			if (object(achievement.criteria).type === "pet_level_reached") {
				const config = object(view.avatar_config), xp = Math.max(Number(config.pet_xp ?? 0), ...Object.values(object(config.pet_xp_map)).map(Number));
				if (petLevel(xp).level < Number(object(achievement.criteria).level)) continue;
			} else if (!achievementSatisfied(achievement, view, assignments, redemptions, localDate(String(unlock.unlocked_at)))) continue;
			supported.add(Number(unlock.id)); changed = true;
			simulated.total_points_earned = Number(simulated.total_points_earned) + grant.amount;
			if (grant.pet) {
				const config = structuredClone(object(simulated.avatar_config)), map = { ...object(config.pet_xp_map) };
				map[grant.pet] = Number(map[grant.pet] ?? 0) + grant.amount; config.pet_xp_map = map;
				if (config.pet === grant.pet) config.pet_xp = map[grant.pet];
				simulated.avatar_config = config;
			}
		}
		if (!changed) break;
	}
	for (const { unlock, grant } of tracked) if (!supported.has(Number(unlock.id))) {
		await deduct(store, user, grant, "achievement_reversal", Number(grant.transactionId), actor);
		await store.remove("user_achievements", Number(unlock.id));
		await supersede(store, grant.notificationId);
	}
}
/** Caller owns SQLite's writer reservation. Conflicts and all persistence
 * failures roll back assignment, ledger, progression, notices and push jobs. */
export async function reverseAssignment(store: Store, assignment: Row, chore: Row, user: Row, actor: number) {
	const key = approvalKey(Number(assignment.id)), receipt = await getState<Approval>(store.db, key);
	if (assignment.status === "pending" && receipt?.state === "reversed") return;
	const before = await store.rows("chore_assignments", Prisma.sql`WHERE user_id=${user.id}`);
	if (assignment.status === "verified") {
		if (!receipt || receipt.state !== "active" || receipt.userId !== user.id) conflict("Historical approval attribution is missing; no progress was changed");
		const transactions = await store.rows("point_transactions", Prisma.sql`WHERE id IN (${Prisma.join(receipt.transactionIds.length ? receipt.transactionIds : [-1])})`);
		if (transactions.length !== receipt.transactionIds.length || !transactions.some(t => t.type === "chore_complete") || transactions.some(t => t.user_id !== user.id || t.reference_id !== assignment.id || !["chore_complete", "event_multiplier"].includes(String(t.type)) || Number(t.amount) <= 0) || transactions.reduce((sum, t) => sum + Number(t.amount), 0) !== receipt.amount)
			conflict("Approval award attribution is inconsistent; no progress was changed");
		await deduct(store, user, receipt, "chore_reversal", Number(assignment.id), actor, transactions);
	}
	await store.update("chore_assignments", Number(assignment.id), { status: "pending", completed_at: null, verified_at: null, verified_by: null, photo_proof_path: null });
	const after = before.map(a => a.id === assignment.id ? { ...a, status: "pending", completed_at: null, verified_at: null } : a);
	if (assignment.status === "verified") await reconcileStreak(store, user, before, after);
	await reconcileAchievements(store, user, after, actor);
	for (const id of receipt?.notificationIds ?? []) await supersede(store, id);
	for (const notice of await store.rows("notifications", Prisma.sql`WHERE reference_type='chore_assignment' AND reference_id=${assignment.id} AND type IN ('chore_completed','chore_verified')`)) await supersede(store, Number(notice.id));
	await notify(store, Number(user.id), "chore_reversed", "Quest completion reversed", `A parent reversed '${chore.title}'. The quest is pending again and its attributable progress was reconciled.`, "chore_assignment", Number(assignment.id));
	await putState(store.db, key, { ...(receipt ?? { userId: Number(user.id), transactionIds: [], notificationIds: [], pet: null, amount: 0, dropRolled: false }), state: "reversed" } satisfies Approval);
}
