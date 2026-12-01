# Tail-Risk Forecasting and Anti-Procyclical Margining for Crude Oil
### Evidence from the 2026 Strait of Hormuz shocks: replication package

**Data (real, public):** EIA Brent (RBRTE) and WTI (RWTC) daily spot prices from 1986/87 to 22 Sep 2026, and CBOE VIX daily. The code downloads them automatically from the Frictionless Data mirrors (github.com/datasets/oil-prices, github.com/datasets/finance-vix) and caches them in `data/raw/`. The sample is frozen at 2026-09-22.

**Methods:** HS, RiskMetrics EWMA, GARCH-t, GJR-GARCH skew-t, FHS and GARCH-EVT (McNeil-Frey), all producing rolling out-of-sample 1-day VaR (1%, 2.5%, upper 1%) and ES (2.5%) for 1997-2026. Backtests: Kupiec, Christoffersen, Engle-Manganelli DQ, Acerbi-Szekely Z2 and McNeil-Frey. Comparison: FZ0 and tick losses, Diebold-Mariano tests and the model confidence set. Application: 2-day 99% initial margin (EMIR) with the Art. 28 anti-procyclicality tools.

## Run
```
pip install pandas numpy scipy statsmodels arch matplotlib
python code/01_data.py
python code/02_forecasts.py Brent
python code/02_forecasts.py WTI
python code/03_backtest.py
python code/04_margin.py
python code/05_build_tables.py
node code/make_paper.js      # needs: npm install docx
```
Total runtime is about 3 minutes.

## Layout
- `code/`: pipeline scripts (see paper appendix)
- `data/raw/`: downloaded source files; `data/processed/`: returns, daily forecasts, rolling parameters, losses
- `output/tables/`: all result tables (CSV); `output/figures/`: all figures; `output/QFE_Oil_TailRisk_Margining_2026.docx`: the paper
