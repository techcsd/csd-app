package com.constructorasd.csdapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    // WV-GUARD — La app está construida con Angular 21, cuyo piso de soporte es
    // "baseline widely available" (~Chromium 111, ver @angular/build
    // supported-browsers.js). En WebViews más viejos el bundle usa sintaxis/APIs
    // que ese Chromium no entiende (??= → 85, Object.hasOwn → 93, y features de
    // runtime hasta ~111) y NO se parsea → pantalla en BLANCO sin pista alguna.
    // Detectamos el WebView viejo ANTES de cargar la app y mostramos una pantalla
    // nativa clara con botón para actualizar. Ver reporte QA 2026-08-03 (Huawei
    // STK-LX3 con Chromium 81). El umbral iguala el piso real de Angular 21.
    private static final int MIN_CHROMIUM_MAJOR = 111;

    // AL6-fix — bandera de primer plano leída por CsdMessagingService: si la app
    // está visible cuando llega la push de alarma, la deja al overlay in-app (JS);
    // si está en background, el servicio dispara la alarma nativa full-screen.
    public static volatile boolean isForeground = false;

    @Override
    public void onResume() {
        super.onResume();
        isForeground = true;
    }

    @Override
    public void onPause() {
        super.onPause();
        isForeground = false;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // V3/CI7: register the APK self-installer ONLY on the `apk` channel. The
        // flavor-specific ChannelInstaller (src/apk/java registers it; src/play/java
        // is a no-op) keeps the ApkInstallerPlugin out of the Play build entirely.
        ChannelInstaller.register(this);
        // P1/P2: deep-link a los ajustes de la app (permiso denegado permanente).
        registerPlugin(AppSettingsPlugin.class);
        // AL6: alarma dominical autónoma (AlarmManager exacto + full-screen).
        registerPlugin(AlarmSchedulerPlugin.class);
        // CZ7: FLAG_SECURE dinámico mientras el Vault muestra secretos.
        registerPlugin(ScreenSecurityPlugin.class);
        // EJ4: grabadora de reuniones con servicio en primer plano (pantalla apagada).
        registerPlugin(MeetingRecorderPlugin.class);
        super.onCreate(savedInstanceState);

        // AQ1 — canal de notificaciones de ALTA importancia (heads-up + sonido) para
        // las push dirigidas al usuario (mensajes, entregas, rutas, consumo anormal,
        // nueva versión…). Se registra SIEMPRE (aunque el WebView sea viejo) para que
        // el sonido/aviso con la app cerrada funcione. FCM lo usa por defecto vía el
        // meta-data del manifest (default_notification_channel_id = avisos_csd).
        ensurePushChannel();

        // AL6-fix — crear SIEMPRE al arranque el canal de ALARMA de inspección
        // ('alarma_inspeccion': sonido de alarma, IMPORTANCE_HIGH, bypass DnD). Antes
        // solo se creaba de forma perezosa cuando la alarma NATIVA disparaba; por eso
        // la push dominical (data.channel_id='alarma_inspeccion') caía al canal por
        // defecto 'avisos_csd' y llegaba SILENCIOSA (solo badge) con la app cerrada.
        // Creándolo aquí, la push de fondo suena como despertador y hace heads-up.
        try { WeeklyAlarm.ensureChannel(getApplicationContext()); } catch (Exception ignored) {}

        // WV-GUARD: si el WebView es demasiado viejo para Angular 21, reemplazamos
        // la vista del bridge por un mensaje nativo accionable (el WebView del
        // bridge queda descartado; su SyntaxError en JS es inofensivo a nivel
        // nativo). No seguimos con el resto del setup del WebView.
        int major = webViewChromiumMajor();
        if (major > 0 && major < MIN_CHROMIUM_MAJOR) {
            showUnsupportedWebViewScreen(major);
            return;
        }

        // AA16 — el WebView re-preguntaba por el micrófono/cámara en CADA grabación
        // (getUserMedia) porque no concedía el recurso automáticamente. El permiso
        // REAL lo controla Android a nivel de app (RECORD_AUDIO/CAMERA, pedido una
        // sola vez por PermisoGateService); una vez otorgado, el WebView de NUESTRO
        // propio PWA no debe volver a preguntar. Extendemos el WebChromeClient de
        // Capacitor (conserva file chooser, diálogos JS, etc.) y solo autoconcedemos
        // el recurso solicitado.
        getBridge()
            .getWebView()
            .setWebChromeClient(
                new BridgeWebChromeClient(getBridge()) {
                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        runOnUiThread(() -> request.grant(request.getResources()));
                    }
                });

        // AO7 — TOPE de la escala de fuente del sistema. El WebView refleja el
        // "Tamaño de fuente" de Ajustes de Android como textZoom (ej. 130 = 130%).
        // Con escalas muy grandes (caso RAMIREZ) los tiles y textos reventaban el
        // layout. Capamos a 140% para conservar algo de accesibilidad SIN destruir la
        // distribución (el CSS ya degrada con elipsis/columnas fluidas). Ajustable.
        capTextZoom();
    }

    /** AQ1/CK10 — id del canal de avisos de alta importancia (heads-up + sonido).
     *  v2: la importancia de un canal NO se puede subir tras crearlo, así que
     *  versionamos el id (avisos_csd → avisos_csd_v2) y borramos el viejo. */
    private static final String PUSH_CHANNEL_ID = "avisos_csd_v2";
    /** CK10 — id del canal v1 a borrar (reemplazado por avisos_csd_v2). */
    private static final String PUSH_CHANNEL_ID_LEGACY = "avisos_csd";

    /**
     * AQ1/CK10 — crea (idempotente) el canal de notificaciones de la app con
     * importancia ALTA: sonido de notificación del sistema, vibración, luces,
     * visible en pantalla de bloqueo y con badge. En Android 8+ el canal manda
     * sobre la importancia; sin esto las push llegaban silenciosas y sin banner
     * emergente. El sonido/vibración respeta los ajustes del sistema y del propio
     * canal (el usuario puede bajarlos desde Ajustes de la app).
     */
    private void ensurePushChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;
            // CK10 — borra el canal v1 (su importancia ya no se puede elevar). Una vez
            // creado el v2 esto es no-op (el v1 ya no existe).
            try { nm.deleteNotificationChannel(PUSH_CHANNEL_ID_LEGACY); } catch (Exception ignored2) {}
            if (nm.getNotificationChannel(PUSH_CHANNEL_ID) != null) return;
            NotificationChannel ch = new NotificationChannel(
                PUSH_CHANNEL_ID, "Avisos y mensajes", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Mensajes, entregas, rutas y alertas de la app.");
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] {0, 250, 150, 250});
            ch.enableLights(true);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            ch.setShowBadge(true);
            Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            ch.setSound(sound, attrs);
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {
            // nunca romper el arranque por el canal
        }
    }

    /** AO7 — limita el textZoom (escala de fuente del sistema) a un máximo razonable. */
    private void capTextZoom() {
        try {
            WebSettings ws = getBridge().getWebView().getSettings();
            ws.setTextZoom(Math.min(ws.getTextZoom(), 140));
        } catch (Exception ignored) {
            // nunca romper el arranque por esto
        }
    }

    /**
     * WV-GUARD — Major version del motor Chromium del WebView actual (ej. 81 de
     * "81.0.4044.138"), o -1 si no se puede determinar (API < 26 o sin proveedor).
     * En esos casos NO bloqueamos (devolvemos -1) para no romper equipos válidos.
     */
    private int webViewChromiumMajor() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return -1;
            PackageInfo pkg = WebView.getCurrentWebViewPackage();
            if (pkg == null || pkg.versionName == null) return -1;
            String major = pkg.versionName.split("\\.")[0];
            return Integer.parseInt(major.trim());
        } catch (Exception e) {
            return -1;
        }
    }

    /**
     * WV-GUARD — Pantalla nativa (sin depender de la app web) que le explica al
     * usuario, en español claro, que su "Android System WebView" está viejo y le
     * da un botón para actualizarlo en la tienda. Se construye en código para no
     * depender de recursos/layout que quizá tampoco carguen.
     */
    private void showUnsupportedWebViewScreen(int major) {
        int pad = dp(24);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#121212"));
        root.setPadding(pad, pad, pad, pad);

        TextView emoji = new TextView(this);
        emoji.setText("⚠️");
        emoji.setTextSize(TypedValue.COMPLEX_UNIT_SP, 48);
        emoji.setGravity(Gravity.CENTER);
        root.addView(emoji);

        TextView title = new TextView(this);
        title.setText("Actualiza el navegador del sistema");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(16), 0, dp(12));
        root.addView(title);

        TextView body = new TextView(this);
        body.setText(
            "Esta app necesita una versión más nueva de “Android System WebView” "
                + "para poder funcionar.\n\nLa versión de tu equipo (" + major + ") es muy vieja "
                + "y por eso la pantalla sale en blanco.\n\nToca ACTUALIZAR, instala la actualización "
                + "y vuelve a abrir la app. Si no te deja, pídele ayuda a Tecnología.");
        body.setTextColor(Color.parseColor("#C9C9C9"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(dp(4), 1f);
        root.addView(body);

        Button update = new Button(this);
        update.setText("ACTUALIZAR");
        update.setAllCaps(true);
        update.setTextColor(Color.parseColor("#121212"));
        update.setBackgroundColor(Color.parseColor("#FF5F00"));
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(56));
        bp.topMargin = dp(28);
        update.setLayoutParams(bp);
        update.setOnClickListener((View v) -> openWebViewUpdate());
        root.addView(update);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#121212"));
        scroll.addView(root);
        setContentView(scroll);
    }

    /** WV-GUARD — Abre la ficha de "Android System WebView" en la tienda (Play, o
     * el navegador como respaldo) para que el usuario la actualice. */
    private void openWebViewUpdate() {
        String id = "com.google.android.webview";
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + id));
            i.setPackage("com.android.vending");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=" + id))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception ignored) {
            }
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
