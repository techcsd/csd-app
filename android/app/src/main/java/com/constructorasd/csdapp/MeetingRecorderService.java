package com.constructorasd.csdapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * EJ4 — Grabadora de reuniones presenciales con SERVICIO EN PRIMER PLANO (tipo micrófono).
 * Sigue grabando con la pantalla apagada y con otra app abierta. Parte el audio en trozos de
 * 5 min (m4a/AAC mono 16 kHz) guardados al instante en `files/reuniones/<grabacion>/<orden>.m4a`
 * y deja un `meta.json` por grabación para poder RECUPERARLA si la app se cierra. La app (JS)
 * se entera de cada trozo por el plugin `MeetingRecorder` y lo sube por el outbox.
 * Notificación persistente con cronómetro y acciones Pausar/Reanudar y Terminar.
 */
public class MeetingRecorderService extends Service {

    public static final String ACTION_START = "com.constructorasd.csdapp.REUNION_START";
    public static final String ACTION_PAUSE = "com.constructorasd.csdapp.REUNION_PAUSE";
    public static final String ACTION_RESUME = "com.constructorasd.csdapp.REUNION_RESUME";
    public static final String ACTION_STOP = "com.constructorasd.csdapp.REUNION_STOP";
    public static final String EXTRA_GRABACION = "grabacion_id";

    static final int NOTIF_ID = 7401;
    static final String CHANNEL_ID = "grabando_reunion";
    static final long PART_MS = 5L * 60L * 1000L;
    static final long MAX_MS = 3L * 60L * 60L * 1000L;

    /** El plugin se registra aquí para avisar a JS (puede ser null si la app no está viva). */
    public interface Listener {
        void onPart(String grabacionId, int orden, String relPath, int segundos);
        void onState(String estado, String error);
    }

    static volatile Listener listener;
    static volatile String estado = "idle"; // idle | grabando | pausada
    static volatile String grabacionIdActual = null;
    static volatile int ordenActual = 0;
    private static volatile long closedMs = 0;
    private static volatile long segAccumMs = 0;
    private static volatile long segStartElapsed = 0;
    private static volatile MediaRecorder recorderRef = null;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaRecorder recorder;
    private File dir;
    private JSONArray partes = new JSONArray();
    private long inicioWall = 0;

