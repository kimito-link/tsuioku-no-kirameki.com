package com.kimito.link.voicevox;

import android.content.Context;
import android.content.res.AssetManager;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;
import jp.hiroshiba.voicevoxcore.AccelerationMode;
import jp.hiroshiba.voicevoxcore.AudioQuery;
import jp.hiroshiba.voicevoxcore.blocking.Onnxruntime;
import jp.hiroshiba.voicevoxcore.blocking.OpenJtalk;
import jp.hiroshiba.voicevoxcore.blocking.Synthesizer;
import jp.hiroshiba.voicevoxcore.blocking.VoiceModelFile;

/** VOICEVOX CORE の呼び出し。1本のスレッド(VoicevoxPlugin の worker)からだけ使う。 */
final class VoicevoxEngine {

    /** 辞書か音声モデルを替えたら上げる(端末に展開し直す)。 */
    private static final String DATA_VERSION = "1";

    private final Synthesizer synthesizer;
    private final UUID modelId;

    VoicevoxEngine(Context context, int threads) throws Exception {
        File root = unpack(context);
        Onnxruntime runtime = Onnxruntime.loadOnce().filename(Onnxruntime.LIB_RECOMMENDED_UNVERSIONED_FILENAME).perform();
        OpenJtalk jtalk = new OpenJtalk(new File(root, "dict").getAbsolutePath());
        synthesizer = Synthesizer.builder(runtime, jtalk).accelerationMode(AccelerationMode.CPU).cpuNumThreads(threads).build();
        try (VoiceModelFile model = new VoiceModelFile(new File(root, "0.vvm").getAbsolutePath())) {
            synthesizer.loadVoiceModel(model).perform();
            modelId = model.id;
        }
    }

    /** 文字から WAV を作る。speed・pitch は VOICEVOX の話速と音高。 */
    byte[] synthesize(String text, int styleId, double speed, double pitch) throws Exception {
        AudioQuery query = synthesizer.createAudioQuery(text, styleId);
        query.speedScale = speed;
        query.pitchScale = pitch;
        return synthesizer.synthesis(query, styleId).perform();
    }

    /** 音声モデルのメモリを返す。残りは CORE の finalize が片づける(Synthesizer と OpenJtalk に閉じる関数は無い)。 */
    void close() {
        synthesizer.unloadVoiceModel(modelId);
    }

    /** CORE はファイルの場所を要るので、アプリの中の辞書と音声モデルを1回だけ端末に展開する。 */
    private static File unpack(Context context) throws IOException {
        File root = new File(context.getNoBackupFilesDir(), "voicevox");
        File done = new File(root, "done-" + DATA_VERSION);
        if (!done.exists()) {
            delete(root);
            copy(context.getAssets(), "voicevox", root);
            if (!done.createNewFile()) throw new IOException("cannot mark " + done);
        }
        return root;
    }

    private static void copy(AssetManager assets, String path, File to) throws IOException {
        String[] children = assets.list(path);
        if (children != null && children.length > 0) {
            if (!to.mkdirs()) throw new IOException("cannot make " + to);
            for (String child : children) copy(assets, path + "/" + child, new File(to, child));
            return;
        }
        byte[] buffer = new byte[1 << 16];
        try (InputStream in = assets.open(path); OutputStream out = new FileOutputStream(to)) {
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
        }
    }

    private static void delete(File file) throws IOException {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        if (file.exists() && !file.delete()) throw new IOException("cannot delete " + file);
    }
}
