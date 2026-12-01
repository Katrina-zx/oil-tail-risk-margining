"""Step 3: statistical backtesting and forecast comparison of VaR / ES forecasts."""
import numpy as np
import pandas as pd
from scipy import stats
from arch.bootstrap import MCS
import matplotlib.pyplot as plt
from common import *

A1, A2 = 0.01, 0.025
MODELS = ["HS", "EWMA", "GARCH-t", "GJR-st", "FHS", "EVT"]
WINDOWS = {"GFC 2008-09": ("2008-07-01", "2009-06-30"), "Oil glut 2014-16": ("2014-07-01", "2016-02-29"),
           "COVID 2020": ("2020-02-01", "2020-06-30"), "Russia-Ukraine 2022": ("2022-02-15", "2022-12-31"),
           "Hormuz 2026": ("2026-03-01", "2026-09-22")}
rng = np.random.default_rng(20260925)


# ---------------- tests ----------------
def kupiec(hit, a):
    n, x = len(hit), hit.sum()
    ph = x / n
    if x == 0:
        lr = -2 * n * np.log(1 - a)
    else:
        lr = -2 * ((n - x) * np.log(1 - a) + x * np.log(a) - (n - x) * np.log(1 - ph) - x * np.log(ph))
    return lr, 1 - stats.chi2.cdf(lr, 1)


def christoffersen(hit, a):
    h = hit.astype(int)
    h0, h1 = h[:-1], h[1:]
    n00 = ((h0 == 0) & (h1 == 0)).sum(); n01 = ((h0 == 0) & (h1 == 1)).sum()
    n10 = ((h0 == 1) & (h1 == 0)).sum(); n11 = ((h0 == 1) & (h1 == 1)).sum()
    p01 = n01 / max(n00 + n01, 1); p11 = n11 / max(n10 + n11, 1); p = (n01 + n11) / (n00 + n01 + n10 + n11)
    def ll(p_, a_, b_):
        return (a_ * np.log(1 - p_) if a_ else 0) + (b_ * np.log(p_) if b_ and p_ > 0 else 0)
    lr_ind = -2 * (ll(p, n00 + n10, n01 + n11) - ll(p01, n00, n01) - ll(p11, n10, n11))
    lr_uc, _ = kupiec(hit, a)
    lr_cc = lr_uc + lr_ind
    return lr_ind, 1 - stats.chi2.cdf(lr_ind, 1), lr_cc, 1 - stats.chi2.cdf(lr_cc, 2)


def dq_test(hit, var, a, lags=4):
    """Engle & Manganelli (2004) dynamic quantile test (OLS form)."""
    hs = hit.astype(float) - a
    X = [np.ones(len(hs) - lags)] + [hs[lags - k - 1:len(hs) - k - 1] for k in range(lags)] + [var[lags:]]
    X = np.column_stack(X)
    yv = hs[lags:]
    b = np.linalg.lstsq(X, yv, rcond=None)[0]
    dq = b @ X.T @ X @ b / (a * (1 - a))
    return dq, 1 - stats.chi2.cdf(dq, X.shape[1])


def acerbi_szekely_z2(ret, var, es, a):
    """Z2 = 1 - sum(L_t I_t / (T a ES_t)) with losses L = -ret and ES as positive loss; E[Z2]=0 under H0,
    negative values signal under-estimated ES. Traffic-light thresholds (Acerbi & Szekely 2014): -0.70 (5%), -1.80 (0.01%)."""
    I = ret < var
    return 1 - np.sum((-ret) * I / (len(ret) * a * (-es)))


def mcneil_frey(ret, var, es, sigma, a, B=5000):
    """Exceedance-residual test: e = (r - ES)/sigma on violation days should have mean zero; one-sided bootstrap p."""
    I = ret < var
    e = ((ret - es) / sigma)[I]
    if len(e) < 5:
        return np.nan, np.nan
    m = e.mean()
    ec = e - m
    boot = np.array([rng.choice(ec, len(ec)).mean() for _ in range(B)])
    return m, np.mean(boot <= m)      # small p => residuals too negative => ES too small


def fz0(ret, v, e, a):
    """Fissler-Ziegel FZ0 loss of Patton, Ziegel & Chen (2019) for (VaR, ES) < 0."""
    return -((ret <= v) * (v - ret)) / (a * e) + v / e + np.log(-e) - 1


def tick(ret, v, a):
    return ((ret < v).astype(float) - a) * (v - ret)


