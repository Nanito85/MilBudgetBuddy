# Yearly BAH update

1. Download `BAH-ASCII-<year>.zip` from travel.dod.mil by hand (the site blocks scripts) and unzip it.
2. `node scripts/bah/gen_bah.mjs <folder> <yy> src/data/bah-rates-20<yy>.ts`
3. In `src/data/bah-rates.ts` add the new year to the date switch. Keep the previous year: the GI Bill
   calculator uses it until July 31, and the "your rate went down" note compares the two.
4. `npm test`

The ZIP map must come from the same year's file as the rates: rural county cost groups are renumbered every year.
