// Builds the QFE paper (.docx) from output/tables/paper_tables.json and output/figures/*.png
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, ImageRun, PageBreak, TableOfContents, Footer, PageNumber,
  LevelFormat, Header
} = require("docx");

const OUT = path.join(__dirname, "..", "output");
const T = JSON.parse(fs.readFileSync(path.join(OUT, "tables", "paper_tables.json"), "utf8"));
const FONT = "Times New Roman";
const PAGE_W = 11906, MARGIN = 1440, CONTENT_W = PAGE_W - 2 * MARGIN; // A4

// ---------- helpers ----------
function runs(text, base = {}) {
  // **bold** and *italic* inline markup
  const parts = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const s = m[0];
    if (s.startsWith("**")) parts.push(new TextRun({ text: s.slice(2, -2), bold: true, ...base }));
    else parts.push(new TextRun({ text: s.slice(1, -1), italics: true, ...base }));
    last = m.index + s.length;
  }
  if (last < text.length) parts.push(new TextRun({ text: text.slice(last), ...base }));
  return parts;
}
const P = (t, o = {}) => new Paragraph({ children: runs(t), spacing: { after: 120, line: 360 },
  alignment: AlignmentType.JUSTIFIED, indent: o.noIndent ? undefined : { firstLine: 420 }, ...o.p });
const H1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)], pageBreakBefore: true });
const H2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const H3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });
const B = t => new Paragraph({ numbering: { reference: "bul", level: 0 }, children: runs(t), spacing: { after: 80, line: 340 } });
const N = (t, ref = "num") => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 80, line: 340 } });
const Cap = t => new Paragraph({ children: [new TextRun({ text: t, bold: true, size: 20 })], alignment: AlignmentType.CENTER,
  spacing: { before: 160, after: 80 }, keepNext: true });
const Note = t => new Paragraph({ children: runs(t, { size: 17, color: "52514E" }), spacing: { after: 200 } });
const Eq = t => new Paragraph({ children: [new TextRun({ text: t, italics: true })], alignment: AlignmentType.CENTER, spacing: { before: 80, after: 120 } });

function Fig(file, caption, wIn = 6.2) {
  const buf = fs.readFileSync(path.join(OUT, "figures", file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const wpx = wIn * 96, hpx = wpx * h / w;
  return [new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120 },
    children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: hpx },
      altText: { title: caption, description: caption, name: file } })] }), Cap(caption)];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "8A8984" };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
function Tbl(key, caption, note, widths) {
  const t = T[key];
  const ncol = t.head.length;
  const w = widths || (() => { const first = Math.round(CONTENT_W * (ncol > 6 ? 0.22 : 0.28));
    const rest = Math.floor((CONTENT_W - first) / (ncol - 1)); return [first, ...Array(ncol - 1).fill(rest)]; })();
  const total = w.reduce((a, b) => a + b, 0);
  const sz = ncol > 7 ? 15 : 17;
  const mk = (txt, i, head, shade) => new TableCell({
    width: { size: w[i], type: WidthType.DXA },
    borders: { top: head ? border : none, bottom: head ? border : none, left: none, right: none },
    shading: shade ? { type: ShadingType.CLEAR, fill: "F2F2EF", color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 70, right: 70 },
    children: [new Paragraph({ alignment: i === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
      children: [new TextRun({ text: String(txt), size: sz, bold: head })] })] });
  const rows = [new TableRow({ tableHeader: true, children: t.head.map((h, i) => mk(h, i, true, false)) })];
  t.rows.forEach((r, ri) => rows.push(new TableRow({ children: r.map((c, i) => mk(c, i, false, ri % 2 === 1)) })));
  // bottom rule on last row
  const out = [Cap(caption), new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: w, rows,
    borders: { top: border, bottom: border, left: none, right: none, insideHorizontal: none, insideVertical: none } })];
  if (note) out.push(Note(note)); else out.push(new Paragraph({ spacing: { after: 160 } }));
  return out;
}
function TextTable(head, rows, caption, widths, note) {
  T["_tmp" + caption] = { head, rows };
  return Tbl("_tmp" + caption, caption, note, widths);
}

// ---------- content ----------
const C = [];
const TITLE = "Tail-Risk Forecasting and Anti-Procyclical Margining for Crude Oil";
const SUB = "Evidence from the 2026 Strait of Hormuz Shocks";

C.push(new Paragraph({ spacing: { before: 2200 }, alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: "QUANTITATIVE FINANCIAL ENGINEERING PROJECT", size: 24, bold: true, color: "52514E" })] }));
C.push(new Paragraph({ spacing: { before: 500, after: 200 }, alignment: AlignmentType.CENTER,
  children: [new TextRun({ text: TITLE, size: 38, bold: true })] }));
C.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 1400 },
  children: [new TextRun({ text: SUB, size: 30 })] }));
for (const [k, v] of [["Author", "[Name]"], ["Programme", "[Programme / Course]"], ["Date", "September 2026"],
                      ["Data", "EIA Brent & WTI daily spot prices (1986-2026), CBOE VIX"]])
  C.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 100 },
    children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] }));

