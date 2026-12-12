"""Frozen daily-maintenance reference; explicit caller-supplied test DB only."""

import logging

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from sqlalchemy.ext.asyncio import AsyncSession

from .models import Chore, ChoreAssignment, ChoreAssignmentRule, ChoreExclusion, ChoreRotation, AssignmentStatus, Recurrence, RotationCadence, User, UserRole, VacationPeriod

logger = logging.getLogger(__name__)

def should_create_on_day(
    recurrence: Recurrence,
    target_day: date,
    created_at_weekday: int,
    custom_days: list[int] | None = None,
    *,
    created_at_date: date | None = None,
) -> bool:
    """Determine whether a chore with the given recurrence schedule
    should have an assignment created on ``target_day``.

    Args:
        recurrence: The recurrence type (once, daily, weekly, fortnightly, custom).
        target_day: The date to evaluate.
        created_at_weekday: Weekday (0=Mon) of the chore's creation date,
            used for weekly and fortnightly recurrence.
        custom_days: List of weekday ints for custom recurrence.
        created_at_date: The actual creation date, required for fortnightly
            to determine even/odd week parity.
    """
    if recurrence == Recurrence.once:
        return True
    if recurrence == Recurrence.daily:
        return True
    if recurrence == Recurrence.weekly:
        return target_day.weekday() == created_at_weekday
    if recurrence == Recurrence.fortnightly:
        if target_day.weekday() != created_at_weekday:
            return False
        if created_at_date is None:
            return True
        weeks_diff = (target_day - created_at_date).days // 7
        return weeks_diff % 2 == 0
    if recurrence == Recurrence.custom:
        return bool(custom_days and target_day.weekday() in custom_days)
    return False


def should_advance_rotation(rotation: ChoreRotation, now: datetime) -> bool:
    """Determine whether a rotation should advance to the next kid.

    Returns True when enough calendar days have passed since the last
    rotation based on the configured cadence.  We compare calendar
    dates (not raw timedeltas) so that e.g. Monday 23:00 → Tuesday
    00:01 correctly counts as 1 day for daily cadence.
    """
    if rotation.last_rotated is None:
        return True

    cadence = _cadence_value(rotation.cadence)

    now_date = now.date() if hasattr(now, "date") else now
    last_date = rotation.last_rotated.date() if hasattr(rotation.last_rotated, "date") else rotation.last_rotated
    days_since = (now_date - last_date).days

    thresholds = {
        "daily": 1,
        "weekly": 7,
        "fortnightly": 14,
        "monthly": 30,
    }
    return days_since >= thresholds.get(cadence, 7)

def advance_rotation(rotation: ChoreRotation, now: datetime) -> None:
    """Advance the rotation to the next kid and record the timestamp."""
    rotation.current_index = (rotation.current_index + 1) % len(rotation.kid_ids)
    rotation.last_rotated = now

def get_rotation_kid_for_day(
    rotation: ChoreRotation,
    target_day: date,
    reference_day: date,
    active_weekdays: list[int] | None = None,
) -> int:
    """Return the kid ID that should be assigned on ``target_day``
    given the rotation's current state.

    For daily cadence, the kid rotates each *occurrence* relative to
    ``reference_day``.  When *active_weekdays* is supplied (e.g. from a
    custom-days schedule), only those weekdays count as occurrences;
    otherwise every calendar day counts.

    For all other cadences, the same kid is used for the entire period.
    """
    cadence = _cadence_value(rotation.cadence)

    if cadence == "daily":
        if active_weekdays is not None:
            offset = _count_occurrences(reference_day, target_day, active_weekdays)
        else:
            offset = (target_day - reference_day).days
        idx = (rotation.current_index + offset) % len(rotation.kid_ids)
    else:
        idx = rotation.current_index

    return int(rotation.kid_ids[idx])

def _count_occurrences(start: date, end: date, weekdays: list[int]) -> int:
    """Count how many *weekday* occurrences fall in the range (start, end].

    Returns a negative number when *end* < *start*.
    """
    if start == end or not weekdays:
        return 0

    forward = end >= start
    a, b = (start, end) if forward else (end, start)

    total_days = (b - a).days
    full_weeks, remaining = divmod(total_days, 7)

    wd_set = set(weekdays)
    count = full_weeks * len(wd_set)
    for i in range(1, remaining + 1):
        if (a + timedelta(days=i)).weekday() in wd_set:
            count += 1

    return count if forward else -count

def _cadence_value(cadence: RotationCadence | str) -> str:
    """Safely extract the string value from a cadence enum or string."""
    return cadence.value if hasattr(cadence, "value") else str(cadence)


async def is_vacation_day(db: AsyncSession, check_date: date) -> bool:
    """Check if a given date falls within any active vacation period."""
    result = await db.execute(
        select(VacationPeriod).where(
            VacationPeriod.is_active == True,
            VacationPeriod.start_date <= check_date,
            VacationPeriod.end_date >= check_date,
        )
    )
    return result.scalar_one_or_none() is not None


