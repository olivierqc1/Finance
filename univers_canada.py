"""
Univers canadien : grandes capitalisations du S&P/TSX (≈ 80 titres), tickers Yahoo Finance (.TO).

Olivier évite New York (frais de change) : ces actions, achetables en CAD sur Wealthsimple, sont évaluées
par valorisation.py et proposées dans l'onglet Économétrie. FPI exclues (le P/E et le DCF n'y ont pas de sens).
Liste à revoir une fois par an ; un ticker introuvable est ignoré. Ce module ne s'exécute pas seul.
"""
import pandas as pd

TITRES_CANADA = {
    "Financières": {
        "RY.TO": "Banque Royale", "TD.TO": "Banque TD", "BMO.TO": "Banque de Montréal", "BNS.TO": "Banque Scotia",
        "CM.TO": "CIBC", "NA.TO": "Banque Nationale", "MFC.TO": "Manuvie", "SLF.TO": "Sun Life", "GWO.TO": "Great-West Lifeco",
        "IFC.TO": "Intact", "FFH.TO": "Fairfax Financial", "POW.TO": "Power Corporation", "IAG.TO": "iA Groupe financier",
        "BN.TO": "Brookfield Corp.", "BAM.TO": "Brookfield Asset Mgmt", "EQB.TO": "EQB", "X.TO": "Groupe TMX", "DFY.TO": "Definity"},
    "Énergie": {
        "ENB.TO": "Enbridge", "CNQ.TO": "Canadian Natural", "SU.TO": "Suncor", "TRP.TO": "TC Énergie", "IMO.TO": "Impériale",
        "CVE.TO": "Cenovus", "PPL.TO": "Pembina", "TOU.TO": "Tourmaline", "ARX.TO": "ARC Resources", "KEY.TO": "Keyera",
        "WCP.TO": "Whitecap", "CCO.TO": "Cameco"},
    "Matériaux": {
        "AEM.TO": "Agnico Eagle", "ABX.TO": "Barrick", "WPM.TO": "Wheaton", "FNV.TO": "Franco-Nevada", "K.TO": "Kinross",
        "NTR.TO": "Nutrien", "TECK-B.TO": "Teck", "FM.TO": "First Quantum", "CCL-B.TO": "CCL Industries", "WFG.TO": "West Fraser",
        # autres producteurs d'or : sans eux, trop peu de vrais comparables pour Kinross, Barrick ou Agnico
        "AGI.TO": "Alamos Gold", "LUG.TO": "Lundin Gold", "EQX.TO": "Equinox Gold", "IMG.TO": "IAMGOLD", "BTO.TO": "B2Gold", "EDV.TO": "Endeavour Mining"},
    "Industrie": {
        "CNR.TO": "Canadien National", "CP.TO": "Canadien Pacifique KC", "WCN.TO": "Waste Connections", "TRI.TO": "Thomson Reuters",
        "WSP.TO": "WSP", "STN.TO": "Stantec", "TFII.TO": "TFI International", "TIH.TO": "Toromont", "CAE.TO": "CAE",
        "AC.TO": "Air Canada", "BBD-B.TO": "Bombardier", "ATRL.TO": "AtkinsRéalis", "FTT.TO": "Finning", "GFL.TO": "GFL",
        "RBA.TO": "RB Global", "EFN.TO": "Element Fleet"},
    "Techno": {
        "SHOP.TO": "Shopify", "CSU.TO": "Constellation Software", "GIB-A.TO": "CGI Inc. (symbole GIB.A)", "OTEX.TO": "OpenText",
        "DSG.TO": "Descartes", "CLS.TO": "Celestica", "KXS.TO": "Kinaxis"},
    "Conso. de base": {
        "ATD.TO": "Couche-Tard", "L.TO": "Loblaw", "WN.TO": "George Weston", "MRU.TO": "Metro", "EMP-A.TO": "Empire",
        "SAP.TO": "Saputo", "PBH.TO": "Premium Brands"},
    "Conso. discr.": {
        "DOL.TO": "Dollarama", "QSR.TO": "Restaurant Brands", "MG.TO": "Magna", "CTC-A.TO": "Canadian Tire",
        "GIL.TO": "Gildan", "DOO.TO": "BRP", "LNR.TO": "Linamar"},
    "Serv. publics": {
        "FTS.TO": "Fortis", "EMA.TO": "Emera", "H.TO": "Hydro One", "CU.TO": "Canadian Utilities", "AQN.TO": "Algonquin",
        "CPX.TO": "Capital Power", "ACO-X.TO": "ATCO", "NPI.TO": "Northland Power"},
    "Communication": {
        "BCE.TO": "BCE", "T.TO": "Telus", "RCI-B.TO": "Rogers", "QBR-B.TO": "Québecor"},
}


def univers_canada() -> pd.DataFrame:
    return pd.DataFrame([{"ticker": tk, "nom": nom, "groupe": s, "etf_groupe": "XIC.TO"}
                         for s, d in TITRES_CANADA.items() for tk, nom in d.items()])