C.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun("Abstract")] }));
[
  "In 2026 the crude-oil market went through its largest supply shocks in decades. After the outbreak of war involving Iran and the closure of the Strait of Hormuz in early March, the Brent spot price rose from USD 71 at the end of February to USD 138 on 7 April. It fell back to about USD 70 by the end of June, then rose again to USD 131 on 15 September 2026. This project asks how well standard and state-of-the-art risk models forecast the tails of oil returns under such shocks, and what their forecasts imply for the initial margins charged on oil futures positions.",
  "Using 39 years of daily EIA spot prices for Brent and WTI, I produce rolling out-of-sample one-day Value-at-Risk (VaR) and Expected Shortfall (ES) forecasts for 1997-2026 (about 7,000 days per series) from six models: historical simulation (HS), RiskMetrics EWMA, GARCH(1,1) with Student-t innovations, GJR-GARCH with Hansen's skewed-t, filtered historical simulation (FHS), and the GARCH-EVT approach of McNeil and Frey (2000). The forecasts are evaluated with unconditional and conditional coverage tests (Kupiec; Christoffersen; Engle-Manganelli dynamic quantile), two ES backtests (Acerbi-Szekely Z2; McNeil-Frey exceedance residuals), and comparative tests based on the strictly consistent Fissler-Ziegel FZ0 loss (Diebold-Mariano tests and the Hansen-Lunde-Nason model confidence set).",
  "Three findings stand out. First, over the full sample the conditional models with fat-tailed or semi-parametric innovations (GJR-skew-t, FHS, EVT) pass all coverage tests at both the 1% and 2.5% levels, whereas HS and EWMA fail the unconditional-coverage, conditional-coverage and DQ tests and are excluded from the model confidence set. Second, the 2026 episode shows an asymmetry that the full-sample results hide. Downside 99% VaR remained well calibrated (violation rates 0.7-1.4% for the GARCH-type models), but *upside* 99% VaR was breached on 3.5-7.0% of days (Kupiec p ≤ 0.02). The reason is that models estimated on a history dominated by demand-driven crashes impose negative skewness and a leverage effect, while a supply shock produces its largest moves on the upside. Third, in a margin application with a 2-day, 99% margin period following EMIR, the calibrated base models protected long positions fully in March-September 2026 but let short positions (typically producers' hedges) suffer 5-8 breaches in 141 two-day windows, while margins rose by up to 190-210% within 30 days. Among the EMIR anti-procyclicality tools, the 25% buffer barely dampens this increase; the 10-year look-back floor reduces it moderately; and a 25% weight on stressed observations eliminates breaches and caps the 30-day increase near 50%, but at roughly twice the average margin. The project concludes that oil risk models need tail asymmetry that is *time-varying or symmetric by default*, and that margin frameworks should test upside and downside risk separately.",
].forEach(t => C.push(P(t)));
C.push(P("**Keywords:** Value-at-Risk; Expected Shortfall; GARCH; extreme value theory; backtesting; model confidence set; initial margin; procyclicity; crude oil; Strait of Hormuz", { noIndent: true }));

C.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun("Contents")] }));
C.push(new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }));
C.push(Note("(In Word: right-click the table and choose Update Field to populate page numbers.)"));

// 1 Introduction
C.push(H1("1  Introduction"));
[
  "Crude oil is one of the most volatile asset classes that banks, trading firms and central counterparties (CCPs) have to margin and capitalise. Its annualised volatility averages about 43% for Brent over 1987-2026, two to three times that of a broad equity index, and its return distribution has an excess kurtosis above 50. Because oil price shocks come from very different sources (demand collapses, supply disruptions, speculative or precautionary demand; Kilian, 2009), a risk model calibrated on one type of shock may fail on another.",
  "2026 has provided a natural stress test. According to contemporaneous accounts, the war involving Iran that began in early March led to the effective closure of the Strait of Hormuz, attacks on Gulf energy infrastructure, and force-majeure declarations. WTI futures recorded their largest weekly gain since trading began in 1983. A ceasefire on 8 April and resumed tanker traffic in late June brought prices down, but renewed strikes in July and further escalation in September pushed Brent spot back above USD 130 (Section 3.2). Unlike 2008 and 2020, these were *upside* shocks to prices, and they happened while equity-market volatility stayed low: the VIX averaged 18.3 in 2026, while Brent's realised volatility averaged 62.5%.",
  "This project uses that episode to study two practical questions in quantitative risk management:",
].forEach(t => C.push(P(t)));
C.push(N("**Forecasting.** Which VaR/ES models give statistically valid tail forecasts for oil over three decades, and do the rankings survive the 2026 shocks?"));
C.push(N("**Application.** How do the models translate into initial margin for oil futures, and how effective are the anti-procyclicality (APC) tools required by EMIR at preventing the sharp margin increases that drain liquidity in a crisis?"));
C.push(P("The contribution is threefold. (i) It gives an up-to-date, fully reproducible comparison of six VaR/ES models on 7,000+ out-of-sample days per series, with a complete battery of coverage, ES and comparative tests, including the model confidence set with the FZ0 joint loss, which is rarely applied to commodities. (ii) It documents a clear *tail asymmetry failure* during 2026: downside risk was well forecast and upside risk was not, and this is traced to the estimated skewness and leverage parameters. (iii) It quantifies the trade-off between cost and procyclicity for the three EMIR APC tools on real crisis data and shows that, for oil, the short side of the market, where producers hedge, carried most of the margin-breach risk."));

