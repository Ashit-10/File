package com.ashit.omr;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.view.*;
import android.widget.*;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import org.opencv.android.OpenCVLoader;
import java.io.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Offline dashboard based on templates/index.html: no Flask server, Termux or
 * Internet is used at run time.
 */
public class MainActivity extends Activity {
    private static final int PICK = 71, CAMERA = 72, CAMERA_PERMISSION = 73, ASSET_ZIP = 74;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Uri selectedUri;
    private File activeCapture;
    private TextView status;
    private LinearLayout results;
    private SharedPreferences prefs;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("omr", MODE_PRIVATE);
        if (!OpenCVLoader.initDebug())
            toast("OpenCV could not start");
        setContentView(dashboard());
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        worker.shutdown();
    }

    private View dashboard() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(12), dp(12), dp(12), dp(24));
        scroll.addView(root);

        TextView header = new TextView(this);
        header.setText("OMR Scanner");
        header.setTextColor(0xffffffff);
        header.setTextSize(20);
        header.setGravity(Gravity.CENTER);
        header.setPadding(0, dp(15), 0, dp(15));
        header.setBackgroundColor(0xff111111);
        root.addView(header, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout first = row();
        first.addView(button("🗝\nAnswer Key", 0xfff57c00, v -> editKey()), weight());
        first.addView(button("✍️\nSignature", 0xff5d4037, v -> chooseSignature()), weight());
        root.addView(first);

        TextView folders = title("Image folders");
        root.addView(folders);

        LinearLayout second = row();
        second.addView(button("📷\nScan OMR Sheet", 0xff2e7d32, v -> chooseImage()), weight());
        second.addView(button("⚙\nScan Settings", 0xff24292e, v -> editSettings()), weight());
        root.addView(second);

        LinearLayout foldersRow = row();
        foldersRow.addView(button("📸\nCaptured", 0xff455a64, v -> browseFolder("captures")), weight());
        foldersRow.addView(button("✅\nProcessed", 0xff2e7d32, v -> browseFolder("results")), weight());
        foldersRow.addView(button("⚠\nErrors", 0xffc62828, v -> browseFolder("error-images")), weight());
        root.addView(foldersRow);

        root.addView(button("📦  Update OMR assets from ZIP", 0xff37474f, v -> importAssets(),
                new LinearLayout.LayoutParams(-1, dp(56))));

        status = title("Ready — choose an OMR sheet.");
        status.setTextSize(16);
        root.addView(status);

        results = new LinearLayout(this);
        results.setOrientation(LinearLayout.VERTICAL);
        root.addView(results);

        TextView note = new TextView(this);
        note.setText("Offline on-device evaluation • 50 / 100-question sheet layouts • Android 6+");
        note.setPadding(0, dp(20), 0, 0);
        root.addView(note);

        return scroll;
    }

    private LinearLayout row() {
        LinearLayout x = new LinearLayout(this);
        x.setOrientation(LinearLayout.HORIZONTAL);
        x.setPadding(0, dp(10), 0, dp(4));
        return x;
    }

    private LinearLayout.LayoutParams weight() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(116), 1f);
        params.setMargins(dp(5), 0, dp(5), 0);
        return params;
    }

    private Button button(String text, int color, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(0xffffffff);
        b.setTextSize(16);
        b.setAllCaps(false);
        b.setBackgroundColor(color);
        b.setOnClickListener(click);
        return b;
    }

    private Button button(String text, int color, View.OnClickListener click, LinearLayout.LayoutParams p) {
        Button b = button(text, color, click);
        b.setLayoutParams(p);
        return b;
    }

    private TextView title(String s) {
        TextView v = new TextView(this);
        v.setText(s);
        v.setTextSize(18);
        v.setPadding(dp(6), dp(15), dp(6), dp(8));
        return v;
    }

    private void chooseImage() {
        CharSequence[] options = {"Take Photo", "Choose from Gallery"};
        new AlertDialog.Builder(this)
            .setTitle("Scan OMR Sheet")
            .setItems(options, (dialog, item) -> {
                if (item == 0) {
                    takePhoto();
                } else {
                    pickFromGallery();
                }
            }).show();
    }

    private void pickFromGallery() {
        Intent intent = new Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        startActivityForResult(intent, PICK);
    }

    private void takePhoto() {
        if (Build.VERSION.SDK_INT >= 23
                && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA_PERMISSION);
            return;
        }
        startActivityForResult(new Intent(this, CameraActivity.class), CAMERA);
    }

    @Override
    public void onRequestPermissionsResult(int r, String[] p, int[] g) {
        super.onRequestPermissionsResult(r, p, g);
        if (r == CAMERA_PERMISSION && g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED)
            takePhoto();
        else
            toast("Camera permission is required to take a photo.");
    }

    @Override
    protected void onActivityResult(int r, int c, Intent data) {
        super.onActivityResult(r, c, data);
        if (r == ASSET_ZIP && c == RESULT_OK && data != null && data.getData() != null) {
            unpackAssets(data.getData());
            return;
        }
        
        selectedUri = null;
        activeCapture = null;

        if (c == RESULT_OK) {
            if (r == CAMERA && data != null && data.hasExtra("capture_path")) {
                activeCapture = new File(data.getStringExtra("capture_path"));
                selectedUri = Uri.fromFile(activeCapture);
            } else if (r == PICK && data != null && data.getData() != null) {
                selectedUri = data.getData();
            } else if (data != null && data.getData() != null) {
                selectedUri = data.getData();
            }
            
            if (selectedUri != null) {
                scan(selectedUri);
            }
        }
    }

    private void importAssets() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.setType("application/zip");
        i.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(i, ASSET_ZIP);
    }

    private void unpackAssets(Uri uri) {
        worker.execute(() -> {
            try {
                File root = new File(getFilesDir(), "asset-overrides");
                root.mkdirs();
                try (ZipInputStream zip = new ZipInputStream(getContentResolver().openInputStream(uri))) {
                    ZipEntry entry;
                    byte[] data = new byte[8192];
                    while ((entry = zip.getNextEntry()) != null) {
                        String name = entry.getName();
                        if (entry.isDirectory() || name.contains("..")
                                || (!name.startsWith("omr/") && !name.startsWith("signatures/")))
                            continue;
                        File out = new File(root, name);
                        File parent = out.getParentFile();
                        if (parent != null) parent.mkdirs();
                        try (FileOutputStream stream = new FileOutputStream(out)) {
                            for (int n; (n = zip.read(data)) > 0;)
                                stream.write(data, 0, n);
                        }
                    }
                }
                runOnUiThread(() -> toast("OMR asset overrides updated"));
            } catch (Exception e) {
                runOnUiThread(() -> toast("Could not import asset ZIP"));
            }
        });
    }

    private void scan(Uri uri) {
        status.setText("Processing on this device…");
        results.removeAllViews();
        try {
            ImageView preview = new ImageView(this);
            preview.setImageURI(uri);
            preview.setAdjustViewBounds(true);
            results.addView(preview);
        } catch (Exception ignored) {
        }
        worker.execute(() -> {
            try {
                JSONObject key = new JSONObject(prefs.getString("answer", asset("omr/answer_key.txt")));
                int pixel = prefs.getInt("pixel", 250), roll = prefs.getInt("roll", 220);
                OmrProcessor.Result out = OmrProcessor.evaluate(this, uri, key, pixel, roll, "");
                if (out.error.isEmpty() && out.bitmap != null)
                    save(out.bitmap);
                runOnUiThread(() -> showResult(out));
            } catch (Exception e) {
                runOnUiThread(() -> {
                    status.setText("Scan failed: " + e.getMessage());
                    toast("Could not evaluate this sheet");
                });
            }
        });
    }

    private void showResult(OmrProcessor.Result r) {
        results.removeAllViews();
        if (!r.error.isEmpty()) {
            status.setText(r.error);
            if (activeCapture != null && activeCapture.exists()) {
                activeCapture.delete();
            }
            if (r.bitmap != null) {
                try {
                    File d = new File(getFilesDir(), "error-images");
                    d.mkdirs();
                    FileOutputStream o = new FileOutputStream(new File(d, "error_" + System.currentTimeMillis() + ".jpg"));
                    r.bitmap.compress(Bitmap.CompressFormat.JPEG, 95, o);
                    o.close();
                } catch (Exception ignored) {
                }
                ImageView img = new ImageView(this);
                img.setImageBitmap(r.bitmap);
                img.setAdjustViewBounds(true);
                results.addView(img);
            }
            return;
        }
        status.setText("Done — Roll " + r.roll + " • " + r.correct + " correct, " + r.wrong + " wrong, "
                + (r.total - r.correct - r.wrong) + " unattempted");
        if (r.bitmap != null) {
            ImageView img = new ImageView(this);
            img.setImageBitmap(r.bitmap);
            img.setAdjustViewBounds(true);
            results.addView(img, new LinearLayout.LayoutParams(-1, -2));
        }
    }

    private void browseFolder(String name) {
        File dir = new File(getFilesDir(), name);
        dir.mkdirs();
        File[] fs = dir.listFiles();
        if (fs == null || fs.length == 0) {
            toast("No images in " + name);
            return;
        }
        Arrays.sort(fs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(0, 0, 0, dp(80));
        ScrollView scroll = new ScrollView(this);
        for (File f : fs) {
            LinearLayout item = new LinearLayout(this);
            item.setOrientation(LinearLayout.VERTICAL);
            ImageView image = new ImageView(this);
            if (name.equals("captures")) {
                Bitmap raw = BitmapFactory.decodeFile(f.getAbsolutePath());
                if (raw != null) {
                    Matrix rotate = new Matrix();
                    rotate.postRotate(-90);
                    image.setImageBitmap(Bitmap.createBitmap(raw, 0, 0, raw.getWidth(), raw.getHeight(), rotate, true));
                    raw.recycle();
                }
            } else
                image.setImageURI(Uri.fromFile(f));
            image.setAdjustViewBounds(true);
            image.setPadding(dp(8), dp(8), dp(8), 0);
            item.addView(image);
            item.setOnLongClickListener(v -> {
                new AlertDialog.Builder(this).setTitle(f.getName()).setMessage("Delete this image?")
                        .setPositiveButton("Delete", (d, w) -> {
                            f.delete();
                            browseFolder(name);
                        }).setNegativeButton("Cancel", null).show();
                return true;
            });
            list.addView(item);
        }
        scroll.addView(list);
        new AlertDialog.Builder(this).setTitle(name + " — long-press to delete").setView(scroll)
                .setNegativeButton("Close", null).setPositiveButton("Download all as ZIP", (d, w) -> downloadFiles(fs))
                .show();
    }

    private void downloadFiles(File[] files) {
        worker.execute(() -> {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, "omr_" + System.currentTimeMillis() + ".zip");
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/OMR Scanner");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri dest = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (dest == null)
                    throw new IOException("Cannot create download");
                try (OutputStream stream = getContentResolver().openOutputStream(dest);
                        ZipOutputStream zip = new ZipOutputStream(stream)) {
                    if (stream == null)
                        throw new IOException("Cannot open download");
                    byte[] buffer = new byte[8192];
                    for (File f : files) {
                        zip.putNextEntry(new ZipEntry(f.getName()));
                        try (InputStream in = new FileInputStream(f)) {
                            for (int n; (n = in.read(buffer)) > 0;)
                                zip.write(buffer, 0, n);
                        }
                        zip.closeEntry();
                    }
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContentResolver().update(dest, done, null, null);
                runOnUiThread(() -> toast("ZIP saved to Downloads/OMR Scanner"));
            } catch (Exception e) {
                runOnUiThread(() -> toast("Could not create ZIP download"));
            }
        });
    }

    private void editKey() {
        final ProgressDialog progress = ProgressDialog.show(this, null, "Loading Answer Key...", true);

        worker.execute(() -> {
            final LinearLayout list = new LinearLayout(this);
            list.setOrientation(LinearLayout.VERTICAL);
            list.setPadding(dp(12), dp(8), dp(12), dp(24));

            final CheckBox[][] cells = new CheckBox[100][4];

            JSONObject savedData = null;
            try {
                savedData = new JSONObject(prefs.getString("answer", asset("omr/answer_key.txt")));
            } catch (Exception ignored) {}

            for (int q = 0; q < 100; q++) {
                final int qq = q;
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(0, dp(2), 0, dp(2));

                TextView n = new TextView(this);
                n.setText(String.format(Locale.US, "%3d.", q + 1));
                n.setTextSize(14);
                n.setTextColor(0xff333333);
                n.setGravity(Gravity.CENTER_VERTICAL);
                row.addView(n, new LinearLayout.LayoutParams(dp(40), dp(40)));

                JSONArray ar = savedData != null ? savedData.optJSONArray(String.valueOf(q + 1)) : null;

                for (int j = 0; j < 4; j++) {
                    CheckBox cb = new CheckBox(this);
                    cb.setText(String.valueOf((char) ('A' + j)));
                    cb.setTextSize(13);
                    cb.setTextColor(0xff222222);
                    cb.setGravity(Gravity.CENTER);
                    cb.setButtonDrawable(null);
                    
                    bubble(cb, 0xffffffff);

                    if (ar != null) {
                        for (int k = 0; k < ar.length(); k++) {
                            if (("ABCD".indexOf(ar.optString(k))) == j) {
                                cb.setChecked(true);
                                bubble(cb, 0xff2e7d32);
                                cb.setTextColor(0xffffffff);
                            }
                        }
                    }

                    cells[q][j] = cb;

                    cb.setOnCheckedChangeListener((b, checked) -> {
                        int marked = 0;
                        for (CheckBox x : cells[qq]) {
                            if (x != null && x.isChecked()) marked++;
                        }
                        int active = marked > 1 ? 0xffff9800 : 0xff2e7d32;
                        for (CheckBox x : cells[qq]) {
                            if (x != null) {
                                boolean isChk = x.isChecked();
                                bubble(x, isChk ? active : 0xffffffff);
                                x.setTextColor(isChk ? 0xffffffff : 0xff222222);
                            }
                        }
                    });

                    LinearLayout.LayoutParams bubbleLp = new LinearLayout.LayoutParams(dp(44), dp(40));
                    bubbleLp.setMargins(dp(4), 0, dp(4), 0);
                    row.addView(cb, bubbleLp);
                }
                list.addView(row);
            }

            runOnUiThread(() -> {
                progress.dismiss();

                ScrollView sc = new ScrollView(this);
                sc.addView(list);

                LinearLayout box = new LinearLayout(this);
                box.setOrientation(LinearLayout.VERTICAL);

                LinearLayout actions = new LinearLayout(this);
                actions.setOrientation(LinearLayout.HORIZONTAL);
                actions.setPadding(dp(8), dp(8), dp(8), dp(8));

                Button reset = new Button(this);
                reset.setText("RESET");
                reset.setOnClickListener(v -> {
                    for (CheckBox[] row : cells) {
                        for (CheckBox cb : row) {
                            cb.setChecked(false);
                            bubble(cb, 0xffffffff);
                            cb.setTextColor(0xff222222);
                        }
                    }
                });

                Button paste = new Button(this);
                paste.setText("PASTE JSON");
                paste.setOnClickListener(v -> {
                    EditText input = new EditText(this);
                    input.setMinLines(6);
                    new AlertDialog.Builder(this).setTitle("Paste answer-key JSON").setView(input)
                        .setPositiveButton("Apply", (d, w) -> {
                            try {
                                JSONObject data = new JSONObject(input.getText().toString());
                                for (CheckBox[] row : cells) {
                                    for (CheckBox cb : row) {
                                        cb.setChecked(false);
                                        bubble(cb, 0xffffffff);
                                        cb.setTextColor(0xff222222);
                                    }
                                }
                                for (int q = 0; q < 100; q++) {
                                    JSONArray ar = data.optJSONArray(String.valueOf(q + 1));
                                    if (ar != null) {
                                        for (int k = 0; k < ar.length(); k++) {
                                            int j = "ABCD".indexOf(ar.getString(k));
                                            if (j >= 0) {
                                                cells[q][j].setChecked(true);
                                                bubble(cells[q][j], 0xff2e7d32);
                                                cells[q][j].setTextColor(0xffffffff);
                                            }
                                        }
                                    }
                                }
                            } catch (Exception e) {
                                toast("Invalid JSON");
                            }
                        }).setNegativeButton("Cancel", null).show();
                });

                actions.addView(reset, new LinearLayout.LayoutParams(0, dp(48), 1));
                actions.addView(paste, new LinearLayout.LayoutParams(0, dp(48), 2));

                box.addView(actions, new LinearLayout.LayoutParams(-1, -2));
                box.addView(sc, new LinearLayout.LayoutParams(-1, dp(480)));

                AlertDialog dlg = new AlertDialog.Builder(this)
                    .setTitle("Answer Key (1-100)")
                    .setView(box)
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Save", null)
                    .create();

                dlg.setOnShowListener(dialogInterface -> {
                    Button saveBtn = dlg.getButton(AlertDialog.BUTTON_POSITIVE);
                    saveBtn.setOnClickListener(v -> {
                        try {
                            JSONObject o = new JSONObject();
                            for (int q = 0; q < 100; q++) {
                                JSONArray ar = new JSONArray();
                                for (int j = 0; j < 4; j++) {
                                    if (cells[q][j].isChecked())
                                        ar.put(String.valueOf((char) ('A' + j)));
                                }
                                if (ar.length() > 0)
                                    o.put(String.valueOf(q + 1), ar);
                            }
                            prefs.edit().putString("answer", o.toString()).apply();
                            toast("Answer key saved");
                            dlg.dismiss();
                        } catch (Exception e) {
                            toast("Could not save answer key");
                        }
                    });
                });

                dlg.show();
            });
        });
    }

    private void editSettings() {
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(30), 0, dp(30), 0);
        box.setOrientation(LinearLayout.VERTICAL);
        EditText mark = number(prefs.getInt("pixel", 250));
        EditText roll = number(prefs.getInt("roll", 220));
        box.addView(title("Black-pixel mark threshold"));
        box.addView(mark);
        box.addView(title("Roll-number threshold"));
        box.addView(roll);
        new AlertDialog.Builder(this).setTitle("OMR thresholds").setView(box).setPositiveButton("Save", (d, w) -> {
            try {
                prefs.edit().putInt("pixel", Integer.parseInt(mark.getText().toString()))
                        .putInt("roll", Integer.parseInt(roll.getText().toString())).apply();
            } catch (Exception e) {
                toast("Enter whole-number thresholds");
            }
        }).setNegativeButton("Cancel", null).show();
    }

    private EditText number(int n) {
        EditText e = new EditText(this);
        e.setInputType(2);
        e.setText(String.valueOf(n));
        return e;
    }

    private void chooseSignature() {
        String[] items = { "Ashit", "Rupa", "Lakhia Bhai", "Ananta" };
        new AlertDialog.Builder(this).setTitle("Select signature").setItems(items, (d, w) -> {
            prefs.edit().putString("signature", items[w]).apply();
            toast(items[w] + " signature selected");
        }).show();
    }

    private void save(Bitmap b) throws Exception {
        File dir = new File(getFilesDir(), "results");
        dir.mkdirs();
        FileOutputStream o = new FileOutputStream(new File(dir, "processed_" + System.currentTimeMillis() + ".jpg"));
        b.compress(Bitmap.CompressFormat.JPEG, 95, o);
        o.close();
    }

    private void bubble(CheckBox box, int color) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        d.setStroke(dp(1), 0xff888888);
        box.setBackground(d);
        box.setPadding(0, 0, 0, 0);
    }

    private String asset(String name) {
        try {
            File override = new File(getFilesDir(), "asset-overrides/" + name);
            InputStream i = override.exists() ? new FileInputStream(override) : getAssets().open(name);
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            for (int n; (n = i.read(b)) > 0;)
                o.write(b, 0, n);
            i.close();
            return o.toString("UTF-8");
        } catch (Exception e) {
            return "{}";
        }
    }

    private int dp(int x) {
        return (int) (x * getResources().getDisplayMetrics().density);
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
    }
}
