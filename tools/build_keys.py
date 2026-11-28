"""Compute every Excel and regression answer key from the course data files.

Usage: python tools/build_keys.py <materials dir> <output js file>

Nothing in the question bank is typed in by hand: each `key` a question
refers to is computed here from the same file the student downloads, and the
official PwC answers that ship with the course are asserted as a self-check.
"""
import json
import os
import re
import sys

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf

K = {}


def r2(x):
    return round(float(x), 2)


def nyc(materials):
    p = os.path.join(materials, "1. Excel Part 1", "PWC Excel Assignment", "NYC_Film_Permits.txt")
    df = pd.read_csv(p, dtype={"ZipCode": str})
    for c in ["StartDateTime", "EndDateTime", "EnteredOn"]:
        df[c] = pd.to_datetime(df[c], format="%m/%d/%Y %H:%M")
    K["nyc_rows"] = len(df)
    K["nyc_cols"] = df.shape[1]
    K["nyc_zip_missing"] = int(df.ZipCode.isna().sum())
    z = df.ZipCode.dropna()
    K["nyc_zip_invalid"] = int((~z.str.fullmatch(r"\d{5}")).sum())
    K["nyc_const_col"] = [c for c in df.columns if df[c].nunique() == 1][0]
    K["nyc_oldest"] = df.EnteredOn.min().strftime("%Y-%m-%d")
    K["nyc_newest"] = df.EnteredOn.max().strftime("%Y-%m-%d")
    K["nyc_event_types"] = int(df.EventType.nunique())
    K["nyc_top_event"] = df.EventType.value_counts().idxmax()
    s = df[df.EventType == "Shooting Permit"].copy()
    K["nyc_shooting"] = len(s)
    K["nyc_top_category"] = s.Category.value_counts().idxmax()
    K["nyc_student"] = int((s.Category == "Student").sum())
    K["nyc_multi_cb"] = round(float(s["CommunityBoard(s)"].astype(str).str.contains(",").mean()) * 100, 2)
    s["yr"] = s.StartDateTime.dt.year
    ct = pd.crosstab(s.yr, s.Borough)
    K["nyc_brooklyn_year"] = int(ct[ct.Brooklyn > ct.Manhattan].index.min())
    man = s[s.Borough == "Manhattan"]
    K["nyc_broadway"] = int(round(float(man.ParkingHeld.str.contains("BROADWAY", case=False).mean()) * 100))
    foreign = s[s.Country != "United States of America"]
    K["nyc_foreign"] = int((foreign.EnteredOn.dt.year >= 2013).sum())
    dur_h = (s.EndDateTime - s.StartDateTime).dt.total_seconds() / 3600
    K["nyc_avg_duration"] = round(float(dur_h.mean()) * 2) / 2
    K["nyc_shortest"] = int(round(float(dur_h.min()) * 60))
    lead = (s.StartDateTime - s.EnteredOn).dt.total_seconds() / 86400
    K["nyc_lead"] = int(round(float(lead.mean())))
    K["nyc_dow"] = s.StartDateTime.dt.day_name().value_counts().idxmax()
    sd, ed = s.StartDateTime.dt.normalize(), s.EndDateTime.dt.normalize()
    K["nyc_friday"] = round(float((((4 - sd.dt.weekday) % 7) <= (ed - sd).dt.days).mean()) * 100, 2)
    # variants on the same skills
    K["nyc_queens_tv"] = int(((s.Borough == "Queens") & (s.Category == "Television")).sum())
    film = s[s.Category == "Film"]
    K["nyc_film_brooklyn_share"] = round(float((film.Borough == "Brooklyn").mean()) * 100, 2)
    K["nyc_2015"] = int((s.yr == 2015).sum())
    K["nyc_top_zip"] = s.ZipCode.value_counts().idxmax()
    K["nyc_theater_dur"] = round(float(dur_h[s.Category == "Theater"].mean()), 1)
    K["nyc_busiest_month"] = int(s.StartDateTime.dt.month.value_counts().idxmax())
    K["nyc_rigging_manhattan"] = int(((df.EventType == "Rigging Permit") & (df.Borough == "Manhattan")).sum())
    K["nyc_top_subcategory"] = s[s.Category == "Television"].SubCategoryName.value_counts().idxmax()
    # the answers PwC supplied with the assignment
    official = dict(nyc_rows=33502, nyc_cols=14, nyc_zip_missing=11, nyc_zip_invalid=2, nyc_const_col="EventAgency",
                    nyc_event_types=4, nyc_top_event="Shooting Permit", nyc_top_category="Television", nyc_student=193,
                    nyc_multi_cb=7.84, nyc_brooklyn_year=2017, nyc_broadway=20, nyc_foreign=7, nyc_avg_duration=17,
                    nyc_shortest=1, nyc_lead=5, nyc_dow="Thursday", nyc_friday=23.65,
                    nyc_oldest="2011-12-07", nyc_newest="2018-02-09")
    for k, v in official.items():
        assert K[k] == v, (k, K[k], v)


