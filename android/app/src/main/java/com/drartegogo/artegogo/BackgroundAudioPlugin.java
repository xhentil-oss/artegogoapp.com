package com.drartegogo.artegogo;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Ura mes faqes dhe `PlaybackService`.
 *
 * Faqja thotë çfarë po luhet (`start`, `update`, `stop`); shërbimi ia kthen
 * shtypjet e ekranit të kyçur si ngjarje `action`.
 */
@CapacitorPlugin(name = "BackgroundAudio")
public class BackgroundAudioPlugin extends Plugin {

    private static final int KERKESA_E_NJOFTIMEVE = 4102;

    @Override
    public void load() {
        PlaybackService.degjuesi = (veprimi, pozicioniMs) -> {
            JSObject o = new JSObject();
            o.put("action", veprimi);
            o.put("position", pozicioniMs / 1000.0);
            notifyListeners("action", o);
        };
    }

    @PluginMethod
    public void start(PluginCall call) {
        kerkoLejenENjoftimeve();

        Context ctx = getContext();
        Intent i = new Intent(ctx, PlaybackService.class).setAction(PlaybackService.ACTION_START);
        i.putExtra("title", call.getString("title", "Ndiej"));
        i.putExtra("subtitle", call.getString("subtitle", ""));
        i.putExtra("playing", Boolean.TRUE.equals(call.getBoolean("playing", true)));
        i.putExtra("position", milisekonda(call, "position"));
        i.putExtra("duration", milisekonda(call, "duration"));
        i.putExtra("hasNext", Boolean.TRUE.equals(call.getBoolean("hasNext", false)));
        i.putExtra("hasPrev", Boolean.TRUE.equals(call.getBoolean("hasPrev", false)));

        try {
            ContextCompat.startForegroundService(ctx, i);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Shërbimi i luajtjes nuk u nis.", e);
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        final String titulli = call.getString("title", "");
        final String nentitulli = call.getString("subtitle", "");
        final boolean luan = Boolean.TRUE.equals(call.getBoolean("playing", false));
        final long pozicioni = milisekonda(call, "position");
        final long kohezgjatja = milisekonda(call, "duration");
        final boolean tjeter = Boolean.TRUE.equals(call.getBoolean("hasNext", false));
        final boolean para = Boolean.TRUE.equals(call.getBoolean("hasPrev", false));

        getActivity().runOnUiThread(() -> {
            PlaybackService s = PlaybackService.instanca;
            if (s != null) s.perditeso(titulli, nentitulli, luan, pozicioni, kohezgjatja, tjeter, para);
        });
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ndal();
        call.resolve();
    }

    private void ndal() {
        try {
            Context ctx = getContext();
            ctx.stopService(new Intent(ctx, PlaybackService.class));
        } catch (RuntimeException e) {
            /* pa pasojë */
        }
    }

    /** Faqja flet me sekonda; Android-i me milisekonda. */
    private static long milisekonda(PluginCall call, String emri) {
        Double v = call.getDouble(emri, 0.0);
        if (v == null || v.isNaN() || v.isInfinite() || v < 0) return 0;
        return Math.round(v * 1000.0);
    }

    /**
     * Android 13+ e kërkon lejen që kartela e luajtjes të duket.
     *
     * Shërbimi niset pa pritur përgjigjen: ai punon edhe kur leja refuzohet —
     * zëri mbrohet njësoj, vetëm kartela nuk shfaqet.
     */
    private void kerkoLejenENjoftimeve() {
        if (Build.VERSION.SDK_INT < 33) return;
        try {
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED) return;
            ActivityCompat.requestPermissions(
                getActivity(),
                new String[] { Manifest.permission.POST_NOTIFICATIONS },
                KERKESA_E_NJOFTIMEVE);
        } catch (RuntimeException e) {
            /* pa pasojë */
        }
    }

    @Override
    protected void handleOnDestroy() {
        PlaybackService.degjuesi = null;
        ndal();
        super.handleOnDestroy();
    }
}
