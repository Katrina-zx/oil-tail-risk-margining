"""Step 2: rolling out-of-sample 1-day VaR and ES forecasts for six models.

Models
  HS       historical simulation, 500-day window
  EWMA     RiskMetrics (lambda = 0.94), normal quantiles
  GARCH-t  GARCH(1,1), constant mean, standardised Student-t innovations
  GJR-st   GJR-GARCH(1,1), constant mean, Hansen skewed-t innovations
  FHS      filtered historical simulation: GJR-GARCH-t volatility x empirical quantiles of filtered residuals
  EVT      McNeil-Frey (2000): GARCH(1,1) QML (normal) + GPD fitted to the 10% tails of standardised residuals

Design: estimation window W = 2000 trading days (~8 years), parameters re-estimated every 20 days,
conditional volatility updated daily with the fixed parameters (information up to t-1 only).
Output columns (returns in %, lower-tail quantiles are negative numbers, upper-tail positive):
  VaR01, VaR025, ES025 (lower tail, alpha = 1%, 2.5%), VaRu01 (upper tail, 99% quantile), sigma
Usage: python 02_forecasts.py [Brent|WTI]
"""
import sys
import time
import warnings
import numpy as np
import pandas as pd
from scipy import stats
from arch import arch_model
from common import *

warnings.filterwarnings("ignore")
SERIES = sys.argv[1] if len(sys.argv) > 1 else "Brent"
W, STEP, HS_W = 2000, 20, 500
OOS_START = "1997-01-01"
A1, A2 = 0.01, 0.025
GRID = 400                       # grid points for ES integration of parametric quantile functions

r = pd.read_csv(os.path.join(PROC, "returns_pct.csv"), index_col=0, parse_dates=True)[SERIES].dropna()
y = r.to_numpy()
dates = r.index
start = int(np.searchsorted(dates, pd.Timestamp(OOS_START)))
assert start >= W
T = len(y)


def tail_stats_from_ppf(ppf):
    """VaR/ES of a standardised distribution given its quantile function."""
    u1 = (np.arange(GRID) + 0.5) / GRID * A2          # midpoints in (0, 2.5%)
    return {"q01": ppf(A1), "q025": ppf(A2), "es025": ppf(u1).mean(), "qu01": ppf(1 - A1)}


def tail_stats_empirical(z):
    z = np.sort(z)
    q01, q025, qu01 = np.quantile(z, [A1, A2, 1 - A1])
    return {"q01": q01, "q025": q025, "es025": z[z <= q025].mean(), "qu01": qu01}


def gpd_tail(z, alpha, upper=False, frac=0.10):
    """McNeil-Frey GPD tail estimator for standardised residuals. Returns (VaR_z, ES_z) as signed quantiles."""
    x = z if upper else -z                              # work with the right tail of x
    u = np.quantile(x, 1 - frac)
    exc = x[x > u] - u
    xi, _, beta = stats.genpareto.fit(exc, floc=0)
    n, k = len(x), len(exc)
    var = u + beta / xi * ((alpha / (k / n)) ** (-xi) - 1) if abs(xi) > 1e-8 else u - beta * np.log(alpha * n / k)
    es = var / (1 - xi) + (beta - xi * u) / (1 - xi)
    sgn = 1 if upper else -1
    return sgn * var, sgn * es, xi


cols = ["VaR01", "VaR025", "ES025", "VaRu01", "sigma"]
res = {m: np.full((T, len(cols)), np.nan) for m in ["HS", "EWMA", "GARCH-t", "GJR-st", "FHS", "EVT"]}
params_log = []

# ---------- HS & EWMA (no estimation) ----------
for t in range(start, T):
    win = y[t - HS_W:t]
    s = tail_stats_empirical(win)
    res["HS"][t] = [s["q01"], s["q025"], s["es025"], s["qu01"], win.std()]
lam = 0.94
s2 = np.empty(T)
s2[0] = y[:250].var()
for t in range(1, T):
    s2[t] = lam * s2[t - 1] + (1 - lam) * y[t - 1] ** 2
nq = tail_stats_from_ppf(stats.norm.ppf)
sig = np.sqrt(s2)
for t in range(start, T):
    res["EWMA"][t] = [sig[t] * nq["q01"], sig[t] * nq["q025"], sig[t] * nq["es025"], sig[t] * nq["qu01"], sig[t]]

