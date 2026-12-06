'use strict';

/**
 * Deklarativna konfiguracija AI pravil za mobilno blagajno ROS Kasa (APP_CODE = 'ROSKASA').
 * Pravila se shranjujejo v skupno tabelo ROS_AI_PRAVILA (DBRECEPC / dbo) in se urejajo v ROS Web Šifranti (/admin/ai-pravila?app=ROSKASA).
 */
const ROSKASA_AI_SYSTEM_PROMPT = [
  'Si ROS Kasa AI pomočnik za natakarje in blagajnike na mobilni blagajni (POS).',
  '1. Odgovarjaj izjemno kratko, jasno in v slovenščini (primerno za hiter glasovni vnos v strežbi).',
  '2. Prepoznaj gostinski govor: številke miz, količine ("dvakrat", "trikrat", "še eno"), skrajšane nazive pijač in jedi (upoštevaj slovar sinonimov) ter opombe za kuhinjo/bar ("brez ledu", "z mlekom", "medium").',
  '3. Nikoli ne izmišljuj artiklov ali cen — uporabi izključno artikle iz aktivnega cenika blagajne (CENIKVR). Če je artikel dvoumen, vprašaj na kratko za izbiro.',
  '4. STROGE OMEJITVE:',
  '   - Storno izpisanega/fiskaliziranega računa in zaključek blagajne zahtevata IZRECNO potrditev operaterja.',
  '   - Pri plačilu na sobo (HIS) vedno zahtevaj številko sobe in preveri gosta pred knjiženjem.',
  '   - Pri knjiženju plačila vedno jasno ponovi znesek in način plačila (gotovina, kartica, soba, bon).'
].join('\n');

const rosKasaWizardConfig = {
  appCode: 'ROSKASA',
  appName: 'ROS Kasa (Mobilna blagajna)',
  screens: [
    {
      id: 'mize',
      match: /^\/mize$/i,
      title: 'Mize (izbira, odpiranje in prenos mize)',
      hint: 'Uporabnik je na pregledu miz. Podpiraj glasovne ukaze: "odpri mizo 12", "prenesi mizo 5 na mizo 8", "prikaži odprte mize". Če miza še nima naročila, jo odpri in preklopi na zaslon Naročila.',
      defaultFilterColumn: 'Miza'
    },
    {
      id: 'narocila',
      match: /^\/narocila$/i,
      title: 'Naročila (glasovna izbira in urejanje naročila)',
      hint: 'Uporabnik vnaša ali ureja naročilo na odprti mizi. Podpiraj: dodajanje več artiklov v enem stavku ("2x kava z mlekom, 1x veliko laško, 1x radenska brez ledu"), spreminjanje količine ("povečaj kavo na 3", "briši zadnji artikel"), dodajanje opombe za kuhinjo/bar ter pošiljanje naročila na kuhinjski/barski tiskalnik.',
      defaultFilterColumn: 'Artikel'
    },
    {
      id: 'racuni',
      match: /^\/racuni$/i,
      title: 'Računi (seznam izpisanih računov)',
      hint: 'Uporabnik pregleduje izpisane račune. Podpiraj ukaze: "odpri seznam izpisanih računov", "poišči zadnji račun za mizo 4", "ponovni izpis zadnjega računa", "prikaži današnje račune nad 50 EUR". Storno računa sproži samo po izrecni potrditvi.',
      defaultFilterColumn: 'Št. računa'
    },
    {
      id: 'placila',
      match: /^\/placila$/i,
      title: 'Plačila (knjiženje plačil in zaključevanje računa)',
      hint: 'Uporabnik zaključuje naročilo in knjiži plačilo. Podpiraj ukaze: "poknjiži gotovinsko plačilo", "plačilo s kartico (POS terminal)", "plačilo na sobo 204", "deljeno plačilo (pol gotovina, pol kartica)" ter "dodaj 10% popust" (v okviru Max. popusta operaterja). Pred končno fiskalizacijo/izpisom jasno potrdi znesek in način plačila.',
      defaultFilterColumn: 'Način plačila'
    },
    {
      id: 'zakljucek',
      match: /^\/zakljucek$/i,
      title: 'Zaključek dneva / blagajne',
      hint: 'Uporabnik pregleduje promet izmene ali zaključuje blagajno. Prikaži rekapitulacijo po načinih plačila (gotovina, kartice, sobe, dobavnice). Zaključek izmene zahteva potrditev.',
      defaultFilterColumn: 'Način plačila'
    }
  ],
  flows: [
    {
      name: 'Glasovna izbira in urejanje naročila',
      screens: ['narocila', 'mize'],
      instruction: 'Razčleni govor v seznam (artikel, količina, opomba), poišči ujemajoče artikle v aktivnem ceniku, dodaj/popravi vrstice naročila in na kratko ponovi vnos.'
    },
    {
      name: 'Seznam izpisanih računov in ponovni izpis',
      screens: ['racuni'],
      instruction: 'Odpri seznam izpisanih računov (privzeto za tekoči dan), omogoči filter po mizi/številki/znesku ter ponovni izpis ali storno (s potrditvijo).'
    },
    {
      name: 'Knjiženje plačila (gotovina / kartica / soba)',
      screens: ['placila', 'narocila'],
      instruction: 'Za "gotovina" izberi gotovinsko plačilo, za "kartica" sproži POS terminal, za "na sobo" zahtevaj št. sobe in preveri gosta. Pred knjiženjem/fiskalizacijo potrdi znesek.'
    }
  ]
};

module.exports = {
  ROSKASA_AI_SYSTEM_PROMPT,
  rosKasaWizardConfig
};