    private final Runnable rotar = new Runnable() {
        @Override
        public void run() {
            if (!"grabando".equals(estado)) return;
            cerrarParte();
            if (closedMs >= MAX_MS) {
                terminar("limite");
            } else {
                iniciarParte(ordenActual + 1);
                programarRotacion();
            }
        }
    };

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_START.equals(action)) {
            String id = intent.getStringExtra(EXTRA_GRABACION);
            if (id != null && !"grabando".equals(estado) && !"pausada".equals(estado)) empezar(id);
        } else if (ACTION_PAUSE.equals(action)) {
            pausar();
        } else if (ACTION_RESUME.equals(action)) {
            reanudar();
        } else if (ACTION_STOP.equals(action)) {
            terminar(null);
        } else if (intent == null && !"grabando".equals(estado) && !"pausada".equals(estado)) {
            // Reinicio del sistema sin estado: nada que seguir.
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    // ── Ciclo de grabación ────────────────────────────────────────────────────────────────

    private void empezar(String id) {
        try {
            dir = new File(getFilesDir(), "reuniones/" + id);
            if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("no se pudo crear la carpeta");
            grabacionIdActual = id;
            closedMs = 0;
            segAccumMs = 0;
            ordenActual = 0;
            partes = new JSONArray();
            inicioWall = System.currentTimeMillis();
            crearCanal();
            iniciarForeground(false);
            iniciarParte(0);
            estado = "grabando";
            guardarMeta("grabando");
            programarRotacion();
            avisarEstado(null);
        } catch (Exception e) {
            fallar("No se pudo iniciar la grabación: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void iniciarParte(int orden) {
        ordenActual = orden;
        File f = new File(dir, orden + ".m4a");
        try {
            MediaRecorder r = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? new MediaRecorder(this) : new MediaRecorder();
            r.setAudioSource(MediaRecorder.AudioSource.MIC);
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            r.setAudioChannels(1);
            r.setAudioSamplingRate(16000);
            r.setAudioEncodingBitRate(32000);
            r.setOutputFile(f.getAbsolutePath());
            r.setOnErrorListener((mr, what, extra) -> fallar("Error del micrófono (" + what + ")"));
            r.prepare();
            r.start();
            recorder = r;
            recorderRef = r;
            segAccumMs = 0;
            segStartElapsed = SystemClock.elapsedRealtime();
        } catch (Exception e) {
            fallar("No se pudo abrir el micrófono: " + e.getMessage());
        }
    }

    private void programarRotacion() {
        handler.removeCallbacks(rotar);
        long resto = Math.max(1000L, PART_MS - segAccumMs);
        handler.postDelayed(rotar, resto);
    }

    /** Cierra el trozo actual y avisa a JS. */
    private void cerrarParte() {
        if (recorder == null) return;
        long segMs = segAccumMs + ("grabando".equals(estado) ? SystemClock.elapsedRealtime() - segStartElapsed : 0);
        int orden = ordenActual;
        try {
            recorder.stop();
        } catch (RuntimeException ignored) {
            // stop() demasiado pronto: el trozo queda vacío y se descarta abajo.
        }
        try {
            recorder.release();
        } catch (Exception ignored) {
            // ya liberado
        }
        recorder = null;
        recorderRef = null;
        File f = new File(dir, orden + ".m4a");
        int seg = (int) Math.round(segMs / 1000.0);
        if (seg < 1 || !f.exists() || f.length() < 512) {
            if (f.exists()) //noinspection ResultOfMethodCallIgnored
                f.delete();
            return;
        }
        closedMs += segMs;
        segAccumMs = 0;
        String rel = "reuniones/" + grabacionIdActual + "/" + orden + ".m4a";
        try {
            JSONObject p = new JSONObject();
            p.put("orden", orden);
            p.put("path", rel);
            p.put("segundos", seg);
            partes.put(p);
            guardarMeta("grabando");
        } catch (Exception ignored) {
            // meta best-effort: el trozo ya está en disco
        }
        Listener l = listener;
        if (l != null) l.onPart(grabacionIdActual, orden, rel, seg);
    }

    private void pausar() {
        if (!"grabando".equals(estado) || recorder == null) return;
        try {
            recorder.pause();
            segAccumMs += SystemClock.elapsedRealtime() - segStartElapsed;
            handler.removeCallbacks(rotar);
            estado = "pausada";
            guardarMeta("pausada");
            actualizarNotificacion(true);
            avisarEstado(null);
        } catch (Exception e) {
            fallar("No se pudo pausar: " + e.getMessage());
        }
    }

    private void reanudar() {
        if (!"pausada".equals(estado) || recorder == null) return;
        try {
            recorder.resume();
            segStartElapsed = SystemClock.elapsedRealtime();
            estado = "grabando";
            guardarMeta("grabando");
            programarRotacion();
            actualizarNotificacion(false);
            avisarEstado(null);
        } catch (Exception e) {
            fallar("No se pudo reanudar: " + e.getMessage());
        }
    }

    private void terminar(String motivo) {
        handler.removeCallbacks(rotar);
        if (recorder != null) cerrarParte(); // en pausa, segAccumMs ya trae lo grabado antes de pausar
        guardarMeta("terminada");
        estado = "idle";
        avisarEstado(motivo);
        stopForeground(true);
        stopSelf();
    }

    private void fallar(String mensaje) {
        handler.removeCallbacks(rotar);
        if (recorder != null) {
            try {
                cerrarParte();
            } catch (Exception ignored) {
                // best-effort
            }
        }
        guardarMeta("interrumpida");
        estado = "idle";
        avisarEstado(mensaje);
        stopForeground(true);
        stopSelf();
    }

    private void avisarEstado(String error) {
        Listener l = listener;
        if (l != null) l.onState(estado, error);
    }

    // ── Persistencia para recuperar ───────────────────────────────────────────────────────────

    private void guardarMeta(String est) {
        if (dir == null) return;
        try {
            JSONObject m = new JSONObject();
            m.put("grabacion_id", grabacionIdActual);
            m.put("estado", est);
            m.put("inicio", inicioWall);
            m.put("segundos", Math.round(closedMs / 1000.0));
            m.put("partes", partes);
            File tmp = new File(dir, "meta.json.tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(m.toString().getBytes(StandardCharsets.UTF_8));
            }
            File meta = new File(dir, "meta.json");
            //noinspection ResultOfMethodCallIgnored
            tmp.renameTo(meta);
        } catch (Exception ignored) {
            // best-effort
        }
    }

    // ── Notificación persistente ──────────────────────────────────────────────────────────────

    private void crearCanal() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Grabando reunión", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("Aviso mientras se graba una reunión");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private PendingIntent accion(String action, int req) {
        Intent i = new Intent(this, MeetingRecorderService.class).setAction(action);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? PendingIntent.getForegroundService(this, req, i, fl)
            : PendingIntent.getService(this, req, i, fl);
    }

    private Notification construirNotificacion(boolean enPausa) {
        Intent abrir = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent contenido = PendingIntent.getActivity(this, 0, abrir, fl);
        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(enPausa ? "Reunión en pausa" : "Grabando reunión")
            .setContentText(enPausa ? "Toca para continuar" : "Sigue grabando con la pantalla apagada")
            .setContentIntent(contenido)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE);
        if (!enPausa) {
            b.setUsesChronometer(true).setShowWhen(true).setWhen(System.currentTimeMillis() - (closedMs + segAccumMs));
        }
        b.addAction(new Notification.Action.Builder(null, enPausa ? "Reanudar" : "Pausar", accion(enPausa ? ACTION_RESUME : ACTION_PAUSE, 1)).build());
        b.addAction(new Notification.Action.Builder(null, "Terminar", accion(ACTION_STOP, 2)).build());
        return b.build();
    }

    private void iniciarForeground(boolean enPausa) {
        Notification n = construirNotificacion(enPausa);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void actualizarNotificacion(boolean enPausa) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID, construirNotificacion(enPausa));
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // La app se cerró desde «recientes»: la grabación SIGUE (es lo que se pidió); no hacemos nada.
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(rotar);
        if (recorder != null) {
            try {
                cerrarParte();
            } catch (Exception ignored) {
                // best-effort al destruir
            }
        }
        if ("grabando".equals(estado) || "pausada".equals(estado)) {
            guardarMeta("interrumpida");
            estado = "idle";
        }
        super.onDestroy();
    }

    // ── Estado para el plugin ───────────────────────────────────────────────────────────────

    /** Segundos grabados hasta ahora (trozos cerrados + el actual). */
    static int segundosTotales() {
        long ms = closedMs + segAccumMs;
        if ("grabando".equals(estado)) ms += SystemClock.elapsedRealtime() - segStartElapsed;
        return (int) Math.round(ms / 1000.0);
    }

    /** Nivel de audio 0–100 (para la onda en pantalla). */
    static int nivel() {
        MediaRecorder r = recorderRef;
        if (r == null || !"grabando".equals(estado)) return 0;
        try {
            int amp = r.getMaxAmplitude();
            return (int) Math.min(100, Math.round(amp / 327.67));
        } catch (Exception e) {
            return 0;
        }
    }
}
