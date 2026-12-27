package com.x1masjid.hotspot;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.net.wifi.ScanResult;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pManager;
import android.net.wifi.p2p.WifiP2pManager.ActionListener;
import android.net.wifi.p2p.WifiP2pManager.Channel;
import android.net.wifi.p2p.WifiP2pManager.GroupInfoListener;
import android.os.Handler;
import android.os.IBinder;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.Scanner;
import org.json.JSONArray;
import org.json.JSONObject;

// Hotspot lewat WiFi Direct Group Owner: AP tanpa hostapd, tanpa root.
// Firmware First Media mencopot hostapd, tapi WiFi Direct tetap ada.
// Nama & sandi dibuat sistem (acak), lalu dilaporkan ke server TV untuk ditampilkan di layar.
public class HotspotService extends Service {
  private WifiP2pManager mgr;
  private Channel ch;
  private final Handler h = new Handler();
  private WifiManager wifi;
  private int putaran;

  public IBinder onBind(Intent i) { return null; }

  public int onStartCommand(Intent i, int flags, int id) {
    startForeground(1, notif());
    if (mgr == null) {
      mgr = (WifiP2pManager) getSystemService(WIFI_P2P_SERVICE);
      ch = mgr.initialize(this, getMainLooper(), null);
      wifi = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
    }
    h.removeCallbacks(tick);
    h.post(tick);
    return START_STICKY;
  }

  // Pastikan grup tetap ada; buat ulang kalau hilang. Cek tiap 10 detik.
  private final Runnable tick = new Runnable() {
    public void run() {
      h.removeCallbacks(this); // jangan sampai ada dua putaran
      h.postDelayed(this, 10000);
      ensureGroup();
    }
  };

  private void ensureGroup() {
    try {
      mgr.requestGroupInfo(ch, new GroupInfoListener() {
        public void onGroupInfoAvailable(WifiP2pGroup g) {
          if (g != null && g.isGroupOwner()) report(g.getNetworkName(), g.getPassphrase());
          else { report(null, null); createGroup(); }
        }
      });
    } catch (Exception e) {}
  }

  private void createGroup() {
    try {
      mgr.createGroup(ch, new ActionListener() {
        public void onSuccess() { h.postDelayed(tick, 3000); }
        public void onFailure(int reason) {
          if (reason == WifiP2pManager.BUSY) mgr.removeGroup(ch, null); // grup basi: bersihkan, lalu tick coba lagi
        }
      });
    } catch (Exception e) {}
  }

  // Lapor ke server TV tiap putaran (server bisa saja baru dinyalakan ulang); jawabannya berisi WiFi masjid yang diatur pengurus.
  private void report(final String s, final String p) {
    new Thread(new Runnable() {
      public void run() {
        try {
          // Pakai nomor jaringan, bukan getSSID(): Android menyembunyikan nama WiFi saat layanan lokasi mati
          android.content.SharedPreferences sp = getSharedPreferences("wifi", MODE_PRIVATE);
          WifiInfo wi = wifi.getConnectionInfo();
          boolean nyambung = wi != null && wi.getSupplicantState() == SupplicantState.COMPLETED && wi.getIpAddress() != 0;
          JSONArray daftar = new JSONArray();
          for (ScanResult r : wifi.getScanResults())
            if (r.SSID != null && !r.SSID.isEmpty() && !daftar.toString().contains(JSONObject.quote(r.SSID))) daftar.put(r.SSID);
          JSONObject o = new JSONObject().put("ssid", s).put("sandi", p).put("daftar", daftar)
              .put("tersambung", nyambung && wi.getNetworkId() == sp.getInt("id", -1) ? sp.getString("nama", "") : "");
          android.util.Log.d("HotspotMasjid", "net " + wi.getNetworkId() + ", ssid " + wi.getSSID() + ", daftar " + daftar.length());
          HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:8080/api/wifi-lokal").openConnection();
          c.setRequestMethod("POST"); c.setDoOutput(true);
          c.setConnectTimeout(4000); c.setReadTimeout(4000);
          OutputStream out = c.getOutputStream();
          out.write(o.toString().getBytes("UTF-8"));
          out.close();
          InputStream in = c.getInputStream();
          JSONObject j = new JSONObject(new Scanner(in, "UTF-8").useDelimiter("\\A").next());
          in.close();
          if (!j.isNull("masjid")) pasang(j.getJSONObject("masjid"));
          if (j.optBoolean("pindai") && putaran++ % 3 == 0) wifi.startScan(); // Android 9: maksimal 4 kali per 2 menit
        } catch (Exception e) { android.util.Log.w("HotspotMasjid", e.toString()); } // server belum siap: coba lagi di putaran berikutnya
      }
    }).start();
  }

  // Pasang WiFi masjid sekali per versi; setelah itu Android menyambung sendiri.
  private synchronized void pasang(JSONObject m) throws Exception {
    android.content.SharedPreferences sp = getSharedPreferences("wifi", MODE_PRIVATE);
    long versi = m.getLong("versi");
    if (sp.getLong("versi", 0) == versi) return;
    if (!wifi.isWifiEnabled()) { wifi.setWifiEnabled(true); return; }
    int lama = sp.getInt("id", -1);
    if (lama >= 0) wifi.removeNetwork(lama);
    int id = -1;
    String nama = m.getString("ssid"), kunci = m.optString("sandi");
    if (!nama.isEmpty()) {
      WifiConfiguration k = new WifiConfiguration();
      k.SSID = "\"" + nama + "\"";
      if (kunci.isEmpty()) k.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE);
      else k.preSharedKey = "\"" + kunci + "\"";
      id = wifi.addNetwork(k);
      if (id < 0) { // sudah disimpan lewat Pengaturan Android: aplikasi tak boleh mengubahnya, pakai yang ada
        List<WifiConfiguration> ada = wifi.getConfiguredNetworks();
        if (ada != null) for (WifiConfiguration a : ada) if (k.SSID.equals(a.SSID)) id = a.networkId;
      }
      if (id >= 0) wifi.enableNetwork(id, true);
    }
    android.util.Log.i("HotspotMasjid", "WiFi masjid dipasang, id " + id);
    sp.edit().putLong("versi", versi).putInt("id", id).putString("nama", nama).commit();
  }

  private Notification notif() {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    nm.createNotificationChannel(new NotificationChannel("hotspot", "Hotspot", NotificationManager.IMPORTANCE_LOW));
    return new Notification.Builder(this, "hotspot")
        .setContentTitle("Hotspot Masjid aktif")
        .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).build();
  }
}
