package app.ohmyscrap;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** 다른 앱이 보낸 ACTION_SEND를 한 건 보관했다가 src/native/shareIntent.js에 전달합니다. */
@CapacitorPlugin(name = "ShareIntent")
public class ShareIntentPlugin extends Plugin {

    private static final String EVENT_SHARE_RECEIVED = "shareReceived";
    // public/sw.js의 MAX_SHARED_IMAGE_BYTES와 같은 값입니다.
    private static final long MAX_IMAGE_BYTES = 15L * 1024 * 1024;
    private static final int MAX_TITLE_LENGTH = 500;
    private static final int MAX_TEXT_LENGTH = 4000;

    private Intent pendingIntent;

    @Override
    public void load() {
        capture(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (capture(intent)) {
            notifyListeners(EVENT_SHARE_RECEIVED, new JSObject());
        }
    }

    private synchronized boolean capture(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return false;
        // 최근 앱 목록에서 다시 열면 예전 공유 Intent가 그대로 전달되므로 무시합니다.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        pendingIntent = new Intent(intent);
        // 화면이 다시 만들어질 때 같은 공유를 또 처리하지 않게 합니다.
        intent.setAction(Intent.ACTION_MAIN);
        return true;
    }

    private synchronized Intent takePending() {
        Intent intent = pendingIntent;
        pendingIntent = null;
        return intent;
    }

    // Capacitor는 플러그인 메서드를 백그라운드 스레드에서 실행하므로 파일을 바로 읽어도 됩니다.
    @PluginMethod
    public void consumePending(PluginCall call) {
        Intent intent = takePending();
        JSObject result = new JSObject();
        result.put("received", intent != null);
        if (intent != null) {
            String title = readText(intent, Intent.EXTRA_SUBJECT, MAX_TITLE_LENGTH);
            if (title.isEmpty()) title = readText(intent, Intent.EXTRA_TITLE, MAX_TITLE_LENGTH);
            result.put("title", title);
            result.put("text", readText(intent, Intent.EXTRA_TEXT, MAX_TEXT_LENGTH));
            JSObject image = readImage(intent);
            if (image != null) result.put("image", image);
        }
        call.resolve(result);
    }

    private static String readText(Intent intent, String key, int maxLength) {
        CharSequence value = intent.getCharSequenceExtra(key);
        if (value == null) return "";
        String text = value.toString().trim();
        return text.length() > maxLength ? text.substring(0, maxLength) : text;
    }

    private JSObject readImage(Intent intent) {
        try {
            Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            // file:// 나 이 앱의 파일을 가리키는 주소로 내부 파일을 읽게 하는 요청은 거부합니다.
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) return null;
            String authority = uri.getAuthority();
            if (authority == null || authority.contains(getContext().getPackageName())) return null;

            ContentResolver resolver = getContext().getContentResolver();
            String mimeType = resolver.getType(uri);
            if (mimeType == null) mimeType = intent.getType();
            if (mimeType == null || !mimeType.startsWith("image/") || mimeType.equals("image/svg+xml")) return null;

            File target = new File(getContext().getCacheDir(), "shared-image");
            if (!copy(resolver, uri, target)) return null;

            JSObject image = new JSObject();
            image.put("path", target.getAbsolutePath());
            image.put("mimeType", mimeType);
            image.put("name", readName(resolver, uri));
            return image;
        } catch (Exception exception) {
            Logger.error(getLogTag(), "Failed to read shared image", exception);
            return null;
        }
    }

    private static boolean copy(ContentResolver resolver, Uri uri, File target) throws IOException {
        long total = 0;
        try (InputStream input = resolver.openInputStream(uri); OutputStream output = new FileOutputStream(target)) {
            if (input == null) return false;
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > MAX_IMAGE_BYTES) break;
                output.write(buffer, 0, read);
            }
        }
        if (total > 0 && total <= MAX_IMAGE_BYTES) return true;
        target.delete();
        return false;
    }

    private static String readName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (RuntimeException exception) {
            Logger.warn("ShareIntent", "Shared image has no readable name");
        }
        return "shared-screenshot";
    }
}
