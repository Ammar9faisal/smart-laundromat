"""Deterministic date resolution and patch merging, independent of chat truncation."""
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.schemas.ai import IntentPatch, Requirements

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def resolve_date(value: str, now: datetime, zone: str) -> date:
    today = now.astimezone(ZoneInfo(zone)).date()
    value = value.strip().lower()
    if value in ("today", "tomorrow"):
        return today + timedelta(days=int(value == "tomorrow"))
    weekday = value.removeprefix("next ").removeprefix("this ")
    if weekday in WEEKDAYS:
        delta = (WEEKDAYS.index(weekday) - today.weekday()) % 7
        return today + timedelta(days=delta or 7)
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError("Use today, tomorrow, a weekday such as next Friday, or a date in YYYY-MM-DD format.")


def local_instant(day: date, clock: str, zone: str) -> datetime:
    naive = datetime.combine(day, time.fromisoformat(clock))
    tz = ZoneInfo(zone)
    a, b = naive.replace(tzinfo=tz, fold=0), naive.replace(tzinfo=tz, fold=1)
    valid = [d for d in (a, b) if d.astimezone(timezone.utc).astimezone(tz).replace(tzinfo=None) == naive]
    if not valid:
        raise ValueError("That local time does not exist because the clocks change. Choose another time.")
    if len({d.utcoffset() for d in valid}) > 1:
        raise ValueError("That local time occurs twice because the clocks change. Specify a UTC offset.")
    return valid[0].astimezone(timezone.utc)


def merge_patch(context: dict, patch: IntentPatch, zone: str, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    merged = dict(context)
    changes = patch.model_dump(exclude_unset=True)
    # Optional null fields mean no change. Budget removal is explicit.
    changes = {k: v for k, v in changes.items() if v is not None}
    # A different machine type invalidates an old machine selection.
    # Preserve other requirements unless explicitly changed.
    new_machine_type = changes.get("machine_type")
    if (
        new_machine_type is not None
        and new_machine_type != merged.get("machine_type")
    ):
        if "machine_id" not in changes:
            merged.pop("machine_id", None)
    if "load_requirements" not in changes and merged.get("load_requirements"):
        for field in ("capacity_kg", "duration_minutes", "dryer_minutes", "special_care"):
            if field in changes:
                merged["load_requirements"] = [{**load, field: changes[field]} for load in merged["load_requirements"]]
    date_changed = "date" in changes
    day_expression = changes.pop("date", None)
    day = resolve_date(day_expression, now, zone) if day_expression else None
    if day is None and merged.get("date"):
        day = date.fromisoformat(merged["date"])
    if day is None and merged.get("start_time"):
        day = datetime.fromisoformat(str(merged["start_time"])).astimezone(ZoneInfo(zone)).date()
    if day:
        for local_key, timestamp_key in [("local_start", "start_time"), ("local_end", "end_time")]:
            clock = changes.pop(local_key, None)
            if clock is None and date_changed and merged.get(timestamp_key):
                clock = datetime.fromisoformat(str(merged[timestamp_key])).astimezone(ZoneInfo(zone)).strftime("%H:%M")
            if clock:
                merged[timestamp_key] = local_instant(day, clock, zone).isoformat()
    else:
        # Retain partial local-time inputs until a later turn provides the date.
        for key in ("local_start", "local_end"):
            if key in changes:
                merged[key] = changes.pop(key)
    if day:
        merged["date"] = day.isoformat()
        for local_key, timestamp_key in [("local_start", "start_time"), ("local_end", "end_time")]:
            if local_key in merged:
                merged[timestamp_key] = local_instant(day, merged.pop(local_key), zone).isoformat()
    if changes.pop("clear_budget", False):
        merged.pop("budget", None)
    for k, v in changes.items():
        merged[k] = v.isoformat() if isinstance(v, datetime) else v
    return merged


def requirements_from(context: dict) -> tuple[Requirements | None, str]:
    context = dict(context)
    if context.get("load_requirements"):
        first = context["load_requirements"][0]
        context.setdefault("machine_type", first.get("machine_type", "WASHER"))
        context.setdefault("duration_minutes", first["duration_minutes"])
    required = [("machine_type", "Do you need a washer or a dryer?"),
                ("start_time", "What date and earliest start time work for you?"),
                ("end_time", "By what time do you need to finish?"),
                ("duration_minutes", "How many minutes should the cycle last? Machine cycle durations are not recorded.")]
    for field, question in required:
        if not context.get(field):
            return None, question
    if context.get("include_dryer") and not context.get("dryer_minutes") and not context.get("load_requirements"):
        return None, "How many minutes do you need for drying? Dryer cycle durations are not recorded."
    values = {k: v for k, v in context.items() if k in Requirements.model_fields}
    # No minimum capacity means all machines are eligible, not an inferred load weight.
    values.setdefault("capacity_kg", 1)
    return Requirements.model_validate(values), ""


def explicit_calendar_hints(message: str) -> IntentPatch:
    """Recover unambiguous calendar literals the model sometimes omits.

    Only explicit date words/ISO dates and labelled clock times are accepted.
    No afternoon/opening-hours/default duration guesses. Multi-date requests
    remain with the typed model tools instead of applying one date to all calls.
    """
    import re
    dates = re.findall(r'\b(?:\d{4}-\d{2}-\d{2}|today|tomorrow|(?:(?:next|this)\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b', message, re.I)
    values = {}
    if len(dates) == 1:
        values['date'] = dates[0]
    clock = r'(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?)'
    def normalized(value):
        v = re.sub(r'[.\s]', '', value.lower())
        suffix = v[-2:] if v.endswith(('am','pm')) else None
        if suffix: v = v[:-2]
        parts = v.split(':'); hour = int(parts[0]); minute = int(parts[1]) if len(parts)>1 else 0
        if suffix:
            if not 1 <= hour <= 12: return None
            hour = hour % 12 + (12 if suffix=='pm' else 0)
        elif ':' not in value: return None  # "after 2" is ambiguous, ask AM/PM
        return f'{hour:02d}:{minute:02d}' if hour < 24 and minute < 60 else None
    span = re.search(r'(?:between|from)\s+'+clock+r'\s*(?:and|to|–|-)\s*'+clock, message, re.I)
    if span:
        start, end = normalized(span[1]), normalized(span[2])
        if start: values['local_start'] = start
        if end: values['local_end'] = end
    else:
        span = re.search(clock+r'\s*(?:to|–|-)\s*'+clock, message, re.I)
        if span:
            start, end = normalized(span[1]), normalized(span[2])
            if start: values['local_start'] = start
            if end: values['local_end'] = end
    for prefix, field in [(r'(?:after|starting(?:\s+at)?|start(?:\s+at)?)','local_start'),(r'(?:before|by|finish(?:\s+by)?)','local_end')]:
        match = re.search(r'\b'+prefix+r'\s+'+clock, message, re.I)
        if match:
            value = normalized(match[1])
            if value: values[field] = value
    return IntentPatch.model_validate(values)