// 2 Literature
C.push(H1("2  Literature Review"));
C.push(H2("2.1  Measuring tail risk"));
C.push(P("VaR, the α-quantile of the loss distribution, became the industry standard after J.P. Morgan's RiskMetrics (1996) and the 1996 Basel market-risk amendment. Artzner et al. (1999) showed that VaR is not a coherent risk measure because it can fail subadditivity, and proposed coherent alternatives. Expected Shortfall, the expected loss beyond VaR, is coherent, and the Basel Committee's Fundamental Review of the Trading Book adopted 97.5% ES as the capital metric (BCBS, 2019). ES is not elicitable on its own, which long made direct backtesting difficult, but Fissler and Ziegel (2016) showed that VaR and ES are *jointly* elicitable. Patton, Ziegel and Chen (2019) derived the FZ0 loss used here for comparing forecasts."));
C.push(H2("2.2  Forecasting models"));
C.push(P("Volatility clustering is modelled by GARCH (Bollerslev, 1986); the GJR extension (Glosten, Jagannathan and Runkle, 1993) lets negative shocks raise volatility more than positive ones, and Hansen's (1994) skewed-t distribution captures asymmetric, fat-tailed innovations. Semi-parametric approaches combine a GARCH filter with non-parametric or extreme-value tails: filtered historical simulation (Barone-Adesi, Giannopoulos and Vosper, 1999) rescales past standardised residuals by current volatility, and McNeil and Frey (2000) fit a generalised Pareto distribution (GPD) to the residual tails, drawing on extreme value theory (Embrechts, Klüppelberg and Mikosch, 1997). For energy markets, Giot and Laurent (2003) found that skewed-t ARCH models perform well for commodity VaR, and Marimoutou, Raggad and Trabelsi (2009) found that conditional EVT outperforms conventional models for oil."));
C.push(H2("2.3  Backtesting and model comparison"));
C.push(P("Kupiec (1995) tests whether the violation frequency equals α; Christoffersen (1998) adds a test of independence of violations and a joint conditional-coverage test; and the dynamic quantile (DQ) test of Engle and Manganelli (2004) regresses violations on lagged violations and the VaR itself. For ES, Acerbi and Szekely (2014) propose the Z2 statistic with stable traffic-light thresholds, and McNeil and Frey (2000) test whether exceedance residuals have zero mean. Tests of absolute validity can accept several models, so relative accuracy is judged with the Diebold and Mariano (1995) test and the model confidence set (MCS) of Hansen, Lunde and Nason (2011), which identifies the set of models that cannot be distinguished from the best at a given confidence level."));
C.push(H2("2.4  Initial margin and procyclicity"));
C.push(P("CCPs set initial margin with risk models of exactly this type. The CPMI-IOSCO Principles for Financial Market Infrastructures (2012) require margins to be risk-based but also stable and, where practicable, not procyclical. In the EU, Commission Delegated Regulation (EU) No 153/2013 (the EMIR RTS on CCP requirements) sets a 99% confidence level and a minimum 2-day liquidation period for exchange-traded derivatives (Articles 24 and 26), and requires one of three APC tools in Article 28: a 25% buffer that may be released in stress, a weight of at least 25% on stressed observations, or a floor based on a 10-year look-back. Murphy, Vasios and Vause (2014) formalised procyclicity measures (peak-to-trough ratios and n-day increases) and showed the trade-off between margin stability and cost. The March 2020 margin spikes led to an international review of margining practices (BCBS-CPMI-IOSCO, 2022). The 2026 oil shocks provide fresh data on these questions."));

// 3 Data
C.push(H1("3  Data"));
C.push(H2("3.1  Sources and construction"));
C.push(P("The main series is the daily Europe Brent spot price (FOB, USD per barrel) published by the U.S. Energy Information Administration (EIA series RBRTE), from 20 May 1987 to 22 September 2026. The Cushing WTI spot price (RWTC, from 2 January 1986) is used for robustness, and the CBOE VIX index for comparison with equity-market risk. The code downloads all three from the public Frictionless Data mirrors of the official series and caches them, and the sample is frozen at 22 September 2026 so results are reproducible. Returns are 100 × daily log price changes. Because WTI settled at −USD 36.98 on 20 April 2020, the two WTI returns involving that day are undefined and are dropped. Spot prices are used rather than futures because they are public, long, and free of roll adjustments; the implications for margining futures are discussed in Section 7."));
C.push(H2("3.2  The 2026 episode"));
C.push(P("Table 3.1 summarises the 2026 events from news sources, and Figure 3.1 shows the full price and return history. The EIA dated-Brent spot price peaked at USD 138.21 on 7 April 2026; front-month futures prices quoted in the press were lower (about USD 118 at the end of March) because physical cargoes carried an unusually large premium. The largest daily moves in 2026 were −16.8% (17 April), −13.2% (23 March), +11.8% (12 March) and +11.2% (23 July)."));
C.push(...TextTable(["Date (2026)", "Event (from news sources)", "Brent spot (EIA)"], [
  ["Early March", "War involving Iran begins; Strait of Hormuz closed; attacks on Gulf gas facilities, QatarEnergy force majeure", "71.32 (27 Feb) → 95.74 (6 Mar)"],
  ["18-20 March", "Attack on Ras Laffan LNG complex; Iraqi force majeure", "118.09 (18 Mar), 118.42 (20 Mar)"],
  ["7 April", "Spot peak", "138.21"],
  ["8 April", "U.S.-Iran ceasefire announced; Hormuz traffic remains far below normal", "falls sharply (−12.4% on 8 Apr)"],
  ["24 June", "Tanker traffic resumes through Hormuz", "72.09"],
  ["Early/late July", "U.S. strikes on Iran; renewed escalation", "69.24 (1 Jul) → 105.32 (23 Jul)"],
  ["15 September", "Renewed escalation, including attacks on Gulf pipelines", "130.80"],
  ["22 September", "End of sample", "114.89"]],
  "Table 3.1  Timeline of the 2026 oil shocks", [1500, 4900, 2626],
  "Sources: events from Wikipedia, '2026 Iran war fuel crisis' and '2026-2028 world oil market chronology'; Al Jazeera (8 July 2026); Fortune (14 September 2026). Prices are EIA Brent spot closes (USD/bbl) from the project data."));
