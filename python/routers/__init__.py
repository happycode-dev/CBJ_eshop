from fastapi import FastAPI

from . import background, blur, core, export, watermark


def register(app: FastAPI) -> None:
    app.include_router(core.router)
    app.include_router(blur.router)
    app.include_router(background.router)
    app.include_router(watermark.router)
    app.include_router(export.router)
