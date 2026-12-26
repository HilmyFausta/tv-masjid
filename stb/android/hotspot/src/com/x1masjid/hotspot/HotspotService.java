package com.x1masjid.hotspot;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pManager;
import android.net.wifi.p2p.WifiP2pManager.ActionListener;
import android.net.wifi.p2p.WifiP2pManager.Channel;
import android.net.wifi.p2p.WifiP2pManager.GroupInfoListener;
import android.os.Handler;
import android.os.IBinder;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Hotspot lewat WiFi Direct Group Owner: AP tanpa hostapd, tanpa root.
// Firmware First Media mencopot hostapd, tapi WiFi Direct tetap ada.
// Nama & sandi dibuat sistem (acak), lalu dilaporkan ke server TV untuk ditampilkan di layar.
public class HotspotService extends Service {
  private WifiP2pManager mgr;
  private Channel ch;
  private final Handler h = new Handler();
  private String ssid, sandi;

  public IBinder onBind(Intent i) { return null; }

  public int onStartCommand(Intent i, int flags, int id) {
    startForeground(1, notif());
    if (mgr == null) {
      mgr = (WifiP2pManager) getSystemService(WIFI_P2P_SERVICE);
      ch = mgr.initialize(this, getMainLooper(), null);
    }
    h.removeCallbacks(tick);
    h.post(tick);
    return START_STICKY;
  }

  // Pastikan grup tetap ada; buat ulang kalau hilang. Cek tiap 30 detik.
  private final Runnable tick = new Runnable() {
    public void run() {
      ensureGroup();
      h.postDelayed(this, 30000);
    }
  };

  private void ensureGroup() {
    try {
      mgr.requestGroupInfo(ch, new GroupInfoListener() {
        public void onGroupInfoAvailable(WifiP2pGroup g) {
          if (g != null && g.isGroupOwner()) report(g.getNetworkName(), g.getPassphrase());
          else createGroup();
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

  // Lapor ke server TV (localhost) hanya saat berubah.
  private void report(String s, String p) {
    if (s == null || s.equals(ssid)) return;
    ssid = s; sandi = p;
    new Thread(new Runnable() {
      public void run() {
        try {
          HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:8080/api/wifi-lokal").openConnection();
          c.setRequestMethod("POST"); c.setDoOutput(true);
          c.setConnectTimeout(4000); c.setReadTimeout(4000);
          OutputStream o = c.getOutputStream();
          o.write(("{\"ssid\":\"" + ssid + "\",\"sandi\":\"" + (sandi == null ? "" : sandi) + "\"}").getBytes("UTF-8"));
          o.close();
          c.getResponseCode();
          c.disconnect();
        } catch (Exception e) { ssid = null; } // gagal: coba lagi di tick berikutnya
      }
    }).start();
  }

  private Notification notif() {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    nm.createNotificationChannel(new NotificationChannel("hotspot", "Hotspot", NotificationManager.IMPORTANCE_LOW));
    return new Notification.Builder(this, "hotspot")
        .setContentTitle("Hotspot Masjid aktif")
        .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).build();
  }
}
