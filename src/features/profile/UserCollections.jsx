import { Bookmark, Lock, Play, Sparkles, Trash2 } from "lucide-react";
import { T, radii } from "../../theme/tokens.js";
import { sx, circle } from "../../theme/styles.js";
import { tile } from "../../theme/gradients.js";
import { intentMeta } from "../../domain/intent.js";
import { totalMinutes } from "../../domain/sequence.js";
import { usePlayback } from "../../hooks/usePlayback.js";
import { useCollections } from "../../store/CollectionsContext.jsx";
import { SectionHead } from "../../components/ui/SectionHead.jsx";
import { CoverArt } from "../../components/art/CoverArt.jsx";

/**
 * Tri listat e përdoruesit te profili: të krijuara, të preferuara,
 * të shkarkuara. Secila fshihet kur është bosh — një titull mbi zbrazëti
 * nuk ndihmon askënd.
 */
export function UserCollections() {
  const {
    savedSessions,
    removeSession,
    favoriteItems,
    downloadedItems,
    downloadedSessions,
    isDownloaded,
    removeDownload,
    removeDownloads,
  } = useCollections();
  const { playItems, isLocked } = usePlayback();

  /*
   * ⚠️  EDHE NJË MEDITIM I SHKARKUAR KA NEVOJË PËR ABONIM.
   *
   *     Skedari rri te pajisja, ndaj dëgjimi nuk kërkon as rrjet as server —
   *     dhe pikërisht prandaj kyçja duhet të duket KËTU, mbi kartelë. Pa të,
   *     një abonim i mbaruar linte një buton "luaj" që i hapte paywall-in
   *     vetëm pasi shtypej: aksesi dukej i hapur dhe nuk ishte.
   *
   *     Shkarkimet NUK fshihen. Ato janë pune e përdoruesit, dhe nëse ai
   *     ri-abonohet i gjen aty — fshirja do të ishte dënim, jo mbrojtje.
   */

  /*
   * ⚠️  NJË KRIJIM I SHKARKUAR SHFAQET NJË HERË TË VETME — te "Të krijuara",
   *     me emrin që i vuri përdoruesi, dhe me shenjën "pa internet".
   *
   *     Më parë dilte dy herë: një rresht te "Të krijuara" dhe një tjetër te
   *     "Të shkarkuarat". Ideja ishte se njëra listë thotë ÇFARË ke ndërtuar
   *     dhe tjetra ÇFARË dëgjohet pa internet — por në ekran dukej thjesht
   *     si dyfishim, dhe klientja e tha troç më 11 dhjetor 2026: "bëje që të
   *     shfaqet vetëm si e krijuar, me emrin që i vura unë".
   *
   *     Prandaj "Të shkarkuarat" mban vetëm meditimet e shkarkuara një nga
   *     një. Hapat e një krijimi nuk dalin kurrë veç e veç me emrat e
   *     katalogut: ai nuk është emri me të cilin përdoruesi i kërkon.
   */
  /*
   * ⚠️  MBULON ÇDO KRIJIM, JO VETËM ATO TË SHKARKUARA TË PLOTA.
   *
   *     Më parë kushti ishte "krijimi i ka TË GJITHË hapat te pajisja".
   *     Mjaftonte një hap i pashkarkuar — ose një i shkarkuar veçmas para se
   *     seanca të ndërtohej — që të dy meditimet të rishfaqeshin te "Të
   *     shkarkuarat" me emrat e katalogut, pikërisht ankesa e 11 dhjetorit:
   *     "tek të krijuarat u ruajt «meditim», tek të shkarkuarat u ruajtën dy
   *     meditime më vete".
   *
   *     Tani një meditim që ndodhet brenda një krijimi shfaqet vetëm aty, me
   *     emrin e krijimit — dhe rreshti i krijimit e thotë vetë sa prej tij
   *     dëgjohet pa internet.
   */
  const brendaKrijimeve = new Set(
    savedSessions.flatMap((session) => session.blocks.map((b) => b.id))
  );
  const downloadedSingles = downloadedItems.filter((item) => !brendaKrijimeve.has(item.id));

  /** Sa hapa të një krijimi ndodhen te pajisja — 0, disa, ose të gjithë. */
  const saPaInternet = (session) => session.blocks.filter((b) => isDownloaded(b.id)).length;

  const downloadedCount = downloadedSingles.length + downloadedSessions.length;
  const nothing =
    savedSessions.length === 0 && favoriteItems.length === 0 && downloadedCount === 0;

  if (nothing) {
    /*
     * Dy karta bosh, jo një shënim i vetëm.
     *
     * ⚠️  Më parë këtu ishte një kuti e vetme që përmendte tri listat bashkë —
     *     e preferuara, e shkarkuar, e krijuar. Askush nuk mësonte prej saj SI
     *     mbushet secila. Tani secila e ka kartën e vet dhe shpjegon hapin.
     *     "Të shkarkuarat" nuk shfaqet bosh me qëllim: shkarkimi kërkon
     *     Premium, ndaj një kartë e tretë do të ishte reklamë, jo udhëzim.
     */
    return (
      <>
        <EmptyList
          icon={Bookmark}
          color={T.gold}
          title="Të preferuarat"
          text="Shto meditime me shenjën e bookmark-ut te faqja e meditimit — do të shfaqen këtu."
        />
        <EmptyList
          icon={Sparkles}
          color={T.accent}
          title="Të krijuara"
          text={'Krijo një meditim te "Krijo", dëgjoje deri në fund dhe ruaje me emër — do të shfaqet këtu.'}
        />
      </>
    );
  }

  return (
    <>
      {savedSessions.length > 0 && (
        <>
          <SectionHead flush title="Të" accent="krijuara" hint={`${savedSessions.length}`} />
          <List>
            {savedSessions.map((session) => (
              <Item
                key={session.id}
                label="Seanca jote"
                title={session.name}
                meta={`${totalMinutes(session.blocks)} min · ${session.blocks.length} hapa${
                  offlineShenja(saPaInternet(session), session.blocks.length)
                }`}
                intent={session.blocks[0]?.intent}
                locked={session.blocks.some(isLocked)}
                onPlay={() => playItems(session.blocks)}
                onRemove={() => removeSession(session.id)}
              />
            ))}
          </List>
        </>
      )}

      {favoriteItems.length > 0 && (
        <>
          <SectionHead flush title="Të" accent="preferuarat" hint={`${favoriteItems.length}`} />
          <List>
            {favoriteItems.map((item) => (
              <Item
                key={item.id}
                label="Meditim në Arte Gogo"
                title={item.title}
                meta={`${intentMeta(item.intent).label} · ${item.dur} min`}
                cover={item.cover}
                intent={item.intent}
                locked={isLocked(item)}
                onPlay={() => playItems(item)}
              />
            ))}
          </List>
        </>
      )}

      {downloadedCount > 0 && (
        <>
          <SectionHead flush title="Të" accent="shkarkuarat" hint={`${downloadedCount}`} />
          <List>
            {/*
              * ⚠️  KRIJIMI I SHKARKUAR RRI EDHE KËTU — një rresht i vetëm, me
              *     emrin që i vuri përdoruesi.
              *
              *     "Të krijuara" thotë ÇFARË ke ndërtuar; "Të shkarkuarat"
              *     thotë ÇFARË dëgjohet pa internet. E njëjta seancë i përket
              *     të dyjave, njësoj si një meditim i preferuar dhe i
              *     shkarkuar. Ajo që nuk del kurrë këtu janë hapat e tij veç e
              *     veç me emrat e katalogut.
              *
              *     Koshi këtu heq vetëm kopjen nga pajisja; krijimi mbetet te
              *     lista e vet. Koshi te "Të krijuara" i heq të dyja.
              */}
            {downloadedSessions.map((session) => (
              <Item
                key={`seanca-${session.id}`}
                label="Seanca jote"
                title={session.name}
                meta={`${totalMinutes(session.blocks)} min · ${session.blocks.length} hapa`}
                intent={session.blocks[0]?.intent}
                locked={session.blocks.some(isLocked)}
                onPlay={() => playItems(session.blocks)}
                /* Hapat jepen drejtpërdrejt nga rreshti që u vizatua: asnjë
                   kërkim te harta, asnjë mënyrë për të mos gjetur gjë. */
                onRemove={() => removeDownloads(session.blocks.map((b) => b.id))}
                removeLabel={`Hiq «${session.name}» nga pajisja`}
              />
            ))}

            {downloadedSingles.map((item) => (
              <Item
                key={item.id}
                label="Meditim në Arte Gogo"
                title={item.title}
                meta={`${intentMeta(item.intent).label} · ${item.dur} min`}
                cover={item.cover}
                intent={item.intent}
                locked={isLocked(item)}
                onPlay={() => playItems(item)}
                /* Hiqet nga pajisja pa u dashur të hapet vetë meditimi. */
                onRemove={() => removeDownload(item.id)}
              />
            ))}
          </List>
        </>
      )}
    </>
  );
}

