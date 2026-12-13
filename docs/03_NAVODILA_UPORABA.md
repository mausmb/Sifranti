# Navodila za uporabo — ROS Web Šifranti

## 1. Prijava in splošna pravila vmesnika
- Prijava poteka na `http://<streznik>:3030/login` z uporabniškim imenom in geslom iz `DBRECEPC.OSEBJE` (`BCrypt` NFKC ali AD/SSO).
- **Gumbi levo zgoraj:** glavne akcije (`← Nazaj`, `+ Nov zapis`, `Shrani`, `Izvoz`) so vedno levo zgoraj pod glavo pogleda.
- **Univerzalno iskanje v tabelah:** pod glavo vsakega stolpca je iskalno polje (`LIKE`, neobčutljivo na šumnike); `Esc` ali `✕ Briši filtre` počisti filtre.
- **F2 iskalniki:** pri poljih s šifranti pritisnite `F2` ali kliknite ikono povečevalnega stekla; `Enter` izbere zapis, `Esc` zapre okno.
- **Zaščita neshranjenega vnosa:** ob poskusu zapuščanja strani z neshranjenimi spremembami sistem prikaže dialog (*Shrani in nadaljuj / Zavrzi vnos / Ostani na strani*).

## 2. Glavne skupine modulov
1. **Splošni šifranti (`@ros/skupni`):** Partnerji, Osebje, Stroškovna mesta, Firme, Tarife, Pošte, Države, Regije, Enote mere, Valute, Konti.
2. **Artikli, recepture in ceniki:**
   - **NIVO4** (`/sifranti/nivo4`, `/moduli/nivo4/vnos`) — artikli, enote, davki, skladišča.
   - **Recepture (Normativi)** (`/moduli/recepture`) — sestavine, količine in kalkulacija.
   - **Ceniki** (`/moduli/ceniki`) — `CENIKGL` / `CENIKVR` / `CENIKVR_VR`.
3. **Mobile & POS blagajne (`/moduli/mobile/*`):** nastavitve `MOBILESETUP`, mize, `MOBINI`, hitre tipke, spletni tiskalniki in aktivacija naprav.
4. **Specializirani moduli:**
   - **Bazen** (`/moduli/bazen`) — bazenske in serijske karte, reverzi, izpis črtne kode.
   - **Boni & slabitve** (`/moduli/boni-slabitev`, `/sifranti/boni`).
   - **Kadris uvoz osebja (4. pot)** (`/moduli/kadris-uvoz`) — uvoz `EE8MSWIN1250` CSV in primerjava z `OSEBJE`.
   - **Lojalnost**, **Likvidacija**, **Delovni nalogi** in **Jedilni listi**.
5. **Izvozi:** vsi šifranti podpirajo izvoz v Excel (`.xlsx`) in `EE8MSWIN1250` `.csv`.