C.push(...Fig("fig1_brent_price_returns.png", "Figure 3.1  Brent spot price and daily log returns, 1987-2026 (shaded: March-September 2026)"));
C.push(H2("3.3  Stylised facts"));
C.push(P("Table 3.2 confirms the familiar stylised facts. Returns are strongly fat-tailed (excess kurtosis 53.8 for Brent, 23.1 for WTI) and non-normal (Jarque-Bera statistics above 200,000). Squared returns are highly autocorrelated (Ljung-Box Q(10) = 1,724) and the ARCH-LM test rejects homoskedasticity at any level, so conditional volatility models are warranted. Full-sample skewness is negative (−1.53 for Brent), driven by the 1991 and 2020 crashes, but it is close to zero in 2026 (−0.33), a first sign that tail behaviour changed. Figure 3.2 shows the normal QQ plot."));
C.push(...Tbl("desc", "Table 3.2  Descriptive statistics of daily log returns (%)",
  "Note: LB(10) = Ljung-Box statistic with 10 lags; ARCH-LM = Engle's LM test with 10 lags; JB = Jarque-Bera.", [2600, 2142, 2142, 2142]));
C.push(...Fig("fig3_qq_normal.png", "Figure 3.2  Normal QQ plot of standardised Brent returns", 4.2));
C.push(P("Figure 3.3 compares Brent's 21-day realised volatility with the VIX. The two moved together in 2020 but separated in 2026: oil volatility exceeded 110% in April while the VIX stayed below 30. The correlation between the two in 2026 was only 0.25. Risk signals taken from equity markets would have missed the oil-specific shock, which supports modelling oil risk from its own return history."));
C.push(...Fig("fig2_brent_vol_vs_vix.png", "Figure 3.3  Brent 21-day realised volatility (annualised) and VIX, 2019-2026"));

// 4 Methodology
C.push(H1("4  Methodology"));
C.push(H2("4.1  Models"));
C.push(P("Let r_t be the daily return (in %) and F_{t-1} the information set. VaR_t(α) is the α-quantile of r_t given F_{t-1} (a negative number for the lower tail) and ES_t(α) = E[r_t | r_t ≤ VaR_t(α), F_{t-1}]. For the conditional models r_t = μ + σ_t z_t with i.i.d. standardised innovations z_t, so VaR_t = μ + σ_t q_α(z) and ES_t = μ + σ_t e_α(z)."));
C.push(B("**HS**: empirical quantile and tail mean of the last 500 returns."));
C.push(B("**EWMA** (RiskMetrics): σ²_t = λσ²_{t-1} + (1−λ) r²_{t-1} with λ = 0.94, normal quantiles, zero mean."));
C.push(B("**GARCH-t**: σ²_t = ω + α ε²_{t-1} + β σ²_{t-1}, standardised Student-t z_t with ν degrees of freedom."));
C.push(B("**GJR-st**: σ²_t = ω + (α + γ 1{ε_{t-1} < 0}) ε²_{t-1} + β σ²_{t-1}, Hansen skewed-t z_t with shape η and skewness λ."));
C.push(B("**FHS**: GJR-GARCH-t volatility; q_α and e_α taken from the empirical distribution of the in-sample standardised residuals."));
C.push(B("**EVT** (McNeil-Frey): GARCH(1,1) estimated by Gaussian QML; a GPD with shape ξ and scale β is fitted to the 10% of standardised residuals beyond the threshold u in each tail, giving"));
C.push(Eq("q_α = u + (β/ξ)[(α n / k)^(−ξ) − 1],      e_α = q_α / (1 − ξ) + (β − ξ u) / (1 − ξ)"));
C.push(P("where k is the number of exceedances in a sample of n. For the parametric innovations, ES of the standardised distribution is computed by averaging its quantile function over a 400-point grid on (0, α)."));
C.push(H2("4.2  Forecasting design"));
C.push(P("Forecasts are strictly out-of-sample. The GARCH-family models are estimated by maximum likelihood (Python *arch* package; Sheppard, 2024) on a rolling window of 2,000 trading days (about eight years) and re-estimated every 20 trading days. Between re-estimations the conditional variance is updated daily with the fixed parameters, so the forecast for day t uses only information up to t−1. The evaluation sample runs from 2 January 1997 to 22 September 2026: 7,019 days for Brent and 6,916 for WTI, including 351 re-estimations per model. I forecast the 1% and 2.5% lower-tail VaR, the 2.5% ES (the FRTB level), and the 1% upper-tail VaR (the 99% quantile), which is the relevant risk for short positions."));
C.push(H2("4.3  Backtests"));
C.push(P("With hit sequence I_t = 1{r_t < VaR_t}, the Kupiec LR_uc test compares the observed violation rate with α (χ²(1)); the Christoffersen LR_ind test compares a first-order Markov chain with independence (χ²(1)); and LR_cc = LR_uc + LR_ind (χ²(2)). The DQ test regresses I_t − α on a constant, four lags of the demeaned hits and VaR_t, and uses DQ = β̂'X'Xβ̂ / [α(1−α)] ~ χ²(6). For ES, the Acerbi-Szekely statistic"));
C.push(Eq("Z2 = 1 − Σ_t L_t I_t / (T α ES⁺_t),    L_t = −r_t,  ES⁺_t = −ES_t"));
C.push(P("has expectation zero under a correct model; values below −0.70 (−1.80) fall in the yellow (red) zone, at about the 5% (0.01%) significance level. The McNeil-Frey test uses a one-sided bootstrap (5,000 draws) to check that the exceedance residuals (r_t − ES_t)/σ_t on violation days have zero mean."));
C.push(H2("4.4  Comparative evaluation"));
C.push(P("Models are ranked by the FZ0 loss of Patton, Ziegel and Chen (2019), which is strictly consistent for the pair (VaR, ES) at level α:"));
C.push(Eq("FZ0(r, v, e) = −(1/(α e)) 1{r ≤ v}(v − r) + v/e + ln(−e) − 1"));
C.push(P("and, for 1% VaR alone, by the tick (quantile) loss. Differences in loss against the best model are tested with Diebold-Mariano statistics using Newey-West (1987) HAC variance. The 90% model confidence set uses the range statistic with a block bootstrap (block length 20, 2,000 replications)."));
C.push(H2("4.5  Margin application"));
C.push(P("Following the EMIR minima for exchange-traded derivatives, the base margin for a long (short) position is B_t = √2 × the 1-day 99% lower (upper) VaR, expressed in % of notional, with coverage tested against the realised 2-day return r_t + r_{t+1}. Five margin models are compared: HS with a one-year look-back (the EMIR minimum), EWMA, GJR-st, FHS and EVT. Each is combined with the three Article 28 APC tools:"));
C.push(B("**Buffer25**: M_t = max(B_t, min(1.25 B_t, M_{t−1})). A 25% buffer is held in calm periods and absorbed when margins rise."));
C.push(B("**Stress25**: M_t = 0.75 B_t + 0.25 S_t, where S_t is the highest base margin over the previous 10 years, standing in for the stressed-period margin."));
C.push(B("**Floor10y**: M_t = max(B_t, HS 99% 2-day VaR with a 10-year look-back)."));
C.push(P("Procyclicity is measured as in Murphy, Vasios and Vause (2014) by the peak-to-trough ratio and the largest 5-day and 30-day percentage increases in margin, over the full sample and over March-September 2026."));