/**
 * "· pa internet" kur seanca e plotë ndodhet te pajisja, "· 1/2 pa internet"
 * kur vetëm një pjesë.
 *
 * ⚠️  Pjesa nuk rrumbullakoset në "pa internet": një seancë dy-hapëshe me një
 *     hap të ruajtur ndalon në mes pikërisht atje ku premtimi matet.
 */
function offlineShenja(sa, gjithsej) {
  if (sa === 0) return "";
  return sa >= gjithsej ? " · pa internet" : ` · ${sa}/${gjithsej} pa internet`;
}

/** Kartë e zbrazët: kreu me ikonë dhe numër, poshtë hapi që e mbush. */
function EmptyList({ icon: Icon, color, title, text }) {
  return (
    <section style={{ ...sx.panel, borderRadius: radii.lg, marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon size={17} color={color} />
        <span style={{ color: T.ink, fontSize: 16, fontWeight: 800 }}>{title}</span>
        <span style={{ color: T.faint, fontSize: 13.5 }}>· 0</span>
      </div>
      <p
        style={{
          color: T.faint,
          fontSize: 13.5,
          lineHeight: 1.6,
          textAlign: "center",
          margin: "16px 6px 4px",
        }}
      >
        {text}
      </p>
    </section>
  );
}

function List({ children }) {
  /* Pa gutter të vetin: Profili e ka tashmë, ndaj lista rreshtohet
     drejtpërdrejt me titujt `flush` mbi të. */
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
      {children}
    </div>
  );
}

/**
 * Rreshti i listës — e njëjta formë si meditimi i bashkangjitur te postimet:
 * kapak katror, mbishkrim i vogël, titull, dhe poshtë çasti me kohëzgjatjen.
 */
function Item({ label, title, meta, cover, intent, locked = false, onPlay, onRemove, removeLabel }) {
  const colors = intentMeta(intent);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <button
        onClick={onPlay}
        className="ag-card"
        style={{
          ...sx.cardButton,
          ...sx.card,
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: 10,
          textAlign: "left",
        }}
      >
        {/* `CoverArt` bie vetë te peizazhi procedural kur fotoja mungon. */}
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 12,
            overflow: "hidden",
            position: "relative",
            flexShrink: 0,
          }}
        >
          <CoverArt intent={intent} image={cover} />
        </div>

        <div style={sx.flexText}>
          <div
            style={{
              color: T.faint,
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: 1.1,
              textTransform: "uppercase",
            }}
          >
            {label}
          </div>
          <div style={{ color: T.ink, fontSize: 14.5, fontWeight: 700, marginTop: 2, ...sx.truncate }}>
            {title}
          </div>
          <div style={{ color: T.sub, fontSize: 12, marginTop: 2 }}>{meta}</div>
        </div>

        {/* I kyçur: dryni zë vendin e trekëndëshit, dhe rrethi humb ngjyrën —
            ndryshe e njëjta kartelë e ndezur do të premtonte dëgjim. */}
        <div
          style={{
            ...circle(40, locked ? T.faint : tile(colors.g)),
            ...sx.center,
            flexShrink: 0,
          }}
        >
          {locked ? (
            <Lock size={16} color="#fff" />
          ) : (
            <Play size={17} color="#fff" style={{ marginLeft: 2 }} />
          )}
        </div>
      </button>

      {onRemove && (
        <button
          onClick={onRemove}
          aria-label={removeLabel ?? `Fshi ${title}`}
          className="ag-press"
          style={{ ...sx.bareButton, ...sx.center, width: 44, height: 44, flexShrink: 0 }}
        >
          <Trash2 size={18} color={T.faint} />
        </button>
      )}
    </div>
  );
}
