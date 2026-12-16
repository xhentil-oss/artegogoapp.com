package com.drartegogo.artegogo;

import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        /* Para `super`: Capacitor-i i ngarkon shtojcat gjatë krijimit. */
        registerPlugin(BackgroundAudioPlugin.class);
        super.onCreate(savedInstanceState);

        /*
         * Procesi që vizaton faqen mbahet i rëndësishëm EDHE kur ekrani fiket.
         *
         * Zëri i meditimit luhet atje. Me rregullin e parazgjedhur sistemi
         * mund t'ia ulë përparësinë sapo faqja nuk duket më — pikërisht kur
         * telefoni futet në xhep.
         */
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getBridge() != null) {
            try {
                getBridge().getWebView().setRendererPriorityPolicy(
                    WebView.RENDERER_PRIORITY_IMPORTANT, false);
            } catch (RuntimeException e) {
                /* WebView i vjetër — mbetet rregulli i parazgjedhur. */
            }
        }
    }
}