// 5 Results
C.push(H1("5  Empirical Results"));
C.push(H2("5.1  Full-sample coverage"));
C.push(P("Table 5.1 reports the coverage tests for Brent. The two unconditional or weakly conditional benchmarks fail. HS has 1.55% violations at the 1% level and 3.05% at 2.5%, and its violations cluster (Christoffersen independence p = 0.009). EWMA with normal quantiles has almost twice the nominal violation rate (1.97%). Both are rejected by the Kupiec, conditional-coverage and DQ tests at both levels, and on the upside as well (EWMA's violations are too frequent rather than clustered, so it passes the independence test). The four conditional fat-tailed models perform far better. GJR-st, FHS and EVT have violation rates of 1.00-1.07% at 1% and 2.21-2.38% at 2.5%, and pass Kupiec, Christoffersen and DQ at conventional levels. GARCH-t passes on the downside but is too conservative on the upside (0.68%, p = 0.005), because its symmetric t-distribution is fitted to a sample whose left tail is heavier."));
C.push(...Tbl("cov_Brent", "Table 5.1  Coverage backtests, Brent, 1997-2026 (N = 7,019)",
  "Note: violation rates in %; p-values of Kupiec (unconditional coverage), Christoffersen (independence, conditional coverage) and Engle-Manganelli DQ tests.",
  [900, 740, 740, 780, 700, 700, 740, 740, 700, 700, 800, 786]));
C.push(H2("5.2  Expected Shortfall and comparative accuracy"));
C.push(P("The ES tests in Table 5.2 lead to the same classification. Z2 is close to zero for GJR-st (0.049), FHS (0.025) and EVT (0.077), while EWMA's value (−0.585) approaches the yellow zone and the McNeil-Frey test rejects both HS (p = 0.017) and EWMA (p < 0.001): their tail losses are too large for their ES forecasts. By average FZ0 loss, GJR-st ranks first. The Diebold-Mariano tests cannot distinguish GARCH-t (p = 0.21) or EVT (p = 0.08) from it, while FHS is marginally worse (p = 0.035). The 90% MCS retains GARCH-t, GJR-st, FHS and EVT and excludes HS and EWMA, for both FZ0 and the 1% tick loss. Over the last 250 days (ending 22 September 2026), HS had 8 exceptions at the 99% level, which would put it in the Basel yellow zone, while all conditional models had 2-4 (green)."));
C.push(...Tbl("es_Brent", "Table 5.2  ES backtests and comparative evaluation, Brent",
  "Note: AS Z2 at 2.5% (yellow < −0.70, red < −1.80). MF = McNeil-Frey exceedance-residual test (one-sided bootstrap p). DM tests are against the model with the lowest average FZ0 (GJR-st). MCS = Hansen-Lunde-Nason model confidence set, 90% level. Basel exceptions: 99% VaR, last 250 days.",
  [880, 760, 900, 700, 780, 720, 700, 860, 820, 820, 1086]));
C.push(H2("5.3  Crisis windows"));
C.push(P("Aggregate results can hide failures in the periods that matter most. Table 5.3 and Figure 5.1 give lower-tail 99% VaR violation rates in five stress windows. In COVID-19 (February-June 2020) every model fails. Even the best, GJR-st, has 3.9% violations, and ES is rejected by Z2 (all values below −1.8, Table 5.6), because the April 2020 moves of −64% and +41% were far beyond anything in the estimation windows. HS is the worst model in every window except 2022, with 4.7-11.7% violations: it reacts too slowly when volatility jumps. In the 2026 Hormuz window, downside coverage of the conditional models was good (0.7-1.4%)."));
C.push(...Tbl("sub_low", "Table 5.3  Lower-tail 1% VaR violation rates (%) in crisis windows, Brent", null,
  [1200, 1565, 1565, 1565, 1565, 1566]));
C.push(...Fig("fig5_violations_by_crisis.png", "Figure 5.1  99% VaR violation rates by crisis window and model (Brent)"));
C.push(H2("5.4  The 2026 shocks: a failure on the upside"));
C.push(P("The upper-tail results in Table 5.4 reveal the key failure of 2026. Between March and September, Brent's 99% *upper* VaR was exceeded on 7.0% of days by GJR-st, FHS and HS, on 4.9% by EVT and EWMA, and on 3.5% by GARCH-t. Kupiec's test rejects correct coverage for every model (p ≤ 0.019). The WTI results in Table 5.5 point the same way, although less strongly, with upside violation rates of 2.8-5.6%. Figure 5.2 averages the three best full-sample models and shows how unusual this is: in 2008, 2014-16, 2020 and 2022 upper-tail violations were near or below lower-tail violations, but in 2026 they were more than five times higher."));
C.push(...Tbl("sub_up", "Table 5.4  Upper-tail 1% VaR violation rates (%) in crisis windows, Brent", null,
  [1200, 1565, 1565, 1565, 1565, 1566]));
