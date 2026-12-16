package com.drartegogo.artegogo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * LUAJTJA NË SFOND — shërbimi në plan të parë.
 *
 * Zëri luhet nga faqja brenda WebView-it. Me ekranin e fikur, Android-i ia
 * kufizon rrjetin dhe procesorin një aplikacioni pa shërbim në plan të parë:
 * bufferi mbaron, kërkesa për hapin tjetër mbetet pezull, dhe meditimi hesht
 * derisa të ndizet ekrani (raportuar nga klienti më 16 dhjetor 2026, v1.0.8).
 *
 * Ky shërbim nuk luan asgjë vetë. I thotë sistemit se këtu po dëgjohet media:
 *   · njoftimi i përhershëm e mban procesin në plan të parë, me rrjetin hapur;
 *   · kyçi i procesorit dhe ai i Wi-Fi-t nuk i lënë të flenë gjatë luajtjes;
 *   · sesioni i medias nxjerr kontrollet te ekrani i kyçur dhe ia kthen
 *     shtypjet faqes, përmes `BackgroundAudioPlugin`.
 */
public class PlaybackService extends Service {

    static final String ACTION_START = "com.drartegogo.artegogo.luajtja.NIS";
    static final String ACTION_CMD = "com.drartegogo.artegogo.luajtja.KOMANDE";
    static final String EXTRA_CMD = "komanda";

    private static final String KANALI = "luajtja";
    private static final int NJOFTIMI = 4101;

    /** Kyçet mbahen edhe pak pas pauzës: kalimi mes dy hapave është pauzë e shkurtër. */
    private static final long LIRIMI_PAS_PAUZES_MS = 90_000L;
    /** Tavan sigurie: një kyç i harruar nuk duhet ta mbajë telefonin zgjuar gjithë natën. */
    private static final long KYCI_MAX_MS = 6L * 60L * 60L * 1000L;

    /** Kush i dëgjon shtypjet e ekranit të kyçur. */
    interface Degjuesi {
        void veprim(String veprimi, long pozicioniMs);
    }

    static volatile Degjuesi degjuesi;
    static volatile PlaybackService instanca;

    private final Handler dora = new Handler(Looper.getMainLooper());
    private final Runnable liroKycet = this::liro;

    private MediaSessionCompat sesioni;
    private PowerManager.WakeLock kyciProcesorit;
    private WifiManager.WifiLock kyciWifi;

    private String titulli = "Ndiej";
    private String nentitulli = "";
    private boolean poLuan = false;
    private long pozicioniMs = 0;
    private long kohezgjatjaMs = 0;
    private boolean kaTjeter = false;
    private boolean kaPara = false;

