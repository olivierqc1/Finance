import yfinance as yf, json
print(yf.__version__)
for t in ["TMUS","OXY","INTU","TFII.TO","SGO.PA","XOM","ENB.TO","VITL-UN.TO","SHOP.TO","BMY"]:
    k=yf.Ticker(t)
    try:
        s=k.sustainability; print(t, None if s is None else s.to_dict() if len(str(s.to_dict()))<900 else str(s.to_dict())[:900])
    except Exception as e: print(t,"ERR",type(e).__name__,str(e)[:150])
    try:
        i=k.info; print("  gouv", {x:i.get(x) for x in("industry","industryKey","auditRisk","boardRisk","compensationRisk","shareHolderRightsRisk","overallRisk","governanceEpochDate")})
    except Exception as e: print("  info ERR",e)
import requests
for u in ["https://query2.finance.yahoo.com/v1/finance/esgChart?symbol=TMUS"]:
    try: r=requests.get(u,headers={"User-Agent":"Mozilla/5.0"},timeout=20); print(r.status_code,r.text[:300], r.text[-300:])
    except Exception as e: print(e)
for t in ["XESG.TO","XSUS.TO","XSEA.TO","XSEM.TO","XDSR.TO","ESGY.TO","ESGA.TO","ESGE.TO","ESGG.TO","XCLN.TO","XCSR.TO","XUSR.TO","XGGB.TO","ZGRN.TO","XSTB.TO","VEQT.TO","XESG.NE","ESG.TO","ESGC.TO","XDSR.NE","GEQT.TO","GGRO.TO","GBAL.TO"]:
    try:
        h=yf.Ticker(t).history(period="5y",interval="1wk"); i=yf.Ticker(t).info; print(t,len(h),i.get("longName"),i.get("totalAssets"))
    except Exception as e: print(t,"ERR",str(e)[:80])