C.push(...Fig("fig8_tail_asymmetry.png", "Figure 5.2  Lower- versus upper-tail 99% VaR violation rates (average of GJR-st, FHS, EVT)"));
C.push(P("The estimated parameters explain the failure (Table 5.7). For the entire evaluation period, the estimation windows are dominated by demand-driven crashes: 2008, 2014-16 and above all 2020. The GJR leverage parameter γ is positive (median 0.046, and 0.052 in August 2026), so negative shocks raise volatility more than positive ones. The skewed-t skewness parameter λ is negative (median −0.057, −0.12 in 2026), so the fitted distribution has a thinner right tail than left. FHS inherits the negatively skewed empirical residuals of the same window. In a supply shock the largest moves are upward, which is exactly where these models expect the least risk. Figure 5.3 shows the 2026 VaR paths: after 12 March the conditional models widen the downside band quickly, but the HS band, fixed by its 500-day window, lags badly."));
C.push(...Fig("fig4_var_paths_2026.png", "Figure 5.3  Brent daily returns and 99% VaR forecasts, October 2025 to September 2026"));
C.push(...Tbl("hormuz", "Table 5.5  March-September 2026: lower- versus upper-tail 1% VaR coverage (N = 142 days)", null,
  [1200, 1300, 1700, 1400, 1700, 1726]));
C.push(...Tbl("sub_z2", "Table 5.6  Acerbi-Szekely Z2 (ES 2.5%) in crisis windows, Brent", "Note: yellow zone below −0.70, red zone below −1.80.",
  [1200, 1565, 1565, 1565, 1565, 1566]));
C.push(...Tbl("params", "Table 5.7  Rolling parameter estimates, Brent (351 estimation windows)", null, [1300, 1500, 1500, 1500, 1500, 1726]));
C.push(H2("5.5  Robustness: WTI"));
C.push(P("Tables 5.8-5.9 repeat the analysis for WTI. The ranking is unchanged: HS and EWMA are again rejected by the coverage and DQ tests, GJR-st and EVT pass every coverage test, and GJR-st again has the lowest FZ0 loss. Two differences are worth noting. GARCH-t is rejected by the independence and DQ tests for WTI (DQ p = 0.002), and FHS is narrowly outside the 90% MCS (p = 0.085), which leaves GJR-st, EVT and GARCH-t as the set of best models. The EVT model is the most robust across both series and all tests."));
C.push(...Tbl("cov_WTI", "Table 5.8  Coverage backtests, WTI, 1997-2026 (N = 6,916)", null,
  [900, 740, 740, 780, 700, 700, 740, 740, 700, 700, 800, 786]));
C.push(...Tbl("es_WTI", "Table 5.9  ES backtests and comparative evaluation, WTI", null,
  [880, 760, 900, 700, 780, 720, 700, 860, 820, 820, 1086]));

// 6 Margin
C.push(H1("6  Application: Initial Margin and Anti-Procyclicality Tools"));
C.push(P("Table 6.1 reports the full-sample margin results. Base margins from the calibrated conditional models (GJR-st, FHS, EVT) cover about 99% of 2-day moves in both directions (breach rates 0.88-1.10%), with average margins of 9.2-9.5% of notional. HS-1y is under-margined (1.72% long breaches) despite a similar average level, because its margin is highest when risk has already passed. EWMA is the cheapest (7.8%) and the least safe (2.28%). All risk-sensitive models are strongly procyclical: peak-to-trough ratios of 28-34 and worst 30-day increases of 440-550% (reached in April 2020)."));
C.push(...Tbl("margin_full", "Table 6.1  Margin performance, Brent, 1997-2026 (long unless stated)",
  "Note: 2-day 99% margin. Breach = realised 2-day loss exceeds margin (target ≤ 1%). Increases are percentage changes in the long margin over 5 or 30 trading days.",
  [1000, 1100, 1100, 1100, 1150, 1100, 1200, 1276]));
C.push(P("The APC tools involve a clear trade-off. **Buffer25** lowers breaches (for example FHS 1.04% → 0.57%) for 14% more average margin, but barely reduces the procyclicity peaks, since in a real crisis the base margin quickly exceeds the buffered level. **Floor10y** is similar in cost (about 10.3-10.9%) and cuts peak-to-trough ratios by more than half, and the 30-day increases remain above 440% because the floor binds only in calm periods. **Stress25** cuts peak-to-trough ratios by 53-63% and brings breaches to about 0.2% for the conditional models, but raises their average margin by 70-80%. In this implementation that cost is inflated because the 2020 extreme remains in the 10-year stress window until 2030."));
C.push(P("Table 6.2 focuses on March-September 2026. No conditional base model breached on the long side, but the short side had 5-8 breaches in 141 two-day windows (3.5-5.7%), consistent with the upper-tail failure in Section 5.4. Margins increased by up to 190-210% within 30 days, for long and short alike. Buffer25 reduced short breaches by only one for each conditional model, and Floor10y cut the 30-day increase from 205% to 124% for EVT. Only Stress25 eliminated breaches on both sides and kept the 30-day increase at 36-52%, at an average margin of 27-36% of notional. Figures 6.1 and 6.2 show the margin paths and the trade-off between cost and procyclicity."));
C.push(...Tbl("margin_hormuz", "Table 6.2  Margin performance during the 2026 Hormuz shocks (1 March - 22 September 2026)", "Note: 141 overlapping 2-day windows. HS-1y Base and Buffer25 coincide in this window because the buffer was already absorbed.",
  [1000, 1100, 1050, 1050, 1200, 1200, 1200, 1226]));
