"""
The FastAPI application object. Run locally with:

    uvicorn app.main:app --reload --port 8000

then visit http://localhost:8000/docs — FastAPI builds that page
automatically from the Pydantic models and route definitions, nothing
written by hand.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routers import payouts, players, recap

app = FastAPI(
    title="Commi$h API",
    description=(
        "Serves the same player-values and player-stats snapshots the Commi$h "
        "dashboard's frontend reads at build time, live over HTTP instead, "
        "plus POST endpoints that ghostwrite a weekly recap paragraph and read a "
        "commissioner's payout description into payout rules."
    ),
    version="0.1.0",
)

# The deployed frontend (lpopovic008.github.io, and commish.win once the site
# moved to its own domain) and a local `next dev` server are different origins
# than this API, so without CORS headers the
# browser blocks the response before frontend code ever sees it — this is
# the browser's own same-origin policy, not something this API chooses.
# POST is only needed for /recap/generate and /payouts/parse; every other route is read-only GET.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://lpopovic008.github.io",
        "https://commish.win",
        "https://www.commish.win",
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(players.router)
app.include_router(recap.router)
app.include_router(payouts.router)


@app.get("/health")
def health() -> dict[str, str]:
    """Cheap liveness check — this is what a Kubernetes readiness/liveness
    probe (added in a later step) will actually hit."""
    return {"status": "ok"}
