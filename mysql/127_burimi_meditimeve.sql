-- ═══════════════════════════════════════════════════════════════
--  127 · KUSH E SHTOI MEDITIMIN — kolona `source`
-- ═══════════════════════════════════════════════════════════════
--
-- Paneli i admin-it e kishte njohur meditimin e vet nga rruga e audios
-- (`panel/...`). Pastaj audiot kaluan te `public_html/meditime/<praktika>/`,
-- aty ku rrinë edhe të 244-tat e importit — dhe rruga nuk ndante më asgjë:
-- lista "Meditimet e mia" dilte bosh edhe kur meditimi ishte shtuar, botuar
-- dhe i dëgjueshëm te aplikacioni.
--
-- Shenja tani ka kolonën e vet. `'import'` është e parazgjedhura, ndaj çdo
-- rresht i deritanishëm mbetet ku ishte; paneli shkruan `'panel'` te ato që
-- shton vetë.
--
-- ⚠️  Fshirja te paneli lejohet VETËM mbi rreshtat `'panel'`. Fshirja e një
--     meditimi të importuar do të tërhiqte pas vetes seancat e dëgjuara të
--     njerëzve (`ON DELETE CASCADE`) — historiku i tyre do të zvogëlohej në
--     heshtje. Kolona është edhe dryni i asaj dere.

ALTER TABLE meditations
  ADD COLUMN `source` VARCHAR(16) NOT NULL DEFAULT 'import' AFTER audio_url;

-- Meditimi i shtuar nga paneli më 11 dhjetor 2026, para se kjo kolonë të
-- ekzistonte: "Futu në hapësirën e krijimit".
UPDATE meditations
   SET `source` = 'panel'
 WHERE id = 'd695c940-f53a-11f1-92a8-107c614af9b1';