C.push(...Fig("fig6_margin_paths_2026.png", "Figure 6.1  Long initial margin under FHS with APC tools, October 2025 to September 2026"));
C.push(...Fig("fig7_margin_tradeoff.png", "Figure 6.2  Cost versus procyclicity during the 2026 shocks (colour = model, marker = APC tool)", 5.6));

// 7 Discussion
C.push(H1("7  Discussion"));
[
  "**For risk model design.** The full-sample evidence supports conditional models with flexible innovations; EVT is the most robust across series and tests. But because the evaluation is conditional on history, a model can pass three decades of backtests and still fail at the one moment that matters. Oil shocks alternate between demand and supply types, so a skewness parameter estimated from a window dominated by crashes is a liability during a supply disruption. Three remedies suggest themselves: estimating each tail separately, as the EVT model does, but with a shorter or regime-weighted window; imposing symmetric tails for short-dated margin models; or letting skewness vary over time with observable supply-risk indicators.",
  "**For CCPs and margin policy.** The asymmetry matters because the two sides of the oil futures market are not the same. Short positions are held largely by producers and merchants hedging physical inventory. In 2026 those hedgers faced both margin calls that more than doubled within weeks and, under the base models, margins that proved insufficient in about 3.5-6% of two-day windows. The analysis supports the international review's emphasis on the transparency and predictability of margin calls (BCBS-CPMI-IOSCO, 2022), and suggests that APC tools should be judged by their effect in the specific scenarios that drive liquidity stress, not only by full-sample averages. A stressed-weight tool with a better-defined stress period, for example the worst one-year window of the look-back rather than a 10-year maximum, would keep most of the stability benefit at lower cost.",
  "**Spot versus futures.** The analysis uses spot prices. Futures margins apply to front-month or deferred contracts whose volatility is usually lower than dated-Brent spot during physical dislocations. In 2026 the spot premium over futures was unusually wide. The absolute margin levels here should therefore be read as upper bounds for futures, but the model rankings and the tail asymmetry come from return dynamics common to both markets.",
].forEach(t => C.push(P(t)));

// 8 Conclusion
C.push(H1("8  Conclusion"));
C.push(P("This project built and backtested a complete VaR/ES forecasting system for crude oil on 39 years of real data and applied it to futures margining during the 2026 Strait of Hormuz shocks. Conditional models with skewed or semi-parametric tails (GJR-skew-t, FHS, GARCH-EVT) are statistically valid over 1997-2026 and belong to the model confidence set, while historical simulation and normal EWMA are rejected by the coverage and DQ tests. The 2026 shocks show the limit of that result. Downside risk was forecast well, but upside risk was underestimated by a factor of 3.5-7, because tail asymmetry estimated from past demand crashes carried over into a supply shock. In margining, this meant that short hedgers bore the breaches, and that among the EMIR tools only a stressed-observation weight stabilised margins, at a substantial cost."));
C.push(H2("Limitations and extensions"));
[
  "One-day forecasts are scaled by √2 for the margin horizon; simulation-based multi-day forecasts would capture volatility dynamics within the horizon.",
  "The analysis covers single-asset positions; portfolio margining across Brent, WTI and refined products would require multivariate (e.g. DCC or copula) models.",
  "Spot rather than futures prices are used (Section 7); applying the framework to ICE/NYMEX futures settlement data would give exact margin levels.",
  "The Hormuz window has 142 observations, so rejections rest on a small number of violations. The Kupiec p-values allow for this, but the evidence should be updated as the episode continues.",
].forEach(t => C.push(B(t)));

