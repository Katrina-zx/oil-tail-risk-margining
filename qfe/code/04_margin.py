"""Step 4: application - initial margin for Brent futures-style exposure and EMIR anti-procyclicality (APC) tools.

Margin model: 2-day margin period of risk, 99% confidence (EMIR RTS 153/2013 Art. 24 & 26 minima for
non-OTC derivatives). Base margin B_t = sqrt(2) x 1-day 99% VaR forecast (loss, % of notional), long and short.
APC tools (EMIR RTS Art. 28(1)):
  (a) Buffer25 : 25% buffer that may be exhausted in stress:  M_t = max(B_t, min(1.25 B_t, M_{t-1}))
  (b) Stress25 : >=25% weight on stressed observations:       M_t = 0.75 B_t + 0.25 S_t,  S_t = max(B) over prior 10y
  (c) Floor10y : margin not lower than 10-year look-back:     M_t = max(B_t, HS 10-year 2-day 99% VaR)
Coverage is tested against realised 2-day returns r_t + r_{t+1}.
"""
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from common import *

SERIES = "Brent"
fc = pd.read_csv(os.path.join(PROC, f"forecasts_{SERIES}.csv"), index_col=0, parse_dates=True)
r_all = pd.read_csv(os.path.join(PROC, "returns_pct.csv"), index_col=0, parse_dates=True)[SERIES].dropna()
idx = fc[fc.model == "HS"].index
pos = np.searchsorted(r_all.index, idx)
y = r_all.to_numpy()

# HS with 1-year look-back (EMIR minimum) and 10-year look-back (APC floor), 2-day via sqrt(2)
hs1_l, hs1_s, hs10_l, hs10_s = [], [], [], []
for p in pos:
    w1 = y[p - 250:p]; w10 = y[max(0, p - 2520):p]
    hs1_l.append(-np.quantile(w1, 0.01)); hs1_s.append(np.quantile(w1, 0.99))
    hs10_l.append(-np.quantile(w10, 0.01)); hs10_s.append(np.quantile(w10, 0.99))
S2 = np.sqrt(2)
base = {"HS-1y": (np.array(hs1_l) * S2, np.array(hs1_s) * S2)}
for m in ["EWMA", "GJR-st", "FHS", "EVT"]:
    g = fc[fc.model == m]
    base[m] = (-g.VaR01.to_numpy() * S2, g.VaRu01.to_numpy() * S2)
floor_l, floor_s = np.array(hs10_l) * S2, np.array(hs10_s) * S2

# realised 2-day returns covering t and t+1 (margin set with information up to t-1)
r2 = pd.Series(y).rolling(2).sum().shift(-1).to_numpy()[pos]
valid = ~np.isnan(r2)


def apc(B, kind, floor=None):
    if kind == "Base":
        return B.copy()
    if kind == "Buffer25":
        M = np.empty_like(B); M[0] = 1.25 * B[0]
        for t in range(1, len(B)):
            M[t] = max(B[t], min(1.25 * B[t], M[t - 1]))
        return M
    if kind == "Stress25":
        S = pd.Series(B).rolling(2520, min_periods=1).max().to_numpy()
        return 0.75 * B + 0.25 * S
    if kind == "Floor10y":
        return np.maximum(B, floor)


def procyc(M, dates):
    s = pd.Series(M, index=dates)
    return {"Peak/trough": s.max() / s.min(),
            "Max 5d incr. (%)": ((s / s.shift(5)) - 1).max() * 100,
            "Max 30d incr. (%)": ((s / s.shift(30)) - 1).max() * 100}


rows, paths = [], {}
H0, H1 = "2026-03-01", "2026-09-22"
hmask = (idx >= H0) & (idx <= H1)
for m, (Bl, Bs) in base.items():
    for k in ["Base", "Buffer25", "Stress25", "Floor10y"]:
        Ml, Ms = apc(Bl, k, floor_l), apc(Bs, k, floor_s)
        paths[(m, k)] = Ml
        bl = (-r2 > Ml) & valid; bs = (r2 > Ms) & valid
        pc = procyc(Ml, idx)
        pch = procyc(Ml[hmask], idx[hmask])
        pchs = procyc(Ms[hmask], idx[hmask])
        rows.append({"Model": m, "APC": k,
                     "Breach long (%)": bl[valid].mean() * 100, "Breach short (%)": bs[valid].mean() * 100,
                     "Mean margin long (% notional)": Ml.mean(), **pc,
                     "Hormuz breaches long": int(bl[hmask].sum()), "Hormuz breaches short": int(bs[hmask].sum()),
                     "Hormuz max 30d incr. (%)": pch["Max 30d incr. (%)"],
                     "Hormuz mean margin long": Ml[hmask].mean(),
                     "Hormuz max 30d incr. short (%)": pchs["Max 30d incr. (%)"],
                     "Hormuz mean margin short": Ms[hmask].mean()})
res = pd.DataFrame(rows)
res.to_csv(os.path.join(TAB, "T5_margin_apc_Brent.csv"), index=False)
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 20)
print(res.round(2).to_string())

# ---------- figures ----------
d0 = "2025-10-01"
m0 = idx >= d0
fig, ax = plt.subplots(figsize=(7.2, 3.6))
for k, col, ls in [("Base", C[0], "-"), ("Buffer25", C[1], "-"), ("Stress25", C[2], "-"), ("Floor10y", C[6], "--")]:
    ax.plot(idx[m0], paths[("FHS", k)][m0], color=col, lw=1.4, ls=ls, label=f"FHS {k}")
ax.plot(idx[m0], paths[("HS-1y", "Base")][m0], color=GRAY, lw=1.2, label="HS-1y Base")
ax.set_ylabel("Initial margin, long (% of notional)")
ax.legend(ncol=3, fontsize=7.5, loc="upper left")
fig.savefig(os.path.join(FIG, "fig6_margin_paths_2026.png"))
plt.close(fig)

fig, ax = plt.subplots(figsize=(6.0, 3.8))
mk = {"Base": "o", "Buffer25": "s", "Stress25": "^", "Floor10y": "D"}
for i, m in enumerate(base):
    d = res[res.Model == m]
    for _, rr in d.iterrows():
        ax.scatter(rr["Hormuz mean margin long"], rr["Hormuz max 30d incr. (%)"], color=C[i], marker=mk[rr.APC], s=40,
                   edgecolor="white", linewidth=0.8, zorder=3)
for i, m in enumerate(base):
    ax.scatter([], [], color=C[i], marker="o", label=m)
for k, s in mk.items():
    ax.scatter([], [], color=GRAY, marker=s, label=k)
ax.set_xlabel("Average long margin, Mar-Sep 2026 (% of notional)")
ax.set_ylabel("Worst 30-day margin increase, Mar-Sep 2026 (%)")
ax.legend(ncol=2, fontsize=7.5, loc="upper right")
fig.savefig(os.path.join(FIG, "fig7_margin_tradeoff.png"))
plt.close(fig)
