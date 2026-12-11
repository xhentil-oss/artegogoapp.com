import { createContext, useCallback, useContext, useMemo } from "react";
import { STORAGE_KEYS } from "../services/storage.js";
import { findMeditations } from "../services/contentRepository.js";
import { removeOffline } from "../services/offlineAudio.js";
import { usePersistentMap } from "../hooks/usePersistentMap.js";

/**
 * LISTAT E PËRDORUESIT — të krijuara, të preferuara, të shkarkuara.
 *
 * Të treja mbahen KËTU, jo brenda ekraneve, sepse shkruhen nga një vend
 * (player-i, përmbyllja) dhe lexohen nga një tjetër (profili). Dy kopje
 * state-i do të shkruanin njëra mbi tjetrën.
 *
 * Ruhen vetëm ID; meditimet zgjidhen nga katalogu në lexim, që të mos mbeten
 * të dhëna të vjetruara kur ndryshon titulli ose kohëzgjatja.
 */
const CollectionsContext = createContext(null);

export function CollectionsProvider({ children }) {
  const favorites = usePersistentMap(STORAGE_KEYS.favorites);
  const downloads = usePersistentMap(STORAGE_KEYS.downloads);
  const sessions = usePersistentMap(STORAGE_KEYS.customSessions);

  /* ---------- të preferuarat ---------- */
  const isFavorite = useCallback((id) => Boolean(favorites.data[id]), [favorites.data]);

  const toggleFavorite = useCallback(
    (id) =>
      favorites.update((prev) => {
        const next = { ...prev };
        if (next[id]) delete next[id];
        else next[id] = new Date().toISOString();
        return next;
      }),
    [favorites]
  );

  /* ---------- të shkarkuarat ---------- */
  const isDownloaded = useCallback((id) => Boolean(downloads.data[id]), [downloads.data]);

  const toggleDownload = useCallback(
    (id) =>
      downloads.update((prev) => {
        const next = { ...prev };
        if (next[id]) delete next[id];
        else next[id] = new Date().toISOString();
        return next;
      }),
    [downloads]
  );

  /* ---------- seancat e krijuara ---------- */
  const savedSessions = useMemo(
    () =>
      Object.values(sessions.data)
        .map((session) => ({ ...session, blocks: findMeditations(session.blockIds) }))
        .filter((session) => session.blocks.length > 0)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [sessions.data]
  );

  const saveSession = useCallback(
    (name, blocks) => {
      const trimmed = name.trim();
      if (!trimmed || !blocks?.length) return null;
      const id = `s${Date.now()}`;
      sessions.update((prev) => ({
        ...prev,
        [id]: {
          id,
          name: trimmed,
          blockIds: blocks.map((b) => b.id),
          createdAt: new Date().toISOString(),
        },
      }));
      return id;
    },
    [sessions]
  );

  /**
   * Heq një meditim nga pajisja: skedarin dhe shenjën bashkë.
   *
   * ⚠️  Të dyja, gjithmonë. Vetëm shenja do të linte megabajtët te telefoni
   *     pa asnjë ekran që t'i tregonte; vetëm skedari do të linte një rresht
   *     te "Të shkarkuarat" që premton dëgjim pa internet dhe nuk e mban.
   */
  const removeDownload = useCallback(
    async (id) => {
      await removeOffline(id);
      downloads.update((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
    [downloads]
  );

  /**
   * Hapat e një krijimi që nuk i mban asnjë krijim tjetër — dhe çelësi i tij.
   *
   * ⚠️  KËRKOHET EDHE SIPAS ÇELËSIT, EDHE SIPAS `id`-së BRENDA.
   *
   *     Një krijim i sapo-ruajtur rri te harta me çelësin lokal (`s1765…`),
   *     ndërsa `id`-ja brenda tij zëvendësohet me atë të serverit sapo kthehet
   *     përgjigjja (`userData.js`). Për pak sekonda të dyja janë të vërteta
   *     dhe ndryshojnë nga njëra-tjetra. Një kërkim i vetëm sipas çelësit e
   *     humbiste krijimin pikërisht atëherë — fshije në atë çast dhe hapat e
   *     tij mbeteshin te "Të shkarkuarat", secili me emrin e katalogut.
   */
  const hapatVetem = useCallback(
    (id) => {
      const gjetur = Object.entries(sessions.data).find(
        ([key, session]) => key === id || session?.id === id
      );
      if (!gjetur) return { key: null, ids: [] };

      const [key, target] = gjetur;
      /* Ato që i përmban një krijim tjetër nuk preken: aty shenja është ende
         e vërtetë dhe skedari ende i nevojshëm. */
      const tjeret = new Set(
        Object.entries(sessions.data)
          .filter(([other]) => other !== key)
          .flatMap(([, session]) => session.blockIds ?? [])
      );
      return { key, ids: (target.blockIds ?? []).filter((blockId) => !tjeret.has(blockId)) };
    },
    [sessions.data]
  );

  /** Heq nga pajisja hapat e një krijimi, pa e prekur vetë krijimin. */
  const removeSessionDownloads = useCallback(
    async (id) => {
      const { ids } = hapatVetem(id);
      const fshihen = ids.filter((blockId) => downloads.data[blockId]);
      if (fshihen.length === 0) return;

      await Promise.all(fshihen.map((blockId) => removeOffline(blockId)));
      downloads.update((prev) => {
        const next = { ...prev };
        fshihen.forEach((blockId) => delete next[blockId]);
        return next;
      });
    },
    [hapatVetem, downloads]
  );

  /**
   * Fshin një krijim — dhe bashkë me të, kopjen e tij pa internet.
   *
   * ⚠️  11 DHJETOR 2026: MË PARË MEDITIMET MBETESHIN, SECILI MË VETE.
   *
   *     Klientja krijoi një seancë me dy meditime, e quajti "drita" dhe e
   *     shkarkoi. Kur e fshiu krijimin, rreshti me emrin e saj u zhduk — por
   *     dy meditimet rishfaqeshin te "Të shkarkuarat" me emrat e katalogut,
   *     sikur t'i kishte shkarkuar një nga një. Ajo i fshiu si një gjë të
   *     vetme; e vetmja gjë që dinte për ta ishte emri "drita".
   *
   * ⚠️  E PROVUAM EDHE NDARAZI — dhe klientja e ktheu mbrapsht po atë ditë:
   *     dy koshat veç e veç e detyronin të prekte dy herë për të njëjtën
   *     gjë, dhe hapat e mbetur rishfaqeshin me emrat e katalogut. Fshirja
   *     mbetet një veprim i vetëm. Kush do vetëm kopjen nga pajisja e ka
   *     koshin te "Të shkarkuarat", mbi vetë rreshtin e seancës.
   *
   *     Kufiri i njohur: një meditim i shkarkuar më vete dhe më pas i futur
   *     brenda një krijimi ikën bashkë me krijimin. Shenja nuk e mban mend
   *     prej nga erdhi, dhe ruajtja e saj do të kërkonte një regjistër të
   *     dytë që duhet mbajtur në hap nga të dyja anët. Rishkarkimi është një
   *     prekje; një gjurmues i prishur do të ishte përgjithmonë.
   */
  const removeSession = useCallback(
    (id) => {
      const { key, ids } = hapatVetem(id);

      sessions.update((prev) => {
        const next = { ...prev };
        delete next[key ?? id];
        return next;
      });

      const fshihen = ids.filter((blockId) => downloads.data[blockId]);
      if (fshihen.length === 0) return;

      fshihen.forEach((blockId) => removeOffline(blockId));
      downloads.update((prev) => {
        const next = { ...prev };
        fshihen.forEach((blockId) => delete next[blockId]);
        return next;
      });
    },
    [hapatVetem, sessions, downloads]
  );

  /** Listat e zgjidhura, gati për t'u shfaqur te profili. */
  const favoriteItems = useMemo(() => findMeditations(Object.keys(favorites.data)), [favorites.data]);
  const downloadedItems = useMemo(() => findMeditations(Object.keys(downloads.data)), [downloads.data]);

  /**
   * Krijimet e shkarkuara — ato te "Të krijuara" që i kanë TË GJITHA
   * meditimet te pajisja.
   *
   * ⚠️  NXIRRET, NUK RUHET (10 dhjetor 2026). Një flamur i vetin do të duhej
   *     mbajtur në hap me `downloads` nga të dyja anët: hiq një meditim nga
   *     të shkarkuarat dhe krijimi do të mbetej i shënuar "i shkarkuar"
   *     ndërsa gjysma e tij s'është më te pajisja. Kështu e vërteta është
   *     vetëm një, dhe krijimi del e hyn vetë te lista.
   *
   * ⚠️  Kërkohen TË GJITHË hapat, jo një. Një seancë dy-meditimëshe me një
   *     hap të ruajtur nuk dëgjohet dot pa internet — pra "e shkarkuar" do
   *     të ishte premtim i rremë pikërisht atje ku premtimi matet.
   */
  const downloadedSessions = useMemo(
    () =>
      savedSessions.filter(
        (session) =>
          session.blocks.length > 0 && session.blocks.every((b) => downloads.data[b.id])
      ),
    [savedSessions, downloads.data]
  );

  const value = useMemo(
    () => ({
      isFavorite,
      toggleFavorite,
      favoriteItems,
      isDownloaded,
      toggleDownload,
      removeDownload,
      removeSessionDownloads,
      downloadedItems,
      downloadedSessions,
      savedSessions,
      saveSession,
      removeSession,
    }),
    [
      isFavorite,
      toggleFavorite,
      favoriteItems,
      isDownloaded,
      toggleDownload,
      removeDownload,
      removeSessionDownloads,
      downloadedItems,
      downloadedSessions,
      savedSessions,
      saveSession,
      removeSession,
    ]
  );

  return <CollectionsContext.Provider value={value}>{children}</CollectionsContext.Provider>;
}

export function useCollections() {
  const ctx = useContext(CollectionsContext);
  if (!ctx) throw new Error("useCollections duhet të përdoret brenda <CollectionsProvider>");
  return ctx;
}
