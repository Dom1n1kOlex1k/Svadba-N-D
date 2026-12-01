# Svadba Nikoletka & Dominik

Svadobná aplikácia (9. 9. 2028). Statická webová aplikácia na Netlify, údaje v Supabase.

- `index.html` – aplikácia (prihlásenie e-mailom a heslom, len Nikoletka a Dominik)
- `rsvp.html` – verejný formulár pre hostí (QR kód na oznámení)
- `supabase-schema.sql` – celá databáza (tabuľka, oprávnenia, funkcie)
- `rsvp.sql` – doplnok pre formulár hostí (ak bola databáza založená skôr)
- `config.js` – verejná adresa a verejný kľúč Supabase (tajný kľúč sem nikdy nepatrí)

Netlify: bez build príkazu, publish directory je koreň repozitára.

Zverejnenie: Netlify nasadí každú zmenu na vetve main automaticky.