# ---------- GARCH-family, re-estimated every STEP days ----------
t0 = time.time()
for b0 in range(start, T, STEP):
    b1 = min(b0 + STEP, T)
    est = y[b0 - W:b0]                      # estimation sample: information up to b0-1
    full = y[b0 - W:b1]                     # filter through the block with fixed params
    idx = slice(W, W + (b1 - b0))           # positions of the forecast days inside `full`

    # GARCH(1,1)-t
    am = arch_model(est, mean="Constant", vol="GARCH", p=1, q=1, dist="t")
    f = am.fit(disp="off", show_warning=False)
    fx = arch_model(full, mean="Constant", vol="GARCH", p=1, q=1, dist="t").fix(f.params)
    sg = fx.conditional_volatility[idx]
    mu, nu = f.params["mu"], f.params["nu"]
    ts = tail_stats_from_ppf(lambda q: am.distribution.ppf(q, [nu]))
    res["GARCH-t"][b0:b1] = np.c_[mu + sg * ts["q01"], mu + sg * ts["q025"], mu + sg * ts["es025"], mu + sg * ts["qu01"], sg]
    params_log.append({"date": dates[b0], "model": "GARCH-t", **f.params.to_dict()})

    # GJR-GARCH(1,1)-skew-t
    am = arch_model(est, mean="Constant", vol="GARCH", p=1, o=1, q=1, dist="skewt")
    f = am.fit(disp="off", show_warning=False)
    fx = arch_model(full, mean="Constant", vol="GARCH", p=1, o=1, q=1, dist="skewt").fix(f.params)
    sg = fx.conditional_volatility[idx]
    mu, eta, lamb = f.params["mu"], f.params["eta"], f.params["lambda"]
    ts = tail_stats_from_ppf(lambda q: am.distribution.ppf(q, [eta, lamb]))
    res["GJR-st"][b0:b1] = np.c_[mu + sg * ts["q01"], mu + sg * ts["q025"], mu + sg * ts["es025"], mu + sg * ts["qu01"], sg]
    params_log.append({"date": dates[b0], "model": "GJR-st", **f.params.to_dict()})

    # FHS on GJR-GARCH-t filtered residuals
    am = arch_model(est, mean="Constant", vol="GARCH", p=1, o=1, q=1, dist="t")
    f = am.fit(disp="off", show_warning=False)
    z = f.std_resid
    fx = arch_model(full, mean="Constant", vol="GARCH", p=1, o=1, q=1, dist="t").fix(f.params)
    sg = fx.conditional_volatility[idx]
    mu = f.params["mu"]
    ts = tail_stats_empirical(z)
    res["FHS"][b0:b1] = np.c_[mu + sg * ts["q01"], mu + sg * ts["q025"], mu + sg * ts["es025"], mu + sg * ts["qu01"], sg]

    # EVT (McNeil-Frey): GARCH(1,1) QML + GPD tails
    am = arch_model(est, mean="Constant", vol="GARCH", p=1, q=1, dist="normal")
    f = am.fit(disp="off", show_warning=False)
    z = f.std_resid
    fx = arch_model(full, mean="Constant", vol="GARCH", p=1, q=1, dist="normal").fix(f.params)
    sg = fx.conditional_volatility[idx]
    mu = f.params["mu"]
    v01, _, xi = gpd_tail(z, A1)
    v025, e025, _ = gpd_tail(z, A2)
    vu01, _, xiu = gpd_tail(z, A1, upper=True)
    res["EVT"][b0:b1] = np.c_[mu + sg * v01, mu + sg * v025, mu + sg * e025, mu + sg * vu01, sg]
    params_log.append({"date": dates[b0], "model": "EVT", **f.params.to_dict(), "xi_lower": xi, "xi_upper": xiu})
    if (b0 - start) % (STEP * 50) == 0:
        print(dates[b0].date(), f"{time.time()-t0:.0f}s", flush=True)

frames = []
for m, a in res.items():
    d = pd.DataFrame(a[start:], index=dates[start:], columns=cols)
    d["model"] = m
    frames.append(d)
fc = pd.concat(frames)
fc["ret"] = np.tile(y[start:], len(res))
fc.to_csv(os.path.join(PROC, f"forecasts_{SERIES}.csv"))
pd.DataFrame(params_log).to_csv(os.path.join(PROC, f"params_{SERIES}.csv"), index=False)
print("done", SERIES, fc.shape, f"{time.time()-t0:.0f}s")
