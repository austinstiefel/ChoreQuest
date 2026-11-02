import type { Row, Store } from "./store.js";
import { object } from "./store.js";
import { getState, putState } from "../runtime/state.js";

// Attribution lives in the existing protected app_settings namespace, in the
// same transaction as the award. No schema rebuild or historical inference.
export interface PetAward { pet: string | null; amount: number }
export interface Grant extends PetAward { unlockId: number; transactionId: number | null; notificationId: number }
export interface Approval extends PetAward {
	userId: number; transactionIds: number[]; notificationIds: number[];
	state: "active" | "reversed"; dropRolled: boolean;
}
export interface Freeze { from: string; to: string }
export const approvalKey = (id: number) => `__runtime_approval.${id}`;
export const grantKey = (uid: number, aid: number) => `__runtime_achievement.${uid}.${aid}`;
export const freezeKey = (uid: number) => `__runtime_streak_freezes.${uid}`;
export const awardedPet = (user: Row, amount: number): PetAward => {
	const pet = object(user.avatar_config).pet;
	return { pet: pet && pet !== "none" ? String(pet) : null, amount };
};
export async function recordApproval(store: Store, assignment: Row, user: Row, marker: number, pet: PetAward) {
	const inserted = store.inserted.slice(marker);
	const transactions = inserted.filter(r => r.table === "point_transactions" && r.row.user_id === user.id && r.row.reference_id === assignment.id && ["chore_complete", "event_multiplier"].includes(String(r.row.type)));
	const receipt: Approval = {
		userId: Number(user.id), transactionIds: transactions.map(t => Number(t.row.id)),
		notificationIds: inserted.filter(r => r.table === "notifications" && r.row.user_id === user.id && ["chore_verified", "pet_levelup"].includes(String(r.row.type))).map(n => Number(n.row.id)),
		state: "active", dropRolled: true, pet: pet.pet, amount: transactions.reduce((sum, t) => sum + Number(t.row.amount), 0),
	};
	await putState(store.db, approvalKey(Number(assignment.id)), receipt);
}
export async function recordFreeze(store: Store, uid: number, from: string, to: string) {
	const freezes = await getState<Freeze[]>(store.db, freezeKey(uid)) ?? [];
	if (!freezes.some(f => f.from === from && f.to === to)) await putState(store.db, freezeKey(uid), [...freezes, { from, to }]);
}