def money(s):
    """Parse the messy amounts of ETL case 1 into dollars."""
    if s is None:
        return 0.0
    t = str(s).strip()
    if t in ("", "-", "nan"):
        return 0.0
    neg = t.startswith("(") or t.startswith("-")
    t = t.strip("()-").replace(",", "").strip()
    mult = 1
    if t.endswith("M"):
        mult, t = 1_000_000, t[:-1]
    elif t.endswith("K"):
        mult, t = 1_000, t[:-1]
    v = float(t.strip()) * mult
    return -v if neg else v


def etl1(materials):
    import csv
    p = os.path.join(materials, "1. Excel part 2", "ETL Assignment", "data", "case 1", "Analytics_mindset_case_studies_ETL_Case1.csv")
    rows = []
    with open(p, newline="", encoding="utf-8-sig") as f:
        rd = csv.reader(f)
        next(rd)
        for r in rd:
            if r[0] == "AAPL":
                K["etl1_apple_fields"] = len(r)
            if len(r) == 9:  # the unquoted comma in "Apple, Inc." shifts the row
                r = [r[0], r[1] + "," + r[2]] + r[3:]
            assert len(r) == 8, r
            rows.append(dict(ticker=r[0].replace(" ", ""), name=r[1], year=int(r[2]), cash=money(r[3]), ar=money(r[4]), inv=money(r[5])))
    d = pd.DataFrame(rows)
    K["etl1_rows_raw"] = len(d)
    K["etl1_dupes"] = int(d.duplicated().sum())
    d = d.drop_duplicates()
    K["etl1_apple_cash_2018"] = float(d[(d.name == "Apple, Inc.") & (d.year == 2018)].cash.iloc[0])
    K["etl1_ar_2018"] = float(d[d.year == 2018].ar.sum())
    K["etl1_missing_ticker"] = int((d.ticker == "").sum())
    K["etl1_cash_aehr_2017"] = float(d[(d.ticker == "AEHR") & (d.year == 2017)].cash.iloc[0])


def etl23(materials):
    e = os.path.join(materials, "1. Excel part 2", "ETL Assignment", "data")
    c2 = pd.read_excel(os.path.join(e, "case 2", "Analytics_mindset_case_studies_ETL_Case2_Excel.xlsx"), sheet_name="Case 2")
    x = c2.EmployeeCode.str.extract(r"^([A-Z]{3})(\d+)-(\d+)([A-Za-z]+)$")
    assert not x.isna().any().any()
    K["etl2_rows"] = len(c2)
    K["etl2_usa"] = int((x[0] == "USA").sum())
    K["etl2_weekly"] = int((x[3] == "W").sum())
    lp = x[0] + "-" + x[2]
    K["etl2_usa12"] = int((lp == "USA-12").sum())
    K["etl2_distinct_lp"] = int(lp.nunique())
    K["etl2_ger_monthly"] = int(((x[0] == "GER") & (x[3] == "M")).sum())
    K["etl2_max_empid"] = int(x[1].astype(int).max())
    c3 = pd.read_excel(os.path.join(e, "case 3", "Analytics_mindset_case_studies_ETL_Case3_Excel.xlsx"), sheet_name="Case 3 data")
    y = c3.EmployeeCode.str.extract(r"^([A-Za-z]+)(\d+)-(\d+)([A-Za-z]+)$")
    assert not y.isna().any().any()
    K["etl3_monthly"] = int(y[3].isin(["M", "Mo"]).sum())
    K["etl3_japan"] = int((y[0] == "Japan").sum())
    K["etl3_plant15"] = int((y[2] == "15").sum())
    K["etl3_us15"] = int(((y[0] + "-" + y[2]) == "US-15").sum())
    K["etl3_mo_spelling"] = int((y[3] == "Mo").sum())


