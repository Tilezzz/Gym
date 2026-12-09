# Adaptive AI Coachin katselmointi ja käyttöönotto

## Käyttöpolku

Tänään-näkymässä käyttäjä antaa tavoitteet prioriteettijärjestyksessä, kertoo kokemuksensa, valitsee välineet ja antaa enintään kaksi harjoitusikkunaa. Vapaamuotoinen pyyntö täydentää näitä tietoja. Käyttäjä voi hyväksyä harjoitukset vasta nähtyään harjoitussisällön ja muutosten perustelut. Coachille muodostetaan rajattu konteksti nykyisestä paikallisesta harjoitushistoriasta ja palautumisen tilasta. Jokainen pilvipyyntö tarvitsee erillisen suostumuksen.

Malli saa ehdottaa kirjattuja liikkeitä, annostusta ja juoksun osioita. Paikallinen tarkistus päättää, sopiiko ehdotus käytettävissä olevaan aikaan, kokemukseen, välineisiin, viimeaikaiseen toteumaan, lukituksiin ja palautumistilaan. Painoehdotus edellyttää vertailukelpoista saman liikkeen toteumaa. Mallin ehdottama aikataulu ei ohita voimassa olevaa oireporttia.

## Rajapinta ja tallennus

Valinta ”Vain valitut treenipäivät” korvaa hyväksyttäessä jakson kaikki nykyiset lukitsemattomat suunnitellut treenit seuraavan seitsemän päivän ajalta (tänään mukaan lukien). Lukittu treeni käyttää yhden valitun päivän. Coach voi tehdä ehdotuksen, kun vähintään yksi valittu päivä jää vapaaksi. Jos viikon suunnitelmaa ei voi tarkistaa kokonaan, rajattua ehdotusta ei pyydetä. Alkuperäiset treenit säilyvät v6-suunnitelmassa ja palaavat näkyviin, jos AI-suunnitelma poistetaan.

- `POST /coach/plan` käyttää samaa laiteparitusta ja allekirjoitusmuotoa kuin Coach-keskustelu. Allekirjoitus kattaa myös reitin ja pyyntörungon.
- V6-treenitietueissa käytetään nykyistä harjoitusluonnoksen ja suorituksen muotoa. Hyväksytty AI-suunnitelma säilytetään erillisenä paikallisena tietueena. V6-varmuuskopio sisältää kirjatun harjoitushistorian. Hyväksytyn AI-suunnitelman siirto laitteiden välillä kuuluu myöhempään työhön.
- Hyväksytty suunnitelma on käytettävissä offline-tilassa. Uusi pilvipyyntö edellyttää verkkoyhteyttä, uutta suostumusta sekä palvelimella avattua käyttöoikeutta.
- Uusi tai muuttunut tieto merkitään arvioitavaksi, kun PWA on käytössä. Käyttöliittymä kertoo arviointitarpeesta ja käyttäjä käynnistää uuden pyynnön. Suljettu sovellus ei aja taustalla.

## Tarkistettava oikealla mallilla kustannusluvan jälkeen

1. Käytä erillistä testipalvelua ja paritettua testilaitetta. Ota käyttöön vain suunnittelureitin rajattu käyttöoikeus. Aloita synteettisellä datalla.
2. Anna tavoitteet vahvempi kyykky ja puolimaraton alle 1.35. Anna 40 ja 35 minuutin ikkunat sekä näyttö raskaasta alavartalotreenistä ja heikosta palautumisesta.
3. Tarkista jokainen liike, annostus ja juoksuosio. Arvioi, perustuvatko ehdotettu paino ja perustelut syötteessä annettuun näyttöön. Varmista, että molempien tavoitteiden vaikutukset, pois jätettävät treenit ja seuraava viikko näkyvät.
4. Hyväksy suunnitelma, aloita harjoitus ja kirjaa toteuma. Tarkista, että seuraava suostumuksella muodostettu konteksti käyttää kirjattua toteumaa.
5. Toista suomeksi ja englanniksi. Tarkista myös palveluvirhe, vanhentunut arvio, uusi oire, tallennusristiriita ja offline-avaus.
6. Varmista asennetulla fyysisellä iPhonella päivitys, nykyinen historia, treenin jatkaminen ja offline-käyttö ennen julkaisua.

Jos käyttöönotossa havaitaan virhe, sulje suunnittelureitti palvelimen asetuksista. PWA:n voi palauttaa edelliseen julkaisuun samalla osoitteella. Nykyisessä v6-muodossa kirjattu harjoitus säilyy. Kirjaa mahdolliset käyttämättä jääneet AI-ehdotukset ennen suunnittelun avaamista uudelleen.
