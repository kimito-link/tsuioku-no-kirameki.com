package com.kimito.link.voicevox;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * アプリの中の VOICEVOX。声を作る(prepare)と鳴らす(play)を分け、鳴らしている間に次の声を作れるようにする。
 * 使う側は app/live-view-voicevox.js。
 */
@CapacitorPlugin(name = "Voicevox")
public class VoicevoxPlugin extends Plugin {

    private static final int CLIPS_MAX = 8;
    /** CORE の WAV は 24kHz・16bit・モノラルで、音は 44 バイト目から。 */
    private static final int WAV_HEADER = 44;
    private static final int SAMPLE_RATE = 24000;

    /** 声を作るスレッド。engine はここからだけ触る。 */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private VoicevoxEngine engine;

    // ここから下は main からだけ触る。
    private final Map<Integer, byte[]> clips = new LinkedHashMap<>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Integer, byte[]> eldest) {
            return size() > CLIPS_MAX;
        }
    };
    private int nextId = 1;
    private AudioTrack track;
    private PluginCall playing;

    @PluginMethod
    public void load(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("Android 8 or later is required");
            return;
        }
        int threads = call.getInt("threads", 2);
        worker.execute(() -> {
            long from = SystemClock.elapsedRealtime();
            try {
                if (engine == null) engine = new VoicevoxEngine(getContext(), threads);
                call.resolve(new JSObject().put("loadMs", SystemClock.elapsedRealtime() - from));
            } catch (Exception | LinkageError | OutOfMemoryError e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        String text = call.getString("text", "");
        int styleId = call.getInt("styleId", 3);
        double speed = call.getDouble("speed", 1.0);
        double pitch = call.getDouble("pitch", 0.0);
        worker.execute(() -> {
            if (engine == null) {
                call.reject("not loaded");
                return;
            }
            long from = SystemClock.elapsedRealtime();
            try {
                byte[] wav = engine.synthesize(text, styleId, speed, pitch);
                long synthMs = SystemClock.elapsedRealtime() - from;
                main.post(() -> {
                    int id = nextId++;
                    clips.put(id, wav);
                    call.resolve(new JSObject().put("id", id).put("durationMs", durationMs(wav)).put("synthMs", synthMs));
                });
            } catch (Exception | OutOfMemoryError e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    /** 鳴り終わったら resolve する。 */
    @PluginMethod
    public void play(PluginCall call) {
        main.post(() -> {
            byte[] wav = clips.remove(call.getInt("id", 0));
            if (wav == null) {
                call.reject("no clip");
                return;
            }
            finish();
            try {
                start(wav, call.getFloat("volume", 1f));
                playing = call;
            } catch (RuntimeException e) {
                finish();
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    private void start(byte[] wav, float volume) {
        int bytes = wav.length - WAV_HEADER;
        track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build())
            .setAudioFormat(new AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(SAMPLE_RATE)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(bytes)
            .build();
        AudioTrack mine = track;
        mine.write(wav, WAV_HEADER, bytes);
        mine.setVolume(volume);
        Runnable end = () -> {
            if (track == mine) finish();
        };
        // 語尾を切らないよう、最後まで鳴った知らせで終える。知らせが来ない端末では、少し待って終える。
        mine.setNotificationMarkerPosition(bytes / 2);
        mine.setPlaybackPositionUpdateListener(new AudioTrack.OnPlaybackPositionUpdateListener() {
            @Override
            public void onMarkerReached(AudioTrack done) {
                end.run();
            }

            @Override
            public void onPeriodicNotification(AudioTrack ignored) {}
        }, main);
        mine.play();
        main.postDelayed(end, durationMs(wav) + 1500);
    }

    /** 声を作るのをやめて、メモリを返す。 */
    @PluginMethod
    public void unload(PluginCall call) {
        worker.execute(() -> {
            closeEngine();
            call.resolve();
        });
    }

    private void closeEngine() {
        if (engine != null) engine.close();
        engine = null;
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            finish();
            clips.clear();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        finish();
        clips.clear();
        worker.execute(this::closeEngine);
        worker.shutdown();
    }

    private void finish() {
        if (track != null) track.release();
        if (playing != null) playing.resolve();
        track = null;
        playing = null;
    }

    private static int durationMs(byte[] wav) {
        return (int) ((wav.length - WAV_HEADER) / 2 * 1000L / SAMPLE_RATE);
    }
}
