from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import seed_local_models
from routers import register
from services.session import store


@asynccontextmanager
async def lifespan(_app: FastAPI):
    seed_local_models()
    store.fresh_start()
    yield


app = FastAPI(title="Product Photo Editor", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
register(app)
