package com.constructorasd.csdapp;

import android.Manifest;
import android.content.Intent;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;

/**
 * EJ4 — Puente JS→nativo de la grabadora de reuniones (ver MeetingRecorderService).
 * start/pause/resume/stop + status (para el cronómetro y la onda) + pending (para RECUPERAR una
 * grabación que quedó a medias) + discard. Emite `parte` cada vez que se cierra un trozo de 5 min
 * y `estado` cuando cambia (grabando/pausada/idle, con el error si lo hubo).
 */
@CapacitorPlugin(
    name = "MeetingRecorder",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone"),
        @Permission(strings = { "android.permission.POST_NOTIFICATIONS" }, alias = "notifications")
    }
)
public class MeetingRecorderPlugin extends Plugin {

    @Override
    public void load() {
        MeetingRecorderService.listener = new MeetingRecorderService.Listener() {
            @Override
            public void onPart(String grabacionId, int orden, String relPath, int segundos) {
                JSObject o = new JSObject();
                o.put("grabacionId", grabacionId);
                o.put("orden", orden);
                o.put("path", relPath);
                o.put("segundos", segundos);
                notifyListeners("parte", o, true);
            }

            @Override
            public void onState(String estado, String error) {
                JSObject o = new JSObject();
                o.put("estado", estado);
                if (error != null) o.put("error", error);
                notifyListeners("estado", o, true);
            }
        };
    }

    @Override
    protected void handleOnDestroy() {
        // La grabación sigue en el servicio; solo se suelta el puente hacia JS.
        MeetingRecorderService.listener = null;
    }

    private boolean tieneMic() {
        return getPermissionState("microphone") == PermissionState.GRANTED;
    }

    private boolean notifOk() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState("notifications") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        if (tieneMic() && notifOk()) {
            resolverPermisos(call);
            return;
        }
        String[] alias = notifOk() ? new String[] { "microphone" } : new String[] { "microphone", "notifications" };
        requestPermissionForAliases(alias, call, "permisosCallback");
    }

    @PermissionCallback
    private void permisosCallback(PluginCall call) {
        resolverPermisos(call);
    }

    private void resolverPermisos(PluginCall call) {
        JSObject r = new JSObject();
        r.put("microphone", tieneMic());
        r.put("notifications", notifOk());
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String id = call.getString("grabacionId");
        if (id == null || id.isEmpty()) {
            call.reject("Falta el id de la grabación.");
            return;
        }
        if (!tieneMic()) {
            call.reject("Falta el permiso del micrófono.", "permiso_microfono");
            return;
        }
        Intent i = new Intent(getContext(), MeetingRecorderService.class)
            .setAction(MeetingRecorderService.ACTION_START)
            .putExtra(MeetingRecorderService.EXTRA_GRABACION, id);
        try {
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo iniciar el servicio de grabación: " + e.getMessage(), e);
        }
    }

    private void enviar(PluginCall call, String action) {
        try {
            Intent i = new Intent(getContext(), MeetingRecorderService.class).setAction(action);
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo enviar la orden: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        enviar(call, MeetingRecorderService.ACTION_PAUSE);
    }

    @PluginMethod
    public void resume(PluginCall call) {
        enviar(call, MeetingRecorderService.ACTION_RESUME);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        enviar(call, MeetingRecorderService.ACTION_STOP);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("estado", MeetingRecorderService.estado);
        r.put("grabacionId", MeetingRecorderService.grabacionIdActual);
        r.put("orden", MeetingRecorderService.ordenActual);
        r.put("segundos", MeetingRecorderService.segundosTotales());
        r.put("nivel", MeetingRecorderService.nivel());
        call.resolve(r);
    }

    /** Grabaciones con carpeta en el teléfono (para recuperar las que quedaron a medias o sin subir). */
    @PluginMethod
    public void pending(PluginCall call) {
        JSArray arr = new JSArray();
        File root = new File(getContext().getFilesDir(), "reuniones");
        File[] dirs = root.listFiles();
        if (dirs != null) {
            for (File d : dirs) {
                File meta = new File(d, "meta.json");
                if (!meta.exists()) continue;
                try {
                    byte[] bytes;
                    try (FileInputStream in = new FileInputStream(meta); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[4096];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        bytes = out.toByteArray();
                    }
                    JSONObject m = new JSONObject(new String(bytes, "UTF-8"));
                    String est = m.optString("estado", "interrumpida");
                    // Si el servicio sigue vivo con esta grabación, el estado real es el suyo.
                    if (d.getName().equals(MeetingRecorderService.grabacionIdActual) && !"idle".equals(MeetingRecorderService.estado)) {
                        est = MeetingRecorderService.estado;
                    }
                    JSObject o = new JSObject();
                    o.put("grabacionId", d.getName());
                    o.put("estado", est);
                    o.put("segundos", m.optInt("segundos", 0));
                    o.put("inicio", m.optLong("inicio", 0));
                    o.put("partes", new JSArray(m.optJSONArray("partes") != null ? m.optJSONArray("partes").toString() : "[]"));
                    arr.put(o);
                } catch (Exception ignored) {
                    // meta ilegible: se ignora esa carpeta
                }
            }
        }
        JSObject r = new JSObject();
        r.put("grabaciones", arr);
        call.resolve(r);
    }

    /** Borra la carpeta de una grabación (tras subirla o al descartarla). No toca la que está grabando. */
    @PluginMethod
    public void discard(PluginCall call) {
        String id = call.getString("grabacionId");
        if (id == null || id.isEmpty() || id.contains("/") || id.contains("..")) {
            call.reject("Id inválido.");
            return;
        }
        if (id.equals(MeetingRecorderService.grabacionIdActual) && !"idle".equals(MeetingRecorderService.estado)) {
            call.reject("Esa grabación sigue en curso.");
            return;
        }
        File d = new File(new File(getContext().getFilesDir(), "reuniones"), id);
        borrar(d);
        call.resolve();
    }

    private static void borrar(File f) {
        File[] hijos = f.listFiles();
        if (hijos != null) for (File h : hijos) borrar(h);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