async def generate_daily_assignments(db: AsyncSession, today: date) -> None:
    """Generate assignments for today with rotation advancement.

    Called by the daily reset background task. Unlike the week-based
    generator, this function advances rotations when their cadence
    period has elapsed.  Rotation is only advanced on days when the
    chore actually has an occurrence so that non-active days (e.g.
    weekends for a Mon-Fri custom schedule) don't waste rotation slots.
    """
    # Check vacation mode — skip generation if today is a vacation day
    if await is_vacation_day(db, today):
        logger.info("Skipping assignment generation — vacation day %s", today)
        return

    now = datetime.now(timezone.utc)
    chores = await _load_active_chores(db)

    for chore in chores:
        rules = await _load_active_rules(db, chore.id)

        if rules:
            rotation = await _load_rotation(db, chore.id)

            # Pre-compute which rules fire today so we know whether
            # the chore has an occurrence before advancing rotation.
            created_wd = chore.created_at.weekday()
            created_dt = (
                chore.created_at.date()
                if hasattr(chore.created_at, "date")
                else chore.created_at
            )
            active_rules = [
                r for r in rules
                if r.recurrence != Recurrence.once
                and should_create_on_day(
                    r.recurrence, today, created_wd, r.custom_days,
                    created_at_date=created_dt,
                )
            ]

            # Only advance rotation on days the chore actually runs
            if rotation and active_rules and should_advance_rotation(rotation, now):
                advance_rotation(rotation, now)

            for rule in active_rules:
                # Rotation filtering: only generate for the current rotation kid
                if rotation and int(rule.user_id) != int(
                    rotation.kid_ids[rotation.current_index]
                ):
                    continue

                await _create_if_missing(db, chore.id, rule.user_id, today)
        else:
            # Legacy: chore-level recurrence
            if chore.recurrence == Recurrence.once:
                continue

            if not should_create_on_day(
                chore.recurrence, today, chore.created_at.weekday(), chore.custom_days,
                created_at_date=chore.created_at.date() if hasattr(chore.created_at, 'date') else chore.created_at,
            ):
                continue

            rotation = await _load_rotation(db, chore.id)
            if rotation:
                if should_advance_rotation(rotation, now):
                    advance_rotation(rotation, now)
                user_ids = [rotation.kid_ids[rotation.current_index]]
            else:
                user_ids = await _get_legacy_user_ids(db, chore.id)

            for uid in user_ids:
                await _create_if_missing(db, chore.id, uid, today)

async def _load_active_chores(db: AsyncSession) -> list[Chore]:
    result = await db.execute(select(Chore).where(Chore.is_active == True))
    return list(result.scalars().all())

async def _load_active_rules(
    db: AsyncSession, chore_id: int
) -> list[ChoreAssignmentRule]:
    result = await db.execute(
        select(ChoreAssignmentRule).where(
            ChoreAssignmentRule.chore_id == chore_id,
            ChoreAssignmentRule.is_active == True,
        )
    )
    return list(result.scalars().all())

async def _load_rotation(
    db: AsyncSession, chore_id: int
) -> ChoreRotation | None:
    result = await db.execute(
        select(ChoreRotation).where(ChoreRotation.chore_id == chore_id)
    )
    return result.scalar_one_or_none()

async def _get_legacy_user_ids(db: AsyncSession, chore_id: int) -> list[int]:
    """Fall back to distinct user IDs from past assignments."""
    result = await db.execute(
        select(ChoreAssignment.user_id)
        .where(ChoreAssignment.chore_id == chore_id)
        .distinct()
    )
    return list(result.scalars().all())

async def _create_if_missing(
    db: AsyncSession, chore_id: int, user_id: int, day: date
) -> bool:
    """Create a pending assignment if one doesn't already exist.

    Returns True if a new assignment was created.
    """
    existing = await db.execute(
        select(ChoreAssignment).where(
            ChoreAssignment.chore_id == chore_id,
            ChoreAssignment.user_id == user_id,
            ChoreAssignment.date == day,
        )
    )
    if existing.scalar_one_or_none() is None:
        db.add(
            ChoreAssignment(
                chore_id=chore_id,
                user_id=user_id,
                date=day,
                status=AssignmentStatus.pending,
            )
        )
        logger.debug("Created assignment: chore=%d user=%d day=%s", chore_id, user_id, day)
        return True
    return False


async def reset_stale_streaks(db, today: date):
    """Reset streaks for kids who didn't complete any quest yesterday.

    Accounts for vacation days — if yesterday was a vacation day, the
    streak is preserved.  Streak freezes are NOT consumed here because
    they are consumed at completion-time (see chores.py verify logic).
    """

    yesterday = today - timedelta(days=1)
    result = await db.execute(
        select(User).where(
            User.role == UserRole.kid,
            User.is_active == True,
            User.current_streak > 0,
        )
    )
    kids = result.scalars().all()

    for kid in kids:
        if kid.last_streak_date is None:
            kid.current_streak = 0
            continue

        # If they already completed something today, skip
        if kid.last_streak_date >= today:
            continue

        # If last completion was yesterday, streak is still valid
        if kid.last_streak_date >= yesterday:
            continue

        # Gap is > 1 day. Check if all gap days were vacation days.
        gap = (today - kid.last_streak_date).days
        all_vacation = True
        for offset in range(1, gap):
            gap_day = kid.last_streak_date + timedelta(days=offset)
            if not await is_vacation_day(db, gap_day):
                all_vacation = False
                break

        if not all_vacation:
            logger.info(
                "Resetting streak for user %s (was %d, last_streak_date=%s)",
                kid.username, kid.current_streak, kid.last_streak_date,
            )
            kid.current_streak = 0