def etl4(materials):
    f = os.path.join(materials, "1. Excel part 2", "ETL Assignment", "data", "case 4", "Analytics_mindset_case_studies_ETL_Case4_Excel.xlsx")
    je = pd.read_excel(f, sheet_name="JELineItems")
    bu = pd.read_excel(f, sheet_name="BusinessUnits")
    coa = pd.read_excel(f, sheet_name="ChartOfAccounts")
    pi = pd.read_excel(f, sheet_name="PreparerInfo")
    so = pd.read_excel(f, sheet_name="Source").dropna().drop_duplicates()
    j = (je.merge(bu, on="BusinessUnitID", how="left").merge(coa, on="GLAccountNumber", how="left")
         .merge(pi, on=["PreparerID", "BusinessUnitID"], how="left").merge(so, on="SourceID", how="left"))
    assert len(j) == len(je)
    K["etl4_rows"] = len(je)
    K["etl4_entries"] = int(je.JENumber.nunique())
    K["etl4_food_service"] = int((j.BusinessUnit == "FOOD SERVICE").sum())
    K["etl4_purchase_card"] = int((j.Source == "PURCHASE CARD").sum())
    K["etl4_revenue_amount"] = r2(j[j.AccountType == "Revenue"].Amount.sum())
    K["etl4_slater"] = int(j.PreparerName.fillna("").str.startswith("Carolyn Slater").sum())
    K["etl4_missing_preparer"] = int(j.PreparerName.isna().sum())
    K["etl4_payroll_expense"] = r2(j[j.AccountClass == "Payroll Expense"].Amount.sum())
    K["etl4_balance"] = r2(je.Amount.sum())
    K["etl4_hotel_debits"] = r2(j[j.BusinessUnit == "HOTEL"].Debit.sum())
    K["etl4_expense_lines"] = int((j.AccountType == "Expenses").sum())


