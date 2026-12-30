"""
Univers canadien : tout le S&P/TSX composé (≈ 215 titres, composition d'avril 2026 + révision de décembre 2026), tickers Yahoo (.TO, FPI en -UN.TO).

Olivier évite New York (frais de change) : ces actions, achetables en CAD sur Wealthsimple, sont évaluées
par valorisation.py et proposées dans l'onglet Économétrie. Les FPI sont comparées sur le cours / cash (industrie.py), pas sur le P/E.
Hors indice (petites sociétés, TSX-V) : pas évaluées, trop peu de données et d'analystes.
Liste à revoir deux fois par an ; un ticker introuvable est ignoré. Ce module ne s'exécute pas seul.
"""
import pandas as pd

TITRES_CANADA = {
    "Financières": {
        "RY.TO": "Banque Royale", "TD.TO": "Banque TD", "BMO.TO": "Banque de Montréal", "BNS.TO": "Banque Scotia",
        "CM.TO": "CIBC", "NA.TO": "Banque Nationale", "MFC.TO": "Manuvie", "SLF.TO": "Sun Life", "GWO.TO": "Great-West Lifeco",
        "IFC.TO": "Intact", "FFH.TO": "Fairfax Financial", "POW.TO": "Power Corporation", "IAG.TO": "iA Groupe financier",
        "BN.TO": "Brookfield Corp.", "BAM.TO": "Brookfield Asset Mgmt", "EQB.TO": "EQB", "X.TO": "Groupe TMX", "DFY.TO": "Definity",
        "GSY.TO": "goeasy", "IGM.TO": "Financière IGM", "LB.TO": "Banque Laurentienne", "ONEX.TO": "Onex", "SII.TO": "Sprott", "TSU.TO": "Trisura"},
    "Énergie": {
        "ENB.TO": "Enbridge", "CNQ.TO": "Canadian Natural", "SU.TO": "Suncor", "TRP.TO": "TC Énergie", "IMO.TO": "Impériale",
        "CVE.TO": "Cenovus", "PPL.TO": "Pembina", "TOU.TO": "Tourmaline", "ARX.TO": "ARC Resources", "KEY.TO": "Keyera",
        "WCP.TO": "Whitecap", "CCO.TO": "Cameco",
        "AAV.TO": "Advantage Energy", "ALA.TO": "AltaGas", "ATH.TO": "Athabasca Oil", "BTE.TO": "Baytex", "BIR.TO": "Birchcliff",
        "CEU.TO": "CES Energy", "DML.TO": "Denison Mines", "EFR.TO": "Energy Fuels", "EFX.TO": "Enerflex", "FRU.TO": "Freehold Royalties",
        "GEI.TO": "Gibson Energy", "HWX.TO": "Headwater", "IPCO.TO": "International Petroleum", "KEL.TO": "Kelt Exploration", "NXE.TO": "NexGen",
        "OVV.TO": "Ovintiv", "POU.TO": "Paramount Resources", "PXT.TO": "Parex", "PEY.TO": "Peyto", "PSK.TO": "PrairieSky", "SCR.TO": "Strathcona",
        "SOBO.TO": "South Bow", "TVE.TO": "Tamarack Valley", "TPZ.TO": "Topaz Energy", "TVK.TO": "TerraVest", "VET.TO": "Vermilion"},
    "Matériaux": {
        "AEM.TO": "Agnico Eagle", "ABX.TO": "Barrick", "WPM.TO": "Wheaton", "FNV.TO": "Franco-Nevada", "K.TO": "Kinross",
        "NTR.TO": "Nutrien", "TECK-B.TO": "Teck", "FM.TO": "First Quantum", "CCL-B.TO": "CCL Industries", "WFG.TO": "West Fraser",
        # autres producteurs d'or : sans eux, trop peu de vrais comparables pour Kinross, Barrick ou Agnico
        "AGI.TO": "Alamos Gold", "LUG.TO": "Lundin Gold", "EQX.TO": "Equinox Gold", "IMG.TO": "IAMGOLD", "BTO.TO": "B2Gold", "EDV.TO": "Endeavour Mining",
        "VNP.TO": "5N Plus", "ABRA.TO": "AbraSilver", "AAUC.TO": "Allied Gold", "ARIS.TO": "Aris Mining", "AYA.TO": "Aya Gold & Silver",
        "CS.TO": "Capstone Copper", "CG.TO": "Centerra Gold", "DSV.TO": "Discovery Silver", "DPM.TO": "DPM Metals", "ELD.TO": "Eldorado Gold",
        "EDR.TO": "Endeavour Silver", "ERO.TO": "Ero Copper", "AG.TO": "First Majestic", "FVI.TO": "Fortuna Mining", "GMIN.TO": "G Mining Ventures",
        "HBM.TO": "Hudbay", "IAU.TO": "i-80 Gold", "IVN.TO": "Ivanhoe Mines", "KNT.TO": "K92 Mining", "LIF.TO": "Labrador Iron Ore",
        "LUN.TO": "Lundin Mining", "MX.TO": "Methanex", "MAU.TO": "Montage Gold", "NGEX.TO": "NGEx Minerals", "NG.TO": "NovaGold",
        "OGC.TO": "OceanaGold", "OLA.TO": "Orla Mining", "OR.TO": "OR Royalties", "PAAS.TO": "Pan American Silver", "PPTA.TO": "Perpetua Resources",
        "SEA.TO": "Seabridge Gold", "SVM.TO": "Silvercorp", "SKE.TO": "Skeena", "SSRM.TO": "SSR Mining", "SJ.TO": "Stella-Jones", "TKO.TO": "Taseko",
        "TXG.TO": "Torex Gold", "TFPM.TO": "Triple Flag", "VZLA.TO": "Vizsla Silver", "WDO.TO": "Wesdome", "WPK.TO": "Winpak"},
    "Industrie": {
        "CNR.TO": "Canadien National", "CP.TO": "Canadien Pacifique KC", "WCN.TO": "Waste Connections", "TRI.TO": "Thomson Reuters",
        "WSP.TO": "WSP", "STN.TO": "Stantec", "TFII.TO": "TFI International", "TIH.TO": "Toromont", "CAE.TO": "CAE",
        "AC.TO": "Air Canada", "BBD-B.TO": "Bombardier", "ATRL.TO": "AtkinsRéalis", "FTT.TO": "Finning", "GFL.TO": "GFL",
        "RBA.TO": "RB Global", "EFN.TO": "Element Fleet",
        "ARE.TO": "Aecon", "ATS.TO": "ATS", "BDGI.TO": "Badger", "BDT.TO": "Bird Construction", "BBUC.TO": "Brookfield Business", "CJT.TO": "Cargojet",
        "EIF.TO": "Exchange Income", "MDA.TO": "MDA Space", "MTL.TO": "Mullen", "NFI.TO": "NFI Group", "RCH.TO": "Richelieu",
        "RUS.TO": "Russel Metals", "SES.TO": "Secure Waste", "TCL-A.TO": "Transcontinental"},
    "Techno": {
        "SHOP.TO": "Shopify", "CSU.TO": "Constellation Software", "GIB-A.TO": "CGI Inc. (symbole GIB.A)", "OTEX.TO": "OpenText",
        "DSG.TO": "Descartes", "CLS.TO": "Celestica", "KXS.TO": "Kinaxis",
        "BB.TO": "BlackBerry", "HUT.TO": "Hut 8", "LSPD.TO": "Lightspeed"},
    "Conso. de base": {
        "ATD.TO": "Couche-Tard", "L.TO": "Loblaw", "WN.TO": "George Weston", "MRU.TO": "Metro", "EMP-A.TO": "Empire",
        "SAP.TO": "Saputo", "PBH.TO": "Premium Brands",
        "MFI.TO": "Aliments Maple Leaf", "NWC.TO": "North West"},
    "Conso. discr.": {
        "DOL.TO": "Dollarama", "QSR.TO": "Restaurant Brands", "MG.TO": "Magna", "CTC-A.TO": "Canadian Tire",
        "GIL.TO": "Gildan", "DOO.TO": "BRP", "LNR.TO": "Linamar",
        "ATZ.TO": "Aritzia", "BYD.TO": "Boyd Group", "PET.TO": "Pet Valu"},
    "Serv. publics": {
        "FTS.TO": "Fortis", "EMA.TO": "Emera", "H.TO": "Hydro One", "CU.TO": "Canadian Utilities", "AQN.TO": "Algonquin",
        "CPX.TO": "Capital Power", "ACO-X.TO": "ATCO", "NPI.TO": "Northland Power",
        "BLX.TO": "Boralex", "BIP-UN.TO": "Brookfield Infrastructure", "BEP-UN.TO": "Brookfield Renewable", "TA.TO": "TransAlta"},
    "Communication": {
        "BCE.TO": "BCE", "T.TO": "Telus", "RCI-B.TO": "Rogers", "QBR-B.TO": "Québecor",
        "CCA.TO": "Cogeco Communications"},
    "Santé": {
        "BHC.TO": "Bausch Health", "CURA.TO": "Curaleaf", "JWEL.TO": "Jamieson", "SIA.TO": "Sienna"},
    "Immobilier": {
        "AIF.TO": "Altus Group", "CIGI.TO": "Colliers", "FSV.TO": "FirstService", "BEI-UN.TO": "Boardwalk", "CAR-UN.TO": "Canadian Apartment",
        "CSH-UN.TO": "Chartwell", "CHP-UN.TO": "Propriétés de Choix", "CRR-UN.TO": "Crombie", "CRT-UN.TO": "CT REIT", "DIR-UN.TO": "Dream Industrial",
        "FCR-UN.TO": "First Capital", "GRT-UN.TO": "Granite", "HR-UN.TO": "H&R", "IIP-UN.TO": "InterRent", "KMP-UN.TO": "Killam",
        "PMZ-UN.TO": "Primaris", "REI-UN.TO": "RioCan", "SRU-UN.TO": "SmartCentres", "VITL-UN.TO": "Vital Infrastructure"},
}


def univers_canada() -> pd.DataFrame:
    return pd.DataFrame([{"ticker": tk, "nom": nom, "groupe": s, "etf_groupe": "XIC.TO"}
                         for s, d in TITRES_CANADA.items() for tk, nom in d.items()])
