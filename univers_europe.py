"""
Univers européen du Radar : grandes capitalisations des principaux indices, regroupées par pays.

Couvre l'IBEX 35 en entier, le DAX 40, le CAC 40, l'Euro Stoxx 50, et les plus grosses valeurs
du Stoxx 600 (Royaume-Uni, Suisse, Pays-Bas, Italie, pays nordiques). La liste complète du
Stoxx 600 n'est pas publiée gratuitement : ces ~250 titres en représentent la majeure partie.
Tickers au format Yahoo Finance (.MC Madrid, .DE Xetra, .PA Paris, .AS Amsterdam, .MI Milan,
.SW Zurich, .L Londres, .CO Copenhague, .ST Stockholm, .HE Helsinki, .BR Bruxelles).
Liste à revoir une fois par an (changements de composition). Ce module ne s'exécute pas seul.
"""

# Pays -> (FNB du pays coté à New York, utilisé comme repère du groupe ; tickers)
PAYS_EUROPE = {
    "Espagne": ("EWP", [
        "SAN.MC", "BBVA.MC", "ITX.MC", "IBE.MC", "CABK.MC", "AENA.MC", "FER.MC", "AMS.MC", "TEF.MC",
        "REP.MC", "CLNX.MC", "SAB.MC", "BKT.MC", "UNI.MC", "ELE.MC", "NTGY.MC", "RED.MC", "ENG.MC",
        "ACS.MC", "IAG.MC", "MAP.MC", "GRF.MC", "ACX.MC", "ANA.MC", "ANE.MC", "COL.MC", "FDR.MC",
        "IDR.MC", "LOG.MC", "MRL.MC", "MTS.MC", "PUIG.MC", "ROVI.MC", "SCYR.MC", "SLR.MC"]),
    "Allemagne": ("EWG", [
        "SAP.DE", "SIE.DE", "ALV.DE", "DTE.DE", "MUV2.DE", "RHM.DE", "ENR.DE", "DB1.DE", "IFX.DE",
        "MBG.DE", "BMW.DE", "BAS.DE", "BAYN.DE", "ADS.DE", "DBK.DE", "CBK.DE", "EOAN.DE", "RWE.DE",
        "VOW3.DE", "DHL.DE", "HEI.DE", "HNR1.DE", "MRK.DE", "BEI.DE", "HEN3.DE", "VNA.DE", "SHL.DE",
        "MTX.DE", "CON.DE", "P911.DE", "PAH3.DE", "QIA.DE", "SY1.DE", "ZAL.DE", "FRE.DE", "G1A.DE",
        "SRT3.DE", "BNR.DE", "DTG.DE"]),
    "France": ("EWQ", [
        "MC.PA", "OR.PA", "RMS.PA", "TTE.PA", "SAN.PA", "AIR.PA", "SU.PA", "AI.PA", "BNP.PA", "CS.PA",
        "SAF.PA", "EL.PA", "DG.PA", "KER.PA", "RI.PA", "BN.PA", "GLE.PA", "ACA.PA", "ENGI.PA",
        "ORA.PA", "CAP.PA", "SGO.PA", "LR.PA", "VIE.PA", "HO.PA", "ML.PA", "PUB.PA", "DSY.PA",
        "STLAP.PA", "EN.PA", "AC.PA", "ERF.PA", "TEP.PA", "URW.PA", "STMPA.PA", "BVI.PA", "EDEN.PA",
        "RNO.PA"]),
    "Italie": ("EWI", [
        "ISP.MI", "UCG.MI", "ENEL.MI", "ENI.MI", "RACE.MI", "G.MI", "PRY.MI", "MONC.MI", "LDO.MI",
        "MB.MI", "BAMI.MI", "SRG.MI", "TRN.MI", "CPR.MI", "STMMI.MI"]),
    "Pays-Bas et Belgique": ("EWN", [
        "ASML.AS", "PRX.AS", "INGA.AS", "AD.AS", "HEIA.AS", "PHIA.AS", "WKL.AS", "ADYEN.AS",
        "UMG.AS", "ABN.AS", "NN.AS", "ASM.AS", "BESI.AS", "KPN.AS", "MT.AS", "ABI.BR", "KBC.BR",
        "UCB.BR"]),
    "Suisse": ("EWL", [
        "NESN.SW", "NOVN.SW", "ROG.SW", "UBSG.SW", "ZURN.SW", "ABBN.SW", "CFR.SW", "LONN.SW",
        "SIKA.SW", "GIVN.SW", "HOLN.SW", "ALC.SW", "SREN.SW", "PGHN.SW", "SCMN.SW", "GEBN.SW"]),
    "Royaume-Uni": ("EWU", [
        "AZN.L", "SHEL.L", "HSBA.L", "ULVR.L", "BP.L", "RIO.L", "GSK.L", "REL.L", "BATS.L", "LSEG.L",
        "DGE.L", "RR.L", "BARC.L", "LLOY.L", "NWG.L", "BA.L", "GLEN.L", "AAL.L", "NG.L", "CPG.L",
        "PRU.L", "TSCO.L", "VOD.L", "EXPN.L", "HLN.L", "III.L", "AHT.L", "IMB.L", "LGEN.L", "SSE.L"]),
    "Pays nordiques": ("EDEN", [
        "NOVO-B.CO", "DSV.CO", "ORSTED.CO", "MAERSK-B.CO", "VWS.CO", "CARL-B.CO", "VOLV-B.ST",
        "ATCO-A.ST", "INVE-B.ST", "ERIC-B.ST", "HM-B.ST", "SEB-A.ST", "NDA-FI.HE", "NOKIA.HE",
        "KNEBV.HE", "SAMPO.HE"]),
}

REF_EUROPE = "VGK"  # FTSE Developed Europe : repère pour juger un pays « délaissé »

# Membres approximatifs de l'Euro Stoxx 50 (pour le filtre d'indice de la page).
EURO_STOXX_50 = {
    "ADS.DE", "ABI.BR", "AD.AS", "ADYEN.AS", "AI.PA", "AIR.PA", "ALV.DE", "ASML.AS", "CS.PA",
    "BAS.DE", "BAYN.DE", "BBVA.MC", "SAN.MC", "BMW.DE", "BNP.PA", "DB1.DE", "DHL.DE", "DTE.DE",
    "ENEL.MI", "ENI.MI", "EL.PA", "RACE.MI", "IBE.MC", "ITX.MC", "IFX.DE", "INGA.AS", "ISP.MI",
    "OR.PA", "MC.PA", "MBG.DE", "MUV2.DE", "NDA-FI.HE", "PRX.AS", "RMS.PA", "RHM.DE", "SAF.PA",
    "SAN.PA", "SAP.DE", "SU.PA", "SIE.DE", "ENR.DE", "TTE.PA", "UCG.MI", "DG.PA", "VOW3.DE",
    "WKL.AS", "KER.PA", "ARGX.BR", "DBK.DE", "UMG.AS"}

CAC_40 = set(PAYS_EUROPE["France"][1]) | {"MT.AS"}


def indices_du_titre(tk: str) -> str:
    """Indices dont fait partie le titre, séparés par des virgules (IBEX 35, DAX, CAC 40, ES50)."""
    l = []
    if tk.endswith(".MC"):
        l.append("IBEX 35")
    if tk.endswith(".DE"):
        l.append("DAX")
    if tk in CAC_40:
        l.append("CAC 40")
    if tk in EURO_STOXX_50:
        l.append("Euro Stoxx 50")
    return ", ".join(l)