def integrateco(materials):
    ic = os.path.join(materials, "1. Excel part 3", "IntegrateCo Assignment")
    a = pd.read_csv(os.path.join(ic, "Analytics_mindset_case_studies_IntegrateCo_2015payroll.csv"), sep="|", dtype={"Job": str})
    b = pd.read_csv(os.path.join(ic, "Analytics_mindset_case_studies_IntegrateCo_2016payroll.csv"), sep="|", dtype={"Project": str})
    loc = pd.read_csv(os.path.join(ic, "Analytics_mindset_case_studies_IntegrateCo_locations.csv"), sep="|")

    def code(s):
        return re.match(r"^\d{2}[A-Za-z]?(\d{3})", str(s)).group(1)

    a["jc"], b["jc"] = a.Job.map(code), b.Project.map(code)
    a["gross"], a["hrs"] = a.Reg_Pay + a.OT_Pay, a.Reg_Hrs + a.OT_Hrs
    b["hrs"] = b.Hours + b.OT_Hours
    K["ic_rows_2015"], K["ic_rows_2016"] = len(a), len(b)
    K["ic_gross_2015"] = r2(a.gross.sum())
    K["ic_gross_2016"] = r2(b.Gross_Wages.sum())
    K["ic_diff"] = r2(b.Gross_Wages.sum() - a.gross.sum())
    assert abs(K["ic_diff"] - 266000) < 500  # "approximately $266,000" in the case text
    K["ic_rows_jc005_2015"] = int((a.jc == "005").sum())
    K["ic_jc006_gross_2015"] = r2(a[a.jc == "006"].gross.sum())
    g15, g16 = a.groupby("jc").gross.sum(), b.groupby("jc").Gross_Wages.sum()
    diff = g16.sub(g15, fill_value=0)
    K["ic_biggest_increase_code"] = diff.idxmax()
    K["ic_biggest_increase_amount"] = r2(diff.max())
    both = [c for c in g15.index if c in g16.index and g15[c] > 0]
    K["ic_biggest_increase_existing"] = diff[both].idxmax()
    valid = {f"{i:03d}" for i in range(1, 13)}
    bad = sorted(set(a.jc) - valid)
    assert len(bad) == 1
    K["ic_invalid_code"] = bad[0]
    ph = b[b.Employee_Number.isna()]
    K["ic_phantom_count"] = len(ph)
    K["ic_phantom_wages"] = r2(ph.Gross_Wages.sum())
    K["ic_total_cost_2016"] = r2(b[["Gross_Wages", "SocSec_Medicare", "FUTA", "SUTA", "Work_Comp"]].sum().sum())
    ot = a.groupby(["First_Name", "Last_Name"])[["OT_Hrs", "OT_Pay"]].sum().sort_values("OT_Pay", ascending=False)
    K["ic_top_ot_name"] = " ".join(ot.index[0])
    K["ic_top_ot_pay"] = r2(ot.OT_Pay.iloc[0])
    K["ic_ot_employees"] = int((ot.OT_Hrs > 0).sum())
    K["ic_top_ot_jobcode"] = a.groupby("jc").OT_Pay.sum().idxmax()
    a["m"] = pd.to_datetime(a.Pay_Date, format="%m/%d/%Y").dt.month
    mm = a.groupby("m").gross.sum()
    K["ic_top_month"] = int(mm.idxmax())
    K["ic_top_month_over_avg"] = r2(mm.max() - mm.mean())
    pp = a.groupby(["First_Name", "Last_Name", "Pay_Date"])[["Reg_Hrs", "OT_Hrs"]].sum()
    K["ic_ot_under_40"] = int(((pp.Reg_Hrs < 40) & (pp.OT_Hrs > 0)).sum())
    lb = b.merge(loc, on="Employee_Name", how="left")
    by = lb.groupby("Location")[["hrs", "Gross_Wages"]].sum()
    K["ic_loc2_rate_2016"] = r2(by.Gross_Wages[2.0] / by.hrs[2.0])
    K["ic_loc1_rate_2016"] = r2(by.Gross_Wages[1.0] / by.hrs[1.0])
    K["ic_jc005_rate_2016"] = r2(g16["005"] / b[b.jc == "005"].hrs.sum())
    K["ic_employees_2015"] = int(a.Emp_No.nunique())
    K["ic_pred_2017_jc006"] = r2(g16["006"] / g15["006"] * g16["006"])