def dm_test(d, lags=None):
    """Diebold-Mariano with Newey-West HAC variance; d = loss_i - loss_j."""
    d = np.asarray(d); T = len(d)
    lags = lags or int(np.floor(4 * (T / 100) ** (2 / 9)))
    dc = d - d.mean()
    g = [dc @ dc / T] + [dc[k:] @ dc[:-k] / T for k in range(1, lags + 1)]
    lrv = g[0] + 2 * sum((1 - k / (lags + 1)) * g[k] for k in range(1, lags + 1))
    stat = d.mean() / np.sqrt(lrv / T)
    return stat, 2 * (1 - stats.norm.cdf(abs(stat)))


def run(series):
    fc = pd.read_csv(os.path.join(PROC, f"forecasts_{series}.csv"), index_col=0, parse_dates=True)
    rows, losses_fz, losses_tick = [], {}, {}
    for m in MODELS:
        g = fc[fc.model == m]
        ret = g.ret.to_numpy()
        out = {"Series": series, "Model": m, "N": len(g)}
        for a, col, tag in [(A1, "VaR01", "1%"), (A2, "VaR025", "2.5%")]:
            hit = ret < g[col].to_numpy()
            out[f"Viol {tag} (%)"] = hit.mean() * 100
            out[f"Kupiec p {tag}"] = kupiec(hit, a)[1]
            _, pind, _, pcc = christoffersen(hit, a)
            out[f"Christ. ind p {tag}"] = pind
            out[f"Christ. cc p {tag}"] = pcc
            out[f"DQ p {tag}"] = dq_test(hit, g[col].to_numpy(), a)[1]
        hitu = ret > g.VaRu01.to_numpy()
        out["Viol upper 1% (%)"] = hitu.mean() * 100
        out["Kupiec p upper 1%"] = kupiec(hitu, A1)[1]
        out["AS Z2 (ES 2.5%)"] = acerbi_szekely_z2(ret, g.VaR025.to_numpy(), g.ES025.to_numpy(), A2)
        mf, mfp = mcneil_frey(ret, g.VaR025.to_numpy(), g.ES025.to_numpy(), g.sigma.to_numpy(), A2)
        out["MF mean exc. resid"] = mf
        out["MF p"] = mfp
        lf = fz0(ret, g.VaR025.to_numpy(), g.ES025.to_numpy(), A2)
        lt = tick(ret, g.VaR01.to_numpy(), A1)
        out["Avg FZ0 (2.5%)"] = lf.mean()
        out["Avg tick loss (1%)"] = lt.mean()
        losses_fz[m] = pd.Series(lf, index=g.index)
        losses_tick[m] = pd.Series(lt, index=g.index)
        # Basel traffic light: 99% VaR exceptions in the last 250 days
        out["Basel exc. last 250d"] = int((ret[-250:] < g.VaR01.to_numpy()[-250:]).sum())
        rows.append(out)
    bt = pd.DataFrame(rows)
    LF = pd.DataFrame(losses_fz)
    LT = pd.DataFrame(losses_tick)

    # DM tests vs the model with lowest average FZ0
    best = LF.mean().idxmin()
    bt["DM stat vs best (FZ0)"] = [dm_test(LF[m] - LF[best])[0] if m != best else np.nan for m in MODELS]
    bt["DM p vs best (FZ0)"] = [dm_test(LF[m] - LF[best])[1] if m != best else np.nan for m in MODELS]
    # Model confidence set (Hansen, Lunde & Nason 2011), 90% level, block bootstrap
    mcs = MCS(LF, size=0.10, reps=2000, block_size=20, method="R", seed=7)
    mcs.compute()
    bt["In 90% MCS (FZ0)"] = [m in mcs.included for m in MODELS]
    bt["MCS p-value (FZ0)"] = [mcs.pvalues.loc[m, "Pvalue"] for m in MODELS]
    mcs_t = MCS(LT, size=0.10, reps=2000, block_size=20, method="R", seed=7)
    mcs_t.compute()
    bt["In 90% MCS (tick 1%)"] = [m in mcs_t.included for m in MODELS]
    bt.to_csv(os.path.join(TAB, f"T3_backtest_{series}.csv"), index=False)

    # sub-period (crisis) analysis
    sp = []
    for w, (a0, a1) in WINDOWS.items():
        for m in MODELS:
            g = fc[(fc.model == m)][a0:a1]
            if len(g) == 0:
                continue
            ret = g.ret.to_numpy()
            h1 = ret < g.VaR01.to_numpy(); h2 = ret < g.VaR025.to_numpy()
            sp.append({"Series": series, "Window": w, "Model": m, "N": len(g), "Viol 1% (%)": h1.mean() * 100,
                       "Kupiec p 1%": kupiec(h1, A1)[1], "Viol 2.5% (%)": h2.mean() * 100,
                       "Kupiec p 2.5%": kupiec(h2, A2)[1],
                       "Viol upper 1% (%)": (ret > g.VaRu01.to_numpy()).mean() * 100,
                       "Kupiec p upper 1%": kupiec(ret > g.VaRu01.to_numpy(), A1)[1], "Avg FZ0": LF.loc[a0:a1, m].mean(),
                       "AS Z2": acerbi_szekely_z2(ret, g.VaR025.to_numpy(), g.ES025.to_numpy(), A2)})
    sp = pd.DataFrame(sp)
    sp.to_csv(os.path.join(TAB, f"T4_subperiods_{series}.csv"), index=False)
    LF.to_csv(os.path.join(PROC, f"fz0_losses_{series}.csv"))
    return bt, sp, fc


pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40)
for s in ["Brent", "WTI"]:
    bt, sp, fc = run(s)
    print(bt.round(3).T)
    print(sp.pivot(index="Model", columns="Window", values="Viol 1% (%)").round(2))
    print(sp.pivot(index="Model", columns="Window", values="Avg FZ0").round(3))
    print(sp.pivot(index="Model", columns="Window", values="Viol upper 1% (%)").round(2))
    if s == "Brent":
        # ---------- figure: 2026 VaR paths ----------
        d0, d1 = "2025-10-01", "2026-09-22"
        fig, ax = plt.subplots(figsize=(7.2, 3.8))
        g0 = fc[fc.model == "HS"][d0:d1]
        ax.bar(g0.index, g0.ret, width=1.0, color=GRAY, label="Brent daily return")
        for m, col in [("HS", C[1]), ("EWMA", C[3]), ("GJR-st", C[0]), ("EVT", C[2])]:
            g = fc[fc.model == m][d0:d1]
            ax.plot(g.index, g.VaR01, color=col, lw=1.3, label=f"{m} 99% VaR")
        hit = g0.ret < fc[fc.model == "HS"][d0:d1].VaR01
        ax.scatter(g0.index[hit], g0.ret[hit], color=C[7], s=16, zorder=5, label="HS violation")
        ax.set_ylabel("% (daily)")
        ax.legend(ncol=3, fontsize=7.5, loc="lower left")
        fig.savefig(os.path.join(FIG, "fig4_var_paths_2026.png"))
        plt.close(fig)

        # ---------- figure: violation rates by crisis window ----------
        pv = sp.pivot(index="Window", columns="Model", values="Viol 1% (%)").loc[list(WINDOWS)][MODELS]
        fig, ax = plt.subplots(figsize=(7.2, 3.4))
        x = np.arange(len(pv)); wdt = 0.13
        for i, m in enumerate(MODELS):
            ax.bar(x + (i - 2.5) * wdt, pv[m], width=wdt - 0.01, color=C[i], label=m)
        ax.axhline(1, color=INK, lw=0.9, ls="--")
        ax.text(-0.45, 1.15, "nominal 1%", ha="left", fontsize=7.5, color=INK)
        ax.set_xticks(x, pv.index, fontsize=8)
        ax.set_ylabel("99% VaR violation rate (%)")
        ax.legend(ncol=6, fontsize=7.5, loc="upper left")
        fig.savefig(os.path.join(FIG, "fig5_violations_by_crisis.png"))
        plt.close(fig)

        # ---------- figure: lower vs upper tail in crisis windows ----------
        lo = sp.pivot(index="Window", columns="Model", values="Viol 1% (%)").loc[list(WINDOWS)]
        up = sp.pivot(index="Window", columns="Model", values="Viol upper 1% (%)").loc[list(WINDOWS)]
        mods = ["GJR-st", "FHS", "EVT"]
        fig, ax = plt.subplots(figsize=(7.2, 3.4))
        x = np.arange(len(lo)); wdt = 0.36
        ax.bar(x - wdt / 2, lo[mods].mean(axis=1), width=wdt - 0.02, color=C[0], label="Lower tail (long losses)")
        ax.bar(x + wdt / 2, up[mods].mean(axis=1), width=wdt - 0.02, color=C[1], label="Upper tail (short losses)")
        ax.axhline(1, color=INK, lw=0.9, ls="--")
        ax.set_xticks(x, lo.index, fontsize=8)
        ax.set_ylabel("1% VaR violation rate (%)\navg. of GJR-st, FHS, EVT")
        ax.legend(loc="upper left")
        fig.savefig(os.path.join(FIG, "fig8_tail_asymmetry.png"))
        plt.close(fig)
