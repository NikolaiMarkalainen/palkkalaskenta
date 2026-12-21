# Poimii TES:n § 25 tasopalkkataulukot tekstiversiosta ja kirjoittaa data/tes_vartiointiala_2025.json.
# Käyttö: python3 scripts/extract_tes_tables.py docs/source/TES_Vartiointiala_2025-2028.txt data/tes_vartiointiala_2025.json
import re, json, sys
lines = open(sys.argv[1], encoding='utf-8').read().splitlines()[1300:1450]
rows=[]
for ln in lines:
    s = re.sub(r'\s+',' ',ln).strip()
    m = re.match(r'TASO (IIIA|IVA|III|II|IV|V|I) (.*)', s)
    if m:
        vals = re.findall(r'(\d{4}) \((\d+,\d+)\)', m.group(2))
        rows.append((m.group(1), {["perus","2v","7v"][i]: {"kk": int(k), "h": float(h.replace(',','.'))} for i,(k,h) in enumerate(vals)}))
assert len(rows)==56, len(rows)
order=[("paakaupunkiseutu","2025-04-01","2025-07-31"),("muu_suomi","2025-04-01","2025-07-31"),
       ("paakaupunkiseutu","2025-08-01","2026-08-31"),("muu_suomi","2025-08-01","2026-08-31"),
       ("paakaupunkiseutu","2026-09-01","2027-06-30"),("muu_suomi","2026-09-01","2027-06-30"),
       ("paakaupunkiseutu","2027-07-01",None),("muu_suomi","2027-07-01",None)]
tables=[{"region":r,"valid_from":a,"valid_to":b,"levels":dict(rows[i*7:(i+1)*7])} for i,(r,a,b) in enumerate(order)]
for t in tables:
    assert list(t["levels"])==["I","II","III","IIIA","IV","IVA","V"]
    for lv,steps in t["levels"].items():
        for st,v in steps.items(): assert abs(v["kk"]/162 - v["h"])<0.006, (t["region"],t["valid_from"],lv,st,v)
out = {
 "source": "Vartiointialan työehtosopimus 1.4.2025–31.3.2028 (PALTA–PAM)",
 "note": "Korotukset tulevat voimaan valid_from-päivänä tai lähinnä sen jälkeen alkavan palkanmaksukauden alusta. 1.7.2027 taulukot vain, jos TES:iä ei irtisanota 31.3.2027 päättyväksi.",
 "tasopalkat": tables,
 "perustuntipalkka_jakaja": 162,
 "tyoaikalisat_eur_h": [
   {"valid_from":"2025-04-01","valid_to":"2025-07-31","ilta_18_22":1.08,"yo_22_06":2.38,"lauantai":2.12},
   {"valid_from":"2025-08-01","valid_to":"2026-08-31","ilta_18_22":1.11,"yo_22_06":2.45,"lauantai":2.18},
   {"valid_from":"2026-09-01","valid_to":"2027-06-30","ilta_18_22":1.14,"yo_22_06":2.51,"lauantai":2.23},
   {"valid_from":"2027-07-01","valid_to":None,"ilta_18_22":1.17,"yo_22_06":2.57,"lauantai":2.28}],
 "sunnuntaikorotus": {"sunnuntai_ja_pyhat": 1.00, "erityislauantai": 0.50, "erityislauantai_sunnuntaina": 1.50},
 "ylityo": {"jakso_viikkoa":3, "saannollinen_h":120, "tasoittumisjakso_max_h":128, "tasoittumisjakso_2_jaksoa_h":240,
            "porras_h":18, "korotus_alle_portaan":0.50, "korotus_yli_portaan":1.00, "vuosilomapaiva_h":6.7},
 "pidennys": {"vah_min":20, "ylim_palkka_h_kun_vah_20min":1, "ylim_palkka_h_kun_yli_1h":2, "yli_12h_korotus":0.50},
 "halytystyo": {"ylim_palkka_h":2, "lepo_alle_h":12, "ilmoitus_alle_h":72},
 "koulutuslisa": {"eur_kk":40, "eur_h":0.25},
 "perehdytyslisa_eur_h": 1.0,
 "koirakorvaus_osuus_tasopalkasta": 0.10,
 "vuosivapaa_h_kk": 13.25,
 "lomaraha_osuus_lomapalkasta": 0.50,
 "sairausajan_palkka_pv": [{"tyosuhde_vah_kk":1,"alle_v":3,"pv":28},{"vah_v":3,"alle_v":5,"pv":35},{"vah_v":5,"alle_v":10,"pv":42},{"vah_v":10,"pv":56}],
 "vajaa_jakso_tyovelvoite_h": {"1":7,"2":13,"3":20,"4":27,"5":33,"6":40,"7":40,"8":47,"9":53,"10":60,"11":67,"12":73,"13":80,"14":80,"15":87,"16":93,"17":100,"18":107,"19":113,"20":120,"21":120},
 "vajaa_kk_kerroin": {"1":1,"2":2,"3":3,"4":4,"5":5,"6":6,"7":6,"8":7,"9":8,"10":9,"11":10,"12":11,"13":12,"14":12,"15":13,"16":14,"17":15,"18":16,"19":17,"20":18,"21":18,"22":19,"23":20,"24":21,"25":22,"26":23,"27":24,"28":24,"29":25,"30":26,"31":26},
 "vajaa_kk_jakaja": 26
}
json.dump(out, open(sys.argv[2],'w',encoding='utf-8'), ensure_ascii=False, indent=2)
for t in tables: print(t["region"], t["valid_from"], t["levels"]["IV"]["perus"], t["levels"]["V"]["7v"])