def regression(materials):
    f = os.path.join(materials, "1. Excel part 4", "Regression Assignment", "Restaurant", "data.xlsm")
    s = pd.read_excel(f, sheet_name="salesData")
    w = pd.read_excel(f, sheet_name="weatherData")
    g = pd.read_excel(f, sheet_name="gameData")
    d = s.groupby("date")[["netTotal", "netTotal_364", "netTotal_28", "netTotal_7"]].sum().reset_index()
    d = d.merge(w, on="date", how="left").merge(g[["date", "homeGame", "gameDay"]], on="date", how="left")
    d[["homeGame", "gameDay"]] = d[["homeGame", "gameDay"]].fillna(0)
    K["reg_days"] = len(d)
    K["reg_last_day"] = d.date.max().strftime("%Y-%m-%d")
    K["reg_last_day_sales"] = float(d.netTotal.iloc[-1])
    K["reg_sales_sep8"] = float(d[d.date == "2018-09-08"].netTotal.iloc[0])
    K["reg_game_days"] = int(d.gameDay.sum())
    K["reg_mean_sales"] = r2(d.netTotal.mean())
    labels = {"Intercept": "Intercept", "netTotal_364:gameDay": "netTotal_364 x gameDay"}
    specs = {
        "tmax": ("netTotal ~ tmax", "Daily net sales ($) explained by the day's maximum temperature (tmax, in Fahrenheit)."),
        "game": ("netTotal ~ gameDay", "Daily net sales ($) explained by gameDay (1 = a university football game that day, 0 = no game)."),
        "home": ("netTotal ~ homeGame", "Daily net sales ($) explained by homeGame (1 = a home game that day, 0 = any other day)."),
        "interact": ("netTotal ~ netTotal_364 * gameDay", "Daily net sales ($) explained by net sales 364 days earlier (netTotal_364), gameDay and their interaction."),
        "lag7": ("netTotal ~ netTotal_7", "Daily net sales ($) explained by net sales 7 days earlier (netTotal_7)."),
        "lag364": ("netTotal ~ netTotal_364", "Daily net sales ($) explained by net sales 364 days earlier (netTotal_364)."),
        "multi": ("netTotal ~ tmax + prcp + gameDay", "Daily net sales ($) explained by maximum temperature (tmax, Fahrenheit), precipitation (prcp, inches) and gameDay."),
        "combo": ("netTotal ~ netTotal_7 + netTotal_364 + gameDay", "Daily net sales ($) explained by net sales 7 days earlier, net sales 364 days earlier and gameDay."),
    }
    models = {}
    for mid, (formula, desc) in specs.items():
        m = smf.ols(formula, d).fit()
        rows = [dict(term=labels.get(t, t), coef=round(float(m.params[t]), 4), se=round(float(m.bse[t]), 4),
                     t=round(float(m.tvalues[t]), 2), p=round(float(m.pvalues[t]), 4)) for t in m.params.index]
        models[mid] = dict(desc=desc, n=int(m.nobs), r2=round(float(m.rsquared), 4), adjr2=round(float(m.rsquared_adj), 4),
                           se=round(float(np.sqrt(m.scale)), 2), rows=rows)
    K["models"] = models

    def c(mid, term):
        return next(r["coef"] for r in models[mid]["rows"] if r["term"] == term)

    # predictions use the rounded coefficients shown to the student
    K["pred_tmax_80"] = r2(c("tmax", "Intercept") + c("tmax", "tmax") * 80)
    K["pred_tmax_diff30"] = r2(c("tmax", "tmax") * 30)
    K["pred_game_day"] = r2(c("game", "Intercept") + c("game", "gameDay"))
    K["pred_home_game"] = r2(c("home", "Intercept") + c("home", "homeGame"))
    K["pred_interact"] = r2(c("interact", "Intercept") + c("interact", "netTotal_364") * 4000 + c("interact", "gameDay")
                            + c("interact", "netTotal_364 x gameDay") * 4000)
    K["pred_lag7"] = r2(c("lag7", "Intercept") + c("lag7", "netTotal_7") * K["reg_last_day_sales"])
    K["pred_multi"] = r2(c("multi", "Intercept") + c("multi", "tmax") * 70 + c("multi", "gameDay"))
    K["pred_combo"] = r2(c("combo", "Intercept") + c("combo", "netTotal_7") * 3000 + c("combo", "netTotal_364") * 3500)
    K["slope_game_interact"] = round(c("interact", "netTotal_364") + c("interact", "netTotal_364 x gameDay"), 4)
    K["reg_slope_tmax"] = c("tmax", "tmax")
    K["reg_intercept_game"] = c("game", "Intercept")
    K["reg_r2_lag364"] = models["lag364"]["r2"]


def main():
    materials, out = sys.argv[1], sys.argv[2]
    nyc(materials)
    etl1(materials)
    etl23(materials)
    etl4(materials)
    integrateco(materials)
    regression(materials)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generated by tools/build_keys.py from the course data files. Do not edit by hand.\n")
        f.write("export const KEYS = " + json.dumps(K, indent=1, ensure_ascii=False) + ";\n")
    for k, v in K.items():
        if k != "models":
            print(f"{k}: {v}")


if __name__ == "__main__":
    main()
