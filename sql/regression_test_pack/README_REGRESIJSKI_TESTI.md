# Regresijski SQL testni paket (`ROS Web Šifranti`)

Strukturiran regresijski testni paket za primerjavo rezultatov med originalnim Delphi programom (`Sifranti.exe`) in spletno aplikacijo `ROS Web Šifranti` po vseh 9 novih sklopih:

1. **Bazen** (`GASTRO.BAZENKARTE`)
2. **Mobile & POS tiskalniki** (`GASTRO.MOBILE`, `MOBILE_SETUP`, `MOBILE_SETUP_MIZE`, `POSPRINTER`, `POSPRINTER_TIP`, `HITRETIPKE`)
3. **Naročila storitve & Klavzule** (`GASTRO.NAROC_GL`, `NAROC_VR`, `KLAVZULA`)
4. **Boni slabitev** (`DBRECEPC.BONI`)
5. **Kadris uvoz osebja** (`DBRECEPC.OSEBJE`)
6. **Lojalnost** (`GASTRO.LOJALNOSTNA_SHEMA`, `LOJALNOST_BR`, `LOJALNOST_TIP`, `LOJALNOST_NATAKAR`)
7. **Likvidacija** (`GASTRO.TIP_FAKTURE`, `VZORCI`, `BESEDILA`, `KONTI`, `VRSTA_PROMETA` za skupino `10`)
8. **Delovni nalogi** (`GASTRO.DN_GL`, `DN_VR`, `DELOVNO_MESTO`, `DN_VRSTA_DN`, `DN_STATUS`)
9. **Jedilni listi** (`GASTRO.JEDILNI_GL`, `JEDILNI_VR`)

## Kodna tabela
Vse `.sql` datoteke v tej mapi so shranjene v izvorni kodni tabeli **`EE8MSWIN1250` (Windows-1250 / ANSI) brez UTF-8 BOM**. Pred zagonom v Oracle SQL*Plus nastavite:
```bat
SET NLS_LANG=SLOVENIAN_SLOVENIA.EE8MSWIN1250
```

## Vrstni red izvajanja
1. `01_seed_test_data_oracle.sql` (oz. `01_seed_test_data_mssql.sql`) — vstavi izolirane testne zapise v območju šifer `998100..998999`.
2. Izvedba operacij v originalnem Delphi programu `Sifranti.exe` + **DEL 1** v `02_snapshot_and_compare.sql` (shrani posnetek v `TEST_SNAP_SIF_*`).
3. `03_reset_for_rerun.sql` — povrne testne zapise v izhodiščno stanje.
4. Izvedba istih operacij v spletni aplikaciji `ROS Web Šifranti` + **DEL 2** v `02_snapshot_and_compare.sql` (prazna množica vrstic pri vsaki kontroli potrjuje 100-% ujemanje).
5. `04_cleanup_all_test_data.sql` — počisti vse testne zapise in začasne tabele posnetkov.
