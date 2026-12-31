package com.sonicdash.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;

@CapacitorPlugin(name = "SharedDownloads")
public class SharedDownloadsPlugin extends Plugin {
    private static final long MAX_BYTES = 250L * 1024 * 1024;
    private String mimeType(String extension) {
        return switch (extension) {
            case "mp3" -> "audio/mpeg";
            case "webm" -> "video/webm";
            case "ogg", "ogv" -> "video/ogg";
            case "mp4" -> "video/mp4";
            case "mpg", "mpeg" -> "video/mpeg";
            case "mov" -> "video/quicktime";
            default -> null;
        };
    }

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name", "");
        String extension = name.substring(name.lastIndexOf('.') + 1);
        String mime = mimeType(extension);
        try {
            URI uri = URI.create(call.getString("url", ""));
            if (!allowed(uri, false) || mime == null || name.length() > 125 ||
                name.contains("/") || name.contains("\\") || name.matches(".*[\\p{Cntrl}].*")) {
                call.reject("El archivo no es compatible.");
                return;
            }
        } catch (IllegalArgumentException e) {
            call.reject("La dirección del archivo no es válida.");
            return;
        }

        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType(mime);
        picker.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, picker, "destination");
    }

    @ActivityCallback
    private void destination(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        getBridge().execute(() -> {
            try {
                saveFile(URI.create(call.getString("url", "")), target);
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception e) {
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), target);
                } catch (Exception ignored) {
                    // Some document providers do not allow deleting or moving the partial file.
                }
                call.reject("No se pudo guardar el archivo. Comprueba la conexión, el espacio y el límite de 250 MB.");
            }
        });
    }

    private boolean allowed(URI uri, boolean redirect) {
        if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null ||
            (uri.getPort() != -1 && uri.getPort() != 443) || uri.getHost() == null || uri.getPath() == null) return false;
        String host = uri.getHost();
        return ("upload.wikimedia.org".equals(host) && uri.getPath().startsWith("/wikipedia/commons/")) ||
            ("archive.org".equals(host) && uri.getPath().startsWith("/download/")) ||
            (redirect && host.endsWith(".archive.org"));
    }

    private void saveFile(URI uri, Uri target) throws IOException {
        boolean redirectsAllowed = "archive.org".equals(uri.getHost());
        for (int hops = 0; hops < 6; hops++) {
            if (!allowed(uri, redirectsAllowed && hops > 0)) throw new IOException("Unexpected download location");
            HttpURLConnection request = (HttpURLConnection) uri.toURL().openConnection();
            request.setInstanceFollowRedirects(false);
            request.setConnectTimeout(15_000);
            request.setReadTimeout(20_000);
            try {
                int status = request.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = request.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing redirect");
                    uri = uri.resolve(location);
                    continue;
                }
                String type = request.getContentType();
                if (status != 200 || request.getContentLengthLong() > MAX_BYTES || type == null ||
                    !(type.startsWith("audio/") || type.startsWith("video/") || type.startsWith("application/octet-stream"))) {
                    throw new IOException("Invalid media response");
                }
                try (InputStream input = request.getInputStream();
                     OutputStream output = getContext().getContentResolver().openOutputStream(target, "w")) {
                    if (output == null) throw new IOException("No output stream");
                    byte[] buffer = new byte[65536];
                    long size = 0;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        size += read;
                        if (size > MAX_BYTES) throw new IOException("Download too large");
                        output.write(buffer, 0, read);
                    }
                }
                return;
            } finally {
                request.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }
}