    @Override
    public void onCreate() {
        super.onCreate();
        instanca = this;
        krijoKanalin();

        sesioni = new MediaSessionCompat(this, "Ndiej");
        sesioni.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { njofto("play", 0); }
            @Override public void onPause() { njofto("pause", 0); }
            @Override public void onStop() { njofto("pause", 0); }
            @Override public void onSkipToNext() { njofto("next", 0); }
            @Override public void onSkipToPrevious() { njofto("previous", 0); }
            @Override public void onSeekTo(long pos) { njofto("seek", pos); }
        });
        sesioni.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_CMD.equals(intent.getAction())) {
            String komanda = intent.getStringExtra(EXTRA_CMD);
            if (komanda != null) njofto(komanda, 0);
        } else if (intent != null) {
            lexo(intent);
        }

        /* Thirret gjithmonë: një shërbim i nisur me `startForegroundService`
           duhet të dalë në plan të parë brenda pak sekondash, përndryshe
           sistemi e rrëzon aplikacionin. */
        if (!dilNePlanTePare()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        zbato();
        return START_NOT_STICKY;
    }

    /** Gjendja e re nga faqja — thirret drejtpërdrejt nga shtojca. */
    void perditeso(String titull, String nentitull, boolean luan, long pozicion,
                   long kohezgjatje, boolean tjeter, boolean para) {
        if (titull != null && !titull.isEmpty()) titulli = titull;
        nentitulli = nentitull == null ? "" : nentitull;
        poLuan = luan;
        pozicioniMs = Math.max(0, pozicion);
        kohezgjatjaMs = Math.max(0, kohezgjatje);
        kaTjeter = tjeter;
        kaPara = para;

        zbato();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            try {
                nm.notify(NJOFTIMI, njoftimi());
            } catch (RuntimeException e) {
                /* Pa lejen e njoftimeve shërbimi vazhdon; vetëm kartela nuk duket. */
            }
        }
    }

    private void lexo(Intent i) {
        String t = i.getStringExtra("title");
        if (t != null && !t.isEmpty()) titulli = t;
        String n = i.getStringExtra("subtitle");
        nentitulli = n == null ? "" : n;
        poLuan = i.getBooleanExtra("playing", true);
        pozicioniMs = Math.max(0, i.getLongExtra("position", 0));
        kohezgjatjaMs = Math.max(0, i.getLongExtra("duration", 0));
        kaTjeter = i.getBooleanExtra("hasNext", false);
        kaPara = i.getBooleanExtra("hasPrev", false);
    }

    private boolean dilNePlanTePare() {
        try {
            int lloji = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                : 0;
            ServiceCompat.startForeground(this, NJOFTIMI, njoftimi(), lloji);
            return true;
        } catch (RuntimeException e) {
            /* Android 12+ e ndalon nisjen nga sfondi. Faqja vazhdon si më parë. */
            return false;
        }
    }

    /** Sesioni dhe kyçet ndjekin gjendjen e fundit. */
    private void zbato() {
        long veprime = PlaybackStateCompat.ACTION_PLAY
            | PlaybackStateCompat.ACTION_PAUSE
            | PlaybackStateCompat.ACTION_PLAY_PAUSE
            | PlaybackStateCompat.ACTION_SEEK_TO;
        if (kaTjeter) veprime |= PlaybackStateCompat.ACTION_SKIP_TO_NEXT;
        if (kaPara) veprime |= PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS;

        sesioni.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(veprime)
            .setState(
                poLuan ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED,
                pozicioniMs,
                poLuan ? 1f : 0f)
            .build());

        MediaMetadataCompat.Builder meta = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, titulli)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, "Arte Gogo")
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, nentitulli);
        if (kohezgjatjaMs > 0) {
            meta.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, kohezgjatjaMs);
        }
        sesioni.setMetadata(meta.build());

        dora.removeCallbacks(liroKycet);
        if (poLuan) {
            kyc();
        } else {
            /* Jo menjëherë: mes dy hapave të një seance luajtja ndalet për një
               çast, dhe pa kyç kërkesa për hapin tjetër do të mbetej pezull. */
            dora.postDelayed(liroKycet, LIRIMI_PAS_PAUZES_MS);
        }
    }

    private void kyc() {
        try {
            if (kyciProcesorit == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    kyciProcesorit = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ndiej:luajtja");
                    kyciProcesorit.setReferenceCounted(false);
                }
            }
            if (kyciProcesorit != null) kyciProcesorit.acquire(KYCI_MAX_MS);
        } catch (RuntimeException e) {
            /* Pa kyç luajtja vazhdon; vetëm është më pak e mbrojtur. */
        }

        try {
            if (kyciWifi == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    kyciWifi = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "ndiej:luajtja");
                    kyciWifi.setReferenceCounted(false);
                }
            }
            if (kyciWifi != null && !kyciWifi.isHeld()) kyciWifi.acquire();
        } catch (RuntimeException e) {
            /* si më lart */
        }
    }

    private void liro() {
        try {
            if (kyciProcesorit != null && kyciProcesorit.isHeld()) kyciProcesorit.release();
        } catch (RuntimeException e) { /* pa pasojë */ }
        try {
            if (kyciWifi != null && kyciWifi.isHeld()) kyciWifi.release();
        } catch (RuntimeException e) { /* pa pasojë */ }
    }

    private Notification njoftimi() {
        int pandryshueshem = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_IMMUTABLE
            : 0;

        Intent hap = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent hapAppin = PendingIntent.getActivity(
            this, 0, hap, PendingIntent.FLAG_UPDATE_CURRENT | pandryshueshem);

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, KANALI)
            .setSmallIcon(R.drawable.ic_stat_ndiej)
            .setContentTitle(titulli)
            .setContentText(nentitulli.isEmpty() ? "Arte Gogo" : nentitulli)
            .setContentIntent(hapAppin)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(poLuan);

        int numri = 0;
        int luajPauze = 0;
        if (kaPara) {
            b.addAction(android.R.drawable.ic_media_previous, "Para", komanda("previous", 1, pandryshueshem));
            numri++;
        }
        luajPauze = numri;
        b.addAction(
            poLuan ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
            poLuan ? "Pauzë" : "Luaj",
            komanda(poLuan ? "pause" : "play", 2, pandryshueshem));
        numri++;
        if (kaTjeter) {
            b.addAction(android.R.drawable.ic_media_next, "Tjetri", komanda("next", 3, pandryshueshem));
            numri++;
        }

        androidx.media.app.NotificationCompat.MediaStyle stili =
            new androidx.media.app.NotificationCompat.MediaStyle()
                .setMediaSession(sesioni.getSessionToken());
        if (numri == 3) stili.setShowActionsInCompactView(0, 1, 2);
        else if (numri == 2) stili.setShowActionsInCompactView(0, 1);
        else stili.setShowActionsInCompactView(luajPauze);
        b.setStyle(stili);

        return b.build();
    }

    private PendingIntent komanda(String emri, int kodi, int pandryshueshem) {
        Intent i = new Intent(this, PlaybackService.class)
            .setAction(ACTION_CMD)
            .putExtra(EXTRA_CMD, emri);
        /* Kodi dallon pauzën nga luajtja: të dyja përdorin të njëjtin vend,
           ndaj `UPDATE_CURRENT` e ndërron komandën bashkë me ikonën. */
        return PendingIntent.getService(
            this, kodi, i, PendingIntent.FLAG_UPDATE_CURRENT | pandryshueshem);
    }

    private void krijoKanalin() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        /* E ulët: pa tingull e pa dridhje — një meditim nuk duhet të bjerë zile. */
        NotificationChannel k = new NotificationChannel(
            KANALI, "Luajtja e meditimit", NotificationManager.IMPORTANCE_LOW);
        k.setDescription("Tregon meditimin që po dëgjohet dhe e mban zërin kur ekrani fiket.");
        k.setShowBadge(false);
        nm.createNotificationChannel(k);
    }

    private void njofto(String veprimi, long pozicioni) {
        Degjuesi d = degjuesi;
        if (d != null) d.veprim(veprimi, pozicioni);
    }

    /** Aplikacioni u hoq nga lista e të fundit: faqja nuk ekziston më, as zëri. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        dora.removeCallbacks(liroKycet);
        liro();
        if (sesioni != null) {
            sesioni.setActive(false);
            sesioni.release();
        }
        if (instanca == this) instanca = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
