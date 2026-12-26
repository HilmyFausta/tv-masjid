package com.x1masjid.hotspot;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
// Dibuka sekali untuk menyalakan layanan; firmware X1 tak punya menu hotspot.
public class MainActivity extends Activity {
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    startForegroundService(new Intent(this, HotspotService.class));
    finish();
  }
}