// References
C.push(H1("References"));
[
  "Acerbi, C., & Szekely, B. (2014). Backtesting expected shortfall. *Risk*, December 2014, 76-81.",
  "Artzner, P., Delbaen, F., Eber, J.-M., & Heath, D. (1999). Coherent measures of risk. *Mathematical Finance*, 9(3), 203-228.",
  "Barone-Adesi, G., Giannopoulos, K., & Vosper, L. (1999). VaR without correlations for portfolios of derivative securities. *Journal of Futures Markets*, 19(5), 583-602.",
  "Basel Committee on Banking Supervision (1996). *Supervisory framework for the use of \"backtesting\" in conjunction with the internal models approach to market risk capital requirements*. Bank for International Settlements.",
  "Basel Committee on Banking Supervision (2019). *Minimum capital requirements for market risk* (d457). Bank for International Settlements.",
  "BCBS, CPMI & IOSCO (2022). *Review of margining practices*. Bank for International Settlements.",
  "Bollerslev, T. (1986). Generalized autoregressive conditional heteroskedasticity. *Journal of Econometrics*, 31(3), 307-327.",
  "Christoffersen, P. F. (1998). Evaluating interval forecasts. *International Economic Review*, 39(4), 841-862.",
  "CPMI-IOSCO (2012). *Principles for financial market infrastructures*. Bank for International Settlements.",
  "Diebold, F. X., & Mariano, R. S. (1995). Comparing predictive accuracy. *Journal of Business & Economic Statistics*, 13(3), 253-263.",
  "Embrechts, P., Klüppelberg, C., & Mikosch, T. (1997). *Modelling Extremal Events for Insurance and Finance*. Springer.",
  "Engle, R. F., & Manganelli, S. (2004). CAViaR: Conditional autoregressive value at risk by regression quantiles. *Journal of Business & Economic Statistics*, 22(4), 367-381.",
  "European Commission (2013). Commission Delegated Regulation (EU) No 153/2013 supplementing Regulation (EU) No 648/2012 with regard to regulatory technical standards on requirements for central counterparties. *Official Journal of the European Union*, L 52, 41-74.",
  "Fissler, T., & Ziegel, J. F. (2016). Higher order elicitability and Osband's principle. *Annals of Statistics*, 44(4), 1680-1707.",
  "Giot, P., & Laurent, S. (2003). Market risk in commodity markets: A VaR approach. *Energy Economics*, 25(5), 435-457.",
  "Glosten, L. R., Jagannathan, R., & Runkle, D. E. (1993). On the relation between the expected value and the volatility of the nominal excess return on stocks. *Journal of Finance*, 48(5), 1779-1801.",
  "Hansen, B. E. (1994). Autoregressive conditional density estimation. *International Economic Review*, 35(3), 705-730.",
  "Hansen, P. R., Lunde, A., & Nason, J. M. (2011). The model confidence set. *Econometrica*, 79(2), 453-497.",
  "J.P. Morgan/Reuters (1996). *RiskMetrics - Technical Document* (4th ed.). New York.",
  "Kilian, L. (2009). Not all oil price shocks are alike: Disentangling demand and supply shocks in the crude oil market. *American Economic Review*, 99(3), 1053-1069.",
  "Kupiec, P. H. (1995). Techniques for verifying the accuracy of risk measurement models. *Journal of Derivatives*, 3(2), 73-84.",
  "Marimoutou, V., Raggad, B., & Trabelsi, A. (2009). Extreme value theory and value at risk: Application to oil market. *Energy Economics*, 31(4), 519-530.",
  "McNeil, A. J., & Frey, R. (2000). Estimation of tail-related risk measures for heteroscedastic financial time series: An extreme value approach. *Journal of Empirical Finance*, 7(3-4), 271-300.",
  "Murphy, D., Vasios, M., & Vause, N. (2014). An investigation into the procyclicality of risk-based initial margin models. *Bank of England Financial Stability Paper* No. 29.",
  "Newey, W. K., & West, K. D. (1987). A simple, positive semi-definite, heteroskedasticity and autocorrelation consistent covariance matrix. *Econometrica*, 55(3), 703-708.",
  "Patton, A. J., Ziegel, J. F., & Chen, R. (2019). Dynamic semiparametric models for expected shortfall (and Value-at-Risk). *Journal of Econometrics*, 211(2), 388-413.",
  "Sheppard, K. (2024). *arch: ARCH models and financial econometrics in Python* (software). https://github.com/bashtage/arch",
].forEach(t => C.push(new Paragraph({ children: runs(t), indent: { left: 420, hanging: 420 }, spacing: { after: 90 } })));
C.push(H2("Data and news sources"));
[
  "U.S. Energy Information Administration. Europe Brent Spot Price FOB (RBRTE) and Cushing, OK WTI Spot Price FOB (RWTC), daily. https://www.eia.gov/dnav/pet/pet_pri_spt_s1_d.htm - accessed via https://github.com/datasets/oil-prices, retrieved 25 September 2026.",
  "Cboe Global Markets. VIX Index daily history - accessed via https://github.com/datasets/finance-vix, retrieved 25 September 2026.",
  "Wikipedia. \"2026 Iran war fuel crisis\" and \"2026-2028 world oil market chronology\", accessed 25 September 2026.",
  "Al Jazeera (8 July 2026). Oil surges as US strikes Iran, reversing return to pre-war prices.",
  "Fortune (14 September 2026). Current price of oil as of September 14, 2026.",
].forEach(t => C.push(new Paragraph({ children: runs(t), indent: { left: 420, hanging: 420 }, spacing: { after: 90 } })));

// Appendix
C.push(H1("Appendix: Reproducibility"));
C.push(P("The accompanying package reproduces every number, table and figure in this paper:", { noIndent: true }));
[
  "**code/common.py**: paths, data download from the public mirrors (cached in data/raw), plotting style.",
  "**code/01_data.py**: cleaning, returns, descriptive statistics, stylised-fact tests, Figures 3.1-3.3.",
  "**code/02_forecasts.py [Brent|WTI]**: rolling estimation and VaR/ES forecasts for the six models (about 1 minute per series).",
  "**code/03_backtest.py**: coverage, ES and DQ tests; FZ0/tick losses; Diebold-Mariano; model confidence set; crisis windows; Figures 5.1-5.3.",
  "**code/04_margin.py**: margin model, EMIR APC tools, procyclicity metrics, Figures 6.1-6.2.",
  "**code/05_build_tables.py** and **code/make_paper.js**: format the tables and build this document.",
  "**data/processed/**: prices, returns, all daily forecasts, rolling parameters, loss series.",
  "**output/tables/**: every result table in CSV form.",
].forEach(t => C.push(B(t)));
C.push(P("Environment: Python 3.11 with pandas, numpy, scipy, statsmodels, arch 8.0 and matplotlib; Node.js with docx for the document. Run `python code/01_data.py`, `python code/02_forecasts.py Brent`, `python code/02_forecasts.py WTI`, `python code/03_backtest.py`, `python code/04_margin.py`, `python code/05_build_tables.py`, then `node code/make_paper.js`."));

// ---------- document ----------
const doc = new Document({
  creator: "Author", title: TITLE,
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 30, bold: true, font: FONT }, paragraph: { spacing: { before: 240, after: 200 }, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 25, bold: true, font: FONT }, paragraph: { spacing: { before: 220, after: 110 }, outlineLevel: 1, keepNext: true } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 22, bold: true, italics: true, font: FONT }, paragraph: { spacing: { before: 160, after: 80 }, outlineLevel: 2, keepNext: true } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size: 18 })] })] }) },
    children: C,
  }],
});
Packer.toBuffer(doc).then(b => {
  const f = path.join(OUT, "QFE_Oil_TailRisk_Margining_2026.docx");
  fs.writeFileSync(f, b); console.log("wrote", f);
});
