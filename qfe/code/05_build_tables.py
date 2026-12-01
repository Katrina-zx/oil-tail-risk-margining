"""Step 5: format result tables for the paper (output/tables/paper_tables.json)."""
import json
import numpy as np
import pandas as pd
from common import *

f2 = lambda v: "" if pd.isna(v) else f"{v:.2f}"
f3 = lambda v: "" if pd.isna(v) else f"{v:.3f}"
MODELS = ["HS", "EWMA", "GARCH-t", "GJR-st", "FHS", "EVT"]
T = {}

d = pd.read_csv(os.path.join(TAB, "T1_descriptive_stats.csv"))
keys = [("N", "{:.0f}"), ("Mean (%)", "{:.3f}"), ("Std (%)", "{:.2f}"), ("Ann. vol (%)", "{:.1f}"), ("Skewness", "{:.2f}"),
        ("Excess kurtosis", "{:.1f}"), ("Min (%)", "{:.1f}"), ("Max (%)", "{:.1f}"), ("JB stat", "{:,.0f}"),
        ("LB(10) r", "{:.1f}"), ("LB(10) p", "{:.3f}"), ("LB(10) r^2", "{:.0f}"), ("ARCH-LM(10)", "{:.0f}"), ("ARCH-LM p", "{:.3f}")]
T["desc"] = {"head": ["Statistic"] + list(d.Series),
             "rows": [["Sample"] + [f"{a} to {b}" for a, b in zip(d.Start, d.End)]] +
                     [[k] + [fmt.format(v) for v in d[k]] for k, fmt in keys]}

for s in ["Brent", "WTI"]:
    b = pd.read_csv(os.path.join(TAB, f"T3_backtest_{s}.csv")).set_index("Model").loc[MODELS]
    T[f"cov_{s}"] = {"head": ["Model", "Viol. 1%", "Kupiec p", "Christ. ind p", "CC p", "DQ p", "Viol. 2.5%", "Kupiec p",
                              "CC p", "DQ p", "Viol. upper 1%", "Kupiec p"],
                     "rows": [[m, f2(r["Viol 1% (%)"]), f3(r["Kupiec p 1%"]), f3(r["Christ. ind p 1%"]), f3(r["Christ. cc p 1%"]),
                               f3(r["DQ p 1%"]), f2(r["Viol 2.5% (%)"]), f3(r["Kupiec p 2.5%"]), f3(r["Christ. cc p 2.5%"]),
                               f3(r["DQ p 2.5%"]), f2(r["Viol upper 1% (%)"]), f3(r["Kupiec p upper 1%"])] for m, r in b.iterrows()]}
    T[f"es_{s}"] = {"head": ["Model", "AS Z2", "MF mean resid.", "MF p", "Avg FZ0", "DM stat", "DM p", "MCS p (FZ0)",
                             "In 90% MCS", "Avg tick 1%", "Basel exc. (last 250d)"],
                    "rows": [[m, f3(r["AS Z2 (ES 2.5%)"]), f3(r["MF mean exc. resid"]), f3(r["MF p"]), f3(r["Avg FZ0 (2.5%)"]),
                              f2(r["DM stat vs best (FZ0)"]) if not pd.isna(r["DM stat vs best (FZ0)"]) else "best",
                              f3(r["DM p vs best (FZ0)"]), f3(r["MCS p-value (FZ0)"]), "Yes" if r["In 90% MCS (FZ0)"] else "No",
                              f3(r["Avg tick loss (1%)"]), str(int(r["Basel exc. last 250d"]))] for m, r in b.iterrows()]}

sp = pd.read_csv(os.path.join(TAB, "T4_subperiods_Brent.csv"))
wins = ["GFC 2008-09", "Oil glut 2014-16", "COVID 2020", "Russia-Ukraine 2022", "Hormuz 2026"]
for key, col in [("sub_low", "Viol 1% (%)"), ("sub_up", "Viol upper 1% (%)"), ("sub_z2", "AS Z2")]:
    pv = sp.pivot(index="Model", columns="Window", values=col).loc[MODELS, wins]
    fm = f3 if key == "sub_z2" else f2
    nrow = sp.groupby("Window").N.first()[wins]
    T[key] = {"head": ["Model"] + [f"{w} (N={nrow[w]})" for w in wins],
              "rows": [[m] + [fm(v) for v in pv.loc[m]] for m in MODELS]}

# Hormuz lower vs upper, Brent and WTI, with Kupiec p
rows = []
for s in ["Brent", "WTI"]:
    x = pd.read_csv(os.path.join(TAB, f"T4_subperiods_{s}.csv"))
    x = x[x.Window == "Hormuz 2026"].set_index("Model").loc[MODELS]
    for m, r in x.iterrows():
        rows.append([s, m, f2(r["Viol 1% (%)"]), f3(r["Kupiec p 1%"]), f2(r["Viol upper 1% (%)"]), f3(r["Kupiec p upper 1%"])])
T["hormuz"] = {"head": ["Series", "Model", "Lower 1% viol. (%)", "Kupiec p", "Upper 1% viol. (%)", "Kupiec p"], "rows": rows}

m = pd.read_csv(os.path.join(TAB, "T5_margin_apc_Brent.csv"))
T["margin_full"] = {"head": ["Model", "APC tool", "Breach long (%)", "Breach short (%)", "Mean margin (%)", "Peak/trough",
                             "Max 5d incr. (%)", "Max 30d incr. (%)"],
                    "rows": [[r.Model, r.APC, f2(r["Breach long (%)"]), f2(r["Breach short (%)"]),
                              f2(r["Mean margin long (% notional)"]), f2(r["Peak/trough"]), f"{r['Max 5d incr. (%)']:.0f}",
                              f"{r['Max 30d incr. (%)']:.0f}"] for _, r in m.iterrows()]}
T["margin_hormuz"] = {"head": ["Model", "APC tool", "Breaches long", "Breaches short", "Mean margin long (%)",
                               "Mean margin short (%)", "Max 30d incr. long (%)", "Max 30d incr. short (%)"],
                      "rows": [[r.Model, r.APC, str(r["Hormuz breaches long"]), str(r["Hormuz breaches short"]),
                                f2(r["Hormuz mean margin long"]), f2(r["Hormuz mean margin short"]),
                                f"{r['Hormuz max 30d incr. (%)']:.0f}", f"{r['Hormuz max 30d incr. short (%)']:.0f}"]
                               for _, r in m.iterrows()]}

p = pd.read_csv(os.path.join(PROC, "params_Brent.csv"), parse_dates=["date"])
rows = []
for mod, cols in [("GARCH-t", ["mu", "omega", "alpha[1]", "beta[1]", "nu"]),
                  ("GJR-st", ["mu", "omega", "alpha[1]", "gamma[1]", "beta[1]", "eta", "lambda"]),
                  ("EVT", ["mu", "omega", "alpha[1]", "beta[1]", "xi_lower", "xi_upper"])]:
    q = p[p.model == mod]
    for c in cols:
        rows.append([mod, c, f3(q[c].median()), f3(q[c].quantile(0.1)), f3(q[c].quantile(0.9)), f3(q[c].iloc[-1])])
T["params"] = {"head": ["Model", "Parameter", "Median", "10th pct", "90th pct", "Last estimate (Aug 2026)"], "rows": rows}

json.dump(T, open(os.path.join(TAB, "paper_tables.json"), "w"), indent=1)
print("tables:", list(T))
