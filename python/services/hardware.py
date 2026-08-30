from __future__ import annotations

import ctypes
import os
from typing import Any


def _ram_gb() -> float:
    try:
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        stat = MEMORYSTATUSEX()
        stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
            return stat.ullTotalPhys / (1024 ** 3)
    except Exception:
        pass
    return 8.0


def _has_gpu() -> bool:
    try:
        import onnxruntime as ort

        names = set(ort.get_available_providers())
        return bool(
            names
            & {
                "CUDAExecutionProvider",
                "DmlExecutionProvider",
                "TensorrtExecutionProvider",
                "ROCMExecutionProvider",
                "CoreMLExecutionProvider",
            }
        )
    except Exception:
        return False


def profile() -> dict[str, Any]:
    cores = os.cpu_count() or 2
    ram_gb = round(_ram_gb(), 1)
    gpu = _has_gpu()
    if gpu or (ram_gb >= 12 and cores >= 6):
        tier = "strong"
        hide = {
            "ocr_max_side": 0,
            "small_text_scale": 1.8,
            "use_clahe": True,
            "use_invert": True,
            "texture_from": 52,
            "texture_scale": 0.55,
            "inpaint": "ns",
        }
        cv_threads = min(6, cores)
    elif ram_gb >= 8 and cores >= 4:
        tier = "ok"
        hide = {
            "ocr_max_side": 2400,
            "small_text_scale": 1.5,
            "use_clahe": True,
            "use_invert": True,
            "texture_from": 56,
            "texture_scale": 0.45,
            "inpaint": "ns",
        }
        cv_threads = min(4, cores)
    else:
        tier = "light"
        hide = {
            "ocr_max_side": 1680,
            "small_text_scale": 1.35,
            "use_clahe": True,
            "use_invert": False,
            "texture_from": 72,
            "texture_scale": 0.32,
            "inpaint": "telea",
        }
        cv_threads = min(2, cores)

    if gpu:
        reason = "This computer has a graphics chip, so the sharper tools are OK."
    elif tier == "strong":
        reason = f"This computer has {cores} cores and {ram_gb:g} GB memory, so the sharper tools are OK."
    elif tier == "ok":
        reason = f"This computer has {cores} cores and {ram_gb:g} GB memory. Accurate tools are used, with a lighter load."
    else:
        reason = (
            f"This computer has {cores} cores and {ram_gb:g} GB memory"
            + (", no graphics chip" if not gpu else "")
            + ". Accurate hiding is kept, but lighter steps so it does not stall."
        )
    return {
        "cores": cores,
        "ram_gb": ram_gb,
        "gpu": gpu,
        "strong": tier == "strong",
        "tier": tier,
        "recommend": "isnet-general-use" if tier == "strong" else "u2netp",
        "hide": hide,
        "cv_threads": max(1, cv_threads),
        "reason": reason,
    }
