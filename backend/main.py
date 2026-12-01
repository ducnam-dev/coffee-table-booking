from contextlib import asynccontextmanager
import threading
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import auth, tables, menu, reservations, users, ai, tracking, promotions
from booking_rules import expire_overdue_reservations


@asynccontextmanager
async def lifespan(_app: FastAPI):
    expire_overdue_reservations()
    stop_event = threading.Event()

    def _watcher():
        while not stop_event.wait(60):
            try:
                expire_overdue_reservations()
            except Exception as err:
                print("Error checking expired reservations:", err)

    thread = threading.Thread(target=_watcher, daemon=True)
    thread.start()
    try:
        yield
    finally:
        stop_event.set()


app = FastAPI(
    title="Pam Coffee & Tea API (FastAPI Backend)",
    description="Hệ thống Backend RESTful API cho ứng dụng di động đặt bàn cà phê Pam Coffee & Tea",
    version="1.0.0",
    lifespan=lifespan,
)

# Enable CORS for Mobile App and Web
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_origin_regex=r"^(https?://.*|chrome-extension://.*|moz-extension://.*)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth.router)
app.include_router(tables.router)
app.include_router(menu.router)
app.include_router(reservations.router)
app.include_router(users.router)
app.include_router(ai.router)
app.include_router(tracking.router)
app.include_router(promotions.router)

@app.get("/")
def root():
    return {
        "message": "Welcome to Pam Coffee & Tea FastAPI Backend",
        "docs": "/docs",
        "status": "online"
    }

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8080, reload=True)

