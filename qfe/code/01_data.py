"""Step 1: data download, cleaning, descriptive statistics and stylised-fact tests."""
import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.diagnostic import acorr_ljungbox, het_arch
import matplotlib.pyplot as plt
from common import *

b, w, v = load_prices()
rb, rw = log_returns_pct(b), log_returns_pct(w)
pd.DataFrame({"Brent": b, "WTI": w}).to_csv(os.path.join(PROC, "prices.csv"))
pd.DataFrame({"Brent": rb, "WTI": rw}).to_csv(os.path.join(PROC, "returns_pct.csv"))
v.to_csv(os.path.join(PROC, "vix.csv"))


def describe(r, name):
    lb = acorr_ljungbox(r, lags=[10], return_df=True)
    lb2 = acorr_ljungbox(r ** 2, lags=[10], return_df=True)
    arch_lm = het_arch(r - r.mean(), nlags=10)
    jb = stats.jarque_bera(r)
    return {"Series": name, "Start": r.index[0].date(), "End": r.index[-1].date(), "N": len(r),
            "Mean (%)": r.mean(), "Std (%)": r.std(), "Ann. vol (%)": r.std() * np.sqrt(252),
            "Skewness": stats.skew(r), "Excess kurtosis": stats.kurtosis(r), "Min (%)": r.min(), "Max (%)": r.max(),
            "JB stat": jb.statistic, "LB(10) r": lb.lb_stat.iloc[0], "LB(10) p": lb.lb_pvalue.iloc[0],
            "LB(10) r^2": lb2.lb_stat.iloc[0], "ARCH-LM(10)": arch_lm[0], "ARCH-LM p": arch_lm[1]}


rows = [describe(rb, "Brent (full)"), describe(rw, "WTI (full)"),
        describe(rb["2026-01-01":], "Brent (2026 YTD)")]
desc = pd.DataFrame(rows)
desc.to_csv(os.path.join(TAB, "T1_descriptive_stats.csv"), index=False)
print(desc.T)

# largest daily moves
top = rb.abs().sort_values(ascending=False).head(15)
pd.DataFrame({"return_pct": rb[top.index], "price": b[top.index]}).to_csv(os.path.join(TAB, "T1b_largest_moves_brent.csv"))
print(pd.DataFrame({"return_pct": rb[top.index], "price": b[top.index]}))

# 2026 episode statistics
ep = b["2025-12-31":]
print("2026 path: start", ep.iloc[0], "max", ep.max(), ep.idxmax().date(), "min", ep["2026":].min(), ep["2026":].idxmin().date(),
      "last", ep.iloc[-1])

# ---------- figures ----------
fig, axs = plt.subplots(2, 1, figsize=(7.2, 5.0), sharex=True, gridspec_kw={"height_ratios": [1.2, 1]})
axs[0].plot(b.index, b, color=C[0], lw=0.8)
axs[0].set_ylabel("Brent spot (USD/bbl)")
axs[1].plot(rb.index, rb, color=C[0], lw=0.4)
axs[1].set_ylabel("Daily log return (%)")
axs[1].set_ylim(-70, 45)
for a in axs:
    a.axvspan(pd.Timestamp("2026-03-01"), pd.Timestamp(END_DATE), color=C[1], alpha=0.12, lw=0)
axs[0].annotate("2026 Hormuz\nshocks", (pd.Timestamp("2026-03-01"), 128), xytext=(-70, -5), textcoords="offset points",
                fontsize=8, color=INK, ha="right", arrowprops=dict(arrowstyle="-", color="#8a8984", lw=0.6))
fig.savefig(os.path.join(FIG, "fig1_brent_price_returns.png"))
plt.close(fig)

rv = rb.rolling(21).std() * np.sqrt(252)
fig, ax = plt.subplots(figsize=(7.2, 3.2))
d0 = "2019-01-01"
ax.plot(rv[d0:].index, rv[d0:], color=C[0], lw=1.2, label="Brent 21-day realised vol (ann., %)")
ax.plot(v[d0:].index, v[d0:], color=C[1], lw=1.0, label="VIX (%)")
ax.set_ylabel("Volatility (%)")
ax.set_ylim(0, 160)
ax.annotate(f"COVID peak {rv[d0:].max():.0f}%", (rv[d0:].idxmax(), 158), xytext=(12, -12), textcoords="offset points", fontsize=7.5, color=INK)
ax.legend(loc="upper right")
fig.savefig(os.path.join(FIG, "fig2_brent_vol_vs_vix.png"))
plt.close(fig)

# correlation of oil realised vol with VIX by year
j = pd.concat([rv, v], axis=1, keys=["rv", "vix"]).dropna()
corr = j.groupby(j.index.year).apply(lambda d: d.rv.corr(d.vix)).rename("corr_rv_vix")
lvl = j.groupby(j.index.year).mean()
out = pd.concat([lvl, corr], axis=1).round(3)
out.to_csv(os.path.join(TAB, "T1c_oilvol_vix_by_year.csv"))
print(out.tail(8))

# QQ plot vs normal
fig, ax = plt.subplots(figsize=(5.0, 4.2))
z = (rb - rb.mean()) / rb.std()
qs = np.linspace(0.0005, 0.9995, 400)
ax.scatter(stats.norm.ppf(qs), np.quantile(z, qs), s=6, color=C[0])
ax.plot([-4, 4], [-4, 4], color="#8a8984", lw=0.8)
ax.set_xlabel("Normal quantile"); ax.set_ylabel("Empirical quantile (std. returns)")
fig.savefig(os.path.join(FIG, "fig3_qq_normal.png"))
plt.close(fig)
