import os
from dotenv import load_dotenv

load_dotenv()

#load environment variables from my .env file
SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_KEY"]

# Secret key for the server-side client. Only used for operations customers must
# not be able to perform themselves (recording payment outcomes). Optional so the
# rest of the API still runs without it; payment endpoints return 503 instead.
SUPABASE_SECRET_KEY = os.environ.get("SUPABASE_SECRET_KEY")

# How long an unpaid reservation holds its time slot (FR-16).
RESERVATION_HOLD_MINUTES = int(os.environ.get("RESERVATION_HOLD_MINUTES", "15"))

# Optional, server-only LaundryAI configuration. No database changes required.
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
AI_TIMEOUT_SECONDS = max(1, min(60, int(os.environ.get("AI_TIMEOUT_SECONDS", "25"))))
AI_REQUESTS_PER_MINUTE = max(1, min(60, int(os.environ.get("AI_REQUESTS_PER_MINUTE", "10"))))

# Calendar interpretation is tied to the facility, not the customer browser.
FACILITY_TIMEZONE = os.environ.get("FACILITY_TIMEZONE", "America/Toronto")
# How often the machine simulator checks for due reservations.
MACHINE_SIMULATION_INTERVAL_SECONDS = int(
    os.environ.get("MACHINE_SIMULATION_INTERVAL_SECONDS", "15")
)
