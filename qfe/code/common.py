"""Shared paths, data loading and plotting style for the crude-oil tail-risk project."""
import os
import io
import urllib.request
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RAW = os.path.join(ROOT, "data", "raw")
PROC = os.path.join(ROOT, "data", "processed")
OUT = os.path.join(ROOT, "output")
FIG = os.path.join(OUT, "figures")
TAB = os.path.join(OUT, "tables")
for d in (RAW, PROC, FIG, TAB):
    os.makedirs(d, exist_ok=True)

# Public mirrors of the official series (EIA spot prices; CBOE VIX), maintained by the
# Frictionless Data "datasets" project. Files are cached under data/raw/.
SOURCES = {
    "brent-daily.csv": "https://raw.githubusercontent.com/datasets/oil-prices/main/data/brent-daily.csv",
    "wti-daily.csv": "https://raw.githubusercontent.com/datasets/oil-prices/main/data/wti-daily.csv",
    "vix-daily.csv": "https://raw.githubusercontent.com/datasets/finance-vix/main/data/vix-daily.csv",
}
END_DATE = "2026-09-22"   # freeze the sample so results are reproducible


def fetch(name, refresh=False):
    path = os.path.join(RAW, name)
    if refresh or not os.path.exists(path):
        with urllib.request.urlopen(SOURCES[name], timeout=60) as r:
            open(path, "wb").write(r.read())
    return path


def load_prices():
    b = pd.read_csv(fetch("brent-daily.csv"), parse_dates=["Date"]).set_index("Date").Price.rename("Brent")
    w = pd.read_csv(fetch("wti-daily.csv"), parse_dates=["Date"]).set_index("Date").Price.rename("WTI")
    v = pd.read_csv(fetch("vix-daily.csv"), parse_dates=["DATE"]).set_index("DATE").CLOSE.rename("VIX")
    return b[:END_DATE], w[:END_DATE], v[:END_DATE]


def log_returns_pct(p):
    """100 x log returns; non-positive prices (WTI, 20 Apr 2020) make the adjacent returns undefined -> dropped."""
    p = p.where(p > 0)
    r = 100 * np.log(p).diff()
    return r.dropna()


# ---------- plotting ----------
plt.rcParams.update({
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
    "grid.color": "#e6e6e3", "grid.linewidth": 0.6, "axes.edgecolor": "#8a8984",
    "axes.labelcolor": "#52514e", "xtick.color": "#52514e", "ytick.color": "#52514e",
    "figure.dpi": 150, "savefig.bbox": "tight", "font.size": 9, "legend.frameon": False})
# validated categorical order (dataviz reference palette, light mode)
C = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"]
GRAY, INK = "#b5b4ae", "#0b0b0b"
