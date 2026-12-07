package com.pogodex.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Actualización de la app desde las Releases de GitHub (src/lib/actualizador.js).
 *
 * La web decide si hay versión nueva; aquí solo se dice cuál está instalada,
 * se descarga el APK (con su progreso) y se abre el instalador de Android.
 * Todos los APK van firmados con la misma clave, así que se instala encima y
 * se conservan los datos. La primera vez Android pide permitir «instalar apps
 * desconocidas» para PoGoDex.
 */
@CapacitorPlugin(name = "Actualizador")
public class ActualizadorPlugin extends Plugin {

    private static final String CARPETA = "actualizaciones";
    private static final String SOLO_DE = "https://github.com/";

    /** versionCode (el número de build), versionName y la versión de Android (SDK). */
    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo pi = Build.VERSION.SDK_INT >= 33
                ? pm.getPackageInfo(getContext().getPackageName(), PackageManager.PackageInfoFlags.of(0))
                : pm.getPackageInfo(getContext().getPackageName(), 0);
            long build = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            JSObject ret = new JSObject();
            ret.put("build", build);
            ret.put("version", pi.versionName);
            ret.put("sdk", Build.VERSION.SDK_INT);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("No se pudo leer la versión instalada", e);
        }
    }

    /**
     * Descarga el APK de `url` y abre el instalador. Va avisando del progreso
     * con el evento «progreso» ({ fraccion }). Si llega `sha256`, el fichero
     * tiene que coincidir: si no, no se instala.
     */
    @PluginMethod
    public void descargarEInstalar(PluginCall call) {
        String url = call.getString("url");
        String sha256 = call.getString("sha256");
        long tamano = call.getLong("tamano", 0L);
        if (url == null || !url.startsWith(SOLO_DE)) {
            call.reject("Solo se descargan versiones de GitHub");
            return;
        }
        new Thread(() -> {
            try {
                File apk = descargar(url, tamano);
                if (sha256 != null && !sha256.isEmpty() && !sha256.equalsIgnoreCase(hash(apk))) {
                    apk.delete();
                    call.reject("El archivo descargado no es el publicado. Vuelve a intentarlo.");
                    return;
                }
                instalar(apk);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "La descarga se interrumpió", e);
            }
        }).start();
    }

    private File descargar(String origen, long tamanoEsperado) throws Exception {
        File carpeta = new File(getContext().getCacheDir(), CARPETA);
        // Solo se guarda la última: las anteriores ya no sirven.
        if (carpeta.exists()) {
            File[] viejos = carpeta.listFiles();
            if (viejos != null) for (File f : viejos) f.delete();
        } else if (!carpeta.mkdirs()) {
            throw new Exception("No hay sitio para guardar la descarga");
        }
        File destino = new File(carpeta, "PoGoDex.apk");

        HttpURLConnection con = (HttpURLConnection) new URL(origen).openConnection();
        con.setInstanceFollowRedirects(true);
        con.setConnectTimeout(20_000);
        con.setReadTimeout(30_000);
        con.setRequestProperty("Accept", "application/octet-stream");
        int estado = con.getResponseCode();
        if (estado != HttpURLConnection.HTTP_OK) {
            con.disconnect();
            throw new Exception("GitHub respondió " + estado);
        }
        long total = con.getContentLengthLong();
        if (total <= 0) total = tamanoEsperado;

        try (InputStream in = con.getInputStream(); OutputStream out = new FileOutputStream(destino)) {
            byte[] buffer = new byte[64 * 1024];
            long leido = 0;
            int ultimoPorcentaje = -1;
            int n;
            while ((n = in.read(buffer)) != -1) {
                out.write(buffer, 0, n);
                leido += n;
                if (total > 0) {
                    int porcentaje = (int) (leido * 100 / total);
                    if (porcentaje != ultimoPorcentaje) {
                        ultimoPorcentaje = porcentaje;
                        JSObject progreso = new JSObject();
                        progreso.put("fraccion", Math.min(1.0, (double) leido / total));
                        notifyListeners("progreso", progreso);
                    }
                }
            }
        } finally {
            con.disconnect();
        }
        return destino;
    }

    private static String hash(File fichero) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(fichero)) {
            byte[] buffer = new byte[64 * 1024];
            int n;
            while ((n = in.read(buffer)) != -1) md.update(buffer, 0, n);
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format(Locale.ROOT, "%02x", b));
        return sb.toString();
    }

    private void instalar(File apk) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }
}
